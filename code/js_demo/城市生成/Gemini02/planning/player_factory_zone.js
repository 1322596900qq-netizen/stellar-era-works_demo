/**
 * @file planning/player_factory_zone.js
 * @description v9.56.0 玩家工业区/组装站（四项 P0 缺陷全量修复版）：
 * 1) BUG-22 修复：严格对齐《寻路v8.0》「海洋/无桥水体/高山 = 陆运天险 T_RED + regions[] O(1) 连通域秒判拦截」，
 *    废除一切寻路失败降级直线与断头跨湾拼接，无路不可达直接 return null 拒发陆运车，彻底根除货车/马车从海上走！
 * 2) BUG-19 修复：货运车队完全独立于市民名册（绝无市民开货车回家），新增「工厂二级产物多点配送车队（goodsDistHaulers）」，
 *    按计划路线从工厂依次给缺货超市/商业区卸货后再返厂待命！
 * 3) BUG-20 修复：提供 isConnectedToCityRoadNet(sim) 真实通车门控，未修通工业区道路前绝不凭空刷出闲逛人车！
 * 4) BUG-21 修复：配合 blueprint_scheduler.js 将 activeBuildSites 在建工地深度融入时序控制，本批蓝图实建完才规划新蓝图/跨时代！
 * @version 9.56.0
 */
