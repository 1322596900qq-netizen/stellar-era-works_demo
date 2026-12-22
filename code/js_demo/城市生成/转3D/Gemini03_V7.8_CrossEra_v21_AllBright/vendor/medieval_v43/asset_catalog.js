// asset_catalog.js (V1.1)
// Interactive Building & Asset Compendium (建筑与资产图鉴)
// Allows inspecting every single medieval building, fortification, prop, and tree.js species
// individually with 3-tier detail control (LOD0 / LOD1 / LOD2), 1m metric grid, bounding box,
// wireframe topology overlay, and live triangle/mesh/footprint telemetry.

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  function disposeObjectTree(obj) {
    if (!obj) return;
    const disposedGeos = new Set();
    obj.traverse((child) => {
      if (child.geometry && !disposedGeos.has(child.geometry)) {
        disposedGeos.add(child.geometry);
        child.geometry.dispose();
      }
      if (child.material) {
        const ms = Array.isArray(child.material) ? child.material : [child.material];
        ms.forEach((m) => {
          if (m && m.userData && m.userData.disposable) {
            if (m.map) m.map.dispose();
            m.dispose();
          }
        });
      }
    });
  }

  const CATEGORIES = [
    { id: 'all', label: '全部' },
    { id: 'corner', label: '转角建筑' },
    { id: 'terrain', label: '道路与地表' },
    { id: 'residential', label: '民居系列' },
    { id: 'fortification', label: '城防城堡' },
    { id: 'civic', label: '公共集市' },
    { id: 'nature', label: 'tree.js 树木与自然' },
  ];

  function getCatalogEntries() {
    const A = window.MedievalAssets;
    return [
      {
        id: 'mega_grassland_20km',
        name: '20km 主流游戏草地实验室 (V2.5)',
        category: 'terrain',
        isMegaTerrain: true,
        api: "createMegaGrassland20km(mats, { detail })",
        desc: '20km×20km（400km²）无贴图全程序化草地：基于 GitHub MIT 标准 Ashima 2D Simplex Noise + 域扭曲(Domain Warping) + 51.8°无理角倍频旋转，彻底消除0.3m建筑脚下至20km视野内的一切周期条纹/网格规律噪声；配5层同心环T-Junction无缝LOD抽稀（LOD0仅18.8k面/5 DrawCalls）。',
        build: (mats, opts) => A.createMegaGrassland20km(mats, { detail: opts.detail }),
      },
      // --- 任意角度欧陆转角建筑系列 (7 类全系支持 45°–158° 实时变形 + 3级LOD) ---
      {
        id: 'corner_cross_wing_courtyard',
        name: '高低错落·内院双翼穿插屋',
        category: 'corner',
        isCorner: true,
        defaultAngle: 90,
        api: "createCrossWingCourtyardBuilding(mats, { angleDeg, detail })",
        desc: '100%还原红圈款①：高大主翼（半歇山+长条木色单坡窗）与低矮白墙副翼（三连单坡窗+白色高烟囱）以任意角度垂直穿插交汇，合围石板内院。',
        build: (mats, opts) => A.createCrossWingCourtyardBuilding(mats, {
          angleDeg: opts.angleDeg || 90, detail: opts.detail, showStreetGuide: true,
        }),
      },
      {
        id: 'corner_cross_wing_street',
        name: '高低错落·临街山墙穿插楼',
        category: 'corner',
        isCorner: true,
        defaultAngle: 75,
        api: "createCrossWingStreetBuilding(mats, { angleDeg, detail })",
        desc: '100%还原红圈款②：高大主翼沿街展开，低矮半歇山副翼斜向穿插挑出临街（三连老虎窗+底层商铺红篷），屋脊无缝插入主屋坡面。',
        build: (mats, opts) => A.createCrossWingStreetBuilding(mats, {
          angleDeg: opts.angleDeg || 75, detail: opts.detail, showStreetGuide: true,
        }),
      },
      {
        id: 'corner_low_flattop',
        name: '平顶截锥密窗削角小楼',
        category: 'corner',
        isCorner: true,
        defaultAngle: 95,
        api: "createCornerLowFlatTopBuilding(mats, { angleDeg, detail })",
        desc: '低矮 2 层纯白商铺 + 饱满截平顶四坡削角屋面 + 沿檐口三面密排单坡方框老虎窗，专治街角高矮错落收口。',
        build: (mats, opts) => A.createCornerLowFlatTopBuilding(mats, {
          angleDeg: opts.angleDeg || 95, detail: opts.detail, showStreetGuide: true,
        }),
      },
      {
        id: 'corner_deep_hip_courtyard',
        name: '大进深L形陡坡四坡转角楼',
        category: 'corner',
        isCorner: true,
        defaultAngle: 90,
        api: "createCornerDeepHipBuilding(mats, { angleDeg, detail })",
        desc: '7.2m 超大进深敦实体量 + 高耸锐角四坡大屋顶 + 内侧 L 形庭院凹口与浅黄木构立面，用于锚定核心街区体量。',
        build: (mats, opts) => A.createCornerDeepHipBuilding(mats, {
          angleDeg: opts.angleDeg || 90, detail: opts.detail, showStreetGuide: true,
        }),
      },
      {
        id: 'corner_jerkinhead_shed',
        name: '双排单坡窗·半歇山转角楼',
        category: 'corner',
        isCorner: true,
        defaultAngle: 90,
        api: "createCornerJerkinheadShedBuilding(mats, { angleDeg, detail })",
        desc: '中欧经典半歇山切角山墙（Jerkinhead）+ 上下双排错落宽单坡老虎窗（Shed Dormer）+ 鹅黄灰泥配砖红百叶窗。',
        build: (mats, opts) => A.createCornerJerkinheadShedBuilding(mats, {
          angleDeg: opts.angleDeg || 90, detail: opts.detail, showStreetGuide: true,
        }),
      },
      {
        id: 'corner_eyebrow_blue_timber',
        name: '双排眉形窗·蓝白木筋大宅',
        category: 'corner',
        isCorner: true,
        defaultAngle: 105,
        api: "createCornerEyebrowBlueTimberBuilding(mats, { angleDeg, detail })",
        desc: '上下双排圆弧眉形老虎窗（Eyebrow Dormer）+ 折坡翘檐大屋顶 + 钴蓝/纯白露明半木构立面与 3D 蓝木转角柱。',
        build: (mats, opts) => A.createCornerEyebrowBlueTimberBuilding(mats, {
          angleDeg: opts.angleDeg || 105, detail: opts.detail, showStreetGuide: true,
        }),
      },
      {
        id: 'corner_mansard_chamfer',
        name: '孟莎折坡削角转角楼',
        category: 'corner',
        isCorner: true,
        defaultAngle: 100,
        api: "createCornerMansardBuilding(mats, { angleDeg, detail })",
        desc: '欧陆主力街角楼型（75°–135°）：真双折坡孟莎屋顶（下陡上缓）+ 水平石檐口线脚 + 双翼与转角削角老虎窗 + 铁艺小阳台。',
        build: (mats, opts) => A.createCornerMansardBuilding(mats, {
          angleDeg: opts.angleDeg || 100, detail: opts.detail, showStreetGuide: true,
        }),
      },
      {
        id: 'corner_redbrick_flatiron',
        name: '红砖尖塔熨斗转角楼',
        category: 'corner',
        isCorner: true,
        defaultAngle: 60,
        api: "createCornerRedbrickFlatiron(mats, { angleDeg, detail })",
        desc: '主干道锐角/钝角地标楼（45°–110°）：四层暗红砖立面 + 落地圆柱砖塔 + 高耸铜绿圆锥尖顶与深灰板岩翼顶。',
        build: (mats, opts) => A.createCornerRedbrickFlatiron(mats, {
          angleDeg: opts.angleDeg || 60, detail: opts.detail, showStreetGuide: true,
        }),
      },
      {
        id: 'corner_halftimber_fachwerk',
        name: '德式半木构架转角楼',
        category: 'corner',
        isCorner: true,
        defaultAngle: 90,
        api: "createCornerHalfTimberBuilding(mats, { angleDeg, detail })",
        desc: '德法老城木筋转角楼（75°–130°）：底层石砌商铺 + 上层白墙枣红露明木筋斜撑 + 3D 挑出木柱 + 橙红瓦一体坡顶。',
        build: (mats, opts) => A.createCornerHalfTimberBuilding(mats, {
          angleDeg: opts.angleDeg || 90, detail: opts.detail, showStreetGuide: true,
        }),
      },
      {
        id: 'corner_long_courtyard_l',
        name: '长翼L形围合转角楼',
        category: 'corner',
        isCorner: true,
        defaultAngle: 90,
        api: "createCornerLongCourtyardBuilding(mats, { angleDeg, detail })",
        desc: '街区骨架定型长翼楼（80°–120°）：11.4m 大跨度双翼 + 内院石拱车马门洞 + 三连老虎窗与深陶红一体阳脊阴谷顶。',
        build: (mats, opts) => A.createCornerLongCourtyardBuilding(mats, {
          angleDeg: opts.angleDeg || 90, detail: opts.detail, showStreetGuide: true,
        }),
      },
      {
        id: 'corner_compact_wedge',
        name: '暖色歇山尖楔小转角楼',
        category: 'corner',
        isCorner: true,
        defaultAngle: 65,
        api: "createCornerCompactWedgeBuilding(mats, { angleDeg, detail })",
        desc: '老城窄巷 Y 字岔口专用小转角楼（45°–115°）：紧凑二层半暖赭灰泥体量 + 陡坡红瓦顶 + 街角红篷小店。',
        build: (mats, opts) => A.createCornerCompactWedgeBuilding(mats, {
          angleDeg: opts.angleDeg || 65, detail: opts.detail, showStreetGuide: true,
        }),
      },
      {
        id: 'corner_pastel_curve',
        name: '彩墙滨水缓弯折角楼',
        category: 'corner',
        isCorner: true,
        defaultAngle: 138,
        api: "createCornerPastelCurveBuilding(mats, { angleDeg, detail })",
        desc: '运河水岸与环岛外侧缓弯楼（115°–155°）：天蓝灰泥配白窗框 + 缓弯贴街坡顶 + 街边多彩露天遮阳伞。',
        build: (mats, opts) => A.createCornerPastelCurveBuilding(mats, {
          angleDeg: opts.angleDeg || 138, detail: opts.detail, showStreetGuide: true,
        }),
      },
      {
        id: 'corner_building_arbitrary',
        name: '基础三式任意角转角楼',
        category: 'corner',
        isCorner: true,
        hasStyleToggle: true,
        defaultAngle: 90,
        api: "createCornerBuilding(mats, { angleDeg, cornerStyle, detail })",
        desc: '基础通用转角样板（45°–158°）：支持一键切换削角转角 / 八角尖塔 / 锐利双脊三种屋顶转角构造。',
        build: (mats, opts) => A.createCornerBuilding(mats, {
          angleDeg: opts.angleDeg || 90,
          cornerStyle: opts.cornerStyle || 'chamfer',
          detail: opts.detail,
          showStreetGuide: true,
        }),
      },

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

      // --- tree.js 全部 29 种树木资产（支持 油画 Painterly / 卡通 Stylized + 春夏秋冬） ---
      ...((function () {
        const featured = ['oak', 'maple', 'birch', 'pine', 'spruce'];
        const allIds = (A.TREE_JS_SPECIES && A.TREE_JS_SPECIES.length) ? A.TREE_JS_SPECIES : featured;
        const ordered = featured.filter((id) => allIds.includes(id)).concat(allIds.filter((id) => !featured.includes(id)));
        const zhMap = A.TREE_JS_SPECIES_ZH || {};
        return ordered.map((spId, idx) => {
          const meta = zhMap[spId] || { zh: spId, desc: '@casmo/tree.js 原版程序化树种。' };
          const baseSeed = 101 + idx * 37;
          return {
            id: 'tree_' + spId.replace(/-/g, '_'),
            speciesId: spId,
            name: `tree.js · ${meta.zh} (${spId})`,
            category: 'nature',
            isTree: true,
            api: `createTreeJS({ species: '${spId}', style, season, seed, detail })`,
            desc: `${meta.desc} 完整迁移自 @casmo/tree.js@0.9.0，支持油画 (Painterly) / 卡通 (Stylized) 双画风与春夏秋冬四季切换。`,
            build: (_mats, opts) => A.createTreeJS({
              species: spId,
              style: opts.style || (A.getTreeStyle ? A.getTreeStyle() : 'painterly'),
              season: opts.season != null ? opts.season : (A.getTreeSeason ? A.getTreeSeason() : 0.40),
              seed: opts.seed || baseSeed,
              detail: opts.detail || 'medium',
              normalizeHeight: 6.2,
            }),
          };
        });
      })()),
      {
        id: 'wheat_patch',
        name: '黄金麦田与蜂箱模块',
        category: 'nature',
        api: 'createWheatPatch(mats, { rows: 10, cols: 14, detail })',
        desc: '农田区标准地块模块：黑土田垄 + InstancedMesh 麦穗阵列 + 白墙橙顶农家蜂箱。',
        build: (mats, opts) => A.createWheatPatch(mats, { rows: 10, cols: 14, withHives: true, seed: opts.seed || 909, detail: opts.detail }),
      },

      {
        id: 'city_wall_segment',
        name: '平顶雉堞石城墙段 (12m)',
        category: 'fortification',
        api: 'createCityWallSegment(mats, { detail })',
        size: '12.0×2.0×6.2m',
        desc: 'V1.3 城镇外环平顶石城墙：斜坡基座 + 灰岩砌墙 + 顶部石马道 + 外侧雉堞与扶壁，支持 LOD0/1/2。',
        build: (mats, opts) => A.createCityWallSegment(mats, { detail: opts.detail }),
      },
      {
        id: 'wall_round_tower',
        name: '城墙圆塔',
        category: 'fortification',
        api: 'createWallRoundTower(mats, { detail })',
        size: 'Ø5.1×8.6m',
        desc: '平顶雉堞灰岩圆柱城墙角楼，带底座斜坡与箭窗，贴合中世纪城防环墙。',
        build: (mats, opts) => A.createWallRoundTower(mats, { detail: opts.detail }),
      },
      {
        id: 'banner_gatehouse',
        name: '双旗石城门',
        category: 'fortification',
        api: 'createBannerGatehouse(mats, { detail })',
        size: '11.6×6.2×8.8m',
        desc: '主城门楼，双墩拱道内置木吊栅，门前悬挂双面皇家蓝徽旗与女儿墙雉堞。',
        build: (mats, opts) => A.createBannerGatehouse(mats, { detail: opts.detail }),
      },
      {
        id: 'radial_fountain_plaza',
        name: '圆形放射喷泉广场',
        category: 'terrain',
        api: 'createRadialFountainPlaza(mats, { detail })',
        size: 'Ø23.0×3.2m',
        desc: '八道灰岩放射线分割的圆形石板广场，中心双层深水喷泉，外环长凳与花坛。',
        build: (mats, opts) => A.createRadialFountainPlaza(mats, { radius: 11.5, detail: opts.detail }),
      },
      {
        id: 'road_flagstone_dirt_transition',
        name: '石板路↔土路自然连接实验',
        category: 'terrain',
        api: 'createFlagstoneDirtTransitionExhibit(mats, { detail })',
        size: '16.5×13.0m',
        desc: '无重叠路网自然过渡实验：石板路在节点处平滑过渡为双分支羽化土路，伴随散落过渡石板与噪声野花草地。',
        build: (mats, opts) => A.createFlagstoneDirtTransitionExhibit(mats, { detail: opts.detail, seed: opts.seed || 1401 }),
      },
      {
        id: 'road_flagstone_multi_fork',
        name: '石板路任意角度多分叉实验',
        category: 'terrain',
        api: 'createFlagstoneMultiForkExhibit(mats, { detail })',
        size: '18.0×18.0m',
        desc: '四向非正交（8°/76°/162°/252°）石板路无重叠交汇实验：路臂精确裁切 + 贝塞尔圆角路口多边形 + 世界空间无缝铺石。',
        build: (mats, opts) => A.createFlagstoneMultiForkExhibit(mats, { detail: opts.detail, seed: opts.seed || 1402 }),
      },
      {
        id: 'road_dirt_multi_fork',
        name: '土路任意角度多分叉实验',
        category: 'terrain',
        api: 'createDirtMultiForkExhibit(mats, { detail })',
        size: '18.0×18.0m',
        desc: '四向非正交（18°/102°/196°/288°）土路无重叠交汇实验：统一贝塞尔路口网格 + 连续世界空间土纹 + 柔和羽化草边。',
        build: (mats, opts) => A.createDirtMultiForkExhibit(mats, { detail: opts.detail, seed: opts.seed || 1403 }),
      },
      {
        id: 'white_gothic_cathedral',
        name: '白色哥特大教堂',
        category: 'civic',
        api: 'createWhiteGothicCathedral(mats, { detail })',
        size: '21.4×36.0×31.8m',
        desc: '巴塞罗那/欧陆古城地标：双钟楼、玫瑰花窗、长中殿、翼廊、八对外部飞扶壁与高耸交叉塔尖。',
        build: (mats, opts) => A.createWhiteGothicCathedral(mats, { detail: opts.detail }),
      },
      {
        id: 'red_brick_gothic_church',
        name: '红砖哥特教堂',
        category: 'civic',
        api: 'createRedBrickGothicChurch(mats, { detail })',
        size: '10.4×20.5×26.5m',
        desc: '市政广场北侧红砖哥特教堂：方塔钟楼、深灰石板高尖顶、阶梯扶壁与时钟立面。',
        build: (mats, opts) => A.createRedBrickGothicChurch(mats, { detail: opts.detail }),
      },
      {
        id: 'barcelona_courtyard_block',
        name: '巴塞罗那围合庭院街区',
        category: 'residential',
        api: 'createBarcelonaCourtyardBlock(mats, { detail })',
        size: '22.0×19.0×12.0m',
        desc: '欧陆围合式红瓦庭院街区：四面连续多色灰泥木筋联排商住楼，合围内部草坪小径与庭院绿树。',
        build: (mats, opts) => A.createBarcelonaCourtyardBlock(mats, { detail: opts.detail, seed: opts.seed || 701 }),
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
      this.currentId = 'corner_cross_wing_courtyard';
      this.detail = 'lod0';
      this.seed = 101;
      this.angleDeg = 90;
      this.cornerStyle = 'chamfer';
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
        return this.showAsset(this.currentId, false);
      }
      return null;
    }

    setCornerOptions(opts, reframe) {
      if (opts && typeof opts.angleDeg === 'number') {
        this.angleDeg = Math.max(45, Math.min(158, Math.round(opts.angleDeg)));
      }
      if (opts && opts.cornerStyle) {
        this.cornerStyle = opts.cornerStyle;
      }
      if (this.root.visible) {
        return this.showAsset(this.currentId, !!reframe);
      }
      return null;
    }

    setSeed(seed) {
      this.seed = seed;
      if (this.root.visible) {
        return this.showAsset(this.currentId, false);
      }
      return null;
    }

    rerollSeed() {
      this.seed = ((this.seed * 1664525 + 1013904223) >>> 0) % 9999 + 1;
      if (this.root.visible) {
        return this.showAsset(this.currentId, false);
      }
      return null;
    }

    setShowGrid(flag) {
      this.showGrid = flag;
      this.gridHelper.visible = flag;
      this.axesHelper.visible = flag;
      if (this.bboxHelper) this.bboxHelper.visible = flag;
    }

    toggleHelpers() {
      this.setShowGrid(!this.showGrid);
      return this.showGrid;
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

    toggleWireframe() {
      this.setWireframe(!this.showWireframe);
      return this.showWireframe;
    }

    showAsset(id, reframeCamera) {
      const entry = this.entries.find((e) => e.id === id) || this.entries[0];
      const changedAsset = (this.currentId !== entry.id);
      this.currentId = entry.id;
      this.currentEntry = entry;
      if (changedAsset && entry.isCorner && typeof entry.defaultAngle === 'number') {
        this.angleDeg = entry.defaultAngle;
      }

      // Clear previous asset & bbox WITH full GPU geometry disposal (prevents mobile WebGL OOM/context loss)
      while (this.assetHolder.children.length > 0) {
        const oldChild = this.assetHolder.children[0];
        this.assetHolder.remove(oldChild);
        disposeObjectTree(oldChild);
      }
      if (this.bboxHelper) {
        this.root.remove(this.bboxHelper);
        if (this.bboxHelper.geometry) this.bboxHelper.geometry.dispose();
        if (this.bboxHelper.material) this.bboxHelper.material.dispose();
        this.bboxHelper = null;
      }

      const isBuildingArch = !entry.isTree && !entry.isMegaTerrain && entry.category !== 'terrain' && entry.category !== 'nature';
      const obj = (isBuildingArch && window.MedievalAssets.BuildingLOD6)
        ? window.MedievalAssets.BuildingLOD6.buildEntryLOD(entry, this.mats, { detail: this.detail, seed: this.seed, angleDeg: this.angleDeg, cornerStyle: this.cornerStyle })
        : entry.build(this.mats, { detail: (entry.isTree ? this.detail : (this.detail === 'lod0' || this.detail === 'high' ? 'high' : (this.detail === 'lod1' || this.detail === 'medium' ? 'medium' : 'low'))), seed: this.seed, angleDeg: this.angleDeg, cornerStyle: this.cornerStyle });
      this.assetHolder.add(obj);
      this.setWireframe(this.showWireframe);

      const stats = window.MedievalAssets.inspectAssetStats(obj);
      this.currentStats = stats;

      const isMega = !!entry.isMegaTerrain;
      if (this.pedestal) this.pedestal.visible = !isMega;
      if (this.gridHelper) this.gridHelper.visible = !isMega && this.showGrid;
      if (this.axesHelper) this.axesHelper.visible = !isMega && this.showGrid;
      if (this.controller && this.controller.setWorldScale) {
        this.controller.setWorldScale(isMega);
      }
      if (this.scene && this.scene.fog) {
        this.scene.fog.density = isMega ? 0.000038 : 0.0012;
      }

      // Add metric bounding box helper
      const box = new THREE.Box3().setFromObject(obj);
      if (!isMega) {
        this.bboxHelper = new THREE.Box3Helper(box, 0x45c4f0);
        this.bboxHelper.visible = this.showGrid;
        this.root.add(this.bboxHelper);
      }

      if (reframeCamera && this.controller) {
        this.controller.frameBox(box);
      }
      return { entry, stats };
    }
  }

  window.MedievalAssets.CATALOG_CATEGORIES = CATEGORIES;
  window.MedievalAssets.AssetCatalogStage = AssetCatalogStage;
})();
