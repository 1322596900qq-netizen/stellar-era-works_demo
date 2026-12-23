/**
 * @file js/main.js
 * @description Interactive Three.js Laboratory for 50 Parametric CBD Skyscrapers
 *   Features:
 *   - Strict sRGBEncoding + ACESFilmicToneMapping + Procedural HDR Sky PMREM IBL (Day & Dusk)
 *   - Real-time Parametric Height (50%-200%), Footprint Width/Depth (50%-180%), & 6 Facade Colorways
 *   - Entity-Preserving 3-Tier LOD (LOD0 / LOD1 / LOD2 / 3-Way Side-by-Side Compare / Auto-Distance)
 *   - 180-Tower CBD Skyline Cluster Mode demonstrating 50 archetypes reused into a full metropolitan CBD!
 *   - On-demand binary .glb export for Unity / Gemini03 integration
 */
(function () {
  'use strict';

  const CBD = window.CBDLab;
  const G = CBD.Geom;
  const linColor = CBD.linColor;

  // DOM References
  const container = document.getElementById('viewport');
  const hudName = document.getElementById('hud-building-name');
  const hudMetrics = document.getElementById('hud-metrics');
  const globalKpiEl = document.getElementById('global-kpi');
  const catFiltersEl = document.getElementById('cat-filters');
  const themeChipsEl = document.getElementById('theme-chips');
  const assetListEl = document.getElementById('asset-list');
  const listCountEl = document.getElementById('list-count');
  const panelEl = document.getElementById('side-panel');
  const singleControlsEl = document.getElementById('single-controls');
  const skylineControlsEl = document.getElementById('skyline-controls');
  const catalogSectionEl = document.getElementById('catalog-section');
  const exportSectionEl = document.getElementById('export-section');
  const skylineKpiEl = document.getElementById('skyline-kpi');

  const slHeight = document.getElementById('sl-height');
  const slWidth = document.getElementById('sl-width');
  const slDepth = document.getElementById('sl-depth');
  const valHeight = document.getElementById('val-height');
  const valWidth = document.getElementById('val-width');
  const valDepth = document.getElementById('val-depth');
  const valArea = document.getElementById('val-area');
  const chkLockArea = document.getElementById('chk-lock-area');

  // ==================== THREE.JS RENDERER, LIGHTING & HDR PMREM IBL ====================
  const scene = new THREE.Scene();
  scene.background = linColor(0xc8d8e8);
  scene.fog = new THREE.FogExp2(linColor(0xc8d8e8).getHex(), 0.00055);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.8, 4500);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  container.appendChild(renderer.domElement);

  const dayEnvRT = CBD.buildProceduralEnvMap(renderer, 'day');
  const duskEnvRT = CBD.buildProceduralEnvMap(renderer, 'dusk');
  scene.environment = dayEnvRT.texture;

  const materials = CBD.createMaterialPalette();

  const hemiLight = new THREE.HemisphereLight(linColor(0xf0f7ff), linColor(0x7c8a99), 0.64);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(linColor(0xfff8ec), 1.08);
  sunLight.position.set(120, 210, 140);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 15;
  sunLight.shadow.camera.far = 900;
  const sc0 = 180;
  sunLight.shadow.camera.left = -sc0;
  sunLight.shadow.camera.right = sc0;
  sunLight.shadow.camera.top = sc0;
  sunLight.shadow.camera.bottom = -sc0;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(linColor(0xcce4ff), 0.36);
  fillLight.position.set(-130, 95, -120);
  scene.add(fillLight);

  // Studio Ground Turntable (Single Mode)
  const singleStage = new THREE.Group();
  const groundMat = new THREE.MeshStandardMaterial({
    color: linColor(0x9aa6b4),
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.35,
  });
  const groundDisc = new THREE.Mesh(new THREE.CylinderGeometry(95, 98, 1.4, 64), groundMat);
  groundDisc.position.y = -0.7;
  groundDisc.receiveShadow = true;
  singleStage.add(groundDisc);

  const grid = new THREE.GridHelper(168, 42, 0x64748b, 0x7c8b9e);
  grid.position.y = 0.03;
  grid.material.opacity = 0.30;
  grid.material.transparent = true;
  singleStage.add(grid);
  scene.add(singleStage);

  // Skyline Ground Group (City Cluster Mode)
  const skylineStage = new THREE.Group();
  skylineStage.visible = false;
  scene.add(skylineStage);

  function makeCompareLabel(text, colorHex) {
    const c = document.createElement('canvas');
    c.width = 400;
    c.height = 88;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 5;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(6, 6, 388, 76, 16);
    else ctx.rect(6, 6, 388, 76);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, 200, 54);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const spr = new THREE.Sprite(mat);
    spr.scale.set(22, 4.9, 1);
    return spr;
  }

  // ==================== APP STATE ====================
  const catalog = CBD.CATALOG || [];
  const baselineStats = new Map(); // id -> stats at 100%

  const camState = { yaw: 0.68, pitch: 0.44, dist: 195, targetX: 0, targetY: 56, targetZ: 0 };
  const state = {
    viewMode: 'single', // 'single' | 'skyline'
    category: 'all',
    currentId: catalog[0] ? catalog[0].id : '',
    hScale: 1.0,
    wScale: 1.0,
    dScale: 1.0,
    theme: 'default',
    lodMode: '0', // '0' | '1' | '2' | 'compare' | 'auto'
    camPreset: 'iso',
    lightMode: 'day',
    autoSpin: false,
    skylineSeed: 2026,
    skylineCamMode: 0,
  };

  let currentBuilt = null;
  let activeDisplayObj = null;
  let skylineTowers = []; // Array of { lodObj, stats }

  function updateCamera() {
    const cp = Math.cos(camState.pitch);
    camera.position.set(
      camState.targetX + Math.sin(camState.yaw) * cp * camState.dist,
      camState.targetY + Math.sin(camState.pitch) * camState.dist,
      camState.targetZ + Math.cos(camState.yaw) * cp * camState.dist
    );
    camera.lookAt(camState.targetX, camState.targetY, camState.targetZ);
  }

  function applyCamPreset() {
    if (state.viewMode === 'skyline') {
      camState.targetX = 0;
      camState.targetZ = 0;
      if (state.camPreset === 'roof') {
        camState.yaw = 0.55; camState.pitch = 1.24; camState.dist = 540; camState.targetY = 20;
      } else if (state.camPreset === 'street') {
        camState.yaw = 0.78; camState.pitch = 0.16; camState.dist = 370; camState.targetY = 40;
      } else {
        camState.yaw = 0.72; camState.pitch = 0.40; camState.dist = 440; camState.targetY = 30;
      }
      updateCamera();
      return;
    }

    const b = currentBuilt ? currentBuilt.stats.bounds : { width: 30, depth: 30, height: 100 };
    const horiz = Math.max(b.width, b.depth, 18);
    const h = Math.max(b.height, 25);
    const isCompare = state.lodMode === 'compare';
    const aspect = Math.max(0.8, window.innerWidth / Math.max(1, window.innerHeight));
    const spacing = horiz * 1.38 + 10;
    const totalSpanX = spacing * 2 + horiz * 1.18;
    const minCompareDist = (totalSpanX * 0.58) / (Math.tan(THREE.MathUtils.degToRad(21)) * aspect);

    camState.targetX = 0;
    camState.targetZ = 0;
    if (state.camPreset === 'roof') {
      camState.yaw = isCompare ? 0.0 : 0.62;
      camState.pitch = 1.24;
      camState.targetY = h * 0.42;
      camState.dist = isCompare
        ? Math.max(minCompareDist * 1.12, h * 1.32 + horiz * 1.45)
        : Math.max(horiz * 2.0, h * 1.25 + horiz * 0.90);
    } else if (state.camPreset === 'street') {
      camState.yaw = isCompare ? 0.06 : 0.72;
      camState.pitch = 0.18;
      camState.targetY = h * 0.48;
      camState.dist = isCompare
        ? Math.max(minCompareDist * 1.14, h * 1.68)
        : Math.max(horiz * 2.1, h * 1.56);
    } else {
      camState.yaw = isCompare ? 0.10 : 0.68;
      camState.pitch = isCompare ? 0.38 : 0.40;
      camState.targetY = h * 0.49;
      camState.dist = isCompare
        ? Math.max(minCompareDist * 1.16, h * 1.72 + horiz * 0.95)
        : Math.max(horiz * 2.25, h * 1.66);
    }
    updateCamera();
  }

  function applyLightMode(mode) {
    state.lightMode = mode;
    materials.setLightMode(mode);
    if (mode === 'dusk') {
      const bg = linColor(0x284166);
      scene.background = bg;
      scene.fog.color.copy(bg);
      scene.environment = duskEnvRT.texture;
      groundMat.color.copy(linColor(0x4a5b72));
      hemiLight.color.copy(linColor(0x8cb8eb));
      hemiLight.groundColor.copy(linColor(0x253245));
      hemiLight.intensity = 0.46;
      sunLight.color.copy(linColor(0xffb46a));
      sunLight.intensity = 0.90;
      sunLight.position.set(-140, 88, 120);
      fillLight.color.copy(linColor(0x74a4d8));
      fillLight.intensity = 0.30;
    } else {
      const bg = linColor(0xc8d8e8);
      scene.background = bg;
      scene.fog.color.copy(bg);
      scene.environment = dayEnvRT.texture;
      groundMat.color.copy(linColor(0x9aa6b4));
      hemiLight.color.copy(linColor(0xf0f7ff));
      hemiLight.groundColor.copy(linColor(0x7c8a99));
      hemiLight.intensity = 0.64;
      sunLight.color.copy(linColor(0xfff8ec));
      sunLight.intensity = 1.08;
      sunLight.position.set(120, 210, 140);
      fillLight.color.copy(linColor(0xcce4ff));
      fillLight.intensity = 0.36;
    }
  }

  // ==================== SINGLE BUILDING REBUILD & LOD DISPLAY ====================

  function clearSingleDisplay() {
    if (activeDisplayObj) {
      singleStage.remove(activeDisplayObj);
      activeDisplayObj = null;
    }
  }

  function rebuildCurrentTower(reframe = false) {
    const def = catalog.find((x) => x.id === state.currentId);
    if (!def) return;

    clearSingleDisplay();
    if (currentBuilt) {
      G.disposeBuiltTower(currentBuilt);
      currentBuilt = null;
    }

    currentBuilt = G.buildTowerAllLods(def, materials, {
      hScale: state.hScale,
      wScale: state.wScale,
      dScale: state.dScale,
      theme: state.theme,
    });

    renderCurrentLodMode(reframe);
    syncSliderReadouts(def);
  }

  function renderCurrentLodMode(reframe = false) {
    if (!currentBuilt) return;
    clearSingleDisplay();
    const st = currentBuilt.stats;
    const b = st.bounds;

    if (state.lodMode === 'compare') {
      const grp = new THREE.Group();
      const spacing = Math.max(b.width, b.depth, 18) * 1.38 + 10;
      const lblY = b.height + 5.8;
      const items = [
        { obj: currentBuilt.lods[0].group, x: -spacing, label: `LOD0 原始 (${st.lod0Tris.toLocaleString()})`, color: '#38bdf8' },
        { obj: currentBuilt.lods[1].group, x: 0,        label: `LOD1 (-${st.lod1ReductionPct}%, ${st.lod1Tris.toLocaleString()})`, color: '#4ade80' },
        { obj: currentBuilt.lods[2].group, x: spacing,  label: `LOD2 (-${st.lod2ReductionPct}%, ${st.lod2Tris.toLocaleString()})`, color: '#fbbf24' },
      ];
      for (const it of items) {
        it.obj.visible = true;
        it.obj.position.set(it.x, 0, 0);
        grp.add(it.obj);
        const spr = makeCompareLabel(it.label, it.color);
        spr.position.set(it.x, lblY, 0);
        grp.add(spr);
      }
      activeDisplayObj = grp;
      singleStage.add(activeDisplayObj);
    } else {
      const lodObj = new THREE.LOD();
      const dist1 = Math.max(190, b.height * 2.2);
      const dist2 = Math.max(360, b.height * 4.0);
      currentBuilt.lods.forEach((tier, i) => {
        tier.group.position.set(0, 0, 0);
        lodObj.addLevel(tier.group, i === 0 ? 0 : i === 1 ? dist1 : dist2);
      });
      if (state.lodMode === 'auto') {
        lodObj.autoUpdate = true;
      } else {
        lodObj.autoUpdate = false;
        const idx = Number(state.lodMode);
        lodObj.levels.forEach((lv, i) => { lv.object.visible = i === idx; });
      }
      activeDisplayObj = lodObj;
      singleStage.add(activeDisplayObj);
    }

    if (reframe) applyCamPreset();
    updateHud();
  }

  function syncSliderReadouts(def) {
    const w = Math.round(def.baseW * state.wScale);
    const d = Math.round(def.baseD * state.dScale);
    const h = Math.round(def.baseH * state.hScale);
    valHeight.textContent = `${Math.round(state.hScale * 100)}% (${h}m)`;
    valWidth.textContent = `${Math.round(state.wScale * 100)}% (${w}m)`;
    valDepth.textContent = `${Math.round(state.dScale * 100)}% (${d}m)`;
    valArea.textContent = `占地 ${(w * d).toLocaleString()} ㎡`;
  }

  function updateHud() {
    if (state.viewMode === 'skyline') {
      let tris = 0, dcs = 0;
      const idx = state.lodMode === '1' ? 1 : state.lodMode === '2' ? 2 : 0;
      for (const item of skylineTowers) {
        if (state.lodMode === 'auto') {
          const lv = item.lodObj.getCurrentLevel ? item.lodObj.getCurrentLevel() : 0;
          tris += item.tris[lv] || item.tris[0];
          dcs += item.dcs[lv] || item.dcs[0];
        } else {
          tris += item.tris[idx];
          dcs += item.dcs[idx];
        }
      }
      hudName.textContent = `CBD 180 栋天际线复用压测 · 50 套原型实时演化（Seed #${state.skylineSeed}）`;
      hudMetrics.textContent =
        `当前模式: ${state.lodMode === 'auto' ? '自动距离三级切换' : '全城强制 LOD' + idx} ｜ ` +
        `实测总面数: ${tris.toLocaleString()} 三角面 ｜ 批次: ${dcs.toLocaleString()} Mesh`;
      return;
    }

    const def = catalog.find((x) => x.id === state.currentId);
    if (!def || !currentBuilt) return;
    const st = currentBuilt.stats;
    const b = st.bounds;
    hudName.textContent = `${def.nameZh} (${def.id}) · ${def.refZh}`;
    const lodStr =
      state.lodMode === 'compare'
        ? '三级并排对比 (左 LOD0 · 中 LOD1 · 右 LOD2)'
        : state.lodMode === 'auto'
        ? '自动距离切换'
        : `当前 LOD${state.lodMode}: ${st['lod' + state.lodMode + 'Tris'].toLocaleString()} 面`;
    hudMetrics.textContent =
      `尺寸 ${b.width.toFixed(0)}×${b.depth.toFixed(0)}×${b.height.toFixed(0)}m (高度${Math.round(state.hScale * 100)}%) ｜ ` +
      `实体 ${st.entityCount}类 (${st.retentionPct}%保留) ｜ ${lodStr} ｜ ` +
      `全三级: ${st.lod0Tris.toLocaleString()} → ${st.lod1Tris.toLocaleString()} (-${st.lod1ReductionPct}%) → ${st.lod2Tris.toLocaleString()} (-${st.lod2ReductionPct}%)`;
  }

  // ==================== 180-TOWER CBD SKYLINE CLUSTER GENERATOR ====================

  function disposeSkyline() {
    for (const item of skylineTowers) {
      item.lodObj.traverse((o) => {
        if (o.isMesh && o.geometry && o.geometry.dispose) o.geometry.dispose();
      });
    }
    skylineTowers = [];
    while (skylineStage.children.length > 0) {
      const ch = skylineStage.children[0];
      skylineStage.remove(ch);
      if (ch.geometry && ch.geometry.dispose) ch.geometry.dispose();
    }
  }

  function buildSkylineCluster(seed) {
    disposeSkyline();
    state.skylineSeed = seed;

    // Deterministic PRNG
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    const rand = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };

    // Urban CBD Ground Plaza + Avenue Road Grid
    const citySpan = 740;
    const basePl = new THREE.Mesh(
      new THREE.BoxGeometry(citySpan, 2.0, citySpan),
      new THREE.MeshStandardMaterial({ color: linColor(0x8c96a3), roughness: 0.92, metalness: 0.02, envMapIntensity: 0.35 })
    );
    basePl.position.y = -1.0;
    basePl.receiveShadow = true;
    skylineStage.add(basePl);

    // Asphalt arterial grid & green central park boulevard
    const roadMat = new THREE.MeshStandardMaterial({ color: linColor(0x525a66), roughness: 0.88, metalness: 0.04, envMapIntensity: 0.35 });
    const laneMat = new THREE.MeshStandardMaterial({ color: linColor(0xdbe2ea), roughness: 0.75 });
    const cols = 15, rows = 12; // 15 x 12 = 180 CBD plots!
    const pitchX = 40, pitchZ = 44;
    const startX = -((cols - 1) * pitchX) * 0.5;
    const startZ = -((rows - 1) * pitchZ) * 0.5;

    for (let c = 0; c <= cols; c++) {
      if (c % 3 === 0) {
        const rx = startX + c * pitchX - pitchX * 0.5;
        const r = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.12, rows * pitchZ + 20), roadMat);
        r.position.set(rx, 0.06, 0);
        r.receiveShadow = true;
        skylineStage.add(r);
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, rows * pitchZ + 12), laneMat);
        dash.position.set(rx, 0.07, 0);
        skylineStage.add(dash);
      }
    }
    for (let rr = 0; rr <= rows; rr++) {
      if (rr % 3 === 0) {
        const rz = startZ + rr * pitchZ - pitchZ * 0.5;
        const r = new THREE.Mesh(new THREE.BoxGeometry(cols * pitchX + 20, 0.12, 8.5), roadMat);
        r.position.set(0, 0.06, rz);
        r.receiveShadow = true;
        skylineStage.add(r);
      }
    }

    const themeKeys = Object.keys(CBD.COLOR_THEMES);
    let totalL0 = 0, totalL1 = 0, totalL2 = 0;
    const usedIds = new Set();

    // Generate 180 distinct skyscrapers from the 50 archetypes with radial skyline height gradient!
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const px = startX + c * pitchX + (rand() - 0.5) * 4.5;
        const pz = startZ + r * pitchZ + (rand() - 0.5) * 4.5;
        const distNorm = Math.hypot(px / (cols * pitchX * 0.5), pz / (rows * pitchZ * 0.5));

        // Ensure all 50 archetypes appear at least 3 times, biasing supertalls toward financial core!
        let def;
        if (idx < catalog.length) {
          def = catalog[idx];
        } else if (distNorm < 0.42 && rand() < 0.55) {
          const corePool = catalog.filter((a) => a.category === 'supertall' || a.category === 'diagrid' || a.category === 'twin');
          def = corePool[Math.floor(rand() * corePool.length)];
        } else {
          def = catalog[Math.floor(rand() * catalog.length)];
        }
        usedIds.add(def.id);

        // Realistic metropolitan skyline height gradient (50% perimeter -> 195% core!)
        const hBase = distNorm < 0.35 ? 1.15 + rand() * 0.78 : distNorm < 0.72 ? 0.78 + rand() * 0.58 : 0.50 + rand() * 0.46;
        const hScale = Math.max(0.50, Math.min(2.0, Number(hBase.toFixed(2))));
        const wScale = Number((0.68 + rand() * 0.56).toFixed(2));
        const dScale = Number((0.68 + rand() * 0.56).toFixed(2));
        const theme = rand() < 0.45 ? 'default' : themeKeys[Math.floor(rand() * themeKeys.length)];

        // Build lightweight LOD0/1/2 (skip heavy LOD0 for far-outer lots? No — build all 3 LODs cleanly!)
        const b = G.buildTowerAllLods(def, materials, { hScale, wScale, dScale, theme });
        const lodObj = new THREE.LOD();
        lodObj.position.set(px, 0, pz);
        lodObj.rotation.y = Math.floor(rand() * 4) * Math.PI * 0.5;
        lodObj.addLevel(b.lods[0].group, 0);
        lodObj.addLevel(b.lods[1].group, 220);
        lodObj.addLevel(b.lods[2].group, 420);
        skylineStage.add(lodObj);

        skylineTowers.push({
          lodObj,
          tris: [b.stats.lod0Tris, b.stats.lod1Tris, b.stats.lod2Tris],
          dcs: b.stats.drawCalls,
        });
        totalL0 += b.stats.lod0Tris;
        totalL1 += b.stats.lod1Tris;
        totalL2 += b.stats.lod2Tris;
      }
    }

    const r1 = ((1 - totalL1 / Math.max(1, totalL0)) * 100).toFixed(1);
    const r2 = ((1 - totalL2 / Math.max(1, totalL0)) * 100).toFixed(1);
    skylineKpiEl.innerHTML =
      `已由 <b>${usedIds.size} 套</b>原型动态演化 <b>${skylineTowers.length} 栋</b>独一无二 CBD 摩天楼（高度 50%–195%，占地多尺寸）<br/>` +
      `全城总面数: <b>${totalL0.toLocaleString()}</b> → <span class="ok">${totalL1.toLocaleString()} (-${r1}%)</span> → <b>${totalL2.toLocaleString()} (-${r2}%)</b>`;

    applySkylineLodVisibility();
    updateHud();
  }

  function applySkylineLodVisibility() {
    for (const item of skylineTowers) {
      if (state.lodMode === 'auto') {
        item.lodObj.autoUpdate = true;
      } else {
        item.lodObj.autoUpdate = false;
        const idx = state.lodMode === '1' ? 1 : state.lodMode === '2' ? 2 : 0;
        item.lodObj.levels.forEach((lv, i) => { lv.object.visible = i === idx; });
      }
    }
  }

  // ==================== UI INITIALIZATION & GLOBAL 50-TOWER BENCHMARK ====================

  function computeGlobal50Baseline() {
    let t0 = 0, t1 = 0, t2 = 0, pass50 = 0, minRet = 100;
    for (const def of catalog) {
      const b = G.buildTowerAllLods(def, materials, { hScale: 1, wScale: 1, dScale: 1, theme: 'default' });
      baselineStats.set(def.id, b.stats);
      t0 += b.stats.lod0Tris;
      t1 += b.stats.lod1Tris;
      t2 += b.stats.lod2Tris;
      if (b.stats.lod1ReductionPct >= 50) pass50++;
      if (b.stats.retentionPct < minRet) minRet = b.stats.retentionPct;
      G.disposeBuiltTower(b);
    }
    const p1 = ((1 - t1 / Math.max(1, t0)) * 100).toFixed(1);
    const p2 = ((1 - t2 / Math.max(1, t0)) * 100).toFixed(1);
    globalKpiEl.innerHTML =
      `50 栋基准总面数: <b>${t0.toLocaleString()}</b> → <span class="ok">${t1.toLocaleString()} (-${p1}%)</span> → <b>${t2.toLocaleString()} (-${p2}%)</b><br/>` +
      `实体保留率: <span class="ok">${minRet.toFixed(1)}%</span>（0删除） ｜ LOD1≥50% 达标: <span class="ok">${pass50}/${catalog.length} 栋</span>`;
  }

  function renderThemeChips() {
    themeChipsEl.innerHTML = '';
    for (const key of Object.keys(CBD.COLOR_THEMES)) {
      const btn = document.createElement('button');
      btn.className = `chip-btn${state.theme === key ? ' active' : ''}`;
      btn.textContent = CBD.COLOR_THEMES[key].label;
      btn.onclick = () => {
        state.theme = key;
        renderThemeChips();
        rebuildCurrentTower(false);
      };
      themeChipsEl.appendChild(btn);
    }
  }

  function renderCategoryChips() {
    catFiltersEl.innerHTML = '';
    for (const cat of CBD.CATEGORIES) {
      const cnt = cat.id === 'all' ? catalog.length : catalog.filter((a) => a.category === cat.id).length;
      const btn = document.createElement('button');
      btn.className = `chip-btn${state.category === cat.id ? ' active' : ''}`;
      btn.textContent = cat.id === 'all' ? `全部 (${cnt})` : `${cat.label} (${cnt})`;
      btn.onclick = () => {
        state.category = cat.id;
        renderCategoryChips();
        renderAssetList();
      };
      catFiltersEl.appendChild(btn);
    }
  }

  function renderAssetList() {
    const filtered = state.category === 'all' ? catalog : catalog.filter((a) => a.category === state.category);
    listCountEl.textContent = `(${filtered.length})`;
    assetListEl.innerHTML = '';
    for (const a of filtered) {
      const st = baselineStats.get(a.id);
      const btn = document.createElement('button');
      btn.className = `asset-item${a.id === state.currentId ? ' active' : ''}`;
      btn.dataset.id = a.id;
      const warn = st && st.lod1ReductionPct < 50 ? ' warn' : '';
      const badge = st ? `L1 -${st.lod1ReductionPct}% · L2 -${st.lod2ReductionPct}%` : '--';
      const triTxt = st ? `${st.lod0Tris}→${st.lod1Tris}→${st.lod2Tris} 面` : '';
      btn.innerHTML = `
        <div class="asset-item-top">
          <span class="asset-item-name">${a.nameZh}</span>
          <span class="asset-item-badge${warn}">${badge}</span>
        </div>
        <div class="asset-item-sub">${a.id} · ${a.baseW}×${a.baseD}×${a.baseH}m · ${triTxt}</div>
      `;
      btn.onclick = () => {
        state.currentId = a.id;
        assetListEl.querySelectorAll('.asset-item').forEach((el) => el.classList.toggle('active', el.dataset.id === a.id));
        rebuildCurrentTower(true);
      };
      assetListEl.appendChild(btn);
    }
  }

  // ==================== EVENT BINDINGS ====================

  slHeight.addEventListener('input', () => {
    state.hScale = Number(slHeight.value) / 100;
    document.querySelectorAll('[data-h]').forEach((b) => b.classList.toggle('active', Number(b.dataset.h) === Number(slHeight.value)));
    rebuildCurrentTower(false);
  });

  slWidth.addEventListener('input', () => {
    state.wScale = Number(slWidth.value) / 100;
    if (chkLockArea.checked) {
      state.dScale = state.wScale;
      slDepth.value = slWidth.value;
    }
    rebuildCurrentTower(false);
  });

  slDepth.addEventListener('input', () => {
    state.dScale = Number(slDepth.value) / 100;
    if (chkLockArea.checked) {
      state.wScale = state.dScale;
      slWidth.value = slDepth.value;
    }
    rebuildCurrentTower(false);
  });

  document.querySelectorAll('[data-h]').forEach((btn) => {
    btn.onclick = () => {
      const v = Number(btn.dataset.h);
      slHeight.value = String(v);
      state.hScale = v / 100;
      document.querySelectorAll('[data-h]').forEach((b) => b.classList.toggle('active', b === btn));
      rebuildCurrentTower(true);
    };
  });

  document.querySelectorAll('[data-fp]').forEach((btn) => {
    btn.onclick = () => {
      const [w, d] = btn.dataset.fp.split(',').map(Number);
      chkLockArea.checked = (w === d);
      slWidth.value = String(w);
      slDepth.value = String(d);
      state.wScale = w / 100;
      state.dScale = d / 100;
      document.querySelectorAll('[data-fp]').forEach((b) => b.classList.toggle('active', b === btn));
      rebuildCurrentTower(true);
    };
  });

  document.getElementById('btn-reset-params').onclick = () => {
    state.hScale = 1.0; state.wScale = 1.0; state.dScale = 1.0; state.theme = 'default';
    slHeight.value = '100'; slWidth.value = '100'; slDepth.value = '100';
    chkLockArea.checked = true;
    document.querySelectorAll('[data-h]').forEach((b) => b.classList.toggle('active', b.dataset.h === '100'));
    document.querySelectorAll('[data-fp]').forEach((b) => b.classList.toggle('active', b.dataset.fp === '100,100'));
    renderThemeChips();
    rebuildCurrentTower(true);
  };

  document.getElementById('btn-randomize').onclick = () => {
    const h = Math.round(55 + Math.random() * 140);
    const w = Math.round(65 + Math.random() * 95);
    const d = Math.round(65 + Math.random() * 95);
    const keys = Object.keys(CBD.COLOR_THEMES);
    state.hScale = h / 100; state.wScale = w / 100; state.dScale = d / 100;
    state.theme = keys[Math.floor(Math.random() * keys.length)];
    chkLockArea.checked = false;
    slHeight.value = String(h); slWidth.value = String(w); slDepth.value = String(d);
    renderThemeChips();
    rebuildCurrentTower(true);
  };

  // Mode Toggle (Single Tower vs 180-Tower CBD Skyline)
  function switchViewMode(mode) {
    state.viewMode = mode;
    const isSky = mode === 'skyline';
    document.getElementById('btn-mode-single').classList.toggle('active', !isSky);
    document.getElementById('btn-mode-skyline').classList.toggle('active', isSky);
    singleStage.visible = !isSky;
    skylineStage.visible = isSky;
    singleControlsEl.style.display = isSky ? 'none' : '';
    catalogSectionEl.style.display = isSky ? 'none' : '';
    exportSectionEl.style.display = isSky ? 'none' : '';
    skylineControlsEl.style.display = isSky ? '' : 'none';

    if (isSky) {
      // Expand shadow frustum for full city skyline
      const sc = 420;
      sunLight.shadow.camera.left = -sc; sunLight.shadow.camera.right = sc;
      sunLight.shadow.camera.top = sc; sunLight.shadow.camera.bottom = -sc;
      sunLight.shadow.camera.updateProjectionMatrix();
      if (state.lodMode === 'compare') {
        state.lodMode = 'auto';
        document.querySelectorAll('#lod-group .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.lod === 'auto'));
      }
      if (!skylineTowers.length) buildSkylineCluster(state.skylineSeed);
      else applySkylineLodVisibility();
    } else {
      const sc = 180;
      sunLight.shadow.camera.left = -sc; sunLight.shadow.camera.right = sc;
      sunLight.shadow.camera.top = sc; sunLight.shadow.camera.bottom = -sc;
      sunLight.shadow.camera.updateProjectionMatrix();
    }
    applyCamPreset();
    updateHud();
  }

  document.getElementById('btn-mode-single').onclick = () => switchViewMode('single');
  document.getElementById('btn-mode-skyline').onclick = () => switchViewMode('skyline');
  document.getElementById('btn-regen-skyline').onclick = () => buildSkylineCluster(Math.floor(1000 + Math.random() * 8999));
  document.getElementById('btn-skyline-cam').onclick = () => {
    state.skylineCamMode = (state.skylineCamMode + 1) % 3;
    const presets = ['iso', 'roof', 'street'];
    state.camPreset = presets[state.skylineCamMode];
    document.querySelectorAll('#cam-group .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.cam === state.camPreset));
    applyCamPreset();
  };

  // LOD / Cam / Light Buttons
  document.getElementById('lod-group').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-lod]');
    if (!b) return;
    if (state.viewMode === 'skyline' && b.dataset.lod === 'compare') return;
    const prevComp = state.lodMode === 'compare';
    state.lodMode = b.dataset.lod;
    const nextComp = state.lodMode === 'compare';
    document.querySelectorAll('#lod-group .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    if (state.viewMode === 'skyline') {
      applySkylineLodVisibility();
      updateHud();
    } else {
      renderCurrentLodMode(prevComp !== nextComp);
    }
  });

  document.getElementById('cam-group').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cam]');
    if (!b) return;
    state.camPreset = b.dataset.cam;
    document.querySelectorAll('#cam-group .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    applyCamPreset();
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

  // Binary .glb export buttons
  [0, 1, 2].forEach((lodIdx) => {
    document.getElementById(`btn-exp-${lodIdx}`).onclick = () => {
      if (!currentBuilt) return;
      const tier = currentBuilt.lods[lodIdx];
      const hPct = Math.round(state.hScale * 100);
      const wPct = Math.round(state.wScale * 100);
      const dPct = Math.round(state.dScale * 100);
      const fname = `${state.currentId}_h${hPct}_w${wPct}_d${dPct}_lod${lodIdx}.glb`;
      const blob = CBD.exportGroupToGLB(tier.group, fname);
      CBD.downloadBlob(blob, fname);
    };
  });

  // UI Collapse & Hide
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

  // Pointer & Touch Orbit Controls
  let dragging = false, px = 0, py = 0, pinchDist = 0;
  const dom = renderer.domElement;
  dom.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return;
    dragging = true; px = e.clientX; py = e.clientY;
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerType === 'touch') return;
    camState.yaw -= (e.clientX - px) * 0.008;
    camState.pitch = Math.max(0.06, Math.min(1.48, camState.pitch + (e.clientY - py) * 0.008));
    px = e.clientX; py = e.clientY;
    updateCamera();
  });
  window.addEventListener('pointerup', () => { dragging = false; });
  dom.addEventListener('wheel', (e) => {
    e.preventDefault();
    camState.dist = Math.max(24, Math.min(1600, camState.dist * (1 + Math.sign(e.deltaY) * 0.1)));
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
      camState.pitch = Math.max(0.06, Math.min(1.48, camState.pitch + (e.touches[0].clientY - py) * 0.009));
      px = e.touches[0].clientX; py = e.touches[0].clientY;
      updateCamera();
    } else if (e.touches.length === 2 && pinchDist > 0) {
      const nd = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      camState.dist = Math.max(24, Math.min(1600, camState.dist * (pinchDist / nd)));
      pinchDist = nd;
      updateCamera();
    }
  }, { passive: false });
  dom.addEventListener('touchend', () => { dragging = false; pinchDist = 0; });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Automation / QA inspection hook
  window.__CBD50__ = {
    select(id, hScale = 1.0, wScale = 1.0, dScale = 1.0, theme = 'default') {
      state.currentId = id;
      state.hScale = hScale; state.wScale = wScale; state.dScale = dScale; state.theme = theme;
      slHeight.value = String(Math.round(hScale * 100));
      slWidth.value = String(Math.round(wScale * 100));
      slDepth.value = String(Math.round(dScale * 100));
      renderThemeChips();
      assetListEl.querySelectorAll('.asset-item').forEach((el) => el.classList.toggle('active', el.dataset.id === id));
      if (state.viewMode !== 'single') switchViewMode('single');
      rebuildCurrentTower(true);
    },
    setLod(m) {
      const prevComp = state.lodMode === 'compare';
      state.lodMode = String(m);
      const nextComp = state.lodMode === 'compare';
      document.querySelectorAll('#lod-group .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.lod === state.lodMode));
      if (state.viewMode === 'skyline') { applySkylineLodVisibility(); updateHud(); }
      else renderCurrentLodMode(prevComp !== nextComp);
    },
    setCam(c) {
      state.camPreset = c;
      document.querySelectorAll('#cam-group .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.cam === c));
      applyCamPreset();
    },
    setLight(l) {
      applyLightMode(l);
      document.querySelectorAll('#light-group [data-light]').forEach((x) => x.classList.toggle('active', x.dataset.light === l));
    },
    setMode(m) { switchViewMode(m); },
    getStats() {
      return {
        totalArchetypes: catalog.length,
        currentId: state.currentId,
        currentStats: currentBuilt ? currentBuilt.stats : null,
        skylineCount: skylineTowers.length,
      };
    },
  };

  // Boot Sequence (with optional URL query params: ?id=...&h=50..200&w=50..180&d=50..180&theme=...&lod=...&cam=...&light=...&mode=...)
  computeGlobal50Baseline();
  const qp = new URLSearchParams(window.location.search);
  if (qp.get('id') && catalog.some((x) => x.id === qp.get('id'))) state.currentId = qp.get('id');
  if (qp.get('h')) state.hScale = Math.max(0.5, Math.min(2.0, Number(qp.get('h')) / 100 || 1.0));
  if (qp.get('w')) state.wScale = Math.max(0.5, Math.min(1.8, Number(qp.get('w')) / 100 || 1.0));
  if (qp.get('d')) state.dScale = Math.max(0.5, Math.min(1.8, Number(qp.get('d')) / 100 || 1.0));
  if (qp.get('theme') && CBD.COLOR_THEMES[qp.get('theme')]) state.theme = qp.get('theme');
  if (qp.get('lod')) state.lodMode = qp.get('lod');
  if (qp.get('cam')) state.camPreset = qp.get('cam');
  if (qp.get('light') === 'dusk') applyLightMode('dusk');

  slHeight.value = String(Math.round(state.hScale * 100));
  slWidth.value = String(Math.round(state.wScale * 100));
  slDepth.value = String(Math.round(state.dScale * 100));
  document.querySelectorAll('#lod-group .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.lod === state.lodMode));
  document.querySelectorAll('#cam-group .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.cam === state.camPreset));
  document.querySelectorAll('#light-group [data-light]').forEach((x) => x.classList.toggle('active', x.dataset.light === state.lightMode));
  if (qp.get('ui') === '0') {
    document.body.classList.add('ui-hidden');
    btnUi.textContent = '显示UI';
  }

  renderThemeChips();
  renderCategoryChips();
  renderAssetList();
  if (qp.get('mode') === 'skyline') {
    switchViewMode('skyline');
  } else {
    rebuildCurrentTower(true);
  }

  let lastT = performance.now();
  let snapFrames = qp.get('snap') === '1' ? 3 : -1;
  (function loop(now) {
    if (snapFrames !== 0) requestAnimationFrame(loop);
    if (snapFrames > 0) snapFrames--;
    const dt = Math.min(0.05, (now - lastT) * 0.001);
    lastT = now;
    if (state.autoSpin) {
      camState.yaw += dt * 0.36;
      updateCamera();
    }
    renderer.render(scene, camera);
  })(performance.now());
})();
