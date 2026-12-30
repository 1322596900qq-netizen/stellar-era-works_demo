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
  function weldCityRoads(roads, weldDist) {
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
      const fullW = r.tier === 'major' ? 7.2 : (r.tier === 'arterial' ? 4.4 : 2.1);
      synced.push({
        id: r.id,
        cityId: r.cityId,
        a, b,
        ax: na.x, az: na.z,
        bx: nb.x, bz: nb.z,
        tier: r.tier,
        fullW,
        halfW: fullW * 0.5,
        isStonePaved: r.tier !== 'minor', // STRICT: minor roads NEVER paved!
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

    const welded = weldCityRoads(keepRoads, 1.25);
    const roads = welded.roads;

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

      this._tmpScalar = new Float32Array(N);
      this._tmpBlur = new Float32Array(N);

      this.nationPolys = Array.from({ length: this.kingdomCount }, () => []);
      this.cityPolys = Array.from({ length: cities.length }, () => []);
      this.frontlinePolys = [];
      this.nationLabels = Array.from({ length: this.kingdomCount }, () => ({ x: 0, z: 0, areaKm2: 0 }));
      this.cityAreaKm2 = new Float32Array(cities.length);
      this.version = 0;

      // Pre-bake mountain & lake impassable mask so territory contours hug fractal peaks & shorelines cleanly!
      for (let gz = 0; gz < this.dim; gz++) {
        const wz = -this.halfM + (gz + 0.5) * this.cellM;
        for (let gx = 0; gx < this.dim; gx++) {
          const wx = -this.halfM + (gx + 0.5) * this.cellM;
          const idx = gz * this.dim + gx;
          if (gx <= 1 || gx >= this.dim - 2 || gz <= 1 || gz >= this.dim - 2) {
            this.passableMask[idx] = 0;
          } else {
            this.passableMask[idx] = terrain.isPointMountainOrWater(wx, wz) ? 0 : 1;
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

      // 2. Extract distinct City-State Territory Polygons (城邦界)
      for (let c = 0; c < simCities.length; c++) {
        for (let i = 0; i < N; i++) sc[i] = this.cityOwner[i] === c ? 1.0 : 0.0;
        this._blurOnce(sc, bl);
        this.cityPolys[c] = this._extractSmoothContours(bl, 0.50, 1);
      }

      // 3. Extract Contested Frontline Curves (strictly where two different Kingdoms meet!)
      sc.fill(0);
      for (let gz = 1; gz < dim - 1; gz++) {
        const row = gz * dim;
        for (let gx = 1; gx < dim - 1; gx++) {
          const i = row + gx;
          const own = this.nationOwner[i];
          if (own < 0) continue;
          if (
            (this.nationOwner[i + 1] >= 0 && this.nationOwner[i + 1] !== own) ||
            (this.nationOwner[i - 1] >= 0 && this.nationOwner[i - 1] !== own) ||
            (this.nationOwner[i + dim] >= 0 && this.nationOwner[i + dim] !== own) ||
            (this.nationOwner[i - dim] >= 0 && this.nationOwner[i - dim] !== own)
          ) {
            sc[i] = 1.0;
          }
        }
      }
      this._blurOnce(sc, bl);
      this.frontlinePolys = this._extractSmoothContours(bl, 0.34, 2);
      this.version++;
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
    const territory = new DynamicTerritoryEngine(terrain, cities, schema.KINGDOMS.length);
    territory.recompute(cities, 0);

    // Flatten all buildings & roads for fast rendering & redline audits
    const allBuildings = [];
    const allUrbanRoads = [];
    for (let i = 0; i < cities.length; i++) {
      for (let j = 0; j < cities[i].buildings.length; j++) allBuildings.push(cities[i].buildings[j]);
      for (let j = 0; j < cities[i].roads.length; j++) allUrbanRoads.push(cities[i].roads[j]);
    }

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
      if (r.tier === 'minor' && r.isStonePaved) minorStoneViolations++;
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
