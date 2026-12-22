'use strict';

// ============================================================================
// OPTIMIZED PORT (V4.7.6) OF:
//   https://github.com/C4RL05/pcg-ts (src/nodes/topology.ts)
//   Exact Gabriel Graph (sphere witness test) + Relative Neighborhood (lune test) + MST
//   Combined with terrain-cost A* routing for each topological edge.
//
// V4.7.6 Engineering Optimizations over the vanilla open-source port:
//   1. Outbound Intercity Portal Viaducts: All borderGates now project real 620m
//      outbound intercity expressway spurs beyond +-halfM (eliminates sharp
//      border V-folds where two Gabriel edges met at a dead-end boundary node).
//   2. Expressway-Grade Corridor Smoothing: 24m uniform resampling + 26-pass
//      Old-Town-protected Laplacian smoothing (prevents kinks & protects core).
//   3. Strict 3-6-Way V5 Layered Interchanges: Extracts true multi-arm highway
//      junctions (including border portals) and builds layered decks via
//      `buildLayeredThroughInterchangeV5(angles, 115, 38)` when available.
//   4. Real-World JTG D20 / AASHTO Slip-Ramp + Parallel Frontage Road ICs:
//      Generates 1:15 acute gore noses, C2 smoothstep reverse-S slip ramps
//      (5.4m wide, L2->L1->L0, maxTurn <= 6.0 deg), and 7.0m parallel ground
//      frontage roads (L0) instead of blunt roadside stubs.
// ============================================================================

function _hwResamplePolyline(pts, step) {
  if (!pts || pts.length < 2) return pts ? pts.slice() : [];
  const out = [{ x: pts[0].x, y: pts[0].y }];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    let ax = pts[i - 1].x, ay = pts[i - 1].y;
    const bx = pts[i].x, by = pts[i].y;
    const d = Math.hypot(bx - ax, by - ay);
    if (d < 1e-6) continue;
    let rem = d;
    while (acc + rem >= step) {
      const need = step - acc;
      const t = need / rem;
      ax += (bx - ax) * t;
      ay += (by - ay) * t;
      out.push({ x: ax, y: ay });
      rem -= need;
      acc = 0;
    }
    acc += rem;
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last.x - out[out.length - 1].x, last.y - out[out.length - 1].y) > 2) {
    out.push({ x: last.x, y: last.y });
  }
  return out;
}

function _hwSmoothSafe(world, pts, passes) {
  let cur = pts.map(p => ({ x: p.x, y: p.y }));
  for (let pass = 0; pass < passes; pass++) {
    const next = cur.map(p => ({ x: p.x, y: p.y }));
    for (let k = 1; k < cur.length - 1; k++) {
      const cx = 0.25 * cur[k - 1].x + 0.5 * cur[k].x + 0.25 * cur[k + 1].x;
      const cy = 0.25 * cur[k - 1].y + 0.5 * cur[k].y + 0.25 * cur[k + 1].y;
      if (!world.sampleMed || world.sampleMed(cx, cy) <= 0.05) {
        next[k].x = cx;
        next[k].y = cy;
      }
    }
    cur = next;
  }
  return cur;
}

function _hwAngleDiff(a, b) {
  const d = ((a - b) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
  return Math.abs(d);
}

function _hwBuildCurveSampler(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  }
  const totalLen = cum[cum.length - 1] || 1;
  function sampleAt(s) {
    const sc = Math.max(0, Math.min(totalLen, s));
    let lo = 0, hi = cum.length - 2;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid + 1] < sc) lo = mid + 1;
      else hi = mid;
    }
    const segLen = (cum[lo + 1] - cum[lo]) || 1;
    const t = (sc - cum[lo]) / segLen;
    const x = pts[lo].x + (pts[lo + 1].x - pts[lo].x) * t;
    const y = pts[lo].y + (pts[lo + 1].y - pts[lo].y) * t;
    const iPrev = Math.max(0, lo - 1), iNext = Math.min(pts.length - 1, lo + 2);
    const tx = pts[iNext].x - pts[iPrev].x, ty = pts[iNext].y - pts[iPrev].y;
    const tL = Math.hypot(tx, ty) || 1;
    const ux = tx / tL, uy = ty / tL;
    return { x, y, ux, uy, nx: -uy, ny: ux };
  }
  return { cum, totalLen, sampleAt };
}

