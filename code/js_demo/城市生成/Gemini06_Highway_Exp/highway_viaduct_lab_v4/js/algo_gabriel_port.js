'use strict';

// ============================================================================
// DIRECT PORT OF:
//   https://github.com/C4RL05/pcg-ts (src/nodes/topology.ts)
//   Exact Gabriel Graph (sphere witness test) + Relative Neighborhood (lune test) + MST
//   Combined with terrain-cost A* routing for each topological edge.
//   Guarantees:
//     1. Contains a Minimum Spanning Tree -> 100% full connectivity (never misses South Residential!)
//     2. Retains Gabriel cross-links -> naturally closes inner/outer city rings without loops/spirals
// ============================================================================

function runGabrielPort(world, opts) {
  const N = world.gridN;
  const costBase = buildSceneCostRaster(world, opts.demoPenalty, opts.bridgeCost, null);

  // Build vertex set: all 8 expanded districts + 6 border gates
  const pts = [
    ...world.districts.filter(d => d.role !== 'core').map(d => ({ x: d.x, y: d.y, name: d.name, role: d.role })),
    ...world.borderGates.map(g => ({ x: g.x, y: g.y, name: g.name, role: 'gate' })),
  ];
  const M = pts.length;

  // Exact port of C4RL05/pcg-ts topology.ts: hasGabrielWitness & RNG lune witness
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

  // Extract Gabriel edges (and tag whether they are also in the sparser Relative Neighborhood Graph)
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

  // Sort by length so shorter core links route first and set reuse corridors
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
    corridors.push({
      label: `${te.isRng ? 'RNG主干' : 'Gabriel环联'} ${pts[te.i].name}↔${pts[te.j].name}`,
      raw,
      smooth: filletPolyline(rdpSimplify(raw, 78), opts.filletRadius * 0.9),
      major: te.isRng,
    });
  }

  return { corridors, congestedUrban: [], costBase };
}
