/**
 * @file planning/urban_warfare_lab.js
 * @description 细粒度城市攻防、动态战线与区域据点划分实验引擎（UrbanWarfareManager · v9.28.0）。
 * 融合四大经典战棋/军演范式（比《钢铁雄心4》省级战线更细粒度，专为 10km 级城市路网设计）：
 * 1) US Army FM 3-06 / ATP 3-06 城市作战要点：自动从实时城市中提取主城核、CBD、工业总枢纽、火车站、深水港与外围资源镇作为战略据点；
 * 2) Company of Heroes 战区控制与断补图：基于 Voronoi 划分城市战术防区与邻接图，BFS 判定补给连通性，孤立据点触发「被围断补」减益；
 * 3) Steel Division 2 动态连续战线 + Game AI Pro Ch.30 战术影响力场：在 80×80 网格计算 I_def - I_atk 影响力差值场，
 *    经 Marching Squares 等值线实时提取平滑连续动态战线（零马赛克锯齿）；
 * 4) 城市巷战与工事机制：高密街区自带巷战掩体加成，守军驻防自动堆叠工事度，与 CityEventBus（WARTIME / PEACE）原生联动。
 * @version 9.28.0
 */
(function () {
  class UrbanWarfareManager {
    constructor(field) {
      this.field = field;
      this.active = false;
      this.showOverlay = true;
      this.strongpoints = []; // { id, key, label, kind, x, y, owner:'def'|'atk', capture:1.0, fortBonus, isSupplyHub, supplied, neighbors:[], garrison:number }
      this.units = [];        // { id, side:'def'|'atk', type:'infantry'|'armor'|'garrison', x, y, vx, vy, hp, maxHp, strength, entrench, targetSpId, inCombat, supplied }
      this.frontlineSegs = [];// [ { ax, ay, bx, by } ] Marching Squares 实时提取的连续动态战线
      this.sectorGrid = null; // Int16Array (80*80) 每个格归属的 strongpoint 索引
      this.inflGrid = null;   // Float32Array (80*80) >0 守军控制, <0 攻军控制
      this.gridDim = 80;
      this.gridHalf = 5600;
      this.cellM = (this.gridHalf * 2) / this.gridDim;
      this.tickCount = 0;
      this.stats = { defSectors: 0, atkSectors: 0, encircledDef: 0, defStrength: 0, atkStrength: 0, activeClashes: 0 };
      this._nextId = 980000;
    }

    clear() {
      this.active = false;
      this.strongpoints = [];
      this.units = [];
      this.frontlineSegs = [];
      this.sectorGrid = null;
      this.inflGrid = null;
      this.tickCount = 0;
      this.stats = { defSectors: 0, atkSectors: 0, encircledDef: 0, defStrength: 0, atkStrength: 0, activeClashes: 0 };
    }

    _cellToWorld(gx, gy) {
      const half = this.gridHalf, cell = this.cellM;
      return { x: -half + (gx + 0.5) * cell, y: -half + (gy + 0.5) * cell };
    }

    _isWater(x, y) {
      const bf = this.field && this.field.terrain && this.field.terrain.bayField;
      if (!bf || !bf.active || !bf._toIdx) return false;
      const bi = bf._toIdx(x, y);
      return bi >= 0 && bf.waterMask && bf.waterMask[bi] >= 1;
    }

    /**
     * 1. 自动从当前城市提取战略据点（主城核/CBD/天河工业中心/火车站枢纽/深水港/外围资源镇），零硬编码坐标。
     */
    _extractStrongpoints(sim) {
      const list = [];
      const addSp = (key, label, kind, x, y, fortBonus, isSupplyHub) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        // 去重：距离 520m 内合并为同一战术防区核心（高价值优先保留）
        if (list.some((o) => Math.hypot(o.x - x, o.y - y) < 520)) return;
        list.push({
          id: this._nextId++,
          idx: list.length,
          key, label, kind, x, y,
          owner: 'def',
          capture: 1.0, // +1.0 = 守军稳固控制, -1.0 = 攻军完全占领
          fortBonus,
          isSupplyHub: Boolean(isSupplyHub),
          supplied: true,
          neighbors: [],
        });
      };

      const mainHub = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      addSp('hq_main', '🏛 主城指挥中枢', 'hq', mainHub.x, mainHub.y, 1.65, true);

      // 一级/二级副中心（高新CBD、天河工业中心等）
      for (const sc of (sim.subcenters || [])) {
        const isL1 = sc.level === 1;
        const lbl = String(sc.label || (isL1 ? '一级新区据点' : '商业副中心')).replace(/（.*?）/g, '');
        addSp(`sc_${sc.id || list.length}`, lbl, isL1 ? 'district_hub' : 'subcenter', sc.x, sc.y, isL1 ? 1.50 : 1.32, isL1);
      }

      // 铁路交通枢纽与深水集装箱主港（关键补给与交通咽喉）
      if (sim.railNet && sim.railNet.stations) {
        for (const st of sim.railNet.stations) {
          if (st.kind === 'small_town_station') continue;
          addSp(`rail_${st.key}`, st.label, 'rail_hub', st.x, st.y, 1.45, true);
        }
      }
      if (sim.maritimeNet && sim.maritimeNet.ports) {
        for (const pt of sim.maritimeNet.ports) {
          addSp(`port_${pt.key}`, pt.label, 'port_hub', pt.x, pt.y, 1.38, pt.kind === 'container_hub');
        }
      }

      // 外围资源小镇与工业区（外围防线据点）
      const hubs = this.field.hubs || [];
      for (let i = 1; i < hubs.length; i++) {
        const h = hubs[i];
        const lbl = String(h.label || `外围据点${i}`).trim();
        if (!lbl) continue;
        addSp(`hub_${i}`, lbl, 'outer_town', h.x, h.y, 1.25, false);
      }

      // 若地图较空，在主城外围补充 4 个城郊防线高地据点确保 Voronoi 防区丰满
      if (list.length < 6) {
        for (let a = 0; a < 4; a++) {
          const ang = a * Math.PI * 0.5 + 0.4;
          const x = mainHub.x + Math.cos(ang) * 2100;
          const y = mainHub.y + Math.sin(ang) * 2100;
          if (!this._isWater(x, y)) addSp(`suburb_${a}`, `🛡 城郊防线${a + 1}号高地`, 'outer_town', x, y, 1.22, false);
        }
      }
      this.strongpoints = list;
    }

    /**
     * 2. 构建 Voronoi 城市战术防区网格（80×80）并自动提取防区邻接图（Company of Heroes 补给链基础）。
     */
    _buildVoronoiSectors() {
      const dim = this.gridDim, n = dim * dim;
      this.sectorGrid = new Int16Array(n);
      this.sectorGrid.fill(-1);
      const sps = this.strongpoints;
      if (!sps.length) return;

      const adjSets = sps.map(() => new Set());
      for (let gy = 0; gy < dim; gy++) {
        for (let gx = 0; gx < dim; gx++) {
          const idx = gy * dim + gx;
          const wp = this._cellToWorld(gx, gy);
          if (this._isWater(wp.x, wp.y)) continue; // 纯海域不划入陆地防区
          let bestI = -1, bestD2 = Infinity;
          for (let i = 0; i < sps.length; i++) {
            const dx = wp.x - sps[i].x, dy = wp.y - sps[i].y;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2) { bestD2 = d2; bestI = i; }
          }
          // 仅限距最近据点 2400m 内划入战区防区，避免无限铺满荒野
          if (bestI >= 0 && bestD2 <= 2400 * 2400) {
            this.sectorGrid[idx] = bestI;
          }
        }
      }

      // 扫描相邻格构建防区邻接图（陆地共享边界即互为邻接防区）
      for (let gy = 0; gy < dim - 1; gy++) {
        for (let gx = 0; gx < dim - 1; gx++) {
          const a = this.sectorGrid[gy * dim + gx];
          if (a < 0) continue;
          const b = this.sectorGrid[gy * dim + gx + 1];
          const c = this.sectorGrid[(gy + 1) * dim + gx];
          if (b >= 0 && b !== a) { adjSets[a].add(b); adjSets[b].add(a); }
          if (c >= 0 && c !== a) { adjSets[a].add(c); adjSets[c].add(a); }
        }
      }
      // 跨海峡/孤立据点补连最近 2 座据点作为跨桥/渡海攻防通道
      for (let i = 0; i < sps.length; i++) {
        if (adjSets[i].size < 2) {
          const sorted = sps.map((o, j) => ({ j, d: Math.hypot(o.x - sps[i].x, o.y - sps[i].y) }))
            .filter((x) => x.j !== i).sort((x, y) => x.d - y.d);
          for (let k = 0; k < Math.min(2, sorted.length); k++) {
            adjSets[i].add(sorted[k].j);
            adjSets[sorted[k].j].add(i);
          }
        }
        sps[i].neighbors = Array.from(adjSets[i]);
      }
    }

    /**
     * 启动一次完整的城市攻防演习（自动在各据点布防守军，并在最远 2 座外围据点方向展开攻军集群）。
     */
    startSiegeExperiment(sim) {
      if (!sim) return;
      this.clear();
      this.active = true;
      this.showOverlay = true;
      this._extractStrongpoints(sim);
      this._buildVoronoiSectors();

      const sps = this.strongpoints;
      if (sps.length < 2) return;

      // 选出距主城最远的 2 座外围据点作为攻军初始突破口（红方桥头堡）
      const hq = sps[0];
      const byDist = sps.slice(1).sort((a, b) => Math.hypot(b.x - hq.x, b.y - hq.y) - Math.hypot(a.x - hq.x, a.y - hq.y));
      const atkStarts = byDist.slice(0, Math.min(2, byDist.length));

      for (const sp of atkStarts) {
        sp.owner = 'atk';
        sp.capture = -1.0;
        // 每处突破口部署 3 支攻军突击集群（装甲先导 + 步兵纵队）
        for (let k = 0; k < 3; k++) {
          const ang = (k / 3) * Math.PI * 2;
          this.units.push({
            id: this._nextId++,
            side: 'atk',
            type: k === 0 ? 'armor' : 'infantry',
            x: sp.x + Math.cos(ang) * 140,
            y: sp.y + Math.sin(ang) * 140,
            hp: 100, maxHp: 100,
            strength: k === 0 ? 1.35 : 1.0,
            entrench: 0.0,
            targetSpId: null,
            inCombat: false,
            supplied: true,
          });
        }
      }

      // 其余据点部署守军驻防师/营（主城与大枢纽多部署守军，初始具备中等工事度）
      for (const sp of sps) {
        if (sp.owner !== 'def') continue;
        const cnt = sp.kind === 'hq' ? 3 : (sp.kind === 'district_hub' || sp.kind === 'rail_hub' ? 2 : 1);
        for (let k = 0; k < cnt; k++) {
          const ang = (k / Math.max(1, cnt)) * Math.PI * 2 + 0.5;
          this.units.push({
            id: this._nextId++,
            side: 'def',
            type: sp.kind === 'hq' && k === 0 ? 'armor' : 'garrison',
            x: sp.x + Math.cos(ang) * 110,
            y: sp.y + Math.sin(ang) * 110,
            hp: 100, maxHp: 100,
            strength: sp.kind === 'hq' ? 1.25 : 1.0,
            entrench: 0.35, // 预设城市工事
            targetSpId: sp.id,
            inCombat: false,
            supplied: true,
          });
        }
      }

      // 联动 CityEventBus 进入战时状态（如存在）
      if (window.CityEventBus && window.CityEventBus.setWarState) {
        window.CityEventBus.setWarState('WARTIME');
      }

      this._updateSupplyGraph();
      this._recomputeInfluenceAndFrontline();
    }

    stopSiegeExperiment() {
      this.clear();
      if (window.CityEventBus && window.CityEventBus.setWarState) {
        window.CityEventBus.setWarState('PEACE');
      }
    }

    reinforceSide(side) {
      if (!this.active || !this.strongpoints.length) return 0;
      const owned = this.strongpoints.filter((s) => s.owner === side && (side === 'atk' || s.supplied));
      const pool = owned.length ? owned : this.strongpoints.filter((s) => s.owner === side);
      if (!pool.length) return 0;
      let added = 0;
      for (let i = 0; i < Math.min(2, pool.length); i++) {
        const sp = pool[i];
        const ang = Math.random() * Math.PI * 2;
        this.units.push({
          id: this._nextId++,
          side,
          type: i === 0 ? 'armor' : 'infantry',
          x: sp.x + Math.cos(ang) * 120,
          y: sp.y + Math.sin(ang) * 120,
          hp: 100, maxHp: 100,
          strength: i === 0 ? 1.3 : 1.0,
          entrench: side === 'def' ? 0.2 : 0,
          targetSpId: sp.id,
          inCombat: false,
          supplied: true,
        });
        added++;
      }
      this._recomputeInfluenceAndFrontline();
      return added;
    }

    /**
     * Company of Heroes 风格防区补给链 BFS：从己方补给枢纽出发，凡无法经己方连续防区连通者标为「被围断补」！
     */
    _updateSupplyGraph() {
      const sps = this.strongpoints;
      for (const sp of sps) sp.supplied = false;
      const q = [];
      for (let i = 0; i < sps.length; i++) {
        if (sps[i].owner === 'def' && sps[i].isSupplyHub) {
          sps[i].supplied = true;
          q.push(i);
        }
      }
      // 攻军以最外围据点为后方补给源
      for (let i = 0; i < sps.length; i++) {
        if (sps[i].owner === 'atk' && sps[i].kind === 'outer_town') {
          sps[i].supplied = true;
          q.push(i);
        }
      }
      while (q.length > 0) {
        const u = q.shift();
        const side = sps[u].owner;
        for (const v of sps[u].neighbors) {
          if (!sps[v].supplied && sps[v].owner === side) {
            sps[v].supplied = true;
            q.push(v);
          }
        }
      }
    }

    /**
     * Steel Division 2 连续动态战线：
     * 1) 在 80×80 网格累加守军(+)/攻军(-)高斯影响力场；
     * 2) 用 Marching Squares 提取 F(x, y) = 0 的连续等值线段，自然弯曲包抄并实时响应战局推进！
     */
    _recomputeInfluenceAndFrontline() {
      const dim = this.gridDim, n = dim * dim;
      if (!this.inflGrid) this.inflGrid = new Float32Array(n);
      const grid = this.inflGrid;
      grid.fill(0);

      const sources = [];
      for (const sp of this.strongpoints) {
        const sign = sp.owner === 'def' ? 1 : -1;
        sources.push({ x: sp.x, y: sp.y, w: sign * 1.15 * (sp.supplied ? 1.0 : 0.55), r: 1050 });
      }
      for (const u of this.units) {
        if (u.hp <= 0) continue;
        const sign = u.side === 'def' ? 1 : -1;
        const w = sign * u.strength * (u.hp / u.maxHp) * (u.supplied ? 1.35 : 0.75);
        sources.push({ x: u.x, y: u.y, w, r: 780 });
      }

      for (let gy = 0; gy < dim; gy++) {
        for (let gx = 0; gx < dim; gx++) {
          const idx = gy * dim + gx;
          if (this.sectorGrid && this.sectorGrid[idx] < 0) continue;
          const wp = this._cellToWorld(gx, gy);
          let val = 0;
          for (let s = 0; s < sources.length; s++) {
            const src = sources[s];
            const dx = wp.x - src.x, dy = wp.y - src.y;
            const d2 = dx * dx + dy * dy;
            const r2 = src.r * src.r;
            if (d2 > r2 * 4.5) continue;
            val += src.w * Math.exp(-d2 / (r2 * 0.85));
          }
          grid[idx] = val;
        }
      }

      // Marching Squares 提取 F = 0 连续战线等值线
      const segs = [];
      const interp = (a, b, va, vb) => {
        const t = Math.max(0.05, Math.min(0.95, va / (va - vb || 1e-6)));
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      };
      for (let gy = 0; gy < dim - 1; gy++) {
        for (let gx = 0; gx < dim - 1; gx++) {
          const i00 = gy * dim + gx, i10 = i00 + 1, i01 = i00 + dim, i11 = i01 + 1;
          if (this.sectorGrid && (this.sectorGrid[i00] < 0 || this.sectorGrid[i10] < 0 || this.sectorGrid[i01] < 0 || this.sectorGrid[i11] < 0)) continue;
          const v00 = grid[i00], v10 = grid[i10], v11 = grid[i11], v01 = grid[i01];
          const mask = (v00 > 0 ? 1 : 0) | (v10 > 0 ? 2 : 0) | (v11 > 0 ? 4 : 0) | (v01 > 0 ? 8 : 0);
          if (mask === 0 || mask === 15) continue;

          const p00 = this._cellToWorld(gx, gy);
          const p10 = this._cellToWorld(gx + 1, gy);
          const p11 = this._cellToWorld(gx + 1, gy + 1);
          const p01 = this._cellToWorld(gx, gy + 1);

          const pts = [];
          if ((v00 > 0) !== (v10 > 0)) pts.push(interp(p00, p10, v00, v10));
          if ((v10 > 0) !== (v11 > 0)) pts.push(interp(p10, p11, v10, v11));
          if ((v11 > 0) !== (v01 > 0)) pts.push(interp(p11, p01, v11, v01));
          if ((v01 > 0) !== (v00 > 0)) pts.push(interp(p01, p00, v01, v00));

          if (pts.length >= 2) {
            segs.push({ ax: pts[0].x, ay: pts[0].y, bx: pts[1].x, by: pts[1].y });
            if (pts.length === 4) segs.push({ ax: pts[2].x, ay: pts[2].y, bx: pts[3].x, by: pts[3].y });
          }
        }
      }
      this.frontlineSegs = segs;

      // 统计实时战局态势
      let defS = 0, atkS = 0, enc = 0, defStr = 0, atkStr = 0, clashes = 0;
      for (const sp of this.strongpoints) {
        if (sp.owner === 'def') { defS++; if (!sp.supplied) enc++; } else atkS++;
      }
      for (const u of this.units) {
        if (u.hp <= 0) continue;
        if (u.side === 'def') defStr += u.hp; else atkStr += u.hp;
        if (u.inCombat) clashes++;
      }
      this.stats = { defSectors: defS, atkSectors: atkS, encircledDef: enc, defStrength: Math.round(defStr), atkStrength: Math.round(atkStr), activeClashes: Math.floor(clashes / 2) };
    }

    /**
     * 推进一回合城市攻防（部队机动 + 城市巷战/工事交火 + 据点夺取 + 补给重算 + 动态战线刷新）。
     */
    stepCombatTick(sim) {
      if (!this.active || !this.strongpoints.length) return;
      this.tickCount++;
      const sps = this.strongpoints;

      // 1. 更新部队补给状态与目标分配
      for (const u of this.units) {
        if (u.hp <= 0) continue;
        u.inCombat = false;
        // 查所在据点是否断补
        let nearSp = sps[0], bestD = Infinity;
        for (const sp of sps) {
          const d = Math.hypot(sp.x - u.x, sp.y - u.y);
          if (d < bestD) { bestD = d; nearSp = sp; }
        }
        u.supplied = nearSp ? (nearSp.owner === u.side ? nearSp.supplied : false) : true;

        // 寻找最近的敌方部队或敌方据点
        let nearEnemy = null, eDist = Infinity;
        for (const o of this.units) {
          if (o.hp <= 0 || o.side === u.side) continue;
          const d = Math.hypot(o.x - u.x, o.y - u.y);
          if (d < eDist) { eDist = d; nearEnemy = o; }
        }

        // 交火射程 420m 内展开巷战消耗（含城区密度掩体 + 工事加成 + 断补惩罚）
        if (nearEnemy && eDist <= 420) {
          u.inCombat = true;
          const dens = this.field.urbanDensity ? this.field.urbanDensity(u.x, u.y) : 0.2;
          const cover = 1.0 + dens * 0.55 + (u.side === 'def' ? u.entrench * 0.55 : 0);
          const supplyMul = u.supplied ? 1.0 : 0.55;
          const dmg = (7.5 * u.strength * supplyMul) / Math.max(0.8, cover);
          nearEnemy.hp = Math.max(0, nearEnemy.hp - dmg);
          u.entrench = Math.max(0, u.entrench - 0.04);
        } else {
          // 非交火状态：攻军向最近敌方据点推进；守军向受威胁前线据点驰援并堆叠工事
          let target = null;
          if (u.side === 'atk') {
            let bestT = Infinity;
            for (const sp of sps) {
              if (sp.owner === 'def') {
                const d = Math.hypot(sp.x - u.x, sp.y - u.y);
                if (d < bestT) { bestT = d; target = sp; }
              }
            }
          } else {
            // 守军优先保卫与敌方邻接的前线据点
            let bestScore = -1e9;
            for (const sp of sps) {
              if (sp.owner !== 'def') continue;
              const isFront = sp.neighbors.some((ni) => sps[ni].owner === 'atk');
              const d = Math.hypot(sp.x - u.x, sp.y - u.y);
              const sc = (isFront ? 1200 : 0) + (sp.kind === 'hq' ? 400 : 0) - d;
              if (sc > bestScore) { bestScore = sc; target = sp; }
            }
          }
          if (target) {
            const dx = target.x - u.x, dy = target.y - u.y;
            const d = Math.hypot(dx, dy);
            if (d > 95) {
              const speed = (u.type === 'armor' ? 145 : 95) * (u.supplied ? 1.0 : 0.55);
              const nx = u.x + (dx / d) * Math.min(speed, d - 60);
              const ny = u.y + (dy / d) * Math.min(speed, d - 60);
              if (!this._isWater(nx, ny)) { u.x = nx; u.y = ny; }
              u.entrench = Math.max(0, u.entrench - 0.06);
            } else if (u.side === 'def') {
              u.entrench = Math.min(1.0, u.entrench + 0.08);
            }
          }
        }
      }

      // 2. 清理阵亡部队 & 据点控制权争夺（半径 380m 内兵力压制推进占领条）
      this.units = this.units.filter((u) => u.hp > 0);
      for (const sp of sps) {
        let defP = 0, atkP = 0;
        for (const u of this.units) {
          if (Math.hypot(u.x - sp.x, u.y - sp.y) <= 380) {
            if (u.side === 'def') defP += u.strength * (u.hp / 100);
            else atkP += u.strength * (u.hp / 100);
          }
        }
        if (atkP > defP * 1.15) {
          sp.capture = Math.max(-1.0, sp.capture - 0.28 / sp.fortBonus);
          if (sp.capture <= -0.95) sp.owner = 'atk';
        } else if (defP > atkP * 1.15) {
          sp.capture = Math.min(1.0, sp.capture + 0.26);
          if (sp.capture >= 0.95) sp.owner = 'def';
        }
      }

      // 3. 重算补给连通性 + 动态战线
      this._updateSupplyGraph();
      this._recomputeInfluenceAndFrontline();
    }

    /**
     * 渲染细粒度城市攻防图层：
     * - 半透明红/蓝控制区底色 + Voronoi 战术防区边界虚线；
     * - 发光连续动态战线（Steel Division 2 风格双色高对比战线）；
     * - 战略据点盾牌/占领进度环/断补警告 + 守军/攻军北约军标（步兵叉/装甲椭圆）与交火闪烁。
     */
    render(renderer) {
      if (!this.active || !this.showOverlay || !this.strongpoints.length) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;

      // 1. 渲染半透明红/蓝控制区与 Voronoi 防区边界
      if (this.sectorGrid && this.inflGrid) {
        const dim = this.gridDim;
        const cellPx = Math.max(2, this.cellM * z + 0.8);
        ctx.save();
        for (let gy = 0; gy < dim; gy++) {
          for (let gx = 0; gx < dim; gx++) {
            const idx = gy * dim + gx;
            const sIdx = this.sectorGrid[idx];
            if (sIdx < 0) continue;
            const val = this.inflGrid[idx];
            if (Math.abs(val) < 0.02) continue;
            const wp = this._cellToWorld(gx, gy);
            const sp = renderer.worldToScreen(wp.x, wp.y);
            ctx.fillStyle = val > 0 ? 'rgba(37, 99, 235, 0.14)' : 'rgba(220, 38, 38, 0.16)';
            ctx.fillRect(sp.x - cellPx * 0.5, sp.y - cellPx * 0.5, cellPx, cellPx);
          }
        }
        // 防区邻接补给链虚线
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
        ctx.lineWidth = 1.1;
        ctx.setLineDash([4, 5]);
        for (let i = 0; i < this.strongpoints.length; i++) {
          const a = this.strongpoints[i];
          const pa = renderer.worldToScreen(a.x, a.y);
          for (const j of a.neighbors) {
            if (j <= i) continue;
            const b = this.strongpoints[j];
            const pb = renderer.worldToScreen(b.x, b.y);
            ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
          }
        }
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 2. 渲染 Marching Squares 连续动态战线（红蓝双边发光主战线！）
      if (this.frontlineSegs.length > 0) {
        ctx.save();
        ctx.lineCap = 'round';
        // 外发光底层
        ctx.beginPath();
        for (const s of this.frontlineSegs) {
          const a = renderer.worldToScreen(s.ax, s.ay), b = renderer.worldToScreen(s.bx, s.by);
          ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        }
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
        ctx.lineWidth = Math.max(4.5, 10 * z);
        ctx.stroke();

        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = Math.max(1.8, 3.6 * z);
        ctx.stroke();
        ctx.restore();
      }

      // 3. 渲染战略据点（控制圈 + 断补警戒 + 名称标牌）
      for (const sp of this.strongpoints) {
        const p = renderer.worldToScreen(sp.x, sp.y);
        const r = Math.max(9, (sp.kind === 'hq' ? 24 : 16) * Math.sqrt(z / 0.12));
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = sp.owner === 'def' ? 'rgba(29, 78, 216, 0.86)' : 'rgba(185, 28, 28, 0.86)';
        ctx.fill();
        ctx.strokeStyle = !sp.supplied ? '#f59e0b' : '#f8fafc';
        ctx.lineWidth = !sp.supplied ? 2.8 : 1.8;
        ctx.stroke();

        // 若被围断补，画外圈琥珀警戒虚线环
        if (!sp.supplied) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2);
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.0;
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }

      // 4. 渲染守军（蓝）与攻军（红）北约军标与交火线
      for (const u of this.units) {
        if (u.hp <= 0) continue;
        const p = renderer.worldToScreen(u.x, u.y);
        const bw = Math.max(14, 22 * Math.sqrt(z / 0.12));
        const bh = bw * 0.68;
        ctx.save();
        ctx.fillStyle = u.side === 'def' ? '#1d4ed8' : '#dc2626';
        ctx.fillRect(p.x - bw * 0.5, p.y - bh * 0.5, bw, bh);
        ctx.strokeStyle = u.inCombat ? '#fde047' : '#f8fafc';
        ctx.lineWidth = u.inCombat ? 2.2 : 1.2;
        ctx.strokeRect(p.x - bw * 0.5, p.y - bh * 0.5, bw, bh);

        // 北约兵种符号：步兵交叉斜线 / 装甲椭圆
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.1;
        if (u.type === 'armor') {
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, bw * 0.32, bh * 0.28, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(p.x - bw * 0.45, p.y - bh * 0.45); ctx.lineTo(p.x + bw * 0.45, p.y + bh * 0.45);
          ctx.moveTo(p.x + bw * 0.45, p.y - bh * 0.45); ctx.lineTo(p.x - bw * 0.45, p.y + bh * 0.45);
          ctx.stroke();
        }
        // 血条
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(p.x - bw * 0.5, p.y + bh * 0.5 + 2, bw, 3);
        ctx.fillStyle = u.hp > 50 ? '#22c55e' : '#f59e0b';
        ctx.fillRect(p.x - bw * 0.5, p.y + bh * 0.5 + 2, bw * (u.hp / u.maxHp), 3);
        ctx.restore();
      }
    }
  }

  window.UrbanWarfareManager = UrbanWarfareManager;
})();
