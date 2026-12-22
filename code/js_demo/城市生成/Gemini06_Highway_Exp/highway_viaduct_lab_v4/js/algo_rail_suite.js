'use strict';

// ============================================================================
// 4-ALGORITHM GITHUB RAILWAY SUITE (PURE BROWSER + NODE MODULAR JS)
// ----------------------------------------------------------------------------
// Allows real-time mix-and-match in `highway_viaduct_lab_v4` with ANY highway
// algorithm on the EXACT SAME V4.6.1 real city + 1 Large Central Hub + 7 Small
// Stations (4 heavy resource + 3 light processing):
//   1. 'bcb3dha'      -> zhangtianlong-git/BCB_3DHA (3D Hybrid A* + mountain avoid + macro tensor + OpenTTD follow)
//   2. 'openttd'      -> doktorlafe/openttd-build-assistent-script (1:1 12-state A* + follow corridor bundling)
//   3. 'hybrid_astar' -> zgoddard3/hybrid-astar (Dubins continuous (x,y,psi) minimum turning radius R=300m)
//   4. 'terrapath'    -> Ankit-ku-panda/terrapath-3d-route-planner (6-neighbor triangle mesh gentle slope routing)
// ============================================================================

function computeRailLineMetrics(world, pts) {
  let lenM = 0, maxG = 0, viol = 0, bridgeM = 0, tunnelM = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (world.sampleMed(p.x, p.y) > 0.12) viol++;
    if (i > 0) {
      const prev = pts[i - 1];
      const ds = Math.hypot(p.x - prev.x, p.y - prev.y);
      lenM += ds;
      const z0 = typeof prev.z === 'number' ? prev.z : world.sampleElev(prev.x, prev.y);
      const z1 = typeof p.z === 'number' ? p.z : world.sampleElev(p.x, p.y);
      const gr = Math.abs(z1 - z0) / Math.max(1, ds) * 100;
      if (gr > maxG) maxG = gr;
      if (p.mode === 'bridge') bridgeM += ds;
      else if (p.mode === 'tunnel') tunnelM += ds;
    }
  }
  return {
    lengthKm: lenM / 1000,
    bridgeKm: bridgeM / 1000,
    tunnelKm: tunnelM / 1000,
    maxGradePct: maxG,
    oldTownViol: viol,
  };
}

