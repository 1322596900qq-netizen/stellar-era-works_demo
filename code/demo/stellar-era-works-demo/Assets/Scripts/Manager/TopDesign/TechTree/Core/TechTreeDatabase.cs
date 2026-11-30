using UnityEngine;

namespace TopDesign.TechTree.Core
{
    /// <summary>
    /// 文明演进全时代科技树静态数据（自下而上攀升布局 · 共 137 个独立徽标节点）。
    /// </summary>
    public static class TechTreeDatabase
    {
        public static readonly TechEraZone[] EraZones = new[]
        {
            new TechEraZone("theory", "理论科学轨", "#a78bfa", 30.0f, 648.0f, 385.0f, 3720.0f),
            new TechEraZone("era4", "时代四 · 星际重构、戴森球、拉普拉斯与赤道伊甸园", "#10b981", 435.0f, 126.0f, 1020.0f, 1542.0f),
            new TechEraZone("era3", "时代三 · 化工、自动化流水线与信息核能", "#38bdf8", 435.0f, 1672.0f, 1020.0f, 1536.0f),
            new TechEraZone("era2", "时代二 · 蒸汽与电气化", "#f59e0b", 435.0f, 3208.0f, 1020.0f, 1152.0f),
            new TechEraZone("era1", "时代一 · 中世纪拓荒", "#d99b66", 435.0f, 4360.0f, 1020.0f, 1034.0f),
        };

