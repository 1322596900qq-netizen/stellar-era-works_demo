/**
 * @file world/target_density_map.js
 * @description v9.13 动态「疏密目标图」（TargetDensityMap，160×160 TypedArray）。
 *
 * ============================================================================
 * @AI_RULE (EVENT_SYNC_ONLY):
 *   TargetDensityMap 仅在初始化、时代转型、CENTER_PLANNED、NUKE_STRIKE、ZONE_CHANGED
 *   等明确事件发生时执行 bakeFull() 或局部 updateRegion(cx, cy, r)；
 *   严禁在每帧/每月常规循环中重烘焙。
 *   任何局部重建与 T10 辐射带微扩必须读取 getTier(x, y) 守住全城三圈层疏密比例。
 * ============================================================================
 * @version 9.13.0
 */
(function () {
  // 与 _incRoadCount（59×59，220m 格）对齐的每 88m 格目标密度基准权重
  // v9.14 校准至真实 _incRoadCount 量纲（220m 密集核约 38~52 权重/格，中圈 18~24，郊区 6~9），彻底杜绝新区提前误判满员！
  const TIER_TARGET_WEIGHT = [0.0, 7.5, 21.0, 44.0];

  class TargetDensityMap {
    constructor(dim = 160, halfSpan = 7000) {
      this.dim = dim;
      this.halfSpan = halfSpan;
      this.tierMap = new Uint8Array(dim * dim);
      this.targetDensity = new Float32Array(dim * dim);
      this.version = 0;
      this._baked = false;
    }

    _evalCell(field, sim, wx, wy) {
      const tm = field.terrain;
      if ((field.playerPlan && field.playerPlan.inPlayerZone(wx, wy, 6)) || field.inInterchangeExclusion(wx, wy, 0)) {
        return 0;
      }
      if (tm && tm.isRoadBlocked && tm.isRoadBlocked(wx, wy, 4)) {
        return 0;
      }
      if (!field.isMedieval && field.getSparsityProfile) {
        const prof = field.getSparsityProfile(wx, wy);
        if (prof.level >= 5) return 0;
        if (prof.level >= 3) return 1;
        if (prof.level === 2) return 2;
        return 3;
      }
      const d = field.urbanDensity(wx, wy);
      if (d < 0.16) return 0;
      if (d < 0.34) return 1;
      if (d < 0.54) return 2;
      return 3;
    }

    bakeFull(field, sim) {
      if (!field) return;
      this.halfSpan = field.isMedieval ? 2400 : 7000;
      const dim = this.dim;
      const half = this.halfSpan;
      const step = (half * 2) / (dim - 1);
      for (let gy = 0; gy < dim; gy++) {
        const wy = -half + gy * step;
        const row = gy * dim;
        for (let gx = 0; gx < dim; gx++) {
          const wx = -half + gx * step;
          const tier = this._evalCell(field, sim, wx, wy);
          const idx = row + gx;
          this.tierMap[idx] = tier;
          this.targetDensity[idx] = TIER_TARGET_WEIGHT[tier];
        }
      }
      this._baked = true;
      this.version++;
    }

    updateRegion(field, sim, cx, cy, radius) {
      if (!field) return;
      if (!this._baked) {
        this.bakeFull(field, sim);
        return;
      }
      const dim = this.dim;
      const half = this.halfSpan;
      const step = (half * 2) / (dim - 1);
      const gx0 = Math.max(0, Math.floor((cx - radius + half) / step));
      const gx1 = Math.min(dim - 1, Math.ceil((cx + radius + half) / step));
      const gy0 = Math.max(0, Math.floor((cy - radius + half) / step));
      const gy1 = Math.min(dim - 1, Math.ceil((cy + radius + half) / step));
      for (let gy = gy0; gy <= gy1; gy++) {
        const wy = -half + gy * step;
        const row = gy * dim;
        for (let gx = gx0; gx <= gx1; gx++) {
          const wx = -half + gx * step;
          const tier = this._evalCell(field, sim, wx, wy);
          const idx = row + gx;
          this.tierMap[idx] = tier;
          this.targetDensity[idx] = TIER_TARGET_WEIGHT[tier];
        }
      }
      this.version++;
    }

    getTier(wx, wy) {
      if (!this._baked) return 3;
      const dim = this.dim;
      const half = this.halfSpan;
      const gx = Math.max(0, Math.min(dim - 1, Math.round(((wx + half) / (half * 2)) * (dim - 1))));
      const gy = Math.max(0, Math.min(dim - 1, Math.round(((wy + half) / (half * 2)) * (dim - 1))));
      return this.tierMap[gy * dim + gx];
    }

    /** 计算局部中心辐射区域内的环境承载力 Ki（完全去时间化，仅由可建面积与目标疏密决定） */
    computeRegionCapacity(cx, cy, radius) {
      if (!this._baked) return 600;
      const dim = this.dim;
      const half = this.halfSpan;
      const step = (half * 2) / (dim - 1);
      const gx0 = Math.max(0, Math.floor((cx - radius + half) / step));
      const gx1 = Math.min(dim - 1, Math.ceil((cx + radius + half) / step));
      const gy0 = Math.max(0, Math.floor((cy - radius + half) / step));
      const gy1 = Math.min(dim - 1, Math.ceil((cy + radius + half) / step));
      const r2 = radius * radius;
      let sum = 0;
      for (let gy = gy0; gy <= gy1; gy++) {
        const wy = -half + gy * step;
        const dy = wy - cy;
        const row = gy * dim;
        for (let gx = gx0; gx <= gx1; gx++) {
          const wx = -half + gx * step;
          const dx = wx - cx;
          if (dx * dx + dy * dy > r2) continue;
          sum += this.targetDensity[row + gx];
        }
      }
      // 换算到 59×59 增量密度网格尺度（(88/220)^2 = 0.16）
      return Math.max(40, sum * 0.16);
    }

    /** 局部灾损/拆除事件触发时，只检查局部框内的目标疏密与实际密度差值 */
    getLocalDeficit(cx, cy, radius, incRoadCount, gridDim, gridHalf, gridCell) {
      const dim = this.dim;
      const half = this.halfSpan;
      const step = (half * 2) / (dim - 1);
      const gx0 = Math.max(0, Math.floor((cx - radius + half) / step));
      const gx1 = Math.min(dim - 1, Math.ceil((cx + radius + half) / step));
      const gy0 = Math.max(0, Math.floor((cy - radius + half) / step));
      const gy1 = Math.min(dim - 1, Math.ceil((cy + radius + half) / step));
      let targetSum = 0, actualSum = 0, maxTier = 0, validCells = 0;
      const seenInc = new Set();
      for (let gy = gy0; gy <= gy1; gy++) {
        const wy = -half + gy * step;
        const row = gy * dim;
        for (let gx = gx0; gx <= gx1; gx++) {
          const idx = row + gx;
          const t = this.tierMap[idx];
          if (t === 0) continue;
          validCells++;
          if (t > maxTier) maxTier = t;
          targetSum += this.targetDensity[idx] * 0.16;
          if (incRoadCount) {
            const wx = -half + gx * step;
            const ix = Math.max(0, Math.min(gridDim - 1, Math.floor((wx + gridHalf) / gridCell)));
            const iy = Math.max(0, Math.min(gridDim - 1, Math.floor((wy + gridHalf) / gridCell)));
            const iIdx = iy * gridDim + ix;
            if (!seenInc.has(iIdx)) {
              seenInc.add(iIdx);
              actualSum += incRoadCount[iIdx];
            }
          }
        }
      }
      const deficitRatio = targetSum > 1 ? Math.max(0, 1 - actualSum / targetSum) : 0;
      return { validCells, maxTier, targetSum, actualSum, deficitRatio };
    }
  }

  window.TargetDensityMap = TargetDensityMap;
})();