// ----------------------------------------------------------------------------
// 2. OpenTTD Build Assistant (1:1 JS Port of path_rail.nut)
// ----------------------------------------------------------------------------
function runResourceRailOpenTTD(world, opts) {
  const centralHub = placeCentralHubStation(world);
  const townStations = placeResourceTownStations(world, centralHub);
  const N = world.gridN;
  const cellM = (2 * world.halfM) / N;
  const tunnelPen = (opts && opts.tunnelPenalty) ? Math.min(45, opts.tunnelPenalty) : 28.0;

  const ordered = townStations.slice().sort((a, b) =>
    Math.hypot(b.x - centralHub.x, b.y - centralHub.y) - Math.hypot(a.x - centralHub.x, a.y - centralHub.y)
  );
  const railMask = new Uint8Array(N * N);
  const lines = [];

  for (const st of ordered) {
    const tA = centralHub.throats[0], tB = centralHub.throats[1];
    const hubThroat = Math.hypot(st.throat.x - tA.x, st.throat.y - tA.y) <= Math.hypot(st.throat.x - tB.x, st.throat.y - tB.y) ? tA : tB;
    const sG = worldToGrid(world, st.throat);
    const gG = worldToGrid(world, hubThroat);

    // State id = (((gy * N + gx) * 8 + dir8) * 3 + (lastTurn + 1))
    const totalStates = N * N * 24;
    const gScore = new Float32Array(totalStates);
    gScore.fill(1e12);
    const parent = new Int32Array(totalStates);
    parent.fill(-1);
    const closed = new Uint8Array(totalStates);
    const heap = new RailMinHeap();

    for (let d = 0; d < 8; d++) {
      const sid = (((sG.gy * N + sG.gx) * 8 + d) * 3) + 1;
      gScore[sid] = 0;
      heap.push({ id: sid, f: Math.hypot(gG.gx - sG.gx, gG.gy - sG.gy) * 4.2 });
    }

    let goalSid = -1;
    let exp = 0;
    while (heap.size > 0 && exp < 130000) {
      const cur = heap.pop();
      const sid = cur.id;
      if (closed[sid]) continue;
      closed[sid] = 1;
      exp++;

      const lturn = (sid % 3) - 1;
      const tmp = (sid - (lturn + 1)) / 3;
      const cdir = tmp & 7;
      const cIdx = tmp >> 3;
      const cx = cIdx % N;
      const cy = (cIdx - cx) / N;

      if (Math.hypot(cx - gG.gx, cy - gG.gy) <= 1.45) {
        goalSid = sid;
        break;
      }

      const cg = gScore[sid];
      const e0 = world.elevGrid[cIdx];

      for (let turn = -1; turn <= 1; turn++) {
        // OpenTTD rule: forbid consecutive same-direction sharp turns
        if (turn !== 0 && lturn === turn) continue;
        const nd = (cdir + turn + 8) & 7;
        const dv = RAIL_DIRS[nd];
        const nx = cx + dv.dx, ny = cy + dv.dy;
        if (nx < 2 || nx >= N - 2 || ny < 2 || ny >= N - 2) continue;

        const nIdx = ny * N + nx;
        if (world.medGrid[nIdx] / 255 > 0.08) continue;
        if (dv.dx !== 0 && dv.dy !== 0) {
          if (world.medGrid[cy * N + nx] / 255 > 0.10 || world.medGrid[ny * N + cx] / 255 > 0.10) continue;
        }

        const nSid = (((nIdx * 8) + nd) * 3) + (turn + 1);
        if (closed[nSid]) continue;

        const isDiag = dv.dx !== 0 && dv.dy !== 0;
        let stepC = isDiag ? 4.2 : 5.0;
        if (turn !== 0) stepC += 3.2;

        const grade = Math.abs(world.elevGrid[nIdx] - e0) / (dv.len * cellM);
        const mtn = world.mtnGrid[nIdx] / 255;
        if (world.waterGrid[nIdx] > 0) {
          stepC += 20.0 + (turn !== 0 ? 14.0 : 0);
        } else if (mtn > 0.22) {
          stepC += tunnelPen + mtn * 24.0 + (turn !== 0 ? 10.0 : 0);
        } else {
          stepC += grade * 85.0 + mtn * 10.0;
        }
        const mod = world.modGrid[nIdx] / 255;
        if (mod > 0.10) stepC += 4.2 * mod;

        // OpenTTD `follow` corridor bundling bonus
        if (railMask[nIdx] > 0) stepC = Math.max(1.1, stepC * 0.35 - 1.5);

        const ng = cg + stepC;
        if (ng < gScore[nSid]) {
          gScore[nSid] = ng;
          parent[nSid] = sid;
          heap.push({ id: nSid, f: ng + Math.hypot(gG.gx - nx, gG.gy - ny) * 4.0 });
        }
      }
    }

    if (goalSid >= 0) {
      const cells = [];
      let c = goalSid;
      while (c >= 0) {
        const tmp = Math.floor(c / 3);
        const cIdx = tmp >> 3;
        cells.push({ gx: cIdx % N, gy: (cIdx - (cIdx % N)) / N, cIdx });
        c = parent[c];
      }
      cells.reverse();
      let shared = 0;
      const pts = cells.map(cl => {
        if (railMask[cl.cIdx] > 0) shared++;
        railMask[cl.cIdx] = Math.min(255, railMask[cl.cIdx] + 1);
        const wp = gridToWorld(world, cl.gx, cl.gy);
        const mode = world.waterGrid[cl.cIdx] > 0 ? 'bridge' : (world.mtnGrid[cl.cIdx] / 255 > 0.35 ? 'tunnel' : 'grade');
        return { x: wp.x, y: wp.y, z: world.elevGrid[cl.cIdx], groundZ: world.elevGrid[cl.cIdx], mode };
      });
      const met = computeRailLineMetrics(world, pts);
      lines.push({
        id: `ottd_${st.campusId}`, fromStationId: st.id, toStationId: centralHub.id,
        campusName: st.campusName, resourceType: st.resourceType, category: st.category,
        connected: true, points: pts, sharedCells: shared, totalCells: cells.length, ...met,
      });
    } else {
      lines.push({
        id: `ottd_${st.campusId}`, fromStationId: st.id, toStationId: centralHub.id,
        campusName: st.campusName, resourceType: st.resourceType, category: st.category,
        connected: false, points: [], lengthKm: 0, bridgeKm: 0, tunnelKm: 0, maxGradePct: 0, oldTownViol: 0,
      });
    }
  }

  let uniq = 0, sharedC = 0;
  for (let i = 0; i < railMask.length; i++) {
    if (railMask[i] > 0) uniq++;
    if (railMask[i] > 1) sharedC++;
  }
  return {
    algo: 'openttd',
    name: 'OpenTTD Build Assistant (12状态A* + follow共线)',
    centralHub,
    townStations,
    lines,
    kpis: {
      connectedTowns: lines.filter(l => l.connected).length,
      totalTowns: townStations.length,
      totalRouteKm: +lines.reduce((s, l) => s + l.lengthKm, 0).toFixed(2),
      uniqueCorridorKm: +(uniq * cellM / 1000).toFixed(2),
      sharedTrunkRatioPct: +(uniq ? (sharedC / uniq) * 100 : 0).toFixed(1),
      bridgeKm: +lines.reduce((s, l) => s + l.bridgeKm, 0).toFixed(2),
      tunnelKm: +lines.reduce((s, l) => s + l.tunnelKm, 0).toFixed(2),
      maxGradePct: +lines.reduce((m, l) => Math.max(m, l.maxGradePct), 0).toFixed(2),
      oldTownViolations: lines.reduce((s, l) => s + l.oldTownViol, 0),
    },
  };
}

