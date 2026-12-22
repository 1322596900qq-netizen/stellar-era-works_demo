/**
 * @file world/bay_terrain_field.js
 * @description v8.3 地形主导张量场引擎（遵循 Chen et al. SIGGRAPH 2008: Boundary + Heightfield + Laplacian Tensor Smoothing）。
 * 核心架构（严格隔离，仅在「⚓ 海港城市」模式激活，零影响平原无海港模式！）：
 * 1. 512×512 高清 CSL 自然海湾 + 精确 70% 平原 / 30% 山川；
 * 2. 128×128 地形张量场（Terrain Tensor Grid）：
 *    - 海岸线 SDF 距离场 + 岸线切向张量（距海 0~900m 强主导，自然形成弧形滨海大道 + 正交观海街）；
 *    - 山麓等高线切向张量（距山 0~700m 强主导，自然贴山脚绕行不硬撞）；
 *    - 12 轮离散拉普拉斯张量平滑（Laplacian Smoothing），消除全部奇点与硬折角；
 * 3. 陆地连通性 BFS 选址：确保所有卫星镇与主城位于同一陆地可建平原连通域，彻底杜绝悬浮孤岛块！
 * @version 8.3.0
 */
(function () {
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / ((e1 - e0) || 1e-6), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function lerpRGB(c1, c2, t) {
    t = clamp(t, 0, 1);
    return [Math.round(lerp(c1[0], c2[0], t)), Math.round(lerp(c1[1], c2[1], t)), Math.round(lerp(c1[2], c2[2], t))];
  }
  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class FastNoise {
    constructor(seed) {
      const rng = mulberry32(seed);
      const p = new Uint8Array(256);
      for (let i = 0; i < 256; i++) p[i] = i;
      for (let i = 255; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = p[i]; p[i] = p[j]; p[j] = tmp;
      }
      this.perm = new Uint8Array(512);
      for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    }
    _g(h, x, y) {
      const k = h & 7;
      const u = k < 4 ? x : y, v = k < 4 ? y : x;
      return ((k & 1) ? -u : u) + ((k & 2) ? -2 * v : 2 * v);
    }
    n2(x, y) {
      const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
      const xf = x - Math.floor(x), yf = y - Math.floor(y);
      const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
      const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
      const p = this.perm;
      const aa = p[p[X] + Y], ab = p[p[X] + Y + 1], ba = p[p[X + 1] + Y], bb = p[p[X + 1] + Y + 1];
      const x1 = this._g(aa, xf, yf) * (1 - u) + this._g(ba, xf - 1, yf) * u;
      const x2 = this._g(ab, xf, yf - 1) * (1 - u) + this._g(bb, xf - 1, yf - 1) * u;
      return (x1 * (1 - v) + x2 * v) * 0.45;
    }
    fbm(x, y, oct = 4) {
      let sum = 0, amp = 0.5, freq = 1, norm = 0;
      for (let i = 0; i < oct; i++) {
        sum += amp * this.n2(x * freq, y * freq);
        norm += amp; amp *= 0.5; freq *= 2.05;
      }
      return sum / (norm || 1);
    }
    ridged(x, y, oct = 3) {
      let sum = 0, amp = 0.5, freq = 1, w = 1, norm = 0;
      for (let i = 0; i < oct; i++) {
        let n = 1 - Math.abs(this.n2(x * freq, y * freq));
        n = n * n * w; w = clamp(n * 1.8, 0.15, 1.0);
        sum += n * amp; norm += amp; amp *= 0.52; freq *= 2.1;
      }
      return sum / (norm || 1);
    }
  }

  const CSL_BANDS = [
    { h: 0.00, c: [164, 210, 136] },
    { h: 0.06, c: [196, 222, 156] },
    { h: 0.13, c: [226, 230, 174] },
    { h: 0.21, c: [236, 218, 162] },
    { h: 0.31, c: [220, 188, 130] },
    { h: 0.43, c: [198, 158, 102] },
    { h: 0.56, c: [176, 132, 82]  },
    { h: 0.72, c: [152, 108, 66]  },
  ];

  function sampleCSL(h) {
    const step = 0.052;
    const hQ = Math.floor(h / step) * step;
    const hEff = hQ * 0.74 + h * 0.26;
    for (let i = 0; i < CSL_BANDS.length - 1; i++) {
      if (hEff <= CSL_BANDS[i + 1].h) {
        const t = (hEff - CSL_BANDS[i].h) / (CSL_BANDS[i + 1].h - CSL_BANDS[i].h);
        return lerpRGB(CSL_BANDS[i].c, CSL_BANDS[i + 1].c, t);
      }
    }
    return CSL_BANDS[CSL_BANDS.length - 1].c;
  }

  class BayTerrainField {
    constructor(dim = 512, worldSizeM = 14000) {
      this.dim = dim;
      this.tDim = 128; // 128x128 拉普拉斯平滑张量场网格
      this.worldSizeM = worldSizeM;
      this.halfM = worldSizeM * 0.5;
      this.active = false;
      this.archetype = 'csl_peninsula';
      this.seed = 2026;
      this.heightMap = new Float32Array(dim * dim);
      this.waterMask = new Uint8Array(dim * dim);
      this.mountainMask = new Uint8Array(dim * dim);
      // 128x128 地形主导张量场数据（cos(2θ), sin(2θ), 海岸权重, 山麓权重）
      this.tCos2 = new Float32Array(this.tDim * this.tDim);
      this.tSin2 = new Float32Array(this.tDim * this.tDim);
      this.tCoastW = new Float32Array(this.tDim * this.tDim);
      this.tMtnW = new Float32Array(this.tDim * this.tDim);
      this.mainCitySpot = { x: 0, y: 0 };
      this.satSpots = [];
      this.landCorridors = [];
      this.originX = 0;
      this.originY = 0;
      this._rgba = null;
      this._offCanvas = null;
    }

    clear() {
      this.active = false;
      this.satSpots = [];
      this.landCorridors = [];
      this.originX = 0;
      this.originY = 0;
      this._offCanvas = null;
    }

    generate(archetype = 'csl_peninsula', seed = 2026, mountainRatio = 30, opts = {}) {
      this.originX = 0; this.originY = 0;
      this.active = true;
      this.archetype = archetype;
      this.seed = seed;
      const dim = this.dim;
      const noise = new FastNoise(seed);
      const rng = mulberry32(seed * 97 + 13);
      const rot = (rng() - 0.5) * 0.30;
      const cosR = Math.cos(rot), sinR = Math.sin(rot);

      const hMap = this.heightMap;
      const wMask = this.waterMask;
      const mMask = this.mountainMask;
      wMask.fill(0); mMask.fill(0);

      const coastArr = new Float32Array(dim * dim);
      const mtnPotArr = new Float32Array(dim * dim);
      const landMtnVals = [];
      // v8.5 内陆山水模式专属：生成 2~3 座有机自然湖泊（避开中心古城核，供滨湖大道环绕与高速架桥！）
      const lakes = [];
      if (archetype === 'inland_hills') {
        const lakeCount = 2 + (rng() < 0.6 ? 1 : 0);
        const baseA = rng() * Math.PI * 2;
        for (let lk = 0; lk < lakeCount; lk++) {
          const a = baseA + (lk / lakeCount) * Math.PI * 2 + (rng() - 0.5) * 0.65;
          const distN = 0.34 + rng() * 0.24; // ~2.4km ~ 4.1km
          lakes.push({
            cx: Math.cos(a) * distN,
            cy: Math.sin(a) * distN,
            rx: 0.13 + rng() * 0.08,
            ry: 0.09 + rng() * 0.06,
            rot: rng() * Math.PI,
          });
        }
      }

      for (let gy = 0; gy < dim; gy++) {
        const ny = (gy / (dim - 1)) * 2 - 1;
        for (let gx = 0; gx < dim; gx++) {
          const nx = (gx / (dim - 1)) * 2 - 1;
          const idx = gy * dim + gx;
          const rx0 = nx * cosR - ny * sinR;
          const ry0 = nx * sinR + ny * cosR;
          const w1x = noise.fbm(rx0 * 1.65 + 7.1, ry0 * 1.65 - 3.4, 4) * 0.27;
          const w1y = noise.fbm(rx0 * 1.65 - 5.3, ry0 * 1.65 + 9.2, 4) * 0.27;
          const rx = rx0 + w1x, ry = ry0 + w1y;
          const detail = noise.fbm(rx * 4.2 + 12.7, ry * 4.2 - 8.3, 4) * 0.13 + noise.fbm(rx * 9.2 - 2.1, ry * 9.2 + 6.4, 3) * 0.04;

          let cs = 0;
          if (archetype === 'csl_peninsula') {
            const diag = (rx * 0.54 - ry * 0.72) + 0.16;
            const cove1 = Math.exp(-Math.pow((rx + 0.16) / 0.24, 2) - Math.pow((ry + 0.06) / 0.32, 2)) * 0.40;
            const cove2 = Math.exp(-Math.pow((rx - 0.34) / 0.25, 2) - Math.pow((ry - 0.18) / 0.28, 2)) * 0.36;
            const southPen = Math.exp(-Math.pow((rx - 0.18) / 0.36, 2) - Math.pow((ry - 0.52) / 0.34, 2)) * 0.36;
            const westBayRim = smoothstep(-0.56, -0.92, rx0) * 0.62;
            cs = diag - cove1 - cove2 + southPen - westBayRim + detail;
            if (rx0 < -0.15 && ry0 > 0.05) {
              const islN = noise.fbm(rx0 * 3.8 + 19.4, ry0 * 3.8 - 11.2, 3);
              const islBoost = smoothstep(0.22, 0.46, islN) * 0.56;
              if (islBoost > 0.05) cs = Math.max(cs, -0.18 + islBoost);
            }
          } else if (archetype === 'san_francisco') {
            const westSea = smoothstep(-0.34, -0.68, rx) * 0.74;
            const innerBay = Math.exp(-Math.pow((rx - 0.02) / 0.27, 2) - Math.pow((ry - 0.05) / 0.52, 2)) * 0.56;
            const strait = Math.exp(-Math.pow((rx + 0.26) / 0.22, 2) - Math.pow((ry + 0.06) / 0.09, 2)) * 0.46;
            cs = 0.35 - westSea - innerBay - strait + detail;
          } else if (archetype === 'greater_bay') {
            const southSea = smoothstep(0.32, 0.72, ry) * 0.76;
            const funnelW = 0.14 + clamp((ry + 0.6) / 1.2, 0, 1) * 0.36;
            const funnel = Math.exp(-Math.pow(rx / funnelW, 2)) * smoothstep(-0.68, -0.25, ry) * 0.54;
            cs = 0.35 - southSea - funnel + detail;
          } else if (archetype === 'inland_hills') {
            // v8.5 内陆山水盆地：零海洋，全陆地底板 + 2~3 座自然有机湖泊
            cs = 0.42 + detail * 0.45;
            for (let lk = 0; lk < lakes.length; lk++) {
              const L = lakes[lk];
              const dx = rx - L.cx, dy = ry - L.cy;
              const cr = Math.cos(L.rot), sr = Math.sin(L.rot);
              const lx = (dx * cr - dy * sr) / L.rx;
              const ly = (dx * sr + dy * cr) / L.ry;
              const blob = Math.exp(-(lx * lx + ly * ly) * 1.15);
              cs -= blob * 0.68;
            }
          } else {
            const southSea = smoothstep(0.45, 0.80, ry) * 0.75;
            const bay = Math.exp(-Math.pow((rx - 0.02) / 0.35, 2) - Math.pow((ry - 0.16) / 0.36, 2)) * 0.60;
            const channel = Math.exp(-Math.pow((rx + 0.04) / 0.12, 2) - Math.pow((ry - 0.62) / 0.28, 2)) * 0.52;
            cs = 0.35 - southSea - bay - channel + detail;
          }

          coastArr[idx] = cs;
          const mtnBase = noise.fbm(nx * 1.45 + 23.1, ny * 1.45 - 17.6, 3) * 0.5 + 0.5;
          const mtnRidge = noise.ridged(nx * 2.25 - 8.4, ny * 2.25 + 11.9, 3);
          const guard = smoothstep(0.02, 0.22, cs);
          let pot = (mtnBase * 0.62 + mtnRidge * 0.38) * (0.28 + 0.72 * guard);
          if (archetype === 'inland_hills') {
            // 保护中心古城谷地（半径 ~1.3km 内压低山势，确保中世纪古城核与近郊村落有开阔平地）
            const dCentN = Math.hypot(nx, ny);
            pot *= smoothstep(0.14, 0.34, dCentN);
          }
          mtnPotArr[idx] = pot;
          if (cs > 0) landMtnVals.push(pot);
        }
      }

      const targetFrac = clamp(mountainRatio / 100, 0.08, 0.60);
      landMtnVals.sort((a, b) => a - b);
      const mtnTh = landMtnVals.length > 20
        ? landMtnVals[Math.min(landMtnVals.length - 1, Math.floor(landMtnVals.length * (1 - targetFrac)))]
        : 0.68;

      for (let gy = 0; gy < dim; gy++) {
        const ny = (gy / (dim - 1)) * 2 - 1;
        for (let gx = 0; gx < dim; gx++) {
          const nx = (gx / (dim - 1)) * 2 - 1;
          const idx = gy * dim + gx;
          const cs = coastArr[idx];
          if (cs <= 0) {
            wMask[idx] = 1;
            hMap[idx] = cs * 0.8;
          } else {
            const plain = Math.min(0.11, cs * 0.22) + (noise.fbm(nx * 3.0, ny * 3.0, 3) * 0.5 + 0.5) * 0.04;
            const pot = mtnPotArr[idx];
            let mtnAdd = 0;
            if (pot > mtnTh) {
              const t = (pot - mtnTh) / Math.max(0.08, 1 - mtnTh);
              mtnAdd = Math.pow(t, 1.15) * 0.64;
              mMask[idx] = 1;
            }
            hMap[idx] = plain + mtnAdd;
          }
        }
      }

      this._buildTerrainTensorField();
      this._pickConnectedPlainSites(opts);
      this._bakePixels();
    }

    /**
     * 核心算法（Chen et al. SIGGRAPH 2008）：
     * 1. 在 128×128 网格计算精确的海岸线距离场（Chamfer SDF）与山麓距离场；
     * 2. 由 SDF 梯度提取严格沿海岸线切向 & 山麓等高线切向的边界张量；
     * 3. 对全图张量场 (cos2θ, sin2θ) 执行 14 轮离散拉普拉斯平滑（保留边界条件），
     *    让地形张量场像水流一样从海岸线和山脚平滑渗透至整片平原！
     */
    _buildTerrainTensorField() {
      const td = this.tDim;
      const scale = this.dim / td;
      const cellM = this.worldSizeM / td; // ~109m/格

      const dCoast = new Float32Array(td * td);
      const dMtn = new Float32Array(td * td);
      const hSub = new Float32Array(td * td);
      const INF = 1e6;

      for (let ty = 0; ty < td; ty++) {
        const sy = Math.min(this.dim - 1, Math.floor((ty + 0.5) * scale));
        for (let tx = 0; tx < td; tx++) {
          const sx = Math.min(this.dim - 1, Math.floor((tx + 0.5) * scale));
          const i = ty * td + tx;
          const si = sy * this.dim + sx;
          hSub[i] = this.heightMap[si];
          dCoast[i] = this.waterMask[si] >= 1 ? 0 : INF;
          dMtn[i] = this.mountainMask[si] === 1 ? 0 : INF;
        }
      }

      // 两遍 Chamfer 距离变换，O(N) 毫秒级得到精确海岸 SDF 与山麓 SDF！
      const runEDT = (distArr) => {
        for (let y = 0; y < td; y++) {
          for (let x = 0; x < td; x++) {
            const i = y * td + x;
            let v = distArr[i];
            if (x > 0) v = Math.min(v, distArr[i - 1] + 1);
            if (y > 0) v = Math.min(v, distArr[i - td] + 1);
            if (x > 0 && y > 0) v = Math.min(v, distArr[i - td - 1] + 1.414);
            if (x < td - 1 && y > 0) v = Math.min(v, distArr[i - td + 1] + 1.414);
            distArr[i] = v;
          }
        }
        for (let y = td - 1; y >= 0; y--) {
          for (let x = td - 1; x >= 0; x--) {
            const i = y * td + x;
            let v = distArr[i];
            if (x < td - 1) v = Math.min(v, distArr[i + 1] + 1);
            if (y < td - 1) v = Math.min(v, distArr[i + td] + 1);
            if (x < td - 1 && y < td - 1) v = Math.min(v, distArr[i + td + 1] + 1.414);
            if (x > 0 && y < td - 1) v = Math.min(v, distArr[i + td - 1] + 1.414);
            distArr[i] = v;
          }
        }
      };
      runEDT(dCoast);
      runEDT(dMtn);

      // 合成边界条件张量：海岸线切向（强主权重） + 山麓等高线切向（次强权重）
      const c2 = this.tCos2;
      const s2 = this.tSin2;
      const cwArr = this.tCoastW;
      const mwArr = this.tMtnW;
      const pinned = new Float32Array(td * td);

      for (let y = 1; y < td - 1; y++) {
        for (let x = 1; x < td - 1; x++) {
          const i = y * td + x;
          const dcM = dCoast[i] * cellM;
          const dmM = dMtn[i] * cellM;

          let accC = 0, accS = 0, wSum = 0;

          // 1. 海岸线 SDF 切向场（距海 0~1600m 强力顺岸引导！）
          const gcx = dCoast[i + 1] - dCoast[i - 1];
          const gcy = dCoast[i + td] - dCoast[i - td];
          const gcl = Math.hypot(gcx, gcy);
          const wCoast = dcM > 1 ? Math.exp(-Math.pow(dcM / 820, 2)) * 4.2 : 0;
          cwArr[i] = wCoast;
          if (gcl > 0.05 && wCoast > 0.02) {
            // 海岸切向 = 垂直于距离场梯度 (-gcy, gcx)
            const ang = Math.atan2(gcx, -gcy);
            accC += Math.cos(2 * ang) * wCoast;
            accS += Math.sin(2 * ang) * wCoast;
            wSum += wCoast;
          }

          // 2. 山麓 SDF 切向场（距山 0~1100m 顺山麓等高线绕山引导！）
          const gmx = dMtn[i + 1] - dMtn[i - 1];
          const gmy = dMtn[i + td] - dMtn[i - td];
          const gml = Math.hypot(gmx, gmy);
          const wMtn = dmM > 1 ? Math.exp(-Math.pow(dmM / 620, 2)) * 3.0 : 0;
          mwArr[i] = wMtn;
          if (gml > 0.05 && wMtn > 0.02) {
            const ang = Math.atan2(gmx, -gmy);
            accC += Math.cos(2 * ang) * wMtn;
            accS += Math.sin(2 * ang) * wMtn;
            wSum += wMtn;
          }

          if (wSum > 0.05) {
            const mag = Math.hypot(accC, accS) || 1;
            c2[i] = accC / mag;
            s2[i] = accS / mag;
            pinned[i] = clamp((wCoast + wMtn) / 4.2, 0.08, 0.85);
          } else {
            // 远离海岸与山脉的广袤平缓腹地：温和初始化，交由拉普拉斯平滑从海岸和山脉自然传播填充！
            c2[i] = 0; s2[i] = 0; pinned[i] = 0;
          }
        }
      }

      // 14 轮离散拉普拉斯平滑（Chen et al. SIGGRAPH 2008 Section 5.3）：
      // 将海岸与山麓边界方向平滑传播到整片内陆平原，彻底消灭奇点与硬转角！
      const tmpC = new Float32Array(td * td);
      const tmpS = new Float32Array(td * td);
      for (let iter = 0; iter < 14; iter++) {
        for (let y = 1; y < td - 1; y++) {
          for (let x = 1; x < td - 1; x++) {
            const i = y * td + x;
            const avgC = (c2[i - 1] + c2[i + 1] + c2[i - td] + c2[i + td]) * 0.25;
            const avgS = (s2[i - 1] + s2[i + 1] + s2[i - td] + s2[i + td]) * 0.25;
            const pin = pinned[i];
            tmpC[i] = c2[i] * pin + avgC * (1 - pin);
            tmpS[i] = s2[i] * pin + avgS * (1 - pin);
          }
        }
        c2.set(tmpC);
        s2.set(tmpS);
      }
      // 最终归一化
      for (let i = 0; i < td * td; i++) {
        const l = Math.hypot(c2[i], s2[i]);
        if (l > 1e-4) { c2[i] /= l; s2[i] /= l; }
        else { c2[i] = 1; s2[i] = 0; }
      }
    }

    /** 双线性采样平滑后的地形主导张量场（供 TensorField.sample 与可视化共用！） */
    sampleTerrainTensor(wx, wy) {
      if (!this.active) return null;
      const td = this.tDim;
      const fx = clamp(((wx + this.originX + this.halfM) / this.worldSizeM) * (td - 1), 0, td - 1.001);
      const fy = clamp(((wy + this.originY + this.halfM) / this.worldSizeM) * (td - 1), 0, td - 1.001);
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0;
      const i00 = y0 * td + x0, i10 = i00 + 1, i01 = i00 + td, i11 = i01 + 1;

      const bilerp = (arr) =>
        (arr[i00] * (1 - tx) + arr[i10] * tx) * (1 - ty) +
        (arr[i01] * (1 - tx) + arr[i11] * tx) * ty;

      const c2 = bilerp(this.tCos2);
      const s2 = bilerp(this.tSin2);
      const cw = bilerp(this.tCoastW);
      const mw = bilerp(this.tMtnW);
      const ang = 0.5 * Math.atan2(s2, c2);
      return {
        angle: ang,
        tx: Math.cos(ang),
        ty: Math.sin(ang),
        coastWeight: cw,
        mtnWeight: mw,
        // 地形张量场全场主导权重：岸边/山麓极强(3.0~4.5)，内陆平原依然保持柔和主导(1.4)！
        totalWeight: Math.max(1.4, cw + mw),
      };
    }

    /** 陆地连通性 BFS 选址：确保主城与全部卫星镇位于同一陆地可建平原连通域，彻底杜绝悬浮孤岛块！ */
    _pickConnectedPlainSites(opts = {}) {
      const td = this.tDim;
      const scale = this.dim / td;
      const toW = (g) => (g / (td - 1) - 0.5) * this.worldSizeM;

      // 1. 在 128x128 粗网格上做可建平原连通分量标记，挑出面积最大的主陆地平原！
      const comp = new Int32Array(td * td);
      let bestCompId = 0, bestCompSize = 0, curId = 0;
      const isPlain = (tx, ty) => {
        const sx = Math.min(this.dim - 1, Math.floor((tx + 0.5) * scale));
        const sy = Math.min(this.dim - 1, Math.floor((ty + 0.5) * scale));
        const si = sy * this.dim + sx;
        return this.waterMask[si] === 0 && this.mountainMask[si] === 0;
      };
      const queue = new Int32Array(td * td);
      for (let y = 2; y < td - 2; y++) {
        for (let x = 2; x < td - 2; x++) {
          const idx = y * td + x;
          if (comp[idx] !== 0 || !isPlain(x, y)) continue;
          curId++;
          let head = 0, tail = 0;
          queue[tail++] = idx;
          comp[idx] = curId;
          while (head < tail) {
            const u = queue[head++];
            const ux = u % td, uy = (u / td) | 0;
            const nbs = [u - 1, u + 1, u - td, u + td];
            for (const v of nbs) {
              const vx = v % td, vy = (v / td) | 0;
              if (vx < 2 || vx >= td - 2 || vy < 2 || vy >= td - 2) continue;
              if (comp[v] === 0 && isPlain(vx, vy)) {
                comp[v] = curId;
                queue[tail++] = v;
              }
            }
          }
          if (tail > bestCompSize) { bestCompSize = tail; bestCompId = curId; }
        }
      }

      // 2. 在最大连通平原中寻找黄金主城核（海湾模式贴湾，内陆山水模式居中开阔谷地）
      let bestMain = { x: 0, y: 0, score: -1e9 };
      const isInland = this.archetype === 'inland_hills';
      // v4.5.5 海洋半岛模式主城核优先留足 350m 八方向干陆缓冲（覆盖中世纪老城半径），防止老城区被海岸线齐刷刷截断；若半岛较窄自动降级回退
      const coastBuffers = (opts && opts.centerOnMain && !isInland) ? [350, 280, 210] : [0];
      for (const reqBuf of coastBuffers) {
        for (let y = 14; y < td - 14; y += 3) {
          for (let x = 14; x < td - 14; x += 3) {
            const i = y * td + x;
            if (comp[i] !== bestCompId) continue;
            const cw = this.tCoastW[i];
            const mw = this.tMtnW[i];
            const dCent = Math.hypot(x - td * 0.5, y - td * 0.5) / td;
            let edgePenalty = 0;
            if (opts && opts.centerOnMain && !isInland) {
              const wx0 = toW(x), wy0 = toW(y);
              if (this.isRoadBlocked(wx0, wy0, reqBuf)) continue;
              const dBuf = reqBuf * 0.72;
              if (this.isRoadBlocked(wx0 + dBuf, wy0 + dBuf, 0) || this.isRoadBlocked(wx0 - dBuf, wy0 + dBuf, 0) ||
                  this.isRoadBlocked(wx0 + dBuf, wy0 - dBuf, 0) || this.isRoadBlocked(wx0 - dBuf, wy0 - dBuf, 0)) continue;
              const margin = Math.min(x, td - 1 - x, y, td - 1 - y) / td;
              if (margin < 0.30) edgePenalty = (0.30 - margin) * 24.0;
            }
            const score = isInland
              ? (-dCent * 9.0 - mw * 2.0 - cw * 1.2)
              : (Math.min(3.5, cw) * 2.6 - mw * 1.4 - dCent * 4.5 - edgePenalty);
            if (score > bestMain.score) {
              bestMain = { x: Math.round(toW(x)), y: Math.round(toW(y)), score };
            }
          }
        }
        if (bestMain.score > -1e8) break;
      }
      // v9.3 支持玩家手动点选开局地点（customMainRaw 为未平移前的地图世界坐标，保证地形不变仅改开局落点！）
      this._comp = comp;
      this._bestCompId = bestCompId;
      this.mainCitySpot = { x: bestMain.x, y: bestMain.y };

      // 3. v8.4 沿海 + 内陆均衡选址（全部位于同一连通平原域 bestCompId，绝不悬浮孤岛！）：
      //    - 1 座滨海卫星镇（沿湾延伸）
      //    - 2 座内陆平原/山谷卫星镇（深入绿色内陆腹地，拉动城市向内陆探索并形成完整陆地稀疏走廊网！）
      const coastalCands = [];
      const inlandCands = [];
      for (let y = 10; y < td - 10; y += 3) {
        for (let x = 10; x < td - 10; x += 3) {
          const i = y * td + x;
          if (comp[i] !== bestCompId) continue;
          const wx = toW(x), wy = toW(y);
          // [OPEN-06] 统一干地缓冲口径（>=48m > RL7 审计 20m），根治多种子（如 seed=420）资源小镇贴边踩水/山体！
          if (this.isRoadBlocked(wx, wy, 48)) continue;
          const dM = Math.hypot(wx - bestMain.x, wy - bestMain.y);
          if (dM < 2600 || dM > 6100) continue;
          const cw = this.tCoastW[i];
          const mw = this.tMtnW[i];
          if (cw >= 0.75) {
            coastalCands.push({ x: Math.round(wx), y: Math.round(wy), gx: x, gy: y, kind: 'coastal', score: Math.min(3.2, cw) * 1.8 - mw * 0.9 });
          } else {
            // 内陆开阔平原优先：远离海岸、远离陡山，且分布在不同方位以充分探索内陆
            const distBonus = 1.0 - Math.abs(dM - 4400) / 2800;
            inlandCands.push({ x: Math.round(wx), y: Math.round(wy), gx: x, gy: y, kind: 'inland', score: 2.2 - cw * 1.6 - mw * 1.1 + distBonus * 1.4 });
          }
        }
      }
      coastalCands.sort((a, b) => b.score - a.score);
      inlandCands.sort((a, b) => b.score - a.score);
      this.satSpots = [];
      // 先选 2 座相距 >= 2600m 的内陆平原卫星镇
      for (const sc of inlandCands) {
        if (this.satSpots.length >= 2) break;
        if (!this.satSpots.some((o) => Math.hypot(o.x - sc.x, o.y - sc.y) < 2600)) {
          this.satSpots.push(sc);
        }
      }
      // 再选 1 座滨海卫星镇（或备选内陆镇凑足 3 座）
      for (const sc of coastalCands.concat(inlandCands)) {
        if (this.satSpots.length >= 3) break;
        if (!this.satSpots.some((o) => Math.hypot(o.x - sc.x, o.y - sc.y) < 2300)) {
          this.satSpots.push(sc);
        }
      }

      // 4. v8.4 在可建平原网格上用 BFS 求主城↔各卫星镇及相邻卫星镇间的真实陆地绕湾走廊（绝不跨海切直线！）
      this.landCorridors = [];
      const toGrid = (wx, wy) => ({
        gx: clamp(Math.round(((wx + this.halfM) / this.worldSizeM) * (td - 1)), 2, td - 3),
        gy: clamp(Math.round(((wy + this.halfM) / this.worldSizeM) * (td - 1)), 2, td - 3),
      });
      const findLandPath = (ax, ay, bx, by) => {
        const s = toGrid(ax, ay), e = toGrid(bx, by);
        const startIdx = s.gy * td + s.gx;
        const endIdx = e.gy * td + e.gx;
        const prev = new Int32Array(td * td);
        prev.fill(-1);
        const q = new Int32Array(td * td);
        let h = 0, t = 0;
        q[t++] = startIdx;
        prev[startIdx] = startIdx;
        let found = false;
        while (h < t) {
          const u = q[h++];
          if (u === endIdx) { found = true; break; }
          const ux = u % td, uy = (u / td) | 0;
          const nbs = [u - 1, u + 1, u - td, u + td, u - td - 1, u - td + 1, u + td - 1, u + td + 1];
          for (const v of nbs) {
            const vx = v % td, vy = (v / td) | 0;
            if (vx < 2 || vx >= td - 2 || vy < 2 || vy >= td - 2) continue;
            if (prev[v] === -1 && comp[v] === bestCompId) {
              prev[v] = u;
              q[t++] = v;
            }
          }
        }
        if (!found) return null;
        const rawPts = [];
        let cur = endIdx;
        while (cur !== startIdx && rawPts.length < td * 4) {
          rawPts.push({ x: Math.round(toW(cur % td)), y: Math.round(toW((cur / td) | 0)) });
          cur = prev[cur];
        }
        rawPts.push({ x: Math.round(ax), y: Math.round(ay) });
        rawPts.reverse();
        // 抽稀到 ~320m 步长并做一次中点平滑，使稀疏走廊自然优雅
        const sampled = [rawPts[0]];
        for (let k = 3; k < rawPts.length - 1; k += 3) sampled.push(rawPts[k]);
        sampled.push(rawPts[rawPts.length - 1]);
        return sampled;
      };

      for (const sc of this.satSpots) {
        const path = findLandPath(this.mainCitySpot.x, this.mainCitySpot.y, sc.x, sc.y);
        if (path && path.length >= 2) this.landCorridors.push({ kind: 'main_sat', pts: path });
      }
      for (let i = 0; i < this.satSpots.length; i++) {
        for (let j = i + 1; j < this.satSpots.length; j++) {
          const d = Math.hypot(this.satSpots[i].x - this.satSpots[j].x, this.satSpots[i].y - this.satSpots[j].y);
          if (d < 6400) {
            const path = findLandPath(this.satSpots[i].x, this.satSpots[i].y, this.satSpots[j].x, this.satSpots[j].y);
            if (path && path.length >= 2) this.landCorridors.push({ kind: 'sat_sat', pts: path });
          }
        }
      }

      // v8.5 若启用 centerOnMain（中世纪→现代演进模式），将地形坐标系平移使主城核精确位于 (0, 0)！
      if (opts && opts.centerOnMain) {
        this.originX = this.mainCitySpot.x;
        this.originY = this.mainCitySpot.y;
        this.mainCitySpot = { x: 0, y: 0 };
        for (const sc of this.satSpots) {
          sc.x -= this.originX;
          sc.y -= this.originY;
        }
        for (const corr of this.landCorridors) {
          for (const pt of corr.pts) {
            pt.x -= this.originX;
            pt.y -= this.originY;
          }
        }
      }
    }

    /**
     * v9.4 玩家自选开局点专用：底图、山海、资源卫星镇 100% 固定不动，仅重新计算新开局点到各固定资源镇的陆地绕湾走廊！
     */
    rebuildLandCorridorsFrom(startPt) {
      if (!this.active || !startPt || !this._comp) return;
      const td = this.tDim;
      const comp = this._comp;
      const toW = (g) => (g / (td - 1) - 0.5) * this.worldSizeM;
      const toGrid = (wx, wy) => ({
        gx: clamp(Math.round(((wx + this.originX + this.halfM) / this.worldSizeM) * (td - 1)), 2, td - 3),
        gy: clamp(Math.round(((wy + this.originY + this.halfM) / this.worldSizeM) * (td - 1)), 2, td - 3),
      });
      const sg = toGrid(startPt.x, startPt.y);
      const startComp = comp[sg.gy * td + sg.gx] || this._bestCompId;
      const findPath = (ax, ay, bx, by) => {
        const s = toGrid(ax, ay), e = toGrid(bx, by);
        const sIdx = s.gy * td + s.gx, eIdx = e.gy * td + e.gx;
        const prev = new Int32Array(td * td); prev.fill(-1);
        const q = new Int32Array(td * td);
        let h = 0, t = 0; q[t++] = sIdx; prev[sIdx] = sIdx;
        let found = false;
        while (h < t) {
          const u = q[h++];
          if (u === eIdx) { found = true; break; }
          const nbs = [u - 1, u + 1, u - td, u + td, u - td - 1, u - td + 1, u + td - 1, u + td + 1];
          for (const v of nbs) {
            const vx = v % td, vy = (v / td) | 0;
            if (vx < 2 || vx >= td - 2 || vy < 2 || vy >= td - 2) continue;
            if (prev[v] === -1 && (comp[v] === startComp || comp[v] === this._bestCompId)) {
              prev[v] = u; q[t++] = v;
            }
          }
        }
        if (!found) return null;
        const rawPts = [];
        let cur = eIdx;
        while (cur !== sIdx && rawPts.length < td * 4) {
          rawPts.push({ x: Math.round(toW(cur % td) - this.originX), y: Math.round(toW((cur / td) | 0) - this.originY) });
          cur = prev[cur];
        }
        rawPts.push({ x: Math.round(ax), y: Math.round(ay) });
        rawPts.reverse();
        const sampled = [rawPts[0]];
        for (let k = 3; k < rawPts.length - 1; k += 3) sampled.push(rawPts[k]);
        sampled.push(rawPts[rawPts.length - 1]);
        return sampled;
      };
      const newCorrs = this.landCorridors.filter((c) => c.kind === 'sat_sat');
      for (const sc of (this.satSpots || [])) {
        const p = findPath(startPt.x, startPt.y, sc.x, sc.y);
        if (p && p.length >= 2) newCorrs.push({ kind: 'main_sat', pts: p });
      }
      this.landCorridors = newCorrs;
    }

    _bakePixels() {
      const dim = this.dim;
      const rgba = new Uint8ClampedArray(dim * dim * 4);
      const hMap = this.heightMap;
      const wMask = this.waterMask;

      for (let gy = 0; gy < dim; gy++) {
        for (let gx = 0; gx < dim; gx++) {
          const idx = gy * dim + gx;
          const wm = wMask[idx];
          const h = hMap[idx];
          const isCoast = wm >= 1 && (
            (gx > 0 && wMask[idx - 1] === 0) || (gx < dim - 1 && wMask[idx + 1] === 0) ||
            (gy > 0 && wMask[idx - dim] === 0) || (gy < dim - 1 && wMask[idx + dim] === 0)
          );
          let rgb;
          if (wm >= 1) {
            rgb = isCoast ? [68, 148, 204] : [112, 186, 232];
          } else {
            const hR = hMap[gy * dim + Math.min(dim - 1, gx + 1)];
            const hD = hMap[Math.min(dim - 1, gy + 1) * dim + gx];
            const stepHit = (Math.floor(h / 0.075) !== Math.floor(hR / 0.075)) || (Math.floor(h / 0.075) !== Math.floor(hD / 0.075));
            rgb = sampleCSL(Math.max(0, h));
            if (stepHit && h > 0.16) {
              rgb = [Math.max(0, rgb[0] - 18), Math.max(0, rgb[1] - 18), Math.max(0, rgb[2] - 16)];
            }
          }
          const p4 = idx * 4;
          rgba[p4] = rgb[0]; rgba[p4 + 1] = rgb[1]; rgba[p4 + 2] = rgb[2]; rgba[p4 + 3] = 255;
        }
      }
      this._rgba = rgba;
      if (typeof document !== 'undefined' && document.createElement) {
        const oc = document.createElement('canvas');
        oc.width = dim; oc.height = dim;
        const octx = oc.getContext('2d');
        const imgData = octx.createImageData(dim, dim);
        imgData.data.set(rgba);
        octx.putImageData(imgData, 0, 0);
        this._offCanvas = oc;
      }
    }

    _toIdx(wx, wy) {
      const gx = Math.floor(((wx + this.originX + this.halfM) / this.worldSizeM) * (this.dim - 1));
      const gy = Math.floor(((wy + this.originY + this.halfM) / this.worldSizeM) * (this.dim - 1));
      if (gx < 0 || gx >= this.dim || gy < 0 || gy >= this.dim) return -1;
      return gy * this.dim + gx;
    }

    isRoadBlocked(wx, wy, pad = 0) {
      if (!this.active) return false;
      const check = (x, y) => {
        const idx = this._toIdx(x, y);
        if (idx < 0) return false;
        return this.waterMask[idx] >= 1 || this.mountainMask[idx] === 1;
      };
      if (check(wx, wy)) return true;
      if (pad > 12) {
        return check(wx + pad, wy) || check(wx - pad, wy) || check(wx, wy + pad) || check(wx, wy - pad);
      }
      return false;
    }

    /**
     * v8.6 基于真实基建每公里造价比例标定的高速地形代价表（以平原郊区 = 1.0 为基准）：
     * - 平原地面高速：1.0x（附加代价 0）
     * - 城区高密拆迁/高架：~3.5x~4.5x（由 highway_network.js urbanPen 计算）
     * - 山区穿山隧道：~5.8x（附加代价 4.8；严禁山上修露天高速，强制 elevHint='tunnel'！）
     * - 浅湾/湖泊跨水大桥：~7.5x（附加代价 6.5；真实跨海大桥造价 > 穿山隧道 > 城区拆迁，仅窄湾/短湖省大绕行才架桥，强制 elevHint='elevated'！）
     * - 深海开阔水域：不可通行（blocked=true）
     */
    getHighwayTerrainCost(wx, wy) {
      if (!this.active) return { blocked: false, cost: 0, elevHint: null };
      const idx = this._toIdx(wx, wy);
      if (idx < 0) return { blocked: false, cost: 0, elevHint: null };
      if (this.mountainMask[idx] === 1) {
        // 越靠近高山脊核心穿山掘进与通风竖井成本越高（4.5 ~ 6.2）
        const depthMul = Math.min(1.4, 0.95 + Math.max(0, this.heightMap[idx] - 0.18) * 1.1);
        return { blocked: false, cost: Number((4.8 * depthMul).toFixed(2)), elevHint: 'tunnel' };
      }
      if (this.waterMask[idx] >= 1) {
        if (this.heightMap[idx] < -0.20) return { blocked: true, cost: 9999, elevHint: null };
        return { blocked: false, cost: 6.5, elevHint: 'elevated' };
      }
      return { blocked: false, cost: 0, elevHint: null };
    }

    sampleBoundaryTensor(wx, wy) {
      if (!this.active) return null;
      const tt = this.sampleTerrainTensor(wx, wy);
      if (!tt) return null;
      return { weight: tt.totalWeight, tx: tt.tx, ty: tt.ty };
    }

    render(renderer) {
      if (!this.active || !this._offCanvas) return;
      const ctx = renderer.ctx;
      const tl = renderer.worldToScreen(-this.halfM - this.originX, -this.halfM - this.originY);
      const br = renderer.worldToScreen(this.halfM - this.originX, this.halfM - this.originY);
      ctx.save();
      ctx.fillStyle = this.archetype === 'inland_hills' ? '#a4d288' : '#70bae8';
      ctx.fillRect(0, 0, renderer.canvas.width, renderer.canvas.height);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this._offCanvas, tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      ctx.restore();
    }
  }

  window.BayTerrainField = BayTerrainField;
})();
