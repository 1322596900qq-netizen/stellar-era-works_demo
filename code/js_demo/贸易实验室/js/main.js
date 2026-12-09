/**
 * @file js/main.js
 * @description 贸易实验室 v0.2 主入口：
 * - 完整支持桌面端滚轮缩放 + 手机端双指捏合缩放（Pinch-to-Zoom）+ 右下角快捷缩放按钮
 * - 顶部工具栏一键收起/展开（手机端默认精简不挡地图，桌面端默认紧凑展开）
 * - 矩形框选 & 任意套索实时计算区域 GDP / 人均 GDP
 */
(function () {
  window.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('worldCanvas');
    const terrain = new window.FourIslandTerrain(202612);
    const world = window.WorldLayout.buildWorld(terrain);
    const engine = new window.TradeEconomyEngine(terrain, world);
    const renderer = new window.WorldRenderer(canvas, terrain, engine);
    const ui = new window.TradeLabUI(engine, renderer);

    window.TradeLabApp = { terrain, world, engine, renderer, ui };

    renderer.fitToScreen();
    window.addEventListener('resize', () => renderer.render(performance.now() * 0.001));

    // 顶部栏一键收起/展开（移动端默认精简模式，释放视野）
    const topBar = document.getElementById('topBar');
    const btnToggleTopBar = document.getElementById('btnToggleTopBar');
    const setCompact = (compact) => {
      if (!topBar || !btnToggleTopBar) return;
      topBar.classList.toggle('compact', compact);
      btnToggleTopBar.textContent = compact ? '▼ 展开' : '▲ 收起';
    };
    if (window.innerWidth < 820) {
      setCompact(true);
    } else {
      // 桌面端默认打开 GDP 榜与物价面板且不遮挡中央海域
      const pGdp = document.getElementById('panelGdp');
      const pMkt = document.getElementById('panelMarket');
      if (pGdp) {
        pGdp.classList.remove('hidden');
        const b = document.querySelector('[data-panel-toggle="panelGdp"]');
        if (b) b.classList.add('active');
      }
      if (pMkt) {
        pMkt.classList.remove('hidden');
        const b = document.querySelector('[data-panel-toggle="panelMarket"]');
        if (b) b.classList.add('active');
      }
      ui.update();
    }
    if (btnToggleTopBar) {
      btnToggleTopBar.addEventListener('click', () => {
        setCompact(!topBar.classList.contains('compact'));
      });
    }

    // 右下角缩放按钮
    const btnZoomIn = document.getElementById('btnZoomIn');
    const btnZoomOut = document.getElementById('btnZoomOut');
    const btnZoomFit = document.getElementById('btnZoomFit');
    if (btnZoomIn) btnZoomIn.onclick = () => renderer.zoomBy(1.38);
    if (btnZoomOut) btnZoomOut.onclick = () => renderer.zoomBy(0.72);
    if (btnZoomFit) btnZoomFit.onclick = () => renderer.fitToScreen();

    // 速度控制
    let speedMult = 1;
    document.querySelectorAll('[data-speed]').forEach(btn => {
      btn.addEventListener('click', () => {
        speedMult = Number(btn.getAttribute('data-speed'));
        document.querySelectorAll('[data-speed]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    // 摄像机视角跳转
    document.querySelectorAll('[data-cam]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-cam');
        if (target === 'ALL') renderer.fitToScreen();
        else renderer.focusNation(target);
      });
    });

    // 图层开关
    const btnHeatGdp = document.getElementById('btnHeatGdp');
    const btnHeatPc = document.getElementById('btnHeatPc');
    const btnRatios = document.getElementById('btnRatios');
    if (btnHeatGdp) {
      btnHeatGdp.onclick = () => {
        renderer.overlays.heatmap = renderer.overlays.heatmap === 'gdp' ? 'none' : 'gdp';
        btnHeatGdp.classList.toggle('active', renderer.overlays.heatmap === 'gdp');
        if (btnHeatPc) btnHeatPc.classList.remove('active');
      };
    }
    if (btnHeatPc) {
      btnHeatPc.onclick = () => {
        renderer.overlays.heatmap = renderer.overlays.heatmap === 'percapita' ? 'none' : 'percapita';
        btnHeatPc.classList.toggle('active', renderer.overlays.heatmap === 'percapita');
        if (btnHeatGdp) btnHeatGdp.classList.remove('active');
      };
    }
    if (btnRatios) {
      btnRatios.onclick = () => {
        renderer.overlays.showRatios = !renderer.overlays.showRatios;
        btnRatios.classList.toggle('active', renderer.overlays.showRatios);
      };
    }

    // 工具模式：'pan' | 'box' | 'lasso'
    let toolMode = 'pan';
    const setTool = (m) => {
      toolMode = m;
      canvas.classList.toggle('selecting', m !== 'pan');
      document.querySelectorAll('[data-tool]').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-tool') === m);
      });
    };
    document.querySelectorAll('[data-tool]').forEach(btn => {
      btn.onclick = () => {
        const m = btn.getAttribute('data-tool');
        setTool(toolMode === m && m !== 'pan' ? 'pan' : m);
      };
    });

    // 多指触控追踪（支持手机端双指捏合缩放 Pinch-to-Zoom + 单指平移/套索）
    const pointers = new Map();
    let pinchLastDist = 0;
    let pinchLastMid = null;
    let panStart = null;
    let boxOrigin = null;

    const hoverTip = document.getElementById('hoverTip');

    canvas.addEventListener('pointerdown', (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);

      if (pointers.size === 2) {
        // 进入双指捏合缩放模式
        const pts = Array.from(pointers.values());
        pinchLastDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        pinchLastMid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
        panStart = null;
        return;
      }

      if (pointers.size === 1) {
        if (toolMode === 'pan') {
          canvas.classList.add('dragging');
          panStart = { sx: e.clientX, sy: e.clientY, cx: renderer.cam.x, cy: renderer.cam.y };
        } else if (toolMode === 'box') {
          boxOrigin = renderer.screenToWorld(e.clientX, e.clientY);
          renderer.selectionShape = { mode: 'box', pts: [boxOrigin, boxOrigin, boxOrigin, boxOrigin] };
        } else if (toolMode === 'lasso') {
          const pt = renderer.screenToWorld(e.clientX, e.clientY);
          renderer.selectionShape = { mode: 'lasso', pts: [pt] };
        }
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (pointers.has(e.pointerId)) {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      // 双指捏合缩放 + 双指平移
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        const mid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
        if (pinchLastDist > 0) {
          const factor = dist / pinchLastDist;
          renderer.zoomBy(factor, mid.x, mid.y);
          if (pinchLastMid) {
            renderer.cam.x -= (mid.x - pinchLastMid.x) / renderer.cam.zoom;
            renderer.cam.y -= (mid.y - pinchLastMid.y) / renderer.cam.zoom;
          }
        }
        pinchLastDist = dist;
        pinchLastMid = mid;
        return;
      }

      const wp = renderer.screenToWorld(e.clientX, e.clientY);
      if (pointers.size === 0) {
        let hitHtml = '';
        for (let i = 0; i < engine.allBuildings.length; i++) {
          const b = engine.allBuildings[i];
          if (Math.abs(wp.x - b.x) <= b.w * 0.65 && Math.abs(wp.y - b.y) <= b.h * 0.65) {
            if (b.kind === 'factory') {
              const g = window.TradeAssets.GOODS_MAP[b.goodId];
              hitHtml = `<b>${b.name}</b>（${b.nationId}岛）<br>产出：${g.name} ${b.outputPerSec.toFixed(2)}/s<br>运转率：${Math.round(b.efficiency * 100)}% · 增加值 ¥${Math.round(b.valueAdded * 12)}/年`;
            } else if (b.kind === 'warehouse') {
              hitHtml = `<b>${b.name}</b>（${b.nationId}岛）<br>库存水位：${Math.round(b.totalStock)} / ${b.capacity}`;
            } else if (b.kind === 'port') {
              hitHtml = `<b>${b.name}</b><br>跨岛深水贸易港 · 自动化航运调度`;
            }
            break;
          }
        }
        if (hoverTip) {
          if (hitHtml) {
            hoverTip.innerHTML = hitHtml;
            hoverTip.style.left = (e.clientX + 14) + 'px';
            hoverTip.style.top = (e.clientY + 14) + 'px';
            hoverTip.style.display = 'block';
          } else {
            hoverTip.style.display = 'none';
          }
        }
        return;
      }

      if (pointers.size === 1) {
        if (toolMode === 'pan' && panStart) {
          renderer.cam.x = panStart.cx - (e.clientX - panStart.sx) / renderer.cam.zoom;
          renderer.cam.y = panStart.cy - (e.clientY - panStart.sy) / renderer.cam.zoom;
        } else if (toolMode === 'box' && boxOrigin) {
          renderer.selectionShape = {
            mode: 'box',
            pts: [
              { x: boxOrigin.x, y: boxOrigin.y },
              { x: wp.x, y: boxOrigin.y },
              { x: wp.x, y: wp.y },
              { x: boxOrigin.x, y: wp.y }
            ]
          };
          const res = engine.queryPolygonRegion(renderer.selectionShape.pts);
          ui.showRegionResult(res, '矩形框选区域');
        } else if (toolMode === 'lasso' && renderer.selectionShape) {
          const pts = renderer.selectionShape.pts;
          const last = pts[pts.length - 1];
          if (Math.hypot(wp.x - last.x, wp.y - last.y) > 45) {
            pts.push(wp);
            if (pts.length >= 3) {
              const res = engine.queryPolygonRegion(pts);
              ui.showRegionResult(res, '任意套索区域');
            }
          }
        }
      }
    });

    const endPointer = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) {
        pinchLastDist = 0;
        pinchLastMid = null;
      }
      if (pointers.size === 0) {
        canvas.classList.remove('dragging');
        if (toolMode !== 'pan' && renderer.selectionShape && renderer.selectionShape.pts.length >= 3) {
          const res = engine.queryPolygonRegion(renderer.selectionShape.pts);
          ui.showRegionResult(res, toolMode === 'box' ? '矩形框选区域' : '任意套索区域');
        }
      }
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      renderer.zoomBy(e.deltaY < 0 ? 1.15 : 0.87, e.clientX, e.clientY);
    }, { passive: false });

    let lastTs = performance.now();
    let uiAccum = 0;
    function frame(ts) {
      const rawDt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      engine.update(rawDt * speedMult);
      renderer.render(ts * 0.001);

      uiAccum += rawDt;
      if (uiAccum >= 0.45) {
        uiAccum = 0;
        ui.update();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
})();