// ----------------------------------------------------------------------------
// 3. Hybrid A* + Dubins (JS Port of zgoddard3/hybrid-astar, R = 300m)
// ----------------------------------------------------------------------------
function runResourceRailHybridAStar(world) {
  const centralHub = placeCentralHubStation(world);
  const townStations = placeResourceTownStations(world, centralHub);
  const R = 300.0;
  const stepDist = 115.0;
  const cellXY = 85.0;
  const headingBins = 12;
  const dPsiBin = (Math.PI * 2) / headingBins;
  const curvatures = [-1 / R, 0, 1 / R];

  function isBlocked(x, y) {
    if (Math.abs(x) > world.halfM - 80 || Math.abs(y) > world.halfM - 80) return true;
    if (world.sampleWater(x, y)) return true;
    if (world.sampleMed(x, y) > 0.08) return true;
    if (world.sampleMtn(x, y) > 0.36) return true;
    return false;
  }

  function stepDubins(x, y, psi, k, dist) {
    if (Math.abs(k) < 1e-6) {
      return { x: x + Math.cos(psi) * dist, y: y + Math.sin(psi) * dist, psi };
    }
    const dPsi = k * dist;
    const nPsi = psi + dPsi;
    const rad = 1 / k;
    return {
      x: x + rad * (Math.sin(nPsi) - Math.sin(psi)),
      y: y - rad * (Math.cos(nPsi) - Math.cos(psi)),
      psi: nPsi,
    };
  }

  const lines = [];
  for (const st of townStations) {
    const tA = centralHub.throats[0], tB = centralHub.throats[1];
    const hubThroat = Math.hypot(st.throat.x - tA.x, st.throat.y - tA.y) <= Math.hypot(st.throat.x - tB.x, st.throat.y - tB.y) ? tA : tB;
    const sx = st.throat.x, sy = st.throat.y;
    const gx = hubThroat.x, gy = hubThroat.y;
    const psi0 = Math.atan2(gy - sy, gx - sx);

    const keyOf = (x, y, psi) => {
      const ix = Math.floor((x + world.halfM) / cellXY);
      const iy = Math.floor((y + world.halfM) / cellXY);
      let a = psi % (Math.PI * 2); if (a < 0) a += Math.PI * 2;
      const ip = Math.floor(a / dPsiBin) % headingBins;
      return `${ix},${iy},${ip}`;
    };

    const gMap = new Map();
    const pMap = new Map();
    const sMap = new Map();
    const closed = new Set();
    const heap = new RailMinHeap();

    const k0 = keyOf(sx, sy, psi0);
    gMap.set(k0, 0);
    sMap.set(k0, { x: sx, y: sy, psi: psi0, k: 0 });
    heap.push({ id: k0, f: Math.hypot(gx - sx, gy - sy) });

    let goalKey = null;
    let exp = 0;
    while (heap.size > 0 && exp < 9000) {
      const cur = heap.pop();
      const ck = cur.id;
      if (closed.has(ck)) continue;
      closed.add(ck);
      exp++;

      const cs = sMap.get(ck);
      if (Math.hypot(cs.x - gx, cs.y - gy) <= 145.0) {
        goalKey = ck;
        break;
      }

      const cg = gMap.get(ck);
      for (const k of curvatures) {
        const mid = stepDubins(cs.x, cs.y, cs.psi, k, stepDist * 0.5);
        const nxt = stepDubins(cs.x, cs.y, cs.psi, k, stepDist);
        if (isBlocked(mid.x, mid.y) || isBlocked(nxt.x, nxt.y)) continue;
        const nk = keyOf(nxt.x, nxt.y, nxt.psi);
        if (closed.has(nk)) continue;
        const ng = cg + stepDist + (k !== 0 ? 12.0 : 0);
        if (ng < (gMap.get(nk) ?? 1e12)) {
          gMap.set(nk, ng);
          pMap.set(nk, ck);
          sMap.set(nk, { x: nxt.x, y: nxt.y, psi: nxt.psi, k });
          heap.push({ id: nk, f: ng + Math.hypot(gx - nxt.x, gy - nxt.y) });
        }
      }
    }

    if (goalKey) {
      const chain = [];
      let c = goalKey;
      while (c) {
        chain.push(sMap.get(c));
        c = pMap.get(c);
      }
      chain.reverse();
      const pts = [];
      for (let i = 0; i < chain.length - 1; i++) {
        const a = chain[i], b = chain[i + 1];
        for (let s = 0; s < 4; s++) {
          const p = stepDubins(a.x, a.y, a.psi, b.k, (s / 4) * stepDist);
          const z = world.sampleElev(p.x, p.y);
          pts.push({ x: p.x, y: p.y, z, groundZ: z, mode: 'grade' });
        }
      }
      const gz = world.sampleElev(gx, gy);
      pts.push({ x: gx, y: gy, z: gz, groundZ: gz, mode: 'grade' });
      const met = computeRailLineMetrics(world, pts);
      lines.push({
        id: `ha_${st.campusId}`, fromStationId: st.id, toStationId: centralHub.id,
        campusName: st.campusName, resourceType: st.resourceType, category: st.category,
        connected: true, points: pts, ...met,
      });
    } else {
      lines.push({
        id: `ha_${st.campusId}`, fromStationId: st.id, toStationId: centralHub.id,
        campusName: st.campusName, resourceType: st.resourceType, category: st.category,
        connected: false, points: [], lengthKm: 0, bridgeKm: 0, tunnelKm: 0, maxGradePct: 0, oldTownViol: 0,
      });
    }
  }

  return {
    algo: 'hybrid_astar',
    name: 'Hybrid A* + Dubins (R=300m 纯2D圆弧)',
    centralHub,
    townStations,
    lines,
    kpis: {
      connectedTowns: lines.filter(l => l.connected).length,
      totalTowns: townStations.length,
      totalRouteKm: +lines.reduce((s, l) => s + l.lengthKm, 0).toFixed(2),
      uniqueCorridorKm: +lines.reduce((s, l) => s + l.lengthKm, 0).toFixed(2),
      sharedTrunkRatioPct: 0,
      bridgeKm: 0,
      tunnelKm: 0,
      maxGradePct: +lines.reduce((m, l) => Math.max(m, l.maxGradePct), 0).toFixed(2),
      oldTownViolations: lines.reduce((s, l) => s + l.oldTownViol, 0),
    },
  };
}

