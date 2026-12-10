/**
 * @file planning/urban_traffic_lab.js
 * @description v9.43.0 真实分区实体（ZoneEntity）+ 完整连续往返行程（TripAgent）+ 完整拥堵引擎（LTM 3跳倒灌 + 容量骤降 + 天际线纯道路热力图）。
 * 彻底根治 v9.42.2“20米短路段独立传送带凭空消失重演”缺陷：
 * 1. ZoneEntity 分区实体类：从 zoningMap 实例化每个住宅/CBD/商业/工业/车站/港口片区，明确 residents、carOwners、jobs、cargoSupply/cargoDemand。
 * 2. ZoneTripRoute 完整连续路径：后台分帧 MSA/Dijkstra 为每对主要 OD 保存完整的连续多路段路径 goEdges[] 与返程 backEdges[]（跨越数十至数百段路）。
 * 3. TripAgent 真实往返实体池：每辆绿小车、橙工业车/马车与粉色行人均绑定真实 homeZone ↔ workZone，沿完整路径连续行驶（going → staying → returning → resting），绝不在路口或短路段中途凭空消失！
 * 4. 完整拥堵引擎：路口冲突折减 + 3跳无自激 LTM 上游倒灌 + 容量骤降滞回 + 倍速自适应昼夜波浪 + Top 3 瓶颈诊断雷达 + 天际线同款纯道路贴合四色热力图。
 * @version 9.43.0
 */
