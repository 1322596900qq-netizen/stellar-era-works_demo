// js/main.js
// Main Bootstrap for Era 4 Hard-Sci-Fi Planetary Metropolis, Maglev/Plasma Pipelines, Starfleet Wargame & Quantum Products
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
  const isMobileViewport = () => window.innerWidth <= 820;

  // 1. WebGL Renderer (ACESFilmic + sRGB + Soft Shadows; mobile-safe shadow map)
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileViewport() ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  viewport.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = linColor(0x8bbad8);
  scene.fog = new THREE.FogExp2(0x9dc6e0, 0.00095);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.5, 9800);
  const controller = new window.MedievalAssets.DioramaCameraController(camera, renderer.domElement);
  controller.panLimit = 270;
  controller.maxDistance = 3600;
  controller.minDistance = 3.0;

  // 2. Anti-Black-Glass & Mirror-Chrome HDR Sky PMREM IBL (vital for Neutron-Sheath Mirror Droplet & Geodesic Glass!)
  const dayEnv = window.CBDLab.buildProceduralEnvMap(renderer, 'day');
  const duskEnv = window.CBDLab.buildProceduralEnvMap(renderer, 'dusk');
  scene.environment = dayEnv.texture;

  const hemiLight = new THREE.HemisphereLight(linColor(0xeef8ff), linColor(0x3a4d5c), 0.70);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(linColor(0xfff7ea), 1.55);
  sunLight.position.set(115, 160, 96);
  sunLight.castShadow = true;
  const shadowSize = isMobileViewport() ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 15;
  sunLight.shadow.camera.far = 580;
  const sc = 200;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.00045;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(linColor(0x7acaff), 0.46);
  fillLight.position.set(-105, 72, -92);
  scene.add(fillLight);

  function applyLighting(mode) {
    const isNight = mode === 'night';
    scene.environment = isNight ? duskEnv.texture : dayEnv.texture;
    scene.background = linColor(isNight ? 0x0b1528 : 0x8bbad8);
    scene.fog.color.copy(linColor(isNight ? 0x122038 : 0x9dc6e0));
    sunLight.color.copy(linColor(isNight ? 0x76b8ff : 0xfff7ea));
    sunLight.intensity = isNight ? 0.92 : 1.55;
    sunLight.position.set(isNight ? -115 : 115, isNight ? 68 : 160, isNight ? 84 : 96);
    hemiLight.intensity = isNight ? 0.34 : 0.70;
    renderer.toneMappingExposure = isNight ? 1.15 : 1.06;

    scene.traverse((obj) => {
      if (obj.isMesh && obj.material && obj.material.userData && obj.material.userData.isEmissiveEnergy) {
        obj.material.emissiveIntensity = isNight ? 2.35 : (obj.material.userData.baseEmissiveIntensity || 1.45);
      }
    });
    document.querySelectorAll('[data-light]').forEach((b) => b.classList.toggle('active', b.dataset.light === mode));
  }

  // 3. Load Era 4 Manifest (Embedded Offline or HTTP Fetch)
  async function loadJsonOrEmbedded(globalKey, url) {
    if (window[globalKey]) return window[globalKey];
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} (${url})`);
    return await resp.json();
  }

  let mFut50;
  try {
    loadingSub.textContent = '读取第四时代硬科幻建筑、五大奇观、星际舰队与量子产物清单...';
    mFut50 = await loadJsonOrEmbedded('__EMBEDDED_MANIFEST_FUT50__', 'data/manifest_future_50.json');
  } catch (err) {
    const isFileProto = window.location.protocol === 'file:';
    loadingBar.style.width = '100%';
    loadingBar.style.background = '#e05a47';
    loadingSub.innerHTML = isFileProto
      ? '<div style="text-align:center;line-height:1.7;max-width:460px;font-family:sans-serif;">' +
        '<div style="color:#54e2ff;font-weight:700;margin-bottom:6px;">浏览器安全策略拦截了 file:// 下的本地文件读取</div>' +
        '<div style="color:#b9cde2;font-size:12px;margin-bottom:12px;">双击多文件版 index.html 时，浏览器会阻止 fetch() 读取同目录 JSON/GLB。<br>请直接打开已打包好的单文件离线版，或使用本地 HTTP 服务器运行。</div>' +
        '<a href="index_standalone.html" style="display:inline-block;padding:8px 16px;border-radius:8px;background:#0f7ba8;color:#fff;text-decoration:none;font-weight:700;font-size:13px;">👉 点击直接打开单文件离线版 (index_standalone.html)</a>' +
        '</div>'
      : `加载清单失败: ${err.message}`;
    return;
  }

  const all50 = mFut50.assets;
  // Pool 1: Architecture, Wonders, Fusion/Dyson Industry & Maglev/Plasma Modules (29 assets)
  const catalogAssets = all50.filter((a) =>
    ['fut_wonder', 'fut_city', 'fut_industry', 'fut_pipeline'].includes(a.category)
  );

  // Pool 2: Starfleet & Planetary Wargame Units + Dyson Launch Systems & Strategic Warhead (11 assets)
  const WARGAME_EXTRA_IDS = {
    fut_em_rail_ejector: 'wg_dyson_def',
    fut_vertical_launch_silo: 'wg_dyson_def',
    fut_interstellar_logistics_tower: 'wg_dyson_def',
    res_e4_antimatter_warhead: 'wg_surface',
  };
  const wargameAssets = [];
  all50.forEach((a) => {
    if (a.category === 'fut_military') {
      const subCat = ['mil_e4_hover_railgun_tank', 'mil_e4_orbital_defense_tower'].includes(a.id)
        ? 'wg_surface'
        : 'wg_starfleet';
      wargameAssets.push(Object.assign({}, a, { wgCategory: subCat }));
    } else if (WARGAME_EXTRA_IDS[a.id]) {
      wargameAssets.push(Object.assign({}, a, { wgCategory: WARGAME_EXTRA_IDS[a.id] }));
    }
  });

  // Pool 3: 6-Color Magnetic-Confinement Plasma Conduit Rack + 14 Era 4 Sci-Fi Products (15 entries)
  const plasmaRackItem = {
    id: 'era4_plasma_rack_6',
    era: 'era4',
    category: 'fut_product',
    prodSubCat: 'pr_energy',
    source: 'plasma_rack',
    name: '🧪 六色磁约束透明等离子导管对照架',
    en: '6-Color Magnetic-Confinement Transparent Plasma Conduit Rack',
    techLabel: '四代管网 · 六种发光等离子/极低温介质',
    desc: '第四时代磁约束高硼硅真空透明导管实景对照：氦-3(冰蓝)、氘氚聚变燃料(电青)、正电子/反物质流(亮紫粉)、夸克胶子/戴森能量等离子体(金珀)、分子纳米胶体(翠银)、SF6行星温室气体(暖橙)，外箍暗色亥姆霍兹超导磁环。',
    lod: { lod0Tris: 3420, lod1Tris: 1680, lod2Tris: 960, lod1ReductionPct: 50.9, lod2ReductionPct: 71.9, entityNodes: 64, entityRetentionPct: 100.0 },
  };
  const PROD_SUBCAT = {
    res_e4_cnt_graphene: 'pr_mat',
    res_e4_polymer_composite: 'pr_mat',
    res_e4_supercond_coil: 'pr_mat',
    res_e4_quantum_chip: 'pr_mat',
    res_e4_nanobot_capsule: 'pr_mat',
    res_e4_he3_deuterium_tank: 'pr_energy',
    res_e4_antimatter_bottle: 'pr_energy',
    res_e4_strangelet_core: 'pr_energy',
    res_e4_warp_engine_core: 'pr_energy',
    res_e4_antimatter_warhead: 'pr_energy',
    res_e4_solar_sail_pack: 'pr_dyson',
    res_e4_dyson_frame_node: 'pr_dyson',
    res_e4_info_wormhole_beacon: 'pr_dyson',
    res_e4_terra_bio_seed: 'pr_dyson',
  };
  const productAssets = [
    plasmaRackItem,
    ...all50.filter((a) => a.category === 'fut_product').map((a) =>
      Object.assign({}, a, { prodSubCat: PROD_SUBCAT[a.id] || 'pr_mat' })
    ),
  ];

  // Populate 6-Color Plasma Legend Strip in HUD
  const plasmaLegendEl = document.getElementById('fluid-legend-host');
  if (plasmaLegendEl && window.ERA4_PLASMA_MEDIA) {
    plasmaLegendEl.innerHTML = Object.entries(window.ERA4_PLASMA_MEDIA).map(([, info]) => {
      return `<div class="fl-chip" title="${info.name}"><span class="fl-dot" style="background:${info.hex};color:${info.hex}"></span><span>${info.name}</span></div>`;
    }).join('');
  }

  // 4. Build Sandbox & Triple Showcase Stage
  const sandbox = new window.FutureSandboxWorld(scene, mFut50);
  const catalogStage = new window.FutureCatalogStage(scene, controller, catalogAssets, wargameAssets, productAssets);

  await sandbox.build((done, total, name) => {
    const pct = Math.round((done / total) * 100);
    loadingBar.style.width = `${pct}%`;
    loadingSub.textContent = `加载第四时代硬科幻巨构与星际舰队 GLB (${done}/${total}): ${name}`;
  });

  loadingOverlay.classList.add('hidden');
  setTimeout(() => { loadingOverlay.style.display = 'none'; }, 400);

  // 5. Unified 3-Table LOD Panel & Camera-Altitude Auto-Linking
  let activeMode = 'sandbox'; // 'sandbox' | 'catalog' | 'wargame' | 'products'
  let activeCategory = 'all';
  let searchQuery = '';
  let lodAutoMode = true;
  let pendingLodTarget = null;
  let lodSwitching = false;

  function jumpCameraToAltitude(altM) {
    controller.autoOrbit = false;
    controller.goalTarget.set(10, 10, 4);
    const pitch = altM >= 1200 ? 0.94 : (altM >= 650 ? 0.85 : (altM >= 160 ? 0.72 : 0.56));
    const dist = Math.max(14, Math.min(controller.maxDistance, (altM - controller.goalTarget.y) / Math.sin(pitch)));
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
    onJumpAltitude: (altM) => { lodAutoMode = true; jumpCameraToAltitude(altM); },
    onManualWorldLod: (wLod) => { lodAutoMode = false; applyWorldLodQueued(wLod); },
    onToggleAutoMode: (isAuto) => { lodAutoMode = isAuto; },
  });

  function syncLodPanelStats() {
    const t = sandbox.getTelemetry();
    lodPanel.setStats(t.bldgLodTotals, t.pipeResTotals, t.treeLodTotals, t.trees, t.activeItems);
  }
  syncLodPanelStats();

  function updateKPI() {
    const s = mFut50.summary;
    if (activeMode === 'sandbox') {
      const t = sandbox.getTelemetry();
      kpiEl.innerHTML =
        `科幻建筑/奇观/星舰: <b>${t.placements}</b> 座 (含5终极巨构奇观与星际舰队) · <b>${t.bldgLod}</b> (<b>${t.bldgTris.toLocaleString()}</b>面)<br>` +
        `超导磁悬浮/等离子管线: <b>${t.activeItems}</b> 件无接触悬浮产物 · 6色发光导管 · <b>${t.pipeResTris.toLocaleString()}</b>面<br>` +
        `tree.js 生态改造林: <b>${t.trees}</b> 棵 (<b>LOD${t.worldLod}</b> · ${t.treeTris.toLocaleString()}面) · 第四代公民/宇航员: <b>${t.citizens}</b> 人`;
    } else if (activeMode === 'wargame') {
      const l0 = wargameAssets.reduce((acc, a) => acc + (a.lod.lod0Tris || 0), 0);
      const l1 = wargameAssets.reduce((acc, a) => acc + (a.lod.lod1Tris || 0), 0);
      const l2 = wargameAssets.reduce((acc, a) => acc + (a.lod.lod2Tris || 0), 0);
      kpiEl.innerHTML =
        `星际兵推舰队与行星防卫展台: <b>${wargameAssets.length}</b> 套 (含双环曲率星舰、镜面水滴、护卫舰、悬浮电磁坦克)<br>` +
        `展台总面数: <b>${l0.toLocaleString()}</b> → <b>${l1.toLocaleString()}</b> → <b>${l2.toLocaleString()}</b> 面 (100%保留曲率环/轨道炮/推进环子节点)<br>` +
        `支持 <b>LOD0/1/2 三联对比</b> · 比例参照: 1.79m 第四时代宇航员/曲率舰长`;
    } else if (activeMode === 'products') {
      const pOnly = all50.filter((a) => a.category === 'fut_product');
      const l0 = pOnly.reduce((acc, a) => acc + (a.lod.lod0Tris || 0), 0);
      const l1 = pOnly.reduce((acc, a) => acc + (a.lod.lod1Tris || 0), 0);
      const l2 = pOnly.reduce((acc, a) => acc + (a.lod.lod2Tris || 0), 0);
      kpiEl.innerHTML =
        `第四时代科幻精模产物库: <b>14</b> 种高辨识度实体 + <b>6色磁约束透明等离子导管架</b><br>` +
        `产物面数: <b>${l0.toLocaleString()}</b> → <b>${l1.toLocaleString()}</b> → <b>${l2.toLocaleString()}</b> 面 (含透明悬浮反物质瓶、自悬浮超导环、量子芯片)<br>` +
        `拒绝塑料白块 · 全产物均含 <b>LOD0–LOD2</b> 三层零损抽稀`;
    } else {
      kpiEl.innerHTML =
        `第四时代全量精模库: <b>50</b> 套 Sculta 0.4.7 资产 (150 GLB · 含5大巨构奇观)<br>` +
        `全库面数: <b>${s.lod0TotalTris.toLocaleString()}</b> → <b>${s.lod1TotalTris.toLocaleString()}</b> (-${s.lod1ReductionPct}%) → <b>${s.lod2TotalTris.toLocaleString()}</b> (-${s.lod2ReductionPct}%)<br>` +
        `特征节点零损保留率: <b>${s.entityRetentionPct}%</b> · 钛白复合装甲 + 深色散热内构 + 克制能量光条`;
    }
  }

  function applySandboxPreset(presetId) {
    const p = window.FUTURE_SANDBOX_PRESETS.find((x) => x.id === presetId) || window.FUTURE_SANDBOX_PRESETS[0];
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

  // 6. Mode Switching (4 Modes: Sandbox / Architecture & Wonders 29 / Starfleet Wargame 11 / Quantum Products 15)
  const CATALOG_CATS = [
    { id: 'all',          label: `全部建筑奇观 (${catalogAssets.length})` },
    { id: 'fut_wonder',   label: '🌌 终极巨构奇观 (5)' },
    { id: 'fut_city',     label: '🏙️ 生态城与穹顶 (8)' },
    { id: 'fut_industry', label: '⚛️ 聚变与戴森工业 (10)' },
    { id: 'fut_pipeline', label: '➰ 磁浮与等离子管 (6)' },
  ];

  const WARGAME_CATS = [
    { id: 'all',          label: `全部星际兵推 (${wargameAssets.length})` },
    { id: 'wg_starfleet', label: '🚀 曲率星舰/水滴/空天舰队 (5)' },
    { id: 'wg_surface',   label: '🛡️ 悬浮电磁坦克/轨道防卫/弹头 (3)' },
    { id: 'wg_dyson_def', label: '☀️ 电磁弹射炮/火箭井/星际塔 (3)' },
  ];

  const PRODUCT_CATS = [
    { id: 'all',       label: `全部产物与导管 (${productAssets.length})` },
    { id: 'pr_energy', label: '⚛️ 反物质/氦-3/奇异子/导管 (6)' },
    { id: 'pr_mat',    label: '💎 量子芯片/常温超导/纳米 (5)' },
    { id: 'pr_dyson',  label: '☀️ 太阳帆/戴森框架/虫洞/种子 (4)' },
  ];

  const drawerTitleEl = document.getElementById('drawer-title');
  const catFiltersEl = document.getElementById('cat-filters');
  const assetListEl = document.getElementById('asset-list');
  const assetSearchEl = document.getElementById('asset-search');
  const catalogInfoEl = document.getElementById('catalog-info');

  function getPoolForMode(mode) {
    if (mode === 'products') return productAssets;
    if (mode === 'wargame') return wargameAssets;
    return catalogAssets;
  }

  function switchMode(mode, focusItemId) {
    activeMode = mode;
    const isSandbox = mode === 'sandbox';
    sandbox.setVisible(isSandbox);
    catalogStage.setVisible(!isSandbox, mode === 'products' ? 'products' : (mode === 'wargame' ? 'wargame' : 'catalog'));

    document.getElementById('tab-sandbox').classList.toggle('active', mode === 'sandbox');
    document.getElementById('tab-catalog').classList.toggle('active', mode === 'catalog');
    document.getElementById('tab-wargame').classList.toggle('active', mode === 'wargame');
    document.getElementById('tab-products').classList.toggle('active', mode === 'products');

    document.getElementById('sandbox-controls').style.display = isSandbox ? 'block' : 'none';
    sandboxPresetsEl.style.display = isSandbox ? 'flex' : 'none';
    catalogDrawer.classList.toggle('visible', !isSandbox);
    sandboxPickCard.classList.remove('visible');

    sunLight.shadow.camera.left = isSandbox ? -200 : -62;
    sunLight.shadow.camera.right = isSandbox ? 200 : 62;
    sunLight.shadow.camera.top = isSandbox ? 200 : 62;
    sunLight.shadow.camera.bottom = isSandbox ? -200 : -62;
    sunLight.shadow.camera.updateProjectionMatrix();

    if (isSandbox) {
      applySandboxPreset('overview');
    } else {
      activeCategory = 'all';
      searchQuery = '';
      assetSearchEl.value = '';
      if (mode === 'products') {
        drawerTitleEl.textContent = '第四时代量子/反物质产物与6色等离子管展台 (15)';
        assetSearchEl.placeholder = '搜索产物（如 反物质、量子芯片、超导、太阳帆、戴森、奇异子）...';
      } else if (mode === 'wargame') {
        drawerTitleEl.textContent = '星际兵推舰队 & 反重力悬浮战车展台 (11)';
        assetSearchEl.placeholder = '搜索星舰/战车（如 曲率星舰、水滴、护卫舰、悬浮坦克、粒子炮）...';
      } else {
        drawerTitleEl.textContent = '第四时代科幻建筑、聚变工业与五大奇观 (29)';
        assetSearchEl.placeholder = '搜索建筑/奇观（如 太空电梯、戴森球、拉普拉斯、伊甸星环、托卡马克）...';
      }
      renderCategoryFilters();
      renderAssetList();
      const defItem = mode === 'products'
        ? catalogStage.currentProduct
        : (mode === 'wargame' ? catalogStage.currentWargame : catalogStage.currentAsset);
      selectStageItem(focusItemId || defItem.id, true);
    }
    updateKPI();
  }

  function renderCategoryFilters() {
    const cats = activeMode === 'products' ? PRODUCT_CATS : (activeMode === 'wargame' ? WARGAME_CATS : CATALOG_CATS);
    catFiltersEl.innerHTML = '';
    cats.forEach((c) => {
      const btn = document.createElement('button');
      btn.className = `cat-tab${c.id === activeCategory ? ' active' : ''}`;
      btn.textContent = c.label;
      btn.addEventListener('click', () => {
        activeCategory = c.id;
        renderCategoryFilters();
        renderAssetList();
      });
      catFiltersEl.appendChild(btn);
    });
  }

  function renderAssetList() {
    const pool = getPoolForMode(activeMode);
    const cur = activeMode === 'products'
      ? catalogStage.currentProduct
      : (activeMode === 'wargame' ? catalogStage.currentWargame : catalogStage.currentAsset);
    const q = searchQuery.trim().toLowerCase();
    const list = pool.filter((a) => {
      if (activeCategory !== 'all') {
        const itemCat = activeMode === 'products' ? a.prodSubCat : (activeMode === 'wargame' ? a.wgCategory : a.category);
        if (itemCat !== activeCategory) return false;
      }
      if (!q) return true;
      return a.name.toLowerCase().includes(q)
        || (a.en || '').toLowerCase().includes(q)
        || a.id.toLowerCase().includes(q)
        || (a.desc || '').toLowerCase().includes(q);
    });

    assetListEl.innerHTML = '';
    list.forEach((a) => {
      const btn = document.createElement('button');
      btn.className = `asset-item${cur && cur.id === a.id ? ' active' : ''}`;
      btn.dataset.assetId = a.id;
      btn.innerHTML = `<div class="ai-name">${a.name}</div><div class="ai-sub">${a.lod.lod0Tris}→${a.lod.lod1Tris}→${a.lod.lod2Tris}面</div>`;
      btn.addEventListener('click', () => selectStageItem(a.id, true));
      assetListEl.appendChild(btn);
    });
  }

  async function selectStageItem(itemId, reframe) {
    const stMode = activeMode === 'products' ? 'products' : (activeMode === 'wargame' ? 'wargame' : 'catalog');
    const res = await catalogStage.showItem(itemId, reframe, stMode);
    if (!res) return;
    const { asset, stats, dim } = res;
    assetListEl.querySelectorAll('.asset-item').forEach((el) => {
      el.classList.toggle('active', el.dataset.assetId === asset.id);
    });

    const badge = asset.techLabel || '第四时代硬科幻';
    const hooksHtml = (asset.dynamicHooks || []).map((h) => `<span class="hook-chip">⚙ ${h}</span>`).join('');
    catalogInfoEl.innerHTML = `
      <div class="info-header">
        <div class="info-title">${asset.name}</div>
        <span class="info-badge">${badge}</span>
      </div>
      <div class="info-desc">${asset.desc || ''}</div>
      <div class="info-grid">
        <div>LOD0 精模: <b>${asset.lod.lod0Tris}</b> 面 (100%)</div>
        <div>LOD1 中模: <b>${asset.lod.lod1Tris}</b> 面 (-${asset.lod.lod1ReductionPct}%)</div>
        <div>LOD2 远模: <b>${asset.lod.lod2Tris}</b> 面 (-${asset.lod.lod2ReductionPct}%)</div>
        <div>零损保留率: <b>${asset.lod.entityRetentionPct}%</b> (${asset.lod.entityNodes}节点)</div>
        <div>当前面数: <b>${stats.tris}</b></div>
        <div>实测尺寸: <b>${dim.x.toFixed(1)}×${dim.z.toFixed(1)}×${dim.y.toFixed(1)}m</b></div>
      </div>
      ${hooksHtml ? `<div class="hook-chips">${hooksHtml}</div>` : ''}
    `;
  }

  // 7. Wire UI Events (including Mobile Collapsible Bottom Pull-Up Sheets `▼ / ▲`)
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

  window.FUTURE_SANDBOX_PRESETS.forEach((p) => {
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

  if (isMobileViewport()) {
    const hudTopEl = document.getElementById('hud-top');
    if (hudTopEl) hudTopEl.classList.add('collapsed');
    const cBtn = document.getElementById('btn-collapse-hud');
    if (cBtn) cBtn.textContent = '展开';
    setPresetsCollapsed(true);
  } else {
    setPresetsCollapsed(false);
  }

  let flowRunning = true;
  const flowBtn = document.getElementById('btn-toggle-flow');
  if (flowBtn) {
    flowBtn.addEventListener('click', () => {
      flowRunning = !flowRunning;
      sandbox.setFlowEnabled(flowRunning);
      flowBtn.classList.toggle('active', flowRunning);
      flowBtn.textContent = flowRunning ? '▶ 磁浮与巨构运行中 (点击暂停)' : '⏸ 静态展示模式 (点击运行)';
    });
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
  document.getElementById('tab-wargame').addEventListener('click', () => switchMode('wargame'));
  document.getElementById('tab-products').addEventListener('click', () => switchMode('products'));

  document.getElementById('btn-collapse-hud').addEventListener('click', () => {
    const p = document.getElementById('hud-top');
    const c = p.classList.toggle('collapsed');
    document.getElementById('btn-collapse-hud').textContent = c ? '展开' : '收起';
  });

  assetSearchEl.addEventListener('input', () => {
    searchQuery = assetSearchEl.value;
    renderAssetList();
  });

  document.querySelectorAll('[data-clod]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      document.querySelectorAll('[data-clod]').forEach((b) => b.classList.toggle('active', b === btn));
      const res = await catalogStage.setLodMode(btn.dataset.clod);
      if (res) selectStageItem(res.asset.id, btn.dataset.clod === 'compare');
    });
  });

  document.querySelectorAll('[data-cview]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.cview === 'orbit') {
        controller.autoOrbit = !controller.autoOrbit;
        btn.classList.toggle('active', controller.autoOrbit);
      } else {
        catalogStage.frameCurrent(btn.dataset.cview);
      }
    });
  });

  document.getElementById('btn-toggle-human').addEventListener('click', (e) => {
    const next = !catalogStage.showScaleHuman;
    catalogStage.setShowScaleHuman(next);
    e.currentTarget.classList.toggle('active', next);
  });
  document.getElementById('btn-toggle-grid').addEventListener('click', (e) => {
    const next = !catalogStage.showGrid;
    catalogStage.setShowGrid(next);
    e.currentTarget.classList.toggle('active', next);
  });
  document.getElementById('btn-toggle-wire').addEventListener('click', (e) => {
    const next = !catalogStage.showWireframe;
    catalogStage.setWireframe(next);
    e.currentTarget.classList.toggle('active', next);
  });

  // Sandbox Raycast Click-to-Inspect
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downPos = null;
  let pickedAsset = null;

  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (e.button === 0) downPos = { x: e.clientX, y: e.clientY };
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (e.button !== 0 || !downPos || activeMode !== 'sandbox') return;
    if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(sandbox.pickables, true);
    if (hits.length > 0 && hits[0].object.userData.pickAsset) {
      pickedAsset = hits[0].object.userData.pickAsset;
      document.getElementById('pick-title').textContent = pickedAsset.name;
      document.getElementById('pick-meta').textContent =
        `${pickedAsset.techLabel || '第四时代科幻'} | LOD0: ${pickedAsset.lod.lod0Tris} → LOD1: ${pickedAsset.lod.lod1Tris} → LOD2: ${pickedAsset.lod.lod2Tris} 面`;
      document.getElementById('pick-desc').textContent = pickedAsset.desc || '';
      sandboxPickCard.classList.add('visible');
    }
  });

  document.getElementById('btn-inspect-picked').addEventListener('click', () => {
    if (!pickedAsset) return;
    const dst = pickedAsset.category === 'fut_product'
      ? 'products'
      : (pickedAsset.category === 'fut_military' ? 'wargame' : 'catalog');
    switchMode(dst, pickedAsset.id);
  });
  document.getElementById('btn-close-picked').addEventListener('click', () => {
    sandboxPickCard.classList.remove('visible');
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  applyLighting('day');
  applySandboxPreset('overview');
  controller.applyImmediate();
  updateKPI();

  // 8. Main Animation Loop with Camera-Altitude Auto-LOD
  let lastTs = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    const timeSec = now * 0.001;

    controller.update(dt);

    if (activeMode === 'sandbox') {
      const altM = Math.max(0, camera.position.y);
      const targetFog = altM > 650 ? 0.00014 : (altM > 220 ? 0.00042 : 0.00095);
      scene.fog.density += (targetFog - scene.fog.density) * Math.min(1, dt * 6);

      if (lodAutoMode) {
        const autoLod = window.LOD_ALTITUDE_UTILS.altitudeToWorldLod(altM);
        if (autoLod !== sandbox.worldLod && pendingLodTarget !== autoLod) {
          applyWorldLodQueued(autoLod);
        }
      }
      lodPanel.updateActiveState(altM, sandbox.worldLod);
      sandbox.update(dt, timeSec);
    } else {
      scene.fog.density = 0.00022;
      catalogStage.update(timeSec);
    }

    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
})();
