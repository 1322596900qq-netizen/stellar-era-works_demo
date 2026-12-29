// js/main.js
// Main Bootstrap for Era 3 Modern Metropolis, Captain-of-Industry Automated Pipelines & 3-Era Resource Stage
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
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  viewport.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = linColor(0xa6cae0);
  scene.fog = new THREE.FogExp2(0xb8d4e6, 0.00115);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.5, 9800);
  const controller = new window.MedievalAssets.DioramaCameraController(camera, renderer.domElement);
  controller.panLimit = 260;
  controller.maxDistance = 3600;
  controller.minDistance = 3.2;

  // 2. Anti-Black-Glass HDR Sky PMREM IBL (reuse CBDLab's calibrated procedural sky env!)
  const dayEnv = window.CBDLab.buildProceduralEnvMap(renderer, 'day');
  const duskEnv = window.CBDLab.buildProceduralEnvMap(renderer, 'dusk');
  scene.environment = dayEnv.texture;

  const cbdMats = window.CBDLab.createMaterialPalette();

  const hemiLight = new THREE.HemisphereLight(linColor(0xeef6ff), linColor(0x525a64), 0.66);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(linColor(0xfff4e0), 1.52);
  sunLight.position.set(110, 150, 92);
  sunLight.castShadow = true;
  const shadowSize = isMobileViewport() ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 15;
  sunLight.shadow.camera.far = 560;
  const sc = 195;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.00045;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(linColor(0x8bc2f0), 0.42);
  fillLight.position.set(-96, 64, -84);
  scene.add(fillLight);

  let lightMode = 'day';
  function applyLighting(mode) {
    lightMode = mode;
    const isDusk = mode === 'dusk';
    scene.environment = isDusk ? duskEnv.texture : dayEnv.texture;
    if (cbdMats && typeof cbdMats.setLightMode === 'function') {
      cbdMats.setLightMode(mode);
    }
    scene.background = linColor(isDusk ? 0x1a263e : 0xa6cae0);
    scene.fog.color.copy(linColor(isDusk ? 0x26334a : 0xb8d4e6));
    sunLight.color.copy(linColor(isDusk ? 0xff9a52 : 0xfff4e0));
    sunLight.intensity = isDusk ? 1.12 : 1.52;
    sunLight.position.set(isDusk ? -110 : 110, isDusk ? 52 : 150, isDusk ? 78 : 92);
    hemiLight.intensity = isDusk ? 0.36 : 0.66;
    renderer.toneMappingExposure = isDusk ? 1.12 : 1.04;

    scene.traverse((obj) => {
      if (obj.isMesh && obj.material && obj.material.userData && obj.material.userData.isEmissiveWindow) {
        obj.material.emissiveIntensity = isDusk ? 2.5 : (obj.material.userData.baseEmissiveIntensity || 1.25);
      }
    });
    document.querySelectorAll('[data-light]').forEach((b) => b.classList.toggle('active', b.dataset.light === mode));
  }

  // 3. Load All 4 Manifests (Embedded Offline or HTTP Fetch)
  async function loadJsonOrEmbedded(globalKey, url) {
    if (window[globalKey]) return window[globalKey];
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} (${url})`);
    return await resp.json();
  }

  let mNew31, mRes46, mReused83, mCbd50;
  try {
    loadingSub.textContent = '读取时代三现代建筑、CBD50、流水线与三代物资清单...';
    [mNew31, mRes46, mReused83, mCbd50] = await Promise.all([
      loadJsonOrEmbedded('__EMBEDDED_MANIFEST_NEW31__', 'data/manifest_modern_new31.json'),
      loadJsonOrEmbedded('__EMBEDDED_MANIFEST_RES46__', 'data/manifest_resources_3eras.json'),
      loadJsonOrEmbedded('__EMBEDDED_MANIFEST_M83__', 'data/manifest_modern83_reused.json'),
      loadJsonOrEmbedded('__EMBEDDED_MANIFEST_CBD50__', 'data/manifest_cbd50_lod.json'),
    ]);
  } catch (err) {
    const isFileProto = window.location.protocol === 'file:';
    loadingBar.style.width = '100%';
    loadingBar.style.background = '#e05a47';
    loadingSub.innerHTML = isFileProto
      ? '<div style="text-align:center;line-height:1.7;max-width:460px;font-family:sans-serif;">' +
        '<div style="color:#66d4ff;font-weight:700;margin-bottom:6px;">浏览器安全策略拦截了 file:// 下的本地文件读取</div>' +
        '<div style="color:#b8c8d8;font-size:12px;margin-bottom:12px;">双击多文件版 index.html 时，Chrome/Edge 会阻止 fetch() 读取同目录 JSON/GLB。<br>请直接打开已打包好的单文件离线版，或使用本地 HTTP 服务器运行。</div>' +
        '<a href="index_standalone.html" style="display:inline-block;padding:8px 16px;border-radius:8px;background:#1d74b8;color:#fff;text-decoration:none;font-weight:700;font-size:13px;">👉 点击直接打开单文件离线版 (index_standalone.html)</a>' +
        '</div>'
      : `加载清单失败: ${err.message}`;
    return;
  }

  // Normalize all 164 Modern Catalog entries (31 New + 50 CBD + 83 Reused M83)
  const cbdStatsMap = new Map((mCbd50.assets || []).map((a) => [a.id, a]));
  const cbdEntries = (window.CBDLab.CATALOG || []).map((def) => {
    const st = cbdStatsMap.get(def.id) || {};
    const rawLod = st.lod || { lod0Tris: 3200, lod1Tris: 1100, lod2Tris: 620, lod1ReductionPct: 65, lod2ReductionPct: 80, entityCount: 14, entityRetentionPct: 100 };
    const lod = Object.assign({}, rawLod, { entityNodes: rawLod.entityNodes || rawLod.entityCount || 12 });
    return {
      id: def.id,
      name: def.nameZh,
      en: def.refZh || def.id,
      category: 'reused_cbd50',
      techLabel: '复用 · CBD50参数化摩天楼',
      desc: (def.tags || []).join(' · ') + (def.refZh ? `（${def.refZh}）` : ''),
      roleId: 'r28_data_eng',
      source: 'cbd50',
      cbdDef: def,
      lod,
    };
  });

  const new31Entries = mNew31.assets.map((a) => Object.assign({}, a, { source: 'new31' }));
  const reused83Entries = mReused83.assets.map((a) => ({
    id: a.id,
    name: a.nameZh || a.id,
    en: a.id,
    category: 'reused_m83',
    subCategory: a.category,
    techLabel: `复用 · 现代83栋 (${a.category})`,
    desc: a.subtitleZh || '',
    roleId: 'r26_chem_op',
    files: a.files,
    lod: a.lod,
    source: 'm83',
  }));

  const allCatalogAssets = [...new31Entries, ...cbdEntries, ...reused83Entries];
  const allGlbAssetsMap = new Map([...new31Entries, ...reused83Entries, ...cbdEntries].map((a) => [a.id, a]));

  // Dedicated Wargame, HSR & Heavy Vehicle Close-Up Inspection Pool (24 high-detail models!)
  const WARGAME_CAT_MAP = {
    mil_e3_mbt_tank: 'wg_land',
    mil_e3_sph_artillery: 'wg_land',
    mil_e3_ifv_apc: 'wg_land',
    mil_e3_sam_launcher: 'wg_land',
    mil_e3_ammo_parts_pallet: 'wg_land',
    mil_e3_stealth_fighter: 'wg_air_sea',
    mil_e3_attack_heli: 'wg_air_sea',
    mil_e3_transport_aircraft: 'wg_air_sea',
    mil_e3_aegis_destroyer: 'wg_air_sea',
    mil_e3_aircraft_carrier: 'wg_air_sea',
    mil_e3_arsenal_plant: 'wg_facility',
    mil_e3_military_airbase: 'wg_facility',
    mil_e3_missile_radar_site: 'wg_facility',
    mod_hsr_fuxing_trainset: 'wg_hsr',
    mod_hsr_viaduct_module: 'wg_hsr',
    mod_hsr_terminal_station: 'wg_hsr',
    res_e3_v8_diesel_engine: 'wg_heavy',
    res_e3_hydraulic_excavator: 'wg_heavy',
    res_e3_mining_dump_truck: 'wg_heavy',
    res_e3_heavy_tbm: 'wg_heavy',
    res_e3_passenger_airliner: 'wg_heavy',
    res_e3_cargo_drone: 'wg_heavy',
    res_e3_omnic_robot: 'wg_heavy',
    res_e3_gps_satellite: 'wg_heavy',
  };
  const allWargameAssets = [];
  new31Entries.forEach((a) => {
    if (WARGAME_CAT_MAP[a.id]) {
      a.wargameCat = WARGAME_CAT_MAP[a.id];
      allWargameAssets.push(Object.assign({}, a, { category: WARGAME_CAT_MAP[a.id] }));
    }
  });
  mRes46.assets.forEach((a) => {
    if (WARGAME_CAT_MAP[a.id]) {
      allWargameAssets.push(Object.assign({}, a, {
        category: WARGAME_CAT_MAP[a.id],
        wargameCat: WARGAME_CAT_MAP[a.id],
        techLabel: '现代重工 / 航天载具精模',
        roleId: 'r37_pilot',
        source: 'new31',
      }));
    }
  });

  // Resource Stage Entries (10-Fluid Showcase Rack + 55 3-Era Resources)
  const fluidRackItem = {
    id: 'coi_fluid_rack_10',
    era: 'era3',
    category: 'era3',
    source: 'fluid_rack',
    name: '🧪 十色透明视窗流体管网对照架',
    en: '10-Color Sight-Glass Fluid Pipe Showcase Rack',
    desc: '《工业巨头》式透明视窗工业管道十色介质实景对照：原油(黑褐)、柴油(琥珀)、重油(深棕)、石脑油(浅黄)、净水(清蓝)、浓盐水(青绿)、废水(浑绿)、强酸(亮紫)、高压蒸汽(洁白)、燃料气/氯气(青碧)，支持实时流动脉冲检视。',
    lod: { lod0Tris: 4680, lod1Tris: 2420, lod2Tris: 1480, lod1ReductionPct: 48.3, lod2ReductionPct: 68.4, entityNodes: 82, entityRetentionPct: 100.0 },
  };
  const allResourceAssets = [fluidRackItem, ...mRes46.assets.map((a) => Object.assign({}, a, { source: 'resource' }))];

  // Populate 10-Fluid Legend Strip in HUD
  const fluidLegendEl = document.getElementById('fluid-legend-host');
  if (fluidLegendEl && window.COI_FLUID_MEDIA) {
    fluidLegendEl.innerHTML = Object.entries(window.COI_FLUID_MEDIA).map(([, info]) => {
      const shortName = info.name.split(' ')[0];
      return `<div class="fl-chip" title="${info.name}"><span class="fl-dot" style="background:${info.hex}"></span><span>${shortName}</span></div>`;
    }).join('');
  }

  // 4. Build Sandbox & Triple Showcase Stage
  const mats = window.MedievalAssets.createMaterials();
  const sandbox = new window.ModernSandboxCity(scene, mats, allGlbAssetsMap, mRes46, cbdMats);
  const catalogStage = new window.ModernCatalogStage(scene, controller, allCatalogAssets, allResourceAssets, cbdMats);
  catalogStage.setWargamePool(allWargameAssets);

  await sandbox.build((done, total, name) => {
    const pct = Math.round((done / total) * 100);
    loadingBar.style.width = `${pct}%`;
    loadingSub.textContent = `加载现代都会与自动化流水线 GLB (${done}/${total}): ${name}`;
  });

  loadingOverlay.classList.add('hidden');
  setTimeout(() => { loadingOverlay.style.display = 'none'; }, 400);

  // 5. Unified 3-Table LOD Panel & Altitude Auto-Linking
  let activeMode = 'sandbox'; // 'sandbox' | 'catalog' | 'resources'
  let activeCategory = 'all';
  let searchQuery = '';
  let lodAutoMode = true;
  let pendingLodTarget = null;
  let lodSwitching = false;

  function jumpCameraToAltitude(altM) {
    controller.autoOrbit = false;
    controller.goalTarget.set(20, 8, 10);
    const pitch = altM >= 1200 ? 0.94 : (altM >= 650 ? 0.85 : (altM >= 160 ? 0.72 : 0.56));
    const dist = Math.max(14, Math.min(controller.maxDistance, (altM - controller.goalTarget.y) / Math.sin(pitch)));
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
    if (activeMode === 'sandbox') {
      const t = sandbox.getTelemetry();
      kpiEl.innerHTML =
        `建筑/高铁/兵推: <b>${t.placements}</b> 座 (CBD50×${t.cbdCount} + GLB×${t.glbCount} · 含高架高铁与航母编队) · <b>${t.bldgLod}</b> (<b>${t.bldgTris.toLocaleString()}</b>面)<br>` +
        `流水线/在运精模: <b>${t.activeItems}</b> 件实体物资 · 10色视窗流体管网 · <b>${t.pipeResTris.toLocaleString()}</b>面<br>` +
        `tree.js 绿化: <b>${t.trees}</b> 棵 (<b>LOD${t.worldLod}</b> · ${t.treeTris.toLocaleString()}面) · 现代工人: <b>${t.workers}</b> 人`;
    } else if (activeMode === 'wargame') {
      const wgL0 = allWargameAssets.reduce((s, a) => s + (a.lod.lod0Tris || 0), 0);
      const wgL1 = allWargameAssets.reduce((s, a) => s + (a.lod.lod1Tris || 0), 0);
      const wgL2 = allWargameAssets.reduce((s, a) => s + (a.lod.lod2Tris || 0), 0);
      kpiEl.innerHTML =
        `陆海空军工兵推 & 现代高铁精模展台: <b>${allWargameAssets.length}</b> 套 (陆军5 · 空海5 · 设施3 · 高铁3 · 重工载具8)<br>` +
        `精模总面数: <b>${wgL0.toLocaleString()}</b> → <b>${wgL1.toLocaleString()}</b> → <b>${wgL2.toLocaleString()}</b> 面 (100%保留炮管/机翼/雷达/受电弓子节点)<br>` +
        `支持 <b>LOD0/1/2 三联并排对比</b> · 比例参照: 1.79m 现代士兵/飞行员`;
    } else if (activeMode === 'catalog') {
      const s = mNew31.summary;
      kpiEl.innerHTML =
        `现代全建筑与载具库: <b>${allCatalogAssets.length}</b> 套 (新增${mNew31.assets.length}含高铁/军工/5奇观 + 复用CBD50 + 复用现代83)<br>` +
        `新增${mNew31.assets.length}套面数: <b>${s.lod0TotalTris.toLocaleString()}</b> → <b>${s.lod1TotalTris.toLocaleString()}</b> (-${s.lod1ReductionPct}%) → <b>${s.lod2TotalTris.toLocaleString()}</b> (-${s.lod2ReductionPct}%)<br>` +
        `特征节点零损保留率: <b>${s.entityRetentionPct}%</b> · 比例参照: 1.79m 时代三工人`;
    } else {
      const s = mRes46.summary;
      kpiEl.innerHTML =
        `三时代全量精模物资库: <b>${mRes46.assets.length}</b> 种写真级实体 (中世纪16 · 工业14 · 现代25) + <b>10色流体管道架</b><br>` +
        `全库面数: <b>${s.lod0TotalTris.toLocaleString()}</b> → <b>${s.lod1TotalTris.toLocaleString()}</b> (-${s.lod1ReductionPct}%) → <b>${s.lod2TotalTris.toLocaleString()}</b> (-${s.lod2ReductionPct}%)<br>` +
        `逐项查图重做零色块 · 全物资均含 <b>LOD0–LOD2</b> 三层抽稀`;
    }
  }

  function applySandboxPreset(presetId) {
    const p = window.MODERN_SANDBOX_PRESETS.find((x) => x.id === presetId) || window.MODERN_SANDBOX_PRESETS[0];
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

  // 6. Mode Switching (4 Modes: Sandbox / Modern Catalog 180 / Wargame & HSR 24 / 3-Era Resources 55+10Fluids)
  const CATALOG_CATS = [
    { id: 'all',          label: `全部 (${allCatalogAssets.length})` },
    { id: 'mod_military', label: '🪖 陆海空军工 (13)' },
    { id: 'mod_hsr',      label: '🚄 现代高铁 (3)' },
    { id: 'mod_wonder',   label: '✨ 现代奇观 (5)' },
    { id: 'mod_coi',      label: '🏭 CoI石化/立库 (5)' },
    { id: 'pipeline',     label: '➰ 管线模块 (10)' },
    { id: 'mod_chem',     label: '⚗️ 现代化工 (4)' },
    { id: 'mod_hitech',   label: '🔋 锂电/5G/无人机 (3)' },
    { id: 'mod_energy',   label: '⚡ 清洁能源 (2)' },
    { id: 'mod_logistics',label: '🚢 集装箱港/立交 (2)' },
    { id: 'reused_cbd50', label: '🏙️ 复用CBD50 (50)' },
    { id: 'reused_m83',   label: '🏢 复用现代83 (83)' },
  ];

  const WARGAME_CATS = [
    { id: 'all',         label: `全部兵推与高铁 (${allWargameAssets.length})` },
    { id: 'wg_land',     label: '🛡️ 陆军坦克/重炮/防空 (5)' },
    { id: 'wg_air_sea',  label: '✈️ 隐身战机/航母/大驱 (5)' },
    { id: 'wg_facility', label: '🏭 兵工厂/机场/导弹井 (3)' },
    { id: 'wg_hsr',      label: '🚄 复兴号与高架高铁 (3)' },
    { id: 'wg_heavy',    label: '🚜 盾构机/矿卡/卫星/智械 (8)' },
  ];

  const RESOURCE_CATS = [
    { id: 'all',  label: `全部三代 (${allResourceAssets.length})` },
    { id: 'era1', label: '⚔️ 中世纪 (16)' },
    { id: 'era2', label: '🏭 工业时代 (14)' },
    { id: 'era3', label: '💻 现代精模与10色管道 (26)' },
  ];

  const drawerTitleEl = document.getElementById('drawer-title');
  const catFiltersEl = document.getElementById('cat-filters');
  const assetListEl = document.getElementById('asset-list');
  const assetSearchEl = document.getElementById('asset-search');
  const catalogInfoEl = document.getElementById('catalog-info');

  function getActivePoolForMode(mode) {
    if (mode === 'resources') return allResourceAssets;
    if (mode === 'wargame') return allWargameAssets;
    return allCatalogAssets;
  }

  function switchMode(mode, focusItemId) {
    activeMode = mode;
    const isSandbox = mode === 'sandbox';
    sandbox.setVisible(isSandbox);
    catalogStage.setVisible(!isSandbox, mode === 'resources' ? 'resources' : (mode === 'wargame' ? 'wargame' : 'catalog'));

    document.getElementById('tab-sandbox').classList.toggle('active', mode === 'sandbox');
    document.getElementById('tab-catalog').classList.toggle('active', mode === 'catalog');
    const wgTab = document.getElementById('tab-wargame');
    if (wgTab) wgTab.classList.toggle('active', mode === 'wargame');
    document.getElementById('tab-resources').classList.toggle('active', mode === 'resources');

    document.getElementById('sandbox-controls').style.display = isSandbox ? 'block' : 'none';
    sandboxPresetsEl.style.display = isSandbox ? 'flex' : 'none';
    catalogDrawer.classList.toggle('visible', !isSandbox);
    sandboxPickCard.classList.remove('visible');

    sunLight.shadow.camera.left = isSandbox ? -195 : -58;
    sunLight.shadow.camera.right = isSandbox ? 195 : 58;
    sunLight.shadow.camera.top = isSandbox ? 195 : 58;
    sunLight.shadow.camera.bottom = isSandbox ? -195 : -58;
    sunLight.shadow.camera.updateProjectionMatrix();

    if (isSandbox) {
      applySandboxPreset('overview');
    } else {
      activeCategory = 'all';
      searchQuery = '';
      assetSearchEl.value = '';
      if (mode === 'resources') {
        drawerTitleEl.textContent = `三时代写真级原料与产物展台 (${mRes46.assets.length}实体 + 10色流体管网)`;
        assetSearchEl.placeholder = '搜索三代物资（如 集装箱、IBC吨桶、PCB、盾构机、矿卡、刀剑）...';
      } else if (mode === 'wargame') {
        drawerTitleEl.textContent = `现代军工兵推 & 复兴号高铁精模展台 (${allWargameAssets.length}套)`;
        assetSearchEl.placeholder = '搜索装备（如 主战坦克、自行榴弹炮、隐身战机、武直、航母、复兴号）...';
      } else {
        drawerTitleEl.textContent = `时代三现代科技树 · ${allCatalogAssets.length} 套建筑、高铁、军工与奇观`;
        assetSearchEl.placeholder = '搜索建筑/奇观（如 高铁站、兵工厂、导弹井、云巅塔、炼油）...';
      }
      renderCategoryFilters();
      renderAssetList();
      const defItem = mode === 'resources'
        ? catalogStage.currentResource
        : (mode === 'wargame' ? catalogStage.currentWargame : catalogStage.currentAsset);
      selectStageItem(focusItemId || defItem.id, true);
    }
    updateKPI();
  }

  function renderCategoryFilters() {
    const cats = activeMode === 'resources' ? RESOURCE_CATS : (activeMode === 'wargame' ? WARGAME_CATS : CATALOG_CATS);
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
    const pool = getActivePoolForMode(activeMode);
    const cur = activeMode === 'resources'
      ? catalogStage.currentResource
      : (activeMode === 'wargame' ? catalogStage.currentWargame : catalogStage.currentAsset);
    const q = searchQuery.trim().toLowerCase();
    const list = pool.filter((a) => {
      if (activeCategory !== 'all' && a.category !== activeCategory) return false;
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
    const stageType = activeMode === 'resources' ? 'resources' : (activeMode === 'wargame' ? 'wargame' : 'catalog');
    const res = await catalogStage.showItem(itemId, reframe, stageType);
    if (!res) return;
    const { asset, stats, dim } = res;
    assetListEl.querySelectorAll('.asset-item').forEach((el) => {
      el.classList.toggle('active', el.dataset.assetId === asset.id);
    });

    const eraLabels = { era1: '时代一 · 中世纪', era2: '时代二 · 工业时代', era3: '时代三 · 现代' };
    const badge = asset.techLabel || eraLabels[asset.era] || '时代三现代';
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

  // 7. Wire All UI Events (including Collapsible Bottom Preset Sheet & Mobile Pull-Up Drawer)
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

  window.MODERN_SANDBOX_PRESETS.forEach((p) => {
    const btn = document.createElement('button');
    btn.className = 'btn-ghost preset-btn';
    btn.dataset.preset = p.id;
    btn.textContent = p.label;
    btn.addEventListener('click', () => applySandboxPreset(p.id));
    presetsBody.appendChild(btn);
  });

  // Mobile Collapsible Catalog / Resource Bottom Drawer Handle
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

  // Default collapse top HUD & bottom sheets on narrow mobile screens for unobstructed 3D review!
  if (isMobileViewport()) {
    const hudTopEl = document.getElementById('hud-top');
    if (hudTopEl) hudTopEl.classList.add('collapsed');
    const cBtn = document.getElementById('btn-collapse-hud');
    if (cBtn) cBtn.textContent = '展开';
    setPresetsCollapsed(true);
  } else {
    setPresetsCollapsed(false);
  }

  // Live Pipeline Flow Toggle (Static Showcase vs Running Conveyors & Flowing Sight-Glass Pipes!)
  let flowRunning = true;
  const flowBtn = document.getElementById('btn-toggle-flow');
  if (flowBtn) {
    flowBtn.addEventListener('click', () => {
      flowRunning = !flowRunning;
      sandbox.setFlowEnabled(flowRunning);
      flowBtn.classList.toggle('active', flowRunning);
      flowBtn.textContent = flowRunning ? '▶ 流水线运行中 (点击暂停)' : '⏸ 静态展示模式 (点击运行)';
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
  const tabWgBtn = document.getElementById('tab-wargame');
  if (tabWgBtn) tabWgBtn.addEventListener('click', () => switchMode('wargame'));
  document.getElementById('tab-resources').addEventListener('click', () => switchMode('resources'));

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
        `${pickedAsset.techLabel || '现代建筑'} | LOD0: ${pickedAsset.lod.lod0Tris} → LOD1: ${pickedAsset.lod.lod1Tris} → LOD2: ${pickedAsset.lod.lod2Tris} 面`;
      document.getElementById('pick-desc').textContent = pickedAsset.desc || '';
      sandboxPickCard.classList.add('visible');
    }
  });

  document.getElementById('btn-inspect-picked').addEventListener('click', () => {
    if (pickedAsset) {
      const dstMode = WARGAME_CAT_MAP[pickedAsset.id] ? 'wargame' : 'catalog';
      switchMode(dstMode, pickedAsset.id);
    }
  });
  document.getElementById('btn-close-picked').addEventListener('click', () => {
    sandboxPickCard.classList.remove('visible');
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Initial View
  applyLighting('day');
  applySandboxPreset('overview');
  controller.applyImmediate();
  updateKPI();

  // 8. Main Animation Loop with Camera-Altitude Auto-LOD & Adaptive High-Altitude Fog
  let lastTs = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    const timeSec = now * 0.001;

    controller.update(dt);

    if (activeMode === 'sandbox') {
      const altM = Math.max(0, camera.position.y);
      const targetFog = altM > 650 ? 0.00016 : (altM > 220 ? 0.00048 : 0.00110);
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
      scene.fog.density = 0.00025;
      catalogStage.update(timeSec);
    }

    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
})();
