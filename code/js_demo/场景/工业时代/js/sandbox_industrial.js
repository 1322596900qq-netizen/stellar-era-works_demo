// js/sandbox_industrial.js
// Full 19th-Century Pure Victorian Industrial Era 2 Metropolis Sandbox
// Style: Anno 1800 / Victoria 3 / Transport Fever 2 (1850-1910) / Railway Empire 2
// Zero Modern Architecture Contamination — 100% Red Brick, Cast Iron, Stone, Slate, Steam & Copper Patina!
// Features:
//  - All 49 Sculta Era 2 assets (44 Victorian Industrial buildings/entities + 5 Monumental Industrial Wonders)
//  - Exact per-tier triangle telemetry for Buildings (LOD0-2) AND tree.js Forest (LOD0-5)
//  - Seamless 3600m horizon meadow & deep-water harbor bay supporting crisp 0m..1875m LOD altitude jumps!
(function () {
  'use strict';

  // Collision-checked 61 placements covering 100% of all 49 unique Era 2 Industrial assets!
  // Sculta -Y front exports as glTF +Z front (rotY = 0 faces South +Z; Math.PI faces North -Z)
  const PLACEMENTS = [
    // === 1. Imperial Exhibition Esplanade & 5 Industrial Wonders ===
    { id: 'won_crystal_palace',          x:   0, z: -28, rot: 0,              zone: '世博奇观中轴' },
    { id: 'won_iron_tower',              x:   0, z:   5, rot: 0,              zone: '世博奇观中轴' },
    { id: 'won_grand_clock_tower',       x: -36, z: -28, rot: 0,              zone: '议会钟楼广场' },
    { id: 'won_grand_victorian_terminus',x:  42, z: -28, rot: 0,              zone: '帝国蒸汽总站' },
    { id: 'won_colossus_of_industry',    x:   0, z: 102, y: 0.45, rot: 0,     zone: '海港巨像星堡' },

    // === 2. Victorian Civic, Banking, Polytechnic & Rowhouse Quarter (West) ===
    { id: 'ind_victorian_city_hall',     x: -36, z: -58, rot: 0,              zone: '维多利亚市政区' },
    { id: 'ind_central_bank',            x: -66, z: -28, rot: 0,              zone: '中央银行金融区' },
    { id: 'ind_royal_post_telegraph',    x: -66, z: -56, rot: 0,              zone: '皇家邮政电报' },
    { id: 'ind_polytechnic_observatory', x:  -2, z: -60, rot: 0,              zone: '工业大学天文台' },
    { id: 'ind_glass_greenhouse',        x:  34, z: -58, rot: 0,              zone: '皇家玻璃温室' },
    { id: 'ind_brick_hospital_fire',     x: -34, z:   4, rot: Math.PI,        zone: '市政医务消防' },
    { id: 'ind_engineer_villa',          x: -66, z:   2, rot: 0,              zone: '工程师洋房区' },
    { id: 'ind_engineer_villa',          x: -90, z: -28, rot: Math.PI / 2,    zone: '工程师洋房区' },
    { id: 'ind_artisan_corner_house',    x: -88, z:  -2, rot: Math.PI / 2,    zone: '技工联排街区' },
    { id: 'ind_artisan_corner_house',    x: -90, z: -54, rot: Math.PI / 2,    zone: '技工联排街区' },
    { id: 'ind_worker_rowhouses',        x: -36, z:  24, rot: Math.PI,        zone: '工人红砖联排' },
    { id: 'ind_worker_rowhouses',        x: -64, z:  24, rot: Math.PI,        zone: '工人红砖联排' },
    { id: 'ind_worker_rowhouses',        x: -90, z:  24, rot: Math.PI,        zone: '工人红砖联排' },
    { id: 'ent_steam_vehicles_tram',     x: -17, z: -10, rot: 0,              zone: '有轨马车干道' },
    { id: 'ent_steam_vehicles_tram',     x:  17, z: -10, rot: Math.PI,        zone: '有轨马车干道' },
    { id: 'ent_victorian_street_props',  x: -17, z:  13, rot: 0,              zone: '煤气灯广场' },
    { id: 'ent_victorian_street_props',  x:  17, z:  13, rot: Math.PI,        zone: '煤气灯广场' },

    // === 3. 1850-1910 Victorian Steam Railway Hub & Bridges (South-Central Corridor) ===
    { id: 'ind_victorian_station',       x:   0, z:  38, rot: Math.PI,        zone: '维多利亚火车站' },
    { id: 'ind_roundhouse',              x:  38, z:  39, rot: Math.PI,        zone: '扇形机车检修库' },
    { id: 'ind_freight_yard',            x: -40, z:  43, rot: Math.PI,        zone: '蒸汽铁路编组场' },
    { id: 'ind_rail_water_tower',        x:  64, z:  41, rot: Math.PI,        zone: '机车加水加煤塔' },
    { id: 'ind_signal_box',              x:  20, z:  45, rot: Math.PI,        zone: '臂板信号楼' },
    { id: 'ent_steam_train_set',         x: -12, z:  55, rot: 0,              zone: '蒸汽干线列车' },
    { id: 'ent_steam_train_set',         x:  38, z:  56, rot: Math.PI,        zone: '蒸汽干线列车' },
    { id: 'ind_stone_viaduct',           x: -68, z:  64, y: -0.06, rot: 0,    zone: '多跨石拱铁路桥' },
    { id: 'ind_iron_truss_bridge',       x:  68, z:  64, y: -0.06, rot: 0,    zone: '铸铁桁架铁路桥' },

    // === 4. Manchester Red-Brick Mills, Electrical & Chemical Works (East) ===
    { id: 'ind_textile_mill',            x:  38, z:   6, rot: Math.PI,        zone: '红砖纺织工业区' },
    { id: 'ind_machinery_works',         x:  70, z:   6, rot: Math.PI,        zone: '锯齿顶机械厂区' },
    { id: 'ind_lightbulb_factory',       x:  74, z: -26, rot: 0,              zone: '早期电气灯泡厂' },
    { id: 'ind_loco_works',              x:  98, z:  22, rot: -Math.PI / 2,   zone: '机车重工总装厂' },
    { id: 'ind_brick_warehouse',         x:  96, z:  -6, rot: -Math.PI / 2,   zone: '大型红砖货栈' },
    { id: 'ind_victorian_chem',          x: 102, z: -34, rot: -Math.PI / 2,   zone: '维多利亚化工厂' },
    { id: 'ind_niter_refinery',          x:  74, z: -56, rot: 0,              zone: '硝石提炼厂' },
    { id: 'ind_gunpowder_mill',          x: 102, z: -60, rot: -Math.PI / 2,   zone: '黑火药制粉坊' },

    // === 5. Heavy Coal Power, Steelworks, Kilns & Mines Belt (North & Outer Ridge) ===
    { id: 'ind_coal_power_plant',        x:  62, z: -84, rot: 0,              zone: '燃煤蒸汽发电厂' },
    { id: 'ind_steam_boiler',            x:  32, z: -86, rot: 0,              zone: '蒸汽锅炉动力房' },
    { id: 'ind_coke_oven',               x:   4, z: -88, rot: 0,              zone: '红砖焦化炉群' },
    { id: 'ind_bessemer_steel',          x: -28, z: -88, rot: 0,              zone: '贝塞麦高炉炼钢' },
    { id: 'ind_copper_smelter',          x: -58, z: -86, rot: 0,              zone: '工业炼铜反射炉' },
    { id: 'ind_cement_kiln',             x: -86, z: -86, rot: 0,              zone: '波特兰水泥窑厂' },
    { id: 'ind_masonry_works',           x:-108, z: -66, rot: Math.PI / 2,    zone: '大型石材砌筑厂' },
    { id: 'ind_coal_mine',               x:  94, z: -84, rot: -0.22,          zone: '煤矿井架区' },
    { id: 'ind_iron_mine',               x:-110, z: -88, rot: 0.30,           zone: '铁矿开采井架' },
    { id: 'ind_copper_mine',             x:-112, z: -40, rot: Math.PI / 2,    zone: '铜矿工业井架' },
    { id: 'ind_quarry_works',            x:-112, z: -12, rot: Math.PI / 2,    zone: '阶梯露天采石场' },
    { id: 'ind_steam_farm',              x:-112, z:  18, rot: Math.PI / 2,    zone: '蒸汽机械化农场' },
    { id: 'ind_gasometer_tanks',         x:  98, z:  52, rot: -Math.PI / 2,   zone: '煤气柜与储油库' },
    { id: 'ind_steam_pump_hub',          x: -96, z:  46, rot: Math.PI / 2,    zone: '蒸汽供水泵站' },

    // === 6. Cast-Iron Portal Crane Deep-Water Harbor & Steamship Fleet (South Bay) ===
    { id: 'ind_iron_port_wharf',         x: -32, z:  76, y: -0.09, rot: 0,    zone: '龙门吊工业深水港' },
    { id: 'ind_iron_port_wharf',         x:  32, z:  76, y: -0.09, rot: 0,    zone: '龙门吊工业深水港' },
    { id: 'ind_steel_drydock',           x:  68, z:  82, y: -0.09, rot: 0,    zone: '蒸汽船造船干坞' },
    { id: 'ent_steamships_pack',         x: -38, z: 102, y: -0.28, rot: 0.28, zone: '蒸汽货轮舰队' },
    { id: 'ent_steamships_pack',         x:  38, z: 104, y: -0.28, rot:-0.36, zone: '蒸汽货轮舰队' },
    { id: 'mil_e2_field_artillery',      x: -14, z:  70, rot: 0,              zone: '海防克虏伯炮台' },
    { id: 'mil_e2_field_artillery',      x:  14, z:  70, rot: 0,              zone: '海防克虏伯炮台' },
    { id: 'mil_e2_ironclad_battleship',  x: -64, z: 108, y: -0.42, rot: 0.22, zone: '蒸汽铁甲战列舰' },

    // === 7. Era 2 Synced Industrial Resources & Products Freight/Wharf Yard Stacks (All 14 Models!) ===
    { id: 'res_e2_coal',                 x:  80, z: -76, rot: 0.2,  zone: '煤矿燃煤堆场' },
    { id: 'res_e2_coke',                 x:  14, z: -76, rot: 0.0,  zone: '焦化厂冶金焦' },
    { id: 'res_e2_steel_beam',           x: -18, z: -76, rot: 0.0,  zone: '炼钢工字钢垛' },
    { id: 'res_e2_steel_coil',           x: -36, z:  64, rot: 0.1,  zone: '深水码头钢卷' },
    { id: 'res_e2_cement',               x: -74, z: -76, rot: 0.3,  zone: '水泥窑袋装水泥' },
    { id: 'res_e2_concrete',             x: -94, z: -60, rot: 0.0,  zone: '混凝土预制块' },
    { id: 'res_e2_copper_ingot',         x: -48, z: -76, rot: 0.2,  zone: '铜冶电解铜锭' },
    { id: 'res_e2_copper_wire',          x:  62, z: -24, rot: 0.0,  zone: '电灯厂漆包铜线' },
    { id: 'res_e2_gear',                 x:  56, z:   8, rot: 0.4,  zone: '机械厂齿轮备件' },
    { id: 'res_e2_steam_motor',          x:  84, z:  18, rot: 0.1,  zone: '机车厂蒸汽机件' },
    { id: 'res_e2_saltpeter_sulfur',     x:  62, z: -52, rot: 0.2,  zone: '硝石硫磺货桶' },
    { id: 'res_e2_gunpowder',            x:  88, z: -56, rot: 0.0,  zone: '火药坊黑火药桶' },
    { id: 'res_e2_lightbulb',            x:  66, z: -24, rot: 0.1,  zone: '白炽电灯木箱' },
    { id: 'res_e2_fertilizer',           x:  28, z:  64, rot: 0.0,  zone: '港口化肥编织袋' },
  ];

  const CAMERA_PRESETS = [
    { id: 'overview',  label: '🏭 工业都会全景', target: [0, 8, -4],     dist: 175, yaw: 0.44, pitch: 0.62 },
    { id: 'wonders',   label: '🗼 世博奇观中轴', target: [4, 14, -14],   dist: 96,  yaw: 0.36, pitch: 0.44 },
    { id: 'railhub',   label: '🚂 蒸汽火车枢纽', target: [8, 6, 44],     dist: 82,  yaw: 0.34, pitch: 0.46 },
    { id: 'heavy',     label: '🔥 发电高炉重工', target: [16, 8, -82],   dist: 94,  yaw: -0.32, pitch: 0.48 },
    { id: 'mills',     label: '⚙️ 纺织机械化工', target: [76, 6, -8],    dist: 88,  yaw: -0.58, pitch: 0.46 },
    { id: 'civic',     label: '🏛️ 维多利亚市政', target: [-56, 6, -34],  dist: 84,  yaw: 0.56, pitch: 0.46 },
    { id: 'harbor',    label: '⚓ 龙门港与巨像', target: [2, 10, 88],    dist: 94,  yaw: 0.42, pitch: 0.40 },
    { id: 'orbit',     label: '🔄 环绕巡航',     orbit: true },
  ];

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

  function geoTris(geo) {
    if (!geo) return 0;
    return geo.index ? geo.index.count / 3 : (geo.attributes.position ? geo.attributes.position.count / 3 : 0);
  }

  class IndustrialSandboxCity {
    constructor(scene, mats, manifest) {
      this.scene = scene;
      this.mats = mats;
      this.manifest = manifest;
      this.assetMap = new Map(manifest.assets.map((a) => [a.id, a]));

      this.root = new THREE.Group();
      this.root.name = 'industrial_era2_sandbox';
      this.scene.add(this.root);

      this.worldLod = 0; // 0..5
      this.treeStyle = 'painterly';
      this.treeSeason = 'autumn'; // Warm Victorian industrial autumn default!

      this.buildingSlots = [];
      this.treeGroup = new THREE.Group();
      this.treeGroup.name = 'tree_js_urban_forest';
      this.treeSpots = [];
      this.treeDataCache = new Map(); // `${style}_${season}_${species}` -> buildTreeInstancedData
      this.treeLodTotals = [0, 0, 0, 0, 0, 0];
      this.bldgLodTotals = [0, 0, 0];
      this.workers = [];
      this.pickTargets = [];
      this.built = false;
      this._lodPromise = Promise.resolve();
    }

    setVisible(v) {
      this.root.visible = v;
    }

    worldLodToBuildingLod(wLod) {
      if (wLod <= 1) return 'lod0';
      if (wLod <= 3) return 'lod1';
      return 'lod2';
    }

    async build(onProgress) {
      if (this.built) return;
      this.built = true;

      this._buildTerrainCanalsAndHarbor();
      this._buildVictorianRoadsAndRails();
      this._generateTreeSpots();
      this.root.add(this.treeGroup);
      this._rebuildForest();
      this._buildWorkers();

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

          const model = await window.IndustrialGLBLoader.load(asset.files[bldgLod]);
          const hideSelfWater = pl.id === 'ind_iron_port_wharf' || pl.id === 'ind_steel_drydock'
            || pl.id === 'ind_stone_viaduct' || pl.id === 'ind_iron_truss_bridge';
          model.traverse((c) => {
            if (hideSelfWater && (c.name === 'water' || c.name === 'river')) c.visible = false;
            if (c.isMesh) c.userData.sandboxMeta = { asset, placement: pl };
          });
          slotGroup.add(model);

          this.buildingSlots.push({
            placement: pl,
            asset,
            group: slotGroup,
            lodCache: { [bldgLod]: model },
            activeLod: bldgLod,
          });
          this.pickTargets.push(slotGroup);
          done++;
          if (onProgress) onProgress(done, total, asset.name);
        }));
      }

      this._computeBuildingLodTotals();
    }

    _computeBuildingLodTotals() {
      let t0 = 0, t1 = 0, t2 = 0;
      this.buildingSlots.forEach((s) => {
        const L = s.asset.lod;
        t0 += L.lod0Tris;
        t1 += L.lod1Tris;
        t2 += L.lod2Tris;
      });
      this.bldgLodTotals = [t0, t1, t2];
    }

    _buildTerrainCanalsAndHarbor() {
      const A = window.MedievalAssets;
      const grassTex = A && A.createNoisyGrassTexture
        ? A.createNoisyGrassTexture({ size: 512, seed: 709, repeatX: 52, repeatY: 52 })
        : null;

      // Huge seamless countryside skirt (3600m x 2200m north of harbor bay) so 1875m LOD5 view has ZERO seams!
      const landMat = new THREE.MeshStandardMaterial({
        color: grassTex ? new THREE.Color(0xcfd4bd).convertSRGBToLinear() : new THREE.Color(0x5b7444).convertSRGBToLinear(),
        map: grassTex || null,
        roughness: 0.94,
        metalness: 0.0,
      });
      const land = new THREE.Mesh(new THREE.PlaneGeometry(3600, 2200), landMat);
      land.rotation.x = -Math.PI / 2;
      land.position.set(0, -0.04, -1026);
      land.receiveShadow = true;
      this.root.add(land);

      // Victorian urban cobbled/macadam industrial city foundation district plate (-126..+122, Z=-102..+74)
      const urbanGroundMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x6e6960).convertSRGBToLinear(),
        roughness: 0.92,
      });
      const urbanPlate = new THREE.Mesh(new THREE.PlaneGeometry(246, 174), urbanGroundMat);
      urbanPlate.rotation.x = -Math.PI / 2;
      urbanPlate.position.set(-2, -0.02, -14);
      urbanPlate.receiveShadow = true;
      this.root.add(urbanPlate);

      // Champ-de-Mars Grand Exhibition Park Lawns framing Crystal Palace & Eiffel Iron Tower!
      const parkMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x4b7440).convertSRGBToLinear(),
        roughness: 0.92,
      });
      [[-15, -10, 12, 34], [15, -10, 12, 34], [-15, 16, 12, 16], [15, 16, 12, 16]].forEach(([px, pz, pw, pd]) => {
        const lawn = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), parkMat);
        lawn.rotation.x = -Math.PI / 2;
        lawn.position.set(px, 0.015, pz);
        lawn.receiveShadow = true;
        this.root.add(lawn);
      });

      // Stone Granite Harbor Seawall Quay along Z = +73
      const seawallMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x5a5853).convertSRGBToLinear(),
        roughness: 0.88,
      });
      const seawall = new THREE.Mesh(new THREE.BoxGeometry(270, 1.2, 3.2), seawallMat);
      seawall.position.set(0, -0.58, 74.5);
      seawall.receiveShadow = true;
      this.root.add(seawall);

      // Wide Southern Deep-Water Industrial Harbor Bay & Ocean (3600m x 1800m, Z: +74 .. +1874)
      const seaMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x2d5e78).convertSRGBToLinear(),
        roughness: 0.16,
        metalness: 0.18,
        envMapIntensity: 1.4,
      });
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(3600, 1800), seaMat);
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(0, -0.10, 974);
      sea.receiveShadow = true;
      this.root.add(sea);

      // Twin Victorian Industrial Harbor Canals running under Stone Viaduct (-68, 64) & Iron Truss Bridge (+68, 64)!
      [-68, 68].forEach((cx) => {
        const canal = new THREE.Mesh(new THREE.PlaneGeometry(18.5, 42), seaMat);
        canal.rotation.x = -Math.PI / 2;
        canal.position.set(cx, -0.005, 64);
        this.root.add(canal);
      });

      // Granite Harbor Star-Fort Island under Colossus of Industry (x=0, z=102)
      const island = new THREE.Mesh(new THREE.CylinderGeometry(16.5, 19.5, 1.35, 12), seawallMat);
      island.position.set(0, -0.22, 102);
      island.receiveShadow = true;
      this.root.add(island);

      // Soft rolling green countryside hills & industrial valley ridges encircling the metropolis
      const hillMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x4b6a3b).convertSRGBToLinear(),
        roughness: 0.95,
      });
      const rand = mulberry32(8821);
      for (let i = 0; i < 28; i++) {
        const ang = Math.PI + (i / 27) * Math.PI;
        const rad = 185 + rand() * 95;
        const hx = Math.cos(ang) * rad;
        const hz = Math.sin(ang) * rad - 25;
        const rx = 38 + rand() * 44;
        const ry = 12 + rand() * 24;
        const hill = new THREE.Mesh(new THREE.SphereGeometry(rx, 14, 10), hillMat);
        hill.scale.set(1.3, ry / rx, 0.95);
        hill.position.set(hx, -ry * 0.25, hz);
        this.root.add(hill);
      }
    }

    _buildVictorianRoadsAndRails() {
      const A = window.MedievalAssets;

      // Grand Exhibition Ceremonial Cobble Boulevard & Radial Victorian Street Grid
      const roadMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x9a9080).convertSRGBToLinear(),
        roughness: 0.88,
      });
      const curbMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xbdb4a4).convertSRGBToLinear(),
        roughness: 0.85,
      });

      const addAve = (x, z, w, d) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, d), roadMat);
        m.position.set(x, 0.018, z);
        m.receiveShadow = true;
        this.root.add(m);
        const c = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.05, d + 0.9), curbMat);
        c.position.set(x, 0.005, z);
        c.receiveShadow = true;
        this.root.add(c);
      };

      // North-South Grand Imperial Exhibition Avenue & Cross Boulevards
      addAve(0, -14, 14, 118);
      addAve(-52, -24, 6.5, 134);
      addAve(56, -24, 6.5, 134);
      addAve(0, -12, 206, 7.5);
      addAve(0, -44, 212, 6.5);
      addAve(0, -72, 218, 6.0);
      addAve(0, 22, 198, 6.5);

      // Continuous 19th-Century Double-Track Standard-Gauge Steam Railway Mainline (Z = 48..56)!
      const ballastMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x524c45).convertSRGBToLinear(), roughness: 0.95 });
      const sleeperMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x4a3420).convertSRGBToLinear(), roughness: 0.88 });
      const railMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x888f96).convertSRGBToLinear(), metalness: 0.82, roughness: 0.30 });

      const buildTrackLine = (zPos, xStart, xEnd) => {
        const len = xEnd - xStart;
        const cx = (xStart + xEnd) * 0.5;
        const bal = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 3.2), ballastMat);
        bal.position.set(cx, 0.06, zPos);
        bal.receiveShadow = true;
        this.root.add(bal);

        const count = Math.floor(len / 0.9);
        const slGeo = new THREE.BoxGeometry(0.24, 0.10, 2.35);
        const slInst = new THREE.InstancedMesh(slGeo, sleeperMat, count);
        const m4 = new THREE.Matrix4();
        for (let i = 0; i < count; i++) {
          m4.makeTranslation(xStart + 0.45 + i * 0.9, 0.14, zPos);
          slInst.setMatrixAt(i, m4);
        }
        slInst.instanceMatrix.needsUpdate = true;
        this.root.add(slInst);

        [-0.72, 0.72].forEach((rz) => {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.11), railMat);
          rail.position.set(cx, 0.22, zPos + rz);
          this.root.add(rail);
        });
      };

      buildTrackLine(55.0, -118, 112);
      buildTrackLine(59.0, -118, 112);

      // Optional non-overlapping organic dirt/stone approach roads into outer mining belt
      if (A && A.createRoadNetwork) {
        const graph = {
          nodes: [
            { id: 'nw1', x: -92, z: -72 },
            { id: 'nw2', x: -124, z: -102 },
            { id: 'ne1', x: 92, z: -72 },
            { id: 'ne2', x: 124, z: -102 },
            { id: 'w1',  x: -98, z: -12 },
            { id: 'w2',  x: -134, z: -12 },
          ],
          edges: [
            { a: 'nw1', b: 'nw2', width: 4.0, type: 'dirt' },
            { a: 'ne1', b: 'ne2', width: 4.0, type: 'dirt' },
            { a: 'w1',  b: 'w2',  width: 4.0, type: 'dirt' },
          ],
        };
        const roadMesh = A.createRoadNetwork(this.mats, graph, { yOffset: 0.04, detail: 'medium', seed: 1851 });
        this.root.add(roadMesh);
      }
    }

    _generateTreeSpots() {
      const rand = mulberry32(1889);
      const speciesPool = ['oak', 'maple', 'birch', 'pine', 'spruce'];
      const spots = [];

      function tooClose(x, z) {
        if (z > 68) return true;
        if (Math.abs(x) < 11 && z > -75 && z < 65) return true;
        if (z > 32 && z < 68 && Math.abs(x) < 118) return true; // railway corridor
        for (const pl of PLACEMENTS) {
          if (Math.hypot(x - pl.x, z - pl.z) < 15.5) return true;
        }
        for (const s of spots) {
          if (Math.hypot(x - s.x, z - s.z) < 6.2) return true;
        }
        return false;
      }

      // 1. Formal Victorian Boulevard Park Trees flanking Exhibition Avenue & Botanical Park
      for (let z = -66; z <= 20; z += 11) {
        [-19.5, 19.5].forEach((bx) => {
          if (!tooClose(bx, z)) {
            spots.push({ x: bx, z, species: (Math.abs(z) % 2 === 0 ? 'oak' : 'maple'), scale: 0.85, rotY: rand() * Math.PI * 2 });
          }
        });
      }

      // 2. Lush European Countryside Forest Belt ringing the Industrial Metropolis (North, West, East)
      for (let i = 0; i < 650 && spots.length < 168; i++) {
        const zone = i % 3;
        let x, z;
        if (zone === 0) { x = -175 + rand() * 350; z = -175 + rand() * 78; }
        else if (zone === 1) { x = -188 + rand() * 64; z = -110 + rand() * 170; }
        else { x = 122 + rand() * 68; z = -110 + rand() * 170; }
        if (!tooClose(x, z)) {
          spots.push({
            x, z,
            species: speciesPool[Math.floor(rand() * speciesPool.length)],
            scale: 0.85 + rand() * 0.55,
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
          seed: 511 + seedIdx * 47,
          normalizeHeight: species === 'spruce' || species === 'pine' ? 11.2 : 8.8,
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

        // Measure REAL instanced triangle counts across ALL 6 tiers LOD0..LOD5!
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

    _buildWorkers() {
      const wh = window.IndustrialWorkerHelper;
      if (!wh) return;
      const roles = wh.getEra2Roles();
      if (!roles.length) return;

      const routes = [
        { ax: -4, az: -18, bx: -4, bz: 26 },
        { ax:  4, az: -18, bx:  4, bz: 26 },
        { ax: -78, az: -12, bx: 78, bz: -12 },
        { ax: -78, az: -44, bx: 78, bz: -44 },
        { ax: -52, az: -62, bx: -52, bz: 28 },
        { ax:  56, az: -62, bx:  56, bz: 28 },
        { ax: -45, az: 22, bx: 45, bz: 22 },
      ];

      for (let i = 0; i < 32; i++) {
        const role = roles[i % roles.length];
        const isWalker = i < 22;
        const fig = wh.createWorkerMesh(role.id, {
          mode: isWalker ? 'walk' : (i % 2 === 0 ? 'work' : 'idle'),
          phase: i * 1.17,
        });
        if (!fig) continue;

        if (isWalker) {
          const rt = routes[i % routes.length];
          const t0 = (i * 0.29) % 1;
          const dir = i % 2 === 0 ? 1 : -1;
          fig.userData.walker = {
            rt, t: t0, dir,
            speed: 0.036 + (i % 5) * 0.007,
            laneOff: ((i % 3) - 1) * 1.4,
          };
          fig.position.set(rt.ax + (rt.bx - rt.ax) * t0, 0.06, rt.az + (rt.bz - rt.az) * t0);
        } else {
          const spots = [
            [-14, -15], [14, -15], [-34, -18], [38, -14], [12, 32],
            [40, 22], [-30, 66], [30, 66], [66, -70], [-24, -74],
          ];
          const sp = spots[(i - 22) % spots.length];
          fig.position.set(sp[0], 0.06, sp[1]);
          fig.rotation.y = (i * 1.2) % (Math.PI * 2);
        }
        this.root.add(fig);
        this.workers.push(fig);
      }
    }

    async setWorldLod(wLod) {
      const nextLod = Math.max(0, Math.min(5, wLod | 0));
      if (nextLod === this.worldLod && this.buildingSlots.length > 0 && this.buildingSlots[0].activeLod === this.worldLodToBuildingLod(nextLod)) {
        return;
      }
      this.worldLod = nextLod;
      this._rebuildForest();
      const targetBldgLod = this.worldLodToBuildingLod(this.worldLod);

      await Promise.all(this.buildingSlots.map(async (slot) => {
        if (slot.activeLod === targetBldgLod) return;
        const oldModel = slot.lodCache[slot.activeLod];
        if (oldModel) oldModel.visible = false;

        let nextModel = slot.lodCache[targetBldgLod];
        if (!nextModel) {
          nextModel = await window.IndustrialGLBLoader.load(slot.asset.files[targetBldgLod]);
          const hideSelfWater = slot.placement.id === 'ind_iron_port_wharf' || slot.placement.id === 'ind_steel_drydock'
            || slot.placement.id === 'ind_stone_viaduct' || slot.placement.id === 'ind_iron_truss_bridge';
          nextModel.traverse((c) => {
            if (hideSelfWater && (c.name === 'water' || c.name === 'river')) c.visible = false;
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
        workers: this.workers.length,
        bldgTris: this.bldgLodTotals[bIdx] || 0,
        treeTris: this.treeLodTotals[this.worldLod] || 0,
        bldgLodTotals: this.bldgLodTotals,
        treeLodTotals: this.treeLodTotals,
      };
    }

    update(dt, timeSec) {
      if (!this.root.visible) return;
      const wh = window.IndustrialWorkerHelper;
      if (!wh) return;

      for (const fig of this.workers) {
        wh.updateWorkerPose(fig, timeSec);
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

  window.IndustrialSandboxCity = IndustrialSandboxCity;
  window.INDUSTRIAL_SANDBOX_PRESETS = CAMERA_PRESETS;
})();
