// 时代四：星际殖民、行星改造与伊甸园 v15（严格分时代零折返 DAG）
window.TECH_NODES.push(...(
[
  {
    "id": "e3_x_crack",
    "era": "era4",
    "icon": "distill",
    "title": "X射线裂解",
    "desc": "时代四第一个科技节点！利用 X 射线将精炼油深度裂解为高纯度氢气与高能石墨，开启纳米航天材料链。",
    "unlocks": [
      "X射线裂解塔",
      "高效制氢与高能石墨"
    ],
    "prereq": [
      "e3_crack",
      "e3_rocket"
    ],
    "isNew": false,
    "isUpdated": true,
    "col": 29,
    "row": 0,
    "x": 7890,
    "y": 458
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
    "isUpdated": true,
    "col": 30,
    "row": 0,
    "x": 8160,
    "y": 458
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
    "col": 30,
    "row": 1,
    "x": 8160,
    "y": 554
  },
  {
    "id": "e4_build4",
    "era": "era4",
    "icon": "concrete",
    "title": "建造技术 IV：高分子与星际建造",
    "desc": "由高分子聚合物解锁的第四级建造技术，支持模块化生态穹顶、真空密封架构与超大型星际建筑。",
    "unlocks": [
      "四级真空密封建筑",
      "生态穹顶结构前置",
      "星际巨型工业区"
    ],
    "prereq": [
      "e4_poly_ht",
      "e2_build3"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 31,
    "row": 0,
    "x": 8430,
    "y": 458
  },
  {
    "id": "e4_superheavy",
    "era": "era4",
    "icon": "quantum",
    "title": "超重稳定岛元素与常温超导",
    "desc": "由【高能粒子物理】解锁！合成非放射性超重稳定岛元素，制造常温超导体、量子存储阵列与超导线圈阵列。",
    "unlocks": [
      "量子存储阵列（量子信息存储）",
      "超导线圈阵列（曲率泡调制）",
      "常温超导电网"
    ],
    "prereq": [
      "t_hep",
      "e4_cnt"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 31,
    "row": 1,
    "x": 8430,
    "y": 554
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
    "col": 31,
    "row": 2,
    "x": 8430,
    "y": 650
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
    "col": 31,
    "row": 3,
    "x": 8430,
    "y": 746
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
    "isUpdated": false,
    "col": 32,
    "row": 0,
    "x": 8700,
    "y": 458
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
    "isUpdated": false,
    "col": 32,
    "row": 1,
    "x": 8700,
    "y": 554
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
    "col": 32,
    "row": 2,
    "x": 8700,
    "y": 650
  },
  {
    "id": "e4_solar_sail",
    "era": "era4",
    "icon": "solar",
    "title": "太阳帆计划（前期恒星能源）",
    "desc": "已取消戴森球！本阶段技术仅达太阳帆级别，作为星际前期过渡能源；后期将由【恒星核芯采集柱】绕开戴森球。",
    "unlocks": [
      "轨道太阳帆阵列",
      "恒星核芯采集柱前置"
    ],
    "prereq": [
      "e4_cnt",
      "e4_elevator"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 32,
    "row": 3,
    "x": 8700,
    "y": 746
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
    "col": 32,
    "row": 4,
    "x": 8700,
    "y": 842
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
    "col": 33,
    "row": 0,
    "x": 8970,
    "y": 458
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
    "isUpdated": true,
    "col": 33,
    "row": 1,
    "x": 8970,
    "y": 554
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
    "isNew": true,
    "isUpdated": false,
    "col": 34,
    "row": 0,
    "x": 9240,
    "y": 458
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
    "isUpdated": true,
    "col": 34,
    "row": 1,
    "x": 9240,
    "y": 554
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
    "col": 34,
    "row": 2,
    "x": 9240,
    "y": 650
  },
  {
    "id": "e4_high_atom",
    "era": "era4",
    "icon": "titanium",
    "title": "高原子材料",
    "desc": "在强电场剥离电子与巨型粒子加速器加速裸核后，于统一场论量子引力约束腔内将裸核压缩至强核力距离形成高原子材料基础，为曲率泡理论、中子鞘梭与恒星核芯采集柱奠基。",
    "unlocks": [
      "高原子强相互作用材料",
      "曲率泡理论前置",
      "中子鞘梭/采集柱前置"
    ],
    "prereq": [
      "t_uft",
      "e4_accelerator",
      "e4_superheavy"
    ],
    "isNew": true,
    "isUpdated": false,
    "col": 35,
    "row": 0,
    "x": 9510,
    "y": 458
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
    "col": 35,
    "row": 1,
    "x": 9510,
    "y": 554
  },
  {
    "id": "e4_droplet",
    "era": "era4",
    "icon": "titanium",
    "title": "致密核凝聚态材料与“中子鞘梭”",
    "desc": "四步工艺：1.强电场剥离电子+超导磁场隔离；2.巨型加速器加速裸核；3.统一场论量子引力约束腔压缩至强核力距离形成核凝聚态；4.固化稳定锁定无需外场。参数标杆：空客A320体积(表面积1200m²)、单层核厚10⁻¹⁵m、核密度2×10¹⁷kg/m³ ➔ 膜质量240吨；制造约束功率P₀=8×10¹⁰W/m²(总功率9.6×10¹³W)持续300s需2.88×10¹⁶J≈0.16kg反物质。解锁【中子鞘梭】，专抗曲率泡时空畸变！",
    "unlocks": [
      "中子鞘梭（核凝聚态舰体）",
      "抗曲率泡时空畸变",
      "恒星核芯采集柱前置"
    ],
    "prereq": [
      "e4_high_atom",
      "e4_antimatter",
      "t_uft"
    ],
    "isNew": false,
    "isUpdated": true,
    "col": 36,
    "row": 0,
    "x": 9780,
    "y": 458
  },
  {
    "id": "e4_star_core_pillar",
    "era": "era4",
    "icon": "power",
    "title": "四级能源：恒星核芯采集柱（绕开戴森球）",
    "desc": "采用致密核凝聚态材料打造，直接探入并采集恒星核心能量，效率远超戴森球，彻底绕开戴森球工程！",
    "unlocks": [
      "恒星核芯采集柱",
      "终极恒星级无限能源"
    ],
    "prereq": [
      "e4_solar_sail",
      "e4_high_atom",
      "e4_orbital_col",
      "e4_fusion"
    ],
    "isNew": false,
    "isUpdated": true,
    "col": 36,
    "row": 1,
    "x": 9780,
    "y": 554
  },
  {
    "id": "e4_warp",
    "era": "era4",
    "icon": "warp",
    "title": "曲率飞船（阿库别瑞曲率驱动）",
    "desc": "三大核心支柱：1.负能量场发生器（统一场论+反物质，前缩后胀形成平直时空泡）；2.超导线圈阵列（稳定岛超导布置于核膜内侧塑形时空泡）；3.量子计算机实时闭环调控（避开恒星/行星引力干扰）。用于前往目标星系建立前哨站！",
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
      "e4_qcomp"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 37,
    "row": 0,
    "x": 10050,
    "y": 458
  },
  {
    "id": "e4_info_wormhole",
    "era": "era4",
    "icon": "radio",
    "title": "信息虫洞（微观虫洞信息通道）",
    "desc": "统一场论+阿库别瑞理论衍生：微观尺度稳定虫洞，开口极细仅容光子与量子信号穿过（无法过宏观实体），实现近乎瞬时的跨星系超光速通信！",
    "unlocks": [
      "微观虫洞通信中继",
      "瞬时跨星系量子信号传输",
      "量子信息传送门前置"
    ],
    "prereq": [
      "t_alcubierre",
      "e4_antimatter",
      "e4_qcomp"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 37,
    "row": 1,
    "x": 10050,
    "y": 554
  },
  {
    "id": "e4_entangle",
    "era": "era4",
    "icon": "quantum",
    "title": "量子信息传送门（量子信息守恒）",
    "desc": "取消不可行的量子纠缠超光速通信！原理基于【量子信息守恒定律】：量子场解离剥离装置剥离物体全部量子信息，经信息虫洞传至曲率飞船建立的前哨站，用等质量基础粒子原料重构；宇宙有且仅有一个本体（无复制/销毁恐慌），本地残留回归原料库。",
    "unlocks": [
      "量子场解离剥离装置",
      "星际瞬时人员/物资传送门",
      "基础粒子原料库循环"
    ],
    "prereq": [
      "e4_qcomp",
      "e4_info_wormhole",
      "e4_warp"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 38,
    "row": 0,
    "x": 10320,
    "y": 458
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
    "col": 38,
    "row": 1,
    "x": 10320,
    "y": 554
  },
  {
    "id": "e4_forest",
    "era": "era4",
    "icon": "wood",
    "title": "有机堆肥与森林绿化（针叶/阔叶）",
    "desc": "利用有机堆肥改良土壤，由无人机集群自动播撒耐寒针叶林与温带阔叶林，重塑富氧生态圈。",
    "unlocks": [
      "有机堆肥土壤改良",
      "无人机自动播撒针叶/阔叶林",
      "可呼吸富氧大气"
    ],
    "prereq": [
      "e4_water_cycle",
      "e4_swarm"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 39,
    "row": 0,
    "x": 10590,
    "y": 458
  },
  {
    "id": "e4_eden",
    "era": "era4",
    "icon": "eden",
    "title": "终极目标：伊甸园（环世界）",
    "desc": "游戏的终极胜利目标！集恒星核芯采集柱、曲率飞船、量子信息传送门、完美森林生态与基因工程于一体，建成永恒的【伊甸园】。",
    "unlocks": [
      "环世界巨构：伊甸园",
      "百万移民终极定居",
      "游戏通关胜利"
    ],
    "prereq": [
      "e4_star_core_pillar",
      "e4_entangle",
      "e4_forest",
      "e4_gene"
    ],
    "isNew": false,
    "isUpdated": false,
    "col": 40,
    "row": 0,
    "x": 10860,
    "y": 458
  }
]
));
