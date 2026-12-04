/**
 * @file field/tensor.js
 * @description 2D 对称无迹张量（Tensor）与基础场源（BasisField）数学基类。
 * 从 tensor_field.js 解耦抽离，严格遵循 Chen et al. (SIGGRAPH 2008) 的对称无迹 2x2 张量表示法。
 * @version 4.5.0
 */
(function () {
  /**
   * 2D 对称无迹张量类，矩阵形式为 [[m0, m1], [m1, -m0]]，用于无二义性地叠加与插值正交双轴方向场。
   *
   * @class Tensor
   * @property {number} r - 张量幅值（强度），等于 hypot(m0, m1)
   * @property {number} m0 - 张量第一分量 r * cos(2 * theta)
   * @property {number} m1 - 张量第二分量 r * sin(2 * theta)
   */
  class Tensor {
    /**
     * 构造张量实例。
     * @param {number} r - 张量强度幅值
     * @param {number} m0 - cos(2θ) 分量
     * @param {number} m1 - sin(2θ) 分量
     */
    constructor(r, m0, m1) {
      /** @type {number} */
      this.r = r;
      /** @type {number} */
      this.m0 = m0;
      /** @type {number} */
      this.m1 = m1;
    }

    /**
     * 创建零张量（用于加权叠加的累加器初值）。
     * @returns {Tensor} 零张量实例
     */
    static zero() {
      return new Tensor(0, 0, 0);
    }

    /**
     * 从主特征向量角度（弧度）构造单位强度张量。
     * @param {number} angle - 主方向角（弧度）
     * @returns {Tensor} 单位强度张量
     */
    static fromAngle(angle) {
      return new Tensor(1, Math.cos(2 * angle), Math.sin(2 * angle));
    }

    /**
     * 将另一个张量按权重原地叠加到当前张量上。
     * @param {Tensor} other - 待叠加的张量
     * @param {number} [weight=1] - 叠加权重
     * @returns {Tensor} 返回当前张量自身以便链式调用
     */
    add(other, weight = 1) {
      this.m0 += other.m0 * weight;
      this.m1 += other.m1 * weight;
      this.r = Math.hypot(this.m0, this.m1);
      return this;
    }

    /**
     * 提取当前张量的主特征向量方向角 θ ∈ (-π/2, π/2]。
     * @returns {number} 主方向角（弧度）
     */
    getTheta() {
      return this.r < 1e-8 ? 0 : Math.atan2(this.m1, this.m0) * 0.5;
    }

    /**
     * 获取当前张量的单位主特征向量（Major Eigenvector，主干道/主犁沟方向）。
     * @returns {{x: number, y: number}} 单位主特征向量
     */
    getMajor() {
      const th = this.getTheta();
      return { x: Math.cos(th), y: Math.sin(th) };
    }

    /**
     * 获取当前张量的单位次特征向量（Minor Eigenvector，与主轴正交的交叉道路/副田埂方向）。
     * @returns {{x: number, y: number}} 单位次特征向量
     */
    getMinor() {
      const th = this.getTheta() + Math.PI * 0.5;
      return { x: Math.cos(th), y: Math.sin(th) };
    }

    /**
     * 将当前张量的方向原地旋转指定弧度（常用于叠加 FBM 自然噪声弯曲）。
     * @param {number} da - 旋转角增量（弧度）
     * @returns {Tensor} 返回当前张量自身
     */
    rotate(da) {
      if (da === 0) return this;
      const th = this.getTheta() + da;
      const r = this.r || 1;
      this.m0 = r * Math.cos(2 * th);
      this.m1 = r * Math.sin(2 * th);
      return this;
    }
  }

  /**
   * 局部张量基场源（BasisField），支持网格场（'grid'）与径向场（'radial'）两种基元，按高斯函数随距离衰减。
   *
   * @class BasisField
   * @property {string} id - 场源唯一短标识符
   * @property {'grid'|'radial'} type - 基场类型：网格定向场或中心径向场
   * @property {number} x - 场源中心世界 X 坐标
   * @property {number} y - 场源中心世界 Y 坐标
   * @property {number} size - 场源特征影响半径
   * @property {number} decay - 高斯衰减系数（越大衰减越快）
   * @property {number} angle - 网格场主方向角（弧度；径向场为 0）
   */
  class BasisField {
    /**
     * 构造张量基场源。
     * @param {'grid'|'radial'} type - 基场类型
     * @param {number} x - 中心 X 坐标
     * @param {number} y - 中心 Y 坐标
     * @param {number} size - 影响半径
     * @param {number} decay - 衰减速率
     * @param {number} [angle=0] - 网格朝向弧度
     */
    constructor(type, x, y, size, decay, angle = 0) {
      /** @type {string} */
      this.id = `f_${Math.random().toString(36).slice(2, 8)}`;
      /** @type {'grid'|'radial'} */
      this.type = type;
      /** @type {number} */
      this.x = x;
      /** @type {number} */
      this.y = y;
      /** @type {number} */
      this.size = size;
      /** @type {number} */
      this.decay = decay;
      /** @type {number} */
      this.angle = angle;
    }

    /**
     * 计算该基场源在目标点 (px, py) 处的高斯衰减权重。
     * @param {number} px - 采样点 X 坐标
     * @param {number} py - 采样点 Y 坐标
     * @returns {number} 范围在 (0, 1] 的空间权重
     */
    getWeight(px, py) {
      const norm = Math.hypot(px - this.x, py - this.y) / Math.max(1, this.size);
      return Math.exp(-this.decay * norm * norm);
    }

    /**
     * 计算该基场源在目标点 (px, py) 处产生的局部张量。
     * @param {number} px - 采样点 X 坐标
     * @param {number} py - 采样点 Y 坐标
     * @returns {Tensor} 局部单位张量（径向场中心奇点返回零张量）
     */
    getTensor(px, py) {
      if (this.type === 'grid') return Tensor.fromAngle(this.angle);
      const dx = px - this.x, dy = py - this.y;
      const r2 = dx * dx + dy * dy;
      if (r2 < 1e-4) return Tensor.zero();
      const inv = 1 / r2;
      return new Tensor(1, (dx * dx - dy * dy) * inv, (2 * dx * dy) * inv);
    }
  }

  /**
   * 计算点 (px, py) 到线段 (ax, ay)-(bx, by) 的最短欧氏距离及线段朝向角。
   * @param {number} px - 采样点 X 坐标
   * @param {number} py - 采样点 Y 坐标
   * @param {number} ax - 线段起点 X 坐标
   * @param {number} ay - 线段起点 Y 坐标
   * @param {number} bx - 线段终点 X 坐标
   * @param {number} by - 线段终点 Y 坐标
   * @returns {{dist: number, angle: number}} 最短距离与线段方向角（弧度）
   */
  function distToSegment(px, py, ax, ay, bx, by) {
    const vx = bx - ax, vy = by - ay;
    const l2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2));
    const projX = ax + t * vx, projY = ay + t * vy;
    return { dist: Math.hypot(px - projX, py - projY), angle: Math.atan2(vy, vx) };
  }

  window.Tensor = Tensor;
  window.BasisField = BasisField;
  window.distToSegment = distToSegment;
})();
