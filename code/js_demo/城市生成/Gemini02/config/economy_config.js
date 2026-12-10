/**
 * @file config/economy_config.js
 * @description 《星纪工厂 Antigravity01》全解耦资源数量关系、配方、仓储、农田人口供需、资源小镇成长与科技树总配置。
 *
 * 设计原则：
 * 1. 所有生产配料比、建材消耗、工期、仓库/粮仓容量、人口口粮需求、农田承载力、资源小镇等级倍率全部集中于本文件，
 *    底层模拟引擎不硬编码任何数值，方便后续正式策划数值拍板后一键修改。
 * 2. 彻底消灭“无限免费工厂”：开局仅提供有限初始启动库存，之后必须从一级资源点（木材/石矿/原油/农田）采集并运往仓库加工。
 * 3. 科技节点 ID 与 `code/js_demo/科技树/data_eras123.js` 严格对齐；城市发育完全由「科技树 + 资源」驱动，T01–T11 仅作上层观测视图。
 * 4. 玩家专属橘色工业区内部保持预留空地（暂不自动塞入假厂房）；市民手工生产线与加工工坊建于城内/资源镇工坊区并提供真实工作岗位。
 * @version 10.0.0
 */
(function (global) {
  'use strict';

  const RESOURCES = {
    // ── 一级基础资源（来自自然资源小镇与农田，储量无限但产出速率随小镇等级与工人提升）──
    wood:      { id: 'wood',      name: '原木',     icon: '🪵', tier: 1, storage: 'solid',  color: '#a16207' },
    stone:     { id: 'stone',     name: '石料',     icon: '🪨', tier: 1, storage: 'solid',  color: '#94a3b8' },
    ore:       { id: 'ore',       name: '矿石',     icon: '⛏', tier: 1, storage: 'solid',  color: '#c2410c' },
    coal:      { id: 'coal',      name: '煤炭',     icon: '🪨', tier: 1, storage: 'solid',  color: '#475569' },
    oil:       { id: 'oil',       name: '原油',     icon: '🛢', tier: 1, storage: 'liquid', color: '#0f172a' },
    grain:     { id: 'grain',     name: '原粮/小麦', icon: '🌾', tier: 1, storage: 'grain',  color: '#eab308' },

    // ── 二级加工建材与民生消费品（必须在建成的手工生产线/工坊中消耗一级原料加工产出）──
    plank:     { id: 'plank',     name: '木板',     icon: '🪵', tier: 2, storage: 'solid',  color: '#d97706' },
    brick:     { id: 'brick',     name: '石砖',     icon: '🧱', tier: 2, storage: 'solid',  color: '#ef4444' },
    iron:      { id: 'iron',      name: '铁锭',     icon: '⚒', tier: 2, storage: 'solid',  color: '#cbd5e1' },
    steel:     { id: 'steel',     name: '钢材',     icon: '🔩', tier: 2, storage: 'solid',  color: '#64748b' },
    concrete:  { id: 'concrete',  name: '混凝土',   icon: '🏗', tier: 2, storage: 'solid',  color: '#a8a29e' },
    asphalt:   { id: 'asphalt',   name: '沥青',     icon: '🛣', tier: 2, storage: 'liquid', color: '#334155' },
    food:      { id: 'food',      name: '口粮/面包', icon: '🍞', tier: 2, storage: 'grain',  color: '#f59e0b' },
    goods:     { id: 'goods',     name: '日用商品', icon: '📦', tier: 2, storage: 'solid',  color: '#a855f7' },

    // ── 三级手搓/装配载具（解锁科技后必须在建成的作坊/装配厂消耗材料逐台制造，绝不凭空刷新！）──
    horse_cart: { id: 'horse_cart', name: '手搓马车', icon: '🐎', tier: 3, storage: 'fleet', color: '#fb923c' },
    truck:      { id: 'truck',      name: '工程/货运卡车', icon: '🚚', tier: 3, storage: 'fleet', color: '#f97316' },
    car:        { id: 'car',        name: '私家车',   icon: '🚗', tier: 3, storage: 'fleet', color: '#22c55e' },
    locomotive: { id: 'locomotive', name: '货运机车', icon: '🚂', tier: 3, storage: 'fleet', color: '#ea580c' },
    ship:       { id: 'ship',       name: '商船/货轮', icon: '🚢', tier: 3, storage: 'fleet', color: '#facc15' },
  };

  /**
   * 初始启动物资（严格有限，禁止无限保底！）
   * 仅够开局修建主城十字起步路、首座伐木/采石仓库与第一条手工锯木作坊；耗尽后必须依靠资源小镇采运。
   */
  const INITIAL_STOCK = {
    wood: 45,
    stone: 35,
    ore: 10,
    coal: 0,
    oil: 0,
    grain: 80,
    plank: 30,
    brick: 10,
    iron: 6,
    steel: 0,
    concrete: 0,
    asphalt: 0,
    food: 110,
    goods: 12,
  };

  /**
   * 初始已制成的载具数（严格为 0！开局没有任何马车、卡车、私家车，全靠人力搬运工起步）
   */
  const INITIAL_FLEET = {
    horse_cart: 0,
    truck: 0,
    car: 0,
    locomotive: 0,
    ship: 0,
  };

  /**
   * 一级资源点与二级城市仓库 / 粮仓系统容量配置
   */
  const WAREHOUSE_CONFIG = {
    // 一级资源点本地仓库（防止采掘空转，装满后暂停采掘等待外运；小镇升级或科技解锁后扩容）
    tier1BaseCapacity: 240,
    tier1LevelBonus: 160,            // 资源小镇每升 1 级额外 +160 本地仓容
    tier1Storage1Mult: 1.5,          // 解锁 e1_storage1 固体仓库后倍率
    tier1Storage2Mult: 2.6,          // 解锁 e2_storage2 大型仓/储罐后倍率

    // 二级城市综合仓库（存放加工建材与消费品，按单项资源封顶）
    tier2BaseCapacity: 320,
    tier2Storage1Mult: 1.8,          // 解锁 e1_storage1
    tier2Storage2Mult: 3.4,          // 解锁 e2_storage2
    tier2PerWarehouseBonus: 260,     // 每多建 1 座二级分仓库增加的单品仓容

    // 粮仓系统（储存盈余 grain 与 food，避免农田丰收溢出浪费，缓冲人口增长）
    granaryBaseCapacity: 420,
    granaryStorage1Bonus: 680,       // 一级仓储粮仓
    granaryPlowBonus: 700,           // 牛耕大型谷仓
    granaryStorage2Bonus: 1800,      // 现代筒仓粮库
    granaryPerBuildingBonus: 550,    // 每新建 1 座实体粮仓建筑增加容量
  };

  /**
   * 人口 ↔ 农田 ↔ 粮仓 供需耦合配置
   */
  const POPULATION_FOOD_CONFIG = {
    // 每 100 名市民每月消耗多少单位口粮 (food)；无面包房时可直接消耗原粮 (grain) 按 1.35× 折算
    foodPer100PopPerMonth: 2.4,
    rawGrainFallbackRatio: 1.35,

    // 基础采集小屋（e1_berry 浆果采集）每月产出基础原粮（仅够养活早期 ~220 人拓荒村）
    berryBaseGrainPerMonth: 7.5,

    // 每块农田单元（按农田路网/农耕区面积折算的耕作块）每月基础原粮产出
    grainPerFarmUnitPerMonth: 6.2,
    // 1 个标准中世纪农田单元可养活 ~180 人；科技升级大幅提高单产
    techFarmYieldMult: {
      e1_wheat: 1.0,
      e1_plow: 1.65,
      e2_greenhouse: 2.6,
      e3_city_recycle: 3.8,
    },

    // 粮食充裕度对人口增长上限的调节（防止无农田却暴涨到 2 万人）
    // popFoodCap = floor(effectiveFoodSupplyPerMonth / (foodPer100PopPerMonth / 100)) * foodHeadroomMult
    foodHeadroomMult: 1.12,
    earlyAnnualPopGrowthRate: 0.25,  // OPEN-39 / RL44: 前期年人口自然增长率 25%（1 昼夜 = 1 日历月，12 昼夜 = 1 年，月复利 ≈ 1.877%）
    minStarterPop: 220,              // 开局拓荒人口保底（仅留初始小村口粮保底，严禁科技静态白送农田）
    maxSingleCityPop: 30000,         // 单城人口硬上限（与设计文档对齐）

    // [OPEN-04 解耦配置] 真实物理农田单元折算权重（严格绑定已建农田路网、Z.FARMLAND 面积与农贸小镇，零科技白送地！）
    farmUnitWeights: {
      starterPioneerUnits: 1.0,      // 开局浆果/拓荒基础保底（仅够养活约 220 人）
      medievalLaneUnit: 0.95,        // 每条已建中世纪农田机耕细路折算农田单元
      farmlandCollectorUnit: 1.35,   // 每条已建大尺度农田三级集散路折算农田单元
      farmlandParcelUnit: 0.22,      // 每个未退耕活跃多边形耕地田埂单元折算权重
      zonedFarmlandKm2Unit: 4.5,     // 每平方公里真实 Z.FARMLAND 规划区面积折算农田单元
      agriTownRateMultUnit: 1.6,     // 已解锁农贸/磨坊小镇每单位倍率折算农田单元
      maxFarmlandNetUnits: 42.0,     // 单片大尺度农田路网折算上限
    },

    // 当粮食储备低于该警戒月数时，自动触发农田扩建与粮仓建设高优先级
    lowFoodReserveMonths: 3.5,
  };

  /**
   * 一级资源小镇成长与产出速率倍率配置
   * 虽然资源小镇矿脉/林地/油田储量暂设无限，但市民愿意发展资源小镇：
   * 镇内已建道路越多、仓库升级、工人入驻越多 → 小镇等级提升（Lv.1~Lv.5）→ 采集产出速率显著提高！
   */
  const TOWN_GROWTH_CONFIG = {
    // 小镇等级判定：按镇中心 720m 范围内已建道路段数（与就业工人）划分 Lv.1 ~ Lv.5
    levels: [
      { level: 1, name: 'Lv.1 采掘营地', minRoadSegs: 0,   rateMult: 1.00, maxWorkers: 12 },
      { level: 2, name: 'Lv.2 资源村落', minRoadSegs: 10,  rateMult: 1.55, maxWorkers: 28 },
      { level: 3, name: 'Lv.3 集散小镇', minRoadSegs: 28,  rateMult: 2.30, maxWorkers: 56 },
      { level: 4, name: 'Lv.4 工业重镇', minRoadSegs: 60,  rateMult: 3.35, maxWorkers: 100 },
      { level: 5, name: 'Lv.5 核心产区', minRoadSegs: 110, rateMult: 4.60, maxWorkers: 160 },
    ],
    // 各类一级资源点基础月产（Lv.1 满编工人，全部解耦配置可一键调参）
    baseExtractionPerMonth: {
      forestry: { wood: 44 },
      mining:   { stone: 38, ore: 28, coal: 0 }, // coal 在 e1_mine1 解锁后开启采掘（见 coalAfterMine1）
      oil:      { oil: 46 },                     // 需解锁 e3_oil 后才开始采油
      mixed:    { grain: 26, wood: 18, stone: 14 },
      heavy:    { ore: 36, coal: 32, stone: 26 },
    },
    coalAfterMine1PerMonth: 28,
    // 资源紧缺时对对应资源小镇的施工倾斜权重加成（吸引市民修路扩张该资源小镇）
    demandUrgencyBoost: 0.65,
  };

  /**
   * 二级手工生产线 / 加工工坊 / 载具装配线配置
   * - 全部必须先建好实体建筑（消耗 buildCost + buildTimeSec），才能招收市民上岗并开始生产！
   * - 手工生产线为市民提供真实工作岗位（jobs），且效率受实际在岗市民比例影响。
   */
  const WORKSHOPS = [
    {
      id: 'ws_sawmill',
      name: '手工锯木作坊',
      icon: '🪚',
      category: 'material',
      requiredTech: 'e1_wood',
      isManual: true,
      jobs: 10,
      buildCost: { wood: 12, stone: 6 },
      buildTimeSec: 4.5,
      inputs: { wood: 2 },
      outputs: { plank: 2.6 },
      cyclesPerMonth: 22,
      targetCountByEra: { era1: 2, era2: 3, era3: 4 },
      desc: '消耗原木手工锯切木板，供房屋、马车与道路垫木。',
    },
    {
      id: 'ws_bakery',
      name: '风车磨坊与面包房',
      icon: '🍞',
      category: 'food',
      requiredTech: 'e1_wheat',
      isManual: true,
      jobs: 10,
      buildCost: { wood: 10, stone: 8 },
      buildTimeSec: 4.5,
      inputs: { grain: 2 },
      outputs: { food: 3.0 },
      cyclesPerMonth: 14,
      targetCountByEra: { era1: 2, era2: 4, era3: 6 },
      desc: '将农田小麦磨粉烘焙为高效口粮，存入粮仓避免浪费。',
    },
    {
      id: 'ws_granary',
      name: '固体粮仓',
      icon: '🏛',
      category: 'storage',
      requiredTech: 'e1_storage1',
      isManual: false,
      jobs: 6,
      buildCost: { plank: 12, stone: 8 },
      buildTimeSec: 4.0,
      inputs: {},
      outputs: {},
      granaryCapacityAdd: 550,
      targetCountByEra: { era1: 2, era2: 4, era3: 6 },
      desc: '储存盈余粮食与面包，防止丰收浪费并支撑人口扩张。',
    },
    {
      id: 'ws_warehouse_t2',
      name: '城市二级建材仓库',
      icon: '🏬',
      category: 'storage',
      requiredTech: 'e1_storage1',
      isManual: false,
      jobs: 8,
      buildCost: { plank: 14, stone: 10 },
      buildTimeSec: 4.5,
      inputs: {},
      outputs: {},
      warehouseCapacityAdd: 260,
      targetCountByEra: { era1: 1, era2: 3, era3: 5 },
      desc: '扩容二级加工建材库存并提升城内施工派单吞吐。',
    },
    {
      id: 'ws_brick_kiln',
      name: '手工低温砖窑',
      icon: '🧱',
      category: 'material',
      requiredTech: 'e1_smelt',
      isManual: true,
      jobs: 12,
      buildCost: { wood: 12, stone: 12 },
      buildTimeSec: 5.0,
      inputs: { stone: 2, wood: 1 },
      outputs: { brick: 3.2 },
      cyclesPerMonth: 20,
      targetCountByEra: { era1: 2, era2: 3, era3: 3 },
      desc: '以木炭烧制土砖石砖，供石质道路、城墙与石屋建设。',
    },
    {
      id: 'ws_cart_workshop',
      name: '手工马车作坊（手搓线）',
      icon: '🐎',
      category: 'vehicle',
      requiredTech: 'e1_cloth',
      isManual: true,
      jobs: 14,
      buildCost: { plank: 16, stone: 8 },
      buildTimeSec: 5.5,
      inputs: { plank: 5 },
      outputs: { horse_cart: 1 },
      cyclesPerMonth: 3.5,
      fleetCap: 28,
      fleetKey: 'horse_cart',
      targetCountByEra: { era1: 2, era2: 1, era3: 0 },
      desc: '解锁马车科技后由市民手工打造马车（绝不凭空生成），提供工匠岗位。',
    },
    {
      id: 'ws_iron_smithy',
      name: '炼铁高炉与铁匠铺',
      icon: '⚒',
      category: 'material',
      requiredTech: 'e1_smelt2',
      isManual: true,
      jobs: 14,
      buildCost: { brick: 14, plank: 10 },
      buildTimeSec: 5.5,
      inputs: { ore: 2, wood: 1 },
      outputs: { iron: 2.4 },
      cyclesPerMonth: 12,
      targetCountByEra: { era1: 1, era2: 2, era3: 2 },
      desc: '冶炼熟铁与铁制工具，支撑牛耕、帆船与早期建筑加固。',
    },
    {
      id: 'ws_goods_craft',
      name: '手工业日用品作坊',
      icon: '🧵',
      category: 'goods',
      requiredTech: 'e1_cloth',
      isManual: true,
      jobs: 12,
      buildCost: { plank: 10, brick: 6 },
      buildTimeSec: 4.5,
      inputs: { plank: 1, grain: 1 },
      outputs: { goods: 3.0 },
      cyclesPerMonth: 10,
      targetCountByEra: { era1: 1, era2: 3, era3: 5 },
      desc: '生产布匹衣物与日常商品，由配货车队送往商业区。',
    },
    {
      id: 'ws_school',
      name: '市政学校与研究院',
      icon: '🎓',
      category: 'research',
      requiredTech: 'e1_regime',
      isManual: false,
      jobs: 16,
      buildCost: { brick: 18, plank: 14, iron: 6 },
      buildTimeSec: 6.0,
      inputs: {},
      outputs: {},
      researchBonusPerMonth: 2.5,
      targetCountByEra: { era1: 1, era2: 2, era3: 3 },
      desc: '培养学者与工程师，大幅加速现代科技树研发进度。',
    },
    {
      id: 'ws_steel_mill',
      name: '现代炼钢厂',
      icon: '🏭',
      category: 'material',
      requiredTech: 'e2_steel',
      isManual: false,
      jobs: 22,
      buildCost: { brick: 22, iron: 14 },
      buildTimeSec: 6.5,
      inputs: { ore: 3, coal: 2 },
      outputs: { steel: 3.8 },
      cyclesPerMonth: 28,
      targetCountByEra: { era1: 0, era2: 2, era3: 4 },
      desc: '冶炼钢梁与钢轨，供高层建筑、铁路、桥梁与车辆制造。',
    },
    {
      id: 'ws_cement_plant',
      name: '水泥与混凝土搅拌站',
      icon: '🏗',
      category: 'material',
      requiredTech: 'e2_build3',
      isManual: false,
      jobs: 18,
      buildCost: { brick: 20, steel: 10 },
      buildTimeSec: 6.0,
      inputs: { stone: 3, coal: 1 },
      outputs: { concrete: 5.0 },
      cyclesPerMonth: 34,
      targetCountByEra: { era1: 0, era2: 2, era3: 4 },
      desc: '生产钢筋混凝土，支撑现代三级路网与高密度多中心城区。',
    },
    {
      id: 'ws_loco_works',
      name: '蒸汽机车制造厂',
      icon: '🚂',
      category: 'vehicle',
      requiredTech: 'e2_train',
      isManual: false,
      jobs: 20,
      buildCost: { steel: 20, concrete: 16 },
      buildTimeSec: 7.0,
      inputs: { steel: 6, coal: 2 },
      outputs: { locomotive: 1 },
      cyclesPerMonth: 1.5,
      fleetCap: 12,
      fleetKey: 'locomotive',
      targetCountByEra: { era1: 0, era2: 1, era3: 2 },
      desc: '组装货运机车，配合建成的铁轨蓝图投运城际货运列车。',
    },
    {
      id: 'ws_shipyard',
      name: '滨海造船坞',
      icon: '⛵',
      category: 'vehicle',
      requiredTech: 'e1_port',
      isManual: true,
      jobs: 16,
      buildCost: { plank: 18, iron: 8 },
      buildTimeSec: 6.0,
      inputs: { plank: 6, iron: 2 },
      outputs: { ship: 1 },
      cyclesPerMonth: 1.2,
      fleetCap: 10,
      fleetKey: 'ship',
      targetCountByEra: { era1: 1, era2: 1, era3: 2 },
      desc: '建造帆船与现代货轮（仅在港口解锁后投入航线）。',
    },
    {
      id: 'ws_asphalt_refinery',
      name: '石化蒸馏与沥青厂',
      icon: '🛢',
      category: 'material',
      requiredTech: 'e3_oil',
      isManual: false,
      jobs: 20,
      buildCost: { steel: 18, concrete: 20 },
      buildTimeSec: 6.5,
      inputs: { oil: 3, stone: 1 },
      outputs: { asphalt: 5.2, goods: 1.4 },
      cyclesPerMonth: 34,
      targetCountByEra: { era1: 0, era2: 0, era3: 3 },
      desc: '分馏原油产出重油沥青，供旧土路升级与封闭高速公路铺设。',
    },
    {
      id: 'ws_truck_factory',
      name: '重卡与工程车装配厂',
      icon: '🚚',
      category: 'vehicle',
      requiredTech: 'e3_mine2',
      isManual: false,
      jobs: 24,
      buildCost: { steel: 24, concrete: 20, asphalt: 10 },
      buildTimeSec: 7.0,
      inputs: { steel: 3, oil: 2 },
      outputs: { truck: 1 },
      cyclesPerMonth: 5.0,
      fleetCap: 54,
      fleetKey: 'truck',
      targetCountByEra: { era1: 0, era2: 0, era3: 2 },
      desc: '装配现代施工卡车与货运重卡，替代马车大幅提升修路与物流吞吐。',
    },
    {
      id: 'ws_car_factory',
      name: '民用汽车装配厂',
      icon: '🚗',
      category: 'vehicle',
      requiredTech: 'e3_mine2',
      isManual: false,
      jobs: 24,
      buildCost: { steel: 22, concrete: 18, oil: 10 },
      buildTimeSec: 7.0,
      inputs: { steel: 2, oil: 1 },
      outputs: { car: 8 },
      cyclesPerMonth: 12.0,
      fleetCap: 1200,
      fleetKey: 'car',
      targetCountByEra: { era1: 0, era2: 0, era3: 2 },
      desc: '批量装配民用私家车，只有制造完成后才逐步驶上现代道路与高速。',
    },
  ];

  /**
   * 实体建造消耗配比与工期配置（所有道路/城墙/升级/高速/铁路全部走真实消耗与工地建造）
   */
  const CONSTRUCTION_COSTS = {
    medieval_minor:   { costs: { wood: 1.0, stone: 0.5 },  durationSec: 1.0 },
    medieval_arterial:{ costs: { plank: 1.2, stone: 0.8 }, fallback: { wood: 1.6, stone: 0.8 }, durationSec: 1.2 },
    medieval_major:   { costs: { plank: 1.4, brick: 1.0 }, fallback: { wood: 1.8, stone: 1.2 }, durationSec: 1.4 },
    medieval_wall:    { costs: { stone: 2.5, brick: 2.0 }, fallback: { stone: 4.0 }, durationSec: 1.6 },
    modern_minor:     { costs: { concrete: 0.9, plank: 0.4 }, fallback: { stone: 1.0, wood: 0.6 }, durationSec: 0.50 },
    modern_arterial:  { costs: { concrete: 1.2, asphalt: 0.6 }, fallback: { stone: 1.3, wood: 0.8 }, durationSec: 0.60 },
    modern_major:     { costs: { concrete: 1.5, asphalt: 0.9, steel: 0.4 }, fallback: { stone: 1.6, wood: 1.0 }, durationSec: 0.70 },
    asphalt_upgrade:  { costs: { asphalt: 1.4, concrete: 0.8 }, fallback: { brick: 1.6, stone: 1.2 }, durationSec: 0.75 },
    highway_seg:      { costs: { asphalt: 3.5, concrete: 3.5, steel: 1.8 }, durationSec: 1.2 },
    rail_seg:         { costs: { steel: 2.5, plank: 1.2, stone: 1.2 }, durationSec: 1.1 },
  };

  /**
   * 施工车辆与货运车辆的物理通行与容量配置
   * 严格执行：施工车辆不属于道路限行货运车，可在无路土路/荒地以 0.5× 速度直达任意同陆块蓝图工地！
   * 速率均按“1模拟月 ≈ 1.92 物流秒（1×~50× 恒定）”物理标定，确保零作弊也能流畅建城。
   */
  const LOGISTICS_CONFIG = {
    offroadSpeedMultiplier: 0.5,       // 离开已建道路走土路/荒地强制半速（0.5×）
    porterSpeedMps: 240,               // 未手搓马车前的早期徒步搬运工速度（土路 120m/s）
    porterCargo: 22,                   // 徒步搬运工单趟载重
    horseCartSpeedMps: 460,            // 手搓马车速度（已建道路 1.0×，土路 0.5×）
    horseCartCargo: 52,                // 马车单趟载重
    truckSpeedMps: 880,                // 现代卡车速度（已建道路 1.0×，土路 0.5×）
    truckCargo: 135,                   // 卡车单趟载重
    workerWalkSpeedMed: 220,           // 中世纪施工工人步行速度
    workerWalkSpeedMod: 420,           // 现代施工工人步行速度

    // 活跃工地槽位随时代与建成工程基建有机扩张（绝不靠作弊跳过建材！）
    baseActiveSitesMedieval: 20,
    sitesPerWorkshopBonus: 4,          // 每建成 1 座建材工坊/仓库额外增加工地并行能力
    sitesPerSubcenterBonus: 12,        // 每立项 1 座一级/二级副中心增加片区施工队槽位
    maxActiveSitesModern: 96,
    maxActivePortersEarly: 10,         // 无马车时最大徒步搬运队数
  };

  /**
   * 统一科技树节点表（节点 ID 与 `code/js_demo/科技树/data_eras123.js` 严格一致）
   * 底层一切能力解锁严格查 `sim.tech.hasUnlocked(id)`，绝不依赖 T01–T11 或建成段数！
   */
  const TECH_TREE = [
    // ── 时代一：中世纪拓荒 ──
    { id: 'e1_berry',      era: 'era1', col: 0, title: '浆果采集',             costRP: 0,   prereq: [],                                         starter: true,  unlockSummary: '采集小屋（初期基础口粮）' },
    { id: 'e1_build1',     era: 'era1', col: 0, title: '建造技术 I：木制建筑', costRP: 0,   prereq: [],                                         starter: true,  unlockSummary: '低密木屋、3.5m 土路与徒步施工队' },
    { id: 'e1_stone_tool', era: 'era1', col: 0, title: '石制工具与抛光',       costRP: 0,   prereq: [],                                         starter: true,  unlockSummary: '地表拾石/伐木采集起步' },
    { id: 'e1_wood',       era: 'era1', col: 1, title: '伐木与木板',           costRP: 18,  prereq: ['e1_stone_tool'],                          unlockSummary: '伐木营地 + 手工锯木作坊（原木→木板）' },
    { id: 'e1_storage1',   era: 'era1', col: 1, title: '一级存储：仓库与粮仓', costRP: 20,  prereq: ['e1_build1'],                              unlockSummary: '一级/二级固体仓库 + 农田/城市粮仓' },
    { id: 'e1_wheat',      era: 'era1', col: 1, title: '小麦、面粉与面包',     costRP: 22,  prereq: ['e1_stone_tool', 'e1_berry'],              unlockSummary: '小麦农田 + 磨坊面包房（人口口粮增长）' },
    { id: 'e1_mine1',      era: 'era1', col: 2, title: '一级挖掘：采石采矿',   costRP: 26,  prereq: ['e1_stone_tool', 'e1_wood'],               unlockSummary: '矿石/煤炭资源镇 + 近郊资源商道蓝图' },
    { id: 'e1_smelt',      era: 'era1', col: 2, title: '冶炼 I：烧炭与砖窑',   costRP: 28,  prereq: ['e1_wood', 'e1_mine1'],                    unlockSummary: '手工砖窑（石料+原木→石砖）' },
    { id: 'e1_cloth',      era: 'era1', col: 2, title: '手工业：马车与驿站',   costRP: 32,  prereq: ['e1_wood', 'e1_wheat'],                    unlockSummary: '手工马车作坊（手搓马车）+ 日用品作坊' },
    { id: 'e1_build2',     era: 'era1', col: 3, title: '建造 II：石质与城墙',  costRP: 36,  prereq: ['e1_smelt'],                               unlockSummary: '中密石屋、二级主干与非圆闭合石砌城墙' },
    { id: 'e1_smelt2',     era: 'era1', col: 3, title: '冶炼 II：高炉铁器',    costRP: 38,  prereq: ['e1_smelt', 'e1_mine1'],                   unlockSummary: '炼铁高炉（矿石→铁锭），提升工具效率' },
    { id: 'e1_plow',       era: 'era1', col: 3, title: '牛耕与大面积农田',     costRP: 36,  prereq: ['e1_wheat', 'e1_smelt2'],                  unlockSummary: '外围连片农田路网 + 单产×1.65 + 粮仓扩容' },
    { id: 'e1_port',       era: 'era1', col: 4, title: '港口与帆船航海',       costRP: 42,  prereq: ['e1_build2', 'e1_cloth'],                  unlockSummary: '滨海码头蓝图 + 造船坞（手搓帆船）' },
    { id: 'e1_regime',     era: 'era1', col: 4, title: '社会体制（跨入现代）', costRP: 52,  prereq: ['e1_build2', 'e1_smelt2', 'e1_cloth', 'e1_plow'], unlockSummary: '跨入现代城市规划、空地工业区外迁、市政学校' },

    // ── 时代二：蒸汽与电气化 ──
    { id: 'e2_steel',      era: 'era2', col: 5, title: '钢梁冶炼与钢轨',       costRP: 62,  prereq: ['e1_regime', 'e1_smelt2'],                 unlockSummary: '现代炼钢厂 + 远郊矿业/重工资源小镇激活' },
    { id: 'e2_build3',     era: 'era2', col: 5, title: '建造 III：钢筋混凝土', costRP: 68,  prereq: ['e2_steel'],                               unlockSummary: '水泥搅拌站 + 现代卫星镇扩张 + 首批二级副中心' },
    { id: 'e2_storage2',   era: 'era2', col: 5, title: '二级存储：大仓与储罐', costRP: 58,  prereq: ['e1_storage1', 'e2_build3'],               unlockSummary: '一/二级仓库×2.6 + 液体油罐 + 现代筒仓粮库' },
    { id: 'e2_greenhouse', era: 'era2', col: 6, title: '灌溉农田与现代温室',   costRP: 64,  prereq: ['e1_plow', 'e1_regime'],                   unlockSummary: '农田单产×2.6，支撑万人级现代都市人口' },
    { id: 'e2_steam',      era: 'era2', col: 6, title: '蒸汽马达与工程机械',   costRP: 70,  prereq: ['e2_steel'],                               unlockSummary: '施工队效率×1.45，铁路与钢船前置' },
    { id: 'e2_train',      era: 'era2', col: 6, title: '蒸汽火车与铁路网',     costRP: 78,  prereq: ['e2_steam', 'e2_steel'],                   unlockSummary: '城际货运铁路蓝图逐段施工 + 机车制造厂' },
    { id: 'e2_steelship',  era: 'era2', col: 7, title: '铁壳货轮与工业深水港', costRP: 74,  prereq: ['e1_port', 'e2_steam'],                    unlockSummary: '工业深水港(港铁联运) + 蒸汽铁壳货轮航线' },
    { id: 'e2_power1',     era: 'era2', col: 7, title: '火力发电与城市电气化', costRP: 82,  prereq: ['e2_steam', 'e2_build3'],                  unlockSummary: '全厂产能×1.45 + 立项第二一级中心（高新CBD）' },

    // ── 时代三：石化、高速与汽车自动化 ──
    { id: 'e3_oil',        era: 'era3', col: 8, title: '原油开采与石化蒸馏',   costRP: 88,  prereq: ['e2_power1', 'e2_storage2'],               unlockSummary: '石油小镇钻井开采 + 炼油沥青厂（原油→沥青）' },
    { id: 'e3_mine2',      era: 'era3', col: 8, title: '内燃机与现代汽车重卡', costRP: 94,  prereq: ['e3_oil', 'e2_steam'],                     unlockSummary: '重卡/私家车装配厂（投产上路，马车平滑清零）' },
    { id: 'e3_asphalt',    era: 'era3', col: 9, title: '沥青公路与立体高速',   costRP: 100, prereq: ['e3_oil', 'e3_mine2', 'e2_build3'],        unlockSummary: '旧路逐段翻修沥青 + 高速公路与立体立交施工' },
    { id: 'e3_city_recycle', era: 'era3', col: 9, title: '多中心都市协同与补给', costRP: 112, prereq: ['e3_asphalt', 'e3_mine2', 'e2_greenhouse'], unlockSummary: '立项第三一级中心（天府）+ 全网高速合龙 + 食品工业化' },
  ];

  /**
   * 科研产出参数（驱动科技树，与城市规模解耦，绝不死锁）
   */
  const RESEARCH_CONFIG = {
    // OPEN-36 / RL41: 科研绑定星球天（1× = 1现实秒:2星球分，1星球天=12现实分）；初步每项科技 2~3 星球天
    // TODO: 后续随时代提升科研难度并配套增加大学/科研院数量，使总体研发节奏平滑过渡
    // OPEN-39 / RL44: 三时序日历钟 — 1 昼夜 = 1 日历月，前期单科技 = 2.0 个日历月（中后期 2.5/3.0 月）
    calMonthsPerTechByEra: { era1: 2.0, era2: 2.5, era3: 3.0 },
    planetDaysPerTechByEra: { era1: 2.0, era2: 2.5, era3: 3.0 },
    basePioneerRPPerMonth: 5.5,       // 开局拓荒者基础科研速率（兼容保留）
    rpPer1000PopPerMonth: 0.9,        // 市民人口带来的经验积累
    rpPerBuiltWorkshopPerMonth: 0.22, // 每座已建成手工/工业作坊的实践科研产出
    autoResearchDefault: true,        // 默认开启自动顺序研发（玩家可随时关掉改为纯手动点击）
    // 自动科研推荐顺序（平滑贯穿中世纪→蒸汽→石化汽车时代）
    autoOrder: [
      'e1_wood', 'e1_storage1', 'e1_wheat', 'e1_mine1', 'e1_smelt',
      'e1_cloth', 'e1_build2', 'e1_smelt2', 'e1_plow', 'e1_port',
      'e1_regime',
      'e2_steel', 'e2_build3', 'e2_storage2', 'e2_greenhouse', 'e2_steam',
      'e2_train', 'e2_steelship', 'e2_power1',
      'e3_oil', 'e3_mine2', 'e3_asphalt', 'e3_city_recycle',
    ],
  };

  /**
   * 上层观测用时代节点映射（严格只读展示 + 快捷跳转 Debug 用，绝不反向控制底层模拟！）
   */
  // v10.3.0 严格三时代划分：T01-T05 中世纪(仅第一时代科技) | T06-T08 工业时代(仅第二时代科技，土路→水泥路) | T09-T11 现代(仅第三时代科技，原油解锁沥青路)
  const ERA_OBSERVER_MILESTONES = [
    { id: 'T01', code: '01', era: 'medieval',   techEra: 'era1', name: '木构拓荒与徒步搬运',     requiredTechs: ['e1_build1'],                                 desc: '【第一时代·中世纪】初始十字街拓荒，徒步搬运物资，仅限一世代科技。' },
    { id: 'T02', code: '02', era: 'medieval',   techEra: 'era1', name: '伐木锯板与仓储粮仓',     requiredTechs: ['e1_wood', 'e1_storage1'],                    desc: '【第一时代·中世纪】城内疏密分化，解锁锯木作坊与仓库粮仓。' },
    { id: 'T03', code: '03', era: 'medieval',   techEra: 'era1', name: '麦田采矿与手搓马车',     requiredTechs: ['e1_wheat', 'e1_mine1', 'e1_cloth'],          desc: '【第一时代·中世纪】村镇路网连通，马车作坊手搓首批马车。' },
    { id: 'T04', code: '04', era: 'medieval',   techEra: 'era1', name: '石质城墙与牛耕农田',     requiredTechs: ['e1_build2', 'e1_plow'],                      desc: '【第一时代·中世纪】沿疏密轮廓砌筑非圆石墙，外围农田连片。' },
    { id: 'T05', code: '05', era: 'medieval',   techEra: 'era1', name: '高炉炼铁与帆船商港',     requiredTechs: ['e1_smelt2', 'e1_port', 'e1_regime'],         desc: '【第一时代·中世纪】中世纪鼎盛稳态，点亮社会体制准备跨入工业时代。' },
    { id: 'T06', code: '06', era: 'industrial', techEra: 'era2', name: '工业转型与炼钢大仓',     requiredTechs: ['e2_steel', 'e2_storage2'],                   desc: '【第二时代·工业时代】古城保留、工业区外迁，仅限二世代工业科技。' },
    { id: 'T07', code: '07', era: 'industrial', techEra: 'era2', name: '水泥道路升级与蒸汽动力', requiredTechs: ['e2_build3', 'e2_steam'],                     desc: '【第二时代·工业时代】中世纪土路蓝图描边逐段升级为水泥道路，蒸汽机投产。' },
    { id: 'T08', code: '08', era: 'industrial', techEra: 'era2', name: '货运铁路、电力与工业港', requiredTechs: ['e2_train', 'e2_power1', 'e2_steelship'],     desc: '【第二时代·工业时代】卫星工业镇、货运铁路、电网与工业深水港建成，马车平滑减半。' },
    { id: 'T09', code: '09', era: 'modern',     techEra: 'era3', name: '原油石化与内燃机汽车',   requiredTechs: ['e3_oil', 'e3_mine2'],                        desc: '【第三时代·现代】开采原油并点亮内燃机，重卡与小轿车量产上路，马车平滑清零。' },
    { id: 'T10', code: '10', era: 'modern',     techEra: 'era3', name: '沥青高速与双核大都市',   requiredTechs: ['e3_asphalt'],                                desc: '【第三时代·现代】水泥路翻修沥青并开建立体高速公路，汽车重卡驶上高速，双一级中心成型。' },
    { id: 'T11', code: '11', era: 'modern',     techEra: 'era3', name: '三核超大都市与循环经济', requiredTechs: ['e3_city_recycle'],                           desc: '【第三时代·现代】三核大都市全网协同、高速铁路海港合龙。' },
  ];

  global.STELLAR_ECONOMY_CONFIG = {
    version: '10.0.0',
    RESOURCES,
    INITIAL_STOCK,
    INITIAL_FLEET,
    WAREHOUSE_CONFIG,
    POPULATION_FOOD_CONFIG,
    TOWN_GROWTH_CONFIG,
    WORKSHOPS,
    CONSTRUCTION_COSTS,
    LOGISTICS_CONFIG,
    TECH_TREE,
    RESEARCH_CONFIG,
    ERA_OBSERVER_MILESTONES,
  };
})(typeof window !== 'undefined' ? window : globalThis);
