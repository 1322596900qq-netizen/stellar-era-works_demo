/**
 * camera_and_gallery_v2.js (V3.0)
 * 三模式主控制器（完全对齐中世纪 V4.3）：
 *  1) 上海沙盘模式（实时 6 级双因子 LOD）
 *  2) 2.4km 大尺度压测场模式（2,400+ 栋现代建筑 + 6 档高度机位 + 热力诊断色）
 *  3) 资产图鉴模式（30 套资产 × 6 级 LOD 实时切换 + 压缩率统计 + 标尺/占地框 + 线框拓扑）
 */
(function () {
  'use strict';

  const CITY_PRESETS = {
    overview: { target: [2, 2, -6], dist: 278, yaw: 0.14, pitch: 0.72 },
    lujiazui: { target: [2, 6, 12], dist: 122, yaw: 0.08, pitch: 0.50 },
    yuyuan:   { target: [-10, 3, 56], dist: 56, yaw: 0.12, pitch: 0.56 },
    port:     { target: [64, 2, 72], dist: 68, yaw: -0.25, pitch: 0.52 },
    bridge:   { target: [54, 8, -56], dist: 96, yaw: -0.58, pitch: 0.44 },
  };

  // 对齐中世纪 V4.3 的 6 档高度压测机位（0-80m / 80-180m / 180-360m / 360-750m / 750-1800m / 1800m+）
  const STRESS_PRESETS = {
    s_lod0: { target: [160, 12, 160], dist: 105, yaw: 0.58, pitch: 0.36 },   // camY ~ 48m  (LOD0)
    s_lod1: { target: [120, 12, 120], dist: 245, yaw: 0.55, pitch: 0.48 },   // camY ~ 125m (LOD1)
    s_lod2: { target: [40, 12, 40],   dist: 480, yaw: 0.50, pitch: 0.58 },   // camY ~ 275m (LOD2)
    s_lod3: { target: [0, 10, 0],     dist: 920, yaw: 0.48, pitch: 0.65 },   // camY ~ 565m (LOD3)
    s_lod4: { target: [0, 10, 0],     dist: 1750, yaw: 0.45, pitch: 0.76 },  // camY ~ 1215m (LOD4)
    s_lod5: { target: [0, 10, 0],     dist: 2750, yaw: 0.42, pitch: 0.92 },  // camY ~ 2195m (LOD5 星球块)
  };

  function bootApp() {
    const container = document.getElementById('viewport');
    const isStatic = window.location.search.indexOf('static=1') !== -1;
    const isMobilePortrait = () => window.innerWidth <= 720 && window.innerHeight >= window.innerWidth;

    // 1. 渲染器（sRGBEncoding + ACESFilmicToneMapping）
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth <= 720 ? 1.5 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const cityBgColor = window.Diorama3D.srgb(0xd8d3c8);
    const stressBgColor = window.Diorama3D.srgb(0xcbd6dc);
    const catalogBgColor = window.Diorama3D.srgb(0xc6d8b4);
    const scene = new THREE.Scene();
    scene.background = cityBgColor.clone();
    scene.fog = new THREE.Fog(cityBgColor.clone(), 340, 720);

    const camera = new THREE.PerspectiveCamera(isMobilePortrait() ? 50 : 40, window.innerWidth / window.innerHeight, 0.5, 9500);

    // 2. 标准化日光照明
    const hemi = new THREE.HemisphereLight(0xfaf8f2, 0x8fa878, 0.58);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff6e5, 0.78);
    sun.position.set(110, 185, 95);
    sun.castShadow = true;
    const shRes = window.innerWidth <= 720 ? 1024 : 2048;
    sun.shadow.mapSize.set(shRes, shRes);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 650;
    const d = 175;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.00045;
    scene.add(sun);

    const fill = new THREE.DirectionalLight(0xd2e4f8, 0.28);
    fill.position.set(-120, 90, -100);
    scene.add(fill);

    // 3. 材质库（含 LOD2–LOD5 等色相无贴图纯哑光材质）& 30 套 6 级资产目录
    const mats = window.Diorama3D.createMaterials();
    const flatMats = window.Diorama3D.ModernLOD6.createFlatMaterials(mats);
    const catalogObj = window.Diorama3D.buildAssetCatalog();

    // 4. 三大场景根组：上海沙盘 / 2.4km 压测场 / 单体图鉴台
    const cityRoot = new THREE.Group();
    scene.add(cityRoot);
    const terrain = window.Diorama3D.buildTerrainAndWater(cityRoot, mats);
    const cityStats = window.Diorama3D.buildCityV2(cityRoot, terrain, mats, catalogObj, flatMats);

    const stressRoot = new THREE.Group();
    stressRoot.visible = false;
    scene.add(stressRoot);
    const stressManager = window.Diorama3D.buildMegaCityStressScene(stressRoot, mats, flatMats, catalogObj);

    const studioRoot = new THREE.Group();
    studioRoot.visible = false;
    scene.add(studioRoot);

    const studioGround = new THREE.Mesh(
      new THREE.CircleGeometry(140, 64),
      new THREE.MeshStandardMaterial({ color: window.Diorama3D.srgb(0xb8d19e), roughness: 0.94, metalness: 0.0 })
    );
    studioGround.rotation.x = -Math.PI / 2;
    studioGround.position.y = -0.04;
    studioGround.receiveShadow = true;
    studioRoot.add(studioGround);

    const studioDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1.03, 0.06, 64),
      new THREE.MeshStandardMaterial({ color: window.Diorama3D.srgb(0xdce6cc), roughness: 0.90, metalness: 0.0 })
    );
    studioDisc.position.y = -0.01;
    studioDisc.receiveShadow = true;
    studioRoot.add(studioDisc);

    const helperGroup = new THREE.Group();
    studioRoot.add(helperGroup);
    const studioGrid = new THREE.GridHelper(24, 24, 0x7e9970, 0xa8be98);
    studioGrid.position.y = 0.025;
    helperGroup.add(studioGrid);
    const axesHelper = new THREE.AxesHelper(4);
    axesHelper.position.y = 0.04;
    helperGroup.add(axesHelper);

    let boxHelper = null;
    const soloHolder = new THREE.Group();
    studioRoot.add(soloHolder);

    // 5. 状态
    const lodCfg = Object.assign({}, window.Diorama3D.ModernLOD6.DEFAULT_LOD_CFG);
    let heatMode = false;
    let currentMode = 'city'; // 'city' | 'stress' | 'catalog'
    let activeCityPreset = 'overview';
    let activeStressPreset = 's_lod0';
    let cityOrbit = false;
    let stressOrbit = false;
    let activeCategory = '全部';
    let currentAssetId = catalogObj.catalog[0].id;
    let currentLodKey = 'lod0'; // 'lod0'..'lod5'
    let showHelpers = true;
    let wireframeOn = false;
    let catalogOrbit = false;
    let soloMesh = null;

    const camState = {
      target: new THREE.Vector3(...CITY_PRESETS.overview.target),
      dist: CITY_PRESETS.overview.dist,
      yaw: CITY_PRESETS.overview.yaw,
      pitch: CITY_PRESETS.overview.pitch,
      minDist: 20,
      maxDist: 520,
    };

    function updateCamera() {
      const cp = Math.cos(camState.pitch);
      const sp = Math.sin(camState.pitch);
      const sy = Math.sin(camState.yaw);
      const cy = Math.cos(camState.yaw);
      camera.position.set(
        camState.target.x + camState.dist * cp * sy,
        camState.target.y + camState.dist * sp,
        camState.target.z + camState.dist * cp * cy
      );
      camera.lookAt(camState.target);
    }

    function refreshActiveLODs(force) {
      let counts = null;
      if (currentMode === 'city' && cityStats.lodManager) {
        counts = cityStats.lodManager.update(camera, lodCfg, heatMode, force);
      } else if (currentMode === 'stress' && stressManager) {
        counts = stressManager.update(camera, lodCfg, heatMode, force);
      }
      const distEl = document.getElementById('hud-lod-dist');
      if (distEl) {
        if (counts) {
          distEl.style.display = 'block';
          distEl.textContent =
            `L0:${counts[0]} L1:${counts[1]} L2:${counts[2]} L3:${counts[3]} L4:${counts[4]} L5:${counts[5]}`;
        } else {
          distEl.style.display = 'none';
        }
      }
    }

    function updateHudStats() {
      const el = document.getElementById('hud-stats');
      if (!el) return;
      const calls = renderer.info.render.calls;
      const tris = renderer.info.render.triangles;
      const trisStr = tris >= 1000 ? (tris / 1000).toFixed(1) + 'k' : String(tris);
      const alt = Math.max(0, Math.round(camera.position.y));
      el.textContent = `DrawCalls: ${calls} · 三角面: ${trisStr} · 高度: ${alt}m`;
    }

    function applyCityPreset(key) {
      if (key === 'orbit') {
        cityOrbit = !cityOrbit;
        document.querySelectorAll('#city-bar .hud-btn').forEach(b => {
          if (b.dataset.preset === 'orbit') b.classList.toggle('active', cityOrbit);
        });
        return;
      }
      cityOrbit = false;
      activeCityPreset = key;
      const p = CITY_PRESETS[key] || CITY_PRESETS.overview;
      camState.target.set(p.target[0], p.target[1], p.target[2]);
      camState.dist = isMobilePortrait() ? p.dist * 1.24 : p.dist;
      camState.yaw = p.yaw;
      camState.pitch = p.pitch;
      camState.minDist = 18;
      camState.maxDist = 900;
      updateCamera();
      refreshActiveLODs(true);
      renderer.render(scene, camera);
      updateHudStats();
      document.querySelectorAll('#city-bar .hud-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.preset === key);
      });
    }

    function applyStressPreset(key) {
      if (key === 's_orbit') {
        stressOrbit = !stressOrbit;
        document.querySelectorAll('#stress-bar .hud-btn').forEach(b => {
          if (b.dataset.spreset === 's_orbit') b.classList.toggle('active', stressOrbit);
        });
        return;
      }
      if (key === 's_heat') {
        setHeatMode(!heatMode);
        return;
      }
      stressOrbit = false;
      activeStressPreset = key;
      const p = STRESS_PRESETS[key] || STRESS_PRESETS.s_lod0;
      camState.target.set(p.target[0], p.target[1], p.target[2]);
      camState.dist = isMobilePortrait() ? p.dist * 1.15 : p.dist;
      camState.yaw = p.yaw;
      camState.pitch = p.pitch;
      camState.minDist = 24;
      camState.maxDist = 4200;
      updateCamera();
      refreshActiveLODs(true);
      renderer.render(scene, camera);
      updateHudStats();
      document.querySelectorAll('#stress-bar .hud-btn').forEach(b => {
        if (b.dataset.spreset !== 's_heat' && b.dataset.spreset !== 's_orbit') {
          b.classList.toggle('active', b.dataset.spreset === key);
        }
      });
    }

    function setHeatMode(val) {
      heatMode = !!val;
      const btnA = document.getElementById('btn-heat-mode');
      if (btnA) btnA.classList.toggle('active', heatMode);
      document.querySelectorAll('#stress-bar [data-spreset="s_heat"]').forEach(b => b.classList.toggle('active', heatMode));
      refreshActiveLODs(true);
      renderer.render(scene, camera);
      updateHudStats();
    }

    function loadSoloAsset(assetId, lodKey, resetCamera) {
      const asset = catalogObj.byId[assetId];
      if (!asset) return;
      currentAssetId = assetId;
      if (lodKey) currentLodKey = lodKey;

      while (soloHolder.children.length > 0) soloHolder.remove(soloHolder.children[0]);
      if (boxHelper) { helperGroup.remove(boxHelper); boxHelper = null; }

      const tier = asset.lods[currentLodKey] || asset.lods.lod0;
      const baseMat = tier.useFlatMat
        ? (flatMats[asset.matKey] || flatMats.cityClay)
        : (mats[asset.matKey] || mats.cityClay);
      const soloMat = baseMat.clone();
      soloMat.wireframe = wireframeOn;
      soloMesh = new THREE.Mesh(tier.geo, soloMat);
      soloMesh.castShadow = true;
      soloMesh.receiveShadow = true;

      asset.geo.computeBoundingBox();
      const bb = asset.geo.boundingBox;
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      bb.getSize(size);
      bb.getCenter(center);

      soloMesh.position.set(-center.x, -bb.min.y, -center.z);
      soloHolder.add(soloMesh);
      if (resetCamera) soloHolder.rotation.y = 0;

      const footRadius = Math.max(size.x, size.z) * 0.78 + 2.2;
      const discScale = Math.max(4.0, footRadius);
      studioDisc.scale.set(discScale, 1, discScale);
      studioGrid.scale.set(Math.max(0.45, discScale / 11), 1, Math.max(0.45, discScale / 11));
      axesHelper.scale.setScalar(Math.max(0.6, Math.min(2.5, discScale * 0.16)));

      const worldBox = new THREE.Box3(
        new THREE.Vector3(-size.x * 0.5, 0, -size.z * 0.5),
        new THREE.Vector3(size.x * 0.5, size.y, size.z * 0.5)
      );
      boxHelper = new THREE.Box3Helper(worldBox, 0x38bdf8);
      helperGroup.add(boxHelper);
      helperGroup.visible = showHelpers;

      const shSpan = Math.max(12, Math.max(size.x, size.y, size.z) * 1.5);
      sun.shadow.camera.left = -shSpan;
      sun.shadow.camera.right = shSpan;
      sun.shadow.camera.top = shSpan;
      sun.shadow.camera.bottom = -shSpan;
      sun.shadow.camera.updateProjectionMatrix();

      if (resetCamera !== false) {
        const radius = Math.hypot(size.x, size.y, size.z) * 0.5;
        const drawerEl = document.getElementById('catalog-drawer');
        const collapsed = drawerEl && drawerEl.classList.contains('collapsed');
        if (isMobilePortrait()) {
          camState.target.set(0, collapsed ? size.y * 0.44 : size.y * 0.08, 0);
          camState.dist = Math.max(radius * (collapsed ? 2.9 : 3.65), 7.8);
          camState.yaw = 0.62;
          camState.pitch = 0.34;
        } else {
          camState.target.set(radius * 0.18, size.y * 0.44, 0);
          camState.dist = Math.max(radius * 2.85, 6.2);
          camState.yaw = 0.65;
          camState.pitch = 0.38;
        }
        camState.minDist = Math.max(radius * 0.85, 2.2);
        camState.maxDist = Math.max(radius * 8.5, 48);
        updateCamera();
      }

      const lod0Tris = asset.lods.lod0.triangles;
      const pct = tier.ratioPct >= 10 ? Math.round(tier.ratioPct) : tier.ratioPct.toFixed(1);
      const infoEl = document.getElementById('catalog-info');
      infoEl.innerHTML =
        `<div class="info-title"><span>${asset.name}</span><span class="info-badge">${tier.name}</span></div>` +
        `<div class="info-desc">${asset.details}</div>` +
        `<div class="info-metrics">` +
          `<div>三角面 <b>${tier.triangles.toLocaleString()}</b> (${pct}%)</div>` +
          `<div>部件 <b>${tier.partCount}</b> / ${asset.partCount}</div>` +
          `<div>材质 <b>${tier.useFlatMat ? asset.matKey + '(无贴图)' : asset.matKey}</b></div>` +
          `<div>占地 <b>${asset.dims}</b></div>` +
        `</div>` +
        `<div class="info-api">接口: <code>byId['${asset.id}'].lods.${currentLodKey}</code> (LOD0=${lod0Tris}面)</div>`;

      document.querySelectorAll('#catalog-list .cat-item').forEach(el => {
        el.classList.toggle('active', el.dataset.id === assetId);
      });
      document.querySelectorAll('[data-lod]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.lod === currentLodKey);
      });

      renderer.render(scene, camera);
      updateHudStats();
    }

    function renderCatalogTabsAndList() {
      const tabsEl = document.getElementById('catalog-tabs');
      const listEl = document.getElementById('catalog-list');
      const cats = ['全部', '低密现代', '中高密现代', '道路系统', '地标与设施', '载具与植被'];

      tabsEl.innerHTML = '';
      for (const c of cats) {
        const count = c === '全部' ? catalogObj.catalog.length : catalogObj.catalog.filter(a => a.category === c).length;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tab-btn' + (c === activeCategory ? ' active' : '');
        btn.textContent = `${c} (${count})`;
        btn.addEventListener('click', () => {
          activeCategory = c;
          renderCatalogTabsAndList();
        });
        tabsEl.appendChild(btn);
      }

      const items = activeCategory === '全部'
        ? catalogObj.catalog
        : catalogObj.catalog.filter(a => a.category === activeCategory);

      listEl.innerHTML = '';
      for (const a of items) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cat-item' + (a.id === currentAssetId ? ' active' : '');
        b.dataset.id = a.id;
        b.title = a.name;
        b.textContent = a.name;
        b.addEventListener('click', () => loadSoloAsset(a.id, currentLodKey, true));
        listEl.appendChild(b);
      }
    }

    function setMode(mode) {
      currentMode = mode;
      cityRoot.visible = (mode === 'city');
      stressRoot.visible = (mode === 'stress');
      studioRoot.visible = (mode === 'catalog');

      document.querySelectorAll('.mode-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.mode === mode);
      });
      document.getElementById('city-bar').style.display = mode === 'city' ? 'flex' : 'none';
      document.getElementById('stress-bar').style.display = mode === 'stress' ? 'flex' : 'none';
      document.getElementById('catalog-drawer').style.display = mode === 'catalog' ? 'flex' : 'none';

      if (mode === 'catalog') {
        scene.background.copy(catalogBgColor);
        scene.fog.color.copy(catalogBgColor);
        scene.fog.near = 140;
        scene.fog.far = 520;
        refreshActiveLODs(true);
        loadSoloAsset(currentAssetId, currentLodKey, true);
      } else if (mode === 'stress') {
        scene.background.copy(stressBgColor);
        scene.fog.color.copy(stressBgColor);
        scene.fog.near = 1600;
        scene.fog.far = 5600;
        sun.shadow.camera.left = -420;
        sun.shadow.camera.right = 420;
        sun.shadow.camera.top = 420;
        sun.shadow.camera.bottom = -420;
        sun.shadow.camera.updateProjectionMatrix();
        applyStressPreset(activeStressPreset);
      } else {
        scene.background.copy(cityBgColor);
        scene.fog.color.copy(cityBgColor);
        scene.fog.near = 340;
        scene.fog.far = 720;
        sun.shadow.camera.left = -175;
        sun.shadow.camera.right = 175;
        sun.shadow.camera.top = 175;
        sun.shadow.camera.bottom = -175;
        sun.shadow.camera.updateProjectionMatrix();
        applyCityPreset(activeCityPreset);
      }
    }

    // 6. 绑定双因子 LOD 实时调参滑块
    function syncSlidersFromCfg() {
      ['h0', 'h1', 'h2', 'h3', 'h4'].forEach(k => {
        const sl = document.getElementById('sl-' + k);
        const vl = document.getElementById('val-' + k);
        if (sl) sl.value = lodCfg[k];
        if (vl) vl.textContent = lodCfg[k] + 'm';
      });
      const dm = document.getElementById('sl-dm');
      const vdm = document.getElementById('val-dm');
      if (dm) dm.value = lodCfg.distMul;
      if (vdm) vdm.textContent = Number(lodCfg.distMul).toFixed(1) + 'x';
    }

    ['h0', 'h1', 'h2', 'h3', 'h4'].forEach(k => {
      const sl = document.getElementById('sl-' + k);
      if (!sl) return;
      sl.addEventListener('input', () => {
        lodCfg[k] = Number(sl.value);
        document.getElementById('val-' + k).textContent = lodCfg[k] + 'm';
        refreshActiveLODs(true);
        renderer.render(scene, camera);
        updateHudStats();
      });
    });
    const slDm = document.getElementById('sl-dm');
    if (slDm) {
      slDm.addEventListener('input', () => {
        lodCfg.distMul = Number(slDm.value);
        document.getElementById('val-dm').textContent = lodCfg.distMul.toFixed(1) + 'x';
        refreshActiveLODs(true);
        renderer.render(scene, camera);
        updateHudStats();
      });
    }
    document.getElementById('btn-lod-debug').addEventListener('click', (e) => {
      const p = document.getElementById('lod-debug-panel');
      const open = p.classList.toggle('open');
      e.currentTarget.classList.toggle('active', open);
      e.currentTarget.textContent = open ? '⚙ 收起调参 ▴' : '⚙ LOD调参 ▾';
    });
    document.getElementById('btn-heat-mode').addEventListener('click', () => setHeatMode(!heatMode));
    document.getElementById('btn-lod-reset').addEventListener('click', () => {
      Object.assign(lodCfg, window.Diorama3D.ModernLOD6.DEFAULT_LOD_CFG);
      syncSlidersFromCfg();
      refreshActiveLODs(true);
      renderer.render(scene, camera);
      updateHudStats();
    });

    // 7. 绑定模式与交互事件
    document.querySelectorAll('.mode-btn').forEach(btn => {
      btn.addEventListener('click', () => setMode(btn.dataset.mode));
    });
    document.querySelectorAll('#city-bar .hud-btn').forEach(btn => {
      btn.addEventListener('click', () => applyCityPreset(btn.dataset.preset));
    });
    document.querySelectorAll('#stress-bar .hud-btn').forEach(btn => {
      btn.addEventListener('click', () => applyStressPreset(btn.dataset.spreset));
    });
    document.querySelectorAll('[data-lod]').forEach(btn => {
      btn.addEventListener('click', () => loadSoloAsset(currentAssetId, btn.dataset.lod, false));
    });
    document.getElementById('toggle-grid').addEventListener('click', (e) => {
      showHelpers = !showHelpers;
      helperGroup.visible = showHelpers;
      e.currentTarget.classList.toggle('active', showHelpers);
      if (isStatic) renderer.render(scene, camera);
    });
    document.getElementById('toggle-wireframe').addEventListener('click', (e) => {
      wireframeOn = !wireframeOn;
      if (soloMesh && soloMesh.material) soloMesh.material.wireframe = wireframeOn;
      e.currentTarget.classList.toggle('active', wireframeOn);
      if (isStatic) renderer.render(scene, camera);
    });
    document.getElementById('toggle-catalog-orbit').addEventListener('click', (e) => {
      catalogOrbit = !catalogOrbit;
      e.currentTarget.classList.toggle('active', catalogOrbit);
    });
    const collapseBtn = document.getElementById('drawer-collapse-btn');
    if (collapseBtn) {
      collapseBtn.addEventListener('click', () => {
        const drawer = document.getElementById('catalog-drawer');
        const isCol = drawer.classList.toggle('collapsed');
        collapseBtn.textContent = isCol ? '展开图鉴 ▴' : '收起面板 ▾';
        if (currentMode === 'catalog') loadSoloAsset(currentAssetId, currentLodKey, true);
      });
    }

    // 8. 键鼠与触控（对齐蒸汽火车v2.1 & 中世纪V4.3）
    const dom = renderer.domElement;
    dom.addEventListener('contextmenu', e => e.preventDefault());
    let dragMode = null, lastX = 0, lastY = 0;

    dom.addEventListener('mousedown', e => {
      if (e.button === 2) dragMode = 'pan';
      else if (e.button === 1 || e.button === 0) dragMode = 'rot';
      lastX = e.clientX; lastY = e.clientY;
    });
    window.addEventListener('mouseup', () => { dragMode = null; });
    window.addEventListener('mousemove', e => {
      if (!dragMode) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      if (dragMode === 'rot') {
        camState.yaw -= dx * 0.0065;
        camState.pitch = Math.max(0.08, Math.min(1.45, camState.pitch + dy * 0.0055));
      } else if (dragMode === 'pan') {
        const ps = camState.dist * 0.0014;
        const rx = Math.cos(camState.yaw), rz = -Math.sin(camState.yaw);
        const fx = -Math.sin(camState.yaw), fz = -Math.cos(camState.yaw);
        camState.target.x += (-dx * rx + dy * fx) * ps;
        camState.target.z += (-dx * rz + dy * fz) * ps;
      }
      updateCamera();
      refreshActiveLODs(false);
    });

    dom.addEventListener('wheel', e => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.12 : 0.892;
      camState.dist = Math.max(camState.minDist, Math.min(camState.maxDist, camState.dist * factor));
      updateCamera();
      refreshActiveLODs(false);
    }, { passive: false });

    let touchState = null;
    dom.addEventListener('touchstart', e => {
      if (e.touches.length === 1) {
        touchState = { mode: currentMode === 'catalog' ? 'rot' : 'pan', x: e.touches[0].clientX, y: e.touches[0].clientY };
      } else if (e.touches.length === 2) {
        const a = e.touches[0], b = e.touches[1];
        touchState = {
          mode: 'pinch',
          dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
          ang: Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX),
        };
      }
    }, { passive: true });
    dom.addEventListener('touchmove', e => {
      if (!touchState) return;
      if (e.touches.length === 1 && (touchState.mode === 'pan' || touchState.mode === 'rot')) {
        const dx = e.touches[0].clientX - touchState.x;
        const dy = e.touches[0].clientY - touchState.y;
        touchState.x = e.touches[0].clientX; touchState.y = e.touches[0].clientY;
        if (touchState.mode === 'rot') {
          camState.yaw -= dx * 0.008;
          camState.pitch = Math.max(0.08, Math.min(1.45, camState.pitch + dy * 0.006));
        } else {
          const ps = camState.dist * 0.0016;
          const rx = Math.cos(camState.yaw), rz = -Math.sin(camState.yaw);
          const fx = -Math.sin(camState.yaw), fz = -Math.cos(camState.yaw);
          camState.target.x += (-dx * rx + dy * fx) * ps;
          camState.target.z += (-dx * rz + dy * fz) * ps;
        }
        updateCamera();
        refreshActiveLODs(false);
      } else if (e.touches.length === 2 && touchState.mode === 'pinch') {
        const a = e.touches[0], b = e.touches[1];
        const nd = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        const na = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX);
        if (nd > 10) camState.dist = Math.max(camState.minDist, Math.min(camState.maxDist, camState.dist * (touchState.dist / nd)));
        camState.yaw -= (na - touchState.ang) * 0.85;
        touchState.dist = nd; touchState.ang = na;
        updateCamera();
        refreshActiveLODs(false);
      }
    }, { passive: true });
    dom.addEventListener('touchend', () => { touchState = null; });

    window.addEventListener('resize', () => {
      camera.fov = isMobilePortrait() ? 50 : 40;
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      if (isStatic) renderer.render(scene, camera);
    });

    // 9. 初始化
    syncSlidersFromCfg();
    renderCatalogTabsAndList();
    setMode('city');

    // 10. 自动化验收接口
    window.__APP_STATS__ = {
      catalogCount: catalogObj.catalog.length,
      cityBuildings: cityStats.buildings,
      stressBuildings: stressManager.totalCount,
      vehicles: cityStats.vehicles,
      trees: cityStats.trees,
      sampleLods: catalogObj.byId['mod_stepped_apt'].lods.levels.map(l => ({ key: l.key, tris: l.triangles, parts: l.partCount })),
    };
    window.__SHOW_CITY__ = (key) => { setMode('city'); applyCityPreset(key || 'lujiazui'); return true; };
    window.__SHOW_STRESS__ = (key, heat) => {
      heatMode = !!heat;
      setMode('stress');
      setHeatMode(heatMode);
      applyStressPreset(key || 's_lod0');
      return true;
    };
    window.__SHOW_CATALOG__ = (assetId, lodKey) => {
      currentAssetId = assetId || currentAssetId;
      currentLodKey = lodKey || 'lod0';
      setMode('catalog');
      return true;
    };

    if (!isStatic) {
      let lastT = performance.now();
      let statAcc = 0;
      function animate(now) {
        requestAnimationFrame(animate);
        const dt = Math.min(0.05, (now - lastT) * 0.001);
        lastT = now;
        if (currentMode === 'city' && cityOrbit) {
          camState.yaw += dt * 0.22;
          updateCamera();
          refreshActiveLODs(false);
        }
        if (currentMode === 'stress' && stressOrbit) {
          camState.yaw += dt * 0.16;
          updateCamera();
          refreshActiveLODs(false);
        }
        if (currentMode === 'catalog' && catalogOrbit) {
          soloHolder.rotation.y += dt * 0.55;
        }
        renderer.render(scene, camera);
        statAcc += dt;
        if (statAcc >= 0.35) {
          statAcc = 0;
          updateHudStats();
        }
      }
      requestAnimationFrame(animate);
    }
  }

  window.addEventListener('DOMContentLoaded', bootApp);
})();
