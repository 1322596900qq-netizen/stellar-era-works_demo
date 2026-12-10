/**
 * @file roads/road_graph.js
 * @description 真正统一的平面化拓扑路网图（Unified Planarized RoadGraph）与加权 A* 寻路引擎：
 * - 将所有已建道路层级（minor / arterial / major / trade / highway）合并为单一连通图；
 * - 自动执行全层级线段求交打断（Planarization）与 T 型路口端点吸附焊接（T-Junction Snapping）；
 * - 支持高速立交/出入口衔接与中世纪城门干道无缝接入，确保各种道路都能被 A* 统一规划寻路。
 * @version 3.1.0
 */
(function () {
  // 各级道路速度权重（越大越优先被 A* 选用）
  const TIER_SPEED = {
    highway: 2.6,
    trade: 1.55,
    major: 1.45,
    arterial: 1.0,
    minor: 0.68,
    ramp: 1.15,
  };

  class MinHeap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    push(item) {
      const a = this.a;
      a.push(item);
      let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (a[p].f <= a[i].f) break;
        const tmp = a[p]; a[p] = a[i]; a[i] = tmp;
        i = p;
      }
    }
    pop() {
      const a = this.a;
      if (!a.length) return null;
      const top = a[0];
      const last = a.pop();
      if (a.length) {
        a[0] = last;
        let i = 0;
        const n = a.length;
        while (true) {
          let l = i * 2 + 1, r = l + 1, s = i;
          if (l < n && a[l].f < a[s].f) s = l;
          if (r < n && a[r].f < a[s].f) s = r;
          if (s === i) break;
          const tmp = a[i]; a[i] = a[s]; a[s] = tmp;
          i = s;
        }
      }
      return top;
    }
  }

  function segIntersectStrict(ax, ay, bx, by, cx, cy, dx, dy) {
    const rX = bx - ax, rY = by - ay;
    const sX = dx - cx, sY = dy - cy;
    const denom = rX * sY - rY * sX;
    if (Math.abs(denom) < 1e-6) return null;
    const qpx = cx - ax, qpy = cy - ay;
    const t = (qpx * sY - qpy * sX) / denom;
    const u = (qpx * rY - qpy * rX) / denom;
    if (t > 0.001 && t < 0.999 && u > 0.001 && u < 0.999) {
      return { t, u, x: ax + t * rX, y: ay + t * rY };
    }
    return null;
  }

  function projectPointOnSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-6) return { t: 0, x: ax, y: ay, dist: Math.hypot(px - ax, py - ay) };
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
    const x = ax + t * dx, y = ay + t * dy;
    return { t, x, y, dist: Math.hypot(px - x, py - y) };
  }

  class UnifiedRoadGraph {
    constructor() {
      this.nodes = [];   // [{ id, x, y }]
      this.edges = [];   // [{ u, v, tier, dist, cost }]
      this.adj = [];     // adj[u] = [{ to, tier, dist, cost }]
      this.stats = { nodeCount: 0, edgeCount: 0, components: 0, tierCounts: {} };
      this._nodeGrid = new Map();
      this._cellSize = 80;
    }

    /**
     * 从当前所有已建道路（minor/arterial/major + tradeRoads + highways + interchanges）
     * 实时构建统一的平面化拓扑路网图。
     * @param {PureRoadGrowthSim} sim
     */
    buildFromSim(sim) {
      this.nodes = [];
      this.edges = [];
      this.adj = [];
      this._nodeGrid = new Map();

      const isMed = Boolean(sim.isMedieval);
      const cellSize = isMed ? 75 : 180;
      const snapTol = isMed ? 28 : 48;
      const weldTol = isMed ? 5.5 : 8.5;
      this._cellSize = cellSize;

      // 1. 收集全部已建线段
      const rawSegs = []; // { ax, ay, bx, by, tier, splits: [0, 1] }
      const pushPolyline = (pts, tier, onlyBuilt) => {
        if (!pts || pts.length < 2) return;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          if (onlyBuilt && (a.birthT > 0.5 || b.birthT > 0.5)) continue;
          const d = Math.hypot(b.x - a.x, b.y - a.y);
          if (d < 1.5) continue;
          rawSegs.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, tier, splits: [0, 1] });
        }
      };

      for (const mr of (sim.medievalRoadsArchive || [])) {
        const effTier = mr.upgraded ? 'major' : mr.tier;
        pushPolyline(mr.pts, effTier, false);
      }
      for (const rb of (sim.ringBoulevardRoads || [])) pushPolyline(rb.pts, 'major', false);
      for (const r of (sim.timedRoads || [])) pushPolyline(r.pts, r.tier, true);
      for (const tr of (sim.tradeRoads || [])) pushPolyline(tr.pts, 'trade', false);
      for (const utr of (sim.upgradedTradeRoads || [])) pushPolyline(utr.pts, 'arterial', false);
      for (const hw of (sim.timedHighways || [])) pushPolyline(hw.pts, 'highway', false);

      if (!rawSegs.length) {
        this.stats = { nodeCount: 0, edgeCount: 0, components: 0, tierCounts: {} };
        return;
      }

      // 2. 空间网格索引线段，加速跨层级求交与 T 型吸附
      const segGrid = new Map();
      const addSegToGrid = (idx, s, pad = 0) => {
        const minGx = Math.floor((Math.min(s.ax, s.bx) - pad) / cellSize);
        const maxGx = Math.floor((Math.max(s.ax, s.bx) + pad) / cellSize);
        const minGy = Math.floor((Math.min(s.ay, s.by) - pad) / cellSize);
        const maxGy = Math.floor((Math.max(s.ay, s.by) + pad) / cellSize);
        for (let gx = minGx; gx <= maxGx; gx++) {
          for (let gy = minGy; gy <= maxGy; gy++) {
            const k = `${gx},${gy}`;
            let arr = segGrid.get(k);
            if (!arr) { arr = []; segGrid.set(k, arr); }
            arr.push(idx);
          }
        }
      };
      for (let i = 0; i < rawSegs.length; i++) addSegToGrid(i, rawSegs[i], snapTol);

      // 3. 全层级精确求交打断（minor/arterial/major/trade/highway 全部交叉打断成共享路口节点！）
      const checkedPairs = new Set();
      for (const arr of segGrid.values()) {
        const len = arr.length;
        if (len < 2 || len > 450) continue;
        for (let i = 0; i < len; i++) {
          const ia = arr[i];
          const sa = rawSegs[ia];
          for (let j = i + 1; j < len; j++) {
            const ib = arr[j];
            const pairKey = ia < ib ? (ia * 100000 + ib) : (ib * 100000 + ia);
            if (checkedPairs.has(pairKey)) continue;
            checkedPairs.add(pairKey);
            const sb = rawSegs[ib];
            // v5.0 严格立交封闭隔离：高速只与高速相交切分（形成 JCT），绝不与普通地面道路平交打断！
            if ((sa.tier === 'highway') !== (sb.tier === 'highway')) continue;
            const hit = segIntersectStrict(sa.ax, sa.ay, sa.bx, sa.by, sb.ax, sb.ay, sb.bx, sb.by);
            if (hit) {
              sa.splits.push(hit.t);
              sb.splits.push(hit.u);
            }
          }
        }
      }

      // 4. T 型路口与城门/高速匝道端点吸附（将悬空端点投影焊接到邻近路段，彻底打通所有断头衔接！）
      const extraConnectors = [];
      const snapEndpoint = (px, py, srcIdx, srcTier) => {
        const gx = Math.floor(px / cellSize), gy = Math.floor(py / cellSize);
        let bestIdx = -1, bestProj = null, bestD = snapTol;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const arr = segGrid.get(`${gx + dx},${gy + dy}`);
            if (!arr) continue;
            for (let k = 0; k < arr.length; k++) {
              const ti = arr[k];
              if (ti === srcIdx) continue;
              const ts = rawSegs[ti];
              // v5.0 禁止普通地面道路端点直接吸附焊接到高速主线（只能经由 IC 匝道上下高速）
              if ((srcTier === 'highway') !== (ts.tier === 'highway')) continue;
              const pr = projectPointOnSeg(px, py, ts.ax, ts.ay, ts.bx, ts.by);
              if (pr.dist > 0.5 && pr.dist < bestD) {
                bestD = pr.dist;
                bestIdx = ti;
                bestProj = pr;
              }
            }
          }
        }
        if (bestIdx >= 0 && bestProj) {
          if (bestProj.t > 0.01 && bestProj.t < 0.99) rawSegs[bestIdx].splits.push(bestProj.t);
          extraConnectors.push({
            ax: px, ay: py, bx: bestProj.x, by: bestProj.y,
            tier: (srcTier === 'highway' || rawSegs[bestIdx].tier === 'highway') ? 'ramp' : srcTier,
          });
        }
      };

      // 对每条原始折线的起终点（或跨层邻近端点）执行 T 型吸附
      const endpointSet = new Map();
      for (let i = 0; i < rawSegs.length; i++) {
        const s = rawSegs[i];
        const k1 = `${Math.round(s.ax / 4)},${Math.round(s.ay / 4)}`;
        const k2 = `${Math.round(s.bx / 4)},${Math.round(s.by / 4)}`;
        endpointSet.set(k1, (endpointSet.get(k1) || 0) + 1);
        endpointSet.set(k2, (endpointSet.get(k2) || 0) + 1);
      }
      for (let i = 0; i < rawSegs.length; i++) {
        const s = rawSegs[i];
        const k1 = `${Math.round(s.ax / 4)},${Math.round(s.ay / 4)}`;
        const k2 = `${Math.round(s.bx / 4)},${Math.round(s.by / 4)}`;
        if (endpointSet.get(k1) === 1) snapEndpoint(s.ax, s.ay, i, s.tier);
        if (endpointSet.get(k2) === 1) snapEndpoint(s.bx, s.by, i, s.tier);
      }

      // 5. 节点焊接与建边
      const weldGrid = new Map();
      const weldCell = Math.max(10, weldTol * 2);
      // v5.0 双层节点隔离（'hw' 高架/高速层 vs 'st' 地面路网层），高架桥从主干道上方跨过绝不误焊！
      const getOrCreateNode = (x, y, layer = 'st') => {
        const gx = Math.floor(x / weldCell), gy = Math.floor(y / weldCell);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const arr = weldGrid.get(`${layer}:${gx + dx},${gy + dy}`);
            if (!arr) continue;
            for (let k = 0; k < arr.length; k++) {
              const nid = arr[k];
              const nd = this.nodes[nid];
              if (Math.hypot(nd.x - x, nd.y - y) <= weldTol) return nid;
            }
          }
        }
        const id = this.nodes.length;
        this.nodes.push({ id, x, y, layer });
        this.adj.push([]);
        const k = `${layer}:${gx},${gy}`;
        let arr = weldGrid.get(k);
        if (!arr) { arr = []; weldGrid.set(k, arr); }
        arr.push(id);
        return id;
      };

      const edgeDedup = new Set();
      const tierCounts = {};
      const addEdge = (u, v, tier) => {
        if (u === v) return;
        const ek = u < v ? `${u}_${v}` : `${v}_${u}`;
        if (edgeDedup.has(ek)) return;
        edgeDedup.add(ek);
        const nu = this.nodes[u], nv = this.nodes[v];
        const dist = Math.hypot(nv.x - nu.x, nv.y - nu.y);
        if (dist < 0.5) return;
        const speed = TIER_SPEED[tier] || 1.0;
        const cost = dist / speed;
        this.edges.push({ u, v, tier, dist, cost });
        this.adj[u].push({ to: v, tier, dist, cost });
        this.adj[v].push({ to: u, tier, dist, cost });
        tierCounts[tier] = (tierCounts[tier] || 0) + 1;
      };

      // v5.0 在 Service IC 城市出入口处切分高速与地面主干道，准备焊接匝道（ramp）
      const icRampLinks = [];
      if (!isMed && sim.timedServiceICs && sim.timedServiceICs.length) {
        for (const ic of sim.timedServiceICs) {
          let bestHwIdx = -1, bestHwProj = null, bestHwD = 150;
          let bestStIdx = -1, bestStProj = null, bestStD = 320;
          for (let i = 0; i < rawSegs.length; i++) {
            const rs = rawSegs[i];
            const pr = projectPointOnSeg(ic.x, ic.y, rs.ax, rs.ay, rs.bx, rs.by);
            if (rs.tier === 'highway') {
              if (pr.dist < bestHwD) { bestHwD = pr.dist; bestHwIdx = i; bestHwProj = pr; }
            } else {
              const wDist = rs.tier === 'major' ? pr.dist * 0.72 : pr.dist;
              if (wDist < bestStD) { bestStD = wDist; bestStIdx = i; bestStProj = pr; }
            }
          }
          if (bestHwIdx >= 0 && bestStIdx >= 0) {
            if (bestHwProj.t > 0.01 && bestHwProj.t < 0.99) rawSegs[bestHwIdx].splits.push(bestHwProj.t);
            if (bestStProj.t > 0.01 && bestStProj.t < 0.99) rawSegs[bestStIdx].splits.push(bestStProj.t);
            icRampLinks.push({ hwPt: bestHwProj, stPt: bestStProj });
          }
        }
      }

      for (const s of rawSegs) {
        const layer = s.tier === 'highway' ? 'hw' : 'st';
        s.splits.sort((a, b) => a - b);
        let prevT = s.splits[0];
        let prevN = getOrCreateNode(s.ax + (s.bx - s.ax) * prevT, s.ay + (s.by - s.ay) * prevT, layer);
        for (let i = 1; i < s.splits.length; i++) {
          const t = s.splits[i];
          if (t - prevT < 1e-4) continue;
          const curN = getOrCreateNode(s.ax + (s.bx - s.ax) * t, s.ay + (s.by - s.ay) * t, layer);
          addEdge(prevN, curN, s.tier);
          prevT = t;
          prevN = curN;
        }
      }
      for (const c of extraConnectors) {
        const layer = c.tier === 'highway' ? 'hw' : 'st';
        const u = getOrCreateNode(c.ax, c.ay, layer);
        const v = getOrCreateNode(c.bx, c.by, layer);
        addEdge(u, v, c.tier);
      }
      for (const lk of icRampLinks) {
        const u = getOrCreateNode(lk.hwPt.x, lk.hwPt.y, 'hw');
        const v = getOrCreateNode(lk.stPt.x, lk.stPt.y, 'st');
        addEdge(u, v, 'ramp');
      }

      // 6. 中世纪城门与现代高速立交匝道强制衔接（确保不同连通分量在真实枢纽处无缝打通！）
      this._bridgeHubs(sim, isMed, addEdge);

      // 建立节点空间网格供快速起终点吸附
      for (const nd of this.nodes) {
        const k = `${Math.floor(nd.x / cellSize)},${Math.floor(nd.y / cellSize)}`;
        let arr = this._nodeGrid.get(k);
        if (!arr) { arr = []; this._nodeGrid.set(k, arr); }
        arr.push(nd.id);
      }

      // 统计连通分量并自动疏通孤立微片段（将小分量焊接到主连通网的最近路口，避免出现死岛！）
      const computeComponents = () => {
        const compId = new Int32Array(this.nodes.length).fill(-1);
        const compNodes = [];
        for (let i = 0; i < this.nodes.length; i++) {
          if (compId[i] !== -1 || this.adj[i].length === 0) continue;
          const cid = compNodes.length;
          const list = [];
          const q = [i];
          compId[i] = cid;
          while (q.length) {
            const u = q.pop();
            list.push(u);
            for (const e of this.adj[u]) {
              if (compId[e.to] === -1) { compId[e.to] = cid; q.push(e.to); }
            }
          }
          compNodes.push(list);
        }
        return { compId, compNodes };
      };

      let { compId, compNodes } = computeComponents();
      if (compNodes.length > 1) {
        // 找到最大主连通分量
        let mainCid = 0;
        for (let c = 1; c < compNodes.length; c++) {
          if (compNodes[c].length > compNodes[mainCid].length) mainCid = c;
        }
        const maxBridgeDist = isMed ? 110 : 240;
        for (let c = 0; c < compNodes.length; c++) {
          if (c === mainCid) continue;
          let bestU = -1, bestV = -1, bestD = maxBridgeDist;
          const list = compNodes[c];
          const step = Math.max(1, Math.floor(list.length / 40));
          for (let li = 0; li < list.length; li += step) {
            const u = list[li];
            const nu = this.nodes[u];
            const gx = Math.floor(nu.x / cellSize), gy = Math.floor(nu.y / cellSize);
            for (let dx = -2; dx <= 2; dx++) {
              for (let dy = -2; dy <= 2; dy++) {
                const arr = this._nodeGrid.get(`${gx + dx},${gy + dy}`);
                if (!arr) continue;
                for (let k = 0; k < arr.length; k++) {
                  const v = arr[k];
                  if (compId[v] !== mainCid) continue;
                  const d = Math.hypot(this.nodes[v].x - nu.x, this.nodes[v].y - nu.y);
                  if (d < bestD) { bestD = d; bestU = u; bestV = v; }
                }
              }
            }
          }
          if (bestU >= 0 && bestV >= 0) {
            addEdge(bestU, bestV, isMed ? 'major' : 'ramp');
          }
        }
        ({ compId, compNodes } = computeComponents());
      }

      let mainCid = 0;
      for (let c = 1; c < compNodes.length; c++) {
        if (compNodes[c].length > compNodes[mainCid].length) mainCid = c;
      }
      this._compId = compId;
      this._mainCid = mainCid;
      const comps = compNodes.length;

      this.stats = {
        nodeCount: this.nodes.length,
        edgeCount: this.edges.length,
        components: comps,
        tierCounts,
      };
    }

    /** @private */
    _bridgeHubs(sim, isMed, addEdge) {
      // A. 中世纪城门内外连接：将城门内侧最近城内节点与城门外侧贸易干道节点用城门通道连起来
      if (isMed && sim.medievalGates && sim.medievalGates.length) {
        for (const g of sim.medievalGates) {
          const inX = g.x - g.nx * 24, inY = g.y - g.ny * 24;
          const outX = g.x + g.nx * 24, outY = g.y + g.ny * 24;
          let bestIn = -1, bestInD = 120, bestOut = -1, bestOutD = 120;
          for (let i = 0; i < this.nodes.length; i++) {
            const nd = this.nodes[i];
            const di = Math.hypot(nd.x - inX, nd.y - inY);
            if (di < bestInD) { bestInD = di; bestIn = i; }
            const do2 = Math.hypot(nd.x - outX, nd.y - outY);
            if (do2 < bestOutD) { bestOutD = do2; bestOut = i; }
          }
          if (bestIn >= 0 && bestOut >= 0 && bestIn !== bestOut) {
            addEdge(bestIn, bestOut, 'trade');
          }
        }
      }
      // B. 现代立交匝道：将立交半径内的城市主干节点与高速节点焊接连通
      if (!isMed && sim.timedInterchanges && sim.timedInterchanges.length) {
        for (const ic of sim.timedInterchanges) {
          let hwNode = -1, hwD = 220, streetNode = -1, stD = 260;
          for (let i = 0; i < this.nodes.length; i++) {
            const nd = this.nodes[i];
            const d = Math.hypot(nd.x - ic.x, nd.y - ic.y);
            if (d > 260) continue;
            const hasHw = this.adj[i].some((e) => e.tier === 'highway');
            const hasSt = this.adj[i].some((e) => e.tier !== 'highway');
            if (hasHw && d < hwD) { hwD = d; hwNode = i; }
            if (hasSt && d < stD) { stD = d; streetNode = i; }
          }
          if (hwNode >= 0 && streetNode >= 0 && hwNode !== streetNode) {
            addEdge(hwNode, streetNode, 'ramp');
          }
        }
      }
      // C. 现代高速起终点接入资源小镇中心街网
      if (!isMed && sim.timedHighways && sim.timedHighways.length) {
        for (const hw of sim.timedHighways) {
          if (!hw.pts || hw.pts.length < 2) continue;
          for (const endPt of [hw.pts[0], hw.pts[hw.pts.length - 1]]) {
            let hwNode = -1, hwD = 80, stNode = -1, stD = 320;
            for (let i = 0; i < this.nodes.length; i++) {
              const nd = this.nodes[i];
              const d = Math.hypot(nd.x - endPt.x, nd.y - endPt.y);
              if (d > 320) continue;
              const hasHw = this.adj[i].some((e) => e.tier === 'highway');
              const hasSt = this.adj[i].some((e) => e.tier !== 'highway');
              if (hasHw && d < hwD) { hwD = d; hwNode = i; }
              if (hasSt && d < stD) { stD = d; stNode = i; }
            }
            if (hwNode >= 0 && stNode >= 0 && hwNode !== stNode) {
              addEdge(hwNode, stNode, 'ramp');
            }
          }
        }
      }
    }

    findNearestNode(wx, wy, preferMainComp = true) {
      const gx = Math.floor(wx / this._cellSize), gy = Math.floor(wy / this._cellSize);
      let bestId = -1, bestD = Infinity;
      const checkNode = (id, onlyMain) => {
        if (!this.adj[id] || !this.adj[id].length) return;
        if (onlyMain && this._compId && this._compId[id] !== this._mainCid) return;
        const nd = this.nodes[id];
        const d = Math.hypot(nd.x - wx, nd.y - wy);
        if (d < bestD) { bestD = d; bestId = id; }
      };

      // 先在局部网格快速搜索（覆盖城区内点击）
      for (let r = 1; r <= 4 && bestId < 0; r++) {
        for (let dx = -r; dx <= r; dx++) {
          for (let dy = -r; dy <= r; dy++) {
            const arr = this._nodeGrid.get(`${gx + dx},${gy + dy}`);
            if (!arr) continue;
            for (let k = 0; k < arr.length; k++) checkNode(arr[k], preferMainComp);
          }
        }
      }
      // 城外无道路区域兜底：全图线性扫描寻找最近主路网节点（不设距离上限，城外任意点都能找到最近道路！）
      if (bestId < 0) {
        for (let i = 0; i < this.nodes.length; i++) checkNode(i, preferMainComp);
      }
      if (bestId < 0 && preferMainComp) {
        for (let i = 0; i < this.nodes.length; i++) checkNode(i, false);
      }
      return bestId;
    }

    /**
     * 加权 A* 最短路寻路（按各级道路速度权重寻优，自动串联支路/次干/主干/商道/高速）。
     */
    findPath(startPt, endPt) {
      const n = this.nodes.length;
      if (!n) return { found: false, reason: '路网为空' };
      const sId = this.findNearestNode(startPt.x, startPt.y, true);
      const eId = this.findNearestNode(endPt.x, endPt.y, true);
      if (sId < 0 || eId < 0) return { found: false, reason: '起终点附近未找到已建道路' };
      if (sId === eId) {
        return { found: true, startNode: this.nodes[sId], endNode: this.nodes[eId], segments: [], totalDist: 0, tierDist: {} };
      }

      const gScore = new Float64Array(n).fill(Infinity);
      const cameFrom = new Int32Array(n).fill(-1);
      const cameTier = new Array(n);
      const cameDist = new Float64Array(n);
      const closed = new Uint8Array(n);
      const target = this.nodes[eId];
      const maxSpeed = 2.6;

      gScore[sId] = 0;
      const heap = new MinHeap();
      heap.push({ id: sId, f: Math.hypot(this.nodes[sId].x - target.x, this.nodes[sId].y - target.y) / maxSpeed });

      while (heap.size) {
        const cur = heap.pop();
        const u = cur.id;
        if (u === eId) break;
        if (closed[u]) continue;
        closed[u] = 1;
        const gU = gScore[u];
        const edges = this.adj[u];
        for (let i = 0; i < edges.length; i++) {
          const e = edges[i];
          if (closed[e.to]) continue;
          const ng = gU + e.cost;
          if (ng < gScore[e.to]) {
            gScore[e.to] = ng;
            cameFrom[e.to] = u;
            cameTier[e.to] = e.tier;
            cameDist[e.to] = e.dist;
            const nd = this.nodes[e.to];
            const h = Math.hypot(nd.x - target.x, nd.y - target.y) / maxSpeed;
            heap.push({ id: e.to, f: ng + h });
          }
        }
      }

      if (cameFrom[eId] < 0) {
        return { found: false, startNode: this.nodes[sId], endNode: this.nodes[eId], reason: '两点当前不在同一连通道路网内' };
      }

      const segments = [];
      const tierDist = {};
      let totalDist = 0;
      let cur = eId;
      while (cur !== sId && cur >= 0) {
        const prev = cameFrom[cur];
        const tier = cameTier[cur];
        const dist = cameDist[cur];
        segments.push({ a: this.nodes[prev], b: this.nodes[cur], tier, dist });
        tierDist[tier] = (tierDist[tier] || 0) + dist;
        totalDist += dist;
        cur = prev;
      }
      segments.reverse();
      return {
        found: true,
        startNode: this.nodes[sId],
        endNode: this.nodes[eId],
        segments,
        totalDist,
        tierDist,
      };
    }
  }

  window.UnifiedRoadGraph = UnifiedRoadGraph;
})();
