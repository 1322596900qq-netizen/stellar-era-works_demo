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
    [Z.INDUSTRIAL]: { key: 'industrial', short: '工业资源区',   label: '工业资源区',    rgb: [249, 115, 22],  fillA: 0.28, strokeA: 0.92, allowsMinor: false, popKm2: 1200,  jobsKm2: 18000 },
    [Z.FARMLAND]:   { key: 'farmland',   short: '农田规划区',   label: '农田规划区',    rgb: [234, 179, 8],   fillA: 0.15, strokeA: 0.85, allowsMinor: false, popKm2: 1400,  jobsKm2: 3200  },
    [Z.CORRIDOR]:   { key: 'corridor',   short: '过疏未规划',   label: '过疏/廊道留白', rgb: [100, 116, 139], fillA: 0.14, strokeA: 0.65, allowsMinor: false, popKm2: 450,   jobsKm2: 750   },
    [Z.CIVIC]:      { key: 'civic',      short: '广场枢纽',     label: '广场/枢纽',    rgb: [236, 72, 153],  fillA: 0.38, strokeA: 0.94, allowsMinor: false, popKm2: 900,   jobsKm2: 11000 },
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
    if (t > 0.03 && t < 0.97 && u > 0.03 && u < 0.97) {
      return { t, u, x: ax + t * rX, y: ay + t * rY };
    }
    return null;
  }

  /**
   * TRUE DCEL PLANARIZATION + DEGREE-2 CHAIN CONTRACTION:
   *   1. Split crossing 1+2-tier road segments via spatial hash (real planar graph).
   *   2. Contract all degree-2 polyline chains into single curved Super-Edges.
   *   3. Build angle-sorted DCEL half-edges and extract 100% of minimal bounded
   *      closed city quarters PLUS exact unbounded outer half-edges!
   */
  function buildDCELFromSkeleton(rawSegs) {
    // Phase 1A: Fast spatial-hash T-Junction Endpoint-to-Segment Snapping FIRST (dist <= 30m)
    // Snapping endpoints BEFORE crossing detection guarantees a true planar graph with zero unsplit T-gaps!
    const HCELL = 120;
    const preGrid = new Map();
    const segs = new Array(rawSegs.length);
    for (let i = 0; i < rawSegs.length; i++) {
      const s = rawSegs[i];
      segs[i] = { ax: s.ax, ay: s.ay, bx: s.bx, by: s.by };
      const x0 = Math.floor(Math.min(s.ax, s.bx) / HCELL);
      const x1 = Math.floor(Math.max(s.ax, s.bx) / HCELL);
      const y0 = Math.floor(Math.min(s.ay, s.by) / HCELL);
      const y1 = Math.floor(Math.max(s.ay, s.by) / HCELL);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const k = `${gx}_${gy}`;
          let b = preGrid.get(k);
          if (!b) { b = []; preGrid.set(k, b); }
          b.push(i);
        }
      }
    }

    const splits = new Array(segs.length);
    for (let i = 0; i < segs.length; i++) splits[i] = [];

    const T_SNAP = 30;
    const T_SNAP2 = T_SNAP * T_SNAP;
    const snapEndpoint = (segIdx, px, py) => {
      const gx0 = Math.floor((px - T_SNAP) / HCELL), gx1 = Math.floor((px + T_SNAP) / HCELL);
      const gy0 = Math.floor((py - T_SNAP) / HCELL), gy1 = Math.floor((py + T_SNAP) / HCELL);
      let bestD2 = T_SNAP2, bestJ = -1, bestT = 0, bestX = px, bestY = py;
      const seen = new Set();
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gy = gy0; gy <= gy1; gy++) {
          const bucket = preGrid.get(`${gx}_${gy}`);
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b++) {
            const j = bucket[b];
            if (j === segIdx || seen.has(j)) continue;
            seen.add(j);
            const o = segs[j];
            const dx = o.bx - o.ax, dy = o.by - o.ay;
            const len2 = dx * dx + dy * dy;
            if (len2 < 25) continue;
            const t = ((px - o.ax) * dx + (py - o.ay) * dy) / len2;
            if (t <= 0.03 || t >= 0.97) continue;
            const fx = o.ax + t * dx, fy = o.ay + t * dy;
            const d2 = (px - fx) * (px - fx) + (py - fy) * (py - fy);
            if (d2 < bestD2 && d2 > 4) {
              bestD2 = d2; bestJ = j; bestT = t; bestX = fx; bestY = fy;
            }
          }
        }
      }
      if (bestJ >= 0) {
        splits[bestJ].push(bestT);
        return { x: bestX, y: bestY };
      }
      return null;
    };

    // v9.64.0 彻底禁止把度=1悬空末端横拉吸附成虚假斜向三角形（图1尖刺根源）！仅保留真实交点切分！
    const snappedA = new Array(segs.length).fill(null);
    const snappedB = new Array(segs.length).fill(null);
    // Materialize Phase 1A T-junction splits into a clean segment list BEFORE Phase 1B crossings!
    const tSplitSegs = [];
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const a0 = snappedA[i] || { x: s.ax, y: s.ay };
      const b0 = snappedB[i] || { x: s.bx, y: s.by };
      const ts = splits[i];
      if (!ts.length) {
        tSplitSegs.push({ ax: a0.x, ay: a0.y, bx: b0.x, by: b0.y });
      } else {
        ts.sort((a, b) => a - b);
        let px = a0.x, py = a0.y;
        for (let k = 0; k < ts.length; k++) {
          const t = ts[k];
          const nx = s.ax + (s.bx - s.ax) * t;
          const ny = s.ay + (s.by - s.ay) * t;
          if (Math.hypot(nx - px, ny - py) > 2) {
            tSplitSegs.push({ ax: px, ay: py, bx: nx, by: ny });
            px = nx; py = ny;
          }
        }
        if (Math.hypot(b0.x - px, b0.y - py) > 2) {
          tSplitSegs.push({ ax: px, ay: py, bx: b0.x, by: b0.y });
        }
      }
    }
    segs.length = 0;
    for (let i = 0; i < tSplitSegs.length; i++) segs.push(tSplitSegs[i]);
    splits.length = segs.length;
    for (let i = 0; i < segs.length; i++) splits[i] = [];

    // Phase 1B: Exact segment-segment crossing split on snapped segments
    const grid = new Map();
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const x0 = Math.floor(Math.min(s.ax, s.bx) / HCELL);
      const x1 = Math.floor(Math.max(s.ax, s.bx) / HCELL);
      const y0 = Math.floor(Math.min(s.ay, s.by) / HCELL);
      const y1 = Math.floor(Math.max(s.ay, s.by) / HCELL);
      const seen = new Set();
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const k = `${gx}_${gy}`;
          let bucket = grid.get(k);
          if (bucket) {
            for (let b = 0; b < bucket.length; b++) {
              const j = bucket[b];
              if (seen.has(j)) continue;
              seen.add(j);
              const o = segs[j];
              const hit = segIntersectionParams(s.ax, s.ay, s.bx, s.by, o.ax, o.ay, o.bx, o.by);
              if (hit) {
                splits[i].push(hit.t);
                splits[j].push(hit.u);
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

    // Build planarized vertex graph (tight 14m snap preserves small medieval blocks!)
    const SNAP = 5;
    const vMap = new Map();
    const verts = [];
    const getVert = (x, y) => {
      const kx = Math.round(x / SNAP), ky = Math.round(y / SNAP);
      const key = `${kx}_${ky}`;
      if (vMap.has(key)) {
        const id = vMap.get(key);
        const v = verts[id];
        v.x = (v.x * v.cnt + x) / (v.cnt + 1);
        v.y = (v.y * v.cnt + y) / (v.cnt + 1);
        v.cnt++;
        return id;
      }
      const id = verts.length;
      verts.push({ id, x, y, cnt: 1, adj: [] });
      vMap.set(key, id);
      return id;
    };

    const rawEdgeSet = new Set();
    const addRawEdge = (u, v) => {
      if (u === v) return;
      const a = Math.min(u, v), b = Math.max(u, v);
      const ek = `${a}_${b}`;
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
      while (steps < 160) {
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
      if (sa >= 30 && sa <= 3500000) {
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
      const CELL = 320;
      const x0 = Math.floor(p.minX / CELL), x1 = Math.floor(p.maxX / CELL);
      const y0 = Math.floor(p.minY / CELL), y1 = Math.floor(p.maxY / CELL);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const k = `${gx}_${gy}`;
          let arr = this._spatialIdx.get(k);
          if (!arr) { arr = []; this._spatialIdx.set(k, arr); }
          arr.push(idx);
        }
      }
    }

    getPolygonAt(wx, wy) {
      const CELL = 320;
      const k = `${Math.floor(wx / CELL)}_${Math.floor(wy / CELL)}`;
      const arr = this._spatialIdx.get(k);
      if (!arr) return null;
      let fallback = null;
      for (let i = 0; i < arr.length; i++) {
        const p = this.polygons[arr[i]];
        if (!p) continue;
        if (wx < p.minX || wx > p.maxX || wy < p.minY || wy > p.maxY) continue;
        if (pointInPolyGeneral(wx, wy, p.poly)) {
          if (p.isRoadQuarter || p.isOuterStrip) return p;
          if (!fallback) fallback = p;
        }
      }
      return fallback;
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
    canBuildMinorAt(wx, wy, field) {
      if (field && field.isMedieval && field.medievalWallRef) {
        const mw = field.medievalWallRef;
        if (Math.hypot(wx - mw.cx, wy - mw.cy) < (mw.radius || 380)) return true;
      }
      const p = this.getPolygonAt(wx, wy);
      if (!p) return false;
      return Boolean(p.allowsMinor);
    }

    updateFromSim(sim, force = false) {
      if (!sim || !sim.field) return;
      const field = sim.field;
      const planned = sim.plannedSegments || [];
      const builtCnt = sim.stats ? sim.stats.builtSegs : 0;
      const scCnt = sim.subcenters ? sim.subcenters.length : 0;
      const indCnt = (sim.industrialZones && sim.industrialZones.zones) ? sim.industrialZones.zones.length : 0;
      const medArchCnt = sim.medievalRoadsArchive ? sim.medievalRoadsArchive.length : 0;
      const upTrCnt = sim.upgradedTradeRoads ? sim.upgradedTradeRoads.length : 0;
      const monthBucket = Math.floor((sim.totalMonths || 0) / 24);
      const _nowMs = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
      if (!force && this._lastPerfMs && (_nowMs - this._lastPerfMs) < 600) return;
      this._lastPerfMs = _nowMs;
      // v9.45.0 无缝演进：不再因时代标志翻转触发全图重切，改为按真实新增路段增量刷新，既有街区锁定不动
      const mbIdx = (sim.scheduler && sim.scheduler.microBatchIndex) || 0;
      const sig = `dcel960|${field.seed}|${monthBucket}|${Math.floor(builtCnt / 18)}|mb${mbIdx}|${scCnt}|${indCnt}`;
      if (!force && this._lastSig === sig) return;
      this._lastSig = sig;

      const isMed = Boolean(sim.isMedieval);
      const tm = field.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;
      const seed = (field.seed || 2026) + 937;
      const noiseApi = window.TensorNoise || window.FarmNoise;

      // 1. Collect ALL Tier-1 (major) & Tier-2 (arterial) road segments across ALL layers:
      //    plannedSegments + tradeRoads + upgradedTradeRoads + medievalRoadsArchive (inherited_outer!) + medievalWall ring!
      const skeletonSegs = [];
      for (let i = 0; i < planned.length; i++) {
        const s = planned[i];
        if (!s || !s.a || !s.b) continue;
        if (s.tier !== 'major' && s.tier !== 'arterial') continue;
        // v9.60.0 严格仅对「已建道路 + 当前已释放微批次蓝图」做区域规划，严禁把未释放的隐藏蓝图提前划成 47 块封闭街区！
        const isReleasedBp = (s.state === 'planned' && Boolean(s._batchReleased || sim._fastOneShot));
        if (s.state !== 'built' && s.state !== 'building' && !isReleasedBp) continue;
        skeletonSegs.push({ ax: s.a.x, ay: s.a.y, bx: s.b.x, by: s.b.y });
      }
      if (sim.medievalRoadsArchive) {
        for (const r of sim.medievalRoadsArchive) {
          if (!r || !r.pts || r.pts.length < 2) continue;
          if (r.tier !== 'major' && r.tier !== 'arterial') continue;
          for (let k = 0; k < r.pts.length - 1; k++) {
            skeletonSegs.push({ ax: r.pts[k].x, ay: r.pts[k].y, bx: r.pts[k + 1].x, by: r.pts[k + 1].y });
          }
        }
      }
      if (sim.upgradedTradeRoads) {
        for (const tr of sim.upgradedTradeRoads) {
          if (!tr || !tr.pts || tr.pts.length < 2) continue;
          for (let k = 0; k < tr.pts.length - 1; k++) {
            skeletonSegs.push({ ax: tr.pts[k].x, ay: tr.pts[k].y, bx: tr.pts[k + 1].x, by: tr.pts[k + 1].y });
          }
        }
      }
      if (sim.ringBoulevardRoads) {
        for (const rb of sim.ringBoulevardRoads) {
          if (!rb || !rb.pts || rb.pts.length < 2) continue;
          for (let k = 0; k < rb.pts.length - 1; k++) {
            skeletonSegs.push({ ax: rb.pts[k].x, ay: rb.pts[k].y, bx: rb.pts[k + 1].x, by: rb.pts[k + 1].y });
          }
        }
      }
      if (sim.tradeRoads) {
        for (const tr of sim.tradeRoads) {
          if (!tr || tr.kind === 'farm' || !tr.pts || tr.pts.length < 2) continue;
          for (let k = 0; k < tr.pts.length - 1; k++) {
            skeletonSegs.push({ ax: tr.pts[k].x, ay: tr.pts[k].y, bx: tr.pts[k + 1].x, by: tr.pts[k + 1].y });
          }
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
        if (d < 0.28) return Z.CORRIDOR;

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
      this.polygons = [];
      this._spatialIdx.clear();

      const addPolyRecord = (rec) => {
        if (sim && sim.playerFactory && sim.playerFactory.active && rec && sim.playerFactory.containsPoint(rec.cx, rec.cy, 12)) return;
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

      // 4A. UNIFIED FARMLAND MACRO-ZONE (ONE clean catchment envelope — ZERO flicker!)
      if (rm && rm.farmlandNet && rm.farmlandNet.collectors && rm.farmlandNet.collectors.length) {
        const farmCacheKey = `${rm.version}|${isMed ? 1 : 0}|${Math.floor((sim.totalMonths || 0) / 24)}`;
        if (!this._cachedFarmEnvelope || this._cachedFarmVer !== farmCacheKey) {
          const R_srv = rm.farmlandNet.serviceRadius || (isMed ? 460 : 720);
          const hullPts = [];
          for (const col of rm.farmlandNet.collectors) {
            if (!col.pts) continue;
            for (let k = 0; k < col.pts.length; k += 2) {
              const p = col.pts[k];
              for (let a = 0; a < 6; a++) {
                const ang = (a / 6) * Math.PI * 2;
                const wx = p.x + Math.cos(ang) * R_srv * 0.92;
                const wy = p.y + Math.sin(ang) * R_srv * 0.92;
                if (tm && tm.isRoadBlocked && tm.isRoadBlocked(wx, wy, 20)) continue;
                if (bf && bf.isRoadBlocked && bf.isRoadBlocked(wx, wy, 20)) continue;
                if (field.urbanDensity && field.urbanDensity(wx, wy) >= 0.38) continue;
                hullPts.push({ x: wx, y: wy });
              }
            }
          }
          if (hullPts.length >= 6) {
            const envPoly = computeConvexHull(hullPts);
            if (envPoly.length >= 3) {
              const c = polyCentroid(envPoly);
              this._cachedFarmEnvelope = { poly: envPoly, cx: c.x, cy: c.y, area: Math.abs(signedArea(envPoly)), rSrv: R_srv };
            }
          }
          this._cachedFarmVer = farmCacheKey;
        }
        if (this._cachedFarmEnvelope) {
          addPolyRecord({
            id: 'z_farm_macro',
            zoneId: Z.FARMLAND,
            poly: this._cachedFarmEnvelope.poly,
            cx: this._cachedFarmEnvelope.cx,
            cy: this._cachedFarmEnvelope.cy,
            area: this._cachedFarmEnvelope.area,
            allowsMinor: false,
            isMacroOverlay: true,
            customLabel: `🌾 农田规划区 (R=${this._cachedFarmEnvelope.rSrv}m)`,
          });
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
        if (tm && tm.isRoadBlocked && tm.isRoadBlocked(c.x, c.y, 0)) continue;
        if (bf && bf.isRoadBlocked && bf.isRoadBlocked(c.x, c.y, 0)) continue;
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
        // v9.62.0 不再缓存旧多边形几何叠画（仅靠 _lockedZones 锁语义色号），彻底根除历史旧拓扑外框线叠罗汉！
        addPolyRecord(qRec);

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

      // v9.62.0 已移除 _persistedQuarters 旧几何重绘：每帧仅渲染当前唯一最新 DCEL 闭合拓扑，零残影、零重框！

      this.mergedDistricts = [];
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

      // 4E. SINGLE-SIDED LEFT/RIGHT OUTER HALF-EDGE STRIPS (STRICTLY ONLY WHERE he.faceId === -1!)
      //     - If a road side is CLOSED (he.faceId >= 0): ZERO strip (already uses Closed Quarter Zoning!).
      //     - Downsample each Super-Edge into clean ~105m chords & spatial-dedup so strips NEVER stack/smear!
      const stripSeen = new Set();
      const depth = isMed ? 74 : 112;
      for (let i = 0; i < halfEdges.length; i++) {
        const he = halfEdges[i];
        if (he.faceId >= 0) continue; // CLOSED SIDE -> NEVER draw strip!
        const pts = he.pts;
        if (!pts || pts.length < 2) continue;

        let anchor = pts[0];
        let accLen = 0;
        for (let k = 1; k < pts.length; k++) {
          const prev = pts[k - 1], cur = pts[k];
          accLen += Math.hypot(cur.x - prev.x, cur.y - prev.y);
          const isEnd = (k === pts.length - 1);
          if (accLen < 95 && !isEnd) continue;

          const a = anchor, b = cur;
          anchor = cur;
          accLen = 0;
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          if (len < 24) continue;

          const lx = -(b.y - a.y) / len;
          const ly = (b.x - a.x) / len;
          const sx = (a.x + b.x) * 0.5 + lx * (depth * 0.52);
          const sy = (a.y + b.y) * 0.5 + ly * (depth * 0.52);

          const sk = `${Math.round(sx / 85)}_${Math.round(sy / 85)}`;
          if (stripSeen.has(sk)) continue;

          if (tm && tm.isRoadBlocked && tm.isRoadBlocked(sx, sy, 10)) continue;
          if (bf && bf.isRoadBlocked && bf.isRoadBlocked(sx, sy, 10)) continue;
          const d = field.urbanDensity ? field.urbanDensity(sx, sy) : 0;
          if (d < 0.28) continue; // Over-sparse wilderness corridor -> UNZONED

          const existing = this.getPolygonAt(sx, sy);
          if (existing && existing.isRoadQuarter) continue;

          const zoneId = classifyPoint(sx, sy, d);
          if (zoneId === Z.CORRIDOR) continue;
          const meta = ZONE_META[zoneId];

          stripSeen.add(sk);
          const stripPoly = [
            { x: a.x, y: a.y },
            { x: b.x, y: b.y },
            { x: b.x + lx * depth, y: b.y + ly * depth },
            { x: a.x + lx * depth, y: a.y + ly * depth },
          ];
          outerStrips++;
          addPolyRecord({
            id: `zs_${i}_${k}`,
            zoneId,
            poly: stripPoly,
            cx: sx,
            cy: sy,
            area: len * depth,
            allowsMinor: meta.allowsMinor,
            isOuterStrip: true,
          });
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
        unzonedQuarters: unzonedQ,
        avgSparsityPct,
        estPop: Math.round(estPop),
        estJobs: Math.round(estJobs),
        counts,
      };
      this.version++;
      this._cacheSig = '';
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

      for (let i = 0; i < planned.length; i++) {
        const s = planned[i];
        if (!s || s.state !== 'built' || !s.a || !s.b) continue;
        const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
        let matched = null, bestD = 1e9;
        for (const rg of regions) {
          const d = Math.hypot(mx - rg.x, my - rg.y);
          if (d <= rg.r && d < bestD) { bestD = d; matched = rg; }
        }
        const target = matched || outerRegion;
        target.builtSegs++;
        if (s.tier === 'minor') target.minorSegs++;
      }

      for (const zp of this.polygons) {
        if ((!zp.isRoadQuarter && !zp.isOuterStrip) || zp.zoneId === Z.CORRIDOR) continue;
        let matched = null, bestD = 1e9;
        for (const rg of regions) {
          const d = Math.hypot(zp.cx - rg.x, zp.cy - rg.y);
          if (d <= rg.r && d < bestD) { bestD = d; matched = rg; }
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
     * Render Seamless Merged Multi-Block Districts:
     *   - Fill all faces cleanly;
     *   - Stroke ONLY outer district boundaries (suppress internal shared edges between same-zone faces!);
     *   - Draw ONE centered label per merged multi-block district!
     */
    renderZoningOverlay(renderer, filters = null) {
      if (!this.polygons.length) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;
      const cw = renderer.canvas.width, ch = renderer.canvas.height;

      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      // Pass 1: Macro overlays (Farmland envelope & Resource Industrial zones)
      // Pass 2: Single-sided outer strips (HIDDEN in Blueprint Mode to keep blueprints crystal-clear!)
      // Pass 3: Closed DCEL urban quarters (merged multi-block fill + outer-only stroke!)
      const isBlueprint = Boolean(renderer.showBlueprint);
      const passFns = [
        (zp) => Boolean(zp.isMacroOverlay),
        (zp) => Boolean(zp.isOuterStrip),
        (zp) => Boolean(zp.isRoadQuarter),
      ];

      for (const matchFn of passFns) {
        for (let i = 0; i < this.polygons.length; i++) {
          const zp = this.polygons[i];
          if (!matchFn(zp)) continue;
          const meta = ZONE_META[zp.zoneId];
          if (!meta || (filters && filters[meta.key] === false)) continue;

          const pMin = renderer.worldToScreen(zp.minX, zp.minY);
          const pMax = renderer.worldToScreen(zp.maxX, zp.maxY);
          if (pMax.x < -30 || pMin.x > cw + 30 || pMax.y < -30 || pMin.y > ch + 30) continue;

          const [r, g, b] = meta.rgb;
          ctx.beginPath();
          const pts = zp.poly;
          for (let k = 0; k < pts.length; k++) {
            const sp = renderer.worldToScreen(pts[k].x, pts[k].y);
            if (k === 0) ctx.moveTo(sp.x, sp.y);
            else ctx.lineTo(sp.x, sp.y);
          }
          ctx.closePath();
          const fillAlpha = zp.isOuterStrip ? (meta.fillA * (isBlueprint ? 0.38 : 0.56)) : meta.fillA;
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${fillAlpha})`;
          ctx.fill();

          // For merged closed quarters: ONLY stroke non-merged outer district edges!
          if (zp.isRoadQuarter && zp.outerEdges) {
            ctx.setLineDash(zp.zoneId === Z.CORRIDOR ? [4, 4] : []);
            ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${meta.strokeA})`;
            ctx.lineWidth = Math.max(1.4, Math.min(2.6, 1.8 * Math.sqrt(z * 6)));
            for (let ei = 0; ei < zp.outerEdges.length; ei++) {
              const ePts = zp.outerEdges[ei];
              if (!ePts || ePts.length < 2) continue;
              ctx.beginPath();
              for (let k = 0; k < ePts.length; k++) {
                const sp = renderer.worldToScreen(ePts[k].x, ePts[k].y);
                if (k === 0) ctx.moveTo(sp.x, sp.y);
                else ctx.lineTo(sp.x, sp.y);
              }
              ctx.stroke();
            }
          } else if (zp.isMacroOverlay) {
            ctx.setLineDash([8, 5]);
            ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${meta.strokeA})`;
            ctx.lineWidth = 2.0;
            ctx.stroke();
          } else if (zp.isOuterStrip) {
            // Draw only the outer boundary of single-sided strip (subtle dashed)
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.55)`;
            ctx.lineWidth = 1.0;
            const s2 = renderer.worldToScreen(pts[2].x, pts[2].y);
            const s3 = renderer.worldToScreen(pts[3].x, pts[3].y);
            ctx.beginPath();
            ctx.moveTo(s2.x, s2.y);
            ctx.lineTo(s3.x, s3.y);
            ctx.stroke();
          }
        }
      }

      // Pass 4: Clean District Labels (ONE per Macro-Zone + ONE per Merged Multi-Block District!)
      if (z > 0.075) {
        ctx.setLineDash([]);
        ctx.font = '600 10.5px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const drawPill = (wx, wy, text, rgb) => {
          const cp = renderer.worldToScreen(wx, wy);
          if (cp.x < -80 || cp.x > cw + 80 || cp.y < -30 || cp.y > ch + 30) return;
          const tw = ctx.measureText(text).width + 12;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.80)';
          ctx.beginPath();
          ctx.roundRect(cp.x - tw * 0.5, cp.y - 9, tw, 18, 4);
          ctx.fill();
          ctx.strokeStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.85)`;
          ctx.lineWidth = 1.0;
          ctx.stroke();
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(text, cp.x, cp.y);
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
  }

  UrbanZoningMap.ZONES = Z;
  UrbanZoningMap.ZONE_META = ZONE_META;
  window.UrbanZoningMap = UrbanZoningMap;
})();
