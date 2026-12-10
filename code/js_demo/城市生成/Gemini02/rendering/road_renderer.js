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
      this.viewStage = 3; // 1=仅高速, 2=一+二级(高速+主干+次干), 3=全三级路网
      this.showBlueprint = true;
      this.blueprintDebugMode = false;
      this.blueprintFocusMode = false;
      this._minorLodActive = true; // v11.0.0 三级道路三档缩放LOD防糊 // v10.9.0 去饱和蓝图聚焦视图：底图灰阶，高亮蓝图与紫图 // v10.4.0 蓝图算法Debug视图：紫=未规划潜路，蓝=已规划蓝图，真实道路色=已建成
      this.showEnvelope = true;
      this.showCrossField = false;
      this.showHeatmap = false;
      this.showFuncHeatmap = false;
      this.funcHeatLayers = { pop: true, ind: true, cbd: true, comm: true };
      this.showResourceView = false;
      this.resourceViewLayers = { ore: true, oil: true, forest: true, agri: true };
      this.showHandles = false; // 默认关闭张量场手柄，防止误触拖拽重置城市
      this.showZoningMap = true;
      this.zoningDebugMode = 'off'; // 'off' | 'built' | 'planned' | 'total'
      this.trafficBlueprintMode = false; // v9.41.2 深蓝交通蓝图预览视图
      this.zoningFilters = { cbd: true, comm_high: true, mixed: true, res_high: true, res_mid: true, res_low: true, industrial: true, farmland: true, corridor: true, civic: true };
      this.showZoneView = true; // v9.8 可开关「🗺 区域视图」（主城区 + 一级中心 + 二级中心辐射区与归属连线）
      this.highwayFocusMode = false;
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

    getStyle() {
      return STYLES[this.styleKey] || STYLES.isometric;
    }

    render() {
      if (this.hwLab && this.hwLab.active) {
        this.hwLab.render(this);
        return;
      }
      if (this.streetLab && this.streetLab.active) {
        this.streetLab.render(this);
        return;
      }
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;
      const st = STYLES[this.styleKey] || STYLES.isometric;
      const z = this.cam.zoom;

      // 1. 清爽草地/深蓝底板
      if (this.trafficBlueprintMode) {
        // v9.41.2 专属深蓝交通蓝图视图：深海蓝底 + 灰蓝路网骨架 + 轻透分区 + 高对比度五类车流与拥堵色带
        ctx.fillStyle = '#0e1827';
        ctx.fillRect(0, 0, w, h);
        const pTLb = this.screenToWorld(-40, -40);
        const pBRb = this.screenToWorld(w + 40, h + 40);
        const bx0 = Math.min(pTLb.x, pBRb.x), bx1 = Math.max(pTLb.x, pBRb.x);
        const by0 = Math.min(pTLb.y, pBRb.y), by1 = Math.max(pTLb.y, pBRb.y);
        if (this.showZoningMap && this.sim && this.sim.zoningMap) {
          ctx.save();
          ctx.globalAlpha = 0.28;
          this.sim.zoningMap.renderZoningOverlay(this, this.zoningFilters);
          ctx.restore();
        }
        // Subtle steel-gray road skeleton
        ctx.save();
        ctx.beginPath();
        const segsB = this.sim.plannedSegments || [];
        for (let i = 0; i < segsB.length; i++) {
          const seg = segsB[i];
          if (!seg || seg.state !== 'built' || !seg.a || !seg.b) continue;
          if (z < 0.16 && seg.tier === 'minor') continue;
          if (Math.max(seg.a.x, seg.b.x) < bx0 || Math.min(seg.a.x, seg.b.x) > bx1 || Math.max(seg.a.y, seg.b.y) < by0 || Math.min(seg.a.y, seg.b.y) > by1) continue;
          const s0 = this.worldToScreen(seg.a.x, seg.a.y);
          const s1 = this.worldToScreen(seg.b.x, seg.b.y);
          ctx.moveTo(s0.x, s0.y);
          ctx.lineTo(s1.x, s1.y);
        }
        ctx.strokeStyle = 'rgba(71, 85, 105, 0.56)';
        ctx.lineWidth = Math.max(1.0, 2.2 * z);
        ctx.stroke();

        // Highways in crisp subtle steel-amber
        if (this.sim.timedHighways && this.sim.timedHighways.length) {
          ctx.beginPath();
          for (const hw of this.sim.timedHighways) {
            if (!hw || !hw.pts || hw.pts.length < 2) continue;
            const p0 = this.worldToScreen(hw.pts[0].x, hw.pts[0].y);
            ctx.moveTo(p0.x, p0.y);
            for (let k = 1; k < hw.pts.length; k++) {
              const pk = this.worldToScreen(hw.pts[k].x, hw.pts[k].y);
              ctx.lineTo(pk.x, pk.y);
            }
          }
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.72)';
          ctx.lineWidth = Math.max(1.6, 3.8 * z);
          ctx.stroke();
        }
        ctx.restore();

        // Clean silver-gray rail lines & cyan maritime sea lanes
        if (this.sim.maritimeNet && this.sim.maritimeNet.showMaritime !== false && this.sim.maritimeNet.lanes) {
          ctx.save();
          ctx.beginPath();
          for (const ln of this.sim.maritimeNet.lanes) {
            if (!ln || !ln.pts || ln.pts.length < 2) continue;
            const p0 = this.worldToScreen(ln.pts[0].x, ln.pts[0].y);
            ctx.moveTo(p0.x, p0.y);
            for (let k = 1; k < ln.pts.length; k++) {
              const pk = this.worldToScreen(ln.pts[k].x, ln.pts[k].y);
              ctx.lineTo(pk.x, pk.y);
            }
          }
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
          ctx.lineWidth = Math.max(1.4, 2.4 * z);
          ctx.stroke();
          ctx.restore();
        }
        if (this.sim.playerFactory && this.sim.playerFactory.active) this.sim.playerFactory.render(this);
        if (this.sim.railNet && this.sim.railNet.showRail !== false && this.sim.railNet.lines) {
          ctx.save();
          ctx.beginPath();
          for (const rl of this.sim.railNet.lines) {
            if (!rl || !rl.pts || rl.pts.length < 2) continue;
            const p0 = this.worldToScreen(rl.pts[0].x, rl.pts[0].y);
            ctx.moveTo(p0.x, p0.y);
            for (let k = 1; k < rl.pts.length; k++) {
              const pk = this.worldToScreen(rl.pts[k].x, rl.pts[k].y);
              ctx.lineTo(pk.x, pk.y);
            }
          }
          ctx.strokeStyle = 'rgba(203, 213, 225, 0.72)';
          ctx.lineWidth = Math.max(1.4, 2.6 * z);
          ctx.stroke();
          ctx.restore();
        }

        // High-contrast 5-mode traffic & BPR congestion overlay on top!
        if (this.sim && this.sim.traffic) this.sim.traffic.render(this);
        this._drawHubBadges(ctx);
        this._drawSubcenterBadges(ctx, z);
        this._drawScaleBar(ctx, w, h, z);
        return;
      }

      const isBpFocus = Boolean(this.blueprintFocusMode);
      ctx.fillStyle = st.bg;
      ctx.fillRect(0, 0, w, h);

      // v9.51.0 兵推镜像对战双城海峡渲染通道（保持 Gemini02 v11.0 全部城建图层完整呈现！）
      if (this.sim && this.sim.warfare && this.sim.warfare.mirrorMode) {
        const wf = this.sim.warfare;
        const origCamX = this.cam.x;
        const straitL = this.worldToScreen(-wf.straitHalfM, 0).x;
        const straitR = this.worldToScreen(wf.straitHalfM, 0).x;
        // OPEN-07 升级（Gemini01）：在镜像水平翻转通道内局部包装 ctx.fillText/strokeText，
        // 一次性覆盖全部 6 个模块（含公园/湖泊/工业区/港口/铁路/高速）15 处文字正向可读，且置 _mirrorFlipX=false 避免二次反转！
        const renderWithUprightTextIfFlipped = (flipped, drawFn) => {
          this._mirrorFlipX = false;
          if (!flipped) { drawFn(); return; }
          const origFill = ctx.fillText;
          const origStroke = ctx.strokeText;
          const wrapDraw = (origFn) => function (text, x, y, maxW) {
            this.save();
            this.translate(x, y);
            this.scale(-1, 1);
            if (this.textAlign === 'left' || this.textAlign === 'start') this.textAlign = 'right';
            else if (this.textAlign === 'right' || this.textAlign === 'end') this.textAlign = 'left';
            if (maxW !== undefined) origFn.call(this, text, 0, 0, maxW);
            else origFn.call(this, text, 0, 0);
            this.restore();
          };
          ctx.fillText = wrapDraw(origFill);
          ctx.strokeText = wrapDraw(origStroke);
          try { drawFn(); } finally { ctx.fillText = origFill; ctx.strokeText = origStroke; }
        };
        // 绘出左半城(西岸)：自动根据 mirrorFlipWest 决定是否水平翻转，保证永远海对海相望！
        ctx.save();
        ctx.beginPath(); ctx.rect(0, 0, Math.max(0, straitL + 2), h); ctx.clip();
        if (wf.mirrorFlipWest) {
          ctx.translate(w * 0.5, 0); ctx.scale(-1, 1); ctx.translate(-w * 0.5, 0);
          this.cam.x = -wf.mirrorShiftX - origCamX;
        } else {
          this.cam.x = origCamX + wf.mirrorShiftX;
        }
        this._mirrorSide = 'W';
        renderWithUprightTextIfFlipped(!!wf.mirrorFlipWest, () => {
          this._renderCityLayersOnly(ctx, st, z, isBpFocus, true);
        });
        ctx.restore();
        // 绘出右半城(东岸)
        ctx.save();
        ctx.beginPath(); ctx.rect(Math.min(w, straitR - 2), 0, Math.max(0, w - straitR + 2), h); ctx.clip();
        if (wf.mirrorFlipWest) {
          this.cam.x = origCamX - wf.mirrorShiftX;
        } else {
          ctx.translate(w * 0.5, 0); ctx.scale(-1, 1); ctx.translate(-w * 0.5, 0);
          this.cam.x = wf.mirrorShiftX - origCamX;
        }
        this._mirrorSide = 'E';
        renderWithUprightTextIfFlipped(!wf.mirrorFlipWest, () => {
          this._renderCityLayersOnly(ctx, st, z, isBpFocus, true);
        });
        ctx.restore();
        this.cam.x = origCamX;
        this._mirrorSide = '';
        // 中央隔海海峡水体渲染
        ctx.save();
        const grad = ctx.createLinearGradient(straitL, 0, straitR, 0);
        grad.addColorStop(0, '#1e3a5f');
        grad.addColorStop(0.5, '#0f2942');
        grad.addColorStop(1, '#1e3a5f');
        ctx.fillStyle = grad;
        ctx.fillRect(straitL, 0, Math.max(2, straitR - straitL), h);
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(straitL, 0); ctx.lineTo(straitL, h); ctx.moveTo(straitR, 0); ctx.lineTo(straitR, h); ctx.stroke();
        ctx.restore();
        if (this.sim && this.sim.warfare) this.sim.warfare.render(this);
        return;
      }

      this._mirrorSide = '';
      this._renderCityLayersOnly(ctx, st, z, isBpFocus, false);
      if (this.sim && this.sim.traffic) this.sim.traffic.render(this);
      if (this.sim && this.sim.warfare) this.sim.warfare.render(this);
      if (this.sim && this.sim.recon && this.sim.recon.showDamageMap) this.sim.recon.renderDamageMap(this, this.sim);
      if (this.sim && this.sim.recon) this.sim.recon.render(this);
      this._drawDisasterPreview(ctx, z);
      if (this.showHandles) this._drawHandles(ctx);
      this._drawScaleBar(ctx, w, h, z);
    }

    /** OPEN-29 / RL37: 左侧百度地图风格动态比例尺（1 米 = cam.zoom 像素，供玩家肉眼与自测直接验速） */
    _drawScaleBar(ctx, w, h, z) {
      if (!ctx || !Number.isFinite(z) || z <= 0) return;
      const steps = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
      let chosen = steps[0];
      let bestScore = Infinity;
      for (let i = 0; i < steps.length; i++) {
        const px = steps[i] * z;
        if (px >= 56 && px <= 150) { chosen = steps[i]; bestScore = 0; break; }
        const score = Math.abs(px - 96);
        if (score < bestScore) { bestScore = score; chosen = steps[i]; }
      }
      const barPx = Math.max(36, Math.min(220, chosen * z));
      const label = chosen >= 1000 ? `${chosen / 1000} 公里` : `${chosen} 米`;
      this.lastScaleBar = { meters: chosen, px: +(chosen * z).toFixed(2), drawnPx: +barPx.toFixed(2), label, zoom: +z.toFixed(5) };

      const x0 = 16;
      const y0 = Math.max(150, h - 132);
      const padX = 10;
      const boxW = barPx + padX * 2;
      const boxH = 34;

      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x0, y0 - boxH, boxW, boxH, 7);
      else ctx.rect(x0, y0 - boxH, boxW, boxH);
      ctx.fill();
      ctx.stroke();

      // 百度地图经典 U 型标尺刻度线
      const lx = x0 + padX;
      const ly = y0 - 8;
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(lx, ly - 6);
      ctx.lineTo(lx, ly);
      ctx.lineTo(lx + barPx, ly);
      ctx.lineTo(lx + barPx, ly - 6);
      ctx.stroke();

      // 中点小刻度
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(lx + barPx * 0.5, ly - 3);
      ctx.lineTo(lx + barPx * 0.5, ly);
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 11px ui-monospace, SFMono-Regular, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(label, lx + barPx * 0.5, ly - 6);
      ctx.restore();
    }

    _renderCityLayersOnly(ctx, st, z, isBpFocus = false, isMirrorPass = false) {
      ctx.save();
      if (isBpFocus) ctx.filter = 'grayscale(100%) brightness(0.76) contrast(0.86)';

      // 2. 城市边缘包络底色
      const hasBay = Boolean(this.field && this.field.terrain && this.field.terrain.bayField && this.field.terrain.bayField.active);
      if (this.showEnvelope && !hasBay) this._drawUrbanEnvelope(ctx, st, z);
      if (this.field && this.field.terrain) this.field.terrain.render(this);
      if (this.sim && this.sim.industrialZones) this.sim.industrialZones.renderZones(this);

      // 2.5 v9.19 百度地图风格连续平滑「吸引度热力图」（基于 160² 第二自然吸引势场，零圆圈硬叠！）
      if (this.showHeatmap) this._drawAttractionHeatmap(ctx, z);
      if (this.showFuncHeatmap) this._drawFuncHeatmap(ctx, z);
      if (!isMirrorPass && this.showResourceView && this.field && this.field.resourceMap) {
        this.field.resourceMap.renderResourceOverlay(this, this.resourceViewLayers);
      }
      if (!isBpFocus && this.field && this.field.resourceMap) {
        this.field.resourceMap.renderAgriRoads(this);
      }

      // 3. 可选张量十字场
      if (this.showCrossField) this._drawCrossField(ctx, st, z);

      // 4. 玩家禁建区多边形
      this._drawPlayerZones(ctx, z);
      this._drawReplanRegionBox(ctx, z);

      const hwOnly = Boolean(this.highwayFocusMode || this.viewStage === 1);
      // 5. 实时下一步「蓝色规划蓝图」（若开启蓝图聚焦视图则移至去饱和底图之上最后绘制！）
      if (this.showBlueprint && !hwOnly && !isBpFocus) this._drawPlannedBlueprints(ctx, st, z);

      // 6. 已建三级张量道路（高速透视模式下淡化为 16% 参考底图，突出高速线形、立交与上下口！）
      const isMed = this.sim.isMedieval;
      const rMin = isMed ? st.medMinor : st.minor;
      const rArt = isMed ? st.medArterial : st.arterial;
      const rMaj = isMed ? st.medMajor : st.major;
      const rCas = isMed ? st.medCasing : st.casing;

      ctx.save();
      if (this.viewStage === 1 && !this.highwayFocusMode) ctx.globalAlpha = 0.0; else if (hwOnly) ctx.globalAlpha = 0.16;
      if (this.sim.medievalRoadsArchive && this.sim.medievalRoadsArchive.length) {
        this._drawArchivedMedievalCore(ctx, st, z);
      }
      // [Antigravity01 PERF-01 根治] 全缩放分级双层离屏缓存：
      // - z <= 0.42：全局增量离屏画布 1 次 drawImage (<0.8ms)；
      // - z > 0.42 (LOD2 近景)：同时维护全局增量缓存不清空，并启用“视口高清离屏快照缓存”
      //   （拖屏缩放期间变换复用快照，停稳 110ms 后高清重绘 1 次，静止观车每帧 <1ms！）
      if (typeof document !== 'undefined') {
        if (z <= 0.42) {
          this._drawBuiltRoadsCached(ctx, st, z, isMed, hwOnly, rMin, rArt, rMaj, rCas);
        } else {
          // 保持全局缓存增量同步，放大再缩回时零全图重绘尖峰！
          this._ensureBuiltRoadCache(isMed, hwOnly, rMin, rArt, rMaj, rCas, z);
          this._drawBuiltRoadsViewportCached(ctx, st, z, isMed, hwOnly, rMin, rArt, rMaj, rCas);
        }
      } else {
        if (!hwOnly && this.viewStage >= 3) {
          this._drawBuiltRoads(ctx, 'minor', Math.max(1.0, (isMed ? 2.4 : 2.8) * z), rMin, rCas);
        }
        if (!hwOnly && this.viewStage >= 2) {
          this._drawBuiltRoads(ctx, 'arterial', Math.max(1.6, (isMed ? 4.4 : 5.5) * z), rArt, rCas);
        }
        this._drawBuiltRoads(ctx, 'major', Math.max(2.2, (isMed ? 6.8 : 8.4) * z), rMaj, rCas);
      }

      if (isMed || this.sim.isEraEvolution) {
        if (isMed) this._drawMedievalFarmlandLanes(ctx, z);
        this._drawMedievalTradeRoads(ctx, z);
        this._drawMedievalWall2D(ctx, z);
      }
      ctx.restore();

      if (!isMed) {
        if ((this.showBlueprint || hwOnly) && this.sim.plannedHighways && this.sim.plannedHighways.length) {
          this._drawPlannedHighways(ctx, z);
        }
        if (this.sim.timedHighways && this.sim.timedHighways.length) {
          // 8. 现代区域高速 + 立交节点（高速透视模式下全亮、放大标出所有上下口 IC 与 3/4向 JCT）
          this._drawModernHighways(ctx, st, z, hwOnly);
        }
      }

      // 8.5 寻路通路高亮路线与起终点标针
      if (!isMirrorPass && this.pathTest && this.pathTest.active) this._drawPathTestOverlay(ctx, z);

      // 9. 城镇标签与可拖拽张量场源手柄
      if (!isMirrorPass) this._drawSubcenterBadges(ctx, z);
      ctx.restore(); // 结束 blueprintFocusMode 灰阶滤镜
      if (isBpFocus) {
        this._drawPlannedBlueprints(ctx, st, z);
      }
      if (!isMirrorPass) this._drawHubBadges(ctx);
      this._drawPlayerBuiltRoads(ctx, st, z);
      if (!isMirrorPass && this.zoningDebugMode && this.zoningDebugMode !== 'off' && this.sim && this.sim.zoningMap && this.sim.zoningMap.renderZoningDebugOverlay) {
        this.sim.zoningMap.renderZoningDebugOverlay(this, this.zoningDebugMode, this.sim);
      } else if (!isMirrorPass && this.showZoningMap && !isBpFocus && this.sim && this.sim.zoningMap) {
        this.sim.zoningMap.renderZoningOverlay(this, this.zoningFilters);
      }
      if (this.sim && this.sim.maritimeNet) this.sim.maritimeNet.render(this);
      if (!isMirrorPass && this.sim && this.sim.economy && this.sim.economy.render) this.sim.economy.render(this);
      if (!isMirrorPass && this.sim && this.sim.playerFactory) this.sim.playerFactory.render(this);
      if (this.sim && this.sim.railNet) this.sim.railNet.render(this);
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


    /** v9.20 四维功能叠加热力图：人口(绿) / 工业岗位(橙) / CBD岗位(天蓝) / 商业(蓝)，越热越深、越冷越浅，可任意叠加开关 */
    _drawFuncHeatmap(ctx, z) {
      if (!this.field || !this.sim || typeof document === 'undefined') return;
      const layers = this.funcHeatLayers || { pop: true, ind: true, cbd: true, comm: true };
      const mask = (layers.pop ? 1 : 0) | (layers.ind ? 2 : 0) | (layers.cbd ? 4 : 0) | (layers.comm ? 8 : 0);
      if (mask === 0) return;

      const dim = 160;
      const half = this.field._lutHalfSpan || 7000;
      const tVer = (this.field.terrain && this.field.terrain.terrainVersion) || 0;
      const builtBucket = Math.floor((this.sim.stats ? this.sim.stats.builtSegs : 0) / 80);
      const scCnt = (this.sim.subcenters || []).length;
      const icCnt = (this.sim.timedServiceICs || []).length;
      const sig = `${mask}|${builtBucket}|${scCnt}|${icCnt}|${this.field.seed}|${this.field.isMedieval ? 1 : 0}|${tVer}`;

      if (!this._funcHeatCanvas) {
        this._funcHeatCanvas = document.createElement('canvas');
        this._funcHeatCanvas.width = dim;
        this._funcHeatCanvas.height = dim;
        this._funcHeatCtx = this._funcHeatCanvas.getContext('2d');
      }
      if (this._funcHeatCacheSig !== sig) {
        const hctx = this._funcHeatCtx;
        const img = hctx.createImageData(dim, dim);
        const data = img.data;
        const tm = this.field.terrain;
        const hubs = this.field.hubs || [];
        const mh = hubs[0] || { x: 0, y: 0 };
        const subcenters = this.sim.subcenters || [];
        const p1s = [];
        const p2s = [];
        for (let i = 0; i < subcenters.length; i++) {
          if (subcenters[i].level === 1) p1s.push(subcenters[i]);
          else p2s.push(subcenters[i]);
        }
        const satHubs = [];
        for (let i = 1; i < hubs.length; i++) satHubs.push(hubs[i]);
        const serviceICs = this.sim.timedServiceICs || [];
        const feats = (tm && tm.features) || [];
        const incArr = this.sim._incRoadCount;
        const incDim = this.sim._incGridDim || 59;
        const incHalf = this.sim._incGridHalf || 6380;
        const incCell = this.sim._incGridCell || 220;

        // 单色浅->深色带（越冷越浅，越热越深饱和）
        const rampColor = (v, rL, gL, bL, rM, gM, bM, rD, gD, bD) => {
          if (v <= 0.5) {
            const t = v * 2;
            return [rL + (rM - rL) * t, gL + (gM - gL) * t, bL + (bM - bL) * t];
          }
          const t = (v - 0.5) * 2;
          return [rM + (rD - rM) * t, gM + (gD - gM) * t, bM + (bD - bM) * t];
        };

        const step = (half * 2) / (dim - 1);
        for (let gy = 0; gy < dim; gy++) {
          const wy = -half + gy * step;
          const row = gy * dim;
          for (let gx = 0; gx < dim; gx++) {
            const wx = -half + gx * step;
            const p4 = (row + gx) * 4;
            if (tm && tm.isRoadBlocked && tm.isRoadBlocked(wx, wy, 0)) {
              data[p4 + 3] = 0;
              continue;
            }
            // 读取实时已建道路密度（0~1），未开发荒野保持极浅/无色
            let builtD = 0;
            if (incArr) {
              const igx = Math.floor((wx + incHalf) / incCell);
              const igy = Math.floor((wy + incHalf) / incCell);
              if (igx >= 0 && igx < incDim && igy >= 0 && igy < incDim) {
                builtD = Math.min(1, incArr[igy * incDim + igx] / 9.5);
              }
            }
            const devMask = 0.14 + 0.86 * Math.pow(builtD, 0.65);

            // 1. CBD 岗位（天蓝色）：主城核 + 一级中心极高竞租核心
            let vCbd = 0;
            const dMain = Math.hypot(wx - mh.x, wy - mh.y);
            vCbd = Math.max(vCbd, Math.exp(-(dMain * dMain) / (860 * 860)));
            for (let i = 0; i < p1s.length; i++) {
              const d1 = Math.hypot(wx - p1s[i].x, wy - p1s[i].y);
              vCbd = Math.max(vCbd, 0.94 * Math.exp(-(d1 * d1) / (940 * 940)));
            }
            vCbd = Math.min(1, vCbd * devMask);

            // 2. 商业（蓝色）：主城核 + 一级中心 + 全部二级副中心 + 卫星镇中心
            let vComm = Math.exp(-(dMain * dMain) / (1180 * 1180)) * 0.92;
            for (let i = 0; i < p1s.length; i++) {
              const d1 = Math.hypot(wx - p1s[i].x, wy - p1s[i].y);
              vComm = Math.max(vComm, 0.88 * Math.exp(-(d1 * d1) / (1120 * 1120)));
            }
            for (let i = 0; i < p2s.length; i++) {
              const d2 = Math.hypot(wx - p2s[i].x, wy - p2s[i].y);
              vComm = Math.max(vComm, 0.96 * Math.exp(-(d2 * d2) / (760 * 760)));
            }
            for (let i = 0; i < satHubs.length; i++) {
              const ds = Math.hypot(wx - satHubs[i].x, wy - satHubs[i].y);
              vComm = Math.max(vComm, 0.58 * Math.exp(-(ds * ds) / (460 * 460)));
            }
            vComm = Math.min(1, vComm * devMask);

            // 3. 工业岗位（橙色）：资源卫星镇 + 高速上下口物流带 + 外围低地租工业环（避开CBD核心）
            let vInd = 0;
            for (let i = 0; i < satHubs.length; i++) {
              const ds = Math.hypot(wx - satHubs[i].x, wy - satHubs[i].y);
              vInd = Math.max(vInd, 0.98 * Math.exp(-(ds * ds) / (920 * 920)));
            }
            for (let i = 0; i < serviceICs.length; i++) {
              const dic = Math.hypot(wx - serviceICs[i].x, wy - serviceICs[i].y);
              vInd = Math.max(vInd, 0.84 * Math.exp(-(dic * dic) / (740 * 740)));
            }
            // 外环工业带（距主城 2.2~3.8km 且避开核心CBD）
            if (dMain > 1700 && dMain < 4200) {
              const ringD = (dMain - 2850) / 920;
              vInd = Math.max(vInd, 0.52 * Math.exp(-(ringD * ringD)) * builtD);
            }
            if (this.field.inPlayerZone && this.field.inPlayerZone(wx, wy, 20)) {
              vInd = Math.max(vInd, 0.92);
            }
            // 核心 CBD 内压低重工业
            if (dMain < 820) vInd *= (dMain / 820) * 0.45;
            vInd = Math.min(1, vInd * (0.22 + 0.78 * Math.pow(builtD, 0.55)));

            // 4. 人口/居住（绿色）：主城/一级/二级/卫星镇广泛居住环带 + 公园湖景宜居加成 - 重工业区略微排斥
            let vPop = Math.exp(-(dMain * dMain) / (2450 * 2450)) * 0.92;
            for (let i = 0; i < p1s.length; i++) {
              const d1 = Math.hypot(wx - p1s[i].x, wy - p1s[i].y);
              vPop = Math.max(vPop, 0.90 * Math.exp(-(d1 * d1) / (2300 * 2300)));
            }
            for (let i = 0; i < p2s.length; i++) {
              const d2 = Math.hypot(wx - p2s[i].x, wy - p2s[i].y);
              vPop = Math.max(vPop, 0.82 * Math.exp(-(d2 * d2) / (1280 * 1280)));
            }
            for (let i = 0; i < satHubs.length; i++) {
              const ds = Math.hypot(wx - satHubs[i].x, wy - satHubs[i].y);
              vPop = Math.max(vPop, 0.72 * Math.exp(-(ds * ds) / (860 * 860)));
            }
            // 公园/城市湖景宜居居住加成
            for (let i = 0; i < feats.length; i++) {
              const ft = feats[i];
              if (ft.kind === 'park' || ft.kind === 'lake' || ft.kind === 'wetland') {
                const df = Math.hypot(wx - ft.x, wy - ft.y);
                const fr = ft.r || 180;
                if (df >= fr && df <= fr + 460) {
                  vPop += 0.14 * Math.exp(-Math.pow((df - (fr + 140)) / 220, 2));
                }
              }
            }
            vPop = Math.min(1, Math.max(0, vPop * (1 - vInd * 0.28)) * (0.18 + 0.82 * Math.pow(builtD, 0.58)));

            // 叠加合成：各开启图层独立由浅到深着色，多图层重叠时按权重平滑混合并随总热度加深
            let wSum = 0, rSum = 0, gSum = 0, bSum = 0;
            let invAlpha = 1;
            const addLayer = (v, rL, gL, bL, rM, gM, bM, rD, gD, bD) => {
              const n = (v - 0.10) / 0.90;
              if (n <= 0) return;
              const nv = n > 1 ? 1 : n;
              const a = Math.pow(nv, 0.85) * 0.72;
              const rgb = rampColor(nv, rL, gL, bL, rM, gM, bM, rD, gD, bD);
              const w = a * (0.45 + 0.55 * nv);
              rSum += rgb[0] * w;
              gSum += rgb[1] * w;
              bSum += rgb[2] * w;
              wSum += w;
              invAlpha *= (1 - a);
            };

            if (layers.pop)  addLayer(vPop,  187, 247, 208,  34, 197, 94,   20, 83, 45);    // 人口：浅绿 → 翠绿 → 深森林绿
            if (layers.ind)  addLayer(vInd,  254, 215, 170,  249, 115, 22,  154, 52, 18);   // 工业岗位：浅橙 → 工业橙 → 深焦橙
            if (layers.cbd)  addLayer(vCbd,  186, 230, 253,  14, 165, 233,  3, 105, 161);   // CBD岗位：浅天蓝 → 天蓝 → 深天蓝
            if (layers.comm) addLayer(vComm, 191, 219, 254,  37, 99, 235,   30, 58, 138);   // 商业：浅蓝 → 宝蓝 → 深海蓝

            if (wSum <= 0.001) {
              data[p4 + 3] = 0;
            } else {
              data[p4]     = Math.round(rSum / wSum);
              data[p4 + 1] = Math.round(gSum / wSum);
              data[p4 + 2] = Math.round(bSum / wSum);
              data[p4 + 3] = Math.round(Math.min(0.84, 1 - invAlpha) * 255);
            }
          }
        }
        hctx.putImageData(img, 0, 0);
        this._funcHeatCacheSig = sig;
      }

      const tl = this.worldToScreen(-half, -half);
      const br = this.worldToScreen(half, half);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this._funcHeatCanvas, tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      ctx.restore();
    }

    /**
     * v9.22 发展吸引热力图（100% 读取单一真相源 field.getSparsityProfile）：
     * - 红色 (0级稀疏/密集, A >= 0.78): 2级格子填满3级小街道（克制小核心）
     * - 橙色 (1级稀疏,     0.58~0.78): 标准2级格子 + 少量3级小街道
     * - 黄色 (2级稀疏,     0.38~0.58): 放大2级格子，几乎无3级小街道
     * - 青色 (3级稀疏,     0.20~0.38): 大幅张开的2级格子（城际/近郊开阔区）
     * - 蓝色 (4级稀疏,     0.09~0.20): 极稀疏弯曲探索型2级道路
     * - 透明 (无吸引,      A < 0.09) : 荒野/禁建区
     */
    _drawAttractionHeatmap(ctx, z) {
      if (!this.field || typeof document === 'undefined') return;
      if (this.field._ensureFieldLut) this.field._ensureFieldLut();
      const dim = this.field._lutDim || 160;
      const half = this.field._lutHalfSpan || 7000;
      const tVer = (this.field.terrain && this.field.terrain.terrainVersion) || 0;
      const scCnt = (this.sim && this.sim.subcenters) ? this.sim.subcenters.length : 0;
      const sig = `v922|${this.field._lutVersion || 0}|${scCnt}|${this.field.seed}|${this.field.isMedieval ? 1 : 0}|${tVer}`;

      if (!this._heatCacheCanvas) {
        this._heatCacheCanvas = document.createElement('canvas');
        this._heatCacheCanvas.width = dim;
        this._heatCacheCanvas.height = dim;
        this._heatCacheCtx = this._heatCacheCanvas.getContext('2d');
      }
      if (this._heatCacheSig !== sig) {
        const hctx = this._heatCacheCtx;
        const img = hctx.createImageData(dim, dim);
        const data = img.data;
        const tm = this.field.terrain;
        const step = (half * 2) / (dim - 1);
        for (let gy = 0; gy < dim; gy++) {
          const wy = -half + gy * step;
          const row = gy * dim;
          for (let gx = 0; gx < dim; gx++) {
            const wx = -half + gx * step;
            const p4 = (row + gx) * 4;
            if (tm && tm.isRoadBlocked && tm.isRoadBlocked(wx, wy, 0)) {
              data[p4 + 3] = 0;
              continue;
            }
            const d = this.field.urbanDensity(wx, wy);
            if (d < 0.09) {
              data[p4 + 3] = 0;
              continue;
            }
            let r = 0, g = 0, b = 0, a = 0;
            if (d < 0.20) {
              // 4级稀疏：蓝色（浅蓝 → 天蓝，极稀疏弯曲探索区）
              const u = (d - 0.09) / 0.11;
              r = Math.round(96 * (1 - u) + 37 * u);
              g = Math.round(165 * (1 - u) + 99 * u);
              b = Math.round(250 * (1 - u) + 235 * u);
              a = Math.round(28 + u * 62);
            } else if (d < 0.38) {
              // 3级稀疏：青色（青蓝 → 亮青，大幅张开的大尺度2级格子）
              const u = (d - 0.20) / 0.18;
              r = Math.round(14 * (1 - u) + 20 * u);
              g = Math.round(165 * (1 - u) + 184 * u);
              b = Math.round(233 * (1 - u) + 166 * u);
              a = Math.round(92 + u * 36);
            } else if (d < 0.58) {
              // 2级稀疏：黄色（浅柠檬黄 → 明黄，放大2级格子、无3级小街）
              const u = (d - 0.38) / 0.20;
              r = Math.round(250 * (1 - u) + 250 * u);
              g = Math.round(230 * (1 - u) + 204 * u);
              b = Math.round(70 * (1 - u) + 21 * u);
              a = Math.round(130 + u * 30);
            } else if (d < 0.78) {
              // 1级稀疏：橙色（亮橙 → 暖橙，标准2级格子 + 少量3级小街）
              const u = (d - 0.58) / 0.20;
              r = Math.round(251 * (1 - u) + 249 * u);
              g = Math.round(146 * (1 - u) + 115 * u);
              b = Math.round(60 * (1 - u) + 22 * u);
              a = Math.round(160 + u * 28);
            } else {
              // 0级稀疏（密集）：红色（鲜红 → 深红，2级格子填满3级小街）
              const u = Math.min(1, (d - 0.78) / 0.22);
              r = Math.round(239 * (1 - u) + 185 * u);
              g = Math.round(68 * (1 - u) + 24 * u);
              b = Math.round(68 * (1 - u) + 24 * u);
              a = Math.round(190 + u * 36);
            }
            data[p4] = r;
            data[p4 + 1] = g;
            data[p4 + 2] = b;
            data[p4 + 3] = a;
          }
        }
        hctx.putImageData(img, 0, 0);
        this._heatCacheSig = sig;
      }

      const tl = this.worldToScreen(-half, -half);
      const br = this.worldToScreen(half, half);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this._heatCacheCanvas, tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      ctx.restore();
    }

    _drawCrossField(ctx, st, z) {
      const bay = this.field && this.field.terrain && this.field.terrain.bayField;
      const hasBay = Boolean(bay && bay.active);
      const step = hasBay ? 240 : (this.sim.isMedieval ? 95 : 260);
      const len = step * (hasBay ? 0.38 : 0.34) * z;
      if (len < 3) return;

      // v9.12 离屏张量十字场缓存：稳态相机 50× 推演直接 1 次 drawImage 贴图（5.4ms → <0.1ms！）
      if (typeof document !== 'undefined') {
        const w = this.canvas.width, h = this.canvas.height;
        const fVer = (this.field._lutVersion || 0) + (this.field._fieldVersion || 0);
        const eVer = (this.field.highwayNet && this.field.highwayNet.edgesVersion) || 0;
        const featLen = (this.field.terrain && this.field.terrain.features) ? this.field.terrain.features.length : 0;
        const sig = `${w}|${h}|${Math.round(this.cam.x)}|${Math.round(this.cam.y)}|${Math.round(z * 1000)}|${this.styleKey}|${this.sim.isMedieval ? 1 : 0}|${fVer}|${eVer}|${featLen}`;
        if (!this._crossCacheCanvas) {
          this._crossCacheCanvas = document.createElement('canvas');
          this._crossCacheCtx = this._crossCacheCanvas.getContext('2d');
        }
        if (this._crossCacheSig !== sig) {
          if (this._crossCacheCanvas.width !== w || this._crossCacheCanvas.height !== h) {
            this._crossCacheCanvas.width = w;
            this._crossCacheCanvas.height = h;
          }
          const cctx = this._crossCacheCtx;
          cctx.clearRect(0, 0, w, h);
          this._renderCrossFieldToCtx(cctx, st, z, bay, hasBay, step, len);
          this._crossCacheSig = sig;
        } else if (window.PerfStats) {
          window.PerfStats.crossCacheHits = (window.PerfStats.crossCacheHits || 0) + 1;
        }
        ctx.drawImage(this._crossCacheCanvas, 0, 0);
        return;
      }
      this._renderCrossFieldToCtx(ctx, st, z, bay, hasBay, step, len);
    }

    _renderCrossFieldToCtx(ctx, st, z, bay, hasBay, step, len) {
      const b = this.sim.gen.bounds;
      const minX = Math.max(-b.halfW, this.cam.x - (this.canvas.width * 0.55) / z);
      const maxX = Math.min(b.halfW, this.cam.x + (this.canvas.width * 0.55) / z);
      const minY = Math.max(-b.halfH, this.cam.y - (this.canvas.height * 0.55) / z);
      const maxY = Math.min(b.halfH, this.cam.y + (this.canvas.height * 0.55) / z);
      ctx.save();
      ctx.lineWidth = hasBay ? Math.max(1.1, Math.min(2.0, 1.35)) : 1.1;
      for (let wx = Math.floor(minX / step) * step; wx <= maxX; wx += step) {
        for (let wy = Math.floor(minY / step) * step; wy <= maxY; wy += step) {
          const tm = this.field && this.field.terrain;
          if (hasBay && bay.isRoadBlocked(wx, wy, 0)) continue;
          if (tm && tm.isFeatureBlocked && tm.isFeatureBlocked(wx, wy, 0)) continue;
          const t = this.field.sample(wx, wy);
          const mj = t.getMajor(), mn = t.getMinor();
          const p = this.worldToScreen(wx, wy);
          let colMaj = st.crossMajor;
          let colMin = st.crossMinor;
          const fb = tm && tm.sampleFeatureBoundaryTensor ? tm.sampleFeatureBoundaryTensor(wx, wy) : null;
          if (fb && fb.kind === 'urban_green' && fb.weight >= 0.45) {
            colMaj = 'rgba(16, 130, 82, 0.78)';
            colMin = 'rgba(16, 130, 82, 0.30)';
          } else if (hasBay) {
            const tt = bay.sampleTerrainTensor(wx, wy);
            if (tt && tt.coastWeight >= 0.65 && tt.coastWeight >= tt.mtnWeight) {
              colMaj = 'rgba(12, 84, 172, 0.72)';
              colMin = 'rgba(12, 84, 172, 0.28)';
            } else if (tt && tt.mtnWeight >= 0.55) {
              colMaj = 'rgba(180, 78, 12, 0.72)';
              colMin = 'rgba(180, 78, 12, 0.28)';
            } else {
              colMaj = 'rgba(30, 64, 115, 0.42)';
              colMin = 'rgba(71, 85, 105, 0.20)';
            }
          }
          ctx.beginPath();
          ctx.moveTo(p.x - mj.x * len, p.y - mj.y * len);
          ctx.lineTo(p.x + mj.x * len, p.y + mj.y * len);
          ctx.strokeStyle = colMaj; ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(p.x - mn.x * len * 0.65, p.y - mn.y * len * 0.65);
          ctx.lineTo(p.x + mn.x * len * 0.65, p.y + mn.y * len * 0.65);
          ctx.strokeStyle = colMin; ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawDisasterPreview(ctx, z) {
      const dm = this.disasterMode;
      if (!dm || !dm.active || dm.tool !== 'demolish') return;
      ctx.save();
      if (dm.p1 && dm.p2) {
        const s1 = this.worldToScreen(Math.min(dm.p1.x, dm.p2.x), Math.min(dm.p1.y, dm.p2.y));
        const s2 = this.worldToScreen(Math.max(dm.p1.x, dm.p2.x), Math.max(dm.p1.y, dm.p2.y));
        ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        ctx.fillRect(s1.x, s1.y, s2.x - s1.x, s2.y - s1.y);
        ctx.strokeRect(s1.x, s1.y, s2.x - s1.x, s2.y - s1.y);
      } else if (dm.p1) {
        const sp = this.worldToScreen(dm.p1.x, dm.p1.y);
        ctx.beginPath(); ctx.arc(sp.x, sp.y, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#ef4444'; ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.restore();
    }

    _drawReplanRegionBox(ctx, z) {
      const box = this.sim && this.sim.lastReplanBox;
      if (!box) return;
      const age = (this.sim.totalMonths || 0) - (box.createdMonth || 0);
      if (age > 4) return;
      const alpha = Math.max(0.15, 0.72 - age * 0.14);
      const p1 = this.worldToScreen(box.minX, box.minY);
      const p2 = this.worldToScreen(box.maxX, box.maxY);
      ctx.save();
      ctx.setLineDash([7, 5]);
      ctx.fillStyle = `rgba(16, 185, 129, ${(alpha * 0.12).toFixed(2)})`;
      ctx.strokeStyle = `rgba(16, 185, 129, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 1.8;
      ctx.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
      ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
      ctx.restore();
    }

    _drawPlayerBuiltRoads(ctx, st, z) {
      const roads = (this.sim && this.sim.playerRoads) || [];
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const r of roads) {
        if (!r.pts || r.pts.length < 2) continue;
        const wBase = r.tier === 'minor' ? 3.2 : (r.tier === 'arterial' ? 5.6 : 8.4);
        const wPx = Math.max(2.0, wBase * z);
        ctx.beginPath();
        for (let i = 0; i < r.pts.length; i++) {
          const sp = this.worldToScreen(r.pts[i].x, r.pts[i].y);
          if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        }
        // 翡翠绿高亮外描边 + 深色实线路面，一眼区分玩家自修道路与 AI 路网！
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = wPx + Math.max(2.2, 3.2 * z);
        ctx.stroke();
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = wPx;
        ctx.stroke();
        if (r.tier === 'major') {
          ctx.strokeStyle = '#a7f3d0';
          ctx.lineWidth = Math.max(0.9, 1.4 * z);
          ctx.stroke();
        }
      }
      // 自由拉线模式下的起点标针
      if (this.playerBuild && this.playerBuild.active && this.playerBuild.lineStart) {
        const sp = this.worldToScreen(this.playerBuild.lineStart.x, this.playerBuild.lineStart.y);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#10b981';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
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
      const segs = this.sim.activePlannedSegments || this.sim.plannedSegments;
      const dorm = this.sim._dormantPlannedSegments;
      const isDbg = Boolean(this.blueprintDebugMode || this.blueprintFocusMode);
      if ((!segs || !segs.length) && (!isDbg || !dorm || !dorm.length)) return;
      const cw = this.canvas.width, ch = this.canvas.height;
      const cx0 = cw * 0.5 - this.cam.x * z;
      const cy0 = ch * 0.5 - this.cam.y * z;
      const padW = 40 / Math.max(0.05, z);
      const vMinX = this.cam.x - (cw * 0.5) / z - padW;
      const vMaxX = this.cam.x + (cw * 0.5) / z + padW;
      const vMinY = this.cam.y - (ch * 0.5) / z - padW;
      const vMaxY = this.cam.y + (ch * 0.5) / z + padW;
      const fastOne = Boolean(this.sim._fastOneShot);

      // v10.4.0 蓝图算法Debug视图：不考虑资源/批次门控，先用【亮紫色】画出全部未规划潜路（含休眠池），再用【亮蓝虚线】画已规划蓝图！
      if (isDbg) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.beginPath();
        let unregCnt = 0;
        const tracePurpleList = (list) => {
          if (!list) return;
          for (let i = 0; i < list.length; i++) {
            const s = list[i];
            if (s.state !== 'planned' || s._batchReleased) continue;
            const a = s.a, b = s.b;
            if ((a.x < vMinX && b.x < vMinX) || (a.x > vMaxX && b.x > vMaxX) ||
                (a.y < vMinY && b.y < vMinY) || (a.y > vMaxY && b.y > vMaxY)) continue;
            ctx.moveTo(cx0 + a.x * z, cy0 + a.y * z);
            ctx.lineTo(cx0 + b.x * z, cy0 + b.y * z);
            unregCnt++;
          }
        };
        tracePurpleList(segs);
        tracePurpleList(dorm);
        if (unregCnt > 0) {
          ctx.strokeStyle = 'rgba(168, 85, 247, 0.88)';
          ctx.lineWidth = Math.max(1.8, 3.0 * z);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (!segs || !segs.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      let blueCnt = 0;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (s.state !== 'planned' || (!s._batchReleased && !fastOne)) continue;
        if (!isDbg && this.viewStage === 1 && s.tier !== 'major') continue;
        if (!isDbg && this.viewStage === 2 && s.tier === 'minor') continue;
        const a = s.a, b = s.b;
        if ((a.x < vMinX && b.x < vMinX) || (a.x > vMaxX && b.x > vMaxX) ||
            (a.y < vMinY && b.y < vMinY) || (a.y > vMaxY && b.y > vMaxY)) continue;
        ctx.moveTo(cx0 + a.x * z, cy0 + a.y * z);
        ctx.lineTo(cx0 + b.x * z, cy0 + b.y * z);
        blueCnt++;
      }
      if (blueCnt > 0) {
        ctx.strokeStyle = isDbg ? 'rgba(56, 189, 248, 0.55)' : st.blueprintGlow;
        ctx.lineWidth = isDbg ? Math.max(4.5, 6.5 * z) : Math.max(3.2, 5.4 * z);
        ctx.stroke();
        ctx.strokeStyle = isDbg ? '#0ea5e9' : st.blueprint;
        ctx.lineWidth = isDbg ? Math.max(2.0, 3.0 * z) : Math.max(1.3, 2.1 * z);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawArchivedMedievalCore(ctx, st, z) {
      const arch = this.sim.medievalRoadsArchive;
      if (!arch || !arch.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // 1. 历史保护区淡羊皮纸底色（清晰呈现保留的中世纪古城核与现代城外扩展的边界）
      const w = this.sim.medievalWall;
      if (w && w.verts && w.verts.length >= 3) {
        ctx.beginPath();
        for (let i = 0; i < w.verts.length; i++) {
          const sp = this.worldToScreen(w.verts[i].x, w.verts[i].y);
          if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(217, 198, 162, 0.34)';
        ctx.fill();
      }

      // 2. 拆墙改建的现代环城林荫大道（Ring Boulevard）
      for (const rb of (this.sim.ringBoulevardRoads || [])) {
        if (!rb.pts || rb.pts.length < 2) continue;
        ctx.beginPath();
        for (let i = 0; i < rb.pts.length; i++) {
          const sp = this.worldToScreen(rb.pts[i].x, rb.pts[i].y);
          if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        }
        ctx.strokeStyle = '#14532d';
        ctx.lineWidth = Math.max(4.4, 13.5 * z);
        ctx.stroke();
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = Math.max(2.6, 8.6 * z);
        ctx.stroke();
      }

      // 3. 保留的中世纪石板老街（暖米石色）与 v9.70.0 逐段沥青升级蓝图描边 → 深灰沥青路面
      const drawGroup = (isUpgraded, tier, widthPx, color, casing) => {
        ctx.beginPath();
        let has = false;
        for (const r of arch) {
          if (r.needsAsphaltUpgrade && r.asphaltUpgraded) continue; // 逐段升级中的道路由下方蓝图描边分层绘制
          if (Boolean(r.upgraded) !== isUpgraded || r.tier !== tier || r.pts.length < 2) continue;
          has = true;
          for (let i = 0; i < r.pts.length; i++) {
            const sp = this.worldToScreen(r.pts[i].x, r.pts[i].y);
            if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
          }
        }
        if (!has) return;
        ctx.strokeStyle = casing; ctx.lineWidth = widthPx + 1.8; ctx.stroke();
        ctx.strokeStyle = color; ctx.lineWidth = widthPx; ctx.stroke();
      };

      // 3b. [Antigravity01 PERF] 批量合批绘制沥青升级段（从每帧 4,500 次独立 stroke+save/restore 压缩为仅 5 次合批 stroke！）
      const cwA = this.canvas.width, chA = this.canvas.height;
      const cxA = cwA * 0.5 - this.cam.x * z, cyA = chA * 0.5 - this.cam.y * z;
      let hasUpDone = false, hasUpPend = false;
      ctx.beginPath();
      for (const r of arch) {
        if (!r.needsAsphaltUpgrade || !r.asphaltUpgraded || r.pts.length < 2) continue;
        const arr = r.asphaltUpgraded;
        for (let i = 0; i < r.pts.length - 1; i++) {
          if (arr[i] !== 1) continue;
          hasUpDone = true;
          ctx.moveTo(cxA + r.pts[i].x * z, cyA + r.pts[i].y * z);
          ctx.lineTo(cxA + r.pts[i + 1].x * z, cyA + r.pts[i + 1].y * z);
        }
      }
      if (hasUpDone) {
        const wUp = Math.max(1.8, 5.8 * z);
        ctx.strokeStyle = st.casing; ctx.lineWidth = wUp + 1.8; ctx.stroke();
        ctx.strokeStyle = st.arterial; ctx.lineWidth = wUp; ctx.stroke();
      }
      ctx.beginPath();
      for (const r of arch) {
        if (!r.needsAsphaltUpgrade || !r.asphaltUpgraded || r.pts.length < 2) continue;
        const arr = r.asphaltUpgraded;
        for (let i = 0; i < r.pts.length - 1; i++) {
          if (arr[i] === 1) continue;
          hasUpPend = true;
          ctx.moveTo(cxA + r.pts[i].x * z, cyA + r.pts[i].y * z);
          ctx.lineTo(cxA + r.pts[i + 1].x * z, cyA + r.pts[i + 1].y * z);
        }
      }
      if (hasUpPend) {
        const wPend = Math.max(1.8, 5.8 * z);
        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.90)';
        ctx.lineWidth = wPend + Math.max(3.2, 4.4 * z);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = '#7c6a51'; ctx.lineWidth = wPend + 1.0; ctx.stroke();
        ctx.strokeStyle = '#efe6d0'; ctx.lineWidth = Math.max(1.2, wPend - 0.6); ctx.stroke();
        ctx.restore();
      }

      if (this.viewStage >= 3) drawGroup(false, 'minor', Math.max(0.9, 2.8 * z), '#efe6d0', '#7c6a51');
      if (this.viewStage >= 2) drawGroup(false, 'arterial', Math.max(1.4, 4.6 * z), '#f2e8cf', '#6b5a42');
      // v10.8.0-r2 彻底根除「隐形虚空道路」：把参与 DCEL 区划与行人寻路的 upgradedTradeRoads / ringBoulevardRoads 全部真实绘制出来！
      const drawExtraArterials = (list, wBase, fillC, caseC) => {
        if (!list || !list.length) return;
        const ptsAll = [];
        for (let i = 0; i < list.length; i++) {
          const r = list[i];
          if (r && r.pts && r.pts.length >= 2) ptsAll.push(r.pts);
        }
        if (!ptsAll.length) return;
        ctx.beginPath();
        for (const pts of ptsAll) {
          const p0 = this.worldToScreen(pts[0].x, pts[0].y);
          ctx.moveTo(p0.x, p0.y);
          for (let k = 1; k < pts.length; k++) {
            const pk = this.worldToScreen(pts[k].x, pts[k].y);
            ctx.lineTo(pk.x, pk.y);
          }
        }
        ctx.strokeStyle = caseC;
        ctx.lineWidth = Math.max(2.4, wBase * z + 2.2);
        ctx.stroke();
        ctx.strokeStyle = fillC;
        ctx.lineWidth = Math.max(1.6, wBase * z);
        ctx.stroke();
      };
      if (this.viewStage >= 2) {
        drawExtraArterials(this.sim.upgradedTradeRoads, 5.2, '#475569', '#1e293b');
        drawExtraArterials(this.sim.ringBoulevardRoads, 6.2, '#334155', '#0f172a');
      }
      drawGroup(false, 'major', Math.max(2.0, 6.8 * z), '#f8efd6', '#5a4a33');

      // v7.0 城外沿用的中世纪道路统一转为真正现代二级道路配色（st.arterial 深灰沥青，彻底告别刺眼浅白色！），内城升级大道同步转为现代主干配色
      drawGroup(true, 'arterial', Math.max(1.8, 5.8 * z), st.arterial, st.casing);
      drawGroup(true, 'major', Math.max(2.0, 6.4 * z), st.arterial, st.casing);
      // 4. 城外原中世纪土路商道升级后的现代二级道路（arterial 次干道样式，不再是土路！）
      for (const utr of (this.sim.upgradedTradeRoads || [])) {
        if (!utr.pts || utr.pts.length < 2) continue;
        ctx.beginPath();
        for (let i = 0; i < utr.pts.length; i++) {
          const sp = this.worldToScreen(utr.pts[i].x, utr.pts[i].y);
          if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        }
        const wPx = Math.max(1.8, 6.2 * z);
        ctx.strokeStyle = st.casing; ctx.lineWidth = wPx + 1.8; ctx.stroke();
        ctx.strokeStyle = st.arterial; ctx.lineWidth = wPx; ctx.stroke();
      }
      ctx.restore();
    }

    _ensureBuiltRoadCache(isMed, hwOnly, rMin, rArt, rMaj, rCas, z = 0.25) {
      const dim = 2048;
      const halfSpan = 7000;
      const scale = dim / (halfSpan * 2);
      const hb0 = this.field.hubs && this.field.hubs[0];
      const h0Sig = hb0 ? `${Math.round(hb0.x)},${Math.round(hb0.y)}` : '0,0';
      const minorLodVis = (z < 0.14) ? 0 : 1;
      const sig = `${this.styleKey}|${isMed ? 1 : 0}|${this.viewStage}|${hwOnly ? 1 : 0}|ml${minorLodVis}|${this.sim._cacheEpoch || 0}|${this.field.seed}|${h0Sig}`;

      if (!this._builtCacheCanvas) {
        this._builtCacheCanvas = document.createElement('canvas');
        this._builtCacheCanvas.width = dim;
        this._builtCacheCanvas.height = dim;
        this._builtCacheCtx = this._builtCacheCanvas.getContext('2d');
      }

      const cctx = this._builtCacheCtx;
      const toC = (wx, wy) => ({ x: (wx + halfSpan) * scale, y: (wy + halfSpan) * scale });
      const tierWidths = {
        minor: Math.max(0.62, (isMed ? 1.6 : 1.75) * scale),
        arterial: Math.max(1.5, (isMed ? 4.4 : 5.5) * scale),
        major: Math.max(2.1, (isMed ? 6.8 : 8.4) * scale),
      };
      const tierColors = { minor: rMin, arterial: rArt, major: rMaj };

      const needFullRebake = this.sim._builtCacheDirty || this._builtCacheSig !== sig;
      if (needFullRebake) {
        cctx.clearRect(0, 0, dim, dim);
        cctx.save();
        cctx.lineCap = 'round';
        cctx.lineJoin = 'round';
        const tiers = [];
        if (!hwOnly && this.viewStage >= 3 && minorLodVis > 0) tiers.push('minor');
        if (!hwOnly && this.viewStage >= 2) tiers.push('arterial');
        tiers.push('major');
        const roads = this.sim.timedRoads || [];
        for (const tier of tiers) {
          cctx.beginPath();
          for (let i = 0; i < roads.length; i++) {
            const r = roads[i];
            if (r.tier !== tier || r.pts.length < 2) continue;
            let penDown = false;
            for (let k = 0; k < r.pts.length; k++) {
              const pt = r.pts[k];
              if (pt.birthT > 0.5) { penDown = false; continue; }
              const cx = (pt.x + halfSpan) * scale;
              const cy = (pt.y + halfSpan) * scale;
              if (!penDown) { cctx.moveTo(cx, cy); penDown = true; }
              else cctx.lineTo(cx, cy);
            }
          }
          const wPx = tierWidths[tier];
          if (tier === 'minor') {
            cctx.save();
            cctx.globalAlpha = 0.72;
            cctx.strokeStyle = tierColors[tier];
            cctx.lineWidth = wPx;
            cctx.stroke();
            cctx.restore();
          } else {
            cctx.strokeStyle = rCas;
            cctx.lineWidth = wPx + 1.5;
            cctx.stroke();
            cctx.strokeStyle = tierColors[tier];
            cctx.lineWidth = wPx;
            cctx.stroke();
          }
        }
        cctx.restore();
        this._builtCacheSig = sig;
        this.sim._builtCacheDirty = false;
        if (this.sim._newlyBuiltSegs) this.sim._newlyBuiltSegs.length = 0;
        if (window.PerfStats) window.PerfStats.builtCacheRebakes++;
      } else if (this.sim._newlyBuiltSegs && this.sim._newlyBuiltSegs.length > 0) {
        // 增量补画刚建成的少量路段（通常每帧仅 5~30 段！）
        const inc = this.sim._newlyBuiltSegs;
        cctx.save();
        cctx.lineCap = 'round';
        cctx.lineJoin = 'round';
        const tiers = [];
        if (!hwOnly && this.viewStage >= 3 && minorLodVis > 0) tiers.push('minor');
        if (!hwOnly && this.viewStage >= 2) tiers.push('arterial');
        tiers.push('major');
        for (const tier of tiers) {
          let hasAny = false;
          cctx.beginPath();
          for (let i = 0; i < inc.length; i++) {
            const s = inc[i];
            if (s.tier !== tier) continue;
            const p0 = toC(s.a.x, s.a.y), p1 = toC(s.b.x, s.b.y);
            cctx.moveTo(p0.x, p0.y);
            cctx.lineTo(p1.x, p1.y);
            hasAny = true;
          }
          if (!hasAny) continue;
          const wPx = tierWidths[tier];
          if (tier === 'minor') {
            cctx.save();
            cctx.globalAlpha = 0.72;
            cctx.strokeStyle = tierColors[tier];
            cctx.lineWidth = wPx;
            cctx.stroke();
            cctx.restore();
          } else {
            cctx.strokeStyle = rCas;
            cctx.lineWidth = wPx + 1.5;
            cctx.stroke();
            cctx.strokeStyle = tierColors[tier];
            cctx.lineWidth = wPx;
            cctx.stroke();
          }
        }
        cctx.restore();
        inc.length = 0;
        if (window.PerfStats) window.PerfStats.builtCacheIncDraws++;
      }
      return { canvas: this._builtCacheCanvas, halfSpan };
    }

    _drawBuiltRoadsCached(ctx, st, z, isMed, hwOnly, rMin, rArt, rMaj, rCas) {
      const cache = this._ensureBuiltRoadCache(isMed, hwOnly, rMin, rArt, rMaj, rCas, z);
      const tl = this.worldToScreen(-cache.halfSpan, -cache.halfSpan);
      const sizePx = cache.halfSpan * 2 * z;
      ctx.drawImage(cache.canvas, tl.x, tl.y, sizePx, sizePx);
      if (window.PerfStats) window.PerfStats.builtCacheHits++;
    }

    /**
     * [Antigravity01 PERF-01 根治] LOD2 近景（z > 0.42）视口高清离屏快照缓存：
     * - 支持镜像模式东西岸独立分槽（'W'/'E'/'N'），彻底杜绝双城交替渲染导致的每帧缓存抖动！
     * - 静止/跟车观战期间每帧仅执行 1 次 drawImage（<0.7ms）；
     * - 拖屏/缩放期间直接变换复用快照（60FPS 零掉帧），停稳 110ms 后按视口原分辨率高清烘焙 1 次！
     */
    _drawBuiltRoadsViewportCached(ctx, st, z, isMed, hwOnly, rMin, rArt, rMaj, rCas) {
      const cw = this.canvas.width, ch = this.canvas.height;
      const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      const slotKey = this._mirrorSide || 'N';
      if (!this._vpRoadSlots) this._vpRoadSlots = {};
      let slot = this._vpRoadSlots[slotKey];
      if (!slot) {
        const cv = document.createElement('canvas');
        slot = { canvas: cv, ctx: cv.getContext('2d'), snap: null, lastMoveMs: 0, lastCamKey: '' };
        this._vpRoadSlots[slotKey] = slot;
      }
      if (slot.canvas.width !== cw || slot.canvas.height !== ch) {
        slot.canvas.width = cw;
        slot.canvas.height = ch;
        slot.snap = null;
      }
      const builtVer = (this.sim.stats ? this.sim.stats.builtSegs : 0);
      const styleSig = `${slotKey}|${this.styleKey}|${isMed ? 1 : 0}|${this.viewStage}|${hwOnly ? 1 : 0}|${this.sim._cacheEpoch || 0}|${this.field.seed}`;
      const camKey = `${Math.round(this.cam.x * 2)}|${Math.round(this.cam.y * 2)}|${Math.round(z * 1000)}`;
      if (camKey !== slot.lastCamKey) {
        slot.lastCamKey = camKey;
        slot.lastMoveMs = nowMs;
      }

      const snap = slot.snap;
      const camSettled = (nowMs - slot.lastMoveMs) >= 110;
      const exactCam = Boolean(snap && snap.camKey === camKey && snap.styleSig === styleSig);
      const freshBuilt = Boolean(snap && snap.builtVer === builtVer);

      if (exactCam && freshBuilt) {
        ctx.drawImage(slot.canvas, 0, 0);
        this._vpRoadCacheHits = (this._vpRoadCacheHits || 0) + 1;
        if (window.PerfStats) window.PerfStats.builtCacheHits++;
        return;
      }
      // [OPEN-30 / RL38] 严格限制视口快照拉伸复用范围（仅允许微小位移<=8%且缩放比在0.82~1.22内），
      // 彻底杜绝高缩放平移/放大时旧快照移出屏幕导致道路层大面积空白或与低缩放图层不一致！
      if (snap && snap.styleSig === styleSig && freshBuilt && !camSettled) {
        const scale = z / snap.zoom;
        const dx = cw * 0.5 + (snap.camX - this.cam.x) * z - (cw * 0.5) * scale;
        const dy = ch * 0.5 + (snap.camY - this.cam.y) * z - (ch * 0.5) * scale;
        const smallPan = Math.abs(dx) <= cw * 0.08 && Math.abs(dy) <= ch * 0.08;
        const smallZoom = scale >= 0.82 && scale <= 1.22;
        if (smallPan && smallZoom) {
          ctx.drawImage(slot.canvas, dx, dy, cw * scale, ch * scale);
          this._vpRoadCacheHits = (this._vpRoadCacheHits || 0) + 1;
          if (window.PerfStats) window.PerfStats.builtCacheHits++;
          return;
        }
      }

      // 停稳或新建道路刷新：高清烘焙当前视口内道路至离屏画布
      const vctx = slot.ctx;
      vctx.clearRect(0, 0, cw, ch);
      if (!hwOnly && this.viewStage >= 3) {
        this._drawBuiltRoads(vctx, 'minor', Math.max(1.0, (isMed ? 2.4 : 2.8) * z), rMin, rCas);
      }
      if (!hwOnly && this.viewStage >= 2) {
        this._drawBuiltRoads(vctx, 'arterial', Math.max(1.6, (isMed ? 4.4 : 5.5) * z), rArt, rCas);
      }
      this._drawBuiltRoads(vctx, 'major', Math.max(2.2, (isMed ? 6.8 : 8.4) * z), rMaj, rCas);
      slot.snap = {
        styleSig, camKey, builtVer, bakedAtMs: nowMs,
        camX: this.cam.x, camY: this.cam.y, zoom: z,
      };
      ctx.drawImage(slot.canvas, 0, 0);
      if (window.PerfStats) window.PerfStats.builtCacheRebakes++;
    }

    _drawBuiltRoads(ctx, tier, widthPx, color, casingColor) {
      const roads = this.sim.timedRoads;
      if (!roads || !roads.length) return;
      const z = this.cam.zoom;
      const cw = this.canvas.width, ch = this.canvas.height;
      const cx0 = cw * 0.5 - this.cam.x * z;
      const cy0 = ch * 0.5 - this.cam.y * z;
      const padW = 120 / Math.max(0.05, z);
      const vMinX = this.cam.x - (cw * 0.5) / z - padW;
      const vMaxX = this.cam.x + (cw * 0.5) / z + padW;
      const vMinY = this.cam.y - (ch * 0.5) / z - padW;
      const vMaxY = this.cam.y + (ch * 0.5) / z + padW;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < roads.length; i++) {
        const r = roads[i];
        if (r.tier !== tier || r.pts.length < 2) continue;
        const pts = r.pts;
        for (let k = 0; k < pts.length - 1; k++) {
          const a = pts[k], b = pts[k + 1];
          if (a.birthT > 0.5 || b.birthT > 0.5) continue;
          if ((a.x < vMinX && b.x < vMinX) || (a.x > vMaxX && b.x > vMaxX) ||
              (a.y < vMinY && b.y < vMinY) || (a.y > vMaxY && b.y > vMaxY)) continue;
          ctx.moveTo(cx0 + a.x * z, cy0 + a.y * z);
          ctx.lineTo(cx0 + b.x * z, cy0 + b.y * z);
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

    _drawMedievalFarmlandLanes(ctx, z) {
      const lanes = this.sim.farmlandLanes;
      if (!lanes || !lanes.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const fl of lanes) {
        if (!fl.pts || fl.pts.length < 2) continue;
        if (this.sim.totalMonths < (fl.plannedMonth || 0)) continue;
        const builtEnd = fl.state === 'built' ? fl.pts.length - 1 : Math.max(0, fl.builtIdx || 0);
        // 已铺设段：很细的乡村农田笼络土路（明显细于城外二级路，勾勒不规则农田区块！）
        if (builtEnd >= 1) {
          ctx.beginPath();
          for (let i = 0; i <= builtEnd; i++) {
            const p = this.worldToScreen(fl.pts[i].x, fl.pts[i].y);
            if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
          }
          ctx.setLineDash([]);
          ctx.strokeStyle = 'rgba(222, 212, 190, 0.78)';
          ctx.lineWidth = Math.max(1.8, 3.8 * z);
          ctx.stroke();
          ctx.strokeStyle = '#9e8d6f';
          ctx.lineWidth = Math.max(1.0, 2.1 * z);
          ctx.stroke();
        }
        // 未铺设段：细蓝色虚线规划蓝图
        if (this.showBlueprint && builtEnd < fl.pts.length - 1) {
          ctx.beginPath();
          for (let i = builtEnd; i < fl.pts.length; i++) {
            const p = this.worldToScreen(fl.pts[i].x, fl.pts[i].y);
            if (i === builtEnd) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
          }
          ctx.setLineDash([Math.max(4, 9 * z), Math.max(3, 6 * z)]);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
          ctx.lineWidth = Math.max(3.2, 7.5 * z);
          ctx.stroke();
          ctx.strokeStyle = '#2563eb';
          ctx.lineWidth = Math.max(1.2, 2.6 * z);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.restore();
    }

    _drawMedievalTradeRoads(ctx, z) {
      if (!this.sim.tradeRoads.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const tr of this.sim.tradeRoads) {
        if (!tr.pts || tr.pts.length < 2) continue;
        const builtEnd = tr.state === 'built' ? tr.pts.length - 1 : Math.max(0, tr.builtIdx || 0);
        // 1. 已铺设段：实线土石一级商道
        if (builtEnd >= 1) {
          ctx.beginPath();
          for (let i = 0; i <= builtEnd; i++) {
            const p = this.worldToScreen(tr.pts[i].x, tr.pts[i].y);
            if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
          }
          ctx.setLineDash([]);
          ctx.strokeStyle = '#7d6e54';
          ctx.lineWidth = Math.max(3.6, 12.0 * z);
          ctx.stroke();
          ctx.strokeStyle = '#ede3c8';
          ctx.lineWidth = Math.max(2.2, 8.2 * z);
          ctx.stroke();
        }
        // 2. 未铺设段：醒目蓝色规划蓝图（先蓝图再铺设，绝不突然弹出！）
        if (this.showBlueprint && builtEnd < tr.pts.length - 1) {
          ctx.beginPath();
          for (let i = builtEnd; i < tr.pts.length; i++) {
            const p = this.worldToScreen(tr.pts[i].x, tr.pts[i].y);
            if (i === builtEnd) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
          }
          ctx.setLineDash([Math.max(6, 14 * z), Math.max(4, 9 * z)]);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
          ctx.lineWidth = Math.max(5.5, 14.0 * z);
          ctx.stroke();
          ctx.strokeStyle = '#2563eb';
          ctx.lineWidth = Math.max(2.2, 5.2 * z);
          ctx.stroke();
          ctx.setLineDash([]);
        }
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
      const drawBlueprintWallSeg = (a, b) => {
        const p0 = this.worldToScreen(a.x, a.y), p1 = this.worldToScreen(b.x, b.y);
        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([8, 6]);
        ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
        ctx.lineWidth = Math.max(6.5, 13.5 * z);
        ctx.stroke();
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = Math.max(2.6, 5.4 * z);
        ctx.stroke();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = Math.max(1.0, 1.8 * z);
        ctx.stroke();
        ctx.restore();
      };
      const drawBlueprintBastion = (x, y, size) => {
        const p = this.worldToScreen(x, y);
        const r = Math.max(4.2, size * z);
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 1.5;
        ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
        ctx.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
        ctx.restore();
      };

      ctx.save();
      ctx.lineCap = 'butt';
      const presMask = w.preservedSides;
      const sideProg = w.sideProgress;
      for (let i = 0; i < verts.length; i++) {
        if (presMask && !presMask[i]) continue;
        if (w.destroyedSides && w.destroyedSides[i]) continue; // v8.0 已被核打击/拆除摧毁的城墙段！
        const a = verts[i], b = verts[(i + 1) % verts.length];
        const prog = sideProg && sideProg[i] !== undefined ? sideProg[i] : (i < builtSides ? 1 : 0);
        const g = gateByEdge.get(i);
        if (prog < 1) {
          // v9.66.0 未建成城墙边：先绘制醒目蓝色虚线围墙蓝图 + 城门/角楼蓝图框
          if (g) {
            const halfG = (g.gateWidth || 42) * 0.5;
            const g1 = { x: g.x - g.tx * halfG, y: g.y - g.ty * halfG };
            const g2 = { x: g.x + g.tx * halfG, y: g.y + g.ty * halfG };
            drawBlueprintWallSeg(a, g1);
            drawBlueprintWallSeg(g2, b);
            drawBlueprintBastion(g1.x, g1.y, 10);
            drawBlueprintBastion(g2.x, g2.y, 10);
          } else {
            drawBlueprintWallSeg(a, b);
          }
          drawBlueprintBastion(a.x, a.y, 8.5);
          // 正在砌筑中的城墙边：沿蓝图从 A→B 实时生长石砌实线墙体！
          if (prog > 0.01) {
            const cur = { x: a.x + (b.x - a.x) * prog, y: a.y + (b.y - a.y) * prog };
            drawWallSeg(a, cur);
            drawBastion(a.x, a.y, 9, '#8f523b');
          }
          continue;
        }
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

    _drawPlannedHighways(ctx, z) {
      const bps = this.sim.plannedHighways;
      if (!bps || !bps.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const bp of bps) {
        if (!bp.pts || bp.pts.length < 2) continue;
        ctx.beginPath();
        for (let i = 0; i < bp.pts.length; i++) {
          const sp = this.worldToScreen(bp.pts[i].x, bp.pts[i].y);
          if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        }
        // 外层高亮青蓝发光带 + 内层虚线高速规划蓝图（醒目区分普通街路蓝图与已落地高速！）
        ctx.setLineDash([Math.max(8, 20 * z), Math.max(5, 12 * z)]);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = Math.max(8.0, 22 * z);
        ctx.stroke();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = Math.max(3.6, 11 * z);
        ctx.stroke();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = Math.max(1.2, 2.5 * z);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawModernHighways(ctx, st, z, hwOnly = false) {
      const hws = this.sim.timedHighways;
      if (!hws.length) return;
      const cw = this.canvas.width, ch = this.canvas.height;
      const cx0 = cw * 0.5 - this.cam.x * z;
      const cy0 = ch * 0.5 - this.cam.y * z;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // [Antigravity01 PERF] 按高程合批绘制全部高速段（从 ~800 次独立 stroke 压至 <=10 次合批 stroke，100% 视觉等价！）
      const drawByElev = (targetElev) => {
        const portals = targetElev === 'tunnel' ? [] : null;
        let hasAny = false;
        ctx.beginPath();
        for (let hi = 0; hi < hws.length; hi++) {
          const pts = hws[hi].pts;
          if (!pts || pts.length < 2) continue;
          let runStart = -1;
          const emitRun = (sIdx, eIdx) => {
            if (eIdx - sIdx < 1) return;
            hasAny = true;
            ctx.moveTo(cx0 + pts[sIdx].x * z, cy0 + pts[sIdx].y * z);
            for (let k = sIdx + 1; k <= eIdx; k++) {
              ctx.lineTo(cx0 + pts[k].x * z, cy0 + pts[k].y * z);
            }
            if (portals) {
              portals.push(pts[sIdx], pts[eIdx]);
            }
          };
          for (let i = 0; i < pts.length; i++) {
            const ev = pts[i].elev || 'surface';
            if (ev === targetElev) {
              if (runStart < 0) runStart = i;
            } else if (runStart >= 0) {
              emitRun(runStart, i); // 衔接过渡点，防止高程切换处出现缺口
              runStart = -1;
            }
          }
          if (runStart >= 0) emitRun(runStart, pts.length - 1);
        }
        if (!hasAny) return;
        if (targetElev === 'tunnel') {
          ctx.save();
          ctx.setLineDash([Math.max(4, 13 * z), Math.max(3, 9 * z)]);
          ctx.strokeStyle = 'rgba(69, 26, 3, 0.72)';
          ctx.lineWidth = Math.max(4.6, 14.0 * z);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(217, 119, 6, 0.78)';
          ctx.lineWidth = Math.max(2.6, 8.2 * z);
          ctx.stroke();
          ctx.restore();
          if (portals && portals.length) {
            const pr = Math.max(2.4, 7.5 * z);
            ctx.beginPath();
            for (let pi = 0; pi < portals.length; pi++) {
              const sx = cx0 + portals[pi].x * z, sy = cy0 + portals[pi].y * z;
              ctx.moveTo(sx + pr, sy);
              ctx.arc(sx, sy, pr, 0, Math.PI * 2);
            }
            ctx.fillStyle = '#451a03'; ctx.fill();
            ctx.strokeStyle = '#fcd34d'; ctx.lineWidth = 1.2; ctx.stroke();
          }
        } else if (targetElev === 'elevated') {
          ctx.save();
          ctx.translate(Math.max(2.5, 6 * z), Math.max(3.0, 7.5 * z));
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.34)';
          ctx.lineWidth = Math.max(6.2, 18.5 * z);
          ctx.stroke();
          ctx.restore();
          ctx.strokeStyle = '#451a03';
          ctx.lineWidth = Math.max(6.0, 17.5 * z);
          ctx.stroke();
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = Math.max(4.2, 13.2 * z);
          ctx.stroke();
          ctx.strokeStyle = '#fef3c7';
          ctx.lineWidth = Math.max(1.0, 2.2 * z);
          ctx.stroke();
        } else {
          ctx.strokeStyle = st.highwayCasing;
          ctx.lineWidth = Math.max(5.2, 15.5 * z);
          ctx.stroke();
          ctx.strokeStyle = st.highway;
          ctx.lineWidth = Math.max(3.6, 11.6 * z);
          ctx.stroke();
          ctx.strokeStyle = st.highwayMedian;
          ctx.lineWidth = Math.max(0.9, 1.9 * z);
          ctx.stroke();
        }
      };

      drawByElev('tunnel');
      drawByElev('surface');
      drawByElev('elevated');

      // 绘制城市出入口互通（Service IC：菱形匝道合批 + 绿色出入口标识）
      const ics = this.sim.timedServiceICs || [];
      if (ics.length) {
        const halfL = Math.max(7, 52 * z);
        const halfW = Math.max(4, 24 * z);
        const icR = Math.max(hwOnly ? 4.2 : 2.6, (hwOnly ? 14 : 9) * z);
        ctx.beginPath();
        for (let i = 0; i < ics.length; i++) {
          const ic = ics[i];
          const px = cx0 + ic.x * z, py = cy0 + ic.y * z;
          if (px < -80 || px > cw + 80 || py < -80 || py > ch + 80) continue;
          const ca = Math.cos(ic.hwAngle || 0), sa = Math.sin(ic.hwAngle || 0);
          const pa = -sa, pb = ca;
          ctx.moveTo(px - ca * halfL, py - sa * halfL);
          ctx.lineTo(px + pa * halfW, py + pb * halfW);
          ctx.lineTo(px + ca * halfL, py + sa * halfL);
          ctx.lineTo(px - pa * halfW, py - pb * halfW);
          ctx.closePath();
        }
        ctx.strokeStyle = '#064e3b'; ctx.lineWidth = Math.max(2.2, 5.2 * z); ctx.stroke();
        ctx.strokeStyle = '#34d399'; ctx.lineWidth = Math.max(1.2, 2.8 * z); ctx.stroke();

        ctx.beginPath();
        for (let i = 0; i < ics.length; i++) {
          const ic = ics[i];
          const px = cx0 + ic.x * z, py = cy0 + ic.y * z;
          if (px < -80 || px > cw + 80 || py < -80 || py > ch + 80) continue;
          ctx.moveTo(px + icR, py);
          ctx.arc(px, py, icR, 0, Math.PI * 2);
        }
        ctx.fillStyle = '#10b981'; ctx.fill();
        ctx.strokeStyle = '#ecfdf5'; ctx.lineWidth = hwOnly ? 2.0 : 1.2; ctx.stroke();

        if (hwOnly) {
          const fLen = Math.max(14, 75 * z);
          ctx.font = '700 10px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (let i = 0; i < ics.length; i++) {
            const ic = ics[i];
            const px = cx0 + ic.x * z, py = cy0 + ic.y * z;
            if (px < -80 || px > cw + 80 || py < -80 || py > ch + 80) continue;
            const ra = ic.roadAngle !== undefined ? ic.roadAngle : ((ic.hwAngle || 0) + Math.PI * 0.5);
            ctx.beginPath();
            ctx.moveTo(px - Math.cos(ra) * fLen, py - Math.sin(ra) * fLen);
            ctx.lineTo(px + Math.cos(ra) * fLen, py + Math.sin(ra) * fLen);
            ctx.strokeStyle = '#34d399'; ctx.lineWidth = 2.0; ctx.stroke();
            const lbl = `上下口 ${ic.id.toUpperCase()}`;
            const tw = ctx.measureText(lbl).width + 10;
            ctx.fillStyle = 'rgba(6, 78, 59, 0.92)';
            ctx.fillRect(px - tw * 0.5, py - 22, tw, 15);
            ctx.strokeStyle = '#34d399'; ctx.lineWidth = 1;
            ctx.strokeRect(px - tw * 0.5, py - 22, tw, 15);
            ctx.fillStyle = '#ecfdf5';
            if (this._mirrorFlipX) { ctx.save(); ctx.translate(px, py - 14.5); ctx.scale(-1, 1); ctx.fillText(lbl, 0, 0); ctx.restore(); }
            else ctx.fillText(lbl, px, py - 14.5);
          }
        }
      }

      // 绘制高速×高速系统枢纽立交（3向定向/喇叭 JCT、4向全互通高架 JCT —— 合批绘制，压降 ~200 stroke/f 至 4 stroke/f！）
      const jcts = this.sim.timedInterchanges || [];
      if (jcts.length) {
        const drawJctRamps = (is4Way) => {
          let hasR = false;
          ctx.beginPath();
          for (let ji = 0; ji < jcts.length; ji++) {
            const jct = jcts[ji];
            if ((jct.jctType === '4way') !== is4Way) continue;
            const ramps = jct.ramps;
            if (!ramps || !ramps.length) continue;
            const jx = cx0 + jct.x * z, jy = cy0 + jct.y * z;
            if (jx < -260 || jx > cw + 260 || jy < -260 || jy > ch + 260) continue;
            for (let ri = 0; ri < ramps.length; ri++) {
              const ramp = ramps[ri];
              if (ramp.length < 2) continue;
              hasR = true;
              ctx.moveTo(cx0 + ramp[0].x * z, cy0 + ramp[0].y * z);
              for (let i = 1; i < ramp.length; i++) {
                ctx.lineTo(cx0 + ramp[i].x * z, cy0 + ramp[i].y * z);
              }
            }
          }
          if (!hasR) return;
          ctx.strokeStyle = '#451a03';
          ctx.lineWidth = Math.max(3.2, 9.2 * z);
          ctx.stroke();
          ctx.strokeStyle = is4Way ? '#f97316' : '#f59e0b';
          ctx.lineWidth = Math.max(1.9, 5.6 * z);
          ctx.stroke();
        };
        drawJctRamps(false);
        drawJctRamps(true);

        const drawJctDiscs = (is4Way) => {
          const r = Math.max(4.5, (is4Way ? 28 : 20) * z);
          let hasD = false;
          ctx.beginPath();
          for (let ji = 0; ji < jcts.length; ji++) {
            const jct = jcts[ji];
            if ((jct.jctType === '4way') !== is4Way) continue;
            const px = cx0 + jct.x * z, py = cy0 + jct.y * z;
            if (px < -60 || px > cw + 60 || py < -60 || py > ch + 60) continue;
            hasD = true;
            ctx.moveTo(px + r, py);
            ctx.arc(px, py, r, 0, Math.PI * 2);
          }
          if (!hasD) return;
          ctx.fillStyle = is4Way ? '#ea580c' : '#d97706';
          ctx.fill();
          ctx.strokeStyle = '#fffbeb';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        };
        drawJctDiscs(false);
        drawJctDiscs(true);

        if (hwOnly || z >= 0.085) {
          ctx.font = '700 10px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#ffffff';
          for (let ji = 0; ji < jcts.length; ji++) {
            const jct = jcts[ji];
            const px = cx0 + jct.x * z, py = cy0 + jct.y * z;
            if (px < -60 || px > cw + 60 || py < -60 || py > ch + 60) continue;
            const jLbl = jct.jctType === '4way' ? '4向' : jct.jctType === '3way' ? '3向' : `${jct.degree}向`;
            if (this._mirrorFlipX) { ctx.save(); ctx.translate(px, py); ctx.scale(-1, 1); ctx.fillText(jLbl, 0, 0); ctx.restore(); }
            else ctx.fillText(jLbl, px, py);
          }
        }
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
      const subs = this.sim.subcenters || [];
      const mainHub = (this.field && this.field.hubs && this.field.hubs[0]) || null;
      ctx.save();

      // v9.8 区域视图（可随时点击底部「🗺 区域视图」开关）：清晰展示主城区 + 各一级中心独立市域 + 二级中心郊区加密圈与归属关系！
      if (this.showZoneView && !this.sim.isMedieval) {
        // 1. 主城区（一级主核区域范围：内核心圈 1450m + 外辐射圈 2550m）
        if (mainHub) {
          const mp = this.worldToScreen(mainHub.x, mainHub.y);
          ctx.beginPath();
          ctx.arc(mp.x, mp.y, Math.max(24, 2550 * z), 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(59, 130, 246, 0.065)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(59, 130, 246, 0.45)';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([8, 6]);
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(mp.x, mp.y, Math.max(16, 1450 * z), 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(59, 130, 246, 0.08)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(96, 165, 250, 0.65)';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([5, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        // 2. 一级中心（独立市级区域范围：内核心圈 1600m + 外辐射圈 2750m）与二级中心归属虚线
        for (const sc of subs) {
          const p = this.worldToScreen(sc.x, sc.y);
          if (sc.level === 1) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(24, 2750 * z), 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(245, 158, 11, 0.07)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
            ctx.lineWidth = 1.8;
            ctx.setLineDash([8, 6]);
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(16, 1600 * z), 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(245, 158, 11, 0.10)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([5, 4]);
            ctx.stroke();
            ctx.setLineDash([]);
          } else {
            // 归属连线：清晰标示该二级中心属于主城区还是高新/天府一级中心的郊区！
            if (sc.parentX !== undefined && sc.parentY !== undefined) {
              const pp = this.worldToScreen(sc.parentX, sc.parentY);
              ctx.beginPath();
              ctx.moveTo(pp.x, pp.y);
              ctx.lineTo(p.x, p.y);
              ctx.strokeStyle = sc.parentId === 'main' ? 'rgba(96, 165, 250, 0.28)' : 'rgba(251, 191, 36, 0.36)';
              ctx.lineWidth = 1.2;
              ctx.setLineDash([4, 5]);
              ctx.stroke();
              ctx.setLineDash([]);
            }
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(11, 520 * z), 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.62)';
            ctx.lineWidth = 1.4;
            ctx.setLineDash([4, 4]);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }

      if (!subs.length) { ctx.restore(); return; }
      ctx.font = '600 10.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const sc of subs) {
        const p = this.worldToScreen(sc.x, sc.y);
        const isL1 = sc.level === 1;

        ctx.font = isL1 ? '700 11.5px system-ui, sans-serif' : '600 10px system-ui, sans-serif';
        const tw = ctx.measureText(sc.label).width + (isL1 ? 16 : 12);
        const bh = isL1 ? 20 : 17;
        ctx.fillStyle = isL1 ? 'rgba(120, 53, 15, 0.92)' : 'rgba(14, 116, 144, 0.84)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(p.x - tw * 0.5, p.y - bh * 0.5, tw, bh, 5);
        else ctx.rect(p.x - tw * 0.5, p.y - bh * 0.5, tw, bh);
        ctx.fill();
        if (isL1) {
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
        ctx.fillStyle = isL1 ? '#fef3c7' : '#f0f9ff';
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
