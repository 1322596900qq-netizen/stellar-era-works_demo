'use strict';

// ==================== TAB SWITCHING ====================
const btnTabHighway = document.getElementById('btnTabHighway');
const btnTabViaduct = document.getElementById('btnTabViaduct');
const btnTabRailWorld = document.getElementById('btnTabRailWorld');
const panelHighway = document.getElementById('panelHighway');
const panelViaduct = document.getElementById('panelViaduct');
const panelRailWorld = document.getElementById('panelRailWorld');
let activeTab = 'highway';

function switchTab(tab) {
  activeTab = tab;
  const setVis = (el, on) => {
    if (!el) return;
    el.classList.toggle('hidden', !on);
    el.classList.toggle('flex', on);
  };
  setVis(panelHighway, tab === 'highway');
  setVis(panelViaduct, tab === 'viaduct');
  setVis(panelRailWorld, tab === 'railworld');
  const clsOn = 'tab-active px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer';
  const clsOff = 'tab-idle px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer';
  if (btnTabHighway) btnTabHighway.className = (tab === 'highway') ? clsOn : clsOff;
  if (btnTabViaduct) btnTabViaduct.className = (tab === 'viaduct') ? clsOn : clsOff;
  if (btnTabRailWorld) btnTabRailWorld.className = (tab === 'railworld') ? clsOn : clsOff;

  if (window.RailWorldTab) window.RailWorldTab.setActive(tab === 'railworld');
  if (tab === 'highway') {
    resizeHwCanvas();
    drawHwScene();
  } else if (tab === 'viaduct') {
    ensureThreeInit();
    resizeThree();
    drawAnglePad();
  }
}
if (btnTabHighway) btnTabHighway.addEventListener('click', () => switchTab('highway'));
if (btnTabViaduct) btnTabViaduct.addEventListener('click', () => switchTab('viaduct'));
if (btnTabRailWorld) btnTabRailWorld.addEventListener('click', () => switchTab('railworld'));

// Quick Arm-Count Pills (3..8 ways) right inside the 3D viewport
function syncQuickArmPills() {
  document.querySelectorAll('.q-arm-btn').forEach(b => {
    const n = parseInt(b.dataset.qarms, 10);
    const on = (n === vState.numArms);
    b.className = on
      ? 'q-arm-btn px-1.5 py-0.5 rounded text-[11px] font-bold bg-blue-600 text-white cursor-pointer'
      : 'q-arm-btn px-1.5 py-0.5 rounded text-[11px] font-bold text-slate-300 hover:bg-slate-800 cursor-pointer';
  });
}
document.querySelectorAll('.q-arm-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const n = parseInt(btn.dataset.qarms, 10);
    const sl = document.getElementById('slNumArms');
    if (sl) {
      sl.value = String(n);
      sl.dispatchEvent(new Event('input'));
    } else {
      resetArmAngles(n);
      vState.selectedDestPort = -1;
      if (vState.selectedPort >= n) vState.selectedPort = 0;
      rebuildViaduct3D();
      drawAnglePad();
    }
    syncQuickArmPills();
  });
});


let panelOpen = window.innerWidth >= 1024;
const btnTogglePanel = document.getElementById('btnTogglePanel');
const asideHighway = document.getElementById('asideHighway');
const asideViaduct = document.getElementById('asideViaduct');

function applyPanelState() {
  if (panelOpen) {
    asideHighway.classList.remove('hidden');
    asideViaduct.classList.remove('hidden');
    btnTogglePanel.textContent = '✕ 收起面板';
  } else {
    asideHighway.classList.add('hidden');
    asideViaduct.classList.add('hidden');
    btnTogglePanel.textContent = '☰ 展开设置';
  }
  requestAnimationFrame(() => {
    if (activeTab === 'highway') { resizeHwCanvas(); drawHwScene(); }
    else resizeThree();
  });
}
btnTogglePanel.addEventListener('click', () => {
  panelOpen = !panelOpen;
  applyPanelState();
});

// Full UI Hide / Immersive Fullscreen Toggle (mobile-friendly)
let uiHidden = false;
const mainHeader = document.getElementById('mainHeader');
const btnHideAllUI = document.getElementById('btnHideAllUI');
const btnShowAllUI = document.getElementById('btnShowAllUI');

function applyUiHiddenState() {
  if (mainHeader) mainHeader.classList.toggle('hidden', uiHidden);
  if (btnShowAllUI) btnShowAllUI.classList.toggle('hidden', !uiHidden);
  document.querySelectorAll('.hud-overlay').forEach(el => {
    el.classList.toggle('hidden', uiHidden);
  });
  if (profileWrap) profileWrap.classList.toggle('hidden', uiHidden);
  if (uiHidden) {
    asideHighway.classList.add('hidden');
    asideViaduct.classList.add('hidden');
  } else {
    applyPanelState();
  }
  requestAnimationFrame(() => {
    if (activeTab === 'highway') { resizeHwCanvas(); drawHwScene(); }
    else resizeThree();
  });
}
if (btnHideAllUI) btnHideAllUI.addEventListener('click', () => { uiHidden = true; applyUiHiddenState(); });
if (btnShowAllUI) btnShowAllUI.addEventListener('click', () => { uiHidden = false; applyUiHiddenState(); });

