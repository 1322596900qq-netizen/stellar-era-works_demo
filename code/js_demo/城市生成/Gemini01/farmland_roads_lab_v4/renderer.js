/**
 * FarmlandPolygonRenderer (v3.0)
 * Crisp 2D Top-Down Pure-Road Renderer with live Rural Tertiary Road Catchment overlay (R_service)
 * so developers & players can visually verify that 100% of farmland polygons sit inside
 * an already-built tertiary road's service corridor.
 */
(function () {
  class FarmlandPolygonRenderer {
    constructor(canvas, sim) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.sim = sim;

      this.cam = { x: 0, y: 0, zoom: 0.40 };
      this.showBlueprints = true;
      this.showCatchment = true;  // Translucent R_service corridor along built tertiary collectors
      this.showHedgerows = true;
      this.showTensor = false;
      this.showLabels = true;
    }

    worldToScreen(wx, wy) {
      return {
        x: this.canvas.width * 0.5 + (wx - this.cam.x) * this.cam.zoom,
        y: this.canvas.height * 0.5 + (wy - this.cam.y) * this.cam.zoom,
      };
    }

    panByScreen(dsx, dsy) {
      this.cam.x -= dsx / this.cam.zoom;
      this.cam.y -= dsy / this.cam.zoom;
    }

    _drawBadge(ctx, wx, wy, text, borderCol) {
      if (!this.showLabels) return;
      const p = this.worldToScreen(wx, wy);
      if (p.x < -140 || p.x > this.canvas.width + 140 || p.y < -30 || p.y > this.canvas.height + 30) return;
      ctx.font = '600 11px system-ui, -apple-system, sans-serif';
      const tw = ctx.measureText(text).width + 14;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.beginPath();
      ctx.roundRect(p.x - tw * 0.5, p.y - 10, tw, 20, 5);
      ctx.fill();
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, p.x, p.y);
    }

    _strokePolyline(ctx, pts) {
      if (!pts || pts.length < 2) return;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = this.worldToScreen(pts[i].x, pts[i].y);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }

    _slicePolylineFraction(pts, frac) {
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

    render() {
      const ctx = this.ctx;
      const w = this.canvas.width, h = this.canvas.height;
      const P = this.sim.progress;
      const z = this.cam.zoom;

      // 1. Clean meadow background (ZERO buildings, ZERO colored crop plots)
      ctx.fillStyle = '#9db778';
      ctx.fillRect(0, 0, w, h);

      // Subtle hill shading
      if (this.sim.hills.length) {
        ctx.save();
        for (const hl of this.sim.hills) {
          const p = this.worldToScreen(hl.x, hl.y);
          const r = hl.r * z;
          const grad = ctx.createRadialGradient(p.x, p.y, r * 0.1, p.x, p.y, r * 1.45);
          grad.addColorStop(0, 'rgba(98, 122, 66, 0.36)');
          grad.addColorStop(1, 'rgba(98, 122, 66, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * 1.45, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 2. Live Tertiary Collector Service Corridor Overlay (R_service)
      //    Expands dynamically ONLY along built tertiary collector segments!
      if (this.showCatchment) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.13)';
        ctx.lineWidth = Math.max(12, this.sim.farmlandRoads.serviceRadius * 2 * z);
        for (const seg of this.sim.farmlandRoads.segments) {
          if (seg.retired) continue;
          if (seg.tier !== 'collector_t3_root' && seg.tier !== 'collector_t3_spur') continue;
          if (P < seg.buildStartT) continue;
          const frac = Math.max(0, Math.min(1, (P - seg.buildStartT) / Math.max(0.001, seg.buildEndT - seg.buildStartT)));
          const pts = this._slicePolylineFraction(seg.pts, frac);
          if (pts.length >= 2) this._strokePolyline(ctx, pts);
        }
        ctx.restore();
      }

      // 3. Winding Stream
      if (this.sim.stream.length) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#6f8f58';
        ctx.lineWidth = Math.max(7, 22 * z);
        this._strokePolyline(ctx, this.sim.stream);
        ctx.strokeStyle = '#6fb7de';
        ctx.lineWidth = Math.max(4.5, 14 * z);
        this._strokePolyline(ctx, this.sim.stream);
        ctx.restore();
      }

      // 4. Optional Agricultural Tensor Field Crosses
      if (this.showTensor) this._drawTensorCrosses(ctx);

      // 5. Polymorphic Rendering of ALL BaseRoadNetwork Instances
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (const net of this.sim.roadNetworks) {
        const visible = net.getVisibleSegments(P);

        // Pass A: Blueprint Dashed Lines (Cyan = Tertiary Collector, Amber = Polygon Field Track)
        if (this.showBlueprints) {
          ctx.setLineDash([Math.max(4, 7 * z), Math.max(3, 5 * z)]);
          for (const seg of visible) {
            if (P >= seg.buildEndT) continue;
            const isT3 = seg.tier === 'collector_t3_root' || seg.tier === 'collector_t3_spur' || seg.tier === 'village_lane';
            ctx.strokeStyle = isT3 ? 'rgba(56, 189, 248, 0.96)' : 'rgba(250, 204, 21, 0.88)';
            ctx.lineWidth = Math.max(isT3 ? 2.1 : 1.35, seg.width * 0.62 * z);
            this._strokePolyline(ctx, seg.pts);
          }
          ctx.setLineDash([]);
        }

        // Pass B: Built & Under-Construction Solid Roads
        const tiers = ['polygon_minor', 'polygon_major', 'village_lane', 'collector_t3_spur', 'collector_t3_root'];
        for (const tier of tiers) {
          for (const seg of visible) {
            if (seg.tier !== tier || P < seg.buildStartT) continue;
            const frac = Math.max(0, Math.min(1, (P - seg.buildStartT) / Math.max(0.001, seg.buildEndT - seg.buildStartT)));
            const pts = this._slicePolylineFraction(seg.pts, frac);
            if (pts.length < 2) continue;

            if (tier === 'collector_t3_root' || tier === 'collector_t3_spur') {
              if (this.showHedgerows) {
                ctx.strokeStyle = 'rgba(72, 102, 48, 0.72)';
                ctx.lineWidth = Math.max(5.2, (seg.width + 7.5) * z);
                this._strokePolyline(ctx, pts);
              }
              ctx.strokeStyle = '#6b5e46';
              ctx.lineWidth = Math.max(3.8, (seg.width + 3.0) * z);
              this._strokePolyline(ctx, pts);
              // Distinct warm cream/gravel surface for Tier-3 Rural Collectors
              ctx.strokeStyle = tier === 'collector_t3_root' ? '#f3e7c9' : '#ebe0be';
              ctx.lineWidth = Math.max(2.3, seg.width * z);
              this._strokePolyline(ctx, pts);
            } else if (tier === 'village_lane') {
              ctx.strokeStyle = '#8b7b5d';
              ctx.lineWidth = Math.max(3.2, (seg.width + 2.4) * z);
              this._strokePolyline(ctx, pts);
              ctx.strokeStyle = '#e7dbb8';
              ctx.lineWidth = Math.max(2.0, seg.width * z);
              this._strokePolyline(ctx, pts);
            } else if (tier === 'polygon_major') {
              if (this.showHedgerows) {
                ctx.strokeStyle = 'rgba(74, 108, 49, 0.58)';
                ctx.lineWidth = Math.max(2.8, (seg.width + 4.4) * z);
                this._strokePolyline(ctx, pts);
              }
              ctx.strokeStyle = '#8a7a5c';
              ctx.lineWidth = Math.max(1.9, (seg.width + 1.3) * z);
              this._strokePolyline(ctx, pts);
              ctx.strokeStyle = '#dfd2b2';
              ctx.lineWidth = Math.max(1.25, seg.width * z);
              this._strokePolyline(ctx, pts);
            } else {
              if (this.showHedgerows) {
                ctx.strokeStyle = 'rgba(78, 112, 52, 0.42)';
                ctx.lineWidth = Math.max(2.1, (seg.width + 3.0) * z);
                this._strokePolyline(ctx, pts);
              }
              ctx.strokeStyle = '#d6c8a6';
              ctx.lineWidth = Math.max(1.1, seg.width * z);
              this._strokePolyline(ctx, pts);
            }

            if (frac < 1 && frac > 0) {
              const tip = this.worldToScreen(pts[pts.length - 1].x, pts[pts.length - 1].y);
              ctx.fillStyle = (tier === 'collector_t3_root' || tier === 'collector_t3_spur') ? '#38bdf8' : '#facc15';
              ctx.beginPath();
              ctx.arc(tip.x, tip.y, Math.max(2.5, 4.2 * z), 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
      ctx.restore();

      // 6. City Exclusion Envelope & Expanding City Streets (Strict Zero Overlap!)
      if (this.sim.city) {
        const c = this.sim.city;
        const curR = this.sim.getCurrentCityRadius(P);
        ctx.save();
        ctx.beginPath();
        const N = 64;
        for (let i = 0; i <= N; i++) {
          const a = (i / N) * Math.PI * 2;
          const r = this.sim.getCityEdgeRadiusAt(a, curR);
          const p = this.worldToScreen(c.cx + Math.cos(a) * r, c.cy + Math.sin(a) * r);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(186, 194, 184, 0.88)';
        ctx.fill();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.0;
        ctx.setLineDash([7, 5]);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.lineCap = 'round';
        for (const st of c.streets) {
          if (!this.sim.isInsideCity(st.mx, st.my, -12, P)) continue;
          ctx.strokeStyle = st.isMajor ? '#334155' : '#64748b';
          ctx.lineWidth = Math.max(st.isMajor ? 2.0 : 1.0, (st.isMajor ? 6.5 : 3.2) * z);
          const a = this.worldToScreen(st.p0.x, st.p0.y);
          const b = this.worldToScreen(st.p1.x, st.p1.y);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        ctx.restore();
        this._drawBadge(ctx, c.cx, c.cy, `🏙 城市扩张边界 (${Math.round(curR)}m · 农路退让)`, '#ef4444');
      }

      // 7. Junction & Village Labels
      for (const hb of this.sim.farmlandRoads.hubs) {
        if (hb.birthT > P) continue;
        if (this.sim.city && this.sim.isInsideCity(hb.x, hb.y, 12, P)) continue;
        const col = hb.kind === 'center' ? '#f59e0b' : hb.kind === 'village' ? '#22c55e' : '#38bdf8';
        this._drawBadge(ctx, hb.x, hb.y, hb.label, col);
      }
    }

    _drawTensorCrosses(ctx) {
      const step = 170;
      const bnd = this.sim.bounds;
      const z = this.cam.zoom;
      ctx.save();
      for (let x = -bnd.halfW + 100; x <= bnd.halfW - 100; x += step) {
        for (let y = -bnd.halfH + 100; y <= bnd.halfH - 100; y += step) {
          if (this.sim.city && this.sim.isInsideCity(x, y, 20)) continue;
          const t = this.sim.farmField.sample(x, y);
          const maj = t.getMajor();
          const min = t.getMinor();
          const p = this.worldToScreen(x, y);
          if (p.x < -20 || p.x > this.canvas.width + 20 || p.y < -20 || p.y > this.canvas.height + 20) continue;
          const len = Math.max(5, 22 * z);
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(p.x - maj.x * len, p.y - maj.y * len);
          ctx.lineTo(p.x + maj.x * len, p.y + maj.y * len);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(56, 189, 248, 0.50)';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(p.x - min.x * len * 0.65, p.y - min.y * len * 0.65);
          ctx.lineTo(p.x + min.x * len * 0.65, p.y + min.y * len * 0.65);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  window.FarmlandPolygonRenderer = FarmlandPolygonRenderer;
})();
