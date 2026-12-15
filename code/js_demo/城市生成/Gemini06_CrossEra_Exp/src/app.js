/**
 * @file src/app.js
 * @description 双时代城市演进实验主交互控制器（支持 30%~100% 任意时刻触发工业化、实时播放/倍速、单侧接管观测与相机操控）。
 */
(function (global) {
  'use strict';

  const canvas = document.getElementById('mapCanvas');
  const renderer = new global.CrossEraRenderer(canvas);
  const sim = new global.CrossEraSimulation({
    seed: 2026,
    terrainArchetype: 'csl_peninsula',
    industrialTriggerPct: 55,
    medievalSlowFactor: 0.22,
  });

  // UI refs
  const elTerrain = document.getElementById('selTerrain');
  const elSeed = document.getElementById('inpSeed');
  const btnRandSeed = document.getElementById('btnRandSeed');
  const btnRebuild = document.getElementById('btnRebuild');
  const rngTrigger = document.getElementById('rngTrigger');
  const lblTrigger = document.getElementById('lblTrigger');
  const btnTriggerNow = document.getElementById('btnTriggerNow');
  const rngSlow = document.getElementById('rngSlow');
  const lblSlow = document.getElementById('lblSlow');
  const btnPlay = document.getElementById('btnPlay');
  const btnSpeed = document.getElementById('btnSpeed');
  const btnFastInd = document.getElementById('btnFastInd');
  const btnFocusTown = document.getElementById('btnFocusTown');
  const btnFocusRegion = document.getElementById('btnFocusRegion');
  const chkTensor = document.getElementById('chkTensor');
  const chkFrontier = document.getElementById('chkFrontier');
  const chkTierDebug = document.getElementById('chkTierDebug');
  const chkRoadsOnly = document.getElementById('chkRoadsOnly');

  // KPI refs
  const badgeEra = document.getElementById('badgeEra');
  const kpiMedPct = document.getElementById('kpiMedPct');
  const kpiMedBldg = document.getElementById('kpiMedBldg');
  const kpiCaptured = document.getElementById('kpiCaptured');
  const kpiModernSegs = document.getElementById('kpiModernSegs');
  const kpiPostMed = document.getElementById('kpiPostMed');
  const logBox = document.getElementById('eventLog');

  let playing = true;
  let speedIdx = 0;
  const SPEEDS = [1, 2, 4];
  let lastFrameTs = 0;
  let stepAcc = 0;
  let lastLoggedEvents = 0;

  function appendLog(msg, tone = 'info') {
    if (!logBox) return;
    const div = document.createElement('div');
    div.className = `log-item log-${tone}`;
    div.textContent = msg;
    logBox.prepend(div);
    while (logBox.children.length > 18) logBox.removeChild(logBox.lastChild);
  }

  function syncUI() {
    const st = sim.stats;
    kpiMedPct.textContent = `${sim.medievalProgressPct}%`;
    kpiMedBldg.textContent = `${st.medBuiltBuildings} / ${st.medTotalBuildings}`;
    kpiCaptured.textContent = `${st.capturedSectors} / ${sim.frontier.sectorCount}`;
    kpiModernSegs.textContent = `${st.modernTotalSegments}`;
    kpiPostMed.textContent = `+${st.medPostIndBuildings} (冻结 ${st.medFrozenBuildings})`;

    if (sim.industrialized) {
      badgeEra.textContent = `工业化双轨并行（触发于 ${sim.industrializedAtPct}%）`;
      badgeEra.className = 'era-badge era-modern';
      btnTriggerNow.disabled = true;
      btnTriggerNow.textContent = `已触发工业化 (${sim.industrializedAtPct}%)`;
    } else {
      badgeEra.textContent = `中世纪大都会生长中 · ${sim.townName}`;
      badgeEra.className = 'era-badge era-medieval';
      const canTrigger = sim.medievalProgressPct >= 30;
      btnTriggerNow.disabled = !canTrigger;
      btnTriggerNow.textContent = canTrigger
        ? `⚡ 立即在 ${sim.medievalProgressPct}% 触发工业化`
        : `⚡ 达到 30% 后可随时手动触发`;
    }

    // 记录新接管事件
    const evs = sim.frontier.captureEvents;
    while (lastLoggedEvents < evs.length) {
      const ev = evs[lastLoggedEvents++];
      const deg = Math.round((ev.sectorId / sim.frontier.sectorCount) * 360);
      appendLog(
        `扇区 #${ev.sectorId} (${deg}°) 接入现代张量场 → 冻结中世纪扩张，切换现代道路外扩`,
        'capture'
      );
    }
  }

  function rebuildWorld() {
    lastLoggedEvents = 0;
    if (logBox) logBox.innerHTML = '';
    sim.init({
      seed: Number(elSeed.value) || 2026,
      terrainArchetype: elTerrain.value,
      industrialTriggerPct: Number(rngTrigger.value),
      medievalSlowFactor: Number(rngSlow.value),
    });
    renderer.focusTown();
    appendLog(
      `初始化完成 (${sim.stats.genMs}ms)：${sim.townName} · 大都会地形适配 ${sim.stats.medTotalBuildings} 栋 · 工业化预设 ${sim.industrialTriggerPct}%`,
      'info'
    );
    playing = true;
    btnPlay.textContent = '⏸ 暂停';
    syncUI();
    renderer.render(sim);
  }

  // Controls binding
  elTerrain.addEventListener('change', rebuildWorld);
  btnRebuild.addEventListener('click', rebuildWorld);
  btnRandSeed.addEventListener('click', () => {
    elSeed.value = String(Math.floor(1000 + Math.random() * 8999));
    rebuildWorld();
  });

  rngTrigger.addEventListener('input', () => {
    const v = Number(rngTrigger.value);
    lblTrigger.textContent = `${v}%`;
    sim.industrialTriggerPct = v;
    if (!sim.industrialized && sim.medievalProgressPct >= v) {
      sim.triggerIndustrialization();
      appendLog(`中世纪进度已达 ${sim.medievalProgressPct}%，触发工业化！`, 'ind');
      syncUI();
    }
  });

  btnTriggerNow.addEventListener('click', () => {
    if (!sim.industrialized && sim.medievalProgressPct >= 30) {
      sim.triggerIndustrialization();
      appendLog(`手动在 ${sim.industrializedAtPct}% 触发工业化！中世纪降速至 ${Math.round(sim.medievalSlowFactor * 100)}%，现代张量场启动`, 'ind');
      renderer.focusRegion();
      syncUI();
      renderer.render(sim);
    }
  });

  rngSlow.addEventListener('input', () => {
    const v = Number(rngSlow.value);
    lblSlow.textContent = `${v.toFixed(2)}x`;
    sim.medievalSlowFactor = v;
  });

  btnPlay.addEventListener('click', () => {
    playing = !playing;
    btnPlay.textContent = playing ? '⏸ 暂停' : '▶ 继续';
  });

  btnSpeed.addEventListener('click', () => {
    speedIdx = (speedIdx + 1) % SPEEDS.length;
    btnSpeed.textContent = `⏩ ${SPEEDS[speedIdx]}x`;
  });

  btnFastInd.addEventListener('click', () => {
    // 快进至工业化后推进 55 步，一眼看清双轨演进与单侧接管
    let guard = 0;
    while (!sim.industrialized && guard++ < 200) {
      sim.step(2);
    }
    for (let i = 0; i < 95; i++) {
      sim.step(1.5);
    }
    renderer.focusRegion();
    appendLog(`已快进至工业化演进态（现代路段 ${sim.stats.modernTotalSegments}，已接管 ${sim.stats.capturedSectors}/16 扇区）`, 'ind');
    syncUI();
    renderer.render(sim);
  });

  btnFocusTown.addEventListener('click', () => {
    renderer.focusTown();
    renderer.render(sim);
  });

  btnFocusRegion.addEventListener('click', () => {
    renderer.focusRegion();
    renderer.render(sim);
  });

  chkTensor.addEventListener('change', () => {
    renderer.opts.showTensorField = chkTensor.checked;
    renderer.render(sim);
  });
  chkFrontier.addEventListener('change', () => {
    renderer.opts.showFrontierSectors = chkFrontier.checked;
    renderer.render(sim);
  });
  chkTierDebug.addEventListener('change', () => {
    renderer.opts.showTierDebug = chkTierDebug.checked;
    renderer.render(sim);
  });
  if (chkRoadsOnly) {
    chkRoadsOnly.addEventListener('change', () => {
      renderer.opts.roadsOnly = chkRoadsOnly.checked;
      renderer.render(sim);
    });
  }

  // Pan & Zoom camera controls
  let dragging = false;
  let lastX = 0, lastY = 0;
  canvas.addEventListener('mousedown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    renderer.camX -= dx / renderer.zoom;
    renderer.camY -= dy / renderer.zoom;
    renderer.render(sim);
  });
  window.addEventListener('mouseup', () => { dragging = false; });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const before = renderer.screenToWorld(mx, my);
    renderer.zoom = Math.max(0.055, Math.min(2.4, renderer.zoom * factor));
    const after = renderer.screenToWorld(mx, my);
    renderer.camX += before.x - after.x;
    renderer.camY += before.y - after.y;
    renderer.render(sim);
  }, { passive: false });

  window.addEventListener('resize', () => {
    renderer._resize();
    renderer.render(sim);
  });

  // Main animation loop
  function tick(ts) {
    if (!lastFrameTs) lastFrameTs = ts;
    const dt = Math.min(0.1, (ts - lastFrameTs) / 1000);
    lastFrameTs = ts;

    if (playing && !sim.isComplete()) {
      stepAcc += dt * 10 * SPEEDS[speedIdx];
      let stepped = false;
      while (stepAcc >= 1) {
        const wasInd = sim.industrialized;
        sim.step(1);
        if (!wasInd && sim.industrialized) {
          appendLog(
            `中世纪达到 ${sim.industrializedAtPct}% → 自动触发工业化！现代张量场路网启动，中世纪降速至 ${Math.round(sim.medievalSlowFactor * 100)}%`,
            'ind'
          );
          renderer.focusRegion();
        }
        stepAcc -= 1;
        stepped = true;
        if (sim.isComplete()) break;
      }
      if (stepped) {
        syncUI();
        renderer.render(sim);
      }
    }

    requestAnimationFrame(tick);
  }

  // Expose debug handles for headless verification
  global.__CROSS_ERA_EXP__ = { sim, renderer, rebuildWorld };

  rebuildWorld();
  requestAnimationFrame(tick);
})(window);
