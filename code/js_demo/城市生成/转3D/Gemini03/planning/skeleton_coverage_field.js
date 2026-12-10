/**
 * @file planning/skeleton_coverage_field.js
 * @description v10.7.0 二级道路辐射场（SkeletonCoverageField）
 * 与张量场（TensorField）+ 疏密场（TargetDensityMap）三场联动：
 *   1) 在 160×160 网格上实时维护一/二级骨架道路（major + arterial）的辐射覆盖度 [0, 1]；
 *   2) 联合疏密场定位「需要开发但二级道路覆盖不足」的盲区缺口，供张量场沿主/次特征方向精准外延补种二级网格；
 *   3) 提供 O(1) 覆盖度查询给蓝图调度器，凡二级辐射覆盖 < 0.50 的盲区严禁三级路越界野蛮生长！
 */
(function () {
  class SkeletonCoverageField {
    constructor(dim = 160, halfSpan = 6600) {
      this.dim = dim;
      this.halfSpan = halfSpan;
      this.cellSize = (halfSpan * 2) / dim;
      this.grid = new Float32Array(dim * dim);
      this.builtGrid = new Float32Array(dim * dim); // 仅统计已建一/二级骨架的覆盖度
      this.lastUpdateMonth = -1;
      this.stats = {
        skelSegsStamped: 0,
        developedCells: 0,
        coveredCells: 0,
        coveragePct: 0,
      };
    }

    clear() {
      this.grid.fill(0);
      this.builtGrid.fill(0);
      this.lastUpdateMonth = -1;
      this.stats = { skelSegsStamped: 0, developedCells: 0, coveredCells: 0, coveragePct: 0 };
    }

    _stampPoint(wx, wy, radM, targetArr) {
      const dim = this.dim, half = this.halfSpan, cs = this.cellSize;
      const gcx = (wx + half) / cs;
      const gcy = (wy + half) / cs;
      const rCells = Math.ceil(radM / cs);
      const gx0 = Math.max(0, Math.floor(gcx - rCells));
      const gx1 = Math.min(dim - 1, Math.ceil(gcx + rCells));
      const gy0 = Math.max(0, Math.floor(gcy - rCells));
      const gy1 = Math.min(dim - 1, Math.ceil(gcy + rCells));
      const invR = 1 / Math.max(1, radM);

      for (let gy = gy0; gy <= gy1; gy++) {
        const cy = -half + (gy + 0.5) * cs;
        const dy = cy - wy;
        const row = gy * dim;
        for (let gx = gx0; gx <= gx1; gx++) {
          const cx = -half + (gx + 0.5) * cs;
          const d = Math.hypot(cx - wx, dy);
          if (d >= radM) continue;
          const v = 1 - (d * invR);
          const smooth = v * v * (3 - 2 * v); // smoothstep falloff
          const idx = row + gx;
          if (smooth > targetArr[idx]) targetArr[idx] = smooth;
        }
      }
    }

    rebuildFromSim(sim) {
      if (!sim) return;
      this.grid.fill(0);
      this.builtGrid.fill(0);
      const isMed = Boolean(sim.isMedieval);
      const radM = isMed ? 155 : 235;
      let stamped = 0;

      // 1. 历史归档已建一/二级骨架、环城大道、升格商道
      for (const list of [sim.medievalRoadsArchive, sim.ringBoulevardRoads, sim.upgradedTradeRoads]) {
        for (const r of (list || [])) {
          if (!r || !r.pts || r.pts.length < 2) continue;
          if (r.tier === 'minor') continue;
          for (let i = 0; i < r.pts.length; i += 2) {
            this._stampPoint(r.pts[i].x, r.pts[i].y, radM, this.grid);
            this._stampPoint(r.pts[i].x, r.pts[i].y, radM, this.builtGrid);
            stamped++;
          }
        }
      }

      // 2. 当前 plannedSegments 中的一/二级骨架（已建 + 已释放蓝图）
      const segs = sim.plannedSegments || [];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || !s.a || !s.b || s.tier === 'minor' || s.state === 'cancelled') continue;
        if (s.state !== 'built' && !(s.state === 'planned' && s._batchReleased)) continue;
        const mx = (s.a.x + s.b.x) * 0.5;
        const my = (s.a.y + s.b.y) * 0.5;
        this._stampPoint(mx, my, radM, this.grid);
        if (s.state === 'built') this._stampPoint(mx, my, radM, this.builtGrid);
        stamped++;
      }

      // 3. 计算建成区内二级辐射场覆盖率（用于 RL8 诊断与缺口监控）
      let devCells = 0, covCells = 0;
      const seenCell = new Set();
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || !s.a || !s.b || s.state !== 'built') continue;
        const mx = (s.a.x + s.b.x) * 0.5;
        const my = (s.a.y + s.b.y) * 0.5;
        const gx = Math.max(0, Math.min(this.dim - 1, Math.floor((mx + this.halfSpan) / this.cellSize)));
        const gy = Math.max(0, Math.min(this.dim - 1, Math.floor((my + this.halfSpan) / this.cellSize)));
        const key = gy * this.dim + gx;
        if (seenCell.has(key)) continue;
        seenCell.add(key);
        devCells++;
        if (this.grid[key] >= 0.50) covCells++;
      }

      this.lastUpdateMonth = sim.totalMonths || 0;
      this.stats = {
        skelSegsStamped: stamped,
        developedCells: devCells,
        coveredCells: covCells,
        coveragePct: devCells > 0 ? Math.round((covCells / devCells) * 1000) / 10 : 100,
      };
    }

    getCoverageAt(wx, wy, builtOnly = false) {
      const gx = Math.floor((wx + this.halfSpan) / this.cellSize);
      const gy = Math.floor((wy + this.halfSpan) / this.cellSize);
      if (gx < 0 || gx >= this.dim || gy < 0 || gy >= this.dim) return 0;
      const arr = builtOnly ? this.builtGrid : this.grid;
      return arr[gy * this.dim + gx] || 0;
    }

    /**
     * 三场联动核心：联合「疏密场」与「二级道路辐射场」找出需要补种二级骨架的干地缺口点，
     * 返回按离主城/活跃中心由近到远排序的补种坐标，供 TensorField 沿主/次方向发射 arterial/major 流线！
     */
    findSkeletonDeficitSeeds(sim, maxSeeds = 10) {
      if (!sim || !sim.field) return [];
      const f = sim.field;
      const mh = (f.hubs && f.hubs[0]) || { x: 0, y: 0 };
      const maxR = sim.isMedieval ? 1350 : Math.max(2200, (sim.horizonR || 0.35) * 6200);
      const cands = [];
      const step = 2; // 采样步长 ~165m，刚好匹配二级干道网格间距

      for (let gy = 4; gy < this.dim - 4; gy += step) {
        const wy = -this.halfSpan + (gy + 0.5) * this.cellSize;
        for (let gx = 4; gx < this.dim - 4; gx += step) {
          const wx = -this.halfSpan + (gx + 0.5) * this.cellSize;
          const dMain = Math.hypot(wx - mh.x, wy - mh.y);
          if (dMain < 240 || dMain > maxR) continue;
          const cov = this.grid[gy * this.dim + gx];
          if (cov >= 0.42) continue; // 已有充足二级骨架覆盖，无需补种

          // 仅在有效干地上补种（严禁落入海湾/湖泊/山体/禁建区）
          if (f.isDryLandSpot && !f.isDryLandSpot(wx, wy, 48)) continue;
          if (f.inPlayerZone && f.inPlayerZone(wx, wy, 24)) continue;

          // 读取疏密场目标密度：疏密场要求有城市密度但二级覆盖不足 => 二级骨架缺口！
          let dens = 0;
          if (sim.targetDensityMap && typeof sim.targetDensityMap.sample === 'function') {
            dens = sim.targetDensityMap.sample(wx, wy);
          } else if (typeof f.sampleDensity === 'function') {
            dens = f.sampleDensity(wx, wy);
          } else {
            dens = Math.max(0, 1 - dMain / maxR);
          }
          if (dens < 0.20) continue;

          // 找离最近已建核心/副中心的距离，保证二级网格由内而外连贯外延
          let nearD = dMain;
          for (const sc of (sim.subcenters || [])) {
            const ds = Math.hypot(wx - sc.x, wy - sc.y);
            if (ds < nearD) nearD = ds;
          }
          const deficit = dens - cov;
          cands.push({ x: wx, y: wy, deficit, nearD });
        }
      }

      // 优先补种「离建成区最近且缺口最大」的网格盲区
      cands.sort((a, b) => (a.nearD * 0.0012 - a.deficit) - (b.nearD * 0.0012 - b.deficit));

      const picked = [];
      for (let i = 0; i < cands.length && picked.length < maxSeeds; i++) {
        const c = cands[i];
        let tooClose = false;
        for (let j = 0; j < picked.length; j++) {
          if (Math.hypot(c.x - picked[j].x, c.y - picked[j].y) < 210) { tooClose = true; break; }
        }
        if (!tooClose) picked.push(c);
      }
      return picked;
    }
  }

  window.SkeletonCoverageField = SkeletonCoverageField;
})();
