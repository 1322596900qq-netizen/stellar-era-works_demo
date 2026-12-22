/**
 * @file core/noise.js
 * @description 确定性 2D 数值噪声、FBM 分形布朗运动与 Mulberry32 伪随机数生成器（零外部依赖）。
 * 供张量场旋转扰动、地形起伏、吸引/排斥势场、有机农田边界与森林分布复用。
 * @version 4.5.0
 */
(function () {
  /**
   * 基于整数网格坐标与种子的确定性 2D 哈希函数，输出 [0, 1) 均匀分布浮点值。
   * @param {number} ix - 整数网格 X 坐标
   * @param {number} iy - 整数网格 Y 坐标
   * @param {number} seed - 随机种子
   * @returns {number} 范围在 [0, 1) 内的确定性伪随机数
   */
  function hash2(ix, iy, seed) {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  /**
   * 2D 平滑值噪声（Value Noise），采用 Hermite 缓动曲线进行双线性插值。
   * @param {number} x - 连续空间 X 坐标
   * @param {number} y - 连续空间 Y 坐标
   * @param {number} [seed=1337] - 随机种子
   * @returns {number} 范围在 [0, 1] 内的连续平滑噪声值
   */
  function valueNoise2D(x, y, seed = 1337) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, seed);
    const b = hash2(ix + 1, iy, seed);
    const c = hash2(ix, iy + 1, seed);
    const d = hash2(ix + 1, iy + 1, seed);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }

  /**
   * 2D 分形布朗运动（Fractal Brownian Motion），叠加多层倍频噪声生成自然地形/适宜度起伏。
   * @param {number} x - 连续空间 X 坐标
   * @param {number} y - 连续空间 Y 坐标
   * @param {number} [seed=1337] - 随机种子
   * @param {number} [octaves=3] - 分形叠加层数（倍频数）
   * @returns {number} 归一化到 [0, 1] 的分形噪声值
   */
  function fbm2D(x, y, seed = 1337, octaves = 3) {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      val += valueNoise2D(x * freq, y * freq, seed + i * 97) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.02;
    }
    return val / norm;
  }

  /**
   * 创建确定性 Mulberry32 伪随机数生成器闭包，确保同一地图种子在任意设备重演结果完全一致。
   * @param {number} seed - 初始 32 位整型种子
   * @returns {function(): number} 每次调用返回 [0, 1) 随机数的无参函数
   */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  
  // v9.11 轻量性能遥测计数器（零内存分配，供「📊 性能监控」面板实时展示 FPS、科学计数法每秒计算量与缓存命中率）
  window.PerfStats = {
    fieldLookups: 0,
    lutHits: 0,
    lutBakes: 0,
    hwHashQueries: 0,
    crossCacheHits: 0,
    streamSteps: 0,
    schedScans: 0,
    astarPops: 0,
    budgetClamps: 0,
    builtCacheHits: 0,
    builtCacheIncDraws: 0,
    builtCacheRebakes: 0,
    lastLogicMs: 0,
    lastRenderMs: 0,
    lastFrameMs: 16.6,
    fps: 60,
    opsPerSec: 0,
    fieldOpsPerSec: 0,
    streamOpsPerSec: 0,
    schedOpsPerSec: 0,
    astarOpsPerSec: 0,
    clampsPerSec: 0,
    _winStart: (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(),
    _winFrames: 0,
    _prevTotalOps: 0,
    _prevField: 0,
    _prevStream: 0,
    _prevSched: 0,
    _prevAstar: 0,
    _prevClamps: 0,
    totalOps() {
      return this.fieldLookups + this.streamSteps + this.schedScans + this.astarPops;
    },
    recordFrame(now, logicMs, renderMs) {
      this.lastLogicMs = logicMs;
      this.lastRenderMs = renderMs;
      this.lastFrameMs = logicMs + renderMs;
      this._winFrames++;
      const dt = (now - this._winStart) / 1000;
      if (dt >= 0.25) {
        this.fps = this._winFrames / dt;
        const tot = this.totalOps();
        this.opsPerSec = Math.max(0, (tot - this._prevTotalOps) / dt);
        this.fieldOpsPerSec = Math.max(0, (this.fieldLookups - this._prevField) / dt);
        this.streamOpsPerSec = Math.max(0, (this.streamSteps - this._prevStream) / dt);
        this.schedOpsPerSec = Math.max(0, (this.schedScans - this._prevSched) / dt);
        this.astarOpsPerSec = Math.max(0, (this.astarPops - this._prevAstar) / dt);
        this.clampsPerSec = Math.max(0, (this.budgetClamps - this._prevClamps) / dt);
        this._prevTotalOps = tot;
        this._prevField = this.fieldLookups;
        this._prevStream = this.streamSteps;
        this._prevSched = this.schedScans;
        this._prevAstar = this.astarPops;
        this._prevClamps = this.budgetClamps;
        this._winFrames = 0;
        this._winStart = now;
        return true;
      }
      return false;
    },
    formatSci(n) {
      if (!n || n < 1e-6) return '0.00e+0';
      return n.toExponential(2);
    }
  };

  window.TensorNoise = { valueNoise2D, fbm2D, mulberry32 };
  window.FarmNoise = window.TensorNoise;
})();
