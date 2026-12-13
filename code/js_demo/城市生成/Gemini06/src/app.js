// ============================================================================
// Gemini06 Medieval Town Web — Interactive Controller & Camera/Touch Bindings
// ============================================================================
(function (global) {
  'use strict';

  const canvas = document.getElementById('town-canvas');
  const renderer = new global.TownRenderer(canvas);

  const state = {
    seed: '2026',
    sizePreset: 'compact',
    enableMinorRoads: true,
    minorDensity: 'normal',
    skin: 'parchment',
    showRoadOverlay: false,
    history: ['2026', 'Candlebark', '5120', '7318'],
    animating: false,
    animRaf: null,
  };

  // DOM refs
  const inputSeed = document.getElementById('input-seed');
  const btnApplySeed = document.getElementById('btn-apply-seed');
  const btnRandomSeed = document.getElementById('btn-random-seed');
  const seedHistoryEl = document.getElementById('seed-history');
  const chkMinor = document.getElementById('chk-minor-roads');
  const chkOverlay = document.getElementById('chk-road-overlay');
  const btnInstant = document.getElementById('btn-instant');
  const btnGrow = document.getElementById('btn-grow');
  const sliderProgress = document.getElementById('slider-progress');
  const lblProgress = document.getElementById('lbl-progress');
  const btnResetCam = document.getElementById('btn-reset-cam');
  const btnExportPng = document.getElementById('btn-export-png');
  const panel = document.getElementById('control-panel');
  const btnClosePanel = document.getElementById('btn-close-panel');
  const btnOpenPanel = document.getElementById('btn-open-panel');

  const lblGenMs = document.getElementById('lbl-gen-ms');
  const lblBldgTotal = document.getElementById('lbl-bldg-total');
  const statMajor = document.getElementById('stat-major');
  const statArterial = document.getElementById('stat-arterial');
  const statMinor = document.getElementById('stat-minor');
  const gateBadge = document.getElementById('gate-badge');

  function pushHistory(seedStr) {
    const s = String(seedStr).trim();
    if (!s) return;
    state.history = [s, ...state.history.filter(x => x !== s)].slice(0, 6);
    renderHistory();
  }

  function renderHistory() {
    seedHistoryEl.innerHTML = '';
    for (const s of state.history) {
      const btn = document.createElement('button');
      btn.className = 'chip' + (s === String(state.seed) ? ' active' : '');
      btn.textContent = s;
      btn.addEventListener('click', () => {
        state.seed = s;
        inputSeed.value = s;
        rebuildTown(true);
      });
      seedHistoryEl.appendChild(btn);
    }
  }

  function updateTelemetry(town) {
    const m = town.metrics;
    lblGenMs.textContent = `${m.genMs} ms`;
    lblBldgTotal.textContent = `${m.buildingCount} 栋 · ${m.blockCount} 街区`;
    statMajor.textContent = m.majorRoadCount;
    statArterial.textContent = m.arterialRoadCount;
    statMinor.textContent = m.minorRoadCount;

    const ok = m.roadOverlapCount === 0 && m.bldgOverlapCount === 0 && m.sliverCount === 0;
    gateBadge.className = 'gate-pill' + (ok ? '' : ' warn');
    gateBadge.textContent = `硬门禁：压路 ${m.roadOverlapCount} · 重叠 ${m.bldgOverlapCount} · 畸形片 ${m.sliverCount}`;
  }

  function stopAnim() {
    state.animating = false;
    if (state.animRaf) cancelAnimationFrame(state.animRaf);
    state.animRaf = null;
    btnGrow.textContent = '▶ 渐进生长';
  }

  function setProgress(p) {
    renderer.progress = Math.max(0, Math.min(1, p));
    const pct = Math.round(renderer.progress * 100);
    sliderProgress.value = String(pct);
    lblProgress.textContent = `${pct}%`;
    renderer.render();
  }

  function startGrowthAnim() {
    stopAnim();
    state.animating = true;
    btnGrow.textContent = '⏸ 暂停生长';
    if (renderer.progress >= 0.99) renderer.progress = 0.02;
    let lastTs = performance.now();
    const tick = (ts) => {
      if (!state.animating) return;
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      const next = renderer.progress + dt * 0.28;
      if (next >= 1.0) {
        setProgress(1.0);
        stopAnim();
        return;
      }
      setProgress(next);
      state.animRaf = requestAnimationFrame(tick);
    };
    state.animRaf = requestAnimationFrame(tick);
  }

  function rebuildTown(resetCam = false) {
    stopAnim();
    const town = global.TownGenerator.generateTown({
      seed: state.seed,
      sizePreset: state.sizePreset,
      enableMinorRoads: state.enableMinorRoads,
      minorDensity: state.minorDensity,
    });
    renderer.skin = state.skin;
    renderer.showRoadOverlay = state.showRoadOverlay;
    renderer.progress = 1.0;
    sliderProgress.value = '100';
    lblProgress.textContent = '100%';
    renderer.setTown(town, resetCam);
    updateTelemetry(town);
    pushHistory(state.seed);
    global.__TOWN_APP__ = { state, renderer, town, rebuildTown, setProgress };
  }

  function randomRefresh() {
    const newSeed = String(Math.floor(1000 + Math.random() * 89999));
    state.seed = newSeed;
    inputSeed.value = newSeed;
    rebuildTown(true);
  }

  // Event bindings
  btnApplySeed.addEventListener('click', () => {
    const val = inputSeed.value.trim();
    if (!val) return;
    state.seed = val;
    rebuildTown(true);
  });

  inputSeed.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const val = inputSeed.value.trim();
      if (val) { state.seed = val; rebuildTown(true); }
    }
  });

  btnRandomSeed.addEventListener('click', randomRefresh);

  document.querySelectorAll('#skin-group .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#skin-group .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.skin = btn.dataset.skin;
      renderer.skin = state.skin;
      renderer.render();
    });
  });

  document.querySelectorAll('#minor-density-group .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#minor-density-group .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.minorDensity = btn.dataset.density;
      if (!state.enableMinorRoads) {
        state.enableMinorRoads = true;
        chkMinor.checked = true;
      }
      rebuildTown(false);
    });
  });

  document.querySelectorAll('#size-group .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#size-group .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.sizePreset = btn.dataset.size;
      rebuildTown(true);
    });
  });

  chkMinor.addEventListener('change', () => {
    state.enableMinorRoads = chkMinor.checked;
    rebuildTown(false);
  });

  chkOverlay.addEventListener('change', () => {
    state.showRoadOverlay = chkOverlay.checked;
    renderer.showRoadOverlay = state.showRoadOverlay;
    renderer.render();
  });

  btnInstant.addEventListener('click', () => {
    stopAnim();
    setProgress(1.0);
  });

  btnGrow.addEventListener('click', () => {
    if (state.animating) stopAnim();
    else startGrowthAnim();
  });

  sliderProgress.addEventListener('input', () => {
    stopAnim();
    setProgress(Number(sliderProgress.value) / 100);
  });

  btnResetCam.addEventListener('click', () => {
    renderer.fitToTown(renderer.town);
    renderer.render();
  });

  btnExportPng.addEventListener('click', () => {
    const link = document.createElement('a');
    const name = renderer.town ? renderer.town.townName : 'town';
    link.download = `${name}_seed_${state.seed}_${state.skin}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  });

  btnClosePanel.addEventListener('click', () => {
    panel.classList.add('collapsed');
    btnOpenPanel.classList.add('visible');
  });

  btnOpenPanel.addEventListener('click', () => {
    panel.classList.remove('collapsed');
    btnOpenPanel.classList.remove('visible');
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (document.activeElement === inputSeed) return;
    if (e.key === 'r' || e.key === 'R') {
      randomRefresh();
    } else if (e.key === ' ') {
      e.preventDefault();
      if (state.animating) stopAnim();
      else startGrowthAnim();
    }
  });

  // Mouse & Touch Pan / Zoom
  let dragging = false;
  let lastX = 0, lastY = 0;
  let lastPinchDist = 0;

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
    renderer.camera.x -= dx / renderer.camera.zoom;
    renderer.camera.y -= dy / renderer.camera.zoom;
    renderer.render();
  });
  window.addEventListener('mouseup', () => { dragging = false; });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const oldZ = renderer.camera.zoom;
    const newZ = Math.max(0.25, Math.min(5.0, oldZ * factor));
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left - renderer.width * 0.5;
    const my = e.clientY - rect.top - renderer.height * 0.5;
    renderer.camera.x += mx * (1 / oldZ - 1 / newZ);
    renderer.camera.y += my * (1 / oldZ - 1 / newZ);
    renderer.camera.zoom = newZ;
    renderer.render();
  }, { passive: false });

  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      dragging = true;
      lastX = e.touches[0].clientX;
      lastY = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      dragging = false;
      lastPinchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
    }
  }, { passive: false });

  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    if (e.touches.length === 1 && dragging) {
      const dx = e.touches[0].clientX - lastX;
      const dy = e.touches[0].clientY - lastY;
      lastX = e.touches[0].clientX;
      lastY = e.touches[0].clientY;
      renderer.camera.x -= dx / renderer.camera.zoom;
      renderer.camera.y -= dy / renderer.camera.zoom;
      renderer.render();
    } else if (e.touches.length === 2 && lastPinchDist > 0) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const factor = d / lastPinchDist;
      lastPinchDist = d;
      renderer.camera.zoom = Math.max(0.25, Math.min(5.0, renderer.camera.zoom * factor));
      renderer.render();
    }
  }, { passive: false });

  canvas.addEventListener('touchend', () => {
    dragging = false;
    lastPinchDist = 0;
  });

  window.addEventListener('resize', () => renderer.resize());

  // Initial boot
  renderer.resize();
  rebuildTown(true);
})(window);
