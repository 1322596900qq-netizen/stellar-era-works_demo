/**
 * camera_and_gallery_v2.js
 * 严格对齐《中世纪建筑实验V1.1》的双模式交互体验：
 *  1) 城市微缩全景模式（6 机位含环绕展示 + 实时 DrawCalls/三角面统计）
 *  2) 资产图鉴模式（右侧常驻图鉴抽屉 + 分类Tab + 2列平铺清单 + LOD0/1/2实时切换 + 标尺/占地框 + 线框拓扑 + 自动旋转 + 详情面板）
 */
(function () {
  'use strict';

  const CITY_PRESETS = {
    overview: { label: '全景沙盘', target: [2, 2, -6], dist: 278, yaw: 0.14, pitch: 0.72 },
    lujiazui: { label: '陆家嘴·豫园', target: [2, 6, 12], dist: 122, yaw: 0.08, pitch: 0.50 },
    yuyuan:   { label: '豫园近景', target: [-10, 3, 56], dist: 56, yaw: 0.12, pitch: 0.56 },
    port:     { label: '集装箱码头', target: [64, 2, 72], dist: 68, yaw: -0.25, pitch: 0.52 },
    bridge:   { label: '跨江斜拉桥', target: [54, 8, -56], dist: 96, yaw: -0.58, pitch: 0.44 },
  };

  function bootApp() {
    const container = document.getElementById('viewport');
    const isStatic = window.location.search.indexOf('static=1') !== -1;

    // 1. 渲染器（对齐建设v7.1：sRGBEncoding + ACESFilmicToneMapping）
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    const isMobilePortrait = () => window.innerWidth <= 720 && window.innerHeight >= window.innerWidth;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth <= 720 ? 1.5 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // 2. 场景与双背景色（城市柔暖灰 / 图鉴检视台浅绿米调，对齐中世纪V1.1）
    const cityBgColor = window.Diorama3D.srgb(0xd8d3c8);
    const catalogBgColor = window.Diorama3D.srgb(0xc6d8b4);
    const scene = new THREE.Scene();
    scene.background = cityBgColor.clone();
    scene.fog = new THREE.Fog(cityBgColor.clone(), 340, 720);

    const camera = new THREE.PerspectiveCamera(isMobilePortrait() ? 50 : 40, window.innerWidth / window.innerHeight, 0.25, 1600);

    // 3. 标准化日光照明
    const hemi = new THREE.HemisphereLight(0xfaf8f2, 0x8fa878, 0.58);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff6e5, 0.78);
    sun.position.set(110, 185, 95);
    sun.castShadow = true;
    const shRes = window.innerWidth <= 720 ? 1024 : 2048;
    sun.shadow.mapSize.set(shRes, shRes);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 520;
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

    // 4. 构建材质库 & 20 套高精细资产目录（含 LOD0/LOD1/LOD2）
    const mats = window.Diorama3D.createMaterials();
    const catalogObj = window.Diorama3D.buildAssetCatalog();

    // 5. 城市根组
    const cityRoot = new THREE.Group();
    cityRoot.name = 'CityRoot';
    scene.add(cityRoot);

    const terrain = window.Diorama3D.buildTerrainAndWater(cityRoot, mats);
    const cityStats = window.Diorama3D.buildCityV2(cityRoot, terrain, mats, catalogObj);

    // 6. 图鉴单体检视台（对齐中世纪V1.1：浅绿底面 + 同心标尺转盘 + 网格 + 青色占地包围盒 + 坐标轴）
    const studioRoot = new THREE.Group();
    studioRoot.name = 'StudioRoot';
    studioRoot.visible = false;
    scene.add(studioRoot);

    const groundMat = new THREE.MeshStandardMaterial({
      color: window.Diorama3D.srgb(0xb8d19e),
      roughness: 0.94,
      metalness: 0.0,
    });
    const studioGround = new THREE.Mesh(new THREE.CircleGeometry(140, 64), groundMat);
    studioGround.rotation.x = -Math.PI / 2;
    studioGround.position.y = -0.04;
    studioGround.receiveShadow = true;
    studioRoot.add(studioGround);

    const discMat = new THREE.MeshStandardMaterial({
      color: window.Diorama3D.srgb(0xdce6cc),
      roughness: 0.90,
      metalness: 0.0,
    });
    const studioDisc = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.03, 0.06, 64), discMat);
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

    // 7. 相机与状态
    const camState = {
      target: new THREE.Vector3(...CITY_PRESETS.overview.target),
      dist: CITY_PRESETS.overview.dist,
      yaw: CITY_PRESETS.overview.yaw,
      pitch: CITY_PRESETS.overview.pitch,
      minDist: 20,
      maxDist: 460,
    };

    let currentMode = 'city'; // 'city' | 'catalog'
    let activeCityPreset = 'overview';
    let cityOrbit = false;
    let activeCategory = '全部';
    let currentAssetId = catalogObj.catalog[0].id;
    let currentLod = 'high'; // 'high' | 'medium' | 'low'
    let showHelpers = true;
    let wireframeOn = false;
    let catalogOrbit = false;
    let soloMesh = null;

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

    function updateHudStats() {
      const el = document.getElementById('hud-stats');
      if (!el) return;
      const calls = renderer.info.render.calls;
      const tris = renderer.info.render.triangles;
      const trisStr = tris >= 1000 ? (tris / 1000).toFixed(1) + 'k' : String(tris);
      el.textContent = 'DrawCalls: ' + calls + ' · 三角面: ' + trisStr;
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
      camState.minDist = 20;
      camState.maxDist = 460;
      updateCamera();
      document.querySelectorAll('#city-bar .hud-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.preset === key);
      });
    }

    function loadSoloAsset(assetId, lodKey, resetCamera) {
      const asset = catalogObj.byId[assetId];
      if (!asset) return;
      currentAssetId = assetId;
      if (lodKey) currentLod = lodKey;

      while (soloHolder.children.length > 0) {
        soloHolder.remove(soloHolder.children[0]);
      }
      if (boxHelper) {
        helperGroup.remove(boxHelper);
        boxHelper = null;
      }

      const lodData = (asset.lods && asset.lods[currentLod]) ? asset.lods[currentLod] : {
        geo: asset.geo, partCount: asset.partCount, triangles: 0,
      };

      const baseMat = mats[asset.matKey] || mats.cityClay;
      const soloMat = baseMat.clone();
      soloMat.wireframe = wireframeOn;
      soloMesh = new THREE.Mesh(lodData.geo, soloMat);
      soloMesh.castShadow = true;
      soloMesh.receiveShadow = true;

      // 基于精模包围盒居中接地，切换LOD时不跳动
      asset.geo.computeBoundingBox();
      const bb = asset.geo.boundingBox;
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      bb.getSize(size);
      bb.getCenter(center);

      soloMesh.position.set(-center.x, -bb.min.y, -center.z);
      soloHolder.add(soloMesh);
      if (resetCamera) soloHolder.rotation.y = 0;

      // 标尺转盘 + 青色占地包围盒（对齐中世纪V1.1）
      const footRadius = Math.max(size.x, size.z) * 0.78 + 2.2;
      const discScale = Math.max(4.0, footRadius);
      studioDisc.scale.set(discScale, 1, discScale);

      const gridScale = Math.max(0.45, discScale / 11);
      studioGrid.scale.set(gridScale, 1, gridScale);
      axesHelper.scale.setScalar(Math.max(0.6, Math.min(2.5, discScale * 0.16)));

      const worldBox = new THREE.Box3(
        new THREE.Vector3(-size.x * 0.5, 0, -size.z * 0.5),
        new THREE.Vector3(size.x * 0.5, size.y, size.z * 0.5)
      );
      boxHelper = new THREE.Box3Helper(worldBox, 0x38bdf8);
      helperGroup.add(boxHelper);
      helperGroup.visible = showHelpers;

      // 调整阴影范围保证近景锐利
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
          // 手机竖屏：模型居中，抬高视野让建筑完整显示在底部图鉴抽屉上方
          camState.target.set(0, collapsed ? size.y * 0.44 : size.y * 0.08, 0);
          camState.dist = Math.max(radius * (collapsed ? 2.9 : 3.65), 7.8);
          camState.yaw = 0.62;
          camState.pitch = 0.34;
        } else {
          // PC横屏：稍微左偏一点视角中心，为右侧常驻图鉴抽屉留出视觉空间
          camState.target.set(radius * 0.18, size.y * 0.44, 0);
          camState.dist = Math.max(radius * 2.85, 6.2);
          camState.yaw = 0.65;
          camState.pitch = 0.38;
        }
        camState.minDist = Math.max(radius * 0.85, 2.2);
        camState.maxDist = Math.max(radius * 8.5, 48);
        updateCamera();
      }

      // 更新详情卡片（完全对齐中世纪V1.1信息结构）
      const badgeLabel = currentLod === 'high' ? 'HIGH' : (currentLod === 'medium' ? 'MED' : 'LOW');
      const infoEl = document.getElementById('catalog-info');
      infoEl.innerHTML =
        '<div class="info-title"><span>' + asset.name + '</span><span class="info-badge">' + badgeLabel + '</span></div>' +
        '<div class="info-desc">' + asset.details + '</div>' +
        '<div class="info-metrics">' +
          '<div>三角面 <b>' + lodData.triangles.toLocaleString() + '</b></div>' +
          '<div>部件 <b>' + lodData.partCount + '</b></div>' +
          '<div>材质 <b>' + asset.matKey + '</b></div>' +
          '<div>占地 <b>' + asset.dims + '</b></div>' +
        '</div>' +
        '<div class="info-api">接口: <code>Diorama3D.buildAssetCatalog().byId[\'' + asset.id + '\'].lods.' + currentLod + '</code></div>';

      document.querySelectorAll('#catalog-list .cat-item').forEach(el => {
        el.classList.toggle('active', el.dataset.id === assetId);
      });
      document.querySelectorAll('[data-lod]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.lod === currentLod);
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
        btn.textContent = c + ' (' + count + ')';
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
        b.addEventListener('click', () => loadSoloAsset(a.id, currentLod, true));
        listEl.appendChild(b);
      }
    }

    function setMode(mode) {
      currentMode = mode;
      const isCatalog = mode === 'catalog';
      cityRoot.visible = !isCatalog;
      studioRoot.visible = isCatalog;

      document.querySelectorAll('.mode-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.mode === mode);
      });
      document.getElementById('city-bar').style.display = isCatalog ? 'none' : 'flex';
      document.getElementById('catalog-drawer').style.display = isCatalog ? 'flex' : 'none';

      if (isCatalog) {
        scene.background.copy(catalogBgColor);
        scene.fog.color.copy(catalogBgColor);
        scene.fog.near = 140;
        scene.fog.far = 520;
        loadSoloAsset(currentAssetId, currentLod, true);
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
        renderer.render(scene, camera);
        updateHudStats();
      }
    }

    // 8. 绑定 UI 事件
    document.querySelectorAll('.mode-btn').forEach(btn => {
      btn.addEventListener('click', () => setMode(btn.dataset.mode));
    });
    document.querySelectorAll('#city-bar .hud-btn').forEach(btn => {
      btn.addEventListener('click', () => applyCityPreset(btn.dataset.preset));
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
        if (currentMode === 'catalog') loadSoloAsset(currentAssetId, currentLod, true);
      });
    }

    // 9. 相机交互（对齐蒸汽火车v2.1 & 中世纪V1.1）
    const dom = renderer.domElement;
    dom.addEventListener('contextmenu', e => e.preventDefault());

    let dragMode = null;
    let lastX = 0, lastY = 0;

    dom.addEventListener('mousedown', e => {
      if (e.button === 2) dragMode = 'pan';
      else if (e.button === 1 || e.button === 0) dragMode = 'rot';
      lastX = e.clientX;
      lastY = e.clientY;
    });
    window.addEventListener('mouseup', () => { dragMode = null; });
    window.addEventListener('mousemove', e => {
      if (!dragMode) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      if (dragMode === 'rot') {
        camState.yaw -= dx * 0.0065;
        camState.pitch = Math.max(0.08, Math.min(1.42, camState.pitch + dy * 0.0055));
      } else if (dragMode === 'pan') {
        const panSpeed = camState.dist * 0.0014;
        const rx = Math.cos(camState.yaw), rz = -Math.sin(camState.yaw);
        const fx = -Math.sin(camState.yaw), fz = -Math.cos(camState.yaw);
        camState.target.x += (-dx * rx + dy * fx) * panSpeed;
        camState.target.z += (-dx * rz + dy * fz) * panSpeed;
      }
      updateCamera();
    });

    dom.addEventListener('wheel', e => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.1 : 0.909;
      camState.dist = Math.max(camState.minDist, Math.min(camState.maxDist, camState.dist * factor));
      updateCamera();
    }, { passive: false });

    // 移动端触控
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
        touchState.x = e.touches[0].clientX;
        touchState.y = e.touches[0].clientY;
        if (touchState.mode === 'rot') {
          camState.yaw -= dx * 0.008;
          camState.pitch = Math.max(0.08, Math.min(1.42, camState.pitch + dy * 0.006));
        } else {
          const ps = camState.dist * 0.0016;
          const rx = Math.cos(camState.yaw), rz = -Math.sin(camState.yaw);
          const fx = -Math.sin(camState.yaw), fz = -Math.cos(camState.yaw);
          camState.target.x += (-dx * rx + dy * fx) * ps;
          camState.target.z += (-dx * rz + dy * fz) * ps;
        }
        updateCamera();
      } else if (e.touches.length === 2 && touchState.mode === 'pinch') {
        const a = e.touches[0], b = e.touches[1];
        const nd = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        const na = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX);
        if (nd > 10) {
          camState.dist = Math.max(camState.minDist, Math.min(camState.maxDist, camState.dist * (touchState.dist / nd)));
        }
        camState.yaw -= (na - touchState.ang) * 0.85;
        touchState.dist = nd;
        touchState.ang = na;
        updateCamera();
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

    // 10. 初始化
    renderCatalogTabsAndList();
    setMode('city');

    // 11. 自动化验收接口（支持全页面 DOM + WebGL 截图与纯 WebGL 截图）
    window.__APP_STATS__ = {
      catalogCount: catalogObj.catalog.length,
      buildings: cityStats.buildings,
      vehicles: cityStats.vehicles,
      trees: cityStats.trees,
      containers: cityStats.containers,
    };
    window.__SHOW_CITY__ = function (key) {
      setMode('city');
      applyCityPreset(key || 'lujiazui');
      renderer.render(scene, camera);
      updateHudStats();
      return true;
    };
    window.__SHOW_CATALOG__ = function (assetId, lodKey) {
      currentAssetId = assetId || currentAssetId;
      currentLod = lodKey || 'high';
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
        }
        if (currentMode === 'catalog' && catalogOrbit) {
          soloHolder.rotation.y += dt * 0.55;
        }
        renderer.render(scene, camera);
        statAcc += dt;
        if (statAcc >= 0.4) {
          statAcc = 0;
          updateHudStats();
        }
      }
      requestAnimationFrame(animate);
    }
  }

  window.addEventListener('DOMContentLoaded', bootApp);
})();
