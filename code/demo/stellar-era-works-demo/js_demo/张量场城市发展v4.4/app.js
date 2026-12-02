// Controller v2.0: 9x Area Mega-City, Single-Crossroads Start, Spiral Interchanges, & 4th Preset "主城与多资源小镇"
(function () {
  const PRESETS = {
    multiResource: {
      name: '主城与多资源小镇（需求驱动高速 + 无冗余无滞空）',
      noise: 0.12,
      bounds: { halfW: 3600, halfH: 2700 },
      setup(field) {
        field.clear();
        // 1. 9x Main Metropolis + 3 Distant Resource Towns (>1 city diameter of countryside between them!)
        field.addHub(0, 0, 1140, 1.0, { role: 'main', label: '主城核心', startT: 0, accent: '#60a5fa' });
        field.addHub(-2480, -980, 560, 0.92, { role: 'mining', label: '⛏ 矿业小镇', startT: 0.36, color: '#7a6354', accent: '#d99b66' });
        field.addHub(2420, -1080, 560, 0.92, { role: 'forestry', label: '🌲 林业小镇', startT: 0.40, color: '#457536', accent: '#7bc45c' });
        field.addHub(420, 2120, 560, 0.92, { role: 'oil', label: '🛢 石油小镇', startT: 0.44, color: '#3b424d', accent: '#94a3b8' });

        // 2. Synthesize Cost-Optimal Regional MST Trunks + Inner Ring Bypass + Core Congestion-Relief Arterials!
        field.synthesizeHighways({ ringRatioX: 0.56, ringRatioY: 0.48, extraCoreChord: true });

        // 3. Local multi-angle tensor grids
        field.addGrid(-520, -240, 820, 1.7, 22);
        field.addGrid(620, -280, 780, 1.8, -16);
        field.addGrid(-480, 520, 760, 1.8, 34);
        field.addGrid(460, 480, 740, 1.7, -28);
        field.addGrid(-2480, -980, 580, 2.0, 24);
        field.addGrid(2420, -1080, 580, 2.0, -22);
        field.addGrid(420, 2120, 580, 2.0, 12);
      },
    },
    tf2: {
      name: '单城高密疏解风（特拉维夫/狂热运输2 核心快线网）',
      noise: 0.11,
      bounds: { halfW: 2200, halfH: 1700 },
      setup(field) {
        field.clear();
        field.addHub(0, 0, 1180, 1.0, { role: 'main', label: '主城核心', startT: 0, accent: '#60a5fa' });
        field.synthesizeHighways({ ringRatioX: 0.58, ringRatioY: 0.50, extraCoreChord: true });
        field.addGrid(-560, -260, 820, 1.7, 22);
        field.addGrid(680, -320, 780, 1.8, -16);
        field.addGrid(-520, 560, 780, 1.8, 34);
        field.addGrid(480, 520, 740, 1.7, -28);
      },
    },
    twinTowns: {
      name: '双城走廊（主城 + 东翼卫星城单干线直连）',
      noise: 0.14,
      bounds: { halfW: 2800, halfH: 2000 },
      setup(field) {
        field.clear();
        field.addHub(-420, 80, 1080, 1.0, { role: 'main', label: '主城中心', startT: 0, accent: '#60a5fa' });
        field.addHub(1580, -280, 620, 0.92, { role: 'satellite', label: '东翼卫星城', startT: 0.34, accent: '#f59e0b' });
        field.synthesizeHighways({ ringRatioX: 0.54, ringRatioY: 0.48, extraCoreChord: false });
        field.addGrid(-420, 80, 920, 1.6, 10);
        field.addGrid(1580, -280, 680, 2.0, -30);
      },
    },
  };

  function initApp() {
    const canvas = document.getElementById('roadCanvas');
    const field = new window.TensorField(2026);
    const gen = new window.StreamlineRoadGenerator(field, { halfW: 3600, halfH: 2700 });
    const sim = new window.TensorCityGrowthSim(field, gen);
    const renderer = new window.TensorCityRenderer(canvas, field, sim);

    const roadParams = { majorSep: 160, arterialSep: 82, minorSep: 42 };
    let currentPreset = 'multiResource';
    let paused = false;
    let speed = 10;

    function showToast(msg) {
      const el = document.getElementById('toast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(el._timer);
      el._timer = setTimeout(() => el.classList.remove('show'), 2400);
    }

    function updateHUD() {
      const s = sim.stats;
      document.getElementById('hudStage').textContent = s.stageLabel;
      document.getElementById('hudDate').textContent = `第 ${sim.year} 年 · ${sim.day} 天 (+25%/年)`;
      document.getElementById('hudPop').textContent = s.population.toLocaleString();
      const ds = field.highwayNet.demandStats;
      document.getElementById('hudStats').textContent =
        `高速 ${ds.totalKm}km · 立交 ${s.activeInterchanges} · 道路 ${s.activeRoads} · 建筑 ${s.activeBuildings} · 农田 ${s.activeFarms || 0} · 城心VCR ${ds.coreVcrBefore}→${ds.coreVcrAfter}`;
      const rngTime = document.getElementById('rngTimeline');
      if (rngTime && !rngTime._dragging) rngTime.value = String(Math.round(sim.progress * 100));
      document.getElementById('valTimeline').textContent = `${Math.round(sim.progress * 100)}%`;
    }

    function applyPreset(key) {
      currentPreset = key;
      const p = PRESETS[key];
      field.noiseAmount = p.noise;
      gen.bounds = p.bounds;
      document.getElementById('hudPreset').textContent = p.name;
      p.setup(field);
      sim.rebuildFromTensorField(roadParams);
      sim.resetTime(); // Start strictly at the SINGLE CROSSROADS (4%)!
      renderer.cam.x = 0; renderer.cam.y = 0;
      renderer.cam.zoom = window.innerWidth < 680 ? 0.58 : 0.82;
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
    applyPreset('multiResource');

    let last = performance.now();
    function loop(now) {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!paused && sim.progress < 1.0) {
        sim.stepDays(dt * speed * 22);
        updateHUD();
      }
      renderer.render();
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);

    // Camera controls: Pan, Middle-Rotate, Scroll-Zoom (extended to 0.08x for 7km regional overview!)
    let dragMode = null, lastX = 0, lastY = 0;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      dragMode = e.button === 1 ? 'rotate' : 'pan';
      if (e.button === 1) e.preventDefault();
      lastX = e.clientX; lastY = e.clientY;
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragMode) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const dx = (e.clientX - lastX) * dpr, dy = (e.clientY - lastY) * dpr;
      lastX = e.clientX; lastY = e.clientY;
      if (dragMode === 'pan') renderer.panByScreen(dx, dy);
      else renderer.cam.yaw += dx * 0.005;
    });
    window.addEventListener('mouseup', () => { dragMode = null; });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      renderer.cam.zoom = Math.max(0.08, Math.min(2.6, renderer.cam.zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
    }, { passive: false });

    let tDist = 0;
    canvas.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) { dragMode = 'pan'; lastX = e.touches[0].clientX; lastY = e.touches[0].clientY; }
      else if (e.touches.length === 2) {
        dragMode = 'pinch';
        tDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      }
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (e.touches.length === 1 && dragMode === 'pan') {
        const dx = (e.touches[0].clientX - lastX) * dpr, dy = (e.touches[0].clientY - lastY) * dpr;
        lastX = e.touches[0].clientX; lastY = e.touches[0].clientY;
        renderer.panByScreen(dx, dy);
      } else if (e.touches.length === 2 && dragMode === 'pinch') {
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        if (tDist > 0) renderer.cam.zoom = Math.max(0.08, Math.min(2.6, renderer.cam.zoom * (d / tDist)));
        tDist = d;
      }
    }, { passive: true });
    canvas.addEventListener('touchend', () => { dragMode = null; });

    const btnPause = document.getElementById('btnPause');
    btnPause.addEventListener('click', () => {
      paused = !paused;
      btnPause.textContent = paused ? '▶ 继续' : '⏸ 暂停';
      btnPause.classList.toggle('active', paused);
    });
    document.getElementById('btnRestart').addEventListener('click', () => {
      sim.resetTime();
      paused = false;
      btnPause.textContent = '⏸ 暂停';
      btnPause.classList.remove('active');
      renderer.cam.x = 0; renderer.cam.y = 0; renderer.cam.zoom = 0.82;
      updateHUD();
      showToast('已重置为单一十字路口重新生长');
    });
    document.getElementById('btnSeed').addEventListener('click', () => {
      field.seed = Math.floor(1000 + Math.random() * 9000);
      sim.rebuildFromTensorField(roadParams);
      sim.resetTime();
      updateHUD();
      showToast(`已切换张量场种子 #${field.seed}`);
    });

    document.querySelectorAll('[data-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        speed = Number(btn.dataset.speed);
        document.querySelectorAll('[data-speed]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    document.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-preset]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        applyPreset(btn.dataset.preset);
      });
    });

    // Quick view buttons: Main City vs Full Region (to see all 3 distant Resource Towns!)
    document.getElementById('btnViewMain').addEventListener('click', () => {
      renderer.cam.x = 0; renderer.cam.y = 0; renderer.cam.zoom = 0.42;
    });
    document.getElementById('btnViewRegion').addEventListener('click', () => {
      renderer.cam.x = 0; renderer.cam.y = 0; renderer.cam.zoom = 0.16;
    });

    const rngTime = document.getElementById('rngTimeline');
    rngTime.addEventListener('mousedown', () => { rngTime._dragging = true; });
    rngTime.addEventListener('touchstart', () => { rngTime._dragging = true; }, { passive: true });
    rngTime.addEventListener('input', () => { sim.setProgress(Number(rngTime.value) / 100); updateHUD(); });
    window.addEventListener('mouseup', () => { rngTime._dragging = false; });
    window.addEventListener('touchend', () => { rngTime._dragging = false; });

    const rngHw = document.getElementById('rngHwPull');
    rngHw.addEventListener('input', () => {
      field.highwayPull = Number(rngHw.value);
      document.getElementById('valHwPull').textContent = `${field.highwayPull.toFixed(1)}×`;
      const curP = sim.progress;
      sim.rebuildFromTensorField(roadParams);
      sim.setProgress(curP);
      updateHUD();
    });

    const bindTog = (id, prop) => {
      const el = document.getElementById(id);
      el.classList.toggle('active', Boolean(renderer[prop]));
      el.addEventListener('click', () => {
        renderer[prop] = !renderer[prop];
        el.classList.toggle('active', Boolean(renderer[prop]));
      });
    };
    bindTog('togHwFocus', 'highwayFocus');
    bindTog('togPopMap', 'showPopHeatmap');
    bindTog('togJobMap', 'showJobHeatmap');
    bindTog('togFlowMap', 'showFlowTendency');
    bindTog('togAttractMap', 'showAttractMap');
    bindTog('togFarmland', 'showFarmland');
    bindTog('togFarmTensor', 'showFarmTensor');
    bindTog('togBuildings', 'showBuildings');
    bindTog('togIso', 'isometric');
    bindTog('togCross', 'showCrossField');
    bindTog('togHandles', 'showHandles');

    document.getElementById('btnRotL').addEventListener('click', () => { renderer.cam.yaw -= Math.PI * 0.2; });
    document.getElementById('btnRotR').addEventListener('click', () => { renderer.cam.yaw += Math.PI * 0.2; });
    document.getElementById('selTheme').addEventListener('change', (e) => { renderer.themeKey = e.target.value; });

    document.getElementById('btnExport').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(sim.exportUnityJSON(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `tensor_city_v2_${currentPreset}_y${sim.year}.json`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('已导出 9倍大城 + 盘旋立交 + 资源小镇 JSON');
    });

    const panel = document.getElementById('infoPanel');
    const btnCol = document.getElementById('btnCollapse');
    if (window.innerWidth < 680) { panel.classList.add('collapsed'); btnCol.textContent = '展开'; }
    btnCol.addEventListener('click', () => {
      panel.classList.toggle('collapsed');
      btnCol.textContent = panel.classList.contains('collapsed') ? '展开' : '收起';
    });
  }

  window.addEventListener('load', initApp);
})();
