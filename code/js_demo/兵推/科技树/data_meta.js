// 五大社会体制（含存在意义与群星闪耀宣言） + 全局资源表 + 内置最新持久化数据 (v21)
window.REGIMES = [
  {
    "id": "conservative",
    "name": "1. 保守主义",
    "tag": "开局默认激活 · 根脉守望型",
    "icon": "reg_conservative",
    "color": "#d4a373",
    "meaning": "敬畏时间与历史试错沉淀下的智慧，在技术狂飙与剧烈动荡中稳住文化根脉、伦理底线与社会秩序，防止文明在失控的变革中自我撕裂。",
    "prereq": "开局默认拥有 / 社会学：保守主义",
    "rules": "专注内部稳定度、文化凝聚力与自给自足产出加成；对外贸易与外空扩张节奏稳健审慎。",
    "aiBehavior": "偏好稳定与传承，珍视既有秩序与家园防务，不轻易卷入无意义的外部豪赌。",
    "endgame": "作为文明早期的精神锚点，亦可为后续时代转型提供深厚的稳定底蕴。",
    "story": "并非所有的变革都通向天堂，也并非所有的旧物都值得焚毁。那些流传千年的礼法、信仰与乡愁，是先人用无数次血泪试错为后世筑起的堤坝。当技术的狂风吹得一切摇摇欲坠，总要有人沉下心来守住文明的根脉——唯有铭记我们从何而来，才能在浩瀚星海中不至于忘却“何以为人”。",
    "storyResponse": "莫忘来时路，守住文明的锚点。"
  },
  {
    "id": "liberal",
    "name": "2. 自由主义",
    "tag": "多元创新 · 商贸与经济联邦",
    "icon": "reg_liberal",
    "color": "#38bdf8",
    "meaning": "信任个体的尊严、创造力与多元思想，通过释放个体的探索欲与容忍异见，为文明提供源源不断的创新火种与自我纠错的弹性。",
    "prereq": "社会学：自由主义 / 发现其他文明并建交",
    "rules": "解锁自由市场、大宗商品贸易与跨国金融协作；极高商业与创新活力，更容易推动议会与经济合作。",
    "aiBehavior": "看重互利商贸与契约精神，擅长通过经济繁荣与市场吸引力整合跨文明网络。",
    "endgame": "联邦路线：以繁荣的商贸与金融网络凝聚全星系为【单一文明联邦】，捍卫个体自主与自然繁衍的人文尊严。",
    "story": "历史从未由整齐划一的回声推动，真正撬动时代的，往往是某个不被规训的灵魂发出的第一声异见。每一颗独立的头脑都是一座未被开采的星辰。松开束缚它的锁链，允许它去怀疑、去冒险、去按照自己的方式燃烧——因为没有人能预知，下一束照亮全人类的火光，会从哪一个自由的梦里诞生。",
    "storyResponse": "解开枷锁，让亿万种可能自由生长。"
  },
  {
    "id": "authoritarian",
    "name": "3. 集权主义",
    "tag": "铁腕领航 · 危机决断与星际远征",
    "icon": "reg_authoritarian",
    "color": "#ef4444",
    "meaning": "在灭顶危机、资源极度匮乏或跨越代际的超级奇观工程面前，终结无休止的内耗与摇摆，以高度统一的绝对意志与雷霆执行力扛起文明存亡的重担。",
    "prereq": "社会学：集权主义（需经过体制转型期）",
    "rules": "全国总动员、军工优先与跨代际超级工程极速推进；后期演进为【星际殖民主义】，对任何星际远征决议均雷厉风行。",
    "aiBehavior": "果断坚毅，注重绝对安全与战略主动权，面对危机毫不退缩。",
    "endgame": "铁血大一统：以雷霆之势终结星际割据达成【单一文明】，坚持由人类最高意志而非 AI 掌舵文明命运。",
    "story": "当灭顶的风暴逼近海岸，冗长的争吵本身就是一种背叛。有些跨越百年的宏伟蓝图，需要超越一代人私利的绝对远见；有些生死存亡的至暗时刻，需要一只永不动摇的铁腕。将分散的意志熔铸成同一柄利剑，把所有的重担与骂名扛在肩头——既然历史选择了由我们领航，就绝不许这艘巨轮在犹豫中沉没。",
    "storyResponse": "意志归于一处，执行最高指令。"
  },
  {
    "id": "collectivist",
    "name": "4. 集体主义",
    "tag": "万众一心 · 联合巨构与后稀缺共荣",
    "icon": "reg_collectivist",
    "color": "#22c55e",
    "meaning": "超越狭隘孤立的“小我”，将亿万普通人的微小力量编织成改天换地的洪流，让个体在彼此托举中共享荣光、共渡寒冬，不抛弃任何一个同行者。",
    "prereq": "社会学：集体主义（需经过体制转型期）",
    "rules": "全员协同推进行星生态改造、戴森球与太空联合工程，享有极高协作效率与共同体凝聚力。",
    "aiBehavior": "合作意愿强，热衷跨文明科研共建与生态拯救计划，最易携手迈向星际共同体。",
    "endgame": "科技合并与永恒共荣：以领先时代的科技凝聚全文明，解锁【拉普拉斯】托管与【基因工程 II】，建成赤道环世界【伊甸园】。",
    "story": "一滴水离开大海便会干涸，一个人走出人群便难以抵御星际的严寒。当你把“我”汇入“我们”，平凡的双手便能托起遮天蔽日的穹顶，微弱的灯火便能连成改天换地的银河。这里没有被独自留在风雪里的孤魂，因为我们把彼此的后背交给了同胞——亿万颗心跳同频共振之时，连星辰也会为我们让路。",
    "storyResponse": "无人独行，我们共赴荣光。"
  },
  {
    "id": "interstellar",
    "name": "5. 星际共同体",
    "tag": "终局社会形态 · 群星之间的和解",
    "icon": "reg_interstellar",
    "color": "#a78bfa",
    "meaning": "当文明跨越光年、散布于不同恒星与行星之间，超越地域、母星与主义的隔阂，在宇宙尺度下求同存异，让散落星海的人类依然共享同一份归属与守望。",
    "prereq": "终局社会学：星际共同体 / 达成【单一文明】或【单一文明联邦】",
    "rules": "母星与各殖民星系的资源、人口与算力彻底互联协同；不同星球的文化与信念在共同的“人类”之名下和平共存。",
    "aiBehavior": "超越旧日国界与内耗，以整个星际人类共同体的延续与繁荣为最高使命。",
    "endgame": "游戏终局最高社会形态，引领人类在星辰大海中永续传承。",
    "story": "在母星上曾令我们兵戎相见的国界、山海与主义，在距离故乡几十光年的深空回望时，不过是一粒微蓝尘埃上的浅浅折痕。或许我们在不同的星球演化出迥异的生活与信仰，但当冰冷的宇宙凝视我们时，我们共享同一段起源、同一副血脉与同一个名字。分歧不必消失，它终将在更辽阔的星海里达成和解。",
    "storyResponse": "无论身在何方，我们皆是人类。"
  }
];

