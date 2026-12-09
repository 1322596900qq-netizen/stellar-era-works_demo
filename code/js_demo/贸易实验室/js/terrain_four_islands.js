/**
 * @file js/terrain_four_islands.js
 * @description 10x 大尺度四岛海图（18000 × 18000）。
 * 四岛各自拥有全部 14 种基础资源（无任何资源归零），仅丰度配比不同，形成天然比较优势与贸易需求。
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
  }

  const LAND_BANDS = [
    { h: 0.00, c: [176, 166, 132] },
    { h: 0.05, c: [86, 128, 78]   },
    { h: 0.18, c: [72, 114, 70]   },
    { h: 0.36, c: [92, 118, 74]   },
    { h: 0.55, c: [112, 110, 82]  },
    { h: 0.78, c: [130, 118, 96]  }
  ];
  function sampleLandRGB(h) {
    const step = 0.08;
    const hEff = Math.floor(h / step) * step * 0.65 + h * 0.35;
    for (let i = 0; i < LAND_BANDS.length - 1; i++) {
      if (hEff <= LAND_BANDS[i + 1].h) {
        const t = (hEff - LAND_BANDS[i].h) / (LAND_BANDS[i + 1].h - LAND_BANDS[i].h);
        return lerpRGB(LAND_BANDS[i].c, LAND_BANDS[i + 1].c, t);
      }
    }
    return LAND_BANDS[LAND_BANDS.length - 1].c;
  }

  // 四岛各自拥有全套 14 种基础资源，仅配比丰度不同；同时设定各国差异化初始国库黄金与初始贸易政策倾向
  const ISLAND_SPECS = [
    {
      id: 'A', name: '丰饶农林邦', shortName: '岛A·农林',
      color: '#34d399', cx: 4650, cy: 4650, rx: 3350, ry: 3050, portDir: [1, 1],
      initEra: 1, initGold: 12000, techSpeedMult: 0.75,
      policyProfile: { wheat: 'tariff_low', wood: 'tariff_low', wool: 'tariff_low' },
      resources: {
        wheat: 3.0, wood: 2.8, wool: 2.6, clay: 1.8, stone: 1.4, sand: 1.1,
        coal: 0.7, iron_ore: 0.55, limestone: 1.0, sulfur: 0.5, copper_ore: 0.45,
        crude_oil: 0.4, gold_ore: 0.7, uranium_ore: 0.35
      }
    },
    {
      id: 'B', name: '铁砧重矿盟', shortName: '岛B·重矿',
      color: '#f97316', cx: 13350, cy: 4650, rx: 3350, ry: 3050, portDir: [-1, 1],
      initEra: 2, initGold: 15000, techSpeedMult: 1.05,
      policyProfile: { chip: 'tariff_high', steam_motor: 'tariff_low', steel: 'free' },
      resources: {
        wheat: 0.65, wood: 0.9, wool: 0.55, clay: 1.3, stone: 2.2, sand: 1.2,
        coal: 3.0, iron_ore: 3.0, limestone: 2.5, sulfur: 1.9, copper_ore: 0.85,
        crude_oil: 0.5, gold_ore: 1.0, uranium_ore: 0.75
      }
    },
    {
      id: 'C', name: '瀚海油铜湾', shortName: '岛C·油铜',
      color: '#a78bfa', cx: 4650, cy: 13350, rx: 3350, ry: 3050, portDir: [1, -1],
      initEra: 2, initGold: 15500, techSpeedMult: 1.00,
      policyProfile: { crude_oil: 'tariff_low', copper_ore: 'tariff_low', fuel: 'free' },
      resources: {
        wheat: 0.75, wood: 0.85, wool: 0.65, clay: 0.9, stone: 1.1, sand: 2.3,
        coal: 0.85, iron_ore: 0.65, limestone: 0.9, sulfur: 1.7, copper_ore: 2.8,
        crude_oil: 3.0, gold_ore: 1.2, uranium_ore: 0.95
      }
    },
    {
      id: 'D', name: '星枢高科领', shortName: '岛D·高科',
      color: '#38bdf8', cx: 13350, cy: 13350, rx: 3350, ry: 3050, portDir: [-1, -1],
      initEra: 3, initGold: 24000, techSpeedMult: 1.45,
      policyProfile: { rocket: 'ban_export', airplane: 'tariff_low', chip: 'free' },
      resources: {
        wheat: 0.45, wood: 0.5, wool: 0.45, clay: 0.6, stone: 0.65, sand: 1.4,
        coal: 0.5, iron_ore: 0.45, limestone: 0.5, sulfur: 0.55, copper_ore: 0.55,
        crude_oil: 0.45, gold_ore: 1.6, uranium_ore: 1.2
      }
    }
  ];

  class FourIslandTerrain {
    constructor(seed = 202612) {
      this.worldSize = 18000;
      this.texDim = 640;
      this.gridDim = 256;
      this.seed = seed;
      this.noise = new FastNoise(seed);
      this.heightMap = new Float32Array(this.texDim * this.texDim);
      this.islandIdMap = new Int8Array(this.texDim * this.texDim);
      this.canvas = document.createElement('canvas');
      this.canvas.width = this.texDim;
      this.canvas.height = this.texDim;
      this.generate();
    }

    generate() {
      const dim = this.texDim;
      const ws = this.worldSize;
      const n = this.noise;
      const ctx = this.canvas.getContext('2d');
      const imgData = ctx.createImageData(dim, dim);
      const data = imgData.data;

      for (let py = 0; py < dim; py++) {
        const wy = (py + 0.5) / dim * ws;
        for (let px = 0; px < dim; px++) {
          const wx = (px + 0.5) / dim * ws;
          const idx = py * dim + px;
          let bestH = -1.0, bestIsland = -1;

          for (let i = 0; i < ISLAND_SPECS.length; i++) {
            const sp = ISLAND_SPECS[i];
            const dx = (wx - sp.cx) / sp.rx;
            const dy = (wy - sp.cy) / sp.ry;
            const warpX = n.fbm(wx * 0.00024 + i * 7.1, wy * 0.00024 + 3.2, 3) * 0.30;
            const warpY = n.fbm(wx * 0.00024 + 11.4, wy * 0.00024 + i * 5.3, 3) * 0.30;
            const dist = Math.hypot(dx + warpX, dy + warpY);
            const coastNoise = n.fbm(wx * 0.00072 + i * 13, wy * 0.00072, 3) * 0.15;
            let h = 1.0 - (dist + coastNoise);
            if (h > 0) {
              const hill = Math.max(0, n.fbm(wx * 0.00058 + 20, wy * 0.00058 + i * 9, 4) + 0.15);
              const flatMask = smoothstep(0.52, 0.88, dist);
              h = clamp(h * 0.52 + hill * 0.35 * flatMask, 0.01, 0.92);
            }
            if (h > bestH) { bestH = h; bestIsland = h > 0 ? i : -1; }
          }
          this.heightMap[idx] = bestH;
          this.islandIdMap[idx] = bestIsland;

          let rgb;
          if (bestH <= 0) {
            const depth = clamp(-bestH * 2.2, 0, 1);
            rgb = lerpRGB([24, 68, 102], [10, 24, 48], smoothstep(0.0, 0.75, depth));
            if (bestH > -0.025) rgb = lerpRGB(rgb, [148, 210, 232], 0.45);
          } else {
            rgb = sampleLandRGB(bestH);
            const slope = n.n2(wx * 0.002, wy * 0.002) * 14;
            rgb = [clamp(rgb[0] + slope, 0, 255), clamp(rgb[1] + slope, 0, 255), clamp(rgb[2] + slope, 0, 255)];
          }
          const o = idx * 4;
          data[o] = rgb[0]; data[o + 1] = rgb[1]; data[o + 2] = rgb[2]; data[o + 3] = 255;
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    isLand(wx, wy) {
      const px = clamp(Math.floor(wx / this.worldSize * this.texDim), 0, this.texDim - 1);
      const py = clamp(Math.floor(wy / this.worldSize * this.texDim), 0, this.texDim - 1);
      return this.heightMap[py * this.texDim + px] > 0.01;
    }

    findCoastPoint(cx, cy, dirX, dirY) {
      const len = Math.hypot(dirX, dirY) || 1;
      const ux = dirX / len, uy = dirY / len;
      let lastLand = { x: cx, y: cy };
      for (let d = 500; d < 4800; d += 45) {
        const x = cx + ux * d, y = cy + uy * d;
        if (this.isLand(x, y)) lastLand = { x, y };
        else return { x: lastLand.x + ux * 28, y: lastLand.y + uy * 28, waterX: x + ux * 110, waterY: y + uy * 110 };
      }
      return { x: lastLand.x, y: lastLand.y, waterX: lastLand.x + ux * 120, waterY: lastLand.y + uy * 120 };
    }
  }

  window.FourIslandTerrain = FourIslandTerrain;
  window.ISLAND_SPECS = ISLAND_SPECS;
})();
