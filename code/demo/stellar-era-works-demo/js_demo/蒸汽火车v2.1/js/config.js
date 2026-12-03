// 全局配置与 Unity 对齐的哑光柔彩调色盘 (CANONICAL_PALETTE)
window.SteamRail = window.SteamRail || {};

window.SteamRail.CONFIG = {
  WORLD_SIZE: 480,          // 世界边长 (米)
  TERRAIN_SEGMENTS: 140,    // 地形网格分辨率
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

  // 火车参数
  TRAIN_BASE_SPEED: 16.5,   // 基准巡航速度 (m/s)
  TRAIN_APPROACH_SPEED: 9.0,// 进站限速 (m/s)
  LOAD_DURATION: 3.6,       // 站台仓库装卸货时间 (秒)

  // Unity 对齐的柔彩哑光调色盘 (Hemisphere 0.55 + Directional 0.76 + ACES 0.94)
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
    shingleHoney: 0xd6b385,
    timberWarm: 0x9c7853,
    stoneCool: 0xb6b4aa,
    canopyRoof: 0x52677a,
    warehouseRoof: 0xb86b52,
    platformDeck: 0xd5d2c8,

    // 轨道与单向光轨
    ballast: 0x8d8b84,
    sleeper: 0x6f533b,
    steelRail: 0x4b5560,
    lightRailCyan: 0x2be0ff,
    lightRailAmber: 0xffb338,
    signalGreen: 0x2ee67a,
    signalRed: 0xff465a,

    // 蒸汽机车与货车
    locoBody: 0x2d343c,
    locoTrim: 0xc99a42,
    locoRed: 0xb83c38,
    wagonWood: 0x9e7147,
    cargoCoal: 0x2b2e33,
    cargoOre: 0x7b6052,
    cargoTimber: 0xb38452,
    cargoGrain: 0xdfb957
  },

  CARGO_TYPES: {
    coal:   { name: '煤炭', color: 0x2b2e33, icon: '⚫' },
    ore:    { name: '铁矿', color: 0x7b6052, icon: '🪨' },
    timber: { name: '原木', color: 0xb38452, icon: '🪵' },
    grain:  { name: '粮食', color: 0xdfb957, icon: '🌾' },
    container: { name: '集装箱', color: 0xe8743b, icon: '📦' }
  },

  // 4 座车站布局规划：
  // S1(北) -> 连接 S2/S3 实现分叉车道 (4车道)
  // S2(西) -> 镜湖西站 (4车道)
  // S3(东) -> 炭谷东站 (4车道)
  // S4(南) -> 连接 S1/S2/S3，共 6 车道站台 (3条路线 × 一进一出)
  STATIONS: [
    {
      id: 'S1',
      name: '① 苍松北站',
      subtitle: '北部分叉枢纽 · 4车道',
      x: 0,
      z: -118,
      angle: 0, // 站台沿南北方向 (喉区朝南 +Z)
      trackCount: 4,
      platformLen: 42,
      produces: ['ore', 'timber'],
      demands: ['coal', 'grain'],
      accent: 0x4ca8ff
    },
    {
      id: 'S2',
      name: '② 镜湖西站',
      subtitle: '西湖粮木港 · 4车道',
      x: -132,
      z: 6,
      angle: Math.PI / 2, // 站台沿东西方向
      trackCount: 4,
      platformLen: 40,
      produces: ['grain', 'timber'],
      demands: ['ore', 'coal'],
      accent: 0x5be38b
    },
    {
      id: 'S3',
      name: '③ 炭谷东站',
      subtitle: '东谷煤矿站 · 4车道',
      x: 132,
      z: 6,
      angle: Math.PI / 2,
      trackCount: 4,
      platformLen: 40,
      produces: ['coal', 'ore'],
      demands: ['grain', 'timber'],
      accent: 0xff9a4d
    },
    {
      id: 'S4',
      name: '④ 星纪总站',
      subtitle: '南区总枢纽 · 6车道站台',
      x: 0,
      z: 132,
      angle: 0, // 6条平行车道沿南北排列，北端喉区接 1/2/3 站
      trackCount: 6,
      platformLen: 48,
      produces: ['grain', 'coal'],
      demands: ['ore', 'timber', 'coal', 'grain'],
      accent: 0xffcc4d
    },
    {
      id: 'S5',
      name: '⑤ 货运港口',
      subtitle: '港铁联运 · 集装箱深水港',
      x: 0,
      z: 168,
      angle: 0,
      trackCount: 2,
      platformLen: 52,
      isPortStation: true,
      produces: ['container', 'grain'],
      demands: ['coal', 'ore', 'timber'],
      accent: 0xe8743b
    },
    {
      id: 'S6',
      name: '⑥ 空港货运站',
      subtitle: '空铁联运 · 国际货运机场',
      x: 34,
      z: -2,
      angle: 0,
      trackCount: 2,
      platformLen: 36,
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