window.RESOURCES = [
  // 时代一
  { id: "r_wood", name: "原木 / 木板", era: "时代一", cat: "建材", src: "伐木营地 / 锯木厂", use: "1层木屋、烧炭、造船、马车与初级作坊" },
  { id: "r_stone", name: "地表石块 / 抛光石", era: "时代一", cat: "建材", src: "地表拾石 / 露天采石", use: "石制工具（斧/镐/锄）、石屋与石质道路" },
  { id: "r_wellwater", name: "井水 / 淡水", era: "时代一", cat: "民生", src: "挖水井（石制工具附加）", use: "居民饮水、面粉烘焙、酿酒与农业灌溉", isNew: true },
  { id: "r_berry", name: "浆果", era: "时代一", cat: "食品", src: "采集小屋", use: "拓荒初期基础口粮" },
  { id: "r_fish", name: "鱼", era: "时代一", cat: "食品", src: "渔夫小屋", use: "稳定蛋白质口粮、港口渔业基础" },
  { id: "r_charcoal", name: "木炭", era: "时代一", cat: "能源", src: "烧炭窑", use: "早期高温冶铁、烧砖与黑火药原料" },
  { id: "r_claybrick", name: "土砖 / 石砖", era: "时代一", cat: "建材", src: "烧炭窑与砖坯", use: "二级建造（中密度住宅、石质道路）" },
  { id: "r_wheat", name: "小麦 / 面粉 / 面包", era: "时代一", cat: "食品", src: "麦田 / 风车磨坊 / 面包房", use: "中世纪核心主粮、小麦发酵原料" },
  { id: "r_meat", name: "野猪肉 / 畜肉", era: "时代一", cat: "食品", src: "猎人小屋 / 牧牛场", use: "高营养肉食、罐头食品原料" },
  { id: "r_wool", name: "羊毛 / 布匹 / 棉衣", era: "时代一", cat: "消费品", src: "牧羊场 / 织布坊 / 裁缝铺", use: "市民衣物保暖、船帆原料" },
  { id: "r_horse", name: "马匹 / 马车", era: "时代一", cat: "物流", src: "牧马场 / 手工业作坊", use: "马车陆路物流、骑兵军备" },
  { id: "r_cattle", name: "耕牛", era: "时代一", cat: "农业", src: "牧牛场", use: "配合铁犁解锁高效牛耕耕地" },
  { id: "r_ironore", name: "铁矿石 / 铁锭", era: "时代一", cat: "矿产", src: "浅层采矿 / 炼铁高炉", use: "铁制工具、铁质武器、炼钢原料" },
  { id: "r_irontool", name: "铁制工具 / 武器 I", era: "时代一", cat: "装备", src: "铁匠铺", use: "一级挖掘（铁镐）、牛耕铁犁、早期军队" },
  { id: "r_sand", name: "沙子 / 石英砂", era: "时代一", cat: "矿产", src: "一级挖掘（镐子挖掘）", use: "冶炼玻璃、多晶硅提炼与混凝土骨料" },
  { id: "r_glass", name: "玻璃（含窗户）", era: "时代一", cat: "建材", src: "玻璃厂", use: "窗户附属物品、温室、电灯泡、三级建造与挖掘机" },
  { id: "r_gold", name: "金矿 / 黄金", era: "时代一", cat: "金融", src: "一级挖掘 / 黄金冶炼", use: "极高贸易权重硬通货、后期芯片镀金" },
  { id: "r_sail", name: "船帆 / 木质帆船", era: "时代一", cat: "物流", src: "帆布厂 / 造船厂", use: "解锁港口、跨大洲贸易与海上登陆" },
  { id: "r_beer", name: "啤酒 / 发酵乙醇", era: "时代一", cat: "消费品", src: "小麦发酵作坊 / 酒馆", use: "提升市民精神度、后期有机制药消毒剂" },

  // 时代二
  { id: "r_coal", name: "煤炭", era: "时代二", cat: "能源", src: "一级挖掘（石镐挖掘）", use: "炼钢、蒸汽机锅炉、一级火力发电、炼焦" },
  { id: "r_copper", name: "铜矿 / 纯铜 / 铜线", era: "时代二", cat: "矿产", src: "一级挖掘（石镐挖掘）", use: "黄铜、伏打电堆、高压电网、微芯片布线" },
  { id: "r_limestone", name: "石灰石", era: "时代二", cat: "矿产", src: "一级挖掘（石镐挖掘）", use: "烧制水泥、高炉造渣、废气洗涤剂" },
  { id: "r_sulfur", name: "硫矿 / 硫磺", era: "时代二", cat: "矿产", src: "一级挖掘 / 汽提回收", use: "黑火药、合成橡胶硫化、浓硫酸制造" },
  { id: "r_niter", name: "硝石", era: "时代二", cat: "化工", src: "硝石提炼（畜牧业）", use: "黑火药核心氧化剂" },
  { id: "r_lithium", name: "锂矿（锂辉石/碳酸锂）", era: "时代一", cat: "矿产", src: "一级挖掘（石镐挖掘）", use: "制造锂电池储能模块的核心原料", isNew: true },
  { id: "r_libattery", name: "锂电池", era: "时代三", cat: "能源", src: "锂电池工厂（化工厂硫酸）", use: "电网调峰、太阳能储能、移动电子设备电源", isNew: true },
  { id: "r_steel", name: "钢锭 / 钢梁 / 钢轨", era: "时代二", cat: "建材", src: "炼钢厂", use: "三级建筑骨架、铁路、钢船、蒸汽马达与挖掘机" },
  { id: "r_gunpowder", name: "黑火药 / 热武器 II", era: "时代二", cat: "军工", src: "黑火药作坊", use: "二级热武器军队、初级开山爆破" },
  { id: "r_steam", name: "统一蒸汽（取消高低压）", era: "时代二", cat: "能源", src: "统一工业蒸汽锅炉", use: "驱动蒸汽汽轮机发电、海水淡化与石化蒸馏", isNew: true },
  { id: "r_steammotor", name: "蒸汽马达", era: "时代二", cat: "机械", src: "马达组装厂", use: "蒸汽火车、蒸汽马车、蒸汽拖拉机与内燃机前置" },
  { id: "r_cement", name: "水泥 / 钢筋混凝土", era: "时代二", cat: "建材", src: "水泥窑 / 搅拌站", use: "三级高密度住宅、二级液体/气体储罐、核电站外壳" },
  { id: "r_elec", name: "电力（电网）", era: "时代二", cat: "能源", src: "火电 / 太阳能 / 核电", use: "驱动现代工厂、电解槽、照明与算力中心" },
  { id: "r_bulb", name: "电灯泡", era: "时代二", cat: "消费品", src: "灯泡厂", use: "城市夜间照明、提升工业与商业运转效率" },

  // 时代三
  { id: "r_crude", name: "原油", era: "时代三", cat: "石化", src: "抽油机（Oil Pump）", use: "基础蒸馏与一/二/三级分馏总原料、燃油火电" },
  { id: "r_heavyoil", name: "重油", era: "时代三", cat: "石化", src: "原油蒸馏 I 阶段", use: "铺设现代沥青公路、催化裂化原料" },
  { id: "r_asphalt", name: "沥青", era: "时代三", cat: "建材", src: "重油沥青搅拌站", use: "双向多车道高速公路与机场跑道铺设" },
  { id: "r_medoil", name: "中油", era: "时代三", cat: "石化", src: "原油蒸馏 I 阶段", use: "送入蒸馏 II 产出柴油与轻油" },
  { id: "r_diesel", name: "柴油", era: "时代三", cat: "能源", src: "基础蒸馏 / 蒸馏 II / 裂化", use: "内燃机火车、卡车、挖掘机、航空与拖拉机燃料" },
  { id: "r_lightoil", name: "轻油", era: "时代三", cat: "石化", src: "原油蒸馏 II 阶段", use: "送入蒸馏 III 产出石脑油与燃料气" },
  { id: "r_naphtha", name: "石脑油", era: "时代三", cat: "石化", src: "原油蒸馏 III / 裂化", use: "聚合塑料与合成橡胶核心化工母料" },
  { id: "r_fuelgas", name: "燃料气", era: "时代三", cat: "能源", src: "原油蒸馏 III / 裂化", use: "清洁工业锅炉燃料与化工合成" },
  { id: "r_sourwater", name: "酸性水", era: "时代三", cat: "环保", src: "原油蒸馏 I 阶段", use: "送入汽提塔回收氨气、硫磺与净水" },
  { id: "r_brine", name: "工业淡水 / 浓盐水", era: "时代三", cat: "化工", src: "热力海水淡化器", use: "锅炉补水、电解槽制氯气与氢气" },
  { id: "r_cl2", name: "氯气 (Cl2)", era: "时代三", cat: "化工", src: "工业电解槽", use: "聚合塑料制造、氯化法提炼海绵钛" },
  { id: "r_h2", name: "氢气 (H2)", era: "时代三", cat: "化工", src: "工业电解槽", use: "合成氨、原油催化裂化、液氢火箭燃料" },
  { id: "r_n2", name: "氮气 (N2)", era: "时代三", cat: "化工", src: "空气分离塔", use: "与氢气合成氨气" },
  { id: "r_o2", name: "氧气 (O2)", era: "时代三", cat: "化工", src: "空气分离塔", use: "氨氧化制硝酸、炼钢、硫酸与液氧火箭氧化剂" },
  { id: "r_nh3", name: "氨气 (NH3)", era: "时代三", cat: "化工", src: "合成氨工厂 / 汽提回收", use: "制造化肥、浓硝酸、冰箱制冷剂与铀矿提纯" },
  { id: "r_fert", name: "化肥 I / II", era: "时代三", cat: "农业", src: "合成氨工厂", use: "大幅提升灌溉农田与现代温室产量" },
  { id: "r_hno3", name: "浓硝酸 (HNO3)", era: "时代三", cat: "化工", src: "氨氧化硝酸产线", use: "与甲苯、浓硫酸硝化合成 TNT 炸药" },
  { id: "r_toluene", name: "焦炭 / 煤焦油 / 甲苯", era: "时代三", cat: "化工", src: "炼焦厂", use: "高炉焦炭、工业石墨、TNT 核心原料甲苯" },
  { id: "r_acid", name: "浓硫酸 / 氢氟酸", era: "时代三", cat: "化工", src: "强酸工厂", use: "TNT 硝化、铀矿浸出、多晶硅与微芯片蚀刻" },
  { id: "r_tnt", name: "TNT 硝化炸药", era: "时代三", cat: "军工", src: "硝化工厂", use: "三级挖掘（穿山爆破/拆迁）、三级武器（火炮/坦克）" },
  { id: "r_rubber", name: "合成橡胶", era: "时代三", cat: "石化", src: "合成橡胶厂", use: "挖掘机/卡车/汽车/拖拉机轮胎、散料传送带" },
  { id: "r_plastic", name: "工业塑料 / 化纤衣物", era: "时代三", cat: "石化", src: "纤维与聚合塑料厂", use: "微芯片封装、医疗耗材、现代合成纤维服装与消费品" },
  { id: "r_ice", name: "内燃机模块", era: "时代三", cat: "机械", src: "内燃机工厂", use: "内燃机火车、飞机、挖掘机、卡车、坦克核心动力" },
  { id: "r_excavator", name: "现代挖掘机 / 矿卡", era: "时代三", cat: "机械", src: "重工车辆装配厂", use: "二级挖掘（深层钛矿/大土方工程/填海造陆）" },
  { id: "r_plane", name: "小型客机 / 大型客机", era: "时代三", cat: "物流", src: "飞机制造厂", use: "跨洲客运与高价值快速航空货运", isNew: true },
  { id: "r_med", name: "有机药物 / 抗生素", era: "时代三", cat: "民生", src: "有机制药厂", use: "供给一级医院，提高市民寿命上限与工作年限" },
  { id: "r_polysi", name: "电子级多晶硅 / 硅片", era: "时代三", cat: "电子", src: "多晶硅还原炉", use: "太阳能光伏板、单片机与洁净室微芯片基底" },
  { id: "r_mcu", name: "单片机控制器", era: "时代三", cat: "电子", src: "电子装配厂", use: "工厂半自动化改造（人力需求直接减半）" },
  { id: "r_chip", name: "微芯片", era: "时代三", cat: "电子", src: "洁净室晶圆厂", use: "通用计算机、全自动产线、核聚变控制与太空火箭" },
  { id: "r_ti_ore", name: "钛矿（钛铁矿）", era: "时代三", cat: "矿产", src: "钛矿采集场（二级挖掘）", use: "氯化还原冶炼海绵钛与钛合金的原矿", isNew: true },
  { id: "r_titanium", name: "海绵钛 / 钛合金", era: "时代三", cat: "建材", src: "钛合金冶炼厂", use: "大型客机结构、核聚变约束腔、太空火箭箭体" },
  { id: "r_u_ore", name: "铀矿原矿", era: "时代三", cat: "核能", src: "铀矿开采场", use: "送入铀同位素富集厂分离各类铀同位素" },
  { id: "r_leu", name: "低浓铀 (LEU)", era: "时代三", cat: "核能", src: "铀同位素富集厂", use: "供给一级低效能裂变核电站发电" },
  { id: "r_heu", name: "高浓铀 (HEU U235)", era: "时代三", cat: "军工", src: "铀同位素富集厂", use: "供给曼哈顿计划制造战略铀弹（无钚简化）" },
  { id: "r_u238", name: "贫铀 (U238) / 乏燃料", era: "时代三", cat: "核能", src: "富集厂 / 一级核电站", use: "经后处理直接供给 U238 快中子堆高效发电" },
  { id: "r_sat", name: "太空火箭 / 人造卫星", era: "时代三", cat: "航天", src: "火箭发射场", use: "解锁星球全局视野，开启时代四/五太空殖民" }
];

