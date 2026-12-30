// js/config_medieval.js
// Foundation-Style Medieval Self-Developing Town Configuration:
//  - Differentiated building cost recipes (ZERO instant spawns!)
//  - Hard-coded Foundation profession chains (Builder, Woodcutter, Forester, Forager, Farmer, Transporter, Wagoner, Tavern Keeper, etc.)
//  - Exact mapping to verified existing Sculta LOD0-LOD2 GLB assets in ../中世纪/models/
(function (global) {
  'use strict';

  const RESOURCES = {
    log:       { id: 'log',       name: '原木',   icon: '🌳', color: 0x8a5b32, propModel: 'res_e1_wood' },
    plank:     { id: 'plank',     name: '木板',   icon: '🧱', color: 0xd2a467, propModel: 'res_e1_plank' },
    stone:     { id: 'stone',     name: '原石',   icon: '⛰️', color: 0x868c92, propModel: 'res_e1_stone' },
    flagstone: { id: 'flagstone', name: '石板',   icon: '⬜', color: 0xd2cdc0, propModel: 'res_e1_stone' },
    berry:     { id: 'berry',     name: '浆果',   icon: '🍇', color: 0xb91c48, propModel: 'res_e1_wheat' },
    wheat:     { id: 'wheat',     name: '小麦',   icon: '🌾', color: 0xdfb844, propModel: 'res_e1_wheat' },
    flour:     { id: 'flour',     name: '面粉',   icon: '🥣', color: 0xf4ecd8, propModel: 'res_e1_flour_bread' },
    bread:     { id: 'bread',     name: '面包',   icon: '🍞', color: 0xd98a36, propModel: 'res_e1_flour_bread' },
    ale:       { id: 'ale',       name: '麦芽酒', icon: '🍺', color: 0xd97706, propModel: 'res_e1_flour_bread' },
    tool:      { id: 'tool',      name: '工具',   icon: '⚒️', color: 0x64748b, propModel: 'res_e1_iron_tool' },
    gold:      { id: 'gold',      name: '金币',   icon: '💰', color: 0xfacc15, propModel: 'res_e1_gold_bar' },
  };

  // All 11 Foundation medieval professions mapped to real 城镇人物v3.0 RoleCatalog IDs!
  const PROFESSIONS = {
    builder:       { id: 'builder',       label: '建造/铺路工', icon: '🔨', roleId: 'r02_carpenter',  speed: 4.8 },
    woodcutter:    { id: 'woodcutter',    label: '伐木工/锯木', icon: '🪓', roleId: 'r04_lumberjack', speed: 4.4 },
    forester:      { id: 'forester',      label: '护林人',     icon: '🌱', roleId: 'r01_gatherer',   speed: 4.5 },
    forager:       { id: 'forager',       label: '浆果采集工', icon: '🍇', roleId: 'r01_gatherer',   speed: 4.6 },
    farmer:        { id: 'farmer',        label: '麦田农夫',   icon: '🌾', roleId: 'r05_farmer',     speed: 4.2 },
    transporter:   { id: 'transporter',   label: '货栈搬运工', icon: '📦', roleId: 'r03_porter',     speed: 4.7 },
    wagoner:       { id: 'wagoner',       label: '马车运输工', icon: '🛒', roleId: 'r03_porter',     speed: 6.4 },
    tavern_keeper: { id: 'tavern_keeper', label: '调酒师',     icon: '🍺', roleId: 'r06_baker',      speed: 4.1 },
    artisan:       { id: 'artisan',       label: '磨坊/面包/铁匠', icon: '🔥', roleId: 'r10_blacksmith', speed: 4.2 },
    stonecutter:   { id: 'stonecutter',   label: '采石矿工',   icon: '⛏️', roleId: 'r09_miner1',     speed: 4.1 },
    stonemason:    { id: 'stonemason',    label: '石匠(加工石板)', icon: '⬜', roleId: 'r10_blacksmith', speed: 4.2 },
  };

  // Verified 1:1 with ../中世纪/data/manifest_medieval_era1.json!
  // Every building MUST be built from Blueprint -> Delivered Materials -> Gradual Construction -> Built!
  // Tier-1 bootstrap gatherers/sawmill/quarry/forester require ONLY raw logs (zero economic deadlock, just like Foundation!).
  const BUILDINGS = {
    ind_builders_guild: {
      id: 'ind_builders_guild', name: '建造公会', category: 'civic',
      footprint: [11.2, 9.2], radius: 7.4,
      cost: { log: 6 }, buildTime: 8,
      jobs: { builder: 4 }, housing: 0, happinessBonus: 2,
      zone: 'core', priority: 100,
    },
    res_logging_camp: {
      id: 'res_logging_camp', name: '森林伐木营地', category: 'forestry',
      footprint: [11.0, 9.0], radius: 7.2,
      cost: { log: 5 }, buildTime: 8,
      jobs: { woodcutter: 3 }, housing: 0, produces: 'log',
      zone: 'forest', priority: 95,
    },
    res_forester_lodge: {
      id: 'res_forester_lodge', name: '护林人育苗小屋', category: 'forestry',
      footprint: [9.4, 8.2], radius: 6.4,
      cost: { log: 5 }, buildTime: 8,
      jobs: { forester: 3 }, housing: 0, replantsForest: true,
      zone: 'forest', priority: 92,
    },
    res_sawmill: {
      id: 'res_sawmill', name: '水力锯木厂', category: 'industry',
      footprint: [12.2, 9.0], radius: 7.5,
      cost: { log: 6 }, buildTime: 10,
      jobs: { woodcutter: 3 }, housing: 0,
      recipe: { in: { log: 2 }, out: { plank: 4 }, workSec: 4.5 },
      zone: 'forest', priority: 90,
    },
    food_forager_hut: {
      id: 'food_forager_hut', name: '浆果采集小屋', category: 'food',
      footprint: [7.6, 6.6], radius: 5.5,
      cost: { log: 4 }, buildTime: 7,
      jobs: { forager: 3 }, housing: 0, produces: 'berry',
      zone: 'berry', priority: 94,
    },
    log_storehouse: {
      id: 'log_storehouse', name: '综合货栈仓库', category: 'logistics',
      footprint: [14.0, 10.2], radius: 8.6,
      cost: { log: 6, plank: 4, stone: 2 }, buildTime: 12,
      jobs: { transporter: 3 }, housing: 0, storageAdd: 120, isStockpile: true,
      zone: 'core', priority: 91,
    },
    log_granary: {
      id: 'log_granary', name: '防潮木质粮仓', category: 'logistics',
      footprint: [11.0, 9.0], radius: 7.0,
      cost: { log: 6, plank: 5, stone: 3 }, buildTime: 11,
      jobs: { transporter: 2 }, housing: 0, storageAdd: 100, isGranary: true,
      zone: 'farm', priority: 78,
    },
    log_wagon_post: {
      id: 'log_wagon_post', name: '车马驿站与牛车行', category: 'logistics',
      footprint: [13.2, 10.0], radius: 8.2,
      cost: { log: 6, plank: 6, stone: 4 }, buildTime: 13,
      jobs: { wagoner: 2 }, housing: 0, wagonCap: 2,
      zone: 'core', priority: 84,
    },
    res_shaft_mine: {
      id: 'res_shaft_mine', name: '露天采石矿场', category: 'resource',
      footprint: [13.0, 10.0], radius: 8.2,
      cost: { log: 5 }, buildTime: 8,
      jobs: { stonecutter: 3 }, housing: 0, produces: 'stone',
      zone: 'quarry', priority: 89,
    },
    res_stonecutter_camp: {
      id: 'res_stonecutter_camp', name: '石匠小屋(加工石板)', category: 'industry',
      footprint: [11.2, 9.0], radius: 7.2,
      cost: { log: 6, stone: 4 }, buildTime: 10,
      jobs: { stonemason: 3 }, housing: 0,
      recipe: { in: { stone: 2 }, out: { flagstone: 3 }, workSec: 4.2 },
      zone: 'quarry', priority: 87,
    },
    food_village_well: {
      id: 'food_village_well', name: '村口木顶石水井', category: 'civic',
      footprint: [4.5, 4.5], radius: 3.6,
      cost: { log: 2, stone: 3 }, buildTime: 7,
      jobs: {}, housing: 0, happinessBonus: 6,
      zone: 'core', priority: 84,
    },
    res_pioneer_tent_hut: {
      id: 'res_pioneer_tent_hut', name: '拓荒木棚民居', category: 'residential',
      footprint: [7.4, 6.2], radius: 5.4,
      cost: { log: 4 }, buildTime: 8,
      jobs: {}, housing: 4, happinessBonus: 1,
      zone: 'residential', priority: 88,
    },
    res_thatch_cottage: {
      id: 'res_thatch_cottage', name: '茅草木屋民居', category: 'residential',
      footprint: [9.4, 8.2], radius: 6.5,
      cost: { log: 5, plank: 4 }, buildTime: 11,
      jobs: {}, housing: 6, happinessBonus: 2,
      zone: 'residential', priority: 74,
    },
    res_timber_burgage: {
      id: 'res_timber_burgage', name: '半木构瓦顶镇屋', category: 'residential',
      footprint: [10.2, 9.0], radius: 7.0,
      cost: { log: 5, plank: 8, stone: 5 }, buildTime: 16,
      jobs: {}, housing: 9, happinessBonus: 4,
      zone: 'residential', priority: 60,
    },
    res_merchant_house: {
      id: 'res_merchant_house', name: '三层富商石木大宅', category: 'residential',
      footprint: [10.8, 9.6], radius: 7.4,
      cost: { log: 6, plank: 10, stone: 8, tool: 1 }, buildTime: 20,
      jobs: {}, housing: 12, happinessBonus: 6,
      zone: 'residential', priority: 50,
    },
    food_farmhouse_barn: {
      id: 'food_farmhouse_barn', name: '农庄谷仓与麦田', category: 'food',
      footprint: [13.2, 10.4], radius: 8.6,
      cost: { log: 7, plank: 5, stone: 3 }, buildTime: 13,
      jobs: { farmer: 3 }, housing: 0, produces: 'wheat', hasWheatField: true,
      zone: 'farm', priority: 80,
    },
    food_windmill: {
      id: 'food_windmill', name: '柱式风车磨坊', category: 'food',
      footprint: [9.4, 9.4], radius: 6.8,
      cost: { log: 5, plank: 10, stone: 8, tool: 1 }, buildTime: 18,
      jobs: { artisan: 2 }, housing: 0,
      recipe: { in: { wheat: 2 }, out: { flour: 3 }, workSec: 6.0 },
      zone: 'farm', priority: 72,
    },
    food_bakery_oven: {
      id: 'food_bakery_oven', name: '石窑烘焙面包房', category: 'food',
      footprint: [10.2, 8.2], radius: 6.8,
      cost: { log: 4, plank: 7, stone: 8, tool: 1 }, buildTime: 16,
      jobs: { artisan: 2 }, housing: 0,
      recipe: { in: { flour: 2 }, out: { bread: 4 }, workSec: 5.5 },
      zone: 'core', priority: 70,
    },
    food_brewery_malthouse: {
      id: 'food_brewery_malthouse', name: '麦芽烘烤酿酒坊', category: 'food',
      footprint: [12.0, 9.2], radius: 7.6,
      cost: { log: 6, plank: 8, stone: 6, tool: 1 }, buildTime: 17,
      jobs: { artisan: 2 }, housing: 0,
      recipe: { in: { wheat: 2 }, out: { ale: 3 }, workSec: 6.5 },
      zone: 'core', priority: 68,
    },
    civ_tavern_inn: {
      id: 'civ_tavern_inn', name: '中世纪酒馆与旅店', category: 'civic',
      footprint: [12.2, 10.0], radius: 8.0,
      cost: { log: 7, plank: 10, stone: 9, tool: 2 }, buildTime: 20,
      jobs: { tavern_keeper: 2 }, housing: 0, happinessBonus: 14, isTavern: true,
      zone: 'core', priority: 67,
    },
    civ_trading_post: {
      id: 'civ_trading_post', name: '集市货栈贸易站', category: 'civic',
      footprint: [14.0, 11.0], radius: 8.8,
      cost: { log: 8, plank: 10, stone: 8, tool: 1 }, buildTime: 18,
      jobs: { transporter: 2 }, housing: 0, happinessBonus: 5, isMarket: true,
      zone: 'core', priority: 65,
    },
    ind_blacksmith: {
      id: 'ind_blacksmith', name: '铁匠锻造坊', category: 'industry',
      footprint: [10.2, 8.4], radius: 6.8,
      cost: { log: 5, plank: 5, stone: 8 }, buildTime: 15,
      jobs: { artisan: 2 }, housing: 0,
      recipe: { in: { log: 2, stone: 1 }, out: { tool: 2 }, workSec: 8.0 },
      zone: 'quarry', priority: 73,
    },
    civ_parish_church: {
      id: 'civ_parish_church', name: '乡间石砌教堂', category: 'civic',
      footprint: [14.2, 10.4], radius: 9.0,
      cost: { log: 8, plank: 12, stone: 16, tool: 3 }, buildTime: 26,
      jobs: {}, housing: 0, happinessBonus: 15,
      zone: 'core', priority: 55,
    },
    civ_manor_hall: {
      id: 'civ_manor_hall', name: '领主庄园市政厅', category: 'civic',
      footprint: [16.0, 12.2], radius: 10.0,
      cost: { log: 10, plank: 14, stone: 18, tool: 4 }, buildTime: 28,
      jobs: {}, housing: 4, happinessBonus: 16,
      zone: 'core', priority: 48,
    },
    res_stone_manor_villa: {
      id: 'res_stone_manor_villa', name: '乡绅石砌双翼宅邸', category: 'residential',
      footprint: [14.0, 12.0], radius: 8.6,
      cost: { log: 6, plank: 12, stone: 12, tool: 2 }, buildTime: 22,
      jobs: {}, housing: 14, happinessBonus: 7,
      zone: 'residential', priority: 46, poolCap: 900,
    },
    food_butcher_shop: {
      id: 'food_butcher_shop', name: '屠夫肉铺与熏肉房', category: 'food',
      footprint: [10.35, 8.55], radius: 6.8,
      cost: { log: 5, plank: 6, stone: 4 }, buildTime: 14,
      jobs: { artisan: 2 }, housing: 2, happinessBonus: 4,
      zone: 'core', priority: 64, poolCap: 160,
    },
    ind_weaver_tailor: {
      id: 'ind_weaver_tailor', name: '织布裁缝工坊', category: 'industry',
      footprint: [11.35, 9.35], radius: 7.2,
      cost: { log: 5, plank: 7, stone: 5 }, buildTime: 15,
      jobs: { artisan: 2 }, housing: 2, happinessBonus: 4,
      zone: 'core', priority: 62, poolCap: 160,
    },
    civ_apothecary: {
      id: 'civ_apothecary', name: '草药医馆与疗养屋', category: 'civic',
      footprint: [10.0, 8.2], radius: 6.6,
      cost: { log: 5, plank: 6, stone: 6 }, buildTime: 16,
      jobs: {}, housing: 2, happinessBonus: 8,
      zone: 'core', priority: 58, poolCap: 120,
    },
    civ_monastery_school: {
      id: 'civ_monastery_school', name: '修道院学堂', category: 'civic',
      footprint: [15.35, 12.35], radius: 9.4,
      cost: { log: 8, plank: 12, stone: 14, tool: 2 }, buildTime: 24,
      jobs: {}, housing: 4, happinessBonus: 12,
      zone: 'core', priority: 52, poolCap: 64,
    },
    // ==================== PLAYER LARGE INTERVENTION LANDMARKS (Trigger Organic Local Rebake!) ====================
    mil_stone_keep: {
      id: 'mil_stone_keep', name: '石砌城堡主堡', category: 'landmark',
      footprint: [16.35, 15.35], radius: 11.2,
      cost: { log: 12, plank: 12, stone: 24, tool: 4 }, buildTime: 22,
      jobs: {}, housing: 10, happinessBonus: 18,
      zone: 'landmark', priority: 40, isPlayerLandmark: true, rebakeRadius: 150, poolCap: 24,
    },
    won_gothic_cathedral: {
      id: 'won_gothic_cathedral', name: '帝国哥特大教堂', category: 'landmark',
      footprint: [24.0, 34.0], radius: 20.5,
      cost: { log: 16, plank: 20, stone: 36, tool: 6 }, buildTime: 28,
      jobs: {}, housing: 8, happinessBonus: 26,
      zone: 'landmark', priority: 35, isPlayerLandmark: true, rebakeRadius: 175, poolCap: 16,
    },
    won_royal_citadel: {
      id: 'won_royal_citadel', name: '领主皇家城堡', category: 'landmark',
      footprint: [34.35, 30.35], radius: 22.8,
      cost: { log: 20, plank: 24, stone: 42, tool: 8 }, buildTime: 30,
      jobs: {}, housing: 16, happinessBonus: 28,
      zone: 'landmark', priority: 30, isPlayerLandmark: true, rebakeRadius: 185, poolCap: 16,
    },
  };

  // Every verified Sculta Era-1 GLB has its front door / shop awning / portal / barbican facing local +Z!
  // Also enlarge GPU InstancedMesh capacities for dense Stage-3 old town (1,000–2,800+ buildings @ 60fps).
  const DENSE_POOL_CAPS = {
    res_pioneer_tent_hut: 420,
    res_thatch_cottage: 1800,
    res_timber_burgage: 2800,
    res_merchant_house: 2000,
    res_stone_manor_villa: 900,
    food_bakery_oven: 260,
    food_butcher_shop: 240,
    food_brewery_malthouse: 220,
    food_farmhouse_barn: 280,
    food_windmill: 120,
    food_village_well: 180,
    food_forager_hut: 140,
    ind_blacksmith: 240,
    ind_weaver_tailor: 240,
    ind_builders_guild: 140,
    res_stonecutter_camp: 240,
    res_shaft_mine: 120,
    res_sawmill: 140,
    res_logging_camp: 160,
    res_forester_lodge: 140,
    civ_apothecary: 200,
    civ_tavern_inn: 220,
    civ_trading_post: 240,
    civ_parish_church: 120,
    civ_manor_hall: 80,
    log_storehouse: 220,
    log_granary: 200,
    log_wagon_post: 180,
  };
  for (const [id, b] of Object.entries(BUILDINGS)) {
    b.doorLocalDir = [0, 1]; // Verified local +Z = front door / gate!
    if (!b.poolCap) b.poolCap = DENSE_POOL_CAPS[id] || 96;
  }

  // Player-placeable large landmark blueprints (clicking terrain triggers real-time local skeleton rebake!)
  const PLAYER_LANDMARK_TOOLS = [
    {
      toolId: 'won_royal_citadel',
      typeId: 'won_royal_citadel',
      icon: '🏰',
      label: '领主城堡',
      w: 34.4,
      d: 30.4,
      scale: 1.0,
      rebakeRadius: 185,
      desc: '宏伟皇家城堡要塞（34×30m，触发周边185m暗线有机重算）',
    },
    {
      toolId: 'won_gothic_cathedral',
      typeId: 'won_gothic_cathedral',
      icon: '⛪',
      label: '帝国大教堂',
      w: 24.0,
      d: 34.0,
      scale: 1.0,
      rebakeRadius: 175,
      desc: '哥特双塔大教堂（24×34m，正门三联拱门直通主街广场）',
    },
    {
      toolId: 'grand_market',
      typeId: 'civ_trading_post',
      icon: '🏛️',
      label: '皇家大集市',
      w: 22.8,
      d: 18.2,
      scale: 1.58,
      rebakeRadius: 155,
      desc: '大型石柱集市交易大厅（23×18m，沿街重排商业街墙）',
    },
    {
      toolId: 'mil_stone_keep',
      typeId: 'mil_stone_keep',
      icon: '🛡️',
      label: '石砌主堡',
      w: 18.0,
      d: 17.0,
      scale: 1.1,
      rebakeRadius: 150,
      desc: '领主石砌城堡主堡（18×17m，轻度局部绕行重算）',
    },
  ];

  // Extra non-building GLBs we load via the same 3-tier LOD0-LOD2 loader!
  const EXTRA_GLBS = [
    'ent_oxcart_barrow',
    'ent_trade_wagon',
    'ent_ore_quarry_nodes',
  ];

  const RESOURCE_GLBS = [
    'res_e1_wood',
    'res_e1_plank',
    'res_e1_stone',
    'res_e1_wheat',
    'res_e1_flour_bread',
    'res_e1_iron_tool',
    'res_e1_gold_bar',
  ];

  // Strict LOD threshold configuration
  const LOD_CONFIG = {
    // 6-Tier Tree LOD0..LOD5 (matching mega_grassland_20km.js & tree_js_engine.js)
    treeTiers: [
      { lod: 0, label: 'LOD0', startDist: 0,    jumpAlt: 44,   range: '0–80m' },
      { lod: 1, label: 'LOD1', startDist: 80,   jumpAlt: 96,   range: '80–180m' },
      { lod: 2, label: 'LOD2', startDist: 180,  jumpAlt: 205,  range: '180–360m' },
      { lod: 3, label: 'LOD3', startDist: 360,  jumpAlt: 410,  range: '360–750m' },
      { lod: 4, label: 'LOD4', startDist: 750,  jumpAlt: 820,  range: '750–1800m' },
      { lod: 5, label: 'LOD5', startDist: 1800, jumpAlt: 1920, range: '≥1800m' },
    ],
    // 3-Tier Building LOD0..LOD2
    bldgTiers: [
      { lod: 0, label: 'LOD0', startDist: 0,   jumpAlt: 52,  range: '0–160m' },
      { lod: 1, label: 'LOD1', startDist: 160, jumpAlt: 220, range: '160–420m' },
      { lod: 2, label: 'LOD2', startDist: 420, jumpAlt: 520, range: '≥420m' },
    ],
    // 3-Tier Character LOD0..LOD2 (matching 人物LOD与五千人上限 doc)
    charTiers: [
      { lod: 0, label: 'LOD0', desc: '完整6件5关节动画', startDist: 0,   range: '0–95m' },
      { lod: 1, label: 'LOD1', desc: '去骨骼合批降频体', startDist: 95,  range: '95–260m' },
      { lod: 2, label: 'LOD2', desc: '全图1DC远景代理',  startDist: 260, range: '≥260m' },
    ],
  };

  global.MedievalTownConfig = {
    RESOURCES,
    PROFESSIONS,
    BUILDINGS,
    PLAYER_LANDMARK_TOOLS,
    EXTRA_GLBS,
    RESOURCE_GLBS,
    LOD_CONFIG,
    ASSET_BASE_URL: '../中世纪',
  };
})(window);
