/**
 * @file planning/industrial_zones.js
 * @description 工业小镇旁伴生「渐进生长·张量融合型工业区」管理器（IndustrialZonePlanner · v9.12.6）。
 * 彻底修复 v9.12.5 的两大问题（见 Case 59 / [AP-12]）：
 * 1) 不再做“单帧静态全量生成”！工业区作为真实生长锚点接入主城 `StreamlineRoadGenerator` 的逐月波前（Planned 蓝图 → Built 实景），随时间持续向外渐进扩张；
 * 2) 不再使用孤立的纯直线 `localField`！工业区在主城 `TensorField` 中叠加中等权重规整正交 Grid 场源，与全局张量场及地形张量场自然融合——核心规整笔直、外延顺应张量场与山海自然弯曲，既有直线骨干又有张量场生长感！
 * 3) 四大工业原型通过 O(1) 查询 `getIndustrialProfileAt(x, y)` 在主城 `streamlines.js` 播种时动态生效：
 *    - mining（矿业）：1.95× 超大稀疏块，禁细支路；
 *    - forestry（林业）：1.70× 大场地疏朗块，禁细支路；
 *    - heavy（重工）：1.35× 规整大厂房块，禁细支路；
 *    - oil（石油·电路板双尺度）：一侧 1.55× 超大炼油块禁细支路，相邻侧开启 0.90× 密集 48m 采油井场细网！
 * @version 9.12.6
 */