window.RESOURCES.push(
  // 时代三补充
  { id: "r_radio_iot", name: "无线电 / 物联网模块", era: "时代三", cat: "电子", src: "无线电 / 移动通讯 / 物联网", use: "无人机空管、客运飞机导航与智慧城市调度", isNew: true },
  { id: "r_drone", name: "工业物流无人机", era: "时代三", cat: "物流", src: "无人机基站（时代三）", use: "无视地形水域全城空运、外星无人机集群前置", isNew: true },
  { id: "r_tbm", name: "重型盾构机", era: "时代三", cat: "机械", src: "盾构机装配厂", use: "山体穿山隧道、地下星球轨道干线掘进", isNew: true },
  { id: "r_ai_omnic", name: "LLM 算力 / 智械机器人", era: "时代三", cat: "电子", src: "人工智能 LLM / 世界模型", use: "大幅加速科研工程，智械实现近零人力自动化", isNew: true },
  { id: "r_gps", name: "GPS 导航卫星星座", era: "时代三", cat: "航天", src: "火箭发射场", use: "永久无迷雾全局视野、行星改造学前置", isNew: true },

  // 时代四：星际殖民与伊甸园
  { id: "r_cnt", name: "石墨烯 / 碳纳米管", era: "时代四", cat: "航天", src: "碳纳米管产线", use: "建造太空电梯缆索、近地空间站与轻质航天框架", isNew: true },
  { id: "r_ht_parts", name: "特种聚合物 / 高科技组件", era: "时代四", cat: "航天", src: "高科技装配厂", use: "模块化生态穹顶、行星改造设施与外星前哨", isNew: true },
  { id: "r_superheavy", name: "准稳定岛同位素 / 拓扑常温超导", era: "时代四", cat: "前沿", src: "超重元素合成炉（百万年级半衰期）", use: "利用相对论电子效应构建拓扑超导平带：常温超导电网、量子存储与中子鞘梭内衬", isNew: true },
  { id: "r_he3", name: "氦-3 (He-3)", era: "时代四", cat: "能源", src: "月球基地采矿", use: "可控核聚变核心战略燃料（地球稀缺）", isNew: true },
  { id: "r_qchip", name: "量子计算核心", era: "时代四", cat: "电子", src: "量子计算机", use: "AI 极致算力，推演曲率航行、虫洞与量子传送门", isNew: true },
  { id: "r_antimatter", name: "反物质（三级能源）", era: "时代四", cat: "能源", src: "微型粒子对撞机", use: "超越核能的三级能源，超光速曲率飞行核心动力", isNew: true },
  { id: "r_droplet", name: "奇异核凝聚态膜 / 中子鞘梭（240吨/A320级）", era: "时代四", cat: "前沿", src: "量子引力约束腔（奇异滴压延+0.16kg反物质）", use: "奇异夸克自稳不炸+超导微型力场（静态零耗/动态供能），硬扛曲率泡时空畸变", isNew: true },
  { id: "r_ghg", name: "温室气体 (SF6 / NF3)", era: "时代四", cat: "生态", src: "SF6 / NF3 温室工厂", use: "排放至候选星球大气，实时抬升全球气温与气压", isNew: true },
  { id: "r_compost", name: "有机堆肥 / 基因林种", era: "时代四", cat: "生态", src: "堆肥厂 / 无人机集群", use: "改良外星土壤并自动播撒针叶/阔叶林产氧", isNew: true },
  { id: "r_warper", name: "负能量场发生器 / 曲率飞船", era: "时代四", cat: "航天", src: "阿库别瑞曲率船坞", use: "反物质负能量+超导线圈+量子闭环调控，前往目标星系建立前哨站", isNew: true },
  { id: "r_star_ti", name: "星际特种钛合金", era: "时代四", cat: "建材", src: "真空轨道钛合金炉", use: "深空空间站、太空电梯与星际舰船骨架", isNew: true },
  { id: "r_nanobot", name: "纳米机器人", era: "时代四", cat: "前沿", src: "纳米装配厂（碳纳米管+高分子+智械）", use: "分子级精密制造与基因工程核心前置", isNew: true },
  { id: "r_qmem", name: "量子存储阵列 / 超导线圈阵列", era: "时代四", cat: "前沿", src: "超重稳定岛常温超导产线", use: "量子计算机存储单元（存储物质量子信息）+ 核膜内侧曲率泡调制", isNew: true },
  { id: "r_dyson", name: "戴森球节点 / 戴森壳组件", era: "时代四", cat: "能源", src: "四级能源：戴森球巨构工程", use: "承接太阳帆戴森云，包裹恒星获取无限能源，供能反物质、拉普拉斯与伊甸园", isNew: true },
  { id: "r_infoworm", name: "微观信息虫洞 / 量子场解离剥离装置", era: "时代四", cat: "航天", src: "统一场论量子通讯与传送工程", use: "遵循量子信息守恒（无克隆伦理问题）+ 贝肯斯坦带宽分级（单人➔百万移民）", isNew: true },
  { id: "r_server_bs", name: "服务器与基站", era: "时代三", cat: "电子", src: "物联网基建", use: "支撑卫星网络与 GPS 通信及智慧城市调度", isNew: true },
  { id: "r_tpu", name: "算力 TPU 矩阵", era: "时代三", cat: "电子", src: "硅片与微芯片", use: "人工智能 LLM 训练与推理核心算力建筑", isNew: true },
  { id: "r_am_bomb", name: "反物质弹（行星毁灭级）", era: "时代四", cat: "军工", src: "曼哈顿计划 + 反物质", use: "终局战略武器，一发可炸毁半颗星球", isNew: true },
  { id: "r_high_atom", name: "高原子材料（奇异夸克滴原胚）", era: "时代四", cat: "前沿", src: "巨型粒子加速器（QGP 奇异化轰击）", use: "零外部压力下自稳的奇异物质原胚，用于曲率泡理论与压延中子鞘梭核膜", isNew: true },
  { id: "r_dt_laplace", name: "数字孪生镜像 / 拉普拉斯量子中枢", era: "时代四", cat: "电子", src: "行星级数字孪生 / 超级世界模型：拉普拉斯", use: "1:1 预测局部星球未来并全自动接管数字城市与流水线，令 GDP 指标退役", isNew: true },
  { id: "r_gene2_ascend", name: "基因重写模组 / 硅基飞升躯体", era: "时代四", cat: "前沿", src: "基因工程 II：底层代码重构", use: "放弃原始生育实现绝对永生与自我进化，自由选择碳基伊甸园或硅基深空探索", isNew: true },
  { id: "r_eden_sector", name: "高分子重构组件 / 赤道环世界生态格", era: "时代四", cat: "航天", src: "巨构衍生自动化工厂", use: "外星高分子工业建筑重构、四代树状生态塔与赤道环世界模块化拼图建造", isNew: true }
);