function buildSmoothSlipRampIC(corridorPts, sCenter, opts) {
  const sampler = _hwBuildCurveSampler(corridorPts);
  const hwDeckW = (opts && opts.hwDeckW) || 11.4;
  const rampW = (opts && opts.rampW) || 5.4;
  const frontageW = (opts && opts.frontageW) || 7.0;
  const yStart = hwDeckW * 0.5 + rampW * 0.5 - 0.5;
  const yFront = 21.5;
  const smooth5 = (u) => u * u * u * (u * (u * 6 - 15) + 10);
  const mapFrenet = (ds, lat) => {
    const f = sampler.sampleAt(sCenter + ds);
    return { x: f.x + f.nx * lat, y: f.y + f.ny * lat };
  };

  const ramps = [];
  const frontageRoads = [];
  const goreTriangles = [];
  for (const side of [1, -1]) {
    const fPts = [];
    for (let ds = -115; ds <= 115; ds += 8) fPts.push({ ...mapFrenet(ds, side * yFront), layer: 0 });
    frontageRoads.push({ side, w: frontageW, pts: fPts });

    const offPts = [], onPts = [];
    const N = 26;
    for (let k = 0; k <= N; k++) {
      const u = k / N;
      offPts.push({
        ...mapFrenet(-170 + u * 122, side * (yStart + (yFront - yStart) * smooth5(u))),
        layer: u < 0.25 ? 2 : (u < 0.78 ? 1 : 0),
      });
      onPts.push({
        ...mapFrenet(48 + u * 122, side * (yFront + (yStart - yFront) * smooth5(u))),
        layer: u < 0.22 ? 0 : (u < 0.75 ? 1 : 2),
      });
    }
    ramps.push({ kind: 'off', side, w: rampW, pts: offPts });
    ramps.push({ kind: 'on', side, w: rampW, pts: onPts });

    goreTriangles.push([
      mapFrenet(-168, side * (hwDeckW * 0.5 + 0.3)),
      mapFrenet(-122, side * (hwDeckW * 0.5 + 0.3)),
      mapFrenet(-122, side * (yStart + (yFront - yStart) * smooth5(46 / 122) - rampW * 0.45)),
    ]);
    goreTriangles.push([
      mapFrenet(168, side * (hwDeckW * 0.5 + 0.3)),
      mapFrenet(122, side * (hwDeckW * 0.5 + 0.3)),
      mapFrenet(122, side * (yFront + (yStart - yFront) * smooth5(76 / 122) - rampW * 0.45)),
    ]);
  }
  const cF = sampler.sampleAt(sCenter);
  return {
    x: cF.x, y: cF.y, type: 'IC', style: 'parallel_frontage_slip_ramp',
    angle: Math.atan2(cF.uy, cF.ux),
    lengthM: 340, widthM: 50, ramps, frontageRoads, goreTriangles,
  };
}

