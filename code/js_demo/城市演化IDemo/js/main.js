'use strict';
// ==================== 10. HUD SYNC ====================
    function updateHud() {
      const yr = Math.floor((state.day - 1) / DemoCiv4Km.DAYS_PER_YEAR) + 1;
      const dy = Math.floor((state.day - 1) % DemoCiv4Km.DAYS_PER_YEAR) + 1;
      const frac = state.day - Math.floor(state.day);
      const hr = Math.floor(frac * 24), mn = Math.floor((frac * 24 - hr) * 60);
      const hhmm = `${String(hr).padStart(2, '0')}:${String(mn).padStart(2, '0')}`;
      const babies = Math.round(state.pop.babies), adults = Math.round(state.pop.adults);
      const total = Math.round(state.pop.babies + state.pop.adults + state.pop.elders);

      document.getElementById('hud-date').textContent = `Y${yr}·D${dy}`;
      document.getElementById('hud-clock').textContent = state.isNight ? `${hhmm}🌙` : `${hhmm}☀️`;
      document.getElementById('hud-pop').textContent = `👥${total}`;
      document.getElementById('pill-shift').textContent = state.isNight ? '🌙 23~07休息' : '☀️ 07~23工作';
      document.getElementById('pill-shift').className = state.isNight ? 'text-indigo-300 font-semibold' : 'text-emerald-300 font-semibold';
      document.getElementById('pill-ring').textContent = state.ringsCompleted === 0 ? '🌿 发散期(0环)' : `⭕ 已成${state.ringsCompleted}环`;

      document.getElementById('st-pop-total').textContent = total;
      document.getElementById('st-pop-babies').textContent = babies;
      document.getElementById('st-pop-adults').textContent = adults;
      document.getElementById('stat-growth-badge').textContent = state.pop.stageLabel;

      const emp = state.employment;
      document.getElementById('st-emp').textContent = `${emp.employed} / ${emp.unemployed}`;
      document.getElementById('st-comm-emp').textContent = emp.commerce;
      document.getElementById('st-farmers').textContent = `${emp.commFarmers} / ${emp.subFarmers}`;

      const rLow = state.houses.filter(h => h.density === 'low').length;
      const rMid = state.houses.filter(h => h.density === 'mid').length;
      const rHigh = state.houses.filter(h => h.density === 'high').length;
      const rTot = Math.max(1, rLow + rMid + rHigh);
      document.getElementById('bar-low').style.width = `${(rLow / rTot) * 100}%`;
      document.getElementById('bar-mid').style.width = `${(rMid / rTot) * 100}%`;
      document.getElementById('bar-high').style.width = `${(rHigh / rTot) * 100}%`;
      document.getElementById('st-r-low').textContent = rLow;
      document.getElementById('st-r-mid').textContent = rMid;
      document.getElementById('st-r-high').textContent = rHigh;
      document.getElementById('st-max-lv').textContent = `最高地价 ${state.maxLandValue}`;

      const sLow = state.shops.filter(s => s.density === 'low').length;
      const sMid = state.shops.filter(s => s.density === 'mid').length;
      const sHigh = state.shops.filter(s => s.density === 'high').length;
      document.getElementById('st-shops').textContent = `${sLow} / ${sMid} / ${sHigh}`;
      document.getElementById('st-demolished').textContent = `${state.demolishedCount} 栋`;

      const l1Built = state.roadNet.segs.filter(s => s.kind !== 'L2_dirt' && s.state === 'built').length;
      const l1Plan  = state.roadNet.segs.filter(s => s.kind !== 'L2_dirt' && s.state !== 'built').length;
      const l2Built = state.roadNet.segs.filter(s => s.kind === 'L2_dirt' && s.state === 'built').length;
      const l2Plan  = state.roadNet.segs.filter(s => s.kind === 'L2_dirt' && s.state !== 'built').length;
      const stoneR  = state.roadNet.segs.filter(s => s.kind === 'L1_stone' && s.state === 'built').length;

      document.getElementById('st-l1-roads').textContent = `${l1Built} / ${l1Plan}`;
      document.getElementById('st-l2-roads').textContent = `${l2Built} / ${l2Plan}`;
      document.getElementById('st-stone-roads').textContent = `${stoneR} 段`;
      document.getElementById('pill-stone-r').textContent = `🪨 石路${stoneR}`;
      document.getElementById('pill-mid').textContent = `🏢 中密${rMid + sMid}`;
      document.getElementById('pill-high').textContent = `🏙️ 高密${rHigh + sHigh}`;

      document.getElementById('res-food').textContent = Math.round(state.resources.food);
      document.getElementById('res-wood').textContent = Math.round(state.resources.wood);
      document.getElementById('res-cutstone').textContent = Math.round(state.resources.cutStone);
      document.getElementById('res-goods').textContent = Math.round(state.resources.goods);
    }
    // ==================== 11. CONTROLS & LOOP ====================
    function setView(v) {
      viewMode = v;
      document.querySelectorAll('.view-btn, .qview-btn').forEach(btn => {
        const active = btn.dataset.view === v;
        btn.classList.toggle('bg-emerald-600/80', active); btn.classList.toggle('border-emerald-300', active); btn.classList.toggle('text-white', active);
        btn.classList.toggle('bg-slate-900/70', !active); btn.classList.toggle('border-slate-700', !active); btn.classList.toggle('text-slate-300', !active);
      });
    }
    function applyLayoutMode() {
      document.getElementById('left-drawer').classList.toggle('hidden', compactMode);
      document.getElementById('btn-open-left').classList.toggle('hidden', !compactMode);
      document.getElementById('btn-layout-mode').textContent = compactMode ? '💻' : '📱';
    }
    function togglePause() {
      state.paused = !state.paused;
      document.getElementById('btn-pause').textContent = state.paused ? '▶ 继续' : '⏸ 暂停';
      document.getElementById('btn-q-pause').textContent = state.paused ? '▶' : '⏸';
    }
    function cycleSpeed() {
      const idx = (DemoCiv4Km.SPEEDS.indexOf(state.speed) + 1) % DemoCiv4Km.SPEEDS.length;
      state.speed = DemoCiv4Km.SPEEDS[idx];
      document.getElementById('btn-speed').textContent = `${state.speed}× 速度`;
      document.getElementById('btn-q-speed').textContent = `${state.speed}×`;
    }

    let dragging = false, lastX = 0, lastY = 0;
    // Touch Pinch-to-Zoom & Single-Finger Pan (Mobile Friendly!)
    const activePointers = new Map();
    let lastPinchDist = 0;
    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId);
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) { dragging = true; lastX = e.clientX; lastY = e.clientY; }
      else if (activePointers.size === 2) {
        dragging = false;
        const pts = Array.from(activePointers.values());
        lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    });
    canvas.addEventListener('pointermove', e => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (lastPinchDist > 5) {
          cam.targetZoom = Math.max(0.22, Math.min(3.2, cam.targetZoom * (d / lastPinchDist)));
        }
        lastPinchDist = d;
      } else if (dragging && activePointers.size === 1) {
        cam.x -= (e.clientX - lastX) / cam.zoom;
        cam.y -= (e.clientY - lastY) / cam.zoom;
        lastX = e.clientX; lastY = e.clientY;
      }
    });
    const endPointer = e => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) lastPinchDist = 0;
      if (activePointers.size === 0) dragging = false;
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);

    // Floating Mobile Zoom Buttons
    document.getElementById('btn-zoom-in')?.addEventListener('click', () => { cam.targetZoom = Math.min(3.2, cam.targetZoom * 1.32); });
    document.getElementById('btn-zoom-out')?.addEventListener('click', () => { cam.targetZoom = Math.max(0.22, cam.targetZoom * 0.76); });
    document.getElementById('btn-zoom-center')?.addEventListener('click', () => { cam.x = 0; cam.y = 0; cam.targetZoom = 1.25; });

    canvas.addEventListener('wheel', e => { e.preventDefault(); cam.targetZoom = Math.max(0.22, Math.min(3.2, cam.targetZoom * (e.deltaY < 0 ? 1.14 : 0.88))); }, { passive: false });

    document.querySelectorAll('.view-btn, .qview-btn').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
    document.getElementById('btn-pause').addEventListener('click', togglePause);
    document.getElementById('btn-q-pause').addEventListener('click', togglePause);
    document.getElementById('btn-speed').addEventListener('click', cycleSpeed);
    document.getElementById('btn-q-speed').addEventListener('click', cycleSpeed);
    document.getElementById('btn-reset').addEventListener('click', () => { initSimulation(); showToast('↺ 已重置文明'); });
    document.getElementById('btn-unemp50').addEventListener('click', trigger50PercentUnemployment);
    document.getElementById('btn-q-unemp50').addEventListener('click', trigger50PercentUnemployment);
    document.getElementById('sel-l1-style').addEventListener('change', () => { initSimulation(); showToast('🛣️ 已切换一级路发育模式'); });
    document.getElementById('sel-zone-style').addEventListener('change', e => { state.alleyStyle = e.target.value; showToast('已切换街块二级巷道风格'); });
    document.getElementById('btn-close-left').addEventListener('click', () => { compactMode = true; applyLayoutMode(); });
    document.getElementById('btn-open-left').addEventListener('click', () => { compactMode = false; applyLayoutMode(); });
    document.getElementById('btn-layout-mode').addEventListener('click', () => { compactMode = !compactMode; applyLayoutMode(); });
    document.getElementById('btn-cam-hub').addEventListener('click', () => { cam.x = 0; cam.y = 0; cam.targetZoom = 1.45; });
    document.getElementById('btn-cam-city').addEventListener('click', () => { cam.x = 0; cam.y = 0; cam.targetZoom = 0.72; });
    document.getElementById('btn-cam-all').addEventListener('click', () => { cam.x = 0; cam.y = 0; cam.targetZoom = 0.34; });

    let lastTs = 0, hudAcc = 0;
    function loop(ts) {
      if (!lastTs) lastTs = ts;
      const rawDt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      cam.zoom += (cam.targetZoom - cam.zoom) * 0.16;

      if (!state.paused) {
        const simSec = rawDt * state.speed;
        const reviewBoost = state.speed >= 100 ? 110 : (state.speed >= 30 ? 45 : (state.speed >= 20 ? 28 : (state.speed >= 10 ? 14 : 1)));
        const dtDays = (simSec / 1800) * reviewBoost;
        state.day += dtDays;

        const hour = (state.day - Math.floor(state.day)) * 24;
        state.isNight = (hour >= DemoCiv4Km.NIGHT_START_HOUR || hour < DemoCiv4Km.NIGHT_END_HOUR);
        const workActive = state.speed >= 30 ? true : !state.isNight;

        runCivilizationAI(dtDays);
        stepConstructionAndDenseGrowth(dtDays, workActive);
        stepLandValueAndDensityCaps(dtDays);
        stepEconomyAndPopulation(dtDays, workActive);
        stepMovement(Math.min(0.35, rawDt * Math.min(state.speed, 18)), state.speed <= 20 && state.isNight);
      }
      render();
      hudAcc += rawDt;
      if (hudAcc >= 0.15) { hudAcc = 0; updateHud(); }
      requestAnimationFrame(loop);
    }

    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('load', () => { resizeCanvas(); initSimulation(); setView('normal'); applyLayoutMode(); requestAnimationFrame(loop); });
