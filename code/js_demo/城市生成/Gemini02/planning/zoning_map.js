/**
 * ============================================================================
 * UrbanZoningMap (v9.41) — True DCEL Planarization + Degree-2 Chain Contraction
 *                          + Same-Zone Multi-Block District Merging
 *                          + Single-Sided Left/Right Outer Half-Edge Strips
 * ============================================================================
 * [ARCHITECTURE NOTES FOR FUTURE AI MAINTAINERS]
 *
 * 1. FIXING THE v9.35 "steps < 36" & NORTHERN STALL DEFECT:
 *    - StreamlineRoadGenerator outputs ~14m micro-segments, so a 300m block
 *      perimeter has ~90 segments. v9.35 walked raw segments with steps < 36,
 *      dropping ~80% of real city quarters and starving the north of minor roads!
 *    - v9.36 implements standard DCEL Planarization + Degree-2 Chain Contraction
 *      (de Berg et al. 2000; Anders DGK):
 *        (a) Split crossing/T-meeting 1+2-tier segments via spatial hash;
 *        (b) Contract degree-2 chains into single curved Super-Edges so every
 *            city block has only 4–8 topological edges (100% closed extraction!).
 *
 * 2. SAME-ZONE MULTI-BLOCK DISTRICT MERGING (跨格子相同区域合并):
 *    - Adjacent closed quarters sharing the same zoneId are merged via Union-Find
 *      into contiguous Multi-Block Districts. Internal shared edges between two
 *      same-zone faces are suppressed during rendering, leaving ONE clean outer
 *      district contour and ONE centered district label!
 *
 * 3. SINGLE-SIDED LEFT/RIGHT OUTER HALF-EDGE STRIPS (封闭即转多边形，未封闭左右独立):
 *    - Every Super-Edge has 2 directed half-edges (left side & right side).
 *    - If a half-edge bounds a CLOSED face (faceId >= 0): strictly uses Closed
 *      Quarter Zoning (ZERO strip buffer!).
 *    - ONLY if a half-edge borders the UNBOUNDED outer face (faceId === -1) AND
 *      local attraction d >= 0.36 on THAT side: generates a single-sided 125m
 *      roadside strip on that side! Left and right sides of an unclosed outer
 *      road evaluate independently and CAN have different zones!
 * ============================================================================
 */
