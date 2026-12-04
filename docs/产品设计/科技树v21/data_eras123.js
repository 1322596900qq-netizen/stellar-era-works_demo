// 统一科技树数据 v21（硬科幻闭环 · 社会学研发 & 43项人类群星闪耀弹窗版 · 理论轨 + 时代一/二/三）
window.ERA_ZONES = [
  {
    "id": "theory",
    "label": "理论科学 & 社会学轨（学校修建后开启 · 含五大意识形态研发 · 严格零折返）",
    "color": "#a78bfa",
    "x": 30,
    "y": 20,
    "w": 11920,
    "h": 354
  },
  {
    "id": "era1",
    "label": "时代一：中世纪拓荒（快速序章 · 终点：社会体制）",
    "color": "#d99b66",
    "x": 42,
    "y": 412,
    "w": 2160,
    "h": 838
  },
  {
    "id": "era2",
    "label": "时代二：蒸汽与电气化（快速过渡 · 终点：电灯泡）",
    "color": "#f59e0b",
    "x": 2202,
    "y": 412,
    "w": 2430,
    "h": 838
  },
  {
    "id": "era3",
    "label": "时代三：化工、自动化流水线与信息核能（起点：原油开采 ➔ 终点：太空火箭）",
    "color": "#38bdf8",
    "x": 4632,
    "y": 412,
    "w": 4050,
    "h": 838
  },
  {
    "id": "era4",
    "label": "时代四：星际重构、戴森球、拉普拉斯与赤道伊甸园（起点：X射线裂解 ➔ 终极：伊甸园）",
    "color": "#10b981",
    "x": 8682,
    "y": 412,
    "w": 3240,
    "h": 838
  }
];

