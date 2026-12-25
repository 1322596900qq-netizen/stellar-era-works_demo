/**
 * @file roads/streamlines.js
 * @description 基于 RK4（四阶龙格-库塔）双向流线积分的三级城市道路骨架生成器（StreamlineRoadGenerator）。
 * 参考 ProbableTrain/MapGenerator 与 Beneš et al. (2014)，按主干道 → 次干道 → 支路分级生成，
 * 通过空间网格（SpatialGrid）控制间距，并执行 _pruneLongWhiskers 剪除过长无交叉探索毛刺。
 * @version 4.5.0
 */
(function () {
  /**
   * 根据坐标与流线 ID 计算 [0, 1) 确定性哈希值，用于赋予每条流线差异化生长预算。
   * @param {number} x - 起点 X 坐标
   * @param {number} y - 起点 Y 坐标
   * @param {number} id - 流线序号
   * @returns {number} [0, 1) 伪随机浮点值
   */
  function hashSeed(x, y, id) {
    let h = Math.imul(Math.round(x), 374761393) + Math.imul(Math.round(y), 668265263) + Math.imul(id, 1442695041);
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  /**
   * 轻量级 2D 空间网格，用于流线积分过程中的近邻碰撞截断（dTest）与间距控制（dSep）。
   *
   * @class SpatialGrid
   * @property {number} cellSize - 网格单元尺寸
   * @property {Map<string, Array<{x: number, y: number, id: number}>>} cells - 单元坐标键到采样点列表的映射
   */
  class SpatialGrid {
    /**
     * 构造空间网格。
     * @param {number} cellSize - 单元格边长
     */
    constructor(cellSize) { this.cellSize = cellSize; this.cells = new Map(); }
    /**
     * 向空间网格注册一个流线采样点。
     * @param {number} x - 采样点 X 坐标
     * @param {number} y - 采样点 Y 坐标
     * @param {number} streamId - 所属流线唯一 ID
     * @returns {void}
     */
    removeWhere(pred) {
      for (const [k, arr] of this.cells.entries()) {
        const kept = arr.filter((p) => !pred(p.x, p.y));
        if (kept.length === 0) this.cells.delete(k);
        else if (kept.length !== arr.length) this.cells.set(k, kept);
      }
    }

    addPoint(x, y, streamId, tx = null, ty = null) {
      const cx = Math.floor(x / this.cellSize), cy = Math.floor(y / this.cellSize);
      const k = ((cx + 8192) << 14) | (cy + 8192);
      let arr = this.cells.get(k);
      if (!arr) { arr = []; this.cells.set(k, arr); }
      arr.push({ x, y, streamId, tx, ty });
    }
    findNearestParallel(x, y, radius, excludeStreamId, ux, uy, minParCos = 0.80) {
      const r2 = radius * radius;
      const inv = 1 / this.cellSize;
      const cx0 = Math.floor((x - radius) * inv), cx1 = Math.floor((x + radius) * inv);
      const cy0 = Math.floor((y - radius) * inv), cy1 = Math.floor((y + radius) * inv);
      let best = null, bestD2 = r2;
      for (let cx = cx0; cx <= cx1; cx++) {
        const hi = (cx + 8192) << 14;
        for (let cy = cy0; cy <= cy1; cy++) {
          const arr = this.cells.get(hi | (cy + 8192));
          if (!arr) continue;
          for (let i = 0; i < arr.length; i++) {
            const p = arr[i];
            if (p.streamId === excludeStreamId) continue;
            if (p.tx === null || p.ty === null || p.tx === undefined || p.ty === undefined) continue;
            const par = Math.abs(ux * p.tx + uy * p.ty);
            if (par < minParCos) continue;
            const dx = p.x - x, dy = p.y - y;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2) { bestD2 = d2; best = p; }
          }
        }
      }
      return best;
    }
    /**
     * 在给定半径内查找最近的其他流线采样点（用于 T 字吸附与防重叠截断）。
     * @param {number} x - 查询点 X 坐标
     * @param {number} y - 查询点 Y 坐标
     * @param {number} radius - 搜索半径
     * @param {number} [excludeStreamId=-1] - 需要忽略的自身流线 ID
     * @returns {{x: number, y: number, id: number, dist: number}|null} 最近点信息或 null
     */
    hasNear(x, y, radius, excludeStreamId = -1) {
      return Boolean(this.findNearest(x, y, radius, excludeStreamId));
    }

    findNearest(x, y, radius, excludeStreamId = -1) {
      const r2 = radius * radius;
      const inv = 1 / this.cellSize;
      const cx0 = Math.floor((x - radius) * inv), cx1 = Math.floor((x + radius) * inv);
      const cy0 = Math.floor((y - radius) * inv), cy1 = Math.floor((y + radius) * inv);
      let best = null, bestD2 = r2;
      for (let cx = cx0; cx <= cx1; cx++) {
        const hi = (cx + 8192) << 14;
        for (let cy = cy0; cy <= cy1; cy++) {
          const arr = this.cells.get(hi | (cy + 8192));
          if (!arr) continue;
          for (let i = 0; i < arr.length; i++) {
            const p = arr[i];
            if (p.streamId === excludeStreamId) continue;
            const dx = p.x - x, dy = p.y - y;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2) { bestD2 = d2; best = p; }
          }
        }
      }
      return best;
    }
  }

  /**
   * 张量场三级道路骨架流线生成器（Major 主干道 / Arterial 次干道 / Minor 支路）。
   *
   * @class StreamlineRoadGenerator
   * @property {TensorField} field - 关联的全局张量场与吸引势场实例
   * @property {{halfW: number, halfH: number}} bounds - 世界生成边界半宽与半高
   * @property {Array<object>} majorRoads - 一级主干道流线集合
   * @property {Array<object>} arterialRoads - 二级次干道流线集合
   * @property {Array<object>} minorRoads - 三级支路流线集合
   * @property {number} _nextId - 递增流线 ID 计数器
   */
  class StreamlineRoadGenerator {
    /**
     * 构造流线道路生成器。
     * @param {TensorField} tensorField - 全局张量场实例
     * @param {{halfW: number, halfH: number}} [bounds={halfW: 3600, halfH: 2700}] - 世界边界
     */
    constructor(tensorField, bounds = { halfW: 3600, halfH: 2700 }) {
      this.field = tensorField;
      this.bounds = bounds;
      this.majorRoads = [];
      this.arterialRoads = [];
      this.minorRoads = [];
      this.nextStreamId = 1;
      this._runNonce = 0;
      this._planRng = null;
    }

    setRunNonce(nonce) {
      this._runNonce = (nonce >>> 0) || 1;
      let a = ((this.field ? this.field.seed : 2026) * 2654435761 ^ this._runNonce) >>> 0;
      this._planRng = function () {
        a |= 0; a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    _pRand() {
      if (!this._planRng) this.setRunNonce(this._runNonce || 1337);
      return this._planRng();
    }

    /**
     * 判断坐标 (x, y) 是否位于世界生成边界之内。
     * @private
     * @param {number} x - X 坐标
     * @param {number} y - Y 坐标
     * @returns {boolean} 在边界内返回 true
     */
    _inBounds(x, y) {
      return Math.abs(x) <= this.bounds.halfW && Math.abs(y) <= this.bounds.halfH;
    }

    /**
     * 采样局部张量主/次特征向量，并自动对齐到与上一步方向 prevDir 夹角 <= 90° 的同向半空间。
     * @private
     * @param {number} x - 采样点 X 坐标
     * @param {number} y - 采样点 Y 坐标
     * @param {boolean} isMajor - true 采样主特征向量，false 采样次特征向量
     * @param {{x: number, y: number}|null} prevDir - 上一步单位切向量
     * @returns {{x: number, y: number}} 方向一致的单位切向量
     */
    _sampleAlignedVec(x, y, isMajor, prevDir) {
      const t = this.field.sample(x, y);
      let v = isMajor ? t.getMajor() : t.getMinor();
      if (prevDir && v.x * prevDir.x + v.y * prevDir.y < 0) v = { x: -v.x, y: -v.y };
      return v;
    }

    /**
     * 执行单步四阶龙格-库塔（RK4）流线积分，确保道路弯道平滑无发散。
     * @private
     * @param {number} x - 当前点 X 坐标
     * @param {number} y - 当前点 Y 坐标
     * @param {boolean} isMajor - 沿主轴或次轴积分
     * @param {{x: number, y: number}} prevDir - 当前前进方向
     * @param {number} stepLen - 单步积分步长（米）
     * @returns {{x: number, y: number, dir: {x: number, y: number}}} 下一步坐标与新切向量
     */
    _rk4Step(x, y, isMajor, prevDir, stepLen) {
      const k1 = this._sampleAlignedVec(x, y, isMajor, prevDir);
      const k2 = this._sampleAlignedVec(x + k1.x * stepLen * 0.5, y + k1.y * stepLen * 0.5, isMajor, k1);
      const k3 = this._sampleAlignedVec(x + k2.x * stepLen * 0.5, y + k2.y * stepLen * 0.5, isMajor, k2);
      const k4 = this._sampleAlignedVec(x + k3.x * stepLen, y + k3.y * stepLen, isMajor, k3);
      let dx = (k1.x + 2 * k2.x + 2 * k3.x + k4.x) / 6;
      let dy = (k1.y + 2 * k2.y + 2 * k3.y + k4.y) / 6;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      return { x: x + dx * stepLen, y: y + dy * stepLen, dir: { x: dx, y: dy } };
    }

    /**
     * 从种子点出发沿正向（+1）或反向（-1）追踪半条道路流线，遇立交禁建区、低密度边界或邻近路网自动截断吸附。
     * @private
     * @param {number} sx - 种子点 X 坐标
     * @param {number} sy - 种子点 Y 坐标
     * @param {boolean} isMajor - 是否沿主特征向量追踪
     * @param {number} sign - 积分方向符号（+1 或 -1）
     * @param {object} cfg - 当前道路层级参数（step, dSep, dTest, minDensity 等）
     * @param {SpatialGrid} ownGrid - 同级流线空间网格
     * @param {SpatialGrid} allGrid - 全局流线空间网格
     * @param {number} streamId - 当前流线唯一 ID
     * @param {number} personalBudget - 该流线的个性化最大长度预算
     * @returns {Array<{x: number, y: number}>} 追踪得到的半条折线点数组
     */
    _traceHalf(sx, sy, isMajor, sign, cfg, ownGrid, allGrid, streamId, personalBudget) {
      const pts = [];
      let x = sx, y = sy;
      const initT = this.field.sample(x, y);
      const baseV = isMajor ? initT.getMajor() : initT.getMinor();
      let dir = { x: baseV.x * sign, y: baseV.y * sign };

      let outsideSteps = 0;
      const maxSteps = Math.max(4, Math.round(cfg.maxSteps * personalBudget));

      for (let step = 0; step < maxSteps; step++) {
        const next = this._rk4Step(x, y, isMajor, dir, cfg.stepLen);
        x = next.x; y = next.y; dir = next.dir;

        if (!this._inBounds(x, y)) break;
        if (this.field.inInterchangeExclusion(x, y, -10) || this.field.inPlayerZone(x, y, 4)) break;

        // Per-road variable density threshold so roads NEVER terminate on a smooth circular arc!
        const density = this.field.urbanDensity(x, y);
        const localMinD = cfg.minDensity * (1.28 - personalBudget * 0.52);
        if (density < localMinD) {
          outsideSteps++;
          if (outsideSteps > cfg.fringeSteps) break;
        } else {
          outsideSteps = 0;
        }

        let hitCore = false;
        for (let k = 0; k < this.field.basisFields.length; k++) {
          const bf = this.field.basisFields[k];
          if (bf.type === 'radial' && Math.hypot(x - bf.x, y - bf.y) < 36) { hitCore = true; break; }
        }
        if (hitCore) { pts.push({ x, y }); break; }

        if (step > 6) {
          if (Math.hypot(x - sx, y - sy) < cfg.stepLen * 1.6) { pts.push({ x: sx, y: sy }); break; }
          let selfHit = false;
          for (let m = 0; m < pts.length - 6; m += 2) {
            if (Math.hypot(x - pts[m].x, y - pts[m].y) < cfg.dTest * 0.72) {
              pts.push({ x: pts[m].x, y: pts[m].y }); selfHit = true; break;
            }
          }
          if (selfHit) break;
        }

        if (step >= 2) {
          const hitOwn = ownGrid.findNearest(x, y, cfg.dTest, streamId);
          if (hitOwn) { pts.push({ x: hitOwn.x, y: hitOwn.y }); break; }
          if (allGrid && cfg.snapToHigher) {
            const hitHigher = allGrid.findNearest(x, y, cfg.stepLen * 1.15, streamId);
            if (hitHigher) { pts.push({ x: hitHigher.x, y: hitHigher.y }); break; }
          }
        }
        pts.push({ x, y });
      }
      return pts;
    }

    /**
     * 批量生成指定层级（major / arterial / minor）的全部双向道路流线，并沿已成道路正交派生新种子。
     * @private
     * @param {Array<{x: number, y: number, isMajor: boolean}>} seeds - 初始种子队列
     * @param {object} cfg - 该层级的流线参数配置
     * @param {SpatialGrid|null} existingAllGrid - 已有高级别路网的空间网格
     * @returns {{roads: Array<object>, grid: SpatialGrid, allGrid: SpatialGrid}} 生成的道路列表与更新后的空间网格
     */
    _generateTier(seeds, cfg, existingAllGrid) {
      const ownMajorGrid = new SpatialGrid(Math.max(20, cfg.dSep * 0.5));
      const ownMinorGrid = new SpatialGrid(Math.max(20, cfg.dSep * 0.5));
      const roads = [];
      const queue = seeds.slice();

      let safety = 0;
      while (queue.length > 0 && safety < cfg.maxRoads) {
        const seed = queue.shift();
        if (!this._inBounds(seed.x, seed.y)) continue;
        if (this.field.inInterchangeExclusion(seed.x, seed.y, -4) || this.field.inPlayerZone(seed.x, seed.y, 4)) continue;
        if (this.field.urbanDensity(seed.x, seed.y) < cfg.minDensity * 0.85) continue;

        const targetGrid = seed.isMajor ? ownMajorGrid : ownMinorGrid;
        if (targetGrid.findNearest(seed.x, seed.y, cfg.dSep * 0.88) !== null) continue;

        const sid = this.nextStreamId++;
        // Asymmetric individual road length budget (0.45..1.45) — breaks uniform circular termination!
        const h = hashSeed(seed.x, seed.y, sid + this.field.seed);
        const budgetFwd = seed.isStarter ? 1.25 : (0.62 + h * 0.56);
        const budgetBwd = seed.isStarter ? 1.20 : (0.58 + ((h * 7.3) % 1) * 0.54);

        const fwd = this._traceHalf(seed.x, seed.y, seed.isMajor, 1, cfg, targetGrid, existingAllGrid, sid, budgetFwd);
        const bwd = this._traceHalf(seed.x, seed.y, seed.isMajor, -1, cfg, targetGrid, existingAllGrid, sid, budgetBwd);
        bwd.reverse();
        const full = bwd.concat([{ x: seed.x, y: seed.y }], fwd);
        if (full.length < cfg.minPoints) continue;

        for (let i = 0; i < full.length; i++) {
          targetGrid.addPoint(full[i].x, full[i].y, sid);
          if (existingAllGrid) existingAllGrid.addPoint(full[i].x, full[i].y, sid);
        }

        // Priority rank for staggered hierarchical growth (early spines shoot out FIRST!)
        roads.push({
          id: sid,
          tier: cfg.tier,
          isMajor: seed.isMajor,
          isStarter: Boolean(seed.isStarter),
          priority: seed.priority !== undefined ? seed.priority : (safety / Math.max(1, cfg.maxRoads)),
          pts: full,
        });
        safety++;

        const stride = Math.max(2, Math.round(cfg.dSep / cfg.stepLen));
        for (let i = stride; i < full.length - 1; i += stride) {
          const p = full[i], prev = full[i - 1];
          const dx = p.x - prev.x, dy = p.y - prev.y;
          const dl = Math.hypot(dx, dy) || 1;
          const nx = -dy / dl, ny = dx / dl;
          queue.push({ x: p.x, y: p.y, isMajor: !seed.isMajor, priority: (seed.priority || 0.2) + 0.12 });
          queue.push({ x: p.x + nx * cfg.dSep, y: p.y + ny * cfg.dSep, isMajor: seed.isMajor, priority: (seed.priority || 0.2) + 0.18 });
          queue.push({ x: p.x - nx * cfg.dSep, y: p.y - ny * cfg.dSep, isMajor: seed.isMajor, priority: (seed.priority || 0.2) + 0.18 });
        }
      }
      return roads;
    }

    // Prune unnatural ultra-long dangling road needles (> maxOverhang past last cross-street)
    // Preserves natural 0.5~1 block exploratory tips (yellow arrows), eliminates ugly 300m empty spikes (red arrows)!
    /**
     * 剪枝城市外缘无交叉连接的超长悬空毛刺（Whiskers），保留自然锯齿边缘同时消灭异常探针。
     * @private
     * @param {number} [maxOverhang=52] - 允许末端超出最后交叉点的最大悬伸长度（米）
     * @returns {void}
     */
    _pruneLongWhiskers(maxOverhang = 52) {
      const all = [...this.majorRoads, ...this.arterialRoads, ...this.minorRoads];
      const grid = new SpatialGrid(24);
      for (const r of all) {
        for (const p of r.pts) grid.addPoint(p.x, p.y, r.id);
      }
      for (const hw of this.field.highways) {
        for (const p of hw.pts) grid.addPoint(p.x, p.y, -999);
      }

      const trimOneEnd = (pts, roadId, fromStart) => {
        if (pts.length < 3) return pts;
        const arr = fromStart ? pts : pts.slice().reverse();
        // Find first index along `arr` that touches another road/highway within 26m
        let firstJct = -1;
        for (let i = 0; i < arr.length; i++) {
          if (grid.findNearest(arr[i].x, arr[i].y, 26, roadId) !== null) {
            firstJct = i;
            break;
          }
        }
        if (firstJct <= 0) return pts;
        // Walk backwards from firstJct keeping at most `maxOverhang` meters of exploratory tip!
        let acc = 0;
        let keepFrom = firstJct;
        for (let i = firstJct; i > 0; i--) {
          acc += Math.hypot(arr[i].x - arr[i - 1].x, arr[i].y - arr[i - 1].y);
          if (acc <= maxOverhang) keepFrom = i - 1;
          else break;
        }
        const trimmed = arr.slice(keepFrom);
        return fromStart ? trimmed : trimmed.reverse();
      };

      for (const list of [this.majorRoads, this.arterialRoads, this.minorRoads]) {
        for (let i = list.length - 1; i >= 0; i--) {
          const r = list[i];
          r.pts = trimOneEnd(r.pts, r.id, true);
          r.pts = trimOneEnd(r.pts, r.id, false);
          if (r.pts.length < 2) list.splice(i, 1);
        }
      }
    }

    /**
     * 执行完整三级道路骨架生成流程（Major → Arterial → Minor → 毛刺剪枝）。
     * @param {{majorSep: number, arterialSep: number, minorSep: number}} params - 三级道路标准间距参数
     * @returns {void}
     */
    generateAll(params) {
      this.majorRoads = [];
      this.arterialRoads = [];
      this.minorRoads = [];
      this.nextStreamId = 1;

      this.field.detectInterchanges();
      const allGrid = new SpatialGrid(28);

      const majorSeeds = [];
      for (const hb of this.field.hubs) {
        majorSeeds.push({ x: hb.x, y: hb.y, isMajor: true, isStarter: true, priority: 0.0 });
        majorSeeds.push({ x: hb.x, y: hb.y, isMajor: false, isStarter: true, priority: 0.0 });
      }
      if (!majorSeeds.length) {
        majorSeeds.push({ x: 0, y: 0, isMajor: true, isStarter: true, priority: 0.0 });
        majorSeeds.push({ x: 0, y: 0, isMajor: false, isStarter: true, priority: 0.0 });
      }

      for (const cr of this.field.highwayNet.collectorRings) {
        const crId = this.nextStreamId++;
        for (const p of cr.pts) allGrid.addPoint(p.x, p.y, crId);
      }
      for (const hw of this.field.highways) {
        const hwId = this.nextStreamId++;
        for (let i = 0; i < hw.pts.length; i++) {
          const p = hw.pts[i];
          allGrid.addPoint(p.x, p.y, hwId);
          if (i % 4 === 1 && !this.field.inInterchangeExclusion(p.x, p.y) && this.field.urbanDensity(p.x, p.y) >= 0.24) {
            majorSeeds.push({ x: p.x, y: p.y, isMajor: false, priority: 0.15 });
            majorSeeds.push({ x: p.x, y: p.y, isMajor: true, priority: 0.15 });
          }
        }
      }

      // Stage 1: Priority Major Arterials (Long, uneven exploration spines!)
      this.majorRoads = this._generateTier(
        majorSeeds,
        {
          tier: 'major',
          dSep: params.majorSep,
          dTest: params.majorSep * 0.54,
          stepLen: 20,
          maxSteps: 135,
          minPoints: 4,
          maxRoads: 155,
          minDensity: 0.22,
          fringeSteps: 1,
          snapToHigher: false,
        },
        allGrid
      );

      // Stage 2: Secondary Arterials (Lateral fishbone expansion off Major Spines)
      const artSeeds = [];
      for (const r of this.majorRoads) {
        const stride = Math.max(2, Math.round(params.arterialSep / 20));
        for (let i = stride; i < r.pts.length - 1; i += stride) {
          artSeeds.push({ x: r.pts[i].x, y: r.pts[i].y, isMajor: !r.isMajor, priority: r.priority + 0.25 });
        }
      }
      this.arterialRoads = this._generateTier(
        artSeeds,
        {
          tier: 'arterial',
          dSep: params.arterialSep,
          dTest: params.arterialSep * 0.52,
          stepLen: 15,
          maxSteps: 72,
          minPoints: 4,
          maxRoads: 350,
          minDensity: 0.34,
          fringeSteps: 1,
          snapToHigher: false,
        },
        allGrid
      );

      // Stage 3: Minor Local Streets (Slow local block infill behind active arterials)
      const minorSeeds = [];
      const parents = this.arterialRoads.concat(this.majorRoads);
      for (const r of parents) {
        const stride = Math.max(2, Math.round(params.minorSep / 15));
        for (let i = stride; i < r.pts.length - 1; i += stride) {
          minorSeeds.push({ x: r.pts[i].x, y: r.pts[i].y, isMajor: !r.isMajor, priority: r.priority + 0.45 });
        }
      }
      this.minorRoads = this._generateTier(
        minorSeeds,
        {
          tier: 'minor',
          dSep: params.minorSep,
          dTest: params.minorSep * 0.52,
          stepLen: 12,
          maxSteps: 36,
          minPoints: 3,
          maxRoads: 880,
          minDensity: 0.44,
          fringeSteps: 1,
          snapToHigher: true,
        },
        allGrid
      );

      this._pruneLongWhiskers(52);

      return {
        highwayCount: this.field.highways.length,
        interchangeCount: this.field.interchanges.length,
        majorCount: this.majorRoads.length,
        arterialCount: this.arterialRoads.length,
        minorCount: this.minorRoads.length,
      };
    }

    /**
     * 计算「非对称资金定向外扩」标量波前值 waveScore ∈ [0.02, 0.98]：
     * - 优先向活跃资源小镇走廊与玩家工业区方向扩张，空白无资源方向自然延后；
     * - 保持 180m 量化街区锯齿轮廓，绝不出现死板圆饼或孤立梳齿尖刺。
     * @param {number} x - 世界 X
     * @param {number} y - 世界 Y
     * @param {string} [tier='major'] - 道路等级
     * @param {Array<{x: number, y: number, weight: number}>} [corridors=[]] - 活跃资源走廊
     * @returns {number} 标量波前值
     */
    /**
     * 计算「非对称资金定向外扩」标量波前值 waveScore ∈ [0.02, 0.98]：
     * - 同时考虑距离「主城核心」与「已激活资源小镇（矿业/林业/石油）」的局部距离，保证林业/石油小镇也能完整长出街区；
     * - 优先沿活跃资源走廊与玩家工业区方向扩张，空白无资源方向自动延后。
     * @param {number} x - 世界 X
     * @param {number} y - 世界 Y
     * @param {string} [tier='major'] - 道路层级
     * @param {Array<{x: number, y: number, weight: number, hubIdx?: number}>} [corridors=[]] - 活跃走廊列表
     * @returns {number} 标量波前值
     */
    getWaveScore(x, y, tier = 'major', corridors = []) {
      if (this.field.isMedieval) {
        const a = this.field.getAttraction(x, y);
        const mainHub = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
        const dx = x - mainHub.x, dy = y - mainHub.y;
        const dCore = Math.hypot(dx, dy);
        let dNearestActive = dCore;
        if (corridors && corridors.length) {
          for (let i = 0; i < corridors.length; i++) {
            const c = corridors[i];
            if (c.activatedHub && c.weight >= 0.9) {
              const dh = Math.hypot(x - c.x, y - c.y);
              const scaledDh = dh * 1.45 + 220;
              if (scaledDh < dNearestActive) dNearestActive = scaledDh;
            }
          }
        }
        const coreBias = Math.min(0.42, (dNearestActive / 1280) * 0.42);
        const attractT = Math.max(0, Math.min(0.84, (1.0 - a) * 0.62));
        const tierLag = tier === 'major' ? 0.0 : tier === 'arterial' ? 0.022 : 0.044;
        const bx = Math.floor((x + 9000) / 95), by = Math.floor((y + 9000) / 95);
        const cellNoise = (window.TensorNoise.fbm2D(bx * 0.77, by * 0.77, this.field.seed + 313, 2) - 0.5) * 0.16;

        // Strong organic non-circular angular asymmetry + active corridor pull (prevents round pancake!)
        let dirShift = 0.0;
        if (dCore > 90 && dNearestActive === dCore) {
          const ang = Math.atan2(dy, dx);
          const ramp = Math.min(1, (dCore - 90) / 220);
          const asymLobe = (Math.sin(ang * 2 + this.field.seed * 0.7) * 0.095 + Math.cos(ang * 3 - this.field.seed * 0.45) * 0.075) * ramp;
          let bestAlign = -1, nearCorridor = 0;
          for (let i = 0; i < (corridors ? corridors.length : 0); i++) {
            const c = corridors[i];
            if (!c.weight || c.weight <= 0.01) continue;
            const cx = c.x - mainHub.x, cy = c.y - mainHub.y;
            const cl = Math.hypot(cx, cy) || 1;
            const cosA = (dx * cx + dy * cy) / (dCore * cl);
            if (cosA > bestAlign) bestAlign = cosA;
            const segD = window.distToSegment(x, y, mainHub.x, mainHub.y, c.x, c.y).dist;
            const belt = Math.exp(-(segD * segD) / (2 * 180 * 180)) * c.weight;
            if (belt > nearCorridor) nearCorridor = belt;
          }
          const dirBonus = (Math.max(0, bestAlign) * 0.13 + nearCorridor * 0.12) * ramp;
          const barrenPenalty = (bestAlign < 0.18 ? (0.18 - bestAlign) * 0.14 : 0) * ramp;
          dirShift = barrenPenalty - dirBonus + asymLobe;
        }
        const minDistFloor = Math.min(0.42, (dNearestActive / 1180) * 0.42);
        const raw = 0.02 + Math.max(minDistFloor, attractT * 0.58 + coreBias + dirShift) + tierLag + cellNoise * 0.75;
        return Math.max(0.02, Math.min(0.98, raw));
      }
      const a = this.field.getAttraction(x, y);
      const mainHub = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const dx = x - mainHub.x, dy = y - mainHub.y;
      const dCore = Math.hypot(dx, dy);

      // 计算到「最近已激活城镇」的局部距离（让已激活的林业/石油/矿业小镇各自围绕中心长出完整街区！）
      let dNearestActive = dCore;
      if (corridors && corridors.length && this.field.hubs) {
        for (let i = 0; i < corridors.length; i++) {
          const c = corridors[i];
          if (c.activatedHub && c.weight >= 0.95) {
            const dh = Math.hypot(x - c.x, y - c.y);
            // 资源小镇激活后，其 900m 核心区拥有与主城中圈同等的生长优先级
            // 资源小镇激活后，核心立即拥有高优先级生长权，保证全部 3~6 个小镇都能充分发育
            const scaledDh = dh * 1.05 + 190;
            if (scaledDh < dNearestActive) dNearestActive = scaledDh;
          }
        }
      }

      const coreBias = Math.min(0.36, (dNearestActive / 4800) * 0.36);
      const attractT = Math.max(0, Math.min(0.86, (1.0 - a) * 0.88));
      const mpW = this.field.morphParams || {};
      const tierLag = tier === 'major' ? 0.0 : tier === 'arterial' ? (mpW.tierLagArt !== undefined ? mpW.tierLagArt : 0.095) : (mpW.tierLagMinor !== undefined ? mpW.tierLagMinor : 0.195);
      const bx = Math.floor((x + 9000) / 180), by = Math.floor((y + 9000) / 180);
      const cellNoise = (window.TensorNoise.fbm2D(bx * 0.73, by * 0.73, this.field.seed + 211, 2) - 0.5) * 0.18;

      let dirShift = 0.0;
      if (dCore > 240 && corridors && corridors.length && dNearestActive === dCore) {
        const ramp = Math.min(1, (dCore - 240) / 480);
        let bestAlign = -1;
        let nearCorridor = 0;
        for (let i = 0; i < corridors.length; i++) {
          const c = corridors[i];
          if (!c.weight || c.weight <= 0.01) continue;
          const cx = c.x - mainHub.x, cy = c.y - mainHub.y;
          const cl = Math.hypot(cx, cy) || 1;
          const cosA = (dx * cx + dy * cy) / (dCore * cl);
          if (cosA > bestAlign) bestAlign = cosA;
          const segD = window.distToSegment(x, y, mainHub.x, mainHub.y, c.x, c.y).dist;
          const belt = Math.exp(-(segD * segD) / (2 * 380 * 380)) * c.weight;
          if (belt > nearCorridor) nearCorridor = belt;
        }
        // 预算优先向卫星镇喇叭口廊道倾斜，空白无资源方向自动抑制留给农田
        const fBias = mpW.funnelDirBias !== undefined ? mpW.funnelDirBias : 0.11;
        const bPen = mpW.barrenPenalty !== undefined ? mpW.barrenPenalty : 0.10;
        const dirBonus = (Math.max(0, bestAlign) * fBias + nearCorridor * (fBias * 0.55)) * ramp;
        const hasActFar = corridors.some((c) => c.activatedHub);
        const barrenPenalty = (hasActFar && bestAlign < 0.25 ? (0.25 - bestAlign) * bPen : 0) * ramp;
        dirShift = barrenPenalty - dirBonus;
      }

      const minDistFloor = Math.min(0.40, (dNearestActive / 4400) * 0.40);
      const raw = 0.02 + Math.max(minDistFloor, attractT * 0.65 + coreBias + dirShift) + tierLag + cellNoise * 0.7;
      return Math.max(0.02, Math.min(0.98, raw));
    }

    /**
     * 检查坐标 (x, y) 附近是否存在其他道路交叉连接（用于防止孤立平行直线无横向连通就铺路建房）。
     * @param {number} x - 世界 X
     * @param {number} y - 世界 Y
     * @param {number} excludeId - 当前所属流线 ID
     * @param {number} [radius=85] - 检查半径（米）
     * @returns {boolean} 存在交叉连接返回 true
     */
    hasCrossRoadNear(x, y, excludeId, radius = 85) {
      return Boolean(this._hAllGrid && this._hAllGrid.findNearest(x, y, radius, excludeId) !== null);
    }

    isInsideHorizon(x, y, waveT, corridors, tier = 'major') {
      return this.getWaveScore(x, y, tier, corridors) <= waveT;
    }

    /**
     * 初始化基于 v4.5 清晰街区间距（180m / 92m / 48m）的波前限域在线流线引擎（疏密通透、绝不糊成一坨！）。
     * @param {{majorSep: number, arterialSep: number, minorSep: number}} params - 道路间距参数
     * @returns {void}
     */
    initHorizonOnline(params) {
      this.majorRoads = [];
      this.arterialRoads = [];
      this.minorRoads = [];
      this.nextStreamId = 1;

      const isMed = Boolean(this.field.isMedieval);
      // v11.0.0 对齐真实规划 4:2:1 级配与兵推 v9.45.0 海港城市黄金间距 (158 / 86 / 46)，根除主次干过稀与三级 18m 糊面条！
      const majorSep = isMed ? Math.max(72, (params && params.majorSep) || 96) : Math.max(158, ((params && params.majorSep) || 158) * 0.92);
      const arterialSep = isMed ? Math.max(42, (params && params.arterialSep) || 54) : Math.max(86, ((params && params.arterialSep) || 86) * 0.94);
      const minorSep = isMed ? Math.max(24, (params && params.minorSep) || 28) : Math.max(44, (params && params.minorSep) || 44);

      this._hCfgs = isMed ? {
        major: { tier: 'major', dSep: majorSep, dTest: majorSep * 0.58, stepLen: 14, maxSteps: 28, maxRoads: 200, minDensity: 0.28, fringeSteps: 0, snapToHigher: false },
        arterial: { tier: 'arterial', dSep: arterialSep, dTest: arterialSep * 0.56, stepLen: 11, maxSteps: 18, maxRoads: 240, minDensity: 0.32, fringeSteps: 0, snapToHigher: false },
        minor: { tier: 'minor', dSep: minorSep, dTest: minorSep * 0.58, stepLen: 9, maxSteps: 14, maxRoads: 340, minDensity: 0.55, fringeSteps: 0, snapToHigher: true },
      } : (() => {
        const mp = this.field.morphParams || {};
        return {
          // v10.7.0 对齐 v9.26 清晰二级网格骨架：放开 major/arterial 外延步数与配额、降低 arterial 密度门槛，收紧 minor 防止三级野蛮生长！
          // v10.8.0 均衡层级配比：一/二级形成密区密、疏区疏的闭合网格，三级充实填满每个闭合大格（目标骨架 35%~55%、三级 45%~65%）！
          major: { tier: 'major', dSep: majorSep, dTest: majorSep * 0.58, stepLen: 28, maxSteps: 185, maxRoads: 680, minDensity: 0.06, fringeSteps: 0, snapToHigher: false },
          arterial: { tier: 'arterial', dSep: arterialSep, dTest: arterialSep * 0.56, stepLen: 24, maxSteps: 92, maxRoads: 1400, minDensity: 0.12, fringeSteps: 0, snapToHigher: false },
          minor: { tier: 'minor', dSep: minorSep, dTest: minorSep * 0.54, stepLen: 12, maxSteps: 46, maxRoads: 9600, minDensity: 0.14, fringeSteps: 0, snapToHigher: true },
        };
      })();

      this._hAllGrid = new SpatialGrid(30);
      this._hGrids = {
        major: { major: new SpatialGrid(Math.max(22, majorSep * 0.5)), minor: new SpatialGrid(Math.max(22, majorSep * 0.5)) },
        arterial: { major: new SpatialGrid(Math.max(22, arterialSep * 0.5)), minor: new SpatialGrid(Math.max(22, arterialSep * 0.5)) },
        minor: { major: new SpatialGrid(Math.max(20, minorSep * 0.5)), minor: new SpatialGrid(Math.max(20, minorSep * 0.5)) },
      };

      this._hCounts = { major: 0, arterial: 0, minor: 0 };
      this._hQueues = { major: [], arterial: [], minor: [] };
      this._hTips = { major: [], arterial: [], minor: [] };

      const mainHub = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      if (!params || !params.skipMainHubSeed) {
        this.activateHubHorizon(mainHub);
      }
      this.injectPlayerPortalsHorizon();
    }

    /**
     * v6.3 将沿用的中世纪城外主干道、环城林荫道与升格商道注册进现代空间网格（SpatialGrid），
     * 让现代新生道路在靠近旧路时自然 T 字吸附止步，彻底杜绝现代网格直接“压”在旧小镇道路上的双层重叠！
     * @param {Array<{pts: Array<{x:number,y:number}>}>} roads
     */
    /** 精准清空被拆除/战乱/核打击抹平区域内的旧空间网格占用，释放灾后重建空间！ */
    clearSpatialGridsInArea(pred) {
      if (this._hAllGrid && this._hAllGrid.removeWhere) this._hAllGrid.removeWhere(pred);
      if (this._hGrids) {
        for (const t of ['major', 'arterial', 'minor']) {
          if (this._hGrids[t]) {
            if (this._hGrids[t].major && this._hGrids[t].major.removeWhere) this._hGrids[t].major.removeWhere(pred);
            if (this._hGrids[t].minor && this._hGrids[t].minor.removeWhere) this._hGrids[t].minor.removeWhere(pred);
          }
        }
      }
    }

    registerInheritedRoads(roads, wallVerts = null) {
      if (!roads || !roads.length || !this._hAllGrid || !this._hGrids) return;
      const inWall = (px, py) => {
        if (!wallVerts || wallVerts.length < 3) return false;
        let inside = false;
        for (let i = 0, j = wallVerts.length - 1; i < wallVerts.length; j = i++) {
          const xi = wallVerts[i].x, yi = wallVerts[i].y, xj = wallVerts[j].x, yj = wallVerts[j].y;
          if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi)) inside = !inside;
        }
        return inside;
      };
      for (const r of roads) {
        if (!r.pts || r.pts.length < 2) continue;
        const sid = this.nextStreamId++;
        let accMinor = 35, accArt = 70;
        for (let i = 0; i < r.pts.length; i++) {
          const pt = r.pts[i];
          this._hAllGrid.addPoint(pt.x, pt.y, sid);
          // v10.7.0 仅将中世纪一/二级骨架路注册进现代二级排斥网，绝不让中世纪三级小巷堵死现代二级干道外延！
          if (r.tier !== 'minor') {
            if (r.tier === 'major') {
              this._hGrids.major.major.addPoint(pt.x, pt.y, sid);
              this._hGrids.major.minor.addPoint(pt.x, pt.y, sid);
            }
            this._hGrids.arterial.major.addPoint(pt.x, pt.y, sid);
            this._hGrids.arterial.minor.addPoint(pt.x, pt.y, sid);
          }
          // v7.3 城外沿用的旧路升格为二级道路后，绝不锁死 minor 网格！并沿两侧播撒密集现代三级道路（minor）与次干补密种子！
          if (i < r.pts.length - 1) {
            const nxt = r.pts[i + 1];
            const dx = nxt.x - pt.x, dy = nxt.y - pt.y;
            const d = Math.hypot(dx, dy);
            const steps = Math.min(20, Math.floor(d / 28));
            for (let k = 1; k < steps; k++) {
              const t = k / steps;
              const ix = pt.x + dx * t;
              const iy = pt.y + dy * t;
              this._hAllGrid.addPoint(ix, iy, sid);
              if (r.tier !== 'minor') {
                if (r.tier === 'major') {
                  this._hGrids.major.major.addPoint(ix, iy, sid);
                  this._hGrids.major.minor.addPoint(ix, iy, sid);
                }
                this._hGrids.arterial.major.addPoint(ix, iy, sid);
                this._hGrids.arterial.minor.addPoint(ix, iy, sid);
              }
            }
            if (d > 6) {
              const nx = -dy / d, ny = dx / d;
              const mx = (pt.x + nxt.x) * 0.5, my = (pt.y + nxt.y) * 0.5;
              const mh0 = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
              let distC = Math.hypot(mx - mh0.x, my - mh0.y);
              // v9.7 一级中心享有与主城核完全平等的独立生长波前（类似独立直辖区/独立市，向四面八方自由扩张不受主城半径截断！）
              const scH = this.field.subcentersRef || [];
              for (let si = 0; si < scH.length; si++) {
                if (scH[si].level === 1) {
                  const ds1 = Math.hypot(mx - scH[si].x, my - scH[si].y);
                  if (ds1 < distC) distC = ds1;
                }
              }
              accMinor += d;
              accArt += d;
              if (distC < 1250 && !inWall(mx, my)) {
                if (accArt >= 95) {
                  accArt = 0;
                  for (const side of [-1, 1]) {
                    const sx = mx + nx * 64 * side, sy = my + ny * 64 * side;
                    if (!inWall(sx, sy) && this._inBounds(sx, sy) && !this.field.inPlayerZone(sx, sy, 8)) {
                      this._hQueues.arterial.push({ x: sx, y: sy, isMajor: true, priority: 0.01 });
                      this._hQueues.arterial.push({ x: sx, y: sy, isMajor: false, priority: 0.01 });
                      this._hQueues.major.push({ x: sx, y: sy, isMajor: side > 0, priority: 0.01 });
                    }
                  }
                }
                if (accMinor >= 88) {
                  accMinor = 0;
                  for (const side of [-1, 1]) {
                    const sx = mx + nx * 32 * side, sy = my + ny * 32 * side;
                    if (!inWall(sx, sy) && this._inBounds(sx, sy) && !this.field.inPlayerZone(sx, sy, 4)) {
                      this._hQueues.minor.push({ x: sx, y: sy, isMajor: true, priority: 0.08 });
                    }
                  }
                }
                if (accArt >= 135) {
                  accArt = 0;
                  for (const side of [-1, 1]) {
                    const sx = mx + nx * 46 * side, sy = my + ny * 46 * side;
                    if (!inWall(sx, sy) && this._inBounds(sx, sy) && !this.field.inPlayerZone(sx, sy, 4)) {
                      this._hQueues.arterial.push({ x: sx, y: sy, isMajor: true, priority: 0.04 });
                      this._hQueues.arterial.push({ x: sx, y: sy, isMajor: false, priority: 0.04 });
                    }
                  }
                }
              }
            }
          }
        }
      }
    }

    /**
     * v6.4 单向向外延续播种：从城外旧路开放末端或古城门外侧，严格沿原出射方向向量 (dirX, dirY)
     * 启动单向生长尖端（绝不原地生成正交黑十字 `+`！），让现代道路从旧路尽头无缝向外延伸。
     */
    releaseRoadQuota(tier, count = 1) {
      if (this._hCounts && this._hCounts[tier] !== undefined) {
        this._hCounts[tier] = Math.max(0, this._hCounts[tier] - count);
      }
    }

    spawnOutwardContinuation(sx, sy, dirX, dirY, tier = 'major', bypassCap = false) {
      const cfg = this._hCfgs[tier];
      if (!cfg || (!bypassCap && this._hCounts[tier] >= cfg.maxRoads)) return null;
      const len = Math.hypot(dirX, dirY) || 1;
      const ux = dirX / len, uy = dirY / len;
      // 前移 26m 越过旧路端点自身的 SpatialGrid 占用，避免刚起步 1 步就自撞旧路截断
      const ox = sx + ux * 26, oy = sy + uy * 26;
      if (!this._inBounds(ox, oy) || this.field.inPlayerZone(ox, oy, 4)) return null;

      // 选择与 (ux, uy) 最对齐的张量场轴（major 还是 minor），使后续积分平滑顺延原方向
      const t0 = this.field.sample(ox, oy);
      const vMaj = t0.getMajor(), vMin = t0.getMinor();
      const isMajor = Math.abs(ux * vMaj.x + uy * vMaj.y) >= Math.abs(ux * vMin.x + uy * vMin.y);
      const targetGrid = isMajor ? this._hGrids[tier].major : this._hGrids[tier].minor;

      // v9.15 根治叠罗汉“成一坨”：播种前严格检测前方 dSep 间距，已有同向/密集路网时直接拒绝，绝不原地叠加！
      const probeD = Math.max(38, cfg.dTest * 0.9);
      const px2 = sx + ux * probeD, py2 = sy + uy * probeD;
      if (targetGrid.hasNear(px2, py2, cfg.dSep * 0.54)) return null;
      if (targetGrid.hasNear(ox, oy, cfg.dTest * 0.48)) return null;

      const sid = this.nextStreamId++;
      // 首点紧贴旧路末端 (sx, sy)，保证 100% 无缝不断连！
      const p0 = { x: sx, y: sy, birthT: 0, state: 'built' };
      const p1 = { x: ox, y: oy, birthT: 99, state: 'planned' };
      const road = { id: sid, tier, isMajor, isStarter: true, priority: 0, pts: [p0, p1] };
      targetGrid.addPoint(ox, oy, sid);
      this._hAllGrid.addPoint(ox, oy, sid);

      if (tier === 'major') this.majorRoads.push(road);
      else if (tier === 'arterial') this.arterialRoads.push(road);
      else this.minorRoads.push(road);
      this._hCounts[tier]++;

      const tipObj = {
        road, sid, tier, cfg, isMajor, sign: 1,
        x: ox, y: oy, sx: ox, sy: oy,
        dir: { x: ux, y: uy },
        step: 1,
        graceSteps: 2, // v9.15 仅保留 2 步(~40m)脱离母路口保护，彻底杜绝 6 步(120m)盲穿已有路网叠成一坨！
        maxSteps: Math.max(8, Math.round(cfg.maxSteps * 1.15)),
        personalBudget: 1.15,
        alive: true,
        distSinceSeed: 0,
        distSinceArtSeed: 0,
        distSinceMinorSeed: 0,
      };
      this._hTips[tier].push(tipObj);
      road._spawnedTip = tipObj;
      // v7.2 在向外延伸 190m 处主动向左右法向预播横向主干，根治正东等方向单线无交叉的空白扇区！
      const cx = sx + ux * 190, cy = sy + uy * 190;
      if (this._inBounds(cx, cy) && !this.field.inPlayerZone(cx, cy, 4)) {
        this._hQueues.major.push({ x: cx, y: cy, isMajor: !isMajor, priority: 0.02 });
      }
      return road;
    }

    /**
     * 激活指定城镇中心的初始正交十字路口。
     * @param {{x: number, y: number}} hub - 城镇中心
     * @returns {void}
     */
    activateHubHorizon(hub) {
      this._spawnHorizonStream(hub.x, hub.y, true, 'major', true, 0);
      this._spawnHorizonStream(hub.x, hub.y, false, 'major', true, 0);
      // [OPEN-34 / RL39] 为资源小镇/卫星镇按二级街道规范间距(86m)沿张量场方向播撒闭合二级骨架与三级支路种子，
      // 杜绝小镇缺少二级间距骨架或三级路 0% 的畸形毛刺路网！
      const isOuterTown = Boolean(hub && (hub.role === 'village' || hub.role === 'suburb' || hub.role === 'satellite' || hub.era));
      if (isOuterTown && this.field && this.field.sample && this._hCfgs && this._hQueues) {
        const t = this.field.sample(hub.x, hub.y);
        const v1 = t.getMajor();
        const v2 = t.getMinor();
        const artSep = ((this._hCfgs.arterial && this._hCfgs.arterial.dSep) || 86) * 2.25;
        const minSep = ((this._hCfgs.minor && this._hCfgs.minor.dSep) || 44) * 1.95;
        // [OPEN-35 / RL40] 沿张量场法向 ±1 格稀疏二级间距(~194m)建立规整稀疏二级街道骨架，闭合外圈街区
        for (const sgn of [-1, 1]) {
          this._hQueues.arterial.push({ x: hub.x + v2.x * artSep * sgn, y: hub.y + v2.y * artSep * sgn, isMajor: true, priority: 0.06 });
          this._hQueues.arterial.push({ x: hub.x + v1.x * artSep * sgn, y: hub.y + v1.y * artSep * sgn, isMajor: false, priority: 0.06 });
        }
        // 在二级街区内部按稀疏三级间距(~86m)播撒少量三级支路种子，保持村镇通透感
        if (!this.field.isMedieval) {
          for (const sgn of [-0.5, 0.5]) {
            const mx = hub.x + v1.x * artSep * sgn + v2.x * minSep * sgn;
            const my = hub.y + v1.y * artSep * sgn + v2.y * minSep * sgn;
            this._hQueues.minor.push({ x: mx, y: my, isMajor: true, priority: 0.14 });
            this._hQueues.minor.push({ x: mx, y: my, isMajor: false, priority: 0.16 });
          }
        }
      }
    }

    /**
     * 将玩家铺设的工业大道外接驳口注入主干种子队列。
     * @returns {void}
     */
    injectPlayerPortalsHorizon() {
      if (!this._hQueues || !this.field.playerPlan || !this.field.playerPlan.roads.length) return;
      const portals = this.field.playerPlan.getRoadPortals();
      for (const pr of this.field.playerPlan.roads) {
        if (pr._hRegistered) continue;
        pr._hRegistered = true;
        const pid = this.nextStreamId++;
        for (const p of pr.pts) this._hAllGrid.addPoint(p.x, p.y, pid);
      }
      for (const pt of portals) {
        if (!pt.outside) continue;
        const sx = pt.x + pt.dx * 14, sy = pt.y + pt.dy * 14;
        if (!this.field.inPlayerZone(sx, sy, 2)) {
          this._hQueues.major.push({ x: sx, y: sy, isMajor: true, priority: 0.01 });
          this._hQueues.major.push({ x: sx, y: sy, isMajor: false, priority: 0.01 });
        }
      }
    }

    /**
     * 启动一条新的波前限域流线。
     * @private
     */
    /**
     * [OPEN-35 / RL40] 外围资源小镇间距倍率：
     * 仅作用于主城核外围（距主城 >=380m）且落在资源小镇影响圈（距 hubs[1..] < 400m）内的道路，
     * 绝不干扰主城区与高新区/天府新区（一级副中心）的既有路网规划。
     * @private
     */
    _getOuterTownSepMul(x, y, tier) {
      const hubs = this.field && this.field.hubs;
      if (!hubs || hubs.length < 2) return 1.0;
      const mh0 = hubs[0] || { x: 0, y: 0 };
      const dMain = Math.hypot(x - mh0.x, y - mh0.y);
      if (this.field.isMedieval) {
        if (dMain >= 320) {
          return (tier === 'major') ? 2.30 : (tier === 'arterial' ? 2.65 : 2.00);
        }
        return 1.0;
      }
      if (dMain < 380) return 1.0;
      for (let hi = 1; hi < hubs.length; hi++) {
        const oh = hubs[hi];
        if (oh && Math.hypot(x - oh.x, y - oh.y) < 400) {
          // 现代资源小镇：一级间距 ~340m、二级 ~202m、三级 ~88m，确保显著疏于主城与高新区
          return (tier === 'major') ? 2.30 : (tier === 'arterial' ? 2.35 : 2.00);
        }
      }
      return 1.0;
    }

    _findParallelMajorNear(x, y, radius, excludeSid, ux, uy, minParCos = 0.80) {
      const gMaj = this._hGrids && this._hGrids.major && this._hGrids.major.major;
      const gMin = this._hGrids && this._hGrids.major && this._hGrids.major.minor;
      const h1 = gMaj ? gMaj.findNearestParallel(x, y, radius, excludeSid, ux, uy, minParCos) : null;
      const h2 = gMin ? gMin.findNearestParallel(x, y, radius, excludeSid, ux, uy, minParCos) : null;
      if (!h1) return h2;
      if (!h2) return h1;
      const d1 = (h1.x - x) ** 2 + (h1.y - y) ** 2;
      const d2 = (h2.x - x) ** 2 + (h2.y - y) ** 2;
      return d1 <= d2 ? h1 : h2;
    }


    // Cast a straight forward ray (with optional slight +/-12deg cone tolerance via segment intersection)
    // against existing road segments to form a clean 0-kink T-junction instead of snapping to off-angle vertices!
    _findForwardSegmentHit(tip, prevPt, maxDist, includeAllTiers = false) {
      if (!prevPt || !tip || !tip.dir) return null;
      const dl = Math.hypot(tip.dir.x, tip.dir.y) || 1;
      const ux = tip.dir.x / dl, uy = tip.dir.y / dl;
      const ax = prevPt.x, ay = prevPt.y;
      const bx = ax + ux * maxDist, by = ay + uy * maxDist;
      const minX = Math.min(ax, bx) - 8, maxX = Math.max(ax, bx) + 8;
      const minY = Math.min(ay, by) - 8, maxY = Math.max(ay, by) + 8;

      const lists = includeAllTiers
        ? [this.majorRoads || [], this.arterialRoads || [], this.minorRoads || []]
        : (tip.tier === 'major' ? [this.majorRoads || []] : [this.majorRoads || [], this.arterialRoads || []]);

      let bestT = Infinity, bestPt = null;
      for (let li = 0; li < lists.length; li++) {
        const list = lists[li];
        for (let ri = 0; ri < list.length; ri++) {
          const rd = list[ri];
          if (!rd || rd.id === tip.sid || !rd.pts || rd.pts.length < 2) continue;
          const pts = rd.pts;
          for (let i = 0; i < pts.length - 1; i++) {
            const p1 = pts[i], p2 = pts[i + 1];
            if (Math.max(p1.x, p2.x) < minX || Math.min(p1.x, p2.x) > maxX ||
                Math.max(p1.y, p2.y) < minY || Math.min(p1.y, p2.y) > maxY) continue;
            const rX = bx - ax, rY = by - ay;
            const sX = p2.x - p1.x, sY = p2.y - p1.y;
            const denom = rX * sY - rY * sX;
            if (Math.abs(denom) < 1e-7) continue;
            const qpX = p1.x - ax, qpY = p1.y - ay;
            const t = (qpX * sY - qpY * sX) / denom;
            const u = (qpX * rY - qpY * rX) / denom;
            if (t >= 0.04 && t <= 1.0 && u >= -0.02 && u <= 1.02) {
              const dist = t * maxDist;
              if (dist >= 4.0 && dist < bestT) {
                bestT = dist;
                bestPt = { x: ax + t * rX, y: ay + t * rY };
              }
            }
          }
        }
      }
      // Check rail barrier along ray so T-junction never jumps across a railway!
      if (bestPt && this.v5Skeleton && this.v5Skeleton.segmentCrossesCorridor) {
        if (this.v5Skeleton.segmentCrossesCorridor(prevPt, bestPt, tip.tier)) return null;
      }
      return bestPt;
    }

    _isValidForwardSnap(tip, prevPt, hitPt, maxDist, minCos = 0.65) {
      if (!hitPt || !prevPt) return false;
      const dx = hitPt.x - prevPt.x, dy = hitPt.y - prevPt.y;
      const d = Math.hypot(dx, dy);
      if (d < 3.0 || d > maxDist) return false;
      const ux = dx / d, uy = dy / d;
      if (tip.dir) {
        const dl = Math.hypot(tip.dir.x, tip.dir.y) || 1;
        if ((ux * tip.dir.x + uy * tip.dir.y) / dl < minCos) return false;
      }
      const pts = tip.road && tip.road.pts;
      if (pts && pts.length >= 2) {
        const pp = tip.sign === 1 ? pts[pts.length - 2] : pts[1];
        const px = prevPt.x - pp.x, py = prevPt.y - pp.y;
        const pl = Math.hypot(px, py);
        if (pl > 1.0 && (ux * px + uy * py) / pl < 0.55) return false;
      }
      return true;
    }

    _spawnHorizonStream(sx, sy, isMajor, tier, isStarter, priority) {
      const cfg = this._hCfgs[tier];
      if (!cfg || this._hCounts[tier] >= (isStarter ? cfg.maxRoads + 32 : cfg.maxRoads)) return null;
      if (!this._inBounds(sx, sy)) return null;
      if (this.field.inInterchangeExclusion(sx, sy, -4) || this.field.inPlayerZone(sx, sy, 4)) return null;
      if (!this.field.isMedieval && this.field.medievalWallRef && Math.hypot(sx - this.field.medievalWallRef.cx, sy - this.field.medievalWallRef.cy) < (this.field.medievalWallRef.radius || 380) + 18) return null;
      const d0 = this.field.urbanDensity(sx, sy);
      if (!isStarter && d0 < cfg.minDensity) return null;

      const mpS = this.field.morphParams || {};
      const s3 = mpS.sparse3xScale || 2.6;
      const s4 = mpS.sparse4xScale || 3.6;
      const townMul = this._getOuterTownSepMul(sx, sy, tier);
      let suburbanScale = townMul;
      if (!this.field.isMedieval && this.field.getSparsityProfile) {
        const prof0 = this.field.getSparsityProfile(sx, sy);
        if (prof0.level >= 5) return null;
        if (tier === 'arterial' && !prof0.allowArterial) return null;
        if (tier === 'minor') {
          if (!prof0.allowMinor) return null;
          if (prof0.minorProb < 0.99 && !isStarter && hashSeed(sx, sy, this.nextStreamId + this.field.seed) > prof0.minorProb) {
            return null;
          }
        }
        if (!isStarter) suburbanScale = Math.max(suburbanScale, prof0.sepScale);
      }
      const effSep = cfg.dSep * suburbanScale;
      const targetGrid = isMajor ? this._hGrids[tier].major : this._hGrids[tier].minor;
      if (!isStarter && targetGrid.findNearest(sx, sy, effSep * 0.90) !== null) return null;
      if (isStarter && townMul > 1.01 && targetGrid.findNearest(sx, sy, effSep * 0.72) !== null) return null;

      const sid = this.nextStreamId++;
      const h = hashSeed(sx, sy, sid + this.field.seed);
      const budgetFwd = isStarter ? 1.18 : (0.58 + h * 0.50);
      const budgetBwd = isStarter ? 1.14 : (0.55 + ((h * 7.3) % 1) * 0.48);

      const startPt = { x: sx, y: sy, birthT: 99, state: 'planned' };
      const road = { id: sid, tier, isMajor, isStarter, priority: priority || 0, pts: [startPt] };

      targetGrid.addPoint(sx, sy, sid);
      this._hAllGrid.addPoint(sx, sy, sid);

      if (tier === 'major') this.majorRoads.push(road);
      else if (tier === 'arterial') this.arterialRoads.push(road);
      else this.minorRoads.push(road);
      this._hCounts[tier]++;

      const initT = this.field.sample(sx, sy);
      const baseV = isMajor ? initT.getMajor() : initT.getMinor();

      for (const sign of [1, -1]) {
        const budget = sign === 1 ? budgetFwd : budgetBwd;
        this._hTips[tier].push({
          road, sid, tier, cfg, isMajor, sign,
          x: sx, y: sy, sx, sy,
          dir: { x: baseV.x * sign, y: baseV.y * sign },
          step: 0,
          maxSteps: Math.max(4, Math.round(cfg.maxSteps * budget)),
          personalBudget: (this.field.randConfig && this.field.randConfig.stepJitter === false) ? budget : budget * (0.88 + this._pRand() * 0.24),
          alive: true,
          distSinceSeed: 0,
          distSinceArtSeed: 0,
          distSinceMinorSeed: 0,
        });
      }
      return road;
    }

    /**
     * 在当前非对称波前 waveT 内部按 major → arterial → minor 推进规整街区蓝图，
     * 严格遵循 urbanDensity 边界（fringeSteps = 0），彻底杜绝扎进农田的黑色梳齿尖刺！
     * @param {number} waveT - 当前规划波前阈值
     * @param {Array<object>} corridors - 当前活跃资源走廊
     * @returns {Array<object>} 新增 Planned 线段
     */
    /**
     * 现代路网「毛胡须剪尾」：将超出最后一个真实交叉路口的悬空尾段全部剪除（最多保留 1 步 ~22m 短尽端），
     * 彻底消除城市与卫星镇外缘成排向外乱刺的平行长胡须。
     * @private
     */
    _pruneTipWhisker(tip) {
      // 严格单调生长：已提交渲染的路段绝不事后截断回退
      return;
      const road = tip.road;
      if (!road || road.pts.length < 3) return;
      const pts = road.pts;
      const searchR = Math.max(24, tip.cfg.stepLen * 1.45);
      if (tip.sign === 1) {
        let lastAnchorIdx = -1;
        for (let i = pts.length - 1; i >= 1; i--) {
          if (pts[i].state === 'built' || this._hAllGrid.findNearest(pts[i].x, pts[i].y, searchR, road.id) !== null) {
            lastAnchorIdx = i;
            break;
          }
        }
        // [OPEN-34 / RL39] 严格截断至最后一个真实交叉口(lastAnchorIdx)，绝不再多留 +1 步悬空毛刺！
        const keepEnd = lastAnchorIdx >= 0 ? lastAnchorIdx : 1;
        if (pts.length - 1 - keepEnd >= 1) {
          for (let i = keepEnd + 1; i < pts.length; i++) {
            if (pts[i].state !== 'built') pts[i]._pruned = true;
          }
          // 仅截断未建成的尾部蓝图点，已建点绝对不回退！
          let trimTo = pts.length - 1;
          while (trimTo > keepEnd && pts[trimTo].state !== 'built') trimTo--;
          pts.length = trimTo + 1;
        }
      } else {
        let firstAnchorIdx = -1;
        for (let i = 0; i <= pts.length - 2; i++) {
          if (pts[i].state === 'built' || this._hAllGrid.findNearest(pts[i].x, pts[i].y, searchR, road.id) !== null) {
            firstAnchorIdx = i;
            break;
          }
        }
        // [OPEN-34 / RL39] 严格截断至首个真实交叉口(firstAnchorIdx)，消除反方向悬空毛刺！
        const keepStart = firstAnchorIdx >= 0 ? firstAnchorIdx : Math.max(0, pts.length - 2);
        if (keepStart >= 1) {
          let trimCount = 0;
          while (trimCount < keepStart && pts[trimCount].state !== 'built') {
            pts[trimCount]._pruned = true;
            trimCount++;
          }
          if (trimCount > 0) pts.splice(0, trimCount);
        }
      }
    }

    /**
     * v9.11 T10 局部外扩专用积分器：仅对新播撒的 2~3 个 tip 局部推进，绝不扫描旧队列和全图活跃端点（136ms → <2ms）。
     */
    expandSpecificTips(tips, waveT, corridors, maxStepsPerTip = 22, opts = null) {
      const newlyPlanned = [];
      if (!tips || !tips.length) return newlyPlanned;
      const boundsBox = opts && opts.boundsBox ? opts.boundsBox : null;
      const tdMap = opts && opts.targetDensityMap ? opts.targetDensityMap : null;
      const spawnLocalCross = Boolean(opts && opts.spawnLocalCross);
      const tierRank = (t) => (t === 'minor' ? 3 : (t === 'arterial' ? 2 : 1));
      const queue = tips.slice();
      const tipSet = new Set(queue);
      let crossSpawned = 0;
      const maxCrossSpawns = spawnLocalCross ? (opts && opts.maxCrossSpawns !== undefined ? opts.maxCrossSpawns : 10) : 0;

      for (let qi = 0; qi < queue.length; qi++) {
        const tip = queue[qi];
        if (!tip || !tip.alive) continue;
        const tier = tip.tier || 'major';
        const tRank = tierRank(tier);
        const cfg = tip.cfg;
        const targetGrid = tip.isMajor ? this._hGrids[tier].major : this._hGrids[tier].minor;
        let steps = 0;
        while (tip.alive && steps < maxStepsPerTip) {
          if (window.PerfStats) window.PerfStats.streamSteps++;
          const next = this._rk4Step(tip.x, tip.y, tip.isMajor, tip.dir, cfg.stepLen);
          if (boundsBox && (next.x < boundsBox.minX || next.x > boundsBox.maxX || next.y < boundsBox.minY || next.y > boundsBox.maxY)) {
            tip.alive = false; break;
          }
          if (!boundsBox && !this.isInsideHorizon(next.x, next.y, waveT, corridors, tier)) break;
          if (tdMap && tdMap.getTier(next.x, next.y) < tRank) {
            tip.alive = false; break;
          }
          if (!this.field.isMedieval && this.field.getSparsityProfile) {
            const profE = this.field.getSparsityProfile(next.x, next.y);
            if (profE.level >= 5) { tip.alive = false; break; }
            if (tier === 'minor' && !profE.allowMinor) { tip.alive = false; break; }
            if (tier === 'arterial' && !profE.allowArterial) { tip.alive = false; break; }
          } else {
            const density = this.field.urbanDensity(next.x, next.y);
            const localMinD = cfg.minDensity * (1.14 - tip.personalBudget * 0.32);
            if (density < localMinD) { tip.alive = false; break; }
          }
          if (this.field.farmlandRef && typeof this.field.farmlandRef.hitsProtectedParcel === 'function' && this.field.farmlandRef.hitsProtectedParcel(next.x, next.y, 10)) {
            tip.alive = false; break;
          }
          if (!this._inBounds(next.x, next.y)) { tip.alive = false; break; }
          if (this.field.inInterchangeExclusion(next.x, next.y, 6) || this.field.inPlayerZone(next.x, next.y, 4)) {
            tip.alive = false; break;
          }
          if (this.field.terrain && this.field.terrain.isRoadBlocked) {
            const m1x = tip.x + (next.x - tip.x) * 0.5, m1y = tip.y + (next.y - tip.y) * 0.5;
            if (this.field.terrain.isRoadBlocked(next.x, next.y, 6) || this.field.terrain.isRoadBlocked(m1x, m1y, 6)) {
              tip.alive = false; break;
            }
          }
          const inGrace = (tip.graceSteps || 0) > 0;
          if (!inGrace) {
            const snapR = cfg.dTest * 1.15 * this._getOuterTownSepMul(next.x, next.y, tier);
            const hit = targetGrid.findNearest(next.x, next.y, snapR, tip.sid);
            if (hit) {
              const prevPt = tip.road.pts[tip.road.pts.length - 1];
              const rayHit = this._findForwardSegmentHit(tip, prevPt, snapR * 1.45, false);
              const bestSnap = rayHit || (this._isValidForwardSnap(tip, prevPt, hit, cfg.stepLen * 1.75, 0.65) ? hit : null);
              if (bestSnap) {
                const snapPt = { x: bestSnap.x, y: bestSnap.y, birthT: 99, state: 'planned' };
                tip.road.pts.push(snapPt);
                newlyPlanned.push({ road: tip.road, tier, a: prevPt, b: snapPt, state: 'planned' });
              }
              tip.alive = false;
              break;
            }
          } else {
            tip.graceSteps--;
          }
          const newPt = { x: next.x, y: next.y, birthT: 99, state: 'planned' };
          const prevPt = tip.road.pts[tip.road.pts.length - 1];
          tip.road.pts.push(newPt);
          newlyPlanned.push({ road: tip.road, tier, a: prevPt, b: newPt, state: 'planned' });
          targetGrid.addPoint(next.x, next.y, tip.sid);
          this._hAllGrid.addPoint(next.x, next.y, tip.sid);
          tip.x = next.x; tip.y = next.y;
          tip.dir = next.dir;
          tip.step++;
          steps++;
          const crossStride = (opts && opts.denseInfill) ? 3 : 5;
          if (spawnLocalCross && crossSpawned < maxCrossSpawns && steps >= 3 && (steps % crossStride === 0)) {
            const allowedT = tdMap ? tdMap.getTier(next.x, next.y) : 1;
            const cTier = allowedT >= 3 ? 'minor' : (allowedT >= 2 ? 'arterial' : 'major');
            if (allowedT >= 1) {
              const side = (crossSpawned % 2 === 0) ? 1 : -1;
              const pxDir = -next.dir.y * side, pyDir = next.dir.x * side;
              const cCfg = this._hCfgs[cTier];
              const probeX = next.x + pxDir * Math.max(32, (cCfg ? cCfg.dTest : 32) * 0.85);
              const probeY = next.y + pyDir * Math.max(32, (cCfg ? cCfg.dTest : 32) * 0.85);
              const cRoad = (cCfg && !this._hAllGrid.hasNear(probeX, probeY, cCfg.dTest * 0.72))
                ? this.spawnOutwardContinuation(next.x, next.y, pxDir, pyDir, cTier, true)
                : null;
              if (cRoad && cRoad._spawnedTip) {
                queue.push(cRoad._spawnedTip);
                tipSet.add(cRoad._spawnedTip);
                crossSpawned++;
              }
            }
          }
          if (tip.step >= tip.maxSteps) { tip.alive = false; break; }
        }
        if (!tip.alive && !this.field.isMedieval) {
          this._pruneTipWhisker(tip);
        }
      }
      // 从 _hTips[tier] 移除已完成的局部 tip，避免滞留堆积
      for (const tier of ['major', 'arterial', 'minor']) {
        const pool = this._hTips[tier];
        if (!pool || !pool.length) continue;
        for (let i = pool.length - 1; i >= 0; i--) {
          if (tipSet.has(pool[i]) && !pool[i].alive) {
            pool.splice(i, 1);
          }
        }
      }
      return newlyPlanned;
    }

    expandHorizonTo(waveT, corridors, workBudget = null) {
      const newlyPlanned = [];
      const maxRounds = (workBudget && workBudget.maxRounds) ? workBudget.maxRounds : 4;
      const maxLaunch = (workBudget && workBudget.maxLaunch) ? workBudget.maxLaunch : 22;
      const tipStepCap = (workBudget && workBudget.tipStepCap) ? workBudget.tipStepCap : 6;

      const runTierInsideHorizon = (tier, maxWork) => {
        let work = 0;
        const pool = this._hTips[tier];
        const q = this._hQueues[tier];
        let progressMade = true, rounds = 0;

        while (progressMade && work < maxWork && rounds < maxRounds) {
          progressMade = false; rounds++;
          let launched = 0;
          for (let qi = q.length - 1; qi >= 0 && launched < maxLaunch && work < maxWork; qi--) {
            const sd = q[qi];
            if (!this.isInsideHorizon(sd.x, sd.y, waveT, corridors, tier)) continue;
            q.splice(qi, 1);
            if (this._spawnHorizonStream(sd.x, sd.y, sd.isMajor, tier, false, sd.priority)) {
              launched++; progressMade = true;
            }
          }

          // 公平轮转推进（Round-Robin）：每个 tip 单轮最多走 6 步，彻底杜绝主城独占算力导致外围卫星镇饿死！
          const poolCount = pool.length;
          for (let pi2 = 0; pi2 < poolCount && work < maxWork; pi2++) {
            const tip = pool.shift();
            if (!tip) break;
            if (!tip.alive) {
              if (!this.field.isMedieval) this._pruneTipWhisker(tip);
              continue;
            }
            const cfg = tip.cfg;
            const targetGrid = tip.isMajor ? this._hGrids[tier].major : this._hGrids[tier].minor;
            let tipWork = 0;

            while (tip.alive && work < maxWork && tipWork < tipStepCap) {
              if (window.PerfStats) window.PerfStats.streamSteps++;
              let next = this._rk4Step(tip.x, tip.y, tip.isMajor, tip.dir, cfg.stepLen);
              if (tier === 'major' && !this.field.isMedieval && tip.step >= 3) {
                const _mh0 = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
                const _rCur = Math.hypot(next.x - _mh0.x, next.y - _mh0.y);
                if (_rCur > 900) {
                  const _ndl = Math.hypot(next.dir.x, next.dir.y) || 1;
                  const _nux = next.dir.x / _ndl, _nuy = next.dir.y / _ndl;
                  const _repR = 145;
                  const _parNbr = this._findParallelMajorNear(next.x, next.y, _repR, tip.sid, _nux, _nuy, 0.78);
                  if (_parNbr) {
                    const _rx = next.x - _parNbr.x, _ry = next.y - _parNbr.y;
                    const _rd = Math.hypot(_rx, _ry);
                    if (_rd > 10 && _rd < _repR) {
                      const _latDot = _rx * (-_nuy) + _ry * _nux;
                      const _sgn = _latDot >= 0 ? 1 : -1;
                      const _strength = 0.36 * (1 - _rd / _repR); // gentle lateral fan-out (max ~20 deg)
                      const _sx = _nux + (-_nuy) * _sgn * _strength;
                      const _sy = _nuy + (_nux) * _sgn * _strength;
                      const _sl = Math.hypot(_sx, _sy) || 1;
                      const _fx = tip.x + (_sx / _sl) * cfg.stepLen;
                      const _fy = tip.y + (_sy / _sl) * cfg.stepLen;
                      const _blocked = this.v5Skeleton && (this.v5Skeleton.isRoadBlockedByCorridor(_fx, _fy, tier) || this.v5Skeleton.segmentCrossesCorridor({ x: tip.x, y: tip.y }, { x: _fx, y: _fy }, tier));
                      const _terrBad = this.field.terrain && this.field.terrain.isRoadBlocked && this.field.terrain.isRoadBlocked(_fx, _fy, 6);
                      if (!_blocked && !_terrBad && this._inBounds(_fx, _fy)) {
                        next = { x: _fx, y: _fy, dir: { x: _sx / _sl, y: _sy / _sl } };
                      }
                    }
                  }
                }
              }
              if (!this.isInsideHorizon(next.x, next.y, waveT, corridors, tier)) break;

              // 严格限制在城市密度边界内 + 避开 5km 外永久保护农田（道路沿农田外缘绕行！）
              const density = this.field.urbanDensity(next.x, next.y);
              const localMinD = cfg.minDensity * (1.14 - tip.personalBudget * 0.32);
              if (density < localMinD) { tip.alive = false; break; }
              if (this.field.farmlandRef && typeof this.field.farmlandRef.hitsProtectedParcel === 'function' && this.field.farmlandRef.hitsProtectedParcel(next.x, next.y, 10)) {
                tip.alive = false;
                break;
              }
              if (!this.field.isMedieval && this.field.getSparsityProfile) {
                const profN = this.field.getSparsityProfile(next.x, next.y);
                if (profN.level >= 5) { tip.alive = false; break; }
                if (tier === 'minor' && !profN.allowMinor) { tip.alive = false; break; }
                if (tier === 'arterial' && !profN.allowArterial) { tip.alive = false; break; }
                // 3级青区保留原版干净交叉检查防毛刺；仅 4 级蓝区允许顺张量场弯曲向外探索（不强制闭合）
                if (profN.level === 3 && tip.step >= 20 && !this.hasCrossRoadNear(next.x, next.y, tip.sid, cfg.dSep * 3.2)) {
                  tip.alive = false; break;
                }
                if (profN.allowOpenExplore && tip.step >= 22) { tip.alive = false; break; }
              }
              if (this.field.isMedieval) {
                // 1. Stone Wall Isolation: inner alleys never pierce out; outer lanes never enter wall masonry
                const mw = this.field.medievalWallRef;
                if (mw && mw.innerPoly && mw.outerPoly) {
                  const prevIn = window.PolyClip.pointInConvexPoly(tip.x, tip.y, mw.innerPoly);
                  const nextIn = window.PolyClip.pointInConvexPoly(next.x, next.y, mw.innerPoly);
                  const nextOut = window.PolyClip.pointInConvexPoly(next.x, next.y, mw.outerPoly);
                  if (prevIn && !nextIn) { tip.alive = false; break; }
                  if (!prevIn && nextOut) { tip.alive = false; break; }
                }
                // 2. Medieval Outer Sparsity & Anti-Spider-Leg:
                //    Dense minor/arterial grids ONLY inside core (<320m) or tiny outer village centers (<170m);
                //    countryside between wall and villages stays open for farmland & exploratory trade roads!
                const mhC = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
                const dCoreNext = Math.hypot(next.x - mhC.x, next.y - mhC.y);
                let dOuterHub = 1e9;
                for (let hi = 1; hi < (this.field.hubs ? this.field.hubs.length : 0); hi++) {
                  const dh = Math.hypot(next.x - this.field.hubs[hi].x, next.y - this.field.hubs[hi].y);
                  if (dh < dOuterHub) dOuterHub = dh;
                }
                // Strictly center-dense, outer-sparse:
                // minor alleys ONLY in the inner heart (<205m); arterial ONLY in core (<260m) or tiny village center (<145m);
                // outer ring (>260m) has ONLY sparse exploratory major lanes!
                // Strictly center-dense, outer-sparse:
                // minor alleys ONLY inside the main heart (<205m);
                // outer villages (<235m) & gate-front suburbs (<120m outside gate) allow sparse major/arterial ONLY (never denser than main core!)
                // Strictly center-dense, outer-sparse:
                // minor alleys ONLY inside the main heart (<205m);
                // outer skirt around wall (<510m, especially near all gates) & outer villages (<235m) grow sparse major/arterial ONLY (NEVER denser than main city!)
                const inHeart = dCoreNext < 205;
                const inMidCore = dCoreNext < 265;
                const angSk = Math.atan2(next.y - mhC.y, next.x - mhC.x); const skLim = 475 * (1 + 0.20 * Math.sin(angSk * 2 + this.field.seed * 0.73) + 0.13 * Math.cos(angSk * 3 - this.field.seed * 0.41)); const inOuterSkirt = dCoreNext < skLim;
                const inOuterVillage = dOuterHub < 190;
                let inGateSuburb = false;
                const mwGates = this.field.medievalWallRef && this.field.medievalWallRef.gates;
                if (mwGates && mwGates.length) {
                  for (let gi = 0; gi < mwGates.length; gi++) {
                    const g = mwGates[gi];
                    if (Math.hypot(next.x - (g.x + g.nx * 90), next.y - (g.y + g.ny * 90)) < 165) {
                      inGateSuburb = true; break;
                    }
                  }
                }
                if (tier === 'minor' && !inHeart && dOuterHub >= 155) { tip.alive = false; break; }
                if (tier === 'arterial' && !inMidCore && !inOuterVillage && !inGateSuburb) { tip.alive = false; break; }
                if (!inOuterSkirt && !inOuterVillage && dOuterHub > 260) { tip.alive = false; break; }
                if (tip.step >= 6 && !this.hasCrossRoadNear(next.x, next.y, tip.sid, cfg.dSep * 1.3) && density < 0.38) {
                  tip.alive = false;
                  break;
                }
                // 3. Trade-Road Flanking: outside the wall, secondary village alleys connect cleanly to the sides of primary trade roads without smearing across them
                const trs = this.field.medievalTradeRoadsRef;
                if (trs && trs.length && mw && mw.outerPoly && !window.PolyClip.pointInConvexPoly(next.x, next.y, mw.outerPoly)) {
                  let hitsTrade = false;
                  for (let ti2 = 0; ti2 < trs.length; ti2++) {
                    const pts = trs[ti2].pts;
                    for (let pi = 0; pi < pts.length - 1; pi++) {
                      const dSeg = window.distToSegment(next.x, next.y, pts[pi].x, pts[pi].y, pts[pi + 1].x, pts[pi + 1].y).dist;
                      if (dSeg < 14) { hitsTrade = true; break; }
                    }
                    if (hitsTrade) break;
                  }
                  if (hitsTrade && tip.step >= 2) { tip.alive = false; break; }
                }
              }

              const prevPt = tip.sign === 1 ? tip.road.pts[tip.road.pts.length - 1] : tip.road.pts[0];
              tip.x = next.x; tip.y = next.y; tip.dir = next.dir;
              tip.step++; work++; tipWork++; progressMade = true;

              let terminate = false;
              let finalPt = { x: tip.x, y: tip.y, birthT: 99, state: 'planned' };

              // [V5.0.0_CORRIDOR_BARRIER]
              if (this.v5Skeleton && (this.v5Skeleton.isRoadBlockedByCorridor(tip.x, tip.y, tier) || this.v5Skeleton.segmentCrossesCorridor(prevPt, tip, tier))) {
                tip.alive = false; break;
              }
              if (!this._inBounds(tip.x, tip.y) || this.field.inInterchangeExclusion(tip.x, tip.y, -10) || this.field.inPlayerZone(tip.x, tip.y, 4)) {
                tip.alive = false; break;
              }
              for (let k = 0; k < this.field.basisFields.length; k++) {
                const bf = this.field.basisFields[k];
                if (bf.type === 'radial' && Math.hypot(tip.x - bf.x, tip.y - bf.y) < 36) { terminate = true; break; }
              }
              if (!terminate && tip.step > 6 && Math.hypot(tip.x - tip.sx, tip.y - tip.sy) < cfg.stepLen * 1.6) {
                finalPt = { x: tip.sx, y: tip.sy, birthT: 99, state: 'planned' };
                terminate = true;
              }
              if (!terminate && tip.step >= 2) {
                const _townTestMul = this._getOuterTownSepMul(tip.x, tip.y, tier);
                // Priority 1: Exact straight-ahead ray intersection with any existing cross-road segment (0-kink T-junction!)
                const stepRay = this._findForwardSegmentHit(tip, prevPt, cfg.stepLen * 1.35, cfg.snapToHigher);
                if (stepRay) {
                  tip._hitCross = true;
                  finalPt = { x: stepRay.x, y: stepRay.y, birthT: 99, state: 'planned' };
                  terminate = true;
                } else {
                  const hitOwn = (tip.graceSteps && tip.step <= tip.graceSteps) ? null : targetGrid.findNearest(tip.x, tip.y, cfg.dTest * _townTestMul, tip.sid);
                  if (hitOwn) {
                    const hdx = hitOwn.x - prevPt.x, hdy = hitOwn.y - prevPt.y;
                    const hd = Math.hypot(hdx, hdy) || 1;
                    const dl = Math.hypot(tip.dir.x, tip.dir.y) || 1;
                    const cosToHit = (hdx * tip.dir.x + hdy * tip.dir.y) / (hd * dl);
                    // Only react if hitOwn is ahead or laterally crowding us (ignore points strictly behind us!)
                    if (cosToHit >= -0.10) {
                      const extRay = this._findForwardSegmentHit(tip, prevPt, cfg.dTest * _townTestMul * 1.45, false);
                      if (extRay) {
                        tip._hitCross = true;
                        finalPt = { x: extRay.x, y: extRay.y, birthT: 99, state: 'planned' };
                        terminate = true;
                      } else if (this._isValidForwardSnap(tip, prevPt, hitOwn, cfg.stepLen * 1.75, 0.65)) {
                        tip._hitCross = true;
                        finalPt = { x: hitOwn.x, y: hitOwn.y, birthT: 99, state: 'planned' };
                        terminate = true;
                      } else if (hd < cfg.dTest * _townTestMul * 0.72) {
                        // Truly crowding a parallel road laterally -> stop cleanly without hairpin
                        tip.alive = false;
                        break;
                      }
                    }
                  } else if (cfg.snapToHigher) {
                    const hitHigher = this._hAllGrid.findNearest(tip.x, tip.y, cfg.stepLen * 1.15, tip.sid);
                    if (hitHigher) {
                      const hRay = this._findForwardSegmentHit(tip, prevPt, cfg.stepLen * 1.85, true);
                      if (hRay) {
                        finalPt = { x: hRay.x, y: hRay.y, birthT: 99, state: 'planned' };
                        terminate = true;
                      } else if (this._isValidForwardSnap(tip, prevPt, hitHigher, cfg.stepLen * 1.55, 0.55)) {
                        finalPt = { x: hitHigher.x, y: hitHigher.y, birthT: 99, state: 'planned' };
                        terminate = true;
                      }
                    }
                  }
                }
              }

              // v3.11 稀疏外缘无缝吸附 (with forward-cone guard)
              if (!this.field.isMedieval && this.field.isInsideMedievalCore && tip.step >= 2) {
                const mxM = (prevPt.x + finalPt.x) * 0.5;
                const myM = (prevPt.y + finalPt.y) * 0.5;
                if (this.field.isInsideMedievalCore(finalPt.x, finalPt.y, 14) || this.field.isInsideMedievalCore(mxM, myM, 12)) {
                  const snapMed = this._hAllGrid.findNearest(finalPt.x, finalPt.y, Math.max(38, cfg.stepLen * 2.0), tip.sid)
                    || this._hAllGrid.findNearest(prevPt.x, prevPt.y, Math.max(40, cfg.stepLen * 2.0), tip.sid);
                  if (snapMed && this._isValidForwardSnap(tip, prevPt, snapMed, cfg.stepLen * 1.85, 0.45)) {
                    finalPt = { x: snapMed.x, y: snapMed.y, birthT: 99, state: 'planned' };
                    terminate = true;
                  } else {
                    tip.alive = false;
                    break;
                  }
                }
              }

              // v9.6 严防任意中世纪/现代路段跨过湖泊或山崖（对线段 25%/50%/75% 三点做硬拦截！）
              if (this.field.terrain && this.field.terrain.isRoadBlocked) {
                let segHitWater = false;
                for (let sf = 0.25; sf <= 0.76; sf += 0.25) {
                  const sxm = prevPt.x + (finalPt.x - prevPt.x) * sf;
                  const sym = prevPt.y + (finalPt.y - prevPt.y) * sf;
                  if (this.field.terrain.isRoadBlocked(sxm, sym, this.field.isMedieval ? 12 : 4)) { segHitWater = true; break; }
                }
                if (segHitWater) { tip.alive = false; break; }
              }
              if (this.field.isInsideModernBuilding) {
                let hitModBldg = this.field.isInsideModernBuilding(finalPt.x, finalPt.y, 1.5);
                if (!hitModBldg) {
                  for (let sf = 0.25; sf <= 0.76; sf += 0.25) {
                    const sxm = prevPt.x + (finalPt.x - prevPt.x) * sf;
                    const sym = prevPt.y + (finalPt.y - prevPt.y) * sf;
                    if (this.field.isInsideModernBuilding(sxm, sym, 1.0)) { hitModBldg = true; break; }
                  }
                }
                if (hitModBldg) { tip.alive = false; break; }
              }
              if (prevPt) {
                const segD = Math.hypot(finalPt.x - prevPt.x, finalPt.y - prevPt.y);
                const maxAllowedD = terminate ? cfg.dTest * 1.65 : cfg.stepLen * 1.85;
                if (segD > maxAllowedD) { tip.alive = false; break; }
                const rpts = tip.road.pts;
                if (rpts.length >= 2) {
                  const pp = tip.sign === 1 ? rpts[rpts.length - 2] : rpts[1];
                  const ax = prevPt.x - pp.x, ay = prevPt.y - pp.y;
                  const bx = finalPt.x - prevPt.x, by = finalPt.y - prevPt.y;
                  const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
                  if (la > 1.0 && lb > 1.0 && (ax * bx + ay * by) / (la * lb) < 0.42) {
                    tip.alive = false;
                    break;
                  }
                }
              }
              finalPt.state = 'built';
              if (tip.sign === 1) tip.road.pts.push(finalPt);
              else tip.road.pts.unshift(finalPt);

              { const _dl = Math.hypot(tip.dir.x, tip.dir.y) || 1; targetGrid.addPoint(finalPt.x, finalPt.y, tip.sid, tip.dir.x / _dl, tip.dir.y / _dl); }
              this._hAllGrid.addPoint(finalPt.x, finalPt.y, tip.sid);

              newlyPlanned.push({ road: tip.road, a: prevPt, b: finalPt, tier, state: 'planned', bldDone: false, hitCross: Boolean(terminate) });

              tip.distSinceSeed += cfg.stepLen;
              tip.distSinceArtSeed += cfg.stepLen;
              tip.distSinceMinorSeed += cfg.stepLen;
              const nx = -tip.dir.y, ny = tip.dir.x;
              const mpD = this.field.morphParams || {};
              const dynScale = (!this.field.isMedieval && tier === 'major')
                ? (density < 0.31 ? (mpD.sparse4xScale || 3.6) : density < 0.47 ? (mpD.sparse3xScale || 2.6) : density < 0.68 ? 1.65 : 1.0)
                : 1.0;
              const rcS = this.field.randConfig || {};
              const doStepJit = rcS.stepJitter !== false;
              const dInfo = (!this.field.isMedieval && this.field.getDistrictStyleAt) ? this.field.getDistrictStyleAt(finalPt.x, finalPt.y) : { style: 'grid', aspect: 1.0 };
              const indProf = (!this.field.isMedieval && this.field.industrialZonesRef && this.field.industrialZonesRef.getIndustrialProfileAt)
                ? this.field.industrialZonesRef.getIndustrialProfileAt(finalPt.x, finalPt.y) : null;
              const superMul = indProf ? indProf.sepMul : ((rcS.districtStyle !== false && dInfo.style === 'superblock') ? 1.62 : 1.0);
              const aspectMul = indProf ? 1.0 : ((rcS.aspectRatio !== false) ? (tip.isMajor ? (dInfo.aspect || 1.0) : (1.0 / Math.max(0.75, dInfo.aspect || 1.0))) : 1.0);
              const jitterSep = indProf ? 1.0 : (doStepJit ? (0.86 + this._pRand() * 0.28) : 1.0);
              let _p1SelfMul = 1.0;
              if (!this.field.isMedieval && tier === 'minor' && this.field.subcentersRef) {
                for (let _pi = 0; _pi < this.field.subcentersRef.length; _pi++) {
                  const _psc = this.field.subcentersRef[_pi];
                  if (_psc && _psc.level === 1 && Math.hypot(finalPt.x - _psc.x, finalPt.y - _psc.y) <= 1850) {
                    _p1SelfMul = 1.65; break;
                  }
                }
              }
              const _townMulSelf = this._getOuterTownSepMul(finalPt.x, finalPt.y, tier);
              const _townMulArt = this._getOuterTownSepMul(finalPt.x, finalPt.y, 'arterial');
              const _townMulMin = this._getOuterTownSepMul(finalPt.x, finalPt.y, 'minor');
              const dynSep = cfg.dSep * _p1SelfMul * _townMulSelf * (indProf ? 1.0 : dynScale) * jitterSep * superMul * aspectMul;
              const seedTrigger = (tier === 'minor' && !this.field.isMedieval && _townMulSelf <= 1.01) ? (dynSep * 0.68) : dynSep;
              if (tip.distSinceSeed >= seedTrigger) {
                tip.distSinceSeed = 0;
                const p0 = tip.road.priority || 0.1;
                const pNoise = () => doStepJit ? (this._pRand() - 0.5) * 0.14 : 0;
                this._hQueues[tier].push({ x: finalPt.x, y: finalPt.y, isMajor: !tip.isMajor, priority: p0 + 0.12 + pNoise() });
                const sSign = (doStepJit && this._pRand() < 0.5) ? -1 : 1;
                const sepA = dynSep * (doStepJit ? (0.94 + this._pRand() * 0.12) : 1.0);
                const sepB = dynSep * (doStepJit ? (0.94 + this._pRand() * 0.12) : 1.0);
                this._hQueues[tier].push({ x: finalPt.x + nx * sepA * sSign, y: finalPt.y + ny * sepA * sSign, isMajor: tip.isMajor, priority: p0 + 0.18 + pNoise() });
                this._hQueues[tier].push({ x: finalPt.x - nx * sepB * sSign, y: finalPt.y - ny * sepB * sSign, isMajor: tip.isMajor, priority: p0 + 0.18 + pNoise() });
              }
              const artSepJit = this._hCfgs.arterial.dSep * superMul * _townMulArt * (doStepJit ? (0.86 + this._pRand() * 0.28) : 1.0);
              if (tier === 'major' && tip.distSinceArtSeed >= artSepJit) {
                tip.distSinceArtSeed = 0;
                this._hQueues.arterial.push({ x: finalPt.x, y: finalPt.y, isMajor: !tip.isMajor, priority: (tip.road.priority || 0) + 0.25 + (doStepJit ? (this._pRand() - 0.5) * 0.14 : 0) });
              }
              const allowMinorHere = indProf ? Boolean(indProf.allowMinor) : true;
              let _p1MinorMul = 1.0;
              if (!this.field.isMedieval && this.field.subcentersRef) {
                for (let _pi = 0; _pi < this.field.subcentersRef.length; _pi++) {
                  const _psc = this.field.subcentersRef[_pi];
                  if (_psc && _psc.level === 1 && Math.hypot(finalPt.x - _psc.x, finalPt.y - _psc.y) <= 1850) {
                    _p1MinorMul = 1.65; break;
                  }
                }
              }
              const minSepJit = (indProf && indProf.forceMinorSep > 0)
                ? indProf.forceMinorSep * _p1MinorMul * _townMulMin
                : (this._hCfgs.minor.dSep * _p1MinorMul * _townMulMin * (doStepJit ? (0.86 + this._pRand() * 0.28) : 1.0));
              if (allowMinorHere && Math.hypot(finalPt.x, finalPt.y) >= 1780 && (tier === 'major' || tier === 'arterial') && tip.distSinceMinorSeed >= minSepJit) {
                tip.distSinceMinorSeed = 0;
                this._hQueues.minor.push({ x: finalPt.x, y: finalPt.y, isMajor: !tip.isMajor, priority: (tip.road.priority || 0) + 0.45 + (doStepJit ? (this._pRand() - 0.5) * 0.14 : 0) });
              }
              if (terminate || tip.step >= tip.maxSteps) { tip.alive = false; break; }
            }
            if (tip.alive) pool.push(tip);
            else this._pruneTipWhisker(tip);
          }
        }
      };

      const bMajor = (workBudget && workBudget.major !== undefined) ? workBudget.major : 210;
      const bArt = (workBudget && workBudget.arterial !== undefined) ? workBudget.arterial : 280;
      const bMinor = (workBudget && workBudget.minor !== undefined) ? workBudget.minor : 920;
      runTierInsideHorizon('major', bMajor);
      runTierInsideHorizon('arterial', bArt);
      runTierInsideHorizon('minor', bMinor);
      return newlyPlanned;
    }

  }

  window.StreamlineRoadGenerator = StreamlineRoadGenerator;
})();