(function () {
  const INDUSTRIAL_ARCHETYPES = {
    mining: {
      kind: 'mining',
      label: '⛏ 矿业工业区（巨型稀疏·渐进扩建）',
      shortLabel: '⛏ 矿业工业区',
      accent: '#d97706',
      radius: 760,
      sepMul: 1.95,
      allowMinor: false,
      pcbDualScale: false,
      gridWeight: 1.35,
      note: '核心叠加规整正交场源并融合全局/地形张量场，随波前逐月向外扩建，1.95× 巨型稀疏矿道、禁细支路。',
    },
    forestry: {
      kind: 'forestry',
      label: '🌲 林业工业区（大场地疏朗·渐进扩建）',
      shortLabel: '🌲 林业工业区',
      accent: '#65a30d',
      radius: 740,
      sepMul: 1.70,
      allowMinor: false,
      pcbDualScale: false,
      gridWeight: 1.15,
      note: '融合张量场与地形微弯，1.70× 疏朗大尺度堆木场与伐木道，逐月渐进生长、无硬边界。',
    },
    oil: {
      kind: 'oil',
      label: '🛢 石油工业区（电路板双尺度·渐进扩建）',
      shortLabel: '🛢 石油工业区',
      accent: '#0ea5e9',
      radius: 720,
      sepMul: 1.55,
      allowMinor: true,
      pcbDualScale: true,
      gridWeight: 1.45,
      note: '电路板双尺度渐进生长：一侧 1.55× 超大炼油块（禁细支路），相邻侧在波前推进中自动加密 48m 采油井场细网，既有直线骨干又随张量场自然延展。',
    },
    heavy: {
      kind: 'heavy',
      label: '⚙ 重工工业区（规整大厂房·渐进扩建）',
      shortLabel: '⚙ 重工工业区',
      accent: '#64748b',
      radius: 700,
      sepMul: 1.35,
      allowMinor: false,
      pcbDualScale: false,
      gridWeight: 1.40,
      note: '规整大厂房正交骨干与全局张量场平滑融合，1.35× 间距禁细支路，随主城周期持续向外扩建。',
    },
  };

  class IndustrialZonePlanner {
    constructor(field, gen) {
      this.field = field;
      this.gen = gen;
      this.zones = [];
      this._spawnedHubKeys = new Set();
      this._nextId = 860000;
    }

    clear() {
      this.zones = [];
      this._spawnedHubKeys.clear();
    }

    inferKind(hub) {
      const lbl = String((hub && hub.label) || '');
      const role = String((hub && hub.role) || '');
      if (lbl.includes('石油') || role === 'oil') return 'oil';
      if (lbl.includes('林') || role === 'forestry') return 'forestry';
      if (lbl.includes('重工') || lbl.includes('冶炼') || lbl.includes('制造')) return 'heavy';
      if (lbl.includes('矿') || role === 'mining') return 'mining';
      return 'heavy';
    }

    /**
     * O(1) 查询世界坐标 (x, y) 是否位于某座渐进生长工业区的势力范围内，
     * 返回当前坐标应使用的间距乘数、是否允许细支路（石油采油侧允许，其余工业区禁止）。
     * 不再把工业区设为禁入黑盒——主城流线可以直接穿过并按工业区规则持续向外生长！
     */
    getIndustrialProfileAt(x, y) {
      for (let i = 0; i < this.zones.length; i++) {
        const z = this.zones[i];
        const dx = x - z.cx, dy = y - z.cy;
        const d2 = dx * dx + dy * dy;
        const maxR = z.radius * 1.45; // 允许随时间自然向外扩建到 1.45× 半径
        if (d2 > maxR * maxR) continue;
        const arch = INDUSTRIAL_ARCHETYPES[z.kind] || INDUSTRIAL_ARCHETYPES.heavy;
        if (arch.pcbDualScale) {
          // 石油工业区电路板双尺度：按局部主轴分界，一侧超大炼油块、另一侧密集采油井场
          const u = dx * z.cosA + dy * z.sinA;
          if (u > 20) {
            return { kind: 'oil', sector: 'extraction', sepMul: 0.92, allowMinor: true, forceMinorSep: 46, zone: z };
          }
          return { kind: 'oil', sector: 'refinery', sepMul: 1.55, allowMinor: false, forceMinorSep: 0, zone: z };
        }
        return { kind: arch.kind, sector: arch.kind, sepMul: arch.sepMul, allowMinor: false, forceMinorSep: 0, zone: z };
      }
      return null;
    }

    /**
     * 在刚激活的工业/资源小镇旁注册一座「渐进生长工业区」：
     * 1) 向主城 TensorField 注入规整正交 Grid 基场源（与全局张量场、地形张量场平滑融合，而非覆盖！）；
     * 2) 注册为活跃走廊与主城 StreamlineRoadGenerator 波前起点（activateHubHorizon），从此逐月按蓝图→实景自然扩建！
     * 3) 修建一条连接生活小镇与工业区中心的通勤货运引导干道。
     */
    spawnForHub(hub, sim) {
      if (!hub || hub.role === 'main' || hub.era === 'medieval_near' || hub.role === 'industrial_zone') return null;
      const key = `${Math.round(hub.x)},${Math.round(hub.y)}`;
      if (this._spawnedHubKeys.has(key)) return null;
      this._spawnedHubKeys.add(key);

      const kind = this.inferKind(hub);
      const arch = INDUSTRIAL_ARCHETYPES[kind] || INDUSTRIAL_ARCHETYPES.heavy;
      const mainHub = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const outAng = Math.atan2(hub.y - mainHub.y, hub.x - mainHub.x);
      const tm = this.field && this.field.terrain;

      let bestSpot = null, bestScore = -1e9;
      const offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8, Math.PI];
      const dists = [920, 1120, 780];
      for (const dist of dists) {
        for (const da of offsets) {
          const a = outAng + da;
          const cx = hub.x + Math.cos(a) * dist;
          const cy = hub.y + Math.sin(a) * dist;
          if (this.getIndustrialProfileAt(cx, cy)) continue;
          let dry = 0;
          for (const [px, py] of [[0, 0], [320, 0], [-320, 0], [0, 260], [0, -260]]) {
            if (!(tm && tm.isRoadBlocked && tm.isRoadBlocked(cx + px, cy + py, 20))) dry++;
          }
          if (dry < 3) continue;
          const dMain = Math.hypot(cx - mainHub.x, cy - mainHub.y);
          const score = dry * 100 + (dMain > 2200 ? 40 : -80) - Math.abs(da) * 18;
          if (score > bestScore) { bestScore = score; bestSpot = { cx, cy, angle: a }; }
        }
      }
      if (!bestSpot) return null;

      // 顺应当地张量场主方向作为规整基准角（核心规整直线，外围自然弯曲融入全局张量场！）
      let baseAng = Math.round(bestSpot.angle / (Math.PI / 12)) * (Math.PI / 12);
      if (this.field && this.field.sample) {
        const tLocal = this.field.sample(bestSpot.cx, bestSpot.cy);
        const vMaj = tLocal.getMajor();
        baseAng = Math.atan2(vMaj.y, vMaj.x);
      }
      const deg = (baseAng * 180) / Math.PI;

      const zone = {
        id: this._nextId++,
        kind: arch.kind,
        label: arch.shortLabel,
        fullLabel: arch.label,
        accent: arch.accent,
        cx: bestSpot.cx,
        cy: bestSpot.cy,
        angle: baseAng,
        cosA: Math.cos(baseAng),
        sinA: Math.sin(baseAng),
        radius: arch.radius,
        parentHub: hub,
      };
      this.zones.push(zone);

      // 1) 向主城 TensorField 注入规整正交 Grid 基场源（中等衰减，让核心很规整、外围自然顺应全局与地形张量场！）
      if (this.field && this.field.addGrid) {
        this.field.addGrid(zone.cx, zone.cy, zone.radius * 1.15, arch.gridWeight, deg);
        // 注册为真实生长 Hub（提供吸引度势能，确保工业区能持续逐月向外扩建！）
        this.field.addHub(zone.cx, zone.cy, zone.radius * 0.95, 0.88, {
          role: 'industrial_zone',
          industrialKind: kind,
          era: 'modern_far',
          label: '', // 由 renderZones 统一绘工业区标牌避免重复
          startT: 0.32,
        });
        if (this.field.invalidateFieldCache) this.field.invalidateFieldCache();
      }

      // 2) 接入主城渐进波前系统：激活工业区十字起步流线（后续随 sim.stepMonth() 逐月从蓝图长成实景、持续向外扩建！）
      if (this.gen && this.gen.activateHubHorizon) {
        this.gen.activateHubHorizon({ x: zone.cx, y: zone.cy, role: 'industrial_zone', industrialKind: kind });
      }
      if (sim && sim.activeCorridors) {
        sim.activeCorridors.push({
          x: zone.cx, y: zone.cy, weight: 0.96, hubIdx: (this.field.hubs.length - 1), activatedHub: true,
        });
      }

      // 3) 修建一条顺应当地张量场微弯的连接干道（告别死直线连接！）
      if (sim && sim.timedRoads) {
        const connPts = [];
        const totalD = Math.hypot(zone.cx - hub.x, zone.cy - hub.y);
        const steps = Math.max(6, Math.ceil(totalD / 32));
        let cx = hub.x, cy = hub.y;
        connPts.push({ x: cx, y: cy, birthT: 0, state: 'built', isIndustrial: true });
        for (let i = 1; i < steps; i++) {
          const rx = zone.cx - cx, ry = zone.cy - cy;
          const rem = Math.hypot(rx, ry) || 1;
          const tx = rx / rem, ty = ry / rem;
          let dx = tx, dy = ty;
          if (this.field && this.field.sample) {
            const tS = this.field.sample(cx, cy);
            if (tS && tS.getMajor) {
              const maj = tS.getMajor();
              const min = { x: -maj.y, y: maj.x };
              const cands = [maj, { x: -maj.x, y: -maj.y }, min, { x: -min.x, y: -min.y }];
              let bestV = cands[0], bestDot = -2;
              for (const v of cands) {
                const dot = v.x * tx + v.y * ty;
                if (dot > bestDot) { bestDot = dot; bestV = v; }
              }
              // 强张量场贴合（仅最后 20% 柔和收敛至目标点，确保工业连接干道严格顺应张量十字）
              const progress = i / steps;
              const blend = progress < 0.78 ? 0.88 : (0.88 * (1 - (progress - 0.78) / 0.22));
              dx = tx * (1 - blend) + bestV.x * blend;
              dy = ty * (1 - blend) + bestV.y * blend;
              const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
            }
          }
          const stepLen = rem / (steps - i + 1);
          cx += dx * stepLen; cy += dy * stepLen;
          connPts.push({ x: cx, y: cy, birthT: 0, state: 'built', isIndustrial: true });
        }
        connPts.push({ x: zone.cx, y: zone.cy, birthT: 0, state: 'built', isIndustrial: true });
        const connRoad = { id: this._nextId++, tier: 'major', isIndustrialConnector: true, pts: connPts };
        sim.timedRoads.push(connRoad);
        for (let i = 0; i < connPts.length; i++) {
          if (this.gen && this.gen._hAllGrid) this.gen._hAllGrid.addPoint(connPts[i].x, connPts[i].y, connRoad.id);
          if (i > 0 && sim.plannedSegments) {
            const seg = { road: connRoad, a: connPts[i - 1], b: connPts[i], tier: 'major', state: 'built', hitCross: true };
            sim.plannedSegments.push(seg);
            if (sim._newlyBuiltSegs) sim._newlyBuiltSegs.push(seg);
          }
        }
        if (sim._graphDirty !== undefined) sim._graphDirty = true;
      }

      return zone;
    }

    /**
     * 实验室预览用：使用真实“混合张量场（规整工业正交 + 全局弯曲张量场 + 地形张量场）”生成 4 类工业区对比样本，
     * 展示“既有规整直线骨干，又随张量场自然弯曲生长”的真实效果！
     */
    buildLabPreviewZone(kind, scaleMul = 1.0, seed = 2026, sharedTerrain = null) {
      const arch = INDUSTRIAL_ARCHETYPES[kind] || INDUSTRIAL_ARCHETYPES.heavy;
      const rad = Math.round(arch.radius * 0.85 * scaleMul);
      const bnd = { halfW: Math.round(rad * 1.45), halfH: Math.round(rad * 1.25) };

      const f = new window.TensorField(seed);
      f.clear();
      f.isMedieval = false;
      // 保留适度全局张量弯曲（0.11），外围受其他偏角场源与地形牵引，核心受规整 Grid 引导 -> 既有直线骨干又随张量场生长！
      f.noiseAmount = 0.10;
      f.addHub(0, 0, rad, 1.0, { role: 'industrial_zone' });
      f.addGrid(0, 0, rad * 0.95, 1.35, 8);          // 工业核心强规整正交场源
      f.addGrid(-rad * 0.85, -rad * 0.55, rad * 1.1, 1.6, 36); // 外围张量场源（让外扩道路自然顺应张量场弯曲！）
      f.addGrid(rad * 0.85, rad * 0.65, rad * 1.1, 1.6, -24);

      if (sharedTerrain && sharedTerrain.bayField && sharedTerrain.bayField.active) {
        f.terrain = sharedTerrain;
      }

      f.urbanDensity = (lx, ly) => {
        if (sharedTerrain && sharedTerrain.isRoadBlocked && sharedTerrain.isRoadBlocked(lx, ly, 16)) return 0;
        const ang = Math.atan2(ly, lx);
        const lobe = 1.0 + 0.18 * Math.sin(ang * 3 + (seed % 11) * 0.4) + 0.12 * Math.cos(ang * 5 - 0.5);
        const d = Math.hypot(lx, ly) / Math.max(120, rad * 1.05 * lobe);
        const qn = (window.TensorNoise.fbm2D((lx + 3000) * 0.0028, (ly + 3000) * 0.0028, seed + 41, 2) - 0.5) * 0.24;
        return Math.max(0, Math.min(1, 1.08 - d * 0.90 + qn));
      };

      const baseMajor = Math.round(175 * arch.sepMul * scaleMul);
      const baseArt = Math.round(92 * arch.sepMul * scaleMul);
      const g = new window.StreamlineRoadGenerator(f, bnd);
      g.generateAll({ majorSep: baseMajor, arterialSep: baseArt, minorSep: 9999 });

      const roads = [];
      for (const r of (g.majorRoads || [])) roads.push({ ...r, tier: 'major' });
      for (const r of (g.arterialRoads || [])) roads.push({ ...r, tier: 'arterial' });

      // 石油电路板双尺度：一侧大冶炼块，相邻开放侧随同一混合张量场加密 48m 采油细网
      if (arch.pcbDualScale) {
        const mf = new window.TensorField(seed + 311);
        mf.clear(); mf.isMedieval = false; mf.noiseAmount = 0.08;
        mf.addHub(Math.round(rad * 0.34), 0, rad * 0.58, 1.0, { role: 'industrial_zone' });
        mf.addGrid(0, 0, rad * 0.95, 1.35, 8);
        mf.addGrid(rad * 0.85, rad * 0.65, rad * 1.1, 1.6, -24);
        if (sharedTerrain && sharedTerrain.bayField && sharedTerrain.bayField.active) mf.terrain = sharedTerrain;
        mf.urbanDensity = (lx, ly) => {
          if (lx < 15) return 0;
          if (sharedTerrain && sharedTerrain.isRoadBlocked && sharedTerrain.isRoadBlocked(lx, ly, 16)) return 0;
          const d = Math.hypot((lx - rad * 0.36) / (rad * 0.62), ly / (rad * 0.72));
          return Math.max(0, Math.min(1, 1.06 - d));
        };
        const mg = new window.StreamlineRoadGenerator(mf, bnd);
        mg.generateAll({ majorSep: 108, arterialSep: 48, minorSep: 9999 });
        for (const r of (mg.majorRoads || []).concat(mg.arterialRoads || [])) roads.push({ ...r, tier: 'minor' });
      }

      return { kind: arch.kind, label: arch.shortLabel, fullLabel: arch.label, accent: arch.accent, radius: rad, bounds: bnd, roads, field: f };
    }

    renderZones(renderer) {
      if (!this.zones.length) return;
      const ctx = renderer.ctx;
      for (const zone of this.zones) {
        const cp = renderer.worldToScreen(zone.cx, zone.cy);
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
        const bw = 104, bh = 20;
        ctx.fillRect(cp.x - bw * 0.5, cp.y - bh * 0.5, bw, bh);
        ctx.strokeStyle = zone.accent;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(cp.x - bw * 0.5, cp.y - bh * 0.5, bw, bh);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 11px "DejaVu Sans", "Droid Sans Fallback", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(zone.label, cp.x, cp.y);
        ctx.restore();
      }
    }
  }

  window.INDUSTRIAL_ARCHETYPES = INDUSTRIAL_ARCHETYPES;
  window.IndustrialZonePlanner = IndustrialZonePlanner;
})();
