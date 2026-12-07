// 时代四：星际重构、戴森球、拉普拉斯与赤道伊甸园 v21
window.TECH_NODES.push(...(
[
  {
    "id": "e3_x_crack",
    "era": "era4",
    "icon": "distill",
    "title": "X射线裂解",
    "desc": "时代四第一个科技节点！依托近地轨道空间实验室的强辐射环境突破 X 射线裂解工艺，将精炼油深度裂解为高纯度氢气与高能石墨，开启纳米航天材料链。",
    "unlocks": [
      "X射线裂解塔",
      "高效制氢与高能石墨"
    ],
    "prereq": [
      "e3_crack",
      "e3_rocket"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 32,
    "row": 0,
    "x": 8700,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_poly_ht",
    "era": "era4",
    "icon": "orgchem",
    "title": "高分子聚合物",
    "desc": "先进高分子聚合物与复合纳米材料，是开启第四级星际建造技术与纳米机器人的核心材料。",
    "unlocks": [
      "特种高分子聚合物",
      "第四级建造技术前置",
      "纳米机器人前置"
    ],
    "prereq": [
      "e3_plastic",
      "t_orgchem",
      "e3_x_crack"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 33,
    "row": 0,
    "x": 8970,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_cnt",
    "era": "era4",
    "icon": "titanium",
    "title": "碳纳米管与石墨烯框架",
    "desc": "高能石墨与钛合金合成石墨烯与碳纳米管；支撑太空电梯，并与世界模型智械共同解锁纳米机器人。",
    "unlocks": [
      "石墨烯产线",
      "碳纳米管缆索",
      "纳米机器人前置"
    ],
    "prereq": [
      "e3_x_crack",
      "e3_titanium",
      "t_orgchem"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 33,
    "row": 1,
    "x": 8970,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_build4",
    "era": "era4",
    "icon": "concrete",
    "title": "建造技术 IV：高分子与星际建造",
    "desc": "由高分子聚合物解锁的第四级星际建造技术！外星殖民地几乎所有基础建筑与自动化流水线均需采用高分子复合材料重新设计重构，并衍生出专供戴森球、太空电梯与赤道伊甸园等超级巨构的配套自动化衍生工厂，以工业反哺城市进化。",
    "unlocks": [
      "高分子重构工业流水线",
      "巨构配套衍生工厂",
      "模块化穹顶/四代生态城前置"
    ],
    "prereq": [
      "e4_poly_ht",
      "e2_build3"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 34,
    "row": 0,
    "x": 9240,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_superheavy",
    "era": "era4",
    "icon": "quantum",
    "title": "超重稳定岛元素与常温超导",
    "desc": "由【高能粒子物理】解锁！合成质子数 Z=114~126 附近的长寿命准稳定同位素（半衰期达百万年级）；利用超重原子核极强正电荷引发的【相对论电子效应（强自旋-轨道耦合）】，构建常温常压下的拓扑超导平带。",
    "unlocks": [
      "长寿命准稳定岛同位素",
      "拓扑超导平带（常温超导电网）",
      "量子存储阵列 / 超导线圈阵列"
    ],
    "prereq": [
      "t_hep",
      "e4_cnt"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 34,
    "row": 1,
    "x": 9240,
    "y": 554,
    "story": "越过元素周期表漫长的衰变荒海，我们终于踏上传说中的“稳定岛”。电流在常温下永不衰减地奔涌，宛如文明永不熄灭的心跳。",
    "storyResponse": "欢迎登临稳定岛，让电流永不衰减。"
  },
  {
    "id": "e4_nanobot",
    "era": "era4",
    "icon": "drone",
    "title": "纳米机器人",
    "desc": "由碳纳米管、高分子聚合物与世界模型智械联合解锁，可在分子/细胞尺度执行精密制造与基因编辑。",
    "unlocks": [
      "纳米装配集群",
      "分子级精密修复",
      "基因工程前置"
    ],
    "prereq": [
      "e4_cnt",
      "e4_poly_ht",
      "e3_world_model"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 34,
    "row": 2,
    "x": 9240,
    "y": 650,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_elevator",
    "era": "era4",
    "icon": "elevator",
    "title": "太空电梯与近地空间站",
    "desc": "依托碳纳米管与星际特种钛合金直连地表与近地轨道，以极低成本吞吐海量物资，成为星际物流总枢纽。",
    "unlocks": [
      "行星太空电梯",
      "近地空间站",
      "星际物流运输网"
    ],
    "prereq": [
      "e4_cnt",
      "e3_rocket",
      "e3_titanium"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 34,
    "row": 3,
    "x": 9240,
    "y": 746,
    "story": "一根碳纳米管织就的天梯，将大地与星轨缝合为一。曾需烈焰与豪赌才能触及的苍穹，如今不过是人类日常通勤的下一站。",
    "storyResponse": "天梯已接通，下一站：近地轨道。"
  },
  {
    "id": "e4_gene",
    "era": "era4",
    "icon": "dna",
    "title": "基因工程",
    "desc": "大幅后置！依赖纳米机器人深入细胞级编辑，结合生物学与医学改造人体基因，实现寿命翻倍与适应外星环境。",
    "unlocks": [
      "纳米级人体基因编辑",
      "人类寿命翻倍",
      "外星环境适应性"
    ],
    "prereq": [
      "e4_nanobot",
      "t_bio",
      "e3_med"
    ],
    "isNew": false,
    "isUpdated": true,
    "col": 35,
    "row": 0,
    "x": 9510,
    "y": 458,
    "story": "三十八亿年来，生命一直在盲目的突变与残酷的淘汰中跌撞前行。今天，我们终于读懂了双螺旋里刻写的古老铭文，并将第一把微观刻刀握在掌心。演化不再是高高在上的自然盲盒，人类第一次有了资格，成为自身命运的共同作者。",
    "storyResponse": "这不再是盲目的演化，这是我们的选择。"
  },
  {
    "id": "e4_qcomp",
    "era": "era4",
    "icon": "quantum",
    "title": "量子计算机",
    "desc": "以稳定岛【量子存储阵列】为存储单元，可依据量子信息守恒定律对物质量子信息进行编辑转换（传送门前身），并负责曲率泡实时闭环调控。",
    "unlocks": [
      "物质量子信息编辑转换",
      "曲率泡实时闭环调控",
      "量子信息传送门前置"
    ],
    "prereq": [
      "t_quantum",
      "e4_superheavy",
      "e3_ai_llm"
    ],
    "isNew": false,
    "isUpdated": true,
    "col": 35,
    "row": 1,
    "x": 9510,
    "y": 554,
    "story": "经典世界只允许“是”或“否”的狭隘回答，而宇宙的底层真相从来藏在概率的迷雾里。当比特跃迁为叠加与纠缠的量子态，人类第一次不再是拙劣地模仿自然，而是直接借用宇宙最深层的法则去思考——那些曾需耗尽恒星寿命才能穷尽的谜题，如今在一瞬的坍缩里显露真容。",
    "storyResponse": "让所有的可能同时开始演算。"
  },
  {
    "id": "e4_dome",
    "era": "era4",
    "icon": "dome",
    "title": "模块化穹顶",
    "desc": "外星殖民前哨站！依赖第四级建造技术、城市补给与垃圾回收中心（穹顶内部自循环）、现代养殖与生态学。",
    "unlocks": [
      "模块化生态穹顶",
      "穹顶水培农场",
      "外星前哨定居点"
    ],
    "prereq": [
      "t_ecology",
      "e4_build4",
      "e3_food_proc",
      "e4_elevator",
      "e3_city_recycle"
    ],
    "isNew": false,
    "isUpdated": true,
    "col": 35,
    "row": 2,
    "x": 9510,
    "y": 650,
    "story": "穹顶之外，是零下百度的死寂、致命的辐射与无法呼吸的异星荒原；穹顶之内，是第一株破土的绿芽、温暖的灯火与人类的呼吸。这层薄如蝉翼的透明屏障，隔开了生与死的宇宙鸿沟——这是人类第一次离开母星摇篮，在另一颗陌生的星球上写下“家园”二字。",
    "storyResponse": "在这里生火，这里就是新的故乡。"
  },
  {
    "id": "e4_solar_sail",
    "era": "era4",
    "icon": "solar",
    "title": "太阳帆计划（前期恒星能源）",
    "desc": "戴森球工程的起点（戴森云阶段）！利用碳纳米管轻质框架在恒星轨道批量部署太阳帆阵列，提供星际前期过渡能源，并为后续全面合拢【四级能源：戴森球】铺路。",
    "unlocks": [
      "轨道太阳帆阵列（戴森云）",
      "四级能源：戴森球前置"
    ],
    "prereq": [
      "e4_cnt",
      "e4_elevator"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 35,
    "row": 3,
    "x": 9510,
    "y": 746,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_lunar",
    "era": "era4",
    "icon": "rocket",
    "title": "月球基地与氦-3采集",
    "desc": "经由太空电梯与无人集群在月球建立前哨，开采地球极度稀缺的核聚变核心燃料——氦-3。",
    "unlocks": [
      "月球采矿基地",
      "氦-3 战略燃料",
      "核聚变前置"
    ],
    "prereq": [
      "e4_elevator",
      "e4_swarm"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 35,
    "row": 4,
    "x": 9510,
    "y": 842,
    "story": "千百年来，诗人只能对月长叹；而今，月海的静谧尘埃上第一次亮起了永不熄灭的灯火——那是人类在母星之外点亮的第一座哨塔。",
    "storyResponse": "月海已亮灯，这是我们的第一座星海哨塔。"
  },
  {
    "id": "e4_ghg",
    "era": "era4",
    "icon": "chem",
    "title": "温室气体发生器 (SF6)",
    "desc": "选择自带熔岩磁场的候选星球后，大规模排放 SF6 强效温室气体，实时抬升全球气温与大气压。",
    "unlocks": [
      "SF6 温室气体工厂",
      "全球气温/气压实时上升"
    ],
    "prereq": [
      "t_terraforming",
      "e4_dome"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 36,
    "row": 0,
    "x": 9780,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_digital_twin",
    "era": "era4",
    "icon": "quantum",
    "title": "行星级数字孪生 (Digital Twin)",
    "desc": "在量子计算机算力中为母星、第二家园与伊甸园构建 1:1 原子级实时镜像模型，实现【局部星球未来预测】：提前推演气候演变、生态平衡、自动化流水线瓶颈与地质灾害，防患于未然。",
    "unlocks": [
      "母星/殖民星 1:1 实时镜像",
      "局部星球未来预测推演",
      "拉普拉斯超级世界模型前置"
    ],
    "prereq": [
      "e4_qcomp",
      "e3_world_model",
      "e3_server_station"
    ],
    "isNew": false,
    "isUpdated": true,
    "col": 36,
    "row": 1,
    "x": 9780,
    "y": 554,
    "story": "从大气环流的每一缕季风，到千万座工厂的每一次咬合，一整颗活着的星球第一次在光与硅的镜像中分毫不差地同步呼吸。在真正撼动大地之前，我们已能在镜像里推演千万种明天——人类不再盲目地撞向未来，而是第一次拥有了俯瞰整个星球的“先知之眼”。",
    "storyResponse": "同步完成，开始推演文明的下一个百年。"
  },
  {
    "id": "e4_fusion",
    "era": "era4",
    "icon": "power",
    "title": "三级能源：超级磁场环与核聚变",
    "desc": "依托月球氦-3与常温超导磁场环实现可控核聚变，开启星际级清洁能源底座。",
    "unlocks": [
      "超级磁场环",
      "核聚变电站",
      "轨道采集/对撞机前置"
    ],
    "prereq": [
      "e4_lunar",
      "e4_superheavy",
      "e3_fast_breeder",
      "e3_solar"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 36,
    "row": 2,
    "x": 9780,
    "y": 650,
    "story": "普罗米修斯盗来凡火，而今天我们在磁约束环中亲手点燃了恒星之心。人造太阳的光辉照亮星港，匮乏二字从此退出历史。",
    "storyResponse": "人造太阳已点燃，匮乏从此成为历史。"
  },
  {
    "id": "e4_accelerator",
    "era": "era4",
    "icon": "quantum",
    "title": "巨型粒子加速器",
    "desc": "由高能粒子物理衍生，利用超重稳定岛超导磁场在真空管道中将裸原子核加速至极高动能，专门用于制造高原子材料。",
    "unlocks": [
      "巨型环形粒子加速器",
      "高能裸核粒子束",
      "高原子材料前置"
    ],
    "prereq": [
      "t_hep",
      "e4_fusion",
      "e4_superheavy"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 37,
    "row": 0,
    "x": 10050,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_antimatter",
    "era": "era4",
    "icon": "antimatter",
    "title": "微型粒子对撞机与反物质",
    "desc": "由高能粒子物理衍生，专门通过微型粒子对撞机合成并约束反物质（超越核能的超高密能源），为反物质弹与曲率驱动供能。",
    "unlocks": [
      "微型粒子对撞机",
      "反物质储备",
      "曲率驱动/反物质弹供能"
    ],
    "prereq": [
      "t_hep",
      "e4_fusion",
      "e4_superheavy"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 37,
    "row": 1,
    "x": 10050,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_orbital_col",
    "era": "era4",
    "icon": "sat",
    "title": "轨道采集器（气态巨星）",
    "desc": "部署在木星等气态巨行星轨道，依托超级磁场环无限采集海量氢气与重氢，支撑星际化工能源。",
    "unlocks": [
      "气态巨星轨道采集器",
      "无限氢气/重氢供给"
    ],
    "prereq": [
      "e4_elevator",
      "e4_fusion"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 37,
    "row": 2,
    "x": 10050,
    "y": 650,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_high_atom",
    "era": "era4",
    "icon": "titanium",
    "title": "高原子材料（奇异夸克滴原胚）",
    "desc": "【奇异化轰击工艺】利用巨型粒子加速器将剥离电子的裸重核加速至近光速对撞，短暂制造夸克-胶子等离子体（QGP），诱导部分下夸克转化为奇异夸克，冷却捕获基于威滕假说、在零外部压力下即可自稳不炸的微米级【奇异滴（高原子材料原胚）】。",
    "unlocks": [
      "奇异夸克滴（零压自稳原胚）",
      "曲率泡理论前置",
      "中子鞘梭核膜原料"
    ],
    "prereq": [
      "t_uft",
      "e4_accelerator",
      "e4_superheavy"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 38,
    "row": 0,
    "x": 10320,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_star_core_pillar",
    "era": "era4",
    "icon": "solar",
    "title": "四级能源：戴森球（戴森云 ➔ 戴森壳）",
    "desc": "放弃存在力学与热力学硬伤的实心采集柱，正式回归经典的恒星级巨构——戴森球！承接前期太阳帆计划（戴森云），依托太空电梯、碳纳米管框架与常温超导接收网，分阶段模块化构筑包裹恒星的戴森壳，彻底实现恒星级无限能源自由，为海量反物质生产、拉普拉斯算力与赤道伊甸园供能。",
    "unlocks": [
      "戴森球节点与光子接收阵列",
      "恒星级无限能源自由",
      "超级世界模型/伊甸园供能"
    ],
    "prereq": [
      "e4_solar_sail",
      "e4_cnt",
      "e4_superheavy",
      "e4_fusion",
      "e4_orbital_col"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 38,
    "row": 2,
    "x": 10320,
    "y": 650,
    "story": "曾几何时，我们只能在树荫下躲避烈日；而今，亿万片镜面与桁架缓缓合拢，我们将整颗恒星拥入怀中。这一刻，人类正式登临恒星级文明之巅。",
    "storyResponse": "合拢戴森壳，将整颗恒星拥入怀中。"
  },
  {
    "id": "e4_am_bomb",
    "era": "era4",
    "icon": "antimatter",
    "title": "反物质弹（行星毁灭级武器）",
    "desc": "曼哈顿计划核武器的终极星际演进！依赖反物质三级能源，一发即可将整颗星球的一半炸没，提供极致的终局威慑与趣味性。",
    "unlocks": [
      "战略反物质弹",
      "半星级毁灭打击",
      "终极军事威慑"
    ],
    "prereq": [
      "e3_manhattan",
      "e4_antimatter"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 38,
    "row": 3,
    "x": 10320,
    "y": 746,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_droplet",
    "era": "era4",
    "icon": "titanium",
    "title": "致密核凝聚态材料与“中子鞘梭”",
    "desc": "【奇异夸克核凝聚态 + 微型自持力场闭环】1. 核膜压延：消耗约 0.16kg 反物质供能，在统一场论量子引力约束腔内将奇异滴压延为单层核厚 10⁻¹⁵m 的二维奇异核膜（空客 A320 体积、表面积 1200m²、核密度 2×10¹⁷kg/m³ ➔ 膜质量 240 吨）；2. 拓扑锁形：内衬超重稳定岛常温超导线圈，激发微型统一场论力场将核膜“绷紧”成绝对光滑刚体并隔绝船舱普通物质防吞噬；3. 双态能耗：静态待机靠超导闭环电流零损耗维持（断油不自爆），进入曲率航行/恒星潮汐/受击等动态抗压时必须持续供能，过载则软化或退出曲率。",
    "unlocks": [
      "中子鞘梭（奇异核膜舰体）",
      "双态自持拓扑力场（断油不炸）",
      "硬扛曲率泡时空畸变"
    ],
    "prereq": [
      "e4_high_atom",
      "e4_antimatter",
      "t_uft",
      "e4_superheavy"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 39,
    "row": 0,
    "x": 10590,
    "y": 458,
    "story": "在人类的科幻作品中，它独自击败了整个人类文明，人们曾叫它“水滴”。而今天，我们人类亲手锻造出这枚绝对光滑的强互作用力之梭——曾经在纸页间令整个文明绝望的终极神迹，如今正静静泊在我们的船坞之中，准备载着人类的名字，刺穿星海深处的永恒暗夜。",
    "storyResponse": "曾经令我们绝望的神迹，如今刻上了人类的名字。"
  },
  {
    "id": "e4_laplace",
    "era": "era4",
    "icon": "ai",
    "title": "超级世界模型：拉普拉斯 (Laplace)",
    "desc": "以物理学经典“拉普拉斯妖”命名，由量子计算机、行星级数字孪生与戴森球无限能源共同驱动的超级 AI 文明中枢！全面接管母星、第二家园与赤道伊甸园的数字城市与全自动化流水线运转，人类彻底从生存劳动中解放，GDP 指标正式退役。（体制锁：集权主义严厉否决交权予 AI，无法解锁）",
    "unlocks": [
      "全自动数字城市中枢（拉普拉斯）",
      "后稀缺社会（GDP 指标退役）",
      "基因工程 II / 赤道伊甸园前置"
    ],
    "prereq": [
      "e4_digital_twin",
      "e4_star_core_pillar"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 39,
    "row": 2,
    "x": 10590,
    "y": 650,
    "story": "两百年前，拉普拉斯曾幻想一位洞悉万物轨迹的智者。今天，它以恒星为薪、以量子为脑睁开了双眼——不是为了奴役人间，而是替人类托起整座星际文明的重量。",
    "storyResponse": "睁开双眼吧，拉普拉斯——托起这座星际文明。"
  },
  {
    "id": "e4_warp",
    "era": "era4",
    "icon": "warp",
    "title": "曲率飞船（阿库别瑞曲率驱动）",
    "desc": "三大核心支柱：1.负能量场发生器（统一场论+反物质，前缩后胀形成平直时空泡）；2.超导线圈阵列（稳定岛超导布置于核膜内侧塑形时空泡）；3.量子计算机实时闭环调控（避开恒星/行星引力干扰）。飞船搭载量子信息传送门信标前往目标星系建立前哨站，落地即与母星实现瞬时直连！",
    "unlocks": [
      "负能量场发生器",
      "超光速曲率飞船",
      "跨星系前哨建站"
    ],
    "prereq": [
      "t_alcubierre",
      "e4_droplet",
      "e4_antimatter",
      "e4_superheavy",
      "e4_qcomp",
      "e4_entangle"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 40,
    "row": 0,
    "x": 10860,
    "y": 458,
    "story": "光速曾是宇宙颁给一切生灵的铁律，但我们没有屈服于这堵高墙。扭曲前方的时空、推开身后的银河，人类的舰队第一次比星光更早抵达彼岸。",
    "storyResponse": "启动曲率泡，比星光更早抵达彼岸。"
  },
  {
    "id": "e4_info_wormhole",
    "era": "era4",
    "icon": "radio",
    "title": "信息虫洞（微观虫洞信息通道）",
    "desc": "由统一场论直接衍生的微观尺度稳定虫洞：开口极细仅容光子与量子信号穿过（无法通过宏观实体），实现跨星系近瞬时通信。受限于【贝肯斯坦上限 (Bekenstein Bound)】，虫洞喉部面积决定单位时间信息吞吐带宽，需随负能量/反物质供能逐步升级。",
    "unlocks": [
      "微观虫洞通信中继",
      "贝肯斯坦带宽分级通道",
      "量子信息传送门前置"
    ],
    "prereq": [
      "t_uft",
      "e4_antimatter",
      "e4_qcomp"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 38,
    "row": 1,
    "x": 10320,
    "y": 554,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_gene2",
    "era": "era4",
    "icon": "dna",
    "title": "基因工程 II：底层代码重构（永生与飞升）",
    "desc": "人类彻底重写自身生命底层代码！认清自然繁衍与个体死亡仅是碳基原始生物用于适应环境与防止癌细胞毁灭族群的旧机制，正式放弃原始生育，迈入绝对永生与定向自我进化。市民可自由选择【碳基伊甸园派】（留守赤道环世界享受艺术、快乐与纯科研）或【硅基机械飞升派】（意识上传机械/核膜躯体投身深空无尽探索）。（体制锁：自由主义议会人伦否决；仅集体主义全票通过）",
    "unlocks": [
      "放弃原始生育 ➔ 绝对永生与自我进化",
      "双轨存在：碳基伊甸园 / 硅基机械飞升",
      "精神文明升维"
    ],
    "prereq": [
      "e4_gene",
      "e4_nanobot",
      "e4_laplace"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 40,
    "row": 1,
    "x": 10860,
    "y": 554,
    "story": "亿万年的自然演化赋予我们生命，却也写下了衰老与终结的倒计时。今天，我们亲手重写自己的底层代码——无论留守碳基花园，还是化身硅基行者，人类从此与群星同寿。",
    "storyResponse": "重写生命的代码，从此与群星同寿。"
  },
  {
    "id": "e4_entangle",
    "era": "era4",
    "icon": "quantum",
    "title": "量子信息传送门（量子信息守恒）",
    "desc": "位于曲率飞船之前！严格遵循【量子信息守恒（幺正性）与不可克隆定理】：量子场解离剥离装置剥离目标全部量子信息，经微观信息虫洞传至太阳系内各基地或后续曲率飞船部署的接收端，用等质量基础粒子原料重构；宇宙有且仅有一个本体，彻底消除克隆伦理恐怖谷，本地残留回归原料库。初期传小型物资与单人先遣队，接入戴森球与高能反物质后支持百万级星际移民传送。",
    "unlocks": [
      "量子场解离剥离装置",
      "分级星际传送门（单人➔百万移民）",
      "基础粒子原料库循环",
      "曲率飞船星际信标前置"
    ],
    "prereq": [
      "e4_qcomp",
      "e4_info_wormhole"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 39,
    "row": 1,
    "x": 10590,
    "y": 554,
    "story": "在遵循宇宙最严苛的幺正守恒之下，星辰之间的亿万里荒芜被折叠成一步之遥。光年不再是离别的代名词，故乡与前哨只在抬足之间。",
    "storyResponse": "一步跨过光年，故乡从未远离。"
  },
  {
    "id": "e4_water_cycle",
    "era": "era4",
    "icon": "fluid",
    "title": "行星资源迁移计划（外星制水与水循环）",
    "desc": "在曲率飞船解锁后启动！跨星系从木星等气态巨星采集氢气、从其他星球采集氧化矿石合成海量液态水，构建海洋、降雨水循环与防洪堤坝。",
    "unlocks": [
      "跨星系采氢+氧化矿石制水",
      "全球海洋与降雨循环",
      "抽水站与防洪堤坝"
    ],
    "prereq": [
      "e4_warp",
      "e4_orbital_col",
      "e4_ghg"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 41,
    "row": 0,
    "x": 11130,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_forest",
    "era": "era4",
    "icon": "wood",
    "title": "全球绿化与四代树状生态城",
    "desc": "自动化流水线反哺生态城市的巅峰！利用有机堆肥改良土壤，由无人机集群播撒耐寒针叶/阔叶林重塑富氧大气；氧气达标拆除穹顶后，结合建造技术 IV 建成《三体》式巨型“生命树”垂直生态塔（叶片状空中湖泊、森林与住宅 + 高空磁悬浮光轨），将地表彻底还给自然。",
    "unlocks": [
      "有机堆肥与全球森林绿化",
      "四代树状垂直生态巨塔",
      "空中磁悬浮光轨与生态都市"
    ],
    "prereq": [
      "e4_water_cycle",
      "e4_swarm",
      "e4_build4"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 42,
    "row": 0,
    "x": 11400,
    "y": 458,
    "story": "",
    "storyResponse": ""
  },
  {
    "id": "e4_eden",
    "era": "era4",
    "icon": "eden",
    "title": "终极奇观：赤道环世界“伊甸园”",
    "desc": "集体主义终极真结局！以行星赤道同步轨道为超导磁悬浮传输环轨，经由太空电梯、曲率飞船与量子传送门接收外星全自动工业基地运抵的海量资源，由智械与拉普拉斯中枢以模块化六边形/矩形拼图逐格建造山川湖海与生态拱廊（0%➔100% 奇观合拢）。GDP 归零，人类彻底告别劳动与生老病死，进入由幸福度、艺术创作与无尽宇宙探索主导的后稀缺永恒乌托邦！",
    "unlocks": [
      "赤道同步轨道环世界奇观",
      "模块化生态格拼图建造",
      "后稀缺零 GDP 真结局（幸福/艺术/纯科研）"
    ],
    "prereq": [
      "e4_star_core_pillar",
      "e4_entangle",
      "e4_forest",
      "e4_laplace",
      "e4_gene2"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 43,
    "row": 0,
    "x": 11670,
    "y": 458,
    "story": "从第一块打制的燧石，到环绕星球的赤道仙境。苦难与匮乏已成远古传说，亿万星辰在拱廊外静静闪耀——人类群星闪耀之时，不在过去，而在永无止境的明天。",
    "storyResponse": "致敬亿万先驱——人类群星闪耀，永无止境。"
  }
]
));
