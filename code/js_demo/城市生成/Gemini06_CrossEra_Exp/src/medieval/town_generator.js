// ============================================================================
// Gemini06 Medieval Town Web — v5.3 Cohesive Macro-Ward Sub-Blocks (10~20 lots)
// + Cursor-March Co-Wall Arch-Stone Packing (Zero Missing Teeth)
// + Clean Truncated Unfinished Outer Fringe ("内部完整闭合、外部整段预留")
// ============================================================================
(function (global) {
  'use strict';

  const G = global.TownGeom;

  const NAME_A = [
    'Candle', 'Alder', 'Bramble', 'Oakhaven', 'Thorn', 'Ash', 'Raven',
    'Meadow', 'Willow', 'Hearth', 'Timber', 'Linden', 'Briar', 'Moss',
    'Saffron', 'Clover', 'Hazel', 'Barley', 'Mallow', 'Wren',
  ];
  const NAME_B = [
    'bark', 'wick', 'ford', 'stead', 'vale', 'brook', 'field', 'hurst',
    'croft', 'haven', 'mere', 'bridge', 'hollow', 'glen', 'knoll', 'crest',
  ];

  function generateTownName(seedRaw, rng) {
    const s = String(seedRaw || '').trim();
    if (/^[A-Za-z][A-Za-z\s-]{2,20}$/.test(s)) {
      return s.charAt(0).toUpperCase() + s.slice(1);
    }
    return NAME_A[Math.floor(rng() * NAME_A.length)] + NAME_B[Math.floor(rng() * NAME_B.length)];
  }

  function dist(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  function pointInPolyEvenOdd(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > py) !== (yj > py)) &&
        (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function quadMinMaxAnglesDeg(quad) {
    let minDeg = 180, maxDeg = 0;
    for (let i = 0; i < 4; i++) {
      const p0 = quad[(i + 3) % 4];
      const p1 = quad[i];
      const p2 = quad[(i + 1) % 4];
      const ux = p0.x - p1.x, uy = p0.y - p1.y;
      const vx = p2.x - p1.x, vy = p2.y - p1.y;
      const ul = Math.hypot(ux, uy), vl = Math.hypot(vx, vy);
      if (ul < 1e-5 || vl < 1e-5) return { minDeg: 0, maxDeg: 180 };
      const cosA = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (ul * vl)));
      const deg = Math.acos(cosA) * (180 / Math.PI);
      if (deg < minDeg) minDeg = deg;
      if (deg > maxDeg) maxDeg = deg;
    }
    return { minDeg, maxDeg };
  }

  function isQuadStrictlyConvexCCW(quad) {
    if (!quad || quad.length !== 4) return false;
    for (let i = 0; i < 4; i++) {
      const a = quad[i];
      const b = quad[(i + 1) % 4];
      const c = quad[(i + 2) % 4];
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (cross <= 1e-3) return false;
    }
    return true;
  }

  function raycastPoly(ox, oy, dx, dy, poly, minT = 0.5) {
    let bestT = Infinity;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const sx = b.x - a.x, sy = b.y - a.y;
      const denom = dx * sy - dy * sx;
      if (Math.abs(denom) < 1e-7) continue;
      const qx = a.x - ox, qy = a.y - oy;
      const t = (qx * sy - qy * sx) / denom;
      const u = (qx * dy - qy * dx) / denom;
      if (t > minT && u >= -1e-4 && u <= 1.0001 && t < bestT) {
        bestT = t;
      }
    }
    return bestT;
  }

  function evalCatmullRom(p0, p1, p2, p3, t, tension = 0.38) {
    const t2 = t * t;
    const t3 = t2 * t;
    const m1x = (p2.x - p0.x) * tension;
    const m1y = (p2.y - p0.y) * tension;
    const m2x = (p3.x - p1.x) * tension;
    const m2y = (p3.y - p1.y) * tension;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    return {
      x: h00 * p1.x + h10 * m1x + h01 * p2.x + h11 * m2x,
      y: h00 * p1.y + h10 * m1y + h01 * p2.y + h11 * m2y,
    };
  }



  function createSpatialGrid(cellSize = 40) {
    const inv = 1 / cellSize;
    const cells = new Map();
    let queryStamp = 0;
    return {
      insert(item, minX, minY, maxX, maxY) {
        const x0 = Math.floor(minX * inv), x1 = Math.floor(maxX * inv);
        const y0 = Math.floor(minY * inv), y1 = Math.floor(maxY * inv);
        for (let gx = x0; gx <= x1; gx++) {
          for (let gy = y0; gy <= y1; gy++) {
            const key = `${gx},${gy}`;
            let arr = cells.get(key);
            if (!arr) { arr = []; cells.set(key, arr); }
            arr.push(item);
          }
        }
      },
      query(minX, minY, maxX, maxY) {
        queryStamp++;
        const stamp = queryStamp;
        const out = [];
        const x0 = Math.floor(minX * inv), x1 = Math.floor(maxX * inv);
        const y0 = Math.floor(minY * inv), y1 = Math.floor(maxY * inv);
        for (let gx = x0; gx <= x1; gx++) {
          for (let gy = y0; gy <= y1; gy++) {
            const arr = cells.get(`${gx},${gy}`);
            if (!arr) continue;
            for (let i = 0; i < arr.length; i++) {
              const it = arr[i];
              if (it.__qs !== stamp) {
                it.__qs = stamp;
                out.push(it);
              }
            }
          }
        }
        return out;
      },
    };
  }

  function computeConvexHull(points) {
    if (points.length < 3) return points;
    const pts = points.slice().sort((a, b) => a.x !== b.x ? a.x - b.x : a.y - b.y);
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [];
    for (const p of pts) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
      upper.push(p);
    }
    upper.pop();
    lower.pop();
    return lower.concat(upper);
  }

  function computeSilhouetteMetrics(blocks, buildings, townCenter) {
    // Use actual built sub-block vertices (excluding far country-road detached cottages) for true urban silhouette
    const builtBlockIds = new Set();
    for (const b of buildings) {
      if (b.subBlockId) builtBlockIds.add(b.subBlockId);
    }
    const pts = [];
    let urbanArea = 0;
    for (const blk of blocks) {
      if (blk.role === 'plaza' || blk.role === 'park' || builtBlockIds.has(blk.id)) {
        urbanArea += Math.abs(G.signedArea(blk.poly));
        for (const p of blk.poly) pts.push(p);
      }
    }
    if (pts.length < 3) return { solidity: 1, armBayRatio: 1 };
    const hull = computeConvexHull(pts);
    const hullArea = Math.abs(G.signedArea(hull));
    const solidity = hullArea > 1 ? +(urbanArea / hullArea).toFixed(3) : 1;

    // Compute true built urban centroid so off-center plazas don't distort silhouette arm/bay ratio
    let ucx = 0, ucy = 0, uWeight = 0;
    for (const blk of blocks) {
      if (blk.role === 'plaza' || blk.role === 'park' || builtBlockIds.has(blk.id)) {
        const a = Math.abs(G.signedArea(blk.poly));
        const c = G.polyCentroid(blk.poly);
        ucx += c.x * a;
        ucy += c.y * a;
        uWeight += a;
      }
    }
    const cx = uWeight > 1 ? ucx / uWeight : townCenter.x;
    const cy = uWeight > 1 ? ucy / uWeight : townCenter.y;

    // 16 angular sectors around built urban centroid -> max radius per sector (lobe vs concave bay ratio)
    const bins = new Array(16).fill(0);
    for (const b of buildings) {
      if (b.zone === 'outskirts') continue;
      const poly = b.poly;
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i];
        const q = poly[(i + 1) % poly.length];
        for (const t of [0, 0.5]) {
          const dx = p.x + (q.x - p.x) * t - cx;
          const dy = p.y + (q.y - p.y) * t - cy;
          const r = Math.hypot(dx, dy);
          let a = Math.atan2(dy, dx);
          if (a < 0) a += Math.PI * 2;
          const idx = Math.min(15, Math.floor((a / (Math.PI * 2)) * 16));
          if (r > bins[idx]) bins[idx] = r;
        }
      }
    }
    const sorted = bins.filter(v => v > 10).sort((a, b) => a - b);
    if (sorted.length < 6) return { solidity, armBayRatio: 1 };
    const rBay = sorted[Math.floor(sorted.length * 0.15)];
    const rArm = sorted[Math.floor(sorted.length * 0.90)];
    const armBayRatio = rBay > 1 ? +(rArm / rBay).toFixed(2) : 1;
    return { solidity, armBayRatio };
  }

  // --------------------------------------------------------------------------
  // Step 1: Anti-Pancake & Anti-Tentacle Multi-Lobe Organic Macro-Wards (Solid Inner Core + Outer Fringe Ring)
  // --------------------------------------------------------------------------
  function buildOrganicMacroWards(rng, preset, terrainBlocked = null) {
    const isMetro = preset === 'metropolis';
    const cfg = isMetro
      ? { totalSites: 210, coreCount: 84, scale: 1.24, bound: 2600, adjDist: 280 }
      : preset === 'large'
      ? { totalSites: 74, coreCount: 28, scale: 1.26, bound: 1200, adjDist: 220 }
      : (preset === 'medium' || preset === 'standard')
      ? { totalSites: 60, coreCount: 21, scale: 1.22, bound: 1200, adjDist: 220 }
      : { totalSites: 50, coreCount: 16, scale: 1.18, bound: 1200, adjDist: 220 };

    const rot = rng() * Math.PI * 2;
    const cosR = Math.cos(rot), sinR = Math.sin(rot);
    const sx = 1.08 + rng() * 0.12;
    const sy = 0.88 + rng() * 0.10;
    const sa = rng() * Math.PI * 2;

    const sites = [];
    for (let i = 0; i < cfg.totalSites; i++) {
      let lx, ly;
      if (i === 0) {
        lx = 0; ly = 0;
      } else if (i <= 6) {
        const a = sa + ((i - 1) * Math.PI * 2) / 6 + (rng() - 0.5) * 0.22;
        const r = (54 + (rng() - 0.5) * 6) * cfg.scale;
        lx = Math.cos(a) * r * sx;
        ly = Math.sin(a) * r * sy;
      } else {
        const j = i - 5;
        const a = sa + Math.sqrt(j) * 4.85 + (rng() - 0.5) * 0.20;
        const r = (48 + Math.sqrt(j) * 32.0 + j * (1.30 + rng() * 0.75)) * cfg.scale;
        lx = Math.cos(a) * r * sx;
        ly = Math.sin(a) * r * sy;
      }
      sites.push({
        id: i,
        x: lx * cosR - ly * sinR,
        y: lx * sinR + ly * cosR,
      });
    }

    const rawCells = G.buildVoronoiCells(sites, cfg.bound);

    // Anti-Pancake & Anti-Tentacle Multi-Lobe + Deep-Bay Frontier Growth (Candlebark silhouette)
    // 1) Build Voronoi cell adjacency graph so every lobe grows BROAD & CONNECTED (never skinny spider-legs!)
    const cellAdj = Array.from({ length: rawCells.length }, () => new Set());
    const cellCent = rawCells.map(c => (c && c.length >= 3) ? G.polyCentroid(c) : { x: 0, y: 0 });
    for (let i = 0; i < rawCells.length; i++) {
      const ci = rawCells[i];
      if (!ci || ci.length < 3) continue;
      for (let j = i + 1; j < rawCells.length; j++) {
        const cj = rawCells[j];
        if (!cj || cj.length < 3) continue;
        if (Math.hypot(cellCent[i].x - cellCent[j].x, cellCent[i].y - cellCent[j].y) > cfg.adjDist) continue;
        const sharedPts = [];
        for (const pi of ci) {
          for (const pj of cj) {
            if (Math.hypot(pi.x - pj.x, pi.y - pj.y) < 3.5) {
              sharedPts.push(pi);
              break;
            }
          }
        }
        let hasValidEdge = false;
        if (sharedPts.length >= 2) {
          for (let a = 0; a < sharedPts.length && !hasValidEdge; a++) {
            for (let b = a + 1; b < sharedPts.length; b++) {
              if (Math.hypot(sharedPts[a].x - sharedPts[b].x, sharedPts[a].y - sharedPts[b].y) >= 11.0) {
                hasValidEdge = true;
                break;
              }
            }
          }
        }
        if (hasValidEdge) {
          cellAdj[i].add(j);
          cellAdj[j].add(i);
        }
      }
    }

    // 1.5) Terrain-first pre-marking: never expand Voronoi urban cells into ocean/lake/steep mountains
    const blockedCells = new Set();
    if (terrainBlocked) {
      for (let i = 1; i < rawCells.length; i++) {
        const c = rawCells[i];
        if (!c || c.length < 3) continue;
        const cent = cellCent[i];
        let blk = terrainBlocked(cent.x, cent.y, 10);
        if (!blk) {
          for (let k = 0; k < c.length; k++) {
            if (terrainBlocked(c[k].x, c[k].y, 4)) { blk = true; break; }
          }
        }
        if (blk) blockedCells.add(i);
      }
    }

    // 2) Define 3~4 asymmetrical plump lobe axes (when terrainBlocked is active, steer lobes strictly toward open habitable land!)
    const lobeCount = isMetro ? (4 + Math.floor(rng() * 2)) : (3 + Math.floor(rng() * 2));
    const lobeAngles = [];
    if (terrainBlocked) {
      const rays = [];
      for (let rIdx = 0; rIdx < 36; rIdx++) {
        const a = (rIdx / 36) * Math.PI * 2;
        let reach = 0;
        for (let d = 60; d <= 780; d += 45) {
          if (terrainBlocked(Math.cos(a) * d, Math.sin(a) * d, 14)) break;
          reach = d;
        }
        rays.push({ a, reach });
      }
      rays.sort((u, v) => v.reach - u.reach);
      for (let rIdx = 0; rIdx < rays.length && lobeAngles.length < lobeCount; rIdx++) {
        const candA = rays[rIdx].a;
        if (rays[rIdx].reach < 160 && lobeAngles.length >= 2) break;
        let ok = true;
        for (const prev of lobeAngles) {
          if (Math.abs(Math.atan2(Math.sin(candA - prev), Math.cos(candA - prev))) < 0.72) { ok = false; break; }
        }
        if (ok) lobeAngles.push(candA);
      }
      lobeAngles.sort((a, b) => a - b);
    }
    while (lobeAngles.length < lobeCount) {
      lobeAngles.push(rot + (lobeAngles.length * Math.PI * 2) / lobeCount + (rng() - 0.5) * 0.36);
    }
    // Place concave bays strictly at angular midpoints between lobes (wrap-safe)
    const bayAngles = [];
    for (let k = 0; k < lobeCount; k++) {
      const a0 = lobeAngles[k];
      const a1 = lobeAngles[(k + 1) % lobeCount];
      let d = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
      if (d <= 0) d += Math.PI * 2;
      bayAngles.push(a0 + d * 0.5);
    }
    // Always carve 2 primary deep bays (opposite-ish), avoiding both round pancakes and skinny crosses
    const activeBays = isMetro && lobeCount >= 5
      ? [bayAngles[0], bayAngles[2], bayAngles[3]]
      : [bayAngles[0], bayAngles[Math.floor(lobeCount / 2)]];

    // 3) Iterative connected frontier expansion with hard radial cap (prevents runaway road tentacles!)
    const coreSet = new Set([0]);
    const targetCount = Math.min(cfg.coreCount + 1, rawCells.length);

    // First lock ALL immediate Voronoi neighbors of plaza (cell 0) + closest 5 cells so plaza is 360-degree surrounded
    const byDistToCenter = [];
    for (let i = 1; i < rawCells.length; i++) {
      if (blockedCells.has(i) || !rawCells[i] || rawCells[i].length < 3) continue;
      byDistToCenter.push({ id: i, r: Math.hypot(cellCent[i].x, cellCent[i].y) });
    }
    byDistToCenter.sort((a, b) => a.r - b.r);
    for (const nb of cellAdj[0]) {
      if (coreSet.size < targetCount && !blockedCells.has(nb) && rawCells[nb] && rawCells[nb].length >= 3) {
        coreSet.add(nb);
      }
    }
    for (let k = 0; k < 5 && k < byDistToCenter.length; k++) {
      if (coreSet.size < targetCount) coreSet.add(byDistToCenter[k].id);
    }
    const plazaRingSet = new Set(coreSet);

    function cellBayPen(id) {
      const cent = cellCent[id];
      const ang = Math.atan2(cent.y, cent.x);
      let bp = 0;
      for (const ba of activeBays) {
        const diff = Math.abs(Math.atan2(Math.sin(ang - ba), Math.cos(ang - ba)));
        bp = Math.max(bp, Math.pow(Math.max(0, Math.cos(diff * 1.65)), 1.4));
      }
      return bp;
    }

    function cellLobeBonus(id) {
      const cent = cellCent[id];
      const ang = Math.atan2(cent.y, cent.x);
      let lb = 0;
      for (const la of lobeAngles) {
        const diff = Math.abs(Math.atan2(Math.sin(ang - la), Math.cos(ang - la)));
        lb = Math.max(lb, Math.pow(Math.max(0, Math.cos(diff * 1.32)), 1.25));
      }
      return lb;
    }

    function isConnectedWithout(removeId) {
      const visited = new Set([0]);
      const queue = [0];
      while (queue.length > 0) {
        const cur = queue.shift();
        for (const nb of cellAdj[cur]) {
          if (nb !== removeId && coreSet.has(nb) && !visited.has(nb)) {
            visited.add(nb);
            queue.push(nb);
          }
        }
      }
      return visited.size === coreSet.size - 1;
    }

    function computeCoreSolidity() {
      const pts = [];
      let area = 0;
      for (const id of coreSet) {
        const c = rawCells[id];
        if (!c || c.length < 3) continue;
        area += Math.abs(G.signedArea(c));
        for (const p of c) pts.push(p);
      }
      if (pts.length < 3) return 1;
      const hull = computeConvexHull(pts);
      const hullArea = Math.abs(G.signedArea(hull));
      return hullArea > 1 ? area / hullArea : 1;
    }

    function computeCoreArmBay() {
      let ccx = 0, ccy = 0, cw = 0;
      for (const id of coreSet) {
        const c = rawCells[id];
        if (!c || c.length < 3) continue;
        const a = Math.abs(G.signedArea(c));
        const cent = cellCent[id];
        ccx += cent.x * a;
        ccy += cent.y * a;
        cw += a;
      }
      const ox = cw > 1 ? ccx / cw : 0;
      const oy = cw > 1 ? ccy / cw : 0;
      const bins = new Array(16).fill(0);
      for (const id of coreSet) {
        const c = rawCells[id];
        if (!c) continue;
        const cent = cellCent[id];
        for (let i = 0; i < c.length; i++) {
          const p = c[i], q = c[(i + 1) % c.length];
          for (const t of [0, 0.5]) {
            const vx = p.x + (q.x - p.x) * t;
            const vy = p.y + (q.y - p.y) * t;
            const px = cent.x + (vx - cent.x) * 0.80 - ox;
            const py = cent.y + (vy - cent.y) * 0.80 - oy;
            const r = Math.hypot(px, py);
            let a = Math.atan2(py, px);
            if (a < 0) a += Math.PI * 2;
            const idx = Math.min(15, Math.floor((a / (Math.PI * 2)) * 16));
            if (r > bins[idx]) bins[idx] = r;
          }
        }
      }
      const sorted = bins.filter(v => v > 10).sort((a, b) => a - b);
      if (sorted.length < 6) return { ratio: 1, minBinIdx: 0, maxBinIdx: 0 };
      const rBay = sorted[Math.floor(sorted.length * 0.15)];
      const rArm = sorted[Math.floor(sorted.length * 0.90)];
      let minBinIdx = 0, maxBinIdx = 0;
      for (let i = 1; i < 16; i++) {
        if (bins[i] < bins[minBinIdx]) minBinIdx = i;
        if (bins[i] > bins[maxBinIdx]) maxBinIdx = i;
      }
      return { ratio: rBay > 1 ? rArm / rBay : 1, minBinIdx, maxBinIdx, bins };
    }

    while (coreSet.size < targetCount) {
      let bestIdx = -1;
      let bestScore = Infinity;

      let sumR = 0, cntR = 0;
      for (const id of coreSet) {
        if (id === 0) continue;
        sumR += Math.hypot(cellCent[id].x, cellCent[id].y);
        cntR++;
      }
      const meanR = cntR > 0 ? sumR / cntR : 70;
      const hardMaxR = Math.max(160 * cfg.scale, meanR * 1.76);
      let fallbackIdx = -1, fallbackR = Infinity;

      for (let i = 1; i < rawCells.length; i++) {
        if (coreSet.has(i) || blockedCells.has(i) || !rawCells[i] || rawCells[i].length < 3) continue;
        let adjCount = 0;
        for (const nb of cellAdj[i]) {
          if (coreSet.has(nb)) adjCount++;
        }
        if (adjCount === 0) continue;

        const cent = cellCent[i];
        const r = Math.hypot(cent.x, cent.y);
        if (r < fallbackR) { fallbackR = r; fallbackIdx = i; }
        if (r > hardMaxR) continue; // Hard anti-tentacle clamp!

        const lobeBonus = cellLobeBonus(i);
        const bayPen = cellBayPen(i);
        const plumpBonus = (bayPen > 0.18 ? 0 : Math.min(2, adjCount) * 18) - (adjCount === 1 && lobeBonus < 0.45 ? 18 : 0);
        const score = r * (1.0 - 0.46 * lobeBonus + 1.22 * bayPen) - plumpBonus + (rng() - 0.5) * 6;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      if (bestIdx === -1) bestIdx = fallbackIdx;
      if (bestIdx === -1) break;
      coreSet.add(bestIdx);
    }

    // 4) Dual-Bound Silhouette Optimizer (guarantees Candlebark multi-lobe Goldilocks zone:
    //    NOT a round pancake AND NOT skinny runaway highway tentacles)
    function silhouetteLoss(sol, abRatio) {
      let loss = 0;
      if (sol > 0.755) loss += (sol - 0.755) * 24;
      if (sol < 0.66) loss += (0.66 - sol) * 18;
      if (abRatio > 1.70) loss += (abRatio - 1.70) * 5.0;
      if (abRatio < 1.62) loss += (1.62 - abRatio) * 8.0;
      return loss;
    }

    const maxOptPasses = isMetro ? 6 : 8;
    for (let pass = 0; pass < maxOptPasses; pass++) {
      const curSol = computeCoreSolidity();
      const curAB = computeCoreArmBay().ratio;
      const curLoss = silhouetteLoss(curSol, curAB);
      if (curLoss <= 0.001) break;

      let sumR = 0, cntR = 0;
      for (const id of coreSet) {
        if (id === 0) continue;
        sumR += Math.hypot(cellCent[id].x, cellCent[id].y);
        cntR++;
      }
      const meanR = cntR > 0 ? sumR / cntR : 70;

      // Candidate removable non-plaza cells
      const removables = [];
      for (const id of coreSet) {
        if (!plazaRingSet.has(id) && isConnectedWithout(id)) removables.push(id);
      }
      // Candidate adjacent frontier cells (bounded by anti-tentacle ceiling)
      const frontier = [];
      for (let i = 1; i < rawCells.length; i++) {
        if (coreSet.has(i) || !rawCells[i] || rawCells[i].length < 3) continue;
        let adjIn = 0;
        for (const nb of cellAdj[i]) { if (coreSet.has(nb)) adjIn++; }
        if (adjIn === 0) continue;
        const r = Math.hypot(cellCent[i].x, cellCent[i].y);
        if (r > meanR * 1.74) continue;
        frontier.push({ id: i, adjIn, r });
      }

      const optRemovables = isMetro && removables.length > 14
        ? removables.slice().sort((a, b) => Math.hypot(cellCent[b].x, cellCent[b].y) - Math.hypot(cellCent[a].x, cellCent[a].y)).slice(0, 14)
        : removables;
      const optFrontier = isMetro && frontier.length > 16
        ? frontier.slice().sort((a, b) => (b.adjIn - a.adjIn) || (a.r - b.r)).slice(0, 16)
        : frontier;

      let bestPair = null;
      let bestLoss = curLoss - 0.005;
      for (const remId of optRemovables) {
        coreSet.delete(remId);
        for (const f of optFrontier) {
          // Ensure still connected to remaining coreSet
          let stillAdj = 0;
          for (const nb of cellAdj[f.id]) { if (coreSet.has(nb)) stillAdj++; }
          if (stillAdj === 0) continue;
          coreSet.add(f.id);
          const s2 = computeCoreSolidity();
          const ab2 = computeCoreArmBay().ratio;
          // Mild plumpness preference so we never create 1-neighbor spikes
          const spikePen = stillAdj === 1 ? (f.r > meanR * 1.46 ? 0.60 : 0.06) : 0;
          const l2 = silhouetteLoss(s2, ab2) + spikePen;
          if (l2 < bestLoss) {
            bestLoss = l2;
            bestPair = [remId, f.id];
          }
          coreSet.delete(f.id);
        }
        coreSet.add(remId);
      }
      if (!bestPair) break;
      coreSet.delete(bestPair[0]);
      coreSet.add(bestPair[1]);
    }

    const vertices = [];
    const vMergeEps = 2.2;
    function getOrAddVertex(x, y) {
      for (let i = 0; i < vertices.length; i++) {
        if (Math.hypot(vertices[i].x - x, vertices[i].y - y) < vMergeEps) return i;
      }
      const id = vertices.length;
      vertices.push({ id, x, y, ox: x, oy: y, isBoundary: false, isPlaza: false });
      return id;
    }

    const patches = [];
    for (const idx of coreSet) {
      const cell = G.cleanPolygonCCW(rawCells[idx], 1.5, 0.998);
      if (!cell || cell.length < 3) continue;
      const vIds = [];
      for (const p of cell) {
        const vid = getOrAddVertex(p.x, p.y);
        if (vIds[vIds.length - 1] !== vid) vIds.push(vid);
      }
      if (vIds.length > 1 && vIds[0] === vIds[vIds.length - 1]) vIds.pop();
      if (vIds.length < 3) continue;
      patches.push({
        id: idx,
        role: idx === 0 ? 'plaza' : 'core',
        zone: idx === 0 ? 'plaza' : 'inner',
        vIds,
      });
    }

    // optimizeJunctions(): collapse short edges < 16m (PROTECT central plaza vertices so hub retains 6~7 spokes!)
    const plazaInitVerts = new Set((patches.find(p => p.role === 'plaza') || { vIds: [] }).vIds);
    const minEdgeLen = 16.0;
    for (let pass = 0; pass < 3; pass++) {
      let mergedAny = false;
      const edgeCounts = new Map();
      for (const p of patches) {
        for (let i = 0; i < p.vIds.length; i++) {
          const u = p.vIds[i], v = p.vIds[(i + 1) % p.vIds.length];
          if (u === v) continue;
          const key = u < v ? `${u}_${v}` : `${v}_${u}`;
          if (!edgeCounts.has(key)) edgeCounts.set(key, [u, v]);
        }
      }
      for (const [, [u, v]] of edgeCounts) {
        if (plazaInitVerts.has(u) || plazaInitVerts.has(v)) continue;
        const vu = vertices[u], vv = vertices[v];
        if (!vu || !vv) continue;
        if (dist(vu, vv) < minEdgeLen) {
          const mx = (vu.x + vv.x) * 0.5;
          const my = (vu.y + vv.y) * 0.5;
          vu.x = mx; vu.y = my; vu.ox = mx; vu.oy = my;
          for (const p of patches) {
            for (let i = 0; i < p.vIds.length; i++) {
              if (p.vIds[i] === v) p.vIds[i] = u;
            }
            const dedup = [];
            for (let i = 0; i < p.vIds.length; i++) {
              if (dedup[dedup.length - 1] !== p.vIds[i]) dedup.push(p.vIds[i]);
            }
            if (dedup.length > 1 && dedup[0] === dedup[dedup.length - 1]) dedup.pop();
            p.vIds = dedup;
          }
          mergedAny = true;
          break;
        }
      }
      if (!mergedAny) break;
    }

    const validPatches = [];
    for (const p of patches) {
      if (p.vIds.length < 3) continue;
      const pts = p.vIds.map(id => vertices[id]);
      if (G.signedArea(pts) < 0) p.vIds.reverse();
      if (Math.abs(G.signedArea(pts)) < 350) continue;
      validPatches.push(p);
    }

    // Snug central plaza (~32-38m)
    const plazaPatch = validPatches.find(p => p.role === 'plaza');
    if (plazaPatch) {
      const pPts = plazaPatch.vIds.map(id => vertices[id]);
      const pc = G.polyCentroid(pPts);
      const area = Math.abs(G.signedArea(pPts));
      if (area > 1550) {
        const factor = Math.sqrt(1350 / area);
        for (const vid of plazaPatch.vIds) {
          const v = vertices[vid];
          v.x = pc.x + (v.x - pc.x) * factor;
          v.y = pc.y + (v.y - pc.y) * factor;
          v.isPlaza = true;
        }
      } else {
        for (const vid of plazaPatch.vIds) vertices[vid].isPlaza = true;
      }
    }

    // Strict Edge-Connected Component Filter from plazaPatch (ZERO pinch-point floating islands!)
    let connectedPatches = validPatches;
    if (plazaPatch) {
      for (let prunePass = 0; prunePass < 6; prunePass++) {
        const pEdgeMap = new Map();
        const pAdj = new Map();
        for (const p of connectedPatches) pAdj.set(p.id, new Map());
        for (const p of connectedPatches) {
          const n = p.vIds.length;
          for (let i = 0; i < n; i++) {
            const u = p.vIds[i], v = p.vIds[(i + 1) % n];
            if (u === v) continue;
            const k = u < v ? `${u}_${v}` : `${v}_${u}`;
            if (!pEdgeMap.has(k)) pEdgeMap.set(k, []);
            pEdgeMap.get(k).push({ patch: p, len: dist(vertices[u], vertices[v]) });
          }
        }
        for (const list of pEdgeMap.values()) {
          if (list.length === 2) {
            const a = list[0].patch.id, b = list[1].patch.id, elen = list[0].len;
            pAdj.get(a).set(b, Math.max(pAdj.get(a).get(b) || 0, elen));
            pAdj.get(b).set(a, Math.max(pAdj.get(b).get(a) || 0, elen));
          }
        }
        // BFS from plazaPatch over edges >= 14m
        const visited = new Set([plazaPatch.id]);
        const q = [plazaPatch.id];
        while (q.length > 0) {
          const cur = q.shift();
          for (const [nb, elen] of (pAdj.get(cur) || new Map())) {
            if (elen >= 10.0 && !visited.has(nb)) {
              visited.add(nb);
              q.push(nb);
            }
          }
        }
        // Compute primal street-graph vertices reachable from plazaPatch over internal edges (list.length === 2)
        const intVertAdj = new Map();
        for (const [k, list] of pEdgeMap.entries()) {
          if (list.length === 2) {
            const [us, vs] = k.split('_');
            const u = Number(us), v = Number(vs);
            if (!intVertAdj.has(u)) intVertAdj.set(u, new Set());
            if (!intVertAdj.has(v)) intVertAdj.set(v, new Set());
            intVertAdj.get(u).add(v);
            intVertAdj.get(v).add(u);
          }
        }
        const primalReach = new Set(plazaPatch.vIds);
        const pq = Array.from(plazaPatch.vIds);
        while (pq.length > 0) {
          const cur = pq.shift();
          for (const nb of (intVertAdj.get(cur) || new Set())) {
            if (!primalReach.has(nb)) {
              primalReach.add(nb);
              pq.push(nb);
            }
          }
        }
        // Keep every patch edge-connected to plazaPatch AND touching the primal hub street network
        // (ONLY drop a patch if it is detached, pinched < 12m, or has ZERO vertices in primalReach!)
        const nextList = connectedPatches.filter(p => {
          if (p.id === plazaPatch.id) return true;
          if (!visited.has(p.id)) return false;
          const nbs = pAdj.get(p.id) || new Map();
          if (nbs.size === 1) {
            const onlyLen = Array.from(nbs.values())[0];
            if (onlyLen < 12.0) return false;
          }
          // Check if at least one shared internal edge of p is in primalReach
          let hasHubEdge = false;
          for (let i = 0; i < p.vIds.length; i++) {
            const u = p.vIds[i], v = p.vIds[(i + 1) % p.vIds.length];
            const k = u < v ? `${u}_${v}` : `${v}_${u}`;
            const list = pEdgeMap.get(k);
            if (list && list.length === 2 && primalReach.has(u) && primalReach.has(v)) {
              hasHubEdge = true;
              break;
            }
          }
          return hasHubEdge;
        });
        // Eliminate any rare tangential chord whose endpoints aren't in primalReach by dropping only the farthest of its 2 patches
        const dropIds = new Set();
        const keptSet = new Set(nextList.map(p => p.id));
        for (const [k, list] of pEdgeMap.entries()) {
          if (list.length === 2 && keptSet.has(list[0].patch.id) && keptSet.has(list[1].patch.id)) {
            const [us, vs] = k.split('_');
            const u = Number(us), v = Number(vs);
            if (!primalReach.has(u) || !primalReach.has(v)) {
              const p0 = list[0].patch, p1 = list[1].patch;
              const c0 = G.polyCentroid(p0.vIds.map(id => vertices[id]));
              const c1 = G.polyCentroid(p1.vIds.map(id => vertices[id]));
              const drop = Math.hypot(c0.x, c0.y) >= Math.hypot(c1.x, c1.y) ? p0.id : p1.id;
              if (drop !== plazaPatch.id) dropIds.add(drop);
            }
          }
        }
        const finalNext = dropIds.size > 0 ? nextList.filter(p => !dropIds.has(p.id)) : nextList;
        if (finalNext.length === connectedPatches.length) break;
        connectedPatches = finalNext;
      }
    }

    return { vertices, patches: connectedPatches };
  }

  // --------------------------------------------------------------------------
  // Step 2: Continuous Curved Street Chains + Open Fringe (NO Closed Ring!)
  // --------------------------------------------------------------------------
  function buildCurvedStreetGraph(vertices, patches, rng, preset, terrainBlocked = null) {
    const edgeMap = new Map();
    const adj = new Map();
    function edgeKey(u, v) { return u < v ? `${u}_${v}` : `${v}_${u}`; }

    for (const p of patches) {
      const n = p.vIds.length;
      for (let i = 0; i < n; i++) {
        const u = p.vIds[i], v = p.vIds[(i + 1) % n];
        if (u === v) continue;
        const k = edgeKey(u, v);
        let e = edgeMap.get(k);
        if (!e) {
          e = { key: k, u: Math.min(u, v), v: Math.max(u, v), patches: [], tier: 'arterial', isBoundary: false, splinePts: null };
          edgeMap.set(k, e);
        }
        e.patches.push(p);
        if (!adj.has(u)) adj.set(u, new Set());
        if (!adj.has(v)) adj.set(v, new Set());
        adj.get(u).add(v);
        adj.get(v).add(u);
      }
    }

    const boundaryVerts = new Set();
    for (const e of edgeMap.values()) {
      if (e.patches.length === 1) {
        e.isBoundary = true;
        e.tier = 'open_fringe';
        boundaryVerts.add(e.u);
        boundaryVerts.add(e.v);
        vertices[e.u].isBoundary = true;
        vertices[e.v].isBoundary = true;
        if (e.patches[0].role !== 'plaza') {
          e.patches[0].zone = 'fringe';
        }
      }
    }

    const plazaPatch = patches.find(p => p.role === 'plaza') || patches[0];
    const plazaVerts = new Set(plazaPatch.vIds);
    const townCenter = G.polyCentroid(plazaPatch.vIds.map(id => vertices[id]));

    const bList = Array.from(boundaryVerts).map(vid => {
      const v = vertices[vid];
      return {
        vid,
        ang: Math.atan2(v.y - townCenter.y, v.x - townCenter.x),
        r: Math.hypot(v.x - townCenter.x, v.y - townCenter.y),
      };
    });

    function routeArtery(startVid, usedPlazaEntries) {
      const pq = [{ vid: startVid, prev: -1, cost: 0 }];
      const bestCost = new Map();
      const parent = new Map();
      bestCost.set(startVid, 0);

      let reached = -1;
      while (pq.length) {
        pq.sort((a, b) => a.cost - b.cost);
        const cur = pq.shift();
        if (plazaVerts.has(cur.vid)) {
          reached = cur.vid;
          break;
        }
        const nbs = adj.get(cur.vid);
        if (!nbs) continue;
        for (const nxt of nbs) {
          const e = edgeMap.get(edgeKey(cur.vid, nxt));
          if (!e || e.isBoundary) continue;
          let stepCost = dist(vertices[cur.vid], vertices[nxt]);
          // Reserve >= 3 plaza spokes for Blue secondary avenues (arterial): once 3 distinct plaza entries are used by Red highways,
          // let the 4th highway merge into an existing major entrance (just like Candlebark's North Mire fork!)
          if (usedPlazaEntries && plazaVerts.has(nxt)) {
            if (usedPlazaEntries.size >= 5 && !usedPlazaEntries.has(nxt)) {
              stepCost += 180;
            } else if (usedPlazaEntries.size < 5 && usedPlazaEntries.has(nxt)) {
              stepCost += 28;
            }
          }
          if (cur.prev !== -1) {
            const p0 = vertices[cur.prev], p1 = vertices[cur.vid], p2 = vertices[nxt];
            const ux = p1.x - p0.x, uy = p1.y - p0.y;
            const vx = p2.x - p1.x, vy = p2.y - p1.y;
            const ul = Math.hypot(ux, uy), vl = Math.hypot(vx, vy);
            if (ul > 1e-4 && vl > 1e-4) {
              const cosA = (ux * vx + uy * vy) / (ul * vl);
              stepCost += (1 - cosA) * 20;
            }
          }
          const nc = cur.cost + stepCost;
          if (!bestCost.has(nxt) || nc < bestCost.get(nxt)) {
            bestCost.set(nxt, nc);
            parent.set(nxt, cur.vid);
            pq.push({ vid: nxt, prev: cur.vid, cost: nc });
          }
        }
      }

      const path = [];
      if (reached !== -1) {
        let cur = reached;
        while (cur !== undefined) {
          path.push(cur);
          if (cur === startVid) break;
          cur = parent.get(cur);
        }
        path.reverse();
      }
      return path;
    }

    // Pre-verify which boundary vertices can actually route continuously to the central plaza
    const routableCandidates = [];
    for (const cand of bList) {
      const nbs = adj.get(cand.vid) || new Set();
      let hasInternal = false;
      for (const nb of nbs) {
        const e = edgeMap.get(edgeKey(cand.vid, nb));
        if (e && !e.isBoundary) { hasInternal = true; break; }
      }
      if (!hasInternal) continue;
      // Terrain-first gate rule: NEVER place a land gate facing ocean/lake/steep mountains!
      if (terrainBlocked) {
        const cv = vertices[cand.vid];
        const odx = Math.cos(cand.ang), ody = Math.sin(cand.ang);
        if (
          terrainBlocked(cv.x + odx * 38, cv.y + ody * 38, 12) ||
          terrainBlocked(cv.x + odx * 95, cv.y + ody * 95, 14) ||
          terrainBlocked(cv.x + odx * 165, cv.y + ody * 165, 14)
        ) {
          continue;
        }
      }
      const testPath = routeArtery(cand.vid, null);
      if (testPath.length >= 2 && plazaVerts.has(testPath[testPath.length - 1])) {
        routableCandidates.push(cand);
      }
    }

    const numGates = preset === 'metropolis' ? 10 : 6;
    const minGateSep = preset === 'metropolis' ? 0.36 : 0.56;
    const baseAngle = rng() * Math.PI * 2;
    const gates = [];
    const majorPaths = [];
    const usedPlazaEntries = new Set();
    for (let g = 0; g < numGates; g++) {
      const targetAng = baseAngle + (g * Math.PI * 2) / numGates + (rng() - 0.5) * 0.35;
      let best = null, bestScore = Infinity;
      for (const cand of routableCandidates) {
        if (gates.includes(cand.vid)) continue;
        // Keep gates well-separated angularly so 4 highways serve all lobes cleanly
        let tooClose = false;
        for (const gv of gates) {
          const gAng = Math.atan2(vertices[gv].y - townCenter.y, vertices[gv].x - townCenter.x);
          if (Math.abs(Math.atan2(Math.sin(cand.ang - gAng), Math.cos(cand.ang - gAng))) < minGateSep) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        const diff = Math.abs(Math.atan2(Math.sin(cand.ang - targetAng), Math.cos(cand.ang - targetAng)));
        const score = diff * 120 - cand.r * 0.14;
        if (score < bestScore) {
          bestScore = score;
          best = cand.vid;
        }
      }
      if (best != null) {
        const path = routeArtery(best, usedPlazaEntries);
        if (path.length >= 2 && plazaVerts.has(path[path.length - 1])) {
          gates.push(best);
          majorPaths.push(path);
          usedPlazaEntries.add(path[path.length - 1]);
          for (let i = 0; i < path.length - 1; i++) {
            const e = edgeMap.get(edgeKey(path[i], path[i + 1]));
            if (e) e.tier = 'major';
          }
        }
      }
    }

    // Organic Cross-Connecting Major Roads (v3.8):
    // 当相邻两条发散的二级主干(major)随半径拉开到一定距离后，沿原生 Voronoi 街区边用相同转角惩罚寻路，
    // 生成“以微曲直连为主、错落交错而非几何圆环”的二级横向联络道！
    function routeCrossMajor(startVid, endVid) {
      const pq = [{ vid: startVid, prev: -1, cost: 0 }];
      const bestCost = new Map();
      const parent = new Map();
      bestCost.set(startVid, 0);
      let reached = -1;

      while (pq.length) {
        pq.sort((a, b) => a.cost - b.cost);
        const cur = pq.shift();
        if (cur.vid === endVid) { reached = cur.vid; break; }
        const nbs = adj.get(cur.vid);
        if (!nbs) continue;
        for (const nxt of nbs) {
          const e = edgeMap.get(edgeKey(cur.vid, nxt));
          if (!e || e.isBoundary) continue;
          if (plazaVerts.has(nxt)) continue;
          const vNxt = vertices[nxt];
          const rNxt = Math.hypot(vNxt.x - townCenter.x, vNxt.y - townCenter.y);
          if (rNxt < 120) continue; // 不回穿城心广场

          let stepCost = dist(vertices[cur.vid], vNxt);
          // 轻微偏好已有道路走向保持顺直（与放射二级路同源的转角惩罚）
          if (cur.prev !== -1) {
            const p0 = vertices[cur.prev], p1 = vertices[cur.vid], p2 = vNxt;
            const ux = p1.x - p0.x, uy = p1.y - p0.y;
            const vx = p2.x - p1.x, vy = p2.y - p1.y;
            const ul = Math.hypot(ux, uy), vl = Math.hypot(vx, vy);
            if (ul > 1e-4 && vl > 1e-4) {
              const cosA = (ux * vx + uy * vy) / (ul * vl);
              stepCost += (1 - cosA) * 26;
            }
          }
          // 稍微抑制复用已有 major，鼓励走出独立清晰的横向连线
          if (e.tier === 'major') stepCost *= 1.18;

          const nc = cur.cost + stepCost;
          if (!bestCost.has(nxt) || nc < bestCost.get(nxt)) {
            bestCost.set(nxt, nc);
            parent.set(nxt, cur.vid);
            pq.push({ vid: nxt, prev: cur.vid, cost: nc });
          }
        }
      }

      const path = [];
      if (reached !== -1) {
        let cur = reached;
        while (cur !== undefined) {
          path.push(cur);
          if (cur === startVid) break;
          cur = parent.get(cur);
        }
        path.reverse();
      }
      return path;
    }

    if (majorPaths.length >= 3) {
      // 按门户方位角排序各条放射二级主干
      const sortedSpokes = majorPaths.map((path, idx) => {
        const gv = vertices[gates[idx]];
        return {
          path,
          ang: Math.atan2(gv.y - townCenter.y, gv.x - townCenter.x),
        };
      }).sort((a, b) => a.ang - b.ang);

      const pickVertNearR = (path, targetR) => {
        let bestVid = -1, bestDiff = Infinity;
        for (let k = 0; k < path.length; k++) {
          const vid = path[k];
          if (plazaVerts.has(vid)) continue;
          const v = vertices[vid];
          const r = Math.hypot(v.x - townCenter.x, v.y - townCenter.y);
          const diff = Math.abs(r - targetR);
          if (diff < bestDiff) { bestDiff = diff; bestVid = vid; }
        }
        return bestDiff <= 95 ? bestVid : -1;
      };

      // 按城市实际城门中位半径动态自适应两层错落半径带，不再写死固定米数与过窄的 maxChord 上限
      const gateRadii = sortedSpokes.map(sp => {
        const v0 = vertices[sp.path[0]];
        return Math.hypot(v0.x - townCenter.x, v0.y - townCenter.y);
      }).sort((a, b) => a - b);
      const cityR = Math.max(320, gateRadii[Math.floor(gateRadii.length * 0.5)] || 600);

      const bands = preset === 'metropolis'
        ? [
            { baseR: cityR * 0.39, jitter: cityR * 0.065, minChord: cityR * 0.16, maxChord: cityR * 1.15, prob: 0.85, maxDetour: 1.52 },
            { baseR: cityR * 0.63, jitter: cityR * 0.080, minChord: cityR * 0.20, maxChord: cityR * 1.25, prob: 0.82, maxDetour: 1.55 },
          ]
        : [
            { baseR: cityR * 0.46, jitter: cityR * 0.075, minChord: cityR * 0.17, maxChord: cityR * 1.15, prob: 0.82, maxDetour: 1.55 },
          ];

      const tryConnectSector = (spA, spB, rA, rB, minChord, maxChord, maxDetour) => {
        const vA = pickVertNearR(spA.path, rA);
        const vB = pickVertNearR(spB.path, rB);
        if (vA < 0 || vB < 0 || vA === vB) return false;

        const chord = dist(vertices[vA], vertices[vB]);
        if (chord < minChord || chord > maxChord) return false;

        const crossPath = routeCrossMajor(vA, vB);
        if (crossPath.length < 2) return false;

        let pathLen = 0;
        for (let k = 0; k < crossPath.length - 1; k++) {
          pathLen += dist(vertices[crossPath[k]], vertices[crossPath[k + 1]]);
        }
        if (pathLen > chord * maxDetour) return false;

        for (let k = 0; k < crossPath.length - 1; k++) {
          const e = edgeMap.get(edgeKey(crossPath[k], crossPath[k + 1]));
          if (e && !e.isBoundary) e.tier = 'major';
        }
        return true;
      };

      const sectorConnected = new Array(sortedSpokes.length).fill(false);

      // 第一轮：按自适应两档错落半径带生成有机横向二级联络道
      for (let bi = 0; bi < bands.length; bi++) {
        const bd = bands[bi];
        for (let i = 0; i < sortedSpokes.length; i++) {
          if (rng() > bd.prob) continue;
          const spA = sortedSpokes[i];
          const spB = sortedSpokes[(i + 1) % sortedSpokes.length];
          const rA = bd.baseR + (rng() - 0.5) * bd.jitter * 2;
          const rB = bd.baseR + (rng() - 0.5) * bd.jitter * 2;
          if (tryConnectSector(spA, spB, rA, rB, bd.minChord, bd.maxChord, bd.maxDetour)) {
            sectorConnected[i] = true;
          }
        }
      }

      // 第二轮（闭环保底 Pass）：保证每个非海域隔断的相邻扇区（张角 <= 130°）至少形成 1 条二级联络道，不因随机跳过或宽扇区导致断环
      const fallbackScales = [0.50, 0.39, 0.62, 0.31];
      for (let i = 0; i < sortedSpokes.length; i++) {
        if (sectorConnected[i]) continue;
        const spA = sortedSpokes[i];
        const spB = sortedSpokes[(i + 1) % sortedSpokes.length];
        let dAng = spB.ang - spA.ang;
        if (dAng <= 0) dAng += Math.PI * 2;
        if (dAng > (130 * Math.PI) / 180) continue; // 海湾/大片水域阻断时不强行跨海

        for (let fi = 0; fi < fallbackScales.length; fi++) {
          const base = cityR * fallbackScales[fi];
          const rA = base + (rng() - 0.5) * cityR * 0.08;
          const rB = base + (rng() - 0.5) * cityR * 0.08;
          if (tryConnectSector(spA, spB, rA, rB, cityR * 0.13, cityR * 1.30, 1.65)) {
            sectorConnected[i] = true;
            break;
          }
        }
      }
    }

    // Waterfront Promenade: boundary edges bordering ocean/lake/mountains become continuous coastal arterial roads instead of severed dead-ends
    if (terrainBlocked) {
      for (const e of edgeMap.values()) {
        if (!e.isBoundary || e.tier !== 'open_fringe') continue;
        const va = vertices[e.u], vb = vertices[e.v];
        const mx = (va.x + vb.x) * 0.5, my = (va.y + vb.y) * 0.5;
        const dx = vb.x - va.x, dy = vb.y - va.y;
        const dl = Math.hypot(dx, dy) || 1;
        let nx = -dy / dl, ny = dx / dl;
        if (nx * (mx - townCenter.x) + ny * (my - townCenter.y) < 0) { nx = -nx; ny = -ny; }
        if (terrainBlocked(mx + nx * 24, my + ny * 24, 8)) {
          e.tier = 'arterial';
        }
      }
    }

    // Ensure the central plaza perimeter ring is 100% continuous arterial (or major) so every radial road ties into the plaza hub
    let plazaExposedEdges = 0;
    for (let i = 0; i < plazaPatch.vIds.length; i++) {
      const u = plazaPatch.vIds[i], v = plazaPatch.vIds[(i + 1) % plazaPatch.vIds.length];
      const e = edgeMap.get(edgeKey(u, v));
      if (e) {
        if (e.isBoundary) plazaExposedEdges++;
        if (e.tier === 'open_fringe') e.tier = 'arterial';
      }
    }

    // Topology audit on major + arterial road graph rooted at central plaza
    const hubReachable = new Set(plazaVerts);
    const hubQ = Array.from(plazaVerts);
    while (hubQ.length > 0) {
      const cur = hubQ.shift();
      for (const nxt of (adj.get(cur) || new Set())) {
        const e = edgeMap.get(edgeKey(cur, nxt));
        if (!e || e.tier === 'open_fringe') continue;
        if (!hubReachable.has(nxt)) {
          hubReachable.add(nxt);
          hubQ.push(nxt);
        }
      }
    }
    // Zero floating demotions: all internal edges are guaranteed hub-connected by buildOrganicMacroWards!

    let disconnectedArterials = 0;
    let plazaRadialArterials = 0;
    let plazaRadialMajors = 0;
    for (const e of edgeMap.values()) {
      if (e.tier === 'arterial' || e.tier === 'major') {
        if (!hubReachable.has(e.u) || !hubReachable.has(e.v)) {
          disconnectedArterials++;
        }
        const uIn = plazaVerts.has(e.u), vIn = plazaVerts.has(e.v);
        if (uIn !== vIn) {
          if (e.tier === 'arterial') plazaRadialArterials++;
          if (e.tier === 'major') plazaRadialMajors++;
        }
      }
    }
    const unroutedGates = gates.length - majorPaths.length;

    const usedEdges = new Set();
    const chains = [];

    function extendChain(startU, startV, tierFilter) {
      const chain = [startU, startV];
      usedEdges.add(edgeKey(startU, startV));

      const growEnd = (atStart) => {
        while (true) {
          const tip = atStart ? chain[0] : chain[chain.length - 1];
          const prev = atStart ? chain[1] : chain[chain.length - 2];
          const dx = vertices[tip].x - vertices[prev].x;
          const dy = vertices[tip].y - vertices[prev].y;
          const dl = Math.hypot(dx, dy);
          if (dl < 1e-4) break;

          let bestNxt = -1, bestCos = 0.22;
          const nbs = adj.get(tip);
          if (!nbs) break;
          for (const nxt of nbs) {
            if (nxt === prev) continue;
            const k = edgeKey(tip, nxt);
            if (usedEdges.has(k)) continue;
            const e = edgeMap.get(k);
            if (!e || e.tier !== tierFilter) continue;
            const nx = vertices[nxt].x - vertices[tip].x;
            const ny = vertices[nxt].y - vertices[tip].y;
            const nl = Math.hypot(nx, ny);
            if (nl < 1e-4) continue;
            const cosA = (dx * nx + dy * ny) / (dl * nl);
            if (cosA > bestCos) {
              bestCos = cosA;
              bestNxt = nxt;
            }
          }
          if (bestNxt === -1) break;
          usedEdges.add(edgeKey(tip, bestNxt));
          if (atStart) chain.unshift(bestNxt);
          else chain.push(bestNxt);
          if (chain[0] === chain[chain.length - 1]) break;
        }
      };

      growEnd(false);
      growEnd(true);
      return chain;
    }

    for (const tier of ['major', 'arterial', 'minor', 'open_fringe']) {
      for (const e of edgeMap.values()) {
        if (e.tier === tier && !usedEdges.has(e.key)) {
          chains.push(extendChain(e.u, e.v, tier));
        }
      }
    }

    for (let pass = 0; pass < 3; pass++) {
      const deltas = new Map();
      const counts = new Map();
      for (const ch of chains) {
        if (ch.length < 3) continue;
        const isLoop = ch[0] === ch[ch.length - 1];
        const startI = isLoop ? 0 : 1;
        const endI = ch.length - 1;
        for (let i = startI; i < endI; i++) {
          const vid = ch[i];
          const prevVid = i === 0 ? ch[ch.length - 2] : ch[i - 1];
          const nxtVid = ch[i + 1];
          const v = vertices[vid], vp = vertices[prevVid], vn = vertices[nxtVid];
          const targetX = (vp.x + v.x * 2.4 + vn.x) / 4.4;
          const targetY = (vp.y + v.y * 2.4 + vn.y) / 4.4;
          const w = v.isBoundary ? 0.32 : v.isPlaza ? 0.45 : 0.72;
          const cur = deltas.get(vid) || { x: 0, y: 0 };
          cur.x += (targetX - v.x) * w;
          cur.y += (targetY - v.y) * w;
          deltas.set(vid, cur);
          counts.set(vid, (counts.get(vid) || 0) + 1);
        }
      }
      for (const [vid, d] of deltas) {
        const c = counts.get(vid);
        const v = vertices[vid];
        const nx = v.x + d.x / c;
        const ny = v.y + d.y / c;
        if (Math.hypot(nx - v.ox, ny - v.oy) < 14.0) {
          v.x = nx;
          v.y = ny;
        }
      }
    }

    for (const ch of chains) {
      const isLoop = ch.length > 3 && ch[0] === ch[ch.length - 1];
      for (let i = 0; i < ch.length - 1; i++) {
        const u = ch[i], v = ch[i + 1];
        const e = edgeMap.get(edgeKey(u, v));
        if (!e || e.splinePts) continue;
        const p1 = vertices[u], p2 = vertices[v];
        const edgeLen = dist(p1, p2);

        let p0, p3;
        if (i > 0) p0 = vertices[ch[i - 1]];
        else if (isLoop) p0 = vertices[ch[ch.length - 2]];
        else p0 = { x: p1.x - (p2.x - p1.x), y: p1.y - (p2.y - p1.y) };

        if (i + 2 < ch.length) p3 = vertices[ch[i + 2]];
        else if (isLoop) p3 = vertices[ch[1]];
        else p3 = { x: p2.x + (p2.x - p1.x), y: p2.y + (p2.y - p1.y) };

        const subSteps = edgeLen > 42 ? 4 : edgeLen > 22 ? 3 : 2;
        const pts = [{ x: p1.x, y: p1.y }];
        for (let s = 1; s < subSteps; s++) {
          pts.push(evalCatmullRom(p0, p1, p2, p3, s / subSteps, 0.38));
        }
        pts.push({ x: p2.x, y: p2.y });
        e.splinePts = (u === e.u) ? pts : pts.slice().reverse();
      }
    }

    for (const e of edgeMap.values()) {
      if (!e.splinePts) {
        e.splinePts = [
          { x: vertices[e.u].x, y: vertices[e.u].y },
          { x: vertices[e.v].x, y: vertices[e.v].y },
        ];
      }
    }

    return { edgeMap, gates, majorPaths, townCenter, plazaPatch, topoStats: { plazaExposedEdges, unroutedGates, disconnectedArterials, plazaRadialArterials, plazaRadialMajors, connectedGates: majorPaths.length } };
  }

  // --------------------------------------------------------------------------
  // Step 3: Macro-Ward -> 2~4 Cohesive Sub-Blocks (10~20 Houses Each!)
  // --------------------------------------------------------------------------
  function subdivideMacroWardsIntoSubBlocks(vertices, patches, edgeMap, enableMinorRoads, minorDensity, rng) {
    function edgeKey(u, v) { return u < v ? `${u}_${v}` : `${v}_${u}`; }

    const rawWards = [];
    for (const p of patches) {
      const pts = [];
      const edgeTiers = [];
      const n = p.vIds.length;
      for (let i = 0; i < n; i++) {
        const u = p.vIds[i], v = p.vIds[(i + 1) % n];
        const e = edgeMap.get(edgeKey(u, v));
        if (!e) continue;
        const segPts = (u === e.u) ? e.splinePts : e.splinePts.slice().reverse();
        for (let k = 0; k < segPts.length - 1; k++) {
          pts.push({ x: segPts[k].x, y: segPts[k].y });
          edgeTiers.push(e.tier);
        }
      }
      if (pts.length < 3) continue;
      if (G.signedArea(pts) < 0) {
        pts.reverse();
        edgeTiers.reverse();
      }
      rawWards.push({
        id: `W${p.id}`,
        macroWardId: p.id,
        role: p.role,
        zone: p.zone,
        pts,
        edgeTiers,
      });
    }

    const finalSubBlocks = [];
    const minorAlleySegments = [];

    // KEY v5.3: Strict anti-fragmentation thresholds -> 2~4 solid sub-blocks (10~20 houses) per Macro-Ward!
    const densityCfg = minorDensity === 'sparse'
      ? { stopArea: 3600, stopMinDim: 52, maxDepth: 1, chance: 0.85, minChildArea: 1400, minChildDim: 30 }
      : minorDensity === 'dense'
      ? { stopArea: 2200, stopMinDim: 40, maxDepth: 2, chance: 0.98, minChildArea: 1000, minChildDim: 24 }
      : { stopArea: 2800, stopMinDim: 44, maxDepth: 2, chance: 0.96, minChildArea: 1180, minChildDim: 26 };

    function splitSubBlock(blk, depth) {
      if (!enableMinorRoads || blk.role === 'plaza' || blk.role === 'park' || depth >= densityCfg.maxDepth) {
        return [blk];
      }
      const area = Math.abs(G.signedArea(blk.pts));
      const dims = G.polyMinWidthAndAspect(blk.pts);

      const areaThresh = blk.zone === 'fringe' ? densityCfg.stopArea * 1.12 : densityCfg.stopArea;
      const dimThresh = blk.zone === 'fringe' ? densityCfg.stopMinDim * 1.05 : densityCfg.stopMinDim;
      const effChance = (blk.zone === 'inner' && area > 3000) ? 1.0 : densityCfg.chance;

      if (area < areaThresh || dims.minDim < dimThresh || rng() > effChance) {
        return [blk];
      }

      const pts = blk.pts;
      const n = pts.length;
      const cum = [0];
      for (let i = 0; i < n; i++) {
        cum.push(cum[i] + dist(pts[i], pts[(i + 1) % n]));
      }
      const perim = cum[n];
      if (perim < 145) return [blk];

      function samplePerim(s) {
        const target = ((s % perim) + perim) % perim;
        for (let i = 0; i < n; i++) {
          if (target >= cum[i] && target <= cum[i + 1]) {
            const segL = Math.max(1e-6, cum[i + 1] - cum[i]);
            const t = (target - cum[i]) / segL;
            const a = pts[i], b = pts[(i + 1) % n];
            return {
              x: a.x + (b.x - a.x) * t,
              y: a.y + (b.y - a.y) * t,
              edgeIdx: i,
              tier: blk.edgeTiers[i],
              t,
            };
          }
        }
        return { x: pts[0].x, y: pts[0].y, edgeIdx: 0, tier: blk.edgeTiers[0], t: 0 };
      }

      const cent = G.polyCentroid(pts);
      const cutDir = dims.ang + Math.PI * 0.5 + (rng() - 0.5) * 0.36;
      const cdx = Math.cos(cutDir), cdy = Math.sin(cutDir);

      let bestPair = null, bestScore = Infinity;
      const samples = 26;
      for (let i = 0; i < samples; i++) {
        const sA = (i / samples) * perim;
        const pA = samplePerim(sA);
        for (let j = i + 5; j < samples - 3; j++) {
          const sB = (j / samples) * perim;
          const pB = samplePerim(sB);
          if (pA.tier === 'open_fringe' && pB.tier === 'open_fringe') continue;
          if (depth === 0 && pA.tier !== 'major' && pA.tier !== 'arterial' && pB.tier !== 'major' && pB.tier !== 'arterial') continue;
          const chordL = dist(pA, pB);
          if (chordL < 32 || chordL > dims.maxDim * 0.94) continue;
          const dCent = Math.sqrt(G.distPointToSegSq(cent.x, cent.y, pA.x, pA.y, pB.x, pB.y));
          const ux = (pB.x - pA.x) / chordL, uy = (pB.y - pA.y) / chordL;
          const align = 1 - Math.abs(ux * cdx + uy * cdy);
          const openPen = (pA.tier === 'open_fringe' || pB.tier === 'open_fringe') ? 12 : 0;
          const score = dCent * 1.4 + align * 22 + chordL * 0.12 + openPen;
          if (score < bestScore) {
            bestScore = score;
            bestPair = { pA, pB };
          }
        }
      }

      if (!bestPair) return [blk];

      const { pA, pB } = bestPair;
      const mx = (pA.x + pB.x) * 0.5;
      const my = (pA.y + pB.y) * 0.5;
      const chordL = dist(pA, pB);
      const nx = -(pB.y - pA.y) / chordL;
      const ny = (pB.x - pA.x) / chordL;
      const bowSign = rng() < 0.5 ? 1 : -1;
      const bowAmt = chordL * (0.06 + rng() * 0.05) * bowSign;
      const ctrl = { x: mx + nx * bowAmt, y: my + ny * bowAmt };

      const alleyPts = [];
      const steps = 4;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const mt = 1 - t;
        alleyPts.push({
          x: mt * mt * pA.x + 2 * mt * t * ctrl.x + t * t * pB.x,
          y: mt * mt * pA.y + 2 * mt * t * ctrl.y + t * t * pB.y,
        });
      }

      for (let k = 1; k < alleyPts.length - 1; k++) {
        const ap = alleyPts[k];
        if (!pointInPolyEvenOdd(ap.x, ap.y, pts)) return [blk];
        let minEdgeD = Infinity;
        for (let ei = 0; ei < n; ei++) {
          const d2 = G.distPointToSegSq(ap.x, ap.y, pts[ei].x, pts[ei].y, pts[(ei + 1) % n].x, pts[(ei + 1) % n].y);
          if (d2 < minEdgeD) minEdgeD = d2;
        }
        if (Math.sqrt(minEdgeD) < 10.5) return [blk];
      }

      function buildSubPoly(startSample, endSample, forwardAlley) {
        const subPts = [];
        const subTiers = [];
        const eStart = startSample.edgeIdx;
        const eEnd = endSample.edgeIdx;

        subPts.push({ x: startSample.x, y: startSample.y });
        subTiers.push(blk.edgeTiers[eStart]);

        let idx = (eStart + 1) % n;
        let guard = 0;
        while (idx !== (eEnd + 1) % n && guard < n + 2) {
          subPts.push({ x: pts[idx].x, y: pts[idx].y });
          subTiers.push(blk.edgeTiers[idx]);
          idx = (idx + 1) % n;
          guard++;
        }

        const retAlley = forwardAlley ? alleyPts.slice().reverse() : alleyPts.slice();
        for (let k = 0; k < retAlley.length - 1; k++) {
          subPts.push({ x: retAlley[k].x, y: retAlley[k].y });
          subTiers.push('minor');
        }
        return { pts: subPts, edgeTiers: subTiers };
      }

      const sub1 = buildSubPoly(pA, pB, true);
      const sub2 = buildSubPoly(pB, pA, false);

      const a1 = Math.abs(G.signedArea(sub1.pts));
      const a2 = Math.abs(G.signedArea(sub2.pts));
      if (a1 < densityCfg.minChildArea || a2 < densityCfg.minChildArea) return [blk];
      const d1 = G.polyMinWidthAndAspect(sub1.pts);
      const d2 = G.polyMinWidthAndAspect(sub2.pts);
      if (d1.minDim < densityCfg.minChildDim || d2.minDim < densityCfg.minChildDim) return [blk];

      if (G.signedArea(sub1.pts) < 0) { sub1.pts.reverse(); sub1.edgeTiers.reverse(); }
      if (G.signedArea(sub2.pts) < 0) { sub2.pts.reverse(); sub2.edgeTiers.reverse(); }

      const z1 = sub1.edgeTiers.includes('open_fringe') ? 'fringe' : 'inner';
      const z2 = sub2.edgeTiers.includes('open_fringe') ? 'fringe' : 'inner';

      for (let k = 0; k < alleyPts.length - 1; k++) {
        minorAlleySegments.push({
          ax: alleyPts[k].x, ay: alleyPts[k].y,
          bx: alleyPts[k + 1].x, by: alleyPts[k + 1].y,
          tier: 'minor',
          halfW: 0.92,
          isCountry: false,
          birthT: 0.38 + depth * 0.08 + rng() * 0.10,
        });
      }

      const b1 = { id: `${blk.id}_a`, macroWardId: blk.macroWardId, role: blk.role, zone: z1, pts: sub1.pts, edgeTiers: sub1.edgeTiers };
      const b2 = { id: `${blk.id}_b`, macroWardId: blk.macroWardId, role: blk.role, zone: z2, pts: sub2.pts, edgeTiers: sub2.edgeTiers };
      return [...splitSubBlock(b1, depth + 1), ...splitSubBlock(b2, depth + 1)];
    }

    for (const ward of rawWards) {
      const subs = splitSubBlock(ward, 0);
      for (const s of subs) finalSubBlocks.push(s);
    }

    return { blocks: finalSubBlocks, minorAlleySegments };
  }

  // --------------------------------------------------------------------------
  // Step 4: Curved Polyline Inward Offset (+0.28m clearance buffer over halfW)
  // --------------------------------------------------------------------------
  function offsetCurvedBlockInward(pts, edgeTiers) {
    const n = pts.length;
    if (n < 3) return null;

    const halfWMap = { major: 4.20, arterial: 2.20, minor: 1.20, open_fringe: 0.2 };
    const out = [];

    for (let i = 0; i < n; i++) {
      const prev = pts[(i + n - 1) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];

      const e1x = curr.x - prev.x, e1y = curr.y - prev.y;
      const e2x = next.x - curr.x, e2y = next.y - curr.y;
      const l1 = Math.hypot(e1x, e1y), l2 = Math.hypot(e2x, e2y);
      if (l1 < 1e-4 || l2 < 1e-4) continue;

      const n1x = -e1y / l1, n1y = e1x / l1;
      const n2x = -e2y / l2, n2y = e2x / l2;

      const d1 = halfWMap[edgeTiers[(i + n - 1) % n]] ?? 1.98;
      const d2 = halfWMap[edgeTiers[i]] ?? 1.98;

      const det = n1x * n2y - n1y * n2x;
      let ox, oy;
      if (Math.abs(det) < 0.08) {
        const avgD = (d1 + d2) * 0.5;
        const mx = n1x + n2x, my = n1y + n2y;
        const ml = Math.hypot(mx, my) || 1;
        ox = curr.x + (mx / ml) * avgD;
        oy = curr.y + (my / ml) * avgD;
      } else {
        const dx = (d1 * n2y - d2 * n1y) / det;
        const dy = (n1x * d2 - n2x * d1) / det;
        const miterLen = Math.hypot(dx, dy);
        const maxMiter = Math.max(0.8, Math.max(d1, d2) * 2.1);
        if (miterLen > maxMiter) {
          ox = curr.x + (dx / miterLen) * maxMiter;
          oy = curr.y + (dy / miterLen) * maxMiter;
        } else {
          ox = curr.x + dx;
          oy = curr.y + dy;
        }
      }
      out.push({ x: ox, y: oy, tier: edgeTiers[i] });
    }

    if (out.length < 3) return null;
    if (G.signedArea(out) < 160) return null;

    const cleaned = [];
    for (let i = 0; i < out.length; i++) {
      const p = out[i];
      const prev = cleaned[cleaned.length - 1];
      if (!prev || dist(prev, p) > 1.2) cleaned.push(p);
    }
    if (cleaned.length > 2 && dist(cleaned[0], cleaned[cleaned.length - 1]) < 1.2) {
      cleaned.pop();
    }
    return cleaned.length >= 3 ? cleaned : null;
  }

  // --------------------------------------------------------------------------
  // Step 5: Cursor-March Co-Wall Arch-Stone Packing (ZERO Missing Teeth!)
  // + Clean Outer-Tip Truncation on Fringe ("内部完整闭合、外部整段预留")
  // --------------------------------------------------------------------------
  function populateSubBlock(blk, innerRing, roadGrid, bldgGrid, rng, townCenter, maxTownR, isMetro) {
    if (!innerRing || innerRing.length < 3 || blk.role === 'plaza' || blk.role === 'park') {
      return { placed: [], coveredArcLen: 0, usableArcLen: 0, innerCov: 0, innerUsable: 0, fringeCov: 0, fringeUsable: 0 };
    }
    const n = innerRing.length;

    const cornerIndices = [];
    for (let i = 0; i < n; i++) {
      const prev = innerRing[(i + n - 1) % n];
      const curr = innerRing[i];
      const next = innerRing[(i + 1) % n];
      const tierBreak = (prev.tier === 'open_fringe') !== (curr.tier === 'open_fringe');

      const ux = curr.x - prev.x, uy = curr.y - prev.y;
      const vx = next.x - curr.x, vy = next.y - curr.y;
      const ul = Math.hypot(ux, uy), vl = Math.hypot(vx, vy);
      let turnDeg = 0;
      if (ul > 1e-4 && vl > 1e-4) {
        const cosA = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (ul * vl)));
        turnDeg = Math.acos(cosA) * (180 / Math.PI);
      }
      if (turnDeg > 34 || tierBreak) cornerIndices.push(i);
    }
    if (cornerIndices.length === 0) cornerIndices.push(0);

    const arcs = [];
    for (let c = 0; c < cornerIndices.length; c++) {
      const startIdx = cornerIndices[c];
      const endIdx = cornerIndices[(c + 1) % cornerIndices.length];
      const arcPts = [];
      let idx = startIdx;
      let guard = 0;
      while (guard <= n) {
        arcPts.push(innerRing[idx]);
        if (idx === endIdx && guard > 0) break;
        idx = (idx + 1) % n;
        guard++;
      }
      if (arcPts.length >= 2) {
        const tier = arcPts[0].tier || 'arterial';
        if (tier === 'open_fringe') continue;

        const cum = [0];
        for (let i = 0; i < arcPts.length - 1; i++) {
          cum.push(cum[i] + dist(arcPts[i], arcPts[i + 1]));
        }
        const totalL = cum[cum.length - 1];
        if (totalL >= 6.0) {
          arcs.push({ pts: arcPts, cum, totalL, tier });
        }
      }
    }

    const tierRank = { major: 0, arterial: 1, minor: 2 };
    arcs.sort((a, b) => (tierRank[a.tier] - tierRank[b.tier]) || (b.totalL - a.totalL));

    const blockBuildings = [];
    const baseShade = 0.24 + rng() * 0.24;

    // v7.1 Candlebark Typology: ~68% Solid Back-to-Back (dense core & narrow blocks), ~32% Selective Courtyard
    const blkCent = G.polyCentroid(innerRing);
    const blkNormR = Math.hypot(blkCent.x - townCenter.x, blkCent.y - townCenter.y) / Math.max(1, maxTownR);
    const blkDims = G.polyMinWidthAndAspect(innerRing);
    let idHash = 0;
    const idStr = String(blk.id || '');
    for (let hi = 0; hi < idStr.length; hi++) idHash = ((idHash * 31) + idStr.charCodeAt(hi)) | 0;
    const hUnit = (Math.abs(idHash) % 1000) / 1000;
    const solidProb = blkDims.minDim < 36 ? 0.92 : (blkNormR < 0.44 ? 0.80 : (blk.zone === 'fringe' ? 0.52 : 0.66));
    const isSolidBlock = hUnit < solidProb;

    let innerCov = 0, innerUsable = 0;
    let fringeCov = 0, fringeUsable = 0;

    function sampleArc(arc, s) {
      const clamped = Math.max(0, Math.min(arc.totalL, s));
      let seg = 0;
      for (let i = 0; i < arc.cum.length - 1; i++) {
        if (clamped >= arc.cum[i] && clamped <= arc.cum[i + 1]) {
          seg = i;
          break;
        }
      }
      const segL = Math.max(1e-6, arc.cum[seg + 1] - arc.cum[seg]);
      const t = (clamped - arc.cum[seg]) / segL;
      const a = arc.pts[seg], b = arc.pts[seg + 1];
      const px = a.x + (b.x - a.x) * t;
      const py = a.y + (b.y - a.y) * t;

      const nCurX = -(b.y - a.y) / segL;
      const nCurY = (b.x - a.x) / segL;
      let nx = nCurX, ny = nCurY;

      if (t < 0.25 && seg > 0) {
        const p0 = arc.pts[seg - 1];
        const pl = Math.max(1e-6, dist(p0, a));
        const nPrevX = -(a.y - p0.y) / pl, nPrevY = (a.x - p0.x) / pl;
        const w = 0.5 * (1 - t / 0.25);
        nx = nCurX * (1 - w) + nPrevX * w;
        ny = nCurY * (1 - w) + nPrevY * w;
      } else if (t > 0.75 && seg + 2 < arc.pts.length) {
        const p2 = arc.pts[seg + 2];
        const nl = Math.max(1e-6, dist(b, p2));
        const nNxtX = -(p2.y - b.y) / nl, nNxtY = (p2.x - b.x) / nl;
        const w = 0.5 * ((t - 0.75) / 0.25);
        nx = nCurX * (1 - w) + nNxtX * w;
        ny = nCurY * (1 - w) + nNxtY * w;
      }
      const nl = Math.hypot(nx, ny) || 1;
      return { x: px, y: py, nx: nx / nl, ny: ny / nl, tier: a.tier || arc.tier };
    }

    // Check if a point on an arc is already covered by a previously placed corner house in this block
    function isPointOccupiedByCornerHouse(px, py) {
      for (const b of blockBuildings) {
        if (px < b.bbox.minX - 0.6 || px > b.bbox.maxX + 0.6 ||
            py < b.bbox.minY - 0.6 || py > b.bbox.maxY + 0.6) continue;
        if (G.pointInConvexPoly(px, py, b.poly)) return true;
        // Also check within 0.8m of corner house edges
        for (let i = 0; i < 4; i++) {
          const p0 = b.poly[i], p1 = b.poly[(i + 1) % 4];
          if (G.distPointToSegSq(px, py, p0.x, p0.y, p1.x, p1.y) < 0.64) return true;
        }
      }
      return false;
    }

    function validateQuad(quad) {
      if (!isQuadStrictlyConvexCCW(quad)) return false;
      const area = Math.abs(G.signedArea(quad));
      if (area < 34 || area > 780) return false;

      let minE = Infinity, maxE = 0;
      for (let i = 0; i < 4; i++) {
        const l = dist(quad[i], quad[(i + 1) % 4]);
        if (l < minE) minE = l;
        if (l > maxE) maxE = l;
      }
      if (minE < 3.5 || maxE / minE > 2.85) return false;

      const { minDeg, maxDeg } = quadMinMaxAnglesDeg(quad);
      if (minDeg < 50 || maxDeg > 132) return false;

      const qCent = G.polyCentroid(quad);
      if (!pointInPolyEvenOdd(qCent.x, qCent.y, innerRing)) return false;

      const qBox = G.polyBBox(quad);
      const nearRoads = roadGrid.query(qBox.minX - 6, qBox.minY - 6, qBox.maxX + 6, qBox.maxY + 6);
      for (let i = 0; i < nearRoads.length; i++) {
        const r = nearRoads[i];
        if (qBox.maxX + r.halfW < Math.min(r.ax, r.bx) || qBox.minX - r.halfW > Math.max(r.ax, r.bx)) continue;
        if (qBox.maxY + r.halfW < Math.min(r.ay, r.by) || qBox.minY - r.halfW > Math.max(r.ay, r.by)) continue;
        if (G.distPolyToSeg(quad, r.ax, r.ay, r.bx, r.by) < r.halfW + 0.02) return false;
      }

      for (const other of blockBuildings) {
        if (qBox.maxX < other.bbox.minX || qBox.minX > other.bbox.maxX ||
            qBox.maxY < other.bbox.minY || qBox.minY > other.bbox.maxY) continue;
        if (G.convexPolysOverlap(quad, other.poly, 0.01)) return false;
      }
      const nearBldgs = bldgGrid.query(qBox.minX - 1, qBox.minY - 1, qBox.maxX + 1, qBox.maxY + 1);
      for (let i = 0; i < nearBldgs.length; i++) {
        const other = nearBldgs[i];
        if (qBox.maxX < other.bbox.minX || qBox.minX > other.bbox.maxX ||
            qBox.maxY < other.bbox.minY || qBox.minY > other.bbox.maxY) continue;
        if (G.convexPolysOverlap(quad, other.poly, 0.01)) return false;
      }
      return true;
    }

    for (const arc of arcs) {
      // Determine free usable span [freeStart, freeEnd] on this arc (excluding corners already filled by adjacent arcs)
      let freeStart = 0;
      while (freeStart < arc.totalL - 4.5) {
        const pt = sampleArc(arc, freeStart + 0.5);
        if (!isPointOccupiedByCornerHouse(pt.x + pt.nx * 1.5, pt.y + pt.ny * 1.5)) break;
        freeStart += 1.0;
      }
      let freeEnd = arc.totalL;
      while (freeEnd > freeStart + 4.5) {
        const pt = sampleArc(arc, freeEnd - 0.5);
        if (!isPointOccupiedByCornerHouse(pt.x + pt.nx * 1.5, pt.y + pt.ny * 1.5)) break;
        freeEnd -= 1.0;
      }
      const usableLen = Math.max(0, freeEnd - freeStart);
      if (usableLen < 5.0) continue;

      // Determine whether this arc belongs to the completed inner core OR the outer unfinished fringe
      const pStart = sampleArc(arc, freeStart);
      const pEnd = sampleArc(arc, freeEnd);
      const pMid = sampleArc(arc, (freeStart + freeEnd) * 0.5);
      const rStart = Math.hypot(pStart.x - townCenter.x, pStart.y - townCenter.y);
      const rEnd = Math.hypot(pEnd.x - townCenter.x, pEnd.y - townCenter.y);
      const rMid = Math.hypot(pMid.x - townCenter.x, pMid.y - townCenter.y);
      const normRMid = rMid / Math.max(1, maxTownR);

      // KEY v5.3: Only outer-ring arcs extending past 66% radius on fringe blocks get clean outer-end truncation!
      // NEVER randomly punch holes inside the inner core!
      const isOuterTruncatedArc = blk.zone === 'fringe' && (Math.max(rStart, rEnd) / Math.max(1, maxTownR) > 0.72);

      let activeStart = freeStart;
      let activeEnd = freeEnd;
      if (isOuterTruncatedArc) {
        // Keep the inner 50%~72% 100% solid co-wall, cleanly reserve the outer 28%~50%!
        const keepFrac = 0.53 + rng() * 0.20;
        if (rEnd >= rStart) {
          activeEnd = freeStart + usableLen * keepFrac;
        } else {
          activeStart = freeEnd - usableLen * keepFrac;
        }
      }

      const targetLotW = arc.tier === 'major' ? 11.2 : arc.tier === 'minor' ? 9.4 : 10.4;
      const seam = 0.06;

      // Dynamic cursor-march along [activeStart, activeEnd] — ZERO missing teeth!
      let cursor = activeStart;
      let arcCovered = 0;

      while (cursor < activeEnd - 4.6) {
        const rem = activeEnd - cursor;
        const rRoll = rng();
        const wFactor = rRoll < 0.24 ? (1.26 + rng() * 0.28)
          : rRoll < 0.74 ? (0.90 + rng() * 0.24)
          : (0.72 + rng() * 0.16);
        let desiredW = targetLotW * wFactor;

        // If remaining space is small enough to absorb cleanly into the last lot, stretch/fit to activeEnd!
        if (rem < desiredW + 5.2) {
          desiredW = rem;
        }

        const solidDepthMult = isSolidBlock ? 1.28 : 0.96;
        const baseDepth = (arc.tier === 'major' ? 14.8 : arc.tier === 'minor' ? 11.4 : 13.4) * solidDepthMult * (0.84 + rng() * 0.32);

        // Try width/depth combinations cleanly before advancing cursor by small step
        let placedThisStep = false;
        const wTries = desiredW === rem
          ? [rem, Math.max(5.0, rem * 0.80), Math.max(5.0, rem * 0.62)]
          : [desiredW, Math.max(5.2, desiredW * 0.78), Math.max(5.0, desiredW * 0.60)];
        const dScales = isSolidBlock ? [1.0, 0.84, 0.70, 0.56, 0.44, 0.34] : [1.0, 0.85, 0.72, 0.58, 0.46];

        for (const wTry of wTries) {
          if (cursor + wTry > activeEnd + 0.05) continue;
          const sa = cursor + seam;
          const sb = cursor + wTry - seam;
          if (sb - sa < 4.5) continue;

          const f0 = sampleArc(arc, sa);
          const f1 = sampleArc(arc, sb);

          const ray0 = raycastPoly(f0.x + f0.nx * 0.2, f0.y + f0.ny * 0.2, f0.nx, f0.ny, innerRing, 0.5);
          const ray1 = raycastPoly(f1.x + f1.nx * 0.2, f1.y + f1.ny * 0.2, f1.nx, f1.ny, innerRing, 0.5);
          const depthCapFrac = isSolidBlock ? 0.505 : ((isMetro && normRMid > 0.46) ? 0.42 : 0.45);
          const maxD0 = Number.isFinite(ray0) ? Math.min(ray0 * depthCapFrac, ray0 - 1.0) : baseDepth;
          const maxD1 = Number.isFinite(ray1) ? Math.min(ray1 * depthCapFrac, ray1 - 1.0) : baseDepth;

          for (const ds of dScales) {
            const d = Math.min(baseDepth * ds, maxD0, maxD1);
            if (d < 4.0) continue;
            const b0 = { x: f0.x + f0.nx * d, y: f0.y + f0.ny * d };
            const b1 = { x: f1.x + f1.nx * d, y: f1.y + f1.ny * d };
            const quad = [
              { x: f0.x, y: f0.y },
              { x: f1.x, y: f1.y },
              b1,
              b0,
            ];

            if (validateQuad(quad)) {
              const cent = G.polyCentroid(quad);
              const distFromCenter = Math.hypot(cent.x - townCenter.x, cent.y - townCenter.y);
              const tierBias = (f0.tier || arc.tier) === 'major' ? -0.14 : (f0.tier || arc.tier) === 'minor' ? 0.11 : 0.0;
              const angC = Math.atan2(cent.y - townCenter.y, cent.x - townCenter.x);
              const organicWave = Math.sin(angC * 3.0 + 0.8) * 0.06 + Math.cos(angC * 2.0 - 0.5) * 0.04;
              const fringeDelay = isOuterTruncatedArc ? 0.10 : 0.0;
              const birthT = Math.max(0.10, Math.min(0.96, 0.13 + (distFromCenter / Math.max(180, maxTownR * 1.02)) * 0.68 + tierBias + organicWave + fringeDelay + rng() * 0.03));
              blockBuildings.push({
                poly: quad,
                bbox: G.polyBBox(quad),
                frontTier: f0.tier || arc.tier,
                arch: isOuterTruncatedArc ? 'outskirts' : 'core',
                subBlockId: blk.id,
                macroWardId: blk.macroWardId,
                zone: blk.zone,
                shade: Math.max(0.08, Math.min(0.85, baseShade + (rng() - 0.5) * 0.24)),
                birthT,
              });
              arcCovered += wTry;
              cursor += wTry;
              placedThisStep = true;
              break;
            }
          }
          if (placedThisStep) break;
        }

        if (!placedThisStep) {
          // Slide smoothly past tight obstacle by 1.2m instead of skipping an entire 11m lot!
          cursor += 0.75;
        }
      }

      // Track true usable frontage coverage split cleanly by inner vs outer-fringe
      if (isOuterTruncatedArc) {
        fringeCov += arcCovered;
        fringeUsable += usableLen;
      } else {
        innerCov += arcCovered;
        innerUsable += usableLen;
      }
    }

    // v7.1 OBB Interior Infill for wide 'solid' sub-blocks (fills center with chunky back-lot manors/sheds like Candlebark)
    if (isSolidBlock && blk.zone !== 'fringe' && blkDims.minDim >= 24) {
      const ang = blkDims.ang;
      const ux = Math.cos(ang), uy = Math.sin(ang);
      const vx = -uy, vy = ux;
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (let i = 0; i < innerRing.length; i++) {
        const pu = innerRing[i].x * ux + innerRing[i].y * uy;
        const pv = innerRing[i].x * vx + innerRing[i].y * vy;
        if (pu < minU) minU = pu;
        if (pu > maxU) maxU = pu;
        if (pv < minV) minV = pv;
        if (pv > maxV) maxV = pv;
      }

      const tryPlaceOBB = (u0, v0, wu, wv, tierLabel) => {
        const p0 = { x: ux * u0 + vx * v0, y: uy * u0 + vy * v0 };
        const p1 = { x: ux * (u0 + wu) + vx * v0, y: uy * (u0 + wu) + vy * v0 };
        const p2 = { x: ux * (u0 + wu) + vx * (v0 + wv), y: uy * (u0 + wu) + vy * (v0 + wv) };
        const p3 = { x: ux * u0 + vx * (v0 + wv), y: uy * u0 + vy * (v0 + wv) };
        const quad = [p0, p1, p2, p3];
        if (G.signedArea(quad) < 0) quad.reverse();
        if (!validateQuad(quad)) return false;
        const cent = G.polyCentroid(quad);
        const distFromCenter = Math.hypot(cent.x - townCenter.x, cent.y - townCenter.y);
        const angC = Math.atan2(cent.y - townCenter.y, cent.x - townCenter.x);
        const organicWave = Math.sin(angC * 3.0 + 0.8) * 0.06 + Math.cos(angC * 2.0 - 0.5) * 0.04;
        const birthT = Math.max(0.14, Math.min(0.96, 0.19 + (distFromCenter / Math.max(180, maxTownR * 1.02)) * 0.66 + organicWave));
        blockBuildings.push({
          poly: quad,
          bbox: G.polyBBox(quad),
          frontTier: tierLabel,
          arch: 'core',
          subBlockId: blk.id,
          macroWardId: blk.macroWardId,
          zone: blk.zone,
          shade: Math.max(0.08, Math.min(0.85, baseShade + (((Math.abs(Math.round(cent.x + cent.y)) % 10) / 10) - 0.5) * 0.22)),
          birthT,
        });
        return true;
      };

      // Two-pass OBB sweep: Pass 1 chunky interior halls/manors (16.5x13.5m), Pass 2 snug back-lots (11.5x9.5m)
      const passes = [
        { wu: 16.5, wv: 13.5, stepU: 6.2, stepV: 5.6 },
        { wu: 11.5, wv: 9.5, stepU: 5.0, stepV: 4.6 },
      ];
      let addedInfill = 0;
      for (const ps of passes) {
        for (let u = minU + 3.5; u <= maxU - ps.wu - 3.5; u += ps.stepU) {
          for (let v = minV + 3.5; v <= maxV - ps.wv - 3.5; v += ps.stepV) {
            if (addedInfill >= 6) break;
            const cx = ux * (u + ps.wu * 0.5) + vx * (v + ps.wv * 0.5);
            const cy = uy * (u + ps.wu * 0.5) + vy * (v + ps.wv * 0.5);
            if (!pointInPolyEvenOdd(cx, cy, innerRing)) continue;
            if (tryPlaceOBB(u, v, ps.wu, ps.wv, 'minor')) {
              addedInfill++;
            }
          }
          if (addedInfill >= 6) break;
        }
      }
    }

    return { placed: blockBuildings, innerCov, innerUsable, fringeCov, fringeUsable };
  }

  // --------------------------------------------------------------------------
  // Step 6: Gentle Country Highways & Organic Outskirts Ribbon Cottages
  // --------------------------------------------------------------------------
  function buildCountryRoadsAndOutskirts(vertices, gates, majorPaths, townCenter, allRoads, allBuildings, rng, terrainBlocked = null) {
    const countryRoads = [];
    const outskirtsBuildings = [];

    for (let gIdx = 0; gIdx < gates.length; gIdx++) {
      const gateVid = gates[gIdx];
      const gateV = vertices[gateVid];

      let dirX = gateV.x - townCenter.x;
      let dirY = gateV.y - townCenter.y;
      const mPath = majorPaths[gIdx];
      if (mPath && mPath.length >= 2) {
        const innerV = vertices[mPath[1]];
        const tx = gateV.x - innerV.x;
        const ty = gateV.y - innerV.y;
        const tl = Math.hypot(tx, ty);
        const rl = Math.hypot(dirX, dirY) || 1;
        if (tl > 1e-4) {
          dirX = (tx / tl) * 0.65 + (dirX / rl) * 0.35;
          dirY = (ty / tl) * 0.65 + (dirY / rl) * 0.35;
        }
      }
      let ang = Math.atan2(dirY, dirX);
      const driftSign = rng() < 0.5 ? 1 : -1;
      const driftRate = (0.025 + rng() * 0.035) * driftSign;

      let cx = gateV.x, cy = gateV.y;
      const segs = [];
      for (let s = 0; s < 8; s++) {
        ang += driftRate * (0.6 + rng() * 0.7);
        const stepLen = 30 + rng() * 8;
        let nx = cx + Math.cos(ang) * stepLen;
        let ny = cy + Math.sin(ang) * stepLen;
        if (terrainBlocked && (terrainBlocked(nx, ny, 14) || terrainBlocked((cx + nx) * 0.5, (cy + ny) * 0.5, 10))) {
          let steered = false;
          for (const dA of [0.35, -0.35, 0.72, -0.72]) {
            const ta = ang + dA;
            const tx = cx + Math.cos(ta) * stepLen;
            const ty = cy + Math.sin(ta) * stepLen;
            if (!terrainBlocked(tx, ty, 14) && !terrainBlocked((cx + tx) * 0.5, (cy + ty) * 0.5, 10)) {
              ang = ta; nx = tx; ny = ty; steered = true; break;
            }
          }
          if (!steered) break;
        }
        const seg = {
          ax: cx, ay: cy, bx: nx, by: ny,
          tier: 'major',
          halfW: 3.40,
          isCountry: true,
          birthT: 0.50 + s * 0.045,
        };
        countryRoads.push(seg);
        segs.push(seg);
        cx = nx; cy = ny;
      }

      for (let sIdx = 0; sIdx < Math.min(2, segs.length); sIdx++) {
        const seg = segs[sIdx];
        const dx = seg.bx - seg.ax, dy = seg.by - seg.ay;
        const len = Math.hypot(dx, dy);
        const ux = dx / len, uy = dy / len;
        for (const side of [-1, 1]) {
          const nx = -uy * side, ny = ux * side;
          let pos = 3 + rng() * 5;
          while (pos < len - 7) {
            if (rng() < (sIdx === 0 ? 0.48 : 0.22)) {
              const w = 8.5 + rng() * 4.2;
              const d = 8.0 + rng() * 3.8;
              const off = seg.halfW + 0.6 + rng() * 0.8;
              const p0 = { x: seg.ax + ux * pos + nx * off, y: seg.ay + uy * pos + ny * off };
              const p1 = { x: p0.x + ux * w, y: p0.y + uy * w };
              const p2 = { x: p1.x + nx * d, y: p1.y + ny * d };
              const p3 = { x: p0.x + nx * d, y: p0.y + ny * d };
              const quad = side === 1 ? [p0, p1, p2, p3] : [p1, p0, p3, p2];
              if (G.signedArea(quad) < 0) quad.reverse();

              let ok = true;
              const qBox = G.polyBBox(quad);
              for (const r of allRoads) {
                if (G.distPolyToSeg(quad, r.ax, r.ay, r.bx, r.by) < r.halfW + 0.15) { ok = false; break; }
              }
              if (ok && terrainBlocked) {
                const qcx = (quad[0].x + quad[2].x) * 0.5, qcy = (quad[0].y + quad[2].y) * 0.5;
                if (terrainBlocked(qcx, qcy, 8)) ok = false;
              }
              if (ok) {
                for (const r of countryRoads) {
                  if (G.distPolyToSeg(quad, r.ax, r.ay, r.bx, r.by) < r.halfW + 0.15) { ok = false; break; }
                }
              }
              if (ok) {
                for (const other of outskirtsBuildings) {
                  if (G.convexPolysOverlap(quad, other.poly, 0.25)) { ok = false; break; }
                }
              }
              if (ok) {
                outskirtsBuildings.push({
                  poly: quad,
                  bbox: qBox,
                  frontTier: 'major',
                  arch: 'outskirts',
                  zone: 'outskirts',
                  shade: 0.25 + rng() * 0.35,
                  birthT: 0.78 + rng() * 0.18,
                });
              }
              pos += w + 2.5 + rng() * 5.5;
            } else {
              pos += 8 + rng() * 8;
            }
          }
        }
      }
    }

    return { countryRoads, outskirtsBuildings };
  }

  function buildFarmsAndTrees(townCenter, buildings, roads, rng) {
    let maxR = 130;
    for (const b of buildings) {
      const c = G.polyCentroid(b.poly);
      const r = Math.hypot(c.x - townCenter.x, c.y - townCenter.y);
      if (r > maxR) maxR = r;
    }

    const farmStrips = [];
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + (rng() - 0.5) * 0.38;
      const r = maxR + 50 + rng() * 80;
      farmStrips.push({
        cx: townCenter.x + Math.cos(ang) * r,
        cy: townCenter.y + Math.sin(ang) * r,
        w: 52 + rng() * 44,
        h: 34 + rng() * 28,
        angle: ang + (rng() - 0.5) * 0.45,
        lines: 6 + Math.floor(rng() * 5),
      });
    }

    const trees = [];
    for (let i = 0; i < 50; i++) {
      const ang = rng() * Math.PI * 2;
      const r = maxR + 18 + rng() * 95;
      const tx = townCenter.x + Math.cos(ang) * r;
      const ty = townCenter.y + Math.sin(ang) * r;
      let clear = true;
      for (const rd of roads) {
        if (Math.sqrt(G.distPointToSegSq(tx, ty, rd.ax, rd.ay, rd.bx, rd.by)) < rd.halfW + 6) {
          clear = false;
          break;
        }
      }
      if (clear) {
        trees.push({ x: tx, y: ty, r: 3.4 + rng() * 3.0, birthT: 0.72 + rng() * 0.25 });
      }
    }

    return { farmStrips, trees };
  }

  function auditTown(roads, buildings, roadGrid, bldgGrid) {
    let roadOverlapCount = 0;
    let bldgOverlapCount = 0;
    let sliverCount = 0;
    let triCount = 0;

    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      b.__idx = i;
      if (b.poly.length < 4) triCount++;
      const { minDeg } = quadMinMaxAnglesDeg(b.poly);
      const dims = G.polyMinWidthAndAspect(b.poly);
      if (dims.minDim < 3.2 || dims.aspect > 3.2 || minDeg < 45) sliverCount++;

      const nearRoads = roadGrid.query(b.bbox.minX - 6, b.bbox.minY - 6, b.bbox.maxX + 6, b.bbox.maxY + 6);
      for (let ri = 0; ri < nearRoads.length; ri++) {
        const r = nearRoads[ri];
        if (b.bbox.maxX + r.halfW < Math.min(r.ax, r.bx) || b.bbox.minX - r.halfW > Math.max(r.ax, r.bx)) continue;
        if (b.bbox.maxY + r.halfW < Math.min(r.ay, r.by) || b.bbox.minY - r.halfW > Math.max(r.ay, r.by)) continue;
        if (G.distPolyToSeg(b.poly, r.ax, r.ay, r.bx, r.by) < r.halfW - 0.12) {
          roadOverlapCount++;
          break;
        }
      }

      const nearBldgs = bldgGrid.query(b.bbox.minX - 1, b.bbox.minY - 1, b.bbox.maxX + 1, b.bbox.maxY + 1);
      for (let bi = 0; bi < nearBldgs.length; bi++) {
        const o = nearBldgs[bi];
        if (o.__idx <= i) continue;
        if (b.bbox.maxX < o.bbox.minX || b.bbox.minX > o.bbox.maxX ||
            b.bbox.maxY < o.bbox.minY || b.bbox.minY > o.bbox.maxY) continue;
        if (G.convexPolysOverlap(b.poly, o.poly, -0.02)) {
          bldgOverlapCount++;
        }
      }
    }

    return { roadOverlapCount, bldgOverlapCount, sliverCount, triCount };
  }

  // --------------------------------------------------------------------------
  // Main Entry Point
  // --------------------------------------------------------------------------
  function generateTown(options = {}) {
    const t0 = performance.now();
    const seedRaw = options.seed != null ? String(options.seed) : '2026';
    const sizePreset = options.sizePreset || 'compact';
    const enableMinorRoads = options.enableMinorRoads !== false;
    const minorDensity = options.minorDensity || 'normal';

    const rng = G.createRng(seedRaw);
    const townName = generateTownName(seedRaw, rng);

    const terrainBlocked = typeof options.terrainBlocked === 'function' ? options.terrainBlocked : null;
    const { vertices, patches } = buildOrganicMacroWards(rng, sizePreset, terrainBlocked);
    const isMetro = sizePreset === 'metropolis';
    const { edgeMap, gates, majorPaths, townCenter, plazaPatch, topoStats } = buildCurvedStreetGraph(vertices, patches, rng, sizePreset, terrainBlocked);

    let maxTownR = 120;
    for (const v of vertices) {
      const r = Math.hypot(v.x - townCenter.x, v.y - townCenter.y);
      if (r > maxTownR) maxTownR = r;
    }

    // Metropolis Density Rhythm ("疏密性"): Carve 5 well-spaced mid-ring wooded park wards (Villa Borghese style)
    let parkCount = 0;
    if (isMetro) {
      const plazaVSet = new Set(plazaPatch ? plazaPatch.vIds : []);
      const parkCands = [];
      for (const p of patches) {
        if (p.role !== 'core' || p.zone !== 'inner') continue;
        let touchesPlaza = false;
        for (const vid of p.vIds) { if (plazaVSet.has(vid)) { touchesPlaza = true; break; } }
        if (touchesPlaza) continue;
        const pts = p.vIds.map(id => vertices[id]);
        const c = G.polyCentroid(pts);
        const r = Math.hypot(c.x - townCenter.x, c.y - townCenter.y);
        const area = Math.abs(G.signedArea(pts));
        if (r >= maxTownR * 0.28 && r <= maxTownR * 0.78 && area >= 2200) {
          parkCands.push({ p, c, r, area, ang: Math.atan2(c.y - townCenter.y, c.x - townCenter.x) });
        }
      }
      // Prefer generous mid-ring wards well distributed across quadrants
      parkCands.sort((a, b) => b.area - a.area);
      const chosenParks = [];
      for (const cand of parkCands) {
        if (chosenParks.length >= 5) break;
        let tooClose = false;
        for (const cp of chosenParks) {
          const d = Math.hypot(cand.c.x - cp.c.x, cand.c.y - cp.c.y);
          const da = Math.abs(Math.atan2(Math.sin(cand.ang - cp.ang), Math.cos(cand.ang - cp.ang)));
          if (d < 250 || da < 0.88) { tooClose = true; break; }
        }
        if (!tooClose) {
          cand.p.role = 'park';
          chosenParks.push(cand);
        }
      }
      parkCount = chosenParks.length;
    }

    const { blocks, minorAlleySegments } = subdivideMacroWardsIntoSubBlocks(
      vertices, patches, edgeMap, enableMinorRoads, minorDensity, rng
    );

    const roads = [];
    let outerRingRoadCount = 0;
    // Compute radial span for true outward small -> medium -> large progressive growth
    let roadMaxR = 160;
    for (const v of vertices) {
      const rr = Math.hypot(v.x - townCenter.x, v.y - townCenter.y);
      if (rr > roadMaxR) roadMaxR = rr;
    }

    for (const e of edgeMap.values()) {
      if (e.tier === 'open_fringe') continue;
      if (e.isBoundary) outerRingRoadCount++;
      const pts = e.splinePts;
      const halfW = e.tier === 'major' ? 3.80 : 1.90;
      for (let i = 0; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) * 0.5;
        const my = (pts[i].y + pts[i + 1].y) * 0.5;
        const rRatio = Math.min(1.0, Math.hypot(mx - townCenter.x, my - townCenter.y) / roadMaxR);
        const segBirth = e.tier === 'major'
          ? (0.04 + rRatio * 0.44)
          : (0.09 + rRatio * 0.54);
        roads.push({
          ax: pts[i].x, ay: pts[i].y,
          bx: pts[i + 1].x, by: pts[i + 1].y,
          tier: e.tier,
          halfW,
          isCountry: false,
          birthT: Math.min(0.76, segBirth + rng() * 0.02),
        });
      }
    }
    for (const m of minorAlleySegments) {
      const mx = (m.ax + m.bx) * 0.5;
      const my = (m.ay + m.by) * 0.5;
      const rRatio = Math.min(1.0, Math.hypot(mx - townCenter.x, my - townCenter.y) / roadMaxR);
      m.birthT = Math.min(0.84, 0.14 + rRatio * 0.60 + (m.depth || 0) * 0.04 + ((Math.abs(Math.round(mx + my)) % 10) * 0.002));
      roads.push(m);
    }

    // Add country highways BEFORE building placement so zero road overlap is guaranteed
    const { countryRoads, outskirtsBuildings } = buildCountryRoadsAndOutskirts(
      vertices, gates, majorPaths, townCenter, roads, [], rng
    , terrainBlocked);
    for (const cr of countryRoads) roads.push(cr);

    const roadGrid = createSpatialGrid(40);
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      roadGrid.insert(
        r,
        Math.min(r.ax, r.bx) - r.halfW,
        Math.min(r.ay, r.by) - r.halfW,
        Math.max(r.ax, r.bx) + r.halfW,
        Math.max(r.ay, r.by) + r.halfW
      );
    }

    const buildings = [];
    const bldgGrid = createSpatialGrid(40);
    const renderBlocks = [];
    const parkTrees = [];
    let plazaBlock = null;

    let innerCovSum = 0, innerUsableSum = 0;
    let fringeCovSum = 0, fringeUsableSum = 0;
    const wardSubBlockCounts = new Map();
    const subBlockHouseCounts = [];

    for (const blk of blocks) {
      const innerRing = offsetCurvedBlockInward(blk.pts, blk.edgeTiers);
      const cent = G.polyCentroid(blk.pts);
      const rDist = Math.hypot(cent.x - townCenter.x, cent.y - townCenter.y);
      const renderBlk = {
        id: blk.id,
        macroWardId: blk.macroWardId,
        role: blk.role === 'plaza' ? 'plaza' : blk.role === 'park' ? 'park' : (blk.zone === 'fringe' ? 'outskirts' : 'core'),
        zone: blk.zone,
        poly: blk.pts,
        insetPoly: innerRing || blk.pts,
        birthT: blk.role === 'plaza' ? 0.05 : Math.min(0.85, 0.16 + (rDist / maxTownR) * 0.58),
      };
      renderBlocks.push(renderBlk);

      if (blk.role === 'plaza') {
        plazaBlock = renderBlk;
      } else if (blk.role === 'park') {
        // Populate lush organic park tree grove inside insetPoly
        const pPoly = innerRing || blk.pts;
        const pBox = G.polyBBox(pPoly);
        const localTrees = [];
        for (let tTry = 0; tTry < 280 && localTrees.length < 72; tTry++) {
          const tx = pBox.minX + rng() * (pBox.maxX - pBox.minX);
          const ty = pBox.minY + rng() * (pBox.maxY - pBox.minY);
          if (!pointInPolyEvenOdd(tx, ty, pPoly)) continue;
          let ok = true;
          for (let k = 0; k < localTrees.length; k++) {
            if (Math.hypot(tx - localTrees[k].x, ty - localTrees[k].y) < 6.0) { ok = false; break; }
          }
          if (!ok) continue;
          const nearR = roadGrid.query(tx - 6, ty - 6, tx + 6, ty + 6);
          for (let ri = 0; ri < nearR.length; ri++) {
            const rd = nearR[ri];
            if (Math.sqrt(G.distPointToSegSq(tx, ty, rd.ax, rd.ay, rd.bx, rd.by)) < rd.halfW + 3.0) { ok = false; break; }
          }
          if (ok) {
            const tr = {
              x: tx, y: ty,
              r: 3.4 + rng() * 3.8,
              shade: rng(),
              isPark: true,
              birthT: Math.min(0.95, renderBlk.birthT + 0.04 + rng() * 0.10),
            };
            localTrees.push(tr);
            parkTrees.push(tr);
          }
        }
      } else {
        wardSubBlockCounts.set(blk.macroWardId, (wardSubBlockCounts.get(blk.macroWardId) || 0) + 1);
        if (innerRing) {
          const res = populateSubBlock(blk, innerRing, roadGrid, bldgGrid, rng, townCenter, maxTownR, isMetro);
          for (const q of res.placed) {
            buildings.push(q);
            bldgGrid.insert(q, q.bbox.minX, q.bbox.minY, q.bbox.maxX, q.bbox.maxY);
          }
          if (res.placed.length > 0) subBlockHouseCounts.push(res.placed.length);
          innerCovSum += res.innerCov;
          innerUsableSum += res.innerUsable;
          fringeCovSum += res.fringeCov;
          fringeUsableSum += res.fringeUsable;
        }
      }
    }

    for (const ob of outskirtsBuildings) {
      let ok = true;
      const nearB = bldgGrid.query(ob.bbox.minX - 1, ob.bbox.minY - 1, ob.bbox.maxX + 1, ob.bbox.maxY + 1);
      for (let i = 0; i < nearB.length; i++) {
        const b = nearB[i];
        if (ob.bbox.maxX < b.bbox.minX || ob.bbox.minX > b.bbox.maxX ||
            ob.bbox.maxY < b.bbox.minY || ob.bbox.minY > b.bbox.maxY) continue;
        if (G.convexPolysOverlap(ob.poly, b.poly, 0.15)) { ok = false; break; }
      }
      if (ok) {
        buildings.push(ob);
        bldgGrid.insert(ob, ob.bbox.minX, ob.bbox.minY, ob.bbox.maxX, ob.bbox.maxY);
      }
    }

    const { farmStrips, trees } = buildFarmsAndTrees(townCenter, buildings, roads, rng);
    for (const pt of parkTrees) trees.push(pt);

    // v7.1 Civic Landmark Accents (5~8 prominent core buildings near plaza/highways, Candlebark style)
    const landmarkCount = isMetro ? 8 : 5;
    const lmCands = [];
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b.zone !== 'inner' || b.frontTier === 'minor') continue;
      const c = G.polyCentroid(b.poly);
      const r = Math.hypot(c.x - townCenter.x, c.y - townCenter.y);
      if (r > maxTownR * 0.56) continue;
      const area = Math.abs(G.signedArea(b.poly));
      if (area >= 165) lmCands.push({ b, c, r, area });
    }
    lmCands.sort((a, b) => (b.area - a.area) || (a.r - b.r));
    const chosenLM = [];
    for (const cand of lmCands) {
      if (chosenLM.length >= landmarkCount) break;
      let tooClose = false;
      for (const prev of chosenLM) {
        if (Math.hypot(cand.c.x - prev.c.x, cand.c.y - prev.c.y) < 55) { tooClose = true; break; }
      }
      if (!tooClose) {
        cand.b.isLandmark = true;
        chosenLM.push(cand);
      }
    }

    const audit = auditTown(roads, buildings, roadGrid, bldgGrid);
    const majorRoadCount = roads.filter(r => r.tier === 'major').length;
    const arterialRoadCount = roads.filter(r => r.tier === 'arterial').length;
    const minorRoadCount = roads.filter(r => r.tier === 'minor').length;
    const genMs = Math.max(1, Math.round(performance.now() - t0));

    const wardCountsArr = Array.from(wardSubBlockCounts.values());
    const nestedMacroWards = wardCountsArr.filter(c => c >= 2).length;
    const maxSubBlocksInWard = wardCountsArr.length ? Math.max(...wardCountsArr) : 0;
    subBlockHouseCounts.sort((a, b) => a - b);
    const medianHousesPerSubBlock = subBlockHouseCounts.length
      ? subBlockHouseCounts[Math.floor(subBlockHouseCounts.length * 0.5)]
      : 0;
    const tinyShardRatio = subBlockHouseCounts.length
      ? +(subBlockHouseCounts.filter(c => c < 5).length / subBlockHouseCounts.length).toFixed(3)
      : 0;
    const innerCoverage = innerUsableSum > 0 ? +(innerCovSum / innerUsableSum).toFixed(3) : 1;
    const fringeCoverage = fringeUsableSum > 0 ? +(fringeCovSum / fringeUsableSum).toFixed(3) : 0;
    const { solidity, armBayRatio } = computeSilhouetteMetrics(renderBlocks, buildings, townCenter);

    return {
      seedRaw,
      townName,
      sizePreset,
      enableMinorRoads,
      minorDensity,
      roads,
      blocks: renderBlocks,
      plazaBlock,
      buildings,
      farmStrips: terrainBlocked ? farmStrips.filter(f => {
        const p = f.poly;
        if (!p || !p.length) return false;
        let sx = 0, sy = 0;
        for (const pt of p) { sx += pt.x; sy += pt.y; }
        return !terrainBlocked(sx / p.length, sy / p.length, 10);
      }) : farmStrips,
      trees,
      metrics: {
        genMs,
        buildingCount: buildings.length,
        blockCount: renderBlocks.length,
        macroWardCount: wardCountsArr.length,
        nestedMacroWards,
        maxSubBlocksInWard,
        medianHousesPerSubBlock,
        tinyShardRatio,
        outerRingRoadCount,
        innerCoverage,
        fringeCoverage,
        solidity,
        armBayRatio,
        plazaExposedEdges: topoStats.plazaExposedEdges,
        unroutedGates: topoStats.unroutedGates,
        disconnectedArterials: topoStats.disconnectedArterials,
        plazaRadialArterials: topoStats.plazaRadialArterials,
        plazaRadialMajors: topoStats.plazaRadialMajors,
        connectedGates: topoStats.connectedGates,
        parkCount,
        disconnectedMinors: (() => {
          const minors = [];
          const trunkGrid = createSpatialGrid(28);
          const minorGrid = createSpatialGrid(28);
          for (const r of roads) {
            const x0 = Math.min(r.ax, r.bx), x1 = Math.max(r.ax, r.bx);
            const y0 = Math.min(r.ay, r.by), y1 = Math.max(r.ay, r.by);
            if (r.tier === 'minor') {
              const idx = minors.length;
              const rec = { idx, ax: r.ax, ay: r.ay, bx: r.bx, by: r.by };
              minors.push(rec);
              minorGrid.insert(rec, x0 - 3, y0 - 3, x1 + 3, y1 + 3);
            } else if (r.tier === 'major' || r.tier === 'arterial') {
              trunkGrid.insert(r, x0 - 3, y0 - 3, x1 + 3, y1 + 3);
            }
          }
          if (minors.length === 0) return 0;
          const reached = new Array(minors.length).fill(false);
          const q = [];
          const epsSq = 2.6 * 2.6;
          function segTouches(a, b) {
            return (
              G.distPointToSegSq(a.ax, a.ay, b.ax, b.ay, b.bx, b.by) <= epsSq ||
              G.distPointToSegSq(a.bx, a.by, b.ax, b.ay, b.bx, b.by) <= epsSq ||
              G.distPointToSegSq(b.ax, b.ay, a.ax, a.ay, a.bx, a.by) <= epsSq ||
              G.distPointToSegSq(b.bx, b.by, a.ax, a.ay, a.bx, a.by) <= epsSq
            );
          }
          for (let i = 0; i < minors.length; i++) {
            const m = minors[i];
            const nearT = trunkGrid.query(Math.min(m.ax, m.bx) - 3, Math.min(m.ay, m.by) - 3, Math.max(m.ax, m.bx) + 3, Math.max(m.ay, m.by) + 3);
            for (let j = 0; j < nearT.length; j++) {
              if (segTouches(m, nearT[j])) {
                reached[i] = true;
                q.push(i);
                break;
              }
            }
          }
          while (q.length > 0) {
            const ci = q.shift();
            const cm = minors[ci];
            const nearM = minorGrid.query(Math.min(cm.ax, cm.bx) - 3, Math.min(cm.ay, cm.by) - 3, Math.max(cm.ax, cm.bx) + 3, Math.max(cm.ay, cm.by) + 3);
            for (let j = 0; j < nearM.length; j++) {
              const nm = nearM[j];
              if (!reached[nm.idx] && segTouches(cm, nm)) {
                reached[nm.idx] = true;
                q.push(nm.idx);
              }
            }
          }
          let disc = 0;
          for (let i = 0; i < reached.length; i++) if (!reached[i]) disc++;
          return disc;
        })(),
        majorRoadCount,
        arterialRoadCount,
        minorRoadCount,
        roadOverlapCount: audit.roadOverlapCount,
        bldgOverlapCount: audit.bldgOverlapCount,
        sliverCount: audit.sliverCount,
        triCount: audit.triCount,
      },
    };
  }

  global.TownGenerator = { generateTown };
})(window);
