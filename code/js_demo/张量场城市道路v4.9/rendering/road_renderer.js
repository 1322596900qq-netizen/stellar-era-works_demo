/**
 * @file rendering/road_renderer.js
 * @description 纯道路张量地图 2D 渲染器（沿用张量场路网 v2 的清爽俯视美学，零建筑、零农田）：
 * 支持草地/深蓝双主题、实时蓝色规划蓝图、三级路网过滤、中世纪非圆城墙逐段施工预览、
 * 现代双黄线高速与立交、边缘包络、张量十字与可拖拽场源手柄。
 * @version 3.0.0
 */
(function () {
  const STYLES = {
    isometric: {
      bg: '#a5bd72',
      urbanTint: 'rgba(232, 226, 212, 0.46)',
      casing: '#e5dfd1',
      minor: '#747880',
      arterial: '#535861',
      major: '#3f444d',
      medCasing: '#d9cfb8',
      medMinor: '#b8aa8c',
      medArterial: '#a39476',
      medMajor: '#8f8064',
      highway: '#2f343c',
      highwayCasing: '#ede7d9',
      highwayMedian: '#f0c451',
      blueprint: '#2563eb',
      blueprintGlow: 'rgba(56, 189, 248, 0.32)',
      crossMajor: 'rgba(37, 99, 235, 0.36)',
      crossMinor: 'rgba(71, 85, 105, 0.22)',
    },
    blueprint: {
      bg: '#0f1722',
      urbanTint: 'rgba(30, 48, 74, 0.55)',
      casing: '#1d283b',
      minor: '#4b6584',
      arterial: '#60a5fa',
      major: '#93c5fd',
      medCasing: '#292524',
      medMinor: '#a8a29e',
      medArterial: '#d6d3d1',
      medMajor: '#f59e0b',
      highway: '#f59e0b',
      highwayCasing: '#78350f',
      highwayMedian: '#fef08a',
      blueprint: '#38bdf8',
      blueprintGlow: 'rgba(56, 189, 248, 0.42)',
      crossMajor: 'rgba(56, 189, 248, 0.34)',
      crossMinor: 'rgba(148, 163, 184, 0.18)',
    },
  };

  class PureRoadRenderer {
    constructor(canvas, field, sim) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.field = field;
      this.sim = sim;

      this.cam = { x: 0, y: 0, zoom: 0.42 };
      this.styleKey = 'isometric';
      this.viewStage = 3; // 1=高速+主干, 2=+次干, 3=全三级路网
      this.showBlueprint = true;
      this.showEnvelope = true;
      this.showCrossField = false;
      this.showHandles = true;
      this.selectedFieldId = null;
      this.zoneEditMode = false;
      this.pathTest = { active: false, start: null, end: null, result: null };
    }

    worldToScreen(wx, wy) {
      return {
        x: this.canvas.width * 0.5 + (wx - this.cam.x) * this.cam.zoom,
        y: this.canvas.height * 0.5 + (wy - this.cam.y) * this.cam.zoom,
      };
    }

    screenToWorld(sx, sy) {
      return {
        x: (sx - this.canvas.width * 0.5) / this.cam.zoom + this.cam.x,
        y: (sy - this.canvas.height * 0.5) / this.cam.zoom + this.cam.y,
      };
    }

    render() {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;
      const st = STYLES[this.styleKey] || STYLES.isometric;
      const z = this.cam.zoom;

      // 1. 清爽草地/深蓝底板
      ctx.fillStyle = st.bg;
      ctx.fillRect(0, 0, w, h);

      // 2. 城市边缘包络底色
      if (this.showEnvelope) this._drawUrbanEnvelope(ctx, st, z);

      // 3. 可选张量十字场
      if (this.showCrossField) this._drawCrossField(ctx, st, z);

      // 4. 玩家禁建区多边形
      this._drawPlayerZones(ctx, z);

      // 5. 实时下一步「蓝色规划蓝图」
      if (this.showBlueprint) this._drawPlannedBlueprints(ctx, st, z);

      // 6. 已建三级张量道路（支路 → 次干 → 主干）
      const isMed = this.sim.isMedieval;
      const rMin = isMed ? st.medMinor : st.minor;
      const rArt = isMed ? st.medArterial : st.arterial;
      const rMaj = isMed ? st.medMajor : st.major;
      const rCas = isMed ? st.medCasing : st.casing;

      if (this.viewStage >= 3) {
        this._drawBuiltRoads(ctx, 'minor', Math.max(1.0, (isMed ? 2.4 : 2.8) * z), rMin, rCas);
      }
      if (this.viewStage >= 2) {
        this._drawBuiltRoads(ctx, 'arterial', Math.max(1.6, (isMed ? 4.4 : 5.5) * z), rArt, rCas);
      }
      this._drawBuiltRoads(ctx, 'major', Math.max(2.4, (isMed ? 6.8 : 8.6) * z), rMaj, rCas);

      // 7. 中世纪一级贸易干道 + 2D 非圆石砌城墙（逐段施工预览 + 双塔城门）
      if (isMed) {
        this._drawMedievalTradeRoads(ctx, z);
        this._drawMedievalWall2D(ctx, z);
      } else {
        // 8. 现代区域高速 + 立交节点
        this._drawModernHighways(ctx, st, z);
      }

      // 8.5 寻路通路高亮路线与起终点标针
      if (this.pathTest && this.pathTest.active) this._drawPathTestOverlay(ctx, z);

      // 9. 城镇标签与可拖拽张量场源手柄
      this._drawSubcenterBadges(ctx, z);
      this._drawHubBadges(ctx);
      if (this.showHandles) this._drawHandles(ctx);
    }

    _drawUrbanEnvelope(ctx, st, z) {
      const b = this.sim.gen.bounds;
      const step = this.sim.isMedieval ? 48 : 160;
      const cellPx = step * z + 1;
      ctx.fillStyle = st.urbanTint;
      const minX = Math.max(-b.halfW, this.cam.x - (this.canvas.width * 0.6) / z);
      const maxX = Math.min(b.halfW, this.cam.x + (this.canvas.width * 0.6) / z);
      const minY = Math.max(-b.halfH, this.cam.y - (this.canvas.height * 0.6) / z);
      const maxY = Math.min(b.halfH, this.cam.y + (this.canvas.height * 0.6) / z);
      const sx0 = Math.floor(minX / step) * step;
      const sy0 = Math.floor(minY / step) * step;
      for (let wx = sx0; wx <= maxX; wx += step) {
        for (let wy = sy0; wy <= maxY; wy += step) {
          if (this.field.urbanDensity(wx, wy) >= 0.38) {
            const p = this.worldToScreen(wx, wy);
            ctx.fillRect(p.x - cellPx * 0.5, p.y - cellPx * 0.5, cellPx, cellPx);
          }
        }
      }
    }

    _drawCrossField(ctx, st, z) {
      const step = this.sim.isMedieval ? 95 : 260;
      const len = step * 0.34 * z;
      if (len < 3) return;
      const b = this.sim.gen.bounds;
      const minX = Math.max(-b.halfW, this.cam.x - (this.canvas.width * 0.55) / z);
      const maxX = Math.min(b.halfW, this.cam.x + (this.canvas.width * 0.55) / z);
      const minY = Math.max(-b.halfH, this.cam.y - (this.canvas.height * 0.55) / z);
      const maxY = Math.min(b.halfH, this.cam.y + (this.canvas.height * 0.55) / z);
      ctx.lineWidth = 1.1;
      for (let wx = Math.floor(minX / step) * step; wx <= maxX; wx += step) {
        for (let wy = Math.floor(minY / step) * step; wy <= maxY; wy += step) {
          const t = this.field.sample(wx, wy);
          const mj = t.getMajor(), mn = t.getMinor();
          const p = this.worldToScreen(wx, wy);
          ctx.beginPath();
          ctx.moveTo(p.x - mj.x * len, p.y - mj.y * len);
          ctx.lineTo(p.x + mj.x * len, p.y + mj.y * len);
          ctx.strokeStyle = st.crossMajor; ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(p.x - mn.x * len * 0.7, p.y - mn.y * len * 0.7);
          ctx.lineTo(p.x + mn.x * len * 0.7, p.y + mn.y * len * 0.7);
          ctx.strokeStyle = st.crossMinor; ctx.stroke();
        }
      }
    }

    _drawPlayerZones(ctx, z) {
      const pp = this.field.playerPlan;
      if (!pp) return;
      for (const zone of pp.zones) {
        if (zone.pts.length < 2) continue;
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < zone.pts.length; i++) {
          const p = this.worldToScreen(zone.pts[i].x, zone.pts[i].y);
          if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
        }
        if (zone.pts.length >= 3) ctx.closePath();
        ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
        ctx.fill();
        ctx.setLineDash([7, 5]);
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    _drawPlannedBlueprints(ctx, st, z) {
      const segs = this.sim.plannedSegments;
      if (!segs || !segs.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (s.state !== 'planned') continue;
        if (this.viewStage === 1 && s.tier !== 'major') continue;
        if (this.viewStage === 2 && s.tier === 'minor') continue;
        const p0 = this.worldToScreen(s.a.x, s.a.y);
        const p1 = this.worldToScreen(s.b.x, s.b.y);
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
      }
      ctx.strokeStyle = st.blueprintGlow;
      ctx.lineWidth = Math.max(3.2, 5.4 * z);
      ctx.stroke();
      ctx.strokeStyle = st.blueprint;
      ctx.lineWidth = Math.max(1.3, 2.1 * z);
      ctx.stroke();
      ctx.restore();
    }

    _drawBuiltRoads(ctx, tier, widthPx, color, casingColor) {
      const roads = this.sim.timedRoads;
      if (!roads || !roads.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < roads.length; i++) {
        const r = roads[i];
        if (r.tier !== tier || r.pts.length < 2) continue;
        let penDown = false;
        for (let k = 0; k < r.pts.length; k++) {
          const pt = r.pts[k];
          if (pt.birthT > 0.5) { penDown = false; continue; }
          const sp = this.worldToScreen(pt.x, pt.y);
          if (!penDown) { ctx.moveTo(sp.x, sp.y); penDown = true; }
          else ctx.lineTo(sp.x, sp.y);
        }
      }
      ctx.strokeStyle = casingColor;
      ctx.lineWidth = widthPx + 2.0;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = widthPx;
      ctx.stroke();
      ctx.restore();
    }

    _drawMedievalTradeRoads(ctx, z) {
      if (!this.sim.tradeRoads.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const tr of this.sim.tradeRoads) {
        if (!tr.pts || tr.pts.length < 2) continue;
        ctx.beginPath();
        for (let i = 0; i < tr.pts.length; i++) {
          const p = this.worldToScreen(tr.pts[i].x, tr.pts[i].y);
          if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = '#7d6e54';
        ctx.lineWidth = Math.max(3.6, 12.0 * z);
        ctx.stroke();
        ctx.strokeStyle = '#ede3c8';
        ctx.lineWidth = Math.max(2.2, 8.2 * z);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawMedievalWall2D(ctx, z) {
      const w = this.sim.medievalWall;
      if (!w || !w.verts || w.verts.length < 3) return;
      const verts = w.verts;
      const builtSides = w.builtSides !== undefined ? w.builtSides : verts.length;
      const gateByEdge = new Map();
      for (const g of (w.gates || [])) gateByEdge.set(g.edgeIdx, g);

      const drawWallSeg = (a, b) => {
        const p0 = this.worldToScreen(a.x, a.y), p1 = this.worldToScreen(b.x, b.y);
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
        ctx.strokeStyle = '#4a4238'; ctx.lineWidth = Math.max(5.0, 12.5 * z); ctx.stroke();
        ctx.strokeStyle = '#b5a894'; ctx.lineWidth = Math.max(3.0, 8.0 * z); ctx.stroke();
      };
      const drawBastion = (x, y, size, col) => {
        const p = this.worldToScreen(x, y);
        const r = Math.max(4.5, size * z);
        ctx.fillStyle = col;
        ctx.strokeStyle = '#3f382f';
        ctx.lineWidth = 1.4;
        ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
        ctx.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
      };

      ctx.save();
      ctx.lineCap = 'butt';
      for (let i = 0; i < verts.length; i++) {
        const a = verts[i], b = verts[(i + 1) % verts.length];
        if (i >= builtSides) {
          const p0 = this.worldToScreen(a.x, a.y), p1 = this.worldToScreen(b.x, b.y);
          ctx.save();
          ctx.beginPath(); ctx.setLineDash([6, 5]);
          ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = 'rgba(110, 96, 78, 0.7)'; ctx.lineWidth = Math.max(2.0, 3.6 * z);
          ctx.stroke();
          ctx.restore();
          continue;
        }
        const g = gateByEdge.get(i);
        if (g) {
          const halfG = (g.gateWidth || 42) * 0.5;
          const g1 = { x: g.x - g.tx * halfG, y: g.y - g.ty * halfG };
          const g2 = { x: g.x + g.tx * halfG, y: g.y + g.ty * halfG };
          drawWallSeg(a, g1);
          drawWallSeg(g2, b);
          drawBastion(g1.x, g1.y, 11, '#9e4b33');
          drawBastion(g2.x, g2.y, 11, '#9e4b33');
        } else {
          drawWallSeg(a, b);
        }
        drawBastion(a.x, a.y, 9, '#8f523b');
      }
      ctx.restore();
    }

    _drawModernHighways(ctx, st, z) {
      const hws = this.sim.timedHighways;
      if (!hws.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const hw of hws) {
        if (!hw.pts || hw.pts.length < 2) continue;
        ctx.beginPath();
        for (let i = 0; i < hw.pts.length; i++) {
          const p = this.worldToScreen(hw.pts[i].x, hw.pts[i].y);
          if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = st.highwayCasing; ctx.lineWidth = Math.max(5.5, 16 * z); ctx.stroke();
        ctx.strokeStyle = st.highway; ctx.lineWidth = Math.max(3.8, 12.2 * z); ctx.stroke();
        ctx.strokeStyle = st.highwayMedian; ctx.lineWidth = Math.max(1.0, 2.0 * z); ctx.stroke();
      }
      for (const ic of this.sim.timedInterchanges) {
        const p = this.worldToScreen(ic.x, ic.y);
        const r = Math.max(5, 42 * z);
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.strokeStyle = st.highwayCasing; ctx.lineWidth = Math.max(3.2, 8.5 * z); ctx.stroke();
        ctx.strokeStyle = st.highway; ctx.lineWidth = Math.max(2.0, 6.0 * z); ctx.stroke();
      }
      ctx.restore();
    }

    _drawPathTestOverlay(ctx, z) {
      const pt = this.pathTest;
      const tierColors = {
        highway: '#f59e0b',
        ramp: '#fb923c',
        trade: '#eab308',
        major: '#10b981',
        arterial: '#06b6d4',
        minor: '#a855f7',
      };
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (pt.result && pt.result.found && pt.result.segments.length) {
        const segs = pt.result.segments;
        // 发光外描边
        ctx.beginPath();
        for (let i = 0; i < segs.length; i++) {
          const a = this.worldToScreen(segs[i].a.x, segs[i].a.y);
          const b = this.worldToScreen(segs[i].b.x, segs[i].b.y);
          if (i === 0) ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
        ctx.lineWidth = Math.max(10, 18 * z);
        ctx.stroke();

        // 按道路层级分色绘制高亮连通路径
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i];
          const a = this.worldToScreen(s.a.x, s.a.y);
          const b = this.worldToScreen(s.b.x, s.b.y);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(5.2, 8.6 * z);
          ctx.stroke();
          ctx.strokeStyle = tierColors[s.tier] || '#10b981';
          ctx.lineWidth = Math.max(3.2, 5.4 * z);
          ctx.stroke();
        }
      }

      const drawPin = (wpt, label, bg) => {
        if (!wpt) return;
        const p = this.worldToScreen(wpt.x, wpt.y);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, p.x, p.y + 0.5);
      };
      // 若起终点选在城外无路空地，绘制虚线引线连接到最近的接入路口
      if (pt.result && pt.result.found) {
        const drawAccess = (clicked, snapped, col) => {
          if (!clicked || !snapped) return;
          if (Math.hypot(clicked.x - snapped.x, clicked.y - snapped.y) < 12) return;
          const a = this.worldToScreen(clicked.x, clicked.y);
          const b = this.worldToScreen(snapped.x, snapped.y);
          ctx.save();
          ctx.beginPath();
          ctx.setLineDash([6, 5]);
          ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = col; ctx.lineWidth = 2.6;
          ctx.stroke();
          ctx.restore();
        };
        drawAccess(pt.start, pt.result.startNode, '#22c55e');
        drawAccess(pt.end, pt.result.endNode, '#ef4444');
      }
      drawPin(pt.start, '起', '#16a34a');
      drawPin(pt.end, '终', '#dc2626');
      ctx.restore();
    }

    _drawSubcenterBadges(ctx, z) {
      if (!this.sim.subcenters || !this.sim.subcenters.length) return;
      ctx.save();
      ctx.font = '600 10.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const sc of this.sim.subcenters) {
        const p = this.worldToScreen(sc.x, sc.y);
        // 柔和的副中心辐射圈（明显小于主城核心）
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(12, 260 * z), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        const tw = ctx.measureText(sc.label).width + 12;
        ctx.fillStyle = 'rgba(14, 116, 144, 0.86)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(p.x - tw * 0.5, p.y - 9, tw, 18, 5);
        else ctx.rect(p.x - tw * 0.5, p.y - 9, tw, 18);
        ctx.fill();
        ctx.fillStyle = '#f0f9ff';
        ctx.fillText(sc.label, p.x, p.y);
      }
      ctx.restore();
    }

    _drawHubBadges(ctx) {
      ctx.save();
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const hb of (this.field.hubs || [])) {
        if (!hb.label) continue;
        const p = this.worldToScreen(hb.x, hb.y);
        const tw = ctx.measureText(hb.label).width + 14;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(p.x - tw * 0.5, p.y - 10, tw, 20, 6);
        else ctx.rect(p.x - tw * 0.5, p.y - 10, tw, 20);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(hb.label, p.x, p.y);
      }
      ctx.restore();
    }

    _drawHandles(ctx) {
      ctx.save();
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const bf of this.field.basisFields) {
        const p = this.worldToScreen(bf.x, bf.y);
        const sel = bf.id === this.selectedFieldId;
        const r = sel ? 12 : 9.5;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(bf.type === 'grid' ? bf.angle : 0);
        ctx.fillStyle = bf.type === 'radial' ? '#d97706' : '#2563eb';
        ctx.strokeStyle = sel ? '#fde047' : '#ffffff';
        ctx.lineWidth = sel ? 2.5 : 1.8;
        ctx.fillRect(-r, -r, r * 2, r * 2);
        ctx.strokeRect(-r, -r, r * 2, r * 2);
        ctx.restore();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(bf.type === 'radial' ? '辐' : '格', p.x, p.y + 0.5);
      }
      ctx.restore();
    }

    hitTestHandle(sx, sy) {
      let best = null, bestD = 26;
      for (const bf of this.field.basisFields) {
        const p = this.worldToScreen(bf.x, bf.y);
        const d = Math.hypot(p.x - sx, p.y - sy);
        if (d < bestD) { bestD = d; best = bf; }
      }
      return best;
    }
  }

  window.PureRoadRenderer = PureRoadRenderer;
})();
