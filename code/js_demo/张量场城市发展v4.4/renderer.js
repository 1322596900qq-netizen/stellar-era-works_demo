// 2.5D Isometric-City Renderer v2.0: 9x Scale Frustum-Culled Rendering + 3/4/5-Way Spiral Interchanges + Resource Town Badges
(function () {
  function shadeHex(hex, factor) {
    const c = parseInt(hex.slice(1), 16);
    const r = Math.max(0, Math.min(255, Math.round(((c >> 16) & 255) * factor)));
    const g = Math.max(0, Math.min(255, Math.round(((c >> 8) & 255) * factor)));
    const b = Math.max(0, Math.min(255, Math.round((c & 255) * factor)));
    return `rgb(${r},${g},${b})`;
  }

  const THEMES = {
    stuttgart: {
      bg: '#a5bd72',
      casing: '#e5dfd1',
      minor: '#747880',
      arterial: '#535861',
      major: '#3f444d',
      highway: '#2f343c',
      highwayCasing: '#ede7d9',
      highwayMedian: '#f0c451',
      ink: '#3f4045',
      walls: {
        residential: ['#f2e8cf', '#f0d9ab', '#f5f2eb', '#f0d6c7'],
        mixed: ['#ece4d2', '#e5dcc8', '#edeae2'],
        commercial: ['#e5e7eb', '#d8dee6', '#eef0f2'],
        mining: ['#bdb8b0', '#aba69e', '#c9c4bc'],
        forestry: ['#d6b994', '#c9ab85', '#e0c6a4'],
        oil: ['#cfd4da', '#bcc2c9', '#dce0e6'],
      },
      roofs: {
        residential: ['#c25c40', '#9e5c42', '#b5573d', '#8c5a46'],
        mixed: ['#a8614a', '#80828c', '#9a7c6a'],
        commercial: ['#7d8794', '#6d7b8c', '#9aa3ad'],
        glassWall: '#6f9ec2',
        glassRoof: '#5280a6',
        mining: ['#696461', '#5c5754', '#787370'],
        forestry: ['#8c5a3c', '#7a4d32', '#9e6947'],
        oil: ['#55606e', '#46505c', '#687485'],
      },
      treeDark: '#528537',
      treeLight: '#73ad4c',
    },
    bratislava: {
      bg: '#6d7356',
      casing: '#877b7f',
      minor: '#5a5357',
      arterial: '#4e474b',
      major: '#423c40',
      highway: '#332e32',
      highwayCasing: '#92868a',
      highwayMedian: '#bfa988',
      ink: '#383236',
      walls: {
        residential: ['#9b8e91', '#938689', '#a29496', '#a79b9e'],
        mixed: ['#968a8d', '#8e8286', '#9e9295'],
        commercial: ['#9ea1a6', '#8d9299', '#a8abb0'],
        mining: ['#7d767a', '#706a6e', '#878084'],
        forestry: ['#8f7e6e', '#827162', '#998878'],
        oil: ['#848991', '#777c85', '#90959e'],
      },
      roofs: {
        residential: ['#8e645e', '#7f5852', '#865e58', '#776e75'],
        mixed: ['#85635d', '#776e75', '#847a7f'],
        commercial: ['#6d7b78', '#747a82', '#84888f'],
        glassWall: '#5b7890',
        glassRoof: '#48657c',
        mining: ['#575257', '#4d484d', '#635d63'],
        forestry: ['#6e4f42', '#614438', '#7a594b'],
        oil: ['#4c545e', '#414852', '#59626e'],
      },
      treeDark: '#3c4f21',
      treeLight: '#546b32',
    },
    telaviv: {
      bg: '#c7c9a8',
      casing: '#e9e4da',
      minor: '#82858a',
      arterial: '#6e7176',
      major: '#5a5e64',
      highway: '#464a50',
      highwayCasing: '#f0ebe0',
      highwayMedian: '#e6d69c',
      ink: '#5c5f63',
      walls: {
        residential: ['#efeae0', '#e7e1d5', '#f5f2eb', '#e2dcd0'],
        mixed: ['#ebe6dc', '#e3ddd2', '#f0ece3'],
        commercial: ['#dce4ec', '#ced9e4', '#e8edf2'],
        mining: ['#c4bfb6', '#b8b3aa', '#cfc9c0'],
        forestry: ['#dcc3a1', '#cfb593', '#e6cfa9'],
        oil: ['#d4dae0', '#c5ccd4', '#e0e5eb'],
      },
      roofs: {
        residential: ['#d6cfc2', '#c8b8a6', '#c27b63', '#b8b2a6'],
        mixed: ['#c9c3b8', '#b8b4aa', '#c49b82'],
        commercial: ['#7c9bb8', '#6889a8', '#98adc0'],
        glassWall: '#598bb5',
        glassRoof: '#44729c',
        mining: ['#7a7875', '#6e6c69', '#8a8885'],
        forestry: ['#9e6d4b', '#8c5e3f', '#ad7a57'],
        oil: ['#687687', '#5a6778', '#788699'],
      },
      treeDark: '#5b7a2d',
      treeLight: '#7b9c44',
    },
  };

  class TensorCityRenderer {
    constructor(canvas, field, sim) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.field = field;
      this.sim = sim;

      this.themeKey = 'stuttgart';
      this.isometric = true;
      this.cam = { x: 0, y: 0, zoom: 0.78, yaw: Math.PI * 0.20, tilt: 0.58 };

      this.showBuildings = true;
      this.showFarmland = true;
      this.showFarmTensor = false;
      this.showCrossField = false;
      this.showHandles = false;
      this.highwayFocus = false;
      this.showPopHeatmap = false;   // 人口分布热力图
      this.showJobHeatmap = false;   // 工作岗位热力图
      this.showFlowTendency = false; // 人口流动倾向图 (O-D 矢量流线)
      this.showAttractMap = false;   // 城市发展吸引/排斥场热力图 // Cleaner default view for huge cities
      this.selectedFieldId = null;
    }

    get theme() { return THEMES[this.themeKey] || THEMES.stuttgart; }

    project(wx, wy, wz = 0) {
      const dx = wx - this.cam.x;
      const dy = wy - this.cam.y;
      const c = Math.cos(this.isometric ? this.cam.yaw : 0);
      const s = Math.sin(this.isometric ? this.cam.yaw : 0);
      const rx = dx * c - dy * s;
      const ry = dx * s + dy * c;
      const tilt = this.isometric ? this.cam.tilt : 1.0;
      const zScale = this.isometric ? 0.92 : 0.0;
      return {
        x: this.canvas.width * 0.5 + rx * this.cam.zoom,
        y: this.canvas.height * 0.5 + (ry * tilt - wz * zScale) * this.cam.zoom,
        depth: ry,
      };
    }

    panByScreen(dsx, dsy) {
      const tilt = this.isometric ? this.cam.tilt : 1.0;
      const drx = -dsx / this.cam.zoom;
      const dry = -dsy / (this.cam.zoom * tilt);
      const ang = this.isometric ? this.cam.yaw : 0;
      const c = Math.cos(ang), s = Math.sin(ang);
      this.cam.x += drx * c + dry * s;
      this.cam.y += -drx * s + dry * c;
    }

    _drawPoly(ctx, pts, fill, stroke, lw = 1) {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        if (i === 0) ctx.moveTo(pts[i].x, pts[i].y);
        else ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
    }

    render() {
      const ctx = this.ctx;
      const w = this.canvas.width, h = this.canvas.height;
      const st = this.theme;
      const z = this.cam.zoom;
      const P = this.sim.progress;

      // 1. Background (switches to crisp dark transport-engineering map in Highway Focus mode!)
      ctx.fillStyle = this.highwayFocus ? '#131922' : st.bg;
      ctx.fillRect(0, 0, w, h);

      // 2. Resource Deposit Ground Patches for Distant Resource Towns
      for (const hb of this.field.hubs) {
        if (hb.role === 'main') continue;
        const pts = [];
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const wob = 1 + 0.14 * Math.sin(i * 3 + hb.x * 0.01);
          pts.push(this.project(hb.x + Math.cos(a) * hb.radius * 0.72 * wob, hb.y + Math.sin(a) * hb.radius * 0.72 * wob, 0));
        }
        this._drawPoly(ctx, pts, `${hb.color}38`, `${hb.accent}99`, 1.4);
      }

      // 2.2 Open-Field Modern Farmland & Low-Rise Agricultural Center Towns!
      if (this.showFarmland && !this.highwayFocus && this.sim.farmland) this._drawFarmland(ctx, z, P);

      // 2.5 Optional Population & Job Distribution Heatmaps (Audit Layers!)
      if (this.showAttractMap) this._drawAttractionMap(ctx, z);
      if (this.showPopHeatmap) this._drawDemandHeatmap(ctx, 'pop', z);
      if (this.showJobHeatmap) this._drawDemandHeatmap(ctx, 'jobs', z);

      // 3. Optional Tensor Cross-Field overlay
      if (this.showCrossField) this._drawCrossField(ctx);
      if (this.showFarmTensor) this._drawFarmTensorField(ctx);

      // 4. Progressive 3-Tier Tensor Roads (ghosted to subtle blueprint in Highway Focus mode)
      if (this.highwayFocus) {
        ctx.save(); ctx.globalAlpha = 0.18;
        this._drawProgressiveRoads(ctx, 'arterial', Math.max(1.0, 3.0 * z), '#64748b', '#1e293b', P);
        this._drawProgressiveRoads(ctx, 'major', Math.max(1.4, 4.5 * z), '#94a3b8', '#1e293b', P);
        ctx.restore();
      } else {
        if (z > 0.16) this._drawProgressiveRoads(ctx, 'minor', Math.max(0.9, 2.7 * z), st.minor, st.casing, P);
        this._drawProgressiveRoads(ctx, 'arterial', Math.max(1.4, 5.2 * z), st.arterial, st.casing, P);
        this._drawProgressiveRoads(ctx, 'major', Math.max(2.2, 8.4 * z), st.major, st.casing, P);
      }

      // 5. Progressive Regional Highways
      this._drawProgressiveHighways(ctx, st, z, P);

      // 6. Elevated 3/4/5-Way Spiral Interchanges (drawn with clean green buffer + sweeping ramps!)
      for (const ic of this.sim.timedInterchanges) {
        if (ic.birthT <= P) this._drawSpiralInterchange(ctx, ic, st, z);
      }

      // 7. Depth-sorted 2.5D Street-Aligned Buildings & Organic Forests (with frustum culling!)
      const drawables = [];
      const pad = 110;
      const inView = (pr) => pr.x > -pad && pr.x < w + pad && pr.y > -pad && pr.y < h + pad;

      if (this.showBuildings && !this.highwayFocus) {
        for (let i = 0; i < this.sim.buildings.length; i++) {
          const b = this.sim.buildings[i];
          if (b.birthT > P) continue;
          const pr = this.project(b.cx, b.cy, 0);
          if (!inView(pr)) continue;
          const age = Math.min(1, (P - b.birthT) / 0.06);
          const mat = b.zone === 'commercial' ? (0.28 + 0.72 * Math.min(1, P / 0.62)) : 1.0;
          drawables.push({ kind: 'building', depth: pr.depth, data: b, curH: b.height * mat * (0.30 + 0.70 * age) });
        }
      }

      for (let i = 0; i < (this.highwayFocus ? 0 : this.sim.trees.length); i++) {
        const t = this.sim.trees[i];
        if (t.r * z < 1.1) continue;
        const pr = this.project(t.x, t.y, 0);
        if (inView(pr)) drawables.push({ kind: 'tree', depth: pr.depth, data: t });
      }

      drawables.sort((a, b) => a.depth - b.depth);
      for (let i = 0; i < drawables.length; i++) {
        const d = drawables[i];
        if (d.kind === 'building') this._drawBuilding(ctx, d.data, d.curH, st);
        else this._drawTree(ctx, d.data, st);
      }

      // 7.5 Optional O-D Population Flow Tendency Map (Directional Flow Arrows + Volume Labels!)
      if (this.showFlowTendency) this._drawFlowTendency(ctx, z);

      // 8. Resource Town & Hub Badges
      for (const hb of this.field.hubs) {
        if (!hb.label || (hb.role === 'new_district' && hb.startT > P)) continue;
        this._drawBadge(ctx, hb.x, hb.y, 34, hb.label, hb.accent);
      }

      if (this.showHandles) this._drawHandles(ctx);
    }

    _drawProgressiveRoads(ctx, tier, widthPx, color, casingColor, P) {
      const w = this.canvas.width, h = this.canvas.height;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';

      const drawPass = (strokeCol, lw) => {
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = lw;
        ctx.beginPath();
        for (let i = 0; i < this.sim.timedRoads.length; i++) {
          const r = this.sim.timedRoads[i];
          if (r.tier !== tier) continue;
          const pts = r.pts;
          for (let j = 0; j < pts.length - 1; j++) {
            const a = pts[j], b = pts[j + 1];
            if (a.birthT > P && b.birthT > P) continue;
            let x0 = a.x, y0 = a.y, x1 = b.x, y1 = b.y;
            if (!(a.birthT <= P && b.birthT <= P)) {
              const lo = a.birthT <= P ? a : b;
              const hi = a.birthT <= P ? b : a;
              const frac = Math.max(0, Math.min(1, (P - lo.birthT) / Math.max(0.001, hi.birthT - lo.birthT)));
              x0 = lo.x; y0 = lo.y;
              x1 = lo.x + (hi.x - lo.x) * frac;
              y1 = lo.y + (hi.y - lo.y) * frac;
            }
            const p0 = this.project(x0, y0, 0);
            const p1 = this.project(x1, y1, 0);
            if ((p0.x < -40 && p1.x < -40) || (p0.x > w + 40 && p1.x > w + 40) || (p0.y < -40 && p1.y < -40) || (p0.y > h + 40 && p1.y > h + 40)) continue;
            ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
          }
        }
        ctx.stroke();
      };

      if (this.cam.zoom > 0.26) drawPass(casingColor, widthPx + 1.8);
      drawPass(color, widthPx);
    }

    _drawProgressiveHighways(ctx, st, z, P) {
      const active = this.sim.timedHighways.filter((hw) => hw.birthT <= P);
      if (!active.length) return;
      const widthPx = Math.max(3.2, 13.0 * z);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';

      const traceAll = () => {
        ctx.beginPath();
        for (const hw of active) {
          const age = Math.min(1, (P - hw.birthT) / 0.14);
          const maxIdx = Math.max(1, Math.floor((hw.pts.length - 1) * age));
          for (let i = 0; i <= maxIdx; i++) {
            const p = this.project(hw.pts[i].x, hw.pts[i].y, hw.pts[i].z || 2.2);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
        }
      };

      if (this.highwayFocus) {
        // Color-code by functional highway class & VCR load:
        // Red/Orange = Core Congestion-Relief Expressway, Gold = Inner Tangent Ring, Cyan = Regional Resource Trunk
        for (const hw of active) {
          const age = Math.min(1, (P - hw.birthT) / 0.14);
          const maxIdx = Math.max(1, Math.floor((hw.pts.length - 1) * age));
          const col = hw.kind === 'urban_relief' ? '#f97316' : hw.kind === 'feeder' ? '#facc15' : '#38bdf8';
          ctx.beginPath();
          for (let i = 0; i <= maxIdx; i++) {
            const p = this.project(hw.pts[i].x, hw.pts[i].y, hw.pts[i].z || 2.2);
            if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
          }
          ctx.strokeStyle = `${col}33`; ctx.lineWidth = widthPx + 9; ctx.stroke();
          ctx.strokeStyle = col; ctx.lineWidth = Math.max(3.5, widthPx * 0.9); ctx.stroke();
        }
        // Draw O-D Population/Job Demand Nodes driving the highway pressure solver!
        for (const dn of this.field.highwayNet.demandNodes) {
          const dp = this.project(dn.x, dn.y, 14);
          const rad = dn.kind === 'cbd' ? 14 : dn.kind === 'town' ? 11 : 8;
          ctx.fillStyle = dn.kind === 'cbd' ? 'rgba(249,115,22,0.85)' : dn.kind === 'town' ? 'rgba(56,189,248,0.85)' : 'rgba(250,204,21,0.75)';
          ctx.beginPath(); ctx.arc(dp.x, dp.y, rad, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6; ctx.stroke();
        }
        // Highlight every active interchange node with its way-count badge
        for (const ic of this.sim.timedInterchanges) {
          if (ic.birthT <= P) {
            this._drawBadge(ctx, ic.x, ic.y, 26, `${ic.degree}向立交`, '#facc15');
          }
        }
      } else {
        traceAll(); ctx.strokeStyle = st.highwayCasing; ctx.lineWidth = widthPx + 3.0; ctx.stroke();
        traceAll(); ctx.strokeStyle = st.highway; ctx.lineWidth = widthPx; ctx.stroke();
        traceAll(); ctx.strokeStyle = st.highwayMedian; ctx.lineWidth = Math.max(1.0, widthPx * 0.16); ctx.stroke();
      }
    }

    // Real Topological 3/4/5-Way Interchange Ramps (ZERO green-circle sticker! Ramps weld tangentially to highways!)
    _drawSpiralInterchange(ctx, ic, st, z) {
      const centerP = this.project(ic.x, ic.y, 0);
      if (centerP.x < -220 || centerP.x > this.canvas.width + 220 || centerP.y < -220 || centerP.y > this.canvas.height + 220) return;

      const rampW = Math.max(2.0, 6.8 * z);
      // Draw ramps sorted by peak elevation so Level-3 flyovers always pass cleanly OVER ground & Level-2 roads!
      const sortedRamps = (ic.ramps || []).slice().sort((a, b) => a.peakZ - b.peakZ);

      for (const ramp of sortedRamps) {
        const pts = ramp.pts;
        if (!pts || pts.length < 2) continue;

        // 1. Drop shadow + bridge piers for elevated flyovers (z > 4.5m)
        if (ramp.peakZ > 4.5) {
          ctx.strokeStyle = 'rgba(18, 22, 28, 0.22)';
          ctx.lineWidth = rampW + 2.2;
          ctx.beginPath();
          pts.forEach((p, i) => {
            const sp = this.project(p.x + 5, p.y + 5, 0.2);
            if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
          });
          ctx.stroke();

          // Concrete bridge piers under elevated mid-span
          ctx.strokeStyle = '#9ca3af';
          ctx.lineWidth = Math.max(1.5, 3.2 * z);
          ctx.beginPath();
          for (let k = 4; k < pts.length - 4; k += 5) {
            if (pts[k].z > 5.0) {
              const bot = this.project(pts[k].x, pts[k].y, 0);
              const top = this.project(pts[k].x, pts[k].y, pts[k].z - 0.6);
              ctx.moveTo(bot.x, bot.y); ctx.lineTo(top.x, top.y);
            }
          }
          ctx.stroke();
        }

        // 2. Viaduct concrete guardrail casing
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.strokeStyle = st.highwayCasing;
        ctx.lineWidth = rampW + 2.4;
        ctx.beginPath();
        pts.forEach((p, i) => {
          const sp = this.project(p.x, p.y, p.z);
          if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        });
        ctx.stroke();

        // 3. Dark asphalt ramp deck
        ctx.strokeStyle = st.highway;
        ctx.lineWidth = rampW;
        ctx.stroke();

        // 4. Center guide line on flyovers
        if (ramp.peakZ > 4.5) {
          ctx.strokeStyle = st.highwayMedian;
          ctx.lineWidth = Math.max(0.8, rampW * 0.14);
          ctx.stroke();
        }
      }
    }

    _drawBuilding(ctx, b, h, st) {
      let wallBase, roofBase;
      if (b.isGlass && h > 23) { wallBase = st.roofs.glassWall; roofBase = st.roofs.glassRoof; }
      else {
        const wl = st.walls[b.zone] || st.walls.residential;
        const rl = st.roofs[b.zone] || st.roofs.residential;
        wallBase = wl[b.variant % wl.length];
        roofBase = rl[b.variant % rl.length];
      }

      if (b.roofType === 'silo' || b.roofType === 'tank') {
        const r = b.w * 0.44 * this.cam.zoom;
        if (r < 0.7) return;
        const bot = this.project(b.cx, b.cy, 0);
        const top = this.project(b.cx, b.cy, h);
        const tilt = this.isometric ? this.cam.tilt : 1;
        ctx.fillStyle = shadeHex(wallBase, 0.88);
        ctx.strokeStyle = st.ink; ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.ellipse(bot.x, bot.y, r, r * tilt, 0, 0, Math.PI);
        ctx.lineTo(top.x - r, top.y);
        ctx.ellipse(top.x, top.y, r, r * tilt, 0, Math.PI, 0, true);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = roofBase;
        ctx.beginPath(); ctx.ellipse(top.x, top.y, r, r * tilt, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        return;
      }

      const bot = b.poly.map((p) => this.project(p.x, p.y, 0));
      const top = b.poly.map((p) => this.project(p.x, p.y, h));

      if (this.isometric) {
        const shades = [0.96, 0.78, 0.84, 1.02];
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4;
          const vx = bot[j].x - bot[i].x, vy = bot[j].y - bot[i].y;
          const wx = top[i].x - bot[i].x, wy = top[i].y - bot[i].y;
          if (vx * wy - vy * wx > 0) {
            this._drawPoly(ctx, [bot[i], bot[j], top[j], top[i]], shadeHex(wallBase, shades[i]), st.ink, 0.55);
          }
        }
      }

      if ((b.roofType === 'gable' || b.roofType === 'timber') && this.isometric && this.cam.zoom > 0.34) {
        const p = b.poly;
        const m0 = { x: (p[0].x + p[3].x) * 0.5, y: (p[0].y + p[3].y) * 0.5 };
        const m1 = { x: (p[1].x + p[2].x) * 0.5, y: (p[1].y + p[2].y) * 0.5 };
        const rA = this.project(m0.x, m0.y, h + Math.min(b.w, b.d) * 0.26);
        const rB = this.project(m1.x, m1.y, h + Math.min(b.w, b.d) * 0.26);
        this._drawPoly(ctx, [top[0], top[1], rB, rA], shadeHex(roofBase, 1.07), st.ink, 0.55);
        this._drawPoly(ctx, [top[3], top[2], rB, rA], shadeHex(roofBase, 0.84), st.ink, 0.55);
      } else {
        this._drawPoly(ctx, top, roofBase, st.ink, 0.55);
      }
    }

    _drawTree(ctx, t, st) {
      const p = this.project(t.x, t.y, 0);
      const r = t.r * this.cam.zoom;
      ctx.fillStyle = st.treeDark;
      ctx.beginPath(); ctx.arc(p.x, p.y - r * 0.4, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = st.treeLight;
      ctx.beginPath(); ctx.arc(p.x - r * 0.2, p.y - r * 0.65, r * 0.68, 0, Math.PI * 2); ctx.fill();
    }

    _drawCrossField(ctx) {
      const step = 110;
      ctx.lineWidth = 1.0;
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.32)';
      ctx.beginPath();
      for (let wx = -1800; wx <= 1800; wx += step) {
        for (let wy = -1400; wy <= 1400; wy += step) {
          const p = this.project(wx, wy, 0);
          if (p.x < -20 || p.x > this.canvas.width + 20 || p.y < -20 || p.y > this.canvas.height + 20) continue;
          const v = this.field.sample(wx, wy).getMajor();
          const p2 = this.project(wx + v.x * 26, wy + v.y * 26, 0);
          ctx.moveTo(p.x, p.y); ctx.lineTo(p2.x, p2.y);
        }
      }
      ctx.stroke();
    }

    _drawBadge(ctx, wx, wy, wz, text, borderColor) {
      const p = this.project(wx, wy, wz);
      if (p.x < -100 || p.x > this.canvas.width + 100 || p.y < -30 || p.y > this.canvas.height + 30) return;
      ctx.font = '600 11px system-ui, -apple-system, sans-serif';
      const tw = ctx.measureText(text).width + 14;
      ctx.fillStyle = 'rgba(18, 22, 28, 0.85)';
      ctx.beginPath(); ctx.roundRect(p.x - tw * 0.5, p.y - 10, tw, 20, 5); ctx.fill();
      ctx.strokeStyle = borderColor; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#f8fafc'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, p.x, p.y);
    }

    _drawFarmland(ctx, z, P) {
      const fl = this.sim.farmland;
      if (!fl) return;
      const w = this.canvas.width, h = this.canvas.height;
      const pad = 220;

      // 1. Un-sliced Common Pastures (公共牧场)
      if (fl.pastures && fl.pastures.length) {
        for (let i = 0; i < fl.pastures.length; i++) {
          const ps = fl.pastures[i];
          if (ps.birthT > P || P >= ps.retireT) continue;
          const cp = this.project(ps.cx, ps.cy, 0);
          if (cp.x < -pad || cp.x > w + pad || cp.y < -pad || cp.y > h + pad) continue;
          const age = Math.min(1, (P - ps.birthT) / 0.14);
          const retireFade = ps.retireT < 1.5 ? Math.max(0, Math.min(1, (ps.retireT - P) / 0.05)) : 1;
          ctx.save();
          ctx.globalAlpha = (0.32 + 0.58 * age) * retireFade;
          const pts = ps.poly.map((p) => this.project(p.x, p.y, 0));
          this._drawPoly(ctx, pts, '#c4ce6c', '#6e8740', Math.max(0.8, 1.5 * z));
          ctx.restore();
        }
      }

      // 2. Non-Rectangular Batch-Parallel Open-Field Strips (plowed -> sprouting -> mature, retiring cleanly under urban sprawl!)
      const soilCol = '#967d58';
      const sproutCol = '#8ab052';
      const cropFill = {
        wheat: '#e0c662', barley: '#9ec260', rye: '#cca962', oats: '#b5cc6a', fallow: '#ad966c',
        corn: '#749e44', canola: '#e5ca48', soy: '#8cb050', tilled: '#8f7958',
      };
      const cropStripe = {
        wheat: '#bfa342', barley: '#7fa144', rye: '#ab8a44', oats: '#94ad4c', fallow: '#8c754d',
        corn: '#577d2e', canola: '#c2a62b', soy: '#6e8f38', tilled: '#705c40',
      };

      for (let i = 0; i < fl.parcels.length; i++) {
        const f = fl.parcels[i];
        if (f.birthT > P || P >= f.retireT) continue;
        const cp = this.project(f.cx, f.cy, 0);
        if (cp.x < -pad || cp.x > w + pad || cp.y < -pad || cp.y > h + pad) continue;

        const age = Math.min(1, (P - f.birthT) / 0.14);
        const retireFade = f.retireT < 1.5 ? Math.max(0, Math.min(1, (f.retireT - P) / 0.05)) : 1;
        const alpha = (0.30 + 0.66 * Math.min(1, age * 1.4)) * retireFade;
        if (alpha < 0.05) continue;

        const pts = f.poly.map((p) => this.project(p.x, p.y, 0));
        let fillCol = soilCol, stripeCol = '#755f3e';
        if (age >= 0.68) {
          fillCol = f.tenure === 'demesne' ? '#ebd063' : (cropFill[f.crop] || cropFill.wheat);
          stripeCol = cropStripe[f.crop] || cropStripe.wheat;
        } else if (age >= 0.34) {
          fillCol = (f.crop === 'tilled' || f.crop === 'fallow') ? soilCol : sproutCol;
          stripeCol = '#6e8f3d';
        }

        ctx.save();
        ctx.globalAlpha = alpha;
        // Narrow low grass balk (低矮窄草埂); warm gold accent on Lord's Demesne!
        const balkCol = f.tenure === 'demesne' ? '#9e8438' : '#7f9650';
        this._drawPoly(ctx, pts, fillCol, balkCol, Math.max(0.55, (f.tenure === 'demesne' ? 1.3 : 0.85) * Math.min(1.4, z * 1.8)));

        // Clipped tensor-aligned plowed furrows inside arbitrary convex polygons!
        if (z > 0.20 && pts.length >= 3) {
          ctx.save();
          ctx.beginPath();
          for (let pi = 0; pi < pts.length; pi++) {
            if (pi === 0) ctx.moveTo(pts[pi].x, pts[pi].y); else ctx.lineTo(pts[pi].x, pts[pi].y);
          }
          ctx.closePath();
          ctx.clip();
          const ux = Math.cos(f.angle), uy = Math.sin(f.angle);
          const vx = -uy, vy = ux;
          ctx.strokeStyle = stripeCol;
          ctx.lineWidth = Math.max(0.55, 0.85 * Math.min(1.2, z * 1.5));
          ctx.beginPath();
          const span = f.isMedieval ? 130 : 210;
          const gap = f.isMedieval ? 9.5 : 15;
          for (let off = -75; off <= 75; off += gap) {
            const ox = f.cx + vx * off, oy = f.cy + vy * off;
            const pA = this.project(ox - ux * span, oy - uy * span, 0);
            const pB = this.project(ox + ux * span, oy + uy * span, 0);
            ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y);
          }
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }

      // 3. Timber Barns (Medieval) / Grain Silos & Farmhouses (Modern)
      if (z > 0.18 && fl.barns) {
        for (let i = 0; i < fl.barns.length; i++) {
          const bn = fl.barns[i];
          if (bn.birthT > P || P >= bn.retireT) continue;
          const p0 = this.project(bn.x, bn.y, 0);
          if (p0.x < -40 || p0.x > w + 40 || p0.y < -40 || p0.y > h + 40) continue;
          if (bn.kind === 'silo') {
            const r = Math.max(2.2, 6.5 * z);
            const pT = this.project(bn.x, bn.y, 14);
            ctx.fillStyle = '#dce2e8'; ctx.strokeStyle = '#5c6670'; ctx.lineWidth = 0.8;
            ctx.fillRect(p0.x - r, pT.y, r * 2, p0.y - pT.y);
            ctx.beginPath(); ctx.ellipse(pT.x, pT.y, r, r * 0.55, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          } else {
            const bw = bn.kind === 'barn' ? 11 : 15, bd = bn.kind === 'barn' ? 7 : 10, bh = bn.kind === 'barn' ? 7 : 8.5;
            const c = Math.cos(bn.angle), s = Math.sin(bn.angle), hw = bw * 0.5, hd = bd * 0.5;
            const poly = [
              { x: bn.x - hw * c + hd * s, y: bn.y - hw * s - hd * c },
              { x: bn.x + hw * c + hd * s, y: bn.y + hw * s - hd * c },
              { x: bn.x + hw * c - hd * s, y: bn.y + hw * s + hd * c },
              { x: bn.x - hw * c - hd * s, y: bn.y - hw * s + hd * c },
            ];
            this._drawPoly(ctx, poly.map((p) => this.project(p.x, p.y, bh)), bn.kind === 'barn' ? '#8c5339' : '#b84c38', '#4f3a2e', 0.8);
          }
        }
      }

      // 3.8 Modern 2-Lane Agricultural Freight Roads (农业小镇连通高速网的现代货运公路!)
      if (!this.sim.isMedieval && fl.agriRoads && fl.agriRoads.length) {
        ctx.save();
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (const ar of fl.agriRoads) {
          if (ar.birthT > P) continue;
          const age = Math.min(1, (P - ar.birthT) / 0.14);
          const maxI = Math.max(1, Math.floor((ar.pts.length - 1) * age));
          ctx.beginPath();
          for (let i = 0; i <= maxI; i++) {
            const p = this.project(ar.pts[i].x, ar.pts[i].y, 0.3);
            if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
          }
          ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = Math.max(3.2, 10.5 * z); ctx.stroke();
          ctx.strokeStyle = '#475569'; ctx.lineWidth = Math.max(2.2, 7.6 * z); ctx.stroke();
          ctx.setLineDash([Math.max(3, 8 * z), Math.max(3, 7 * z)]);
          ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = Math.max(0.8, 1.3 * z); ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }

      // 4. Modern Agricultural Center Towns (🚜 现代农垦中心小镇: low-rise farmhouses, steel hangars, greenhouses & grain silos!)
      if (!this.sim.isMedieval && fl.agriTowns && fl.agriTowns.length) {
        for (let ai = 0; ai < fl.agriTowns.length; ai++) {
          const at = fl.agriTowns[ai];
          if (at.birthT > P) continue;
          const cp = this.project(at.x, at.y, 0);
          if (cp.x < -220 || cp.x > w + 220 || cp.y < -220 || cp.y > h + 220) continue;

          // Rural town paved streets
          ctx.save();
          ctx.lineCap = 'round';
          for (const stPts of at.streets) {
            const p0 = this.project(stPts[0].x, stPts[0].y, 0.3);
            const p1 = this.project(stPts[1].x, stPts[1].y, 0.3);
            ctx.strokeStyle = '#64748b'; ctx.lineWidth = Math.max(2.2, 7.5 * z);
            ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
            ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = Math.max(1.4, 5.2 * z);
            ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
          }
          ctx.restore();

          // Low-rise farmhouses, machinery hangars & glass greenhouses (ZERO skyscrapers!)
          for (const hs of at.houses) {
            if (hs.birthT > P) continue;
            const bot = hs.poly.map((p) => this.project(p.x, p.y, 0));
            const top = hs.poly.map((p) => this.project(p.x, p.y, hs.h));
            const wallCol = hs.kind === 'greenhouse' ? '#bae6fd' : '#f1f5f9';
            const roofCol = hs.kind === 'greenhouse' ? '#e0f2fe' : hs.kind === 'hangar' ? '#475569' : '#c2593f';
            for (let i = 0; i < 4; i++) {
              const j = (i + 1) % 4;
              const vx = bot[j].x - bot[i].x, vy = bot[j].y - bot[i].y;
              const wx = top[i].x - bot[i].x, wy = top[i].y - bot[i].y;
              if (vx * wy - vy * wx > 0) this._drawPoly(ctx, [bot[i], bot[j], top[j], top[i]], wallCol, '#475569', 0.7);
            }
            this._drawPoly(ctx, top, roofCol, '#475569', 0.7);
          }

          // White Cylindrical Grain Silos
          for (const sl of at.silos) {
            const p0 = this.project(sl.x, sl.y, 0), pT = this.project(sl.x, sl.y, 18);
            const r = Math.max(2.5, 6.8 * z);
            ctx.fillStyle = '#e2e8f0'; ctx.strokeStyle = '#475569'; ctx.lineWidth = 0.8;
            ctx.fillRect(p0.x - r, pT.y, r * 2, p0.y - pT.y);
            ctx.beginPath(); ctx.ellipse(pT.x, pT.y, r, r * 0.55, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          }

          this._drawBadge(ctx, at.x, at.y, 26, at.label, '#22c55e');
        }
      }
    }

    // Dedicated Agricultural Tensor Field Visualizer (golden-amber major + emerald minor crosses + estate field sources!)
    _drawFarmTensorField(ctx) {
      const fl = this.sim.farmland;
      if (!fl || !fl.farmField) return;
      const bnd = this.sim.gen.bounds;
      const step = this.sim.isMedieval ? 115 : 200;
      const len = step * 0.36;
      const w = this.canvas.width, h = this.canvas.height;

      ctx.save();
      ctx.lineWidth = 1.35;
      for (let x = -bnd.halfW + step; x < bnd.halfW; x += step) {
        for (let y = -bnd.halfH + step; y < bnd.halfH; y += step) {
          const p0 = this.project(x, y, 2);
          if (p0.x < -30 || p0.x > w + 30 || p0.y < -30 || p0.y > h + 30) continue;
          const t = fl.sampleFarmTensor(x, y);
          // Major axis (furrow / primary strip direction): warm bright gold
          const pMajA = this.project(x - t.major.x * len, y - t.major.y * len, 2);
          const pMajB = this.project(x + t.major.x * len, y + t.major.y * len, 2);
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
          ctx.beginPath(); ctx.moveTo(pMajA.x, pMajA.y); ctx.lineTo(pMajB.x, pMajB.y); ctx.stroke();
          // Minor axis (cross-strip hedgerow direction): crisp emerald green
          const pMinA = this.project(x - t.minor.x * len * 0.65, y - t.minor.y * len * 0.65, 2);
          const pMinB = this.project(x + t.minor.x * len * 0.65, y + t.minor.y * len * 0.65, 2);
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.72)';
          ctx.beginPath(); ctx.moveTo(pMinA.x, pMinA.y); ctx.lineTo(pMinB.x, pMinB.y); ctx.stroke();
        }
      }
      // Draw dedicated agricultural estate field-source badges
      for (let i = 0; i < fl.estates.length; i++) {
        const est = fl.estates[i];
        const p = this.project(est.x, est.y, 12);
        if (p.x < -60 || p.x > w + 60 || p.y < -30 || p.y > h + 30) continue;
        ctx.fillStyle = 'rgba(245, 158, 11, 0.92)';
        ctx.beginPath(); ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 1.4; ctx.stroke();
        this._drawBadge(ctx, est.x, est.y, 20, `🌾 农田场源 #${i + 1}`, '#f59e0b');
      }
      ctx.restore();
    }

    // Visualize Unified Urban Attraction (+) vs Repulsion (-) Field!
    // Warm Gold/Green = High Development Attraction (Highway Corridors & Hubs)
    // Crimson Red = Repulsion (Ecological Green Wedges & Interchange Exclusion Zones)
    _drawAttractionMap(ctx, z) {
      const bnd = this.sim.gen.bounds;
      const step = z < 0.25 ? 110 : 75;
      const w = this.canvas.width, h = this.canvas.height;
      const cellW = Math.max(4, step * z * 1.15);
      const cellH = Math.max(4, step * z * (this.isometric ? this.cam.tilt : 1) * 1.15);

      ctx.save();
      for (let wx = -bnd.halfW; wx <= bnd.halfW; wx += step) {
        for (let wy = -bnd.halfH; wy <= bnd.halfH; wy += step) {
          const p = this.project(wx, wy, 0.5);
          if (p.x < -cellW || p.x > w + cellW || p.y < -cellH || p.y > h + cellH) continue;
          const a = this.field.getAttraction(wx, wy);
          if (Math.abs(a) < 0.08) continue;
          if (a > 0) {
            // Positive Attraction: Emerald -> Bright Gold
            const alpha = Math.min(0.62, a * 0.62);
            ctx.fillStyle = a > 0.55 ? `rgba(250, 204, 21, ${alpha})` : `rgba(34, 197, 94, ${alpha})`;
          } else {
            // Negative Repulsion: Deep Crimson Red
            const alpha = Math.min(0.68, Math.abs(a) * 0.68);
            ctx.fillStyle = `rgba(239, 68, 68, ${alpha})`;
          }
          ctx.fillRect(p.x - cellW * 0.5, p.y - cellH * 0.5, cellW, cellH);
        }
      }
      // Label ecological repulsion zones
      for (const rz of (this.field.repulsionZones || [])) {
        this._drawBadge(ctx, rz.x, rz.y, 18, `⛔ ${rz.label}`, '#ef4444');
      }
      ctx.restore();
    }

    // 100% Dynamic Building-Derived Population & Job Heatmaps (grows & shifts live as New Districts rise!)
    _drawDemandHeatmap(ctx, metric, z) {
      const dyn = this.sim.getDynamicDemandAt(this.sim.progress);
      const nodes = dyn.clusters || [];
      if (!nodes.length) return;
      const isPop = metric === 'pop';
      const maxVal = Math.max(100, ...nodes.map((n) => n[metric] || 0));

      ctx.save();
      for (const n of nodes) {
        const val = n[metric] || 0;
        if (val < 60) continue;
        const norm = Math.sqrt(val / maxVal);
        const worldR = (260 + 260 * norm);
        const p = this.project(n.x, n.y, 1);
        const rPx = Math.max(18, worldR * z);

        const grad = ctx.createRadialGradient(p.x, p.y, rPx * 0.08, p.x, p.y, rPx);
        if (isPop) {
          grad.addColorStop(0, `rgba(16, 235, 130, ${0.38 + norm * 0.32})`);
          grad.addColorStop(0.55, `rgba(16, 185, 129, ${0.16 + norm * 0.16})`);
          grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
        } else {
          grad.addColorStop(0, `rgba(244, 63, 148, ${0.40 + norm * 0.34})`);
          grad.addColorStop(0.55, `rgba(192, 38, 211, ${0.16 + norm * 0.16})`);
          grad.addColorStop(1, 'rgba(192, 38, 211, 0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, rPx, rPx * (this.isometric ? this.cam.tilt : 1), 0, 0, Math.PI * 2);
        ctx.fill();

        if (norm > 0.32) {
          const yOff = isPop ? -14 : 14;
          const labelVal = val >= 10000 ? `${(val / 10000).toFixed(1)}万` : `${Math.round(val / 100) / 10}k`;
          const txt = `${isPop ? '👥' : '💼'} ${labelVal}`;
          ctx.font = '700 10px system-ui, -apple-system, sans-serif';
          const tw = ctx.measureText(txt).width + 9;
          ctx.fillStyle = isPop ? 'rgba(6, 78, 59, 0.86)' : 'rgba(112, 26, 117, 0.86)';
          ctx.beginPath(); ctx.roundRect(p.x - tw * 0.5, p.y + yOff - 8, tw, 16, 4); ctx.fill();
          ctx.strokeStyle = isPop ? '#34d399' : '#f472b6'; ctx.lineWidth = 1; ctx.stroke();
          ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(txt, p.x, p.y + yOff);
        }
      }
      ctx.restore();
    }

    // 100% Dynamic Live O-D Flow Tendency Map computed from currently active buildings!
    _drawFlowTendency(ctx, z) {
      const dyn = this.sim.getDynamicDemandAt(this.sim.progress);
      const flows = dyn.flows || [];
      if (!flows.length) return;
      const maxF = flows[0].rawFlow || 1;
      const pulse = (performance.now() * 0.00045) % 1;

      ctx.save();
      for (const f of flows) {
        const norm = Math.max(0.16, f.rawFlow / maxF);
        const p0 = this.project(f.from.x, f.from.y, 18);
        const p1 = this.project(f.to.x, f.to.y, 18);
        const mx = (p0.x + p1.x) * 0.5;
        const my = (p0.y + p1.y) * 0.5 - 24 * Math.max(0.35, z) * norm;

        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.quadraticCurveTo(mx, my, p1.x, p1.y);
        ctx.strokeStyle = `rgba(56, 225, 255, ${0.28 + norm * 0.58})`;
        ctx.lineWidth = 1.4 + norm * 4.8;
        ctx.stroke();

        const t = (pulse + norm * 0.37) % 1;
        const u = 1 - t;
        const ax = u * u * p0.x + 2 * u * t * mx + t * t * p1.x;
        const ay = u * u * p0.y + 2 * u * t * my + t * t * p1.y;
        const tx = 2 * u * (mx - p0.x) + 2 * t * (p1.x - mx);
        const ty = 2 * u * (my - p0.y) + 2 * t * (p1.y - my);
        const ang = Math.atan2(ty, tx);
        const sz = 4.2 + norm * 4.2;

        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.moveTo(sz, 0);
        ctx.lineTo(-sz * 0.7, -sz * 0.55);
        ctx.lineTo(-sz * 0.7, sz * 0.55);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    _drawHandles(ctx) {
      for (const bf of this.field.basisFields) {
        const p = this.project(bf.x, bf.y, 20);
        ctx.fillStyle = bf.type === 'radial' ? 'rgba(234,88,12,0.88)' : 'rgba(37,99,235,0.88)';
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = '700 9px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(bf.type === 'radial' ? '环' : '格', p.x, p.y);
      }
    }
  }

  window.TensorCityRenderer = TensorCityRenderer;
})();
