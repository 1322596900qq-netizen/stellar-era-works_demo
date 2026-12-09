/**
 * @file js/icons_and_goods.js
 * @description 1:1 对齐 code/js_demo/科技树/icons.js 与 工业流水线v2.0/core/era_recipes.js 的全量 48 种物资与 31 条产业链（Era1:9, Era2:10, Era3:12）。
 * 包含维多利亚 3 有界价格（±60%）基础价格表与高密度 PCB 2D 平面建筑/物资精灵绘制器。
 */
(function () {
  const TECH_SVGS = {
    wood: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 3L5 12h4l-3 6h12l-3-6h4L12 3zM12 18v4"/></svg>`,
    charcoal: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 3c3 4 5 6.5 5 10a5 5 0 0 1-10 0c0-3.5 2-6 5-10z"/><path d="M5 20h14"/></svg>`,
    brick: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 10h18M3 15h18M10 5v5M15 10v5M9 15v4"/></svg>`,
    wheat: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 21V5M12 8l-4-2M12 8l4-2M12 12l-4-2M12 12l4-2M12 16l-4-2M12 16l4-2"/></svg>`,
    rice: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 18h16M7 18c0-5 2-9 5-12M12 18c0-4 2-8 5-10M17 18c0-3 1-5 3-7"/></svg>`,
    livestock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="5" y="9" width="12" height="7" rx="2"/><path d="M17 10l3-2v4l-3 1M7 16v4M15 16v4M5 11l-2 2"/></svg>`,
    cloth: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M6 4l4 2h4l4-2 3 4-3 2v10H6V10L3 8l3-4z"/></svg>`,
    pickaxe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 7c4-3 10-3 15 1M12 6l-7 14"/></svg>`,
    smelt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M6 20h12l-2-10H8L6 20z"/><path d="M9 10V6c0-1.5 1.5-3 3-3s3 1.5 3 3v4"/><path d="M10 15h4"/></svg>`,
    gold: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polygon points="4 18 7 12 17 12 20 18"/><polygon points="8 12 10 7 14 7 16 12"/></svg>`,
    glass: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M12 4v16M4 12h16M7 7l2 2"/></svg>`,
    sail: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 3v14M12 4l7 11H12M4 18h16l-2 3H6l-2-3z"/></svg>`,
    coal: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polygon points="5 17 8 7 16 6 20 13 15 19"/></svg>`,
    sulfur: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polygon points="12 3 19 9 16 19 8 19 5 9"/><path d="M12 8v6M9 11h6"/></svg>`,
    gunpowder: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="10" cy="14" r="6"/><path d="M14.5 9.5L18 6M19 4l1 1M20 8h2M16 3v2"/></svg>`,
    copper: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/><path d="M19 12h3M2 12h3"/></svg>`,
    steel: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 6h16M4 18h16M12 6v12M8 6v12M16 6v12"/></svg>`,
    concrete: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M8 7h2M14 7h2M8 11h2M14 11h2M8 15h2M14 15h2M11 21v-3h2v3"/></svg>`,
    steam: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="13" r="6"/><circle cx="12" cy="13" r="2"/><path d="M9 4c0 2 2 2 2 4M14 3c0 2 2 2 2 4"/></svg>`,
    boiler: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="5" y="7" width="14" height="12" rx="3"/><path d="M9 7V4h6v3M9 13h6M12 10v6"/></svg>`,
    train: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="4" y="7" width="15" height="9" rx="2"/><path d="M15 7V4h3v3M4 19h16"/><circle cx="8" cy="17.5" r="1.5"/><circle cx="15" cy="17.5" r="1.5"/></svg>`,
    power: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2"/></svg>`,
    bulb: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.7.5 1 1.3 1 2.1h5c0-.8.3-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>`,
    steelship: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M2 16l3 4h14l3-4H2zM5 16V10h10v6M8 10V7h3v3M13 10V8h2v2"/></svg>`,
    oil: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 3C8 9 6 12 6 15a6 6 0 0 0 12 0c0-3-2-6-6-12z"/></svg>`,
    distill: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="8" y="3" width="8" height="18" rx="2"/><path d="M8 8h8M8 13h8M16 7h4M16 12h4M4 16h4"/></svg>`,
    road: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M6 20L9 4M18 20L15 4M12 6v3M12 12v3M12 18v2"/></svg>`,
    rubber: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/></svg>`,
    conveyor: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="13" width="18" height="6" rx="3"/><circle cx="7" cy="16" r="1.2" fill="currentColor"/><circle cx="12" cy="16" r="1.2" fill="currentColor"/><circle cx="17" cy="16" r="1.2" fill="currentColor"/><rect x="7" y="6" width="6" height="6" rx="1"/></svg>`,
    tnt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="5" y="7" width="14" height="12" rx="1.5"/><path d="M9 7v12M15 7v12M12 7V4l3-1"/></svg>`,
    hospital: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 8v8M8 12h8"/></svg>`,
    chip: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>`,
    solar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="8" width="18" height="10" rx="1"/><path d="M9 8v10M15 8v10M3 13h18M12 18v3M8 21h8"/></svg>`,
    engine: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="5" y="7" width="14" height="10" rx="2"/><path d="M9 4h6M12 4v3M3 10v4M21 10v4M9 12h6"/></svg>`,
    plane: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg>`,
    rocket: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 2c3.5 3 5 7 5 12H7c0-5 1.5-9 5-12z"/><path d="M7 12l-3 4h3M17 12l3 4h-3M10 17l2 4 2-4"/><circle cx="12" cy="9" r="1.5"/></svg>`,
    nuclear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="2.2"/><path d="M12 10L8.5 4a8 8 0 0 1 7 0L12 10zM10.3 13L3.5 13a8 8 0 0 0 3.5 6.1L10.3 13zM13.7 13l3.3 6.1a8 8 0 0 0 3.5-6.1h-6.8z"/></svg>`,
    warehouse: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 9l9-5 9 5v11H3V9z"/><rect x="7" y="13" width="4" height="4"/><rect x="13" y="13" width="4" height="4"/></svg>`,
    port: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="6" r="2"/><path d="M12 8v12M5 13a7 7 0 0 0 14 0M8 10h8"/></svg>`
  };

  const PRICE_SPREAD = 0.60; // 维多利亚 3 风格严格 ±60% 上下区间

  // 1:1 完整保留 era_recipes.js 全部 46 种商品 + 31 条产业链的配方与基础价格表
  const GOODS = [
    // === 基础原料 (14种，四岛均有分布，丰度不同) ===
    { id: 'wood',        name: '原木',       tier: 'raw', tierLabel: '基础原料', era: 1, basePrice: 16,  color: '#a16207', icon: 'wood',     buildingName: '森林伐木场', inputs: {}, outputRate: 2.2 },
    { id: 'clay',        name: '粘土',       tier: 'raw', tierLabel: '基础原料', era: 1, basePrice: 15,  color: '#b45309', icon: 'brick',    buildingName: '粘土挖土坑', inputs: {}, outputRate: 2.2 },
    { id: 'stone',       name: '石材',       tier: 'raw', tierLabel: '基础原料', era: 1, basePrice: 16,  color: '#94a3b8', icon: 'concrete', buildingName: '碎石采石场', inputs: {}, outputRate: 2.2 },
    { id: 'sand',        name: '石英砂',     tier: 'raw', tierLabel: '基础原料', era: 1, basePrice: 18,  color: '#fde047', icon: 'glass',    buildingName: '石英砂场',   inputs: {}, outputRate: 2.0 },
    { id: 'wheat',       name: '小麦',       tier: 'raw', tierLabel: '基础原料', era: 1, basePrice: 18,  color: '#eab308', icon: 'wheat',    buildingName: '牛耕小麦田', inputs: {}, outputRate: 2.4 },
    { id: 'wool',        name: '羊毛',       tier: 'raw', tierLabel: '基础原料', era: 1, basePrice: 20,  color: '#f8fafc', icon: 'livestock',buildingName: '河谷畜牧场', inputs: {}, outputRate: 2.0 },
    { id: 'iron_ore',    name: '铁矿石',     tier: 'raw', tierLabel: '基础原料', era: 1, basePrice: 26,  color: '#c2410c', icon: 'pickaxe',  buildingName: '铁矿采场',   inputs: {}, outputRate: 2.2 },
    { id: 'gold_ore',    name: '金矿石',     tier: 'raw', tierLabel: '基础原料', era: 1, basePrice: 55,  color: '#ca8a04', icon: 'gold',     buildingName: '山脉金矿',   inputs: {}, outputRate: 1.2 },
    { id: 'coal',        name: '原煤',       tier: 'raw', tierLabel: '基础原料', era: 1, basePrice: 24,  color: '#64748b', icon: 'coal',     buildingName: '深井煤矿',   inputs: {}, outputRate: 2.4 },
    { id: 'limestone',   name: '石灰石',     tier: 'raw', tierLabel: '基础原料', era: 2, basePrice: 20,  color: '#d6d3d1', icon: 'concrete', buildingName: '石灰石采场', inputs: {}, outputRate: 2.2 },
    { id: 'sulfur',      name: '硫磺',       tier: 'raw', tierLabel: '基础原料', era: 2, basePrice: 30,  color: '#facc15', icon: 'sulfur',   buildingName: '硫磺矿场',   inputs: {}, outputRate: 1.8 },
    { id: 'copper_ore',  name: '铜矿石',     tier: 'raw', tierLabel: '基础原料', era: 2, basePrice: 32,  color: '#ea580c', icon: 'copper',   buildingName: '露天铜矿',   inputs: {}, outputRate: 2.0 },
    { id: 'crude_oil',   name: '原油',       tier: 'raw', tierLabel: '基础原料', era: 3, basePrice: 40,  color: '#475569', icon: 'oil',      buildingName: '原油采油井', inputs: {}, outputRate: 2.4 },
    { id: 'uranium_ore', name: '铀矿石',     tier: 'raw', tierLabel: '基础原料', era: 3, basePrice: 85,  color: '#4ade80', icon: 'nuclear',  buildingName: '深层铀矿场', inputs: {}, outputRate: 1.0 },

    // === 时代一加工品 (Era 1: 12种，含9条毕业线) ===
    { id: 'charcoal',    name: '木炭',       tier: 't1', tierLabel: '时代一加工', era: 1, basePrice: 30,  color: '#64748b', icon: 'charcoal', buildingName: '烧炭窑',     inputs: { wood: 1.0 }, outputRate: 1.4 },
    { id: 'plank',       name: '标准木板',   tier: 't1', tierLabel: '时代一加工', era: 1, basePrice: 34,  color: '#d97706', icon: 'wood',     buildingName: '水力锯木厂', inputs: { wood: 1.0 }, outputRate: 1.4 },
    { id: 'brick',       name: '石砖/红砖',  tier: 't1', tierLabel: '时代一加工', era: 1, basePrice: 46,  color: '#ef4444', icon: 'brick',    buildingName: '高温砖窑',   inputs: { clay: 1.0, charcoal: 0.5 }, outputRate: 1.3 },
    { id: 'flour',       name: '面粉',       tier: 't1', tierLabel: '时代一加工', era: 1, basePrice: 32,  color: '#fef3c7', icon: 'wheat',    buildingName: '风车磨坊',   inputs: { wheat: 1.2 }, outputRate: 1.3 },
    { id: 'bread',       name: '精装面包',   tier: 't1', tierLabel: '时代一成品', era: 1, basePrice: 54,  color: '#f59e0b', icon: 'rice',     buildingName: '烘焙面包房', inputs: { flour: 1.0, wood: 0.5 }, outputRate: 1.2 },
    { id: 'cloth',       name: '布/帆布',    tier: 't1', tierLabel: '时代一加工', era: 1, basePrice: 44,  color: '#c084fc', icon: 'cloth',    buildingName: '纺纱织布坊', inputs: { wool: 1.0 }, outputRate: 1.2 },
    { id: 'garment',     name: '裁缝衣物',   tier: 't1', tierLabel: '时代一成品', era: 1, basePrice: 78,  color: '#a855f7', icon: 'cloth',    buildingName: '裁缝工坊',   inputs: { cloth: 1.0 }, outputRate: 1.0 },
    { id: 'iron_ingot',  name: '铁锭',       tier: 't1', tierLabel: '时代一加工', era: 1, basePrice: 58,  color: '#cbd5e1', icon: 'smelt',    buildingName: '铁器冶炼炉', inputs: { iron_ore: 1.0, charcoal: 0.5 }, outputRate: 1.1 },
    { id: 'iron_tool',   name: '铁器工具',   tier: 't1', tierLabel: '时代一成品', era: 1, basePrice: 92,  color: '#e2e8f0', icon: 'pickaxe',  buildingName: '铁匠铺',     inputs: { iron_ingot: 1.0, plank: 0.5 }, outputRate: 1.0 },
    { id: 'glass',       name: '玻璃/窗户',  tier: 't1', tierLabel: '时代一成品', era: 1, basePrice: 68,  color: '#38bdf8', icon: 'glass',    buildingName: '高温玻璃窑', inputs: { sand: 1.0, charcoal: 0.8 }, outputRate: 1.0 },
    { id: 'gold_bar',    name: '精炼黄金',   tier: 't1', tierLabel: '时代一硬通货', era: 1, basePrice: 140, color: '#facc15', icon: 'gold',   buildingName: '黄金冶炼厂', inputs: { gold_ore: 1.0, charcoal: 0.8 }, outputRate: 0.8 },
    { id: 'ship',        name: '远洋帆船',   tier: 't1', tierLabel: '时代一毕业', era: 1, basePrice: 220, color: '#3b82f6', icon: 'sail',     buildingName: '海湾造船厂', inputs: { plank: 1.0, iron_tool: 0.8, cloth: 0.8 }, outputRate: 0.6 },

    // === 时代二工业品 (Era 2: 12种，含10条毕业线) ===
    { id: 'coke',        name: '焦炭',       tier: 't1', tierLabel: '时代二加工', era: 2, basePrice: 44,  color: '#64748b', icon: 'coal',     buildingName: '工业炼焦炉', inputs: { coal: 1.2 }, outputRate: 1.2 },
    { id: 'steel',       name: '钢梁/钢材',  tier: 't1', tierLabel: '时代二核心', era: 2, basePrice: 96,  color: '#94a3b8', icon: 'steel',    buildingName: '贝塞麦炼钢厂', inputs: { coke: 1.0, iron_ore: 1.0 }, outputRate: 1.1 },
    { id: 'cement',      name: '水泥',       tier: 't1', tierLabel: '时代二建材', era: 2, basePrice: 62,  color: '#a8a29e', icon: 'concrete', buildingName: '水泥回转窑', inputs: { limestone: 1.0, coal: 0.8 }, outputRate: 1.2 },
    { id: 'concrete',    name: '钢筋混凝土', tier: 't2', tierLabel: '时代二建材', era: 2, basePrice: 138, color: '#94a3b8', icon: 'concrete', buildingName: '混凝土预制厂', inputs: { cement: 1.0, steel: 0.6 }, outputRate: 1.0 },
    { id: 'saltpeter',   name: '硝石',       tier: 't1', tierLabel: '时代二化工', era: 2, basePrice: 48,  color: '#fef08a', icon: 'glass',    buildingName: '硝石提炼厂', inputs: { sand: 1.0 }, outputRate: 1.1 },
    { id: 'gunpowder',   name: '黑火药/热武器', tier: 't2', tierLabel: '时代二军工', era: 2, basePrice: 135, color: '#52525b', icon: 'gunpowder', buildingName: '黑火药军工厂', inputs: { saltpeter: 1.0, sulfur: 0.5, charcoal: 0.5 }, outputRate: 0.9 },
    { id: 'copper',      name: '精炼铜件',   tier: 't1', tierLabel: '时代二加工', era: 2, basePrice: 66,  color: '#f97316', icon: 'copper',   buildingName: '精铜冶炼厂', inputs: { copper_ore: 1.0 }, outputRate: 1.1 },
    { id: 'wire',        name: '铜导线',     tier: 't1', tierLabel: '时代二电气', era: 2, basePrice: 78,  color: '#fb923c', icon: 'copper',   buildingName: '精密拉丝厂', inputs: { copper: 1.0 }, outputRate: 1.1 },
    { id: 'steam_motor', name: '蒸汽马达',   tier: 't2', tierLabel: '时代二高科', era: 2, basePrice: 230, color: '#f59e0b', icon: 'steam',    buildingName: '蒸汽马达厂', inputs: { steel: 1.0, copper: 1.0 }, outputRate: 0.8 },
    { id: 'boiler_pwr',  name: '火电电力',   tier: 't2', tierLabel: '时代二能源', era: 2, basePrice: 165, color: '#fde047', icon: 'power',    buildingName: '锅炉蒸汽电站', inputs: { steel: 0.8, coal: 1.2, wire: 0.8 }, outputRate: 1.0 },
    { id: 'steel_ship',  name: '钢制蒸汽船', tier: 't2', tierLabel: '时代二海运', era: 2, basePrice: 360, color: '#3b82f6', icon: 'steelship',buildingName: '重型钢制船坞', inputs: { steel: 1.5, steam_motor: 0.6 }, outputRate: 0.5 },
    { id: 'locomotive',  name: '蒸汽火车',   tier: 't2', tierLabel: '时代二交通', era: 2, basePrice: 410, color: '#ef4444', icon: 'train',    buildingName: '蒸汽机车总装厂', inputs: { steel: 1.5, steam_motor: 0.8 }, outputRate: 0.5 },
    { id: 'lightbulb',   name: '电灯泡',     tier: 't2', tierLabel: '时代二毕业', era: 2, basePrice: 185, color: '#fef08a', icon: 'bulb',     buildingName: '电灯泡封装厂', inputs: { glass: 0.8, charcoal: 0.5, wire: 0.8 }, outputRate: 1.0 },

    // === 时代三石化、信息、载具与航天 (Era 3: 13种，含12条毕业线) ===
    { id: 'naphtha',     name: '石脑油/化工', tier: 't2', tierLabel: '时代三石化', era: 3, basePrice: 78,  color: '#eab308', icon: 'distill',  buildingName: '原油蒸馏III阶塔', inputs: { crude_oil: 1.0 }, outputRate: 1.4 },
    { id: 'asphalt',     name: '沥青路面',   tier: 't2', tierLabel: '时代三基建', era: 3, basePrice: 110, color: '#475569', icon: 'road',     buildingName: '沥青拌合站', inputs: { crude_oil: 0.8, stone: 1.0 }, outputRate: 1.1 },
    { id: 'rubber',      name: '石化橡胶',   tier: 't2', tierLabel: '时代三石化', era: 3, basePrice: 86,  color: '#64748b', icon: 'rubber',   buildingName: '橡胶炼化厂', inputs: { crude_oil: 0.9 }, outputRate: 1.2 },
    { id: 'plastic',     name: '合成塑料',   tier: 't2', tierLabel: '时代三石化', era: 3, basePrice: 92,  color: '#e2e8f0', icon: 'distill',  buildingName: '石化塑料厂', inputs: { naphtha: 1.0 }, outputRate: 1.2 },
    { id: 'fuel',        name: '内燃/航空燃油', tier: 't2', tierLabel: '时代三能源', era: 3, basePrice: 108, color: '#f59e0b', icon: 'distill', buildingName: '燃油精炼塔', inputs: { crude_oil: 1.0 }, outputRate: 1.2 },
    { id: 'belt_unit',   name: '橡胶传送带', tier: 't2', tierLabel: '时代三自动化', era: 3, basePrice: 260, color: '#38bdf8', icon: 'conveyor', buildingName: '传送带自动化厂', inputs: { rubber: 1.0, steel: 0.6, steam_motor: 0.5 }, outputRate: 0.9 },
    { id: 'tnt',         name: 'TNT硝化炸药', tier: 't2', tierLabel: '时代三爆破', era: 3, basePrice: 195, color: '#ef4444', icon: 'tnt',      buildingName: 'TNT硝化合成厂', inputs: { naphtha: 0.8, saltpeter: 0.8 }, outputRate: 0.9 },
    { id: 'medicine',    name: '有机药物',   tier: 't3', tierLabel: '时代三医疗', era: 3, basePrice: 240, color: '#34d399', icon: 'hospital', buildingName: '无菌有机制药厂', inputs: { naphtha: 0.8, glass: 0.8 }, outputRate: 0.9 },
    { id: 'silicon',     name: '单晶硅片',   tier: 't2', tierLabel: '时代三材料', era: 3, basePrice: 120, color: '#38bdf8', icon: 'chip',     buildingName: '单晶硅提纯厂', inputs: { sand: 1.2 }, outputRate: 1.0 },
    { id: 'chip',        name: '精密芯片',   tier: 't3', tierLabel: '时代三高科', era: 3, basePrice: 420, color: '#2dd4bf', icon: 'chip',     buildingName: '光刻晶圆芯片厂', inputs: { silicon: 1.0, plastic: 0.8, wire: 0.8 }, outputRate: 0.8 },
    { id: 'solar_panel', name: '太阳能光伏板', tier: 't3', tierLabel: '时代三能源', era: 3, basePrice: 340, color: '#3b82f6', icon: 'solar',   buildingName: '光伏组件封装厂', inputs: { silicon: 1.0, glass: 0.8, wire: 0.8 }, outputRate: 0.8 },
    { id: 'diesel_train',name: '内燃机火车', tier: 't3', tierLabel: '时代三交通', era: 3, basePrice: 680, color: '#0ea5e9', icon: 'train',    buildingName: '内燃机车总装厂', inputs: { fuel: 1.0, steel: 1.2, chip: 0.6 }, outputRate: 0.5 },
    { id: 'car',         name: '燃油小轿车', tier: 't3', tierLabel: '时代三民用', era: 3, basePrice: 560, color: '#3b82f6', icon: 'engine',   buildingName: '现代汽车总装厂', inputs: { rubber: 1.0, steel: 1.0, chip: 0.5 }, outputRate: 0.65 },
    { id: 'airplane',    name: '飞行器/飞机', tier: 't3', tierLabel: '时代三航空', era: 3, basePrice: 920, color: '#e2e8f0', icon: 'plane',   buildingName: '飞机总装机库', inputs: { fuel: 1.0, steel: 1.2, chip: 0.8 }, outputRate: 0.45 },
    { id: 'rocket',      name: '运载火箭',   tier: 't3', tierLabel: '时代三终极', era: 3, basePrice: 1450, color: '#f8fafc', icon: 'rocket',  buildingName: '火箭垂直总装厂', inputs: { fuel: 1.5, steel: 1.5, chip: 1.2 }, outputRate: 0.3 },
    { id: 'fuel_rod',    name: '核燃料棒',   tier: 't3', tierLabel: '时代三核能', era: 3, basePrice: 780, color: '#22c55e', icon: 'nuclear',  buildingName: '核燃料总装堆', inputs: { uranium_ore: 1.0, steel: 0.8 }, outputRate: 0.5 }
  ];

  const GOODS_MAP = {};
  GOODS.forEach(g => {
    g.minPrice = Math.round(g.basePrice * (1 - PRICE_SPREAD));
    g.maxPrice = Math.round(g.basePrice * (1 + PRICE_SPREAD));
    let inCost = 0;
    for (const [k, q] of Object.entries(g.inputs)) {
      const ref = GOODS.find(x => x.id === k);
      if (ref) inCost += ref.basePrice * q;
    }
    g.baseInputCost = Math.round(inCost * 10) / 10;
    g.baseOutputVal = Math.round(g.basePrice * g.outputRate * 10) / 10;
    g.baseValueAdded = Math.max(2, Math.round((g.baseOutputVal - g.baseInputCost) * 10) / 10);
    if (!g.desc) g.desc = `${g.tierLabel} · ${g.buildingName}标准产出（区间 ¥${g.minPrice}~¥${g.maxPrice}）`;
    GOODS_MAP[g.id] = g;
  });

  const svgCache = {};
  function getSvgImage(iconKey, strokeColor) {
    const cacheKey = `${iconKey}_${strokeColor}`;
    if (svgCache[cacheKey]) return svgCache[cacheKey];
    const raw = TECH_SVGS[iconKey] || TECH_SVGS.wheat;
    const colored = raw.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" ').replace(/currentColor/g, strokeColor || '#f8fafc');
    const img = new Image();
    img._ready = false;
    img.onload = () => { img._ready = true; };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(colored);
    svgCache[cacheKey] = img;
    return img;
  }

  function getInlineSvg(iconKey, color) {
    const raw = TECH_SVGS[iconKey] || TECH_SVGS.wheat;
    return raw.replace(/currentColor/g, color || 'currentColor');
  }

  function drawGoodBadge(ctx, goodId, x, y, size) {
    const g = GOODS_MAP[goodId];
    if (!g) return;
    const r = size * 0.5;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = g.color;
    ctx.lineWidth = Math.max(1.2, size * 0.11);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-r, -r, size, size, Math.max(2, size * 0.22));
    else ctx.rect(-r, -r, size, size);
    ctx.fill();
    ctx.stroke();

    const img = getSvgImage(g.icon, g.color);
    if (img._ready) {
      const pad = size * 0.14;
      ctx.drawImage(img, -r + pad, -r + pad, size - pad * 2, size - pad * 2);
    } else {
      ctx.fillStyle = g.color;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // PCB 电路板级俯视平面建筑绘制（紧凑焊盘底板 + 屋顶散热/芯片针脚线 + 科技树 Logo）
  function drawPlanarBuilding(ctx, b, zoom) {
    const g = b.goodId ? GOODS_MAP[b.goodId] : null;
    const color = b.color || (g ? g.color : '#94a3b8');
    const w = b.w, h = b.h;
    ctx.save();
    ctx.translate(b.x, b.y);

    // 紧致阴影
    ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
    ctx.fillRect(-w * 0.5 + 2, -h * 0.5 + 3, w, h);

    if (b.kind === 'warehouse') {
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#94a3b8';
    } else if (b.kind === 'port') {
      ctx.fillStyle = '#172554';
      ctx.strokeStyle = '#38bdf8';
    } else if (g && g.tier === 't3') {
      ctx.fillStyle = '#09223a';
      ctx.strokeStyle = color;
    } else if (g && g.tier === 't2') {
      ctx.fillStyle = '#182235';
      ctx.strokeStyle = color;
    } else {
      ctx.fillStyle = '#182420';
      ctx.strokeStyle = color;
    }

    ctx.lineWidth = Math.max(1.3, 1.8 / Math.sqrt(Math.max(0.15, zoom)));
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);

    // PCB 芯片针脚/进出端口焊点
    if (b.kind === 'factory') {
      ctx.fillStyle = color;
      ctx.fillRect(-w * 0.5 - 2, -4, 3, 8);
      ctx.fillRect(w * 0.5 - 1, -4, 3, 8);
    }

    const iconKey = b.kind === 'warehouse' ? 'warehouse' : (b.kind === 'port' ? 'port' : (g ? g.icon : 'wood'));
    ctx.restore();
    if (b.kind === 'warehouse') {
      drawIllustratedBuilding(ctx, 'warehouse', true, b.x, b.y, w, h, '#94a3b8', Math.min(1, (b.totalStock || 0) / (b.capacity || 300)));
      return;
    } else if (b.kind === 'factory') {
      drawIllustratedBuilding(ctx, iconKey, false, b.x, b.y, w, h, color, b.efficiency || 0.85);
      return;
    }
    ctx.save();
    ctx.translate(b.x, b.y);

    if (b.kind === 'warehouse') {
      const fillRatio = Math.min(1, Math.max(0, (b.totalStock || 0) / (b.capacity || 240)));
      const bw = w - 6;
      ctx.fillStyle = 'rgba(2,6,23,0.9)';
      ctx.fillRect(-bw * 0.5, h * 0.5 - 6, bw, 4);
      ctx.fillStyle = fillRatio > 0.85 ? '#f59e0b' : (fillRatio < 0.15 ? '#f87171' : '#34d399');
      ctx.fillRect(-bw * 0.5, h * 0.5 - 6, bw * fillRatio, 4);
    } else if (b.kind === 'factory') {
      const eff = b.efficiency != null ? b.efficiency : 1;
      ctx.fillStyle = eff > 0.75 ? '#34d399' : (eff > 0.25 ? '#f59e0b' : '#ef4444');
      ctx.fillRect(w * 0.5 - 6, -h * 0.5 + 2, 4, 4);
    }

    ctx.restore();
  }

  
  function resolveNodeIcon(name, itemId) {
    if (itemId && GOODS_MAP[itemId]) return GOODS_MAP[itemId].icon;
    const s = String(name || '');
    if (s.includes('火箭') || s.includes('发射')) return 'rocket';
    if (s.includes('飞机') || s.includes('航空') || s.includes('飞行')) return 'plane';
    if (s.includes('芯片') || s.includes('光刻') || s.includes('硅')) return 'chip';
    if (s.includes('光伏') || s.includes('太阳')) return 'solar';
    if (s.includes('核') || s.includes('铀')) return 'nuclear';
    if (s.includes('汽车') || s.includes('引擎') || s.includes('内燃')) return 'engine';
    if (s.includes('火车') || s.includes('机车') || s.includes('轨')) return 'train';
    if (s.includes('蒸汽') || s.includes('马达') || s.includes('机床')) return 'steam';
    if (s.includes('锅炉')) return 'boiler';
    if (s.includes('电') && !s.includes('灯')) return 'power';
    if (s.includes('灯')) return 'bulb';
    if (s.includes('钢') && s.includes('船')) return 'steelship';
    if (s.includes('帆船') || s.includes('造船')) return 'sail';
    if (s.includes('传送带')) return 'conveyor';
    if (s.includes('橡胶') || s.includes('塑')) return 'rubber';
    if (s.includes('沥青') || s.includes('公路')) return 'road';
    if (s.includes('油') || s.includes('蒸馏') || s.includes('石化') || s.includes('液氢')) return 'distill';
    if (s.includes('药') || s.includes('医')) return 'hospital';
    if (s.includes('TNT') || s.includes('硝化')) return 'tnt';
    if (s.includes('火药') || s.includes('军工') || s.includes('武器')) return 'gunpowder';
    if (s.includes('钢') || s.includes('轧')) return 'steel';
    if (s.includes('铁') || s.includes('冶') || s.includes('炼')) return 'smelt';
    if (s.includes('铜') || s.includes('线')) return 'copper';
    if (s.includes('水泥') || s.includes('混凝土') || s.includes('拌合')) return 'concrete';
    if (s.includes('玻璃') || s.includes('窗')) return 'glass';
    if (s.includes('砖') || s.includes('窑')) return 'brick';
    if (s.includes('炭') || s.includes('焦')) return 'charcoal';
    if (s.includes('木') || s.includes('锯')) return 'wood';
    if (s.includes('麦') || s.includes('面') || s.includes('磨')) return 'wheat';
    if (s.includes('布') || s.includes('衣') || s.includes('纺') || s.includes('裁')) return 'cloth';
    if (s.includes('金')) return 'gold';
    if (s.includes('硫') || s.includes('硝')) return 'sulfur';
    if (s.includes('煤')) return 'coal';
    if (s.includes('仓') || s.includes('库') || s.includes('坞') || s.includes('泊')) return 'warehouse';
    return 'smelt';
  }

  function drawTechIcon(ctx, iconKey, color, cx, cy, size) {
    const img = getSvgImage(iconKey || 'smelt', color || '#38bdf8');
    if (img && img._ready) {
      ctx.drawImage(img, cx - size * 0.5, cy - size * 0.5, size, size);
      return true;
    }
    return false;
  }

  // 启动预热所有科技树 SVG 图标缓存，确保首帧渲染立即可见
  if (typeof Image !== 'undefined') {
    const warmColors = ['#22c55e', '#f59e0b', '#38bdf8', '#a855f7', '#e2e8f0', '#cbd5e1'];
    Object.keys(TECH_SVGS).forEach(k => {
      warmColors.forEach(c => getSvgImage(k, c));
    });
    GOODS.forEach(g => getSvgImage(g.icon, g.color));
  }

  
  // =========================================================================
  // 纯原生 Canvas 2D 2.5D 立体建筑手绘渲染器（100% 脱离 data:image/svg+xml，安卓 content:// 永不空白！）
  // 风格 1:1 对齐原版《工业流水线v2.0》：浅灰水泥底座 + 彩色阶段边框 + 红屋顶作坊/高炉/蒸馏塔/洁净厂房/成品货箱堆！
  // =========================================================================
  function drawCrate3D(ctx, x, y, w, h, topCol, sideCol, frontCol) {
    ctx.fillStyle = frontCol || '#b45309';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = topCol || '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + 3, y - 3); ctx.lineTo(x + w + 3, y - 3); ctx.lineTo(x + w, y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = sideCol || '#92400e';
    ctx.beginPath();
    ctx.moveTo(x + w, y); ctx.lineTo(x + w + 3, y - 3); ctx.lineTo(x + w + 3, y + h - 3); ctx.lineTo(x + w, y + h);
    ctx.closePath(); ctx.fill();
  }

  function drawIllustratedBuilding(ctx, iconKey, isOutput, cx, cy, w, h, stageColor, progress) {
    ctx.save();
    ctx.translate(cx, cy);
    const hw = w * 0.5, hh = h * 0.5;

    // 1. 地面投影 + 浅灰亮水泥工业底座 + 鲜艳阶段边框（绿/橙/青/紫，1:1还原原版工业流水线底座）
    ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
    ctx.fillRect(-hw + 3, -hh + 4, w, h);

    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = stageColor || '#f59e0b';
    ctx.lineWidth = isOutput ? 3.2 : 2.6;
    ctx.fillRect(-hw, -hh, w, h);
    ctx.strokeRect(-hw, -hh, w, h);

    // 内部浅水泥坪阴影
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-hw + 3, -hh + 3, w - 6, h - 9);

    const k = iconKey || 'smelt';

    if (isOutput) {
      // 成品出货区：淡蓝装卸货台 + 整齐码放的 2.5D 立体货箱堆（完全对齐原版图二右侧紫色成品区！）
      ctx.fillStyle = '#93c5fd';
      ctx.fillRect(-hw + 7, -hh + 7, w - 14, h - 16);
      const crateTop = (k === 'chip' || k === 'solar' || k === 'bulb') ? '#38bdf8' : (k === 'rocket' || k === 'plane' ? '#f8fafc' : '#fbbf24');
      const crateFront = (k === 'chip' || k === 'solar' || k === 'bulb') ? '#0284c7' : (k === 'rocket' || k === 'plane' ? '#94a3b8' : '#d97706');
      const crateSide = (k === 'chip' || k === 'solar' || k === 'bulb') ? '#0369a1' : '#92400e';
      drawCrate3D(ctx, -14, -7, 8, 7, crateTop, crateSide, crateFront);
      drawCrate3D(ctx, -3,  -7, 8, 7, crateTop, crateSide, crateFront);
      drawCrate3D(ctx, 8,   -7, 8, 7, crateTop, crateSide, crateFront);
      drawCrate3D(ctx, -10,  2, 8, 7, crateTop, crateSide, crateFront);
      drawCrate3D(ctx, 2,    2, 8, 7, crateTop, crateSide, crateFront);
    } else if (k === 'wood' || k === 'wheat' || k === 'cloth' || k === 'livestock' || k === 'rice') {
      // 时代一红屋顶木作坊 + 旁侧木料/货堆（完全对齐原版图二中间的红色尖顶水力锯木作坊！）
      ctx.fillStyle = '#926c43';
      ctx.fillRect(-16, -4, 24, 15);
      ctx.fillStyle = '#451a03';
      ctx.fillRect(-6, 3, 5, 8); // 木门
      // 鲜艳红屋顶
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(-19, -3); ctx.lineTo(-4, -15); ctx.lineTo(11, -3);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.moveTo(-4, -15); ctx.lineTo(11, -3); ctx.lineTo(8, -3); ctx.lineTo(-4, -12);
      ctx.closePath(); ctx.fill();
      // 旁侧木板/粮袋堆
      drawCrate3D(ctx, 10, 1, 9, 9, '#fcd34d', '#b45309', '#d97706');
    } else if (k === 'distill' || k === 'oil' || k === 'road' || k === 'rubber' || k === 'tnt') {
      // 石化蒸馏塔 + 黑色储油罐（完全对齐原版时代三原油蒸馏III阶塔！）
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-13, -15, 7, 25); // 主蒸馏塔
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-4, -11, 6, 21);  // 副塔
      ctx.fillStyle = '#f97316';
      ctx.fillRect(-13, -13, 7, 3);  // 橙色警示环
      ctx.fillRect(-4, -9, 6, 2.5);
      // 深黑圆柱储油罐
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(4, -2, 13, 12);
      ctx.fillStyle = '#334155';
      ctx.beginPath(); ctx.ellipse(10.5, -2, 6.5, 3, 0, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'smelt' || k === 'steel' || k === 'charcoal' || k === 'brick' || k === 'gold' || k === 'glass' || k === 'coal' || k === 'sulfur' || k === 'copper' || k === 'pickaxe') {
      // 冶金高炉 / 炼钢厂 / 砖窑：深灰重工主体 + 双烟囱 + 炽热炉火口
      ctx.fillStyle = '#475569';
      ctx.fillRect(-17, -5, 30, 16);
      ctx.fillStyle = '#334155';
      ctx.fillRect(-17, -9, 30, 5);
      // 双红砖烟囱
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(-13, -16, 5, 10);
      ctx.fillRect(-4, -14, 5, 8);
      // 高炉橙红火光口
      ctx.fillStyle = '#f97316';
      ctx.fillRect(3, 2, 7, 6);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(5, 4, 3, 3);
      // 旁侧钢锭/矿石堆
      drawCrate3D(ctx, 11, 2, 7, 8, '#94a3b8', '#334155', '#64748b');
    } else if (k === 'sail' || k === 'steelship') {
      // 造船坞：深蓝船坞水池 + 船体龙骨 + 帆/上层建筑
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(-17, -9, 34, 20);
      ctx.fillStyle = k === 'steelship' ? '#475569' : '#92400e';
      ctx.beginPath();
      ctx.moveTo(-13, 2); ctx.lineTo(13, 2); ctx.lineTo(9, 8); ctx.lineTo(-10, 8);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f8fafc';
      if (k === 'sail') {
        ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(9, 1); ctx.lineTo(0, 1); ctx.closePath(); ctx.fill();
      } else {
        ctx.fillRect(-7, -5, 13, 7);
        ctx.fillStyle = '#ef4444'; ctx.fillRect(1, -9, 4, 4);
      }
    } else if (k === 'rocket' || k === 'plane') {
      // 航天总装/发射台 或 飞机机库
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(-17, -11, 34, 22);
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(-15, -9, 30, 18);
      // 白色火箭/飞机机身
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-3, -13, 6, 20);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.moveTo(-3, -13); ctx.lineTo(0, -17); ctx.lineTo(3, -13); ctx.closePath(); ctx.fill();
      ctx.fillRect(-8, 2, 16, 4);
    } else if (k === 'chip' || k === 'solar' || k === 'hospital' || k === 'conveyor' || k === 'nuclear') {
      // 现代高科技洁净车间（亮蓝屋顶 + 芯片/红十字/光伏阵列）
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(-17, -11, 34, 22);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-14, -8, 28, 16);
      if (k === 'hospital') {
        ctx.fillStyle = '#ffffff'; ctx.fillRect(-12, -7, 24, 14);
        ctx.fillStyle = '#ef4444'; ctx.fillRect(-2.5, -5, 5, 10); ctx.fillRect(-5, -2.5, 10, 5);
      } else if (k === 'nuclear') {
        ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, Math.PI * 2); ctx.fill();
      } else {
        // 芯片/光伏网格线
        ctx.fillStyle = '#0f172a'; ctx.fillRect(-7, -5, 14, 10);
        ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 1.4; ctx.strokeRect(-7, -5, 14, 10);
      }
    } else {
      // 蒸汽机械/火车/电厂/电灯泡/火药：工业蓝灰双跨锯齿车间 + 黄色能源标志
      ctx.fillStyle = '#334155';
      ctx.fillRect(-17, -7, 34, 18);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(-15, -11, 14, 7);
      ctx.fillRect(1, -11, 14, 7);
      ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.arc(0, 2, 4.5, 0, Math.PI * 2); ctx.fill();
    }

    // 底部实时生产进度条（亮橙/亮绿/亮青）
    const p = Math.max(0, Math.min(1, progress || 0.5));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.fillRect(-hw + 4, hh - 5.5, w - 8, 3.5);
    ctx.fillStyle = stageColor || '#f59e0b';
    ctx.fillRect(-hw + 4, hh - 5.5, (w - 8) * p, 3.5);

    ctx.restore();
  }

  // 外围小镇供料接口（绿色水泥卸货台 + 对应原料的 2.5D 彩色物资堆）
  function drawIntakeSocket(ctx, itemId, cx, cy) {
    const g = GOODS_MAP[itemId];
    const col = g ? g.color : '#22c55e';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#dcfce7';
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2.4;
    ctx.fillRect(-14, -14, 28, 28);
    ctx.strokeRect(-14, -14, 28, 28);
    // 2.5D 原料小堆垛
    drawCrate3D(ctx, -8, -3, 7, 7, col, '#0f172a', col);
    drawCrate3D(ctx, 1,  -1, 7, 7, col, '#0f172a', col);
    ctx.restore();
  }

  window.TradeAssets = {
    drawIllustratedBuilding, drawIntakeSocket, drawCrate3D,
    drawTechIcon, resolveNodeIcon,
    TECH_SVGS, PRICE_SPREAD, GOODS, GOODS_MAP,
    getSvgImage, getInlineSvg, drawGoodBadge, drawPlanarBuilding
  };
})();