(function () {
  function hash01(a, b) {
    let x = ((a * 374761393) ^ (b * 668265263)) | 0;
    x = Math.imul(x ^ (x >>> 13), 1274126177);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  }

  // [OPEN-15] 零对象分配 TypedArray 最小堆（消除 MSA Dijkstra 百万次 {k,v} GC 抖动！）
  class MinHeap {
    constructor(cap = 4096) {
      this._k = new Float64Array(cap);
      this._v = new Int32Array(cap);
      this._n = 0;
      this._popRes = { k: 0, v: 0 };
    }
    get size() { return this._n; }
    clear() { this._n = 0; }
    _grow() {
      const nc = this._k.length << 1;
      const nk = new Float64Array(nc);
      const nv = new Int32Array(nc);
      nk.set(this._k);
      nv.set(this._v);
      this._k = nk;
      this._v = nv;
    }
    push(k, v) {
      if (this._n >= this._k.length) this._grow();
      let i = this._n++;
      const kk = this._k, vv = this._v;
      kk[i] = k;
      vv[i] = v;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (kk[p] <= kk[i]) break;
        const tk = kk[p]; kk[p] = kk[i]; kk[i] = tk;
        const tv = vv[p]; vv[p] = vv[i]; vv[i] = tv;
        i = p;
      }
    }
    pop() {
      if (!this._n) return null;
      const kk = this._k, vv = this._v;
      const topK = kk[0], topV = vv[0];
      const n = --this._n;
      if (n > 0) {
        kk[0] = kk[n];
        vv[0] = vv[n];
        let i = 0;
        while (true) {
          let l = (i << 1) + 1, r = l + 1, s = i;
          if (l < n && kk[l] < kk[s]) s = l;
          if (r < n && kk[r] < kk[s]) s = r;
          if (s === i) break;
          const tk = kk[s]; kk[s] = kk[i]; kk[i] = tk;
          const tv = vv[s]; vv[s] = vv[i]; vv[i] = tv;
          i = s;
        }
      }
      this._popRes.k = topK;
      this._popRes.v = topV;
      return this._popRes;
    }
  }

  // OPEN-36 / RL41: 双轨解耦 —— 1× 严格采用 1:1 真实物理移速（单位 m/s，乘以 dtEntitySec = dt * sp，绝不乘 120× 星球天压缩比）
  const TIER_SPEC = {
    highway:  { cap: 920,  v0: 27.78, lanes: 2, laneOff: 6.5,  pedAllow: false }, // 100 km/h 高速
    major:    { cap: 520,  v0: 16.67, lanes: 2, laneOff: 4.5,  pedAllow: true  }, // 60 km/h 普通主干
    arterial: { cap: 290,  v0: 16.67, lanes: 1, laneOff: 3.0,  pedAllow: true  }, // 60 km/h 普通次干
    minor:    { cap: 135,  v0: 13.89, lanes: 1, laneOff: 2.0,  pedAllow: true  }, // 50 km/h 支路
    medieval: { cap: 130,  v0: 3.889, lanes: 1, laneOff: 2.0,  pedAllow: true  }, // 14 km/h 马车
  };

  /**
   * 明确的功能区实体类（ZoneEntity）：记录真实居住人口、有车人口、岗位需求、货运供需与路网接入点
   */
  class ZoneEntity {
    constructor(opts) {
      this.id = opts.id;
      this.uid = opts.uid || (opts.id + 1); // 终身空间锚定 UID，路网扩建绝不漂移
      this.name = opts.name || '片区';
      this.kind = opts.kind; // 'res' | 'cbd' | 'comm' | 'ind' | 'rail_hub'
      this.zoneId = opts.zoneId || 0;
      this.x = opts.x;
      this.y = opts.y;
      this.nodeId = opts.nodeId;
      this.areaKm2 = opts.areaKm2 || 0.12;
      this.weight = opts.weight || 1.0;
      this.residents = opts.residents || 0;
      this.carOwners = opts.carOwners || 0;
      this.jobs = opts.jobs || 0;
      this.cargoSupply = opts.cargoSupply || 0;
      this.cargoDemand = opts.cargoDemand || 0;
    }
  }

  /**
   * 独立世界坐标路段快照：让 TripAgent 完全与后台 this.edges 解耦，路网重算/跨时代绝不瞬移！
   */
  function reverseWorldSegs(segs) {
    const out = [];
    for (let i = segs.length - 1; i >= 0; i--) {
      const s = segs[i];
      out.push({
        ax: s.bx, ay: s.by, bx: s.ax, by: s.ay,
        len: s.len, dx: -s.dx, dy: -s.dy,
        speed: s.speed, vc: s.vc, tier: s.tier, edgeId: s.edgeId,
      });
    }
    return out;
  }

  function buildWorldSegsFromEdges(edges, edgeIds, mode) {
    const segs = [];
    if (!edges || !edgeIds || !edgeIds.length) return segs;
    for (let i = 0; i < edgeIds.length; i++) {
      const eid = edgeIds[i];
      const e = edges[eid];
      if (!e) continue;
      const off = mode === 'ped'
        ? (e.laneOff + 3.2)
        : (mode === 'truck' ? (e.lanes >= 2 ? e.laneOff * 1.25 : e.laneOff) : (e.lanes >= 2 ? e.laneOff * 0.65 : e.laneOff));
      const ax = e.ax + e.nx * off;
      const ay = e.ay + e.ny * off;
      const bx = e.bx + e.nx * off;
      const by = e.by + e.ny * off;
      const len = Math.max(1, Math.hypot(bx - ax, by - ay));
      // OPEN-27 / RL35: 首尾连续校验！路口法线偏移产生的小错位(<=32m)自动插补平滑转角段，杜绝跳路瞬移；>32m非法断口直接截断
      if (segs.length > 0) {
        const prev = segs[segs.length - 1];
        const gap = Math.hypot(ax - prev.bx, ay - prev.by);
        if (gap > 32) {
          break;
        }
        if (gap > 0.05) {
          segs.push({
            ax: prev.bx, ay: prev.by, bx: ax, by: ay,
            len: gap,
            dx: (ax - prev.bx) / gap,
            dy: (ay - prev.by) / gap,
            speed: Math.min(prev.speed || 8, e.speed || 8),
            vc: prev.vc || 0,
            tier: prev.tier || 'minor',
            edgeId: prev.edgeId,
          });
        }
      }
      segs.push({
        ax, ay, bx, by, len,
        dx: (bx - ax) / len,
        dy: (by - ay) / len,
        speed: e.speed || 8,
        vc: (e.effVC !== undefined ? e.effVC : (e.vc || 0)),
        tier: e.tier || 'minor',
        edgeId: eid,
      });
    }
    return segs;
  }

  /**
   * 真实连续往返行程个体（TripAgent v9.45.0）：
   * - 拥有终身单调自增 id，绝不跨时代变种或被覆盖；
   * - 自带独立世界坐标路段快照 activeSegs[]，后台路网更新时原地平滑跑完当前行程，0 瞬移！
   */
  /**
   * 真实全量市民实体（Citizen / TripAgent v9.46.0）：
   * - 城市有 5,000 人就真实建档 5,000 个独立市民（终身 UID #1 ~ #5000），绝不拿 500 个固定圆点反复循环！
   * - 完整作息状态机：at_home(居家休息 40~88s) → going(出门通勤) → at_work(进入工作场所上班 45~96s) → returning(下班回家)
   * - 任意时刻约 85~88% 市民在住宅/工作场所室内活动（零渲染零寻路开销），约 12~15% 不同真实市民轮流在道路上通行！
   */
  class TripAgent {
    constructor(id, mode, route, edges, initPhase01, isMedievalSpawn = false, startIndoorsOnly = false) {
      this.id = id;
      this.mode = mode; // 'ped' | 'car' | 'truck'
      this.isMedievalCart = Boolean(mode === 'truck' && isMedievalSpawn);
      this.upgradeOnArrival = false;
      this.retireOnArrival = false;
      this.route = route;
      this.homeZone = {
        uid: route.fromZone.uid, name: route.fromZone.name, kind: route.fromZone.kind,
        x: route.fromZone.x, y: route.fromZone.y,
        residents: route.fromZone.residents || 0, jobs: route.fromZone.jobs || 0,
      };
      this.workZone = {
        uid: route.toZone.uid, name: route.toZone.name, kind: route.toZone.kind,
        x: route.toZone.x, y: route.toZone.y,
        residents: route.toZone.residents || 0, jobs: route.toZone.jobs || 0,
      };
      this.goSegs = null;
      this.backSegs = null;
      this.activeSegs = null;
      this.edgeIdx = 0;
      this.sOnEdge = 0;
      this.tripsCompleted = 0;

      // 真实作息比例：43% 在家休息 (at_home)、7% 去程在途 (going)、43% 在公司上班 (at_work)、7% 返程在途 (returning)
      // v9.48.0 彻底废除个人倒计时与唤醒时间戳！进楼即归入室内池不再遍历，出门完全由 O(1) 随机抽调决定
      if (startIndoorsOnly) {
        this.state = initPhase01 < 0.5 ? 'at_home' : 'at_work';
        this.x = this.state === 'at_home' ? this.homeZone.x : this.workZone.x;
        this.y = this.state === 'at_home' ? this.homeZone.y : this.workZone.y;
      } else if (initPhase01 < 0.44) {
        this.state = 'at_home';
        this.x = this.homeZone.x;
        this.y = this.homeZone.y;
      } else if (initPhase01 < 0.50) {
        this.state = 'going';
        this._materializeSegs(edges, route, mode);
        const frac = (initPhase01 - 0.44) / 0.06;
        this.activeSegs = this.goSegs;
        this.edgeIdx = Math.min(Math.max(0, this.activeSegs.length - 1), Math.floor(Math.max(0, Math.min(0.99, frac)) * this.activeSegs.length));
        const s0 = this.activeSegs[this.edgeIdx];
        this.x = s0 ? s0.ax : this.homeZone.x;
        this.y = s0 ? s0.ay : this.homeZone.y;
      } else if (initPhase01 < 0.94) {
        this.state = 'at_work';
        this.x = this.workZone.x;
        this.y = this.workZone.y;
      } else {
        this.state = 'returning';
        this._materializeSegs(edges, route, mode);
        const frac = (initPhase01 - 0.93) / 0.07;
        this.activeSegs = this.backSegs;
        this.edgeIdx = Math.min(Math.max(0, this.activeSegs.length - 1), Math.floor(Math.max(0, Math.min(0.99, frac)) * this.activeSegs.length));
        const s0 = this.activeSegs[this.edgeIdx];
        this.x = s0 ? s0.ax : this.workZone.x;
        this.y = s0 ? s0.ay : this.workZone.y;
      }
    }

    _materializeSegs(edges, route, mode) {
      const goSegs = buildWorldSegsFromEdges(edges, route.goEdges, mode);
      let backSegs = buildWorldSegsFromEdges(edges, route.backEdges, mode);
      if (goSegs.length >= 2) {
        const gEnd = goSegs[goSegs.length - 1];
        const bStart = backSegs[0];
        const bEnd = backSegs[backSegs.length - 1];
        const gStart = goSegs[0];
        if (!bStart || Math.hypot(bStart.ax - gEnd.bx, bStart.ay - gEnd.by) > 35 || Math.hypot(bEnd.bx - gStart.ax, bEnd.by - gStart.ay) > 35) {
          backSegs = reverseWorldSegs(goSegs);
        }
      }
      this.goSegs = goSegs;
      this.backSegs = backSegs;
    }
  }

  class PortalPathPipeline {
    constructor(maxPerFrame = 6, cacheCap = 128, ttlSec = 15) {
      this.maxPerFrame = maxPerFrame;
      this.cacheCap = cacheCap;
      this.ttlSec = ttlSec;
      this.queue = [];
      this.inflight = new Map();
      this.shortCache = new Map();
      this.stats = { totalReq: 0, cacheHits: 0, coalesced: 0, computed: 0, lastFrameMs: 0, queueLen: 0 };
    }
    clear() { this.queue = []; this.inflight.clear(); this.shortCache.clear(); }
    request(startPortal, endPortal, graphVer, nowSec, onResult) {
      this.stats.totalReq++;
      const key = `${startPortal}_${endPortal}`;
      const cached = this.shortCache.get(key);
      if (cached && cached.ver === graphVer && (nowSec - cached.ts) <= this.ttlSec) {
        this.stats.cacheHits++;
        this.shortCache.delete(key);
        this.shortCache.set(key, cached);
        if (onResult) onResult(cached.path);
        return;
      }
      const waiters = this.inflight.get(key);
      if (waiters) {
        this.stats.coalesced++;
        if (onResult) waiters.push(onResult);
        return;
      }
      this.inflight.set(key, onResult ? [onResult] : []);
      this.queue.push({ key, startPortal, endPortal, graphVer, nowSec });
      this.stats.queueLen = this.queue.length;
    }
    pump(nodes, edges, compId, nowSec) {
      const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      let done = 0;
      while (this.queue.length && done < this.maxPerFrame) {
        const req = this.queue.shift();
        const waiters = this.inflight.get(req.key) || [];
        this.inflight.delete(req.key);
        let path = null;
        if (nodes[req.startPortal] && nodes[req.endPortal] && compId && compId[req.startPortal] === compId[req.endPortal]) {
          path = this._runAStar(nodes, edges, req.startPortal, req.endPortal);
        }
        this.stats.computed++;
        if (this.shortCache.size >= this.cacheCap) {
          const oldest = this.shortCache.keys().next().value;
          if (oldest !== undefined) this.shortCache.delete(oldest);
        }
        this.shortCache.set(req.key, { path, ts: nowSec, ver: req.graphVer });
        for (let i = 0; i < waiters.length; i++) waiters[i](path);
        done++;
      }
      this.stats.queueLen = this.queue.length;
      this.stats.lastFrameMs = +(((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - t0).toFixed(2);
    }
    _runAStar(nodes, edges, src, dst) {
      const n = nodes.length;
      if (src === dst) return [];
      const dstX = nodes[dst].x, dstY = nodes[dst].y;
      const gScore = new Float64Array(n);
      const prev = new Int32Array(n);
      gScore.fill(1e12);
      prev.fill(-1);
      gScore[src] = 0;
      const heap = new MinHeap();
      heap.push(Math.hypot(dstX - nodes[src].x, dstY - nodes[src].y) / 25.0, src);
      let pops = 0;
      while (heap.size && pops < 24000) {
        const cur = heap.pop();
        pops++;
        const u = cur.v;
        if (u === dst) break;
        const outs = nodes[u].out;
        for (let i = 0; i < outs.length; i++) {
          const e = edges[outs[i]];
          const ng = gScore[u] + e.tCur;
          if (ng < gScore[e.v]) {
            gScore[e.v] = ng;
            prev[e.v] = outs[i];
            heap.push(ng + Math.hypot(dstX - nodes[e.v].x, dstY - nodes[e.v].y) / 25.0, e.v);
          }
        }
      }
      if (prev[dst] < 0) return null;
      const edgeIds = [];
      let cur = dst, guard = 0;
      while (cur !== src && cur >= 0 && guard < 1800) {
        const eid = prev[cur];
        if (eid < 0) break;
        edgeIds.push(eid);
        cur = edges[eid].u;
        guard++;
      }
      edgeIds.reverse();
      return edgeIds;
    }
  }

  class UrbanTrafficLab {
    constructor() {
      this.enabled = true;
      this.showCongestionMap = false;

      // Active front-buffer graph & explicit ZoneEntity list
      this.nodes = [];
      this.edges = [];
      this.compId = null;
      this.zones = [];       // ZoneEntity[] (alias: tazList)
      this.tazList = this.zones;
      this.odPairs = [];
      this.tripRoutes = [];  // Complete multi-segment ZoneTripRoute[] { fromZone, toZone, goEdges[], backEdges[], carFlow, truckFlow, pedFlow }
      /**
       * =========================================================================
       * v9.48.0 严格 O(1) 无倒计时按需随机抽取式市民调度（零遍历！零计时器！）
       * =========================================================================
       * 1. 为什么连 64 组分片扫描（O(N/64)）也要彻底废除：
       *    - 只要还在遍历室内市民（哪怕每帧只扫 1/64），复杂度依然随总人口 N 线性增长；百万人口时仍需每帧扫 1.6 万人。
       *    - 市民抵达建筑进楼后，系统根本不需要追踪他“还剩几秒下班”，直接释放路径与道路实体、归入室内池彻底不管。
       * 2. O(1) 平铺室内池（atHomePool / atWorkPool）+ 按需随机抽调：
       *    - `atHomePool[]` 与 `atWorkPool[]` 存放全部在楼内的实名市民，**永不遍历**（每帧扫描数恒为 0！）；
       *    - 当道路在途池 `tripAgents.length < targetOnRoad` 时，每帧直接随机取下标 `idx = (rand * pool.length) | 0`，
       *      用 O(1) swap-remove 抽调 K ≤ 6 位真实市民出门上路（结合昼夜时段偏向：早高峰多抽 atHomePool，晚高峰多抽 atWorkPool）；
       *    - 无论总人口是 5 千、3 万还是双星 100 万，每帧室内调度耗时恒定为 **O(1) 常数级**！
       * =========================================================================
       */
      this.citizens = [];     // 全量实名市民总表（单城支持 1.5 万～3 万人，双星预留 100 万）
      this.atHomePool = [];   // 居家休息室内池（永不遍历，仅 O(1) 随机 swap-remove 抽调）
      this.atWorkPool = [];   // 建筑上班室内池（永不遍历，仅 O(1) 随机 swap-remove 抽调）
      this.tripAgents = [];   // 当前真正在道路上通行的活跃实跑池
      this._randState = 20261206;
      this._nextAgentUid = 1;
      this._nextZoneUid = 1;
      this.tazTimeMatrix = null;
      this._graphVersion = 1;

      // Shadow back-buffer for zero-blink rebuilds
      this._shadow = null;
      this._msaDirty = true;
      this._lastBuiltSegs = -1;
      this._lastHwCount = -1;
      this._lastEraFlag = null;
      this._lastRebuildTime = 0;

      // Async rate-limited queue & 64-agent Pinned Pool
      this.pipeline = new PortalPathPipeline(6, 128, 15);
      this.pinnedAgents = [];

      // Clocks & speed-adaptive diurnal wave
      this._simClock = 0;
      this._realClock = 0;
      this._dtTraffic = 0.032;
      this._speedMult = 1;
      this._waveAmp = 0.25;
      this._waveMult = 1.0;
      this.topBottlenecks = [];

      // v9.44.0 Cities: Skylines 风格点击查看车辆/行人目的地与完整路线 + 手机端磁吸拾取
      this.frozen = false;
      this.selectedAgentId = null;
      this.selectedAgent = null;
      this.nearbyCandidates = [];
      this.nearbyIdx = 0;
      this.followSelected = false;
      this._tapRipple = null;

      this.stats = {
        population: 0,
        totalJobs: 0,
        carOwnershipPct: 0,
        tazCount: 0,
        edgeCount: 0,
        routeCount: 0,
        totalAgents: 0,
        rosterCount: 0,
        atHomeCount: 0,
        atWorkCount: 0,
        onRoadCount: 0,
        uniqueCommuters: 0,
        bucketCursor: 0,
        bucketScanned: 0,
        lastStepMs: 0,
        avgVC: 0,
        congestedEdges: 0,
        spillbackEdges: 0,
        capDroppedEdges: 0,
        activePeds: 0,
        activeCars: 0,
        activeTrucks: 0,
        activeTrains: 0,
        activeShips: 0,
        lodLevel: 1,
        lodLabel: 'LOD1 中景·车流抽稀',
        hasHighways: false,
        isMedieval: true,
        msaDone: false,
        pinnedCount: 0,
        tazMatrixBytes: 0,
        waveMult: 1.0,
        bottleneckCount: 0,
      };
    }

    clear() {
      this.nodes = [];
      this.edges = [];
      this.compId = null;
      this.zones = [];
      this.tazList = this.zones;
      this.odPairs = [];
      this.tripRoutes = [];
      this.citizens = [];
      this.atHomePool = [];
      this.atWorkPool = [];
      this.tripAgents = [];
      this._nextAgentUid = 1;
      this._nextZoneUid = 1;
      this.tazTimeMatrix = null;
      this._shadow = null;
      this.pipeline.clear();
      this.pinnedAgents = [];
      this.topBottlenecks = [];
      this.selectedAgentId = null;
      this.selectedAgent = null;
      this.nearbyCandidates = [];
      this.nearbyIdx = 0;
      this.followSelected = false;
      this._tapRipple = null;
      this._msaDirty = true;
      this._lastBuiltSegs = -1;
      this._lastHwCount = -1;
      this._lastEraFlag = null;
      this._graphVersion++;
    }

    markDirty() {
      this._msaDirty = true;
      this._graphVersion++;
    }

    _computePopulationAndCarRate(sim) {
      const built = (sim.stats && sim.stats.builtSegs) || 0;
      const isMed = Boolean(sim.isMedieval);
      const hwCnt = (sim.timedHighways && sim.timedHighways.length) || 0;
      const p1Cnt = (sim.subcenters || []).filter((s) => s.level === 1).length;
      const p2Cnt = (sim.subcenters || []).filter((s) => s.level === 2).length;
      const tech = sim.tech;
      const econ = sim.economy;

      let housingPop = 0;
      let carRate = 0;
      if (isMed) {
        const wallBonus = (sim.medievalWall && sim.medievalWall.builtSides >= (sim.medievalWall.verts || []).length) ? 320 : 0;
        housingPop = Math.round(180 + Math.min(2200, built * 1.15) + wallBonus);
        carRate = 0;
      } else {
        const baseUrban = 2200 + Math.min(7200, built * 1.45);
        const centerPop = p1Cnt * 3800 + p2Cnt * 780;
        const hwPop = Math.min(2400, hwCnt * 22);
        housingPop = Math.round(Math.min(28000, baseUrban + centerPop + hwPop));
        // [Antigravity01] 私家车严格受科技「内燃机与现代汽车重卡 (e3_mine2)」+ 装配厂实造私家车库存门控，绝不凭空刷车！
        const hasCarTech = Boolean(tech && tech.hasUnlocked('e3_mine2'));
        const craftedCars = (econ && econ.craftedFleet) ? Math.floor(econ.craftedFleet.car || 0) : 0;
        if (hasCarTech && craftedCars > 0) {
          const maxRate = Math.min(0.44, craftedCars / Math.max(400, housingPop * 0.25));
          carRate = Math.max(0.02, maxRate);
        }
      }
      // [Antigravity01] 人口 ↔ 农田/粮仓真实耦合：城市实际人口受农田与粮仓供粮上限 `foodCapPop` 约束！
      const foodCap = (econ && econ.foodCapPop) ? econ.foodCapPop : housingPop;
      const pop = Math.max(140, Math.min(housingPop, foodCap));
      if (econ) econ.population = pop;

      this.stats.population = pop;
      this.stats.housingCap = housingPop;
      this.stats.foodCap = foodCap;
      this.stats.carOwnershipPct = Math.round(carRate * 100);
      this.stats.hasHighways = hwCnt > 0;
      this.stats.isMedieval = isMed;
      return { pop, carRate, hasHw: hwCnt > 0, isMed };
    }

    _startShadowBuild(sim) {
      const field = sim.field;
      const isMed = Boolean(sim.isMedieval);
      const { pop, carRate } = this._computePopulationAndCarRate(sim);
      const SNAP = 10;
      const nodeMap = new Map();
      const nodes = [];
      const edges = [];

      const prevEdgeMap = new Map();
      for (let i = 0; i < this.edges.length; i++) {
        const oe = this.edges[i];
        const k = `${Math.round(oe.ax / 10)}_${Math.round(oe.ay / 10)}_${Math.round(oe.bx / 10)}_${Math.round(oe.by / 10)}`;
        prevEdgeMap.set(k, oe);
      }

      const getNode = (x, y) => {
        const kx = Math.round(x / SNAP), ky = Math.round(y / SNAP);
        const key = ((kx + 16384) * 32768) + (ky + 16384);
        let id = nodeMap.get(key);
        if (id === undefined) {
          id = nodes.length;
          nodes.push({ id, x: kx * SNAP, y: ky * SNAP, out: [] });
          nodeMap.set(key, id);
        }
        return id;
      };

      const damagedSet = new Set();
      if (sim.recon && sim.recon.damagedSegs) {
        for (const d of sim.recon.damagedSegs) {
          if (d && d.seg && d.seg.a && d.seg.b) {
            damagedSet.add(`${Math.round((d.seg.a.x + d.seg.b.x) * 0.5 / 20)}_${Math.round((d.seg.a.y + d.seg.b.y) * 0.5 / 20)}`);
          }
        }
      }

      const edgeDedupe = new Set();
      const addBiEdge = (ax, ay, bx, by, tier) => {
        const len = Math.hypot(bx - ax, by - ay);
        if (len < 6) return;
        const u = getNode(ax, ay), v = getNode(bx, by);
        if (u === v) return;
        const dk = u < v ? `${u}_${v}_${tier}` : `${v}_${u}_${tier}`;
        if (edgeDedupe.has(dk)) return;
        edgeDedupe.add(dk);

        const spec = TIER_SPEC[tier] || TIER_SPEC.minor;
        const isDamaged = damagedSet.has(`${Math.round((ax + bx) * 0.5 / 20)}_${Math.round((ay + by) * 0.5 / 20)}`);
        const effCap = isDamaged ? spec.cap * 0.12 : spec.cap;
        const dx = (bx - ax) / len, dy = (by - ay) / len;

        const makeDir = (id, nu, nv, x0, y0, x1, y1, ddx, ddy) => {
          const pk = `${Math.round(x0 / 10)}_${Math.round(y0 / 10)}_${Math.round(x1 / 10)}_${Math.round(y1 / 10)}`;
          const prev = prevEdgeMap.get(pk);
          const e = {
            id, u: nu, v: nv,
            ax: x0, ay: y0, bx: x1, by: y1, dx: ddx, dy: ddy, nx: -ddy, ny: ddx,
            len, tier, cap: effCap, v0: spec.v0, lanes: spec.lanes, laneOff: spec.laneOff, pedAllow: spec.pedAllow,
            t0: len / spec.v0,
            tCur: prev ? prev.tCur : (len / spec.v0),
            speed: prev ? prev.speed : spec.v0,
            carFlow: prev ? prev.carFlow : 0,
            truckFlow: prev ? prev.truckFlow : 0,
            pedFlow: prev ? prev.pedFlow : 0,
            pcuFlow: prev ? prev.pcuFlow : 0,
            vc: prev ? prev.vc : 0,
            baseVC: prev ? (prev.baseVC || 0) : 0,
            spill: prev ? (prev.spill || 0) : 0,
            effVC: prev ? (prev.effVC || 0) : 0,
            capDropped: prev ? Boolean(prev.capDropped) : false,
            nodePenalty: 0,
          };
          edges.push(e);
          nodes[nu].out.push(id);
        };

        makeDir(edges.length, u, v, ax, ay, bx, by, dx, dy);
        makeDir(edges.length, v, u, bx, by, ax, ay, -dx, -dy);
      };

      const planned = sim.plannedSegments || [];
      let maCount = 0;
      for (let i = 0; i < planned.length; i++) {
        const s = planned[i];
        if (s && s.state === 'built' && (s.tier === 'major' || s.tier === 'arterial')) maCount++;
      }
      const includeMinor = isMed || maCount < 160;
      for (let i = 0; i < planned.length; i++) {
        const s = planned[i];
        if (!s || s.state !== 'built' || !s.a || !s.b) continue;
        if (s.tier === 'minor' && !includeMinor) continue;
        addBiEdge(s.a.x, s.a.y, s.b.x, s.b.y, isMed ? 'medieval' : (s.tier || 'minor'));
      }
      // P1-3：玩家修建的短桩/接入路（sim.playerRoads）此前没有进入交通影子图，导致工厂明明有路却 connected=false、商品车发不出。
      for (const pr of (sim.playerRoads || [])) {
        if (!pr || !pr.pts || pr.pts.length < 2) continue;
        const rTier = pr.tier || (isMed ? 'medieval' : 'minor');
        for (let k = 0; k < pr.pts.length - 1; k++) {
          addBiEdge(pr.pts[k].x, pr.pts[k].y, pr.pts[k + 1].x, pr.pts[k + 1].y, rTier);
        }
      }
      // v9.45.2 补齐中世纪古城归档道路 + 环城林荫大道 + 升级商道：跨入 T06 现代后古城核心路网 100% 保留，绝不让车辆悬空跑在黑底上！
      for (const r of (sim.medievalRoadsArchive || [])) {
        if (!r || !r.pts || r.pts.length < 2) continue;
        const rTier = r.insideWall ? (r.tier === 'major' ? 'major' : 'medieval') : (r.tier || 'major');
        for (let k = 0; k < r.pts.length - 1; k++) {
          addBiEdge(r.pts[k].x, r.pts[k].y, r.pts[k + 1].x, r.pts[k + 1].y, rTier);
        }
      }
      for (const rb of (sim.ringBoulevardRoads || [])) {
        if (!rb || !rb.pts || rb.pts.length < 2) continue;
        for (let k = 0; k < rb.pts.length - 1; k++) {
          addBiEdge(rb.pts[k].x, rb.pts[k].y, rb.pts[k + 1].x, rb.pts[k + 1].y, 'major');
        }
      }
      for (const ut of (sim.upgradedTradeRoads || [])) {
        if (!ut || !ut.pts || ut.pts.length < 2) continue;
        for (let k = 0; k < ut.pts.length - 1; k++) {
          addBiEdge(ut.pts[k].x, ut.pts[k].y, ut.pts[k + 1].x, ut.pts[k + 1].y, 'arterial');
        }
      }
      for (const tr of (sim.tradeRoads || [])) {
        if (!tr || (tr.state && tr.state !== 'built') || !tr.pts) continue;
        for (let k = 0; k < tr.pts.length - 1; k++) {
          addBiEdge(tr.pts[k].x, tr.pts[k].y, tr.pts[k + 1].x, tr.pts[k + 1].y, isMed ? 'medieval' : 'arterial');
        }
      }
      // v9.52.0 工厂区引脚、铁路站与高速联络线已 100% 原生并入 sim.plannedSegments / sim.railNet / sim.timedHighways
      for (const hw of (sim.timedHighways || [])) {
        if (!hw || !hw.pts || hw.pts.length < 2) continue;
        let last = hw.pts[0];
        for (let k = 1; k < hw.pts.length; k++) {
          const cur = hw.pts[k];
          if (Math.hypot(cur.x - last.x, cur.y - last.y) >= 85 || k === hw.pts.length - 1) {
            addBiEdge(last.x, last.y, cur.x, cur.y, 'highway');
            last = cur;
          }
        }
      }

      // Degree-1 junction/ramp stitching (integer spatial key + reuse nGrid for O(1) snapToNode)
      const SCELL = 72;
      const nGrid = new Map();
      for (let i = 0; i < nodes.length; i++) {
        if (!nodes[i].out.length) continue;
        const gx = Math.floor(nodes[i].x / SCELL), gy = Math.floor(nodes[i].y / SCELL);
        const k = ((gx + 8192) << 14) | (gy + 8192);
        let b = nGrid.get(k);
        if (!b) { b = []; nGrid.set(k, b); }
        b.push(i);
      }
      for (let i = 0; i < nodes.length; i++) {
        const nd = nodes[i];
        if (nd.out.length !== 1) continue;
        const gx = Math.floor(nd.x / SCELL), gy = Math.floor(nd.y / SCELL);
        let bestJ = -1, bestD2 = 68 * 68;
        for (let dx = -1; dx <= 1; dx++) {
          const kxHi = (gx + dx + 8192) << 14;
          for (let dy = -1; dy <= 1; dy++) {
            const b = nGrid.get(kxHi | (gy + dy + 8192));
            if (!b) continue;
            for (let m = 0; m < b.length; m++) {
              const j = b[m];
              if (j <= i) continue;
              const o = nodes[j];
              const d2 = (nd.x - o.x) * (nd.x - o.x) + (nd.y - o.y) * (nd.y - o.y);
              if (d2 < bestD2 && d2 > 4) {
                let conn = false;
                for (let eIdx = 0; eIdx < nd.out.length; eIdx++) {
                  if (edges[nd.out[eIdx]].v === j) { conn = true; break; }
                }
                if (!conn) {
                  // BUG-22 修复：断头缝合严禁跨河/跨海造隐形水桥！检测 25%/50%/75% 是否触水
                  let wet = false;
                  if (field && field.terrain && field.terrain.isRoadBlocked) {
                    for (const frac of [0.25, 0.5, 0.75]) {
                      const sx = nd.x + (o.x - nd.x) * frac;
                      const sy = nd.y + (o.y - nd.y) * frac;
                      if (field.terrain.isRoadBlocked(sx, sy, 6)) { wet = true; break; }
                    }
                  }
                  if (!wet) { bestD2 = d2; bestJ = j; }
                }
              }
            }
          }
        }
        if (bestJ >= 0) addBiEdge(nd.x, nd.y, nodes[bestJ].x, nodes[bestJ].y, 'arterial');
      }

      // Node conflict penalties
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const deg = nodes[e.v].out.length;
        let pNode = 0;
        if (e.tier !== 'highway') {
          if (deg >= 4) pNode = 0.24;
          else if (deg === 3) pNode = 0.10;
        }
        const pDense = (e.tier !== 'highway' && e.len < 80 && deg >= 3) ? 0.12 : 0;
        e.nodePenalty = Math.min(0.40, pNode + pDense);
      }

      // Connected components
      const compId = new Int32Array(nodes.length);
      compId.fill(-1);
      let bestComp = 0, bestCompSz = 0, nextCid = 0;
      for (let i = 0; i < nodes.length; i++) {
        if (compId[i] >= 0 || !nodes[i].out.length) continue;
        const cid = nextCid++;
        const q = [i];
        compId[i] = cid;
        let head = 0;
        while (head < q.length) {
          const u = q[head++];
          const outs = nodes[u].out;
          for (let k = 0; k < outs.length; k++) {
            const v = edges[outs[k]].v;
            if (compId[v] < 0) { compId[v] = cid; q.push(v); }
          }
        }
        if (q.length > bestCompSz) { bestCompSz = q.length; bestComp = cid; }
      }

      // [OPEN-15] 优先查 nGrid 局部环带（<=420m），大幅削减 35×25000 线性扫表！
      const snapToNode = (wx, wy, maxD = 1600) => {
        const cgx = Math.floor(wx / SCELL), cgy = Math.floor(wy / SCELL);
        let best = -1, bestD2 = Math.min(420, maxD) * Math.min(420, maxD);
        for (let dx = -6; dx <= 6; dx++) {
          const kxHi = (cgx + dx + 8192) << 14;
          for (let dy = -6; dy <= 6; dy++) {
            const b = nGrid.get(kxHi | (cgy + dy + 8192));
            if (!b) continue;
            for (let m = 0; m < b.length; m++) {
              const i = b[m];
              if (compId[i] !== bestComp) continue;
              const d2 = (nodes[i].x - wx) * (nodes[i].x - wx) + (nodes[i].y - wy) * (nodes[i].y - wy);
              if (d2 < bestD2) { bestD2 = d2; best = i; }
            }
          }
        }
        if (best >= 0 || maxD <= 420) return best;
        bestD2 = maxD * maxD;
        for (let i = 0; i < nodes.length; i++) {
          if (compId[i] !== bestComp) continue;
          const d2 = (nodes[i].x - wx) * (nodes[i].x - wx) + (nodes[i].y - wy) * (nodes[i].y - wy);
          if (d2 < bestD2) { bestD2 = d2; best = i; }
        }
        return best;
      };

      // Instantiate explicit ZoneEntity objects from real zoningMap districts!
      const zones = [];
      const addZone = (wx, wy, kind, zoneId, areaKm2, weight, name) => {
        const nid = snapToNode(wx, wy, 1600);
        if (nid < 0) return;
        for (const z0 of zones) {
          if (z0.nodeId === nid && z0.kind === kind) { z0.weight += weight; z0.areaKm2 += areaKm2; return; }
        }
        zones.push(new ZoneEntity({ id: zones.length, name, kind, zoneId, x: nodes[nid].x, y: nodes[nid].y, nodeId: nid, areaKm2, weight }));
      };

      if (sim.zoningMap && sim.zoningMap.updateFromSim) {
        if (!sim.zoningMap.polygons || !sim.zoningMap.polygons.length) sim.zoningMap.updateFromSim(sim, true);
        const dists = (sim.zoningMap.mergedDistricts || sim.zoningMap.districts || []);
        const sortedD = dists.slice().sort((a, b) => (b.area || b.areaM2 || 0) - (a.area || a.areaM2 || 0));
        for (let i = 0; i < sortedD.length && zones.length < 22; i++) {
          const d = sortedD[i];
          const areaKm2 = (d.area || d.areaM2 || 0) / 1e6;
          if (areaKm2 < 0.015) continue;
          const zid = d.zoneId || 0;
          const cx = d.cx !== undefined ? d.cx : (d.labelX || 0);
          const cy = d.cy !== undefined ? d.cy : (d.labelY || 0);
          if (zid === 4 || zid === 5 || zid === 6) {
            const w = Math.min(4.0, (zid === 4 ? 3.2 : (zid === 5 ? 2.2 : 1.1)) * Math.sqrt(areaKm2 * 6));
            addZone(cx, cy, 'res', zid, areaKm2, w, zid === 4 ? `高密住宅#${zones.length + 1}` : (zid === 5 ? `中密住宅#${zones.length + 1}` : `低密住宅#${zones.length + 1}`));
          } else if (zid === 1 || zid === 2 || zid === 3 || zid === 10) {
            const w = Math.min(4.2, (zid === 1 ? 3.5 : 2.5) * Math.sqrt(areaKm2 * 6));
            addZone(cx, cy, (zid === 1 ? 'cbd' : 'comm'), zid, areaKm2, w, zid === 1 ? `CBD办公#${zones.length + 1}` : `商业混合#${zones.length + 1}`);
          } else if (zid === 7) {
            addZone(cx, cy, 'ind', zid, areaKm2, Math.min(3.5, 2.0 * Math.sqrt(areaKm2 * 2)), `工业区#${zones.length + 1}`);
          }
        }
      }

      const mainHub = (field.hubs && field.hubs[0]) ? field.hubs[0] : { x: 0, y: 0 };
      addZone(mainHub.x, mainHub.y, 'cbd', 1, 0.35, 3.2, '主城CBD');
      const resR = isMed ? 360 : 950;
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2 + 0.3;
        addZone(mainHub.x + Math.cos(ang) * resR, mainHub.y + Math.sin(ang) * resR, (k % 2 === 0) ? 'res' : 'comm', (k % 2 === 0) ? 4 : 2, 0.22, isMed ? 1.1 : 2.0, (k % 2 === 0) ? `住宅片区#${k + 1}` : `商圈商场#${k + 1}`);
      }
      for (const sc of (sim.subcenters || [])) {
        if (sc.level === 1) {
          addZone(sc.x, sc.y, 'cbd', 1, 0.30, 2.6, sc.name || '一级CBD');
          addZone(sc.x + 650, sc.y + 350, 'res', 4, 0.25, 1.8, '新区住宅');
        } else {
          addZone(sc.x, sc.y, 'comm', 2, 0.16, 1.2, sc.name || '二级商圈');
        }
      }
      if (sim.industrialZones && sim.industrialZones.zones) {
        for (const iz of sim.industrialZones.zones) addZone(iz.x, iz.y, 'ind', 7, 0.40, 2.2, iz.name || '工业园区');
      }
      if (sim.railNet && sim.railNet.stations) {
        for (const st of sim.railNet.stations) addZone(st.x, st.y, 'rail_hub', 10, 0.18, 2.8, st.name || '火车站枢纽');
      }
      if (sim.maritimeNet && sim.maritimeNet.ports) {
        for (const pt of sim.maritimeNet.ports) addZone(pt.x, pt.y, 'rail_hub', 10, 0.20, 2.4, pt.name || '海港枢纽');
      }

      const trimmedZones = zones.slice(0, 28);
      if (edges.length === 0 || trimmedZones.length < 2) {
        this._shadow = null;
        this._msaDirty = false;
        return;
      }

      // Allocate real residents, carOwners, jobs, and cargoSupply/Demand onto each ZoneEntity!
      const resZones = trimmedZones.filter((z) => z.kind === 'res' || z.kind === 'comm');
      const jobZones = trimmedZones.filter((z) => z.kind === 'cbd' || z.kind === 'comm' || z.kind === 'ind' || z.kind === 'rail_hub');
      const sumResW = resZones.reduce((s, z) => s + z.weight, 0) || 1;
      const sumJobW = jobZones.reduce((s, z) => s + z.weight, 0) || 1;
      const totalJobs = Math.round(pop * 0.68);
      for (const z of trimmedZones) {
        if (z.kind === 'res' || z.kind === 'comm') {
          z.residents = Math.round(pop * (z.weight / sumResW) * (z.kind === 'res' ? 1.0 : 0.35));
          z.carOwners = Math.round(z.residents * carRate);
        }
        if (z.kind === 'cbd' || z.kind === 'comm' || z.kind === 'ind' || z.kind === 'rail_hub') {
          z.jobs = Math.round(totalJobs * (z.weight / sumJobW));
        }
        if (z.kind === 'ind' || z.kind === 'rail_hub') z.cargoSupply = Math.round(z.weight * 120);
        if (z.kind === 'comm' || z.kind === 'cbd') z.cargoDemand = Math.round(z.weight * 100);
      }
      this.stats.totalJobs = totalJobs;

      const odPairs = this._buildGravityODFor(sim, trimmedZones);
      const isWarmStart = this.edges.length > 0 && prevEdgeMap.size > 0;
      const tn = trimmedZones.length;

      this._shadow = {
        nodes, edges, compId, zones: trimmedZones, odPairs,
        routeMap: new Map(), // `${fromIdx}_${toIdx}` -> { fromZone, toZone, goEdges, backEdges, carFlow, truckFlow, pedFlow }
        tazTimeMatrix: new Float32Array(tn * tn),
        accumCar: new Float32Array(edges.length),
        accumTruck: new Float32Array(edges.length),
        accumPed: new Float32Array(edges.length),
        distBuf: new Float64Array(nodes.length),
        prevEdgeBuf: new Int32Array(nodes.length),
        heap: new MinHeap(Math.max(4096, nodes.length)),
        iter: 0,
        maxIters: isWarmStart ? 2 : 3,
        isWarmStart,
        cursor: 0,
      };
      this._msaDirty = false;
    }

    _buildGravityODFor(sim, zones) {
      const { pop, carRate, hasHw, isMed } = this._computePopulationAndCarRate(sim);
      const od = [];
      if (zones.length < 2) return od;
      // OPEN-20: 解锁内燃机并造出私家车后，现代城市主次干道即可行车（高速建成后再放大出行率），绝不因高速未合龙而锁死 0 私家车！
      const totalCarTripsHr = (!isMed && carRate > 0) ? (pop * carRate) * (hasHw ? 0.85 : 0.62) : 0;
      const totalTruckTripsHr = isMed ? Math.max(45, pop * 0.12) : Math.max(110, pop * 0.16);
      const totalPedTripsHr = Math.max(260, pop * 0.65);

      const originsRes = zones.filter((t) => t.kind === 'res' || t.kind === 'comm');
      const destsWork = zones.filter((t) => t.kind === 'cbd' || t.kind === 'comm' || t.kind === 'ind');
      const freightHubs = zones.filter((t) => t.kind === 'rail_hub' || t.kind === 'ind');
      const freightDests = zones.filter((t) => t.kind === 'comm' || t.kind === 'cbd');

      const pairMap = new Map();
      const addFlow = (i, j, car, truck, ped) => {
        if (i === j) return;
        const k = `${i}_${j}`;
        let rec = pairMap.get(k);
        if (!rec) { rec = { fromIdx: i, toIdx: j, carFlow: 0, truckFlow: 0, pedFlow: 0 }; pairMap.set(k, rec); }
        rec.carFlow += car; rec.truckFlow += truck; rec.pedFlow += ped;
      };

      const totalOriginW = originsRes.reduce((s, t) => s + t.weight, 0) || 1;
      for (const o of originsRes) {
        const oShare = o.weight / totalOriginW;
        let sumCarAttr = 0, sumPedAttr = 0;
        const attrs = [];
        for (const d of destsWork) {
          if (d.id === o.id) continue;
          const distKm = Math.max(0.25, Math.hypot(d.x - o.x, d.y - o.y) / 1000);
          const carA = d.weight * Math.exp(-0.22 * distKm);
          const pedA = d.weight * Math.exp(-1.15 * distKm);
          sumCarAttr += carA; sumPedAttr += pedA;
          attrs.push({ d, carA, pedA });
        }
        for (const it of attrs) {
          const cf = sumCarAttr > 0 ? totalCarTripsHr * oShare * (it.carA / sumCarAttr) : 0;
          const pf = sumPedAttr > 0 ? totalPedTripsHr * oShare * (it.pedA / sumPedAttr) : 0;
          if (cf > 0.8 || pf > 1.5) {
            addFlow(o.id, it.d.id, cf * 0.55, 0, pf * 0.55);
            addFlow(it.d.id, o.id, cf * 0.45, 0, pf * 0.45);
          }
        }
      }

      const fHubs = freightHubs.length ? freightHubs : [zones[0]];
      const fDests = freightDests.length ? freightDests : zones;
      const totalHubW = fHubs.reduce((s, t) => s + t.weight, 0) || 1;
      for (const h of fHubs) {
        const hShare = h.weight / totalHubW;
        let sumAttr = 0;
        const attrs = [];
        for (const d of fDests) {
          if (d.id === h.id) continue;
          const distKm = Math.max(0.3, Math.hypot(d.x - h.x, d.y - h.y) / 1000);
          const a = d.weight * Math.exp(-0.28 * distKm);
          sumAttr += a; attrs.push({ d, a });
        }
        for (const it of attrs) {
          const tf = sumAttr > 0 ? totalTruckTripsHr * hShare * (it.a / sumAttr) : 0;
          if (tf > 1) {
            addFlow(h.id, it.d.id, 0, tf * 0.55, 0);
            addFlow(it.d.id, h.id, 0, tf * 0.45, 0);
          }
        }
      }
      return Array.from(pairMap.values());
    }

    _runShadowDijkstra(sh, srcIdx) {
      const nodes = sh.nodes, edges = sh.edges, n = nodes.length;
      if (!n) return;
      const srcNode = sh.zones[srcIdx].nodeId;
      const dist = sh.distBuf && sh.distBuf.length === n ? sh.distBuf : (sh.distBuf = new Float64Array(n));
      const prevEdge = sh.prevEdgeBuf && sh.prevEdgeBuf.length === n ? sh.prevEdgeBuf : (sh.prevEdgeBuf = new Int32Array(n));
      dist.fill(1e12);
      prevEdge.fill(-1);
      dist[srcNode] = 0;

      const heap = sh.heap || (sh.heap = new MinHeap(Math.max(4096, n)));
      heap.clear();
      heap.push(0, srcNode);
      while (heap.size) {
        const cur = heap.pop();
        const ck = cur.k, u = cur.v;
        if (ck > dist[u] + 1e-6) continue;
        const outs = nodes[u].out;
        for (let i = 0; i < outs.length; i++) {
          const eid = outs[i];
          const e = edges[eid];
          const nd = ck + e.tCur;
          if (nd < dist[e.v]) {
            dist[e.v] = nd;
            prevEdge[e.v] = eid;
            heap.push(nd, e.v);
          }
        }
      }

      const tn = sh.zones.length;
      for (let j = 0; j < tn; j++) {
        const dNode = sh.zones[j].nodeId;
        sh.tazTimeMatrix[srcIdx * tn + j] = dist[dNode] < 1e11 ? dist[dNode] : -1;
      }

      const savePaths = (sh.iter === sh.maxIters - 1); // Capture final converged continuous routes!
      for (let i = 0; i < sh.odPairs.length; i++) {
        const od = sh.odPairs[i];
        if (od.fromIdx !== srcIdx) continue;
        const dstNode = sh.zones[od.toIdx].nodeId;
        if (prevEdge[dstNode] < 0) continue;
        const pathEdges = savePaths ? [] : null;
        let cur = dstNode, guard = 0;
        while (cur !== srcNode && cur >= 0 && guard < 2000) {
          const eid = prevEdge[cur];
          if (eid < 0) break;
          sh.accumCar[eid] += od.carFlow;
          sh.accumTruck[eid] += od.truckFlow;
          if (edges[eid].pedAllow) sh.accumPed[eid] += od.pedFlow;
          if (pathEdges) pathEdges.push(eid);
          cur = edges[eid].u;
          guard++;
        }
        if (pathEdges && pathEdges.length >= 2) {
          pathEdges.reverse();
          sh.routeMap.set(`${od.fromIdx}_${od.toIdx}`, {
            fromZone: sh.zones[od.fromIdx],
            toZone: sh.zones[od.toIdx],
            edges: pathEdges,
            carFlow: od.carFlow,
            truckFlow: od.truckFlow,
            pedFlow: od.pedFlow,
          });
        }
      }
    }

    /**
     * 基于收敛后的真实 ZoneTripRoute 池构建连续往返 TripAgent（绝不 20m 消失！）
     */
    _anchorPersistentZoneUids(newZones) {
      if (!newZones || !newZones.length) return;
      const usedOld = new Set();
      const usedNames = new Set();
      for (let i = 0; i < newZones.length; i++) {
        const nz = newZones[i];
        let bestOld = null, bestD = 260;
        for (let j = 0; j < this.zones.length; j++) {
          const oz = this.zones[j];
          if (usedOld.has(oz.uid)) continue;
          const d = Math.hypot(nz.x - oz.x, nz.y - oz.y);
          const maxR = (nz.kind === oz.kind) ? 260 : 140;
          if (d < maxR && d < bestD) { bestD = d; bestOld = oz; }
        }
        if (bestOld && !usedNames.has(bestOld.name)) {
          usedOld.add(bestOld.uid);
          usedNames.add(bestOld.name);
          nz.uid = bestOld.uid;
          nz.name = bestOld.name;
        } else {
          nz.uid = this._nextZoneUid++;
          if (usedNames.has(nz.name)) {
            nz.name = `${nz.name.replace(/#\d+$/, '')}#${nz.uid}`;
          }
          usedNames.add(nz.name);
        }
      }
    }

    _pickFreshRouteForAgent(ag) {
      if (!this.tripRoutes.length) return null;
      // 严格只匹配同一对 homeZone.uid ↔ workZone.uid，绝不把车抓去 4km 外的无关路线！
      return this.tripRoutes.find((r) =>
        r.goEdges.length >= 2 && r.backEdges.length >= 2 &&
        ((r.fromZone.uid === ag.homeZone.uid && r.toZone.uid === ag.workZone.uid) ||
         (r.fromZone.uid === ag.workZone.uid && r.toZone.uid === ag.homeZone.uid))
      ) || null;
    }

    _refreshAgentLegOnDeparture(ag) {
      if (ag.upgradeOnArrival && ag.isMedievalCart) {
        ag.isMedievalCart = false;
        ag.upgradeOnArrival = false;
      }
      const curX = ag.x, curY = ag.y;
      const fresh = this._pickFreshRouteForAgent(ag);
      if (fresh) {
        const flip = (fresh.fromZone.uid === ag.workZone.uid && fresh.toZone.uid === ag.homeZone.uid);
        const goE = flip ? fresh.backEdges : fresh.goEdges;
        const bkE = flip ? fresh.goEdges : fresh.backEdges;
        const newGo = buildWorldSegsFromEdges(this.edges, goE, ag.mode);
        let newBk = buildWorldSegsFromEdges(this.edges, bkE, ag.mode);
        if (newGo.length >= 2) {
          const gStart = newGo[0], gEnd = newGo[newGo.length - 1];
          if (!newBk.length || Math.hypot(newBk[0].ax - gEnd.bx, newBk[0].ay - gEnd.by) > 35 || Math.hypot(newBk[newBk.length - 1].bx - gStart.ax, newBk[newBk.length - 1].by - gStart.ay) > 35) {
            newBk = reverseWorldSegs(newGo);
          }
          const candActive = (ag.state === 'returning') ? newBk : newGo;
          // 铁律：新路线起点必须就在车辆当前停靠位置 45m 以内，否则绝不切换（100% 杜绝发车瞬移！）
          if (candActive.length >= 2 && Math.hypot(candActive[0].ax - curX, candActive[0].ay - curY) <= 45) {
            ag.route = fresh;
            const fz = flip ? fresh.toZone : fresh.fromZone;
            const tz = flip ? fresh.fromZone : fresh.toZone;
            ag.homeZone = { uid: fz.uid, name: fz.name, kind: fz.kind, x: fz.x, y: fz.y, residents: fz.residents || 0, jobs: fz.jobs || 0 };
            ag.workZone = { uid: tz.uid, name: tz.name, kind: tz.kind, x: tz.x, y: tz.y, residents: tz.residents || 0, jobs: tz.jobs || 0 };
            ag.goSegs = newGo;
            ag.backSegs = newBk;
          }
        }
      }
      if (!ag.goSegs || !ag.goSegs.length) {
        const baseR = fresh || ag.route;
        if (baseR && this.edges.length) ag._materializeSegs(this.edges, baseR, ag.mode);
      }
      ag.activeSegs = (ag.state === 'returning') ? ag.backSegs : ag.goSegs;
      ag.edgeIdx = 0;
      ag.sOnEdge = 0;
      const s0 = ag.activeSegs && ag.activeSegs[0];
      if (s0) {
        // OPEN-28 / RL36: 从室内池出楼发车时强制对齐路线首段起点，彻底杜绝首帧落在 900m 外旧坐标再瞬移跳路！
        ag.x = s0.ax;
        ag.y = s0.ay;
        ag.dx = s0.dx;
        ag.dy = s0.dy;
        ag.curTier = s0.tier || 'minor';
      }
    }

    _syncContinuousTripAgents(tripRoutes, hasHw, isMed, sim = null) {
      if (!tripRoutes.length) return;

      // v9.47.0 64组分片加持下单城直接支持 1.5 万～3 万人全量实名市民建档！
      const rosterTarget = Math.min(30000, Math.max(300, Math.round(this.stats.population || 500)));
      const econ = sim && sim.economy;
      const tech = sim && sim.tech;
      const craftedCars = (econ && econ.craftedFleet) ? Math.floor(econ.craftedFleet.car || 0) : 0;
      const hasCarTech = Boolean(tech && tech.hasUnlocked('e3_mine2'));
      const ownPct = Number(this.stats.carOwnershipPct) || 0;
      const carShare = (hasCarTech && craftedCars > 0 && ownPct > 0)
        ? Math.min(0.42, ownPct / 100)
        : 0;
      const truckShare = isMed ? 0.22 : 0.14;
      const pedShare = Math.max(0.35, 1.0 - carShare - truckShare);

      const targets = {
        car: carShare > 0 ? Math.min(craftedCars * 4, Math.round(rosterTarget * carShare)) : 0,
        truck: Math.round(rosterTarget * truckShare),
        ped: Math.round(rosterTarget * pedShare),
      };

      const roster = this.citizens;
      const curCounts = { car: 0, truck: 0, ped: 0 };
      for (let i = 0; i < roster.length; i++) {
        const ag = roster[i];
        if (!isMed && ag.isMedievalCart) ag.upgradeOnArrival = true;
        if (!ag.retireOnArrival) curCounts[ag.mode] = (curCounts[ag.mode] || 0) + 1;
      }

      const sumFlow = {
        car: tripRoutes.reduce((s, r) => s + r.carFlow, 0) || 1,
        truck: tripRoutes.reduce((s, r) => s + r.truckFlow, 0) || 1,
        ped: tripRoutes.reduce((s, r) => s + r.pedFlow, 0) || 1,
      };
      const flowKey = { car: 'carFlow', truck: 'truckFlow', ped: 'pedFlow' };
      const isColdStart = roster.length === 0;
      // v9.70.0 根治跨阶段/跳转时代行人清零：只要已有真实可通勤走廊(tripRoutes>0)且城市已建 >=16 段，绝不因工业区外迁/暂未连通将全城行人清零！
      const pf = sim && sim.playerFactory;
      const builtSegsNow = (sim && sim.stats) ? (sim.stats.builtSegs || 0) : 0;
      const isTrueEmptyColdStart = Boolean(isMed && builtSegsNow < 16 && roster.length === 0);
      const factoryConnected = (!isTrueEmptyColdStart || !pf || !pf.active)
        ? true
        : (pf.isConnectedToCityRoadNet ? pf.isConnectedToCityRoadNet(sim) : true);
      if (!factoryConnected) {
        targets.car = 0;
        targets.truck = 0;
        targets.ped = 0;
      } else {
        targets.truck = 0; // 货运统一由 playerFactory 物流/多点配货车队负责
      }

      // BUG-19 修复：市民名册严禁分配 'truck'（货车/马车归属独立物流车队，绝不会开回住宅区！）
      for (const mode of ['car', 'ped']) {
        let diff = targets[mode] - curCounts[mode];
        // 若此前有因临时降额被标为 retireOnArrival 的市民，优先撤销退休标签，杜绝跨时代后被误清零！
        if (diff > 0) {
          for (let i = 0; i < roster.length && diff > 0; i++) {
            const ag = roster[i];
            if (ag.mode === mode && ag.retireOnArrival) {
              ag.retireOnArrival = false;
              curCounts[mode]++;
              diff--;
            }
          }
        }
        if (diff > 0) {
          const fk = flowKey[mode];
          const cands = tripRoutes.filter((r) => r[fk] > 0.2 && r.goEdges.length >= 2 && r.backEdges.length >= 2);
          if (!cands.length) continue;
          cands.sort((a, b) => b[fk] - a[fk]);
          // 按真实走廊流量加权把新增市民分配到各自的居住区 ↔ 工作区
          const prefix = new Float64Array(cands.length);
          let acc = 0;
          for (let i = 0; i < cands.length; i++) { acc += cands[i][fk]; prefix[i] = acc; }
          const toAdd = Math.min(diff, 30000 - roster.length);
          for (let k = 0; k < toAdd; k++) {
            const uid = this._nextAgentUid++;
            const pickVal = hash01(uid, k + 19) * acc;
            let lo = 0, hi = cands.length - 1;
            while (lo < hi) {
              const mid = (lo + hi) >> 1;
              if (prefix[mid] < pickVal) lo = mid + 1; else hi = mid;
            }
            const r = cands[lo];
            const initPhase = hash01(uid * 31, k + 7);
            // 冷启动按真实作息比例分布（~14%在途，~86%在家/上班）；增量迁入的新市民先住进室内，按作息陆续出门！
            // RL33: 当小轿车首次解锁投产（curCounts.car===0）时，直接放行首批约 120 辆私家车上街通勤，不再全锁室内被老行人挤死！
            const isInitialCarLaunch = (mode === 'car' && curCounts.car === 0 && k < Math.min(120, Math.max(40, Math.round(toAdd * 0.08))));
            const forceIndoor = isInitialCarLaunch
              ? false
              : (!isColdStart || (this.tripAgents.length + k > 1100 && hash01(uid, 71) > 0.04));
            const ag0 = new TripAgent(uid, mode, r, this.edges, initPhase, isMed, forceIndoor);
            roster.push(ag0);
          }
        } else if (diff < 0) {
          let toRetire = -diff;
          for (let i = roster.length - 1; i >= 0 && toRetire > 0; i--) {
            const ag = roster[i];
            if (ag.mode === mode && !ag.retireOnArrival && ag.id !== this.selectedAgentId) {
              ag.retireOnArrival = true;
              toRetire--;
            }
          }
        }
      }

      this._rebuildActiveRoadPool();

      // 严格按终身 uid 校验选中实体
      if (this.selectedAgentId != null) {
        const keep = roster.find((a) => a.id === this.selectedAgentId) || null;
        this.selectedAgent = keep;
        if (!keep) {
          this.selectedAgentId = null;
          this.nearbyCandidates = [];
          this.nearbyIdx = 0;
          this.followSelected = false;
        }
      }
    }

    _rebuildActiveRoadPool() {
      const onRoad = [];
      const homePool = [];
      const workPool = [];
      for (let i = 0; i < this.citizens.length; i++) {
        const ag = this.citizens[i];
        if (ag.state === 'going' || ag.state === 'returning') {
          onRoad.push(ag);
        } else if (ag.state === 'at_home' || ag.state === 'resting') {
          homePool.push(ag);
        } else {
          workPool.push(ag);
        }
      }
      this.atHomePool = homePool;
      this.atWorkPool = workPool;
      this.tripAgents = onRoad;
      this.stats.rosterCount = this.citizens.length;
      this.stats.atHomeCount = homePool.length;
      this.stats.atWorkCount = workPool.length;
      let onRoadCars = 0;
      for (let i = 0; i < onRoad.length; i++) { if (onRoad[i] && onRoad[i].mode === 'car') onRoadCars++; }
      this.stats.onRoadCars = onRoadCars;
      this.stats.onRoadCount = onRoad.length;
      this.stats.totalAgents = onRoad.length;
      this.stats.bucketScanned = 0; // O(1) 架构：每帧室内扫描恒定为 0！
    }

    _fastRand01() {
      let x = (this._randState | 0) || 1234567;
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      this._randState = x;
      return ((x >>> 0) / 4294967296);
    }

    clearSelection() {
      this.selectedAgentId = null;
      this.selectedAgent = null;
      this.nearbyCandidates = [];
      this.nearbyIdx = 0;
      this.followSelected = false;
    }

    setFrozen(flag) {
      this.frozen = Boolean(flag);
    }

    pickAgentAtScreen(renderer, sx, sy, radiusCssPx = 32) {
      if (!this.enabled || !renderer || !renderer.canvas) return null;
      const z = renderer.cam.zoom;
      const lodLevel = z < 0.14 ? 0 : (z < 0.36 ? 1 : 2);
      if (lodLevel === 0) {
        return { lodTooFar: true, lodLevel };
      }
      const rect = renderer.canvas.getBoundingClientRect ? renderer.canvas.getBoundingClientRect() : null;
      const dpr = (rect && rect.width > 0) ? (renderer.canvas.width / rect.width) : 1;
      const hitR = Math.max(22, radiusCssPx) * dpr;
      const hitR2 = hitR * hitR;
      const showPeds = (lodLevel >= 2);
      const lod1Half = (lodLevel === 1);

      const wpt = renderer.screenToWorld(sx, sy);
      this._tapRipple = { wx: wpt.x, wy: wpt.y, t: this._realClock, rPx: hitR };

      const cands = [];
      for (let i = 0; i < this.tripAgents.length; i++) {
        const ag = this.tripAgents[i];
        if (ag.state === 'at_work' || ag.state === 'at_home' || ag.state === 'staying' || ag.state === 'resting') continue;
        if (ag.mode === 'ped' && !showPeds) continue;
        if (lod1Half && ag.id !== this.selectedAgentId && (ag.id & 1) !== 0) continue;
        const sp = renderer.worldToScreen(ag.x, ag.y);
        const dx = sp.x - sx, dy = sp.y - sy;
        const d2 = dx * dx + dy * dy;
        if (d2 <= hitR2) {
          cands.push({ agent: ag, distPx: Math.sqrt(d2) / Math.max(1, dpr) });
        }
      }
      // OPEN-24 / RL34: 支持点选全部玩家工业区物流车辆（原料卡车/马车、施工建材车、商超配送卡车）！
      const pf = renderer.sim && renderer.sim.playerFactory;
      if (pf && pf.active) {
        const scanPf = (list, kind, labelPrefix) => {
          if (!list || !list.length) return;
          for (let i = 0; i < list.length; i++) {
            const h = list[i];
            if (!h || !Number.isFinite(h.x) || !Number.isFinite(h.y)) continue;
            const sp = renderer.worldToScreen(h.x, h.y);
            const dx = sp.x - sx, dy = sp.y - sy;
            const d2 = dx * dx + dy * dy;
            if (d2 <= hitR2 * 1.25) {
              const hid = h._uid || (h._uid = 900000 + Math.floor(Math.random() * 89999));
              const vm = h.vehicleMode || (h.isMedieval ? 'horse_cart' : 'truck');
              const proxy = {
                id: hid,
                isPfHauler: true,
                pfKind: kind,
                pfLabelPrefix: labelPrefix,
                haulerRef: h,
                mode: vm === 'porter' ? 'ped' : 'truck',
                isMedievalCart: vm === 'horse_cart',
                state: (h.dir === -1 || h.returningToDepot) ? 'returning' : 'going',
                x: h.x,
                y: h.y,
              };
              cands.push({ agent: proxy, distPx: Math.sqrt(d2) / Math.max(1, dpr) });
            }
          }
        };
        scanPf(pf.rawHaulers, 'raw', '原料货运');
        scanPf(pf.buildHaulers, 'build', '建材施工');
        scanPf(pf.goodsDistHaulers, 'goods', '商超配货');
      }
      if (!cands.length) {
        this.clearSelection();
        return null;
      }
      cands.sort((a, b) => a.distPx - b.distPx);
      this.nearbyCandidates = cands.slice(0, 8);
      this.nearbyIdx = 0;
      this.selectedAgent = this.nearbyCandidates[0].agent;
      this.selectedAgentId = this.selectedAgent.id;
      return this.getSelectedAgentInfo();
    }

    cycleNearbyCandidate(delta = 1) {
      if (!this.nearbyCandidates.length) return null;
      const n = this.nearbyCandidates.length;
      this.nearbyIdx = (this.nearbyIdx + delta + n) % n;
      this.selectedAgent = this.nearbyCandidates[this.nearbyIdx].agent;
      this.selectedAgentId = this.selectedAgent ? this.selectedAgent.id : null;
      return this.getSelectedAgentInfo();
    }

    getSelectedAgentInfo() {
      const ag = this.selectedAgent;
      if (!ag) return null;
      if (ag.isPfHauler && ag.haulerRef) {
        const h = ag.haulerRef;
        ag.x = h.x; ag.y = h.y;
        const vm = h.vehicleMode || (h.isMedieval ? 'horse_cart' : 'truck');
        const totalM = Math.max(1, Math.round((h.path && h.path.totalLen) || 100));
        const traveledM = Math.max(0, Math.min(totalM, Math.round(h.dist || 0)));
        const remainingM = Math.max(0, totalM - traveledM);
        const progressPct = Math.max(0, Math.min(100, Math.round((traveledM / totalM) * 100)));
        const isRet = Boolean(h.dir === -1 || h.returningToDepot);
        const baseKmh = vm === 'truck' ? 60 : (vm === 'horse_cart' ? 14 : 5);
        const speedKmh = +(h.onRoad ? baseKmh : baseKmh * 0.5).toFixed(1);
        const speedMps = +(speedKmh / 3.6).toFixed(2);
        const icon = vm === 'truck' ? '🚚' : (vm === 'horse_cart' ? '🐎' : '🚶');
        const mLabel = vm === 'truck' ? `${ag.pfLabelPrefix}卡车` : (vm === 'horse_cart' ? `${ag.pfLabelPrefix}马车` : `${ag.pfLabelPrefix}搬运工`);
        const color = vm === 'truck' ? '#f97316' : (vm === 'horse_cart' ? '#f59e0b' : '#f472b6');
        const originName = ag.pfKind === 'raw' ? (isRet ? '玩家工业区仓库' : (h.townLabel || '外围资源小镇'))
          : (ag.pfKind === 'build' ? (isRet ? '道路施工工地' : '玩家工业区建材仓') : (isRet ? '城区商业配送点' : '玩家工业区日用品仓'));
        const destName = ag.pfKind === 'raw' ? (isRet ? (h.townLabel || '外围资源小镇') : '玩家工业区仓库')
          : (ag.pfKind === 'build' ? (isRet ? '玩家工业区建材仓' : '道路施工工地') : (isRet ? '玩家工业区日用品仓' : '城区商业配送点'));
        const cargoMeta = ag.pfKind === 'goods' ? `余货 ${(h.cargoLeft || 0).toFixed(1)}t`
          : (h.cargoCap ? `额定载重 ${h.cargoCap}t` : '实时货运中');
        const ed = (h._trafficEdgeId >= 0 && this.edges[h._trafficEdgeId]) ? this.edges[h._trafficEdgeId] : null;
        const vc = ed ? (ed.displayVC !== undefined ? ed.displayVC : (ed.vc || 0)) : 0.22;
        const congLabel = vc < 0.40 ? '畅通' : (vc < 0.78 ? '缓行' : (vc < 1.12 ? '拥堵' : '严重堵车'));
        const congColor = vc < 0.40 ? '#4ade80' : (vc < 0.78 ? '#facc15' : (vc < 1.12 ? '#fb923c' : '#f87171'));
        return {
          id: ag.id,
          mode: ag.mode,
          modeLabel: mLabel,
          modeIcon: icon,
          color,
          state: isRet ? 'returning' : 'going',
          stateLabel: isRet ? '◀ 空车返航中' : '▶ 满载货运中',
          originName,
          originMeta: cargoMeta,
          destName,
          destMeta: h.onRoad ? '沿市政道路行驶' : '无路草地越野（速度÷2）',
          homeName: originName,
          workName: destName,
          traveledM,
          remainingM,
          totalM,
          progressPct,
          remainingEdges: (h.path && h.path.pts) ? Math.max(1, h.path.pts.length - 1) : 1,
          totalEdges: (h.path && h.path.pts) ? h.path.pts.length : 1,
          curRoadVC: +vc.toFixed(2),
          congLabel,
          congColor,
          speedKmh,
          speedMps,
          onRoad: Boolean(h.onRoad),
          nearbyCount: this.nearbyCandidates ? this.nearbyCandidates.length : 1,
          nearbyIdx: this.nearbyIdx || 0,
          followSelected: this.followSelected,
          isPfHauler: true,
        };
      }
      const isReturn = (ag.state === 'returning' || ag.state === 'at_home' || ag.state === 'resting');
      const segs = ag.activeSegs || [];
      const originZone = isReturn ? ag.workZone : ag.homeZone;
      const destZone = isReturn ? ag.homeZone : ag.workZone;

      let totalM = 0, traveledM = 0;
      let curSeg = null;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const elen = Math.max(1, s.len || 10);
        if (i < ag.edgeIdx) traveledM += elen;
        else if (i === ag.edgeIdx) {
          traveledM += Math.max(0, Math.min(elen, ag.sOnEdge || 0));
          curSeg = s;
        }
        totalM += elen;
      }
      if (ag.state === 'at_work' || ag.state === 'at_home' || ag.state === 'staying' || ag.state === 'resting') {
        traveledM = totalM;
      }
      const remainingM = Math.max(0, totalM - traveledM);
      const progressPct = totalM > 0 ? Math.max(0, Math.min(100, Math.round((traveledM / totalM) * 100))) : 0;
      const vc = curSeg ? (curSeg.vc || 0) : 0;
      const congLabel = vc < 0.40 ? '畅通' : (vc < 0.78 ? '缓行' : (vc < 1.12 ? '拥堵' : '严重堵车'));
      const congColor = vc < 0.40 ? '#4ade80' : (vc < 0.78 ? '#facc15' : (vc < 1.12 ? '#fb923c' : '#f87171'));
      const speedKmh = ag.mode === 'ped'
        ? 5
        : (ag.mode === 'truck'
          ? (ag.isMedievalCart ? 14 : Math.min(85, Math.round((curSeg ? curSeg.speed : 16.67) * 3.6)))
          : Math.round((curSeg ? curSeg.speed : 16.67) * 3.6));
      const speedMps = +(speedKmh / 3.6).toFixed(2);

      const modeMap = {
        car: { label: '私家车', icon: '🟢', color: '#38bdf8' },
        truck: { label: ag.isMedievalCart ? '中世纪货车' : '工业货运车', icon: '🟠', color: '#fbbf24' },
        ped: { label: '街道行人', icon: '🩷', color: '#f472b6' },
      };
      const mInfo = modeMap[ag.mode] || modeMap.car;
      const stateMap = {
        going: '▶ 去程通勤中',
        at_work: '🏢 工作场所上班中',
        staying: '🏢 工作场所上班中',
        returning: '◀ 下班回家中',
        at_home: '🏠 居家休息中',
        resting: '🏠 居家休息中',
      };

      return {
        id: ag.id,
        mode: ag.mode,
        modeLabel: mInfo.label,
        modeIcon: mInfo.icon,
        color: mInfo.color,
        state: ag.state,
        stateLabel: stateMap[ag.state] || ag.state,
        originName: originZone ? originZone.name : '未知起点',
        originMeta: originZone ? `住 ${originZone.residents || 0} · 岗 ${originZone.jobs || 0}` : '',
        destName: destZone ? destZone.name : '未知目的地',
        destMeta: destZone ? `住 ${destZone.residents || 0} · 岗 ${destZone.jobs || 0}` : '',
        homeName: ag.homeZone ? ag.homeZone.name : '',
        workName: ag.workZone ? ag.workZone.name : '',
        traveledM: Math.round(traveledM),
        remainingM: Math.round(remainingM),
        totalM: Math.round(totalM),
        progressPct,
        remainingEdges: Math.max(0, segs.length - ag.edgeIdx),
        totalEdges: segs.length,
        curRoadVC: +vc.toFixed(2),
        congLabel,
        congColor,
        speedKmh,
        speedMps,
        onRoad: true,
        tripsCompleted: ag.tripsCompleted || 0,
        stayTimer: 0,
        x: ag.x,
        y: ag.y,
        nearbyCount: this.nearbyCandidates.length,
        nearbyIdx: this.nearbyIdx,
        frozen: this.frozen,
        followSelected: this.followSelected,
      };
    }

    pinVehicleNear(wx, wy) {
      if (!this.nodes.length || !this.zones.length || this.pinnedAgents.length >= 64) return null;
      const mainComp = this.zones.length && this.compId ? this.compId[this.zones[0].nodeId] : -1;
      let bestNode = -1, bestD2 = 160 * 160;
      for (let i = 0; i < this.nodes.length; i++) {
        if (!this.nodes[i].out.length) continue;
        if (mainComp >= 0 && this.compId && this.compId[i] !== mainComp) continue;
        const d2 = (this.nodes[i].x - wx) * (this.nodes[i].x - wx) + (this.nodes[i].y - wy) * (this.nodes[i].y - wy);
        if (d2 < bestD2) { bestD2 = d2; bestNode = i; }
      }
      if (bestNode < 0) return null;
      let dstZone = this.zones[Math.floor(hash01(bestNode, this.pinnedAgents.length + 7) * this.zones.length)];
      if (dstZone.nodeId === bestNode && this.zones.length > 1) dstZone = this.zones[(dstZone.id + 1) % this.zones.length];
      const agent = {
        id: this.pinnedAgents.length + 1,
        kind: (this.pinnedAgents.length % 3 === 0) ? 'truck' : 'car',
        srcNode: bestNode,
        dstNode: dstZone.nodeId,
        dstLabel: dstZone.name,
        edgePath: null,
        edgeIdxInPath: 0,
        sOnEdge: 0,
        x: this.nodes[bestNode].x,
        y: this.nodes[bestNode].y,
        waitingPath: true,
      };
      this.pinnedAgents.push(agent);
      this.pipeline.request(agent.srcNode, agent.dstNode, this._graphVersion, this._realClock, (path) => {
        agent.edgePath = path; agent.waitingPath = false;
      });
      this.stats.pinnedCount = this.pinnedAgents.length;
      return agent;
    }

    step(sim, dtRealSec, speedMult = 1, isGlobalPaused = false) {
      if (!this.enabled || !sim) return;
      const dt = Math.min(0.25, Math.max(0.004, dtRealSec || 0.016)); // OPEN-37 / RL42: 与主循环墙钟 dt 对齐，严禁截断丢时
      const isHalted = Boolean(isGlobalPaused || this.frozen || Number(speedMult) <= 0);
      const sp = isHalted ? 0 : Math.max(1, Number(speedMult) || 1);
      // OPEN-36 / RL41: 双轨独立时间体系
      // - 轨道1（实体物理时间）：dtEntitySec = dt * sp（1× 严格等于 1:1 现实物理速度，不乘星球天 120×）
      // - 轨道2（星球天时钟）：由 sim.stepGameMinutes(dt * sp * 2) 独立驱动（1× = 1s:2min，12分钟=1星球天）
      const ENTITY_TIME_SCALE = 20; // OPEN-40 / RL45: 实体速度时间系统固定为现实的 20 倍速 (1:20)，与昼夜钟 (1:120) 及日历钟彻底解耦
      const dtEntitySec = isHalted ? 0 : (dt * sp * ENTITY_TIME_SCALE);
      this._speedMult = sp;
      this._dtEntitySec = dtEntitySec;
      this._dtGameSec = dtEntitySec;
      this._dtPed = dtEntitySec;
      this._dtTraffic = dtEntitySec;
      this._simClock += dtEntitySec;
      if (!isHalted) this._realClock += dt;
      if (sim.playerFactory && sim.playerFactory.stepLogistics) sim.playerFactory.stepLogistics(sim, dtEntitySec, isHalted, dtEntitySec);

      // Speed-adaptive diurnal wave
      const targetAmp = sp <= 5 ? 0.25 : 0.0;
      this._waveAmp += (targetAmp - this._waveAmp) * Math.min(1, dt * 2.5);
      this._waveMult = 1.0 + this._waveAmp * Math.sin(this._realClock * 0.45);
      this.stats.waveMult = +this._waveMult.toFixed(2);

      // v9.48.0 严格 O(1) 无倒计时按需随机抽取式调度：
      // - 室内池（atHomePool / atWorkPool）完全不遍历（每帧扫描次数 === 0！）；
      // - 当道路在途池低于目标配额时，每帧按 O(1) 随机下标 swap-remove 抽调 K ≤ 8 名市民上路；
      // - 抵达目的地进楼即 O(1) 释放路径并归入对应室内池，彻底不管，零倒计时！
      if (!isHalted && this.citizens.length) {
        const tStep0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        const dtMove = this._dtTraffic;
        const onRoad = this.tripAgents;
        const homePool = this.atHomePool;
        const workPool = this.atWorkPool;

        // A. 推进当前真正在路上的活跃池 `onRoad[]`（到站即 O(1) 进楼释放）
        // OPEN-22 / RL34: 每步衰减并实时统计每条道路的真实在途实体车数量（严禁空路显示拥堵！）
        const decay = Math.exp(-dt * 0.45);
        for (let ei = 0; ei < this.edges.length; ei++) {
          const ed = this.edges[ei];
          ed.liveVehCount = 0;
          ed.liveVehEMA = (ed.liveVehEMA || 0) * decay;
        }
        for (let i = onRoad.length - 1; i >= 0; i--) {
          const ag = onRoad[i];
          let segs = ag.activeSegs;
          let s = segs && segs[ag.edgeIdx];
          // OPEN-21 / RL34: 若路网刷新导致当前段临时失效，先原地重绑定路线继续行走，绝不半路凭空消失！
          if (!s && ag.edgeIdx === 0) {
            this._refreshAgentLegOnDeparture(ag);
            segs = ag.activeSegs;
            s = segs && segs[ag.edgeIdx];
          }
          if (!s) {
            const toWork = (ag.state === 'going');
            ag.state = toWork ? 'at_work' : 'at_home';
            if (ag.id !== this.selectedAgentId) ag.activeSegs = null;
            (toWork ? workPool : homePool).push(ag);
            onRoad[i] = onRoad[onRoad.length - 1];
            onRoad.pop();
            continue;
          }

          // OPEN-36 / RL41: 1× 严格 1:1 真实物理速度（行人 5km/h=1.389m/s, 马车 14km/h=3.889m/s, 普路小车 60km/h=16.67m/s, 高速小车 100km/h=27.78m/s, 卡车 60/85km/h）
          const isHwSeg = (s.tier === 'highway');
          const vBase = ag.mode === 'ped'
            ? 1.389
            : (ag.isMedievalCart
              ? 3.889
              : (ag.mode === 'truck'
                ? (isHwSeg ? 23.61 : 16.67)
                : (isHwSeg ? 27.78 : Math.min(16.67, Math.max(13.89, s.speed || 16.67)))));
          const stepDt = this._dtEntitySec || dtMove;
          ag.sOnEdge += vBase * stepDt;
          if (ag.mode !== 'ped' && s.edgeId !== undefined && this.edges[s.edgeId]) {
            const ed = this.edges[s.edgeId];
            ed.liveVehCount = (ed.liveVehCount || 0) + 1;
            ed.liveVehEMA = Math.min(12, Math.max(ed.liveVehEMA || 0, ed.liveVehCount));
          }

          let hopGuard = 0;
          while (s && ag.sOnEdge >= s.len && hopGuard < 160) {
            ag.sOnEdge -= s.len;
            ag.edgeIdx++;
            hopGuard++;
            if (ag.edgeIdx >= segs.length) {
              // 抵达目的地：进楼即释放道路实体与路径，无任何倒计时，O(1) 归入对应室内池！
              ag.x = s.bx;
              ag.y = s.by;
              const toWork = (ag.state === 'going');
              ag.state = toWork ? 'at_work' : 'at_home';
              if (!toWork) ag.tripsCompleted++;
              ag.edgeIdx = 0;
              ag.sOnEdge = 0;
              if (ag.id !== this.selectedAgentId) ag.activeSegs = null;
              if (ag.retireOnArrival && ag.id !== this.selectedAgentId) {
                const cIdx = this.citizens.indexOf(ag);
                if (cIdx >= 0) this.citizens.splice(cIdx, 1);
              } else {
                (toWork ? workPool : homePool).push(ag);
              }
              onRoad[i] = onRoad[onRoad.length - 1];
              onRoad.pop();
              s = null;
              break;
            }
            s = segs[ag.edgeIdx];
          }

          if (s) {
            const t = Math.max(0, Math.min(1, ag.sOnEdge / Math.max(1e-4, s.len)));
            ag.x = s.ax + s.dx * s.len * t;
            ag.y = s.ay + s.dy * s.len * t;
            ag.curTier = s.tier || 'minor';
          }
        }

        // B. 严格 O(1) 按需随机抽调上路（室内池 0 遍历！每帧最多抽 8 人，受早晚高峰潮汐偏向调节）
        const targetOnRoad = Math.min(1350, Math.max(100, Math.round(this.citizens.length * 0.11 * (this._waveMult || 1))));
        const deficit = targetOnRoad - onRoad.length;
        const draws = deficit > 0 ? Math.min(8, deficit) : 0;
        // 昼夜潮汐偏向：sin > 0 偏向早高峰（多从在家池抽人去上班），sin < 0 偏向晚高峰（多从上班池抽人回家）
        const rushBias = 0.5 + 0.28 * Math.sin(this._simClock * 0.035);
        for (let d = 0; d < draws; d++) {
          const wantHome = (homePool.length > 0) && (workPool.length === 0 || this._fastRand01() < rushBias);
          const srcPool = wantHome ? homePool : workPool;
          if (!srcPool.length) break;
          const rIdx = Math.floor(this._fastRand01() * srcPool.length);
          const ag = srcPool[rIdx];
          // O(1) swap-remove
          srcPool[rIdx] = srcPool[srcPool.length - 1];
          srcPool.pop();
          if (ag.retireOnArrival && ag.id !== this.selectedAgentId) {
            const cIdx = this.citizens.indexOf(ag);
            if (cIdx >= 0) this.citizens.splice(cIdx, 1);
            continue;
          }
          ag.state = wantHome ? 'going' : 'returning';
          this._refreshAgentLegOnDeparture(ag);
          if (ag.activeSegs && ag.activeSegs.length >= 2) {
            onRoad.push(ag);
          } else {
            ag.state = wantHome ? 'at_home' : 'at_work';
            srcPool.push(ag);
          }
        }

        this.stats.rosterCount = this.citizens.length;
        this.stats.atHomeCount = homePool.length;
        this.stats.atWorkCount = workPool.length;
        this.stats.onRoadCount = onRoad.length;
        this.stats.totalAgents = onRoad.length;
        this.stats.bucketScanned = 0; // 严格 O(1)：每帧室内遍历数恒为 0！
        // OPEN-22: 把工业物流卡车/马车也计入所在道路的实时车流，同时刷新选中工业车的坐标
        const pf = sim && sim.playerFactory;
        if (pf && pf.active && this.edges.length) {
          const allH = [pf.rawHaulers, pf.buildHaulers, pf.goodsDistHaulers];
          for (let li = 0; li < allH.length; li++) {
            const list = allH[li];
            if (!list || !list.length) continue;
            for (let hi = 0; hi < list.length; hi++) {
              const h = list[hi];
              if (!h || h.vehicleMode === 'porter' || !Number.isFinite(h.x)) continue;
              // 轻量绑定：优先复用上次命中的边，超距再做一次快速抽样匹配
              let eid = h._trafficEdgeId;
              if (eid === undefined || !this.edges[eid] || Math.hypot(h.x - this.edges[eid].ax, h.y - this.edges[eid].ay) > (this.edges[eid].len + 65)) {
                let bestD = 95, bestE = -1;
                const stride = this.edges.length > 2500 ? Math.ceil(this.edges.length / 1800) : 1;
                for (let ei = 0; ei < this.edges.length; ei += stride) {
                  const ed = this.edges[ei];
                  const mx = (ed.ax + ed.bx) * 0.5, my = (ed.ay + ed.by) * 0.5;
                  const d = Math.hypot(h.x - mx, h.y - my);
                  if (d < bestD) { bestD = d; bestE = ei; }
                }
                eid = bestE;
                h._trafficEdgeId = eid;
              }
              if (eid >= 0 && this.edges[eid]) {
                const ed = this.edges[eid];
                ed.liveVehCount = (ed.liveVehCount || 0) + 1;
                ed.liveVehEMA = Math.min(12, Math.max(ed.liveVehEMA || 0, ed.liveVehCount));
              }
            }
          }
        }
        if (this.selectedAgent && this.selectedAgent.isPfHauler && this.selectedAgent.haulerRef) {
          const hr = this.selectedAgent.haulerRef;
          this.selectedAgent.x = hr.x;
          this.selectedAgent.y = hr.y;
        }
        this.stats.lastStepMs = +(((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - tStep0).toFixed(3);
      }

      // Pump async rate-limited queue & advance 64-agent Pinned Pool
      if (this.nodes.length && this.pipeline.queue.length) {
        this.pipeline.pump(this.nodes, this.edges, this.compId, this._realClock);
      }
      for (let i = 0; i < this.pinnedAgents.length; i++) {
        const ag = this.pinnedAgents[i];
        if (!ag.edgePath || !ag.edgePath.length) continue;
        const e = this.edges[ag.edgePath[ag.edgeIdxInPath]];
        if (!e) continue;
        ag.sOnEdge += e.speed * this._dtTraffic * 1.8;
        while (ag.sOnEdge >= e.len && ag.edgeIdxInPath < ag.edgePath.length - 1) {
          ag.sOnEdge -= e.len; ag.edgeIdxInPath++;
        }
        const ce = this.edges[ag.edgePath[ag.edgeIdxInPath]];
        if (ce) {
          const t = Math.min(1, ag.sOnEdge / Math.max(1, ce.len));
          ag.x = ce.ax + ce.dx * ce.len * t + ce.nx * ce.laneOff;
          ag.y = ce.ay + ce.dy * ce.len * t + ce.ny * ce.laneOff;
        }
        if (ag.edgeIdxInPath >= ag.edgePath.length - 1 && ag.sOnEdge >= (ce ? ce.len : 0)) {
          const tmp = ag.srcNode; ag.srcNode = ag.dstNode; ag.dstNode = tmp;
          ag.edgePath = null; ag.edgeIdxInPath = 0; ag.sOnEdge = 0; ag.waitingPath = true;
          this.pipeline.request(ag.srcNode, ag.dstNode, this._graphVersion, this._realClock, (path) => {
            ag.edgePath = path; ag.waitingPath = false;
          });
        }
      }

      // Cold-start safe shadow cleanup & topology dirty detection
      if (this._shadow && (this._shadow.zones.length < 2 || this._shadow.edges.length === 0)) {
        this._shadow = null;
      }
      const built = (sim.stats && sim.stats.builtSegs) || 0;
      const hwCnt = (sim.timedHighways && sim.timedHighways.length) || 0;
      const isMed = Boolean(sim.isMedieval);
      const carReadyNow = Boolean(!isMed && sim.tech && sim.tech.hasUnlocked('e3_mine2') && sim.economy && sim.economy.craftedFleet && (sim.economy.craftedFleet.car || 0) >= 8);
      const carStateChanged = (carReadyNow !== Boolean(this._lastCarReady));
      if (built !== this._lastBuiltSegs || hwCnt !== this._lastHwCount || carStateChanged) {
        this._computePopulationAndCarRate(sim);
        // RL33: 汽车刚投产时立刻为已有走廊注入基础 carFlow 并同步放行首批私家车，无需苦等几十帧 Shadow 重建！
        if (carReadyNow && carStateChanged && this.tripRoutes && this.tripRoutes.length) {
          for (let ri = 0; ri < this.tripRoutes.length; ri++) {
            const rt = this.tripRoutes[ri];
            if (rt && !(rt.carFlow > 0.2)) {
              rt.carFlow = Math.max(2.0, (rt.pedFlow || 0) * 0.35 + (rt.truckFlow || 0) * 0.5);
            }
          }
          this._syncContinuousTripAgents(this.tripRoutes, this.stats.hasHighways, isMed, sim);
        }
      }
      const needInitial = (this.edges.length === 0 && built >= 6);
      const segDelta = Math.abs(built - this._lastBuiltSegs);
      const rebuildSegTh = built > 4000 ? Math.max(600, this._lastBuiltSegs * 0.22) : (built > 2500 ? Math.max(300, this._lastBuiltSegs * 0.16) : Math.max(180, this._lastBuiltSegs * 0.12));
      const rebuildCooldownMs = built > 4000 ? 12000 : (built > 2500 ? 7500 : 4000);
      if (needInitial || this._lastBuiltSegs < 0 || isMed !== this._lastEraFlag || hwCnt !== this._lastHwCount || carStateChanged || segDelta >= rebuildSegTh) {
        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (!this._shadow && (needInitial || carStateChanged || now - this._lastRebuildTime > rebuildCooldownMs || this._lastBuiltSegs < 0)) {
          this._lastBuiltSegs = built;
          this._lastHwCount = hwCnt;
          this._lastEraFlag = isMed;
          this._lastCarReady = carReadyNow;
          this._lastRebuildTime = now;
          this._msaDirty = true;
        }
      }

      if (this._msaDirty && !this._shadow) {
        this._startShadowBuild(sim);
        return;
      }

      // Time-sliced shadow MSA + 3-Hop LTM Spillback + Capacity Drop + Route Extraction
      if (this._shadow && this._shadow.zones.length > 1 && this._shadow.edges.length > 0) {
        const sh = this._shadow;
        const tStart = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        while (sh.cursor < sh.zones.length) {
          this._runShadowDijkstra(sh, sh.cursor);
          sh.cursor++;
          const elapsed = ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - tStart;
          if (elapsed >= 2.2) break;
        }

        if (sh.cursor >= sh.zones.length) {
          sh.iter++;
          const alpha = sh.isWarmStart ? 0.35 : (1 / sh.iter);
          const isMedNow = Boolean(sim.isMedieval);
          const truckPCU = isMedNow ? 1.8 : 2.2;
          let sumVC = 0, usedEdges = 0, congCnt = 0, capDropCnt = 0;

          const originOver = new Float32Array(sh.edges.length);
          for (let i = 0; i < sh.edges.length; i++) {
            const e = sh.edges[i];
            e.carFlow = (1 - alpha) * e.carFlow + alpha * sh.accumCar[i];
            e.truckFlow = (1 - alpha) * e.truckFlow + alpha * sh.accumTruck[i];
            e.pedFlow = (1 - alpha) * e.pedFlow + alpha * sh.accumPed[i];
            e.pcuFlow = e.carFlow * 1.0 + e.truckFlow * truckPCU;
            const dropMult = e.capDropped ? 0.90 : 1.0;
            const effCap = Math.max(40, e.cap * (1 - (e.nodePenalty || 0)) * dropMult);
            const bvc = e.pcuFlow / effCap;
            e.baseVC = bvc;
            if (bvc > 1.05) originOver[i] = bvc - 1.05;
          }

          // 3-Hop Self-Excitation-Free LTM Spillback
          const spillPrev = new Float32Array(sh.edges.length);
          const spillCur = new Float32Array(sh.edges.length);
          for (let hop = 0; hop < 3; hop++) {
            for (let uIdx = 0; uIdx < sh.edges.length; uIdx++) {
              const eu = sh.edges[uIdx];
              const outs = sh.nodes[eu.v].out;
              if (!outs || !outs.length) continue;
              let sumOutPCU = 0;
              for (let k = 0; k < outs.length; k++) {
                const ed = sh.edges[outs[k]];
                if (ed.v !== eu.u) sumOutPCU += ed.pcuFlow + 1;
              }
              let maxSpill = spillPrev[uIdx];
              for (let k = 0; k < outs.length; k++) {
                const dIdx = outs[k];
                const ed = sh.edges[dIdx];
                if (ed.v === eu.u) continue;
                const srcVal = Math.max(originOver[dIdx], spillPrev[dIdx]);
                if (srcVal <= 0.01) continue;
                const turnShare = sumOutPCU > 0 ? Math.max(0.25, (ed.pcuFlow + 1) / sumOutPCU) : 0.5;
                const prop = 0.65 * turnShare * srcVal;
                if (prop > maxSpill) maxSpill = prop;
              }
              spillCur[uIdx] = Math.min(1.2, maxSpill);
            }
            spillPrev.set(spillCur);
          }

          let spillCnt = 0;
          const bCandidates = [];
          for (let i = 0; i < sh.edges.length; i++) {
            const e = sh.edges[i];
            e.spill = spillCur[i];
            e.effVC = e.baseVC + e.spill;
            e.vc = e.effVC;
            if (e.spill >= 0.08) spillCnt++;
            if (!e.capDropped && e.effVC > 1.08) e.capDropped = true;
            else if (e.capDropped && e.effVC < 0.92) e.capDropped = false;
            if (e.capDropped) capDropCnt++;
            const vcClamped = Math.min(2.6, e.effVC);
            const bprMult = 1 + 0.15 * vcClamped * vcClamped * vcClamped * vcClamped;
            e.tCur = e.t0 * bprMult;
            e.speed = Math.max(1.8, e.v0 / bprMult);
            if (e.pcuFlow > 5) {
              sumVC += e.effVC; usedEdges++;
              if (e.effVC >= 0.85) congCnt++;
            }
            if (e.effVC >= 1.05 && e.pcuFlow > 60) bCandidates.push(e);
          }

          bCandidates.sort((a, b) => b.effVC - a.effVC);
          const topB = [];
          for (let i = 0; i < bCandidates.length && topB.length < 3; i++) {
            const e = bCandidates[i];
            const mx = (e.ax + e.bx) * 0.5, my = (e.ay + e.by) * 0.5;
            if (topB.some((b) => Math.hypot(b.x - mx, b.y - my) < 480)) continue;
            const totFlow = Math.max(1, e.carFlow + e.truckFlow * truckPCU);
            const truckPct = Math.round(((e.truckFlow * truckPCU) / totFlow) * 100);
            const cause = e.spill >= 0.15 ? '下游瓶颈倒灌' : (truckPct >= 45 ? `工业橙车${truckPct}%混行` : (e.nodePenalty >= 0.22 ? '平交口过密冲突' : '主干通勤过载'));
            const advice = truckPct >= 45 ? '建议铁路站分流' : (e.nodePenalty >= 0.22 ? '建议修立交/扩道' : '建议平行高速分流');
            topB.push({ rank: topB.length + 1, x: mx, y: my, effVC: +e.effVC.toFixed(2), truckPct, spill: +e.spill.toFixed(2), cause, advice });
          }

          // Final iteration: pair up bidirectional ZoneTripRoutes & spawn real continuous TripAgents!
          if (sh.iter >= sh.maxIters) {
            const tripRoutes = [];
            const visitedPairs = new Set();
            for (const [k, rec] of sh.routeMap.entries()) {
              const revKey = `${rec.toZone.id}_${rec.fromZone.id}`;
              if (visitedPairs.has(k) || visitedPairs.has(revKey)) continue;
              visitedPairs.add(k);
              const rev = sh.routeMap.get(revKey);
              // If reverse path exists use it; otherwise reverse goEdges via opposite directed edge lookup
              const backEdges = (rev && rev.edges.length >= 2) ? rev.edges : rec.edges.slice().reverse().map((eid) => (eid ^ 1));
              tripRoutes.push({
                fromZone: rec.fromZone,
                toZone: rec.toZone,
                goEdges: rec.edges,
                backEdges,
                carFlow: rec.carFlow + (rev ? rev.carFlow : 0),
                truckFlow: rec.truckFlow + (rev ? rev.truckFlow : 0),
                pedFlow: rec.pedFlow + (rev ? rev.pedFlow : 0),
              });
            }

            this._anchorPersistentZoneUids(sh.zones);
            this.nodes = sh.nodes;
            this.edges = sh.edges;
            this.compId = sh.compId;
            this.zones = sh.zones;
            this.tazList = sh.zones;
            this.odPairs = sh.odPairs;
            this.tazTimeMatrix = sh.tazTimeMatrix;
            this.tripRoutes = tripRoutes;
            this.topBottlenecks = topB;
            this._graphVersion++;

            this.stats.tazCount = sh.zones.length;
            this.stats.edgeCount = sh.edges.length;
            this.stats.routeCount = tripRoutes.length;
            this.stats.avgVC = usedEdges ? +(sumVC / usedEdges).toFixed(2) : 0;
            this.stats.congestedEdges = congCnt;
            this.stats.spillbackEdges = spillCnt;
            this.stats.capDroppedEdges = capDropCnt;
            this.stats.bottleneckCount = topB.length;
            this.stats.tazMatrixBytes = sh.tazTimeMatrix.byteLength;
            this.stats.msaDone = true;

            this._syncContinuousTripAgents(tripRoutes, this.stats.hasHighways, isMedNow, sim);
            this._shadow = null;
          } else {
            sh.accumCar.fill(0);
            sh.accumTruck.fill(0);
            sh.accumPed.fill(0);
            sh.cursor = 0;
          }
        }
      }
    }

    render(renderer) {
      if (!this.enabled || !renderer || !renderer.ctx) return;
      const ctx = renderer.ctx;
      const sim = renderer.sim;
      const z = renderer.cam.zoom;
      const cw = renderer.canvas.width;
      const ch = renderer.canvas.height;

      const lodLevel = z < 0.14 ? 0 : (z < 0.36 ? 1 : 2);
      this.stats.lodLevel = lodLevel;
      this.stats.lodLabel = lodLevel === 0 ? 'LOD0 宏观·仅铁海干线' : (lodLevel === 1 ? 'LOD1 中景·真实车流' : 'LOD2 近景·全量往返');

      const pTL = renderer.screenToWorld(-50, -50);
      const pBR = renderer.screenToWorld(cw + 50, ch + 50);
      const vx0 = Math.min(pTL.x, pBR.x), vx1 = Math.max(pTL.x, pBR.x);
      const vy0 = Math.min(pTL.y, pBR.y), vy1 = Math.max(pTL.y, pBR.y);

      // 1. 《天际线》同款纯道路贴合四色热力图（零建筑外溢！）
      const isRoadView = Boolean(renderer.trafficBlueprintMode);
      const drawCong = this.showCongestionMap || isRoadView || (lodLevel === 0 && this.edges.length > 0);
      if (drawCong && this.edges.length) {
        ctx.save();
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'round';
        const tierW = {
          highway:  Math.max(2.6, 8.2 * z),
          major:    Math.max(2.2, 6.2 * z),
          arterial: Math.max(1.7, 4.4 * z),
          minor:    Math.max(1.2, 2.6 * z),
          medieval: Math.max(1.3, 3.0 * z),
        };
        const fullHeatmap = this.showCongestionMap || isRoadView;
        const alpha = fullHeatmap ? 0.92 : 0.72;
        const colors = [
          `rgba(34, 197, 94, ${alpha})`,
          `rgba(250, 204, 21, ${alpha})`,
          `rgba(249, 115, 22, ${alpha})`,
          `rgba(239, 68, 68, ${alpha})`,
        ];
        const groups = {};
        let phantomCong = 0;
        let liveCong = 0;
        for (let i = 0; i < this.edges.length; i++) {
          const e = this.edges[i];
          const liveEMA = e.liveVehEMA || 0;
          const rawV = e.effVC !== undefined ? e.effVC : (e.vc || 0);
          // OPEN-22 / RL34: 真实有车才允许显示缓行/拥堵！空路(liveVehEMA < 0.15)严禁涂成黄/橙/红假堵车！
          const v = liveEMA < 0.15
            ? Math.min(0.28, rawV * 0.25)
            : Math.min(1.45, Math.max(0.38 + liveEMA * 0.22, Math.min(rawV, 0.55 + liveEMA * 0.28)));
          e.displayVC = v;
          if (v >= 0.40) {
            if (liveEMA < 0.15) phantomCong++;
            else liveCong++;
          }
          if (!fullHeatmap && liveEMA < 0.15 && e.pcuFlow < 20) continue;
          if (Math.max(e.ax, e.bx) < vx0 || Math.min(e.ax, e.bx) > vx1 || Math.max(e.ay, e.by) < vy0 || Math.min(e.ay, e.by) > vy1) continue;
          const b = v < 0.40 ? 0 : (v < 0.78 ? 1 : (v < 1.12 ? 2 : 3));
          const tKey = tierW[e.tier] ? e.tier : 'minor';
          const gk = `${tKey}_${b}`;
          let arr = groups[gk];
          if (!arr) { arr = { tier: tKey, b, segs: [] }; groups[gk] = arr; }
          arr.segs.push(e);
        }
        for (let b = 0; b < 4; b++) {
          for (const tKey of ['minor', 'medieval', 'arterial', 'major', 'highway']) {
            const g = groups[`${tKey}_${b}`];
            if (!g || !g.segs.length) continue;
            ctx.beginPath();
            for (let i = 0; i < g.segs.length; i++) {
              const e = g.segs[i];
              const off = Math.min(e.laneOff * 0.28, 2.2);
              const s0 = renderer.worldToScreen(e.ax + e.nx * off, e.ay + e.ny * off);
              const s1 = renderer.worldToScreen(e.bx + e.nx * off, e.by + e.ny * off);
              ctx.moveTo(s0.x, s0.y);
              ctx.lineTo(s1.x, s1.y);
            }
            ctx.strokeStyle = colors[b];
            ctx.lineWidth = tierW[tKey];
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 2. Render Real Continuous Round-Trip TripAgents (strictly obeying LOD 0/1/2!)
      const pedPts = [];
      const carPts = [];
      const truckPts = [];

      if (lodLevel >= 1 && this.tripAgents.length) {
        const showPeds = (lodLevel >= 2);
        const lod1Half = (lodLevel === 1);
        for (let i = 0; i < this.tripAgents.length; i++) {
          const ag = this.tripAgents[i];
          if (ag.state === 'at_work' || ag.state === 'at_home' || ag.state === 'staying' || ag.state === 'resting') continue;
          if (ag.mode === 'ped' && !showPeds) continue;
          // OPEN-26 / RL35: 按终身不变的 ag.id 奇偶抽稀，绝不按数组下标步进，彻底根除 O(1) swap-remove 引起的高频闪烁！
          if (lod1Half && ag.id !== this.selectedAgentId && (ag.id & 1) !== 0) continue;
          // v10.8.0 严禁在被当前视图层级隐藏的道路上绘制行人/车辆（彻底根除空地虚空走人！）
          const vStage = (renderer && typeof renderer.viewStage === 'number') ? renderer.viewStage : 3;
          if (vStage < 3 && ag.curTier === 'minor') continue;
          if (vStage < 2 && ag.curTier === 'arterial') continue;
          if (ag.x < vx0 || ag.x > vx1 || ag.y < vy0 || ag.y > vy1) continue;
          const sp = renderer.worldToScreen(ag.x, ag.y);
          if (ag.mode === 'ped') pedPts.push(sp.x, sp.y);
          else if (ag.mode === 'car') carPts.push(sp.x, sp.y);
          else truckPts.push(sp.x, sp.y);
        }
      }

      // Antigravity01 性能优化：预烘焙 24x24 离屏 Sprite，将 LOD2 每帧数百次矢量 arc()+fill()+stroke() 降为纯 GPU drawImage 贴图
      if (!this._trafficSprites && typeof document !== 'undefined') {
        const mkDot = (fill, stroke) => {
          const c = document.createElement('canvas');
          c.width = 24; c.height = 24;
          const g = c.getContext('2d');
          g.beginPath();
          g.arc(12, 12, 8.8, 0, Math.PI * 2);
          g.fillStyle = fill;
          g.fill();
          if (stroke) {
            g.strokeStyle = stroke;
            g.lineWidth = 2.6;
            g.stroke();
          }
          return c;
        };
        this._trafficSprites = {
          ped: mkDot('#f472b6', null),
          pedC: mkDot('#f472b6', '#0f172a'),
          car: mkDot('#22c55e', null),
          carC: mkDot('#4ade80', '#0f172a'),
          truck: mkDot('#f97316', null),
          truckC: mkDot('#fb923c', '#0f172a'),
        };
      }
      const spBank = this._trafficSprites;

      ctx.save();
      if (pedPts.length) {
        const rPed = Math.max(1.8, Math.min(3.8, 2.4 * z));
        if (spBank) {
          const spr = drawCong ? spBank.pedC : spBank.ped;
          const half = rPed * (12 / 8.8);
          const sz = half * 2;
          for (let i = 0; i < pedPts.length; i += 2) {
            ctx.drawImage(spr, pedPts[i] - half, pedPts[i + 1] - half, sz, sz);
          }
        } else {
          ctx.beginPath();
          for (let i = 0; i < pedPts.length; i += 2) {
            ctx.moveTo(pedPts[i] + rPed, pedPts[i + 1]);
            ctx.arc(pedPts[i], pedPts[i + 1], rPed, 0, Math.PI * 2);
          }
          ctx.fillStyle = '#f472b6';
          ctx.fill();
          if (drawCong) { ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 0.8; ctx.stroke(); }
        }
      }
      if (carPts.length) {
        const rCar = Math.max(2.2, Math.min(5.0, 3.5 * z));
        if (spBank) {
          const spr = drawCong ? spBank.carC : spBank.car;
          const half = rCar * (12 / 8.8);
          const sz = half * 2;
          for (let i = 0; i < carPts.length; i += 2) {
            ctx.drawImage(spr, carPts[i] - half, carPts[i + 1] - half, sz, sz);
          }
        } else {
          ctx.beginPath();
          for (let i = 0; i < carPts.length; i += 2) {
            ctx.moveTo(carPts[i] + rCar, carPts[i + 1]);
            ctx.arc(carPts[i], carPts[i + 1], rCar, 0, Math.PI * 2);
          }
          ctx.fillStyle = drawCong ? '#4ade80' : '#22c55e';
          ctx.fill();
          if (drawCong) { ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.0; ctx.stroke(); }
        }
      }
      if (truckPts.length) {
        const rTruck = Math.max(2.5, Math.min(5.8, 4.1 * z));
        if (spBank) {
          const spr = drawCong ? spBank.truckC : spBank.truck;
          const half = rTruck * (12 / 8.8);
          const sz = half * 2;
          for (let i = 0; i < truckPts.length; i += 2) {
            ctx.drawImage(spr, truckPts[i] - half, truckPts[i + 1] - half, sz, sz);
          }
        } else {
          ctx.beginPath();
          for (let i = 0; i < truckPts.length; i += 2) {
            ctx.moveTo(truckPts[i] + rTruck, truckPts[i + 1]);
            ctx.arc(truckPts[i], truckPts[i + 1], rTruck, 0, Math.PI * 2);
          }
          ctx.fillStyle = drawCong ? '#fb923c' : '#f97316';
          ctx.fill();
          if (drawCong) { ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.1; ctx.stroke(); }
        }
      }

      // 3. Pinned Agent Pool
      for (let i = 0; i < this.pinnedAgents.length; i++) {
        const ag = this.pinnedAgents[i];
        const sp = renderer.worldToScreen(ag.x, ag.y);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, Math.max(4.5, 6 * z), 0, Math.PI * 2);
        ctx.fillStyle = ag.kind === 'truck' ? '#f97316' : '#22c55e';
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // 4. 火车：橙色矩形条（严格要求铁路已建成且机车厂已造出至少 1 台机车！）
      const allRailLines = [];
      const craftedLocos = (sim && sim.economy && sim.economy.craftedFleet) ? Math.floor(sim.economy.craftedFleet.locomotive || 0) : 0;
      const hasTrainTech = Boolean(!sim || !sim.tech || sim.tech.hasUnlocked('e2_train'));
      if (sim && !sim.isMedieval && hasTrainTech && craftedLocos > 0 && sim.railNet && sim.railNet.showRail !== false && sim.railNet.lines) {
        for (const rl of sim.railNet.lines) {
          if (rl && rl.state === 'built') allRailLines.push(rl);
        }
      }

      let trainCount = 0;
      if (allRailLines.length) {
        const tLenPx = Math.max(15, Math.min(44, 64 * z));
        const tWidPx = Math.max(3.5, Math.min(8.5, 9.5 * z));
        for (let li = 0; li < allRailLines.length && trainCount < craftedLocos; li++) {
          const line = allRailLines[li];
          const pts = line.pts;
          if (!pts || pts.length < 3) continue;
          const totalLen = line.lengthM || this._polyLen(pts);
          if (totalLen < 200) continue;
          const nTrains = Math.min(craftedLocos - trainCount, Math.max(1, Math.min(3, Math.round(totalLen / 2400))));
          for (let ti = 0; ti < nTrains; ti++) {
            // OPEN-36 / RL41: 1× 实体真实火车速度（现代 150km/h=41.67m/s, 早期蒸汽 80km/h=22.22m/s）× 实体秒 _simClock
            const trainSpdMps = (sim && sim.tech && (sim.tech.hasUnlocked('e3_oil') || sim.tech.hasUnlocked('e2_power1'))) ? 41.67 : 22.22;
            const rawDist = (this._simClock * trainSpdMps + (ti / nTrains) * totalLen + li * 370) % (totalLen * 2);
            const dist = rawDist <= totalLen ? rawDist : (2 * totalLen - rawDist);
            const pose = this._samplePolyline(pts, dist);
            if (!pose || pose.x < vx0 - 150 || pose.x > vx1 + 150 || pose.y < vy0 - 150 || pose.y > vy1 + 150) continue;
            const sp = renderer.worldToScreen(pose.x, pose.y);
            ctx.save();
            ctx.translate(sp.x, sp.y);
            ctx.rotate(pose.ang);
            ctx.fillStyle = '#f97316';
            ctx.strokeStyle = '#7c2d12';
            ctx.lineWidth = 1.1;
            ctx.fillRect(-tLenPx * 0.5, -tWidPx * 0.5, tLenPx, tWidPx);
            ctx.strokeRect(-tLenPx * 0.5, -tWidPx * 0.5, tLenPx, tWidPx);
            ctx.restore();
            trainCount++;
          }
        }
      }

      // 5. 轮船/轮渡：黄色厚矩形（严格要求港口解锁且造船坞已建造出至少 1 艘船只！）
      let shipCount = 0;
      const craftedShips = (sim && sim.economy && sim.economy.craftedFleet) ? Math.floor(sim.economy.craftedFleet.ship || 0) : 0;
      const hasSteelShipTech = Boolean(!sim || !sim.tech || sim.tech.hasUnlocked('e2_steelship'));
      if (sim && hasSteelShipTech && craftedShips > 0 && sim.maritimeNet && sim.maritimeNet.showMaritime !== false && sim.maritimeNet.lanes && sim.maritimeNet.lanes.length) {
        const sLenPx = Math.max(11, Math.min(26, 36 * z));
        const sWidPx = Math.max(6.8, Math.min(16, 21 * z));
        for (let li = 0; li < sim.maritimeNet.lanes.length && shipCount < craftedShips; li++) {
          const lane = sim.maritimeNet.lanes[li];
          const pts = lane.pts;
          if (!pts || pts.length < 3) continue;
          const totalLen = this._polyLen(pts);
          if (totalLen < 200) continue;
          const nShips = Math.min(craftedShips - shipCount, lane.kind === 'external' ? 2 : 1);
          for (let si = 0; si < nShips; si++) {
            // OPEN-36 / RL41: 1× 实体真实轮船速度（35km/h ≈ 18.9节 = 9.722m/s）× 实体秒 _simClock
            const shipSpdMps = 9.722;
            const rawDist = (this._simClock * shipSpdMps + (si / nShips) * totalLen + li * 420) % (totalLen * 2);
            const dist = rawDist <= totalLen ? rawDist : (2 * totalLen - rawDist);
            const pose = this._samplePolyline(pts, dist);
            if (!pose || pose.x < vx0 - 150 || pose.x > vx1 + 150 || pose.y < vy0 - 150 || pose.y > vy1 + 150) continue;
            const sp = renderer.worldToScreen(pose.x, pose.y);
            ctx.save();
            ctx.translate(sp.x, sp.y);
            ctx.rotate(pose.ang);
            ctx.fillStyle = '#facc15';
            ctx.strokeStyle = '#854d0e';
            ctx.lineWidth = 1.2;
            ctx.fillRect(-sLenPx * 0.5, -sWidPx * 0.5, sLenPx, sWidPx);
            ctx.strokeRect(-sLenPx * 0.5, -sWidPx * 0.5, sLenPx, sWidPx);
            ctx.restore();
            shipCount++;
          }
        }
      }

      // 6. Top 3 Bottleneck Diagnostic Callout Badges
      if ((isRoadView || this.showCongestionMap) && this.topBottlenecks.length) {
        ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        for (let bi = 0; bi < this.topBottlenecks.length; bi++) {
          const b = this.topBottlenecks[bi];
          if (b.x < vx0 || b.x > vx1 || b.y < vy0 || b.y > vy1) continue;
          const sp = renderer.worldToScreen(b.x, b.y);
          const lbl = `⚠ 堵点#${b.rank} V/C ${b.effVC} · ${b.cause}`;
          const tw = ctx.measureText ? ctx.measureText(lbl).width : 140;
          ctx.fillStyle = 'rgba(127, 29, 29, 0.90)';
          ctx.strokeStyle = '#fca5a5';
          ctx.lineWidth = 1.2;
          ctx.fillRect(sp.x + 8, sp.y - 18, tw + 12, 20);
          ctx.strokeRect(sp.x + 8, sp.y - 18, tw + 12, 20);
          ctx.fillStyle = '#fef2f2';
          ctx.fillText(lbl, sp.x + 14, sp.y - 4);
        }
      }

      // 7. Cities: Skylines 风格选中实体完整路线高亮（已走虚线 + 接下来要走的高亮箭头实线 + 起终点大头针）
      this._renderSelectedAgentRoute(ctx, renderer);

      ctx.restore();

      this.stats.activePeds = pedPts.length >> 1;
      this.stats.activeCars = carPts.length >> 1;
      this.stats.activeTrucks = truckPts.length >> 1;
      this.stats.activeTrains = trainCount;
      this.stats.activeShips = shipCount;
    }

    _renderSelectedAgentRoute(ctx, renderer) {
      // 短暂显示点击磁吸反馈波纹，帮助手机用户感知触控落点
      if (this._tapRipple) {
        const age = this._realClock - this._tapRipple.t;
        if (age >= 0 && age < 0.45) {
          const spR = renderer.worldToScreen(this._tapRipple.wx, this._tapRipple.wy);
          const frac = age / 0.45;
          ctx.save();
          ctx.beginPath();
          ctx.arc(spR.x, spR.y, Math.max(8, this._tapRipple.rPx * (0.45 + 0.55 * frac)), 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - frac) * 0.65})`;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        } else if (age >= 0.45) {
          this._tapRipple = null;
        }
      }

      const ag = this.selectedAgent;
      if (!ag) return;
      if (ag.isPfHauler && ag.haulerRef) {
        const h = ag.haulerRef;
        ag.x = h.x; ag.y = h.y;
        ctx.save();
        if (h.path && h.path.pts && h.path.pts.length >= 2) {
          ctx.beginPath();
          for (let pi = 0; pi < h.path.pts.length; pi++) {
            const sp = renderer.worldToScreen(h.path.pts[pi].x, h.path.pts[pi].y);
            if (pi === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
          }
          ctx.strokeStyle = 'rgba(249, 115, 22, 0.85)';
          const _z = (renderer && renderer.cam) ? renderer.cam.zoom : 0.5;
          ctx.lineWidth = Math.max(2.5, 4.0 * _z);
          ctx.setLineDash([6, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        const spH = renderer.worldToScreen(h.x, h.y);
        const pulse = 11 + 3.5 * Math.sin(this._realClock * 5.0);
        ctx.beginPath();
        ctx.arc(spH.x, spH.y, pulse, 0, Math.PI * 2);
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.restore();
        return;
      }
      const isIndoors = (ag.state === 'at_work' || ag.state === 'at_home' || ag.state === 'staying' || ag.state === 'resting');
      if (isIndoors) {
        const spIn = renderer.worldToScreen(ag.x, ag.y);
        const zName = (ag.state === 'at_work' || ag.state === 'staying') ? (ag.workZone && ag.workZone.name) : (ag.homeZone && ag.homeZone.name);
        const iconTxt = (ag.state === 'at_work' || ag.state === 'staying') ? `🏢 市民#${ag.id} 在${zName}上班中 (已进楼释放)` : `🏠 市民#${ag.id} 在${zName}休息中 (已进楼释放)`;
        ctx.save();
        const pulse = 12 + 4 * Math.sin(this._realClock * 4.5);
        ctx.beginPath();
        ctx.arc(spIn.x, spIn.y, pulse, 0, Math.PI * 2);
        ctx.strokeStyle = (ag.state === 'at_work' || ag.state === 'staying') ? '#fbbf24' : '#34d399';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.font = 'bold 11.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        const tw = ctx.measureText ? ctx.measureText(iconTxt).width : 160;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
        ctx.strokeStyle = (ag.state === 'at_work' || ag.state === 'staying') ? '#fbbf24' : '#34d399';
        ctx.lineWidth = 1.6;
        ctx.fillRect(spIn.x + 12, spIn.y - 24, tw + 14, 22);
        ctx.strokeRect(spIn.x + 12, spIn.y - 24, tw + 14, 22);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(iconTxt, spIn.x + 19, spIn.y - 9);
        ctx.restore();
        return;
      }
      const segs = ag.activeSegs;
      if (!segs || !segs.length) return;
      const isReturn = (ag.state === 'returning' || ag.state === 'at_home' || ag.state === 'resting');

      const modeColor = ag.mode === 'ped' ? '#f472b6' : (ag.mode === 'truck' ? '#fbbf24' : '#38bdf8');
      const coreColor = ag.mode === 'ped' ? '#fdf2f8' : (ag.mode === 'truck' ? '#fef9c3' : '#e0f2fe');

      const traveledPts = [];
      const remainPts = [];
      const curIdx = (ag.state === 'staying' || ag.state === 'resting') ? segs.length : ag.edgeIdx;

      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (i < curIdx) {
          if (!traveledPts.length) traveledPts.push(renderer.worldToScreen(s.ax, s.ay));
          traveledPts.push(renderer.worldToScreen(s.bx, s.by));
        } else if (i === curIdx) {
          if (!traveledPts.length) traveledPts.push(renderer.worldToScreen(s.ax, s.ay));
          const spAg = renderer.worldToScreen(ag.x, ag.y);
          traveledPts.push(spAg);
          remainPts.push(spAg);
          remainPts.push(renderer.worldToScreen(s.bx, s.by));
        } else {
          if (!remainPts.length) remainPts.push(renderer.worldToScreen(s.ax, s.ay));
          remainPts.push(renderer.worldToScreen(s.bx, s.by));
        }
      }

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // A. 已走过路线（暗灰虚线）
      if (traveledPts.length >= 2) {
        ctx.save();
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(traveledPts[0].x, traveledPts[0].y);
        for (let i = 1; i < traveledPts.length; i++) ctx.lineTo(traveledPts[i].x, traveledPts[i].y);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.78)';
        ctx.lineWidth = 3.0;
        ctx.stroke();
        ctx.restore();
      }

      // B. 接下来要走的路线（外发光 + 高亮芯线 + 方向箭头）
      if (remainPts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(remainPts[0].x, remainPts[0].y);
        for (let i = 1; i < remainPts.length; i++) ctx.lineTo(remainPts[i].x, remainPts[i].y);
        ctx.strokeStyle = modeColor;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 10.5;
        ctx.stroke();

        ctx.globalAlpha = 0.96;
        ctx.strokeStyle = modeColor;
        ctx.lineWidth = 4.5;
        ctx.stroke();

        ctx.strokeStyle = coreColor;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // 沿剩余路线每隔 52px 绘制清晰行进方向箭头（一眼看清接下来怎么拐弯）
        let acc = 24;
        const stepArrow = 52;
        ctx.fillStyle = coreColor;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.2;
        for (let i = 0; i < remainPts.length - 1; i++) {
          const p0 = remainPts[i], p1 = remainPts[i + 1];
          const seg = Math.hypot(p1.x - p0.x, p1.y - p0.y);
          if (seg < 1) continue;
          const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
          while (acc <= seg) {
            const t = acc / seg;
            const px = p0.x + (p1.x - p0.x) * t;
            const py = p0.y + (p1.y - p0.y) * t;
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(ang);
            ctx.beginPath();
            ctx.moveTo(6.5, 0);
            ctx.lineTo(-4.5, -4.5);
            ctx.lineTo(-2.2, 0);
            ctx.lineTo(-4.5, 4.5);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
            acc += stepArrow;
          }
          acc -= seg;
        }
      }

      // C. 起点 & 目的地大头针标签
      const firstEdge = segs[0];
      const lastEdge = segs[segs.length - 1];
      const originZone = isReturn ? ag.workZone : ag.homeZone;
      const destZone = isReturn ? ag.homeZone : ag.workZone;

      const drawPin = (wx, wy, badge, sub, bg, border) => {
        const sp = renderer.worldToScreen(wx, wy);
        ctx.save();
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 7.5, 0, Math.PI * 2);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.strokeStyle = border;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        const txt = `${badge} · ${sub}`;
        const tw = ctx.measureText ? ctx.measureText(txt).width : 90;
        const bx = sp.x + 10, by = sp.y - 22;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.strokeStyle = border;
        ctx.lineWidth = 1.4;
        ctx.fillRect(bx, by, tw + 12, 20);
        ctx.strokeRect(bx, by, tw + 12, 20);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(txt, bx + 6, by + 14);
        ctx.restore();
      };

      if (firstEdge) {
        drawPin(firstEdge.ax, firstEdge.ay, '起', originZone ? originZone.name : '起点', '#059669', '#6ee7b7');
      }
      if (lastEdge) {
        // 目的地脉冲外圈
        const spEnd = renderer.worldToScreen(lastEdge.bx, lastEdge.by);
        const pulse = 10 + 5 * Math.sin(this._realClock * 5.0);
        ctx.beginPath();
        ctx.arc(spEnd.x, spEnd.y, pulse, 0, Math.PI * 2);
        ctx.strokeStyle = modeColor;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        drawPin(lastEdge.bx, lastEdge.by, '终', destZone ? destZone.name : '目的地', '#e11d48', '#fda4af');
      }

      // D. 选中车辆/行人自身高亮脉冲靶环
      const spAg = renderer.worldToScreen(ag.x, ag.y);
      const agPulse = 11 + 3.5 * Math.sin(this._realClock * 6.5);
      ctx.beginPath();
      ctx.arc(spAg.x, spAg.y, agPulse, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(spAg.x, spAg.y, 6.2, 0, Math.PI * 2);
      ctx.fillStyle = modeColor;
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.0;
      ctx.stroke();

      ctx.restore();
    }

    _polyLen(pts) {
      let s = 0;
      for (let i = 0; i < pts.length - 1; i++) s += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      return s;
    }

    _samplePolyline(pts, dist) {
      let acc = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const seg = Math.hypot(b.x - a.x, b.y - a.y);
        if (acc + seg >= dist && seg > 1e-4) {
          const t = (dist - acc) / seg;
          return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ang: Math.atan2(b.y - a.y, b.x - a.x) };
        }
        acc += seg;
      }
      const last = pts[pts.length - 1], prev = pts[pts.length - 2];
      return { x: last.x, y: last.y, ang: Math.atan2(last.y - prev.y, last.x - prev.x) };
    }
  }

  window.ZoneEntity = ZoneEntity;
  window.TripAgent = TripAgent;
  window.UrbanTrafficLab = UrbanTrafficLab;
})();
