/**
 * @file js/main.js
 * @description Interactive Three.js Laboratory for 40 Arbitrary-Polygon Civic Parks
 *   + Real-Scene CBD 50-Skyscraper Integration Test
 *   - Calibrated sRGBEncoding + ACESFilmicToneMapping + Procedural HDR Sky PMREM (Day & Dusk)
 *   - Real-time 2D Polygon Editing (drag/insert/delete vertices + 10 irregular presets + scale)
 *   - Authentic Medieval V4.5 6-Tier Tree LOD0-LOD5 + 3-Tier Bent-Normal Instanced Shrubs (ZERO GRASS!)
 *   - Seamless toggle into CBD Integration Test Mode with 38 actual CBD50 skyscrapers + 5 irregular parks!
 */
(function () {
  'use strict';

  const ParkLab = window.ParkLab;
  const P = ParkLab.Poly;
  const linColor = ParkLab.linColor;

  // Parse URL params for reproducible views & fast headless verification (?mode=cbd_test&cam=cbd_hero&light=day&snap=1)
  const qp = new URLSearchParams(window.location.search || '');
  const isSnapMode = qp.get('snap') === '1';

  // DOM Elements
  const container = document.getElementById('viewport');
  const hudName = document.getElementById('hud-name');
  const hudMetrics = document.getElementById('hud-metrics');
  const kpiBox = document.getElementById('kpi-box');
  const lodActiveLbl = document.getElementById('lod-active-lbl');
  const panelEl = document.getElementById('side-panel');
  const singleControlsEl = document.getElementById('single-controls');
  const cbdControlsEl = document.getElementById('cbd-controls');
  const polyPresetsEl = document.getElementById('poly-presets');
  const catFiltersEl = document.getElementById('cat-filters');
  const parkListEl = document.getElementById('park-list');
  const listCountEl = document.getElementById('list-count');
  const slScale = document.getElementById('sl-scale');
  const valScale = document.getElementById('val-scale');
  const cbdMixChipsEl = document.getElementById('cbd-mix-chips');
  const cbdSlotSummaryEl = document.getElementById('cbd-slot-summary');

  // ==================== THREE.JS RENDERER, LIGHTING & HDR PMREM IBL ====================
  const scene = new THREE.Scene();
  scene.background = linColor(0xc8dcf0);
  scene.fog = new THREE.FogExp2(linColor(0xc8dcf0).getHex(), 0.00055);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.6, 3500);
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: isSnapMode,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  container.appendChild(renderer.domElement);

  const dayEnvRT = ParkLab.buildProceduralEnvMap(renderer, 'day');
  const duskEnvRT = ParkLab.buildProceduralEnvMap(renderer, 'dusk');
  scene.environment = dayEnvRT.texture;

  const parkMaterials = ParkLab.createParkMaterials();
  const cbdMaterials = (window.CBDLab && window.CBDLab.createMaterialPalette)
    ? window.CBDLab.createMaterialPalette()
    : null;

  const hemiLight = new THREE.HemisphereLight(linColor(0xf2f8ff), linColor(0x7c8b96), 0.68);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(linColor(0xfff8ec), 1.10);
  sunLight.position.set(125, 200, 145);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 15;
  sunLight.shadow.camera.far = 950;
  sunLight.shadow.bias = -0.00045;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(linColor(0xcce4ff), 0.36);
  fillLight.position.set(-130, 95, -120);
  scene.add(fillLight);

  function setShadowFrustum(sc) {
    sunLight.shadow.camera.left = -sc;
    sunLight.shadow.camera.right = sc;
    sunLight.shadow.camera.top = sc;
    sunLight.shadow.camera.bottom = -sc;
    sunLight.shadow.camera.updateProjectionMatrix();
  }
  setShadowFrustum(95);

  // Single-Park Studio Stage
  const singleStage = new THREE.Group();
  const studioDiscMat = new THREE.MeshStandardMaterial({
    color: linColor(0x98a4b2),
    roughness: 0.90,
    metalness: 0.02,
    envMapIntensity: 0.35,
  });
  const studioDisc = new THREE.Mesh(new THREE.CylinderGeometry(115, 118, 1.4, 64), studioDiscMat);
  studioDisc.position.y = -1.06;
  studioDisc.receiveShadow = true;
  singleStage.add(studioDisc);

  const studioGrid = new THREE.GridHelper(190, 38, 0x64748b, 0x7c8b9e);
  studioGrid.position.y = -0.34;
  studioGrid.material.opacity = 0.28;
  studioGrid.material.transparent = true;
  singleStage.add(studioGrid);
  scene.add(singleStage);

  // CBD Integration Stage
  const cbdStage = new THREE.Group();
  cbdStage.visible = false;
  scene.add(cbdStage);

  // ==================== APPLICATION STATE ====================
  const catalog = ParkLab.CATALOG || [];
  const state = {
    viewMode: qp.get('mode') === 'cbd_test' ? 'cbd_test' : 'single',
    category: 'all',
    currentParkId: qp.get('park') || (catalog[0] ? catalog[0].id : ''),
    presetKey: qp.get('preset') || 'central_oct',
    polyScale: 1.0,
    basePoly: null,
    activePoly: null,
    lodMode: qp.get('lod') || 'auto', // '0'..'5' | 'auto' (default auto: LOD0->LOD1 tri->LOD2 block->LOD3-5!)
    season: qp.get('season') || 'summer',
    lightMode: qp.get('light') === 'dusk' ? 'dusk' : 'day',
    singleCam: qp.get('cam') || 'iso',
    cbdCam: qp.get('cam') || 'cbd_hero',
    cbdMix: qp.get('mix') || 'featured',
    cbdCustomIds: null,
    autoSpin: false,
  };

  let activeSinglePark = null;
  let activeCbdScene = null;

  // Orbit Camera
  const camState = { yaw: 0.68, pitch: 0.48, dist: 105, targetX: 0, targetY: 4, targetZ: 0 };

  function updateCamera() {
    const cp = Math.cos(camState.pitch);
    camera.position.set(
      camState.targetX + Math.sin(camState.yaw) * cp * camState.dist,
      camState.targetY + Math.sin(camState.pitch) * camState.dist,
      camState.targetZ + Math.cos(camState.yaw) * cp * camState.dist
    );
    camera.lookAt(camState.targetX, camState.targetY, camState.targetZ);
  }

  function applyCamPreset() {
    if (state.viewMode === 'cbd_test') {
      const c = state.cbdCam;
      if (c === 'cbd_plan') {
        camState.targetX = 0; camState.targetY = 6; camState.targetZ = 4;
        camState.yaw = 0.04; camState.pitch = 1.32; camState.dist = 375;
      } else if (c === 'cbd_closeup') {
        // Dramatic human-to-mid-level view looking across Central Lake Park + L-Park right into the towering CBD core!
        camState.targetX = -18; camState.targetY = 16; camState.targetZ = 2;
        camState.yaw = 0.44; camState.pitch = 0.24; camState.dist = 148;
      } else if (c === 'cbd_wedge') {
        // Unobstructed close-up framing the Concave L-Park wrapping a CBD skyscraper + Central Lake + Conservatory!
        camState.targetX = -56; camState.targetY = 10; camState.targetZ = 56;
        camState.yaw = -0.34; camState.pitch = 0.44; camState.dist = 152;
      } else {
        // cbd_hero: Iconic high-angle metropolitan overview framing all 5 irregular parks + 38 CBD towers!
        camState.targetX = 0; camState.targetY = 14; camState.targetZ = 6;
        camState.yaw = 0.48; camState.pitch = 0.50; camState.dist = 318;
      }
      updateCamera();
      return;
    }

    const bb = state.activePoly ? P.polyBounds(state.activePoly) : { cx: 0, cz: 0, width: 65, depth: 65 };
    const span = Math.max(bb.width, bb.depth, 36);
    camState.targetX = bb.cx;
    camState.targetZ = bb.cz;
    if (state.singleCam === 'plan') {
      camState.yaw = 0.05; camState.pitch = 1.32; camState.targetY = 2; camState.dist = span * 1.32;
    } else if (state.singleCam === 'low') {
      camState.yaw = 0.72; camState.pitch = 0.22; camState.targetY = 4.5; camState.dist = span * 1.12;
    } else {
      camState.yaw = 0.65; camState.pitch = 0.52; camState.targetY = 3.5; camState.dist = span * 1.34;
    }
    if (qp.get('dist')) {
      const qd = Number(qp.get('dist'));
      if (Number.isFinite(qd) && qd >= 20) camState.dist = qd;
    }
    updateCamera();
  }

  function applyLightMode(mode) {
    state.lightMode = mode;
    parkMaterials.setLightMode(mode);
    if (cbdMaterials && cbdMaterials.setLightMode) cbdMaterials.setLightMode(mode);
    if (activeCbdScene) activeCbdScene.setLightMode(mode);

    if (mode === 'dusk') {
      const bg = linColor(0x284166);
      scene.background = bg;
      scene.fog.color.copy(bg);
      scene.environment = duskEnvRT.texture;
      studioDiscMat.color.copy(linColor(0x4a5b72));
      hemiLight.color.copy(linColor(0x8cb8eb));
      hemiLight.groundColor.copy(linColor(0x253245));
      hemiLight.intensity = 0.48;
      sunLight.color.copy(linColor(0xffb46a));
      sunLight.intensity = 0.92;
      sunLight.position.set(-140, 92, 125);
      fillLight.color.copy(linColor(0x74a4d8));
      fillLight.intensity = 0.32;
    } else {
      const bg = linColor(0xc8dcf0);
      scene.background = bg;
      scene.fog.color.copy(bg);
      scene.environment = dayEnvRT.texture;
      studioDiscMat.color.copy(linColor(0x98a4b2));
      hemiLight.color.copy(linColor(0xf2f8ff));
      hemiLight.groundColor.copy(linColor(0x7c8b96));
      hemiLight.intensity = 0.68;
      sunLight.color.copy(linColor(0xfff8ec));
      sunLight.intensity = 1.10;
      sunLight.position.set(125, 200, 145);
      fillLight.color.copy(linColor(0xcce4ff));
      fillLight.intensity = 0.36;
    }
  }

  // ==================== SINGLE PARK REBUILD ====================
  const polyEditor = new ParkLab.PolyEditor(document.getElementById('poly-canvas'), (pts, invalid) => {
    if (invalid || pts.length < 3) return;
    state.basePoly = pts.map((p) => ({ x: p.x, z: p.z }));
    state.activePoly = P.scalePoly(state.basePoly, state.polyScale);
    rebuildSinglePark(false);
  });

  function applyLodToCurrentView() {
    if (state.viewMode === 'cbd_test') {
      if (activeCbdScene) activeCbdScene.updateLod(camera.position, state.lodMode);
      lodActiveLbl.textContent = state.lodMode === 'auto' ? '自动距离(L0-L5)' : `锁定 LOD${state.lodMode}`;
    } else if (activeSinglePark) {
      let tier = 0;
      if (state.lodMode === 'auto') {
        const d = camState.dist;
        tier = d < 58 ? 0 : (d < 105 ? 1 : (d < 165 ? 2 : (d < 235 ? 3 : (d < 325 ? 4 : 5))));
        lodActiveLbl.textContent = `自动 → LOD${tier}`;
      } else {
        tier = Math.max(0, Math.min(5, Number(state.lodMode) || 0));
        lodActiveLbl.textContent = `锁定 LOD${tier}`;
      }
      activeSinglePark.setLodTier(tier);
    }
    updateHud();
  }

  function rebuildSinglePark(resetCam) {
    const tpl = catalog.find((c) => c.id === state.currentParkId) || catalog[0];
    if (!tpl || !state.activePoly) return;
    if (activeSinglePark) {
      singleStage.remove(activeSinglePark.group);
      activeSinglePark.dispose();
      activeSinglePark = null;
    }
    activeSinglePark = ParkLab.Engine.buildAdaptivePark(tpl, state.activePoly, parkMaterials, {
      treeStyle: 'painterly',
      season: state.season,
    });
    singleStage.add(activeSinglePark.group);
    if (resetCam) applyCamPreset();
    applyLodToCurrentView();
  }

  function selectPreset(key, triggerRebuild) {
    const pre = P.POLY_PRESETS[key] || P.POLY_PRESETS.central_oct;
    state.presetKey = key;
    state.polyScale = 1.0;
    slScale.value = '100';
    valScale.textContent = '100%';
    state.basePoly = pre.pts.map((p) => ({ x: p.x, z: p.z }));
    state.activePoly = P.scalePoly(state.basePoly, 1.0);
    polyEditor.setPoints(state.basePoly, false);
    polyPresetsEl.querySelectorAll('.chip-btn').forEach((b) => b.classList.toggle('active', b.dataset.preset === key));
    if (triggerRebuild) rebuildSinglePark(true);
  }

  // ==================== CBD INTEGRATION SCENE REBUILD ====================
  function rebuildCbdScene(resetCam) {
    if (activeCbdScene) {
      cbdStage.remove(activeCbdScene.group);
      activeCbdScene.dispose();
      activeCbdScene = null;
    }
    activeCbdScene = ParkLab.CBDIntegration.buildCBDIntegrationScene(parkMaterials, cbdMaterials, {
      mixKey: state.cbdMix,
      parkIds: state.cbdCustomIds,
      treeStyle: 'painterly',
      season: state.season,
    });
    activeCbdScene.setLightMode(state.lightMode);
    cbdStage.add(activeCbdScene.group);
    if (resetCam) applyCamPreset();
    applyLodToCurrentView();
    const st = activeCbdScene.getStats();
    cbdSlotSummaryEl.innerHTML = st.plotSummary.map((line, i) => `<div>${i + 1}. ${line}</div>`).join('');
  }

  // ==================== HUD & KPI READOUT ====================
  function updateHud() {
    if (state.viewMode === 'cbd_test' && activeCbdScene) {
      const st = activeCbdScene.getStats();
      const dropPct = st.parkLod0Tris > 0 ? ((1 - st.parkLod5Tris / st.parkLod0Tris) * 100).toFixed(1) : '0.0';
      hudName.textContent = `CBD 实景联调场景：${st.towerCount} 栋参数化摩天楼 × ${st.parkCount} 座不规则市政公园`;
      hudMetrics.textContent =
        `公园总面积 ${st.totalParkArea.toLocaleString()}㎡ | 6层树 ${st.totalTrees} 棵 + 灌木 ${st.totalShrubs} 丛 (0草地) | 穿模检测: ${st.clearanceViolations} 处`;
      kpiBox.innerHTML = `
        <div>CBD实景：<span class="hi">${st.towerCount} 栋摩天楼</span> + <span class="ok">${st.parkCount} 座任意多边形公园</span></div>
        <div>植被统计：<span class="hi">${st.totalTrees} 棵6层树</span> + <span class="ok">${st.totalShrubs} 丛实例化灌木</span>（零草叶）</div>
        <div>公园面数：L0 ${st.parkLod0Tris.toLocaleString()} → L5 ${st.parkLod5Tris.toLocaleString()} (<span class="hi">-${dropPct}%</span>)</div>
        <div>当前活跃：${st.activeParkTris.toLocaleString()} 面 · ${st.activeParkDraws} DrawCalls · 建筑穿模 <span class="hi">${st.clearanceViolations}</span></div>
      `;
      return;
    }

    if (activeSinglePark) {
      const st = activeSinglePark.getStats();
      const tL0 = st.treeTrisByLod[0] || 0;
      const tL5 = st.treeTrisByLod[5] || 0;
      const treeDrop = tL0 > 0 ? ((1 - tL5 / tL0) * 100).toFixed(1) : '0.0';
      const aL0 = st.archTrisByLod[0] || 1;
      const aL2 = st.archTrisByLod[2] || 0;
      hudName.textContent = `${st.nameZh} (${st.id}) · 面积 ${st.area}㎡ · ${st.vertexCount}顶点`;
      hudMetrics.textContent =
        `当前LOD${st.activeTreeLod}: ${st.activeTris.toLocaleString()} 面 (${st.activeDrawCalls} DrawCalls) | 树 ${st.treeCount}棵 · 灌木 ${st.shrubCount}丛 (0草地)`;
      kpiBox.innerHTML = `
        <div>地块自适应：<span class="hi">${st.area}㎡</span>（周长 ${st.perimeter}m · ${st.vertexCount} 顶点 · 零越界）</div>
        <div>6层树木LOD：<span class="hi">${st.treeCount} 棵</span> (${st.speciesCount}树种) L0 ${tL0.toLocaleString()} → L5 ${tL5.toLocaleString()} (<span class="ok">-${treeDrop}%</span>)</div>
        <div>灌木&amp;建筑：<span class="ok">${st.shrubCount} 丛灌木</span> (0草坪) · 建筑 L0 ${aL0.toLocaleString()} → L2 ${aL2.toLocaleString()} 面</div>
      `;
    }
  }

  // ==================== VIEW MODE SWITCH ====================
  function switchViewMode(mode) {
    state.viewMode = mode;
    const isCbd = mode === 'cbd_test';
    document.getElementById('btn-mode-single').classList.toggle('active', !isCbd);
    document.getElementById('btn-mode-cbd').classList.toggle('active', isCbd);
    singleStage.visible = !isCbd;
    cbdStage.visible = isCbd;
    singleControlsEl.style.display = isCbd ? 'none' : '';
    cbdControlsEl.style.display = isCbd ? '' : 'none';

    if (isCbd) {
      setShadowFrustum(260);
      if (!activeCbdScene) rebuildCbdScene(true);
      else { applyCamPreset(); applyLodToCurrentView(); }
    } else {
      setShadowFrustum(95);
      if (!activeSinglePark) rebuildSinglePark(true);
      else { applyCamPreset(); applyLodToCurrentView(); }
    }
  }

  // ==================== BUILD UI CHIPS & LISTS ====================
  // 10 Polygon Presets
  for (const [key, pre] of Object.entries(P.POLY_PRESETS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `chip-btn${key === state.presetKey ? ' active' : ''}`;
    b.dataset.preset = key;
    b.textContent = pre.name;
    b.onclick = () => selectPreset(key, true);
    polyPresetsEl.appendChild(b);
  }

  // 8 Park Categories
  for (const cat of ParkLab.CATEGORIES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `chip-btn${cat.key === state.category ? ' active' : ''}`;
    b.dataset.cat = cat.key;
    b.textContent = cat.label;
    b.onclick = () => {
      state.category = cat.key;
      catFiltersEl.querySelectorAll('.chip-btn').forEach((x) => x.classList.toggle('active', x === b));
      renderParkList();
    };
    catFiltersEl.appendChild(b);
  }

  function renderParkList() {
    const filtered = state.category === 'all' ? catalog : catalog.filter((c) => c.category === state.category);
    listCountEl.textContent = `${filtered.length} 套`;
    parkListEl.innerHTML = '';
    const catLabelMap = new Map(ParkLab.CATEGORIES.map((c) => [c.key, c.label.split(' ')[0]]));
    for (const item of filtered) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `park-item${item.id === state.currentParkId ? ' active' : ''}`;
      btn.dataset.id = item.id;
      btn.innerHTML = `
        <div class="park-item-top">
          <span class="park-item-name">${item.nameZh}</span>
          <span class="park-item-tag">${catLabelMap.get(item.category) || item.category}</span>
        </div>
        <div class="park-item-desc">${item.desc}</div>
      `;
      btn.onclick = () => {
        state.currentParkId = item.id;
        parkListEl.querySelectorAll('.park-item').forEach((el) => el.classList.toggle('active', el.dataset.id === item.id));
        rebuildSinglePark(false);
      };
      parkListEl.appendChild(btn);
    }
  }
  renderParkList();

  // CBD Mix Presets
  for (const [k, m] of Object.entries(ParkLab.CBDIntegration.CBD_PARK_MIXES)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `chip-btn${k === state.cbdMix ? ' active' : ''}`;
    b.dataset.mix = k;
    b.textContent = m.label.split(' ')[0];
    b.title = m.label;
    b.onclick = () => {
      state.cbdMix = k;
      state.cbdCustomIds = null;
      cbdMixChipsEl.querySelectorAll('.chip-btn').forEach((x) => x.classList.toggle('active', x === b));
      rebuildCbdScene(false);
    };
    cbdMixChipsEl.appendChild(b);
  }

  // ==================== EVENT BINDINGS ====================
  document.getElementById('btn-mode-single').onclick = () => switchViewMode('single');
  document.getElementById('btn-mode-cbd').onclick = () => switchViewMode('cbd_test');

  document.getElementById('btn-reset-poly').onclick = () => selectPreset(state.presetKey, true);
  slScale.addEventListener('input', () => {
    state.polyScale = Number(slScale.value) / 100;
    valScale.textContent = `${slScale.value}%`;
    if (state.basePoly) {
      state.activePoly = P.scalePoly(state.basePoly, state.polyScale);
      rebuildSinglePark(false);
    }
  });

  document.getElementById('lod-group').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-lod]');
    if (!b) return;
    state.lodMode = b.dataset.lod;
    document.querySelectorAll('#lod-group .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    applyLodToCurrentView();
  });

  document.getElementById('season-group').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-season]');
    if (!b) return;
    state.season = b.dataset.season;
    document.querySelectorAll('#season-group .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    if (state.viewMode === 'cbd_test') rebuildCbdScene(false);
    else rebuildSinglePark(false);
  });

  document.getElementById('light-group').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.light) {
      applyLightMode(b.dataset.light);
      document.querySelectorAll('#light-group [data-light]').forEach((x) => x.classList.toggle('active', x === b));
    } else if (b.id === 'btn-spin') {
      state.autoSpin = !state.autoSpin;
      b.classList.toggle('active', state.autoSpin);
    }
  });

  document.getElementById('single-cam-group').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cam]');
    if (!b) return;
    state.singleCam = b.dataset.cam;
    document.querySelectorAll('#single-cam-group .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    applyCamPreset();
  });

  document.getElementById('cbd-cam-group').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cbdcam]');
    if (!b) return;
    state.cbdCam = b.dataset.cbdcam;
    document.querySelectorAll('#cbd-cam-group .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    applyCamPreset();
    if (state.lodMode === 'auto') applyLodToCurrentView();
  });

  document.getElementById('btn-cbd-random').onclick = () => {
    const pool = catalog.slice();
    const ids = [];
    for (let i = 0; i < 5; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      ids.push(pool.splice(idx, 1)[0].id);
    }
    state.cbdCustomIds = ids;
    cbdMixChipsEl.querySelectorAll('.chip-btn').forEach((x) => x.classList.remove('active'));
    rebuildCbdScene(false);
  };

  // UI Toggle & Collapse
  const btnUi = document.getElementById('btn-toggle-ui');
  btnUi.onclick = () => {
    const hidden = document.body.classList.toggle('ui-hidden');
    btnUi.textContent = hidden ? '显示UI' : '隐藏UI';
  };
  if (qp.get('ui') === '0') {
    document.body.classList.add('ui-hidden');
    btnUi.textContent = '显示UI';
  }
  const btnCol = document.getElementById('btn-collapse-panel');
  btnCol.onclick = () => {
    const col = panelEl.classList.toggle('collapsed');
    btnCol.textContent = col ? '展开' : '收起';
  };

  // ==================== ORBIT POINTER CONTROLS (MOUSE + TOUCH) ====================
  let dragMode = 0; // 1=orbit, 2=pan
  let lastX = 0, lastY = 0, pinchDist = 0;
  const domEl = renderer.domElement;

  domEl.addEventListener('mousedown', (e) => {
    dragMode = e.button === 2 ? 2 : 1;
    lastX = e.clientX; lastY = e.clientY;
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragMode) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    if (dragMode === 1) {
      camState.yaw -= dx * 0.0065;
      camState.pitch = Math.max(0.08, Math.min(1.48, camState.pitch + dy * 0.0065));
    } else {
      const panSpd = camState.dist * 0.0014;
      const rightX = Math.cos(camState.yaw), rightZ = -Math.sin(camState.yaw);
      const fwdX = -Math.sin(camState.yaw), fwdZ = -Math.cos(camState.yaw);
      camState.targetX -= (rightX * dx - fwdX * dy) * panSpd;
      camState.targetZ -= (rightZ * dx - fwdZ * dy) * panSpd;
    }
    updateCamera();
    if (state.lodMode === 'auto') applyLodToCurrentView();
  });
  window.addEventListener('mouseup', () => { dragMode = 0; });
  domEl.addEventListener('contextmenu', (e) => e.preventDefault());
  domEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    camState.dist = Math.max(22, Math.min(820, camState.dist * (e.deltaY > 0 ? 1.09 : 0.92)));
    updateCamera();
    if (state.lodMode === 'auto') applyLodToCurrentView();
  }, { passive: false });

  domEl.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      dragMode = 1; lastX = e.touches[0].clientX; lastY = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      dragMode = 3;
      pinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    }
  }, { passive: true });
  domEl.addEventListener('touchmove', (e) => {
    if (dragMode === 1 && e.touches.length === 1) {
      const dx = e.touches[0].clientX - lastX, dy = e.touches[0].clientY - lastY;
      lastX = e.touches[0].clientX; lastY = e.touches[0].clientY;
      camState.yaw -= dx * 0.007;
      camState.pitch = Math.max(0.08, Math.min(1.48, camState.pitch + dy * 0.007));
      updateCamera();
    } else if (dragMode === 3 && e.touches.length === 2) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      if (pinchDist > 0) {
        camState.dist = Math.max(22, Math.min(820, camState.dist * (pinchDist / d)));
        updateCamera();
        if (state.lodMode === 'auto') applyLodToCurrentView();
      }
      pinchDist = d;
    }
  }, { passive: true });
  domEl.addEventListener('touchend', () => { dragMode = 0; pinchDist = 0; });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (isSnapMode) renderer.render(scene, camera);
  });

  // ==================== INITIALIZATION & RENDER LOOP ====================
  // Sync active button styles from URL params
  document.querySelectorAll('#lod-group .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.lod === state.lodMode));
  document.querySelectorAll('#season-group .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.season === state.season));
  document.querySelectorAll('#light-group [data-light]').forEach((x) => x.classList.toggle('active', x.dataset.light === state.lightMode));
  document.querySelectorAll('#cbd-cam-group .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.cbdcam === state.cbdCam));
  document.querySelectorAll('#single-cam-group .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.cam === state.singleCam));

  applyLightMode(state.lightMode);
  selectPreset(state.presetKey, false);
  switchViewMode(state.viewMode);

  let snapFrames = isSnapMode ? 3 : -1;
  (function loop() {
    if (snapFrames !== 0) requestAnimationFrame(loop);
    if (snapFrames > 0) snapFrames--;
    if (state.autoSpin) {
      camState.yaw += 0.0035;
      updateCamera();
    }
    renderer.render(scene, camera);
  })();
})();
