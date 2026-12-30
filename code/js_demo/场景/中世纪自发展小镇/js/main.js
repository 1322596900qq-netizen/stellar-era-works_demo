// js/main.js
// Master Bootstrap for 中世纪自发展小镇 V2.0
// (Latent Masterplan Sparse->Dense Evolution + Native BayTerrainField Fractal Mountains/Lakes + 100% Door-to-Road + Live Player Local Rebake)
(async function () {
  'use strict';

  const cfg = window.MedievalTownConfig;
  const viewport = document.getElementById('viewport');
  const labelsLayer = document.getElementById('world-labels');
  const loadingOverlay = document.getElementById('loading-overlay');
  const loadingBar = document.getElementById('loading-bar');
  const loadingSub = document.getElementById('loading-sub');
  const bottomPresetsEl = document.getElementById('bottom-presets');
  const placementBanner = document.getElementById('placement-banner');
  const placementHint = document.getElementById('placement-hint');
  const minimapPanel = document.getElementById('minimap-panel');
  const minimapCanvas = document.getElementById('minimap-canvas');
  const minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;

  const linColor = (hex) => new THREE.Color(hex).convertSRGBToLinear();

  // 1. WebGL Renderer (ACESFilmic + sRGB + Soft Shadows + Local Clipping Planes)
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = true;
  viewport.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = linColor(0xb6d6e8);
  scene.fog = new THREE.FogExp2(0xc4dfee, 0.00042);

  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.8, 28000);
  const controller = new window.MedievalAssets.DioramaCameraController(camera, renderer.domElement);
  controller.minDistance = 8.0;
  controller.maxDistance = 4200;
  controller.panLimit = 4500;
  controller.goalTarget.set(0, 2, 0);
  controller.goalDistance = 112;
  controller.goalYaw = 0.56;
  controller.goalPitch = 0.58;
  controller.applyImmediate();

  // 2. Offline Procedural Sky IBL (Day & Dusk)
  function buildEnv(mode) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const isDusk = mode === 'dusk';
    const domeGeo = new THREE.SphereGeometry(50, 24, 14);
    const pos = domeGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const cTop = linColor(isDusk ? 0x1e3259 : 0x5ca4e2).multiplyScalar(isDusk ? 1.0 : 1.25);
    const cMid = linColor(isDusk ? 0x7b6787 : 0xb5dbf6).multiplyScalar(isDusk ? 1.2 : 1.45);
    const cHor = linColor(isDusk ? 0xf59f58 : 0xf4efe2).multiplyScalar(isDusk ? 1.8 : 1.6);
    const cGnd = linColor(isDusk ? 0x2a3524 : 0x678550).multiplyScalar(isDusk ? 0.55 : 0.82);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const ny = pos.getY(i) / 50;
      if (ny >= 0.35) tmp.copy(cMid).lerp(cTop, (ny - 0.35) / 0.65);
      else if (ny >= 0) tmp.copy(cHor).lerp(cMid, ny / 0.35);
      else tmp.copy(cHor).lerp(cGnd, Math.min(1, -ny / 0.4));
      cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
    }
    domeGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    envScene.add(new THREE.Mesh(domeGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    domeGeo.dispose();
    return rt;
  }

  const dayEnv = buildEnv('day');
  const duskEnv = buildEnv('dusk');
  scene.environment = dayEnv.texture;

  const hemiLight = new THREE.HemisphereLight(linColor(0xeef6ff), linColor(0x557543), 0.68);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(linColor(0xfff1d6), 1.48);
  sunLight.position.set(85, 138, 76);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 520;
  const sc = 175;
  sunLight.shadow.camera.left = -sc; sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc; sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(linColor(0x9ac7f0), 0.36);
  fillLight.position.set(-70, 52, -62);
  scene.add(fillLight);

  let isDusk = false;
  function applyLight() {
    scene.environment = isDusk ? duskEnv.texture : dayEnv.texture;
    scene.background = linColor(isDusk ? 0x3b4863 : 0xb6d6e8);
    scene.fog.color.copy(linColor(isDusk ? 0x51586e : 0xc4dfee));
    sunLight.color.copy(linColor(isDusk ? 0xffa04a : 0xfff1d6));
    sunLight.intensity = isDusk ? 1.15 : 1.48;
    hemiLight.intensity = isDusk ? 0.38 : 0.68;
  }

  // 3. Initialize 3D Fractal BayTerrainField + 6-Tier Forest + 3-Tier Buildings + 3-Tier Characters
  let currentSeed = 1388;
  const mats = window.MedievalAssets.createMaterials();
  const worldMap = new window.MegaWorldAndForest(scene, mats);

  loadingSub.textContent = '构建原生 Gemini06 BayTerrainField 分形山脉、自然湖泊与 6 层 LOD 森林...';
  loadingBar.style.width = '18%';
  worldMap.buildTerrainAndWilderness([{ x: 0, z: 0, clearR: 440 }], { seed: currentSeed });

  const buildingSys = new window.BuildingConstructionSystem(scene, worldMap, labelsLayer);
  await buildingSys.preloadAssets((done, total, id) => {
    const pct = 20 + Math.round((done / Math.max(1, total)) * 68);
    loadingBar.style.width = `${pct}%`;
    loadingSub.textContent = `加载 Sculta 中世纪 LOD0–LOD2 GLB (${done}/${total}): ${id}`;
  });

  loadingSub.textContent = '初始化城镇人物 v3.0 3层 LOD 职业角色与暗线骨架模拟...';
  loadingBar.style.width = '94%';
  const crowdSys = new window.VillagerAndWagonRendererLOD3(scene, worldMap, buildingSys);
  crowdSys.init();

  let worldSim = new window.WorldSimulation(worldMap);
  let activeLandmarkTool = null;
  let manualRotOffset = 0;
  let lastHoverWorld = null;
  let pointerDownPos = null;

  function initPrimaryTown(seed) {
    const targetSeed = seed != null ? Number(seed) : currentSeed;
    const seedChanged = targetSeed !== currentSeed;
    currentSeed = targetSeed;

    cancelPlacementMode();
    buildingSys.resetVisuals();
    worldMap.trees.length = 0;
    worldMap.berryBushes.length = 0;
    worldMap.quarryNodes.length = 0;
    while (worldMap.propsGroup.children.length > 0) {
      worldMap.propsGroup.remove(worldMap.propsGroup.children[0]);
    }
    worldMap.telemetry.totalFelled = 0;
    worldMap.telemetry.totalPlanted = 0;
    worldMap.telemetry.urbanClearedTrees = 0;

    if (seedChanged) {
      worldMap.buildTerrainAndWilderness([{ x: 0, z: 0, clearR: 440 }], { seed: currentSeed });
    }

    worldSim = new window.WorldSimulation(worldMap);
    worldSim.spawnFaction({
      id: 'oakvale',
      name: '橡木谷自治镇',
      color: '#d97724',
      centerX: 0,
      centerZ: 0,
      seed: currentSeed,
      isAI: true,
    });
    updateStageButtons(1);
    updateRebakeStatus();
  }
  try {
    initPrimaryTown(currentSeed);
  } catch (err) {
    console.error('[MedievalTown] Startup initialization error:', err);
    loadingSub.textContent = `初始化失败: ${err && err.message ? err.message : err}`;
    throw err;
  }

  loadingBar.style.width = '100%';
  setTimeout(() => {
    loadingOverlay.classList.add('hidden');
    setTimeout(() => { loadingOverlay.style.display = 'none'; }, 400);
  }, 150);

  // 4. Camera Helpers & Presets
  function flyTo(x, z, dist, yaw, pitch) {
    controller.autoOrbit = false;
    const y = worldMap.getHeight(x, z) + 2.5;
    controller.goalTarget.set(x, y, z);
    controller.goalDistance = dist;
    if (yaw != null) controller.goalYaw = yaw;
    if (pitch != null) controller.goalPitch = pitch;
  }

  function jumpToAltitude(altM) {
    controller.autoOrbit = false;
    const f = worldSim.getPrimaryFaction();
    const cx = f ? f.centerX : 0;
    const cz = f ? f.centerZ : 0;
    const gy = worldMap.getHeight(cx, cz);
    controller.goalTarget.set(cx, gy + 2, cz);
    const pitch = altM >= 1000 ? 1.05 : (altM >= 450 ? 0.92 : (altM >= 180 ? 0.76 : 0.56));
    const dist = Math.max(12, Math.min(controller.maxDistance, altM / Math.sin(pitch)));
    controller.goalPitch = pitch;
    controller.goalDistance = dist;
    controller.goalYaw = 0.55;
  }

  function focusStreetDoors() {
    const f = worldSim.getPrimaryFaction();
    if (!f) return;
    // Fly right down to a lively street with built rowhouses facing a cobblestone street!
    const house = f.buildings.find((b) => b.state === 'built' && b.frontTier === 'major' && !b.isPlayerLandmark)
      || f.buildings.find((b) => b.state === 'built')
      || f.buildings[0];
    if (house) {
      const fx = house.x + Math.sin(house.rot || 0) * 6;
      const fz = house.z + Math.cos(house.rot || 0) * 6;
      flyTo(fx, fz, 34, (house.rot || 0) + 0.55, 0.42);
    } else {
      flyTo(0, 0, 52, 0.52, 0.44);
    }
  }

  function focusActiveSite() {
    const f = worldSim.getPrimaryFaction();
    if (!f) return;
    const site = f.buildings.find((b) => b.isPlayerLandmark)
      || f.buildings.find((b) => b.state === 'constructing')
      || f.buildings.find((b) => b.state === 'blueprint')
      || f.buildings[0];
    if (site) flyTo(site.x, site.z, site.isPlayerLandmark ? 85 : 28, 0.52, 0.46);
    else flyTo(0, 0, 62, 0.52, 0.48);
  }

  function focusQuarryMasonry() {
    const f = worldSim.getPrimaryFaction();
    if (!f) return;
    const mason = f.buildings.find((b) => b.typeId === 'res_stonecutter_camp' || b.typeId === 'res_shaft_mine');
    if (mason) flyTo(mason.x, mason.z, 46, 0.54, 0.46);
    else flyTo(f.anchors.quarryCenter.x, f.anchors.quarryCenter.z, 68, 0.54, 0.52);
  }

  function focusForestry() {
    const f = worldSim.getPrimaryFaction();
    if (!f) return;
    const camp = f.buildings.find((b) => b.typeId === 'res_logging_camp' || b.typeId === 'res_forester_lodge');
    if (camp) flyTo(camp.x, camp.z, 48, 0.48, 0.46);
    else flyTo(f.anchors.forestryCenter.x, f.anchors.forestryCenter.z, 68, 0.48, 0.48);
  }

  function focusLogisticsWagon() {
    const f = worldSim.getPrimaryFaction();
    if (!f) return;
    if (f.wagons.length > 0) {
      const w = f.wagons[0];
      flyTo(w.x, w.z, 30, 0.58, 0.42);
      return;
    }
    const hub = f.buildings.find((b) => b.typeId === 'log_wagon_post' || b.typeId === 'log_storehouse');
    if (hub) flyTo(hub.x, hub.z, 38, 0.52, 0.46);
    else flyTo(0, 0, 56, 0.52, 0.48);
  }

  const PRESETS = [
    { id: 'overview', label: '🗺️ 小镇全景',      fn: () => flyTo(0, 0, 195, 0.56, 0.68) },
    { id: 'aerial',   label: '🦅 老城高空俯瞰',  fn: () => flyTo(0, 0, 580, 0.25, 1.06) },
    { id: 'doors',    label: '🚪 临街门向特写',  fn: focusStreetDoors },
    { id: 'site',     label: '📐 地标/施工特写', fn: focusActiveSite },
    { id: 'quarry',   label: '⛏️ 山麓采石场',    fn: focusQuarryMasonry },
    { id: 'forest',   label: '🪓 伐木林区',      fn: focusForestry },
    { id: 'wagon',    label: '🛒 马车物流',      fn: focusLogisticsWagon },
    { id: 'orbit',    label: '⟳ 环绕巡礼',       fn: () => { controller.autoOrbit = !controller.autoOrbit; } },
  ];

  const sheetHandle = document.createElement('button');
  sheetHandle.type = 'button';
  sheetHandle.className = 'bottom-sheet-handle';
  sheetHandle.innerHTML = '<span>▼</span><span>收起视角</span>';
  const presetsBody = document.createElement('div');
  presetsBody.className = 'presets-body';
  bottomPresetsEl.appendChild(sheetHandle);
  bottomPresetsEl.appendChild(presetsBody);

  function setSheetCollapsed(flag) {
    bottomPresetsEl.classList.toggle('sheet-collapsed', !!flag);
    sheetHandle.innerHTML = flag ? '<span>▲</span><span>展开视角</span>' : '<span>▼</span><span>收起视角</span>';
  }
  sheetHandle.addEventListener('click', () => setSheetCollapsed(!bottomPresetsEl.classList.contains('sheet-collapsed')));
  if (window.innerWidth <= 820) setSheetCollapsed(true);

  PRESETS.forEach((p) => {
    const b = document.createElement('button');
    b.className = 'btn-ghost';
    b.textContent = p.label;
    b.dataset.preset = p.id;
    b.addEventListener('click', () => {
      presetsBody.querySelectorAll('.btn-ghost').forEach((x) => x.classList.toggle('active', x === b));
      p.fn();
    });
    presetsBody.appendChild(b);
  });

  // 5. Interactive Player Large-Building Intervention Mode (Real-time Terrain Raycast + Local Rebake!)
  const raycaster = new THREE.Raycaster();
  const mouseNdc = new THREE.Vector2();

  const landmarkToolsEl = document.getElementById('landmark-tools');
  if (landmarkToolsEl && cfg.PLAYER_LANDMARK_TOOLS) {
    cfg.PLAYER_LANDMARK_TOOLS.forEach((tool) => {
      const btn = document.createElement('button');
      btn.className = 'landmark-btn';
      btn.dataset.toolId = tool.toolId;
      btn.title = tool.desc;
      btn.innerHTML = `<span>${tool.icon} ${tool.label}</span><small>${Math.round(tool.w)}×${Math.round(tool.d)}m</small>`;
      btn.addEventListener('click', () => {
        if (activeLandmarkTool && activeLandmarkTool.toolId === tool.toolId) {
          cancelPlacementMode();
        } else {
          enterPlacementMode(tool);
        }
      });
      landmarkToolsEl.appendChild(btn);
    });
  }

  function enterPlacementMode(tool) {
    activeLandmarkTool = tool;
    manualRotOffset = 0;
    document.querySelectorAll('.landmark-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.toolId === tool.toolId);
    });
    if (placementBanner) {
      placementBanner.classList.remove('hidden');
      placementHint.innerHTML = `${tool.icon} 正在选址 <b>${tool.label}</b>（${Math.round(tool.w)}×${Math.round(tool.d)}m）· <b>按 R 旋转正门（金色箭头）</b> · 左键落子触发局部重算`;
    }
    renderer.domElement.style.cursor = 'crosshair';
  }

  function cancelPlacementMode() {
    activeLandmarkTool = null;
    lastHoverWorld = null;
    buildingSys.clearPlacementPreview();
    document.querySelectorAll('.landmark-btn').forEach((b) => b.classList.remove('active'));
    if (placementBanner) placementBanner.classList.add('hidden');
    renderer.domElement.style.cursor = 'default';
  }

  function raycastTerrainAtClient(clientX, clientY) {
    if (!worldMap.terrainMesh) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    mouseNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    mouseNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouseNdc, camera);
    const hits = raycaster.intersectObject(worldMap.terrainMesh, false);
    if (hits && hits.length > 0) return hits[0].point;
    return null;
  }

  function refreshPlacementPreview() {
    if (!activeLandmarkTool || !lastHoverWorld) return;
    const f = worldSim.getPrimaryFaction();
    if (!f) return;
    const x = lastHoverWorld.x;
    const z = lastHoverWorld.z;
    const rot = f.computeSuggestedLandmarkRot(x, z) + manualRotOffset;
    const valid = f.canPlacePlayerLandmark(activeLandmarkTool, x, z, rot);
    buildingSys.setPlacementPreview(activeLandmarkTool, x, z, rot, valid);
  }

  renderer.domElement.addEventListener('pointermove', (ev) => {
    if (!activeLandmarkTool) return;
    const pt = raycastTerrainAtClient(ev.clientX, ev.clientY);
    if (pt) {
      lastHoverWorld = pt;
      refreshPlacementPreview();
    }
  });

  renderer.domElement.addEventListener('pointerdown', (ev) => {
    if (!activeLandmarkTool) return;
    if (ev.button === 2) {
      cancelPlacementMode();
      return;
    }
    if (ev.button === 0) {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    }
  });

  renderer.domElement.addEventListener('pointerup', (ev) => {
    if (!activeLandmarkTool || ev.button !== 0 || !pointerDownPos) return;
    const moveDist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
    pointerDownPos = null;
    if (moveDist > 6) return; // User was orbiting the camera, not clicking to place!

    const pt = raycastTerrainAtClient(ev.clientX, ev.clientY);
    if (!pt) return;
    const f = worldSim.getPrimaryFaction();
    if (!f) return;
    const rot = f.computeSuggestedLandmarkRot(pt.x, pt.z) + manualRotOffset;
    if (!f.canPlacePlayerLandmark(activeLandmarkTool, pt.x, pt.z, rot)) {
      f.pushLog('⚠️ 此处位于山体/湖泊/资源禁建区或距离其他地标过近，请移至平地落子！', worldSim.simDay);
      return;
    }

    const placed = f.placePlayerLandmark(activeLandmarkTool, pt.x, pt.z, rot, worldSim.simDay);
    if (placed) {
      worldMap.rebuildRoadsFromFactions(worldSim.factions);
      f.roadsDirty = false;
      updateRebakeStatus();
      cancelPlacementMode();
      flyTo(placed.x, placed.z, 95, (placed.rot || 0) + 0.55, 0.52);
    }
  });

  window.addEventListener('keydown', (ev) => {
    if (!activeLandmarkTool) return;
    if (ev.key === 'r' || ev.key === 'R') {
      manualRotOffset += Math.PI * 0.25;
      refreshPlacementPreview();
    } else if (ev.key === 'Escape') {
      cancelPlacementMode();
    }
  });

  document.getElementById('btn-rotate-preview')?.addEventListener('click', () => {
    manualRotOffset += Math.PI * 0.25;
    refreshPlacementPreview();
  });
  document.getElementById('btn-cancel-preview')?.addEventListener('click', cancelPlacementMode);

  // 6. Stage Evolution Buttons, Seed Switcher & Inspection Toggles
  function updateStageButtons(stage) {
    document.querySelectorAll('.stage-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.stage) === stage);
    });
    const badge = document.getElementById('lbl-stage-badge');
    if (badge) {
      badge.textContent = stage === 1 ? '阶段1·稀疏小村' : (stage === 2 ? '阶段2·半紧密集镇' : '阶段3·致密中世纪老城');
    }
  }

  function updateRebakeStatus() {
    const f = worldSim.getPrimaryFaction();
    const el = document.getElementById('rebake-status');
    const cntEl = document.getElementById('lbl-landmark-cnt');
    if (!f) return;
    if (cntEl) cntEl.textContent = `已放 ${f.playerLandmarks.length} 座`;
    if (el) {
      if (f.lastRebakeSummary) {
        const s = f.lastRebakeSummary;
        el.innerHTML = `最近重算【${s.landmarkName}】：圈外冻结 <b>${s.retentionPct}%</b> · 拆旧路 ${s.removedCount} · 新建绕行 ${s.addedCount} · 重排临街屋 ${s.repackedCount}（100%门朝路）`;
      } else {
        el.textContent = '点击上方奇观→悬停地形选址→左键落子，仅局部重算圈内路网与临街屋！';
      }
    }
  }

  document.querySelectorAll('.stage-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetStage = Number(btn.dataset.stage);
      const f = worldSim.getPrimaryFaction();
      if (!f) return;
      if (targetStage < f.morphologyStage) {
        // Rewind cleanly to requested earlier stage on same seed
        initPrimaryTown(currentSeed);
        const nf = worldSim.getPrimaryFaction();
        if (targetStage >= 1) nf.advanceToStage(targetStage, worldSim.simDay);
      } else {
        f.advanceToStage(targetStage, worldSim.simDay);
      }
      worldMap.rebuildRoadsFromFactions(worldSim.factions);
      worldSim.getPrimaryFaction().roadsDirty = false;
      updateStageButtons(targetStage);
      flyTo(0, 0, targetStage === 1 ? 125 : (targetStage === 2 ? 235 : 460), 0.52, targetStage === 3 ? 0.92 : 0.66);
    });
  });

  document.getElementById('seed-select')?.addEventListener('change', (ev) => {
    const newSeed = Number(ev.target.value);
    const curSp = worldSim.speed;
    initPrimaryTown(newSeed);
    worldSim.speed = curSp;
    flyTo(0, 0, 140, 0.56, 0.62);
  });

  document.getElementById('btn-finish-landmarks')?.addEventListener('click', () => {
    const f = worldSim.getPrimaryFaction();
    if (f) f.finishPlayerLandmarks(worldSim.simDay);
  });

  document.getElementById('btn-toggle-latent')?.addEventListener('click', (e) => {
    const next = !worldMap.showLatentOverlay;
    worldMap.setLatentOverlayVisible(next);
    e.currentTarget.classList.toggle('active', next);
  });

  document.getElementById('btn-toggle-door-arrows')?.addEventListener('click', (e) => {
    buildingSys.showDoorArrows = !buildingSys.showDoorArrows;
    e.currentTarget.classList.toggle('active', buildingSys.showDoorArrows);
  });

  let showMinimap = true;
  document.getElementById('btn-toggle-minimap')?.addEventListener('click', (e) => {
    showMinimap = !showMinimap;
    if (minimapPanel) minimapPanel.classList.toggle('hidden', !showMinimap);
    e.currentTarget.classList.toggle('active', showMinimap);
  });

  // Minimap click-to-fly!
  const MINIMAP_HALF_SPAN = 640; // covers [-640m .. +640m] around center
  if (minimapCanvas) {
    minimapCanvas.addEventListener('click', (ev) => {
      const rect = minimapCanvas.getBoundingClientRect();
      const nx = (ev.clientX - rect.left) / rect.width;
      const nz = (ev.clientY - rect.top) / rect.height;
      const wx = (nx * 2 - 1) * MINIMAP_HALF_SPAN;
      const wz = (nz * 2 - 1) * MINIMAP_HALF_SPAN;
      flyTo(wx, wz, Math.min(260, Math.max(48, controller.distance)), controller.yaw, Math.max(0.45, controller.pitch));
    });
  }

  // 7. Build Static LOD Telemetry Tables
  const treeTbody = document.getElementById('lod-tree-tbody');
  treeTbody.innerHTML = cfg.LOD_CONFIG.treeTiers.map((t) => `
    <tr data-tlod="${t.lod}">
      <td><b>${t.label}</b></td>
      <td id="tlod-cnt-${t.lod}">0</td>
      <td id="tlod-tri-${t.lod}">0</td>
      <td>${t.range}</td>
      <td><button class="lod-jump-btn" data-jump-alt="${t.jumpAlt}">↗${t.jumpAlt}m</button></td>
    </tr>
  `).join('');

  const bldgTbody = document.getElementById('lod-bldg-tbody');
  bldgTbody.innerHTML = cfg.LOD_CONFIG.bldgTiers.map((t) => `
    <tr data-blod="${t.lod}">
      <td><b>${t.label}</b></td>
      <td id="blod-cnt-${t.lod}">0</td>
      <td id="blod-tri-${t.lod}">0</td>
      <td>${t.range}</td>
      <td><button class="lod-jump-btn" data-jump-alt="${t.jumpAlt}">↗${t.jumpAlt}m</button></td>
    </tr>
  `).join('');

  const charTbody = document.getElementById('lod-char-tbody');
  charTbody.innerHTML = cfg.LOD_CONFIG.charTiers.map((t) => `
    <tr data-clod="${t.lod}">
      <td><b>${t.label}</b></td>
      <td id="clod-cnt-${t.lod}">0</td>
      <td style="font-size:9.5px;color:#cbd5e1;">${t.desc}</td>
      <td id="clod-tri-${t.lod}">0</td>
      <td>${t.range}</td>
    </tr>
  `).join('');

  document.querySelectorAll('[data-jump-alt]').forEach((btn) => {
    btn.addEventListener('click', () => jumpToAltitude(parseFloat(btn.dataset.jumpAlt)));
  });

  // 8. Speed, Reset & HUD Collapse Wiring
  document.querySelectorAll('[data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sp = Number(btn.dataset.speed);
      worldSim.speed = sp;
      document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('active', Number(b.dataset.speed) === sp));
    });
  });

  document.getElementById('btn-reset-town').addEventListener('click', () => {
    const curSp = worldSim.speed;
    initPrimaryTown(currentSeed);
    worldSim.speed = curSp;
    flyTo(0, 0, 112, 0.56, 0.58);
  });

  document.getElementById('btn-toggle-labels').addEventListener('click', (e) => {
    buildingSys.showLabels = !buildingSys.showLabels;
    e.currentTarget.classList.toggle('active', buildingSys.showLabels);
    labelsLayer.style.display = buildingSys.showLabels ? 'block' : 'none';
  });

  document.getElementById('btn-light-toggle').addEventListener('click', () => {
    isDusk = !isDusk;
    applyLight();
  });

  document.getElementById('btn-collapse-left').addEventListener('click', (e) => {
    const p = document.getElementById('hud-left');
    const c = p.classList.toggle('collapsed');
    e.currentTarget.textContent = c ? '展开' : '收起';
  });
  document.getElementById('btn-collapse-right').addEventListener('click', (e) => {
    const p = document.getElementById('hud-right');
    const c = p.classList.toggle('collapsed');
    e.currentTarget.textContent = c ? '展开' : '收起';
  });

  // 9. Live 2D Tactical Minimap Renderer (throttled ~3 Hz!)
  function renderTacticalMinimap(f) {
    if (!showMinimap || !minimapCtx || !f) return;
    const W = minimapCanvas.width;
    const H = minimapCanvas.height;
    const ctx = minimapCtx;
    const span = MINIMAP_HALF_SPAN;
    const toX = (wx) => ((wx + span) / (span * 2)) * W;
    const toY = (wz) => ((wz + span) / (span * 2)) * H;

    ctx.clearRect(0, 0, W, H);

    // 1) Draw native BayTerrainField fractal mountains + natural lakes background!
    const bf = worldMap.bayField;
    if (bf && bf._offCanvas) {
      const bfHalf = bf.halfM;
      const sx = ((bfHalf - span) / (bfHalf * 2)) * bf.dim;
      const sy = ((bfHalf - span) / (bfHalf * 2)) * bf.dim;
      const sw = ((span * 2) / (bfHalf * 2)) * bf.dim;
      ctx.drawImage(bf._offCanvas, sx, sy, sw, sw, 0, 0, W, H);
    } else {
      ctx.fillStyle = '#a4c882';
      ctx.fillRect(0, 0, W, H);
    }

    // 2) Draw faint unbuilt Latent Masterplan roads
    const mp = f.masterplan;
    if (mp && mp.roads) {
      ctx.strokeStyle = 'rgba(40, 48, 56, 0.24)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (let i = 0; i < mp.roads.length; i++) {
        const r = mp.roads[i];
        if (Math.abs(r.mx) > span && Math.abs(r.mz) > span) continue;
        ctx.moveTo(toX(r.ax), toY(r.az));
        ctx.lineTo(toX(r.bx), toY(r.bz));
      }
      ctx.stroke();
    }

    // 3) Draw active 3-tier roads (Orange wide major, Blue narrow arterial, Ivory dirt minor)
    const tiers = [
      { tier: 'minor', color: '#f3efe2', lw: 0.9 },
      { tier: 'arterial', color: '#2b63b8', lw: 1.5 },
      { tier: 'major', color: '#ef7c1a', lw: 2.3 },
    ];
    for (const tc of tiers) {
      ctx.strokeStyle = tc.color;
      ctx.lineWidth = tc.lw;
      ctx.beginPath();
      for (let i = 0; i < f.roadEdges.length; i++) {
        const e = f.roadEdges[i];
        if (e.roadState === 'latent' || e.tier !== tc.tier) continue;
        const a = f.roadNodes[e.a], b = f.roadNodes[e.b];
        if (!a || !b) continue;
        ctx.moveTo(toX(a.x), toY(a.z));
        ctx.lineTo(toX(b.x), toY(b.z));
      }
      ctx.stroke();
    }

    // 4) Draw built houses, blueprints & player landmarks
    for (let i = 0; i < f.buildings.length; i++) {
      const b = f.buildings[i];
      const px = toX(b.x), py = toY(b.z);
      if (px < -4 || px > W + 4 || py < -4 || py > H + 4) continue;
      if (b.isPlayerLandmark) {
        ctx.fillStyle = '#9333ea';
        ctx.fillRect(px - 4.5, py - 4.5, 9, 9);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(px - 4.5, py - 4.5, 9, 9);
      } else {
        ctx.fillStyle = b.state === 'built' ? '#d96b27' : '#38bdf8';
        ctx.fillRect(px - 1.3, py - 1.3, 2.6, 2.6);
      }
    }

    // 5) Draw player landmark violet dashed local-rebake rings
    if (f.playerLandmarks && f.playerLandmarks.length) {
      ctx.save();
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      for (const pl of f.playerLandmarks) {
        ctx.beginPath();
        ctx.arc(toX(pl.cx), toY(pl.cz), (pl.rebakeRadius / (span * 2)) * W, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 6) Draw quarry / berry dots + camera target crosshair
    if (f.anchors) {
      for (const q of (f.anchors.quarries || [])) {
        ctx.fillStyle = '#64748b';
        ctx.beginPath(); ctx.arc(toX(q.x), toY(q.z), 3.2, 0, Math.PI * 2); ctx.fill();
      }
      for (const b of (f.anchors.berries || [])) {
        ctx.fillStyle = '#e11d48';
        ctx.beginPath(); ctx.arc(toX(b.x), toY(b.z), 2.8, 0, Math.PI * 2); ctx.fill();
      }
    }

    const tx = toX(controller.target.x);
    const ty = toY(controller.target.z);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(tx, ty, 4.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Expose full debug & verification handle for automated inspection
  window.__MEDIEVAL_TOWN_APP__ = {
    getSim: () => worldSim,
    worldMap,
    buildingSys,
    crowdSys,
    controller,
    renderer,
    flyTo,
    jumpToAltitude,
    focusStreetDoors,
    focusActiveSite,
    focusQuarryMasonry,
    focusForestry,
    focusLogisticsWagon,
    advanceToStage: (stage) => {
      const f = worldSim.getPrimaryFaction();
      if (!f) return null;
      f.advanceToStage(stage, worldSim.simDay);
      worldMap.rebuildRoadsFromFactions(worldSim.factions);
      f.roadsDirty = false;
      updateStageButtons(stage);
      return f.auditLiveTown();
    },
    placeLandmarkAt: (toolId, x, z, rot) => {
      const f = worldSim.getPrimaryFaction();
      const tool = cfg.PLAYER_LANDMARK_TOOLS.find((t) => t.toolId === toolId) || cfg.PLAYER_LANDMARK_TOOLS[0];
      if (!f || !tool) return null;
      const useRot = rot != null ? rot : f.computeSuggestedLandmarkRot(x, z);
      const b = f.placePlayerLandmark(tool, x, z, useRot, worldSim.simDay, { instantBuilt: true });
      if (b) {
        worldMap.rebuildRoadsFromFactions(worldSim.factions);
        f.roadsDirty = false;
        updateRebakeStatus();
      }
      return b ? { placed: b, summary: f.lastRebakeSummary, audit: f.auditLiveTown() } : null;
    },
    setDoorArrows: (flag) => {
      buildingSys.showDoorArrows = !!flag;
      document.getElementById('btn-toggle-door-arrows')?.classList.toggle('active', buildingSys.showDoorArrows);
    },
    setLatentOverlay: (flag) => {
      worldMap.setLatentOverlayVisible(!!flag);
      document.getElementById('btn-toggle-latent')?.classList.toggle('active', worldMap.showLatentOverlay);
    },
    auditLive: () => {
      const f = worldSim.getPrimaryFaction();
      if (!f) return null;
      return {
        live: f.auditLiveTown(),
        masterplan: f.masterplan ? window.MedievalLatentSkeletonEngine.auditMasterplan(f.masterplan) : null,
      };
    },
  };

  // 10. Live HUD Refresh (throttled + cached audit so Stage-3 1,300+ buildings stay ultra-responsive!)
  let fpsFrames = 0;
  let fpsAccum = 0;
  let measuredFps = 60;
  let lastHudSync = 0;
  let lastAuditTs = 0;
  let lastMinimapTs = 0;
  let cachedAudit = null;
  let cachedAuditBldgCount = -1;

  function syncHud(nowMs) {
    const f = worldSim.getPrimaryFaction();
    if (!f) return;
    const now = nowMs || performance.now();

    const yr = Math.floor(worldSim.simDay / 120) + 1;
    const dy = Math.floor(worldSim.simDay % 120) + 1;
    document.getElementById('res-clock').innerHTML = `📅 <b>第${yr}年 第${dy}日</b>`;
    document.getElementById('res-log').textContent = Math.floor(f.stock.log || 0);
    document.getElementById('res-plank').textContent = Math.floor(f.stock.plank || 0);
    document.getElementById('res-stone').textContent = Math.floor(f.stock.stone || 0);
    document.getElementById('res-flagstone').textContent = Math.floor(f.stock.flagstone || 0);
    document.getElementById('res-berry').textContent = Math.floor(f.stock.berry || 0);
    document.getElementById('res-wheat').textContent = Math.floor(f.stock.wheat || 0);
    document.getElementById('res-bread').textContent = Math.floor(f.stock.bread || 0);
    document.getElementById('res-ale').textContent = Math.floor(f.stock.ale || 0);
    document.getElementById('res-tool').textContent = Math.floor(f.stock.tool || 0);
    document.getElementById('res-gold').textContent = Math.floor(f.stock.gold || 0);

    const builtN = f.getBuiltCount();
    const activeN = f.getActiveSiteCount();
    document.getElementById('kpi-pop').textContent = `${f.villagers.length} / ${f.getHousingCapacity()}`;
    document.getElementById('kpi-happy').textContent = `${f.happiness}%`;
    document.getElementById('kpi-bldgs').textContent = `${builtN} / ${activeN}`;
    document.getElementById('lbl-wagons').textContent = `马车/牛车: ${f.wagons.length} 辆`;
    document.getElementById('lbl-factions').textContent = `${worldSim.factions.length} 个独立文明`;

    updateStageButtons(f.morphologyStage);
    if (!cachedAudit || cachedAuditBldgCount !== f.buildings.length || (now - lastAuditTs > 2200)) {
      cachedAudit = f.auditLiveTown();
      cachedAuditBldgCount = f.buildings.length;
      lastAuditTs = now;
    }
    const morphEl = document.getElementById('morph-metrics');
    if (morphEl && cachedAudit) {
      morphEl.innerHTML =
        `覆盖率 <b>${cachedAudit.coveragePct}%</b> · 门朝道路 <b style="color:#4ade80;">${cachedAudit.doorFacingPct}%</b>（均偏 ${cachedAudit.meanDoorAngleErrDeg}°）<br>` +
        `已展三级路：宽石板主干 <b>${cachedAudit.tierCounts.major}</b> · 窄石板次干 <b>${cachedAudit.tierCounts.arterial}</b> · 土路街巷 <b>${cachedAudit.tierCounts.minor}</b>`;
    }

    // Professions grid
    const pCounts = f.getProfessionCounts();
    document.getElementById('job-grid').innerHTML = Object.values(cfg.PROFESSIONS).map((p) => (
      `<div class="job-row"><span>${p.icon} ${p.label}</span><b>${pCounts[p.id] || 0}</b></div>`
    )).join('');

    // Active sites & roadworks
    const activeSites = f.buildings.filter((b) => b.state !== 'built').slice(0, 8);
    const activeRoads = f.roadEdges.filter((e) =>
      e.roadState === 'clearing_blueprint' || e.roadState === 'clearing' || e.paveState === 'pave_blueprint' || e.paveState === 'paving'
    );
    document.getElementById('lbl-site-cnt').textContent = `${f.getActiveSiteCount()} 建 · ${activeRoads.length} 路`;
    const listEl = document.getElementById('active-sites-list');
    const siteCards = activeSites.map((b) => {
      const def = cfg.BUILDINGS[b.typeId];
      if (b.state === 'blueprint') {
        const gaps = Object.entries((def && def.cost) || {}).map(([rk, need]) => {
          const rm = cfg.RESOURCES[rk];
          return `${rm ? rm.name : rk}${Math.floor(b.delivered[rk] || 0)}/${need}`;
        }).join(' ');
        return `<div class="site-item" data-focus-bldg="${b.uid}"><b>📐 ${def ? def.name : b.typeId}</b> · 备料: ${gaps}</div>`;
      }
      return `<div class="site-item constructing" data-focus-bldg="${b.uid}"><b>🔨 ${def ? def.name : b.typeId}</b> · 施工 ${Math.round(b.buildProgress * 100)}%</div>`;
    });
    const roadCards = activeRoads.slice(0, 3).map((e) => {
      const idx = f.roadEdges.indexOf(e);
      if (e.roadState === 'clearing_blueprint' || e.roadState === 'clearing') {
        return `<div class="site-item" data-focus-road="${idx}"><b>🌿 除草修路</b> · ${e.roadState === 'clearing' ? `${Math.round((e.clearProgress || 0) * 100)}%` : '待施工'}</div>`;
      }
      return `<div class="site-item constructing" data-focus-road="${idx}"><b>⬜ 铺设石板路</b> · ${e.paveState === 'paving' ? `${Math.round((e.paveProgress || 0) * 100)}%` : `石板 ${e.paveFlagstoneDelivered || 0}/${e.paveFlagstoneNeed || 3}`}</div>`;
    });
    const allCards = [...siteCards, ...roadCards];
    listEl.innerHTML = allCards.length === 0
      ? '<div style="font-size:10.5px;color:#94a3b8;">当前批次已竣工，等待下一轮自演化规划...</div>'
      : allCards.join('');
    listEl.querySelectorAll('[data-focus-bldg]').forEach((el) => {
      el.addEventListener('click', () => {
        const b = f.buildings.find((x) => x.uid === el.dataset.focusBldg);
        if (b) flyTo(b.x, b.z, b.isPlayerLandmark ? 85 : 28, (b.rot || 0) + 0.5, 0.44);
      });
    });
    listEl.querySelectorAll('[data-focus-road]').forEach((el) => {
      el.addEventListener('click', () => {
        const e = f.roadEdges[Number(el.dataset.focusRoad)];
        if (e) {
          const a = f.roadNodes[e.a], b = f.roadNodes[e.b];
          if (a && b) flyTo((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, 32, 0.52, 0.44);
        }
      });
    });

    const tm = worldMap.telemetry;
    document.getElementById('forestry-summary').textContent =
      `盆地成林 ${tm.matureCount} · 树桩 ${tm.stumpCount} · 幼苗 ${tm.saplingCount} · 扩城动态伐林 ${tm.urbanClearedTrees} 棵`;

    document.getElementById('ai-log').innerHTML = f.logs.slice(0, 12).map((line) => (
      `<div class="ai-log-line">${line}</div>`
    )).join('');

    // Right Telemetry Panel
    const agl = Math.max(0, camera.position.y - worldMap.getHeight(camera.position.x, camera.position.z));
    document.getElementById('perf-fps').textContent = Math.round(measuredFps);
    document.getElementById('perf-dc').textContent = renderer.info.render.calls;
    document.getElementById('perf-tris').textContent = (renderer.info.render.triangles / 1000).toFixed(1) + 'k';
    document.getElementById('perf-alt').textContent = agl >= 1000 ? `${agl.toFixed(0)} m` : `${agl.toFixed(1)} m`;

    const activeTreeLod = agl < 80 ? 0 : (agl < 180 ? 1 : (agl < 360 ? 2 : (agl < 750 ? 3 : (agl < 1800 ? 4 : 5))));
    document.getElementById('lod-tree-summary').textContent = `可见 ${tm.activeTrees} / 总计 ${tm.totalTrees} 棵`;
    for (let l = 0; l < 6; l++) {
      document.getElementById(`tlod-cnt-${l}`).textContent = tm.lodCounts[l];
      document.getElementById(`tlod-tri-${l}`).textContent = tm.lodTris[l].toLocaleString();
      const row = treeTbody.querySelector(`[data-tlod="${l}"]`);
      if (row) row.classList.toggle('active-lod', l === activeTreeLod);
    }

    const bm = buildingSys.telemetry;
    document.getElementById('lod-bldg-summary').textContent = `已建 ${bm.builtCount} · 蓝图 ${bm.blueprintCount} · 施工 ${bm.constructingCount}`;
    for (let l = 0; l < 3; l++) {
      document.getElementById(`blod-cnt-${l}`).textContent = bm.lodCounts[l];
      document.getElementById(`blod-tri-${l}`).textContent = bm.lodTris[l].toLocaleString();
      const row = bldgTbody.querySelector(`[data-blod="${l}"]`);
      if (row) row.classList.toggle('active-lod', l === bm.activeLod);
    }

    const cm = crowdSys.telemetry;
    const activeCharLod = agl >= 260 ? 2 : (agl >= 95 ? 1 : 0);
    document.getElementById('lod-char-summary').textContent = `可见 ${cm.visiblePeople} / 总计 ${cm.totalPeople} 人`;
    for (let l = 0; l < 3; l++) {
      document.getElementById(`clod-cnt-${l}`).textContent = cm.lodCounts[l];
      document.getElementById(`clod-tri-${l}`).textContent = cm.lodTris[l].toLocaleString();
      const row = charTbody.querySelector(`[data-clod="${l}"]`);
      if (row) row.classList.toggle('active-lod', l === activeCharLod);
    }

    if (now - lastMinimapTs > 850 || cachedAuditBldgCount !== f.buildings.length) {
      lastMinimapTs = now;
      renderTacticalMinimap(f);
    }
  }

  // 11. Main Render Loop (Full-speed while simulating/moving/placing; clean GPU idle-rest when paused & settled)
  let lastTs = performance.now();
  let dirtyFrames = 14;
  const prevCamPos = new THREE.Vector3(1e9, 1e9, 1e9);
  const prevCamTarget = new THREE.Vector3(1e9, 1e9, 1e9);
  const markSceneDirty = (frames) => {
    dirtyFrames = Math.max(dirtyFrames, frames || 10);
  };

  window.addEventListener('pointerdown', () => markSceneDirty(14), { passive: true });
  window.addEventListener('pointerup', () => markSceneDirty(12), { passive: true });
  window.addEventListener('pointermove', () => {
    if (controller._dragging || activeLandmarkTool) markSceneDirty(8);
  }, { passive: true });
  window.addEventListener('wheel', () => markSceneDirty(16), { passive: true });
  window.addEventListener('keydown', () => markSceneDirty(12), { passive: true });
  document.addEventListener('click', () => markSceneDirty(18), true);
  document.addEventListener('change', () => markSceneDirty(18), true);

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;

    const timeSec = now * 0.001;
    controller.update(dt);

    const camDelta =
      camera.position.distanceToSquared(prevCamPos) +
      controller.target.distanceToSquared(prevCamTarget);
    const needRender = worldSim.speed > 0 || camDelta > 1e-5 || !!activeLandmarkTool || dirtyFrames > 0;

    if (needRender) {
      fpsFrames++;
      fpsAccum += dt;
      if (fpsAccum >= 0.45) {
        measuredFps = fpsFrames / fpsAccum;
        fpsFrames = 0;
        fpsAccum = 0;
      }

      sunLight.target.position.set(controller.target.x, controller.target.y, controller.target.z);
      sunLight.position.set(
        controller.target.x + (isDusk ? -96 : 85),
        controller.target.y + (isDusk ? 46 : 138),
        controller.target.z + (isDusk ? 64 : 76)
      );
      sunLight.target.updateMatrixWorld();

      worldSim.step(dt);
      worldMap.update(timeSec, controller.target, camera);
      buildingSys.update(worldSim.factions, camera, timeSec);
      crowdSys.update(worldSim.factions, camera, timeSec);

      renderer.render(scene, camera);

      prevCamPos.copy(camera.position);
      prevCamTarget.copy(controller.target);
      if (dirtyFrames > 0) dirtyFrames--;
    }

    if (now - lastHudSync > (needRender ? 420 : 900)) {
      lastHudSync = now;
      syncHud(now);
    }
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    markSceneDirty(10);
  });

  requestAnimationFrame(animate);
})();
