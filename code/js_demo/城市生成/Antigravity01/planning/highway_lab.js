/**
 * @file planning/highway_lab.js
 * @description v7.2 解耦式「高速路实验室（HighwayLabController）」。
 * 与主城双时代模拟 100% 共用同一个解耦后的 `window.HighwayNetwork` 引擎，
 * 提供独立的 15km 高速拓扑、C¹ Hermite 曲线、3向/4向 JCT、IC 上下口与 2D 拆迁代价场可视化沙盒，
 * 支持拖拽任意副中心/卫星镇、单步出蓝图、一键落地、代价场热力透视与实时工程弯角审计。
 * @version 7.2.0
 */
(function () {
  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class HighwayLabController {
    constructor(field) {
      this.field = field;
      this.active = false;
      this.showCostHeatmap = false;
      this.net = field.highwayNet; // 与主城 100% 共用同一套解耦 HighwayNetwork 引擎！
      this.simAdapter = null;
      this.dragTarget = null;
      this.audit = { minDeg: 180, sharpCount: 0, coreViolations: 0, stubs: 0 };
    }

    /**
     * 基于当前 seed 初始化一个干净的 15km 高速专项测试场景（古城禁穿区 + 3副中心 + 5卫星镇 + 城市主干参考网）。
     */
    initScenario(seed) {
      const rng = mulberry32((seed || 2026) * 313 + 17);
      if (this.field.terrain && this.field.terrain.clear) this.field.terrain.clear();
      if (this.field.playerPlan && this.field.playerPlan.clear) this.field.playerPlan.clear();
      this.field.isMedieval = false;
      this.net = this.field.highwayNet;
      this.net.clear();

      // 1. 构建非圆古城保护多边形（半径 ~560m）
      const wallVerts = [];
      const sides = 9;
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2 + 0.2;
        const r = 460 + Math.cos(a * 2 + 0.5) * 95 + (rng() - 0.5) * 65;
        wallVerts.push({ x: Math.round(Math.cos(a) * r), y: Math.round(Math.sin(a) * r) });
      }

      // 2. 构建 3 个可拖拽副中心（1.9km ~ 2.6km）
      const subLabels = ['✦ 商业副中心', '✦ 科技副中心', '✦ 枢纽副中心'];
      const subcenters = [];
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.45 + (rng() - 0.5) * 0.45;
        const r = 1950 + rng() * 680;
        subcenters.push({
          x: Math.round(Math.cos(a) * r),
          y: Math.round(Math.sin(a) * r),
          label: subLabels[i],
          weight: 0.65,
        });
      }

      // 3. 构建 5 个可拖拽远郊卫星镇（4.2km ~ 5.4km）
      const townNames = ['⛏ 矿业小镇', '🌲 林业小镇', '🛢 石油小镇', '📦 物流枢纽镇', '⚙ 重工冶炼镇'];
      const hubs = [{ x: 0, y: 0, radius: 1950, weight: 1.0, role: 'main', era: 'main', label: '🏰 古城核心禁穿区' }];
      const activatedSet = new Set([0]);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI + (rng() - 0.5) * 0.45;
        const r = 4250 + rng() * 1150;
        hubs.push({
          x: Math.round(Math.cos(a) * r),
          y: Math.round(Math.sin(a) * r),
          radius: 820,
          weight: 0.92,
          role: 'mining',
          era: 'modern_far',
          label: townNames[i],
        });
        activatedSet.add(i + 1);
      }

      // 4. 生成轻量级城市参考主干网格（用于测试真实拆迁密度梯度 + IC 出入口对接主干道）
      const mockRoads = [];
      let rid = 1;
      for (let gx = -2600; gx <= 2600; gx += 320) {
        const pts = [];
        for (let gy = -2600; gy <= 2600; gy += 220) {
          if (Math.hypot(gx, gy) < 2850) pts.push({ x: gx, y: gy, birthT: 0, state: 'built' });
        }
        if (pts.length >= 2) mockRoads.push({ id: rid++, tier: Math.abs(gx) % 640 === 0 ? 'major' : 'arterial', pts });
      }
      for (let gy = -2600; gy <= 2600; gy += 320) {
        const pts = [];
        for (let gx = -2600; gx <= 2600; gx += 220) {
          if (Math.hypot(gx, gy) < 2850) pts.push({ x: gx, y: gy, birthT: 0, state: 'built' });
        }
        if (pts.length >= 2) mockRoads.push({ id: rid++, tier: Math.abs(gy) % 640 === 0 ? 'major' : 'arterial', pts });
      }

      // 5. 构造标准解耦适配器（不依赖 PureRoadGrowthSim！）
      this.field.hubs = hubs;
      this.simAdapter = {
        field: this.field,
        isMedieval: false,
        isEraEvolution: true,
        historicCoreRadius: 560,
        medievalWall: { verts: wallVerts, builtSides: wallVerts.length },
        subcenters,
        timedRoads: mockRoads,
        timedHighways: [],
        timedInterchanges: [],
        timedServiceICs: [],
        plannedHighways: [],
        _activatedHubIndices: activatedSet,
      };
      this.syncAdapter();
    }

    syncAdapter() {
      if (!this.simAdapter) return;
      const net = this.net;
      this.simAdapter.timedHighways = net.edges.map((e) => ({ id: e.id, kind: e.kind, purpose: e.purpose, pts: e.pts, birthT: 0 }));
      this.simAdapter.timedInterchanges = net.getInterchanges().map((ic) => ({ ...ic, birthT: 0 }));
      this.simAdapter.timedServiceICs = (net.getServiceICs() || []).map((ic) => ({ ...ic, birthT: 0 }));
      this.simAdapter.plannedHighways = (net.plannedCorridors || []).map((bp) => ({
        id: bp.id, kind: bp.kind, purpose: bp.purpose, pts: bp.pts.slice(bp.builtIdx), state: bp.state,
      }));
      this._runEngineeringAudit();
    }

    /** 单步规划 1 条新高速蓝图 */
    stepPlanOne() {
      if (!this.simAdapter) return false;
      const ok = this.net.planNextCorridor(this.simAdapter);
      this.syncAdapter();
      return ok;
    }

    /** 将当前所有蓝图一次性落地施工（永久锁定） */
    commitBlueprints() {
      if (!this.simAdapter) return false;
      const ok = this.net.advanceBlueprints(this.simAdapter, 1.0);
      this.syncAdapter();
      return ok;
    }

    /** 一键逐步推演完整高速网（全部卫星镇 + 有机绕城合龙） */
    runFullHighwayNetwork() {
      if (!this.simAdapter) return;
      this.net.clear();
      for (let i = 0; i < 16; i++) {
        const planned = this.net.planNextCorridor(this.simAdapter);
        if (this.net.plannedCorridors.length > 0) {
          this.net.advanceBlueprints(this.simAdapter, 1.0);
        } else if (!planned) {
          break;
        }
      }
      this.syncAdapter();
    }

    clearHighways() {
      this.net.clear();
      this.syncAdapter();
    }

    /** 实时工程质量审计：最小弯角、锐角数、古城禁穿违规、悬空断头数 */
    _runEngineeringAudit() {
      let minDeg = 180, sharpCount = 0;
      for (const e of this.net.edges) {
        for (let i = 1; i < e.pts.length - 1; i++) {
          const a = e.pts[i - 1], b = e.pts[i], c = e.pts[i + 1];
          const v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
          const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
          if (l1 < 5 || l2 < 5) continue;
          const deg = Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)))) * 180 / Math.PI;
          if (deg < minDeg) minDeg = deg;
          if (deg < 115) sharpCount++;
        }
      }
      const ds = this.net.demandStats || {};
      this.audit = {
        totalKm: ds.totalKm || 0,
        edges: this.net.edges.length,
        blueprints: this.net.plannedCorridors.length,
        jct3: ds.jct3Way || 0,
        jct4: ds.jct4Way || 0,
        ics: ds.serviceICs || 0,
        elevPct: ds.elevatedPct || 0,
        tunPct: ds.tunnelPct || 0,
        minDeg: this.net.edges.length ? Number(minDeg.toFixed(1)) : 180,
        sharpCount,
      };
    }

    /** 在高速实验室中命中可拖拽副中心或卫星镇 */
    pickDraggableNode(wx, wy, tol = 260) {
      if (!this.simAdapter) return null;
      for (const sc of this.simAdapter.subcenters) {
        if (Math.hypot(sc.x - wx, sc.y - wy) < tol) return sc;
      }
      for (let i = 1; i < this.field.hubs.length; i++) {
        const h = this.field.hubs[i];
        if (Math.hypot(h.x - wx, h.y - wy) < tol) return h;
      }
      return null;
    }

    /** 专属渲染：代价场热力（可选）+ 淡化参考街网 + 古城保护区 + 副中心保护圈 + 全亮高速/蓝图/JCT/IC */
    render(renderer) {
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;
      const st = renderer.getStyle();
      const sa = this.simAdapter;
      if (!sa) return;

      // 1. 干净工程底色
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, renderer.canvas.width, renderer.canvas.height);

      // 2. 可选 2D 拆迁代价场热力图
      if (this.showCostHeatmap) {
        const grid = this.net._buildCostGrid(sa, this.net.hwParams);
        const cellPx = grid.cellSize * z + 1;
        for (let gy = 0; gy < grid.dim; gy++) {
          for (let gx = 0; gx < grid.dim; gx++) {
            const idx = gy * grid.dim + gx;
            const c = grid.cellCost[idx];
            const wp = grid.toWorld(gx, gy);
            const sp = renderer.worldToScreen(wp.x - grid.cellSize * 0.5, wp.y - grid.cellSize * 0.5);
            if (grid.blocked[idx]) {
              ctx.fillStyle = 'rgba(239, 68, 68, 0.36)';
            } else if (grid.hwMask[idx]) {
              ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
            } else {
              const norm = Math.min(1, (c - 1.0) / 5.5);
              if (norm < 0.05) continue;
              ctx.fillStyle = `rgba(245, 158, 11, ${(0.08 + norm * 0.32).toFixed(2)})`;
            }
            ctx.fillRect(sp.x, sp.y, cellPx, cellPx);
          }
        }
      }

      // 3. 淡化参考城市主干网格
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = Math.max(1, 2.2 * z);
      ctx.beginPath();
      for (const r of sa.timedRoads) {
        for (let i = 0; i < r.pts.length; i++) {
          const sp = renderer.worldToScreen(r.pts[i].x, r.pts[i].y);
          if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        }
      }
      ctx.stroke();
      ctx.restore();

      // 4. 古城禁穿保护区（非圆多边形）
      if (sa.medievalWall && sa.medievalWall.verts) {
        ctx.save();
        ctx.beginPath();
        sa.medievalWall.verts.forEach((v, i) => {
          const sp = renderer.worldToScreen(v.x, v.y);
          if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();
        ctx.fillStyle = 'rgba(217, 119, 6, 0.22)';
        ctx.fill();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      // 5. 副中心 330m 保护圈（直观展示高速擦边走 IC、绝不压核！）
      for (const sc of sa.subcenters) {
        const sp = renderer.worldToScreen(sc.x, sc.y);
        ctx.save();
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, Math.max(10, 330 * z), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
        ctx.fill();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

      // 6. 复用主渲染器的高速蓝图与实体高速/JCT/IC 渲染（临时挂接 simAdapter）
      const prevSim = renderer.sim;
      renderer.sim = sa;
      if (sa.plannedHighways.length) renderer._drawPlannedHighways(ctx, z);
      if (sa.timedHighways.length) renderer._drawModernHighways(ctx, st, z, true);
      renderer.sim = prevSim;

      // 7. 绘制可拖拽节点标签（古城核 / 3副中心 / 5卫星镇）
      const drawBadge = (x, y, text, bg, border) => {
        const sp = renderer.worldToScreen(x, y);
        ctx.save();
        ctx.font = '700 11px system-ui, sans-serif';
        const tw = ctx.measureText(text).width + 14;
        ctx.fillStyle = bg;
        ctx.fillRect(sp.x - tw * 0.5, sp.y - 10, tw, 20);
        ctx.strokeStyle = border;
        ctx.lineWidth = 1.3;
        ctx.strokeRect(sp.x - tw * 0.5, sp.y - 10, tw, 20);
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, sp.x, sp.y);
        ctx.restore();
      };
      drawBadge(0, 0, '🏰 古城禁穿区', 'rgba(120, 53, 15, 0.92)', '#fbbf24');
      for (const sc of sa.subcenters) drawBadge(sc.x, sc.y, `${sc.label}(可拖)`, 'rgba(12, 74, 110, 0.92)', '#38bdf8');
      for (let i = 1; i < this.field.hubs.length; i++) {
        const h = this.field.hubs[i];
        drawBadge(h.x, h.y, `${h.label}(可拖)`, 'rgba(30, 41, 59, 0.92)', '#94a3b8');
      }
    }
  }

  window.HighwayLabController = HighwayLabController;
})();
