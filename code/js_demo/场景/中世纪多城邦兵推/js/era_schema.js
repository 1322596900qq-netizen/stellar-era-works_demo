// js/era_schema.js
// [DATA LAYER] Era-Extensible Strategic Wargame Schema (Era 1: Medieval Multi-City-State Complete;
// pre-wired ERA_REGISTRY slots for Era 2 Industrial / Era 3 Modern expansion without breaking Sim/View!)
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.WargameEraSchema = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const WORLD_SIZE_M = 3600;
  const WORLD_HALF_M = WORLD_SIZE_M * 0.5;

  // ==================== 1. THREE MEDIEVAL KINGDOMS & 9 CITY-STATE ARCHETYPES ====================
  const KINGDOMS = [
    {
      id: 0,
      key: 'iron_crown',
      name: '铁冠王国',
      shortName: '铁冠',
      motto: '铁锤与麦穗',
      colorHex: '#dc2626',
      colorLight: '#fca5a5',
      colorDark: '#7f1d1d',
      colorRgb: [220, 38, 38],
      sectorAngle: -Math.PI * 0.72, // Northwest highlands
      defaultLaw: 'regular_levy',
      gearLabel: '标准铁甲步阵',
      doctrine: {
        infBonus: 1.08, arcBonus: 0.90, cavBonus: 0.94,
        armorBonus: 0.04, arcRangeBonus: 1.00, armorPierce: 0.0,
        swordProd: 1.25, bowProd: 0.92, horseProd: 0.95, foodProd: 1.00,
        wagonSpeed: 30, wagonCargo: 1050, wagonCount: 3,
      },
      cities: [
        { key: 'ironhearth', name: '铁炉堡',   role: 'capital',  specialty: 'forge',    targetBldgs: 165, basePop: 4200, landmark: 'won_royal_citadel' },
        { key: 'wheatvale',  name: '麦穗谷',   role: 'town',     specialty: 'granary',  targetBldgs: 76,  basePop: 2400, landmark: 'civ_manor_hall' },
        { key: 'wolfpass',   name: '狼牙要塞', role: 'fortress', specialty: 'garrison', targetBldgs: 56,  basePop: 1650, landmark: 'mil_stone_keep' },
      ],
    },
    {
      id: 1,
      key: 'azure_duchy',
      name: '蔚蓝公国',
      shortName: '蔚蓝',
      motto: '精良复合长弓 · 精钢锻甲 · 强盛马车后勤',
      colorHex: '#2563eb',
      colorLight: '#93c5fd',
      colorDark: '#1e3a8a',
      colorRgb: [37, 99, 235],
      sectorAngle: -Math.PI * 0.14, // East / Northeast lakeshore
      defaultLaw: 'regular_levy',
      gearLabel: '⭐ 精良长弓 + 精钢锻甲',
      doctrine: {
        infBonus: 1.38, arcBonus: 1.78, cavBonus: 1.32,
        armorBonus: 0.18, arcRangeBonus: 1.32, armorPierce: 0.24,
        swordProd: 1.42, bowProd: 1.75, horseProd: 1.25, foodProd: 1.28,
        wagonSpeed: 42, wagonCargo: 1600, wagonCount: 5,
      },
      cities: [
        { key: 'mirrorlake', name: '镜湖城',   role: 'capital',  specialty: 'forge',    targetBldgs: 165, basePop: 4450, landmark: 'won_gothic_cathedral' },
        { key: 'longbow',    name: '长弓林镇', role: 'town',     specialty: 'fletcher', targetBldgs: 76,  basePop: 2550, landmark: 'civ_trading_post' },
        { key: 'bluestone',  name: '蓝石关',   role: 'fortress', specialty: 'granary',  targetBldgs: 56,  basePop: 1850, landmark: 'mil_stone_keep' },
      ],
    },
    {
      id: 2,
      key: 'emerald_league',
      name: '翠林联邦',
      shortName: '翠林',
      motto: '疾风与铁骑',
      colorHex: '#16a34a',
      colorLight: '#86efac',
      colorDark: '#14532d',
      colorRgb: [22, 163, 74],
      sectorAngle: Math.PI * 0.52, // South plains & meadows
      defaultLaw: 'regular_levy',
      gearLabel: '原野轻骑游击',
      doctrine: {
        infBonus: 0.88, arcBonus: 0.90, cavBonus: 1.12,
        armorBonus: 0.00, arcRangeBonus: 1.00, armorPierce: 0.0,
        swordProd: 0.92, bowProd: 0.92, horseProd: 1.30, foodProd: 1.22,
        wagonSpeed: 28, wagonCargo: 950, wagonCount: 3,
      },
      cities: [
        { key: 'goldpasture', name: '金牧都',   role: 'capital',  specialty: 'stables',  targetBldgs: 165, basePop: 4050, landmark: 'won_royal_citadel' },
        { key: 'windmill',    name: '风车原镇', role: 'town',     specialty: 'granary',  targetBldgs: 76,  basePop: 2550, landmark: 'civ_parish_church' },
        { key: 'southford',   name: '南渡堡',   role: 'fortress', specialty: 'garrison', targetBldgs: 56,  basePop: 1650, landmark: 'mil_stone_keep' },
      ],
    },
  ];

  // Factory Resource Production Focus Modes (Player controls factory/resource dispatch, NOT tactical micro!)
  const CITY_PROD_MODES = [
    { id: 'balanced',    name: '⚖️ 均衡生产', mult: { food: 1.00, sword: 1.00, bow: 1.00, horse: 1.00 }, desc: '农田、铁匠铺、制弓坊与马厩均衡运转' },
    { id: 'food_focus',  name: '🌾 全力产粮', mult: { food: 1.65, sword: 0.82, bow: 0.82, horse: 0.90 }, desc: '增派农夫抢收麦田，确保前线拉货马车粮草满仓' },
    { id: 'arms_focus',  name: '⚔️ 精钢锻兵', mult: { food: 0.85, sword: 1.72, bow: 0.95, horse: 0.85 }, desc: '矿工与铁匠满负荷锻造铁剑与重甲' },
    { id: 'bow_focus',   name: '🏹 精良长弓', mult: { food: 0.88, sword: 0.90, bow: 1.80, horse: 0.85 }, desc: '制弓工坊全力赶制复合长弓与破甲箭矢' },
    { id: 'horse_focus', name: '🐎 繁育战马', mult: { food: 0.85, sword: 0.88, bow: 0.88, horse: 1.75 }, desc: '扩大牧场马厩，持续供应高速突击骑兵战马' },
  ];

  const TECH_ASYMMETRY_MODES = [
    { id: 'blue_masterwork', label: '🔵 蔚蓝精良弓械优势' },
    { id: 'balanced',        label: '⚖️ 三国装备均衡' },
    { id: 'red_ironclad',    label: '🔴 铁冠精钢重甲优势' },
  ];

  // ==================== 2. HOI4-STYLE CONSCRIPTION LAWS (MANPOWER vs ECONOMY TRADE-OFF) ====================
  const CONSCRIPTION_LAWS = [
    {
      id: 'volunteer_militia',
      name: '志愿民兵',
      short: '志愿 4%',
      ratio: 0.04,
      recruitRateMult: 0.65,
      foodProdMult: 1.14,
      armsProdMult: 1.10,
      moraleBonus: 8,
      stability: 95,
      desc: '极低兵役负担，农田与工坊全力丰产，但可动员兵力极少。',
    },
    {
      id: 'feudal_retinue',
      name: '领主常备',
      short: '常备 9%',
      ratio: 0.09,
      recruitRateMult: 0.90,
      foodProdMult: 1.05,
      armsProdMult: 1.04,
      moraleBonus: 4,
      stability: 88,
      desc: '以骑士扈从与城防卫队为主，经济稳健，适合小规模边境冲突。',
    },
    {
      id: 'regular_levy',
      name: '常规征召',
      short: '常规 16%',
      ratio: 0.16,
      recruitRateMult: 1.15,
      foodProdMult: 0.92,
      armsProdMult: 0.95,
      moraleBonus: 0,
      stability: 78,
      desc: '均衡战时征兵：可拉出数千主力军团，轻度抽调壮丁影响农产。',
    },
    {
      id: 'war_mobilization',
      name: '战时总动员',
      short: '总动员 28%',
      ratio: 0.28,
      recruitRateMult: 1.65,
      foodProdMult: 0.72,
      armsProdMult: 0.80,
      moraleBonus: -6,
      stability: 62,
      desc: '大幅抽走农夫与匠人上战场：暴兵极快，但口粮与军备产出骤降！',
    },
    {
      id: 'scraping_barrel',
      name: '绝境皆兵',
      short: '皆兵 42%',
      ratio: 0.42,
      recruitRateMult: 2.30,
      foodProdMult: 0.50,
      armsProdMult: 0.60,
      moraleBonus: -14,
      stability: 42,
      desc: '榨干最后一滴适龄人口死守城邦：兵力极限膨胀，但极易引发粮荒与厌战！',
    },
  ];

  // ==================== 3. ERA-EXTENSIBLE WAR GOODS & LOGISTICS SCHEMA ====================
  // Era 1 Medieval: food (rations), sword (melee arms), bow (ranged arms & arrows), horse (warhorses)
  // Future Era 2/3 can override this table (e.g. rations / rifles / shells / fuel) with ZERO Sim rewrite!
  const ERA1_WAR_GOODS = {
    food:  { id: 'food',  name: '军粮', icon: '🍞', unit: '担', color: '#f59e0b', isConsumableSupply: true,  desc: '行军与战斗每日消耗，断粮后士气急跌并溃散' },
    sword: { id: 'sword', name: '铁剑', icon: '⚔️', unit: '柄', color: '#cbd5e1', isEquipment: true,        desc: '编组与补充剑盾步兵的核心近战军备' },
    bow:   { id: 'bow',   name: '弓箭', icon: '🏹', unit: '壶', color: '#38bdf8', isEquipment: true,        desc: '编组长弓手与维持远程箭雨弹药消耗' },
    horse: { id: 'horse', name: '战马', icon: '🐎', unit: '匹', color: '#d97706', isEquipment: true,        desc: '编组高速骑兵，决定军团机动、迂回包抄与截粮能力' },
  };

  // ==================== 4. ERA-EXTENSIBLE UNIT ARCHETYPES (1 SOLDIER = 1 POINT) ====================
  // Unit type index directly stored in Uint8Array(MAX_SOLDIERS): 0 = INFANTRY, 1 = ARCHER, 2 = CAVALRY
  const UNIT_TYPE = {
    INFANTRY: 0,
    ARCHER: 1,
    CAVALRY: 2,
  };

  const ERA1_UNIT_ARCHETYPES = [
    {
      type: UNIT_TYPE.INFANTRY,
      key: 'infantry',
      name: '剑盾步兵',
      short: '步',
      icon: '⚔️',
      speed: 13.5,          // m/s base tactical speed
      hp: 115,
      meleeDmg: 15,
      rangedDmg: 0,
      range: 4.5,
      attackPeriod: 0.95,
      armor: 0.24,
      foodPerMin: 0.055,    // rations consumed per soldier per sim-minute
      equipCost: { sword: 1, food: 2 },
      flankBias: 0.0,
      chargeBonus: 1.0,
      raidBonus: 1.0,
      siegeBonus: 1.25,
      dotSize: 1.0,
    },
    {
      type: UNIT_TYPE.ARCHER,
      key: 'archer',
      name: '长弓手',
      short: '弓',
      icon: '🏹',
      speed: 13.2,
      hp: 76,
      meleeDmg: 6.5,
      rangedDmg: 13.5,
      range: 64.0,          // true ranged volley firing!
      attackPeriod: 1.35,
      armor: 0.08,
      foodPerMin: 0.048,
      ammoMax: 24,
      equipCost: { bow: 1, food: 2 },
      flankBias: -0.25,     // stays slightly behind infantry line
      chargeBonus: 0.7,
      raidBonus: 0.8,
      siegeBonus: 1.05,
      dotSize: 0.95,
    },
    {
      type: UNIT_TYPE.CAVALRY,
      key: 'cavalry',
      name: '重装骑兵',
      short: '骑',
      icon: '🐎',
      speed: 27.5,          // >2x infantry speed! Fast flanking & convoy raiding!
      hp: 150,
      meleeDmg: 22,
      rangedDmg: 0,
      range: 6.0,
      attackPeriod: 0.88,
      armor: 0.30,
      foodPerMin: 0.095,    // horse + rider eat more rations!
      equipCost: { sword: 1, horse: 1, food: 3 },
      flankBias: 1.0,       // organically arcs around flanks & chases supply wagons!
      chargeBonus: 1.85,
      raidBonus: 2.6,
      siegeBonus: 0.72,
      dotSize: 1.38,
    },
  ];

  // ==================== 5. ERA REGISTRY (FUTURE ERA 2 / ERA 3 PLUG-IN HOOKS) ====================
  const ERA_REGISTRY = {
    era1_medieval: {
      id: 'era1_medieval',
      label: '第一时代 · 中世纪多城邦兵推',
      goods: ERA1_WAR_GOODS,
      units: ERA1_UNIT_ARCHETYPES,
      conscriptionLaws: CONSCRIPTION_LAWS,
      convoyModel: 'ent_trade_wagon',
      convoySpeed: 22.0,
      convoyCargo: { food: 460, sword: 28, bow: 35 },
      cityBuildingPool: {
        capitalLandmarks: ['won_royal_citadel', 'won_gothic_cathedral', 'civ_manor_hall', 'civ_trading_post'],
        fortressLandmarks: ['mil_stone_keep', 'mil_frontier_outpost'],
        militaryGoods: ['ind_blacksmith', 'live_horse_stable', 'food_hunter_camp', 'log_granary', 'log_wagon_post'],
        civicCore: ['civ_parish_church', 'civ_tavern_inn', 'civ_trading_post', 'civ_monastery_school', 'civ_apothecary'],
        foodEconomy: ['food_farmhouse_barn', 'food_windmill', 'food_bakery_oven', 'food_brewery_malthouse', 'food_butcher_shop'],
        residential: ['res_merchant_house', 'res_stone_manor_villa', 'res_timber_burgage', 'res_thatch_cottage'],
      },
    },
    // Extensible hooks for Era 2 (Riflemen / Artillery / Railroads) & Era 3 (Armor / Mechanized / Air)
    era2_industrial: {
      id: 'era2_industrial',
      label: '第二时代 · 工业线列与铁路（预留接口）',
      extends: 'era1_medieval',
      ready: false,
    },
    era3_modern: {
      id: 'era3_modern',
      label: '第三时代 · 现代机械化合成军（预留接口）',
      extends: 'era1_medieval',
      ready: false,
    },
  };

  // ==================== 6. ARMY TEMPLATES FOR MOUNT & BLADE DRAFTING ====================
  const ARMY_TEMPLATES = [
    { id: 'balanced',  name: '均衡主力军', icon: '⚔️', size: 420, mix: [0.55, 0.27, 0.18], desc: '步弓骑协同推进与攻城' },
    { id: 'cavalry',   name: '铁骑断粮队', icon: '🐎', size: 280, mix: [0.12, 0.13, 0.75], desc: '超高机动，专职迂回包抄与截杀敌方运粮车队' },
    { id: 'siege',     name: '重步攻城军', icon: '🏰', size: 520, mix: [0.68, 0.26, 0.06], desc: '高防剑盾+长弓火力网，攻坚敌方城邦要塞' },
    { id: 'garrison',  name: '长弓守备营', icon: '🏹', size: 320, mix: [0.46, 0.44, 0.10], desc: '密集弓箭齐射扼守山谷与城门要道' },
  ];

  // Reused V2.1 Sculta GLB building footprint specs (strictly +Z front door!)
  const BUILDING_FOOTPRINTS = {
    won_royal_citadel:    { w: 34.4, d: 30.4, scale: 1.0,  isLandmark: true },
    won_gothic_cathedral: { w: 24.0, d: 34.0, scale: 1.0,  isLandmark: true },
    mil_stone_keep:       { w: 16.4, d: 15.4, scale: 1.08, isLandmark: true },
    mil_frontier_outpost: { w: 12.0, d: 11.0, scale: 1.0,  isLandmark: true },
    live_horse_stable:    { w: 14.2, d: 10.6, scale: 1.0 },
    food_hunter_camp:     { w: 10.5, d: 9.0,  scale: 1.0 },
    civ_manor_hall:       { w: 16.0, d: 12.2, scale: 1.0 },
    civ_parish_church:    { w: 14.2, d: 10.4, scale: 1.0 },
    civ_monastery_school: { w: 15.3, d: 12.3, scale: 1.0 },
    civ_trading_post:     { w: 14.0, d: 11.0, scale: 1.0 },
    civ_tavern_inn:       { w: 12.2, d: 10.0, scale: 1.0 },
    civ_apothecary:       { w: 10.0, d: 8.2,  scale: 1.0 },
    log_granary:          { w: 11.0, d: 9.0,  scale: 1.0 },
    log_storehouse:       { w: 14.0, d: 10.2, scale: 1.0 },
    log_wagon_post:       { w: 13.2, d: 10.0, scale: 1.0 },
    ind_blacksmith:       { w: 10.2, d: 8.4,  scale: 1.0 },
    ind_weaver_tailor:    { w: 11.3, d: 9.3,  scale: 1.0 },
    food_farmhouse_barn:  { w: 13.2, d: 10.4, scale: 1.0 },
    food_windmill:        { w: 9.4,  d: 9.4,  scale: 1.0 },
    food_bakery_oven:     { w: 10.2, d: 8.2,  scale: 1.0 },
    food_brewery_malthouse: { w: 12.0, d: 9.2, scale: 1.0 },
    food_butcher_shop:    { w: 10.3, d: 8.5,  scale: 1.0 },
    res_stone_manor_villa:{ w: 14.0, d: 12.0, scale: 1.0 },
    res_merchant_house:   { w: 10.8, d: 9.6,  scale: 1.0 },
    res_timber_burgage:   { w: 10.2, d: 9.0,  scale: 1.0 },
    res_thatch_cottage:   { w: 9.4,  d: 8.2,  scale: 1.0 },
    res_pioneer_tent_hut: { w: 7.4,  d: 6.2,  scale: 1.0 },
  };

  // ==================== 7. V1.1 CIVILIAN ROLES, WALL SPECS, SUPPLY CONSTANTS & TACTICAL STANCES ====================
  const CIVILIAN_ROLES = {
    farmer:     { id: 'farmer',     roleId: 'r05_farmer',     label: '麦田农夫',   good: 'food',  speed: 7.4, shirt: '#d97706', hat: '#e8c85a', pants: '#78350f' },
    miner:      { id: 'miner',      roleId: 'r09_miner1',     label: '铁矿矿工',   good: 'sword', speed: 6.8, shirt: '#64748b', hat: '#475569', pants: '#334155' },
    blacksmith: { id: 'blacksmith', roleId: 'r10_blacksmith', label: '锻铁匠人',   good: 'sword', speed: 6.6, shirt: '#991b1b', hat: '#27272a', pants: '#3f3f46' },
    fletcher:   { id: 'fletcher',   roleId: 'r08_hunter',     label: '制弓猎户',   good: 'bow',   speed: 7.8, shirt: '#15803d', hat: '#166534', pants: '#44403c' },
    herder:     { id: 'herder',     roleId: 'r11_herder',     label: '马厩牧民',   good: 'horse', speed: 8.0, shirt: '#a16207', hat: '#713f12', pants: '#57534e' },
    porter:     { id: 'porter',     roleId: 'r03_porter',     label: '军械搬运工', good: 'food',  speed: 7.5, shirt: '#a8a29e', hat: '#78716c', pants: '#57534e' },
  };

  const WALL_SPECS = {
    capital:  { style: 'stone',   radius: 158, minRadius: 128, height: 10.4, thickness: 4.0, gateWidth: 12.0, gateHp: 1400, maxSlots: 42 },
    fortress: { style: 'stone',   radius: 96,  minRadius: 76,  height: 11.2, thickness: 4.4, gateWidth: 11.0, gateHp: 1650, maxSlots: 36 },
    town:     { style: 'rampart', radius: 112, minRadius: 88,  height: 6.8,  thickness: 3.0, gateWidth: 11.0, gateHp: 820,  maxSlots: 28 },
  };

  const SUPPLY_CONSTANTS = {
    hubLevels: { capital: 1.0, town: 0.96, fortress: 0.94 },
    decayRoad: 0.0085,
    decayPlain: 0.022,
    decayFoothill: 0.052,
    enemyBlockRadiusM: 72,
    goodThreshold: 0.45,
    lowThreshold: 0.14,
  };

  const TACTICAL_STANCE = {
    MARCH:          { id: 'MARCH',          label: '行军纵队', icon: '🚶', color: '#94a3b8' },
    FRONTLINE_HOLD: { id: 'FRONTLINE_HOLD', label: '前线驻防', icon: '🛡️', color: '#22d3ee' },
    FRONTLINE_PUSH: { id: 'FRONTLINE_PUSH', label: '前线推进', icon: '⚔️', color: '#fb923c' },
    DEPLOY:         { id: 'DEPLOY',         label: '展开战线', icon: '📐', color: '#38bdf8' },
    ENGAGE:         { id: 'ENGAGE',         label: '战线迎击', icon: '⚔️', color: '#f97316' },
    FLANK_EXPLOIT:  { id: 'FLANK_EXPLOIT',  label: '两翼迂回', icon: '🐎', color: '#facc15' },
    SIEGE_GATE:     { id: 'SIEGE_GATE',     label: '攻打城门', icon: '🪨', color: '#ef4444' },
    STREET_ASSAULT: { id: 'STREET_ASSAULT', label: '巷战夺街', icon: '🏰', color: '#dc2626' },
    RETREAT:        { id: 'RETREAT',        label: '有序撤退', icon: '🏳️', color: '#a855f7' },
  };

  return {
    WORLD_SIZE_M,
    WORLD_HALF_M,
    KINGDOMS,
    CITY_PROD_MODES,
    TECH_ASYMMETRY_MODES,
    CONSCRIPTION_LAWS,
    UNIT_TYPE,
    ERA1_WAR_GOODS,
    ERA1_UNIT_ARCHETYPES,
    ERA_REGISTRY,
    ARMY_TEMPLATES,
    BUILDING_FOOTPRINTS,
    CIVILIAN_ROLES,
    WALL_SPECS,
    SUPPLY_CONSTANTS,
    TACTICAL_STANCE,
    ASSET_BASE_URL: '../中世纪',
    getActiveEra: (eraId) => ERA_REGISTRY[eraId || 'era1_medieval'] || ERA_REGISTRY.era1_medieval,
    getConscriptionLaw: (id) => CONSCRIPTION_LAWS.find((l) => l.id === id) || CONSCRIPTION_LAWS[2],
    getCityProdMode: (id) => CITY_PROD_MODES.find((m) => m.id === id) || CITY_PROD_MODES[0],
  };
});
