// asset_catalog.js (V1.1)
// Interactive Building & Asset Compendium (建筑与资产图鉴)
// Allows inspecting every single medieval building, fortification, prop, and tree.js species
// individually with 3-tier detail control (LOD0 / LOD1 / LOD2), 1m metric grid, bounding box,
// wireframe topology overlay, and live triangle/mesh/footprint telemetry.

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  const CATEGORIES = [
    { id: 'all', label: '全部 (26)' },
    { id: 'terrain', label: '道路与地表 (5)' },
    { id: 'residential', label: '民居系列 (4)' },
    { id: 'fortification', label: '城防城堡 (7)' },
    { id: 'civic', label: '公共集市 (4)' },
    { id: 'nature', label: 'tree.js 树木与自然 (6)' },
  ];

  function getCatalogEntries() {
    const A = window.MedievalAssets;
    return [
      // --- 道路与地表资产 (5) ---
      {
        id: 'road_junction',
        name: '土路×石板路交汇样板',
        category: 'terrain',
        api: 'createRoadJunctionDiorama(mats, { detail })',
        desc: '12×12m 综合道路与地表样板：多频噪声手绘草地 + 羽化边缘主土路 + 不规则石板小路 + 暖光木路灯 + 灌木与木栅栏。',
        build: (mats, opts) => A.createRoadJunctionDiorama(mats, { seed: opts.seed || 707, detail: opts.detail }),
      },
      {
        id: 'ground_noisy_grass',
        name: '多频噪声草地 (10m)',
        category: 'terrain',
        api: 'createNoisyGrassPatch(mats, { width: 10, depth: 10, detail })',
        desc: '适配大城张量场的无缝多频 FBM 噪声草地：暖黄绿/草绿/冷青影色块过渡 + 手绘草丝笔触 + LOD 分级 3D 草簇与野花。',
        build: (mats, opts) => A.createNoisyGrassPatch(mats, { width: 10, depth: 10, seed: opts.seed || 301, detail: opts.detail }),
      },
      {
        id: 'road_dirt',
        name: '羽化边缘乡间土路',
        category: 'terrain',
        api: 'createDirtRoadSegment(mats, { length: 12, width: 4.5, detail })',
        desc: '暖沙米色乡间土路：双车辙微明暗 + 纵向无缝/横向草丝 Alpha 羽化边缘（可直接铺在张量场草地上）+ 路边圆鹅卵石与草簇。',
        build: (mats, opts) => A.createDirtRoadSegment(mats, { length: 12, width: 4.5, seed: opts.seed || 407, detail: opts.detail }),
      },
      {
        id: 'road_flagstone',
        name: '不规则石板小路',
        category: 'terrain',
        api: 'createFlagstonePathSegment(mats, { length: 10, width: 2.5, detail })',
        desc: '有机多边形倒角石板小路：LOD0/LOD1 为 1 DrawCall 合并真 3D 倒角石板 + 暖沙填缝 + 缝边草簇；LOD2 自动退化为超轻程序化贴图带。',
        build: (mats, opts) => A.createFlagstonePathSegment(mats, { length: 10, width: 2.5, seed: opts.seed || 519, detail: opts.detail }),
      },
      {
        id: 'prop_lantern',
        name: '中世纪木柱暖光路灯',
        category: 'terrain',
        api: 'createRoadsideLantern(mats, { detail })',
        desc: '深胡桃木路灯柱配斜撑托臂与铁艺暖黄发光吊灯，可直接沿张量场道路样条等距实例化布置。',
        build: (mats, opts) => A.createRoadsideLantern(mats, { detail: opts.detail, scale: 1.0 }),
      },

      // --- 民居系列 (4) ---
      {
        id: 'house_standard',
        name: '标准二层木筋民居',
        category: 'residential',
        api: 'createHalfTimberHouse(mats, { detail })',
        desc: '经典二层悬挑木筋灰泥民居：石砌底层 + 悬挑托架 + 真内凹窗框与花箱 + 双坡人字老虎窗 + 炊烟石烟囱。',
        build: (mats, opts) => A.createHalfTimberHouse(mats, {
          width: 4.5, length: 6.8, dormers: 2, chimneys: 1, hasAwning: true, hasBarrels: true, detail: opts.detail,
        }),
      },
      {
        id: 'house_cottage',
        name: '单层茅草农舍小屋',
        category: 'residential',
        api: 'createCottage(mats, { roofStyle, detail })',
        desc: '紧凑单层郊区/农田边缘农舍，高坡分层茅草顶、温润灰泥墙、木筋骨架与屋侧柴火堆。',
        build: (mats, opts) => A.createCottage(mats, { roofStyle: 'thatch', detail: opts.detail }),
      },
      {
        id: 'house_l_manor',
        name: 'L形转角庄园大宅',
        category: 'residential',
        api: 'createLManor(mats, { detail })',
        desc: '双翼 L 形转角石木大宅，适配城镇街角与富户街区，橙瓦与深陶红双色坡顶错落组合。',
        build: (mats, opts) => A.createLManor(mats, { detail: opts.detail }),
      },
      {
        id: 'house_tall_merchant',
        name: '三层悬挑富商镇屋',
        category: 'residential',
        api: 'createMerchantTownhouse(mats, { detail })',
        desc: '老城高密核心区三层逐级悬挑商宅，底层石砌商铺配蓝白遮阳篷，上层双悬挑木筋立面。',
        build: (mats, opts) => A.createMerchantTownhouse(mats, { detail: opts.detail }),
      },

      // --- 城防与城堡组件 (7) ---
      {
        id: 'watchtower',
        name: '八柱灯廊圆哨塔',
        category: 'fortification',
        api: 'createWatchtower(mats, { detail })',
        desc: '标志性风化砂岩圆哨塔：四角扶壁、石拱箭孔、12 挑檐石托、八柱镂空灯廊、铁艺吊灯与 6 层叠瓦尖顶。',
        build: (mats, opts) => A.createWatchtower(mats, { scale: 1.0, hasTorch: true, detail: opts.detail }),
      },
      {
        id: 'castle_keep',
        name: '城堡主堡圆塔 (Keep)',
        category: 'fortification',
        api: 'createCastleTurret(mats, 3.1, 10.2, 5.4, true, detail)',
        desc: '城堡最高核心地标圆塔，风化灰岩砌体、环形雉堞、4 层鱼鳞橙瓦尖顶与飘动红旗。',
        build: (mats, opts) => A.createCastleTurret(mats, 3.1, 10.2, 5.4, true, opts.detail),
      },
      {
        id: 'castle_donjon',
        name: '方形石砌主楼 (Donjon)',
        category: 'fortification',
        api: 'createCastleDonjon(mats, { detail })',
        desc: '模块化方形领主主楼：四角石扶壁、顶层雉堞、暖黄箭窗与四坡橙瓦金字塔尖顶。',
        build: (mats, opts) => A.createCastleDonjon(mats, { detail: opts.detail }),
      },
      {
        id: 'castle_wall',
        name: '模块化城墙段 (10m)',
        category: 'fortification',
        api: 'createCurtainWall(mats, { length: 10, detail })',
        desc: '可按 Gemini02 非圆古城墙路径分段拼接的标准石城墙，含外侧石扶壁、双侧垛口与巡逻走道。',
        build: (mats, opts) => A.createCurtainWall(mats, { length: 10, height: 5.0, thickness: 1.6, detail: opts.detail }),
      },
      {
        id: 'castle_gatehouse',
        name: '石砌双塔拱门楼',
        category: 'fortification',
        api: 'createStoneGatehouse(mats, { detail })',
        desc: '带真正内凹拱洞与铁艺吊栅门（Portcullis）的城堡主门楼，两侧双圆角楼护卫。',
        build: (mats, opts) => A.createStoneGatehouse(mats, { detail: opts.detail }),
      },
      {
        id: 'palisade_segment',
        name: '木栅栏防线段 (10m)',
        category: 'fortification',
        api: 'createPalisadeSegment(mats, 0, -5, 0, 5, seed, detail)',
        desc: '早期聚落防御木栅栏：InstancedMesh 削尖原木、双道横梁绑扎与后侧木栈道。',
        build: (mats, opts) => A.createPalisadeSegment(mats, 0, -5, 0, 5, opts.seed || 501, opts.detail),
      },
      {
        id: 'palisade_gate',
        name: '木栅栏双哨塔城门',
        category: 'fortification',
        api: 'createPalisadeGatehouse(mats, { detail })',
        desc: '由两座灯廊哨塔夹峙的北门/西南门组合，适配中世纪外环木栅栏出入口。',
        build: (mats, opts) => A.createPalisadeGatehouse(mats, { towerScale: 0.85, detail: opts.detail }),
      },

      // --- 公共设施与集市微件 (4) ---
      {
        id: 'market_stall',
        name: '集市条纹布篷摊位',
        category: 'civic',
        api: 'createMarketStall(mats, { color, detail })',
        desc: '广场与商业街区高频微件：木柱支架、橙白条纹布篷、木柜台、货箱与橡木桶。',
        build: (mats, opts) => A.createMarketStall(mats, { color: 'red', detail: opts.detail }),
      },
      {
        id: 'well',
        name: '村口木顶石水井',
        category: 'civic',
        api: 'createStoneWell(mats, { detail })',
        desc: '中世纪街区与广场常见公共设施：石砌井台、手摇木辘轳、吊桶与双坡橙瓦顶。',
        build: (mats, opts) => A.createStoneWell(mats, { detail: opts.detail }),
      },
      {
        id: 'fountain',
        name: '阶梯石砌广场喷泉',
        category: 'civic',
        api: 'createStoneFountain(mats, { detail })',
        desc: '城堡前庭与中心广场装饰喷泉，十边形石池、清澈水盘与双层石雕水钵。',
        build: (mats, opts) => A.createStoneFountain(mats, { detail: opts.detail }),
      },
      {
        id: 'trebuchet',
        name: '攻城配重投石机',
        category: 'civic',
        api: 'createTrebuchet(mats, { detail })',
        desc: '重型木构 A 字架配重投石机，带铁轴、抛臂、配重箱与四轮木底盘。',
        build: (mats, opts) => A.createTrebuchet(mats, { detail: opts.detail }),
      },

      // --- tree.js 树木与自然资产 (6) ---
      {
        id: 'tree_oak',
        name: 'tree.js · 英国橡树',
        category: 'nature',
        isTree: true,
        api: "createTreeJS({ species: 'oak', seed, detail })",
        desc: '移植自 @casmo/tree.js 的低多边形橡树：根部扩张弯曲树干 + 137.5° 黄金角二级分枝 + 层次绿云团树冠（仅 2 DrawCalls）。',
        build: (_mats, opts) => A.createTreeJS({ species: 'oak', seed: opts.seed || 101, scale: 1.25, detail: opts.detail }),
      },
      {
        id: 'tree_maple',
        name: 'tree.js · 金秋糖枫',
        category: 'nature',
        isTree: true,
        api: "createTreeJS({ species: 'maple', seed, detail })",
        desc: '移植自 @casmo/tree.js 的秋叶糖枫：六向主枝舒展 + 暖橙/金黄/朱红渐变多面云团叶冠。',
        build: (_mats, opts) => A.createTreeJS({ species: 'maple', seed: opts.seed || 202, scale: 1.25, detail: opts.detail }),
      },
      {
        id: 'tree_birch',
        name: 'tree.js · 垂枝白桦',
        category: 'nature',
        isTree: true,
        api: "createTreeJS({ species: 'birch', seed, detail })",
        desc: '移植自 @casmo/tree.js 的高挑白桦：纸白色细长树干 + 轻盈嫩绿叶簇。',
        build: (_mats, opts) => A.createTreeJS({ species: 'birch', seed: opts.seed || 303, scale: 1.25, detail: opts.detail }),
      },
      {
        id: 'tree_pine',
        name: 'tree.js · 欧洲赤松',
        category: 'nature',
        isTree: true,
        api: "createTreeJS({ species: 'pine', seed, detail })",
        desc: '移植自 @casmo/tree.js 的赤松：红褐高干 + 顶部轮生伞状针叶冠。',
        build: (_mats, opts) => A.createTreeJS({ species: 'pine', seed: opts.seed || 404, scale: 1.2, detail: opts.detail }),
      },
      {
        id: 'tree_spruce',
        name: 'tree.js · 挪威云杉',
        category: 'nature',
        isTree: true,
        api: "createTreeJS({ species: 'spruce', seed, detail })",
        desc: '移植自 @casmo/tree.js 的挪威云杉：20 枝 137.5° 螺旋下垂轮生枝 + 棱面针叶簇尖塔轮廓。',
        build: (_mats, opts) => A.createTreeJS({ species: 'spruce', seed: opts.seed || 505, scale: 1.2, detail: opts.detail }),
      },
      {
        id: 'wheat_patch',
        name: '黄金麦田与蜂箱模块',
        category: 'nature',
        api: 'createWheatPatch(mats, { rows: 10, cols: 14, detail })',
        desc: '农田区标准地块模块：黑土田垄 + InstancedMesh 麦穗阵列 + 白墙橙顶农家蜂箱。',
        build: (mats, opts) => A.createWheatPatch(mats, { rows: 10, cols: 14, withHives: true, seed: opts.seed || 909, detail: opts.detail }),
      },
    ];
  }

  class AssetCatalogStage {
    constructor(scene, mats, controller) {
      this.scene = scene;
      this.mats = mats;
      this.controller = controller;
      this.entries = getCatalogEntries();

      this.root = new THREE.Group();
      this.root.name = 'catalog_stage';
      this.root.visible = false;
      this.scene.add(this.root);

      // Clean circular inspection plinth + 1m metric grid
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(12.5, 13.0, 0.24, 48),
        new THREE.MeshStandardMaterial({ color: 0x6ea848, roughness: 0.94 })
      );
      plinth.position.y = -0.12;
      plinth.receiveShadow = true;
      this.root.add(plinth);

      this.gridHelper = new THREE.GridHelper(24, 24, 0xffffff, 0x395c2d);
      this.gridHelper.position.y = 0.02;
      this.gridHelper.material.transparent = true;
      this.gridHelper.material.opacity = 0.42;
      this.root.add(this.gridHelper);

      this.axesHelper = new THREE.AxesHelper(2.2);
      this.axesHelper.position.y = 0.04;
      this.root.add(this.axesHelper);

      this.assetHolder = new THREE.Group();
      this.root.add(this.assetHolder);

      this.bboxHelper = null;
      this.currentId = 'house_standard';
      this.detail = 'high';
      this.seed = 101;
      this.showGrid = true;
      this.showWireframe = false;
      this.currentStats = null;
      this.currentEntry = null;
    }

    setVisible(v) {
      this.root.visible = v;
      if (v) {
        this.showAsset(this.currentId, true);
      }
    }

    setDetail(level) {
      this.detail = level;
      if (this.root.visible) {
        this.showAsset(this.currentId, false);
      }
    }

    setSeed(seed) {
      this.seed = seed;
      if (this.root.visible) {
        this.showAsset(this.currentId, false);
      }
    }

    setShowGrid(flag) {
      this.showGrid = flag;
      this.gridHelper.visible = flag;
      this.axesHelper.visible = flag;
      if (this.bboxHelper) this.bboxHelper.visible = flag;
    }

    setWireframe(flag) {
      this.showWireframe = flag;
      this.assetHolder.traverse((obj) => {
        if (obj.isMesh && obj.material) {
          const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
          ms.forEach((m) => { m.wireframe = flag; });
        }
      });
    }

    showAsset(id, reframeCamera) {
      const entry = this.entries.find((e) => e.id === id) || this.entries[0];
      this.currentId = entry.id;
      this.currentEntry = entry;

      // Clear previous asset & bbox
      while (this.assetHolder.children.length > 0) {
        this.assetHolder.remove(this.assetHolder.children[0]);
      }
      if (this.bboxHelper) {
        this.root.remove(this.bboxHelper);
        this.bboxHelper = null;
      }

      const obj = entry.build(this.mats, { detail: this.detail, seed: this.seed });
      this.assetHolder.add(obj);
      this.setWireframe(this.showWireframe);

      const stats = window.MedievalAssets.inspectAssetStats(obj);
      this.currentStats = stats;

      // Add metric bounding box helper
      const box = new THREE.Box3().setFromObject(obj);
      this.bboxHelper = new THREE.Box3Helper(box, 0x45c4f0);
      this.bboxHelper.visible = this.showGrid;
      this.root.add(this.bboxHelper);

      if (reframeCamera && this.controller) {
        this.controller.frameBox(box);
      }
      return { entry, stats };
    }
  }

  window.MedievalAssets.CATALOG_CATEGORIES = CATEGORIES;
  window.MedievalAssets.AssetCatalogStage = AssetCatalogStage;
})();
