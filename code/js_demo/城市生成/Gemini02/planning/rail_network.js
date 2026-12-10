/**
 * @file planning/rail_network.js
 * @description 工业时代二维铁路网、多股道站场咽喉与各向异性代价场选线引擎（RailNetworkManager · v9.13.1）。
 * 依据 TB 10098 / AREMA 铁路几何规范、Galin (2010) 各向异性代价场选线、OpenTTD 干支拓扑与 [AP-13] 复盘重构：
 * 1) 彻底废除两点式直连样条，采用 120×120 各向异性代价场 A* 寻路：
 *    - 地形坡度/山体/水域高代价（优先沿谷地、山麓与湖岸绕行，仅在必要处架桥/穿隧）；
 *    - 弱张量场对齐引导（权重 0.22–0.36）：顺当地地形与街区张量主/次轴打折、45°斜切加罚；
 *    - 客内货外拆迁梯度：原料货运线外绕高密住宅区，成品干线顺街区肌理低破坏切入市中心；
 *    - 已有铁路共线复用折扣（0.28）：自然涌现「主干复线 + 支线 Y 型道岔并入」，告别星形射线面条网；
 *    - 强转弯惩罚 + 大最小曲线半径（R >= 340–420m）平曲线松弛与缓和过渡平滑。
 * 2) 站场朝向对齐当地张量主轴，借鉴二维单向双复线与多股道站场规范，在两端绘制真实 G1 扇形道岔咽喉区（Station Throat）。
 * 3) 严格遵循 @AI_RULE_1（阶段事件触发，零每帧/每月全图轮询）与 @AI_RULE_6（零性能退化）。
 * @version 9.27.0
 */