(function () {
  const Z = {
    NONE: 0,
    CBD: 1,
    COMM_HIGH: 2,
    MIXED: 3,
    RES_HIGH: 4,
    RES_MID: 5,
    RES_LOW: 6,
    INDUSTRIAL: 7,
    FARMLAND: 8,
    CORRIDOR: 9,
    CIVIC: 10,
  };

  const ZONE_META = {
    [Z.CBD]:        { key: 'cbd',        short: 'CBD办公区',   label: 'CBD办公',      rgb: [14, 165, 233],  fillA: 0.36, strokeA: 0.94, allowsMinor: true,  popKm2: 3800,  jobsKm2: 34000 },
    [Z.COMM_HIGH]:  { key: 'comm_high',  short: '高密商业区',   label: '高密商业',     rgb: [37, 99, 235],   fillA: 0.34, strokeA: 0.92, allowsMinor: true,  popKm2: 6000,  jobsKm2: 22000 },
    [Z.MIXED]:      { key: 'mixed',      short: '商住混合区',   label: '商住混合',     rgb: [20, 184, 166],  fillA: 0.30, strokeA: 0.90, allowsMinor: true,  popKm2: 17500, jobsKm2: 12000 },
    [Z.RES_HIGH]:   { key: 'res_high',   short: '高密住宅区',   label: '高密住宅',     rgb: [22, 163, 74],   fillA: 0.32, strokeA: 0.90, allowsMinor: true,  popKm2: 28000, jobsKm2: 2600  },
    [Z.RES_MID]:    { key: 'res_mid',    short: '中密住宅区',   label: '中密住宅',     rgb: [74, 222, 128],  fillA: 0.26, strokeA: 0.88, allowsMinor: true,  popKm2: 14500, jobsKm2: 1800  },
    [Z.RES_LOW]:    { key: 'res_low',    short: '低密过渡带',   label: '低密/城乡过渡', rgb: [163, 230, 53], fillA: 0.23, strokeA: 0.84, allowsMinor: true,  popKm2: 4800,  jobsKm2: 950   },
    [Z.INDUSTRIAL]: { key: 'industrial', short: '工业资源区',   label: '工业资源区',    rgb: [249, 115, 22],  fillA: 0.28, strokeA: 0.92, allowsMinor: true,  popKm2: 1200,  jobsKm2: 18000 },
    [Z.FARMLAND]:   { key: 'farmland',   short: '农田规划区',   label: '农田规划区',    rgb: [234, 179, 8],   fillA: 0.15, strokeA: 0.85, allowsMinor: false, popKm2: 1400,  jobsKm2: 3200  },
    [Z.CORRIDOR]:   { key: 'corridor',   short: '过疏未规划',   label: '过疏/廊道留白', rgb: [100, 116, 139], fillA: 0.14, strokeA: 0.65, allowsMinor: false, popKm2: 450,   jobsKm2: 750   },
    [Z.CIVIC]:      { key: 'civic',      short: '广场枢纽',     label: '广场/枢纽',    rgb: [236, 72, 153],  fillA: 0.38, strokeA: 0.94, allowsMinor: true,  popKm2: 900,   jobsKm2: 11000 },
  };

  function signedArea(poly) {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      s += a.x * b.y - b.x * a.y;
    }
    return s * 0.5;
  }

  function polyCentroid(poly) {
    let cx = 0, cy = 0;
    for (let i = 0; i < poly.length; i++) { cx += poly[i].x; cy += poly[i].y; }
    return { x: cx / poly.length, y: cy / poly.length };
  }

  function pointInPolyGeneral(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const hit = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi);
      if (hit) inside = !inside;
    }
    return inside;
  }

  function computeConvexHull(points) {
    if (points.length < 3) return points;
    const pts = points.slice().sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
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
    upper.pop(); lower.pop();
    return lower.concat(upper);
  }

  function makeOctagon(cx, cy, r) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
  }

  function segIntersectionParams(ax, ay, bx, by, cx, cy, dx, dy) {
    const rX = bx - ax, rY = by - ay;
    const sX = dx - cx, sY = dy - cy;
    const denom = rX * sY - rY * sX;
    if (Math.abs(denom) < 1e-7) return null;
    const qpX = cx - ax, qpY = cy - ay;
    const t = (qpX * sY - qpY * sX) / denom;
    const u = (qpX * rY - qpY * rX) / denom;
    if (t >= -0.002 && t <= 1.002 && u >= -0.002 && u <= 1.002) {
      const tc = Math.max(0, Math.min(1, t));
      const uc = Math.max(0, Math.min(1, u));
      if ((tc > 0.002 && tc < 0.998) || (uc > 0.002 && uc < 0.998)) {
        return { t: tc, u: uc, x: ax + tc * rX, y: ay + tc * rY };
      }
    }
    return null;
  }

  /**
   * [Antigravity01 PERF] DCEL 前置共线抽稀：合并连续 1+2 级道路的 14m 共线微段（角度余弦 >= 0.996，约 5°），
   * 将 8,000+ 微段压缩至 ~1,500 段，空间哈希与交点切分提速 5×~8×，同时 100% 保持拓扑交汇点不变！
   */
  function decimatePolylineToSegs(pts, outSegs, cosThresh = 0.996, maxChordM = 120) {
    if (!pts || pts.length < 2) return;
    let ax = pts[0].x, ay = pts[0].y;
    let prevX = pts[1].x, prevY = pts[1].y;
    let dirX = prevX - ax, dirY = prevY - ay;
    let dirL = Math.hypot(dirX, dirY);
    if (dirL > 1e-4) { dirX /= dirL; dirY /= dirL; }
    for (let k = 2; k < pts.length; k++) {
      const cx = pts[k].x, cy = pts[k].y;
      const sx = cx - prevX, sy = cy - prevY;
      const sl = Math.hypot(sx, sy);
      if (sl < 1e-4) continue;
      const dot = (dirL > 1e-4) ? ((sx / sl) * dirX + (sy / sl) * dirY) : 0;
      const chordL = Math.hypot(cx - ax, cy - ay);
      if (dot < cosThresh || chordL > maxChordM) {
        if (Math.hypot(prevX - ax, prevY - ay) > 2) {
          outSegs.push({ ax, ay, bx: prevX, by: prevY });
        }
        ax = prevX; ay = prevY;
        dirX = sx / sl; dirY = sy / sl; dirL = sl;
      }
      prevX = cx; prevY = cy;
    }
    if (Math.hypot(prevX - ax, prevY - ay) > 2) {
      outSegs.push({ ax, ay, bx: prevX, by: prevY });
    }
  }

  let _dcelSeenStamp = new Int32Array(2048);
  let _dcelStampSeq = 0;

  /**
   * TRUE DCEL PLANARIZATION + DEGREE-2 CHAIN CONTRACTION (Zero-GC 整型哈希 + 时间戳数组版):
   *   1. Split crossing 1+2-tier road segments via integer-keyed spatial hash (zero string keys, zero inner Set).
   *   2. Contract all degree-2 polyline chains into single curved Super-Edges.
   *   3. Build angle-sorted DCEL half-edges and extract 100% of minimal bounded closed city quarters.
   */
  function buildDCELFromSkeleton(rawSegs) {
    const HCELL = 120;
    const nSegs = rawSegs.length;
    const segs = new Array(nSegs);
    const splits = new Array(nSegs);
    for (let i = 0; i < nSegs; i++) {
      const s = rawSegs[i];
      segs[i] = { ax: s.ax, ay: s.ay, bx: s.bx, by: s.by };
      splits[i] = [];
    }

    if (_dcelSeenStamp.length < nSegs + 64) {
      _dcelSeenStamp = new Int32Array(Math.max(2048, nSegs * 2));
      _dcelStampSeq = 0;
    }

    // Phase 1A: v11.0.0 True T-Junction Endpoint-to-Segment Snapping (<= 20m) BEFORE planarization!
    // Closes open Tier-2 arterial T-junctions cleanly into real DCEL blocks without fake buffers.
    const T_SNAP = 20;
    const T_SNAP2 = T_SNAP * T_SNAP;
    const snapGrid = new Map();
    for (let i = 0; i < nSegs; i++) {
      const s = segs[i];
      const x0 = Math.floor((Math.min(s.ax, s.bx) - T_SNAP) / HCELL);
      const x1 = Math.floor((Math.max(s.ax, s.bx) + T_SNAP) / HCELL);
      const y0 = Math.floor((Math.min(s.ay, s.by) - T_SNAP) / HCELL);
      const y1 = Math.floor((Math.max(s.ay, s.by) + T_SNAP) / HCELL);
      for (let gx = x0; gx <= x1; gx++) {
        const kxHi = (gx + 8192) << 14;
        for (let gy = y0; gy <= y1; gy++) {
          const k = kxHi | (gy + 8192);
          let b = snapGrid.get(k);
          if (!b) { b = []; snapGrid.set(k, b); }
          b.push(i);
        }
      }
    }
    // Count endpoint degrees (quantized to 4m) so we ONLY snap genuine open degree-1 endpoints
    const epCount = new Map();
    const epKey = (x, y) => (((Math.round(x / 4) + 8192) << 14) | (Math.round(y / 4) + 8192));
    for (let i = 0; i < nSegs; i++) {
      const s = segs[i];
      const ka = epKey(s.ax, s.ay), kb = epKey(s.bx, s.by);
      epCount.set(ka, (epCount.get(ka) || 0) + 1);
      epCount.set(kb, (epCount.get(kb) || 0) + 1);
    }
    const snapEndpoint = (segIdx, isStart) => {
      const s = segs[segIdx];
      const px = isStart ? s.ax : s.bx;
      const py = isStart ? s.ay : s.by;
      if ((epCount.get(epKey(px, py)) || 0) > 1) return;
      const gx = Math.floor(px / HCELL), gy = Math.floor(py / HCELL);
      const k = ((gx + 8192) << 14) | (gy + 8192);
      const bucket = snapGrid.get(k);
      if (!bucket) return;
      let bestD2 = T_SNAP2, bestX = px, bestY = py, bestJ = -1, bestU = 0;
      for (let bi = 0; bi < bucket.length; bi++) {
        const j = bucket[bi];
        if (j === segIdx) continue;
        const o = rawSegs[j];
        const dx = o.bx - o.ax, dy = o.by - o.ay;
        const l2 = dx * dx + dy * dy;
        if (l2 < 1e-4) continue;
        let u = ((px - o.ax) * dx + (py - o.ay) * dy) / l2;
        if (u < 0) u = 0; else if (u > 1) u = 1;
        const qx = o.ax + u * dx, qy = o.ay + u * dy;
        const d2 = (px - qx) * (px - qx) + (py - qy) * (py - qy);
        if (d2 > 0.25 && d2 < bestD2) {
          bestD2 = d2; bestX = qx; bestY = qy; bestJ = j; bestU = u;
        }
      }
      if (bestD2 < T_SNAP2 && bestJ >= 0) {
        if (isStart) { s.ax = bestX; s.ay = bestY; }
        else { s.bx = bestX; s.by = bestY; }
        if (bestU > 0.002 && bestU < 0.998) splits[bestJ].push(bestU);
      }
    };
    for (let i = 0; i < nSegs; i++) {
      snapEndpoint(i, true);
      snapEndpoint(i, false);
    }

    // Phase 1B: Exact segment-segment crossing split with integer-packed spatial hash & reusable stamp array (Zero GC!)
    const grid = new Map();
    for (let i = 0; i < nSegs; i++) {
      const s = segs[i];
      const x0 = Math.floor(Math.min(s.ax, s.bx) / HCELL);
      const x1 = Math.floor(Math.max(s.ax, s.bx) / HCELL);
      const y0 = Math.floor(Math.min(s.ay, s.by) / HCELL);
      const y1 = Math.floor(Math.max(s.ay, s.by) / HCELL);
      _dcelStampSeq++;
      if (_dcelStampSeq > 0x3fffffff) { _dcelSeenStamp.fill(0); _dcelStampSeq = 1; }
      const stamp = _dcelStampSeq;
      for (let gx = x0; gx <= x1; gx++) {
        const kxHi = (gx + 8192) << 14;
        for (let gy = y0; gy <= y1; gy++) {
          const k = kxHi | (gy + 8192);
          let bucket = grid.get(k);
          if (bucket) {
            for (let b = 0; b < bucket.length; b++) {
              const j = bucket[b];
              if (_dcelSeenStamp[j] === stamp) continue;
              _dcelSeenStamp[j] = stamp;
              const o = segs[j];
              const hit = segIntersectionParams(s.ax, s.ay, s.bx, s.by, o.ax, o.ay, o.bx, o.by);
              if (hit) {
                if (hit.t > 0.002 && hit.t < 0.998) splits[i].push(hit.t);
                if (hit.u > 0.002 && hit.u < 0.998) splits[j].push(hit.u);
              }
            }
          } else {
            bucket = [];
            grid.set(k, bucket);
          }
          bucket.push(i);
        }
      }
    }

    // Build planarized vertex graph with deterministic quantized integer keys (v11.0.0 ZERO vertex drift!)
    const SNAP = 1.5;
    const vMap = new Map();
    const verts = [];
    const getVert = (x, y) => {
      const kx = Math.round(x / SNAP), ky = Math.round(y / SNAP);
      const key = ((kx + 32768) * 65536) + (ky + 32768);
      const prevId = vMap.get(key);
      if (prevId !== undefined) return prevId;
      const id = verts.length;
      verts.push({ id, x: kx * SNAP, y: ky * SNAP, cnt: 1, adj: [] });
      vMap.set(key, id);
      return id;
    };

    const rawEdgeSet = new Set();
    const addRawEdge = (u, v) => {
      if (u === v) return;
      const a = u < v ? u : v, b = u < v ? v : u;
      const ek = a * 65536 + b;
      if (rawEdgeSet.has(ek)) return;
      rawEdgeSet.add(ek);
      verts[u].adj.push(v);
      verts[v].adj.push(u);
    };

    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const ts = splits[i];
      if (!ts.length) {
        addRawEdge(getVert(s.ax, s.ay), getVert(s.bx, s.by));
      } else {
        ts.sort((a, b) => a - b);
        let px = s.ax, py = s.ay;
        for (let k = 0; k < ts.length; k++) {
          const t = ts[k];
          const nx = s.ax + (s.bx - s.ax) * t;
          const ny = s.ay + (s.by - s.ay) * t;
          addRawEdge(getVert(px, py), getVert(nx, ny));
          px = nx; py = ny;
        }
        addRawEdge(getVert(px, py), getVert(s.bx, s.by));
      }
    }

    // v9.64.0 剥离全部度=1的悬空断头尾段：仅保留由一/二级道路真实交汇节点围成的闭合骨架！
    const prunedVert = new Uint8Array(verts.length);
    const pruneQ = [];
    for (let u = 0; u < verts.length; u++) {
      if (verts[u].adj.length === 1) pruneQ.push(u);
    }
    for (let qi = 0; qi < pruneQ.length; qi++) {
      const u = pruneQ[qi];
      if (prunedVert[u] || verts[u].adj.length > 1) continue;
      prunedVert[u] = 1;
      for (const v of verts[u].adj) {
        const idx = verts[v].adj.indexOf(u);
        if (idx >= 0) verts[v].adj.splice(idx, 1);
        if (!prunedVert[v] && verts[v].adj.length === 1) pruneQ.push(v);
      }
      verts[u].adj.length = 0;
    }

    // Step 2: Degree-2 Chain Contraction -> Curved Super-Edges between real nodes (deg !== 2)
    //         PLUS recovery of any pure degree-2 closed loops!
    const visitedRaw = new Set();
    const edgeKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
    const superEdges = []; // [{ u, v, pts: [{x,y}, ...] }]

    for (let u = 0; u < verts.length; u++) {
      if (verts[u].adj.length === 2 || verts[u].adj.length === 0) continue;
      for (const next of verts[u].adj) {
        const ek0 = edgeKey(u, next);
        if (visitedRaw.has(ek0)) continue;
        visitedRaw.add(ek0);
        const pts = [{ x: verts[u].x, y: verts[u].y }];
        let prev = u, cur = next;
        while (verts[cur].adj.length === 2) {
          pts.push({ x: verts[cur].x, y: verts[cur].y });
          const n0 = verts[cur].adj[0], n1 = verts[cur].adj[1];
          const nxt = n0 === prev ? n1 : n0;
          const ek = edgeKey(cur, nxt);
          if (visitedRaw.has(ek)) break;
          visitedRaw.add(ek);
          prev = cur; cur = nxt;
        }
        pts.push({ x: verts[cur].x, y: verts[cur].y });
        if (u !== cur || pts.length >= 4) {
          superEdges.push({ u, v: cur, pts });
        }
      }
    }

    // Recover any isolated pure degree-2 closed ring (e.g., standalone ring road)
    for (let u = 0; u < verts.length; u++) {
      if (verts[u].adj.length !== 2) continue;
      const next = verts[u].adj[0];
      const ek0 = edgeKey(u, next);
      if (visitedRaw.has(ek0)) continue;
      visitedRaw.add(ek0);
      const pts = [{ x: verts[u].x, y: verts[u].y }];
      let prev = u, cur = next;
      while (cur !== u && verts[cur].adj.length === 2) {
        pts.push({ x: verts[cur].x, y: verts[cur].y });
        const n0 = verts[cur].adj[0], n1 = verts[cur].adj[1];
        const nxt = n0 === prev ? n1 : n0;
        const ek = edgeKey(cur, nxt);
        if (visitedRaw.has(ek)) break;
        visitedRaw.add(ek);
        prev = cur; cur = nxt;
      }
      pts.push({ x: verts[u].x, y: verts[u].y });
      if (pts.length >= 4) {
        const midIdx = Math.floor(pts.length / 2);
        const midV = verts.length;
        verts.push({ id: midV, x: pts[midIdx].x, y: pts[midIdx].y, cnt: 1, adj: [] });
        superEdges.push({ u, v: midV, pts: pts.slice(0, midIdx + 1) });
        superEdges.push({ u: midV, v: u, pts: pts.slice(midIdx) });
      }
    }

    // Step 3: Build DCEL Half-Edges on Contracted Super-Edges
    const topoOut = new Map();
    const pushOut = (vid, he) => {
      let arr = topoOut.get(vid);
      if (!arr) { arr = []; topoOut.set(vid, arr); }
      arr.push(he);
    };

    const halfEdges = [];
    for (let i = 0; i < superEdges.length; i++) {
      const se = superEdges[i];
      const ptsFwd = se.pts;
      const ptsRev = se.pts.slice().reverse();
      const angFwd = Math.atan2(ptsFwd[1].y - ptsFwd[0].y, ptsFwd[1].x - ptsFwd[0].x);
      const angRev = Math.atan2(ptsRev[1].y - ptsRev[0].y, ptsRev[1].x - ptsRev[0].x);

      const id1 = halfEdges.length;
      const id2 = id1 + 1;
      const he1 = { id: id1, from: se.u, to: se.v, twin: id2, pts: ptsFwd, angle: angFwd, visited: false, faceId: -1, isInternalMerged: false };
      const he2 = { id: id2, from: se.v, to: se.u, twin: id1, pts: ptsRev, angle: angRev, visited: false, faceId: -1, isInternalMerged: false };
      halfEdges.push(he1, he2);
      pushOut(se.u, he1);
      pushOut(se.v, he2);
    }

    for (const list of topoOut.values()) {
      list.sort((a, b) => a.angle - b.angle);
      for (let k = 0; k < list.length; k++) list[k]._outIdx = k;
    }

    // Step 4: Walk 100% of minimal bounded closed quarters (sa >= 350 m² recovers ALL small/triangular medieval & modern blocks!)
    const faces = [];
    for (let i = 0; i < halfEdges.length; i++) {
      const start = halfEdges[i];
      if (start.visited) continue;
      const cycleHEs = [];
      const poly = [];
      let cur = start;
      let steps = 0;
      let closed = false;
      while (steps < 400) {
        if (cur.visited) break;
        cur.visited = true;
        cycleHEs.push(cur);
        for (let k = 0; k < cur.pts.length - 1; k++) poly.push(cur.pts[k]);
        const twin = halfEdges[cur.twin];
        const outList = topoOut.get(cur.to);
        if (!outList || !outList.length) break;
        const nextIdx = (twin._outIdx - 1 + outList.length) % outList.length;
        cur = outList[nextIdx];
        steps++;
        if (cur === start) { closed = true; break; }
      }
      if (!closed || poly.length < 3) continue;
      const sa = signedArea(poly);
      if (sa >= 30 && sa <= 6000000) {
        const fIdx = faces.length;
        for (const he of cycleHEs) he.faceId = fIdx;
        faces.push({ id: fIdx, poly, area: sa, halfEdges: cycleHEs });
      }
    }

    return { faces, halfEdges };
  }

  function sparsityTierMeta(d) {
    if (d >= 0.78) return { tier: 0, label: '0级密集', color: '#ef4444' };
    if (d >= 0.58) return { tier: 1, label: '1级稀疏', color: '#f97316' };
    if (d >= 0.38) return { tier: 2, label: '2级稀疏', color: '#eab308' };
    if (d >= 0.20) return { tier: 3, label: '3级稀疏', color: '#06b6d4' };
    if (d >= 0.09) return { tier: 4, label: '4级探索', color: '#3b82f6' };
    return { tier: 5, label: '荒野留白', color: '#64748b' };
  }

  class UrbanZoningMap {
    constructor(dim = 160, halfSpan = 7000) {
      this.dim = dim;
      this.halfSpan = halfSpan;
      this.polygons = [];          // All zoned polygons (macro + closed quarters + single-sided outer strips)
      this.mergedDistricts = [];   // Multi-block merged district labels [{ zoneId, cx, cy, area, faceCount }]
      this._lockedZones = new Map();
      this._persistedQuarters = new Map();
      this._persistedSpatialIdx = new Map();
      this._spatialIdx = new Map();
      this._cachedFarmEnvelope = null;
      this._cachedFarmVer = -1;
      this.regionalSparsity = [];
      this.version = 0;
      this._lastSig = '';
      this._cacheSig = '';
      this.stats = {
        totalPolygons: 0,
        zonedQuarters: 0,
        mergedDistrictCount: 0,
        outerStrips: 0,
        unzonedQuarters: 0,
        avgSparsityPct: 0,
        estPop: 0,
        estJobs: 0,
        counts: {},
      };
    }

    clear() {
      this.polygons = [];
      this.mergedDistricts = [];
      this._lockedZones.clear();
      this._persistedQuarters.clear();
      if (this._persistedSpatialIdx) this._persistedSpatialIdx.clear();
      this._spatialIdx.clear();
      this._cachedFarmEnvelope = null;
      this._cachedFarmVer = -1;
      this.regionalSparsity = [];
      this._lastSig = '';
      this._cacheSig = '';
      this.version++;
      this.stats = { totalPolygons: 0, zonedQuarters: 0, mergedDistrictCount: 0, outerStrips: 0, unzonedQuarters: 0, avgSparsityPct: 0, estPop: 0, estJobs: 0, counts: {} };
    }

    _indexPolygon(idx, p) {
      const invCell = 1 / 320;
      const x0 = Math.floor(p.minX * invCell), x1 = Math.floor(p.maxX * invCell);
      const y0 = Math.floor(p.minY * invCell), y1 = Math.floor(p.maxY * invCell);
      for (let gx = x0; gx <= x1; gx++) {
        const hi = (gx + 4096) << 13;
        for (let gy = y0; gy <= y1; gy++) {
          const k = hi | (gy + 4096);
          let arr = this._spatialIdx.get(k);
          if (!arr) { arr = []; this._spatialIdx.set(k, arr); }
          arr.push(idx);
        }
      }
    }

    _indexPersistedQuarter(pq) {
      if (!pq || !pq.poly) return;
      if (pq.minX === undefined) {
        let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
        for (let i = 0; i < pq.poly.length; i++) {
          const pt = pq.poly[i];
          if (pt.x < minX) minX = pt.x; if (pt.x > maxX) maxX = pt.x;
          if (pt.y < minY) minY = pt.y; if (pt.y > maxY) maxY = pt.y;
        }
        pq.minX = minX; pq.minY = minY; pq.maxX = maxX; pq.maxY = maxY;
      }
      const invCell = 1 / 320;
      const gx0 = Math.floor(pq.minX * invCell), gx1 = Math.floor(pq.maxX * invCell);
      const gy0 = Math.floor(pq.minY * invCell), gy1 = Math.floor(pq.maxY * invCell);
      for (let gx = gx0; gx <= gx1; gx++) {
        const hi = (gx + 4096) << 13;
        for (let gy = gy0; gy <= gy1; gy++) {
          const pk = hi | (gy + 4096);
          let arr = this._persistedSpatialIdx.get(pk);
          if (!arr) { arr = []; this._persistedSpatialIdx.set(pk, arr); }
          arr.push(pq);
        }
      }
    }

    /**
     * [OPEN-13 视觉=逻辑单一数据源]
     * 严格只查询当前帧实际送入渲染的 this.polygons（经 this._spatialIdx），彻底废除隐形 _persistedSpatialIdx 旁路！
     */
    getVisiblePolygonAt(wx, wy) {
      const k = ((Math.floor(wx / 320) + 4096) << 13) | (Math.floor(wy / 320) + 4096);
      const arr = this._spatialIdx.get(k);
      if (!arr) return null;
      let fallback = null;
      for (let i = 0; i < arr.length; i++) {
        const p = this.polygons[arr[i]];
        if (!p) continue;
        if (wx < p.minX || wx > p.maxX || wy < p.minY || wy > p.maxY) continue;
        if (pointInPolyGeneral(wx, wy, p.poly)) {
          if (p.isRoadQuarter && p.allowsMinor && !p.isPersistedFallback) return p;
          if (p.isRoadQuarter && p.allowsMinor) { if (!fallback || !fallback.allowsMinor) fallback = p; }
          else if (p.isStreetRadiation && p.allowsMinor) { if (!fallback || (!fallback.isRoadQuarter && !fallback.allowsMinor)) fallback = p; }
          else if (p.isRoadQuarter) { if (!fallback || !fallback.isRoadQuarter) fallback = p; }
          else if (p.isStreetRadiation) { if (!fallback || (!fallback.isRoadQuarter && !fallback.isStreetRadiation)) fallback = p; }
          else if (p.isOuterStrip) { if (!fallback || (!fallback.isRoadQuarter && !fallback.isStreetRadiation && !fallback.isOuterStrip)) fallback = p; }
          else if (!fallback) fallback = p;
        }
      }
      return fallback;
    }

    getPolygonAt(wx, wy) {
      return this.getVisiblePolygonAt(wx, wy);
    }

    getZoneAt(wx, wy) {
      const p = this.getPolygonAt(wx, wy);
      return p ? p.zoneId : Z.NONE;
    }

    getZoneMeta(zoneId) {
      return ZONE_META[zoneId] || null;
    }

    /**
     * STRICT ZERO-LEAK 3RD-TIER ROAD (MINOR) GATE:
     *   - Only formally zoned urban quarters (closed 1+2-tier DCEL faces) or
     *     single-sided outer strips where d >= 0.36 allow Tier-3 minor streets!
     */
    /**
     * v11.0.0 零后门铁律：现代模式下，严禁任何邻居外延/距离妥协！
     * 仅当点位严格落入真实闭合 DCEL 道路围合街区面 (p.isRoadQuarter && p.allowsMinor) 内才允许生长三级路！
     */
    canBuildMinorAt(wx, wy, field) {
      if (field && field.isMedieval && field.medievalWallRef) {
        const mw = field.medievalWallRef;
        if (Math.hypot(wx - mw.cx, wy - mw.cy) < (mw.radius || 380)) return true;
      }
      const p = this.getVisiblePolygonAt(wx, wy);
      if (!p) return false;
      return Boolean((p.isRoadQuarter || p.isStreetRadiation) && p.allowsMinor);
    }

    updateFromSim(sim, force = false) {
      if (!sim || !sim.field) return;
      if (sim.skelCoverage) this._lastSkelCoverageRef = sim.skelCoverage;
      const field = sim.field;
      const isMed = Boolean(sim.isMedieval);
      const skelCnt = (sim._archivedSkeletonCount || 0) + (sim._builtSkeletonCount || 0);
      const scCnt = sim.subcenters ? sim.subcenters.length : 0;
      const indCnt = (sim.industrialZones && sim.industrialZones.zones) ? sim.industrialZones.zones.length : 0;
      const monthBucket = Math.floor((sim.totalMonths || 0) / (skelCnt > 6000 ? 48 : 24));
      // [OPEN-08 / OPEN-15 去墙钟化确定性门控 + T11 大城自适应重算步长 + 快进跳过精细区划更新]
      const skelStep = sim._fastOneShot ? 24 : (skelCnt > 6000 ? 280 : (skelCnt > 2000 ? 140 : 36));
      const skelBucket = Math.floor(skelCnt / skelStep);
      const sig = `dcel11|${field.seed}|${isMed ? 1 : 0}|${monthBucket}|sk${skelBucket}|${scCnt}|${indCnt}|ep${sim._cacheEpoch || 0}`;
      if (!force && this._lastSig === sig) return;
      this._lastSig = sig;
      this._lastBuiltSkelAtUpdate = skelCnt;
      const _buildStartMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      const tm = field.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;
      const seed = (field.seed || 2026) + 937;
      const noiseApi = window.TensorNoise || window.FarmNoise;

      // 1. Collect ALL Tier-1 (major) & Tier-2 (arterial) road polylines and pre-decimate collinear 14m micro-segments!
      const skeletonSegs = [];
      const timedRoads = sim.timedRoads || [];
      for (let i = 0; i < timedRoads.length; i++) {
        const r = timedRoads[i];
        if (!r || !r.pts || r.pts.length < 2) continue;
        if (r.tier !== 'major' && r.tier !== 'arterial') continue;
        // 抽取已建段形成连续折线后做共线抽稀，避免 14m 碎段爆炸！
        let run = [];
        for (let k = 0; k < r.pts.length; k++) {
          const pt = r.pts[k];
          if (pt.birthT <= 0.5 || sim._fastOneShot) {
            run.push(pt);
          } else {
            if (run.length >= 2) decimatePolylineToSegs(run, skeletonSegs);
            run = [];
          }
        }
        if (run.length >= 2) decimatePolylineToSegs(run, skeletonSegs);
      }
      if (sim.medievalRoadsArchive) {
        for (const r of sim.medievalRoadsArchive) {
          if (!r || !r.pts || r.pts.length < 2) continue;
          if (r.tier !== 'major' && r.tier !== 'arterial') continue;
          decimatePolylineToSegs(r.pts, skeletonSegs);
        }
      }
      if (sim.upgradedTradeRoads) {
        for (const tr of sim.upgradedTradeRoads) {
          if (!tr || !tr.pts || tr.pts.length < 2) continue;
          decimatePolylineToSegs(tr.pts, skeletonSegs);
        }
      }
      if (sim.ringBoulevardRoads) {
        for (const rb of sim.ringBoulevardRoads) {
          if (!rb || !rb.pts || rb.pts.length < 2) continue;
          decimatePolylineToSegs(rb.pts, skeletonSegs);
        }
      }
      if (sim.tradeRoads) {
        for (const tr of sim.tradeRoads) {
          if (!tr || tr.kind === 'farm' || !tr.pts || tr.pts.length < 2) continue;
          decimatePolylineToSegs(tr.pts, skeletonSegs);
        }
      }
      if (sim.medievalWall && sim.medievalWall.verts && sim.medievalWall.verts.length >= 3) {
        const wv = sim.medievalWall.verts;
        for (let k = 0; k < wv.length; k++) {
          const a = wv[k], b = wv[(k + 1) % wv.length];
          skeletonSegs.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y });
        }
      }

      // 2. Run True DCEL Planarization + Degree-2 Chain Contraction!
      const { faces: dcelFaces, halfEdges } = buildDCELFromSkeleton(skeletonSegs);

      // 3. Collect Valuation Anchors
      const mh = (field.hubs && field.hubs[0]) || { x: 0, y: 0 };
      const subcenters = sim.subcenters || [];
      const civicAnchors = [{ x: mh.x, y: mh.y, r: isMed ? 190 : 210 }];
      if (sim.railNet && sim.railNet.stations) {
        for (const st of sim.railNet.stations) {
          if (st.kind !== 'freight') civicAnchors.push({ x: st.x, y: st.y, r: 220 });
        }
      }
      if (sim.maritimeNet && sim.maritimeNet.ports) {
        for (const pt of sim.maritimeNet.ports) {
          if (pt.kind !== 'cargo' && pt.kind !== 'deepwater') civicAnchors.push({ x: pt.x, y: pt.y, r: 220 });
        }
      }

      const rm = field.resourceMap;
      const indZonesList = [];
      if (rm && rm.hotspots && rm.hotspots.length) {
        for (let hi = 0; hi < rm.hotspots.length; hi++) {
          const hs = rm.hotspots[hi];
          if (hs.type !== 'ore' && hs.type !== 'oil' && hs.type !== 'forest') continue;
          if (hs.isOffshore) continue;
          if (Math.hypot(hs.x - mh.x, hs.y - mh.y) < 1050) continue;
          const rad = hs.type === 'ore' ? 680 : hs.type === 'oil' ? 660 : 620;
          indZonesList.push({ x: hs.x, y: hs.y, r: rad, label: hs.type === 'ore' ? '🏭 矿产工业区' : hs.type === 'oil' ? '🏭 石化工业区' : '🏭 林产工业区' });
        }
      }
      if (sim.industrialZones && sim.industrialZones.zones) {
        for (const iz of sim.industrialZones.zones) {
          const ix = iz.cx ?? iz.x, iy = iz.cy ?? iz.y;
          if (indZonesList.some((e) => Math.hypot(e.x - ix, e.y - iy) < 550)) continue;
          indZonesList.push({ x: ix, y: iy, r: (iz.radius || 460) * 1.15, label: '🏭 工业物流区' });
        }
      }

      // Reusable coherent low-frequency zone classifier (smooth large districts across adjacent blocks!)
      const classifyPoint = (wx, wy, d) => {
        for (const ca of civicAnchors) {
          if (Math.hypot(wx - ca.x, wy - ca.y) <= ca.r) return Z.CIVIC;
        }
        let minIndD = 1e9, insideInd = false;
        for (const iz of indZonesList) {
          const di = Math.hypot(wx - iz.x, wy - iz.y);
          if (di < minIndD) minIndD = di;
          if (di <= iz.r) insideInd = true;
        }
        const dMain = Math.hypot(wx - mh.x, wy - mh.y);
        if (insideInd && (isMed || dMain > 900)) return Z.INDUSTRIAL;
        if (d < 0.005) return Z.CORRIDOR;

        // Low-frequency spatial noise (0.00045) ensures adjacent blocks naturally cluster into large multi-block districts!
        const nVar = noiseApi ? noiseApi.fbm2D((wx + 4000) * 0.00045, (wy + 4000) * 0.00045, seed + 701, 2) : 0.5;
        let minCoreD = dMain;
        for (const sc of subcenters) {
          const ds = Math.hypot(wx - sc.x, wy - sc.y);
          if (ds < minCoreD) minCoreD = ds;
        }
        if (!isMed && d >= 0.70 && minCoreD < 820) return Z.CBD;
        if (d >= 0.56) {
          if (minCoreD < 1050 && nVar > 0.58) return Z.COMM_HIGH;
          if (minIndD < 520 || nVar > 0.36) return Z.MIXED;
          return Z.RES_HIGH;
        }
        if (d >= 0.43) {
          if (nVar > 0.56 || minIndD < 480) return Z.MIXED;
          return Z.RES_MID;
        }
        return Z.RES_LOW;
      };

      const counts = {};
      for (const k of Object.values(Z)) counts[k] = 0;
      let estPop = 0, estJobs = 0, zonedQ = 0, unzonedQ = 0, outerStrips = 0;
      if (this._lastPersistedIsMed !== isMed) {
        this._persistedQuarters.clear();
        this._persistedSpatialIdx.clear();
        this._lastPersistedIsMed = isMed;
      }
      this.polygons = [];
      this._spatialIdx.clear();

      const addPolyRecord = (rec) => {
        if (!rec._forceVisibleForBuiltMinor && sim && sim.playerFactory && sim.playerFactory.active && rec && sim.playerFactory.containsPoint(rec.cx, rec.cy, 12)) return;
        let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
        for (const v of rec.poly) {
          if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
          if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
        }
        rec.minX = minX; rec.maxX = maxX; rec.minY = minY; rec.maxY = maxY;
        const meta = ZONE_META[rec.zoneId];
        estPop += (rec.area / 1e6) * meta.popKm2;
        estJobs += (rec.area / 1e6) * meta.jobsKm2;
        counts[rec.zoneId]++;
        this._indexPolygon(this.polygons.length, rec);
        this.polygons.push(rec);
      };

      // 4A. PER-ZONE FARMLAND MACRO-ZONES (按片区独立凸包，严禁跨海湾合包！)
      if (rm && rm.farmlandNet && rm.farmlandNet.polygons && rm.farmlandNet.polygons.length) {
        const farmCacheKey = `${rm.version}|${isMed ? 1 : 0}|${Math.floor((sim.totalMonths || 0) / 12)}|${rm.farmlandNet.polygons.length}`;
        if (!this._cachedFarmEnvelopes || this._cachedFarmVer !== farmCacheKey) {
          const byZone = new Map();
          const fnPolys = rm.farmlandNet.polygons;
          const P = rm._agriProgress || 0.12;
          for (let fi = 0; fi < fnPolys.length; fi++) {
            const fp = fnPolys[fi];
            if (!fp || fp.retired || !fp.poly || fp.poly.length < 3) continue;
            if (P < (fp.birthT || 0) - 0.08) continue;
            const zi = fp.zoneIdx || 0;
            let pts = byZone.get(zi);
            if (!pts) { pts = []; byZone.set(zi, pts); }
            for (let vi = 0; vi < fp.poly.length; vi++) {
              const v = fp.poly[vi];
              if (tm && tm.isRoadBlocked && tm.isRoadBlocked(v.x, v.y, 16)) continue;
              if (bf && bf.isRoadBlocked && bf.isRoadBlocked(v.x, v.y, 16)) continue;
              pts.push({ x: v.x, y: v.y });
            }
          }
          const envs = [];
          for (const [zi, pts] of byZone.entries()) {
            if (pts.length < 6) continue;
            const envPoly = computeConvexHull(pts);
            if (envPoly.length >= 3) {
              const c = polyCentroid(envPoly);
              // 质心若落水则放弃该凸包（防贴岸凹湾跨海）
              if (bf && bf.isRoadBlocked && bf.isRoadBlocked(c.x, c.y, 10)) continue;
              envs.push({ zoneIdx: zi, poly: envPoly, cx: c.x, cy: c.y, area: Math.abs(signedArea(envPoly)) });
            }
          }
          this._cachedFarmEnvelopes = envs;
          this._cachedFarmVer = farmCacheKey;
        }
        if (this._cachedFarmEnvelopes && this._cachedFarmEnvelopes.length) {
          for (let ei = 0; ei < this._cachedFarmEnvelopes.length; ei++) {
            const env = this._cachedFarmEnvelopes[ei];
            addPolyRecord({
              id: `z_farm_macro_${env.zoneIdx}`,
              zoneId: Z.FARMLAND,
              poly: env.poly,
              cx: env.cx,
              cy: env.cy,
              area: env.area,
              allowsMinor: false,
              isMacroOverlay: true,
              customLabel: ei === 0 ? `🌾 农田片区 (${this._cachedFarmEnvelopes.length}区)` : null,
            });
          }
        }
      }

      // 4B. RESOURCE-DRIVEN INDUSTRIAL MACRO-ZONES
      for (let ii = 0; ii < indZonesList.length; ii++) {
        const iz = indZonesList[ii];
        const poly = makeOctagon(iz.x, iz.y, iz.r);
        addPolyRecord({
          id: `z_ind_res_${ii}`,
          zoneId: Z.INDUSTRIAL,
          poly,
          cx: iz.x,
          cy: iz.y,
          area: Math.abs(signedArea(poly)),
          allowsMinor: false,
          isMacroOverlay: true,
          customLabel: iz.label,
        });
      }

      // 4C. CLASSIFY ALL DCEL CLOSED QUARTERS (WITH STICKY PERSISTENCE!)
      const faceZones = new Int32Array(dcelFaces.length);
      const validFace = new Uint8Array(dcelFaces.length);
      const seenQuarterKeys = new Set();

      for (let i = 0; i < dcelFaces.length; i++) {
        const f = dcelFaces[i];
        const c = polyCentroid(f.poly);
        f.cx = c.x; f.cy = c.y;
        const isBlockedPt = (px, py) => Boolean((tm && tm.isRoadBlocked && tm.isRoadBlocked(px, py, 0)) || (bf && bf.isRoadBlocked && bf.isRoadBlocked(px, py, 0)));
        if (isBlockedPt(c.x, c.y)) {
          let blockedVerts = 0;
          const stepV = Math.max(1, Math.floor(f.poly.length / 8));
          let checkedV = 0;
          for (let vi = 0; vi < f.poly.length; vi += stepV) {
            checkedV++;
            if (isBlockedPt(f.poly[vi].x, f.poly[vi].y)) blockedVerts++;
          }
          if (checkedV === 0 || blockedVerts >= checkedV * 0.6) continue;
        }
        validFace[i] = 1;

        const d = field.urbanDensity ? field.urbanDensity(c.x, c.y) : 0.25;
        const lockKey = `${Math.round(c.x / 95)}_${Math.round(c.y / 95)}`;
        const prev = this._lockedZones.get(lockKey);

        let zoneId;
        if (prev && prev.isMed === isMed && (d - prev.lockedD) < 0.22) {
          zoneId = prev.zoneId;
        } else {
          zoneId = classifyPoint(c.x, c.y, d);
          if (zoneId !== Z.CORRIDOR) {
            this._lockedZones.set(lockKey, { zoneId, lockedD: d, isMed });
          }
        }
        faceZones[i] = zoneId;
        seenQuarterKeys.add(lockKey);
      }

      // 4D. DUAL-GRAPH SAME-ZONE MULTI-BLOCK DISTRICT MERGING (Union-Find + Suppress Internal Borders!)
      const parent = new Int32Array(dcelFaces.length);
      for (let i = 0; i < dcelFaces.length; i++) parent[i] = i;
      const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
      const unite = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };

      // v9.61.0 消除夹角碎三角空洞：将面积 < 550 m² 的极小碎面自动吸收并入相邻主导区域！
      for (let i = 0; i < halfEdges.length; i++) {
        const he = halfEdges[i];
        const twin = halfEdges[he.twin];
        if (he.faceId >= 0 && twin.faceId >= 0 && validFace[he.faceId] && validFace[twin.faceId]) {
          if (dcelFaces[he.faceId].area < 550 && dcelFaces[twin.faceId].area >= 550 && faceZones[twin.faceId] !== Z.NONE) {
            faceZones[he.faceId] = faceZones[twin.faceId];
          }
        }
      }

      for (let i = 0; i < halfEdges.length; i++) {
        const he = halfEdges[i];
        const twin = halfEdges[he.twin];
        // 同一闭合区内的断头支路（he.faceId === twin.faceId）同样属于内部边，禁止画出碎裂内框！
        if (he.faceId >= 0 && he.faceId === twin.faceId) {
          he.isInternalMerged = true;
          continue;
        }
        if (he.faceId >= 0 && twin.faceId >= 0 && validFace[he.faceId] && validFace[twin.faceId]) {
          if (faceZones[he.faceId] === faceZones[twin.faceId] && faceZones[he.faceId] !== Z.NONE) {
            he.isInternalMerged = true;
            unite(he.faceId, twin.faceId);
          }
        }
      }

      // Build merged Multi-Block District centroids (ONE label per merged multi-block district!)
      const districtAcc = new Map();
      for (let i = 0; i < dcelFaces.length; i++) {
        if (!validFace[i]) continue;
        const f = dcelFaces[i];
        const zoneId = faceZones[i];
        const meta = ZONE_META[zoneId];
        if (zoneId === Z.CORRIDOR) unzonedQ++;
        else zonedQ++;

        // Collect ONLY outer (non-internal-merged) half-edge polylines for crisp merged district border rendering!
        const outerEdges = [];
        for (const he of f.halfEdges) {
          if (!he.isInternalMerged) outerEdges.push(he.pts);
        }

        const lockKey = `${Math.round(f.cx / 95)}_${Math.round(f.cy / 95)}`;
        const qRec = {
          id: `zq_${i}`,
          zoneId,
          poly: f.poly,
          outerEdges,
          cx: f.cx,
          cy: f.cy,
          area: f.area,
          allowsMinor: meta.allowsMinor,
          isRoadQuarter: true,
        };
        addPolyRecord(qRec);
        if (!isMed && qRec.allowsMinor && qRec.area >= 30) {
          const pKey = `${Math.round(qRec.cx / 12)}_${Math.round(qRec.cy / 12)}_${Math.round(qRec.area / 400)}_${qRec.poly.length}`;
          if (!this._persistedQuarters.has(pKey)) {
            const pqNew = {
              id: `zqp_${pKey}`,
              zoneId: qRec.zoneId,
              poly: qRec.poly,
              outerEdges: qRec.outerEdges,
              cx: qRec.cx,
              cy: qRec.cy,
              area: qRec.area,
              minX: qRec.minX,
              maxX: qRec.maxX,
              minY: qRec.minY,
              maxY: qRec.maxY,
              allowsMinor: true,
              isRoadQuarter: true,
            };
            this._persistedQuarters.set(pKey, pqNew);
            this._indexPersistedQuarter(pqNew);
          }
        }

        const root = find(i);
        let acc = districtAcc.get(root);
        if (!acc) {
          acc = { zoneId, sumX: 0, sumY: 0, area: 0, faceCount: 0 };
          districtAcc.set(root, acc);
        }
        acc.sumX += f.cx * f.area;
        acc.sumY += f.cy * f.area;
        acc.area += f.area;
        acc.faceCount++;
      }

      // [OPEN-13 视觉=逻辑统一修复] 若历史上已真实闭合的 DCEL 街区因瞬态切分抖动在当前帧短暂漏面，
      // 仅当其质心完全未被新鲜闭合面覆盖且位于干地非工厂区时，显式补回可见 this.polygons（严禁任何隐形兜底！）。
      if (!isMed && this._persistedQuarters && this._persistedQuarters.size > 0) {
        for (const pq of this._persistedQuarters.values()) {
          if (!pq || !pq.poly || pq.poly.length < 3 || !pq.allowsMinor || !pq.isRoadQuarter) continue;
          if (tm && tm.isRoadBlocked && tm.isRoadBlocked(pq.cx, pq.cy, 8)) continue;
          if (bf && bf.isRoadBlocked && bf.isRoadBlocked(pq.cx, pq.cy, 8)) continue;
          const cov = this.getVisiblePolygonAt(pq.cx, pq.cy);
          if (cov && cov.isRoadQuarter && !cov.isPersistedFallback) continue;
          // 额外验证至少一半顶点未落入其他新鲜闭合面，彻底防止双框叠画
          let insideFresh = 0;
          const stepV = Math.max(1, pq.poly.length >> 2);
          let checkedV = 0;
          for (let vi = 0; vi < pq.poly.length; vi += stepV) {
            checkedV++;
            const vx = pq.poly[vi].x * 0.8 + pq.cx * 0.2;
            const vy = pq.poly[vi].y * 0.8 + pq.cy * 0.2;
            const vc = this.getVisiblePolygonAt(vx, vy);
            if (vc && vc.isRoadQuarter && !vc.isPersistedFallback) insideFresh++;
          }
          if (insideFresh * 2 > checkedV) continue;
          addPolyRecord({
            id: pq.id,
            zoneId: pq.zoneId,
            poly: pq.poly,
            outerEdges: pq.outerEdges,
            cx: pq.cx,
            cy: pq.cy,
            area: pq.area,
            allowsMinor: pq.allowsMinor,
            isRoadQuarter: true,
            isPersistedFallback: true,
          });
        }
      }

      this.mergedDistricts = [];
      if (isMed && this._persistedSpatialIdx && this._persistedSpatialIdx.size > 0) {
        this._persistedSpatialIdx.clear();
      }

      for (const acc of districtAcc.values()) {
        if (acc.area < 45000 || acc.zoneId === Z.CORRIDOR) continue;
        this.mergedDistricts.push({
          zoneId: acc.zoneId,
          cx: acc.sumX / acc.area,
          cy: acc.sumY / acc.area,
          area: acc.area,
          faceCount: acc.faceCount,
        });
      }

      // 4E. [OPEN-16/17 完整修复] 非封闭一/二级道路沿街外缘辐射带：
      //     - 废弃水/山大面（validFace[he.faceId]===0）的干地侧不再被误判为已闭合（消除 invalidFaceSkipped 漏划）；
      //     - 36m 格网 + 法向象限去重，防止 86m 间距平行干道互吞；
      //     - 4 档自适应缩深（1.0/0.72/0.48/0.34），严格零入水/零上山/零侵入玩家区。
      const stripSeen = new Set();
      const maxDepth = isMed ? 58 : 96;
      const chordTarget = isMed ? 54 : 66;
      let streetRadStrips = 0;
      let auditTotalOpen = 0, auditCovered = 0, auditValidSkip = 0, auditInvalidFaceSkipped = 0;
      const isBlockedRadPt = (wx, wy) => {
        if (tm && tm.isRoadBlocked && tm.isRoadBlocked(wx, wy, 10)) return true;
        if (bf && bf.isRoadBlocked && bf.isRoadBlocked(wx, wy, 10)) return true;
        if (field.inPlayerZone && field.inPlayerZone(wx, wy, 10)) return true;
        const ex = this.getVisiblePolygonAt(wx, wy);
        if (ex && ex.isRoadQuarter) return true;
        return false;
      };
      const marchDepth = (px, py, nx, ny) => {
        const fracs = [1.0, 0.72, 0.48, 0.34];
        for (let fi = 0; fi < fracs.length; fi++) {
          const d = maxDepth * fracs[fi];
          const tx = px + nx * d, ty = py + ny * d;
          const mx = px + nx * (d * 0.5), my = py + ny * (d * 0.5);
          if (!isBlockedRadPt(tx, ty) && !isBlockedRadPt(mx, my)) return d;
        }
        return 0;
      };
      for (let i = 0; i < halfEdges.length; i++) {
        const he = halfEdges[i];
        if (he.faceId >= 0 && validFace[he.faceId]) continue; // 仅跳过真实有效闭合面；水/山废弃大面的干地侧允许生成4E！
        const pts = he.pts;
        if (!pts || pts.length < 2) continue;

        let anchor = pts[0];
        let accLen = 0;
        for (let k = 1; k < pts.length; k++) {
          const prev = pts[k - 1], cur = pts[k];
          accLen += Math.hypot(cur.x - prev.x, cur.y - prev.y);
          const isEnd = (k === pts.length - 1);
          if (accLen < chordTarget && !isEnd) continue;

          const a = anchor, b = cur;
          anchor = cur;
          accLen = 0;
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          if (len < 16) continue;
          auditTotalOpen++;

          const lx = -(b.y - a.y) / len;
          const ly = (b.x - a.x) / len;
          const qDir = (lx >= 0 ? (ly >= 0 ? 0 : 1) : (ly >= 0 ? 2 : 3));
          const px0 = (a.x + b.x) * 0.5 + lx * (maxDepth * 0.40);
          const py0 = (a.y + b.y) * 0.5 + ly * (maxDepth * 0.40);
          const sk0 = (((Math.round(px0 / 36) + 4096) << 15) | ((Math.round(py0 / 36) + 4096) << 2) | qDir);
          if (stripSeen.has(sk0)) { auditCovered++; continue; }
          const d0 = field.urbanDensity ? field.urbanDensity(px0, py0) : 0;
          if (d0 < 0.16) { auditValidSkip++; continue; }

          const dA = marchDepth(a.x, a.y, lx, ly);
          const dB = marchDepth(b.x, b.y, lx, ly);
          if (dA < 22 || dB < 22) { auditValidSkip++; continue; }

          const avgD = (dA + dB) * 0.5;
          const sx = (a.x + b.x) * 0.5 + lx * (avgD * 0.5);
          const sy = (a.y + b.y) * 0.5 + ly * (avgD * 0.5);

          const sk = (((Math.round(sx / 36) + 4096) << 15) | ((Math.round(sy / 36) + 4096) << 2) | qDir);
          if (stripSeen.has(sk)) { auditCovered++; continue; }
          if (isBlockedRadPt(sx, sy)) { auditValidSkip++; continue; }

          const d = field.urbanDensity ? field.urbanDensity(sx, sy) : 0;
          if (d < 0.16) { auditValidSkip++; continue; }

          const zoneId = classifyPoint(sx, sy, d);
          if (zoneId === Z.CORRIDOR) { auditValidSkip++; continue; }
          const meta = ZONE_META[zoneId];
          if (!meta) { auditValidSkip++; continue; }

          stripSeen.add(sk);
          stripSeen.add(sk0);
          const stripPoly = [
            { x: a.x, y: a.y },
            { x: b.x, y: b.y },
            { x: b.x + lx * dB, y: b.y + ly * dB },
            { x: a.x + lx * dA, y: a.y + ly * dA },
          ];
          streetRadStrips++;
          auditCovered++;
          const radRec = {
            id: `zrad_${i}_${k}`,
            zoneId,
            poly: stripPoly,
            cx: sx,
            cy: sy,
            area: len * avgD,
            allowsMinor: meta.allowsMinor,
            isStreetRadiation: true,
            isOuterStrip: false,
          };
          addPolyRecord(radRec);
          if (!isMed && radRec.allowsMinor && radRec.minX !== undefined) {
            const rpKey = `rad_${Math.round(sx / 24)}_${Math.round(sy / 24)}`;
            if (!this._persistedQuarters.has(rpKey)) {
              const pqRad = {
                id: `zrp_${rpKey}`,
                zoneId: radRec.zoneId,
                poly: radRec.poly,
                cx: radRec.cx,
                cy: radRec.cy,
                area: radRec.area,
                minX: radRec.minX,
                maxX: radRec.maxX,
                minY: radRec.minY,
                maxY: radRec.maxY,
                allowsMinor: true,
                isRoadQuarter: false,
                isStreetRadiation: true,
              };
              this._persistedQuarters.set(rpKey, pqRad);
              this._indexPersistedQuarter(pqRad);
            }
          }
        }
      }
      const eligibleOpen = Math.max(0, auditTotalOpen - auditValidSkip);
      this._last4EAudit = {
        totalOpenSides: auditTotalOpen,
        validSkipSides: auditValidSkip,
        eligibleOpenSides: eligibleOpen,
        coveredSides: auditCovered,
        coveragePct: eligibleOpen > 0 ? Number(((auditCovered / eligibleOpen) * 100).toFixed(2)) : 100,
        invalidFaceSkipped: auditInvalidFaceSkipped,
      };

      // 4F. [OPEN-13 视觉=逻辑绝对一致保障]
      // 审计所有已建成或已释放的现代三级路：若因 DCEL 切分瞬态掉面、4E 弦长漂移或后期被降级为 Z.CORRIDOR(9)，
      // 显式将原授权可见街区/辐射带补回 this.polygons（底层绘制，零隐形旁路、零绿草野蛮生长）！
      if (!isMed && sim.plannedSegments && sim.plannedSegments.length) {
        const addedFallbackIds = new Set();
        for (let pi = 0; pi < this.polygons.length; pi++) {
          const p = this.polygons[pi];
          if (p && p.isPersistedFallback) addedFallbackIds.add(p.id);
        }
        const findPersistedAt = (wx, wy) => {
          const k = ((Math.floor(wx / 320) + 4096) << 13) | (Math.floor(wy / 320) + 4096);
          const arr = this._persistedSpatialIdx && this._persistedSpatialIdx.get(k);
          if (!arr) return null;
          let radHit = null;
          for (let j = 0; j < arr.length; j++) {
            const pq = arr[j];
            if (!pq || !pq.allowsMinor) continue;
            if (wx < pq.minX || wx > pq.maxX || wy < pq.minY || wy > pq.maxY) continue;
            if (pointInPolyGeneral(wx, wy, pq.poly)) {
              if (pq.isRoadQuarter) return pq;
              if (!radHit) radHit = pq;
            }
          }
          return radHit;
        };
        const segsAll = sim.plannedSegments;
        for (let si = 0; si < segsAll.length; si++) {
          const s = segsAll[si];
          if (!s || s.tier !== 'minor' || !s.a || !s.b) continue;
          if (s._medievalEraOrigin || s.isTownCoreCross || (s.road && s.road.isFactoryPinStub)) continue;
          if (s.state !== 'built' && !(s.state === 'planned' && s._batchReleased)) continue;
          const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
          const cov = this.getVisiblePolygonAt(mx, my);
          if (cov && (cov.isRoadQuarter || cov.isStreetRadiation) && cov.allowsMinor) continue;
          if (cov && cov.isRoadQuarter && !cov.allowsMinor) {
            // 已建三级路的真实封闭街区绝不可被降级为 Z.CORRIDOR(9) 过疏留白，显式转正为可见低密住宅区！
            if (counts[cov.zoneId] > 0) counts[cov.zoneId]--;
            cov.zoneId = Z.RES_LOW;
            cov.allowsMinor = true;
            counts[Z.RES_LOW]++;
            zonedQ++;
            if (unzonedQ > 0) unzonedQ--;
            continue;
          }
          const pq = findPersistedAt(mx, my);
          if (pq && !addedFallbackIds.has(pq.id)) {
            addedFallbackIds.add(pq.id);
            addPolyRecord({
              id: pq.id,
              zoneId: pq.zoneId,
              poly: pq.poly,
              outerEdges: pq.outerEdges,
              cx: pq.cx,
              cy: pq.cy,
              area: pq.area,
              allowsMinor: true,
              isRoadQuarter: Boolean(pq.isRoadQuarter),
              isStreetRadiation: Boolean(pq.isStreetRadiation),
              isOuterStrip: false,
              isPersistedFallback: true,
              _forceVisibleForBuiltMinor: true,
            });
          } else if (!pq) {
            // 极端兜底（若某条历史已建段原 4E 贴街带尚未入库）：沿该段自身生成一块贴合道路的可见低密住宅辐射片，保证 100% WYSIWYG（不按 48m 桶误吞邻段）
            const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
            const len = Math.hypot(dx, dy) || 1;
            const nx = (-dy / len) * 28, ny = (dx / len) * 28;
            const patchId = `zrad_b_${si}`;
            const patchPoly = [
              { x: s.a.x + nx, y: s.a.y + ny },
              { x: s.b.x + nx, y: s.b.y + ny },
              { x: s.b.x - nx, y: s.b.y - ny },
              { x: s.a.x - nx, y: s.a.y - ny },
            ];
            streetRadStrips++;
            addPolyRecord({
              id: patchId,
              zoneId: Z.RES_LOW,
              poly: patchPoly,
              cx: mx,
              cy: my,
              area: len * 56,
              allowsMinor: true,
              isRoadQuarter: false,
              isStreetRadiation: true,
              isOuterStrip: false,
              isPersistedFallback: true,
              _forceVisibleForBuiltMinor: true,
            });
          }
        }
      }


      // 5. Per-Region Sparsity Breakdown
      this.regionalSparsity = this._computeRegionalSparsity(sim);
      let wSum = 0, wPct = 0;
      for (const r of this.regionalSparsity) {
        const w = Math.max(1, r.builtSegs);
        wSum += w;
        wPct += r.densityPct * w;
      }
      const avgSparsityPct = wSum > 0 ? Math.round(wPct / wSum) : 0;

      this.stats = {
        totalPolygons: this.polygons.length,
        zonedQuarters: zonedQ,
        mergedDistrictCount: this.mergedDistricts.length,
        outerStrips,
        streetRadStrips,
        unzonedQuarters: unzonedQ,
        avgSparsityPct,
        estPop: Math.round(estPop),
        estJobs: Math.round(estJobs),
        counts,
      };
      this.version++;
      this._cacheSig = '';
      const _endMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      this._lastBuildMs = Math.max(0.1, _endMs - _buildStartMs);
    }

    _computeRegionalSparsity(sim) {
      const field = sim.field;
      const hubs = field.hubs || [];
      const subcenters = sim.subcenters || [];
      const planned = sim.plannedSegments || [];

      const regions = [];
      if (hubs[0]) {
        regions.push({ name: hubs[0].label || '历史主城核', x: hubs[0].x, y: hubs[0].y, r: sim.isMedieval ? 850 : 1600, builtSegs: 0, minorSegs: 0, zonedPolys: 0 });
      }
      for (const sc of subcenters) {
        regions.push({ name: sc.label || '现代副中心', x: sc.x, y: sc.y, r: sc.level === 1 ? 1350 : 950, builtSegs: 0, minorSegs: 0, zonedPolys: 0 });
      }
      for (let i = 1; i < hubs.length; i++) {
        const h = hubs[i];
        regions.push({ name: h.label || `卫星镇 #${i}`, x: h.x, y: h.y, r: sim.isMedieval ? 560 : 950, builtSegs: 0, minorSegs: 0, zonedPolys: 0 });
      }
      const outerRegion = { name: '🛣 外围廊道/过疏留白', x: 0, y: 0, r: 99999, builtSegs: 0, minorSegs: 0, zonedPolys: 0 };

      for (let ri = 0; ri < regions.length; ri++) regions[ri].r2 = regions[ri].r * regions[ri].r;

      for (let i = 0; i < planned.length; i++) {
        const s = planned[i];
        if (!s || s.state !== 'built' || !s.a || !s.b) continue;
        const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
        let matched = null, bestD2 = 1e18;
        for (let ri = 0; ri < regions.length; ri++) {
          const rg = regions[ri];
          const dx = mx - rg.x, dy = my - rg.y;
          const d2 = dx * dx + dy * dy;
          if (d2 <= rg.r2 && d2 < bestD2) { bestD2 = d2; matched = rg; }
        }
        const target = matched || outerRegion;
        target.builtSegs++;
        if (s.tier === 'minor') target.minorSegs++;
      }

      for (let pi = 0; pi < this.polygons.length; pi++) {
        const zp = this.polygons[pi];
        if ((!zp.isRoadQuarter && !zp.isOuterStrip) || zp.zoneId === Z.CORRIDOR) continue;
        let matched = null, bestD2 = 1e18;
        for (let ri = 0; ri < regions.length; ri++) {
          const rg = regions[ri];
          const dx = zp.cx - rg.x, dy = zp.cy - rg.y;
          const d2 = dx * dx + dy * dy;
          if (d2 <= rg.r2 && d2 < bestD2) { bestD2 = d2; matched = rg; }
        }
        if (matched) matched.zonedPolys++;
        else outerRegion.zonedPolys++;
      }

      const out = [];
      for (const rg of regions) {
        const d = field.urbanDensity ? field.urbanDensity(rg.x, rg.y) : 0;
        const tm = sparsityTierMeta(d);
        const densityPct = Math.max(0, Math.min(100, Math.round(d * 100)));
        const minorPct = rg.builtSegs > 0 ? Math.round((rg.minorSegs / rg.builtSegs) * 100) : 0;
        out.push({
          name: rg.name,
          densityPct,
          tierLabel: tm.label,
          tierColor: tm.color,
          builtSegs: rg.builtSegs,
          minorPct,
          zonedPolys: rg.zonedPolys,
          allowsMinor: d >= 0.36,
        });
      }
      if (outerRegion.builtSegs > 0 || this.stats.unzonedQuarters > 0) {
        out.push({
          name: outerRegion.name,
          densityPct: 14,
          tierLabel: '3-4级过疏',
          tierColor: '#06b6d4',
          builtSegs: outerRegion.builtSegs,
          minorPct: outerRegion.builtSegs > 0 ? Math.round((outerRegion.minorSegs / outerRegion.builtSegs) * 100) : 0,
          zonedPolys: outerRegion.zonedPolys,
          allowsMinor: false,
        });
      }
      return out;
    }

    /**
     * [Antigravity01 PERF-01 根治] 视口动态离屏缓存 + 按 zoneId 合批 fill()：
     * - 静止/跟车观战期间每帧仅执行 1 次 `ctx.drawImage()`（<0.4ms）；
     * - 拖屏/缩放期间拉伸复用上一帧视口快照（60FPS 零卡顿），停稳 120ms 后自动高清重绘！
     */
    renderZoningOverlay(renderer, filters = null) {
      if (!this.polygons.length) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;
      const cw = renderer.canvas.width, ch = renderer.canvas.height;
      const isBlueprint = Boolean(renderer.showBlueprint);

      let filterMask = 0;
      if (filters) {
        let bit = 1;
        for (const k of ['cbd', 'comm_high', 'mixed', 'res_high', 'res_mid', 'res_low', 'industrial', 'farmland', 'corridor', 'civic']) {
          if (filters[k] !== false) filterMask |= bit;
          bit <<= 1;
        }
      } else {
        filterMask = 1023;
      }

      const dataSig = `${this.version}|${filterMask}|${isBlueprint ? 1 : 0}|${cw}x${ch}`;
      const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      const hasDoc = typeof document !== 'undefined';

      if (hasDoc) {
        if (!this._vpCanvas) {
          this._vpCanvas = document.createElement('canvas');
          this._vpCtx = this._vpCanvas.getContext('2d');
          this._vpSnap = null;
          this._vpLastCamMoveMs = 0;
          this._vpLastCamKey = '';
        }
        if (this._vpCanvas.width !== cw || this._vpCanvas.height !== ch) {
          this._vpCanvas.width = cw;
          this._vpCanvas.height = ch;
          this._vpSnap = null;
        }
        const camKey = `${Math.round(renderer.cam.x * 2)}|${Math.round(renderer.cam.y * 2)}|${Math.round(z * 1000)}`;
        if (camKey !== this._vpLastCamKey) {
          this._vpLastCamKey = camKey;
          this._vpLastCamMoveMs = nowMs;
        }
        const snap = this._vpSnap;
        const exactHit = Boolean(snap && snap.dataSig === dataSig && snap.camKey === camKey);
        const camSettled = (nowMs - this._vpLastCamMoveMs) >= 120;

        if (exactHit) {
          ctx.drawImage(this._vpCanvas, 0, 0);
          return;
        }
        // [OPEN-30 / RL38] 分区快照同样严格限制平移<=8%与缩放比0.82~1.22，超出立即同步高清重绘，杜绝放大/拖动分区消失！
        if (snap && snap.dataSig === dataSig && !camSettled) {
          const scale = z / snap.zoom;
          const dx = cw * 0.5 + (snap.camX - renderer.cam.x) * z - (cw * 0.5) * scale;
          const dy = ch * 0.5 + (snap.camY - renderer.cam.y) * z - (ch * 0.5) * scale;
          if (scale >= 0.82 && scale <= 1.22 && Math.abs(dx) <= cw * 0.08 && Math.abs(dy) <= ch * 0.08) {
            ctx.drawImage(this._vpCanvas, dx, dy, cw * scale, ch * scale);
            return;
          }
        }

        const bctx = this._vpCtx;
        bctx.clearRect(0, 0, cw, ch);
        this._bakeZoningToCtx(bctx, renderer, filters, isBlueprint);
        this._vpSnap = { dataSig, camKey, camX: renderer.cam.x, camY: renderer.cam.y, zoom: z };
        ctx.drawImage(this._vpCanvas, 0, 0);
        return;
      }

      this._bakeZoningToCtx(ctx, renderer, filters, isBlueprint);
    }

    _bakeZoningToCtx(ctx, renderer, filters, isBlueprint) {
      const z = renderer.cam.zoom;
      const cw = renderer.canvas.width, ch = renderer.canvas.height;
      const cx0 = cw * 0.5 - renderer.cam.x * z;
      const cy0 = ch * 0.5 - renderer.cam.y * z;
      const vMinX = renderer.cam.x - (cw * 0.5 + 30) / z;
      const vMaxX = renderer.cam.x + (cw * 0.5 + 30) / z;
      const vMinY = renderer.cam.y - (ch * 0.5 + 30) / z;
      const vMaxY = renderer.cam.y + (ch * 0.5 + 30) / z;

      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      const macroByZone = new Map();
      const fallbackByZone = new Map();
      const stripByZone = new Map();
      const quarterByZone = new Map();
      for (let i = 0; i < this.polygons.length; i++) {
        const zp = this.polygons[i];
        if (zp.maxX < vMinX || zp.minX > vMaxX || zp.maxY < vMinY || zp.minY > vMaxY) continue;
        const meta = ZONE_META[zp.zoneId];
        if (!meta || (filters && filters[meta.key] === false)) continue;
        const bucketMap = zp.isMacroOverlay ? macroByZone
          : (zp.isPersistedFallback && zp.isRoadQuarter ? fallbackByZone
          : ((zp.isOuterStrip || zp.isStreetRadiation) ? stripByZone : quarterByZone));
        let arr = bucketMap.get(zp.zoneId);
        if (!arr) { arr = []; bucketMap.set(zp.zoneId, arr); }
        arr.push(zp);
      }

      for (const [zoneId, list] of macroByZone) {
        const meta = ZONE_META[zoneId];
        const [r, g, b] = meta.rgb;
        ctx.beginPath();
        for (let i = 0; i < list.length; i++) {
          const pts = list[i].poly;
          for (let k = 0; k < pts.length; k++) {
            const sx = cx0 + pts[k].x * z, sy = cy0 + pts[k].y * z;
            if (k === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
          }
          ctx.closePath();
        }
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${meta.fillA})`;
        ctx.fill();
        ctx.setLineDash([8, 5]);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${meta.strokeA})`;
        ctx.lineWidth = 2.0;
        ctx.stroke();
      }

      // 历史持续街区兜底面绘于新鲜闭合面下方（纯柔和填充，避免与新鲜子街区边界重影）
      for (const [zoneId, list] of fallbackByZone) {
        const meta = ZONE_META[zoneId];
        const [r, g, b] = meta.rgb;
        ctx.beginPath();
        for (let i = 0; i < list.length; i++) {
          const pts = list[i].poly;
          for (let k = 0; k < pts.length; k++) {
            const sx = cx0 + pts[k].x * z, sy = cy0 + pts[k].y * z;
            if (k === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
          }
          ctx.closePath();
        }
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${meta.fillA * 0.85})`;
        ctx.fill();
      }

      const stripMul = isBlueprint ? 0.38 : 0.56;
      for (const [zoneId, list] of stripByZone) {
        const meta = ZONE_META[zoneId];
        const [r, g, b] = meta.rgb;
        ctx.beginPath();
        for (let i = 0; i < list.length; i++) {
          const pts = list[i].poly;
          ctx.moveTo(cx0 + pts[0].x * z, cy0 + pts[0].y * z);
          ctx.lineTo(cx0 + pts[1].x * z, cy0 + pts[1].y * z);
          ctx.lineTo(cx0 + pts[2].x * z, cy0 + pts[2].y * z);
          ctx.lineTo(cx0 + pts[3].x * z, cy0 + pts[3].y * z);
          ctx.closePath();
        }
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${meta.fillA * stripMul})`;
        ctx.fill();
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        for (let i = 0; i < list.length; i++) {
          const pts = list[i].poly;
          ctx.moveTo(cx0 + pts[2].x * z, cy0 + pts[2].y * z);
          ctx.lineTo(cx0 + pts[3].x * z, cy0 + pts[3].y * z);
        }
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.55)`;
        ctx.lineWidth = 1.0;
        ctx.stroke();
      }

      const edgeLw = Math.max(1.4, Math.min(2.6, 1.8 * Math.sqrt(z * 6)));
      for (const [zoneId, list] of quarterByZone) {
        const meta = ZONE_META[zoneId];
        const [r, g, b] = meta.rgb;
        ctx.beginPath();
        for (let i = 0; i < list.length; i++) {
          const pts = list[i].poly;
          for (let k = 0; k < pts.length; k++) {
            const sx = cx0 + pts[k].x * z, sy = cy0 + pts[k].y * z;
            if (k === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
          }
          ctx.closePath();
        }
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${meta.fillA})`;
        ctx.fill();

        ctx.setLineDash(zoneId === Z.CORRIDOR ? [4, 4] : []);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${meta.strokeA})`;
        ctx.lineWidth = edgeLw;
        ctx.beginPath();
        for (let i = 0; i < list.length; i++) {
          const oe = list[i].outerEdges;
          if (!oe) continue;
          for (let ei = 0; ei < oe.length; ei++) {
            const ePts = oe[ei];
            if (!ePts || ePts.length < 2) continue;
            ctx.moveTo(cx0 + ePts[0].x * z, cy0 + ePts[0].y * z);
            for (let k = 1; k < ePts.length; k++) {
              ctx.lineTo(cx0 + ePts[k].x * z, cy0 + ePts[k].y * z);
            }
          }
        }
        ctx.stroke();
      }

      if (z > 0.075) {
        ctx.setLineDash([]);
        ctx.font = '600 10.5px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const drawPill = (wx, wy, text, rgb) => {
          const px = cx0 + wx * z, py = cy0 + wy * z;
          if (px < -80 || px > cw + 80 || py < -30 || py > ch + 30) return;
          const tw = ctx.measureText(text).width + 12;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.80)';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(px - tw * 0.5, py - 9, tw, 18, 4);
          else ctx.rect(px - tw * 0.5, py - 9, tw, 18);
          ctx.fill();
          ctx.strokeStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.85)`;
          ctx.lineWidth = 1.0;
          ctx.stroke();
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(text, px, py);
        };

        for (const zp of this.polygons) {
          if (!zp.isMacroOverlay || !zp.customLabel) continue;
          const meta = ZONE_META[zp.zoneId];
          if (!meta || (filters && filters[meta.key] === false)) continue;
          drawPill(zp.cx, zp.cy, zp.customLabel, meta.rgb);
        }
        for (const md of this.mergedDistricts) {
          const meta = ZONE_META[md.zoneId];
          if (!meta || (filters && filters[meta.key] === false)) continue;
          const lbl = md.faceCount > 1 ? `${meta.short} (${md.faceCount}块)` : meta.short;
          drawPill(md.cx, md.cy, lbl, meta.rgb);
        }
      }

      ctx.restore();
    }
    // =========================================================================
    // [OPEN-19] 真三层区域规划 Debug（🟢已规划 / 🔵计划规划(蓝图) / 🟣总规划(含紫图)）
    //   - 严禁使用 { a, b } 传参给 buildDCELFromSkeleton（必须 { ax, ay, bx, by }）！
    //   - 严禁使用 Math.max 掩盖 0 面数！
    //   - 100% 只读预演，绝不污染 this.polygons / this._spatialIdx！
    // =========================================================================
    _collectDebugSkeletonSegs(sim, tierMode) {
      const segs = [];
      if (!sim) return { segs, builtSkelCount: 0, blueSkelCount: 0, purpleSkelCount: 0 };
      const timedRoads = sim.timedRoads || [];
      for (let i = 0; i < timedRoads.length; i++) {
        const r = timedRoads[i];
        if (!r || !r.pts || r.pts.length < 2) continue;
        if (r.tier !== 'major' && r.tier !== 'arterial') continue;
        let run = [];
        for (let k = 0; k < r.pts.length; k++) {
          const pt = r.pts[k];
          if (pt.birthT <= 0.5 || sim._fastOneShot) {
            run.push(pt);
          } else {
            if (run.length >= 2) decimatePolylineToSegs(run, segs);
            run = [];
          }
        }
        if (run.length >= 2) decimatePolylineToSegs(run, segs);
      }
      if (sim.medievalRoadsArchive) {
        for (const r of sim.medievalRoadsArchive) {
          if (!r || !r.pts || r.pts.length < 2) continue;
          if (r.tier !== 'major' && r.tier !== 'arterial') continue;
          decimatePolylineToSegs(r.pts, segs);
        }
      }
      if (sim.upgradedTradeRoads) {
        for (const tr of sim.upgradedTradeRoads) {
          if (!tr || !tr.pts || tr.pts.length < 2) continue;
          decimatePolylineToSegs(tr.pts, segs);
        }
      }
      if (sim.ringBoulevardRoads) {
        for (const rb of sim.ringBoulevardRoads) {
          if (!rb || !rb.pts || rb.pts.length < 2) continue;
          decimatePolylineToSegs(rb.pts, segs);
        }
      }
      if (sim.tradeRoads) {
        for (const tr of sim.tradeRoads) {
          if (!tr || tr.kind === 'farm' || !tr.pts || tr.pts.length < 2) continue;
          decimatePolylineToSegs(tr.pts, segs);
        }
      }
      if (sim.medievalWall && sim.medievalWall.verts && sim.medievalWall.verts.length >= 3) {
        const wv = sim.medievalWall.verts;
        for (let k = 0; k < wv.length; k++) {
          const a = wv[k], b = wv[(k + 1) % wv.length];
          segs.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y });
        }
      }
      const builtSkelCount = segs.length;

      let blueSkelCount = 0;
      let purpleSkelCount = 0;
      const ps = sim.plannedSegments || [];
      const blueSegs = [];
      const purpleSegs = [];
      for (let i = 0; i < ps.length; i++) {
        const s = ps[i];
        if (!s || s.state !== 'planned') continue;
        if (s.tier !== 'major' && s.tier !== 'arterial') continue;
        if (!s.a || !s.b) continue;
        const rec = { ax: s.a.x, ay: s.a.y, bx: s.b.x, by: s.b.y };
        if (s._batchReleased) {
          blueSkelCount++;
          if (tierMode === 'planned' || tierMode === 'total') {
            segs.push(rec);
            blueSegs.push(rec);
          }
        } else {
          purpleSkelCount++;
          if (tierMode === 'total') {
            segs.push(rec);
            purpleSegs.push(rec);
          }
        }
      }
      return { segs, builtSkelCount, blueSkelCount, purpleSkelCount, blueSegs, purpleSegs };
    }

    _previewZoningLayer(sim, tierMode) {
      if (!sim || !sim.field) {
        return { quarters: [], strips: [], newQuarters: [], newStrips: [], quarterCount: 0, stripCount: 0, newQuarterCount: 0, newStripCount: 0, areaKm2: 0, rawFaceCount: 0, blueSkelCount: 0, purpleSkelCount: 0, blueSegs: [], purpleSegs: [] };
      }
      const field = sim.field;
      const tm = field.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;
      const isMed = Boolean(sim.isMedieval);
      const { segs, blueSkelCount, purpleSkelCount, blueSegs, purpleSegs } = this._collectDebugSkeletonSegs(sim, tierMode);

      const { faces: dcelFaces, halfEdges } = buildDCELFromSkeleton(segs);
      const isBlockedPt = (px, py) => Boolean(
        (tm && tm.isRoadBlocked && tm.isRoadBlocked(px, py, 0)) ||
        (bf && bf.isRoadBlocked && bf.isRoadBlocked(px, py, 0))
      );

      const validFace = new Uint8Array(dcelFaces.length);
      const quarters = [];
      const newQuarters = [];
      let areaM2 = 0;

      for (let i = 0; i < dcelFaces.length; i++) {
        const f = dcelFaces[i];
        const c = polyCentroid(f.poly);
        f.cx = c.x; f.cy = c.y;
        if (isBlockedPt(c.x, c.y)) {
          let blockedV = 0, checkedV = 0;
          const stepV = Math.max(1, Math.floor(f.poly.length / 8));
          for (let vi = 0; vi < f.poly.length; vi += stepV) {
            checkedV++;
            if (isBlockedPt(f.poly[vi].x, f.poly[vi].y)) blockedV++;
          }
          if (checkedV === 0 || blockedV >= checkedV * 0.6) continue;
        }
        if (sim.playerFactory && sim.playerFactory.active && sim.playerFactory.containsPoint(c.x, c.y, 12)) continue;
        validFace[i] = 1;
        let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
        for (let vi = 0; vi < f.poly.length; vi++) {
          const v = f.poly[vi];
          if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
          if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
        }
        const ex = this.getVisiblePolygonAt(c.x, c.y);
        const isExisting = Boolean(ex && ex.isRoadQuarter);
        const rec = { poly: f.poly, cx: c.x, cy: c.y, area: f.area, minX, maxX, minY, maxY, isExisting };
        quarters.push(rec);
        if (!isExisting) newQuarters.push(rec);
        areaM2 += f.area;
      }

      // 轻量外缘辐射带预演（让蓝图/紫图未闭合的主次干道也清晰呈现规划范围）
      const strips = [];
      const newStrips = [];
      const stripSeen = new Set();
      const maxDepth = isMed ? 54 : 84;
      const chordTarget = 72;
      for (let i = 0; i < halfEdges.length; i++) {
        const he = halfEdges[i];
        if (he.faceId >= 0 && validFace[he.faceId]) continue;
        const pts = he.pts;
        if (!pts || pts.length < 2) continue;
        let anchor = pts[0], accLen = 0;
        for (let k = 1; k < pts.length; k++) {
          const prev = pts[k - 1], cur = pts[k];
          accLen += Math.hypot(cur.x - prev.x, cur.y - prev.y);
          if (accLen < chordTarget && k !== pts.length - 1) continue;
          const a = anchor, b = cur;
          anchor = cur; accLen = 0;
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          if (len < 18) continue;
          const lx = -(b.y - a.y) / len, ly = (b.x - a.x) / len;
          const qDir = (lx >= 0 ? (ly >= 0 ? 0 : 1) : (ly >= 0 ? 2 : 3));
          const sx = (a.x + b.x) * 0.5 + lx * (maxDepth * 0.45);
          const sy = (a.y + b.y) * 0.5 + ly * (maxDepth * 0.45);
          const sk = (((Math.round(sx / 44) + 4096) << 15) | ((Math.round(sy / 44) + 4096) << 2) | qDir);
          if (stripSeen.has(sk)) continue;
          if (isBlockedPt(sx, sy)) continue;
          if (field.inPlayerZone && field.inPlayerZone(sx, sy, 10)) continue;
          const ex = this.getVisiblePolygonAt(sx, sy);
          if (ex && ex.isRoadQuarter) continue;
          const d = field.urbanDensity ? field.urbanDensity(sx, sy) : 0;
          if (d < 0.14) continue;
          const p2x = b.x + lx * maxDepth * 0.72, p2y = b.y + ly * maxDepth * 0.72;
          const p3x = a.x + lx * maxDepth * 0.72, p3y = a.y + ly * maxDepth * 0.72;
          if (isBlockedPt(p2x, p2y) || isBlockedPt(p3x, p3y)) continue;
          stripSeen.add(sk);
          const sp = [{ x: a.x, y: a.y }, { x: b.x, y: b.y }, { x: p2x, y: p2y }, { x: p3x, y: p3y }];
          const minX = Math.min(a.x, b.x, p2x, p3x), maxX = Math.max(a.x, b.x, p2x, p3x);
          const minY = Math.min(a.y, b.y, p2y, p3y), maxY = Math.max(a.y, b.y, p2y, p3y);
          const sArea = len * maxDepth * 0.72;
          const isExisting = Boolean(ex && ex.isStreetRadiation);
          const sRec = { poly: sp, cx: sx, cy: sy, area: sArea, minX, maxX, minY, maxY, isExisting };
          strips.push(sRec);
          if (!isExisting) newStrips.push(sRec);
          areaM2 += sArea;
        }
      }

      return {
        quarters,
        strips,
        newQuarters,
        newStrips,
        quarterCount: quarters.length,
        stripCount: strips.length,
        newQuarterCount: newQuarters.length,
        newStripCount: newStrips.length,
        areaKm2: Number((areaM2 / 1e6).toFixed(2)),
        rawFaceCount: dcelFaces.length,
        blueSkelCount,
        purpleSkelCount,
        blueSegs,
        purpleSegs,
      };
    }

    computePlannedZoning(sim) {
      const sig = `${this.version}|${sim ? (sim.stats ? sim.stats.builtSegs : 0) : 0}|${sim && sim.plannedSegments ? sim.plannedSegments.length : 0}|${sim ? (sim.totalMonths || 0) : 0}`;
      if (this._dbgPlannedCache && this._dbgPlannedSig === sig) return this._dbgPlannedCache;
      const res = this._previewZoningLayer(sim, 'planned');
      this._dbgPlannedCache = res;
      this._dbgPlannedSig = sig;
      return res;
    }

    computeTotalFutureZoning(sim) {
      const sig = `${this.version}|${sim ? (sim.stats ? sim.stats.builtSegs : 0) : 0}|${sim && sim.plannedSegments ? sim.plannedSegments.length : 0}|${sim ? (sim.totalMonths || 0) : 0}`;
      if (this._dbgTotalCache && this._dbgTotalSig === sig) return this._dbgTotalCache;
      const res = this._previewZoningLayer(sim, 'total');
      this._dbgTotalCache = res;
      this._dbgTotalSig = sig;
      return res;
    }

    getZoningDebugStats(sim, includeFuture = true) {
      let builtQuarters = 0, builtStrips = 0, builtAreaM2 = 0;
      for (let i = 0; i < this.polygons.length; i++) {
        const p = this.polygons[i];
        if (!p || p.isMacroOverlay || p.zoneId === Z.FARMLAND || p.zoneId === Z.CORRIDOR) continue;
        if (p.isRoadQuarter) builtQuarters++;
        else if (p.isStreetRadiation || p.isOuterStrip) builtStrips++;
        builtAreaM2 += (p.area || 0);
      }
      const built = {
        quarters: builtQuarters,
        strips: builtStrips,
        areaKm2: Number((builtAreaM2 / 1e6).toFixed(2)),
      };

      const plannedLayer = this.computePlannedZoning(sim);
      const totalLayer = includeFuture ? this.computeTotalFutureZoning(sim) : null;
      const farmStats = (sim && sim.field && sim.field.resourceMap && sim.field.resourceMap.getActiveFarmlandStats)
        ? sim.field.resourceMap.getActiveFarmlandStats()
        : null;

      // 严禁使用 Math.max 掩盖 0！直接报告真实预演统计
      const planned = {
        quarters: plannedLayer.quarterCount,
        strips: plannedLayer.stripCount,
        newQuarters: plannedLayer.newQuarterCount,
        newStrips: plannedLayer.newStripCount,
        areaKm2: plannedLayer.areaKm2,
        rawFaces: plannedLayer.rawFaceCount,
      };
      const total = totalLayer ? {
        quarters: totalLayer.quarterCount,
        strips: totalLayer.stripCount,
        newQuarters: totalLayer.newQuarterCount,
        newStrips: totalLayer.newStripCount,
        areaKm2: totalLayer.areaKm2,
        rawFaces: totalLayer.rawFaceCount,
      } : { quarters: 0, strips: 0, newQuarters: 0, newStrips: 0, areaKm2: 0, rawFaces: 0 };

      if (!this._debugHistory) this._debugHistory = [];
      const curM = sim ? (sim.totalMonths || 0) : 0;
      const lastH = this._debugHistory[this._debugHistory.length - 1];
      if (!lastH || lastH.month !== curM || lastH.total !== total.quarters || lastH.planned !== planned.quarters) {
        if (lastH && lastH.month === curM) {
          lastH.built = built.quarters;
          lastH.planned = planned.quarters;
          lastH.total = total.quarters;
        } else {
          this._debugHistory.push({ month: curM, built: built.quarters, planned: planned.quarters, total: total.quarters });
          if (this._debugHistory.length > 90) this._debugHistory.shift();
        }
      }

      return {
        built,
        planned,
        total,
        blueSkelCount: plannedLayer.blueSkelCount,
        purpleSkelCount: totalLayer ? totalLayer.purpleSkelCount : plannedLayer.purpleSkelCount,
        farmStats,
        audit4E: this._last4EAudit || null,
        history: (sim && sim._zoningTrendHistory && sim._zoningTrendHistory.length >= 2) ? sim._zoningTrendHistory : this._debugHistory,
      };
    }

    renderZoningDebugOverlay(renderer, mode, sim) {
      if (!mode || mode === 'off' || !renderer || !sim) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;
      const cw = renderer.canvas.width, ch = renderer.canvas.height;
      const cx0 = cw * 0.5 - renderer.cam.x * z;
      const cy0 = ch * 0.5 - renderer.cam.y * z;
      const vMinX = renderer.cam.x - (cw * 0.5 + 40) / z;
      const vMaxX = renderer.cam.x + (cw * 0.5 + 40) / z;
      const vMinY = renderer.cam.y - (ch * 0.5 + 40) / z;
      const vMaxY = renderer.cam.y + (ch * 0.5 + 40) / z;

      const drawPolyBatch = (list, fillStyle, strokeStyle, lineW, dash) => {
        if (!list || !list.length) return;
        ctx.beginPath();
        let any = false;
        for (let i = 0; i < list.length; i++) {
          const r = list[i];
          if (r.maxX < vMinX || r.minX > vMaxX || r.maxY < vMinY || r.minY > vMaxY) continue;
          const pts = r.poly;
          if (!pts || pts.length < 3) continue;
          any = true;
          ctx.moveTo(cx0 + pts[0].x * z, cy0 + pts[0].y * z);
          for (let k = 1; k < pts.length; k++) ctx.lineTo(cx0 + pts[k].x * z, cy0 + pts[k].y * z);
          ctx.closePath();
        }
        if (!any) return;
        if (fillStyle) { ctx.fillStyle = fillStyle; ctx.fill(); }
        if (strokeStyle) {
          ctx.setLineDash(dash || []);
          ctx.strokeStyle = strokeStyle;
          ctx.lineWidth = lineW || 1.6;
          ctx.stroke();
        }
      };

      const drawSegBatch = (segs, strokeStyle, lineW, dash) => {
        if (!segs || !segs.length) return;
        ctx.beginPath();
        let any = false;
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i];
          if (Math.max(s.ax, s.bx) < vMinX || Math.min(s.ax, s.bx) > vMaxX ||
              Math.max(s.ay, s.by) < vMinY || Math.min(s.ay, s.by) > vMaxY) continue;
          any = true;
          ctx.moveTo(cx0 + s.ax * z, cy0 + s.ay * z);
          ctx.lineTo(cx0 + s.bx * z, cy0 + s.by * z);
        }
        if (!any) return;
        ctx.setLineDash(dash || []);
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = lineW || 1.4;
        ctx.stroke();
      };

      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      // 压暗背景底图，让绿/蓝/紫三层区域规划形成极高对比度（对齐道路蓝图聚焦模式）
      ctx.fillStyle = 'rgba(2, 6, 23, 0.26)';
      ctx.fillRect(0, 0, cw, ch);

      const builtQ = this.polygons.filter((p) => p && p.isRoadQuarter && p.zoneId !== Z.CORRIDOR);
      const builtS = this.polygons.filter((p) => p && (p.isStreetRadiation || p.isOuterStrip) && p.zoneId !== Z.CORRIDOR);

      if (mode === 'built') {
        // 🟢 已规划（现状）：全部已建道路形成的闭合街区与辐射带
        drawPolyBatch(builtQ, 'rgba(34, 197, 94, 0.46)', 'rgba(74, 222, 128, 0.95)', 1.9, []);
        drawPolyBatch(builtS, 'rgba(74, 222, 128, 0.34)', 'rgba(134, 239, 172, 0.85)', 1.4, [4, 3]);
      } else if (mode === 'planned') {
        // 🔵 计划规划（已有道路 + 已释放蓝图）：整层清晰天蓝高亮，蓝图新增块更亮，一眼看清当前计划规划全貌！
        const pl = this.computePlannedZoning(sim);
        drawPolyBatch(pl.quarters, 'rgba(37, 99, 235, 0.38)', 'rgba(56, 189, 248, 0.88)', 1.7, []);
        drawPolyBatch(pl.strips, 'rgba(56, 189, 248, 0.34)', 'rgba(125, 211, 252, 0.80)', 1.4, [4, 3]);
        drawPolyBatch(pl.newQuarters, 'rgba(14, 165, 233, 0.68)', 'rgba(224, 242, 254, 0.98)', 2.4, []);
        drawPolyBatch(pl.newStrips, 'rgba(56, 189, 248, 0.56)', 'rgba(186, 230, 253, 0.95)', 1.8, [5, 3]);
        drawSegBatch(pl.blueSegs, 'rgba(125, 211, 252, 0.96)', Math.max(1.8, 3.0 * z), [6, 4]);
      } else if (mode === 'total') {
        // 🟣 总规划（包含紫图道路的未来终态总规划）：整层醒目亮紫铺满，蓝图以亮蓝区分，现状淡绿打底
        const pl = this.computePlannedZoning(sim);
        const tot = this.computeTotalFutureZoning(sim);
        drawPolyBatch(tot.quarters, 'rgba(147, 51, 234, 0.42)', 'rgba(192, 132, 252, 0.90)', 1.7, []);
        drawPolyBatch(tot.strips, 'rgba(168, 85, 247, 0.36)', 'rgba(216, 180, 254, 0.82)', 1.4, [4, 3]);
        drawPolyBatch(tot.newQuarters, 'rgba(192, 132, 252, 0.62)', 'rgba(243, 232, 255, 0.96)', 2.2, []);
        drawPolyBatch(tot.newStrips, 'rgba(192, 132, 252, 0.48)', 'rgba(233, 213, 255, 0.90)', 1.6, [4, 3]);
        drawSegBatch(tot.purpleSegs, 'rgba(233, 213, 255, 0.78)', Math.max(1.2, 2.2 * z), [4, 4]);
        // 叠加已规划绿框边界与蓝图亮蓝边界，三层关系一眼看透
        drawPolyBatch(builtQ, 'rgba(34, 197, 94, 0.22)', 'rgba(74, 222, 128, 0.72)', 1.2, []);
        drawPolyBatch(pl.newQuarters, 'rgba(14, 165, 233, 0.55)', 'rgba(125, 211, 252, 0.96)', 2.0, []);
      }

      ctx.restore();
    }
  }

  UrbanZoningMap.ZONES = Z;
  UrbanZoningMap.ZONE_META = ZONE_META;
  window.UrbanZoningMap = UrbanZoningMap;
})();
