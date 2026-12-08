/**
 * @file world/terrain_manager.js
 * @description v7.9 独立统一地形管理器（TerrainManager）。
 * 统一抽象河流（river）、湖泊（lake）、山脉（mountain）与战术核弹坑（crater）：
 * - 核弹坑与湖泊共享同一套“不可通行天堑多边形 + 岸线切向张量场引导 + 高速高成本绕行”底层代码；
 * - 为后续扩展真实水系（架桥跨河）、湖泊（滨湖环路）与山脉（穿山隧道）提供统一标准接口。
 * @version 7.9.0
 */
(function () {
  function pointInPoly(px, py, poly) {
    if (!poly || poly.length < 3) return false;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
      if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  function ptSegDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    if (l2 < 1e-6) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
  }

  function polyBoundaryDist(px, py, poly) {
    let minD = 1e9;
    let bestTx = 1, bestTy = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const d = ptSegDist(px, py, a.x, a.y, b.x, b.y);
      if (d < minD) {
        minD = d;
        const dx = b.x - a.x, dy = b.y - a.y;
        const dl = Math.hypot(dx, dy) || 1;
        bestTx = dx / dl; bestTy = dy / dl;
      }
    }
    return { dist: minD, tx: bestTx, ty: bestTy };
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

  class TerrainManager {
    constructor() {
      /** @type {Array<{id:string, type:'lake'|'crater'|'mountain'|'river', cx:number, cy:number, radius:number, poly:Array<{x:number,y:number}>, blastR?:number}>} */
      this.features = [];
      this.ports = [];
      this.portPortals = [];
      this.bayField = window.BayTerrainField ? new window.BayTerrainField(512, 14000) : null;
      this._seq = 1;
      this.urbanGreenEnabled = true;
      this.urbanGreenSeedOffset = 0;
      this.terrainVersion = 1;
    }

    clear() {
      this.features = [];
      this.ports = [];
      this.portPortals = [];
      this.terrainVersion = (this.terrainVersion || 0) + 1;
      if (this.bayField) this.bayField.clear();
    }

    /**
     * 生成非圆有机多边形（湖泊、山脉、核弹坑共用同一几何生成器！）
     * @private
     */
    _buildOrganicPoly(cx, cy, rx, ry, sides, jitter, seed) {
      const rng = mulberry32(seed);
      const pts = [];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const wave = 1 + Math.sin(a * 2 + seed * 0.7) * jitter * 0.65 + (rng() - 0.5) * jitter;
        pts.push({ x: cx + Math.cos(a) * rx * wave, y: cy + Math.sin(a) * ry * wave });
      }
      return pts;
    }

    /** 添加湖泊地形（永久天堑障碍 + 滨湖环路切向张量引导） */
    addLake(cx, cy, rx, ry, seed = 101) {
      const poly = this._buildOrganicPoly(cx, cy, rx, ry, 20, 0.22, seed + this._seq * 31);
      const feat = {
        id: `lake_${this._seq++}`,
        type: 'lake',
        cx, cy,
        radius: Math.max(rx, ry),
        poly,
      };
      this.terrainVersion = (this.terrainVersion || 0) + 1;
      this.features.push(feat);
      return feat;
    }

    /** 添加战术核弹坑地形（底层与湖泊完全同源：永久不可通行天堑 + 环坑切向张量引导） */
    addCrater(cx, cy, craterRadius = 135, blastRadius = 340, seed = 2026) {
      const poly = this._buildOrganicPoly(cx, cy, craterRadius, craterRadius * 0.94, 18, 0.16, seed + this._seq * 57);
      const innerPoly = this._buildOrganicPoly(cx, cy, craterRadius * 0.56, craterRadius * 0.52, 14, 0.14, seed + this._seq * 83);
      const feat = {
        id: `crater_${this._seq++}`,
        type: 'crater',
        cx, cy,
        radius: craterRadius,
        blastR: blastRadius,
        poly,
        innerPoly,
      };
      this.terrainVersion = (this.terrainVersion || 0) + 1;
      this.features.push(feat);
      return feat;
    }

    /** 预留：添加山脉地形 */
    addMountain(cx, cy, radius, seed = 303) {
      const poly = this._buildOrganicPoly(cx, cy, radius, radius * 0.85, 16, 0.25, seed + this._seq * 41);
      const feat = { id: `mtn_${this._seq++}`, type: 'mountain', cx, cy, radius, poly };
      this.terrainVersion = (this.terrainVersion || 0) + 1;
      this.features.push(feat);
      return feat;
    }

    /** 添加海港水域与自然弯曲海岸线（复用统一天堑阻挡 + 岸线切向张量引导成滨海大道） */
    addSeaCoast(coastPts, side = 'south') {
      const feat = { id: `sea_${this._seq++}`, type: 'sea', side, coastPts, cx: 0, cy: 3000, radius: 1e6, poly: null };
      this.terrainVersion = (this.terrainVersion || 0) + 1;
      this.features.push(feat);
      return feat;
    }

    /** 添加简洁的滨海集散码头地块（仅突堤甲板+清晰功能分区色块+铭牌，无火车无货轮） */
    addPortPier(kind, cx, coastY, w, h, label) {
      const pier = {
        id: `port_${this._seq++}`,
        kind,
        x: cx,
        y: coastY + h * 0.44,
        landY: coastY - 16,
        w, h,
        label,
      };
      this.ports.push(pier);
      this.portPortals.push({ x: cx, y: coastY - 22, dx: 0, dy: -1, label });
      return pier;
    }

    _coastYAt(coastPts, x) {
      if (!coastPts || !coastPts.length) return 1320;
      if (x <= coastPts[0].x) return coastPts[0].y;
      if (x >= coastPts[coastPts.length - 1].x) return coastPts[coastPts.length - 1].y;
      for (let i = 0; i < coastPts.length - 1; i++) {
        if (x >= coastPts[i].x && x <= coastPts[i + 1].x) {
          const t = (x - coastPts[i].x) / ((coastPts[i + 1].x - coastPts[i].x) || 1);
          return coastPts[i].y + (coastPts[i + 1].y - coastPts[i].y) * t;
        }
      }
      return coastPts[0].y;
    }

    /** 预留：添加河流带地形 */
    addRiver(centerPts, halfWidth = 55) {
      const feat = { id: `river_${this._seq++}`, type: 'river', pts: centerPts, halfWidth, cx: 0, cy: 0, radius: 1e6, poly: null };
      this.terrainVersion = (this.terrainVersion || 0) + 1;
      this.features.push(feat);
      return feat;
    }

    /**
     * v8.9 在主城区域随机撒入零零碎碎、有机形状的沼泽、小湖与小山（早期为自然阻挡地貌，城市发展包围后自动升级为城市公园！）
     * @param {{x:number,y:number}} center - 主城中心坐标
     * @param {number} seed - 地图种子
     * @param {BayTerrainField|null} [bayField=null] - 可选底图地形（若激活则自动避开大海与大山）
     * @param {boolean} [isMedievalOnly=false] - 纯中世纪模式缩小分布半径
     */
    generateUrbanGreenFeatures(center, seed, bayField = null, isMedievalOnly = false, existingHubs = null) {
      // 先清除旧的城市绿化微地貌（保留核弹坑等其他地形）
      this.features = this.features.filter((f) => !f.urbanGreen);
      if (!this.urbanGreenEnabled) return 0;

      const cx0 = (center && center.x) || 0;
      const cy0 = (center && center.y) || 0;
      const rng = mulberry32((seed * 733 + this.urbanGreenSeedOffset * 9973 + 41) >>> 0);
      const targetCount = isMedievalOnly ? (4 + Math.floor(rng() * 3)) : (7 + Math.floor(rng() * 4)); // 7~10 处零散自然绿肺
      const minR = isMedievalOnly ? 260 : 480;
      const maxR = isMedievalOnly ? 1050 : 2550;
      const kinds = ['marsh', 'urban_lake', 'urban_hill'];
      const marshNames = ['🌿 翠苇湿地公园', '🌿 芦溪湿地公园', '🌿 鹭洲湿地公园', '🌿 荷塘湿地公园'];
      const lakeNames  = ['🏞 镜湖公园', '🏞 碧波湖公园', '🏞 柳岸湖公园', '🏞 玉潭公园'];
      const hillNames  = ['⛰ 翠屏山公园', '⛰ 望城山公园', '⛰ 青岚山公园', '⛰ 松涛山公园'];
      const counts = { marsh: 0, urban_lake: 0, urban_hill: 0 };

      let placed = 0;
      for (let attempt = 0; attempt < 160 && placed < targetCount; attempt++) {
        // 保证三种微地貌都有均衡出现
        const kind = placed < 3 ? kinds[placed] : kinds[Math.floor(rng() * kinds.length)];
        const ang = rng() * Math.PI * 2;
        const dist = minR + Math.pow(rng(), 0.78) * (maxR - minR);
        const fx = Math.round(cx0 + Math.cos(ang) * dist);
        const fy = Math.round(cy0 + Math.sin(ang) * dist);
        const rx = isMedievalOnly ? (65 + rng() * 55) : (95 + rng() * 115);
        const ry = rx * (0.62 + rng() * 0.58);
        const rad = Math.max(rx, ry);

        // 若启用海湾/大山地貌，确保微地貌落在干陆可建平原上，不与大海/大山重叠
        if (bayField && bayField.active) {
          if (bayField.isRoadBlocked(fx, fy, rad * 0.72)) continue;
        }
        // 不与已有微地貌、城镇核心或中世纪小村重叠（杜绝任何中心落在公园/湖泊/沼泽/小山上！）
        let overlap = false;
        for (const o of this.features) {
          if (Math.hypot(o.cx - fx, o.cy - fy) < (o.radius + rad) * 1.38 + 140) {
            overlap = true; break;
          }
        }
        if (!overlap && existingHubs && existingHubs.length) {
          for (const hb of existingHubs) {
            const minClear = hb.role === 'main' ? (rad + 360) : (rad + 240);
            if (Math.hypot(hb.x - fx, hb.y - fy) < minClear) { overlap = true; break; }
          }
        }
        if (overlap) continue;

        const fSeed = (seed * 31 + this.urbanGreenSeedOffset * 197 + placed * 89 + 17) >>> 0;
        const rot = rng() * Math.PI;
        const buildRotPoly = (scaleX, scaleY, sides, jitter, sOff) => {
          const r2 = mulberry32((fSeed + sOff) >>> 0);
          const pts = [];
          const cr = Math.cos(rot), sr = Math.sin(rot);
          for (let i = 0; i < sides; i++) {
            const a = (i / sides) * Math.PI * 2;
            const wave = 1
              + Math.sin(a * 2 + fSeed * 0.3) * jitter * 0.55
              + Math.cos(a * 3 - fSeed * 0.7) * jitter * 0.42
              + (r2() - 0.5) * jitter * 0.75;
            const lx = Math.cos(a) * rx * scaleX * wave;
            const ly = Math.sin(a) * ry * scaleY * wave;
            pts.push({ x: fx + lx * cr - ly * sr, y: fy + lx * sr + ly * cr });
          }
          return pts;
        };

        const jitter = kind === 'marsh' ? 0.34 : (kind === 'urban_lake' ? 0.28 : 0.24);
        const poly = buildRotPoly(1.0, 1.0, 18, jitter, 0);
        const parkPoly = buildRotPoly(1.22, 1.22, 18, jitter * 0.65, 11);
        const innerPoly = buildRotPoly(0.62, 0.62, 14, jitter * 0.85, 29);
        const peakPoly = kind === 'urban_hill' ? buildRotPoly(0.34, 0.34, 12, jitter * 0.7, 53) : null;

        // 为沼泽生成 2~3 个随机水洼，为公园生成树冠点缀
        const innerPools = [];
        if (kind === 'marsh') {
          const pCnt = 2 + (rng() < 0.55 ? 1 : 0);
          for (let p = 0; p < pCnt; p++) {
            const pa = (p / pCnt) * Math.PI * 2 + rng() * 1.1;
            const pd = rad * (0.18 + rng() * 0.24);
            innerPools.push({
              x: fx + Math.cos(pa) * pd,
              y: fy + Math.sin(pa) * pd,
              r: rad * (0.15 + rng() * 0.14),
            });
          }
        }
        const trees = [];
        const tCnt = 9 + Math.floor(rng() * 8);
        for (let t = 0; t < tCnt; t++) {
          const ta = rng() * Math.PI * 2;
          const tr = kind === 'urban_lake' ? (0.98 + rng() * 0.18) : (0.18 + rng() * 0.82);
          const cr = Math.cos(rot), sr = Math.sin(rot);
          const lx = Math.cos(ta) * rx * tr, ly = Math.sin(ta) * ry * tr;
          trees.push({
            x: fx + lx * cr - ly * sr,
            y: fy + lx * sr + ly * cr,
            r: 8 + rng() * 10,
            shade: rng(),
          });
        }

        const idxK = counts[kind]++;
        const wildLabel = kind === 'marsh' ? '沼泽湿地' : (kind === 'urban_lake' ? '自然小湖' : '丘陵小山');
        const parkLabel = kind === 'marsh'
          ? marshNames[idxK % marshNames.length]
          : (kind === 'urban_lake' ? lakeNames[idxK % lakeNames.length] : hillNames[idxK % hillNames.length]);

        this.terrainVersion = (this.terrainVersion || 0) + 1;
      this.features.push({
          id: `${kind}_${this._seq++}`,
          type: kind,
          urbanGreen: true,
          isPark: false,
          cx: fx, cy: fy,
          rx, ry, radius: rad,
          poly, parkPoly, innerPoly, peakPoly,
          innerPools, trees,
          wildLabel, parkLabel,
        });
        placed++;
      }
      return placed;
    }

    /**
     * 随着城市扩张包围自然沼泽/小湖/小山，自动将其改造升级为高颜值「城市公园」！
     */
    updateUrbanParks(sim) {
      if (!sim || sim.isMedieval || !this.features.length) return 0;
      // v9.12 快速早退：若所有城市绿地都已升级完毕则 O(1) 返回；未完成时每 2 个月复检一次！
      let pendingCount = 0;
      for (let i = 0; i < this.features.length; i++) {
        const f = this.features[i];
        if (f.urbanGreen && !f.isPark) pendingCount++;
      }
      if (pendingCount === 0) return 0;
      if (!sim._fastOneShot && (sim.totalMonths % 6) !== 0) return 0;
      const roads = sim.timedRoads || [];
      if (!roads.length) return 0;
      let converted = 0;
      for (let fi = 0; fi < this.features.length; fi++) {
        const f = this.features[fi];
        if (!f.urbanGreen || f.isPark) continue;
        const detectR = f.radius + 260;
        const detectR2 = detectR * detectR;
        let nearPts = 0;
        let quadMask = 0;
        for (let i = 0; i < roads.length; i++) {
          const pts = roads[i].pts;
          if (!pts || pts.length < 2) continue;
          // 快速粗筛：首尾中点距绿地超过 detectR + 900m 直接跳过整条路
          const p0 = pts[0], pm = pts[pts.length >> 1];
          const coarseR = detectR + 900;
          if (Math.abs(p0.x - f.cx) > coarseR && Math.abs(pm.x - f.cx) > coarseR) continue;
          if (Math.abs(p0.y - f.cy) > coarseR && Math.abs(pm.y - f.cy) > coarseR) continue;
          for (let k = 0; k < pts.length; k += 2) {
            const pt = pts[k];
            if (pt.birthT > 0.5) continue;
            const dx = pt.x - f.cx, dy = pt.y - f.cy;
            if (dx * dx + dy * dy <= detectR2) {
              nearPts++;
              const q = (dx >= 0 ? 1 : 0) | (dy >= 0 ? 2 : 0);
              quadMask |= (1 << q);
              if (nearPts >= 8 && ((quadMask & 1) + ((quadMask >> 1) & 1) + ((quadMask >> 2) & 1) + ((quadMask >> 3) & 1)) >= 2) {
                break;
              }
            }
          }
          const qCnt = (quadMask & 1) + ((quadMask >> 1) & 1) + ((quadMask >> 2) & 1) + ((quadMask >> 3) & 1);
          if (nearPts >= 8 && qCnt >= 2) {
            f.isPark = true;
            converted++;
            break;
          }
        }
      }
      return converted;
    }

    /**
     * 判断某点是否被永久地形天堑阻挡（湖泊、弹坑、山脉、未架桥河道均返回 true）。
     * 判断某点是否被永久地形天堑阻挡（湖泊、沼泽、小山、弹坑、山脉、未架桥河道均返回 true）。
     */
    /**
     * 仅检测离散永久地形要素（沼泽/城市小湖/城市小山/核弹坑/河湖），与海湾底图解耦，供高速与立交做古城级硬禁入保护！
     */
    isFeatureBlocked(x, y, pad = 0) {
      if (!this.features.length) return false;
      for (const f of this.features) {
        if (f.type === 'sea' && f.coastPts) {
          const cy = this._coastYAt(f.coastPts, x);
          if (f.side === 'south' && y > cy - pad) return true;
          if (f.side === 'north' && y < cy + pad) return true;
          continue;
        }
        if (f.type === 'river' && f.pts) {
          for (let i = 0; i < f.pts.length - 1; i++) {
            if (ptSegDist(x, y, f.pts[i].x, f.pts[i].y, f.pts[i + 1].x, f.pts[i + 1].y) < f.halfWidth + pad) return true;
          }
          continue;
        }
        const dCenter = Math.hypot(x - f.cx, y - f.cy);
        if (dCenter > f.radius * 1.38 + pad) continue;
        if (pointInPoly(x, y, f.poly)) return true;
        if (pad > 0) {
          const bd = polyBoundaryDist(x, y, f.poly);
          if (bd.dist < pad) return true;
        }
      }
      return false;
    }

    isRoadBlocked(x, y, pad = 0) {
      if (this.bayField && this.bayField.active && this.bayField.isRoadBlocked(x, y, pad)) return true;
      return this.isFeatureBlocked(x, y, pad);
    }

    /**
     * 仅采样离散微地貌（沼泽/小湖/小山/核弹坑）的小尺度边缘切向张量场：
     * 影响半径按自身尺寸自适应（130m~200m，比大湖/海湾更紧凑），让街道自然贴边绕园成环！
     */
    sampleFeatureBoundaryTensor(x, y) {
      if (!this.features.length) return null;
      let bestW = 0, bestTx = 1, bestTy = 0, bestKind = null;
      for (const f of this.features) {
        if (f.type === 'sea' && f.coastPts) {
          const influenceR = 230;
          const cy = this._coastYAt(f.coastPts, x);
          const dist = Math.abs(y - cy);
          if (dist < influenceR) {
            const cy2 = this._coastYAt(f.coastPts, x + 60);
            const dl = Math.hypot(60, cy2 - cy) || 1;
            const w = Math.pow(1 - dist / influenceR, 1.4) * 2.6;
            if (w > bestW) { bestW = w; bestTx = 60 / dl; bestTy = (cy2 - cy) / dl; bestKind = f.type; }
          }
          continue;
        }
        if (!f.poly) continue;
        // 城市微地貌（沼泽/小湖/小山）使用紧凑小尺度切向张量场（130m~200m），比大湖/海湾更精致
        const influenceR = f.urbanGreen ? Math.max(130, Math.min(200, f.radius * 1.15)) : 230;
        const dCenter = Math.hypot(x - f.cx, y - f.cy);
        if (dCenter > f.radius * 1.4 + influenceR) continue;
        const bd = polyBoundaryDist(x, y, f.poly);
        if (bd.dist < influenceR) {
          const peakW = f.urbanGreen ? 3.2 : 2.4;
          const w = Math.pow(1 - bd.dist / influenceR, 1.35) * peakW;
          if (w > bestW) {
            bestW = w;
            bestTx = bd.tx;
            bestTy = bd.ty;
            bestKind = f.urbanGreen ? 'urban_green' : f.type;
          }
        }
      }
      return bestW > 0.02 ? { weight: bestW, tx: bestTx, ty: bestTy, kind: bestKind } : null;
    }

    /**
     * 岸线/弹坑/微地貌边缘切向张量引导（兼顾大地形与微地貌）。
     */
    sampleBoundaryTensor(x, y) {
      const fb = this.sampleFeatureBoundaryTensor(x, y);
      if (fb) return fb;
      if (this.bayField && this.bayField.active) {
        return this.bayField.sampleBoundaryTensor(x, y);
      }
      return null;
    }

    /** 渲染全部永久地形（核弹坑天堑 / 湖泊 / 山脉 / 河流） */
    render(renderer) {
      if (this.bayField && this.bayField.active) this.bayField.render(renderer);
      if (!this.features.length && !(this.ports && this.ports.length)) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;
      for (const f of this.features) {
        if (f.type === 'sea' && f.coastPts && f.coastPts.length >= 2) {
          ctx.save();
          ctx.beginPath();
          f.coastPts.forEach((p, i) => {
            const sp = renderer.worldToScreen(p.x, p.y);
            if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
          });
          const lastSp = renderer.worldToScreen(f.coastPts[f.coastPts.length - 1].x, f.coastPts[f.coastPts.length - 1].y);
          const firstSp = renderer.worldToScreen(f.coastPts[0].x, f.coastPts[0].y);
          ctx.lineTo(lastSp.x, renderer.canvas.height + 240);
          ctx.lineTo(firstSp.x, renderer.canvas.height + 240);
          ctx.closePath();
          ctx.fillStyle = '#2d6a87';
          ctx.fill();

          ctx.beginPath();
          f.coastPts.forEach((p, i) => {
            const sp = renderer.worldToScreen(p.x, p.y + 38);
            if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
          });
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.24)';
          ctx.lineWidth = Math.max(4, 28 * z);
          ctx.stroke();

          ctx.beginPath();
          f.coastPts.forEach((p, i) => {
            const sp = renderer.worldToScreen(p.x, p.y);
            if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
          });
          ctx.strokeStyle = '#78664c';
          ctx.lineWidth = Math.max(3.0, 13 * z);
          ctx.stroke();
          ctx.strokeStyle = '#c2b399';
          ctx.lineWidth = Math.max(1.2, 4.5 * z);
          ctx.stroke();
          ctx.restore();
          continue;
        }
        if (!f.poly || f.poly.length < 3) continue;
        ctx.save();
        if (f.type === 'crater') {
          // 1. 冲击波外环焦黑辐射痕（淡灰棕外晕）
          if (f.blastR) {
            const spC = renderer.worldToScreen(f.cx, f.cy);
            ctx.beginPath();
            ctx.arc(spC.x, spC.y, Math.max(12, f.blastR * z), 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(41, 37, 36, 0.14)';
            ctx.fill();
          }
          // 2. 弹坑外缘隆起岩土唇边（天堑边界）
          ctx.beginPath();
          f.poly.forEach((p, i) => {
            const sp = renderer.worldToScreen(p.x, p.y);
            if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
          });
          ctx.closePath();
          ctx.fillStyle = '#3b3733';
          ctx.fill();
          ctx.strokeStyle = '#78716c';
          ctx.lineWidth = Math.max(2.0, 6.0 * z);
          ctx.stroke();

          // 3. 弹坑深渊中心积水坑（与湖泊同源的不可逾越天堑视觉）
          if (f.innerPoly && f.innerPoly.length >= 3) {
            ctx.beginPath();
            f.innerPoly.forEach((p, i) => {
              const sp = renderer.worldToScreen(p.x, p.y);
              if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
            });
            ctx.closePath();
            ctx.fillStyle = '#1e3a4c';
            ctx.fill();
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = Math.max(1.0, 2.0 * z);
            ctx.stroke();
          }
          // 4. 弹坑标签
          const spC = renderer.worldToScreen(f.cx, f.cy);
          ctx.font = '700 10.5px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#fef08a';
          ctx.fillText('☢ 核弹坑(天堑)', spC.x, spC.y);
        } else if (f.type === 'lake') {
          ctx.beginPath();
          f.poly.forEach((p, i) => {
            const sp = renderer.worldToScreen(p.x, p.y);
            if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
          });
          ctx.closePath();
          ctx.fillStyle = '#38bdf8';
          ctx.fill();
          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = Math.max(1.5, 4 * z);
          ctx.stroke();
        } else if (f.type === 'marsh' || f.type === 'urban_lake' || f.type === 'urban_hill') {
          const drawPolyPath = (polyPts) => {
            ctx.beginPath();
            polyPts.forEach((p, i) => {
              const sp = renderer.worldToScreen(p.x, p.y);
              if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
            });
            ctx.closePath();
          };
          // 1. 升级为城市公园后，外圈长出整洁翠绿的公园草坪与环园步道！
          if (f.isPark && f.parkPoly) {
            drawPolyPath(f.parkPoly);
            ctx.fillStyle = 'rgba(116, 198, 96, 0.86)';
            ctx.fill();
            ctx.strokeStyle = '#e7e1d1';
            ctx.lineWidth = Math.max(1.4, 5.5 * z);
            ctx.setLineDash([Math.max(3, 10 * z), Math.max(2, 6 * z)]);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          // 2. 主体微地貌填充
          drawPolyPath(f.poly);
          if (f.type === 'marsh') {
            ctx.fillStyle = f.isPark ? '#67b97b' : '#739168';
            ctx.fill();
            ctx.strokeStyle = f.isPark ? '#3c8c58' : '#536e4b';
            ctx.lineWidth = Math.max(1.1, 3.0 * z);
            ctx.stroke();
            // 沼泽内零散浅水洼
            for (const pl of (f.innerPools || [])) {
              const spP = renderer.worldToScreen(pl.x, pl.y);
              ctx.beginPath();
              ctx.ellipse(spP.x, spP.y, Math.max(2, pl.r * z), Math.max(1.5, pl.r * 0.72 * z), 0.3, 0, Math.PI * 2);
              ctx.fillStyle = f.isPark ? 'rgba(56, 189, 248, 0.78)' : 'rgba(72, 134, 146, 0.72)';
              ctx.fill();
            }
          } else if (f.type === 'urban_lake') {
            ctx.fillStyle = f.isPark ? '#5cc2ee' : '#6cb6d9';
            ctx.fill();
            ctx.strokeStyle = f.isPark ? '#2989b8' : '#4a8eb0';
            ctx.lineWidth = Math.max(1.3, 3.5 * z);
            ctx.stroke();
            if (f.innerPoly) {
              drawPolyPath(f.innerPoly);
              ctx.fillStyle = f.isPark ? 'rgba(125, 211, 252, 0.38)' : 'rgba(147, 197, 253, 0.25)';
              ctx.fill();
            }
          } else if (f.type === 'urban_hill') {
            ctx.fillStyle = f.isPark ? '#65b357' : '#b7a872';
            ctx.fill();
            ctx.strokeStyle = f.isPark ? '#3f8a39' : '#8f7d4e';
            ctx.lineWidth = Math.max(1.2, 3.2 * z);
            ctx.stroke();
            if (f.innerPoly) {
              drawPolyPath(f.innerPoly);
              ctx.fillStyle = f.isPark ? '#509c46' : '#a18f5c';
              ctx.fill();
            }
            if (f.peakPoly) {
              drawPolyPath(f.peakPoly);
              ctx.fillStyle = f.isPark ? '#3e8438' : '#8c7849';
              ctx.fill();
            }
          }
          // 3. 树冠点缀（升级公园后更丰茂翠绿）
          if (f.trees && z >= 0.08) {
            for (const tr of f.trees) {
              if (!f.isPark && f.type === 'urban_lake') continue;
              const spT = renderer.worldToScreen(tr.x, tr.y);
              const radPx = Math.max(1.4, tr.r * z * (f.isPark ? 1.15 : 0.85));
              ctx.beginPath();
              ctx.arc(spT.x, spT.y, radPx, 0, Math.PI * 2);
              ctx.fillStyle = f.isPark
                ? (tr.shade > 0.5 ? 'rgba(34, 122, 58, 0.82)' : 'rgba(52, 152, 74, 0.82)')
                : 'rgba(74, 114, 62, 0.58)';
              ctx.fill();
            }
          }
          // 4. 公园铭牌（仅升级为公园后且缩放足够清晰时显示，保持地图清爽）
          if (f.isPark && z >= 0.13) {
            const spC = renderer.worldToScreen(f.cx, f.cy);
            ctx.font = '700 10px system-ui, sans-serif';
            const tw = ctx.measureText(f.parkLabel).width + 10;
            ctx.fillStyle = 'rgba(20, 83, 45, 0.86)';
            ctx.fillRect(spC.x - tw * 0.5, spC.y - 8, tw, 16);
            ctx.strokeStyle = 'rgba(134, 239, 172, 0.85)';
            ctx.lineWidth = 1;
            ctx.strokeRect(spC.x - tw * 0.5, spC.y - 8, tw, 16);
            ctx.fillStyle = '#f0fdf4';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(f.parkLabel, spC.x, spC.y);
          }
        }
        ctx.restore();
      }
      // 绘制简洁的货运/客运集散码头突堤地块（纯净规划风格，无火车无货轮）
      for (const pt of (this.ports || [])) {
        const sp = renderer.worldToScreen(pt.x, pt.y);
        const wPx = pt.w * z, hPx = pt.h * z;
        const isCargo = pt.kind === 'cargo_port';
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.fillStyle = isCargo ? '#9ca3af' : '#cbd5e1';
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = Math.max(1.4, 3.6 * z);
        ctx.fillRect(-wPx * 0.5, -hPx * 0.5, wPx, hPx);
        ctx.strokeRect(-wPx * 0.5, -hPx * 0.5, wPx, hPx);
        if (isCargo) {
          // 货运集散码头：简洁岸边作业带（红线标识）+ 堆场规划区块
          ctx.strokeStyle = '#dc2626';
          ctx.lineWidth = Math.max(1.8, 4.5 * z);
          ctx.beginPath();
          ctx.moveTo(-wPx * 0.44, -hPx * 0.42);
          ctx.lineTo(-wPx * 0.44, hPx * 0.42);
          ctx.stroke();
          ctx.fillStyle = 'rgba(245, 158, 11, 0.32)';
          ctx.strokeStyle = '#d97706';
          ctx.lineWidth = Math.max(1.0, 2.0 * z);
          ctx.fillRect(-wPx * 0.28, -hPx * 0.34, wPx * 0.64, hPx * 0.68);
          ctx.strokeRect(-wPx * 0.28, -hPx * 0.34, wPx * 0.64, hPx * 0.68);
        } else {
          // 客运集散码头：简洁蓝色客运站房地块
          ctx.fillStyle = 'rgba(14, 165, 233, 0.35)';
          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = Math.max(1.0, 2.0 * z);
          ctx.fillRect(-wPx * 0.32, -hPx * 0.32, wPx * 0.64, hPx * 0.54);
          ctx.strokeRect(-wPx * 0.32, -hPx * 0.32, wPx * 0.64, hPx * 0.54);
        }
        ctx.restore();

        // 码头铭牌
        ctx.save();
        ctx.font = '700 10.5px system-ui, sans-serif';
        const tw = ctx.measureText(pt.label).width + 12;
        const by = sp.y - hPx * 0.5 - 12;
        ctx.fillStyle = isCargo ? 'rgba(153, 27, 27, 0.92)' : 'rgba(3, 105, 161, 0.92)';
        ctx.fillRect(sp.x - tw * 0.5, by - 9, tw, 18);
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.1;
        ctx.strokeRect(sp.x - tw * 0.5, by - 9, tw, 18);
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pt.label, sp.x, by);
        ctx.restore();
      }
    }
  }

  window.TerrainManager = TerrainManager;
})();
