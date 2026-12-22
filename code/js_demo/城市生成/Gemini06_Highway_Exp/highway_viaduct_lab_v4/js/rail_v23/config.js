// 全局配置与 Unity 对齐的哑光柔彩调色盘 (CANONICAL_PALETTE)
// v2.3 参数化分级站场标准（小镇小站 2~4 股道上限 / 大城市枢纽 6~12 股道上限）+ 桥隧参数
window.SteamRail = window.SteamRail || {};

window.SteamRail.CONFIG = {
  WORLD_SIZE: 480,          // 世界边长 (米)
  TERRAIN_SEGMENTS: 152,    // 地形网格分辨率
  WATER_LEVEL: 0.0,         // 湖泊水面高度
  RAIL_Y_OFFSET: 0.28,      // 轨道高出地面偏移

  // 现实铁路铺设约束参数（后续可 1:1 迁移至 Unity RailConstraintConfig.cs）
  MIN_CURVE_RADIUS: 24.0,   // 最小转弯半径 (米)
  MAX_GRADE: 0.085,         // 最大允许坡度 (8.5%)
  MIN_SEGMENT_LEN: 10.0,    // 最短铺轨段 (米)
  MAX_SEGMENT_LEN: 150.0,   // 单次最长铺轨段 (米)
  MAX_STRAIGHT_DEFLECT_DEG: 22.0, // 直轨接入已有切线的最大允许折角(度)
  TRACK_GAUGE: 1.55,        // 标准轨距视觉宽度 (米)
  DOUBLE_TRACK_SPACING: 5.2,// 双向并行单向光轨中心距 (米)
  PLATFORM_TRACK_SPACING: 5.2, // 车站多车道站台轨距 (米)

  // 桥隧工程结构参数（RailSketch 模式与示范桥隧线共享）
  BRIDGE_DECK_Y: 5.2,       // 跨水高架桥轨面标高 (高于水面 5.2m)
  BRIDGE_PIER_STEP: 16.5,   // 桥墩标准跨径 (米)
  TUNNEL_COVER_MIN: 3.1,    // 触发隧道洞门的山体覆土高度阈值 (米)

  // 真实世界聚落分级站场与股道上限规范
  // - 小镇小站 (town): 2~4 股道（上限 4 道：2 条正线到发 + 1~2 条货运/越行线，紧凑站房+水鹤/加水塔）
  // - 大城市枢纽 (hub): 6~12 股道（上限 12 道：接入 6~10 座周边小站时，按双线走廊 1.5~2 道复用与咽喉交叉冲突临界设计，超出 12 道则由港铁/空铁卫星站分流）
  // - 联运专站 (intermodal): 2~4 股道（上限 4 道：紧邻码头/机场装卸坪）
  STATION_TIERS: {
    town:       { label: '小镇小站',   minTracks: 2, maxTracks: 4,  defaultTracks: 2, allowedTracks: [2, 3, 4],       platformLen: 40 },
    hub:        { label: '大城市枢纽', minTracks: 6, maxTracks: 12, defaultTracks: 6, allowedTracks: [6, 8, 10, 12],  platformLen: 54 },
    intermodal: { label: '联运专站',   minTracks: 2, maxTracks: 4,  defaultTracks: 2, allowedTracks: [2, 4],          platformLen: 48 }
  },

  // 火车参数
  TRAIN_BASE_SPEED: 16.5,   // 基准巡航速度 (m/s)
  TRAIN_APPROACH_SPEED: 9.0,// 进站限速 (m/s)
  LOAD_DURATION: 3.6,       // 站台仓库装卸货时间 (秒)

  // Unity 对齐的柔彩哑光调色盘 (Hemisphere 0.58 + Directional 0.82 + ACES 1.0)
  PALETTE: {
    skyBg: 0xcce2ef,
    fogColor: 0xd6e8f2,
    grassPlain: 0xb3d68c,
    grassHigh: 0x9ac277,
    sandShore: 0xdfd3b4,
    rockSlope: 0xb6b4aa,
    mountainSnow: 0xf0f2f4,
    waterSurface: 0x5ea9c4,
    waterDeep: 0x3b7fa0,

    // 车站与建筑
    plasterIvory: 0xeae5d8,
    sandstoneWarm: 0xdccbb2,
    brickWarm: 0xa65845,
    shingleHoney: 0xd6b385,
    slateBlue: 0x45586b,
    copperPatina: 0x5c8f83,
    timberWarm: 0x8f6b47,
    stoneCool: 0xb6b4aa,
    concreteDeck: 0xc9c7be,
    steelDark: 0x36414c,
    canopyRoof: 0x4c6276,
    canopyGlass: 0xa8d4e8,
    warehouseRoof: 0xb3644c,
    platformDeck: 0xd6d3c9,
    safetyYellow: 0xf0b83a,

    // 轨道与单向光轨
    ballast: 0x8a877f,
    ballastDark: 0x6f6d66,
    sleeper: 0x674c36,
    steelRail: 0x4a5562,
    steelBright: 0x9aa6b2,
    bridgeConcrete: 0xc6c4bc,
    tunnelStone: 0x87837a,
    lightRailCyan: 0x2be0ff,
    lightRailAmber: 0xffb338,
    signalGreen: 0x2ee67a,
    signalRed: 0xff465a,

    // 蒸汽机车与货车
    locoBody: 0x272e36,
    locoSmokebox: 0x1d2228,
    locoTrim: 0xd4a448,
    locoRed: 0xb83c38,
    wagonWood: 0x9a6d45,
    wagonSteel: 0x4b5663,
    cargoCoal: 0x26292e,
    cargoOre: 0x7e5846,
    cargoTimber: 0xb6844e,
    cargoGrain: 0xdfb957
  },

  CARGO_TYPES: {
    coal:      { name: '煤炭',   color: 0x26292e, icon: '⚫' },
    ore:       { name: '铁矿',   color: 0x7e5846, icon: '🪨' },
    timber:    { name: '原木',   color: 0xb6844e, icon: '🪵' },
    grain:     { name: '粮食',   color: 0xdfb957, icon: '🌾' },
    container: { name: '集装箱', color: 0xe8743b, icon: '📦' }
  },

  // 6 座分级车站布局规划：
  // - 小镇小站 (town, 上限 4 道)：S1 苍松北站(4道分叉镇站)、S2 镜湖西站(2道湖畔小站)、S3 炭谷东站(2道矿区小站)
  // - 大城市枢纽 (hub, 默认 6 道, 实时可扩展至 8/10/12 道)：S4 星纪总站（南侧锁定防碰港口，向北侧平原无缝扩展）
  // - 联运专站 (intermodal)：S5 货运港口(2道)、S6 空港货运站(2道)
  STATIONS: [
    {
      id: 'S1',
      name: '① 苍松北站',
      tier: 'town',
      subtitle: '小镇分叉站 · 4/4道',
      x: 0,
      z: -118,
      angle: 0,
      trackCount: 4,
      maxTracks: 4,
      platformLen: 42,
      produces: ['ore', 'timber'],
      demands: ['coal', 'grain'],
      accent: 0x4ca8ff
    },
    {
      id: 'S2',
      name: '② 镜湖西站',
      tier: 'town',
      subtitle: '湖畔小镇站 · 2/4道',
      x: -132,
      z: 6,
      angle: Math.PI / 2,
      trackCount: 2,
      maxTracks: 4,
      platformLen: 38,
      produces: ['grain', 'timber'],
      demands: ['ore', 'coal'],
      accent: 0x5be38b
    },
    {
      id: 'S3',
      name: '③ 炭谷东站',
      tier: 'town',
      subtitle: '矿镇小型站 · 2/4道',
      x: 132,
      z: 6,
      angle: Math.PI / 2,
      trackCount: 2,
      maxTracks: 4,
      platformLen: 38,
      produces: ['coal', 'ore'],
      demands: ['grain', 'timber'],
      accent: 0xff9a4d
    },
    {
      id: 'S4',
      name: '④ 星纪总站',
      tier: 'hub',
      subtitle: '大城市枢纽 · 6/12道',
      x: 0,
      z: 132,
      angle: 0,
      trackCount: 6,
      maxTracks: 12,
      platformLen: 54,
      expandNorthLockSouthZ: 12.5, // 南缘锁定在 localZ=+12.5 (世界 z=144.5)，扩容至 12 道时向北 (-Z) 平滑生长，绝不侵入 S5 港口
      produces: ['grain', 'coal'],
      demands: ['ore', 'timber', 'coal', 'grain'],
      accent: 0xffcc4d
    },
    {
      id: 'S5',
      name: '⑤ 货运港口',
      tier: 'intermodal',
      subtitle: '港铁联运 · 深水港 2道',
      x: 0,
      z: 168,
      angle: 0,
      trackCount: 2,
      maxTracks: 4,
      platformLen: 52,
      isPortStation: true,
      produces: ['container', 'grain'],
      demands: ['coal', 'ore', 'timber'],
      accent: 0xe8743b
    },
    {
      id: 'S6',
      name: '⑥ 空港货运站',
      tier: 'intermodal',
      subtitle: '空铁联运 · 货运机场 2道',
      x: 34,
      z: -2,
      angle: 0,
      trackCount: 2,
      maxTracks: 4,
      platformLen: 38,
      isPortStation: true,
      produces: ['container', 'ore'],
      demands: ['grain', 'coal', 'timber'],
      accent: 0x38b6ff
    }
  ]
};

// Unity Linear 色彩空间 1:1 真值转换（sRGB Hex -> Linear）
// 配合 renderer.outputEncoding = THREE.sRGBEncoding，彻底消除 Three.js r128 灰蒙蒙/发白偏色问题
window.SteamRail.linColor = function (hex) {
  return new THREE.Color(hex).convertSRGBToLinear();
};
