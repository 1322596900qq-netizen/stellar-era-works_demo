(async function () {
  const CAT_LABELS = {
    all: '全部',
    cbd: 'CBD',
    commercial: '商业',
    residential: '住宅',
    industrial: '工业',
    tech_petrochem: '石化',
    tech_energy: '能源',
    tech_hitech: '高新',
    tech_mining: '矿冶',
    tech_assembly: '装配',
    tech_water: '水务',
    civic: '市政',
    pedestrian: '步行街',
    park: '公园',
    landmarks: '地标',
  };

  const container = document.getElementById('viewport');
  const hudName = document.getElementById('hud-building-name');
  const hudMetrics = document.getElementById('hud-metrics');
  const catFilters = document.getElementById('cat-filters');
  const assetListEl = document.getElementById('asset-list');
  const listCountEl = document.getElementById('list-count');
  const panelEl = document.getElementById('side-panel');

  // Three.js Scene
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcbd7e6);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.5, 2500);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  container.appendChild(renderer.domElement);

  const hemiLight = new THREE.HemisphereLight(0xeef6ff, 0x475569, 0.85);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfffaf0, 1.35);
  sunLight.position.set(60, 110, 75);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 360;
  const sc = 85;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  // Turntable & Grid
  const groundGeo = new THREE.CylinderGeometry(52, 54, 1.2, 64);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x526074, roughness: 0.92, metalness: 0.05 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.y = -0.6;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(84, 28, 0x334155, 0x334155);
  grid.position.y = 0.02;
  grid.material.opacity = 0.35;
  grid.material.transparent = true;
  scene.add(grid);

  // Orbit Camera State
  const camState = { yaw: 0.68, pitch: 0.48, dist: 95, targetY: 16 };
  const state = {
    manifest: null,
    assets: [],
    currentCategory: 'all',
    currentId: 'cbd_supertall_twist',
    lodMode: '0', // '0' | '1' | '2' | 'auto'
    camPreset: 'iso',
    lightMode: 'day',
    autoSpin: false,
  };

  let activeLodObj = null;
  const cache = new Map();

  function updateCamera() {
    const cp = Math.cos(camState.pitch);
    camera.position.set(
      Math.sin(camState.yaw) * cp * camState.dist,
      camState.targetY + Math.sin(camState.pitch) * camState.dist,
      Math.cos(camState.yaw) * cp * camState.dist
    );
    camera.lookAt(0, camState.targetY, 0);
  }

  function applyCamPreset(asset) {
    const sz = asset.sizeMeters || { width: 24, depth: 24, height: 24 };
    const horiz = Math.max(sz.width, sz.depth, 16);
    const h = Math.max(sz.height, 10);
    if (state.camPreset === 'roof') {
      camState.yaw = 0.62;
      camState.pitch = 1.24; // ~71 deg bird's-eye roof view
      camState.targetY = h * 0.52;
      camState.dist = Math.max(horiz * 1.55, h * 0.95 + horiz * 0.85);
    } else if (state.camPreset === 'street') {
      camState.yaw = 0.72;
      camState.pitch = 0.22;
      camState.targetY = h * 0.45;
      camState.dist = Math.max(horiz * 1.65, h * 1.35);
    } else {
      camState.yaw = 0.68;
      camState.pitch = 0.48;
      camState.targetY = h * 0.45;
      camState.dist = Math.max(horiz * 1.75, h * 1.48);
    }
    updateCamera();
  }

  function applyLightMode(mode) {
    state.lightMode = mode;
    if (mode === 'dusk') {
      scene.background = new THREE.Color(0x162238);
      hemiLight.color.setHex(0x88b4e8);
      hemiLight.groundColor.setHex(0x1e293b);
      hemiLight.intensity = 0.55;
      sunLight.color.setHex(0xffb870);
      sunLight.intensity = 1.05;
      sunLight.position.set(-70, 48, 60);
    } else {
      scene.background = new THREE.Color(0xcbd7e6);
      hemiLight.color.setHex(0xeef6ff);
      hemiLight.groundColor.setHex(0x475569);
      hemiLight.intensity = 0.85;
      sunLight.color.setHex(0xfffaf0);
      sunLight.intensity = 1.35;
      sunLight.position.set(60, 110, 75);
    }
  }

  function applyLodVisibility() {
    if (!activeLodObj) return;
    if (state.lodMode === 'auto') {
      activeLodObj.autoUpdate = true;
    } else {
      activeLodObj.autoUpdate = false;
      const idx = Number(state.lodMode);
      activeLodObj.levels.forEach((lv, i) => {
        lv.object.visible = i === idx;
      });
    }
    updateHudText();
  }

  function updateHudText() {
    const a = state.assets.find((x) => x.id === state.currentId);
    if (!a) return;
    const L = a.lod;
    hudName.textContent = `${a.nameZh} (${a.id}) · ${a.sizeMeters.width.toFixed(0)}×${a.sizeMeters.depth.toFixed(0)}×${a.sizeMeters.height.toFixed(0)}m`;
    const curLabel =
      state.lodMode === 'auto'
        ? '自动距离切换'
        : state.lodMode === '0'
        ? `当前 LOD0: ${L.lod0Tris.toLocaleString()} 面 (基准)`
        : state.lodMode === '1'
        ? `当前 LOD1: ${L.lod1Tris.toLocaleString()} 面 (-${L.lod1ReductionPct}%)`
        : `当前 LOD2: ${L.lod2Tris.toLocaleString()} 面 (-${L.lod2ReductionPct}%)`;
    hudMetrics.textContent = `${curLabel} ｜ 全三级: ${L.lod0Tris.toLocaleString()} → ${L.lod1Tris.toLocaleString()} (-${L.lod1ReductionPct}%) → ${L.lod2Tris.toLocaleString()} (-${L.lod2ReductionPct}%)`;
  }

  async function selectBuilding(aid, resetCam = true) {
    const a = state.assets.find((x) => x.id === aid);
    if (!a) return;
    state.currentId = aid;

    // Highlight in list
    assetListEl.querySelectorAll('.asset-item').forEach((el) => {
      el.classList.toggle('active', el.dataset.id === aid);
    });

    if (activeLodObj) {
      scene.remove(activeLodObj);
      activeLodObj = null;
    }
    hudName.textContent = `加载中: ${a.nameZh}...`;

    let lodObj = cache.get(aid);
    if (!lodObj) {
      const [g0, g1, g2] = await Promise.all([
        window.SimpleGLBLoader.load(a.files.lod0),
        window.SimpleGLBLoader.load(a.files.lod1),
        window.SimpleGLBLoader.load(a.files.lod2),
      ]);
      lodObj = new THREE.LOD();
      const d = a.lod.distances || [0, 260, 460];
      lodObj.addLevel(g0, 0);
      lodObj.addLevel(g1, d[1] || 260);
      lodObj.addLevel(g2, d[2] || 460);
      cache.set(aid, lodObj);
    }

    activeLodObj = lodObj;
    scene.add(activeLodObj);
    if (resetCam) applyCamPreset(a);
    applyLodVisibility();
  }

  function renderCategoryChips() {
    const counts = { all: state.assets.length };
    for (const a of state.assets) counts[a.category] = (counts[a.category] || 0) + 1;
    catFilters.innerHTML = '';
    const keys = ['all', ...Object.keys(counts).filter((k) => k !== 'all').sort()];
    for (const k of keys) {
      const btn = document.createElement('button');
      btn.className = `chip-btn${state.currentCategory === k ? ' active' : ''}`;
      btn.textContent = `${CAT_LABELS[k] || k} (${counts[k]})`;
      btn.onclick = () => {
        state.currentCategory = k;
        renderCategoryChips();
        renderAssetList();
      };
      catFilters.appendChild(btn);
    }
  }

  function renderAssetList() {
    const filtered =
      state.currentCategory === 'all'
        ? state.assets
        : state.assets.filter((a) => a.category === state.currentCategory);
    listCountEl.textContent = `(${filtered.length})`;
    assetListEl.innerHTML = '';
    for (const a of filtered) {
      const btn = document.createElement('button');
      btn.className = `asset-item${a.id === state.currentId ? ' active' : ''}`;
      btn.dataset.id = a.id;
      btn.innerHTML = `
        <div class="asset-item-top">
          <span class="asset-item-name">${a.nameZh}</span>
          <span class="asset-item-badge">L1 -${a.lod.lod1ReductionPct}% · L2 -${a.lod.lod2ReductionPct}%</span>
        </div>
        <div class="asset-item-sub">${a.id} · ${a.lod.lod0Tris}→${a.lod.lod1Tris}→${a.lod.lod2Tris} 面</div>
      `;
      btn.onclick = () => selectBuilding(a.id, true);
      assetListEl.appendChild(btn);
    }
  }

  // Pointer & Touch Controls
  let dragging = false, px = 0, py = 0, pinchDist = 0;
  const dom = renderer.domElement;
  dom.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return;
    dragging = true; px = e.clientX; py = e.clientY;
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerType === 'touch') return;
    camState.yaw -= (e.clientX - px) * 0.008;
    camState.pitch = Math.max(0.08, Math.min(1.48, camState.pitch + (e.clientY - py) * 0.008));
    px = e.clientX; py = e.clientY;
    updateCamera();
  });
  window.addEventListener('pointerup', () => { dragging = false; });
  dom.addEventListener('wheel', (e) => {
    e.preventDefault();
    camState.dist = Math.max(18, Math.min(620, camState.dist * (1 + Math.sign(e.deltaY) * 0.1)));
    updateCamera();
  }, { passive: false });

  dom.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (e.touches.length === 1) {
      dragging = true; px = e.touches[0].clientX; py = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      dragging = false;
      pinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    }
  }, { passive: false });
  dom.addEventListener('touchmove', (e) => {
    e.preventDefault();
    if (e.touches.length === 1 && dragging) {
      camState.yaw -= (e.touches[0].clientX - px) * 0.009;
      camState.pitch = Math.max(0.08, Math.min(1.48, camState.pitch + (e.touches[0].clientY - py) * 0.009));
      px = e.touches[0].clientX; py = e.touches[0].clientY;
      updateCamera();
    } else if (e.touches.length === 2 && pinchDist > 0) {
      const nd = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      camState.dist = Math.max(18, Math.min(620, camState.dist * (pinchDist / nd)));
      pinchDist = nd;
      updateCamera();
    }
  }, { passive: false });
  dom.addEventListener('touchend', () => { dragging = false; pinchDist = 0; });

  // UI Bindings
  document.getElementById('lod-group').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-lod]');
    if (!b) return;
    state.lodMode = b.dataset.lod;
    document.querySelectorAll('#lod-group .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    applyLodVisibility();
  });
  document.getElementById('cam-group').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cam]');
    if (!b) return;
    state.camPreset = b.dataset.cam;
    document.querySelectorAll('#cam-group .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    const a = state.assets.find((x) => x.id === state.currentId);
    if (a) applyCamPreset(a);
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

  const btnUi = document.getElementById('btn-toggle-ui');
  btnUi.onclick = () => {
    const hidden = document.body.classList.toggle('ui-hidden');
    btnUi.textContent = hidden ? '显示UI' : '隐藏UI';
  };
  const btnCol = document.getElementById('btn-collapse-panel');
  btnCol.onclick = () => {
    const col = panelEl.classList.toggle('collapsed');
    btnCol.textContent = col ? '展开' : '收起';
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Expose QA hook for automated verification
  window.__LAB__ = {
    selectBuilding,
    setLod(m) {
      state.lodMode = String(m);
      document.querySelectorAll('#lod-group .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.lod === state.lodMode));
      applyLodVisibility();
    },
    setCam(c) {
      state.camPreset = c;
      document.querySelectorAll('#cam-group .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.cam === c));
      const a = state.assets.find((x) => x.id === state.currentId);
      if (a) applyCamPreset(a);
    },
    getState: () => ({ id: state.currentId, lod: state.lodMode, cam: state.camPreset, count: state.assets.length }),
  };

  // Boot
  const resp = await fetch('manifest_lod0_lod2.json');
  state.manifest = await resp.json();
  state.assets = state.manifest.assets;
  renderCategoryChips();
  renderAssetList();
  await selectBuilding('cbd_supertall_twist', true);

  let lastT = performance.now();
  (function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - lastT) * 0.001);
    lastT = now;
    if (state.autoSpin) {
      camState.yaw += dt * 0.4;
      updateCamera();
    }
    renderer.render(scene, camera);
  })(performance.now());
})();
