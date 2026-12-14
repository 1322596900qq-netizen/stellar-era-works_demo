/**
 * @file src/renderer.js
 * @description 双时代地形与张量场融合 Canvas 渲染器 v2.0：
 * 直接复用 Gemini06 v7.2 原版 TownRenderer 绘制管线（100% 还原审核通过的房屋形状、屋顶色阶、
 * 真实 halfW 三级路宽、城内铺装、林荫公园与城外农田），并在底层叠合 Gemini02 4800m 精绘山海地形，
 * 顶层叠合现代张量场三级路网与单侧接管边界。
 */
(function (global) {
  'use strict';

  class CrossEraRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.camX = 0;
      this.camY = 0;
      this.zoom = 0.42; // 4800m 黄金尺度下的默认古镇清晰缩放
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      // 借用原版 Gemini06 TownRenderer 的全套绘制方法（不破坏原版一笔一划）
      this._g06Proto = global.TownRenderer ? global.TownRenderer.prototype : null;

      this.opts = {
        showTensorField: false,
        showFrontierSectors: true,
        showTierDebug: false,
        showHubLabels: true,
      };

      this._resize();
    }

    _resize() {
      const rect = this.canvas.parentElement
        ? this.canvas.parentElement.getBoundingClientRect()
        : { width: window.innerWidth, height: window.innerHeight };
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(320, Math.floor(rect.height));
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.floor(w * this.dpr);
      this.canvas.height = Math.floor(h * this.dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
    }

    worldToScreen(wx, wy) {
      const cx = this.canvas.width * 0.5;
      const cy = this.canvas.height * 0.5;
      const s = this.zoom * this.dpr;
      return {
        x: cx + (wx - this.camX) * s,
        y: cy + (wy - this.camY) * s,
      };
    }

    screenToWorld(sx, sy) {
      const cx = this.canvas.width * 0.5;
      const cy = this.canvas.height * 0.5;
      const s = this.zoom * this.dpr;
      return {
        x: this.camX + (sx * this.dpr - cx) / s,
        y: this.camY + (sy * this.dpr - cy) / s,
      };
    }

    focusTown() {
      this.camX = 0;
      this.camY = 0;
      this.zoom = 0.48;
    }

    focusRegion() {
      this.camX = 0;
      this.camY = 0;
      this.zoom = 0.28;
    }

    render(sim) {
      if (!sim) return;
      const ctx = this.ctx;
      const W = this.canvas.width;
      const H = this.canvas.height;
      const s = this.zoom * this.dpr;

      ctx.save();
      ctx.fillStyle = '#a4bcc4';
      ctx.fillRect(0, 0, W, H);

      // 1. 羊皮纸古地图地形底图（暖米黄羊皮纸陆地 + 等高线山丘 + 复古蓝灰海域 + 制图经纬网格）
      if (sim.bayField && sim.bayField.active) {
        this._renderParchmentTerrain(ctx, sim.bayField, W, H, s);
      }

      // 2. 可选 Debug：地形主导张量场方向十字
      if (this.opts.showTensorField && sim.tensorField) {
        this._drawTensorOverlay(ctx, sim, s);
      }

      // 3. 100% 复用 Gemini06 v7.2 原版世界坐标系渲染管线（房屋形态/屋顶色阶/真实路宽/农田/公园）
      if (this._g06Proto) {
        const townView = sim.getMedievalTownView();
        const skin = this.opts.showTierDebug ? 'debug' : 'parchment';
        const prog = 1.0; // 过滤已由 sim 按原生 birthT 与单侧接管锁精确完成
        const mockSelf = { zoom: this.zoom };

        ctx.save();
        ctx.translate(W * 0.5, H * 0.5);
        ctx.scale(s, s);
        ctx.translate(-this.camX, -this.camY);

        if (skin !== 'debug') {
          this._g06Proto._drawFarmStrips.call(mockSelf, ctx, townView, skin, prog);
          if (skin === 'native') this._g06Proto._drawNativePaving.call(mockSelf, ctx, townView, prog);
        }
        this._g06Proto._drawParks.call(mockSelf, ctx, townView, skin, prog);
        this._g06Proto._drawPlaza.call(mockSelf, ctx, townView, skin, prog);
        this._g06Proto._drawRoads.call(mockSelf, ctx, townView, skin, prog);
        this._g06Proto._drawBuildings.call(mockSelf, ctx, townView, skin, prog);
        this._g06Proto._drawTrees.call(mockSelf, ctx, townView, skin, prog);

        ctx.restore();
      }

      // 3.5 工业化后中世纪二级/三级道路渐进沥青化铺装（覆盖于红瓦路廊，无缝衔接外部沥青路）
      if (sim.industrialized) {
        this._drawUpgradedMedievalAsphalt(ctx, sim, s);
      }

      // 4. 现代张量场三级路网（工业化后激活，统一现代深色沥青配色）
      if (sim.industrialized && sim.streamlines) {
        this._drawModernRoads(ctx, sim, s);
      }

      // 5. 可选 Debug：16 扇区前沿接管状态环
      if (this.opts.showFrontierSectors && sim.frontier) {
        this._drawFrontierOverlay(ctx, sim, s);
      }

      // 6. 工业枢纽铭牌与跨时代接驳口高亮
      if (this.opts.showHubLabels) {
        this._drawHubsAndJunctions(ctx, sim, s);
      }

      ctx.restore();
    }

    _ensureParchmentTerrainCanvas(bf) {
      if (this._parchmentBfRef === bf && this._parchmentCanvas) return this._parchmentCanvas;
      const N = bf.dim || 512;
      const c = document.createElement('canvas');
      c.width = N;
      c.height = N;
      const g = c.getContext('2d');
      const img = g.createImageData(N, N);
      const d = img.data;
      const hm = bf.heightMap;
      const wm = bf.waterMask;
      const mm = bf.mountainMask;

      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const idx = y * N + x;
          const w = wm[idx];
          const h = hm[idx];
          const m = mm ? mm[idx] : 0;
          let r, gr, b;

          // Subtle paper grain
          const grain = (((x * 37 + y * 91) ^ (x * y)) & 7) - 3;

          if (w >= 1) {
            // Check coastline edge for antique ink shoreline
            let nearLand = false;
            if (x > 0 && wm[idx - 1] === 0) nearLand = true;
            else if (x < N - 1 && wm[idx + 1] === 0) nearLand = true;
            else if (y > 0 && wm[idx - N] === 0) nearLand = true;
            else if (y < N - 1 && wm[idx + N] === 0) nearLand = true;

            if (nearLand) {
              r = 122; gr = 140; b = 148;
            } else if (h > -0.07) {
              r = 186; gr = 205; b = 210; // shallow coastal tint
            } else {
              r = 164; gr = 188; b = 196; // vintage muted cartographic sea
            }
          } else {
            // Warm parchment cream land (#f5edd6 -> #e8dac0 -> #d9c59f)
            if (m === 1 || h > 0.22) {
              r = 220; gr = 203; b = 169;
            } else if (h > 0.12) {
              r = 235; gr = 222; b = 194;
            } else {
              r = 246; gr = 238; b = 214;
            }
            // Crisp topographic contour lines on elevated land
            if (h > 0.08 && x > 0 && y > 0) {
              const band = Math.floor(h / 0.065);
              if (band !== Math.floor(hm[idx - 1] / 0.065) || band !== Math.floor(hm[idx - N] / 0.065)) {
                r -= 28; gr -= 28; b -= 26;
              }
            }
          }

          const p = idx * 4;
          d[p] = Math.max(0, Math.min(255, r + grain));
          d[p + 1] = Math.max(0, Math.min(255, gr + grain));
          d[p + 2] = Math.max(0, Math.min(255, b + grain));
          d[p + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
      this._parchmentBfRef = bf;
      this._parchmentCanvas = c;
      return c;
    }

    _renderParchmentTerrain(ctx, bf, W, H, s) {
      const c = this._ensureParchmentTerrainCanvas(bf);
      const p0 = this.worldToScreen(-bf.originX - bf.halfM, -bf.originY - bf.halfM);
      const p1 = this.worldToScreen(-bf.originX + bf.halfM, -bf.originY + bf.halfM);
      ctx.drawImage(c, p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);

      // Subtle Watabou parchment map coordinate grid
      const stepWorld = s < 0.25 ? 400 : 200;
      const tl = this.screenToWorld(0, 0);
      const br = this.screenToWorld(W / this.dpr, H / this.dpr);
      ctx.save();
      ctx.strokeStyle = 'rgba(138, 114, 72, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = Math.floor(tl.x / stepWorld) * stepWorld; x <= br.x; x += stepWorld) {
        const sx = this.worldToScreen(x, 0).x;
        ctx.moveTo(sx, 0); ctx.lineTo(sx, H);
      }
      for (let y = Math.floor(tl.y / stepWorld) * stepWorld; y <= br.y; y += stepWorld) {
        const sy = this.worldToScreen(0, y).y;
        ctx.moveTo(0, sy); ctx.lineTo(W, sy);
      }
      ctx.stroke();
      ctx.restore();
    }

    _drawTensorOverlay(ctx, sim, s) {
      const W = this.canvas.width;
      const H = this.canvas.height;
      const tl = this.screenToWorld(0, 0);
      const br = this.screenToWorld(W / this.dpr, H / this.dpr);
      const worldSpan = Math.max(br.x - tl.x, br.y - tl.y);
      const step = Math.max(80, Math.round(worldSpan / 28 / 20) * 20);
      const x0 = Math.floor(tl.x / step) * step;
      const y0 = Math.floor(tl.y / step) * step;
      const halfLen = step * 0.28 * s;

      ctx.save();
      ctx.lineWidth = Math.max(1, 1.1 * this.dpr);
      for (let wy = y0; wy <= br.y; wy += step) {
        for (let wx = x0; wx <= br.x; wx += step) {
          if (sim.bayField && sim.bayField.isRoadBlocked(wx, wy, 0)) continue;
          const t = sim.tensorField.sample(wx, wy);
          const mj = t.getMajor();
          const mn = t.getMinor();
          const p = this.worldToScreen(wx, wy);

          ctx.strokeStyle = 'rgba(14, 116, 144, 0.45)';
          ctx.beginPath();
          ctx.moveTo(p.x - mj.x * halfLen, p.y - mj.y * halfLen);
          ctx.lineTo(p.x + mj.x * halfLen, p.y + mj.y * halfLen);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(71, 85, 105, 0.25)';
          ctx.beginPath();
          ctx.moveTo(p.x - mn.x * halfLen * 0.65, p.y - mn.y * halfLen * 0.65);
          ctx.lineTo(p.x + mn.x * halfLen * 0.65, p.y + mn.y * halfLen * 0.65);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawUpgradedMedievalAsphalt(ctx, sim, s) {
      const roads = sim.builtMedRoads;
      if (!roads || !roads.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const tier of ['arterial', 'major']) {
        const widthM = tier === 'major' ? 7.6 : 4.0;
        const wPx = Math.max((tier === 'major' ? 2.4 : 1.5) * this.dpr, widthM * s);
        for (let i = 0; i < roads.length; i++) {
          const rd = roads[i];
          if (rd.tier !== tier || !rd.asphaltT || rd.asphaltT <= 0.02) continue;
          const a = rd.asphaltT;
          const p0 = this.worldToScreen(rd.ax, rd.ay);
          const p1 = this.worldToScreen(rd.bx, rd.by);
          if (tier === 'major') {
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.strokeStyle = `rgba(218, 224, 232, ${(0.72 * a).toFixed(2)})`;
            ctx.lineWidth = wPx + 1.6 * this.dpr;
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = tier === 'major'
            ? `rgba(38, 46, 56, ${(0.96 * a).toFixed(2)})`
            : `rgba(56, 66, 78, ${(0.90 * a).toFixed(2)})`;
          ctx.lineWidth = wPx;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawModernRoads(ctx, sim, s) {
      const debug = this.opts.showTierDebug;
      const sl = sim.streamlines;

      const drawStreamList = (roads, widthM, stroke, casing) => {
        if (!roads || !roads.length) return;
        const wPx = Math.max(1.0 * this.dpr, widthM * s);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        if (casing && wPx >= 1.8) {
          ctx.beginPath();
          for (let i = 0; i < roads.length; i++) {
            const pts = roads[i].pts;
            if (!pts || pts.length < 2) continue;
            const p0 = this.worldToScreen(pts[0].x, pts[0].y);
            ctx.moveTo(p0.x, p0.y);
            for (let k = 1; k < pts.length; k++) {
              const pk = this.worldToScreen(pts[k].x, pts[k].y);
              ctx.lineTo(pk.x, pk.y);
            }
          }
          ctx.strokeStyle = casing;
          ctx.lineWidth = wPx + 2.0 * this.dpr;
          ctx.stroke();
        }

        ctx.beginPath();
        for (let i = 0; i < roads.length; i++) {
          const pts = roads[i].pts;
          if (!pts || pts.length < 2) continue;
          const p0 = this.worldToScreen(pts[0].x, pts[0].y);
          ctx.moveTo(p0.x, p0.y);
          for (let k = 1; k < pts.length; k++) {
            const pk = this.worldToScreen(pts[k].x, pts[k].y);
            ctx.lineTo(pk.x, pk.y);
          }
        }
        ctx.strokeStyle = stroke;
        ctx.lineWidth = wPx;
        ctx.stroke();
      };

      ctx.save();
      // 按 1:1 真实米制现代路宽渲染（主干 14m、次干 8.5m、支路 4.5m，与中世纪 7.6m/3.8m/1.84m 自然呼应）
      drawStreamList(sl.minorRoads, 4.2, debug ? '#4ade80' : '#586575', null);
      drawStreamList(sl.arterialRoads, 7.6, debug ? '#60a5fa' : '#3a4654', debug ? null : 'rgba(218, 224, 232, 0.65)');
      drawStreamList(sl.majorRoads, 12.6, debug ? '#ef4444' : '#252e3a', debug ? null : 'rgba(203, 213, 225, 0.82)');
      ctx.restore();
    }

    _drawFrontierOverlay(ctx, sim, s) {
      if (!sim.industrialized) return;
      const secs = sim.frontier.sectors;
      const center = this.worldToScreen(0, 0);

      ctx.save();
      for (let i = 0; i < secs.length; i++) {
        const sec = secs[i];
        const rPx = Math.max(24 * this.dpr, (sec.frontierRadius + 36) * s);
        const isCap = sec.state === 'captured';

        ctx.beginPath();
        ctx.arc(center.x, center.y, rPx, sec.angleStart + 0.03, sec.angleEnd - 0.03);
        ctx.strokeStyle = isCap ? 'rgba(6, 182, 212, 0.92)' : 'rgba(34, 197, 94, 0.78)';
        ctx.lineWidth = (isCap ? 3.2 : 2.0) * this.dpr;
        ctx.setLineDash(isCap ? [] : [6 * this.dpr, 5 * this.dpr]);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    _drawHubsAndJunctions(ctx, sim, s) {
      ctx.save();

      if (sim.industrialized && sim.frontier && sim.frontier.captureEvents.length > 0) {
        for (let i = 0; i < sim.frontier.captureEvents.length; i++) {
          const ev = sim.frontier.captureEvents[i];
          if (!ev.point) continue;
          const p = this.worldToScreen(ev.point.x, ev.point.y);
          ctx.beginPath();
          ctx.arc(p.x, p.y, 6.5 * this.dpr, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(6, 182, 212, 0.25)';
          ctx.fill();
          ctx.strokeStyle = '#06b6d4';
          ctx.lineWidth = 2 * this.dpr;
          ctx.stroke();
        }
      }

      for (let i = 0; i < sim.modernHubs.length; i++) {
        const hb = sim.modernHubs[i];
        const active = sim.activeHubIndices.has(i);
        const p = this.worldToScreen(hb.x, hb.y);

        ctx.beginPath();
        ctx.arc(p.x, p.y, (active ? 7.5 : 5.5) * this.dpr, 0, Math.PI * 2);
        ctx.fillStyle = active ? '#0ea5e9' : 'rgba(100, 116, 139, 0.75)';
        ctx.fill();
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.8 * this.dpr;
        ctx.stroke();

        ctx.font = `600 ${Math.round(11 * this.dpr)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        const tag = `${hb.label}${active ? ' · 运行中' : ' · 待工业化'}`;
        const tw = ctx.measureText(tag).width;
        const bx = p.x - tw * 0.5 - 6 * this.dpr;
        const by = p.y - 25 * this.dpr;
        ctx.fillStyle = active ? 'rgba(15, 23, 42, 0.86)' : 'rgba(30, 41, 59, 0.72)';
        ctx.fillRect(bx, by, tw + 12 * this.dpr, 18 * this.dpr);
        ctx.fillStyle = active ? '#38bdf8' : '#cbd5e1';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, p.x, by + 9 * this.dpr);
      }

      ctx.restore();
    }
  }

  global.CrossEraRenderer = CrossEraRenderer;
})(window);