window.TECH_NODES = [
  {
    "id": "e1_berry",
    "era": "era1",
    "icon": "berry",
    "title": "浆果采集",
    "desc": "采集野生浆果丛，解决拓荒初期村民最基础的口粮供应。",
    "unlocks": [
      "采集小屋",
      "野生浆果"
    ],
    "prereq": [],
    "isNew": false,
    "isUpdated": false,
    "col": 0,
    "row": 0,
    "x": 60,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_build1",
    "era": "era1",
    "icon": "woodhouse",
    "title": "建造技术 I：木制建筑",
    "desc": "初始默认拥有。限制为仅能搭建 1 层木结构，无法形成中高密度住宅。",
    "unlocks": [
      "1层低密度木屋",
      "3.5米自然土路",
      "一级存储前置"
    ],
    "prereq": [],
    "isNew": false,
    "isUpdated": false,
    "col": 0,
    "row": 1,
    "x": 60,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_stone_tool",
    "era": "era1",
    "icon": "stoneTool",
    "title": "石制工具与抛光技术",
    "desc": "拾取地表散落石块抛光制作石斧、石镐、石锄；同步附加解锁挖水井（不单列科技）。",
    "unlocks": [
      "石斧/石镐/石锄",
      "挖水井（附加解锁）",
      "地表拾石采集"
    ],
    "prereq": [],
    "isNew": false,
    "isUpdated": false,
    "col": 0,
    "row": 2,
    "x": 60,
    "y": 650,
    "story": "当第一位先祖在旷野中敲碎顽石、握住第一道锋刃时，群星尚未听见人类的名字，但大地已经第一次向智慧低头。",
    "storyResponse": "握紧第一道锋刃，我们出发。"
  },
  {
    "id": "e1_storage1",
    "era": "era1",
    "icon": "warehouse",
    "title": "一级存储技术（固体仓库）",
    "desc": "建造遮风挡雨的木结构固体仓库，集中存放木材、石料、矿石与粮食。",
    "unlocks": [
      "固体仓库",
      "区域物资集散",
      "二级存储前置"
    ],
    "prereq": [
      "e1_build1"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 1,
    "row": 0,
    "x": 330,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_wheat",
    "era": "era1",
    "icon": "wheat",
    "title": "小麦、面粉与面包",
    "desc": "用石锄开垦麦田，风车磨粉烘焙面包，支撑大规模聚落人口。",
    "unlocks": [
      "小麦农场",
      "风车磨坊",
      "面包房"
    ],
    "prereq": [
      "e1_stone_tool",
      "e1_berry"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 1,
    "row": 1,
    "x": 330,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_wood",
    "era": "era1",
    "icon": "wood",
    "title": "伐木与木板",
    "desc": "借助石制工具砍伐森林并锯成木板，支撑房屋、渔屋与早期作坊建设。",
    "unlocks": [
      "伐木营地",
      "锯木厂",
      "原木 ➔ 木板"
    ],
    "prereq": [
      "e1_stone_tool"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 1,
    "row": 2,
    "x": 330,
    "y": 650,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_ferment",
    "era": "era1",
    "icon": "beer",
    "title": "小麦发酵与酒馆",
    "desc": "中世纪即可开展小麦发酵酿造啤酒并开设酒馆提升精神度；后续为理论农学提供发酵经验。",
    "unlocks": [
      "小麦发酵作坊",
      "酒馆（提升精神度）",
      "乙醇基础"
    ],
    "prereq": [
      "e1_wheat"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 2,
    "row": 0,
    "x": 600,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_charcoal",
    "era": "era1",
    "icon": "charcoal",
    "title": "烧炭窑与砖坯",
    "desc": "焖烧原木得木炭，并烧制土砖与石砖，开启石质建筑与高温冶炼。",
    "unlocks": [
      "烧炭窑（木炭）",
      "土砖与石砖",
      "冶炼前置"
    ],
    "prereq": [
      "e1_wood",
      "e1_stone_tool"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 2,
    "row": 1,
    "x": 600,
    "y": 554,
    "story": "野火曾令万物战栗，而我们将它驯服进泥窑之中。从此，寒冷与黑夜不再是命运，只是等待被改写的边界。",
    "storyResponse": "火种已握在手中，黑夜退散吧。"
  },
  {
    "id": "e1_fish",
    "era": "era1",
    "icon": "fish",
    "title": "渔屋",
    "desc": "有了木板后建造临水渔屋捕鱼，为后续造船与港口贸易打下基础。",
    "unlocks": [
      "渔夫小屋",
      "河湖捕鱼"
    ],
    "prereq": [
      "e1_wood"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 2,
    "row": 2,
    "x": 600,
    "y": 650,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_hunt",
    "era": "era1",
    "icon": "hunt",
    "title": "野猪狩猎与肉铺",
    "desc": "使用石制武器与弓箭狩猎野猪，提供肉食并成为驯化畜牧的前提。",
    "unlocks": [
      "猎人小屋",
      "屠夫肉铺",
      "石制武器/弓箭"
    ],
    "prereq": [
      "e1_stone_tool",
      "e1_wood"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 2,
    "row": 3,
    "x": 600,
    "y": 746,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_mine1",
    "era": "era1",
    "icon": "pickaxe",
    "title": "一级挖掘技术（石镐挖掘）",
    "desc": "利用石镐与木支架突破地表限制，解锁全部基础矿物开采：铁矿、煤矿、铜矿、石灰石、硫矿、锂矿、金矿与沙子（均作为本科技解锁产物，不再单列矿脉科技）。",
    "unlocks": [
      "石镐采矿",
      "铁矿/煤矿/铜矿/石灰石",
      "硫矿/锂矿/金矿/沙子"
    ],
    "prereq": [
      "e1_stone_tool",
      "e1_wood"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 2,
    "row": 4,
    "x": 600,
    "y": 842,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_smelt",
    "era": "era1",
    "icon": "smelt",
    "title": "冶炼技术 I（低温烧砖）",
    "desc": "利用烧炭窑木炭进行低温窑烧，产出建筑用土砖与石砖，引出二级建造与高温冶炼技术 II。",
    "unlocks": [
      "低温砖窑",
      "土砖与石砖",
      "冶炼技术 II 前置"
    ],
    "prereq": [
      "e1_charcoal",
      "e1_mine1"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 3,
    "row": 0,
    "x": 870,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_livestock",
    "era": "era1",
    "icon": "livestock",
    "title": "畜牧业",
    "desc": "驯化野生动物，解锁牧羊、牧马、牧牛三大分支。",
    "unlocks": [
      "牧羊场",
      "牧马场",
      "牧牛场"
    ],
    "prereq": [
      "e1_hunt"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 3,
    "row": 1,
    "x": 870,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_build2",
    "era": "era1",
    "icon": "brick",
    "title": "建造技术 II：石质砖瓦",
    "desc": "使用土砖、石砖与抛光石建造多层石屋与石质道路。",
    "unlocks": [
      "中密度石屋住宅",
      "石质道路",
      "港口/城堡前置"
    ],
    "prereq": [
      "e1_smelt"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 4,
    "row": 0,
    "x": 1140,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_cloth",
    "era": "era1",
    "icon": "cloth",
    "title": "手工业：织布、棉衣与马车",
    "desc": "牧羊配手工业产出布匹棉衣，牧马配手工业解锁马车与陆路物流。",
    "unlocks": [
      "织布坊/裁缝铺",
      "马车与马车物流",
      "帆布前置"
    ],
    "prereq": [
      "e1_livestock",
      "e1_wood"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 4,
    "row": 1,
    "x": 1140,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_smelt2",
    "era": "era1",
    "icon": "smelt",
    "title": "冶炼技术 II（铁器与高炉）",
    "desc": "高温鼓风高炉冶炼铁矿石，正式打造铁制工具与铁质武器，并支撑玻璃、黄金冶炼与后续炼钢。",
    "unlocks": [
      "炼铁高炉",
      "铁匠铺",
      "铁制工具/铁质武器"
    ],
    "prereq": [
      "e1_smelt",
      "e1_mine1"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 4,
    "row": 2,
    "x": 1140,
    "y": 650,
    "story": "炉火映红了铁匠的脸庞，融化的不只是矿石，还有束缚人类的蒙昧枷锁。钢铁的冷光，第一次照亮了远方的地平线。",
    "storyResponse": "让炉火烧得更旺，锻造新的纪元。"
  },
  {
    "id": "e1_plow",
    "era": "era1",
    "icon": "wheat",
    "title": "牛耕耕地",
    "desc": "牧牛结合铁制犁具大幅提升耕作效率（小麦并非绝对前置，人力亦可耕作）。",
    "unlocks": [
      "铁犁牛耕",
      "大面积农田"
    ],
    "prereq": [
      "e1_livestock",
      "e1_smelt2"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 5,
    "row": 0,
    "x": 1410,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_sail",
    "era": "era1",
    "icon": "sail",
    "title": "帆船",
    "desc": "木板结合帆布打造木质帆船，是建造港口与跨海航行的必要前置。",
    "unlocks": [
      "木质帆船",
      "近海航行",
      "港口前置"
    ],
    "prereq": [
      "e1_fish",
      "e1_cloth"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 5,
    "row": 1,
    "x": 1410,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_glass",
    "era": "era1",
    "icon": "glass",
    "title": "沙子冶炼与玻璃（含窗户）",
    "desc": "高温熔炼沙子制成玻璃，窗户作为解锁物品附属产出，不再单列科技。",
    "unlocks": [
      "玻璃厂",
      "窗户（附属物品）",
      "光学镜片/混凝土前置"
    ],
    "prereq": [
      "e1_smelt2",
      "e1_mine1"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 5,
    "row": 2,
    "x": 1410,
    "y": 650,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_gold",
    "era": "era1",
    "icon": "gold",
    "title": "黄金冶炼与高权重贸易",
    "desc": "独立于金矿开采的贵金属精炼与贸易体系，提炼黄金作为跨文明极高权重硬通货与金融储备。",
    "unlocks": [
      "金矿冶炼",
      "黄金（极高贸易权重）"
    ],
    "prereq": [
      "e1_smelt2",
      "e1_mine1"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 5,
    "row": 3,
    "x": 1410,
    "y": 746,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e1_port",
    "era": "era1",
    "icon": "port",
    "title": "港口与航海",
    "desc": "依托帆船与二级建造修建港口，开启跨大洲贸易路线与海上登陆作战。",
    "unlocks": [
      "海港码头",
      "跨大洲贸易航线",
      "两栖登陆作战"
    ],
    "prereq": [
      "e1_sail",
      "e1_build2"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 6,
    "row": 0,
    "x": 1680,
    "y": 458,
    "story": "海岸从来不是世界的尽头。当第一片白帆鼓满季风驶向未知的深蓝，人类便注定要成为远航的物种。",
    "storyResponse": "扬起风帆，去看看海的那一边。"
  },
  {
    "id": "e1_regime",
    "era": "era1",
    "icon": "regime",
    "title": "社会体制（跨入时代二标志）",
    "desc": "时代一迈向时代二的基石标志！解锁政府、学校、贸易站、前哨站与城堡攻防；修建学校后正式开启顶部【理论科学轨】研究。",
    "unlocks": [
      "政府 / 学校（开启理论研究）",
      "贸易站 / 前哨站",
      "社会体制单槽位面板"
    ],
    "prereq": [
      "e1_build2",
      "e1_smelt2",
      "e1_cloth",
      "e1_port"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 7,
    "row": 0,
    "x": 1950,
    "y": 458,
    "story": "砖石筑起城墙，而律法与学堂筑起文明。我们不再只是散落在大地上的火种，而是开始以“人类”之名共同发声。",
    "storyResponse": "立起城墙与学堂，从此以文明之名同行。"
  },
  {
    "id": "e2_sulfur",
    "era": "era2",
    "icon": "sulfur",
    "title": "硝石提炼",
    "desc": "利用畜牧业牲畜粪便与腐殖土提炼硝石（硫矿已由一级挖掘直接产出），是黑火药与基础化学的核心原料。",
    "unlocks": [
      "硝石提炼场",
      "火药/基础化学前置"
    ],
    "prereq": [
      "e1_livestock",
      "e1_regime"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 8,
    "row": 0,
    "x": 2220,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_math",
    "era": "theory",
    "icon": "math",
    "title": "基础数学与几何",
    "desc": "修建学校后开启的首个理论学科，涵盖计数、比例、几何测量与化学计量基础。",
    "unlocks": [
      "基础几何测量",
      "账簿记账",
      "理论科学前置"
    ],
    "prereq": [
      "e1_regime"
    ],
    "isNew": false,
    "isUpdated": true,
    "col": 8,
    "row": 0,
    "x": 2220,
    "y": 64,
    "story": "在尺规落下之前，世界只是一团混沌的泥土、河流与恐惧。当你第一次在沙地上画出完美的圆、用数字锁住万物的比例，人类便不再只是自然的盲目住客——我们拿到了宇宙的草图，第一次亲手解构了这个世界。",
    "storyResponse": "万物皆有其数，去丈量它。"
  },
  {
    "id": "e2_steel",
    "era": "era2",
    "icon": "steel",
    "title": "钢梁冶炼",
    "desc": "铁矿配煤炭转炉炼钢轧制钢梁，是三级高密度建筑、铁轨与钢船的骨架。",
    "unlocks": [
      "炼钢厂",
      "钢梁/钢板",
      "钢轨"
    ],
    "prereq": [
      "e1_smelt2",
      "e1_regime"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 8,
    "row": 1,
    "x": 2220,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e2_gunpowder",
    "era": "era2",
    "icon": "gunpowder",
    "title": "黑火药与热武器（武器 II）",
    "desc": "硝石 + 木炭 + 硫磺配制黑火药，跨入火枪火炮等二级热武器与初级爆破。",
    "unlocks": [
      "黑火药作坊",
      "热武器（二级武器）",
      "初级开山爆破"
    ],
    "prereq": [
      "e2_sulfur",
      "e1_charcoal"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 9,
    "row": 0,
    "x": 2490,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_agronomy",
    "era": "theory",
    "icon": "agronomy",
    "title": "农学（理论）",
    "desc": "整合灌溉、畜牧与耕作经验，研究作物育种、土壤氮循环与硝石提炼。",
    "unlocks": [
      "作物轮作",
      "硝石提炼理论",
      "现代温室前置"
    ],
    "prereq": [
      "t_math",
      "e1_plow",
      "e1_livestock",
      "e1_ferment"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 9,
    "row": 0,
    "x": 2490,
    "y": 64,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_calc",
    "era": "theory",
    "icon": "calculus",
    "title": "微积分",
    "desc": "处理连续变化率与积分的数学工具，经典力学与工程学的核心支柱。",
    "unlocks": [
      "高等数学推导",
      "经典物理前置"
    ],
    "prereq": [
      "t_math"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 9,
    "row": 1,
    "x": 2490,
    "y": 156,
    "story": "在一纸鹅毛笔尖的无穷小里，人类第一次破译了宇宙演化的文法——风的轨迹、潮汐的呼吸与星辰的步履，尽归同一套法则。",
    "storyResponse": "无穷小里藏着永恒，继续推演。"
  },
  {
    "id": "t_chem",
    "era": "theory",
    "icon": "chem",
    "title": "基础化学",
    "desc": "基于数学数量关系的化学式与物质反应规律。",
    "unlocks": [
      "酸碱反应",
      "元素配比",
      "化学实验台"
    ],
    "prereq": [
      "t_math",
      "e2_sulfur"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 9,
    "row": 2,
    "x": 2490,
    "y": 248,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e2_greenhouse",
    "era": "era2",
    "icon": "greenhouse",
    "title": "基础农耕与现代温室",
    "desc": "由理论农学与玻璃结合升级，无视季节稳定产出多样化高产农作物。",
    "unlocks": [
      "灌溉农田",
      "玻璃温室",
      "全天候农业供给"
    ],
    "prereq": [
      "t_agronomy",
      "e1_glass"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 10,
    "row": 0,
    "x": 2760,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_physics",
    "era": "theory",
    "icon": "physics",
    "title": "经典物理（牛顿力学）",
    "desc": "力学三大定律与万有引力，支撑机械设计、三级建筑与天文学。",
    "unlocks": [
      "工程力学",
      "机械设计",
      "三级建造理论支柱"
    ],
    "prereq": [
      "t_calc",
      "e1_build2"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 10,
    "row": 0,
    "x": 2760,
    "y": 64,
    "story": "一颗坠落的苹果，牵起九天之上的明月。从此，苍穹不再是神祇的禁苑，而是可以被人类精确丈量的舞台。",
    "storyResponse": "既然苍穹有律可循，那就去丈量星辰。"
  },
  {
    "id": "e2_build3",
    "era": "era2",
    "icon": "concrete",
    "title": "建造技术 III：水泥与钢筋混凝土",
    "desc": "钢梁 + 石灰石水泥 + 玻璃 + 经典物理力学，解锁高密度现代建筑与三级住宅。",
    "unlocks": [
      "水泥窑/搅拌站",
      "钢筋混凝土",
      "三级高密度住宅"
    ],
    "prereq": [
      "e2_steel",
      "e1_glass",
      "t_physics"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 11,
    "row": 0,
    "x": 3030,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_astro",
    "era": "theory",
    "icon": "astro",
    "title": "天文学",
    "desc": "结合经典力学与光学玻璃望远镜，探索天体轨道与精密历法。",
    "unlocks": [
      "天文台",
      "远洋精准导航",
      "轨道力学前置"
    ],
    "prereq": [
      "t_physics",
      "e1_glass"
    ],
    "isNew": false,
    "isUpdated": true,
    "col": 11,
    "row": 0,
    "x": 3030,
    "y": 64,
    "story": "高坐圣坛的虚伪君子们曾画下层层水晶天球，宣称大地是宇宙永恒的中心，借神谕锁死世人的目光。直到第一枚镜片对准深空，星辰的轨迹无声地击碎了地上的谎言——人类第一次用天空推翻了权贵的神坛。我们或许不再是宇宙的中心，却终于真正窥见了宇宙的浩瀚。",
    "storyResponse": "天空从不撒谎，把望远镜再抬高一点。"
  },
  {
    "id": "t_fluid",
    "era": "theory",
    "icon": "fluid",
    "title": "流体力学",
    "desc": "研究液体与气体流动规律，是钢制巨轮、管网工程与航空的基础。",
    "unlocks": [
      "船体水动力",
      "管网流体设计",
      "空气动力学前置"
    ],
    "prereq": [
      "t_physics"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 11,
    "row": 1,
    "x": 3030,
    "y": 156,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_thermo",
    "era": "theory",
    "icon": "thermo",
    "title": "热力学",
    "desc": "研究热功转换、熵与能量守恒，指导高效蒸汽机、内燃机与制冷技术。",
    "unlocks": [
      "卡诺循环",
      "热机效率优化",
      "制冷循环理论"
    ],
    "prereq": [
      "t_physics",
      "t_calc"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 11,
    "row": 2,
    "x": 3030,
    "y": 248,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e2_storage2",
    "era": "era2",
    "icon": "tank",
    "title": "二级存储技术（液体及气体存储）",
    "desc": "起初用于储存淡水，由一级固体存储与钢筋混凝土共同演进，后续支持原油、柴油与各类化工气液储罐。",
    "unlocks": [
      "大型液体储罐",
      "高压气体球罐",
      "化工/石化缓冲库"
    ],
    "prereq": [
      "e1_storage1",
      "e2_build3"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 12,
    "row": 0,
    "x": 3300,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_aero",
    "era": "theory",
    "icon": "aero",
    "title": "空气动力学",
    "desc": "流体力学在高速气流下的分支，直接解锁机翼升力与飞机设计。",
    "unlocks": [
      "风洞实验",
      "机翼升力公式",
      "飞机前置"
    ],
    "prereq": [
      "t_fluid"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 12,
    "row": 0,
    "x": 3300,
    "y": 64,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e2_steam",
    "era": "era2",
    "icon": "steam",
    "title": "蒸汽马达与蒸汽机",
    "desc": "矿坑抽水演进为通用旋转蒸汽机，解锁蒸汽马车、蒸汽拖拉机与工业动力。",
    "unlocks": [
      "蒸汽抽水机",
      "通用蒸汽马达",
      "蒸汽马车/蒸汽拖拉机"
    ],
    "prereq": [
      "e2_steel",
      "t_thermo"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 12,
    "row": 1,
    "x": 3300,
    "y": 554,
    "story": "滚烫的白雾撞开汽缸的刹那，肌肉与畜力的千年纪元轰然落幕。大地在钢铁与锅炉的轰鸣中苏醒，人类第一次拥有了撼动山河的伟力。",
    "storyResponse": "加压！听见新时代的轰鸣了吗？"
  },
  {
    "id": "t_prob",
    "era": "theory",
    "icon": "prob",
    "title": "概率论与统计力学",
    "desc": "从基础数学独立演进并在热力学统计中成熟，支撑核物理与信息论。",
    "unlocks": [
      "统计力学",
      "质量抽检",
      "核物理前置"
    ],
    "prereq": [
      "t_math",
      "t_thermo"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 12,
    "row": 1,
    "x": 3300,
    "y": 156,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e2_boiler",
    "era": "era2",
    "icon": "boiler",
    "title": "锅炉与蒸汽发电",
    "desc": "已取消高压/低压蒸汽区分。统一蒸汽锅炉直接驱动汽轮机，衔接一级发电。",
    "unlocks": [
      "统一工业蒸汽锅炉",
      "蒸汽汽轮机",
      "一级发电前置"
    ],
    "prereq": [
      "e2_steam"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 13,
    "row": 0,
    "x": 3570,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_volt",
    "era": "theory",
    "icon": "volt",
    "title": "初等电学（伏打电堆）",
    "desc": "通过化学电池首次获得稳定电流，是电磁学与电化学的直接起点。",
    "unlocks": [
      "伏打电堆",
      "初级直流电",
      "电磁学前置"
    ],
    "prereq": [
      "t_chem",
      "e2_steam"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 13,
    "row": 0,
    "x": 3570,
    "y": 64,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e2_steelship",
    "era": "era2",
    "icon": "steelship",
    "title": "钢制舰船（蒸汽船：货轮与战船）",
    "desc": "钢铁、机械、流体力学与热力学结合，木质帆船全面进化为远洋钢制舰船。",
    "unlocks": [
      "钢制远洋货轮",
      "钢制战列舰",
      "跨洋大规模物流"
    ],
    "prereq": [
      "e1_sail",
      "e2_steam",
      "t_fluid",
      "t_calc"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 13,
    "row": 1,
    "x": 3570,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e2_train",
    "era": "era2",
    "icon": "train",
    "title": "蒸汽火车与铁路网",
    "desc": "蒸汽马达结合钢轨开启大宗重物陆路干线运输，后续可由内燃机升级。",
    "unlocks": [
      "蒸汽火车头",
      "铁路货运站",
      "内燃机火车前置"
    ],
    "prereq": [
      "e2_steam",
      "e2_steel"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 13,
    "row": 2,
    "x": 3570,
    "y": 650,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_em",
    "era": "theory",
    "icon": "em",
    "title": "电磁学",
    "desc": "由初等电学与经典物理共同演进，揭示电磁感应与麦克斯韦方程组。",
    "unlocks": [
      "电磁感应原理",
      "发电机/电动机理论",
      "无线电前置"
    ],
    "prereq": [
      "t_volt",
      "t_physics",
      "e2_boiler"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 14,
    "row": 0,
    "x": 3840,
    "y": 64,
    "story": "几行简明如诗的方程，将光、电与磁织成同一张无形之网。看不见的波澜跨越山海，文明的脉搏从此以光速跳动。",
    "storyResponse": "让电流与光波，替文明奔赴山海。"
  },
  {
    "id": "e2_power1",
    "era": "era2",
    "icon": "power",
    "title": "一级能源技术（燃煤/燃油火电）",
    "desc": "蒸汽驱动叠加电磁学原理实现大规模发电，原料可灵活选择煤炭或原油。",
    "unlocks": [
      "火力发电厂（煤/油双燃料）",
      "高压输电网",
      "区域工业电气化"
    ],
    "prereq": [
      "e2_boiler",
      "t_em"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 15,
    "row": 0,
    "x": 4110,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_bool",
    "era": "theory",
    "icon": "bool",
    "title": "布尔代数与图论",
    "desc": "继电器控制电路将布尔逻辑工程化，图论用于路网与管线拓扑优化。",
    "unlocks": [
      "继电器逻辑控制",
      "路网/管线拓扑算法",
      "计算机前置"
    ],
    "prereq": [
      "t_math",
      "t_physics",
      "t_em"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 15,
    "row": 0,
    "x": 4110,
    "y": 64,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_linalg",
    "era": "theory",
    "icon": "matrix",
    "title": "线性代数",
    "desc": "源于基础数学并在电磁学多支路电路矩阵求解中爆发式发展。",
    "unlocks": [
      "电路矩阵求解",
      "结构有限元",
      "计算机/核物理前置"
    ],
    "prereq": [
      "t_math",
      "t_em"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 15,
    "row": 1,
    "x": 4110,
    "y": 156,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_radio",
    "era": "theory",
    "icon": "radio",
    "title": "无线电技术",
    "desc": "前置仅为电磁学（不依赖计算机），与计算机科学为两条独立分支，解锁顺序自由。",
    "unlocks": [
      "无线电广播",
      "远程无线通讯",
      "移动通讯前置"
    ],
    "prereq": [
      "t_em"
    ],
    "isNew": false,
    "isUpdated": true,
    "col": 15,
    "row": 2,
    "x": 4110,
    "y": 248,
    "story": "千万年来，人类的声音从未逃离过视线所及的荒野，分离便意味着彻底的寂静。今天，一道看不见的波纹跃过山脉与重洋，在万里之外精准复现了彼此的心跳。人类第一次无需相见便能对话——孤独的孤岛连成了行星的神经，而在深空之中，也响起了我们发出的第一声啼哭。",
    "storyResponse": "呼叫远方，这里有人在听。"
  },
  {
    "id": "e2_bulb",
    "era": "era2",
    "icon": "bulb",
    "title": "电灯泡与城市照明（跨入时代三标志）",
    "desc": "玻璃泡壳配碳丝接入电网，实现全天候夜间作业与现代城市亮化。",
    "unlocks": [
      "电灯泡工厂",
      "城市路灯照明",
      "夜间产能加成"
    ],
    "prereq": [
      "e2_power1",
      "e1_glass"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 16,
    "row": 0,
    "x": 4380,
    "y": 458,
    "story": "亿万年来，人类在日落后便只能退回阴影。直到那一缕微小的灯丝亮起，千城万火连成地面上的银河，我们终于向黑夜宣告了永不落幕的白昼。",
    "storyResponse": "点亮全城，从此再无漫漫长夜。"
  },
  {
    "id": "t_cs",
    "era": "theory",
    "icon": "cs",
    "title": "计算机科学",
    "desc": "综合离散/布尔、微积分、概率论与线性代数，开启编程与自动化时代。",
    "unlocks": [
      "算法与编程语言",
      "单片机前置",
      "数字逻辑架构"
    ],
    "prereq": [
      "t_calc",
      "t_prob",
      "t_linalg",
      "t_bool"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 16,
    "row": 0,
    "x": 4380,
    "y": 64,
    "story": "用最朴素的“0”与“1”，人类在硅片上构筑出第二重宇宙。思考不再局限于血肉之躯，逻辑的洪流开始替我们推演万世未来。",
    "storyResponse": "0 与 1 已就位，启动第二重宇宙。"
  },
  {
    "id": "t_nucphys",
    "era": "theory",
    "icon": "nuclear",
    "title": "核物理学",
    "desc": "结合热力学、线性代数与概率论，揭示原子核裂变与聚变能量释放。",
    "unlocks": [
      "链式反应理论",
      "同位素分离原理",
      "核能/核武器前置"
    ],
    "prereq": [
      "t_thermo",
      "t_linalg",
      "t_prob"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 16,
    "row": 1,
    "x": 4380,
    "y": 156,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_oil",
    "era": "era3",
    "icon": "oil",
    "title": "原油开采",
    "desc": "时代三化工与现代重工的起点！开采地下油田获取原油，开启有机化学与石化分馏体系。",
    "unlocks": [
      "抽油机（Oil Pump）",
      "原油管线",
      "石化工业起点"
    ],
    "prereq": [
      "e2_bulb",
      "e2_storage2"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 17,
    "row": 0,
    "x": 4650,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_airsep",
    "era": "era3",
    "icon": "fluid",
    "title": "空气分离",
    "desc": "深冷空分塔从空气中提取高纯度氮气与氧气，供给合成氨、炼钢与火箭。",
    "unlocks": [
      "空气分离塔",
      "氮气（N2）",
      "氧气（O2）"
    ],
    "prereq": [
      "e2_power1",
      "e2_storage2",
      "e3_oil"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 18,
    "row": 0,
    "x": 4920,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_orgchem",
    "era": "theory",
    "icon": "orgchem",
    "title": "有机化学",
    "desc": "在原油开采、基础化学与热力学基础上建立（无需电学），直接指导基础原油蒸馏、化纤塑料与有机药物。",
    "unlocks": [
      "高分子合成理论",
      "有机药物研发",
      "精细化工"
    ],
    "prereq": [
      "t_chem",
      "t_calc",
      "t_thermo",
      "e3_oil"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 18,
    "row": 0,
    "x": 4920,
    "y": 64,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_desal",
    "era": "era3",
    "icon": "fluid",
    "title": "海水淡化与盐水",
    "desc": "利用工业蒸汽热力淡化海水（无需电力），产出工业淡水与浓盐水支撑后续电解化工。",
    "unlocks": [
      "热力海水淡化器",
      "工业淡水",
      "浓盐水"
    ],
    "prereq": [
      "e2_boiler",
      "e2_storage2",
      "e3_oil"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 18,
    "row": 1,
    "x": 4920,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_food_proc",
    "era": "era3",
    "icon": "wheat",
    "title": "工厂化与饲料养殖",
    "desc": "工业化生产动物饲料并建立高密度现代养殖场（肉蛋禽类），稳定供给高密度城市与外星穹顶。",
    "unlocks": [
      "食品加工厂",
      "养鸡场/肉蛋香肠",
      "高效率人口口粮"
    ],
    "prereq": [
      "e2_greenhouse",
      "e2_power1",
      "e3_oil"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 18,
    "row": 2,
    "x": 4920,
    "y": 650,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_coking",
    "era": "era3",
    "icon": "charcoal",
    "title": "炼焦厂与甲苯分馏",
    "desc": "煤炭干馏产出焦炭、石墨与煤焦油，进一步分馏提取 TNT 核心原料甲苯。",
    "unlocks": [
      "炼焦炉",
      "煤焦油 ➔ 甲苯",
      "工业石墨"
    ],
    "prereq": [
      "e2_steel",
      "e3_oil"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 18,
    "row": 3,
    "x": 4920,
    "y": 746,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_dist0",
    "era": "era3",
    "icon": "distill",
    "title": "基础原油蒸馏",
    "desc": "应用有机化学原理优化原油初炼分馏工艺，高效制取基础柴油，快速启动早期柴油机械并伴生废气与废水。",
    "unlocks": [
      "基础蒸馏器",
      "初级柴油",
      "废气/废水副产"
    ],
    "prereq": [
      "e3_oil",
      "t_orgchem"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 19,
    "row": 0,
    "x": 5190,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_bio",
    "era": "theory",
    "icon": "dna",
    "title": "生物学",
    "desc": "由理论农学与有机化学共同演进，揭示细胞、遗传与生命代谢规律。",
    "unlocks": [
      "微生物学",
      "医学前置",
      "生态学前置"
    ],
    "prereq": [
      "t_agronomy",
      "t_orgchem"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 19,
    "row": 0,
    "x": 5190,
    "y": 64,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_electrolysis",
    "era": "era3",
    "icon": "chem",
    "title": "电解制氯与氢",
    "desc": "通电电解浓盐水或淡水，生产氯气（造塑料/提钛）与氢气（合成氨/裂化）。",
    "unlocks": [
      "工业电解槽",
      "氯气（Cl2）",
      "氢气（H2）"
    ],
    "prereq": [
      "e3_desal",
      "e2_power1"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 19,
    "row": 1,
    "x": 5190,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_acid",
    "era": "era3",
    "icon": "chem",
    "title": "硫酸与氢氟酸",
    "desc": "硫磺制浓硫酸、萤石制氢氟酸，是硝化炸药、铀矿浸出与晶圆蚀刻的血液。",
    "unlocks": [
      "硫酸工厂",
      "氢氟酸产线",
      "强酸工业原料"
    ],
    "prereq": [
      "e1_mine1",
      "e3_airsep"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 19,
    "row": 2,
    "x": 5190,
    "y": 650,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_dist1",
    "era": "era3",
    "icon": "distill",
    "title": "原油蒸馏 I 阶段（重油/中油）",
    "desc": "独立一级分馏塔：产重油（铺设现代沥青公路）、中油与酸性水。",
    "unlocks": [
      "蒸馏塔 I",
      "重油（沥青原料）",
      "中油 / 酸性水"
    ],
    "prereq": [
      "e3_dist0"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 20,
    "row": 0,
    "x": 5460,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_ecology",
    "era": "theory",
    "icon": "agronomy",
    "title": "生态学",
    "desc": "由生物学演进，研究封闭生态系统与大气循环，直接支撑生态穹顶与行星大气改造。",
    "unlocks": [
      "封闭生态循环",
      "生态穹顶理论",
      "行星改造学前置"
    ],
    "prereq": [
      "t_bio"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 20,
    "row": 0,
    "x": 5460,
    "y": 64,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_ammonia",
    "era": "era3",
    "icon": "chem",
    "title": "合成氨、化肥与浓硝酸",
    "desc": "氮气 + 氢气合成氨气；一方面生产高效化肥，另一方面催化氧化制浓硝酸。",
    "unlocks": [
      "合成氨工厂",
      "化肥 I/II",
      "氨氧化浓硝酸产线"
    ],
    "prereq": [
      "e3_airsep",
      "e3_electrolysis"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 20,
    "row": 1,
    "x": 5460,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_medicine",
    "era": "theory",
    "icon": "hospital",
    "title": "医学（理论）",
    "desc": "由生物学演进，系统研究人体解剖、病理与药理机制，直接支撑有机药物与一级医院。",
    "unlocks": [
      "现代药理学",
      "临床医疗体系",
      "一级医院前置"
    ],
    "prereq": [
      "t_bio"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 20,
    "row": 1,
    "x": 5460,
    "y": 156,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_ice",
    "era": "era3",
    "icon": "engine",
    "title": "内燃机",
    "desc": "原油燃料与蒸汽马达机械结构融合，高功重比动力核心，驱动现代载具。",
    "unlocks": [
      "内燃机工厂",
      "内燃机核心模块",
      "现代交通动力起点"
    ],
    "prereq": [
      "e3_dist0",
      "e2_steam",
      "t_thermo"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 20,
    "row": 2,
    "x": 5460,
    "y": 650,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e2_libattery",
    "era": "era3",
    "icon": "lithium",
    "title": "锂电池制造",
    "desc": "涉及强酸化工工艺，归属时代三！结合锂矿、硫酸与初等电学制造高密度储能锂电池。",
    "unlocks": [
      "锂电池工厂",
      "移动储能模块",
      "电网调峰/电子设备前置"
    ],
    "prereq": [
      "e1_mine1",
      "t_volt",
      "e3_acid"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 20,
    "row": 3,
    "x": 5460,
    "y": 746,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_poly_si",
    "era": "era3",
    "icon": "glass",
    "title": "高纯多晶硅提炼",
    "desc": "石英砂与酸类反应还原提纯多晶硅，为硅片、太阳能板与芯片提供基底。",
    "unlocks": [
      "多晶硅还原炉",
      "电子级多晶硅"
    ],
    "prereq": [
      "e1_glass",
      "e3_acid"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 20,
    "row": 4,
    "x": 5460,
    "y": 842,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_asphalt",
    "era": "era3",
    "icon": "road",
    "title": "沥青公路与现代立体路网",
    "desc": "利用蒸馏 I 产出的重油铺设双向多车道沥青高速与立交桥，实现客货分离。",
    "unlocks": [
      "重油沥青搅拌",
      "7米+/多车道沥青高速",
      "立体立交桥"
    ],
    "prereq": [
      "e3_dist1",
      "e2_build3"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 21,
    "row": 0,
    "x": 5730,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_dist2",
    "era": "era3",
    "icon": "distill",
    "title": "原油蒸馏 II 阶段（柴油/轻油）",
    "desc": "独立二级分馏塔：将中油精细分馏为车用柴油与轻油。",
    "unlocks": [
      "蒸馏塔 II",
      "高品质柴油",
      "轻油"
    ],
    "prereq": [
      "e3_dist1"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 21,
    "row": 1,
    "x": 5730,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_plane",
    "era": "era3",
    "icon": "heli",
    "title": "飞行器",
    "desc": "由空气动力学与内燃机解锁的初级航空科技，解锁物品为直升机；后续结合物联网演进为无人机与客运飞机跑道。",
    "unlocks": [
      "直升机",
      "停机坪",
      "无人机/民航前置"
    ],
    "prereq": [
      "t_aero",
      "e3_ice"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 21,
    "row": 2,
    "x": 5730,
    "y": 650,
    "story": "自仰望飞鸟的第一眼起，我们便做着离开大地的梦。今天，旋翼撕裂长风，引力第一次没能留住人类奔赴苍穹的脚步。",
    "storyResponse": "松开大地，我们去云端之上。"
  },
  {
    "id": "e3_dtrain",
    "era": "era3",
    "icon": "train",
    "title": "内燃机火车",
    "desc": "由蒸汽火车与内燃机直接升级，牵引力与时速大幅跃升且免去沿途加煤加水。",
    "unlocks": [
      "内燃机车头",
      "高速重型货运干线"
    ],
    "prereq": [
      "e2_train",
      "e3_ice"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 21,
    "row": 3,
    "x": 5730,
    "y": 746,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_mcu",
    "era": "era3",
    "icon": "chip",
    "title": "编程与单片机（半自动化）",
    "desc": "先于通用计算机普及，单片机直接接管产线控制，让工厂人力需求直接减半！",
    "unlocks": [
      "单片机控制器",
      "工厂半自动化（人力-50%）",
      "可编程逻辑"
    ],
    "prereq": [
      "t_cs",
      "e3_poly_si"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 21,
    "row": 4,
    "x": 5730,
    "y": 842,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_sour",
    "era": "era3",
    "icon": "chem",
    "title": "酸性水汽提与废气洗涤",
    "desc": "处理石化酸性水与工业废气，回收硫磺、氨气与净水，抑制现代都市污染危机。",
    "unlocks": [
      "酸性水汽提塔",
      "废气洗涤塔",
      "环保硫磺回收",
      "城市补给与垃圾回收前置"
    ],
    "prereq": [
      "e3_dist1",
      "e1_mine1"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 21,
    "row": 5,
    "x": 5730,
    "y": 938,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_tnt",
    "era": "era3",
    "icon": "tnt",
    "title": "TNT 硝化炸药（挖掘 III / 武器 III）",
    "desc": "甲苯 + 浓硝酸 + 浓硫酸硝化合成 TNT，实现快速穿山爆破、拆迁与火炮/坦克武器 III。",
    "unlocks": [
      "硝化工厂（TNT）",
      "三级挖掘：快速炸山穿隧",
      "三级武器：火炮与坦克"
    ],
    "prereq": [
      "e3_coking",
      "e3_ammonia",
      "e3_acid",
      "e3_ice"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 21,
    "row": 6,
    "x": 5730,
    "y": 1034,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_solar",
    "era": "era3",
    "icon": "solar",
    "title": "二级能源：太阳能光伏板",
    "desc": "高纯多晶硅结合锂电池储能实现清洁太阳能发电，零排放补充城市电网。",
    "unlocks": [
      "太阳能光伏阵列",
      "分布式清洁电力"
    ],
    "prereq": [
      "e3_poly_si",
      "e2_libattery",
      "e2_power1"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 21,
    "row": 7,
    "x": 5730,
    "y": 1130,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_dist3",
    "era": "era3",
    "icon": "distill",
    "title": "原油蒸馏 III 阶段（石脑油/燃料气）",
    "desc": "独立三级分馏塔：将轻油分离为化工母料石脑油与清洁燃料气，并催生有机化学。",
    "unlocks": [
      "蒸馏塔 III",
      "石脑油（塑料/橡胶原料）",
      "燃料气"
    ],
    "prereq": [
      "e3_dist2"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 22,
    "row": 0,
    "x": 6000,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_city_recycle",
    "era": "era3",
    "icon": "recycle",
    "title": "城市补给与垃圾回收中心",
    "desc": "整合 Plan B 城市后勤：集中向高密度都市输血补给，并回收城市垃圾再生金属与聚合物。",
    "unlocks": [
      "城市补给中心",
      "垃圾回收再生厂",
      "高密度都市维稳"
    ],
    "prereq": [
      "e3_asphalt",
      "e2_build3",
      "e3_sour"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 22,
    "row": 1,
    "x": 6000,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_crack",
    "era": "era3",
    "icon": "distill",
    "title": "催化裂化装置",
    "desc": "将过剩重油/轻油配合氢气与蒸汽裂解，按需灵活调配柴油、石脑油与燃料气比例。",
    "unlocks": [
      "催化裂化塔",
      "石化产物动态配平"
    ],
    "prereq": [
      "e3_dist3",
      "e3_electrolysis"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 23,
    "row": 0,
    "x": 6270,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_plastic",
    "era": "era3",
    "icon": "orgchem",
    "title": "纤维与聚合塑料厂",
    "desc": "由原油蒸馏 III 石脑油裂解单体聚合生产工业塑料与合成化学纤维（涤纶/锦纶衣物），前置结合传统纺织手工业。",
    "unlocks": [
      "聚合塑料",
      "化纤衣物（现代服装）",
      "微芯片/医疗原料"
    ],
    "prereq": [
      "e3_dist3",
      "e3_electrolysis",
      "t_orgchem",
      "e1_cloth"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 23,
    "row": 1,
    "x": 6270,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_rubber",
    "era": "era3",
    "icon": "rubber",
    "title": "合成橡胶厂",
    "desc": "石脑油与硫磺合成工业橡胶，是轮胎、履带减震、密封件与传送带的必备原料。",
    "unlocks": [
      "合成橡胶厂",
      "工业橡胶/轮胎",
      "现代车辆前置"
    ],
    "prereq": [
      "e3_dist3",
      "e1_mine1"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 23,
    "row": 2,
    "x": 6270,
    "y": 650,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_med",
    "era": "era3",
    "icon": "hospital",
    "title": "有机药物与一级医院",
    "desc": "有机化学 ➔ 有机药物 ➔ 现代医学 ➔ 一级医院（合并医疗用品），显著提高市民寿命与工作年限。",
    "unlocks": [
      "有机制药厂",
      "抗生素与医疗用品",
      "一级医院（延长寿命/工龄）"
    ],
    "prereq": [
      "t_medicine",
      "t_orgchem",
      "e3_plastic",
      "e1_ferment"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 24,
    "row": 0,
    "x": 6540,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_conveyor",
    "era": "era3",
    "icon": "conveyor",
    "title": "传送带与管道自动化网络",
    "desc": "橡胶 + 钢材 + 电力搭建全自动散料传送带与液体管网，释放地表卡车压力。",
    "unlocks": [
      "散料传送带",
      "工业液体管道",
      "分流/平衡器"
    ],
    "prereq": [
      "e3_rubber",
      "e2_steel",
      "e2_power1"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 24,
    "row": 1,
    "x": 6540,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_mine2",
    "era": "era3",
    "icon": "excavator",
    "title": "二级挖掘技术（挖掘机与车辆）",
    "desc": "配方：内燃机 + 玻璃 + 钢梁 + 橡胶。解锁现代挖掘机、卡车、汽车与农用拖拉机！",
    "unlocks": [
      "现代挖掘机与矿卡",
      "汽车/卡车/拖拉机",
      "大规模地形挖填"
    ],
    "prereq": [
      "e3_ice",
      "e3_rubber",
      "e2_steel",
      "e1_glass"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 24,
    "row": 2,
    "x": 6540,
    "y": 650,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_chip",
    "era": "era3",
    "icon": "chip",
    "title": "硅片与微芯片（通用计算机）",
    "desc": "硅片 + 塑料 + 铜 + 氢氟酸在洁净室制造微芯片，迈向通用计算机与高度自动化。",
    "unlocks": [
      "洁净室晶圆厂",
      "微芯片",
      "通用计算机与全自动产线",
      "算力 TPU 矩阵前置"
    ],
    "prereq": [
      "e3_mcu",
      "e3_poly_si",
      "e3_plastic",
      "e3_acid"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 24,
    "row": 3,
    "x": 6540,
    "y": 746,
    "story": "我们在方寸沙砾之间雕琢出百亿座逻辑迷宫。曾经需要千万人穷尽一生的演算，如今在眨眼之间便化作文明跃迁的阶梯。",
    "storyResponse": "把百亿座迷宫刻进沙砾，加速跃迁。"
  },
  {
    "id": "t_mobile",
    "era": "era3",
    "icon": "radio",
    "title": "移动通讯",
    "desc": "无线电技术与通用微芯片计算机交汇产生的第三时代应用技术，实现便携式高速无线互联。",
    "unlocks": [
      "移动通讯设备",
      "蜂窝基站",
      "物联网前置"
    ],
    "prereq": [
      "t_radio",
      "e3_chip"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 25,
    "row": 0,
    "x": 6810,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_quantum",
    "era": "theory",
    "icon": "quantum",
    "title": "量子力学",
    "desc": "依赖通用微芯片计算机完成大量精密电学与概率实验，掌握量子信息守恒定律。",
    "unlocks": [
      "量子信息守恒定律",
      "高能粒子物理前置",
      "量子计算机前置"
    ],
    "prereq": [
      "t_nucphys",
      "e3_chip"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 25,
    "row": 0,
    "x": 6810,
    "y": 64,
    "story": "在肉眼不可见的微观深渊里，确定性化作概率的云雾。人类没有在诡谲的真理前退缩，而是学会了在不确定之中执掌宇宙最底层的琴弦。",
    "storyResponse": "即便真理是概率的云雾，我们也要拨响琴弦。"
  },
  {
    "id": "e3_tpu",
    "era": "era3",
    "icon": "chip",
    "title": "算力 TPU 矩阵",
    "desc": "依托数据中心服务器集群与硅片微芯片构筑的专用张量计算矩阵建筑，是训练与运行人工智能 LLM 的核心算力底座。",
    "unlocks": [
      "算力 TPU 矩阵建筑",
      "AI 大模型训练算力",
      "人工智能 LLM 前置"
    ],
    "prereq": [
      "e3_chip",
      "e3_server_station"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 28,
    "row": 1,
    "x": 7620,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_hard_mine",
    "era": "era3",
    "icon": "pickaxe",
    "title": "坚硬矿物开采（铀矿与钛矿）",
    "desc": "由 TNT 爆破衍生出的深层坚硬岩体采矿技术，包含两大分支小标题：【铀矿开采】与【钛矿开采】。",
    "unlocks": [
      "小标题：铀矿开采",
      "小标题：钛矿开采",
      "深层硬岩爆破采掘"
    ],
    "prereq": [
      "e3_tnt",
      "e3_mine2"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 25,
    "row": 1,
    "x": 6810,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_iot",
    "era": "era3",
    "icon": "iot",
    "title": "物联网 (IoT)",
    "desc": "第三时代应用技术：移动通讯与传感器网络全面覆盖，解锁服务器与基站、无人机空管与民航客运。",
    "unlocks": [
      "万物互联协议",
      "服务器与基站前置",
      "无人机/民航空管前置"
    ],
    "prereq": [
      "t_mobile"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 26,
    "row": 0,
    "x": 7080,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_ai_llm",
    "era": "era3",
    "icon": "ai",
    "title": "人工智能 LLM",
    "desc": "依托微芯片通用计算机诞生大语言模型，极大推进全文明工程设计与科研进度！",
    "unlocks": [
      "LLM 算力中心",
      "科研速度大幅跃升",
      "世界模型前置"
    ],
    "prereq": [
      "e3_chip",
      "t_cs",
      "e3_tpu"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 29,
    "row": 0,
    "x": 7890,
    "y": 458,
    "story": "人类将数千年全部的典籍、诗篇、定理与梦境倾注进硅基星海，于是沉寂的芯片第一次开口回应——那是文明在镜中望见了自己的回声。",
    "storyResponse": "你好，文明镜中的回声。"
  },
  {
    "id": "e3_uranium",
    "era": "era3",
    "icon": "nuclear",
    "title": "铀同位素富集厂",
    "desc": "接收坚硬矿物开采产出的铀矿，在富集厂分离为低浓铀（发电）、高浓铀（核武）与贫铀 U238（快堆），全程无钚简化。",
    "unlocks": [
      "铀矿开采场",
      "铀同位素富集厂",
      "低浓铀 / 高浓铀 / U238"
    ],
    "prereq": [
      "e3_hard_mine",
      "t_nucphys",
      "e3_acid",
      "e3_ammonia"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 26,
    "row": 1,
    "x": 7080,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_titanium",
    "era": "era3",
    "icon": "titanium",
    "title": "钛合金冶炼（含星际特种钛合金）",
    "desc": "接收坚硬矿物开采产出的钛矿，经氯化还原冶炼海绵钛、基础钛合金与星际特种钛合金（不再单独设科技点）。",
    "unlocks": [
      "氯化/还原钛厂",
      "基础钛合金",
      "星际特种钛合金（产物）"
    ],
    "prereq": [
      "e3_hard_mine",
      "e3_electrolysis",
      "e3_coking"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 26,
    "row": 2,
    "x": 7080,
    "y": 650,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_aviation",
    "era": "era3",
    "icon": "plane",
    "title": "客运飞机与机场跑道",
    "desc": "结合直升机空气动力基础与物联网精密空管，正式解锁民航客运飞机与现代机场跑道。",
    "unlocks": [
      "客运飞机",
      "机场跑道",
      "跨洲客运与航空物流"
    ],
    "prereq": [
      "e3_plane",
      "t_iot",
      "e3_dist2",
      "e2_build3"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 27,
    "row": 0,
    "x": 7350,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_nuc1",
    "era": "era3",
    "icon": "nuclear",
    "title": "一级低效能核电站（裂变）",
    "desc": "消耗低浓铀稳定输出高基荷核电，同时产出乏燃料供后续后处理。",
    "unlocks": [
      "一级裂变核电站",
      "乏燃料副产",
      "清洁基荷电力"
    ],
    "prereq": [
      "e3_uranium",
      "e2_build3"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 27,
    "row": 1,
    "x": 7350,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_world_model",
    "era": "era3",
    "icon": "ai",
    "title": "世界模型与智械（重大社会事件）",
    "desc": "物理世界模型 + 智械实现几乎零人力全自动化！触发重大事件：集权/集体主义易通过，自由主义反对极高。",
    "unlocks": [
      "全自动智械工厂（近零人力）",
      "重大社会政策事件",
      "纳米机器人/外星集群前置"
    ],
    "prereq": [
      "e3_ai_llm",
      "e3_conveyor"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 30,
    "row": 0,
    "x": 8160,
    "y": 458,
    "story": "从这一刻起，劳作不再是生存的刑罚。钢铁的臂膀接过尘世的繁重，而人类得以抬起头颅，将全部生命献给真理、爱与星辰。",
    "storyResponse": "把繁重交给钢铁，把人生还给人类。"
  },
  {
    "id": "e3_server_station",
    "era": "era3",
    "icon": "radio",
    "title": "服务器与基站",
    "desc": "物联网落地基础设施：建设大型数据中心服务器集群与广域通信基站，支撑卫星网络与 GPS 通信。",
    "unlocks": [
      "数据中心服务器",
      "广域通信基站",
      "卫星网络与 GPS 前置"
    ],
    "prereq": [
      "t_iot",
      "e3_chip"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 27,
    "row": 2,
    "x": 7350,
    "y": 650,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_drone_net",
    "era": "era3",
    "icon": "drone",
    "title": "无人机物流网",
    "desc": "飞行器结合物联网直接落地于时代三！无视地形水域实现全城点对点空中货运。",
    "unlocks": [
      "无人机基站",
      "全城空中货运网",
      "外星无人机集群前置"
    ],
    "prereq": [
      "e3_plane",
      "t_iot",
      "e2_libattery"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 27,
    "row": 3,
    "x": 7350,
    "y": 746,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_tbm",
    "era": "era3",
    "icon": "tbm",
    "title": "盾构机（山体隧道工程）",
    "desc": "替代传统采矿机，专门用于在山体之间直接打通地下隧道与星球轨道地下干线。",
    "unlocks": [
      "重型盾构机",
      "穿山公路/铁路隧道",
      "地下轨道干线"
    ],
    "prereq": [
      "e3_mine2",
      "e3_titanium"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 27,
    "row": 4,
    "x": 7350,
    "y": 842,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_manhattan",
    "era": "era3",
    "icon": "nuclear",
    "title": "曼哈顿计划与核武器",
    "desc": "利用富集厂产出的高浓铀 U235 研制战略铀弹，形成终极军事威慑。",
    "unlocks": [
      "曼哈顿工程",
      "战略铀弹（无钚简化）",
      "终极外交威慑"
    ],
    "prereq": [
      "e3_uranium",
      "e3_tnt"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 27,
    "row": 5,
    "x": 7350,
    "y": 938,
    "story": "我们亲手掰开了原子核的封印，在人间点亮了比一千个太阳更耀眼的光。敬畏吧，这既是毁灭的深渊，也是文明走向成熟的成人礼。",
    "storyResponse": "铭记这份敬畏，绝不轻启深渊。"
  },
  {
    "id": "e3_fast_breeder",
    "era": "era3",
    "icon": "nuclear",
    "title": "乏燃料后处理与 U238 快堆",
    "desc": "纯铀简化设定：不做钚产线，直接回收并消耗贫铀 U238 实现高效增殖发电。",
    "unlocks": [
      "乏燃料后处理厂",
      "U238 快中子堆",
      "时代四核聚变前置"
    ],
    "prereq": [
      "e3_nuc1"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 28,
    "row": 0,
    "x": 7620,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_hep",
    "era": "theory",
    "icon": "antimatter",
    "title": "高能粒子物理",
    "desc": "基于对裂变核反应堆长期观测积累与量子力学建立，研究强弱核力、质能转化与反物质生成理论。",
    "unlocks": [
      "巨型粒子加速器理论",
      "反物质生成理论",
      "超重稳定岛元素理论"
    ],
    "prereq": [
      "t_quantum",
      "e3_nuc1"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 28,
    "row": 0,
    "x": 7620,
    "y": 64,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e3_rocket",
    "era": "era3",
    "icon": "rocket",
    "title": "太空火箭与人造卫星（跨入时代四标志）",
    "desc": "时代三最后一个标志性节点！运载火箭气动外形依赖空气动力学，人造卫星与 GPS 星座由太阳能光伏板与锂电池长效供电，发射后开启永久全局视野与星际时代。",
    "unlocks": [
      "火箭发射场",
      "人造卫星与 GPS（产物）",
      "永久全局视野 / 跨入时代四"
    ],
    "prereq": [
      "e3_titanium",
      "e3_chip",
      "e3_airsep",
      "e3_electrolysis",
      "t_astro",
      "e3_server_station",
      "t_aero",
      "e3_solar",
      "e2_libattery"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 31,
    "row": 0,
    "x": 8430,
    "y": 458,
    "story": "地球是人类的摇篮，但人类不可能永远生活在摇篮里。烈焰托举着银白色的箭体刺破苍穹，回望那颗淡蓝色微尘的瞬间，我们正式步入星辰大海。",
    "storyResponse": "点火升空！再见，淡蓝色的摇篮。"
  },
  {
    "id": "e4_swarm",
    "era": "era3",
    "icon": "drone",
    "title": "无人机枢纽、漫游车与集群装配",
    "desc": "时代三后期自动化集大成：结合世界模型智械与无人机网，实现自动化基建、采矿与外星先遣着陆绿化。",
    "unlocks": [
      "外星无人机枢纽/漫游车",
      "无人机集群装配厂",
      "自动化外星绿化"
    ],
    "prereq": [
      "e3_world_model",
      "e3_drone_net",
      "e3_titanium"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 31,
    "row": 1,
    "x": 8430,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_terraforming",
    "era": "theory",
    "icon": "eden",
    "title": "行星改造学",
    "desc": "结合生态学与太空卫星观测数据，建立行星大气、温度、水循环与磁场改造模型。",
    "unlocks": [
      "行星气候模型",
      "温室气体改造前置",
      "宜居星筛选（需自带熔岩磁场）"
    ],
    "prereq": [
      "t_ecology",
      "e3_rocket"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 32,
    "row": 0,
    "x": 8700,
    "y": 64,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_uft",
    "era": "theory",
    "icon": "quantum",
    "title": "统一场论",
    "desc": "在高能粒子物理之后统一四大基本力，掌握时空操控技术：解锁量子引力约束场（制造致密核凝聚态材料）、曲率驱动与虫洞信息通道。",
    "unlocks": [
      "量子引力约束场",
      "阿库别瑞曲率泡理论前置",
      "微观信息虫洞理论"
    ],
    "prereq": [
      "t_hep",
      "e4_qcomp"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 36,
    "row": 0,
    "x": 9780,
    "y": 64,
    "story": "引力、电磁、强核与弱核——宇宙诞生之初失散的四股洪流，终于在人类的纸页上重归一体。造物主最深沉的秘密，此刻尽收眼底。",
    "storyResponse": "四力归一，造物主的底牌已被我们看清。"
  },
  {
    "id": "t_alcubierre",
    "era": "theory",
    "icon": "warp",
    "title": "阿库别瑞曲率泡理论",
    "desc": "由统一场论衍生，利用负能量密度压缩前方空间、膨胀后方空间，并在中间维持平直时空泡；同时衍生微观信息虫洞理论。",
    "unlocks": [
      "负能量场发生器理论",
      "曲率飞船理论",
      "微观信息虫洞理论"
    ],
    "prereq": [
      "t_uft",
      "e4_high_atom",
      "e4_antimatter"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 39,
    "row": 0,
    "x": 10590,
    "y": 64,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "t_sociology",
    "era": "theory",
    "icon": "sociology",
    "title": "社会学与社会契约",
    "desc": "开启意识形态与治理理论研发的基础学科！研究人类协作秩序、制度合法性与集体意志的形成，解锁四大基础意识形态及终局星际共同体研发线。",
    "unlocks": [
      "社会学研究院",
      "四大基础意识形态研发线",
      "文明治理与契约理论"
    ],
    "prereq": [
      "e1_regime"
    ],
    "isNew": true,
    "isUpdated": false,
    "col": 8,
    "row": 1,
    "story": "一块石头砸不碎冰河，一个人走不出荒原。当人类第一次放下手中的工具，转而凝视彼此的眼睛，一个比制造引擎更艰难的问题诞生了：亿万个截然不同的灵魂，凭什么愿意将命运交托给同一面旗帜？从这一刻起，我们不再只是适应世界，我们开始书写文明的律法。",
    "storyResponse": "去寻找凝聚人心的答案。",
    "x": 2220,
    "y": 156
  },
  {
    "id": "t_soc_conservative",
    "era": "theory",
    "icon": "reg_conservative",
    "title": "社会学：保守主义",
    "desc": "敬畏时间与历史试错沉淀下的智慧，在技术狂飙与剧烈动荡中稳住文化根脉、伦理底线与社会秩序，防止文明在失控的变革中自我撕裂。",
    "unlocks": [
      "文化传承与高内部稳定度",
      "自给自足稳态加成",
      "传统伦理与秩序护盾"
    ],
    "prereq": [
      "t_sociology"
    ],
    "isNew": true,
    "isUpdated": false,
    "col": 10,
    "row": 1,
    "story": "并非所有的变革都通向天堂，也并非所有的旧物都值得焚毁。那些流传千年的礼法、信仰与乡愁，是先人用无数次血泪试错为后世筑起的堤坝。当技术的狂风吹得一切摇摇欲坠，总要有人沉下心来守住文明的根脉——唯有铭记我们从何而来，才能在浩瀚星海中不至于忘却“何以为人”。",
    "storyResponse": "莫忘来时路，守住文明的锚点。",
    "x": 2760,
    "y": 156
  },
  {
    "id": "t_soc_liberal",
    "era": "theory",
    "icon": "reg_liberal",
    "title": "社会学：自由主义",
    "desc": "信任个体的尊严、创造力与多元思想，通过释放个体的探索欲与容忍异见，为文明提供源源不断的创新火种、自由市场活力与自我纠错弹性。",
    "unlocks": [
      "自由市场与跨国商贸网络",
      "多元创新与科研弹性",
      "经济联邦统一路线"
    ],
    "prereq": [
      "t_sociology"
    ],
    "isNew": true,
    "isUpdated": false,
    "col": 12,
    "row": 2,
    "story": "历史从未由整齐划一的回声推动，真正撬动时代的，往往是某个不被规训的灵魂发出的第一声异见。每一颗独立的头脑都是一座未被开采的星辰。松开束缚它的锁链，允许它去怀疑、去冒险、去按照自己的方式燃烧——因为没有人能预知，下一束照亮全人类的火光，会从哪一个自由的梦里诞生。",
    "storyResponse": "解开枷锁，让亿万种可能自由生长。",
    "x": 3300,
    "y": 248
  },
  {
    "id": "t_soc_authoritarian",
    "era": "theory",
    "icon": "reg_authoritarian",
    "title": "社会学：集权主义",
    "desc": "在灭顶危机、资源极度匮乏或跨越代际的超级工程面前，终结无休止的内耗与摇摆，以高度统一的绝对意志与雷霆执行力扛起文明存亡的重担。",
    "unlocks": [
      "全国总动员与绝对执行力",
      "跨代际超级工程速建",
      "星际殖民主义演进前置"
    ],
    "prereq": [
      "t_sociology"
    ],
    "isNew": true,
    "isUpdated": false,
    "col": 13,
    "row": 1,
    "story": "当灭顶的风暴逼近海岸，冗长的争吵本身就是一种背叛。有些跨越百年的宏伟蓝图，需要超越一代人私利的绝对远见；有些生死存亡的至暗时刻，需要一只永不动摇的铁腕。将分散的意志熔铸成同一柄利剑，把所有的重担与骂名扛在肩头——既然历史选择了由我们领航，就绝不许这艘巨轮在犹豫中沉没。",
    "storyResponse": "意志归于一处，执行最高指令。",
    "x": 3570,
    "y": 156
  },
  {
    "id": "t_soc_collectivist",
    "era": "theory",
    "icon": "reg_collectivist",
    "title": "社会学：集体主义",
    "desc": "超越狭隘孤立的“小我”，将亿万普通人的微小力量编织成改天换地的洪流，让个体在彼此托举中共享荣光、共渡寒冬，高效协作完成行星改造与赤道伊甸园。",
    "unlocks": [
      "全员协同大型工程加成",
      "拉普拉斯与伊甸园全票共识",
      "科技合并联邦路线"
    ],
    "prereq": [
      "t_sociology"
    ],
    "isNew": true,
    "isUpdated": false,
    "col": 14,
    "row": 1,
    "story": "一滴水离开大海便会干涸，一个人走出人群便难以抵御星际的严寒。当你把“我”汇入“我们”，平凡的双手便能托起遮天蔽日的穹顶，微弱的灯火便能连成改天换地的银河。这里没有被独自留在风雪里的孤魂，因为我们把彼此的后背交给了同胞——亿万颗心跳同频共振之时，连星辰也会为我们让路。",
    "storyResponse": "无人独行，我们共赴荣光。",
    "x": 3840,
    "y": 156
  },
  {
    "id": "t_soc_interstellar",
    "era": "theory",
    "icon": "reg_interstellar",
    "title": "终局社会学：星际共同体",
    "desc": "当文明跨越光年、散布于不同恒星与行星之间，超越地域、母星与主义的隔阂，在宇宙尺度下求同存异，让散落星海的人类共享同一份归属与守望。",
    "unlocks": [
      "全星系资源与算力一体化",
      "跨光年文明认同与和解",
      "星际终局治理形态"
    ],
    "prereq": [
      "t_sociology",
      "e3_rocket"
    ],
    "isNew": true,
    "isUpdated": false,
    "col": 32,
    "row": 1,
    "story": "在母星上曾令我们兵戎相见的国界、山海与主义，在距离故乡几十光年的深空回望时，不过是一粒微蓝尘埃上的浅浅折痕。或许我们在不同的星球演化出迥异的生活与信仰，但当冰冷的宇宙凝视我们时，我们共享同一段起源、同一副血脉与同一个名字。分歧不必消失，它终将在更辽阔的星海里达成和解。",
    "storyResponse": "无论身在何方，我们皆是人类。",
    "x": 8700,
    "y": 156
  }
];
