/**
 * @file field/tensor_field.js
 * @description 统一张量场与城市发展吸引/排斥势场 A(x,y) ∈ [-1, +1] 管理器。
 * 依赖：core/noise.js、field/tensor.js、roads/highway_network.js。
 * 职责：聚合局部网格/径向基场源、高速公路切线吸附、FBM 自然弯曲扰动，并输出统一城市发展吸引度与密度。
 * @version 4.5.0
 */
(function () {
  /**
   * 城市张量场与统一吸引/排斥势场类。
   * 同时驱动：(1) 道路流线走向（sample）；(2) 城市与资源小镇沿高速走廊的渐进生长顺序（getAttraction / urbanDensity）。
   *
   * @class TensorField
   * @property {number} seed - 全局随机种子（驱动 FBM 地形与张量噪声）
   * @property {Array<BasisField>} basisFields - 局部网格场与径向场源列表
   * @property {HighwayNetwork} highwayNet - 关联的高速公路拓扑图网络实例
   * @property {Array<object>} highways - 高速公路边列表引用（指向 highwayNet.edges）
   * @property {Array<object>} interchanges - 3/4/5 向盘旋立交节点列表（含硬禁建安全半径）
   * @property {Array<object>} hubs - 主城核心与远郊资源小镇中心锚点列表
   * @property {Array<object>} repulsionZones - 生态/地形排斥区列表（无限平原模式下为空，仅保留立交硬禁建）
   * @property {number} noiseAmount - FBM 方向旋转扰动强度（弧度）
   * @property {number} noiseScale - FBM 空间频率缩放系数
   * @property {number} cityScale - 城市尺度缩放系数（默认 1.0）
   * @property {number} highwayPull - 高速公路对邻近城市道路张量方向的吸附权重
   */
  class TensorField {
    /**
     * 构造张量场实例。
     * @param {number} [seed=2026] - 初始地图种子
     */
    constructor(seed = 2026) {
      /** @type {number} */
      this.seed = seed;
      /** @type {Array<BasisField>} */
      this.basisFields = [];
      /** @type {HighwayNetwork} */
      this.highwayNet = new window.HighwayNetwork();
      /** @type {Array<object>} */
      this.highways = this.highwayNet.edges;
      /** @type {Array<object>} */
      this.interchanges = [];
      /** @type {Array<object>} */
      this.hubs = [];
      /** @type {Array<object>} */
      this.repulsionZones = [];
      this.nukeDowngrades = [];
      this.nukeDowngrades = []; // v9.26 核打击发展吸引度降级区（一级降二级、二级降三级）
      if (this.terrain) this.terrain.clear();
      /** @type {number} */
      this.noiseAmount = 0.12;
      /** @type {number} */
      this.noiseScale = 0.0012;
      /** @type {number} */
      this.cityScale = 1.0;
      /** @type {number} */
      this.highwayPull = 0.0; // v4.9.1 零预留：高速未建成前不对早期街道产生吸附
      /** @type {PlayerZoneManager|null} */
      this.playerPlan = null;
      this.terrain = window.TerrainManager ? new window.TerrainManager() : null;
      this.resourceMap = window.ResourceMapManager ? new window.ResourceMapManager(160, 7000) : null;
      this.farmlandRef = null;
      this.recon = null;
      /** @type {object} v9.2 可配置随机演化开关（全部默认开启） */
      this.randConfig = {
        devBias: true,           // 1. 宏观扩张风口、热区与FBM洼地重随机（打破固定空洞！）
        districtStyle: true,     // 2. 片区蓝图多风格（棋盘/斜交/放射/有机/超大街区）
        aspectRatio: true,       // 3. 街区纵横比随机（方正 vs 长条街区）
        stepJitter: true,        // 4. 单步蓝图微航向、街距与触角深度随机
        sectorWave: true,        // 5. 扇区繁荣先后与波次聚集风格随机
        townOrder: true,         // 6. 卫星镇激活与走廊先后随机
        subcenterPersona: true,  // 7. 多中心数量与性格随机（强单核 vs 多核群）
        highwayStyle: true,      // 8. 高速形态倾向随机（大外环绕城 vs 穿城高架隧道）
      };
      this._runStoch = null;
      // v9.12 解耦式静态基础场 160×160 LUT（仅缓存 FBM/hubs/basis/corridors/subcenters/terrain，不含高速与 _matureOuterBoost！）
      // 高速切线/引力走 40×40 空间哈希实时叠加，彻底杜绝 v9.11 每修一段高速就 4 秒全图重烘焙的灾难！
      this._lutDim = 160;
      this._lutHalfSpan = 7000;
      this._baseAttrLut = null;   // 3 通道：[baseNode, repulse, noiseDelta]
      this._baseTensorLut = null; // 2 通道：[m0, m1]
      this._lutDirty = true;
      this._lutVersion = 0;
      this.configVersion = 1;
      this._lutStateKey0 = 0;
      this._lutStateKey1 = 0;
      this._lutStateKey2 = 0;
      // v9.12 高速折线段 40×40 固定网格空间哈希（400m/格，覆盖 [-8000, +8000]，零 Map 分配）
      this._hwGridDim = 40;
      this._hwGridCell = 400;
      this._hwGridHalf = 8000;
      this._hwGridBuckets = null;
      this._hwGridVersion = -1;
      this._hwGridEdgeCount = -1;
    }

    invalidateFieldCache() {
      this._lutDirty = true;
      this.configVersion = (this.configVersion || 0) + 1;
      this._lutVersion++;
    }

    _ensureHighwayHash() {
      const hws = this.highwayNet ? this.highwayNet.edges : this.highways;
      const ver = this.highwayNet ? (this.highwayNet.edgesVersion || 0) : 0;
      const cnt = hws ? hws.length : 0;
      if (this._hwGridBuckets && this._hwGridVersion === ver && this._hwGridEdgeCount === cnt) return;
      const dim = this._hwGridDim;
      const total = dim * dim;
      if (!this._hwGridBuckets) {
        this._hwGridBuckets = new Array(total);
        for (let i = 0; i < total; i++) this._hwGridBuckets[i] = [];
      } else {
        for (let i = 0; i < total; i++) this._hwGridBuckets[i].length = 0;
      }
      const half = this._hwGridHalf;
      const invCell = 1 / this._hwGridCell;
      if (hws && cnt > 0) {
        for (let h = 0; h < cnt; h++) {
          const pts = hws[h].pts;
          if (!pts || pts.length < 2) continue;
          for (let i = 0; i < pts.length - 1; i++) {
            const ax = pts[i].x, ay = pts[i].y, bx = pts[i + 1].x, by = pts[i + 1].y;
            const seg = { ax, ay, bx, by, ang: Math.atan2(by - ay, bx - ax) };
            const gx0 = Math.max(0, Math.min(dim - 1, Math.floor((Math.min(ax, bx) + half) * invCell)));
            const gx1 = Math.max(0, Math.min(dim - 1, Math.floor((Math.max(ax, bx) + half) * invCell)));
            const gy0 = Math.max(0, Math.min(dim - 1, Math.floor((Math.min(ay, by) + half) * invCell)));
            const gy1 = Math.max(0, Math.min(dim - 1, Math.floor((Math.max(ay, by) + half) * invCell)));
            for (let gy = gy0; gy <= gy1; gy++) {
              const row = gy * dim;
              for (let gx = gx0; gx <= gx1; gx++) {
                this._hwGridBuckets[row + gx].push(seg);
              }
            }
          }
        }
      }
      this._hwGridVersion = ver;
      this._hwGridEdgeCount = cnt;
    }

    _checkBaseStateDirty() {
      // 纯数值轻量校验，零字符串分配！且刻意不包含 highways.length 与 _matureOuterBoost！
      const mp = this.morphParams || {};
      const scLen = this.subcentersRef ? this.subcentersRef.length : 0;
      const ftLen = (this.terrain && this.terrain.features) ? this.terrain.features.length : 0;
      const bayOn = (this.terrain && this.terrain.bayField && this.terrain.bayField.active) ? 1 : 0;
      const hb0 = this.hubs && this.hubs[0];
      const k0 = ((this.isMedieval ? 1 : 0) | (bayOn << 1) | ((this.hubs.length & 31) << 2) | ((this.basisFields.length & 63) << 7) | ((scLen & 63) << 13) | ((ftLen & 63) << 19)) ^ (this.seed * 31);
      const rzLen = this.repulsionZones ? this.repulsionZones.length : 0;
      const tVer = (this.terrain && this.terrain.terrainVersion) || 0;
      const k1 = ((this.configVersion || 0) * 1315423911) ^ (rzLen * 97) ^ (tVer * 193) ^ (Math.round((this.noiseAmount || 0) * 1000) * 1000003 + Math.round((mp.mainRadiusScale || 0) * 1000) * 1009 + Math.round((mp.funnelStrength || 0) * 1000) * 37 + Math.round((mp.mainFalloff || 0) * 100));
      const k2 = hb0 ? (Math.round(hb0.x) * 73856093) ^ (Math.round(hb0.y) * 19349663) : 0;
      if (k0 !== this._lutStateKey0 || k1 !== this._lutStateKey1 || k2 !== this._lutStateKey2) {
        this._lutStateKey0 = k0;
        this._lutStateKey1 = k1;
        this._lutStateKey2 = k2;
        this._lutDirty = true;
      }
    }

    _ensureFieldLut() {
      this._checkBaseStateDirty();
      if (!this._lutDirty && this._baseAttrLut && this._baseTensorLut) return;
      const dim = this._lutDim;
      this._lutHalfSpan = this.isMedieval ? 2400 : 7000;
      const half = this._lutHalfSpan;
      const step = (half * 2) / (dim - 1);
      if (!this._baseAttrLut) this._baseAttrLut = new Float32Array(dim * dim * 3);
      if (!this._baseTensorLut) this._baseTensorLut = new Float32Array(dim * dim * 2);
      const aLut = this._baseAttrLut;
      const tLut = this._baseTensorLut;
      const tmpA = { baseNode: 0, repulse: 0, noiseDelta: 0 };
      const tmpT = { m0: 0, m1: 0 };
      // 预计算海湾走廊 AABB 加速 25,600 格烘焙
      this._prepareBayCorridorBounds();
      for (let gy = 0; gy < dim; gy++) {
        const wy = -half + gy * step;
        const rowOff = gy * dim;
        for (let gx = 0; gx < dim; gx++) {
          const wx = -half + gx * step;
          const idx = rowOff + gx;
          this._evalBaseAttractionRaw(wx, wy, tmpA);
          const ai = idx * 3;
          aLut[ai] = tmpA.baseNode;
          aLut[ai + 1] = tmpA.repulse;
          aLut[ai + 2] = tmpA.noiseDelta;
          this._evalBaseSampleRaw(wx, wy, tmpT);
          const ti = idx * 2;
          tLut[ti] = tmpT.m0;
          tLut[ti + 1] = tmpT.m1;
        }
      }
      this._lutDirty = false;
      this._lutVersion++;
      if (window.PerfStats) window.PerfStats.lutBakes++;
    }

    _prepareBayCorridorBounds() {
      const bayFld = this.terrain && this.terrain.bayField && this.terrain.bayField.active ? this.terrain.bayField : null;
      if (!bayFld || !bayFld.landCorridors) return;
      for (let c = 0; c < bayFld.landCorridors.length; c++) {
        const corr = bayFld.landCorridors[c];
        if (corr._aabbReady && corr._aabbLen === corr.pts.length) continue;
        let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
        for (let i = 0; i < corr.pts.length; i++) {
          const p = corr.pts[i];
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
        corr._minX = minX; corr._minY = minY; corr._maxX = maxX; corr._maxY = maxY;
        corr._aabbLen = corr.pts.length;
        corr._aabbReady = true;
      }
    }

    invalidateFieldRegion(cx, cy, radius) {
      if (this._lutDirty || !this._baseAttrLut || !this._baseTensorLut) {
        this._lutDirty = true;
        return;
      }
      // 先同步状态键，防止局部更新后下次查询又因 scLen 变化触发全图烘焙！
      this._checkBaseStateDirty();
      this._lutDirty = false;
      const dim = this._lutDim;
      const half = this._lutHalfSpan;
      const step = (half * 2) / (dim - 1);
      const gx0 = Math.max(0, Math.floor((cx - radius + half) / step));
      const gx1 = Math.min(dim - 1, Math.ceil((cx + radius + half) / step));
      const gy0 = Math.max(0, Math.floor((cy - radius + half) / step));
      const gy1 = Math.min(dim - 1, Math.ceil((cy + radius + half) / step));
      const aLut = this._baseAttrLut;
      const tLut = this._baseTensorLut;
      const tmpA = { baseNode: 0, repulse: 0, noiseDelta: 0 };
      const tmpT = { m0: 0, m1: 0 };
      this._prepareBayCorridorBounds();
      for (let gy = gy0; gy <= gy1; gy++) {
        const wy = -half + gy * step;
        const rowOff = gy * dim;
        for (let gx = gx0; gx <= gx1; gx++) {
          const wx = -half + gx * step;
          const idx = rowOff + gx;
          this._evalBaseAttractionRaw(wx, wy, tmpA);
          const ai = idx * 3;
          aLut[ai] = tmpA.baseNode;
          aLut[ai + 1] = tmpA.repulse;
          aLut[ai + 2] = tmpA.noiseDelta;
          this._evalBaseSampleRaw(wx, wy, tmpT);
          const ti = idx * 2;
          tLut[ti] = tmpT.m0;
          tLut[ti + 1] = tmpT.m1;
        }
      }
      this._lutVersion++;
      if (window.PerfStats) window.PerfStats.lutBakes++;
    }

    initRunStochasticity(runNonce) {
      const rc = this.randConfig || {};
      let a = (((this.seed || 2026) * 2654435761) ^ (runNonce >>> 0)) >>> 0;
      const rng = () => {
        a |= 0; a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };

      const st = {
        fbmOffX: 0, fbmOffY: 0,
        lobePhase1: 0, lobePhase2: 0,
        boomZones: [],
        districts: [],
        globalAspect: 1.0,
        subcenterTarget: null,
        hwStyleName: '均衡高速网',
      };

      if (rc.devBias) {
        st.fbmOffX = Math.round((rng() - 0.5) * 14000);
        st.fbmOffY = Math.round((rng() - 0.5) * 14000);
        st.lobePhase1 = rng() * Math.PI * 2;
        st.lobePhase2 = rng() * Math.PI * 2;
        const boomCnt = 2 + (rng() < 0.55 ? 1 : 0);
        const baseA = rng() * Math.PI * 2;
        const hb0 = (this.hubs && this.hubs[0]) || { x: 0, y: 0 };
        for (let i = 0; i < boomCnt; i++) {
          const ang = baseA + (i / boomCnt) * Math.PI * 2 + (rng() - 0.5) * 0.85;
          const dist = 1350 + rng() * 1450;
          st.boomZones.push({
            x: hb0.x + Math.cos(ang) * dist,
            y: hb0.y + Math.sin(ang) * dist,
            r: 850 + rng() * 480,
            strength: 0.28 + rng() * 0.16,
          });
        }
      }

      if (rc.districtStyle) {
        const styles = ['grid', 'rotated_grid', 'radial', 'organic', 'superblock'];
        const dCnt = 6;
        const baseA = rng() * Math.PI * 2;
        const hb0 = (this.hubs && this.hubs[0]) || { x: 0, y: 0 };
        for (let i = 0; i < dCnt; i++) {
          const ang = baseA + (i / dCnt) * Math.PI * 2 + (rng() - 0.5) * 0.45;
          const dist = 1150 + rng() * 1650;
          const style = styles[Math.floor(rng() * styles.length)];
          st.districts.push({
            x: hb0.x + Math.cos(ang) * dist,
            y: hb0.y + Math.sin(ang) * dist,
            r: 950 + rng() * 550,
            style,
            rotRad: ((rng() < 0.5 ? 1 : -1) * (15 + rng() * 30)) * Math.PI / 180,
            aspect: rc.aspectRatio ? (0.82 + rng() * 0.68) : 1.0,
          });
        }
      }

      if (rc.aspectRatio) {
        st.globalAspect = 0.85 + rng() * 0.55;
      }

      if (rc.subcenterPersona) {
        st.primaryExtraTarget = rng() < 0.65 ? 1 : 2; // 加上主城核 = 一般2个(双中心)、最多3个(三中心)！
        st.secondaryTarget = 5 + Math.floor(rng() * 6); // 二级中心 5~10 个
        st.subcenterTarget = st.primaryExtraTarget + st.secondaryTarget;
      }

      if (rc.highwayStyle && this.highwayNet && this.highwayNet.hwParams) {
        const roll = rng();
        if (roll < 0.36) {
          st.hwStyleName = '大外环绕城倾向';
          this.highwayNet.hwParams.coreDemolitionCost = Number((3.4 + rng() * 1.4).toFixed(1));
          this.highwayNet.hwParams.ringDetourThreshold = Number((1.8 + rng() * 0.3).toFixed(1));
        } else if (roll < 0.70) {
          st.hwStyleName = '穿城高架动脉倾向';
          this.highwayNet.hwParams.coreDemolitionCost = Number((1.4 + rng() * 1.0).toFixed(1));
          this.highwayNet.hwParams.ringDetourThreshold = Number((2.4 + rng() * 0.5).toFixed(1));
        } else {
          st.hwStyleName = '均衡环放高速网';
          this.highwayNet.hwParams.coreDemolitionCost = Number((2.3 + rng() * 0.8).toFixed(1));
          this.highwayNet.hwParams.ringDetourThreshold = Number((2.1 + rng() * 0.3).toFixed(1));
        }
      }

      this._runStoch = st;
      this.invalidateFieldCache();
      return st;
    }

    getDistrictStyleAt(x, y) {
      const st = this._runStoch;
      if (!st) return { style: 'grid', aspect: 1.0, rotRad: 0, weight: 0 };
      let best = null, bestW = 0.25;
      for (let i = 0; i < st.districts.length; i++) {
        const d = st.districts[i];
        const dist = Math.hypot(x - d.x, y - d.y);
        if (dist < d.r) {
          const w = 1 - dist / d.r;
          if (w > bestW) { bestW = w; best = d; }
        }
      }
      if (best) return { style: best.style, aspect: best.aspect, rotRad: best.rotRad, cx: best.x, cy: best.y, weight: bestW };
      return { style: 'grid', aspect: st.globalAspect || 1.0, rotRad: 0, weight: 0 };
    }

    /**
     * 清空所有基场源、高速拓扑、立交、中心锚点与排斥区，准备重新加载场景预设。
     * @returns {void}
     */
    clear() {
      this.basisFields = [];
      this.highwayNet.clear();
      this.highways = this.highwayNet.edges;
      this.interchanges = [];
      this.hubs = [];
      this.repulsionZones = [];
      this.nukeDowngrades = [];
      if (this.terrain) this.terrain.clear();
      if (this.resourceMap) this.resourceMap.clear();
      this.farmlandRef = null;
      this.isMedieval = false;
      this.highwayPull = 0.68;
      this._matureOuterBoost = 0;
      this.morphParams = {
        mainRadiusScale: 1.04,
        mainFalloff: 1.28,
        satRadiusScale: 0.85,
        satFalloff: 1.40,
        funnelStrength: 0.30,
        funnelNearW: 640,
        funnelFarW: 320,
        funnelDirBias: 0.11,
        barrenPenalty: 0.10,
        majorMinD: 0.22,
        arterialMinD: 0.45,
        minorMinD: 0.66,
        sparse3xScale: 2.6,
        sparse4xScale: 3.6,
        tierLagArt: 0.095,
        tierLagMinor: 0.195,
        subcenterMax: 3,
        resourceCountOverride: 0,
      };
      this.invalidateFieldCache();
    }

    /**
     * 添加一个定向网格张量基场源（Grid BasisField）。
     * @param {number} x - 场源中心世界 X 坐标
     * @param {number} y - 场源中心世界 Y 坐标
     * @param {number} size - 影响半径
     * @param {number} decay - 高斯衰减速率
     * @param {number} angleDeg - 网格主轴朝向（角度制，度）
     * @returns {BasisField} 新创建的基场源实例
     */
    addGrid(x, y, size, decay, angleDeg) {
      const f = new window.BasisField('grid', x, y, size, decay, (angleDeg * Math.PI) / 180);
      this.basisFields.push(f);
      return f;
    }

    /**
     * 添加一个中心放射状张量基场源（Radial BasisField）。
     * @param {number} x - 场源中心世界 X 坐标
     * @param {number} y - 场源中心世界 Y 坐标
     * @param {number} size - 影响半径
     * @param {number} decay - 高斯衰减速率
     * @returns {BasisField} 新创建的基场源实例
     */
    addRadial(x, y, size, decay) {
      const f = new window.BasisField('radial', x, y, size, decay, 0);
      this.basisFields.push(f);
      return f;
    }

    /**
     * 注册主城核心或远郊资源小镇的中心锚点。
     * @param {number} x - 中心 X 坐标
     * @param {number} y - 中心 Y 坐标
     * @param {number} radius - 影响半径
     * @param {number} [weight=1.0] - 城镇权重
     * @param {object} [extra={}] - 扩展元数据（role, label, startT, color, accent）
     * @returns {void}
     */
    /** v10.7.0 统一干地合法性硬校验（同时检测 terrain + bayField 海域 + 四向 160m 干地，彻底根除虚空小镇/海上悬空工业区！） */
    isDryLandSpot(x, y, pad = 90) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      if (Math.abs(x) > 6150 || Math.abs(y) > 6150) return false;
      const tm = this.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;
      if (tm && tm.isRoadBlocked && tm.isRoadBlocked(x, y, pad)) return false;
      if (bf && bf.isRoadBlocked && bf.isRoadBlocked(x, y, pad)) return false;
      // 周围 160m 至少 3 个方向为干地，杜绝落在极窄海上礁石或海岸虚空边缘
      let dryDirs = 0;
      const probes = [[160, 0], [-160, 0], [0, 160], [0, -160]];
      for (let i = 0; i < probes.length; i++) {
        const px = x + probes[i][0], py = y + probes[i][1];
        const b1 = tm && tm.isRoadBlocked && tm.isRoadBlocked(px, py, Math.max(24, pad * 0.5));
        const b2 = bf && bf.isRoadBlocked && bf.isRoadBlocked(px, py, Math.max(24, pad * 0.5));
        if (!b1 && !b2) dryDirs++;
      }
      return dryDirs >= 3;
    }

    /** 若候选点落在海域/湖泊/山体，按螺旋采样自动吸附至最近合法干地 */
    findSafeDryLand(x, y, pad = 90) {
      if (this.isDryLandSpot(x, y, pad)) return { x, y, adjusted: false };
      for (let rad = 220; rad <= 3600; rad += 220) {
        for (let ai = 0; ai < 24; ai++) {
          const ang = (ai / 24) * Math.PI * 2;
          const tx = x + Math.cos(ang) * rad;
          const ty = y + Math.sin(ang) * rad;
          if (this.isDryLandSpot(tx, ty, pad)) return { x: Math.round(tx), y: Math.round(ty), adjusted: true };
        }
      }
      return { x, y, adjusted: false };
    }

    addHub(x, y, radius, weight = 1.0, extra = {}) {
      if (this.terrain && extra && extra.role !== 'main') {
        const safe = this.findSafeDryLand(x, y, 80);
        x = safe.x; y = safe.y;
      }
      this.hubs.push({
        x, y, radius, weight,
        role: extra.role || 'main',
        era: extra.era || null,
        label: extra.label || '',
        startT: extra.startT || 0,
        color: extra.color || '#8f6b56',
        accent: extra.accent || '#d99b66',
      });
    }

    /**
     * 根据已注册的城镇锚点，调用 HighwayNetwork 按需综合求解初期高速拓扑与盘旋立交。
     * @param {object} [opts={}] - 高速综合选项（如 ringRatioX, ringRatioY, extraCoreChord）
     * @returns {void}
     */
    synthesizeHighways(opts = {}) {
      this.highwayNet.synthesizeFromDemand(this.hubs, opts);
      this.highways = this.highwayNet.edges;
      this.interchanges = this.highwayNet.getInterchanges();
      this._initRepulsionZones();
    }

    /**
     * 重新构建高速网拓扑度数并刷新 3/4/5 向盘旋立交列表（常在动态扩建高速后调用）。
     * @returns {void}
     */
    detectInterchanges() {
      this.highwayNet.buildTopology();
      this.highways = this.highwayNet.edges;
      this.interchanges = this.highwayNet.getInterchanges();
    }

    /**
     * 初始化排斥区列表。无限平原阶段不人造虚假湿地/绿带排斥圆，仅保留立交硬禁建区。
     * @private
     * @returns {void}
     */
    _initRepulsionZones() {
      this.repulsionZones = [];
      this.nukeDowngrades = [];
      if (this.terrain) this.terrain.clear();
    }

    /**
     * 判断点 (px, py) 是否落入任意盘旋立交的硬禁建安全缓冲区内。
     * @param {number} px - 待检点 X 坐标
     * @param {number} py - 待检点 Y 坐标
     * @param {number} [extraMargin=0] - 额外退让边距（米）
     * @returns {boolean} 落入立交禁建区返回 true，否则返回 false
     */
    /**
     * 检测坐标 (x, y) 是否位于玩家划定的工业区保护范围内。
     * @param {number} x - 世界 X
     * @param {number} y - 世界 Y
     * @param {number} [pad=0] - 外扩边距
     * @returns {boolean} 命中工业区返回 true
     */
    inPlayerZone(x, y, pad = 0) {
      if (this.playerPlan && this.playerPlan.inPlayerZone(x, y, pad)) return true;
      // v9.57.0 双权限隔离（CITY_AI vs PLAYER_AGENT）：工业区为玩家/文明专属权限区，CITY_AI 道路与规划严禁进入其内部或底层！
      if (this.playerFactoryRef && this.playerFactoryRef.active && this.playerFactoryRef.containsPoint(x, y, pad + 14)) return true;
      if (this.terrain && this.terrain.isRoadBlocked(x, y, pad)) return true;
      if (this.recon && this.recon.isInCooldownProtection(x, y)) return true;
      return false;
    }

    inInterchangeExclusion(px, py, extraMargin = 0) {
      for (let i = 0; i < this.interchanges.length; i++) {
        const ic = this.interchanges[i];
        if (ic.built === false) continue;
        const r = ic.exclusionRadius + extraMargin;
        const dx = px - ic.x, dy = py - ic.y;
        if (dx * dx + dy * dy < r * r) return true;
      }
      return false;
    }

    /**
     * v9.12 空间哈希加速查询点 (px, py) 到 maxRange 范围内最近高速公路折线段的最短距离与切线方向角（O(1) 3×3 邻格查询）。
     */
    nearestHighway(px, py, maxRange = 640) {
      const hws = this.highwayNet ? this.highwayNet.edges : this.highways;
      if (!hws || hws.length === 0) return { dist: 1e9, angle: 0 };
      if (window.PerfStats) window.PerfStats.hwHashQueries++;
      this._ensureHighwayHash();
      const dim = this._hwGridDim;
      const half = this._hwGridHalf;
      const invCell = 1 / this._hwGridCell;
      const gx0 = Math.max(0, Math.min(dim - 1, Math.floor((px - maxRange + half) * invCell)));
      const gx1 = Math.max(0, Math.min(dim - 1, Math.floor((px + maxRange + half) * invCell)));
      const gy0 = Math.max(0, Math.min(dim - 1, Math.floor((py - maxRange + half) * invCell)));
      const gy1 = Math.max(0, Math.min(dim - 1, Math.floor((py + maxRange + half) * invCell)));
      let bestDist2 = maxRange * maxRange;
      let bestAngle = 0;
      let found = false;
      const buckets = this._hwGridBuckets;
      for (let gy = gy0; gy <= gy1; gy++) {
        const row = gy * dim;
        for (let gx = gx0; gx <= gx1; gx++) {
          const list = buckets[row + gx];
          for (let i = 0; i < list.length; i++) {
            const s = list[i];
            const dx = s.bx - s.ax, dy = s.by - s.ay;
            const l2 = dx * dx + dy * dy;
            let t = l2 > 1e-6 ? ((px - s.ax) * dx + (py - s.ay) * dy) / l2 : 0;
            if (t < 0) t = 0; else if (t > 1) t = 1;
            const ex = px - (s.ax + t * dx), ey = py - (s.ay + t * dy);
            const d2 = ex * ex + ey * ey;
            if (d2 < bestDist2) {
              bestDist2 = d2;
              bestAngle = s.ang;
              found = true;
            }
          }
        }
      }
      return found ? { dist: Math.sqrt(bestDist2), angle: bestAngle } : { dist: 1e9, angle: 0 };
    }

    isNearHighway(px, py, radius) {
      const hws = this.highwayNet ? this.highwayNet.edges : this.highways;
      if (!hws || hws.length === 0) return false;
      this._ensureHighwayHash();
      const dim = this._hwGridDim;
      const half = this._hwGridHalf;
      const invCell = 1 / this._hwGridCell;
      const gx0 = Math.max(0, Math.min(dim - 1, Math.floor((px - radius + half) * invCell)));
      const gx1 = Math.max(0, Math.min(dim - 1, Math.floor((px + radius + half) * invCell)));
      const gy0 = Math.max(0, Math.min(dim - 1, Math.floor((py - radius + half) * invCell)));
      const gy1 = Math.max(0, Math.min(dim - 1, Math.floor((py + radius + half) * invCell)));
      const r2 = radius * radius;
      const buckets = this._hwGridBuckets;
      for (let gy = gy0; gy <= gy1; gy++) {
        const row = gy * dim;
        for (let gx = gx0; gx <= gx1; gx++) {
          const list = buckets[row + gx];
          for (let i = 0; i < list.length; i++) {
            const s = list[i];
            const dx = s.bx - s.ax, dy = s.by - s.ay;
            const l2 = dx * dx + dy * dy;
            let t = l2 > 1e-6 ? ((px - s.ax) * dx + (py - s.ay) * dy) / l2 : 0;
            if (t < 0) t = 0; else if (t > 1) t = 1;
            const ex = px - (s.ax + t * dx), ey = py - (s.ay + t * dy);
            if (ex * ex + ey * ey < r2) return true;
          }
        }
      }
      return false;
    }

    /**
     * 查找距离点 (px, py) 归一化距离最近的城镇锚点（Hub）。
     * @param {number} px - 查询点 X 坐标
     * @param {number} py - 查询点 Y 坐标
     * @returns {{hub: object, normDist: number}} 最近城镇锚点对象及其归一化距离
     */
    nearestHubInfo(px, py) {
      let bestHub = this.hubs[0] || { x: 0, y: 0, radius: 1150, weight: 1, role: 'main', startT: 0 };
      let bestNorm = 1e9;
      for (let i = 0; i < this.hubs.length; i++) {
        const hb = this.hubs[i];
        const norm = Math.hypot(px - hb.x, py - hb.y) / Math.max(1, hb.radius * this.cityScale);
        if (norm < bestNorm) { bestNorm = norm; bestHub = hb; }
      }
      return { hub: bestHub, normDist: bestNorm };
    }

    /**
     * 计算统一城市发展吸引/排斥势场 A(x, y) ∈ [-1.0, +1.0]。
     * 正值：高速走廊连续引力、CBD 与资源镇需求节点引力；负值：立交硬禁建区（-1.0）与排斥区。
     * @param {number} px - 查询点 X 坐标
     * @param {number} py - 查询点 Y 坐标
     * @returns {number} 归一化势场值 [-1.0, +1.0]
     */
    /** v9.26 注册核打击发展吸引度降级区：冲击波内降低 1 个完整疏密等级（约 -0.21，如 0级红→1级橙、1级橙→2级黄、2级黄→3级青） */
    addNukeDowngrade(cx, cy, craterR, blastR, drop = 0.21) {
      if (!this.nukeDowngrades) this.nukeDowngrades = [];
      this.nukeDowngrades.push({ x: cx, y: cy, craterR, blastR, drop });
      this.invalidateFieldRegion(cx, cy, blastR + 360);
    }

    getAttraction(px, py) {
      if (window.PerfStats) window.PerfStats.fieldLookups++;
      if (this.inInterchangeExclusion(px, py, 0)) return -1.0;
      if ((this.playerPlan && this.playerPlan.inPlayerZone(px, py, 4)) || (this.terrain && this.terrain.isRoadBlocked(px, py, 4))) return -0.95;
      this._ensureFieldLut();
      const dim = this._lutDim;
      const half = this._lutHalfSpan;
      const fx = ((px + half) / (half * 2)) * (dim - 1);
      const fy = ((py + half) / (half * 2)) * (dim - 1);
      const x0 = Math.max(0, Math.min(dim - 2, fx | 0));
      const y0 = Math.max(0, Math.min(dim - 2, fy | 0));
      const tx = Math.max(0, Math.min(1, fx - x0));
      const ty = Math.max(0, Math.min(1, fy - y0));
      const aLut = this._baseAttrLut;
      const i00 = (y0 * dim + x0) * 3;
      const i10 = i00 + 3;
      const i01 = i00 + dim * 3;
      const i11 = i01 + 3;
      const bn0 = aLut[i00] + (aLut[i10] - aLut[i00]) * tx;
      const bn1 = aLut[i01] + (aLut[i11] - aLut[i01]) * tx;
      let baseVal = bn0 + (bn1 - bn0) * ty;

      const rp0 = aLut[i00 + 1] + (aLut[i10 + 1] - aLut[i00 + 1]) * tx;
      const rp1 = aLut[i01 + 1] + (aLut[i11 + 1] - aLut[i01 + 1]) * tx;
      const repulse = rp0 + (rp1 - rp0) * ty;

      const nd0 = aLut[i00 + 2] + (aLut[i10 + 2] - aLut[i00 + 2]) * tx;
      const nd1 = aLut[i01 + 2] + (aLut[i11 + 2] - aLut[i01 + 2]) * tx;
      const noiseDelta = nd0 + (nd1 - nd0) * ty;

      // 实时 O(1) 叠加成熟期外扩势能（绝不触发 LUT 重烘焙！）
      if (!this.isMedieval && this._matureOuterBoost > 0.001) {
        const hb0 = this.hubs && this.hubs[0];
        const dx0 = hb0 ? px - hb0.x : px;
        const dy0 = hb0 ? py - hb0.y : py;
        const matureBonus = Math.min(0.12, this._matureOuterBoost) * Math.exp(-(dx0 * dx0 + dy0 * dy0) / (3600 * 3600));
        const boosted = Math.min(0.32, baseVal + matureBonus);
        if (boosted > baseVal) baseVal = boosted;
      }

      // 实时 O(1) 空间哈希叠加高速出口微弱吸引势（绝不触发 LUT 重烘焙！）
      let hwAttract = 0;
      if (!this.isMedieval && this.highways && this.highways.length > 0) {
        const dMain2 = px * px + py * py;
        if (dMain2 < 2450 * 2450) {
          const nh = this.nearestHighway(px, py, 600);
          if (nh.dist < 600) {
            const nearCoreFade = Math.max(0, 1 - Math.sqrt(dMain2) / 2450);
            hwAttract = 0.12 * Math.exp(-((nh.dist / 240) * (nh.dist / 240))) * nearCoreFade;
          }
        }
      }

      if (window.PerfStats) window.PerfStats.lutHits++;
      const raw = Math.min(1.0, baseVal + hwAttract) - repulse * (1.0 - hwAttract * 0.65) + noiseDelta;
      return raw < -1.0 ? -1.0 : (raw > 1.0 ? 1.0 : raw);
    }

    _evalBaseAttractionRaw(px, py, out) {
      let nodeAttract = 0;

      if (!this.isMedieval) {
        const mp = this.morphParams || {};
        const mainScale = mp.mainRadiusScale || 1.04;
        const mainFalloff = mp.mainFalloff || 1.28;
        const satScale = mp.satRadiusScale || 0.85;
        const satFalloff = mp.satFalloff || 1.40;
        const funnelStr = mp.funnelStrength !== undefined ? mp.funnelStrength : 0.30;
        const funnelNearW = mp.funnelNearW || 640;
        const funnelFarW = mp.funnelFarW || 320;

        // 2. v9.23 克制红核五档衰减主城核 + 紧凑独立卫星镇（主城仅核心 ~740m 为红色 0 级高密，向外平滑过渡橙→黄→青→蓝→无色）
        for (let i = 0; i < this.hubs.length; i++) {
          const hb = this.hubs[i];
          if (hb.era === 'medieval_near') continue;
          const isMain = hb.role === 'main';
          const rad = isMain ? 2020 * Math.min(1.12, mainScale) : 780 * satScale;
          const w = isMain ? 1.0 : 0.72;
          const d = Math.hypot(px - hb.x, py - hb.y) / Math.max(1, rad);
          const ang = Math.atan2(py - hb.y, px - hb.x);
          const stR = this._runStoch;
          const lp1 = (stR && this.randConfig && this.randConfig.devBias) ? stR.lobePhase1 : (this.seed * 0.3);
          const lp2 = (stR && this.randConfig && this.randConfig.devBias) ? stR.lobePhase2 : (-this.seed * 0.5);
          const lobeAmp = (stR && this.randConfig && this.randConfig.devBias) ? 0.14 : 0.07;
          const lobe = isMain
            ? (1 + lobeAmp * Math.sin(ang * 2 + lp1) + (lobeAmp * 0.65) * Math.cos(ang * 3 + lp2))
            : (1 + 0.16 * Math.sin(ang * 2 + i * 1.7 + lp1) + 0.10 * Math.cos(ang * 3 - i * 2.1));
          const falloff = isMain ? 1.74 : 1.78;
          const v = w * Math.exp(-falloff * (d / lobe) * (d / lobe));
          if (v > nodeAttract) nodeAttract = v;
        }
        // 3. v9.23 五档疏密多中心体系（基于干净 v9.18 底座）：
        //    - 一级中心（高新/天府）：与主城同构，核心 ~720m 红色 0 级高密，外围平滑过渡橙→黄→青→蓝；
        //    - 二级中心（副中心）：仅极小一点红核（~160m），外围迅速衰减至橙→黄即收口。
        const scList = this.subcentersRef || [];
        const hbMain0 = (this.hubs && this.hubs[0]) || { x: 0, y: 0 };
        for (let i = 0; i < scList.length; i++) {
          const sc = scList[i];
          const isPrimary = sc.level === 1;
          const radS = isPrimary ? (2240 * Math.min(1.12, mainScale)) : 640;
          const wS = isPrimary ? 0.98 : 0.84;
          const fallS = isPrimary ? 1.92 : 1.85;
          const etaJ = sc.eta !== undefined ? Math.max(0.94, Math.min(1.06, sc.eta)) : 1.0;
          const scAng = Math.atan2(py - sc.y, px - sc.x);
          const scPh = sc.lobePhase !== undefined ? sc.lobePhase : (i * 1.37);
          const scLobe = 1.0 + 0.14 * Math.sin(scAng * 2 + scPh) + 0.08 * Math.cos(scAng * 3 - scPh * 0.7);
          const d = Math.hypot(px - sc.x, py - sc.y) / Math.max(1, radS * scLobe);
          const v = Math.min(1.0, wS * etaJ * Math.exp(-fallS * d * d));
          if (v > nodeAttract) nodeAttract = v;
          if (isPrimary) {
            const dx = sc.x - hbMain0.x, dy = sc.y - hbMain0.y;
            const l2 = dx * dx + dy * dy || 1;
            const tt = Math.max(0, Math.min(1, ((px - hbMain0.x) * dx + (py - hbMain0.y) * dy) / l2));
            const ds = Math.hypot(px - (hbMain0.x + tt * dx), py - (hbMain0.y + tt * dy));
            const corrV = 0.34 * Math.exp(-Math.pow(ds / 480, 2));
            if (corrV > nodeAttract) nodeAttract = corrV;
          }
        }
        // 4. 主城→各卫星镇「喇叭口 3/4级稀疏笼络廊道」（靠主城宽 funnelNearW → 靠小镇收窄 funnelFarW；势能严格封顶在稀疏区间！）
        const bayFld = this.terrain && this.terrain.bayField && this.terrain.bayField.active ? this.terrain.bayField : null;
        if (funnelStr > 0.01) {
          if (bayFld && bayFld.landCorridors && bayFld.landCorridors.length) {
            // v8.4 海港专属（零影响平原模式）：沿真实绕湾陆地走廊铺展城际稀疏路网 + 广袤内陆稀疏探索裙边！
            const ha0 = this.hubs[0];
            if (ha0) {
              const dInland = Math.hypot(px - ha0.x, py - ha0.y);
              // v9.18 收紧圈外隐形裙边（6000m->3400m、0.27->0.14），杜绝辐射圈外荒野与矿业镇周边无限漫灌！
              const skirt = 0.14 * Math.exp(-Math.pow(dInland / 3400, 2));
              if (skirt > nodeAttract) nodeAttract = skirt;
            }
            for (let c = 0; c < bayFld.landCorridors.length; c++) {
              const corr = bayFld.landCorridors[c];
              const maxW = Math.max(funnelNearW, funnelFarW) * 2.2;
              if (corr._aabbReady && (px < corr._minX - maxW || px > corr._maxX + maxW || py < corr._minY - maxW || py > corr._maxY + maxW)) continue;
              const pts = corr.pts;
              const strC = corr.kind === 'main_sat' ? funnelStr : funnelStr * 0.86;
              let minDs2 = 1e18, bestFrac = 0.5;
              const segCount = pts.length - 1;
              for (let s = 0; s < segCount; s++) {
                const a = pts[s], b = pts[s + 1];
                const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
                const tt = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l2));
                const ex = px - (a.x + tt * dx), ey = py - (a.y + tt * dy);
                const ds2 = ex * ex + ey * ey;
                if (ds2 < minDs2) { minDs2 = ds2; bestFrac = (s + tt) / Math.max(1, segCount); }
              }
              const localW = corr.kind === 'main_sat'
                ? (funnelNearW * (1 - bestFrac) + funnelFarW * bestFrac)
                : (funnelFarW * 0.92);
              const lw = Math.max(160, localW);
              const tv = strC * Math.exp(-minDs2 / (lw * lw));
              if (tv > nodeAttract) nodeAttract = tv;
            }
          } else {
            for (let j = 1; j < this.hubs.length; j++) {
              const ha = this.hubs[0], hb2 = this.hubs[j];
              if (hb2.era === 'medieval_near') continue;
              const pairDist = Math.hypot(hb2.x - ha.x, hb2.y - ha.y);
              if (pairDist > 6400 || pairDist < 600) continue;
              const dx = hb2.x - ha.x, dy = hb2.y - ha.y, l2 = dx * dx + dy * dy;
              const tt = Math.max(0, Math.min(1, ((px - ha.x) * dx + (py - ha.y) * dy) / l2));
              const localW = funnelNearW * (1 - tt) + funnelFarW * tt;
              const ds = Math.hypot(px - (ha.x + tt * dx), py - (ha.y + tt * dy));
              // 沿喇叭口向卫星镇平缓延展，严格封顶在 funnelStr（< arterialMinD，保证永远只长 3/4 级稀疏网格！）
              const tv = funnelStr * Math.exp(-Math.pow(ds / Math.max(120, localW), 2));
              if (tv > nodeAttract) nodeAttract = tv;
            }
          }
        }
      }

      let tradeAttract = 0;
      if (this.isMedieval && this.hubs.length > 0) {
        for (let i = 0; i < this.hubs.length; i++) {
          const hb = this.hubs[i];
          if (hb.era === 'modern_far') continue;
          const isMain = hb.role === 'main';
          const ang = Math.atan2(py - hb.y, px - hb.x);
          const medLobe = isMain
            ? (1 + 0.21 * Math.sin(ang * 2 + this.seed * 0.73) + 0.14 * Math.cos(ang * 3 - this.seed * 0.41))
            : (1 + 0.14 * Math.sin(ang * 2 + i * 1.9));
          const rad = isMain ? (hb.radius || 500) * (this.cityScale || 1) * 0.96 * medLobe : 275 * medLobe;
          const w = isMain ? 0.95 : 0.66;
          const d = Math.hypot(px - hb.x, py - hb.y) / Math.max(1, rad);
          const v = w * Math.exp(-1.55 * d * d);
          if (v > nodeAttract) nodeAttract = v;
        }
        if (this.hubs.length > 1) {
          const m = this.hubs[0];
          for (let i = 1; i < this.hubs.length; i++) {
            const oh = this.hubs[i];
            if (oh.era === 'modern_far') continue;
            const dx = oh.x - m.x, dy = oh.y - m.y, l2 = dx * dx + dy * dy || 1;
            const tt = Math.max(0, Math.min(1, ((px - m.x) * dx + (py - m.y) * dy) / l2));
            const ds = Math.hypot(px - (m.x + tt * dx), py - (m.y + tt * dy));
            const tv = 0.24 * Math.exp(-Math.pow(ds / 95, 2));
            if (tv > tradeAttract) tradeAttract = tv;
          }
        }
      }

      let repulse = 0;
      for (let i = 0; i < this.repulsionZones.length; i++) {
        const rz = this.repulsionZones[i];
        const d = Math.hypot(px - rz.x, py - rz.y) / rz.r;
        const v = rz.strength * Math.exp(-1.5 * d * d);
        if (v > repulse) repulse = v;
      }
      // v9.26 核打击辐射降级惩罚：在冲击波半径内平稳降 1 档吸引力（外缘平滑过渡至 blastR * 1.28）
      if (this.nukeDowngrades && this.nukeDowngrades.length > 0) {
        let nukeDrop = 0;
        for (let i = 0; i < this.nukeDowngrades.length; i++) {
          const nk = this.nukeDowngrades[i];
          const distN = Math.hypot(px - nk.x, py - nk.y);
          const outerR = nk.blastR * 1.28;
          if (distN < outerR) {
            let f = 1.0;
            if (distN > nk.blastR * 0.85) {
              const u = (distN - nk.blastR * 0.85) / Math.max(1, outerR - nk.blastR * 0.85);
              f = Math.max(0, 1 - u * u * (3 - 2 * u));
            }
            nukeDrop += (nk.drop || 0.21) * f;
          }
        }
        repulse += Math.min(0.46, nukeDrop);
      }

      const stB = this._runStoch;
      if (!this.isMedieval && stB && stB.boomZones && stB.boomZones.length && this.randConfig && this.randConfig.devBias) {
        for (let bzi = 0; bzi < stB.boomZones.length; bzi++) {
          const bz = stB.boomZones[bzi];
          const db = Math.hypot(px - bz.x, py - bz.y) / bz.r;
          const bv = bz.strength * Math.exp(-1.25 * db * db);
          if (bv > nodeAttract) nodeAttract = Math.min(0.86, nodeAttract + bv * 0.65);
        }
      }
      const fbx = (stB && this.randConfig && this.randConfig.devBias) ? stB.fbmOffX : 0;
      const fby = (stB && this.randConfig && this.randConfig.devBias) ? stB.fbmOffY : 0;
      const fn = window.TensorNoise.fbm2D((px + 9000 + fbx) * 0.0014, (py + 9000 + fby) * 0.0014, this.seed + 53, 3);
      const fn2 = window.TensorNoise.fbm2D((px + 3000 + fbx) * 0.0034, (py + 3000 + fby) * 0.0034, this.seed + 137, 2);
      // v9.18 城市宜居设施正向吸引（Carlino & Saiz / Urban Amenities 2026）：公园/湿地/小湖外缘 120~460m 提升开发吸引力
      let amenityBoost = 0;
      if (!this.isMedieval && this.terrain && this.terrain.features && this.terrain.features.length) {
        const feats = this.terrain.features;
        for (let fi = 0; fi < feats.length; fi++) {
          const ft = feats[fi];
          if (!ft.urbanGreen && ft.type !== 'lake') continue;
          const df = Math.hypot(px - ft.cx, py - ft.cy);
          const r0 = ft.radius || 140;
          if (df > r0 && df < r0 + 480) {
            const band = (df - (r0 + 110)) / 230;
            const ab = 0.13 * Math.exp(-band * band);
            if (ab > amenityBoost) amenityBoost = ab;
          }
        }
      }
      if (amenityBoost > 0 && nodeAttract > 0.12) {
        nodeAttract = Math.min(0.95, nodeAttract + amenityBoost);
      }
      // v9.18 柔化负向 FBM 洼地（0.48 -> 0.26），避免在辐射圈内可建平地上挖出大块荒废死坑（橙圈问题）
      const noiseScale = this.isMedieval ? 1.0 : 0.26;
      const noiseDelta = ((fn - 0.50) * 0.36 + (fn2 - 0.50) * 0.18) * noiseScale;

      // v9.13 White & Engelen 重尾偏态乘性随机扰动 S_skew(x,y)：打破同心圆饼，同时锁死郊区稀疏门槛防污染
      let effNode = this.isMedieval ? nodeAttract * 0.85 : nodeAttract * 0.94;
      if (!this.isMedieval && effNode > 0.05) {
        const rawSkew = window.TensorNoise.fbm2D((px + 5200 + fbx) * 0.0009, (py + 5200 + fby) * 0.0009, this.seed + 271, 3);
        const skewS = 0.88 + 0.62 * Math.pow(Math.max(0, rawSkew - 0.36) / 0.64, 2.2);
        const mp2 = this.morphParams || {};
        const artCap = (mp2.arterialMinD !== undefined ? mp2.arterialMinD : 0.45) - 0.04;
        if (effNode < artCap) {
          effNode = Math.min(artCap, effNode * skewS);
        } else {
          effNode = Math.min(1.0, effNode * Math.min(1.22, skewS));
        }
      }
      out.baseNode = effNode;
      out.repulse = repulse;
      out.noiseDelta = noiseDelta;
    }

    /**
     * 将吸引势场 A(x, y) 映射到 [0, 1] 区间作为流线截断的城市建设密度阈值。
     * @param {number} px - 查询点 X 坐标
     * @param {number} py - 查询点 Y 坐标
     * @returns {number} 城市密度值 [0, 1]
     */
    urbanDensity(px, py) {
      const a = this.getAttraction(px, py);
      if (this.isMedieval) return Math.max(0, Math.min(1, (a + 0.15) / 1.15));
      return Math.max(0, Math.min(1, a));
    }

    /** v9.23 单一真相源：0红(密集) / 1橙(1级稀) / 2黄(2级稀) / 3青(3级稀) / 4蓝(4级弯曲探索) / 5无色 */
    getSparsityProfile(px, py) {
      const d = this.urbanDensity(px, py);
      if (d >= 0.78) return { level: 0, d, sepScale: 1.00, minorProb: 1.00, allowArterial: true,  allowMinor: true,  allowOpenExplore: false };
      if (d >= 0.58) return { level: 1, d, sepScale: 1.18, minorProb: 0.50, allowArterial: true,  allowMinor: true,  allowOpenExplore: false };
      if (d >= 0.38) return { level: 2, d, sepScale: 1.45, minorProb: 0.22, allowArterial: true,  allowMinor: true,  allowOpenExplore: false };
      if (d >= 0.20) return { level: 3, d, sepScale: 2.75, minorProb: 0.00, allowArterial: false, allowMinor: false, allowOpenExplore: false };
      if (d >= 0.09) return { level: 4, d, sepScale: 3.85, minorProb: 0.00, allowArterial: false, allowMinor: false, allowOpenExplore: true  };
      return               { level: 5, d, sepScale: 4.50, minorProb: 0.00, allowArterial: false, allowMinor: false, allowOpenExplore: false };
    }

    /**
     * 在世界坐标 (x, y) 处采样合成张量：160×160 静态基础场双线性 O(1) 查表 + 实时高速切线空间哈希叠加。
     */
    sample(x, y) {
      if (window.PerfStats) window.PerfStats.fieldLookups++;
      this._ensureFieldLut();
      const dim = this._lutDim;
      const half = this._lutHalfSpan;
      const fx = ((x + half) / (half * 2)) * (dim - 1);
      const fy = ((y + half) / (half * 2)) * (dim - 1);
      const x0 = Math.max(0, Math.min(dim - 2, fx | 0));
      const y0 = Math.max(0, Math.min(dim - 2, fy | 0));
      const tx = Math.max(0, Math.min(1, fx - x0));
      const ty = Math.max(0, Math.min(1, fy - y0));
      const tLut = this._baseTensorLut;
      const i00 = (y0 * dim + x0) * 2;
      const i10 = i00 + 2;
      const i01 = i00 + dim * 2;
      const i11 = i01 + 2;
      const m0_0 = tLut[i00] + (tLut[i10] - tLut[i00]) * tx;
      const m0_1 = tLut[i01] + (tLut[i11] - tLut[i01]) * tx;
      let m0 = m0_0 + (m0_1 - m0_0) * ty;
      const m1_0 = tLut[i00 + 1] + (tLut[i10 + 1] - tLut[i00 + 1]) * tx;
      const m1_1 = tLut[i01 + 1] + (tLut[i11 + 1] - tLut[i01 + 1]) * tx;
      let m1 = m1_0 + (m1_1 - m1_0) * ty;

      // 实时 O(1) 叠加高速切线吸附（保证每条高速边缘 100% 锐利且绝不触发 LUT 重烘焙！）
      if (this.highways && this.highways.length > 0 && this.highwayPull > 0.01) {
        const nh = this.nearestHighway(x, y, 320);
        if (nh.dist < 320) {
          const hwWeight = this.highwayPull * Math.exp(-((nh.dist / 150) * (nh.dist / 150)));
          const a2 = nh.angle * 2;
          m0 += Math.cos(a2) * hwWeight;
          m1 += Math.sin(a2) * hwWeight;
        }
      }

      if (window.PerfStats) window.PerfStats.lutHits++;
      return new window.Tensor(Math.hypot(m0, m1), m0, m1);
    }

    _evalBaseSampleRaw(x, y, out) {
      const acc = window.Tensor.zero();
      const bayActive = Boolean(this.terrain && this.terrain.bayField && this.terrain.bayField.active);

      if (bayActive) {
        // v8.3 海港模式专属分支（零影响平原模式）：地形本身即主导张量场！
        const tt = this.terrain.bayField.sampleTerrainTensor(x, y);
        if (tt) acc.add(window.Tensor.fromAngle(tt.angle), tt.totalWeight);
        // 仅允许可选基场源做极柔和的局部点缀，绝不喧宾夺主对抗海岸线与山麓等高线
        for (let i = 0; i < this.basisFields.length; i++) {
          const bf = this.basisFields[i];
          const w = bf.getWeight(x, y) * 0.22;
          if (w > 1e-4) acc.add(bf.getTensor(x, y), w);
        }
        // v9.0 叠加城市微地貌（沼泽/小湖/小山）与核弹坑的小尺度切向张量场，绝不被海湾底图吞掉！
        if (this.terrain.features && this.terrain.features.length) {
          const tb = this.terrain.sampleFeatureBoundaryTensor(x, y);
          if (tb) acc.add(window.Tensor.fromAngle(Math.atan2(tb.ty, tb.tx)), tb.weight);
        }
      } else {
        // 平原/中世纪/现代已审核模式：100% 保持原版采样逻辑不变！
        for (let i = 0; i < this.basisFields.length; i++) {
          const bf = this.basisFields[i];
          const w = bf.getWeight(x, y);
          if (w > 1e-4) acc.add(bf.getTensor(x, y), w);
        }
        if (acc.r < 1e-5) acc.add(window.Tensor.fromAngle(0), 0.5);
        // v7.9 地形天堑（湖泊/核弹坑/山脉）岸线切向张量引导：让灾后重建与滨湖街道自然绕岸平滑成环！
        if (this.terrain) {
          const tb = this.terrain.sampleBoundaryTensor(x, y);
          if (tb) acc.add(window.Tensor.fromAngle(Math.atan2(tb.ty, tb.tx)), tb.weight);
        }
      }

      if (!this.isMedieval && this.randConfig && this.randConfig.districtStyle && this._runStoch) {
        const ds = this.getDistrictStyleAt(x, y);
        if (ds && ds.weight > 0.15) {
          const wD = ds.weight * (bayActive ? 0.45 : 1.15);
          if (ds.style === 'rotated_grid') {
            acc.add(window.Tensor.fromAngle(ds.rotRad), wD);
          } else if (ds.style === 'radial') {
            const radAng = Math.atan2(y - ds.cy, x - ds.cx);
            acc.add(window.Tensor.fromAngle(radAng), wD * 0.95);
          } else if (ds.style === 'organic') {
            const nOrg = window.TensorNoise.fbm2D((x + 4100) * 0.0024, (y + 4100) * 0.0024, this.seed + 311, 3);
            acc.rotate((nOrg - 0.5) * 0.55 * ds.weight);
          }
        }
      }

      if (this.noiseAmount > 0.001) {
        const n = window.TensorNoise.fbm2D((x + 9000) * this.noiseScale, (y + 9000) * this.noiseScale, this.seed, 3);
        acc.rotate((n - 0.5) * 2 * this.noiseAmount);
      }
      out.m0 = acc.m0;
      out.m1 = acc.m1;
    }
  }

  window.TensorField = TensorField;
})();
