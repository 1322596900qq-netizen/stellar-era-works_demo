// main.js (V1.1)
// Dual-mode application:
// 1. Town Diorama Mode (城镇微缩全景) — upgraded V1.1 buildings + @casmo/tree.js ported trees
// 2. Asset Compendium Mode (建筑与资产图鉴) — inspect all 21 assets individually with LOD0/1/2 detail control

(function () {
  const A = window.MedievalAssets;
  const container = document.getElementById('viewport');

  // 1. Renderer calibrated for warm matte sRGB look
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  // 2. Scene & Atmospheric Sky/Fog
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9ec796);
  scene.fog = new THREE.FogExp2(0xa5cb9c, 0.0042);

  // 3. Camera
  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.3, 420);
  const controller = new A.DioramaCameraController(camera, renderer.domElement);
  controller.setPreset('overview');
  controller.applyImmediate();

  // 4. Lighting (warm late-afternoon sun + cool teal sky bounce)
  const hemiLight = new THREE.HemisphereLight(0xc2e2ff, 0x2f5426, 0.44);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffe8c2, 1.72);
  sunLight.position.set(42, 36, 22);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 160;
  const d = 54;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(0x5a90b8, 0.24);
  fillLight.position.set(-34, 24, -28);
  scene.add(fillLight);

  // 5. Shared Materials
  const mats = A.createMaterials();

  // 6. Town Diorama Group
  const townRoot = new THREE.Group();
  townRoot.name = 'town_diorama_root';
  scene.add(townRoot);

  const { envGroup, figuresGroup, treeJSGroup, legacyTreesGroup } = A.createEnvironment(mats, { detail: 'high' });
  townRoot.add(envGroup);

  const castle = A.createCastleComplex(mats, { detail: 'high' });
  castle.position.set(-14.5, 0, 5.5);
  castle.rotation.y = 0.12;
  townRoot.add(castle);

  const trebuchet = A.createTrebuchet(mats, { detail: 'high' });
  trebuchet.position.set(1.8, 0, 12.2);
  trebuchet.rotation.y = -0.75;
  townRoot.add(trebuchet);

  const fountain = A.createStoneFountain(mats, { detail: 'high' });
  fountain.position.set(-3.2, 0, 18.2);
  townRoot.add(fountain);

  // Village well & market stalls on central plaza
  const well = A.createStoneWell(mats, { detail: 'high' });
  well.position.set(4.5, 0, 5.2);
  townRoot.add(well);

  const stall1 = A.createMarketStall(mats, { color: 'red', detail: 'high' });
  stall1.position.set(2.2, 0, -2.5);
  stall1.rotation.y = 0.65;
  townRoot.add(stall1);

  const stall2 = A.createMarketStall(mats, { color: 'blue', detail: 'high' });
  stall2.position.set(6.5, 0, 1.5);
  stall2.rotation.y = -0.45;
  townRoot.add(stall2);

  // Hero North Gatehouse + Close-Up House
  const northGate = A.createPalisadeGatehouse(mats, { towerScale: 0.92, detail: 'high' });
  northGate.position.set(22.5, 0, -23.5);
  northGate.rotation.y = -0.18;
  townRoot.add(northGate);

  const heroHouse = A.createHalfTimberHouse(mats, {
    width: 4.5, length: 7.4, dormers: 2, dormerSide: 1, chimneys: 2, hasAwning: true, hasBarrels: true, scale: 0.96, detail: 'high',
  });
  heroHouse.position.set(15.2, 0, -18.2);
  heroHouse.rotation.y = 0.16;
  townRoot.add(heroHouse);

  const nwHouses = [
    { x: -1.8, z: -8.5, rot: 0.72, w: 4.1, l: 5.8, dormers: 1, ch: 1 },
    { x: 2.8, z: -12.6, rot: 0.72, w: 4.2, l: 6.0, dormers: 1, ch: 1 },
    { x: 7.4, z: -16.8, rot: 0.72, w: 4.3, l: 6.2, dormers: 2, ch: 1 },
  ];
  nwHouses.forEach((h) => {
    const mesh = A.createHalfTimberHouse(mats, { width: h.w, length: h.l, dormers: h.dormers, chimneys: h.ch, hasBarrels: true, scale: 0.92, detail: 'high' });
    mesh.position.set(h.x, 0, h.z);
    mesh.rotation.y = h.rot;
    townRoot.add(mesh);
  });

  // Lone rural thatch cottage in NW paddock
  const nwCottage = A.createCottage(mats, { roofStyle: 'thatch', scale: 0.96, detail: 'high' });
  nwCottage.position.set(-17.5, 0, -20.5);
  nwCottage.rotation.y = 0.35;
  townRoot.add(nwCottage);

  // Tall merchant townhouse near castle plaza
  const merchantHouse = A.createMerchantTownhouse(mats, { scale: 0.92, detail: 'high' });
  merchantHouse.position.set(-9.6, 0, -11.0);
  merchantHouse.rotation.y = 0.18;
  townRoot.add(merchantHouse);

  const eastHouses = [
    { x: 22.8, z: -12.0, rot: -0.25, w: 4.4, l: 6.6, dormers: 2, ch: 1, awning: true, yard: false },
    { x: 25.5, z: -3.2, rot: -0.35, w: 4.2, l: 5.8, dormers: 1, ch: 1, awning: false, yard: true },
    { x: 18.8, z: 4.5, rot: -0.45, w: 4.3, l: 6.4, dormers: 2, ch: 1, awning: true, yard: true },
    { x: 14.5, z: 12.2, rot: -0.52, w: 4.2, l: 6.0, dormers: 1, ch: 1, awning: false, yard: true },
    { x: 10.8, z: 19.5, rot: -0.55, w: 4.4, l: 6.2, dormers: 2, ch: 1, awning: false, yard: true },
  ];
  eastHouses.forEach((h) => {
    const mesh = A.createHalfTimberHouse(mats, {
      width: h.w, length: h.l, dormers: h.dormers, chimneys: h.ch, hasAwning: h.awning, hasCourtyard: h.yard, hasBarrels: true, scale: 0.94, detail: 'high',
    });
    mesh.position.set(h.x, 0, h.z);
    mesh.rotation.y = h.rot;
    townRoot.add(mesh);
  });

  const swGate = A.createPalisadeGatehouse(mats, { towerScale: 0.85, detail: 'high' });
  swGate.position.set(-14.5, 0, 20.5);
  swGate.rotation.y = 0.25;
  townRoot.add(swGate);

  const palisadeLines = [
    [-26.5, 16.5, -26.5, -24.5],
    [-26.5, -24.5, 18.2, -24.5],
    [26.8, -23.0, 38.5, -20.0],
    [-26.5, 16.5, -18.5, 19.5],
    [-10.2, 21.5, -5.5, 22.8],
    [12.0, 34.0, 32.0, 38.0],
  ];
  palisadeLines.forEach(([x1, z1, x2, z2], idx) => {
    townRoot.add(A.createPalisadeSegment(mats, x1, z1, x2, z2, 600 + idx * 17, 'high'));
  });

  // 7. Asset Compendium Stage
  const catalogStage = new A.AssetCatalogStage(scene, mats, controller);

  // 8. Town Smoke / Flame / Flag animations
  const smokeMat = new THREE.MeshStandardMaterial({
    color: 0xe6e4de, transparent: true, opacity: 0.48, roughness: 1.0, depthWrite: false,
  });
  const smokeGeo = new THREE.DodecahedronGeometry(0.42, 0);
  const smokeParticles = [];
  const flames = [];
  const flags = [];

  townRoot.updateMatrixWorld(true);
  townRoot.traverse((obj) => {
    if (obj.userData.isSmokeEmitter) {
      const worldPos = new THREE.Vector3();
      obj.getWorldPosition(worldPos);
      for (let i = 0; i < 3; i++) {
        const puff = new THREE.Mesh(smokeGeo, smokeMat.clone());
        townRoot.add(puff);
        smokeParticles.push({ mesh: puff, origin: worldPos.clone(), phase: i / 3 + Math.random() * 0.3 });
      }
    }
    if (obj.userData.isFlame) flames.push(obj);
    if (obj.userData.isFlag) flags.push(obj);
  });

  // 9. Mode Switching & UI Wiring
  let currentMode = 'town'; // 'town' | 'catalog'
  let activeCategory = 'all';

  const hudStats = document.getElementById('hud-stats');
  const townBar = document.getElementById('town-bar');
  const catalogDrawer = document.getElementById('catalog-drawer');
  const catalogList = document.getElementById('catalog-list');
  const catalogTabs = document.getElementById('catalog-tabs');
  const detailInfo = document.getElementById('catalog-info');
  const treeSeedRow = document.getElementById('tree-seed-row');
  const modeBtns = document.querySelectorAll('[data-mode]');
  const presetBtns = document.querySelectorAll('[data-preset]');
  const lodBtns = document.querySelectorAll('[data-lod]');

  function renderCatalogInfo(entry, stats) {
    if (!detailInfo || !entry || !stats) return;
    detailInfo.innerHTML = `
      <div class="info-title">${entry.name} <span class="info-badge">${catalogStage.detail.toUpperCase()}</span></div>
      <div class="info-desc">${entry.desc}</div>
      <div class="info-metrics">
        <span>三角面 <b>${stats.triangles.toLocaleString()}</b></span>
        <span>网格 <b>${stats.meshes}</b></span>
        <span>材质 <b>${stats.materials}</b></span>
        <span>占地 <b>${stats.width}×${stats.depth}×${stats.height}m</b></span>
      </div>
      <div class="info-api">接口: <code>MedievalAssets.${entry.api}</code></div>
    `;
    if (treeSeedRow) {
      treeSeedRow.style.display = entry.isTree ? 'flex' : 'none';
    }
  }

  function renderCatalogList() {
    if (!catalogList) return;
    catalogList.innerHTML = '';
    const filtered = activeCategory === 'all'
      ? catalogStage.entries
      : catalogStage.entries.filter((e) => e.category === activeCategory);

    filtered.forEach((entry) => {
      const btn = document.createElement('button');
      btn.className = 'cat-item' + (entry.id === catalogStage.currentId ? ' active' : '');
      btn.textContent = entry.name;
      btn.addEventListener('click', () => {
        const res = catalogStage.showAsset(entry.id, true);
        renderCatalogInfo(res.entry, res.stats);
        renderCatalogList();
      });
      catalogList.appendChild(btn);
    });
  }

  function initCatalogUI() {
    if (catalogTabs) {
      A.CATALOG_CATEGORIES.forEach((cat) => {
        const b = document.createElement('button');
        b.className = 'tab-btn' + (cat.id === activeCategory ? ' active' : '');
        b.textContent = cat.label;
        b.addEventListener('click', () => {
          activeCategory = cat.id;
          catalogTabs.querySelectorAll('.tab-btn').forEach((el) => el.classList.remove('active'));
          b.classList.add('active');
          renderCatalogList();
        });
        catalogTabs.appendChild(b);
      });
    }
    renderCatalogList();
  }

  function setMode(mode) {
    currentMode = mode;
    const isCatalog = mode === 'catalog';
    townRoot.visible = !isCatalog;
    catalogStage.setVisible(isCatalog);

    if (townBar) townBar.style.display = isCatalog ? 'none' : 'flex';
    if (catalogDrawer) catalogDrawer.style.display = isCatalog ? 'flex' : 'none';
    modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));

    if (isCatalog) {
      scene.fog = new THREE.FogExp2(0xa5cb9c, 0.0018);
      const res = catalogStage.showAsset(catalogStage.currentId, true);
      renderCatalogInfo(res.entry, res.stats);
      renderCatalogList();
    } else {
      scene.fog = new THREE.FogExp2(0xa5cb9c, 0.0042);
      controller.setPreset('overview');
    }
  }

  modeBtns.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

  function setActivePreset(name) {
    if (currentMode !== 'town') setMode('town');
    controller.setPreset(name);
    presetBtns.forEach((b) => b.classList.toggle('active', b.dataset.preset === name));
  }
  presetBtns.forEach((btn) => btn.addEventListener('click', () => setActivePreset(btn.dataset.preset)));

  // LOD buttons in Compendium
  lodBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const lv = btn.dataset.lod;
      lodBtns.forEach((b) => b.classList.toggle('active', b.dataset.lod === lv));
      catalogStage.setDetail(lv);
      renderCatalogInfo(catalogStage.currentEntry, catalogStage.currentStats);
    });
  });

  const gridToggle = document.getElementById('toggle-grid');
  if (gridToggle) {
    gridToggle.addEventListener('click', () => {
      const next = !catalogStage.showGrid;
      catalogStage.setShowGrid(next);
      gridToggle.classList.toggle('active', next);
    });
  }

  const wireToggle = document.getElementById('toggle-wireframe');
  if (wireToggle) {
    wireToggle.addEventListener('click', () => {
      const next = !catalogStage.showWireframe;
      catalogStage.setWireframe(next);
      wireToggle.classList.toggle('active', next);
    });
  }

  const orbitCatalogBtn = document.getElementById('toggle-catalog-orbit');
  if (orbitCatalogBtn) {
    orbitCatalogBtn.addEventListener('click', () => {
      controller.autoOrbit = !controller.autoOrbit;
      orbitCatalogBtn.classList.toggle('active', controller.autoOrbit);
    });
  }

  const seedBtn = document.getElementById('reroll-tree-seed');
  if (seedBtn) {
    seedBtn.addEventListener('click', () => {
      const nextSeed = Math.floor(1 + Math.random() * 9999);
      catalogStage.setSeed(nextSeed);
      renderCatalogInfo(catalogStage.currentEntry, catalogStage.currentStats);
    });
  }

  const figToggle = document.getElementById('toggle-figures');
  if (figToggle) {
    figToggle.addEventListener('click', () => {
      figuresGroup.visible = !figuresGroup.visible;
      figToggle.classList.toggle('active', figuresGroup.visible);
    });
  }

  const treeEngineToggle = document.getElementById('toggle-tree-engine');
  if (treeEngineToggle) {
    treeEngineToggle.addEventListener('click', () => {
      const useTreeJS = !treeJSGroup.visible;
      treeJSGroup.visible = useTreeJS;
      legacyTreesGroup.visible = !useTreeJS;
      treeEngineToggle.textContent = useTreeJS ? '树木: tree.js' : '树木: V1.0旧版';
      treeEngineToggle.classList.toggle('active', useTreeJS);
    });
  }

  initCatalogUI();

  // 10. Expose Headless Verification API
  window.__MEDIEVAL_3D__ = {
    scene,
    camera,
    renderer,
    controller,
    catalogStage,
    setMode: (m) => {
      setMode(m);
      controller.applyImmediate();
      renderer.render(scene, camera);
    },
    setPreset: (name) => {
      setActivePreset(name);
      controller.applyImmediate();
      renderer.render(scene, camera);
    },
    inspectAsset: (id, detail) => {
      if (currentMode !== 'catalog') setMode('catalog');
      if (detail) {
        catalogStage.detail = detail;
        lodBtns.forEach((b) => b.classList.toggle('active', b.dataset.lod === detail));
      }
      const res = catalogStage.showAsset(id, true);
      renderCatalogInfo(res.entry, res.stats);
      renderCatalogList();
      controller.applyImmediate();
      renderer.render(scene, camera);
      if (hudStats) {
        const info = renderer.info.render;
        hudStats.textContent = `DrawCalls: ${info.calls} · 三角面: ${(info.triangles / 1000).toFixed(1)}k`;
      }
      return res.stats;
    },
    getStats: () => ({
      mode: currentMode,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      catalogCount: catalogStage.entries.length,
    }),
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // 11. Animation Loop
  let lastT = performance.now();
  let frameCount = 0;
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    const t = now * 0.001;

    controller.update(dt);

    if (townRoot.visible) {
      for (let i = 0; i < smokeParticles.length; i++) {
        const sp = smokeParticles[i];
        sp.phase = (sp.phase + dt * 0.28) % 1;
        const p = sp.phase;
        sp.mesh.position.set(
          sp.origin.x + Math.sin(t + i) * 0.35 * p - p * 0.9,
          sp.origin.y + p * 3.2,
          sp.origin.z + Math.cos(t + i) * 0.25 * p
        );
        const sc = 0.55 + p * 1.45;
        sp.mesh.scale.setScalar(sc);
        sp.mesh.material.opacity = (1 - p) * 0.42;
      }
      for (let i = 0; i < flames.length; i++) {
        const f = flames[i];
        const fl = 0.92 + Math.sin(t * 14 + i * 2.1) * 0.14;
        f.scale.set(0.85 * fl, 1.35 * fl, 0.85 * fl);
      }
      for (let i = 0; i < flags.length; i++) {
        flags[i].rotation.y = Math.sin(t * 3.5 + i) * 0.22;
      }
    }

    renderer.render(scene, camera);

    frameCount++;
    if ((frameCount === 1 || frameCount % 30 === 0) && hudStats) {
      const info = renderer.info.render;
      hudStats.textContent = `DrawCalls: ${info.calls} · 三角面: ${(info.triangles / 1000).toFixed(1)}k`;
    }
  }
  requestAnimationFrame(animate);
})();
