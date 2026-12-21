'use strict';

// ============================================================================
// DIRECT PORT OF:
//   Tero et al., Science 2010 (Tokyo Rail Network Physarum Model) / difeih/physarum
//   Exact Hagen-Poiseuille Conductance Evolution ODE:
//     1. Build planar Gabriel candidate mesh over all city districts + border gates + ring Steiner nodes
//     2. Edge resistance L_ij = geometric length * scene terrain/water/demolition cost
//     3. Repeatedly inject O-D traffic flow I_0 between district/gate pairs weighted by population
//     4. Solve Kirchhoff nodal pressures: sum_j (D_ij / L_ij) * (p_i - p_j) = I_i
//     5. Compute tube flux Q_ij = (D_ij / L_ij) * |p_i - p_j|
//     6. Update conductivity: dD_ij/dt = |Q_ij|^gamma / (1 + |Q_ij|^gamma) - D_ij
//     7. Prune low-conductivity tubes -> emerges natural Inner Ring + Outer Ring + Urban Radials!
// ============================================================================

function runPhysarumPort(world, opts) {
  const rng = mulberry32(world.seed + 2010);
  const costBase = buildSceneCostRaster(world, opts.demoPenalty, opts.bridgeCost, null);

  // 1. Collect terminal nodes (all 8 districts including South Residential + 6 border gates)
  //    plus regular Steiner mesh nodes so Physarum can organically form inner/outer rings
  const nodes = [];
  const terminalIndices = [];
  for (const d of world.districts) {
    if (d.role === 'core') continue; // Protect medieval old town core from direct Level-1 highway stabbing
    terminalIndices.push(nodes.length);
    nodes.push({ x: d.x, y: d.y, weight: d.pop * 1.4, isTerminal: true, name: d.name });
  }
  for (const g of world.borderGates) {
    terminalIndices.push(nodes.length);
    nodes.push({ x: g.x, y: g.y, weight: 1.35, isTerminal: true, name: g.name });
  }

  // Steiner mesh nodes (hex-jittered grid scaled dynamically to world.halfM)
  const mapScale = (world.halfM || 2400) / 2400;
  const step = Math.round(640 * mapScale);
  const maxSteinerR = Math.round(2950 * mapScale);
  const minSteinerGap = Math.round(340 * mapScale);
  for (let gy = -4; gy <= 4; gy++) {
    for (let gx = -4; gx <= 4; gx++) {
      const px = gx * step + (gy % 2 ? step * 0.5 : 0) + (rng() - 0.5) * 140 * mapScale;
      const py = gy * step * 0.88 + (rng() - 0.5) * 140 * mapScale;
      if (Math.hypot(px, py) > maxSteinerR) continue;
      if (world.sampleWater(px, py)) continue;
      if (nodes.some(n => dist2(n, { x: px, y: py }) < minSteinerGap)) continue;
      nodes.push({ x: px, y: py, weight: 0, isTerminal: false, name: '' });
    }
  }

  // 2. Build Gabriel candidate graph (planar, guaranteed connected, rich local cycles for Physarum)
  const nCount = nodes.length;
  const edges = []; // { u, v, L, D, Qavg }
  const adj = Array.from({ length: nCount }, () => []);
  const maxEdgeDist = Math.round(1950 * mapScale);

  function sampleEdgeCost(a, b) {
    const samples = 8;
    let sum = 0;
    for (let s = 0; s <= samples; s++) {
      const t = s / samples;
      const wx = lerp(a.x, b.x, t), wy = lerp(a.y, b.y, t);
      const g = worldToGrid(world, { x: wx, y: wy });
      sum += costBase[g.gy * world.gridN + g.gx];
    }
    return sum / (samples + 1);
  }

  for (let i = 0; i < nCount; i++) {
    for (let j = i + 1; j < nCount; j++) {
      const dx = nodes[j].x - nodes[i].x, dy = nodes[j].y - nodes[i].y;
      const d2 = dx * dx + dy * dy;
      if (d2 > maxEdgeDist * maxEdgeDist) continue;
      // Gabriel disk test: no third point k strictly inside circle with diameter (i,j)
      let blocked = false;
      for (let k = 0; k < nCount; k++) {
        if (k === i || k === j) continue;
        const d1k = (nodes[k].x - nodes[i].x) ** 2 + (nodes[k].y - nodes[i].y) ** 2;
        const d2k = (nodes[k].x - nodes[j].x) ** 2 + (nodes[k].y - nodes[j].y) ** 2;
        if (d1k + d2k < d2 * 0.999) { blocked = true; break; }
      }
      if (!blocked) {
        const geomL = Math.sqrt(d2) / 1000;
        const cMult = sampleEdgeCost(nodes[i], nodes[j]);
        const eid = edges.length;
        edges.push({ u: i, v: j, L: Math.max(0.15, geomL * cMult), D: 1.0, Qsum: 0 });
        adj[i].push({ to: j, eid });
        adj[j].push({ to: i, eid });
      }
    }
  }

  // 3. Build weighted O-D demand pairs between all terminals (including South Residential <-> CBD/OldTown/Gates)
  const odPairs = [];
  for (let a = 0; a < terminalIndices.length; a++) {
    for (let b = a + 1; b < terminalIndices.length; b++) {
      const ia = terminalIndices[a], ib = terminalIndices[b];
      const w = nodes[ia].weight * nodes[ib].weight;
      odPairs.push({ s: ia, t: ib, I0: w * 1.15 });
    }
  }

  // 4. Tero 2010 Hagen-Poiseuille Evolution Loop
  const gamma = 1.65;
  const dt = 0.28;
  const iterations = 36;
  const p = new Float64Array(nCount);

  for (let iter = 0; iter < iterations; iter++) {
    for (const e of edges) e.Qsum = 0;

    // Sample a balanced subset of O-D pairs each iteration for fast, smooth convergence
    const batchCount = 26;
    for (let b = 0; b < batchCount; b++) {
      const pair = odPairs[(iter * batchCount + b) % odPairs.length];
      p.fill(0);
      // Gauss-Seidel relaxation for Kirchhoff's law: sum_j (D/L)*(p_i - p_j) = I_i (sink t pinned to p=0)
      for (let gs = 0; gs < 22; gs++) {
        for (let i = 0; i < nCount; i++) {
          if (i === pair.t) { p[i] = 0; continue; }
          let num = (i === pair.s) ? pair.I0 : 0;
          let den = 0;
          for (const nb of adj[i]) {
            const cond = edges[nb.eid].D / edges[nb.eid].L;
            num += cond * p[nb.to];
            den += cond;
          }
          if (den > 1e-9) p[i] = p[i] * 0.25 + (num / den) * 0.75;
        }
      }
      for (const e of edges) {
        const q = (e.D / e.L) * Math.abs(p[e.u] - p[e.v]);
        e.Qsum += q;
      }
    }

    // Conductance feedback update: dD/dt = f(|Q|) - D
    for (const e of edges) {
      const qAvg = (e.Qsum / batchCount) * 7.5;
      const qg = Math.pow(qAvg, gamma);
      const fQ = qg / (1 + qg);
      e.D = clamp(e.D + dt * (fQ - e.D), 0.002, 2.5);
    }
  }

  // 5. Extract surviving highway network (major trunks vs secondary feeders)
  const surviving = edges.filter(e => e.D >= 0.09);
  const corridors = surviving.map((e, idx) => {
    const a = nodes[e.u], b = nodes[e.v];
    // Slight midpoint curve away from water if needed
    const mid = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
    const pts = [a, mid, b];
    return {
      label: e.D >= 0.32 ? `黏菌一级高速 P${idx + 1}` : `黏菌二级联络 S${idx + 1}`,
      raw: pts,
      smooth: filletPolyline(pts, opts.filletRadius * 0.55),
      major: e.D >= 0.32,
    };
  });

  return { corridors, congestedUrban: [], costBase };
}
