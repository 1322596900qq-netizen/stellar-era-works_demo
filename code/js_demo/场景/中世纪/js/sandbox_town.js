// js/sandbox_town.js
// Full Medieval Era 1 Territory Diorama Sandbox (Manor Lords / Foundation / Farthest Frontier Style)
// Integrates:
//  - All 48 Sculta Era 1 buildings & static entities (62 placed instances across 6 organic districts)
//  - World 6-Tier LOD (LOD0-LOD5) strictly synchronized with commit a357fe7:
//      * Tree LOD0-1 -> Building LOD0 | Tree LOD2-3 -> Building LOD1 | Tree LOD4-5 -> Building LOD2
//  - Reused @casmo/tree.js 5 European forest species with Painterly/Stylized & 4-Season switching
//  - Reused Seamless Noisy Painterly Grass + Non-Overlapping Flagstone-to-Dirt Road Network
//  - Reused Era 1 14-profession Blockman villagers strolling across roads & plazas
(function () {
  'use strict';

  // Carefully collision-checked coordinates across 220m x 220m medieval territory
  // Note: Sculta -Y front exports as glTF +Z front (rotY = 0 faces South +Z; rotY = PI faces North -Z)
  const PLACEMENTS = [
    // --- 1. Civic & Market Heart (Center) ---
    { id: 'civ_manor_hall',       x:   0, z: -15, rot: 0,           zone: '市政广场' },
    { id: 'civ_parish_church',    x: -17, z: -15, rot: 0.14,        zone: '市政广场' },
    { id: 'civ_monastery_school', x:  18, z: -15, rot: -0.14,       zone: '市政广场' },
    { id: 'food_village_well',    x:  -6, z:   2, rot: 0.3,         zone: '市政广场' },
    { id: 'civ_trading_post',     x:   0, z:  13, rot: Math.PI,     zone: '市政广场' },
    { id: 'civ_tavern_inn',       x: -17, z:  13, rot: Math.PI - 0.12, zone: '市政广场' },
    { id: 'res_merchant_house',   x:  17, z:  13, rot: Math.PI + 0.12, zone: '市政广场' },
    { id: 'food_bakery_oven',     x: -26, z:  -4, rot: Math.PI / 2, zone: '老城街区' },
    { id: 'food_butcher_shop',    x: -26, z:  24, rot: Math.PI / 2, zone: '老城街区' },
    { id: 'ind_weaver_tailor',    x:  27, z: -27, rot: -0.35,       zone: '老城街区' },
    { id: 'civ_apothecary',       x:  26, z:  25, rot: -Math.PI / 2, zone: '老城街区' },
    { id: 'res_timber_burgage',   x: -13, z:  29, rot: Math.PI,     zone: '老城街区' },
    { id: 'res_timber_burgage',   x:  13, z:  29, rot: Math.PI,     zone: '老城街区' },
    { id: 'res_timber_burgage',   x: -31, z: -20, rot: 0.45,        zone: '老城街区' },
    { id: 'res_stone_manor_villa',x: -14, z: -32, rot: 0,           zone: '领主上城' },
    { id: 'ind_builders_guild',   x:  14, z: -32, rot: 0,           zone: '领主上城' },

    // --- 2. Pastoral Farmland & Livestock (West / Southwest) ---
    { id: 'food_windmill',        x: -44, z: -10, rot: 0.25,        zone: '风车农田' },
    { id: 'food_farmhouse_barn',  x: -60, z: -10, rot: 0.12,        zone: '风车农田' },
    { id: 'log_granary',          x: -43, z:  16, rot: Math.PI,     zone: '风车农田' },
    { id: 'food_brewery_malthouse',x:-60, z:  16, rot: Math.PI,     zone: '风车农田' },
    { id: 'live_sheepfold',       x: -78, z:  -9, rot: Math.PI / 2, zone: '河谷牧场' },
    { id: 'live_cattle_barn',     x: -78, z:  10, rot: Math.PI / 2, zone: '河谷牧场' },
    { id: 'live_horse_stable',    x: -78, z:  29, rot: Math.PI / 2, zone: '河谷牧场' },
    { id: 'res_thatch_cottage',   x: -43, z: -27, rot: 0.18,        zone: '农夫村落' },
    { id: 'res_thatch_cottage',   x: -56, z: -27, rot: -0.10,       zone: '农夫村落' },
    { id: 'res_pioneer_tent_hut', x: -69, z: -26, rot: 0.28,        zone: '拓荒前哨' },
    { id: 'log_wagon_post',       x: -43, z:  32, rot: Math.PI,     zone: '车马驿站' },
    { id: 'ent_trade_wagon',      x: -35, z:   5, rot: Math.PI / 2, zone: '商路车队' },
    { id: 'ent_oxcart_barrow',    x: -52, z:   3, rot: 0.45,        zone: '农耕物流' },
    { id: 'ent_livestock_herd',   x: -60, z:  32, rot: 0.20,        zone: '河谷牧场' },

    // --- 3. Deep Forest Logging, Foraging & Hunting (North / Northwest) ---
    { id: 'res_logging_camp',     x: -48, z: -48, rot: 0.30,        zone: '林区伐木' },
    { id: 'res_forester_lodge',   x: -30, z: -53, rot: 0.12,        zone: '林区伐木' },
    { id: 'res_sawmill',          x: -11, z: -51, rot: 0,           zone: '溪畔锯木' },
    { id: 'food_forager_hut',     x: -66, z: -46, rot: 0.42,        zone: '林区采集' },
    { id: 'food_hunter_camp',     x: -48, z: -66, rot: 0.10,        zone: '猎人林地' },
    { id: 'res_charcoal_kiln',    x:   9, z: -51, rot: -0.18,       zone: '能源炭窑' },

    // --- 4. Mining, Kilns & Iron/Glass/Gold Metallurgy (East) ---
    { id: 'log_storehouse',       x:  31, z:  -3, rot: -Math.PI / 2,zone: '仓储中心' },
    { id: 'res_brick_kiln',       x:  46, z: -22, rot: -0.22,       zone: '矿冶工坊' },
    { id: 'res_shaft_mine',       x:  65, z: -23, rot: -0.38,       zone: '矿山采掘' },
    { id: 'res_stonecutter_camp', x:  76, z:  -6, rot: -Math.PI / 2,zone: '矿山采掘' },
    { id: 'ind_bloomery_furnace', x:  51, z:  -3, rot: -Math.PI / 2,zone: '矿冶工坊' },
    { id: 'ind_blacksmith',       x:  40, z:  13, rot: Math.PI,     zone: '矿冶工坊' },
    { id: 'ind_glassworks',       x:  57, z:  14, rot: Math.PI,     zone: '矿冶工坊' },
    { id: 'ind_gold_refinery',    x:  44, z:  30, rot: Math.PI,     zone: '矿冶工坊' },
    { id: 'ent_ore_quarry_nodes', x:  72, z:  10, rot: -0.45,       zone: '矿脉露头' },

    // --- 5. Coastal Harbor, Shipyard & Sailing Fleet (South Waterfront) ---
    { id: 'log_harbor_pier',      x:   0, z:  54.2, y: -0.09, rot: 0,           zone: '海港码头' },
    { id: 'log_shipyard',         x:  28, z:  54.2, y: -0.09, rot: 0,           zone: '海湾船坞' },
    { id: 'food_fisherman_wharf', x: -27, z:  54.2, y: -0.09, rot: 0,           zone: '渔村栈桥' },
    { id: 'ent_medieval_cog',     x: -11, z:  70.5, y: -0.32, rot: 0.42,        zone: '航海帆船' },
    { id: 'ent_medieval_cog',     x:  15, z:  73.5, y: -0.32, rot: -0.58,       zone: '航海帆船' },

    // --- 6. Northern Frontier Castle & Outpost (Northeast) ---
    { id: 'mil_frontier_outpost', x:  26, z: -55, rot: -0.10,       zone: '边疆城防' },
    { id: 'mil_stone_keep',       x:  48, z: -57, rot: -0.24,       zone: '边疆城防' },

    // --- 7. 5 Monumental Medieval Wonders (Grand Perimeter Landmarks) ---
    { id: 'won_gothic_cathedral',        x: -36, z: -90, rot: 0,           zone: '奇观·帝国大教堂' },
    { id: 'won_royal_citadel',           x:  12, z: -92, rot: 0,           zone: '奇观·皇家城堡要塞' },
    { id: 'won_grand_colosseum',         x:  86, z: -48, rot: -0.24,       zone: '奇观·圆形斗兽场' },
    { id: 'won_classical_grand_theater', x:  88, z:  28, rot: -0.42,       zone: '奇观·古典大歌剧院' },
    { id: 'won_bronze_guardian_colossus',x: -44, z:  78, y: 0.45, rot: 0.25, zone: '奇观·海港守护巨像' },

    // --- 8. Era 1 Synced Medieval Resources & Products Yard Displays (All 15 Fine 3D Models!) ---
    { id: 'res_e1_wood',          x: -22, z: -46, rot: 0.2,  zone: '林区原木堆场' },
    { id: 'res_e1_plank',         x:  -5, z: -44, rot: 0.0,  zone: '锯木板材堆场' },
    { id: 'res_e1_charcoal',      x:  15, z: -45, rot: 0.4,  zone: '炭窑木炭堆场' },
    { id: 'res_e1_stone',         x:  66, z:  -5, rot: 0.1,  zone: '采石场石料' },
    { id: 'res_e1_clay',          x:  38, z: -19, rot: 0.3,  zone: '砖窑黏土堆' },
    { id: 'res_e1_brick',         x:  40, z: -16, rot: 0.0,  zone: '砖窑红砖垛' },
    { id: 'res_e1_iron_ore',      x:  58, z: -14, rot: 0.5,  zone: '铁矿石货箱' },
    { id: 'res_e1_iron_ingot',    x:  43, z:  -2, rot: 0.2,  zone: '熔炉生铁锭' },
    { id: 'res_e1_iron_tool',     x:  34, z:   9, rot: 0.0,  zone: '铁匠铺工具架' },
    { id: 'res_e1_sand',          x:  50, z:  11, rot: 0.4,  zone: '玻璃工坊石英砂' },
    { id: 'res_e1_glass',         x:  52, z:  10, rot: 0.1,  zone: '平板玻璃货架' },
    { id: 'res_e1_gold_bar',      x:  36, z:  27, rot: 0.2,  zone: '金库精炼金锭' },
    { id: 'res_e1_wheat',         x: -36, z:  13, rot: 0.1,  zone: '谷仓小麦麻袋' },
    { id: 'res_e1_flour_bread',   x:  -7, z:  10, rot: 0.0,  zone: '集市面粉面包' },
    { id: 'res_e1_cloth_garment', x:   7, z:  10, rot: 0.3,  zone: '商贸布匹成衣' },
    { id: 'res_e1_weapons_armor', x:  35, z: -53, rot: 0.15, zone: '城防兵械甲胄架' },
  ];

  // Camera sightseeing presets for the Sandbox Territory
  const CAMERA_PRESETS = [
    { id: 'overview',  label: '领地全景',     target: [4, 6, -6],     dist: 158, yaw: 0.46, pitch: 0.66 },
    { id: 'wonders',   label: '🏛️ 五大奇观',  target: [12, 12, -56],  dist: 142, yaw: 0.36, pitch: 0.54 },
    { id: 'plaza',     label: '市政教堂广场', target: [0, 4, -3],     dist: 48,  yaw: 0.36, pitch: 0.48 },
    { id: 'farmland',  label: '风车农耕牧场', target: [-54, 3, 4],    dist: 56,  yaw: 0.62, pitch: 0.50 },
    { id: 'forest',    label: '林区伐木锯木', target: [-30, 3, -52],  dist: 54,  yaw: 0.42, pitch: 0.52 },
    { id: 'industry',  label: '矿冶高炉铁匠', target: [52, 4, 0],     dist: 54,  yaw: -0.55, pitch: 0.48 },
    { id: 'harbor',    label: '海港巨像船坞', target: [-12, 6, 62],   dist: 76,  yaw: 0.48, pitch: 0.40 },
    { id: 'castle',    label: '城堡与要塞',   target: [24, 10, -76],  dist: 72,  yaw: -0.35, pitch: 0.46 },
    { id: 'orbit',     label: '环绕巡航',     orbit: true },
  ];

  function geoTris(geo) {
    if (!geo) return 0;
    return geo.index ? geo.index.count / 3 : (geo.attributes.position ? geo.attributes.position.count / 3 : 0);
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class MedievalSandboxTown {
    constructor(scene, mats, manifest) {
      this.scene = scene;
      this.mats = mats;
      this.manifest = manifest;
      this.assetMap = new Map(manifest.assets.map((a) => [a.id, a]));

      this.root = new THREE.Group();
      this.root.name = 'medieval_era1_sandbox';
      this.scene.add(this.root);

      this.worldLod = 0; // 0..5 (World/Tree LOD0-5 -> Building LOD0-2)
      this.treeStyle = 'painterly';
      this.treeSeason = 'summer';

      this.buildingSlots = []; // { placement, asset, group, lodCache: {lod0,lod1,lod2}, activeLod }
      this.treeGroup = new THREE.Group();
      this.treeGroup.name = 'tree_js_forest';
      this.treeSpots = [];
      this.treeDataCache = new Map();
      this.treeLodTotals = [0, 0, 0, 0, 0, 0];
      this.bldgLodTotals = [0, 0, 0];
      this.villagers = [];
      this.pickTargets = [];
      this.built = false;
    }

    setVisible(v) {
      this.root.visible = v;
    }

    worldLodToBuildingLod(wLod) {
      // Exact mapping from commit a357fe7: World/Tree LOD0-1 -> Bldg LOD0, LOD2-3 -> LOD1, LOD4-5 -> LOD2
      if (wLod <= 1) return 'lod0';
      if (wLod <= 3) return 'lod1';
      return 'lod2';
    }

    async build(onProgress) {
      if (this.built) return;
      this.built = true;

      this._buildTerrainAndWater();
      this._buildRoads();
      this._buildWheatFields();
      this._generateTreeSpots();
      this.root.add(this.treeGroup);
      this._rebuildForest();
      this._buildVillagers();

      // Load all 48 unique assets once (cached) and instantiate 62 placements cleanly
      const total = PLACEMENTS.length;
      let done = 0;
      const bldgLod = this.worldLodToBuildingLod(this.worldLod);

      const batchSize = 8;
      for (let i = 0; i < PLACEMENTS.length; i += batchSize) {
        const chunk = PLACEMENTS.slice(i, i + batchSize);
        await Promise.all(chunk.map(async (pl) => {
          const asset = this.assetMap.get(pl.id);
          if (!asset) return;
          const slotGroup = new THREE.Group();
          slotGroup.position.set(pl.x, pl.y || 0, pl.z);
          slotGroup.rotation.y = pl.rot || 0;
          slotGroup.userData.sandboxMeta = { asset, placement: pl };
          this.root.add(slotGroup);

          const model = await window.MedievalGLBLoader.load(asset.files[bldgLod]);
          const hideSelfWater = pl.id === 'log_harbor_pier' || pl.id === 'log_shipyard' || pl.id === 'food_fisherman_wharf';
          model.traverse((c) => {
            if (hideSelfWater && c.name === 'water') c.visible = false;
            if (c.isMesh) c.userData.sandboxMeta = { asset, placement: pl };
          });
          slotGroup.add(model);

          const slot = {
            placement: pl,
            asset,
            group: slotGroup,
            lodCache: { [bldgLod]: model },
            activeLod: bldgLod,
          };
          this.buildingSlots.push(slot);
          this.pickTargets.push(slotGroup);
          done++;
          if (onProgress) onProgress(done, total, asset.name);
        }));
      }

      let t0 = 0, t1 = 0, t2 = 0;
      this.buildingSlots.forEach((s) => {
        const L = s.asset.lod;
        t0 += L.lod0Tris;
        t1 += L.lod1Tris;
        t2 += L.lod2Tris;
      });
      this.bldgLodTotals = [t0, t1, t2];
    }

    _buildTerrainAndWater() {
      const A = window.MedievalAssets;
      const grassTex = A && A.createNoisyGrassTexture
        ? A.createNoisyGrassTexture({ size: 512, seed: 301, repeatX: 52, repeatY: 52 })
        : null;

      // Huge seamless meadowland north of shoreline (3600m x 2200m) so 1875m LOD5 jump has ZERO horizon seams!
      const landMat = new THREE.MeshStandardMaterial({
        color: grassTex ? 0xffffff : 0x6ba644,
        map: grassTex || null,
        roughness: 0.94,
        metalness: 0.0,
      });
      const land = new THREE.Mesh(new THREE.PlaneGeometry(3600, 2200), landMat);
      land.rotation.x = -Math.PI / 2;
      land.position.set(0, -0.02, -1048);
      land.receiveShadow = true;
      this.root.add(land);

      // Gentle sandy-earth coastal shoreline strip along Z ~ 53
      const shore = new THREE.Mesh(
        new THREE.PlaneGeometry(3600, 10),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(0xc2b28a).convertSRGBToLinear(), roughness: 0.95 })
      );
      shore.rotation.x = -Math.PI / 2;
      shore.position.set(0, -0.035, 54.5);
      shore.receiveShadow = true;
      this.root.add(shore);

      // Wide Southern coastal bay sea water (3600m x 1800m)
      const seaMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x3a7da0).convertSRGBToLinear(),
        roughness: 0.18,
        metalness: 0.14,
        envMapIntensity: 1.35,
      });
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(3600, 1800), seaMat);
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(0, -0.08, 952);
      sea.receiveShadow = true;
      this.root.add(sea);

      // Fortified Granite Harbor Island supporting Bronze Guardian Colossus (-44, 78)
      const island = new THREE.Mesh(
        new THREE.CylinderGeometry(14.5, 17.5, 1.35, 12),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(0x6e6a62).convertSRGBToLinear(), roughness: 0.90 })
      );
      island.position.set(-44, -0.22, 78);
      island.receiveShadow = true;
      this.root.add(island);

      // Millstream brook running through Sawmill on northern woodland
      const brook = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 52),
        seaMat
      );
      brook.rotation.x = -Math.PI / 2;
      brook.position.set(-15.8, 0.03, -64);
      this.root.add(brook);

      // Soft rolling distant medieval green hills around the horizon
      const hillMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x558441).convertSRGBToLinear(),
        roughness: 0.95,
      });
      const rand = mulberry32(4409);
      for (let i = 0; i < 18; i++) {
        const ang = Math.PI + (i / 17) * Math.PI; // north/west/east arc behind town
        const rad = 135 + rand() * 32;
        const hx = Math.cos(ang) * rad;
        const hz = Math.sin(ang) * rad - 12;
        const rx = 24 + rand() * 26;
        const ry = 8 + rand() * 14;
        const hill = new THREE.Mesh(new THREE.SphereGeometry(rx, 14, 10), hillMat);
        hill.scale.set(1.2, ry / rx, 0.9);
        hill.position.set(hx, -ry * 0.25, hz);
        this.root.add(hill);
      }
    }

    _buildRoads() {
      const A = window.MedievalAssets;
      if (!A || !A.createRoadNetwork) return;

      // Central circular cobblestone civic plaza around (0, 0)
      const plazaMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xb8b09e).convertSRGBToLinear(),
        roughness: 0.88,
      });
      const plaza = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 11.8, 0.08, 28), plazaMat);
      plaza.position.set(0, 0.015, 0);
      plaza.receiveShadow = true;
      this.root.add(plaza);

      // Non-overlapping arbitrary-angle flagstone-to-dirt road network graph!
      const graph = {
        nodes: [
          { id: 'c',   x:   0, z:   0 },
          { id: 'n1',  x:   0, z: -26 },
          { id: 'n2',  x:   0, z: -42 },
          { id: 'nw',  x: -44, z: -40 },
          { id: 'ne',  x:  38, z: -44 },
          { id: 'w1',  x: -30, z:   3 },
          { id: 'w2',  x: -66, z:   5 },
          { id: 'e1',  x:  26, z:   1 },
          { id: 'e2',  x:  62, z:   0 },
          { id: 's1',  x:   0, z:  24 },
          { id: 's2',  x:   0, z:  42 },
          { id: 'sw',  x: -30, z:  41 },
          { id: 'se',  x:  30, z:  41 },
        ],
        edges: [
          { a: 'c',  b: 'n1', width: 4.8, type: 'flagstone' },
          { a: 'n1', b: 'n2', width: 4.0, type: 'flagstone' },
          { a: 'n2', b: 'nw', width: 3.4, type: 'dirt' },
          { a: 'n2', b: 'ne', width: 3.6, type: 'dirt' },
          { a: 'c',  b: 'w1', width: 4.6, type: 'flagstone' },
          { a: 'w1', b: 'w2', width: 3.6, type: 'dirt' },
          { a: 'c',  b: 'e1', width: 4.6, type: 'flagstone' },
          { a: 'e1', b: 'e2', width: 3.6, type: 'dirt' },
          { a: 'c',  b: 's1', width: 5.0, type: 'flagstone' },
          { a: 's1', b: 's2', width: 4.6, type: 'flagstone' },
          { a: 's2', b: 'sw', width: 3.4, type: 'dirt' },
          { a: 's2', b: 'se', width: 3.4, type: 'dirt' },
        ],
      };

      const roadMesh = A.createRoadNetwork(this.mats, graph, { yOffset: 0.055, detail: 'high', seed: 1609 });
      this.root.add(roadMesh);
    }

    _buildWheatFields() {
      // Golden medieval strip-plowed wheat fields beside Windmill & Farmhouse Barn
      const fieldConfigs = [
        { x: -53, z: 3, w: 18, d: 11, rot: 0.05 },
        { x: -64, z: -20, w: 14, d: 9, rot: -0.04 },
      ];
      const soilMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x6b5134).convertSRGBToLinear(),
        roughness: 0.95,
      });
      const wheatMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xdcb848).convertSRGBToLinear(),
        roughness: 0.88,
      });

      fieldConfigs.forEach((fc) => {
        const g = new THREE.Group();
        g.position.set(fc.x, 0.03, fc.z);
        g.rotation.y = fc.rot;
        const soil = new THREE.Mesh(new THREE.BoxGeometry(fc.w, 0.08, fc.d), soilMat);
        soil.receiveShadow = true;
        g.add(soil);

        const rows = Math.floor(fc.d / 0.85);
        const stripGeo = new THREE.BoxGeometry(fc.w - 0.8, 0.62, 0.44);
        const inst = new THREE.InstancedMesh(stripGeo, wheatMat, rows);
        const m4 = new THREE.Matrix4();
        for (let r = 0; r < rows; r++) {
          const rz = -fc.d * 0.5 + 0.65 + r * 0.82;
          m4.makeTranslation(0, 0.34, rz);
          inst.setMatrixAt(r, m4);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = true;
        inst.receiveShadow = true;
        g.add(inst);
        this.root.add(g);
      });
    }

    _generateTreeSpots() {
      const rand = mulberry32(9901);
      const speciesPool = ['oak', 'oak', 'maple', 'birch', 'pine', 'spruce'];
      const spots = [];

      function tooCloseToBuilding(x, z) {
        if (z > 46) return true; // keep bay water clear
        // Keep central plaza & main road corridors clear
        if (Math.hypot(x, z) < 16) return true;
        if (Math.abs(x) < 6 && z > -46 && z < 50) return true;
        if (Math.abs(z - 2) < 6 && x > -72 && x < 72) return true;
        for (const pl of PLACEMENTS) {
          const pad = pl.id.startsWith('won_') ? 21.0 : 11.2;
          if (Math.hypot(x - pl.x, z - pl.z) < pad) return true;
        }
        for (const s of spots) {
          if (Math.hypot(x - s.x, z - s.z) < 5.6) return true;
        }
        return false;
      }

      // 1. Dense northern & northwestern medieval woodland around Logging / Forester / Hunter / Forager
      for (let i = 0; i < 420 && spots.length < 78; i++) {
        const x = -102 + rand() * 196;
        const z = -98 + rand() * 62;
        if (!tooCloseToBuilding(x, z)) {
          spots.push({
            x, z,
            species: speciesPool[Math.floor(rand() * speciesPool.length)],
            scale: 0.85 + rand() * 0.48,
            rotY: rand() * Math.PI * 2,
          });
        }
      }
      // 2. Scenic perimeter trees framing West farmland, East quarry hills & Coastal bluffs
      for (let i = 0; i < 360 && spots.length < 118; i++) {
        const side = i % 3;
        let x, z;
        if (side === 0) { x = -106 + rand() * 24; z = -34 + rand() * 82; }
        else if (side === 1) { x = 76 + rand() * 32; z = -42 + rand() * 88; }
        else { x = -72 + rand() * 144; z = -34 + rand() * 76; }
        if (!tooCloseToBuilding(x, z)) {
          spots.push({
            x, z,
            species: speciesPool[Math.floor(rand() * speciesPool.length)],
            scale: 0.80 + rand() * 0.45,
            rotY: rand() * Math.PI * 2,
          });
        }
      }
      this.treeSpots = spots;
    }

    _getSpeciesData(species, seedIdx) {
      const A = window.MedievalAssets;
      const key = `${this.treeStyle}_${this.treeSeason}_${species}`;
      if (!this.treeDataCache.has(key)) {
        const data = A.buildTreeInstancedData(species, {
          style: this.treeStyle,
          season: this.treeSeason,
          seed: 307 + seedIdx * 41,
          normalizeHeight: species === 'spruce' || species === 'pine' ? 10.2 : 8.2,
        });
        this.treeDataCache.set(key, data);
      }
      return this.treeDataCache.get(key);
    }

    _rebuildForest() {
      const A = window.MedievalAssets;
      if (!A || !A.buildTreeInstancedData) return;

      while (this.treeGroup.children.length > 0) {
        this.treeGroup.remove(this.treeGroup.children[0]);
      }

      const lodKey = `lod${this.worldLod}`;
      const bySpecies = new Map();
      this.treeSpots.forEach((sp) => {
        if (!bySpecies.has(sp.species)) bySpecies.set(sp.species, []);
        bySpecies.get(sp.species).push(sp);
      });

      const dummy = new THREE.Object3D();
      const tierSums = [0, 0, 0, 0, 0, 0];
      let seedIdx = 0;
      for (const [species, list] of bySpecies.entries()) {
        seedIdx++;
        const data = this._getSpeciesData(species, seedIdx);

        for (let lv = 0; lv <= 5; lv++) {
          const td = data.lods[`lod${lv}`] || data.lods.lod0;
          const perTree = geoTris(td.barkGeo) + geoTris(td.leafGeo) + geoTris(td.fruitGeo);
          tierSums[lv] += Math.round(perTree * list.length);
        }

        const tier = data.lods[lodKey] || data.lods.lod0;

        const addInst = (geo, mat) => {
          if (!geo || !mat) return;
          const im = new THREE.InstancedMesh(geo, mat, list.length);
          im.castShadow = this.worldLod <= 2;
          im.receiveShadow = true;
          list.forEach((sp, idx) => {
            dummy.position.set(sp.x, 0, sp.z);
            dummy.rotation.set(0, sp.rotY, 0);
            dummy.scale.setScalar(sp.scale);
            dummy.updateMatrix();
            im.setMatrixAt(idx, dummy.matrix);
          });
          im.instanceMatrix.needsUpdate = true;
          this.treeGroup.add(im);
        };

        addInst(tier.barkGeo, tier.barkMat);
        addInst(tier.leafGeo, tier.leafMat);
        if (tier.fruitGeo && tier.fruitMat) addInst(tier.fruitGeo, tier.fruitMat);
      }

      this.treeLodTotals = tierSums;
    }

    _buildVillagers() {
      const vh = window.MedievalVillagerHelper;
      if (!vh) return;
      const roles = vh.getEra1Roles();
      if (!roles.length) return;

      // Patrol paths along plaza, farmland road, harbor pier, east industry road
      const routes = [
        { ax: -10, az: 2, bx: 10, bz: 2 },
        { ax: 0, az: -9, bx: 0, bz: 28 },
        { ax: -2, az: 24, bx: -2, bz: 44 },
        { ax: -26, az: 3, bx: -60, bz: 5 },
        { ax: 24, az: 1, bx: 56, bz: 0 },
        { ax: 0, az: -22, bx: -36, bz: -38 },
        { ax: 2, az: -24, bx: 32, bz: -42 },
      ];

      for (let i = 0; i < 28; i++) {
        const role = roles[i % roles.length];
        const isWalker = i < 18;
        const fig = vh.createVillagerMesh(role.id, {
          mode: isWalker ? 'walk' : (i % 2 === 0 ? 'work' : 'idle'),
          phase: i * 1.13,
        });
        if (!fig) continue;

        if (isWalker) {
          const rt = routes[i % routes.length];
          const t0 = (i * 0.37) % 1;
          const dir = i % 2 === 0 ? 1 : -1;
          fig.userData.walker = {
            rt, t: t0, dir,
            speed: 0.045 + (i % 5) * 0.008,
            laneOff: ((i % 3) - 1) * 1.15,
          };
          fig.position.set(
            rt.ax + (rt.bx - rt.ax) * t0,
            0.06,
            rt.az + (rt.bz - rt.az) * t0
          );
        } else {
          // Stationary workers standing proudly near matching workshops
          const spots = [
            [-5, 6], [6, 6], [-41, -4], [48, 3], [36, 18], [4, 48],
            [-14, -44], [24, -47], [-14, 18], [15, -7],
          ];
          const sp = spots[(i - 18) % spots.length];
          fig.position.set(sp[0], 0.06, sp[1]);
          fig.rotation.y = (i * 1.1) % (Math.PI * 2);
        }
        this.root.add(fig);
        this.villagers.push(fig);
      }
    }

    async setWorldLod(wLod) {
      this.worldLod = Math.max(0, Math.min(5, wLod | 0));
      this._rebuildForest();
      const targetBldgLod = this.worldLodToBuildingLod(this.worldLod);

      await Promise.all(this.buildingSlots.map(async (slot) => {
        if (slot.activeLod === targetBldgLod) return;
        const oldModel = slot.lodCache[slot.activeLod];
        if (oldModel) oldModel.visible = false;

        let nextModel = slot.lodCache[targetBldgLod];
        if (!nextModel) {
          nextModel = await window.MedievalGLBLoader.load(slot.asset.files[targetBldgLod]);
          const hideSelfWater = slot.placement.id === 'log_harbor_pier' || slot.placement.id === 'log_shipyard' || slot.placement.id === 'food_fisherman_wharf';
          nextModel.traverse((c) => {
            if (hideSelfWater && c.name === 'water') c.visible = false;
            if (c.isMesh) c.userData.sandboxMeta = { asset: slot.asset, placement: slot.placement };
          });
          slot.group.add(nextModel);
          slot.lodCache[targetBldgLod] = nextModel;
        }
        nextModel.visible = true;
        slot.activeLod = targetBldgLod;
      }));
    }

    setTreeStyle(style) {
      this.treeStyle = style;
      this._rebuildForest();
    }

    setTreeSeason(season) {
      this.treeSeason = season;
      this._rebuildForest();
    }

    getTelemetry() {
      const bIdx = this.worldLod <= 1 ? 0 : (this.worldLod <= 3 ? 1 : 2);
      return {
        worldLod: this.worldLod,
        bldgLod: `LOD${bIdx}`,
        placements: this.buildingSlots.length,
        uniqueAssets: this.manifest.assets.length,
        trees: this.treeSpots.length,
        villagers: this.villagers.length,
        bldgTris: this.bldgLodTotals[bIdx] || 0,
        treeTris: this.treeLodTotals[this.worldLod] || 0,
        bldgLodTotals: this.bldgLodTotals,
        treeLodTotals: this.treeLodTotals,
      };
    }

    update(dt, timeSec) {
      if (!this.root.visible) return;
      const vh = window.MedievalVillagerHelper;
      if (!vh) return;

      for (const fig of this.villagers) {
        vh.updateVillagerPose(fig, timeSec);
        const w = fig.userData.walker;
        if (w) {
          w.t += dt * w.speed * w.dir;
          if (w.t >= 1) { w.t = 1; w.dir = -1; }
          else if (w.t <= 0) { w.t = 0; w.dir = 1; }
          const dx = w.rt.bx - w.rt.ax;
          const dz = w.rt.bz - w.rt.az;
          const len = Math.hypot(dx, dz) || 1;
          const nx = -dz / len;
          const nz = dx / len;
          fig.position.x = w.rt.ax + dx * w.t + nx * w.laneOff;
          fig.position.z = w.rt.az + dz * w.t + nz * w.laneOff;
          fig.rotation.y = Math.atan2(dx * w.dir, dz * w.dir);
        }
      }
    }
  }

  window.MedievalSandboxTown = MedievalSandboxTown;
  window.MEDIEVAL_SANDBOX_PRESETS = CAMERA_PRESETS;
})();
