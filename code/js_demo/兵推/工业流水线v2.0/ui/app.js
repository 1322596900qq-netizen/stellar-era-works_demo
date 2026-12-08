(function (global) {
  'use strict';
  const NS = (global.EraPCB = global.EraPCB || {});

  function initApp() {
    const glCanvas = document.getElementById('glCanvas');
    const overlayCanvas = document.getElementById('overlayCanvas');
    const eraBarEl = document.getElementById('eraBar');
    const productBarEl = document.getElementById('productBar');
    const hudPanel = document.getElementById('hudPanel');
    const stepListEl = document.getElementById('stepList');
    const inspectorEl = document.getElementById('inspector');
    const toastEl = document.getElementById('toast');

    if (window.innerWidth < 680 && hudPanel) {
      hudPanel.classList.add('collapsed');
      const bt = document.getElementById('btnTogglePanel');
      if (bt) bt.textContent = '展开工序';
    }

    const sim = new NS.PipelineSim();
    const renderer = new NS.SceneRenderer(glCanvas, overlayCanvas, sim);
    let currentEra = 1;
    let currentProductId = 'e1_brick';
    let toastTimer = null;

    function showToast(msg) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.classList.add('show');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2800);
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.floor(window.innerWidth * dpr), h = Math.floor(window.innerHeight * dpr);
      glCanvas.width = w; glCanvas.height = h;
      overlayCanvas.width = w; overlayCanvas.height = h;
      glCanvas.style.width = window.innerWidth + 'px';
      glCanvas.style.height = window.innerHeight + 'px';
      overlayCanvas.style.width = window.innerWidth + 'px';
      overlayCanvas.style.height = window.innerHeight + 'px';
    }
    window.addEventListener('resize', resize);
    resize();

    // ================= Era & Product Bars =================
    function selectEra(eraId) {
      currentEra = eraId;
      eraBarEl.querySelectorAll('.era-tab').forEach((t) => {
        t.classList.toggle('active', Number(t.getAttribute('data-era')) === eraId);
      });
      const eraDef = NS.Recipes.ERAS[eraId];
      let html = '<span class="bar-label">📦 成品区：</span>';
      for (let i = 0; i < eraDef.products.length; i++) {
        const p = NS.Recipes.PRODUCTS[eraDef.products[i]];
        html += `<button class="prod-btn" data-prod="${p.id}"><span>${p.icon}</span><span>${p.name}</span></button>`;
      }
      productBarEl.innerHTML = html;
      productBarEl.querySelectorAll('.prod-btn').forEach((btn) => {
        btn.addEventListener('click', () => selectProduct(btn.getAttribute('data-prod')));
      });
      // Select first product of the era automatically
      selectProduct(eraDef.products[0]);
    }

    function selectProduct(prodId) {
      currentProductId = prodId;
      sim.loadProduct(prodId);
      renderer.selectedNodeId = null;
      if (inspectorEl) inspectorEl.classList.remove('open');
      renderer.fitCameraToLayout(false);

      productBarEl.querySelectorAll('.prod-btn').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-prod') === prodId);
      });

      const p = NS.Recipes.PRODUCTS[prodId];
      const eraDef = NS.Recipes.ERAS[p.era];
      document.getElementById('panelTitle').textContent = `${p.icon} ${p.name} · 3D 产线`;
      document.getElementById('panelSub').textContent = p.tagline;
      document.getElementById('eraLogisticsBadge').textContent = eraDef.logisticsBadge;

      buildStepList();
      updateHUD();
      showToast(`🔧 ${eraDef.name} → 【${p.name}】3D 电路板式产线`);
    }

    function buildStepList() {
      if (!stepListEl || !sim.layout) return;
      const ITEMS = NS.Recipes.ITEMS;
      const STAGES = NS.Recipes.STAGE_META;
      const sorted = sim.layout.nodes.slice().sort((a, b) => (a.col - b.col) || (a.row - b.row));
      let html = '';
      for (let i = 0; i < sorted.length; i++) {
        const n = sorted[i];
        const inDesc = Object.keys(n.def.inputs || {}).map((k) => `${ITEMS[k] ? ITEMS[k].name : k}×${n.def.inputs[k]}`).join(' + ') || '自然采集';
        const outDesc = Object.keys(n.def.outputs || {}).map((k) => `${ITEMS[k] ? ITEMS[k].name : k}×${n.def.outputs[k]}`).join(' + ') || '成品入库发货';
        const stCol = ['#22c55e', '#f59e0b', '#38bdf8', '#a855f7'][n.def.stage];
        html +=
          `<div class="step-card stage-${n.def.stage}" data-node="${n.id}" id="card_${n.id}">` +
            `<div class="step-top"><span>第${n.col + 1}列 · ${n.def.name}</span><span class="stage-pill st-${n.def.stage}">${STAGES[n.def.stage].short}</span></div>` +
            `<div class="step-meta"><span>${inDesc} → <b>${outDesc}</b></span><span>👷${n.def.workers}人</span></div>` +
            `<div class="bar-bg"><div class="bar-fill" id="pbar_${n.id}" style="width:0%;background:${stCol};"></div></div>` +
          `</div>`;
      }
      stepListEl.innerHTML = html;
      stepListEl.querySelectorAll('.step-card').forEach((card) => {
        card.addEventListener('click', () => selectNode(card.getAttribute('data-node'), true));
      });
    }

    function selectNode(nodeId, panToIt) {
      renderer.selectedNodeId = nodeId;
      stepListEl.querySelectorAll('.step-card').forEach((c) => c.classList.toggle('selected', c.getAttribute('data-node') === nodeId));
      if (!nodeId || !sim.layout || !sim.layout.nodeMap[nodeId]) {
        inspectorEl.classList.remove('open');
        return;
      }
      const n = sim.layout.nodeMap[nodeId];
      if (panToIt) {
        renderer.cam.targetX = n.x; renderer.cam.targetZ = n.z;
        renderer.cam.distance = Math.min(renderer.cam.distance, 58);
      }
      updateInspector();
    }

    function updateInspector() {
      if (!inspectorEl) return;
      const nid = renderer.selectedNodeId;
      if (!nid || !sim.layout || !sim.layout.nodeMap[nid]) {
        inspectorEl.classList.remove('open');
        return;
      }
      inspectorEl.classList.add('open');
      const n = sim.layout.nodeMap[nid];
      const st = sim.states[nid];
      const ITEMS = NS.Recipes.ITEMS;

      const inStr = Object.keys(n.def.inputs || {}).map((k) => `${ITEMS[k] ? ITEMS[k].name : k} ${(st.inputs[k] || 0).toFixed(1)} (需${n.def.inputs[k]})`).join(' | ') || '自然资源源头';
      const outStr = Object.keys(n.def.outputs || {}).map((k) => `${ITEMS[k] ? ITEMS[k].name : k} ${(st.outputs[k] || 0).toFixed(1)} (+${n.def.outputs[k]})`).join(' | ') || `累计成品: ${sim.totalProduced} 批`;

      document.getElementById('inspTitle').textContent = `S${n.col + 1} · ${n.def.name}`;
      document.getElementById('inspDesc').textContent = n.def.desc;
      document.getElementById('inspStage').textContent = NS.Recipes.STAGE_META[n.def.stage].name;
      document.getElementById('inspStatus').textContent = st.statusText;
      document.getElementById('inspInputs').textContent = inStr;
      document.getElementById('inspOutputs').textContent = outStr;
      document.getElementById('inspWorkers').textContent = `${n.def.workers} 名工人 · 周期 ${n.def.cycle}s`;
    }

    function updateHUD() {
      if (!sim.layout) return;
      const statsEl = document.getElementById('statsRow');
      if (statsEl) {
        const transInfo = currentEra === 3 ? '⚙️ 连续传送带+管道' : `🚚 在途运力: ${sim.movers.length}`;
        statsEl.innerHTML =
          `<span class="stat-chip">🧱 工序: ${sim.layout.nodes.length}</span>` +
          `<span class="stat-chip">👷 人力: ${sim.totalWorkers}人</span>` +
          `<span class="stat-chip">${transInfo}</span>` +
          `<span class="stat-chip">📦 产出: ${sim.totalProduced}批</span>`;
      }
      const nodes = sim.layout.nodes;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i], st = sim.states[n.id];
        const bar = document.getElementById('pbar_' + n.id);
        if (bar && st) bar.style.width = Math.round(NS.Math3D.clamp(st.progress, 0, 1) * 100) + '%';
      }
      if (renderer.selectedNodeId) updateInspector();
    }

    // ================= Camera & Pointer Controls =================
    glCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
    const activePointers = new Map();
    let mouseMode = null, lastPos = { x: 0, y: 0 }, movedDist = 0;
    let prevPinchDist = 0, prevPinchMid = null, prevPinchAngle = 0;

    function panCamera(dx, dy) {
      const scale = renderer.cam.distance * 0.00145;
      const az = renderer.cam.azimuth;
      const rx = Math.cos(az), rz = -Math.sin(az);
      const fx = -Math.sin(az), fz = -Math.cos(az);
      renderer.cam.targetX = NS.Math3D.clamp(renderer.cam.targetX - (dx * rx - dy * fx) * scale, -76, 76);
      renderer.cam.targetZ = NS.Math3D.clamp(renderer.cam.targetZ - (dx * rz - dy * fz) * scale, -60, 60);
    }
    function rotateCamera(dx, dy) {
      renderer.cam.azimuth -= dx * 0.0065;
      renderer.cam.pitch = NS.Math3D.clamp(renderer.cam.pitch + dy * 0.0055, 0.28, 1.50);
    }
    function zoomCamera(factor) {
      renderer.cam.distance = NS.Math3D.clamp(renderer.cam.distance * factor, 24, 185);
    }

    glCanvas.addEventListener('pointerdown', (e) => {
      try { glCanvas.setPointerCapture(e.pointerId); } catch (_) {}
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
      movedDist = 0; lastPos = { x: e.clientX, y: e.clientY };
      if (e.pointerType === 'mouse') {
        if (e.button === 1 || (e.button === 0 && e.shiftKey)) mouseMode = 'rotate';
        else if (e.button === 2 || (e.button === 0 && e.altKey)) mouseMode = 'pan';
        else if (e.button === 0) mouseMode = 'tap';
      } else {
        if (activePointers.size === 1) mouseMode = 'pan';
        else if (activePointers.size === 2) {
          const pts = Array.from(activePointers.values());
          prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          prevPinchMid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
          prevPinchAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
          mouseMode = 'pinch';
        }
      }
    });

    glCanvas.addEventListener('pointermove', (e) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
      if (activePointers.size === 2 && mouseMode === 'pinch') {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
        const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
        if (prevPinchDist > 8) zoomCamera(prevPinchDist / Math.max(8, dist));
        let dAng = ang - prevPinchAngle;
        if (dAng > Math.PI) dAng -= Math.PI * 2;
        if (dAng < -Math.PI) dAng += Math.PI * 2;
        renderer.cam.azimuth += dAng * 0.9;
        if (prevPinchMid) renderer.cam.pitch = NS.Math3D.clamp(renderer.cam.pitch + (mid.y - prevPinchMid.y) * 0.0045, 0.28, 1.50);
        prevPinchDist = dist; prevPinchMid = mid; prevPinchAngle = ang;
        movedDist = 999; return;
      }
      const dx = e.clientX - lastPos.x, dy = e.clientY - lastPos.y;
      lastPos = { x: e.clientX, y: e.clientY };
      movedDist += Math.hypot(dx, dy);
      if (mouseMode === 'rotate') rotateCamera(dx, dy);
      else if (mouseMode === 'pan') panCamera(dx, dy);
    });

    function endPointer(e) {
      const wasTap = movedDist < 9 && (mouseMode === 'tap' || (e.pointerType !== 'mouse' && activePointers.size === 1));
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) mouseMode = null;
      if (wasTap) {
        const node = renderer.pickNode(e.clientX, e.clientY);
        selectNode(node ? node.id : null, false);
      }
    }
    glCanvas.addEventListener('pointerup', endPointer);
    glCanvas.addEventListener('pointercancel', endPointer);
    glCanvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomCamera(e.deltaY > 0 ? 1.11 : 0.90); }, { passive: false });

    // ================= Wire Era Tabs & Controls =================
    eraBarEl.querySelectorAll('.era-tab').forEach((tab) => {
      tab.addEventListener('click', () => selectEra(Number(tab.getAttribute('data-era'))));
    });

    const btnTogglePanel = document.getElementById('btnTogglePanel');
    if (btnTogglePanel && hudPanel) {
      btnTogglePanel.addEventListener('click', () => {
        const col = hudPanel.classList.toggle('collapsed');
        btnTogglePanel.textContent = col ? '展开工序' : '收起';
      });
    }
    const btnPause = document.getElementById('btnPause');
    if (btnPause) {
      btnPause.addEventListener('click', () => {
        sim.paused = !sim.paused;
        btnPause.textContent = sim.paused ? '▶ 继续' : '⏸ 暂停';
        btnPause.classList.toggle('active', !sim.paused);
      });
    }
    const btnReset = document.getElementById('btnReset');
    if (btnReset) btnReset.addEventListener('click', () => selectProduct(currentProductId));

    document.querySelectorAll('[data-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sim.speed = Number(btn.getAttribute('data-speed'));
        document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    const btnTheme = document.getElementById('btnTheme');
    if (btnTheme) {
      btnTheme.addEventListener('click', () => {
        renderer.pcbTheme = !renderer.pcbTheme;
        btnTheme.classList.toggle('active', renderer.pcbTheme);
        btnTheme.textContent = renderer.pcbTheme ? '🌿 切日光街景' : '🔌 切电路蓝图';
      });
    }

    const bindToggle = (id, getFn, setFn) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('click', () => { const n = !getFn(); setFn(n); btn.classList.toggle('active', n); });
    };
    bindToggle('btnGrid', () => renderer.showGrid, (v) => { renderer.showGrid = v; });
    bindToggle('btnArrows', () => renderer.showArrows, (v) => { renderer.showArrows = v; });
    bindToggle('btnLabels', () => renderer.showLabels, (v) => { renderer.showLabels = v; });

    const camActions = {
      btnCam3D: () => renderer.fitCameraToLayout(false),
      btnCamTopDown: () => renderer.fitCameraToLayout(true),
      btnCamRotL: () => { renderer.cam.azimuth -= 0.35; },
      btnCamRotR: () => { renderer.cam.azimuth += 0.35; },
      btnCamZoomIn: () => zoomCamera(0.82),
      btnCamZoomOut: () => zoomCamera(1.22)
    };
    Object.keys(camActions).forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', camActions[id]);
    });

    const btnCloseInsp = document.getElementById('btnCloseInsp');
    if (btnCloseInsp) btnCloseInsp.addEventListener('click', () => selectNode(null, false));
    const btnBoostNode = document.getElementById('btnBoostNode');
    if (btnBoostNode) {
      btnBoostNode.addEventListener('click', () => {
        if (!renderer.selectedNodeId) return;
        sim.boostNode(renderer.selectedNodeId);
        updateInspector();
        showToast('📦 已向该工序补充中转原料');
      });
    }

    // Boot Era 1 -> Brick
    selectEra(1);

    let lastTs = performance.now(), hudTimer = 0;
    function loop(ts) {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      sim.update(dt);
      renderer.render(dt);
      hudTimer += dt;
      if (hudTimer >= 0.16) { hudTimer = 0; updateHUD(); }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }

  window.addEventListener('DOMContentLoaded', initApp);
})(window);