        public static readonly TechNodeData[] Nodes = new[]
        {
            new TechNodeData("e1_berry", "era1", "berry", "浆果采集", "采集野生浆果丛，解决拓荒初期村民最基础的口粮供应。", new[] { "采集小屋", "野生浆果" }, System.Array.Empty<string>(), 0, 0, 826.0f, 5320.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_build1", "era1", "woodhouse", "建造技术 I：木制建筑", "初始默认拥有。限制为仅能搭建 1 层木结构，无法形成中高密度住宅。", new[] { "1层低密度木屋", "3.5米自然土路", "一级存储前置" }, System.Array.Empty<string>(), 0, 1, 940.0f, 5320.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("e1_stone_tool", "era1", "stoneTool", "石制工具与抛光技术", "拾取地表散落石块抛光制作石斧、石镐、石锄；同步附加解锁挖水井（不单列科技）。", new[] { "石斧/石镐/石锄", "挖水井（附加解锁）", "地表拾石采集" }, System.Array.Empty<string>(), 0, 2, 1054.0f, 5320.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_storage1", "era1", "warehouse", "一级存储技术（固体仓库）", "建造遮风挡雨的木结构固体仓库，集中存放木材、石料、矿石与粮食。", new[] { "固体仓库", "区域物资集散", "二级存储前置" }, new[] { "e1_build1" }, 1, 0, 826.0f, 5192.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_wheat", "era1", "wheat", "小麦、面粉与面包", "用石锄开垦麦田，风车磨粉烘焙面包，支撑大规模聚落人口。", new[] { "小麦农场", "风车磨坊", "面包房" }, new[] { "e1_stone_tool", "e1_berry" }, 1, 1, 940.0f, 5192.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_wood", "era1", "wood", "伐木与木板", "借助石制工具砍伐森林并锯成木板，支撑房屋、渔屋与早期作坊建设。", new[] { "伐木营地", "锯木厂", "原木 ➔ 木板" }, new[] { "e1_stone_tool" }, 1, 2, 1054.0f, 5192.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_ferment", "era1", "beer", "小麦发酵与酒馆", "中世纪即可开展小麦发酵酿造啤酒并开设酒馆提升精神度；后续为理论农学提供发酵经验。", new[] { "小麦发酵作坊", "酒馆（提升精神度）", "乙醇基础" }, new[] { "e1_wheat" }, 2, 0, 712.0f, 5064.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_charcoal", "era1", "charcoal", "烧炭窑与砖坯", "焖烧原木得木炭，并烧制土砖与石砖，开启石质建筑与高温冶炼。", new[] { "烧炭窑（木炭）", "土砖与石砖", "冶炼前置" }, new[] { "e1_wood", "e1_stone_tool" }, 2, 1, 826.0f, 5064.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_fish", "era1", "fish", "渔屋", "有了木板后建造临水渔屋捕鱼，为后续造船与港口贸易打下基础。", new[] { "渔夫小屋", "河湖捕鱼" }, new[] { "e1_wood" }, 2, 2, 940.0f, 5064.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_hunt", "era1", "hunt", "野猪狩猎与肉铺", "使用石制武器与弓箭狩猎野猪，提供肉食并成为驯化畜牧的前提。", new[] { "猎人小屋", "屠夫肉铺", "石制武器/弓箭" }, new[] { "e1_stone_tool", "e1_wood" }, 2, 3, 1054.0f, 5064.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_mine1", "era1", "pickaxe", "一级挖掘技术（石镐挖掘）", "利用石镐与木支架突破地表限制，解锁全部基础矿物开采：铁矿、煤矿、铜矿、石灰石、硫矿、锂矿、金矿与沙子（均作为本科技解锁产物，不再单列矿脉科技）。", new[] { "石镐采矿", "铁矿/煤矿/铜矿/石灰石", "硫矿/锂矿/金矿/沙子" }, new[] { "e1_stone_tool", "e1_wood" }, 2, 4, 1168.0f, 5064.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_smelt", "era1", "smelt", "冶炼技术 I（低温烧砖）", "利用烧炭窑木炭进行低温窑烧，产出建筑用土砖与石砖，引出二级建造与高温冶炼技术 II。", new[] { "低温砖窑", "土砖与石砖", "冶炼技术 II 前置" }, new[] { "e1_charcoal", "e1_mine1" }, 3, 0, 883.0f, 4936.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_livestock", "era1", "livestock", "畜牧业", "驯化野生动物，解锁牧羊、牧马、牧牛三大分支。", new[] { "牧羊场", "牧马场", "牧牛场" }, new[] { "e1_hunt" }, 3, 1, 997.0f, 4936.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_build2", "era1", "brick", "建造技术 II：石质砖瓦", "使用土砖、石砖与抛光石建造多层石屋与石质道路。", new[] { "中密度石屋住宅", "石质道路", "港口/城堡前置" }, new[] { "e1_smelt" }, 4, 0, 826.0f, 4808.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_cloth", "era1", "cloth", "手工业：织布、棉衣与马车", "牧羊配手工业产出布匹棉衣，牧马配手工业解锁马车与陆路物流。", new[] { "织布坊/裁缝铺", "马车与马车物流", "帆布前置" }, new[] { "e1_livestock", "e1_wood" }, 4, 1, 940.0f, 4808.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_smelt2", "era1", "smelt", "冶炼技术 II（铁器与高炉）", "高温鼓风高炉冶炼铁矿石，正式打造铁制工具与铁质武器，并支撑玻璃、黄金冶炼与后续炼钢。", new[] { "炼铁高炉", "铁匠铺", "铁制工具/铁质武器" }, new[] { "e1_smelt", "e1_mine1" }, 4, 2, 1054.0f, 4808.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_plow", "era1", "wheat", "牛耕耕地", "牧牛结合铁制犁具大幅提升耕作效率（小麦并非绝对前置，人力亦可耕作）。", new[] { "铁犁牛耕", "大面积农田" }, new[] { "e1_livestock", "e1_smelt2" }, 5, 0, 769.0f, 4680.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_sail", "era1", "sail", "帆船", "木板结合帆布打造木质帆船，是建造港口与跨海航行的必要前置。", new[] { "木质帆船", "近海航行", "港口前置" }, new[] { "e1_fish", "e1_cloth" }, 5, 1, 883.0f, 4680.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_glass", "era1", "glass", "沙子冶炼与玻璃（含窗户）", "高温熔炼沙子制成玻璃，窗户作为解锁物品附属产出，不再单列科技。", new[] { "玻璃厂", "窗户（附属物品）", "光学镜片/混凝土前置" }, new[] { "e1_smelt2", "e1_mine1" }, 5, 2, 997.0f, 4680.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_gold", "era1", "gold", "黄金冶炼与高权重贸易", "独立于金矿开采的贵金属精炼与贸易体系，提炼黄金作为跨文明极高权重硬通货与金融储备。", new[] { "金矿冶炼", "黄金（极高贸易权重）" }, new[] { "e1_smelt2", "e1_mine1" }, 5, 3, 1111.0f, 4680.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_port", "era1", "port", "港口与航海", "依托帆船与二级建造修建港口，开启跨大洲贸易路线与海上登陆作战。", new[] { "海港码头", "跨大洲贸易航线", "两栖登陆作战" }, new[] { "e1_sail", "e1_build2" }, 6, 0, 940.0f, 4552.0f, TechNodeShape.Octagon),
            new TechNodeData("e1_regime", "era1", "regime", "社会体制（跨入时代二标志）", "时代一迈向时代二的基石标志！解锁政府、学校、贸易站、前哨站与城堡攻防；修建学校后正式开启顶部【理论科学轨】研究。", new[] { "政府 / 学校（开启理论研究）", "贸易站 / 前哨站", "社会体制单槽位面板" }, new[] { "e1_build2", "e1_smelt2", "e1_cloth", "e1_port" }, 7, 0, 940.0f, 4424.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("e2_sulfur", "era2", "sulfur", "硝石提炼", "利用畜牧业牲畜粪便与腐殖土提炼硝石（硫矿已由一级挖掘直接产出），是黑火药与基础化学的核心原料。", new[] { "硝石提炼场", "火药/基础化学前置" }, new[] { "e1_livestock", "e1_regime" }, 8, 0, 883.0f, 4296.0f, TechNodeShape.Octagon),
            new TechNodeData("t_math", "theory", "math", "基础数学与几何", "修建学校后开启的首个理论学科，涵盖计数、比例、几何测量与化学计量基础。", new[] { "基础几何测量", "账簿记账", "理论科学前置" }, new[] { "e1_regime" }, 8, 0, 330.0f, 4296.0f, TechNodeShape.Circle),
            new TechNodeData("e2_steel", "era2", "steel", "钢梁冶炼", "铁矿配煤炭转炉炼钢轧制钢梁，是三级高密度建筑、铁轨与钢船的骨架。", new[] { "炼钢厂", "钢梁/钢板", "钢轨" }, new[] { "e1_smelt2", "e1_regime" }, 8, 1, 997.0f, 4296.0f, TechNodeShape.Octagon),
            new TechNodeData("e2_gunpowder", "era2", "gunpowder", "黑火药与热武器（武器 II）", "硝石 + 木炭 + 硫磺配制黑火药，跨入火枪火炮等二级热武器与初级爆破。", new[] { "黑火药作坊", "热武器（二级武器）", "初级开山爆破" }, new[] { "e2_sulfur", "e1_charcoal" }, 9, 0, 940.0f, 4168.0f, TechNodeShape.Octagon),
            new TechNodeData("t_agronomy", "theory", "agronomy", "农学（理论）", "整合灌溉、畜牧与耕作经验，研究作物育种、土壤氮循环与硝石提炼。", new[] { "作物轮作", "硝石提炼理论", "现代温室前置" }, new[] { "t_math", "e1_plow", "e1_livestock", "e1_ferment" }, 9, 0, 102.0f, 4168.0f, TechNodeShape.Circle),
            new TechNodeData("t_calc", "theory", "calculus", "微积分", "处理连续变化率与积分的数学工具，经典力学与工程学的核心支柱。", new[] { "高等数学推导", "经典物理前置" }, new[] { "t_math" }, 9, 1, 216.0f, 4168.0f, TechNodeShape.Circle),
            new TechNodeData("t_chem", "theory", "chem", "基础化学", "基于数学数量关系的化学式与物质反应规律。", new[] { "酸碱反应", "元素配比", "化学实验台" }, new[] { "t_math", "e2_sulfur" }, 9, 2, 330.0f, 4168.0f, TechNodeShape.Circle),
            new TechNodeData("e2_greenhouse", "era2", "greenhouse", "基础农耕与现代温室", "由理论农学与玻璃结合升级，无视季节稳定产出多样化高产农作物。", new[] { "灌溉农田", "玻璃温室", "全天候农业供给" }, new[] { "t_agronomy", "e1_glass" }, 10, 0, 940.0f, 4040.0f, TechNodeShape.Octagon),
            new TechNodeData("t_physics", "theory", "physics", "经典物理（牛顿力学）", "力学三大定律与万有引力，支撑机械设计、三级建筑与天文学。", new[] { "工程力学", "机械设计", "三级建造理论支柱" }, new[] { "t_calc", "e1_build2" }, 10, 0, 330.0f, 4040.0f, TechNodeShape.Circle),
            new TechNodeData("e2_build3", "era2", "concrete", "建造技术 III：水泥与钢筋混凝土", "钢梁 + 石灰石水泥 + 玻璃 + 经典物理力学，解锁高密度现代建筑与三级住宅。", new[] { "水泥窑/搅拌站", "钢筋混凝土", "三级高密度住宅" }, new[] { "e2_steel", "e1_glass", "t_physics" }, 11, 0, 940.0f, 3912.0f, TechNodeShape.Octagon),
            new TechNodeData("t_astro", "theory", "astro", "天文学", "结合经典力学与光学玻璃望远镜，探索天体轨道与精密历法。", new[] { "天文台", "远洋精准导航", "轨道力学前置" }, new[] { "t_physics", "e1_glass" }, 11, 0, 102.0f, 3912.0f, TechNodeShape.Circle),
            new TechNodeData("t_fluid", "theory", "fluid", "流体力学", "研究液体与气体流动规律，是钢制巨轮、管网工程与航空的基础。", new[] { "船体水动力", "管网流体设计", "空气动力学前置" }, new[] { "t_physics" }, 11, 1, 216.0f, 3912.0f, TechNodeShape.Circle),
            new TechNodeData("t_thermo", "theory", "thermo", "热力学", "研究热功转换、熵与能量守恒，指导高效蒸汽机、内燃机与制冷技术。", new[] { "卡诺循环", "热机效率优化", "制冷循环理论" }, new[] { "t_physics", "t_calc" }, 11, 2, 330.0f, 3912.0f, TechNodeShape.Circle),
            new TechNodeData("e2_storage2", "era2", "tank", "二级存储技术（液体及气体存储）", "起初用于储存淡水，由一级固体存储与钢筋混凝土共同演进，后续支持原油、柴油与各类化工气液储罐。", new[] { "大型液体储罐", "高压气体球罐", "化工/石化缓冲库" }, new[] { "e1_storage1", "e2_build3" }, 12, 0, 883.0f, 3784.0f, TechNodeShape.Octagon),
            new TechNodeData("t_aero", "theory", "aero", "空气动力学", "流体力学在高速气流下的分支，直接解锁机翼升力与飞机设计。", new[] { "风洞实验", "机翼升力公式", "飞机前置" }, new[] { "t_fluid" }, 12, 0, 216.0f, 3784.0f, TechNodeShape.Circle),
            new TechNodeData("e2_steam", "era2", "steam", "蒸汽马达与蒸汽机", "矿坑抽水演进为通用旋转蒸汽机，解锁蒸汽马车、蒸汽拖拉机与工业动力。", new[] { "蒸汽抽水机", "通用蒸汽马达", "蒸汽马车/蒸汽拖拉机" }, new[] { "e2_steel", "t_thermo" }, 12, 1, 997.0f, 3784.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("t_prob", "theory", "prob", "概率论与统计力学", "从基础数学独立演进并在热力学统计中成熟，支撑核物理与信息论。", new[] { "统计力学", "质量抽检", "核物理前置" }, new[] { "t_math", "t_thermo" }, 12, 1, 330.0f, 3784.0f, TechNodeShape.Circle),
            new TechNodeData("e2_boiler", "era2", "boiler", "锅炉与蒸汽发电", "已取消高压/低压蒸汽区分。统一蒸汽锅炉直接驱动汽轮机，衔接一级发电。", new[] { "统一工业蒸汽锅炉", "蒸汽汽轮机", "一级发电前置" }, new[] { "e2_steam" }, 13, 0, 826.0f, 3656.0f, TechNodeShape.Octagon),
            new TechNodeData("t_volt", "theory", "volt", "初等电学（伏打电堆）", "通过化学电池首次获得稳定电流，是电磁学与电化学的直接起点。", new[] { "伏打电堆", "初级直流电", "电磁学前置" }, new[] { "t_chem", "e2_steam" }, 13, 0, 330.0f, 3656.0f, TechNodeShape.Circle),
            new TechNodeData("e2_steelship", "era2", "steelship", "钢制舰船（蒸汽船：货轮与战船）", "钢铁、机械、流体力学与热力学结合，木质帆船全面进化为远洋钢制舰船。", new[] { "钢制远洋货轮", "钢制战列舰", "跨洋大规模物流" }, new[] { "e1_sail", "e2_steam", "t_fluid", "t_calc" }, 13, 1, 940.0f, 3656.0f, TechNodeShape.Octagon),
            new TechNodeData("e2_train", "era2", "train", "蒸汽火车与铁路网", "蒸汽马达结合钢轨开启大宗重物陆路干线运输，后续可由内燃机升级。", new[] { "蒸汽火车头", "铁路货运站", "内燃机火车前置" }, new[] { "e2_steam", "e2_steel" }, 13, 2, 1054.0f, 3656.0f, TechNodeShape.Octagon),
            new TechNodeData("t_em", "theory", "em", "电磁学", "由初等电学与经典物理共同演进，揭示电磁感应与麦克斯韦方程组。", new[] { "电磁感应原理", "发电机/电动机理论", "无线电前置" }, new[] { "t_volt", "t_physics", "e2_boiler" }, 14, 0, 330.0f, 3528.0f, TechNodeShape.Circle),
            new TechNodeData("e2_power1", "era2", "power", "一级能源技术（燃煤/燃油火电）", "蒸汽驱动叠加电磁学原理实现大规模发电，原料可灵活选择煤炭或原油。", new[] { "火力发电厂（煤/油双燃料）", "高压输电网", "区域工业电气化" }, new[] { "e2_boiler", "t_em" }, 15, 0, 940.0f, 3400.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("t_bool", "theory", "bool", "布尔代数与图论", "继电器控制电路将布尔逻辑工程化，图论用于路网与管线拓扑优化。", new[] { "继电器逻辑控制", "路网/管线拓扑算法", "计算机前置" }, new[] { "t_math", "t_physics", "t_em" }, 15, 0, 102.0f, 3400.0f, TechNodeShape.Circle),
            new TechNodeData("t_linalg", "theory", "matrix", "线性代数", "源于基础数学并在电磁学多支路电路矩阵求解中爆发式发展。", new[] { "电路矩阵求解", "结构有限元", "计算机/核物理前置" }, new[] { "t_math", "t_em" }, 15, 1, 216.0f, 3400.0f, TechNodeShape.Circle),
            new TechNodeData("t_radio", "theory", "radio", "无线电技术", "前置仅为电磁学（不依赖计算机），与计算机科学为两条独立分支，解锁顺序自由。", new[] { "无线电广播", "远程无线通讯", "移动通讯前置" }, new[] { "t_em" }, 15, 2, 330.0f, 3400.0f, TechNodeShape.Circle),
            new TechNodeData("e2_bulb", "era2", "bulb", "电灯泡与城市照明（跨入时代三标志）", "玻璃泡壳配碳丝接入电网，实现全天候夜间作业与现代城市亮化。", new[] { "电灯泡工厂", "城市路灯照明", "夜间产能加成" }, new[] { "e2_power1", "e1_glass" }, 16, 0, 940.0f, 3272.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("t_cs", "theory", "cs", "计算机科学", "综合离散/布尔、微积分、概率论与线性代数，开启编程与自动化时代。", new[] { "算法与编程语言", "单片机前置", "数字逻辑架构" }, new[] { "t_calc", "t_prob", "t_linalg", "t_bool" }, 16, 0, 216.0f, 3272.0f, TechNodeShape.Circle),
            new TechNodeData("t_nucphys", "theory", "nuclear", "核物理学", "结合热力学、线性代数与概率论，揭示原子核裂变与聚变能量释放。", new[] { "链式反应理论", "同位素分离原理", "核能/核武器前置" }, new[] { "t_thermo", "t_linalg", "t_prob" }, 16, 1, 330.0f, 3272.0f, TechNodeShape.Circle),
            new TechNodeData("e3_oil", "era3", "oil", "原油开采", "时代三化工与现代重工的起点！开采地下油田获取原油，开启有机化学与石化分馏体系。", new[] { "抽油机（Oil Pump）", "原油管线", "石化工业起点" }, new[] { "e2_bulb", "e2_storage2" }, 17, 0, 940.0f, 3144.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("e3_airsep", "era3", "fluid", "空气分离", "深冷空分塔从空气中提取高纯度氮气与氧气，供给合成氨、炼钢与火箭。", new[] { "空气分离塔", "氮气（N2）", "氧气（O2）" }, new[] { "e2_power1", "e2_storage2", "e3_oil" }, 18, 0, 769.0f, 3016.0f, TechNodeShape.Octagon),
            new TechNodeData("t_orgchem", "theory", "orgchem", "有机化学", "在原油开采、基础化学与热力学基础上建立（无需电学），直接指导基础原油蒸馏、化纤塑料与有机药物。", new[] { "高分子合成理论", "有机药物研发", "精细化工" }, new[] { "t_chem", "t_calc", "t_thermo", "e3_oil" }, 18, 0, 330.0f, 3016.0f, TechNodeShape.Circle),
            new TechNodeData("e3_desal", "era3", "fluid", "海水淡化与盐水", "利用工业蒸汽热力淡化海水（无需电力），产出工业淡水与浓盐水支撑后续电解化工。", new[] { "热力海水淡化器", "工业淡水", "浓盐水" }, new[] { "e2_boiler", "e2_storage2", "e3_oil" }, 18, 1, 883.0f, 3016.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_food_proc", "era3", "wheat", "工厂化与饲料养殖", "工业化生产动物饲料并建立高密度现代养殖场（肉蛋禽类），稳定供给高密度城市与外星穹顶。", new[] { "食品加工厂", "养鸡场/肉蛋香肠", "高效率人口口粮" }, new[] { "e2_greenhouse", "e2_power1", "e3_oil" }, 18, 2, 997.0f, 3016.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_coking", "era3", "charcoal", "炼焦厂与甲苯分馏", "煤炭干馏产出焦炭、石墨与煤焦油，进一步分馏提取 TNT 核心原料甲苯。", new[] { "炼焦炉", "煤焦油 ➔ 甲苯", "工业石墨" }, new[] { "e2_steel", "e3_oil" }, 18, 3, 1111.0f, 3016.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_dist0", "era3", "distill", "基础原油蒸馏", "应用有机化学原理优化原油初炼分馏工艺，高效制取基础柴油，快速启动早期柴油机械并伴生废气与废水。", new[] { "基础蒸馏器", "初级柴油", "废气/废水副产" }, new[] { "e3_oil", "t_orgchem" }, 19, 0, 826.0f, 2888.0f, TechNodeShape.Octagon),
            new TechNodeData("t_bio", "theory", "dna", "生物学", "由理论农学与有机化学共同演进，揭示细胞、遗传与生命代谢规律。", new[] { "微生物学", "医学前置", "生态学前置" }, new[] { "t_agronomy", "t_orgchem" }, 19, 0, 330.0f, 2888.0f, TechNodeShape.Circle),
            new TechNodeData("e3_electrolysis", "era3", "chem", "电解制氯与氢", "通电电解浓盐水或淡水，生产氯气（造塑料/提钛）与氢气（合成氨/裂化）。", new[] { "工业电解槽", "氯气（Cl2）", "氢气（H2）" }, new[] { "e3_desal", "e2_power1" }, 19, 1, 940.0f, 2888.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_acid", "era3", "chem", "硫酸与氢氟酸", "硫磺制浓硫酸、萤石制氢氟酸，是硝化炸药、铀矿浸出与晶圆蚀刻的血液。", new[] { "硫酸工厂", "氢氟酸产线", "强酸工业原料" }, new[] { "e1_mine1", "e3_airsep" }, 19, 2, 1054.0f, 2888.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_dist1", "era3", "distill", "原油蒸馏 I 阶段（重油/中油）", "独立一级分馏塔：产重油（铺设现代沥青公路）、中油与酸性水。", new[] { "蒸馏塔 I", "重油（沥青原料）", "中油 / 酸性水" }, new[] { "e3_dist0" }, 20, 0, 712.0f, 2760.0f, TechNodeShape.Octagon),
            new TechNodeData("t_ecology", "theory", "agronomy", "生态学", "由生物学演进，研究封闭生态系统与大气循环，直接支撑生态穹顶与行星大气改造。", new[] { "封闭生态循环", "生态穹顶理论", "行星改造学前置" }, new[] { "t_bio" }, 20, 0, 216.0f, 2760.0f, TechNodeShape.Circle),
            new TechNodeData("e3_ammonia", "era3", "chem", "合成氨、化肥与浓硝酸", "氮气 + 氢气合成氨气；一方面生产高效化肥，另一方面催化氧化制浓硝酸。", new[] { "合成氨工厂", "化肥 I/II", "氨氧化浓硝酸产线" }, new[] { "e3_airsep", "e3_electrolysis" }, 20, 1, 826.0f, 2760.0f, TechNodeShape.Octagon),
            new TechNodeData("t_medicine", "theory", "hospital", "医学（理论）", "由生物学演进，系统研究人体解剖、病理与药理机制，直接支撑有机药物与一级医院。", new[] { "现代药理学", "临床医疗体系", "一级医院前置" }, new[] { "t_bio" }, 20, 1, 330.0f, 2760.0f, TechNodeShape.Circle),
            new TechNodeData("e3_ice", "era3", "engine", "内燃机", "原油燃料与蒸汽马达机械结构融合，高功重比动力核心，驱动现代载具。", new[] { "内燃机工厂", "内燃机核心模块", "现代交通动力起点" }, new[] { "e3_dist0", "e2_steam", "t_thermo" }, 20, 2, 940.0f, 2760.0f, TechNodeShape.Octagon),
            new TechNodeData("e2_libattery", "era3", "lithium", "锂电池制造", "涉及强酸化工工艺，归属时代三！结合锂矿、硫酸与初等电学制造高密度储能锂电池。", new[] { "锂电池工厂", "移动储能模块", "电网调峰/电子设备前置" }, new[] { "e1_mine1", "t_volt", "e3_acid" }, 20, 3, 1054.0f, 2760.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_poly_si", "era3", "glass", "高纯多晶硅提炼", "石英砂与酸类反应还原提纯多晶硅，为硅片、太阳能板与芯片提供基底。", new[] { "多晶硅还原炉", "电子级多晶硅" }, new[] { "e1_glass", "e3_acid" }, 20, 4, 1168.0f, 2760.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_asphalt", "era3", "road", "沥青公路与现代立体路网", "利用蒸馏 I 产出的重油铺设双向多车道沥青高速与立交桥，实现客货分离。", new[] { "重油沥青搅拌", "7米+/多车道沥青高速", "立体立交桥" }, new[] { "e3_dist1", "e2_build3" }, 21, 0, 541.0f, 2632.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_dist2", "era3", "distill", "原油蒸馏 II 阶段（柴油/轻油）", "独立二级分馏塔：将中油精细分馏为车用柴油与轻油。", new[] { "蒸馏塔 II", "高品质柴油", "轻油" }, new[] { "e3_dist1" }, 21, 1, 655.0f, 2632.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_plane", "era3", "heli", "飞行器", "由空气动力学与内燃机解锁的初级航空科技，解锁物品为直升机；后续结合物联网演进为无人机与客运飞机跑道。", new[] { "直升机", "停机坪", "无人机/民航前置" }, new[] { "t_aero", "e3_ice" }, 21, 2, 769.0f, 2632.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_dtrain", "era3", "train", "内燃机火车", "由蒸汽火车与内燃机直接升级，牵引力与时速大幅跃升且免去沿途加煤加水。", new[] { "内燃机车头", "高速重型货运干线" }, new[] { "e2_train", "e3_ice" }, 21, 3, 883.0f, 2632.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_mcu", "era3", "chip", "编程与单片机（半自动化）", "先于通用计算机普及，单片机直接接管产线控制，让工厂人力需求直接减半！", new[] { "单片机控制器", "工厂半自动化（人力-50%）", "可编程逻辑" }, new[] { "t_cs", "e3_poly_si" }, 21, 4, 997.0f, 2632.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_sour", "era3", "chem", "酸性水汽提与废气洗涤", "处理石化酸性水与工业废气，回收硫磺、氨气与净水，抑制现代都市污染危机。", new[] { "酸性水汽提塔", "废气洗涤塔", "环保硫磺回收", "城市补给与垃圾回收前置" }, new[] { "e3_dist1", "e1_mine1" }, 21, 5, 1111.0f, 2632.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_tnt", "era3", "tnt", "TNT 硝化炸药（挖掘 III / 武器 III）", "甲苯 + 浓硝酸 + 浓硫酸硝化合成 TNT，实现快速穿山爆破、拆迁与火炮/坦克武器 III。", new[] { "硝化工厂（TNT）", "三级挖掘：快速炸山穿隧", "三级武器：火炮与坦克" }, new[] { "e3_coking", "e3_ammonia", "e3_acid", "e3_ice" }, 21, 6, 1225.0f, 2632.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_solar", "era3", "solar", "二级能源：太阳能光伏板", "高纯多晶硅结合锂电池储能实现清洁太阳能发电，零排放补充城市电网。", new[] { "太阳能光伏阵列", "分布式清洁电力" }, new[] { "e3_poly_si", "e2_libattery", "e2_power1" }, 21, 7, 1339.0f, 2632.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_dist3", "era3", "distill", "原油蒸馏 III 阶段（石脑油/燃料气）", "独立三级分馏塔：将轻油分离为化工母料石脑油与清洁燃料气，并催生有机化学。", new[] { "蒸馏塔 III", "石脑油（塑料/橡胶原料）", "燃料气" }, new[] { "e3_dist2" }, 22, 0, 883.0f, 2504.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_city_recycle", "era3", "recycle", "城市补给与垃圾回收中心", "整合 Plan B 城市后勤：集中向高密度都市输血补给，并回收城市垃圾再生金属与聚合物。", new[] { "城市补给中心", "垃圾回收再生厂", "高密度都市维稳" }, new[] { "e3_asphalt", "e2_build3", "e3_sour" }, 22, 1, 997.0f, 2504.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_crack", "era3", "distill", "催化裂化装置", "将过剩重油/轻油配合氢气与蒸汽裂解，按需灵活调配柴油、石脑油与燃料气比例。", new[] { "催化裂化塔", "石化产物动态配平" }, new[] { "e3_dist3", "e3_electrolysis" }, 23, 0, 826.0f, 2376.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_plastic", "era3", "orgchem", "纤维与聚合塑料厂", "由原油蒸馏 III 石脑油裂解单体聚合生产工业塑料与合成化学纤维（涤纶/锦纶衣物），前置结合传统纺织手工业。", new[] { "聚合塑料", "化纤衣物（现代服装）", "微芯片/医疗原料" }, new[] { "e3_dist3", "e3_electrolysis", "t_orgchem", "e1_cloth" }, 23, 1, 940.0f, 2376.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_rubber", "era3", "rubber", "合成橡胶厂", "石脑油与硫磺合成工业橡胶，是轮胎、履带减震、密封件与传送带的必备原料。", new[] { "合成橡胶厂", "工业橡胶/轮胎", "现代车辆前置" }, new[] { "e3_dist3", "e1_mine1" }, 23, 2, 1054.0f, 2376.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_med", "era3", "hospital", "有机药物与一级医院", "有机化学 ➔ 有机药物 ➔ 现代医学 ➔ 一级医院（合并医疗用品），显著提高市民寿命与工作年限。", new[] { "有机制药厂", "抗生素与医疗用品", "一级医院（延长寿命/工龄）" }, new[] { "t_medicine", "t_orgchem", "e3_plastic", "e1_ferment" }, 24, 0, 769.0f, 2248.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_conveyor", "era3", "conveyor", "传送带与管道自动化网络", "橡胶 + 钢材 + 电力搭建全自动散料传送带与液体管网，释放地表卡车压力。", new[] { "散料传送带", "工业液体管道", "分流/平衡器" }, new[] { "e3_rubber", "e2_steel", "e2_power1" }, 24, 1, 883.0f, 2248.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_mine2", "era3", "excavator", "二级挖掘技术（挖掘机与车辆）", "配方：内燃机 + 玻璃 + 钢梁 + 橡胶。解锁现代挖掘机、卡车、汽车与农用拖拉机！", new[] { "现代挖掘机与矿卡", "汽车/卡车/拖拉机", "大规模地形挖填" }, new[] { "e3_ice", "e3_rubber", "e2_steel", "e1_glass" }, 24, 2, 997.0f, 2248.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_chip", "era3", "chip", "硅片与微芯片（通用计算机）", "硅片 + 塑料 + 铜 + 氢氟酸在洁净室制造微芯片，迈向通用计算机与高度自动化。", new[] { "洁净室晶圆厂", "微芯片", "通用计算机与全自动产线", "算力 TPU 矩阵前置" }, new[] { "e3_mcu", "e3_poly_si", "e3_plastic", "e3_acid" }, 24, 3, 1111.0f, 2248.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("t_mobile", "era3", "radio", "移动通讯", "无线电技术与通用微芯片计算机交汇产生的第三时代应用技术，实现便携式高速无线互联。", new[] { "移动通讯设备", "蜂窝基站", "物联网前置" }, new[] { "t_radio", "e3_chip" }, 25, 0, 826.0f, 2120.0f, TechNodeShape.Octagon),
            new TechNodeData("t_quantum", "theory", "quantum", "量子力学", "依赖通用微芯片计算机完成大量精密电学与概率实验，掌握量子信息守恒定律。", new[] { "量子信息守恒定律", "高能粒子物理前置", "量子计算机前置" }, new[] { "t_nucphys", "e3_chip" }, 25, 0, 330.0f, 2120.0f, TechNodeShape.Circle),
            new TechNodeData("e3_tpu", "era3", "chip", "算力 TPU 矩阵", "由硅片与微芯片解锁的专用张量计算集群建筑，是训练与运行人工智能 LLM 的核心算力底座。", new[] { "算力 TPU 矩阵建筑", "AI 大模型训练算力", "人工智能 LLM 前置" }, new[] { "e3_chip" }, 25, 1, 940.0f, 2120.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_hard_mine", "era3", "pickaxe", "坚硬矿物开采（铀矿与钛矿）", "由 TNT 爆破衍生出的深层坚硬岩体采矿技术，包含两大分支小标题：【铀矿开采】与【钛矿开采】。", new[] { "小标题：铀矿开采", "小标题：钛矿开采", "深层硬岩爆破采掘" }, new[] { "e3_tnt", "e3_mine2" }, 25, 2, 1054.0f, 2120.0f, TechNodeShape.Octagon),
            new TechNodeData("t_iot", "era3", "iot", "物联网 (IoT)", "第三时代应用技术：移动通讯与传感器网络全面覆盖，解锁服务器与基站、无人机空管与民航客运。", new[] { "万物互联协议", "服务器与基站前置", "无人机/民航空管前置" }, new[] { "t_mobile" }, 26, 0, 769.0f, 1992.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_ai_llm", "era3", "ai", "人工智能 LLM", "依托微芯片通用计算机诞生大语言模型，极大推进全文明工程设计与科研进度！", new[] { "LLM 算力中心", "科研速度大幅跃升", "世界模型前置" }, new[] { "e3_chip", "t_cs", "e3_tpu" }, 26, 1, 883.0f, 1992.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_uranium", "era3", "nuclear", "铀同位素富集厂", "接收坚硬矿物开采产出的铀矿，在富集厂分离为低浓铀（发电）、高浓铀（核武）与贫铀 U238（快堆），全程无钚简化。", new[] { "铀矿开采场", "铀同位素富集厂", "低浓铀 / 高浓铀 / U238" }, new[] { "e3_hard_mine", "t_nucphys", "e3_acid", "e3_ammonia" }, 26, 2, 997.0f, 1992.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_titanium", "era3", "titanium", "钛合金冶炼（含星际特种钛合金）", "接收坚硬矿物开采产出的钛矿，经氯化还原冶炼海绵钛、基础钛合金与星际特种钛合金（不再单独设科技点）。", new[] { "氯化/还原钛厂", "基础钛合金", "星际特种钛合金（产物）" }, new[] { "e3_hard_mine", "e3_electrolysis", "e3_coking" }, 26, 3, 1111.0f, 1992.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_aviation", "era3", "plane", "客运飞机与机场跑道", "结合直升机空气动力基础与物联网精密空管，正式解锁民航客运飞机与现代机场跑道。", new[] { "客运飞机", "机场跑道", "跨洲客运与航空物流" }, new[] { "e3_plane", "t_iot", "e3_dist2", "e2_build3" }, 27, 0, 598.0f, 1864.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_nuc1", "era3", "nuclear", "一级低效能核电站（裂变）", "消耗低浓铀稳定输出高基荷核电，同时产出乏燃料供后续后处理。", new[] { "一级裂变核电站", "乏燃料副产", "清洁基荷电力" }, new[] { "e3_uranium", "e2_build3" }, 27, 1, 712.0f, 1864.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_world_model", "era3", "ai", "世界模型与智械（重大社会事件）", "物理世界模型 + 智械实现几乎零人力全自动化！触发重大事件：集权/集体主义易通过，自由主义反对极高。", new[] { "全自动智械工厂（近零人力）", "重大社会政策事件", "纳米机器人/外星集群前置" }, new[] { "e3_ai_llm", "e3_conveyor" }, 27, 2, 826.0f, 1864.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("e3_server_station", "era3", "radio", "服务器与基站", "物联网落地基础设施：建设大型数据中心服务器集群与广域通信基站，支撑卫星网络与 GPS 通信。", new[] { "数据中心服务器", "广域通信基站", "卫星网络与 GPS 前置" }, new[] { "t_iot", "e3_chip" }, 27, 3, 940.0f, 1864.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_drone_net", "era3", "drone", "无人机物流网", "飞行器结合物联网直接落地于时代三！无视地形水域实现全城点对点空中货运。", new[] { "无人机基站", "全城空中货运网", "外星无人机集群前置" }, new[] { "e3_plane", "t_iot", "e2_libattery" }, 27, 4, 1054.0f, 1864.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_tbm", "era3", "tbm", "盾构机（山体隧道工程）", "替代传统采矿机，专门用于在山体之间直接打通地下隧道与星球轨道地下干线。", new[] { "重型盾构机", "穿山公路/铁路隧道", "地下轨道干线" }, new[] { "e3_mine2", "e3_titanium" }, 27, 5, 1168.0f, 1864.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_manhattan", "era3", "nuclear", "曼哈顿计划与核武器", "利用富集厂产出的高浓铀 U235 研制战略铀弹，形成终极军事威慑。", new[] { "曼哈顿工程", "战略铀弹（无钚简化）", "终极外交威慑" }, new[] { "e3_uranium", "e3_tnt" }, 27, 6, 1282.0f, 1864.0f, TechNodeShape.Octagon),
            new TechNodeData("e3_fast_breeder", "era3", "nuclear", "乏燃料后处理与 U238 快堆", "纯铀简化设定：不做钚产线，直接回收并消耗贫铀 U238 实现高效增殖发电。", new[] { "乏燃料后处理厂", "U238 快中子堆", "时代四核聚变前置" }, new[] { "e3_nuc1" }, 28, 0, 826.0f, 1736.0f, TechNodeShape.Octagon),
            new TechNodeData("t_hep", "theory", "antimatter", "高能粒子物理", "基于对裂变核反应堆长期观测积累与量子力学建立，研究强弱核力、质能转化与反物质生成理论。", new[] { "巨型粒子加速器理论", "反物质生成理论", "超重稳定岛元素理论" }, new[] { "t_quantum", "e3_nuc1" }, 28, 0, 330.0f, 1736.0f, TechNodeShape.Circle),
            new TechNodeData("e3_rocket", "era3", "rocket", "太空火箭与人造卫星（跨入时代四标志）", "时代三最后一个标志性节点！整合人造卫星与 GPS 全球定位星座作为发射产物，开启永久全局视野与星际时代。", new[] { "火箭发射场", "人造卫星与 GPS（产物）", "永久全局视野 / 跨入时代四" }, new[] { "e3_titanium", "e3_chip", "e3_airsep", "e3_electrolysis", "t_astro", "e3_server_station" }, 28, 1, 940.0f, 1736.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("e4_swarm", "era3", "drone", "无人机枢纽、漫游车与集群装配", "时代三后期自动化集大成：结合世界模型智械与无人机网，实现自动化基建、采矿与外星先遣着陆绿化。", new[] { "外星无人机枢纽/漫游车", "无人机集群装配厂", "自动化外星绿化" }, new[] { "e3_world_model", "e3_drone_net", "e3_titanium" }, 28, 2, 1054.0f, 1736.0f, TechNodeShape.Octagon),
            new TechNodeData("t_terraforming", "theory", "eden", "行星改造学", "结合生态学与太空卫星观测数据，建立行星大气、温度、水循环与磁场改造模型。", new[] { "行星气候模型", "温室气体改造前置", "宜居星筛选（需自带熔岩磁场）" }, new[] { "t_ecology", "e3_rocket" }, 29, 0, 330.0f, 1608.0f, TechNodeShape.Circle),
            new TechNodeData("t_uft", "theory", "quantum", "统一场论", "在高能粒子物理之后统一四大基本力，掌握时空操控技术：解锁量子引力约束场（制造致密核凝聚态材料）、曲率驱动与虫洞信息通道。", new[] { "量子引力约束场", "阿库别瑞曲率泡理论前置", "微观信息虫洞理论" }, new[] { "t_hep", "e4_qcomp" }, 33, 0, 330.0f, 1096.0f, TechNodeShape.Circle),
            new TechNodeData("t_alcubierre", "theory", "warp", "阿库别瑞曲率泡理论", "由统一场论衍生，利用负能量密度压缩前方空间、膨胀后方空间，并在中间维持平直时空泡；同时衍生微观信息虫洞理论。", new[] { "负能量场发生器理论", "曲率飞船理论", "微观信息虫洞理论" }, new[] { "t_uft", "e4_high_atom", "e4_antimatter" }, 36, 0, 330.0f, 712.0f, TechNodeShape.Circle),
            new TechNodeData("e3_x_crack", "era4", "distill", "X射线裂解", "时代四第一个科技节点！依托近地轨道空间实验室的强辐射环境突破 X 射线裂解工艺，将精炼油深度裂解为高纯度氢气与高能石墨，开启纳米航天材料链。", new[] { "X射线裂解塔", "高效制氢与高能石墨" }, new[] { "e3_crack", "e3_rocket" }, 29, 0, 940.0f, 1608.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("e4_poly_ht", "era4", "orgchem", "高分子聚合物", "先进高分子聚合物与复合纳米材料，是开启第四级星际建造技术与纳米机器人的核心材料。", new[] { "特种高分子聚合物", "第四级建造技术前置", "纳米机器人前置" }, new[] { "e3_plastic", "t_orgchem", "e3_x_crack" }, 30, 0, 883.0f, 1480.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_cnt", "era4", "titanium", "碳纳米管与石墨烯框架", "高能石墨与钛合金合成石墨烯与碳纳米管；支撑太空电梯，并与世界模型智械共同解锁纳米机器人。", new[] { "石墨烯产线", "碳纳米管缆索", "纳米机器人前置" }, new[] { "e3_x_crack", "e3_titanium", "t_orgchem" }, 30, 1, 997.0f, 1480.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_build4", "era4", "concrete", "建造技术 IV：高分子与星际建造", "由高分子聚合物解锁的第四级星际建造技术！外星殖民地几乎所有基础建筑与自动化流水线均需采用高分子复合材料重新设计重构，并衍生出专供戴森球、太空电梯与赤道伊甸园等超级巨构的配套自动化衍生工厂，以工业反哺城市进化。", new[] { "高分子重构工业流水线", "巨构配套衍生工厂", "模块化穹顶/四代生态城前置" }, new[] { "e4_poly_ht", "e2_build3" }, 31, 0, 769.0f, 1352.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("e4_superheavy", "era4", "quantum", "超重稳定岛元素与常温超导", "由【高能粒子物理】解锁！合成质子数 Z=114~126 附近的长寿命准稳定同位素（半衰期达百万年级）；利用超重原子核极强正电荷引发的【相对论电子效应（强自旋-轨道耦合）】，构建常温常压下的拓扑超导平带。", new[] { "长寿命准稳定岛同位素", "拓扑超导平带（常温超导电网）", "量子存储阵列 / 超导线圈阵列" }, new[] { "t_hep", "e4_cnt" }, 31, 1, 883.0f, 1352.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_nanobot", "era4", "drone", "纳米机器人", "由碳纳米管、高分子聚合物与世界模型智械联合解锁，可在分子/细胞尺度执行精密制造与基因编辑。", new[] { "纳米装配集群", "分子级精密修复", "基因工程前置" }, new[] { "e4_cnt", "e4_poly_ht", "e3_world_model" }, 31, 2, 997.0f, 1352.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_elevator", "era4", "elevator", "太空电梯与近地空间站", "依托碳纳米管与星际特种钛合金直连地表与近地轨道，以极低成本吞吐海量物资，成为星际物流总枢纽。", new[] { "行星太空电梯", "近地空间站", "星际物流运输网" }, new[] { "e4_cnt", "e3_rocket", "e3_titanium" }, 31, 3, 1111.0f, 1352.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("e4_gene", "era4", "dna", "基因工程", "大幅后置！依赖纳米机器人深入细胞级编辑，结合生物学与医学改造人体基因，实现寿命翻倍与适应外星环境。", new[] { "纳米级人体基因编辑", "人类寿命翻倍", "外星环境适应性" }, new[] { "e4_nanobot", "t_bio", "e3_med" }, 32, 0, 712.0f, 1224.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_qcomp", "era4", "quantum", "量子计算机", "以稳定岛【量子存储阵列】为存储单元，可依据量子信息守恒定律对物质量子信息进行编辑转换（传送门前身），并负责曲率泡实时闭环调控。", new[] { "物质量子信息编辑转换", "曲率泡实时闭环调控", "量子信息传送门前置" }, new[] { "t_quantum", "e4_superheavy", "e3_ai_llm" }, 32, 1, 826.0f, 1224.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_dome", "era4", "dome", "模块化穹顶", "外星殖民前哨站！依赖第四级建造技术、城市补给与垃圾回收中心（穹顶内部自循环）、现代养殖与生态学。", new[] { "模块化生态穹顶", "穹顶水培农场", "外星前哨定居点" }, new[] { "t_ecology", "e4_build4", "e3_food_proc", "e4_elevator", "e3_city_recycle" }, 32, 2, 940.0f, 1224.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_solar_sail", "era4", "solar", "太阳帆计划（前期恒星能源）", "戴森球工程的起点（戴森云阶段）！利用碳纳米管轻质框架在恒星轨道批量部署太阳帆阵列，提供星际前期过渡能源，并为后续全面合拢【四级能源：戴森球】铺路。", new[] { "轨道太阳帆阵列（戴森云）", "四级能源：戴森球前置" }, new[] { "e4_cnt", "e4_elevator" }, 32, 3, 1054.0f, 1224.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_lunar", "era4", "rocket", "月球基地与氦-3采集", "经由太空电梯与无人集群在月球建立前哨，开采地球极度稀缺的核聚变核心燃料——氦-3。", new[] { "月球采矿基地", "氦-3 战略燃料", "核聚变前置" }, new[] { "e4_elevator", "e4_swarm" }, 32, 4, 1168.0f, 1224.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_ghg", "era4", "chem", "温室气体发生器 (SF6)", "选择自带熔岩磁场的候选星球后，大规模排放 SF6 强效温室气体，实时抬升全球气温与大气压。", new[] { "SF6 温室气体工厂", "全球气温/气压实时上升" }, new[] { "t_terraforming", "e4_dome" }, 33, 0, 826.0f, 1096.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_digital_twin", "era4", "quantum", "行星级数字孪生 (Digital Twin)", "在量子计算机算力中为母星、第二家园与伊甸园构建 1:1 原子级实时镜像模型，实现【局部星球未来预测】：提前推演气候演变、生态平衡、自动化流水线瓶颈与地质灾害，防患于未然。", new[] { "母星/殖民星 1:1 实时镜像", "局部星球未来预测推演", "拉普拉斯超级世界模型前置" }, new[] { "e4_qcomp", "e3_world_model", "e3_server_station" }, 33, 1, 940.0f, 1096.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_fusion", "era4", "power", "三级能源：超级磁场环与核聚变", "依托月球氦-3与常温超导磁场环实现可控核聚变，开启星际级清洁能源底座。", new[] { "超级磁场环", "核聚变电站", "轨道采集/对撞机前置" }, new[] { "e4_lunar", "e4_superheavy", "e3_fast_breeder", "e3_solar" }, 33, 2, 1054.0f, 1096.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("e4_accelerator", "era4", "quantum", "巨型粒子加速器", "由高能粒子物理衍生，利用超重稳定岛超导磁场在真空管道中将裸原子核加速至极高动能，专门用于制造高原子材料。", new[] { "巨型环形粒子加速器", "高能裸核粒子束", "高原子材料前置" }, new[] { "t_hep", "e4_fusion", "e4_superheavy" }, 34, 0, 826.0f, 968.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_antimatter", "era4", "antimatter", "微型粒子对撞机与反物质", "由高能粒子物理衍生，专门通过微型粒子对撞机合成并约束反物质（超越核能的超高密能源），为反物质弹与曲率驱动供能。", new[] { "微型粒子对撞机", "反物质储备", "曲率驱动/反物质弹供能" }, new[] { "t_hep", "e4_fusion", "e4_superheavy" }, 34, 1, 940.0f, 968.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_orbital_col", "era4", "sat", "轨道采集器（气态巨星）", "部署在木星等气态巨行星轨道，依托超级磁场环无限采集海量氢气与重氢，支撑星际化工能源。", new[] { "气态巨星轨道采集器", "无限氢气/重氢供给" }, new[] { "e4_elevator", "e4_fusion" }, 34, 2, 1054.0f, 968.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_high_atom", "era4", "titanium", "高原子材料（奇异夸克滴原胚）", "【奇异化轰击工艺】利用巨型粒子加速器将剥离电子的裸重核加速至近光速对撞，短暂制造夸克-胶子等离子体（QGP），诱导部分下夸克转化为奇异夸克，冷却捕获基于威滕假说、在零外部压力下即可自稳不炸的微米级【奇异滴（高原子材料原胚）】。", new[] { "奇异夸克滴（零压自稳原胚）", "曲率泡理论前置", "中子鞘梭核膜原料" }, new[] { "t_uft", "e4_accelerator", "e4_superheavy" }, 35, 0, 826.0f, 840.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_star_core_pillar", "era4", "solar", "四级能源：戴森球（戴森云 ➔ 戴森壳）", "放弃存在力学与热力学硬伤的实心采集柱，正式回归经典的恒星级巨构——戴森球！承接前期太阳帆计划（戴森云），依托太空电梯、碳纳米管框架与常温超导接收网，分阶段模块化构筑包裹恒星的戴森壳，彻底实现恒星级无限能源自由，为海量反物质生产、拉普拉斯算力与赤道伊甸园供能。", new[] { "戴森球节点与光子接收阵列", "恒星级无限能源自由", "超级世界模型/伊甸园供能" }, new[] { "e4_solar_sail", "e4_cnt", "e4_superheavy", "e4_fusion", "e4_orbital_col" }, 35, 1, 940.0f, 840.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("e4_am_bomb", "era4", "antimatter", "反物质弹（行星毁灭级武器）", "曼哈顿计划核武器的终极星际演进！依赖反物质三级能源，一发即可将整颗星球的一半炸没，提供极致的终局威慑与趣味性。", new[] { "战略反物质弹", "半星级毁灭打击", "终极军事威慑" }, new[] { "e3_manhattan", "e4_antimatter" }, 35, 2, 1054.0f, 840.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_droplet", "era4", "titanium", "致密核凝聚态材料与“中子鞘梭”", "【奇异夸克核凝聚态 + 微型自持力场闭环】1. 核膜压延：消耗约 0.16kg 反物质供能，在统一场论量子引力约束腔内将奇异滴压延为单层核厚 10⁻¹⁵m 的二维奇异核膜（空客 A320 体积、表面积 1200m²、核密度 2×10¹⁷kg/m³ ➔ 膜质量 240 吨）；2. 拓扑锁形：内衬超重稳定岛常温超导线圈，激发微型统一场论力场将核膜“绷紧”成绝对光滑刚体并隔绝船舱普通物质防吞噬；3. 双态能耗：静态待机靠超导闭环电流零损耗维持（断油不自爆），进入曲率航行/恒星潮汐/受击等动态抗压时必须持续供能，过载则软化或退出曲率。", new[] { "中子鞘梭（奇异核膜舰体）", "双态自持拓扑力场（断油不炸）", "硬扛曲率泡时空畸变" }, new[] { "e4_high_atom", "e4_antimatter", "t_uft", "e4_superheavy" }, 36, 0, 883.0f, 712.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_laplace", "era4", "ai", "超级世界模型：拉普拉斯 (Laplace)", "以物理学经典“拉普拉斯妖”命名，由量子计算机、行星级数字孪生与戴森球无限能源共同驱动的超级 AI 文明中枢！全面接管母星、第二家园与赤道伊甸园的数字城市与全自动化流水线运转，人类彻底从生存劳动中解放，GDP 指标正式退役。（体制锁：集权主义严厉否决交权予 AI，无法解锁）", new[] { "全自动数字城市中枢（拉普拉斯）", "后稀缺社会（GDP 指标退役）", "基因工程 II / 赤道伊甸园前置" }, new[] { "e4_digital_twin", "e4_star_core_pillar" }, 36, 1, 997.0f, 712.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("e4_warp", "era4", "warp", "曲率飞船（阿库别瑞曲率驱动）", "三大核心支柱：1.负能量场发生器（统一场论+反物质，前缩后胀形成平直时空泡）；2.超导线圈阵列（稳定岛超导布置于核膜内侧塑形时空泡）；3.量子计算机实时闭环调控（避开恒星/行星引力干扰）。用于前往目标星系建立前哨站！", new[] { "负能量场发生器", "超光速曲率飞船", "跨星系前哨建站" }, new[] { "t_alcubierre", "e4_droplet", "e4_antimatter", "e4_superheavy", "e4_qcomp" }, 37, 0, 826.0f, 584.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("e4_info_wormhole", "era4", "radio", "信息虫洞（微观虫洞信息通道）", "统一场论与阿库别瑞理论衍生：微观尺度稳定虫洞，开口极细仅容光子与量子信号穿过（无法通过宏观实体），实现跨星系近瞬时通信。受限于【贝肯斯坦上限 (Bekenstein Bound)】，虫洞喉部面积决定单位时间信息吞吐带宽，需随负能量/反物质供能逐步升级。", new[] { "微观虫洞通信中继", "贝肯斯坦带宽分级通道", "量子信息传送门前置" }, new[] { "t_alcubierre", "e4_antimatter", "e4_qcomp" }, 37, 1, 940.0f, 584.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_gene2", "era4", "dna", "基因工程 II：底层代码重构（永生与飞升）", "人类彻底重写自身生命底层代码！认清自然繁衍与个体死亡仅是碳基原始生物用于适应环境与防止癌细胞毁灭族群的旧机制，正式放弃原始生育，迈入绝对永生与定向自我进化。市民可自由选择【碳基伊甸园派】（留守赤道环世界享受艺术、快乐与纯科研）或【硅基机械飞升派】（意识上传机械/核膜躯体投身深空无尽探索）。（体制锁：自由主义议会人伦否决；仅集体主义全票通过）", new[] { "放弃原始生育 ➔ 绝对永生与自我进化", "双轨存在：碳基伊甸园 / 硅基机械飞升", "精神文明升维" }, new[] { "e4_gene", "e4_nanobot", "e4_laplace" }, 37, 2, 1054.0f, 584.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_entangle", "era4", "quantum", "量子信息传送门（量子信息守恒）", "严格遵循【量子信息守恒（幺正性）与不可克隆定理】（放弃伪科学量子纠缠超光速通信）：量子场解离剥离装置剥离目标全部量子信息，经信息虫洞传至曲率飞船建立的前哨站，用等质量基础粒子原料重构；宇宙有且仅有一个本体，彻底消除克隆伦理恐怖谷，本地残留回归原料库。受贝肯斯坦带宽限制，初期仅传小型物资与单人先遣队，接入戴森球与高能反物质后方可支持百万级星际移民传送。", new[] { "量子场解离剥离装置", "分级星际传送门（单人➔百万移民）", "基础粒子原料库循环" }, new[] { "e4_qcomp", "e4_info_wormhole", "e4_warp" }, 38, 0, 883.0f, 456.0f, TechNodeShape.OctagonLarge),
            new TechNodeData("e4_water_cycle", "era4", "fluid", "行星资源迁移计划（外星制水与水循环）", "在曲率飞船解锁后启动！跨星系从木星等气态巨星采集氢气、从其他星球采集氧化矿石合成海量液态水，构建海洋、降雨水循环与防洪堤坝。", new[] { "跨星系采氢+氧化矿石制水", "全球海洋与降雨循环", "抽水站与防洪堤坝" }, new[] { "e4_warp", "e4_orbital_col", "e4_ghg" }, 38, 1, 997.0f, 456.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_forest", "era4", "wood", "全球绿化与四代树状生态城", "自动化流水线反哺生态城市的巅峰！利用有机堆肥改良土壤，由无人机集群播撒耐寒针叶/阔叶林重塑富氧大气；氧气达标拆除穹顶后，结合建造技术 IV 建成《三体》式巨型“生命树”垂直生态塔（叶片状空中湖泊、森林与住宅 + 高空磁悬浮光轨），将地表彻底还给自然。", new[] { "有机堆肥与全球森林绿化", "四代树状垂直生态巨塔", "空中磁悬浮光轨与生态都市" }, new[] { "e4_water_cycle", "e4_swarm", "e4_build4" }, 39, 0, 940.0f, 328.0f, TechNodeShape.Octagon),
            new TechNodeData("e4_eden", "era4", "eden", "终极奇观：赤道环世界“伊甸园”", "集体主义终极真结局！以行星赤道同步轨道为超导磁悬浮传输环轨，经由太空电梯、曲率飞船与量子传送门接收外星全自动工业基地运抵的海量资源，由智械与拉普拉斯中枢以模块化六边形/矩形拼图逐格建造山川湖海与生态拱廊（0%➔100% 奇观合拢）。GDP 归零，人类彻底告别劳动与生老病死，进入由幸福度、艺术创作与无尽宇宙探索主导的后稀缺永恒乌托邦！", new[] { "赤道同步轨道环世界奇观", "模块化生态格拼图建造", "后稀缺零 GDP 真结局（幸福/艺术/纯科研）" }, new[] { "e4_star_core_pillar", "e4_entangle", "e4_forest", "e4_laplace", "e4_gene2" }, 40, 0, 940.0f, 200.0f, TechNodeShape.OctagonLarge),
        };

        public static string GetEraDisplayName(string eraId)
        {
            switch (eraId)
            {
                case "theory": return "理论科学轨";
                case "era1": return "时代一：中世纪拓荒";
                case "era2": return "时代二：蒸汽与电气化";
                case "era3": return "时代三：现代重工、石化、信息与核能";
                case "era4": return "时代四：星际殖民、行星改造与伊甸园";
                default: return eraId;
            }
        }

        public static Color GetEraColor(string eraId)
        {
            switch (eraId)
            {
                case "theory": return new Color(0.68f, 0.58f, 0.98f, 1f);
                case "era1": return new Color(0.86f, 0.63f, 0.42f, 1f);
                case "era2": return new Color(0.96f, 0.65f, 0.14f, 1f);
                case "era3": return new Color(0.28f, 0.76f, 0.98f, 1f);
                case "era4": return new Color(0.16f, 0.78f, 0.56f, 1f);
                default: return Color.white;
            }
        }
    }
}
