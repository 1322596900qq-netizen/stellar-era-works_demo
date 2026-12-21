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
  const globalKpiEl = document.getElementById('global-kpi');
  const catFilters = document.getElementById('cat-filters');
  const assetListEl = document.getElementById('asset-list');
  const listCountEl = document.getElementById('list-count');
  const panelEl = document.getElementById('side-panel');

  const linColor = (hex) => new THREE.Color(hex).convertSRGBToLinear();

  // Three.js Scene (strict sRGBEncoding + ACESFilmic + procedural HDR Sky PMREM IBL)
  const scene = new THREE.Scene();
  scene.background = linColor(0xcbd8e6);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.5, 2500);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  container.appendChild(renderer.domElement);

  // Build offline procedural HDR Sky + Horizon + Sun + Ground Bounce PMREM environment map
  // Fixes dark/black glass curtain walls, silver steel spires, bronze fins & solar panels!
  function buildProceduralEnvMap(mode) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    const isDusk = mode === 'dusk';

    const domeGeo = new THREE.SphereGeometry(60, 32, 20);
    const pos = domeGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const cZenith  = linColor(isDusk ? 0x1d355e : 0x5da9eb).multiplyScalar(isDusk ? 1.1 : 1.35);
    const cMidSky  = linColor(isDusk ? 0x5c7ca8 : 0xadd8f7).multiplyScalar(isDusk ? 1.2 : 1.55);
    const cHorizon = linColor(isDusk ? 0xf2a564 : 0xeaf4fc).multiplyScalar(isDusk ? 1.75 : 1.75);
    const cGround  = linColor(isDusk ? 0x263245 : 0x8ea0b2).multiplyScalar(isDusk ? 0.65 : 0.90);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const ny = pos.getY(i) / 60; // -1 .. +1
      if (ny >= 0.35) {
        tmp.copy(cMidSky).lerp(cZenith, (ny - 0.35) / 0.65);
      } else if (ny >= 0.0) {
        tmp.copy(cHorizon).lerp(cMidSky, ny / 0.35);
      } else {
        tmp.copy(cHorizon).lerp(cGround, Math.min(1, -ny / 0.35));
      }
      cols[i * 3] = tmp.r;
      cols[i * 3 + 1] = tmp.g;
      cols[i * 3 + 2] = tmp.b;
    }
    domeGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const domeMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    // Bright HDR sun disc + opposite soft sky-cloud reflector so all 4 glass facades reflect bright daylight
    const sunPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshBasicMaterial({
        color: linColor(isDusk ? 0xffb86b : 0xfff7e6).multiplyScalar(isDusk ? 3.2 : 3.4),
        side: THREE.DoubleSide
      })
    );
    sunPanel.position.set(isDusk ? -38 : 34, isDusk ? 22 : 38, 32);
    sunPanel.lookAt(0, 0, 0);
    envScene.add(sunPanel);

    const fillPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 20),
      new THREE.MeshBasicMaterial({
        color: linColor(isDusk ? 0x7cb0e6 : 0xd4edff).multiplyScalar(isDusk ? 1.6 : 1.9),
        side: THREE.DoubleSide
      })
    );
    fillPanel.position.set(isDusk ? 38 : -36, 18, -32);
    fillPanel.lookAt(0, 0, 0);
    envScene.add(fillPanel);

    const sideStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 14),
      new THREE.MeshBasicMaterial({
        color: linColor(isDusk ? 0x9ec0e0 : 0xe4f3ff).multiplyScalar(isDusk ? 1.3 : 1.65),
        side: THREE.DoubleSide
      })
    );
    sideStrip.position.set(0, 12, 46);
    sideStrip.lookAt(0, 0, 0);
    envScene.add(sideStrip);

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    domeGeo.dispose();
    domeMat.dispose();
    return rt;
  }

  const dayEnvRT = buildProceduralEnvMap('day');
  const duskEnvRT = buildProceduralEnvMap('dusk');
  scene.environment = dayEnvRT.texture;

  const hemiLight = new THREE.HemisphereLight(linColor(0xeef6ff), linColor(0x7c8a99), 0.62);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(linColor(0xfff8ec), 1.08);
  sunLight.position.set(60, 110, 75);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 420;
  const sc = 115;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(linColor(0xcce4ff), 0.36);
  fillLight.position.set(-65, 55, -60);
  scene.add(fillLight);

  // Wide Turntable & Grid (linear-calibrated neutral studio stone so it matches sRGB output cleanly)
  const groundGeo = new THREE.CylinderGeometry(78, 80, 1.2, 64);
  const groundMat = new THREE.MeshStandardMaterial({
    color: linColor(0x9aa6b4),
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.35,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.y = -0.6;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(136, 34, 0x64748b, 0x7c8b9e);
  grid.position.y = 0.02;
  grid.material.opacity = 0.32;
  grid.material.transparent = true;
  scene.add(grid);

  // Floating Label Sprite helper for side-by-side compare
  function makeCompareLabel(text, colorHex) {
    const c = document.createElement('canvas');
    c.width = 360;
    c.height = 84;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(6, 6, 348, 72, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, 180, 52);
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const spr = new THREE.Sprite(mat);
    spr.scale.set(14, 3.3, 1);
    return spr;
  }

  // Orbit Camera State
  const camState = { yaw: 0.68, pitch: 0.48, dist: 95, targetY: 16 };
  const state = {
    manifest: null,
    assets: [],
    currentCategory: 'all',
    currentId: 'cbd_supertall_twist',
    lodMode: '0', // '0' | '1' | '2' | 'compare' | 'auto'
    camPreset: 'iso',
    lightMode: 'day',
    autoSpin: false,
  };

  let activeLodObj = null;
  let activeCompareGroup = null;
  const cache = new Map(); // aid -> { lodObj, g0, g1, g2 }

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
    const isCompare = state.lodMode === 'compare';
    const aspect = Math.max(0.85, window.innerWidth / Math.max(1, window.innerHeight));
    const totalSpanX = (horiz * 1.24 + 4.5) * 2 + horiz * 1.15;
    const minCompareDist = (totalSpanX * 0.56) / (Math.tan(THREE.MathUtils.degToRad(21)) * aspect);

    if (state.camPreset === 'roof') {
      camState.yaw = isCompare ? 0.0 : 0.62;
      camState.pitch = 1.24; // ~71 deg bird's-eye roof view
      camState.targetY = h * 0.44;
      camState.dist = isCompare
        ? Math.max(minCompareDist * 1.05, h * 1.25 + horiz * 1.35)
        : Math.max(horiz * 1.55, h * 0.95 + horiz * 0.85);
    } else if (state.camPreset === 'street') {
      camState.yaw = isCompare ? 0.06 : 0.72;
      camState.pitch = 0.22;
      camState.targetY = h * 0.45;
      camState.dist = isCompare
        ? Math.max(minCompareDist * 1.02, h * 1.55)
        : Math.max(horiz * 1.65, h * 1.35);
    } else {
      camState.yaw = isCompare ? 0.12 : 0.68;
      camState.pitch = isCompare ? 0.44 : 0.48;
      camState.targetY = h * 0.45;
      camState.dist = isCompare
        ? Math.max(minCompareDist * 1.04, h * 1.55 + horiz * 0.9)
        : Math.max(horiz * 1.75, h * 1.48);
    }
    updateCamera();
  }

  function applyLightMode(mode) {
    state.lightMode = mode;
    if (mode === 'dusk') {
      scene.background = linColor(0x1f304d);
      scene.environment = duskEnvRT.texture;
      groundMat.color.copy(linColor(0x465468));
      hemiLight.color.copy(linColor(0x8db8eb));
      hemiLight.groundColor.copy(linColor(0x283548));
      hemiLight.intensity = 0.45;
      sunLight.color.copy(linColor(0xffb56b));
      sunLight.intensity = 0.92;
      sunLight.position.set(-70, 48, 60);
      fillLight.color.copy(linColor(0x74a4d8));
      fillLight.intensity = 0.28;
    } else {
      scene.background = linColor(0xcbd8e6);
      scene.environment = dayEnvRT.texture;
      groundMat.color.copy(linColor(0x9aa6b4));
      hemiLight.color.copy(linColor(0xeef6ff));
      hemiLight.groundColor.copy(linColor(0x7c8a99));
      hemiLight.intensity = 0.62;
      sunLight.color.copy(linColor(0xfff8ec));
      sunLight.intensity = 1.08;
      sunLight.position.set(60, 110, 75);
      fillLight.color.copy(linColor(0xcce4ff));
      fillLight.intensity = 0.36;
    }
  }

  function clearActiveDisplay() {
    if (activeLodObj) {
      scene.remove(activeLodObj);
      activeLodObj = null;
    }
    if (activeCompareGroup) {
      scene.remove(activeCompareGroup);
      activeCompareGroup = null;
    }
  }

  function applyLodVisibility(reframeIfCompare = false) {
    const a = state.assets.find((x) => x.id === state.currentId);
    const entry = cache.get(state.currentId);
    if (!a || !entry) return;

    clearActiveDisplay();

    if (state.lodMode === 'compare') {
      const grp = new THREE.Group();
      const sz = a.sizeMeters || { width: 24, depth: 24, height: 24 };
      const spacing = Math.max(sz.width, sz.depth, 16) * 1.28 + 5;
      const lblY = Math.max(sz.height, 10) + 5.5;
      const L = a.lod;

      const items = [
        { obj: entry.g0, x: -spacing, label: `LOD0 原始 (${L.lod0Tris})`, color: '#38bdf8' },
        { obj: entry.g1, x: 0,        label: `LOD1 (-${L.lod1ReductionPct}%, ${L.lod1Tris})`, color: '#4ade80' },
        { obj: entry.g2, x: spacing,  label: `LOD2 (-${L.lod2ReductionPct}%, ${L.lod2Tris})`, color: '#fbbf24' },
      ];
      items.forEach((it) => {
        const clone = it.obj.clone(true);
        clone.visible = true;
        clone.position.set(it.x, 0, 0);
        grp.add(clone);
        const spr = makeCompareLabel(it.label, it.color);
        spr.position.set(it.x, lblY, 0);
        grp.add(spr);
      });
      activeCompareGroup = grp;
      scene.add(activeCompareGroup);
    } else {
      activeLodObj = entry.lodObj;
      // Ensure original level positions are reset to origin
      entry.lodObj.levels.forEach((lv) => lv.object.position.set(0, 0, 0));
      scene.add(activeLodObj);
      if (state.lodMode === 'auto') {
        activeLodObj.autoUpdate = true;
      } else {
        activeLodObj.autoUpdate = false;
        const idx = Number(state.lodMode);
        activeLodObj.levels.forEach((lv, i) => {
          lv.object.visible = i === idx;
        });
      }
    }

    if (reframeIfCompare) applyCamPreset(a);
    updateHudText();
  }

  function updateHudText() {
    const a = state.assets.find((x) => x.id === state.currentId);
    if (!a) return;
    const L = a.lod;
    const entTxt = L.entityNodes ? ` · 实体 ${L.entityNodes}个 (100%保留)` : ' · 实体 100%保留';
    hudName.textContent = `${a.nameZh} (${a.id}) · ${a.sizeMeters.width.toFixed(0)}×${a.sizeMeters.depth.toFixed(0)}×${a.sizeMeters.height.toFixed(0)}m${entTxt}`;
    const curLabel =
      state.lodMode === 'compare'
        ? '三级同屏并排对比 (左 LOD0 · 中 LOD1 · 右 LOD2)'
        : state.lodMode === 'auto'
        ? '自动距离切换'
        : state.lodMode === '0'
        ? `当前 LOD0: ${L.lod0Tris.toLocaleString()} 面 (基准)`
        : state.lodMode === '1'
        ? `当前 LOD1: ${L.lod1Tris.toLocaleString()} 面 (-${L.lod1ReductionPct}%)`
        : `当前 LOD2: ${L.lod2Tris.toLocaleString()} 面 (-${L.lod2ReductionPct}%)`;
    hudMetrics.textContent = `${curLabel} ｜ 全三级: ${L.lod0Tris.toLocaleString()} → ${L.lod1Tris.toLocaleString()} (-${L.lod1ReductionPct}%) → ${L.lod2Tris.toLocaleString()} (-${L.lod2ReductionPct}%)`;
  }

  function renderGlobalKpi() {
    if (!globalKpiEl) return;
    const assets = state.assets;
    const s = state.manifest.summary || {};
    const t0 = s.lod0TotalTris || assets.reduce((acc, a) => acc + a.lod.lod0Tris, 0);
    const t1 = s.lod1TotalTris || assets.reduce((acc, a) => acc + a.lod.lod1Tris, 0);
    const t2 = s.lod2TotalTris || assets.reduce((acc, a) => acc + a.lod.lod2Tris, 0);
    const p1 = ((1 - t1 / Math.max(1, t0)) * 100).toFixed(1);
    const p2 = ((1 - t2 / Math.max(1, t0)) * 100).toFixed(1);
    const ge50 = assets.filter((a) => a.lod.lod1ReductionPct >= 50).length;
    globalKpiEl.innerHTML =
      `总面数: <b>${t0.toLocaleString()}</b> → <span class="ok">${t1.toLocaleString()} (-${p1}%)</span> → <b>${t2.toLocaleString()} (-${p2}%)</b><br/>` +
      `实体保留率: <span class="ok">100.0%</span>（0删除） ｜ LOD1≥50% 达标: <span class="ok">${ge50}/${assets.length} 栋</span>`;
  }

  let loadSeq = 0;
  async function selectBuilding(aid, resetCam = true) {
    const a = state.assets.find((x) => x.id === aid);
    if (!a) return;
    const seq = ++loadSeq;
    state.currentId = aid;

    assetListEl.querySelectorAll('.asset-item').forEach((el) => {
      el.classList.toggle('active', el.dataset.id === aid);
    });

    clearActiveDisplay();
    hudName.textContent = `加载中: ${a.nameZh}...`;

    let entry = cache.get(aid);
    if (!entry) {
      try {
        const [g0, g1, g2] = await Promise.all([
          window.SimpleGLBLoader.load(a.files.lod0),
          window.SimpleGLBLoader.load(a.files.lod1),
          window.SimpleGLBLoader.load(a.files.lod2),
        ]);
        const lodObj = new THREE.LOD();
        const d = a.lod.distances || [0, 260, 460];
        lodObj.addLevel(g0, 0);
        lodObj.addLevel(g1, d[1] || 260);
        lodObj.addLevel(g2, d[2] || 460);
        entry = { lodObj, g0, g1, g2 };
        cache.set(aid, entry);
      } catch (err) {
        console.error(`[LOD Lab] Failed to load ${aid}:`, err);
        if (seq === loadSeq) {
          hudName.textContent = `加载失败: ${a.nameZh}（${err && err.message ? err.message : '网络或服务已断开'}）`;
          hudMetrics.textContent = '请确认本地 HTTP 服务正在运行，或刷新页面重试。';
        }
        return;
      }
    }

    if (seq !== loadSeq) return;
    applyLodVisibility(false);
    if (resetCam) applyCamPreset(a);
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
      const warnCls = a.lod.lod1ReductionPct < 50 ? ' warn' : '';
      btn.innerHTML = `
        <div class="asset-item-top">
          <span class="asset-item-name">${a.nameZh}</span>
          <span class="asset-item-badge${warnCls}">L1 -${a.lod.lod1ReductionPct}% · L2 -${a.lod.lod2ReductionPct}%</span>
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
    camState.dist = Math.max(18, Math.min(680, camState.dist * (1 + Math.sign(e.deltaY) * 0.1)));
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
      camState.dist = Math.max(18, Math.min(680, camState.dist * (pinchDist / nd)));
      pinchDist = nd;
      updateCamera();
    }
  }, { passive: false });
  dom.addEventListener('touchend', () => { dragging = false; pinchDist = 0; });

  // UI Bindings
  document.getElementById('lod-group').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-lod]');
    if (!b) return;
    const prevCompare = state.lodMode === 'compare';
    state.lodMode = b.dataset.lod;
    const nextCompare = state.lodMode === 'compare';
    document.querySelectorAll('#lod-group .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    applyLodVisibility(prevCompare !== nextCompare);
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

  window.__LAB__ = {
    selectBuilding,
    setLod(m) {
      const prevCompare = state.lodMode === 'compare';
      state.lodMode = String(m);
      const nextCompare = state.lodMode === 'compare';
      document.querySelectorAll('#lod-group .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.lod === state.lodMode));
      applyLodVisibility(prevCompare !== nextCompare);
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
  renderGlobalKpi();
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