(function () {
  const T_GREEN = 0; // 平地（代价 1.0）
  const T_RED = 2;   // 天险红区：海洋/湖泊/无桥河流/陡峭高山（陆运车辆与行人绝对禁行！）
  const T_ROAD = 3;  // 已建道路/真实桥面（代价 0.24，仅真实桥面可跨越水体）

  class MinHeap {
    constructor() { this.items = []; }
    push(node, prio) {
      const a = this.items;
      a.push({ node, prio });
      let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (a[p].prio <= a[i].prio) break;
        const t = a[p]; a[p] = a[i]; a[i] = t;
        i = p;
      }
    }
    pop() {
      const a = this.items;
      if (!a.length) return null;
      const top = a[0];
      const last = a.pop();
      if (a.length) {
        a[0] = last;
        let i = 0;
        const n = a.length;
        while (true) {
          let s = i, l = (i << 1) + 1, r = l + 1;
          if (l < n && a[l].prio < a[s].prio) s = l;
          if (r < n && a[r].prio < a[s].prio) s = r;
          if (s === i) break;
          const t = a[i]; a[i] = a[s]; a[s] = t;
          i = s;
        }
      }
      return top.node;
    }
    get size() { return this.items.length; }
  }

  function buildPolylineMeta(pts) {
    const clean = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      if (clean.length > 0 && Math.hypot(p.x - clean[clean.length - 1].x, p.y - clean[clean.length - 1].y) < 0.8) continue;
      clean.push({ x: p.x, y: p.y, onRoad: Boolean(p.onRoad) });
    }
    if (clean.length < 2) {
      const p0 = clean[0] || { x: 0, y: 0, onRoad: false };
      clean.push({ x: p0.x + 1, y: p0.y, onRoad: p0.onRoad });
    }
    const cumLen = new Float64Array(clean.length);
    let total = 0;
    for (let i = 1; i < clean.length; i++) {
      total += Math.hypot(clean[i].x - clean[i - 1].x, clean[i].y - clean[i - 1].y);
      cumLen[i] = total;
    }
    return { pts: clean, cumLen, totalLen: Math.max(1, total) };
  }

  function samplePolylineAt(meta, dist, reverse = false) {
    const pts = meta.pts;
    const cum = meta.cumLen;
    const tot = meta.totalLen;
    const d = reverse ? Math.max(0, Math.min(tot, tot - dist)) : Math.max(0, Math.min(tot, dist));
    let lo = 0, hi = pts.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cum[mid] <= d) lo = mid;
      else hi = mid - 1;
    }
    const i = lo;
    const segL = Math.max(1e-4, cum[i + 1] - cum[i]);
    const f = Math.max(0, Math.min(1, (d - cum[i]) / segL));
    const a = pts[i], b = pts[i + 1];
    const x = a.x + (b.x - a.x) * f;
    const y = a.y + (b.y - a.y) * f;
    const dx = reverse ? (a.x - b.x) : (b.x - a.x);
    const dy = reverse ? (a.y - b.y) : (b.y - a.y);
    return { x, y, angle: Math.atan2(dy, dx), onRoad: Boolean(a.onRoad && b.onRoad) };
  }

  class PlayerFactoryZoneManager {
    constructor(field) {
      this.field = field;
      this.enabled = true;
      this.active = false;
      this.phase = 0;
      this.isMedievalEra = true;
      this.cx = 0;
      this.cy = 0;
      this.angle = 0;
      this.cosA = 1;
      this.sinA = 0;
      this.width = 180;
      this.height = 120;
      this.distToMainM = 0;
      this.corners = [];
      this.roadPins = [];
      this.highwayPin = null;
      this.nativeRailStationKey = null;
      this.nativeHighwayBlueprintId = null;

      this.relocatedOldSite = null;
      this._relocatedToSuburb = false;
      this.oldIndustrialZone = null; // v10.5.0 主城旧工业区（永久保留运行，绝不拆迁！）
      this.newIndustrialZone = null; // v10.5.0 外围新工业区（工业时代起新增扩容，与旧工业区并存！）

      // 真实建材与二级产物供应链状态（客货彻底分离！）
      this.resourceGateEnabled = true;
      this.rawStock = 240;
      this.matStock = 220;
      this.goodsStock = 36;         // 工厂二级消费品库存（供超市/商业区多点配送）
      this.deliveredRoadMat = 16;
      this.totalMatDelivered = 0;
      this.totalGoodsDelivered = 0;
      this.totalSupermarketsServed = 0;
      this.totalSegsBuiltByMat = 0;
      this.totalBuildTimeSec = 0;
      this.blockedByMatCount = 0;

      this.rawHaulers = [];         // 上游原料车/马车（资源小镇 ↔ 工业区）
      this.buildHaulers = [];       // 下游建材修路车/马车（工业区 ↔ 活跃蓝图工地）
      this.goodsDistHaulers = [];   // 二级产物多点配货车（工厂 → 超市1 → 超市2 → ... → 返厂）
      this.activeBuildSites = [];   // 活跃修路工地
      this.builderWorkers = [];     // 粉色施工小圆点

      this.pathStats = {
        roadPaths: 0,
        hpaPaths: 0,
        o1RegionRejects: 0,
        rejectedUnreachable: 0,
        waterViolations: 0,
        roadStepSamples: 0,
        totalStepSamples: 0,
      };
      this._localRoadGraph = null;
      this._localRoadGraphTick = -1;
      this._macroGrid = null;       // 40m HPA* 宏观网格 + T_RED 天险 + regions[] O(1) 连通域表
      this._macroRoadStampTick = -1;
      this._connectedCacheTick = -1;
      this._connectedCacheVal = false;
      this._pathCache = new Map();       // v9.63.0 粗粒度寻路缓存（防 T10/T11 每帧重算卡成 PPT！）
      this._framePathBudget = 2;
      this._goodsDispatchCooldown = 0;

      // v9.57.0 双权限分离（CITY_AI vs PLAYER_AGENT）：玩家/文明工业区内部独立建造控制器
      this.playerAgent = {
        authority: 'PLAYER_AGENT',
        ownerMode: 'AI_SIMULATING_PLAYER', // 可切换为 'HUMAN_PLAYER' 或 'AI_SIMULATING_PLAYER'（多文明通用）
        internalBuildings: [],             // 厂区内部独立建筑（planned → constructing → built，CITY_AI 无权干涉！）
        builtCount: 0,
      };
      // v9.57.0 资源小镇十字核心路与开采解锁状态（先修小镇核心十字路 + 联络蓝图路，建成后才解锁采矿！）
      this.townStates = new Map(); // hubIdx -> { hubIdx, crossSegs: [], accessSegs: [], crossBuilt: 0, miningUnlocked: false }

      this._siteSeq = 1;
      this._workerSeq = 1;
      this._submittedPinIds = new Set();
      this._corridorInjected = false;
      this._railSubmitted = false;
      this._highwaySubmitted = false;
      this._placedNear = false;
      this._lastPhase = 0;
      this._landGrid = null;
      this._landMask = null;
      this._simClock = 0;
    }

    clear() {
      this.active = false;
      this.phase = 0;
      this.isMedievalEra = true;
      this.corners = [];
      this.roadPins = [];
      this.highwayPin = null;
      this.nativeRailStationKey = null;
      this.nativeHighwayBlueprintId = null;
      this.relocatedOldSite = null;
      this._relocatedToSuburb = false;
      this.oldIndustrialZone = null; // v10.5.0 主城旧工业区（永久保留运行，绝不拆迁！）
      this.newIndustrialZone = null; // v10.5.0 外围新工业区（工业时代起新增扩容，与旧工业区并存！）
      this.rawStock = 240;
      this.matStock = 220;
      this.goodsStock = 36;
      this.deliveredRoadMat = 16;
      this.totalMatDelivered = 0;
      this.totalGoodsDelivered = 0;
      this.totalSupermarketsServed = 0;
      this.totalSegsBuiltByMat = 0;
      this.totalBuildTimeSec = 0;
      this.blockedByMatCount = 0;
      this.rawHaulers = [];
      this.buildHaulers = [];
      this.goodsDistHaulers = [];
      this.activeBuildSites = [];
      this.builderWorkers = [];
      this.pathStats = {
        roadPaths: 0, hpaPaths: 0, o1RegionRejects: 0,
        rejectedUnreachable: 0, waterViolations: 0,
        roadStepSamples: 0, totalStepSamples: 0,
      };
      this._localRoadGraph = null;
      this._localRoadGraphTick = -1;
      this._macroGrid = null;
      this._macroRoadStampTick = -1;
      this._connectedCacheTick = -1;
      this._connectedCacheVal = false;
      this._pathCache.clear();
      this._framePathBudget = 2;
      this._goodsDispatchCooldown = 0;
      this.playerAgent.internalBuildings = [];
      this.playerAgent.builtCount = 0;
      this.townStates.clear();
      this._siteSeq = 1;
      this._workerSeq = 1;
      this._submittedPinIds.clear();
      this._corridorInjected = false;
      this._railSubmitted = false;
      this._highwaySubmitted = false;
      this._placedNear = false;
      this._lastPhase = 0;
      this._landGrid = null;
      this._landMask = null;
      this._simClock = 0;
    }

    _containsPointInZoneRect(zone, wx, wy, pad = 14) {
      if (!zone || !zone.active) return false;
      const cx = zone.cx, cy = zone.cy;
      let cosA = zone.cosA, sinA = zone.sinA;
      let w = zone.width, h = zone.height;
      if (!Number.isFinite(cosA) || !Number.isFinite(sinA)) {
        if (zone.corners && zone.corners.length >= 4) {
          const ux = zone.corners[1].x - zone.corners[0].x;
          const uy = zone.corners[1].y - zone.corners[0].y;
          const ul = Math.hypot(ux, uy) || 1;
          cosA = ux / ul;
          sinA = uy / ul;
          if (!Number.isFinite(w)) w = ul;
          if (!Number.isFinite(h)) h = Math.hypot(zone.corners[3].x - zone.corners[0].x, zone.corners[3].y - zone.corners[0].y) || 120;
        } else {
          cosA = 1; sinA = 0;
        }
      }
      const dx = wx - cx, dy = wy - cy;
      const lx = dx * cosA + dy * sinA;
      const ly = -dx * sinA + dy * cosA;
      return Math.abs(lx) <= (w * 0.5 + pad) && Math.abs(ly) <= (h * 0.5 + pad);
    }

    /** [OPEN-31 / RL38] 严格解耦自动城市AI(CITY_AI)与模拟玩家AI(PLAYER_AI/PLAYER_AGENT)权限 */
    isPlayerAuthority(authority) {
      return authority === 'PLAYER_AI' || authority === 'PLAYER_AGENT' || authority === 'PLAYER';
    }

    /** 自动城市AI(CITY_AI)在任一工业区（含主城旧工业区与外围新工业区）内均严格禁建；仅玩家/模拟玩家AI可建 */
    canAuthorityBuildAt(authority, wx, wy, pad = 14) {
      if (this.isPlayerAuthority(authority)) return true;
      return !this.containsPoint(wx, wy, pad);
    }

    canAuthorityBuildSegment(authority, ax, ay, bx, by, pad = 6) {
      if (this.isPlayerAuthority(authority)) return true;
      return !this.intersectsSegment(ax, ay, bx, by, pad);
    }

    containsPoint(wx, wy, pad = 14) {
      if (!this.active) return false;
      const dx = wx - this.cx, dy = wy - this.cy;
      const lx = dx * this.cosA + dy * this.sinA;
      const ly = -dx * this.sinA + dy * this.cosA;
      if (Math.abs(lx) <= (this.width * 0.5 + pad) && Math.abs(ly) <= (this.height * 0.5 + pad)) return true;
      // [OPEN-31 / RL38] 旧工业区外迁后仍永久受工业禁建区保护，严禁自动城市AI穿插修路！
      if (this.oldIndustrialZone && this.oldIndustrialZone.active) {
        if (this._containsPointInZoneRect(this.oldIndustrialZone, wx, wy, pad)) return true;
      }
      return false;
    }

    intersectsSegment(ax, ay, bx, by, pad = 6) {
      if (!this.active) return false;
      if (this.containsPoint(ax, ay, pad) || this.containsPoint(bx, by, pad)) return true;
      const len = Math.hypot(bx - ax, by - ay);
      const steps = Math.max(4, Math.min(24, Math.ceil(len / 28)));
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        if (this.containsPoint(ax + (bx - ax) * t, ay + (by - ay) * t, pad)) return true;
      }
      return false;
    }

    /** BUG-20 门控：校验玩家工业区是否已有真实已建道路接通主城路网连通块！ */
    isConnectedToCityRoadNet(sim) {
      if (!this.active || !sim) return false;
      const tick = sim.totalMonths || 0;
      if (this._connectedCacheTick === tick) return this._connectedCacheVal;
      const graph = this._getRoadGraph(sim);
      if (!graph || !graph.nodes || graph.nodes.length < 6) {
        return false;
      }
      const hub0 = (this.field && this.field.hubs && this.field.hubs[0]) ? this.field.hubs[0] : { x: 0, y: 0 };
      const cityNode = this._nearestRoadNode(graph, hub0.x, hub0.y, 400);
      if (!cityNode) {
        this._connectedCacheTick = tick;
        this._connectedCacheVal = false;
        return false;
      }
      const cityComp = graph.compId ? graph.compId[cityNode.id] : -1;
      let ok = false;
      for (const pin of (this.roadPins || [])) {
        const px = pin.x + (pin.nx || 0) * 14, py = pin.y + (pin.ny || 0) * 14;
        const pNode = this._nearestRoadNode(graph, px, py, 160, cityComp);
        if (pNode) { ok = true; break; }
      }
      this._connectedCacheTick = tick;
      this._connectedCacheVal = ok;
      return ok;
    }

    /** 按 config/economy_config.js 动态计算并发活跃工地数（随实体工坊与多中心成长有机扩容，绝不作弊直建） */
    getMaxActiveSites(sim) {
      const lc = (window.STELLAR_ECONOMY_CONFIG && window.STELLAR_ECONOMY_CONFIG.LOGISTICS_CONFIG) || {};
      const base = Math.max(32, lc.baseActiveSitesMedieval || 16);
      const wsBuilt = (sim && sim.economy && sim.economy.stats) ? (sim.economy.stats.builtWorkshops || 0) : 0;
      const scCnt = (sim && sim.subcenters) ? sim.subcenters.length : 0;
      const isMod = Boolean(sim && !sim.isMedieval);
      const cap = isMod ? Math.max(300, lc.maxActiveSitesModern || 72) : (lc.maxActiveSitesModern || 72);
      const extra = wsBuilt * (lc.sitesPerWorkshopBonus || 3) + scCnt * (lc.sitesPerSubcenterBonus || 10) + (isMod ? 32 : 0);
      return Math.min(cap, Math.max(base, base + extra));
    }

    /** 统计当前在途实车数（马车 / 卡车 / 搬运工），用于严格库存门控与诊断审计 */
    getActiveVehicleCounts() {
      let onRoadCarts = 0, onRoadTrucks = 0, onRoadPorters = 0;
      const tally = (arr) => {
        if (!arr) return;
        for (let i = 0; i < arr.length; i++) {
          const v = arr[i];
          if (!v) continue;
          const m = v.vehicleMode || (v.isMedieval ? 'horse_cart' : 'truck');
          if (m === 'truck') onRoadTrucks++;
          else if (m === 'horse_cart') onRoadCarts++;
          else onRoadPorters++;
        }
      };
      tally(this.rawHaulers);
      tally(this.buildHaulers);
      tally(this.goodsDistHaulers);
      return { onRoadCarts, onRoadTrucks, onRoadPorters };
    }

    /** 按真实库存配额挑选下一辆发车形态：优先派发有余量的卡车，其次有余量的马车（严禁超库存刷车！） */
    _pickVehicleModeByFleet(sim) {
      const fleet = (sim && sim.economy && sim.economy.craftedFleet) || {};
      const craftedTrucks = Math.floor(fleet.truck || 0);
      const craftedCarts = Math.floor(fleet.horse_cart || 0);
      const active = this.getActiveVehicleCounts();
      if (craftedTrucks > 0 && active.onRoadTrucks < craftedTrucks) return 'truck';
      if (craftedCarts > 0 && active.onRoadCarts < craftedCarts) return 'horse_cart';
      if (craftedTrucks > 0) return 'truck';
      return 'porter';
    }

    /** 当前科技与手搓库存决定的主力物流载具形态：未手搓马车前严禁刷出马车，只用徒步搬运工！ */
    getTransportMode(sim) {
      const fleet = (sim && sim.economy && sim.economy.craftedFleet) || {};
      if ((fleet.truck || 0) > 0) return 'truck';
      if ((fleet.horse_cart || 0) > 0) return 'horse_cart';
      return 'porter';
    }

    getTransportModeInfo(sim) {
      const id = this.getTransportMode(sim);
      const label = id === 'truck' ? '工程重卡' : (id === 'horse_cart' ? '手搓马车' : '徒步搬运工');
      return { id, label };
    }

    _siteCostKey(seg, isMedieval) {
      if (isMedieval) {
        if (seg.tier === 'major') return 'medieval_major';
        if (seg.tier === 'arterial') return 'medieval_arterial';
        return 'medieval_minor';
      }
      if (seg.tier === 'major') return 'modern_major';
      if (seg.tier === 'arterial') return 'modern_arterial';
      return 'modern_minor';
    }

    enqueueRoadBuildSite(seg, isMedieval, sim) {
      if (!this.resourceGateEnabled || !this.active || !seg || !seg.a || !seg.b) return false;
      if (seg._buildSiteQueued || seg.state !== 'planned') return false;
      // OPEN-40 / RL45 硬门控：严禁未释放蓝图或刚释放当周期的蓝图跳过蓝色规划预览直接开工！
      if (sim && !sim._fastOneShot) {
        if (!seg._batchReleased) return false;
        const _relM = (seg._releasedMonth !== undefined) ? seg._releasedMonth : (seg.plannedMonth || 0);
        if (((sim.totalMonths || 0) - _relM) < 1) return false;
      }
      const maxSites = this.getMaxActiveSites(sim);
      if (this.activeBuildSites.length >= maxSites) {
        this.blockedByMatCount++;
        return false;
      }

      const costKey = this._siteCostKey(seg, isMedieval);
      const cc = (window.STELLAR_ECONOMY_CONFIG && window.STELLAR_ECONOMY_CONFIG.CONSTRUCTION_COSTS) || {};
      const entry = cc[costKey] || { costs: { wood: 2 }, durationSec: 2.4 };
      const costTotal = Object.values(entry.costs || {}).reduce((a, b) => a + b, 0) || 2.5;
      const tech = sim && sim.tech;
      const mechBoost = (tech && tech.hasUnlocked('e3_auto')) ? 0.22 : ((tech && tech.hasUnlocked('e2_steam')) ? 0.38 : 0.72);
      // OPEN-36 / RL41: 实体工期采用 1:1 实体秒（随倍速线性加快，不再乘星球天 120×）
      const duration = Math.max(0.8, (entry.durationSec || 2.4) * mechBoost);

      const mx = (seg.a.x + seg.b.x) * 0.5;
      const my = (seg.a.y + seg.b.y) * 0.5;
      seg._buildSiteQueued = true;

      this.activeBuildSites.push({
        id: this._siteSeq++,
        seg,
        costKey,
        isMedieval: Boolean(isMedieval),
        ax: seg.a.x, ay: seg.a.y,
        bx: seg.b.x, by: seg.b.y,
        mx, my,
        matRequired: costTotal,
        matDelivered: 0,
        matReady: false,
        haulerDispatched: false,
        reservedCost: null,
        buildDuration: duration,
        buildElapsed: 0,
        progress: 0,
        workersArrived: 0,
        createdAt: this._simClock,
      });
      return true;
    }

    /** 实体工坊 / 手工生产线 / 粮仓 / 二级仓库建造工地（材料已在 economy 中实扣，需运料+粉色工人施工完工！） */
    enqueueWorkshopSite(ws, sim) {
      if (!this.active || !ws) return false;
      this.activeBuildSites.unshift({
        id: this._siteSeq++,
        isWorkshopSite: true,
        workshop: ws,
        seg: null,
        costKey: 'workshop',
        isMedieval: Boolean(this.isMedievalEra),
        ax: ws.x - 16, ay: ws.y,
        bx: ws.x + 16, by: ws.y,
        mx: ws.x, my: ws.y,
        matRequired: 8,
        matDelivered: 0,
        matReady: false,
        prePaidByEconomy: true,
        haulerDispatched: false,
        reservedCost: { ...(ws.buildCost || {}) },
        buildDuration: Math.max(2.0, (ws.buildTimeSec || 4.8) * 0.65),
        buildElapsed: 0,
        progress: 0,
        workersArrived: 0,
        createdAt: this._simClock,
      });
      return true;
    }

    /** 统一移除工地：必须复位段标记，并把在途材料退回真实经济仓库！ */
    _dropBuildSite(site, reason = 'drop', sim = null) {
      if (!site) return;
      const seg = site.seg;
      if (seg && seg._buildSiteQueued) seg._buildSiteQueued = false;
      if (site.isWorkshopSite && site.workshop) {
        site.workshop.siteQueued = false;
        if (site.workshop.state === 'constructing') site.workshop.state = 'planned';
        if (sim && sim.economy && site.reservedCost) sim.economy.refundMaterials(site.reservedCost, sim.tech);
      }
      site.haulerDispatched = false;
      site.matReady = false;
      const idx = this.activeBuildSites.indexOf(site);
      if (idx >= 0) this.activeBuildSites.splice(idx, 1);
      for (let k = this.buildHaulers.length - 1; k >= 0; k--) {
        const h = this.buildHaulers[k];
        if (h.siteId !== site.id) continue;
        if (sim && sim.economy && h.reservedCost) {
          sim.economy.refundMaterials(h.reservedCost, sim.tech);
        }
        this.buildHaulers.splice(k, 1);
      }
      for (const w of this.builderWorkers) {
        if (w.siteId === site.id) { w.siteId = null; w.state = 'idle'; }
      }
      this._droppedSites = (this._droppedSites || 0) + 1;
      this._lastDropReason = reason;
    }

    /** 时代跳转 / 工厂搬迁 / 重建时，整批取消旧工地并复位段标记。 */
    cancelAllBuildSites(reason = 'cancel', sim = null) {
      while (this.activeBuildSites && this.activeBuildSites.length) {
        this._dropBuildSite(this.activeBuildSites[this.activeBuildSites.length - 1], reason, sim);
      }
    }

    consumeRoadMaterial(seg, isMedieval) {
      return this.enqueueRoadBuildSite(seg, isMedieval, null);
    }

    // v9.66.0 中世纪围墙蓝图工地入队：未建成的城墙边逐段进入工地队列，需橙色马车运石料 + 粉色工人砌筑！
    enqueueMedievalWallSites(sim) {
      if (!this.resourceGateEnabled || !this.active || !sim || !sim.medievalWall) return 0;
      const w = sim.medievalWall;
      const verts = w.verts;
      if (!verts || verts.length < 3) return 0;
      if (!w.sideProgress || w.sideProgress.length !== verts.length) {
        w.sideProgress = new Array(verts.length).fill(0);
        for (let k = 0; k < Math.min(verts.length, w.builtSides || 0); k++) w.sideProgress[k] = 1;
      }
      let queuedWallSides = 0;
      const activeIdxSet = new Set();
      for (const st of this.activeBuildSites) {
        if (st.isWallSite) { queuedWallSides++; activeIdxSet.add(st.wallSideIdx); }
      }
      const maxConcurrentWalls = 2;
      let added = 0;
      for (let i = (w.builtSides || 0); i < verts.length && queuedWallSides < maxConcurrentWalls; i++) {
        if (w.sideProgress[i] >= 1 || activeIdxSet.has(i)) continue;
        const a = verts[i], b = verts[(i + 1) % verts.length];
        const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
        const wallLen = Math.hypot(b.x - a.x, b.y - a.y);
        const cost = 5.0;
        const duration = Math.max(3.0, Math.min(8.0, wallLen / 95));
        // 插入到队首优先获得石料马车与施工工人，确保 T04 城墙蓝图能立刻开工
        this.activeBuildSites.unshift({
          id: this._siteSeq++,
          isWallSite: true,
          wallSideIdx: i,
          seg: null,
          isMedieval: true,
          ax: a.x, ay: a.y,
          bx: b.x, by: b.y,
          mx, my,
          matRequired: cost,
          matDelivered: 0,
          matReady: false,
          haulerDispatched: false,
          buildDuration: duration,
          buildElapsed: 0,
          progress: w.sideProgress[i] || 0,
          workersArrived: 0,
          createdAt: this._simClock,
        });
        activeIdxSet.add(i);
        queuedWallSides++;
        added++;
      }
      return added;
    }

    // 中世纪土路→现代沥青路逐段升级工地入队（严格需解锁 e3_asphalt 科技 + 真实沥青/混凝土消耗！）
    enqueueAsphaltUpgradeSites(sim) {
      if (!this.resourceGateEnabled || !this.active || this.isMedievalEra || !sim || !sim.medievalRoadsArchive) return 0;
      if (sim.tech && !sim.tech.hasUnlocked('e3_asphalt')) return 0;
      const maxSitesCap = this.getMaxActiveSites(sim);
      let queuedUp = 0;
      const activeKeys = new Set();
      for (const st of this.activeBuildSites) {
        if (st.isUpgradeSite) { queuedUp++; activeKeys.add(`${st.upgradeRoad.id}_${st.upgradeSegIdx}`); }
      }
      const maxConcurrentUp = 4;
      if (queuedUp >= maxConcurrentUp || this.activeBuildSites.length >= maxSitesCap) return 0;
      let added = 0;
      for (const r of sim.medievalRoadsArchive) {
        if (!r || !r.needsAsphaltUpgrade || !r.asphaltUpgraded || r.pts.length < 2) continue;
        const arr = r.asphaltUpgraded;
        for (let i = 0; i < arr.length && queuedUp < maxConcurrentUp && this.activeBuildSites.length < maxSitesCap; i++) {
          if (arr[i] === 1) continue;
          const key = `${r.id}_${i}`;
          if (activeKeys.has(key)) continue;
          const a = r.pts[i], b = r.pts[i + 1];
          this.activeBuildSites.unshift({
            id: this._siteSeq++,
            isUpgradeSite: true,
            upgradeRoad: r,
            upgradeSegIdx: i,
            seg: null,
            isMedieval: false,
            ax: a.x, ay: a.y,
            bx: b.x, by: b.y,
            mx: (a.x + b.x) * 0.5, my: (a.y + b.y) * 0.5,
            matRequired: 3.5,
            matDelivered: 0,
            matReady: false,
            haulerDispatched: false,
            buildDuration: 2.2,
            buildElapsed: 0,
            progress: 0,
            workersArrived: 0,
            createdAt: this._simClock,
          });
          activeKeys.add(key);
          queuedUp++;
          added++;
        }
        if (queuedUp >= maxConcurrentUp) break;
      }
      return added;
    }

    _localToWorld(lx, ly) {
      return {
        x: this.cx + lx * this.cosA - ly * this.sinA,
        y: this.cy + lx * this.sinA + ly * this.cosA,
      };
    }

    _computeCorners() {
      const hw = this.width * 0.5, hh = this.height * 0.5;
      this.corners = [
        this._localToWorld(-hw, -hh),
        this._localToWorld(hw, -hh),
        this._localToWorld(hw, hh),
        this._localToWorld(-hw, hh),
      ];
    }

    _isWaterOrBlocked(x, y, r = 18) {
      const tm = this.field && this.field.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;
      if (tm && tm.isRoadBlocked && tm.isRoadBlocked(x, y, r)) return true;
      if (bf && bf.isRoadBlocked && bf.isRoadBlocked(x, y, r)) return true;
      return false;
    }

    _ensureLandConnectivityGrid() {
      if (this._landGrid && this._landMask) return;
      const N = 140, half = 7000, cell = 100;
      const passable = new Uint8Array(N * N);
      for (let gy = 0; gy < N; gy++) {
        const wy = -half + (gy + 0.5) * cell;
        for (let gx = 0; gx < N; gx++) {
          const wx = -half + (gx + 0.5) * cell;
          passable[gy * N + gx] = this._isWaterOrBlocked(wx, wy, 28) ? 0 : 1;
        }
      }
      const hub0 = (this.field && this.field.hubs && this.field.hubs[0]) ? this.field.hubs[0] : { x: 0, y: 0 };
      let sx = Math.max(0, Math.min(N - 1, Math.floor((hub0.x + half) / cell)));
      let sy = Math.max(0, Math.min(N - 1, Math.floor((hub0.y + half) / cell)));
      if (!passable[sy * N + sx]) {
        outer: for (let rad = 1; rad <= 6; rad++) {
          for (let dy = -rad; dy <= rad; dy++) {
            for (let dx = -rad; dx <= rad; dx++) {
              const nx = sx + dx, ny = sy + dy;
              if (nx >= 0 && nx < N && ny >= 0 && ny < N && passable[ny * N + nx]) { sx = nx; sy = ny; break outer; }
            }
          }
        }
      }
      const reached = new Uint8Array(N * N);
      const q = new Int32Array(N * N);
      let qh = 0, qt = 0;
      const sIdx = sy * N + sx;
      if (passable[sIdx]) { reached[sIdx] = 1; q[qt++] = sIdx; }
      const dirs = [-1, 1, -N, N];
      while (qh < qt) {
        const cur = q[qh++];
        const cx = cur % N;
        for (let k = 0; k < 4; k++) {
          const nxt = cur + dirs[k];
          if (nxt < 0 || nxt >= N * N) continue;
          if (Math.abs((nxt % N) - cx) > 1) continue;
          if (passable[nxt] && !reached[nxt]) { reached[nxt] = 1; q[qt++] = nxt; }
        }
      }
      this._landGrid = { N, half, cell, passable };
      this._landMask = reached;
    }

    _isOnMainLandmass(wx, wy) {
      this._ensureLandConnectivityGrid();
      const { N, half, cell } = this._landGrid;
      const gx = Math.floor((wx + half) / cell);
      const gy = Math.floor((wy + half) / cell);
      if (gx < 0 || gx >= N || gy < 0 || gy >= N) return false;
      return this._landMask[gy * N + gx] === 1;
    }

    // =========================================================================
    // 核心寻路引擎（v9.56.0）：对齐《寻路v8.0》天险 T_RED + O(1) 连通域秒判拦截
    // =========================================================================

    _getRoadGraph(sim) {
      const tl = sim && (sim.traffic || sim.trafficLab);
      if (tl && tl.nodes && tl.nodes.length > 6 && tl.edges && tl.edges.length > 6) {
        if (!this._tlGraphRef || this._tlGraphRef.nodes !== tl.nodes || this._tlGraphRef.edges !== tl.edges) {
          this._tlGraphRef = { nodes: tl.nodes, edges: tl.edges, compId: tl.compId || null };
        } else {
          this._tlGraphRef.compId = tl.compId || null;
        }
        return this._tlGraphRef;
      }
      const curTick = sim ? (sim.totalMonths || 0) : 0;
      if (this._localRoadGraph && this._localRoadGraphTick === curTick) return this._localRoadGraph;

      const SNAP = 12;
      const nodeMap = new Map();
      const nodes = [];
      const edges = [];
      const getNode = (x, y) => {
        const kx = Math.round(x / SNAP), ky = Math.round(y / SNAP);
        const k = `${kx}_${ky}`;
        let id = nodeMap.get(k);
        if (id === undefined) {
          id = nodes.length;
          nodes.push({ id, x: kx * SNAP, y: ky * SNAP, out: [] });
          nodeMap.set(k, id);
        }
        return id;
      };
      const addBi = (ax, ay, bx, by, tier) => {
        const len = Math.hypot(bx - ax, by - ay);
        if (len < 4) return;
        const u = getNode(ax, ay), v = getNode(bx, by);
        if (u === v) return;
        const e1 = { id: edges.length, u, v, ax, ay, bx, by, len, tier };
        edges.push(e1); nodes[u].out.push(e1.id);
        const e2 = { id: edges.length, u: v, v: u, ax: bx, ay: by, bx: ax, by: ay, len, tier };
        edges.push(e2); nodes[v].out.push(e2.id);
      };
      for (const s of (sim && sim.plannedSegments) || []) {
        if (s && s.state === 'built' && s.a && s.b) addBi(s.a.x, s.a.y, s.b.x, s.b.y, s.tier || 'minor');
      }
      // P1-3：玩家短桩也必须算进连通图，否则工厂连到 blueprint 边缘会被判“未接通”。
      for (const pr of (sim && sim.playerRoads) || []) {
        if (!pr || !pr.pts || pr.pts.length < 2) continue;
        for (let i = 1; i < pr.pts.length; i++) {
          addBi(pr.pts[i - 1].x, pr.pts[i - 1].y, pr.pts[i].x, pr.pts[i].y, pr.tier || 'major');
        }
      }
      for (const list of [(sim && sim.tradeRoads), (sim && sim.medievalRoadsArchive), (sim && sim.ringBoulevardRoads), (sim && sim.upgradedTradeRoads)]) {
        for (const r of list || []) {
          const pts = r && r.pts;
          if (!pts || pts.length < 2) continue;
          for (let i = 1; i < pts.length; i++) addBi(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, r.tier || 'arterial');
        }
      }
      const compId = new Int32Array(nodes.length).fill(-1);
      let cid = 0;
      const q = [];
      for (let i = 0; i < nodes.length; i++) {
        if (compId[i] !== -1) continue;
        compId[i] = cid; q.length = 0; q.push(i);
        for (let qh = 0; qh < q.length; qh++) {
          const u = q[qh];
          for (const eid of nodes[u].out) {
            const v = edges[eid].v;
            if (compId[v] === -1) { compId[v] = cid; q.push(v); }
          }
        }
        cid++;
      }
      this._localRoadGraph = { nodes, edges, compId };
      this._localRoadGraphTick = curTick;
      return this._localRoadGraph;
    }

    _nearestRoadNode(graph, wx, wy, maxDist = Infinity, filterComp = -1) {
      const nodes = graph.nodes;
      if (!nodes || !nodes.length) return null;
      const compId = graph.compId;
      // [Antigravity01 PERF] 为 18,000+ 节点路网直接挂在 nodes 数组上建立一次 240m 空间哈希桶索引，将 O(18000) 降至 O(1) 查表！
      const CELL = 240;
      if (!nodes._nodeBuckets || nodes._nodeBucketsLen !== nodes.length) {
        const buckets = new Map();
        for (let i = 0; i < nodes.length; i++) {
          const nd = nodes[i];
          if (!nd || !nd.out || !nd.out.length) continue;
          const gx = Math.floor(nd.x / CELL), gy = Math.floor(nd.y / CELL);
          const k = ((gx + 4096) << 13) | (gy + 4096);
          let arr = buckets.get(k);
          if (!arr) { arr = []; buckets.set(k, arr); }
          arr.push(i);
        }
        nodes._nodeBuckets = buckets;
        nodes._nodeBucketsLen = nodes.length;
      }
      if (isFinite(maxDist) && maxDist <= 1200) {
        const buckets = nodes._nodeBuckets;
        const rCells = Math.ceil(maxDist / CELL);
        const cgx = Math.floor(wx / CELL), cgy = Math.floor(wy / CELL);
        let bestId = -1, bestD2 = maxDist * maxDist;
        for (let dxC = -rCells; dxC <= rCells; dxC++) {
          const kxHi = (cgx + dxC + 4096) << 13;
          for (let dyC = -rCells; dyC <= rCells; dyC++) {
            const arr = buckets.get(kxHi | (cgy + dyC + 4096));
            if (!arr) continue;
            for (let k = 0; k < arr.length; k++) {
              const i = arr[k];
              if (filterComp >= 0 && compId && compId[i] !== filterComp) continue;
              const nd = nodes[i];
              const dx = nd.x - wx, dy = nd.y - wy;
              const d2 = dx * dx + dy * dy;
              if (d2 < bestD2) { bestD2 = d2; bestId = i; }
            }
          }
        }
        return bestId >= 0 ? { id: bestId, dist: Math.sqrt(bestD2), node: nodes[bestId] } : null;
      }
      let bestId = -1, bestD2 = maxDist * maxDist;
      const stride = nodes.length > 4000 ? 3 : 1;
      for (let i = 0; i < nodes.length; i += stride) {
        const nd = nodes[i];
        if (!nd.out || !nd.out.length) continue;
        if (filterComp >= 0 && compId && compId[i] !== filterComp) continue;
        const dx = nd.x - wx, dy = nd.y - wy;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) { bestD2 = d2; bestId = i; }
      }
      return bestId >= 0 ? { id: bestId, dist: Math.sqrt(bestD2), node: nodes[bestId] } : null;
    }

    _aStarRoadGraph(graph, startId, goalId, maxExpansions = 5000) {
      if (startId === goalId) {
        const n = graph.nodes[startId];
        return [{ x: n.x, y: n.y, onRoad: true }];
      }
      const { nodes, edges } = graph;
      const gx = nodes[goalId].x, gy = nodes[goalId].y;
      const gScore = new Map();
      const parent = new Map();
      const closed = new Set();
      const heap = new MinHeap();
      gScore.set(startId, 0);
      heap.push(startId, Math.hypot(nodes[startId].x - gx, nodes[startId].y - gy) * 0.85);

      let exp = 0;
      while (heap.size > 0 && exp++ < maxExpansions) {
        const u = heap.pop();
        if (u === goalId) {
          const rev = [];
          let cur = goalId;
          while (cur !== undefined) {
            const nd = nodes[cur];
            rev.push({ x: nd.x, y: nd.y, onRoad: true });
            cur = parent.get(cur);
          }
          rev.reverse();
          return rev;
        }
        if (closed.has(u)) continue;
        closed.add(u);
        const gu = gScore.get(u);
        const outs = nodes[u].out;
        for (let k = 0; k < outs.length; k++) {
          const e = edges[outs[k]];
          const v = e.v;
          if (closed.has(v)) continue;
          const tierW = e.tier === 'major' ? 0.85 : (e.tier === 'arterial' ? 0.92 : 1.0);
          const ng = gu + e.len * tierW;
          const prevG = gScore.get(v);
          if (prevG === undefined || ng < prevG) {
            gScore.set(v, ng);
            parent.set(v, u);
            heap.push(v, ng + Math.hypot(nodes[v].x - gx, nodes[v].y - gy) * 0.85);
          }
        }
      }
      return null;
    }

    /**
     * [Antigravity01 性能根治] 40m 宏观 HPA* 网格 + 天险红区 T_RED + O(1) 连通域 regions[]：
     * - 彻底消除旧版“每个模拟月全图光栅化 20,000 条边 + 分配 462KB 队列跑 115,600 格全图 BFS”（50× 下每秒跑 30 次导致后期严重掉帧！）
     * - 复用预分配队列 `_bfsQueue`；仅当首帧、地形版本变化、或已建路段增量达到动态阈值且真正架桥跨过 T_RED 时才重跑 BFS！
     */
    _ensureMacroHPAGrid(sim) {
      const CELL = 40, HALF = 6800, N = Math.floor((HALF * 2) / CELL); // 340×340
      const tVer = (this.field && this.field.terrain && this.field.terrain.terrainVersion) || 0;
      if (!this._macroGrid || this._macroGrid.tVer !== tVer) {
        const base = new Uint8Array(N * N);
        for (let gy = 0; gy < N; gy++) {
          const wy = -HALF + (gy + 0.5) * CELL;
          for (let gx = 0; gx < N; gx++) {
            const wx = -HALF + (gx + 0.5) * CELL;
            base[gy * N + gx] = this._isWaterOrBlocked(wx, wy, 28) ? T_RED : T_GREEN;
          }
        }
        this._macroGrid = {
          N, HALF, CELL, base, tVer,
          terrain: new Uint8Array(N * N),
          urbanMark: new Uint8Array(N * N),
          regions: new Int32Array(N * N).fill(-1),
          bfsQueue: new Int32Array(N * N),
          bfsDone: false,
          lastStampedBuilt: -1,
          lastStampedEdges: -1,
        };
        this._macroRoadStampTick = -1;
      }
      const mg = this._macroGrid;
      const builtNow = (sim && sim.stats) ? (sim.stats.builtSegs || 0) : 0;
      const stampStep = builtNow > 4000 ? 180 : (builtNow > 800 ? 60 : 18);
      const needStamp = !mg.bfsDone || Math.abs(builtNow - mg.lastStampedBuilt) >= stampStep;
      if (needStamp) {
        const graph = this._getRoadGraph(sim);
        const edgeCnt = (graph && graph.edges) ? graph.edges.length : 0;
        if (!mg.bfsDone || edgeCnt !== mg.lastStampedEdges) {
          mg.terrain.set(mg.base);
          mg.urbanMark.fill(0);
          let bridgedAnyRed = false;
          for (let i = 0; i < edgeCnt; i += 2) {
            const e = graph.edges[i];
            const steps = Math.max(1, Math.ceil(e.len / 28));
            for (let s = 0; s <= steps; s++) {
              const t = s / steps;
              const wx = e.ax + (e.bx - e.ax) * t;
              const wy = e.ay + (e.by - e.ay) * t;
              const gx = Math.floor((wx + mg.HALF) / mg.CELL);
              const gy = Math.floor((wy + mg.HALF) / mg.CELL);
              if (gx >= 1 && gx < mg.N - 1 && gy >= 1 && gy < mg.N - 1) {
                const ci = gy * mg.N + gx;
                if (mg.base[ci] === T_RED) bridgedAnyRed = true;
                mg.terrain[ci] = T_ROAD;
                mg.urbanMark[ci - 1] = 1;
                mg.urbanMark[ci + 1] = 1;
                mg.urbanMark[ci - mg.N] = 1;
                mg.urbanMark[ci + mg.N] = 1;
              }
            }
          }
          // 仅在首次初始化或确实存在跨水/跨天险桥面变化时重算 regions[]，普通陆地修路零 BFS 开销！
          if (!mg.bfsDone || bridgedAnyRed) {
            const reg = mg.regions;
            reg.fill(-1);
            const ter = mg.terrain;
            const q = mg.bfsQueue;
            let regId = 0;
            for (let i = 0; i < N * N; i++) {
              if (ter[i] === T_RED || reg[i] >= 0) continue;
              reg[i] = regId;
              let qh = 0, qt = 0;
              q[qt++] = i;
              while (qh < qt) {
                const cur = q[qh++];
                const cx = cur % N, cy = (cur / N) | 0;
                if (cx > 0) { const n = cur - 1; if (ter[n] !== T_RED && reg[n] < 0) { reg[n] = regId; q[qt++] = n; } }
                if (cx + 1 < N) { const n = cur + 1; if (ter[n] !== T_RED && reg[n] < 0) { reg[n] = regId; q[qt++] = n; } }
                if (cy > 0) { const n = cur - N; if (ter[n] !== T_RED && reg[n] < 0) { reg[n] = regId; q[qt++] = n; } }
                if (cy + 1 < N) { const n = cur + N; if (ter[n] !== T_RED && reg[n] < 0) { reg[n] = regId; q[qt++] = n; } }
              }
              regId++;
            }
            mg.bfsDone = true;
          }
          mg.lastStampedEdges = edgeCnt;
        }
        mg.lastStampedBuilt = builtNow;
      }
      return mg;
    }

    /** 局部 4m 格子 HPA* 寻路：严格禁穿天险 T_RED + 禁止对角切水 + 不可达严格 return null！ */
    _aStarFine4m(sx, sy, dx, dy) {
      const CELL = 4;
      const minX = Math.min(sx, dx) - 104, maxX = Math.max(sx, dx) + 104;
      const minY = Math.min(sy, dy) - 104, maxY = Math.max(sy, dy) + 104;
      const W = Math.min(140, Math.max(8, Math.ceil((maxX - minX) / CELL)));
      const H = Math.min(140, Math.max(8, Math.ceil((maxY - minY) / CELL)));
      const toG = (wx, wy) => [
        Math.max(0, Math.min(W - 1, Math.floor((wx - minX) / CELL))),
        Math.max(0, Math.min(H - 1, Math.floor((wy - minY) / CELL))),
      ];
      const [sgx, sgy] = toG(sx, sy);
      const [dgx, dgy] = toG(dx, dy);
      const sIdx = sgy * W + sgx, dIdx = dgy * W + dgx;
      if (sIdx === dIdx) {
        if (this._isWaterOrBlocked((sx + dx) * 0.5, (sy + dy) * 0.5, 4)) return null;
        return [{ x: sx, y: sy, onRoad: false }, { x: dx, y: dy, onRoad: false }];
      }

      const blockedCache = new Int8Array(W * H).fill(-1);
      const isCellRed = (gx, gy) => {
        const id = gy * W + gx;
        let v = blockedCache[id];
        if (v === -1) {
          const wx = minX + (gx + 0.5) * CELL;
          const wy = minY + (gy + 0.5) * CELL;
          v = this._isWaterOrBlocked(wx, wy, 6) ? 1 : 0;
          blockedCache[id] = v;
        }
        return v === 1;
      };

      const gScore = new Float32Array(W * H).fill(1e9);
      const parent = new Int32Array(W * H).fill(-1);
      const closed = new Uint8Array(W * H);
      const heap = new MinHeap();
      gScore[sIdx] = 0;
      heap.push(sIdx, Math.hypot(dgx - sgx, dgy - sgy));

      const dirs = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [1, 1, 1.414]];
      let exp = 0;
      let reached = false;
      while (heap.size > 0 && exp++ < 3600) {
        const cur = heap.pop();
        if (cur === dIdx) { reached = true; break; }
        if (closed[cur]) continue;
        closed[cur] = 1;
        const cx = cur % W, cy = (cur / W) | 0;
        const cg = gScore[cur];

        for (let k = 0; k < 8; k++) {
          const nx = cx + dirs[k][0], ny = cy + dirs[k][1];
          if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
          const nid = ny * W + nx;
          if (closed[nid]) continue;
          if (nid !== dIdx && isCellRed(nx, ny)) continue;
          if (k >= 4 && (isCellRed(nx, cy) || isCellRed(cx, ny))) continue; // 严禁对角切水/切天险！
          const ng = cg + dirs[k][2];
          if (ng < gScore[nid]) {
            gScore[nid] = ng;
            parent[nid] = cur;
            heap.push(nid, ng + Math.hypot(dgx - nx, dgy - ny));
          }
        }
      }
      // BUG-22 铁律：未真正到达终点绝不拉直线飞跃水体，直接 return null！
      if (!reached) return null;

      const pts = [];
      let c = dIdx;
      let guard = 0;
      while (c !== -1 && guard++ < 800) {
        const gx = c % W, gy = (c / W) | 0;
        pts.push({ x: minX + (gx + 0.5) * CELL, y: minY + (gy + 0.5) * CELL, onRoad: false });
        c = parent[c];
      }
      pts.reverse();
      const out = [{ x: sx, y: sy, onRoad: false }];
      for (let i = 1; i < pts.length - 1; i += 2) out.push(pts[i]);
      out.push({ x: dx, y: dy, onRoad: false });
      return out;
    }

    /** 宏观 40m HPA* 寻路：入口 O(1) 连通域秒判 + 严格禁止天险 T_RED + 不可达直接 return null！ */
    _aStarMacroHPA(sim, sx, sy, dx, dy) {
      const mg = this._ensureMacroHPAGrid(sim);
      const { N, HALF, CELL, terrain, urbanMark, regions } = mg;
      const toPassableG = (wx, wy) => {
        const gx0 = Math.max(0, Math.min(N - 1, Math.floor((wx + HALF) / CELL)));
        const gy0 = Math.max(0, Math.min(N - 1, Math.floor((wy + HALF) / CELL)));
        if (terrain[gy0 * N + gx0] !== T_RED) return [gx0, gy0];
        // 若端点恰好贴岸 1 格内，微调至最近非天险格；超过 1 格则视为在海里/天险内直接拒判
        let best = null, bestD = 999;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const nx = gx0 + ox, ny = gy0 + oy;
            if (nx < 0 || nx >= N || ny < 0 || ny >= N) continue;
            if (terrain[ny * N + nx] !== T_RED) {
              const d = Math.hypot(ox, oy);
              if (d < bestD) { bestD = d; best = [nx, ny]; }
            }
          }
        }
        return best;
      };

      const sg = toPassableG(sx, sy);
      const dg = toPassableG(dx, dy);
      if (!sg || !dg) {
        this.pathStats.o1RegionRejects++;
        return null;
      }
      const [sgx, sgy] = sg, [dgx, dgy] = dg;
      const sIdx = sgy * N + sgx, dIdx = dgy * N + dgx;

      // 《寻路v8.0》O(1) 陆地连通域秒判拦截：跨海/隔天险且无桥时 0.001ms 直接秒拦！
      if (regions[sIdx] < 0 || regions[dIdx] < 0 || regions[sIdx] !== regions[dIdx]) {
        this.pathStats.o1RegionRejects++;
        return null;
      }
      if (sIdx === dIdx) return [{ x: sx, y: sy, onRoad: terrain[sIdx] === T_ROAD }, { x: dx, y: dy, onRoad: terrain[dIdx] === T_ROAD }];

      const totalCells = N * N;
      if (!this._hpaG || this._hpaG.length !== totalCells) {
        this._hpaG = new Float32Array(totalCells);
        this._hpaP = new Int32Array(totalCells);
        this._hpaStamp = new Uint32Array(totalCells);
        this._hpaClosedStamp = new Uint32Array(totalCells);
        this._hpaCurStamp = 0;
      }
      this._hpaCurStamp = (this._hpaCurStamp + 1) >>> 0;
      if (this._hpaCurStamp === 0) { this._hpaStamp.fill(0); this._hpaClosedStamp.fill(0); this._hpaCurStamp = 1; }
      const stp = this._hpaCurStamp;
      const gScore = this._hpaG, parent = this._hpaP, seen = this._hpaStamp, closed = this._hpaClosedStamp;
      const heap = new MinHeap();
      seen[sIdx] = stp; gScore[sIdx] = 0; parent[sIdx] = -1;
      heap.push(sIdx, Math.hypot(dgx - sgx, dgy - sgy) * 1.25);

      const dirs = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [1, 1, 1.414]];
      let exp = 0;
      let reached = false;
      while (heap.size > 0 && exp++ < 28000) {
        const cur = heap.pop();
        if (cur === dIdx) { reached = true; break; }
        if (closed[cur] === stp) continue;
        closed[cur] = stp;
        const cx = cur % N, cy = (cur / N) | 0;
        const cg = gScore[cur];

        for (let k = 0; k < 8; k++) {
          const nx = cx + dirs[k][0], ny = cy + dirs[k][1];
          if (nx < 0 || nx >= N || ny < 0 || ny >= N) continue;
          const nid = ny * N + nx;
          if (closed[nid] === stp) continue;
          if (terrain[nid] === T_RED) continue; // 天险红区绝对禁行！
          if (k >= 4 && (terrain[cy * N + nx] === T_RED || terrain[ny * N + cx] === T_RED)) continue; // 禁止对角切岸！
          const stepCost = terrain[nid] === T_ROAD ? 0.24 : (urbanMark[nid] ? 2.2 : 1.0);
          const ng = cg + dirs[k][2] * stepCost;
          if (seen[nid] !== stp || ng < gScore[nid]) {
            seen[nid] = stp;
            gScore[nid] = ng;
            parent[nid] = cur;
            heap.push(nid, ng + Math.hypot(dgx - nx, dgy - ny) * 1.25);
          }
        }
      }
      // BUG-22 铁律：绝不降级成跨海两点直线，搜不到严格 return null！
      if (!reached) return null;

      const pts = [];
      let c = dIdx;
      let guard = 0;
      while (c >= 0 && guard++ < 2000) {
        const gx = c % N, gy = (c / N) | 0;
        pts.push({ x: -HALF + (gx + 0.5) * CELL, y: -HALF + (gy + 0.5) * CELL, onRoad: terrain[c] === T_ROAD });
        c = parent[c];
      }
      pts.reverse();
      if (pts.length < 2) return null;
      pts[0] = { x: sx, y: sy, onRoad: pts[0].onRoad };
      pts[pts.length - 1] = { x: dx, y: dy, onRoad: pts[pts.length - 1].onRoad };
      return pts;
    }

    /** 折线级跨水终极安检：任何非道路段每 14m 采样不得触及海洋/河流/高山天险！ */
    _pathCrossesWater(pts) {
      if (!pts || pts.length < 2) return true;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        if (a.onRoad && b.onRoad) continue; // 已建道路/合法桥面放行
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const steps = Math.max(1, Math.ceil(len / 14));
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          if (this._isWaterOrBlocked(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 4)) return true;
        }
      }
      return false;
    }

    /** 统一混合寻路入口：道路 A* 优先 + 天险 T_RED / O(1) 连通域秒判 + 不可达严格返回 null！ */
    _findHybridPath(sim, sx, sy, dx, dy, bypassBudget = false) {
      const ck = `${Math.round(sx / 80)}_${Math.round(sy / 80)}_${Math.round(dx / 80)}_${Math.round(dy / 80)}`;
      const cached = this._pathCache.get(ck);
      if (cached && (this._simClock - cached.t) < 18) {
        return cached.val;
      }
      if (!bypassBudget) {
        if (this._framePathBudget <= 0) return null; // 每帧严格限流 <= 2 次新寻路，杜绝 T10/T11 2220ms 卡顿！
        this._framePathBudget--;
      }
      const saveCache = (val) => {
        if (this._pathCache.size > 160) this._pathCache.clear();
        this._pathCache.set(ck, { t: this._simClock, val });
        return val;
      };
      // 《寻路v8.0》入口 O(1) 天险 T_RED 秒判：起终点本身在深水/海洋/天险内且无路面时 0.001ms 直接拒发！
      if (this._isWaterOrBlocked(dx, dy, 10)) {
        const mg0 = this._ensureMacroHPAGrid(sim);
        const gx = Math.max(0, Math.min(mg0.N - 1, Math.floor((dx + mg0.HALF) / mg0.CELL)));
        const gy = Math.max(0, Math.min(mg0.N - 1, Math.floor((dy + mg0.HALF) / mg0.CELL)));
        if (mg0.terrain[gy * mg0.N + gx] === T_RED) {
          this.pathStats.o1RegionRejects++;
          this.pathStats.rejectedUnreachable++;
          return null;
        }
      }
      const graph = this._getRoadGraph(sim);
      const totalD = Math.hypot(dx - sx, dy - sy);

      if (totalD < 28) {
        const pts = this._aStarFine4m(sx, sy, dx, dy);
        if (!pts || this._pathCrossesWater(pts)) { this.pathStats.rejectedUnreachable++; return null; }
        this.pathStats.hpaPaths++;
        return buildPolylineMeta(pts);
      }

      // v9.68.0 优先复用道路寻路：中小城(<=2500段)走 UnifiedRoadGraph（限流每 >=25 段重建一次）；
      // 超大城(T06~T11, >2500段)直接走增量影子路网 _aStarRoadGraph (<0.5ms)，彻底根除 T11 单帧 730ms 全图重建卡死！
      const builtCnt = (sim && sim.stats) ? (sim.stats.builtSegs || 0) : 0;
      const useUnifiedGraph = Boolean(sim && typeof sim.findPath === 'function' && (builtCnt <= 2500 || graph.nodes.length <= 6));
      if (useUnifiedGraph) {
        if (Math.abs((this._roadGraphBuiltSnap || 0) - builtCnt) >= 25 || !sim.roadGraph || !sim.roadGraph.nodes || sim.roadGraph.nodes.length === 0) {
          sim._graphDirty = true;
          this._roadGraphBuiltSnap = builtCnt;
        }
        const ur = sim.findPath({ x: sx, y: sy }, { x: dx, y: dy });
        if (ur && ur.found && ur.startNode && ur.endNode && ur.segments && ur.segments.length) {
          const dStart = Math.hypot(sx - ur.startNode.x, sy - ur.startNode.y);
          const dEnd = Math.hypot(dx - ur.endNode.x, dy - ur.endNode.y);
          if (dStart <= 1800 && dEnd <= 1800) {
            const full = [];
            let startOk = true;
            if (dStart > 10) {
              const legS = dStart <= 340
                ? this._aStarFine4m(sx, sy, ur.startNode.x, ur.startNode.y)
                : this._aStarMacroHPA(sim, sx, sy, ur.startNode.x, ur.startNode.y);
              if (legS) full.push(...legS);
              else startOk = false;
            }
            if (startOk) {
              full.push({ x: ur.segments[0].a.x, y: ur.segments[0].a.y, onRoad: true });
              for (let k = 0; k < ur.segments.length; k++) {
                full.push({ x: ur.segments[k].b.x, y: ur.segments[k].b.y, onRoad: true });
              }
              let endOk = true;
              if (dEnd > 10) {
                const legD = dEnd <= 340
                  ? this._aStarFine4m(ur.endNode.x, ur.endNode.y, dx, dy)
                  : this._aStarMacroHPA(sim, ur.endNode.x, ur.endNode.y, dx, dy);
                if (legD) full.push(...legD);
                else endOk = false;
              }
              if (endOk && !this._pathCrossesWater(full)) {
                this.pathStats.roadPaths++;
                return saveCache(buildPolylineMeta(full));
              }
            }
          }
        }
      }

      const nearS = graph.nodes.length ? this._nearestRoadNode(graph, sx, sy, 320) : null;
      const nearD = graph.nodes.length ? this._nearestRoadNode(graph, dx, dy, 320) : null;

      // 情况 1：双端均邻近同一连通道路网 → 全程道路图 A* + 4m 避天险接驳！
      if (nearS && nearD && (!graph.compId || graph.compId[nearS.id] === graph.compId[nearD.id])) {
        const roadPts = this._aStarRoadGraph(graph, nearS.id, nearD.id);
        if (roadPts && roadPts.length >= 1) {
          const full = [];
          if (nearS.dist > 10) {
            const legS = this._aStarFine4m(sx, sy, nearS.node.x, nearS.node.y);
            if (!legS) { this.pathStats.rejectedUnreachable++; return null; }
            full.push(...legS);
          }
          full.push(...roadPts);
          if (nearD.dist > 10) {
            const legD = this._aStarFine4m(nearD.node.x, nearD.node.y, dx, dy);
            if (!legD) { this.pathStats.rejectedUnreachable++; return null; }
            full.push(...legD);
          }
          if (this._pathCrossesWater(full)) { this.pathStats.rejectedUnreachable++; return null; }
          this.pathStats.roadPaths++;
          return saveCache(buildPolylineMeta(full));
        }
      }

      // 情况 2：至少一端在城外荒野 → 先由 O(1) 连通域校验的宏观 HPA* 抵近路网入口，再沿城内道路 A*！
      if (nearD && nearD.dist < 160 && totalD > 260) {
        const entryRoad = this._nearestRoadNode(graph, sx, sy, 6000, graph.compId ? graph.compId[nearD.id] : -1);
        if (entryRoad && Math.hypot(entryRoad.node.x - nearD.node.x, entryRoad.node.y - nearD.node.y) > 40) {
          const wildLeg = Math.hypot(entryRoad.node.x - sx, entryRoad.node.y - sy) <= 340
            ? this._aStarFine4m(sx, sy, entryRoad.node.x, entryRoad.node.y)
            : this._aStarMacroHPA(sim, sx, sy, entryRoad.node.x, entryRoad.node.y);
          if (wildLeg) {
            const roadLeg = this._aStarRoadGraph(graph, entryRoad.id, nearD.id);
            if (roadLeg && roadLeg.length >= 2) {
              const full = [...wildLeg, ...roadLeg];
              if (nearD.dist > 10) {
                const legD = this._aStarFine4m(nearD.node.x, nearD.node.y, dx, dy);
                if (!legD) { this.pathStats.rejectedUnreachable++; return null; }
                full.push(...legD);
              }
              if (!this._pathCrossesWater(full)) {
                this.pathStats.roadPaths++;
                this.pathStats.hpaPaths++;
                return saveCache(buildPolylineMeta(full));
              }
            }
          }
        }
      }

      const pts = totalD <= 340
        ? this._aStarFine4m(sx, sy, dx, dy)
        : this._aStarMacroHPA(sim, sx, sy, dx, dy);
      if (!pts || this._pathCrossesWater(pts)) {
        this.pathStats.rejectedUnreachable++;
        return saveCache(null);
      }
      this.pathStats.hpaPaths++;
      return saveCache(buildPolylineMeta(pts));
    }

    /**
     * [Antigravity01 核心设计] 施工车辆专用寻路（非货运车辆，不受断裂道路蓝图限制！）：
     * - 优先沿已建道路行驶（速度 1.0×）；
     * - 若前方遇到尚未建好的蓝图断裂带，可直接借道非水域/非高山土路通行（速度强制 0.5×），彻底消灭蓝图断裂导致工地死锁！
     * - 仍严格遵守 T_RED 水域/高山红线与 O(1) 连通域校验（0 跨海穿帮）。
     */
    _findConstructionPath(sim, sx, sy, dx, dy, bypassBudget = false) {
      // [Antigravity01 PERF 根治] 严格尊重单帧寻路预算！预算用尽直接返回 null 等待下一帧，严禁绕过预算触发无界 28,000 节点 A*！
      if (!bypassBudget && this._framePathBudget <= 0) return null;
      const p = this._findHybridPath(sim, sx, sy, dx, dy, bypassBudget);
      if (p) return p;
      if (!bypassBudget && this._framePathBudget <= 0) return null;
      // 道路图不可达（遇到蓝图断裂带）时，只要同一陆块直接走 40m HPA* 土路+道路混合路径（走土路自然降为 0.5×）
      if (!bypassBudget) this._framePathBudget--;
      const mg = this._ensureMacroHPAGrid(sim);
      if (!mg) return null;
      const totalD = Math.hypot(dx - sx, dy - sy);
      const pts = totalD <= 320
        ? this._aStarFine4m(sx, sy, dx, dy)
        : this._aStarMacroHPA(sim, sx, sy, dx, dy);
      if (!pts || this._pathCrossesWater(pts)) return null;
      this.pathStats.hpaPaths++;
      return buildPolylineMeta(pts);
    }

    _findFactorySite(sim, nearCity = false) {
      this._ensureLandConnectivityGrid();
      const f = this.field;
      const hub0 = (f && f.hubs && f.hubs[0]) ? f.hubs[0] : { x: 0, y: 0 };
      const seed = (f && f.seed) || 2026;
      let best = null, bestScore = -1e9;

      const radii = nearCity ? [760, 920, 1080] : [4350, 4800, 5250, 5650];
      const hwCheck = nearCity ? 160 : 590;
      const hhCheck = nearCity ? 110 : 370;
      const targetR = nearCity ? 900 : 4850;

      for (let ri = 0; ri < radii.length; ri++) {
        const rad = radii[ri];
        for (let ai = 0; ai < 36; ai++) {
          const ang = ((ai / 36) * Math.PI * 2) + ((seed % 17) * 0.13);
          const wx = hub0.x + Math.cos(ang) * rad;
          const wy = hub0.y + Math.sin(ang) * rad;
          if (Math.abs(wx) > 6300 || Math.abs(wy) > 6300) continue;
          if (!this._isOnMainLandmass(wx, wy) || this._isWaterOrBlocked(wx, wy, nearCity ? 50 : 120)) continue;

          let tAng = ang + Math.PI * 0.5;
          if (f && f.sample) {
            const tv = f.sample(wx, wy);
            const maj = tv && tv.getMajor ? tv.getMajor() : null;
            if (maj && (Math.abs(maj.x) > 1e-4 || Math.abs(maj.y) > 1e-4)) tAng = Math.atan2(maj.y, maj.x);
          }
          const cA = Math.cos(tAng), sA = Math.sin(tAng);
          let blocked = false;
          const checkPts = [[-hwCheck, -hhCheck], [hwCheck, -hhCheck], [hwCheck, hhCheck], [-hwCheck, hhCheck]];
          for (let k = 0; k < checkPts.length; k++) {
            const px = wx + checkPts[k][0] * cA - checkPts[k][1] * sA;
            const py = wy + checkPts[k][0] * sA + checkPts[k][1] * cA;
            if (!this._isOnMainLandmass(px, py) || this._isWaterOrBlocked(px, py, nearCity ? 28 : 60)) { blocked = true; break; }
          }
          if (blocked) continue;

          let minHubD = 9999;
          for (let hi = 1; hi < (f.hubs || []).length; hi++) {
            const d = Math.hypot(wx - f.hubs[hi].x, wy - f.hubs[hi].y);
            if (d < minHubD) minHubD = d;
          }
          if (nearCity && minHubD < 280) continue; // v9.62.0 近郊工业区绝不压在任何资源小镇头顶上！
          if (!nearCity) {
            for (const sc of (sim.subcenters || [])) {
              const d = Math.hypot(wx - sc.x, wy - sc.y);
              if (d < minHubD) minHubD = d;
            }
          }
          const score = -Math.abs(rad - targetR) * 0.0015 + Math.min(1800, minHubD) * (nearCity ? 0.0008 : 0.002);
          if (score > bestScore) { bestScore = score; best = { x: wx, y: wy, angle: tAng, dist: rad }; }
        }
      }
      if (!best) best = { x: hub0.x + targetR * 0.9, y: hub0.y + targetR * 0.4, angle: 0.25, dist: targetR };

      this.cx = Math.round(best.x);
      this.cy = Math.round(best.y);
      this.angle = best.angle;
      this.cosA = Math.cos(best.angle);
      this.sinA = Math.sin(best.angle);
      this.distToMainM = Math.round(best.dist);
    }

    _purgeIntrudingCityRoads(sim, onlyActive = false) {
      if (!sim || !this.active) return;
      // [OPEN-08 / RL1] plannedSegments 中只标 state='cancelled' 保留审计轨迹（绝不数组删除造成 vanishedPlanned 假阳性！），
      // 仅从 activePlannedSegments 调度工作队列中移出！
      if (!onlyActive && sim.plannedSegments) {
        const segs = sim.plannedSegments;
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i];
          if (!s || !s.a || !s.b || s.state === 'cancelled') continue;
          if (this.isPlayerAuthority(s.authority) || (s.road && s.road.isFactoryPinStub)) continue;
          if (s.state !== 'built' && this.intersectsSegment(s.a.x, s.a.y, s.b.x, s.b.y, 8)) {
            s.state = 'cancelled';
          }
        }
      }
      if (sim.activePlannedSegments) {
        const arr = sim.activePlannedSegments;
        for (let i = arr.length - 1; i >= 0; i--) {
          const s = arr[i];
          if (!s || !s.a || !s.b) continue;
          if (this.isPlayerAuthority(s.authority) || (s.road && s.road.isFactoryPinStub)) continue;
          if (s.state === 'cancelled' || (s.state !== 'built' && this.intersectsSegment(s.a.x, s.a.y, s.b.x, s.b.y, 8))) {
            if (s.state !== 'built') s.state = 'cancelled';
            arr[i] = arr[arr.length - 1];
            arr.pop();
          }
        }
      }
    }

    /**
     * [Antigravity01] 玩家专属橘色工业区内部保持空地状态（暂不设计自动厂房！），
     * 市民手工生产线/工坊/粮仓/仓库建于城市与资源镇功能区内。
     */
    _syncPlayerAgentInternalPlan() {
      if (!this.active) return;
      this.playerAgent.internalBuildings = [];
      this.playerAgent.builtCount = 0;
    }

    _stepPlayerAgentBuild() {
      this.playerAgent.builtCount = 0;
    }

    /** v9.57.0 资源小镇核心十字路（十字道路）+ 联络蓝图土路注入真实建造系统（绝不静态预铺！） */
    _ensureResourceTownCrossroads(sim) {
      if (!this.active || !sim || !sim.plannedSegments || !this.field || !this.field.hubs) return;
      const hubs = this.field.hubs;
      const maxTowns = Math.max(1, hubs.length - 1); // v9.62.0 覆盖全部陆路可达资源小镇（林业/矿业/集市/磨坊一个不漏！）
      const smoothChaikinToSegs = (rawPts, tier, metaFlags) => {
        if (!rawPts || rawPts.length < 2) return [];
        let ctrl = [rawPts[0]];
        for (let k = 1; k < rawPts.length; k++) {
          const prev = ctrl[ctrl.length - 1];
          if (Math.hypot(rawPts[k].x - prev.x, rawPts[k].y - prev.y) >= 85 || k === rawPts.length - 1) {
            ctrl.push({ x: rawPts[k].x, y: rawPts[k].y });
          }
        }
        for (let pass = 0; pass < 2 && ctrl.length >= 3; pass++) {
          const sm = [ctrl[0]];
          for (let k = 0; k < ctrl.length - 1; k++) {
            const a = ctrl[k], b = ctrl[k + 1];
            const q = { x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 };
            const r = { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 };
            if (!this._isWaterOrBlocked(q.x, q.y, 8)) sm.push(q);
            if (!this._isWaterOrBlocked(r.x, r.y, 8)) sm.push(r);
          }
          sm.push(ctrl[ctrl.length - 1]);
          ctrl = sm;
        }
        const sampled = [ctrl[0]];
        for (let k = 1; k < ctrl.length; k++) {
          const prev = sampled[sampled.length - 1];
          if (Math.hypot(ctrl[k].x - prev.x, ctrl[k].y - prev.y) >= 38 || k === ctrl.length - 1) {
            sampled.push(ctrl[k]);
          }
        }
        return injectPlannedPolyline(sampled, tier, metaFlags);
      };
      const injectPlannedPolyline = (pts, tier, metaFlags) => {
        const created = [];
        if (!pts || pts.length < 2) return created;
        // v9.62.1 修复近景(z>0.42)修完消失：共享顶点对象并正式写入 sim.timedRoads，保证缩放任意倍率都永久可见！
        const roadPts = pts.map((pt) => ({ x: pt.x, y: pt.y, state: 'planned', birthT: 1 })); // birthT=1 表示尚未建成，渲染为蓝色蓝图，修完由 markSegmentBuilt 置 0 转实线！
        const roadObj = { id: `town_${metaFlags.townHubIdx}_${metaFlags.kind}_${Math.floor(this._simClock * 100)}`, tier, pts: roadPts, isTownRoad: true };
        let addedAny = false;
        for (let i = 1; i < roadPts.length; i++) {
          const a = roadPts[i - 1];
          const b = roadPts[i];
          if (this.intersectsSegment(a.x, a.y, b.x, b.y, 12)) continue;
          if (this._isWaterOrBlocked((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 6)) continue;
          const seg = {
            a, b, tier, road: roadObj,
            state: 'planned',
            plannedMonth: sim.totalMonths || 0,
            isTownCoreCross: Boolean(metaFlags.isTownCoreCross),
            isTownAccessRoad: Boolean(metaFlags.isTownAccessRoad),
            townHubIdx: metaFlags.townHubIdx,
            authority: 'CITY_AI',
            _ringLocked: false,
            _batchReleased: Boolean((tier !== 'minor') && (metaFlags.isTownCoreCross || (sim && sim.field && sim.field.hubs && sim.field.hubs[0] && Math.hypot(pts[i].x - sim.field.hubs[0].x, pts[i].y - sim.field.hubs[0].y) <= 2200))),
            _releasedMonth: sim.totalMonths || 0,
          };
          sim.plannedSegments.push(seg);
          if (sim.activePlannedSegments) sim.activePlannedSegments.push(seg);
          created.push(seg);
          addedAny = true;
        }
        if (addedAny && sim.timedRoads) {
          sim.timedRoads.push(roadObj);
        }
        return created;
      };

      let plannedCount = 0;
      for (let hi = 1; hi < hubs.length && plannedCount < maxTowns; hi++) {
        const h = hubs[hi];
        if (!h || !this._isOnMainLandmass(h.x, h.y) || this._isWaterOrBlocked(h.x, h.y, 18)) continue;
        if (this.isMedievalEra && h.era === 'modern_far') continue;
        plannedCount++;
        let st = this.townStates.get(hi);
        if (!st) {
          // 1) [OPEN-34 / RL39] 每个资源小镇核心「张量场弯曲十字干道」（沿局部张量场主/次特征向量弯曲积分 ±86m，
          // 严格对齐 86m 二级街道间距并顺应地形/海湾曲率，彻底告别僵硬直角十字！）
          const traceTensorArm = (ox, oy, useMajor, sign, steps = 4, stepLen = 21.5) => {
            const pts = [];
            let cx = ox, cy = oy;
            const t0 = (this.field && this.field.sample) ? this.field.sample(cx, cy) : null;
            let v0 = t0 ? (useMajor ? t0.getMajor() : t0.getMinor()) : (useMajor ? { x: 1, y: 0 } : { x: 0, y: 1 });
            let dx = v0.x * sign, dy = v0.y * sign;
            for (let si = 0; si < steps; si++) {
              const nx = cx + dx * stepLen, ny = cy + dy * stepLen;
              if (this._isWaterOrBlocked(nx, ny, 8)) break;
              pts.push({ x: nx, y: ny });
              cx = nx; cy = ny;
              if (this.field && this.field.sample) {
                const tn = this.field.sample(cx, cy);
                const vn = useMajor ? tn.getMajor() : tn.getMinor();
                const dot = vn.x * dx + vn.y * dy;
                dx = dot >= 0 ? vn.x : -vn.x;
                dy = dot >= 0 ? vn.y : -vn.y;
              }
            }
            return pts;
          };
          const arm1Neg = traceTensorArm(h.x, h.y, true, -1, 4, 21.5).reverse();
          const arm1Pos = traceTensorArm(h.x, h.y, true, 1, 4, 21.5);
          const arm2Neg = traceTensorArm(h.x, h.y, false, -1, 4, 21.5).reverse();
          const arm2Pos = traceTensorArm(h.x, h.y, false, 1, 4, 21.5);
          const majorCrossPts = arm1Neg.concat([{ x: h.x, y: h.y }], arm1Pos);
          const minorCrossPts = arm2Neg.concat([{ x: h.x, y: h.y }], arm2Pos);
          const c1 = injectPlannedPolyline(majorCrossPts, 'arterial', { townHubIdx: hi, kind: 'cross_major', isTownCoreCross: true });
          const c2 = injectPlannedPolyline(minorCrossPts, 'arterial', { townHubIdx: hi, kind: 'cross_minor', isTownCoreCross: true });
          const crossSegs = c1.concat(c2);

          // 2) 为该小镇规划两条真实待建平滑中世纪土路：一条直连「玩家工业区引脚」，一条连向「主城核」！
          const pin = this._nearestPin(h.x, h.y);
          const pxOut = pin.x + (pin.nx || 0) * 18, pyOut = pin.y + (pin.ny || 0) * 18;
          const facPath = this._findHybridPath(sim, pxOut, pyOut, h.x, h.y, true);
          let accessSegs = [];
          if (facPath && facPath.pts && facPath.pts.length >= 2) {
            accessSegs = accessSegs.concat(smoothChaikinToSegs(facPath.pts, 'arterial', { townHubIdx: hi, kind: 'to_factory', isTownAccessRoad: true }));
          }
          const hub0 = hubs[0] || { x: 0, y: 0 };
          const cityPath = this._findHybridPath(sim, hub0.x, hub0.y, h.x, h.y, true);
          if (cityPath && cityPath.pts && cityPath.pts.length >= 2) {
            accessSegs = accessSegs.concat(smoothChaikinToSegs(cityPath.pts, 'arterial', { townHubIdx: hi, kind: 'to_city', isTownAccessRoad: true }));
          }

          st = { hubIdx: hi, x: h.x, y: h.y, crossSegs, accessSegs, crossBuilt: 0, miningUnlocked: false };
          this.townStates.set(hi, st);
        }

        // 实时刷新小镇核心十字路完工计数：全部建完后才正式解锁该小镇资源开采！
        let builtCnt = 0;
        for (const s of st.crossSegs) {
          if (s && s.state === 'built') builtCnt++;
        }
        st.crossBuilt = builtCnt;
        st.miningUnlocked = st.crossSegs.length > 0 && builtCnt >= st.crossSegs.length;
        // 优先将首个未解锁资源小镇的 4 段核心十字路直接入队施工，确保在初始有限库存耗尽前打通一级原料采运！
        if (!st.miningUnlocked && !sim._fastOneShot && hi <= 2) {
          for (const cs of st.crossSegs) {
            const _cRelM = (cs && cs._releasedMonth !== undefined) ? cs._releasedMonth : ((cs && cs.plannedMonth) || 0);
            if (cs && cs.state === 'planned' && cs._batchReleased && !cs._buildSiteQueued && ((sim.totalMonths || 0) - _cRelM) >= 1) {
              this.enqueueRoadBuildSite(cs, this.isMedievalEra, sim);
            }
          }
        }
      }
    }

    _rebuildEdgePins() {
      const hub0 = (this.field && this.field.hubs && this.field.hubs[0]) ? this.field.hubs[0] : { x: 0, y: 0 };
      const dxH = hub0.x - this.cx, dyH = hub0.y - this.cy;
      const lxH = dxH * this.cosA + dyH * this.sinA;
      const lyH = -dxH * this.sinA + dyH * this.cosA;
      const hw = this.width * 0.5, hh = this.height * 0.5;
      const sideY = lyH >= 0 ? 1 : -1;
      const sideX = lxH >= 0 ? 1 : -1;

      const makePin = (id, label, kind, lx, ly, nlx, nly) => {
        const w = this._localToWorld(lx, ly);
        return { id, label, kind, x: w.x, y: w.y, nx: nlx * this.cosA - nly * this.sinA, ny: nlx * this.sinA + nly * this.cosA };
      };

      const pPrefix = this.isMedievalEra ? '土路引脚' : '工业引脚';
      const pins = [];
      pins.push(makePin('road_1', `${pPrefix}#1`, 'road', -hw * 0.38, sideY * hh, 0, sideY));
      if (this.phase >= 2) pins.push(makePin('road_2', `${pPrefix}#2`, 'road', hw * 0.38, sideY * hh, 0, sideY));
      if (this.phase >= 4) pins.push(makePin('road_3', `${pPrefix}#3`, 'road', sideX * hw, -sideY * hh * 0.25, sideX, 0));
      if (this.phase >= 5) pins.push(makePin('road_4', `${pPrefix}#4`, 'road', 0, -sideY * hh, 0, -sideY));
      this.roadPins = pins;
      this.highwayPin = (this.phase >= 5) ? makePin('hw_1', '高速引脚', 'highway', sideX * hw, sideY * hh * 0.35, sideX, 0) : null;
    }

    _findNearestExternalRoadSnap(sim, pin, maxDist = 320) {
      if (!sim || !sim.timedRoads) return null;
      let best = null, bestScore = Infinity;
      for (let i = 0; i < sim.timedRoads.length; i++) {
        const r = sim.timedRoads[i];
        if (!r || !r.pts || r.pts.length < 2 || r.isFactoryPinStub) continue;
        const step = r.pts.length > 16 ? 2 : 1;
        for (let k = 0; k < r.pts.length; k += step) {
          const pt = r.pts[k];
          if (!pt || pt.birthT > 0.5) continue;
          const dx = pt.x - pin.x, dy = pt.y - pin.y;
          const d = Math.hypot(dx, dy);
          if (d < 12 || d > maxDist) continue;
          // 优先连接引脚外法线半空间内的已有道路，避免回头弯绕穿工业区
          const dot = (dx * pin.nx + dy * pin.ny) / d;
          if (dot < -0.15) continue;
          if (this.containsPoint(pt.x, pt.y, 4)) continue;
          if (this._isWaterOrBlocked(pt.x, pt.y, 8)) continue;
          const mx = (pin.x + pt.x) * 0.5, my = (pin.y + pt.y) * 0.5;
          if (this._isWaterOrBlocked(mx, my, 8)) continue;
          const score = d * (1.25 - 0.35 * Math.max(0, dot));
          if (score < bestScore) { bestScore = score; best = { x: pt.x, y: pt.y, dist: d }; }
        }
      }
      return best;
    }

    _registerPinsToNativeCityRoads(sim) {
      const S = window.BlueprintSectorScheduler;
      if (!S || !S.buildLineRoad || !sim.addPlayerRoads) return;
      const tier = this.isMedievalEra ? 'minor' : 'major';
      const newStubs = [];
      for (const pin of this.roadPins) {
        const key = `${pin.id}_loc${this._relocatedToSuburb ? 'far' : 'near'}_p${this.phase}`;
        if (this._submittedPinIds.has(key)) continue;
        this._submittedPinIds.add(key);
        // [OPEN-33 / RL38] 引脚直连最近外部路网节点，杜绝悬空 64m 怪异断头桩！
        const x1 = pin.x + pin.nx * 1.5, y1 = pin.y + pin.ny * 1.5;
        const snap = this._findNearestExternalRoadSnap(sim, pin, 320);
        let x2, y2;
        if (snap) {
          x2 = snap.x; y2 = snap.y;
          pin.connected = true;
          pin.connectedTo = { x: Math.round(snap.x), y: Math.round(snap.y), dist: Math.round(snap.dist) };
        } else {
          // 远郊新落位周边尚无路网时，仅留紧贴边界的 28m 规整出入口引道
          x2 = pin.x + pin.nx * 29; y2 = pin.y + pin.ny * 29;
          pin.connected = false;
          pin.connectedTo = { x: Math.round(x2), y: Math.round(y2), dist: 28 };
        }
        if (this._isWaterOrBlocked(x2, y2, 12)) continue;
        const stubRoads = S.buildLineRoad(x1, y1, x2, y2, tier);
        for (const r of stubRoads) {
          r.isFactoryPinStub = true;
          r.authority = 'PLAYER_AI';
          newStubs.push(r);
        }
        if (sim.gen && sim.gen.activateHubHorizon) {
          sim.gen.activateHubHorizon({ x: x2 + pin.nx * 20, y: y2 + pin.ny * 20, role: 'suburb' });
        }
      }
      if (newStubs.length) sim.addPlayerRoads(newStubs);
      if (!this.isMedievalEra && !this._corridorInjected && sim.activeCorridors && this.roadPins.length) {
        const p0 = this.roadPins[0];
        sim.activeCorridors.push({ x: p0.x + p0.nx * 90, y: p0.y + p0.ny * 90, weight: 0.92, hubIdx: -1, activatedHub: false, isFactoryPinCorridor: true });
        this._corridorInjected = true;
      }
    }

    _registerStationToNativeRailNet(sim) {
      if (this.phase < 4 || this._railSubmitted || this.isMedievalEra) return;
      const rn = sim.railNet;
      if (!rn || !rn._ensureStation || !rn._ensureLine || !rn.stations || !rn.stations.length) return;
      const stFac = rn._ensureStation('player_factory_station', {
        kind: 'assembly_hub', label: '🏭 工厂货运火车站',
        x: this.cx, y: this.cy, angle: this.angle, tracks: 3, lengthM: 220, widthM: 56, accent: '#f97316',
      }, sim);
      if (!stFac) return;
      this.nativeRailStationKey = 'player_factory_station';
      const landStations = rn.stations.filter((s) =>
        s && s.key !== 'player_factory_station' && this._isOnMainLandmass(s.x, s.y) && Math.hypot(s.x - this.cx, s.y - this.cy) > 650
      );
      landStations.sort((a, b) => Math.hypot(a.x - this.cx, a.y - this.cy) - Math.hypot(b.x - this.cx, b.y - this.cy));
      if (landStations.length >= 1) rn._ensureLine(stFac, landStations[0], 'goods_dist', '玩家自动工厂 → 城市货运干线', sim);
      if (landStations.length >= 2) {
        const second = landStations.find((s, i) => i > 0 && Math.hypot(s.x - landStations[0].x, s.y - landStations[0].y) > 1000) || landStations[1];
        rn._ensureLine(stFac, second, 'raw_gather', '玩家自动工厂 → 资源小镇货轨', sim);
      }
      this._railSubmitted = true;
    }

    _registerPinToNativeHighwayNet(sim) {
      if (this.phase < 5 || this._highwaySubmitted || this.isMedievalEra || !this.highwayPin) return;
      if (!sim.timedHighways || !sim.timedHighways.length) return;
      const hn = this.field && this.field.highwayNet;
      if (!hn || !hn._buildCostGrid || !hn._routeCorridorAStar || !hn.enqueueBlueprint) return;
      const pin = this.highwayPin;
      const pOut = { x: pin.x + pin.nx * 140, y: pin.y + pin.ny * 140 };
      let bestPt = null, bestD = Infinity;
      for (const hw of sim.timedHighways) {
        if (!hw || !hw.pts) continue;
        for (let k = 0; k < hw.pts.length; k++) {
          const pt = hw.pts[k];
          if (this.containsPoint(pt.x, pt.y, 90)) continue;
          const d = Math.hypot(pt.x - pOut.x, pt.y - pOut.y);
          if (d < bestD) { bestD = d; bestPt = { x: pt.x, y: pt.y }; }
        }
      }
      if (!bestPt) return;
      try {
        const params = { waterPenalty: 4.5, urbanDemolishPenalty: 3.2, edgeHugBonus: 0.72 };
        const grid = hn._buildCostGrid(sim, params);
        const raw = hn._routeCorridorAStar({ x: pOut.x, y: pOut.y, id: 'fac_hw_pin' }, { x: bestPt.x, y: bestPt.y, id: 'hw_merge' }, grid, params);
        if (raw && raw.length >= 3) {
          const shaped = hn._shapeBlueprintWithTangents ? hn._shapeBlueprintWithTangents(raw, params) : raw;
          const finalPts = [{ x: pin.x, y: pin.y }].concat(shaped && shaped.length >= 2 ? shaped : raw);
          hn.enqueueBlueprint('player_factory_hw_spur', finalPts, 'emergent', { label: '工厂高速联络线', isFactoryHighway: true });
          this.nativeHighwayBlueprintId = 'player_factory_hw_spur';
          this._highwaySubmitted = true;
        }
      } catch (err) { /* retry later */ }
    }

    _nearestPin(wx, wy) {
      if (!this.roadPins || !this.roadPins.length) return { x: this.cx, y: this.cy, nx: 1, ny: 0 };
      let best = this.roadPins[0], bestD = Infinity;
      for (const p of this.roadPins) {
        const d = Math.hypot(p.x - wx, p.y - wy);
        if (d < bestD) { bestD = d; best = p; }
      }
      return best;
    }

    /** BUG-19 多点超市/商业区二级产物配货路线规划：消耗真实 cityStock.goods（绝不凭空生成商品） */
    _dispatchMultiStopGoodsTruck(sim) {
      this.goodsFailReason = '';
      const econ = sim && sim.economy;
      const mode = this.getTransportMode(sim);
      const maxGoodsTrucks = mode === 'truck' ? Math.min(10, Math.max(6, Math.floor(((econ && econ.craftedFleet && econ.craftedFleet.truck) || 0) * 0.22))) : (mode === 'horse_cart' ? 3 : 2);
      if (this.goodsDistHaulers.length >= maxGoodsTrucks) { this.goodsFailReason = '车辆已满'; return; }
      const curGoods = econ ? (econ.cityStock.goods || 0) : this.goodsStock;
      if (curGoods < 6) { this.goodsFailReason = '日用商品库存不足'; return; }
      const zm = sim && sim.zoningMap;
      const polys = (zm && zm.polygons) ? zm.polygons : [];

      const shops = [];
      for (const p of polys) {
        const zid = String((p && (p.zoneId || p.type)) || '').toLowerCase();
        if (zid.includes('com') || zid.includes('cbd') || zid.includes('market') || zid.includes('mix')) {
          if (Number.isFinite(p.cx) && Number.isFinite(p.cy)) shops.push(p);
        }
      }
      if (!shops.length) {
        this.goodsFailReason = polys.length ? '无商业区(混合区兜底)' : '无功能区(混合区兜底)';
        const fallback = (sim && sim.subcenters ? sim.subcenters : []).filter((sc) => sc && sc.level >= 1).slice(0, 3);
        for (const sc of fallback) shops.push({ cx: sc.x, cy: sc.y, label: '混合区' });
        if (!shops.length) {
          const h0 = (this.field && this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
          shops.push({ cx: h0.x, cy: h0.y, label: '城心集市' });
        }
      }

      const h0 = (this.field && this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const depotX = Number.isFinite(this.cx) ? this.cx : h0.x;
      const depotY = Number.isFinite(this.cy) ? this.cy : h0.y;
      const farShops = shops.filter((sh) => Math.hypot((sh.cx || 0) - depotX, (sh.cy || 0) - depotY) >= 220);
      const shopPool = farShops.length ? farShops : shops;
      const seedIdx = Math.floor(this._simClock * 13 + this.goodsDistHaulers.length * 7) % shopPool.length;
      const stopCount = Math.min(3, shopPool.length);
      const stops = [];
      for (let k = 0; k < stopCount; k++) {
        const s = shopPool[(seedIdx + k * 3) % shopPool.length];
        stops.push({ x: s.cx, y: s.cy, label: s.label || '商业超市' });
      }
      let firstPath = null;
      for (let attempt = 0; attempt < Math.min(6, shopPool.length); attempt++) {
        const candShop = shopPool[(seedIdx + attempt) % shopPool.length];
        const candPath = this._findHybridPath(sim, depotX, depotY, candShop.x || candShop.cx, candShop.y || candShop.cy, false);
        if (candPath) {
          stops[0] = { x: candShop.cx, y: candShop.cy, label: candShop.label || '商业超市' };
          firstPath = candPath;
          break;
        }
      }
      if (!firstPath) {
        this.goodsFailReason = '到商业区无陆路';
        return;
      }

      if (econ) econ.consumeMaterials({ goods: 6 });
      else this.goodsStock = Math.max(0, this.goodsStock - 6);
      this.goodsFailReason = '';
      const st = samplePolylineAt(firstPath, 0, false);
      this.goodsDistHaulers.push({
        id: `goods_${Math.floor(this._simClock * 100)}_${this.goodsDistHaulers.length}`,
        depotX, depotY,
        stops,
        stopIdx: 0,
        returningToDepot: false,
        path: firstPath,
        dist: 0,
        x: st.x, y: st.y, angle: st.angle, onRoad: st.onRoad,
        cargoLeft: 6,
        vehicleMode: this._pickVehicleModeByFleet(sim),
        isMedieval: mode !== 'truck',
      });
    }

    /** 推进严格天险拦截物流 + 真实一/二级仓库转运 + 施工车土路半速通达 + 粉色小人限时修路！ */
    stepLogistics(sim, dtSec = 0.05, isHalted = false, dtPedSec = null) {
      if (!this.enabled || !this.active || isHalted || !sim) return;
      const sp = Math.max(1, Number(sim._speedMultiplier || 1));
      const builtCnt = (sim.stats && sim.stats.builtSegs) || 0;
      // [OPEN-15] 单帧寻路预算严格上限：超大城(T10~T11)限流 <= 2 次新 A*，配合 18s 路径缓存零降速且砍半 50× 物流耗时！
      this._framePathBudget = builtCnt > 4000 ? 2 : (sp >= 20 ? 4 : 2);
      // OPEN-36 / RL41: dtSec 为 1:1 实体秒（1× 每帧 ~0.016s，50× 每帧 ~0.8s），严禁下限抬高扭曲 1× 实速！
      const totalDt = Math.min(360, Math.max(0.004, dtSec));
      const totalDtPed = Math.min(360, Math.max(0.004, dtPedSec != null ? dtPedSec : dtSec));
      const subSteps = totalDt > 2.0 ? Math.min(24, Math.ceil(totalDt / 2.0)) : 1;
      const dt = totalDt / subSteps;
      const dtPed = totalDtPed / subSteps;
      for (let _sub = 0; _sub < subSteps; _sub++) {
        this._stepLogisticsOnce(sim, dt, _sub === 0, dtPed);
      }
    }

    _stepLogisticsOnce(sim, dt, allowDispatch = true, dtPed = dt) {
      this._simClock += dt;
      const _bv = sim.stats ? sim.stats.builtSegs : 0;
      if (this._lastPathClearBuilt !== _bv && (_bv - (this._lastPathClearBuilt || 0)) >= 12) {
        this._pathCache.clear();
        this._lastPathClearBuilt = _bv;
      }

      const econ = sim && sim.economy;
      const lc = (window.STELLAR_ECONOMY_CONFIG && window.STELLAR_ECONOMY_CONFIG.LOGISTICS_CONFIG) || {};
      const offroadMult = 0.5; // OPEN-36 / RL41: 无路草地（越野）速度严格减半（÷2）
      const fleet = (econ && econ.craftedFleet) || {};
      const craftedCarts = Math.floor(fleet.horse_cart || 0);
      const craftedTrucks = Math.floor(fleet.truck || 0);
      const mainMode = this.getTransportMode(sim);

      // 1. 镜像同步真实经济仓库存量（供既有 HUD/诊断读取，绝不在此凭空生出任何原料/建材！）
      if (econ) {
        const cs = econ.cityStock;
        this.rawStock = Math.round((cs.wood || 0) + (cs.stone || 0) + (cs.ore || 0) + (cs.coal || 0) + (cs.oil || 0));
        this.matStock = Math.round((cs.plank || 0) + (cs.brick || 0) + (cs.iron || 0) + (cs.steel || 0) + (cs.concrete || 0) + (cs.asphalt || 0) + (cs.wood || 0) * 0.5 + (cs.stone || 0) * 0.5);
        this.goodsStock = Math.round(cs.goods || 0);
      }

      // 2. 上游一级资源点仓库 → 城市二级仓库 真实原料转运队（徒步搬运工 → 手搓马车 → 装配卡车）
      const unlockedTowns = [];
      if (allowDispatch && econ && econ.resourceTowns) {
        for (const t of econ.resourceTowns.values()) {
          if (t.unlocked && this._isOnMainLandmass(t.x, t.y)) unlockedTowns.push(t);
        }
      }
      // OPEN-20 严守真实载具库存上限：场上卡车+马车总数不得超真实库存，支持卡车与马车平滑交替过渡
      const totalVehCap = craftedTrucks + craftedCarts;
      const maxRawCap = totalVehCap > 0
        ? Math.min(38, Math.max(6, Math.min(totalVehCap, Math.floor(craftedTrucks * 0.72 + craftedCarts * 0.75))))
        : Math.max(24, lc.maxActivePortersEarly || 24);
      const hub0 = (this.field && this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };

      // 统计每个资源镇已派出的在途转运队数，动态负载均衡并优先拉取城市最稀缺且本地有货的一级资源！
      const pickBestTownForHaul = () => {
        const assigned = new Map();
        for (let k = 0; k < this.rawHaulers.length; k++) {
          const hi = this.rawHaulers[k].townHubIdx;
          assigned.set(hi, (assigned.get(hi) || 0) + 1);
        }
        let pickTown = null, bestScore = -1;
        for (let ti = 0; ti < unlockedTowns.length; ti++) {
          const cand = unlockedTowns[ti];
          let weightedAvail = 0;
          let maxSingle = 0;
          for (const [rk, rv] of Object.entries(cand.localStock || {})) {
            if (rv < 3) continue;
            if (rv > maxSingle) maxSingle = rv;
            const curCity = (econ && econ.cityStock) ? (econ.cityStock[rk] || 0) : 0;
            const capCity = (econ && econ.getCityResourceCap) ? econ.getCityResourceCap(rk, sim && sim.tech) : 300;
            // 跳过城市已经接近爆仓的资源（比如原粮已满时不抢原木/矿石/原油的运力！）
            const fillRatio = curCity / Math.max(1, capCity);
            if (fillRatio > (this.rawHaulers.length < 3 ? 0.985 : 0.90)) continue;
            // 零库存/极度稀缺的关键原料（如 wood/coal/ore/oil < 20）大幅提权，确保车队绝不因距离远而忽略油田与矿镇！
            const scarcity = curCity < 16 ? 5.5 : (curCity < 45 ? 2.6 : (1.5 - fillRatio));
            const urg = 0.5 + ((econ && econ.demandUrgency && econ.demandUrgency[rk]) || 0.3);
            weightedAvail += Math.min(rv, 160) * scarcity * urg;
          }
          if (maxSingle < 3 || weightedAvail <= 0.1) continue;
          const dist = Math.hypot(cand.x - hub0.x, cand.y - hub0.y);
          const loadPen = 1.0 / (1.0 + (assigned.get(cand.hubIdx) || 0) * 1.85);
          const score = (weightedAvail / (480 + dist * 0.18)) * loadPen;
          if (score > bestScore) { bestScore = score; pickTown = cand; }
        }
        return pickTown;
      };

      if (allowDispatch && this.rawHaulers.length < maxRawCap && unlockedTowns.length > 0) {
        const pickTown = pickBestTownForHaul();
        if (pickTown) {
          const dstX = hub0.x, dstY = hub0.y;
          const path = this._findConstructionPath(sim, pickTown.x, pickTown.y, dstX, dstY, false);
          if (path) {
            const vMode = this._pickVehicleModeByFleet(sim);
            const cargoCap = vMode === 'truck' ? Math.max(160, lc.truckCargo || 135) : (vMode === 'horse_cart' ? Math.max(85, lc.horseCartCargo || 52) : Math.max(48, lc.porterCargo || 22));
            const payload = econ ? econ.pickupFromTownWarehouse(pickTown.hubIdx, cargoCap, sim) : { resId: 'wood', amount: cargoCap };
            if (payload && payload.amount >= 2) {
              const st = samplePolylineAt(path, 0, false);
              this.rawHaulers.push({
                id: `raw_${this._siteSeq++}`,
                townHubIdx: pickTown.hubIdx,
                srcX: pickTown.x, srcY: pickTown.y, dstX, dstY,
                builtVer: _bv,
                path, dist: 0, dir: 1,
                x: st.x, y: st.y, angle: st.angle, onRoad: st.onRoad,
                payload,
                cargoCap,
                vehicleMode: vMode,
                isMedieval: vMode !== 'truck',
              });
            }
          }
        }
      }

      // OPEN-36 / RL41: 1× 严格 1:1 真实物理基速（行人/搬运工 5km/h=1.389m/s, 马车 14km/h=3.889m/s, 卡车 60km/h=16.67m/s；无路草地 ÷2）
      const speedForMode = (m) => (m === 'truck' ? 16.67 : (m === 'horse_cart' ? 3.889 : 1.389));
      const dtForMode = () => dt;
      for (let i = this.rawHaulers.length - 1; i >= 0; i--) {
        const h = this.rawHaulers[i];
        if (!h.path) { this.rawHaulers.splice(i, 1); continue; }
        // OPEN-20: 按真实库存平滑换装与淘汰超额马车（马车库存归 0 时彻底清零场上残留马车）
        if (h.vehicleMode === 'horse_cart' && craftedCarts <= 0) {
          h.vehicleMode = craftedTrucks > 0 ? 'truck' : 'porter';
          h.isMedieval = h.vehicleMode !== 'truck';
          h.cargoCap = h.vehicleMode === 'truck' ? Math.max(160, lc.truckCargo || 135) : Math.max(48, lc.porterCargo || 22);
        } else if (h.dir === -1 && h.dist < 10) {
          const curAct = this.getActiveVehicleCounts();
          if (h.vehicleMode === 'horse_cart' && curAct.onRoadCarts > craftedCarts) {
            if (craftedTrucks > 0 && curAct.onRoadTrucks < craftedTrucks) h.vehicleMode = 'truck';
            else { this.rawHaulers.splice(i, 1); continue; }
          } else if (h.vehicleMode === 'porter') {
            if (craftedTrucks > 0 && curAct.onRoadTrucks < craftedTrucks) h.vehicleMode = 'truck';
            else if (craftedCarts > 0 && curAct.onRoadCarts < craftedCarts) h.vehicleMode = 'horse_cart';
          }
          h.isMedieval = h.vehicleMode !== 'truck';
          h.cargoCap = h.vehicleMode === 'truck' ? Math.max(160, lc.truckCargo || 135) : (h.vehicleMode === 'horse_cart' ? Math.max(85, lc.horseCartCargo || 52) : Math.max(48, lc.porterCargo || 22));
        }
        const baseSpd = speedForMode(h.vehicleMode);
        const effSpd = h.onRoad ? baseSpd : baseSpd * offroadMult;
        h.dist += effSpd * dtForMode(h.vehicleMode);
        if (h.dist >= h.path.totalLen) {
          h.dist = 0;
          if (h.dir === 1) {
            // 抵达城市仓库真实卸货，随后按当前全市紧缺度动态重选下一个目标资源小镇（绝不死绑一座小镇！）
            if (econ && h.payload) econ.deliverToCityWarehouse(h.payload, sim);
            h.payload = null;
            h.dir = -1;
            const nextTown = pickBestTownForHaul();
            if (nextTown && nextTown.hubIdx !== h.townHubIdx) {
              const np = this._findConstructionPath(sim, nextTown.x, nextTown.y, h.dstX, h.dstY, false);
              if (np) {
                h.townHubIdx = nextTown.hubIdx;
                h.srcX = nextTown.x; h.srcY = nextTown.y;
                h.path = np; h.builtVer = _bv;
              }
            }
          } else {
            // 回到资源小镇本地 Tier-1 仓库真实取货
            h.dir = 1;
            if (econ && h.townHubIdx !== undefined) {
              h.payload = econ.pickupFromTownWarehouse(h.townHubIdx, h.cargoCap || 22, sim);
            }
            if (!h.payload || h.payload.amount < 1) {
              // 本地暂空，释放槽位让动态调度器改派有货小镇
              this.rawHaulers.splice(i, 1);
              continue;
            }
            if (h.builtVer !== _bv && (_bv - (h.builtVer || 0)) >= 24 && h.srcX !== undefined) {
              const np = this._findConstructionPath(sim, h.srcX, h.srcY, h.dstX, h.dstY, false);
              if (np) { h.path = np; h.builtVer = _bv; }
            }
          }
        }
        const st = samplePolylineAt(h.path, h.dist, h.dir === -1);
        h.x = st.x; h.y = st.y; h.angle = st.angle; h.onRoad = st.onRoad;
        this.pathStats.totalStepSamples++;
        if (st.onRoad) this.pathStats.roadStepSamples++;
        if (!st.onRoad && this._isWaterOrBlocked(h.x, h.y, 4)) this.pathStats.waterViolations++;
      }

      // 2b. 中世纪城墙（需 e1_build2）与旧路沥青升级（需 e3_asphalt）按科技入队（每帧仅执行 1 次）
      if (allowDispatch && sim && sim.medievalWall && sim.medievalWall.verts && sim.medievalWall.builtSides < sim.medievalWall.verts.length) {
        this.enqueueMedievalWallSites(sim);
      }
      if (allowDispatch && !this.isMedievalEra && sim && sim.tech && sim.tech.hasUnlocked('e3_asphalt') && sim.medievalRoadsArchive && sim.medievalRoadsArchive.length) {
        this.enqueueAsphaltUpgradeSites(sim);
      }

      // 3. 下游施工运料队（施工车非货运车，允许借土路 0.5× 速直达断裂蓝图，彻底消除工地死锁！）
      const siteById = new Map();
      for (let i = 0; i < this.activeBuildSites.length; i++) {
        siteById.set(this.activeBuildSites[i].id, this.activeBuildSites[i]);
      }
      const activeHaulerSiteIds = allowDispatch ? new Set() : null;
      if (activeHaulerSiteIds) {
        for (let i = 0; i < this.buildHaulers.length; i++) {
          const sid = this.buildHaulers[i].siteId;
          if (sid) activeHaulerSiteIds.add(sid);
        }
      }
      const hasSteamTech = Boolean(sim && sim.tech && sim.tech.hasUnlocked('e2_steam'));
      const maxBuildHaulers = craftedTrucks > 0
        ? Math.min(220, Math.max(96, Math.floor(craftedTrucks * 2.2)))
        : (craftedCarts > 0
          ? Math.min(hasSteamTech ? 150 : 64, Math.max(hasSteamTech ? 72 : 28, Math.floor(craftedCarts * 2.0)))
          : Math.max(28, lc.maxActivePortersEarly || 28));

      const maxSites = this.getMaxActiveSites(sim);
      const nowMonth = (sim && sim.totalMonths) || 0;
      if (allowDispatch && this.activeBuildSites.length >= maxSites
        && nowMonth - (this._lastSiteProgressMonth || 0) >= 3
        && this.buildHaulers.length === 0
        && !this.activeBuildSites.some((st) => st.matReady || st.progress > 0)) {
        const victim = this.activeBuildSites.find((st) => (st._pathFailCount || 0) >= 3);
        if (victim) this._dropBuildSite(victim, 'stuck-timeout', sim);
        this._lastSiteProgressMonth = nowMonth;
      }

      // 优先保障实体工坊/仓库/粮仓/城墙工地发料（避免被数十条普通道路工地饿死！）
      if (allowDispatch && this.activeBuildSites.length > 0 && this.buildHaulers.length < maxBuildHaulers) {
        const siteCount = this.activeBuildSites.length;
        const cursor = this._siteCursor || 0;
        this._siteCursor = cursor + 1;
        const rotStart = siteCount ? (cursor % siteCount) : 0;
        const dispatchOrder = [];
        for (let i = 0; i < siteCount; i++) {
          if (this.activeBuildSites[i] && (this.activeBuildSites[i].isWorkshopSite || this.activeBuildSites[i].isWallSite)) {
            dispatchOrder.push(this.activeBuildSites[i]);
          }
        }
        for (let si = 0; si < siteCount; si++) {
          const st = this.activeBuildSites[(rotStart + si) % siteCount];
          if (st && !st.isWorkshopSite && !st.isWallSite) dispatchOrder.push(st);
        }
        for (let si = 0; si < dispatchOrder.length; si++) {
          const site = dispatchOrder[si];
          if (!site) continue;
          if (site.haulerDispatched && !site.matReady && !activeHaulerSiteIds.has(site.id)) {
            site.haulerDispatched = false;
          }
          if (this.buildHaulers.length >= maxBuildHaulers) break;
          if (site.matReady || site.haulerDispatched) continue;
          if (site._pathRetryAt && this._simClock < site._pathRetryAt) continue;

          // 真实建材校验与扣除（工坊工地已预扣材料；道路/城墙/沥青工地此刻真实扣减 cityStock！）
          let reservedCost = site.reservedCost;
          if (!site.prePaidByEconomy && econ) {
            const ck = site.isWallSite ? 'medieval_wall' : (site.isUpgradeSite ? 'asphalt_upgrade' : (site.costKey || 'medieval_minor'));
            const check = econ.reserveConstructionCost(ck);
            if (!check.ok) {
              this.blockedByMatCount++;
              continue;
            }
            reservedCost = check.consumed;
          }

          // 从距工地最近的城市仓库/主城/副中心/已解锁资源小镇发车，施工车允许走土路(0.5×)到达未接通的蓝图工地！
          let depX = hub0.x, depY = hub0.y, bestDepD = Math.hypot(site.mx - hub0.x, site.my - hub0.y);
          if (this.oldIndustrialZone && this.oldIndustrialZone.active) {
            const dOld = Math.hypot(site.mx - this.oldIndustrialZone.cx, site.my - this.oldIndustrialZone.cy);
            if (dOld < bestDepD) { bestDepD = dOld; depX = this.oldIndustrialZone.cx; depY = this.oldIndustrialZone.cy; }
          }
          if (this.newIndustrialZone && this.newIndustrialZone.active) {
            const dNew = Math.hypot(site.mx - this.newIndustrialZone.cx, site.my - this.newIndustrialZone.cy);
            if (dNew < bestDepD) { bestDepD = dNew; depX = this.newIndustrialZone.cx; depY = this.newIndustrialZone.cy; }
          }
          for (const sc of (sim.subcenters || [])) {
            const dSc = Math.hypot(site.mx - sc.x, site.my - sc.y);
            if (dSc < bestDepD) { bestDepD = dSc; depX = sc.x; depY = sc.y; }
          }
          if (econ && econ.resourceTowns) {
            for (const t of econ.resourceTowns.values()) {
              if (!t.unlocked) continue;
              const dT = Math.hypot(site.mx - t.x, site.my - t.y);
              if (dT < bestDepD) { bestDepD = dT; depX = t.x; depY = t.y; }
            }
          }
          const path = this._findConstructionPath(sim, depX, depY, site.ax, site.ay, false);
          if (!path) {
            if (!site.prePaidByEconomy && econ && reservedCost) econ.refundMaterials(reservedCost, sim.tech);
            site._pathFailCount = (site._pathFailCount || 0) + 1;
            if (site._pathFailCount >= 3) {
              // v10.4.0 根除 T08 跨海/断路工地占满 96 槽位的永久死锁：立刻释放槽位并给该段设 18 月冷却，优先修建同陆块可达蓝图！
              if (site.seg) site.seg._unreachableUntilMonth = nowMonth + 18;
              this._dropBuildSite(site, 'unreachable-cooldown', sim);
              siteById.delete(site.id);
            } else {
              site._pathRetryAt = this._simClock + 4;
            }
            continue;
          }
          site._pathFailCount = 0;
          site._pathRetryAt = 0;
          site.reservedCost = reservedCost;
          site.haulerDispatched = true;
          const st = samplePolylineAt(path, 0, false);
          const vMode = this._pickVehicleModeByFleet(sim);
          this.buildHaulers.push({
            id: `bld_${this._siteSeq++}`,
            siteId: site.id,
            path, dist: 0, dir: 1,
            x: st.x, y: st.y, angle: st.angle, onRoad: st.onRoad,
            cargo: site.matRequired,
            reservedCost,
            vehicleMode: vMode,
            isMedieval: vMode !== 'truck',
          });
        }
      }

      for (let i = this.buildHaulers.length - 1; i >= 0; i--) {
        const h = this.buildHaulers[i];
        if (!h.path) { this.buildHaulers.splice(i, 1); continue; }
        if (h.vehicleMode === 'horse_cart' && craftedCarts <= 0) {
          h.vehicleMode = craftedTrucks > 0 ? 'truck' : 'porter';
          h.isMedieval = h.vehicleMode !== 'truck';
        }
        // OPEN-23 / RL34: 机械化效率体现在单趟载重与施工速度，视觉车速最多微增至 1.25x，严禁叠乘 3.8x 变子弹！
        const mechSpdMult = (sim && sim.tech && sim.tech.hasUnlocked('e3_mine2')) ? 1.25 : ((sim && sim.tech && sim.tech.hasUnlocked('e2_steam')) ? 1.15 : 1.0);
        const baseSpd = speedForMode(h.vehicleMode || mainMode) * mechSpdMult;
        // 严格路内 1.0× / 土路荒地 0.8× 双速物理约束，徒步搬运工按线性倍速 dtPed 推进！
        h.dist += (h.onRoad ? baseSpd : baseSpd * offroadMult) * dtForMode(h.vehicleMode || mainMode);
        if (h.dist >= h.path.totalLen) {
          if (h.dir === 1) {
            h.dist = 0; h.dir = -1;
            this.totalMatDelivered += (h.cargo || 1);
            const site = h.siteId ? siteById.get(h.siteId) : null;
            if (site) {
              site.matDelivered += (h.cargo || site.matRequired);
              if (site.matDelivered >= site.matRequired - 0.01) site.matReady = true;
              site.haulerDispatched = false;
            }
          } else {
            this.buildHaulers.splice(i, 1);
            continue;
          }
        }
        const st = samplePolylineAt(h.path, h.dist, h.dir === -1);
        h.x = st.x; h.y = st.y; h.angle = st.angle; h.onRoad = st.onRoad;
        this.pathStats.totalStepSamples++;
        if (st.onRoad) this.pathStats.roadStepSamples++;
        if (!st.onRoad && this._isWaterOrBlocked(h.x, h.y, 4)) this.pathStats.waterViolations++;
      }

      // 4. BUG-19 专属：二级日用品商业配货车队（每帧仅派车 1 次）
      this._goodsDispatchCooldown -= dt;
      if (allowDispatch && this._goodsDispatchCooldown <= 0) {
        this._dispatchMultiStopGoodsTruck(sim);
        this._goodsDispatchCooldown = mainMode === 'truck' ? 0.55 : 1.4;
      }
      for (let i = this.goodsDistHaulers.length - 1; i >= 0; i--) {
        const _gh = this.goodsDistHaulers[i];
        if (_gh && _gh.vehicleMode === 'horse_cart' && craftedCarts <= 0) {
          _gh.vehicleMode = craftedTrucks > 0 ? 'truck' : 'porter';
          _gh.isMedieval = _gh.vehicleMode !== 'truck';
        }
        const g = this.goodsDistHaulers[i];
        if (!g.path) { this.goodsDistHaulers.splice(i, 1); continue; }
        const gBaseSpd = speedForMode(g.vehicleMode || mainMode);
        g.dist += (g.onRoad ? gBaseSpd : gBaseSpd * offroadMult) * dtForMode(g.vehicleMode || mainMode);
        if (g.dist >= g.path.totalLen) {
          if (g.returningToDepot) {
            this.goodsDistHaulers.splice(i, 1);
            continue;
          }
          const drop = Math.min(g.cargoLeft, 2.5);
          g.cargoLeft -= drop;
          this.totalGoodsDelivered += drop;
          this.totalSupermarketsServed++;
          g.stopIdx++;
          if (g.stopIdx < g.stops.length && g.cargoLeft > 0.4) {
            const nextStop = g.stops[g.stopIdx];
            const nextPath = this._findHybridPath(sim, g.x, g.y, nextStop.x, nextStop.y);
            if (nextPath) { g.path = nextPath; g.dist = 0; }
            else {
              g.returningToDepot = true;
              const retPath = this._findHybridPath(sim, g.x, g.y, g.depotX, g.depotY);
              if (!retPath) { this.goodsDistHaulers.splice(i, 1); continue; }
              g.path = retPath; g.dist = 0;
            }
          } else {
            g.returningToDepot = true;
            const retPath = this._findHybridPath(sim, g.x, g.y, g.depotX, g.depotY);
            if (!retPath) { this.goodsDistHaulers.splice(i, 1); continue; }
            g.path = retPath; g.dist = 0;
          }
        }
        const st = samplePolylineAt(g.path, g.dist, false);
        g.x = st.x; g.y = st.y; g.angle = st.angle; g.onRoad = st.onRoad;
        this.pathStats.totalStepSamples++;
        if (st.onRoad) this.pathStats.roadStepSamples++;
        if (!st.onRoad && this._isWaterOrBlocked(g.x, g.y, 4)) this.pathStats.waterViolations++;
      }

      // 5. 粉色施工小圆点派单与沿路/土路步行到场（[OPEN-15] 预建 siteWorkerCounts + idleWorkers 索引，O(sites+workers) 告别 O(sites*workers)！）
      const graph = allowDispatch ? this._getRoadGraph(sim) : null;
      const maxWorkersPerSite = this.isMedievalEra ? 2 : 3;
      const maxTotalWorkers = Math.min(this.isMedievalEra ? 160 : 520, maxSites * 3 + 32);
      if (allowDispatch && this.activeBuildSites.length > 0) {
        const siteWorkerCounts = new Map();
        const idleWorkers = [];
        for (let wi = 0; wi < this.builderWorkers.length; wi++) {
          const w = this.builderWorkers[wi];
          if (w.state === 'idle') idleWorkers.push(w);
          else if (w.siteId != null) siteWorkerCounts.set(w.siteId, (siteWorkerCounts.get(w.siteId) || 0) + 1);
        }
        for (let _si = 0; _si < this.activeBuildSites.length; _si++) {
          const site = this.activeBuildSites[_si];
          if (!site.matReady) continue;
          let assigned = siteWorkerCounts.get(site.id) || 0;
          while (assigned < maxWorkersPerSite) {
            let idleIdx = -1, bestD2 = 1400 * 1400;
            for (let ii = 0; ii < idleWorkers.length; ii++) {
              const w = idleWorkers[ii];
              if (w.state !== 'idle') continue;
              const dx = w.x - site.ax, dy = w.y - site.ay;
              const d2 = dx * dx + dy * dy;
              if (d2 < bestD2) { bestD2 = d2; idleIdx = ii; }
            }
            let assignedThisTurn = false;
            if (idleIdx >= 0) {
              const idleW = idleWorkers[idleIdx];
              const p = this._findConstructionPath(sim, idleW.x, idleW.y, site.ax, site.ay, false);
              if (p) {
                idleW.siteId = site.id;
                idleW.state = 'walking';
                idleW.path = p;
                idleW.dist = 0;
                idleW.slotIdx = assigned;
                idleWorkers[idleIdx] = idleWorkers[idleWorkers.length - 1];
                idleWorkers.pop();
                assigned++;
                assignedThisTurn = true;
              }
            }
            if (!assignedThisTurn && this.builderWorkers.length < maxTotalWorkers) {
              let spawnX = site.ax, spawnY = site.ay;
              if (graph.nodes.length > 4) {
                const near = this._nearestRoadNode(graph, site.ax, site.ay, 240);
                if (near) {
                  let curId = near.id;
                  const hops = 2 + (this._workerSeq % 3);
                  for (let hp = 0; hp < hops; hp++) {
                    const outs = graph.nodes[curId].out;
                    if (!outs || !outs.length) break;
                    const eid = outs[(this._workerSeq + hp) % outs.length];
                    curId = graph.edges[eid].v;
                  }
                  spawnX = graph.nodes[curId].x;
                  spawnY = graph.nodes[curId].y;
                }
              }
              let path = this._findConstructionPath(sim, spawnX, spawnY, site.ax, site.ay, false);
              if (!path) {
                if (!this._isWaterOrBlocked(site.ax, site.ay, 4)) {
                  path = buildPolylineMeta([{ x: site.ax, y: site.ay, onRoad: true }, { x: site.mx, y: site.my, onRoad: true }]);
                } else {
                  break;
                }
              }
              const st = samplePolylineAt(path, 0, false);
              this.builderWorkers.push({
                id: this._workerSeq++,
                siteId: site.id,
                state: 'walking',
                path, dist: 0,
                x: st.x, y: st.y, onRoad: st.onRoad,
                phaseOffset: (this._workerSeq * 1.37) % (Math.PI * 2),
                slotIdx: assigned,
              });
              assigned++;
            } else {
              break;
            }
          }
        }
      }

      const walkSpeedMps = 1.389; // OPEN-36 / RL41: 施工工人 1:1 真实步行速度 5.0 km/h（无路草地 ÷2 = 2.5 km/h）
      const siteWorkersArrived = new Map();
      for (const w of this.builderWorkers) {
        if (w.state === 'idle') continue;
        const site = siteById.get(w.siteId);
        if (!site) { w.siteId = null; w.state = 'idle'; continue; }
        if (w.state === 'walking') {
          if (!w.path) {
            w.state = 'working';
          } else {
            w.dist += (w.onRoad ? walkSpeedMps : walkSpeedMps * offroadMult) * dt;
            if (w.dist >= w.path.totalLen) {
              w.x = site.ax; w.y = site.ay;
              w.state = 'working';
            } else {
              const st = samplePolylineAt(w.path, w.dist, false);
              w.x = st.x; w.y = st.y; w.onRoad = st.onRoad;
              this.pathStats.totalStepSamples++;
              if (st.onRoad) this.pathStats.roadStepSamples++;
              if (!st.onRoad && this._isWaterOrBlocked(w.x, w.y, 4)) this.pathStats.waterViolations++;
            }
          }
        }
        if (w.state === 'working') {
          siteWorkersArrived.set(site.id, (siteWorkersArrived.get(site.id) || 0) + 1);
          const along = Math.max(0.04, Math.min(0.96, site.progress + Math.sin(this._simClock * 3.8 + w.phaseOffset) * 0.08));
          const segDx = site.bx - site.ax, segDy = site.by - site.ay;
          const segLen = Math.max(1, Math.hypot(segDx, segDy));
          const sideSign = (w.slotIdx % 2 === 0) ? 1 : -1;
          const nx = -segDy / segLen, ny = segDx / segLen;
          w.x = site.ax + segDx * along + nx * sideSign * 1.1;
          w.y = site.ay + segDy * along + ny * sideSign * 1.1;
        }
      }

      // 6. 结算真实建造时间（道路 / 城墙 / 沥青升级 / 实体工坊与手工生产线）
      for (let i = this.activeBuildSites.length - 1; i >= 0; i--) {
        const site = this.activeBuildSites[i];
        if (site.isWorkshopSite) {
          const ws = site.workshop;
          if (!ws || ws.state === 'built') {
            this.activeBuildSites.splice(i, 1);
            continue;
          }
          const arrived = siteWorkersArrived.get(site.id) || 0;
          site.workersArrived = arrived;
          if (site.matReady && arrived > 0) {
            const crewFactor = 0.78 + 0.30 * Math.min(3, arrived);
            const inc = dt * crewFactor;
            site.buildElapsed += inc;
            this.totalBuildTimeSec += inc;
            site.progress = Math.min(1, site.buildElapsed / site.buildDuration);
            ws.progress = site.progress;
          }
          if (site.progress >= 1) {
            ws.progress = 1;
            ws.state = 'built';
            ws.siteQueued = false;
            this.totalSegsBuiltByMat++;
            this._lastSiteProgressMonth = nowMonth;
            for (const w of this.builderWorkers) {
              if (w.siteId === site.id) { w.siteId = null; w.state = 'idle'; }
            }
            this.activeBuildSites.splice(i, 1);
          }
          continue;
        }
        if (site.isUpgradeSite) {
          const r = site.upgradeRoad;
          const idx = site.upgradeSegIdx;
          if (!r || !r.asphaltUpgraded || idx >= r.asphaltUpgraded.length || r.asphaltUpgraded[idx] === 1) {
            this.activeBuildSites.splice(i, 1);
            continue;
          }
          const arrived = siteWorkersArrived.get(site.id) || 0;
          site.workersArrived = arrived;
          if (site.matReady && arrived > 0) {
            const crewFactor = 0.75 + 0.30 * Math.min(3, arrived);
            const inc = dt * crewFactor;
            site.buildElapsed += inc;
            this.totalBuildTimeSec += inc;
            site.progress = Math.min(1, site.buildElapsed / site.buildDuration);
          }
          if (site.progress >= 1) {
            r.asphaltUpgraded[idx] = 1;
            let allDone = true;
            for (let k = 0; k < r.asphaltUpgraded.length; k++) {
              if (r.asphaltUpgraded[k] === 0) { allDone = false; break; }
            }
            if (allDone) { r.upgraded = true; r.needsAsphaltUpgrade = false; }
            this.totalSegsBuiltByMat++;
            this._lastSiteProgressMonth = nowMonth;
            for (const w of this.builderWorkers) {
              if (w.siteId === site.id) { w.siteId = null; w.state = 'idle'; }
            }
            this.activeBuildSites.splice(i, 1);
          }
          continue;
        }
        if (site.isWallSite) {
          const mw = sim && sim.medievalWall;
          if (!mw || !mw.verts || site.wallSideIdx >= mw.verts.length) {
            this.activeBuildSites.splice(i, 1);
            continue;
          }
          if (!mw.sideProgress || mw.sideProgress.length !== mw.verts.length) {
            mw.sideProgress = new Array(mw.verts.length).fill(0);
          }
          if (mw.sideProgress[site.wallSideIdx] >= 1) {
            this.activeBuildSites.splice(i, 1);
            continue;
          }
          const arrived = siteWorkersArrived.get(site.id) || 0;
          site.workersArrived = arrived;
          if (site.matReady && arrived > 0) {
            const crewFactor = 0.75 + 0.30 * Math.min(3, arrived);
            const inc = dt * crewFactor;
            site.buildElapsed += inc;
            this.totalBuildTimeSec += inc;
            site.progress = Math.min(1, site.buildElapsed / site.buildDuration);
            mw.sideProgress[site.wallSideIdx] = site.progress;
          }
          if (site.progress >= 1) {
            mw.sideProgress[site.wallSideIdx] = 1;
            while (mw.builtSides < mw.verts.length && mw.sideProgress[mw.builtSides] >= 1) {
              mw.builtSides++;
            }
            this.totalSegsBuiltByMat++;
            this._lastSiteProgressMonth = nowMonth;
            for (const w of this.builderWorkers) {
              if (w.siteId === site.id) { w.siteId = null; w.state = 'idle'; }
            }
            this.activeBuildSites.splice(i, 1);
          }
          continue;
        }
        const s = site.seg;
        if (!s || s.state === 'built' || s.state === 'cancelled' || (s.a && s.a._pruned) || (s.b && s.b._pruned)) {
          this._dropBuildSite(site, 'segment-gone', sim);
          continue;
        }
        const arrived = siteWorkersArrived.get(site.id) || 0;
        site.workersArrived = arrived;
        if (site.matReady && arrived > 0) {
          const crewFactor = 0.72 + 0.28 * Math.min(3, arrived);
          const inc = dt * crewFactor;
          site.buildElapsed += inc;
          this.totalBuildTimeSec += inc;
          site.progress = Math.min(1, site.buildElapsed / site.buildDuration);
        }

        if (site.progress >= 1) {
          if (sim.markSegmentBuilt) {
            sim.markSegmentBuilt(s);
          } else {
            s.state = 'built';
            s.a.birthT = 0; s.b.birthT = 0;
            s.a.state = 'built'; s.b.state = 'built';
          }
          s._buildSiteQueued = false;
          this._lastSiteProgressMonth = nowMonth;
          this.totalSegsBuiltByMat++;
          for (const w of this.builderWorkers) {
            if (w.siteId === site.id) { w.siteId = null; w.state = 'idle'; }
          }
          this.activeBuildSites.splice(i, 1);
        }
      }

      if (this.builderWorkers.length > 32) {
        let idleCount = 0;
        for (let i = this.builderWorkers.length - 1; i >= 0; i--) {
          if (this.builderWorkers[i].state === 'idle') {
            idleCount++;
            if (idleCount > 14) this.builderWorkers.splice(i, 1);
          }
        }
      }
    }

    syncFromSim(sim) {
      if (!this.enabled || !sim) return;
      const tech = sim.tech;
      const isMed = Boolean(sim.isMedieval);
      const hasRealHw = !isMed && Boolean(tech && tech.hasUnlocked('e3_asphalt') && sim.timedHighways && sim.timedHighways.length > 0);
      const hasRealRail = !isMed && Boolean(tech && tech.hasUnlocked('e2_train') && sim.railNet && sim.railNet.stations && sim.railNet.stations.length > 0);

      // 完全由科技树驱动工业区预留边界扩容（不再查 T04/T05 阶段！）
      let targetPhase = 1;
      if (isMed) targetPhase = (tech && tech.hasUnlocked('e1_build2')) ? 2 : 1;
      else if (hasRealHw) targetPhase = 5;
      else if (hasRealRail) targetPhase = 4;
      else targetPhase = 3;

      const needRelocate = (!isMed && this._placedNear && !this._relocatedToSuburb);
      const needUpgrade = (!this.active) || needRelocate || (targetPhase > this._lastPhase) || (isMed !== this.isMedievalEra);

      if (needUpgrade) {
        if (!this.active) {
          this._findFactorySite(sim, isMed);
          this._placedNear = isMed;
          this._relocatedToSuburb = !isMed;
          this._computeCorners();
          this.oldIndustrialZone = {
            active: true,
            label: '🏭 主城旧工业区 [保留旧厂]',
            cx: this.cx, cy: this.cy, width: this.width, height: this.height,
            angle: this.angle, cosA: this.cosA, sinA: this.sinA,
            corners: this.corners.slice(),
            roadPins: [],
          };
          if (!isMed) {
            this.newIndustrialZone = {
              active: true,
              label: '🏭 外围新工业区 [工业扩容]',
              cx: this.cx, cy: this.cy, width: this.width, height: this.height,
              angle: this.angle, cosA: this.cosA, sinA: this.sinA,
              corners: this.corners.slice(),
            };
          }
        } else if (needRelocate) {
          // [OPEN-32 / RL38] 外迁绝不拆毁旧工业区！完整保留旧工业区边界、方向、引脚与内部已有生产建筑！
          this.oldIndustrialZone = {
            active: true,
            label: '🏭 主城旧工业区 [保留旧厂]',
            cx: this.cx, cy: this.cy, width: this.width, height: this.height,
            angle: this.angle, cosA: this.cosA, sinA: this.sinA,
            corners: this.corners.slice(),
            roadPins: (this.roadPins || []).map((p) => ({ ...p })),
            keptSinceMonth: sim.totalMonths || 0,
          };
          this.relocatedOldSite = this.oldIndustrialZone;
          this._findFactorySite(sim, false);
          this._relocatedToSuburb = true;
          this._corridorInjected = false;
          this._connectedCacheTick = -1;
          // 注意：不再取消在建工地（cancelAllBuildSites），保持施工连续无突变！
          if (sim.zoningMap && sim.zoningMap.updateFromSim) {
            sim.zoningMap.updateFromSim(sim, true);
          }
        }

        this.active = true;
        this.isMedievalEra = isMed;
        this.phase = Math.max(this.phase, targetPhase);
        this._lastPhase = this.phase;

        const dimsMap = { 1: [180, 120], 2: [280, 180], 3: [520, 340], 4: [820, 520], 5: [1180, 740] };
        const dims = dimsMap[this.phase] || dimsMap[1];
        this.width = dims[0];
        this.height = dims[1];
        this._computeCorners();
        if (this._relocatedToSuburb || !isMed) {
          this.newIndustrialZone = {
            active: true,
            label: '🏭 外围新工业区 [工业扩容]',
            cx: this.cx, cy: this.cy, width: this.width, height: this.height,
            angle: this.angle, cosA: this.cosA, sinA: this.sinA,
            corners: this.corners.slice(),
          };
        } else if (this.oldIndustrialZone) {
          this.oldIndustrialZone.cx = this.cx;
          this.oldIndustrialZone.cy = this.cy;
          this.oldIndustrialZone.width = this.width;
          this.oldIndustrialZone.height = this.height;
          this.oldIndustrialZone.angle = this.angle;
          this.oldIndustrialZone.cosA = this.cosA;
          this.oldIndustrialZone.sinA = this.sinA;
          this.oldIndustrialZone.corners = this.corners.slice();
        }
        // [OPEN-31 / RL38] 无论首次落地、扩容还是外迁，均强制清理侵入旧/新工业区的自动城市AI待建蓝图
        this._purgeIntrudingCityRoads(sim);
        this._rebuildEdgePins();
        this._registerPinsToNativeCityRoads(sim);
        if (!this._relocatedToSuburb && this.oldIndustrialZone) {
          this.oldIndustrialZone.roadPins = (this.roadPins || []).map((p) => ({ ...p }));
        }
      }

      if (this.active && !this.isMedievalEra) {
        if (this.phase >= 4 && !this._railSubmitted) this._registerStationToNativeRailNet(sim);
        if (this.phase >= 5 && !this._highwaySubmitted) this._registerPinToNativeHighwayNet(sim);
      }

      if (this.active) {
        this._syncPlayerAgentInternalPlan();
        // 仅清理活跃待建蓝图（绝不每月扫描 26,000 段历史已建道路，syncFromSim 31ms → <0.2ms！）
        // v10.5.0 不在每月周期中删除已有紫色潜路，保持全量蓝图几何零消失
        if (!sim._fastOneShot && ((sim.totalMonths || 0) % 3 === 0 || this.townStates.size === 0)) {
          this._ensureResourceTownCrossroads(sim);
        }
      }
    }

    _drawOrangeVehicle(ctx, sp, angle, vehicleMode, isLoaded, isDelivery, z) {
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(angle);

      if (vehicleMode === 'porter') {
        // 早期徒步搬运工 / 手推车（未手搓马车前绝不画马车！）
        const r = Math.max(1.8, 1.3 * z);
        ctx.fillStyle = isDelivery ? '#d97706' : '#b45309';
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (isLoaded) {
          ctx.fillStyle = '#fde68a';
          ctx.fillRect(r * 0.5, -r * 0.65, r * 1.1, r * 1.3);
        }
        ctx.restore();
        return;
      }

      const isCart = (vehicleMode === 'horse_cart' || vehicleMode === true);
      const wPx = Math.max(2.2, 1.9 * z);
      const lPx = Math.max(4.0, (isCart ? 4.2 : 4.6) * z);

      if (isCart) {
        const cartL = lPx * 0.62;
        const horseR = Math.max(0.8, wPx * 0.34);
        ctx.fillStyle = isDelivery ? '#f97316' : '#fb923c';
        ctx.strokeStyle = '#431407';
        ctx.lineWidth = Math.max(0.6, Math.min(1.1, 0.35 * z));
        ctx.fillRect(-lPx * 0.5, -wPx * 0.5, cartL, wPx);
        ctx.strokeRect(-lPx * 0.5, -wPx * 0.5, cartL, wPx);
        if (isLoaded && wPx >= 2.8) {
          ctx.fillStyle = '#fed7aa';
          ctx.fillRect(-lPx * 0.42, -wPx * 0.3, cartL * 0.65, wPx * 0.6);
        }
        ctx.fillStyle = '#fdba74';
        ctx.beginPath();
        ctx.ellipse(lPx * 0.32, 0, horseR * 1.2, horseR * 0.75, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        const bedL = lPx * 0.68;
        const cabL = lPx * 0.32;
        ctx.fillStyle = isDelivery ? '#f97316' : '#fb923c';
        ctx.strokeStyle = '#431407';
        ctx.lineWidth = Math.max(0.6, Math.min(1.1, 0.35 * z));
        ctx.fillRect(-lPx * 0.5, -wPx * 0.5, bedL, wPx);
        ctx.strokeRect(-lPx * 0.5, -wPx * 0.5, bedL, wPx);
        ctx.fillStyle = '#ea580c';
        ctx.fillRect(-lPx * 0.5 + bedL, -wPx * 0.44, cabL, wPx * 0.88);
        ctx.strokeRect(-lPx * 0.5 + bedL, -wPx * 0.44, cabL, wPx * 0.88);
        if (isLoaded && wPx >= 2.8) {
          ctx.fillStyle = '#ffedd5';
          ctx.fillRect(-lPx * 0.42, -wPx * 0.3, bedL * 0.72, wPx * 0.6);
        }
      }
      ctx.restore();
    }

    _drawPinkWorker(ctx, sp, isWorking, phaseOffset, z) {
      const rPx = Math.max(1.3, 0.42 * z);
      ctx.save();
      if (isWorking) {
        const pulse = rPx + 1.0 + Math.sin(this._simClock * 10 + phaseOffset) * 0.6;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, pulse, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(244, 114, 182, 0.55)';
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
      ctx.fillStyle = '#f472b6';
      ctx.fill();
      ctx.strokeStyle = '#831843';
      ctx.lineWidth = Math.max(0.5, Math.min(0.9, 0.25 * z));
      ctx.stroke();
      ctx.restore();
    }

    render(renderer) {
      if (!this.enabled || !this.active || !renderer || !renderer.ctx || this.corners.length < 4) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;
      const cw = renderer.canvas.width, ch = renderer.canvas.height;
      const isRoadView = Boolean(renderer.trafficBlueprintMode);

      ctx.save();

      if (this.oldIndustrialZone && this.oldIndustrialZone.active && this._relocatedToSuburb && this.oldIndustrialZone.corners && this.oldIndustrialZone.corners.length === 4) {
        const oc = this.oldIndustrialZone.corners.map((c) => renderer.worldToScreen(c.x, c.y));
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(oc[0].x, oc[0].y);
        for (let i = 1; i < 4; i++) ctx.lineTo(oc[i].x, oc[i].y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
        ctx.fill();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = Math.max(1.8, 3.0 * z);
        ctx.stroke();
        const drawGatePin = (pin, accentColor, isHw = false) => {
          const sp = renderer.worldToScreen(pin.x, pin.y);
          if (sp.x < -30 || sp.x > cw + 30 || sp.y < -30 || sp.y > ch + 30) return;
          const ang = Math.atan2(pin.ny || 0, pin.nx || 1);
          const sz = Math.max(3.0, Math.min(isHw ? 7.5 : 6.0, (isHw ? 9.5 : 7.5) * z));
          ctx.save();
          ctx.translate(sp.x, sp.y);
          ctx.rotate(ang);
          ctx.setLineDash([]);
          // 规整外接道口引线（从边界指向外法线方向）
          ctx.strokeStyle = accentColor;
          ctx.lineWidth = Math.max(1.2, sz * 0.32);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(sz * 1.45, 0);
          ctx.stroke();
          // 紧凑定向道口箭头 + 圆形接口锚点（替代怪异大橘方块）
          ctx.fillStyle = accentColor;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(sz * 1.75, 0);
          ctx.lineTo(sz * 0.45, -sz * 0.72);
          ctx.lineTo(sz * 0.45, sz * 0.72);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 0, sz * 0.52, 0, Math.PI * 2);
          ctx.fillStyle = '#f8fafc';
          ctx.fill();
          ctx.strokeStyle = accentColor;
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.restore();
        };

        // 渲染旧工业区保留的规整道口引脚
        for (const opin of (this.oldIndustrialZone.roadPins || [])) {
          drawGatePin(opin, '#f59e0b', false);
        }
        // 标签置于旧工业区上缘外侧，避免遮挡内部保留的生产建筑！
        const topY = Math.min(oc[0].y, oc[1].y, oc[2].y, oc[3].y);
        const osp = renderer.worldToScreen(this.oldIndustrialZone.cx, this.oldIndustrialZone.cy);
        const lblY = Math.min(osp.y - 14, topY - 14);
        if (osp.x > -120 && osp.x < cw + 120 && lblY > -40 && lblY < ch + 40) {
          ctx.setLineDash([]);
          ctx.font = 'bold 11px system-ui, sans-serif';
          const lbl = this.oldIndustrialZone.label || '🏭 主城旧工业区 [保留旧厂]';
          const tw = ctx.measureText(lbl).width + 12;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
          ctx.fillRect(osp.x - tw * 0.5, lblY - 10, tw, 20);
          ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 1;
          ctx.strokeRect(osp.x - tw * 0.5, lblY - 10, tw, 20);
          ctx.fillStyle = '#fde68a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(lbl, osp.x, lblY);
        }
        ctx.restore();
      }

      // 1. 玩家专属橘色工业区（仅玩家/模拟玩家AI可建设，CITY_AI严格禁建）
      const sc = this.corners.map((c) => renderer.worldToScreen(c.x, c.y));
      ctx.beginPath();
      ctx.moveTo(sc[0].x, sc[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(sc[i].x, sc[i].y);
      ctx.closePath();
      ctx.fillStyle = isRoadView ? 'rgba(249, 115, 22, 0.14)' : 'rgba(249, 115, 22, 0.18)';
      ctx.fill();
      ctx.save();
      ctx.setLineDash([8, 5]);
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = Math.max(2.0, 3.6 * z);
      ctx.stroke();
      ctx.restore();

      const drawActivePin = (pin, accentColor, isHw = false) => {
        const sp = renderer.worldToScreen(pin.x, pin.y);
        if (sp.x < -30 || sp.x > cw + 30 || sp.y < -30 || sp.y > ch + 30) return;
        const ang = Math.atan2(pin.ny || 0, pin.nx || 1);
        const sz = Math.max(3.0, Math.min(isHw ? 7.5 : 6.0, (isHw ? 9.5 : 7.5) * z));
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.rotate(ang);
        ctx.setLineDash([]);
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = Math.max(1.2, sz * 0.32);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(sz * 1.45, 0);
        ctx.stroke();
        ctx.fillStyle = accentColor;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(sz * 1.75, 0);
        ctx.lineTo(sz * 0.45, -sz * 0.72);
        ctx.lineTo(sz * 0.45, sz * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, sz * 0.52, 0, Math.PI * 2);
        ctx.fillStyle = '#f8fafc';
        ctx.fill();
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      };
      for (const pin of this.roadPins) {
        drawActivePin(pin, this.isMedievalEra ? '#d97706' : '#f59e0b', false);
      }
      if (this.highwayPin) {
        drawActivePin(this.highwayPin, '#38bdf8', true);
      }

      for (const site of this.activeBuildSites) {
        const sm = renderer.worldToScreen(site.mx, site.my);
        if (sm.x < -80 || sm.x > cw + 80 || sm.y < -80 || sm.y > ch + 80) continue;
        const sa = renderer.worldToScreen(site.ax, site.ay);
        const sb = renderer.worldToScreen(site.bx, site.by);
        const roadWorldW = site.seg && site.seg.tier === 'major' ? 8.0 : (site.seg && site.seg.tier === 'arterial' ? 6.5 : 3.5);
        const roadPxW = Math.max(1.8, roadWorldW * z);

        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = site.matReady ? '#f472b6' : '#fb923c';
        ctx.lineWidth = Math.max(1.5, roadPxW * 0.65);
        ctx.beginPath();
        ctx.moveTo(sa.x, sa.y); ctx.lineTo(sb.x, sb.y);
        ctx.stroke();
        ctx.restore();

        if (!site.isWallSite && !site.isWorkshopSite && site.progress > 0.01) {
          const px = sa.x + (sb.x - sa.x) * site.progress;
          const py = sa.y + (sb.y - sa.y) * site.progress;
          ctx.strokeStyle = this.isMedievalEra ? '#92400e' : '#3f444d';
          ctx.lineWidth = roadPxW;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sa.x, sa.y); ctx.lineTo(px, py);
          ctx.stroke();
        }

        if (site.matReady && site.progress < 0.96) {
          const remRatio = Math.max(0.35, 1 - site.progress);
          const mw = Math.max(2.0, 2.2 * z) * remRatio;
          const mh = Math.max(1.6, 1.5 * z) * remRatio;
          ctx.fillStyle = '#f97316';
          ctx.strokeStyle = '#431407';
          ctx.lineWidth = 0.8;
          ctx.fillRect(sm.x - mw * 0.5, sm.y - roadPxW * 0.7 - mh, mw, mh);
          ctx.strokeRect(sm.x - mw * 0.5, sm.y - roadPxW * 0.7 - mh, mw, mh);
        }

        if (z >= 0.45) {
          const bw = Math.max(18, Math.min(28, 12 * z)), bh = 3.2;
          const bx = sm.x - bw * 0.5, by = sm.y - roadPxW * 0.7 - 8;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
          ctx.fillRect(bx - 0.8, by - 0.8, bw + 1.6, bh + 1.6);
          ctx.fillStyle = site.workersArrived > 0 ? '#ec4899' : (site.matReady ? '#f59e0b' : '#64748b');
          ctx.fillRect(bx, by, bw * Math.max(0.05, site.progress), bh);
        }
      }

      for (const h of this.rawHaulers) {
        const sp = renderer.worldToScreen(h.x, h.y);
        if (sp.x < -30 || sp.x > cw + 30 || sp.y < -30 || sp.y > ch + 30) continue;
        this._drawOrangeVehicle(ctx, sp, h.angle || 0, h.vehicleMode || (h.isMedieval ? 'horse_cart' : 'truck'), h.dir === 1, false, z);
      }
      for (const h of this.buildHaulers) {
        const sp = renderer.worldToScreen(h.x, h.y);
        if (sp.x < -30 || sp.x > cw + 30 || sp.y < -30 || sp.y > ch + 30) continue;
        this._drawOrangeVehicle(ctx, sp, h.angle || 0, h.vehicleMode || (h.isMedieval ? 'horse_cart' : 'truck'), h.dir === 1, true, z);
      }
      for (const g of this.goodsDistHaulers) {
        const sp = renderer.worldToScreen(g.x, g.y);
        if (sp.x < -30 || sp.x > cw + 30 || sp.y < -30 || sp.y > ch + 30) continue;
        this._drawOrangeVehicle(ctx, sp, g.angle || 0, g.vehicleMode || (g.isMedieval ? 'horse_cart' : 'truck'), !g.returningToDepot, true, z);
      }

      for (const w of this.builderWorkers) {
        if (w.state === 'idle') continue;
        const sp = renderer.worldToScreen(w.x, w.y);
        if (sp.x < -20 || sp.x > cw + 20 || sp.y < -20 || sp.y > ch + 20) continue;
        this._drawPinkWorker(ctx, sp, w.state === 'working', w.phaseOffset || 0, z);
      }

      const spMid = renderer.worldToScreen(this.cx, this.cy);
      const locTag = this._relocatedToSuburb ? `远郊 ${(this.distToMainM / 1000).toFixed(1)}km` : `近郊 ${(this.distToMainM / 1000).toFixed(1)}km`;
      const lbl = `🟧 玩家预留工业区 [${locTag} · 空地暂不设计]`;
      ctx.font = 'bold 11.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      const tw = ctx.measureText ? ctx.measureText(lbl).width : 280;
      const bx = spMid.x - tw * 0.5 - 8;
      const by = spMid.y - Math.max(24, this.height * 0.5 * z + 24);
      ctx.fillStyle = 'rgba(124, 45, 18, 0.90)';
      ctx.strokeStyle = '#fdba74'; ctx.lineWidth = 1.4;
      ctx.fillRect(bx, by, tw + 16, 22);
      ctx.strokeRect(bx, by, tw + 16, 22);
      ctx.fillStyle = '#fff7ed';
      ctx.fillText(lbl, bx + 8, by + 15);

      ctx.restore();
    }
  }

  window.PlayerFactoryZoneManager = PlayerFactoryZoneManager;
})();
