/**
 * @file js/world_layout.js
 * @description v0.4 真实工业地理分层布局：
 * 1. 资源采集 + 一级初加工剥离出中心工业区，就地分布在岛屿外围 3 座专业资源小镇：
 *    - 林农加工小镇（伐木/农田/牧场 + 锯木/烧炭/磨坊/砖窑/织布）
 *    - 矿业冶金小镇（煤/铁/铜/石灰石/硫磺/砂/金/铀 + 炼焦/炼钢/精铜/水泥/玻璃/炼金）
 *    - 石化炼油小镇（原油井 + 原油蒸馏/沥青/燃油/橡胶/塑料/单晶硅）
 * 2. 通过道路/货车/马车/工业铁路将一级原料与二级中间品运入中央「现代自动化工业区」；
 * 3. 中央工业区专注高密度 PCB 自动化总装流水线（产出二级/三级高附加值商品），随科技解锁动态扩建；
 * 4. 每岛保留 3~4 座轻量城市（共 14 城）与深水贸易港，一二三级商品均可跨岛黄金贸易。
 */
(function () {
  // 15 个循序渐进科技节点（区分外围初加工设施与中央现代流水线总装）
  const TECH_NODES = [
    { id: 't_e1_basic', recipeIds: ['e1_bread'],   era: 1, name: '农林陶砖与磨坊',   cost: 120,
      townGoods: { agri: ['wood', 'clay', 'wheat', 'wool', 'plank', 'charcoal', 'flour', 'brick'] },
      parkGoods: ['bread'] },
    { id: 't_e1_craft', recipeIds: ['e1_iron_tool', 'e1_garment'],   era: 1, name: '窑烧铁器与成衣',   cost: 180,
      townGoods: { agri: ['cloth'], mine: ['stone', 'sand', 'iron_ore', 'iron_ingot', 'glass'] },
      parkGoods: ['garment', 'iron_tool'] },
    { id: 't_e1_maritime', recipeIds: ['e1_ship'],era: 1, name: '黄金冶炼与远洋帆船', cost: 240,
      townGoods: { mine: ['gold_ore', 'gold_bar'] },
      parkGoods: ['ship'] },

    { id: 't_e2_steel', recipeIds: ['e2_steel'],   era: 2, name: '深井采煤与转炉炼钢', cost: 340,
      townGoods: { mine: ['coal', 'coke', 'steel'] },
      parkGoods: [] },
    { id: 't_e2_cement', recipeIds: ['e2_concrete'],  era: 2, name: '回转水泥与混凝土',   cost: 420,
      townGoods: { mine: ['limestone', 'cement'] },
      parkGoods: ['concrete'] },
    { id: 't_e2_chem', recipeIds: ['e2_gunpowder'],    era: 2, name: '硝石硫磺与黑火药',   cost: 460,
      townGoods: { mine: ['sulfur', 'saltpeter'] },
      parkGoods: ['gunpowder'] },
    { id: 't_e2_motor', recipeIds: ['e2_steam_motor'],   era: 2, name: '精铜冶炼与蒸汽马达', cost: 540,
      townGoods: { mine: ['copper_ore', 'copper', 'wire'] },
      parkGoods: ['steam_motor'] },
    { id: 't_e2_rail', recipeIds: ['e2_locomotive', 'e2_steel_ship'],    era: 2, name: '蒸汽火车与钢制货轮', cost: 640,
      townGoods: {},
      parkGoods: ['locomotive', 'steel_ship'] },
    { id: 't_e2_power', recipeIds: ['e2_lightbulb', 'e2_boiler_pwr'],   era: 2, name: '火力发电与电灯泡',   cost: 720,
      townGoods: {},
      parkGoods: ['boiler_pwr', 'lightbulb'] },

    { id: 't_e3_oil', recipeIds: ['e3_asphalt'],     era: 3, name: '原油蒸馏与沥青燃油', cost: 880,
      townGoods: { petro: ['crude_oil', 'naphtha', 'asphalt', 'fuel'] },
      parkGoods: [] },
    { id: 't_e3_auto', recipeIds: ['e3_rubber_belt', 'e3_tnt'],    era: 3, name: '橡胶传送带与化工厂', cost: 960,
      townGoods: { petro: ['rubber', 'plastic'] },
      parkGoods: ['belt_unit', 'tnt'] },
    { id: 't_e3_med', recipeIds: ['e3_medicine'],     era: 3, name: '无菌有机医药工业',   cost: 1050,
      townGoods: {},
      parkGoods: ['medicine'] },
    { id: 't_e3_chip', recipeIds: ['e3_chip', 'e3_solar_panel'],    era: 3, name: '单晶硅与光刻芯片',   cost: 1200,
      townGoods: { petro: ['silicon'] },
      parkGoods: ['chip', 'solar_panel'] },
    { id: 't_e3_veh', recipeIds: ['e3_car', 'e3_diesel_train'],     era: 3, name: '汽车总装与内燃机车', cost: 1380,
      townGoods: {},
      parkGoods: ['car', 'diesel_train'] },
    { id: 't_e3_aero', recipeIds: ['e3_airplane', 'e3_rocket', 'e3_nuclear'],    era: 3, name: '航空飞机核电与火箭', cost: 1650,
      townGoods: { mine: ['uranium_ore'] },
      parkGoods: ['fuel_rod', 'airplane', 'rocket'] }
  ];

  const CITY_TEMPLATES = {
    A: [
      { name: '麦浪首府', role: '首都', dx: -1900, dy: -1350, pop: 18500, size: 220 },
      { name: '青杉林镇', role: '林牧城', dx: -1950, dy: 1280, pop: 11200, size: 170 },
      { name: '金穗东城', role: '农贸城', dx: 1720, dy: -1450, pop: 12400, size: 180 },
      { name: '风帆港城', role: '港城', dx: 1800, dy: 1320, pop: 9800, size: 165 }
    ],
    B: [
      { name: '铁砧重都', role: '首都', dx: 1880, dy: -1350, pop: 21000, size: 225 },
      { name: '黑金矿城', role: '矿业城', dx: -1780, dy: -1380, pop: 14500, size: 185 },
      { name: '炉火南港', role: '钢港城', dx: -1820, dy: 1380, pop: 13200, size: 175 }
    ],
    C: [
      { name: '油港明珠', role: '首都', dx: -1820, dy: 1320, pop: 19200, size: 220 },
      { name: '赤铜山城', role: '铜矿城', dx: -1850, dy: -1320, pop: 12800, size: 175 },
      { name: '炼化东港', role: '石化港', dx: 1780, dy: -1360, pop: 13900, size: 180 }
    ],
    D: [
      { name: '星枢都会', role: '高科首都', dx: 1880, dy: 1350, pop: 26500, size: 240 },
      { name: '硅谷智城', role: '研发城', dx: 1820, dy: -1300, pop: 19800, size: 200 },
      { name: '精工西镇', role: '制造城', dx: -1780, dy: 1360, pop: 15400, size: 185 },
      { name: '自由港城', role: '自贸港', dx: -1820, dy: -1340, pop: 14600, size: 180 }
    ]
  };

  // 将科技解锁的「资源采掘 + 一级初加工」落地到对应的外围资源小镇，把「现代自动化总装线」落地到中央现代工业区！
  function spawnPcbClusterForTech(nation, techNode, bUidRef) {
    const GOODS_MAP = window.TradeAssets.GOODS_MAP;

    // 1. 外围资源小镇：就地建采掘厂与一级初加工厂（如林业小镇出木板/木炭，矿业小镇出钢铁/水泥，石化小镇出燃油/沥青/橡胶）
    const tg = techNode.townGoods || {};
    Object.entries(tg).forEach(([townKey, gList]) => {
      const town = nation.resourceTowns[townKey];
      if (!town) return;
      gList.forEach(gid => {
        const g = GOODS_MAP[gid];
        if (!g) return;
        const mult = g.tier === 'raw' ? (nation.resources[gid] || 0.5) : 1.0;
        // 比较优势规模效应：优势岛对本国核心基础/初加工品扩建 2~3 座，形成真正可出口大宗盈余
        let count = mult >= 2.0 ? 2 : 1;
        if (nation.id === 'A' && ['wood','wheat','wool','plank','flour','cloth'].includes(gid)) count = 3;
        else if (nation.id === 'B' && ['coal','iron_ore','coke','iron_ingot','steel','limestone','cement'].includes(gid)) count = 3;
        else if (nation.id === 'C' && ['crude_oil','naphtha','fuel','asphalt','copper_ore','copper','wire','plastic'].includes(gid)) count = 3;
        else if (['plank','cloth','flour','steel','cement','fuel'].includes(gid)) count = Math.max(count, 2);
        for (let k = 0; k < count; k++) {
          const slot = town.buildingCount++;
          const col = slot % 8;
          const row = Math.floor(slot / 8);
          const bx = town.x - town.w * 0.5 + 44 + col * 62;
          const by = town.y - town.h * 0.5 + 48 + row * 54;
          const b = {
            uid: bUidRef.val++,
            kind: 'factory',
            zone: 'town_' + townKey,
            nationId: nation.id,
            goodId: gid,
            name: g.buildingName,
            x: bx, y: by, w: 42, h: 36,
            efficiency: 1.0, valueAdded: 0, outputPerSec: 0
          };
          nation.factories.push(b);
          nation.allBuildingsRef.push(b);
          town.goodsProduced.push(gid);
          // 小镇内连线至小镇外运仓
          nation.townLinks.push({
            fromX: b.x + b.w * 0.5, fromY: b.y,
            toX: town.warehouse.x, toY: town.warehouse.y,
            goodId: gid
          });
        }
      });
    });

    // 2. 接入原版 EraPCB.Recipes 真实多支路 DAG 拓扑（区分时代一物流/时代二铁轨/时代三传送带+管道）
    const RECIPES = window.EraPCB && window.EraPCB.Recipes && window.EraPCB.Recipes.PRODUCTS;
    const recipeIds = (techNode.recipeIds || []).filter(rid => RECIPES && RECIPES[rid]);
    const iz = nation.industrialZone;
    if (!nation.dagClusters) nation.dagClusters = [];

    recipeIds.forEach(rid => {
      const prod = RECIPES[rid];
      const slotIdx = nation.pcbClusterCount || 0;
      nation.pcbClusterCount = slotIdx + 1;

      const colsPerRow = 3;
      const colIdx = slotIdx % colsPerRow;
      const rowIdx = Math.floor(slotIdx / colsPerRow);
      const clusterW = 590;
      const clusterH = 290;
      const baseX = iz.x + 175 + colIdx * (clusterW + 24);
      const baseY = iz.y + 44 + rowIdx * (clusterH + 24);
      if (baseY + clusterH + 36 > iz.y + iz.h) {
        iz.h = (baseY + clusterH + 44) - iz.y;
      }

      // 严格剥离所有一级原料采掘节点（stage===0：伐木场/采油井/煤矿/铁矿/牧场/砂场）！
      // 一级采掘只存在于外围3座资源小镇，中央工业园左侧仅保留「外围小镇进料接口焊盘 (isIntakePort)」接入初加工/总装线！
      const rawNodeIds = new Set(prod.nodes.filter(nd => (nd.stage || 0) === 0).map(nd => nd.id));
      const parkOnlyNodes = prod.nodes.filter(nd => !rawNodeIds.has(nd.id));
      if (!parkOnlyNodes.length) return;

      // 找出需要从外围小镇进料仓接入的原料口（按所连的原料 item 去重或保留分支）
      const intakePorts = [];
      const rawToPortId = {};
      prod.nodes.forEach(nd => {
        if (!rawNodeIds.has(nd.id)) return;
        const outEdge = (prod.edges || []).find(e => e.from === nd.id);
        const portItem = (outEdge && outEdge.item) || nd.item || 'wood';
        const portObj = {
          id: nd.id, name: '外围供料口', stage: 0, isIntakePort: true,
          isOutput: false, item: portItem,
          col: nd.col, row: nd.row
        };
        intakePorts.push(portObj);
        rawToPortId[nd.id] = nd.id;
      });

      const layoutNodes = [...intakePorts, ...parkOnlyNodes];
      let minC = 99, maxC = -99, minR = 99, maxR = -99;
      layoutNodes.forEach(nd => {
        if (nd.col < minC) minC = nd.col;
        if (nd.col > maxC) maxC = nd.col;
        if (nd.row < minR) minR = nd.row;
        if (nd.row > maxR) maxR = nd.row;
      });
      const spanC = Math.max(1, maxC - minC);
      const spanR = Math.max(1, maxR - minR);
      const padL = 34, padR = 54, padT = 56, padB = 34;
      const innerW = clusterW - padL - padR;
      const innerH = clusterH - padT - padB;

      const nodeMap = {};
      const dagNodes = layoutNodes.map(nd => {
        const nx = nd.isIntakePort
          ? (baseX + 20)
          : (baseX + padL + ((nd.col - minC) / spanC) * innerW);
        const ny = spanR === 0
          ? (baseY + padT + innerH * 0.5)
          : (baseY + padT + ((nd.row - minR) / spanR) * innerH);
        const nw = nd.isIntakePort ? 28 : (nd.isOutput ? 56 : 50);
        const nh = nd.isIntakePort ? 28 : (nd.isOutput ? 48 : 44);
        const iconKey = window.TradeAssets && window.TradeAssets.resolveNodeIcon
          ? window.TradeAssets.resolveNodeIcon(nd.name, nd.item || nd.outItem)
          : 'smelt';
        const obj = {
          id: nd.id, name: nd.name, stage: nd.stage || 0,
          isIntakePort: !!nd.isIntakePort,
          isOutput: !!nd.isOutput, item: nd.item || nd.outItem || '',
          iconKey,
          x: nx, y: ny, w: nw, h: nh, phase: Math.random()
        };
        nodeMap[nd.id] = obj;
        return obj;
      });

      const dagEdges = [];
      const transportSet = new Set();
      (prod.edges || []).forEach(ed => {
        const a = nodeMap[ed.from], b = nodeMap[ed.to];
        if (!a || !b) return;
        const tr = ed.transport || (prod.era === 1 ? 'porter' : (prod.era === 2 ? 'steam_rail' : 'rubber_belt'));
        transportSet.add(tr);
        const sx = a.x + a.w * 0.5, sy = a.y;
        const ex = b.x - b.w * 0.5, ey = b.y;
        let pts;
        if (Math.abs(sy - ey) < 4) {
          pts = [{ x: sx, y: sy }, { x: ex, y: ey }];
        } else if (ed.bendMode === 'vh') {
          pts = [{ x: sx, y: sy }, { x: sx + 12, y: sy }, { x: sx + 12, y: ey }, { x: ex, y: ey }];
        } else if (ed.bendMode === 'hv') {
          pts = [{ x: sx, y: sy }, { x: ex - 14, y: sy }, { x: ex - 14, y: ey }, { x: ex, y: ey }];
        } else {
          const mx = (sx + ex) * 0.5;
          pts = [{ x: sx, y: sy }, { x: mx, y: sy }, { x: mx, y: ey }, { x: ex, y: ey }];
        }
        dagEdges.push({ from: ed.from, to: ed.to, item: ed.item, transport: tr, pts });
      });

      const trArr = Array.from(transportSet);
      const isAutomated = trArr.includes('rubber_belt') || trArr.includes('pipe');
      const isRail = trArr.includes('steam_rail') || trArr.includes('steam_truck');
      const modeTag = isAutomated ? '⚙流水线: 传送带+管道' : (isRail ? '🚂铁轨: 蒸汽矿车/货车' : '🚶物流: 搬运/推车/牛车');
      const modeKind = isAutomated ? 'pipeline' : (isRail ? 'rail' : 'logistics');

      const feedWh = nation.intakeWarehouses[slotIdx % nation.intakeWarehouses.length];
      nation.dagClusters.push({
        id: rid, techId: techNode.id, name: prod.name, era: prod.era || techNode.era,
        modeTag, modeKind, box: { x: baseX, y: baseY, w: clusterW, h: clusterH },
        nodes: dagNodes, edges: dagEdges, feedWh,
        mainGoodId: (techNode.parkGoods && techNode.parkGoods[0]) || (Object.values(tg)[0] && Object.values(tg)[0][0]) || 'wood',
        isNewlySpawned: (nation.researchPoints > 0 || slotIdx >= 10)
      });
    });

    // 经济引擎生产实体（挂在中央现代工业区，驱动真实产出、GDP与仓库水位）
    const parkGoods = (techNode.parkGoods || []).filter(id => GOODS_MAP[id]);
    if (!parkGoods.length) return;
    const lastCluster = nation.dagClusters[nation.dagClusters.length - 1];
    const anchorX = lastCluster ? (lastCluster.box.x + lastCluster.box.w * 0.5) : (iz.x + iz.w * 0.5);
    const anchorY = lastCluster ? (lastCluster.box.y + lastCluster.box.h * 0.5) : (iz.y + iz.h * 0.5);
    parkGoods.forEach((gid, rIdx) => {
      const g = GOODS_MAP[gid];
      const parallelCount = (nation.id === 'D' && g.era >= 2) ? 4 : ((nation.id === 'A' && (gid === 'bread' || gid === 'garment')) ? 5 : 3);
      for (let k = 0; k < parallelCount; k++) {
        const b = {
          uid: bUidRef.val++,
          kind: 'factory',
          zone: 'modern_park',
          nationId: nation.id,
          goodId: gid,
          name: g.buildingName,
          x: anchorX + (k - 1.5) * 32,
          y: anchorY + (rIdx - 0.5) * 28,
          w: 44, h: 36,
          efficiency: 1.0, valueAdded: 0, outputPerSec: 0,
          visualInDag: true
        };
        nation.factories.push(b);
        nation.allBuildingsRef.push(b);
      }
    });
    return;
  }

  function buildWorld(terrain) {
    const nations = [];
    const allCities = [];
    const allBuildings = [];
    const bUidRef = { val: 1 };

    window.ISLAND_SPECS.forEach((sp, idx) => {
      const cx = sp.cx, cy = sp.cy;

      const unlockedTechs = {};
      const initUnlockCount = sp.id === 'D' ? 10 : (sp.id === 'A' ? 2 : 5);
      for (let t = 0; t < initUnlockCount; t++) {
        unlockedTechs[TECH_NODES[t].id] = true;
      }
      // 油铜岛 C 天生掌握基础采油与炼化技术，开局即可对外出口原油/燃油/沥青
      if (sp.id === 'C') {
        unlockedTechs['t_e3_oil'] = true;
      }

      const cities = (CITY_TEMPLATES[sp.id] || []).map((ct, cIdx) => {
        const city = {
          id: `${sp.id}_C${cIdx + 1}`, nationId: sp.id,
          name: ct.name, role: ct.role,
          x: cx + ct.dx, y: cy + ct.dy, pop: ct.pop, size: ct.size,
          gdp: 0, perCapita: 0, satisfaction: 0.75, shortages: []
        };
        allCities.push(city);
        return city;
      });

      const farmlands = [];
      const farmCount = sp.id === 'A' ? 6 : 3;
      for (let f = 0; f < farmCount; f++) {
        farmlands.push({
          x: cx - 1550 + (f % 3) * 240,
          y: cy - 350 + Math.floor(f / 3) * 200,
          w: 200, h: 130, angle: 0.08
        });
      }

      // 中央「现代自动化工业区」（5×3=15 集群全科技 0 截断，尺寸 2060 × 1500）
      const iz = { x: cx - 1050, y: cy - 820, w: 2100, h: 1640 };

      // 工业区左侧 3 座总进料仓库（接收外围 3 座资源小镇公路/铁路运来的一级与二级物料）
      const intakeWarehouses = [
        { uid: bUidRef.val++, kind: 'warehouse', nationId: sp.id, name: '林农进料总仓', trackedGoods: ['wood', 'plank', 'charcoal', 'flour', 'cloth'], x: iz.x + 68, y: iz.y + 300, w: 66, h: 64, capacity: 420, totalStock: 160 },
        { uid: bUidRef.val++, kind: 'warehouse', nationId: sp.id, name: '冶金进料总仓', trackedGoods: ['coal', 'steel', 'copper', 'wire', 'cement', 'glass'], x: iz.x + 68, y: iz.y + 750, w: 66, h: 64, capacity: 420, totalStock: 160 },
        { uid: bUidRef.val++, kind: 'warehouse', nationId: sp.id, name: '石化进料总仓', trackedGoods: ['crude_oil', 'naphtha', 'fuel', 'rubber', 'plastic', 'silicon'], x: iz.x + 68, y: iz.y + 1200, w: 66, h: 64, capacity: 420, totalStock: 140 }
      ];
      intakeWarehouses.forEach(w => allBuildings.push(w));

      // 外围 3 座专业「资源采集与一级初加工小镇」（8列×5行=40工位，绝不截断任何厂房）
      const makeTown = (key, title, color, tx, ty, intakeIdx) => {
        const wh = {
          uid: bUidRef.val++, kind: 'warehouse', nationId: sp.id,
          name: `${title}外运仓`, trackedGoods: intakeWarehouses[intakeIdx].trackedGoods,
          x: tx + 265, y: ty, w: 56, h: 54, capacity: 380, totalStock: 140
        };
        allBuildings.push(wh);
        return {
          key, name: `${sp.shortName}·${title}`, color,
          x: tx, y: ty, w: 610, h: 300, pop: 4200,
          warehouse: wh, targetIntake: intakeWarehouses[intakeIdx],
          buildingCount: 0, goodsProduced: []
        };
      };

      const resourceTowns = {
        agri:  makeTown('agri',  '林农加工小镇', '#eab308', cx - 1560, cy + 260, 0),
        mine:  makeTown('mine',  '矿业冶金小镇', '#f97316', cx - 80,   cy - 1260, 1),
        petro: makeTown('petro', '石化炼油小镇', '#a78bfa', cx - 80,   cy + 1260, 2)
      };

      const coast1 = terrain.findCoastPoint(cx, cy, sp.portDir[0], sp.portDir[1]);
      const port = {
        uid: bUidRef.val++, kind: 'port', nationId: sp.id,
        name: `${sp.shortName}深水港`,
        x: coast1.x, y: coast1.y, waterX: coast1.waterX, waterY: coast1.waterY, w: 96, h: 78
      };
      allBuildings.push(port);

      const railPath = [
        { x: iz.x + iz.w - 30, y: iz.y + iz.h * 0.5 },
        { x: (iz.x + iz.w + port.x) * 0.5, y: (iz.y + iz.h * 0.5 + port.y) * 0.5 },
        { x: port.x, y: port.y }
      ];

      const market = {};
      window.TradeAssets.GOODS.forEach(g => {
        const resMult = sp.resources[g.id] || 0.4;
        let initStock = 35;
        if (g.tier === 'raw' && resMult >= 2.0) initStock = 180;
        if (sp.id === 'D' && g.era >= 2 && g.tier !== 'raw') initStock = 75;
        const initPol = (sp.policyProfile && sp.policyProfile[g.id]) ? sp.policyProfile[g.id] : 'free';
        market[g.id] = {
          stock: initStock, cap: 500, supply: 1.0, demand: 1.0,
          price: g.basePrice, pctDelta: 0, policy: initPol,
          prodRate: 0, consRate: 0, exports: 0, imports: 0
        };
      });

      const nation = {
        id: sp.id, index: idx, name: sp.name, shortName: sp.shortName, color: sp.color,
        cx, cy, resources: sp.resources, era: sp.initEra,
        techSpeedMult: sp.techSpeedMult,
        researchPoints: 0, unlockedTechs,
        currentTechId: initUnlockCount < TECH_NODES.length ? TECH_NODES[initUnlockCount].id : null,
        cities, farmlands, resourceTowns,
        industrialTown: resourceTowns.agri, // 兼容经济栅格统计
        industrialZone: iz, intakeWarehouses,
        blueprints: [], factories: [], warehouses: [...intakeWarehouses],
        pipelineLinks: [], townLinks: [],
        allBuildingsRef: allBuildings, pcbClusterCount: 0,
        port, railPath, market,
        gdp: 0, gdpPrimary: 0, gdpSecondary: 0, gdpService: 0, gdpTrade: 0, gdpHistory: [],
        totalPop: cities.reduce((s, c) => s + c.pop, 0) + 12600,
        perCapitaGdp: 0,
        gold: sp.initGold, initGold: sp.initGold,
        goldTradeNet: 0, tariffRevenue: 0
      };

      TECH_NODES.forEach(tn => {
        if (unlockedTechs[tn.id]) spawnPcbClusterForTech(nation, tn, bUidRef);
      });

      nations.push(nation);
    });

    return { nations, allCities, allBuildings, TECH_NODES, bUidRef, spawnPcbClusterForTech };
  }

  window.WorldLayout = { buildWorld, TECH_NODES, spawnPcbClusterForTech };
})();