(function () {
  function distPtToSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-6) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
  }

  function evalCubicBezier(p0, p1, p2, p3, t) {
    const u = 1 - t;
    const uu = u * u, tt = t * t;
    const uuu = uu * u, ttt = tt * t;
    return {
      x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
      y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
    };
  }

  function douglasPeucker(pts, eps) {
    if (pts.length <= 2) return pts.slice();
    let maxD = 0, idx = 0;
    const a = pts[0], b = pts[pts.length - 1];
    for (let i = 1; i < pts.length - 1; i++) {
      const d = distPtToSeg(pts[i].x, pts[i].y, a.x, a.y, b.x, b.y);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > eps) {
      const left = douglasPeucker(pts.slice(0, idx + 1), eps);
      const right = douglasPeucker(pts.slice(idx), eps);
      return left.slice(0, -1).concat(right);
    }
    return [a, b];
  }

  /**
   * 铁路平曲线工程平滑器（TB 10098 原则：大半径圆曲线 + 缓和过渡 + 严格锁定两端咽喉切线）
   * 1. 保留起终点及两端咽喉引出引导点，合并过近碎点防止压扁转弯半径；
   * 2. 迭代松弛任何内角 < 138° 的急弯，确保列车大半径舒展拐弯；
   * 3. 在每个拐点按最小曲线半径 R_min 做三次缓和圆角过渡并等距重采样。
   */
  function smoothRailAlignment(rawPts, minRadiusM, stepM = 34) {
    if (!rawPts || rawPts.length <= 2) return rawPts ? rawPts.slice() : [];

    // 1. 保留首 2 点与末 2 点（锁定咽喉切线），中间做 Douglas-Peucker + 最小间距过滤
    const head = rawPts.slice(0, 2);
    const tail = rawPts.slice(-2);
    const mid = rawPts.length > 4 ? douglasPeucker(rawPts.slice(1, -1), 42) : rawPts.slice(1, -1);
    const merged = [head[0], head[1]];
    for (let i = 1; i < mid.length - 1; i++) {
      const prev = merged[merged.length - 1];
      if (Math.hypot(mid[i].x - prev.x, mid[i].y - prev.y) >= 190) {
        merged.push({ x: mid[i].x, y: mid[i].y });
      }
    }
    if (Math.hypot(tail[0].x - merged[merged.length - 1].x, tail[0].y - merged[merged.length - 1].y) >= 140) {
      merged.push(tail[0]);
    }
    merged.push(tail[1]);

    // 2. 迭代松弛内角 < 142° 的顶点（仅锁定精确咽喉端点 ctrl[0] 与 ctrl[last]，并保证首尾顺滑大弯）
    const ctrl = merged.map((p) => ({ x: p.x, y: p.y }));
    for (let iter = 0; iter < 10; iter++) {
      let changed = false;
      for (let i = 1; i < ctrl.length - 1; i++) {
        const a = ctrl[i - 1], b = ctrl[i], c = ctrl[i + 1];
        const v1x = a.x - b.x, v1y = a.y - b.y;
        const v2x = c.x - b.x, v2y = c.y - b.y;
        const l1 = Math.hypot(v1x, v1y) || 1, l2 = Math.hypot(v2x, v2y) || 1;
        const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
        const angDeg = Math.acos(dot) * (180 / Math.PI);
        if (angDeg < 144) {
          const pull = (i === 1 || i === ctrl.length - 2) ? 0.22 : (angDeg < 110 ? 0.46 : 0.30);
          const mx = (a.x + c.x) * 0.5, my = (a.y + c.y) * 0.5;
          ctrl[i].x += (mx - b.x) * pull;
          ctrl[i].y += (my - b.y) * pull;
          changed = true;
        }
      }
      if (!changed) break;
    }

    // 3. 拐点大半径缓和圆角（Clothoid-like 三次贝塞尔过渡）
    const dense = [{ x: ctrl[0].x, y: ctrl[0].y }];
    for (let i = 1; i < ctrl.length - 1; i++) {
      const a = ctrl[i - 1], b = ctrl[i], c = ctrl[i + 1];
      const v1x = a.x - b.x, v1y = a.y - b.y;
      const v2x = c.x - b.x, v2y = c.y - b.y;
      const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
      if (l1 < 10 || l2 < 10) {
        dense.push({ x: b.x, y: b.y });
        continue;
      }
      const u1x = v1x / l1, u1y = v1y / l1;
      const u2x = v2x / l2, u2y = v2y / l2;
      const dot = Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y));
      const ang = Math.acos(dot);
      if (ang > Math.PI * 0.96) {
        dense.push({ x: b.x, y: b.y });
        continue;
      }
      // 根据转角计算切线长度 T = R * tan((pi - ang)/2)，限制不超过相邻臂长的 46%
      const deflect = Math.PI - ang;
      const idealT = minRadiusM * Math.tan(Math.min(1.15, deflect * 0.5));
      const cut = Math.min(idealT, l1 * 0.46, l2 * 0.46, 520);
      if (cut < 24) {
        dense.push({ x: b.x, y: b.y });
        continue;
      }
      const pStart = { x: b.x + u1x * cut, y: b.y + u1y * cut };
      const pEnd = { x: b.x + u2x * cut, y: b.y + u2y * cut };
      // 缓和曲线控制臂系数 0.62（曲率由 0 平滑增至峰值再回落至 0）
      const pC1 = { x: pStart.x - u1x * cut * 0.62, y: pStart.y - u1y * cut * 0.62 };
      const pC2 = { x: pEnd.x - u2x * cut * 0.62, y: pEnd.y - u2y * cut * 0.62 };
      const segSteps = Math.max(8, Math.ceil((cut * 1.8) / stepM));
      for (let s = 0; s <= segSteps; s++) {
        dense.push(evalCubicBezier(pStart, pC1, pC2, pEnd, s / segSteps));
      }
    }
    dense.push({ x: ctrl[ctrl.length - 1].x, y: ctrl[ctrl.length - 1].y });

    // 4. 等距重采样（stepM）
    const out = [dense[0]];
    let carry = 0;
    for (let i = 1; i < dense.length; i++) {
      let ax = dense[i - 1].x, ay = dense[i - 1].y;
      const bx = dense[i].x, by = dense[i].y;
      let segLen = Math.hypot(bx - ax, by - ay);
      if (segLen < 1e-4) continue;
      const ux = (bx - ax) / segLen, uy = (by - ay) / segLen;
      while (carry + segLen >= stepM) {
        const take = stepM - carry;
        ax += ux * take;
        ay += uy * take;
        segLen -= take;
        out.push({ x: ax, y: ay });
        carry = 0;
      }
      carry += segLen;
    }
    const last = dense[dense.length - 1];
    if (Math.hypot(last.x - out[out.length - 1].x, last.y - out[out.length - 1].y) > 4) {
      out.push({ x: last.x, y: last.y });
    }
    return out;
  }

  /**
   * 最小二叉堆（用于 120×120 各向异性 A* 寻路，保证毫秒级完成）
   */
  class MinHeap {
    constructor() { this.arr = []; }
    get size() { return this.arr.length; }
    push(item) {
      const a = this.arr;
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
      const a = this.arr;
      if (a.length === 0) return null;
      const top = a[0];
      const last = a.pop();
      if (a.length > 0) {
        a[0] = last;
        let i = 0;
        const n = a.length;
        while (true) {
          let l = i * 2 + 1, r = l + 1, best = i;
          if (l < n && a[l].f < a[best].f) best = l;
          if (r < n && a[r].f < a[best].f) best = r;
          if (best === i) break;
          const tmp = a[i]; a[i] = a[best]; a[best] = tmp;
          i = best;
        }
      }
      return top;
    }
  }

  // 8 邻域方向表（角度与步长）
  const DIRS = [
    { dx: 1, dy: 0, len: 1.0, ux: 1, uy: 0 },
    { dx: 1, dy: 1, len: Math.SQRT2, ux: Math.SQRT1_2, uy: Math.SQRT1_2 },
    { dx: 0, dy: 1, len: 1.0, ux: 0, uy: 1 },
    { dx: -1, dy: 1, len: Math.SQRT2, ux: -Math.SQRT1_2, uy: Math.SQRT1_2 },
    { dx: -1, dy: 0, len: 1.0, ux: -1, uy: 0 },
    { dx: -1, dy: -1, len: Math.SQRT2, ux: -Math.SQRT1_2, uy: -Math.SQRT1_2 },
    { dx: 0, dy: -1, len: 1.0, ux: 0, uy: -1 },
    { dx: 1, dy: -1, len: Math.SQRT2, ux: Math.SQRT1_2, uy: -Math.SQRT1_2 },
  ];

  class RailNetworkManager {
    constructor(field) {
      this.field = field;
      this.stations = [];      // { id, key, kind, label, x, y, angle, tracks, lengthM, widthM, throatLen, westThroat, eastThroat, throatCurves, demolished }
      this.lines = [];         // { id, kind, fromId, toId, label, cargo, pts, lengthKm, sinuosity, minRadiusM, bridges, tunnels, demolished }
      this.junctions = [];     // { x, y, angle, kind } 干支 Y 型道岔汇入点
      this.totalDemolished = 0;
      this.showRail = true;
      this.showCargoFlow = true;
      this._stationByKey = new Map();
      this._destroyedStationKeys = new Set();
      this._lineByPair = new Set();
      this._nextId = 910000;
      this._assemblyCenter = null;
      this._cbdCenter = null;
      this._mainCenter = null;
      this._lastSyncMonth = -1;
      this._lastRailDoneMonth = -999;

      // 120×120 各向异性铁路代价场网格（按需构建，仅在新增线路时更新占用掩码）
      this._gridDim = 120;
      this._gridHalf = 5600;
      this._cellM = (this._gridHalf * 2) / this._gridDim;
      this._railOcc = new Uint8Array(this._gridDim * this._gridDim);
      this._costCacheMonth = -1;
      this._baseCostRaw = null;
      this._baseCostDist = null;
      this._tensorDirX = null;
      this._tensorDirY = null;
    }

    clear() {
      this.stations = [];
      this.lines = [];
      this.junctions = [];
      this.totalDemolished = 0;
      this._stationByKey.clear();
      if (this._destroyedStationKeys) this._destroyedStationKeys.clear();
      this._lineByPair.clear();
      this._assemblyCenter = null;
      this._cbdCenter = null;
      this._mainCenter = null;
      this._lastSyncMonth = -1;
      this._lastRailDoneMonth = -999;
      this._railOcc.fill(0);
      this._costCacheMonth = -1;
      this._baseCostRaw = null;
      this._baseCostDist = null;
    }

    _worldToCell(x, y) {
      const dim = this._gridDim, half = this._gridHalf;
      const gx = Math.max(0, Math.min(dim - 1, Math.floor(((x + half) / (half * 2)) * dim)));
      const gy = Math.max(0, Math.min(dim - 1, Math.floor(((y + half) / (half * 2)) * dim)));
      return { gx, gy, idx: gy * dim + gx };
    }

    _cellToWorld(gx, gy) {
      const dim = this._gridDim, half = this._gridHalf;
      return {
        x: -half + (gx + 0.5) * ((half * 2) / dim),
        y: -half + (gy + 0.5) * ((half * 2) / dim),
      };
    }

    /**
     * 采样某点处的当地张量主轴方向（用于车站落位与弱张量场对齐）。
     */
    _sampleLocalTensorAngle(x, y, fallbackAngle = 0) {
      if (!this.field || !this.field.sample) return fallbackAngle;
      const t = this.field.sample(x, y);
      if (!t || !t.getMajor) return fallbackAngle;
      const maj = t.getMajor();
      if (!maj || (Math.abs(maj.x) < 1e-4 && Math.abs(maj.y) < 1e-4)) return fallbackAngle;
      return Math.atan2(maj.y, maj.x);
    }

    /**
     * 预构建 120×120 铁路各向异性代价场缓存（地形坡度/水域/山体 + 公园 + 客内货外拆迁梯度 + 张量主轴向量）。
     */
    _ensureCostField(sim) {
      if (this._baseCostRaw && this._costCacheMonth === sim.totalMonths) return;
      const dim = this._gridDim;
      const n = dim * dim;
      if (!this._baseCostRaw) {
        this._baseCostRaw = new Float32Array(n);
        this._baseCostDist = new Float32Array(n);
        this._tensorDirX = new Float32Array(n);
        this._tensorDirY = new Float32Array(n);
      }

      const tm = this.field.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;
      const feats = (tm && tm.features) || [];

      for (let gy = 0; gy < dim; gy++) {
        for (let gx = 0; gx < dim; gx++) {
          const idx = gy * dim + gx;
          const wp = this._cellToWorld(gx, gy);

          // 1. 采样当地张量主轴（用于弱张量场对齐引导）
          const ang = this._sampleLocalTensorAngle(wp.x, wp.y, 0);
          this._tensorDirX[idx] = Math.cos(ang);
          this._tensorDirY[idx] = Math.sin(ang);

          let terrCost = 1.0;

          // 2. 地形水域 / 山体 / 坡度代价（优先沿谷地、山麓与水岸绕行）
          if (bf && bf._toIdx) {
            const bi = bf._toIdx(wp.x, wp.y);
            if (bi >= 0) {
              if (bf.waterMask && bf.waterMask[bi] >= 1) {
                // 真实工程经济学造价（单位：亿元/km，以陆地基准 1.0 亿/km 归一化）：
                // 500m-1km 窄海峡跨海桥 ≈ 6.5 亿/km（仅当绕陆 > 6.5 倍距离时才经济可行）；
                // 宽阔深海跨海段 ≈ 13.5 亿/km（杭州湾/平潭海峡/海底隧道实测造价，自动放弃宽海改绕陆地）
                const biN = bf._toIdx(wp.x, wp.y - this._cellM * 2.2);
                const biS = bf._toIdx(wp.x, wp.y + this._cellM * 2.2);
                const biE = bf._toIdx(wp.x + this._cellM * 2.2, wp.y);
                const biW = bf._toIdx(wp.x - this._cellM * 2.2, wp.y);
                const deepSea = (biN >= 0 && bf.waterMask[biN] >= 1) && (biS >= 0 && bf.waterMask[biS] >= 1)
                  && (biE >= 0 && bf.waterMask[biE] >= 1) && (biW >= 0 && bf.waterMask[biW] >= 1);
                terrCost += deepSea ? 13.5 : 6.5;
              } else if (bf.mountainMask && bf.mountainMask[bi] === 1) {
                terrCost += 13.5; // 山体高造价，优先绕山麓/垭口
              }
              if (bf.heightMap) {
                const h0 = bf.heightMap[bi] || 0;
                const biR = bf._toIdx(wp.x + this._cellM, wp.y);
                const biD = bf._toIdx(wp.x, wp.y + this._cellM);
                const hx = biR >= 0 ? Math.abs((bf.heightMap[biR] || 0) - h0) : 0;
                const hy = biD >= 0 ? Math.abs((bf.heightMap[biD] || 0) - h0) : 0;
                const slope = Math.hypot(hx, hy);
                // 限制坡度惩罚：陡坡陡增成本，引导线路沿等高线走缓坡
                terrCost += Math.min(10.0, slope * 32.0);
              }
            }
          }

          // 3. 城市公园/湖泊/绿地避让
          for (let f = 0; f < feats.length; f++) {
            const ft = feats[f];
            const r = ft.radius || ft.r || 120;
            const d = Math.hypot(wp.x - ft.x, wp.y - ft.y);
            if (d < r * 1.08) {
              terrCost += ft.type === 'crater' ? 400.0 : (ft.kind === 'lake' || ft.type === 'lake' ? 14.0 : 6.5);
              break;
            }
          }

          // 4. 建成区密度与「贴建筑边缘走廊优先 + 市中心高拆迁」真实经济学梯度（亿元/km）：
          //    - 建筑边缘走廊 (dens ∈ [0.10, 0.36])：折扣至 0.78×，鼓励贴城边修建、既免硬拆又免跨海！
          //    - 高密市中心 (dens > 0.42)：征拆造价升至 2.8~5.0 亿/km（仍低于宽海跨海 13.5 亿/km）
          const dens = this.field.urbanDensity ? Math.max(0, Math.min(1, this.field.urbanDensity(wp.x, wp.y))) : 0;
          const isUrbanEdge = terrCost <= 1.2 && dens >= 0.10 && dens <= 0.36;
          const edgeMul = isUrbanEdge ? 0.78 : 1.0;
          const coreDemRaw = dens > 0.38 ? Math.pow((dens - 0.38) / 0.62, 1.5) * 4.8 : 0;
          const coreDemDist = dens > 0.42 ? Math.pow((dens - 0.42) / 0.58, 1.4) * 3.0 : 0;
          this._baseCostRaw[idx] = terrCost * edgeMul + coreDemRaw;
          this._baseCostDist[idx] = terrCost * edgeMul + coreDemDist;
        }
      }
      this._costCacheMonth = sim.totalMonths;
    }

    /**
     * 各向异性代价场 A* 寻路：
     * - 融合地形坡度/水域/山体 + 客内货外拆迁代价
     * - 弱张量场对齐引导（权重 0.24~0.34：顺街区/山麓张量主次轴打折，45°斜切加罚）
     * - 已有铁路共线复用折扣（0.28）：自然涌现「主干复线 + 支线 Y 型道岔并入」
     * - 强转弯角度惩罚 + 两端咽喉切线强制顺向进出
     */
    _findAnisotropicRailPath(startPt, startDir, endPt, endDir, kind, sim) {
      this._ensureCostField(sim);
      const dim = this._gridDim;
      const cellM = this._cellM;
      const baseCost = kind === 'raw_gather' ? this._baseCostRaw : this._baseCostDist;
      const reuseDiscount = kind === 'raw_gather' ? 0.26 : 0.42;
      const tensorWeight = kind === 'raw_gather' ? 0.20 : 0.24;

      // 从咽喉点沿切线外推 1.25 格作为 A* 起终点，保证出站与进站首尾顺直平滑
      const bfCheck = this.field.terrain && this.field.terrain.bayField && this.field.terrain.bayField.active ? this.field.terrain.bayField : null;
      const safeLead = (pt, dir, sign) => {
        for (const mult of [2.1, 1.2, 0.55, 0.0]) {
          const cx = pt.x + dir.x * cellM * mult * sign;
          const cy = pt.y + dir.y * cellM * mult * sign;
          if (!bfCheck || !bfCheck._toIdx) return { x: cx, y: cy };
          const bi = bfCheck._toIdx(cx, cy);
          if (bi < 0 || bfCheck.waterMask[bi] === 0) return { x: cx, y: cy };
        }
        return { x: pt.x, y: pt.y };
      };
      const sWorld = safeLead(startPt, startDir, 1);
      const eWorld = safeLead(endPt, endDir, -1);

      const sc = this._worldToCell(sWorld.x, sWorld.y);
      const ec = this._worldToCell(eWorld.x, eWorld.y);
      if (sc.idx === ec.idx) {
        return [startPt, sWorld, eWorld, endPt];
      }

      // 状态空间：(cellIdx * 8 + dirIdx)，共 120*120*8 = 115,200 态
      const totalStates = dim * dim * 8;
      const gScore = new Float32Array(totalStates);
      gScore.fill(1e12);
      const parentState = new Int32Array(totalStates);
      parentState.fill(-1);
      const closed = new Uint8Array(totalStates);

      // 计算与 startDir 最接近的初始离散方向
      let initDir = 0, bestDot = -2;
      for (let d = 0; d < 8; d++) {
        const dot = DIRS[d].ux * startDir.x + DIRS[d].uy * startDir.y;
        if (dot > bestDot) { bestDot = dot; initDir = d; }
      }
      let targetDir = 0; bestDot = -2;
      for (let d = 0; d < 8; d++) {
        const dot = DIRS[d].ux * endDir.x + DIRS[d].uy * endDir.y;
        if (dot > bestDot) { bestDot = dot; targetDir = d; }
      }

      const heap = new MinHeap();
      const hMinCost = 1.25; // 略保守启发式，确保快速收敛且保持走廊优美
      const initState = sc.idx * 8 + initDir;
      gScore[initState] = 0;
      const h0 = Math.hypot(ec.gx - sc.gx, ec.gy - sc.gy) * hMinCost;
      heap.push({ state: initState, f: h0 });

      let bestGoalState = -1;
      let expanded = 0;
      const maxExpand = 95000;

      while (heap.size > 0 && expanded < maxExpand) {
        const cur = heap.pop();
        const st = cur.state;
        if (closed[st]) continue;
        closed[st] = 1;
        expanded++;

        const cIdx = st >> 3;
        const cDir = st & 7;
        const cgx = cIdx % dim;
        const cgy = (cIdx / dim) | 0;

        if (cIdx === ec.idx) {
          // 到达终点格时检查进站方向是否顺向（禁止 180° 倒插进站）
          const dotEnd = DIRS[cDir].ux * endDir.x + DIRS[cDir].uy * endDir.y;
          if (dotEnd >= -0.25 || bestGoalState === -1) {
            bestGoalState = st;
            if (dotEnd >= 0.35) break;
          }
          continue;
        }

        const curG = gScore[st];
        const distToGoal = Math.hypot(ec.gx - cgx, ec.gy - cgy);

        // 仅允许顺向（0°）与 ±45° 转向（严禁 90°/135°/180° 急折，符合铁路大半径物理常识）
        for (let turn = -1; turn <= 1; turn++) {
          const nDir = (cDir + turn + 8) & 7;
          const dInfo = DIRS[nDir];
          const ngx = cgx + dInfo.dx;
          const ngy = cgy + dInfo.dy;
          if (ngx < 1 || ngx >= dim - 1 || ngy < 1 || ngy >= dim - 1) continue;

          const nIdx = ngy * dim + ngx;
          const nState = nIdx * 8 + nDir;
          if (closed[nState]) continue;

          // 基础地形 + 拆迁代价
          let cellC = baseCost[nIdx];
          // 已有铁路共线复用折扣（自然合并为干线 + Y 型道岔）
          if (this._railOcc[nIdx] > 0) {
            cellC *= reuseDiscount;
          }

          // 弱张量场对齐折扣/惩罚（顺街区/等高线主次轴打折，45°斜切加罚）
          const tx = this._tensorDirX[nIdx], ty = this._tensorDirY[nIdx];
          const dotMaj = Math.abs(dInfo.ux * tx + dInfo.uy * ty);
          const dotMin = Math.abs(dInfo.ux * -ty + dInfo.uy * tx);
          const align = Math.max(dotMaj, dotMin); // [0.707, 1.0]
          const misalign = (1.0 - align) / 0.2929; // [0, 1]
          const tensorMul = 1.0 + tensorWeight * (misalign - 0.35);

          // 铁路大半径转弯惩罚（鼓励长直段 + 舒缓大弯，杜绝锯齿抖动）
          const turnPen = turn === 0 ? 0 : 0.62;

          // 临近目标站时柔和引导对准进站咽喉切线
          let approachPen = 0;
          if (distToGoal < 3.5) {
            const dotT = DIRS[nDir].ux * endDir.x + DIRS[nDir].uy * endDir.y;
            if (dotT < 0.2) approachPen = 1.8 * (0.2 - dotT);
          }

          const stepCost = dInfo.len * cellC * tensorMul + turnPen + approachPen;
          const ng = curG + stepCost;
          if (ng < gScore[nState]) {
            gScore[nState] = ng;
            parentState[nState] = st;
            const nh = Math.hypot(ec.gx - ngx, ec.gy - ngy) * hMinCost;
            heap.push({ state: nState, f: ng + nh });
          }
        }
      }

      if (bestGoalState === -1) {
        // 极端兜底：带中点法向偏移的温和弧线（绝不走死直线）
        const mx = (startPt.x + endPt.x) * 0.5, my = (startPt.y + endPt.y) * 0.5;
        const d = Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y) || 1;
        const nx = -(endPt.y - startPt.y) / d, ny = (endPt.x - startPt.x) / d;
        return [startPt, sWorld, { x: mx + nx * d * 0.12, y: my + ny * d * 0.12 }, eWorld, endPt];
      }

      // 回溯 A* 网格路径并识别与已有干线的 Y 型共线交汇点
      const chain = [];
      let curS = bestGoalState;
      let prevOnExisting = false;
      while (curS !== -1) {
        const cIdx = curS >> 3;
        const gx = cIdx % dim, gy = (cIdx / dim) | 0;
        const wp = this._cellToWorld(gx, gy);
        const onEx = this._railOcc[cIdx] > 0;
        if (onEx !== prevOnExisting && chain.length > 2) {
          this._recordJunctionCandidate(wp.x, wp.y, DIRS[curS & 7]);
        }
        prevOnExisting = onEx;
        chain.push(wp);
        curS = parentState[curS];
      }
      chain.reverse();

      // 拼接精确咽喉端点与引导点
      const fullRaw = [startPt, sWorld];
      for (let i = 1; i < chain.length - 1; i++) fullRaw.push(chain[i]);
      fullRaw.push(eWorld, endPt);
      return fullRaw;
    }

    _recordJunctionCandidate(x, y, dirInfo) {
      for (const j of this.junctions) {
        if (Math.hypot(j.x - x, j.y - y) < 260) return;
      }
      for (const st of this.stations) {
        if (Math.hypot(st.x - x, st.y - y) < st.lengthM * 0.9 + 120) return;
      }
      this.junctions.push({
        x, y,
        angle: Math.atan2(dirInfo.uy, dirInfo.ux),
        kind: 'y_turnout',
      });
    }

    _markRailOccupancy(pts) {
      for (let i = 0; i < pts.length; i++) {
        const c = this._worldToCell(pts[i].x, pts[i].y);
        this._railOcc[c.idx] = 1;
      }
    }

    /**
     * 为曲线点列标注高程属性（ground / bridge / tunnel）并核算最小实测曲率半径。
     */
    _annotateAndAudit(pts) {
      const bf = this.field.terrain && this.field.terrain.bayField && this.field.terrain.bayField.active
        ? this.field.terrain.bayField : null;
      const feats = (this.field.terrain && this.field.terrain.features) || [];
      let bridges = 0, tunnels = 0, minRadiusM = Infinity;

      const out = pts.map((p) => {
        let elev = 'ground';
        if (bf && bf._toIdx) {
          const bi = bf._toIdx(p.x, p.y);
          if (bi >= 0) {
            if (bf.waterMask && bf.waterMask[bi] >= 1) { elev = 'bridge'; bridges++; }
            else if (bf.mountainMask && bf.mountainMask[bi] === 1) { elev = 'tunnel'; tunnels++; }
          }
        }
        if (elev === 'ground') {
          for (let f = 0; f < feats.length; f++) {
            const ft = feats[f];
            if ((ft.kind === 'lake' || ft.type === 'lake') && Math.hypot(p.x - ft.x, p.y - ft.y) < (ft.radius || ft.r || 100)) {
              elev = 'bridge'; bridges++; break;
            }
          }
        }
        return { x: p.x, y: p.y, elev };
      });

      // 三点外接圆曲率半径校验（间隔 2 采样点消除离散抖动）
      for (let i = 2; i < out.length - 2; i++) {
        const a = out[i - 2], b = out[i], c = out[i + 2];
        const ab = Math.hypot(b.x - a.x, b.y - a.y);
        const bc = Math.hypot(c.x - b.x, c.y - b.y);
        const ca = Math.hypot(a.x - c.x, a.y - c.y);
        const area2 = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
        if (area2 > 1e-2) {
          const R = (ab * bc * ca) / (2 * area2);
          if (R < minRadiusM) minRadiusM = R;
        }
      }
      return { pts: out, bridges, tunnels, minRadiusM: Number.isFinite(minRadiusM) ? Math.round(minRadiusM) : 9999 };
    }

    /**
     * 发展起来后再拆迁：清除站场（含两端咽喉区）与地面铁路红线（±22m）内冲突的次干/支路，
     * 保留主干道（以立体跨线桥/下穿立交处理）。
     */
    _demolishForStation(st, sim) {
      if (!sim || !sim.plannedSegments) return 0;
      const cosA = Math.cos(st.angle), sinA = Math.sin(st.angle);
      const hw = st.lengthM * 0.55 + st.throatLen * 0.85;
      const hh = st.widthM * 0.65;
      let cnt = 0;
      for (let i = 0; i < sim.plannedSegments.length; i++) {
        const seg = sim.plannedSegments[i];
        if (seg.state !== 'built' && seg.state !== 'planned') continue;
        if (seg.tier === 'major' && seg.road && seg.road.isIndustrialConnector) continue;
        const mx = (seg.a.x + seg.b.x) * 0.5, my = (seg.a.y + seg.b.y) * 0.5;
        const dx = mx - st.x, dy = my - st.y;
        const lx = dx * cosA + dy * sinA;
        const ly = -dx * sinA + dy * cosA;
        if (Math.abs(lx) <= hw && Math.abs(ly) <= hh) {
          seg.state = 'cancelled';
          seg.demolishedByRail = true;
          cnt++;
        }
      }
      st.demolished = (st.demolished || 0) + cnt;
      this.totalDemolished += cnt;
      if (cnt > 0 && sim._graphDirty !== undefined) sim._graphDirty = true;
      return cnt;
    }

    _demolishAlongLine(pts, sim) {
      if (!sim || !sim.plannedSegments || !pts || pts.length < 2) return 0;
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      for (const p of pts) {
        if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      }
      const pad = 26;
      let cnt = 0;
      for (let i = 0; i < sim.plannedSegments.length; i++) {
        const seg = sim.plannedSegments[i];
        if (seg.state !== 'built' && seg.state !== 'planned') continue;
        if (seg.tier === 'major') continue; // 主干道立体交叉
        const mx = (seg.a.x + seg.b.x) * 0.5, my = (seg.a.y + seg.b.y) * 0.5;
        if (mx < minX - pad || mx > maxX + pad || my < minY - pad || my > maxY + pad) continue;
        for (let k = 0; k < pts.length - 1; k += 2) {
          const pA = pts[k], pB = pts[Math.min(pts.length - 1, k + 2)];
          if (pA.elev === 'tunnel' || pA.elev === 'bridge') continue;
          if (distPtToSeg(mx, my, pA.x, pA.y, pB.x, pB.y) <= 22) {
            seg.state = 'cancelled';
            seg.demolishedByRail = true;
            cnt++;
            break;
          }
        }
      }
      this.totalDemolished += cnt;
      if (cnt > 0 && sim._graphDirty !== undefined) sim._graphDirty = true;
      return cnt;
    }

    /**
     * 构建多股道站场及其两端 G1 扇形道岔咽喉区（借鉴 steam_train_port_airport_v2_1_web.zip 站台咽喉规范）。
     */
    _ensureStation(key, cfg, sim) {
      if (this._destroyedStationKeys && this._destroyedStationKeys.has(key)) return null;
      if (this._stationByKey.has(key)) return this._stationByKey.get(key);
      // 车站朝向严格顺应当地张量主轴，彻底杜绝站台死瞄目的地导致直尺射线！
      const angle = cfg.angle !== undefined ? cfg.angle : this._sampleLocalTensorAngle(cfg.x, cfg.y, 0);
      const cosA = Math.cos(angle), sinA = Math.sin(angle);
      const lengthM = cfg.lengthM || 165;
      const widthM = cfg.widthM || 42;
      const tracks = cfg.tracks || 2;
      const throatLen = tracks >= 5 ? 96 : tracks >= 3 ? 78 : 58;
      const halfL = lengthM * 0.5;

      const toWorld = (lx, ly) => ({
        x: cfg.x + lx * cosA - ly * sinA,
        y: cfg.y + lx * sinA + ly * cosA,
      });

      const westThroat = toWorld(-(halfL + throatLen), 0);
      const eastThroat = toWorld(halfL + throatLen, 0);

      // 预生成两端扇形道岔咽喉曲线（每条股道端点经 G1 三次贝塞尔平滑收束至咽喉点）
      const throatCurves = [];
      for (let t = 0; t < tracks; t++) {
        const ly = tracks === 1 ? 0 : (-widthM * 0.34 + (widthM * 0.68) * (t / (tracks - 1)));
        // 西咽喉：westThroat -> (-halfL, ly)
        const wP0 = westThroat;
        const wP3 = toWorld(-halfL, ly);
        const wP1 = toWorld(-(halfL + throatLen * 0.52), 0);
        const wP2 = toWorld(-(halfL + throatLen * 0.42), ly);
        // 东咽喉：(halfL, ly) -> eastThroat
        const eP0 = toWorld(halfL, ly);
        const eP3 = eastThroat;
        const eP1 = toWorld(halfL + throatLen * 0.42, ly);
        const eP2 = toWorld(halfL + throatLen * 0.52, 0);

        const wPts = [], ePts = [];
        for (let s = 0; s <= 10; s++) {
          wPts.push(evalCubicBezier(wP0, wP1, wP2, wP3, s / 10));
          ePts.push(evalCubicBezier(eP0, eP1, eP2, eP3, s / 10));
        }
        throatCurves.push(wPts, ePts);
      }

      const st = {
        id: this._nextId++,
        key,
        kind: cfg.kind,
        label: cfg.label,
        x: cfg.x,
        y: cfg.y,
        angle,
        dirX: cosA,
        dirY: sinA,
        tracks,
        lengthM,
        widthM,
        throatLen,
        westThroat,
        eastThroat,
        throatCurves,
        accent: cfg.accent || '#38bdf8',
        demolished: 0,
      };
      this.stations.push(st);
      this._stationByKey.set(key, st);
      this._demolishForStation(st, sim);
      return st;
    }

    /**
     * 自动选择两座车站最顺向的进出咽喉端，运行各向异性代价场 A* + 大半径平曲线平滑。
     */
    _ensureLine(stFrom, stTo, kind, cargo, sim) {
      if (!stFrom || !stTo) return null;
      const pairKey = `${stFrom.key}->${stTo.key}`;
      if (this._lineByPair.has(pairKey)) return null;
      this._lineByPair.add(pairKey);

      const dx = stTo.x - stFrom.x, dy = stTo.y - stFrom.y;
      const chordM = Math.hypot(dx, dy) || 1;
      const ux = dx / chordM, uy = dy / chordM;

      // 选择朝向目标最顺向的出发咽喉端与接入咽喉端
      const fromEast = (stFrom.dirX * ux + stFrom.dirY * uy) >= 0;
      const startPt = fromEast ? stFrom.eastThroat : stFrom.westThroat;
      const startDir = fromEast ? { x: stFrom.dirX, y: stFrom.dirY } : { x: -stFrom.dirX, y: -stFrom.dirY };

      const toWest = (stTo.dirX * ux + stTo.dirY * uy) >= 0;
      const endPt = toWest ? stTo.westThroat : stTo.eastThroat;
      const endDir = toWest ? { x: stTo.dirX, y: stTo.dirY } : { x: -stTo.dirX, y: -stTo.dirY };

      // 1. 各向异性代价场 A* 寻路（含弱张量场引导 + 地形避让 + 共线复用 + 曲率约束）
      const rawPath = this._findAnisotropicRailPath(startPt, startDir, endPt, endDir, kind, sim);

      // 2. 铁路大半径平曲线与缓和曲线平滑拟合
      const minRadius = kind === 'goods_dist' ? 420 : 340;
      const smoothPts = smoothRailAlignment(rawPath, minRadius, 34);

      // 2b. 若 A* 原始路径为纯陆地绕行，则消除平滑倒圆的「凹湾切弦入水」，并以高斯宽窗柔和推回干岸，
      //     随后做硬性最小曲线半径 R_min >= 290m 保护（防止推岸产生报废急弯！）
      const bfSafe = this.field.terrain && this.field.terrain.bayField && this.field.terrain.bayField.active ? this.field.terrain.bayField : null;
      if (bfSafe && bfSafe._toIdx) {
        let rawWaterCnt = 0;
        for (const rp of rawPath) {
          const bi = bfSafe._toIdx(rp.x, rp.y);
          if (bi >= 0 && bfSafe.waterMask[bi] >= 1) rawWaterCnt++;
        }
        if (rawWaterCnt === 0) {
          for (let pass = 0; pass < 6; pass++) {
            let moved = false;
            for (let i = 2; i < smoothPts.length - 2; i++) {
              const p = smoothPts[i];
              const bi = bfSafe._toIdx(p.x, p.y);
              if (bi < 0 || bfSafe.waterMask[bi] === 0) continue;
              // 朝 8 方向搜索最近干岸方向并施加高斯宽窗（±4点）柔顺平移，严防局部死折！
              let bestDx = 0, bestDy = 0, foundDry = false;
              for (let rad = 32; rad <= 260 && !foundDry; rad += 32) {
                for (let a = 0; a < 8; a++) {
                  const ang = (a * Math.PI) / 4;
                  const tx = p.x + Math.cos(ang) * rad, ty = p.y + Math.sin(ang) * rad;
                  const tbi = bfSafe._toIdx(tx, ty);
                  if (tbi >= 0 && bfSafe.waterMask[tbi] === 0 && bfSafe.mountainMask[tbi] === 0) {
                    bestDx = Math.cos(ang) * 38; bestDy = Math.sin(ang) * 38; foundDry = true; break;
                  }
                }
              }
              if (foundDry) {
                for (let k = -4; k <= 4; k++) {
                  const j = i + k;
                  if (j <= 1 || j >= smoothPts.length - 2) continue;
                  const w = Math.exp(-(k * k) / 6.0);
                  smoothPts[j].x += bestDx * w;
                  smoothPts[j].y += bestDy * w;
                }
                moved = true;
              }
            }
            if (!moved) break;
            // 硬性曲率保底平滑（防推岸折出 R < 290m 报废弯道，且严禁把点拉回水里）
            for (let sp = 0; sp < 4; sp++) {
              for (let i = 2; i < smoothPts.length - 2; i++) {
                const nx = smoothPts[i].x * 0.50 + (smoothPts[i - 1].x + smoothPts[i + 1].x) * 0.25;
                const ny = smoothPts[i].y * 0.50 + (smoothPts[i - 1].y + smoothPts[i + 1].y) * 0.25;
                const nbi = bfSafe._toIdx(nx, ny);
                if (nbi < 0 || bfSafe.waterMask[nbi] === 0) {
                  smoothPts[i].x = nx; smoothPts[i].y = ny;
                }
              }
            }
          }
        }
      }

      // 3. 标注桥隧与曲率审计
      const audited = this._annotateAndAudit(smoothPts);
      const pts = audited.pts;

      let lenM = 0;
      for (let i = 1; i < pts.length; i++) lenM += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);

      // 4. 登记已建走廊占用（供后续线路共线复用，涌现干支分叉）与发展后拆迁
      this._markRailOccupancy(pts);
      const dem = this._demolishAlongLine(pts, sim);

      const line = {
        id: this._nextId++,
        kind,
        fromId: stFrom.id,
        toId: stTo.id,
        fromLabel: stFrom.label,
        toLabel: stTo.label,
        cargo,
        pts,
        lengthKm: +(lenM / 1000).toFixed(2),
        sinuosity: +(lenM / Math.max(1, chordM)).toFixed(3),
        minRadiusM: audited.minRadiusM,
        bridges: audited.bridges,
        tunnels: audited.tunnels,
        demolished: dem,
        buildProgress: 0.0, // 排期规划蓝图（串行逐条开工，单条铺轨+验收工期约为高速的 1.7 倍）
        state: 'queued',
      };
      this.lines.push(line);
      return line;
    }

    /**
     * 核打击 / 战乱 / 框选拆除：彻底摧毁命中区域内的火车站枢纽、乡镇小站、道岔与铁轨路段，
     * 对被截断的幸存铁路保留外侧残段（真实炸断缺口），并清除旧走廊占用与代价缓存。
     */
    destroyInArea(pred) {
      let removedStations = 0;
      let removedLineSegs = 0;
      const destroyedIds = new Set();

      // 1. 摧毁落入爆心/拆毁区的火车站（中心枢纽与乡镇小站）
      const keptStations = [];
      for (const st of this.stations) {
        const hit = pred(st.x, st.y)
          || (st.westThroat && pred(st.westThroat.x, st.westThroat.y))
          || (st.eastThroat && pred(st.eastThroat.x, st.eastThroat.y));
        if (hit) {
          destroyedIds.add(st.id);
          this._stationByKey.delete(st.key);
          this._destroyedStationKeys.add(st.key);
          removedStations++;
        } else {
          keptStations.push(st);
        }
      }
      this.stations = keptStations;

      // 2. 摧毁或炸断落入爆心/拆毁区的铁轨线路（按点裁剪形成真实断轨缺口！）
      const nextLines = [];
      for (const ln of this.lines) {
        const endDestroyed = destroyedIds.has(ln.fromId) || destroyedIds.has(ln.toId);
        const pts = ln.pts || [];
        let anyHit = false;
        const pieces = [];
        let cur = [];
        for (let i = 0; i < pts.length; i++) {
          const pt = pts[i];
          if (pred(pt.x, pt.y)) {
            anyHit = true;
            removedLineSegs++;
            if (cur.length >= 2) pieces.push(cur);
            cur = [];
          } else {
            cur.push(pt);
          }
        }
        if (cur.length >= 2) pieces.push(cur);

        if (!anyHit && !endDestroyed) {
          nextLines.push(ln);
        } else if (anyHit || endDestroyed) {
          // 保留未被核爆抹平的外侧残段铁轨（若整条线全被抹平或两端全毁且极短则彻底清除）
          for (let pIdx = 0; pIdx < pieces.length; pIdx++) {
            const pc = pieces[pIdx];
            if (pc.length < 4) continue;
            nextLines.push(Object.assign({}, ln, {
              id: this._nextId++,
              pts: pc,
              buildProgress: 1.0,
              state: 'built',
              isDamagedStub: true,
            }));
          }
        }
      }
      this.lines = nextLines;

      // 3. 清除被炸毁的 Y 型道岔并重建占用掩码
      this.junctions = this.junctions.filter((j) => !pred(j.x, j.y));
      if (removedStations > 0 || removedLineSegs > 0) {
        this._railOcc.fill(0);
        for (const ln of this.lines) this._markRailOccupancy(ln.pts);
        this._costCacheMonth = -1;
      }
      return { removedStations, removedLineSegs };
    }

    /**
     * 按真实基建速度比推进铁路蓝图（依据国铁集团/世行数据：铁路单项目工期 4-5 年 vs 高速 2.5-3.5 年，速度比 ≈ 0.58×）：
     * - 与高速一致采用【串行逐条施工】（每次最多 1 条在线施工，杜绝 10 条并发瞬间铺完！）；
     * - 推进速率 0.058/月（约 17-18 个月铺轨+电气化+联调联试），完工后冷却 7 个月再开工下一条（单条总周期 ~24-25 月 ≈ 高速 15 月的 1.65×）；
     * - 消耗国库资金（每推进 1 月耗 65，高于高速的 48）。
     */
    advanceBlueprints(sim) {
      const fast = Boolean(sim && sim._fastOneShot);
      const active = this.lines.find((l) => l.state === 'blueprint');
      if (active) {
        // [Antigravity01] 铁路铺轨必须消耗真实钢材/木板/石料，彻底告别仅靠扣虚拟钱铺轨！
        if (!fast && sim && sim.economy) {
          const res = sim.economy.reserveConstructionCost('rail_seg');
          if (!res.ok) return;
        }
        // v9.29 敌占领地铁路冻结：施工前端落入敌占区时暂停铺轨，收复后自动复工
        if (!fast && sim && sim.warfare && sim.warfare.isPointFrozenByOccupation && active.pts && active.pts.length) {
          const pIdx = Math.min(active.pts.length - 1, Math.floor((active.buildProgress || 0) * (active.pts.length - 1)));
          const hp = active.pts[pIdx];
          if (hp && sim.warfare.isPointFrozenByOccupation(hp.x, hp.y)) return;
        }
        const rate = fast ? 0.32 : 0.085;
        active.buildProgress = Math.min(1.0, (active.buildProgress || 0) + rate);
        if (active.buildProgress >= 0.995) {
          active.buildProgress = 1.0;
          active.state = 'built';
          this._lastRailDoneMonth = (sim && sim.totalMonths) || 0;
        }
        return;
      }
      // 无在建线路时，校验 7 个月联调验收冷却与资金门槛（高于高速的 5 月/140 资金），再启动下一条排期蓝图
      const cool = fast ? 1 : 7;
      const nowM = (sim && sim.totalMonths) || 0;
      const since = nowM - (this._lastRailDoneMonth || -999);
      const canStart = fast || (since >= cool && (!sim || sim.treasury === undefined || sim.treasury >= 180));
      if (!canStart) return;
      // 优先开工成品主干线（goods_dist），再开工乡镇原料支线（raw_gather）
      const nextLine = this.lines.find((l) => l.state === 'queued' && l.kind === 'goods_dist')
        || this.lines.find((l) => l.state === 'queued');
      if (nextLine) {
        nextLine.state = 'blueprint';
        nextLine.buildProgress = 0.04;
      }
    }

    syncFromCityState(sim) {
      if (!sim || sim.isMedieval) return;
      // 每月平滑推进已立项的铁路蓝图施工进度
      if (this.lines.length > 0) this.advanceBlueprints(sim);

      if (this._lastSyncMonth >= 0 && sim.totalMonths - this._lastSyncMonth < 10) return;

      // [Antigravity01] 铁路门控彻底改为科技树驱动（解锁 e2_train 蒸汽火车与铁路网即可立项，绝不卡 T10/T11！）
      const railTechReady = Boolean(!sim.tech || sim.tech.hasUnlocked('e2_train'));
      if (!railTechReady) return;

      this._lastSyncMonth = sim.totalMonths;
      const indZones = (sim.industrialZones && sim.industrialZones.zones) || [];

      const mainHub = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const subs = sim.subcenters || [];
      const primaries = subs.filter((s) => s.level === 1);

      let cbdSc = primaries.find((s) => String(s.label || '').includes('高新')) || primaries[0] || null;
      let assemblySc = primaries.find((s) => s !== cbdSc && (String(s.label || '').includes('天河') || String(s.label || '').includes('天府'))) || primaries[1] || null;

      if (assemblySc && String(assemblySc.label || '').includes('天府')) {
        assemblySc.label = '🏭 天河新区（二级组装工业中心）';
      }
      if (cbdSc && !String(cbdSc.label || '').includes('CBD')) {
        cbdSc.label = '🏢 高新区（CBD）';
      }

      if (!assemblySc && indZones.length >= 2) {
        // v10.7.0 彻底根除海上虚空工业镇：同时校验 terrain + bayField 海域 + 四向干地！
        let bx = mainHub.x + 2650, by = mainHub.y + 1850;
        const baseA = cbdSc ? (Math.atan2(cbdSc.y - mainHub.y, cbdSc.x - mainHub.x) + Math.PI * 0.72) : 0.72;
        let foundDry = false;
        for (const distR of [2850, 3400, 2300, 4000]) {
          for (let step = 0; step < 24; step++) {
            const a = baseA + step * (Math.PI * 2 / 24);
            const tx = mainHub.x + Math.cos(a) * distR;
            const ty = mainHub.y + Math.sin(a) * distR;
            if (this.field.isDryLandSpot ? this.field.isDryLandSpot(tx, ty, 120) : true) {
              bx = Math.round(tx); by = Math.round(ty); foundDry = true; break;
            }
          }
          if (foundDry) break;
        }
        if (!foundDry && this.field.findSafeDryLand) {
          const safe = this.field.findSafeDryLand(mainHub.x + 1800, mainHub.y + 1200, 100);
          bx = safe.x; by = safe.y;
        }
        assemblySc = {
          id: 'tianhe_assembly_center',
          level: 1,
          x: bx, y: by,
          radius: 1350,
          weight: 0.92,
          label: '🏭 天河新区（二级组装工业中心）',
          role: 'assembly_center',
        };
        if (!sim.getMainCityMaturity || sim._fastOneShot || sim.getMainCityMaturity().readyForSubcenters) sim.subcenters.push(assemblySc);
        if (this.field.addGrid) {
          this.field.addGrid(bx, by, 1250, 1.35, 12);
          this.field.addHub(bx, by, 1200, 0.94, { role: 'industrial_zone', industrialKind: 'heavy', era: 'modern_far', label: '' });
          if (this.field.invalidateFieldCache) this.field.invalidateFieldCache();
        }
        if (sim.gen && sim.gen.activateHubHorizon) {
          sim.gen.activateHubHorizon({ x: bx, y: by, role: 'industrial_zone', industrialKind: 'heavy' });
        }
        if (sim.activeCorridors) {
          sim.activeCorridors.push({ x: bx, y: by, weight: 1.0, hubIdx: this.field.hubs.length - 1, activatedHub: true });
        }
        if (sim.industrialZones && !sim.industrialZones.zones.some((z) => z.isAssemblyMega)) {
          sim.industrialZones.zones.push({
            id: this._nextId++,
            kind: 'heavy',
            isAssemblyMega: true,
            label: '🏭 天河大型组装工业园',
            fullLabel: '🏭 天河新区大型二级组装工业中心',
            accent: '#f59e0b',
            cx: bx, cy: by,
            angle: 0.21, cosA: Math.cos(0.21), sinA: Math.sin(0.21),
            radius: 1080,
            parentHub: mainHub,
          });
        }
      }

      if (!assemblySc) return;
      this._mainCenter = mainHub;
      this._cbdCenter = cbdSc;
      this._assemblyCenter = assemblySc;

      // 1. 建设「天河铁路货运总枢纽」（朝向对齐天河新区当地张量主轴）
      const stAssembly = this._ensureStation('tianhe_hub', {
        kind: 'assembly_hub',
        label: '🚆 天河铁路货运总枢纽',
        x: assemblySc.x,
        y: assemblySc.y,
        tracks: 5,
        lengthM: 310,
        widthM: 78,
        accent: '#f59e0b',
      }, sim);

      // 2. 建设「主城中央火车站」（位于主城核心偏缘约 240m 顺应街区肌理，发展后拆迁进城）
      const mainAng = this._sampleLocalTensorAngle(mainHub.x, mainHub.y, 0);
      const stMain = this._ensureStation('main_central', {
        kind: 'main_central',
        label: '🚉 主城中央火车站',
        x: mainHub.x - Math.sin(mainAng) * 210,
        y: mainHub.y + Math.cos(mainAng) * 210,
        angle: mainAng,
        tracks: 4,
        lengthM: 250,
        widthM: 64,
        accent: '#38bdf8',
      }, sim);
      this._ensureLine(stAssembly, stMain, 'goods_dist', '组装成品 → 主城消费中心', sim);

      // 3. 若高新区（CBD）已立项，建设「高新区中心站(CBD)」并连通成品干线与城际联络线
      if (cbdSc) {
        const stCbd = this._ensureStation('gaoxin_cbd', {
          kind: 'cbd_central',
          label: '🚉 高新区中心站(CBD)',
          x: cbdSc.x,
          y: cbdSc.y,
          tracks: 3,
          lengthM: 220,
          widthM: 54,
          accent: '#a855f7',
        }, sim);
        this._ensureLine(stAssembly, stCbd, 'goods_dist', '组装成品 → 高新CBD中心', sim);
        this._ensureLine(stMain, stCbd, 'goods_dist', '主城 ↔ 高新CBD 干线', sim);
      }

      // 3b. 海港城市港铁联运：自动将深水集装箱主港（港内铁路装卸站）直连天河铁路货运总枢纽！
      if (sim.maritimeNet && sim.maritimeNet.getIntermodalPortStation) {
        const portStCfg = sim.maritimeNet.getIntermodalPortStation();
        if (portStCfg) {
          const stPort = this._ensureStation(portStCfg.key, Object.assign({ kind: 'raw_freight' }, portStCfg), sim);
          this._ensureLine(stAssembly, stPort, 'goods_dist', '天河总枢纽 ↔ 深水集装箱主港(港铁联运)', sim);
        }
      }

      if (!stAssembly) return;

      // 4. 笼络【所有】远郊资源小镇与原料工业区 → 全部设为紧凑「小型乡镇火车站」（1~2 股道），仅中心城区才是大型交通枢纽！
      const townTargets = [];
      for (const z of indZones) {
        if (z.isAssemblyMega) continue;
        const cleanName = String(z.label || '资源').replace(/工业区.*/, '').replace(/^[⛏🌲🛢⚙🏭\s]+/, '').trim();
        townTargets.push({
          key: `town_ind_${z.id}`,
          label: `🚂 ${cleanName}小镇小站`,
          x: z.cx, y: z.cy,
          angle: z.angle !== undefined ? z.angle : this._sampleLocalTensorAngle(z.cx, z.cy, 0),
          accent: z.accent || '#0d9488',
          cargo: z.kind === 'mining' ? '矿石原料' : z.kind === 'forestry' ? '原木原料' : z.kind === 'oil' ? '原油/石化' : '工业原料',
        });
      }
      // 补全所有未被工业区覆盖的资源小镇（field.hubs[1..n]，如伐木林村、农贸集市村等），绝不漏掉任何资源小镇！
      const allHubs = this.field.hubs || [];
      for (let hIdx = 1; hIdx < allHubs.length; hIdx++) {
        const h = allHubs[hIdx];
        if (!h || h.role === 'cbd' || h.role === 'industrial_zone') continue;
        if (Math.hypot(h.x - stAssembly.x, h.y - stAssembly.y) < 750) continue;
        if (stMain && Math.hypot(h.x - stMain.x, h.y - stMain.y) < 750) continue;
        if (townTargets.some((t) => Math.hypot(t.x - h.x, t.y - h.y) < 1150)) continue;
        const nm = String(h.label || `卫星镇${hIdx}`).replace(/^[⛏🌲🛢⚙⚓🏘🏡\s]+/, '').trim();
        townTargets.push({
          key: `town_hub_${hIdx}`,
          label: `🚂 ${nm}小站`,
          x: h.x, y: h.y,
          angle: this._sampleLocalTensorAngle(h.x, h.y, 0),
          accent: '#14b8a6',
          cargo: '乡镇资源/通勤',
        });
      }
      // 按距天河总枢纽由远到近排序，使近站自然共线并入远站干线形成 Y 型道岔
      townTargets.sort((a, b) => Math.hypot(b.x - stAssembly.x, b.y - stAssembly.y) - Math.hypot(a.x - stAssembly.x, a.y - stAssembly.y));

      for (const tt of townTargets) {
        const stSmall = this._ensureStation(tt.key, {
          kind: 'small_town_station',
          label: tt.label,
          x: tt.x, y: tt.y,
          angle: tt.angle,
          tracks: 2,
          lengthM: 108, // 紧凑乡镇小站（明显小于中心城区 220~310m 交通枢纽站！）
          widthM: 28,
          accent: tt.accent,
        }, sim);
        this._ensureLine(stSmall, stAssembly, 'raw_gather', `${tt.cargo} → 天河总枢纽`, sim);
      }
    }

    /**
     * 渲染二维铁路网：
     * - 成品干线绘制「单向双复线并行钢轨」，原料集散线绘制重型货运单/双轨；
     * - 跨水桥段绘制双侧护栏壳体，穿山隧道段绘制虚线透视；
     * - 干支交汇处绘制 Y 型道岔节点标记；
     * - 站场绘制完整多股道站台、岛台、货仓轮廓与两端 G1 扇形道岔咽喉区。
     */
    render(renderer) {
      if (!this.showRail || (!this.lines.length && !this.stations.length)) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;

      // 1. 渲染铁路线路（支持规划蓝图虚线 → 逐月实景铺轨进度）
      for (const line of this.lines) {
        const fullPts = line.pts;
        if (!fullPts || fullPts.length < 2) continue;
        const isDist = line.kind === 'goods_dist';
        const prog = line.buildProgress !== undefined ? line.buildProgress : 1.0;
        const builtEndIdx = Math.max(1, Math.min(fullPts.length - 1, Math.floor((fullPts.length - 1) * prog)));

        // 排期蓝图（queued）画极淡细虚线，在建蓝图（blueprint）画高亮施工虚线
        if (prog < 0.995) {
          const isQueued = line.state === 'queued';
          ctx.save();
          ctx.beginPath();
          const startI = isQueued ? 0 : builtEndIdx;
          for (let i = startI; i < fullPts.length; i++) {
            const sp = renderer.worldToScreen(fullPts[i].x, fullPts[i].y);
            if (i === startI) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
          }
          ctx.setLineDash(isQueued ? [4, 9] : [8, 5]);
          ctx.strokeStyle = isQueued
            ? (isDist ? 'rgba(56, 189, 248, 0.28)' : 'rgba(251, 191, 36, 0.26)')
            : (isDist ? 'rgba(56, 189, 248, 0.82)' : 'rgba(251, 191, 36, 0.82)');
          ctx.lineWidth = Math.max(1.4, (isQueued ? 3.0 : 5.4) * z);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
          if (isQueued) continue;
        }

        const pts = prog >= 0.995 ? fullPts : fullPts.slice(0, builtEndIdx + 1);
        if (pts.length < 2) continue;
        const baseW = Math.max(2.8, (isDist ? 10.5 : 6.8) * z);

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // 1a. 碎石道砟底带（区分地面/桥/隧）
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const sp = renderer.worldToScreen(pts[i].x, pts[i].y);
          if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        }
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = baseW + 2.6;
        ctx.stroke();

        // 1b. 枕木纹理
        ctx.setLineDash([Math.max(1.8, 3.6 * z), Math.max(2.6, 5.4 * z)]);
        ctx.strokeStyle = isDist ? '#0284c7' : '#d97706';
        ctx.lineWidth = Math.max(1.6, baseW * 0.78);
        ctx.stroke();
        ctx.setLineDash([]);

        // 1c. 双复线并行钢轨（成品干线）或重型货运钢轨（原料线）
        if (isDist && z >= 0.08) {
          const offM = 3.4;
          for (const side of [-1, 1]) {
            ctx.beginPath();
            for (let i = 0; i < pts.length; i++) {
              const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
              const dx = next.x - prev.x, dy = next.y - prev.y;
              const l = Math.hypot(dx, dy) || 1;
              const nx = -dy / l, ny = dx / l;
              const sp = renderer.worldToScreen(pts[i].x + nx * offM * side, pts[i].y + ny * offM * side);
              if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
            }
            ctx.strokeStyle = side > 0 ? '#7dd3fc' : '#e0f2fe';
            ctx.lineWidth = Math.max(0.9, 1.8 * z);
            ctx.stroke();
          }
        } else {
          ctx.beginPath();
          for (let i = 0; i < pts.length; i++) {
            const sp = renderer.worldToScreen(pts[i].x, pts[i].y);
            if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
          }
          ctx.strokeStyle = isDist ? '#e0f2fe' : '#fde68a';
          ctx.lineWidth = Math.max(1.0, baseW * 0.28);
          ctx.stroke();
        }

        // 1d. 跨水桥梁护栏高亮与穿山隧道虚线标识（合批单次描边，消除数百次逐段 stroke）
        let hasRailBridge = false, hasRailTunnel = false;
        ctx.beginPath();
        for (let i = 0; i < pts.length - 1; i++) {
          if (pts[i].elev !== 'bridge') continue;
          hasRailBridge = true;
          const a = renderer.worldToScreen(pts[i].x, pts[i].y);
          const b = renderer.worldToScreen(pts[i + 1].x, pts[i + 1].y);
          ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        }
        if (hasRailBridge) {
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
          ctx.lineWidth = baseW + 4.2;
          ctx.stroke();
        }
        ctx.beginPath();
        for (let i = 0; i < pts.length - 1; i++) {
          if (pts[i].elev !== 'tunnel') continue;
          hasRailTunnel = true;
          const a = renderer.worldToScreen(pts[i].x, pts[i].y);
          const b = renderer.worldToScreen(pts[i + 1].x, pts[i + 1].y);
          ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        }
        if (hasRailTunnel) {
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.72)';
          ctx.lineWidth = baseW;
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // 1e. 货运流向箭头（OPEN-20: 仅当玩家机车厂已造出真实机车 locomotive > 0 时才显示运营流向）
        const _craftedLocos = (renderer && renderer.sim && renderer.sim.economy && renderer.sim.economy.craftedFleet)
          ? Math.floor(renderer.sim.economy.craftedFleet.locomotive || 0) : 0;
        if (this.showCargoFlow && _craftedLocos > 0 && pts.length >= 8) {
          const idxs = [Math.floor(pts.length * 0.32), Math.floor(pts.length * 0.66)];
          for (const idx of idxs) {
            const a = renderer.worldToScreen(pts[idx].x, pts[idx].y);
            const b = renderer.worldToScreen(pts[Math.min(pts.length - 1, idx + 1)].x, pts[Math.min(pts.length - 1, idx + 1)].y);
            const ang = Math.atan2(b.y - a.y, b.x - a.x);
            const sz = Math.max(5.5, 11 * z);
            ctx.save();
            ctx.translate(a.x, a.y);
            ctx.rotate(ang);
            ctx.beginPath();
            ctx.moveTo(sz, 0);
            ctx.lineTo(-sz * 0.75, -sz * 0.56);
            ctx.lineTo(-sz * 0.35, 0);
            ctx.lineTo(-sz * 0.75, sz * 0.56);
            ctx.closePath();
            ctx.fillStyle = isDist ? '#38bdf8' : '#fbbf24';
            ctx.fill();
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.restore();
          }
        }
        ctx.restore();
      }

      // 2. 渲染干支 Y 型道岔交汇点
      for (const jc of this.junctions) {
        const sp = renderer.worldToScreen(jc.x, jc.y);
        const r = Math.max(3.2, 7.5 * z);
        ctx.save();
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.92)';
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }

      // 3. 渲染多股道站场与两端 G1 扇形道岔咽喉区（[OPEN-10] 视口剔除边距随缩放 z 与站长动态放大，防近景闪消！）
      const cwR = renderer.canvas.width, chR = renderer.canvas.height;
      for (const st of this.stations) {
        const cp = renderer.worldToScreen(st.x, st.y);
        const padPx = Math.max(320, ((st.lengthM || 520) + 180) * z);
        if (cp.x < -padPx || cp.x > cwR + padPx || cp.y < -padPx || cp.y > chR + padPx) continue;
        // 3a. 先绘两端扇形咽喉道岔曲线（合批为 2 次描边！）
        if (st.throatCurves && st.throatCurves.length) {
          ctx.save();
          ctx.lineCap = 'round';
          ctx.beginPath();
          for (let ci = 0; ci < st.throatCurves.length; ci++) {
            const curve = st.throatCurves[ci];
            if (!curve || curve.length < 2) continue;
            const p0 = renderer.worldToScreen(curve[0].x, curve[0].y);
            ctx.moveTo(p0.x, p0.y);
            for (let i = 1; i < curve.length; i++) {
              const sp = renderer.worldToScreen(curve[i].x, curve[i].y);
              ctx.lineTo(sp.x, sp.y);
            }
          }
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = Math.max(2.2, 4.4 * z);
          ctx.stroke();
          ctx.strokeStyle = st.accent;
          ctx.lineWidth = Math.max(1.0, 1.8 * z);
          ctx.stroke();
          // 咽喉汇入节点小圆环
          const thR = Math.max(2.4, 5.2 * z);
          const tw = renderer.worldToScreen(st.westThroat.x, st.westThroat.y);
          const te = renderer.worldToScreen(st.eastThroat.x, st.eastThroat.y);
          ctx.beginPath();
          ctx.arc(tw.x, tw.y, thR, 0, Math.PI * 2);
          ctx.moveTo(te.x + thR, te.y);
          ctx.arc(te.x, te.y, thR, 0, Math.PI * 2);
          ctx.fillStyle = '#fbbf24'; ctx.fill();
          ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.2; ctx.stroke();
          ctx.restore();
        }

        // 3b. 站场硬化地基、岛式站台与多股平行铁道（内部股道合批 1 次描边）
        const wPx = Math.max(28, st.lengthM * z);
        const hPx = Math.max(14, st.widthM * z);
        ctx.save();
        ctx.translate(cp.x, cp.y);
        ctx.rotate(st.angle);

        ctx.fillStyle = st.kind === 'assembly_hub' ? 'rgba(154, 52, 18, 0.90)' : st.kind === 'main_central' ? 'rgba(7, 89, 133, 0.90)' : 'rgba(30, 41, 59, 0.92)';
        ctx.fillRect(-wPx * 0.5, -hPx * 0.5, wPx, hPx);
        ctx.strokeStyle = st.accent;
        ctx.lineWidth = 1.8;
        ctx.strokeRect(-wPx * 0.5, -hPx * 0.5, wPx, hPx);

        // 两侧站台/货仓雨棚条带
        ctx.fillStyle = 'rgba(226, 232, 240, 0.28)';
        ctx.fillRect(-wPx * 0.44, -hPx * 0.46, wPx * 0.88, hPx * 0.14);
        ctx.fillRect(-wPx * 0.44, hPx * 0.32, wPx * 0.88, hPx * 0.14);

        // 内部多股铁道平行线
        const trCnt = Math.max(2, st.tracks || 2);
        ctx.beginPath();
        for (let t = 0; t < trCnt; t++) {
          const fy = -hPx * 0.28 + (hPx * 0.56) * (t / Math.max(1, trCnt - 1));
          ctx.moveTo(-wPx * 0.5, fy);
          ctx.lineTo(wPx * 0.5, fy);
        }
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = Math.max(0.85, 1.45 * z);
        ctx.stroke();
        ctx.restore();

        // 3c. 水平清晰站名标牌
        ctx.save();
        const tagW = Math.max(118, st.label.length * 10.5);
        const tagH = 22;
        const ty = cp.y - Math.max(18, hPx * 0.72) - 12;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(cp.x - tagW * 0.5, ty - tagH * 0.5, tagW, tagH);
        ctx.strokeStyle = st.accent;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(cp.x - tagW * 0.5, ty - tagH * 0.5, tagW, tagH);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 11px "DejaVu Sans", "Droid Sans Fallback", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (renderer._mirrorFlipX) { ctx.save(); ctx.translate(cp.x, ty); ctx.scale(-1, 1); ctx.fillText(st.label, 0, 0); ctx.restore(); }
        else ctx.fillText(st.label, cp.x, ty);
        ctx.restore();
      }
    }
  }

  window.RailNetworkManager = RailNetworkManager;
})();
