/* ============================================================================
 * @AI_RULE_1 (ZERO_POLLING): 严禁新增全图轮询；玩家拆建/战争/核打击/新中心/科技突破一律走 this.eventBus.emit()。
 * @AI_RULE_2 (LOCAL_ONLY_RECON): 灾损/战后重建严禁调用全局 expandHorizonTo()，只允许局部框修复。
 * @AI_RULE_3 (WARTIME_FREEZE): worldState === 'WARTIME' 时冻结民用扩张，仅大后方 PLAYER_BUILD 走局部接驳。
 * @AI_RULE_4 (TIME_FREE_LOCAL_GROWTH): 区域发展公式严禁包含 totalMonths / t，只依赖局部 (Ni, Ki)。
 * ============================================================================ */
/**
 * @file simulation/road_growth.js
 * @description 纯道路双时代「真·按月波前增量生长」模拟器（零建筑、零农田、零树木，100% 专注研究路网拓扑与演进）：
 * - 中世纪古城路网：稀疏非对称起步 → 初期打通 4 资源干道 + 2 农道 → 核心逐月加密 → 逐段砌筑非圆形石砌城墙（零穿墙、零突变）→ 城门外稀疏关厢与 4 村舒展；
 * - 现代 15km 多中心路网：中心十字大道起步 → 资金与需求驱动的非对称波前外扩 → 按需打通矿业/林业/石油高速与立交 → 多中心路网衔接；
 * - 双模式全程支持蓝图预览（plannedSegments）与玩家暂停划禁建区实时取消/绕开。
 * @version 3.0.0
 */
