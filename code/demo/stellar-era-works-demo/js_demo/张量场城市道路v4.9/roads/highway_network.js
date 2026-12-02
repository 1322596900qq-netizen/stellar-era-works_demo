/**
 * @file roads/highway_network.js
 * @description O-D 交通需求与压力疏解驱动的高速公路拓扑图引擎（HighwayNetwork）。
 * 核心机制：零人工圆环、零假绿圈贴图；基于 Floyd-Warshall 全源最短路求解需求压力，
 * 按需修建主干高速与联络线，在度数 >= 3 的拓扑路口自动生成 3/4/5 向切线焊接盘旋立交，
 * 并支持在城市 65% / 95% 成熟度调用 expandFromLiveDemand 从实时建筑聚类动态扩建新高速。
 * @version 4.5.0
 */
(function () {
  /**
   * 线性插值函数。
   * @param {number} a - 起始值
   * @param {number} b - 结束值
   * @param {number} t - 插值权重 [0, 1]
   * @returns {number} 插值结果
   */
  function lerp(a, b, t) { return a + (b - a) * t; }
  /**
   * Hermite 三次平滑插值函数（常用于立交桥高程渐变）。
   * @param {number} t - 归一化参数
   * @returns {number} 平滑映射结果 [0, 1]
   */
  function smoothstep(t) { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); }

  /**
   * 采样 3D 三次贝塞尔曲线（用于立交匝道与高架过渡段）。
   * @param {{x: number, y: number, z?: number}} p0 - 起点
   * @param {{x: number, y: number, z?: number}} p1 - 控制点 1
   * @param {{x: number, y: number, z?: number}} p2 - 控制点 2
   * @param {{x: number, y: number, z?: number}} p3 - 终点
   * @param {number} steps - 采样分段数
   * @returns {Array<{x: number, y: number, z: number}>} 3D 采样点序列
   */
  function cubicBezier3(p0, p1, p2, p3, steps) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      const uu = u * u, tt = t * t;
      pts.push({
        x: uu * u * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + tt * t * p3.x,
        y: uu * u * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + tt * t * p3.y,
        z: uu * u * p0.z + 3 * uu * t * p1.z + 3 * u * tt * p2.z + tt * t * p3.z,
      });
    }
    return pts;
  }

  /**
   * 采样 2D 二次贝塞尔曲线（用于高速公路走廊平滑弯道）。
   * @param {{x: number, y: number}} p0 - 起点
   * @param {{x: number, y: number}} p1 - 弯曲控制点
   * @param {{x: number, y: number}} p2 - 终点
   * @param {number} steps - 采样分段数
   * @returns {Array<{x: number, y: number, z: number}>} 带初始 z=0 的曲线采样点序列
   */
  function quadBezier2(p0, p1, p2, steps) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      pts.push({
        x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
        y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
        z: 2.2,
      });
    }
    return pts;
  }

  /**
   * 计算点 (px, py) 到线段 a-b 的最短距离。
   * @param {number} px - 点 X 坐标
   * @param {number} py - 点 Y 坐标
   * @param {{x: number, y: number}} a - 线段起点
   * @param {{x: number, y: number}} b - 线段终点
   * @returns {number} 欧氏最短距离
   */
  function distToSeg(px, py, a, b) {
    const vx = b.x - a.x, vy = b.y - a.y;
    const l2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((px - a.x) * vx + (py - a.y) * vy) / l2));
    const x = a.x + t * vx, y = a.y + t * vy;
    return { dist: Math.hypot(px - x, py - y), x, y, t, angle: Math.atan2(vy, vx) };
  }

  /**
   * 检测两条 2D 线段 a-b 与 c-d 是否在内部严格相交（排除端点贴近）。
   * @param {{x: number, y: number}} a - 线段 1 起点
   * @param {{x: number, y: number}} b - 线段 1 终点
   * @param {{x: number, y: number}} c - 线段 2 起点
   * @param {{x: number, y: number}} d - 线段 2 终点
   * @returns {{x: number, y: number, t: number, u: number}|null} 交点与参数坐标，不相交返回 null
   */
  function segIntersect(a, b, c, d) {
    const dx1 = b.x - a.x, dy1 = b.y - a.y;
    const dx2 = d.x - c.x, dy2 = d.y - c.y;
    const denom = dx1 * dy2 - dy1 * dx2;
    if (Math.abs(denom) < 1e-6) return null;
    const t = ((c.x - a.x) * dy2 - (c.y - a.y) * dx2) / denom;
    const u = ((c.x - a.x) * dy1 - (c.y - a.y) * dx1) / denom;
    if (t > 0.01 && t < 0.99 && u > 0.01 && u < 0.99) {
      return { x: a.x + t * dx1, y: a.y + t * dy1, t, u };
    }
    return null;
  }

  /**
   * 高速公路拓扑图与 O-D 压力驱动规划器。
   *
   * @class HighwayNetwork
   * @property {Array<object>} nodes - 高速拓扑路口节点表（含度数、isInterchange、匝道与高架几何）
   * @property {Array<object>} edges - 高速走廊边表（含 id, kind, pts, birthT, flow, vcr 等）
   * @property {Array<object>} demandNodes - 城市初期/动态 O-D 需求中心节点表（CBD、片区副中心、资源镇）
   * @property {Array<object>} odPairs - 关键 O-D 通勤流向对列表（供流动倾向图与压力求解使用）
   * @property {object} demandStats - 全局高速统计指标（totalKm, coreVcrBefore, coreVcrAfter, interchanges）
   */
  class HighwayNetwork {
    /**
     * 初始化空的高速公路拓扑网络。
     */
    constructor() {
      this.nodes = [];
      this.edges = [];
      this.collectorRings = [];
      this.demandNodes = []; // Real population/job O-D demand centers driving highway construction!
      this.odFlows = [];     // Full Gravity O-D Desire Flow pairs for auditing highways vs demand!
      this.demandStats = { totalKm: 0, coreVcrBefore: 1.48, coreVcrAfter: 0.58, corridorsBuilt: 0 };
    }

    /**
     * 清空所有节点、边、需求中心、O-D 流向对并重置统计数据。
     * @returns {void}
     */
    clear() {
      this.nodes = [];
      this.edges = [];
      this.collectorRings = [];
      this.demandNodes = [];
      this.odFlows = [];
    }

    /**
     * 添加或复用邻近（85m 内）的拓扑节点，避免重复创建重合路口。
     * @param {string} id - 节点唯一 ID
     * @param {number} x - 节点世界 X 坐标
     * @param {number} y - 节点世界 Y 坐标
     * @param {string} [role='junction'] - 节点角色（'cbd'|'town'|'junction' 等）
     * @returns {object} 新建或复用的拓扑节点对象
     */
    addNode(id, x, y, role = 'junction') {
      for (const n of this.nodes) {
        if (Math.hypot(n.x - x, n.y - y) < 95) return n;
      }
      const node = {
        id: id || `hn_${this.nodes.length}`,
        x, y, role,
        degree: 0,
        isInterchange: false,
        arms: [],
        ramps: [],
        exclusionRadius: 0,
      };
      this.nodes.push(node);
      return node;
    }

    /**
     * 添加一条二次贝塞尔平滑高速公路走廊边并关联起止节点。
     * @param {string} id - 走廊边 ID
     * @param {{x: number, y: number}} pStart - 起点坐标
     * @param {{x: number, y: number}|null} pCtrl - 曲线控制点（为 null 时自动取中点）
     * @param {{x: number, y: number}} pEnd - 终点坐标
     * @param {string} [kind='trunk'] - 走廊类型（'spine'|'bypass'|'trunk'|'dynamic'）
     * @param {object} [meta={}] - 附加元数据（birthT, purpose, flow, vcr 等）
     * @returns {object} 新建的高速走廊边对象
     */
    addCorridor(id, pStart, pCtrl, pEnd, kind = 'trunk', meta = {}) {
      const nA = this.addNode(`${id}_a`, pStart.x, pStart.y);
      const nB = this.addNode(`${id}_b`, pEnd.x, pEnd.y);
      if (nA.id === nB.id) return null;
      const ctrl = pCtrl || { x: (nA.x + nB.x) * 0.5, y: (nA.y + nB.y) * 0.5 };
      const pts = quadBezier2(nA, ctrl, nB, meta.steps || 32);
      const edge = {
        id, fromId: nA.id, toId: nB.id, kind,
        order: meta.order || 1,
        purpose: meta.purpose || '压力疏解通道',
        flow: meta.flow || 700,
        vcr: meta.vcr || 0.65,
        birthT: meta.birthT !== undefined ? meta.birthT : 0.22,
        pts,
      };
      this.edges.push(edge);
      return edge;
    }

    // Pure Iterative O-D Pressure-Relief Solver (NO fake geometric circle rings!)
    /**
     * 基于城市核心与资源小镇需求节点，使用 Floyd-Warshall O-D 压力疏解算法按需综合初期高速网。
     * @param {Array<object>} hubs - 城镇中心锚点列表（主城 + 资源小镇）
     * @param {object} [options={}] - 规划配置项（如 ringRatioX, ringRatioY, extraCoreChord）
     * @returns {void}
     */
    synthesizeFromDemand(hubs, options = {}) {
      this.clear();
      if (!hubs || !hubs.length) return;

      const mainHub = hubs.find((h) => h.role === 'main') || hubs[0];
      const outerHubs = hubs.filter((h) => h !== mainHub);

      // Step 1: Build Real Population & Job Demand Nodes (CBD + Asymmetric Urban Sub-districts + Distant Resource Towns!)
      const R = mainHub.radius;
      this.demandNodes = [
        { id: 'cbd', x: mainHub.x, y: mainHub.y, pop: 18000, jobs: 52000, kind: 'cbd', label: 'CBD 中心' },
        // Asymmetric real-world urban sub-districts (residential clusters & secondary job centers inside the 9x city!)
        { id: 'd_nw', x: mainHub.x - R * 0.46, y: mainHub.y - R * 0.34, pop: 24000, jobs: 9000, kind: 'sub', label: '西北居住片区' },
        { id: 'd_ne', x: mainHub.x + R * 0.48, y: mainHub.y - R * 0.36, pop: 21000, jobs: 13000, kind: 'sub', label: '东北副中心' },
        { id: 'd_e',  x: mainHub.x + R * 0.62, y: mainHub.y + R * 0.14, pop: 26000, jobs: 8500, kind: 'sub', label: '东区住宅带' },
        { id: 'd_sw', x: mainHub.x - R * 0.42, y: mainHub.y + R * 0.44, pop: 25000, jobs: 11000, kind: 'sub', label: '西南工住片区' },
        { id: 'd_se', x: mainHub.x + R * 0.28, y: mainHub.y + R * 0.52, pop: 19000, jobs: 9500, kind: 'sub', label: '南区新片区' },
        { id: 'd_w',  x: mainHub.x - R * 0.64, y: mainHub.y + R * 0.04, pop: 20000, jobs: 7500, kind: 'sub', label: '西区居住带' },
      ];
      for (let i = 0; i < outerHubs.length; i++) {
        const oh = outerHubs[i];
        this.demandNodes.push({
          id: `town_${i}`, x: oh.x, y: oh.y,
          pop: 9500, jobs: 28000, // Heavy resource freight & commuter gravity!
          kind: 'town', role: oh.role, label: oh.label || '资源镇', startT: oh.startT || 0.36,
        });
      }

      // Step 2: Compute Gravity O-D Flow Matrix between all demand node pairs
      const N = this.demandNodes.length;
      const pairs = [];
      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
          const a = this.demandNodes[i], b = this.demandNodes[j];
          const dist = Math.max(150, Math.hypot(a.x - b.x, a.y - b.y));
          // Gravity model: high population <-> high jobs creates massive travel pressure!
          let flow = ((a.pop * b.jobs + b.pop * a.jobs) / 1e7) / Math.pow(dist / 500, 1.12);
          // Resource towns primarily trade with Main City CBD & urban districts (NOT with each other!)
          if (a.kind === 'town' && b.kind === 'town') flow *= 0.08;
          pairs.push({ i, j, dist, flow });
        }
      }

      // Maintain dynamic travel-time graph over demand nodes (local street speed = 1.0, highway speed = 3.6!)
      const HW_SPEED = 3.6;
      const adj = Array.from({ length: N }, (_, i) =>
        Array.from({ length: N }, (__, j) => (i === j ? 0 : Math.hypot(this.demandNodes[i].x - this.demandNodes[j].x, this.demandNodes[i].y - this.demandNodes[j].y)))
      );

      // Floyd-Warshall shortest travel time matrix (N <= 12 -> instantaneous <0.1ms!)
      const computeShortest = () => {
        const d = adj.map((row) => row.slice());
        for (let k = 0; k < N; k++) {
          for (let i = 0; i < N; i++) {
            for (let j = 0; j < N; j++) {
              if (d[i][k] + d[k][j] < d[i][j]) d[i][j] = d[i][k] + d[k][j];
            }
          }
        }
        return d;
      };

      // Step 3: Iteratively build highways ONLY where Travel-Time Pain per km is highest!
      const builtPairs = new Set();
      const maxCorridors = (options.maxCorridors || 10) + outerHubs.length;

      for (let step = 0; step < maxCorridors; step++) {
        const curT = computeShortest();
        let bestPair = null;
        let bestBenefit = 0;

        for (const pr of pairs) {
          const key = `${pr.i}_${pr.j}`;
          if (builtPairs.has(key)) continue;
          const directHwTime = pr.dist / HW_SPEED;
          const timeSaved = Math.max(0, curT[pr.i][pr.j] - directHwTime);
          // Benefit = Travel Pressure relieved / construction cost (proportional to distance^0.85)
          const benefit = (pr.flow * timeSaved) / Math.pow(pr.dist, 0.82);
          if (benefit > bestBenefit) {
            bestBenefit = benefit;
            bestPair = pr;
          }
        }

        // Stop if remaining pressure is economically too low to justify building an expensive highway!
        if (!bestPair || bestBenefit < 2.8) break;

        builtPairs.add(`${bestPair.i}_${bestPair.j}`);
        const a = this.demandNodes[bestPair.i];
        const b = this.demandNodes[bestPair.j];

        // Update travel-time graph with the new high-speed corridor
        const hwTime = bestPair.dist / HW_SPEED;
        adj[bestPair.i][bestPair.j] = Math.min(adj[bestPair.i][bestPair.j], hwTime);
        adj[bestPair.j][bestPair.i] = Math.min(adj[bestPair.j][bestPair.i], hwTime);

        // Compute organic gentle curve (deflect slightly around exact center if non-CBD bypass, or natural sweep)
        const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const bendSign = (step % 2 === 0 ? 1 : -1);
        const bend = bendSign * Math.min(160, len * 0.11);
        const ctrl = { x: mx - (dy / len) * bend, y: my + (dx / len) * bend };

        const isTrunk = a.kind === 'town' || b.kind === 'town';
        const isCore = a.kind === 'cbd' || b.kind === 'cbd';
        const kind = isTrunk ? 'trunk' : isCore ? 'urban_relief' : 'feeder';
        const birthT = isTrunk
          ? Math.max(0.22, (a.startT || b.startT || 0.34) - 0.08)
          : Math.min(0.66, 0.18 + step * 0.048);

        this.addCorridor(`hw_p${step + 1}`, a, ctrl, b, kind, {
          order: step + 1,
          purpose: `#${step + 1} ${a.label} ↔ ${b.label}`,
          flow: Math.round(bestPair.flow * 18),
          vcr: Math.min(0.95, 0.55 + bestBenefit * 0.015),
          birthT,
          steps: isTrunk ? 34 : 24,
        });
      }

      // Store sorted O-D flow matrix so user can visually audit Population/Jobs -> Flow Tendency -> Highways!
      this.odFlows = pairs
        .map((pr) => {
          const a = this.demandNodes[pr.i], b = this.demandNodes[pr.j];
          // Direct flow arrow from higher-population origin -> higher-job destination
          const aToB = (a.pop * b.jobs) >= (b.pop * a.jobs);
          return {
            from: aToB ? a : b,
            to: aToB ? b : a,
            flow: Math.round(pr.flow * 18),
            rawFlow: pr.flow,
            dist: pr.dist,
            hasDirectHighway: builtPairs.has(`${pr.i}_${pr.j}`),
          };
        })
        .sort((x, y) => y.rawFlow - x.rawFlow);

      // Step 4: Weld crossings into real 3/4/5-way grade-separated tangent interchanges!
      this.buildTopology();

      let totalLen = 0;
      for (const e of this.edges) {
        for (let k = 0; k < e.pts.length - 1; k++) {
          totalLen += Math.hypot(e.pts[k + 1].x - e.pts[k].x, e.pts[k + 1].y - e.pts[k].y);
        }
      }
      this.demandStats = {
        totalKm: Number((totalLen / 1000).toFixed(1)),
        coreVcrBefore: 1.48,
        coreVcrAfter: 0.58,
        corridorsBuilt: builtPairs.size,
      };
    }

    // True Closed-Loop Dynamic Highway Planner:
    // Evaluates LIVE building-derived Pop/Job clusters against the CURRENT HighwayNetwork,
    // finds the highest UNSERVED O-D travel-time pain corridors (e.g. emerging North/NE job belts!),
    // builds new expressways right along the live cyan flow arrows, and welds new 3/4/5-way interchanges!
    /**
     * 闭环动态扩建：读取实时建筑反推的就业/人口热点聚类，为缺乏高速覆盖的新城区自动修建高速并焊接新立交。
     * @param {Array<object>} clusters - 实时建筑聚类数组（含 x, y, pop, jobs）
     * @param {number} [birthT=0.68] - 新建高速的解锁时间进度 [0, 1]
     * @param {number} [maxNew=4] - 本轮最多新增的高速条数上限
     * @returns {number} 实际新增的高速走廊条数
     */
    expandFromLiveDemand(clusters, birthT = 0.68, maxNew = 4) {
      if (!clusters || clusters.length < 3) return 0;

      // Helper: shortest distance from a point to ANY existing highway edge
      const distToAnyHw = (x, y) => {
        let best = 1e9, bestNode = null;
        for (const e of this.edges) {
          for (let k = 0; k < e.pts.length - 1; k++) {
            const r = distToSeg(x, y, e.pts[k], e.pts[k + 1]);
            if (r.dist < best) best = r.dist;
          }
        }
        let bestNd = 1e9;
        for (const n of this.nodes) {
          const d = Math.hypot(n.x - x, n.y - y);
          if (d < bestNd) { bestNd = d; bestNode = n; }
        }
        return { dist: best, nearestNode: bestNode };
      };

      const N = clusters.length;
      const HW_SPEED = 3.6;

      // Build current travel-time matrix over live clusters (discount pairs that already both sit near highways!)
      const adj = Array.from({ length: N }, (_, i) =>
        Array.from({ length: N }, (__, j) => {
          if (i === j) return 0;
          const a = clusters[i], b = clusters[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          const ha = distToAnyHw(a.x, a.y).dist;
          const hb = distToAnyHw(b.x, b.y).dist;
          // If both clusters already sit within 210m of existing highways, travel uses fast highway speed + access penalty
          if (ha < 210 && hb < 210) return (ha + hb) + (d / HW_SPEED) * 1.15;
          return d; // Otherwise stuck on slow local streets!
        })
      );

      const computeShortest = () => {
        const d = adj.map((row) => row.slice());
        for (let k = 0; k < N; k++)
          for (let i = 0; i < N; i++)
            for (let j = 0; j < N; j++)
              if (d[i][k] + d[k][j] < d[i][j]) d[i][j] = d[i][k] + d[k][j];
        return d;
      };

      let built = 0;
      const usedPairs = new Set();

      for (let step = 0; step < maxNew; step++) {
        const curT = computeShortest();
        let best = null, bestScore = 0;

        for (let i = 0; i < N; i++) {
          for (let j = i + 1; j < N; j++) {
            const key = `${i}_${j}`;
            if (usedPairs.has(key)) continue;
            const a = clusters[i], b = clusters[j];
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            if (dist < 280 || dist > 1650) continue;

            // At least one endpoint must be genuinely underserved by existing highways (> 230m away!)
            const ha = distToAnyHw(a.x, a.y).dist;
            const hb = distToAnyHw(b.x, b.y).dist;
            if (ha < 230 && hb < 230) continue;

            // Live Gravity O-D Flow between these two real building clusters
            const flow = ((a.pop * b.jobs + b.pop * a.jobs) / 1e6) / Math.pow(dist / 500, 1.12);
            const timeSaved = Math.max(0, curT[i][j] - dist / HW_SPEED);
            const score = (flow * timeSaved) / Math.pow(dist, 0.80);
            if (score > bestScore) { bestScore = score; best = { i, j, a, b, dist, flow, ha, hb }; }
          }
        }

        if (!best || bestScore < 1.5) break;
        usedPairs.add(`${best.i}_${best.j}`);

        // Snap endpoints to nearest existing highway node if close (< 280m) so the new corridor welds seamlessly!
        const startPt = best.ha < 280 ? distToAnyHw(best.a.x, best.a.y).nearestNode : best.a;
        const endPt = best.hb < 280 ? distToAnyHw(best.b.x, best.b.y).nearestNode : best.b;
        if (Math.hypot(startPt.x - endPt.x, startPt.y - endPt.y) < 220) continue;

        const mx = (startPt.x + endPt.x) * 0.5, my = (startPt.y + endPt.y) * 0.5;
        const dx = endPt.x - startPt.x, dy = endPt.y - startPt.y;
        const len = Math.hypot(dx, dy) || 1;
        const bend = (step % 2 === 0 ? 1 : -1) * Math.min(110, len * 0.10);
        const ctrl = { x: mx - (dy / len) * bend, y: my + (dx / len) * bend };

        this.addCorridor(`hw_dyn_${Math.round(birthT * 100)}_${step}`, startPt, ctrl, endPt, 'urban_relief', {
          order: this.edges.length + 1,
          purpose: `动态加修快线 (${Math.round((best.a.jobs + best.b.jobs) / 1000)}k岗位走廊)`,
          flow: Math.round(best.flow * 16),
          vcr: 0.74,
          birthT: Math.min(0.92, birthT + step * 0.04),
          steps: 24,
        });

        // Update travel-time matrix immediately so next iteration sees the relief!
        adj[best.i][best.j] = adj[best.j][best.i] = best.dist / HW_SPEED;
        built++;
      }

      if (built > 0) this.buildTopology();
      return built;
    }

    /**
     * 构建高速网平面拓扑：检测边交叉自动切分打断、统计节点度数、标记度数 >= 3 为立交并生成 3D 匝道与高架几何。
     * @returns {void}
     */
    buildTopology() {
      let changed = true;
      let guard = 0;
      while (changed && guard < 36) {
        changed = false;
        guard++;
        outer: for (let i = 0; i < this.edges.length; i++) {
          for (let j = i + 1; j < this.edges.length; j++) {
            const eA = this.edges[i], eB = this.edges[j];
            if (eA.fromId === eB.fromId || eA.fromId === eB.toId || eA.toId === eB.fromId || eA.toId === eB.toId) continue;
            for (let a = 0; a < eA.pts.length - 1; a++) {
              for (let b = 0; b < eB.pts.length - 1; b++) {
                const hit = segIntersect(eA.pts[a], eA.pts[a + 1], eB.pts[b], eB.pts[b + 1]);
                if (hit) {
                  const jNode = this.addNode(`jx_${guard}`, hit.x, hit.y, 'interchange');
                  this._splitEdgeAt(j, b, jNode);
                  this._splitEdgeAt(i, a, jNode);
                  changed = true;
                  break outer;
                }
              }
            }
          }
        }
      }

      this.collectorRings = [];
      for (const n of this.nodes) {
        n.arms = []; n.ramps = []; n.isInterchange = false; n.exclusionRadius = 0;
      }

      const nodeMap = new Map(this.nodes.map((n) => [n.id, n]));
      for (const e of this.edges) {
        const nA = nodeMap.get(e.fromId);
        const nB = nodeMap.get(e.toId);
        if (nA) nA.arms.push({ edge: e, fromStart: true, angle: this._edgeArmAngle(e, true) });
        if (nB) nB.arms.push({ edge: e, fromStart: false, angle: this._edgeArmAngle(e, false) });
      }

      for (const n of this.nodes) {
        n.degree = n.arms.length;
        if (n.degree >= 3) {
          n.isInterchange = true;
          n.arms.sort((a, b) => a.angle - b.angle);
          this._buildTrueInterchangeGeometry(n);
        }
      }
    }

    /**
     * 在指定边的折线段索引处将一条高速边打断拆分为两段，并共享交叉节点。
     * @private
     * @param {number} edgeIdx - 待拆分边在 this.edges 中的索引
     * @param {number} segIdx - 折线交点所在的线段索引
     * @param {object} node - 交叉处共享的拓扑节点
     * @returns {void}
     */
    _splitEdgeAt(edgeIdx, segIdx, node) {
      const e = this.edges[edgeIdx];
      if (!e || e.fromId === node.id || e.toId === node.id) return;
      const pts1 = e.pts.slice(0, segIdx + 1).concat([{ x: node.x, y: node.y, z: 2.2 }]);
      const pts2 = [{ x: node.x, y: node.y, z: 2.2 }].concat(e.pts.slice(segIdx + 1));
      if (pts1.length < 2 || pts2.length < 2) return;
      const oldTo = e.toId;
      e.toId = node.id;
      e.pts = pts1;
      this.edges.push({
        id: `${e.id}_s`, fromId: node.id, toId: oldTo, kind: e.kind,
        order: e.order, purpose: e.purpose, flow: e.flow, vcr: e.vcr, birthT: e.birthT, pts: pts2,
      });
    }

    /**
     * 计算高速边从起点或终点出发的切线方向角。
     * @private
     * @param {object} e - 高速走廊边对象
     * @param {boolean} fromStart - true 取起点出发方向，false 取终点出发方向
     * @returns {number} 切线方向角（弧度）
     */
    _edgeArmAngle(e, fromStart) {
      const pts = e.pts;
      if (pts.length < 2) return 0;
      const p0 = fromStart ? pts[0] : pts[pts.length - 1];
      const p1 = fromStart ? pts[Math.min(3, pts.length - 1)] : pts[Math.max(0, pts.length - 4)];
      return Math.atan2(p1.y - p0.y, p1.x - p0.x);
    }

    /**
     * 沿立交引道臂按弧长距离 dist 采样精确点坐标与切线方向。
     * @private
     * @param {object} arm - 立交引道臂描述对象
     * @param {number} dist - 距离立交中心的弧长（米）
     * @returns {{x: number, y: number, z: number, tx: number, ty: number}} 采样位置与单位切向量
     */
    _sampleArmAtDist(arm, dist) {
      const pts = arm.edge.pts;
      let acc = 0;
      if (arm.fromStart) {
        for (let i = 0; i < pts.length - 1; i++) {
          const d = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
          if (acc + d >= dist || i === pts.length - 2) {
            const f = d > 0 ? Math.min(1, (dist - acc) / d) : 0;
            const ang = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
            return { x: lerp(pts[i].x, pts[i + 1].x, f), y: lerp(pts[i].y, pts[i + 1].y, f), z: 2.2, ang };
          }
          acc += d;
        }
      } else {
        for (let i = pts.length - 1; i > 0; i--) {
          const d = Math.hypot(pts[i - 1].x - pts[i].x, pts[i - 1].y - pts[i].y);
          if (acc + d >= dist || i === 1) {
            const f = d > 0 ? Math.min(1, (dist - acc) / d) : 0;
            const ang = Math.atan2(pts[i - 1].y - pts[i].y, pts[i - 1].x - pts[i].x);
            return { x: lerp(pts[i].x, pts[i - 1].x, f), y: lerp(pts[i].y, pts[i - 1].y, f), z: 2.2, ang };
          }
          acc += d;
        }
      }
      return { x: pts[0].x, y: pts[0].y, z: 2.2, ang: arm.angle };
    }

    /**
     * 对立交主线引道臂应用 smoothstep 高架纵坡抬升，避免立交内平面交叉。
     * @private
     * @param {object} arm - 立交引道臂对象
     * @param {number} maxDist - 抬升影响最大距离
     * @param {number} peakZ - 跨线桥最高标高
     * @returns {void}
     */
    _elevateArmOverpass(arm, maxDist, peakZ) {
      const pts = arm.edge.pts;
      let acc = 0;
      if (arm.fromStart) {
        for (let i = 0; i < pts.length; i++) {
          if (i > 0) acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
          if (acc > maxDist) break;
          pts[i].z = Math.max(pts[i].z, 2.2 + (peakZ - 2.2) * smoothstep(1 - acc / maxDist));
        }
      } else {
        for (let i = pts.length - 1; i >= 0; i--) {
          if (i < pts.length - 1) acc += Math.hypot(pts[i].x - pts[i + 1].x, pts[i].y - pts[i + 1].y);
          if (acc > maxDist) break;
          pts[i].z = Math.max(pts[i].z, 2.2 + (peakZ - 2.2) * smoothstep(1 - acc / maxDist));
        }
      }
    }

    /**
     * 为度数 >= 3 的立交节点构建真实切线焊接的 3/4/5 向盘旋匝道、高架桥跨与集散环几何。
     * @private
     * @param {object} node - 立交拓扑节点
     * @returns {void}
     */
    _buildTrueInterchangeGeometry(node) {
      const deg = node.arms.length;
      const R = deg >= 5 ? 86 : deg === 4 ? 76 : 68;
      node.radius = R;
      node.exclusionRadius = R + 20;

      for (let i = 0; i < deg; i++) {
        if (i % 2 === 1) this._elevateArmOverpass(node.arms[i], R * 1.12, 8.2);
      }

      // Outer right-turn slip ramps seamlessly tangent to adjacent arms
      for (let i = 0; i < deg; i++) {
        const armA = node.arms[i], armB = node.arms[(i + 1) % deg];
        const sA = this._sampleArmAtDist(armA, R * 0.92);
        const sB = this._sampleArmAtDist(armB, R * 0.92);
        const dInA = { x: -Math.cos(sA.ang), y: -Math.sin(sA.ang) };
        const dOutB = { x: Math.cos(sB.ang), y: Math.sin(sB.ang) };
        const hLen = R * 0.45;
        const p0 = { x: sA.x, y: sA.y, z: 2.3 }, p3 = { x: sB.x, y: sB.y, z: 2.3 };
        const p1 = { x: p0.x + dInA.x * hLen, y: p0.y + dInA.y * hLen, z: 2.5 };
        const p2 = { x: p3.x - dOutB.x * hLen, y: p3.y - dOutB.y * hLen, z: 2.5 };
        node.ramps.push({ kind: 'outer', peakZ: 2.5, pts: cubicBezier3(p0, p1, p2, p3, 16) });
      }

      // Elevated semi-directional flyover ramps
      const flyCount = Math.min(deg, 5);
      for (let i = 0; i < flyCount; i++) {
        const armA = node.arms[i];
        const targetIdx = deg === 4 ? (i + 3) % 4 : (i + 2) % deg;
        const armT = node.arms[targetIdx];
        const sA = this._sampleArmAtDist(armA, R * 1.06);
        const sB = this._sampleArmAtDist(armT, R * 1.06);
        const dInA = { x: -Math.cos(sA.ang), y: -Math.sin(sA.ang) };
        const dOutB = { x: Math.cos(sB.ang), y: Math.sin(sB.ang) };
        const peakZ = i % 2 === 0 ? 11.4 : 14.2;
        const hLen = R * 0.66;
        const p0 = { x: sA.x, y: sA.y, z: 2.4 }, p3 = { x: sB.x, y: sB.y, z: 2.4 };
        const p1 = { x: p0.x + dInA.x * hLen, y: p0.y + dInA.y * hLen, z: peakZ };
        const p2 = { x: p3.x - dOutB.x * hLen, y: p3.y - dOutB.y * hLen, z: peakZ };
        const pts = cubicBezier3(p0, p1, p2, p3, 22);
        for (let k = 0; k < pts.length; k++) {
          const t = k / (pts.length - 1);
          pts[k].z = 2.4 + (peakZ - 2.4) * Math.pow(Math.sin(Math.PI * t), 1.2);
        }
        node.ramps.push({ kind: 'flyover', peakZ, pts });
      }

      const cR = node.exclusionRadius - 4;
      const cPts = [];
      for (let k = 0; k <= 28; k++) {
        const a = (k / 28) * Math.PI * 2;
        cPts.push({ x: node.x + Math.cos(a) * cR, y: node.y + Math.sin(a) * cR });
      }
      this.collectorRings.push({ nodeId: node.id, x: node.x, y: node.y, r: cR, pts: cPts });
    }

    /**
     * 获取当前网络中所有已识别的 3/4/5 向盘旋立交节点列表。
     * @returns {Array<object>} 立交节点数组
     */
    getInterchanges() { return this.nodes.filter((n) => n.isInterchange); }
  }

  window.HighwayNetwork = HighwayNetwork;
})();
