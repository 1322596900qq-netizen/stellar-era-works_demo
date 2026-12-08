/**
 * @file planning/urban_warfare_lab.js
 * @description 「War of Dots」小圆点涂色兵推 + Marching Squares & Chaikin 圆润战线/边界 + 海港两栖登陆/平原合围 + 解包围 + 0.55m 双级 LOD 引擎（v9.33.0）。
 * 核心特性：
 * 1) 战略级圆润边界与战线（零方格锯齿、零臃肿大圆泡）：
 *    - 160×160 走过即涂色网格（每格 70m，单班刷子 95m）→ 1 轮轻柔 3×3 标量平滑 → 亚像素 Marching Squares 等值线
 *      → 折线串链（Polyline Chaining）→ 2 轮 Chaikin 切角细分（C¹ 连续平滑曲线），同时产出圆润领地闭合多边形与圆润攻防战线；
 * 2) 地图自适应攻防模式：
 *    - 海港城市（bayField.active）：自动启用「海港两栖登陆作战（amphibious_landing）」，攻方从海面/海峡沿港口与岸线抢滩登陆，画出海上→港口的登陆箭头并向城内推进；
 *    - 平原/多中心城市：自动启用「外围多向合围进攻（perimeter_encirclement）」，攻方从外围 3–4 个方向同时压缩合围城市；
 * 3) 自然包围 + 解包围反击（counterAttackDef）：
 *    - 涂色合龙切断补给即自动触发 BFS 包围孤岛判定；点击「🛡 反攻/解围」时优先沿主城→被围孤岛最短走廊打通解围通道，恢复补给与施工！
 * 4) 纯班制（8–10人/班，~200 班）+ 真实物理尺度双级 LOD（宏观班小圆点 ↔ 街道微距 0.55m 单兵圆点）+ 据点红绿/黄双条 + 战乱摧毁 + 战后不清空。
 * @version 9.33.0
 */
