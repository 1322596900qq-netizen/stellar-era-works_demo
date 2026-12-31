// js/main.js
// [UI & CONTROLLER LAYER] Master Bootstrap for 中世纪多城邦国家 × 动态势力范围 × 真 1人1点 兵推 V1.0
(async function () {
  'use strict';

  const schema = window.WargameEraSchema;
  const GeoEngine = window.WorldGeopoliticsEngine;
  const SwarmMod = window.SoldierSwarmSim;
  const EconMod = window.EconomyLogisticsSim;

  const viewport = document.getElementById('viewport');
  const labelsLayer = document.getElementById('world-labels');
  const loadingOverlay = document.getElementById('loading-overlay');
  const loadingBar = document.getElementById('loading-bar');
  const loadingSub = document.getElementById('loading-sub');
  const minimapCanvas = document.getElementById('minimap-canvas');
  const minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
  const chartCanvas = document.getElementById('attrition-chart');
  const chartCtx = chartCanvas ? chartCanvas.getContext('2d') : null;

  const linColor = (hex) => new THREE.Color(hex).convertSRGBToLinear();

  // 1. WebGL Renderer (Lean ACESFilmic + sRGB + Soft Close-Up Shadows)
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  viewport.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = linColor(0xb2d2e6);
  scene.fog = new THREE.FogExp2(0xbed9ea, 0.00016);

  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 2.0, 22000);
  const controller = new window.MedievalAssets.DioramaCameraController(camera, renderer.domElement);
  controller.minDistance = 26;
  controller.maxDistance = 3600;
  controller.panLimit = 2200;
  // Open in dramatic Paradox Grand Strategy overview framing all 3 Kingdoms & all 9 City-States!
  controller.goalTarget.set(0, 0, 0);
  controller.goalDistance = 2760;
  controller.goalYaw = 0.08;
  controller.goalPitch = 1.08;
  controller.applyImmediate();

  // 2. Crisp Daylight Sky IBL + Sun Light
  function buildSkyEnv() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const domeGeo = new THREE.SphereGeometry(50, 20, 12);
    const pos = domeGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const cTop = linColor(0x5da4e0).multiplyScalar(1.22);
    const cMid = linColor(0xb8dcf5).multiplyScalar(1.40);
    const cHor = linColor(0xf4efe2).multiplyScalar(1.55);
    const cGnd = linColor(0x637e4e).multiplyScalar(0.82);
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
  const skyEnv = buildSkyEnv();
  scene.environment = skyEnv.texture;

  const hemiLight = new THREE.HemisphereLight(linColor(0xeef6ff), linColor(0x577544), 0.72);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(linColor(0xfff1d6), 1.45);
  sunLight.position.set(160, 260, 140);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 750;
  const sc = 220;
  sunLight.shadow.camera.left = -sc; sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc; sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(linColor(0x9bc7ef), 0.36);
  fillLight.position.set(-120, 90, -110);
  scene.add(fillLight);

  // 3. Mutable Campaign State (declared BEFORE bootCampaign to guarantee zero TDZ errors!)
  const mats = window.MedievalAssets.createMaterials();
  const raycaster = new THREE.Raycaster();
  const mouseNdc = new THREE.Vector2();

  let currentSeed = 1388;
  let world = null;
  let swarm = null;
  let sim = null;
  let view = null;
  let worldAudit = null;
  let selectedCityId = 0;
  let selectedArmyId = -1;
  let followArmyId = -1;
  let rightDownPos = null;

  let dirtyFrames = 24;
  const prevCamPos = new THREE.Vector3(1e9, 1e9, 1e9);
  const prevCamTarget = new THREE.Vector3(1e9, 1e9, 1e9);
  let fpsFrames = 0, fpsAccum = 0, measuredFps = 60;
  let lastHudTs = 0, lastMiniTs = 0;

  function markDirty(frames) {
    dirtyFrames = Math.max(dirtyFrames, frames || 14);
  }

  function flyTo(x, z, dist, yaw, pitch) {
    followArmyId = -1;
    const y = world ? world.terrain.sampleHeight(x, z) : 0;
    controller.goalTarget.set(x, Math.max(0, y), z);
    if (dist != null) controller.goalDistance = dist;
    if (yaw != null) controller.goalYaw = yaw;
    if (pitch != null) controller.goalPitch = pitch;
    markDirty(40);
  }

  function setLoading(pct, msg) {
    loadingOverlay.classList.remove('hidden');
    loadingBar.style.width = `${pct}%`;
    loadingSub.textContent = msg;
  }

  // 4. Boot or Rebuild Full Multi-City-State Wargame Campaign
  async function bootCampaign(seed) {
    try {
      currentSeed = seed != null ? Number(seed) : currentSeed;
      setLoading(6, `生成原生分形山水大陆（Seed ${currentSeed}）、9 座中世纪城邦与避山跨城大道...`);
      await new Promise((r) => setTimeout(r, 30));

      if (view && view.root) {
        scene.remove(view.root);
      }

      world = GeoEngine.generateWorld({ seed: currentSeed, schema });
      worldAudit = GeoEngine.auditWorld(world);
      swarm = new SwarmMod.SoldierSwarmEngine(world, schema);
      sim = new EconMod.GrandStrategySimulation(world, swarm, schema);
      view = new window.WargameView3D(scene, world, sim, swarm, labelsLayer, mats);

      view.onSelectArmy = (aid) => selectArmy(aid);
      view.onSelectCity = (cid) => selectCity(cid, true);

      await view.init((pct, msg) => setLoading(pct, msg));

      const firstPlayerCity = sim.cities.find((c) => c.kingdomId === sim.playerKingdomId) || sim.cities[0];
      selectedCityId = firstPlayerCity ? firstPlayerCity.id : 0;
      const firstPlayerArmy = sim.armies.find((a) => a.kingdomId === sim.playerKingdomId && a.order !== 'garrison')
        || sim.armies.find((a) => a.kingdomId === sim.playerKingdomId)
        || sim.armies[0];
      selectedArmyId = firstPlayerArmy ? firstPlayerArmy.id : -1;
      view.selectedCityId = selectedCityId;
      view.selectedArmyId = selectedArmyId;

      const techSel = document.getElementById('tech-select');
      if (techSel) techSel.value = sim.techAsymmetry || 'blue_masterwork';
      const natSel = document.getElementById('nation-select');
      if (natSel) natSel.value = String(sim.playerKingdomId);

      document.getElementById('lbl-audit-badge').textContent =
        `${worldAudit.mtnRoadCross}穿山 ${worldAudit.lakeRoadCross}跨湖 · 门朝路${worldAudit.doorFacingPct}%`;

      buildLawButtons();
      buildProdModeButtons();
      buildDraftButtons();
      renderMinimap();
      syncHud(true);
      markDirty(24);

      loadingOverlay.classList.add('hidden');

      window.__WARGAME_APP__ = { world, swarm, sim, view, worldAudit, flyTo, selectArmy, selectCity };
    } catch (err) {
      console.error('Boot failed:', err);
      setLoading(100, `加载异常：${err.message || err}`);
    }
  }

  // 5. Interactive UI Controls: Conscription Laws, Drafting, Orders, Zoom Presets, Scenarios
  function activeKingdomId() {
    if (!sim) return 0;
    return sim.playerKingdomId >= 0 ? sim.playerKingdomId : 0;
  }

  function buildLawButtons() {
    const grid = document.getElementById('law-grid');
    if (!grid) return;
    grid.innerHTML = '';
    schema.CONSCRIPTION_LAWS.forEach((law) => {
      const btn = document.createElement('button');
      btn.className = 'law-btn';
      btn.dataset.lawId = law.id;
      btn.title = law.desc;
      btn.innerHTML = `<b>${Math.round(law.ratio * 100)}%</b>${law.name.slice(0, 2)}`;
      btn.addEventListener('click', () => {
        if (!sim) return;
        sim.setKingdomConscriptionLaw(activeKingdomId(), law.id);
        syncHud(true);
        markDirty(12);
      });
      grid.appendChild(btn);
    });
  }

  function buildProdModeButtons() {
    const grid = document.getElementById('prod-mode-grid');
    if (!grid || !schema.CITY_PROD_MODES) return;
    grid.innerHTML = '';
    schema.CITY_PROD_MODES.forEach((mode) => {
      const btn = document.createElement('button');
      btn.className = 'prod-btn';
      btn.dataset.prodId = mode.id;
      btn.title = mode.desc;
      btn.textContent = mode.name.replace(' ', '');
      btn.addEventListener('click', () => {
        if (!sim) return;
        const kId = activeKingdomId();
        const c = sim.cities[selectedCityId];
        const targetC = (c && (c.kingdomId === kId || sim.playerKingdomId < 0))
          ? c
          : sim.cities.find((x) => x.kingdomId === kId);
        if (!targetC) return;
        sim.setCityProdMode(targetC.id, mode.id);
        syncHud(true);
        markDirty(12);
      });
      grid.appendChild(btn);
    });
  }

  function buildDraftButtons() {
    const grid = document.getElementById('draft-grid');
    if (!grid) return;
    grid.innerHTML = '';
    schema.ARMY_TEMPLATES.forEach((tpl) => {
      const btn = document.createElement('button');
      btn.className = 'btn-sm';
      btn.dataset.tplId = tpl.id;
      btn.title = `${tpl.desc}（约 ${tpl.size} 人：步${Math.round(tpl.mix[0]*100)}%/弓${Math.round(tpl.mix[1]*100)}%/骑${Math.round(tpl.mix[2]*100)}%）`;
      btn.textContent = `${tpl.icon} ${tpl.name}`;
      btn.addEventListener('click', () => {
        if (!sim) return;
        const city = sim.cities[selectedCityId];
        const kId = activeKingdomId();
        const targetCity = (city && city.kingdomId === kId)
          ? city
          : sim.cities.find((c) => c.kingdomId === kId && !c.underSiege);
        if (!targetCity) return;
        const army = sim.draftArmy(targetCity.id, tpl.id);
        if (army) {
          selectArmy(army.id);
          flyTo(army.x, army.z, 340, controller.goalYaw, 0.72);
        } else {
          sim.pushEvent(`⚠️ 【${targetCity.name}】壮丁或军备（剑/弓/马/粮）不足，请提高征兵法案或等待生产！`, 'loss');
        }
        syncHud(true);
        markDirty(16);
      });
      grid.appendChild(btn);
    });
  }

  function selectCity(cityId, shouldFly) {
    selectedCityId = cityId;
    if (view) view.selectedCityId = cityId;
    const city = sim && sim.cities[cityId];
    if (city && shouldFly) {
      flyTo(city.x, city.z, 260, 0.48, 0.66);
    }
    syncHud(true);
    markDirty(12);
  }

  function selectArmy(armyId) {
    selectedArmyId = armyId;
    if (view) view.selectedArmyId = armyId;
    syncHud(true);
    markDirty(12);
  }

  // Nation switcher
  document.getElementById('nation-select').addEventListener('change', (ev) => {
    if (!sim) return;
    sim.playerKingdomId = Number(ev.target.value);
    const a = sim.armies.find((x) => x.kingdomId === activeKingdomId());
    if (a) selectArmy(a.id);
    syncHud(true);
    markDirty(12);
  });

  // Tech Asymmetry Switcher (Blue Masterwork vs Balanced vs Red Ironclad)
  const techSelectEl = document.getElementById('tech-select');
  if (techSelectEl) {
    techSelectEl.addEventListener('change', (ev) => {
      if (!sim) return;
      sim.setTechAsymmetry(ev.target.value);
      syncHud(true);
      markDirty(16);
    });
  }

  // Seed switcher
  document.getElementById('seed-select').addEventListener('change', (ev) => {
    bootCampaign(Number(ev.target.value));
  });

  // Speed controls
  document.querySelectorAll('[data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!sim) return;
      sim.speed = Number(btn.dataset.speed);
      document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('active', b === btn));
      markDirty(12);
    });
  });

  // Army order buttons (including HOI4 Frontline Allocation & Offensive Push!)
  const btnFrontline = document.getElementById('btn-order-frontline');
  if (btnFrontline) {
    btnFrontline.addEventListener('click', () => {
      if (!sim) return;
      const kid = activeKingdomId();
      sim.assignKingdomFrontlines(kid, false);
      const frontA = sim.armies.find((a) => a.kingdomId === kid && a.order === 'frontline' && a.frontPostCount > 0);
      if (frontA) {
        selectArmy(frontA.id);
        flyTo(frontA.frontSectorMidX, frontA.frontSectorMidZ, 480, 0.25, 0.80);
      }
      syncHud(true);
      markDirty(24);
    });
  }

  const btnPush = document.getElementById('btn-order-push');
  if (btnPush) {
    btnPush.addEventListener('click', () => {
      if (!sim) return;
      const kid = activeKingdomId();
      sim.assignKingdomFrontlines(kid, true);
      const frontA = sim.armies.find((a) => a.kingdomId === kid && a.order === 'frontline' && a.frontPostCount > 0);
      if (frontA) {
        selectArmy(frontA.id);
        flyTo(frontA.frontSectorMidX, frontA.frontSectorMidZ, 460, 0.25, 0.78);
      }
      syncHud(true);
      markDirty(24);
    });
  }

  document.getElementById('btn-order-raid').addEventListener('click', () => {
    if (!sim || selectedArmyId <= 0) return;
    sim.orderArmyRaidConvoys(selectedArmyId);
    syncHud(true);
    markDirty(16);
  });

  document.getElementById('btn-order-besiege').addEventListener('click', () => {
    if (!sim || selectedArmyId <= 0) return;
    const a = sim.armiesById[selectedArmyId];
    if (!a) return;
    const enemies = sim.cities
      .filter((c) => c.kingdomId !== a.kingdomId)
      .sort((c1, c2) => Math.hypot(c1.x - a.x, c1.z - a.z) - Math.hypot(c2.x - a.x, c2.z - a.z));
    if (enemies.length > 0) {
      sim.orderArmyBesiege(a.id, enemies[0].id);
      sim.pushEvent(`🏰 ${a.name} 奉命进军围攻敌方城邦【${enemies[0].name}】！`, 'war');
      syncHud(true);
      markDirty(16);
    }
  });

  document.getElementById('btn-order-supply').addEventListener('click', () => {
    if (!sim || selectedArmyId <= 0) return;
    const a = sim.armiesById[selectedArmyId];
    if (!a) return;
    const w = sim.dispatchSupplyConvoy(a);
    if (w) {
      sim.pushEvent(`✚ 已紧急调度白十字拉货马车（载粮 ${Math.round(w.cargo)}）疾驰前线为 ${a.name} 补满黄条与箭矢！`, 'info');
    } else {
      sim.pushEvent(`⚠️ 己方仓库暂无多余补给车可用，请切换城邦为「🌾全力产粮」！`, 'loss');
    }
    syncHud(true);
    markDirty(16);
  });

  document.getElementById('btn-order-focus').addEventListener('click', () => {
    if (!sim || selectedArmyId <= 0) return;
    const a = sim.armiesById[selectedArmyId];
    if (!a) return;
    followArmyId = a.id;
    controller.goalTarget.set(a.x, world.terrain.sampleHeight(a.x, a.z), a.z);
    controller.goalDistance = 260;
    controller.goalPitch = 0.64;
    markDirty(30);
  });

  // Right-click short tap on 3D map -> Move / Attack / Besiege with Selected Friendly Army!
  renderer.domElement.addEventListener('pointerdown', (ev) => {
    markDirty(14);
    if (ev.button === 2) rightDownPos = { x: ev.clientX, y: ev.clientY };
  });
  renderer.domElement.addEventListener('pointerup', (ev) => {
    markDirty(14);
    if (ev.button !== 2 || !rightDownPos || !sim || !view || !view.terrainMesh) return;
    const dragDist = Math.hypot(ev.clientX - rightDownPos.x, ev.clientY - rightDownPos.y);
    rightDownPos = null;
    if (dragDist > 6) return; // User was panning camera!

    const army = sim.armiesById[selectedArmyId];
    if (!army) return;
    if (sim.playerKingdomId >= 0 && army.kingdomId !== sim.playerKingdomId) return;

    const rect = renderer.domElement.getBoundingClientRect();
    mouseNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    mouseNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouseNdc, camera);
    const hits = raycaster.intersectObject(view.terrainMesh, false);
    if (!hits || !hits.length) return;
    const pt = hits[0].point;

    // Check if right-clicked near an enemy city -> besiege!
    const nearEnemyCity = sim.cities.find((c) => c.kingdomId !== army.kingdomId && Math.hypot(c.x - pt.x, c.z - pt.z) < 120);
    if (nearEnemyCity) {
      sim.orderArmyBesiege(army.id, nearEnemyCity.id);
      sim.pushEvent(`🏰 指令下达：${army.name} 进军围攻【${nearEnemyCity.name}】！`, 'war');
    } else if (sim.orderArmyMarch(army.id, pt.x, pt.z, 'march')) {
      sim.pushEvent(`🚩 指令下达：${army.name} 沿避山路线开赴 (${Math.round(pt.x)}, ${Math.round(pt.z)})`, 'info');
    } else {
      sim.pushEvent('⚠️ 无法命令部队进入高山峭壁或湖泊深水！', 'loss');
    }
    syncHud(true);
    markDirty(20);
  });

  // Paradox 3-Tier Seamless Zoom Presets!
  document.querySelectorAll('[data-zoom]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!sim || !world) return;
      const mode = btn.dataset.zoom;
      document.querySelectorAll('[data-zoom]').forEach((b) => b.classList.toggle('active', b === btn));

      if (mode === 'strategic') {
        flyTo(0, 0, 2760, 0.08, 1.08);
      } else if (mode === 'tactical') {
        // Focus right on the active HOI4 Frontline battleline showing continuous 1-soldier=1-point deployment!
        const combatArmy = sim.armies.find((a) => a.stance === 'FRONTLINE_HOLD' || a.stance === 'FRONTLINE_PUSH' || a.inCombat)
          || sim.armies.find((a) => a.order === 'frontline' && a.frontPostCount > 0)
          || sim.armies[0];
        if (combatArmy) {
          selectArmy(combatArmy.id);
          const tx = combatArmy.frontPostCount > 0 ? combatArmy.frontSectorMidX : combatArmy.x;
          const tz = combatArmy.frontPostCount > 0 ? combatArmy.frontSectorMidZ : combatArmy.z;
          flyTo(tx, tz, 410, 0.35, 0.78);
        } else {
          flyTo(0, 0, 420, 0.42, 0.72);
        }
      } else if (mode === 'street') {
        // Fly straight down onto a city-state with active 3D soldiers & road-facing Sculta buildings!
        const armyNearCity = sim.armies.find((a) => a.liveCount > 80);
        const cap = sim.cities[0];
        const fx = armyNearCity ? armyNearCity.x : (cap ? cap.x : 0);
        const fz = armyNearCity ? armyNearCity.z : (cap ? cap.z : 0);
        flyTo(fx, fz, 86, 0.56, 0.48);
      }
    });
  });

  // Scenario Buttons: M4 Frontline Clash, M3 Wall Gate Siege, M2 Cavalry Supply Raid & 30,000-Soldier Stress Test!
  const btnFront = document.getElementById('btn-scenario-front');
  if (btnFront) {
    btnFront.addEventListener('click', () => {
      if (!sim) return;
      const res = sim.triggerFrontlineClashScenario();
      if (res && res.a0) {
        selectArmy(res.a0.id);
        flyTo(res.center.x, res.center.z, 250, 0.35, 0.72);
      }
      syncHud(true);
      markDirty(24);
    });
  }

  const btnSiege = document.getElementById('btn-scenario-siege');
  if (btnSiege) {
    btnSiege.addEventListener('click', () => {
      if (!sim) return;
      const res = sim.triggerWallSiegeScenario();
      if (res && res.gate) {
        selectArmy(res.siegeForce.id);
        selectCity(res.city.id, false);
        flyTo(res.gate.x, res.gate.z, 132, 0.48, 0.54);
      }
      syncHud(true);
      markDirty(24);
    });
  }

  document.getElementById('btn-scenario-raid').addEventListener('click', () => {
    if (!sim) return;
    const res = sim.triggerCavalryRaidScenario();
    if (res && res.raiders) {
      selectArmy(res.raiders.id);
      flyTo((res.raiders.x + res.convoy.x) * 0.5, (res.raiders.z + res.convoy.z) * 0.5, 420, 0.35, 0.72);
    }
    syncHud(true);
    markDirty(24);
  });

  document.getElementById('btn-stress-30k').addEventListener('click', () => {
    if (!sim) return;
    sim.triggerStressTest30k();
    // Zoom to mid-high battle vista showing 30,000 individual 1-point soldiers streaming across valleys!
    const hot = sim.armies[0];
    flyTo(hot ? hot.x * 0.45 : 0, hot ? hot.z * 0.45 : 0, 560, 0.25, 0.80);
    syncHud(true);
    markDirty(30);
  });

  // Layer & Panel Toggles
  function bindToggle(id, cb) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', () => {
      const next = !el.classList.contains('active');
      el.classList.toggle('active', next);
      cb(next);
      markDirty(14);
    });
  }
  bindToggle('btn-toggle-nation', (v) => { if (view) { view.showNationBorders = v; view.forceTerritoryRefresh(); } });
  bindToggle('btn-toggle-city',   (v) => { if (view) { view.showCityBorders = v; view.forceTerritoryRefresh(); } });
  bindToggle('btn-toggle-supply', (v) => { if (view) view.showSupplyRoutes = v; });
  bindToggle('btn-toggle-supply-map', (v) => { if (view) { view.showSupplyHeatmap = v; view.forceTerritoryRefresh(); } });
  bindToggle('btn-toggle-front',  (v) => { if (view) { view.showFrontlines = v; view.forceTerritoryRefresh(); } });
  bindToggle('btn-toggle-doors',  (v) => { if (view) view.setDoorArrowsVisible(v); });
  bindToggle('btn-toggle-ai-player', (v) => { if (sim) sim.aiControlPlayer = v; });

  document.getElementById('btn-collapse-left').addEventListener('click', (ev) => {
    const p = document.getElementById('hud-left');
    p.classList.toggle('collapsed');
    ev.target.textContent = p.classList.contains('collapsed') ? '展开' : '收起';
  });
  document.getElementById('btn-collapse-right').addEventListener('click', (ev) => {
    const p = document.getElementById('hud-right');
    p.classList.toggle('collapsed');
    ev.target.textContent = p.classList.contains('collapsed') ? '展开' : '收起';
  });

  // Click-to-Fly 2D Minimap
  if (minimapCanvas) {
    minimapCanvas.addEventListener('click', (ev) => {
      if (!world) return;
      const rect = minimapCanvas.getBoundingClientRect();
      const nx = (ev.clientX - rect.left) / rect.width;
      const nz = (ev.clientY - rect.top) / rect.height;
      const wx = (nx - 0.5) * world.terrain.worldSizeM;
      const wz = (nz - 0.5) * world.terrain.worldSizeM;
      flyTo(wx, wz, Math.min(controller.distance, 620), controller.goalYaw, 0.78);
    });
  }

  // 6. Live War Attrition Chart & Grand Strategy Minimap Renderers
  function renderAttritionChart() {
    if (!chartCtx || !sim || !sim.history.length) return;
    const W = chartCanvas.width, H = chartCanvas.height;
    chartCtx.clearRect(0, 0, W, H);

    // Subtle gridlines
    chartCtx.strokeStyle = 'rgba(148,163,184,0.14)';
    chartCtx.lineWidth = 1;
    for (let y = 18; y < H; y += 22) {
      chartCtx.beginPath(); chartCtx.moveTo(0, y); chartCtx.lineTo(W, y); chartCtx.stroke();
    }

    const hist = sim.history;
    let maxVal = 500;
    for (let i = 0; i < hist.length; i++) {
      for (let k = 0; k < 3; k++) {
        if (hist[i].troops[k] > maxVal) maxVal = hist[i].troops[k];
        if (hist[i].casualties[k] > maxVal) maxVal = hist[i].casualties[k];
      }
    }

    const drawSeries = (getter, color, dashed) => {
      chartCtx.save();
      chartCtx.strokeStyle = color;
      chartCtx.lineWidth = dashed ? 1.2 : 2.0;
      if (dashed) chartCtx.setLineDash([3, 3]);
      chartCtx.beginPath();
      for (let i = 0; i < hist.length; i++) {
        const px = hist.length === 1 ? W * 0.5 : (i / (hist.length - 1)) * (W - 12) + 6;
        const py = H - 8 - (getter(hist[i]) / maxVal) * (H - 18);
        if (i === 0) chartCtx.moveTo(px, py);
        else chartCtx.lineTo(px, py);
      }
      chartCtx.stroke();
      chartCtx.restore();
    };

    for (let k = 0; k < 3; k++) {
      const col = schema.KINGDOMS[k].colorHex;
      drawSeries((h) => h.troops[k], col, false);
      drawSeries((h) => h.casualties[k], col + '99', true);
    }

    chartCtx.fillStyle = '#94a3b8';
    chartCtx.font = '9px sans-serif';
    chartCtx.fillText('实线:现役兵力  虚线:累计战损', 6, 11);
  }

  function renderMinimap() {
    if (!minimapCtx || !world || !sim) return;
    const S = minimapCanvas.width;
    const half = world.terrain.halfM;
    const scale = S / world.terrain.worldSizeM;

    // 1. Terrain background from BayTerrainField
    const bf = world.terrain.bayField;
    if (bf && bf._offCanvas) {
      minimapCtx.drawImage(bf._offCanvas, 0, 0, S, S);
    } else {
      minimapCtx.fillStyle = '#1e293b';
      minimapCtx.fillRect(0, 0, S, S);
    }

    // 2. Smooth National Territory Tint overlay
    if (view && view.territoryCanvas) {
      minimapCtx.save();
      minimapCtx.globalAlpha = 0.62;
      minimapCtx.drawImage(view.territoryCanvas, 0, 0, S, S);
      minimapCtx.restore();
    }

    // 3. Intercity Highways
    minimapCtx.strokeStyle = 'rgba(241,226,184,0.65)';
    minimapCtx.lineWidth = 1.2;
    for (let i = 0; i < world.highways.length; i++) {
      const pts = world.highways[i].pts;
      if (pts.length < 2) continue;
      minimapCtx.beginPath();
      minimapCtx.moveTo((pts[0][0] + half) * scale, (pts[0][1] + half) * scale);
      for (let j = 1; j < pts.length; j++) minimapCtx.lineTo((pts[j][0] + half) * scale, (pts[j][1] + half) * scale);
      minimapCtx.stroke();
    }

    // 4. 9 City-States
    for (let i = 0; i < sim.cities.length; i++) {
      const c = sim.cities[i];
      const mx = (c.x + half) * scale, mz = (c.z + half) * scale;
      const kd = schema.KINGDOMS[c.kingdomId];
      minimapCtx.fillStyle = kd.colorHex;
      minimapCtx.strokeStyle = '#fff';
      minimapCtx.lineWidth = c.role === 'capital' ? 1.8 : 1.1;
      minimapCtx.beginPath();
      minimapCtx.arc(mx, mz, c.role === 'capital' ? 4.8 : 3.2, 0, Math.PI * 2);
      minimapCtx.fill();
      minimapCtx.stroke();
    }

    // 5. Active Armies & Golden Supply Convoys
    for (let i = 0; i < sim.armies.length; i++) {
      const a = sim.armies[i];
      const mx = (a.x + half) * scale, mz = (a.z + half) * scale;
      minimapCtx.fillStyle = schema.KINGDOMS[a.kingdomId].colorLight;
      minimapCtx.fillRect(mx - 2, mz - 2, 4, 4);
    }
    minimapCtx.fillStyle = '#fbbf24';
    for (let i = 0; i < sim.convoys.length; i++) {
      const cv = sim.convoys[i];
      minimapCtx.fillRect((cv.x + half) * scale - 1.5, (cv.z + half) * scale - 1.5, 3, 3);
    }

    // 6. Camera Viewport Reticle
    const cx = (controller.target.x + half) * scale;
    const cz = (controller.target.z + half) * scale;
    const boxR = Math.max(5, Math.min(48, controller.distance * 0.025));
    minimapCtx.strokeStyle = '#ffffff';
    minimapCtx.lineWidth = 1.2;
    minimapCtx.strokeRect(cx - boxR, cz - boxR, boxR * 2, boxR * 2);
  }

  // 7. HUD Sync
  function fmtRate(v) {
    const r = Math.round(v);
    return { text: (r >= 0 ? `+${r}` : `${r}`), cls: r >= 0 ? 'rate-pos' : 'rate-neg' };
  }

  function syncHud(force) {
    if (!sim || !view || !swarm) return;
    const kId = activeKingdomId();
    const kd = sim.kingdoms[kId];
    const law = sim.getConscriptionLaw(kId);

    const yr = Math.floor((sim.simDay - 1) / 360) + 1;
    const dy = Math.floor((sim.simDay - 1) % 360) + 1;
    document.getElementById('top-clock').innerHTML = `📅 <b>Y${yr} D${dy}</b>`;
    document.getElementById('top-pop').textContent = kd.totalPop.toLocaleString();
    document.getElementById('top-manpower').textContent = `${kd.availableManpower.toLocaleString()}/${kd.eligibleManpower.toLocaleString()}`;
    document.getElementById('top-troops').textContent = kd.activeSoldiers.toLocaleString();

    const setRes = (id, rateId, val, rate) => {
      document.getElementById(id).textContent = Math.round(val).toLocaleString();
      const el = document.getElementById(rateId);
      const fr = fmtRate(rate);
      el.textContent = fr.text;
      el.className = fr.cls;
    };
    setRes('res-food',  'rate-food',  kd.stock.food,  kd.netRate.food);
    setRes('res-sword', 'rate-sword', kd.stock.sword, kd.netRate.sword);
    setRes('res-bow',   'rate-bow',   kd.stock.bow,   kd.netRate.bow);
    setRes('res-horse', 'rate-horse', kd.stock.horse, kd.netRate.horse);

    // Left Drawer: Kingdom Title + Gear Quality + Theater Commander Target
    const cmd = sim.commanders && sim.commanders[kId];
    const tgtTxt = (cmd && cmd.targetCityName) ? ` · 🎯主攻【${cmd.targetCityName}】` : '';
    document.getElementById('left-kingdom-title').textContent = `👑 ${kd.name}（${kd.cityCount}城 · ${kd.gearLabel || '工厂后勤'}）`;
    document.getElementById('lbl-law-badge').textContent = law.short;
    document.getElementById('law-desc').textContent =
      `${law.desc}（产粮 ${Math.round(law.foodProdMult * 100)}% · 军备 ${Math.round(law.armsProdMult * 100)}%${tgtTxt}）`;
    document.querySelectorAll('.law-btn').forEach((b) => b.classList.toggle('active', b.dataset.lawId === law.id));

    // City-State Roster
    const cityListEl = document.getElementById('city-list');
    document.getElementById('lbl-city-summary').textContent = `${kd.cityCount}/${sim.cities.length} 城 · 夺城 ${sim.totalCitiesCaptured || 0}`;
    cityListEl.innerHTML = sim.cities.map((c) => {
      const ck = schema.KINGDOMS[c.kingdomId];
      const icon = c.role === 'capital' ? '👑' : (c.role === 'town' ? '🏘️' : '🛡️');
      const cls = `city-row${c.id === selectedCityId ? ' selected' : ''}${c.underSiege ? ' siege' : ''}`;
      const siegeTxt = c.anyGateBreached
        ? ` 💥破门·街${c.capturedStreetNodes || 0}/${c.totalStreetNodes || 1}`
        : (c.underSiege ? ` 🚪门${c.gateHpPct != null ? c.gateHpPct : 100}%` : '');
      const civTxt = c.activeCivilians != null ? ` · 👷${c.activeCivilians}` : '';
      return `<div class="${cls}" data-cid="${c.id}">
        <span style="display:flex;align-items:center;gap:5px;"><span class="city-dot" style="background:${ck.colorHex}"></span><b>${icon}${c.name}</b></span>
        <span class="city-meta">${Math.round(c.pop)}人${civTxt} · 🍞${Math.round(c.stock.food)}${siegeTxt}</span>
      </div>`;
    }).join('');
    cityListEl.querySelectorAll('[data-cid]').forEach((el) => {
      el.addEventListener('click', () => selectCity(Number(el.dataset.cid), true));
    });

    const selCity = sim.cities[selectedCityId];
    if (selCity) {
      const ownerName = schema.KINGDOMS[selCity.kingdomId].name;
      const pModeMeta = schema.getCityProdMode ? schema.getCityProdMode(selCity.prodMode) : null;
      const prodHintEl = document.getElementById('prod-mode-hint');
      if (prodHintEl) {
        prodHintEl.textContent = `🏭 【${selCity.name}】工厂产线：${pModeMeta ? pModeMeta.name : '均衡'}（日产 粮${Math.round(selCity.prodRate.food)} 剑+${Math.round(selCity.prodRate.sword)} 弓+${Math.round(selCity.prodRate.bow)} 马+${Math.round(selCity.prodRate.horse)}）`;
      }
      document.querySelectorAll('.prod-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.prodId === selCity.prodMode);
      });
      document.getElementById('draft-city-hint').textContent = selCity.kingdomId === kId
        ? `当前征兵城邦：【${selCity.name}】（壮丁 ${Math.round(selCity.manpowerPool)} · 剑${Math.round(selCity.stock.sword)} 弓${Math.round(selCity.stock.bow)} 马${Math.round(selCity.stock.horse)}）`
        : `正在查看敌城【${selCity.name}】（${ownerName}）· 编组将自动从己方主城出兵`;
    }

    // Selected Army Inspector (Dual Bars: Green HP Bar + Yellow Supply/Org Bar!)
    const army = sim.armiesById[selectedArmyId];
    const inspEl = document.getElementById('army-inspector');
    const orderBadge = document.getElementById('lbl-army-order');
    if (army && army.liveCount > 0) {
      const ak = schema.KINGDOMS[army.kingdomId];
      const hpPct = Math.round(Math.min(1, army.liveCount / Math.max(1, army.initialCount || army.liveCount)) * 100);
      const yelPct = Math.round(Math.min(1, army.supplyRatio * 0.65 + (army.avgMorale / 100) * 0.35) * 100);
      const yelCol = yelPct < 20 ? '#ef4444' : (yelPct < 45 ? '#f97316' : '#facc15');
      const roleMap = { spearhead: '🗡️主攻破城', frontline: '🛡️前线推线', flank: '🐎侧翼截粮', garrison: '🏰城墙守备' };
      const stanceMeta = (schema.TACTICAL_STANCE && schema.TACTICAL_STANCE[army.stance]) || null;
      orderBadge.textContent = stanceMeta ? `${stanceMeta.icon}${stanceMeta.label}` : (roleMap[army.tacticRole] || '前线作战');
      inspEl.innerHTML = `
        <div style="display:flex;justify-content:space-between;">
          <b style="color:${ak.colorLight};">${army.name}</b>
          <b>${army.liveCount.toLocaleString()}/${(army.initialCount || army.liveCount).toLocaleString()} 人</b>
        </div>
        <div style="font-size:10.5px;color:#cbd5e1;margin-top:2px;">
          ${roleMap[army.tacticRole] || '⚔️主力'} · 步<b>${army.infCount}</b> 弓<b>${army.arcCount}</b> 骑<b>${army.cavCount}</b>（机动<b>${army.speedFactor}×</b>）
        </div>
        <div style="font-size:10px;color:#86efac;margin-top:3px;">💚 血条（兵力完整度）<b>${hpPct}%</b></div>
        <div class="bar-track"><div class="bar-fill" style="width:${hpPct}%;background:#22c55e;"></div></div>
        <div style="font-size:10px;color:#fde047;margin-top:3px;">💛 黄条（粮草补给 ${Math.round(army.supplyRatio * 100)}% · 组织 ${Math.round(army.avgMorale)}% · ${army.daysOfSupply}天）</div>
        <div class="bar-track"><div class="bar-fill" style="width:${yelPct}%;background:${yelCol};"></div></div>
      `;
    } else {
      orderBadge.textContent = '未选中';
    }

    // Event Log + White-Cross Supply Wagon Fleet Status
    const kWagons = sim.convoys.filter((w) => w.alive && w.kingdomId === kId).length;
    document.getElementById('lbl-convoy-cnt').textContent = `✚ 马车 ${kWagons}/${sim.convoys.length} · 投送 ${sim.totalSupplyDeliveries || 0}次`;
    document.getElementById('event-log').innerHTML = sim.events.slice(0, 8).map((e) => (
      `<div class="ev-line ${e.kind}">[${e.time}] ${e.text}</div>`
    )).join('');

    // Right Telemetry Panel
    const vt = view.telemetry;
    document.getElementById('zoom-tier-label').textContent = vt.zoomLabel;
    document.getElementById('perf-fps').textContent = Math.round(measuredFps);
    document.getElementById('perf-dc').textContent = renderer.info.render.calls;
    document.getElementById('perf-sim').textContent = `${swarm.lastSimMs.toFixed(1)}ms`;
    document.getElementById('perf-soldiers').textContent = swarm.activeCount.toLocaleString();
    document.getElementById('perf-3d').textContent = vt.rendered3dSoldiers.toLocaleString();
    document.getElementById('perf-alt').textContent = `${Math.round(vt.agl)}m`;

    const totalCas = sim.kingdoms[0].casualties + sim.kingdoms[1].casualties + sim.kingdoms[2].casualties;
    document.getElementById('lbl-casualties').textContent = `总战损 ${totalCas.toLocaleString()}`;

    // Highlight active zoom tier button on bottom dock
    document.querySelectorAll('[data-zoom]').forEach((b) => {
      b.classList.toggle('active', b.dataset.zoom === vt.zoomTier);
    });

    renderAttritionChart();
  }

  // 8. Main Render & Simulation Loop (Full speed during action/camera move; clean idle-rest when paused & settled)
  window.addEventListener('pointermove', () => { if (controller._dragging) markDirty(10); }, { passive: true });
  window.addEventListener('wheel', () => markDirty(18), { passive: true });
  window.addEventListener('keydown', () => markDirty(14), { passive: true });
  document.addEventListener('click', () => markDirty(18), true);

  let lastTs = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;

    if (followArmyId > 0 && sim && sim.armiesById[followArmyId]) {
      const fa = sim.armiesById[followArmyId];
      controller.goalTarget.set(fa.x, world.terrain.sampleHeight(fa.x, fa.z), fa.z);
    }

    controller.update(dt);
    const camDelta =
      camera.position.distanceToSquared(prevCamPos) +
      controller.target.distanceToSquared(prevCamTarget);

    const running = sim && sim.speed > 0;
    const needRender = view && (running || camDelta > 1e-4 || dirtyFrames > 0);

    if (needRender) {
      fpsFrames++;
      fpsAccum += dt;
      if (fpsAccum >= 0.45) {
        measuredFps = fpsFrames / fpsAccum;
        fpsFrames = 0;
        fpsAccum = 0;
      }

      sunLight.target.position.set(controller.target.x, controller.target.y, controller.target.z);
      sunLight.position.set(controller.target.x + 160, controller.target.y + 260, controller.target.z + 140);
      sunLight.target.updateMatrixWorld();

      if (sim) sim.step(dt);
      view.update(camera, now * 0.001);
      renderer.render(scene, camera);

      prevCamPos.copy(camera.position);
      prevCamTarget.copy(controller.target);
      if (dirtyFrames > 0) dirtyFrames--;
    }

    if (now - lastHudTs > (needRender ? 360 : 850)) {
      lastHudTs = now;
      syncHud(false);
    }
    if (now - lastMiniTs > (needRender ? 650 : 1200)) {
      lastMiniTs = now;
      renderMinimap();
    }
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    markDirty(12);
  });

  requestAnimationFrame(animate);
  await bootCampaign(1388);
})();