// ==================== 独立持久化增量修改文件 (window.PERSISTENT_DATA · 已内置最新数据) ====================
window.PERSISTENT_DATA = {
  "fileName": "persistent_delta_data.json",
  "version": "v21",
  "updatedAt": "2026-11-29T14:23:00.815Z",
  "eraNotes": {},
  "regimeGlobalNote": "",
  "techNotes": {
    "e1_wood": {
      "status": "keep",
      "note": "补充配方/资源：伐木营地，锯木厂，胡林人小屋"
    },
    "e1_cloth": {
      "status": "keep",
      "note": "需要拆分为两个科技：手工业；马车与驿站\n"
    },
    "e2_storage2": {
      "status": "keep",
      "note": "需要拆分为两个科技：液体及气体存储，液体及气体管道"
    },
    "e3_crack": {
      "status": "keep",
      "note": "需要确定产物有哪些"
    }
  },
  "regimeNotes": {},
  "resNotes": {},
  "customResources": []
};

// ==================== 独立 Demo 队列与开发视角文件 (window.DEMO_QUEUE_DATA · 已内置最新数据) ====================
window.DEMO_QUEUE_DATA = {
  "fileName": "demo_queue_data.json",
  "version": "v21",
  "updatedAt": "2026-11-29T14:23:00.815Z",
  "queue": [
    {
      "id": "dq_tech_e1_berry_1795960335942",
      "targetType": "tech",
      "targetId": "e1_berry",
      "targetTitle": "浆果采集",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T13:52:15.942Z",
      "updatedAt": "2026-11-29T13:52:15.942Z"
    },
    {
      "id": "dq_tech_e1_cloth_1795960577007",
      "targetType": "tech",
      "targetId": "e1_cloth",
      "targetTitle": "手工业：织布、棉衣与马车",
      "era": "era1",
      "devStatus": "queued",
      "queueNote": "马车物流与驿站",
      "createdAt": "2026-11-29T13:56:17.007Z",
      "updatedAt": "2026-11-29T13:56:45.482Z"
    },
    {
      "id": "dq_tech_e1_wood_1795960535614",
      "targetType": "tech",
      "targetId": "e1_wood",
      "targetTitle": "伐木与木板",
      "era": "era1",
      "devStatus": "queued",
      "queueNote": "伐木营地最近的小城镇",
      "createdAt": "2026-11-29T13:55:35.614Z",
      "updatedAt": "2026-11-29T13:57:37.396Z"
    },
    {
      "id": "dq_tech_e1_storage1_1795960385317",
      "targetType": "tech",
      "targetId": "e1_storage1",
      "targetTitle": "一级存储技术（固体仓库）",
      "era": "era1",
      "devStatus": "queued",
      "queueNote": "存储与取存储逻辑",
      "createdAt": "2026-11-29T13:53:05.317Z",
      "updatedAt": "2026-11-29T13:56:35.774Z"
    },
    {
      "id": "dq_tech_e1_build1_1795960360997",
      "targetType": "tech",
      "targetId": "e1_build1",
      "targetTitle": "建造技术 I：木制建筑",
      "era": "era1",
      "devStatus": "queued",
      "queueNote": "城镇建设开发；3个AI开发",
      "createdAt": "2026-11-29T13:52:40.997Z",
      "updatedAt": "2026-11-29T14:14:01.893Z"
    },
    {
      "id": "dq_tech_e1_stone_tool_1795960380573",
      "targetType": "tech",
      "targetId": "e1_stone_tool",
      "targetTitle": "石制工具与抛光技术",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T13:53:00.573Z",
      "updatedAt": "2026-11-29T13:53:00.573Z"
    },
    {
      "id": "dq_tech_e1_wheat_1795960431526",
      "targetType": "tech",
      "targetId": "e1_wheat",
      "targetTitle": "小麦、面粉与面包",
      "era": "era1",
      "devStatus": "queued",
      "queueNote": "小麦麦田在小镇的UI",
      "createdAt": "2026-11-29T13:53:51.526Z",
      "updatedAt": "2026-11-29T13:54:05.221Z"
    },
    {
      "id": "dq_tech_e1_ferment_1795960538134",
      "targetType": "tech",
      "targetId": "e1_ferment",
      "targetTitle": "小麦发酵与酒馆",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T13:55:38.134Z",
      "updatedAt": "2026-11-29T13:55:38.134Z"
    },
    {
      "id": "dq_tech_e1_charcoal_1795960539630",
      "targetType": "tech",
      "targetId": "e1_charcoal",
      "targetTitle": "烧炭窑与砖坯",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T13:55:39.630Z",
      "updatedAt": "2026-11-29T13:55:39.630Z"
    },
    {
      "id": "dq_tech_e1_fish_1795960542182",
      "targetType": "tech",
      "targetId": "e1_fish",
      "targetTitle": "渔屋",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T13:55:42.182Z",
      "updatedAt": "2026-11-29T13:55:42.182Z"
    },
    {
      "id": "dq_tech_e1_hunt_1795960547894",
      "targetType": "tech",
      "targetId": "e1_hunt",
      "targetTitle": "野猪狩猎与肉铺",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T13:55:47.894Z",
      "updatedAt": "2026-11-29T13:55:47.894Z"
    },
    {
      "id": "dq_tech_e1_mine1_1795960555070",
      "targetType": "tech",
      "targetId": "e1_mine1",
      "targetTitle": "一级挖掘技术（石镐挖掘）",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T13:55:55.070Z",
      "updatedAt": "2026-11-29T13:55:55.070Z"
    },
    {
      "id": "dq_tech_e1_smelt_1795960557086",
      "targetType": "tech",
      "targetId": "e1_smelt",
      "targetTitle": "冶炼技术 I（低温烧砖）",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T13:55:57.086Z",
      "updatedAt": "2026-11-29T13:55:57.086Z"
    },
    {
      "id": "dq_tech_e1_livestock_1795960562007",
      "targetType": "tech",
      "targetId": "e1_livestock",
      "targetTitle": "畜牧业",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T13:56:02.007Z",
      "updatedAt": "2026-11-29T13:56:02.007Z"
    },
    {
      "id": "dq_tech_e1_build2_1795960566110",
      "targetType": "tech",
      "targetId": "e1_build2",
      "targetTitle": "建造技术 II：石质砖瓦",
      "era": "era1",
      "devStatus": "queued",
      "queueNote": "",
      "createdAt": "2026-11-29T13:56:06.110Z",
      "updatedAt": "2026-11-29T13:56:06.110Z"
    },
    {
      "id": "dq_tech_e1_smelt2_1795960732127",
      "targetType": "tech",
      "targetId": "e1_smelt2",
      "targetTitle": "冶炼技术 II（铁器与高炉）",
      "era": "era1",
      "devStatus": "queued",
      "queueNote": "",
      "createdAt": "2026-11-29T13:58:52.127Z",
      "updatedAt": "2026-11-29T13:58:52.127Z"
    },
    {
      "id": "dq_tech_e1_plow_1795960744935",
      "targetType": "tech",
      "targetId": "e1_plow",
      "targetTitle": "牛耕耕地",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T13:59:04.935Z",
      "updatedAt": "2026-11-29T13:59:04.935Z"
    },
    {
      "id": "dq_tech_e1_sail_1795960750919",
      "targetType": "tech",
      "targetId": "e1_sail",
      "targetTitle": "帆船",
      "era": "era1",
      "devStatus": "queued",
      "queueNote": "",
      "createdAt": "2026-11-29T13:59:10.919Z",
      "updatedAt": "2026-11-29T13:59:10.919Z"
    },
    {
      "id": "dq_tech_e1_glass_1795960896480",
      "targetType": "tech",
      "targetId": "e1_glass",
      "targetTitle": "沙子冶炼与玻璃（含窗户）",
      "era": "era1",
      "devStatus": "queued",
      "queueNote": "",
      "createdAt": "2026-11-29T14:01:36.480Z",
      "updatedAt": "2026-11-29T14:01:36.480Z"
    },
    {
      "id": "dq_tech_e1_gold_1795960963025",
      "targetType": "tech",
      "targetId": "e1_gold",
      "targetTitle": "黄金冶炼与高权重贸易",
      "era": "era1",
      "devStatus": "queued",
      "queueNote": "",
      "createdAt": "2026-11-29T14:02:43.025Z",
      "updatedAt": "2026-11-29T14:02:50.713Z"
    },
    {
      "id": "dq_tech_e1_port_1795960993689",
      "targetType": "tech",
      "targetId": "e1_port",
      "targetTitle": "港口与航海",
      "era": "era1",
      "devStatus": "queued",
      "queueNote": "",
      "createdAt": "2026-11-29T14:03:13.689Z",
      "updatedAt": "2026-11-29T14:03:13.689Z"
    },
    {
      "id": "dq_tech_e1_regime_1795961028641",
      "targetType": "tech",
      "targetId": "e1_regime",
      "targetTitle": "社会体制（跨入时代二标志）",
      "era": "era1",
      "devStatus": "queued",
      "queueNote": "政府系统，学校系统，贸易系统，军事系统",
      "createdAt": "2026-11-29T14:03:48.641Z",
      "updatedAt": "2026-11-29T14:03:52.587Z"
    },
    {
      "id": "dq_tech_e2_sulfur_1795961196418",
      "targetType": "tech",
      "targetId": "e2_sulfur",
      "targetTitle": "硝石提炼",
      "era": "era2",
      "devStatus": "queued",
      "queueNote": "需要确认建筑",
      "createdAt": "2026-11-29T14:06:36.418Z",
      "updatedAt": "2026-11-29T14:06:41.590Z"
    },
    {
      "id": "dq_tech_e2_steel_1795961209770",
      "targetType": "tech",
      "targetId": "e2_steel",
      "targetTitle": "钢梁冶炼",
      "era": "era2",
      "devStatus": "queued",
      "queueNote": "跟中世纪的自动化流水线一起开发",
      "createdAt": "2026-11-29T14:06:49.770Z",
      "updatedAt": "2026-11-29T14:07:01.061Z"
    },
    {
      "id": "dq_tech_e2_gunpowder_1795961228042",
      "targetType": "tech",
      "targetId": "e2_gunpowder",
      "targetTitle": "黑火药与热武器（武器 II）",
      "era": "era4",
      "devStatus": "developed",
      "queueNote": "",
      "createdAt": "2026-11-29T14:07:08.042Z",
      "updatedAt": "2026-11-29T14:07:08.042Z"
    },
    {
      "id": "dq_tech_e2_greenhouse_1795961247450",
      "targetType": "tech",
      "targetId": "e2_greenhouse",
      "targetTitle": "基础农耕与现代温室",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T14:07:27.450Z",
      "updatedAt": "2026-11-29T14:07:27.450Z"
    },
    {
      "id": "dq_tech_e2_build3_1795961255211",
      "targetType": "tech",
      "targetId": "e2_build3",
      "targetTitle": "建造技术 III：水泥与钢筋混凝土",
      "era": "era2",
      "devStatus": "queued",
      "queueNote": "需要现代建筑",
      "createdAt": "2026-11-29T14:07:35.211Z",
      "updatedAt": "2026-11-29T14:07:55.264Z"
    },
    {
      "id": "dq_tech_e2_steam_1795961327355",
      "targetType": "tech",
      "targetId": "e2_steam",
      "targetTitle": "蒸汽马达与蒸汽机",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T14:08:47.355Z",
      "updatedAt": "2026-11-29T14:08:47.355Z"
    },
    {
      "id": "dq_tech_e2_boiler_1795961333883",
      "targetType": "tech",
      "targetId": "e2_boiler",
      "targetTitle": "锅炉与蒸汽发电",
      "era": "era2",
      "devStatus": "queued",
      "queueNote": "现代流水线的开端",
      "createdAt": "2026-11-29T14:08:53.883Z",
      "updatedAt": "2026-11-29T14:09:02.512Z"
    },
    {
      "id": "dq_tech_e2_steelship_1795961348347",
      "targetType": "tech",
      "targetId": "e2_steelship",
      "targetTitle": "钢制舰船（蒸汽船：货轮与战船）",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T14:09:08.347Z",
      "updatedAt": "2026-11-29T14:09:08.347Z"
    },
    {
      "id": "dq_tech_e2_train_1795961350815",
      "targetType": "tech",
      "targetId": "e2_train",
      "targetTitle": "蒸汽火车与铁路网",
      "era": "era2",
      "devStatus": "queued",
      "queueNote": "火车与铁路运输",
      "createdAt": "2026-11-29T14:09:10.815Z",
      "updatedAt": "2026-11-29T14:09:22.919Z"
    },
    {
      "id": "dq_tech_e2_power1_1795961374027",
      "targetType": "tech",
      "targetId": "e2_power1",
      "targetTitle": "一级能源技术（燃煤/燃油火电）",
      "era": "era2",
      "devStatus": "queued",
      "queueNote": "",
      "createdAt": "2026-11-29T14:09:34.027Z",
      "updatedAt": "2026-11-29T14:09:34.027Z"
    },
    {
      "id": "dq_tech_e2_bulb_1795961377595",
      "targetType": "tech",
      "targetId": "e2_bulb",
      "targetTitle": "电灯泡与城市照明（跨入时代三标志）",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "夜晚建筑灯火UI",
      "createdAt": "2026-11-29T14:09:37.595Z",
      "updatedAt": "2026-11-29T14:09:54.543Z"
    },
    {
      "id": "dq_tech_e3_oil_1795961399131",
      "targetType": "tech",
      "targetId": "e3_oil",
      "targetTitle": "原油开采",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "第三实际最重要的",
      "createdAt": "2026-11-29T14:09:59.131Z",
      "updatedAt": "2026-11-29T14:10:07.864Z"
    },
    {
      "id": "dq_tech_e3_asphalt_1795961433379",
      "targetType": "tech",
      "targetId": "e3_asphalt",
      "targetTitle": "沥青公路与现代立体路网",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "现代道路体系",
      "createdAt": "2026-11-29T14:10:33.379Z",
      "updatedAt": "2026-11-29T14:10:37.510Z"
    },
    {
      "id": "dq_tech_e3_plane_1795961451252",
      "targetType": "tech",
      "targetId": "e3_plane",
      "targetTitle": "飞行器",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "设计空中飞行算法",
      "createdAt": "2026-11-29T14:10:51.252Z",
      "updatedAt": "2026-11-29T14:11:00.600Z"
    },
    {
      "id": "dq_tech_e3_dtrain_1795961474427",
      "targetType": "tech",
      "targetId": "e3_dtrain",
      "targetTitle": "内燃机火车",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T14:11:14.427Z",
      "updatedAt": "2026-11-29T14:11:14.427Z"
    },
    {
      "id": "dq_tech_e3_mcu_1795961480740",
      "targetType": "tech",
      "targetId": "e3_mcu",
      "targetTitle": "编程与单片机（半自动化）",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "半自动化",
      "createdAt": "2026-11-29T14:11:20.740Z",
      "updatedAt": "2026-11-29T14:11:34.349Z"
    },
    {
      "id": "dq_tech_e3_city_recycle_1795961515796",
      "targetType": "tech",
      "targetId": "e3_city_recycle",
      "targetTitle": "城市补给与垃圾回收中心",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "垃圾机制与回收机制",
      "createdAt": "2026-11-29T14:11:55.796Z",
      "updatedAt": "2026-11-29T14:12:10.277Z"
    },
    {
      "id": "dq_tech_e3_sour_1795961502431",
      "targetType": "tech",
      "targetId": "e3_sour",
      "targetTitle": "酸性水汽提与废气洗涤",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "",
      "createdAt": "2026-11-29T14:11:42.431Z",
      "updatedAt": "2026-11-29T14:11:42.431Z"
    },
    {
      "id": "dq_tech_e3_tnt_1795961504901",
      "targetType": "tech",
      "targetId": "e3_tnt",
      "targetTitle": "TNT 硝化炸药（挖掘 III / 武器 III）",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "",
      "createdAt": "2026-11-29T14:11:44.901Z",
      "updatedAt": "2026-11-29T14:11:44.901Z"
    },
    {
      "id": "dq_tech_e3_solar_1795961511108",
      "targetType": "tech",
      "targetId": "e3_solar",
      "targetTitle": "二级能源：太阳能光伏板",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "",
      "createdAt": "2026-11-29T14:11:51.108Z",
      "updatedAt": "2026-11-29T14:11:51.108Z"
    },
    {
      "id": "dq_tech_e3_dist3_1795961514348",
      "targetType": "tech",
      "targetId": "e3_dist3",
      "targetTitle": "原油蒸馏 III 阶段（石脑油/燃料气）",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "",
      "createdAt": "2026-11-29T14:11:54.348Z",
      "updatedAt": "2026-11-29T14:11:54.348Z"
    },
    {
      "id": "dq_tech_e3_med_1795961570508",
      "targetType": "tech",
      "targetId": "e3_med",
      "targetTitle": "有机药物与一级医院",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "医院机制",
      "createdAt": "2026-11-29T14:12:50.508Z",
      "updatedAt": "2026-11-29T14:12:55.910Z"
    },
    {
      "id": "dq_tech_e3_conveyor_1795961579644",
      "targetType": "tech",
      "targetId": "e3_conveyor",
      "targetTitle": "传送带与管道自动化网络",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "自动化流水线",
      "createdAt": "2026-11-29T14:12:59.644Z",
      "updatedAt": "2026-11-29T14:13:03.825Z"
    },
    {
      "id": "dq_tech_e3_mine2_1795961596148",
      "targetType": "tech",
      "targetId": "e3_mine2",
      "targetTitle": "二级挖掘技术（挖掘机与车辆）",
      "era": "era3",
      "devStatus": "developed",
      "queueNote": "",
      "createdAt": "2026-11-29T14:13:16.148Z",
      "updatedAt": "2026-11-29T14:13:19.100Z"
    },
    {
      "id": "dq_tech_e3_chip_1795961606092",
      "targetType": "tech",
      "targetId": "e3_chip",
      "targetTitle": "硅片与微芯片（通用计算机）",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "梳理清楚整个流程",
      "createdAt": "2026-11-29T14:13:26.092Z",
      "updatedAt": "2026-11-29T14:13:34.485Z"
    },
    {
      "id": "dq_tech_t_mobile_1795961680932",
      "targetType": "tech",
      "targetId": "t_mobile",
      "targetTitle": "移动通讯",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "服务器梳理清楚",
      "createdAt": "2026-11-29T14:14:40.932Z",
      "updatedAt": "2026-11-29T14:14:52.279Z"
    },
    {
      "id": "dq_tech_e3_aviation_1795961704085",
      "targetType": "tech",
      "targetId": "e3_aviation",
      "targetTitle": "客运飞机与机场跑道",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "飞机及飞机跑道",
      "createdAt": "2026-11-29T14:15:04.085Z",
      "updatedAt": "2026-11-29T14:15:16.216Z"
    },
    {
      "id": "dq_tech_e3_drone_net_1795961730661",
      "targetType": "tech",
      "targetId": "e3_drone_net",
      "targetTitle": "无人机物流网",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "无人机网络，非常重要",
      "createdAt": "2026-11-29T14:15:30.661Z",
      "updatedAt": "2026-11-29T14:15:38.094Z"
    },
    {
      "id": "dq_tech_e3_tbm_1795961742901",
      "targetType": "tech",
      "targetId": "e3_tbm",
      "targetTitle": "盾构机（山体隧道工程）",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "挖掘山路",
      "createdAt": "2026-11-29T14:15:42.901Z",
      "updatedAt": "2026-11-29T14:15:49.763Z"
    },
    {
      "id": "dq_tech_e3_manhattan_1795961753590",
      "targetType": "tech",
      "targetId": "e3_manhattan",
      "targetTitle": "曼哈顿计划与核武器",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "核武器打击",
      "createdAt": "2026-11-29T14:15:53.590Z",
      "updatedAt": "2026-11-29T14:15:57.861Z"
    },
    {
      "id": "dq_tech_e3_rocket_1795961770214",
      "targetType": "tech",
      "targetId": "e3_rocket",
      "targetTitle": "太空火箭与人造卫星（跨入时代四标志）",
      "era": "era3",
      "devStatus": "queued",
      "queueNote": "火箭工业流程",
      "createdAt": "2026-11-29T14:16:10.214Z",
      "updatedAt": "2026-11-29T14:16:20.484Z"
    },
    {
      "id": "dq_tech_e4_dome_1795961803645",
      "targetType": "tech",
      "targetId": "e4_dome",
      "targetTitle": "模块化穹顶",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "穹顶",
      "createdAt": "2026-11-29T14:16:43.645Z",
      "updatedAt": "2026-11-29T14:16:46.434Z"
    },
    {
      "id": "dq_tech_e4_elevator_1795961819149",
      "targetType": "tech",
      "targetId": "e4_elevator",
      "targetTitle": "太空电梯与近地空间站",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "地球空间站与天空电梯",
      "createdAt": "2026-11-29T14:16:59.149Z",
      "updatedAt": "2026-11-29T14:17:06.054Z"
    },
    {
      "id": "dq_tech_e4_lunar_1795961834382",
      "targetType": "tech",
      "targetId": "e4_lunar",
      "targetTitle": "月球基地与氦-3采集",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "引入月球与太阳系以及半人马阿尔法",
      "createdAt": "2026-11-29T14:17:14.382Z",
      "updatedAt": "2026-11-29T14:17:26.773Z"
    },
    {
      "id": "dq_tech_e4_solar_sail_1795961851054",
      "targetType": "tech",
      "targetId": "e4_solar_sail",
      "targetTitle": "太阳帆计划（前期恒星能源）",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "戴森球",
      "createdAt": "2026-11-29T14:17:31.054Z",
      "updatedAt": "2026-11-29T14:17:33.933Z"
    },
    {
      "id": "dq_tech_e4_ghg_1795961865142",
      "targetType": "tech",
      "targetId": "e4_ghg",
      "targetTitle": "温室气体发生器 (SF6)",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "行星环境系统",
      "createdAt": "2026-11-29T14:17:45.142Z",
      "updatedAt": "2026-11-29T14:17:50.239Z"
    },
    {
      "id": "dq_tech_e4_digital_twin_1795961880550",
      "targetType": "tech",
      "targetId": "e4_digital_twin",
      "targetTitle": "行星级数字孪生 (Digital Twin)",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "数字孪生系统",
      "createdAt": "2026-11-29T14:18:00.550Z",
      "updatedAt": "2026-11-29T14:18:04.491Z"
    },
    {
      "id": "dq_tech_e4_accelerator_1795961913550",
      "targetType": "tech",
      "targetId": "e4_accelerator",
      "targetTitle": "巨型粒子加速器",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "奇观",
      "createdAt": "2026-11-29T14:18:33.550Z",
      "updatedAt": "2026-11-29T14:18:38.471Z"
    },
    {
      "id": "dq_tech_e4_antimatter_1795961938478",
      "targetType": "tech",
      "targetId": "e4_antimatter",
      "targetTitle": "微型粒子对撞机与反物质",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "梳理反物质形成",
      "createdAt": "2026-11-29T14:18:58.478Z",
      "updatedAt": "2026-11-29T14:19:08.395Z"
    },
    {
      "id": "dq_tech_e4_orbital_col_1795961951622",
      "targetType": "tech",
      "targetId": "e4_orbital_col",
      "targetTitle": "轨道采集器（气态巨星）",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "轨道采集",
      "createdAt": "2026-11-29T14:19:11.622Z",
      "updatedAt": "2026-11-29T14:19:15.984Z"
    },
    {
      "id": "dq_tech_e4_high_atom_1795961964926",
      "targetType": "tech",
      "targetId": "e4_high_atom",
      "targetTitle": "高原子材料（奇异夸克滴原胚）",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "水滴！！！",
      "createdAt": "2026-11-29T14:19:24.926Z",
      "updatedAt": "2026-11-29T14:19:29.059Z"
    },
    {
      "id": "dq_tech_e4_star_core_pillar_1795961974350",
      "targetType": "tech",
      "targetId": "e4_star_core_pillar",
      "targetTitle": "四级能源：戴森球（戴森云 ➔ 戴森壳）",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "",
      "createdAt": "2026-11-29T14:19:34.350Z",
      "updatedAt": "2026-11-29T14:19:34.350Z"
    },
    {
      "id": "dq_tech_e4_am_bomb_1795961975622",
      "targetType": "tech",
      "targetId": "e4_am_bomb",
      "targetTitle": "反物质弹（行星毁灭级武器）",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "趣味性星球毁灭，需要新增新球内核，而且反物质弹打入太阳太阳会急速剧烈反应，所有星球的环境系统受到机器严重的损坏",
      "createdAt": "2026-11-29T14:19:35.622Z",
      "updatedAt": "2026-11-29T14:20:37.627Z"
    },
    {
      "id": "dq_tech_e4_laplace_1795962045895",
      "targetType": "tech",
      "targetId": "e4_laplace",
      "targetTitle": "超级世界模型：拉普拉斯 (Laplace)",
      "era": "era4",
      "devStatus": "no_need",
      "queueNote": "",
      "createdAt": "2026-11-29T14:20:45.895Z",
      "updatedAt": "2026-11-29T14:20:45.895Z"
    },
    {
      "id": "dq_tech_e4_entangle_1795962092783",
      "targetType": "tech",
      "targetId": "e4_entangle",
      "targetTitle": "量子信息传送门（量子信息守恒）",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "量子信息守恒系统",
      "createdAt": "2026-11-29T14:21:32.783Z",
      "updatedAt": "2026-11-29T14:21:39.663Z"
    },
    {
      "id": "dq_tech_e4_water_cycle_1795962103729",
      "targetType": "tech",
      "targetId": "e4_water_cycle",
      "targetTitle": "行星资源迁移计划（外星制水与水循环）",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "星际航线",
      "createdAt": "2026-11-29T14:21:43.729Z",
      "updatedAt": "2026-11-29T14:21:47.111Z"
    },
    {
      "id": "dq_tech_e4_eden_1795962111247",
      "targetType": "tech",
      "targetId": "e4_eden",
      "targetTitle": "终极奇观：赤道环世界“伊甸园”",
      "era": "era4",
      "devStatus": "queued",
      "queueNote": "伊甸园！",
      "createdAt": "2026-11-29T14:21:51.247Z",
      "updatedAt": "2026-11-29T14:21:55.160Z"
    }
  ],
  "itemNotes": {
    "tech:e1_berry": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e1_build1": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e1_stone_tool": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e1_storage1": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e1_wheat": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e1_wood": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e1_ferment": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e1_charcoal": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e1_fish": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e1_hunt": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e1_mine1": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e1_smelt": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e1_livestock": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e1_build2": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e1_cloth": {
      "devStatus": "queued",
      "nodeDemoNote": "需要开发世界迷雾，GPS之后才全部解锁"
    },
    "tech:e1_plow": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e1_smelt2": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e1_sail": {
      "devStatus": "queued",
      "nodeDemoNote": "海运航线"
    },
    "tech:e1_glass": {
      "devStatus": "queued",
      "nodeDemoNote": "中世纪工业区流水线"
    },
    "tech:e1_gold": {
      "devStatus": "queued",
      "nodeDemoNote": "经济系统"
    },
    "tech:e1_port": {
      "devStatus": "queued",
      "nodeDemoNote": "码头与海运航线"
    },
    "tech:e1_regime": {
      "devStatus": "queued",
      "nodeDemoNote": "政府系统，学校系统，贸易系统，军事系统"
    },
    "tech:e2_sulfur": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e2_steel": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e2_gunpowder": {
      "devStatus": "developed",
      "nodeDemoNote": ""
    },
    "tech:e2_greenhouse": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e2_build3": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e2_storage2": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e2_steam": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e2_boiler": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e2_steelship": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e2_train": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e2_power1": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e2_bulb": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_oil": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_airsep": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e3_asphalt": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_dist2": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e3_plane": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_dtrain": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e3_mcu": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_sour": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_tnt": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_solar": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_dist3": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_city_recycle": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_crack": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e3_plastic": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e3_rubber": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e3_med": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_conveyor": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_mine2": {
      "devStatus": "developed",
      "nodeDemoNote": ""
    },
    "tech:e3_chip": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:t_mobile": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_tpu": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e3_hard_mine": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:t_iot": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e3_ai_llm": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e3_uranium": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e3_titanium": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e3_aviation": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_nuc1": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e3_drone_net": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_tbm": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_manhattan": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_swarm": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e3_rocket": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e3_fast_breeder": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e4_build4": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e4_cnt": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e4_dome": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_superheavy": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e4_nanobot": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e4_elevator": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_lunar": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_solar_sail": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_fusion": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e4_digital_twin": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_ghg": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_accelerator": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_antimatter": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_orbital_col": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_high_atom": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_star_core_pillar": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_am_bomb": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_laplace": {
      "devStatus": "no_need",
      "nodeDemoNote": ""
    },
    "tech:e4_droplet": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e4_warp": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e4_info_wormhole": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e4_gene2": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e4_entangle": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_water_cycle": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    },
    "tech:e4_qcomp": {
      "devStatus": "none",
      "nodeDemoNote": ""
    },
    "tech:e4_eden": {
      "devStatus": "queued",
      "nodeDemoNote": ""
    }
  }
};
