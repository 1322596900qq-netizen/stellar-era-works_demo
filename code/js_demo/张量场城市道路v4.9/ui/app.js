/**
 * @file ui/app.js
 * @description 纯道路张量地图实验室 v3 主控制器：双时代切换、真按月渐进播放、蓝图模式、禁建区绘制、场源拖拽与参数实时调节。
 */
(function () {
  const PRESETS = window.ROAD_LAB_PRESETS;

  function initApp() {
    const canvas = document.getElementById('roadCanvas');
    const field = new window.TensorField(2026);
    const playerPlan = new window.PlayerZoneManager();
    field.playerPlan = playerPlan;
    const gen = new window.StreamlineRoadGenerator(field, { halfW: 2150, halfH: 1800 });
    const sim = new window.PureRoadGrowthSim(field, gen);
    const renderer = new window.PureRoadRenderer(canvas, field, sim);

    let currentPreset = 'medieval';
    let roadParams = { majorSep: 96, arterialSep: 54, minorSep: 28 };
    let paused = true;
    let speed = 5;
    let planDirty = false;

    const btnPause = document.getElementById('btnPause');

    function showToast(msg) {
      const el = document.getElementById('toast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('show'), 2200);
    }

    function updateHUD() {
      const s = sim.stats;
      const km = s.diameterM >= 1000 ? `${(s.diameterM / 1000).toFixed(2)}km` : `${s.diameterM}m`;
      document.getElementById('hudPreset').textContent = s.stageLabel;
      const arch = field.archetypeName ? ` · ${field.archetypeName}` : '';
      document.getElementById('hudStats').textContent =
        `#${field.seed}${arch} · ${field.resourceCount || 0}资源点 · 第${sim.year}年${sim.month}月 · 直径${km}`;
    }

    const DEFAULT_MORPH = {
      mainRadiusScale: 1.04,
      mainFalloff: 1.28,
      satRadiusScale: 0.85,
      satFalloff: 1.40,
      funnelStrength: 0.30,
      funnelNearW: 640,
      funnelFarW: 320,
      funnelDirBias: 0.11,
      barrenPenalty: 0.10,
      majorMinD: 0.22,
      arterialMinD: 0.45,
      minorMinD: 0.66,
      sparse3xScale: 2.6,
      sparse4xScale: 3.6,
      tierLagArt: 0.095,
      tierLagMinor: 0.195,
      subcenterMax: 3,
      resourceCountOverride: 0,
    };

    function syncSliders() {
      const mp = field.morphParams;
      const setS = (id, vid, val, txt) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
        const vel = document.getElementById(vid);
        if (vel) vel.textContent = txt;
      };
      setS('rngMajor', 'valMajor', roadParams.majorSep, `${roadParams.majorSep}m`);
      setS('rngArt', 'valArt', roadParams.arterialSep, `${roadParams.arterialSep}m`);
      setS('rngMinor', 'valMinor', roadParams.minorSep, `${roadParams.minorSep}m`);
      setS('rngNoise', 'valNoise', Math.round(field.noiseAmount * 100), `${Math.round(field.noiseAmount * 100)}%`);
      setS('rngHwPull', 'valHwPull', Math.round((field.highwayPull || 0) * 100), `${Math.round((field.highwayPull || 0) * 100)}%`);

      setS('rngMainRad', 'valMainRad', Math.round(mp.mainRadiusScale * 100), `${mp.mainRadiusScale.toFixed(2)}x`);
      setS('rngMainFall', 'valMainFall', Math.round(mp.mainFalloff * 100), `${mp.mainFalloff.toFixed(2)}`);
      setS('rngSatRad', 'valSatRad', Math.round(mp.satRadiusScale * 100), `${mp.satRadiusScale.toFixed(2)}x`);
      setS('rngSatFall', 'valSatFall', Math.round(mp.satFalloff * 100), `${mp.satFalloff.toFixed(2)}`);
      setS('rngResCount', 'valResCount', mp.resourceCountOverride, mp.resourceCountOverride >= 3 ? `${mp.resourceCountOverride}个` : '自动');
      setS('rngSubMax', 'valSubMax', mp.subcenterMax, `${mp.subcenterMax}个`);

      setS('rngFunnelStr', 'valFunnelStr', Math.round(mp.funnelStrength * 100), `${mp.funnelStrength.toFixed(2)}`);
      setS('rngFunnelNear', 'valFunnelNear', mp.funnelNearW, `${mp.funnelNearW}m`);
      setS('rngFunnelFar', 'valFunnelFar', mp.funnelFarW, `${mp.funnelFarW}m`);
      setS('rngFunnelBias', 'valFunnelBias', Math.round(mp.funnelDirBias * 100), `${mp.funnelDirBias.toFixed(2)}`);
      setS('rngBarrenPen', 'valBarrenPen', Math.round(mp.barrenPenalty * 100), `${mp.barrenPenalty.toFixed(2)}`);

      setS('rngMajMinD', 'valMajMinD', Math.round(mp.majorMinD * 100), `${mp.majorMinD.toFixed(2)}`);
      setS('rngArtMinD', 'valArtMinD', Math.round(mp.arterialMinD * 100), `${mp.arterialMinD.toFixed(2)}`);
      setS('rngMinMinD', 'valMinMinD', Math.round(mp.minorMinD * 100), `${mp.minorMinD.toFixed(2)}`);
      setS('rngSp3', 'valSp3', Math.round(mp.sparse3xScale * 10), `${mp.sparse3xScale.toFixed(1)}x`);
      setS('rngSp4', 'valSp4', Math.round(mp.sparse4xScale * 10), `${mp.sparse4xScale.toFixed(1)}x`);
      setS('rngLagArt', 'valLagArt', Math.round(mp.tierLagArt * 100), `${mp.tierLagArt.toFixed(2)}`);
      setS('rngLagMin', 'valLagMin', Math.round(mp.tierLagMinor * 100), `${mp.tierLagMinor.toFixed(2)}`);
    }

    function applyPreset(key) {
      currentPreset = key;
      const p = PRESETS[key];
      field.noiseAmount = p.noise;
      gen.bounds = p.bounds;
      roadParams = { ...p.roadParams };
      playerPlan.clear();
      planDirty = false;
      p.setup(field);
      sim.rebuildFromTensorField(roadParams);
      paused = true;
      btnPause.textContent = '▶ 开始生长';
      btnPause.classList.add('active');
      renderer.cam.x = 0;
      renderer.cam.y = 0;
      renderer.cam.zoom = window.innerWidth < 680 ? p.defaultZoom * 0.72 : p.defaultZoom;
      if (renderer.pathTest) { renderer.pathTest.start = null; renderer.pathTest.end = null; renderer.pathTest.result = null; }
      if (document.getElementById('pathHint')) { document.getElementById('pathHint').textContent = '1️⃣ 点击地图选择【起点】'; document.getElementById('btnPathConfirm').disabled = true; }
      syncSliders();
      updateHUD();
      renderer.render();
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      renderer.render();
    }
    window.addEventListener('resize', resize);
    resize();
    applyPreset('medieval');

    // 主动画循环
    let last = performance.now();
    function loop(now) {
      const dt = Math.min(0.08, (now - last) / 1000);
      last = now;
      if (!paused) {
        sim.stepDays(dt * speed * 18);
        updateHUD();
        renderer.render();
      }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);

    // 相机拖拽、缩放、场源拖拽与禁建区点绘
    let dragging = false, dragHandle = null, lastX = 0, lastY = 0;
    let pointers = new Map(), pinchDist = 0;

    function getCanvasPos(ev) {
      const rect = canvas.getBoundingClientRect();
      const dpr = canvas.width / rect.width;
      return { x: (ev.clientX - rect.left) * dpr, y: (ev.clientY - rect.top) * dpr };
    }

    canvas.addEventListener('pointerdown', (ev) => {
      canvas.setPointerCapture(ev.pointerId);
      const pos = getCanvasPos(ev);
      pointers.set(ev.pointerId, pos);
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        dragging = false; dragHandle = null;
        return;
      }

      if (renderer.pathTest.active) {
        const wpt = renderer.screenToWorld(pos.x, pos.y);
        if (!renderer.pathTest.start || (renderer.pathTest.start && renderer.pathTest.end && renderer.pathTest.result)) {
          renderer.pathTest.start = wpt;
          renderer.pathTest.end = null;
          renderer.pathTest.result = null;
          document.getElementById('pathHint').textContent = '2️⃣ 已选起点，请点击地图选择【终点】';
          document.getElementById('btnPathConfirm').disabled = true;
        } else {
          renderer.pathTest.end = wpt;
          renderer.pathTest.result = null;
          document.getElementById('pathHint').textContent = '✅ 起终点已选好，点击【确定寻路】开始连通测试';
          document.getElementById('btnPathConfirm').disabled = false;
        }
        renderer.render();
        return;
      }

      if (renderer.zoneEditMode) {
        const wpt = renderer.screenToWorld(pos.x, pos.y);
        playerPlan.addZoneVertex(wpt.x, wpt.y);
        planDirty = true;
        const c = sim.onPlayerPlanChanged();
        updateHUD(); renderer.render();
        if (c > 0) showToast(`禁建区已取消 ${c} 段重叠蓝图并实时绕开`);
        return;
      }

      if (renderer.showHandles) {
        const hit = renderer.hitTestHandle(pos.x, pos.y);
        if (hit) {
          dragHandle = hit;
          renderer.selectedFieldId = hit.id;
          renderer.render();
          return;
        }
      }
      dragging = true;
      lastX = pos.x; lastY = pos.y;
    });

    canvas.addEventListener('pointermove', (ev) => {
      const pos = getCanvasPos(ev);
      if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, pos);
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinchDist > 0) {
          renderer.cam.zoom = Math.max(0.05, Math.min(2.8, renderer.cam.zoom * (d / pinchDist)));
          renderer.render();
        }
        pinchDist = d;
        return;
      }
      if (dragHandle) {
        const wpt = renderer.screenToWorld(pos.x, pos.y);
        dragHandle.x = wpt.x;
        dragHandle.y = wpt.y;
        sim.rebuildFromTensorField(roadParams);
        updateHUD(); renderer.render();
        return;
      }
      if (dragging) {
        renderer.cam.x -= (pos.x - lastX) / renderer.cam.zoom;
        renderer.cam.y -= (pos.y - lastY) / renderer.cam.zoom;
        lastX = pos.x; lastY = pos.y;
        renderer.render();
      }
    });

    const endPtr = (ev) => {
      pointers.delete(ev.pointerId);
      if (pointers.size < 2) pinchDist = 0;
      dragging = false; dragHandle = null;
    };
    canvas.addEventListener('pointerup', endPtr);
    canvas.addEventListener('pointercancel', endPtr);

    canvas.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const f = ev.deltaY < 0 ? 1.12 : 0.89;
      renderer.cam.zoom = Math.max(0.05, Math.min(2.8, renderer.cam.zoom * f));
      renderer.render();
    }, { passive: false });

    // 时代切换
    document.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-preset]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        applyPreset(btn.dataset.preset);
      });
    });

    // 播放 / 重演 / 步进 / 变速
    btnPause.addEventListener('click', () => {
      if (paused && planDirty) {
        sim.onPlayerPlanChanged();
        planDirty = false;
      }
      paused = !paused;
      btnPause.textContent = paused ? '▶ 继续' : '⏸ 暂停';
      btnPause.classList.toggle('active', paused);
    });

    document.getElementById('btnReset').addEventListener('click', () => {
      sim.resetTime();
      paused = false;
      btnPause.textContent = '⏸ 暂停';
      btnPause.classList.remove('active');
      updateHUD(); renderer.render();
    });

    document.getElementById('btnStepMonth').addEventListener('click', () => {
      sim.stepMonth(); updateHUD(); renderer.render();
    });
    document.getElementById('btnStepYear').addEventListener('click', () => {
      sim.stepMonths(12); updateHUD(); renderer.render();
    });

    document.querySelectorAll('[data-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-speed]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        speed = Number(btn.dataset.speed);
      });
    });

    // 蓝图与禁建区
    const btnBlueprint = document.getElementById('btnBlueprint');
    btnBlueprint.addEventListener('click', () => {
      renderer.showBlueprint = !renderer.showBlueprint;
      btnBlueprint.classList.toggle('active', renderer.showBlueprint);
      renderer.render();
    });

    const btnZone = document.getElementById('btnZone');
    btnZone.addEventListener('click', () => {
      renderer.zoneEditMode = !renderer.zoneEditMode;
      btnZone.classList.toggle('active', renderer.zoneEditMode);
      if (renderer.zoneEditMode) {
        paused = true;
        btnPause.textContent = '▶ 继续';
        btnPause.classList.add('active');
        showToast('点绘禁建区顶点：重叠的蓝色规划蓝图将实时取消并绕开');
      }
    });

    document.getElementById('btnClearZone').addEventListener('click', () => {
      playerPlan.clear();
      renderer.zoneEditMode = false;
      btnZone.classList.remove('active');
      sim.onPlayerPlanChanged();
      updateHUD(); renderer.render();
      showToast('已清空禁建区');
    });

    // 测试寻路通路按钮（点击开启 -> 变为关闭，再次点击关闭）
    const btnPathTest = document.getElementById('btnPathTest');
    const pathBar = document.getElementById('pathBar');
    const pathHint = document.getElementById('pathHint');
    const btnPathConfirm = document.getElementById('btnPathConfirm');
    const btnPathReset = document.getElementById('btnPathReset');

    function resetPathSelection() {
      renderer.pathTest.start = null;
      renderer.pathTest.end = null;
      renderer.pathTest.result = null;
      pathHint.textContent = '1️⃣ 点击地图选择【起点】';
      btnPathConfirm.disabled = true;
    }

    btnPathTest.addEventListener('click', () => {
      const next = !renderer.pathTest.active;
      renderer.pathTest.active = next;
      btnPathTest.classList.toggle('active', next);
      btnPathTest.textContent = next ? '✖ 关闭寻路通路' : '🧭 测试寻路通路';
      pathBar.classList.toggle('open', next);
      if (next) {
        renderer.zoneEditMode = false;
        btnZone.classList.remove('active');
        paused = true;
        btnPause.textContent = '▶ 继续';
        btnPause.classList.add('active');
        resetPathSelection();
        showToast('寻路测试已开启：先点起点，再点终点，最后点【确定寻路】');
      } else {
        resetPathSelection();
      }
      renderer.render();
    });

    btnPathReset.addEventListener('click', () => {
      resetPathSelection();
      renderer.render();
    });

    btnPathConfirm.addEventListener('click', () => {
      if (!renderer.pathTest.start || !renderer.pathTest.end) return;
      const res = sim.findPath(renderer.pathTest.start, renderer.pathTest.end);
      renderer.pathTest.result = res;
      const tierNames = { highway: '高速', ramp: '匝道', trade: '商道', major: '主干', arterial: '次干', minor: '支路' };
      if (res.found) {
        const km = res.totalDist >= 1000 ? `${(res.totalDist / 1000).toFixed(2)}km` : `${Math.round(res.totalDist)}m`;
        const parts = Object.entries(res.tierDist)
          .filter(([, d]) => d > 1)
          .map(([k, d]) => `${tierNames[k] || k}${d >= 1000 ? (d / 1000).toFixed(1) + 'km' : Math.round(d) + 'm'}`);
        pathHint.textContent = `✅ 寻路连通！总长 ${km}（${parts.join(' + ')}）`;
        showToast(`通路验证成功：${km} · 跨 ${parts.length} 类道路`);
      } else {
        pathHint.textContent = `❌ 无法连通：${res.reason || '两点未接入同一路网'}`;
        showToast(res.reason || '未找到连通路径');
      }
      renderer.render();
    });

    // 道路层级过滤（高速+主干 / +次干 / 全三级路网）
    document.querySelectorAll('[data-stage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-stage]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderer.viewStage = Number(btn.dataset.stage);
        renderer.render();
      });
    });

    // 辅助视图开关
    const bindToggle = (id, prop) => {
      const el = document.getElementById(id);
      el.addEventListener('click', () => {
        renderer[prop] = !renderer[prop];
        el.classList.toggle('active', renderer[prop]);
        renderer.render();
      });
    };
    bindToggle('btnEnvelope', 'showEnvelope');
    bindToggle('btnCross', 'showCrossField');
    bindToggle('btnHandles', 'showHandles');

    // 参数面板展开/折叠 & 实时调参
    const btnPanel = document.getElementById('btnTogglePanel');
    const panel = document.getElementById('paramPanel');
    btnPanel.addEventListener('click', () => {
      const open = panel.classList.toggle('open');
      btnPanel.textContent = open ? '收起参数' : '展开参数';
    });

    let rebuildTimer = null;
    const scheduleRebuild = (reSetupPreset = false) => {
      clearTimeout(rebuildTimer);
      rebuildTimer = setTimeout(() => {
        if (reSetupPreset) {
          applyPreset(currentPreset);
        } else {
          sim.rebuildFromTensorField(roadParams);
          updateHUD(); renderer.render();
        }
      }, 90);
    };
    const bindSlider = (id, valId, fmt, onChange, reSetup = false) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const v = Number(el.value);
        document.getElementById(valId).textContent = fmt(v);
        onChange(v);
        scheduleRebuild(reSetup);
      });
    };
    bindSlider('rngMajor', 'valMajor', (v) => `${v}m`, (v) => { roadParams.majorSep = v; });
    bindSlider('rngArt', 'valArt', (v) => `${v}m`, (v) => { roadParams.arterialSep = v; });
    bindSlider('rngMinor', 'valMinor', (v) => `${v}m`, (v) => { roadParams.minorSep = v; });
    bindSlider('rngNoise', 'valNoise', (v) => `${v}%`, (v) => { field.noiseAmount = v / 100; });
    bindSlider('rngHwPull', 'valHwPull', (v) => `${v}%`, (v) => { field.highwayPull = v / 100; });

    bindSlider('rngMainRad', 'valMainRad', (v) => `${(v / 100).toFixed(2)}x`, (v) => { field.morphParams.mainRadiusScale = v / 100; });
    bindSlider('rngMainFall', 'valMainFall', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.mainFalloff = v / 100; });
    bindSlider('rngSatRad', 'valSatRad', (v) => `${(v / 100).toFixed(2)}x`, (v) => { field.morphParams.satRadiusScale = v / 100; });
    bindSlider('rngSatFall', 'valSatFall', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.satFalloff = v / 100; });
    bindSlider('rngResCount', 'valResCount', (v) => v >= 3 ? `${v}个` : '自动', (v) => { field.morphParams.resourceCountOverride = v >= 3 ? v : 0; }, true);
    bindSlider('rngSubMax', 'valSubMax', (v) => `${v}个`, (v) => { field.morphParams.subcenterMax = v; });

    bindSlider('rngFunnelStr', 'valFunnelStr', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.funnelStrength = v / 100; });
    bindSlider('rngFunnelNear', 'valFunnelNear', (v) => `${v}m`, (v) => { field.morphParams.funnelNearW = v; });
    bindSlider('rngFunnelFar', 'valFunnelFar', (v) => `${v}m`, (v) => { field.morphParams.funnelFarW = v; });
    bindSlider('rngFunnelBias', 'valFunnelBias', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.funnelDirBias = v / 100; });
    bindSlider('rngBarrenPen', 'valBarrenPen', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.barrenPenalty = v / 100; });

    bindSlider('rngMajMinD', 'valMajMinD', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.majorMinD = v / 100; });
    bindSlider('rngArtMinD', 'valArtMinD', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.arterialMinD = v / 100; });
    bindSlider('rngMinMinD', 'valMinMinD', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.minorMinD = v / 100; });
    bindSlider('rngSp3', 'valSp3', (v) => `${(v / 10).toFixed(1)}x`, (v) => { field.morphParams.sparse3xScale = v / 10; });
    bindSlider('rngSp4', 'valSp4', (v) => `${(v / 10).toFixed(1)}x`, (v) => { field.morphParams.sparse4xScale = v / 10; });
    bindSlider('rngLagArt', 'valLagArt', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.tierLagArt = v / 100; });
    bindSlider('rngLagMin', 'valLagMin', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.tierLagMinor = v / 100; });

    document.getElementById('btnResetParams').addEventListener('click', () => {
      Object.assign(field.morphParams, DEFAULT_MORPH);
      applyPreset(currentPreset);
      showToast('已恢复全部默认形态与稀疏参数');
    });

    document.getElementById('btnCopyParams').addEventListener('click', () => {
      const payload = JSON.stringify({ preset: currentPreset, seed: field.seed, roadParams, noiseAmount: field.noiseAmount, highwayPull: field.highwayPull, morphParams: field.morphParams }, null, 2);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(payload).then(() => showToast('已复制全部参数 JSON，可直接粘贴发给我')).catch(() => showToast('参数已输出到控制台'));
      } else {
        showToast('参数已准备，可点「导出 JSON」保存');
      }
    });

    document.getElementById('btnTheme').addEventListener('click', (ev) => {
      renderer.styleKey = renderer.styleKey === 'isometric' ? 'blueprint' : 'isometric';
      ev.target.textContent = renderer.styleKey === 'isometric' ? '🌙 深蓝工程风' : '🌿 草地俯视风';
      renderer.render();
    });

    document.getElementById('btnOneShot').addEventListener('click', () => {
      sim.runOneShotFullMap();
      paused = true;
      btnPause.textContent = '▶ 继续';
      btnPause.classList.add('active');
      updateHUD(); renderer.render();
      showToast('已快速推演完成完整路网骨架');
    });

    const doRandomize = () => {
      field.seed = Math.floor(Math.random() * 90000) + 1000;
      applyPreset(currentPreset);
      showToast(`已刷新随机城市 #${field.seed}（${field.resourceCount}个资源点 · ${field.archetypeName}）`);
    };
    document.getElementById('btnSeed').addEventListener('click', doRandomize);
    const btnRandDock = document.getElementById('btnRandomizeDock');
    if (btnRandDock) btnRandDock.addEventListener('click', doRandomize);

    document.getElementById('btnExport').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(sim.exportRoadJSON(), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `tensor_roads_${currentPreset}_v3.json`;
      a.click();
    });
  }

  window.addEventListener('DOMContentLoaded', initApp);
})();
