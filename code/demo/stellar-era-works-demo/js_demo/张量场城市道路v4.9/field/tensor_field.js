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
      this.isMedieval = false;
      this.highwayPull = 0.68;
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
    addHub(x, y, radius, weight = 1.0, extra = {}) {
      this.hubs.push({
        x, y, radius, weight,
        role: extra.role || 'main',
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
      return Boolean(this.playerPlan && this.playerPlan.inPlayerZone(x, y, pad));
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
     * 查询点 (px, py) 到全局所有高速公路折线段的最短距离与切线方向角。
     * @param {number} px - 查询点 X 坐标
     * @param {number} py - 查询点 Y 坐标
     * @returns {{dist: number, angle: number}} 最短距离与最近高速段的切线角（弧度）
     */
    nearestHighway(px, py) {
      let bestDist = 1e9, bestAngle = 0;
      for (let h = 0; h < this.highways.length; h++) {
        const pts = this.highways[h].pts;
        for (let i = 0; i < pts.length - 1; i++) {
          const r = window.distToSegment(px, py, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
          if (r.dist < bestDist) { bestDist = r.dist; bestAngle = r.angle; }
        }
      }
      return { dist: bestDist, angle: bestAngle };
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
    getAttraction(px, py) {
      if (this.inInterchangeExclusion(px, py, 0)) return -1.0;
      if (this.inPlayerZone(px, py, 4)) return -0.95;

      let hwAttract = 0;
      let nodeAttract = 0;

      if (!this.isMedieval) {
        // 现代城市形态（参考狂热运输2与交通地理学 Nodes vs Linkages）：
        // 1. 城际封闭高速野外段「零沿线建城吸引」（彻底消灭海星长腿！），仅在主城近郊出口处保留微弱鼓包
        const dMain = Math.hypot(px, py);
        if (dMain < 2450) {
          const nh = this.nearestHighway(px, py);
          const nearCoreFade = Math.max(0, 1 - dMain / 2450);
          hwAttract = 0.12 * Math.exp(-Math.pow(nh.dist / 240, 2)) * nearCoreFade;
        }
        const mp = this.morphParams || {};
        const mainScale = mp.mainRadiusScale || 1.04;
        const mainFalloff = mp.mainFalloff || 1.28;
        const satScale = mp.satRadiusScale || 0.85;
        const satFalloff = mp.satFalloff || 1.40;
        const funnelStr = mp.funnelStrength !== undefined ? mp.funnelStrength : 0.30;
        const funnelNearW = mp.funnelNearW || 640;
        const funnelFarW = mp.funnelFarW || 320;

        // 2. 饱满主城核（1x密核 + 2x中环，空白方向干脆内凹留农田！）+ 紧凑独立的卫星资源镇
        for (let i = 0; i < this.hubs.length; i++) {
          const hb = this.hubs[i];
          const isMain = hb.role === 'main';
          const rad = isMain ? (hb.radius || 1950) * mainScale : (hb.radius || 840) * satScale;
          const w = isMain ? 1.0 : 0.80;
          const d = Math.hypot(px - hb.x, py - hb.y) / Math.max(1, rad);
          const ang = Math.atan2(py - hb.y, px - hb.x);
          const lobe = isMain
            ? (1 + 0.08 * Math.sin(ang * 2 + this.seed * 0.3) + 0.05 * Math.cos(ang * 3 - this.seed * 0.5))
            : (1 + 0.18 * Math.sin(ang * 2 + i * 1.7 + this.seed * 0.4) + 0.12 * Math.cos(ang * 3 - i * 2.1));
          const falloff = isMain ? mainFalloff : satFalloff;
          const v = w * Math.exp(-falloff * (d / lobe) * (d / lobe));
          if (v > nodeAttract) nodeAttract = v;
        }
        // 3. 涌现的环城副中心节点
        const scList = this.subcentersRef || [];
        for (let i = 0; i < scList.length; i++) {
          const sc = scList[i];
          const d = Math.hypot(px - sc.x, py - sc.y) / 680;
          const v = (sc.weight || 0.62) * 0.82 * Math.exp(-1.35 * d * d);
          if (v > nodeAttract) nodeAttract = v;
        }
        // 4. 主城→各卫星镇「喇叭口 3/4级稀疏笼络廊道」（靠主城宽 funnelNearW → 靠小镇收窄 funnelFarW；势能严格封顶在稀疏区间！）
        if (funnelStr > 0.01) {
          for (let j = 1; j < this.hubs.length; j++) {
            const ha = this.hubs[0], hb2 = this.hubs[j];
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

      let tradeAttract = 0;
      if (this.isMedieval && this.hubs.length > 0) {
        for (let i = 0; i < this.hubs.length; i++) {
          const hb = this.hubs[i];
          const rad = (hb.radius || 500) * (this.cityScale || 1) * (hb.role === 'main' ? 1.02 : 1.08);
          const w = hb.role === 'main' ? 0.95 : 0.76;
          const d = Math.hypot(px - hb.x, py - hb.y) / Math.max(1, rad);
          const v = w * Math.exp(-1.45 * d * d);
          if (v > nodeAttract) nodeAttract = v;
        }
        if (this.hubs.length > 1) {
          const m = this.hubs[0];
          for (let i = 1; i < this.hubs.length; i++) {
            const oh = this.hubs[i];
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

      const fn = window.TensorNoise.fbm2D((px + 9000) * 0.0014, (py + 9000) * 0.0014, this.seed + 53, 3);
      const fn2 = window.TensorNoise.fbm2D((px + 3000) * 0.0034, (py + 3000) * 0.0034, this.seed + 137, 2);
      const noiseScale = this.isMedieval ? 1.0 : 0.48;
      const noiseDelta = ((fn - 0.50) * 0.44 + (fn2 - 0.50) * 0.22) * noiseScale;

      const raw = Math.min(1.0, (this.isMedieval ? nodeAttract * 0.85 : nodeAttract * 0.94) + hwAttract) - repulse * (1.0 - hwAttract * 0.65) + noiseDelta;
      return Math.max(-1.0, Math.min(1.0, raw));
    }

    /**
     * 将吸引势场 A(x, y) 映射到 [0, 1] 区间作为流线截断的城市建设密度阈值。
     * @param {number} px - 查询点 X 坐标
     * @param {number} py - 查询点 Y 坐标
     * @returns {number} 城市密度值 [0, 1]
     */
    urbanDensity(px, py) {
      const a = this.getAttraction(px, py);
      return Math.max(0, Math.min(1, (a + 0.15) / 1.15));
    }

    /**
     * 在世界坐标 (x, y) 处采样合成张量：叠加所有基场源、高速切线吸附与 FBM 旋转扰动。
     * @param {number} x - 采样点 X 坐标
     * @param {number} y - 采样点 Y 坐标
     * @returns {Tensor} 合成后的局部 2D 对称无迹张量
     */
    sample(x, y) {
      const acc = window.Tensor.zero();
      for (let i = 0; i < this.basisFields.length; i++) {
        const bf = this.basisFields[i];
        const w = bf.getWeight(x, y);
        if (w > 1e-4) acc.add(bf.getTensor(x, y), w);
      }
      if (acc.r < 1e-5) acc.add(window.Tensor.fromAngle(0), 0.5);

      if (this.highways.length && this.highwayPull > 0.01) {
        const nh = this.nearestHighway(x, y);
        if (nh.dist < 320) {
          const hwWeight = this.highwayPull * Math.exp(-Math.pow(nh.dist / 150, 2));
          acc.add(window.Tensor.fromAngle(nh.angle), hwWeight);
        }
      }

      if (this.noiseAmount > 0.001) {
        const n = window.TensorNoise.fbm2D((x + 9000) * this.noiseScale, (y + 9000) * this.noiseScale, this.seed, 3);
        acc.rotate((n - 0.5) * 2 * this.noiseAmount);
      }
      return acc;
    }
  }

  window.TensorField = TensorField;
})();
