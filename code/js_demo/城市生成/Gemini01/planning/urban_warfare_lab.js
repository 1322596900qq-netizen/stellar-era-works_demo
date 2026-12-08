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
      this.defPolys = [];        // Chaikin 平滑后的守军全图/非城市(含海域)浅蓝领地轮廓
      this.defUrbanPolys = [];   // Chaikin 平滑后的守军城市深蓝领地轮廓
      this.atkPolys = [];        // Chaikin 平滑后的攻军全图/非城市(含海域)浅红领地轮廓
      this.atkUrbanPolys = [];   // Chaikin 平滑后的攻军城市深红领地轮廓
      this.encPolys = [];
      this.encDefPolys = [];
      this.encAtkPolys = [];        // 兼容字段
      this.encDefPolys = [];     // v9.46.0 蓝方被包围孤岛（黑蓝）
      this.encAtkPolys = [];     // v9.46.0 红方被包围孤岛（黑红）
      this.frontlinePolys = [];  // Chaikin 平滑后的圆润攻防战线曲线（含陆战与海战战线）
      this.frontlineSegs = [];   // 兼容统计
      this.landingArrows = [];   // 海港两栖登陆箭头（海上集结点 → 滩头/港口）
      this.landingTargets = [];  // 海港登陆目标滩头列表
      this.seaLaunchPoints = []; // 攻方舰队与登陆波次海上集结点
      this.mirrorMode = false;   // v9.43.0 镜像对战模式：地图水平扩张一倍，东西双城隔海相望、对等出兵征战
      this.mirrorFlipWest = false; // v9.44.0 自动对齐海湾朝向：保证两城海港面对中央海峡
      this.mirrorShiftX = 5600;
      this.straitHalfM = 1050;   // 中央海峡半宽（约 2.1km 宽海峡）
      this.gridDim = 160;
      this.gridDimX = 160;
      this.gridDimY = 160;
      this.gridHalf = 5600;
      this.gridHalfX = 5600;
      this.gridHalfY = 5600;
      this.cellM = 70;
      this.landMask = null;
      this.urbanMask = null;     // Uint8Array(160*160): 1 = 城市区域, 0 = 非城市陆地或海域
      this.totalDefMenEver = 0;
      this.totalAtkMenEver = 0;
      this.cumDefLosses = 0;
      this.cumAtkLosses = 0;
      this.telemetryHistory = [];
      this.aircraft = [];
      this.airTraces = []; // 空战曳光弹与轰炸航迹
      this.navalSupremacy = { def: 0.5, atk: 0.5 };
      this.airSupremacy = { def: 0.5, atk: 0.5 };
      this._paradropCd = { def: 8, atk: 8 };
      this._airliftCd = { def: 10, atk: 10 };
      this._transportSpawnCd = { def: 4, atk: 4 };
      this._transportReserve = { def: 28, atk: 28 };
      this.frontlineSlots = [];
      this.navStratValue = null;
      this.mobilizationPool = { def: 54, atk: 48 };
      this.conscripted = { def: 0, atk: 0 };
      this.doctrineMode = { def: 'balanced', atk: 'balanced' }; // [{ tick, defRemainPct, atkRemainPct, defLosses, atkLosses, lossRatio }]
      this.frontlineSlots = [];   // v9.41 沿战线等距采样的填线锚点
      this.navStratValue = null;  // v9.41 80×80 战略价值场（港口/铁路/跨海桥/高速/主城）
      this.mobilizationPool = { def: 54, atk: 48 };
      this.conscripted = { def: 0, atk: 0 };
      this.doctrineMode = { def: 'balanced', atk: 'balanced' }; // 'balanced' | 'mop_up' | 'emergency'
      // v9.42.0 阵营代差模式：我方(蓝)现代装甲+装甲运兵补给 vs 对方(红)原始步兵+马车补给
      this.techAsymmetry = 'def_armor_vs_atk_wagon'; // 'def_armor_vs_atk_wagon' | 'atk_armor_vs_def_wagon' | 'balanced'
      this.bridgeMask = null;
      this.bridgeSegs = [];
      this.navRegionId = null;
      this._roadPathCache = new Map();    // Uint8Array(160*160): 1 = 跨海大桥/高速/主干桥面（允许涉水通行）
      this.navDim = 80;          // A* 导航网格
      this.navDimX = 80;
      this.navDimY = 80;
      this.navCellM = 140;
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

    _detectMirrorOrientation() {
      const bf = this.field && this.field.terrain && this.field.terrain.bayField;
      if (!bf || !bf.active || !bf.waterMask) { this.mirrorFlipWest = false; return; }
      let sumX = 0, cnt = 0;
      const dim = bf.dim || 160, half = bf.half || 5600, cell = (half * 2) / dim;
      for (let gy = 0; gy < dim; gy += 2) {
        for (let gx = 0; gx < dim; gx += 2) {
          if (bf.waterMask[gy * dim + gx] >= 1) {
            sumX += (-half + (gx + 0.5) * cell);
            cnt++;
          }
        }
      }
      // 若原图海湾在西侧(meanX < 0)，则西城水平翻转使海面朝东面对海峡、东城不翻转使海面朝西面对海峡！
      this.mirrorFlipWest = (cnt > 20 && (sumX / cnt) < 0);
    }

    _localToMirrorWestX(lx) {
      return this.mirrorFlipWest ? (-this.mirrorShiftX - lx) : (lx - this.mirrorShiftX);
    }

    _localToMirrorEastX(lx) {
      return -this._localToMirrorWestX(lx);
    }

    _configureGridDimensions() {
      this._detectMirrorOrientation();
      if (this.mirrorMode) {
        this.gridDimX = 224;
        this.gridDimY = 112;
        this.gridDim = 224;
        this.gridHalfX = 11200;
        this.gridHalfY = 5600;
        this.gridHalf = 11200;
        this.cellM = 100;
        this.navDimX = 120;
        this.navDimY = 60;
        this.navDim = 120;
        this.navCellM = (this.gridHalfX * 2) / this.navDimX;
      } else {
        this.gridDimX = 160;
        this.gridDimY = 160;
        this.gridDim = 160;
        this.gridHalfX = 5600;
        this.gridHalfY = 5600;
        this.gridHalf = 5600;
        this.cellM = 70;
        this.navDimX = 80;
        this.navDimY = 80;
        this.navDim = 80;
        this.navCellM = 140;
      }
    }

    clear() {
      this._configureGridDimensions();
      this.active = false;
      this.warResult = 'ongoing';
      this.strongpoints = [];
      this.squads = [];
      this.units = this.squads;
      this.defPolys = [];
      this.defUrbanPolys = [];
      this.atkPolys = [];
      this.atkUrbanPolys = [];
      this.encPolys = [];
      this.frontlinePolys = [];
      this.frontlineSegs = [];
      this.landingArrows = [];
      this.landingTargets = [];
      this.seaLaunchPoints = [];
      this.landMask = null;
      this.urbanMask = null;
      this.totalDefMenEver = 0;
      this.totalAtkMenEver = 0;
      this.cumDefLosses = 0;
      this.cumAtkLosses = 0;
      this.telemetryHistory = [];
      this.aircraft = [];
      this.airTraces = []; // 空战曳光弹与轰炸航迹
      this.navalSupremacy = { def: 0.5, atk: 0.5 };
      this.airSupremacy = { def: 0.5, atk: 0.5 };
      this._paradropCd = { def: 8, atk: 8 };
      this._airliftCd = { def: 10, atk: 10 };
      this._transportSpawnCd = { def: 4, atk: 4 };
      this._transportReserve = { def: 28, atk: 28 };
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
      const gx = Math.floor((x + this.gridHalfX) / this.cellM);
      const gy = Math.floor((y + this.gridHalfY) / this.cellM);
      if (gx < 0 || gx >= this.gridDimX || gy < 0 || gy >= this.gridDimY) return -1;
      return gy * this.gridDimX + gx;
    }

    _cellToWorld(gx, gy) {
      return {
        x: -this.gridHalfX + (gx + 0.5) * this.cellM,
        y: -this.gridHalfY + (gy + 0.5) * this.cellM,
      };
    }

    _isLocalWater(lx, ly) {
      const bf = this.field && this.field.terrain && this.field.terrain.bayField;
      if (!bf || !bf.active || !bf._toIdx) return false;
      const bi = bf._toIdx(lx, ly);
      return bi >= 0 && bf.waterMask && bf.waterMask[bi] >= 1;
    }

    _isWater(x, y) {
      if (this.mirrorMode) {
        if (Math.abs(x) < this.straitHalfM) return true;
        const lx = (x < 0)
          ? (this.mirrorFlipWest ? (-this.mirrorShiftX - x) : (x + this.mirrorShiftX))
          : (this.mirrorFlipWest ? (x - this.mirrorShiftX) : (this.mirrorShiftX - x));
        const bf = this.field && this.field.terrain && this.field.terrain.bayField;
        if (!bf || !bf.active || !bf._toIdx) return false;
        const bi = bf._toIdx(lx, y);
        return bi >= 0 && bf.waterMask && bf.waterMask[bi] >= 1;
      }
      const bf = this.field && this.field.terrain && this.field.terrain.bayField;
      if (!bf || !bf.active || !bf._toIdx) return false;
      const bi = bf._toIdx(x, y);
      return bi >= 0 && bf.waterMask && bf.waterMask[bi] >= 1;
    }

    _mirrorToLocalX(x) {
      if (!this.mirrorMode) return x;
      return (x < 0)
        ? (this.mirrorFlipWest ? (-this.mirrorShiftX - x) : (x + this.mirrorShiftX))
        : (this.mirrorFlipWest ? (x - this.mirrorShiftX) : (this.mirrorShiftX - x));
    }

    /** v9.47.0 精确跨海桥面判定：彻底废除 300m 粗格光环，仅距真实桥面中心线 <= 22m 才算在桥上！ */
    _isOnBridge(x, y) {
      const segs = this.bridgeSegs;
      if (!segs || !segs.length) return false;
      const tol = 22;
      const tol2 = tol * tol;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (x < s.minX - tol || x > s.maxX + tol || y < s.minY - tol || y > s.maxY + tol) continue;
        const dx = s.bx - s.ax, dy = s.by - s.ay;
        const l2 = dx * dx + dy * dy;
        let t = l2 > 1e-4 ? (((x - s.ax) * dx + (y - s.ay) * dy) / l2) : 0;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const px = s.ax + t * dx, py = s.ay + t * dy;
        const d2 = (x - px) * (x - px) + (y - py) * (y - py);
        if (d2 <= tol2) return true;
      }
      return false;
    }

    /** 三域通行铁律（陆军域）：海洋是绝对 T_RED 天堑，仅陆地 T_GREEN 或精确 <=22m 桥面可通行！ */
    _canTraverse(x, y) {
      return !this._isWater(x, y) || this._isOnBridge(x, y);
    }

    /** 《寻路v8.0》O(1) 陆地连通域查询 */
    _getRegionId(x, y) {
      if (!this.navRegionId) return 0;
      const ni = this._worldToNav(x, y);
      if (ni < 0) return 0;
      if (this.navRegionId[ni] > 0) return this.navRegionId[ni];
      const ndX = this.navDimX, ndY = this.navDimY;
      const gx = ni % ndX, gy = (ni - gx) / ndX;
      for (let r = 1; r <= 2; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const nx = gx + dx, ny = gy + dy;
            if (nx >= 0 && nx < ndX && ny >= 0 && ny < ndY) {
              const rid = this.navRegionId[ny * ndX + nx];
              if (rid > 0) return rid;
            }
          }
        }
      }
      return 0;
    }

    _worldToNav(x, y) {
      const gx = Math.floor((x + this.gridHalfX) / this.navCellM);
      const gy = Math.floor((y + this.gridHalfY) / this.navCellM);
      if (gx < 0 || gx >= this.navDimX || gy < 0 || gy >= this.navDimY) return -1;
      return gy * this.navDimX + gx;
    }

    _navToWorld(gx, gy) {
      return {
        x: -this.gridHalfX + (gx + 0.5) * this.navCellM,
        y: -this.gridHalfY + (gy + 0.5) * this.navCellM,
      };
    }

    /**
     * 构建 80×80 A* 导航网格与 160×160 桥面掩码：
     * - 陆地可通行（代价 1.0），纯海水不可通行；
     * - 所有已建成的道路与高速公路/跨海大桥强制打通可通行（代价 0.30），让每个班的 A* 自动走桥过海！
     */
    _buildNavGrid(sim) {
      const ndX = this.navDimX, ndY = this.navDimY, nn = ndX * ndY;
      const gdX = this.gridDimX, gdY = this.gridDimY, gn = gdX * gdY;
      this.navPassable = new Uint8Array(nn);
      this.navBaseCost = new Float32Array(nn);
      this.navCrowd = new Float32Array(nn);
      this.roadSupplyMask = new Uint8Array(nn);
      this.railSupplyMask = new Uint8Array(nn);
      this.navSupplyLevel = new Uint8Array(nn);
      this.bridgeMask = new Uint8Array(gn);
      this.navBaseCost.fill(1.0);

      for (let gy = 0; gy < ndY; gy++) {
        for (let gx = 0; gx < ndX; gx++) {
          const wp = this._navToWorld(gx, gy);
          if (!this._isWater(wp.x, wp.y)) this.navPassable[gy * ndX + gx] = 1;
        }
      }

      this._simRef = sim;
      this.bridgeSegs = [];
      this._roadPathCache = new Map();
      const bridgePortals = [];
      if (sim && sim.roadGraph && (!sim.roadGraph.nodes || sim.roadGraph.nodes.length === 0)) {
        sim.roadGraph.buildFromSim(sim);
      }

      const markRawSeg = (ax, ay, bx, by, costVal) => {
        if (this.mirrorMode && (Math.abs(ax) < this.straitHalfM || Math.abs(bx) < this.straitHalfM)) return;
        const d = Math.hypot(bx - ax, by - ay);
        const midX = (ax + bx) * 0.5, midY = (ay + by) * 0.5;
        const touchesWater = this._isWater(ax, ay) || this._isWater(bx, by) || this._isWater(midX, midY);
        if (touchesWater && d > 1) {
          this.bridgeSegs.push({
            ax, ay, bx, by,
            minX: Math.min(ax, bx), maxX: Math.max(ax, bx),
            minY: Math.min(ay, by), maxY: Math.max(ay, by),
          });
          const niA = this._worldToNav(ax, ay), niB = this._worldToNav(bx, by);
          if (niA >= 0 && niB >= 0 && niA !== niB) bridgePortals.push([niA, niB]);
        }
        const steps = Math.max(2, Math.ceil(d / 55));
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
          if (this.mirrorMode && Math.abs(x) < this.straitHalfM) continue;
          const ni = this._worldToNav(x, y);
          if (ni >= 0) {
            this.roadSupplyMask[ni] = 1;
            // 仅在陆地格降低路阻；纯海水格保持 T_RED(navPassable=0)，过海必须走 UnifiedRoadGraph 桥面隧道！
            if (!this._isWater(x, y)) {
              this.navPassable[ni] = 1;
              if (costVal < this.navBaseCost[ni]) this.navBaseCost[ni] = costVal;
            }
          }
        }
      };

      const markRoadSegment = (ax, ay, bx, by, costVal) => {
        if (this.mirrorMode) {
          markRawSeg(this._localToMirrorWestX(ax), ay, this._localToMirrorWestX(bx), by, costVal);
          markRawSeg(this._localToMirrorEastX(ax), ay, this._localToMirrorEastX(bx), by, costVal);
        } else {
          markRawSeg(ax, ay, bx, by, costVal);
        }
      };

      const segs = (sim && sim.plannedSegments) ? sim.plannedSegments : [];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || s.state !== 'built' || !s.a || !s.b) continue;
        markRoadSegment(s.a.x, s.a.y, s.b.x, s.b.y, s.tier === 'major' ? 0.35 : 0.48);
      }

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

      const markRail = (ax, ay, bx, by) => {
        const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 55));
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
          if (this.mirrorMode && Math.abs(x) < this.straitHalfM) continue;
          const ni = this._worldToNav(x, y);
          if (ni >= 0) { this.railSupplyMask[ni] = 1; this.roadSupplyMask[ni] = 1; }
        }
      };
      const railLines = (sim && sim.railNet && sim.railNet.lines) ? sim.railNet.lines : [];
      for (const rl of railLines) {
        if (!rl || rl.destroyed || (rl.buildProgress !== undefined && rl.buildProgress < 0.95)) continue;
        const pts = rl.pts || [];
        for (let i = 0; i < pts.length - 1; i++) {
          const ax = pts[i].x, ay = pts[i].y, bx = pts[i + 1].x, by = pts[i + 1].y;
          if (this.mirrorMode) {
            markRail(this._localToMirrorWestX(ax), ay, this._localToMirrorWestX(bx), by);
            markRail(this._localToMirrorEastX(ax), ay, this._localToMirrorEastX(bx), by);
          } else {
            markRail(ax, ay, bx, by);
          }
        }
      }

      const craters = (this.field && this.field.terrain && this.field.terrain.craters) ? this.field.terrain.craters : [];
      for (const cr of craters) {
        const rad = (cr.craterR || 200) + 30;
        const r2 = rad * rad;
        for (let gy = 0; gy < ndY; gy++) {
          for (let gx = 0; gx < ndX; gx++) {
            const wp = this._navToWorld(gx, gy);
            if ((wp.x - cr.x) ** 2 + (wp.y - cr.y) ** 2 <= r2) {
              const ni = gy * ndX + gx;
              this.navPassable[ni] = 0;
              this.roadSupplyMask[ni] = 0;
              this.railSupplyMask[ni] = 0;
            }
          }
        }
      }

      // v9.47.0 《寻路v8.0》全局陆地连通域 ID（T_GREEN 陆地 + 完好跨海大桥隧道；纯海洋为 T_RED=0）
      this.navRegionId = new Int32Array(nn);
      const portalAdj = new Map();
      for (const [a, b] of bridgePortals) {
        if (!portalAdj.has(a)) portalAdj.set(a, []);
        if (!portalAdj.has(b)) portalAdj.set(b, []);
        portalAdj.get(a).push(b);
        portalAdj.get(b).push(a);
      }
      let nextRid = 1;
      const q = new Int32Array(nn);
      for (let i = 0; i < nn; i++) {
        if (!this.navPassable[i] || this.navRegionId[i] !== 0) continue;
        const rid = nextRid++;
        let head = 0, tail = 0;
        this.navRegionId[i] = rid;
        q[tail++] = i;
        while (head < tail) {
          const cur = q[head++];
          const cx = cur % ndX, cy = (cur - cx) / ndX;
          if (cx > 0 && this.navPassable[cur - 1] && !this.navRegionId[cur - 1]) { this.navRegionId[cur - 1] = rid; q[tail++] = cur - 1; }
          if (cx < ndX - 1 && this.navPassable[cur + 1] && !this.navRegionId[cur + 1]) { this.navRegionId[cur + 1] = rid; q[tail++] = cur + 1; }
          if (cy > 0 && this.navPassable[cur - ndX] && !this.navRegionId[cur - ndX]) { this.navRegionId[cur - ndX] = rid; q[tail++] = cur - ndX; }
          if (cy < ndY - 1 && this.navPassable[cur + ndX] && !this.navRegionId[cur + ndX]) { this.navRegionId[cur + ndX] = rid; q[tail++] = cur + ndX; }
          const pLinks = portalAdj.get(cur);
          if (pLinks) {
            for (let p = 0; p < pLinks.length; p++) {
              const nb = pLinks[p];
              if (!this.navRegionId[nb]) { this.navRegionId[nb] = rid; q[tail++] = nb; }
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
      const ndX = this.navDimX, ndY = this.navDimY, nn = ndX * ndY;
      const sl = this.navSupplyLevel;
      sl.fill(0);

      const isOwnedNav = (ni, sideVal) => {
        const gx = ni % ndX, gy = (ni - gx) / ndX;
        const wp = this._navToWorld(gx, gy);
        const ci = this._worldToCell(wp.x, wp.y);
        return ci >= 0 && this.ownerGrid && this.ownerGrid[ci] === sideVal;
      };

      const runSideSupply = (sideStr, sideVal) => {
        const rq = [];
        for (const sp of this.strongpoints) {
          if (sp.owner !== sideStr || sp.nuked) continue;
          if (sp.kind === 'hq' || sp.kind === 'rail_hub' || sp.kind === 'port_hub') {
            const ni = this._worldToNav(sp.x, sp.y);
            if (ni >= 0 && this.railSupplyMask[ni] && isOwnedNav(ni, sideVal)) {
              sl[ni] = 2; rq.push(ni);
            }
          }
        }
        for (let qi = 0; qi < rq.length; qi++) {
          const cur = rq[qi], cx = cur % ndX, cy = (cur - cx) / ndX;
          const nbs = [cur - 1, cur + 1, cur - ndX, cur + ndX];
          for (const nb of nbs) {
            if (nb < 0 || nb >= nn || sl[nb] >= 2) continue;
            const nx = nb % ndX, ny = (nb - nx) / ndX;
            if (Math.abs(nx - cx) + Math.abs(ny - cy) !== 1) continue;
            if (this.railSupplyMask[nb] && isOwnedNav(nb, sideVal)) {
              sl[nb] = 2; rq.push(nb);
            }
          }
        }

        const q = [];
        for (const sp of this.strongpoints) {
          if (sp.owner !== sideStr || !sp.isSupplyHub || sp.nuked) continue;
          const ni = this._worldToNav(sp.x, sp.y);
          if (ni >= 0 && isOwnedNav(ni, sideVal)) {
            const hx = ni % ndX, hy = (ni - hx) / ndX;
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                const nx = hx + dx, ny = hy + dy;
                if (nx >= 0 && nx < ndX && ny >= 0 && ny < ndY) {
                  const nb = ny * ndX + nx;
                  if (isOwnedNav(nb, sideVal) && sl[nb] < 1) { sl[nb] = 1; q.push(nb); }
                }
              }
            }
          }
        }
        for (let qi = 0; qi < q.length; qi++) {
          const cur = q[qi], cx = cur % ndX, cy = (cur - cx) / ndX;
          const nbs = [cur - 1, cur + 1, cur - ndX, cur + ndX];
          for (const nb of nbs) {
            if (nb < 0 || nb >= nn || sl[nb] >= 1) continue;
            const nx = nb % ndX, ny = (nb - nx) / ndX;
            if (Math.abs(nx - cx) + Math.abs(ny - cy) !== 1) continue;
            if (this.roadSupplyMask[nb] && isOwnedNav(nb, sideVal)) {
              sl[nb] = 1; q.push(nb);
            }
          }
        }
      };

      runSideSupply('def', 1);
      if (this.mirrorMode) runSideSupply('atk', -1);

      for (const sp of this.strongpoints) {
        if (!this.mirrorMode && sp.owner === 'atk') { sp.supplyType = 'road'; sp.supplied = true; continue; }
        if (sp.nuked) { sp.supplyType = 'none'; sp.supplied = false; continue; }
        const ni = this._worldToNav(sp.x, sp.y);
        let bestLv = (ni >= 0) ? sl[ni] : 0;
        if (ni >= 0) {
          const gx = ni % ndX, gy = (ni - gx) / ndX;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = gx + dx, ny = gy + dy;
              if (nx >= 0 && nx < ndX && ny >= 0 && ny < ndY) {
                const lv = sl[ny * ndX + nx];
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
    /**
     * v9.47.0 陆军统一混合寻路（《寻路v8.0》）：
     * 1) O(1) 连通域 regionId 秒判：隔海无桥直接返回 null，严禁士兵跳海！
     * 2) 优先走 UnifiedRoadGraph 道路/跨海大桥“跨维度隧道”，返回精确折线中心点（贴桥面 0 偏差）！
     * 3) 无路荒野才回落至纯 T_GREEN 陆地 A*（海洋为绝对 T_RED 天堑）。
     */
    _findLandPathUnified(sx, sy, tx, ty) {
      if (this.mirrorMode && ((sx < 0) !== (tx < 0))) return null; // 海峡天堑，陆军不可徒步跨海
      const rS = this._getRegionId(sx, sy);
      const rT = this._getRegionId(tx, ty);
      if (rS > 0 && rT > 0 && rS !== rT) return null; // O(1) 天堑阻断！

      const cKey = `${Math.round(sx / 120)},${Math.round(sy / 120)}>${Math.round(tx / 120)},${Math.round(ty / 120)}`;
      if (this._roadPathCache && this._roadPathCache.has(cKey)) {
        const cached = this._roadPathCache.get(cKey);
        return cached ? cached.map((pt) => ({ x: pt.x, y: pt.y })) : null;
      }

      const sim = this._simRef;
      if (sim && sim.roadGraph && sim.roadGraph.nodes && sim.roadGraph.nodes.length > 0) {
        const lsx = this._mirrorToLocalX(sx), ltx = this._mirrorToLocalX(tx);
        const res = sim.roadGraph.findPath({ x: lsx, y: sy }, { x: ltx, y: ty });
        if (res && res.found && res.segments && res.segments.length > 0) {
          const isWest = sx < 0;
          const mapX = (lx) => this.mirrorMode ? (isWest ? this._localToMirrorWestX(lx) : this._localToMirrorEastX(lx)) : lx;
          const pts = [];
          for (let i = 0; i < res.segments.length; i++) {
            const seg = res.segments[i];
            const px = mapX(seg.b.x), py = seg.b.y;
            if (!pts.length || Math.hypot(px - pts[pts.length - 1].x, py - pts[pts.length - 1].y) > 28) {
              pts.push({ x: px, y: py });
            }
          }
          if (Math.hypot(tx - (pts.length ? pts[pts.length - 1].x : sx), ty - (pts.length ? pts[pts.length - 1].y : sy)) < 480 && !this._isWater(tx, ty)) {
            pts.push({ x: tx, y: ty });
          }
          if (pts.length) {
            this.astarStats.roadPathsUsed = (this.astarStats.roadPathsUsed || 0) + 1;
            if (this._roadPathCache.size > 600) this._roadPathCache.clear();
            this._roadPathCache.set(cKey, pts);
            return pts.map((pt) => ({ x: pt.x, y: pt.y }));
          }
        }
      }
      const gridPath = this._findPathAStar(sx, sy, tx, ty);
      if (this._roadPathCache.size > 600) this._roadPathCache.clear();
      this._roadPathCache.set(cKey, gridPath);
      return gridPath ? gridPath.map((pt) => ({ x: pt.x, y: pt.y })) : null;
    }

    _findPathAStar(sx, sy, tx, ty) {
      if (!this.navPassable) return null;
      const dimX = this.navDimX, dimY = this.navDimY, n = dimX * dimY;
      const startIdx = this._worldToNav(sx, sy);
      const goalIdx = this._worldToNav(tx, ty);
      if (startIdx < 0 || goalIdx < 0 || startIdx === goalIdx) return null;

      const gxT = goalIdx % dimX, gyT = (goalIdx - gxT) / dimX;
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
        const cx = cur % dimX, cy = (cur - cx) / dimX;
        const curG = gScore[cur];

        for (let k = 0; k < 8; k++) {
          const nx = cx + dirs[k][0], ny = cy + dirs[k][1];
          if (nx < 0 || nx >= dimX || ny < 0 || ny >= dimY) continue;
          const ni = ny * dimX + nx;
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
        const cx = c % dimX, cy = (c - cx) / dimX;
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

    _paintDisk(wx, wy, radM, val, domain = 'land') {
      if (!this.ownerGrid || !this.landMask) return;
      const dimX = this.gridDimX, dimY = this.gridDimY;
      const cr = Math.ceil(radM / this.cellM);
      const gx0 = Math.floor((wx + this.gridHalfX) / this.cellM);
      const gy0 = Math.floor((wy + this.gridHalfY) / this.cellM);
      const r2 = radM * radM;
      for (let dy = -cr; dy <= cr; dy++) {
        const gy = gy0 + dy;
        if (gy < 0 || gy >= dimY) continue;
        for (let dx = -cr; dx <= cr; dx++) {
          const gx = gx0 + dx;
          if (gx < 0 || gx >= dimX) continue;
          const idx = gy * dimX + gx;
          const isLand = this.landMask[idx] === 1;
          if (domain === 'land' && !isLand) continue;
          if (domain === 'naval' && isLand) continue;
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

    _paintUrbanDisk(wx, wy, radM) {
      if (!this.urbanMask || !this.landMask) return;
      const dimX = this.gridDimX, dimY = this.gridDimY;
      const cr = Math.ceil(radM / this.cellM);
      const gx0 = Math.floor((wx + this.gridHalfX) / this.cellM);
      const gy0 = Math.floor((wy + this.gridHalfY) / this.cellM);
      const r2 = radM * radM;
      for (let dy = -cr; dy <= cr; dy++) {
        const gy = gy0 + dy;
        if (gy < 0 || gy >= dimY) continue;
        for (let dx = -cr; dx <= cr; dx++) {
          const gx = gx0 + dx;
          if (gx < 0 || gx >= dimX) continue;
          const idx = gy * dimX + gx;
          if (!this.landMask[idx]) continue; // 海域永不属于城市区域
          const wp = this._cellToWorld(gx, gy);
          if ((wp.x - wx) ** 2 + (wp.y - wy) ** 2 <= r2) {
            this.urbanMask[idx] = 1;
          }
        }
      }
    }

    /**
     * 核心几何引擎：Marching Squares 亚像素提取 + 折线串链 + 2 轮 Chaikin 切角细分。
     * 将任意离散标量场转化为 100% 圆润流畅、绝无正方格锯齿也绝不臃肿吹泡的战略级曲线/多边形！
     */
    _extractSmoothContours(scalarField, threshold, chaikinIters = 2, maskFilter = null) {
      const dimX = this.gridDimX, dimY = this.gridDimY;
      const halfX = this.gridHalfX, halfY = this.gridHalfY, cell = this.cellM;
      const segs = [];
      const interp = (v1, v2) => {
        const d = v1 - v2;
        if (Math.abs(d) < 1e-6) return 0.5;
        return Math.max(0.05, Math.min(0.95, (v1 - threshold) / d));
      };

      for (let gy = 0; gy < dimY - 1; gy++) {
        for (let gx = 0; gx < dimX - 1; gx++) {
          const i00 = gy * dimX + gx, i10 = i00 + 1, i01 = i00 + dimX, i11 = i01 + 1;
          if (maskFilter && !maskFilter(i00, i10, i01, i11)) continue;
          const v00 = scalarField[i00], v10 = scalarField[i10], v11 = scalarField[i11], v01 = scalarField[i01];
          const m = (v00 >= threshold ? 1 : 0) | (v10 >= threshold ? 2 : 0) | (v11 >= threshold ? 4 : 0) | (v01 >= threshold ? 8 : 0);
          if (m === 0 || m === 15) continue;
          const x0 = -halfX + (gx + 0.5) * cell, y0 = -halfY + (gy + 0.5) * cell;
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
      const dimX = this.gridDimX, dimY = this.gridDimY, n = dimX * dimY;
      const dst = new Float32Array(n);
      for (let gy = 1; gy < dimY - 1; gy++) {
        for (let gx = 1; gx < dimX - 1; gx++) {
          const i = gy * dimX + gx;
          dst[i] = (src[i] * 4 + (src[i - 1] + src[i + 1] + src[i - dimX] + src[i + dimX]) * 2
            + src[i - dimX - 1] + src[i - dimX + 1] + src[i + dimX - 1] + src[i + dimX + 1]) / 16;
        }
      }
      return dst;
    }

    _initTerritoryGrids(sim) {
      const dimX = this.gridDimX, dimY = this.gridDimY, n = dimX * dimY;
      this.landMask = new Uint8Array(n);
      this.urbanMask = new Uint8Array(n);
      this.ownerGrid = new Int8Array(n);
      this.encircledGrid = new Uint8Array(n);
      for (let gy = 0; gy < dimY; gy++) {
        for (let gx = 0; gx < dimX; gx++) {
          const wp = this._cellToWorld(gx, gy);
          const idx = gy * dimX + gx;
          if (!this._isWater(wp.x, wp.y)) this.landMask[idx] = 1;
          if (this.mirrorMode) {
            this.ownerGrid[idx] = (wp.x < 0) ? 1 : -1;
          } else {
            this.ownerGrid[idx] = 1;
          }
        }
      }
      const segs = (sim && sim.plannedSegments) ? sim.plannedSegments : [];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || s.state !== 'built' || !s.a || !s.b) continue;
        const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
        const rad = s.tier === 'major' ? 215 : 165;
        if (this.mirrorMode) {
          this._paintUrbanDisk(this._localToMirrorWestX(mx), my, rad);
          this._paintUrbanDisk(this._localToMirrorEastX(mx), my, rad);
        } else {
          this._paintUrbanDisk(mx, my, rad);
        }
      }

      for (const sp of this.strongpoints) {
        this._paintUrbanDisk(sp.x, sp.y, sp.kind === 'hq' ? 300 : 230);
      }

      const outside = new Uint8Array(n);
      const q = [];
      const trySeed = (idx) => {
        if (!outside[idx] && this.urbanMask[idx] === 0) {
          outside[idx] = 1;
          q.push(idx);
        }
      };
      for (let gx = 0; gx < dimX; gx++) { trySeed(gx); trySeed((dimY - 1) * dimX + gx); }
      for (let gy = 0; gy < dimY; gy++) { trySeed(gy * dimX); trySeed(gy * dimX + (dimX - 1)); }
      for (let qi = 0; qi < q.length; qi++) {
        const cur = q[qi], cx = cur % dimX, cy = (cur - cx) / dimX;
        if (cx > 0) trySeed(cur - 1);
        if (cx < dimX - 1) trySeed(cur + 1);
        if (cy > 0) trySeed(cur - dimX);
        if (cy < dimY - 1) trySeed(cur + dimX);
      }
      let enclosedFilled = 0;
      for (let i = 0; i < n; i++) {
        if (this.landMask[i] === 1 && this.urbanMask[i] === 0 && !outside[i]) {
          this.urbanMask[i] = 1;
          enclosedFilled++;
        }
      }
      this._enclosedInteriorCells = enclosedFilled;
      this._buildNavGrid(sim);
      this._initStrategicPrioritiesAndField();
    }

    /**
     * v9.41.0 P0–P3 战略目标分级与 80×80 战略价值场：
     * - P0(3.5): 登陆港口/滩头、火车站/铁路枢纽、跨海大桥/高速立交咽喉
     * - P1(2.6): 一级城市核心（主城/新区）、工业资源镇
     * - P3(1.0): 普通城区三级据点
     */
    _initStrategicPrioritiesAndField() {
      const ndX = this.navDimX, ndY = this.navDimY, nn = ndX * ndY;
      this.navStratValue = new Float32Array(nn);
      for (const sp of this.strongpoints) {
        const lbl = sp.label || '';
        const isP0 = sp.kind === 'port_hub' || sp.kind === 'rail_hub' || sp.kind === 'bridge_hub' || sp.kind === 'highway_hub'
          || /港|火车|铁路|大桥|立交|桥头/.test(lbl);
        const isP1 = !isP0 && (sp.tier === 'tier1' || sp.kind === 'hq' || sp.kind === 'industrial_hub' || sp.isSupplyHub);
        sp.stratPriority = isP0 ? 0 : (isP1 ? 1 : 3);
        sp.stratWeight = isP0 ? 3.5 : (isP1 ? 2.6 : 1.0);
        const ni = this._worldToNav(sp.x, sp.y);
        if (ni >= 0) {
          const gx0 = ni % ndX, gy0 = (ni - gx0) / ndX;
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              const gx = gx0 + dx, gy = gy0 + dy;
              if (gx < 0 || gx >= ndX || gy < 0 || gy >= ndY) continue;
              const falloff = Math.max(0, 1 - Math.hypot(dx, dy) / 2.8);
              const idx = gy * ndX + gx;
              this.navStratValue[idx] = Math.max(this.navStratValue[idx], sp.stratWeight * falloff);
            }
          }
        }
      }
      if (this.railSupplyMask) {
        for (let i = 0; i < nn; i++) {
          if (this.railSupplyMask[i]) this.navStratValue[i] = Math.max(this.navStratValue[i], 1.6);
        }
      }
      if (this.roadSupplyMask) {
        for (let i = 0; i < nn; i++) {
          if (this.roadSupplyMask[i] && this.navBaseCost && this.navBaseCost[i] <= 0.35) {
            this.navStratValue[i] = Math.max(this.navStratValue[i], 1.1);
          }
        }
      }
    }

    /**
     * v9.41.0 战线等距锚点提取（每 ~240m 采样）+ 缺口/突破口识别
     */
    _buildFrontlineSlots() {
      const slots = [];
      const minSep = 235;
      const polys = this.frontlinePolys || [];
      for (let p = 0; p < polys.length; p++) {
        const pts = polys[p].pts;
        if (!pts || pts.length < 2) continue;
        let acc = minSep * 0.5;
        for (let i = 1; i < pts.length; i++) {
          const ax = pts[i - 1][0], ay = pts[i - 1][1];
          const bx = pts[i][0], by = pts[i][1];
          const segLen = Math.hypot(bx - ax, by - ay);
          acc += segLen;
          if (acc < minSep) continue;
          acc = 0;
          if (this._isWater(bx, by)) continue;
          // v9.47.0 严禁把海岸线当成陆地战线！必须确保锚点两侧均有 T_GREEN 陆地红蓝交锋！
          const ciS = this._worldToCell(bx, by);
          if (ciS < 0 || !this.landMask[ciS]) continue;
          const sgx = ciS % this.gridDimX, sgy = (ciS - sgx) / this.gridDimX;
          let hasLandDef = false, hasLandAtk = false;
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              const nx = sgx + dx, ny = sgy + dy;
              if (nx < 0 || nx >= this.gridDimX || ny < 0 || ny >= this.gridDimY) continue;
              const ni = ny * this.gridDimX + nx;
              if (!this.landMask[ni]) continue;
              if (this.ownerGrid[ni] === 1) hasLandDef = true;
              else if (this.ownerGrid[ni] === -1) hasLandAtk = true;
            }
          }
          if (!hasLandDef || !hasLandAtk) continue;
          let tooClose = false;
          for (let k = 0; k < slots.length; k++) {
            if (Math.hypot(slots[k].x - bx, slots[k].y - by) < 190) { tooClose = true; break; }
          }
          if (tooClose) continue;
          const ni = this._worldToNav(bx, by);
          const sv = (ni >= 0 && this.navStratValue) ? this.navStratValue[ni] : 0.4;
          slots.push({
            x: bx, y: by, stratVal: sv,
            defNear: 0, atkNear: 0,
            assignedDef: 0, assignedAtk: 0,
            isBreachForAtk: false, isBreachForDef: false,
          });
          if (slots.length >= 90) break;
        }
        if (slots.length >= 90) break;
      }
      // 统计每个战线锚点周边 340m 的双方兵力，识别突破口
      for (let i = 0; i < this.squads.length; i++) {
        const u = this.squads[i];
        if (u.hp <= 0 || u.domain !== 'land' || u.posture === 'logistics') continue;
        const pwr = u.strength * (u.hp / 100);
        for (let k = 0; k < slots.length; k++) {
          const s = slots[k];
          const dx = u.x - s.x, dy = u.y - s.y;
          if (dx * dx + dy * dy <= 340 * 340) {
            if (u.side === 'def') s.defNear += pwr;
            else s.atkNear += pwr;
          }
        }
      }
      for (let k = 0; k < slots.length; k++) {
        const s = slots[k];
        s.isBreachForAtk = s.defNear < 0.75 || (s.atkNear > 0.5 && s.defNear / Math.max(0.5, s.atkNear) < 0.40);
        s.isBreachForDef = s.atkNear < 0.75 || (s.defNear > 0.5 && s.atkNear / Math.max(0.5, s.defNear) < 0.40);
      }
      this.frontlineSlots = slots;
    }

    /**
     * v9.41.0 动态兵力四职能再平衡 + 安全后方抽调 + 前线薄弱动态征召 + 优势清剿破僵
     */
    _rebalanceDoctrineAndMobilize() {
      const sps = this.strongpoints;
      const slots = this.frontlineSlots || [];

      // 1. 计算每个据点到最近战线与最近敌军的距离
      for (let i = 0; i < sps.length; i++) {
        const sp = sps[i];
        let minFrontD = Infinity;
        for (let k = 0; k < slots.length; k++) {
          const d = Math.hypot(sp.x - slots[k].x, sp.y - slots[k].y);
          if (d < minFrontD) minFrontD = d;
        }
        let minEnemyD = Infinity;
        for (let j = 0; j < this.squads.length; j++) {
          const u = this.squads[j];
          if (u.hp <= 0 || u.side === sp.owner || u.posture === 'logistics') continue;
          const d = Math.hypot(sp.x - u.x, sp.y - u.y);
          if (d < minEnemyD) minEnemyD = d;
        }
        sp.distToFront = minFrontD;
        sp.distToEnemy = minEnemyD;
        sp.isSafeRear = (minFrontD > 900 && minEnemyD > 720);
      }

      const sides = ['def', 'atk'];
      for (const side of sides) {
        const opp = side === 'def' ? 'atk' : 'def';
        const myLand = this.squads.filter((u) => u.hp > 0 && u.side === side && u.domain === 'land' && u.posture !== 'logistics');
        const oppLand = this.squads.filter((u) => u.hp > 0 && u.side === opp && u.domain === 'land' && u.posture !== 'logistics');
        const mySps = sps.filter((s) => s.owner === side);
        const oppSps = sps.filter((s) => s.owner === opp);

        // 动态征召：前线兵力薄弱且仍握有核心城/补给港时，每 6 回合动态征召 6 个班补充填线与纵深！
        if (this.tickCount > 0 && this.tickCount % 6 === 0 && myLand.length < 44 && this.mobilizationPool[side] >= 6 && mySps.length > 0) {
          const hubs = mySps.filter((s) => s.isSupplyHub || s.stratPriority <= 1);
          const spawnPool = hubs.length ? hubs : mySps;
          const batch = Math.min(6, this.mobilizationPool[side]);
          this.mobilizationPool[side] -= batch;
          this.conscripted[side] += batch;
          for (let b = 0; b < batch; b++) {
            const sp = spawnPool[b % spawnPool.length];
            const id = this._nextId++;
            const maxMen = 8 + (id % 3);
            const heavy = (b === 0) && this._sideHasModernArmor(side);
            const cst = this._makeCombatStats(heavy ? 'armor' : 'infantry', side);
            if (side === 'def') this.totalDefMenEver += maxMen;
            else this.totalAtkMenEver += maxMen;
            this.squads.push({
              id, side, domain: 'land', posture: heavy ? 'spearhead' : 'line', heavy,
              ...cst,
              men: maxMen, maxMen, hp: 100, maxHp: 100, org: 100, maxOrg: 100, rations: 100, maxRations: 100,
              x: sp.x + ((b % 3) - 1) * 35, y: sp.y + (Math.floor(b / 3) - 0.5) * 35,
              heading: 0, assignedSpId: sp.id, targetSpId: null,
              entrench: 0.1, inCombat: false, supplied: true,
              soldierOffsets: this._makeSoldierOffsets(maxMen, id),
            });
          }
        }

        const total = myLand.length;
        if (total === 0) continue;

        const myPower = myLand.reduce((s, u) => s + u.men, 0);
        const oppPower = oppLand.reduce((s, u) => s + u.men, 0);
        // 优势清剿与破僵判定：兵力比 > 1.35 或敌方仅剩 <= 3 座据点，自动解除死守、全军压上清剿！
        const mopUp = (oppSps.length > 0 && oppSps.length <= 3)
          || (myPower > Math.max(120, oppPower * 1.35))
          || (total >= 28 && oppLand.length <= 12);
        const emergencyThin = (slots.length >= 6 && total < slots.length * 1.15);
        this.doctrineMode[side] = mopUp ? 'mop_up' : (emergencyThin ? 'emergency' : 'balanced');

        // v9.47.0 极简外层驻防铁律：内部街区小据点 0 驻军！只守 P0 港口/核心或最外层临近陆战线(<450m)据点（每点最多1班）
        const keyDefenseSps = mySps
          .filter((s) => {
            if (s.kind === 'port_hub' || s.kind === 'hq') return true;
            if (s.stratPriority === 0 && s.distToFront < 650) return true;
            if (s.distToFront < 450 && s.distToEnemy < 650) return true;
            return false;
          })
          .sort((a, b) => (a.stratPriority - b.stratPriority) || (a.distToFront - b.distToFront));

        const garRatio = mopUp ? 0.06 : 0.14;
        const resRatio = mopUp ? 0.03 : 0.09;
        const targetGar = Math.min(keyDefenseSps.length, Math.floor(total * garRatio));
        const targetRes = Math.floor(total * resRatio);

        // 严格兵种职能解耦：只有装甲班(armor)与坦克班(tank)编为突破穿插师(spearhead)；普通步兵 100% 为填线/极简守备！
        let cGar = 0, cRes = 0;
        const assignedSpCounts = new Map();
        const lineUnits = [];

        for (let i = 0; i < myLand.length; i++) {
          const u = myLand[i];
          if (u.unitClass === 'armor' || u.unitClass === 'tank') {
            u.posture = 'spearhead';
            continue;
          }
          if (cGar < targetGar && keyDefenseSps.length > 0) {
            let bestSp = null, bestScore = Infinity;
            for (const sp of keyDefenseSps) {
              const cnt = assignedSpCounts.get(sp.id) || 0;
              const cap = (sp.kind === 'port_hub' || sp.kind === 'hq') ? (mopUp ? 1 : 2) : 1;
              if (cnt >= cap) continue;
              const rU = this._getRegionId(u.x, u.y), rS = this._getRegionId(sp.x, sp.y);
              if (rU > 0 && rS > 0 && rU !== rS) continue;
              const d = Math.hypot(sp.x - u.x, sp.y - u.y) + sp.stratPriority * 180;
              if (d < bestScore) { bestScore = d; bestSp = sp; }
            }
            if (bestSp) {
              u.posture = 'garrison';
              u.assignedSpId = bestSp.id;
              assignedSpCounts.set(bestSp.id, (assignedSpCounts.get(bestSp.id) || 0) + 1);
              cGar++;
              continue;
            }
          }
          if (cRes < targetRes && !mopUp) {
            u.posture = 'reserve';
            cRes++;
            continue;
          }
          u.posture = 'line';
          lineUnits.push(u);
        }

        // 《钢四》式填线师均匀吸附分配：每槽硬上限(1~2班) + 槽位粘性锁死（防止20班扎堆一点或全线乱洗牌！）
        if (slots.length > 0 && lineUnits.length > 0) {
          const slotCap = Math.max(1, Math.min(3, Math.ceil(lineUnits.length / slots.length)));
          const slotAssigned = new Int32Array(slots.length);
          const needAssign = [];
          // Pass 1: 保留已有粘性槽位（未满编且距离合理）
          for (const u of lineUnits) {
            let kept = false;
            if (u.assignedSlotIdx !== undefined && u.assignedSlotIdx >= 0 && u.assignedSlotIdx < slots.length) {
              const s = slots[u.assignedSlotIdx];
              const rU = this._getRegionId(u.x, u.y), rS = this._getRegionId(s.x, s.y);
              if ((rU === 0 || rS === 0 || rU === rS) && slotAssigned[u.assignedSlotIdx] < slotCap && Math.hypot(s.x - u.x, s.y - u.y) < 900) {
                slotAssigned[u.assignedSlotIdx]++;
                kept = true;
              }
            }
            if (!kept) { u.assignedSlotIdx = -1; needAssign.push(u); }
          }
          // Pass 2: 其余填线师均匀补齐空缺槽位（先填 0 人空槽，再填未满槽）
          for (const u of needAssign) {
            const rU = this._getRegionId(u.x, u.y);
            let bestIdx = -1, bestScore = Infinity;
            for (let k = 0; k < slots.length; k++) {
              if (slotAssigned[k] >= slotCap) continue;
              const s = slots[k];
              const rS = this._getRegionId(s.x, s.y);
              if (rU > 0 && rS > 0 && rU !== rS) continue;
              const sc = slotAssigned[k] * 700 + Math.hypot(s.x - u.x, s.y - u.y);
              if (sc < bestScore) { bestScore = sc; bestIdx = k; }
            }
            if (bestIdx >= 0) {
              u.assignedSlotIdx = bestIdx;
              slotAssigned[bestIdx]++;
            }
          }
        }
      }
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
      const addSp = (key, label, kind, tier, x, y, bunkerLevel, isSupplyHub, ruinRadius, minSep = 200) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
        if (this._isLocalWater(x, y)) return false;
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
          if (this._isLocalWater(px, py)) {
            for (let a = 0; a < 12; a++) {
              const ang = (a / 12) * Math.PI * 2;
              if (!this._isLocalWater(px + Math.cos(ang) * 110, py + Math.sin(ang) * 110)) {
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

      // 铁路主干道沿线咽喉据点（每隔 ~650m 设立铁路枢纽节点，避免铁路干线空无守卫）
      if (sim.railNet && sim.railNet.lines) {
        let rNodeAdded = 0;
        for (const rl of sim.railNet.lines) {
          if (!rl || rl.destroyed || !rl.pts || rl.pts.length < 2) continue;
          let acc = 320;
          for (let i = 1; i < rl.pts.length && rNodeAdded < 8; i++) {
            const d = Math.hypot(rl.pts[i].x - rl.pts[i - 1].x, rl.pts[i].y - rl.pts[i - 1].y);
            acc += d;
            if (acc >= 650) {
              acc = 0;
              if (addSp(`rnode_${rNodeAdded}`, `铁道枢纽${rNodeAdded + 1}`, 'rail_hub', 'tier2', rl.pts[i].x, rl.pts[i].y, 5, true, 180, 420)) {
                rNodeAdded++;
              }
            }
          }
        }
      }

      // 高速立交枢纽（最多纳入 8 处关键立交作为二级交通咽喉）
      let icAdded = 0;
      for (const ic of (sim.timedServiceICs || [])) {
        if (icAdded >= 8) break;
        if (addSp(`ic_${icAdded}`, `高速立交${icAdded + 1}`, 'highway_ic', 'tier2', ic.x, ic.y, 5, true, 170, 320)) icAdded++;
      }

      // 跨海大桥桥头堡（扫描已建高速与水岸交点，自动生成二级桥头堡！）
      let brAdded = 0;
      const hwList = sim.timedHighways || [];
      for (const hw of hwList) {
        const pts = hw && (hw.pts || hw.points);
        if (!pts || pts.length < 3) continue;
        for (let i = 1; i < pts.length && brAdded < 6; i++) {
          const wPrev = this._isLocalWater(pts[i - 1].x, pts[i - 1].y);
          const wCur = this._isLocalWater(pts[i].x, pts[i].y);
          if (wPrev !== wCur) {
            const landPt = wPrev ? pts[i] : pts[i - 1];
            if (addSp(`bridge_${brAdded}`, `跨海桥头${brAdded + 1}`, 'bridgehead', 'tier2', landPt.x, landPt.y, 6, true, 175, 320)) brAdded++;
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
        if (t3Count >= 62) break;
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
        if (addSp(`t3_${t3Count}`, lbl, 'street_block', 'tier3', c.x, c.y, lv3, false, 150, 195)) {
          t3Count++;
        }
      }

      // 构建据点邻接图
      for (let i = 0; i < list.length; i++) {
        const sorted = list.map((o, j) => ({ j, d: Math.hypot(o.x - list[i].x, o.y - list[i].y) }))
          .filter((x) => x.j !== i).sort((x, y) => x.d - y.d);
        list[i].neighbors = sorted.slice(0, Math.min(3, sorted.length)).map((x) => x.j);
      }
      if (this.mirrorMode && list.length) {
        const mirrored = [];
        for (const sp of list) {
          const wx = this._localToMirrorWestX(sp.x);
          if (!this._isWater(wx, sp.y)) {
            mirrored.push({ ...sp, id: `W_${sp.id}`, label: `蓝·${sp.label}`, x: wx, owner: 'def', capture: 1.0, advantage: 1.0, frozen: false });
          }
          const ex = this._localToMirrorEastX(sp.x);
          if (!this._isWater(ex, sp.y)) {
            mirrored.push({ ...sp, id: `E_${sp.id}`, label: `红·${sp.label}`, x: ex, owner: 'atk', capture: -1.0, advantage: 0.0, frozen: true });
          }
        }
        this.strongpoints = mirrored;
        return;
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
      let best = null, bestScore = -1;
      for (let dist = 1200; dist <= 2800; dist += 250) {
        for (let a = 0; a < 24; a++) {
          const ang = (a / 24) * Math.PI * 2;
          const sx = x + Math.cos(ang) * dist, sy = y + Math.sin(ang) * dist;
          if (Math.abs(sx) > this.gridHalf - 350 || Math.abs(sy) > this.gridHalf - 350) continue;
          if (!this._isWater(sx, sy)) continue;
          // 确保从出发点到滩头大部分路径在水面上
          let waterHits = 0;
          for (let k = 1; k <= 5; k++) {
            const t = k / 6;
            if (this._isWater(x + (sx - x) * t, y + (sy - y) * t)) waterHits++;
          }
          const score = waterHits * 500 + dist;
          if (score > bestScore) { bestScore = score; best = { x: sx, y: sy }; }
        }
      }
      if (best) return best;
      for (let dist = 500; dist <= 1600; dist += 180) {
        for (let a = 0; a < 16; a++) {
          const ang = (a / 16) * Math.PI * 2;
          const sx = x + Math.cos(ang) * dist, sy = y + Math.sin(ang) * dist;
          if (this._isWater(sx, sy)) return { x: sx, y: sy };
        }
      }
      return { x: x - 1200, y: y + 900 };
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

      let waterCellCnt = 0;
      for (let i = 0; i < this.landMask.length; i++) if (this.landMask[i] === 0) waterCellCnt++;
      const isHarbor = Boolean(this.field && this.field.terrain && this.field.terrain.bayField && this.field.terrain.bayField.active && waterCellCnt > 400);
      this.campaignMode = this.mirrorMode ? 'mirror_duel' : (isHarbor ? 'amphibious_landing' : 'perimeter_encirclement');

      if (this.mirrorMode) {
        const pickSpreadCoast = (pool, maxN) => {
          const picked = [];
          for (const sp of pool) {
            if (picked.every((p) => Math.hypot(p.x - sp.x, p.y - sp.y) >= 520)) {
              picked.push(sp);
              if (picked.length >= maxN) break;
            }
          }
          if (picked.length < Math.min(maxN, pool.length)) {
            for (const sp of pool) {
              if (!picked.includes(sp)) { picked.push(sp); if (picked.length >= maxN) break; }
            }
          }
          return picked;
        };
        const westCoastal = sps.filter((s) => s.owner === 'def').sort((a, b) => ((b.kind === 'port_hub' ? 900 : 0) + b.x) - ((a.kind === 'port_hub' ? 900 : 0) + a.x));
        const eastCoastal = sps.filter((s) => s.owner === 'atk').sort((a, b) => ((b.kind === 'port_hub' ? 900 : 0) - b.x) - ((a.kind === 'port_hub' ? 900 : 0) - a.x));
        const westBeaches = pickSpreadCoast(westCoastal, 6);
        const eastBeaches = pickSpreadCoast(eastCoastal, 6);

        const findNearestPortWater = (homeList, refY) => {
          let best = homeList[0];
          let bestD = Infinity;
          for (const h of homeList) {
            const d = Math.abs(h.y - refY) - (h.kind === 'port_hub' ? 800 : 0);
            if (d < bestD) { bestD = d; best = h; }
          }
          if (!best) return { x: 0, y: refY };
          // 向海峡侧寻找最近的可航行港口水域出航点
          const dirX = best.x < 0 ? 1 : -1;
          for (let step = 140; step <= 1400; step += 120) {
            const wx = best.x + dirX * step;
            if (this._isWater(wx, best.y)) return { x: wx, y: best.y };
          }
          return { x: best.x < 0 ? -920 : 920, y: best.y };
        };
        const blueLaunches = eastBeaches.map((sp) => {
          const orig = findNearestPortWater(westBeaches, sp.y);
          return { x: orig.x, y: orig.y, targetSp: sp };
        });
        const redLaunches = westBeaches.map((sp) => {
          const orig = findNearestPortWater(eastBeaches, sp.y);
          return { x: orig.x, y: orig.y, targetSp: sp };
        });
        this.seaLaunchPoints = [...blueLaunches, ...redLaunches];
        this.landingTargets = [...eastBeaches, ...westBeaches];
        this.landingArrows = [
          ...blueLaunches.map((lp) => {
            const sp = lp.targetSp, mx = (lp.x + sp.x) * 0.5, my = (lp.y + sp.y) * 0.5;
            return { side: 'def', sx: lp.x, sy: lp.y, cx: mx, cy: my - 160, ex: sp.x, ey: sp.y, label: '蓝军东渡' };
          }),
          ...redLaunches.map((lp) => {
            const sp = lp.targetSp, mx = (lp.x + sp.x) * 0.5, my = (lp.y + sp.y) * 0.5;
            return { side: 'atk', sx: lp.x, sy: lp.y, cx: mx, cy: my + 160, ex: sp.x, ey: sp.y, label: '红军西渡' };
          }),
        ];

        this._spawnPureSquadArmy('def', 88);
        this._spawnPureSquadArmy('atk', 88);
        this._spawnNavalFleet('def', 24, blueLaunches);
        this._spawnNavalFleet('atk', 24, redLaunches);
        this._spawnAirForce('def', 5);
        this._spawnAirForce('atk', 5);
        // v9.44.0 严禁士兵直接跳海！必须先由战舰夺取制海权(>=55%)后再派出运输船运兵赴港登陆！
      } else if (isHarbor) {
        // v9.40.0 海战 + 两栖登陆作战：严禁攻方直接上岸！全部陆地据点初始归属守军，攻方从远海集结先打海战夺取制海权，再分波抢滩登陆！
        const coastal = sps.slice(1).filter((sp) => {
          if (sp.kind === 'port_hub') return true;
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2;
            if (this._isWater(sp.x + Math.cos(ang) * 480, sp.y + Math.sin(ang) * 480)) return true;
          }
          return false;
        });
        coastal.sort((a, b) => (b.kind === 'port_hub' ? 1 : 0) - (a.kind === 'port_hub' ? 1 : 0));
        this.landingTargets = coastal.slice(0, Math.min(3, Math.max(2, coastal.length)));
        if (!this.landingTargets.length) this.landingTargets = sps.slice(-2);

        this.seaLaunchPoints = [];
        this.landingArrows = this.landingTargets.map((sp) => {
          const sea = this._findSeaLaunchPoint(sp.x, sp.y);
          this.seaLaunchPoints.push({ x: sea.x, y: sea.y, targetSp: sp });
          // 远海出发海域初始归属攻方（浅红）
          this._paintDisk(sea.x, sea.y, 780, -1, 'naval');
          const mx = (sea.x + sp.x) * 0.5, my = (sea.y + sp.y) * 0.5;
          const dx = sp.x - sea.x, dy = sp.y - sea.y, len = Math.hypot(dx, dy) || 1;
          return { sx: sea.x, sy: sea.y, cx: mx - (dy / len) * 180, cy: my + (dx / len) * 180, ex: sp.x, ey: sp.y, label: '海战抢滩' };
        });

        // 守军：陆军驻守全城 + 海防舰队 + 空军
        this._spawnPureSquadArmy('def', 96);
        this._spawnNavalFleet('def', 18);
        this._spawnAirForce('def', 4);
        // 攻军：远海战舰集群（先夺取制海权 >=55% 后才派出运输船送兵进港登陆！） + 空军
        this._spawnNavalFleet('atk', 30);
        this._spawnAirForce('atk', 5);
      } else {
        // 平原/多中心城市：从 4 个不同象限的外围非城市郊区多向合围推进！
        const hq = sps[0];
        const byDist = sps.slice(1).sort((a, b) => Math.hypot(b.x - hq.x, b.y - hq.y) - Math.hypot(a.x - hq.x, a.y - hq.y));
        const usedQuad = new Set();
        let atkStarts = [];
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
        for (const sp of atkStarts) {
          sp.owner = 'atk';
          sp.capture = -1.0;
          sp.advantage = 0.0;
          sp.frozen = true;
          this._paintDisk(sp.x, sp.y, 380, -1, 'land');
          // 向外延伸一片非城市浅红进攻出发阵地
          const ang = Math.atan2(sp.y - hq.y, sp.x - hq.x);
          this._paintDisk(sp.x + Math.cos(ang) * 650, sp.y + Math.sin(ang) * 650, 680, -1, 'land');
        }
        this._spawnPureSquadArmy('def', 110);
        this._spawnPureSquadArmy('atk', 95);
        this._spawnAirForce('def', 4);
        this._spawnAirForce('atk', 5);
      }

      this._rebuildSmoothBoundariesAndEncirclements();
      this._syncStats(sim, true);
    }

    _sideHasModernArmor(side) {
      if (this.techAsymmetry === 'balanced') return true;
      if (this.techAsymmetry === 'def_armor_vs_atk_wagon') return side === 'def';
      if (this.techAsymmetry === 'atk_armor_vs_def_wagon') return side === 'atk';
      return true;
    }

    _makeCombatStats(unitClass, side) {
      const isModern = this._sideHasModernArmor(side);
      if (unitClass === 'armor') {
        // 快速机动装甲班（矩形图标）：移速极快，专职沿路穿插闪电战
        return {
          unitClass: 'armor',
          attack: 14.5, defense: 12.0, breakthrough: 18.5, armor: 6.5, piercing: 6.5,
          speedBase: 128, strength: 1.65,
        };
      }
      if (unitClass === 'tank') {
        // 重装坦克班（方块+炮筒）：移速明显慢于机动装甲，但重甲+超高破防碾压正面碉堡
        return {
          unitClass: 'tank',
          attack: 21.0, defense: 16.5, breakthrough: 26.0, armor: 12.0, piercing: 11.5,
          speedBase: 68, strength: 2.25,
        };
      }
      if (unitClass === 'supply') {
        // v9.49.0 补给运输队：现代高速装甲补给车(1车一次喂饱15~20个班) vs 中世纪马车(1车喂7~10个班)
        return isModern
          ? { unitClass: 'supply', supplyVehicle: 'apc', attack: 3.5, defense: 6.0, breakthrough: 4.0, armor: 4.5, piercing: 2.0, speedBase: 155, supplyCargo: 1400, strength: 0.35 }
          : { unitClass: 'supply', supplyVehicle: 'wagon', attack: 0.8, defense: 1.8, breakthrough: 0.5, armor: 0.0, piercing: 0.5, speedBase: 64, supplyCargo: 1000, strength: 0.15 };
      }
      // 步兵班：现代机械化/正规步兵 vs 原始轻步兵
      return isModern
        ? { unitClass: 'infantry', attack: 11.0, defense: 13.5, breakthrough: 10.5, armor: 2.0, piercing: 4.5, speedBase: 80, strength: 1.25 }
        : { unitClass: 'infantry', attack: 5.2, defense: 6.0, breakthrough: 3.5, armor: 0.0, piercing: 1.2, speedBase: 62, strength: 0.72 };
    }

    _spawnPureSquadArmy(side, totalSquads) {
      const owned = this.strongpoints.filter((s) => s.owner === side);
      const enemy = this.strongpoints.filter((s) => s.owner !== side);
      if (!owned.length) return;
      const hub = owned.find((s) => s.isSupplyHub) || owned[0];
      const isModern = this._sideHasModernArmor(side);

      const logiCnt = Math.max(4, Math.min(6, Math.round(totalSquads * 0.05)));
      const garCnt = Math.max(owned.length, Math.round(totalSquads * 0.25));
      const frontCnt = Math.max(20, totalSquads - logiCnt - garCnt);

      const addSq = (posture, x, y, spId, targetId = null, fromId = null, forceClass = null) => {
        const id = this._nextId++;
        const maxMen = 8 + (id % 3);
        const isTank = forceClass === 'tank' || (posture === 'frontline' && isModern && (id % 9 === 0));
        const isArmor = !isTank && (forceClass === 'armor' || (posture === 'frontline' && isModern && (id % 5 === 0)));
        const uClass = posture === 'logistics' ? 'supply' : (isTank ? 'tank' : (isArmor ? 'armor' : 'infantry'));
        const st = this._makeCombatStats(uClass, side);
        if (side === 'def') this.totalDefMenEver += maxMen;
        else this.totalAtkMenEver += maxMen;
        this.squads.push({
          id, side, domain: 'land', posture, heavy: isArmor || isTank,
          ...st,
          men: maxMen, maxMen, hp: 100, maxHp: 100,
          org: 100, maxOrg: 100,        // 《钢四》班级黄条：组织度/耐力
          rations: 100, maxRations: 100, // 《钢四》班级随身口粮/补给储备
          x, y, heading: 0, assignedSpId: spId, targetSpId: targetId,
          logiFromId: fromId, logiToId: spId, supplyTargetId: null,
          cargo: st.supplyCargo || 0, logiDir: 1, servedCount: 0,
          entrench: posture === 'garrison' ? 0.5 : 0.08,
          inCombat: false, supplied: true,
          soldierOffsets: this._makeSoldierOffsets(maxMen, id),
        });
      };

      for (let i = 0; i < garCnt; i++) {
        const sp = owned[i % owned.length];
        const ang = i * 2.39996, rad = 55 + ((i * 19) % 70);
        let gx = sp.x + Math.cos(ang) * rad, gy = sp.y + Math.sin(ang) * rad;
        if (!this._canTraverse(gx, gy)) { gx = sp.x; gy = sp.y; }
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

    _spawnNavalFleet(side, count, customLaunches = null) {
      const launches = customLaunches || (this.seaLaunchPoints || []);
      const targets = launches.map((l) => l.targetSp).filter(Boolean);
      if (!launches.length || !targets.length) return;
      for (let i = 0; i < count; i++) {
        const lp = launches[i % launches.length];
        const sp = lp.targetSp;
        const id = this._nextId++;
        const maxMen = 12 + (id % 4); // 舰艇编队官兵编制
        if (side === 'def') this.totalDefMenEver += maxMen;
        else this.totalAtkMenEver += maxMen;
        // 守方海防舰队部署在近海（距滩头 30%~45% 水道），攻方突击舰队部署在远海集结点
        const frac = this.mirrorMode ? (0.72 + ((i * 5) % 18) * 0.01) : (side === 'def' ? (0.30 + ((i * 7) % 18) * 0.01) : (0.85 + ((i * 5) % 15) * 0.01));
        const ang = Math.atan2(lp.y - sp.y, lp.x - sp.x);
        const perp = ang + Math.PI * 0.5;
        const lat = (((i % 7) - 3) * 140);
        let nx = sp.x + (lp.x - sp.x) * frac + Math.cos(perp) * lat;
        let ny = sp.y + (lp.y - sp.y) * frac + Math.sin(perp) * lat;
        if (!this._isWater(nx, ny)) {
          nx = sp.x + (lp.x - sp.x) * (side === 'def' ? 0.45 : 0.95);
          ny = sp.y + (lp.y - sp.y) * (side === 'def' ? 0.45 : 0.95);
        }
        this._paintDisk(nx, ny, 220, side === 'def' ? 1 : -1, 'naval');
        this.squads.push({
          id, side, domain: 'naval', posture: 'frontline', heavy: (i % 4 === 0),
          unitClass: 'naval', attack: 16.0, defense: 14.0, breakthrough: 14.0, armor: 6.0, piercing: 8.0,
          men: maxMen, maxMen, hp: 135, maxHp: 135, org: 100, maxOrg: 100, rations: 100, maxRations: 100,
          strength: (i % 4 === 0) ? 1.85 : 1.35,
          x: nx, y: ny, heading: side === 'def' ? ang : (ang + Math.PI),
          assignedSpId: sp.id, targetSpId: sp.id,
          seaHomeX: nx, seaHomeY: ny,
          entrench: 0, inCombat: false, supplied: true,
          soldierOffsets: this._makeSoldierOffsets(6, id),
        });
      }
    }

    _spawnAmphibiousWave(count, side = 'atk', customLaunches = null) {
      const launches = customLaunches || (this.seaLaunchPoints || []);
      if (!launches.length) return;
      const isModern = this._sideHasModernArmor(side);
      for (let i = 0; i < count; i++) {
        const lp = launches[i % launches.length];
        const sp = lp.targetSp;
        const id = this._nextId++;
        const maxMen = 8 + (id % 3);
        const heavy = isModern && (id % 5 === 0);
        if (side === 'def') this.totalDefMenEver += maxMen;
        else this.totalAtkMenEver += maxMen;
        const wave = Math.floor(i / Math.max(1, Math.ceil(count / 3))); // 0, 1, 2 三波抢滩
        const ang = Math.atan2(sp.y - lp.y, sp.x - lp.x);
        const perp = ang + Math.PI * 0.5;
        const spread = (((i % 11) - 5) * 95);
        const back = wave * 240 + ((i * 19) % 140);
        let ax = lp.x - Math.cos(ang) * back + Math.cos(perp) * spread;
        let ay = lp.y - Math.sin(ang) * back + Math.sin(perp) * spread;
        if (!this._isWater(ax, ay)) { ax = lp.x; ay = lp.y; }
        this._paintDisk(ax, ay, 160, side === 'def' ? 1 : -1, 'naval');
        const cst = this._makeCombatStats(heavy ? 'armor' : 'infantry', side);
        this.squads.push({
          id, side, domain: 'amphibious', posture: 'frontline', heavy,
          ...cst,
          men: maxMen, maxMen, hp: 100, maxHp: 100, org: 100, maxOrg: 100, rations: 100, maxRations: 100,
          x: ax, y: ay, heading: ang,
          assignedSpId: sp.id, targetSpId: sp.id,
          launchDelay: wave * 3, // 分波次发起登陆冲锋
          entrench: 0.05, inCombat: false, supplied: true,
          soldierOffsets: this._makeSoldierOffsets(maxMen, id),
        });
      }
    }

    _spawnAirForce(side, count = 4) {
      const hubs = this.strongpoints.filter((s) => s.owner === side);
      const baseSp = hubs[0] || this.strongpoints[0];
      if (!baseSp) return;
      for (let i = 0; i < count; i++) {
        const id = this._nextId++;
        // 精简编制：2 架高机动制空战斗机 + 1 架对地攻击机 + 1 架战略轰炸机（固定翼永不悬停）
        const isTechLead = this._sideHasModernArmor(side);
        const role = i < Math.ceil(count * 0.5) ? 'fighter' : (i % 2 === 0 ? 'cas' : 'bomber');
        const isJet = isTechLead && role === 'fighter';
        const ang = (i / Math.max(1, count)) * Math.PI * 2;
        this.aircraft.push({
          id, side, role, isJet,
          hp: isJet ? 130 : 100, maxHp: isJet ? 130 : 100,
          x: baseSp.x + Math.cos(ang) * 450,
          y: baseSp.y + Math.sin(ang) * 450,
          homeX: baseSp.x, homeY: baseSp.y,
          heading: side === 'def' ? 0 : Math.PI,
          speed: isJet ? 560 : (role === 'fighter' ? 420 : 350),
          maxTurn: role === 'fighter' ? 0.36 : 0.22, // 大转弯半径：绝不原地急停掉头！
          flightPhase: 'ingress', // 'ingress' | 'egress' | 'loiter'
          egressTicks: 0,
          loiterAngle: ang,
          mission: 'air_superiority',
          strikeFlash: 0,
        });
      }
    }

    _spawnTransportWave(side, count, launches) {
      if (!launches || !launches.length) return;
      const isModern = this._sideHasModernArmor(side);
      for (let i = 0; i < count; i++) {
        const lp = launches[i % launches.length];
        const sp = lp.targetSp;
        const id = this._nextId++;
        const maxMen = 8 + (id % 3);
        // v9.46.0 普通运输船只运步兵与轻型机动装甲，绝不海运重型坦克（坦克仅由技术领先方的巨型运输机空运！）
        const isArmor = isModern && (i % 3 === 0);
        const uClass = isArmor ? 'armor' : 'infantry';
        const cst = this._makeCombatStats(uClass, side);
        if (side === 'def') this.totalDefMenEver += maxMen;
        else this.totalAtkMenEver += maxMen;
        const ang = Math.atan2(sp.y - lp.y, sp.x - lp.x);
        const perp = ang + Math.PI * 0.5;
        const spread = (((i % 7) - 3) * 110);
        let ax = lp.x + Math.cos(perp) * spread;
        let ay = lp.y + Math.sin(perp) * spread;
        if (!this._isWater(ax, ay)) { ax = lp.x; ay = lp.y; }
        this.squads.push({
          id, side, domain: 'transport', posture: 'frontline',
          heavy: isArmor, ...cst,
          men: maxMen, maxMen, hp: 100, maxHp: 100, org: 100, maxOrg: 100, rations: 100, maxRations: 100,
          x: ax, y: ay, heading: ang,
          assignedSpId: sp.id, targetSpId: sp.id,
          entrench: 0.05, inCombat: false, supplied: true,
          soldierOffsets: this._makeSoldierOffsets(maxMen, id),
        });
      }
    }

    _stepNavalAndAirSupremacy(sim) {
      // A. 实时计算制海权，蓝红双方均可凭借制海权(>=52%或拥有滩头)派出多点运输船队跨海登陆！
      let defNavP = 0, atkNavP = 0, defNavCnt = 0, atkNavCnt = 0;
      for (const u of this.squads) {
        if (u.hp <= 0 || u.domain !== 'naval') continue;
        if (u.side === 'def') { defNavP += u.strength * (u.hp / u.maxHp); defNavCnt++; }
        else { atkNavP += u.strength * (u.hp / u.maxHp); atkNavCnt++; }
      }
      const totNav = defNavP + atkNavP;
      this.navalSupremacy = totNav > 0.1
        ? { def: defNavP / totNav, atk: atkNavP / totNav }
        : { def: 0.5, atk: 0.5 };

      if (this.campaignMode === 'mirror_duel' || this.campaignMode === 'amphibious_landing') {
        const sides = this.campaignMode === 'mirror_duel' ? ['def', 'atk'] : ['atk'];
        for (const side of sides) {
          if (this._transportSpawnCd[side] > 0) this._transportSpawnCd[side]--;
          const myTransports = this.squads.filter((u) => u.hp > 0 && u.side === side && u.domain === 'transport').length;
          const isOnEnemyShore = (x) => (side === 'def' ? x > this.straitHalfM : (!this.mirrorMode || x < -this.straitHalfM));
          const isOnHomeShore = (x) => (side === 'def' ? x < -this.straitHalfM : (this.mirrorMode && x > this.straitHalfM));

          // 已在敌岸夺下的港口/据点（突破口！）
          const capturedEnemySps = this.mirrorMode
            ? this.strongpoints.filter((s) => s.owner === side && isOnEnemyShore(s.x))
                .sort((a, b) => (b.kind === 'port_hub' ? 1 : 0) - (a.kind === 'port_hub' ? 1 : 0))
            : [];
          const hasBeachhead = capturedEnemySps.length > 0;
          const seaAdvantage = (this.navalSupremacy[side] >= 0.54)
            || (side === 'def' && defNavCnt > atkNavCnt)
            || (side === 'atk' && atkNavCnt > defNavCnt);

          // v9.50.0 跨海补给运输船：必须己方本土仍握有出发据点/港口才能发船，真实横渡海峡受双方海军护航与截杀！
          if (this.mirrorMode && hasBeachhead) {
            const hasOwnHomePort = this.strongpoints.some((s) => s.owner === side && isOnHomeShore(s.x) && !s.nuked);
            const needPort = capturedEnemySps.find((s) => (s.portStock || 0) < 1600);
            const activeSupShips = this.squads.filter((u) => u.hp > 0 && u.side === side && u.domain === 'transport' && u.isSupplyShip).length;
            const launchesSup = (this.seaLaunchPoints || []).filter((lp) => lp.targetSp
              && ((side === 'def' && lp.x < 0) || (side === 'atk' && lp.x > 0)));
            if (hasOwnHomePort && needPort && activeSupShips < 3 && launchesSup.length > 0 && (this.tick % 7 === (side === 'def' ? 2 : 5))) {
              const lp = launchesSup[this.tick % launchesSup.length];
              const sid = this._nextId++;
              const stSup = this._makeCombatStats('supply', side);
              this.squads.push({
                id: sid, side, domain: 'transport', posture: 'logistics', isSupplyShip: true,
                ...stSup, cargoLoad: 950, cargo: stSup.supplyCargo, logiDir: 1, servedCount: 0,
                men: 6, maxMen: 6, hp: 110, maxHp: 110, org: 100, maxOrg: 100, rations: 100, maxRations: 100,
                x: lp.x, y: lp.y, heading: Math.atan2(needPort.y - lp.y, needPort.x - lp.x),
                targetSpId: needPort.id, assignedSpId: needPort.id,
                entrench: 0, inCombat: false, supplied: true,
                soldierOffsets: this._makeSoldierOffsets(6, sid),
              });
            }
          }

          // v9.49.0 把本土闲置大军登船跨海投入突破口（54% 制海权门槛防 50/50 互掏空家换家）
          if (this.mirrorMode && (seaAdvantage || hasBeachhead) && this._transportSpawnCd[side] <= 0) {
            const enemiesOnMyHome = this.squads.filter((u) => u.hp > 0 && u.side !== side && u.domain === 'land' && isOnHomeShore(u.x)).length;
            const homeKeepMin = enemiesOnMyHome > 4 ? 26 : 18; // 保留至少 18 班守家，防止 50/50 互相换家
            const idleHomeSquads = this.squads.filter((u) => u.hp > 0 && u.side === side && u.domain === 'land'
              && isOnHomeShore(u.x) && u.unitClass !== 'tank' && u.posture !== 'garrison');
            const maxConcurrentTr = hasBeachhead ? 22 : 8;
            const launches = (this.seaLaunchPoints || []).filter((lp) => lp.targetSp
              && ((side === 'def' && lp.x < 0) || (side === 'atk' && lp.x > 0)));

            if (idleHomeSquads.length > homeKeepMin && myTransports < maxConcurrentTr && launches.length > 0) {
              const sendCnt = Math.min(hasBeachhead ? 12 : 5, idleHomeSquads.length - homeKeepMin, maxConcurrentTr - myTransports);
              // 优先把步兵、机动装甲与补给班成建制送上船，直奔已占领港口/滩头放大突破优势！
              idleHomeSquads.sort((a, b) => ((b.unitClass === 'armor' ? 2 : (b.posture === 'logistics' ? 1 : 0)) - (a.unitClass === 'armor' ? 2 : (a.posture === 'logistics' ? 1 : 0))));
              for (let k = 0; k < sendCnt; k++) {
                const sq = idleHomeSquads[k];
                const lp = launches[k % launches.length];
                // 若已在敌岸夺下港口/滩头，直接把后续大军倾泻进已占港口安全登岸！
                const destSp = hasBeachhead ? capturedEnemySps[k % capturedEnemySps.length] : lp.targetSp;
                sq.domain = 'transport';
                sq.x = lp.x;
                sq.y = lp.y + ((k % 5) - 2) * 55;
                sq.targetSpId = destSp.id;
                sq.assignedSpId = destSp.id;
                sq.path = null;
                sq.assignedSlotIdx = -1;
                sq.heading = Math.atan2(destSp.y - sq.y, destSp.x - sq.x);
              }
              this._transportSpawnCd[side] = hasBeachhead ? 3 : 8;
            }
          } else if (!this.mirrorMode && (seaAdvantage || hasBeachhead) && this._transportReserve[side] > 0 && this._transportSpawnCd[side] <= 0 && myTransports < 6) {
            const launches = (this.seaLaunchPoints || []).filter((lp) => lp.targetSp && lp.targetSp.owner !== side);
            if (launches.length) {
              const batch = Math.min(4, this._transportReserve[side], 6 - myTransports);
              this._transportReserve[side] -= batch;
              this._spawnTransportWave(side, batch, launches);
              this._transportSpawnCd[side] = 12;
            }
          }
        }
      }

      // B. 固定翼空军物理飞行模型（《英雄连》Loiter 盘旋圈 + 《WARNO》大转弯半径 + 掠袭-投弹-脱离，绝不原地悬停！）
      this.airTraces = [];
      let defAirP = 0, atkAirP = 0;
      for (const a of this.aircraft) {
        if (a.hp <= 0) continue;
        const p = (a.role === 'fighter' ? 1.5 : (a.role === 'paratroop_plane' ? 0.3 : 0.7)) * (a.hp / a.maxHp);
        if (a.side === 'def') defAirP += p;
        else atkAirP += p;
      }
      const totAir = defAirP + atkAirP;
      this.airSupremacy = totAir > 0.1
        ? { def: defAirP / totAir, atk: atkAirP / totAir }
        : { def: 0.5, atk: 0.5 };

      const wrapAngle = (ang) => {
        while (ang > Math.PI) ang -= Math.PI * 2;
        while (ang < -Math.PI) ang += Math.PI * 2;
        return ang;
      };
      const steerFixedWing = (a, tx, ty) => {
        const want = Math.atan2(ty - a.y, tx - a.x);
        const diff = wrapAngle(want - a.heading);
        const maxT = a.maxTurn || 0.28;
        a.heading = wrapAngle(a.heading + Math.max(-maxT, Math.min(maxT, diff)));
        // 固定翼飞机永远以巡航全速向前飞行，绝不急停悬停！
        a.x += Math.cos(a.heading) * a.speed;
        a.y += Math.sin(a.heading) * a.speed;
      };

      for (const a of this.aircraft) {
        if (a.hp <= 0) continue;
        if (a.strikeFlash > 0) a.strikeFlash--;
        const opp = a.side === 'def' ? 'atk' : 'def';
        const hasAirSup = this.airSupremacy[a.side] >= 0.54;

        // 1. 伞兵运输机（掠袭空投 -> 投完继续飞走返航，绝不停在空投点上！）
        if (a.role === 'paratroop_plane' || a.role === 'heavy_airlift') {
          if (!a.dropped) {
            steerFixedWing(a, a.dropX, a.dropY);
            if (Math.hypot(a.dropX - a.x, a.dropY - a.y) < 380) {
              a.dropped = true;
              a.flightPhase = 'egress';
              a.strikeFlash = 4;
              let dx = a.dropX, dy = a.dropY;
              if (this._isWater(dx, dy)) { dx = a.dropSp.x; dy = a.dropSp.y; }
              const isTankDrop = (a.role === 'heavy_airlift');
              const dropCount = isTankDrop ? 3 : 4;
              for (let k = 0; k < dropCount; k++) {
                const id = this._nextId++;
                const maxMen = 8 + (id % 3);
                const cst = this._makeCombatStats(isTankDrop ? 'tank' : 'infantry', a.side);
                if (a.side === 'def') this.totalDefMenEver += maxMen;
                else this.totalAtkMenEver += maxMen;
                this.squads.push({
                  id, side: a.side, domain: 'land', posture: 'spearhead', heavy: isTankDrop, paratroop: !isTankDrop, dropFlash: 8,
                  ...cst, attack: isTankDrop ? cst.attack : cst.attack * 1.15,
                  men: maxMen, maxMen, hp: 100, maxHp: 100, org: 95, maxOrg: 100, rations: 90, maxRations: 100,
                  x: dx + (k - 1) * 55, y: dy + (k - 1) * 35, heading: 0,
                  assignedSpId: a.dropSp.id, targetSpId: a.dropSp.id,
                  entrench: 0.05, inCombat: false, supplied: isTankDrop,
                  soldierOffsets: this._makeSoldierOffsets(maxMen, id),
                });
              }
            }
          } else {
            // 投完立即飞离返航
            steerFixedWing(a, a.homeX, a.homeY);
            if (Math.hypot(a.homeX - a.x, a.homeY - a.y) < 420) a.hp = 0;
          }
          continue;
        }

        // 2. 真实空对空战斗（战斗机互相追逐格斗并打出可见曳光弹道）
        const enemyPlanes = this.aircraft.filter((o) => o.hp > 0 && o.side === opp);
        let nearPlane = null, nearPD = Infinity;
        for (const o of enemyPlanes) {
          const d = Math.hypot(o.x - a.x, o.y - a.y);
          if (d < nearPD) { nearPD = d; nearPlane = o; }
        }
        // 技术领先方的喷气式战斗机拥有 1,950m 超视距导弹射程，直接远距秒杀落后战机！
        const airRange = a.isJet ? 1950 : 780;
        if (nearPlane && nearPD < airRange) {
          const dogDmg = a.isJet ? (nearPlane.isJet ? 22 : 95) : (a.role === 'fighter' ? 12 : 4);
          nearPlane.hp = Math.max(0, nearPlane.hp - dogDmg);
          this.airTraces.push({ sx: a.x, sy: a.y, ex: nearPlane.x, ey: nearPlane.y, side: a.side, missile: a.isJet });
        }

        // 3. 脱离盘旋阶段（egress）：投弹/掠袭后先直线高速脱离再大半径转弯回场！
        if (a.flightPhase === 'egress') {
          a.egressTicks--;
          steerFixedWing(a, a.homeX, a.homeY);
          if (a.egressTicks <= 0) a.flightPhase = 'ingress';
          continue;
        }

        // 4. 战斗机：沿预设战区盘旋圈（Loiter Orbit）巡逻，发现敌机切入格斗
        if (!hasAirSup || a.role === 'fighter') {
          a.mission = 'air_superiority';
          if (nearPlane && nearPD < 2600) {
            steerFixedWing(a, nearPlane.x, nearPlane.y);
          } else {
            // 预设大半径盘旋航线（《英雄连》Loiter 圈）
            a.loiterAngle = (a.loiterAngle || 0) + 0.35;
            const cx = 0, cy = 0, rad = 1150;
            steerFixedWing(a, cx + Math.cos(a.loiterAngle) * rad, cy + Math.sin(a.loiterAngle) * rad);
          }
          continue;
        }

        // 5. 对地攻击机（CAS）与轰炸机（Bomber）：进场掠袭 -> 飞越目标瞬间投弹打击 -> 立即脱离盘旋！
        let tgtX = null, tgtY = null, tgtSp = null, tgtSq = null;
        if (a.role === 'cas') {
          const enemyLogi = this.squads.find((u) => u.hp > 0 && u.side === opp && u.posture === 'logistics');
          if (enemyLogi && (a.id % 2 === 0)) {
            a.mission = 'interdiction';
            tgtX = enemyLogi.x; tgtY = enemyLogi.y; tgtSq = enemyLogi;
          } else {
            a.mission = 'cas';
            const fSq = this.squads.find((u) => u.hp > 0 && u.side === opp && u.domain === 'land' && u.inCombat)
              || this.squads.find((u) => u.hp > 0 && u.side === opp && u.domain === 'land');
            if (fSq) { tgtX = fSq.x; tgtY = fSq.y; tgtSq = fSq; }
          }
        } else {
          a.mission = 'bunker_bombing';
          tgtSp = this.strongpoints.find((s) => s.owner === opp && !s.ruined && s.stratPriority <= 1)
            || this.strongpoints.find((s) => s.owner === opp && !s.ruined);
          if (tgtSp) { tgtX = tgtSp.x; tgtY = tgtSp.y; }
        }

        if (tgtX !== null) {
          steerFixedWing(a, tgtX, tgtY);
          // 飞越目标上空（不急停！）执行掠袭投弹并立刻切入 egress 脱离盘旋
          if (Math.hypot(tgtX - a.x, tgtY - a.y) < 420) {
            if (a.mission === 'interdiction' && tgtSq) {
              tgtSq.hp = Math.max(0, tgtSq.hp - 36);
            } else if (a.mission === 'cas') {
              for (const e of this.squads) {
                if (e.hp > 0 && e.side === opp && e.domain === 'land' && Math.hypot(e.x - a.x, e.y - a.y) < 380) {
                  e.hp = Math.max(0, e.hp - 10);
                  e.org = Math.max(0, (e.org ?? 100) - 18);
                }
              }
            } else if (a.mission === 'bunker_bombing' && tgtSp) {
              tgtSp.durability = Math.max(0, tgtSp.durability - 12.0);
              for (const e of this.squads) {
                if (e.hp > 0 && e.side === opp && Math.hypot(e.x - tgtSp.x, e.y - tgtSp.y) < 280) {
                  e.org = Math.max(0, (e.org ?? 100) - 16);
                }
              }
            }
            a.strikeFlash = 3;
            a.flightPhase = 'egress';
            a.egressTicks = 5; // 投完继续飞走脱离 5 回合再大半径掉头！
          }
        } else {
          a.loiterAngle = (a.loiterAngle || 0) + 0.25;
          steerFixedWing(a, a.homeX + Math.cos(a.loiterAngle) * 900, a.homeY + Math.sin(a.loiterAngle) * 900);
        }
      }
      this.aircraft = this.aircraft.filter((a) => a.hp > 0);

      // C. 空投伞兵出动（派出运输机飞越敌后 -> 投下伞兵 -> 运输机飞离，绝不凭空瞬间刷兵）
      for (const side of ['def', 'atk']) {
        if (this._paradropCd[side] > 0) this._paradropCd[side]--;
        const opp = side === 'def' ? 'atk' : 'def';
        const activeParaPlane = this.aircraft.some((a) => a.side === side && a.role === 'paratroop_plane');
        if (!activeParaPlane && this.airSupremacy[side] >= 0.55 && this._paradropCd[side] <= 0 && this.aircraft.some((a) => a.side === side)) {
          const homeHub = this.strongpoints.find((s) => s.owner === side) || this.strongpoints[0];
          // v9.48.0 伞兵空降第一优先级：先夺取敌方港口(port_hub)或紧邻海峡的沿海据点，为后续大规模运输船登陆打开港口大门！
          const oppSps = this.strongpoints.filter((s) => s.owner === opp);
          const oppPorts = oppSps.filter((s) => s.kind === 'port_hub')
            .sort((a, b) => Math.abs(a.x) - Math.abs(b.x));
          const oppCoastal = oppSps.slice().sort((a, b) => Math.abs(a.x) - Math.abs(b.x));
          const dropSp = oppPorts[0] || oppCoastal[0] || oppSps[0];
          if (homeHub && dropSp) {
            const ang = (this.tickCount * 1.7) % (Math.PI * 2);
            const dropX = dropSp.x + Math.cos(ang) * 260;
            const dropY = dropSp.y + Math.sin(ang) * 260;
            this.aircraft.push({
              id: this._nextId++, side, role: 'paratroop_plane',
              hp: 100, maxHp: 100,
              x: homeHub.x, y: homeHub.y, homeX: homeHub.x, homeY: homeHub.y,
              dropX, dropY, dropSp, dropped: false,
              heading: Math.atan2(dropY - homeHub.y, dropX - homeHub.x),
              speed: 440, maxTurn: 0.20, flightPhase: 'ingress',
              mission: 'paradrop', strikeFlash: 0,
            });
            this._paradropCd[side] = 16;
          }
        }
        // 巨型战略运输机：仅限技术领先方且夺取制空权 >= 55% 时出动，向己方已夺控滩头/前线空运重装坦克班！
        if (this._airliftCd[side] > 0) this._airliftCd[side]--;
        const activeAirlift = this.aircraft.some((a) => a.side === side && a.role === 'heavy_airlift');
        if (this._sideHasModernArmor(side) && !activeAirlift && this.airSupremacy[side] >= 0.55 && this._airliftCd[side] <= 0 && this.aircraft.some((a) => a.side === side)) {
          const homeHub = this.strongpoints.find((s) => s.owner === side) || this.strongpoints[0];
          const capturedPorts = this.strongpoints.filter((s) => s.owner === side && ((side === 'def' && s.x > 0) || (side === 'atk' && (!this.mirrorMode || s.x < 0))));
          const lzSp = capturedPorts.find((s) => s.kind === 'port_hub') || capturedPorts[0]
            || this.strongpoints.find((s) => s.owner === opp && s.kind === 'port_hub')
            || this.strongpoints.find((s) => s.owner === opp);
          if (homeHub && lzSp) {
            this.aircraft.push({
              id: this._nextId++, side, role: 'heavy_airlift',
              hp: 160, maxHp: 160,
              x: homeHub.x, y: homeHub.y, homeX: homeHub.x, homeY: homeHub.y,
              dropX: lzSp.x, dropY: lzSp.y, dropSp: lzSp, dropped: false,
              heading: Math.atan2(lzSp.y - homeHub.y, lzSp.x - homeHub.x),
              speed: 390, maxTurn: 0.16, flightPhase: 'ingress',
              mission: 'heavy_airlift', strikeFlash: 0,
            });
            this._airliftCd[side] = 20;
          }
        }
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
      const owned = this.strongpoints.filter((s) => s.owner === side);
      if (this.campaignMode === 'amphibious_landing' && side === 'atk' && !owned.length) {
        this._spawnNavalFleet('atk', 6);
        this._spawnAmphibiousWave(18);
      } else {
        this._spawnPureSquadArmy(side, 18);
        if (this.campaignMode === 'amphibious_landing') this._spawnNavalFleet(side, 4);
      }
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
      const dimX = this.gridDimX, dimY = this.gridDimY, n = dimX * dimY;
      const og = this.ownerGrid;
      const enc = this.encircledGrid;
      enc.fill(0);

      const bfsReach = (sideStr, sideVal) => {
        const reached = new Uint8Array(n);
        const q = [];
        for (const sp of this.strongpoints) {
          if (sp.owner === sideStr && sp.isSupplyHub) {
            const ci = this._worldToCell(sp.x, sp.y);
            if (ci >= 0 && og[ci] === sideVal && !reached[ci]) {
              reached[ci] = 1; q.push(ci);
            }
          }
        }
        for (let qi = 0; qi < q.length; qi++) {
          const cur = q[qi], cx = cur % dimX, cy = (cur - cx) / dimX;
          if (cx > 0 && og[cur - 1] === sideVal && !reached[cur - 1]) { reached[cur - 1] = 1; q.push(cur - 1); }
          if (cx < dimX - 1 && og[cur + 1] === sideVal && !reached[cur + 1]) { reached[cur + 1] = 1; q.push(cur + 1); }
          if (cy > 0 && og[cur - dimX] === sideVal && !reached[cur - dimX]) { reached[cur - dimX] = 1; q.push(cur - dimX); }
          if (cy < dimY - 1 && og[cur + dimX] === sideVal && !reached[cur + dimX]) { reached[cur + dimX] = 1; q.push(cur + dimX); }
        }
        return reached;
      };
      const reachedDef = bfsReach('def', 1);
      const reachedAtk = bfsReach('atk', -1);
      let encDefCells = 0, encAtkCells = 0;
      for (let i = 0; i < n; i++) {
        if (this.landMask[i] === 1) {
          if (og[i] === 1 && !reachedDef[i]) { enc[i] = 1; encDefCells++; }
          else if (og[i] === -1 && !reachedAtk[i]) { enc[i] = 2; encAtkCells++; }
        }
      }
      const encCells = encDefCells + encAtkCells;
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
      const um = this.urbanMask || new Uint8Array(n);
      const rawDef = new Float32Array(n);
      const rawDefUrban = new Float32Array(n);
      const rawAtk = new Float32Array(n);
      const rawAtkUrban = new Float32Array(n);
      const rawEncDef = new Float32Array(n);
      const rawEncAtk = new Float32Array(n);
      const rawDiff = new Float32Array(n);
      const hasBoth = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        if (og[i] === 1) {
          rawDef[i] = 1.0;
          if (um[i] === 1) rawDefUrban[i] = 1.0;
          rawDiff[i] = 1.0;
          if (enc[i] === 1) rawEncDef[i] = 1.0;
        } else if (og[i] === -1) {
          rawAtk[i] = 1.0;
          if (um[i] === 1) rawAtkUrban[i] = 1.0;
          rawDiff[i] = -1.0;
          if (enc[i] === 2) rawEncAtk[i] = 1.0;
        }
      }
      // 标记红蓝实际交锋接壤区（含陆战与海战交锋线！）
      for (let gy = 1; gy < dimY - 1; gy++) {
        for (let gx = 1; gx < dimX - 1; gx++) {
          const i = gy * dimX + gx;
          let sD = false, sA = false;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const v = og[(gy + dy) * dimX + (gx + dx)];
              if (v === 1) sD = true;
              else if (v === -1) sA = true;
            }
          }
          if (sD && sA) hasBoth[i] = 1;
        }
      }

      const sDef = this._blurOnce(rawDef);
      const sDefUrban = this._blurOnce(rawDefUrban);
      const sAtk = this._blurOnce(rawAtk);
      const sAtkUrban = this._blurOnce(rawAtkUrban);
      const sEncDef = encDefCells > 0 ? this._blurOnce(rawEncDef) : null;
      const sEncAtk = encAtkCells > 0 ? this._blurOnce(rawEncAtk) : null;
      const sDiff = this._blurOnce(rawDiff);

      this.defPolys = this._extractSmoothContours(sDef, 0.48, 1);
      this.defUrbanPolys = this._extractSmoothContours(sDefUrban, 0.48, 1);
      this.atkPolys = this._extractSmoothContours(sAtk, 0.48, 1);
      this.atkUrbanPolys = this._extractSmoothContours(sAtkUrban, 0.48, 1);
      this.encDefPolys = sEncDef ? this._extractSmoothContours(sEncDef, 0.48, 1) : [];
      this.encAtkPolys = sEncAtk ? this._extractSmoothContours(sEncAtk, 0.48, 1) : [];
      this.encPolys = [...this.encDefPolys, ...this.encAtkPolys];
      this.frontlinePolys = this._extractSmoothContours(
        sDiff, 0.0, 1,
        (i00, i10, i01, i11) => hasBoth[i00] || hasBoth[i10] || hasBoth[i01] || hasBoth[i11]
      );
      this.frontlineSegs = this.frontlinePolys;
    }

    _rebuildDefProtectedMask() {
      const dimX = this.gridDimX, dimY = this.gridDimY, n = dimX * dimY;
      if (!this._defProtectedMask || this._defProtectedMask.length !== n) {
        this._defProtectedMask = new Uint8Array(n);
      }
      const m = this._defProtectedMask;
      m.fill(0);
      const stamp = (wx, wy, radM) => {
        const cr = Math.ceil(radM / this.cellM);
        const gx0 = Math.floor((wx + this.gridHalfX) / this.cellM);
        const gy0 = Math.floor((wy + this.gridHalfY) / this.cellM);
        const r2 = radM * radM;
        for (let dy = -cr; dy <= cr; dy++) {
          const gy = gy0 + dy;
          if (gy < 0 || gy >= dimY) continue;
          for (let dx = -cr; dx <= cr; dx++) {
            const gx = gx0 + dx;
            if (gx < 0 || gx >= dimX) continue;
            const wp = this._cellToWorld(gx, gy);
            if ((wp.x - wx) ** 2 + (wp.y - wy) ** 2 <= r2) m[gy * dimX + gx] = 1;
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
      this._buildFrontlineSlots();
      this._rebalanceDoctrineAndMobilize();
      this._stepNavalAndAirSupremacy(sim);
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
        const navLv = (u.domain === 'naval' || u.domain === 'transport') ? 1 : ((niSup >= 0 && this.navSupplyLevel && (u.side === 'def' || this.mirrorMode)) ? this.navSupplyLevel[niSup] : (u.side === 'atk' ? 1 : 0));
        // v9.49.0 《钢四》式零饿死补给模型：
        // 1) 己方本土城市据点附近（<=320m）不掉补给并自动补充；海外已占港口按港口库存 portStock 补充；
        // 2) 离开己方据点后按区域缓慢掉补给：己方深色市区 0.6x / 己方浅色非城 0.8x / 敌方深浅区 1.2x（交战叠 1.5x）；
        // 3) 补给归零绝不扣血饿死！只按补给度平滑削弱攻防与移速（保留 20%/30% 拳头底线）并锁死自然恢复！
        // v9.50.0 包围格（encircledGrid）仅为地图视觉显示，绝不通过区域锁死强制扣战力！
        // 补给 100% 由物理补给班与跨海补给运输船驱动：本地驻扎 0 消耗、外地驻扎 20% 消耗、前线靠补给车喂饱！
        const isHomeSp = (sp) => (!this.mirrorMode ? (u.side === 'def' || sp.owner === u.side) : (u.side === 'def' ? sp.x < 0 : sp.x > 0));
        const unitOnHomeShore = !this.mirrorMode ? (u.side === 'def') : (u.side === 'def' ? u.x < 0 : u.x > 0);
        let nearOwnSp = null, nearOwnSpDist = Infinity;
        if (u.domain === 'land') {
          for (let k = 0; k < sps.length; k++) {
            const s = sps[k];
            if (s.owner !== u.side || s.nuked) continue;
            const ds = Math.hypot(s.x - u.x, s.y - u.y);
            if (ds < 320 && ds < nearOwnSpDist) { nearOwnSpDist = ds; nearOwnSp = s; }
          }
        }
        const isLocalGarrison = (u.domain === 'land' && u.posture === 'garrison' && unitOnHomeShore);
        const atHomeHubResupply = !!(nearOwnSp && isHomeSp(nearOwnSp));
        const atOverseasPortResupply = !!(nearOwnSp && !isHomeSp(nearOwnSp) && nearOwnSp.kind === 'port_hub' && (nearOwnSp.portStock || 0) > 10);
        const isSeaUnit = (u.domain === 'naval') || (u.domain === 'amphibious') || (u.domain === 'transport');

        u.supplyLevel = navLv;
        u.supplied = isSeaUnit || isLocalGarrison || atHomeHubResupply || atOverseasPortResupply;
        if (u.rations === undefined) u.rations = 100;
        if (u.org === undefined) u.org = 100;

        if (isSeaUnit || isLocalGarrison || atHomeHubResupply) {
          // 本地驻扎或经过己方本土城市据点：不需要补给消耗，自动回满口粮与组织度
          u.rations = Math.min(100, u.rations + (navLv >= 2 ? 16 : 12));
          if (!u.inCombat) {
            u.org = Math.min(100, u.org + (navLv >= 2 ? 9.0 : 6.0));
            if (u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + 2.0);
          }
        } else if (atOverseasPortResupply) {
          // 海外已占港口按海运送达的 portStock 补充，若补给船被敌舰打光则港存见底
          const needR = Math.min(100 - u.rations, 14, nearOwnSp.portStock || 0);
          if (needR > 0) {
            nearOwnSp.portStock = Math.max(0, (nearOwnSp.portStock || 0) - needR);
            u.rations = Math.min(100, u.rations + needR);
          }
          if (!u.inCombat && u.rations >= 25) {
            u.org = Math.min(100, u.org + 5.0);
          }
        } else {
          // 外地驻扎仅需前线 20% 消耗；前线按区域缓慢掉补给（己方深城 0.6x / 己方浅野 0.8x / 敌区 1.2x，交战 1.5x）
          const myVal = u.side === 'def' ? 1 : -1;
          const cellOwner = (ci >= 0 && this.ownerGrid) ? this.ownerGrid[ci] : 0;
          const isUrban = !!(ci >= 0 && this.urbanMask && this.urbanMask[ci]);
          const terrMul = (cellOwner === myVal) ? (isUrban ? 0.6 : 0.8) : 1.2;
          const postureMul = (u.posture === 'garrison') ? 0.20 : 1.0;
          const combatMul = u.inCombat ? 1.5 : 1.0;
          const baseDrain = 0.65;
          u.rations = Math.max(0, u.rations - baseDrain * terrMul * postureMul * combatMul);
          const sRat = u.rations / 100;
          if (!u.inCombat && sRat >= 0.25) {
            u.org = Math.min(100, u.org + 3.8 * sRat);
          }
        }
        u.supplyRatio = Math.max(0, Math.min(1, u.rations / 100));
        u.outOfSupply = (u.supplyRatio <= 0.05);

        // v9.49.0 高速批量补给运输队（1 车一次可喂饱 10~20 个作战班，石油/港存不足时降速）
        if (u.posture === 'logistics' && u.domain === 'land') {
          if (u.cargo === undefined) u.cargo = u.supplyCargo || 1200;
          if (u.logiDir === undefined) u.logiDir = 1;
          const myReg = this._getRegionId(u.x, u.y);
          const myOwned = sps.filter((s) => s.owner === u.side && !s.nuked);
          if (!myOwned.length) continue;
          const sameShoreSps = myOwned.filter((s) => {
            const rs = this._getRegionId(s.x, s.y);
            return !(myReg > 0 && rs > 0 && rs !== myReg);
          });
          const reloadPool = sameShoreSps.length ? sameShoreSps : myOwned;
          // 优先选本岸本土枢纽，海外则选有库存 portStock 的港口
          let hub = reloadPool.find((s) => isHomeSp(s) && s.isSupplyHub)
            || reloadPool.find((s) => !isHomeSp(s) && s.kind === 'port_hub' && (s.portStock || 0) > 60)
            || reloadPool.find((s) => s.kind === 'port_hub')
            || reloadPool[0];
          const hubIsHome = isHomeSp(hub);
          const fuelFactor = hubIsHome ? 1.0 : Math.max(0.15, Math.min(1.0, (hub.portStock || 0) / 800));

          // 1) 行驶途中只要有货，沿途 380m 范围内自动给所有缺补给的友军批量卸货（1 车喂 10~20 班！）
          if (u.logiDir === 1 && u.cargo > 40) {
            for (let j = 0; j < squads.length; j++) {
              const f = squads[j];
              if (f.hp <= 0 || f.side !== u.side || f.domain !== 'land' || f.posture === 'logistics') continue;
              if ((f.rations ?? 100) >= 96) continue;
              if (Math.hypot(f.x - u.x, f.y - u.y) <= 380) {
                const give = Math.min(98 - (f.rations ?? 100), 75, u.cargo);
                if (give > 1) {
                  f.rations = Math.min(100, (f.rations ?? 100) + give);
                  f.org = Math.min(100, (f.org ?? 100) + give * 0.35);
                  f.hp = Math.min(f.maxHp, f.hp + (u.supplyVehicle === 'apc' ? 4 : 2));
                  u.cargo = Math.max(0, u.cargo - give);
                  u.servedCount = (u.servedCount || 0) + 1;
                  this._totalSupplyDeliveries = (this._totalSupplyDeliveries || 0) + 1;
                  if (u.cargo <= 40) { u.logiDir = -1; u.path = null; break; }
                }
              }
            }
          }

          // 2) 寻找同岸最缺补给的友军集群（优先敌方领土内的前线部队）
          let needSq = null, needScore = -Infinity;
          if (u.logiDir === 1 && u.cargo > 40) {
            for (let j = 0; j < squads.length; j++) {
              const f = squads[j];
              if (f.hp <= 0 || f.side !== u.side || f.domain !== 'land' || f.posture === 'logistics') continue;
              if ((f.rations ?? 100) >= 94) continue;
              const fr = this._getRegionId(f.x, f.y);
              if (myReg > 0 && fr > 0 && fr !== myReg) continue;
              // 物理补给车不再被区域格锁死，直接沿真实道路开往缺粮友军（敌军只能靠实际兵力拦截！）
              const deficit = (100 - (f.rations ?? 100)) * 2.0 + (100 - (f.org ?? 100)) * 0.5;
              const dist = Math.hypot(f.x - u.x, f.y - u.y);
              const sc = deficit - dist * 0.012;
              if (sc > needScore) { needScore = sc; needSq = f; }
            }
            if (!needSq && u.cargo < (u.supplyCargo || 1200) * 0.5) u.logiDir = -1;
          }

          const goingOut = (u.logiDir === 1 && needSq && u.cargo > 40);
          const destX = goingOut ? needSq.x : hub.x;
          const destY = goingOut ? needSq.y : hub.y;
          const destKey = goingOut ? `logi_sq_${needSq.id}` : `logi_hub_${hub.id}`;

          u.pathAge = (u.pathAge || 0) + 1;
          if ((!u.path || !u.path.length || u.pathTargetId !== destKey || u.pathAge > 20) && astarBudget > 0 && Math.hypot(destX - u.x, destY - u.y) > 180) {
            astarBudget--;
            const pRes = this._findLandPathUnified(u.x, u.y, destX, destY);
            if (pRes && pRes.length) { u.path = pRes; u.pathTargetId = destKey; u.pathAge = 0; }
            else { u.logiBlocked = true; u.logiDir = -1; }
          }
          let wpX = destX, wpY = destY;
          if (u.path && u.path.length) {
            while (u.path.length > 1 && Math.hypot(u.path[0].x - u.x, u.path[0].y - u.y) < 110) u.path.shift();
            wpX = u.path[0].x; wpY = u.path[0].y;
          }
          const dDest = Math.hypot(destX - u.x, destY - u.y);
          const dx = wpX - u.x, dy = wpY - u.y, d = Math.hypot(dx, dy);
          if (d > 25) {
            // v9.51.0 补给班移动优先消耗黄条(org)，黄条不足(<25)时自动从自身紫条(cargo)取一份(70)自补！
            u.org = Math.max(0, (u.org ?? 100) - 1.5);
            if (u.org < 25 && u.cargo >= 70) {
              u.cargo = Math.max(0, u.cargo - 70);
              u.org = Math.min(100, u.org + 70);
              u.selfRefills = (u.selfRefills || 0) + 1;
            }
            const fatigueMul = (u.org < 15 && u.cargo < 70) ? 0.55 : 1.0;
            const niRoad = this._worldToNav(u.x, u.y);
            const onRoad = niRoad >= 0 && this.navBaseCost && this.navBaseCost[niRoad] <= 0.35;
            const oilMul = u.supplyVehicle === 'apc' ? (0.45 + 0.55 * fuelFactor) : 1.0;
            const sSpd = (u.speedBase || 120) * (onRoad ? 1.28 : 0.78) * oilMul * fatigueMul;
            const nx = u.x + (dx / d) * Math.min(sSpd, d);
            const ny = u.y + (dy / d) * Math.min(sSpd, d);
            if (this._canTraverse(nx, ny)) { u.x = nx; u.y = ny; u.heading = Math.atan2(dy, dx); u.logiBlocked = false; }
          }
          // 3) 回到枢纽/港口装货
          if (!goingOut && dDest < 180) {
            const maxC = u.supplyCargo || 1200;
            if (hubIsHome) {
              u.cargo = maxC;
              u.logiDir = 1;
              u.logiBlocked = false;
              u.path = null;
            } else {
              const take = Math.min(maxC - u.cargo, hub.portStock || 0);
              if (take >= 80) {
                hub.portStock = Math.max(0, (hub.portStock || 0) - take);
                u.cargo += take;
                u.logiDir = 1;
                u.logiBlocked = false;
                u.path = null;
              } else {
                u.logiBlocked = true; // 海外港口没货，等海运补给船！
              }
            }
          }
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
              if (o === u || o.hp <= 0) continue;
              if (o.side === u.side && o.posture === 'logistics') continue;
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

        const fireRange = u.domain === 'naval' ? 340 : 220;
        if (nearEnemy && eDist <= fireRange) {
          u.inCombat = true;
          u.heading = Math.atan2(nearEnemy.y - u.y, nearEnemy.x - u.x);
          const enemySp = this._nearestStrongpoint(nearEnemy.x, nearEnemy.y);
          const spCover = (nearEnemy.domain === 'land' && enemySp && nearEnemy.side === enemySp.owner && Math.hypot(nearEnemy.x - enemySp.x, nearEnemy.y - enemySp.y) < 340)
            ? (enemySp.ruined ? 1.0 : enemySp.fortBonus)
            : 1.0;
          const cover = spCover + (nearEnemy.domain === 'land' && !(enemySp && enemySp.ruined) ? nearEnemy.entrench * 0.40 : 0);

          // v9.49.0 《钢四》式补给度平滑战力函数（绝不归零、零补给保留 20%进攻/30%防御 拳头底线）
          const uOrgMul = 0.35 + 0.65 * Math.max(0, (u.org ?? 100) / 100);
          const eOrgMul = 0.40 + 0.60 * Math.max(0, (nearEnemy.org ?? 100) / 100);
          const uS = Math.max(0, Math.min(1, (u.rations ?? 100) / 100));
          const eS = Math.max(0, Math.min(1, (nearEnemy.rations ?? 100) / 100));
          const uSupAtkMul = (0.20 + 0.80 * Math.pow(uS, 0.8)) * ((uS >= 0.85 && u.supplyLevel >= 2) ? 1.12 : 1.0);
          const eSupDefMul = 0.30 + 0.70 * Math.pow(eS, 0.8);

          // 攻击 vs 防御/破防判定 + 装甲穿甲代差碾压！
          const myAtk = (u.attack || 9.0) * uSupAtkMul * uOrgMul;
          const enemyDefStat = (nearEnemy.posture === 'garrison' || nearEnemy.posture === 'reserve' ? (nearEnemy.defense || 9.0) : (nearEnemy.breakthrough || 7.0)) * eSupDefMul * eOrgMul;
          const breakRatio = myAtk > enemyDefStat ? (1.0 + Math.min(0.85, (myAtk - enemyDefStat) / Math.max(4, enemyDefStat) * 0.75)) : (myAtk / Math.max(4, enemyDefStat));
          const armorBonus = ((u.armor || 0) > (nearEnemy.piercing || 2.0)) ? 1.55 : 1.0; // 己方装甲碾压
          const unpiercedDefMul = ((nearEnemy.armor || 0) > (u.piercing || 2.0)) ? 0.32 : 1.0; // 《钢四》未击穿敌方装甲：伤害大幅衰减 68%

          const amphibAtkPenalty = (u.domain === 'amphibious' || u.domain === 'transport') ? 0.50 : 1.0;
          let hasEscort = false;
          if (nearEnemy.domain === 'transport') {
            hasEscort = squads.some((w) => w.hp > 0 && w.side === nearEnemy.side && w.domain === 'naval' && Math.hypot(w.x - nearEnemy.x, w.y - nearEnemy.y) < 420);
          }
          const amphibVulnMul = (nearEnemy.domain === 'transport') ? (hasEscort ? 0.45 : 1.35) : (nearEnemy.domain === 'amphibious' ? 1.35 : 1.0);
          const baseDmg = (8.5 * (u.strength || 1.0) * breakRatio * armorBonus * unpiercedDefMul * amphibAtkPenalty * amphibVulnMul) / Math.max(0.85, cover);
          const hpDmg = Math.min(28, baseDmg);
          const orgDmg = Math.min(34, baseDmg * 1.45 * (u.unitClass === 'armor' ? 1.25 : 1.0));
          nearEnemy.hp = Math.max(0, nearEnemy.hp - hpDmg);
          nearEnemy.org = Math.max(0, (nearEnemy.org ?? 100) - orgDmg);
          if (eDist <= (u.domain === 'naval' ? 230 : 150)) {
            if (u.domain === 'naval') this._paintDisk(u.x, u.y, 165, u.side === 'def' ? 1 : -1, 'naval');
            continue;
          }
        }

        // v9.50.0 强化海战分工：护航编队贴身保护己方运输船与补给船，猎杀编队优先截杀敌方补给船/运输船与敌舰！
        if (u.domain === 'naval') {
          const isEscort = (u.id % 2 === 0);
          let myConvoy = null, cBest = Infinity;
          let nTarget = null, nBestScore = Infinity;
          for (let j = 0; j < squads.length; j++) {
            const o = squads[j];
            if (o.hp <= 0) continue;
            const d = Math.hypot(o.x - u.x, o.y - u.y);
            if (o.side === u.side && o.domain === 'transport') {
              const prio = o.isSupplyShip ? d - 450 : d; // 优先护航海上补给生命线！
              if (prio < cBest) { cBest = prio; myConvoy = o; }
            } else if (o.side !== u.side && (o.domain === 'naval' || o.domain === 'transport' || o.domain === 'amphibious')) {
              // 猎杀舰优先截杀敌方补给船(-650m权重)与登陆运输船(-400m权重)，掐断对面海上补给线！
              const tScore = d - (o.isSupplyShip ? 650 : (o.domain === 'transport' ? 400 : 0));
              if (tScore < nBestScore) { nBestScore = tScore; nTarget = o; }
            }
          }
          let tx = u.seaHomeX || u.x, ty = u.seaHomeY || u.y;
          if (isEscort && myConvoy) {
            // 护航舰抢占补给船/运输船前方 200m 挡住敌舰火力！
            tx = myConvoy.x + Math.cos(myConvoy.heading || 0) * 200;
            ty = myConvoy.y + Math.sin(myConvoy.heading || 0) * 200;
          } else if (nTarget) {
            tx = nTarget.x; ty = nTarget.y;
          } else if (myConvoy) {
            tx = myConvoy.x + Math.cos(myConvoy.heading || 0) * 200;
            ty = myConvoy.y + Math.sin(myConvoy.heading || 0) * 200;
          }
          const dx = tx - u.x + repX * 0.8, dy = ty - u.y + repY * 0.8, d = Math.hypot(dx, dy);
          if (d > 40) {
            const nSpeed = u.heavy ? 82 : 102;
            const nx = u.x + (dx / d) * Math.min(nSpeed, d);
            const ny = u.y + (dy / d) * Math.min(nSpeed, d);
            if (this._isWater(nx, ny)) {
              u.x = nx; u.y = ny; u.heading = Math.atan2(dy, dx);
            }
          }
          this._paintDisk(u.x, u.y, 175, u.side === 'def' ? 1 : -1, 'naval');
          continue;
        }

        if (u.domain === 'amphibious' || u.domain === 'transport') {
          const paintVal = u.side === 'def' ? 1 : -1;
          if (u.launchDelay && u.launchDelay > 0) {
            u.launchDelay--;
            this._paintDisk(u.x, u.y, 130, paintVal, 'naval');
            continue;
          }
          const sp = sps.find((s) => s.id === u.targetSpId) || sps[0];
          if (sp) {
            let blockedByNavy = false;
            for (let j = 0; j < squads.length; j++) {
              const o = squads[j];
              if (o.hp > 0 && o.side !== u.side && o.domain === 'naval' && Math.hypot(o.x - u.x, o.y - u.y) < 340) {
                blockedByNavy = true; break;
              }
            }
            const dx = sp.x - u.x + repX * 0.4, dy = sp.y - u.y + repY * 0.4, d = Math.hypot(dx, dy);
            const intoOwnPort = (sp.owner === u.side);
            const aSpeed = blockedByNavy ? 62 : (intoOwnPort ? 175 : 122);
            if (d > 20) {
              const nx = u.x + (dx / d) * Math.min(aSpeed, d);
              const ny = u.y + (dy / d) * Math.min(aSpeed, d);
              u.x = nx; u.y = ny; u.heading = Math.atan2(dy, dx);
            }
            const landedOnTargetSide = this.mirrorMode
              ? (!this._isWater(u.x, u.y) && ((u.side === 'def' && u.x > this.straitHalfM) || (u.side === 'atk' && u.x < -this.straitHalfM)))
              : (!this._isWater(u.x, u.y));
            if (landedOnTargetSide || d < 150) {
              if (u.isSupplyShip) {
                // 跨海补给运输船抵达海外港口：为港口补充 portStock；若敌岸缺少补给车则顺便卸下一辆装甲补给车！
                sp.portStock = Math.min(2400, (sp.portStock || 0) + (u.cargoLoad || 950));
                const shoreLogi = this.squads.filter((f) => f.hp > 0 && f.side === u.side && f.domain === 'land' && f.posture === 'logistics'
                  && ((u.side === 'def' && f.x > this.straitHalfM) || (u.side === 'atk' && f.x < -this.straitHalfM))).length;
                if (shoreLogi < 2) {
                  u.isSupplyShip = false;
                  u.domain = 'land';
                  u.posture = 'logistics';
                  u.cargo = u.supplyCargo || 1200;
                  u.logiDir = 1;
                  let lx = sp.x, ly = sp.y;
                  if (this._isWater(lx, ly)) {
                    for (let r = 40; r <= 240 && this._isWater(lx, ly); r += 40) {
                      for (let a = 0; a < 8; a++) {
                        const tx = sp.x + Math.cos(a * Math.PI / 4) * r;
                        const ty = sp.y + Math.sin(a * Math.PI / 4) * r;
                        if (!this._isWater(tx, ty)) { lx = tx; ly = ty; break; }
                      }
                    }
                  }
                  u.x = lx; u.y = ly;
                } else {
                  u.hp = 0; // 卸货完成返航离场
                }
                this._paintDisk(sp.x, sp.y, 120, paintVal, 'all');
              } else {
                u.domain = 'land';
                this._paintDisk(u.x, u.y, 145, paintVal, 'all');
              }
            } else {
              this._paintDisk(u.x, u.y, 125, paintVal, 'naval');
            }
          }
          continue;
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
            if (!u.outOfSupply && (u.org ?? 100) > 15) this._paintDisk(u.x, u.y, 115, u.side === 'def' ? 1 : -1, 'land');
          }
          continue;
        }

        // v9.41.0 智能四职能目标决策：一线填线(line) / 重装穿插(spearhead) / 二线纵深堵口(reserve)
        let goalX = null, goalY = null, goalKey = null, roleSpeedMul = 1.0;
        const slots = this.frontlineSlots || [];
        const isMopUp = this.doctrineMode[u.side] === 'mop_up';

        // 挑选高优先级敌方据点（P0 港口/铁路/跨海桥 > P1 主城/工业 > P3 普通街区）
        const pickPriorityEnemySp = (preferCutoff = false) => {
          let bestSp = null, bestScore = -Infinity;
          const uWest = u.x < 0;
          for (let k = 0; k < sps.length; k++) {
            const sp = sps[k];
            if (sp.owner === u.side) continue;
            // 《寻路v8.0》O(1) 天堑拦截：隔海无桥的敌方据点陆军不可徒步索敌！
            if (this.mirrorMode && ((sp.x < 0) !== uWest)) continue;
            const rU = this._getRegionId(u.x, u.y), rS = this._getRegionId(sp.x, sp.y);
            if (rU > 0 && rS > 0 && rU !== rS) continue;
            const sameSidePenalty = 0;
            const d = Math.hypot(sp.x - u.x, sp.y - u.y);
            const pBonus = (sp.stratWeight || 1.0) * (preferCutoff ? 650 : 380);
            const sc = pBonus + sameSidePenalty - d * 0.55;
            if (sc > bestScore) { bestScore = sc; bestSp = sp; }
          }
          return bestSp;
        };

        if (u.posture === 'reserve') {
          // 二线纵深预备队（苏式纵深防御）：优先侦测并封堵越过防线的敌军穿插，否则驻守战线后方 ~420m 交通咽喉！
          let breachEnemy = null, bestB = Infinity;
          for (let j = 0; j < squads.length; j++) {
            const e = squads[j];
            if (e.hp <= 0 || e.side === u.side || e.domain !== 'land' || e.posture === 'logistics') continue;
            for (let k = 0; k < sps.length; k++) {
              const sp = sps[k];
              if (sp.owner === u.side && sp.stratPriority <= 1) {
                const de = Math.hypot(e.x - sp.x, e.y - sp.y);
                if (de < 620 && de < bestB) { bestB = de; breachEnemy = e; }
              }
            }
          }
          if (breachEnemy) {
            goalX = breachEnemy.x; goalY = breachEnemy.y; goalKey = `seal_${breachEnemy.id}`;
            roleSpeedMul = 1.18;
          } else {
            const myHub = sps.find((s) => s.owner === u.side && s.stratPriority <= 1) || sps.find((s) => s.owner === u.side);
            if (myHub && slots.length) {
              const refSlot = slots[u.id % slots.length];
              const vx = myHub.x - refSlot.x, vy = myHub.y - refSlot.y;
              const vl = Math.hypot(vx, vy) || 1;
              const backD = Math.min(440, vl * 0.45);
              goalX = refSlot.x + (vx / vl) * backD;
              goalY = refSlot.y + (vy / vl) * backD;
              if (this._isWater(goalX, goalY)) { goalX = myHub.x; goalY = myHub.y; }
              goalKey = `res_${u.id % 12}`;
            }
          }
        } else if (u.posture === 'spearhead') {
          // 重装突破与闪击穿插：先找敌方防线薄弱缺口，撕开后直扑敌后 P0 港口/铁路/跨海桥截断补给！
          roleSpeedMul = 1.15;
          const cutoffSp = pickPriorityEnemySp(true);
          let bestBreach = null, bestBScore = -Infinity;
          if (!isMopUp && slots.length) {
            for (let k = 0; k < slots.length; k++) {
              const s = slots[k];
              const isBr = (u.side === 'atk') ? s.isBreachForAtk : s.isBreachForDef;
              if (!isBr) continue;
              const ass = (u.side === 'atk') ? s.assignedAtk : s.assignedDef;
              const d = Math.hypot(s.x - u.x, s.y - u.y);
              const sc = s.stratVal * 260 - ass * 220 - d * 0.45;
              if (sc > bestBScore) { bestBScore = sc; bestBreach = s; }
            }
          }
          if (bestBreach && Math.hypot(bestBreach.x - u.x, bestBreach.y - u.y) > 210 && (!cutoffSp || Math.hypot(cutoffSp.x - u.x, cutoffSp.y - u.y) > 520)) {
            if (u.side === 'atk') bestBreach.assignedAtk++; else bestBreach.assignedDef++;
            goalX = bestBreach.x; goalY = bestBreach.y; goalKey = `br_${Math.round(bestBreach.x / 200)}_${Math.round(bestBreach.y / 200)}`;
          } else if (cutoffSp) {
            goalX = cutoffSp.x; goalY = cutoffSp.y; goalKey = `sp_${cutoffSp.id}`;
          }
        } else {
          // 一线填线师（Line）：严格吸附于粘性分配的战线槽位均匀平推，绝不扎堆、绝不跨海下水！
          const prioSp = pickPriorityEnemySp(false);
          const mySlot = (!isMopUp && u.assignedSlotIdx !== undefined && u.assignedSlotIdx >= 0 && u.assignedSlotIdx < slots.length)
            ? slots[u.assignedSlotIdx] : null;
          if (mySlot) {
            const dSlot = Math.hypot(mySlot.x - u.x, mySlot.y - u.y);
            if (dSlot < 180 && prioSp) {
              const vx = prioSp.x - mySlot.x, vy = prioSp.y - mySlot.y, vl = Math.hypot(vx, vy) || 1;
              const px = mySlot.x + (vx / vl) * Math.min(180, vl);
              const py = mySlot.y + (vy / vl) * Math.min(180, vl);
              if (this._canTraverse(px, py)) { goalX = px; goalY = py; }
              else { goalX = mySlot.x; goalY = mySlot.y; }
            } else {
              goalX = mySlot.x; goalY = mySlot.y;
            }
            goalKey = `slot_${u.assignedSlotIdx}`;
          } else if (prioSp) {
            goalX = prioSp.x; goalY = prioSp.y; goalKey = `sp_${prioSp.id}`;
          }
        }

        if (goalX !== null && goalY !== null) {
          // 每班独立 A* 寻路：无路径、目标切换或路径老化时重算（按分帧预算），过桥/绕湾永不卡死！
          u.pathAge = (u.pathAge || 0) + 1;
          const needPath = !u.path || !u.path.length || u.pathTargetId !== goalKey || u.pathAge > 24;
          if (needPath && astarBudget > 0 && Math.hypot(goalX - u.x, goalY - u.y) > 220) {
            astarBudget--;
            const pRes = this._findLandPathUnified(u.x, u.y, goalX, goalY);
            if (pRes && pRes.length) {
              u.path = pRes;
              u.pathTargetId = goalKey;
              u.pathAge = 0;
            }
          }

          // 追踪当前 A* 路点（抵达 110m 内切下一个路点）
          let wpX = goalX, wpY = goalY;
          if (u.path && u.path.length) {
            while (u.path.length > 1 && Math.hypot(u.path[0].x - u.x, u.path[0].y - u.y) < 38) {
              u.path.shift();
            }
            wpX = u.path[0].x;
            wpY = u.path[0].y;
          }

          const onBrNow = this._isOnBridge(u.x, u.y) || this._isOnBridge(wpX, wpY);
          const rMul = onBrNow ? 0.0 : 0.65;
          const prevX = u.x, prevY = u.y;
          const dx = wpX - u.x + repX * rMul, dy = wpY - u.y + repY * rMul, d = Math.hypot(dx, dy);
          if (d > 30) {
            const niRoad = this._worldToNav(u.x, u.y);
            const onRoad = niRoad >= 0 && this.navBaseCost && this.navBaseCost[niRoad] <= 0.35;
            const roadMul = (u.unitClass === 'armor' && onRoad) ? 1.38 : (onRoad ? 1.12 : 0.85);
            const uS = Math.max(0, Math.min(1, (u.rations ?? 100) / 100));
            const supSpdMul = (u.heavy || u.unitClass === 'armor' || u.unitClass === 'tank')
              ? (0.35 + 0.65 * uS)
              : (0.65 + 0.35 * uS);
            const speed = (u.speedBase || (u.heavy ? 92 : 72)) * roleSpeedMul * roadMul * supSpdMul;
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
          // v9.49.0 零饿死体系：只要组织度 > 15 即可推进涂色（低补给只削弱战力与移速，不卡死走格子）
          const canPaintFront = (u.org ?? 100) > 15;
          if (canPaintFront) {
            const paintR = this.mirrorMode ? 140 : 120;
            const paintVal = u.side === 'def' ? 1 : -1;
            const mx = (prevX + u.x) * 0.5, my = (prevY + u.y) * 0.5;
            if (!this._isWater(mx, my)) this._paintDisk(mx, my, paintR, paintVal, 'land');
            if (!this._isWater(u.x, u.y)) this._paintDisk(u.x, u.y, paintR, paintVal, 'land');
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
            const wasOther = sp.owner !== 'atk';
            sp.owner = 'atk';
            this._paintDisk(sp.x, sp.y, 210, -1);
            if (wasOther) {
              if (this.mirrorMode && sp.x < 0 && sp.kind === 'port_hub') sp.portStock = Math.max(sp.portStock || 0, 600);
              for (const f of this.squads) {
                if (f.hp > 0 && f.side === 'atk' && f.domain === 'land' && Math.hypot(f.x - sp.x, f.y - sp.y) <= 240) {
                  f.rations = Math.min(100, (f.rations ?? 100) + 6); // 攻占敌方据点仅搜刮极少量补给(+6)
                }
              }
            }
          }
        } else if (defP > atkP * 1.12) {
          const maxCap = atkP >= 0.05 ? 0.82 : 1.0;
          sp.capture = Math.min(maxCap, sp.capture + 0.28);
          if (atkP < 0.05 && sp.capture >= 0.92) {
            const wasOther = sp.owner !== 'def';
            sp.owner = 'def';
            this._paintDisk(sp.x, sp.y, 210, 1);
            if (wasOther) {
              if (this.mirrorMode && sp.x > 0 && sp.kind === 'port_hub') sp.portStock = Math.max(sp.portStock || 0, 600);
              for (const f of this.squads) {
                if (f.hp > 0 && f.side === 'def' && f.domain === 'land' && Math.hypot(f.x - sp.x, f.y - sp.y) <= 240) {
                  f.rations = Math.min(100, (f.rations ?? 100) + 6); // 攻占敌方据点仅搜刮极少量补给(+6)
                }
              }
            }
          }
        }
      }

      this._rebuildSmoothBoundariesAndEncirclements();
      this._syncStats(sim);
    }

    _syncStats(sim, forceRecord = false) {
      let defC = 0, atkC = 0, defUrbanC = 0, atkUrbanC = 0;
      if (this.ownerGrid) {
        const um = this.urbanMask;
        for (let i = 0; i < this.ownerGrid.length; i++) {
          if (this.ownerGrid[i] === 1) { defC++; if (um && um[i]) defUrbanC++; }
          else if (this.ownerGrid[i] === -1) { atkC++; if (um && um[i]) atkUrbanC++; }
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
      let defNaval = 0, atkNaval = 0, amphibInTransit = 0;
      for (const sp of this.strongpoints) {
        if (sp.owner === 'def') { defS++; if (!sp.supplied) encD++; }
        else atkS++;
        if (sp.ruined) ruinedCnt++;
      }
      for (const u of this.squads) {
        if (u.hp <= 0) continue;
        u.men = Math.max(1, Math.ceil((u.hp / u.maxHp) * u.maxMen));
        if (u.side === 'def') { defSq++; defM += u.men; if (u.domain === 'naval') defNaval++; }
        else { atkSq++; atkM += u.men; if (u.domain === 'naval') atkNaval++; if (u.domain === 'amphibious' || u.domain === 'transport') amphibInTransit++; }
        if (u.posture === 'garrison') garCnt++;
        else if (u.posture === 'line' || u.posture === 'frontline' || u.posture === 'spearhead' || u.posture === 'reserve') frontCnt++;
        else if (u.posture === 'logistics') logiCnt++;
        if (u.inCombat) clashes++;
      }

      // 两栖登陆期间攻方初始陆地据点为 0，仅当攻方全军覆没且无据点才判守方胜利！
      if (this.active) {
        if (defS === 0) this.warResult = 'atk_victory';
        else if (atkS === 0 && atkSq === 0) this.warResult = 'def_victory';
        else this.warResult = 'ongoing';
      }

      // 战损比与剩余兵力比例实时统计
      this.cumDefLosses = Math.max(this.cumDefLosses, Math.max(0, this.totalDefMenEver - defM));
      this.cumAtkLosses = Math.max(this.cumAtkLosses, Math.max(0, this.totalAtkMenEver - atkM));
      const defRemainPct = this.totalDefMenEver > 0 ? (defM / this.totalDefMenEver) * 100 : 100;
      const atkRemainPct = this.totalAtkMenEver > 0 ? (atkM / this.totalAtkMenEver) * 100 : 100;
      const lossRatio = this.cumDefLosses > 0
        ? (this.cumAtkLosses / this.cumDefLosses)
        : (this.cumAtkLosses > 0 ? Math.min(9.9, this.cumAtkLosses / 10) : 1.0);

      if (this.active && (forceRecord || !this.telemetryHistory.length || this.telemetryHistory[this.telemetryHistory.length - 1].tick !== this.tickCount)) {
        this.telemetryHistory.push({
          tick: this.tickCount,
          defRemainPct: +defRemainPct.toFixed(1),
          atkRemainPct: +atkRemainPct.toFixed(1),
          defLosses: this.cumDefLosses,
          atkLosses: this.cumAtkLosses,
          lossRatio: +lossRatio.toFixed(2),
        });
        if (this.telemetryHistory.length > 360) {
          this.telemetryHistory = this.telemetryHistory.filter((_, idx) => idx % 2 === 0 || idx === this.telemetryHistory.length - 1);
        }
      }

      this.stats = {
        campaignMode: this.campaignMode,
        defSectors: defS, atkSectors: atkS, encircledDef: encD, encircledCells: this._encCells || 0,
        defCells: defC, atkCells: atkC, defUrbanCells: defUrbanC, atkUrbanCells: atkUrbanC,
        frozenPlannedSegs,
        ruinedStrongpoints: ruinedCnt, destroyedWarSegs: this.stats.destroyedWarSegs || 0,
        defSquads: defSq, atkSquads: atkSq, defMen: defM, atkMen: atkM,
        defNaval, atkNaval, amphibInTransit,
        defLosses: this.cumDefLosses, atkLosses: this.cumAtkLosses,
        defRemainPct: +defRemainPct.toFixed(1), atkRemainPct: +atkRemainPct.toFixed(1),
        lossRatio: +lossRatio.toFixed(2),
        garrisonSquads: garCnt, frontlineSquads: frontCnt, logisticsSquads: logiCnt,
        lineSquads: this.squads.filter((x) => x.hp > 0 && x.posture === 'line').length,
        spearheadSquads: this.squads.filter((x) => x.hp > 0 && x.posture === 'spearhead').length,
        reserveSquads: this.squads.filter((x) => x.hp > 0 && x.posture === 'reserve').length,
        frontlineSlotCount: (this.frontlineSlots || []).length,
        conscriptedDef: this.conscripted.def, conscriptedAtk: this.conscripted.atk,
        doctrineDef: this.doctrineMode.def, doctrineAtk: this.doctrineMode.atk,
        activeClashes: clashes,
        armorDef: this.squads.filter((x) => x.hp > 0 && x.side === 'def' && x.unitClass === 'armor').length,
        armorAtk: this.squads.filter((x) => x.hp > 0 && x.side === 'atk' && x.unitClass === 'armor').length,
        outOfSupplyDef: this.squads.filter((x) => x.hp > 0 && x.side === 'def' && x.outOfSupply).length,
        outOfSupplyAtk: this.squads.filter((x) => x.hp > 0 && x.side === 'atk' && x.outOfSupply).length,
        techAsymmetry: this.techAsymmetry,
        navalSupDef: Math.round((this.navalSupremacy.def || 0.5) * 100),
        airSupDef: Math.round((this.airSupremacy.def || 0.5) * 100),
        tankCount: this.squads.filter((x) => x.hp > 0 && x.unitClass === 'tank').length,
        airCount: this.aircraft.length,
        activeTactic: this.campaignMode === 'amphibious_landing'
          ? (amphibInTransit > 0 ? '海战夺控·两栖抢滩' : '海港登陆纵深推进')
          : '平原多向合围',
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

      // 1. 纯矢量 Chaikin 四色深浅领地填充（防守：城深蓝/非城与海浅蓝；进攻：城深红/非城与海浅红；包围区域原色不变！）
      drawPolys(this.defPolys, 'rgba(56, 189, 248, 0.14)', 'rgba(125, 211, 252, 0.42)', 1.5);
      drawPolys(this.defUrbanPolys, 'rgba(29, 78, 216, 0.32)', 'rgba(96, 165, 250, 0.86)', 2.2);
      drawPolys(this.atkPolys, 'rgba(248, 113, 113, 0.17)', 'rgba(252, 165, 165, 0.52)', 1.5);
      drawPolys(this.atkUrbanPolys, 'rgba(220, 38, 38, 0.34)', 'rgba(248, 113, 113, 0.88)', 2.2);
      // 蓝方被包围=黑蓝（濒死暗沉），红方被包围=黑红（濒死暗沉）
      drawPolys(this.encDefPolys, 'rgba(9, 20, 48, 0.62)', 'rgba(59, 130, 246, 0.78)', 2.2);
      drawPolys(this.encAtkPolys, 'rgba(48, 8, 14, 0.62)', 'rgba(239, 68, 68, 0.78)', 2.2);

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
          const arrowClr = ar.side === 'def' ? '#60a5fa' : '#f87171';
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)'; ctx.lineWidth = 5.0; ctx.stroke();
          ctx.strokeStyle = arrowClr; ctx.lineWidth = 2.8; ctx.stroke();
          ctx.setLineDash([]);
          const ang = Math.atan2(e.y - c.y, e.x - c.x), hs = 11;
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(e.x - Math.cos(ang - 0.45) * hs, e.y - Math.sin(ang - 0.45) * hs);
          ctx.lineTo(e.x - Math.cos(ang + 0.45) * hs, e.y - Math.sin(ang + 0.45) * hs);
          ctx.closePath();
          ctx.fillStyle = arrowClr; ctx.fill();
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
        // 海军舰艇与两栖登陆艇专属舰艏菱形图标（一眼区分海战舰队、登陆艇与陆战班）
        if (u.domain === 'naval' || u.domain === 'amphibious' || u.domain === 'transport') {
          if (u.domain === 'transport') {
            const p = renderer.worldToScreen(u.x, u.y);
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(u.heading || 0);
            ctx.fillStyle = u.isSupplyShip ? (u.side === 'def' ? '#2563eb' : '#dc2626') : (u.side === 'def' ? '#38bdf8' : '#fb7185');
            ctx.strokeStyle = u.isSupplyShip ? '#c084fc' : '#0f172a';
            ctx.lineWidth = u.isSupplyShip ? 1.5 : 1.1;
            ctx.fillRect(-6.2, -3.4, 12.4, 6.8);
            ctx.strokeRect(-6.2, -3.4, 12.4, 6.8);
            if (u.isSupplyShip) {
              ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6;
              ctx.beginPath(); ctx.moveTo(-2.6, 0); ctx.lineTo(2.6, 0); ctx.moveTo(0, -2.6); ctx.lineTo(0, 2.6); ctx.stroke();
            } else {
              ctx.beginPath(); ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
              ctx.fillStyle = '#f8fafc'; ctx.fill();
            }
            ctx.restore();
            continue;
          }
          const p = renderer.worldToScreen(u.x, u.y);
          const ang = u.heading || 0;
          const len = u.domain === 'naval' ? (u.heavy ? 8.5 : 6.8) : 5.2;
          const wid = u.domain === 'naval' ? (u.heavy ? 4.2 : 3.4) : 2.8;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(len, 0);
          ctx.lineTo(-len * 0.65, wid);
          ctx.lineTo(-len * 0.9, 0);
          ctx.lineTo(-len * 0.65, -wid);
          ctx.closePath();
          ctx.fillStyle = u.isSupplyShip ? (u.side === 'def' ? '#06b6d4' : '#f59e0b') : (u.domain === 'amphibious' ? '#fb7185' : (u.side === 'def' ? '#1d4ed8' : '#b91c1c'));
          ctx.fill();
          ctx.strokeStyle = u.inCombat ? '#fde047' : '#e2e8f0';
          ctx.lineWidth = u.inCombat ? 1.6 : 1.0;
          ctx.stroke();
          ctx.restore();
          continue;
        }
        if (!isMicroLOD) {
          const p = renderer.worldToScreen(u.x, u.y);
          if (u.posture === 'logistics') {
            continue; // 移至顶层专属通道渲染（本阵营底色 + 内部白色十字 + 绿/黄/紫三色条），永不被步兵遮挡！
          } else if (u.unitClass === 'armor') {
            // 快速机动装甲班：旋转矩形
            const r = 5.0;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(u.heading || 0);
            ctx.fillStyle = fillC;
            ctx.strokeStyle = u.outOfSupply ? '#f97316' : (u.inCombat ? '#fde047' : '#e2e8f0');
            ctx.lineWidth = 1.2;
            ctx.fillRect(-5.8, -3.2, 11.6, 6.4);
            ctx.strokeRect(-5.8, -3.2, 11.6, 6.4);
            ctx.restore();
            if (u.dropFlash && u.dropFlash > 0) u.dropFlash--;
          } else if (u.unitClass === 'tank') {
            // 重装坦克班：方块 + 炮筒
            const r = 5.2;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(u.heading || 0);
            ctx.fillStyle = fillC;
            ctx.strokeStyle = u.outOfSupply ? '#f97316' : (u.inCombat ? '#fde047' : '#fde047');
            ctx.lineWidth = 1.3;
            ctx.fillRect(-4.6, -4.6, 9.2, 9.2);
            ctx.strokeRect(-4.6, -4.6, 9.2, 9.2);
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(9.5, 0);
            ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 2.1; ctx.stroke();
            ctx.restore();
          } else {
            const r = u.heavy ? 4.6 : 3.8;
            ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
            ctx.fillStyle = fillC; ctx.fill();
            ctx.strokeStyle = u.outOfSupply ? '#f97316' : (u.inCombat ? '#fde047' : '#0f172a');
            ctx.lineWidth = (u.inCombat || u.outOfSupply) ? 1.6 : 1.0; ctx.stroke();
            if (u.paratroop && u.dropFlash && u.dropFlash > 0) {
              u.dropFlash--;
              ctx.beginPath(); ctx.arc(p.x, p.y - r - 4, 4.5, Math.PI, 0);
              ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 1.3; ctx.stroke();
            } else if (u.posture === 'spearhead') {
              ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.50, 0, Math.PI * 2);
              ctx.strokeStyle = '#fde047'; ctx.lineWidth = 1.1; ctx.stroke();
            } else if (u.posture === 'reserve') {
              ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.45, 0, Math.PI * 2);
              ctx.strokeStyle = '#67e8f9'; ctx.lineWidth = 1.0; ctx.stroke();
            }
            // 班级别双条（绿条HP + 黄条组织度，仅战斗班显示，干净不杂乱）
            if (z >= 0.14 || u.inCombat || u.outOfSupply || (u.org ?? 100) < 85 || u.hp < u.maxHp * 0.92) {
              const rBar = (u.unitClass === 'armor' || u.unitClass === 'tank') ? 5.2 : 3.8;
              const bw = (u.unitClass === 'armor' || u.unitClass === 'tank') ? 14 : 11;
              const bx = p.x - bw * 0.5, by = p.y + rBar + 2.5;
              const hpF = Math.max(0, Math.min(1, u.hp / Math.max(1, u.maxHp)));
              const orgF = Math.max(0, Math.min(1, (u.org ?? 100) / 100));
              ctx.fillStyle = 'rgba(15,23,42,0.85)'; ctx.fillRect(bx - 0.5, by - 0.5, bw + 1, 4.5);
              ctx.fillStyle = '#22c55e'; ctx.fillRect(bx, by, bw * hpF, 1.8);      // 绿条：班血量
              ctx.fillStyle = '#facc15'; ctx.fillRect(bx, by + 2.0, bw * orgF, 1.8); // 黄条：组织度/耐力
            }
          }
        } else {
          if (u.posture === 'logistics') continue;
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

      // 5B. v9.51.0 顶层专属通道渲染【白十字补给班】：本阵营底色圆 + 内部白色十字（医疗兵风格） + 绿血/黄组织度/紫补给三色条！
      for (const u of this.squads) {
        if (u.hp <= 0 || u.posture !== 'logistics' || u.domain !== 'land') continue;
        const p = renderer.worldToScreen(u.x, u.y);
        const r = 5.8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = u.logiBlocked ? '#64748b' : (u.side === 'def' ? '#2563eb' : '#dc2626');
        ctx.fill();
        ctx.strokeStyle = u.inCombat ? '#fde047' : '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        // 内部白色十字（医疗兵式醒目标识）
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x - 3.3, p.y); ctx.lineTo(p.x + 3.3, p.y);
        ctx.moveTo(p.x, p.y - 3.3); ctx.lineTo(p.x, p.y + 3.3);
        ctx.stroke();

        // 补给班专属三色条：绿条(血量) + 黄条(组织度/耐力) + 紫条(补给货舱，约可供20个班)
        const bw = 16;
        const bx = p.x - bw * 0.5, by = p.y + r + 2.5;
        const hpF = Math.max(0, Math.min(1, u.hp / Math.max(1, u.maxHp)));
        const orgF = Math.max(0, Math.min(1, (u.org ?? 100) / 100));
        const cargoF = Math.max(0, Math.min(1, (u.cargo ?? 0) / Math.max(1, u.supplyCargo || 1400)));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
        ctx.fillRect(bx - 1, by - 1, bw + 2, 8.2);
        ctx.fillStyle = '#22c55e'; ctx.fillRect(bx, by, bw * hpF, 1.8);           // 绿条：血量
        ctx.fillStyle = '#facc15'; ctx.fillRect(bx, by + 2.2, bw * orgF, 1.8);    // 黄条：组织度
        ctx.fillStyle = '#c084fc'; ctx.fillRect(bx, by + 4.4, bw * cargoF, 2.0);  // 紫条：补给储备
      }
      ctx.restore();

      // 6. 空军编队（极简高速战机/轰炸机/伞兵运输机 + 空战曳光弹道 + 轰炸圈）
      if (this.airTraces && this.airTraces.length) {
        ctx.save();
        ctx.setLineDash([5, 4]);
        for (const tr of this.airTraces) {
          const p0 = renderer.worldToScreen(tr.sx, tr.sy);
          const p1 = renderer.worldToScreen(tr.ex, tr.ey);
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = tr.missile ? '#e0f2fe' : (tr.side === 'def' ? '#60a5fa' : '#f87171');
          ctx.lineWidth = tr.missile ? 2.2 : 1.4; ctx.stroke();
        }
        ctx.restore();
      }
      if (this.aircraft && this.aircraft.length) {
        ctx.save();
        for (const a of this.aircraft) {
          if (a.hp <= 0) continue;
          const p = renderer.worldToScreen(a.x, a.y);
          if (a.strikeFlash > 0) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(12, 240 * z), 0, Math.PI * 2);
            ctx.strokeStyle = a.side === 'def' ? 'rgba(96,165,250,0.45)' : 'rgba(248,113,113,0.45)';
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(a.heading || 0);
          if (a.role === 'heavy_airlift') {
            // 巨型战略运输机（空运坦克专属宽翼机身）
            ctx.beginPath();
            ctx.moveTo(12.0, 0); ctx.lineTo(3.0, 2.2); ctx.lineTo(-2.5, 11.5);
            ctx.lineTo(-5.5, 11.5); ctx.lineTo(-4.0, 2.2); ctx.lineTo(-10.5, 4.5);
            ctx.lineTo(-10.5, -4.5); ctx.lineTo(-4.0, -2.2); ctx.lineTo(-5.5, -11.5);
            ctx.lineTo(-2.5, -11.5); ctx.lineTo(3.0, -2.2);
            ctx.closePath();
            ctx.fillStyle = a.side === 'def' ? '#38bdf8' : '#fb7185';
            ctx.fill();
            ctx.strokeStyle = '#fde047'; ctx.lineWidth = 1.4; ctx.stroke();
          } else {
            const sc = a.isJet ? 1.2 : 1.0;
            ctx.beginPath();
            ctx.moveTo(8.5 * sc, 0);
            ctx.lineTo(-4.5 * sc, 5.5 * sc);
            ctx.lineTo(-2.5 * sc, 0);
            ctx.lineTo(-4.5 * sc, -5.5 * sc);
            ctx.closePath();
            ctx.fillStyle = a.isJet ? (a.side === 'def' ? '#e0f2fe' : '#fecdd3') : (a.side === 'def' ? '#93c5fd' : '#fca5a5');
            ctx.fill();
            ctx.strokeStyle = a.isJet ? '#38bdf8' : (a.role === 'bomber' ? '#fde047' : '#0f172a');
            ctx.lineWidth = a.isJet ? 1.5 : 1.1;
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.restore();
      }

      // 和平期「🗺 势力范围」视图顶部轻量信息条
      if (!this.active && this.showTerritoryView) {
        const W = renderer.canvas.width / (renderer.dpr || 1);
        const areaKm2 = ((this.stats.defUrbanCells || this.stats.defCells || 0) * (this.cellM * this.cellM)) / 1e6;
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