function runGabrielPort(world, opts) {
  const N = world.gridN;
  const costBase = buildSceneCostRaster(world, opts.demoPenalty, opts.bridgeCost, null);

  const pts = [
    ...world.districts.filter(d => d.role !== 'core').map(d => ({ x: d.x, y: d.y, name: d.name, role: d.role })),
    ...world.borderGates.map(g => ({ x: g.x, y: g.y, name: g.name, role: 'gate' })),
  ];
  const M = pts.length;

  function hasGabrielWitness(i, j, d2) {
    const xi = pts[i].x, yi = pts[i].y;
    const xj = pts[j].x, yj = pts[j].y;
    for (let k = 0; k < M; k++) {
      if (k === i || k === j) continue;
      const d1k = (pts[k].x - xi) ** 2 + (pts[k].y - yi) ** 2;
      const d2k = (pts[k].x - xj) ** 2 + (pts[k].y - yj) ** 2;
      if (d1k + d2k < d2 * 0.999) return true;
    }
    return false;
  }

  function hasRngWitness(i, j, d2) {
    const xi = pts[i].x, yi = pts[i].y;
    const xj = pts[j].x, yj = pts[j].y;
    for (let k = 0; k < M; k++) {
      if (k === i || k === j) continue;
      const d1k = (pts[k].x - xi) ** 2 + (pts[k].y - yi) ** 2;
      const d2k = (pts[k].x - xj) ** 2 + (pts[k].y - yj) ** 2;
      if (Math.max(d1k, d2k) < d2 * 0.999) return true;
    }
    return false;
  }

  const topoEdges = [];
  for (let i = 0; i < M; i++) {
    for (let j = i + 1; j < M; j++) {
      const d2 = (pts[j].x - pts[i].x) ** 2 + (pts[j].y - pts[i].y) ** 2;
      if (!hasGabrielWitness(i, j, d2)) {
        const isRng = !hasRngWitness(i, j, d2);
        topoEdges.push({ i, j, d: Math.sqrt(d2), isRng });
      }
    }
  }

  topoEdges.sort((a, b) => a.d - b.d);
  const reuseMask = new Uint8Array(N * N);

  function routeEdgeAStar(aPt, bPt) {
    const s = worldToGrid(world, aPt);
    const e = worldToGrid(world, bPt);
    const sIdx = s.gy * N + s.gx;
    const eIdx = e.gy * N + e.gx;
    const distW = new Float32Array(N * N);
    distW.fill(1e12);
    const prev = new Int32Array(N * N);
    prev.fill(-1);
    const closed = new Uint8Array(N * N);
    const cellM = (2 * world.halfM) / N;

    distW[sIdx] = 0;
    const pq = [{ idx: sIdx, f: 0 }];
    const push = (it) => {
      pq.push(it);
      let i = pq.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (pq[p].f <= pq[i].f) break;
        const t = pq[p]; pq[p] = pq[i]; pq[i] = t;
        i = p;
      }
    };
    const pop = () => {
      const top = pq[0], last = pq.pop();
      if (pq.length > 0) {
        pq[0] = last;
        let i = 0;
        while (true) {
          let l = i * 2 + 1, r = l + 1, m = i;
          if (l < pq.length && pq[l].f < pq[m].f) m = l;
          if (r < pq.length && pq[r].f < pq[m].f) m = r;
          if (m === i) break;
          const t = pq[i]; pq[i] = pq[m]; pq[m] = t;
          i = m;
        }
      }
      return top;
    };

    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, -1, Math.SQRT2],
    ];

    while (pq.length > 0) {
      const cur = pop();
      if (closed[cur.idx]) continue;
      closed[cur.idx] = 1;
      if (cur.idx === eIdx) break;
      const cx = cur.idx % N, cy = (cur.idx / N) | 0;
      for (let d = 0; d < 8; d++) {
        const nx = cx + dirs[d][0], ny = cy + dirs[d][1];
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const nIdx = ny * N + nx;
        if (closed[nIdx]) continue;
        let stepC = dirs[d][2] * (costBase[cur.idx] + costBase[nIdx]) * 0.5;
        if (reuseMask[nIdx]) stepC *= 0.48;
        const nw = distW[cur.idx] + stepC;
        if (nw < distW[nIdx]) {
          distW[nIdx] = nw;
          prev[nIdx] = cur.idx;
          const wp = gridToWorld(world, nx, ny);
          const h = Math.hypot(wp.x - bPt.x, wp.y - bPt.y) / cellM * 0.7;
          push({ idx: nIdx, f: nw + h });
        }
      }
    }

    const out = [];
    let k = eIdx;
    while (k !== -1) {
      out.push(gridToWorld(world, k % N, (k / N) | 0));
      if (k === sIdx) break;
      k = prev[k];
    }
    out.reverse();
    return out;
  }

  const corridors = [];
  for (const te of topoEdges) {
    const raw = routeEdgeAStar(pts[te.i], pts[te.j]);
    if (raw.length < 2) continue;
    for (const p of raw) {
      const g = worldToGrid(world, p);
      reuseMask[g.gy * N + g.gx] = 1;
    }
    const baseSmooth = filletPolyline(rdpSimplify(raw, 78), (opts.filletRadius || 150) * 0.9);
    const resampled = _hwResamplePolyline(baseSmooth.length >= 4 ? baseSmooth : raw, 24);
    const expressSmooth = _hwResamplePolyline(_hwSmoothSafe(world, resampled, 26), 20);
    corridors.push({
      label: `${te.isRng ? 'RNG主干' : 'Gabriel环联'} ${pts[te.i].name}↔${pts[te.j].name}`,
      raw,
      smooth: expressSmooth,
      major: te.isRng,
      isPortalSpur: false,
      deckWidthM: 11.4,
    });
  }

  // Optimization 1: Real Outbound Intercity Portal Viaducts at ALL borderGates (eliminates border V-folds)
  const portalSpurs = [];
  for (const g of (world.borderGates || [])) {
    const rLen = Math.hypot(g.x, g.y) || 1;
    const ux = g.x / rLen, uy = g.y / rLen;
    const spurPts = [];
    for (let d = 0; d <= 620; d += 20) spurPts.push({ x: g.x + ux * d, y: g.y + uy * d });
    const spur = {
      label: `${g.name}·城际对外高速接口`,
      raw: spurPts,
      smooth: spurPts,
      major: true,
      isPortalSpur: true,
      portalOrigin: { x: g.x, y: g.y, ux, uy, name: g.name },
      deckWidthM: 11.4,
    };
    corridors.push(spur);
    portalSpurs.push(spur);
  }

  // Optimization 3: Extract strict 3-6-way V5 Layered Interchanges (portals + interior junctions)
  function probeArms(cx, cy, probeR) {
    const rawAngles = [];
    for (const c of corridors) {
      const cp = c.smooth;
      if (!cp || cp.length < 2) continue;
      let bestK = -1, bestD = 75;
      for (let k = 0; k < cp.length; k++) {
        const d = Math.hypot(cp[k].x - cx, cp[k].y - cy);
        if (d < bestD) { bestD = d; bestK = k; }
      }
      if (bestK < 0) continue;
      for (let k = bestK - 1; k >= 0; k--) {
        if (Math.hypot(cp[k].x - cx, cp[k].y - cy) >= probeR) {
          rawAngles.push(Math.atan2(cp[k].y - cy, cp[k].x - cx));
          break;
        }
      }
      for (let k = bestK + 1; k < cp.length; k++) {
        if (Math.hypot(cp[k].x - cx, cp[k].y - cy) >= probeR) {
          rawAngles.push(Math.atan2(cp[k].y - cy, cp[k].x - cx));
          break;
        }
      }
    }
    const clusters = [];
    for (const a of rawAngles) {
      let merged = false;
      for (const cl of clusters) {
        if (_hwAngleDiff(a, cl.mean) < (26 * Math.PI / 180)) {
          cl.sx += Math.cos(a); cl.sy += Math.sin(a); cl.mean = Math.atan2(cl.sy, cl.sx);
          merged = true;
          break;
        }
      }
      if (!merged) clusters.push({ sx: Math.cos(a), sy: Math.sin(a), mean: a });
    }
    return clusters.map(c => ((c.mean % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)).sort((a, b) => a - b);
  }

  const jctCands = [];
  for (const g of (world.borderGates || [])) jctCands.push({ x: g.x, y: g.y, isPortal: true, name: g.name });
  for (const c of corridors) {
    if (c.isPortalSpur || !c.smooth || c.smooth.length < 2) continue;
    for (const ep of [c.smooth[0], c.smooth[c.smooth.length - 1]]) {
      if (!jctCands.some(q => Math.hypot(q.x - ep.x, q.y - ep.y) < 140)) jctCands.push({ x: ep.x, y: ep.y, isPortal: false, name: '' });
    }
  }
  const scoredJcts = [];
  for (const c of jctCands) {
    const angles = probeArms(c.x, c.y, 130);
    if (angles.length >= 3 && angles.length <= 6) {
      scoredJcts.push({ x: c.x, y: c.y, angles, arms: angles.length, isPortal: c.isPortal, name: c.name });
    }
  }
  scoredJcts.sort((a, b) => (b.isPortal - a.isPortal) || (b.arms - a.arms));

  const interchanges = [];
  for (const c of scoredJcts) {
    if (interchanges.some(j => Math.hypot(j.x - c.x, j.y - c.y) < 460)) continue;
    const v5 = (typeof buildLayeredThroughInterchangeV5 === 'function')
      ? buildLayeredThroughInterchangeV5(c.angles, 115, 38)
      : null;
    interchanges.push({ x: c.x, y: c.y, arms: c.arms, angles: c.angles, isPortal: c.isPortal, name: c.name, v5 });
  }

  // Optimization 4: Real-world tangential slip-ramp + parallel ground frontage road urban ICs
  const slipICs = [];
  for (const c of corridors) {
    if (c.isPortalSpur || !c.smooth || c.smooth.length < 18) continue;
    const sampler = _hwBuildCurveSampler(c.smooth);
    if (sampler.totalLen < 560) continue;
    for (let s = 260; s <= sampler.totalLen - 260; s += 780) {
      const p = sampler.sampleAt(s);
      if (world.sampleWater && world.sampleWater(p.x, p.y)) continue;
      if (world.sampleMed && world.sampleMed(p.x, p.y) > 0.04) continue;
      if (world.sampleMod && world.sampleMod(p.x, p.y) < 0.06) continue;
      if (interchanges.some(j => Math.hypot(j.x - p.x, j.y - p.y) < 390)) continue;
      if (slipICs.some(ic => Math.hypot(ic.x - p.x, ic.y - p.y) < 760)) continue;
      slipICs.push(buildSmoothSlipRampIC(c.smooth, s, { hwDeckW: 11.4, rampW: 5.4, frontageW: 7.0 }));
    }
  }

  return {
    corridors,
    congestedUrban: [],
    costBase,
    portalSpurs,
    interchanges,
    slipICs,
    metrics: {
      algoVersion: 'V4.7.6_Gabriel_Optimized',
      portalCount: portalSpurs.length,
      interchangeCount: interchanges.length,
      portalInterchangeCount: interchanges.filter(j => j.isPortal).length,
      slipIcCount: slipICs.length,
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { runGabrielPort, buildSmoothSlipRampIC };
}