// ----------------------------------------------------------------------------
// 4. TerraPath 3D (1:1 Port of dist/engine.js 6-Neighbor Triangle Mesh Gentle)
// ----------------------------------------------------------------------------
function runResourceRailTerraPath(world) {
  const centralHub = placeCentralHubStation(world);
  const townStations = placeResourceTownStations(world, centralHub);
  const TN = 96;
  const tCellM = (2 * world.halfM) / TN;
  const heights = new Float32Array(TN * TN);

  const toTP = (p) => ({
    gx: clamp(Math.floor(((p.x / world.halfM) * 0.5 + 0.5) * TN), 0, TN - 1),
    gy: clamp(Math.floor(((p.y / world.halfM) * 0.5 + 0.5) * TN), 0, TN - 1),
  });
  const fromTP = (gx, gy) => ({
    x: ((gx + 0.5) / TN * 2 - 1) * world.halfM,
    y: ((gy + 0.5) / TN * 2 - 1) * world.halfM,
  });

  for (let gy = 0; gy < TN; gy++) {
    for (let gx = 0; gx < TN; gx++) {
      const wp = fromTP(gx, gy);
      const blocked = world.sampleWater(wp.x, wp.y) || world.sampleMed(wp.x, wp.y) > 0.08;
      heights[gy * TN + gx] = world.sampleElev(wp.x, wp.y) + (blocked ? 5000 : 0);
    }
  }

  // Exact TerraPath 6-neighbor fixed-diagonal triangle mesh
  const nbrs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]];
  const lines = [];

  for (const st of townStations) {
    const tA = centralHub.throats[0], tB = centralHub.throats[1];
    const hubThroat = Math.hypot(st.throat.x - tA.x, st.throat.y - tA.y) <= Math.hypot(st.throat.x - tB.x, st.throat.y - tB.y) ? tA : tB;
    const sG = toTP(st.throat), gG = toTP(hubThroat);
    const src = sG.gy * TN + sG.gx, dst = gG.gy * TN + gG.gx;

    const dist = new Float64Array(TN * TN).fill(Infinity);
    const prev = new Int32Array(TN * TN).fill(-1);
    const heap = new RailMinHeap();
    dist[src] = 0;
    heap.push({ id: src, f: 0 });

    while (heap.size > 0) {
      const cur = heap.pop();
      const u = cur.id;
      if (cur.f > dist[u] + 1e-9) continue;
      if (u === dst) break;
      const ux = u % TN, uy = (u - ux) / TN;
      const zu = heights[u];
      for (const [dx, dy] of nbrs) {
        const nx = ux + dx, ny = uy + dy;
        if (nx < 0 || nx >= TN || ny < 0 || ny >= TN) continue;
        const v = ny * TN + nx;
        const horiz = Math.hypot(dx, dy) * tCellM;
        const dz = Math.abs(heights[v] - zu);
        const gradePct = (dz / horiz) * 100;
        if (gradePct > 80) continue; // blocks +5000m Old Town & Water walls
        // TerraPath 'gentle' objective: heavily penalizes slope squared
        const edgeCost = horiz * (1.0 + 0.12 * gradePct * gradePct);
        const nd = dist[u] + edgeCost;
        if (nd < dist[v]) {
          dist[v] = nd;
          prev[v] = u;
          heap.push({ id: v, f: nd });
        }
      }
    }

    if (prev[dst] >= 0 || src === dst) {
      const pts = [];
      let u = dst;
      while (u >= 0) {
        const wp = fromTP(u % TN, Math.floor(u / TN));
        const z = world.sampleElev(wp.x, wp.y);
        pts.push({ x: wp.x, y: wp.y, z, groundZ: z, mode: 'grade' });
        u = prev[u];
      }
      pts.reverse();
      const met = computeRailLineMetrics(world, pts);
      lines.push({
        id: `tp_${st.campusId}`, fromStationId: st.id, toStationId: centralHub.id,
        campusName: st.campusName, resourceType: st.resourceType, category: st.category,
        connected: true, points: pts, ...met,
      });
    } else {
      lines.push({
        id: `tp_${st.campusId}`, fromStationId: st.id, toStationId: centralHub.id,
        campusName: st.campusName, resourceType: st.resourceType, category: st.category,
        connected: false, points: [], lengthKm: 0, bridgeKm: 0, tunnelKm: 0, maxGradePct: 0, oldTownViol: 0,
      });
    }
  }

  return {
    algo: 'terrapath',
    name: 'TerraPath 3D (6邻域三角网 gentle 限坡)',
    centralHub,
    townStations,
    lines,
    kpis: {
      connectedTowns: lines.filter(l => l.connected).length,
      totalTowns: townStations.length,
      totalRouteKm: +lines.reduce((s, l) => s + l.lengthKm, 0).toFixed(2),
      uniqueCorridorKm: +lines.reduce((s, l) => s + l.lengthKm, 0).toFixed(2),
      sharedTrunkRatioPct: 0,
      bridgeKm: 0,
      tunnelKm: 0,
      maxGradePct: +lines.reduce((m, l) => Math.max(m, l.maxGradePct), 0).toFixed(2),
      oldTownViolations: lines.reduce((s, l) => s + l.oldTownViol, 0),
    },
  };
}

