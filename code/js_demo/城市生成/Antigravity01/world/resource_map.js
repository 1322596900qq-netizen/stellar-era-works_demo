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
      this.agriRoads = [];     // Alias to farmlandNet.segments for inspector compatibility
      this.farmlandNet = (typeof window !== 'undefined' && window.FarmlandPolygonRoadNetwork)
        ? new window.FarmlandPolygonRoadNetwork() : null;
      this._agriProgress = 0.04;
      this._urbanOccGrid = new Set();
      this._urbanOccBuiltLen = -1;
      this.version = 0;
      this._generated = false;
      this._cacheCanvas = null;
      this._cacheCtx = null;
      this._cacheSig = '';
      // v9.30 星球生态配置：地球默认 agriFactor=1.0（平原广布农田）；未来荒漠/外星可设为 0.0 归零
      this.planetProfile = { name: 'earth', agriFactor: 1.0 };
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
      if (this.farmlandNet) this.farmlandNet.clear();
      this._agriProgress = 0.04;
      this._urbanOccGrid.clear();
      this._urbanOccBuiltLen = -1;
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

      // 1. 石油盆地：仅当水域连通地图外缘（真实大海湾/海港）时才生成近海海洋油田；
      //    内陆山水图的封闭湖泊严禁误判为海洋钻井，只生成陆地油田盆地！
      const oilCenters = [];
      let hasTrueOcean = false;
      if (bf && bf.waterMask && bf.dim) {
        const bdim = bf.dim;
        let edgeWater = 0;
        for (let k = 0; k < bdim; k += 2) {
          if (bf.waterMask[k] >= 1) edgeWater++;
          if (bf.waterMask[(bdim - 1) * bdim + k] >= 1) edgeWater++;
          if (bf.waterMask[k * bdim] >= 1) edgeWater++;
          if (bf.waterMask[k * bdim + (bdim - 1)] >= 1) edgeWater++;
        }
        hasTrueOcean = edgeWater >= 12;
      }
      if (hasTrueOcean && bf && bf.waterMask) {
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

          // D. 🌾 农业（v9.30 地球生态）：只要不在水里也不在陡山上，整个地球平原几乎处处是广阔农田资源，
          //    水源（湖泊/河流/岸线）附近冲积带更加肥沃发达；同时保留 planetProfile.agriFactor 供外星设为 0！
          let vAgri = 0;
          const agriFactor = this.planetProfile ? this.planetProfile.agriFactor : 1.0;
          if (agriFactor > 0.001 && !isWater && !isMtn) {
            const nAgri = fbm(wx * 0.00028 - 5.1, wy * 0.00028 + 6.8, seed + 53, 3);
            const flatFactor = Math.max(0.22, 1.0 - mtnProx * 0.65);
            const basePlain = 0.56 + 0.24 * nAgri;
            const waterBonus = waterProx * 0.34;
            vAgri = (basePlain + waterBonus) * flatFactor;
            if (vForest > 0.58) vAgri *= (1.0 - (vForest - 0.58) * 0.45);
            vAgri *= agriFactor;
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
      const inlandOils = this.hotspots.filter((h) => h.type === 'oil' && !h.isOffshore);

      // Helper: check if (wx, wy) is buildable flat land right beside a rich-ore mountain (not inside mountain!)
      const nearRichOreScore = (wx, wy, idx) => {
        let maxAdjOre = 0;
        let touchesMtn = false;
        for (const [ox, oy] of [[180, 0], [-180, 0], [0, 180], [0, -180], [280, 200], [-280, 200], [280, -200], [-280, -200], [340, 0], [-340, 0], [0, 340], [0, -340]]) {
          const j = this._toIdx(wx + ox, wy + oy);
          if (j >= 0 && this.ore[j] > maxAdjOre) maxAdjOre = this.ore[j];
          if (bf && bf._toIdx) {
            const bj = bf._toIdx(wx + ox, wy + oy);
            if (bj >= 0 && bf.mountainMask[bj] === 1) touchesMtn = true;
          }
        }
        // Must sit on buildable flat ground right next to high-grade ore (>= 0.65)
        return this.ore[idx] * 1.15 + maxAdjOre * 1.65 + (touchesMtn ? 0.55 : 0);
      };

      const specs = [
        {
          role: 'mining', label: '⛏ 矿业小镇', resType: 'ore',
          // 强约束：矿业小镇必须紧贴富矿山脚可建平地（局部矿产 >= 0.38 或 340m 内紧贴 >= 0.68 富矿带）
          hardCheck: (wx, wy, idx) => {
            if (this.ore[idx] >= 0.55) return true;
            for (const [ox, oy] of [[200, 0], [-200, 0], [0, 200], [0, -200], [320, 0], [-320, 0], [0, 320], [0, -320]]) {
              const j = this._toIdx(wx + ox, wy + oy);
              if (j >= 0 && this.ore[j] >= 0.68) return true;
            }
            return false;
          },
          scoreFn: (wx, wy, idx) => nearRichOreScore(wx, wy, idx),
        },
        {
          role: 'oil', label: offshoreOil ? '🛢 滨海石油镇(钻井)' : '🛢 石油开采镇', resType: 'oil',
          // 强约束：内陆油田必须直接踩在油田盆地核心（oil >= 0.60）；真海湾近海油田必须紧贴油田岸边（<= 1100m）
          hardCheck: (wx, wy, idx) => {
            if (offshoreOil) {
              return Math.hypot(wx - offshoreOil.x, wy - offshoreOil.y) <= 1150 || this.oil[idx] >= 0.60;
            }
            return this.oil[idx] >= 0.60;
          },
          scoreFn: (wx, wy, idx) => {
            let s = this.oil[idx] * 2.2;
            if (offshoreOil) {
              const dOff = Math.hypot(wx - offshoreOil.x, wy - offshoreOil.y);
              if (dOff < 1300) s += 1.6 * Math.exp(-(dOff * dOff) / (680 * 680));
            } else if (inlandOils.length) {
              let bestD = 1e9;
              for (const io of inlandOils) {
                const d = Math.hypot(wx - io.x, wy - io.y);
                if (d < bestD) bestD = d;
              }
              s += 1.2 * Math.exp(-(bestD * bestD) / (450 * 450));
            }
            return s;
          },
        },
        {
          role: 'forestry', label: '🌲 林业小镇', resType: 'forest',
          hardCheck: (wx, wy, idx) => this.forest[idx] >= 0.45,
          scoreFn: (wx, wy, idx) => this.forest[idx] * 1.8,
        },
        {
          role: 'agri', label: '🌾 农垦小镇', resType: 'agri',
          hardCheck: (wx, wy, idx) => this.agri[idx] >= 0.45,
          scoreFn: (wx, wy, idx) => this.agri[idx] * 1.8,
        },
      ];

      for (const sp of specs) {
        let best = null;
        // Pass 1: strict hardCheck (guarantees Oil Town ON oil, Mining Town BESIDE rich ore)
        for (let pass = 0; pass < 2 && !best; pass++) {
          for (let gy = 10; gy < dim - 10; gy += 2) {
            const wy = -half + gy * step;
            for (let gx = 10; gx < dim - 10; gx += 2) {
              const wx = -half + gx * step;
              if (!isFarBuildable(wx, wy)) continue;
              const idx = gy * dim + gx;
              if (pass === 0 && sp.hardCheck && !sp.hardCheck(wx, wy, idx)) continue;
              const sc = sp.scoreFn(wx, wy, idx);
              if (!best || sc > best.score) {
                best = { x: Math.round(wx), y: Math.round(wy), role: sp.role, label: sp.label, resType: sp.resType, score: sc };
              }
            }
          }
        }
        if (best) {
          chosen.push(best);
          if (sp.role === 'agri') this.agriTowns.push({ x: best.x, y: best.y, label: best.label });
          // 将 ⛏ 富矿脉带 主标签同步到矿业小镇紧邻的矿脉高峰，避免标签与小镇各在一边
          if (sp.role === 'mining') {
            const oreHs = this.hotspots.find((h) => h.type === 'ore');
            if (oreHs) {
              let pkX = best.x, pkY = best.y, pkV = this.sampleAt(best.x, best.y).ore;
              for (let ox = -360; ox <= 360; ox += 90) {
                for (let oy = -360; oy <= 360; oy += 90) {
                  const ov = this.sampleAt(best.x + ox, best.y + oy).ore;
                  if (ov > pkV) { pkV = ov; pkX = best.x + ox; pkY = best.y + oy; }
                }
              }
              oreHs.x = Math.round(pkX);
              oreHs.y = Math.round(pkY);
            }
          }
        }
      }
      return chosen;
    }

    /**
     * v9.29 接入解耦类 FarmlandPolygonRoadNetwork (extends BaseRoadNetwork)：
     * - 彻底摒弃旧版静态树枝与多边形内部平行线；
     * - 采用「三级乡村集散道路（R_service 负荷约束 + 横向联络桥接填满凸域）+ Voronoi/OBB 多边形共享边」纯路网；
     * - 全层级农田道路支持「蓝图虚线 → 逐段施工 → 正式建成」渐进演进，并在城市街道扩张时实时退耕清除（零重叠）！
     */
    /** 严格干地平地校验（RL28 零入水红线）：显式检查 bf.waterMask 五点采样 + 湖河 + 坡度 + 玩家工业区 */
    _makeStrictIsDryFlat(field) {
      const tm = field && field.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;
      const halfSpan = this.halfSpan;
      const waterMaskAt = (wx, wy) => {
        if (!bf || !bf.waterMask) return 0;
        const idx = typeof bf._toIdx === 'function' ? bf._toIdx(wx, wy) : -1;
        if (idx < 0) return 1;
        return bf.waterMask[idx] || 0;
      };
      const features = (tm && tm.features) || [];
      return (x, y) => {
        if (Math.abs(x) > halfSpan - 320 || Math.abs(y) > halfSpan - 320) return false;
        if (bf && bf.waterMask) {
          if (waterMaskAt(x, y) >= 1) return false;
          if (waterMaskAt(x + 24, y) >= 1 || waterMaskAt(x - 24, y) >= 1 ||
              waterMaskAt(x, y + 24) >= 1 || waterMaskAt(x, y - 24) >= 1) return false;
        }
        for (let fi = 0; fi < features.length; fi++) {
          const ft = features[fi];
          if (!ft || (ft.type !== 'lake' && ft.type !== 'river' && ft.type !== 'water')) continue;
          if (Math.hypot(x - ft.x, y - ft.y) <= (ft.radius || 0) + 26) return false;
        }
        if (tm && tm.isRoadBlocked && tm.isRoadBlocked(x, y, 24)) return false;
        if (bf && bf.isRoadBlocked && bf.isRoadBlocked(x, y, 24)) return false;
        if (field.playerPlan && field.playerPlan.inPlayerZone && field.playerPlan.inPlayerZone(x, y, 22)) return false;
        return true;
      };
    }

    buildAgriRoadNetwork(field, isMedieval = false) {
      if (!field) return;
      if (!this.farmlandNet && typeof window !== 'undefined' && window.FarmlandPolygonRoadNetwork) {
        this.farmlandNet = new window.FarmlandPolygonRoadNetwork();
      }
      if (!this.farmlandNet) return;

      this.farmlandNet.clear();
      this.farmlandNet._zoneCount = 0;
      this._urbanOccGrid.clear();
      this._urbanOccBuiltLen = -1;
      this._agriProgress = 0.04;
      this._lastAgriExpandMonth = -999;
      this._lastUrbanAreaKm2 = 0.8;
      this._lastTargetFarmKm2 = isMedieval ? 2.0 : 4.5;

      const seed = (field.seed || 2026) + (isMedieval ? 311 : 441);
      const rng = mulberry32(seed);
      const mh = (field.hubs && field.hubs[0]) || { x: 0, y: 0 };

      const coreExcludeR = isMedieval ? 580 : 1450;
      const serviceRadius = isMedieval ? 460 : 720;
      const maxArableR = isMedieval ? 1150 : 1480;

      const isDryFlat = this._makeStrictIsDryFlat(field);
      const isInsideInitialCity = (x, y, margin = 20) => {
        if (Math.hypot(x - mh.x, y - mh.y) < coreExcludeR + margin) return true;
        if (field.medievalWallRef) {
          const mw = field.medievalWallRef;
          if (Math.hypot(x - mw.cx, y - mw.cy) < (mw.radius || 420) + 120 + margin) return true;
        }
        return false;
      };

      const inArableZone = (x, y, cx, cy, maxR) => {
        const dx = x - cx, dy = y - cy;
        const ang = Math.atan2(dy, dx);
        const rot = (seed % 180) * (Math.PI / 180);
        const c = Math.cos(rot), s = Math.sin(rot);
        const rx = dx * c + dy * s;
        const ry = -dx * s + dy * c;
        const ellipD = Math.hypot(rx / 1.12, ry / 0.92);
        const gentle = Math.sin(ang * 2 + seed * 0.6) * (maxR * 0.06) + Math.cos(ang * 3 - seed * 0.4) * (maxR * 0.04);
        return ellipD < maxR + gentle;
      };

      this._agriCtx = {
        field,
        isMedieval,
        seed,
        mh,
        coreExcludeR,
        serviceRadius,
        maxArableR,
        isDryFlat,
        inArableZone,
        isInsideInitialCity,
      };
      this._agriCenters = [];

      const isValidCenter = (c) => {
        if (!c || !isDryFlat(c.x, c.y) || isInsideInitialCity(c.x, c.y, 120)) return false;
        let openCnt = 0;
        for (const [ox, oy] of [[240, 0], [-240, 0], [0, 240], [0, -240]]) {
          if (isDryFlat(c.x + ox, c.y + oy) && !isInsideInitialCity(c.x + ox, c.y + oy, 40)) openCnt++;
        }
        return openCnt >= 3;
      };
      const rawCands = isMedieval
        ? this.medievalAgriVillages.concat((field.hubs || []).slice(1).filter((h) => h && (h.role === 'farm' || h.role === 'agri' || h.era === 'medieval_near')))
        : this.agriTowns.concat((field.hubs || []).slice(1).filter((h) => h && (h.role === 'agri' || h.role === 'farm'))).concat(this.hotspots.filter((h) => h.type === 'agri'));
      let centers = rawCands.filter(isValidCenter).slice(0, 1);
      if (!centers.length) {
        const best = this._findNextDryArableCenter(coreExcludeR + 240, isMedieval ? 2400 : 4800, (x, y) => isInsideInitialCity(x, y, 80));
        if (best) centers = [best];
      }
      if (!centers.length) {
        this.agriRoads = [];
        return;
      }

      for (let ci = 0; ci < centers.length; ci++) {
        const c = centers[ci];
        this._agriCenters.push({ x: c.x, y: c.y, zoneIdx: ci });
        this.farmlandNet.generateZone({
          seed: seed + ci * 97,
          rng,
          farmField: field,
          centerX: c.x,
          centerY: c.y,
          serviceRadius,
          maxArableR,
          era: isMedieval ? 'medieval' : 'modern',
          zoneIdx: ci,
          isDryFlat,
          inArableZone,
          isInsideInitialCity,
        });
      }

      this.farmlandNet.updateProgress(this._agriProgress, (x, y) => isInsideInitialCity(x, y, 16));
      this.agriRoads = this.farmlandNet.segments;
    }

    /** 确定性搜索下一个位于外围干地平原、避开城区与已有农田的农田片区中心 */
    _findNextDryArableCenter(minR, maxR, exclusionFn) {
      const ctx = this._agriCtx;
      if (!ctx) return null;
      const { mh, isDryFlat } = ctx;
      const dim = this.dim, half = this.halfSpan, step = (half * 2) / (dim - 1);
      let best = null, bestScore = -1e9;
      for (let gy = 8; gy < dim - 8; gy += 2) {
        const wy = -half + gy * step;
        for (let gx = 8; gx < dim - 8; gx += 2) {
          const wx = -half + gx * step;
          const dM = Math.hypot(wx - mh.x, wy - mh.y);
          if (dM < minR || dM > maxR) continue;
          if (!isDryFlat(wx, wy)) continue;
          if (exclusionFn && exclusionFn(wx, wy)) continue;
          let tooClose = false;
          for (let i = 0; i < this._agriCenters.length; i++) {
            const ec = this._agriCenters[i];
            if (Math.hypot(wx - ec.x, wy - ec.y) < 1280) { tooClose = true; break; }
          }
          if (tooClose) continue;
          let openCnt = 0;
          for (const [ox, oy] of [[260, 0], [-260, 0], [0, 260], [0, -260]]) {
            if (isDryFlat(wx + ox, wy + oy) && (!exclusionFn || !exclusionFn(wx + ox, wy + oy))) openCnt++;
          }
          if (openCnt < 3) continue;
          const fert = this.agri[gy * dim + gx] || 0;
          // 轻微偏好比当前城区更外围且肥沃的干地平原，体现“城进田退、向外补垦”
          const ringNorm = (dM - minR) / Math.max(400, maxR - minR);
          const sc = fert * 1.15 + openCnt * 0.18 + (1 - Math.abs(ringNorm - 0.35)) * 0.25;
          if (sc > bestScore) {
            bestScore = sc;
            best = { x: Math.round(wx), y: Math.round(wy) };
          }
        }
      }
      return best;
    }

    /** 估算当前城市建成区面积（km²），用于按 FAO/历史文献比例耦合外围农田规模 */
    _estimateUrbanAreaKm2(sim) {
      let areaM2 = 0;
      if (sim && sim.zoningMap && sim.zoningMap.polygons && sim.zoningMap.polygons.length) {
        const polys = sim.zoningMap.polygons;
        for (let i = 0; i < polys.length; i++) {
          const p = polys[i];
          if (!p || p.isMacroOverlay || p.zoneId === 8 || p.zoneId === 9) continue;
          areaM2 += (p.area || 0);
        }
      }
      if (areaM2 < 250000 && sim && sim.stats && sim.stats.builtSegs) {
        areaM2 = Math.max(areaM2, sim.stats.builtSegs * 550);
      }
      return Math.max(0.45, areaM2 / 1e6);
    }

    /**
     * 人口驱动、城进田退、外环动态补垦（OPEN-18 / RL25 / RL26 / RL28）：
     * - 100% 复用原生 FarmlandPolygonRoadNetwork，绝不自造方格贴纸；
     * - 城市扩张吞并内圈农田时，自动在外围干地平原补垦新片区，保持全时代 T01–T11 农田可见且质心外移。
     */
    _maybeExpandFarmland(sim, exclusionFn, P) {
      if (!this._agriCtx || !this.farmlandNet) return;
      const curMonth = sim.totalMonths || 0;
      const stats = this.getActiveFarmlandStats();
      const isMed = Boolean(sim.isMedieval);
      const eraId = (sim.era && sim.era.currentEra && sim.era.currentEra.id) || (isMed ? 'T01' : 'T06');
      const eraNum = parseInt(String(eraId).replace(/\D/g, ''), 10) || (isMed ? 1 : 6);
      const urbanKm2 = this._estimateUrbanAreaKm2(sim);
      const pop = (sim.economy && sim.economy.population) ? sim.economy.population : 0;

      // 真实文献校准（FAOSTAT + 中世纪三圃制 + 13.6km 沙盒平原天花板）
      let targetKm2, maxZones, minRingR, maxRingR;
      if (eraNum <= 5) {
        targetKm2 = Math.min(8.5, Math.max(1.8, urbanKm2 * 2.15));
        maxZones = 4;
        minRingR = Math.max(760, Math.min(2200, 720 + urbanKm2 * 180));
        maxRingR = 3800;
      } else if (eraNum <= 8) {
        targetKm2 = Math.min(18.5, Math.max(4.8, urbanKm2 * 1.45, (pop / 1000) * 0.24));
        maxZones = 9;
        minRingR = Math.max(1500, Math.min(4400, 1450 + urbanKm2 * 120));
        maxRingR = 5800;
      } else {
        targetKm2 = Math.min(34.0, Math.max(8.5, urbanKm2 * 1.08, (pop / 1000) * 0.19));
        maxZones = 15;
        minRingR = Math.max(2100, Math.min(5400, 1950 + urbanKm2 * 95));
        maxRingR = 6350;
      }
      this._lastUrbanAreaKm2 = urbanKm2;
      this._lastTargetFarmKm2 = targetKm2;

      const urgent = stats.arableAreaKm2 < Math.min(1.2, targetKm2 * 0.35);
      if (!urgent && !sim._fastOneShot && (curMonth - (this._lastAgriExpandMonth || -999)) < 6) return;
      if (stats.arableAreaKm2 >= targetKm2 * 0.88 || this._agriCenters.length >= maxZones) return;

      this._lastAgriExpandMonth = curMonth;
      const ctx = this._agriCtx;
      const maxAddsThisTick = (sim._fastOneShot || urgent) ? 3 : 1;
      let added = 0;

      for (let a = 0; a < maxAddsThisTick; a++) {
        if (this._agriCenters.length >= maxZones) break;
        const curStats = this.getActiveFarmlandStats();
        if (curStats.arableAreaKm2 >= targetKm2 * 0.90) break;

        let nextCenter = this._findNextDryArableCenter(minRingR, maxRingR, exclusionFn);
        if (!nextCenter && minRingR > 1100) {
          // 海岸/山地受限种子回退放宽内径（仍严格排斥已建城区与水域）
          nextCenter = this._findNextDryArableCenter(950, 6450, exclusionFn);
        }
        if (!nextCenter) break;

        const zIdx = this._agriCenters.length;
        const zSeed = ctx.seed + zIdx * 131 + eraNum * 17;
        const zRng = mulberry32(zSeed);
        this._agriCenters.push({ x: nextCenter.x, y: nextCenter.y, zoneIdx: zIdx });
        this.farmlandNet.generateZone({
          seed: zSeed,
          rng: zRng,
          farmField: ctx.field,
          centerX: nextCenter.x,
          centerY: nextCenter.y,
          serviceRadius: isMed ? 460 : 720,
          maxArableR: isMed ? 1150 : 1480,
          era: isMed ? 'medieval' : 'modern',
          zoneIdx: zIdx,
          remapToProgress: P,
          isDryFlat: ctx.isDryFlat,
          inArableZone: ctx.inArableZone,
          isInsideInitialCity: (x, y, m = 20) => Boolean(exclusionFn && exclusionFn(x, y)) || ctx.isInsideInitialCity(x, y, m),
        });
        added++;
      }

      if (added > 0) {
        this.farmlandNet.updateProgress(P, exclusionFn);
        this.agriRoads = this.farmlandNet.segments;
        this.version++;
      }
    }

    /**
     * v9.29 同步农田蓝图演进进度 + 城市扩张实时零重叠退耕 + 人口耦合外环动态补垦：
     * - 中世纪 1~280 月、现代 0~320 月平滑推进农田三级路与多边形田埂蓝图施工；
     * - 基于已建成城市街道（220m 增量网格）+ 已闭合街区实时退让：城市铺到哪里，重叠农田立刻退耕；
     * - 同时随人口与城区面积增长自动在外围干地平原补垦新片区，确保 T01–T11 全时代可视农田常驻。
     */
    updateAgriRoadProgress(sim) {
      if (!sim || !this.farmlandNet) return;
      if (!this.farmlandNet.segments.length && sim.field) {
        this.buildAgriRoadNetwork(sim.field, Boolean(sim.isMedieval));
      }
      if (!this.farmlandNet.segments.length) return;
      const isMed = Boolean(sim.isMedieval);
      const months = isMed
        ? Math.max(0, sim.totalMonths || 0)
        : Math.max(0, (sim.totalMonths || 0) - (sim._eraModernStartMonth || 0));
      const spanMonths = isMed ? 260 : 300;
      const P = Math.max(0.12, Math.min(1.0, 0.12 + (months / spanMonths) * 0.88));
      this._agriProgress = P;

      const incGrid = sim._incRoadCount;
      const incDim = sim._incGridDim || 59;
      const incHalf = sim._incGridHalf || 6380;
      const incCell = sim._incGridCell || 220;
      const mw = sim.field && sim.field.medievalWallRef;
      const zm = sim.zoningMap;
      const strictDry = this._agriCtx && this._agriCtx.isDryFlat;
      const exclusionFn = (x, y) => {
        if (strictDry && !strictDry(x, y)) return true;
        if (mw && Math.hypot(x - mw.cx, y - mw.cy) < (mw.radius || 420) + 110) return true;
        if (incGrid) {
          const gx = Math.floor((x + incHalf) / incCell);
          const gy = Math.floor((y + incHalf) / incCell);
          if (gx >= 0 && gx < incDim && gy >= 0 && gy < incDim) {
            if (incGrid[gy * incDim + gx] > 0.5) return true;
          }
        }
        if (zm && typeof zm.getVisiblePolygonAt === 'function') {
          const zp = zm.getVisiblePolygonAt(x, y);
          if (zp && (zp.isRoadQuarter || zp.isStreetRadiation) && zp.zoneId !== 8 && zp.zoneId !== 9) return true;
        }
        return false;
      };

      this.farmlandNet.updateProgress(P, exclusionFn);
      this._maybeExpandFarmland(sim, exclusionFn, P);
    }

    /** 统计当前城市真实有效农田路网与活跃未退耕耕地面积（供 resource_economy.js OPEN-04 与 RL25/26 使用） */
    getActiveFarmlandStats() {
      const fn = this.farmlandNet;
      if (!fn || !fn.segments || !fn.segments.length) {
        return {
          collectorsBuilt: 0,
          parcelsActive: 0,
          activePolys: 0,
          builtSegs: 0,
          arableAreaKm2: 0,
          meanDistFromMainM: 0,
          zoneCount: 0,
          urbanAreaKm2: this._lastUrbanAreaKm2 || 0,
          targetAreaKm2: this._lastTargetFarmKm2 || 0,
          farmToUrbanRatio: 0,
        };
      }
      const P = this._agriProgress || 0.12;
      let collectorsBuilt = 0, parcelsActive = 0, builtSegs = 0;
      const segs = fn.segments;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || s.retired) continue;
        if (P >= (s.buildStartT || 0)) {
          const frac = Math.max(0, Math.min(1, (P - (s.buildStartT || 0)) / Math.max(0.001, (s.buildEndT || 1) - (s.buildStartT || 0))));
          if (frac >= 0.25) {
            builtSegs++;
            if (s.tier === 'collector_t3_root' || s.tier === 'collector_t3_spur') collectorsBuilt += frac;
            else parcelsActive += frac * 0.25;
          }
        }
      }
      let activePolys = 0, areaM2 = 0, distSum = 0;
      const mh = (this._agriCtx && this._agriCtx.mh) || { x: 0, y: 0 };
      const polys = fn.polygons || [];
      for (let i = 0; i < polys.length; i++) {
        const fp = polys[i];
        if (!fp || fp.retired) continue;
        if (P >= (fp.birthT || 0) - 0.05) {
          activePolys++;
          const a = fp.area || 0;
          areaM2 += a;
          distSum += Math.hypot((fp.cx || 0) - mh.x, (fp.cy || 0) - mh.y) * Math.max(1, a);
        }
      }
      const arableAreaKm2 = areaM2 > 0 ? (areaM2 / 1e6) : (builtSegs * 0.012);
      const meanDistFromMainM = areaM2 > 0 ? (distSum / areaM2) : 0;
      const urbanAreaKm2 = this._lastUrbanAreaKm2 || 0.5;
      return {
        collectorsBuilt: Number(collectorsBuilt.toFixed(2)),
        parcelsActive: Number(parcelsActive.toFixed(2)),
        activePolys,
        builtSegs,
        arableAreaKm2: Number(arableAreaKm2.toFixed(3)),
        meanDistFromMainM: Math.round(meanDistFromMainM),
        zoneCount: (this._agriCenters && this._agriCenters.length) || 0,
        urbanAreaKm2: Number(urbanAreaKm2.toFixed(3)),
        targetAreaKm2: Number((this._lastTargetFarmKm2 || 0).toFixed(3)),
        farmToUrbanRatio: Number((arableAreaKm2 / Math.max(0.3, urbanAreaKm2)).toFixed(2)),
      };
    }

    _slicePolyFrac(pts, frac) {
      if (frac <= 0) return [];
      if (frac >= 1) return pts;
      let total = 0;
      const lens = [];
      for (let i = 1; i < pts.length; i++) {
        const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        lens.push(l);
        total += l;
      }
      const target = total * frac;
      const out = [pts[0]];
      let acc = 0;
      for (let i = 0; i < lens.length; i++) {
        if (acc + lens[i] >= target) {
          const u = lens[i] > 1e-6 ? (target - acc) / lens[i] : 0;
          out.push({
            x: pts[i].x + (pts[i + 1].x - pts[i].x) * u,
            y: pts[i].y + (pts[i + 1].y - pts[i].y) * u,
          });
          break;
        }
        acc += lens[i];
        out.push(pts[i + 1]);
      }
      return out;
    }

    /**
     * v9.29 渲染「多边形边界农田纯路网（带渐进蓝图与三级路施工动画）」：
     * - 零建筑、零农田涂色，严格避让城市建成区；
     * - 蓝图态：青色虚线（蜿蜒三级农路）/ 暖黄虚线（多边形田埂小道）；
     * - 建成态：浅树篱路肩 + 暖土色三级集散农路与多边形边界小道。
     */
    renderAgriRoads(renderer) {
      if (!this.farmlandNet || !this.farmlandNet.segments.length) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;
      if (z < 0.032) return;

      const P = this._agriProgress || 0.04;
      const visible = this.farmlandNet.getVisibleSegments(P);
      if (!visible.length) return;

      const cw = renderer.canvas.width, ch = renderer.canvas.height;
      const cx0 = cw * 0.5 - renderer.cam.x * z;
      const cy0 = ch * 0.5 - renderer.cam.y * z;
      const vMinX = renderer.cam.x - (cw * 0.5 + 80) / z;
      const vMaxX = renderer.cam.x + (cw * 0.5 + 80) / z;
      const vMinY = renderer.cam.y - (ch * 0.5 + 80) / z;
      const vMaxY = renderer.cam.y + (ch * 0.5 + 80) / z;

      const showBp = Boolean(renderer.showBlueprint && !renderer.highwayFocusMode);
      const traceBatch = (list) => {
        ctx.beginPath();
        let has = false;
        for (let i = 0; i < list.length; i++) {
          const pts = list[i];
          if (!pts || pts.length < 2) continue;
          has = true;
          ctx.moveTo(cx0 + pts[0].x * z, cy0 + pts[0].y * z);
          for (let k = 1; k < pts.length; k++) {
            ctx.lineTo(cx0 + pts[k].x * z, cy0 + pts[k].y * z);
          }
        }
        return has;
      };

      const bpT3 = [], bpPoly = [];
      const bRoot = [], bSpur = [], bMaj = [], bMin = [];
      const tipT3 = [], tipPoly = [];

      for (let i = 0; i < visible.length; i++) {
        const seg = visible[i];
        const pts = seg.pts;
        if (!pts || pts.length < 2) continue;
        // Fast endpoint + mid AABB viewport cull
        const p0 = pts[0], p1 = pts[pts.length - 1], pm = pts[pts.length >> 1];
        const minX = Math.min(p0.x, p1.x, pm.x), maxX = Math.max(p0.x, p1.x, pm.x);
        const minY = Math.min(p0.y, p1.y, pm.y), maxY = Math.max(p0.y, p1.y, pm.y);
        if (maxX < vMinX || minX > vMaxX || maxY < vMinY || minY > vMaxY) continue;

        const isT3 = seg.tier === 'collector_t3_root' || seg.tier === 'collector_t3_spur';
        if (showBp && P < seg.buildEndT) {
          if (isT3) bpT3.push(pts); else bpPoly.push(pts);
        }
        if (P >= seg.buildStartT) {
          const frac = Math.max(0, Math.min(1, (P - seg.buildStartT) / Math.max(0.001, seg.buildEndT - seg.buildStartT)));
          const sliced = frac >= 0.999 ? pts : this._slicePolyFrac(pts, frac);
          if (sliced.length >= 2) {
            if (seg.tier === 'collector_t3_root') bRoot.push(sliced);
            else if (seg.tier === 'collector_t3_spur') bSpur.push(sliced);
            else if (seg.tier === 'polygon_major') bMaj.push(sliced);
            else bMin.push(sliced);
            if (frac < 1 && frac > 0 && showBp) {
              const tip = sliced[sliced.length - 1];
              if (isT3) tipT3.push(tip); else tipPoly.push(tip);
            }
          }
        }
      }

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (renderer.highwayFocusMode) ctx.globalAlpha = 0.22;

      // Pass A: 农田渐进蓝图虚线（合批 2 次 stroke）
      if (showBp) {
        ctx.setLineDash([Math.max(3, 6 * z), Math.max(2.5, 4.5 * z)]);
        if (bpT3.length && traceBatch(bpT3)) {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.90)';
          ctx.lineWidth = Math.max(1.5, 4.0 * z);
          ctx.stroke();
        }
        if (bpPoly.length && traceBatch(bpPoly)) {
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.78)';
          ctx.lineWidth = Math.max(1.0, 2.2 * z);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      // Pass B: 施工中 & 已建成的三级集散农路与多边形边界田埂小道（按层合批 <= 9 次 stroke！）
      if (bMin.length && traceBatch(bMin)) {
        ctx.strokeStyle = 'rgba(196, 178, 140, 0.84)';
        ctx.lineWidth = Math.max(0.8, 2.2 * z);
        ctx.stroke();
      }
      if (bMaj.length && traceBatch(bMaj)) {
        ctx.strokeStyle = 'rgba(76, 108, 52, 0.45)';
        ctx.lineWidth = Math.max(1.8, 5.4 * z);
        ctx.stroke();
        ctx.strokeStyle = '#d7c7a2';
        ctx.lineWidth = Math.max(0.95, 3.0 * z);
        ctx.stroke();
      }
      const drawT3 = (list, coreColor, baseW) => {
        if (!list.length || !traceBatch(list)) return;
        ctx.strokeStyle = 'rgba(72, 102, 48, 0.55)';
        ctx.lineWidth = Math.max(2.8, (baseW + 4.0) * z);
        ctx.stroke();
        ctx.strokeStyle = '#7d6e52';
        ctx.lineWidth = Math.max(2.0, (baseW + 1.6) * z);
        ctx.stroke();
        ctx.strokeStyle = coreColor;
        ctx.lineWidth = Math.max(1.3, baseW * z);
        ctx.stroke();
      };
      drawT3(bSpur, '#e6d8b6', 4.6);
      drawT3(bRoot, '#efe2c2', 5.6);

      // 施工前沿圆点（合批 <= 2 次 fill）
      const tipR = Math.max(2.0, 3.4 * z);
      const drawTips = (tips, color) => {
        if (!tips.length) return;
        ctx.beginPath();
        for (let i = 0; i < tips.length; i++) {
          const sx = cx0 + tips[i].x * z, sy = cy0 + tips[i].y * z;
          ctx.moveTo(sx + tipR, sy);
          ctx.arc(sx, sy, tipR, 0, Math.PI * 2);
        }
        ctx.fillStyle = color;
        ctx.fill();
      };
      if (showBp) {
        drawTips(tipT3, '#38bdf8');
        drawTips(tipPoly, '#facc15');
      }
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
          // v9.30 高对比度资源配色：农业平原轻透暖金不盖底色，石油用醒目深焦糖橙→黑油褐彻底拉开反差！
          const addWeighted = (v, th, rL, gL, bL, rD, gD, bD, maxA, wBoost) => {
            const n = (v - th) / (1 - th);
            if (n <= 0) return;
            const nv = n > 1 ? 1 : n;
            const a = Math.pow(nv, 0.85) * maxA;
            const rgb = ramp(nv, rL, gL, bL, rD, gD, bD);
            const w = a * (0.5 + 0.5 * nv) * wBoost;
            rSum += rgb[0] * w; gSum += rgb[1] * w; bSum += rgb[2] * w;
            wSum += w; invA *= (1 - a);
          };
          if (cfg.agri)   addWeighted(this.agri[i],   0.32, 253, 244, 170,  217, 170, 32, 0.34, 0.55);
          if (cfg.forest) addWeighted(this.forest[i], 0.30, 134, 239, 172,   20, 83, 45, 0.68, 1.15);
          if (cfg.ore)    addWeighted(this.ore[i],    0.26, 216, 180, 254,  107, 33, 168, 0.76, 1.35);
          if (cfg.oil)    addWeighted(this.oil[i],    0.24, 234,  88,  12,   69, 26,  3, 0.84, 1.85);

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
