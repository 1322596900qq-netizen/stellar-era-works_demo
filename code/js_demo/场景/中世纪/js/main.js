// js/main.js
// Main Bootstrap for Era 1 Medieval 3D Territory Sandbox & 48-Asset Sculta Compendium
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
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  viewport.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = linColor(0xb8d4e3);
  scene.fog = new THREE.FogExp2(0xc4dce8, 0.0022);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.5, 9500);
  const controller = new window.MedievalAssets.DioramaCameraController(camera, renderer.domElement);
  controller.panLimit = 220;
  controller.maxDistance = 3400;
  controller.minDistance = 4.0;

  // 2. Offline Procedural HDR Sky PMREM Environment Map (Day & Dusk)
  function buildEnv(mode) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const isDusk = mode === 'dusk';
    const domeGeo = new THREE.SphereGeometry(50, 28, 16);
    const pos = domeGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const cTop = linColor(isDusk ? 0x20345c : 0x62aae6).multiplyScalar(isDusk ? 1.0 : 1.3);
    const cMid = linColor(isDusk ? 0x7e6d8c : 0xb8dcf6).multiplyScalar(isDusk ? 1.2 : 1.5);
    const cHor = linColor(isDusk ? 0xf5a35c : 0xf4efe4).multiplyScalar(isDusk ? 1.85 : 1.65);
    const cGnd = linColor(isDusk ? 0x2b3626 : 0x6e8c58).multiplyScalar(isDusk ? 0.55 : 0.85);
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
      new THREE.MeshBasicMaterial({ color: linColor(isDusk ? 0xffae52 : 0xfff5dc).multiplyScalar(3.0), side: THREE.DoubleSide })
    );
    sunDisc.position.set(isDusk ? -32 : 28, isDusk ? 14 : 34, 24);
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

  const hemiLight = new THREE.HemisphereLight(linColor(0xeef6ff), linColor(0x557344), 0.62);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(linColor(0xfff0d4), 1.48);
  sunLight.position.set(68, 96, 62);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 360;
  const sc = 115;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.00045;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(linColor(0x9bc8f0), 0.34);
  fillLight.position.set(-64, 48, -58);
  scene.add(fillLight);

  let lightMode = 'day';
  function applyLighting(mode) {
    lightMode = mode;
    const isDusk = mode === 'dusk';
    scene.environment = isDusk ? duskEnv.texture : dayEnv.texture;
    scene.background = linColor(isDusk ? 0x3b4861 : 0xb8d4e3);
    scene.fog.color.copy(linColor(isDusk ? 0x52576b : 0xc4dce8));
    sunLight.color.copy(linColor(isDusk ? 0xffa04a : 0xfff0d4));
    sunLight.intensity = isDusk ? 1.15 : 1.48;
    sunLight.position.set(isDusk ? -88 : 68, isDusk ? 38 : 96, isDusk ? 56 : 62);
    hemiLight.intensity = isDusk ? 0.36 : 0.62;
    renderer.toneMappingExposure = isDusk ? 1.06 : 1.0;

    // Boost warm candlelit medieval windows & forge fires during dusk!
    scene.traverse((obj) => {
      if (obj.isMesh && obj.material && obj.material.userData) {
        const ud = obj.material.userData;
        if (ud.isEmissiveWindow) {
          obj.material.emissiveIntensity = isDusk ? 2.4 : (ud.baseEmissiveIntensity || 1.15);
        } else if (ud.isFire) {
          obj.material.emissiveIntensity = isDusk ? 2.8 : (ud.baseEmissiveIntensity || 1.65);
        }
      }
    });
    document.querySelectorAll('[data-light]').forEach((b) => b.classList.toggle('active', b.dataset.light === mode));
  }

  // 3. Load Manifest & Initialize Both Modes (Supports both Embedded Standalone HTML & HTTP Server)
  loadingSub.textContent = '读取时代一 53 套 Sculta 建筑与奇观清单...';
  let manifest;
  if (window.__EMBEDDED_MANIFEST__) {
    manifest = window.__EMBEDDED_MANIFEST__;
  } else {
    try {
      const manifestResp = await fetch('data/manifest_medieval_era1.json');
      if (!manifestResp.ok) throw new Error(`HTTP ${manifestResp.status}`);
      manifest = await manifestResp.json();
    } catch (err) {
      const isFileProto = window.location.protocol === 'file:';
      loadingBar.style.width = '100%';
      loadingBar.style.background = '#e05a47';
      loadingSub.innerHTML = isFileProto
        ? '<div style="text-align:center;line-height:1.7;max-width:440px;font-family:sans-serif;">' +
          '<div style="color:#ffb07c;font-weight:700;margin-bottom:6px;">浏览器安全策略拦截了 file:// 下的本地文件读取</div>' +
          '<div style="color:#d4cec3;font-size:12px;margin-bottom:12px;">双击多文件版 index.html 时，Chrome/Edge 会阻止 fetch() 读取同目录的 JSON 与 GLB 模型。<br>请直接打开已打包好的单文件离线版，或使用本地 HTTP 服务器运行。</div>' +
          '<a href="index_standalone.html" style="display:inline-block;padding:8px 16px;border-radius:8px;background:#de6934;color:#fff;text-decoration:none;font-weight:700;font-size:13px;">👉 点击直接打开单文件离线版 (index_standalone.html)</a>' +
          '</div>'
        : `加载清单失败: ${err.message}`;
      return;
    }
  }
  const mats = window.MedievalAssets.createMaterials();

  const sandbox = new window.MedievalSandboxTown(scene, mats, manifest);
  const catalog = new window.MedievalCatalogStage(scene, controller, manifest);

  await sandbox.build((done, total, name) => {
    const pct = Math.round((done / total) * 100);
    loadingBar.style.width = `${pct}%`;
    loadingSub.textContent = `加载 Sculta GLB (${done}/${total}): ${name}`;
  });

  // Hide loader
  loadingOverlay.classList.add('hidden');
  setTimeout(() => { loadingOverlay.style.display = 'none'; }, 400);

  // 4. Mode Management & Unified Live LOD Panel ('sandbox' | 'catalog')
  let activeMode = 'sandbox';
  let activeCategory = 'all';
  let searchQuery = '';
  let lodAutoMode = true;
  let pendingLodTarget = null;
  let lodSwitching = false;

  function jumpCameraToAltitude(altM) {
    controller.autoOrbit = false;
    controller.goalTarget.set(4, 6, -12);
    const pitch = altM >= 1200 ? 0.92 : (altM >= 650 ? 0.84 : (altM >= 160 ? 0.72 : 0.58));
    const dist = Math.max(12, Math.min(controller.maxDistance, (altM - controller.goalTarget.y) / Math.sin(pitch)));
    controller.goalPitch = pitch;
    controller.goalDistance = dist;
    controller.goalYaw = 0.46;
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
        `建筑实体: <b>${t.placements}</b> 座 (${t.uniqueAssets}套 · 含5座奇观) · 当前<b>${t.bldgLod}</b> (<b>${t.bldgTris.toLocaleString()}</b>面)<br>` +
        `tree.js 森林: <b>${t.trees}</b> 棵 · 当前<b>LOD${t.worldLod}</b> (<b>${t.treeTris.toLocaleString()}</b>面) · 村民: <b>${t.villagers}</b> 人`;
    } else {
      const s = manifest.summary;
      kpiEl.innerHTML =
        `全库 <b>${s.totalBuildings}</b> 套中世纪建筑、奇观与物资 (${s.totalBuildings * 3} GLB)<br>` +
        `总面数: <b>${s.lod0TotalTris.toLocaleString()}</b> (100%) → <b>${s.lod1TotalTris.toLocaleString()}</b> (${(100 - s.lod1ReductionPct).toFixed(1)}%) → <b>${s.lod2TotalTris.toLocaleString()}</b> (${(100 - s.lod2ReductionPct).toFixed(1)}%)<br>` +
        `特征节点零损保留率: <b>${s.entityRetentionPct}%</b> · 比例参照: 1.79m 方块人`;
    }
  }

  function applySandboxPreset(presetId) {
    const p = window.MEDIEVAL_SANDBOX_PRESETS.find((x) => x.id === presetId) || window.MEDIEVAL_SANDBOX_PRESETS[0];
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

    scene.fog.density = isSandbox ? 0.0022 : 0.0012;
    sunLight.shadow.camera.left = isSandbox ? -115 : -36;
    sunLight.shadow.camera.right = isSandbox ? 115 : 36;
    sunLight.shadow.camera.top = isSandbox ? 115 : 36;
    sunLight.shadow.camera.bottom = isSandbox ? -115 : -36;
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

  window.MEDIEVAL_SANDBOX_PRESETS.forEach((p) => {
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

  // 6. Populate Catalog Drawer (Categories, Search, Asset Grid, LOD Controls)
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
    const roleObj = window.MedievalVillagerHelper ? window.MedievalVillagerHelper.getRoleById(asset.roleId) : null;
    const hooksHtml = (asset.dynamicHooks || []).map((h) => `<span class="hook-chip">⚙ ${h}</span>`).join('');
    catalogInfoEl.innerHTML = `
      <div class="info-header">
        <div class="info-title">${asset.index}. ${asset.name}</div>
        <span class="info-badge">${asset.techIds.join(' · ')}</span>
      </div>
      <div class="info-desc"><b>科技解锁：</b>${asset.techLabel}<br>${asset.desc}</div>
      <div class="info-grid">
        <div>LOD0 (0m起): <b>${L.lod0Tris}面 (100%)</b></div>
        <div>LOD1 (180m起): <b>${L.lod1Tris}面 (${r1}% / -${L.lod1ReductionPct}%)</b></div>
        <div>LOD2 (750m起): <b>${L.lod2Tris}面 (${r2}% / -${L.lod2ReductionPct}%)</b></div>
        <div>实体节点: <b>${L.entityNodes} (100%零损)</b></div>
        <div>实测尺寸: <b>${dim.x.toFixed(1)}×${dim.z.toFixed(1)}×${dim.y.toFixed(1)}m</b></div>
        <div>参照职业: <b>${roleObj ? roleObj.name : asset.roleId}</b></div>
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

  // 7. Raycast Clicking Buildings inside Sandbox Mode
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
        document.getElementById('pick-title').textContent = `${meta.asset.name} (${meta.placement.zone})`;
        document.getElementById('pick-meta').textContent = `科技: ${meta.asset.techLabel} · LOD0 ${meta.asset.lod.lod0Tris}面`;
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

  // Initialize default view
  renderAssetList();
  switchMode('sandbox');
  applySandboxPreset('overview');
  controller.applyImmediate();

  // Resize handler
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Expose quick verification hooks for automated QA
  window.__MEDIEVAL_APP__ = {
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

  // Animation loop with real-time altitude-driven LOD switching & adaptive fog!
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
      const baseFog = lightMode === 'dusk' ? 0.0022 : 0.0019;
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
      scene.fog.density = 0.0011;
    }

    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
})();