(function () {
  const FastSpatialHash = window.FastSpatialHash;

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function segIntersect(p1, p2, p3, p4) {
    const d1x = p2.x - p1.x, d1y = p2.y - p1.y;
    const d2x = p4.x - p3.x, d2y = p4.y - p3.y;
    const denom = d1x * d2y - d1y * d2x;
    if (Math.abs(denom) < 1e-6) return null;
    const t = ((p3.x - p1.x) * d2y - (p3.y - p1.y) * d2x) / denom;
    const u = ((p3.x - p1.x) * d1y - (p3.y - p1.y) * d1x) / denom;
    if (t >= 0 && t <= 1 && u >= 0.08 && u <= 0.92) {
      return { x: p1.x + t * d1x, y: p1.y + t * d1y, t, u };
    }
    return null;
  }

  function pointInPoly(px, py, verts) {
    if (!verts || verts.length < 3) return false;
    let inside = false;
    for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
      const xi = verts[i].x, yi = verts[i].y;
      const xj = verts[j].x, yj = verts[j].y;
      const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  class PureRoadGrowthSim {
    constructor(field, gen) {
      this.field = field;
      this.gen = gen;
      this._lastParams = { majorSep: 175, arterialSep: 92, minorSep: 50 };
      this._rng = mulberry32(2026);

      this.isMedieval = false;
      this.year = 1;
      this.month = 1;
      this.day = 1;
      this.calYear = 1;
      this.calMonth = 1;
      this.annualPopGrowthRate = 0.25;
      this.hour = 0;
      this.minute = 0;
      this.minute10 = 0;
      this.totalMinutes = 0;
      this._minAccum = 0;
      this.totalHours = 0;
      this._hourAccum = 0;
      this.totalMonths = 1;
      this.totalDays = 1;
      this._dayAccum = 0;
      this.treasury = 90;
      this.monthlyIncome = 24;
      this.builtR = 0.06;
      this.horizonR = 0.09;

      this.activeCorridors = [];
      this.plannedSegments = [];
      this.activePlannedSegments = [];
      this._dormantPlannedSegments = [];
      this._builtRoadIds = new Set();
      this._builtSegCount = 0;
      this._archivedBuiltSegCount = 0;
      this._builtSkeletonCount = 0;
      this._archivedSkeletonCount = 0;
      this._maxBuiltR = 140;
      this._newlyBuiltSegs = [];
      this._builtCacheDirty = true;
      this._cacheEpoch = 0;
      // v9.12 增量 59×59 道路密度网格（供高速代价场 O(1) 复用，不再扫描 6 万顶点）+ 智能冷却退避
      this._incGridDim = 59;
      this._incGridHalf = 6380;
      this._incGridCell = 220;
      if (!this._incRoadCount) this._incRoadCount = new Float32Array(59 * 59);
      if (!this._incMajorCount) this._incMajorCount = new Float32Array(59 * 59);
      this._incRoadCount.fill(0);
      this._incMajorCount.fill(0);
      this._hwPlanNextTryMonth = 0;
      this._nextSubcenterTryMonth = 0;
      this._lastHwDoneMonth = 0;
      this._matureSpawnedCount = 0;
      // v9.13 纯事件驱动总线 + 世界状态机 + 160² 疏密目标图 + 去时间化局部中心发展模型
      this.eventBus = this.eventBus || (window.CityEventBus ? new window.CityEventBus() : null);
      this.worldState = 'PEACE';
      this.targetDensityMap = this.targetDensityMap || (window.TargetDensityMap ? new window.TargetDensityMap(160, 7000) : null);
      this.regionModels = [];
      this.timedRoads = [];
      this.timedHighways = [];
      this.timedInterchanges = [];
      this.timedServiceICs = [];
      this.plannedHighways = [];
      this.tradeRoads = [];
      this.playerRoads = [];
      this.lastReplanBox = null;
      this.farmlandLanes = [];
      this._farmlandLanesPlanned = false;
      this.upgradedTradeRoads = [];
      this.medievalWall = null;
      this.medievalGates = [];
      this.medievalRoadsArchive = [];
      this.ringBoulevardRoads = [];
      this.isEraEvolution = false;
      this.eraPhase = 'medieval';
      this._eraModernStartMonth = 0;
      this.historicCoreRadius = 0;
      this.historicQuarterAngle = 0;
      this.coreUpgradePct = 0;
      this.subcenters = [];
      this.industrialZones = window.IndustrialZonePlanner ? new window.IndustrialZonePlanner(this.field, this.gen) : null;
      this.playerFactory = window.PlayerFactoryZoneManager ? new window.PlayerFactoryZoneManager(this.field) : null;
      this.field.playerFactoryRef = this.playerFactory;
      this.field.industrialZonesRef = this.industrialZones;
      this.maritimeNet = window.MaritimeNetworkManager ? new window.MaritimeNetworkManager(this.field) : null;
      this.railNet = window.RailNetworkManager ? new window.RailNetworkManager(this.field) : null;
      this.warfare = window.UrbanWarfareManager ? new window.UrbanWarfareManager(this.field) : null;
      this.zoningMap = window.UrbanZoningMap ? new window.UrbanZoningMap() : null;
      this.skelCoverage = window.SkeletonCoverageField ? new window.SkeletonCoverageField(160, 6600) : null;
      this.diagLogger = window.CityDiagnosticLogger ? new window.CityDiagnosticLogger() : null;
      this._mainCityEverReached65 = false;
      this._uidSeq = 1;
      this.traffic = window.UrbanTrafficLab ? new window.UrbanTrafficLab() : null;
      this._corridorOrder = [];

      this._trackedRoadIds = new Set();
      this._activatedHubIndices = new Set([0]);
      this._unlockedHwIds = new Set();
      this._unlockedTradeHubIdx = new Set();
      this._skippedTradeHubIdx = new Set();
      this._farmRoadsBuilt = false;
      this._ruralPairsDone = new Set();
      this._allHwCandidates = [];
      this._allIcCandidates = [];
      this.roadGraph = new window.UnifiedRoadGraph();
      this.tech = window.TechTreeEngine ? new window.TechTreeEngine() : null;
      this.economy = window.ResourceEconomyEngine ? new window.ResourceEconomyEngine(field) : null;
      this.timeline = new window.EraTimelineManager();
      this.scheduler = new window.BlueprintSectorScheduler(field);
      this.recon = window.ReconstructionManager ? new window.ReconstructionManager() : null;
      if (this.field) this.field.recon = this.recon;
      this._fastOneShot = false;
      this._graphDirty = true;
      this._builtSkeletonCount = 0;
      this._archivedSkeletonCount = 0;
      this.stats = {
        builtSegs: 0,
        plannedSegs: 0,
        highways: 0,
        tradeRoads: 0,
        diameterM: 200,
        stageLabel: '阶段 I · 十字路口起步',
      };
    }

    rebuildFromTensorField(params) {
      if (params) this._lastParams = { ...params };
      this._graphDirty = true;
      // v9.1 每次建城/重演生成独立随机规划种子 runNonce（同一张地图每次蓝图演进都独一无二！）
      this._runSeq = (this._runSeq || 0) + 1;
      this._runNonce = ((Date.now() & 0x0fffffff) ^ Math.floor(Math.random() * 0x7fffffff) ^ (this._runSeq * 2654435761)) >>> 0;
      this._rng = mulberry32(((this.field.seed + 77) ^ this._runNonce) >>> 0);
      const rc = (this.field && this.field.randConfig) || {};
      const anyRand = Object.values(rc).some(Boolean);
      if (!anyRand) {
        this._runNonce = 0;
        this._rng = mulberry32(this.field.seed + 77);
      }
      if (this.field && this.field.initRunStochasticity) this.field.initRunStochasticity(this._runNonce);
      if (this.gen && this.gen.setRunNonce) this.gen.setRunNonce(this._runNonce);
      if (this.scheduler && this.scheduler.setRunNonce) this.scheduler.setRunNonce(this._runNonce);
      this.field.cityScale = 1.0;
      this.field.farmlandRef = null;
      this.isEraEvolution = Boolean(this.field.isEraEvolution);
      if (this.isEraEvolution) {
        // v6.3 铁律：单地图重演/调参/一键全图永远从第 1 年中世纪阶段干净起步，绝不跳过中世纪！
        this.field.isMedieval = true;
        if (this.field.hubs && this.field.hubs[0]) this.field.hubs[0].radius = 760;
        if (this.field._eraInitNoise !== undefined) this.field.noiseAmount = this.field._eraInitNoise;
        if (this.field._eraBaseElementCount !== undefined && this.field.basisFields.length > this.field._eraBaseElementCount) {
          this.field.basisFields.length = this.field._eraBaseElementCount;
        }
        this.field.highwayNet.clear();
        this.field.highways = this.field.highwayNet.edges;
        this.field.interchanges = [];
      }
      this.isMedieval = Boolean(this.field.isMedieval);
      this.eraPhase = this.isMedieval ? 'medieval' : 'modern';
      if (!this.field.eraParams) {
        this.field.eraParams = { eraTransitionMonth: 30, historicPreserveRatio: 0.65, wallRetention: 0.55, coreUpgradeRate: 1.0, outerSuburbMode: 'inherit_arterial' };
      }

      this.year = 1;
      this.month = 1;
      this.day = 1;
      this.calYear = 1;
      this.calMonth = 1;
      this.annualPopGrowthRate = 0.25;
      this.hour = 0;
      this.minute = 0;
      this.minute10 = 0;
      this.totalMinutes = 0;
      this._minAccum = 0;
      this.totalHours = 0;
      this._hourAccum = 0;
      this.totalMonths = 1;
      this.totalDays = 1;
      this._dayAccum = 0;

      this.activeCorridors = [];
      this.plannedSegments = [];
      this.activePlannedSegments = [];
      this._dormantPlannedSegments = [];
      this._builtRoadIds = new Set();
      this._builtSegCount = 0;
      this._archivedBuiltSegCount = 0;
      this._builtSkeletonCount = 0;
      this._archivedSkeletonCount = 0;
      this._maxBuiltR = 140;
      this._newlyBuiltSegs = [];
      this._builtCacheDirty = true;
      this._cacheEpoch = 0;
      // v9.12 增量 59×59 道路密度网格（供高速代价场 O(1) 复用，不再扫描 6 万顶点）+ 智能冷却退避
      this._incGridDim = 59;
      this._incGridHalf = 6380;
      this._incGridCell = 220;
      if (!this._incRoadCount) this._incRoadCount = new Float32Array(59 * 59);
      if (!this._incMajorCount) this._incMajorCount = new Float32Array(59 * 59);
      this._incRoadCount.fill(0);
      this._incMajorCount.fill(0);
      this._hwPlanNextTryMonth = 0;
      this._nextSubcenterTryMonth = 0;
      this._lastHwDoneMonth = 0;
      this._matureSpawnedCount = 0;
      // v9.13 纯事件驱动总线 + 世界状态机 + 160² 疏密目标图 + 去时间化局部中心发展模型
      this.eventBus = this.eventBus || (window.CityEventBus ? new window.CityEventBus() : null);
      this.worldState = 'PEACE';
      this.targetDensityMap = this.targetDensityMap || (window.TargetDensityMap ? new window.TargetDensityMap(160, 7000) : null);
      this.regionModels = [];
      this.timedRoads = [];
      this.timedHighways = [];
      this.timedInterchanges = [];
      this.timedServiceICs = [];
      this.plannedHighways = [];
      this.tradeRoads = [];
      this.playerRoads = [];
      this.lastReplanBox = null;
      this.farmlandLanes = [];
      this._farmlandLanesPlanned = false;
      this.upgradedTradeRoads = [];
      this.medievalWall = null;
      this.medievalGates = [];
      this.medievalRoadsArchive = [];
      this.ringBoulevardRoads = [];
      this._eraModernStartMonth = 0;
      this.historicCoreRadius = 0;
      this.historicQuarterAngle = 0;
      this.coreUpgradePct = 0;
      this.subcenters = [];
      this._bpTrendHistory = [];
      this._zoningTrendHistory = [];
      this.field.subcentersRef = this.subcenters;
      if (this.industrialZones) this.industrialZones.clear();
      if (this.playerFactory) this.playerFactory.clear();
      if (this.maritimeNet) this.maritimeNet.clear();
      if (this.railNet) this.railNet.clear();
      if (this.warfare) this.warfare.clear();
      if (this.zoningMap && this.zoningMap.clear) this.zoningMap.clear();
      if (this.skelCoverage && this.skelCoverage.clear) this.skelCoverage.clear();
      if (this.skelCoverage) this.skelCoverage.rebuildFromSim(this);
      if (this.diagLogger && this.diagLogger.reset) this.diagLogger.reset();
      this._mainCityEverReached65 = false;
      if (this.traffic) this.traffic.clear();
      this.field.industrialZonesRef = this.industrialZones;
      this._corridorOrder = [];
      this.field.medievalWallRef = null;
      this.field.medievalTradeRoadsRef = [];

      this._trackedRoadIds = new Set();
      this._activatedHubIndices = new Set([0]);
      this._unlockedHwIds = new Set();
      this._unlockedTradeHubIdx = new Set();
      this._skippedTradeHubIdx = new Set();
      this._farmRoadsBuilt = false;

      if (this.field.playerPlan && this.field.playerPlan.roads) {
        for (const pr of this.field.playerPlan.roads) pr._hRegistered = false;
      }

      const tlMode = this.isEraEvolution ? 'era_evolution' : (this.isMedieval ? 'medieval' : 'modern');
      if (this.tech) this.tech.reset(tlMode);
      if (this.economy) {
        this.economy.reset();
        if (tlMode === 'modern') this.economy.bootstrapForFastJump(this);
      }
      this.timeline.reset(tlMode);
      if (this.timeline.observe) this.timeline.observe(this);
      if (this.scheduler) this.scheduler.reset();
      if (this.recon) this.recon.clear();
      if (this.isMedieval) {
        this._initMedievalOnline(this._lastParams);
      } else {
        this._initModernOnline(this._lastParams);
      }
      if (this.field && this.field.resourceMap) {
        if (!this.field.resourceMap._generated) this.field.resourceMap.generate(this.field);
        this.field.resourceMap.buildAgriRoadNetwork(this.field, Boolean(this.isMedieval));
      }
      if (this.economy) this.economy.syncResourceTowns(this);
      if (this.playerFactory) this.playerFactory.syncFromSim(this);
    }

    /** 科技树解锁回调：完全由科技树驱动城市能力与时代转型，彻底告别 T 时代门死锁 */
    _onTechUnlocked(techId) {
      if (!techId) return;
      // v10.3.0 T05(e1_regime) 仍属中世纪鼎盛稳态；跨入 T06 第二时代·工业时代(e2_steel) 才执行中世纪→工业转型！
      if ((techId === 'e2_steel' || techId === 'e2_storage2') && this.isEraEvolution && this.isMedieval) {
        this._transitionMedievalToModern();
      }
      if (techId === 'e2_build3' && !this.isMedieval) {
        // 第二时代 T07 解锁混凝土/水泥：全部中世纪土路进入「水泥路蓝图描边」逐段升级态！
        for (const r of (this.medievalRoadsArchive || [])) {
          if (r && r.roadGrade && !r.preservedHistoric) {
            r.targetGrade = Math.max(r.targetGrade || 0, 1);
            r.needsRoadUpgrade = !this._fastOneShot;
            if (this._fastOneShot) { r.roadGrade.fill(Math.max(1, r.roadGrade[0] || 0)); r.upgraded = true; }
          }
        }
      }
      if (techId === 'e1_build2' && this.isMedieval && !this.medievalWall) {
        this._buildDynamicNonCircularMedievalWall();
        const pfz = this.playerFactory || (this.field && this.field.playerFactoryRef);
        if (!this._fastOneShot && pfz && pfz.active && pfz.enqueueMedievalWallSites) {
          pfz.enqueueMedievalWallSites(this);
        }
      }
      if (techId === 'e3_asphalt' && !this.isMedieval) {
        this._hwPlanNextTryMonth = this.totalMonths;
        for (const r of (this.medievalRoadsArchive || [])) {
          if (r && !r.preservedHistoric && !r.upgraded && (r.tier === 'major' || r.tier === 'arterial')) {
            r.needsAsphaltUpgrade = true;
            if (!r.asphaltUpgraded && r.pts && r.pts.length >= 2) {
              r.asphaltUpgraded = new Uint8Array(r.pts.length - 1).fill(this._fastOneShot ? 1 : 0);
            }
          }
        }
      }
      if (techId === 'e2_power1' || techId === 'e3_city_recycle' || techId === 'e2_build3') {
        this._nextSubcenterTryMonth = this.totalMonths;
      }
    }

    resetTime() {
      this.rebuildFromTensorField(this._lastParams);
    }

    markSegmentBuilt(s) {
      if (s.state === 'built') return;
      // OPEN-40 / RL45 硬底线：非瞬时快进模式下，未规划释放的潜路绝不允许偷跑完工！
      if (!this._fastOneShot && s.state === 'planned' && s._batchReleased === false) return;
      // [OPEN-31 / RL38] 完工前二次硬拦截：绝不允许 CITY_AI 道路在工业禁建区内落地完工
      const pf = this.playerFactory || (this.field && this.field.playerFactoryRef);
      const auth = s.authority || (s.road && s.road.authority) || 'CITY_AI';
      const isPinStub = Boolean(s.road && s.road.isFactoryPinStub);
      if (pf && pf.active && !isPinStub && !(pf.isPlayerAuthority && pf.isPlayerAuthority(auth))) {
        if (pf.intersectsSegment && pf.intersectsSegment(s.a.x, s.a.y, s.b.x, s.b.y, 2)) {
          s.state = 'cancelled';
          return;
        }
      }
      s.state = 'built';
      s.a.birthT = 0; s.b.birthT = 0;
      s.a.state = 'built'; s.b.state = 'built';
      this._builtSegCount++;
      if (s.tier === 'major' || s.tier === 'arterial') this._builtSkeletonCount = (this._builtSkeletonCount || 0) + 1;
      if (s.road) this._builtRoadIds.add(s.road.id);
      const mhD = (this.field && this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const d = Math.hypot(s.b.x - mhD.x, s.b.y - mhD.y);
      if (d > this._maxBuiltR) this._maxBuiltR = d;
      this._newlyBuiltSegs.push(s);
      // v9.12 同步 O(1) 更新 59×59 增量道路密度网格
      if (this._incRoadCount) {
        const dim = this._incGridDim, half = this._incGridHalf, cell = this._incGridCell;
        const gx = Math.max(0, Math.min(dim - 1, Math.floor((s.b.x + half) / cell)));
        const gy = Math.max(0, Math.min(dim - 1, Math.floor((s.b.y + half) / cell)));
        const idx = gy * dim + gx;
        const w = s.tier === 'major' ? 1.5 : (s.tier === 'arterial' ? 1.0 : 0.7);
        this._incRoadCount[idx] += w;
        if (s.tier === 'major') this._incMajorCount[idx] += 1;
      }
    }

    _recountBuiltStats() {
      let built = 0, skel = 0, maxR = 140;
      const active = [];
      const builtIds = new Set();
      const mhD = (this.field && this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      if (this._incRoadCount) { this._incRoadCount.fill(0); this._incMajorCount.fill(0); }
      const dim = this._incGridDim || 59, half = this._incGridHalf || 6380, cell = this._incGridCell || 220;
      for (let i = 0; i < this.plannedSegments.length; i++) {
        const s = this.plannedSegments[i];
        if (s.a._pruned || s.b._pruned) { s.state = 'cancelled'; continue; }
        if (s.state === 'built') {
          built++;
          if (s.tier === 'major' || s.tier === 'arterial') skel++;
          if (s.road) builtIds.add(s.road.id);
          const d = Math.hypot(s.b.x - mhD.x, s.b.y - mhD.y);
          if (d > maxR) maxR = d;
          if (this._incRoadCount) {
            const gx = Math.max(0, Math.min(dim - 1, Math.floor((s.b.x + half) / cell)));
            const gy = Math.max(0, Math.min(dim - 1, Math.floor((s.b.y + half) / cell)));
            const idx = gy * dim + gx;
            this._incRoadCount[idx] += (s.tier === 'major' ? 1.5 : (s.tier === 'arterial' ? 1.0 : 0.7));
            if (s.tier === 'major') this._incMajorCount[idx] += 1;
          }
        } else if (s.state === 'planned') {
          s._wsVer = -1;
          s.hitCross = false;
          active.push(s);
        }
      }
      this._builtSegCount = built;
      this._builtSkeletonCount = skel;
      this._maxBuiltR = maxR;
      this._builtRoadIds = builtIds;
      this.activePlannedSegments = active;
      this._builtCacheDirty = true;
      this._cacheEpoch++;
      this._hwPlanNextTryMonth = this.totalMonths;
    }

    /** v9.13 战争状态切换（纯事件驱动：WAR_START 冻结民用扩张 / WAR_END 触发战后局部重建） */
    setWartime(isWar) {
      if (isWar) {
        this.worldState = 'WARTIME';
        if (this.eventBus) this.eventBus.emit('WAR_START', {});
      } else {
        const hasZones = Boolean(this.recon && this.recon.zones && this.recon.zones.length > 0);
        this.worldState = hasZones ? 'RECONSTRUCTION' : 'PEACE';
        if (hasZones && this.recon) {
          for (const z of this.recon.zones) {
            if (z.state === 'waiting' && z.cooldownWaves > 3) z.cooldownWaves = 3;
          }
        }
        if (this.eventBus) this.eventBus.emit('WAR_END', { queuedZones: hasZones ? this.recon.zones.length : 0 });
      }
    }

    /** v9.13 同步所有局部发展单元（主城 + 一级中心 + 二级中心）的去时间化局部承载力 Ki */
    _syncLocalRegionModels() {
      const prev = new Map();
      for (const m of (this.regionModels || [])) prev.set(m.id, m);
      const next = [];
      const hb0 = (this.field && this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const addModel = (id, level, x, y, radius, eta) => {
        const old = prev.get(id);
        const Ki = this.targetDensityMap ? this.targetDensityMap.computeRegionCapacity(x, y, radius) : (level === 2 ? 180 : 900);
        next.push({
          id, level, x, y, radius,
          eta: eta !== undefined ? eta : 1.0,
          Ki,
          Ni: old ? old.Ni : 0,
          ui: old ? old.ui : 0,
          dripAccum: old ? old.dripAccum : 0,
        });
      };
      addModel('main', 0, hb0.x, hb0.y, this.isMedieval ? 900 : 3200, 1.05);
      for (let i = 0; i < (this.subcenters || []).length; i++) {
        const sc = this.subcenters[i];
        const r = sc.level === 1 ? 3375 : 740;
        addModel(sc.id || `sc_${i}`, sc.level === 1 ? 1 : 2, sc.x, sc.y, r, sc.eta || 1.0);
      }
      this.regionModels = next;
    }

    /** v9.23 实测指定城镇/中心周边已建道路真实直径（米） */
    getNodeBuiltDiameter(cx, cy, searchR = 1100) {
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, ptsCnt = 0;
      const r2 = searchR * searchR;
      const roads = this.timedRoads || [];
      for (let i = 0; i < roads.length; i++) {
        const pts = roads[i].pts;
        if (!pts || pts.length < 2) continue;
        for (let k = 0; k < pts.length; k += 2) {
          const p = pts[k];
          if (p.birthT > 0.5) continue;
          const dx = p.x - cx, dy = p.y - cy;
          if (dx * dx + dy * dy <= r2) {
            if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
            ptsCnt++;
          }
        }
      }
      if (ptsCnt < 6) return 0;
      return Math.max(maxX - minX, maxY - minY);
    }

    /** v9.23 统计指定卫星镇与主城之间已建成的独立地面张量通道数（横向分桶 >= 240m） */
    countGroundCorridorsToMain(hub) {
      const mh = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const dx = hub.x - mh.x, dy = hub.y - mh.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 600) return 2;
      const ux = dx / dist, uy = dy / dist;
      const px = -uy, py = ux;
      const midDist = dist * 0.45;
      const bandHalf = Math.min(820, dist * 0.28);
      const latBuckets = new Set();
      const roads = this.timedRoads || [];
      for (let i = 0; i < roads.length; i++) {
        const r = roads[i];
        if (r.tier === 'minor' || !r.pts || r.pts.length < 2) continue;
        for (let k = 0; k < r.pts.length; k += 2) {
          const p = r.pts[k];
          if (p.birthT > 0.5) continue;
          const rx = p.x - mh.x, ry = p.y - mh.y;
          const along = rx * ux + ry * uy;
          if (Math.abs(along - midDist) > bandHalf) continue;
          const lat = rx * px + ry * py;
          if (Math.abs(lat) > 2200) continue;
          latBuckets.add(Math.round(lat / 240));
        }
      }
      return latBuckets.size;
    }

    /** v9.23 统计 T08 卫星镇达标数（直径>=500m 且与主城地面通道>=2条） */
    getT08CorridorProgress() {
      const farHubs = (this.field.hubs || []).filter((h, idx) => idx > 0 && h.era !== 'medieval_near');
      let readyTowns = 0, corridorTowns = 0;
      for (let i = 0; i < farHubs.length; i++) {
        const h = farHubs[i];
        const diam = this.getNodeBuiltDiameter(h.x, h.y, 1050);
        if (diam >= 500) {
          readyTowns++;
          if (this.countGroundCorridorsToMain(h) >= 2) corridorTowns++;
        }
      }
      const needTowns = Math.min(2, Math.max(1, farHubs.length));
      return { totalFar: farHubs.length, readyTowns, corridorTowns, needTowns };
    }

    /** v9.23 统计指定一级中心的 Voronoi 自身实测直径与自有二级中心数（用于 T09->T10 触发天府） */
    getPrimaryCenterProgress(idx = 0) {
      const p1s = (this.subcenters || []).filter((s) => s.level === 1);
      const sc = p1s[idx];
      if (!sc) return { exists: false, diamM: 0, ownL2: 0, ownPts: 0 };
      const mh = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, ownPts = 0;
      const r2 = 2400 * 2400;
      const roads = this.timedRoads || [];
      for (let i = 0; i < roads.length; i++) {
        const r = roads[i];
        if (!r.pts || r.pts.length < 2) continue;
        for (let k = 0; k < r.pts.length; k += 2) {
          const p = r.pts[k];
          if (p.birthT > 0.5) continue;
          const dx = p.x - sc.x, dy = p.y - sc.y;
          const d2 = dx * dx + dy * dy;
          if (d2 > r2) continue;
          const dm2 = (p.x - mh.x) * (p.x - mh.x) + (p.y - mh.y) * (p.y - mh.y);
          if (d2 > dm2 * 0.85) continue;
          if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
          ownPts++;
        }
      }
      const rawDiam = ownPts >= 20 ? Math.max(maxX - minX, maxY - minY) : 0;
      const diamM = ownPts >= 160 ? rawDiam : Math.min(rawDiam, rawDiam * (ownPts / 160));
      const ownL2 = (this.subcenters || []).filter((s) => {
        if (s.level === 1) return false;
        if (sc.id && s.parentId === sc.id) return true;
        const dSc = Math.hypot(s.x - sc.x, s.y - sc.y);
        const dMh = Math.hypot(s.x - mh.x, s.y - mh.y);
        return dSc < 2800 && dSc < dMh * 0.92;
      }).length;
      return { exists: true, id: sc.id, diamM, ownL2, ownPts };
    }

    /** O(1) 级从 59×59 增量密度网格读取指定区域的当前已建量 Ni（去时间化） */
    _measureRegionBuilt(reg) {
      if (!this._incRoadCount) return 0;
      const dim = this._incGridDim || 59, half = this._incGridHalf || 6380, cell = this._incGridCell || 220;
      const gx0 = Math.max(0, Math.floor((reg.x - reg.radius + half) / cell));
      const gx1 = Math.min(dim - 1, Math.ceil((reg.x + reg.radius + half) / cell));
      const gy0 = Math.max(0, Math.floor((reg.y - reg.radius + half) / cell));
      const gy1 = Math.min(dim - 1, Math.ceil((reg.y + reg.radius + half) / cell));
      const r2 = reg.radius * reg.radius;
      let sum = 0;
      for (let gy = gy0; gy <= gy1; gy++) {
        const wy = -half + (gy + 0.5) * cell;
        const dy = wy - reg.y;
        const row = gy * dim;
        for (let gx = gx0; gx <= gx1; gx++) {
          const wx = -half + (gx + 0.5) * cell;
          const dx = wx - reg.x;
          if (dx * dx + dy * dy <= r2) sum += this._incRoadCount[row + gx];
        }
      }
      return sum;
    }

    _ingestPlanned(segs) {
      if (this.isMedieval && segs) { for (let _mi = 0; _mi < segs.length; _mi++) { if (segs[_mi]) segs[_mi]._medievalEraOrigin = true; } }
      if (!segs || !segs.length) return;
      const pf = this.playerFactory || (this.field && this.field.playerFactoryRef);
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || !s.a || !s.b) continue;
        // [OPEN-31 / RL38] 自动城市AI(CITY_AI)与模拟玩家AI(PLAYER_AI)严格解耦硬门控：
        // 凡未授权 PLAYER_AI/PLAYER_AGENT 且非工业引脚接驳路的线段，严禁进入任一工业区（旧厂区/新厂区）！
        const auth = s.authority || (s.road && s.road.authority) || 'CITY_AI';
        const isPinStub = Boolean(s.road && s.road.isFactoryPinStub);
        if (pf && pf.active && !isPinStub && !(pf.isPlayerAuthority && pf.isPlayerAuthority(auth))) {
          if (pf.intersectsSegment && pf.intersectsSegment(s.a.x, s.a.y, s.b.x, s.b.y, 4)) {
            s.state = 'cancelled';
            continue;
          }
        }
        // v10.5.0 问题2修复：严禁三级路(minor)充当城际/镇际连通干道，一律升格为二级(arterial)
        if (s.tier === 'minor' && (s.isTownAccessRoad || s.isTownCoreCross)) {
          s.tier = 'arterial';
          if (s.road) s.road.tier = 'arterial';
        }
        if (!s._uid) s._uid = `u${this._uidSeq++}_${Math.round(s.a.x)}_${Math.round(s.a.y)}_${Math.round(s.b.x)}_${Math.round(s.b.y)}`;
        if (s.plannedMonth === undefined) s.plannedMonth = this.totalMonths;
        this.plannedSegments.push(s);
        if (s.state === 'planned') this.activePlannedSegments.push(s);
        if (!this._trackedRoadIds.has(s.road.id)) {
          this._trackedRoadIds.add(s.road.id);
          this.timedRoads.push(s.road);
        }
      }
    }

    /** 玩家在暂停状态下划定禁建区后：立即取消被占用蓝图并实时绕开重算 */
    /**
     * [OPEN-34 / RL39] 资源小镇断头毛刺拓扑修剪 + 缺失三级路补齐：
     * 1) 对所有资源小镇(hubs[1..]) 半径 480m 内的非通道/非玩家路网做 8m 量化度统计，
     *    迭代剪除度=1的悬空死胡同毛刺（保留城际联络道、高速、工业引脚与玩家道路）；
     * 2) 若现代阶段某资源小镇三级路占比过低(<10%)，触发局部张量场二级+三级补齐。
     */
    pruneTownDanglingSpikes(radius = 480, maxPasses = 5) {
      const hubs = (this.field && this.field.hubs) ? this.field.hubs.slice(1) : [];
      if (!hubs.length || !this.timedRoads || !this.timedRoads.length) return 0;

      // 先为缺失二级(86m)骨架或三级(44m)支路的现代小镇做局部张量场 RK4 精准补齐（boundsBox 限域 + 自动吸附闭合）
      if (!this.isMedieval && this.gen && this.gen._spawnHorizonStream && this.gen.expandSpecificTips) {
        for (const h of hubs) {
          let artCnt = 0, minCnt = 0;
          for (const r of this.timedRoads) {
            if (!r || !r.pts || r.pts.length < 2) continue;
            let hasInTown = false;
            for (let k = 0; k < r.pts.length; k += 2) {
              if (r.pts[k].birthT <= 0.5 && Math.hypot(r.pts[k].x - h.x, r.pts[k].y - h.y) <= 440) { hasInTown = true; break; }
            }
            if (!hasInTown) continue;
            if (r.tier === 'arterial') artCnt++;
            else if (r.tier === 'minor') minCnt++;
          }
          if (artCnt >= 2 && minCnt >= 3) continue;
          const t = this.field.sample ? this.field.sample(h.x, h.y) : null;
          const v1 = t ? t.getMajor() : { x: 1, y: 0 };
          const v2 = t ? t.getMinor() : { x: 0, y: 1 };
          const artSep = ((this.gen._hCfgs && this.gen._hCfgs.arterial && this.gen._hCfgs.arterial.dSep) || 86) * 2.25;
          const minSep = ((this.gen._hCfgs && this.gen._hCfgs.minor && this.gen._hCfgs.minor.dSep) || 44) * 1.95;
          const localTips = [];
          const spawnLocal = (sx, sy, isMaj, tier) => {
            const beforeLen = (this.gen._hTips[tier] || []).length;
            const rd = this.gen._spawnHorizonStream(sx, sy, isMaj, tier, true, 0.02);
            if (rd && this.gen._hTips[tier]) {
              for (let ti = beforeLen; ti < this.gen._hTips[tier].length; ti++) {
                localTips.push(this.gen._hTips[tier][ti]);
              }
            }
          };
          if (artCnt < 2) {
            for (const sgn of [-1, 1]) {
              spawnLocal(h.x + v2.x * artSep * sgn, h.y + v2.y * artSep * sgn, true, 'arterial');
              spawnLocal(h.x + v1.x * artSep * sgn, h.y + v1.y * artSep * sgn, false, 'arterial');
            }
          }
          if (minCnt < 3) {
            for (const sgn of [-1, 1]) {
              const mx = h.x + v1.x * minSep * sgn + v2.x * minSep * 0.5;
              const my = h.y + v1.y * minSep * sgn + v2.y * minSep * 0.5;
              spawnLocal(mx, my, true, 'minor');
              spawnLocal(mx, my, false, 'minor');
            }
          }
          if (localTips.length) {
            const extra = this.gen.expandSpecificTips(localTips, 1.0, this.activeCorridors || [], 16, {
              boundsBox: { minX: h.x - 360, maxX: h.x + 360, minY: h.y - 360, maxY: h.y + 360 }
            });
            this._ingestPlanned(extra);
            if (this._fastOneShot) {
              for (const s of extra) {
                if (s && s.state === 'planned') this.markSegmentBuilt(s);
              }
            }
          }
        }
      }

      const nearAnyTown = (x, y) => {
        for (let hi = 0; hi < hubs.length; hi++) {
          if (Math.hypot(x - hubs[hi].x, y - hubs[hi].y) <= radius) return true;
        }
        return false;
      };
      const quant = (x, y) => `${Math.round(x / 8)},${Math.round(y / 8)}`;

      let totalPruned = 0;
      for (let pass = 0; pass < maxPasses; pass++) {
        // 统计全图已建路段顶点度数（8m 量化，兼容 T 字路口吸附容差）
        const deg = new Map();
        const addEdge = (ka, kb) => {
          if (ka === kb) return;
          if (!deg.has(ka)) deg.set(ka, new Set());
          if (!deg.has(kb)) deg.set(kb, new Set());
          deg.get(ka).add(kb);
          deg.get(kb).add(ka);
        };
        for (let i = 0; i < this.timedRoads.length; i++) {
          const r = this.timedRoads[i];
          if (!r || !r.pts || r.pts.length < 2) continue;
          for (let k = 0; k < r.pts.length - 1; k++) {
            const a = r.pts[k], b = r.pts[k + 1];
            if (a.birthT > 0.5 || b.birthT > 0.5) continue;
            addEdge(quant(a.x, a.y), quant(b.x, b.y));
          }
        }

        let passPruned = 0;
        for (let i = 0; i < this.timedRoads.length; i++) {
          const r = this.timedRoads[i];
          if (!r || !r.pts || r.pts.length < 2) continue;
          if (r.isFactoryPinStub || r.isPlayerBuilt || r.authority === 'PLAYER_AI' || r.authority === 'PLAYER_AGENT') continue;
          if (r.isTownAccessRoad) continue;

          // 检查道路首尾端是否为落在资源小镇范围内的度=1毛刺叶节点
          let firstBuilt = -1, lastBuilt = -1;
          for (let k = 0; k < r.pts.length; k++) {
            if (r.pts[k].birthT <= 0.5) {
              if (firstBuilt < 0) firstBuilt = k;
              lastBuilt = k;
            }
          }
          if (firstBuilt < 0 || lastBuilt <= firstBuilt) continue;

          // 剪除尾端毛刺
          const tail = r.pts[lastBuilt];
          if (nearAnyTown(tail.x, tail.y) && (deg.get(quant(tail.x, tail.y))?.size || 0) === 1) {
            tail.birthT = 99;
            tail.state = 'cancelled';
            tail._pruned = true;
            passPruned++;
          }
          // 剪除首端毛刺
          if (lastBuilt - firstBuilt >= 1) {
            const head = r.pts[firstBuilt];
            if (head.birthT <= 0.5 && nearAnyTown(head.x, head.y) && (deg.get(quant(head.x, head.y))?.size || 0) === 1) {
              head.birthT = 99;
              head.state = 'cancelled';
              head._pruned = true;
              passPruned++;
            }
          }
        }
        totalPruned += passPruned;
        if (passPruned === 0) break;
      }

      if (totalPruned > 0) {
        // 同步取消关联 plannedSegments 中已被剪除的毛刺段
        for (let i = 0; i < (this.plannedSegments ? this.plannedSegments.length : 0); i++) {
          const s = this.plannedSegments[i];
          if (s && s.a && s.b && (s.a._pruned || s.b._pruned)) {
            s.state = 'cancelled';
          }
        }
        this._builtCacheDirty = true;
        this._graphDirty = true;
        this._recountBuiltStats();
      }
      return totalPruned;
    }

    onPlayerPlanChanged() {
      let cancelled = 0;
      const act = this.activePlannedSegments;
      for (let i = act.length - 1; i >= 0; i--) {
        const s = act[i];
        if (s.a._pruned || s.b._pruned) {
          s.state = 'cancelled'; act[i] = act[act.length - 1]; act.pop(); continue;
        }
        if (s.state !== 'planned') { act[i] = act[act.length - 1]; act.pop(); continue; }
        const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
        if (this.field.inPlayerZone(mx, my, 4) || this.field.inPlayerZone(s.b.x, s.b.y, 4)) {
          s.state = 'cancelled'; act[i] = act[act.length - 1]; act.pop();
          cancelled++;
        }
      }
      if (this.field.highwayNet && this.field.highwayNet.onPlayerZoneChanged) {
        const hwC = this.field.highwayNet.onPlayerZoneChanged(this);
        if (hwC > 0) this._syncHighwaysFromNet();
      }
      this.gen.injectPlayerPortalsHorizon();
      const extra = this.gen.expandHorizonTo(this.horizonR, this.activeCorridors);
      this._ingestPlanned(extra);
      this._graphDirty = true;
      this._updateStats();
      return cancelled;
    }

    /** OPEN-29 / RL37: 戴森球级统一物理时钟（1× = 1 现实秒 = 2 游戏分钟 = 120 游戏秒，最小显示单位 10 分钟，每 60 游戏分钟=1小时触发 1 次宏观结算） */
    stepGameMinutes(minutes, maxMs = 6) {
      const m = Math.max(0, Number(minutes) || 0);
      this.totalMinutes = (this.totalMinutes || 0) + m;
      if (this.tech && !this._fastOneShot && this.tech.stepPlanetMinutes) {
        this.tech.stepPlanetMinutes(m, this);
      }
      this._minAccum = (this._minAccum || 0) + m;
      this.totalHours = this.totalMinutes / 60;
      const wholeMin = Math.floor(this.totalMinutes);
      const _calTotalMonths = Math.floor(wholeMin / 1440); // OPEN-39 / RL44: 1 昼夜 = 1 日历月，12 昼夜 = 1 年
      this.day = _calTotalMonths + 1;
      this.calYear = Math.floor(_calTotalMonths / 12) + 1;
      this.calMonth = (_calTotalMonths % 12) + 1;
      this.annualPopGrowthRate = (window.STELLAR_ECONOMY_CONFIG && window.STELLAR_ECONOMY_CONFIG.POPULATION_FOOD_CONFIG && window.STELLAR_ECONOMY_CONFIG.POPULATION_FOOD_CONFIG.earlyAnnualPopGrowthRate) || 0.25;
      this.hour = Math.floor((wholeMin % 1440) / 60);
      this.minute = wholeMin % 60;
      this.minute10 = Math.floor(this.minute / 10) * 10;
      this.totalDays = this.totalMinutes / 1440 + 1;
      const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      let guard = 0;
      while (this._minAccum >= 60 && guard < 12) {
        this._minAccum -= 60;
        this.stepMonth();
        guard++;
        if (maxMs > 0) {
          const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          if (now - t0 >= maxMs) {
            if (this._minAccum > 59.5) this._minAccum = 59.5;
            if (window.PerfStats) window.PerfStats.budgetClamps++;
            break;
          }
        }
      }
    }

    stepHours(hours, maxMs = 6) {
      this.stepGameMinutes((Number(hours) || 0) * 60, maxMs);
    }

    stepDays(days, maxMs = 6) {
      this.stepGameMinutes((Number(days) || 0) * 1440, maxMs);
    }

    stepMonths(count) {
      const n = Math.max(1, Math.min(120, Math.round(count)));
      for (let i = 0; i < n; i++) this.stepMonth();
    }

    stepMonth() {
      this.totalMonths++;
      const minMinutes = Math.max(0, (this.totalMonths - 1) * 60);
      if ((this.totalMinutes || 0) < minMinutes) {
        this.totalMinutes = minMinutes;
        this.totalHours = this.totalMinutes / 60;
        const wholeMin = Math.floor(this.totalMinutes);
        this.day = Math.floor(wholeMin / 1440) + 1;
        this.hour = Math.floor((wholeMin % 1440) / 60);
        this.minute = wholeMin % 60;
        this.minute10 = Math.floor(this.minute / 10) * 10;
        this.totalDays = this.totalMinutes / 1440 + 1;
      }
      if (this._recordBpTrend) this._recordBpTrend();
      this.month++;
      if (this.month > 12) { this.month = 1; this.year++; }
      this._graphDirty = true;

      // 1. 科技树与资源经济先行推进（全游戏底层唯一驱动源，绝不依赖 T 时代节点！）
      if (this.tech && !this._fastOneShot) this.tech.stepMonth(this);
      if (this.economy) this.economy.stepMonth(this);

      // 2. 按当前科技状态推进城市蓝图与建设
      if (this.isMedieval) {
        this._stepMedievalMonth();
      } else {
        this._stepModernMonth();
        if (this.isEraEvolution) this._stepCoreModernization();
      }
      if (this.recon) this.recon.tick(this);

      // 3. 时代节点管理器仅作为纯只读上层观测器，绝不影响底层逻辑！
      if (this.timeline && this.timeline.tick) this.timeline.tick(this);

      // 4. 港口与铁路严格由科技树解锁驱动（e1_port / e2_steelship / e2_train）
      const hasPortTech = Boolean(this.tech && this.tech.hasUnlocked('e1_port'));
      const hasRailTech = Boolean(this.tech && this.tech.hasUnlocked('e2_train'));
      if (this.maritimeNet && hasPortTech) this.maritimeNet.syncFromCityState(this);
      if (this.railNet && !this.isMedieval && hasRailTech) this.railNet.syncFromCityState(this);
      if (this.playerFactory) this.playerFactory.syncFromSim(this);
      const _nowMsRg = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      if (this.skelCoverage && (this._fastOneShot || this.skelCoverage.lastUpdateMonth < 0 || (_nowMsRg - (this._lastSkelRebuildMs || 0)) >= 650) && (this.totalMonths % 3 === 0 || this.skelCoverage.lastUpdateMonth < 0)) {
        this._lastSkelRebuildMs = _nowMsRg;
        this.skelCoverage.rebuildFromSim(this);
        // v10.7.0 三场联动（二级辐射场 + 疏密场 + 张量场）：每 6 月自动识别二级盲区并沿张量场主/次方向补种二级网格！
        // v10.8.0 废除每6月乱塞不闭合短线的暴力补种（避免破坏DCEL闭合与饿死三级路），仅保留辐射场实时计算与监测
        if (false && !this.isMedieval && !this._fastOneShot && this.gen && (this.totalMonths % 6 === 0)) {
          const seeds = this.skelCoverage.findSkeletonDeficitSeeds(this, 10);
          if (seeds.length > 0) {
            const newTips = [];
            for (let si = 0; si < seeds.length; si++) {
              const sd = seeds[si];
              if (this.gen._spawnHorizonStream) {
                const t1 = this.gen._spawnHorizonStream(sd.x, sd.y, true, 'arterial', true, 0);
                const t2 = this.gen._spawnHorizonStream(sd.x, sd.y, false, 'arterial', true, 0);
                if (t1) newTips.push(t1);
                if (t2) newTips.push(t2);
                if (si % 3 === 0) {
                  const tm1 = this.gen._spawnHorizonStream(sd.x, sd.y, true, 'major', true, 0);
                  if (tm1) newTips.push(tm1);
                }
              }
            }
            if (newTips.length > 0 && this.gen.expandSpecificTips) {
              this._ingestPlanned(this.gen.expandSpecificTips(newTips, this.horizonR, this.activeCorridors, 28));
            }
          }
        }
      }
      if (this.field && this.field.resourceMap && this.field.resourceMap.updateAgriRoadProgress && (this._fastOneShot || (this.totalMonths % 2 === 0))) {
        this.field.resourceMap.updateAgriRoadProgress(this);
      }
      if (this.zoningMap && this.zoningMap.updateFromSim && (this.totalMonths % 4 === 0) && (this._fastOneShot || (_nowMsRg - (this._lastZoningUpdateMs || 0)) >= 800)) { this._lastZoningUpdateMs = _nowMsRg; this.zoningMap.updateFromSim(this, false); }
      if (this.diagLogger && this.diagLogger.enabled && (this.totalMonths % 6 === 0)) this.diagLogger.audit(this, 'month');
      if (this.warfare && this.warfare.active) {
        this.warfare.stepCombatTick(this);
      } else if (this.warfare && this.warfare.showTerritoryView && (this.totalMonths % 3 === 0)) {
        this.warfare.syncPeacetimeTerritory(this);
      }
      this._updateStats();
    }

    /** 当前阶段的活跃蓝图批次是否已全部修建完毕（供 EraTimelineManager 严格时序门控调用） */
    isCurrentStageBlueprintsDone() {
      // v9.67.0 修复 T01 永久活锁：只要当前微批次已建成 >= 80% 且非城墙在建期，不再因连续新派出的普通道路工地永久卡死时代跃迁！
      if (!this._fastOneShot && this.playerFactory && this.playerFactory.active && this.playerFactory.activeBuildSites) {
        const hasWallSite = this.playerFactory.activeBuildSites.some((st) => st.isWallSite);
        if (hasWallSite) return false;
        const pct = this.scheduler ? (this.scheduler.lastBatchCompletionPct || 0) : 100;
        const hasCitySites = this.playerFactory.activeBuildSites.some((st) => st.seg && !st.seg.isTownCoreCross && !st.seg.isTownAccessRoad);
        const justDone = Boolean(this.scheduler && this.scheduler._batchCompletedThisMonth);
        if (hasCitySites && pct < 80 && !justDone) return false;
      }
      if (this.scheduler && this.scheduler._batchCompletedThisMonth) return true;
      return !this.scheduler || this.scheduler.isCurrentBatchComplete();
    }

    /** 玩家自修/一键放置路网模板后：持久化玩家道路并立即触发局部区域蓝图重算！ */
    addPlayerRoads(newRoads = []) {
      if (!newRoads || !newRoads.length) return { cancelledCount: 0, newBlueprintSegs: 0, portalCount: 0 };
      for (const r of newRoads) {
        this.playerRoads.push(r);
      }
      const res = this.scheduler
        ? this.scheduler.replanAfterPlayerRoadEdit(this, newRoads)
        : { cancelledCount: 0, newBlueprintSegs: 0, portalCount: 0 };
      this._graphDirty = true;
      // P1-3：玩家新修道路必须让交通影子图重建，否则工厂永远 connected=false、商品车发不出。
      if (this.traffic) {
        this.traffic._shadow = null;
        if (this.traffic.markDirty) this.traffic.markDirty();
      }
      this._updateStats();
      return res;
    }

    clearPlayerRoads() {
      this.playerRoads = [];
      this.lastReplanBox = null;
      this._graphDirty = true;
      if (this.traffic) {
        this.traffic._shadow = null;
        if (this.traffic.markDirty) this.traffic.markDirty();
      }
      this._updateStats();
    }

    replanAfterPlayerRoadEdit(playerRoads = []) {
      return this.addPlayerRoads(playerRoads);
    }

    runOneShotFullMap() {
      this.rebuildFromTensorField(this._lastParams);
      this._fastOneShot = true;
      const targetMs = this.isMedieval && !this.isEraEvolution ? 'T05' : 'T11';
      if (this.tech && this.tech.unlockForMilestone) this.tech.unlockForMilestone(targetMs, this);
      if (this.economy && this.economy.bootstrapForFastJump) this.economy.bootstrapForFastJump(this);
      const transM = (this.field.eraParams && this.field.eraParams.eraTransitionMonth) || 30;
      const steps = this.isEraEvolution ? (transM + 175) : (this.isMedieval ? 56 : 145);
      for (let i = 0; i < steps; i++) this.stepMonth();
      this._fastOneShot = false;
    }

    /* ===================== 1. 中世纪古城纯路网真增量引擎 ===================== */
    _initMedievalOnline(params) {
      this.treasury = 60;
      this.monthlyIncome = 18;
      this.builtR = 0.22;
      this.horizonR = 0.27;

      const hubs = this.field.hubs || [];
      this._corridorOrder = [];
      for (let i = 1; i < hubs.length; i++) {
        if (hubs[i].era === 'modern_far') continue; // 远郊现代资源点开局即在地图上，留待现代科技解锁！
        this._corridorOrder.push(i);
      }
      if (!(this.field.randConfig && this.field.randConfig.townOrder === false)) for (let i = this._corridorOrder.length - 1; i > 0; i--) {
        const j = Math.floor(this._rng() * (i + 1));
        const tmp = this._corridorOrder[i]; this._corridorOrder[i] = this._corridorOrder[j]; this._corridorOrder[j] = tmp;
      }
      if (this._corridorOrder.length > 0) {
        const h1 = hubs[this._corridorOrder[0]];
        this.activeCorridors.push({ x: h1.x, y: h1.y, weight: 0.88, hubIdx: this._corridorOrder[0], activatedHub: false });
      }
      if (this._corridorOrder.length > 1) {
        const h2 = hubs[this._corridorOrder[1]];
        this.activeCorridors.push({ x: h2.x, y: h2.y, weight: 0.45, hubIdx: this._corridorOrder[1], activatedHub: false });
      }

      this.gen.initHorizonOnline(params || { majorSep: 96, arterialSep: 54, minorSep: 28 });
      if (this.targetDensityMap) this.targetDensityMap.bakeFull(this.field, this);
      this._syncLocalRegionModels();
      this._ingestPlanned(this.gen.expandHorizonTo(this.horizonR, this.activeCorridors));
      this._commitMedievalSegments();
      this._updateStats();
    }

    _commitMedievalSegments() {
      const mw = this.field.medievalWallRef;
      const mhC = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const fVer = (this.field._lutVersion || 0) + (this.field._fieldVersion || 0);
      let corrHash = this.activeCorridors.length;
      for (let ci = 0; ci < this.activeCorridors.length; ci++) {
        const c = this.activeCorridors[ci];
        corrHash = ((corrHash * 31) ^ ((c.hubIdx || 0) << 2) ^ (c.activatedHub ? 1 : 0) ^ (Math.round((c.weight || 0) * 100) << 8)) | 0;
      }
      const curWaveVer = (((this._corridorsVersion || 0) * 1009) ^ (fVer * 37) ^ corrHash ^ ((this._unlockedTradeHubIdx ? this._unlockedTradeHubIdx.size : 0) << 6) ^ 0x5a5a) | 0;
      const hasEarlyTech = Boolean(this.tech && (this.tech.hasUnlocked('e1_wood') || this.tech.hasUnlocked('e1_storage1')));
      const actVillages = [];
      for (const hIdx of this._unlockedTradeHubIdx) {
        const vh = this.field.hubs[hIdx];
        if (vh) actVillages.push(vh);
      }
      const res = this.scheduler.stepBuildStreets(this, true, (s, mx, my) => {
        // v9.62.0 资源小镇核心十字路与小镇↔工业区/主城联络土路享有最高优先级，豁免 T01 波前与支路拦截！
        if (s.isTownCoreCross || s.isTownAccessRoad || s.isInterCenterBridge) return 'buildable';
        // 科技门控：未解锁「伐木与木板」或「一级存储」前仅修建城心主骨架，解锁后自然放开城内三级微巷
        if (!hasEarlyTech && s.tier === 'minor') return 'skip';
        let ws;
        if (s._wsVer === curWaveVer) {
          ws = s._wsVal;
        } else {
          ws = this.gen.getWaveScore(mx, my, s.tier, this.activeCorridors);
          s._wsVal = ws;
          s._wsVer = curWaveVer;
        }
        let nearActVillage = false;
        for (let vi = 0; vi < actVillages.length; vi++) {
          const vh = actVillages[vi];
          const vdx = mx - vh.x, vdy = my - vh.y;
          if (vdx * vdx + vdy * vdy < 290 * 290) { nearActVillage = true; break; }
        }
        const mdx = mx - mhC.x, mdy = my - mhC.y;
        const dCore2 = mdx * mdx + mdy * mdy;
        if (!nearActVillage && dCore2 > 180 * 180 && ws > this.builtR) return 'skip';

        if (dCore2 > 240 * 240 && s.tier !== 'major' && !s.hitCross) {
          if (!this.gen.hasCrossRoadNear(mx, my, s.road.id, 72)) return 'skip';
          s.hitCross = true;
        }
        if (mw && mw.innerPoly && mw.outerPoly) {
          const aIn = window.PolyClip.pointInConvexPoly(s.a.x, s.a.y, mw.innerPoly);
          const bIn = window.PolyClip.pointInConvexPoly(s.b.x, s.b.y, mw.innerPoly);
          const aOut = window.PolyClip.pointInConvexPoly(s.a.x, s.a.y, mw.outerPoly);
          const bOut = window.PolyClip.pointInConvexPoly(s.b.x, s.b.y, mw.outerPoly);
          if (aIn !== bIn || (!aIn && aOut) || (!bIn && bOut)) return 'cancel';
          if (!aIn) {
            let dOuterHub = 1e9;
            for (let hi = 1; hi < this.field.hubs.length; hi++) {
              const dh = Math.hypot(mx - this.field.hubs[hi].x, my - this.field.hubs[hi].y);
              if (dh < dOuterHub) dOuterHub = dh;
            }
            let nearGateSuburb = false;
            for (const g of this.medievalGates) {
              if (Math.hypot(mx - (g.x + g.nx * 90), my - (g.y + g.ny * 90)) < 175) { nearGateSuburb = true; break; }
            }
            const angSk = Math.atan2(my, mx);
            const skLim = 475 * (1 + 0.20 * Math.sin(angSk * 2 + this.field.seed * 0.73) + 0.13 * Math.cos(angSk * 3 - this.field.seed * 0.41));
            const inOuterSkirt = dCore2 < skLim * skLim && s.tier === 'major';
            if (dOuterHub > 250 && !nearGateSuburb && !inOuterSkirt) return 'cancel';
          }
        }
        return 'buildable';
      });
      this._activeBuildingStreets = res.builtStreets;
    }

    _isMedievalTerrainBlocked(x, y, pad = 22) {
      const tm = this.field && this.field.terrain;
      if (!tm) return false;
      return tm.isRoadBlocked(x, y, pad);
    }

    _findDryMedievalPath(ax, ay, bx, by) {
      // v9.6 以起终点中点为中心的 55m 局部陆地 BFS（覆盖全图任意自选开局点，绝不因偏离原点被截断或穿湖！）
      const cx = (ax + bx) * 0.5, cy = (ay + by) * 0.5;
      const step = 55;
      const half = 2400;
      const dim = Math.floor((half * 2) / step) + 1;
      const toGX = (v) => Math.max(1, Math.min(dim - 2, Math.round((v - cx + half) / step)));
      const toGY = (v) => Math.max(1, Math.min(dim - 2, Math.round((v - cy + half) / step)));
      const toWX = (g) => cx + g * step - half;
      const toWY = (g) => cy + g * step - half;
      const sx = toGX(ax), sy = toGY(ay), ex = toGX(bx), ey = toGY(by);
      const sIdx = sy * dim + sx, eIdx = ey * dim + ex;
      const prev = new Int32Array(dim * dim);
      prev.fill(-1);
      const q = new Int32Array(dim * dim);
      let h = 0, t = 0;
      q[t++] = sIdx; prev[sIdx] = sIdx;
      let found = false;
      const dirs = [1, -1, dim, -dim, dim + 1, dim - 1, -dim + 1, -dim - 1];
      while (h < t) {
        const u = q[h++];
        if (u === eIdx) { found = true; break; }
        const ux = u % dim, uy = (u / dim) | 0;
        for (const d of dirs) {
          const v = u + d;
          const vx = v % dim, vy = (v / dim) | 0;
          if (vx < 1 || vx >= dim - 1 || vy < 1 || vy >= dim - 1) continue;
          if (Math.abs(vx - ux) > 1 || Math.abs(vy - uy) > 1) continue;
          if (prev[v] !== -1) continue;
          if (v !== eIdx && (this._isMedievalTerrainBlocked(toWX(vx), toWY(vy), 26) || this._isMedievalTerrainBlocked((toWX(ux) + toWX(vx)) * 0.5, (toWY(uy) + toWY(vy)) * 0.5, 22))) continue;
          prev[v] = u;
          q[t++] = v;
        }
      }
      if (!found) return null;
      const raw = [];
      let cur = eIdx;
      while (cur !== sIdx && raw.length < 300) {
        raw.push({ x: toWX(cur % dim), y: toWY((cur / dim) | 0), birthT: 0 });
        cur = prev[cur];
      }
      raw.push({ x: ax, y: ay, birthT: 0 });
      raw.reverse();
      // 一次柔和拉普拉斯中点平滑（验证不落水）
      for (let i = 1; i < raw.length - 1; i++) {
        const nx = (raw[i - 1].x + raw[i].x * 2 + raw[i + 1].x) * 0.25;
        const ny = (raw[i - 1].y + raw[i].y * 2 + raw[i + 1].y) * 0.25;
        if (!this._isMedievalTerrainBlocked(nx, ny, 18)) {
          raw[i].x = nx; raw[i].y = ny;
        }
      }
      return raw;
    }

    _unlockEarlyMedievalTradeRoad(hubIdx) {
      if (this._unlockedTradeHubIdx.has(hubIdx)) return;
      const oh = this.field.hubs[hubIdx];
      if (!oh) return;
      this._unlockedTradeHubIdx.add(hubIdx);
      // v9.70.0 废弃旧版突兀出现的土路商道：直接使用新版蓝图规划连接资源小镇的弯曲土路，并激活村庄生长！
      const pf = this.playerFactory;
      if (pf && pf.enabled) {
        if (this._activatedHubIndices) this._activatedHubIndices.add(hubIdx);
        if (this.gen && this.gen.activateHubHorizon) {
          this.gen.activateHubHorizon({ x: oh.x, y: oh.y, role: 'village' });
        }
        return;
      }

      const mh = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const dirLen = Math.hypot(oh.x - mh.x, oh.y - mh.y) || 1;
      const ux = (oh.x - mh.x) / dirLen, uy = (oh.y - mh.y) / dirLen;
      const startX = mh.x + ux * 95, startY = mh.y + uy * 95;
      const endX = oh.x + ux * 75, endY = oh.y + uy * 75;
      const pts = [];
      const steps = 18;
      const dx = endX - startX, dy = endY - startY;
      const len = Math.hypot(dx, dy) || 1;
      const px = -dy / len, py = dx / len;
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const bend = Math.sin(f * Math.PI) * 34 * (hubIdx % 2 === 0 ? 1 : -1);
        pts.push({ x: startX + dx * f + px * bend, y: startY + dy * f + py * bend, birthT: 0 });
      }
      let finalPts = pts;
      const tmT = this.field && this.field.terrain;
      if (tmT && ((tmT.bayField && tmT.bayField.active) || (tmT.features && tmT.features.length > 0))) {
        let hitWater = false;
        for (let k = 0; k < pts.length - 1 && !hitWater; k++) {
          for (let sub = 0; sub <= 4; sub++) {
            const sx = pts[k].x + (pts[k + 1].x - pts[k].x) * (sub / 4);
            const sy = pts[k].y + (pts[k + 1].y - pts[k].y) * (sub / 4);
            if (this._isMedievalTerrainBlocked(sx, sy, 22)) { hitWater = true; break; }
          }
        }
        if (hitWater) {
          let dryPath = this._findDryMedievalPath(mh.x, mh.y, oh.x, oh.y);
          // v9.16 若近郊小村恰好落入湖泊/沼泽/山体，先在周围 280m 内寻找最近干陆岸点重连；仍无干陆通路则登记跳过，绝不卡死 T03！
          if (!dryPath || dryPath.length < 2) {
            outerDry: for (let rad = 70; rad <= 280; rad += 70) {
              for (let a = 0; a < 12; a++) {
                const ang = (a / 12) * Math.PI * 2;
                const tx = oh.x + Math.cos(ang) * rad, ty = oh.y + Math.sin(ang) * rad;
                if (!this._isMedievalTerrainBlocked(tx, ty, 20)) {
                  const cand = this._findDryMedievalPath(mh.x, mh.y, tx, ty);
                  if (cand && cand.length >= 2) { dryPath = cand; oh.x = tx; oh.y = ty; break outerDry; }
                }
              }
            }
          }
          if (!dryPath || dryPath.length < 2) {
            if (!this._skippedTradeHubIdx) this._skippedTradeHubIdx = new Set();
            this._skippedTradeHubIdx.add(hubIdx);
            return;
          }
          finalPts = dryPath;
        }
      }
      // v7.3 一级商道同样必须先出蓝色规划蓝图，再逐月向外铺设，到达小村后才触发村落路网蓝图！
      this.tradeRoads.push({
        birthT: 0, pts: finalPts, hubIdx, kind: 'resource',
        state: 'planned', plannedMonth: this.totalMonths, builtIdx: 0, villageActivated: false,
      });
      this.field.medievalTradeRoadsRef = this.tradeRoads;
    }

    _buildMedievalFarmAccessRoads() {
      if (this._farmRoadsBuilt) return;
      this._farmRoadsBuilt = true;
      // v9.70.0 玩家工业区蓝图土路体系启用时，不再突兀刷出旧版随机农田土路！
      if (this.playerFactory && this.playerFactory.active) return;
      // 自动寻找当前随机资源小村之间的 2 个最大空旷角度扇区，绝不与任意资源干道并行重叠！
      const hubAngles = [];
      for (let i = 1; i < (this.field.hubs || []).length; i++) {
        const mhF0 = this.field.hubs[0] || { x: 0, y: 0 };
        hubAngles.push(Math.atan2(this.field.hubs[i].y - mhF0.y, this.field.hubs[i].x - mhF0.x));
      }
      hubAngles.sort((a, b) => a - b);
      const gaps = [];
      for (let i = 0; i < hubAngles.length; i++) {
        const a1 = hubAngles[i];
        const a2 = i + 1 < hubAngles.length ? hubAngles[i + 1] : hubAngles[0] + Math.PI * 2;
        gaps.push({ mid: a1 + (a2 - a1) * 0.5, span: a2 - a1 });
      }
      gaps.sort((a, b) => b.span - a.span);
      const tmF = this.field && this.field.terrain;
      const isTerrain = Boolean(tmF && ((tmF.bayField && tmF.bayField.active) || (tmF.features && tmF.features.length > 0)));
      const farmAngles = gaps.slice(0, isTerrain ? 6 : 2).filter((g) => g.span > (isTerrain ? 0.45 : 0.72)).map((g) => g.mid);
      if (!farmAngles.length) farmAngles.push(-1.54);
      let addedFarm = 0;
      for (let fi = 0; fi < farmAngles.length; fi++) {
        if (isTerrain && addedFarm >= 2) break;
        const ang = farmAngles[fi];
        const ux = Math.cos(ang), uy = Math.sin(ang);
        const px = -uy, py = ux;
        const pts = [];
        for (let s = 0; s <= 12; s++) {
          const f = s / 12;
          const r = 110 + f * 640;
          const bend = Math.sin(f * Math.PI) * 24 * (fi === 0 ? 1 : -1);
          const mhF1 = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
          const wx = mhF1.x + ux * r + px * bend, wy = mhF1.y + uy * r + py * bend;
          if (isTerrain && this._isMedievalTerrainBlocked(wx, wy, 24)) break;
          pts.push({ x: wx, y: wy, birthT: 0 });
        }
        if (isTerrain) {
          if (pts.length < 5) continue;
          const dLen = Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].y - pts[0].y);
          if (dLen < 200) continue;
        }
        this.tradeRoads.push({ birthT: 0, pts, hubIdx: -1, kind: 'farm', state: 'planned', plannedMonth: this.totalMonths, builtIdx: 0, villageActivated: true });
        addedFarm++;
      }
      this.field.medievalTradeRoadsRef = this.tradeRoads;
    }

    _buildDynamicNonCircularMedievalWall() {
      const rng = this._rng;
      const sides = this.field.wallSidesCount || 10;
      const wallAxis = this.field.wallAxisAngle !== undefined ? this.field.wallAxisAngle : 0.65;
      // v7.1 城墙不写死半径：直接按各扇区真实已建【三级道路（minor）】外缘轮廓计算（并自然包裹内圈 ~60% 密区，留外圈 40% 稀疏区在城外！）
      const mhW = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      let townMaxR = 320;
      for (const s of this.plannedSegments) {
        if (s.state !== 'built') continue;
        const d = Math.hypot(s.b.x - mhW.x, s.b.y - mhW.y);
        if (d < 850 && d > townMaxR) townMaxR = d;
      }
      const maxCoreR = Math.max(220, Math.min(440, townMaxR * 0.62));
      const sectorMinorPts = Array.from({ length: sides }, () => []);
      const sectorAllPts = Array.from({ length: sides }, () => []);
      for (const s of this.plannedSegments) {
        if (s.state !== 'built') continue;
        const d = Math.hypot(s.b.x - mhW.x, s.b.y - mhW.y);
        if (d < 45 || d > maxCoreR) continue;
        let a = Math.atan2(s.b.y - mhW.y, s.b.x - mhW.x);
        if (a < 0) a += Math.PI * 2;
        const idx = Math.floor((a / (Math.PI * 2)) * sides) % sides;
        sectorAllPts[idx].push(d);
        if (s.tier === 'minor') sectorMinorPts[idx].push(d);
      }

      const sectorR = new Array(sides).fill(0);
      for (let i = 0; i < sides; i++) {
        const arr = sectorMinorPts[i].length >= 2 ? sectorMinorPts[i] : sectorAllPts[i];
        if (arr.length) {
          arr.sort((x, y) => x - y);
          // 取 90% 分位外缘，贴合真实三级路网轮廓又不会被单根长毛刺拉畸形
          sectorR[i] = arr[Math.min(arr.length - 1, Math.floor(arr.length * 0.90))];
        }
      }

      const wallVerts = [];
      for (let i = 0; i < sides; i++) {
        const prev = sectorR[(i + sides - 1) % sides];
        const cur = sectorR[i];
        const next = sectorR[(i + 1) % sides];
        const a = (i / sides) * Math.PI * 2 + 0.14;
        const neighborAvg = (prev + next) * 0.5;
        // 保留真实各方向非对称凹凸轮廓（长短轴比可达 1.4:1），拒绝过度拉圆成圆饼！
        const axisStretch = 1.0 + 0.20 * Math.cos((a - wallAxis) * 2) + 0.08 * Math.sin((a + wallAxis) * 3);
        const measured = cur > 40 ? Math.max(cur * axisStretch, neighborAvg * 0.58) : Math.max(165, neighborAvg * 0.78 * axisStretch);
        let r = Math.max(155, Math.min(maxCoreR * 1.18, measured + 18 + (rng() - 0.5) * 14));
        const tmW = this.field && this.field.terrain;
        if (tmW && ((tmW.bayField && tmW.bayField.active) || (tmW.features && tmW.features.length > 0))) {
          // v8.7 严禁中世纪城墙落水或上山：沿射线向陆地回缩至安全干陆岸线内侧！
          while (r > 55 && this._isMedievalTerrainBlocked(mhW.x + Math.cos(a) * r, mhW.y + Math.sin(a) * r, 28)) {
            r -= 14;
          }
        }
        wallVerts.push({ x: mhW.x + Math.cos(a) * r, y: mhW.y + Math.sin(a) * r });
      }

      const sortedPts = wallVerts.slice().sort((p, q) => p.x === q.x ? p.y - q.y : p.x - q.x);
      const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
      const lo = [], hi = [];
      for (const p of sortedPts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
      for (let i = sortedPts.length - 1; i >= 0; i--) { const p = sortedPts[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
      lo.pop(); hi.pop();
      const convexVerts = lo.concat(hi);
      if (convexVerts.length >= 6) {
        wallVerts.length = 0;
        for (const v of convexVerts) wallVerts.push(v);
      }
      const tmE = this.field && this.field.terrain;
      if (tmE && ((tmE.bayField && tmE.bayField.active) || (tmE.features && tmE.features.length > 0)) && wallVerts.length >= 4) {
        // 二次边段干陆校核：防止凹形海湾处相邻两个干陆角点的连线跨过水面！
        for (let pass = 0; pass < 8; pass++) {
          let adjusted = false;
          for (let ei = 0; ei < wallVerts.length; ei++) {
            const va = wallVerts[ei];
            const vb = wallVerts[(ei + 1) % wallVerts.length];
            let edgeWet = false;
            for (let s = 1; s <= 7; s++) {
              const t = s / 8;
              const ex = va.x + (vb.x - va.x) * t;
              const ey = va.y + (vb.y - va.y) * t;
              if (this._isMedievalTerrainBlocked(ex, ey, 20)) { edgeWet = true; break; }
            }
            if (edgeWet) {
              va.x = mhW.x + (va.x - mhW.x) * 0.90; va.y = mhW.y + (va.y - mhW.y) * 0.90;
              vb.x = mhW.x + (vb.x - mhW.x) * 0.90; vb.y = mhW.y + (vb.y - mhW.y) * 0.90;
              adjusted = true;
            }
          }
          if (!adjusted) break;
        }
      }
      const wallSides = wallVerts.length;
      const avgRadius = wallVerts.reduce((acc, v) => acc + Math.hypot(v.x - mhW.x, v.y - mhW.y), 0) / wallSides;

      const usedEdges = new Set();
      this.medievalGates = [];
      for (let ti = 0; ti < this.tradeRoads.length; ti++) {
        const tr = this.tradeRoads[ti];
        let hitEdge = -1, hitPt = null;
        for (let pi = 0; pi < tr.pts.length - 1 && hitEdge < 0; pi++) {
          for (let ei = 0; ei < wallSides; ei++) {
            if (usedEdges.has(ei)) continue;
            const res = segIntersect(tr.pts[pi], tr.pts[pi + 1], wallVerts[ei], wallVerts[(ei + 1) % wallSides]);
            if (res) { hitEdge = ei; hitPt = res; break; }
          }
        }
        if (hitEdge < 0) {
          const endPt = tr.pts[tr.pts.length - 1];
          const targetAng = Math.atan2(endPt.y, endPt.x);
          let bestDiff = 1e9;
          for (let ei = 0; ei < wallSides; ei++) {
            if (usedEdges.has(ei)) continue;
            const a = wallVerts[ei], b = wallVerts[(ei + 1) % wallSides];
            const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
            let diff = Math.abs(Math.atan2(my, mx) - targetAng);
            if (diff > Math.PI) diff = Math.PI * 2 - diff;
            if (diff < bestDiff) { bestDiff = diff; hitEdge = ei; hitPt = { x: mx, y: my }; }
          }
        }
        if (hitEdge >= 0 && hitPt) {
          usedEdges.add(hitEdge);
          const a = wallVerts[hitEdge], b = wallVerts[(hitEdge + 1) % wallSides];
          const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          const tx = (b.x - a.x) / len, ty = (b.y - a.y) / len;
          let nx = -ty, ny = tx;
          if (nx * hitPt.x + ny * hitPt.y < 0) { nx = -nx; ny = -ny; }
          this.medievalGates.push({ edgeIdx: hitEdge, hubIdx: tr.hubIdx, x: hitPt.x, y: hitPt.y, tx, ty, nx, ny, gateWidth: 42 });
        }
      }

      const innerPoly = window.PolyClip.insetConvexPoly(wallVerts, 14);
      const outerPoly = window.PolyClip.insetConvexPoly(wallVerts, -14);
      // v9.66.0 围墙全段必须先出蓝图（builtSides: 0），由橙色马车运建材 + 粉色工人逐段砌筑！
      const initBuiltSides = this._fastOneShot ? wallVerts.length : 0;
      this.medievalWall = {
        birthT: 0,
        verts: wallVerts,
        avgRadius,
        gates: this.medievalGates,
        builtSides: initBuiltSides,
        sideProgress: new Array(wallVerts.length).fill(initBuiltSides > 0 ? 1 : 0),
      };
      this.field.medievalWallRef = { verts: wallVerts, innerPoly, outerPoly, gates: this.medievalGates };

      this._clipMedievalRoadsByWall(innerPoly, outerPoly);
      for (const g of this.medievalGates) {
        const gx = g.x + g.nx * 88, gy = g.y + g.ny * 88;
        if (!this._isMedievalTerrainBlocked(gx, gy, 20)) {
          this.gen.activateHubHorizon({ x: gx, y: gy, role: 'suburb' });
        }
      }
    }

    _clipMedievalRoadsByWall(innerPoly, outerPoly) {
      const isOutsideMasonry = (x, y) => !window.PolyClip.pointInConvexPoly(x, y, outerPoly);
      const newTimedRoads = [];
      for (const r of this.timedRoads) {
        if (!r.pts || r.pts.length < 2) continue;
        let curZone = 0, curPts = [];
        const flush = () => {
          if (curPts.length >= 2) newTimedRoads.push({ id: this.gen.nextStreamId++, tier: r.tier, pts: curPts });
          curPts = [];
        };
        for (const p of r.pts) {
          const z = window.PolyClip.pointInConvexPoly(p.x, p.y, innerPoly) ? 1 : (isOutsideMasonry(p.x, p.y) ? 2 : 0);
          if (z === 0) { flush(); curZone = 0; }
          else if (z !== curZone) { flush(); curZone = z; curPts.push(p); }
          else curPts.push(p);
        }
        flush();
      }
      this.timedRoads = newTimedRoads;

      for (const s of this.plannedSegments) {
        if (s.state === 'cancelled') continue;
        const aIn = window.PolyClip.pointInConvexPoly(s.a.x, s.a.y, innerPoly);
        const bIn = window.PolyClip.pointInConvexPoly(s.b.x, s.b.y, innerPoly);
        if (aIn && bIn) continue;
        if (!aIn && !bIn && isOutsideMasonry(s.a.x, s.a.y) && isOutsideMasonry(s.b.x, s.b.y)) continue;
        s.state = 'cancelled';
      }
    }

    _advanceMedievalTradeRoads() {
      for (const tr of this.tradeRoads) {
        if (tr.state === 'built') continue;
        // 至少先完整展示 1 个月蓝色规划蓝图，禁止突然出现！
        if ((this.totalMonths - (tr.plannedMonth || 0)) < 1) continue;
        tr.builtIdx = Math.min(tr.pts.length - 1, (tr.builtIdx || 0) + 6);
        if (tr.builtIdx >= tr.pts.length - 1) {
          tr.state = 'built';
          if (!tr.villageActivated && tr.hubIdx > 0) {
            tr.villageActivated = true;
            const oh = this.field.hubs[tr.hubIdx];
            if (oh) {
              this._activatedHubIndices.add(tr.hubIdx);
              const existing = this.activeCorridors.find((c) => c.hubIdx === tr.hubIdx);
              if (existing) { existing.weight = 1.0; existing.activatedHub = true; }
              else this.activeCorridors.push({ x: oh.x, y: oh.y, weight: 1.0, hubIdx: tr.hubIdx, activatedHub: true });
              this._corridorsVersion = (this._corridorsVersion || 0) + 1;
              this.gen.activateHubHorizon(oh);
            }
          }
        }
      }
      // 同步推进最外层「三级稀疏·农田笼络细路」蓝图 -> 实线铺设（消耗真实木材石料，绝不免费白嫖！）
      for (const fl of (this.farmlandLanes || [])) {
        if (fl.state === 'built') continue;
        if ((this.totalMonths - (fl.plannedMonth || 0)) < 1) continue;
        if (!this._fastOneShot && this.economy) {
          const res = this.economy.reserveConstructionCost('medieval_minor');
          if (!res.ok) continue;
        }
        fl.builtIdx = Math.min(fl.pts.length - 1, (fl.builtIdx || 0) + (this._fastOneShot ? 6 : 3));
        if (fl.builtIdx >= fl.pts.length - 1) fl.state = 'built';
      }
    }

    /**
     * v7.4 中世纪三级疏密最外层「农田笼络探索细路」：
     * 城内最密(含三级) -> 城外次密(仅二级) -> 最外圈三级稀疏(很细的微弯乡村土路，向外微扩 135~260m 并柔和拐弯连成不规则农田预留区块！)
     */
    _planMedievalFarmlandEnclosures() {
      if (this._farmlandLanesPlanned) return;
      this._farmlandLanesPlanned = true;

      // 1. 收集城外二级路网的外缘开放锚点（非对称分布，避开一级商道正中心与城墙内部）
      const candidates = [];
      for (const r of this.timedRoads) {
        if (r.tier === 'minor') continue;
        const builtPts = r.pts.filter((p) => p.state === 'built');
        if (builtPts.length < 2) continue;
        for (const endIdx of [0, builtPts.length - 1]) {
          const p = builtPts[endIdx];
          const prev = endIdx === 0 ? builtPts[1] : builtPts[builtPts.length - 2];
          const mhE = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
          const d = Math.hypot(p.x - mhE.x, p.y - mhE.y);
          if (d < 340 || d > 660) continue;
          const dx = p.x - prev.x, dy = p.y - prev.y;
          const dl = Math.hypot(dx, dy) || 1;
          // 只取真正朝外伸出的末端
          if ((dx * (p.x - mhE.x) + dy * (p.y - mhE.y)) / (dl * d) < 0.25) continue;
          candidates.push({ x: p.x, y: p.y, ux: dx / dl, uy: dy / dl, ang: Math.atan2(p.y - mhE.y, p.x - mhE.x), r: d });
        }
      }
      if (candidates.length < 4) return;
      candidates.sort((a, b) => b.r - a.r);

      const anchors = [];
      for (const c of candidates) {
        if (anchors.length >= 7) break;
        const tooClose = anchors.some((a) => {
          let da = Math.abs(a.ang - c.ang);
          if (da > Math.PI) da = Math.PI * 2 - da;
          return da < 0.56 || Math.hypot(a.x - c.x, a.y - c.y) < 220;
        });
        if (!tooClose) anchors.push(c);
      }
      anchors.sort((a, b) => a.ang - b.ang);
      if (anchors.length < 3) return;

      // 2. 从每个锚点向外伸出柔和弯折的探索细路（140m ~ 260m，不死直！）
      const tips = [];
      for (let i = 0; i < anchors.length; i++) {
        const a = anchors[i];
        const extLen = 140 + this._rng() * 115; // 外扩一点点，绝不太远，为农田预留恰当进深
        const curveSign = (i % 2 === 0 ? 1 : -1);
        const turnBias = (0.24 + this._rng() * 0.28) * curveSign;
        const endAng = Math.atan2(a.uy, a.ux) + turnBias;
        const ex = a.x + Math.cos(endAng) * extLen;
        const ey = a.y + Math.sin(endAng) * extLen;
        const mx = (a.x + ex) * 0.5 - Math.sin(endAng) * (24 + this._rng() * 24) * curveSign;
        const my = (a.y + ey) * 0.5 + Math.cos(endAng) * (24 + this._rng() * 24) * curveSign;

        const pts = [];
        const steps = 10;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps, omt = 1 - t;
          const fx = omt * omt * a.x + 2 * omt * t * mx + t * t * ex;
          const fy = omt * omt * a.y + 2 * omt * t * my + t * t * ey;
          if (this._isMedievalTerrainBlocked(fx, fy, 18)) break;
          pts.push({ x: fx, y: fy });
        }
        if (pts.length < 4) continue;
        const lastP = pts[pts.length - 1];
        this.farmlandLanes.push({
          pts, kind: 'explore', state: 'planned',
          plannedMonth: this.totalMonths, builtIdx: 0,
        });
        tips.push({ x: lastP.x, y: lastP.y, ang: Math.atan2(lastP.y, lastP.x), anchor: a });
      }

      // 3. 柔和弯折的「农田笼络横连细路」：把相邻外延探索路（按非对称跳过 1~2 处开口）连起来，自然圈出不规则农田区块！
      const skipIdx = Math.floor(this._rng() * tips.length);
      for (let i = 0; i < tips.length; i++) {
        if (i === skipIdx) continue; // 故意留出 1 处自然开口，彻底打破圆形闭合感！
        const t1 = tips[i];
        const t2 = tips[(i + 1) % tips.length];
        const span = Math.hypot(t2.x - t1.x, t2.y - t1.y);
        if (span > 620 || span < 120) continue;
        // 微微向外拱出或向内收弯的田埂缓弧
        const mx0 = (t1.x + t2.x) * 0.5, my0 = (t1.y + t2.y) * 0.5;
        const ml = Math.hypot(mx0, my0) || 1;
        const bulge = (i % 2 === 0 ? 1 : -0.45) * (28 + this._rng() * 38);
        const cx = mx0 + (mx0 / ml) * bulge;
        const cy = my0 + (my0 / ml) * bulge;

        const pts = [];
        const steps = 12;
        let encWet = false;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps, omt = 1 - t;
          const fx = omt * omt * t1.x + 2 * omt * t * cx + t * t * t2.x;
          const fy = omt * omt * t1.y + 2 * omt * t * cy + t * t * t2.y;
          if (this._isMedievalTerrainBlocked(fx, fy, 18)) { encWet = true; break; }
          pts.push({ x: fx, y: fy });
        }
        if (encWet || pts.length < 4) continue;
        this.farmlandLanes.push({
          pts, kind: 'enclosure', state: 'planned',
          plannedMonth: this.totalMonths + 1, builtIdx: 0, // 探索路先出蓝图，次月再出横向笼络细路蓝图！
        });
      }
    }

    _stepMedievalMonth() {
      this._advanceMedievalTradeRoads();
      const tech = this.tech;
      const hasWood = Boolean(tech && (tech.hasUnlocked('e1_wood') || tech.hasUnlocked('e1_storage1')));
      const hasWheat = Boolean(tech && tech.hasUnlocked('e1_wheat'));
      const hasMine = Boolean(tech && tech.hasUnlocked('e1_mine1'));
      const hasBuild2 = Boolean(tech && tech.hasUnlocked('e1_build2'));
      const hasPlow = Boolean(tech && tech.hasUnlocked('e1_plow'));

      // 科技驱动近郊资源村商道：解锁「一级挖掘：采石采矿」后逐月连通近郊资源小镇
      if (hasMine) {
        for (let k = 0; k < this._corridorOrder.length; k++) {
          const hIdx = this._corridorOrder[k];
          if (!this._unlockedTradeHubIdx.has(hIdx)) {
            this._unlockEarlyMedievalTradeRoad(hIdx);
            break; // 每月激活 1 座近郊资源村，平稳铺开蓝图
          }
        }
      }
      if ((hasWheat || hasMine) && !this._farmRoadsBuilt) {
        this._buildMedievalFarmAccessRoads();
      }

      // 扩张上限完全由科技树决定，不再由 T01-T04 阶段卡死！
      const maxHorizon = hasBuild2 ? 0.74 : (hasMine ? 0.60 : (hasWood ? 0.48 : 0.34));

      this._commitMedievalSegments();
      const builtNowMed = this._builtSegCount || 0;
      const medPacedExpand = this.builtR < maxHorizon
        && (builtNowMed - (this._builtAtLastMedExpand || 0) >= 14)
        && (this.totalMonths - (this._lastMedExpandMonth || 0) >= 2);
      if (this._fastOneShot || this.scheduler.isCurrentBatchComplete() || medPacedExpand) {
        this._builtAtLastMedExpand = builtNowMed;
        this._lastMedExpandMonth = this.totalMonths;
        const stepDelta = hasMine ? 0.042 : 0.048;
        if (this.builtR < maxHorizon) {
          this.builtR = Math.min(maxHorizon, this.builtR + stepDelta);
          this.horizonR = Math.min(maxHorizon + 0.035, this.builtR + 0.032);
        }
        if (this.field.terrain && this.field.terrain.portPortals && this.field.terrain.portPortals.length) {
          for (const pt of this.field.terrain.portPortals) {
            if (this.gen.spawnOutwardContinuation) this.gen.spawnOutwardContinuation(pt.x, pt.y, pt.dx, pt.dy, 'major', true);
          }
        }
        this._ingestPlanned(this.gen.expandHorizonTo(this.horizonR, this.activeCorridors));
      }

      // 科技驱动中世纪非圆石砌城墙：解锁「建造 II：石质砖瓦与城墙」后出蓝图并由石砖/工人逐段砌筑
      if (hasBuild2) {
        if (!this.medievalWall) {
          this._buildDynamicNonCircularMedievalWall();
          const pfz0 = this.playerFactory || (this.field && this.field.playerFactoryRef);
          if (!this._fastOneShot && pfz0 && pfz0.active && pfz0.resourceGateEnabled && pfz0.enqueueMedievalWallSites) {
            pfz0.enqueueMedievalWallSites(this);
          }
        } else if (this.medievalWall.builtSides < this.medievalWall.verts.length) {
          const pfz = this.playerFactory || (this.field && this.field.playerFactoryRef);
          if (this._fastOneShot || !pfz || !pfz.active || !pfz.resourceGateEnabled || !pfz.enqueueMedievalWallSites) {
            this.medievalWall.builtSides = Math.min(this.medievalWall.verts.length, this.medievalWall.builtSides + 2);
            if (this.medievalWall.sideProgress) {
              for (let wi = 0; wi < this.medievalWall.builtSides; wi++) this.medievalWall.sideProgress[wi] = 1;
            }
          } else {
            // 正常演进下由实体运料队运石砖 + 粉色工人逐段砌筑，绝不凭空跳过蓝图！
            pfz.enqueueMedievalWallSites(this);
          }
        }
      }
      // 解锁「牛耕与大面积农田」或城墙起步/缺粮时规划外围农田笼络路网
      if ((hasPlow || (this.economy && this.economy.needsMoreFarmland && hasWheat)) && !this._farmlandLanesPlanned) {
        this._planMedievalFarmlandEnclosures();
      }
      this._updateStats();
    }

    /* ===================== 2. 现代 15km 多中心纯路网真增量引擎 ===================== */
    _initModernOnline(params) {
      this.field.highwayNet.clear();
      this.field.highways = this.field.highwayNet.edges;
      this.field.interchanges = [];
      this._allHwCandidates = [];
      this._allIcCandidates = [];
      this.timedHighways = [];
      this.timedInterchanges = [];
      this.timedServiceICs = [];
      this.field.highwayPull = 0.0;

      this.treasury = 90;
      this.monthlyIncome = 24;
      this.builtR = 0.055;
      this.horizonR = 0.082;

      const hubs = this.field.hubs || [];
      this._corridorOrder = [];
      for (let i = 1; i < hubs.length; i++) this._corridorOrder.push(i);
      if (!(this.field.randConfig && this.field.randConfig.townOrder === false)) for (let i = this._corridorOrder.length - 1; i > 0; i--) {
        const j = Math.floor(this._rng() * (i + 1));
        const tmp = this._corridorOrder[i]; this._corridorOrder[i] = this._corridorOrder[j]; this._corridorOrder[j] = tmp;
      }
      if (this._corridorOrder.length > 0) {
        const h1 = hubs[this._corridorOrder[0]];
        this.activeCorridors.push({ x: h1.x, y: h1.y, weight: 0.80, hubIdx: this._corridorOrder[0], activatedHub: false });
      }

      this.gen.initHorizonOnline(params || { majorSep: 175, arterialSep: 92, minorSep: 50 });
      // v7.3 转型当月只展示现代延续干道与核心三级补密蓝图，严禁同帧跳过蓝图直接落地！
      this._ingestPlanned(this.gen.expandHorizonTo(this.horizonR, this.activeCorridors));
      this._updateStats();
    }

    /**
     * 科技驱动高速门控：完全由科技树「沥青公路与立体高速 (e3_asphalt)」解锁，
     * 彻底移除旧版 T09/段数/直径硬门槛死锁！
     */
    /**
     * RL33 延后高速需求门控：科技解锁(e3_mine2 + e3_asphalt)仅赋予修建权，
     * 必须等路上实机机动车数量达标且出现局部拥堵（或超高车流兜底）才立项开工下一条高速！
     */
    _isHighwayDemandReady() {
      const mat = this.getMainCityMaturity ? this.getMainCityMaturity() : null;
      if (!(this.tech && this.tech.hasUnlocked('e3_mine2') && this.tech.hasUnlocked('e3_asphalt') && mat && mat.readyForSubcenters)) {
        return false;
      }
      if (this._fastOneShot) return true;
      const fl = (this.economy && this.economy.craftedFleet) || {};
      if ((fl.car || 0) < 60 || (fl.truck || 0) < 15) return false;
      const tlSt = (this.traffic && this.traffic.stats) || {};
      const act = (this.playerFactory && this.playerFactory.getActiveVehicleCounts) ? this.playerFactory.getActiveVehicleCounts() : {};
      const onRoadCars = Math.max(Math.floor(tlSt.onRoadCars || 0), Math.floor(tlSt.activeCars || 0));
      const onRoadTrucks = Math.floor(act.onRoadTrucks || 0);
      const onRoadMotorized = onRoadCars + onRoadTrucks;
      const avgVC = Number(tlSt.avgVC || 0);
      const congestedEdges = Number(tlSt.congestedEdges || 0);
      if (onRoadMotorized < 40) return false;
      // 真实局部拥堵触发（congestedEdges >= 8 或 avgVC >= 0.42），或高车流(>=90)防极宽地形死锁兜底
      return Boolean(congestedEdges >= 8 || avgVC >= 0.42 || onRoadMotorized >= 90);
    }

    _syncHighwaysFromNet() {
      const net = this.field.highwayNet;
      this.field.highways = net.edges;
      this.field.interchanges = net.getInterchanges();
      this.timedHighways = net.edges.map((e) => ({
        id: e.id, kind: e.kind, purpose: e.purpose, pts: e.pts, birthT: 0,
      }));
      this.timedInterchanges = this.field.interchanges.map((ic) => ({ ...ic, birthT: 0 }));
      this.timedServiceICs = (net.getServiceICs() || []).map((ic) => ({ ...ic, birthT: 0 }));
      this.plannedHighways = (net.plannedCorridors || []).map((bp) => ({
        id: bp.id, kind: bp.kind, purpose: bp.purpose, pts: bp.pts.slice(bp.builtIdx), state: bp.state,
      }));
      if (this.timedHighways.length > 0) {
        this.field.highwayPull = Math.min(0.62, 0.20 + this.timedHighways.length * 0.06);
      }
      this._hwProgressVer = (this._hwProgressVer || 0) + 1;
      this._graphDirty = true;
    }

    _stepDynamicHighwayPlanner() {
      const built = this.field.highwayNet.planNextCorridor(this);
      if (built) {
        this._syncHighwaysFromNet();
      }
      return built;
    }

    _unlockModernHighwayForHub(hubIdx) {
      const hubs = this.field.hubs || [];
      const hub = hubs[hubIdx];
      if (!hub) return false;

      this._activatedHubIndices.add(hubIdx);
      const ex = this.activeCorridors.find((c) => c.hubIdx === hubIdx);
      if (ex) { ex.weight = 1.0; ex.activatedHub = true; }
      else this.activeCorridors.push({ x: hub.x, y: hub.y, weight: 1.0, hubIdx, activatedHub: true });
      this._corridorsVersion = (this._corridorsVersion || 0) + 1;
      this.gen.activateHubHorizon(hub);
      if (this.industrialZones && !this.isMedieval) this.industrialZones.spawnForHub(hub, this);
      // v9.24 100% 原生张量场由卫星镇边缘向主城方向自然相向延伸（附着于小镇端点、零悬空断线、零假折线！）
      if (hubIdx > 0 && hub.era !== 'medieval_near') {
        const mh = hubs[0] || { x: 0, y: 0 };
        const dx = mh.x - hub.x, dy = mh.y - hub.y;
        const dist = Math.hypot(dx, dy) || 1;
        const ux = dx / dist, uy = dy / dist, px = -uy, py = ux;
        for (const side of [-1, 1]) {
          const sx = hub.x + ux * 160 + px * (side * 140);
          const sy = hub.y + uy * 160 + py * (side * 140);
          if (!this.field.inPlayerZone(sx, sy, 20)) {
            this.gen.spawnOutwardContinuation(sx, sy, ux, uy, 'major', true);
          }
          // 同时从主城外缘向卫星镇方向顺张量场相向延伸，形成双向有机走廊
          const mx0 = mh.x - ux * Math.min(1850, dist * 0.35) + px * (side * 220);
          const my0 = mh.y - uy * Math.min(1850, dist * 0.35) + py * (side * 220);
          if (!this.field.inPlayerZone(mx0, my0, 20) && !(this.field.terrain && this.field.terrain.isRoadBlocked && this.field.terrain.isRoadBlocked(mx0, my0, 20))) {
            this.gen.spawnOutwardContinuation(mx0, my0, -ux, -uy, 'major', true);
          }
        }
        this._ingestPlanned(this.gen.expandHorizonTo(Math.max(this.horizonR, 0.62), this.activeCorridors));
      }
      this._hwPlanNextTryMonth = this.totalMonths;

      // v6.4 严禁在城市还没建起来时提前修高速：仅当城市建成规模达标后才按需规划高速！
      if (this._isHighwayDemandReady()) {
        this._stepDynamicHighwayPlanner();
      }
      return true;
    }

    _commitModernSegments() {
      const wallIntact = this.medievalWall && !(this.medievalWall.destroyedSides && this.medievalWall.destroyedSides.some(Boolean));
      const wallVerts = (this.isEraEvolution && wallIntact && this.medievalWall && this.medievalWall.verts) ? this.medievalWall.verts : null;
      let wMinX = 1e9, wMaxX = -1e9, wMinY = 1e9, wMaxY = -1e9;
      if (wallVerts) {
        for (let i = 0; i < wallVerts.length; i++) {
          const v = wallVerts[i];
          if (v.x < wMinX) wMinX = v.x; if (v.x > wMaxX) wMaxX = v.x;
          if (v.y < wMinY) wMinY = v.y; if (v.y > wMaxY) wMaxY = v.y;
        }
      }
      const fVer = (this.field._lutVersion || 0) + (this.field._fieldVersion || 0);
      const eVer = (this.field.highwayNet && this.field.highwayNet.edgesVersion) || 0;
      const curWaveVer = (((this._corridorsVersion || 0) * 1009) ^ (fVer * 37) ^ (this.activeCorridors.length << 12) ^ (Math.round((this.field._matureOuterBoost || 0) * 1000) << 4) ^ (eVer * 13));
      const res = this.scheduler.stepBuildStreets(this, false, (s, mx, my) => {
        if (s.isTownCoreCross || s.isTownAccessRoad) return 'buildable';
        let ws;
        if (s._wsVer === curWaveVer) {
          ws = s._wsVal;
        } else {
          ws = this.gen.getWaveScore(mx, my, s.tier, this.activeCorridors);
          s._wsVal = ws;
          s._wsVer = curWaveVer;
        }
        if (ws > this.builtR) return 'skip';
        if (wallVerts && mx >= wMinX && mx <= wMaxX && my >= wMinY && my <= wMaxY && pointInPoly(mx, my, wallVerts)) {
          return 'cancel';
        }
        return 'buildable';
      });
      this._activeBuildingStreets = res.builtStreets;
    }

    // [Antigravity01] 已彻底删除 Deepseek01 的 `_stepHighSpeedCatchUp()` 跳过资源直建作弊代码！
    // 所有现代街道、卫星镇路网、高速、铁路与工坊 100% 必须消耗真实仓库建材并通过施工队实体建造！

    _stepModernMonth() {
      const connectedRes = this._activatedHubIndices.size - 1;
      this.monthlyIncome = 24 + connectedRes * 32 + Math.round(this.totalMonths * 2.5);
      this.treasury += this.monthlyIncome;

      const tech = this.tech;
      const hasSteel = Boolean(tech && tech.hasUnlocked('e2_steel'));
      const hasBuild3 = Boolean(tech && tech.hasUnlocked('e2_build3'));
      const hasICEMine2 = Boolean(tech && tech.hasUnlocked('e3_mine2'));
      const hasAsphaltHw = Boolean(tech && tech.hasUnlocked('e3_asphalt') && hasICEMine2);
      const hasOil = Boolean(tech && tech.hasUnlocked('e3_oil'));

      // 科技驱动远郊卫星资源小镇激活：
      // 解锁 e2_steel/e2_build3 激活矿业/林业/重工卫星镇；解锁 e3_oil 激活石油卫星镇；绝不依赖 T08 门控！
      if (hasSteel || hasBuild3) {
        const hubs = this.field.hubs || [];
        for (let k = 0; k < this._corridorOrder.length; k++) {
          const hIdx = this._corridorOrder[k];
          if (this._activatedHubIndices.has(hIdx)) continue;
          const hb = hubs[hIdx];
          if (!hb) continue;
          const isOilTown = hb.role === 'oil' || String(hb.label || '').includes('油');
          if (isOilTown && !hasOil) continue;
          this._unlockModernHighwayForHub(hIdx);
          break; // 逐月错峰激活卫星资源镇，保证蓝图与施工队平稳消化
        }
        this._maybeSpawnModernSubcenter();
        const _mh0 = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
        for (const _sc of (this.subcenters || [])) {
          if (_sc && _sc.level === 1 && !_sc._bridgeEnsured) {
            _sc._bridgeEnsured = true;
            this._ensureInterCenterRoadBridge(_sc, _mh0);
            // v10.9.0 RL12 确保所有一级新区（含海湾高新CBD与天河新区）都拥有完整二级骨架种子，绝不沦为三级城中村！
            if (this.gen && this.gen._hCfgs) {
              this.gen._hCfgs.major.maxRoads += 85;
              this.gen._hCfgs.arterial.maxRoads += 155;
              for (let _ri = 0; _ri < 6; _ri++) {
                const _ra = (_ri / 6) * Math.PI * 2 + 0.2;
                const _rx = _sc.x + Math.cos(_ra) * 320, _ry = _sc.y + Math.sin(_ra) * 320;
                if (!this.field.inPlayerZone(_rx, _ry, 20)) {
                  this.gen._spawnHorizonStream(_rx, _ry, _ri % 2 === 0, 'major', true, 0);
                  this.gen._spawnHorizonStream(_rx, _ry, _ri % 2 === 1, 'arterial', true, 0);
                }
                const _ox = _sc.x + Math.cos(_ra + 0.35) * 640, _oy = _sc.y + Math.sin(_ra + 0.35) * 640;
                if (!this.field.inPlayerZone(_ox, _oy, 20)) {
                  this.gen._spawnHorizonStream(_ox, _oy, _ri % 2 === 0, 'arterial', true, 0);
                  this.gen._spawnHorizonStream(_ox, _oy, _ri % 2 === 1, 'arterial', true, 0);
                }
              }
              this._ingestPlanned(this.gen.expandHorizonTo(Math.max(this.horizonR || 0.85, 0.92), this.activeCorridors || []));
            }
          }
        }
      }

      // 科技 + 真实建材驱动高速公路逐段施工（必须解锁 e3_asphalt，且每步消耗真实 沥青+混凝土+钢材！）
      const mainReadyForHw = Boolean(this.getMainCityMaturity && this.getMainCityMaturity().readyForSubcenters);
      if (hasAsphaltHw && mainReadyForHw) {
        if (this.field.highwayNet.plannedCorridors.length > 0) {
          let canBuildHw = this._fastOneShot;
          if (!canBuildHw && this.economy) {
            const res = this.economy.reserveConstructionCost('highway_seg');
            canBuildHw = res.ok;
          }
          if (canBuildHw) {
            const frac = this._fastOneShot ? 0.55 : 0.14;
            this.field.highwayNet.advanceBlueprints(this, frac);
            this._syncHighwaysFromNet();
            if (this.field.highwayNet.plannedCorridors.length === 0) {
              this._lastHwDoneMonth = this.totalMonths;
            }
          }
        } else {
          const cool = this._fastOneShot ? 1 : 4;
          const sinceLast = this.totalMonths - (this._lastHwDoneMonth || 0);
          const backoffReady = this._fastOneShot || this.totalMonths >= (this._hwPlanNextTryMonth || 0);
          // RL33: 每修完一条高速后重新评估真实车流与拥堵；不堵则暂停立项下一条高速！
          if (backoffReady && sinceLast >= cool && this._isHighwayDemandReady()) {
            const ok = this._stepDynamicHighwayPlanner();
            if (!ok) {
              this._hwPlanNextTryMonth = this.totalMonths + 18;
            }
          }
        }
      }

      // 科技决定当前允许展开的最大城市半径波前（无段数硬死锁，伴随实体施工稳步外扩）
      const maxModHorizon = (tech && tech.hasUnlocked('e3_city_recycle')) ? 0.945
        : (hasAsphaltHw ? 0.88
        : (hasICEMine2 ? 0.86
        : ((tech && tech.hasUnlocked('e2_power1')) ? 0.78
        : (hasBuild3 ? 0.66 : (hasSteel ? 0.52 : 0.42)))));

      const slowDown = this.builtR > 0.62 ? 0.55 : 1.0;
      const delta = (hasBuild3 ? 0.022 : 0.016) * slowDown;
      this._commitModernSegments();
      if (this.worldState === 'WARTIME') return;

      const builtNow = this._builtSegCount || 0;
      const builtSinceExpand = builtNow - (this._builtAtLastExpand || 0);
      const noActiveRoadSites = !(this.playerFactory && this.playerFactory.activeBuildSites
        && this.playerFactory.activeBuildSites.some((st) => !!st.seg));
      const expandFallback = noActiveRoadSites && this.scheduler && this.scheduler.lastBatchCompletionPct >= 75
        && (this.totalMonths - (this._lastBuiltRExpandMonth || 0) >= 2);
      // 只要实体建成段持续推进（>= 36 段）且距上次外扩 >= 3 月，即顺着已解锁科技上限稳健外扩蓝图波前
      const pacedExpand = !this.isMedieval
        && this.builtR < maxModHorizon
        && (this.totalMonths - (this._lastBuiltRExpandMonth || 0) >= 3)
        && builtSinceExpand >= 36;
      if (this._fastOneShot || this.scheduler.isCurrentBatchComplete() || expandFallback || pacedExpand) {
        this._lastBuiltRExpandMonth = this.totalMonths;
        this._builtAtLastExpand = builtNow;
        const usePaced = pacedExpand && !this._fastOneShot;
        if (usePaced) this._pacedExpandCount = (this._pacedExpandCount || 0) + 1;
        if (this.builtR < maxModHorizon) {
          const step = usePaced ? 0.028 : Math.max(delta, 0.032);
          this.builtR = Math.min(maxModHorizon, this.builtR + step);
          this.horizonR = Math.min(0.975, this.builtR + 0.038);
          this._ingestPlanned(this.gen.expandHorizonTo(this.horizonR, this.activeCorridors));
        } else if (!this._fastOneShot && maxModHorizon >= 0.90 && (!this.activePlannedSegments || this.activePlannedSegments.length < 900)) {
          this._stepLocalRegionGrowth();
        }
      }
      if (this.field.terrain && this.field.terrain.updateUrbanParks) this.field.terrain.updateUrbanParks(this);
    }

    /**
     * 现代城市发展到一定规模后，在主城外环（1.5km~2.9km）动态涌现 2~4 个副中心，
     * 同时保证主中心（0,0）永远是最大核心。
     * @private
     */
    /**
     * v8.8 T10 成熟期持续缓慢稀疏外扩：
     * 解决旧版 builtR 撞到 0.97 天花板且队列枯竭后城市彻底冻结（除非核弹重建才唤醒）的 Bug。
     * 每 3 个月从城市外缘挑 2~3 个可向外延伸的干道末端，突破 maxRoads 上限播撒稀疏主干蓝图，
     * 先呈蓝色规划蓝图，随后由常规施工调度逐月落地建设！
     */
    /**
     * v9.13 去时间化局部区域发展模型（Autonomous Time-Free Local Logistic Growth）：
     * - 每个区域（主城 + 每个一级中心 + 每个二级中心）独立核算局部 (Ni, Ki)，完全不含时间变量 t；
     * - 满足 u_i >= u_cap (0.985) 的老城区自然收口，未饱和新区无论何时规划都按完整 Ki/2 曲线全速成长；
     * - 仅对选中区域辐射带局部播撒 1~2 条干道 + 局部横向支路，并严格受 TargetDensityMap 疏密门槛约束。
     */
    _stepLocalRegionGrowth() {
      if (!this.regionModels || !this.regionModels.length) this._syncLocalRegionModels();
      if (!this.regionModels.length) return;

      const uCap = 0.985;
      let bestReg = null;
      let bestScore = -1;
      for (let i = 0; i < this.regionModels.length; i++) {
        const reg = this.regionModels[i];
        reg.Ni = this._measureRegionBuilt(reg);
        reg.ui = Math.max(0, Math.min(1, reg.Ni / Math.max(1, reg.Ki)));
        if (reg.ui >= uCap || (reg.stallCount || 0) >= 6) continue;
        const logistic = 4.0 * Math.max(0.08, reg.ui) * (1.0 - reg.ui);
        const rate = Math.max(0.35, logistic * 2.2) * (reg.eta || 1.0);
        reg.dripAccum = (reg.dripAccum || 0) + rate;
        const prio = (1.0 - reg.ui) * (reg.eta || 1.0) * (reg.level === 1 ? 1.35 : 1.0);
        if (reg.dripAccum >= 1.0 && prio > bestScore) {
          bestScore = prio;
          bestReg = reg;
        }
      }
      if (!bestReg) return;
      bestReg.dripAccum = Math.max(0, bestReg.dripAccum - 1.0);

      this.builtR = Math.min(0.985, Math.max(this.builtR, 0.945));
      this.horizonR = Math.min(0.995, this.builtR + 0.02);
      this.field._matureOuterBoost = 0;

      const b = this.gen.bounds || { halfW: 6600, halfH: 6600 };
      const frontier = [];
      const totalRoads = this.timedRoads.length;
      const stride = Math.max(1, Math.floor(totalRoads / 220));
      const startOff = Math.floor(this._rng() * stride);
      const minBand = bestReg.ui < 0.35 ? 0 : bestReg.radius * 0.12;
      const maxBand = bestReg.radius * 1.12;
      for (let i = startOff; i < totalRoads; i += stride) {
        const r = this.timedRoads[i];
        if (r.tier !== 'major' && r.tier !== 'arterial') continue;
        const pts = r.pts;
        if (!pts || pts.length < 2) continue;
        for (let ei = 0; ei < 2; ei++) {
          const isEnd = ei === 1;
          const tip = isEnd ? pts[pts.length - 1] : pts[0];
          if (tip.birthT > 0.5) continue;
          const dReg = Math.hypot(tip.x - bestReg.x, tip.y - bestReg.y);
          if (dReg < minBand || dReg > maxBand) continue;
          const prev = isEnd ? pts[pts.length - 2] : pts[1];
          const dx = tip.x - prev.x, dy = tip.y - prev.y;
          const dl = Math.hypot(dx, dy);
          if (dl < 5) continue;
          const ux = dx / dl, uy = dy / dl;
          const nx = tip.x + ux * 65, ny = tip.y + uy * 65;
          if (Math.abs(nx) > b.halfW - 220 || Math.abs(ny) > b.halfH - 220) continue;
          if (this.field.inPlayerZone(nx, ny, 16)) continue;
          if (this.targetDensityMap && this.targetDensityMap.getTier(nx, ny) < 1) continue;
          // v9.15 严格校验前方 85m 确实是未建空地（绝不往已有密集路网里反复插针叠成一坨！）
          if (this.gen && this.gen._hAllGrid && this.gen._hAllGrid.hasNear(tip.x + ux * 85, tip.y + uy * 85, 58)) continue;
          frontier.push({ x: tip.x, y: tip.y, ux, uy, dReg });
        }
      }
      if (!frontier.length) {
        bestReg.stallCount = (bestReg.stallCount || 0) + 1;
        return;
      }
      // v9.18 统计该中心 8 个方位扇区的当前已建密度，优先把外扩前沿导向辐射圈内最空的可建平地象限（根治橙圈荒废！）
      const secBuilt = new Float32Array(8);
      if (this._incRoadCount) {
        const gDim = this._incGridDim || 59, gHalf = this._incGridHalf || 6380, gCell = this._incGridCell || 220;
        const gx0 = Math.max(0, Math.floor((bestReg.x - bestReg.radius + gHalf) / gCell));
        const gx1 = Math.min(gDim - 1, Math.ceil((bestReg.x + bestReg.radius + gHalf) / gCell));
        const gy0 = Math.max(0, Math.floor((bestReg.y - bestReg.radius + gHalf) / gCell));
        const gy1 = Math.min(gDim - 1, Math.ceil((bestReg.y + bestReg.radius + gHalf) / gCell));
        for (let gy = gy0; gy <= gy1; gy++) {
          const wy = -gHalf + (gy + 0.5) * gCell, dy = wy - bestReg.y;
          const row = gy * gDim;
          for (let gx = gx0; gx <= gx1; gx++) {
            const wx = -gHalf + (gx + 0.5) * gCell, dx = wx - bestReg.x;
            const d2 = dx * dx + dy * dy;
            if (d2 < 90000 || d2 > bestReg.radius * bestReg.radius) continue;
            const si = Math.min(7, Math.floor(((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2)) * 8));
            secBuilt[si] += this._incRoadCount[row + gx];
          }
        }
      }
      for (let fi = 0; fi < frontier.length; fi++) {
        const fr = frontier[fi];
        const si = Math.min(7, Math.floor(((Math.atan2(fr.y - bestReg.y, fr.x - bestReg.x) + Math.PI) / (Math.PI * 2)) * 8));
        fr.quadScore = (1.0 / (1.0 + secBuilt[si] * 0.08)) * 1000 + fr.dReg * 0.18;
      }
      frontier.sort((a, b2) => b2.quadScore - a.quadScore);
      const poolLen = Math.max(4, Math.floor(frontier.length * 0.45));
      const maxSpawn = bestReg.ui < 0.65 ? 3 : (bestReg.ui < 0.85 ? 2 : 1);
      const newTips = [];
      for (let tries = 0; tries < 14 && newTips.length < maxSpawn; tries++) {
        const pick = frontier[Math.floor(this._rng() * Math.min(poolLen, frontier.length))];
        if (!pick) break;
        const allowT = this.targetDensityMap ? this.targetDensityMap.getTier(pick.x + pick.ux * 50, pick.y + pick.uy * 50) : 1;
        let spawnTier = 'major';
        const roll = this._rng();
        if (allowT >= 3 && roll < 0.25) spawnTier = 'minor';
        else if (allowT >= 2 && roll < 0.55) spawnTier = 'arterial';
        const created = this.gen.spawnOutwardContinuation(pick.x, pick.y, pick.ux, pick.uy, spawnTier, true);
        if (created && created._spawnedTip) newTips.push(created._spawnedTip);
      }
      if (newTips.length > 0 && this.gen.expandSpecificTips) {
        bestReg.stallCount = 0;
        this._ingestPlanned(this.gen.expandSpecificTips(newTips, this.horizonR, this.activeCorridors, 22, {
          targetDensityMap: this.targetDensityMap,
          spawnLocalCross: true,
          maxCrossSpawns: 4,
          denseInfill: false,
        }));
      } else {
        bestReg.stallCount = (bestReg.stallCount || 0) + 1;
      }
    }

    _stepMatureSlowOuterExpansion() {
      this._matureSpawnedCount = this._matureSpawnedCount || 0;
      if (this._matureSpawnedCount >= 420) return;

      this.builtR = Math.min(0.985, Math.max(this.builtR, 0.92) + 0.004);
      this.horizonR = Math.min(0.995, this.builtR + 0.015);
      this.field._matureOuterBoost = Math.min(0.18, (this.field._matureOuterBoost || 0) + 0.0045);

      const hb0 = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const b = this.gen.bounds || { halfW: 6600, halfH: 6600 };
      const frontier = [];
      // v9.12 有界跨步抽样（至多抽查 220 条主/次干道），避免后期遍历与排序 4,400+ 条历史道路！
      const totalRoads = this.timedRoads.length;
      const stride = Math.max(1, Math.floor(totalRoads / 220));
      const startOff = Math.floor(this._rng() * stride);
      for (let i = startOff; i < totalRoads; i += stride) {
        const r = this.timedRoads[i];
        if (r.tier !== 'major' && r.tier !== 'arterial') continue;
        const pts = r.pts;
        if (!pts || pts.length < 2) continue;
        for (let ei = 0; ei < 2; ei++) {
          const isEnd = ei === 1;
          const tip = isEnd ? pts[pts.length - 1] : pts[0];
          if (tip.birthT > 0.5) continue;
          const prev = isEnd ? pts[pts.length - 2] : pts[1];
          const dx = tip.x - prev.x, dy = tip.y - prev.y;
          const dl = Math.hypot(dx, dy);
          if (dl < 5) continue;
          const ux = dx / dl, uy = dy / dl;
          const nx = tip.x + ux * 65, ny = tip.y + uy * 65;
          if (Math.abs(nx) > b.halfW - 220 || Math.abs(ny) > b.halfH - 220) continue;
          if (this.field.inPlayerZone(nx, ny, 16)) continue;
          if (this.field.inPlayerZone(tip.x + ux * 130, tip.y + uy * 130, 16)) continue;
          const distCenter = Math.hypot(tip.x - hb0.x, tip.y - hb0.y);
          if (distCenter < 1100) continue;
          frontier.push({ x: tip.x, y: tip.y, ux, uy, distCenter });
        }
      }
      if (!frontier.length) return;

      // 按距中心偏外排序后在靠外 40% 中随机抽取 2~3 个端点播撒稀疏外扩蓝图
      frontier.sort((a, b2) => b2.distCenter - a.distCenter);
      const poolLen = Math.max(6, Math.floor(frontier.length * 0.45));
      let spawned = 0;
      const newTips = [];
      for (let tries = 0; tries < 14 && spawned < 3; tries++) {
        const pick = frontier[Math.floor(this._rng() * Math.min(poolLen, frontier.length))];
        if (!pick) break;
        const created = this.gen.spawnOutwardContinuation(pick.x, pick.y, pick.ux, pick.uy, 'major', true);
        if (created) {
          spawned++;
          this._matureSpawnedCount++;
          if (created._spawnedTip) newTips.push(created._spawnedTip);
        }
      }
      if (newTips.length > 0 && this.gen.expandSpecificTips) {
        // v9.11 仅局部积分新播撒的 2~3 个 tip，不扫旧队列（136ms → <2ms！）
        this._ingestPlanned(this.gen.expandSpecificTips(newTips, this.horizonR, this.activeCorridors, 22));
      } else if (spawned > 0) {
        this._ingestPlanned(this.gen.expandHorizonTo(this.horizonR, this.activeCorridors));
      }
    }

    /** v10.5.0 主城区成熟度与新旧双工业区就绪评估（>=65% 才爆发式规划新区/副中心） */
    /**
     * v10.9.0 RL14：确保新立项一级中心（如高新区）与主城已建二级路网之间存在真实连续的二级主干桥梁通道，
     * 杜绝隔海/隔河孤岛导致货车无法跨区通行。
     */
    _ensureInterCenterRoadBridge(sc, mainHub) {
      if (!sc || !mainHub) return;
      let bestPt = { x: mainHub.x, y: mainHub.y };
      let bestD = Math.hypot(sc.x - mainHub.x, sc.y - mainHub.y);
      for (const r of (this.timedRoads || [])) {
        if (!r || !r.pts || r.pts.length < 2) continue;
        if (r.tier !== 'major' && r.tier !== 'arterial') continue;
        for (let i = 0; i < r.pts.length; i += 3) {
          const p = r.pts[i];
          if (!p || p.birthT > 0.5) continue;
          const d = Math.hypot(p.x - sc.x, p.y - sc.y);
          if (d < bestD && d > 180) {
            bestD = d;
            bestPt = { x: p.x, y: p.y };
          }
        }
      }
      const dx = sc.x - bestPt.x, dy = sc.y - bestPt.y;
      const len = Math.hypot(dx, dy);
      if (len < 120) return;
      const steps = Math.max(4, Math.ceil(len / 48));
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        pts.push({
          x: bestPt.x + dx * t,
          y: bestPt.y + dy * t,
          birthT: 1,
        });
      }
      const roadObj = {
        id: `bridge_p1_${sc.id}_${this.totalMonths || 0}`,
        tier: 'major',
        pts,
        priority: 0,
        isInterCenterBridge: true,
        isTownAccessRoad: true,
      };
      this.timedRoads.push(roadObj);
      const bridgeSegs = [];
      for (let i = 0; i < pts.length - 1; i++) {
        bridgeSegs.push({
          road: roadObj,
          a: pts[i],
          b: pts[i + 1],
          tier: 'major',
          state: 'planned',
          bldDone: false,
          isTownAccessRoad: true,
          isInterCenterBridge: true,
          _batchReleased: true,
          _ringLocked: false,
          plannedMonth: this.totalMonths || 0,
        });
      }
      this._ingestPlanned(bridgeSegs);
    }

    _recordBpTrend() {
      if (!this._bpTrendHistory) this._bpTrendHistory = [];
      const m = this.totalMonths || 0;
      const last = this._bpTrendHistory[this._bpTrendHistory.length - 1];
      if (last && m - last.m < 2 && m !== 0) return;
      const glob = this.getGlobalBuiltRatio ? this.getGlobalBuiltRatio() : { totalBuilt: 0, blue: 0, purple: 0 };
      this._bpTrendHistory.push({
        m,
        built: glob.totalBuilt || 0,
        blue: glob.blue || 0,
        purple: glob.purple || 0,
      });
      if (this._bpTrendHistory.length > 260) {
        this._bpTrendHistory = this._bpTrendHistory.filter((_, idx) => idx % 2 === 0 || idx === this._bpTrendHistory.length - 1);
      }
      // [OPEN-19 / RL31] 后台与道路蓝图同频持续采样区域规划三线历史（已规划 / 计划规划 / 总规划）
      if (!this._zoningTrendHistory) this._zoningTrendHistory = [];
      const zLast = this._zoningTrendHistory[this._zoningTrendHistory.length - 1];
      if (!zLast || m - zLast.month >= 4 || m === 0) {
        let builtQ = 0;
        if (this.zoningMap && this.zoningMap.polygons) {
          const zp = this.zoningMap.polygons;
          for (let i = 0; i < zp.length; i++) {
            if (zp[i] && zp[i].isRoadQuarter && zp[i].zoneId !== 9) builtQ++;
          }
        }
        // 统计当前蓝/紫一二级骨架数用于 O(1) 平滑估算，并在打开面板或每 24 月用真实 DCEL 校准
        let blueSkel = 0, purpSkel = 0;
        const ps = this.plannedSegments || [];
        for (let i = 0; i < ps.length; i++) {
          const s = ps[i];
          if (!s || s.state !== 'planned' || (s.tier !== 'major' && s.tier !== 'arterial')) continue;
          if (s._batchReleased) blueSkel++; else purpSkel++;
        }
        let plannedQ = builtQ + Math.round(blueSkel * 0.14);
        let totalQ = plannedQ + Math.round(purpSkel * 0.14);
        if (this.zoningMap && this.zoningMap._dbgPlannedCache && this.zoningMap._dbgPlannedCache.quarterCount > 0) {
          plannedQ = Math.max(builtQ, this.zoningMap._dbgPlannedCache.quarterCount);
        }
        if (this.zoningMap && this.zoningMap._dbgTotalCache && this.zoningMap._dbgTotalCache.quarterCount > 0) {
          totalQ = Math.max(plannedQ, this.zoningMap._dbgTotalCache.quarterCount);
        }
        this._zoningTrendHistory.push({ month: m, built: builtQ, planned: plannedQ, total: totalQ });
        if (this._zoningTrendHistory.length > 260) {
          this._zoningTrendHistory = this._zoningTrendHistory.filter((_, idx) => idx % 2 === 0 || idx === this._zoningTrendHistory.length - 1);
        }
      }
    }

    getMainCityMaturity() {
      const pf = this.playerFactory;
      const oldIndReady = Boolean(pf && pf.oldIndustrialZone && pf.oldIndustrialZone.active);
      const newIndReady = Boolean(this.isMedieval || (pf && pf.newIndustrialZone && pf.newIndustrialZone.active));
      const archLen = (this.medievalRoadsArchive && this.medievalRoadsArchive.length) || 0;
      const segs = this.plannedSegments || [];
      const actLen = this.activePlannedSegments ? this.activePlannedSegments.length : 0;
      const dormLen = this._dormantPlannedSegments ? this._dormantPlannedSegments.length : 0;
      const builtNow = this._builtSegCount || 0;
      // [OPEN-11 + OPEN-15] 达成 65% 前逐段精确刷新；拆除/取消导致待建+已建总有效段数变化时立刻刷新；
      // 成熟后期(T09~T11)按 40 段分桶防同月百次全表重扫 (8.14ms/月 -> <0.4ms/月)！
      const liveSum = builtNow + actLen + dormLen;
      const matSig = this._mainCityEverReached65
        ? `${builtNow >> 5}|${this._archivedBuiltSegCount || 0}|${liveSum >> 4}|${this._cacheEpoch || 0}|${this.isMedieval ? 1 : 0}|${oldIndReady ? 1 : 0}|${newIndReady ? 1 : 0}|${archLen}`
        : `${this.totalMonths}|${builtNow}|${this._archivedBuiltSegCount || 0}|${segs.length}|${actLen}|${dormLen}|${this._cacheEpoch || 0}|${this.isMedieval ? 1 : 0}|${oldIndReady ? 1 : 0}|${newIndReady ? 1 : 0}|${archLen}`;
      if (this._maturityCache && this._maturityCacheSig === matSig) {
        return this._maturityCache;
      }
      const mh = (this.field && this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      // v10.6.0 100% 诚实主城成熟度：绝不截断分母，严格按主城核心(1.95km)真实已建段数 / 全部已建+未建蓝图段数计算！
      const coreR = 1950;
      const coreR2 = coreR * coreR;
      let built = 0, planned = 0;
      const arch = this.medievalRoadsArchive || [];
      for (let i = 0; i < arch.length; i++) {
        const r = arch[i];
        if (!r || !r.pts || r.pts.length < 2) continue;
        const p0 = r.pts[0];
        const dx = p0.x - mh.x, dy = p0.y - mh.y;
        if (dx * dx + dy * dy <= coreR2) built += (r.pts.length - 1);
      }
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || !s.a || !s.b || s.state === 'cancelled') continue;
        const mx = (s.a.x + s.b.x) * 0.5 - mh.x;
        const my = (s.a.y + s.b.y) * 0.5 - mh.y;
        if (mx * mx + my * my > coreR2) continue;
        if (s.state === 'built') built++;
        else if (s.state === 'planned') planned++;
      }
      const total = Math.max(1, built + planned);
      const pct = built / total;
      const modernAge = this.totalMonths - (this._eraModernStartMonth || 0);
      if (!this.isMedieval && modernAge >= 12 && total >= 1800 && pct >= 0.65) this._mainCityEverReached65 = true;
      const readyForSubcenters = Boolean((this._mainCityEverReached65 || (modernAge >= 12 && total >= 1800 && pct >= 0.65)) && oldIndReady && newIndReady);
      const res = {
        built, planned, total, pct,
        oldIndReady, newIndReady,
        everReached65: Boolean(this._mainCityEverReached65),
        readyForSubcenters,
      };
      this._maturityCacheSig = matSig;
      this._maturityCache = res;
      return res;
    }

    /** v10.6.0 全图真实建成率（含归档老路）：built / (built + blue + purple) — [OPEN-15] O(activePlanned) 无全量扫描 */
    getGlobalBuiltRatio() {
      const arch = this.medievalRoadsArchive || [];
      if (this._archSegCountLen !== arch.length) {
        let archBuilt = 0;
        for (let i = 0; i < arch.length; i++) {
          const r = arch[i];
          if (r && r.pts && r.pts.length >= 2) archBuilt += (r.pts.length - 1);
        }
        this._archSegCountLen = arch.length;
        this._archSegCountVal = archBuilt;
      }
      const archBuilt = this._archSegCountVal || 0;
      const builtPlan = this._builtSegCount || 0;
      let blue = 0, purple = (this._dormantPlannedSegments ? this._dormantPlannedSegments.length : 0);
      const act = this.activePlannedSegments;
      if (act) {
        for (let i = 0; i < act.length; i++) {
          const s = act[i];
          if (!s || s.state !== 'planned') continue;
          if (s._batchReleased) blue++; else purple++;
        }
      } else {
        const segs = this.plannedSegments || [];
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i];
          if (!s || s.state !== 'planned') continue;
          if (s._batchReleased) blue++; else purple++;
        }
      }
      const totalBuilt = archBuilt + builtPlan;
      const totalAll = Math.max(1, totalBuilt + blue + purple);
      return { totalBuilt, builtPlan, blue, purple, totalAll, ratio: totalBuilt / totalAll };
    }

    _maybeSpawnModernSubcenter() {
      const st = this.field._runStoch || {};
      const primaryTarget = Math.max(2, (this.field.randConfig && this.field.randConfig.subcenterPersona && st.primaryExtraTarget) ? st.primaryExtraTarget : 2);
      const secondaryTarget = (this.field.randConfig && this.field.randConfig.subcenterPersona && st.secondaryTarget)
        ? st.secondaryTarget : 8;
      const curPrimary = this.subcenters.filter((s) => s.level === 1);
      const curSecondary = this.subcenters.filter((s) => s.level !== 1);
      if (curPrimary.length >= primaryTarget && curSecondary.length >= secondaryTarget) return;
      if (!this._fastOneShot && this.totalMonths < (this._nextSubcenterTryMonth || 0)) return;

      const mAgeSub = this.totalMonths - (this._eraModernStartMonth || 0);
      // 科技驱动多中心立项：
      // - 二级副中心：解锁 e2_build3（钢筋混凝土）即可立项；
      // - 第二一级中心（高新）：解锁 e2_power1（火力发电与电气化）即可立项；
      // - 第三一级中心（天府）：解锁 e3_city_recycle（多中心协同）即可立项；
      const tech = this.tech;
      const hasBuild3 = Boolean(tech && tech.hasUnlocked('e2_build3'));
      const hasPrimary2 = Boolean(tech && tech.hasUnlocked('e2_power1'));
      const hasPrimary3 = Boolean(tech && tech.hasUnlocked('e3_city_recycle'));
      if (!hasBuild3) return;
      // v10.5.0 自然发展时序：主城区完成度 >= 65% 且新旧双工业区均已就绪后，才具备余力爆发式立项发展新区/副中心！
      if (!this._fastOneShot) {
        const mat = this.getMainCityMaturity();
        if (!mat.readyForSubcenters) return;
      }
      let canLaunchPrimary = false;
      if (curPrimary.length === 0 && primaryTarget >= 1) canLaunchPrimary = hasPrimary2;
      else if (curPrimary.length === 1 && primaryTarget >= 2) canLaunchPrimary = hasPrimary3;
      const needPrimary = canLaunchPrimary;
      if (!needPrimary) {
        const maxSecBeforeNextL1 = curPrimary.length === 0 ? 3 : (curPrimary.length === 1 ? 6 : secondaryTarget);
        if (curSecondary.length >= maxSecBeforeNextL1) return;
        if (!this._fastOneShot && mAgeSub < 4 + curSecondary.length * 2) return;
      }

      const mainHub = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const bnd = this.gen.bounds || { halfW: 6600, halfH: 6600 };

      const isSpotClear = (x, y, isPrimary, allowNearSatTown = false) => {
        if (Math.abs(x) > bnd.halfW - 650 || Math.abs(y) > bnd.halfH - 650) return false;
        const padPark = isPrimary ? 300 : 220;
        if (this.field.inPlayerZone(x, y, 180)) return false;
        const tm = this.field.terrain;
        if (tm && tm.isFeatureBlocked && tm.isFeatureBlocked(x, y, padPark)) return false;
        if (tm && tm.bayField && tm.bayField.active && tm.bayField.isRoadBlocked(x, y, padPark)) return false;
        if (this.field.isDryLandSpot && !this.field.isDryLandSpot(x, y, isPrimary ? 160 : 120)) return false;
        // 严禁落在高速立交（400m内）或高速主线（300m内）上！（v9.12 走空间哈希 O(1) 检测，告别暴力遍历 88 条高速！）
        for (let i = 0; i < (this.timedInterchanges || []).length; i++) {
          const ic = this.timedInterchanges[i];
          if (Math.hypot(x - ic.x, y - ic.y) < (isPrimary ? 440 : 380)) return false;
        }
        if (this.field.isNearHighway && this.field.isNearHighway(x, y, isPrimary ? 340 : 290)) return false;
        // v9.10 阶段一优先在一级中心势力范围内建二级中心（排除资源小镇抢名额）；阶段二满额溢出后才允许落入资源小镇！
        if (!allowNearSatTown) {
          for (let hi = 1; hi < (this.field.hubs || []).length; hi++) {
            const hb = this.field.hubs[hi];
            if (hb.era === 'medieval_near') continue;
            if (Math.hypot(x - hb.x, y - hb.y) < 1350) return false;
          }
        }
        // 一级中心必须落在开阔平地（四周 650m 至少 3 个方向可建，绝不挤在山坡旮旯里长不开！）
        if (isPrimary && tm && tm.isRoadBlocked) {
          let openDirs = 0;
          for (const [ox, oy] of [[650, 0], [-650, 0], [0, 650], [0, -650]]) {
            if (!tm.isRoadBlocked(x + ox, y + oy, 60)) openDirs++;
          }
          if (openDirs < 3) return false;
        }
        return true;
      };

      // A. 优先孵化「🏛 一级中心」（与主城核及彼此之间严格距离 >= 3,000m！）
      if (needPrimary && curPrimary.length < primaryTarget) {
        const primaryNames = ['🏛 高新一级中心', '🏛 天府一级中心', '🏛 滨海一级中心', '🏛 新城一级中心'];
        const cands = [];
        for (let k = 0; k < 24; k++) {
          const ang = (k / 24) * Math.PI * 2 + (this._rng() - 0.5) * 0.22;
          const r = 3150 + this._rng() * 1150; // 3.15km ~ 4.30km，严格 >= 3km！
          cands.push({ x: mainHub.x + Math.cos(ang) * r, y: mainHub.y + Math.sin(ang) * r });
        }
        for (const c of cands) {
          if (!isSpotClear(c.x, c.y, true)) continue;
          if (Math.hypot(c.x - mainHub.x, c.y - mainHub.y) < 3020) continue;
          let tooCloseP = false;
          for (const p1 of curPrimary) {
            if (Math.hypot(c.x - p1.x, c.y - p1.y) < 3020) { tooCloseP = true; break; }
          }
          if (tooCloseP) continue;
          const sc1 = {
            id: `p1_${curPrimary.length}`,
            x: Math.round(c.x),
            y: Math.round(c.y),
            level: 1,
            label: primaryNames[curPrimary.length % primaryNames.length],
            weight: 0.96,
          };
          sc1.eta = Number((0.92 + this._rng() * 0.30).toFixed(2));
          sc1.lobePhase = this._rng() * Math.PI * 2;
          this.subcenters.push(sc1);
          if (this.field.invalidateFieldRegion) this.field.invalidateFieldRegion(sc1.x, sc1.y, 4200);
          if (this.targetDensityMap) this.targetDensityMap.updateRegion(this.field, this, sc1.x, sc1.y, 3800);
          this._syncLocalRegionModels();
          if (this.eventBus) this.eventBus.emit('CENTER_PLANNED', { id: sc1.id, level: 1, x: sc1.x, y: sc1.y, radius: 3375, eta: sc1.eta });
          this._hwPlanNextTryMonth = this.totalMonths;
          // v9.6 为每个一级中心（高新区/天府新区）分配独立的完整城市级建设配额，绝不因主城占满上限而“舍不得建”！
          // v10.9.0 RL12 高新区/一级中心独立受保护的二级骨架配额：先闭合主干与次干网格，严禁抢先倾倒三级路变城中村！
          if (this.gen && this.gen._hCfgs) {
            // 配额统一由 _bridgeEnsured 分配，此处仅补 minor 预算，杜绝重复叠加！
            this.gen._hCfgs.minor.maxRoads += 2600;
          }
          this.gen.activateHubHorizon({ x: sc1.x, y: sc1.y, role: 'primary_center' });
          for (let ring = 0; ring < 6; ring++) {
            const ra = (ring / 6) * Math.PI * 2 + 0.25;
            const rx = sc1.x + Math.cos(ra) * 340, ry = sc1.y + Math.sin(ra) * 340;
            if (!this.field.inPlayerZone(rx, ry, 20)) {
              this.gen._spawnHorizonStream(rx, ry, ring % 2 === 0, 'major', true, 0);
              this.gen._spawnHorizonStream(rx, ry, ring % 2 === 1, 'arterial', true, 0);
            }
            const ox = sc1.x + Math.cos(ra + 0.3) * 780, oy = sc1.y + Math.sin(ra + 0.3) * 780;
            if (!this.field.inPlayerZone(ox, oy, 20)) {
              this.gen._spawnHorizonStream(ox, oy, ring % 2 === 0, 'major', true, 0);
              this.gen._spawnHorizonStream(ox, oy, ring % 2 === 1, 'arterial', true, 0);
            }
          }
          this.gen._spawnHorizonStream(sc1.x, sc1.y, true, 'arterial', true, 0);
          this.gen._spawnHorizonStream(sc1.x, sc1.y, false, 'arterial', true, 0);
          // v10.9.0 RL14 强制修建跨区/跨湾二级主干桥梁联络线，确保高新区/天河新区与主城 100% 真实道路连通（货车可达）！
          this._ensureInterCenterRoadBridge(sc1, mainHub);
          // 2. 主动播撒一条指向主城核的一级连通走廊干道种子
          const cdx = mainHub.x - sc1.x, cdy = mainHub.y - sc1.y;
          const clen = Math.hypot(cdx, cdy) || 1;
          for (const frac of [0.22, 0.45, 0.68]) {
            const cx = sc1.x + cdx * frac, cy = sc1.y + cdy * frac;
            if (!this.field.inPlayerZone(cx, cy, 24)) {
              this.gen.spawnOutwardContinuation(cx, cy, cdx / clen, cdy / clen, 'major', true);
            }
          }
          this._ingestPlanned(this.gen.expandHorizonTo(Math.max(this.horizonR, 0.94), this.activeCorridors));
          return;
        }
      }

      // B. v9.8 孵化「✦ 二级中心」（5~10 个郊区加密中心，距一级中心/主城核再远 30% -> 1.54km~4.22km！）：
      //    均衡配额机制：主城区与每个一级中心（高新/天府）都必须拥有属于自己郊区的二级中心！
      if (curSecondary.length < secondaryTarget) {
        const secNames = [
          '✦ 商业副中心', '✦ 科技副中心', '✦ 枢纽副中心', '✦ 文创副中心', '✦ 金融副中心',
          '✦ 生态副中心', '✦ 科教副中心', '✦ 智造副中心', '✦ 会展副中心', '✦ 港务副中心',
        ];
        const anchors = [{ id: 'main', x: mainHub.x, y: mainHub.y, label: '主城区' }]
          .concat(curPrimary.map((p1, idx) => ({ id: `p1_${idx}`, x: p1.x, y: p1.y, label: p1.label })));
        // 统计每个一级核心（含主城）当前已拥有的二级中心数量，按数量从少到多优先配额（保证高新/天府一级中心必有自己的二级中心！）
        const ownedCnt = new Map(anchors.map((a) => [a.id, 0]));
        for (const s2 of curSecondary) {
          const pid = s2.parentId || 'main';
          ownedCnt.set(pid, (ownedCnt.get(pid) || 0) + 1);
        }
        // 主城区在有未分配完的一级中心时预留配额，防止主城把所有二级中心名额全抢光！
        const maxPerMain = curPrimary.length === 1 ? 3 : Math.max(2, Math.min(4, secondaryTarget - curPrimary.length * 2));
        const orderedAnchors = anchors.slice().sort((a, b) => {
          const ca = ownedCnt.get(a.id) || 0, cb = ownedCnt.get(b.id) || 0;
          if (ca !== cb) return ca - cb;
          // 同数量时优先照顾新建的一级中心（高新/天府）！
          return (a.id === 'main' ? 1 : 0) - (b.id === 'main' ? 1 : 0);
        });

        for (const targetAnc of orderedAnchors) {
          if (targetAnc.id === 'main' && curPrimary.length > 0 && (ownedCnt.get('main') || 0) >= maxPerMain) continue;
          const roadCands = [];
          const roadsArr = this.timedRoads || [];
          const rStride = Math.max(1, Math.floor(roadsArr.length / 260));
          const rOff = Math.floor(this._rng() * rStride);
          for (let i = rOff; i < roadsArr.length; i += rStride) {
            const r = roadsArr[i];
            if (r.tier !== 'major' && !(targetAnc.id !== 'main' && r.tier === 'arterial')) continue;
            const pts = r.pts || [];
            for (let k = 2; k < pts.length - 1; k += 3) {
              const pt = pts[k];
              if (pt.birthT > 0.5) continue;
              const dTarget = Math.hypot(pt.x - targetAnc.x, pt.y - targetAnc.y);
              // v9.9 严格落在该一级核心自身外围稀疏郊区环带内（1,540m ~ 2,850m），绝不跑去 4km 外的资源小镇抢名额！
              const minL2R = targetAnc.id === 'main' ? 1540 : 1220;
              if (dTarget < minL2R || dTarget > 2850) continue;
              // 必须以 targetAnc 为最近的一级核心，且距所有一级核心均 >= 1,540m！
              let minPrimaryD = dTarget, nearestId = targetAnc.id;
              for (const anc of anchors) {
                const dA = Math.hypot(pt.x - anc.x, pt.y - anc.y);
                if (dA < minPrimaryD) { minPrimaryD = dA; nearestId = anc.id; }
              }
              if (nearestId !== targetAnc.id || minPrimaryD < minL2R) continue;
              const dens = this.field.urbanDensity(pt.x, pt.y);
              if (targetAnc.id === 'main' && dens > 0.72) continue;
              roadCands.push({ x: pt.x, y: pt.y, dens });
            }
          }
          // P0-7：自然跑到 T08/T09 时主城已建路网可能还很稀疏，1.54~2.85km 环带内找不到
          // timedRoads 候选点，导致二级中心永远 0 个；这里补一圈地形合法的确定性候选，
          // 避免“没有路 → 没有副中心 → 更没有路”的鸡生蛋死锁。
          if (roadCands.length < 8) {
            const ringR = targetAnc.id === 'main' ? 1900 : 1650;
            for (let k = 0; k < 24; k++) {
              const ang = (k / 24) * Math.PI * 2 + this._rng() * 0.18;
              const rr = ringR + this._rng() * 850;
              const gx = targetAnc.x + Math.cos(ang) * rr;
              const gy = targetAnc.y + Math.sin(ang) * rr;
              if (!isSpotClear(gx, gy, false)) continue;
              let nearestD = Math.hypot(gx - targetAnc.x, gy - targetAnc.y), nearestId = targetAnc.id;
              for (const anc of anchors) {
                const dA = Math.hypot(gx - anc.x, gy - anc.y);
                if (dA < nearestD) { nearestD = dA; nearestId = anc.id; }
              }
              if (nearestId !== targetAnc.id) continue;
              if (nearestD < (targetAnc.id === 'main' ? 1540 : 1220)) continue;
              roadCands.push({ x: gx, y: gy, dens: 0 });
            }
          }
          for (let i = roadCands.length - 1; i > 0; i--) {
            const j = Math.floor(this._rng() * (i + 1));
            const tmp = roadCands[i]; roadCands[i] = roadCands[j]; roadCands[j] = tmp;
          }
          for (let ci = 0; ci < Math.min(56, roadCands.length); ci++) {
            const c = roadCands[ci];
            if (!isSpotClear(c.x, c.y, false)) continue;
            let tooClose = false;
            for (const ex of this.subcenters) {
              const minGap = ex.level === 1 ? 1660 : 1120;
              if (Math.hypot(c.x - ex.x, c.y - ex.y) < minGap) { tooClose = true; break; }
            }
            if (tooClose) continue;
            const sc2 = {
              x: Math.round(c.x),
              y: Math.round(c.y),
              level: 2,
              parentId: targetAnc.id,
              parentX: targetAnc.x,
              parentY: targetAnc.y,
              label: secNames[curSecondary.length % secNames.length],
              weight: Number((0.58 + this._rng() * 0.14).toFixed(2)),
            };
            sc2.eta = Number((0.85 + this._rng() * 0.36).toFixed(2));
            sc2.lobePhase = this._rng() * Math.PI * 2;
            this.subcenters.push(sc2);
            if (this.field.invalidateFieldRegion) this.field.invalidateFieldRegion(sc2.x, sc2.y, 1200);
            if (this.targetDensityMap) this.targetDensityMap.updateRegion(this.field, this, sc2.x, sc2.y, 1000);
            this._syncLocalRegionModels();
            if (this.eventBus) this.eventBus.emit('CENTER_PLANNED', { id: sc2.id, level: 2, x: sc2.x, y: sc2.y, radius: 740, eta: sc2.eta });
            this._hwPlanNextTryMonth = this.totalMonths;
            this.gen._spawnHorizonStream(sc2.x, sc2.y, true, 'arterial', true, 0);
            this.gen._spawnHorizonStream(sc2.x, sc2.y, false, 'arterial', true, 0);
            this.gen._spawnHorizonStream(sc2.x + 28, sc2.y + 28, true, 'minor', true, 0);
            this.gen._spawnHorizonStream(sc2.x - 28, sc2.y - 28, false, 'minor', true, 0);
            return;
          }
        }

        // 阶段二溢出：当所有一级中心（主城区 + 高新/天府一级中心）各自均已拥有 >= 2 座专属二级中心后，剩余名额才允许溢出赋能到外围资源小镇！
        const allPrimarySatisfied = anchors.every((a) => (ownedCnt.get(a.id) || 0) >= 2);
        if (allPrimarySatisfied && curSecondary.length < secondaryTarget) {
          for (let hi = 1; hi < (this.field.hubs || []).length; hi++) {
            const hb = this.field.hubs[hi];
            if (hb.era === 'medieval_near' || !this._activatedHubIndices.has(hi)) continue;
            if (!isSpotClear(hb.x, hb.y, false, true)) continue;
            let tooClose = false;
            for (const ex of this.subcenters) {
              if (Math.hypot(hb.x - ex.x, hb.y - ex.y) < 1100) { tooClose = true; break; }
            }
            if (tooClose) continue;
            const scOv = {
              x: Math.round(hb.x),
              y: Math.round(hb.y),
              level: 2,
              parentId: 'town_overflow',
              label: secNames[curSecondary.length % secNames.length],
              weight: 0.65,
            };
            this.subcenters.push(scOv);
            if (this.field.invalidateFieldRegion) this.field.invalidateFieldRegion(scOv.x, scOv.y, 1200);
            this._hwPlanNextTryMonth = this.totalMonths;
            this.gen._spawnHorizonStream(scOv.x, scOv.y, true, 'arterial', true, 0);
            this.gen._spawnHorizonStream(scOv.x, scOv.y, false, 'arterial', true, 0);
            this.gen._spawnHorizonStream(scOv.x + 28, scOv.y + 28, true, 'minor', true, 0);
            return;
          }
        }
      }
      // 本月未找到可落址点：退避 6 个月再试
      this._nextSubcenterTryMonth = this.totalMonths + 6;
    }

    /* ===================== 3. v6.0 中世纪→现代无缝转型与主城渐进升级 ===================== */
    _transitionMedievalToModern() {
      const ep = this.field.eraParams || { eraTransitionMonth: 30, historicPreserveRatio: 0.65, wallRetention: 0.55, coreUpgradeRate: 1.0 };
      const plan = this.field._modernExpansionPlan;
      if (!plan) return;

      // 1. 确保古城墙完整闭合并计算古城保护半径
      if (!this.medievalWall) this._buildDynamicNonCircularMedievalWall();
      if (this.medievalWall) {
        this.medievalWall.builtSides = this.medievalWall.verts.length;
        if (this.medievalWall.sideProgress) this.medievalWall.sideProgress.fill(1);
        let sumR = 0;
        const mhH = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
        for (const v of this.medievalWall.verts) sumR += Math.hypot(v.x - mhH.x, v.y - mhH.y);
        this.historicCoreRadius = Math.max(580, sumR / Math.max(1, this.medievalWall.verts.length));
      } else {
        this.historicCoreRadius = 780;
      }

      this.historicQuarterAngle = plan.historicQuarterAngle || 0;
      const preserveRatio = Math.max(0.15, Math.min(1.0, ep.historicPreserveRatio !== undefined ? ep.historicPreserveRatio : 0.65));
      const halfSpan = Math.PI * preserveRatio;
      const inPreservedSector = (x, y) => {
        const mhSq = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
        if (Math.hypot(x - mhSq.x, y - mhSq.y) < 240) return true; // 最内层历史广场永久保留
        let dAng = Math.abs(Math.atan2(y, x) - this.historicQuarterAngle);
        if (dAng > Math.PI) dAng = Math.PI * 2 - dAng;
        return dAng <= halfSpan;
      };

      // 2. 严格按【非圆古城墙多边形】区分城内古城与城外旧郊，支持两种演进模式：
      //    - inherit_arterial（默认）：城外中世纪郊区路直接升格拓宽为现代主干道，现代路网从其两侧无缝生长；
      //    - clear_regrid：城外零散乡村旧路拆除重划，现代路网紧贴真实非圆城墙/环城大道无缝铺开！
      const outerMode = ep.outerSuburbMode || 'inherit_arterial';
      const hasAsphaltTech = Boolean(this.tech && this.tech.hasUnlocked('e3_asphalt'));
      const wallVerts = this.medievalWall ? this.medievalWall.verts : null;
      const inheritedOuterSeeds = [];
      this.medievalRoadsArchive = [];
      for (const r of this.timedRoads) {
        let cur = [];
        const flush = () => {
          if (cur.length >= 2) {
            const mid = cur[Math.floor(cur.length / 2)];
            const insideWall = wallVerts ? pointInPoly(mid.x, mid.y, wallVerts) : (Math.hypot(mid.x, mid.y) <= this.historicCoreRadius);
            if (insideWall) {
              const preserved = inPreservedSector(mid.x, mid.y);
              const wantAsphaltIn = Boolean(!preserved && (r.tier === 'major' || r.tier === 'arterial'));
              const segCntIn = Math.max(1, cur.length - 1);
              this.medievalRoadsArchive.push({
                id: `med_arch_${this.medievalRoadsArchive.length}`,
                tier: r.tier,
                pts: cur.map((pt) => ({ x: pt.x, y: pt.y, birthT: 0, state: 'built' })),
                eraTag: 'medieval',
                insideWall: true,
                preservedHistoric: preserved,
                upgraded: Boolean(wantAsphaltIn && hasAsphaltTech && this._fastOneShot),
                needsAsphaltUpgrade: Boolean(wantAsphaltIn && hasAsphaltTech && !this._fastOneShot),
                asphaltUpgraded: wantAsphaltIn ? new Uint8Array(segCntIn).fill((hasAsphaltTech && this._fastOneShot) ? 1 : 0) : null,
                roadGrade: wantAsphaltIn ? new Uint8Array(segCntIn).fill((hasAsphaltTech && this._fastOneShot) ? 2 : (this.tech && this.tech.hasUnlocked('e2_build3') && this._fastOneShot ? 1 : 0)) : null,
                targetGrade: wantAsphaltIn ? (hasAsphaltTech ? 2 : (this.tech && this.tech.hasUnlocked('e2_build3') ? 1 : 0)) : 0,
                needsRoadUpgrade: Boolean(wantAsphaltIn && !this._fastOneShot && this.tech && (this.tech.hasUnlocked('e2_build3') || hasAsphaltTech)),
                upgradePriority: (r.tier === 'major' ? 3 : r.tier === 'arterial' ? 2 : 1) + (preserved ? -5 : 0),
              });
            } else {
              // v10.2.1 铁律：严禁在中世纪→现代转型时删除任何已建道路！
              // 城外主干/次干/资源小镇联络土路/村镇十字路与已建微巷 100% 完整归档保留，绝不突然消失！
              // [OPEN-35 / RL40] 外围资源小镇的中世纪普通村巷在进入现代时归类为三级支路(minor)，
              // 仅保留城际联络道(isTownAccessRoad)与小镇核心十字干道(isTownCoreCross)为二级路(arterial)，
              // 彻底消除小镇密密麻麻全是粗大一二级干道的视觉倒挂！
              const _mhArch = (this.field && this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
              const _dCoreArch = Math.hypot(mid.x - _mhArch.x, mid.y - _mhArch.y);
              let _inOuterTownArch = false;
              if (_dCoreArch > 460 && this.field && this.field.hubs && this.field.hubs.length > 1) {
                for (let _hi = 1; _hi < this.field.hubs.length; _hi++) {
                  const _oh = this.field.hubs[_hi];
                  if (_oh && Math.hypot(mid.x - _oh.x, mid.y - _oh.y) < 380) { _inOuterTownArch = true; break; }
                }
              }
              const isTownTrunk = Boolean(r.isTownAccessRoad || r.isTownCoreCross);
              const isSkelOrAccess = _inOuterTownArch
                ? isTownTrunk
                : Boolean(r.tier === 'major' || r.tier === 'arterial' || isTownTrunk);
              const segCntOut = Math.max(1, cur.length - 1);
              this.medievalRoadsArchive.push({
                id: `med_outer_up_${this.medievalRoadsArchive.length}`,
                tier: _inOuterTownArch
                  ? (isTownTrunk ? 'arterial' : 'minor')
                  : (isSkelOrAccess ? (r.tier === 'major' ? 'major' : 'arterial') : 'minor'),
                pts: cur.map((pt) => ({ x: pt.x, y: pt.y, birthT: 0, state: 'built' })),
                eraTag: 'inherited_outer',
                insideWall: false,
                preservedHistoric: false,
                isTownAccessRoad: Boolean(r.isTownAccessRoad),
                isTownCoreCross: Boolean(r.isTownCoreCross),
                upgraded: Boolean(isSkelOrAccess && hasAsphaltTech && this._fastOneShot),
                needsAsphaltUpgrade: Boolean(isSkelOrAccess && hasAsphaltTech && !this._fastOneShot),
                asphaltUpgraded: isSkelOrAccess ? new Uint8Array(segCntOut).fill((hasAsphaltTech && this._fastOneShot) ? 1 : 0) : null,
                roadGrade: isSkelOrAccess ? new Uint8Array(segCntOut).fill((hasAsphaltTech && this._fastOneShot) ? 2 : (this.tech && this.tech.hasUnlocked('e2_build3') && this._fastOneShot ? 1 : 0)) : null,
                targetGrade: isSkelOrAccess ? (hasAsphaltTech ? 2 : (this.tech && this.tech.hasUnlocked('e2_build3') ? 1 : 0)) : 0,
                needsRoadUpgrade: Boolean(isSkelOrAccess && !this._fastOneShot && this.tech && (this.tech.hasUnlocked('e2_build3') || hasAsphaltTech)),
                upgradePriority: isSkelOrAccess ? 2 : 1,
              });
              if (isSkelOrAccess) inheritedOuterSeeds.push({ x: mid.x, y: mid.y });
            }
          }
          cur = [];
        };
        for (const pt of r.pts) {
          if (pt.birthT <= 0.5) cur.push(pt);
          else flush();
        }
        flush();
      }

      this._builtCacheDirty = true;
      this._cacheEpoch = (this._cacheEpoch || 0) + 1;

      // 2.5 v6.2 中世纪商道升级：城墙内保留中世纪石板古道，城墙外土路自动升级为现代二级道路（arterial 次干道）！
      this.upgradedTradeRoads = [];
      const keptInnerTrade = [];
      for (const tr of (this.tradeRoads || [])) {
        if (!tr.pts || tr.pts.length < 2) continue;
        let innerSeg = [], outerSeg = [];
        const flushIn = () => { if (innerSeg.length >= 2) keptInnerTrade.push({ ...tr, pts: innerSeg }); innerSeg = []; };
        const flushOut = () => { if (outerSeg.length >= 2) this.upgradedTradeRoads.push({ id: `up_tr_${this.upgradedTradeRoads.length}`, tier: 'arterial', pts: outerSeg }); outerSeg = []; };
        for (let i = 0; i < tr.pts.length; i++) {
          const pt = tr.pts[i];
          const inW = wallVerts ? pointInPoly(pt.x, pt.y, wallVerts) : (Math.hypot(pt.x, pt.y) <= this.historicCoreRadius);
          if (inW) {
            if (outerSeg.length) { outerSeg.push(pt); flushOut(); }
            innerSeg.push(pt);
          } else {
            if (innerSeg.length) { innerSeg.push(pt); flushIn(); }
            outerSeg.push(pt);
          }
        }
        flushIn();
        flushOut();
      }
      this.tradeRoads = keptInnerTrade;
      this.farmlandLanes = [];

      // 3. 古城墙遗址部分保留 + 拆除段改建为“环城林荫大道（Ring Boulevard）”
      this.ringBoulevardRoads = [];
      if (this.medievalWall && this.medievalWall.verts.length >= 3) {
        const verts = this.medievalWall.verts;
        const wallRet = Math.max(0, Math.min(1, ep.wallRetention !== undefined ? ep.wallRetention : 0.55));
        const halfWallSpan = Math.PI * wallRet;
        const preservedSides = [];
        for (let i = 0; i < verts.length; i++) {
          const a = verts[i], b = verts[(i + 1) % verts.length];
          const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
          let dAng = Math.abs(Math.atan2(my, mx) - this.historicQuarterAngle);
          if (dAng > Math.PI) dAng = Math.PI * 2 - dAng;
          const keepWall = wallRet >= 0.98 || (wallRet > 0.02 && dAng <= halfWallSpan);
          preservedSides.push(keepWall);
          if (!keepWall) {
            this.ringBoulevardRoads.push({
              id: `ring_blvd_${i}`,
              tier: 'major',
              pts: [{ x: a.x, y: a.y, birthT: 0, state: 'built' }, { x: b.x, y: b.y, birthT: 0, state: 'built' }],
            });
          }
        }
        this.medievalWall.preservedSides = preservedSides;
      }

      // 4. 唤醒 15km 现代城外张量场与 4~6 个现代卫星小镇（零重置，直接在城外无缝生长！）
      this.eraPhase = 'modern_sprawl';
      this._eraModernStartMonth = this.totalMonths;
      this.isMedieval = false;
      this.field.isMedieval = false;
      this.field.medievalWallRef = null; // 城外现代道路不再被城墙裁剪（内城由 historicCoreRadius 保护）
      this.field.noiseAmount = plan.modernNoise || 0.12;

      // 4.5 v6.3 绝不替换底图、绝不重置 hubs！同一张地图上主城自然外扩，并解锁开局已存在的远郊现代资源点！
      if (this.field.hubs && this.field.hubs[0]) {
        this.field.hubs[0].radius = 1950;
      }
      for (const og of plan.outerGrids) {
        this.field.addGrid(og.x, og.y, og.radius, og.decay, og.deg);
      }

      // 5. 初始化现代城外增量流线生成器，保留全部已有未建蓝图（v10.5.0 全量紫蓝图跨时代零消失、零几何突变！）
      if (this.diagLogger && this.diagLogger.recordArchivedUids) {
        this.diagLogger.recordArchivedUids(this.plannedSegments);
      }
      const keptUnbuilt = (this.plannedSegments || []).filter((s) => s && s.state === 'planned' && s.a && s.b);
      this.plannedSegments = keptUnbuilt;
      this.activePlannedSegments = keptUnbuilt.slice();
      this._dormantPlannedSegments = [];
      this._builtRoadIds = new Set();
      this._archivedBuiltSegCount = (this._archivedBuiltSegCount || 0) + (this._builtSegCount || 0);
      this._archivedSkeletonCount = (this._archivedSkeletonCount || 0) + (this._builtSkeletonCount || 0);
      this._builtSegCount = 0;
      this._builtSkeletonCount = 0;
      this._maxBuiltR = Math.max(140, this._maxBuiltR || 140);
      this._newlyBuiltSegs = [];
      this._builtCacheDirty = true;
      this._cacheEpoch = 0;
      // v9.12 增量 59×59 道路密度网格（供高速代价场 O(1) 复用，不再扫描 6 万顶点）+ 智能冷却退避
      this._incGridDim = 59;
      this._incGridHalf = 6380;
      this._incGridCell = 220;
      if (!this._incRoadCount) this._incRoadCount = new Float32Array(59 * 59);
      if (!this._incMajorCount) this._incMajorCount = new Float32Array(59 * 59);
      this._incRoadCount.fill(0);
      this._incMajorCount.fill(0);
      this._hwPlanNextTryMonth = 0;
      this._nextSubcenterTryMonth = 0;
      this._lastHwDoneMonth = 0;
      this._matureSpawnedCount = 0;
      // v9.13 纯事件驱动总线 + 世界状态机 + 160² 疏密目标图 + 去时间化局部中心发展模型
      this.eventBus = this.eventBus || (window.CityEventBus ? new window.CityEventBus() : null);
      this.worldState = 'PEACE';
      this.targetDensityMap = this.targetDensityMap || (window.TargetDensityMap ? new window.TargetDensityMap(160, 7000) : null);
      this.regionModels = [];
      this.timedRoads = [];
      this._trackedRoadIds = new Set();
      this._activatedHubIndices = new Set([0]);
      this.activeCorridors = [];
      this._corridorOrder = [];
      for (let i = 1; i < this.field.hubs.length; i++) {
        if (this.field.hubs[i].era === 'modern_far') this._corridorOrder.push(i);
      }
      if (!(this.field.randConfig && this.field.randConfig.townOrder === false)) for (let i = this._corridorOrder.length - 1; i > 0; i--) {
        const j = Math.floor(this._rng() * (i + 1));
        const tmp = this._corridorOrder[i]; this._corridorOrder[i] = this._corridorOrder[j]; this._corridorOrder[j] = tmp;
      }
      if (this._corridorOrder.length > 0) {
        const h1 = this.field.hubs[this._corridorOrder[0]];
        this.activeCorridors.push({ x: h1.x, y: h1.y, weight: 0.85, hubIdx: this._corridorOrder[0], activatedHub: false });
      }

      this.builtR = 0.25;
      this.horizonR = 0.31;
      if (plan.modernMorphParams && this.field.morphParams) {
        Object.assign(this.field.morphParams, plan.modernMorphParams);
      }
      const mRP = plan.modernRoadParams || { majorSep: 175, arterialSep: 92, minorSep: 50 };
      this.gen.initHorizonOnline({ majorSep: mRP.majorSep, arterialSep: mRP.arterialSep, minorSep: mRP.minorSep, skipMainHubSeed: true });
      // 关键有机融合：把已沿用的城外旧主干、环城林荫道、升级二级商道全部注册进现代空间网格，新生现代道路碰到它们会自然 T 型吸附止步，绝不双重重叠压上去！
      const inheritedForGrid = []
        .concat(this.medievalRoadsArchive.filter((r) => !r.insideWall))
        .concat(this.ringBoulevardRoads || [])
        .concat(this.upgradedTradeRoads || []);
      if (this.gen.registerInheritedRoads) {
        this.gen.registerInheritedRoads(inheritedForGrid, this.medievalWall ? this.medievalWall.verts : null);
      }

      // v6.4 彻底废除城墙角点与旧路中段的 activateHubHorizon（根治满圈黑十字残影！），
      // 改为严格从【城外旧路开放末端】或【古城门外法线】单向向外平滑延续！
      const outerTips = [];
      if (outerMode === 'inherit_arterial') {
        // 收集所有沿用的城外旧路与升级二级商道的最外缘端点及其出射向量
        const outerRoads = []
          .concat(this.medievalRoadsArchive.filter((r) => !r.insideWall))
          .concat(this.upgradedTradeRoads || []);
        for (const r of outerRoads) {
          if (!r.pts || r.pts.length < 2) continue;
          const pStart = r.pts[0], pEnd = r.pts[r.pts.length - 1];
          const rStart = Math.hypot(pStart.x, pStart.y), rEnd = Math.hypot(pEnd.x, pEnd.y);
          // 只从向外伸展的那一端继续往外长！
          if (rEnd >= rStart && rEnd > this.historicCoreRadius * 0.92) {
            const prev = r.pts[Math.max(0, r.pts.length - 2)];
            outerTips.push({ x: pEnd.x, y: pEnd.y, dx: pEnd.x - prev.x, dy: pEnd.y - prev.y, r: rEnd });
          } else if (rStart > this.historicCoreRadius * 0.92) {
            const next = r.pts[1];
            outerTips.push({ x: pStart.x, y: pStart.y, dx: pStart.x - next.x, dy: pStart.y - next.y, r: rStart });
          }
        }
        // 按间距 >= 220m 去重挑选外缘开放末端，单向向外延续
        outerTips.sort((a, b) => b.r - a.r);
        const chosen = [];
        for (const t of outerTips) {
          if (chosen.length >= 64) break;
          if (chosen.some((c) => Math.hypot(c.x - t.x, c.y - t.y) < 75)) continue;
          chosen.push(t);
          this.gen.spawnOutwardContinuation(t.x, t.y, t.dx, t.dy, 'major');
        }
      }
      // 拆除重划模式（或城门处尚无旧路延续时）：从古城门外缘沿法线单向向外生长
      const seededAngles = outerTips.map((t) => Math.atan2(t.y, t.x));
      for (const g of (this.medievalGates || [])) {
        const r = Math.hypot(g.x, g.y) || 1;
        const gx = g.x + (g.x / r) * 24, gy = g.y + (g.y / r) * 24;
        if (outerMode === 'clear_regrid' || !outerTips.some((t) => Math.hypot(t.x - gx, t.y - gy) < 260)) {
          this.gen.spawnOutwardContinuation(gx, gy, g.x / r, g.y / r, 'major');
          seededAngles.push(Math.atan2(gy, gx));
        }
      }
      // v7.1 全向防东侧空白补种：检查 8 个方位扇区，若某方向（如正东）缺乏外延尖端，从该方向城墙/环城大道外缘单向向外补 1 条延续干道！
      const baseWallR = Math.max(360, this.historicCoreRadius || 420);
      for (let sIdx = 0; sIdx < 8; sIdx++) {
        const ang = (sIdx / 8) * Math.PI * 2 - Math.PI;
        const covered = seededAngles.some((a) => {
          let diff = Math.abs(a - ang);
          if (diff > Math.PI) diff = Math.PI * 2 - diff;
          return diff < 0.42;
        });
        if (!covered) {
          const sx = Math.cos(ang) * (baseWallR + 40);
          const sy = Math.sin(ang) * (baseWallR + 40);
          this.gen.spawnOutwardContinuation(sx, sy, Math.cos(ang), Math.sin(ang), 'major');
        }
      }
      if (this.targetDensityMap) this.targetDensityMap.bakeFull(this.field, this);
      if (this.field && this.field.resourceMap) {
        if (!this.field.resourceMap._generated) this.field.resourceMap.generate(this.field);
        this.field.resourceMap.buildAgriRoadNetwork(this.field, false);
      }
      this._syncLocalRegionModels();
      if (this.eventBus) this.eventBus.emit('TECH_UNLOCK', { era: 'modern' });
      this._ingestPlanned(this.gen.expandHorizonTo(this.horizonR, this.activeCorridors));
      this._commitModernSegments();
      this._updateStats();
    }

    /**
     * 主城旧路现代化进度统计：
     * [Antigravity01] 彻底移除旧版免费强行 `remaining[i].upgraded = true` 偷懒换皮！
     * 所有中世纪旧土路必须等解锁 `e3_asphalt` 科技后，经由 `enqueueAsphaltUpgradeSites`
     * 消耗真实沥青与混凝土并由粉色施工小人逐段翻修完成后才标记 `upgraded = true`！
     */
    _stepCoreModernization() {
      const mAge = this.totalMonths - (this._eraModernStartMonth || 0);
      if (!this.medievalRoadsArchive.length) return;
      const upgradable = this.medievalRoadsArchive.filter(
        (r) => !r.preservedHistoric && (r.tier === 'major' || r.tier === 'arterial')
      );
      if (!upgradable.length) { this.coreUpgradePct = 0; return; }
      const done = upgradable.filter((r) => r.upgraded).length;
      this.coreUpgradePct = Math.round((done / upgradable.length) * 100);
      if (mAge >= 24 && this.eraPhase === 'modern_sprawl') {
        this.eraPhase = 'modern_metropolis';
      }
    }

    _updateStats() {
      this._graphDirty = true;
      // v9.11 O(1) 增量统计，告别每月全量扫描 3 万条历史 plannedSegments 数组！
      const builtSegs = (this._archivedBuiltSegCount || 0) + (this._builtSegCount || 0);
      const plannedSegs = this.activePlannedSegments ? this.activePlannedSegments.length : 0;
      const maxR = this._maxBuiltR || 140;
      const diamM = Math.round(maxR * 2);
      let stageLabel = '';
      if (this.timeline && this.timeline.current) {
        const km = diamM >= 1000 ? `${(diamM / 1000).toFixed(1)}km` : `${diamM}m`;
        const curSt = this.timeline.current;
        const icon = curSt.era === 'medieval' ? '🏰' : '🏙';
        stageLabel = `${icon} [${curSt.id}] ${curSt.name} (${km})`;
      } else if (this.isMedieval) {
        if (this.medievalWall && this.medievalWall.builtSides >= this.medievalWall.verts.length) {
          stageLabel = '🏰 阶段 IV · 非圆石墙合龙 + 稀疏关厢与四村路网';
        } else if (this.medievalWall) {
          stageLabel = `🏰 阶段 III · 非圆石墙逐段修筑中 (${this.medievalWall.builtSides}/${this.medievalWall.verts.length})`;
        } else if (this.totalMonths >= 12) {
          stageLabel = '🏰 阶段 II · 城心微巷加密 + 贸易干道连通';
        } else {
          stageLabel = '🏰 阶段 I · 稀疏非对称起步 + 探索干道';
        }
      } else {
        const km = diamM >= 1000 ? `${(diamM / 1000).toFixed(1)}km` : `${diamM}m`;
        if (this.subcenters.length >= 2) stageLabel = `🏙 阶段 IV · 主核+${this.subcenters.length}副中心多核路网 (${km})`;
        else if (this._activatedHubIndices.size >= 2) stageLabel = `🏙 阶段 III · 资源走廊高速贯通 + 小镇联动 (${km})`;
        else if (this.totalMonths >= 4) stageLabel = `🏙 阶段 II · 主城干道网非对称外扩 (${km})`;
        else stageLabel = `🏙 阶段 I · 十字大道起步 (${km})`;
      }
      const ds = (this.field.highwayNet && this.field.highwayNet.demandStats) || {};
      this.stats = {
        builtSegs,
        plannedSegs,
        highways: this.timedHighways.length,
        jct3Way: ds.jct3Way || 0,
        jct4Way: ds.jct4Way || 0,
        serviceICs: ds.serviceICs || 0,
        elevatedPct: ds.elevatedPct || 0,
        tunnelPct: ds.tunnelPct || 0,
        tradeRoads: this.tradeRoads.length,
        diameterM: diamM,
        stageLabel,
      };
    }

    ensureRoadGraph() {
      // [OPEN-11] 纳入 _hwProgressVer，确保高速渐进施工推进时同步刷新路网图！
      const sig = `${this._builtSegCount || 0}|${this._archivedBuiltSegCount || 0}|${(this.timedHighways && this.timedHighways.length) || 0}|${this._hwProgressVer || 0}|${(this.tradeRoads && this.tradeRoads.length) || 0}|${(this.playerRoads && this.playerRoads.length) || 0}|${this._cacheEpoch || 0}|${this.isMedieval ? 1 : 0}`;
      if (this._graphDirty && (this._graphBuiltSig !== sig || !this.roadGraph.nodes.length)) {
        this.roadGraph.buildFromSim(this);
        this._graphBuiltSig = sig;
      }
      this._graphDirty = false;
      return this.roadGraph;
    }

    findPath(startPt, endPt) {
      this.ensureRoadGraph();
      return this.roadGraph.findPath(startPt, endPt);
    }

    exportRoadJSON() {
      this.ensureRoadGraph();
      return {
        lab: 'tensor_roads_lab_v3',
        era: this.isMedieval ? 'medieval' : 'modern',
        year: this.year,
        month: this.month,
        diameterM: this.stats.diameterM,
        highways: this.timedHighways.map((h) => ({ id: h.id, kind: h.kind, pts: h.pts })),
        tradeRoads: this.tradeRoads.map((t) => ({ kind: t.kind, pts: t.pts })),
        wall: this.medievalWall ? { verts: this.medievalWall.verts, gates: this.medievalGates } : null,
        roads: this.timedRoads.map((r) => ({ tier: r.tier, pts: r.pts.filter((p) => p.state === 'built') })).filter((r) => r.pts.length >= 2),
        graph: { nodes: this.roadGraph.nodes, edges: this.roadGraph.edges },
      };
    }
  }

  window.PureRoadGrowthSim = PureRoadGrowthSim;
})();
