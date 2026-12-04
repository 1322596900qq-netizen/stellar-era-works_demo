/**
 * @file world/resource_map.js
 * @description v9.28 地图自然资源分布场（矿产/石油/森林/农业）+ 全地形中世纪/现代资源导向选址 + 农田实验室大尺度纯路网（零建筑、零地块涂色）。
 *
 * 资源分布规律：
 * - ⛏ 矿产 (ore)    : 富集于山脉、丘陵山体及山麓边缘（纯平原为地质矿脉带）
 * - 🛢 石油 (oil)    : 富集于内陆平原沉积油田盆地或近海海底（海洋钻井）
 * - 🌲 森林 (forest) : 富集于缓坡丘陵、谷地与自然林带
 * - 🌾 农业 (agri)   : 富集于地势平整、坡度极缓的肥沃平原
 *
 * 农田纯路网（忠实还原 farmland_expansion_lab_v3.1 大尺度肌理，严格零建筑、零农田色块）：
 * - 覆盖中世纪（城外沃土）与现代（远郊农垦沃土区）；
 * - 5~6 条 1.6~2.2km 弯曲乡镇小路 + 2~3 处沿路小村短交叉路 + 连片覆盖整片沃土区的交错田间机耕小道；
 * - 独立图层渲染，不写入 SpatialGrid / plannedSegments，绝不干扰路网统计与 90 FPS 性能。
 * @version 9.28.0
 */
