// ============================================================================
// js/main.js (V1.4)
// Multi-Scene Medieval Showcase + 36-Asset Compendium:
//  - Scene 1: classic   (经典中世纪村镇 V1.2 — 保留原初城堡、木栅栏、民居、道路地表与森林)
//  - Scene 2: walled    (城墙双广场城镇 V1.3 — 双旗城门、方形广场、八辐射喷泉广场、无重叠路网与秋林)
//  - Scene 3: barcelona (现代中世纪古城 V1.4 — 巴塞罗那围合红瓦庭院街区、白色哥特大教堂、红砖教堂、星形环岛与运河)
//  - Mode 4:  catalog   (资产图鉴 36 项 — 支持 LOD0/1/2 实时切换、标尺框与线框检查)
// ============================================================================

(function () {
  const A = window.MedievalAssets;
  const container = document.getElementById('viewport');

  // 1. Renderer calibrated for warm matte sRGB + ACESFilmicToneMapping (mobile-optimized)
  const isMobileDevice = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth <= 820;
  const renderer = new THREE.WebGLRenderer({ antialias: !isMobileDevice || (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileDevice ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (hudStats) hudStats.textContent = 'WebGL 上下文暂停，正在自动恢复...';
  }, false);
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    if (currentMode === 'catalog') {
      const res = catalogStage.showAsset(catalogStage.currentId, false);
      if (res) renderCatalogInfo(res.entry, res.stats);
    } else {
      disposeSceneEntry(activeSceneKey);
      switchScene(activeSceneKey, true);
    }
    renderer.render(scene, camera);
  }, false);

  // 2. Scene & Lighting
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc8d8e2);
  scene.fog = new THREE.FogExp2(0xd0dce2, 0.000028);

  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 1.2, 4000);
  const controller = new A.DioramaCameraController(camera, renderer.domElement);

  const hemiLight = new THREE.HemisphereLight(0xc8e4ff, 0x3b5836, 0.48);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffe9c6, 1.72);
  sunLight.position.set(-64, 68, 46);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = isMobileDevice ? 1024 : 2048;
  sunLight.shadow.mapSize.height = isMobileDevice ? 1024 : 2048;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 310;
  sunLight.shadow.camera.left = -115;
  sunLight.shadow.camera.right = 115;
  sunLight.shadow.camera.top = 115;
  sunLight.shadow.camera.bottom = -115;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(0x6c9cc4, 0.26);
  fillLight.position.set(44, 28, -36);
  scene.add(fillLight);

  // 3. Shared Materials
  const mats = A.createMaterials();

  // 4. Multi-Scene Registry (Lazy-built on first activation & cached)
  const SCENE_CONFIGS = {
    classic: {
      label: '经典村镇 (V1.2)',
      bg: 0x9ec796,
      fogColor: 0xa5cb9c,
      fogDensity: 0.000028,
      sunPos: [42, 36, 22],
      shadowExtent: 58,
      defaultPreset: 'classic_overview',
      presets: [
        { id: 'classic_overview', label: '概念全景' },
        { id: 'classic_castle', label: '城堡特写' },
        { id: 'classic_road', label: '道路地表' },
        { id: 'classic_forest', label: 'tree.js森林' },
        { id: 'classic_watchtower', label: '哨塔近景' },
        { id: 'orbit', label: '环绕展示' },
      ],
      build: () => A.createClassicMedievalTown(mats),
    },
    walled: {
      label: '城墙双广场 (V1.3)',
      bg: 0xb8c8c6,
      fogColor: 0xc4d0d2,
      fogDensity: 0.000028,
      sunPos: [-56, 54, 42],
      shadowExtent: 94,
      defaultPreset: 'gate',
      presets: [
        { id: 'gate', label: '城门广场' },
        { id: 'plaza', label: '圆形喷泉广场' },
        { id: 'overview', label: '整城俯瞰' },
        { id: 'gate_close', label: '城门特写' },
        { id: 'street', label: '石板街巷' },
        { id: 'orbit', label: '环绕展示' },
      ],
      build: () => A.createWalledMedievalTown(mats, { detail: 'medium' }),
    },
    barcelona: {
      label: '现代中世纪小镇 (V2.1)',
      bg: 0xb4cfc2,
      fogColor: 0xc2d6cc,
      fogDensity: 0.000028,
      sunPos: [-68, 72, 48],
      shadowExtent: 122,
      defaultPreset: 'bcn_overview',
      presets: [
        { id: 'bcn_overview', label: '曲折小镇俯瞰' },
        { id: 'bcn_square', label: '市政方尖碑广场' },
        { id: 'bcn_cathedral', label: '白色哥特大教堂' },
        { id: 'bcn_street', label: '曲折街巷近景' },
        { id: 'bcn_canal', label: '运河水岸' },
        { id: 'orbit', label: '环绕展示' },
      ],
      build: () => A.createBarcelonaMedievalCity(mats),
    },
    grass20km: {
      label: '20km密林星球 (V4.5)',
      bg: 0xb7d4e2,
      fogColor: 0xc6dce4,
      fogDensity: 0.000028,
      sunPos: [-320, 420, 260],
      shadowExtent: 140,
      isMega: true,
      defaultPreset: 'lod0_view',
      presets: [
        { id: 'lod0_view', label: 'LOD0 (<80m)' },
        { id: 'lod1_view', label: 'LOD1 (80-180m)' },
        { id: 'lod2_view', label: 'LOD2 (180-360m)' },
        { id: 'lod3_view', label: 'LOD3 (360-750m)' },
        { id: 'lod4_view', label: 'LOD4 (750-1800m)' },
        { id: 'lod5_view', label: 'LOD5 (1800m+)' },
        { id: 'planet_view', label: '星球全览 20km' },
        { id: 'grass_wire', label: '线框 LOD 环' },
        { id: 'orbit', label: '环绕展示' },
      ],
      build: () => A.createMegaGrasslandStressScene(mats, { detail: 'high' }),
    },
  };

  const sceneCache = {}; // key -> { group, updateVehicles?, smokeParticles, flames, flags, stats }
  const smokeMat = new THREE.MeshStandardMaterial({
    color: 0xe6e4de, transparent: true, opacity: 0.44, roughness: 1.0, depthWrite: false,
  });
  const smokeGeo = new THREE.DodecahedronGeometry(0.42, 0);

  // Spatially-chunked Static Geometry Batcher: merges thousands of small static meshes
  // by (material, castShadow, receiveShadow, spatialCell) -> cuts DrawCalls 15x-30x!
  function batchStaticScene(root) {
    root.updateMatrixWorld(true);
    const dynamicRoots = new Set();
    root.traverse((obj) => {
      if (obj.userData && (obj.userData.isDynamic || obj.userData.isFlame || obj.userData.isFlag)) {
        dynamicRoots.add(obj);
      }
    });
    function isInsideDynamic(obj) {
      let cur = obj;
      while (cur && cur !== root) {
        if (dynamicRoots.has(cur)) return true;
        cur = cur.parent;
      }
      return false;
    }

    const buckets = new Map();
    const origGeos = new Set();
    const wp = new THREE.Vector3();
    const CELL = 52;

    root.traverse((obj) => {
      if (!obj.isMesh || !obj.visible) return;
      if (isInsideDynamic(obj)) return;
      if (Array.isArray(obj.material) || !obj.material) return;
      const geo = obj.geometry;
      if (!geo || !geo.attributes || !geo.attributes.position) return;

      wp.setFromMatrixPosition(obj.matrixWorld);
      const cx = Math.floor(wp.x / CELL);
      const cz = Math.floor(wp.z / CELL);
      const hasUV = !!(geo.attributes.uv);
      const hasColor = !!(geo.attributes.color);
      const key = `${obj.material.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}|${hasUV ? 1 : 0}|${hasColor ? 1 : 0}|${cx},${cz}`;
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(obj);
    });

    const batchGroup = new THREE.Group();
    batchGroup.name = 'StaticBatches';
    const tmpPos = new THREE.Vector3();
    const tmpNorm = new THREE.Vector3();
    const normMat = new THREE.Matrix3();

    buckets.forEach((meshes) => {
      if (meshes.length < 2) return;
      const sample = meshes[0];
      const mat = sample.material;
      const castShadow = sample.castShadow;
      const receiveShadow = sample.receiveShadow;
      const hasUV = !!(sample.geometry.attributes.uv);
      const hasColor = !!(sample.geometry.attributes.color);

      // Chunk into <= 24,000 vertices per merged mesh for optimal 16-bit/GPU performance
      let chunk = [];
      let chunkVerts = 0;
      const chunks = [];
      for (let i = 0; i < meshes.length; i++) {
        const g = meshes[i].geometry;
        const vCount = g.index ? g.index.count : g.attributes.position.count;
        if (chunk.length > 0 && chunkVerts + vCount > 24000) {
          chunks.push(chunk);
          chunk = [];
          chunkVerts = 0;
        }
        chunk.push(meshes[i]);
        chunkVerts += vCount;
      }
      if (chunk.length > 0) chunks.push(chunk);

      chunks.forEach((items) => {
        if (items.length < 2) return;
        let totalVerts = 0;
        const expanded = [];
        for (let i = 0; i < items.length; i++) {
          const m = items[i];
          origGeos.add(m.geometry);
          const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
          if (!g.attributes.normal) g.computeVertexNormals();
          const count = g.attributes.position.count;
          totalVerts += count;
          expanded.push({ mesh: m, geo: g, count, owned: g !== m.geometry });
        }

        const posArr = new Float32Array(totalVerts * 3);
        const normArr = new Float32Array(totalVerts * 3);
        const uvArr = hasUV ? new Float32Array(totalVerts * 2) : null;
        const colArr = hasColor ? new Float32Array(totalVerts * 3) : null;

        let offset = 0;
        for (let i = 0; i < expanded.length; i++) {
          const { mesh, geo, count, owned } = expanded[i];
          const mw = mesh.matrixWorld;
          normMat.getNormalMatrix(mw);
          const pAttr = geo.attributes.position;
          const nAttr = geo.attributes.normal;
          const uAttr = hasUV ? geo.attributes.uv : null;
          const cAttr = hasColor ? geo.attributes.color : null;

          for (let v = 0; v < count; v++) {
            const idx3 = (offset + v) * 3;
            tmpPos.fromBufferAttribute(pAttr, v).applyMatrix4(mw);
            posArr[idx3] = tmpPos.x;
            posArr[idx3 + 1] = tmpPos.y;
            posArr[idx3 + 2] = tmpPos.z;

            if (nAttr) {
              tmpNorm.fromBufferAttribute(nAttr, v).applyMatrix3(normMat).normalize();
              normArr[idx3] = tmpNorm.x;
              normArr[idx3 + 1] = tmpNorm.y;
              normArr[idx3 + 2] = tmpNorm.z;
            } else {
              normArr[idx3 + 1] = 1;
            }

            if (uvArr && uAttr) {
              const idx2 = (offset + v) * 2;
              uvArr[idx2] = uAttr.getX(v);
              uvArr[idx2 + 1] = uAttr.getY(v);
            }
            if (colArr && cAttr) {
              colArr[idx3] = cAttr.getX(v);
              colArr[idx3 + 1] = cAttr.getY(v);
              colArr[idx3 + 2] = cAttr.getZ(v);
            }
          }
          offset += count;
          if (owned) geo.dispose();
          if (mesh.parent) mesh.parent.remove(mesh);
        }

        const merged = new THREE.BufferGeometry();
        merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
        merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
        if (uvArr) merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
        if (colArr) merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
        merged.computeBoundingSphere();

        const bMesh = new THREE.Mesh(merged, mat);
        bMesh.castShadow = castShadow;
        bMesh.receiveShadow = receiveShadow;
        batchGroup.add(bMesh);
      });
    });

    origGeos.forEach((g) => {
      try { g.dispose(); } catch (e) {}
    });
    if (batchGroup.children.length > 0) {
      root.add(batchGroup);
    }
  }

  function disposeSceneEntry(key) {
    const entry = sceneCache[key];
    if (!entry) return;
    if (entry.group) {
      const disposedGeos = new Set();
      entry.group.traverse((obj) => {
        if (obj.geometry && !disposedGeos.has(obj.geometry)) {
          disposedGeos.add(obj.geometry);
          obj.geometry.dispose();
        }
      });
      scene.remove(entry.group);
    }
    delete sceneCache[key];
  }

  function ensureSceneBuilt(key) {
    if (sceneCache[key]) return sceneCache[key];
    const res = SCENE_CONFIGS[key].build();
    const grp = res.group;
    scene.add(grp);

    // Collect animated chimney smoke, lantern flames & flags BEFORE static batching
    const smokeParticles = [];
    const flames = [];
    const flags = [];
    grp.updateMatrixWorld(true);
    grp.traverse((obj) => {
      if (obj.userData && obj.userData.isChimney && smokeParticles.length < 48) {
        const wp = new THREE.Vector3();
        obj.getWorldPosition(wp);
        for (let i = 0; i < 2; i++) {
          const puff = new THREE.Mesh(smokeGeo, smokeMat);
          puff.userData.isDynamic = true;
          grp.add(puff);
          smokeParticles.push({ mesh: puff, origin: wp.clone(), phase: i * 0.5 + Math.random() * 0.3 });
        }
      }
      if (obj.userData && obj.userData.isFlame) flames.push(obj);
      if (obj.userData && obj.userData.isFlag) flags.push(obj);
    });

    batchStaticScene(grp);

    sceneCache[key] = Object.assign({}, res, { smokeParticles, flames, flags });
    return sceneCache[key];
  }

  // 5. Asset Compendium Stage (36 items)
  const catalogStage = new A.AssetCatalogStage(scene, mats, controller);

  // 6. UI Elements & State
  let frameCount = 0;
  let currentMode = 'scene'; // 'scene' | 'catalog'
  let activeSceneKey = 'barcelona';
  let activeCategory = 'corner';

  const hudStats = document.getElementById('hud-stats');
  const _camDirTmp = new THREE.Vector3();
  const altitudePanel = document.getElementById('altitude-lod-panel');
  const hudAltitudeVal = document.getElementById('hud-altitude-val');
  const hudLodBreakdown = document.getElementById('hud-lod-breakdown');

  function getCameraAltitudeAGL() {
    let groundY = 0;
    if (currentMode === 'scene' && activeSceneKey === 'grass20km' && A.sampleMegaGrassHeight) {
      groundY = A.sampleMegaGrassHeight(camera.position.x, camera.position.z);
    }
    return Math.max(0, camera.position.y - groundY);
  }

  function updateAltitudeHud() {
    if (!altitudePanel || !hudAltitudeVal) return;
    altitudePanel.style.display = (currentMode === 'catalog') ? 'none' : 'block';
    const agl = getCameraAltitudeAGL();
    hudAltitudeVal.textContent = agl >= 1000 ? `${(agl / 1000).toFixed(2)} km` : `${agl.toFixed(1)} m`;
    if (hudLodBreakdown) {
      const fs = A.getPlanetForestStats ? A.getPlanetForestStats() : null;
      if (fs && fs.totalTrees > 0) {
        const [n0, n1, n2, n3, n4, n5] = fs.lodCounts;
        const treeTitle = activeSceneKey === 'grass20km' ? '星球树数' : '优化树数';
        hudLodBreakdown.innerHTML =
          `${treeTitle} <b>${fs.totalTrees.toLocaleString()}</b> (零丢树)<br/>` +
          `视锥渲染 <b>${fs.activeTrees.toLocaleString()}</b> 棵<br/>` +
          `L0:<b>${n0}</b> · L1:<b>${n1}</b> · L2:<b>${n2}</b><br/>` +
          `L3:<b>${n3}</b> · L4:<b>${n4}</b> · L5:<b>${n5.toLocaleString()}</b><br/>` +
          `树面数 <b>${(fs.treeTriangles / 1000).toFixed(1)}k</b> (无上限)`;
      } else {
        hudLodBreakdown.innerHTML = `视距 <b>${Math.round(controller.distance)}m</b>`;
      }
    }
  }
  const townBar = document.getElementById('town-bar');
  const catalogDrawer = document.getElementById('catalog-drawer');
  const catalogList = document.getElementById('catalog-list');
  const catalogTabs = document.getElementById('catalog-tabs');
  const detailInfo = document.getElementById('catalog-info');
  const treeSeedRow = document.getElementById('tree-seed-row');
  const cornerControlsGroup = document.getElementById('corner-controls-group');
  const cornerAngleSlider = document.getElementById('corner-angle-slider');
  const cornerAngleVal = document.getElementById('corner-angle-val');
  const cornerAngleBtns = document.querySelectorAll('[data-corner-angle]');
  const cornerStyleBtns = document.querySelectorAll('[data-corner-style]');
  const cornerStyleRow = document.getElementById('corner-style-row');
  const navBtns = document.querySelectorAll('[data-nav]');
  const grassNoiseBox = document.getElementById('grass-noise-box');
  const grassNoiseBar = document.getElementById('grass-noise-bar');
  const lodParamBox = document.getElementById('lod-param-box');
  const lodParamBody = document.getElementById('lod-param-body');
  const lodParamToggle = document.getElementById('lod-param-toggle');
  const lodParamReset = document.getElementById('lod-param-reset');
  const lodSliders = {
    h0: document.getElementById('lod-h0-slider'),
    h1: document.getElementById('lod-h1-slider'),
    h2: document.getElementById('lod-h2-slider'),
    h3: document.getElementById('lod-h3-slider'),
    h4: document.getElementById('lod-h4-slider'),
    ds: document.getElementById('lod-ds-slider'),
  };
  const lodVals = {
    h0: document.getElementById('lod-h0-val'),
    h1: document.getElementById('lod-h1-val'),
    h2: document.getElementById('lod-h2-val'),
    h3: document.getElementById('lod-h3-val'),
    h4: document.getElementById('lod-h4-val'),
    ds: document.getElementById('lod-ds-val'),
  };
  const lodRangeSummary = document.getElementById('lod-range-summary');

  function syncLodParamUI(cfg) {
    if (!cfg) return;
    if (lodSliders.h0) lodSliders.h0.value = String(cfg.h0);
    if (lodSliders.h1) lodSliders.h1.value = String(cfg.h1);
    if (lodSliders.h2) lodSliders.h2.value = String(cfg.h2);
    if (lodSliders.h3) lodSliders.h3.value = String(cfg.h3);
    if (lodSliders.h4) lodSliders.h4.value = String(cfg.h4);
    if (lodSliders.ds) lodSliders.ds.value = String(cfg.distScale);

    if (lodVals.h0) lodVals.h0.textContent = `${cfg.h0}m`;
    if (lodVals.h1) lodVals.h1.textContent = `${cfg.h1}m`;
    if (lodVals.h2) lodVals.h2.textContent = `${cfg.h2}m`;
    if (lodVals.h3) lodVals.h3.textContent = `${cfg.h3}m`;
    if (lodVals.h4) lodVals.h4.textContent = `${cfg.h4}m`;
    if (lodVals.ds) lodVals.ds.textContent = `${cfg.distScale.toFixed(1)}×`;

    const d0 = Math.round(cfg.h0 * cfg.distScale);
    const d1 = Math.round(cfg.h1 * cfg.distScale);
    const d2 = Math.round(cfg.h2 * cfg.distScale);
    const d3 = Math.round(cfg.h3 * cfg.distScale);
    const d4 = Math.round(cfg.h4 * cfg.distScale);
    if (lodRangeSummary) {
      lodRangeSummary.innerHTML =
        `高度: ${cfg.h0}/${cfg.h1}/${cfg.h2}/${cfg.h3}/${cfg.h4}m<br/>` +
        `视距(${cfg.distScale.toFixed(1)}×): ${d0}/${d1}/${d2}/${d3}/${d4}m`;
    }

    const gPresets = SCENE_CONFIGS.grass20km && SCENE_CONFIGS.grass20km.presets;
    const labels = [
      `LOD0 (<${cfg.h0}m)`,
      `LOD1 (${cfg.h0}-${cfg.h1}m)`,
      `LOD2 (${cfg.h1}-${cfg.h2}m)`,
      `LOD3 (${cfg.h2}-${cfg.h3}m)`,
      `LOD4 (${cfg.h3}-${cfg.h4}m)`,
      `LOD5 (${cfg.h4}m+)`,
    ];
    if (gPresets) {
      for (let i = 0; i < 6; i++) if (gPresets[i]) gPresets[i].label = labels[i];
    }
    if (townBar && activeSceneKey === 'grass20km') {
      const ids = ['lod0_view', 'lod1_view', 'lod2_view', 'lod3_view', 'lod4_view', 'lod5_view'];
      ids.forEach((id, i) => {
        const b = townBar.querySelector(`[data-preset="${id}"]`);
        if (b) b.textContent = labels[i];
      });
    }
  }

  function applyLodSliderChange() {
    if (!A.setPlanetLodConfig) return;
    const cfg = A.setPlanetLodConfig({
      h0: lodSliders.h0 ? Number(lodSliders.h0.value) : 80,
      h1: lodSliders.h1 ? Number(lodSliders.h1.value) : 180,
      h2: lodSliders.h2 ? Number(lodSliders.h2.value) : 360,
      h3: lodSliders.h3 ? Number(lodSliders.h3.value) : 750,
      h4: lodSliders.h4 ? Number(lodSliders.h4.value) : 1800,
      distScale: lodSliders.ds ? Number(lodSliders.ds.value) : 1.8,
    });
    syncLodParamUI(cfg);
    updateAltitudeHud();
    renderer.render(scene, camera);
  }

  if (lodParamToggle && lodParamBody) {
    const initCollapsed = window.innerWidth <= 820;
    if (initCollapsed) {
      lodParamBody.classList.add('collapsed');
      lodParamToggle.textContent = '展开 ▼';
    }
    lodParamToggle.addEventListener('click', () => {
      const isCol = lodParamBody.classList.toggle('collapsed');
      lodParamToggle.textContent = isCol ? '展开 ▼' : '收起 ▲';
    });
  }
  if (lodParamReset) {
    lodParamReset.addEventListener('click', () => {
      if (!A.setPlanetLodConfig) return;
      const cfg = A.setPlanetLodConfig({ h0: 80, h1: 180, h2: 360, h3: 750, h4: 1800, distScale: 1.8 });
      syncLodParamUI(cfg);
      updateAltitudeHud();
      renderer.render(scene, camera);
    });
  }
  Object.values(lodSliders).forEach((el) => {
    if (el) el.addEventListener('input', applyLodSliderChange);
  });
  if (A.getPlanetLodConfig) syncLodParamUI(A.getPlanetLodConfig());

  function renderGrassNoiseBar() {
    if (!grassNoiseBar || !A.MEGA_GRASS_NOISE_MODES) return;
    grassNoiseBar.innerHTML = '';
    const activeMode = A.getMegaGrassNoiseMode ? A.getMegaGrassNoiseMode().id : 0;
    A.MEGA_GRASS_NOISE_MODES.forEach((m) => {
      const btn = document.createElement('button');
      btn.className = 'noise-btn' + (m.id === activeMode ? ' active' : '');
      btn.dataset.noiseMode = String(m.id);
      btn.textContent = m.label;
      btn.addEventListener('click', () => {
        if (A.setMegaGrassNoiseMode) A.setMegaGrassNoiseMode(m.id);
        grassNoiseBar.querySelectorAll('.noise-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.noiseMode === String(m.id));
        });
        frameCount = 0;
      });
      grassNoiseBar.appendChild(btn);
    });
  }
  renderGrassNoiseBar();

  // V3.6 Collapsible Top HUD (auto-collapsed on mobile so 88%+ screen stays unobstructed!)
  const hudTopPanel = document.getElementById('hud-top-panel');
  const hudCollapseBtn = document.getElementById('hud-collapse-btn');
  function setHudCollapsed(collapsed) {
    if (!hudTopPanel || !hudCollapseBtn) return;
    hudTopPanel.classList.toggle('collapsed', collapsed);
    hudCollapseBtn.textContent = collapsed ? '展开菜单 ▼' : '收起面板 ▲';
  }
  if (hudCollapseBtn) {
    hudCollapseBtn.addEventListener('click', () => {
      setHudCollapsed(!hudTopPanel.classList.contains('collapsed'));
    });
    if (window.innerWidth <= 768) {
      setHudCollapsed(true);
    }
  }
  const lodBtns = document.querySelectorAll('[data-lod]');

  function renderPresetBar(sceneKey, activePresetId) {
    if (!townBar) return;
    townBar.innerHTML = '';
    const cfg = SCENE_CONFIGS[sceneKey];
    cfg.presets.forEach((p) => {
      const btn = document.createElement('button');
      btn.className = 'hud-btn' + (p.id === activePresetId ? ' active' : '');
      btn.dataset.preset = p.id;
      btn.textContent = p.label;
      btn.addEventListener('click', () => {
        if (p.id === 'grass_wire') {
          const cur = sceneCache[activeSceneKey];
          if (cur && cur.terrain) {
            const next = !btn.classList.contains('active');
            btn.classList.toggle('active', next);
            cur.terrain.traverse((o) => {
              if (o.isMesh && o.material) o.material.wireframe = next;
            });
          }
          return;
        }
        townBar.querySelectorAll('.hud-btn').forEach((b) => {
          if (b.dataset.preset !== 'grass_wire') b.classList.remove('active');
        });
        btn.classList.add('active');
        controller.setPreset(p.id);
      });
      townBar.appendChild(btn);
    });
  }

  function applySceneAtmosphere(cfg) {
    if (controller.setWorldScale) controller.setWorldScale(!!cfg.isMega);
    scene.background.setHex(cfg.bg);
    scene.fog.color.setHex(cfg.fogColor);
    scene.fog.density = cfg.fogDensity;
    sunLight.position.set(cfg.sunPos[0], cfg.sunPos[1], cfg.sunPos[2]);
    const d = cfg.shadowExtent;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.camera.updateProjectionMatrix();
  }

  function switchScene(sceneKey, immediate) {
    if (!SCENE_CONFIGS[sceneKey]) return;
    currentMode = 'scene';
    activeSceneKey = sceneKey;

    catalogStage.setVisible(false);
    Object.keys(sceneCache).forEach((k) => {
      if (k !== sceneKey) disposeSceneEntry(k);
    });

    const built = ensureSceneBuilt(sceneKey);
    built.group.visible = true;

    const cfg = SCENE_CONFIGS[sceneKey];
    applySceneAtmosphere(cfg);

    if (townBar) townBar.style.display = 'flex';
    if (catalogDrawer) catalogDrawer.style.display = 'none';
    if (grassNoiseBox) grassNoiseBox.style.display = 'block';
    if (lodParamBox) lodParamBox.style.display = 'block';

    navBtns.forEach((b) => {
      b.classList.toggle('active', b.dataset.nav === sceneKey);
    });

    renderPresetBar(sceneKey, cfg.defaultPreset);
    controller.setPreset(cfg.defaultPreset);
    if (built.terrain) { built.terrain.traverse((o) => { if (o.isMesh && o.material) o.material.wireframe = false; }); }
    if (immediate) controller.applyImmediate();
    if (A.updateMegaGrassWind) {
      camera.getWorldDirection(_camDirTmp);
      A.updateMegaGrassWind(performance.now() * 0.001, controller.target, camera.position, _camDirTmp, camera, true);
    }
    frameCount = 0;
  }

  function openCatalog() {
    currentMode = 'catalog';
    Object.keys(sceneCache).forEach((k) => {
      disposeSceneEntry(k);
    });
    if (A.clearActiveOptimizedForest) A.clearActiveOptimizedForest();
    catalogStage.setVisible(true);
    scene.background.setHex(0xb8c8c6);
    scene.fog.color.setHex(0xc4d0d2);
    scene.fog.density = 0.000028;

    if (townBar) townBar.style.display = 'none';
    if (catalogDrawer) catalogDrawer.style.display = 'flex';
    if (grassNoiseBox) grassNoiseBox.style.display = 'none';
    if (lodParamBox) lodParamBox.style.display = 'none';

    navBtns.forEach((b) => {
      b.classList.toggle('active', b.dataset.nav === 'catalog');
    });

    const res = catalogStage.showAsset(catalogStage.currentId || 'corner_building_arbitrary', true);
    renderCatalogInfo(res.entry, res.stats);
    renderCatalogList();
  }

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
    if (treeSeedRow) treeSeedRow.style.display = entry.isTree ? 'flex' : 'none';
    if (cornerControlsGroup) cornerControlsGroup.style.display = entry.isCorner ? 'flex' : 'none';
    if (cornerStyleRow) cornerStyleRow.style.display = entry.hasStyleToggle ? 'flex' : 'none';
    if (entry.isCorner) {
      if (cornerAngleSlider) cornerAngleSlider.value = String(catalogStage.angleDeg);
      if (cornerAngleVal) cornerAngleVal.textContent = `${catalogStage.angleDeg}°`;
      cornerAngleBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.cornerAngle) === catalogStage.angleDeg));
      cornerStyleBtns.forEach((b) => b.classList.toggle('active', b.dataset.cornerStyle === catalogStage.cornerStyle));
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
        const cnt = cat.id === 'all' ? catalogStage.entries.length : catalogStage.entries.filter((e) => e.category === cat.id).length;
        b.textContent = `${cat.label} (${cnt})`;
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

  // Nav button listeners
  navBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.nav;
      if (target === 'catalog') openCatalog();
      else switchScene(target, false);
    });
  });

  // Catalog LOD & toggle listeners
  lodBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      lodBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const res = catalogStage.setDetail(btn.dataset.lod);
      if (res) renderCatalogInfo(res.entry, res.stats);
    });
  });

  const btnGrid = document.getElementById('toggle-grid');
  if (btnGrid) {
    btnGrid.addEventListener('click', () => {
      const on = catalogStage.toggleHelpers();
      btnGrid.classList.toggle('active', on);
    });
  }

  const btnWire = document.getElementById('toggle-wireframe');
  if (btnWire) {
    btnWire.addEventListener('click', () => {
      const on = catalogStage.toggleWireframe();
      btnWire.classList.toggle('active', on);
    });
  }

  const btnCatOrbit = document.getElementById('toggle-catalog-orbit');
  if (btnCatOrbit) {
    btnCatOrbit.addEventListener('click', () => {
      controller.autoOrbit = !controller.autoOrbit;
      btnCatOrbit.classList.toggle('active', controller.autoOrbit);
    });
  }

  const btnSeed = document.getElementById('reroll-tree-seed');
  if (btnSeed) {
    btnSeed.addEventListener('click', () => {
      const res = catalogStage.rerollSeed();
      if (res) renderCatalogInfo(res.entry, res.stats);
    });
  }

  // Corner building real-time angle & style listeners
  function applyCornerUI(opts, reframe) {
    const res = catalogStage.setCornerOptions(opts, reframe);
    if (res) renderCatalogInfo(res.entry, res.stats);
  }
  if (cornerAngleSlider) {
    let pendingAngle = null;
    let angleRafId = 0;
    let lastRebuildMs = 0;
    const flushAngle = () => {
      angleRafId = 0;
      if (pendingAngle === null) return;
      const now = performance.now();
      if (now - lastRebuildMs < 45) {
        angleRafId = requestAnimationFrame(flushAngle);
        return;
      }
      const ang = pendingAngle;
      pendingAngle = null;
      lastRebuildMs = now;
      applyCornerUI({ angleDeg: ang }, false);
    };
    cornerAngleSlider.addEventListener('input', () => {
      const val = Number(cornerAngleSlider.value);
      if (cornerAngleVal) cornerAngleVal.textContent = `${val}°`;
      pendingAngle = val;
      if (!angleRafId) angleRafId = requestAnimationFrame(flushAngle);
    });
    cornerAngleSlider.addEventListener('change', () => {
      pendingAngle = null;
      if (angleRafId) { cancelAnimationFrame(angleRafId); angleRafId = 0; }
      applyCornerUI({ angleDeg: Number(cornerAngleSlider.value) }, false);
    });
  }
  cornerAngleBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      applyCornerUI({ angleDeg: Number(btn.dataset.cornerAngle) }, true);
    });
  });
  cornerStyleBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      applyCornerUI({ cornerStyle: btn.dataset.cornerStyle }, false);
    });
  });

  // V3.7 Tree Style (Painterly / Stylized) & 4-Season (Spring / Summer / Autumn / Winter) Controls
  function refreshTreeStyleSeason(rebuildScene) {
    const curStyle = window.MedievalAssets.getTreeStyle ? window.MedievalAssets.getTreeStyle() : 'painterly';
    const curSeason = window.MedievalAssets.getTreeSeason ? window.MedievalAssets.getTreeSeason() : 0.40;
    document.querySelectorAll('[data-tree-style]').forEach((b) => {
      b.classList.toggle('active', b.dataset.treeStyle === curStyle);
    });
    const seasonPresets = window.MedievalAssets.TREE_JS_SEASONS || { spring: 0.08, summer: 0.40, autumn: 0.72, winter: 0.92 };
    let nearestKey = 'summer', bestD = 99;
    Object.keys(seasonPresets).forEach((k) => {
      const d = Math.abs(seasonPresets[k] - curSeason);
      if (d < bestD) { bestD = d; nearestKey = k; }
    });
    document.querySelectorAll('[data-tree-season]').forEach((b) => {
      b.classList.toggle('active', b.dataset.treeSeason === nearestKey);
    });

    if (currentMode === 'catalog' && catalogStage.currentEntry) {
      const res = catalogStage.showAsset(catalogStage.currentEntry.id, false);
      renderCatalogInfo(res.entry, res.stats);
      renderer.render(scene, camera);
    } else if (rebuildScene) {
      // Rebuild active scene so instanced/town trees update style & season cleanly
      if (sceneCache[activeSceneKey]) {
        const old = sceneCache[activeSceneKey];
        if (old.group && old.group.parent) old.group.parent.remove(old.group);
        delete sceneCache[activeSceneKey];
      }
      switchScene(activeSceneKey, false);
      renderer.render(scene, camera);
    }
  }

  document.querySelectorAll('[data-tree-style]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (window.MedievalAssets.setTreeStyle) window.MedievalAssets.setTreeStyle(btn.dataset.treeStyle);
      refreshTreeStyleSeason(true);
    });
  });
  document.querySelectorAll('[data-tree-season]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (window.MedievalAssets.setTreeSeason) window.MedievalAssets.setTreeSeason(btn.dataset.treeSeason);
      refreshTreeStyleSeason(true);
    });
  });

  initCatalogUI();

  // Boot directly into Scene 4: 主流草地方案 (V3.6) with 5-ring LOD decimation & anti-tiling shader
  switchScene('grass20km', true);
  controller.applyImmediate();
  if (sceneCache.grass20km && sceneCache.grass20km.updateVehicles) {
    camera.getWorldDirection(_camDirTmp); sceneCache.grass20km.updateVehicles(0, controller.target, camera.position, _camDirTmp);
  }
  updateAltitudeHud();

  // 7. Debug / Automated Verification API

  // V4.6 Building Roof Theme Switcher (Classic Terracotta vs Gemini03 V6.4 Parisian Standing-Seam Zinc)
  function applyBuildingThemeUI(theme) {
    if (A.setBuildingTheme) A.setBuildingTheme(theme, mats);
    document.querySelectorAll('[data-building-theme]').forEach((b) => {
      b.classList.toggle('active', b.dataset.buildingTheme === theme);
    });
    if (currentMode === 'catalog' && catalogStage && catalogStage.currentId) {
      const res = catalogStage.showAsset(catalogStage.currentId, false);
      renderCatalogInfo(res.entry, res.stats);
    } else if (currentMode === 'scene' && activeSceneKey) {
      // Rebuild active scene cleanly so locally-created roof materials also reflect Paris Zinc / Terracotta 100%
      disposeSceneEntry(activeSceneKey);
      const built = ensureSceneBuilt(activeSceneKey);
      if (built && built.group) {
        built.group.visible = true;
        if (theme === 'paris_zinc' && A.BuildingLOD6 && A.BuildingLOD6.harmonizeLocalRoofMeshes) {
          A.BuildingLOD6.harmonizeLocalRoofMeshes(built.group, activeSceneKey, mats);
        }
      }
    }
  }
  document.querySelectorAll('[data-building-theme]').forEach((btn) => {
    btn.addEventListener('click', () => applyBuildingThemeUI(btn.dataset.buildingTheme));
  });

  window.__MEDIEVAL_3D__ = {
    setBuildingTheme: (theme) => { applyBuildingThemeUI(theme); return A.getBuildingTheme ? A.getBuildingTheme() : theme; },
    getBuildingTheme: () => (A.getBuildingTheme ? A.getBuildingTheme() : 'terracotta'),
    inspectBuilding: (id, lod, theme) => {
      if (theme) applyBuildingThemeUI(theme);
      if (currentMode !== 'catalog') openCatalog();
      if (lod) {
        catalogStage.detail = lod;
        document.querySelectorAll('[data-lod]').forEach((b) => b.classList.toggle('active', b.dataset.lod === lod));
      }
      const res = catalogStage.showAsset(id || 'house_standard', true);
      renderCatalogInfo(res.entry, res.stats);
      if (controller && controller.applyImmediate) controller.applyImmediate();
      renderer.render(scene, camera);
      return res.stats;
    },
    scene,
    camera,
    renderer,
    controller,
    catalogStage,
    setScene: (key) => {
      switchScene(key, true);
      renderer.render(scene, camera);
    },
    setMode: (m) => {
      if (m === 'catalog') openCatalog();
      else switchScene(activeSceneKey, true);
      controller.applyImmediate();
      renderer.render(scene, camera);
    },
    setGrassWireframe: (flag) => {
      const cur = sceneCache[activeSceneKey];
      if (cur && cur.terrain) {
        cur.terrain.traverse((o) => { if (o.isMesh && o.material) o.material.wireframe = !!flag; });
      }
      renderer.render(scene, camera);
    },
    setPreset: (name) => {
      if (townBar) {
        townBar.querySelectorAll('.hud-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.preset === name);
        });
      }
      controller.setPreset(name);
      controller.applyImmediate();
      const cur = sceneCache[activeSceneKey];
      camera.getWorldDirection(_camDirTmp);
      if (cur && cur.updateVehicles) { cur.updateVehicles(performance.now() * 0.001, controller.target, camera.position, _camDirTmp, camera, true); }
      if (activeSceneKey !== 'grass20km' && A.updateMegaGrassWind) { A.updateMegaGrassWind(performance.now() * 0.001, controller.target, camera.position, _camDirTmp, camera, true); }
      updateAltitudeHud();
      renderer.render(scene, camera);
    },
    setCameraDistance: (dist, pitch) => {
      controller.goalDistance = dist;
      if (pitch != null) controller.goalPitch = pitch;
      controller.applyImmediate();
      const cur = sceneCache[activeSceneKey];
      camera.getWorldDirection(_camDirTmp);
      if (cur && cur.updateVehicles) { cur.updateVehicles(performance.now() * 0.001, controller.target, camera.position, _camDirTmp, camera, true); }
      if (activeSceneKey !== 'grass20km' && A.updateMegaGrassWind) { A.updateMegaGrassWind(performance.now() * 0.001, controller.target, camera.position, _camDirTmp, camera, true); }
      updateAltitudeHud();
      renderer.render(scene, camera);
    },
    setForcedTreeLOD: (lod) => {
      const r = A.setForcedTreeLOD ? A.setForcedTreeLOD(lod) : null;
      updateAltitudeHud();
      renderer.render(scene, camera);
      return r;
    },
    getAltitude: () => getCameraAltitudeAGL(),
    getPlanetForestStats: () => (A.getPlanetForestStats ? A.getPlanetForestStats() : null),
    getPlanetLodConfig: () => (A.getPlanetLodConfig ? A.getPlanetLodConfig() : null),
    setPlanetLodConfig: (cfg) => { const r = A.setPlanetLodConfig ? A.setPlanetLodConfig(cfg) : null; syncLodParamUI(r); updateAltitudeHud(); renderer.render(scene, camera); return r; },
    setTreeStyle: (style, rebuildScene = true) => {
      const st = window.MedievalAssets.setTreeStyle ? window.MedievalAssets.setTreeStyle(style) : style;
      refreshTreeStyleSeason(rebuildScene);
      return st;
    },
    setTreeSeason: (season, rebuildScene = true) => {
      const sv = window.MedievalAssets.setTreeSeason ? window.MedievalAssets.setTreeSeason(season) : season;
      refreshTreeStyleSeason(rebuildScene);
      return sv;
    },
    inspectTree: (speciesId, style, season, detail) => {
      if (style && window.MedievalAssets.setTreeStyle) window.MedievalAssets.setTreeStyle(style);
      if (season != null && window.MedievalAssets.setTreeSeason) window.MedievalAssets.setTreeSeason(season);
      const assetId = 'tree_' + String(speciesId || 'oak').replace(/-/g, '_');
      if (currentMode !== 'catalog') openCatalog();
      if (detail) {
        catalogStage.detail = detail;
        lodBtns.forEach((b) => b.classList.toggle('active', b.dataset.lod === detail));
      }
      const res = catalogStage.showAsset(assetId, true);
      renderCatalogInfo(res.entry, res.stats);
      renderCatalogList();
      refreshTreeStyleSeason(false);
      controller.applyImmediate();
      renderer.render(scene, camera);
      return res;
    },
    advanceWindTime: (timeSec) => {
      if (window.MedievalAssets.updateMegaGrassWind) {
        window.MedievalAssets.updateMegaGrassWind(timeSec, controller.target);
      }
      renderer.render(scene, camera);
    },
    inspectAsset: (id, detail) => {
      if (currentMode !== 'catalog') openCatalog();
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
      return res;
    },
    setCornerOptions: (opts, reframe) => {
      if (currentMode !== 'catalog') openCatalog();
      if (!catalogStage.currentEntry || !catalogStage.currentEntry.isCorner) {
        catalogStage.showAsset('corner_mansard_chamfer', false);
      }
      const res = catalogStage.setCornerOptions(opts, reframe !== false);
      if (res) {
        renderCatalogInfo(res.entry, res.stats);
        renderCatalogList();
      }
      controller.applyImmediate();
      renderer.render(scene, camera);
      return res;
    },
    getStats: () => ({
      mode: currentMode,
      activeScene: activeSceneKey,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      buildingTheme: A.getBuildingTheme ? A.getBuildingTheme() : 'terracotta',
      catalogCount: catalogStage.entries.length,
      sceneStats: sceneCache[activeSceneKey] ? sceneCache[activeSceneKey].stats : null,
    }),
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // 8. Animation Loop
  let lastT = performance.now();
  function animate(now) {
    window.MedievalDebug = { controller, setNoiseMode: (id) => A.setMegaGrassNoiseMode && A.setMegaGrassNoiseMode(id), sampleHeight: (x, z) => A.sampleMegaGrassHeight ? A.sampleMegaGrassHeight(x, z) : 0 };
  requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    const t = now * 0.001;

    controller.update(dt);

    if (currentMode === 'scene' && sceneCache[activeSceneKey]) {
      const cur = sceneCache[activeSceneKey];
      camera.getWorldDirection(_camDirTmp);
      if (cur.updateVehicles) { cur.updateVehicles(t, controller.target, camera.position, _camDirTmp, camera, false); }
      if (activeSceneKey !== 'grass20km' && A.updateMegaGrassWind) { A.updateMegaGrassWind(t, controller.target, camera.position, _camDirTmp, camera, false); }
      for (let i = 0; i < cur.smokeParticles.length; i++) {
        const sp = cur.smokeParticles[i];
        sp.phase = (sp.phase + dt * 0.28) % 1;
        const p = sp.phase;
        sp.mesh.position.set(
          sp.origin.x + Math.sin(t + i) * 0.35 * p - p * 0.9,
          sp.origin.y + p * 3.2,
          sp.origin.z + Math.cos(t + i) * 0.25 * p
        );
        sp.mesh.scale.setScalar(0.55 + p * 1.45);
        sp.mesh.material.opacity = (1 - p) * 0.42;
      }
      for (let i = 0; i < cur.flames.length; i++) {
        const fl = 0.92 + Math.sin(t * 14 + i * 2.1) * 0.14;
        cur.flames[i].scale.set(0.85 * fl, 1.35 * fl, 0.85 * fl);
      }
      for (let i = 0; i < cur.flags.length; i++) {
        cur.flags[i].rotation.y = Math.sin(t * 3.5 + i) * 0.22;
      }
    }

    renderer.render(scene, camera);

    frameCount++;
    if (frameCount === 1 || frameCount % 6 === 0) {
      updateAltitudeHud();
    }
    if ((frameCount === 1 || frameCount % 30 === 0) && hudStats) {
      const info = renderer.info.render;
      const tag = currentMode === 'catalog' ? '图鉴' : SCENE_CONFIGS[activeSceneKey].label;
      const noiseTag = (currentMode === 'scene' && activeSceneKey === 'grass20km' && A.getMegaGrassNoiseMode) ? ` · ${A.getMegaGrassNoiseMode().short}` : '';
      const distTag = (currentMode === 'scene' && activeSceneKey === 'grass20km') ? `${noiseTag} · 视距: ${Math.round(controller.distance)}m` : '';
      hudStats.textContent = `${tag}${distTag} · DrawCalls: ${info.calls} · 三角面: ${(info.triangles / 1000).toFixed(1)}k`;
    }
  }
  requestAnimationFrame(animate);
})();
