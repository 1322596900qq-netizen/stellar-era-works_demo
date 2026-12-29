/**
 * @file js/character/roles.js
 * @description 全科技树 143 节点对应的 53 个角色定义（5 大时代/轨道），采用 Blockman 像素方块风渲染。
 */
window.RoleCatalog = (function () {
  'use strict';

  var ERA_META = {
    all:    { label: '全部 53 职业角色', short: '全部(53)' },
    era1:   { label: '时代一：中世纪拓荒', short: '时代一(14)' },
    era2:   { label: '时代二：蒸汽与电气化', short: '时代二(9)' },
    era3:   { label: '时代三：现代重工核能', short: '时代三(16)' },
    era4:   { label: '时代四：星际与伊甸园', short: '时代四(9)' },
    theory: { label: '理论科学与社会学轨', short: '理论社会(5)' }
  };

  var LIST = [
  {
    "id": "r01_gatherer",
    "num": 1,
    "era": "era1",
    "name": "采集者",
    "techs": "浆果采集 / 石制工具",
    "headgear": "headband_cloth",
    "outfit": "tunic",
    "backProp": "basket",
    "colors": {
      "skin": "#f1c7a5",
      "eye": "#3d2314",
      "hair": "#5a3d2b",
      "hat": "#65a30d",
      "shirt": "#4d7c0f",
      "pants": "#57534e",
      "shoes": "#44403c",
      "accent": "#a16207"
    }
  },
  {
    "id": "r02_carpenter",
    "num": 2,
    "era": "era1",
    "name": "木匠 / 建筑工",
    "techs": "建造技术 I / II",
    "headgear": "headband_cloth",
    "outfit": "apron",
    "backProp": "toolpack",
    "colors": {
      "skin": "#f0c5a0",
      "eye": "#3d2314",
      "hair": "#4a3222",
      "hat": "#b45309",
      "shirt": "#d6b588",
      "pants": "#475569",
      "shoes": "#3f2e21",
      "accent": "#854d0e"
    }
  },
  {
    "id": "r03_porter",
    "num": 3,
    "era": "era1",
    "name": "搬运工 / 仓管员",
    "techs": "一级存储技术（固体仓库）",
    "headgear": "cap_cloth",
    "outfit": "vest",
    "backProp": "crate",
    "colors": {
      "skin": "#eabfa0",
      "eye": "#382115",
      "hair": "#3f2d21",
      "hat": "#78716c",
      "shirt": "#a8a29e",
      "pants": "#57534e",
      "shoes": "#44403c",
      "accent": "#92400e"
    }
  },
  {
    "id": "r04_lumberjack",
    "num": 4,
    "era": "era1",
    "name": "伐木工",
    "techs": "伐木与木板",
    "headgear": "medieval_cap",
    "outfit": "belt",
    "backProp": "logs",
    "colors": {
      "skin": "#f2ca9e",
      "eye": "#382115",
      "hair": "#7c2d12",
      "hat": "#b91c1c",
      "shirt": "#15803d",
      "pants": "#3f3f46",
      "shoes": "#451a03",
      "accent": "#d97706"
    }
  },
  {
    "id": "r05_farmer",
    "num": 5,
    "era": "era1",
    "name": "农夫",
    "techs": "小麦面包 / 牛耕耕地",
    "headgear": "straw_hat",
    "outfit": "belt",
    "backProp": "none",
    "colors": {
      "skin": "#f1c7a5",
      "eye": "#3d2314",
      "hair": "#5c4033",
      "hat": "#e8c85a",
      "shirt": "#d97706",
      "pants": "#78350f",
      "shoes": "#451a03",
      "accent": "#facc15"
    }
  },
  {
    "id": "r06_baker",
    "num": 6,
    "era": "era1",
    "name": "面包师 / 酿酒师",
    "techs": "小麦面包 / 发酵与酒馆",
    "headgear": "chef_hat",
    "outfit": "apron",
    "backProp": "none",
    "colors": {
      "skin": "#f4cfb0",
      "eye": "#3d2314",
      "hair": "#6b4423",
      "hat": "#f8fafc",
      "shirt": "#b45309",
      "pants": "#44403c",
      "shoes": "#3f2e21",
      "accent": "#ffffff"
    }
  },
  {
    "id": "r07_fisher",
    "num": 7,
    "era": "era1",
    "name": "渔夫",
    "techs": "渔屋",
    "headgear": "straw_hat",
    "outfit": "vest",
    "backProp": "basket",
    "colors": {
      "skin": "#e8bc96",
      "eye": "#382115",
      "hair": "#334155",
      "hat": "#cbd5e1",
      "shirt": "#3b82f6",
      "pants": "#1e3a8a",
      "shoes": "#334155",
      "accent": "#93c5fd"
    }
  },
  {
    "id": "r08_hunter",
    "num": 8,
    "era": "era1",
    "name": "猎人 / 屠夫",
    "techs": "野猪狩猎与肉铺",
    "headgear": "fur_hood",
    "outfit": "belt",
    "backProp": "quiver",
    "colors": {
      "skin": "#e7ba94",
      "eye": "#351e12",
      "hair": "#451a03",
      "hat": "#78350f",
      "shirt": "#57534e",
      "pants": "#44403c",
      "shoes": "#292524",
      "accent": "#b45309"
    }
  },
  {
    "id": "r09_miner1",
    "num": 9,
    "era": "era1",
    "name": "石镐矿工",
    "techs": "一级挖掘技术（石镐）",
    "headgear": "cap_cloth",
    "outfit": "vest",
    "backProp": "ore_basket",
    "colors": {
      "skin": "#e5b892",
      "eye": "#351e12",
      "hair": "#292524",
      "hat": "#52525b",
      "shirt": "#71717a",
      "pants": "#3f3f46",
      "shoes": "#27272a",
      "accent": "#d4d4d8"
    }
  },
  {
    "id": "r10_blacksmith",
    "num": 10,
    "era": "era1",
    "name": "窑工 / 铁匠",
    "techs": "烧炭 / 冶炼 I & II / 玻璃 / 黄金",
    "headgear": "goggle_band",
    "outfit": "apron",
    "backProp": "none",
    "colors": {
      "skin": "#e6b58f",
      "eye": "#2c1910",
      "hair": "#1f2937",
      "hat": "#b45309",
      "shirt": "#374151",
      "pants": "#1f2937",
      "shoes": "#111827",
      "accent": "#7c2d12"
    }
  },
  {
    "id": "r11_herder",
    "num": 11,
    "era": "era1",
    "name": "牧民",
    "techs": "畜牧业",
    "headgear": "felt_hat",
    "outfit": "vest",
    "backProp": "none",
    "colors": {
      "skin": "#f0c5a0",
      "eye": "#3d2314",
      "hair": "#5c4033",
      "hat": "#d6d3d1",
      "shirt": "#fef3c7",
      "pants": "#78716c",
      "shoes": "#451a03",
      "accent": "#d97706"
    }
  },
  {
    "id": "r12_weaver",
    "num": 12,
    "era": "era1",
    "name": "织布工 / 裁缝",
    "techs": "手工业：织布与棉衣",
    "headgear": "braids_band",
    "outfit": "apron",
    "backProp": "none",
    "colors": {
      "skin": "#f5d0b5",
      "eye": "#3d2314",
      "hair": "#facc15",
      "hat": "#eab308",
      "shirt": "#3b82f6",
      "pants": "#1d4ed8",
      "shoes": "#451a03",
      "accent": "#f8fafc"
    }
  },
  {
    "id": "r13_coachman",
    "num": 13,
    "era": "era1",
    "name": "马车夫",
    "techs": "手工业：马车物流",
    "headgear": "felt_hat",
    "outfit": "coat",
    "backProp": "none",
    "colors": {
      "skin": "#eabfa0",
      "eye": "#382115",
      "hair": "#451a03",
      "hat": "#451a03",
      "shirt": "#78350f",
      "pants": "#3f3f46",
      "shoes": "#1c1917",
      "accent": "#f59e0b"
    }
  },
  {
    "id": "r14_sailor",
    "num": 14,
    "era": "era1",
    "name": "水手 / 码头工",
    "techs": "帆船 / 港口航海 / 社会体制",
    "headgear": "sailor_cap",
    "outfit": "stripe",
    "backProp": "none",
    "colors": {
      "skin": "#ecc09b",
      "eye": "#2c1910",
      "hair": "#334155",
      "hat": "#f8fafc",
      "shirt": "#1d4ed8",
      "pants": "#1e293b",
      "shoes": "#0f172a",
      "accent": "#f8fafc"
    }
  },
  {
    "id": "r15_niter_worker",
    "num": 15,
    "era": "era2",
    "name": "硝石化工工",
    "techs": "硝石提炼",
    "headgear": "cap_cloth",
    "outfit": "apron",
    "backProp": "tank_small",
    "colors": {
      "skin": "#ecc09b",
      "eye": "#351e12",
      "hair": "#475569",
      "hat": "#4d7c0f",
      "shirt": "#64748b",
      "pants": "#334155",
      "shoes": "#1e293b",
      "accent": "#a3e635"
    }
  },
  {
    "id": "r16_steelworker",
    "num": 16,
    "era": "era2",
    "name": "炼钢工人",
    "techs": "钢梁冶炼",
    "headgear": "hard_hat",
    "outfit": "armor_plate",
    "backProp": "none",
    "colors": {
      "skin": "#e7b892",
      "eye": "#2c1910",
      "hair": "#1e293b",
      "hat": "#64748b",
      "shirt": "#1e3a8a",
      "pants": "#1e293b",
      "shoes": "#0f172a",
      "accent": "#f97316"
    }
  },
  {
    "id": "r17_musketeer",
    "num": 17,
    "era": "era2",
    "name": "火枪兵 / 爆破手",
    "techs": "黑火药与热武器（武器 II）",
    "headgear": "officer_cap",
    "outfit": "military",
    "backProp": "ammo_pack",
    "colors": {
      "skin": "#f0c5a0",
      "eye": "#2c1910",
      "hair": "#3f2e21",
      "hat": "#1e293b",
      "shirt": "#b91c1c",
      "pants": "#1e293b",
      "shoes": "#0f172a",
      "accent": "#facc15"
    }
  },
  {
    "id": "r18_botanist",
    "num": 18,
    "era": "era2",
    "name": "温室园艺师",
    "techs": "基础农耕与现代温室",
    "headgear": "straw_hat",
    "outfit": "overalls",
    "backProp": "toolpack",
    "colors": {
      "skin": "#f3cbb0",
      "eye": "#3d2314",
      "hair": "#6b4423",
      "hat": "#fde047",
      "shirt": "#22c55e",
      "pants": "#15803d",
      "shoes": "#451a03",
      "accent": "#dcfce7"
    }
  },
  {
    "id": "r19_builder3",
    "num": 19,
    "era": "era2",
    "name": "现代建筑工",
    "techs": "建造技术 III（水泥混凝土）",
    "headgear": "hard_hat",
    "outfit": "hi_vis",
    "backProp": "toolpack",
    "colors": {
      "skin": "#ecc09b",
      "eye": "#351e12",
      "hair": "#334155",
      "hat": "#facc15",
      "shirt": "#ea580c",
      "pants": "#334155",
      "shoes": "#1e293b",
      "accent": "#fef08a"
    }
  },
  {
    "id": "r20_tank_op",
    "num": 20,
    "era": "era2",
    "name": "储罐运维工",
    "techs": "二级存储技术（液/气储罐）",
    "headgear": "hard_hat",
    "outfit": "belt",
    "backProp": "tank_small",
    "colors": {
      "skin": "#eabfa0",
      "eye": "#351e12",
      "hair": "#334155",
      "hat": "#94a3b8",
      "shirt": "#475569",
      "pants": "#334155",
      "shoes": "#0f172a",
      "accent": "#f97316"
    }
  },
  {
    "id": "r21_steam_mech",
    "num": 21,
    "era": "era2",
    "name": "蒸汽机械师",
    "techs": "蒸汽马达 / 锅炉与发电",
    "headgear": "goggle_band",
    "outfit": "overalls",
    "backProp": "tank_small",
    "colors": {
      "skin": "#f0c5a0",
      "eye": "#3d2314",
      "hair": "#5c4033",
      "hat": "#b45309",
      "shirt": "#e2e8f0",
      "pants": "#78350f",
      "shoes": "#292524",
      "accent": "#f59e0b"
    }
  },
  {
    "id": "r22_train_driver",
    "num": 22,
    "era": "era2",
    "name": "火车司机 / 船长",
    "techs": "蒸汽火车 / 钢制舰船",
    "headgear": "officer_cap",
    "outfit": "coat",
    "backProp": "none",
    "colors": {
      "skin": "#f1c7a5",
      "eye": "#2c1910",
      "hair": "#1e293b",
      "hat": "#1e3a8a",
      "shirt": "#1e3a8a",
      "pants": "#0f172a",
      "shoes": "#0f172a",
      "accent": "#fbbf24"
    }
  },
  {
    "id": "r23_electrician",
    "num": 23,
    "era": "era2",
    "name": "电力工程师",
    "techs": "一级能源（火电）/ 电灯泡",
    "headgear": "hard_hat",
    "outfit": "hi_vis",
    "backProp": "toolpack",
    "colors": {
      "skin": "#f0c5a0",
      "eye": "#351e12",
      "hair": "#334155",
      "hat": "#2563eb",
      "shirt": "#1e40af",
      "pants": "#1e293b",
      "shoes": "#0f172a",
      "accent": "#facc15"
    }
  },
  {
    "id": "r24_oil_driller",
    "num": 24,
    "era": "era3",
    "name": "原油采掘者",
    "techs": "原油开采",
    "headgear": "hard_hat",
    "outfit": "belt",
    "backProp": "tank_small",
    "colors": {
      "skin": "#e8bc96",
      "eye": "#2c1910",
      "hair": "#1e293b",
      "hat": "#dc2626",
      "shirt": "#ea580c",
      "pants": "#9a3412",
      "shoes": "#0f172a",
      "accent": "#fbbf24"
    }
  },
  {
    "id": "r25_refinery",
    "num": 25,
    "era": "era3",
    "name": "炼油石化技师",
    "techs": "蒸馏 0/I/II/III / 裂化 / 炼焦",
    "headgear": "hard_hat",
    "outfit": "hi_vis",
    "backProp": "none",
    "colors": {
      "skin": "#f0c5a0",
      "eye": "#351e12",
      "hair": "#334155",
      "hat": "#f8fafc",
      "shirt": "#1e3a8a",
      "pants": "#1e293b",
      "shoes": "#0f172a",
      "accent": "#38bdf8"
    }
  },
  {
    "id": "r26_chem_op",
    "num": 26,
    "era": "era3",
    "name": "化工厂操作员",
    "techs": "空分 / 淡化 / 电解 / 强酸 / 氨 / 塑胶",
    "headgear": "goggle_band",
    "outfit": "hazmat",
    "backProp": "oxygen_pack",
    "colors": {
      "skin": "#f1c7a5",
      "eye": "#2c1910",
      "hair": "#334155",
      "hat": "#eab308",
      "shirt": "#facc15",
      "pants": "#ca8a04",
      "shoes": "#1e293b",
      "accent": "#0f172a"
    }
  },
  {
    "id": "r27_food_worker",
    "num": 27,
    "era": "era3",
    "name": "食品厂员工",
    "techs": "工厂化与饲料养殖",
    "headgear": "chef_hat",
    "outfit": "coat",
    "backProp": "none",
    "colors": {
      "skin": "#f4cfb0",
      "eye": "#3d2314",
      "hair": "#4a3222",
      "hat": "#ffffff",
      "shirt": "#e0f2fe",
      "pants": "#bae6fd",
      "shoes": "#f8fafc",
      "accent": "#0284c7"
    }
  },
  {
    "id": "r28_assembler",
    "num": 28,
    "era": "era3",
    "name": "机械装配工",
    "techs": "内燃机 / 锂电池 / 传送带管网",
    "headgear": "baseball_cap",
    "outfit": "overalls",
    "backProp": "toolpack",
    "colors": {
      "skin": "#ecc09b",
      "eye": "#351e12",
      "hair": "#334155",
      "hat": "#1d4ed8",
      "shirt": "#64748b",
      "pants": "#1e3a8a",
      "shoes": "#1e293b",
      "accent": "#38bdf8"
    }
  },
  {
    "id": "r29_road_tbm",
    "num": 29,
    "era": "era3",
    "name": "筑路与盾构员",
    "techs": "沥青公路 / 盾构机 / TNT 炸药",
    "headgear": "hard_hat",
    "outfit": "hi_vis",
    "backProp": "none",
    "colors": {
      "skin": "#e7ba94",
      "eye": "#2c1910",
      "hair": "#1e293b",
      "hat": "#f97316",
      "shirt": "#84cc16",
      "pants": "#334155",
      "shoes": "#0f172a",
      "accent": "#fef08a"
    }
  },
  {
    "id": "r30_excavator_op",
    "num": 30,
    "era": "era3",
    "name": "重工机械司机",
    "techs": "二级挖掘（挖掘机）/ 内燃机火车",
    "headgear": "hard_hat",
    "outfit": "vest",
    "backProp": "none",
    "colors": {
      "skin": "#eabfa0",
      "eye": "#351e12",
      "hair": "#334155",
      "hat": "#eab308",
      "shirt": "#1e293b",
      "pants": "#334155",
      "shoes": "#0f172a",
      "accent": "#f59e0b"
    }
  },
  {
    "id": "r31_deep_miner",
    "num": 31,
    "era": "era3",
    "name": "现代硬岩矿工",
    "techs": "坚硬矿物（铀/钛）/ 钛合金冶炼",
    "headgear": "miner_lamp",
    "outfit": "hi_vis",
    "backProp": "oxygen_pack",
    "colors": {
      "skin": "#e5b892",
      "eye": "#2c1910",
      "hair": "#27272a",
      "hat": "#f59e0b",
      "shirt": "#475569",
      "pants": "#334155",
      "shoes": "#0f172a",
      "accent": "#fef08a"
    }
  },
  {
    "id": "r32_sanitation",
    "num": 32,
    "era": "era3",
    "name": "环保环卫工人",
    "techs": "酸性水汽提 / 城市补给与回收",
    "headgear": "baseball_cap",
    "outfit": "hi_vis",
    "backProp": "none",
    "colors": {
      "skin": "#f0c5a0",
      "eye": "#351e12",
      "hair": "#334155",
      "hat": "#16a34a",
      "shirt": "#4ade80",
      "pants": "#334155",
      "shoes": "#1e293b",
      "accent": "#f8fafc"
    }
  },
  {
    "id": "r33_doctor",
    "num": 33,
    "era": "era3",
    "name": "医生 / 护士",
    "techs": "有机药物与一级医院",
    "headgear": "nurse_cap",
    "outfit": "doctor_coat",
    "backProp": "none",
    "colors": {
      "skin": "#f5d0b5",
      "eye": "#3d2314",
      "hair": "#3f2e21",
      "hat": "#ffffff",
      "shirt": "#ffffff",
      "pants": "#e2e8f0",
      "shoes": "#cbd5e1",
      "accent": "#ef4444"
    }
  },
  {
    "id": "r34_chip_eng",
    "num": 34,
    "era": "era3",
    "name": "洁净室芯片师",
    "techs": "多晶硅 / 单片机 / 硅片微芯片",
    "headgear": "clean_hood",
    "outfit": "hazmat",
    "backProp": "none",
    "colors": {
      "skin": "#f3cbb0",
      "eye": "#2c1910",
      "hair": "#1e293b",
      "hat": "#e0f2fe",
      "shirt": "#f0f9ff",
      "pants": "#bae6fd",
      "shoes": "#e2e8f0",
      "accent": "#0284c7"
    }
  },
  {
    "id": "r35_net_eng",
    "num": 35,
    "era": "era3",
    "name": "通讯网络运维",
    "techs": "移动通讯 / 物联网 / 服务器 / TPU",
    "headgear": "headset",
    "outfit": "tech_jacket",
    "backProp": "antenna_pack",
    "colors": {
      "skin": "#f1c7a5",
      "eye": "#2c1910",
      "hair": "#1e293b",
      "hat": "#0f172a",
      "shirt": "#1e3a8a",
      "pants": "#0f172a",
      "shoes": "#1e293b",
      "accent": "#38bdf8"
    }
  },
  {
    "id": "r36_ai_dev",
    "num": 36,
    "era": "era3",
    "name": "AI 算法架构师",
    "techs": "人工智能 LLM / 世界模型与智械",
    "headgear": "classic_hair",
    "outfit": "hoodie",
    "backProp": "none",
    "colors": {
      "skin": "#f4cfb0",
      "eye": "#2c1910",
      "hair": "#1e293b",
      "hat": "#6366f1",
      "shirt": "#4f46e5",
      "pants": "#1e293b",
      "shoes": "#f8fafc",
      "accent": "#a5b4fc"
    }
  },
  {
    "id": "r37_pilot",
    "num": 37,
    "era": "era3",
    "name": "飞行员 / 飞手",
    "techs": "飞行器 / 客运飞机 / 无人机网",
    "headgear": "officer_cap",
    "outfit": "coat",
    "backProp": "none",
    "colors": {
      "skin": "#f1c7a5",
      "eye": "#2c1910",
      "hair": "#334155",
      "hat": "#0f172a",
      "shirt": "#0f172a",
      "pants": "#1e293b",
      "shoes": "#020617",
      "accent": "#fbbf24"
    }
  },
  {
    "id": "r38_nuclear_eng",
    "num": 38,
    "era": "era3",
    "name": "核电防辐射师",
    "techs": "铀富集 / 核电 / 快堆 / 曼哈顿",
    "headgear": "helmet_frame",
    "outfit": "hazmat",
    "backProp": "oxygen_pack",
    "colors": {
      "skin": "#f0c5a0",
      "eye": "#2c1910",
      "hair": "#334155",
      "hat": "#facc15",
      "shirt": "#eab308",
      "pants": "#ca8a04",
      "shoes": "#0f172a",
      "accent": "#111827"
    }
  },
  {
    "id": "r39_launch_eng",
    "num": 39,
    "era": "era3",
    "name": "航天发射师",
    "techs": "太空火箭 / 太阳能 / 无人机集群",
    "headgear": "headset",
    "outfit": "tech_jacket",
    "backProp": "antenna_pack",
    "colors": {
      "skin": "#f1c7a5",
      "eye": "#2c1910",
      "hair": "#1e293b",
      "hat": "#cbd5e1",
      "shirt": "#cbd5e1",
      "pants": "#334155",
      "shoes": "#1e293b",
      "accent": "#0284c7"
    }
  },
  {
    "id": "r40_nano_eng",
    "num": 40,
    "era": "era4",
    "name": "纳米高分子师",
    "techs": "X射线裂解 / 高分子 / 碳纳米管 / 纳米机",
    "headgear": "visor_band",
    "outfit": "sci_suit",
    "backProp": "none",
    "colors": {
      "skin": "#f2caaa",
      "eye": "#1e293b",
      "hair": "#475569",
      "hat": "#38bdf8",
      "shirt": "#94a3b8",
      "pants": "#334155",
      "shoes": "#0f172a",
      "accent": "#06b6d4"
    }
  },
  {
    "id": "r41_megastruct",
    "num": 41,
    "era": "era4",
    "name": "星际巨构建筑师",
    "techs": "建造 IV / 太空电梯 / 太阳帆 / 戴森球",
    "headgear": "helmet_frame",
    "outfit": "sci_suit",
    "backProp": "jetpack",
    "colors": {
      "skin": "#f0c5a0",
      "eye": "#2c1910",
      "hair": "#334155",
      "hat": "#f97316",
      "shirt": "#f8fafc",
      "pants": "#ea580c",
      "shoes": "#334155",
      "accent": "#fbbf24"
    }
  },
  {
    "id": "r42_astronaut",
    "num": 42,
    "era": "era4",
    "name": "宇航员（舱外）",
    "techs": "月球基地 / 轨道采集 / 模块化穹顶",
    "headgear": "astro_helmet",
    "outfit": "sci_suit",
    "backProp": "oxygen_pack",
    "colors": {
      "skin": "#f4cfb0",
      "eye": "#2c1910",
      "hair": "#334155",
      "hat": "#f8fafc",
      "shirt": "#f1f5f9",
      "pants": "#e2e8f0",
      "shoes": "#f59e0b",
      "accent": "#38bdf8"
    }
  },
  {
    "id": "r43_fusion_phys",
    "num": 43,
    "era": "era4",
    "name": "核聚变高能专家",
    "techs": "稳定岛 / 核聚变 / 加速器 / 反物质 / 高原子",
    "headgear": "visor_band",
    "outfit": "fusion_suit",
    "backProp": "none",
    "colors": {
      "skin": "#f1c7a5",
      "eye": "#1e293b",
      "hair": "#312e81",
      "hat": "#a855f7",
      "shirt": "#f8fafc",
      "pants": "#4c1d95",
      "shoes": "#1e1b4b",
      "accent": "#fbbf24"
    }
  },
  {
    "id": "r44_quantum_tech",
    "num": 44,
    "era": "era4",
    "name": "量子传送门技师",
    "techs": "量子计算 / 信息虫洞 / 传送门 / 数字孪生",
    "headgear": "visor_band",
    "outfit": "sci_suit",
    "backProp": "antenna_pack",
    "colors": {
      "skin": "#f3cbb0",
      "eye": "#0f172a",
      "hair": "#0f172a",
      "hat": "#22d3ee",
      "shirt": "#0f172a",
      "pants": "#1e293b",
      "shoes": "#020617",
      "accent": "#22d3ee"
    }
  },
  {
    "id": "r45_terraformer",
    "num": 45,
    "era": "era4",
    "name": "基因生态改造师",
    "techs": "基因工程 I / SF6 / 制水 / 全球绿化",
    "headgear": "classic_hair",
    "outfit": "doctor_coat",
    "backProp": "bio_pack",
    "colors": {
      "skin": "#f4cfb0",
      "eye": "#2c1910",
      "hair": "#166534",
      "hat": "#22c55e",
      "shirt": "#ecfdf5",
      "pants": "#047857",
      "shoes": "#064e3b",
      "accent": "#10b981"
    }
  },
  {
    "id": "r46_warp_captain",
    "num": 46,
    "era": "era4",
    "name": "曲率舰长",
    "techs": "中子鞘梭 / 曲率飞船 / 反物质弹",
    "headgear": "officer_cap",
    "outfit": "captain_cape",
    "backProp": "none",
    "colors": {
      "skin": "#f2caaa",
      "eye": "#1e293b",
      "hair": "#1e293b",
      "hat": "#0f172a",
      "shirt": "#111827",
      "pants": "#0f172a",
      "shoes": "#020617",
      "accent": "#fbbf24"
    }
  },
  {
    "id": "r47_silicon_asc",
    "num": 47,
    "era": "era4",
    "name": "智械 / 硅基飞升",
    "techs": "拉普拉斯 / 基因工程 II（硅基派）",
    "headgear": "cyber_crown",
    "outfit": "sci_suit",
    "backProp": "jetpack",
    "colors": {
      "skin": "#cbd5e1",
      "eye": "#06b6d4",
      "hair": "#94a3b8",
      "hat": "#38bdf8",
      "shirt": "#e2e8f0",
      "pants": "#64748b",
      "shoes": "#334155",
      "accent": "#22d3ee"
    }
  },
  {
    "id": "r48_eden_citizen",
    "num": 48,
    "era": "era4",
    "name": "伊甸园永恒市民",
    "techs": "基因工程 II（碳基派）/ 赤道伊甸园",
    "headgear": "halo_crown",
    "outfit": "eden_robe",
    "backProp": "none",
    "colors": {
      "skin": "#f6d5bc",
      "eye": "#3d2314",
      "hair": "#fde047",
      "hat": "#fbbf24",
      "shirt": "#fffbeb",
      "pants": "#fef3c7",
      "shoes": "#f59e0b",
      "accent": "#f59e0b"
    }
  },
  {
    "id": "r49_scholar",
    "num": 49,
    "era": "theory",
    "name": "学院学者 / 数学家",
    "techs": "数学 / 微积分 / 化学 / 经典物理 / 农学",
    "headgear": "mortarboard",
    "outfit": "robe",
    "backProp": "none",
    "colors": {
      "skin": "#f2caaa",
      "eye": "#382115",
      "hair": "#475569",
      "hat": "#312e81",
      "shirt": "#3730a3",
      "pants": "#1e1b4b",
      "shoes": "#1e293b",
      "accent": "#fbbf24"
    }
  },
  {
    "id": "r50_astronomer",
    "num": 50,
    "era": "theory",
    "name": "天文与物理学家",
    "techs": "天文 / 电学 / 电磁 / 核物理 / 量子 / 统一场",
    "headgear": "wizard_hat",
    "outfit": "robe",
    "backProp": "none",
    "colors": {
      "skin": "#f1c7a5",
      "eye": "#2c1910",
      "hair": "#64748b",
      "hat": "#1e3a8a",
      "shirt": "#1e3a8a",
      "pants": "#0f172a",
      "shoes": "#0f172a",
      "accent": "#facc15"
    }
  },
  {
    "id": "r51_bio_prof",
    "num": 51,
    "era": "theory",
    "name": "生物医学教授",
    "techs": "生物学 / 生态学 / 医学 / 行星改造学",
    "headgear": "classic_hair",
    "outfit": "doctor_coat",
    "backProp": "none",
    "colors": {
      "skin": "#f3cbb0",
      "eye": "#3d2314",
      "hair": "#57534e",
      "hat": "#15803d",
      "shirt": "#f8fafc",
      "pants": "#166534",
      "shoes": "#1e293b",
      "accent": "#10b981"
    }
  },
  {
    "id": "r52_cs_sociologist",
    "num": 52,
    "era": "theory",
    "name": "计算机与社会学者",
    "techs": "布尔 / 线代 / 计算机科学 / 社会学",
    "headgear": "classic_hair",
    "outfit": "suit_tie",
    "backProp": "none",
    "colors": {
      "skin": "#f2caaa",
      "eye": "#2c1910",
      "hair": "#1e293b",
      "hat": "#334155",
      "shirt": "#475569",
      "pants": "#1e293b",
      "shoes": "#0f172a",
      "accent": "#38bdf8"
    }
  },
  {
    "id": "r53_ideology_rep",
    "num": 53,
    "era": "theory",
    "name": "意识形态代表",
    "techs": "保守 / 自由 / 集权 / 集体 / 星际共同体",
    "headgear": "officer_cap",
    "outfit": "captain_cape",
    "backProp": "none",
    "colors": {
      "skin": "#f3cbb0",
      "eye": "#2c1910",
      "hair": "#334155",
      "hat": "#7c3aed",
      "shirt": "#6d28d9",
      "pants": "#3b0764",
      "shoes": "#1e1b4b",
      "accent": "#fbbf24"
    }
  }
];

  function getById(id) {
    for (var i = 0; i < LIST.length; i++) {
      if (LIST[i].id === id) return LIST[i];
    }
    return LIST[0];
  }

  function getByEra(era) {
    if (!era || era === 'all') return LIST;
    return LIST.filter(function (r) { return r.era === era; });
  }

  return { ERA_META: ERA_META, LIST: LIST, getById: getById, getByEra: getByEra };
})();
