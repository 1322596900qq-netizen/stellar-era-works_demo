(function () {
  const canvas = document.getElementById('farmCanvas');
  const sim = new window.FarmlandLabSim(2026);
  const renderer = new window.FarmlandPolygonRenderer(canvas, sim);

  let paused = false;
  let speed = 5;
  let lastTs = performance.now();

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    renderer.ctx.setTransform(1, 0, 0, 1, 0, 0);
    const minDim = Math.min(canvas.width, canvas.height);
    if (!resize._init) {
      renderer.cam.zoom = Math.max(0.22, Math.min(0.54, minDim / 3550));
      resize._init = true;
    }
    renderer.render();
  }
  window.addEventListener('resize', resize);

  const hudStage = document.getElementById('hudStage');
  const hudStats = document.getElementById('hudStats');
  const rngTimeline = document.getElementById('rngTimeline');
  const valTimeline = document.getElementById('valTimeline');

  function updateHUD() {
    const st = sim.stats;
    hudStage.textContent = st.stageLabel;
    const retTxt = sim.city ? ` · 退耕 ${st.retiredCount}` : '';
    hudStats.textContent = `#${sim.seed} · R=${st.serviceRadiusM}m · 三级路 ${st.collectorCount}条 · 满铺 ${st.coveragePct}% · 充实度 ${st.solidityPct}% · 建成 ${st.builtCount}${retTxt}`;
    const pct = Math.round(sim.progress * 100);
    rngTimeline.value = String(pct);
    valTimeline.textContent = pct + '%';
  }

  document.getElementById('btnCollapse').addEventListener('click', (e) => {
    const p = document.getElementById('infoPanel');
    p.classList.toggle('collapsed');
    e.target.textContent = p.classList.contains('collapsed') ? '展开' : '收起';
  });

  document.getElementById('btnPause').addEventListener('click', (e) => {
    paused = !paused;
    e.target.textContent = paused ? '▶ 继续' : '⏸ 暂停';
  });

  document.getElementById('btnRestart').addEventListener('click', () => {
    sim.resetTime();
    paused = false;
    document.getElementById('btnPause').textContent = '⏸ 暂停';
    updateHUD();
  });

  document.getElementById('btnSeed').addEventListener('click', () => {
    sim.seed = Math.floor(1000 + Math.random() * 8999);
    sim.buildPreset(sim.preset);
    paused = false;
    document.getElementById('btnPause').textContent = '⏸ 暂停';
    updateHUD();
  });

  document.getElementById('btnExport').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(sim.exportUnityJSON(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `farmland_convex_fill_v4_${sim.preset}_${sim.seed}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  rngTimeline.addEventListener('input', (e) => {
    paused = true;
    document.getElementById('btnPause').textContent = '▶ 继续';
    sim.setProgress(Number(e.target.value) / 100);
    updateHUD();
  });

  document.querySelectorAll('[data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      speed = Number(btn.dataset.speed);
      document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sim.buildPreset(btn.dataset.preset);
      paused = false;
      document.getElementById('btnPause').textContent = '⏸ 暂停';
      document.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('active', b === btn));
      renderer.cam.x = 0;
      renderer.cam.y = 0;
      updateHUD();
    });
  });

  document.getElementById('togCatchment').addEventListener('click', (e) => {
    renderer.showCatchment = !renderer.showCatchment;
    e.target.classList.toggle('active', renderer.showCatchment);
  });
  document.getElementById('togBlueprint').addEventListener('click', (e) => {
    renderer.showBlueprints = !renderer.showBlueprints;
    e.target.classList.toggle('active', renderer.showBlueprints);
  });
  document.getElementById('togHedge').addEventListener('click', (e) => {
    renderer.showHedgerows = !renderer.showHedgerows;
    e.target.classList.toggle('active', renderer.showHedgerows);
  });
  document.getElementById('togTensor').addEventListener('click', (e) => {
    renderer.showTensor = !renderer.showTensor;
    e.target.classList.toggle('active', renderer.showTensor);
  });
  document.getElementById('togLabels').addEventListener('click', (e) => {
    renderer.showLabels = !renderer.showLabels;
    e.target.classList.toggle('active', renderer.showLabels);
  });

  let dragging = false, lastX = 0, lastY = 0, pinchDist = 0;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dpr = canvas.width / Math.max(1, window.innerWidth);
    renderer.panByScreen((e.clientX - lastX) * dpr, (e.clientY - lastY) * dpr);
    lastX = e.clientX; lastY = e.clientY;
  });
  canvas.addEventListener('pointerup', () => { dragging = false; });
  canvas.addEventListener('pointercancel', () => { dragging = false; });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.88 : 1.14;
    renderer.cam.zoom = Math.max(0.14, Math.min(2.2, renderer.cam.zoom * factor));
  }, { passive: false });

  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      dragging = false;
      pinchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
    }
  }, { passive: true });
  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (pinchDist > 10) {
        renderer.cam.zoom = Math.max(0.14, Math.min(2.2, renderer.cam.zoom * (d / pinchDist)));
      }
      pinchDist = d;
    }
  }, { passive: true });

  function loop(ts) {
    const dt = Math.min(0.08, (ts - lastTs) / 1000);
    lastTs = ts;
    if (!paused) {
      sim.step(dt, speed);
      updateHUD();
    }
    renderer.render();
    requestAnimationFrame(loop);
  }

  resize();
  updateHUD();
  requestAnimationFrame(loop);
})();