// Post-process: strip terminal U-hooks near small stations and align station orientation to incoming track tangent
function alignStationsAndSmoothApproaches(res) {
  if (!res || !Array.isArray(res.lines) || !Array.isArray(res.townStations)) return res;
  const stById = new Map();
  res.townStations.forEach((st) => {
    stById.set(st.id || st.name, st);
  });

  for (const line of res.lines) {
    if (!line.connected || !line.points || line.points.length < 4) continue;
    const pts = line.points;
    const lastPt = pts[pts.length - 1];
    // Find nearest town station to line endpoint
    let bestSt = null, bestD = 180;
    for (const st of res.townStations) {
      const d = Math.hypot(st.x - lastPt.x, st.y - lastPt.y);
      if (d < bestD) { bestD = d; bestSt = st; }
    }
    if (!bestSt) continue;

    // 1. Walk back ~220m from station center to detect and remove any tight end-hook / side-loop
    let anchorIdx = pts.length - 2;
    let accDist = 0;
    for (let i = pts.length - 2; i >= 1; i--) {
      accDist += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      anchorIdx = i;
      if (accDist >= 220) break;
    }
    // Check if there is a nearer point slightly earlier (indicating a hook/loop around the station)
    let cutIdx = anchorIdx;
    const pAnchor = pts[anchorIdx];
    const dAnchor = Math.hypot(bestSt.x - pAnchor.x, bestSt.y - pAnchor.y);
    for (let i = Math.max(1, anchorIdx - 6); i < pts.length - 2; i++) {
      const di = Math.hypot(bestSt.x - pts[i].x, bestSt.y - pts[i].y);
      if (di < dAnchor * 0.82 && di > 85) {
        cutIdx = i;
        break;
      }
    }

    // 2. Build a smooth, tangent-continuous final approach curve into the station center
    const pStart = pts[cutIdx];
    const pPrev = pts[Math.max(0, cutIdx - 1)];
    const t0x = pStart.x - pPrev.x, t0y = pStart.y - pPrev.y;
    const t0L = Math.hypot(t0x, t0y) || 1;
    const u0x = t0x / t0L, u0y = t0y / t0L;

    const toStX = bestSt.x - pStart.x, toStY = bestSt.y - pStart.y;
    const chord = Math.hypot(toStX, toStY) || 1;
    const uEndX = toStX / chord, uEndY = toStY / chord;

    // Blend approach tangent smoothly so station aligns naturally with incoming line (zero 90° side-slam!)
    const bx = u0x * 0.25 + uEndX * 0.75;
    const by = u0y * 0.25 + uEndY * 0.75;
    const bL = Math.hypot(bx, by) || 1;
    const endTx = bx / bL, endTy = by / bL;

    const handle = Math.min(chord * 0.38, 95);
    const c1x = pStart.x + u0x * handle;
    const c1y = pStart.y + u0y * handle;
    const c2x = bestSt.x - endTx * handle;
    const c2y = bestSt.y - endTy * handle;

    const smoothTail = [];
    const steps = 10;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, omt = 1 - t;
      const x = omt*omt*omt*pStart.x + 3*omt*omt*t*c1x + 3*omt*t*t*c2x + t*t*t*bestSt.x;
      const y = omt*omt*omt*pStart.y + 3*omt*omt*t*c1y + 3*omt*t*t*c2y + t*t*t*bestSt.y;
      smoothTail.push({
        x, y,
        z: bestSt.z || pStart.z || 10,
        groundZ: bestSt.z || pStart.groundZ || 10,
        mode: 'ground',
      });
    }
    line.points = pts.slice(0, cutIdx + 1).concat(smoothTail);

    // 3. Rotate the small station platform to strictly match the final incoming track tangent (0° misalignment)
    bestSt.angle = Math.atan2(endTy, endTx);
  }
  return res;
}

// Unified dispatcher for active railway algorithms (BCB_3DHA, OpenTTD, Hybrid A*)
function runRailAlgoById(algoId, world, opts) {
  let res;
  if (algoId === 'openttd') res = runResourceRailOpenTTD(world, opts);
  else if (algoId === 'hybrid_astar') res = runResourceRailHybridAStar(world, opts);
  else res = runResourceRailBCB3DHA(world, opts);
  return alignStationsAndSmoothApproaches(res);
}
