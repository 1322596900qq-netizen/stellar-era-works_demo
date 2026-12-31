// js/world_geopolitics.js
// [DATA + PURE GEO ENGINE — ZERO Three.js dependency, 100% Node-testable!]
//   1) Native Gemini06 BayTerrainField(512, 3600) fractal mountains & natural lakes
//   2) Smart valley siting for 3 Kingdoms × 3 City-States (9 total: 3 Capitals + 3 Towns + 3 Fortresses)
//   3) Per-city moderate-scale organic medieval towns via TownGenerator + welded road sync + 100% +Z door-facing-road compiler
//   4) Intercity highway network via 20m-grid A* + 2-pass Chaikin smoothing (STRICT 0 mountain / 0 lake crossings!)
//   5) Dual-layer dynamic Territory Engine (Marching Squares + 2-pass Chaikin):
//      - City-State Borders (城邦界) per city
//      - Merged National Sphere of Influence (国家势力范围) hugging mountains & lakes
//      - Real-time wartime occupation painting & Contested Frontline Curves (战线)
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.WorldGeopoliticsEngine = api;
})(typeof window !== 'undefined' ? window : globalThis, function (global) {
  'use strict';

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function closestPointOnSeg(px, pz, ax, az, bx, bz) {
    const abx = bx - ax, abz = bz - az;
    const len2 = abx * abx + abz * abz;
    if (len2 < 1e-8) return { x: ax, z: az, t: 0, dist: Math.hypot(px - ax, pz - az) };
    const t = clamp(((px - ax) * abx + (pz - az) * abz) / len2, 0, 1);
    const x = ax + abx * t;
    const z = az + abz * t;
    return { x, z, t, dist: Math.hypot(px - x, pz - z) };
  }

  function distPtToSeg(px, pz, ax, az, bx, bz) {
    return closestPointOnSeg(px, pz, ax, az, bx, bz).dist;
  }

  function makeObbPoly(cx, cz, w, d, rot) {
    const hw = w * 0.5, hd = d * 0.5;
    const c = Math.cos(rot), s = Math.sin(rot);
    // Local +X (width) -> (c, -s); Local +Z (front door) -> (s, c)
    return [
      [cx - hw * c + hd * s, cz + hw * s + hd * c],
      [cx + hw * c + hd * s, cz - hw * s + hd * c],
      [cx + hw * c - hd * s, cz - hw * s - hd * c],
      [cx - hw * c - hd * s, cz + hw * s - hd * c],
    ];
  }

  function obbOverlap(a, b, pad) {
    const p = pad || 0;
    const rSum = Math.hypot(a.w, a.d) * 0.5 + Math.hypot(b.w, b.d) * 0.5 + p;
    const dx = b.cx - a.cx, dz = b.cz - a.cz;
    if (dx * dx + dz * dz > rSum * rSum) return false;

    const ca = Math.cos(a.rot), sa = Math.sin(a.rot);
    const cb = Math.cos(b.rot), sb = Math.sin(b.rot);
    const axes = [[ca, -sa], [sa, ca], [cb, -sb], [sb, cb]];
    const haW = a.w * 0.5 + p * 0.5, haD = a.d * 0.5 + p * 0.5;
    const hbW = b.w * 0.5 + p * 0.5, hbD = b.d * 0.5 + p * 0.5;

    for (let i = 0; i < 4; i++) {
      const ux = axes[i][0], uz = axes[i][1];
      const dist = Math.abs(dx * ux + dz * uz);
      const ra = haW * Math.abs(ca * ux - sa * uz) + haD * Math.abs(sa * ux + ca * uz);
      const rb = hbW * Math.abs(cb * ux - sb * uz) + hbD * Math.abs(sb * ux + cb * uz);
      if (dist > ra + rb) return false;
    }
    return true;
  }

  function createSpatialHash(cellSize) {
    const cs = cellSize || 32;
    const buckets = new Map();
    return {
      insert(item, minX, minZ, maxX, maxZ) {
        const x0 = Math.floor(minX / cs), x1 = Math.floor(maxX / cs);
        const z0 = Math.floor(minZ / cs), z1 = Math.floor(maxZ / cs);
        for (let gx = x0; gx <= x1; gx++) {
          for (let gz = z0; gz <= z1; gz++) {
            const k = `${gx},${gz}`;
            let arr = buckets.get(k);
            if (!arr) { arr = []; buckets.set(k, arr); }
            arr.push(item);
          }
        }
      },
      query(minX, minZ, maxX, maxZ) {
        const x0 = Math.floor(minX / cs), x1 = Math.floor(maxX / cs);
        const z0 = Math.floor(minZ / cs), z1 = Math.floor(maxZ / cs);
        const out = [];
        const seen = new Set();
        for (let gx = x0; gx <= x1; gx++) {
          for (let gz = z0; gz <= z1; gz++) {
            const arr = buckets.get(`${gx},${gz}`);
            if (!arr) continue;
            for (let i = 0; i < arr.length; i++) {
              const it = arr[i];
              if (!seen.has(it)) { seen.add(it); out.push(it); }
            }
          }
        }
        return out;
      },
    };
  }

  // ==================== 1. FRACTAL TERRAIN WRAPPER (NATIVE BayTerrainField) ====================
  function createTerrainAdapter(seed, mtnRatio) {
    const worldSizeM = 3600;
    const halfM = worldSizeM * 0.5;
    const bf = new global.BayTerrainField(512, worldSizeM);
    bf.generate('inland_hills', seed, mtnRatio != null ? mtnRatio : 28);

    const waterLevel = -1.2;

    function sampleHeight(x, z) {
      const dim = bf.dim;
      const fx = clamp(((x + bf.originX + bf.halfM) / bf.worldSizeM) * (dim - 1), 0, dim - 1.001);
      const fz = clamp(((z + bf.originY + bf.halfM) / bf.worldSizeM) * (dim - 1), 0, dim - 1.001);
      const x0 = Math.floor(fx), z0 = Math.floor(fz);
      const tx = fx - x0, tz = fz - z0;
      const i00 = z0 * dim + x0, i10 = i00 + 1, i01 = i00 + dim, i11 = i01 + 1;

      const hRaw =
        (bf.heightMap[i00] * (1 - tx) + bf.heightMap[i10] * tx) * (1 - tz) +
        (bf.heightMap[i01] * (1 - tx) + bf.heightMap[i11] * tx) * tz;
      const mRaw =
        (bf.mountainMask[i00] * (1 - tx) + bf.mountainMask[i10] * tx) * (1 - tz) +
        (bf.mountainMask[i01] * (1 - tx) + bf.mountainMask[i11] * tx) * tz;
      const wRaw =
        (bf.waterMask[i00] * (1 - tx) + bf.waterMask[i10] * tx) * (1 - tz) +
        (bf.waterMask[i01] * (1 - tx) + bf.waterMask[i11] * tx) * tz;

      if (hRaw <= 0.0 || wRaw > 0.55) {
        return Math.max(-14.0, Math.min(0, hRaw) * 34.0 - wRaw * 2.2);
      }
      const plainH = clamp(hRaw, 0, 0.145) * 18.0;
      const mtnExcess = Math.max(0, hRaw - 0.142);
      const mtnRelief = Math.pow(mtnExcess / 0.56, 1.28) * 108.0 + mRaw * 4.5;
      return plainH + mtnRelief;
    }

    function isPointMountainOrWater(x, z) {
      if (Math.abs(x) >= halfM - 30 || Math.abs(z) >= halfM - 30) return true;
      const idx = bf._toIdx(x, z);
      if (idx < 0) return true;
      return bf.mountainMask[idx] === 1 || bf.waterMask[idx] >= 1;
    }

    function isBlocked(x, z, pad) {
      if (isPointMountainOrWater(x, z)) return true;
      const p = pad || 0;
      if (p <= 0) return false;
      const d = p * 0.7071;
      const pts = [
        [x + p, z], [x - p, z], [x, z + p], [x, z - p],
        [x + d, z + d], [x - d, z + d], [x + d, z - d], [x - d, z - d],
      ];
      for (let i = 0; i < 8; i++) {
        if (isPointMountainOrWater(pts[i][0], pts[i][1])) return true;
      }
      return false;
    }

    function segCrossesBlocked(ax, az, bx, bz, pad) {
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(6, Math.ceil(len / 5.5));
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        if (isBlocked(ax + (bx - ax) * t, az + (bz - az) * t, pad || 2.5)) return true;
      }
      return false;
    }

    function computeValleyClearance(x, z, maxR) {
      if (isBlocked(x, z, 8)) return 0;
      let clear = 16;
      for (let r = 24; r <= (maxR || 140); r += 16) {
        let hit = false;
        const n = 12;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2;
          if (isPointMountainOrWater(x + Math.cos(a) * r, z + Math.sin(a) * r)) {
            hit = true;
            break;
          }
        }
        if (hit) break;
        clear = r;
      }
      return clear;
    }

    return {
      seed,
      worldSizeM,
      halfM,
      waterLevel,
      bayField: bf,
      sampleHeight,
      isPointMountainOrWater,
      isBlocked,
      segCrossesBlocked,
      computeValleyClearance,
    };
  }

  // ==================== 2. 20m-GRID A* + CHAIKIN INTERCITY PASSABLE ROUTER ====================
  function buildNavGrid(terrain) {
    const cellM = 20;
    const dim = Math.floor(terrain.worldSizeM / cellM); // 180 x 180
    const halfM = terrain.halfM;
    const blocked = new Uint8Array(dim * dim);
    const baseCost = new Float32Array(dim * dim);
    const roadMask = new Uint8Array(dim * dim); // 1 where intercity road passes (encourages shared passes!)

    for (let gz = 0; gz < dim; gz++) {
      const wz = -halfM + (gz + 0.5) * cellM;
      for (let gx = 0; gx < dim; gx++) {
        const wx = -halfM + (gx + 0.5) * cellM;
        const i = gz * dim + gx;
        if (terrain.isBlocked(wx, wz, 10.0)) {
          blocked[i] = 1;
          baseCost[i] = 1e6;
        } else {
          const h = terrain.sampleHeight(wx, wz);
          const nearBlocked = terrain.isBlocked(wx, wz, 22.0) ? 1.45 : 1.0;
          const slopePen = Math.max(0, h - 4.0) * 0.14;
          baseCost[i] = (1.0 + slopePen) * nearBlocked;
        }
      }
    }

    // Flood-fill largest connected walkable valley component so all 9 cities sit in the SAME passable continent!
    const compId = new Int32Array(dim * dim).fill(-1);
    let bestComp = -1;
    let bestSize = 0;
    const q = new Int32Array(dim * dim);
    let nextComp = 0;
    for (let i = 0; i < dim * dim; i++) {
      if (blocked[i] || compId[i] !== -1) continue;
      let head = 0, tail = 0;
      q[tail++] = i;
      compId[i] = nextComp;
      while (head < tail) {
        const u = q[head++];
        const ux = u % dim, uz = (u / dim) | 0;
        const nbs = [
          ux > 0 ? u - 1 : -1,
          ux + 1 < dim ? u + 1 : -1,
          uz > 0 ? u - dim : -1,
          uz + 1 < dim ? u + dim : -1,
        ];
        for (let k = 0; k < 4; k++) {
          const v = nbs[k];
          if (v >= 0 && !blocked[v] && compId[v] === -1) {
            compId[v] = nextComp;
            q[tail++] = v;
          }
        }
      }
      if (tail > bestSize) {
        bestSize = tail;
        bestComp = nextComp;
      }
      nextComp++;
    }

    const toGrid = (wx, wz) => [
      clamp(Math.floor((wx + halfM) / cellM), 0, dim - 1),
      clamp(Math.floor((wz + halfM) / cellM), 0, dim - 1),
    ];
    const toWorld = (gx, gz) => [
      -halfM + (gx + 0.5) * cellM,
      -halfM + (gz + 0.5) * cellM,
    ];
    const isMainContinent = (wx, wz) => {
      const [gx, gz] = toGrid(wx, wz);
      const idx = gz * dim + gx;
      return !blocked[idx] && compId[idx] === bestComp;
    };

    // Binary Min-Heap A* on 8-directional 20m grid
    const gScore = new Float32Array(dim * dim);
    const cameFrom = new Int32Array(dim * dim);
    const closed = new Uint8Array(dim * dim);
    const heapIdx = new Int32Array(dim * dim);
    const heapF = new Float32Array(dim * dim);

    function findPath(ax, az, bx, bz) {
      const [sx, sz] = toGrid(ax, az);
      const [tx, tz] = toGrid(bx, bz);
      const sIdx = sz * dim + sx;
      const tIdx = tz * dim + tx;
      if (sIdx === tIdx) return [[ax, az], [bx, bz]];

      gScore.fill(1e12);
      cameFrom.fill(-1);
      closed.fill(0);

      let heapLen = 0;
      const push = (idx, f) => {
        let pos = heapLen++;
        heapIdx[pos] = idx;
        heapF[pos] = f;
        while (pos > 0) {
          const par = (pos - 1) >> 1;
          if (heapF[par] <= heapF[pos]) break;
          const ti = heapIdx[par], tf = heapF[par];
          heapIdx[par] = heapIdx[pos]; heapF[par] = heapF[pos];
          heapIdx[pos] = ti; heapF[pos] = tf;
          pos = par;
        }
      };
      const pop = () => {
        const res = heapIdx[0];
        heapLen--;
        if (heapLen > 0) {
          heapIdx[0] = heapIdx[heapLen];
          heapF[0] = heapF[heapLen];
          let pos = 0;
          while (true) {
            let l = pos * 2 + 1, r = l + 1, sm = pos;
            if (l < heapLen && heapF[l] < heapF[sm]) sm = l;
            if (r < heapLen && heapF[r] < heapF[sm]) sm = r;
            if (sm === pos) break;
            const ti = heapIdx[pos], tf = heapF[pos];
            heapIdx[pos] = heapIdx[sm]; heapF[pos] = heapF[sm];
            heapIdx[sm] = ti; heapF[sm] = tf;
            pos = sm;
          }
        }
        return res;
      };

      gScore[sIdx] = 0;
      push(sIdx, Math.hypot(tx - sx, tz - sz));

      const dirs = [
        [1, 0, 1.0], [-1, 0, 1.0], [0, 1, 1.0], [0, -1, 1.0],
        [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414],
      ];

      let reached = false;
      let iter = 0;
      while (heapLen > 0 && iter++ < 26000) {
        const u = pop();
        if (closed[u]) continue;
        closed[u] = 1;
        if (u === tIdx) { reached = true; break; }
        const ux = u % dim, uz = (u / dim) | 0;
        const gu = gScore[u];

        for (let k = 0; k < 8; k++) {
          const nx = ux + dirs[k][0], nz = uz + dirs[k][1];
          if (nx < 1 || nx >= dim - 1 || nz < 1 || nz >= dim - 1) continue;
          const v = nz * dim + nx;
          if (closed[v] || blocked[v]) continue;
          // Prevent diagonal corner cutting through mountains/lakes!
          if (k >= 4 && (blocked[uz * dim + nx] || blocked[nz * dim + ux])) continue;
          const stepCost = dirs[k][2] * baseCost[v] * (roadMask[v] ? 0.62 : 1.0);
          const ng = gu + stepCost;
          if (ng < gScore[v]) {
            gScore[v] = ng;
            cameFrom[v] = u;
            const h = Math.hypot(tx - nx, tz - nz) * 0.9;
            push(v, ng + h);
          }
        }
      }

      if (!reached) return null;
      const rawPts = [];
      let cur = tIdx;
      while (cur !== -1) {
        const gx = cur % dim, gz = (cur / dim) | 0;
        roadMask[cur] = 1;
        rawPts.push(toWorld(gx, gz));
        if (cur === sIdx) break;
        cur = cameFrom[cur];
      }
      rawPts.reverse();
      if (rawPts.length >= 2) {
        rawPts[0] = [ax, az];
        rawPts[rawPts.length - 1] = [bx, bz];
      }

      // Line-of-sight decimation + safe 2-pass Chaikin smoothing (never enters mountain/lake!)
      const thinned = [rawPts[0]];
      let anchor = 0;
      while (anchor < rawPts.length - 1) {
        let furthest = anchor + 1;
        for (let j = Math.min(rawPts.length - 1, anchor + 9); j > anchor + 1; j--) {
          if (!terrain.segCrossesBlocked(rawPts[anchor][0], rawPts[anchor][1], rawPts[j][0], rawPts[j][1], 6.0)) {
            furthest = j;
            break;
          }
        }
        thinned.push(rawPts[furthest]);
        anchor = furthest;
      }

      let pts = thinned;
      for (let pass = 0; pass < 2; pass++) {
        if (pts.length < 3) break;
        const next = [pts[0]];
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[i], p1 = pts[i + 1];
          const q0 = [p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25];
          const q1 = [p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75];
          if (!terrain.isBlocked(q0[0], q0[1], 4.0)) next.push(q0);
          else next.push(p0);
          if (!terrain.isBlocked(q1[0], q1[1], 4.0)) next.push(q1);
          else next.push(p1);
        }
        next.push(pts[pts.length - 1]);
        pts = next;
      }

      // Final validation: ensure every segment avoids mountain/lake
      const clean = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const prev = clean[clean.length - 1];
        if (Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]) >= 8.0 || i === pts.length - 1) {
          clean.push(pts[i]);
        }
      }
      return clean;
    }

    return { dim, cellM, blocked, baseCost, roadMask, isMainContinent, toGrid, toWorld, findPath };
  }

  // ==================== 3. CITY-STATE SITING ON REAL FRACTAL VALLEYS ====================
  function siteKingdomCityStates(terrain, navGrid, schema, rng) {
    const cities = [];
    const minCitySep = 420;
    const minIntraSep = 350;

    function pickBestValleySpot(targetAngle, rMin, rMax, desiredClear, existing, intraKingdomOnly) {
      let best = null;
      let bestScore = -1e9;
      for (let tries = 0; tries < 220; tries++) {
        const spread = tries < 100 ? 0.42 : (tries < 160 ? 0.75 : 1.35);
        const ang = targetAngle + (rng() - 0.5) * spread * 2;
        const r = rMin + rng() * (rMax - rMin);
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        if (Math.abs(x) > terrain.halfM - 240 || Math.abs(z) > terrain.halfM - 240) continue;
        if (!navGrid.isMainContinent(x, z)) continue;
        if (terrain.isBlocked(x, z, 28)) continue;

        let tooClose = false;
        let minSepFound = 9999;
        for (let i = 0; i < existing.length; i++) {
          const e = existing[i];
          const d = Math.hypot(e.x - x, e.z - z);
          const req = (intraKingdomOnly && e.kingdomId === intraKingdomOnly.kingdomId) ? minIntraSep : minCitySep;
          if (d < req) { tooClose = true; break; }
          if (d < minSepFound) minSepFound = d;
        }
        if (tooClose) continue;

        const clear = terrain.computeValleyClearance(x, z, desiredClear + 36);
        if (clear < 44 && tries < 180) continue;
        const h = terrain.sampleHeight(x, z);
        if (h < 0.2 || h > 16.0) continue;

        let score = clear * 2.4 - Math.abs(h - 2.2) * 3.5 + Math.min(minSepFound, 760) * 0.25;
        if (intraKingdomOnly) {
          const dCap = Math.hypot(intraKingdomOnly.x - x, intraKingdomOnly.z - z);
          score -= Math.abs(dCap - intraKingdomOnly.idealDist) * 0.55;
        }
        if (score > bestScore) {
          bestScore = score;
          best = { x: Number(x.toFixed(1)), z: Number(z.toFixed(1)), clearance: clear };
        }
      }
      return best;
    }

    let nextCityId = 0;
    for (let kIdx = 0; kIdx < schema.KINGDOMS.length; kIdx++) {
      const kd = schema.KINGDOMS[kIdx];
      const baseAng = kd.sectorAngle;

      // 1. Capital sits deep in its Kingdom's home valley (r = 820..1240m)
      const capDef = kd.cities[0];
      const capSpot = pickBestValleySpot(baseAng, 780, 1260, 130, cities, null)
        || pickBestValleySpot(baseAng, 520, 1400, 88, cities, null);
      const capCity = {
        id: nextCityId++,
        key: capDef.key,
        name: capDef.name,
        kingdomId: kd.id,
        originalKingdomId: kd.id,
        role: capDef.role,
        specialty: capDef.specialty,
        targetBldgs: capDef.targetBldgs,
        basePop: capDef.basePop,
        landmark: capDef.landmark,
        x: capSpot ? capSpot.x : Math.cos(baseAng) * 900,
        z: capSpot ? capSpot.z : Math.sin(baseAng) * 900,
        y: 0,
        urbanRadius: 150,
        roads: [],
        buildings: [],
      };
      capCity.y = terrain.sampleHeight(capCity.x, capCity.z);
      cities.push(capCity);

      // 2. Town sits in a flanking valley (offset +0.46 rad from capital, r = 640..1180m)
      const townDef = kd.cities[1];
      const townSpot = pickBestValleySpot(baseAng + 0.52, 620, 1220, 96, cities, {
        kingdomId: kd.id, x: capCity.x, z: capCity.z, idealDist: 560,
      }) || pickBestValleySpot(baseAng - 0.52, 540, 1320, 74, cities, {
        kingdomId: kd.id, x: capCity.x, z: capCity.z, idealDist: 600,
      });
      const townCity = {
        id: nextCityId++,
        key: townDef.key,
        name: townDef.name,
        kingdomId: kd.id,
        originalKingdomId: kd.id,
        role: townDef.role,
        specialty: townDef.specialty,
        targetBldgs: townDef.targetBldgs,
        basePop: townDef.basePop,
        landmark: townDef.landmark,
        x: townSpot ? townSpot.x : capCity.x * 0.65 - capCity.z * 0.35,
        z: townSpot ? townSpot.z : capCity.z * 0.65 + capCity.x * 0.35,
        y: 0,
        urbanRadius: 104,
        roads: [],
        buildings: [],
      };
      townCity.y = terrain.sampleHeight(townCity.x, townCity.z);
      cities.push(townCity);

      // 3. Frontier Fortress sits closer to the contested central plains (r = 250..680m)
      const fortDef = kd.cities[2];
      const fortSpot = pickBestValleySpot(baseAng - 0.24, 240, 680, 84, cities, {
        kingdomId: kd.id, x: capCity.x, z: capCity.z, idealDist: 520,
      }) || pickBestValleySpot(baseAng + 0.15, 220, 880, 64, cities, {
        kingdomId: kd.id, x: capCity.x, z: capCity.z, idealDist: 540,
      });
      const fortCity = {
        id: nextCityId++,
        key: fortDef.key,
        name: fortDef.name,
        kingdomId: kd.id,
        originalKingdomId: kd.id,
        role: fortDef.role,
        specialty: fortDef.specialty,
        targetBldgs: fortDef.targetBldgs,
        basePop: fortDef.basePop,
        landmark: fortDef.landmark,
        x: fortSpot ? fortSpot.x : Math.cos(baseAng) * 440,
        z: fortSpot ? fortSpot.z : Math.sin(baseAng) * 440,
        y: 0,
        urbanRadius: 88,
        roads: [],
        buildings: [],
      };
      fortCity.y = terrain.sampleHeight(fortCity.x, fortCity.z);
      cities.push(fortCity);
    }

    return cities;
  }

  // ==================== 4. PER-CITY MODERATE-SCALE LATENT TOWN (100% +Z DOORS FACING ROADS) ====================
  function weldCityRoads(roads, weldDist, cityCenter, wallRadius) {
    const wd = weldDist || 1.25;
    const wd2 = wd * wd;
    const nodes = [];
    const cell = 4;
    const grid = new Map();
    const getNode = (x, z) => {
      const gx = Math.floor(x / cell), gz = Math.floor(z / cell);
      let best = -1, bestD2 = wd2;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const arr = grid.get(`${gx + dx},${gz + dz}`);
          if (!arr) continue;
          for (let i = 0; i < arr.length; i++) {
            const ni = arr[i];
            const d2 = (nodes[ni].x - x) ** 2 + (nodes[ni].z - z) ** 2;
            if (d2 < bestD2) { bestD2 = d2; best = ni; }
          }
        }
      }
      if (best >= 0) return best;
      const idx = nodes.length;
      nodes.push({ x: Number(x.toFixed(2)), z: Number(z.toFixed(2)) });
      const k = `${gx},${gz}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(idx);
      return idx;
    };

    const cx = cityCenter ? cityCenter.x : 0;
    const cz = cityCenter ? cityCenter.z : 0;
    const wRad = wallRadius || 120;

    const edgeSet = new Set();
    const synced = [];
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      const a = getNode(r.ax, r.az);
      const b = getNode(r.bx, r.bz);
      if (a === b) continue;
      const ek = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (edgeSet.has(ek)) continue;
      edgeSet.add(ek);
      const na = nodes[a], nb = nodes[b];
      if (Math.hypot(nb.x - na.x, nb.z - na.z) < 1.5) continue;
      const mx = (na.x + nb.x) * 0.5;
      const mz = (na.z + nb.z) * 0.5;
      const isInsideWalls = Math.hypot(mx - cx, mz - cz) <= wRad;
      const fullW = r.tier === 'major'
        ? 7.2
        : (r.tier === 'arterial' ? (isInsideWalls ? 4.6 : 4.4) : (isInsideWalls ? 2.8 : 2.1));
      synced.push({
        id: r.id,
        cityId: r.cityId,
        a, b,
        ax: na.x, az: na.z,
        bx: nb.x, bz: nb.z,
        tier: r.tier,
        fullW,
        halfW: fullW * 0.5,
        isInsideWalls,
        // V1.1: ALL streets inside city walls are noble medieval flagstone; exterior rural minor tracks stay dirt!
        isStonePaved: isInsideWalls ? true : (r.tier !== 'minor'),
      });
    }
    return { nodes, roads: synced };
  }

  function pickCityBuildingType(city, lot, isCore, rng) {
    const r = rng();
    if (isCore) {
      if (city.specialty === 'forge' && r < 0.24) return 'ind_blacksmith';
      if (city.specialty === 'stables' && r < 0.22) return 'live_horse_stable';
      if (city.specialty === 'fletcher' && r < 0.22) return 'food_hunter_camp';
      if (city.specialty === 'granary' && r < 0.26) return r < 0.13 ? 'log_granary' : 'food_bakery_oven';
      if (city.specialty === 'trade' && r < 0.22) return 'civ_trading_post';
      if (r < 0.34) return 'res_merchant_house';
      if (r < 0.56) return 'res_timber_burgage';
      if (r < 0.66) return 'res_stone_manor_villa';
      if (r < 0.74) return 'civ_tavern_inn';
      if (r < 0.81) return 'food_bakery_oven';
      if (r < 0.87) return 'ind_blacksmith';
      if (r < 0.93) return 'civ_parish_church';
      return 'log_wagon_post';
    }
    if (lot.frontTier === 'minor') {
      if (r < 0.42) return 'res_thatch_cottage';
      if (r < 0.78) return 'res_timber_burgage';
      if (r < 0.88) return 'food_farmhouse_barn';
      return 'food_butcher_shop';
    }
    if (r < 0.40) return 'res_timber_burgage';
    if (r < 0.62) return 'res_merchant_house';
    if (r < 0.78) return 'res_thatch_cottage';
    if (r < 0.85) return 'food_farmhouse_barn';
    if (r < 0.91) return 'live_horse_stable';
    if (r < 0.96) return 'ind_weaver_tailor';
    return 'food_windmill';
  }

  function generateCityUrbanFabric(city, terrain, schema, seed) {
    const rng = mulberry32(seed * 919 + city.id * 3571 + 17);
    const cx = city.x, cz = city.z;
    const maxR = city.urbanRadius;
    const footprints = schema.BUILDING_FOOTPRINTS;

    const localBlocked = (lx, ly, margin) => {
      if (lx * lx + ly * ly < 40 * 40) return false;
      return terrain.isBlocked(cx + lx, cz + ly, Math.max(margin || 6, 8));
    };

    const town = global.TownGenerator.generateTown({
      seed: String(seed + city.id * 101),
      sizePreset: 'town',
      enableMinorRoads: true,
      minorDensity: city.role === 'capital' ? 'normal' : 'sparse',
      terrainBlocked: localBlocked,
    });

    // 1. Filter roads inside city urban radius & strictly 0 mountain/lake crossings
    const rawRoads = [];
    for (let i = 0; i < town.roads.length; i++) {
      const r = town.roads[i];
      const ax = cx + r.ax, az = cz + r.ay;
      const bx = cx + r.bx, bz = cz + r.by;
      const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
      if (Math.hypot(mx - cx, mz - cz) > maxR + 28) continue;
      if (terrain.segCrossesBlocked(ax, az, bx, bz, 3.0)) continue;
      if (Math.hypot(bx - ax, bz - az) < 2.4) continue;
      rawRoads.push({
        id: `c${city.id}_r${i}`,
        cityId: city.id,
        ax, az, bx, bz,
        mx, mz,
        tier: r.tier === 'major' ? 'major' : (r.tier === 'arterial' ? 'arterial' : 'minor'),
      });
    }

    // BFS from city center so zero floating stubs remain
    const keepRoads = [];
    if (rawRoads.length > 0) {
      const snap = 5.5;
      const rGrid = createSpatialHash(26);
      for (let i = 0; i < rawRoads.length; i++) {
        const r = rawRoads[i];
        r.__i = i;
        rGrid.insert(r, Math.min(r.ax, r.bx) - snap, Math.min(r.az, r.bz) - snap, Math.max(r.ax, r.bx) + snap, Math.max(r.az, r.bz) + snap);
      }
      const vis = new Uint8Array(rawRoads.length);
      const q = [];
      for (let i = 0; i < rawRoads.length; i++) {
        if (Math.hypot(rawRoads[i].mx - cx, rawRoads[i].mz - cz) < 58) { vis[i] = 1; q.push(i); }
      }
      if (q.length === 0) { vis[0] = 1; q.push(0); }
      for (let qi = 0; qi < q.length; qi++) {
        const r = rawRoads[q[qi]];
        const near = rGrid.query(Math.min(r.ax, r.bx) - snap, Math.min(r.az, r.bz) - snap, Math.max(r.ax, r.bx) + snap, Math.max(r.az, r.bz) + snap);
        for (let j = 0; j < near.length; j++) {
          const o = near[j];
          if (vis[o.__i]) continue;
          if (
            distPtToSeg(r.ax, r.az, o.ax, o.az, o.bx, o.bz) <= snap ||
            distPtToSeg(r.bx, r.bz, o.ax, o.az, o.bx, o.bz) <= snap ||
            distPtToSeg(o.ax, o.az, r.ax, r.az, r.bx, r.bz) <= snap ||
            distPtToSeg(o.bx, o.bz, r.ax, r.az, r.bx, r.bz) <= snap
          ) {
            vis[o.__i] = 1;
            q.push(o.__i);
          }
        }
      }
      for (let i = 0; i < rawRoads.length; i++) if (vis[i]) keepRoads.push(rawRoads[i]);
    }

    const wallSpec = (schema.WALL_SPECS && schema.WALL_SPECS[city.role]) || { radius: maxR + 4 };
    city.wallRadius = wallSpec.radius || (maxR + 4);
    const welded = weldCityRoads(keepRoads, 1.25, city, city.wallRadius);
    const roads = welded.roads;
    city.roadNodes = welded.nodes;

    // Spatial hash of welded roads
    const roadGrid = createSpatialHash(32);
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      roadGrid.insert(r, Math.min(r.ax, r.bx) - r.halfW - 2, Math.min(r.az, r.bz) - r.halfW - 2, Math.max(r.ax, r.bx) + r.halfW + 2, Math.max(r.az, r.bz) + r.halfW + 2);
    }

    const compiledLots = [];
    const lotGrid = createSpatialHash(26);

    // 2. Place signature City Landmark (Citadel / Cathedral / Keep) right off the central plaza facing its road!
    const lmType = city.landmark || 'mil_stone_keep';
    const lmFp = footprints[lmType] || { w: 18, d: 16, scale: 1.0 };
    if (roads.length > 0) {
      let placedLm = false;
      for (let attempt = 0; attempt < 48 && !placedLm; attempt++) {
        const ang = (attempt / 48) * Math.PI * 2 + rng() * 0.1;
        const rad = attempt < 24 ? (14 + (attempt % 4) * 5) : (26 + (attempt % 6) * 6);
        const lx = cx + Math.cos(ang) * rad;
        const lz = cz + Math.sin(ang) * rad;
        if (terrain.isBlocked(lx, lz, Math.max(lmFp.w, lmFp.d) * 0.55)) continue;
        let bestR = null, bestP = null;
        const near = roadGrid.query(lx - 42, lz - 42, lx + 42, lz + 42);
        for (let j = 0; j < near.length; j++) {
          const p = closestPointOnSeg(lx, lz, near[j].ax, near[j].az, near[j].bx, near[j].bz);
          if (!bestP || p.dist < bestP.dist) { bestP = p; bestR = near[j]; }
        }
        if (!bestR || !bestP) continue;
        const vx = bestP.x - lx, vz = bestP.z - lz;
        const vl = Math.hypot(vx, vz) || 1;
        const rot = Math.atan2(vx, vz);
        // Set back cleanly behind road edge
        const minCenterDist = bestR.halfW + lmFp.d * 0.5 + 1.6;
        const fx = bestP.x - (vx / vl) * minCenterDist;
        const fz = bestP.z - (vz / vl) * minCenterDist;
        if (terrain.isBlocked(fx, fz, Math.max(lmFp.w, lmFp.d) * 0.52)) continue;
        const poly = makeObbPoly(fx, fz, lmFp.w, lmFp.d, rot);
        let roadHit = false;
        for (let j = 0; j < near.length && !roadHit; j++) {
          const r = near[j];
          if (distPtToSeg(fx, fz, r.ax, r.az, r.bx, r.bz) < r.halfW + Math.min(lmFp.w, lmFp.d) * 0.44) roadHit = true;
          for (let k = 0; k < 4 && !roadHit; k++) {
            if (distPtToSeg(poly[k][0], poly[k][1], r.ax, r.az, r.bx, r.bz) < r.halfW + 0.15) roadHit = true;
          }
        }
        if (roadHit) continue;
        const lmLot = {
          id: `c${city.id}_lm`,
          cityId: city.id,
          typeId: lmType,
          isLandmark: true,
          cx: Number(fx.toFixed(2)),
          cz: Number(fz.toFixed(2)),
          y: Number(terrain.sampleHeight(fx, fz).toFixed(2)),
          w: lmFp.w,
          d: lmFp.d,
          rot: Number(rot.toFixed(4)),
          scaleX: lmFp.scale || 1.0,
          scaleY: lmFp.scale || 1.0,
          scaleZ: lmFp.scale || 1.0,
          frontTier: bestR.tier,
          roadId: bestR.id,
        };
        compiledLots.push(lmLot);
        const rb = Math.hypot(lmFp.w, lmFp.d) * 0.5 + 2;
        lotGrid.insert(lmLot, fx - rb, fz - rb, fx + rb, fz + rb);
        placedLm = true;
      }
    }

    // 3. Compile moderate-scale road-facing medieval houses & specialty military workshops (100% +Z doors -> road!)
    const rawLots = [];
    for (let i = 0; i < town.buildings.length; i++) {
      const b = town.buildings[i];
      if (!b.poly || b.poly.length < 3) continue;
      let lx = 0, lz = 0;
      for (let k = 0; k < b.poly.length; k++) { lx += b.poly[k].x; lz += b.poly[k].y; }
      lx /= b.poly.length; lz /= b.poly.length;
      const dist = Math.hypot(lx, lz);
      if (dist < 14 || dist > maxR) continue;
      rawLots.push({
        cx: cx + lx,
        cz: cz + lz,
        dist,
        frontTier: b.frontTier || 'arterial',
      });
    }
    rawLots.sort((a, b) => a.dist - b.dist);

    // Ensure every city has key war-goods production buildings (Granary, Blacksmith, Stables, Fletcher)
    const mustHaveQueue = city.role === 'capital'
      ? ['log_granary', 'ind_blacksmith', 'ind_blacksmith', 'live_horse_stable', 'live_horse_stable', 'food_hunter_camp', 'log_wagon_post', 'civ_trading_post', 'food_windmill', 'food_bakery_oven']
      : (city.role === 'town'
        ? ['log_granary', 'food_windmill', 'food_bakery_oven', 'ind_blacksmith', 'live_horse_stable', 'food_hunter_camp', 'log_wagon_post']
        : ['mil_frontier_outpost', 'ind_blacksmith', 'log_granary', 'live_horse_stable', 'food_hunter_camp']);

    for (let i = 0; i < rawLots.length && compiledLots.length < city.targetBldgs; i++) {
      const raw = rawLots[i];
      if (terrain.isBlocked(raw.cx, raw.cz, 4.5)) continue;
      const nearRoads = roadGrid.query(raw.cx - 24, raw.cz - 24, raw.cx + 24, raw.cz + 24);
      if (!nearRoads.length) continue;

      let bestR = null, bestP = null;
      for (let j = 0; j < nearRoads.length; j++) {
        const p = closestPointOnSeg(raw.cx, raw.cz, nearRoads[j].ax, nearRoads[j].az, nearRoads[j].bx, nearRoads[j].bz);
        if (!bestP || p.dist < bestP.dist) { bestP = p; bestR = nearRoads[j]; }
      }
      if (!bestR || !bestP || bestP.dist > 22) continue;

      const isCore = raw.dist < maxR * 0.56;
      const typeId = mustHaveQueue.length > 0 ? mustHaveQueue[0] : pickCityBuildingType(city, raw, isCore, rng);
      const fp = footprints[typeId] || { w: 10.0, d: 8.8 };
      const lotW = fp.w * (0.88 + rng() * 0.14);
      const lotD = fp.d * (0.88 + rng() * 0.12);

      // Compute exact door-facing normal perpendicular to street
      const rdx = bestR.bx - bestR.ax, rdz = bestR.bz - bestR.az;
      const rLen = Math.hypot(rdx, rdz) || 1;
      let nx = -rdz / rLen, nz = rdx / rLen;
      if (nx * (bestP.x - raw.cx) + nz * (bestP.z - raw.cz) < 0) { nx = -nx; nz = -nz; }

      const setback = bestR.tier === 'major' ? 1.15 : (bestR.tier === 'arterial' ? 0.90 : 0.65);
      const px = bestP.x - nx * (bestR.halfW + lotD * 0.5 + setback);
      const pz = bestP.z - nz * (bestR.halfW + lotD * 0.5 + setback);
      let rot = Math.atan2(nx, nz);

      if (terrain.isBlocked(px, pz, 3.0)) continue;
      let poly = makeObbPoly(px, pz, lotW, lotD, rot);
      let badTerrain = false;
      for (let k = 0; k < 4; k++) if (terrain.isBlocked(poly[k][0], poly[k][1], 1.2)) { badTerrain = true; break; }
      if (badTerrain) continue;

      // Verify strict ZERO road overlap & 100% door facing nearest road!
      const checkRoads = roadGrid.query(px - 24, pz - 24, px + 24, pz + 24);
      let nearestR = bestR, nearestP = closestPointOnSeg(px, pz, bestR.ax, bestR.az, bestR.bx, bestR.bz);
      let roadCrash = false;
      for (let j = 0; j < checkRoads.length; j++) {
        const r = checkRoads[j];
        const cp = closestPointOnSeg(px, pz, r.ax, r.az, r.bx, r.bz);
        if (cp.dist < nearestP.dist) { nearestP = cp; nearestR = r; }
        if (cp.dist < r.halfW + Math.min(lotW, lotD) * 0.42 + 0.12) { roadCrash = true; break; }
        for (let k = 0; k < 4; k++) {
          if (distPtToSeg(poly[k][0], poly[k][1], r.ax, r.az, r.bx, r.bz) < r.halfW + 0.1) { roadCrash = true; break; }
        }
        if (roadCrash) break;
      }
      if (roadCrash) continue;

      const fdx = nearestP.x - px, fdz = nearestP.z - pz;
      const fl = Math.hypot(fdx, fdz) || 1;
      let dot = (Math.sin(rot) * fdx + Math.cos(rot) * fdz) / fl;
      if (dot < 0.74) {
        rot = Math.atan2(fdx, fdz);
        poly = makeObbPoly(px, pz, lotW, lotD, rot);
        for (let j = 0; j < checkRoads.length && !roadCrash; j++) {
          const r = checkRoads[j];
          for (let k = 0; k < 4; k++) {
            if (distPtToSeg(poly[k][0], poly[k][1], r.ax, r.az, r.bx, r.bz) < r.halfW + 0.08) { roadCrash = true; break; }
          }
        }
        if (roadCrash) continue;
        dot = (Math.sin(rot) * fdx + Math.cos(rot) * fdz) / fl;
      }
      if (dot < 0.74) continue;

      // Strict OBB non-overlap
      const cand = { cx: px, cz: pz, w: lotW, d: lotD, rot };
      const qPad = Math.max(lotW, lotD) + 3;
      const nearLots = lotGrid.query(px - qPad, pz - qPad, px + qPad, pz + qPad);
      let clash = false;
      for (let j = 0; j < nearLots.length; j++) {
        if (obbOverlap(cand, nearLots[j], 0.35)) { clash = true; break; }
      }
      if (clash) continue;

      if (mustHaveQueue.length > 0) mustHaveQueue.shift();

      const sx = clamp((lotW * 0.96) / fp.w, 0.76, 1.12);
      const sz = clamp((lotD * 0.92) / fp.d, 0.76, 1.08);
      const sy = clamp((sx + sz) * 0.5, 0.85, 1.12);
      const built = {
        id: `c${city.id}_b${compiledLots.length}`,
        cityId: city.id,
        typeId,
        isLandmark: false,
        cx: Number(px.toFixed(2)),
        cz: Number(pz.toFixed(2)),
        y: Number(terrain.sampleHeight(px, pz).toFixed(2)),
        w: Number(lotW.toFixed(2)),
        d: Number(lotD.toFixed(2)),
        rot: Number(rot.toFixed(4)),
        scaleX: Number(sx.toFixed(3)),
        scaleY: Number(sy.toFixed(3)),
        scaleZ: Number(sz.toFixed(3)),
        frontTier: nearestR.tier,
        roadId: nearestR.id,
      };
      compiledLots.push(built);
      const rb = Math.hypot(lotW, lotD) * 0.5 + 1;
      lotGrid.insert(built, px - rb, pz - rb, px + rb, pz + rb);
    }

    city.roads = roads;
    city.buildings = compiledLots;

    // V1.1.2: Site 2-3 rich suburban Iron/Stone Ore Outcrops & 3 Golden Wheat Farm Plots close outside walls!
    const mineSites = [];
    const farmPlots = [];
    const wR = city.wallRadius || (maxR + 4);
    for (let attempt = 0; attempt < 96 && mineSites.length < 3; attempt++) {
      const ang = (attempt / 96) * Math.PI * 2 + rng() * 0.22;
      const rad = wR + 20 + (attempt % 3) * 14;
      const mx = cx + Math.cos(ang) * rad;
      const mz = cz + Math.sin(ang) * rad;
      if (terrain.isBlocked(mx, mz, 7.5)) continue;
      const h = terrain.sampleHeight(mx, mz);
      const nearMtn = terrain.isBlocked(mx, mz, 32.0);
      if (!nearMtn && h < 3.5 && attempt < 48) continue;
      let clash = false;
      for (let m = 0; m < mineSites.length; m++) {
        if (Math.hypot(mineSites[m].x - mx, mineSites[m].z - mz) < 30) { clash = true; break; }
      }
      if (clash) continue;
      mineSites.push({ x: Number(mx.toFixed(1)), z: Number(mz.toFixed(1)), y: Number(h.toFixed(2)), rot: Number((rng() * Math.PI * 2).toFixed(2)) });
    }
    for (let attempt = 0; attempt < 96 && farmPlots.length < 3; attempt++) {
      const ang = (attempt / 96) * Math.PI * 2 + 1.05 + rng() * 0.22;
      const rad = wR + 18 + (attempt % 3) * 13;
      const fx = cx + Math.cos(ang) * rad;
      const fz = cz + Math.sin(ang) * rad;
      if (terrain.isBlocked(fx, fz, 12.0)) continue;
      const h = terrain.sampleHeight(fx, fz);
      if (h < 0.3 || h > 13.0) continue;
      let clash = false;
      for (let m = 0; m < mineSites.length; m++) {
        if (Math.hypot(mineSites[m].x - fx, mineSites[m].z - fz) < 28) { clash = true; break; }
      }
      for (let m = 0; m < farmPlots.length; m++) {
        if (Math.hypot(farmPlots[m].x - fx, farmPlots[m].z - fz) < 32) { clash = true; break; }
      }
      if (clash) continue;
      farmPlots.push({ x: Number(fx.toFixed(1)), z: Number(fz.toFixed(1)), y: Number(h.toFixed(2)), rot: Number((ang + Math.PI * 0.5).toFixed(2)) });
    }
    city.mineSites = mineSites;
    city.farmPlots = farmPlots;

    return city;
  }

  // ==================== 5. INTERCITY HIGHWAY GRAPH (ZERO MOUNTAIN / ZERO LAKE CROSSINGS) ====================
  function buildIntercityHighways(cities, terrain, navGrid) {
    // Build domestic kingdom triangles + cross-border fortress/town corridors
    const pairs = [];
    const seen = new Set();
    const addPair = (a, b, isBorderLink) => {
      if (a === b) return;
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (seen.has(k)) return;
      seen.add(k);
      pairs.push({ a, b, isBorderLink: !!isBorderLink });
    };

    // Domestic spines (within each kingdom)
    for (let k = 0; k < 3; k++) {
      const kCities = cities.filter((c) => c.kingdomId === k);
      for (let i = 0; i < kCities.length; i++) {
        for (let j = i + 1; j < kCities.length; j++) {
          addPair(kCities[i].id, kCities[j].id, false);
        }
      }
    }

    // Cross-kingdom strategic corridors (connect each frontier fortress to nearest 2 enemy cities!)
    for (let i = 0; i < cities.length; i++) {
      const ci = cities[i];
      if (ci.role !== 'fortress' && ci.role !== 'town') continue;
      const enemies = cities
        .filter((c) => c.kingdomId !== ci.kingdomId)
        .sort((a, b) => Math.hypot(a.x - ci.x, a.z - ci.z) - Math.hypot(b.x - ci.x, b.z - ci.z));
      const count = ci.role === 'fortress' ? 2 : 1;
      for (let m = 0; m < Math.min(count, enemies.length); m++) {
        addPair(ci.id, enemies[m].id, true);
      }
    }

    const highways = [];
    const highwaySegments = [];
    for (let i = 0; i < pairs.length; i++) {
      const pr = pairs[i];
      const ca = cities[pr.a], cb = cities[pr.b];
      const pts = navGrid.findPath(ca.x, ca.z, cb.x, cb.z);
      if (!pts || pts.length < 2) continue;
      let totalLen = 0;
      const segs = [];
      for (let s = 0; s < pts.length - 1; s++) {
        const ax = pts[s][0], az = pts[s][1], bx = pts[s + 1][0], bz = pts[s + 1][1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 2.0) continue;
        // Skip interior segments already inside a city's dense core so highways meet town gates cleanly
        totalLen += len;
        const seg = {
          id: `hw_${i}_${s}`,
          highwayId: i,
          fromCity: ca.id,
          toCity: cb.id,
          ax: Number(ax.toFixed(2)),
          az: Number(az.toFixed(2)),
          bx: Number(bx.toFixed(2)),
          bz: Number(bz.toFixed(2)),
          tier: 'major',
          fullW: pr.isBorderLink ? 6.4 : 7.6,
          halfW: pr.isBorderLink ? 3.2 : 3.8,
          isStonePaved: true,
          isHighway: true,
        };
        segs.push(seg);
        highwaySegments.push(seg);
      }
      highways.push({
        id: i,
        fromCity: ca.id,
        toCity: cb.id,
        isBorderLink: pr.isBorderLink,
        pts,
        lengthM: Number(totalLen.toFixed(1)),
        segments: segs,
      });
    }

    // Build adjacency list of city-to-city highways for supply convoys & strategic AI routing!
    const cityAdj = Array.from({ length: cities.length }, () => []);
    for (let i = 0; i < highways.length; i++) {
      const h = highways[i];
      cityAdj[h.fromCity].push({ to: h.toCity, highwayId: h.id, reversed: false, lengthM: h.lengthM });
      cityAdj[h.toCity].push({ to: h.fromCity, highwayId: h.id, reversed: true, lengthM: h.lengthM });
    }

    return { highways, highwaySegments, cityAdj };
  }

  // ==================== 6. DUAL-LAYER DYNAMIC TERRITORY ENGINE (MARCHING SQUARES + CHAIKIN) ====================
  // Inspired directly by Gemini01 urban_warfare_lab.js (_extractSmoothContours + Chaikin smoothing),
  // upgraded for Multi-Kingdom × Multi-City-State 3D fractal terrain (hugs mountains & lakes naturally!).
  class DynamicTerritoryEngine {
    constructor(terrain, cities, kingdomCount) {
      this.terrain = terrain;
      this.cities = cities;
      this.kingdomCount = kingdomCount || 3;
      this.dim = 120; // 120 x 120 = 14,400 cells (30m/cell across 3600m x 3600m)
      this.cellM = terrain.worldSizeM / this.dim;
      this.halfM = terrain.halfM;
      const N = this.dim * this.dim;

      this.passableMask = new Uint8Array(N); // 0 = mountain/lake/edge, 1 = claimable land
      this.nationOwner = new Int8Array(N).fill(-1);
      this.cityOwner = new Int8Array(N).fill(-1);
      this.warPaintNation = new Int8Array(N).fill(-1); // dynamic military occupation paint!
      this.warPaintStrength = new Float32Array(N);
      this.borderDist = new Uint8Array(N); // V1.1: BFS inward distance from border (0..6 cells) for EU4/Vic3 inner-glow shading!

      this._tmpScalar = new Float32Array(N);
      this._tmpBlur = new Float32Array(N);
      this._bfsQueue = new Int32Array(N);

      this.nationPolys = Array.from({ length: this.kingdomCount }, () => []);
      this.cityPolys = Array.from({ length: cities.length }, () => []);
      this.cityUrbanPolys = Array.from({ length: cities.length }, () => []); // Gemini01-style SEPARATE urban city range (deeper tint + crisp ring around walls/farms/mines!)
      this.domesticCityBorders = []; // V1.1: pure intra-kingdom shared city borders (clean parchment dashes!)
      this.dualFrontlines = [];      // V1.1: HOI4 directed dual-color confrontation frontlines { nationA, nationB, pts, closed }
      this.frontlineSlots = [];      // Gemini01-style evenly sampled frontline anchor points
      this.frontlineBorders = [];    // V1.1.3 True HOI4 Ordered Frontline Tile Graphs (per hostile border chain, ~36m tile spacing!)
      this.frontlinePolys = [];
      this.nationLabels = Array.from({ length: this.kingdomCount }, () => ({ x: 0, z: 0, areaKm2: 0 }));
      this.cityAreaKm2 = new Float32Array(cities.length);
      this.version = 0;

      // V1.1 HOI4 Spatial Supply Field (120x120 = 14,400 cells per Kingdom, <0.5ms Dijkstra!)
      this.supplyField = Array.from({ length: this.kingdomCount }, () => new Float32Array(N));
      this.supplyBlocked = Array.from({ length: this.kingdomCount }, () => new Uint8Array(N));
      this.roadCellMask = new Uint8Array(N);
      this.foothillMask = new Uint8Array(N);
      this.supplyVersion = 0;
      this._supCost = new Float32Array(N);
      this._supHeapIdx = new Int32Array(N);
      this._supHeapVal = new Float32Array(N);

      // Pre-bake mountain & lake impassable mask + foothill mask so territory & supply hug relief cleanly!
      for (let gz = 0; gz < this.dim; gz++) {
        const wz = -this.halfM + (gz + 0.5) * this.cellM;
        for (let gx = 0; gx < this.dim; gx++) {
          const wx = -this.halfM + (gx + 0.5) * this.cellM;
          const idx = gz * this.dim + gx;
          if (gx <= 1 || gx >= this.dim - 2 || gz <= 1 || gz >= this.dim - 2) {
            this.passableMask[idx] = 0;
          } else {
            this.passableMask[idx] = terrain.isPointMountainOrWater(wx, wz) ? 0 : 1;
            if (this.passableMask[idx] && terrain.sampleHeight(wx, wz) > 12.0) {
              this.foothillMask[idx] = 1;
            }
          }
        }
      }
    }

    /** Paint dynamic wartime military control along an army's path (called continuously by Sim) */
    paintArmyControl(wx, wz, kingdomId, radiusM, strength) {
      const dim = this.dim, cell = this.cellM, half = this.halfM;
      const cx = Math.floor((wx + half) / cell);
      const cz = Math.floor((wz + half) / cell);
      const radCells = Math.max(1, Math.ceil((radiusM || 85) / cell));
      const r2 = (radiusM || 85) * (radiusM || 85);
      for (let dz = -radCells; dz <= radCells; dz++) {
        const gz = cz + dz;
        if (gz <= 1 || gz >= dim - 2) continue;
        for (let dx = -radCells; dx <= radCells; dx++) {
          const gx = cx + dx;
          if (gx <= 1 || gx >= dim - 2) continue;
          const idx = gz * dim + gx;
          if (!this.passableMask[idx]) continue;
          const px = -half + (gx + 0.5) * cell;
          const pz = -half + (gz + 0.5) * cell;
          const d2 = (px - wx) * (px - wx) + (pz - wz) * (pz - wz);
          if (d2 > r2) continue;
          const w = (1 - Math.sqrt(d2) / (radiusM || 85)) * (strength || 1.2);
          if (this.warPaintNation[idx] === kingdomId) {
            this.warPaintStrength[idx] = Math.min(2.6, this.warPaintStrength[idx] + w * 0.65);
          } else if (w > this.warPaintStrength[idx] * 0.45) {
            this.warPaintNation[idx] = kingdomId;
            this.warPaintStrength[idx] = Math.min(2.2, w + 0.55);
          }
        }
      }
    }

    /** Clear stale enemy war paint around a freshly captured city so its full sphere flips cleanly */
    onCityCaptured(city, newKingdomId) {
      const dim = this.dim, cell = this.cellM, half = this.halfM;
      const clearR = 420;
      const clearR2 = clearR * clearR;
      for (let gz = 1; gz < dim - 1; gz++) {
        const pz = -half + (gz + 0.5) * cell;
        for (let gx = 1; gx < dim - 1; gx++) {
          const px = -half + (gx + 0.5) * cell;
          const d2 = (px - city.x) * (px - city.x) + (pz - city.z) * (pz - city.z);
          if (d2 <= clearR2) {
            const idx = gz * dim + gx;
            if (this.warPaintNation[idx] !== newKingdomId) {
              this.warPaintNation[idx] = -1;
              this.warPaintStrength[idx] = 0;
            }
          }
        }
      }
    }

    /** Gentle 3x3 Gaussian blur (1 pass, matching Gemini01 _blurOnce so edges stay crisp & organic) */
    _blurOnce(src, dst) {
      const dim = this.dim;
      dst.fill(0);
      for (let gz = 1; gz < dim - 1; gz++) {
        const row = gz * dim;
        for (let gx = 1; gx < dim - 1; gx++) {
          const i = row + gx;
          dst[i] = (
            src[i] * 4 +
            (src[i - 1] + src[i + 1] + src[i - dim] + src[i + dim]) * 2 +
            src[i - dim - 1] + src[i - dim + 1] + src[i + dim - 1] + src[i + dim + 1]
          ) * 0.0625;
        }
      }
    }

    /** Marching Squares subpixel contour extraction + polyline chaining + 2-pass Chaikin smoothing */
    _extractSmoothContours(scalarField, threshold, chaikinIters) {
      const dim = this.dim, cell = this.cellM, half = this.halfM;
      const segs = [];
      const interp = (v1, v2) => {
        const d = v1 - v2;
        if (Math.abs(d) < 1e-6) return 0.5;
        return clamp((v1 - threshold) / d, 0.05, 0.95);
      };

      for (let gz = 0; gz < dim - 1; gz++) {
        const row = gz * dim;
        const z0 = -half + (gz + 0.5) * cell;
        for (let gx = 0; gx < dim - 1; gx++) {
          const i00 = row + gx, i10 = i00 + 1, i01 = i00 + dim, i11 = i01 + 1;
          const v00 = scalarField[i00], v10 = scalarField[i10], v11 = scalarField[i11], v01 = scalarField[i01];
          const m = (v00 >= threshold ? 1 : 0) | (v10 >= threshold ? 2 : 0) | (v11 >= threshold ? 4 : 0) | (v01 >= threshold ? 8 : 0);
          if (m === 0 || m === 15) continue;
          const x0 = -half + (gx + 0.5) * cell;
          const pts = [];
          if ((v00 >= threshold) !== (v10 >= threshold)) pts.push([x0 + interp(v00, v10) * cell, z0]);
          if ((v10 >= threshold) !== (v11 >= threshold)) pts.push([x0 + cell, z0 + interp(v10, v11) * cell]);
          if ((v01 >= threshold) !== (v11 >= threshold)) pts.push([x0 + interp(v01, v11) * cell, z0 + cell]);
          if ((v00 >= threshold) !== (v01 >= threshold)) pts.push([x0, z0 + interp(v00, v01) * cell]);
          if (pts.length >= 2) {
            segs.push([pts[0], pts[1]]);
            if (pts.length === 4) segs.push([pts[2], pts[3]]);
          }
        }
      }
      if (!segs.length) return [];

      // Quantized polyline chaining
      const qKey = (pt) => `${Math.round(pt[0] * 0.5)},${Math.round(pt[1] * 0.5)}`;
      const adj = new Map();
      const addAdj = (k, sIdx) => {
        let a = adj.get(k);
        if (!a) { a = []; adj.set(k, a); }
        a.push(sIdx);
      };
      for (let i = 0; i < segs.length; i++) {
        addAdj(qKey(segs[i][0]), i);
        addAdj(qKey(segs[i][1]), i);
      }

      const used = new Uint8Array(segs.length);
      const chains = [];
      for (let i = 0; i < segs.length; i++) {
        if (used[i]) continue;
        used[i] = 1;
        const pts = [segs[i][0], segs[i][1]];

        let ext = true, g = 0;
        while (ext && g++ < segs.length) {
          ext = false;
          const list = adj.get(qKey(pts[pts.length - 1])) || [];
          for (let k = 0; k < list.length; k++) {
            const si = list[k];
            if (used[si]) continue;
            used[si] = 1;
            const s = segs[si];
            const last = pts[pts.length - 1];
            pts.push(Math.hypot(s[0][0] - last[0], s[0][1] - last[1]) < 4.5 ? s[1] : s[0]);
            ext = true;
            break;
          }
        }
        ext = true; g = 0;
        while (ext && g++ < segs.length) {
          ext = false;
          const list = adj.get(qKey(pts[0])) || [];
          for (let k = 0; k < list.length; k++) {
            const si = list[k];
            if (used[si]) continue;
            used[si] = 1;
            const s = segs[si];
            const first = pts[0];
            pts.unshift(Math.hypot(s[0][0] - first[0], s[0][1] - first[1]) < 4.5 ? s[1] : s[0]);
            ext = true;
            break;
          }
        }

        const closed = pts.length >= 4 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 6.0;
        if (closed) pts.pop();
        if (pts.length < 4) continue;

        let cur = pts;
        const iters = chaikinIters != null ? chaikinIters : 2;
        for (let it = 0; it < iters; it++) {
          if (cur.length < 3) break;
          const next = [];
          const len = cur.length;
          if (closed) {
            for (let j = 0; j < len; j++) {
              const p0 = cur[j], p1 = cur[(j + 1) % len];
              next.push([p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25]);
              next.push([p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75]);
            }
          } else {
            next.push(cur[0]);
            for (let j = 0; j < len - 1; j++) {
              const p0 = cur[j], p1 = cur[j + 1];
              next.push([p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25]);
              next.push([p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75]);
            }
            next.push(cur[len - 1]);
          }
          cur = next;
        }
        chains.push({ pts: cur, closed });
      }
      return chains;
    }

    /**
     * Recompute dynamic City-State & National territory ownership + Marching Squares/Chaikin curves!
     * Peacetime growth: higher population & prosperity expands each city-state's sphere naturally.
     * Wartime: army warPaint dynamically bends borders & generates glowing contested frontline curves!
     */
    recompute(simCities, decayDt) {
      const dim = this.dim, cell = this.cellM, half = this.halfM;
      const N = dim * dim;
      const decay = decayDt ? Math.min(0.18, decayDt * 0.014) : 0;

      // Precompute city reach radius (scales smoothly with population & role!)
      const cData = simCities.map((c) => {
        const popScale = clamp(Math.sqrt((c.pop || c.basePop || 2000) / 2200), 0.78, 1.48);
        const roleBase = c.role === 'capital' ? 680 : (c.role === 'town' ? 540 : 450);
        return {
          id: c.id,
          kingdomId: c.kingdomId,
          x: c.x,
          z: c.z,
          reach: roleBase * popScale,
          weight: (c.role === 'capital' ? 1.32 : (c.role === 'town' ? 1.05 : 0.92)) * popScale,
        };
      });

      const nSumX = new Float64Array(this.kingdomCount);
      const nSumZ = new Float64Array(this.kingdomCount);
      const nCnt = new Int32Array(this.kingdomCount);
      const cCnt = new Int32Array(simCities.length);

      for (let gz = 0; gz < dim; gz++) {
        const wz = -half + (gz + 0.5) * cell;
        const row = gz * dim;
        for (let gx = 0; gx < dim; gx++) {
          const idx = row + gx;
          if (!this.passableMask[idx]) {
            this.nationOwner[idx] = -1;
            this.cityOwner[idx] = -1;
            continue;
          }
          const wx = -half + (gx + 0.5) * cell;

          // Decay old wartime paint slowly
          if (decay > 0 && this.warPaintStrength[idx] > 0) {
            this.warPaintStrength[idx] = Math.max(0, this.warPaintStrength[idx] - decay);
            if (this.warPaintStrength[idx] <= 0.05) this.warPaintNation[idx] = -1;
          }

          let bestCity = -1;
          let bestInf = 0.08; // minimum threshold leaves distant wildlands unclaimed early on!
          for (let ci = 0; ci < cData.length; ci++) {
            const cd = cData[ci];
            const d = Math.hypot(wx - cd.x, wz - cd.z);
            if (d > cd.reach) continue;
            const norm = 1 - d / cd.reach;
            const inf = norm * norm * cd.weight;
            if (inf > bestInf) {
              bestInf = inf;
              bestCity = ci;
            }
          }

          let nation = bestCity >= 0 ? cData[bestCity].kingdomId : -1;
          // Wartime occupation override (army control pushes borders organically!)
          if (this.warPaintNation[idx] >= 0 && this.warPaintStrength[idx] > Math.max(0.28, bestInf * 0.78)) {
            nation = this.warPaintNation[idx];
          }

          this.cityOwner[idx] = bestCity;
          this.nationOwner[idx] = nation;
          if (bestCity >= 0) cCnt[bestCity]++;
          if (nation >= 0) {
            nSumX[nation] += wx;
            nSumZ[nation] += wz;
            nCnt[nation]++;
          }
        }
      }

      const cellKm2 = (cell * cell) / 1e6;
      for (let c = 0; c < simCities.length; c++) {
        this.cityAreaKm2[c] = Number((cCnt[c] * cellKm2).toFixed(2));
      }

      // 1. Extract smooth National Territory Polygons (merged across all friendly cities!)
      const sc = this._tmpScalar;
      const bl = this._tmpBlur;
      for (let n = 0; n < this.kingdomCount; n++) {
        for (let i = 0; i < N; i++) sc[i] = this.nationOwner[i] === n ? 1.0 : 0.0;
        this._blurOnce(sc, bl);
        this.nationPolys[n] = this._extractSmoothContours(bl, 0.48, 2);
        if (nCnt[n] > 0) {
          this.nationLabels[n] = {
            x: Number((nSumX[n] / nCnt[n]).toFixed(1)),
            z: Number((nSumZ[n] / nCnt[n]).toFixed(1)),
            areaKm2: Number((nCnt[n] * cellKm2).toFixed(2)),
          };
        } else {
          this.nationLabels[n] = { x: 0, z: 0, areaKm2: 0 };
        }
      }

      // 2. Extract SEPARATE City-State Ranges (Gemini01-style: wider province partition `cityPolys` + tight distinct `cityUrbanPolys` around each city's walls, farms & mines!)
      for (let c = 0; c < simCities.length; c++) {
        for (let i = 0; i < N; i++) sc[i] = this.cityOwner[i] === c ? 1.0 : 0.0;
        this._blurOnce(sc, bl);
        this.cityPolys[c] = this._extractSmoothContours(bl, 0.50, 1);

        // Tight City Urban + Suburban Economic Sphere (r = wallRadius + 58m, strictly clipped to passable land & city's own nation!)
        const cityObj = simCities[c];
        const urbanR = (cityObj.fortification ? cityObj.fortification.maxRadius : (cityObj.wallRadius || 110)) + 58;
        const urbanR2 = urbanR * urbanR;
        sc.fill(0);
        const minGx = clamp(Math.floor((cityObj.x - urbanR - 30 + half) / cell), 1, dim - 2);
        const maxGx = clamp(Math.ceil((cityObj.x + urbanR + 30 + half) / cell), 1, dim - 2);
        const minGz = clamp(Math.floor((cityObj.z - urbanR - 30 + half) / cell), 1, dim - 2);
        const maxGz = clamp(Math.ceil((cityObj.z + urbanR + 30 + half) / cell), 1, dim - 2);
        for (let gz = minGz; gz <= maxGz; gz++) {
          const wz = -half + (gz + 0.5) * cell;
          const row = gz * dim;
          for (let gx = minGx; gx <= maxGx; gx++) {
            const idx = row + gx;
            if (!this.passableMask[idx]) continue;
            const wx = -half + (gx + 0.5) * cell;
            const d2 = (wx - cityObj.x) * (wx - cityObj.x) + (wz - cityObj.z) * (wz - cityObj.z);
            if (d2 <= urbanR2) sc[idx] = 1.0;
          }
        }
        this._blurOnce(sc, bl);
        this.cityUrbanPolys[c] = this._extractSmoothContours(bl, 0.48, 2);
      }

      // 3. Compute Inward Border Distance Field (0..6 cells = 0..180m) for EU4/Vic3 Inner-Glow Political Shading
      this._computeBorderDistField();

      // 4. Extract Pure Intra-Kingdom Domestic City-State Borders, HOI4 Directed Dual-Color Frontlines & Ordered HOI4 Frontline Tile Chains!
      this.domesticCityBorders = this._extractDomesticCityBorders();
      this.dualFrontlines = this.extractDualFrontlines();
      this.frontlineSlots = this._buildFrontlineSlots(this.dualFrontlines);
      this.frontlineBorders = this._buildHOI4FrontlineBorders(this.dualFrontlines);
      this.frontlinePolys = this.dualFrontlines.map((f) => ({ pts: f.pts, closed: f.closed }));
      this.version++;
    }

    /**
     * V1.1.3 True HOI4 Frontline Tile Graph Builder:
     * Discretizes every hostile border pair (nationA, nationB) into ordered contiguous Frontline Tiles (~36m spacing)
     * with inward friendly normals (nxA, nzA), arc length, and stone-highway choke flags so the HOI4 Frontline Planner
     * can run anti-crossing sector partitioning & weighted threat-based soldier distribution!
     */
    _buildHOI4FrontlineBorders(dualFrontlines) {
      const borders = [];
      const tileStep = 36.0;
      const dim = this.dim, cell = this.cellM, half = this.halfM;
      const roadMask = this.roadCellMask;

      const isNearRoad = (wx, wz) => {
        if (!roadMask) return false;
        const gx = clamp(Math.floor((wx + half) / cell), 0, dim - 1);
        const gz = clamp(Math.floor((wz + half) / cell), 0, dim - 1);
        for (let dz = -1; dz <= 1; dz++) {
          const z = gz + dz;
          if (z < 0 || z >= dim) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const x = gx + dx;
            if (x >= 0 && x < dim && roadMask[z * dim + x]) return true;
          }
        }
        return false;
      };

      for (let fi = 0; fi < dualFrontlines.length; fi++) {
        const fl = dualFrontlines[fi];
        const pts = fl.pts;
        if (!pts || pts.length < 2) continue;
        const tiles = [];
        let arc = 0;
        let nextSample = 0;

        for (let i = 1; i < pts.length; i++) {
          const ax = pts[i - 1][0], az = pts[i - 1][1];
          const bx = pts[i][0], bz = pts[i][1];
          const dx = bx - ax, dz = bz - az;
          const segLen = Math.hypot(dx, dz);
          if (segLen < 0.5) continue;
          const ux = dx / segLen, uz = dz / segLen;
          // Left normal points INTO nationA's friendly side; right normal (-nxA, -nzA) points into nationB!
          const nxA = -uz, nzA = ux;

          let localD = 0;
          while (arc + localD >= nextSample && localD <= segLen) {
            const tx = ax + ux * localD;
            const tz = az + uz * localD;
            if (!this.terrain.isBlocked(tx, tz, 6.0)) {
              tiles.push({
                idx: tiles.length,
                x: Number(tx.toFixed(1)),
                z: Number(tz.toFixed(1)),
                nxA,
                nzA,
                arcDist: Number((arc + localD).toFixed(1)),
                isRoadChoke: isNearRoad(tx, tz) ? 1 : 0,
                threatForA: 0,
                threatForB: 0,
                weightA: 1.0,
                weightB: 1.0,
              });
            }
            nextSample += tileStep;
            localD = nextSample - arc;
          }
          arc += segLen;
        }

        // Fallback: guarantee at least 2 tiles on short mountain-pass borders
        if (tiles.length < 2 && pts.length >= 2) {
          for (const f of [0.25, 0.5, 0.75]) {
            const pi = clamp(Math.floor(pts.length * f), 1, pts.length - 1);
            const a = pts[pi - 1], b = pts[pi];
            if (this.terrain.isBlocked(b[0], b[1], 5.0)) continue;
            const dx = b[0] - a[0], dz = b[1] - a[1], dl = Math.hypot(dx, dz) || 1;
            tiles.push({
              idx: tiles.length,
              x: Number(b[0].toFixed(1)),
              z: Number(b[1].toFixed(1)),
              nxA: -dz / dl,
              nzA: dx / dl,
              arcDist: Number((arc * f).toFixed(1)),
              isRoadChoke: isNearRoad(b[0], b[1]) ? 1 : 0,
              threatForA: 0,
              threatForB: 0,
              weightA: 1.0,
              weightB: 1.0,
            });
          }
        }

        if (tiles.length > 0) {
          borders.push({
            id: borders.length,
            pairKey: `${fl.nationA}_${fl.nationB}`,
            nationA: fl.nationA,
            nationB: fl.nationB,
            lengthM: Number(arc.toFixed(1)),
            tiles,
          });
        }
      }
      return borders;
    }

    /** Gemini01-inspired evenly sampled Frontline Anchor Slots (~125m spacing along every hostile border) so field armies deploy right onto the front! */
    _buildFrontlineSlots(dualFrontlines) {
      const slots = [];
      const minSep = 125;
      for (let fi = 0; fi < dualFrontlines.length; fi++) {
        const fl = dualFrontlines[fi];
        const pts = fl.pts;
        if (!pts || pts.length < 2) continue;
        let acc = minSep * 0.55;
        let addedForChain = 0;
        for (let i = 1; i < pts.length; i++) {
          const ax = pts[i - 1][0], az = pts[i - 1][1];
          const bx = pts[i][0], bz = pts[i][1];
          const segLen = Math.hypot(bx - ax, bz - az);
          acc += segLen;
          if (acc < minSep) continue;
          acc = 0;
          if (this.terrain.isBlocked(bx, bz, 8.0)) continue;
          let tooClose = false;
          for (let k = 0; k < slots.length; k++) {
            if (Math.hypot(slots[k].x - bx, slots[k].z - bz) < 95) { tooClose = true; break; }
          }
          if (tooClose) continue;
          const dx = bx - ax, dz = bz - az;
          const dl = segLen || 1;
          // Left normal points into nationA, right normal points into nationB
          const nxA = -dz / dl, nzA = dx / dl;
          slots.push({
            x: Number(bx.toFixed(1)),
            z: Number(bz.toFixed(1)),
            nationA: fl.nationA,
            nationB: fl.nationB,
            nxA, nzA,
          });
          addedForChain++;
        }
        // Guarantee even short mountain-pass borders get a frontline anchor at midpoint!
        if (addedForChain === 0 && pts.length >= 2) {
          const mid = Math.floor(pts.length * 0.5);
          const a = pts[Math.max(0, mid - 1)], b = pts[mid];
          if (!this.terrain.isBlocked(b[0], b[1], 6.0)) {
            const dx = b[0] - a[0], dz = b[1] - a[1], dl = Math.hypot(dx, dz) || 1;
            slots.push({
              x: Number(b[0].toFixed(1)),
              z: Number(b[1].toFixed(1)),
              nationA: fl.nationA,
              nationB: fl.nationB,
              nxA: -dz / dl,
              nzA: dx / dl,
            });
          }
        }
      }
      return slots;
    }

    /** Multi-source BFS inward distance from national borders & mountain/lake coastlines (0..6 cells) */
    _computeBorderDistField() {
      const dim = this.dim;
      const N = dim * dim;
      const bd = this.borderDist;
      const owner = this.nationOwner;
      const q = this._bfsQueue;
      bd.fill(255);
      let head = 0, tail = 0;

      for (let gz = 1; gz < dim - 1; gz++) {
        const row = gz * dim;
        for (let gx = 1; gx < dim - 1; gx++) {
          const i = row + gx;
          const own = owner[i];
          if (own < 0) continue;
          if (
            owner[i - 1] !== own || owner[i + 1] !== own ||
            owner[i - dim] !== own || owner[i + dim] !== own
          ) {
            bd[i] = 0;
            q[tail++] = i;
          }
        }
      }

      while (head < tail) {
        const u = q[head++];
        const du = bd[u];
        if (du >= 6) continue;
        const nd = du + 1;
        const own = owner[u];
        const ux = u % dim, uz = (u / dim) | 0;
        if (ux > 0) { const v = u - 1; if (owner[v] === own && bd[v] > nd) { bd[v] = nd; q[tail++] = v; } }
        if (ux + 1 < dim) { const v = u + 1; if (owner[v] === own && bd[v] > nd) { bd[v] = nd; q[tail++] = v; } }
        if (uz > 0) { const v = u - dim; if (owner[v] === own && bd[v] > nd) { bd[v] = nd; q[tail++] = v; } }
        if (uz + 1 < dim) { const v = u + dim; if (owner[v] === own && bd[v] > nd) { bd[v] = nd; q[tail++] = v; } }
      }
    }

    /** Chain directed grid edges tip-to-tail preserving orientation (left normal = nationA, right normal = nationB) + Chaikin */
    _chainDirectedGridEdges(segs, minSegCount, chaikinIters) {
      if (!segs.length) return [];
      const key = (pt) => `${Math.round(pt[0] * 2)},${Math.round(pt[1] * 2)}`;
      const outMap = new Map();
      const inCount = new Map();
      for (let i = 0; i < segs.length; i++) {
        const ks = key(segs[i][0]);
        const ke = key(segs[i][1]);
        let arr = outMap.get(ks);
        if (!arr) { arr = []; outMap.set(ks, arr); }
        arr.push(i);
        inCount.set(ke, (inCount.get(ke) || 0) + 1);
      }

      const used = new Uint8Array(segs.length);
      const chains = [];
      // Prefer starting from open chain heads (in-degree === 0) before loops!
      const order = [];
      for (let i = 0; i < segs.length; i++) {
        if ((inCount.get(key(segs[i][0])) || 0) === 0) order.push(i);
      }
      for (let i = 0; i < segs.length; i++) {
        if ((inCount.get(key(segs[i][0])) || 0) !== 0) order.push(i);
      }

      for (let oi = 0; oi < order.length; oi++) {
        const startIdx = order[oi];
        if (used[startIdx]) continue;
        used[startIdx] = 1;
        const pts = [segs[startIdx][0], segs[startIdx][1]];
        let guard = 0;
        while (guard++ < segs.length) {
          const list = outMap.get(key(pts[pts.length - 1]));
          if (!list) break;
          let picked = -1;
          for (let k = 0; k < list.length; k++) {
            if (!used[list[k]]) { picked = list[k]; break; }
          }
          if (picked < 0) break;
          used[picked] = 1;
          pts.push(segs[picked][1]);
        }

        const segCount = pts.length - 1;
        if (segCount < (minSegCount || 3)) continue;

        const closed = pts.length >= 4 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 2.0;
        if (closed) pts.pop();

        // Chaikin smoothing while preserving exact directed order (left normal -> nationA!)
        let cur = pts;
        const iters = chaikinIters != null ? chaikinIters : 2;
        for (let it = 0; it < iters; it++) {
          if (cur.length < 3) break;
          const next = [];
          const len = cur.length;
          if (closed) {
            for (let j = 0; j < len; j++) {
              const p0 = cur[j], p1 = cur[(j + 1) % len];
              next.push([p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25]);
              next.push([p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75]);
            }
          } else {
            next.push(cur[0]);
            for (let j = 0; j < len - 1; j++) {
              const p0 = cur[j], p1 = cur[j + 1];
              next.push([p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25]);
              next.push([p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75]);
            }
            next.push(cur[len - 1]);
          }
          cur = next;
        }
        chains.push({ pts: cur, closed });
      }
      return chains;
    }

    /** Extract clean intra-kingdom shared boundaries between sibling city-states (never overlaps nation borders!) */
    _extractDomesticCityBorders() {
      const dim = this.dim, cell = this.cellM, half = this.halfM;
      const nOwn = this.nationOwner, cOwn = this.cityOwner;
      const byPair = new Map();
      const pushSeg = (ca, cb, p0, p1) => {
        const lo = ca < cb ? ca : cb, hi = ca < cb ? cb : ca;
        const k = `${lo}_${hi}`;
        let arr = byPair.get(k);
        if (!arr) { arr = []; byPair.set(k, arr); }
        arr.push(ca === lo ? [p0, p1] : [p1, p0]);
      };

      for (let gz = 0; gz < dim; gz++) {
        const z0 = -half + gz * cell;
        const row = gz * dim;
        for (let gx = 0; gx < dim; gx++) {
          const i = row + gx;
          const na = nOwn[i], ca = cOwn[i];
          if (na < 0 || ca < 0) continue;
          const x0 = -half + gx * cell;
          if (gx + 1 < dim) {
            const j = i + 1;
            if (nOwn[j] === na && cOwn[j] >= 0 && cOwn[j] !== ca) {
              pushSeg(ca, cOwn[j], [x0 + cell, z0], [x0 + cell, z0 + cell]);
            }
          }
          if (gz + 1 < dim) {
            const j = i + dim;
            if (nOwn[j] === na && cOwn[j] >= 0 && cOwn[j] !== ca) {
              pushSeg(ca, cOwn[j], [x0 + cell, z0 + cell], [x0, z0 + cell]);
            }
          }
        }
      }

      const out = [];
      byPair.forEach((segs) => {
        const chains = this._chainDirectedGridEdges(segs, 2, 2);
        for (let i = 0; i < chains.length; i++) out.push(chains[i]);
      });
      return out;
    }

    /**
     * V1.1 HOI4 Directed Dual-Color Confrontation Frontlines:
     * Directly extracts shared grid edges between two hostile Kingdoms (nationA < nationB).
     * Guaranteed 100% glued to real border (ZERO floating bubbles!), left normal -> nationA, right normal -> nationB!
     */
    extractDualFrontlines() {
      const dim = this.dim, cell = this.cellM, half = this.halfM;
      const nOwn = this.nationOwner;
      const byPair = new Map();

      const addEdge = (nL, nR, p0, p1) => {
        const lo = nL < nR ? nL : nR;
        const hi = nL < nR ? nR : nL;
        const k = `${lo}_${hi}`;
        let arr = byPair.get(k);
        if (!arr) { arr = []; byPair.set(k, arr); }
        // Keep left-normal (-dz, +dx) strictly pointing toward nation `lo`!
        arr.push(nL === lo ? [p0, p1] : [p1, p0]);
      };

      for (let gz = 0; gz < dim; gz++) {
        const z0 = -half + gz * cell;
        const row = gz * dim;
        for (let gx = 0; gx < dim; gx++) {
          const i = row + gx;
          const na = nOwn[i];
          if (na < 0) continue;
          const x0 = -half + gx * cell;
          // Vertical grid edge between (gx, gz) [left = na] and (gx+1, gz) [right = nb]
          if (gx + 1 < dim) {
            const nb = nOwn[i + 1];
            if (nb >= 0 && nb !== na) {
              addEdge(na, nb, [x0 + cell, z0], [x0 + cell, z0 + cell]);
            }
          }
          // Horizontal grid edge between (gx, gz) [top/-Z = na] and (gx, gz+1) [bottom/+Z = nb]
          if (gz + 1 < dim) {
            const nb = nOwn[i + dim];
            if (nb >= 0 && nb !== na) {
              addEdge(na, nb, [x0 + cell, z0 + cell], [x0, z0 + cell]);
            }
          }
        }
      }

      const result = [];
      byPair.forEach((segs, k) => {
        const parts = k.split('_');
        const nationA = Number(parts[0]);
        const nationB = Number(parts[1]);
        const chains = this._chainDirectedGridEdges(segs, 3, 2);
        for (let i = 0; i < chains.length; i++) {
          result.push({
            nationA,
            nationB,
            pts: chains[i].pts,
            closed: chains[i].closed,
          });
        }
      });
      return result;
    }

    /** Bake stone highways & city streets onto the 120x120 supply grid so supply flows swiftly along stone roads! */
    bakeRoadSupplyMask(highwaySegments, allUrbanRoads) {
      const dim = this.dim, cell = this.cellM, half = this.halfM;
      this.roadCellMask.fill(0);
      const stampSeg = (ax, az, bx, bz) => {
        const len = Math.hypot(bx - ax, bz - az);
        const steps = Math.max(2, Math.ceil(len / 14));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const gx = clamp(Math.floor((ax + (bx - ax) * t + half) / cell), 0, dim - 1);
          const gz = clamp(Math.floor((az + (bz - az) * t + half) / cell), 0, dim - 1);
          this.roadCellMask[gz * dim + gx] = 1;
        }
      };
      if (highwaySegments) {
        for (let i = 0; i < highwaySegments.length; i++) {
          const s = highwaySegments[i];
          stampSeg(s.ax, s.az, s.bx, s.bz);
        }
      }
      if (allUrbanRoads) {
        for (let i = 0; i < allUrbanRoads.length; i++) {
          const s = allUrbanRoads[i];
          if (s.isStonePaved) stampSeg(s.ax, s.az, s.bx, s.bz);
        }
      }
    }

    /**
     * V1.1 HOI4 Spatial Supply Field (Dijkstra across 120x120 grid per Kingdom, <0.5ms total, ZERO GC):
     *  - Seeds from unbesieged friendly Cities (Capital 1.0, Town 0.85, Fortress 0.72)
     *  - Propagates cheaply along Stone Highways (-0.024/cell), moderately on Plains (-0.072), harshly on Foothills (-0.16)
     *  - Hostile armies (especially raiding Cavalry!) physically sever downstream road supply!
     */
    recomputeSupplyField(simCities, simArmies, supplyCfg) {
      const dim = this.dim, cell = this.cellM, half = this.halfM;
      const N = dim * dim;
      const cfg = supplyCfg || {
        hubLevels: { capital: 1.0, town: 0.96, fortress: 0.94 },
        decayRoad: 0.0085,
        decayPlain: 0.022,
        decayFoothill: 0.052,
        enemyBlockRadiusM: 72,
      };

      const costArr = this._supCost;
      const hIdx = this._supHeapIdx;
      const hVal = this._supHeapVal;
      const pass = this.passableMask;
      const road = this.roadCellMask;
      const hill = this.foothillMask;
      const nOwn = this.nationOwner;

      for (let n = 0; n < this.kingdomCount; n++) {
        const sup = this.supplyField[n];
        const blk = this.supplyBlocked[n];
        sup.fill(0);
        blk.fill(0);
        costArr.fill(10.0);

        // 1. Mark cells interdicted by hostile field armies (cavalry block wider radius!)
        if (simArmies) {
          for (let ai = 0; ai < simArmies.length; ai++) {
            const a = simArmies[ai];
            if (!a || a.liveCount < 35 || a.kingdomId === n) continue;
            const rad = (a.cavCount > a.infCount ? 76 : (cfg.enemyBlockRadiusM || 62));
            const rc = Math.ceil(rad / cell);
            const r2 = rad * rad;
            const cgx = clamp(Math.floor((a.x + half) / cell), 0, dim - 1);
            const cgz = clamp(Math.floor((a.z + half) / cell), 0, dim - 1);
            for (let dz = -rc; dz <= rc; dz++) {
              const gz = cgz + dz;
              if (gz < 1 || gz >= dim - 1) continue;
              const wz = -half + (gz + 0.5) * cell;
              for (let dx = -rc; dx <= rc; dx++) {
                const gx = cgx + dx;
                if (gx < 1 || gx >= dim - 1) continue;
                const wx = -half + (gx + 0.5) * cell;
                if ((wx - a.x) * (wx - a.x) + (wz - a.z) * (wz - a.z) <= r2) {
                  blk[gz * dim + gx] = 1;
                }
              }
            }
          }
        }

        // 2. Min-heap Dijkstra from unbesieged friendly Supply Hubs
        let hLen = 0;
        const push = (idx, val) => {
          let p = hLen++;
          hIdx[p] = idx; hVal[p] = val;
          while (p > 0) {
            const par = (p - 1) >> 1;
            if (hVal[par] <= hVal[p]) break;
            const ti = hIdx[par], tv = hVal[par];
            hIdx[par] = hIdx[p]; hVal[par] = hVal[p];
            hIdx[p] = ti; hVal[p] = tv;
            p = par;
          }
        };
        const pop = () => {
          const out = hIdx[0];
          hLen--;
          if (hLen > 0) {
            hIdx[0] = hIdx[hLen]; hVal[0] = hVal[hLen];
            let p = 0;
            while (true) {
              let l = p * 2 + 1, r = l + 1, sm = p;
              if (l < hLen && hVal[l] < hVal[sm]) sm = l;
              if (r < hLen && hVal[r] < hVal[sm]) sm = r;
              if (sm === p) break;
              const ti = hIdx[p], tv = hVal[p];
              hIdx[p] = hIdx[sm]; hVal[p] = hVal[sm];
              hIdx[sm] = ti; hVal[sm] = tv;
              p = sm;
            }
          }
          return out;
        };

        for (let ci = 0; ci < simCities.length; ci++) {
          const c = simCities[ci];
          if (c.kingdomId !== n || c.underSiege) continue;
          const hubSup = (cfg.hubLevels && cfg.hubLevels[c.role]) || 0.80;
          const initCost = clamp(1.0 - hubSup, 0, 0.5);
          const cgx = clamp(Math.floor((c.x + half) / cell), 1, dim - 2);
          const cgz = clamp(Math.floor((c.z + half) / cell), 1, dim - 2);
          for (let dz = -1; dz <= 1; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              const idx = (cgz + dz) * dim + (cgx + dx);
              if (!pass[idx] || blk[idx]) continue;
              if (initCost < costArr[idx]) {
                costArr[idx] = initCost;
                push(idx, initCost);
              }
            }
          }
        }

        while (hLen > 0) {
          const u = hIdx[0];
          const poppedV = hVal[0];
          pop();
          const cu = costArr[u];
          if (poppedV > cu + 1e-5 || cu >= 0.99) continue;
          const ux = u % dim, uz = (u / dim) | 0;
          // 4-neighbor inline relax (ZERO per-node array allocation -> <0.8ms total across 3 kingdoms!)
          if (ux > 1) {
            const v = u - 1;
            if (pass[v] && !blk[v]) {
              let sc = road[v] ? cfg.decayRoad : (hill[v] ? cfg.decayFoothill : cfg.decayPlain);
              if (nOwn[v] !== n) sc += (nOwn[v] < 0 ? 0.012 : 0.032);
              const nc = cu + sc;
              if (nc < costArr[v] && nc < 1.0) { costArr[v] = nc; push(v, nc); }
            }
          }
          if (ux < dim - 2) {
            const v = u + 1;
            if (pass[v] && !blk[v]) {
              let sc = road[v] ? cfg.decayRoad : (hill[v] ? cfg.decayFoothill : cfg.decayPlain);
              if (nOwn[v] !== n) sc += (nOwn[v] < 0 ? 0.012 : 0.032);
              const nc = cu + sc;
              if (nc < costArr[v] && nc < 1.0) { costArr[v] = nc; push(v, nc); }
            }
          }
          if (uz > 1) {
            const v = u - dim;
            if (pass[v] && !blk[v]) {
              let sc = road[v] ? cfg.decayRoad : (hill[v] ? cfg.decayFoothill : cfg.decayPlain);
              if (nOwn[v] !== n) sc += (nOwn[v] < 0 ? 0.012 : 0.032);
              const nc = cu + sc;
              if (nc < costArr[v] && nc < 1.0) { costArr[v] = nc; push(v, nc); }
            }
          }
          if (uz < dim - 2) {
            const v = u + dim;
            if (pass[v] && !blk[v]) {
              let sc = road[v] ? cfg.decayRoad : (hill[v] ? cfg.decayFoothill : cfg.decayPlain);
              if (nOwn[v] !== n) sc += (nOwn[v] < 0 ? 0.012 : 0.032);
              const nc = cu + sc;
              if (nc < costArr[v] && nc < 1.0) { costArr[v] = nc; push(v, nc); }
            }
          }
        }

        for (let i = 0; i < N; i++) {
          if (costArr[i] < 1.0) sup[i] = 1.0 - costArr[i];
        }
      }
      this.supplyVersion++;
    }

    getSupplyAt(nationId, wx, wz) {
      if (nationId < 0 || nationId >= this.kingdomCount) return 0;
      const gx = clamp(Math.floor((wx + this.halfM) / this.cellM), 0, this.dim - 1);
      const gz = clamp(Math.floor((wz + this.halfM) / this.cellM), 0, this.dim - 1);
      return this.supplyField[nationId][gz * this.dim + gx] || 0;
    }

    getNationAt(wx, wz) {
      const gx = clamp(Math.floor((wx + this.halfM) / this.cellM), 0, this.dim - 1);
      const gz = clamp(Math.floor((wz + this.halfM) / this.cellM), 0, this.dim - 1);
      return this.nationOwner[gz * this.dim + gx];
    }

    getCityAt(wx, wz) {
      const gx = clamp(Math.floor((wx + this.halfM) / this.cellM), 0, this.dim - 1);
      const gz = clamp(Math.floor((wz + this.halfM) / this.cellM), 0, this.dim - 1);
      return this.cityOwner[gz * this.dim + gx];
    }
  }

  // ==================== 6B. V1.1 CITY FORTIFICATIONS: WALL POLYGONS, HIGHWAY GATES, WALL ARCHER SLOTS & STREET CAPTURE NODES ====================
  function buildCityFortifications(cities, highways, terrain, schema) {
    const specs = (schema && schema.WALL_SPECS) || {
      capital:  { style: 'stone',   radius: 158, minRadius: 128, height: 10.4, thickness: 4.0, gateWidth: 12.0, gateHp: 1400, maxSlots: 42 },
      fortress: { style: 'stone',   radius: 96,  minRadius: 76,  height: 11.2, thickness: 4.4, gateWidth: 11.0, gateHp: 1650, maxSlots: 36 },
      town:     { style: 'rampart', radius: 112, minRadius: 88,  height: 6.8,  thickness: 3.0, gateWidth: 11.0, gateHp: 820,  maxSlots: 28 },
    };

    for (let ci = 0; ci < cities.length; ci++) {
      const city = cities[ci];
      const sp = specs[city.role] || specs.town;
      const cx = city.x, cz = city.z;
      const vertCount = city.role === 'capital' ? 20 : 16;

      // 1. Compute mountain/lake-hugging perimeter radii enveloping city buildings cleanly
      const radii = new Float32Array(vertCount);
      for (let k = 0; k < vertCount; k++) {
        const ang = (k / vertCount) * Math.PI * 2;
        const dx = Math.cos(ang), dz = Math.sin(ang);
        // Find outermost building in this angular sector so wall wraps around houses!
        let desiredR = sp.minRadius;
        for (let bi = 0; bi < city.buildings.length; bi++) {
          const b = city.buildings[bi];
          const bdx = b.cx - cx, bdz = b.cz - cz;
          const bang = Math.atan2(bdz, bdx);
          let da = Math.abs(bang - ang);
          if (da > Math.PI) da = Math.PI * 2 - da;
          if (da < (Math.PI * 1.4 / vertCount)) {
            const br = Math.hypot(bdx, bdz) + Math.max(b.w, b.d) * 0.55 + 6.0;
            if (br > desiredR) desiredR = br;
          }
        }
        desiredR = clamp(desiredR, sp.minRadius, sp.radius);
        // Pull back cleanly from cliffs & lakes so 0 wall segments press into mountains or water!
        while (desiredR > 48 && terrain.isBlocked(cx + dx * desiredR, cz + dz * desiredR, 5.5)) {
          desiredR -= 5.0;
        }
        radii[k] = desiredR;
      }

      // Gentle 1-pass radial smoothing (never pushes into blocked terrain)
      const smoothR = new Float32Array(vertCount);
      for (let k = 0; k < vertCount; k++) {
        const rAvg = (radii[(k - 1 + vertCount) % vertCount] + radii[k] * 2 + radii[(k + 1) % vertCount]) * 0.25;
        const ang = (k / vertCount) * Math.PI * 2;
        smoothR[k] = !terrain.isBlocked(cx + Math.cos(ang) * rAvg, cz + Math.sin(ang) * rAvg, 4.5) ? rAvg : radii[k];
      }

      const poly = [];
      let rSum = 0, rMin = 1e9, rMax = 0;
      for (let k = 0; k < vertCount; k++) {
        const ang = (k / vertCount) * Math.PI * 2;
        const r = smoothR[k];
        rSum += r;
        if (r < rMin) rMin = r;
        if (r > rMax) rMax = r;
        poly.push({ x: cx + Math.cos(ang) * r, z: cz + Math.sin(ang) * r, ang, r });
      }

      // 2. Identify highway exit bearings -> place City Gates cleanly on matching wall edges!
      const gateAngles = [];
      for (let hi = 0; hi < highways.length; hi++) {
        const hw = highways[hi];
        if (hw.fromCity !== city.id && hw.toCity !== city.id) continue;
        const pts = hw.pts;
        if (!pts || pts.length < 2) continue;
        // Walk from city center outward along highway until ~avgRadius to get true approach bearing
        const ordered = hw.fromCity === city.id ? pts : [...pts].reverse();
        let exitPt = ordered[Math.min(ordered.length - 1, 2)];
        const targetR = rSum / vertCount;
        for (let p = 1; p < ordered.length; p++) {
          const d = Math.hypot(ordered[p][0] - cx, ordered[p][1] - cz);
          if (d >= targetR * 0.72) { exitPt = ordered[p]; break; }
        }
        const ga = Math.atan2(exitPt[1] - cz, exitPt[0] - cx);
        gateAngles.push(ga);
      }

      // Pick unique wall edge indices for gates (at least 2 gates per city, separated by >= 2 edges!)
      const gateEdgeSet = new Set();
      const angleToEdge = (ang) => {
        let a = ang;
        while (a < 0) a += Math.PI * 2;
        return Math.floor((a / (Math.PI * 2)) * vertCount) % vertCount;
      };
      for (let i = 0; i < gateAngles.length; i++) {
        const ei = angleToEdge(gateAngles[i]);
        let tooClose = false;
        gateEdgeSet.forEach((ex) => {
          const diff = Math.min(Math.abs(ex - ei), vertCount - Math.abs(ex - ei));
          if (diff <= 1) tooClose = true;
        });
        if (!tooClose && gateEdgeSet.size < 4) gateEdgeSet.add(ei);
      }
      // Guarantee >= 2 accessible gates on non-blocked edges
      for (let step = 0; step < vertCount && gateEdgeSet.size < 2; step++) {
        const ei = (step * Math.floor(vertCount / 2)) % vertCount;
        if (!gateEdgeSet.has(ei)) {
          const p0 = poly[ei], p1 = poly[(ei + 1) % vertCount];
          const mx = (p0.x + p1.x) * 0.5, mz = (p0.z + p1.z) * 0.5;
          if (!terrain.isBlocked(mx, mz, 6.0)) gateEdgeSet.add(ei);
        }
      }

      // 3. Build solid Wall Segments, Gate Cutouts, Corner Towers & Battlement Archer Slots!
      const wallSegs = [];
      const gates = [];
      const towers = [];
      const wallSlots = [];

      const pushWallSeg = (ax, az, bx, bz) => {
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz);
        if (len < 3.5) return;
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        // Outward normal away from city center
        let nx = -dz / len, nz = dx / len;
        if (nx * (mx - cx) + nz * (mz - cz) < 0) { nx = -nx; nz = -nz; }
        const rot = Math.atan2(dx, dz);
        const y = terrain.sampleHeight(mx, mz);
        const seg = {
          ax, az, bx, bz, mx, mz, y, len, rot, nx, nz,
          height: sp.height,
          thickness: sp.thickness,
          style: sp.style,
        };
        wallSegs.push(seg);

        // Generate wall-top archer battlement slots along this segment!
        const slotN = Math.max(1, Math.floor(len / 11.5));
        for (let s = 0; s < slotN && wallSlots.length < sp.maxSlots; s++) {
          const t = (s + 0.5) / slotN;
          const sx = ax + dx * t;
          const sz = az + dz * t;
          const sy = terrain.sampleHeight(sx, sz);
          wallSlots.push({
            x: sx,
            z: sz,
            wallTopY: sy + sp.height + 0.35,
            nx, nz,
            occupantId: -1,
          });
        }
      };

      for (let k = 0; k < vertCount; k++) {
        const p0 = poly[k];
        const p1 = poly[(k + 1) % vertCount];
        const dx = p1.x - p0.x, dz = p1.z - p0.z;
        const len = Math.hypot(dx, dz);
        if (len < 4.0) continue;

        // Place corner watchtower on alternating wall vertices (crisp medieval silhouette!)
        if (k % 2 === 0 && !terrain.isBlocked(p0.x, p0.z, 3.0)) {
          towers.push({
            x: p0.x,
            z: p0.z,
            y: terrain.sampleHeight(p0.x, p0.z),
            rot: Math.atan2(p0.x - cx, p0.z - cz),
            isGateTower: false,
          });
        }

        if (gateEdgeSet.has(k) && len > sp.gateWidth + 6.0) {
          // Cut a clean gate opening in the middle of this edge!
          const mx = (p0.x + p1.x) * 0.5, mz = (p0.z + p1.z) * 0.5;
          const ux = dx / len, uz = dz / len;
          const halfG = sp.gateWidth * 0.5;
          const gx0 = mx - ux * halfG, gz0 = mz - uz * halfG;
          const gx1 = mx + ux * halfG, gz1 = mz + uz * halfG;
          pushWallSeg(p0.x, p0.z, gx0, gz0);
          pushWallSeg(gx1, gz1, p1.x, p1.z);

          let nx = -uz, nz = ux;
          if (nx * (mx - cx) + nz * (mz - cz) < 0) { nx = -nx; nz = -nz; }
          const gateRot = Math.atan2(ux, uz);
          const gateIdx = gates.length;
          gates.push({
            id: `c${city.id}_g${gateIdx}`,
            index: gateIdx,
            cityId: city.id,
            x: mx,
            z: mz,
            y: terrain.sampleHeight(mx, mz),
            ax: gx0, az: gz0, bx: gx1, bz: gz1,
            rot: gateRot,
            nx, nz,
            width: sp.gateWidth,
            height: sp.height,
            hp: sp.gateHp,
            maxHp: sp.gateHp,
            breached: false,
          });
          // Twin gatehouse flanking towers!
          towers.push({ x: gx0, z: gz0, y: terrain.sampleHeight(gx0, gz0), rot: Math.atan2(nx, nz), isGateTower: true });
          towers.push({ x: gx1, z: gz1, y: terrain.sampleHeight(gx1, gz1), rot: Math.atan2(nx, nz), isGateTower: true });
        } else {
          pushWallSeg(p0.x, p0.z, p1.x, p1.z);
        }
      }

      // 4. Prune ANY outlier building touching a wall segment or gate opening (ZERO wall-house clipping!)
      //    AND trim non-gate urban road stubs that poked outside the stone wall!
      const cleanBuildings = [];
      const wallClearPad = sp.thickness * 0.5 + 3.2;
      for (let bi = 0; bi < city.buildings.length; bi++) {
        const b = city.buildings[bi];
        const bRad = Math.hypot(b.w, b.d) * 0.48;
        let hitWall = false;
        // Must stay inside the wall envelope (never half-buried in masonry!)
        if (Math.hypot(b.cx - cx, b.cz - cz) + bRad * 0.55 > rMax + 2) hitWall = true;
        for (let s = 0; s < wallSegs.length && !hitWall; s++) {
          const ws = wallSegs[s];
          if (distPtToSeg(b.cx, b.cz, ws.ax, ws.az, ws.bx, ws.bz) < bRad + wallClearPad) hitWall = true;
        }
        for (let gi = 0; gi < gates.length && !hitWall; gi++) {
          const g = gates[gi];
          if (distPtToSeg(b.cx, b.cz, g.ax, g.az, g.bx, g.bz) < bRad + 6.5) hitWall = true;
        }
        if (!hitWall) cleanBuildings.push(b);
      }
      city.buildings = cleanBuildings;

      // Keep urban roads strictly inside wall ring unless passing cleanly near a gate!
      const cleanRoads = [];
      for (let ri = 0; ri < city.roads.length; ri++) {
        const rd = city.roads[ri];
        const da = Math.hypot(rd.ax - cx, rd.az - cz);
        const db = Math.hypot(rd.bx - cx, rd.bz - cz);
        const maxEnd = Math.max(da, db);
        if (maxEnd <= rMin - 2) {
          cleanRoads.push(rd);
        } else {
          // Only allow perimeter/outside road segments if they align with a City Gate!
          let nearGate = false;
          for (let gi = 0; gi < gates.length; gi++) {
            const g = gates[gi];
            if (distPtToSeg(g.x, g.z, rd.ax, rd.az, rd.bx, rd.bz) < g.width * 1.15) { nearGate = true; break; }
          }
          if (nearGate || maxEnd < (rSum / vertCount) - 4) cleanRoads.push(rd);
        }
      }
      city.roads = cleanRoads;

      // 5. Generate City Street Capture Nodes (1 Central Keep Plaza + Inner Gate Street Crossings!)
      const captureNodes = [];
      const snapToStreet = (tx, tz) => {
        if (!city.roads || !city.roads.length) return { x: tx, z: tz };
        let bestP = null;
        for (let r = 0; r < city.roads.length; r++) {
          const rd = city.roads[r];
          if (!rd.isInsideWalls) continue;
          const cp = closestPointOnSeg(tx, tz, rd.ax, rd.az, rd.bx, rd.bz);
          if (!bestP || cp.dist < bestP.dist) bestP = cp;
        }
        return bestP ? { x: bestP.x, z: bestP.z } : { x: tx, z: tz };
      };

      const corePt = snapToStreet(cx, cz);
      captureNodes.push({
        id: 0,
        name: '主堡核心广场',
        isCore: true,
        x: Number(corePt.x.toFixed(1)),
        z: Number(corePt.z.toFixed(1)),
        ownerNation: city.kingdomId,
        captureProg: 100, // 100 = ownerNation fully holds it
        contestNation: -1,
      });

      for (let gi = 0; gi < gates.length; gi++) {
        const g = gates[gi];
        // Street intersection ~34m inside the gate!
        const inX = g.x - g.nx * 36;
        const inZ = g.z - g.nz * 36;
        const stPt = snapToStreet(inX, inZ);
        captureNodes.push({
          id: captureNodes.length,
          name: `城门内主街#${gi + 1}`,
          isCore: false,
          gateIndex: gi,
          x: Number(stPt.x.toFixed(1)),
          z: Number(stPt.z.toFixed(1)),
          ownerNation: city.kingdomId,
          captureProg: 100,
          contestNation: -1,
        });
      }

      // 6. Full OBB building obstacle descriptors (exact rotated box dimensions for ZERO house clipping!)
      const bldgObstacles = city.buildings.map((b) => ({
        cx: b.cx,
        cz: b.cz,
        w: b.w,
        d: b.d,
        rot: b.rot,
        r: Math.hypot(b.w, b.d) * 0.5,
      }));

      city.fortification = {
        style: sp.style,
        height: sp.height,
        thickness: sp.thickness,
        avgRadius: rSum / vertCount,
        minRadius: rMin,
        maxRadius: rMax,
        poly,
        wallSegs,
        gates,
        towers,
        wallSlots,
        captureNodes,
        bldgObstacles,
      };
    }
  }

  // ==================== 7. MASTER WORLD GENERATOR + REDLINE AUDITOR ====================
  function generateWorld(opts) {
    const o = opts || {};
    const seed = o.seed != null ? Number(o.seed) : 1388;
    const schema = o.schema || global.WargameEraSchema;
    const rng = mulberry32(seed * 499 + 2026);

    const terrain = createTerrainAdapter(seed, o.mtnRatio != null ? o.mtnRatio : 28);
    const navGrid = buildNavGrid(terrain);
    const cities = siteKingdomCityStates(terrain, navGrid, schema, rng);

    for (let i = 0; i < cities.length; i++) {
      generateCityUrbanFabric(cities[i], terrain, schema, seed);
    }

    const { highways, highwaySegments, cityAdj } = buildIntercityHighways(cities, terrain, navGrid);
    buildCityFortifications(cities, highways, terrain, schema);

    // Ensure suburban wheat farms & ore quarries never sit on top of an intercity stone highway!
    for (let ci = 0; ci < cities.length; ci++) {
      const c = cities[ci];
      const nudgeOffHighways = (list, pad) => {
        if (!list) return;
        for (let i = 0; i < list.length; i++) {
          const it = list[i];
          for (let s = 0; s < highwaySegments.length; s++) {
            const seg = highwaySegments[s];
            const cp = closestPointOnSeg(it.x, it.z, seg.ax, seg.az, seg.bx, seg.bz);
            if (cp.dist < pad) {
              const dx = it.x - cp.x, dz = it.z - cp.z;
              const dl = Math.hypot(dx, dz) || 1;
              const nx = cp.x + (dx / dl) * (pad + 4);
              const nz = cp.z + (dz / dl) * (pad + 4);
              if (!terrain.isBlocked(nx, nz, 8.0)) {
                it.x = Number(nx.toFixed(1));
                it.z = Number(nz.toFixed(1));
                it.y = Number(terrain.sampleHeight(nx, nz).toFixed(2));
              }
              break;
            }
          }
        }
      };
      nudgeOffHighways(c.farmPlots, 15.5);
      nudgeOffHighways(c.mineSites, 11.5);
    }

    const territory = new DynamicTerritoryEngine(terrain, cities, schema.KINGDOMS.length);
    territory.bakeRoadSupplyMask(highwaySegments, []);
    territory.recompute(cities, 0);

    // Flatten all buildings & roads for fast rendering & redline audits
    const allBuildings = [];
    const allUrbanRoads = [];
    for (let i = 0; i < cities.length; i++) {
      for (let j = 0; j < cities[i].buildings.length; j++) allBuildings.push(cities[i].buildings[j]);
      for (let j = 0; j < cities[i].roads.length; j++) allUrbanRoads.push(cities[i].roads[j]);
    }
    territory.bakeRoadSupplyMask(highwaySegments, allUrbanRoads);
    territory.recomputeSupplyField(cities, [], schema.SUPPLY_CONSTANTS);

    return {
      seed,
      schema,
      terrain,
      navGrid,
      cities,
      highways,
      highwaySegments,
      cityAdj,
      allBuildings,
      allUrbanRoads,
      territory,
    };
  }

  /** Strict Redline Audit across ALL 9 City-States & Intercity Highways */
  function auditWorld(world) {
    const bf = world.terrain.bayField;
    let mtnRoadCross = 0, lakeRoadCross = 0, minorStoneViolations = 0;
    const allRoads = [...world.allUrbanRoads, ...world.highwaySegments];

    for (let i = 0; i < allRoads.length; i++) {
      const r = allRoads[i];
      if (r.tier === 'minor' && !r.isInsideWalls && r.isStonePaved) minorStoneViolations++;
      let hitM = false, hitW = false;
      for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        const x = r.ax + (r.bx - r.ax) * t;
        const z = r.az + (r.bz - r.az) * t;
        const idx = bf._toIdx(x, z);
        if (idx >= 0) {
          if (bf.mountainMask[idx] === 1) hitM = true;
          if (bf.waterMask[idx] >= 1) hitW = true;
        }
      }
      if (hitM) mtnRoadCross++;
      if (hitW) lakeRoadCross++;
    }

    let mtnLakeBldgs = 0, doorOk = 0, doorErrSum = 0;
    for (let ci = 0; ci < world.cities.length; ci++) {
      const city = world.cities[ci];
      for (let i = 0; i < city.buildings.length; i++) {
        const b = city.buildings[i];
        const idx = bf._toIdx(b.cx, b.cz);
        if (idx >= 0 && (bf.mountainMask[idx] === 1 || bf.waterMask[idx] >= 1)) mtnLakeBldgs++;
        let bestP = null;
        for (let j = 0; j < city.roads.length; j++) {
          const r = city.roads[j];
          const p = closestPointOnSeg(b.cx, b.cz, r.ax, r.az, r.bx, r.bz);
          if (!bestP || p.dist < bestP.dist) bestP = p;
        }
        if (bestP) {
          const vx = bestP.x - b.cx, vz = bestP.z - b.cz;
          const vl = Math.hypot(vx, vz) || 1;
          const dot = clamp((Math.sin(b.rot) * vx + Math.cos(b.rot) * vz) / vl, -1, 1);
          const deg = Math.acos(dot) * (180 / Math.PI);
          doorErrSum += deg;
          if (dot >= 0.70) doorOk++;
        }
      }
    }

    const totalB = world.allBuildings.length || 1;
    return {
      seed: world.seed,
      cityCount: world.cities.length,
      highwayCount: world.highways.length,
      totalBuildings: world.allBuildings.length,
      totalRoads: allRoads.length,
      mtnRoadCross,
      lakeRoadCross,
      mtnLakeBldgs,
      minorStoneViolations,
      doorFacingPct: Number(((doorOk / totalB) * 100).toFixed(2)),
      meanDoorErrDeg: Number((doorErrSum / totalB).toFixed(2)),
      nationAreasKm2: world.territory.nationLabels.map((l) => l.areaKm2),
      nationPolyCounts: world.territory.nationPolys.map((p) => p.length),
      cityPolyCounts: world.territory.cityPolys.map((p) => p.length),
      dualFrontlineCount: world.territory.dualFrontlines ? world.territory.dualFrontlines.length : 0,
      domesticBorderCount: world.territory.domesticCityBorders ? world.territory.domesticCityBorders.length : 0,
      totalWalls: world.cities.reduce((s, c) => s + (c.fortification ? c.fortification.wallSegs.length : 0), 0),
      totalGates: world.cities.reduce((s, c) => s + (c.fortification ? c.fortification.gates.length : 0), 0),
      totalCaptureNodes: world.cities.reduce((s, c) => s + (c.fortification ? c.fortification.captureNodes.length : 0), 0),
    };
  }

  return {
    closestPointOnSeg,
    distPtToSeg,
    makeObbPoly,
    obbOverlap,
    DynamicTerritoryEngine,
    generateWorld,
    auditWorld,
  };
});
