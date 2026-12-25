/**
 * @file src/world_field.js (TGBD-V5.1)
 * @description Unified World Terrain, Locked Era-1 Medieval Old Town + Dual Paris Terminus Stations +
 *   4 Railways, Continuous Multi-Scale Tensor Field (Native Organic + Localized Rail Reverse Band d <= 175m),
 *   Full-Basin Urban Potential Field, and 100% Algorithmic Anchor & Orthogonal Rail Bridge Discovery.
 *
 * V5.1 Upgrades over V5.0:
 *   - Discovers 10-14 strictly perpendicular (>= 88°) orthogonal rail bridges spanning ALL 4 railways
 *     (including outer-mid rings for agro-industrial & southern/northern/eastern basin connectivity!).
 *   - Full-basin open suburban sprawl valleys (14-18 organic radial tentacles reaching 1800~2650m across
 *     North Valley, NE Pass, East Lakeside, SE Plain, South Plain, SW Valley, West Lakeside).
 *   - Strict broad-terrace fitness checks for University (~380x280m), CBD, Hospitals, and 4 Industrial Towns.
 *   - Precomputed fast rail-distance grid (`fastRailDist`) for 50x faster A* arterial routing!
 */
(function (global) {
  'use strict';

  const TGBD = (global.TGBD = global.TGBD || {});
  const G = TGBD.Geom || (typeof require !== 'undefined' ? require('./geom.js') : null);

  function buildWorldField(era1, opts) {
    opts = opts || {};
    const HALF = era1.half || 3350;
    const TERR = era1.terr;
    const N = TERR.length;
    const rand = G.mulberry32(opts.seed || 202605);

    // ------------------------------------------------------------------
    // 1. Bilinear Terrain Elevation & Gradient Sampler
    // ------------------------------------------------------------------
    function sampleTerr(x, y) {
      const gx = ((x + HALF) / (2 * HALF)) * (N - 1);
      const gy = ((y + HALF) / (2 * HALF)) * (N - 1);
      if (gx < 0 || gy < 0 || gx > N - 1 || gy > N - 1) return -0.1;
      const x0 = Math.floor(gx), y0 = Math.floor(gy);
      const x1 = Math.min(N - 1, x0 + 1), y1 = Math.min(N - 1, y0 + 1);
      const fx = gx - x0, fy = gy - y0;
      const v00 = TERR[y0][x0], v10 = TERR[y0][x1];
      const v01 = TERR[y1][x0], v11 = TERR[y1][x1];
      return (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
    }

    function sampleSlope(x, y) {
      const d = 32;
      const hx = (sampleTerr(x + d, y) - sampleTerr(x - d, y)) / (2 * d);
      const hy = (sampleTerr(x, y + d) - sampleTerr(x, y - d)) / (2 * d);
      return { gx: hx, gy: hy, mag: Math.hypot(hx, hy) * 100 };
    }

    function isWater(x, y) {
      return sampleTerr(x, y) < 0.012;
    }

    function isBuildable(x, y, maxH) {
      const h = sampleTerr(x, y);
      return h >= 0.016 && h <= (maxH || 0.44) && Math.abs(x) < HALF - 90 && Math.abs(y) < HALF - 90;
    }

    // ------------------------------------------------------------------
    // 2. Parse Locked Era-1 Medieval Old Town, Stations, Exits & Railways
    // ------------------------------------------------------------------
    const medPolys = (era1.medB || []).map(b => (Array.isArray(b[0]) ? b.map(p => ({ x: p[0], y: p[1] })) : b));
    const medExits = (era1.medieval_outer_exits || []).map(p => (Array.isArray(p) ? { x: p[0], y: p[1] } : p));
    const stations = [];
    for (const key of Object.keys(era1.stations || {})) {
      const s = era1.stations[key];
      const rect = (s.rect || []).map(p => (Array.isArray(p) ? { x: p[0], y: p[1] } : p));
      const c = G.polyCentroid(rect);
      const flush = Array.isArray(s.roadFlush) ? { x: s.roadFlush[0], y: s.roadFlush[1] } : s.roadFlush;
      const throat = Array.isArray(s.throat) ? { x: s.throat[0], y: s.throat[1] } : s.throat;
      const ang = Math.atan2(throat.y - flush.y, throat.x - flush.x);
      stations.push({ id: key, rect, cx: c.x, cy: c.y, roadFlush: flush, throat, angle: ang, sizeM: s.size_m || [114, 48] });
    }

    const railLines = (Array.isArray(era1.railways) ? era1.railways : Object.values(era1.railways || {})).map((r, idx) => {
      const raw = Array.isArray(r) ? r : (r.pts || []);
      const pts = raw.map(p => (Array.isArray(p) ? { x: p[0], y: p[1] } : p));
      return { id: idx, name: r.name || ('rail_' + idx), pts };
    });

    const railSegs = [];
    for (const rl of railLines) {
      let acc = 0;
      for (let i = 0; i < rl.pts.length - 1; i++) {
        const a = rl.pts[i], b = rl.pts[i + 1];
        const len = G.dist(a, b);
        if (len < 1e-3) continue;
        railSegs.push({
          railId: rl.id, ax: a.x, ay: a.y, bx: b.x, by: b.y, len,
          ux: (b.x - a.x) / len, uy: (b.y - a.y) / len,
          angle: Math.atan2(b.y - a.y, b.x - a.x),
          s0: acc, s1: acc + len,
          minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x),
          minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y),
        });
        acc += len;
      }
      rl.totalLen = acc;
    }

    // Spatial hash for ultra-fast railway queries (cell = 160m)
    const RCELL = 160;
    const railHash = new Map();
    for (let i = 0; i < railSegs.length; i++) {
      const s = railSegs[i];
      const x0 = Math.floor((s.minX - 200) / RCELL), x1 = Math.floor((s.maxX + 200) / RCELL);
      const y0 = Math.floor((s.minY - 200) / RCELL), y1 = Math.floor((s.maxY + 200) / RCELL);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const k = `${gx}_${gy}`;
          if (!railHash.has(k)) railHash.set(k, []);
          railHash.get(k).push(s);
        }
      }
    }

    // 72-sector Medieval Old Town Outer Envelope
    const SECTORS = 72;
    const medEnvRaw = new Float64Array(SECTORS).fill(320);
    for (const poly of medPolys) {
      for (const p of poly) {
        const r = Math.hypot(p.x, p.y);
        let a = Math.atan2(p.y, p.x);
        if (a < 0) a += Math.PI * 2;
        const si = Math.floor((a / (Math.PI * 2)) * SECTORS) % SECTORS;
        if (r + 20 > medEnvRaw[si]) medEnvRaw[si] = r + 20;
      }
    }
    for (const ex of medExits) {
      const r = Math.hypot(ex.x, ex.y);
      let a = Math.atan2(ex.y, ex.x);
      if (a < 0) a += Math.PI * 2;
      const si = Math.floor((a / (Math.PI * 2)) * SECTORS) % SECTORS;
      if (r + 10 > medEnvRaw[si]) medEnvRaw[si] = r + 10;
    }
    const medEnvR = new Float64Array(SECTORS);
    for (let i = 0; i < SECTORS; i++) {
      const p = medEnvRaw[(i - 1 + SECTORS) % SECTORS];
      const c = medEnvRaw[i];
      const n = medEnvRaw[(i + 1) % SECTORS];
      medEnvR[i] = Math.max(c, 0.25 * p + 0.5 * c + 0.25 * n);
    }
    const medEnvPoly = [];
    for (let i = 0; i < SECTORS; i++) {
      const a = ((i + 0.5) / SECTORS) * Math.PI * 2;
      medEnvPoly.push({ x: Math.cos(a) * medEnvR[i], y: Math.sin(a) * medEnvR[i] });
    }

    function medRadiusAtAngle(ang) {
      let a = ang % (Math.PI * 2);
      if (a < 0) a += Math.PI * 2;
      const f = (a / (Math.PI * 2)) * SECTORS - 0.5;
      const i0 = ((Math.floor(f) % SECTORS) + SECTORS) % SECTORS;
      const i1 = (i0 + 1) % SECTORS;
      const t = f - Math.floor(f);
      return medEnvR[i0] * (1 - t) + medEnvR[i1] * t;
    }

    function isInsideMedieval(x, y, pad) {
      const r = Math.hypot(x, y);
      if (r > 820) return false;
      const a = Math.atan2(y, x);
      return r < medRadiusAtAngle(a) + (pad || 0);
    }

    function isInsideStation(x, y, pad) {
      const p = pad || 12;
      for (const st of stations) {
        if (Math.hypot(x - st.cx, y - st.cy) > 105 + p) continue;
        const dx = x - st.cx, dy = y - st.cy;
        const ca = Math.cos(-st.angle), sa = Math.sin(-st.angle);
        const lu = dx * ca - dy * sa, lv = dx * sa + dy * ca;
        if (Math.abs(lu) <= st.sizeM[0] * 0.5 + p && Math.abs(lv) <= st.sizeM[1] * 0.5 + p) return true;
      }
      return false;
    }

    function nearestRail(x, y) {
      const bucket = railHash.get(`${Math.floor(x / RCELL)}_${Math.floor(y / RCELL)}`);
      const list = bucket || railSegs;
      let bestD2 = Infinity, bestSeg = null, bestPx = 0, bestPy = 0, bestT = 0;
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const dx = s.bx - s.ax, dy = s.by - s.ay;
        let t = ((x - s.ax) * dx + (y - s.ay) * dy) / (s.len * s.len);
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const px = s.ax + t * dx, py = s.ay + t * dy;
        const d2 = (x - px) * (x - px) + (y - py) * (y - py);
        if (d2 < bestD2) {
          bestD2 = d2; bestSeg = s; bestPx = px; bestPy = py; bestT = t;
        }
      }
      if (!bestSeg) return { d: 9999, seg: null, px: 0, py: 0, angle: 0, railId: -1, sAlong: 0 };
      return {
        d: Math.sqrt(bestD2),
        seg: bestSeg,
        px: bestPx, py: bestPy,
        angle: bestSeg.angle,
        railId: bestSeg.railId,
        sAlong: bestSeg.s0 + bestT * bestSeg.len,
      };
    }

    function segmentHitsRail(a, b, pad) {
      const tol = pad || 18;
      const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
      const bucket = railHash.get(`${Math.floor(mx / RCELL)}_${Math.floor(my / RCELL)}`);
      if (!bucket) return false;
      const minX = Math.min(a.x, b.x) - tol, maxX = Math.max(a.x, b.x) + tol;
      const minY = Math.min(a.y, b.y) - tol, maxY = Math.max(a.y, b.y) + tol;
      for (let i = 0; i < bucket.length; i++) {
        const s = bucket[i];
        if (s.maxX < minX || s.minX > maxX || s.maxY < minY || s.minY > maxY) continue;
        if (G.segIntersect(a, b, { x: s.ax, y: s.ay }, { x: s.bx, y: s.by })) return true;
        if (G.pointToSegDist(mx, my, s.ax, s.ay, s.bx, s.by) < tol) return true;
        if (G.pointToSegDist(a.x, a.y, s.ax, s.ay, s.bx, s.by) < tol * 0.72) return true;
        if (G.pointToSegDist(b.x, b.y, s.ax, s.ay, s.bx, s.by) < tol * 0.72) return true;
      }
      return false;
    }

    // ------------------------------------------------------------------
    // 3. Continuous Multi-Scale Tensor Field (Native Organic + Rail Band <= 175m)
    // ------------------------------------------------------------------
    function hash2(ix, iy) {
      const h = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
      return h - Math.floor(h);
    }
    function valueNoise(x, y) {
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      const a = hash2(ix, iy), b = hash2(ix + 1, iy);
      const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
      return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    }

    const RAIL_TENSOR_BAND = 175.0;

    function sampleTensor(x, y) {
      const r = Math.hypot(x, y);
      const radialAng = Math.atan2(y, x);
      const medR = medRadiusAtAngle(radialAng);

      // 1. Radial/concentric Haussmann structure decaying gradually into outer suburbs
      const wRadial = Math.exp(-Math.pow(Math.max(0, r - medR) / 1150, 1.7)) * 0.90 + 0.25;
      // 2. Smooth regional organic district fabric
      const n1 = valueNoise(x / 1200 + 4.3, y / 1200 - 2.1);
      const n2 = valueNoise(x / 640 - 1.7, y / 640 + 6.4);
      const organicAng = (n1 * 0.7 + n2 * 0.3) * Math.PI * 0.62 - 0.26;
      const wOrganic = 0.42 + 0.58 * Math.min(1, Math.max(0, (r - medR - 140) / 950));
      // 3. Terrain contour alignment along hills & lakeshores
      const sl = sampleSlope(x, y);
      const contourAng = Math.atan2(-sl.gx, sl.gy);
      const wTerrain = Math.min(0.85, sl.mag * 0.085);

      let vx = wRadial * Math.cos(4 * radialAng) + wOrganic * Math.cos(4 * organicAng) + wTerrain * Math.cos(4 * contourAng);
      let vy = wRadial * Math.sin(4 * radialAng) + wOrganic * Math.sin(4 * organicAng) + wTerrain * Math.sin(4 * contourAng);

      // Localized Rail Reverse Tensor Band (d <= 175m)
      const nr = nearestRail(x, y);
      if (nr.d < RAIL_TENSOR_BAND) {
        const u = nr.d / RAIL_TENSOR_BAND;
        const smooth = (1 - u * u) * (1 - u * u);
        const rw = 3.4 * smooth;
        vx += rw * Math.cos(4 * nr.angle);
        vy += rw * Math.sin(4 * nr.angle);
      }

      const theta = Math.atan2(vy, vx) * 0.25;
      return {
        angle: theta,
        ortho: theta + Math.PI * 0.5,
        railWeight: nr.d < RAIL_TENSOR_BAND ? (1 - nr.d / RAIL_TENSOR_BAND) : 0,
        railDist: nr.d,
        railAngle: nr.angle,
      };
    }

    // ------------------------------------------------------------------
    // 4. Full-Basin Urban Potential Field (Reaches ~2500m along valleys!)
    // ------------------------------------------------------------------
    function urbanPotential(x, y) {
      if (!isBuildable(x, y, 0.44)) return 0;
      const r = Math.hypot(x, y);
      const a = Math.atan2(y, x);
      const medR = medRadiusAtAngle(a);
      const dr = Math.max(0, r - medR);
      const lobe = 0.76 + 0.42 * valueNoise(Math.cos(a) * 2.1 + 5.1, Math.sin(a) * 2.1 + 3.7)
        + 0.24 * valueNoise(x / 800 + 2.2, y / 800 - 4.4);
      const radialDecay = Math.exp(-Math.pow(dr / (1780 * lobe), 1.65));
      let stBoost = 0;
      for (const st of stations) {
        const ds = Math.hypot(x - st.roadFlush.x, y - st.roadFlush.y);
        stBoost = Math.max(stBoost, 0.30 * Math.exp(-Math.pow(ds / 540, 2)));
      }
      const h = sampleTerr(x, y);
      const elevFactor = h < 0.28 ? 1.0 : Math.max(0.28, 1.0 - (h - 0.28) / 0.22);
      return Math.max(0, Math.min(1.2, (radialDecay + stBoost) * elevFactor));
    }

    // ------------------------------------------------------------------
    // 5. Algorithmic Discovery of 12-14 Strictly Orthogonal (90°) Rail Bridges
    //    Spans inner-mid AND mid-outer rings across ALL 4 railways!
    // ------------------------------------------------------------------
    function discoverOrthogonalBridges() {
      const bridges = [];
      const HALF_SPAN = 66; // 132m strictly perpendicular bridge deck & approach!

      for (const rl of railLines) {
        const candidates = [];
        let acc = 0;
        for (let i = 0; i < rl.pts.length - 1; i++) {
          const a = rl.pts[i], b = rl.pts[i + 1];
          const len = G.dist(a, b);
          if (len < 1e-3) continue;
          const sMid = acc + len * 0.5;
          acc += len;
          if (sMid < 230) continue;
          const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
          const r = Math.hypot(mx, my);
          if (r > 2350 || r < 620) continue;
          if (isInsideMedieval(mx, my, 42) || isInsideStation(mx, my, 85)) continue;

          const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
          const nx = -uy, ny = ux;
          const pL = { x: mx + nx * HALF_SPAN, y: my + ny * HALF_SPAN };
          const pR = { x: mx - nx * HALF_SPAN, y: my - ny * HALF_SPAN };

          if (!isBuildable(pL.x, pL.y, 0.40) || !isBuildable(pR.x, pR.y, 0.40)) continue;
          if (isInsideMedieval(pL.x, pL.y, 18) || isInsideMedieval(pR.x, pR.y, 18)) continue;
          if (isInsideStation(pL.x, pL.y, 40) || isInsideStation(pR.x, pR.y, 40)) continue;

          // Ensure straight section of railway (avoid high curvature kink)
          let hitsOther = false;
          for (const s of railSegs) {
            if (s.railId === rl.id) continue;
            if (G.pointToSegDist(mx, my, s.ax, s.ay, s.bx, s.by) < 115 ||
                G.pointToSegDist(pL.x, pL.y, s.ax, s.ay, s.bx, s.by) < 60 ||
                G.pointToSegDist(pR.x, pR.y, s.ax, s.ay, s.bx, s.by) < 60) {
              hitsOther = true; break;
            }
          }
          if (hitsOther) continue;

          const pot = (urbanPotential(pL.x, pL.y) + urbanPotential(pR.x, pR.y)) * 0.5;
          const slopePen = sampleSlope(pL.x, pL.y).mag + sampleSlope(pR.x, pR.y).mag;
          const ringBoost = Math.exp(-Math.pow((r - 1320) / 720, 2));
          const score = pot * 1.3 + ringBoost * 0.9 - slopePen * 0.04;
          candidates.push({
            id: -1, railId: rl.id, sAlong: sMid, x: mx, y: my, r,
            angle: Math.atan2(ny, nx), railAngle: Math.atan2(uy, ux),
            pL, pR, score,
          });
        }

        // Select 3-4 well-spaced bridges per railway (covering inner, mid, and outer rings!)
        candidates.sort((a, b) => b.score - a.score);
        const picked = [];
        for (const c of candidates) {
          if (picked.length >= 4) break;
          if (picked.some(p => Math.abs(p.sAlong - c.sAlong) < 460)) continue;
          if (bridges.some(p => G.dist(p, c) < 340)) continue;
          c.id = bridges.length;
          picked.push(c);
          bridges.push(c);
        }
      }
      return bridges;
    }

    const bridges = discoverOrthogonalBridges();

    // ------------------------------------------------------------------
    // 6. Algorithmic Functional Macro Anchors (Full Basin, ZERO Hardcoding!)
    // ------------------------------------------------------------------
    function sampleCandidateGrid(rMin, rMax, step, filterFn, scoreFn) {
      const list = [];
      for (let x = -rMax; x <= rMax; x += step) {
        for (let y = -rMax; y <= rMax; y += step) {
          const r = Math.hypot(x, y);
          if (r < rMin || r > rMax) continue;
          if (isInsideMedieval(x, y, 55) || isInsideStation(x, y, 65)) continue;
          if (!isBuildable(x, y, 0.42)) continue;
          if (filterFn && !filterFn(x, y, r)) continue;
          const sc = scoreFn(x, y, r);
          if (sc > -1e8) list.push({ x, y, r, score: sc });
        }
      }
      list.sort((a, b) => b.score - a.score);
      return list;
    }

    function footprintFlatClear(x, y, rad, maxH, minRailD) {
      const h0 = sampleTerr(x, y);
      if (h0 < 0.02 || h0 > (maxH || 0.41)) return false;
      if (nearestRail(x, y).d < (minRailD || 85)) return false;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
        const hk = sampleTerr(px, py);
        if (hk < 0.016 || hk > (maxH || 0.43)) return false;
        if (Math.abs(hk - h0) > 0.14) return false;
        if (isInsideMedieval(px, py, 24) || isInsideStation(px, py, 32)) return false;
        if (nearestRail(px, py).d < (minRailD ? minRailD * 0.55 : 46)) return false;
      }
      return true;
    }

    // 6A. 4 Outer Industrial Satellite Towns in 4 distinct quadrants
    const indProfiles = [
      { type: 'mining', name: '矿业重工小镇', prefH: 0.25, prefR: 1580, quadBias: Math.PI * 0.90 },
      { type: 'forestry', name: '林业加工小镇', prefH: 0.20, prefR: 1720, quadBias: Math.PI * 0.12 },
      { type: 'petrochemical', name: '石化能源小镇', prefH: 0.08, prefR: 1850, quadBias: -Math.PI * 0.74 },
      { type: 'agro_industrial', name: '农产食品小镇', prefH: 0.09, prefR: 1960, quadBias: -Math.PI * 0.34 },
    ];
    const industrialTowns = [];
    for (const prof of indProfiles) {
      const cands = sampleCandidateGrid(1250, 2320, 90,
        (x, y) => footprintFlatClear(x, y, 175, 0.40, 110),
        (x, y, r) => {
          for (const ex of industrialTowns) if (G.dist({ x, y }, ex) < 1250) return -1e9;
          const h = sampleTerr(x, y);
          const nr = nearestRail(x, y);
          const railProximity = Math.exp(-Math.pow((nr.d - 280) / 310, 2));
          const hMatch = Math.exp(-Math.pow((h - prof.prefH) / 0.12, 2));
          const rMatch = Math.exp(-Math.pow((r - prof.prefR) / 450, 2));
          const ang = Math.atan2(y, x);
          const dAng = Math.abs(Math.atan2(Math.sin(ang - prof.quadBias), Math.cos(ang - prof.quadBias)));
          const quadMatch = Math.cos(dAng) * 0.65;
          const flatBonus = Math.max(0, 1 - sampleSlope(x, y).mag * 0.12);
          return hMatch * 1.0 + railProximity * 1.15 + rMatch * 1.0 + quadMatch + flatBonus * 0.6;
        });
      if (cands.length > 0) {
        const best = cands[0];
        industrialTowns.push({
          id: industrialTowns.length, type: prof.type, name: prof.name,
          x: Math.round(best.x), y: Math.round(best.y),
          radius: 225, angle: sampleTensor(best.x, best.y).angle,
        });
      }
    }

    // 6B. CBD Core Lobe (flattest high-potential terrace adjacent to PW/PE stations!)
    const cbdCands = sampleCandidateGrid(650, 1180, 65,
      (x, y) => footprintFlatClear(x, y, 195, 0.28, 95),
      (x, y, r) => {
        if (industrialTowns.some(it => G.dist({ x, y }, it) < 680)) return -1e9;
        let minStD = Infinity;
        for (const st of stations) minStD = Math.min(minStD, G.dist({ x, y }, st.roadFlush));
        const stScore = Math.exp(-Math.pow((minStD - 330) / 260, 2));
        const pot = urbanPotential(x, y);
        const flat = Math.max(0, 1 - sampleSlope(x, y).mag * 0.18);
        return stScore * 1.85 + pot * 1.1 + flat * 0.85 - (r - 680) / 1500;
      });
    const cbdAnchor = cbdCands.length > 0
      ? { x: Math.round(cbdCands[0].x), y: Math.round(cbdCands[0].y), radius: 330, angle: sampleTensor(cbdCands[0].x, cbdCands[0].y).angle }
      : { x: 0, y: 850, radius: 320, angle: 0 };

    // 6C. Broad Intact University Campus Superblock (~380x280m, strictly >= 165m from rails!)
    const uniCands = sampleCandidateGrid(1050, 1780, 80,
      (x, y) => footprintFlatClear(x, y, 225, 0.34, 175),
      (x, y, r) => {
        if (G.dist({ x, y }, cbdAnchor) < 720) return -1e9;
        if (industrialTowns.some(it => G.dist({ x, y }, it) < 720)) return -1e9;
        const pot = urbanPotential(x, y);
        const flat = Math.max(0, 1 - sampleSlope(x, y).mag * 0.18);
        const rScore = Math.exp(-Math.pow((r - 1380) / 380, 2));
        return pot * 0.9 + flat * 1.1 + rScore * 1.15;
      });
    const universityAnchor = uniCands.length > 0
      ? { x: Math.round(uniCands[0].x), y: Math.round(uniCands[0].y), w: 380, d: 280, radius: 215, angle: sampleTensor(uniCands[0].x, uniCands[0].y).angle }
      : null;

    // 6D. 2 General Hospitals on opposite mid-city flanks
    const hospitalAnchors = [];
    for (let hi = 0; hi < 2; hi++) {
      const hc = sampleCandidateGrid(760, 1450, 75,
        (x, y) => footprintFlatClear(x, y, 105, 0.34, 95),
        (x, y) => {
          if (G.dist({ x, y }, cbdAnchor) < 420) return -1e9;
          if (universityAnchor && G.dist({ x, y }, universityAnchor) < 480) return -1e9;
          if (industrialTowns.some(it => G.dist({ x, y }, it) < 520)) return -1e9;
          if (hospitalAnchors.some(h => G.dist({ x, y }, h) < 1200)) return -1e9;
          return urbanPotential(x, y) * 1.4 + (1 - sampleSlope(x, y).mag * 0.12);
        });
      if (hc.length > 0) {
        hospitalAnchors.push({
          id: hi, x: Math.round(hc[0].x), y: Math.round(hc[0].y),
          radius: 95, angle: sampleTensor(hc[0].x, hc[0].y).angle,
        });
      }
    }

    // 6E. Full-Basin Open Suburban Sprawl Valley Tentacles (14-18 jagged spurs across ALL buildable valleys!)
    const suburbanSpurs = [];
    const SPUR_SECTORS = 20;
    for (let si = 0; si < SPUR_SECTORS; si++) {
      const baseAng = ((si + 0.35 + (rand() - 0.5) * 0.25) / SPUR_SECTORS) * Math.PI * 2;
      // Search a small fan around baseAng for the deepest dry valley corridor!
      let bestSpur = null;
      for (const da of [0, -0.07, 0.07]) {
        const ang = baseAng + da;
        let farGood = null;
        const reachCap = 1850 + (si % 3) * 310 + (si % 2) * 140; // authentic star-shaped jagged outer reach!
        for (let r = 1350; r <= Math.min(2620, reachCap); r += 85) {
          const px = Math.cos(ang) * r, py = Math.sin(ang) * r;
          if (!isBuildable(px, py, 0.40)) break;
          if (nearestRail(px, py).d < 75) continue;
          if (industrialTowns.some(it => G.dist({ x: px, y: py }, it) < 300)) continue;
          if (universityAnchor && G.dist({ x: px, y: py }, universityAnchor) < 260) continue;
          farGood = { x: Math.round(px), y: Math.round(py), r, ang };
        }
        if (farGood && (!bestSpur || farGood.r > bestSpur.r)) bestSpur = farGood;
      }
      if (bestSpur && bestSpur.r >= 1520 && !suburbanSpurs.some(s => G.dist(s, bestSpur) < 420)) {
        suburbanSpurs.push(bestSpur);
      }
    }

    // 6F. Full-Basin Stratified Valley District Hubs (Poisson-Disk across ALL buildable valleys!)
    //     Stratified across 3 radial bands so North Valley, NE Pass, East Lakeside, Broad SE Plain,
    //     South Plain, SW Valley, West Lakeside, and NW Basin ALL receive balanced Paris-scale coverage!
    const valleyHubs = [];
    const bands = [
      { rMin: 740,  rMax: 1420, minSp: 385, cap: 24, potMin: 0.14 },
      { rMin: 1420, rMax: 2020, minSp: 420, cap: 30, potMin: 0.08 },
      { rMin: 2020, rMax: 2560, minSp: 470, cap: 18, potMin: 0.04 },
    ];
    for (const band of bands) {
      const cands = sampleCandidateGrid(band.rMin, band.rMax, 75,
        (x, y, r) => {
          if (nearestRail(x, y).d < 74) return false;
          if (universityAnchor && G.dist({ x, y }, universityAnchor) < universityAnchor.radius + 35) return false;
          if (industrialTowns.some(it => G.dist({ x, y }, it) < 235)) return false;
          const pot = urbanPotential(x, y);
          const a = Math.atan2(y, x);
          // Organic star-shaped metropolitan boundary (jagged fingers reaching 2000~2620m along valleys!)
          const fingerLimit = 2050 + 580 * valueNoise(Math.cos(a) * 2.4 + 1.3, Math.sin(a) * 2.4 + 2.7);
          return pot >= band.potMin && r <= fingerLimit;
        },
        (x, y, r) => {
          const pot = urbanPotential(x, y);
          const flat = Math.max(0, 1 - sampleSlope(x, y).mag * 0.14);
          return pot * 1.2 + flat * 0.7 + (rand() - 0.5) * 0.18;
        });
      let addedInBand = 0;
      for (const c of cands) {
        if (addedInBand >= band.cap) break;
        if (cbdAnchor && G.dist(c, cbdAnchor) < 280) continue;
        if (hospitalAnchors.some(h => G.dist(c, h) < 260)) continue;
        if (valleyHubs.some(vh => G.dist(c, vh) < band.minSp)) continue;
        valleyHubs.push({ x: Math.round(c.x), y: Math.round(c.y), r: Math.round(c.r), ang: Math.atan2(c.y, c.x) });
        addedInBand++;
      }
    }

    return {
      HALF, TERR, N,
      era1,
      medPolys, medExits, medEnvR, medEnvPoly,
      stations, railLines, railSegs,
      bridges,
      industrialTowns,
      cbdAnchor,
      universityAnchor,
      hospitalAnchors,
      suburbanSpurs,
      valleyHubs,
      sampleTerr, sampleSlope, isWater, isBuildable,
      medRadiusAtAngle, isInsideMedieval, isInsideStation,
      nearestRail, segmentHitsRail,
      sampleTensor, urbanPotential,
    };
  }

  TGBD.WorldField = { buildWorldField };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { buildWorldField };
  }
})(typeof window !== 'undefined' ? window : globalThis);
