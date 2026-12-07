(function (global) {
  'use strict';
  const NS = (global.EraPCB = global.EraPCB || {});

  class SceneRenderer {
    constructor(glCanvas, overlayCanvas, sim) {
      this.glCanvas = glCanvas;
      this.overlayCanvas = overlayCanvas;
      this.octx = overlayCanvas.getContext('2d');
      this.sim = sim;
      this.engine = new NS.WebGLEngine(glCanvas);
      this.batch = new NS.MeshBatch(32768);

      this.cam = {
        targetX: 0, targetY: 1.5, targetZ: 0,
        distance: 78, azimuth: 0.0, pitch: 0.80,
        fov: 42 * Math.PI / 180
      };

      this.viewProj = NS.Math3D.mat4Identity();
      this.invViewProj = NS.Math3D.mat4Identity();

      this.pcbTheme = false;
      this.showGrid = true;
      this.showLabels = true;
      this.showArrows = true;
      this.selectedNodeId = null;
      this.time = 0;
    }

    fitCameraToLayout(topDown) {
      if (!this.sim.layout) return;
      const b = this.sim.layout.bounds;
      const aspect = Math.max(0.5, this.glCanvas.width / Math.max(1, this.glCanvas.height));
      const baseDist = Math.max(b.halfW / (aspect * 0.42), b.halfD / 0.42) * 0.72;
      this.cam.targetX = 0; this.cam.targetZ = 0;
      this.cam.distance = NS.Math3D.clamp(baseDist, 54, 145);
      this.cam.azimuth = 0.0;
      this.cam.pitch = topDown ? 1.48 : 0.78;
    }

    updateCameraMatrices() {
      const Math3D = NS.Math3D;
      const cp = Math.cos(this.cam.pitch);
      const eye = [
        this.cam.targetX + Math.sin(this.cam.azimuth) * cp * this.cam.distance,
        this.cam.targetY + Math.sin(this.cam.pitch) * this.cam.distance,
        this.cam.targetZ + Math.cos(this.cam.azimuth) * cp * this.cam.distance
      ];
      const aspect = Math.max(0.2, this.glCanvas.width / Math.max(1, this.glCanvas.height));
      const proj = Math3D.mat4Perspective(this.cam.fov, aspect, 1.5, 440);
      const view = Math3D.mat4LookAt(eye, [this.cam.targetX, this.cam.targetY, this.cam.targetZ], [0, 1, 0]);
      this.viewProj = Math3D.mat4Multiply(proj, view);
      this.invViewProj = Math3D.mat4Invert(this.viewProj);
    }

    getLighting(era) {
      if (this.pcbTheme) {
        return {
          sunDir: [0.45, 0.85, 0.35], sunColor: [0.72, 0.82, 0.96],
          skyColor: [0.22, 0.32, 0.48], groundColor: [0.10, 0.14, 0.20], fog: [0.05, 0.08, 0.14]
        };
      }
      if (era === 2) {
        return {
          sunDir: [0.48, 0.82, 0.36], sunColor: [0.96, 0.90, 0.80],
          skyColor: [0.46, 0.56, 0.66], groundColor: [0.28, 0.28, 0.28], fog: [0.68, 0.74, 0.80]
        };
      }
      if (era === 3) {
        return {
          sunDir: [0.48, 0.85, 0.36], sunColor: [0.98, 0.99, 1.00],
          skyColor: [0.48, 0.64, 0.84], groundColor: [0.26, 0.30, 0.34], fog: [0.76, 0.85, 0.94]
        };
      }
      return {
        sunDir: [0.48, 0.82, 0.36], sunColor: [1.00, 0.96, 0.88],
        skyColor: [0.50, 0.66, 0.82], groundColor: [0.30, 0.33, 0.26], fog: [0.74, 0.84, 0.92]
      };
    }

    render(dt) {
      this.time += dt;
      this.updateCameraMatrices();
      const layout = this.sim.layout;
      if (!layout) return;

      const era = layout.product.era;
      const light = this.getLighting(era);
      const b = this.batch;
      b.reset();

      const M = NS.MeshLibrary;
      const Math3D = NS.Math3D;
      const ITEMS = NS.Recipes.ITEMS;

      // 1. Flat Plain / Industrial Concrete / PCB Substrate
      const gw = Math.max(95, layout.bounds.halfW + 38);
      const gd = Math.max(68, layout.bounds.halfD + 30);
      const groundCol = this.pcbTheme ? [0.06, 0.14, 0.15]
        : era === 3 ? [0.42, 0.47, 0.52]
        : era === 2 ? [0.46, 0.48, 0.42]
        : [0.44, 0.60, 0.34];
      b.addQuad([-gw, 0, -gd], [-gw, 0, gd], [gw, 0, gd], [gw, 0, -gd], groundCol, 0);

      const bw = layout.bounds.halfW, bd = layout.bounds.halfD;
      const deckCol = this.pcbTheme ? [0.07, 0.18, 0.17]
        : era === 3 ? [0.50, 0.55, 0.60]
        : era === 2 ? [0.52, 0.52, 0.48]
        : [0.50, 0.64, 0.38];
      const borderCol = this.pcbTheme ? [0.16, 0.78, 0.68] : [0.56, 0.54, 0.48];
      b.addBox(0, 0.02, 0, bw * 2 + 1.2, 0.04, bd * 2 + 1.2, 0, borderCol, this.pcbTheme ? 0.4 : 0);
      b.addBox(0, 0.04, 0, bw * 2, 0.04, bd * 2, 0, deckCol, 0);

      if (this.showGrid) {
        const gridCol = this.pcbTheme ? [0.10, 0.32, 0.30] : [deckCol[0] * 0.90, deckCol[1] * 0.90, deckCol[2] * 0.90];
        const em = this.pcbTheme ? 0.32 : 0.0;
        const step = 4.75;
        for (let gx = -Math.floor(bw / step) * step; gx <= bw; gx += step) {
          b.addBox(gx, 0.065, 0, 0.08, 0.01, bd * 2, 0, gridCol, em);
        }
        for (let gz = -Math.floor(bd / step) * step; gz <= bd; gz += step) {
          b.addBox(0, 0.065, gz, bw * 2, 0.01, 0.08, 0, gridCol, em);
        }
      }

      // 2. Era-Differentiated Orthogonal 90-Degree PCB Logistics Traces!
      for (let i = 0; i < layout.edges.length; i++) {
        const e = layout.edges[i];
        const itemCol = ITEMS[e.item] ? ITEMS[e.item].color : [0.8, 0.8, 0.8];
        const isRel = this.selectedNodeId && (e.from === this.selectedNodeId || e.to === this.selectedNodeId);

        if (e.transport === 'rubber_belt') {
          // ERA 3: 3D Elevated/Modular Rubber Conveyor Belt with Metallic Side Rails & Continuously Rolling Items!
          b.addOrthoBeam(e.points, 0.86, 0.42, 0.44, [0.46, 0.52, 0.58], 0.05); // metallic guide frame
          b.addOrthoBeam(e.points, 0.64, 0.14, 0.68, [0.13, 0.15, 0.19], 0.06); // dark petrochemical rubber belt surface!
          // Continuously moving 3D product crates gliding smoothly along the rubber belt!
          const count = Math.max(4, Math.floor(e.length / 4.2));
          for (let k = 0; k < count; k++) {
            const t = (k / count + this.sim.beltPhase) % 1.0;
            const pt = Math3D.samplePolyline(e.points, t);
            b.addBox(pt.x, 1.02, pt.z, 0.72, 0.52, 0.72, pt.angle, itemCol, isRel ? 0.65 : 0.28);
          }
        } else if (e.transport === 'pipe') {
          // ERA 3: Pressurized Industrial Fluid Pipeline (Crude Oil)
          b.addOrthoBeam(e.points, 0.42, 0.52, 0.78, [0.24, 0.28, 0.34], 0.08);
          // Glowing flow pulse rings inside pipe
          const count = Math.max(3, Math.floor(e.length / 6.0));
          for (let k = 0; k < count; k++) {
            const t = (k / count + this.sim.beltPhase * 1.4) % 1.0;
            const pt = Math3D.samplePolyline(e.points, t);
            b.addBox(pt.x, 0.78, pt.z, 0.96, 0.62, 0.42, pt.angle, [0.95, 0.62, 0.16], 0.85);
          }
        } else if (e.transport === 'steam_rail') {
          // ERA 2: Narrow-Gauge Heavy Iron Railway Track with Wooden Sleepers!
          b.addOrthoTrace(e.points, 1.45, [0.36, 0.34, 0.32], 0, 0.02); // ballast bed
          b.addOrthoTrace(e.points, 0.92, [0.22, 0.24, 0.28], 0, 0.05); // rail corridor
          b.addOrthoTrace(e.points, isRel ? 0.34 : 0.22, itemCol, isRel ? 0.9 : 0.35, 0.08);
          // Cross sleepers
          const sleepers = Math.max(4, Math.floor(e.length / 2.6));
          for (let k = 0; k <= sleepers; k++) {
            const pt = Math3D.samplePolyline(e.points, k / sleepers);
            b.addBox(pt.x, 0.15, pt.z, 2.0, 0.10, 0.32, pt.angle, [0.34, 0.24, 0.15], 0);
          }
        } else {
          // ERA 1 & ERA 2 Road: Clean Cobblestone / Industrial Street
          const curbCol = this.pcbTheme ? [0.14, 0.22, 0.32] : (era === 2 ? [0.38, 0.40, 0.44] : [0.52, 0.48, 0.41]);
          const roadCol = this.pcbTheme ? [0.10, 0.16, 0.24] : (era === 2 ? [0.46, 0.48, 0.52] : [0.64, 0.59, 0.50]);
          b.addOrthoTrace(e.points, 1.35, curbCol, 0, 0.02);
          b.addOrthoTrace(e.points, 1.08, roadCol, 0, 0.04);
          const stripeEm = isRel ? 0.95 : (this.pcbTheme ? 0.75 : 0.32);
          b.addOrthoTrace(e.points, isRel ? 0.34 : 0.24, itemCol, stripeEm, 0.07);
        }

        // Corner solder pads & flow direction arrows
        for (let k = 1; k < e.points.length - 1; k++) {
          const cp = e.points[k];
          b.addCylinder(cp.x, 0.08, cp.z, 0.55, 0.55, 0.09, 8, itemCol, 0.55);
        }
        if (this.showArrows && e.transport !== 'rubber_belt' && e.transport !== 'pipe') {
          const arrowCount = Math.max(2, Math.floor(e.length / 8.0));
          for (let a = 0; a < arrowCount; a++) {
            const t = ((a / arrowCount) + (this.time * 0.28)) % 1.0;
            const pt = Math3D.samplePolyline(e.points, t);
            b.addBox(pt.x, 0.20, pt.z, 0.45, 0.08, 0.72, pt.angle, itemCol, 0.92);
          }
        }
      }

      // 3. Stations
      for (let i = 0; i < layout.nodes.length; i++) {
        const n = layout.nodes[i];
        const st = this.sim.states[n.id];
        M.addStationPad(b, n, n.id === this.selectedNodeId, this.pcbTheme, era);
        M.addStationModel(b, n, st, this.time);

        if (st) {
          const pct = Math3D.clamp(st.progress, 0.04, 1.0);
          const barW = (n.padW - 1.4) * pct;
          const barCol = st.working ? NS.Recipes.STAGE_META[n.def.stage].color : [0.95, 0.32, 0.24];
          b.addBox(n.x - (n.padW - 1.4) * 0.5 + barW * 0.5, 0.37, n.z + n.padD * 0.5 - 0.35, barW, 0.10, 0.32, 0, barCol, 0.85);
        }
      }

      // 4. Discrete Movers (Era 1 Porters/Wheelbarrows/OxCarts + Era 2 Steam Rail/Trucks)
      for (let i = 0; i < this.sim.movers.length; i++) {
        const m = this.sim.movers[i];
        const pt = Math3D.samplePolyline(m.edge.points, m.t);
        const itemCol = ITEMS[m.item] ? ITEMS[m.item].color : [0.9, 0.9, 0.9];
        if (m.transport === 'porter') M.addPorter(b, pt.x, 0.14, pt.z, pt.angle, m.phase, itemCol);
        else if (m.transport === 'wheelbarrow') M.addWheelbarrow(b, pt.x, 0.14, pt.z, pt.angle, m.phase, itemCol);
        else if (m.transport === 'oxcart') M.addOxCart(b, pt.x, 0.14, pt.z, pt.angle, itemCol);
        else if (m.transport === 'steam_rail') M.addSteamRailCart(b, pt.x, 0.16, pt.z, pt.angle, itemCol);
        else if (m.transport === 'steam_truck') M.addSteamTruck(b, pt.x, 0.14, pt.z, pt.angle, itemCol);
      }

      this.engine.renderFrame(this.viewProj, light, b);
      this._renderOverlay2D();
    }

    _renderOverlay2D() {
      const ctx = this.octx;
      const w = this.overlayCanvas.width, h = this.overlayCanvas.height;
      ctx.clearRect(0, 0, w, h);
      if (!this.showLabels || !this.sim.layout) return;

      const dpr = w / Math.max(1, window.innerWidth);
      const Math3D = NS.Math3D;
      const ITEMS = NS.Recipes.ITEMS;
      const STAGE_COLORS = ['#22c55e', '#f59e0b', '#38bdf8', '#a855f7'];

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const drawPill = (sx, sy, text, bg, border, textCol, fontPx) => {
        ctx.font = `700 ${Math.round(fontPx * dpr)}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
        const tw = ctx.measureText(text).width;
        const padX = 7 * dpr, padY = 3.5 * dpr;
        const bw = tw + padX * 2, bh = fontPx * dpr + padY * 2;
        const rx = sx - bw * 0.5, ry = sy - bh * 0.5;
        ctx.fillStyle = bg; ctx.strokeStyle = border; ctx.lineWidth = 1.3 * dpr;
        ctx.beginPath();
        const r = 5 * dpr;
        ctx.moveTo(rx + r, ry); ctx.lineTo(rx + bw - r, ry); ctx.quadraticCurveTo(rx + bw, ry, rx + bw, ry + r);
        ctx.lineTo(rx + bw, ry + bh - r); ctx.quadraticCurveTo(rx + bw, ry + bh, rx + bw - r, ry + bh);
        ctx.lineTo(rx + r, ry + bh); ctx.quadraticCurveTo(rx, ry + bh, rx, ry + bh - r);
        ctx.lineTo(rx, ry + r); ctx.quadraticCurveTo(rx, ry, rx + r, ry);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = textCol; ctx.fillText(text, sx, sy + 0.5 * dpr);
      };

      const nodes = this.sim.layout.nodes;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const isSel = n.id === this.selectedNodeId;
        const sp = Math3D.projectToScreen([n.x, 6.2, n.z], this.viewProj, w, h);
        if (!sp || sp.x < 16 || sp.x > w - 16 || sp.y < 30 || sp.y > h - 30) continue;

        drawPill(
          sp.x, sp.y,
          `S${n.col + 1}·${n.def.name}`,
          isSel ? 'rgba(37, 99, 235, 0.94)' : 'rgba(13, 21, 34, 0.86)',
          isSel ? '#7dd3fc' : STAGE_COLORS[n.def.stage],
          '#f8fafc', isSel ? 11.5 : 10.4
        );
        if (n.def.isOutput) {
          drawPill(sp.x, sp.y - 20 * dpr, `累计产出: ${this.sim.totalProduced} 批`, 'rgba(88, 28, 135, 0.92)', '#c084fc', '#fff', 10);
        }
      }

      const iconMap = {
        porter: '🚶', wheelbarrow: '🛒', oxcart: '🐂',
        steam_rail: '🚂', steam_truck: '🚛',
        rubber_belt: '⚙️', pipe: '🛢️'
      };
      const edges = this.sim.layout.edges;
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const mid = Math3D.samplePolyline(e.points, 0.5);
        const sp = Math3D.projectToScreen([mid.x, 1.5, mid.z], this.viewProj, w, h);
        if (!sp || sp.x < 16 || sp.x > w - 16 || sp.y < 30 || sp.y > h - 30) continue;
        const item = ITEMS[e.item];
        drawPill(sp.x, sp.y, `${iconMap[e.transport] || ''} ${item ? item.name : e.item}`, 'rgba(15, 23, 42, 0.80)', item ? item.hex : '#94a3b8', '#f1f5f9', 9.2);
      }
      ctx.restore();
    }

    pickNode(clientX, clientY) {
      if (!this.sim.layout) return null;
      const rect = this.glCanvas.getBoundingClientRect();
      const dpr = this.glCanvas.width / Math.max(1, rect.width);
      const sx = (clientX - rect.left) * dpr, sy = (clientY - rect.top) * dpr;
      const ray = NS.Math3D.screenToRay(sx, sy, this.glCanvas.width, this.glCanvas.height, this.invViewProj);
      if (Math.abs(ray.dir[1]) < 1e-4) return null;
      const t = (0.35 - ray.origin[1]) / ray.dir[1];
      if (t <= 0) return null;
      const wx = ray.origin[0] + ray.dir[0] * t, wz = ray.origin[2] + ray.dir[2] * t;
      const nodes = this.sim.layout.nodes;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (Math.abs(wx - n.x) <= n.padW * 0.55 && Math.abs(wz - n.z) <= n.padD * 0.55) return n;
      }
      return null;
    }
  }

  NS.SceneRenderer = SceneRenderer;
})(window);
