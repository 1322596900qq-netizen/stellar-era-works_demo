(function (global) {
  'use strict';
  const NS = (global.EraPCB = global.EraPCB || {});

  const ITEMS = {
    // Era 1
    wood:        { name: '原木',       color: [0.55, 0.36, 0.18], hex: '#a16207' },
    charcoal:    { name: '木炭',       color: [0.22, 0.24, 0.28], hex: '#64748b' },
    plank:       { name: '木板',       color: [0.80, 0.60, 0.34], hex: '#d97706' },
    clay:        { name: '粘土',       color: [0.68, 0.42, 0.28], hex: '#b45309' },
    stone:       { name: '石材',       color: [0.60, 0.62, 0.66], hex: '#94a3b8' },
    brick:       { name: '石砖/红砖',  color: [0.78, 0.31, 0.22], hex: '#ef4444' },
    iron_ore:    { name: '铁矿石',     color: [0.62, 0.32, 0.22], hex: '#c2410c' },
    iron_ingot:  { name: '铁锭',       color: [0.72, 0.76, 0.82], hex: '#cbd5e1' },
    iron_tool:   { name: '铁器工具',   color: [0.84, 0.89, 0.96], hex: '#e2e8f0' },
    sand:        { name: '石英砂',     color: [0.91, 0.83, 0.56], hex: '#fde047' },
    glass:       { name: '玻璃/窗户',  color: [0.34, 0.86, 0.98], hex: '#38bdf8' },
    gold_ore:    { name: '金矿石',     color: [0.80, 0.65, 0.20], hex: '#ca8a04' },
    gold_bar:    { name: '精炼黄金',   color: [0.99, 0.82, 0.18], hex: '#facc15' },
    wheat:       { name: '小麦',       color: [0.92, 0.77, 0.28], hex: '#eab308' },
    flour:       { name: '面粉',       color: [0.96, 0.93, 0.82], hex: '#fef3c7' },
    bread:       { name: '精装面包',   color: [0.88, 0.56, 0.22], hex: '#f59e0b' },
    wool:        { name: '羊毛',       color: [0.95, 0.95, 0.94], hex: '#f8fafc' },
    cloth:       { name: '布/帆布',    color: [0.82, 0.68, 0.96], hex: '#c084fc' },
    garment:     { name: '裁缝衣物',   color: [0.68, 0.42, 0.92], hex: '#a855f7' },
    ship:        { name: '远洋帆船',   color: [0.30, 0.66, 0.96], hex: '#3b82f6' },

    // Era 2
    coal:        { name: '原煤',       color: [0.16, 0.17, 0.20], hex: '#475569' },
    coke:        { name: '焦炭',       color: [0.28, 0.30, 0.35], hex: '#64748b' },
    steel:       { name: '钢梁/钢材',  color: [0.60, 0.70, 0.82], hex: '#94a3b8' },
    limestone:   { name: '石灰石',     color: [0.80, 0.78, 0.72], hex: '#d6d3d1' },
    cement:      { name: '水泥',       color: [0.70, 0.72, 0.74], hex: '#a8a29e' },
    concrete:    { name: '钢筋混凝土', color: [0.64, 0.68, 0.72], hex: '#94a3b8' },
    saltpeter:   { name: '硝石',       color: [0.92, 0.92, 0.78], hex: '#fef08a' },
    sulfur:      { name: '硫磺',       color: [0.95, 0.85, 0.20], hex: '#facc15' },
    gunpowder:   { name: '黑火药/火枪',color: [0.32, 0.30, 0.34], hex: '#52525b' },
    copper_ore:  { name: '铜矿石',     color: [0.76, 0.44, 0.24], hex: '#ea580c' },
    copper:      { name: '精炼铜件',   color: [0.88, 0.52, 0.26], hex: '#f97316' },
    wire:        { name: '铜导线',     color: [0.94, 0.58, 0.24], hex: '#fb923c' },
    gear_part:   { name: '精密齿轮',   color: [0.78, 0.82, 0.88], hex: '#cbd5e1' },
    steam_motor: { name: '蒸汽马达',   color: [0.92, 0.58, 0.18], hex: '#f59e0b' },
    boiler_pwr:  { name: '蒸汽发电组', color: [0.98, 0.76, 0.20], hex: '#f59e0b' },
    steel_ship:  { name: '钢制蒸汽船', color: [0.34, 0.52, 0.74], hex: '#3b82f6' },
    locomotive:  { name: '蒸汽火车',   color: [0.86, 0.28, 0.22], hex: '#ef4444' },
    power_grid:  { name: '火电电力',   color: [0.98, 0.86, 0.22], hex: '#fde047' },
    lightbulb:   { name: '电灯泡',     color: [1.00, 0.92, 0.38], hex: '#fef08a' },

    // Era 3
    crude_oil:   { name: '原油',       color: [0.11, 0.12, 0.15], hex: '#334155' },
    naphtha:     { name: '石脑油/化工',color: [0.86, 0.72, 0.36], hex: '#eab308' },
    asphalt:     { name: '沥青路面',   color: [0.22, 0.24, 0.28], hex: '#475569' },
    rubber:      { name: '石化橡胶',   color: [0.20, 0.24, 0.29], hex: '#64748b' },
    plastic:     { name: '合成塑料',   color: [0.92, 0.94, 0.98], hex: '#e2e8f0' },
    fuel:        { name: '航空/内燃燃油', color: [0.94, 0.66, 0.18], hex: '#f59e0b' },
    belt_unit:   { name: '橡胶传送带', color: [0.22, 0.72, 0.96], hex: '#38bdf8' },
    tnt:         { name: 'TNT硝化炸药',color: [0.94, 0.24, 0.20], hex: '#ef4444' },
    medicine:    { name: '有机药物',   color: [0.24, 0.86, 0.64], hex: '#34d399' },
    silicon:     { name: '单晶硅片',   color: [0.36, 0.76, 0.94], hex: '#38bdf8' },
    chip:        { name: '单片机/芯片',color: [0.16, 0.92, 0.78], hex: '#2dd4bf' },
    solar_panel: { name: '太阳能光伏板',color: [0.18, 0.44, 0.88], hex: '#3b82f6' },
    diesel_train:{ name: '内燃机火车', color: [0.22, 0.62, 0.88], hex: '#0ea5e9' },
    car:         { name: '燃油汽车',   color: [0.24, 0.58, 0.96], hex: '#3b82f6' },
    alloy:       { name: '轻质航空合金',color: [0.76, 0.84, 0.92], hex: '#cbd5e1' },
    airplane:    { name: '飞行器/飞机',color: [0.88, 0.92, 0.98], hex: '#e2e8f0' },
    lox_fuel:    { name: '液氧火箭推进剂',color: [0.28, 0.82, 0.98], hex: '#38bdf8' },
    rocket:      { name: '运载火箭',   color: [0.96, 0.96, 0.98], hex: '#f8fafc' },
    uranium_ore: { name: '铀矿石',     color: [0.36, 0.82, 0.26], hex: '#4ade80' },
    fuel_rod:    { name: '核燃料棒',   color: [0.28, 0.96, 0.42], hex: '#22c55e' }
  };

  const STAGE_META = {
    0: { name: '一级原料开采', short: '原料', color: [0.22, 0.76, 0.42] },
    1: { name: '二级初加工/能源', short: '初加工', color: [0.96, 0.62, 0.14] },
    2: { name: '精密制造/总装', short: '精工', color: [0.22, 0.74, 0.97] },
    3: { name: '成品出货区', short: '成品', color: [0.72, 0.44, 0.98] }
  };

  const ERAS = {
    1: {
      id: 1,
      name: '时代一 · 中世纪手工业 (全量9条)',
      logisticsBadge: '无传送带：🚶搬运工 + 🛒木推车 + 🐂木牛车',
      products: ['e1_plank', 'e1_charcoal', 'e1_brick', 'e1_iron_tool', 'e1_glass', 'e1_gold', 'e1_bread', 'e1_garment', 'e1_ship']
    },
    2: {
      id: 2,
      name: '时代二 · 蒸汽钢铁与照明 (全量10条)',
      logisticsBadge: '无传送带：🚂窄轨蒸汽矿车 + 🚛蒸汽重载货车',
      products: ['e2_steel', 'e2_concrete', 'e2_saltpeter', 'e2_gunpowder', 'e2_steam_motor', 'e2_boiler_pwr', 'e2_steel_ship', 'e2_locomotive', 'e2_power_grid', 'e2_lightbulb']
    },
    3: {
      id: 3,
      name: '时代三 · 原油橡胶传送带、芯片、飞机与火箭 (全量12条)',
      logisticsBadge: '真流水线：⚙️3D橡胶传送带 + 🛢️流体管道',
      products: ['e3_oil_distill', 'e3_asphalt', 'e3_rubber_belt', 'e3_tnt', 'e3_medicine', 'e3_chip', 'e3_solar_panel', 'e3_diesel_train', 'e3_car', 'e3_airplane', 'e3_rocket', 'e3_nuclear']
    }
  };

  const PRODUCTS = {
    // ERA 1 (9)
    e1_plank: {
      id: 'e1_plank', era: 1, icon: '🪵', name: '标准木板', outputItem: 'plank',
      tagline: '【时代一】森林伐木场砍伐原木 → 水力锯木作坊切割 → 标准木板成品区',
      nodes: [
        { id: 'n1', col: 0, row: 0, stage: 0, model: 'forest_lumber', name: '森林伐木场', workers: 6, cycle: 2.0, inputs: {}, outputs: { wood: 2 }, desc: '砍伐原木作为建材起点。' },
        { id: 'n2', col: 1, row: 0, stage: 1, model: 'sawmill',       name: '水力锯木作坊', workers: 6, cycle: 2.1, inputs: { wood: 2 }, outputs: { plank: 2 }, desc: '水轮驱动锯切标准木板。' },
        { id: 'n3', col: 2, row: 0, stage: 3, model: 'output_yard',   name: '木板成品区', workers: 4, cycle: 1.8, inputs: { plank: 2 }, outputs: {}, isOutput: true, productItem: 'plank', desc: '整齐码放的标准木板。' }
      ],
      edges: [
        { from: 'n1', to: 'n2', item: 'wood', transport: 'porter' },
        { from: 'n2', to: 'n3', item: 'plank', transport: 'wheelbarrow' }
      ]
    },
    e1_charcoal: {
      id: 'e1_charcoal', era: 1, icon: '🔥', name: '高热木炭', outputItem: 'charcoal',
      tagline: '【时代一能源总阀】森林伐木场 → 烧炭窑焖烧减重 → 木炭燃料库',
      nodes: [
        { id: 'n1', col: 0, row: 0, stage: 0, model: 'forest_lumber', name: '森林伐木场', workers: 6, cycle: 2.0, inputs: {}, outputs: { wood: 2 }, desc: '采伐硬木原料。' },
        { id: 'n2', col: 1, row: 0, stage: 1, model: 'charcoal_kiln', name: '烧炭窑',     workers: 6, cycle: 2.2, inputs: { wood: 2 }, outputs: { charcoal: 2 }, desc: '产地减重烧制高热值木炭。' },
        { id: 'n3', col: 2, row: 0, stage: 3, model: 'output_yard',   name: '木炭燃料库', workers: 4, cycle: 1.8, inputs: { charcoal: 2 }, outputs: {}, isOutput: true, productItem: 'charcoal', desc: '中世纪全工业能源枢纽。' }
      ],
      edges: [
        { from: 'n1', to: 'n2', item: 'wood', transport: 'porter' },
        { from: 'n2', to: 'n3', item: 'charcoal', transport: 'wheelbarrow' }
      ]
    },
    e1_brick: {
      id: 'e1_brick', era: 1, icon: '🧱', name: '石砖/红砖', outputItem: 'brick',
      tagline: '【时代一】上路[森林伐木→烧炭窑] + 下路[粘土挖土坑] → 汇入[高温砖窑] → 石砖成品区',
      nodes: [
        { id: 'n_forest',  col: 0, row: -1, stage: 0, model: 'forest_lumber', name: '森林伐木场', workers: 6, cycle: 2.2, inputs: {}, outputs: { wood: 2 }, desc: '砍伐原木供烧炭。' },
        { id: 'n_charcoal',col: 1, row: -1, stage: 1, model: 'charcoal_kiln', name: '烧炭窑',     workers: 6, cycle: 2.3, inputs: { wood: 2 }, outputs: { charcoal: 2 }, desc: '提供砖窑高温炭火。' },
        { id: 'n_clay',    col: 0, row:  1, stage: 0, model: 'clay_pit',      name: '粘土挖土坑', workers: 8, cycle: 2.2, inputs: {}, outputs: { clay: 2 }, desc: '平原挖土取粘土。' },
        { id: 'n_kiln',    col: 2, row:  0, stage: 2, model: 'brick_kiln',    name: '高温砖窑',   workers: 8, cycle: 2.6, inputs: { charcoal: 1, clay: 2 }, outputs: { brick: 2 }, desc: '粘土在木炭高温中烧制成石砖。' },
        { id: 'n_out',     col: 3, row:  0, stage: 3, model: 'output_yard',   name: '石砖成品区', workers: 4, cycle: 1.8, inputs: { brick: 2 }, outputs: {}, isOutput: true, productItem: 'brick', desc: '成品石砖装车区。' }
      ],
      edges: [
        { from: 'n_forest',   to: 'n_charcoal', item: 'wood',     transport: 'porter' },
        { from: 'n_charcoal', to: 'n_kiln',     item: 'charcoal', transport: 'wheelbarrow', bendMode: 'hv' },
        { from: 'n_clay',     to: 'n_kiln',     item: 'clay',     transport: 'wheelbarrow', bendMode: 'hv' },
        { from: 'n_kiln',     to: 'n_out',      item: 'brick',    transport: 'oxcart' }
      ]
    },
    e1_iron_tool: {
      id: 'e1_iron_tool', era: 1, icon: '⚒', name: '铁器工具', outputItem: 'iron_tool',
      tagline: '【时代一】森林分流木板与木炭，木炭+铁矿入冶铁炉出铁锭，汇入铁匠铺锻造成品铁器',
      nodes: [
        { id: 'n_forest',   col: 0, row: -1.3, stage: 0, model: 'forest_lumber', name: '森林伐木场', workers: 8, cycle: 2.0, inputs: {}, outputs: { wood: 3 }, desc: '一源双出：分流给锯木与烧炭。' },
        { id: 'n_sawmill',  col: 1, row: -2.0, stage: 1, model: 'sawmill',       name: '锯木作坊',   workers: 5, cycle: 2.4, inputs: { wood: 1 }, outputs: { plank: 1 }, desc: '加工工具木柄。' },
        { id: 'n_charcoal', col: 1, row: -0.6, stage: 1, model: 'charcoal_kiln', name: '烧炭窑',     workers: 6, cycle: 2.3, inputs: { wood: 2 }, outputs: { charcoal: 2 }, desc: '冶铁还原燃料。' },
        { id: 'n_iron',     col: 0, row:  1.2, stage: 0, model: 'iron_mine',     name: '一级铁矿场', workers: 9, cycle: 2.3, inputs: {}, outputs: { iron_ore: 2 }, desc: '开采铁矿石。' },
        { id: 'n_smelter',  col: 2, row:  0.4, stage: 2, model: 'iron_smelter',  name: '铁器冶炼炉', workers: 10, cycle: 2.6, inputs: { charcoal: 1, iron_ore: 2 }, outputs: { iron_ingot: 2 }, desc: '冶炼熟铁锭。' },
        { id: 'n_smithy',   col: 3, row: -0.4, stage: 2, model: 'smithy',        name: '铁匠铺',     workers: 8, cycle: 2.5, inputs: { iron_ingot: 2, plank: 1 }, outputs: { iron_tool: 2 }, desc: '锻打铁器工具。' },
        { id: 'n_out',      col: 4, row: -0.4, stage: 3, model: 'output_yard',   name: '铁器成品区', workers: 4, cycle: 1.8, inputs: { iron_tool: 2 }, outputs: {}, isOutput: true, productItem: 'iron_tool', desc: '铁器成品出货。' }
      ],
      edges: [
        { from: 'n_forest',   to: 'n_sawmill',  item: 'wood',       transport: 'porter',      bendMode: 'vh' },
        { from: 'n_forest',   to: 'n_charcoal', item: 'wood',       transport: 'porter',      bendMode: 'vh' },
        { from: 'n_charcoal', to: 'n_smelter',  item: 'charcoal',   transport: 'wheelbarrow', bendMode: 'hv' },
        { from: 'n_iron',     to: 'n_smelter',  item: 'iron_ore',   transport: 'oxcart',      bendMode: 'hv' },
        { from: 'n_sawmill',  to: 'n_smithy',   item: 'plank',      transport: 'wheelbarrow', bendMode: 'hv' },
        { from: 'n_smelter',  to: 'n_smithy',   item: 'iron_ingot', transport: 'wheelbarrow', bendMode: 'hv' },
        { from: 'n_smithy',   to: 'n_out',      item: 'iron_tool',  transport: 'oxcart' }
      ]
    },
    e1_glass: {
      id: 'e1_glass', era: 1, icon: '🪟', name: '玻璃(含窗户)', outputItem: 'glass',
      tagline: '【时代一】上路[森林→烧炭窑] + 下路[石英砂场] → 汇入[高温玻璃窑] → 玻璃与窗户成品区',
      nodes: [
        { id: 'n_forest',   col: 0, row: -1, stage: 0, model: 'forest_lumber', name: '森林伐木场', workers: 6, cycle: 2.2, inputs: {}, outputs: { wood: 2 }, desc: '采伐硬木。' },
        { id: 'n_charcoal', col: 1, row: -1, stage: 1, model: 'charcoal_kiln', name: '烧炭窑',     workers: 6, cycle: 2.3, inputs: { wood: 2 }, outputs: { charcoal: 2 }, desc: '提供高热木炭。' },
        { id: 'n_sand',     col: 0, row:  1, stage: 0, model: 'sand_pit',      name: '石英砂场',   workers: 6, cycle: 2.2, inputs: {}, outputs: { sand: 2 }, desc: '筛取纯净白砂。' },
        { id: 'n_glass',    col: 2, row:  0, stage: 2, model: 'glass_kiln',    name: '高温玻璃窑', workers: 8, cycle: 2.8, inputs: { charcoal: 2, sand: 2 }, outputs: { glass: 2 }, desc: '熔砂吹制玻璃与窗户。' },
        { id: 'n_out',      col: 3, row:  0, stage: 3, model: 'output_yard',   name: '玻璃成品区', workers: 4, cycle: 1.8, inputs: { glass: 2 }, outputs: {}, isOutput: true, productItem: 'glass', desc: '木框玻璃窗户出货。' }
      ],
      edges: [
        { from: 'n_forest',   to: 'n_charcoal', item: 'wood',     transport: 'porter' },
        { from: 'n_charcoal', to: 'n_glass',    item: 'charcoal', transport: 'wheelbarrow', bendMode: 'hv' },
        { from: 'n_sand',     to: 'n_glass',    item: 'sand',     transport: 'wheelbarrow', bendMode: 'hv' },
        { from: 'n_glass',    to: 'n_out',      item: 'glass',    transport: 'oxcart' }
      ]
    },
    e1_gold: {
      id: 'e1_gold', era: 1, icon: '🪙', name: '精炼黄金', outputItem: 'gold_bar',
      tagline: '【时代一】上路[森林→木炭] + 下路[山脉金矿] → 汇入[黄金冶炼厂] → 高权重外贸金库',
      nodes: [
        { id: 'n_forest',   col: 0, row: -1, stage: 0, model: 'forest_lumber', name: '森林伐木场', workers: 6, cycle: 2.3, inputs: {}, outputs: { wood: 2 }, desc: '供炭伐木。' },
        { id: 'n_charcoal', col: 1, row: -1, stage: 1, model: 'charcoal_kiln', name: '烧炭窑',     workers: 6, cycle: 2.4, inputs: { wood: 2 }, outputs: { charcoal: 2 }, desc: '坩埚炉高温木炭。' },
        { id: 'n_goldmine', col: 0, row:  1, stage: 0, model: 'gold_mine',     name: '山脉金矿',   workers: 10, cycle: 2.6, inputs: {}, outputs: { gold_ore: 2 }, desc: '采掘金矿石。' },
        { id: 'n_goldsmelt',col: 2, row:  0, stage: 2, model: 'gold_smelter',  name: '黄金冶炼厂', workers: 8, cycle: 2.9, inputs: { charcoal: 2, gold_ore: 2 }, outputs: { gold_bar: 2 }, desc: '灰吹法提纯金条。' },
        { id: 'n_out',      col: 3, row:  0, stage: 3, model: 'output_yard',   name: '黄金金库区', workers: 4, cycle: 1.8, inputs: { gold_bar: 2 }, outputs: {}, isOutput: true, productItem: 'gold_bar', desc: '外贸黄金押运区。' }
      ],
      edges: [
        { from: 'n_forest',    to: 'n_charcoal',  item: 'wood',     transport: 'porter' },
        { from: 'n_charcoal',  to: 'n_goldsmelt', item: 'charcoal', transport: 'wheelbarrow', bendMode: 'hv' },
        { from: 'n_goldmine',  to: 'n_goldsmelt', item: 'gold_ore', transport: 'oxcart',      bendMode: 'hv' },
        { from: 'n_goldsmelt', to: 'n_out',       item: 'gold_bar', transport: 'oxcart' }
      ]
    },
    e1_bread: {
      id: 'e1_bread', era: 1, icon: '🍞', name: '精装面包', outputItem: 'bread',
      tagline: '【时代一】上路[牛耕小麦田→风车磨坊] + 下路[林区柴火场] → 汇入[烘焙面包房] → 粮箱区',
      nodes: [
        { id: 'n_wheat',  col: 0, row: -1, stage: 0, model: 'wheat_field',   name: '牛耕小麦田', workers: 8, cycle: 2.1, inputs: {}, outputs: { wheat: 2 }, desc: '收割小麦。' },
        { id: 'n_mill',   col: 1, row: -1, stage: 1, model: 'flour_mill',    name: '风车磨坊',   workers: 6, cycle: 2.3, inputs: { wheat: 2 }, outputs: { flour: 2 }, desc: '磨制面粉。' },
        { id: 'n_forest', col: 0, row:  1, stage: 0, model: 'forest_lumber', name: '林区柴火场', workers: 5, cycle: 2.4, inputs: {}, outputs: { wood: 2 }, desc: '烤炉柴薪。' },
        { id: 'n_bakery', col: 2, row:  0, stage: 2, model: 'bakery',        name: '烘焙面包房', workers: 7, cycle: 2.4, inputs: { flour: 2, wood: 1 }, outputs: { bread: 2 }, desc: '揉面烘焙面包。' },
        { id: 'n_out',    col: 3, row:  0, stage: 3, model: 'output_yard',   name: '粮箱成品区', workers: 4, cycle: 1.8, inputs: { bread: 2 }, outputs: {}, isOutput: true, productItem: 'bread', desc: '民生粮食出货。' }
      ],
      edges: [
        { from: 'n_wheat',  to: 'n_mill',   item: 'wheat', transport: 'porter' },
        { from: 'n_mill',   to: 'n_bakery', item: 'flour', transport: 'wheelbarrow', bendMode: 'hv' },
        { from: 'n_forest', to: 'n_bakery', item: 'wood',  transport: 'wheelbarrow', bendMode: 'hv' },
        { from: 'n_bakery', to: 'n_out',    item: 'bread', transport: 'oxcart' }
      ]
    },
    e1_garment: {
      id: 'e1_garment', era: 1, icon: '🧥', name: '裁缝衣物', outputItem: 'garment',
      tagline: '【时代一】河谷畜牧场剪羊毛 → 纺纱织布坊 → 裁缝工坊 → 衣物成品货场',
      nodes: [
        { id: 'n1', col: 0, row: 0, stage: 0, model: 'pasture',      name: '河谷畜牧场', workers: 7, cycle: 2.2, inputs: {}, outputs: { wool: 2 }, desc: '牧羊剪毛。' },
        { id: 'n2', col: 1, row: 0, stage: 1, model: 'weaving_mill', name: '纺纱织布坊', workers: 8, cycle: 2.4, inputs: { wool: 2 }, outputs: { cloth: 2 }, desc: '织成布匹。' },
        { id: 'n3', col: 2, row: 0, stage: 2, model: 'tailor',       name: '裁缝工坊',   workers: 8, cycle: 2.5, inputs: { cloth: 2 }, outputs: { garment: 2 }, desc: '裁剪成衣。' },
        { id: 'n4', col: 3, row: 0, stage: 3, model: 'output_yard',  name: '衣物成品区', workers: 4, cycle: 1.8, inputs: { garment: 2 }, outputs: {}, isOutput: true, productItem: 'garment', desc: '成衣打包出货。' }
      ],
      edges: [
        { from: 'n1', to: 'n2', item: 'wool', transport: 'porter' },
        { from: 'n2', to: 'n3', item: 'cloth', transport: 'wheelbarrow' },
        { from: 'n3', to: 'n4', item: 'garment', transport: 'oxcart' }
      ]
    },
    e1_ship: {
      id: 'e1_ship', era: 1, icon: '⛵', name: '远洋帆船', outputItem: 'ship',
      tagline: '【时代一毕业树】上路[船板] + 中路[木炭+铁矿→铁锭→铁件] + 下路[羊毛→帆布] → 造船厂总装',
      nodes: [
        { id: 'n_forest1',  col: 0, row: -2.2, stage: 0, model: 'forest_lumber', name: '船材伐木场', workers: 7, cycle: 2.2, inputs: {}, outputs: { wood: 2 }, desc: '采伐龙骨船材。' },
        { id: 'n_sawmill',  col: 1, row: -2.2, stage: 1, model: 'sawmill',       name: '船用锯木厂', workers: 7, cycle: 2.4, inputs: { wood: 2 }, outputs: { plank: 2 }, desc: '锯制防水船板。' },
        { id: 'n_forest2',  col: 0, row: -0.7, stage: 0, model: 'forest_lumber', name: '炭林伐木场', workers: 6, cycle: 2.3, inputs: {}, outputs: { wood: 2 }, desc: '炼铁供炭伐木。' },
        { id: 'n_charcoal', col: 1, row: -0.7, stage: 1, model: 'charcoal_kiln', name: '烧炭窑',     workers: 6, cycle: 2.3, inputs: { wood: 2 }, outputs: { charcoal: 2 }, desc: '产出木炭。' },
        { id: 'n_iron',     col: 0, row:  0.7, stage: 0, model: 'iron_mine',     name: '一级铁矿场', workers: 8, cycle: 2.3, inputs: {}, outputs: { iron_ore: 2 }, desc: '开采铁矿石。' },
        { id: 'n_smelter',  col: 2, row:  0.0, stage: 2, model: 'iron_smelter',  name: '铁器冶炼炉', workers: 9, cycle: 2.5, inputs: { charcoal: 1, iron_ore: 2 }, outputs: { iron_ingot: 2 }, desc: '冶炼熟铁锭。' },
        { id: 'n_smithy',   col: 3, row:  0.0, stage: 2, model: 'smithy',        name: '船件铁匠铺', workers: 8, cycle: 2.5, inputs: { iron_ingot: 2 }, outputs: { iron_tool: 2 }, desc: '锻造船锚铆钉。' },
        { id: 'n_pasture',  col: 0, row:  2.2, stage: 0, model: 'pasture',       name: '河谷畜牧场', workers: 7, cycle: 2.3, inputs: {}, outputs: { wool: 2 }, desc: '提供羊毛。' },
        { id: 'n_weaving',  col: 1, row:  2.2, stage: 1, model: 'weaving_mill',  name: '帆布织造坊', workers: 8, cycle: 2.4, inputs: { wool: 2 }, outputs: { cloth: 2 }, desc: '织成抗风帆布。' },
        { id: 'n_shipyard', col: 4, row:  0.0, stage: 2, model: 'shipyard',      name: '海湾造船厂', workers: 14, cycle: 3.2, inputs: { plank: 2, iron_tool: 2, cloth: 2 }, outputs: { ship: 1 }, desc: '三路合流造船。' },
        { id: 'n_out',      col: 5, row:  0.0, stage: 3, model: 'output_yard',   name: '帆船成品坞', workers: 5, cycle: 2.0, inputs: { ship: 1 }, outputs: {}, isOutput: true, productItem: 'ship', desc: '时代一毕业帆船。' }
      ],
      edges: [
        { from: 'n_forest1',  to: 'n_sawmill',  item: 'wood',       transport: 'porter' },
        { from: 'n_sawmill',  to: 'n_shipyard', item: 'plank',      transport: 'oxcart',      bendMode: 'hv' },
        { from: 'n_forest2',  to: 'n_charcoal', item: 'wood',       transport: 'porter' },
        { from: 'n_charcoal', to: 'n_smelter',  item: 'charcoal',   transport: 'wheelbarrow', bendMode: 'hv' },
        { from: 'n_iron',     to: 'n_smelter',  item: 'iron_ore',   transport: 'oxcart',      bendMode: 'hv' },
        { from: 'n_smelter',  to: 'n_smithy',   item: 'iron_ingot', transport: 'wheelbarrow' },
        { from: 'n_smithy',   to: 'n_shipyard', item: 'iron_tool',  transport: 'wheelbarrow' },
        { from: 'n_pasture',  to: 'n_weaving',  item: 'wool',       transport: 'porter' },
        { from: 'n_weaving',  to: 'n_shipyard', item: 'cloth',      transport: 'oxcart',      bendMode: 'hv' },
        { from: 'n_shipyard', to: 'n_out',      item: 'ship',       transport: 'oxcart' }
      ]
    },

    // ERA 2 (10)
    e2_steel: {
      id: 'e2_steel', era: 2, icon: '🔩', name: '钢梁冶炼', outputItem: 'steel',
      tagline: '【时代二】深井煤矿→炼焦炉 + 重型露天铁矿 → 汇入贝塞麦炼钢厂 → 钢梁成品货场',
      nodes: [
        { id: 'n_coal',  col: 0, row: -1, stage: 0, model: 'coal_mine',   name: '深井煤矿',     workers: 12, cycle: 1.9, inputs: {}, outputs: { coal: 3 }, desc: '大规模开采原煤。' },
        { id: 'n_coke',  col: 1, row: -1, stage: 1, model: 'coke_oven',   name: '工业炼焦炉',   workers: 10, cycle: 2.0, inputs: { coal: 2 }, outputs: { coke: 2 }, desc: '干馏制取工业焦炭。' },
        { id: 'n_iron',  col: 0, row:  1, stage: 0, model: 'iron_mine',   name: '重型露天铁矿', workers: 12, cycle: 2.0, inputs: {}, outputs: { iron_ore: 3 }, desc: '蒸汽绞车采铁矿。' },
        { id: 'n_steel', col: 2, row:  0, stage: 2, model: 'steel_mill',  name: '贝塞麦炼钢厂', workers: 16, cycle: 2.2, inputs: { coke: 2, iron_ore: 2 }, outputs: { steel: 2 }, desc: '高温转炉冶炼钢梁。' },
        { id: 'n_out',   col: 3, row:  0, stage: 3, model: 'output_yard', name: '钢梁成品货场', workers: 6,  cycle: 1.6, inputs: { steel: 2 }, outputs: {}, isOutput: true, productItem: 'steel', desc: '工字钢与钢板货场。' }
      ],
      edges: [
        { from: 'n_coal',  to: 'n_coke',  item: 'coal',     transport: 'steam_rail' },
        { from: 'n_coke',  to: 'n_steel', item: 'coke',     transport: 'steam_rail', bendMode: 'hv' },
        { from: 'n_iron',  to: 'n_steel', item: 'iron_ore', transport: 'steam_rail', bendMode: 'hv' },
        { from: 'n_steel', to: 'n_out',   item: 'steel',    transport: 'steam_truck' }
      ]
    },
    e2_concrete: {
      id: 'e2_concrete', era: 2, icon: '🏗️', name: '水泥与钢筋混凝土', outputItem: 'concrete',
      tagline: '【时代二建造III】上路[石灰石+煤炭→水泥回转窑] + 下路[钢梁钢筋] → 汇入[钢筋混凝土搅拌站]',
      nodes: [
        { id: 'n_lime',  col: 0, row: -1.4, stage: 0, model: 'clay_pit',       name: '石灰石采石场', workers: 10, cycle: 2.0, inputs: {}, outputs: { limestone: 2 }, desc: '开采石灰石。' },
        { id: 'n_coal',  col: 0, row:  0.0, stage: 0, model: 'coal_mine',      name: '煤矿',         workers: 10, cycle: 2.0, inputs: {}, outputs: { coal: 2 }, desc: '回转窑供热。' },
        { id: 'n_cem',   col: 1, row: -0.7, stage: 1, model: 'cement_kiln',    name: '水泥回转窑',   workers: 12, cycle: 2.2, inputs: { limestone: 2, coal: 2 }, outputs: { cement: 2 }, desc: '煅烧熟料磨制水泥。' },
        { id: 'n_steel', col: 1, row:  1.2, stage: 1, model: 'steel_mill',     name: '钢筋轧钢厂',   workers: 12, cycle: 2.2, inputs: {}, outputs: { steel: 2 }, desc: '轧制建筑钢筋。' },
        { id: 'n_mix',   col: 2, row:  0.2, stage: 2, model: 'concrete_plant', name: '混凝土预制厂', workers: 12, cycle: 2.3, inputs: { cement: 2, steel: 2 }, outputs: { concrete: 2 }, desc: '浇筑现代钢筋混凝土！' },
        { id: 'n_out',   col: 3, row:  0.2, stage: 3, model: 'output_yard',    name: '混凝土建材场', workers: 5,  cycle: 1.7, inputs: { concrete: 2 }, outputs: {}, isOutput: true, productItem: 'concrete', desc: '现代高层建筑与大桥基石。' }
      ],
      edges: [
        { from: 'n_lime',  to: 'n_cem', item: 'limestone', transport: 'steam_rail',  bendMode: 'hv' },
        { from: 'n_coal',  to: 'n_cem', item: 'coal',      transport: 'steam_rail',  bendMode: 'hv' },
        { from: 'n_cem',   to: 'n_mix', item: 'cement',    transport: 'steam_truck', bendMode: 'hv' },
        { from: 'n_steel', to: 'n_mix', item: 'steel',     transport: 'steam_rail',  bendMode: 'hv' },
        { from: 'n_mix',   to: 'n_out', item: 'concrete',  transport: 'steam_truck' }
      ]
    },
    e2_saltpeter: {
      id: 'e2_saltpeter', era: 2, icon: '🧪', name: '硝石提炼', outputItem: 'saltpeter',
      tagline: '【时代二化工】硝土矿场采集 → 硝石结晶提炼厂 → 工业硝石库',
      nodes: [
        { id: 'n1', col: 0, row: 0, stage: 0, model: 'sand_pit',       name: '硝土采集场', workers: 9, cycle: 2.1, inputs: {}, outputs: { sand: 2 }, desc: '挖掘含硝岩土。' },
        { id: 'n2', col: 1, row: 0, stage: 1, model: 'chemical_plant', name: '硝石提炼厂', workers: 10, cycle: 2.3, inputs: { sand: 2 }, outputs: { saltpeter: 2 }, desc: '淋滤熬煮结晶提纯硝石。' },
        { id: 'n3', col: 2, row: 0, stage: 3, model: 'output_yard',    name: '硝石成品库', workers: 5, cycle: 1.8, inputs: { saltpeter: 2 }, outputs: {}, isOutput: true, productItem: 'saltpeter', desc: '火药与硝酸前置。' }
      ],
      edges: [
        { from: 'n1', to: 'n2', item: 'sand', transport: 'steam_rail' },
        { from: 'n2', to: 'n3', item: 'saltpeter', transport: 'steam_truck' }
      ]
    },
    e2_gunpowder: {
      id: 'e2_gunpowder', era: 2, icon: '💥', name: '黑火药与热武器', outputItem: 'gunpowder',
      tagline: '【时代二武器II】上路[硝石] + 中路[硫磺矿] + 下路[木炭] → 黑火药军工厂 → 热武器弹药库',
      nodes: [
        { id: 'n_nit',  col: 0, row: -1.4, stage: 0, model: 'chemical_plant', name: '硝石提炼厂', workers: 8, cycle: 2.1, inputs: {}, outputs: { saltpeter: 2 }, desc: '氧化剂硝石。' },
        { id: 'n_sul',  col: 0, row:  0.0, stage: 0, model: 'gold_mine',      name: '硫磺矿场',   workers: 8, cycle: 2.1, inputs: {}, outputs: { sulfur: 2 }, desc: '开采天然硫磺。' },
        { id: 'n_char', col: 0, row:  1.4, stage: 0, model: 'charcoal_kiln',  name: '精制木炭窑', workers: 7, cycle: 2.1, inputs: {}, outputs: { charcoal: 2 }, desc: '高燃木炭粉。' },
        { id: 'n_ars',  col: 1, row:  0.0, stage: 2, model: 'machine_shop',   name: '黑火药军工厂', workers: 12, cycle: 2.5, inputs: { saltpeter: 2, sulfur: 1, charcoal: 1 }, outputs: { gunpowder: 2 }, desc: '配比研磨装填热武器弹药！' },
        { id: 'n_out',  col: 2, row:  0.0, stage: 3, model: 'output_yard',    name: '热武器弹药库', workers: 5, cycle: 1.8, inputs: { gunpowder: 2 }, outputs: {}, isOutput: true, productItem: 'gunpowder', desc: '黑火药与热武器装备。' }
      ],
      edges: [
        { from: 'n_nit',  to: 'n_ars', item: 'saltpeter', transport: 'steam_truck', bendMode: 'hv' },
        { from: 'n_sul',  to: 'n_ars', item: 'sulfur',    transport: 'steam_rail' },
        { from: 'n_char', to: 'n_ars', item: 'charcoal',  transport: 'steam_truck', bendMode: 'hv' },
        { from: 'n_ars',  to: 'n_out', item: 'gunpowder', transport: 'steam_truck' }
      ]
    },
    e2_steam_motor: {
      id: 'e2_steam_motor', era: 2, icon: '⚙️', name: '蒸汽马达与蒸汽机', outputItem: 'steam_motor',
      tagline: '【时代二动力核】上路[煤→焦炭+铁→钢材→精密齿轮] + 下路[铜矿→精铜管] → 蒸汽马达厂',
      nodes: [
        { id: 'n_coal',  col: 0, row: -1.5, stage: 0, model: 'coal_mine',     name: '深井煤矿',     workers: 10, cycle: 2.0, inputs: {}, outputs: { coal: 2 }, desc: '开采原煤。' },
        { id: 'n_coke',  col: 1, row: -1.5, stage: 1, model: 'coke_oven',     name: '炼焦炉',       workers: 8,  cycle: 2.0, inputs: { coal: 2 }, outputs: { coke: 2 }, desc: '产出冶金焦炭。' },
        { id: 'n_iron',  col: 0, row: -0.2, stage: 0, model: 'iron_mine',     name: '重型铁矿',     workers: 10, cycle: 2.0, inputs: {}, outputs: { iron_ore: 2 }, desc: '开采铁矿。' },
        { id: 'n_steel', col: 2, row: -0.8, stage: 1, model: 'steel_mill',    name: '炼钢厂',       workers: 12, cycle: 2.2, inputs: { coke: 2, iron_ore: 2 }, outputs: { steel: 2 }, desc: '汽缸曲轴用钢。' },
        { id: 'n_gear',  col: 3, row: -0.8, stage: 2, model: 'machine_shop',  name: '蒸汽机床车间', workers: 12, cycle: 2.2, inputs: { steel: 2 }, outputs: { gear_part: 2 }, desc: '车削活塞齿轮。' },
        { id: 'n_cop_m', col: 0, row:  1.5, stage: 0, model: 'copper_mine',   name: '露天铜矿',     workers: 10, cycle: 2.1, inputs: {}, outputs: { copper_ore: 2 }, desc: '开采铜矿石。' },
        { id: 'n_cop_s', col: 2, row:  1.5, stage: 1, model: 'copper_smelter',name: '精铜冶炼厂',   workers: 10, cycle: 2.2, inputs: { copper_ore: 2 }, outputs: { copper: 2 }, desc: '高压蒸汽铜管。' },
        { id: 'n_motor', col: 4, row:  0.2, stage: 2, model: 'steam_factory', name: '蒸汽马达厂',   workers: 14, cycle: 2.5, inputs: { gear_part: 2, copper: 2 }, outputs: { steam_motor: 1 }, desc: '总装工业蒸汽马达。' },
        { id: 'n_out',   col: 5, row:  0.2, stage: 3, model: 'output_yard',   name: '蒸汽马达库',   workers: 5,  cycle: 1.7, inputs: { steam_motor: 1 }, outputs: {}, isOutput: true, productItem: 'steam_motor', desc: '工业蒸汽动力总成。' }
      ],
      edges: [
        { from: 'n_coal',  to: 'n_coke',  item: 'coal',        transport: 'steam_rail' },
        { from: 'n_coke',  to: 'n_steel', item: 'coke',        transport: 'steam_rail',  bendMode: 'hv' },
        { from: 'n_iron',  to: 'n_steel', item: 'iron_ore',    transport: 'steam_rail',  bendMode: 'hv' },
        { from: 'n_steel', to: 'n_gear',  item: 'steel',       transport: 'steam_truck' },
        { from: 'n_cop_m', to: 'n_cop_s', item: 'copper_ore',  transport: 'steam_rail' },
        { from: 'n_gear',  to: 'n_motor', item: 'gear_part',   transport: 'steam_truck', bendMode: 'hv' },
        { from: 'n_cop_s', to: 'n_motor', item: 'copper',      transport: 'steam_truck', bendMode: 'hv' },
        { from: 'n_motor', to: 'n_out',   item: 'steam_motor', transport: 'steam_truck' }
      ]
    },
    e2_boiler_pwr: {
      id: 'e2_boiler_pwr', era: 2, icon: '⚡', name: '锅炉与蒸汽发电', outputItem: 'boiler_pwr',
      tagline: '【时代二现代流水线开端】上路[锅炉钢板] + 中路[动力原煤] + 下路[铜线圈] → 蒸汽发电站',
      nodes: [
        { id: 'n_steel', col: 0, row: -1.4, stage: 0, model: 'steel_mill',     name: '锅炉钢板厂', workers: 10, cycle: 2.1, inputs: {}, outputs: { steel: 2 }, desc: '耐高压锅炉钢板。' },
        { id: 'n_coal',  col: 0, row:  0.0, stage: 0, model: 'coal_mine',      name: '动力煤矿',   workers: 10, cycle: 2.0, inputs: {}, outputs: { coal: 3 }, desc: '锅炉燃煤。' },
        { id: 'n_cop',   col: 0, row:  1.4, stage: 0, model: 'copper_smelter', name: '铜线圈厂',   workers: 9,  cycle: 2.1, inputs: {}, outputs: { wire: 2 }, desc: '发电机电磁线圈。' },
        { id: 'n_boil',  col: 1, row:  0.0, stage: 2, model: 'power_plant',    name: '锅炉蒸汽电站', workers: 14, cycle: 2.3, inputs: { steel: 2, coal: 2, wire: 2 }, outputs: { boiler_pwr: 2 }, desc: '高压蒸汽推动汽轮发电机输出电流！' },
        { id: 'n_out',   col: 2, row:  0.0, stage: 3, model: 'output_yard',    name: '变电母线站', workers: 5,  cycle: 1.7, inputs: { boiler_pwr: 2 }, outputs: {}, isOutput: true, productItem: 'boiler_pwr', desc: '早期工业供电网。' }
      ],
      edges: [
        { from: 'n_steel', to: 'n_boil', item: 'steel',      transport: 'steam_rail',  bendMode: 'hv' },
        { from: 'n_coal',  to: 'n_boil', item: 'coal',       transport: 'steam_rail' },
        { from: 'n_cop',   to: 'n_boil', item: 'wire',       transport: 'steam_truck', bendMode: 'hv' },
        { from: 'n_boil',  to: 'n_out',  item: 'boiler_pwr', transport: 'steam_truck' }
      ]
    },
    e2_steel_ship: {
      id: 'e2_steel_ship', era: 2, icon: '🚢', name: '钢制蒸汽船', outputItem: 'steel_ship',
      tagline: '【时代二海运】上路[炼钢厂厚钢板] + 下路[蒸汽马达与锅炉] → 重型钢船坞 → 蒸汽货轮下水',
      nodes: [
        { id: 'n_steel', col: 0, row: -1, stage: 0, model: 'steel_mill',     name: '船用钢板厂', workers: 12, cycle: 2.1, inputs: {}, outputs: { steel: 3 }, desc: '铆接船体钢板。' },
        { id: 'n_motor', col: 0, row:  1, stage: 1, model: 'steam_factory',  name: '船用蒸汽机厂', workers: 12, cycle: 2.2, inputs: {}, outputs: { steam_motor: 1 }, desc: '大型蒸汽推进机。' },
        { id: 'n_yard',  col: 1, row:  0, stage: 2, model: 'steel_shipyard', name: '重型钢制船坞', workers: 18, cycle: 3.0, inputs: { steel: 3, steam_motor: 1 }, outputs: { steel_ship: 1 }, desc: '龙门吊合拢钢制船壳！' },
        { id: 'n_out',   col: 2, row:  0, stage: 3, model: 'output_yard',    name: '蒸汽货轮泊位', workers: 6,  cycle: 2.0, inputs: { steel_ship: 1 }, outputs: {}, isOutput: true, productItem: 'steel_ship', desc: '全钢制远洋蒸汽货轮！' }
      ],
      edges: [
        { from: 'n_steel', to: 'n_yard', item: 'steel',       transport: 'steam_rail',  bendMode: 'hv' },
        { from: 'n_motor', to: 'n_yard', item: 'steam_motor', transport: 'steam_truck', bendMode: 'hv' },
        { from: 'n_yard',  to: 'n_out',  item: 'steel_ship',  transport: 'steam_rail' }
      ]
    },
    e2_locomotive: {
      id: 'e2_locomotive', era: 2, icon: '🚂', name: '蒸汽火车', outputItem: 'locomotive',
      tagline: '【时代二铁路网】上路[钢板车架] + 中路[蒸汽马达] + 下路[精铜管道] → 机车总装厂 → 蒸汽火车出厂',
      nodes: [
        { id: 'n_coal',  col: 0, row: -1.6, stage: 0, model: 'coal_mine',     name: '煤矿',         workers: 10, cycle: 2.0, inputs: {}, outputs: { coal: 3 }, desc: '供焦炭原煤。' },
        { id: 'n_coke',  col: 1, row: -1.6, stage: 1, model: 'coke_oven',     name: '炼焦炉',       workers: 8,  cycle: 2.0, inputs: { coal: 2 }, outputs: { coke: 2 }, desc: '冶金焦炭。' },
        { id: 'n_iron',  col: 0, row:  0.0, stage: 0, model: 'iron_mine',     name: '重型铁矿',     workers: 12, cycle: 2.0, inputs: {}, outputs: { iron_ore: 3 }, desc: '开采铁矿。' },
        { id: 'n_steel', col: 2, row: -0.8, stage: 1, model: 'steel_mill',    name: '联合炼钢厂',   workers: 14, cycle: 2.2, inputs: { coke: 2, iron_ore: 2 }, outputs: { steel: 3 }, desc: '一源双出钢材。' },
        { id: 'n_motor', col: 3, row:  0.4, stage: 2, model: 'steam_factory', name: '机车蒸汽马达厂', workers: 12, cycle: 2.4, inputs: { steel: 2, copper: 1 }, outputs: { steam_motor: 1 }, desc: '高扭矩机车动力。' },
        { id: 'n_cop_m', col: 0, row:  1.6, stage: 0, model: 'copper_mine',   name: '露天铜矿',     workers: 9,  cycle: 2.1, inputs: {}, outputs: { copper_ore: 2 }, desc: '采铜矿。' },
        { id: 'n_cop_s', col: 1, row:  1.6, stage: 1, model: 'copper_smelter',name: '精铜冶炼厂',   workers: 9,  cycle: 2.2, inputs: { copper_ore: 2 }, outputs: { copper: 2 }, desc: '机车铜管汽笛。' },
        { id: 'n_loco',  col: 4, row: -0.2, stage: 2, model: 'loco_works',    name: '蒸汽机车总装厂', workers: 18, cycle: 3.0, inputs: { steel: 2, steam_motor: 1 }, outputs: { locomotive: 1 }, desc: '总装蒸汽火车头。' },
        { id: 'n_out',   col: 5, row: -0.2, stage: 3, model: 'output_yard',   name: '机车出厂轨道', workers: 6,  cycle: 2.0, inputs: { locomotive: 1 }, outputs: {}, isOutput: true, productItem: 'locomotive', desc: '整装待发的蒸汽火车。' }
      ],
      edges: [
        { from: 'n_coal',  to: 'n_coke',  item: 'coal',        transport: 'steam_rail' },
        { from: 'n_coke',  to: 'n_steel', item: 'coke',        transport: 'steam_rail',  bendMode: 'hv' },
        { from: 'n_iron',  to: 'n_steel', item: 'iron_ore',    transport: 'steam_rail',  bendMode: 'hv' },
        { from: 'n_steel', to: 'n_loco',  item: 'steel',       transport: 'steam_rail',  bendMode: 'hv' },
        { from: 'n_steel', to: 'n_motor', item: 'steel',       transport: 'steam_truck', bendMode: 'hv' },
        { from: 'n_cop_m', to: 'n_cop_s', item: 'copper_ore',  transport: 'steam_rail' },
        { from: 'n_cop_s', to: 'n_motor', item: 'copper',      transport: 'steam_truck', bendMode: 'hv' },
        { from: 'n_motor', to: 'n_loco',  item: 'steam_motor', transport: 'steam_truck', bendMode: 'hv' },
        { from: 'n_loco',  to: 'n_out',   item: 'locomotive',  transport: 'steam_rail' }
      ]
    },
    e2_power_grid: {
      id: 'e2_power_grid', era: 2, icon: '🏭', name: '一级能源(燃煤火电)', outputItem: 'power_grid',
      tagline: '【时代二能源】大型深井煤矿 → 燃煤火力发电厂 → 区域高压电网母线',
      nodes: [
        { id: 'n1', col: 0, row: 0, stage: 0, model: 'coal_mine',   name: '大型动力煤矿', workers: 14, cycle: 1.8, inputs: {}, outputs: { coal: 4 }, desc: '输送发电原煤。' },
        { id: 'n2', col: 1, row: 0, stage: 2, model: 'power_plant', name: '燃煤火电厂',   workers: 14, cycle: 2.0, inputs: { coal: 3 }, outputs: { power_grid: 3 }, desc: '大规模火力发电。' },
        { id: 'n3', col: 2, row: 0, stage: 3, model: 'output_yard', name: '区域高压电网', workers: 5,  cycle: 1.6, inputs: { power_grid: 3 }, outputs: {}, isOutput: true, productItem: 'power_grid', desc: '城市级电网输出。' }
      ],
      edges: [
        { from: 'n1', to: 'n2', item: 'coal', transport: 'steam_rail' },
        { from: 'n2', to: 'n3', item: 'power_grid', transport: 'steam_truck' }
      ]
    },
    e2_lightbulb: {
      id: 'e2_lightbulb', era: 2, icon: '💡', name: '电灯泡(跨入时代三标志)', outputItem: 'lightbulb',
      tagline: '【时代二毕业标志】上路[石英砂→玻璃泡壳] + 中路[碳化灯丝] + 下路[铜矿→铜螺口导线] → 电灯泡封装厂 → 城市照明！',
      nodes: [
        { id: 'n_sand',  col: 0, row: -1.5, stage: 0, model: 'sand_pit',       name: '石英砂场',       workers: 6, cycle: 2.0, inputs: {}, outputs: { sand: 2 }, desc: '高透光玻璃原料。' },
        { id: 'n_glass', col: 1, row: -1.5, stage: 1, model: 'glass_kiln',     name: '灯泡玻璃吹制厂', workers: 8, cycle: 2.1, inputs: { sand: 2 }, outputs: { glass: 2 }, desc: '吹制真空玻璃泡壳。' },
        { id: 'n_char',  col: 1, row:  0.0, stage: 1, model: 'charcoal_kiln',  name: '碳化灯丝坊',     workers: 7, cycle: 2.1, inputs: {}, outputs: { charcoal: 2 }, desc: '制备高温发光碳丝。' },
        { id: 'n_cop_m', col: 0, row:  1.5, stage: 0, model: 'copper_mine',    name: '露天铜矿',       workers: 8, cycle: 2.0, inputs: {}, outputs: { copper_ore: 2 }, desc: '导电铜矿。' },
        { id: 'n_wire',  col: 1, row:  1.5, stage: 1, model: 'copper_smelter', name: '铜丝螺口厂',     workers: 8, cycle: 2.1, inputs: { copper_ore: 2 }, outputs: { wire: 2 }, desc: '铜引线与灯头螺口。' },
        { id: 'n_bulb',  col: 2, row:  0.0, stage: 2, model: 'bulb_factory',   name: '电灯泡真空封装厂', workers: 12, cycle: 2.2, inputs: { glass: 2, charcoal: 1, wire: 2 }, outputs: { lightbulb: 2 }, desc: '抽真空封装灯丝，彻底点亮城市夜晚、跨入时代三！' },
        { id: 'n_out',   col: 3, row:  0.0, stage: 3, model: 'output_yard',    name: '城市照明灯具库', workers: 5, cycle: 1.7, inputs: { lightbulb: 2 }, outputs: {}, isOutput: true, productItem: 'lightbulb', desc: '发光的3D电灯泡成品阵列！' }
      ],
      edges: [
        { from: 'n_sand',  to: 'n_glass', item: 'sand',       transport: 'steam_rail' },
        { from: 'n_glass', to: 'n_bulb',  item: 'glass',      transport: 'steam_truck', bendMode: 'hv' },
        { from: 'n_char',  to: 'n_bulb',  item: 'charcoal',   transport: 'steam_truck' },
        { from: 'n_cop_m', to: 'n_wire',  item: 'copper_ore', transport: 'steam_rail' },
        { from: 'n_wire',  to: 'n_bulb',  item: 'wire',       transport: 'steam_truck', bendMode: 'hv' },
        { from: 'n_bulb',  to: 'n_out',   item: 'lightbulb',  transport: 'steam_truck' }
      ]
    },

    // ERA 3 (12)
    e3_oil_distill: {
      id: 'e3_oil_distill', era: 3, icon: '🛢️', name: '原油开采与三级蒸馏', outputItem: 'naphtha',
      tagline: '【时代三最重要起点】原油采油井 → 加压管道 → 原油蒸馏III阶塔(橡胶/沥青/石脑油/燃油) → 石化储罐区',
      nodes: [
        { id: 'n1', col: 0, row: 0, stage: 0, model: 'oil_well',     name: '原油采油井',      workers: 6, cycle: 1.5, inputs: {}, outputs: { crude_oil: 3 }, desc: '钻探抽采地下原油。' },
        { id: 'n2', col: 1, row: 0, stage: 1, model: 'oil_refinery', name: '原油蒸馏III阶塔', workers: 8, cycle: 1.7, inputs: { crude_oil: 2 }, outputs: { naphtha: 3 }, desc: '分馏石脑油、燃料气、沥青与橡胶。' },
        { id: 'n3', col: 2, row: 0, stage: 3, model: 'output_yard',  name: '石化分馏储罐区',  workers: 4, cycle: 1.5, inputs: { naphtha: 2 }, outputs: {}, isOutput: true, productItem: 'naphtha', desc: '全现代石化产业源头。' }
      ],
      edges: [
        { from: 'n1', to: 'n2', item: 'crude_oil', transport: 'pipe' },
        { from: 'n2', to: 'n3', item: 'naphtha',   transport: 'pipe' }
      ]
    },
    e3_asphalt: {
      id: 'e3_asphalt', era: 3, icon: '🛣️', name: '沥青公路', outputItem: 'asphalt',
      tagline: '【时代三路网】上路[原油井→重油沥青塔] + 下路[现代碎石场] → 沥青拌合站 → 高速路沥青库',
      nodes: [
        { id: 'n_oil', col: 0, row: -1, stage: 0, model: 'oil_well',       name: '原油井',       workers: 5, cycle: 1.6, inputs: {}, outputs: { crude_oil: 2 }, desc: '管道输油。' },
        { id: 'n_ref', col: 1, row: -1, stage: 1, model: 'oil_refinery',   name: '重油沥青塔',   workers: 6, cycle: 1.8, inputs: { crude_oil: 2 }, outputs: { asphalt: 2 }, desc: '提取塔底沥青。' },
        { id: 'n_st',  col: 0, row:  1, stage: 0, model: 'clay_pit',       name: '现代碎石场',   workers: 6, cycle: 1.7, inputs: {}, outputs: { stone: 2 }, desc: '级配碎石骨料。' },
        { id: 'n_mix', col: 2, row:  0, stage: 2, model: 'concrete_plant', name: '沥青拌合站',   workers: 7, cycle: 1.9, inputs: { asphalt: 2, stone: 2 }, outputs: { asphalt: 2 }, desc: '高温拌合铺路沥青。' },
        { id: 'n_out', col: 3, row:  0, stage: 3, model: 'output_yard',    name: '高速路沥青库', workers: 4, cycle: 1.5, inputs: { asphalt: 2 }, outputs: {}, isOutput: true, productItem: 'asphalt', desc: '现代立体高速路网材料。' }
      ],
      edges: [
        { from: 'n_oil', to: 'n_ref', item: 'crude_oil', transport: 'pipe' },
        { from: 'n_ref', to: 'n_mix', item: 'asphalt',   transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_st',  to: 'n_mix', item: 'stone',     transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_mix', to: 'n_out', item: 'asphalt',   transport: 'rubber_belt' }
      ]
    },
    e3_rubber_belt: {
      id: 'e3_rubber_belt', era: 3, icon: '➰', name: '橡胶传送带(自动化)', outputItem: 'belt_unit',
      tagline: '【时代三范式跃迁】上路[原油→橡胶] + 下路[钢滚筒+驱动马达] → 传送带自动化厂！',
      nodes: [
        { id: 'n_oil',   col: 0, row: -1.1, stage: 0, model: 'oil_well',      name: '原油采油井',     workers: 6, cycle: 1.6, inputs: {}, outputs: { crude_oil: 3 }, desc: '管道抽采原油。' },
        { id: 'n_ref',   col: 1, row: -1.1, stage: 1, model: 'oil_refinery',  name: '原油蒸馏橡胶厂', workers: 8, cycle: 1.8, inputs: { crude_oil: 2 }, outputs: { rubber: 3 }, desc: '合成耐磨橡胶带面。' },
        { id: 'n_steel', col: 0, row:  0.6, stage: 0, model: 'steel_mill',    name: '连续轧钢厂',     workers: 8, cycle: 1.8, inputs: {}, outputs: { steel: 2 }, desc: '传送带钢架滚筒。' },
        { id: 'n_motor', col: 1, row:  1.4, stage: 1, model: 'steam_factory', name: '驱动马达站',     workers: 6, cycle: 1.9, inputs: { steel: 1 }, outputs: { steam_motor: 1 }, desc: '连续驱动动力。' },
        { id: 'n_beltf', col: 2, row:  0.0, stage: 2, model: 'auto_factory',  name: '传送带自动化厂', workers: 8, cycle: 2.0, inputs: { rubber: 2, steel: 1, steam_motor: 1 }, outputs: { belt_unit: 2 }, desc: '总装24小时高速橡胶传送带！' },
        { id: 'n_out',   col: 3, row:  0.0, stage: 3, model: 'output_yard',   name: '传送带成品库',   workers: 3, cycle: 1.5, inputs: { belt_unit: 2 }, outputs: {}, isOutput: true, productItem: 'belt_unit', desc: '自动化流水线核心构件。' }
      ],
      edges: [
        { from: 'n_oil',   to: 'n_ref',   item: 'crude_oil',   transport: 'pipe' },
        { from: 'n_ref',   to: 'n_beltf', item: 'rubber',      transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_steel', to: 'n_beltf', item: 'steel',       transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_steel', to: 'n_motor', item: 'steel',       transport: 'rubber_belt', bendMode: 'vh' },
        { from: 'n_motor', to: 'n_beltf', item: 'steam_motor', transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_beltf', to: 'n_out',   item: 'belt_unit',   transport: 'rubber_belt' }
      ]
    },
    e3_tnt: {
      id: 'e3_tnt', era: 3, icon: '🧨', name: 'TNT硝化炸药', outputItem: 'tnt',
      tagline: '【时代三挖掘III/武器III】上路[原油→甲苯石脑油] + 下路[硝酸硝石] → TNT硝化合成厂 → 爆破仓库',
      nodes: [
        { id: 'n_oil', col: 0, row: -1, stage: 0, model: 'oil_well',       name: '原油井',        workers: 5, cycle: 1.6, inputs: {}, outputs: { crude_oil: 2 }, desc: '管道输油。' },
        { id: 'n_nap', col: 1, row: -1, stage: 1, model: 'oil_refinery',   name: '石脑油裂解塔',  workers: 6, cycle: 1.8, inputs: { crude_oil: 2 }, outputs: { naphtha: 2 }, desc: '提取芳烃甲苯。' },
        { id: 'n_nit', col: 0, row:  1, stage: 0, model: 'chemical_plant', name: '硝酸硝石厂',    workers: 6, cycle: 1.8, inputs: {}, outputs: { saltpeter: 2 }, desc: '制备浓硝酸。' },
        { id: 'n_tnt', col: 2, row:  0, stage: 2, model: 'chemical_plant', name: 'TNT硝化合成厂', workers: 7, cycle: 2.0, inputs: { naphtha: 2, saltpeter: 2 }, outputs: { tnt: 2 }, desc: '三硝基甲苯连续硝化压装！' },
        { id: 'n_out', col: 3, row:  0, stage: 3, model: 'output_yard',    name: 'TNT爆破仓库',   workers: 3, cycle: 1.5, inputs: { tnt: 2 }, outputs: {}, isOutput: true, productItem: 'tnt', desc: '山地爆破与武器III核心。' }
      ],
      edges: [
        { from: 'n_oil', to: 'n_nap', item: 'crude_oil', transport: 'pipe' },
        { from: 'n_nap', to: 'n_tnt', item: 'naphtha',   transport: 'pipe',        bendMode: 'hv' },
        { from: 'n_nit', to: 'n_tnt', item: 'saltpeter', transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_tnt', to: 'n_out', item: 'tnt',       transport: 'rubber_belt' }
      ]
    },
    e3_medicine: {
      id: 'e3_medicine', era: 3, icon: '💊', name: '有机药物(一级医院)', outputItem: 'medicine',
      tagline: '【时代三医疗】上路[原油→精细石化有机前体] + 下路[无菌玻璃药瓶] → 有机制药厂 → 医院药库',
      nodes: [
        { id: 'n_oil', col: 0, row: -1, stage: 0, model: 'oil_well',     name: '原油井',         workers: 5, cycle: 1.6, inputs: {}, outputs: { crude_oil: 2 }, desc: '石化有机前体。' },
        { id: 'n_nap', col: 1, row: -1, stage: 1, model: 'oil_refinery', name: '精细石化塔',     workers: 6, cycle: 1.8, inputs: { crude_oil: 2 }, outputs: { naphtha: 2 }, desc: '医药级有机中间体。' },
        { id: 'n_gl',  col: 1, row:  1, stage: 1, model: 'glass_kiln',   name: '药用玻璃瓶厂',   workers: 6, cycle: 1.8, inputs: {}, outputs: { glass: 2 }, desc: '无菌安瓿与药瓶。' },
        { id: 'n_med', col: 2, row:  0, stage: 2, model: 'chip_fab',     name: '无菌有机制药厂', workers: 8, cycle: 2.0, inputs: { naphtha: 2, glass: 2 }, outputs: { medicine: 2 }, desc: '合成抗生素并无菌灌装！' },
        { id: 'n_out', col: 3, row:  0, stage: 3, model: 'output_yard',  name: '一级医院药库',   workers: 4, cycle: 1.5, inputs: { medicine: 2 }, outputs: {}, isOutput: true, productItem: 'medicine', desc: '保障城市人口健康。' }
      ],
      edges: [
        { from: 'n_oil', to: 'n_nap', item: 'crude_oil', transport: 'pipe' },
        { from: 'n_nap', to: 'n_med', item: 'naphtha',   transport: 'pipe',        bendMode: 'hv' },
        { from: 'n_gl',  to: 'n_med', item: 'glass',     transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_med', to: 'n_out', item: 'medicine',  transport: 'rubber_belt' }
      ]
    },
    e3_chip: {
      id: 'e3_chip', era: 3, icon: '💾', name: '单片机与电子芯片', outputItem: 'chip',
      tagline: '【时代三半自动化】上路[石英砂→单晶硅] + 中路[原油→塑料基板] + 下路[铜矿→铜导线] → 光刻晶圆厂',
      nodes: [
        { id: 'n_sand',  col: 0, row: -1.6, stage: 0, model: 'sand_pit',       name: '高纯石英砂矿',   workers: 5, cycle: 1.6, inputs: {}, outputs: { sand: 2 }, desc: '电子级二氧化硅。' },
        { id: 'n_si',    col: 1, row: -1.6, stage: 1, model: 'silicon_plant',  name: '单晶硅提纯厂',   workers: 6, cycle: 1.8, inputs: { sand: 2 }, outputs: { silicon: 2 }, desc: '拉制单晶硅片。' },
        { id: 'n_oil',   col: 0, row:  0.0, stage: 0, model: 'oil_well',       name: '原油井',         workers: 5, cycle: 1.6, inputs: {}, outputs: { crude_oil: 2 }, desc: '石化原料。' },
        { id: 'n_plast', col: 1, row:  0.0, stage: 1, model: 'oil_refinery',   name: '石化塑料厂',     workers: 6, cycle: 1.8, inputs: { crude_oil: 2 }, outputs: { plastic: 2 }, desc: '绝缘封装基板。' },
        { id: 'n_cop_m', col: 0, row:  1.6, stage: 0, model: 'copper_mine',    name: '现代铜矿',       workers: 6, cycle: 1.6, inputs: {}, outputs: { copper_ore: 2 }, desc: '电解铜原料。' },
        { id: 'n_wire',  col: 1, row:  1.6, stage: 1, model: 'copper_smelter', name: '精密拉丝厂',     workers: 6, cycle: 1.8, inputs: { copper_ore: 2 }, outputs: { wire: 2 }, desc: '芯片导电引脚。' },
        { id: 'n_fab',   col: 2, row:  0.0, stage: 2, model: 'chip_fab',       name: '光刻晶圆芯片厂', workers: 8, cycle: 2.0, inputs: { silicon: 2, plastic: 2, wire: 2 }, outputs: { chip: 2 }, desc: '光刻封装单片机与芯片！' },
        { id: 'n_out',   col: 3, row:  0.0, stage: 3, model: 'output_yard',    name: '芯片防静电库',   workers: 3, cycle: 1.5, inputs: { chip: 2 }, outputs: {}, isOutput: true, productItem: 'chip', desc: '编程与半自动化核心。' }
      ],
      edges: [
        { from: 'n_sand',  to: 'n_si',    item: 'sand',       transport: 'rubber_belt' },
        { from: 'n_si',    to: 'n_fab',   item: 'silicon',    transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_oil',   to: 'n_plast', item: 'crude_oil',  transport: 'pipe' },
        { from: 'n_plast', to: 'n_fab',   item: 'plastic',    transport: 'rubber_belt' },
        { from: 'n_cop_m', to: 'n_wire',  item: 'copper_ore', transport: 'rubber_belt' },
        { from: 'n_wire',  to: 'n_fab',   item: 'wire',       transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_fab',   to: 'n_out',   item: 'chip',       transport: 'rubber_belt' }
      ]
    },
    e3_solar_panel: {
      id: 'e3_solar_panel', era: 3, icon: '☀️', name: '太阳能光伏板', outputItem: 'solar_panel',
      tagline: '【时代三二级能源】上路[单晶硅电池] + 中路[钢化玻璃] + 下路[汇流铜带] → 光伏封装厂 → 光伏电站阵列',
      nodes: [
        { id: 'n_si',    col: 0, row: -1.4, stage: 1, model: 'silicon_plant', name: '单晶硅电池厂',   workers: 6, cycle: 1.8, inputs: {}, outputs: { silicon: 2 }, desc: '光电转换硅片。' },
        { id: 'n_glass', col: 0, row:  0.0, stage: 1, model: 'glass_kiln',    name: '钢化玻璃厂',     workers: 6, cycle: 1.8, inputs: {}, outputs: { glass: 2 }, desc: '防反射玻璃盖板。' },
        { id: 'n_wire',  col: 0, row:  1.4, stage: 1, model: 'copper_smelter',name: '汇流铜带厂',     workers: 5, cycle: 1.8, inputs: {}, outputs: { wire: 2 }, desc: '导电汇流条。' },
        { id: 'n_sol',   col: 1, row:  0.0, stage: 2, model: 'auto_factory',  name: '光伏组件封装厂', workers: 7, cycle: 2.0, inputs: { silicon: 2, glass: 2, wire: 2 }, outputs: { solar_panel: 2 }, desc: '层压封装太阳能板！' },
        { id: 'n_out',   col: 2, row:  0.0, stage: 3, model: 'output_yard',   name: '光伏电站阵列',   workers: 3, cycle: 1.5, inputs: { solar_panel: 2 }, outputs: {}, isOutput: true, productItem: 'solar_panel', desc: '零排放清洁能源阵列。' }
      ],
      edges: [
        { from: 'n_si',    to: 'n_sol', item: 'silicon',     transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_glass', to: 'n_sol', item: 'glass',       transport: 'rubber_belt' },
        { from: 'n_wire',  to: 'n_sol', item: 'wire',        transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_sol',   to: 'n_out', item: 'solar_panel', transport: 'rubber_belt' }
      ]
    },
    e3_diesel_train: {
      id: 'e3_diesel_train', era: 3, icon: '🚆', name: '内燃机火车', outputItem: 'diesel_train',
      tagline: '【时代三重载铁路】上路[原油→精炼柴油] + 中路[高强钢车体] + 下路[电控芯片] → 内燃机车总装厂',
      nodes: [
        { id: 'n_oil',   col: 0, row: -1.4, stage: 0, model: 'oil_well',     name: '原油井',         workers: 5, cycle: 1.6, inputs: {}, outputs: { crude_oil: 2 }, desc: '管道输油。' },
        { id: 'n_fuel',  col: 1, row: -1.4, stage: 1, model: 'oil_refinery', name: '柴油精炼塔',     workers: 6, cycle: 1.8, inputs: { crude_oil: 2 }, outputs: { fuel: 2 }, desc: '重型内燃机柴油。' },
        { id: 'n_steel', col: 1, row:  0.0, stage: 1, model: 'steel_mill',   name: '现代轧钢厂',     workers: 8, cycle: 1.8, inputs: {}, outputs: { steel: 3 }, desc: '流线型钢制车体。' },
        { id: 'n_chip',  col: 1, row:  1.4, stage: 1, model: 'chip_fab',     name: '列车电控芯片厂', workers: 6, cycle: 1.8, inputs: {}, outputs: { chip: 2 }, desc: '电传动控制系统。' },
        { id: 'n_tr',    col: 2, row:  0.0, stage: 2, model: 'loco_works',   name: '内燃机车总装厂', workers: 10, cycle: 2.3, inputs: { fuel: 2, steel: 3, chip: 2 }, outputs: { diesel_train: 1 }, desc: '总装大马力现代内燃机车！' },
        { id: 'n_out',   col: 3, row:  0.0, stage: 3, model: 'output_yard',  name: '内燃机车编组轨', workers: 4, cycle: 1.7, inputs: { diesel_train: 1 }, outputs: {}, isOutput: true, productItem: 'diesel_train', desc: '高速重载货运干线主力。' }
      ],
      edges: [
        { from: 'n_oil',   to: 'n_fuel', item: 'crude_oil',    transport: 'pipe' },
        { from: 'n_fuel',  to: 'n_tr',   item: 'fuel',         transport: 'pipe',        bendMode: 'hv' },
        { from: 'n_steel', to: 'n_tr',   item: 'steel',        transport: 'rubber_belt' },
        { from: 'n_chip',  to: 'n_tr',   item: 'chip',         transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_tr',    to: 'n_out',  item: 'diesel_train', transport: 'rubber_belt' }
      ]
    },
    e3_car: {
      id: 'e3_car', era: 3, icon: '🚗', name: '燃油汽车', outputItem: 'car',
      tagline: '【时代三现代总装】上路[原油→橡胶轮胎] + 中路[钢材车身] + 下路[车载芯片] → 汽车总装流水线',
      nodes: [
        { id: 'n_oil',   col: 0, row: -1.4, stage: 0, model: 'oil_well',     name: '原油井',         workers: 5, cycle: 1.6, inputs: {}, outputs: { crude_oil: 3 }, desc: '管道直供石化厂。' },
        { id: 'n_ref',   col: 1, row: -1.4, stage: 1, model: 'oil_refinery', name: '石化橡胶炼油厂', workers: 7, cycle: 1.8, inputs: { crude_oil: 2 }, outputs: { rubber: 2 }, desc: '产出轮胎橡胶与燃油。' },
        { id: 'n_steel', col: 1, row:  0.0, stage: 1, model: 'steel_mill',   name: '现代轧钢厂',     workers: 8, cycle: 1.7, inputs: {}, outputs: { steel: 2 }, desc: '冲压汽车底盘车身。' },
        { id: 'n_chip',  col: 1, row:  1.4, stage: 1, model: 'chip_fab',     name: '车载芯片厂',     workers: 6, cycle: 1.8, inputs: {}, outputs: { chip: 2 }, desc: '车载电控仪表。' },
        { id: 'n_auto',  col: 2, row:  0.0, stage: 2, model: 'auto_factory', name: '现代汽车总装厂', workers: 10, cycle: 2.1, inputs: { rubber: 2, steel: 2, chip: 1 }, outputs: { car: 1 }, desc: '传送带高频下线整车！' },
        { id: 'n_out',   col: 3, row:  0.0, stage: 3, model: 'output_yard',  name: '整车发运场',     workers: 4, cycle: 1.6, inputs: { car: 1 }, outputs: {}, isOutput: true, productItem: 'car', desc: '成品汽车列阵区。' }
      ],
      edges: [
        { from: 'n_oil',   to: 'n_ref',  item: 'crude_oil', transport: 'pipe' },
        { from: 'n_ref',   to: 'n_auto', item: 'rubber',    transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_steel', to: 'n_auto', item: 'steel',     transport: 'rubber_belt' },
        { from: 'n_chip',  to: 'n_auto', item: 'chip',      transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_auto',  to: 'n_out',  item: 'car',       transport: 'rubber_belt' }
      ]
    },
    e3_airplane: {
      id: 'e3_airplane', era: 3, icon: '✈️', name: '飞行器 / 飞机', outputItem: 'airplane',
      tagline: '【时代三航空】上路[原油→航空燃油] + 中路[轻质航空合金] + 下路[航电飞控芯片] → 飞机总装机库 → 机场停机坪！',
      nodes: [
        { id: 'n_oil',    col: 0, row: -1.6, stage: 0, model: 'oil_well',        name: '原油井',         workers: 5, cycle: 1.6, inputs: {}, outputs: { crude_oil: 3 }, desc: '管道输油。' },
        { id: 'n_fuel',   col: 1, row: -1.6, stage: 1, model: 'oil_refinery',    name: '航空煤油精炼塔', workers: 7, cycle: 1.8, inputs: { crude_oil: 2 }, outputs: { fuel: 2 }, desc: '高标号航空煤油。' },
        { id: 'n_alloy',  col: 1, row:  0.0, stage: 1, model: 'steel_mill',      name: '航空轻合金厂',   workers: 9, cycle: 1.9, inputs: {}, outputs: { alloy: 3 }, desc: '铝钛轻质机身与涡扇叶片。' },
        { id: 'n_chip',   col: 1, row:  1.6, stage: 1, model: 'chip_fab',        name: '航电飞控芯片厂', workers: 7, cycle: 1.9, inputs: {}, outputs: { chip: 2 }, desc: '雷达导航与飞控计算机。' },
        { id: 'n_hangar', col: 2, row:  0.0, stage: 2, model: 'aircraft_hangar', name: '飞机总装机库',   workers: 14, cycle: 2.5, inputs: { fuel: 2, alloy: 3, chip: 2 }, outputs: { airplane: 1 }, desc: '装配机翼、涡扇引擎与航电，开启空中飞行时代！' },
        { id: 'n_out',    col: 3, row:  0.0, stage: 3, model: 'output_yard',     name: '机场停机坪',     workers: 5, cycle: 1.8, inputs: { airplane: 1 }, outputs: {}, isOutput: true, productItem: 'airplane', desc: '整装待飞的3D现代飞机停机坪！' }
      ],
      edges: [
        { from: 'n_oil',    to: 'n_fuel',   item: 'crude_oil', transport: 'pipe' },
        { from: 'n_fuel',   to: 'n_hangar', item: 'fuel',      transport: 'pipe',        bendMode: 'hv' },
        { from: 'n_alloy',  to: 'n_hangar', item: 'alloy',     transport: 'rubber_belt' },
        { from: 'n_chip',   to: 'n_hangar', item: 'chip',      transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_hangar', to: 'n_out',    item: 'airplane',  transport: 'rubber_belt' }
      ]
    },
    e3_rocket: {
      id: 'e3_rocket', era: 3, icon: '🚀', name: '运载火箭(迈向太空)', outputItem: 'rocket',
      tagline: '【时代三终极毕业】上路[原油→液氧煤油推进剂] + 中路[航天合金箭体] + 下路[制导芯片阵列] → 垂直总装厂 → 航天发射台！',
      nodes: [
        { id: 'n_oil',   col: 0, row: -1.7, stage: 0, model: 'oil_well',     name: '原油井',           workers: 5, cycle: 1.6, inputs: {}, outputs: { crude_oil: 3 }, desc: '火箭煤油原料。' },
        { id: 'n_lox',   col: 1, row: -1.7, stage: 1, model: 'oil_refinery', name: '液氧推进剂化工厂', workers: 8, cycle: 1.8, inputs: { crude_oil: 2 }, outputs: { lox_fuel: 3 }, desc: '液化氧与火箭煤油，低温管道直输。' },
        { id: 'n_alloy', col: 1, row:  0.0, stage: 1, model: 'steel_mill',   name: '航天合金箭体厂',   workers: 10, cycle: 2.0, inputs: {}, outputs: { alloy: 3 }, desc: '耐高温喷管与多级箭体外壳。' },
        { id: 'n_chip',  col: 1, row:  1.7, stage: 1, model: 'chip_fab',     name: '航天制导芯片厂',   workers: 8, cycle: 2.0, inputs: {}, outputs: { chip: 3 }, desc: '抗辐射惯性制导与遥测芯片。' },
        { id: 'n_vab',   col: 2, row:  0.0, stage: 2, model: 'rocket_vab',   name: '火箭垂直总装厂',   workers: 16, cycle: 2.8, inputs: { lox_fuel: 3, alloy: 3, chip: 3 }, outputs: { rocket: 1 }, desc: '垂直吊装多级推进器、整流罩与制导舱，开启时代四太空殖民！' },
        { id: 'n_out',   col: 3, row:  0.0, stage: 3, model: 'output_yard',  name: '航天发射工位',     workers: 6, cycle: 2.2, inputs: { rocket: 1 }, outputs: {}, isOutput: true, productItem: 'rocket', desc: '矗立在发射塔架上的3D运载火箭！' }
      ],
      edges: [
        { from: 'n_oil',   to: 'n_lox', item: 'crude_oil', transport: 'pipe' },
        { from: 'n_lox',   to: 'n_vab', item: 'lox_fuel',  transport: 'pipe',        bendMode: 'hv' },
        { from: 'n_alloy', to: 'n_vab', item: 'alloy',     transport: 'rubber_belt' },
        { from: 'n_chip',  to: 'n_vab', item: 'chip',      transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_vab',   to: 'n_out', item: 'rocket',    transport: 'rubber_belt' }
      ]
    },
    e3_nuclear: {
      id: 'e3_nuclear', era: 3, icon: '☢️', name: '核燃料棒与核电', outputItem: 'fuel_rod',
      tagline: '【时代三核能】上路[深层铀矿→离心浓缩厂] + 下路[特种合金包壳] → 核燃料总装堆(双曲线冷却塔)',
      nodes: [
        { id: 'n_umine', col: 0, row: -1.1, stage: 0, model: 'uranium_mine',  name: '深层铀矿场',   workers: 8, cycle: 1.9, inputs: {}, outputs: { uranium_ore: 2 }, desc: '采掘含铀矿石。' },
        { id: 'n_cent',  col: 1, row: -1.1, stage: 1, model: 'centrifuge',    name: '离心浓缩厂',   workers: 6, cycle: 2.0, inputs: { uranium_ore: 2 }, outputs: { fuel_rod: 2 }, desc: '气体离心浓缩裂变芯块。' },
        { id: 'n_steel', col: 0, row:  1.1, stage: 0, model: 'steel_mill',    name: '特种合金钢厂', workers: 7, cycle: 1.8, inputs: {}, outputs: { steel: 2 }, desc: '耐辐射燃料包壳管。' },
        { id: 'n_nuc',   col: 2, row:  0.0, stage: 2, model: 'nuclear_plant', name: '核燃料总装堆', workers: 8, cycle: 2.2, inputs: { fuel_rod: 2, steel: 2 }, outputs: { fuel_rod: 2 }, desc: '双曲线冷却塔核电站！' },
        { id: 'n_out',   col: 3, row:  0.0, stage: 3, model: 'output_yard',   name: '核能输出母线', workers: 3, cycle: 1.6, inputs: { fuel_rod: 2 }, outputs: {}, isOutput: true, productItem: 'fuel_rod', desc: '海量清洁核电输出。' }
      ],
      edges: [
        { from: 'n_umine', to: 'n_cent', item: 'uranium_ore', transport: 'rubber_belt' },
        { from: 'n_cent',  to: 'n_nuc',  item: 'fuel_rod',    transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_steel', to: 'n_nuc',  item: 'steel',       transport: 'rubber_belt', bendMode: 'hv' },
        { from: 'n_nuc',   to: 'n_out',  item: 'fuel_rod',    transport: 'rubber_belt' }
      ]
    }
  };

  NS.Recipes = { ITEMS, STAGE_META, ERAS, PRODUCTS };
})(window);
