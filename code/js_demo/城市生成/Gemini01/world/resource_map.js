/**
 * @file world/resource_map.js
 * @description v9.27 地图自然资源分布场（矿产/石油/森林/农业）+ 资源导向工业小镇选址 + 农田纯路网（乡镇小路与农田小路，零建筑、零地块涂色）。
 *
 * 资源分布规律：
 * - ⛏ 矿产 (ore)    : 富集于山脉、丘陵山体及山麓边缘
 * - 🛢 石油 (oil)    : 富集于内陆平原沉积油田盆地或近海海底（海洋钻井）
 * - 🌲 森林 (forest) : 富集于缓坡丘陵、谷地与自然林带
 * - 🌾 农业 (agri)   : 富集于地势平整、坡度极缓的肥沃平原
 *
 * 农田道路参考 farmland_expansion_lab_v3.1：
 * - 仅绘制纯粹道路（乡镇小路 + 农田小路），严禁绘制任何建筑或农田色块。
 * @version 9.27.0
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
      this.hotspots = [];      // [{ type, x, y, label, isOffshore }]
      this.agriTowns = [];     // [{ x, y, label }]
      this.agriRoads = [];     // [{ kind: 'township'|'track', pts: [{x,y}] }]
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
      this.agriRoads = [];
      this._generated = false;
      this._cacheSig = '';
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

    /** 基于当前真实地形（山脉/海湾/湖泊/平原）生成 4 类自然资源分布场 */
    generate(field) {
      if (!field) return;
      const seed = (field.seed || 2026) + 927;
      const rng = mulberry32(seed);
      const dim = this.dim;
      const half = this.halfSpan;
      const step = (half * 2) / (dim - 1);
      const tm = field.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;
      const feats = (tm && tm.features) || [];
      const mh = (field.hubs && field.hubs[0]) || { x: 0, y: 0 };

      this.ore.fill(0);
      this.oil.fill(0);
      this.forest.fill(0);
      this.agri.fill(0);
      this.hotspots = [];
      this.agriRoads = [];

      // 1. 预选 2~3 个石油盆地中心（海湾地图优先含 1~2 个近海海洋油田 + 1 个内陆平原油田；内陆/平原地图为 2~3 个内陆平原油田）
      const oilCenters = [];
      if (bf && bf.waterMask) {
        // 搜索距离海岸 220m~780m 的近海海域作为海洋钻井油田
        const seaCands = [];
        for (let gy = 14; gy < dim - 14; gy += 3) {
          const wy = -half + gy * step;
          for (let gx = 14; gx < dim - 14; gx += 3) {
            const wx = -half + gx * step;
            const bi = bf._toIdx ? bf._toIdx(wx, wy) : -1;
            if (bi < 0 || bf.waterMask[bi] < 1) continue;
            // 检查周边 650m 内是否有陆地（近海而非死远海）
            let nearLand = false;
            for (const [ox, oy] of [[380, 0], [-380, 0], [0, 380], [0, -380], [520, 380], [-520, -380]]) {
              const bj = bf._toIdx(wx + ox, wy + oy);
              if (bj >= 0 && bf.waterMask[bj] === 0 && bf.mountainMask[bj] === 0) { nearLand = true; break; }
            }
            if (nearLand && Math.hypot(wx - mh.x, wy - mh.y) > 2000) {
              seaCands.push({ x: wx, y: wy, score: fbm(wx * 0.00055, wy * 0.00055, seed + 41, 2) });
            }
          }
        }
        seaCands.sort((a, b) => b.score - a.score);
        if (seaCands.length > 0) {
          oilCenters.push({ x: seaCands[0].x, y: seaCands[0].y, r: 1050, isOffshore: true });
        }
      }
      // 补充 2 个内陆平原油田盆地
      for (let attempt = 0; attempt < 40 && oilCenters.length < 3; attempt++) {
        const ang = rng() * Math.PI * 2;
        const dist = 3400 + rng() * 2100;
        const ox = mh.x + Math.cos(ang) * dist;
        const oy = mh.y + Math.sin(ang) * dist;
        if (Math.abs(ox) > half - 900 || Math.abs(oy) > half - 900) continue;
        if (tm && tm.isRoadBlocked && tm.isRoadBlocked(ox, oy, 80)) continue;
        if (oilCenters.some((c) => Math.hypot(c.x - ox, c.y - oy) < 2600)) continue;
        oilCenters.push({ x: ox, y: oy, r: 980, isOffshore: false });
      }

      // 2. 预选 2~3 个无山脉纯平原地图的矿脉中心（有山脉时直接由真实山体/山麓驱动！）
      const flatOreCenters = [];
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
      if (!hasMountains) {
        for (let k = 0; k < 3; k++) {
          const ang = (k / 3) * Math.PI * 2 + rng() * 0.8;
          const dist = 3600 + rng() * 1800;
          flatOreCenters.push({ x: mh.x + Math.cos(ang) * dist, y: mh.y + Math.sin(ang) * dist, r: 1050 });
        }
      }

      // 3. 逐格烘焙 160×160 四类资源场
      for (let gy = 0; gy < dim; gy++) {
        const wy = -half + gy * step;
        const row = gy * dim;
        for (let gx = 0; gx < dim; gx++) {
          const wx = -half + gx * step;
          const idx = row + gx;

          let isWater = false;
          let isMtn = false;
          let mtnProx = 0;
          let waterProx = 0;

          if (bf && bf._toIdx) {
            const bi = bf._toIdx(wx, wy);
            if (bi >= 0) {
              isWater = bf.waterMask[bi] >= 1;
              isMtn = bf.mountainMask[bi] === 1;
              if (bf.mtnDist) {
                const md = bf.mtnDist[bi];
                if (isMtn) mtnProx = 1.0;
                else if (md < 900) mtnProx = Math.exp(-(md * md) / (460 * 460));
              }
              if (bf.coastDist && !isWater) {
                const cd = bf.coastDist[bi];
                if (cd < 1100) waterProx = Math.exp(-(cd * cd) / (580 * 580));
              }
            }
          }
          for (let fi = 0; fi < feats.length; fi++) {
            const ft = feats[fi];
            const dFt = Math.hypot(wx - ft.cx, wy - ft.cy);
            if (ft.type === 'mountain') {
              if (dFt <= ft.radius) { isMtn = true; mtnProx = 1.0; }
              else if (dFt < ft.radius + 720) {
                mtnProx = Math.max(mtnProx, Math.exp(-Math.pow((dFt - ft.radius) / 380, 2)));
              }
            } else if (ft.type === 'lake') {
              if (dFt <= ft.radius) isWater = true;
              else if (dFt < ft.radius + 900) {
                waterProx = Math.max(waterProx, Math.exp(-Math.pow((dFt - ft.radius) / 480, 2)));
              }
            }
          }

          // A. ⛏ 矿产：整座山体 + 山麓矿脉（无山纯平原走地质矿脉点）
          let vOre = 0;
          if (!isWater) {
            const nOre = fbm(wx * 0.00052 + 3.1, wy * 0.00052 - 1.7, seed + 11, 3);
            if (hasMountains) {
              vOre = mtnProx * (0.58 + 0.48 * nOre);
              if (isMtn) vOre = Math.max(vOre, 0.72 + 0.28 * nOre);
            } else {
              for (const oc of flatOreCenters) {
                const d2 = Math.hypot(wx - oc.x, wy - oc.y) / oc.r;
                vOre = Math.max(vOre, Math.exp(-1.55 * d2 * d2) * (0.65 + 0.35 * nOre));
              }
            }
          }
          this.ore[idx] = Math.max(0, Math.min(1, vOre));

          // B. 🛢 石油：内陆平原盆地 + 近海海洋钻井油田
          let vOil = 0;
          if (!isMtn) {
            const nOil = fbm(wx * 0.0006 - 2.3, wy * 0.0006 + 4.4, seed + 23, 3);
            for (const oc of oilCenters) {
              const d2 = Math.hypot(wx - oc.x, wy - oc.y) / oc.r;
              const raw = Math.exp(-1.65 * d2 * d2) * (0.68 + 0.36 * nOil);
              if (raw > vOil) vOil = raw;
            }
          }
          this.oil[idx] = Math.max(0, Math.min(1, vOil));

          // C. 🌲 森林：非水非陡峰的自然林带（丘陵缓坡与郊野连片林区）
          let vForest = 0;
          if (!isWater && !isMtn) {
            const nFor = fbm(wx * 0.00038 + 7.2, wy * 0.00038 + 2.9, seed + 37, 3);
            const rawF = Math.max(0, (nFor - 0.44) / 0.56);
            const hillBonus = mtnProx > 0.15 && mtnProx < 0.85 ? 0.22 : 0;
            vForest = Math.pow(rawF, 1.15) * 0.92 + hillBonus;
            // 主城正中心压低原始林
            const dMain = Math.hypot(wx - mh.x, wy - mh.y);
            if (dMain < 1400) vForest *= (dMain / 1400) * 0.45;
          }
          this.forest[idx] = Math.max(0, Math.min(1, vForest));

          // D. 🌾 农业：地势平整（非水、非山、远离陡麓）、土壤肥沃（平原 + 近水微加成）
          let vAgri = 0;
          if (!isWater && !isMtn && mtnProx < 0.38) {
            const nAgri = fbm(wx * 0.00034 - 5.1, wy * 0.00034 + 6.8, seed + 53, 3);
            const flatFactor = 1.0 - mtnProx * 1.4;
            const rawA = Math.max(0, (nAgri - 0.36) / 0.64);
            vAgri = (Math.pow(rawA, 1.05) * 0.85 + waterProx * 0.18) * flatFactor;
            // 与强林区、强矿区自然错开
            vAgri *= (1.0 - vForest * 0.48) * (1.0 - vOre * 0.40);
          }
          this.agri[idx] = Math.max(0, Math.min(1, vAgri));
        }
      }

      // 4. 提取每类资源的代表性热点标签（供资源视图展示）
      const pickPeak = (arr, label, type, allowWater) => {
        let best = null;
        for (let gy = 10; gy < dim - 10; gy += 4) {
          const wy = -half + gy * step;
          for (let gx = 10; gx < dim - 10; gx += 4) {
            const wx = -half + gx * step;
            const v = arr[gy * dim + gx];
            if (v < 0.52) continue;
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
          type: 'oil', x: Math.round(oc.x), y: Math.round(oc.y), v: 0.9,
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
     * 根据真实资源分布场为 4 类工业/资源卫星小镇选址：
     * - ⛏ 矿业小镇 → 富矿山边可建平地
     * - 🛢 石油小镇 → 近海油田对岸海边（海洋钻井）或内陆油田平原边缘
     * - 🌲 林业小镇 → 原始森林边缘可建平地
     * - 🌾 农垦小镇 → 肥沃平整农业资源核心区
     */
    pickResourceTownSpots(field, mainSpot) {
      if (!this._generated) this.generate(field);
      const mh = mainSpot || (field.hubs && field.hubs[0]) || { x: 0, y: 0 };
      const tm = field.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;
      const dim = this.dim, half = this.halfSpan, step = (half * 2) / (dim - 1);
      const chosen = [];

      const isSpotBuildable = (wx, wy) => {
        if (Math.abs(wx) > half - 1100 || Math.abs(wy) > half - 1100) return false;
        const dMain = Math.hypot(wx - mh.x, wy - mh.y);
        if (dMain < 2800 || dMain > 5900) return false;
        if (tm && tm.isRoadBlocked && tm.isRoadBlocked(wx, wy, 130)) return false;
        if (bf && bf.isRoadBlocked && bf.isRoadBlocked(wx, wy, 130)) return false;
        for (const ch of chosen) {
          if (Math.hypot(wx - ch.x, wy - ch.y) < 1900) return false;
        }
        return true;
      };

      const offshoreOil = this.hotspots.find((h) => h.type === 'oil' && h.isOffshore);
      const specs = [
        {
          role: 'mining', label: '⛏ 矿业小镇', resType: 'ore',
          scoreFn: (wx, wy, idx) => {
            // 优先选在山边矿脉紧邻的可建平地（本身 ore 高，或周边 450m 山体 ore 极高）
            let s = this.ore[idx] * 1.4;
            for (const [ox, oy] of [[380, 0], [-380, 0], [0, 380], [0, -380]]) {
              const j = this._toIdx(wx + ox, wy + oy);
              if (j >= 0) s = Math.max(s, this.ore[j] * 1.15);
            }
            return s;
          },
        },
        {
          role: 'oil', label: offshoreOil ? '🛢 滨海石油镇(钻井)' : '🛢 石油开采镇', resType: 'oil',
          scoreFn: (wx, wy, idx) => {
            let s = this.oil[idx] * 1.3;
            if (offshoreOil) {
              const dOff = Math.hypot(wx - offshoreOil.x, wy - offshoreOil.y);
              if (dOff < 1500) s += 1.2 * Math.exp(-(dOff * dOff) / (850 * 850));
            }
            return s;
          },
        },
        {
          role: 'forestry', label: '🌲 林业小镇', resType: 'forest',
          scoreFn: (wx, wy, idx) => this.forest[idx] * 1.35,
        },
        {
          role: 'agri', label: '🌾 农垦小镇', resType: 'agri',
          scoreFn: (wx, wy, idx) => this.agri[idx] * 1.35,
        },
      ];

      this.agriTowns = [];
      for (const sp of specs) {
        let best = null;
        for (let gy = 10; gy < dim - 10; gy += 3) {
          const wy = -half + gy * step;
          for (let gx = 10; gx < dim - 10; gx += 3) {
            const wx = -half + gx * step;
            if (!isSpotBuildable(wx, wy)) continue;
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
     * 参考 farmland_expansion_lab_v3.1 生成农业资源区的「纯道路网」（零建筑、零农田色块）：
     * 1. 乡镇小路 (township): 从农垦小镇沿张量场 RK4 弯曲辐射 4~5 条乡道 + 1~2 处沿路小村短交叉路；
     * 2. 农田小路 (track)   : 沿乡镇小路两侧每隔 160~240m 按局部张量场垂直/平行伸出的细窄机耕小路。
     */
    buildAgriRoadNetwork(field) {
      if (!field) return;
      this.agriRoads = [];
      const seed = (field.seed || 2026) + 441;
      const rng = mulberry32(seed);
      const tm = field.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;

      // 收集所有农垦小镇 + 农业资源热点作为农田道路中心
      const centers = this.agriTowns.slice();
      if (!centers.length) {
        const hs = this.hotspots.find((h) => h.type === 'agri');
        if (hs) centers.push({ x: hs.x, y: hs.y, label: '🌾 农垦区' });
      }
      if (!centers.length) return;

      const isDryFlat = (x, y) => {
        if (Math.abs(x) > this.halfSpan - 350 || Math.abs(y) > this.halfSpan - 350) return false;
        if (tm && tm.isRoadBlocked && tm.isRoadBlocked(x, y, 24)) return false;
        if (bf && bf.isRoadBlocked && bf.isRoadBlocked(x, y, 24)) return false;
        if (field.inPlayerZone && field.inPlayerZone(x, y, 16)) return false;
        // 不闯入主城高密核心（距离主城核 < 1450m 留给城市街道；农垦小镇自身中心允许自然辐射出乡镇小路！）
        const mhA = (field.hubs && field.hubs[0]) || { x: 0, y: 0 };
        if (Math.hypot(x - mhA.x, y - mhA.y) < 1450) return false;
        return true;
      };

      const traceCountryRoad = (sx, sy, initAng, maxDist, stepLen, isMinor) => {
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
          // 走出肥沃农业资源带太远后自然止步
          const s = this.sampleAt(nx, ny);
          if (traveled > 360 && s.agri < 0.14) break;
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
        const specs = [
          { ang: baseAng, minor: false },
          { ang: baseAng + Math.PI, minor: false },
          { ang: baseAng + Math.PI * 0.5, minor: true },
          { ang: baseAng - Math.PI * 0.5, minor: true },
          { ang: baseAng + (rng() < 0.5 ? 0.78 : -0.78), minor: false },
        ];
        const townRoads = [];
        for (const sp of specs) {
          const pts = traceCountryRoad(c.x, c.y, sp.ang, 1280, 48, sp.minor);
          if (pts.length >= 4) {
            townRoads.push(pts);
            this.agriRoads.push({ kind: 'township', pts });
          }
        }
        // 沿每条乡镇小路每隔 180~250m 向左右两侧伸出平行/正交的「农田机耕小路」（纯道路，无建筑、无田块！）
        for (let ri = 0; ri < townRoads.length; ri++) {
          const pts = townRoads[ri];
          for (let k = 3; k < pts.length - 2; k += 4) {
            const p = pts[k], pNext = pts[k + 1];
            const ang = Math.atan2(pNext.y - p.y, pNext.x - p.x);
            for (const side of [-1, 1]) {
              if (rng() < 0.25) continue;
              const branchAng = ang + side * Math.PI * 0.5;
              const len = 180 + rng() * 190;
              const tPts = traceCountryRoad(p.x, p.y, branchAng, len, 36, ri % 2 === 0);
              if (tPts.length >= 3) {
                this.agriRoads.push({ kind: 'track', pts: tPts });
                // 偶尔在机耕小路末端拐一道平行田埂小路，形成农田实验室的开敞条田路网肌理
                if (rng() < 0.42 && tPts.length >= 4) {
                  const endP = tPts[tPts.length - 1];
                  const parPts = traceCountryRoad(endP.x, endP.y, ang, 140 + rng() * 130, 36, ri % 2 !== 0);
                  if (parPts.length >= 3) this.agriRoads.push({ kind: 'track', pts: parPts });
                }
              }
            }
          }
        }
      }
    }

    /** 渲染「农田纯路网」（乡镇小路 + 农田小路，零建筑、零农田色块） */
    renderAgriRoads(renderer) {
      if (!this.agriRoads || !this.agriRoads.length) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;
      if (z < 0.045) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // 1. 农田小路（细浅土黄虚实线，无建筑无地块）
      ctx.strokeStyle = 'rgba(161, 128, 82, 0.72)';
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

      // 2. 乡镇小路（略粗于农田小路的乡间柏油/砂石小道）
      ctx.strokeStyle = 'rgba(120, 102, 78, 0.88)';
      ctx.lineWidth = Math.max(1.3, 4.2 * z);
      ctx.beginPath();
      for (let i = 0; i < this.agriRoads.length; i++) {
        const r = this.agriRoads[i];
        if (r.kind !== 'township' || r.pts.length < 2) continue;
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

    /** 渲染「💎 资源视图」连续热力覆盖层（矿产紫 / 石油深琥珀 / 森林深绿 / 农业暖金，可自由勾选叠加） */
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
          if (cfg.ore)    add(this.ore[i],    0.26, 216, 180, 254,  107, 33, 168); // 矿产：浅紫 → 深矿紫
          if (cfg.oil)    add(this.oil[i],    0.26, 253, 230, 138,  120, 53, 15);  // 石油：浅琥珀 → 深焦油褐
          if (cfg.forest) add(this.forest[i], 0.28, 134, 239, 172,  20, 83, 45);   // 森林：嫩绿 → 深林绿
          if (cfg.agri)   add(this.agri[i],   0.30, 254, 240, 138,  202, 138, 4);  // 农业：浅麦黄 → 深金黄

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

      // 绘制清晰资源热点标牌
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
