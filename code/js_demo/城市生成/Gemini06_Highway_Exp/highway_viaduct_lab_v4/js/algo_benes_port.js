'use strict';

// ============================================================================
// ALGORITHM 1: DIRECT PORT OF richardyantas/Procedural-Modelling-of-Urban-Road-Networks
// Source: https://github.com/richardyantas/Procedural-Modelling-of-Urban-Road-Networks
// Files ported:
//   - src/roadNetwork/CGraph.js  (aStarPathfinding, getNodeByParents, getNeighbors, 3D elevation cost)
//   - src/app.js                 (generatePerimeter, createSecondaryRoad, getPath, createIntersection)
//   - src/events.js              (trafficSimulation -> congestion threshold -> bypass ring)
// Adapted cleanly to real Gemini06 v3.10 irregular urban footprint (ZERO circle checks).
// ============================================================================

function runBenesPort(world, opts) {
  const N = world.gridN;
  const costBase = buildSceneCostRaster(world, opts.demoPenalty, opts.bridgeCost, null);
  const reuseMask = new Uint8Array(N * N);
  const edgeLoad = new Float32Array(N * N);

  const dirs = [
    [-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1],
    [-1, -1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [1, 1, 1.4142],
  ];

  // Direct port of CGraph.prototype.aStarPathfinding (CGraph.js)
  function aStarCGraph(startW, goalW, extraPenaltyArr, reuseDiscount) {
    const s = worldToGrid(world, startW);
    const g = worldToGrid(world, goalW);
    const sIdx = s.gy * N + s.gx;
    const gIdx = g.gy * N + g.gx;

    const gScore = new Float32Array(N * N);
    const fScore = new Float32Array(N * N);
    const cameFrom = new Int32Array(N * N);
    const closed = new Uint8Array(N * N);
    const inOpen = new Uint8Array(N * N);
    gScore.fill(1e9);
    fScore.fill(1e9);
    cameFrom.fill(-1);

    const cellM = (2 * world.halfM) / N;
    const hFn = (x, y) => Math.hypot(g.gx - x, g.gy - y);

    gScore[sIdx] = 0;
    fScore[sIdx] = hFn(s.gx, s.gy);

    const heap = [sIdx];
    inOpen[sIdx] = 1;
    const swap = (i, j) => { const t = heap[i]; heap[i] = heap[j]; heap[j] = t; };
    const push = (v) => {
      heap.push(v);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (fScore[heap[p]] <= fScore[heap[i]]) break;
        swap(i, p); i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        while (true) {
          let l = i * 2 + 1, r = l + 1, sm = i;
          if (l < heap.length && fScore[heap[l]] < fScore[heap[sm]]) sm = l;
          if (r < heap.length && fScore[heap[r]] < fScore[heap[sm]]) sm = r;
          if (sm === i) break;
          swap(i, sm); i = sm;
        }
      }
      return top;
    };

    while (heap.length) {
      const cur = pop();
      if (cur === gIdx) break;
      if (closed[cur]) continue;
      closed[cur] = 1;

      const cx = cur % N, cy = (cur / N) | 0;
      const eCur = world.elevGrid[cur];
      const baseG = gScore[cur];

      for (let d = 0; d < 8; d++) {
        const nx = cx + dirs[d][0], ny = cy + dirs[d][1];
        if (nx < 0 || nx >= N || ny < 0 || ny >= N) continue;
        const nIdx = ny * N + nx;
        if (closed[nIdx]) continue;

        const dz = (world.elevGrid[nIdx] - eCur) / cellM;
        const step3D = Math.sqrt(dirs[d][2] * dirs[d][2] + dz * dz * 6.0);
        let cellC = costBase[nIdx];
        if (extraPenaltyArr) cellC += extraPenaltyArr[nIdx];
        if (reuseDiscount && reuseMask[nIdx]) cellC *= reuseDiscount;

        const tg = baseG + step3D * cellC;
        if (tg < gScore[nIdx]) {
          cameFrom[nIdx] = cur;
          gScore[nIdx] = tg;
          fScore[nIdx] = tg + hFn(nx, ny);
          if (!inOpen[nIdx]) { push(nIdx); inOpen[nIdx] = 1; }
        }
      }
    }

    const idxPath = [];
    let cur = gIdx, guard = 0;
    while (cur !== -1 && guard++ < N * N) {
      idxPath.push(cur);
      if (cur === sIdx) break;
      cur = cameFrom[cur];
    }
    idxPath.reverse();
    return idxPath;
  }

  function idxPathToPts(idxPath) {
    return idxPath.map(i => gridToWorld(world, i % N, (i / N) | 0));
  }

  function markPath(idxPath, loadAdd) {
    for (const i of idxPath) {
      reuseMask[i] = 1;
      edgeLoad[i] += loadAdd;
    }
  }

  // Direct port of app.js: generatePerimeter (BFS city-edge perimeter ring)
  function generatePerimeterNodes(centerW, radiusCells) {
    const c = worldToGrid(world, centerW);
    const visited = new Uint8Array(N * N);
    const queue = [{ x: c.gx, y: c.gy, dist: 0 }];
    visited[c.gy * N + c.gx] = 1;
    const perim = [];
    while (queue.length) {
      const cur = queue.shift();
      if (cur.dist === radiusCells) {
        const idx = cur.y * N + cur.x;
        if (!world.waterGrid[idx]) perim.push(gridToWorld(world, cur.x, cur.y));
        continue;
      }
      if (cur.dist > radiusCells) continue;
      for (let d = 0; d < 4; d++) {
        const nx = cur.x + dirs[d][0], ny = cur.y + dirs[d][1];
        if (nx < 2 || nx >= N - 2 || ny < 2 || ny >= N - 2) continue;
        const ni = ny * N + nx;
        if (!visited[ni]) {
          visited[ni] = 1;
          queue.push({ x: nx, y: ny, dist: cur.dist + 1 });
        }
      }
    }
    perim.sort((a, b) => Math.atan2(a.y - centerW.y, a.x - centerW.x) - Math.atan2(b.y - centerW.y, b.x - centerW.x));
    const sampled = [];
    const stride = Math.max(1, Math.floor(perim.length / 8));
    for (let i = 0; i < perim.length; i += stride) sampled.push(perim[i]);
    return sampled;
  }

  const corridors = [];
  const byId = (id) => world.districts.find(d => d.id === id);
  const oldTown = byId('old_town') || { x: 0, y: 0 };
  const northCbd = byId('north_cbd');
  const westWing = byId('west_wing');
  const eastLake = byId('east_lake');
  const southW = byId('south_res_w');
  const southE = byId('south_res_e');
  const indZones = world.districts.filter(d => d.role === 'industrial');

  // Step 1: Primary cross-city regional expressways (NW->SE, SW->NE, N->S)
  const p1Idx = aStarCGraph(world.borderGates[0], world.borderGates[3], null, 0.72);
  markPath(p1Idx, 1.3);
  const p2Idx = aStarCGraph(world.borderGates[5], world.borderGates[2], null, 0.72);
  markPath(p2Idx, 1.3);
  const pNSIdx = aStarCGraph(world.borderGates[1], world.borderGates[4], null, 0.72);
  markPath(pNSIdx, 1.3);

  const primaryList = [
    { label: '西北-东南贯城高速', idx: p1Idx, major: true },
    { label: '西南-东北贯城高速', idx: p2Idx, major: true },
    { label: '南北中轴贯城高速', idx: pNSIdx, major: true },
  ];

  // Step 2: Connect major modern urban lobes & real industrial campuses
  const trunkPairs = [
    [northCbd, eastLake, '城北-东湖联络线'],
    [southW, southE, '城南横向联络线'],
    [westWing, southW, '西翼-城南联络线'],
  ];
  for (const [a, b, label] of trunkPairs) {
    if (a && b) {
      const idx = aStarCGraph(a, b, null, 0.65);
      markPath(idx, 0.9);
      primaryList.push({ label, idx, major: true });
    }
  }
  for (const ind of indZones) {
    // Attach each real industrial campus to nearest border gate
    let nearestGate = world.borderGates[0], bestD = Infinity;
    for (const g of world.borderGates) {
      const d = dist2(ind, g);
      if (d < bestD) { bestD = d; nearestGate = g; }
    }
    const idx = aStarCGraph(ind, nearestGate, null, 0.75);
    markPath(idx, 0.8);
    primaryList.push({ label: `${ind.name}出城线`, idx, major: true });
  }

  for (const r of primaryList) {
    if (r.idx.length < 2) continue;
    const raw = idxPathToPts(r.idx);
    const smooth = filletPolyline(rdpSimplify(raw, 48), opts.filletRadius);
    corridors.push({ label: r.label, raw, smooth, major: true });
  }

  // Step 3: Direct port of events.js trafficSimulation -> congestion inside REAL medieval core (NO circle!)
  const congestedPenalty = new Float32Array(N * N);
  const congestedUrban = [];
  for (let i = 0; i < N * N; i++) {
    // Use REAL irregular medieval old town density raster (world.medGrid) instead of a circle!
    if (world.medGrid[i] > 25 && (edgeLoad[i] >= 1 || reuseMask[i])) {
      congestedPenalty[i] = 16.0;
      if (edgeLoad[i] >= 1.2) {
        const p = gridToWorld(world, i % N, (i / N) | 0);
        congestedUrban.push({ a: { x: p.x - 18, y: p.y }, b: { x: p.x + 18, y: p.y } });
      }
    }
  }

  // Step 4: Spawn outer bypass beltway around real urban footprint, avoiding congested medieval core
  const perimNodes = generatePerimeterNodes(oldTown, Math.round(N * 0.30));
  const ringAnchors = [
    northCbd, eastLake, southE, southW, westWing,
    ...indZones,
    ...perimNodes.filter((_, i) => i % 2 === 0),
  ].filter(Boolean);
  ringAnchors.sort((a, b) => Math.atan2(a.y - oldTown.y, a.x - oldTown.x) - Math.atan2(b.y - oldTown.y, b.x - oldTown.x));

  // Filter closely-spaced ring anchors so ring stays crisp
  const cleanRing = [];
  for (const pt of ringAnchors) {
    if (!cleanRing.length || dist2(cleanRing[cleanRing.length - 1], pt) > 520) {
      cleanRing.push(pt);
    }
  }
  if (cleanRing.length >= 4) {
    const fullRingPts = [];
    for (let i = 0; i < cleanRing.length; i++) {
      const a = cleanRing[i];
      const b = cleanRing[(i + 1) % cleanRing.length];
      const segIdx = aStarCGraph(a, b, congestedPenalty, 0.78);
      markPath(segIdx, 0.6);
      const pts = idxPathToPts(segIdx);
      for (let k = (i === 0 ? 0 : 1); k < pts.length; k++) fullRingPts.push(pts[k]);
    }
    const smoothRing = filletPolyline(rdpSimplify(fullRingPts, 55), opts.filletRadius);
    corridors.push({ label: '拥堵演化绕城外环 (mxn)', raw: fullRingPts, smooth: smoothRing, major: true });
  }

  return { corridors, congestedUrban, costBase };
}
