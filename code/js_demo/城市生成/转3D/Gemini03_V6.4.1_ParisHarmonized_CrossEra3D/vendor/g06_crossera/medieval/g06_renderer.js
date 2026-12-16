// ============================================================================
// Gemini06 Medieval Town Web — High-DPI Cartographic & Engineering Renderer
// Skins: 'parchment' (Candlebark) | 'native' (Infinite Plains) | 'debug' (3-Tier)
// ============================================================================
(function (global) {
  'use strict';

  class TownRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.camera = { x: 0, y: 0, zoom: 1.0 };
      this.skin = 'parchment';
      this.showRoadOverlay = false;
      this.progress = 1.0;
      this.town = null;
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.width = 1280;
      this.height = 800;
    }

    resize() {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      this.width = Math.max(320, Math.floor(rect.width));
      this.height = Math.max(320, Math.floor(rect.height));
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.canvas.style.width = `${this.width}px`;
      this.canvas.style.height = `${this.height}px`;
      this.render();
    }

    fitToTown(town) {
      if (!town || !town.buildings.length) {
        this.camera = { x: 0, y: 0, zoom: 1.0 };
        return;
      }
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const b of town.buildings) {
        for (const p of b.poly) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
      }
      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      const spanX = Math.max(260, maxX - minX + 120);
      const spanY = Math.max(260, maxY - minY + 120);
      // Slight left offset on wide screens so the top-right panel never overlaps the town
      const usableW = this.width > 960 ? this.width - 280 : this.width;
      const z = Math.min(usableW / spanX, this.height / spanY) * 0.94;
      this.camera.zoom = Math.max(0.22, Math.min(3.5, z));
      this.camera.x = cx + (this.width > 960 ? 110 / this.camera.zoom : 0);
      this.camera.y = cy;
    }

    setTown(town, resetCamera = false) {
      this.town = town;
      if (resetCamera) this.fitToTown(town);
      this.render();
    }

    worldToScreen(wx, wy) {
      return {
        x: (wx - this.camera.x) * this.camera.zoom + this.width * 0.5,
        y: (wy - this.camera.y) * this.camera.zoom + this.height * 0.5,
      };
    }

    render() {
      const ctx = this.ctx;
      const w = this.width, h = this.height, dpr = this.dpr;
      const town = this.town;
      const skin = this.skin;
      const prog = this.progress;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1) Background fill
      if (skin === 'parchment') {
        const grad = ctx.createRadialGradient(w * 0.45, h * 0.5, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
        grad.addColorStop(0, '#fbf3d8');
        grad.addColorStop(1, '#efe1b9');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      } else if (skin === 'native') {
        const grad = ctx.createRadialGradient(w * 0.45, h * 0.5, 50, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
        grad.addColorStop(0, '#96af78');
        grad.addColorStop(1, '#7c9661');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      } else {
        ctx.fillStyle = '#101622';
        ctx.fillRect(0, 0, w, h);
      }

      if (!town) {
        ctx.restore();
        return;
      }

      // 2) Subtle cartographic / engineering grid
      this._drawGrid(ctx, w, h, skin);

      // 3) World-space transform
      ctx.save();
      ctx.translate(w * 0.5, h * 0.5);
      ctx.scale(this.camera.zoom, this.camera.zoom);
      ctx.translate(-this.camera.x, -this.camera.y);

      // 4) Farm strips (Parchment & Native)
      if (skin !== 'debug') {
        this._drawFarmStrips(ctx, town, skin, prog);
      }

      // 5) Warm town paving under urban blocks (Native only)
      if (skin === 'native') {
        this._drawNativePaving(ctx, town, prog);
      }

      // 6) Debug blocks (Debug only)
      if (skin === 'debug') {
        this._drawDebugBlocks(ctx, town, prog);
      }

      // 7) Plaza highlight
      this._drawParks(ctx, town, skin, prog);
      this._drawPlaza(ctx, town, skin, prog);

      // 8) Roads (negative-space country roads in Parchment/Native, full 3-tier color in Debug or Overlay)
      this._drawRoads(ctx, town, skin, prog);

      // 9) Buildings (tight jigsaw roofs)
      this._drawBuildings(ctx, town, skin, prog);

      // 10) Optional 3-Tier Road Overlay on top of Parchment/Native when toggled
      if (skin !== 'debug' && this.showRoadOverlay) {
        this._drawRoadTierOverlay(ctx, town, prog);
      }

      // 11) Trees (Native & soft in Parchment)
      this._drawTrees(ctx, town, skin, prog);

      ctx.restore();

      // 12) Screen-space Cartographic Chrome (Title, Compass Rose, Scale Bar)
      if (skin === 'parchment') {
        this._drawCartographicChrome(ctx, town, w, h);
      } else if (skin === 'debug') {
        this._drawDebugLegend(ctx, w, h);
      }

      ctx.restore();
    }

    _drawGrid(ctx, w, h, skin) {
      const z = this.camera.zoom;
      const stepWorld = z < 0.5 ? 200 : z < 1.2 ? 100 : 50;
      const left = this.camera.x - (w * 0.5) / z;
      const right = this.camera.x + (w * 0.5) / z;
      const top = this.camera.y - (h * 0.5) / z;
      const bottom = this.camera.y + (h * 0.5) / z;

      const x0 = Math.floor(left / stepWorld) * stepWorld;
      const y0 = Math.floor(top / stepWorld) * stepWorld;

      ctx.save();
      ctx.lineWidth = 1;
      ctx.strokeStyle = skin === 'parchment'
        ? 'rgba(138, 114, 72, 0.14)'
        : skin === 'native'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(99, 130, 180, 0.14)';

      ctx.beginPath();
      for (let x = x0; x <= right; x += stepWorld) {
        const sx = (x - this.camera.x) * z + w * 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
      }
      for (let y = y0; y <= bottom; y += stepWorld) {
        const sy = (y - this.camera.y) * z + h * 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(w, sy);
      }
      ctx.stroke();
      ctx.restore();
    }

    _drawFarmStrips(ctx, town, skin, prog) {
      if (prog < 0.35) return;
      const alpha = Math.min(1, (prog - 0.35) / 0.35);
      ctx.save();
      ctx.strokeStyle = skin === 'parchment'
        ? `rgba(148, 132, 90, ${0.28 * alpha})`
        : `rgba(116, 138, 82, ${0.42 * alpha})`;
      ctx.lineWidth = 1.6;
      for (const f of town.farmStrips) {
        ctx.save();
        ctx.translate(f.cx, f.cy);
        ctx.rotate(f.angle);
        const step = f.h / f.lines;
        ctx.beginPath();
        for (let i = 0; i <= f.lines; i++) {
          const y = -f.h * 0.5 + i * step;
          ctx.moveTo(-f.w * 0.5, y);
          ctx.lineTo(f.w * 0.5, y);
        }
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    _drawNativePaving(ctx, town, prog) {
      ctx.save();
      ctx.fillStyle = 'rgba(202, 189, 158, 0.42)';
      for (const blk of town.blocks) {
        if (blk.birthT > prog) continue;
        if (blk.role === 'outskirts') continue;
        const p = blk.poly;
        if (!p || p.length < 3) continue;
        ctx.beginPath();
        ctx.moveTo(p[0].x, p[0].y);
        for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    _drawDebugBlocks(ctx, town, prog) {
      ctx.save();
      for (const blk of town.blocks) {
        if (blk.birthT > prog) continue;
        const p = blk.poly;
        if (!p || p.length < 3) continue;
        ctx.beginPath();
        ctx.moveTo(p[0].x, p[0].y);
        for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y);
        ctx.closePath();
        ctx.fillStyle = blk.role === 'plaza'
          ? 'rgba(250, 204, 21, 0.14)'
          : blk.role === 'core'
          ? 'rgba(56, 189, 248, 0.08)'
          : 'rgba(148, 163, 184, 0.05)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawParks(ctx, town, skin, prog) {
      ctx.save();
      for (const blk of town.blocks) {
        if (blk.role !== 'park' || blk.birthT > prog) continue;
        const p = blk.insetPoly || blk.poly;
        if (!p || p.length < 3) continue;
        ctx.beginPath();
        ctx.moveTo(p[0].x, p[0].y);
        for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y);
        ctx.closePath();
        if (skin === 'parchment') {
          ctx.fillStyle = 'rgba(156, 176, 126, 0.36)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(110, 130, 86, 0.34)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        } else if (skin === 'native') {
          ctx.fillStyle = 'rgba(116, 156, 88, 0.44)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(84, 118, 64, 0.35)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(34, 197, 94, 0.16)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(74, 222, 128, 0.45)';
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawPlaza(ctx, town, skin, prog) {
      const pb = town.plazaBlock;
      if (!pb || pb.birthT > prog || !pb.insetPoly || pb.insetPoly.length < 3) return;
      ctx.save();
      const p = pb.insetPoly;
      ctx.beginPath();
      ctx.moveTo(p[0].x, p[0].y);
      for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y);
      ctx.closePath();
      if (skin === 'parchment') {
        ctx.fillStyle = 'rgba(245, 232, 198, 0.72)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(128, 102, 68, 0.28)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else if (skin === 'native') {
        ctx.fillStyle = '#d8ccb0';
        ctx.fill();
        ctx.strokeStyle = '#b4a585';
        ctx.lineWidth = 1.0;
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawRoads(ctx, town, skin, prog) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (skin === 'debug') {
        // Draw Minor (Green), Arterial (Blue), Major (Red) in crisp engineering hierarchy
        const drawTier = (tier, color, width) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.beginPath();
          for (const s of town.roads) {
            if (s.tier !== tier || s.birthT > prog) continue;
            ctx.moveTo(s.ax, s.ay);
            ctx.lineTo(s.bx, s.by);
          }
          ctx.stroke();
        };
        drawTier('minor', '#22c55e', 1.6);
        drawTier('arterial', '#38bdf8', 3.2);
        drawTier('major', '#ef4444', 6.4);
      } else if (skin === 'parchment') {
        // Candlebark pure negative-space look: only draw crisp thin double-ink country roads outside town
        ctx.strokeStyle = 'rgba(92, 74, 48, 0.45)';
        ctx.lineWidth = 5.4;
        ctx.beginPath();
        for (const s of town.roads) {
          if (!s.isCountry || s.birthT > prog) continue;
          ctx.moveTo(s.ax, s.ay);
          ctx.lineTo(s.bx, s.by);
        }
        ctx.stroke();

        ctx.strokeStyle = '#fbf3d8';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        for (const s of town.roads) {
          if (!s.isCountry || s.birthT > prog) continue;
          ctx.moveTo(s.ax, s.ay);
          ctx.lineTo(s.bx, s.by);
        }
        ctx.stroke();
      } else {
        // Native infinite plains: soft warm dirt/cobble roadbed for all 3 tiers
        const drawNativeTier = (tier, color, width) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.beginPath();
          for (const s of town.roads) {
            if (s.tier !== tier || s.birthT > prog) continue;
            ctx.moveTo(s.ax, s.ay);
            ctx.lineTo(s.bx, s.by);
          }
          ctx.stroke();
        };
        drawNativeTier('minor', 'rgba(196, 182, 150, 0.72)', 1.85);
        drawNativeTier('arterial', 'rgba(216, 203, 172, 0.86)', 3.8);
        drawNativeTier('major', '#e5d8bc', 7.4);
      }
      ctx.restore();
    }

    _drawRoadTierOverlay(ctx, town, prog) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const drawOverlay = (tier, color, width) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        for (const s of town.roads) {
          if (s.tier !== tier || s.birthT > prog) continue;
          ctx.moveTo(s.ax, s.ay);
          ctx.lineTo(s.bx, s.by);
        }
        ctx.stroke();
      };
      drawOverlay('minor', 'rgba(22, 163, 74, 0.85)', 1.6);
      drawOverlay('arterial', 'rgba(37, 99, 235, 0.78)', 2.3);
      drawOverlay('major', 'rgba(220, 38, 38, 0.85)', 3.4);
      ctx.restore();
    }

    _drawBuildings(ctx, town, skin, prog) {
      ctx.save();
      // Subtle cast shadow in Parchment & Native
      if (skin !== 'debug') {
        ctx.fillStyle = skin === 'parchment' ? 'rgba(92, 68, 42, 0.22)' : 'rgba(36, 48, 28, 0.28)';
        for (const b of town.buildings) {
          if (b.birthT > prog) continue;
          const p = b.poly;
          ctx.beginPath();
          ctx.moveTo(p[0].x + 1.1, p[0].y + 1.4);
          for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x + 1.1, p[i].y + 1.4);
          ctx.closePath();
          ctx.fill();
        }
      }

      for (const b of town.buildings) {
        if (b.birthT > prog) continue;
        const p = b.poly;
        ctx.beginPath();
        ctx.moveTo(p[0].x, p[0].y);
        for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y);
        ctx.closePath();

        if (skin === 'parchment') {
          if (b.isLandmark) {
            ctx.fillStyle = '#53514c';
            ctx.fill();
            ctx.strokeStyle = '#33312d';
            ctx.lineWidth = 0.85;
            ctx.stroke();
          } else {
            const l = Math.round(62 + b.shade * 26);
            ctx.fillStyle = `hsl(28, 46%, ${l}%)`;
            ctx.fill();
            ctx.strokeStyle = '#473624';
            ctx.lineWidth = 0.75;
            ctx.stroke();
          }
        } else if (skin === 'native') {
          const l = Math.round(52 + b.shade * 28);
          ctx.fillStyle = b.arch === 'outskirts' ? `hsl(24, 38%, ${l + 4}%)` : `hsl(18, 46%, ${l}%)`;
          ctx.fill();
          ctx.strokeStyle = '#3d281c';
          ctx.lineWidth = 0.75;
          ctx.stroke();
        } else {
          // Debug: color subtly by fronting road tier so 100% frontage is visually inspectable!
          ctx.fillStyle = b.frontTier === 'major'
            ? 'rgba(248, 113, 113, 0.34)'
            : b.frontTier === 'minor'
            ? 'rgba(74, 222, 128, 0.34)'
            : 'rgba(251, 191, 36, 0.26)';
          ctx.fill();
          ctx.strokeStyle = b.frontTier === 'minor' ? 'rgba(134, 239, 172, 0.78)' : 'rgba(226, 232, 240, 0.55)';
          ctx.lineWidth = 0.7;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawTrees(ctx, town, skin, prog) {
      ctx.save();
      for (const t of town.trees) {
        if (t.birthT > prog) continue;
        if (skin !== 'native' && !t.isPark) continue;

        if (skin === 'parchment') {
          ctx.fillStyle = 'rgba(72, 86, 52, 0.22)';
          ctx.beginPath();
          ctx.arc(t.x + 1.1, t.y + 1.3, t.r, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = (t.shade || 0.5) > 0.5 ? '#7c965c' : '#68824c';
          ctx.beginPath();
          ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = 'rgba(58, 74, 42, 0.45)';
          ctx.lineWidth = 0.55;
          ctx.stroke();
        } else if (skin === 'native') {
          ctx.fillStyle = 'rgba(34, 52, 24, 0.26)';
          ctx.beginPath();
          ctx.arc(t.x + 1.0, t.y + 1.2, t.r, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = (t.shade || 0.5) > 0.5 ? '#557b3d' : '#466832';
          ctx.beginPath();
          ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(34, 197, 94, 0.30)';
          ctx.beginPath();
          ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = 'rgba(134, 239, 172, 0.48)';
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawCartographicChrome(ctx, town, w, h) {
      ctx.save();
      // Town title at top-center-left
      const titleX = w > 960 ? (w - 280) * 0.5 : w * 0.5;
      ctx.font = '600 30px Georgia, "Times New Roman", serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#3b2e1e';
      ctx.fillText(town.townName, titleX, 46);

      ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = 'rgba(71, 54, 36, 0.65)';
      ctx.fillText(`SEED: ${town.seedRaw}  ·  ${town.enableMinorRoads ? '3-TIER ROADS' : '2-TIER ROADS'}`, titleX, 64);

      // Scale bar bottom-left (250m & 500m calibrated to camera.zoom)
      const z = this.camera.zoom;
      const barMeters = z < 0.65 ? 500 : 250;
      const barPx = barMeters * z;
      const bx = 28, by = h - 32;
      ctx.strokeStyle = '#3b2e1e';
      ctx.fillStyle = '#3b2e1e';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + barPx, by);
      ctx.moveTo(bx, by - 5); ctx.lineTo(bx, by + 3);
      ctx.moveTo(bx + barPx * 0.5, by - 4); ctx.lineTo(bx + barPx * 0.5, by + 2);
      ctx.moveTo(bx + barPx, by - 5); ctx.lineTo(bx + barPx, by + 3);
      ctx.stroke();

      ctx.font = '11px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('0', bx, by - 9);
      ctx.fillText(`${barMeters / 2}`, bx + barPx * 0.5, by - 9);
      ctx.fillText(`${barMeters} m`, bx + barPx, by - 9);

      // Minimalist compass rose bottom-left (next to scale bar) or bottom-right if space
      const cx = bx + barPx + 46;
      const cy = h - 42;
      if (cx < w - 340) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.strokeStyle = '#473624';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.stroke();
        // North pointer
        ctx.fillStyle = '#473624';
        ctx.beginPath();
        ctx.moveTo(0, -21); ctx.lineTo(4, -4); ctx.lineTo(0, -7); ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, -21); ctx.lineTo(-4, -4); ctx.lineTo(0, -7); ctx.closePath();
        ctx.stroke();
        ctx.font = '700 10px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('N', 0, -24);
        ctx.restore();
      }
      ctx.restore();
    }

    _drawDebugLegend(ctx, w, h) {
      ctx.save();
      const lx = 20, ly = h - 78;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(lx, ly, 276, 58, 8);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 11px system-ui, -apple-system, sans-serif';
      const items = [
        { color: '#ef4444', label: '一级主干 (Red)' },
        { color: '#38bdf8', label: '二级街区 (Blue)' },
        { color: '#22c55e', label: '三级巷道 (Green)' },
      ];
      items.forEach((it, idx) => {
        const ix = lx + 12 + idx * 88;
        ctx.fillStyle = it.color;
        ctx.fillRect(ix, ly + 16, 12, 4);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(it.label.split(' ')[0], ix + 16, ly + 22);
      });
      ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('绿框屋=临三级小巷  红框屋=临主干  黄框屋=临蓝街', lx + 12, ly + 44);
      ctx.restore();
    }
  }

  global.TownRenderer = TownRenderer;
})(window);