(function () {
  function mulberry32(a) {
    let s = a >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2D(x, y, seed) {
    let n = Math.imul(Math.floor(x), 374761393) + Math.imul(Math.floor(y), 668265263) + Math.imul(seed | 0, 1442695041);
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  function fbm(x, y, seed, oct = 3) {
    if (window.Noise2D && window.Noise2D.fbm) return window.Noise2D.fbm(x, y, seed, oct);
    let val = 0, amp = 0.5, freq = 1.0, norm = 0;
    for (let o = 0; o < oct; o++) {
      const fx = x * freq, fy = y * freq;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const n00 = hash2D(x0, y0, seed + o * 31);
      const n10 = hash2D(x0 + 1, y0, seed + o * 31);
      const n01 = hash2D(x0, y0 + 1, seed + o * 31);
      const n11 = hash2D(x0 + 1, y0 + 1, seed + o * 31);
      const nx0 = n00 + (n10 - n00) * sx;
      const nx1 = n01 + (n11 - n01) * sx;
      val += (nx0 + (nx1 - nx0) * sy) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return val / (norm || 1);
  }

  class ResourceMapManager {
    constructor(dim = 160, halfSpan = 7000) {
      this.dim = dim;
      this.halfSpan = halfSpan;
      this.ore = new Float32Array(dim * dim);
      this.oil = new Float32Array(dim * dim);
      this.forest = new Float32Array(dim * dim);
      this.agri = new Float32Array(dim * dim);
      this.hotspots = [];
      this.agriTowns = [];
      this.medievalAgriVillages = [];
      this.agriRoads = [];     // [{ kind: 'township'|'hamlet'|'track', era: 'medieval'|'modern', pts: [{x,y}] }]
      this.version = 0;
      this._generated = false;
      this._cacheCanvas = null;
      this._cacheCtx = null;
      this._cacheSig = '';
    }

    clear() {
      this.ore.fill(0);
      this.oil.fill(0);
      this.forest.fill(0);
      this.agri.fill(0);
      this.hotspots = [];
      this.agriTowns = [];
      this.medievalAgriVillages = [];
      this.agriRoads = [];
      this._generated = false;
      this._cacheSig = '';
      if (this._cacheCtx && this._cacheCanvas) {
        this._cacheCtx.clearRect(0, 0, this._cacheCanvas.width, this._cacheCanvas.height);
      }
      this.version++;
    }

    _toIdx(wx, wy) {
      const gx = Math.round(((wx + this.halfSpan) / (this.halfSpan * 2)) * (this.dim - 1));
      const gy = Math.round(((wy + this.halfSpan) / (this.halfSpan * 2)) * (this.dim - 1));
      if (gx < 0 || gx >= this.dim || gy < 0 || gy >= this.dim) return -1;
      return gy * this.dim + gx;
    }

    sampleAt(wx, wy) {
      const idx = this._toIdx(wx, wy);
      if (idx < 0) return { ore: 0, oil: 0, forest: 0, agri: 0 };
      return { ore: this.ore[idx], oil: this.oil[idx], forest: this.forest[idx], agri: this.agri[idx] };
    }

    /** 基于当前真实地形生成 4 类自然资源分布场（先资源场，后选址！） */
    generate(field, mainSpotOverride = null) {
      if (!field) return;
      const seed = (field.seed || 2026) + 928;
      const rng = mulberry32(seed);
      const dim = this.dim;
      const half = this.halfSpan;
      const step = (half * 2) / (dim - 1);
      const tm = field.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;
      const feats = (tm && tm.features) || [];
      const mh = mainSpotOverride || (field.hubs && field.hubs[0]) || { x: 0, y: 0 };

      this.ore.fill(0);
      this.oil.fill(0);
      this.forest.fill(0);
      this.agri.fill(0);
      this.hotspots = [];
      this.agriRoads = [];

      // 1. 石油盆地（海湾地图必含 1 个近海海洋油田 + 2 个内陆油盆；纯平原/内陆地图为 2~3 个远郊内陆油盆）
      const oilCenters = [];
      if (bf && bf.waterMask) {
        const seaCands = [];
        for (let gy = 14; gy < dim - 14; gy += 3) {
          const wy = -half + gy * step;
          for (let gx = 14; gx < dim - 14; gx += 3) {
            const wx = -half + gx * step;
            const bi = bf._toIdx ? bf._toIdx(wx, wy) : -1;
            if (bi < 0 || bf.waterMask[bi] < 1) continue;
            let nearLand = false;
            for (const [ox, oy] of [[360, 0], [-360, 0], [0, 360], [0, -360], [500, 360], [-500, -360]]) {
              const bj = bf._toIdx(wx + ox, wy + oy);
              if (bj >= 0 && bf.waterMask[bj] === 0 && bf.mountainMask[bj] === 0) { nearLand = true; break; }
            }
            const dM = Math.hypot(wx - mh.x, wy - mh.y);
            if (nearLand && dM > 2200 && dM < 5600) {
              seaCands.push({ x: wx, y: wy, score: fbm(wx * 0.00055, wy * 0.00055, seed + 41, 2) });
            }
          }
        }
        seaCands.sort((a, b) => b.score - a.score);
        if (seaCands.length > 0) {
          oilCenters.push({ x: seaCands[0].x, y: seaCands[0].y, r: 1080, isOffshore: true });
        }
      }
      for (let attempt = 0; attempt < 50 && oilCenters.length < 3; attempt++) {
        const ang = rng() * Math.PI * 2;
        const dist = 3300 + rng() * 1900;
        const ox = mh.x + Math.cos(ang) * dist;
        const oy = mh.y + Math.sin(ang) * dist;
        if (Math.abs(ox) > half - 1050 || Math.abs(oy) > half - 1050) continue;
        if (tm && tm.isRoadBlocked && tm.isRoadBlocked(ox, oy, 90)) continue;
        if (oilCenters.some((c) => Math.hypot(c.x - ox, c.y - oy) < 2500)) continue;
        oilCenters.push({ x: ox, y: oy, r: 1020, isOffshore: false });
      }

      // 2. 检测是否有真实山脉；无山纯平原生成远郊矿脉 + 1 处近郊采石丘陵矿脉
      let hasMountains = false;
      if (bf && bf.mountainMask) {
        for (let k = 0; k < bf.mountainMask.length; k += 16) {
          if (bf.mountainMask[k] === 1) { hasMountains = true; break; }
        }
      }
      if (!hasMountains) {
        for (let i = 0; i < feats.length; i++) {
          if (feats[i].type === 'mountain') { hasMountains = true; break; }
        }
      }
      const flatOreCenters = [];
      if (!hasMountains) {
        const baseA = rng() * Math.PI * 2;
        // 1 处近郊矿脉供中世纪采石工坊小村依托
        flatOreCenters.push({ x: mh.x + Math.cos(baseA) * 1280, y: mh.y + Math.sin(baseA) * 1280, r: 620 });
        // 2 处远郊富矿脉供现代矿业小镇依托
        for (let k = 0; k < 2; k++) {
          const ang = baseA + 1.1 + k * 2.4 + (rng() - 0.5) * 0.4;
          const dist = 3500 + rng() * 1600;
          flatOreCenters.push({ x: mh.x + Math.cos(ang) * dist, y: mh.y + Math.sin(ang) * dist, r: 1100 });
        }
      }

      // 3. 逐格烘焙 160×160 四类资源场
      for (let gy = 0; gy < dim; gy++) {
        const wy = -half + gy * step;
        const row = gy * dim;
        for (let gx = 0; gx < dim; gx++) {
          const wx = -half + gx * step;
          const idx = row + gx;

          let isWater = false, isMtn = false, mtnProx = 0, waterProx = 0;
          if (bf && bf._toIdx) {
            const bi = bf._toIdx(wx, wy);
            if (bi >= 0) {
              isWater = bf.waterMask[bi] >= 1;
              isMtn = bf.mountainMask[bi] === 1;
              if (bf.mtnDist) {
                const md = bf.mtnDist[bi];
                if (isMtn) mtnProx = 1.0;
                else if (md < 950) mtnProx = Math.exp(-(md * md) / (480 * 480));
              }
              if (bf.coastDist && !isWater) {
                const cd = bf.coastDist[bi];
                if (cd < 1150) waterProx = Math.exp(-(cd * cd) / (600 * 600));
              }
            }
          }
          for (let fi = 0; fi < feats.length; fi++) {
            const ft = feats[fi];
            const dFt = Math.hypot(wx - ft.cx, wy - ft.cy);
            if (ft.type === 'mountain') {
              if (dFt <= ft.radius) { isMtn = true; mtnProx = 1.0; }
              else if (dFt < ft.radius + 760) mtnProx = Math.max(mtnProx, Math.exp(-Math.pow((dFt - ft.radius) / 400, 2)));
            } else if (ft.type === 'lake') {
              if (dFt <= ft.radius) isWater = true;
              else if (dFt < ft.radius + 950) waterProx = Math.max(waterProx, Math.exp(-Math.pow((dFt - ft.radius) / 500, 2)));
            }
          }

          // A. ⛏ 矿产：山体 + 山麓矿脉（无山纯平原则按矿脉点）
          let vOre = 0;
          if (!isWater) {
            const nOre = fbm(wx * 0.00052 + 3.1, wy * 0.00052 - 1.7, seed + 11, 3);
            if (hasMountains) {
              vOre = mtnProx * (0.60 + 0.45 * nOre);
              if (isMtn) vOre = Math.max(vOre, 0.74 + 0.26 * nOre);
            } else {
              for (const oc of flatOreCenters) {
                const d2 = Math.hypot(wx - oc.x, wy - oc.y) / oc.r;
                vOre = Math.max(vOre, Math.exp(-1.55 * d2 * d2) * (0.72 + 0.30 * nOre));
              }
            }
          }
          this.ore[idx] = Math.max(0, Math.min(1, vOre));

          // B. 🛢 石油：内陆盆地 + 近海海洋钻井油田
          let vOil = 0;
          if (!isMtn) {
            const nOil = fbm(wx * 0.00058 - 2.3, wy * 0.00058 + 4.4, seed + 23, 3);
            for (const oc of oilCenters) {
              const d2 = Math.hypot(wx - oc.x, wy - oc.y) / oc.r;
              const raw = Math.exp(-1.60 * d2 * d2) * (0.72 + 0.32 * nOil);
              if (raw > vOil) vOil = raw;
            }
          }
          this.oil[idx] = Math.max(0, Math.min(1, vOil));

          // C. 🌲 森林：非水非陡峰的自然成片林带
          let vForest = 0;
          if (!isWater && !isMtn) {
            const nFor = fbm(wx * 0.00036 + 7.2, wy * 0.00036 + 2.9, seed + 37, 3);
            const rawF = Math.max(0, (nFor - 0.40) / 0.60);
            const hillBonus = mtnProx > 0.12 && mtnProx < 0.85 ? 0.24 : 0;
            vForest = Math.pow(rawF, 1.08) * 0.96 + hillBonus;
            const dMain = Math.hypot(wx - mh.x, wy - mh.y);
            if (dMain < 850) vForest *= (dMain / 850) * 0.35;
          }
          this.forest[idx] = Math.max(0, Math.min(1, vForest));

          // D. 🌾 农业：地势平整、坡度极缓的肥沃大平原（中世纪近郊与现代远郊均有大片沃土）
          let vAgri = 0;
          if (!isWater && !isMtn && mtnProx < 0.42) {
            const nAgri = fbm(wx * 0.00030 - 5.1, wy * 0.00030 + 6.8, seed + 53, 3);
            const flatFactor = 1.0 - mtnProx * 1.25;
            const rawA = Math.max(0, (nAgri - 0.30) / 0.70);
            vAgri = (Math.pow(rawA, 0.98) * 0.90 + waterProx * 0.20) * flatFactor;
            vAgri *= (1.0 - vForest * 0.42) * (1.0 - vOre * 0.35);
          }
          this.agri[idx] = Math.max(0, Math.min(1, vAgri));
        }
      }

      // 4. 提取资源热点标签
      const pickPeak = (arr, label, type, allowWater) => {
        let best = null;
        for (let gy = 10; gy < dim - 10; gy += 4) {
          const wy = -half + gy * step;
          for (let gx = 10; gx < dim - 10; gx += 4) {
            const wx = -half + gx * step;
            const v = arr[gy * dim + gx];
            if (v < 0.50) continue;
            if (!allowWater && bf && bf._toIdx) {
              const bi = bf._toIdx(wx, wy);
              if (bi >= 0 && bf.waterMask[bi] >= 1) continue;
            }
            if (!best || v > best.v) best = { type, x: Math.round(wx), y: Math.round(wy), v, label };
          }
        }
        if (best) this.hotspots.push(best);
      };
      pickPeak(this.ore, '⛏ 富矿脉带', 'ore', false);
      for (const oc of oilCenters) {
        this.hotspots.push({
          type: 'oil', x: Math.round(oc.x), y: Math.round(oc.y), v: 0.92,
          label: oc.isOffshore ? '🛢 近海油田(海洋钻井)' : '🛢 内陆油田盆地',
          isOffshore: Boolean(oc.isOffshore),
        });
      }
      pickPeak(this.forest, '🌲 原始森林区', 'forest', false);
      pickPeak(this.agri, '🌾 沃土农田区', 'agri', false);

      this._generated = true;
      this._cacheSig = '';
      this.version++;
    }

    /**
     * v9.28 中世纪近郊 4 村按真实资源点选址（920m~1,720m，彻底告别圆周写死！）：
     * - ⛏ 采石工坊小村 → 近郊矿产/丘陵最高点
     * - 🌲 伐木林村     → 近郊森林最高点
     * - 🌾 农贸集市小村 → 近郊沃土农业最高点
     * - 🌾 河谷磨坊村   → 次优近郊沃土农业点（驱动中世纪大尺度农田路网）
     */
    pickMedievalVillageSpots(field, mainSpot) {
      if (!this._generated) this.generate(field, mainSpot);
      const mh = mainSpot || (field.hubs && field.hubs[0]) || { x: 0, y: 0 };
      const tm = field.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;
      const dim = this.dim, half = this.halfSpan, step = (half * 2) / (dim - 1);
      const chosen = [];
      this.medievalAgriVillages = [];

      const isNearBuildable = (wx, wy) => {
        const dMain = Math.hypot(wx - mh.x, wy - mh.y);
        if (dMain < 880 || dMain > 1750) return false;
        if (tm && tm.isRoadBlocked && tm.isRoadBlocked(wx, wy, 75)) return false;
        if (bf && bf.isRoadBlocked && bf.isRoadBlocked(wx, wy, 75)) return false;
        for (const ch of chosen) {
          if (Math.hypot(wx - ch.x, wy - ch.y) < 760) return false;
        }
        return true;
      };

      const specs = [
        { role: 'quarry', label: '⛏ 采石工坊小村', scoreFn: (wx, wy, idx) => this.ore[idx] * 1.5 + 0.1 },
        { role: 'lumber', label: '🌲 伐木林村',     scoreFn: (wx, wy, idx) => this.forest[idx] * 1.5 + 0.1 },
        { role: 'market', label: '🌾 农贸集市小村', scoreFn: (wx, wy, idx) => this.agri[idx] * 1.5 + 0.1, isAgri: true },
        { role: 'mill',   label: '🌾 河谷磨坊村',   scoreFn: (wx, wy, idx) => this.agri[idx] * 1.45 + 0.1, isAgri: true },
      ];

      for (const sp of specs) {
        let best = null;
        for (let gy = 8; gy < dim - 8; gy += 2) {
          const wy = -half + gy * step;
          if (Math.abs(wy - mh.y) > 1800) continue;
          for (let gx = 8; gx < dim - 8; gx += 2) {
            const wx = -half + gx * step;
            if (Math.abs(wx - mh.x) > 1800) continue;
            if (!isNearBuildable(wx, wy)) continue;
            const sc = sp.scoreFn(wx, wy, gy * dim + gx);
            if (!best || sc > best.score) {
              best = { x: Math.round(wx), y: Math.round(wy), role: sp.role, label: sp.label, score: sc, isAgri: Boolean(sp.isAgri) };
            }
          }
        }
        if (best) {
          chosen.push(best);
          if (best.isAgri) this.medievalAgriVillages.push({ x: best.x, y: best.y, label: best.label });
        }
      }
      return chosen;
    }

    /**
     * v9.28 现代远郊 4 座工业/资源小镇 100% 按真实资源点硬约束选址（彻底废除圆周写死！）：
     * - ⛏ 矿业小镇 → 紧贴富矿脉/山边可建平地
     * - 🛢 石油小镇 → 紧贴近海海洋油田岸边（钻井）或内陆油田盆地核心
     * - 🌲 林业小镇 → 紧贴原始森林最富集区
     * - 🌾 农垦小镇 → 落在肥沃平整农业资源核心区
     */
    pickResourceTownSpots(field, mainSpot) {
      if (!this._generated) this.generate(field, mainSpot);
      const mh = mainSpot || (field.hubs && field.hubs[0]) || { x: 0, y: 0 };
      const tm = field.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;
      const dim = this.dim, half = this.halfSpan, step = (half * 2) / (dim - 1);
      const chosen = [];
      this.agriTowns = [];

      const isFarBuildable = (wx, wy) => {
        if (Math.abs(wx) > half - 1000 || Math.abs(wy) > half - 1000) return false;
        const dMain = Math.hypot(wx - mh.x, wy - mh.y);
        if (dMain < 2800 || dMain > 5800) return false;
        if (tm && tm.isRoadBlocked && tm.isRoadBlocked(wx, wy, 125)) return false;
        if (bf && bf.isRoadBlocked && bf.isRoadBlocked(wx, wy, 125)) return false;
        for (const ch of chosen) {
          if (Math.hypot(wx - ch.x, wy - ch.y) < 1850) return false;
        }
        return true;
      };

      const offshoreOil = this.hotspots.find((h) => h.type === 'oil' && h.isOffshore);
      const specs = [
        {
          role: 'mining', label: '⛏ 矿业小镇', resType: 'ore',
          scoreFn: (wx, wy, idx) => {
            let s = this.ore[idx] * 1.5;
            for (const [ox, oy] of [[360, 0], [-360, 0], [0, 360], [0, -360]]) {
              const j = this._toIdx(wx + ox, wy + oy);
              if (j >= 0) s = Math.max(s, this.ore[j] * 1.25);
            }
            return s;
          },
        },
        {
          role: 'oil', label: offshoreOil ? '🛢 滨海石油镇(钻井)' : '🛢 石油开采镇', resType: 'oil',
          scoreFn: (wx, wy, idx) => {
            let s = this.oil[idx] * 1.5;
            if (offshoreOil) {
              const dOff = Math.hypot(wx - offshoreOil.x, wy - offshoreOil.y);
              if (dOff < 1500) s += 1.35 * Math.exp(-(dOff * dOff) / (820 * 820));
            }
            return s;
          },
        },
        {
          role: 'forestry', label: '🌲 林业小镇', resType: 'forest',
          scoreFn: (wx, wy, idx) => this.forest[idx] * 1.5,
        },
        {
          role: 'agri', label: '🌾 农垦小镇', resType: 'agri',
          scoreFn: (wx, wy, idx) => this.agri[idx] * 1.5,
        },
      ];

      for (const sp of specs) {
        let best = null;
        for (let gy = 10; gy < dim - 10; gy += 3) {
          const wy = -half + gy * step;
          for (let gx = 10; gx < dim - 10; gx += 3) {
            const wx = -half + gx * step;
            if (!isFarBuildable(wx, wy)) continue;
            const sc = sp.scoreFn(wx, wy, gy * dim + gx);
            if (!best || sc > best.score) {
              best = { x: Math.round(wx), y: Math.round(wy), role: sp.role, label: sp.label, resType: sp.resType, score: sc };
            }
          }
        }
        if (best) {
          chosen.push(best);
          if (sp.role === 'agri') this.agriTowns.push({ x: best.x, y: best.y, label: best.label });
        }
      }
      return chosen;
    }

    /**
     * v9.28 忠实还原 farmland_expansion_lab_v3.1 大尺度「纯农田路网」（零建筑、零农田色块！）：
     * - 中世纪：围绕城外近郊农业村（农贸/磨坊）展开 1.2~1.6km 弯曲乡道 + 交错田间小道；
     * - 现代  ：围绕远郊 🌾 农垦小镇展开 1.6~2.2km 大尺度弯曲乡镇小路 + 2 处迷你小村交叉路 + 覆盖整片沃土平原的连片田间机耕小道！
     */
    buildAgriRoadNetwork(field, isMedieval = false) {
      if (!field) return;
      this.agriRoads = [];
      const seed = (field.seed || 2026) + (isMedieval ? 311 : 441);
      const rng = mulberry32(seed);
      const tm = field.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;
      const mh = (field.hubs && field.hubs[0]) || { x: 0, y: 0 };

      const centers = isMedieval
        ? (this.medievalAgriVillages.length ? this.medievalAgriVillages.slice() : [{ x: mh.x + 1050, y: mh.y + 420 }])
        : (this.agriTowns.length ? this.agriTowns.slice() : (this.hotspots.filter((h) => h.type === 'agri').slice(0, 1)));
      if (!centers.length) return;

      const coreExcludeR = isMedieval ? 560 : 1550;
      const maxTownshipDist = isMedieval ? 1480 : 2150;

      const isDryFlat = (x, y) => {
        if (Math.abs(x) > this.halfSpan - 320 || Math.abs(y) > this.halfSpan - 320) return false;
        if (tm && tm.isRoadBlocked && tm.isRoadBlocked(x, y, 22)) return false;
        if (bf && bf.isRoadBlocked && bf.isRoadBlocked(x, y, 22)) return false;
        if (field.playerPlan && field.playerPlan.inPlayerZone && field.playerPlan.inPlayerZone(x, y, 16)) return false;
        if (Math.hypot(x - mh.x, y - mh.y) < coreExcludeR) return false;
        return true;
      };

      const traceCountryRoad = (sx, sy, initAng, maxDist, stepLen, isMinor, minAgriStop = 0.14) => {
        const pts = [{ x: sx, y: sy }];
        let x = sx, y = sy;
        let dir = { x: Math.cos(initAng), y: Math.sin(initAng) };
        let traveled = 0;
        const getVec = (px, py, ref) => {
          const t = field.sample(px, py);
          let v = isMinor ? t.getMinor() : t.getMajor();
          if (v.x * ref.x + v.y * ref.y < 0) v = { x: -v.x, y: -v.y };
          const bx = v.x * 0.72 + ref.x * 0.28;
          const by = v.y * 0.72 + ref.y * 0.28;
          const l = Math.hypot(bx, by) || 1;
          return { x: bx / l, y: by / l };
        };
        while (traveled < maxDist) {
          const k1 = getVec(x, y, dir);
          const k2 = getVec(x + k1.x * stepLen * 0.5, y + k1.y * stepLen * 0.5, k1);
          const k3 = getVec(x + k2.x * stepLen * 0.5, y + k2.y * stepLen * 0.5, k2);
          const k4 = getVec(x + k3.x * stepLen, y + k3.y * stepLen, k3);
          const dx = (k1.x + 2 * k2.x + 2 * k3.x + k4.x) / 6;
          const dy = (k1.y + 2 * k2.y + 2 * k3.y + k4.y) / 6;
          const l = Math.hypot(dx, dy) || 1;
          dir = { x: dx / l, y: dy / l };
          const nx = x + dir.x * stepLen;
          const ny = y + dir.y * stepLen;
          if (!isDryFlat(nx, ny)) break;
          const s = this.sampleAt(nx, ny);
          if (traveled > 480 && s.agri < minAgriStop) break;
          x = nx; y = ny;
          traveled += stepLen;
          pts.push({ x, y });
        }
        return pts;
      };

      for (const c of centers) {
        const t0 = field.sample(c.x, c.y);
        const maj0 = t0.getMajor();
        const baseAng = Math.atan2(maj0.y, maj0.x);
        // 1. 5~6 条大尺度弯曲乡镇小路（1.5~2.2km，贯穿整片肥沃平原！）
        const specs = [
          { ang: baseAng, minor: false },
          { ang: baseAng + Math.PI, minor: false },
          { ang: baseAng + Math.PI * 0.5, minor: true },
          { ang: baseAng - Math.PI * 0.5, minor: true },
          { ang: baseAng + 0.72, minor: false },
          { ang: baseAng - 2.38, minor: true },
        ];
        const townRoads = [];
        for (const sp of specs) {
          const pts = traceCountryRoad(c.x, c.y, sp.ang, maxTownshipDist, 52, sp.minor, 0.12);
          if (pts.length >= 4) {
            townRoads.push(pts);
            this.agriRoads.push({ kind: 'township', era: isMedieval ? 'medieval' : 'modern', pts });
          }
        }

        // 2. 沿主乡道 30%~55% 处衍生 2 处迷你村镇短交叉小路骨架（纯道路，零建筑！）
        for (let vi = 0; vi < Math.min(2, townRoads.length); vi++) {
          const pts = townRoads[vi];
          const midIdx = Math.min(pts.length - 2, Math.max(3, Math.floor(pts.length * (0.32 + vi * 0.18))));
          const vp = pts[midIdx], vn = pts[midIdx + 1];
          const vang = Math.atan2(vn.y - vp.y, vn.x - vp.x);
          for (const off of [-90, 0, 90]) {
            const ox = vp.x + Math.cos(vang) * off, oy = vp.y + Math.sin(vang) * off;
            for (const side of [-1, 1]) {
              const hPts = traceCountryRoad(ox, oy, vang + side * Math.PI * 0.5, 160 + rng() * 90, 32, true, 0.05);
              if (hPts.length >= 3) this.agriRoads.push({ kind: 'hamlet', era: isMedieval ? 'medieval' : 'modern', pts: hPts });
            }
          }
        }

        // 3. 连片大尺度田间机耕小道网（180~240m 间距向两侧延伸 320~560m，并在田埂处拐出正交连通路！）
        for (let ri = 0; ri < townRoads.length; ri++) {
          const pts = townRoads[ri];
          for (let k = 2; k < pts.length - 1; k += 3) {
            const p = pts[k], pNext = pts[k + 1];
            const ang = Math.atan2(pNext.y - p.y, pNext.x - p.x);
            for (const side of [-1, 1]) {
              if (rng() < 0.18) continue;
              const branchAng = ang + side * Math.PI * 0.5;
              const len = 300 + rng() * 280;
              const tPts = traceCountryRoad(p.x, p.y, branchAng, len, 40, ri % 2 === 0, 0.14);
              if (tPts.length >= 3) {
                this.agriRoads.push({ kind: 'track', era: isMedieval ? 'medieval' : 'modern', pts: tPts });
                // 沿长田间道中段与末端再派生平行/正交田埂连通路，构成大尺度农田路网格局
                if (tPts.length >= 5) {
                  const midP = tPts[Math.floor(tPts.length * 0.55)];
                  const endP = tPts[tPts.length - 1];
                  const par1 = traceCountryRoad(midP.x, midP.y, ang, 180 + rng() * 160, 40, ri % 2 !== 0, 0.14);
                  if (par1.length >= 3) this.agriRoads.push({ kind: 'track', era: isMedieval ? 'medieval' : 'modern', pts: par1 });
                  if (rng() < 0.65) {
                    const par2 = traceCountryRoad(endP.x, endP.y, ang + (rng() < 0.5 ? 0 : Math.PI), 160 + rng() * 180, 40, ri % 2 !== 0, 0.14);
                    if (par2.length >= 3) this.agriRoads.push({ kind: 'track', era: isMedieval ? 'medieval' : 'modern', pts: par2 });
                  }
                }
              }
            }
          }
        }
      }
    }

    /** 渲染「大尺度农田纯路网」（中世纪 + 现代全覆盖，零建筑、零农田色块；城市高密区自动退让！） */
    renderAgriRoads(renderer) {
      if (!this.agriRoads || !this.agriRoads.length) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;
      if (z < 0.035) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // 1. 田间机耕小道（细窄土路感）
      ctx.strokeStyle = 'rgba(154, 120, 74, 0.72)';
      ctx.lineWidth = Math.max(0.85, 2.2 * z);
      ctx.beginPath();
      for (let i = 0; i < this.agriRoads.length; i++) {
        const r = this.agriRoads[i];
        if (r.kind !== 'track' || r.pts.length < 2) continue;
        const p0 = renderer.worldToScreen(r.pts[0].x, r.pts[0].y);
        ctx.moveTo(p0.x, p0.y);
        for (let k = 1; k < r.pts.length; k++) {
          const pk = renderer.worldToScreen(r.pts[k].x, r.pts[k].y);
          ctx.lineTo(pk.x, pk.y);
        }
      }
      ctx.stroke();

      // 2. 沿路迷你小村短交叉路 + 乡镇小路（略粗的乡间砂石/柏油道）
      ctx.strokeStyle = 'rgba(112, 95, 72, 0.90)';
      ctx.lineWidth = Math.max(1.35, 4.4 * z);
      ctx.beginPath();
      for (let i = 0; i < this.agriRoads.length; i++) {
        const r = this.agriRoads[i];
        if ((r.kind !== 'township' && r.kind !== 'hamlet') || r.pts.length < 2) continue;
        const p0 = renderer.worldToScreen(r.pts[0].x, r.pts[0].y);
        ctx.moveTo(p0.x, p0.y);
        for (let k = 1; k < r.pts.length; k++) {
          const pk = renderer.worldToScreen(r.pts[k].x, r.pts[k].y);
          ctx.lineTo(pk.x, pk.y);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    /** 渲染「💎 资源视图」连续热力覆盖层（矿产紫 / 石油深琥珀 / 森林深绿 / 农业暖金） */
    renderResourceOverlay(renderer, layers) {
      if (!this._generated || typeof document === 'undefined') return;
      const cfg = layers || { ore: true, oil: true, forest: true, agri: true };
      const mask = (cfg.ore ? 1 : 0) | (cfg.oil ? 2 : 0) | (cfg.forest ? 4 : 0) | (cfg.agri ? 8 : 0);
      if (mask === 0) return;

      const dim = this.dim, half = this.halfSpan;
      const sig = `${this.version}|${mask}`;
      if (!this._cacheCanvas) {
        this._cacheCanvas = document.createElement('canvas');
        this._cacheCanvas.width = dim;
        this._cacheCanvas.height = dim;
        this._cacheCtx = this._cacheCanvas.getContext('2d');
      }
      if (this._cacheSig !== sig) {
        const hctx = this._cacheCtx;
        const img = hctx.createImageData(dim, dim);
        const data = img.data;
        const ramp = (v, rL, gL, bL, rD, gD, bD) => [rL + (rD - rL) * v, gL + (gD - gL) * v, bL + (bD - bL) * v];

        for (let i = 0; i < dim * dim; i++) {
          const p4 = i * 4;
          let rSum = 0, gSum = 0, bSum = 0, wSum = 0, invA = 1;
          const add = (v, th, rL, gL, bL, rD, gD, bD) => {
            const n = (v - th) / (1 - th);
            if (n <= 0) return;
            const nv = n > 1 ? 1 : n;
            const a = Math.pow(nv, 0.85) * 0.72;
            const rgb = ramp(nv, rL, gL, bL, rD, gD, bD);
            const w = a * (0.5 + 0.5 * nv);
            rSum += rgb[0] * w; gSum += rgb[1] * w; bSum += rgb[2] * w;
            wSum += w; invA *= (1 - a);
          };
          if (cfg.ore)    add(this.ore[i],    0.26, 216, 180, 254,  107, 33, 168);
          if (cfg.oil)    add(this.oil[i],    0.26, 253, 230, 138,  120, 53, 15);
          if (cfg.forest) add(this.forest[i], 0.28, 134, 239, 172,  20, 83, 45);
          if (cfg.agri)   add(this.agri[i],   0.30, 254, 240, 138,  202, 138, 4);

          if (wSum <= 0.001) {
            data[p4 + 3] = 0;
          } else {
            data[p4]     = Math.round(rSum / wSum);
            data[p4 + 1] = Math.round(gSum / wSum);
            data[p4 + 2] = Math.round(bSum / wSum);
            data[p4 + 3] = Math.round(Math.min(0.82, 1 - invA) * 255);
          }
        }
        hctx.putImageData(img, 0, 0);
        this._cacheSig = sig;
      }

      const ctx = renderer.ctx;
      const tl = renderer.worldToScreen(-half, -half);
      const br = renderer.worldToScreen(half, half);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this._cacheCanvas, tl.x, tl.y, br.x - tl.x, br.y - tl.y);

      ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const hs of this.hotspots) {
        if (!cfg[hs.type]) continue;
        const p = renderer.worldToScreen(hs.x, hs.y);
        if (p.x < -80 || p.x > renderer.canvas.width + 80 || p.y < -40 || p.y > renderer.canvas.height + 40) continue;
        const tw = ctx.measureText(hs.label).width + 14;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
        ctx.beginPath();
        ctx.roundRect(p.x - tw * 0.5, p.y - 11, tw, 22, 6);
        ctx.fill();
        ctx.strokeStyle = hs.type === 'ore' ? '#c084fc' : (hs.type === 'oil' ? '#f59e0b' : (hs.type === 'forest' ? '#4ade80' : '#facc15'));
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(hs.label, p.x, p.y);
      }
      ctx.restore();
    }
  }

  window.ResourceMapManager = ResourceMapManager;
})();
