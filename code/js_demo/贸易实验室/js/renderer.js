/**
 * @file js/renderer.js
 * @description 10x 大地图 60 FPS Canvas 2D 渲染引擎：
 * - 四岛海图 + 跨岛海运航线
 * - 超大工业区（含已建流水线配比与仓库水位 + 未来大量流水线扩建预留区槽位）
 * - 农田、工业小镇、每岛 3~4 座城市
 * - 2D 平面建筑（科技树 SVG Logo）+ 物理运载（小人/马车/货车/火车/轮船）
 * - GDP / 人均 GDP 热力图叠加层 + 矩形/任意套索圈选区
 */
(function () {
  class WorldRenderer {
    constructor(canvas, terrain, engine) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.terrain = terrain;
      this.engine = engine;

      this.cam = {
        x: terrain.worldSize * 0.5,
        y: terrain.worldSize * 0.5,
        zoom: 0.055
      };
      this.overlays = {
        heatmap: 'none',
        showRatios: true,
        showRoutes: true
      };
      this.selectionShape = null;
      this.heatCanvas = document.createElement('canvas');
      this.heatCanvas.width = 128;
      this.heatCanvas.height = 128;
    }

    fitToScreen() {
      const w = this.canvas.clientWidth || window.innerWidth;
      const h = this.canvas.clientHeight || window.innerHeight;
      this.cam.x = this.terrain.worldSize * 0.5;
      this.cam.y = this.terrain.worldSize * 0.5;
      this.cam.zoom = Math.min(w, h) / (this.terrain.worldSize * 1.04);
    }

    focusNation(nationId) {
      const n = this.engine.nations.find(x => x.id === nationId);
      if (!n) { this.fitToScreen(); return; }
      this.cam.x = n.cx;
      this.cam.y = n.cy;
      const w = this.canvas.clientWidth || window.innerWidth;
      const h = this.canvas.clientHeight || window.innerHeight;
      this.cam.zoom = Math.min(w, h) / 4200;
    }

    zoomBy(factor, screenCx, screenCy) {
      const rect = this.canvas.getBoundingClientRect();
      const sx = screenCx != null ? screenCx : rect.left + rect.width * 0.5;
      const sy = screenCy != null ? screenCy : rect.top + rect.height * 0.5;
      const before = this.screenToWorld(sx, sy);
      this.cam.zoom = Math.max(0.025, Math.min(3.6, this.cam.zoom * factor));
      const after = this.screenToWorld(sx, sy);
      this.cam.x += (before.x - after.x);
      this.cam.y += (before.y - after.y);
    }

    screenToWorld(sx, sy) {
      const rect = this.canvas.getBoundingClientRect();
      const cx = rect.width * 0.5;
      const cy = rect.height * 0.5;
      return {
        x: (sx - rect.left - cx) / this.cam.zoom + this.cam.x,
        y: (sy - rect.top - cy) / this.cam.zoom + this.cam.y
      };
    }

    render(timeSec) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = this.canvas.clientWidth || window.innerWidth;
      const h = this.canvas.clientHeight || window.innerHeight;
      if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
        this.canvas.width = Math.floor(w * dpr);
        this.canvas.height = Math.floor(h * dpr);
      }

      const ctx = this.ctx;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#071324';
      ctx.fillRect(0, 0, w, h);

      ctx.translate(w * 0.5, h * 0.5);
      ctx.scale(this.cam.zoom, this.cam.zoom);
      ctx.translate(-this.cam.x, -this.cam.y);

      const ws = this.terrain.worldSize;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.terrain.canvas, 0, 0, ws, ws);

      // 海图经纬导航网格
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.07)';
      ctx.lineWidth = Math.max(2, 1.5 / Math.max(0.03, this.cam.zoom));
      for (let g = 2000; g < ws; g += 2000) {
        ctx.beginPath(); ctx.moveTo(g, 0); ctx.lineTo(g, ws); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, g); ctx.lineTo(ws, g); ctx.stroke();
      }

      if (this.overlays.showRoutes) {
        this._drawSeaRoutes(ctx, timeSec);
      }

      this.engine.nations.forEach(n => {
        this._drawFarmlands(ctx, n);
        this._drawIndustrialTown(ctx, n);
        this._drawRoadsAndRail(ctx, n);
        this._drawIndustrialZone(ctx, n, timeSec);
        this._drawCities(ctx, n);
        window.TradeAssets.drawPlanarBuilding(ctx, n.port, this.cam.zoom);
        this._drawNationBanner(ctx, n);
      });

      this._drawLandVehicles(ctx);
      this._drawShips(ctx);

      if (this.overlays.heatmap !== 'none') {
        this._drawHeatmap(ctx, ws);
      }

      if (this.selectionShape && this.selectionShape.pts.length >= 2) {
        this._drawSelection(ctx);
      }

      ctx.restore();
    }

    _drawFarmlands(ctx, n) {
      n.farmlands.forEach(f => {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.angle);
        ctx.fillStyle = n.id === 'A' ? 'rgba(180, 148, 52, 0.58)' : 'rgba(132, 142, 62, 0.45)';
        ctx.strokeStyle = 'rgba(234, 179, 8, 0.5)';
        ctx.lineWidth = 4;
        ctx.fillRect(-f.w * 0.5, -f.h * 0.5, f.w, f.h);
        ctx.strokeRect(-f.w * 0.5, -f.h * 0.5, f.w, f.h);
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.28)';
        ctx.lineWidth = 2.5;
        for (let y = -f.h * 0.4; y < f.h * 0.45; y += 22) {
          ctx.beginPath(); ctx.moveTo(-f.w * 0.46, y); ctx.lineTo(f.w * 0.46, y); ctx.stroke();
        }
        ctx.restore();
      });
    }

    _drawIndustrialTown(ctx, n) {
      const towns = Object.values(n.resourceTowns || {});
      towns.forEach(t => {
        ctx.save();
        // 外围资源小镇 → 中央现代工业区进料总仓 的货运专线
        ctx.strokeStyle = t.color;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 10;
        ctx.setLineDash([20, 14]);
        ctx.beginPath();
        ctx.moveTo(t.warehouse.x, t.warehouse.y);
        ctx.lineTo(t.targetIntake.x, t.targetIntake.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;

        // 小镇地基
        ctx.fillStyle = 'rgba(15, 23, 42, 0.76)';
        ctx.strokeStyle = t.color;
        ctx.lineWidth = 5;
        ctx.fillRect(t.x - t.w * 0.5, t.y - t.h * 0.5, t.w, t.h);
        ctx.strokeRect(t.x - t.w * 0.5, t.y - t.h * 0.5, t.w, t.h);

        // 小镇外运仓
        window.TradeAssets.drawPlanarBuilding(ctx, t.warehouse, this.cam.zoom);

        if (this.cam.zoom > 0.08) {
          ctx.fillStyle = t.color;
          ctx.font = '800 30px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`${t.name}（就地采掘+初加工）`, t.x, t.y - t.h * 0.5 - 14);
        }
        ctx.restore();
      });

      // 绘制小镇内部初加工连线
      ctx.save();
      (n.townLinks || []).forEach(lk => {
        const g = window.TradeAssets.GOODS_MAP[lk.goodId];
        ctx.strokeStyle = g ? g.color : '#94a3b8';
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(lk.fromX, lk.fromY); ctx.lineTo(lk.toX, lk.toY); ctx.stroke();
      });
      ctx.restore();
    }

    _drawRoadsAndRail(ctx, n) {
      const izC = { x: n.industrialZone.x + n.industrialZone.w * 0.5, y: n.industrialZone.y + n.industrialZone.h * 0.5 };
      ctx.save();
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.34)';
      ctx.lineWidth = 16;
      n.cities.forEach(c => {
        ctx.beginPath(); ctx.moveTo(izC.x, izC.y); ctx.lineTo(c.x, c.y); ctx.stroke();
      });

      const rp = n.railPath;
      ctx.strokeStyle = this.engine.hasRail(n) ? '#64748b' : 'rgba(203,213,225,0.45)';
      ctx.lineWidth = this.engine.hasRail(n) ? 20 : 16;
      ctx.beginPath(); ctx.moveTo(rp[0].x, rp[0].y); ctx.lineTo(rp[2].x, rp[2].y); ctx.stroke();
      if (this.engine.hasRail(n)) {
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 5;
        ctx.setLineDash([22, 22]);
        ctx.beginPath(); ctx.moveTo(rp[0].x, rp[0].y); ctx.lineTo(rp[2].x, rp[2].y); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    _drawIndustrialZone(ctx, n, timeSec) {
      const iz = n.industrialZone;
      ctx.save();
      // 超大平地工业区底板
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.strokeStyle = n.color;
      ctx.lineWidth = 8;
      ctx.fillRect(iz.x, iz.y, iz.w, iz.h);
      ctx.strokeRect(iz.x, iz.y, iz.w, iz.h);

      // 工业区网格线
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 2;
      for (let gx = iz.x + 120; gx < iz.x + iz.w; gx += 120) {
        ctx.beginPath(); ctx.moveTo(gx, iz.y); ctx.lineTo(gx, iz.y + iz.h); ctx.stroke();
      }
      for (let gy = iz.y + 120; gy < iz.y + iz.h; gy += 120) {
        ctx.beginPath(); ctx.moveTo(iz.x, gy); ctx.lineTo(iz.x + iz.w, gy); ctx.stroke();
      }

      // 1. 预留扩展槽位虚线框（最多 18 块多支路 DAG 产线/物流区）
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
      ctx.lineWidth = 2;
      const usedSlots = (n.dagClusters && n.dagClusters.length) || 0;
      for (let slot = usedSlots; slot < 15; slot++) {
        const colIdx = slot % 3;
        const rowIdx = Math.floor(slot / 3);
        const sx = iz.x + 175 + colIdx * (590 + 24);
        const sy = iz.y + 44 + rowIdx * (290 + 24);
        if (sy + 290 <= iz.y + iz.h) {
          ctx.setLineDash([12, 8]);
          ctx.strokeRect(sx, sy, 590, 290);
          ctx.setLineDash([]);
        }
      }

      // 辅助：沿折线采样位置
      const samplePoly = (pts, frac) => {
        if (!pts || pts.length < 2) return pts ? pts[0] : { x: 0, y: 0 };
        let total = 0;
        const segs = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const d = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
          segs.push(d);
          total += d;
        }
        let target = frac * (total || 1);
        for (let i = 0; i < segs.length; i++) {
          if (target <= segs[i] || i === segs.length - 1) {
            const t = segs[i] > 0 ? target / segs[i] : 0;
            return {
              x: pts[i].x + (pts[i + 1].x - pts[i].x) * t,
              y: pts[i].y + (pts[i + 1].y - pts[i].y) * t
            };
          }
          target -= segs[i];
        }
        return pts[pts.length - 1];
      };

      const STAGE_COLORS = ['#22c55e', '#f59e0b', '#38bdf8', '#a855f7'];
      const STAGE_BG = ['rgba(34,197,94,0.16)', 'rgba(245,158,11,0.16)', 'rgba(56,189,248,0.16)', 'rgba(168,85,247,0.18)'];

      // 2. 渲染每个真实 EraPCB 多支路 DAG 区块（严格区分物流运输 vs 铁轨运输 vs 自动化传送带/管道）
      (n.dagClusters || []).forEach((cl, cIdx) => {
        const b = cl.box;
        const borderCol = cl.modeKind === 'pipeline' ? '#38bdf8' : (cl.modeKind === 'rail' ? '#f59e0b' : '#a3e635');
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = cl.isNewlySpawned ? 3.5 : 2.2;
        ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.strokeRect(b.x, b.y, b.w, b.h);

        // 区块顶部标题栏（时代 + 产线名 + 运载类型标识）
        ctx.fillStyle = 'rgba(30, 41, 59, 0.94)';
        ctx.fillRect(b.x + 1, b.y + 1, b.w - 2, 26);
        if (this.cam.zoom > 0.12) {
          ctx.font = '700 14px "PingFang SC","Microsoft YaHei",sans-serif';
          ctx.textAlign = 'left';
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(`E${cl.era} · ${cl.name}`, b.x + 8, b.y + 18);
          ctx.textAlign = 'right';
          ctx.fillStyle = borderCol;
          ctx.fillText(cl.modeTag, b.x + b.w - 8, b.y + 18);
        }

        // 从左侧进料总仓接入区块的干线细虚线
        if (cl.feedWh) {
          ctx.save();
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.moveTo(cl.feedWh.x + cl.feedWh.w * 0.5, cl.feedWh.y);
          ctx.lineTo(b.x, b.y + b.h * 0.5);
          ctx.stroke();
          ctx.restore();
        }

        // 2a. 绘制所有多支路 90° 边（按 transport 精确区分物流道路 / 铁轨 / 管道 / 橡胶传送带！）
        cl.edges.forEach((ed, eIdx) => {
          const pts = ed.pts;
          if (!pts || pts.length < 2) return;
          const tr = ed.transport;
          const drawPath = () => {
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
            ctx.stroke();
          };

          if (tr === 'pipe') {
            // 时代三：加压流体管道 + 高速液柱脉冲
            ctx.strokeStyle = '#334155'; ctx.lineWidth = 10; drawPath();
            ctx.strokeStyle = '#64748b'; ctx.lineWidth = 6; drawPath();
            for (let k = 0; k < 3; k++) {
              const p = samplePoly(pts, (timeSec * 0.75 + k / 3 + eIdx * 0.13) % 1);
              ctx.fillStyle = ed.item === 'crude_oil' ? '#f59e0b' : '#38bdf8';
              ctx.fillRect(p.x - 5, p.y - 3, 10, 6);
            }
          } else if (tr === 'rubber_belt') {
            // 时代三：橡胶自动化传送带 + 连续密集物料块
            ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 12; drawPath();
            ctx.strokeStyle = '#475569'; ctx.lineWidth = 9; drawPath();
            ctx.save();
            ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1.6;
            ctx.setLineDash([5, 7]);
            ctx.lineDashOffset = -timeSec * 28;
            drawPath();
            ctx.restore();
            const itemG = window.TradeAssets.GOODS_MAP[ed.item];
            const itemCol = itemG ? itemG.color : '#38bdf8';
            for (let k = 0; k < 4; k++) {
              const p = samplePoly(pts, (timeSec * 0.65 + k / 4 + eIdx * 0.09) % 1);
              ctx.fillStyle = itemCol;
              ctx.fillRect(p.x - 4.5, p.y - 4.5, 9, 9);
              ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1;
              ctx.strokeRect(p.x - 4.5, p.y - 4.5, 9, 9);
            }
          } else if (tr === 'steam_rail' || tr === 'steam_truck') {
            // 时代二：窄轨蒸汽铁道/石路 + 蒸汽矿车/货车物流
            ctx.strokeStyle = '#475569'; ctx.lineWidth = 11; drawPath();
            ctx.save();
            ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 8; ctx.setLineDash([3, 6]); drawPath();
            ctx.restore();
            ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2; drawPath();
            for (let k = 0; k < 2; k++) {
              const p = samplePoly(pts, (timeSec * 0.42 + k * 0.5 + eIdx * 0.17) % 1);
              ctx.fillStyle = tr === 'steam_rail' ? '#ef4444' : '#f97316';
              ctx.fillRect(p.x - 7, p.y - 4.5, 14, 9);
              ctx.fillStyle = '#fde68a';
              ctx.fillRect(p.x - 2, p.y - 2.5, 5, 5);
            }
          } else {
            // 时代一：浅灰路基 + 木栈道/土路 + 蓝衣搬运工抱棕色木箱/木推车（1:1对齐原版图二！）
            ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 12; drawPath();
            ctx.strokeStyle = '#b4783c'; ctx.lineWidth = 6.5; drawPath();
            for (let k = 0; k < 2; k++) {
              const p = samplePoly(pts, (timeSec * 0.26 + k * 0.5 + eIdx * 0.21) % 1);
              // 蓝衣白头小搬运工 + 棕色货箱
              ctx.fillStyle = '#2563eb';
              ctx.fillRect(p.x - 4, p.y - 2, 5, 7);
              ctx.fillStyle = '#fde68a';
              ctx.fillRect(p.x - 3.5, p.y - 6, 4, 4);
              ctx.fillStyle = '#92400e';
              ctx.fillRect(p.x + 1, p.y - 4, 6, 6);
            }
          }
        });

        // 2b. 纯原生 Canvas 2.5D 立体建筑渲染（1:1对齐图二红屋顶作坊/高炉/蒸馏塔/成品货箱，安卓永不空白！）
        const effFactor = n.market[cl.mainGoodId] ? (n.market[cl.mainGoodId].prodRate > 0 ? 1.0 : 0.35) : 0.85;
        cl.nodes.forEach(nd => {
          if (nd.isIntakePort) {
            // 左侧外围小镇卸货进料台（绿色水泥底座 + 2.5D 原料堆）
            window.TradeAssets.drawIntakeSocket(ctx, nd.item, nd.x, nd.y);
            return;
          }
          const st = Math.max(1, Math.min(3, nd.stage || 1));
          const col = STAGE_COLORS[st];
          const prog = ((timeSec * 0.55 * effFactor + nd.phase) % 1);
          window.TradeAssets.drawIllustratedBuilding(ctx, nd.iconKey, nd.isOutput, nd.x, nd.y, nd.w, nd.h, col, prog);

          // 放大时在建筑上方悬浮深色胶囊标签（1:1对齐原版图二 `S2·水力锯木作坊` 样式）
          if (this.cam.zoom > 0.52) {
            const shortName = nd.name.length > 6 ? nd.name.slice(0, 6) : nd.name;
            ctx.font = '700 9.5px "PingFang SC","Microsoft YaHei",sans-serif';
            const tw = ctx.measureText(shortName).width + 10;
            const lx = nd.x - tw * 0.5, ly = nd.y - nd.h * 0.5 - 15;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.2;
            ctx.fillRect(lx, ly, tw, 13);
            ctx.strokeRect(lx, ly, tw, 13);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#f8fafc';
            ctx.fillText(shortName, nd.x, ly + 10);
          }
        });
      });

      // 3. 左侧进料总仓 & 外围小镇厂房绘制（跳过已在 DAG 区块内绘制的现代总装实体）
      n.warehouses.forEach(w => window.TradeAssets.drawPlanarBuilding(ctx, w, this.cam.zoom));
      n.factories.forEach(f => {
        if (!f.visualInDag) window.TradeAssets.drawPlanarBuilding(ctx, f, this.cam.zoom);
      });

      if (this.overlays.showRatios && this.cam.zoom > 0.16) {
        ctx.font = '700 20px sans-serif';
        ctx.textAlign = 'center';
        n.warehouses.forEach(w => {
          ctx.fillStyle = '#e2e8f0';
          ctx.fillText(`${Math.round(w.totalStock)}/${w.capacity}`, w.x, w.y + w.h * 0.5 + 26);
        });
      }
      ctx.restore();
    }

    _drawCities(ctx, n) {
      n.cities.forEach(c => {
        const s = c.size;
        ctx.save();
        ctx.translate(c.x, c.y);

        ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
        ctx.strokeStyle = n.color;
        ctx.lineWidth = c.role.includes('首都') ? 7 : 4.5;
        ctx.beginPath(); ctx.arc(0, 0, s * 0.54, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

        ctx.fillStyle = '#64748b';
        const b = s * 0.16;
        ctx.fillRect(-b * 1.4, -b * 1.4, b, b);
        ctx.fillRect(b * 0.4, -b * 1.4, b, b);
        ctx.fillRect(-b * 1.4, b * 0.4, b, b);
        ctx.fillRect(b * 0.4, b * 0.4, b, b);
        ctx.fillStyle = n.color;
        ctx.fillRect(-b * 0.45, -b * 0.45, b * 0.9, b * 0.9);

        const fontSize = Math.max(22, Math.min(72, 14 / Math.max(0.035, this.cam.zoom)));
        ctx.font = `700 ${fontSize}px sans-serif`;
        ctx.textAlign = 'center';
        const label = `${c.name} · ¥${Math.round(c.gdp / 100) / 10}k`;
        const tw = ctx.measureText(label).width + 26;
        ctx.fillStyle = 'rgba(11, 17, 32, 0.88)';
        ctx.fillRect(-tw * 0.5, s * 0.58, tw, fontSize + 14);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(label, 0, s * 0.58 + fontSize + 2);
        ctx.restore();
      });
    }

    _drawNationBanner(ctx, n) {
      ctx.save();
      const bx = n.cx;
      const by = n.cy - 1860;
      const fs = Math.max(36, Math.min(120, 17 / Math.max(0.035, this.cam.zoom)));
      ctx.font = `800 ${fs}px sans-serif`;
      ctx.textAlign = 'center';
      const txt = `${n.name} [Era ${n.era}] · GDP ¥${Math.round(n.gdp).toLocaleString()} · 人均 ¥${Math.round(n.perCapitaGdp)}`;
      const tw = ctx.measureText(txt).width + 52;
      ctx.fillStyle = 'rgba(11, 17, 32, 0.90)';
      ctx.strokeStyle = n.color;
      ctx.lineWidth = 6;
      ctx.fillRect(bx - tw * 0.5, by - fs - 10, tw, fs + 28);
      ctx.strokeRect(bx - tw * 0.5, by - fs - 10, tw, fs + 28);
      ctx.fillStyle = n.color;
      ctx.fillText(txt, bx, by + 4);
      ctx.restore();
    }

    _drawSeaRoutes(ctx, timeSec) {
      ctx.save();
      this.engine.ships.forEach(s => {
        const g = window.TradeAssets.GOODS_MAP[s.goodId];
        ctx.strokeStyle = g ? g.color : '#38bdf8';
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = Math.max(8, 2.5 / Math.max(0.03, this.cam.zoom));
        ctx.setLineDash([42, 30]);
        ctx.lineDashOffset = -timeSec * 110;
        ctx.beginPath();
        ctx.moveTo(s.p0.x, s.p0.y);
        ctx.quadraticCurveTo(s.pc.x, s.pc.y, s.p1.x, s.p1.y);
        ctx.stroke();
      });
      ctx.setLineDash([]);
      ctx.restore();
    }

    _drawLandVehicles(ctx) {
      this.engine.landVehicles.forEach(v => {
        ctx.save();
        ctx.translate(v.x, v.y);
        ctx.rotate(v.angle || 0);
        if (v.tier === 'walker') {
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
        } else if (v.tier === 'train') {
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(-38, -14, 76, 28);
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(-78, -12, 34, 24);
        } else if (v.tier === 'truck') {
          ctx.fillStyle = '#f97316';
          ctx.fillRect(-26, -13, 52, 26);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(14, -11, 12, 22);
        } else {
          ctx.fillStyle = '#b45309';
          ctx.fillRect(-20, -11, 40, 22);
        }
        ctx.restore();

        if (this.cam.zoom > 0.08) {
          window.TradeAssets.drawGoodBadge(ctx, v.goodId, v.x, v.y - 34, 34);
        }
      });
    }

    _drawShips(ctx) {
      this.engine.ships.forEach(s => {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.angle || 0);
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
        ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(-40, -14); ctx.lineTo(-95, -34); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-40, 14); ctx.lineTo(-95, 34); ctx.stroke();

        ctx.fillStyle = s.tier === 'steelship' ? '#334155' : '#92400e';
        ctx.strokeStyle = s.tier === 'steelship' ? '#38bdf8' : '#fde68a';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(58, 0); ctx.lineTo(20, 26); ctx.lineTo(-46, 20); ctx.lineTo(-46, -20); ctx.lineTo(20, -26);
        ctx.closePath(); ctx.fill(); ctx.stroke();

        if (s.tier === 'sail') {
          ctx.fillStyle = '#f8fafc'; ctx.fillRect(-6, -22, 12, 44);
        } else {
          ctx.fillStyle = '#ef4444'; ctx.fillRect(-30, -10, 20, 20);
        }
        ctx.restore();

        window.TradeAssets.drawGoodBadge(ctx, s.goodId, s.x, s.y - 54, 54);
      });
    }

    _drawHeatmap(ctx, ws) {
      const mode = this.overlays.heatmap;
      const dim = this.engine.gridDim;
      const hc = this.heatCanvas;
      const hctx = hc.getContext('2d');
      const img = hctx.createImageData(128, 128);
      const d = img.data;
      const maxVal = mode === 'gdp' ? this.engine.maxCellGdp : this.engine.maxCellPerCapita;

      for (let y = 0; y < 128; y++) {
        for (let x = 0; x < 128; x++) {
          const idx = (y * 2) * dim + (x * 2);
          const g = this.engine.gdpGrid[idx];
          const p = this.engine.popGrid[idx];
          let v = mode === 'gdp' ? g / (maxVal || 1) : (p > 10 ? (g / (p / 1000)) / (maxVal || 1) : 0);
          v = Math.pow(Math.min(1, Math.max(0, v)), 0.45);
          const o = (y * 128 + x) * 4;
          if (v < 0.04) { d[o + 3] = 0; continue; }
          d[o] = Math.round(255 * Math.min(1, v * 1.8));
          d[o + 1] = Math.round(255 * (v < 0.5 ? v * 2 : (1 - v) * 2));
          d[o + 2] = Math.round(255 * Math.max(0, 1 - v * 2));
          d[o + 3] = Math.round(185 * v);
        }
      }
      hctx.putImageData(img, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.drawImage(hc, 0, 0, ws, ws);
      ctx.restore();
    }

    _drawSelection(ctx) {
      const pts = this.selectionShape.pts;
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.20)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(8, 3 / Math.max(0.03, this.cam.zoom));
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  window.WorldRenderer = WorldRenderer;
})();
