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

    containsPoint(wx, wy, pad = 14) {
      if (!this.active) return false;
      const dx = wx - this.cx, dy = wy - this.cy;
      const lx = dx * this.cosA + dy * this.sinA;
      const ly = -dx * this.sinA + dy * this.cosA;
      return Math.abs(lx) <= (this.width * 0.5 + pad) && Math.abs(ly) <= (this.height * 0.5 + pad);
    }

    intersectsSegment(ax, ay, bx, by, pad = 6) {
      if (!this.active) return false;
      if (this.containsPoint(ax, ay, pad) || this.containsPoint(bx, by, pad)) return true;
      const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5;
      if (this.containsPoint(mx, my, pad)) return true;
      const q1x = ax * 0.75 + bx * 0.25, q1y = ay * 0.75 + by * 0.25;
      const q3x = ax * 0.25 + bx * 0.75, q3y = ay * 0.25 + by * 0.75;
      return this.containsPoint(q1x, q1y, pad) || this.containsPoint(q3x, q3y, pad);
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

    enqueueRoadBuildSite(seg, isMedieval, sim) {
      if (!this.resourceGateEnabled || !this.active || !seg || !seg.a || !seg.b) return false;
      if (seg._buildSiteQueued || seg.state !== 'planned') return false;
      const maxSites = isMedieval ? 16 : 28;
      if (this.activeBuildSites.length >= maxSites) {
        this.blockedByMatCount++;
        return false;
      }

      const cost = isMedieval
        ? (seg.tier === 'major' ? 4 : 2.5)
        : (seg.tier === 'major' ? 6 : (seg.tier === 'arterial' ? 4.5 : 3));
      const duration = isMedieval
        ? (seg.tier === 'major' ? 3.8 : 2.8)
        : (seg.tier === 'major' ? 3.0 : (seg.tier === 'arterial' ? 2.4 : 2.0));

      const mx = (seg.a.x + seg.b.x) * 0.5;
      const my = (seg.a.y + seg.b.y) * 0.5;
      seg._buildSiteQueued = true;

      let initMat = 0;
      if (this.deliveredRoadMat >= cost && this.activeBuildSites.length < 2) {
        this.deliveredRoadMat -= cost;
        initMat = cost;
      }

      this.activeBuildSites.push({
        id: this._siteSeq++,
        seg,
        isMedieval: Boolean(isMedieval),
        ax: seg.a.x, ay: seg.a.y,
        bx: seg.b.x, by: seg.b.y,
        mx, my,
        matRequired: cost,
        matDelivered: initMat,
        matReady: initMat >= cost,
        haulerDispatched: false,
        buildDuration: duration,
        buildElapsed: 0,
        progress: 0,
        workersArrived: 0,
        createdAt: this._simClock,
      });
      return true;
    }

    /** 统一移除工地：必须复位段标记，避免“幽灵在途段”把后续批次永久卡住。 */
    _dropBuildSite(site, reason = 'drop') {
      if (!site) return;
      const seg = site.seg;
      if (seg && seg._buildSiteQueued) seg._buildSiteQueued = false;
      site.haulerDispatched = false;
      site.matReady = false;
      const idx = this.activeBuildSites.indexOf(site);
      if (idx >= 0) this.activeBuildSites.splice(idx, 1);
      // 取消仍指向该工地的建材车，并把车上材料退回仓库，避免“工地没了、材料也凭空消失”。
      for (let k = this.buildHaulers.length - 1; k >= 0; k--) {
        const h = this.buildHaulers[k];
        if (h.siteId !== site.id) continue;
        this.matStock = Math.min(360, this.matStock + (h.cargo || 0));
        this.buildHaulers.splice(k, 1);
      }
      for (const w of this.builderWorkers) {
        if (w.siteId === site.id) { w.siteId = null; w.state = 'idle'; }
      }
      this._droppedSites = (this._droppedSites || 0) + 1;
      this._lastDropReason = reason;
    }

    /** 时代跳转 / 工厂搬迁 / 重建时，整批取消旧工地并复位段标记。 */
    cancelAllBuildSites(reason = 'cancel') {
      while (this.activeBuildSites && this.activeBuildSites.length) {
        this._dropBuildSite(this.activeBuildSites[this.activeBuildSites.length - 1], reason);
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
        const duration = Math.max(2.6, Math.min(4.8, wallLen / 95));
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

    // v9.70.0 中世纪土路→现代沥青路逐段升级工地入队（带蓝图描边，需现代运料车 + 粉色工人逐段施工！）
    enqueueAsphaltUpgradeSites(sim) {
      if (!this.resourceGateEnabled || !this.active || this.isMedievalEra || !sim || !sim.medievalRoadsArchive) return 0;
      let queuedUp = 0;
      const activeKeys = new Set();
      for (const st of this.activeBuildSites) {
        if (st.isUpgradeSite) { queuedUp++; activeKeys.add(`${st.upgradeRoad.id}_${st.upgradeSegIdx}`); }
      }
      const maxConcurrentUp = 4;
      if (queuedUp >= maxConcurrentUp || this.activeBuildSites.length >= 28) return 0;
      let added = 0;
      for (const r of sim.medievalRoadsArchive) {
        if (!r || !r.needsAsphaltUpgrade || !r.asphaltUpgraded || r.pts.length < 2) continue;
        const arr = r.asphaltUpgraded;
        for (let i = 0; i < arr.length && queuedUp < maxConcurrentUp && this.activeBuildSites.length < 28; i++) {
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
        return { nodes: tl.nodes, edges: tl.edges, compId: tl.compId || null };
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
      const compId = graph.compId;
      let bestId = -1, bestD2 = maxDist * maxDist;
      for (let i = 0; i < nodes.length; i++) {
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
     * 对齐《寻路v8.0》：40m 宏观 HPA* 网格 + 天险红区 T_RED + O(1) 连通域 regions[] 预计算！
     * - 海洋、湖泊、无桥河流、绝壁高山统一标记为 T_RED（车不是轮船，绝对禁行！）
     * - 仅真实已建道路/桥面覆写为 T_ROAD，允许连通两岸
     * - 每次路网月度变更时重新执行全图 BFS，生成 regions[] 供寻路入口 O(1) 秒判拦截！
     */
    _ensureMacroHPAGrid(sim) {
      const CELL = 40, HALF = 6800, N = Math.floor((HALF * 2) / CELL); // 340×340
      if (!this._macroGrid) {
        const base = new Uint8Array(N * N);
        for (let gy = 0; gy < N; gy++) {
          const wy = -HALF + (gy + 0.5) * CELL;
          for (let gx = 0; gx < N; gx++) {
            const wx = -HALF + (gx + 0.5) * CELL;
            base[gy * N + gx] = this._isWaterOrBlocked(wx, wy, 28) ? T_RED : T_GREEN;
          }
        }
        this._macroGrid = {
          N, HALF, CELL, base,
          terrain: new Uint8Array(N * N),
          urbanMark: new Uint8Array(N * N),
          regions: new Int32Array(N * N).fill(-1),
        };
      }
      const tick = sim ? (sim.totalMonths || 0) : 0;
      if (this._macroRoadStampTick !== tick) {
        const mg = this._macroGrid;
        mg.terrain.set(mg.base);
        mg.urbanMark.fill(0);
        const graph = this._getRoadGraph(sim);
        for (let i = 0; i < graph.edges.length; i += 2) {
          const e = graph.edges[i];
          const steps = Math.max(1, Math.ceil(e.len / 24));
          for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            const wx = e.ax + (e.bx - e.ax) * t;
            const wy = e.ay + (e.by - e.ay) * t;
            const gx = Math.floor((wx + mg.HALF) / mg.CELL);
            const gy = Math.floor((wy + mg.HALF) / mg.CELL);
            if (gx >= 1 && gx < mg.N - 1 && gy >= 1 && gy < mg.N - 1) {
              mg.terrain[gy * mg.N + gx] = T_ROAD;
              for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                  if (dx === 0 && dy === 0) continue;
                  mg.urbanMark[(gy + dy) * mg.N + (gx + dx)] = 1;
                }
              }
            }
          }
        }
        // 《寻路v8.0》核心：全图 BFS 计算非天险连通域 regions[]，用于派车入口 O(1) 秒判拦截！
        const reg = mg.regions;
        reg.fill(-1);
        const ter = mg.terrain;
        const q = new Int32Array(N * N);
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
        this._macroRoadStampTick = tick;
      }
      return this._macroGrid;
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

    _purgeIntrudingCityRoads(sim) {
      if (!sim || !this.active) return;
      const purgeArr = (arr) => {
        if (!arr) return;
        for (let i = arr.length - 1; i >= 0; i--) {
          const s = arr[i];
          if (!s || !s.a || !s.b) continue;
          if (s.authority === 'PLAYER_AGENT') continue;
          if (this.intersectsSegment(s.a.x, s.a.y, s.b.x, s.b.y, 12)) {
            s.state = 'cancelled';
            arr.splice(i, 1);
          }
        }
      };
      purgeArr(sim.plannedSegments);
      purgeArr(sim.activePlannedSegments);
    }

    /** v9.57.0 PLAYER_AGENT 独立权限：在工业区内部规划并逐步建造厂房/仓储/流水线（严禁 CITY_AI 染指） */
    _syncPlayerAgentInternalPlan() {
      if (!this.active) return;
      const pa = this.playerAgent;
      const hw = this.width * 0.5, hh = this.height * 0.5;
      const specs = this.isMedievalEra
        ? [
            { id: 'med_workshop', label: '木石工坊', lx: -hw * 0.32, ly: -hh * 0.12, w: hw * 0.72, h: hh * 0.72, dur: 2.6 },
            { id: 'med_yard', label: '建材堆场', lx: hw * 0.34, ly: hh * 0.08, w: hw * 0.62, h: hh * 0.66, dur: 2.2 },
          ]
        : [
            { id: 'mod_line_a', label: '组装流水线A', lx: -hw * 0.42, ly: -hh * 0.36, w: hw * 0.68, h: hh * 0.46, dur: 2.4 },
            { id: 'mod_line_b', label: '组装流水线B', lx: hw * 0.36, ly: -hh * 0.36, w: hw * 0.64, h: hh * 0.46, dur: 2.4 },
            { id: 'mod_raw', label: '原料仓储库', lx: -hw * 0.42, ly: hh * 0.34, w: hw * 0.68, h: hh * 0.44, dur: 2.0 },
            { id: 'mod_ship', label: '成品发运台', lx: hw * 0.36, ly: hh * 0.34, w: hw * 0.64, h: hh * 0.44, dur: 2.0 },
          ];
      const existingById = new Map(pa.internalBuildings.map((b) => [b.id, b]));
      const nextList = [];
      for (const sp of specs) {
        const prev = existingById.get(sp.id);
        if (prev) {
          prev.lx = sp.lx; prev.ly = sp.ly; prev.w = sp.w; prev.h = sp.h;
          nextList.push(prev);
        } else {
          nextList.push({
            id: sp.id, label: sp.label, authority: 'PLAYER_AGENT',
            lx: sp.lx, ly: sp.ly, w: sp.w, h: sp.h,
            state: 'planned', progress: 0, duration: sp.dur,
          });
        }
      }
      pa.internalBuildings = nextList;
    }

    _stepPlayerAgentBuild(dt) {
      const pa = this.playerAgent;
      let built = 0;
      for (const b of pa.internalBuildings) {
        if (b.state === 'built') { built++; continue; }
        if (b.state === 'planned' && this.matStock >= 2) {
          b.state = 'constructing';
        }
        if (b.state === 'constructing') {
          b.progress = Math.min(1, b.progress + dt / Math.max(0.8, b.duration));
          if (b.progress >= 1) { b.state = 'built'; built++; }
          break; // 玩家权限按序逐栋建造厂内设施
        }
      }
      pa.builtCount = built;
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
            _batchReleased: true,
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
          // 1) 每个资源小镇先规划核心「十字道路」（南北 84m + 东西 84m，拆成 4 段真实蓝图，先建好才代表可开采！）
          const halfArm = 42;
          const nsPts = [{ x: h.x, y: h.y - halfArm }, { x: h.x, y: h.y }, { x: h.x, y: h.y + halfArm }];
          const ewPts = [{ x: h.x - halfArm, y: h.y }, { x: h.x, y: h.y }, { x: h.x + halfArm, y: h.y }];
          const c1 = injectPlannedPolyline(nsPts, 'minor', { townHubIdx: hi, kind: 'cross_ns', isTownCoreCross: true });
          const c2 = injectPlannedPolyline(ewPts, 'minor', { townHubIdx: hi, kind: 'cross_ew', isTownCoreCross: true });
          const crossSegs = c1.concat(c2);

          // 2) 为该小镇规划两条真实待建平滑中世纪土路：一条直连「玩家工业区引脚」，一条连向「主城核」！
          const pin = this._nearestPin(h.x, h.y);
          const pxOut = pin.x + (pin.nx || 0) * 18, pyOut = pin.y + (pin.ny || 0) * 18;
          const facPath = this._findHybridPath(sim, pxOut, pyOut, h.x, h.y, true);
          let accessSegs = [];
          if (facPath && facPath.pts && facPath.pts.length >= 2) {
            accessSegs = accessSegs.concat(smoothChaikinToSegs(facPath.pts, 'minor', { townHubIdx: hi, kind: 'to_factory', isTownAccessRoad: true }));
          }
          const hub0 = hubs[0] || { x: 0, y: 0 };
          const cityPath = this._findHybridPath(sim, hub0.x, hub0.y, h.x, h.y, true);
          if (cityPath && cityPath.pts && cityPath.pts.length >= 2) {
            accessSegs = accessSegs.concat(smoothChaikinToSegs(cityPath.pts, 'minor', { townHubIdx: hi, kind: 'to_city', isTownAccessRoad: true }));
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
            if (cs && cs.state === 'planned' && !cs._buildSiteQueued) {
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

    _registerPinsToNativeCityRoads(sim) {
      const S = window.BlueprintSectorScheduler;
      if (!S || !S.buildLineRoad || !sim.addPlayerRoads) return;
      const tier = this.isMedievalEra ? 'minor' : 'major';
      const newStubs = [];
      for (const pin of this.roadPins) {
        const key = `${pin.id}_loc${this._relocatedToSuburb ? 'far' : 'near'}_p${this.phase}`;
        if (this._submittedPinIds.has(key)) continue;
        this._submittedPinIds.add(key);
        const x1 = pin.x + pin.nx * 8, y1 = pin.y + pin.ny * 8;
        const x2 = pin.x + pin.nx * 72, y2 = pin.y + pin.ny * 72;
        if (this._isWaterOrBlocked(x2, y2, 18)) continue;
        const stubRoads = S.buildLineRoad(x1, y1, x2, y2, tier);
        for (const r of stubRoads) { r.isFactoryPinStub = true; newStubs.push(r); }
        if (sim.gen && sim.gen.activateHubHorizon) {
          sim.gen.activateHubHorizon({ x: x2 + pin.nx * 25, y: y2 + pin.ny * 25, role: 'suburb' });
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

    /** BUG-19 多点超市/商业区二级产物配货路线规划：工厂 → 超市1 → 超市2 → ... → 返厂待命！ */
    _dispatchMultiStopGoodsTruck(sim) {
      this.goodsFailReason = '';
      const maxGoodsTrucks = this.isMedievalEra ? 2 : 5;
      if (this.goodsDistHaulers.length >= maxGoodsTrucks) { this.goodsFailReason = '车辆已满'; return; }
      if (this.goodsStock < 10) { this.goodsFailReason = '库存不足'; return; }
      const zm = sim && sim.zoningMap;
      const polys = (zm && zm.polygons) ? zm.polygons : [];

      // 筛选缺货的商业/集市/超市功能区（严禁将住宅区作为货车目的地！）
      const shops = [];
      for (const p of polys) {
        const zid = String((p && (p.zoneId || p.type)) || '').toLowerCase();
        if (zid.includes('com') || zid.includes('cbd') || zid.includes('market') || zid.includes('mix')) {
          if (Number.isFinite(p.cx) && Number.isFinite(p.cy)) shops.push(p);
        }
      }
      if (!shops.length) {
        // P1-3：没有商业区时不静默拒发，退回最近的一级中心/混合区，并在 HUD 明示原因。
        this.goodsFailReason = polys.length ? '无商业区(混合区兜底)' : '无功能区(混合区兜底)';
        const fallback = (sim && sim.subcenters ? sim.subcenters : []).filter((sc) => sc && sc.level >= 1).slice(0, 3);
        for (const sc of fallback) shops.push({ cx: sc.x, cy: sc.y, label: '混合区' });
        if (!shops.length) shops.push({ cx: 0, cy: 0, label: '混合区' });
      }

      const pin = this.roadPins[this.goodsDistHaulers.length % Math.max(1, this.roadPins.length)] || { x: this.cx, y: this.cy, nx: 1, ny: 0 };
      const depotX = pin.x + (pin.nx || 0) * 14, depotY = pin.y + (pin.ny || 0) * 14;
      // 选出 2~3 个相邻超市组成顺序配货路线
      const seedIdx = Math.floor(this._simClock * 13 + this.goodsDistHaulers.length * 7) % shops.length;
      const stopCount = Math.min(3, shops.length);
      const stops = [];
      for (let k = 0; k < stopCount; k++) {
        const s = shops[(seedIdx + k * 3) % shops.length];
        stops.push({ x: s.cx, y: s.cy, label: s.label || '商业超市' });
      }
      // 商品车不受“每帧 2 次预算”限制：这是一次低频、必须成功的派单，失败要给出可读原因。
      const firstPath = this._findHybridPath(sim, depotX, depotY, stops[0].x, stops[0].y, true);
      if (!firstPath) {
        this.goodsFailReason = this.isConnectedToCityRoadNet(sim) ? '到目的地无路' : '工厂未接主路网';
        return;
      }

      this.goodsStock -= 10;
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
        cargoLeft: 10,
        isMedieval: this.isMedievalEra,
      });
    }

    /** 推进严格天险拦截物流 + 多点超市配货 + 粉色小人到场限时修路！ */
    stepLogistics(sim, dtSec = 0.05, isHalted = false) {
      if (!this.enabled || !this.active || isHalted || !sim) return;
      this._framePathBudget = 2; // 每渲染帧最多 2 次新寻路，彻底杜绝逻辑层 > 10ms 卡顿！
      const totalDt = Math.min(1.6, Math.max(0.01, dtSec));
      const subSteps = totalDt > 0.35 ? Math.min(3, Math.ceil(totalDt / 0.45)) : 1;
      const dt = totalDt / subSteps;
      for (let _sub = 0; _sub < subSteps; _sub++) {
        this._stepLogisticsOnce(sim, dt);
      }
    }

    _stepLogisticsOnce(sim, dt) {
      this._simClock += dt;
      const _bv = sim.stats ? sim.stats.builtSegs : 0;
      if (this._lastPathClearBuilt !== _bv && (_bv - (this._lastPathClearBuilt || 0)) >= 4) {
        this._pathCache.clear();
        this._lastPathClearBuilt = _bv;
      }

      // 1. v9.61.0 严禁“无限工厂”：工厂绝不凭空生出原料！仅将资源小镇运抵的一级原料(rawStock)二级加工为建材(matStock)与消费品(goodsStock)！
      const procRate = (this.phase === 1 ? 8 : (this.phase === 2 ? 12 : (this.phase === 3 ? 20 : (this.phase === 4 ? 28 : 40)))) * dt;
      const conv = Math.min(this.rawStock, procRate);
      if (conv > 0) {
        this.rawStock -= conv;
        this.matStock = Math.min(360, this.matStock + conv * 0.80);
        this.goodsStock = Math.min(240, this.goodsStock + conv * 0.25);
      }

      // 1b. 推进 PLAYER_AGENT 独立权限的工业区内部建筑施工
      this._stepPlayerAgentBuild(dt);

      // 2. 上游橙色原料车/马车（BUG修复：仅向核心十字路已建成、miningUnlocked === true 的资源小镇发车采运！）
      const maxRawHaulers = this.isMedievalEra ? 5 : Math.min(10, 5 + this.phase);
      const unlockedTowns = [];
      for (const st of this.townStates.values()) {
        if (!this.isMedievalEra && !st.miningUnlocked) {
          st.miningUnlocked = true;
          st.crossBuilt = true;
        }
        if (st.miningUnlocked) unlockedTowns.push(st);
      }
      if (this.rawHaulers.length < maxRawHaulers && unlockedTowns.length > 0) {
        const srcHub = unlockedTowns[this.rawHaulers.length % unlockedTowns.length];
        if (this._isOnMainLandmass(srcHub.x, srcHub.y)) {
          const pin = this._nearestPin(srcHub.x, srcHub.y);
          const pxOut = pin.x + (pin.nx || 0) * 14, pyOut = pin.y + (pin.ny || 0) * 14;
          const path = this._findHybridPath(sim, srcHub.x, srcHub.y, pxOut, pyOut);
          if (path) {
            const initDist = ((this.rawHaulers.length / maxRawHaulers) % 1) * path.totalLen;
            const st = samplePolylineAt(path, initDist, false);
            this.rawHaulers.push({
              id: `raw_${this.rawHaulers.length + 1}`,
              srcX: srcHub.x, srcY: srcHub.y, dstX: pxOut, dstY: pyOut,
              builtVer: sim.stats ? sim.stats.builtSegs : 0,
              path, dist: initDist, dir: 1,
              x: st.x, y: st.y, angle: st.angle, onRoad: st.onRoad,
              cargo: this.isMedievalEra ? 18 : 34,
              isMedieval: this.isMedievalEra,
            });
          }
        }
      }
      const rawSpeedMps = this.isMedievalEra ? 55 : 135;
      const curBuiltVer = (sim.stats ? sim.stats.builtSegs : 0);
      for (const h of this.rawHaulers) {
        h.isMedieval = this.isMedievalEra;
        if (!h.path) continue;
        // 道路=正常速度(1.0x)，非道路=1/2速度(0.5x)！
        if (!h.onRoad && h.builtVer !== curBuiltVer && h.srcX !== undefined && (curBuiltVer - (h.builtVer || 0)) >= 8) {
          const np = this._findHybridPath(sim, h.srcX, h.srcY, h.dstX, h.dstY, true);
          if (np) {
            h.path = np;
            h.builtVer = curBuiltVer;
            h.dist = Math.min(np.totalLen * 0.9, h.dist);
          } else {
            h.builtVer = curBuiltVer;
          }
        }
        const effRawSpd = h.onRoad ? rawSpeedMps : rawSpeedMps * 0.5;
        h.dist += effRawSpd * dt;
        if (h.dist >= h.path.totalLen) {
          h.dist = 0;
          if (h.dir === 1) { this.rawStock = Math.min(480, this.rawStock + h.cargo); h.dir = -1; }
          else {
            h.dir = 1;
            if (h.builtVer !== curBuiltVer && h.srcX !== undefined) {
              const np = this._findHybridPath(sim, h.srcX, h.srcY, h.dstX, h.dstY, true);
              if (np) { h.path = np; h.builtVer = curBuiltVer; }
            }
          }
        }
        const st = samplePolylineAt(h.path, h.dist, h.dir === -1);
        h.x = st.x; h.y = st.y; h.angle = st.angle; h.onRoad = st.onRoad;
        this.pathStats.totalStepSamples++;
        if (st.onRoad) this.pathStats.roadStepSamples++;
        if (!st.onRoad && this._isWaterOrBlocked(h.x, h.y, 4)) this.pathStats.waterViolations++;
      }

      // 2b. 若已进入 T04 城墙蓝图期，确保围墙蓝图工地持续接力入队
      if (sim && sim.medievalWall && sim.medievalWall.verts && sim.medievalWall.builtSides < sim.medievalWall.verts.length) {
        this.enqueueMedievalWallSites(sim);
      }
      if (!this.isMedievalEra && sim && sim.medievalRoadsArchive && sim.medievalRoadsArchive.length) {
        this.enqueueAsphaltUpgradeSites(sim);
      }

      // 3. 下游橙色建材修路车/马车（自愈防死锁：若已派单但无在途车指向该工地，自动解锁重派！）
      const activeHaulerSiteIds = new Set(this.buildHaulers.map((h) => h.siteId).filter(Boolean));
      const maxBuildHaulers = this.isMedievalEra ? 8 : Math.min(16, 8 + this.phase * 2);

      // P0-1 自愈：槽位满、无建材车、无任何工地有材料/进度时，淘汰一个不可达/停滞工地，释放槽位。
      const maxSites = this.isMedievalEra ? 16 : 28;
      const nowMonth = (sim && sim.totalMonths) || 0;
      if (this.activeBuildSites.length >= maxSites
        && nowMonth - (this._lastSiteProgressMonth || 0) >= 3
        && this.buildHaulers.length === 0
        && !this.activeBuildSites.some((st) => st.matReady || st.progress > 0)) {
        // 只淘汰“已确认连续 3 次寻路失败”的工地；不要淘汰只是暂时没派到车的可达工地，
        // 否则 50× 下 3 个月很快过去，会把正常工地成批清空。
        const victim = this.activeBuildSites.find((st) => (st._pathFailCount || 0) >= 3);
        if (victim) this._dropBuildSite(victim, 'stuck-timeout');
        this._lastSiteProgressMonth = nowMonth;
      }

      // 轮转派单起点：避免队首不可达工地每帧吃掉全部 2 次寻路预算。
      const siteCount = this.activeBuildSites.length;
      const cursor = this._siteCursor || 0;
      this._siteCursor = cursor + 1;
      const rotStart = siteCount ? (cursor % siteCount) : 0;
      for (let si = 0; si < siteCount; si++) {
        const site = this.activeBuildSites[(rotStart + si) % siteCount];
        if (!site) continue;
        if (site.haulerDispatched && !site.matReady && !activeHaulerSiteIds.has(site.id)) {
          site.haulerDispatched = false;
        }
        if (this.buildHaulers.length >= maxBuildHaulers) break;
        if (site.matReady || site.haulerDispatched) continue;
        if (this.matStock < site.matRequired) continue;
        if (site._pathRetryAt && this._simClock < site._pathRetryAt) continue;

        const pin = this._nearestPin(site.mx, site.my);
        const sx = pin.x + (pin.nx || 0) * 14, sy = pin.y + (pin.ny || 0) * 14;
        const path = this._findHybridPath(sim, sx, sy, site.ax, site.ay);
        if (!path) {
          // 天险阻隔/不可达：累计失败，3 次后进入 60s 负缓存，不再每帧消耗预算。
          site._pathFailCount = (site._pathFailCount || 0) + 1;
          if (site._pathFailCount >= 3) site._pathRetryAt = this._simClock + 60;
          continue;
        }
        site._pathFailCount = 0;
        site._pathRetryAt = 0;
        const st = samplePolylineAt(path, 0, false);
        this.matStock -= site.matRequired;
        site.haulerDispatched = true;
        this.buildHaulers.push({
          id: `bld_${Math.floor(this._simClock * 100)}_${this.buildHaulers.length}`,
          siteId: site.id,
          path, dist: 0, dir: 1,
          x: st.x, y: st.y, angle: st.angle, onRoad: st.onRoad,
          cargo: site.matRequired,
          isMedieval: this.isMedievalEra,
        });
      }

      const bldSpeedMps = this.isMedievalEra ? 115 : 220;
      for (let i = this.buildHaulers.length - 1; i >= 0; i--) {
        const h = this.buildHaulers[i];
        h.isMedieval = this.isMedievalEra;
        if (!h.path) { this.buildHaulers.splice(i, 1); continue; }
        h.dist += (h.onRoad ? bldSpeedMps : bldSpeedMps * 0.5) * dt;
        if (h.dist >= h.path.totalLen) {
          if (h.dir === 1) {
            h.dist = 0; h.dir = -1;
            this.totalMatDelivered += h.cargo;
            const site = h.siteId ? this.activeBuildSites.find((st) => st.id === h.siteId) : null;
            if (site) {
              site.matDelivered += h.cargo;
              if (site.matDelivered >= site.matRequired - 0.01) site.matReady = true;
              site.haulerDispatched = false;
            } else {
              this.deliveredRoadMat = Math.min(240, this.deliveredRoadMat + h.cargo);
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

      // 4. BUG-19 专属：工厂二级产物多点超市配货车队（工厂 → 超市1 → 超市2 → 返厂，绝不去住宅区！）
      // P1-3：不再用 connected 硬门控；由 _dispatchMultiStopGoodsTruck 内部寻路兜底，失败原因写到 goodsFailReason 供 HUD 显示。
      this._goodsDispatchCooldown -= dt;
      if (this._goodsDispatchCooldown <= 0) {
        this._dispatchMultiStopGoodsTruck(sim);
        this._goodsDispatchCooldown = 1.6;
      }
      const goodsSpeedMps = this.isMedievalEra ? 60 : 145;
      for (let i = this.goodsDistHaulers.length - 1; i >= 0; i--) {
        const g = this.goodsDistHaulers[i];
        g.isMedieval = this.isMedievalEra;
        if (!g.path) { this.goodsDistHaulers.splice(i, 1); continue; }
        g.dist += (g.onRoad ? goodsSpeedMps : goodsSpeedMps * 0.5) * dt;
        if (g.dist >= g.path.totalLen) {
          if (g.returningToDepot) {
            this.goodsDistHaulers.splice(i, 1);
            continue;
          }
          // 抵达当前超市卸货一份二级产物
          const drop = Math.min(g.cargoLeft, 3.5);
          g.cargoLeft -= drop;
          this.totalGoodsDelivered += drop;
          this.totalSupermarketsServed++;
          g.stopIdx++;
          if (g.stopIdx < g.stops.length && g.cargoLeft > 0.5) {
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

      // 5. 粉色施工小圆点派单与沿路步行
      const graph = this._getRoadGraph(sim);
      const maxWorkersPerSite = this.isMedievalEra ? 2 : 3;
      const maxTotalWorkers = this.isMedievalEra ? 36 : 72;
      for (const site of this.activeBuildSites) {
        if (!site.matReady) continue;
        let assigned = 0;
        for (const w of this.builderWorkers) {
          if (w.siteId === site.id) assigned++;
        }
        while (assigned < maxWorkersPerSite) {
          let idleW = null, bestD = Infinity;
          for (const w of this.builderWorkers) {
            if (w.state === 'idle') {
              const d = Math.hypot(w.x - site.ax, w.y - site.ay);
              if (d < bestD) { bestD = d; idleW = w; }
            }
          }
          let assignedThisTurn = false;
          if (idleW) {
            const p = this._findHybridPath(sim, idleW.x, idleW.y, site.ax, site.ay);
            if (p) {
              idleW.siteId = site.id;
              idleW.state = 'walking';
              idleW.path = p;
              idleW.dist = 0;
              idleW.slotIdx = assigned;
              assigned++;
              assignedThisTurn = true;
            }
          }
          if (!assignedThisTurn && this.builderWorkers.length < maxTotalWorkers) {
            let spawnX = site.ax, spawnY = site.ay;
            if (graph.nodes.length > 4) {
              const near = this._nearestRoadNode(graph, site.ax, site.ay, 220);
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
            let path = this._findHybridPath(sim, spawnX, spawnY, site.ax, site.ay);
            if (!path) {
              // 兜底：若 3 跳外节点跨水不可达，改从紧贴工地的非天险路端直接步行进场，绝不让工地永久 0 人卡死！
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

      const walkSpeedMps = this.isMedievalEra ? 42 : 58;
      const siteWorkersArrived = new Map();
      for (const w of this.builderWorkers) {
        if (w.state === 'idle') continue;
        const site = this.activeBuildSites.find((st) => st.id === w.siteId);
        if (!site) { w.siteId = null; w.state = 'idle'; continue; }
        if (w.state === 'walking') {
          if (!w.path) {
            w.state = 'working';
          } else {
            w.dist += (w.onRoad ? walkSpeedMps : walkSpeedMps * 0.5) * dt;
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

      // 6. 结算真实建造时间（含道路工地与 v9.66.0 中世纪围墙蓝图工地）
      for (let i = this.activeBuildSites.length - 1; i >= 0; i--) {
        const site = this.activeBuildSites[i];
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
            for (const w of this.builderWorkers) {
              if (w.siteId === site.id) { w.siteId = null; w.state = 'idle'; }
            }
            this.activeBuildSites.splice(i, 1);
          }
          continue;
        }
        const s = site.seg;
        if (!s || s.state === 'built' || s.state === 'cancelled' || (s.a && s.a._pruned) || (s.b && s.b._pruned)) {
          this._dropBuildSite(site, 'segment-gone');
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
          this._lastSiteProgressMonth = sim.totalMonths || 0;
          this.totalSegsBuiltByMat++;
          for (const w of this.builderWorkers) {
            if (w.siteId === site.id) { w.siteId = null; w.state = 'idle'; }
          }
          this.activeBuildSites.splice(i, 1);
        }
      }

      if (this.builderWorkers.length > 24) {
        let idleCount = 0;
        for (let i = this.builderWorkers.length - 1; i >= 0; i--) {
          if (this.builderWorkers[i].state === 'idle') {
            idleCount++;
            if (idleCount > 12) this.builderWorkers.splice(i, 1);
          }
        }
      }
    }

    syncFromSim(sim) {
      if (!this.enabled || !sim) return;
      const stId = (sim.timeline && sim.timeline.current) ? sim.timeline.current.id : (sim.isMedieval ? 'T01' : 'T07');
      const isMed = Boolean(sim.isMedieval);
      const hasRealHw = !isMed && Boolean(sim.timedHighways && sim.timedHighways.length > 0);
      const hasRealRail = !isMed && Boolean(sim.railNet && sim.railNet.stations && sim.railNet.stations.length > 0);

      let targetPhase = 1;
      if (isMed) targetPhase = (stId === 'T04' || stId === 'T05') ? 2 : 1;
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
        } else if (needRelocate) {
          this.relocatedOldSite = {
            cx: this.cx, cy: this.cy, width: this.width, height: this.height,
            corners: this.corners.slice(),
            relocatedMonth: sim.totalMonths || 0,
          };
          this._findFactorySite(sim, false);
          this._relocatedToSuburb = true;
          this._corridorInjected = false;
          this.rawHaulers = [];
          this.buildHaulers = [];
          this.goodsDistHaulers = [];
          // 工厂换址后旧工地地址已失效：整批取消并复位 _buildSiteQueued，交给新工厂重新排工地。
          this.cancelAllBuildSites('factory-relocate');
          this._connectedCacheTick = -1;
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
        this._purgeIntrudingCityRoads(sim);
        this._rebuildEdgePins();
        this._registerPinsToNativeCityRoads(sim);
      }

      if (this.active && !this.isMedievalEra) {
        if (this.phase >= 4 && !this._railSubmitted) this._registerStationToNativeRailNet(sim);
        if (this.phase >= 5 && !this._highwaySubmitted) this._registerPinToNativeHighwayNet(sim);
      }

      if (this.active) {
        this._syncPlayerAgentInternalPlan();
        this._purgeIntrudingCityRoads(sim);
        if (!sim._fastOneShot) {
          this._ensureResourceTownCrossroads(sim);
        }
      }
    }

    _drawOrangeVehicle(ctx, sp, angle, isMedieval, isLoaded, isDelivery, z) {
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(angle);

      const wPx = Math.max(2.2, 1.9 * z);
      const lPx = Math.max(4.0, (isMedieval ? 4.2 : 4.6) * z);

      if (isMedieval) {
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
      const isRoadView = Boolean(renderer.trafficBlueprintMode);

      ctx.save();

      if (this.relocatedOldSite && this.relocatedOldSite.corners && this.relocatedOldSite.corners.length === 4) {
        const oc = this.relocatedOldSite.corners.map((c) => renderer.worldToScreen(c.x, c.y));
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(oc[0].x, oc[0].y);
        for (let i = 1; i < 4; i++) ctx.lineTo(oc[i].x, oc[i].y);
        ctx.closePath();
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.45)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }

      const sc = this.corners.map((c) => renderer.worldToScreen(c.x, c.y));
      ctx.beginPath();
      ctx.moveTo(sc[0].x, sc[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(sc[i].x, sc[i].y);
      ctx.closePath();
      ctx.fillStyle = this.isMedievalEra ? 'rgba(217, 119, 6, 0.36)' : (isRoadView ? 'rgba(249, 115, 22, 0.30)' : 'rgba(249, 115, 22, 0.38)');
      ctx.fill();
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = Math.max(2.0, 4.0 * z);
      ctx.stroke();

      // 1b. PLAYER_AGENT 独立权限：绘制工业区内部蓝图/在建/已建厂房（CITY_AI 无权进入此区域）
      for (const b of (this.playerAgent && this.playerAgent.internalBuildings) || []) {
        const c0 = this._localToWorld(b.lx - b.w * 0.5, b.ly - b.h * 0.5);
        const c1 = this._localToWorld(b.lx + b.w * 0.5, b.ly - b.h * 0.5);
        const c2 = this._localToWorld(b.lx + b.w * 0.5, b.ly + b.h * 0.5);
        const c3 = this._localToWorld(b.lx - b.w * 0.5, b.ly + b.h * 0.5);
        const pts = [c0, c1, c2, c3].map((p) => renderer.worldToScreen(p.x, p.y));
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < 4; k++) ctx.lineTo(pts[k].x, pts[k].y);
        ctx.closePath();
        if (b.state === 'built') {
          ctx.fillStyle = this.isMedievalEra ? 'rgba(180, 83, 9, 0.72)' : 'rgba(234, 88, 12, 0.72)';
          ctx.strokeStyle = '#ffedd5';
          ctx.lineWidth = Math.max(1.0, 1.5 * z);
          ctx.fill();
          ctx.stroke();
        } else if (b.state === 'constructing') {
          ctx.fillStyle = `rgba(251, 146, 60, ${(0.22 + 0.45 * b.progress).toFixed(2)})`;
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = Math.max(1.0, 1.6 * z);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = 'rgba(254, 215, 170, 0.75)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
        ctx.restore();
      }

      for (const pin of this.roadPins) {
        const sp = renderer.worldToScreen(pin.x, pin.y);
        const r = Math.max(3.4, Math.min(8.5, 12 * z));
        ctx.fillStyle = this.isMedievalEra ? '#d97706' : '#f59e0b';
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.4;
        ctx.fillRect(sp.x - r, sp.y - r, r * 2, r * 2);
        ctx.strokeRect(sp.x - r, sp.y - r, r * 2, r * 2);
      }
      if (this.highwayPin) {
        const sp = renderer.worldToScreen(this.highwayPin.x, this.highwayPin.y);
        const r = Math.max(4.0, Math.min(9.0, 14 * z));
        ctx.fillStyle = '#38bdf8'; ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.4;
        ctx.fillRect(sp.x - r, sp.y - r, r * 2, r * 2);
        ctx.strokeRect(sp.x - r, sp.y - r, r * 2, r * 2);
      }

      for (const site of this.activeBuildSites) {
        const sa = renderer.worldToScreen(site.ax, site.ay);
        const sb = renderer.worldToScreen(site.bx, site.by);
        const sm = renderer.worldToScreen(site.mx, site.my);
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

        if (!site.isWallSite && site.progress > 0.01) {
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
        this._drawOrangeVehicle(ctx, sp, h.angle || 0, h.isMedieval, h.dir === 1, false, z);
      }
      for (const h of this.buildHaulers) {
        const sp = renderer.worldToScreen(h.x, h.y);
        this._drawOrangeVehicle(ctx, sp, h.angle || 0, h.isMedieval, h.dir === 1, true, z);
      }
      for (const g of this.goodsDistHaulers) {
        const sp = renderer.worldToScreen(g.x, g.y);
        this._drawOrangeVehicle(ctx, sp, g.angle || 0, g.isMedieval, !g.returningToDepot, true, z);
      }

      for (const w of this.builderWorkers) {
        if (w.state === 'idle') continue;
        const sp = renderer.worldToScreen(w.x, w.y);
        this._drawPinkWorker(ctx, sp, w.state === 'working', w.phaseOffset || 0, z);
      }

      const spMid = renderer.worldToScreen(this.cx, this.cy);
      const locTag = this._relocatedToSuburb ? `远郊 ${(this.distToMainM / 1000).toFixed(1)}km(已外迁)` : `近郊 ${(this.distToMainM / 1000).toFixed(1)}km`;
      const activeWorkers = this.builderWorkers.filter((w) => w.state !== 'idle').length;
      const vehLbl = this.isMedievalEra ? '橙色马车' : '橙色卡车';
      const totalVeh = this.rawHaulers.length + this.buildHaulers.length + this.goodsDistHaulers.length;
      const lbl = `🏭 组装工业区 [${locTag}] · 建材:${Math.round(this.matStock)} · ${vehLbl}:${totalVeh}(配货:${this.goodsDistHaulers.length}) · 粉色施工:${activeWorkers}人 · 工地:${this.activeBuildSites.length}`;
      ctx.font = 'bold 11.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      const tw = ctx.measureText ? ctx.measureText(lbl).width : 420;
      const bx = spMid.x - tw * 0.5 - 8;
      const by = spMid.y - Math.max(24, this.height * 0.5 * z + 24);
      ctx.fillStyle = 'rgba(124, 45, 18, 0.94)';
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
