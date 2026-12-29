// js/main.js
// Master Bootstrap for 中世纪自发展小镇（Foundation 闭环 + 全建筑蓝图渐进建造 + 20km 6/3/3 LOD）
(async function () {
  'use strict';

  const cfg = window.MedievalTownConfig;
  const viewport = document.getElementById('viewport');
  const labelsLayer = document.getElementById('world-labels');
  const loadingOverlay = document.getElementById('loading-overlay');
  const loadingBar = document.getElementById('loading-bar');
  const loadingSub = document.getElementById('loading-sub');
  const bottomPresetsEl = document.getElementById('bottom-presets');

  const linColor = (hex) => new THREE.Color(hex).convertSRGBToLinear();

  // 1. WebGL Renderer (ACESFilmic + sRGB + Soft Shadows + Local Clipping Planes for Bottom-Up Gradual Construction!)
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = true; // Enables smooth bottom-up GLB construction reveal!
  viewport.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = linColor(0xb6d6e8);
  scene.fog = new THREE.FogExp2(0xc4dfee, 0.00052); // Gentle aerial perspective suited for 20km mega-map

  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.8, 28000);
  const controller = new window.MedievalAssets.DioramaCameraController(camera, renderer.domElement);
  controller.minDistance = 8.0;
  controller.maxDistance = 4200;
  controller.panLimit = 4500;
  controller.goalTarget.set(0, 2, 0);
  controller.goalDistance = 86;
  controller.goalYaw = 0.56;
  controller.goalPitch = 0.54;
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

  const hemiLight = new THREE.HemisphereLight(linColor(0xeef6ff), linColor(0x557543), 0.65);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(linColor(0xfff1d6), 1.48);
  sunLight.position.set(85, 128, 76);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 420;
  const sc = 135;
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
    sunLight.position.set(isDusk ? -96 : 85, isDusk ? 46 : 128, isDusk ? 64 : 76);
    hemiLight.intensity = isDusk ? 0.38 : 0.65;
  }

  // 3. Initialize 20km Mega-Map + 6-Tier Forest + 3-Tier Building & Blueprint Engine + 3-Tier Character Crowd
  const mats = window.MedievalAssets.createMaterials();
  const worldMap = new window.MegaWorldAndForest(scene, mats);
  loadingSub.textContent = '构建 20km × 20km Clipmap 草原与 5,200+ 棵 6 层 LOD 森林...';
  loadingBar.style.width = '18%';
  worldMap.buildTerrainAndWilderness([
    { x: 0, z: 0, clearR: 165 },
    { x: 480, z: -220, clearR: 135 }, // Pre-cleared valley ready for optional 2nd AI Civilization!
  ]);

  const buildingSys = new window.BuildingConstructionSystem(scene, worldMap, labelsLayer);
  await buildingSys.preloadAssets((done, total, id) => {
    const pct = 20 + Math.round((done / Math.max(1, total)) * 68);
    loadingBar.style.width = `${pct}%`;
    loadingSub.textContent = `加载 Sculta 中世纪 LOD0–LOD2 GLB (${done}/${total}): ${id}`;
  });

  loadingSub.textContent = '初始化 城镇人物v3.0 3层 LOD 职业角色与牛车马车池...';
  loadingBar.style.width = '94%';
  const crowdSys = new window.VillagerAndWagonRendererLOD3(scene, worldMap, buildingSys);
  crowdSys.init();

  // 4. Create WorldSimulation & Spawn Primary Self-Developing Medieval Town ("橡木谷自治镇")
  let worldSim = new window.WorldSimulation(worldMap);
  function initPrimaryTown() {
    buildingSys.resetVisuals();
    worldMap.trees.length = 0;
    worldMap.berryBushes.length = 0;
    worldMap.quarryNodes.length = 0;
    while (worldMap.propsGroup.children.length > 0) {
      worldMap.propsGroup.remove(worldMap.propsGroup.children[0]);
    }
    worldMap.telemetry.totalFelled = 0;
    worldMap.telemetry.totalPlanted = 0;

    worldSim = new window.WorldSimulation(worldMap);
    worldSim.spawnFaction({
      id: 'oakvale',
      name: '橡木谷自治镇',
      color: '#d97724',
      centerX: 0,
      centerZ: 0,
      seed: 1388,
      isAI: true,
    });
  }
  initPrimaryTown();

  // Hide loader smoothly
  loadingBar.style.width = '100%';
  setTimeout(() => {
    loadingOverlay.classList.add('hidden');
    setTimeout(() => { loadingOverlay.style.display = 'none'; }, 400);
  }, 150);

  // 5. Camera Presets & Smart Focus Helpers (with Mobile-Friendly Pull-Up Bottom Sheet)
  function flyTo(x, z, dist, yaw, pitch) {
    controller.autoOrbit = false;
    const y = worldMap.getHeight(x, z) + 2.5;
    controller.goalTarget.set(x, y, z);
    controller.goalDistance = dist;
    controller.goalYaw = yaw;
    controller.goalPitch = pitch;
  }

  function jumpToAltitude(altM) {
    controller.autoOrbit = false;
    const f = worldSim.getPrimaryFaction();
    const cx = f ? f.centerX : 0;
    const cz = f ? f.centerZ : 0;
    const gy = worldMap.getHeight(cx, cz);
    controller.goalTarget.set(cx, gy + 2, cz);
    const pitch = altM >= 1200 ? 0.96 : (altM >= 500 ? 0.85 : (altM >= 180 ? 0.72 : 0.56));
    const dist = Math.max(12, Math.min(controller.maxDistance, altM / Math.sin(pitch)));
    controller.goalPitch = pitch;
    controller.goalDistance = dist;
    controller.goalYaw = 0.55;
  }

  function focusActiveSite() {
    const f = worldSim.getPrimaryFaction();
    if (!f) return;
    // Prefer an actively clearing/paving road or constructing site, else first blueprint, else center
    const roadWork = f.roadEdges.find((e) => e.paveState === 'paving' || e.paveState === 'pave_blueprint' || e.roadState === 'clearing' || e.roadState === 'clearing_blueprint');
    const site = f.buildings.find((b) => b.state === 'constructing')
      || f.buildings.find((b) => b.state === 'blueprint')
      || f.buildings[0];
    if (site) flyTo(site.x, site.z, 26, 0.52, 0.44);
    else if (roadWork) {
      const a = f.roadNodes[roadWork.a], b = f.roadNodes[roadWork.b];
      flyTo((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, 28, 0.52, 0.44);
    } else flyTo(f.centerX, f.centerZ, 52, 0.52, 0.48);
  }

  function focusQuarryMasonry() {
    const f = worldSim.getPrimaryFaction();
    if (!f) return;
    const mason = f.buildings.find((b) => b.typeId === 'res_stonecutter_camp')
      || f.buildings.find((b) => b.typeId === 'res_shaft_mine');
    if (mason) flyTo(mason.x, mason.z, 38, 0.54, 0.46);
    else flyTo(f.anchors.quarryCenter.x, f.anchors.quarryCenter.z, 46, 0.54, 0.46);
  }

  function focusForestry() {
    const f = worldSim.getPrimaryFaction();
    if (!f) return;
    const camp = f.buildings.find((b) => b.typeId === 'res_logging_camp' || b.typeId === 'res_forester_lodge');
    if (camp) flyTo(camp.x + 8, camp.z - 8, 44, 0.48, 0.46);
    else flyTo(f.anchors.forestryCenter.x, f.anchors.forestryCenter.z, 54, 0.48, 0.48);
  }

  function focusLogisticsWagon() {
    const f = worldSim.getPrimaryFaction();
    if (!f) return;
    if (f.wagons.length > 0) {
      const w = f.wagons[0];
      flyTo(w.x, w.z, 28, 0.58, 0.42);
      return;
    }
    const hub = f.buildings.find((b) => b.typeId === 'log_wagon_post' || b.typeId === 'log_storehouse');
    if (hub) flyTo(hub.x, hub.z, 34, 0.52, 0.46);
    else flyTo(f.centerX, f.centerZ, 48, 0.52, 0.48);
  }

  function focusFarmTavern() {
    const f = worldSim.getPrimaryFaction();
    if (!f) return;
    const tgt = f.buildings.find((b) => b.typeId === 'civ_tavern_inn')
      || f.buildings.find((b) => b.typeId === 'food_windmill')
      || f.buildings.find((b) => b.typeId === 'food_farmhouse_barn');
    if (tgt) flyTo(tgt.x, tgt.z, 40, 0.50, 0.46);
    else flyTo(f.centerX - 16, f.centerZ + 38, 58, 0.50, 0.48);
  }

  const PRESETS = [
    { id: 'overview', label: '🗺️ 小镇全景',      fn: () => flyTo(0, 0, 118, 0.56, 0.58) },
    { id: 'site',     label: '📐 蓝图/施工特写', fn: focusActiveSite },
    { id: 'quarry',   label: '⛏️ 采石与石匠小屋', fn: focusQuarryMasonry },
    { id: 'forest',   label: '🪓 伐木与护林林区', fn: focusForestry },
    { id: 'wagon',    label: '🛒 货栈与马车物流', fn: focusLogisticsWagon },
    { id: 'tavern',   label: '🍺 麦田风车与酒馆', fn: focusFarmTavern },
    { id: 'mega',     label: '🌍 20km大地图高空', fn: () => jumpToAltitude(460) },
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

  // 6. Build Static LOD Telemetry Table Skeletons (Tree 6-Tier, Building 3-Tier, Character 3-Tier)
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

  // 7. Wire Speed, Reset, Multi-AI Faction Spawn & Collapse Controls
  document.querySelectorAll('[data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sp = Number(btn.dataset.speed);
      worldSim.speed = sp;
      document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('active', Number(b.dataset.speed) === sp));
    });
  });

  document.getElementById('btn-reset-town').addEventListener('click', () => {
    const curSp = worldSim.speed;
    initPrimaryTown();
    worldSim.speed = curSp;
    flyTo(0, 0, 96, 0.56, 0.56);
  });

  let aiCivSeq = 1;
  document.getElementById('btn-spawn-ai').addEventListener('click', () => {
    const spots = [
      { name: '松林领地（AI文明#2）', color: '#2563eb', x: 480, z: -220 },
      { name: '白桦河谷（AI文明#3）', color: '#7c3aed', x: -460, z: 260 },
      { name: '赤岩高地（AI文明#4）', color: '#dc2626', x: 420, z: 380 },
    ];
    const sp = spots[(aiCivSeq - 1) % spots.length];
    aiCivSeq++;
    const nf = worldSim.spawnFaction({
      id: `ai_civ_${aiCivSeq}`,
      name: sp.name,
      color: sp.color,
      centerX: sp.x,
      centerZ: sp.z,
      seed: 2000 + aiCivSeq * 331,
      isAI: true,
    });
    worldSim.getPrimaryFaction().pushLog(`⚔️ 远方出现独立 AI 竞争文明：${nf.name} (${sp.x}m, ${sp.z}m)`, worldSim.simDay);
    flyTo(sp.x, sp.z, 110, 0.55, 0.56);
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

  // Expose debug handle for automated verification & inspection
  window.__MEDIEVAL_TOWN_APP__ = {
    getSim: () => worldSim,
    worldMap,
    buildingSys,
    crowdSys,
    controller,
    renderer,
    flyTo,
    jumpToAltitude,
    focusActiveSite,
    focusQuarryMasonry,
    focusForestry,
    focusLogisticsWagon,
    focusFarmTavern,
  };

  // 8. Live HUD Refresh (throttled to ~4 Hz so DOM overhead stays < 0.2ms!)
  let fpsFrames = 0;
  let fpsAccum = 0;
  let measuredFps = 60;
  let lastHudSync = 0;

  function syncHud(nowMs) {
    const f = worldSim.getPrimaryFaction();
    if (!f) return;

    const yr = Math.floor(worldSim.simDay / 120) + 1;
    const dy = Math.floor(worldSim.simDay % 120) + 1;
    document.getElementById('res-clock').innerHTML = `📅 <b>第${yr}年 第${dy}日</b>`;
    document.getElementById('res-log').textContent = Math.floor(f.stock.log || 0);
    document.getElementById('res-plank').textContent = Math.floor(f.stock.plank || 0);
    document.getElementById('res-stone').textContent = Math.floor(f.stock.stone || 0);
    const flagEl = document.getElementById('res-flagstone');
    if (flagEl) flagEl.textContent = Math.floor(f.stock.flagstone || 0);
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

    // Professions grid
    const pCounts = f.getProfessionCounts();
    document.getElementById('job-grid').innerHTML = Object.values(cfg.PROFESSIONS).map((p) => (
      `<div class="job-row"><span>${p.icon} ${p.label}</span><b>${pCounts[p.id] || 0}</b></div>`
    )).join('');

    // Active blueprint & construction list + Road Grass-Clearing & Flagstone Paving projects (clickable to jump camera straight to site!)
    const activeSites = f.buildings.filter((b) => b.state !== 'built');
    const activeRoads = f.roadEdges.filter((e) =>
      e.roadState === 'clearing_blueprint' || e.roadState === 'clearing' || e.paveState === 'pave_blueprint' || e.paveState === 'paving'
    );
    document.getElementById('lbl-site-cnt').textContent = `${activeSites.length} 建 · ${activeRoads.length} 路`;
    const listEl = document.getElementById('active-sites-list');
    const siteCards = activeSites.map((b) => {
      const def = cfg.BUILDINGS[b.typeId];
      if (b.state === 'blueprint') {
        const gaps = Object.entries(def.cost || {}).map(([rk, need]) => {
          const rm = cfg.RESOURCES[rk];
          return `${rm ? rm.name : rk}${Math.floor(b.delivered[rk] || 0)}/${need}`;
        }).join(' ');
        return `<div class="site-item" data-focus-bldg="${b.uid}"><b>📐 ${def.name}</b> · 备料: ${gaps}</div>`;
      }
      return `<div class="site-item constructing" data-focus-bldg="${b.uid}"><b>🔨 ${def.name}</b> · 施工进度 ${Math.round(b.buildProgress * 100)}%</div>`;
    });
    const roadCards = activeRoads.slice(0, 4).map((e) => {
      const idx = f.roadEdges.indexOf(e);
      if (e.roadState === 'clearing_blueprint' || e.roadState === 'clearing') {
        const pct = Math.round((e.clearProgress || 0) * 100);
        return `<div class="site-item" data-focus-road="${idx}"><b>🌿 除草修土路</b> · ${e.roadState === 'clearing' ? `除草中 ${pct}%` : '待工人除草'}</div>`;
      }
      if (e.paveState === 'pave_blueprint') {
        return `<div class="site-item" data-focus-road="${idx}"><b>⬜ 铺设石板路</b> · 待运石板 ${e.paveFlagstoneDelivered || 0}/${e.paveFlagstoneNeed || 3}</div>`;
      }
      return `<div class="site-item constructing" data-focus-road="${idx}"><b>🔨 铺设石板路</b> · 铺砌中 ${Math.round((e.paveProgress || 0) * 100)}%</div>`;
    });
    const allCards = [...roadCards, ...siteCards];
    listEl.innerHTML = allCards.length === 0
      ? '<div style="font-size:10.5px;color:#94a3b8;">当前批次已全部竣工，等待下一轮自发展规划...</div>'
      : allCards.join('');
    listEl.querySelectorAll('[data-focus-bldg]').forEach((el) => {
      el.addEventListener('click', () => {
        const b = f.buildings.find((x) => x.uid === el.dataset.focusBldg);
        if (b) flyTo(b.x, b.z, 26, 0.52, 0.44);
      });
    });
    listEl.querySelectorAll('[data-focus-road]').forEach((el) => {
      el.addEventListener('click', () => {
        const e = f.roadEdges[Number(el.dataset.focusRoad)];
        if (e) {
          const a = f.roadNodes[e.a], b = f.roadNodes[e.b];
          if (a && b) flyTo((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, 28, 0.52, 0.44);
        }
      });
    });

    // Forestry telemetry
    const tm = worldMap.telemetry;
    document.getElementById('forestry-summary').textContent =
      `林区成树 ${tm.matureCount} · 树桩 ${tm.stumpCount} · 补种幼苗 ${tm.saplingCount} · 累计砍伐 ${tm.totalFelled} / 补种 ${tm.totalPlanted}`;

    // AI event log
    document.getElementById('ai-log').innerHTML = f.logs.slice(0, 12).map((line) => (
      `<div class="ai-log-line">${line}</div>`
    )).join('');

    // Right Performance & 6/3/3 LOD Telemetry Panel
    const agl = Math.max(0, camera.position.y - worldMap.getHeight(camera.position.x, camera.position.z));
    document.getElementById('perf-fps').textContent = Math.round(measuredFps);
    document.getElementById('perf-dc').textContent = renderer.info.render.calls;
    document.getElementById('perf-tris').textContent = (renderer.info.render.triangles / 1000).toFixed(1) + 'k';
    document.getElementById('perf-alt').textContent = agl >= 1000 ? `${agl.toFixed(0)} m` : `${agl.toFixed(1)} m`;

    // Trees 6-tier LOD0..LOD5
    const activeTreeLod = agl < 80 ? 0 : (agl < 180 ? 1 : (agl < 360 ? 2 : (agl < 750 ? 3 : (agl < 1800 ? 4 : 5))));
    document.getElementById('lod-tree-summary').textContent = `可见 ${tm.activeTrees} / 总计 ${tm.totalTrees} 棵`;
    for (let l = 0; l < 6; l++) {
      document.getElementById(`tlod-cnt-${l}`).textContent = tm.lodCounts[l];
      document.getElementById(`tlod-tri-${l}`).textContent = tm.lodTris[l].toLocaleString();
      const row = treeTbody.querySelector(`[data-tlod="${l}"]`);
      if (row) row.classList.toggle('active-lod', l === activeTreeLod);
    }

    // Buildings 3-tier LOD0..LOD2
    const bm = buildingSys.telemetry;
    document.getElementById('lod-bldg-summary').textContent = `已建 ${bm.builtCount} · 蓝图 ${bm.blueprintCount} · 施工 ${bm.constructingCount}`;
    for (let l = 0; l < 3; l++) {
      document.getElementById(`blod-cnt-${l}`).textContent = bm.lodCounts[l];
      document.getElementById(`blod-tri-${l}`).textContent = bm.lodTris[l].toLocaleString();
      const row = bldgTbody.querySelector(`[data-blod="${l}"]`);
      if (row) row.classList.toggle('active-lod', l === bm.activeLod);
    }

    // Characters 3-tier LOD0..LOD2
    const cm = crowdSys.telemetry;
    const activeCharLod = agl >= 260 ? 2 : (agl >= 95 ? 1 : 0);
    document.getElementById('lod-char-summary').textContent = `可见 ${cm.visiblePeople} / 总计 ${cm.totalPeople} 人`;
    for (let l = 0; l < 3; l++) {
      document.getElementById(`clod-cnt-${l}`).textContent = cm.lodCounts[l];
      document.getElementById(`clod-tri-${l}`).textContent = cm.lodTris[l].toLocaleString();
      const row = charTbody.querySelector(`[data-clod="${l}"]`);
      if (row) row.classList.toggle('active-lod', l === activeCharLod);
    }
  }

  // 9. Main Render Loop
  let lastTs = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;

    fpsFrames++;
    fpsAccum += dt;
    if (fpsAccum >= 0.45) {
      measuredFps = fpsFrames / fpsAccum;
      fpsFrames = 0;
      fpsAccum = 0;
    }

    const timeSec = now * 0.001;
    controller.update(dt);

    // Move shadow camera centered on camera target so shadows stay razor-sharp wherever you pan on the 20km map!
    sunLight.target.position.set(controller.target.x, controller.target.y, controller.target.z);
    sunLight.position.set(
      controller.target.x + (isDusk ? -96 : 85),
      controller.target.y + (isDusk ? 46 : 128),
      controller.target.z + (isDusk ? 64 : 76)
    );
    sunLight.target.updateMatrixWorld();

    // Advance autonomous medieval town simulation
    worldSim.step(dt);

    // Sync 3D visual subsystems (20km terrain + 6-tier forest + 3-tier buildings/blueprints + 3-tier characters/wagons)
    worldMap.update(timeSec, controller.target, camera);
    buildingSys.update(worldSim.factions, camera, timeSec);
    crowdSys.update(worldSim.factions, camera, timeSec);

    renderer.render(scene, camera);

    if (now - lastHudSync > 240) {
      lastHudSync = now;
      syncHud(now);
    }
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  requestAnimationFrame(animate);
})();