(function () {
  class UrbanWarfareManager {
    constructor(field) {
      this.field = field;
      this.active = false;
      this.showOverlay = true;
      this.showTerritoryView = false; // 平时默认隐藏；玩家点「🗺 势力范围」可随时查看，开战自动显示
      this.warResult = 'ongoing';
      this.campaignMode = 'perimeter_encirclement'; // 'amphibious_landing' | 'perimeter_encirclement'
      this.strongpoints = [];
      this.squads = [];
      this.units = this.squads;
      this.defPolys = [];        // Chaikin 平滑后的守军圆润领地轮廓折线/多边形
      this.atkPolys = [];        // Chaikin 平滑后的攻军圆润领地轮廓折线/多边形
      this.encPolys = [];        // Chaikin 平滑后的被包围孤岛轮廓
      this.frontlinePolys = [];  // Chaikin 平滑后的圆润攻防战线曲线
      this.frontlineSegs = [];   // 兼容统计
      this.landingArrows = [];   // 海港两栖登陆箭头（海上 → 滩头/港口）
      this.gridDim = 160;
      this.gridHalf = 5600;
      this.cellM = (this.gridHalf * 2) / this.gridDim; // 70m
      this.landMask = null;
      this.bridgeMask = null;    // Uint8Array(160*160): 1 = 跨海大桥/高速/主干桥面（允许涉水通行）
      this.navDim = 80;          // 80×80 A* 导航网格（每格 140m）
      this.navCellM = (this.gridHalf * 2) / this.navDim;
      this.navPassable = null;   // Uint8Array(80*80): 1 = 陆地或已建成桥梁
      this.navBaseCost = null;   // Float32Array(80*80): 道路/桥面 0.30, 陆地 1.0
      this.navCrowd = null;      // Float32Array(80*80): 拥挤度分流惩罚，防止所有班挤在同一条桥/路
      this.roadSupplyMask = null;// Uint8Array(80*80): 1 = 完好公路/高速/桥面补给通道
      this.railSupplyMask = null;// Uint8Array(80*80): 1 = 完好铁路高速补给大动脉
      this.navSupplyLevel = null;// Uint8Array(80*80): 0=补给中断, 1=公路补给, 2=铁路高速补给
      this.astarStats = { pathsComputed: 0, bridgeCrossings: 0 };
      this.ownerGrid = null;     // Int8Array: 0=无主/水, +1=守军(蓝), -1=攻军(红)
      this.encircledGrid = null; // Uint8Array: 1=被合龙切断补给的守军孤岛
      this.tickCount = 0;
      this.soldierDiameterM = 0.55;
      this.stats = {
        campaignMode: 'perimeter_encirclement',
        defSectors: 0, atkSectors: 0, encircledDef: 0, encircledCells: 0,
        defCells: 0, atkCells: 0, frozenPlannedSegs: 0,
        ruinedStrongpoints: 0, destroyedWarSegs: 0,
        defSquads: 0, atkSquads: 0, defMen: 0, atkMen: 0,
        garrisonSquads: 0, frontlineSquads: 0, logisticsSquads: 0,
        activeClashes: 0, activeTactic: '小圆点涂色推进',
      };
      this._nextId = 980000;
    }

    clear() {
      this.active = false;
      this.warResult = 'ongoing';
      this.strongpoints = [];
      this.squads = [];
      this.units = this.squads;
      this.defPolys = [];
      this.atkPolys = [];
      this.encPolys = [];
      this.frontlinePolys = [];
      this.frontlineSegs = [];
      this.landingArrows = [];
      this.landMask = null;
      this.bridgeMask = null;
      this.navPassable = null;
      this.navBaseCost = null;
      this.navCrowd = null;
      this.astarStats = { pathsComputed: 0, bridgeCrossings: 0 };
      this.ownerGrid = null;
      this.encircledGrid = null;
      this.tickCount = 0;
      this.stats = {
        campaignMode: 'perimeter_encirclement',
        defSectors: 0, atkSectors: 0, encircledDef: 0, encircledCells: 0,
        defCells: 0, atkCells: 0, frozenPlannedSegs: 0,
        ruinedStrongpoints: 0, destroyedWarSegs: 0,
        defSquads: 0, atkSquads: 0, defMen: 0, atkMen: 0,
        garrisonSquads: 0, frontlineSquads: 0, logisticsSquads: 0,
        activeClashes: 0, activeTactic: '小圆点涂色推进',
      };
    }

    _worldToCell(x, y) {
      const gx = Math.floor((x + this.gridHalf) / this.cellM);
      const gy = Math.floor((y + this.gridHalf) / this.cellM);
      if (gx < 0 || gx >= this.gridDim || gy < 0 || gy >= this.gridDim) return -1;
      return gy * this.gridDim + gx;
    }

    _cellToWorld(gx, gy) {
      return {
        x: -this.gridHalf + (gx + 0.5) * this.cellM,
        y: -this.gridHalf + (gy + 0.5) * this.cellM,
      };
    }

    _isWater(x, y) {
      const bf = this.field && this.field.terrain && this.field.terrain.bayField;
      if (!bf || !bf.active || !bf._toIdx) return false;
      const bi = bf._toIdx(x, y);
      return bi >= 0 && bf.waterMask && bf.waterMask[bi] >= 1;
    }

    /** 跨海大桥/高速桥面通行判定：陆地或已建成桥面均可通行，彻底解决隔海卡死！ */
    _isOnBridge(x, y) {
      if (!this.bridgeMask) return false;
      const ci = this._worldToCell(x, y);
      return ci >= 0 && this.bridgeMask[ci] === 1;
    }

    _canTraverse(x, y) {
      return !this._isWater(x, y) || this._isOnBridge(x, y);
    }

    _worldToNav(x, y) {
      const gx = Math.floor((x + this.gridHalf) / this.navCellM);
      const gy = Math.floor((y + this.gridHalf) / this.navCellM);
      if (gx < 0 || gx >= this.navDim || gy < 0 || gy >= this.navDim) return -1;
      return gy * this.navDim + gx;
    }

    _navToWorld(gx, gy) {
      return {
        x: -this.gridHalf + (gx + 0.5) * this.navCellM,
        y: -this.gridHalf + (gy + 0.5) * this.navCellM,
      };
    }

    /**
     * 构建 80×80 A* 导航网格与 160×160 桥面掩码：
     * - 陆地可通行（代价 1.0），纯海水不可通行；
     * - 所有已建成的道路与高速公路/跨海大桥强制打通可通行（代价 0.30），让每个班的 A* 自动走桥过海！
     */
    _buildNavGrid(sim) {
      const nd = this.navDim, nn = nd * nd;
      const gd = this.gridDim, gn = gd * gd;
      this.navPassable = new Uint8Array(nn);
      this.navBaseCost = new Float32Array(nn);
      this.navCrowd = new Float32Array(nn);
      this.roadSupplyMask = new Uint8Array(nn);
      this.railSupplyMask = new Uint8Array(nn);
      this.navSupplyLevel = new Uint8Array(nn);
      this.bridgeMask = new Uint8Array(gn);
      this.navBaseCost.fill(1.0);

      for (let gy = 0; gy < nd; gy++) {
        for (let gx = 0; gx < nd; gx++) {
          const wp = this._navToWorld(gx, gy);
          if (!this._isWater(wp.x, wp.y)) this.navPassable[gy * nd + gx] = 1;
        }
      }

      const markRoadSegment = (ax, ay, bx, by, costVal) => {
        const d = Math.hypot(bx - ax, by - ay);
        const steps = Math.max(2, Math.ceil(d / 45));
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
          // 160×160 桥面掩码（含 1 格容差，保证部队沿桥面不落水）
          const g0 = Math.floor((x + this.gridHalf) / this.cellM);
          const g1 = Math.floor((y + this.gridHalf) / this.cellM);
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = g0 + dx, ny = g1 + dy;
              if (nx >= 0 && nx < gd && ny >= 0 && ny < gd) {
                this.bridgeMask[ny * gd + nx] = 1;
              }
            }
          }
          // 80×80 A* 导航格强制打通可通行 + 低代价优先走公路/跨海桥
          const ni = this._worldToNav(x, y);
          if (ni >= 0) {
            this.navPassable[ni] = 1;
            this.roadSupplyMask[ni] = 1;
            if (costVal < this.navBaseCost[ni]) this.navBaseCost[ni] = costVal;
          }
        }
      };

      // 1) 已建成普通街路（主干/次干/支路）
      const segs = (sim && sim.plannedSegments) ? sim.plannedSegments : [];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || s.state !== 'built' || !s.a || !s.b) continue;
        markRoadSegment(s.a.x, s.a.y, s.b.x, s.b.y, s.tier === 'major' ? 0.35 : 0.48);
      }

      // 2) 已建成高速公路与跨海大桥（timedHighways + field.highwayNet）
      const hwList = [];
      if (sim && sim.timedHighways) hwList.push(...sim.timedHighways);
      if (this.field && this.field.highwayNet && this.field.highwayNet.highways) {
        hwList.push(...this.field.highwayNet.highways);
      }
      for (const hw of hwList) {
        const pts = hw && (hw.pts || hw.points);
        if (!pts || pts.length < 2) continue;
        for (let i = 0; i < pts.length - 1; i++) {
          markRoadSegment(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, 0.28);
        }
      }

      // 3) 已建成铁路线 -> 烘焙入高速铁路补给大动脉 (railSupplyMask = 1)
      const railLines = (sim && sim.railNet && sim.railNet.lines) ? sim.railNet.lines : [];
      for (const rl of railLines) {
        if (!rl || rl.destroyed || (rl.buildProgress !== undefined && rl.buildProgress < 0.95)) continue;
        const pts = rl.pts || [];
        for (let i = 0; i < pts.length - 1; i++) {
          const ax = pts[i].x, ay = pts[i].y, bx = pts[i + 1].x, by = pts[i + 1].y;
          const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 55));
          for (let k = 0; k <= steps; k++) {
            const t = k / steps;
            const ni = this._worldToNav(ax + (bx - ax) * t, ay + (by - ay) * t);
            if (ni >= 0) {
              this.railSupplyMask[ni] = 1;
              this.roadSupplyMask[ni] = 1;
            }
          }
        }
      }

      // 4) 永久核弹坑封锁：核弹坑内部彻底切断道路/铁路补给与通行！
      const craters = (this.field && this.field.terrain && this.field.terrain.craters) ? this.field.terrain.craters : [];
      for (const cr of craters) {
        const rad = (cr.craterR || 200) + 30;
        const r2 = rad * rad;
        for (let gy = 0; gy < nd; gy++) {
          for (let gx = 0; gx < nd; gx++) {
            const wp = this._navToWorld(gx, gy);
            if ((wp.x - cr.x) ** 2 + (wp.y - cr.y) ** 2 <= r2) {
              const ni = gy * nd + gx;
              this.navPassable[ni] = 0;
              this.roadSupplyMask[ni] = 0;
              this.railSupplyMask[ni] = 0;
            }
          }
        }
      }
    }

    /**
     * 道路/铁路真实连通性补给计算（v9.38）：
     * - Level 2 (铁路高速补给)：沿完好且未敌占的 railSupplyMask 从主城/铁路枢纽连通；
     * - Level 1 (公路标准补给)：沿完好且未敌占的 roadSupplyMask 从任意己方补给枢纽连通；
     * - Level 0 (补给中断)：道路/铁路被核弹炸断或被敌占切断，部队消耗极快！
     */
    _updateRoadRailSupply() {
      if (!this.roadSupplyMask || !this.navSupplyLevel) return;
      const nd = this.navDim, nn = nd * nd;
      const sl = this.navSupplyLevel;
      sl.fill(0);

      const isEnemyNavCell = (ni) => {
        const gx = ni % nd, gy = (ni - gx) / nd;
        const wp = this._navToWorld(gx, gy);
        const ci = this._worldToCell(wp.x, wp.y);
        return ci >= 0 && this.ownerGrid && this.ownerGrid[ci] === -1;
      };

      // Pass 1: 铁路高速补给 BFS (Level 2)
      const rq = [];
      for (const sp of this.strongpoints) {
        if (sp.owner !== 'def' || sp.nuked) continue;
        if (sp.kind === 'hq' || sp.kind === 'rail_hub' || sp.kind === 'port_hub') {
          const ni = this._worldToNav(sp.x, sp.y);
          if (ni >= 0 && this.railSupplyMask[ni] && !isEnemyNavCell(ni)) {
            sl[ni] = 2; rq.push(ni);
          }
        }
      }
      for (let qi = 0; qi < rq.length; qi++) {
        const cur = rq[qi], cx = cur % nd, cy = (cur - cx) / nd;
        const nbs = [cur - 1, cur + 1, cur - nd, cur + nd];
        for (const nb of nbs) {
          if (nb < 0 || nb >= nn || sl[nb] >= 2) continue;
          const nx = nb % nd, ny = (nb - nx) / nd;
          if (Math.abs(nx - cx) + Math.abs(ny - cy) !== 1) continue;
          if (this.railSupplyMask[nb] && !isEnemyNavCell(nb)) {
            sl[nb] = 2; rq.push(nb);
          }
        }
      }

      // Pass 2: 公路/街道标准补给 BFS (Level 1)
      const q = [];
      for (const sp of this.strongpoints) {
        if (sp.owner !== 'def' || !sp.isSupplyHub || sp.nuked) continue;
        const ni = this._worldToNav(sp.x, sp.y);
        if (ni >= 0 && !isEnemyNavCell(ni)) {
          if (sl[ni] < 1) sl[ni] = 1;
          q.push(ni);
        }
      }
      for (let qi = 0; qi < q.length; qi++) {
        const cur = q[qi], cx = cur % nd, cy = (cur - cx) / nd;
        const nbs = [cur - 1, cur + 1, cur - nd, cur + nd];
        for (const nb of nbs) {
          if (nb < 0 || nb >= nn || sl[nb] >= 1) continue;
          const nx = nb % nd, ny = (nb - nx) / nd;
          if (Math.abs(nx - cx) + Math.abs(ny - cy) !== 1) continue;
          if (this.roadSupplyMask[nb] && !isEnemyNavCell(nb)) {
            sl[nb] = 1; q.push(nb);
          }
        }
      }

      // 同步每个守军据点的真实路网补给状态（rail / road / none）
      for (const sp of this.strongpoints) {
        if (sp.owner === 'atk') { sp.supplyType = 'road'; sp.supplied = true; continue; }
        if (sp.nuked) { sp.supplyType = 'none'; sp.supplied = false; continue; }
        const ni = this._worldToNav(sp.x, sp.y);
        let bestLv = (ni >= 0) ? sl[ni] : 0;
        // 查 3×3 邻格（容忍据点中心略偏离铁轨/干道半格）
        if (ni >= 0) {
          const gx = ni % nd, gy = (ni - gx) / nd;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = gx + dx, ny = gy + dy;
              if (nx >= 0 && nx < nd && ny >= 0 && ny < nd) {
                const lv = sl[ny * nd + nx];
                if (lv > bestLv) bestLv = lv;
              }
            }
          }
        }
        sp.supplyType = bestLv >= 2 ? 'rail' : (bestLv >= 1 ? 'road' : 'none');
        sp.supplied = bestLv >= 1;
      }
    }

    /**
     * 战术核打击直接命中战场（v9.38）：
     * - 冲击波半径内 1–10 级任何现代碉堡全部瞬间夷平（bunkerLevel -> 0, fortBonus -> 1.0, nuked = true）；
     * - 弹坑内单位蒸发，冲击波内单位重创；
     * - 立刻重建导航与公路/铁路补给网，被核弹炸断道路的下游据点瞬间补给中断！
     */
    onTacticalNuke(sim, cx, cy, craterR = 210, blastR = 510) {
      let obliteratedBunkers = 0, vaporizedSquads = 0, damagedSquads = 0;
      for (const sp of this.strongpoints) {
        const d = Math.hypot(sp.x - cx, sp.y - cy);
        if (d <= blastR) {
          sp.bunkerLevel = 0;
          sp.durability = 0;
          sp.ruined = true;
          sp.nuked = true;
          sp.fortBonus = 1.0;
          obliteratedBunkers++;
        }
      }
      for (const u of this.squads) {
        if (u.hp <= 0) continue;
        const d = Math.hypot(u.x - cx, u.y - cy);
        if (d <= craterR) { u.hp = 0; vaporizedSquads++; }
        else if (d <= blastR) { u.hp = Math.max(0, u.hp - 75); damagedSquads++; }
      }
      this.squads = this.squads.filter((u) => u.hp > 0);
      this.units = this.squads;
      this._buildNavGrid(sim);
      this._rebuildSmoothBoundariesAndEncirclements();
      this._syncStats(sim);
      return { obliteratedBunkers, vaporizedSquads, damagedSquads };
    }

    /**
     * 每班独立 8-向二叉堆 A* 寻路（带拥挤度分流惩罚，单次 ~0.15ms）：
     * 只沿启发方向搜索，绝不做全图广度探索；算完自动给沿途格子叠加拥挤权重，让后续班分流走不同大桥/旁路！
     */
    _findPathAStar(sx, sy, tx, ty) {
      if (!this.navPassable) return null;
      const dim = this.navDim, n = dim * dim;
      const startIdx = this._worldToNav(sx, sy);
      const goalIdx = this._worldToNav(tx, ty);
      if (startIdx < 0 || goalIdx < 0 || startIdx === goalIdx) return null;

      const gxT = goalIdx % dim, gyT = (goalIdx - gxT) / dim;
      const gScore = new Float32Array(n);
      gScore.fill(1e9);
      const cameFrom = new Int32Array(n);
      cameFrom.fill(-1);
      const closed = new Uint8Array(n);

      // 轻量二叉最小堆 [idx, fScore]
      const heapI = [startIdx];
      const heapF = [0];
      const push = (idx, f) => {
        let p = heapI.length;
        heapI.push(idx); heapF.push(f);
        while (p > 0) {
          const par = (p - 1) >> 1;
          if (heapF[par] <= f) break;
          heapI[p] = heapI[par]; heapF[p] = heapF[par];
          p = par;
        }
        heapI[p] = idx; heapF[p] = f;
      };
      const pop = () => {
        const top = heapI[0];
        const li = heapI.pop(), lf = heapF.pop();
        if (heapI.length > 0) {
          let p = 0, len = heapI.length;
          while (true) {
            let l = (p << 1) + 1, r = l + 1, sm = p;
            if (l < len && heapF[l] < lf) sm = l;
            if (r < len && heapF[r] < (sm === p ? lf : heapF[l])) sm = r;
            if (sm === p) break;
            heapI[p] = heapI[sm]; heapF[p] = heapF[sm];
            p = sm;
          }
          heapI[p] = li; heapF[p] = lf;
        }
        return top;
      };

      gScore[startIdx] = 0;
      const dirs = [[-1,0,1],[1,0,1],[0,-1,1],[0,1,1],[-1,-1,1.414],[1,-1,1.414],[-1,1,1.414],[1,1,1.414]];
      let expansions = 0, found = false;
      while (heapI.length > 0 && expansions++ < 2200) {
        const cur = pop();
        if (cur === goalIdx) { found = true; break; }
        if (closed[cur]) continue;
        closed[cur] = 1;
        const cx = cur % dim, cy = (cur - cx) / dim;
        const curG = gScore[cur];

        for (let k = 0; k < 8; k++) {
          const nx = cx + dirs[k][0], ny = cy + dirs[k][1];
          if (nx < 0 || nx >= dim || ny < 0 || ny >= dim) continue;
          const ni = ny * dim + nx;
          if (closed[ni] || (!this.navPassable[ni] && ni !== goalIdx)) continue;
          const stepCost = dirs[k][2] * (this.navBaseCost[ni] + this.navCrowd[ni]);
          const tentG = curG + stepCost;
          if (tentG < gScore[ni]) {
            cameFrom[ni] = cur;
            gScore[ni] = tentG;
            const dx = Math.abs(nx - gxT), dy = Math.abs(ny - gyT);
            const h = (Math.max(dx, dy) + 0.414 * Math.min(dx, dy)) * 0.28;
            push(ni, tentG + h);
          }
        }
      }
      if (!found) return null;

      const raw = [];
      let c = goalIdx, guard = 0;
      while (c >= 0 && c !== startIdx && guard++ < 500) {
        const cx = c % dim, cy = (c - cx) / dim;
        raw.push(this._navToWorld(cx, cy));
        // 叠加拥挤分流权重，让下一个班自动分流走另一条桥或旁路
        this.navCrowd[c] = Math.min(2.4, this.navCrowd[c] + 0.36);
        c = cameFrom[c];
      }
      raw.reverse();
      // 轻度抽稀（保留关键拐点与跨海桥点）
      this.astarStats.pathsComputed++;
      return raw;
    }

    isPointFrozenByOccupation(x, y) {
      if (!this.active || !this.ownerGrid) return false;
      const idx = this._worldToCell(x, y);
      if (idx < 0) return false;
      return this.ownerGrid[idx] === -1;
    }

    _paintDisk(wx, wy, radM, val) {
      if (!this.ownerGrid || !this.landMask) return;
      const dim = this.gridDim;
      const cr = Math.ceil(radM / this.cellM);
      const gx0 = Math.floor((wx + this.gridHalf) / this.cellM);
      const gy0 = Math.floor((wy + this.gridHalf) / this.cellM);
      const r2 = radM * radM;
      for (let dy = -cr; dy <= cr; dy++) {
        const gy = gy0 + dy;
        if (gy < 0 || gy >= dim) continue;
        for (let dx = -cr; dx <= cr; dx++) {
          const gx = gx0 + dx;
          if (gx < 0 || gx >= dim) continue;
          const idx = gy * dim + gx;
          if (!this.landMask[idx]) continue;
          const wp = this._cellToWorld(gx, gy);
          if ((wp.x - wx) ** 2 + (wp.y - wy) ** 2 <= r2) {
            if (val === -1 && this.ownerGrid[idx] === 1 && this._defProtectedMask && this._defProtectedMask[idx]) {
              continue;
            }
            this.ownerGrid[idx] = val;
          }
        }
      }
    }

    /**
     * 核心几何引擎：Marching Squares 亚像素提取 + 折线串链 + 2 轮 Chaikin 切角细分。
     * 将任意离散标量场转化为 100% 圆润流畅、绝无正方格锯齿也绝不臃肿吹泡的战略级曲线/多边形！
     */
    _extractSmoothContours(scalarField, threshold, chaikinIters = 2, maskFilter = null) {
      const dim = this.gridDim;
      const half = this.gridHalf, cell = this.cellM;
      const segs = [];
      const interp = (v1, v2) => {
        const d = v1 - v2;
        if (Math.abs(d) < 1e-6) return 0.5;
        return Math.max(0.05, Math.min(0.95, (v1 - threshold) / d));
      };

      for (let gy = 0; gy < dim - 1; gy++) {
        for (let gx = 0; gx < dim - 1; gx++) {
          const i00 = gy * dim + gx, i10 = i00 + 1, i01 = i00 + dim, i11 = i01 + 1;
          if (maskFilter && !maskFilter(i00, i10, i01, i11)) continue;
          const v00 = scalarField[i00], v10 = scalarField[i10], v11 = scalarField[i11], v01 = scalarField[i01];
          const m = (v00 >= threshold ? 1 : 0) | (v10 >= threshold ? 2 : 0) | (v11 >= threshold ? 4 : 0) | (v01 >= threshold ? 8 : 0);
          if (m === 0 || m === 15) continue;
          const x0 = -half + (gx + 0.5) * cell, y0 = -half + (gy + 0.5) * cell;
          const pts = [];
          if ((v00 >= threshold) !== (v10 >= threshold)) pts.push([x0 + interp(v00, v10) * cell, y0]);
          if ((v10 >= threshold) !== (v11 >= threshold)) pts.push([x0 + cell, y0 + interp(v10, v11) * cell]);
          if ((v01 >= threshold) !== (v11 >= threshold)) pts.push([x0 + interp(v01, v11) * cell, y0 + cell]);
          if ((v00 >= threshold) !== (v01 >= threshold)) pts.push([x0, y0 + interp(v00, v01) * cell]);
          if (pts.length >= 2) {
            segs.push([pts[0], pts[1]]);
            if (pts.length === 4) segs.push([pts[2], pts[3]]);
          }
        }
      }
      if (!segs.length) return [];

      // 1. 折线串链（按 1m 量化端点拼接成连续折线或闭合环）
      const qKey = (pt) => `${Math.round(pt[0])},${Math.round(pt[1])}`;
      const adj = new Map();
      const addAdj = (k, sIdx) => {
        let a = adj.get(k);
        if (!a) { a = []; adj.set(k, a); }
        a.push(sIdx);
      };
      for (let i = 0; i < segs.length; i++) {
        addAdj(qKey(segs[i][0]), i);
        addAdj(qKey(segs[i][1]), i);
      }
      const used = new Uint8Array(segs.length);
      const chains = [];
      for (let i = 0; i < segs.length; i++) {
        if (used[i]) continue;
        used[i] = 1;
        const pts = [segs[i][0], segs[i][1]];
        // 正向延伸
        let extended = true;
        let wGuard = 0;
        while (extended && wGuard++ < segs.length) {
          extended = false;
          const list = adj.get(qKey(pts[pts.length - 1])) || [];
          for (const si of list) {
            if (used[si]) continue;
            used[si] = 1;
            const s = segs[si];
            const last = pts[pts.length - 1];
            const d0 = Math.hypot(s[0][0] - last[0], s[0][1] - last[1]);
            pts.push(d0 < 2.5 ? s[1] : s[0]);
            extended = true;
            break;
          }
        }
        // 反向延伸
        extended = true;
        wGuard = 0;
        while (extended && wGuard++ < segs.length) {
          extended = false;
          const list = adj.get(qKey(pts[0])) || [];
          for (const si of list) {
            if (used[si]) continue;
            used[si] = 1;
            const s = segs[si];
            const first = pts[0];
            const d0 = Math.hypot(s[0][0] - first[0], s[0][1] - first[1]);
            pts.unshift(d0 < 2.5 ? s[1] : s[0]);
            extended = true;
            break;
          }
        }
        const closed = pts.length >= 4 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 4.0;
        if (closed) pts.pop();

        // 2. 2 轮 Chaikin 切角细分（保留精确轮廓位置的同时彻底圆润化所有拐角！）
        let cur = pts;
        for (let it = 0; it < chaikinIters; it++) {
          if (cur.length < 3) break;
          const next = [];
          const len = cur.length;
          if (closed) {
            for (let j = 0; j < len; j++) {
              const p0 = cur[j], p1 = cur[(j + 1) % len];
              next.push([p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25]);
              next.push([p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75]);
            }
          } else {
            next.push(cur[0]);
            for (let j = 0; j < len - 1; j++) {
              const p0 = cur[j], p1 = cur[j + 1];
              next.push([p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25]);
              next.push([p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75]);
            }
            next.push(cur[len - 1]);
          }
          cur = next;
        }
        chains.push({ pts: cur, closed });
      }
      return chains;
    }

    /** 1 轮轻柔 3×3 高斯卷积（只平滑 1 格 = 70m 边缘，绝不吹大圆泡） */
    _blurOnce(src) {
      const dim = this.gridDim, n = dim * dim;
      const dst = new Float32Array(n);
      for (let gy = 1; gy < dim - 1; gy++) {
        for (let gx = 1; gx < dim - 1; gx++) {
          const i = gy * dim + gx;
          dst[i] = (src[i] * 4 + (src[i - 1] + src[i + 1] + src[i - dim] + src[i + dim]) * 2
            + src[i - dim - 1] + src[i - dim + 1] + src[i + dim - 1] + src[i + dim + 1]) / 16;
        }
      }
      return dst;
    }

    _initTerritoryGrids(sim) {
      const dim = this.gridDim, n = dim * dim;
      this.landMask = new Uint8Array(n);
      this.ownerGrid = new Int8Array(n);
      this.encircledGrid = new Uint8Array(n);
      for (let gy = 0; gy < dim; gy++) {
        for (let gx = 0; gx < dim; gx++) {
          const wp = this._cellToWorld(gx, gy);
          if (!this._isWater(wp.x, wp.y)) this.landMask[gy * dim + gx] = 1;
        }
      }
      const segs = (sim && sim.plannedSegments) ? sim.plannedSegments : [];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || s.state !== 'built' || !s.a || !s.b) continue;
        const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
        this._paintDisk(mx, my, s.tier === 'major' ? 230 : 180, 1);
      }

      // v9.39.1 高速公路两侧走廊（220m）与铁路两侧走廊（200m）均纳入城市势力范围！
      const paintPolyline = (pts, radM) => {
        if (!pts || pts.length < 2) return;
        for (let i = 0; i < pts.length - 1; i++) {
          const ax = pts[i].x, ay = pts[i].y, bx = pts[i + 1].x, by = pts[i + 1].y;
          const d = Math.hypot(bx - ax, by - ay);
          const steps = Math.max(1, Math.ceil(d / 85));
          for (let k = 0; k <= steps; k++) {
            const t = k / steps;
            this._paintDisk(ax + (bx - ax) * t, ay + (by - ay) * t, radM, 1);
          }
        }
      };
      const hwList = [];
      if (sim && sim.timedHighways) hwList.push(...sim.timedHighways);
      if (this.field && this.field.highwayNet && this.field.highwayNet.highways) {
        hwList.push(...this.field.highwayNet.highways);
      }
      for (const hw of hwList) paintPolyline(hw && (hw.pts || hw.points), 220);

      const railLines = (sim && sim.railNet && sim.railNet.lines) ? sim.railNet.lines : [];
      for (const rl of railLines) {
        if (!rl || rl.destroyed || (rl.buildProgress !== undefined && rl.buildProgress < 0.9)) continue;
        paintPolyline(rl.pts, 200);
      }

      for (const sp of this.strongpoints) {
        this._paintDisk(sp.x, sp.y, sp.kind === 'hq' ? 320 : 250, 1);
      }

      // v9.39.1 围合空间自动填充（Exterior Flood Fill）：
      // 凡是被城市、街道、高速走廊、铁路走廊与海岸线共同「围在中间」的陆地腹地（如三城高速合围三角形内部），自动纳入己方势力范围！
      const outside = new Uint8Array(n);
      const q = [];
      const trySeed = (idx) => {
        if (!outside[idx] && this.landMask[idx] === 1 && this.ownerGrid[idx] === 0) {
          outside[idx] = 1;
          q.push(idx);
        }
      };
      for (let gx = 0; gx < dim; gx++) { trySeed(gx); trySeed((dim - 1) * dim + gx); }
      for (let gy = 0; gy < dim; gy++) { trySeed(gy * dim); trySeed(gy * dim + (dim - 1)); }
      for (let qi = 0; qi < q.length; qi++) {
        const cur = q[qi], cx = cur % dim, cy = (cur - cx) / dim;
        if (cx > 0) trySeed(cur - 1);
        if (cx < dim - 1) trySeed(cur + 1);
        if (cy > 0) trySeed(cur - dim);
        if (cy < dim - 1) trySeed(cur + dim);
      }
      let enclosedFilled = 0;
      for (let i = 0; i < n; i++) {
        if (this.landMask[i] === 1 && this.ownerGrid[i] === 0 && !outside[i]) {
          this.ownerGrid[i] = 1;
          enclosedFilled++;
        }
      }
      this._enclosedInteriorCells = enclosedFilled;
      this._buildNavGrid(sim);
    }

    /**
     * v9.37.0 三级城市据点 + 1–10 级碉堡体系（参照美军 ATP 3-06 0.25km² 连级街区标准 + BWTA 咽喉点）：
     * - 一级（三大城市核心）：Lv.8–10（主城 Lv.10、一级新区 Lv.8–9）
     * - 二级（全部火车站/全部港口/工业资源镇/跨海桥头堡/高速立交）：Lv.5–7（均为补给枢纽）
     * - 三级（按 ~280m 泊松间距聚类细分城区并吸附至主干十字路口）：Lv.1–4（约 20–30 个）
     * 碉堡公式：fortBonus = 1.0 + 0.12 * level，maxDurability = 30 + 14 * level。
     */
    _extractStrongpoints(sim) {
      const list = [];
      const addSp = (key, label, kind, tier, x, y, bunkerLevel, isSupplyHub, ruinRadius, minSep = 280) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
        if (this._isWater(x, y)) return false;
        if (list.some((o) => Math.hypot(o.x - x, o.y - y) < minSep)) return false;
        const lv = Math.max(1, Math.min(10, Math.round(bunkerLevel)));
        const fortBonus = Number((1.0 + 0.12 * lv).toFixed(2));
        const maxDurability = 30 + 14 * lv;
        list.push({
          id: this._nextId++,
          idx: list.length,
          key, label, kind, tier, x, y,
          bunkerLevel: lv,
          baseBunkerLevel: lv,
          owner: 'def', capture: 1.0, advantage: 1.0, contested: false,
          fortBonus, baseFortBonus: fortBonus,
          durability: maxDurability, maxDurability,
          ruinRadius, ruined: false, siegeTicks: 0,
          isSupplyHub: Boolean(isSupplyHub),
          supplied: true, frozen: false, neighbors: [],
        });
        return true;
      };

      const mainHub = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      // 1. 一级据点：三大城市核心（Lv.8–10）
      addSp('hq_main', '主城中枢', 'hq', 'tier1', mainHub.x, mainHub.y, 10, true, 260, 260);
      for (const sc of (sim.subcenters || [])) {
        const isL1 = sc.level === 1;
        const lbl = String(sc.label || (isL1 ? '一级新区' : '副中心')).replace(/（.*?）/g, '').replace(/^[^一-龥A-Za-z0-9]+/, '').slice(0, 7);
        addSp(`sc_${sc.id || list.length}`, lbl || '新区核心', isL1 ? 'district_hub' : 'subcenter', isL1 ? 'tier1' : 'tier2', sc.x, sc.y, isL1 ? 9 : 6, isL1, isL1 ? 230 : 190, 260);
      }

      // 2. 二级据点：全部火车站（含中央总枢纽与乡镇小站）+ 全部港口（含主港与商港）+ 工业/资源镇 + 高速立交 + 跨海桥头堡（Lv.5–7）
      if (sim.railNet && sim.railNet.stations) {
        for (const st of sim.railNet.stations) {
          const isMain = st.kind !== 'small_town_station';
          const lbl = String(st.label || '火车站').replace(/^[^一-龥A-Za-z0-9]+/, '').slice(0, 7);
          addSp(`rail_${st.key}`, lbl, 'rail_hub', 'tier2', st.x, st.y, isMain ? 7 : 5, true, 200, 240);
        }
      }
      if (sim.maritimeNet && sim.maritimeNet.ports) {
        for (const pt of sim.maritimeNet.ports) {
          const isMain = pt.kind === 'container_hub';
          const lbl = String(pt.label || '港口').replace(/^[^一-龥A-Za-z0-9]+/, '').slice(0, 7);
          // 港口可能贴近水域，若点位落水则向陆地微移 90m
          let px = pt.x, py = pt.y;
          if (this._isWater(px, py)) {
            for (let a = 0; a < 12; a++) {
              const ang = (a / 12) * Math.PI * 2;
              if (!this._isWater(px + Math.cos(ang) * 110, py + Math.sin(ang) * 110)) {
                px += Math.cos(ang) * 110; py += Math.sin(ang) * 110; break;
              }
            }
          }
          addSp(`port_${pt.key}`, lbl, 'port_hub', 'tier2', px, py, isMain ? 7 : 6, true, 200, 240);
        }
      }
      const hubs = this.field.hubs || [];
      for (let i = 1; i < hubs.length; i++) {
        const h = hubs[i];
        const lbl = String(h.label || `工业镇${i}`).replace(/^[^一-龥A-Za-z0-9]+/, '').slice(0, 6);
        if (!lbl) continue;
        addSp(`hub_${i}`, lbl, 'outer_town', 'tier2', h.x, h.y, 6, true, 190, 260);
      }

      // 高速立交枢纽（最多纳入 4 处关键立交作为二级交通咽喉）
      let icAdded = 0;
      for (const ic of (sim.timedServiceICs || [])) {
        if (icAdded >= 4) break;
        if (addSp(`ic_${icAdded}`, `高速立交${icAdded + 1}`, 'highway_ic', 'tier2', ic.x, ic.y, 5, true, 170, 420)) icAdded++;
      }

      // 跨海大桥桥头堡（扫描已建高速与水岸交点，自动生成二级桥头堡！）
      let brAdded = 0;
      const hwList = sim.timedHighways || [];
      for (const hw of hwList) {
        const pts = hw && (hw.pts || hw.points);
        if (!pts || pts.length < 3) continue;
        for (let i = 1; i < pts.length && brAdded < 4; i++) {
          const wPrev = this._isWater(pts[i - 1].x, pts[i - 1].y);
          const wCur = this._isWater(pts[i].x, pts[i].y);
          if (wPrev !== wCur) {
            const landPt = wPrev ? pts[i] : pts[i - 1];
            if (addSp(`bridge_${brAdded}`, `跨海桥头${brAdded + 1}`, 'bridgehead', 'tier2', landPt.x, landPt.y, 6, true, 175, 420)) brAdded++;
          }
        }
      }

      // 3. 三级据点（按美军 ATP 3-06 0.25km² / ~280m 泊松间距细分城区，并吸附至主干十字路口，Lv.1–4）
      const builtMajor = (sim.plannedSegments || []).filter((s) => s.state === 'built' && (s.tier === 'major' || s.tier === 'arterial') && s.a);
      // 统计路口节点连接度，优先挑选高连通 4 向主干十字路口
      const nodeDeg = new Map();
      for (let i = 0; i < builtMajor.length; i++) {
        const a = builtMajor[i].a, b = builtMajor[i].b;
        const ka = `${Math.round(a.x / 35)},${Math.round(a.y / 35)}`;
        const kb = `${Math.round(b.x / 35)},${Math.round(b.y / 35)}`;
        const ea = nodeDeg.get(ka) || { x: a.x, y: a.y, deg: 0, tierW: 0 };
        ea.deg++; if (builtMajor[i].tier === 'major') ea.tierW += 2;
        nodeDeg.set(ka, ea);
        const eb = nodeDeg.get(kb) || { x: b.x, y: b.y, deg: 0, tierW: 0 };
        eb.deg++; if (builtMajor[i].tier === 'major') eb.tierW += 2;
        nodeDeg.set(kb, eb);
      }
      const candidates = Array.from(nodeDeg.values())
        .filter((n) => n.deg >= 3)
        .sort((a, b) => (b.deg + b.tierW) - (a.deg + a.tierW));

      const tier1Anchors = list.filter((s) => s.tier === 'tier1');
      const dirNames = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
      let t3Count = 0;
      for (const c of candidates) {
        if (t3Count >= 26) break;
        // 找到所属最近一级中心并按方位命名（如「主城东口」「高新南区」）
        let anc = tier1Anchors[0] || { label: '城区', x: mainHub.x, y: mainHub.y };
        let bestD = Infinity;
        for (const a of tier1Anchors) {
          const d = Math.hypot(c.x - a.x, c.y - a.y);
          if (d < bestD) { bestD = d; anc = a; }
        }
        const ang = Math.atan2(c.y - anc.y, c.x - anc.x);
        const dIdx = ((Math.round((ang + Math.PI * 0.5) / (Math.PI * 0.25)) % 8) + 8) % 8;
        const prefix = anc.label.slice(0, 2);
        const dens = this.field.urbanDensity ? this.field.urbanDensity(c.x, c.y) : 0.3;
        // 三级街区碉堡等级 Lv.1–4（城区越密等级越高）
        const lv3 = Math.max(1, Math.min(4, Math.round(1 + dens * 3.2)));
        const lbl = `${prefix}${dirNames[dIdx]}${t3Count + 1}区`;
        if (addSp(`t3_${t3Count}`, lbl, 'street_block', 'tier3', c.x, c.y, lv3, false, 160, 310)) {
          t3Count++;
        }
      }

      // 构建据点邻接图
      for (let i = 0; i < list.length; i++) {
        const sorted = list.map((o, j) => ({ j, d: Math.hypot(o.x - list[i].x, o.y - list[i].y) }))
          .filter((x) => x.j !== i).sort((x, y) => x.d - y.d);
        list[i].neighbors = sorted.slice(0, Math.min(3, sorted.length)).map((x) => x.j);
      }
      this.strongpoints = list;
    }

    _makeSoldierOffsets(count, seed) {
      const offs = [];
      for (let i = 0; i < count; i++) {
        const row = Math.floor(i / 2), col = i % 2;
        const jx = (((seed * 17 + i * 31) % 11) - 5) * 0.14;
        const jy = (((seed * 23 + i * 19) % 11) - 5) * 0.14;
        offs.push({ ox: (col - 0.5) * 2.2 + jx, oy: (row - count * 0.25) * 2.1 + jy });
      }
      return offs;
    }

    /**
     * 为海港两栖登陆寻找最近的海面出发点（从海湾/海峡指向港口或海岸滩头，画海上→陆地登陆箭头）。
     */
    _findSeaLaunchPoint(x, y) {
      for (let dist = 450; dist <= 1600; dist += 180) {
        for (let a = 0; a < 16; a++) {
          const ang = (a / 16) * Math.PI * 2;
          const sx = x + Math.cos(ang) * dist, sy = y + Math.sin(ang) * dist;
          if (this._isWater(sx, sy)) return { x: sx, y: sy };
        }
      }
      return { x: x - 900, y: y + 600 };
    }

    /**
     * 启动城市攻防（自动识别海港城市 vs 平原城市）：
     * - 海港城市（bayField.active）：执行「海港两栖登陆」，攻方从海面抢占港口/岸线滩头向内陆推进；
     * - 平原城市：执行「多方向外围合围」，攻方从外围 3–4 个方向同步切入包围城市！
     */
    /**
     * 和平期实时同步城市势力范围（不触发开战，仅按当前已建街道/三核/火车站/港口生成圆润蓝色势力边界与据点分布）。
     * 平时若玩家未开启「🗺 势力范围」视图则不调用，零额外开销；开启后随城市生长实时扩张！
     */
    syncPeacetimeTerritory(sim) {
      if (!sim || this.active) return;
      this._extractStrongpoints(sim);
      this._initTerritoryGrids(sim);
      this._rebuildSmoothBoundariesAndEncirclements();
      this._syncStats(sim);
    }

    startSiegeExperiment(sim) {
      if (!sim) return;
      this.clear();
      this.active = true;
      this.warResult = 'ongoing';
      this.showOverlay = true;
      this._extractStrongpoints(sim);
      this._initTerritoryGrids(sim);

      const sps = this.strongpoints;
      if (sps.length < 2) return;

      const isHarbor = Boolean(this.field && this.field.terrain && this.field.terrain.bayField && this.field.terrain.bayField.active);
      this.campaignMode = isHarbor ? 'amphibious_landing' : 'perimeter_encirclement';

      let atkStarts = [];
      if (isHarbor) {
        // 海港城市：优先挑港口据点 + 紧贴海岸线的据点作为两栖登陆滩头！
        const coastal = sps.slice(1).filter((sp) => {
          if (sp.kind === 'port_hub') return true;
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2;
            if (this._isWater(sp.x + Math.cos(ang) * 420, sp.y + Math.sin(ang) * 420)) return true;
          }
          return false;
        });
        coastal.sort((a, b) => (b.kind === 'port_hub' ? 1 : 0) - (a.kind === 'port_hub' ? 1 : 0));
        atkStarts = coastal.slice(0, Math.min(3, Math.max(2, coastal.length)));
        if (!atkStarts.length) atkStarts = sps.slice(-2);

        // 生成海上 → 港口/岸线的两栖登陆弧形箭头
        this.landingArrows = atkStarts.map((sp) => {
          const sea = this._findSeaLaunchPoint(sp.x, sp.y);
          const mx = (sea.x + sp.x) * 0.5, my = (sea.y + sp.y) * 0.5;
          const dx = sp.x - sea.x, dy = sp.y - sea.y, len = Math.hypot(dx, dy) || 1;
          return { sx: sea.x, sy: sea.y, cx: mx - (dy / len) * 180, cy: my + (dx / len) * 180, ex: sp.x, ey: sp.y, label: '海港登陆' };
        });
      } else {
        // 平原/多中心城市：从 4 个不同象限的外围据点多向合围进攻！
        const hq = sps[0];
        const byDist = sps.slice(1).sort((a, b) => Math.hypot(b.x - hq.x, b.y - hq.y) - Math.hypot(a.x - hq.x, a.y - hq.y));
        const usedQuad = new Set();
        for (const sp of byDist) {
          const q = (sp.x >= hq.x ? 1 : 0) | (sp.y >= hq.y ? 2 : 0);
          if (!usedQuad.has(q)) {
            usedQuad.add(q);
            atkStarts.push(sp);
          }
          if (atkStarts.length >= 4) break;
        }
        if (atkStarts.length < 2) atkStarts = byDist.slice(0, 2);
        this.landingArrows = [];
      }

      for (const sp of atkStarts) {
        sp.owner = 'atk';
        sp.capture = -1.0;
        sp.advantage = 0.0;
        sp.frozen = true;
        this._paintDisk(sp.x, sp.y, 340, -1);
      }

      this._spawnPureSquadArmy('def', 110);
      this._spawnPureSquadArmy('atk', 95);

      this._rebuildSmoothBoundariesAndEncirclements();
      this._syncStats(sim);
    }

    _spawnPureSquadArmy(side, totalSquads) {
      const owned = this.strongpoints.filter((s) => s.owner === side);
      const enemy = this.strongpoints.filter((s) => s.owner !== side);
      if (!owned.length) return;
      const hub = owned.find((s) => s.isSupplyHub) || owned[0];

      const logiCnt = Math.max(3, Math.round(totalSquads * 0.06));
      const garCnt = Math.max(owned.length, Math.round(totalSquads * 0.30));
      const frontCnt = Math.max(20, totalSquads - logiCnt - garCnt);

      const addSq = (posture, x, y, spId, targetId = null, fromId = null) => {
        const id = this._nextId++;
        const maxMen = 8 + (id % 3);
        const heavy = posture === 'frontline' && (id % 7 === 0);
        this.squads.push({
          id, side, posture, heavy, men: maxMen, maxMen, hp: 100, maxHp: 100,
          strength: posture === 'logistics' ? 0.25 : (heavy ? 1.45 : 1.0),
          x, y, heading: 0, assignedSpId: spId, targetSpId: targetId,
          logiFromId: fromId, logiToId: spId, logiDir: 1, logiT: (id * 0.19) % 1.0,
          entrench: posture === 'garrison' ? 0.5 : 0.08,
          inCombat: false, supplied: true,
          soldierOffsets: this._makeSoldierOffsets(maxMen, id),
        });
      };

      for (let i = 0; i < garCnt; i++) {
        const sp = owned[i % owned.length];
        const ang = i * 2.39996, rad = 55 + ((i * 19) % 70);
        let gx = sp.x + Math.cos(ang) * rad, gy = sp.y + Math.sin(ang) * rad;
        if (this._isWater(gx, gy)) { gx = sp.x; gy = sp.y; }
        addSq('garrison', gx, gy, sp.id);
      }

      for (let i = 0; i < frontCnt; i++) {
        const sp = owned[i % owned.length];
        let tgt = enemy[0] || sp, bestD = Infinity;
        for (const e of enemy) {
          const d = Math.hypot(e.x - sp.x, e.y - sp.y);
          if (d < bestD) { bestD = d; tgt = e; }
        }
        const baseAng = Math.atan2(tgt.y - sp.y, tgt.x - sp.x);
        const spread = (((i % 15) / 14) - 0.5) * 1.9;
        const layer = Math.floor(i / 15) % 3;
        const dist = 150 + layer * 90 + ((i * 13) % 45);
        let fx = sp.x + Math.cos(baseAng + spread) * dist;
        let fy = sp.y + Math.sin(baseAng + spread) * dist;
        if (this._isWater(fx, fy)) { fx = sp.x; fy = sp.y; }
        this._paintDisk(fx, fy, 95, side === 'def' ? 1 : -1);
        addSq('frontline', fx, fy, sp.id, tgt.id);
      }

      for (let i = 0; i < logiCnt; i++) {
        const dst = owned[(i + 1) % owned.length];
        const t = (i + 0.5) / logiCnt;
        addSq('logistics', hub.x + (dst.x - hub.x) * t, hub.y + (dst.y - hub.y) * t, dst.id, null, hub.id);
      }
    }

    stopSiegeExperiment(sim) {
      const keepView = this.showTerritoryView;
      this.clear();
      this.showTerritoryView = keepView;
      if (sim && sim.recon && sim.recon.wakePostWarReconstruction) {
        sim.recon.wakePostWarReconstruction(sim);
      }
      if (keepView && sim) this.syncPeacetimeTerritory(sim);
    }

    reinforceSide(side) {
      if (!this.active || !this.strongpoints.length) return 0;
      this._spawnPureSquadArmy(side, 18);
      this._rebuildSmoothBoundariesAndEncirclements();
      return 18;
    }

    /**
     * 解包围 + 反攻收复：
     * 1) 若存在被包围孤岛（!sp.supplied），优先从主城中枢沿陆地走廊打通「解包围通道」，清除沿线阻敌并把孤岛重新连回主城补给网！
     * 2) 否则反攻收复距离主城最近的敌占据点并解冻修建！
     */
    counterAttackDef(sim) {
      if (!this.active) return 0;
      const hq = this.strongpoints[0];
      const encSps = this.strongpoints.filter((s) => s.owner === 'def' && !s.supplied);

      if (encSps.length > 0) {
        // 优先解包围：打通主城中枢 → 被围孤岛的蓝方解围走廊！
        encSps.sort((a, b) => Math.hypot(a.x - hq.x, a.y - hq.y) - Math.hypot(b.x - hq.x, b.y - hq.y));
        const pocket = encSps[0];
        const steps = Math.max(8, Math.ceil(Math.hypot(pocket.x - hq.x, pocket.y - hq.y) / 110));
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const px = hq.x + (pocket.x - hq.x) * t, py = hq.y + (pocket.y - hq.y) * t;
          if (!this._isWater(px, py)) {
            this._paintDisk(px, py, 210, 1);
            for (const u of this.squads) {
              if (u.side === 'atk' && Math.hypot(u.x - px, u.y - py) < 260) u.hp = 0;
            }
          }
        }
        this.squads = this.squads.filter((u) => u.hp > 0);
        this.units = this.squads;
        this._spawnPureSquadArmy('def', 12);
        this._rebuildSmoothBoundariesAndEncirclements();
        this._syncStats(sim);
        this.stats.activeTactic = `解围成功 → ${pocket.label}`;
        return 1;
      }

      const atkSps = this.strongpoints.filter((s) => s.owner === 'atk');
      if (!atkSps.length) return 0;
      atkSps.sort((a, b) => Math.hypot(a.x - hq.x, a.y - hq.y) - Math.hypot(b.x - hq.x, b.y - hq.y));
      const target = atkSps[0];
      for (const u of this.squads) {
        if (u.side === 'atk' && Math.hypot(u.x - target.x, u.y - target.y) < 420) u.hp = 0;
      }
      this.squads = this.squads.filter((u) => u.hp > 0);
      this.units = this.squads;
      this._paintDisk(target.x, target.y, 340, 1);
      target.owner = 'def'; target.capture = 1.0; target.advantage = 1.0; target.frozen = false;
      this.warResult = 'ongoing';
      this._spawnPureSquadArmy('def', 15);
      this._rebuildSmoothBoundariesAndEncirclements();
      this._syncStats(sim);
      return 1;
    }

    /**
     * 核心 1：BFS 自然包围判定 + 1 轮轻柔平滑 + Marching Squares + Chaikin 圆润边界与圆润战线提取！
     */
    _rebuildSmoothBoundariesAndEncirclements() {
      const dim = this.gridDim, n = dim * dim;
      const og = this.ownerGrid;
      const enc = this.encircledGrid;
      enc.fill(0);

      // (a) BFS 检测被合龙切断补给的守军孤岛
      const reachedDef = new Uint8Array(n);
      const q = [];
      for (const sp of this.strongpoints) {
        if (sp.owner === 'def' && sp.isSupplyHub) {
          const ci = this._worldToCell(sp.x, sp.y);
          if (ci >= 0 && og[ci] === 1 && !reachedDef[ci]) {
            reachedDef[ci] = 1; q.push(ci);
          }
        }
      }
      for (let qi = 0; qi < q.length; qi++) {
        const cur = q[qi], cx = cur % dim, cy = (cur - cx) / dim;
        if (cx > 0 && og[cur - 1] === 1 && !reachedDef[cur - 1]) { reachedDef[cur - 1] = 1; q.push(cur - 1); }
        if (cx < dim - 1 && og[cur + 1] === 1 && !reachedDef[cur + 1]) { reachedDef[cur + 1] = 1; q.push(cur + 1); }
        if (cy > 0 && og[cur - dim] === 1 && !reachedDef[cur - dim]) { reachedDef[cur - dim] = 1; q.push(cur - dim); }
        if (cy < dim - 1 && og[cur + dim] === 1 && !reachedDef[cur + dim]) { reachedDef[cur + dim] = 1; q.push(cur + dim); }
      }
      let encCells = 0;
      for (let i = 0; i < n; i++) {
        if (og[i] === 1 && !reachedDef[i]) { enc[i] = 1; encCells++; }
      }
      for (const sp of this.strongpoints) {
        if (sp.owner === 'atk') { sp.supplied = true; sp.frozen = true; }
        else {
          const ci = this._worldToCell(sp.x, sp.y);
          sp.supplied = sp.isSupplyHub || (ci >= 0 && reachedDef[ci] === 1);
          sp.frozen = false;
        }
      }
      this._encCells = encCells;
      this._updateRoadRailSupply();

      // (b) 生成 1 轮轻柔平滑后的连续标量场：
      //     - defField: 守军领地（含未断补）
      //     - atkField: 攻军领地
      //     - encField: 被包围孤岛
      //     - diffField: 守(+1) vs 攻(-1) 差值场（用于抽取 100% 圆润光滑的攻防战线！）
      const rawDef = new Float32Array(n);
      const rawAtk = new Float32Array(n);
      const rawEnc = new Float32Array(n);
      const rawDiff = new Float32Array(n);
      const hasBoth = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        if (og[i] === 1) {
          rawDef[i] = 1.0;
          rawDiff[i] = 1.0;
          if (enc[i]) rawEnc[i] = 1.0;
        } else if (og[i] === -1) {
          rawAtk[i] = 1.0;
          rawDiff[i] = -1.0;
        }
      }
      // 标记红蓝实际交锋接壤区（仅在红蓝直接相邻处画战线，避免在无主荒野边画战线）
      for (let gy = 1; gy < dim - 1; gy++) {
        for (let gx = 1; gx < dim - 1; gx++) {
          const i = gy * dim + gx;
          let sD = false, sA = false;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const v = og[(gy + dy) * dim + (gx + dx)];
              if (v === 1) sD = true;
              else if (v === -1) sA = true;
            }
          }
          if (sD && sA) hasBoth[i] = 1;
        }
      }

      const sDef = this._blurOnce(rawDef);
      const sAtk = this._blurOnce(rawAtk);
      const sEnc = this._blurOnce(rawEnc);
      const sDiff = this._blurOnce(rawDiff);

      // 亚像素 Marching Squares + 2 轮 Chaikin 切角细分 -> 战略级圆润曲线！
      this.defPolys = this._extractSmoothContours(sDef, 0.48, 1);
      this.atkPolys = this._extractSmoothContours(sAtk, 0.48, 1);
      this.encPolys = encCells > 0 ? this._extractSmoothContours(sEnc, 0.48, 1) : [];
      this.frontlinePolys = this._extractSmoothContours(
        sDiff, 0.0, 1,
        (i00, i10, i01, i11) => hasBoth[i00] || hasBoth[i10] || hasBoth[i01] || hasBoth[i11]
      );
      this.frontlineSegs = this.frontlinePolys;
    }

    _rebuildDefProtectedMask() {
      const dim = this.gridDim, n = dim * dim;
      if (!this._defProtectedMask || this._defProtectedMask.length !== n) {
        this._defProtectedMask = new Uint8Array(n);
      }
      const m = this._defProtectedMask;
      m.fill(0);
      const stamp = (wx, wy, radM) => {
        const cr = Math.ceil(radM / this.cellM);
        const gx0 = Math.floor((wx + this.gridHalf) / this.cellM);
        const gy0 = Math.floor((wy + this.gridHalf) / this.cellM);
        const r2 = radM * radM;
        for (let dy = -cr; dy <= cr; dy++) {
          const gy = gy0 + dy;
          if (gy < 0 || gy >= dim) continue;
          for (let dx = -cr; dx <= cr; dx++) {
            const gx = gx0 + dx;
            if (gx < 0 || gx >= dim) continue;
            const wp = this._cellToWorld(gx, gy);
            if ((wp.x - wx) ** 2 + (wp.y - wy) ** 2 <= r2) m[gy * dim + gx] = 1;
          }
        }
      };
      for (let i = 0; i < this.strongpoints.length; i++) {
        const sp = this.strongpoints[i];
        if (sp.owner !== 'def') continue;
        let hasLocalDef = false;
        for (let j = 0; j < this.squads.length; j++) {
          const sq = this.squads[j];
          if (sq.side === 'def' && sq.hp > 0 && sq.posture !== 'logistics' && Math.hypot(sq.x - sp.x, sq.y - sp.y) <= 180) {
            hasLocalDef = true; break;
          }
        }
        if (hasLocalDef) stamp(sp.x, sp.y, 120);
      }
      for (let i = 0; i < this.squads.length; i++) {
        const sq = this.squads[i];
        if (sq.side === 'def' && sq.hp > 0 && sq.posture !== 'logistics') stamp(sq.x, sq.y, 75);
      }
    }

    stepCombatTick(sim) {
      if (!this.active || !this.strongpoints.length) return;
      // 战争胜负已定时停止继续破坏，完整保留已占领城市与战果现场（绝不清空或抹平城市！）
      if (this.warResult !== 'ongoing') return;
      this.tickCount++;
      this._rebuildDefProtectedMask();
      // 拥挤度权重自然衰减，允许后续部队动态重新平衡分流
      if (this.navCrowd) {
        for (let i = 0; i < this.navCrowd.length; i++) this.navCrowd[i] *= 0.88;
      }
      let astarBudget = 16; // 每回合最多为 16 个无路线/换目标班计算独立 A*（<2ms）
      const sps = this.strongpoints;
      const squads = this.squads;

      const binSize = 200;
      const bins = new Map();
      const bKey = (x, y) => `${Math.floor(x / binSize)},${Math.floor(y / binSize)}`;
      for (let i = 0; i < squads.length; i++) {
        const u = squads[i];
        if (u.hp <= 0) continue;
        const k = bKey(u.x, u.y);
        let arr = bins.get(k);
        if (!arr) { arr = []; bins.set(k, arr); }
        arr.push(u);
      }

      for (let i = 0; i < squads.length; i++) {
        const u = squads[i];
        if (u.hp <= 0) continue;
        u.inCombat = false;
        const ci = this._worldToCell(u.x, u.y);
        const niSup = this._worldToNav(u.x, u.y);
        const navLv = (u.side === 'def' && niSup >= 0 && this.navSupplyLevel) ? this.navSupplyLevel[niSup] : (u.side === 'atk' ? 1 : 0);
        u.supplyLevel = navLv;
        u.supplied = (u.side === 'atk') ? true : (navLv >= 1 && !(ci >= 0 && this.encircledGrid[ci] === 1));
        if (u.side === 'def') {
          if (navLv >= 2 && !u.inCombat && u.hp < u.maxHp) {
            u.hp = Math.min(u.maxHp, u.hp + 4.5); // 铁路高速补给：快速补员回血！
          } else if (!u.supplied) {
            u.hp = Math.max(0, u.hp - 6.5);       // 道路/铁路断补：极速损耗消耗！
          }
        }

        if (u.posture === 'logistics') {
          let fromSp = sps.find((s) => s.id === u.logiFromId && s.owner === u.side);
          let toSp = sps.find((s) => s.id === u.logiToId && s.owner === u.side);
          const myOwned = sps.filter((s) => s.owner === u.side);
          if (!myOwned.length) continue;
          if (!fromSp) { fromSp = myOwned.find((s) => s.isSupplyHub) || myOwned[0]; u.logiFromId = fromSp.id; }
          if (!toSp || toSp.id === fromSp.id) { toSp = myOwned[u.id % myOwned.length]; u.logiToId = toSp.id; }
          u.logiT += 0.20 * u.logiDir;
          if (u.logiT >= 1.0) {
            u.logiT = 1.0; u.logiDir = -1;
            for (const f of squads) {
              if (f.side === u.side && f.hp > 0 && f.hp < f.maxHp && Math.hypot(f.x - toSp.x, f.y - toSp.y) <= 320) {
                f.hp = Math.min(f.maxHp, f.hp + 15);
              }
            }
          } else if (u.logiT <= 0.0) { u.logiT = 0.0; u.logiDir = 1; }
          u.x = fromSp.x + (toSp.x - fromSp.x) * u.logiT;
          u.y = fromSp.y + (toSp.y - fromSp.y) * u.logiT;
          continue;
        }

        const bx = Math.floor(u.x / binSize), by = Math.floor(u.y / binSize);
        let nearEnemy = null, eDist = Infinity, repX = 0, repY = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const arr = bins.get(`${bx + dx},${by + dy}`);
            if (!arr) continue;
            for (let j = 0; j < arr.length; j++) {
              const o = arr[j];
              if (o === u || o.hp <= 0 || o.posture === 'logistics') continue;
              const d = Math.hypot(o.x - u.x, o.y - u.y);
              if (o.side !== u.side) {
                if (d < eDist) { eDist = d; nearEnemy = o; }
              } else if (d > 0.1 && d < 62) {
                const push = (62 - d) / 62;
                repX -= ((o.x - u.x) / d) * push * 26;
                repY -= ((o.y - u.y) / d) * push * 26;
              }
            }
          }
        }

        if (nearEnemy && eDist <= 220) {
          u.inCombat = true;
          u.heading = Math.atan2(nearEnemy.y - u.y, nearEnemy.x - u.x);
          const enemySp = this._nearestStrongpoint(nearEnemy.x, nearEnemy.y);
          const spCover = (nearEnemy.side === 'def' && enemySp && Math.hypot(nearEnemy.x - enemySp.x, nearEnemy.y - enemySp.y) < 340)
            ? (enemySp.ruined ? 1.0 : enemySp.fortBonus)
            : 1.0;
          const cover = spCover + (nearEnemy.side === 'def' && !(enemySp && enemySp.ruined) ? nearEnemy.entrench * 0.40 : 0);
          const supMul = !u.supplied ? 0.42 : (u.supplyLevel >= 2 ? 1.15 : 1.0);
          const dmg = (10.5 * u.strength * supMul) / Math.max(0.85, cover);
          nearEnemy.hp = Math.max(0, nearEnemy.hp - dmg);
          if (!u.supplied) u.hp = Math.max(0, u.hp - 2.5);
          if (eDist <= 150) continue;
        }

        if (u.posture === 'garrison') {
          let sp = sps.find((s) => s.id === u.assignedSpId && s.owner === u.side);
          if (!sp) {
            const myOwned = sps.filter((s) => s.owner === u.side);
            if (myOwned.length) {
              myOwned.sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y));
              sp = myOwned[0]; u.assignedSpId = sp.id;
            }
          }
          if (sp) {
            const ang = u.id * 2.39996;
            const tx = sp.x + Math.cos(ang) * 85, ty = sp.y + Math.sin(ang) * 85;
            const dx = tx - u.x + repX, dy = ty - u.y + repY, d = Math.hypot(dx, dy);
            if (d > 18) {
              const step = Math.min(72, d);
              const nx = u.x + (dx / d) * step, ny = u.y + (dy / d) * step;
              if (!this._isWater(nx, ny)) { u.x = nx; u.y = ny; u.heading = Math.atan2(dy, dx); }
            } else { u.entrench = Math.min(1.0, u.entrench + 0.08); }
            if (u.supplied) this._paintDisk(u.x, u.y, 95, u.side === 'def' ? 1 : -1);
          }
          continue;
        }

        let target = null, bestD = Infinity;
        for (const sp of sps) {
          if (sp.owner !== u.side) {
            const d = Math.hypot(sp.x - u.x, sp.y - u.y);
            if (d < bestD) { bestD = d; target = sp; }
          }
        }
        if (target) {
          // 每班独立 A* 寻路：无路径、目标切换或路径老化时重算（按分帧预算），过桥/绕湾永不卡死！
          u.pathAge = (u.pathAge || 0) + 1;
          const needPath = !u.path || !u.path.length || u.pathTargetId !== target.id || u.pathAge > 28;
          if (needPath && astarBudget > 0 && Math.hypot(target.x - u.x, target.y - u.y) > 220) {
            astarBudget--;
            const pRes = this._findPathAStar(u.x, u.y, target.x, target.y);
            if (pRes && pRes.length) {
              u.path = pRes;
              u.pathTargetId = target.id;
              u.pathAge = 0;
            }
          }

          // 追踪当前 A* 路点（抵达 110m 内切下一个路点）
          let wpX = target.x, wpY = target.y;
          if (u.path && u.path.length) {
            while (u.path.length > 1 && Math.hypot(u.path[0].x - u.x, u.path[0].y - u.y) < 110) {
              u.path.shift();
            }
            wpX = u.path[0].x;
            wpY = u.path[0].y;
          }

          const dx = wpX - u.x + repX * 0.65, dy = wpY - u.y + repY * 0.65, d = Math.hypot(dx, dy);
          if (d > 30) {
            const speed = (u.heavy ? 92 : 72) * (u.supplied ? 1.0 : 0.55);
            const nx = u.x + (dx / d) * Math.min(speed, d);
            const ny = u.y + (dy / d) * Math.min(speed, d);
            if (this._canTraverse(nx, ny)) {
              if (this._isWater(nx, ny) && this._isOnBridge(nx, ny)) this.astarStats.bridgeCrossings++;
              u.x = nx; u.y = ny; u.heading = Math.atan2(dy, dx);
            } else {
              // 偶发贴岸被排斥力推向水面时，直接朝路点纯方向走一步（不加排斥力）
              const pureD = Math.hypot(wpX - u.x, wpY - u.y) || 1;
              const px = u.x + ((wpX - u.x) / pureD) * Math.min(speed, pureD);
              const py = u.y + ((wpY - u.y) / pureD) * Math.min(speed, pureD);
              if (this._canTraverse(px, py)) { u.x = px; u.y = py; }
              else { u.path = null; } // 强制下回合重算 A*
            }
          }
          // 仅在陆地上涂色（跨海桥面上通行但不把海水涂红/涂蓝）
          if (u.supplied && !this._isWater(u.x, u.y)) {
            this._paintDisk(u.x, u.y, 105, u.side === 'def' ? 1 : -1);
          }
        }
      }

      this.squads = this.squads.filter((u) => u.hp > 0);
      this.units = this.squads;

      for (const sp of sps) {
        let defP = 0, atkP = 0;
        for (const u of this.squads) {
          if (u.posture === 'logistics') continue;
          if (Math.hypot(u.x - sp.x, u.y - sp.y) <= 180) {
            if (u.side === 'def') defP += u.strength * (u.hp / 100);
            else atkP += u.strength * (u.hp / 100);
          }
        }
        const totalP = defP + atkP;
        sp.contested = (defP > 0.1 && atkP > 0.1) || (sp.owner === 'def' && atkP > 0.25) || (sp.owner === 'atk' && defP > 0.25);
        sp.advantage = totalP > 0.05 ? Math.max(0, Math.min(1, (defP / totalP) * 0.55 + ((sp.capture + 1) * 0.5) * 0.45)) : (sp.owner === 'def' ? 1.0 : 0.0);

        if (sp.contested && !sp.ruined) {
          sp.siegeTicks++;
          const intensity = Math.min(2.2, 0.5 + totalP * 0.08);
          sp.durability = Math.max(0, sp.durability - 2.2 * intensity);
          // 只有持续拉锯超过约 1 个月（>=18 回合且耐久耗尽）才触发局部战乱废墟，且保留 68% 街道与核心枢纽，绝不把整座城市抹没！
          if (sp.durability <= 0 && sp.siegeTicks >= 18) {
            sp.durability = 0; sp.ruined = true; sp.bunkerLevel = 0; sp.fortBonus = 1.0;
            if (sim && sim.recon && sim.recon.applyWarDamage) {
              const dmgRes = sim.recon.applyWarDamage(sim, sp.x, sp.y, Math.min(190, sp.ruinRadius || 180), 0.68, true);
              this.stats.destroyedWarSegs = (this.stats.destroyedWarSegs || 0) + (dmgRes ? dmgRes.removedSegs : 0);
            }
          }
        }

        // 严格易主条件：只要据点内仍有守军存活（defP >= 0.05），据点只能压低占领条但绝不直接易主；必须清剿守军后才真正归属攻方！
        const effFort = sp.ruined ? 1.0 : sp.fortBonus;
        if (atkP > defP * 1.12) {
          const minCap = defP >= 0.05 ? -0.82 : -1.0;
          sp.capture = Math.max(minCap, sp.capture - 0.28 / effFort);
          if (defP < 0.05 && sp.capture <= -0.92) {
            sp.owner = 'atk';
            this._paintDisk(sp.x, sp.y, 210, -1);
          }
        } else if (defP > atkP * 1.12) {
          const maxCap = atkP >= 0.05 ? 0.82 : 1.0;
          sp.capture = Math.min(maxCap, sp.capture + 0.28);
          if (atkP < 0.05 && sp.capture >= 0.92) {
            sp.owner = 'def';
            this._paintDisk(sp.x, sp.y, 210, 1);
          }
        }
      }

      this._rebuildSmoothBoundariesAndEncirclements();
      this._syncStats(sim);
    }

    _syncStats(sim) {
      let defC = 0, atkC = 0;
      if (this.ownerGrid) {
        for (let i = 0; i < this.ownerGrid.length; i++) {
          if (this.ownerGrid[i] === 1) defC++;
          else if (this.ownerGrid[i] === -1) atkC++;
        }
      }
      let frozenPlannedSegs = 0;
      const activeSegs = (sim && (sim.activePlannedSegments || sim.plannedSegments)) || [];
      for (let i = 0; i < activeSegs.length; i++) {
        const s = activeSegs[i];
        if (!s || s.state !== 'planned') continue;
        if (this.isPointFrozenByOccupation((s.a.x + s.b.x) * 0.5, (s.a.y + s.b.y) * 0.5)) frozenPlannedSegs++;
      }

      let defS = 0, atkS = 0, encD = 0, ruinedCnt = 0;
      let defSq = 0, atkSq = 0, defM = 0, atkM = 0, garCnt = 0, frontCnt = 0, logiCnt = 0, clashes = 0;
      for (const sp of this.strongpoints) {
        if (sp.owner === 'def') { defS++; if (!sp.supplied) encD++; }
        else atkS++;
        if (sp.ruined) ruinedCnt++;
      }
      for (const u of this.squads) {
        if (u.hp <= 0) continue;
        u.men = Math.max(1, Math.ceil((u.hp / u.maxHp) * u.maxMen));
        if (u.side === 'def') { defSq++; defM += u.men; }
        else { atkSq++; atkM += u.men; }
        if (u.posture === 'garrison') garCnt++;
        else if (u.posture === 'frontline') frontCnt++;
        else if (u.posture === 'logistics') logiCnt++;
        if (u.inCombat) clashes++;
      }

      if (defS === 0) this.warResult = 'atk_victory';
      else if (atkS === 0) this.warResult = 'def_victory';
      else this.warResult = 'ongoing';

      this.stats = {
        campaignMode: this.campaignMode,
        defSectors: defS, atkSectors: atkS, encircledDef: encD, encircledCells: this._encCells || 0,
        defCells: defC, atkCells: atkC, frozenPlannedSegs,
        ruinedStrongpoints: ruinedCnt, destroyedWarSegs: this.stats.destroyedWarSegs || 0,
        defSquads: defSq, atkSquads: atkSq, defMen: defM, atkMen: atkM,
        garrisonSquads: garCnt, frontlineSquads: frontCnt, logisticsSquads: logiCnt,
        activeClashes: clashes,
        activeTactic: this.campaignMode === 'amphibious_landing' ? '海港两栖登陆' : '平原多向合围',
      };
    }

    _nearestStrongpoint(x, y) {
      let best = null, bestD2 = Infinity;
      for (const sp of this.strongpoints) {
        const d2 = (sp.x - x) ** 2 + (sp.y - y) ** 2;
        if (d2 < bestD2) { bestD2 = d2; best = sp; }
      }
      return best;
    }

    /**
     * 渲染（纯矢量 Chaikin 平滑闭合领地多边形 + Chaikin 圆润战线 + 海港两栖登陆箭头 + 双级物理尺度 LOD）：
     * 彻底零方格像素锯齿，无论怎么缩放边界和战线都像《钢丝4》/《Steel Division 2》一样丝滑圆润！
     */
    render(renderer) {
      if (!this.active && !this.showTerritoryView) return;
      if (this.active && !this.showOverlay) return;
      if (!this.ownerGrid) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;

      const drawPolys = (polys, fillStyle, strokeStyle, lineWidth) => {
        if (!polys || !polys.length) return;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const ch of polys) {
          if (!ch.pts || ch.pts.length < 2) continue;
          ctx.beginPath();
          const p0 = renderer.worldToScreen(ch.pts[0][0], ch.pts[0][1]);
          ctx.moveTo(p0.x, p0.y);
          for (let i = 1; i < ch.pts.length; i++) {
            const pi = renderer.worldToScreen(ch.pts[i][0], ch.pts[i][1]);
            ctx.lineTo(pi.x, pi.y);
          }
          if (ch.closed) {
            ctx.closePath();
            if (fillStyle) { ctx.fillStyle = fillStyle; ctx.fill(); }
          }
          if (strokeStyle) { ctx.strokeStyle = strokeStyle; ctx.lineWidth = lineWidth; ctx.stroke(); }
        }
        ctx.restore();
      };

      // 1. 纯矢量 Chaikin 圆润领地填充与边界线（零像素方格锯齿！）
      drawPolys(this.defPolys, 'rgba(37, 99, 235, 0.24)', 'rgba(96, 165, 250, 0.72)', 2.0);
      drawPolys(this.encPolys, 'rgba(245, 158, 11, 0.28)', 'rgba(251, 191, 36, 0.85)', 2.2);
      drawPolys(this.atkPolys, 'rgba(220, 38, 38, 0.30)', 'rgba(248, 113, 113, 0.80)', 2.2);

      // 2. Chaikin 圆润攻防战线（深色底边 + 亮黄核心平滑曲线）
      drawPolys(this.frontlinePolys, null, 'rgba(15, 23, 42, 0.90)', Math.max(4.8, 7.5 * Math.sqrt(z / 0.14)));
      drawPolys(this.frontlinePolys, null, '#fde047', Math.max(2.4, 3.8 * Math.sqrt(z / 0.14)));

      // 3. 海港两栖登陆弧形箭头（海上 → 港口/滩头）
      if (this.landingArrows && this.landingArrows.length) {
        ctx.save();
        for (const ar of this.landingArrows) {
          const s = renderer.worldToScreen(ar.sx, ar.sy);
          const c = renderer.worldToScreen(ar.cx, ar.cy);
          const e = renderer.worldToScreen(ar.ex, ar.ey);
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.quadraticCurveTo(c.x, c.y, e.x, e.y);
          ctx.setLineDash([7, 4]);
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)'; ctx.lineWidth = 5.0; ctx.stroke();
          ctx.strokeStyle = '#f87171'; ctx.lineWidth = 2.8; ctx.stroke();
          ctx.setLineDash([]);
          const ang = Math.atan2(e.y - c.y, e.x - c.x), hs = 11;
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(e.x - Math.cos(ang - 0.45) * hs, e.y - Math.sin(ang - 0.45) * hs);
          ctx.lineTo(e.x - Math.cos(ang + 0.45) * hs, e.y - Math.sin(ang + 0.45) * hs);
          ctx.closePath();
          ctx.fillStyle = '#f87171'; ctx.fill();
        }
        ctx.restore();
      }

      // 4. 据点白圈 + 红/绿争夺条 + 黄色拉锯耐久条
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      for (const sp of this.strongpoints) {
        const p = renderer.worldToScreen(sp.x, sp.y);
        const isT1 = sp.tier === 'tier1';
        const isT2 = sp.tier === 'tier2';
        const isHub = isT1 || isT2;
        const r = isT1 ? Math.max(7.0, 9.5 * Math.sqrt(z / 0.14))
          : (isT2 ? Math.max(5.0, 7.0 * Math.sqrt(z / 0.14)) : Math.max(3.2, 4.5 * Math.sqrt(z / 0.14)));
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 1.8, 0, Math.PI * 2);
        ctx.fillStyle = sp.ruined ? '#451a03' : '#0f172a'; ctx.fill();
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = sp.ruined ? '#78716c' : '#f8fafc'; ctx.fill();
        ctx.strokeStyle = sp.ruined ? '#f97316' : (sp.owner === 'def' ? '#2563eb' : '#dc2626');
        ctx.lineWidth = 1.8; ctx.stroke();

        if (sp.contested || sp.durability < sp.maxDurability || sp.ruined) {
          const bw = isHub ? 44 : 34;
          const bx = p.x - bw * 0.5, by = p.y + r + 4;
          const atkFrac = Math.max(0, Math.min(1, 1 - sp.advantage));
          ctx.fillStyle = '#0f172a'; ctx.fillRect(bx - 1, by - 1, bw + 2, 6);
          ctx.fillStyle = '#ef4444'; ctx.fillRect(bx, by, bw * atkFrac, 4);
          ctx.fillStyle = '#22c55e'; ctx.fillRect(bx + bw * atkFrac, by, bw * (1 - atkFrac), 4);
          const durFrac = Math.max(0, Math.min(1, sp.durability / Math.max(1, sp.maxDurability)));
          ctx.fillStyle = '#0f172a'; ctx.fillRect(bx - 1, by + 6, bw + 2, 5);
          ctx.fillStyle = sp.ruined ? '#78716c' : '#facc15'; ctx.fillRect(bx, by + 7, bw * durFrac, 3);
        }

        if (isT1 || (isT2 && z >= 0.085) || z >= 0.17) {
          ctx.font = isT1 ? '700 12px "Microsoft YaHei", sans-serif' : (isT2 ? '700 10.5px "Microsoft YaHei", sans-serif' : '600 9.5px "Microsoft YaHei", sans-serif');
          const lvTag = sp.nuked ? '[核毁]' : (sp.ruined ? '[废墟]' : `[Lv.${sp.bunkerLevel}]`);
          const supIcon = (sp.owner === 'def' && sp.supplyType === 'rail') ? '🚂' : '';
          const tag = `${supIcon}${sp.label}${lvTag}${sp.frozen && !sp.ruined ? '冻' : (!sp.supplied && !sp.ruined ? '围' : '')}`;
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)'; ctx.lineWidth = 2.8; ctx.strokeText(tag, p.x, p.y - r - 3);
          ctx.fillStyle = sp.ruined ? '#fdba74' : (sp.frozen ? '#fca5a5' : (!sp.supplied ? '#fde047' : '#f8fafc'));
          ctx.fillText(tag, p.x, p.y - r - 3);
        }
      }
      ctx.restore();

      // 5. 双级物理尺度 LOD（LOD 0 班小圆点 ↔ LOD 1 0.55m 单兵小圆点）
      const isMicroLOD = z >= 0.85;
      ctx.save();
      for (const u of this.squads) {
        if (u.hp <= 0) continue;
        const fillC = u.posture === 'logistics' ? '#f59e0b' : (u.side === 'def' ? '#2563eb' : '#dc2626');
        if (!isMicroLOD) {
          const p = renderer.worldToScreen(u.x, u.y);
          const r = u.posture === 'logistics' ? 3.2 : (u.heavy ? 4.8 : 3.8);
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fillStyle = fillC; ctx.fill();
          ctx.strokeStyle = u.inCombat ? '#fde047' : '#0f172a'; ctx.lineWidth = u.inCombat ? 1.5 : 1.0; ctx.stroke();
          if (u.heavy) {
            ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.45, 0, Math.PI * 2);
            ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 1.0; ctx.stroke();
          }
        } else {
          const cosH = Math.cos(u.heading || 0), sinH = Math.sin(u.heading || 0);
          const soldierRpx = Math.max(1.3, (this.soldierDiameterM * 0.5) * z);
          const offs = u.soldierOffsets || [];
          const alive = Math.min(u.men, offs.length);
          ctx.fillStyle = fillC;
          ctx.strokeStyle = u.inCombat ? '#fde047' : '#0f172a';
          ctx.lineWidth = Math.max(0.6, soldierRpx * 0.25);
          for (let m = 0; m < alive; m++) {
            const wx = u.x + offs[m].ox * cosH - offs[m].oy * sinH;
            const wy = u.y + offs[m].ox * sinH + offs[m].oy * cosH;
            const sp = renderer.worldToScreen(wx, wy);
            ctx.beginPath(); ctx.arc(sp.x, sp.y, soldierRpx, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          }
        }
      }
      ctx.restore();

      // 和平期「🗺 势力范围」视图顶部轻量信息条
      if (!this.active && this.showTerritoryView) {
        const W = renderer.canvas.width / (renderer.dpr || 1);
        const areaKm2 = ((this.stats.defCells || 0) * (this.cellM * this.cellM)) / 1e6;
        const t1 = this.strongpoints.filter((s) => s.tier === 'tier1').length;
        const t2 = this.strongpoints.filter((s) => s.tier === 'tier2').length;
        const t3 = this.strongpoints.filter((s) => s.tier === 'tier3').length;
        const barW = Math.min(430, W - 24);
        const bx = (W - barW) * 0.5, by = 12;
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        ctx.fillRect(bx, by, barW, 28);
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, by, barW, 28);
        ctx.font = '700 12px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#bfdbfe';
        ctx.fillText(`🗺 城市势力范围 · 控制面积 ${areaKm2.toFixed(1)} km² · 据点 ${this.strongpoints.length}座 (核${t1}/枢${t2}/区${t3})`, bx + barW * 0.5, by + 14);
        ctx.restore();
      }
    }
  }

  window.UrbanWarfareManager = UrbanWarfareManager;
})();
