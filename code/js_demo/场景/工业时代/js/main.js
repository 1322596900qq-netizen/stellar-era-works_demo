// js/main.js
// Main Bootstrap for Era 2 Pure 19th-Century Industrial Metropolis Sandbox & 49-Asset Compendium
// Features:
//  - Unified Live LOD Panel (exact triangles + % retention/decimation + start altitude + one-click altitude jump buttons)
//  - Automatic camera-altitude LOD switching (0m/80m/180m/360m/750m/1800m) + manual override
//  - Adaptive high-altitude fog so 790m (LOD2) and 1875m (LOD5) views stay sharp and readable
(async function () {
  'use strict';

  const viewport = document.getElementById('viewport');
  const loadingOverlay = document.getElementById('loading-overlay');
  const loadingBar = document.getElementById('loading-bar');
  const loadingSub = document.getElementById('loading-sub');
  const kpiEl = document.getElementById('hud-kpi');
  const sandboxPresetsEl = document.getElementById('sandbox-presets');
  const sandboxPickCard = document.getElementById('sandbox-pick-card');
  const catalogDrawer = document.getElementById('catalog-drawer');

  const linColor = (hex) => new THREE.Color(hex).convertSRGBToLinear();

  // 1. WebGL Renderer (ACESFilmic + sRGB + Soft Shadows)
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  viewport.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = linColor(0xb6ccd8);
  scene.fog = new THREE.FogExp2(0xc4d4dc, 0.0016);

  // Wide far plane & distance limits to smoothly support 0m .. 1875m LOD5 altitude jumps!
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.6, 9500);
  const controller = new window.MedievalAssets.DioramaCameraController(camera, renderer.domElement);
  controller.panLimit = 220;
  controller.maxDistance = 3400;
  controller.minDistance = 5.0;

  // 2. Offline Procedural Victorian Sky PMREM IBL (Crisp Day & Warm Gaslamp Dusk)
  function buildEnv(mode) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const isDusk = mode === 'dusk';
    const domeGeo = new THREE.SphereGeometry(50, 28, 16);
    const pos = domeGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const cTop = linColor(isDusk ? 0x1b2b4a : 0x5c9ad0).multiplyScalar(isDusk ? 1.0 : 1.35);
    const cMid = linColor(isDusk ? 0x765e78 : 0xb2cfe6).multiplyScalar(isDusk ? 1.2 : 1.5);
    const cHor = linColor(isDusk ? 0xeb924c : 0xf2e8da).multiplyScalar(isDusk ? 1.9 : 1.65);
    const cGnd = linColor(isDusk ? 0x262428 : 0x6c6e64).multiplyScalar(isDusk ? 0.55 : 0.85);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const ny = pos.getY(i) / 50;
      if (ny >= 0.35) tmp.copy(cMid).lerp(cTop, (ny - 0.35) / 0.65);
      else if (ny >= 0) tmp.copy(cHor).lerp(cMid, ny / 0.35);
      else tmp.copy(cHor).lerp(cGnd, Math.min(1, -ny / 0.4));
      cols[i * 3] = tmp.r;
      cols[i * 3 + 1] = tmp.g;
      cols[i * 3 + 2] = tmp.b;
    }
    domeGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    envScene.add(new THREE.Mesh(domeGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));

    const sunDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 20),
      new THREE.MeshBasicMaterial({ color: linColor(isDusk ? 0xff9e44 : 0xfff3d8).multiplyScalar(3.2), side: THREE.DoubleSide })
    );
    sunDisc.position.set(isDusk ? -34 : 30, isDusk ? 13 : 35, 24);
    sunDisc.lookAt(0, 0, 0);
    envScene.add(sunDisc);

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    domeGeo.dispose();
    return rt;
  }

  const dayEnv = buildEnv('day');
  const duskEnv = buildEnv('dusk');
  scene.environment = dayEnv.texture;

  const hemiLight = new THREE.HemisphereLight(linColor(0xeef5fc), linColor(0x5d584e), 0.62);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(linColor(0xffeed0), 1.52);
  sunLight.position.set(82, 118, 72);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 12;
  sunLight.shadow.camera.far = 480;
  const sc = 155;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.00045;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(linColor(0x98c4eb), 0.36);
  fillLight.position.set(-76, 52, -68);
  scene.add(fillLight);

  let lightMode = 'day';
  function applyLighting(mode) {
    lightMode = mode;
    const isDusk = mode === 'dusk';
    scene.environment = isDusk ? duskEnv.texture : dayEnv.texture;
    scene.background = linColor(isDusk ? 0x303b54 : 0xb6ccd8);
    scene.fog.color.copy(linColor(isDusk ? 0x4b4c62 : 0xc4d4dc));
    sunLight.color.copy(linColor(isDusk ? 0xff9b48 : 0xffeed0));
    sunLight.intensity = isDusk ? 1.15 : 1.52;
    sunLight.position.set(isDusk ? -96 : 82, isDusk ? 42 : 118, isDusk ? 64 : 72);
    hemiLight.intensity = isDusk ? 0.38 : 0.62;
    renderer.toneMappingExposure = isDusk ? 1.08 : 1.02;

    scene.traverse((obj) => {
      if (obj.isMesh && obj.material && obj.material.userData) {
        const ud = obj.material.userData;
        if (ud.isEmissiveWindow) {
          obj.material.emissiveIntensity = isDusk ? 2.5 : (ud.baseEmissiveIntensity || 1.25);
        } else if (ud.isFire) {
          obj.material.emissiveIntensity = isDusk ? 2.9 : (ud.baseEmissiveIntensity || 1.75);
        }
      }
    });
    document.querySelectorAll('[data-light]').forEach((b) => b.classList.toggle('active', b.dataset.light === mode));
  }

  // 3. Load Manifest (Embedded Standalone or HTTP fetch)
  loadingSub.textContent = '读取时代二 49 套纯工业时代 Sculta 清单...';
  let manifest;
  if (window.__EMBEDDED_MANIFEST__) {
    manifest = window.__EMBEDDED_MANIFEST__;
  } else {
    try {
      const resp = await fetch('data/manifest_industrial_era2.json');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      manifest = await resp.json();
    } catch (err) {
      const isFileProto = window.location.protocol === 'file:';
      loadingBar.style.width = '100%';
      loadingBar.style.background = '#e05a47';
      loadingSub.innerHTML = isFileProto
        ? '<div style="text-align:center;line-height:1.7;max-width:440px;font-family:sans-serif;">' +
          '<div style="color:#f2a86b;font-weight:700;margin-bottom:6px;">浏览器安全策略拦截了 file:// 下的本地文件读取</div>' +
          '<div style="color:#d4cec3;font-size:12px;margin-bottom:12px;">双击多文件版 index.html 时，Chrome/Edge 会阻止 fetch() 读取同目录的 JSON 与 GLB 模型。<br>请直接打开已打包好的单文件离线版，或使用本地 HTTP 服务器运行。</div>' +
          '<a href="index_standalone.html" style="display:inline-block;padding:8px 16px;border-radius:8px;background:#b84a2d;color:#fff;text-decoration:none;font-weight:700;font-size:13px;">👉 点击直接打开单文件离线版 (index_standalone.html)</a>' +
          '</div>'
        : `加载清单失败: ${err.message}`;
      return;
    }
  }

  const mats = window.MedievalAssets.createMaterials();
  const sandbox = new window.IndustrialSandboxCity(scene, mats, manifest);
  const catalog = new window.IndustrialCatalogStage(scene, controller, manifest);

  await sandbox.build((done, total, name) => {
    const pct = Math.round((done / total) * 100);
    loadingBar.style.width = `${pct}%`;
    loadingSub.textContent = `加载工业时代 Sculta GLB (${done}/${total}): ${name}`;
  });

  loadingOverlay.classList.add('hidden');
  setTimeout(() => { loadingOverlay.style.display = 'none'; }, 400);

  // 4. Unified LOD Panel & Camera Altitude Auto-Linking
  let activeMode = 'sandbox';
  let activeCategory = 'all';
  let searchQuery = '';
  let lodAutoMode = true;
  let pendingLodTarget = null;
  let lodSwitching = false;

  function jumpCameraToAltitude(altM) {
    controller.autoOrbit = false;
    controller.goalTarget.set(0, 6, 0);
    // Clean isometric angle scaled smoothly for high-altitude clarity
    const pitch = altM >= 1200 ? 0.92 : (altM >= 650 ? 0.84 : (altM >= 160 ? 0.72 : 0.56));
    const dist = Math.max(12, Math.min(controller.maxDistance, (altM - controller.goalTarget.y) / Math.sin(pitch)));
    controller.goalPitch = pitch;
    controller.goalDistance = dist;
    controller.goalYaw = 0.44;
  }

  async function applyWorldLodQueued(wLod) {
    pendingLodTarget = wLod;
    if (lodSwitching) return;
    lodSwitching = true;
    try {
      while (pendingLodTarget !== null) {
        const next = pendingLodTarget;
        pendingLodTarget = null;
        await sandbox.setWorldLod(next);
        updateKPI();
      }
    } finally {
      lodSwitching = false;
    }
  }

  const lodPanel = new window.UnifiedLodPanel({
    container: document.getElementById('lod-panel-host'),
    onJumpAltitude: (altM) => {
      lodAutoMode = true;
      jumpCameraToAltitude(altM);
    },
    onManualWorldLod: (wLod) => {
      lodAutoMode = false;
      applyWorldLodQueued(wLod);
    },
    onToggleAutoMode: (isAuto) => {
      lodAutoMode = isAuto;
    },
  });

  function syncLodPanelStats() {
    const t = sandbox.getTelemetry();
    lodPanel.setStats(t.bldgLodTotals, t.treeLodTotals, t.trees);
  }
  syncLodPanelStats();

  function updateKPI() {
    if (activeMode === 'sandbox') {
      const t = sandbox.getTelemetry();
      kpiEl.innerHTML =
        `建筑实体: <b>${t.placements}</b> 座 (${t.uniqueAssets}套 · 含5座工业奇观) · 当前<b>${t.bldgLod}</b> (<b>${t.bldgTris.toLocaleString()}</b>面)<br>` +
        `tree.js 森林: <b>${t.trees}</b> 棵 · 当前<b>LOD${t.worldLod}</b> (<b>${t.treeTris.toLocaleString()}</b>面) · 时代二工人: <b>${t.workers}</b> 人`;
    } else {
      const s = manifest.summary;
      kpiEl.innerHTML =
        `全库 <b>${s.totalBuildings}</b> 套纯19世纪工业建筑、奇观与物资 (${s.totalBuildings * 3} GLB)<br>` +
        `总面数: <b>${s.lod0TotalTris.toLocaleString()}</b> (100%) → <b>${s.lod1TotalTris.toLocaleString()}</b> (${(100 - s.lod1ReductionPct).toFixed(1)}%) → <b>${s.lod2TotalTris.toLocaleString()}</b> (${(100 - s.lod2ReductionPct).toFixed(1)}%)<br>` +
        `特征节点零损保留率: <b>${s.entityRetentionPct}%</b> · 比例参照: 1.79m 工人`;
    }
  }

  function applySandboxPreset(presetId) {
    const p = window.INDUSTRIAL_SANDBOX_PRESETS.find((x) => x.id === presetId) || window.INDUSTRIAL_SANDBOX_PRESETS[0];
    document.querySelectorAll('.preset-btn').forEach((b) => b.classList.toggle('active', b.dataset.preset === p.id));
    if (p.orbit) {
      controller.autoOrbit = !controller.autoOrbit;
      return;
    }
    controller.autoOrbit = false;
    controller.goalTarget.set(p.target[0], p.target[1], p.target[2]);
    controller.goalDistance = p.dist;
    controller.goalYaw = p.yaw;
    controller.goalPitch = p.pitch;
  }

  function switchMode(mode, focusAssetId) {
    activeMode = mode;
    const isSandbox = mode === 'sandbox';
    sandbox.setVisible(isSandbox);
    catalog.setVisible(!isSandbox);

    document.getElementById('tab-sandbox').classList.toggle('active', isSandbox);
    document.getElementById('tab-catalog').classList.toggle('active', !isSandbox);
    document.getElementById('sandbox-controls').style.display = isSandbox ? 'block' : 'none';
    sandboxPresetsEl.style.display = isSandbox ? 'flex' : 'none';
    catalogDrawer.classList.toggle('visible', !isSandbox);
    sandboxPickCard.classList.remove('visible');

    sunLight.shadow.camera.left = isSandbox ? -155 : -46;
    sunLight.shadow.camera.right = isSandbox ? 155 : 46;
    sunLight.shadow.camera.top = isSandbox ? 155 : 46;
    sunLight.shadow.camera.bottom = isSandbox ? -155 : -46;
    sunLight.shadow.camera.updateProjectionMatrix();

    if (isSandbox) {
      applySandboxPreset('overview');
    } else {
      const targetId = focusAssetId || catalog.currentAsset.id;
      selectCatalogAsset(targetId, true);
    }
    updateKPI();
  }

  // 5. Populate Collapsible Bottom Preset Sheet & Mobile Pull-Up Drawer
  const presetsToggleBtn = document.createElement('button');
  presetsToggleBtn.type = 'button';
  presetsToggleBtn.className = 'bottom-sheet-handle';
  presetsToggleBtn.innerHTML = '<span class="bsh-arrow">▼</span><span class="bsh-text">收起视角</span>';
  const presetsBody = document.createElement('div');
  presetsBody.className = 'presets-body';
  sandboxPresetsEl.innerHTML = '';
  sandboxPresetsEl.appendChild(presetsToggleBtn);
  sandboxPresetsEl.appendChild(presetsBody);

  function setPresetsCollapsed(flag) {
    sandboxPresetsEl.classList.toggle('sheet-collapsed', !!flag);
    presetsToggleBtn.innerHTML = flag
      ? '<span class="bsh-arrow">▲</span><span class="bsh-text">展开视角</span>'
      : '<span class="bsh-arrow">▼</span><span class="bsh-text">收起视角</span>';
  }
  presetsToggleBtn.addEventListener('click', () => {
    setPresetsCollapsed(!sandboxPresetsEl.classList.contains('sheet-collapsed'));
  });

  window.INDUSTRIAL_SANDBOX_PRESETS.forEach((p) => {
    const btn = document.createElement('button');
    btn.className = 'btn-ghost preset-btn';
    btn.dataset.preset = p.id;
    btn.textContent = p.label;
    btn.addEventListener('click', () => applySandboxPreset(p.id));
    presetsBody.appendChild(btn);
  });

  const drawerHandleBtn = document.getElementById('btn-toggle-drawer');
  function setDrawerCollapsed(flag) {
    catalogDrawer.classList.toggle('drawer-collapsed', !!flag);
    if (drawerHandleBtn) {
      drawerHandleBtn.innerHTML = flag
        ? '<span class="bsh-arrow">▲</span><span class="bsh-text">展开列表</span>'
        : '<span class="bsh-arrow">▼</span><span class="bsh-text">收起列表</span>';
    }
  }
  if (drawerHandleBtn) {
    drawerHandleBtn.addEventListener('click', () => {
      setDrawerCollapsed(!catalogDrawer.classList.contains('drawer-collapsed'));
    });
  }

  if (window.innerWidth <= 820) {
    const hudTopEl = document.getElementById('hud-top');
    if (hudTopEl) hudTopEl.classList.add('collapsed');
    const cBtn = document.getElementById('btn-collapse-hud');
    if (cBtn) cBtn.textContent = '展开';
    setPresetsCollapsed(true);
  } else {
    setPresetsCollapsed(false);
  }

  document.querySelectorAll('[data-tstyle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-tstyle]').forEach((b) => b.classList.toggle('active', b === btn));
      sandbox.setTreeStyle(btn.dataset.tstyle);
      syncLodPanelStats();
      updateKPI();
    });
  });

  document.querySelectorAll('[data-season]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-season]').forEach((b) => b.classList.toggle('active', b === btn));
      sandbox.setTreeSeason(btn.dataset.season);
      syncLodPanelStats();
      updateKPI();
    });
  });

  document.querySelectorAll('[data-light]').forEach((btn) => {
    btn.addEventListener('click', () => applyLighting(btn.dataset.light));
  });

  document.getElementById('tab-sandbox').addEventListener('click', () => switchMode('sandbox'));
  document.getElementById('tab-catalog').addEventListener('click', () => switchMode('catalog'));
  document.getElementById('btn-collapse-hud').addEventListener('click', () => {
    const p = document.getElementById('hud-top');
    const c = p.classList.toggle('collapsed');
    document.getElementById('btn-collapse-hud').textContent = c ? '展开' : '收起';
  });

  // 6. Populate Catalog Drawer
  const catFiltersEl = document.getElementById('cat-filters');
  const assetListEl = document.getElementById('asset-list');
  const catalogInfoEl = document.getElementById('catalog-info');
  const searchInput = document.getElementById('asset-search');

  manifest.categories.forEach((c) => {
    const btn = document.createElement('button');
    btn.className = 'cat-tab' + (c.id === 'all' ? ' active' : '');
    btn.dataset.cat = c.id;
    btn.textContent = c.label;
    btn.addEventListener('click', () => {
      activeCategory = c.id;
      catFiltersEl.querySelectorAll('.cat-tab').forEach((x) => x.classList.toggle('active', x === btn));
      renderAssetList();
    });
    catFiltersEl.appendChild(btn);
  });

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    renderAssetList();
  });

  function renderAssetList() {
    assetListEl.innerHTML = '';
    const filtered = manifest.assets.filter((a) => {
      if (activeCategory !== 'all' && a.category !== activeCategory) return false;
      if (searchQuery) {
        const hay = `${a.name} ${a.en} ${a.id} ${a.techLabel} ${a.techIds.join(' ')}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      return true;
    });
    filtered.forEach((a) => {
      const btn = document.createElement('button');
      btn.className = 'asset-item' + (catalog.currentAsset && catalog.currentAsset.id === a.id ? ' active' : '');
      btn.innerHTML = `<span class="ai-name">${a.index}. ${a.name}</span><span class="ai-sub">${a.techIds.join('/')} · ${a.lod.lod0Tris}面</span>`;
      btn.addEventListener('click', () => selectCatalogAsset(a.id, true));
      assetListEl.appendChild(btn);
    });
  }

  function renderCatalogInfo(res) {
    if (!res) return;
    const { asset, dim } = res;
    const L = asset.lod;
    const r1 = (100 - L.lod1ReductionPct).toFixed(1);
    const r2 = (100 - L.lod2ReductionPct).toFixed(1);
    const roleObj = window.IndustrialWorkerHelper ? window.IndustrialWorkerHelper.getRoleById(asset.roleId) : null;
    const hooksHtml = (asset.dynamicHooks || []).map((h) => `<span class="hook-chip">⚙ ${h}</span>`).join('');
    catalogInfoEl.innerHTML = `
      <div class="info-header">
        <div class="info-title">${asset.index}. ${asset.name}</div>
        <span class="info-badge">${asset.techIds.join(' · ')}</span>
      </div>
      <div class="info-desc"><b>科技/分类：</b>${asset.techLabel}<br>${asset.desc}</div>
      <div class="info-grid">
        <div>LOD0 (0m起): <b>${L.lod0Tris}面 (100%)</b></div>
        <div>LOD1 (180m起): <b>${L.lod1Tris}面 (${r1}% / -${L.lod1ReductionPct}%)</b></div>
        <div>LOD2 (750m起): <b>${L.lod2Tris}面 (${r2}% / -${L.lod2ReductionPct}%)</b></div>
        <div>特征节点: <b>${L.entityNodes} (100%零损)</b></div>
        <div>实测尺寸: <b>${dim.x.toFixed(1)}×${dim.z.toFixed(1)}×${dim.y.toFixed(1)}m</b></div>
        <div>参照工人: <b>${roleObj ? roleObj.name : asset.roleId}</b></div>
      </div>
      <div class="hook-chips">${hooksHtml}</div>
    `;
  }

  async function selectCatalogAsset(id, reframe) {
    const res = await catalog.showAsset(id, reframe);
    if (!res) return;
    renderAssetList();
    renderCatalogInfo(res);
  }

  document.querySelectorAll('[data-clod]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      document.querySelectorAll('[data-clod]').forEach((b) => b.classList.toggle('active', b === btn));
      const res = await catalog.setLodMode(btn.dataset.clod);
      renderCatalogInfo(res);
    });
  });

  document.querySelectorAll('[data-cview]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.cview === 'orbit') {
        controller.autoOrbit = !controller.autoOrbit;
        btn.classList.toggle('active', controller.autoOrbit);
      } else {
        catalog.frameCurrent(btn.dataset.cview);
      }
    });
  });

  document.getElementById('btn-toggle-human').addEventListener('click', (e) => {
    const next = !catalog.showScaleHuman;
    catalog.setShowScaleHuman(next);
    e.currentTarget.classList.toggle('active', next);
  });
  document.getElementById('btn-toggle-grid').addEventListener('click', (e) => {
    const next = !catalog.showGrid;
    catalog.setShowGrid(next);
    e.currentTarget.classList.toggle('active', next);
  });
  document.getElementById('btn-toggle-wire').addEventListener('click', (e) => {
    const next = !catalog.showWireframe;
    catalog.setWireframe(next);
    e.currentTarget.classList.toggle('active', next);
  });

  // 7. Raycast Building Pick inside Sandbox
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downPos = { x: 0, y: 0 };
  let lastPickedAsset = null;

  renderer.domElement.addEventListener('pointerdown', (e) => {
    downPos = { x: e.clientX, y: e.clientY };
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (activeMode !== 'sandbox') return;
    if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(sandbox.pickTargets, true);
    if (hits.length > 0) {
      let obj = hits[0].object;
      let meta = obj.userData && obj.userData.sandboxMeta;
      while (!meta && obj.parent) { obj = obj.parent; meta = obj.userData && obj.userData.sandboxMeta; }
      if (meta && meta.asset) {
        lastPickedAsset = meta.asset;
        const L = meta.asset.lod;
        document.getElementById('pick-title').textContent = `${meta.asset.name} (${meta.placement.zone})`;
        document.getElementById('pick-meta').textContent = `LOD0 ${L.lod0Tris}面 → LOD1 ${L.lod1Tris}(- ${L.lod1ReductionPct}%) → LOD2 ${L.lod2Tris}(- ${L.lod2ReductionPct}%)`;
        document.getElementById('pick-desc').textContent = meta.asset.desc;
        sandboxPickCard.classList.add('visible');
      }
    } else {
      sandboxPickCard.classList.remove('visible');
    }
  });

  document.getElementById('btn-inspect-picked').addEventListener('click', () => {
    if (lastPickedAsset) switchMode('catalog', lastPickedAsset.id);
  });
  document.getElementById('btn-close-picked').addEventListener('click', () => {
    sandboxPickCard.classList.remove('visible');
  });

  // Init
  renderAssetList();
  switchMode('sandbox');
  applySandboxPreset('overview');
  controller.applyImmediate();

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Expose QA hooks
  window.__INDUSTRIAL_APP__ = {
    switchMode,
    applySandboxPreset,
    selectCatalogAsset,
    jumpCameraToAltitude,
    setWorldLod: (n) => { lodAutoMode = false; lodPanel.setAutoMode(false); return applyWorldLodQueued(n); },
    setLodMode: (m) => catalog.setLodMode(m).then(renderCatalogInfo),
    applyLighting,
    getCameraAltitude: () => camera.position.y,
    getTelemetry: () => sandbox.getTelemetry(),
    manifest,
  };

  // Animation loop with real-time altitude-driven LOD switching + adaptive fog!
  let prev = performance.now();
  let lastAutoWorldLod = sandbox.worldLod;
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    const t = now * 0.001;

    controller.update(dt);
    sandbox.update(dt, t);
    catalog.update(t);

    const altM = Math.max(0, camera.position.y);
    if (activeMode === 'sandbox') {
      // Relax fog smoothly at high altitude so 790m (LOD2) & 1875m (LOD5) views stay crystal clear!
      const baseFog = lightMode === 'dusk' ? 0.0018 : 0.0015;
      scene.fog.density = baseFog / (1 + Math.max(0, altM - 110) / 220);

      if (lodAutoMode) {
        const autoWLod = window.LOD_ALTITUDE_UTILS.altitudeToWorldLod(altM);
        if (autoWLod !== lastAutoWorldLod) {
          lastAutoWorldLod = autoWLod;
          applyWorldLodQueued(autoWLod);
        }
      } else {
        lastAutoWorldLod = sandbox.worldLod;
      }
      lodPanel.updateActiveState(altM, sandbox.worldLod);
    } else {
      scene.fog.density = 0.0009;
    }

    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
})();