// Profile strip collapse toggle
let profileCollapsed = false;
const profileWrap = document.getElementById('profileWrap');
const btnToggleProfile = document.getElementById('btnToggleProfile');
btnToggleProfile.addEventListener('click', () => {
  profileCollapsed = !profileCollapsed;
  if (profileCollapsed) {
    profileWrap.classList.remove('h-16', 'sm:h-20');
    profileWrap.classList.add('h-7');
    profCanvas.classList.add('hidden');
    btnToggleProfile.textContent = '展开';
  } else {
    profileWrap.classList.remove('h-7');
    profileWrap.classList.add('h-16', 'sm:h-20');
    profCanvas.classList.remove('hidden');
    btnToggleProfile.textContent = '收起';
  }
  requestAnimationFrame(() => { resizeHwCanvas(); drawHwScene(); });
});

// Sync quick-switcher pills with sidebar buttons
function syncQuickHwPills() {
  document.querySelectorAll('.q-hw-btn').forEach(b => {
    const on = b.dataset.qalgo === hwState.algo;
    b.className = on
      ? 'q-hw-btn px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-600 text-white shrink-0 cursor-pointer'
      : 'q-hw-btn px-2 py-0.5 rounded text-[11px] font-semibold text-slate-300 hover:bg-slate-800 shrink-0 cursor-pointer';
  });
}
document.querySelectorAll('.q-hw-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const match = document.querySelector(`.hw-algo-btn[data-algo="${btn.dataset.qalgo}"]`);
    if (match) match.click();
    syncQuickHwPills();
  });
});
document.querySelectorAll('.hw-algo-btn').forEach(btn => {
  btn.addEventListener('click', () => syncQuickHwPills());
});

function syncQuickVPills() {
  document.querySelectorAll('.q-v-btn').forEach(b => {
    const on = b.dataset.qvmode === vState.mode;
    b.className = on
      ? 'q-v-btn px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-600 text-white shrink-0 cursor-pointer'
      : 'q-v-btn px-2 py-0.5 rounded text-[11px] font-semibold text-slate-300 hover:bg-slate-800 shrink-0 cursor-pointer';
  });
}
document.querySelectorAll('.q-v-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const match = document.querySelector(`.v-mode-btn[data-vmode="${btn.dataset.qvmode}"]`);
    if (match) match.click();
    syncQuickVPills();
  });
});
document.querySelectorAll('.v-mode-btn').forEach(btn => {
  btn.addEventListener('click', () => syncQuickVPills());
});

window.addEventListener('load', () => {
  hwState.world = buildCityWorld(hwState.seed);
  applyPanelState();
  resizeHwCanvas();
  solveHighwayAlgo();
  startHwAnim();
  drawAnglePad();

  // Optional URL query deep-link support (e.g. ?tab=viaduct&style=dynamic_5layer&cam=top&cmode=node&cport=5)
  try {
    const qp = new URLSearchParams(window.location.search);
    if (qp.get('tab') === 'viaduct') {
      if (qp.get('panel') === '0') { panelOpen = false; applyPanelState(); }
      switchTab('viaduct');
      const st = qp.get('style');
      if (st) {
        const b = document.querySelector(`.istyle-btn[data-istyle="${st}"]`);
        if (b) b.click();
      }
      const cm = qp.get('cmode');
      const cp = qp.get('cport');
      if (cp !== null) {
        const pb = document.querySelector(`.cport-btn[data-cport="${cp}"]`);
        if (pb) pb.click();
      }
      if (cm) {
        const mb = document.querySelector(`.cmode-btn[data-cmode="${cm}"]`);
        if (mb) mb.click();
      }
      const lc = qp.get('layerColor');
      if (lc === '1') {
        const chk = document.getElementById('chkLayerColor');
        if (chk && !chk.checked) chk.click();
      }
      const hwElev = qp.get('hwElev');
      if (hwElev !== null) {
        const sl = document.getElementById('slHwElev');
        if (sl) { sl.value = hwElev; sl.dispatchEvent(new Event('input')); }
      }
      const railElev = qp.get('railElev');
      if (railElev !== null) {
        const sl = document.getElementById('slRailElev');
        if (sl) { sl.value = railElev; sl.dispatchEvent(new Event('input')); }
      }
      const smode = qp.get('slopeMode');
      if (smode) {
        const sb = document.querySelector(`.slope-mode-btn[data-smode="${smode}"]`);
        if (sb) sb.click();
      }
      const sdeg = qp.get('slopeDeg');
      if (sdeg !== null) {
        const sl = document.getElementById('slSlopeDeg');
        if (sl) { sl.value = sdeg; sl.dispatchEvent(new Event('input')); }
      }
      const cam = qp.get('cam');
      if (cam) {
        const cb = document.querySelector(`.cam-btn[data-cam="${cam}"]`);
        if (cb) cb.click();
      }
    }
    if (qp.get('hideUi') === '1') {
      uiHidden = true;
      applyUiHiddenState();
    }
  } catch (err) {}
});
