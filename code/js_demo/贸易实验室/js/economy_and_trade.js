/**
 * @file js/economy_and_trade.js
 * @description 贸易实验室 v0.3 核心仿真引擎：
 * 1. 全时代城市完整需求矩阵（粮食/面包/衣物/木板/红砖/铁器/水泥/混凝土/沥青/燃油/医药/电灯泡/火车/汽车/芯片/飞机，一个不落）；
 * 2. 黄金通用货币（Gold）真实国库收支：买方真实扣黄金、卖方真实加黄金、黄金不足约束进口；
 * 3. 合理科技研发节奏（4×速约 6~8 分钟演进全科技树）+ 解锁即在 PCB 工业区动态铺设多条并联新产线；
 * 4. 维多利亚 3 有界供需物价（±60%）+ 256×256 套索前缀和 GDP 统计。
 */
(function () {
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  const TRANSPORT_TIERS = {
    walker:    { name: '搬运小人', cap: 4,  speed: 110, color: '#cbd5e1', kind: 'land' },
    cart:      { name: '木轮马车', cap: 12, speed: 190, color: '#d97706', kind: 'land' },
    truck:     { name: '燃油货车', cap: 26, speed: 300, color: '#fb923c', kind: 'land' },
    train:     { name: '蒸汽火车', cap: 65, speed: 380, color: '#ef4444', kind: 'rail' },
    sail:      { name: '木质帆船', cap: 35, speed: 240, color: '#eab308', kind: 'sea'  },
    steelship: { name: '蒸汽铁甲轮', cap: 145, speed: 420, color: '#38bdf8', kind: 'sea' }
  };

  class TradeEconomyEngine {
    constructor(terrain, world) {
      this.terrain = terrain;
      this.nations = world.nations;
      this.allCities = world.allCities;
      this.allBuildings = world.allBuildings;
      this.techNodes = world.TECH_NODES;
      this.bUidRef = world.bUidRef;
      this.spawnPcbClusterForTech = world.spawnPcbClusterForTech;

      this.simTime = 0;
      this.dayCount = 1;
      this.econAccum = 0;
      this.gridAccum = 0;
      this.shipAccum = 0;

      this.landVehicles = [];
      this.ships = [];

      this.gridDim = terrain.gridDim;
      const N = this.gridDim * this.gridDim;
      this.gdpGrid = new Float32Array(N);
      this.popGrid = new Float32Array(N);
      this.primaryGrid = new Float32Array(N);
      this.secondaryGrid = new Float32Array(N);
      this.serviceGrid = new Float32Array(N);

      const W1 = this.gridDim + 1;
      this.gdpRowPrefix = new Float64Array(this.gridDim * W1);
      this.popRowPrefix = new Float64Array(this.gridDim * W1);
      this.priRowPrefix = new Float64Array(this.gridDim * W1);
      this.secRowPrefix = new Float64Array(this.gridDim * W1);
      this.srvRowPrefix = new Float64Array(this.gridDim * W1);

      this.maxCellGdp = 1;
      this.maxCellPerCapita = 1;

      this._initLandLogistics();
      this.stepEconomy(0.5);
      this.rebuildEconomicGrid();
    }

    getBestLandTier(nation) {
      if (nation.unlockedTechs.t_e3_oil) return 'truck';
      if (nation.unlockedTechs.t_e1_craft) return 'cart';
      return 'walker';
    }
    getBestSeaTier(nation) {
      return nation.unlockedTechs.t_e2_rail ? 'steelship' : 'sail';
    }
    hasRail(nation) {
      return !!nation.unlockedTechs.t_e2_rail;
    }

    _initLandLogistics() {
      this.nations.forEach(n => {
        const tier = this.getBestLandTier(n);
        const izCenter = {
          x: n.industrialZone.x + n.industrialZone.w * 0.5,
          y: n.industrialZone.y + n.industrialZone.h * 0.5
        };
        n.cities.forEach((city, idx) => {
          const goodIds = n.id === 'A' ? ['wheat', 'bread', 'cloth'] :
                          n.id === 'B' ? ['coal', 'steel', 'cement'] :
                          n.id === 'C' ? ['crude_oil', 'copper', 'fuel'] :
                                         ['chip', 'car', 'medicine'];
          for (let k = 0; k < 2; k++) {
            this.landVehicles.push({
              nationId: n.id,
              tier: k === 0 && n.id === 'A' ? 'walker' : tier,
              from: { x: izCenter.x + (k ? 180 : -180), y: izCenter.y + (idx - 1) * 140 },
              to: { x: city.x, y: city.y },
              progress: (idx * 0.27 + k * 0.5) % 1,
              dir: k % 2 === 0 ? 1 : -1,
              goodId: goodIds[(idx + k) % goodIds.length]
            });
          }
        });
        // 3 座外围资源/初加工小镇 → 中央现代工业区进料总仓 的干线货运车队（运送木板/木炭/钢铁/精铜/燃油/沥青/塑料）
        Object.values(n.resourceTowns || {}).forEach((town, tIdx) => {
          const haulGoods = town.key === 'agri' ? ['plank', 'charcoal', 'flour', 'cloth']
                          : (town.key === 'mine' ? ['steel', 'copper', 'cement', 'glass']
                          : ['fuel', 'asphalt', 'rubber', 'plastic']);
          for (let h = 0; h < 2; h++) {
            this.landVehicles.push({
              nationId: n.id,
              tier: town.key === 'mine' && this.hasRail(n) ? 'train' : tier,
              isRailLine: town.key === 'mine',
              from: { x: town.warehouse.x, y: town.warehouse.y },
              to: { x: town.targetIntake.x, y: town.targetIntake.y },
              progress: (tIdx * 0.31 + h * 0.48) % 1,
              dir: h % 2 === 0 ? 1 : -1,
              goodId: haulGoods[(tIdx + h) % haulGoods.length]
            });
          }
        });

        const portGood = n.id === 'A' ? 'wheat' : (n.id === 'B' ? 'steel' : (n.id === 'C' ? 'crude_oil' : 'chip'));
        this.landVehicles.push({
          nationId: n.id,
          tier: this.hasRail(n) ? 'train' : tier,
          isRailLine: true,
          from: n.railPath[0], to: n.railPath[2],
          progress: 0.2, dir: 1, goodId: portGood
        });
      });
    }

    setPolicy(nationId, goodId, policy) {
      const n = this.nations.find(x => x.id === nationId);
      if (!n || !n.market[goodId]) return;
      n.market[goodId].policy = policy;
    }

    cyclePolicy(nationId, goodId) {
      const order = ['free', 'tariff_low', 'tariff_high', 'ban_export'];
      const n = this.nations.find(x => x.id === nationId);
      if (!n || !n.market[goodId]) return;
      const cur = n.market[goodId].policy;
      const next = order[(order.indexOf(cur) + 1) % order.length];
      n.market[goodId].policy = next;
      return next;
    }

    update(dt) {
      if (dt <= 0) return;
      this.simTime += dt;
      this.dayCount = 1 + Math.floor(this.simTime * 0.8);

      this._updateVehicles(dt);

      this.econAccum += dt;
      if (this.econAccum >= 0.5) {
        const stepDt = this.econAccum;
        this.econAccum = 0;
        this.stepEconomy(stepDt);
      }

      this.shipAccum += dt;
      if (this.shipAccum >= 1.1) {
        this.shipAccum = 0;
        this._dispatchSeaTrade();
      }

      this.gridAccum += dt;
      if (this.gridAccum >= 0.9) {
        this.gridAccum = 0;
        this.rebuildEconomicGrid();
      }
    }

    _updateVehicles(dt) {
      for (let i = 0; i < this.landVehicles.length; i++) {
        const v = this.landVehicles[i];
        const nation = this.nations.find(x => x.id === v.nationId);
        if (v.isRailLine) v.tier = this.hasRail(nation) ? 'train' : this.getBestLandTier(nation);
        else if (v.tier !== 'walker' || nation.unlockedTechs.t_e3_oil) v.tier = this.getBestLandTier(nation);

        const spec = TRANSPORT_TIERS[v.tier] || TRANSPORT_TIERS.cart;
        const dist = Math.hypot(v.to.x - v.from.x, v.to.y - v.from.y) || 1;
        v.progress += (spec.speed * dt / dist) * v.dir;
        if (v.progress >= 1) { v.progress = 1; v.dir = -1; }
        else if (v.progress <= 0) { v.progress = 0; v.dir = 1; }
        v.x = v.from.x + (v.to.x - v.from.x) * v.progress;
        v.y = v.from.y + (v.to.y - v.from.y) * v.progress;
        v.angle = Math.atan2((v.to.y - v.from.y) * v.dir, (v.to.x - v.from.x) * v.dir);
      }

      // 跨岛货轮：真实使用通用货币「黄金」结算买卖双方国库
      for (let i = this.ships.length - 1; i >= 0; i--) {
        const s = this.ships[i];
        const spec = TRANSPORT_TIERS[s.tier] || TRANSPORT_TIERS.sail;
        s.progress += (spec.speed * dt) / (s.arcLen || 2400);
        if (s.progress >= 1) {
          const dst = this.nations[s.dstIdx];
          const src = this.nations[s.srcIdx];
          const dstM = dst.market[s.goodId];

          // 买方实际支付黄金（若国库不足按可支付比例交割）
          const goodsPayment = s.qty * dstM.price;
          const importTariff = goodsPayment * s.importTariffRate;
          const totalBuyerOutlay = goodsPayment + importTariff;

          const affordableRatio = dst.gold >= totalBuyerOutlay ? 1.0 : Math.max(0.1, dst.gold / (totalBuyerOutlay || 1));
          const deliveredQty = s.qty * affordableRatio;
          const actualPayment = goodsPayment * affordableRatio;
          const actualTariff = importTariff * affordableRatio;

          dstM.stock = Math.min(dstM.cap, dstM.stock + deliveredQty);
          dstM.imports += deliveredQty;

          // 核心黄金通用货币国库结算：买方真实扣黄金，卖方真实收黄金
          dst.gold = Math.max(0, dst.gold - actualPayment);
          dst.tariffRevenue += actualTariff; // 关税留在本国财政
          dst.goldTradeNet -= actualPayment;

          const exportTax = actualPayment * s.exportTariffRate;
          src.gold += actualPayment;
          src.tariffRevenue += exportTax;
          src.goldTradeNet += actualPayment;

          const profit = Math.max(0, actualPayment - s.buyCost - s.freightCost);
          src.gdpTrade += profit * 1.3;
          dst.gdpTrade += profit * 0.45;

          this.ships.splice(i, 1);
          continue;
        }
        const t = s.progress, omt = 1 - t;
        s.x = omt * omt * s.p0.x + 2 * omt * t * s.pc.x + t * t * s.p1.x;
        s.y = omt * omt * s.p0.y + 2 * omt * t * s.pc.y + t * t * s.p1.y;
        const dx = 2 * omt * (s.pc.x - s.p0.x) + 2 * t * (s.p1.x - s.pc.x);
        const dy = 2 * omt * (s.pc.y - s.p0.y) + 2 * t * (s.p1.y - s.pc.y);
        s.angle = Math.atan2(dy, dx);
      }
    }

    // 完整城市消费篮子（Era 1~3 所有城市需求品一个不落）
    _getCityBasket(nation, popScale) {
      const b = [
        // 时代一基础民生与建材（所有城市必需求）
        { id: 'wheat',     q: 0.28 * popScale },
        { id: 'bread',     q: 0.36 * popScale },
        { id: 'cloth',     q: 0.22 * popScale },
        { id: 'garment',   q: 0.18 * popScale },
        { id: 'plank',     q: 0.24 * popScale },
        { id: 'brick',     q: 0.20 * popScale },
        { id: 'iron_tool', q: 0.16 * popScale },
        { id: 'glass',     q: 0.14 * popScale },
        // 城市即便在 Era1 也会对部分时代二商品有先导消费（随着时代提升权重加大）
        { id: 'coal',        q: (nation.era >= 2 ? 0.22 : 0.05) * popScale },
        { id: 'steel',       q: (nation.era >= 2 ? 0.18 : 0.04) * popScale },
        { id: 'cement',      q: (nation.era >= 2 ? 0.24 : 0.05) * popScale },
        { id: 'concrete',    q: (nation.era >= 2 ? 0.16 : 0.03) * popScale },
        { id: 'steam_motor', q: (nation.era >= 2 ? 0.10 : 0.02) * popScale },
        { id: 'locomotive',  q: (nation.era >= 2 ? 0.06 : 0.01) * popScale },
        { id: 'lightbulb',   q: (nation.era >= 2 ? 0.15 : 0.03) * popScale },
        // 时代三现代基建、交通、医疗与高科（绝不遗漏沥青/燃油/货车/小轿车/芯片）
        { id: 'asphalt',     q: (nation.era >= 3 ? 0.20 : 0.03) * popScale },
        { id: 'fuel',        q: (nation.era >= 3 ? 0.22 : 0.04) * popScale },
        { id: 'plastic',     q: (nation.era >= 3 ? 0.14 : 0.02) * popScale },
        { id: 'medicine',    q: (nation.era >= 3 ? 0.12 : 0.03) * popScale },
        { id: 'chip',        q: (nation.era >= 3 ? 0.12 : 0.02) * popScale },
        { id: 'car',         q: (nation.era >= 3 ? 0.09 : 0.02) * popScale },
        { id: 'diesel_train',q: (nation.era >= 3 ? 0.05 : 0.01) * popScale },
        { id: 'airplane',    q: (nation.era >= 3 ? 0.03 : 0.005) * popScale }
      ];
      return b;
    }

    stepEconomy(dt) {
      const GOODS = window.TradeAssets.GOODS;
      const GOODS_MAP = window.TradeAssets.GOODS_MAP;
      const SPREAD = window.TradeAssets.PRICE_SPREAD;

      this.nations.forEach(n => {
        // 1. 合理降速的独立科技研发（4×速下需数分钟逐步推进，绝不秒通），解锁即在 PCB 工业区真建新产线！
        if (n.currentTechId) {
          const node = this.techNodes.find(t => t.id === n.currentTechId);
          if (node) {
            const techSpeed = 1.65 * (n.techSpeedMult || 1.0) * dt;
            n.researchPoints += techSpeed;
            if (n.researchPoints >= node.cost) {
              n.researchPoints -= node.cost;
              n.unlockedTechs[node.id] = true;
              n.era = Math.max(n.era, node.era);
              // 真正在工业区 PCB 网格里铺设多条并联新产线 + 仓库！
              this.spawnPcbClusterForTech(n, node, this.bUidRef);
              const nextNode = this.techNodes.find(t => !n.unlockedTechs[t.id]);
              n.currentTechId = nextNode ? nextNode.id : null;
            }
          }
        }

        GOODS.forEach(g => {
          const m = n.market[g.id];
          m.supply = 0.04;
          m.demand = 0.04;
          m.prodRate = 0;
          m.consRate = 0;
          m.exports *= 0.86;
          m.imports *= 0.86;
        });

        let gdpPri = 0, gdpSec = 0, gdpSrv = 0;

        // 2. PCB 工业区全部并联工厂生产
        n.factories.forEach(f => {
          const g = GOODS_MAP[f.goodId];
          const resMult = g.tier === 'raw' ? Math.max(0.25, n.resources[g.id] || 0.4) : 1.0;
          const techBonus = n.era >= 3 ? 1.18 : (n.era === 2 ? 1.08 : 1.0);
          // 外围资源初加工小镇具备集群规模效率（木板/布匹/冶铁/炼钢/水泥/玻璃/炼油）
          const townProcMult = (f.zone && f.zone.startsWith('town_') && g.tier !== 'raw') ? 2.4 : ((f.zone === 'modern_park' && n.id === 'D') ? 1.65 : 1.2);
          // 爆仓节流：成品仓达到 82% 以上时自动降负荷，严禁满仓后继续白白烧光上游布匹/水泥/钢材/玻璃！
          const outFill = n.market[g.id].stock / (n.market[g.id].cap || 500);
          const capThrottle = outFill >= 0.90 ? 0.08 : (outFill >= 0.78 ? 0.35 : 1.0);
          const targetOut = g.outputRate * resMult * techBonus * townProcMult * capThrottle * dt;

          let eff = 1.0;
          const inputEntries = Object.entries(g.inputs);
          for (let i = 0; i < inputEntries.length; i++) {
            const [inId, qtyPerUnit] = inputEntries[i];
            const inputWasteMult = f.zone === 'modern_park' ? 0.52 : 0.85;
            const need = qtyPerUnit * (targetOut / g.outputRate) * inputWasteMult;
            n.market[inId].demand += need / dt;
            const avail = n.market[inId].stock;
            if (avail < need) eff = Math.min(eff, avail / (need || 1e-6));
          }
          eff = clamp(eff, 0.06, 1.0);
          f.efficiency = eff;

          let inputCostVal = 0;
          for (let i = 0; i < inputEntries.length; i++) {
            const [inId, qtyPerUnit] = inputEntries[i];
            const used = qtyPerUnit * (targetOut / g.outputRate) * (f.zone === 'modern_park' ? 0.52 : 0.85) * eff;
            n.market[inId].stock = Math.max(0, n.market[inId].stock - used);
            n.market[inId].consRate += used / dt;
            inputCostVal += used * n.market[inId].price;
          }

          const actualOut = targetOut * eff;
          const outM = n.market[g.id];
          outM.stock = Math.min(outM.cap, outM.stock + actualOut);
          outM.supply += actualOut / dt;
          outM.prodRate += actualOut / dt;

          // 精炼黄金直接按一定铸币比例充实国库黄金
          if (g.id === 'gold_bar') {
            n.gold += actualOut * 28;
          }

          const outVal = actualOut * outM.price;
          const va = Math.max(0, (outVal - inputCostVal) / dt);
          f.valueAdded = va;
          f.outputPerSec = actualOut / dt;

          if (g.tier === 'raw') gdpPri += va;
          else gdpSec += va;
        });

        // 3. 城市全品类需求消耗（按本国全部城市总需求比例公平配给，杜绝首都吃饱小城饿死）
        const cityBaskets = n.cities.map(city => {
          const popScale = city.pop / 10000;
          return { city, popScale, basket: this._getCityBasket(n, popScale) };
        });
        const totalCityNeed = {};
        cityBaskets.forEach(cb => {
          cb.basket.forEach(item => {
            const need = item.q * dt;
            totalCityNeed[item.id] = (totalCityNeed[item.id] || 0) + need;
            n.market[item.id].demand += item.q;
          });
        });
        const fillRatios = {};
        Object.entries(totalCityNeed).forEach(([gid, totNeed]) => {
          const m = n.market[gid];
          const actualTotalBought = Math.min(m.stock, totNeed);
          m.stock -= actualTotalBought;
          m.consRate += actualTotalBought / dt;
          fillRatios[gid] = totNeed > 0 ? (actualTotalBought / totNeed) : 1;
        });

        let nationSatSum = 0;
        const nationShortageSet = new Set();
        cityBaskets.forEach(({ city, popScale, basket }) => {
          let metSum = 0;
          let citySpend = 0;
          let shortages = [];
          basket.forEach(item => {
            const m = n.market[item.id];
            const ratio = fillRatios[item.id] !== undefined ? fillRatios[item.id] : 1;
            const boughtPerSec = item.q * ratio;
            metSum += ratio;
            if (ratio < 0.72) {
              nationShortageSet.add(item.id);
              if (shortages.length < 4) shortages.push(GOODS_MAP[item.id].name);
            }
            citySpend += boughtPerSec * m.price;
          });

          city.satisfaction = metSum / basket.length;
          city.shortages = shortages;
          nationSatSum += city.satisfaction;
          const cityServiceVa = citySpend * (0.60 + 0.55 * city.satisfaction) + popScale * (n.era * 16);
          city.gdp = cityServiceVa * 12;
          city.perCapita = city.gdp / (city.pop / 1000);
          gdpSrv += cityServiceVa;
        });
        n.avgSatisfaction = n.cities.length ? (nationSatSum / n.cities.length) : 0.75;
        n.shortageGoods = nationShortageSet;
        // 国内基础铸币与商业税收（维持基础货币流动性，防止小国长期锁死 0 金）
        n.gold += (gdpSrv * 0.045 + n.cities.length * 4.5) * dt;

        // 4. 更新集群仓库库存水位
        n.warehouses.forEach(w => {
          let sum = 0;
          w.trackedGoods.forEach(gid => { sum += (n.market[gid] ? n.market[gid].stock : 0); });
          w.totalStock = Math.min(w.capacity, sum * 0.45);
        });

        // 5. 维多利亚 3 有界价格结算（±60%）
        GOODS.forEach(g => {
          const m = n.market[g.id];
          const fill = m.stock / m.cap;
          const stockSupplyAdj = fill > 0.55 ? (fill - 0.55) * 4.0 : 0;
          const stockDemandAdj = fill < 0.25 ? (0.25 - fill) * 5.2 : 0;
          const effS = m.supply + stockSupplyAdj + m.imports * 0.12;
          const effD = m.demand + stockDemandAdj + m.exports * 0.10;

          const imbalance = clamp((effD - effS) / Math.max(effD, effS, 0.25), -1, 1);
          const targetPct = imbalance * SPREAD;
          m.pctDelta = m.pctDelta * 0.72 + targetPct * 0.28;
          m.price = Math.round(g.basePrice * (1 + m.pctDelta) * 10) / 10;
        });

        n.gdpTrade *= 0.90;
        n.gdpPrimary = gdpPri * 12;
        n.gdpSecondary = gdpSec * 12;
        n.gdpService = gdpSrv * 12;
        n.gdp = n.gdpPrimary + n.gdpSecondary + n.gdpService + n.gdpTrade;
        n.perCapitaGdp = n.gdp / (n.totalPop / 1000);
        if (n.gdpHistory.length > 48) n.gdpHistory.shift();
        n.gdpHistory.push(Math.round(n.gdp));
      });
    }

    _dispatchSeaTrade() {
      const GOODS = window.TradeAssets.GOODS;
      if (this.ships.length >= 64) return;

      // 统计在途运量，防止同一商品扎堆重复发船造成牛鞭效应
      const inTransit = this.nations.map(() => ({}));
      for (let sIdx = 0; sIdx < this.ships.length; sIdx++) {
        const sh = this.ships[sIdx];
        inTransit[sh.dstIdx][sh.goodId] = (inTransit[sh.dstIdx][sh.goodId] || 0) + sh.qty;
      }

      const candidates = [];
      for (let i = 0; i < this.nations.length; i++) {
        const src = this.nations[i];
        for (let j = 0; j < this.nations.length; j++) {
          if (i === j) continue;
          const dst = this.nations[j];
          if (dst.gold < 300) continue;

          for (let k = 0; k < GOODS.length; k++) {
            const g = GOODS[k];
            const srcM = src.market[g.id];
            const dstM = dst.market[g.id];
            if (srcM.policy === 'ban_export') continue;

            const alreadyComing = inTransit[j][g.id] || 0;
            const isShortage = (dst.shortageGoods && dst.shortageGoods.has(g.id)) || (dstM.demand > dstM.prodRate * 1.15 && dstM.stock < 20);
            const effDstStock = dstM.stock + alreadyComing;

            // 轨道1：富裕/高科国民生紧缺主动扫货（只要卖方有可出口库存且买方真缺货+有黄金，优先调度采购低价民生品！）
            const isRichProcurement = isShortage && dst.gold >= 1000 && srcM.stock >= 10 && effDstStock < Math.max(45, dstM.demand * 12) && srcM.stock > dstM.stock * 1.15;

            const importTariffRate = dstM.policy === 'tariff_high' ? 0.25 : (dstM.policy === 'tariff_low' ? 0.10 : 0);
            const exportTariffRate = srcM.policy === 'tariff_high' ? 0.20 : (srcM.policy === 'tariff_low' ? 0.10 : 0);
            const freightPerUnit = g.basePrice * 0.04;
            const netMargin = dstM.price * (1 - importTariffRate) - srcM.price * (1 + exportTariffRate) - freightPerUnit;
            const relMargin = netMargin / Math.max(10, g.basePrice);

            if (isRichProcurement && srcM.price <= dstM.price * 1.18) {
              // 民生紧缺高优加权：高科有钱时立刻拿高价顺差去扫货买低价布/木板/面包/钢材
              const urgency = 1.6 + (1 - (dst.avgSatisfaction || 0.7)) * 2.5 + Math.max(0, relMargin);
              candidates.push({
                srcIdx: i, dstIdx: j, goodId: g.id,
                margin: Math.max(netMargin, g.basePrice * 0.04),
                score: urgency * 120 * Math.min(1.5, srcM.stock / 35),
                importTariffRate, exportTariffRate, freightPerUnit, isProcurement: true
              });
            } else if (srcM.stock >= 18 && relMargin > 0.035 && effDstStock < dstM.cap * 0.65) {
              // 轨道2：常规比较优势套利（按相对利润率排序，避免高单价芯片/飞机把便宜民生品挤出船位！）
              candidates.push({
                srcIdx: i, dstIdx: j, goodId: g.id,
                margin: netMargin,
                score: relMargin * 100 * Math.min(1.8, srcM.stock / 40),
                importTariffRate, exportTariffRate, freightPerUnit, isProcurement: false
              });
            }
          }
        }
      }

      candidates.sort((a, b) => b.score - a.score);
      const usedPairGood = new Set();
      const budgetLeft = this.nations.map(n => Math.max(0, n.gold * 0.28));
      let launched = 0;
      for (let idx = 0; idx < candidates.length && launched < 8 && this.ships.length < 64; idx++) {
        const c = candidates[idx];
        const pairKey = `${c.dstIdx}_${c.goodId}`;
        if (usedPairGood.has(pairKey)) continue;
        const src = this.nations[c.srcIdx];
        const dst = this.nations[c.dstIdx];
        const tier = (this.getBestSeaTier(src) === 'steelship' || this.getBestSeaTier(dst) === 'steelship') ? 'steelship' : 'sail';
        const cap = TRANSPORT_TIERS[tier].cap;
        const unitPrice = Math.max(8, dst.market[c.goodId].price);
        const maxQtyByGold = Math.floor(budgetLeft[c.dstIdx] / unitPrice);
        const maxExportFrac = c.isProcurement ? 0.45 : 0.35;
        const qty = Math.min(cap, maxQtyByGold, Math.floor(src.market[c.goodId].stock * maxExportFrac));
        if (qty < 4) continue;

        usedPairGood.add(pairKey);
        budgetLeft[c.dstIdx] = Math.max(0, budgetLeft[c.dstIdx] - qty * unitPrice);
        launched++;
        src.market[c.goodId].stock -= qty;
        src.market[c.goodId].exports += qty;

        const p0 = { x: src.port.waterX, y: src.port.waterY };
        const p1 = { x: dst.port.waterX, y: dst.port.waterY };
        const midX = (p0.x + p1.x) * 0.5, midY = (p0.y + p1.y) * 0.5;
        const center = this.terrain.worldSize * 0.5;
        const pc = {
          x: midX * 0.65 + center * 0.35 + (c.srcIdx - c.dstIdx) * 110,
          y: midY * 0.65 + center * 0.35 + (c.dstIdx - c.srcIdx) * 90
        };
        const arcLen = Math.hypot(p1.x - p0.x, p1.y - p0.y) * 1.12;

        this.ships.push({
          srcIdx: c.srcIdx, dstIdx: c.dstIdx, goodId: c.goodId, qty, tier,
          importTariffRate: c.importTariffRate,
          exportTariffRate: c.exportTariffRate,
          buyCost: qty * src.market[c.goodId].price,
          freightCost: qty * c.freightPerUnit,
          p0, pc, p1, arcLen, progress: 0, x: p0.x, y: p0.y, angle: 0
        });
      }
    }

    rebuildEconomicGrid() {
      const dim = this.gridDim;
      const ws = this.terrain.worldSize;
      this.gdpGrid.fill(0); this.popGrid.fill(0);
      this.primaryGrid.fill(0); this.secondaryGrid.fill(0); this.serviceGrid.fill(0);

      const splat = (wx, wy, radiusCells, gdpVal, popVal, type) => {
        const cx = Math.floor(wx / ws * dim);
        const cy = Math.floor(wy / ws * dim);
        const r = Math.max(1, radiusCells);
        let wSum = 0;
        for (let dy = -r; dy <= r; dy++) {
          const gy = cy + dy;
          if (gy < 0 || gy >= dim) continue;
          for (let dx = -r; dx <= r; dx++) {
            const gx = cx + dx;
            if (gx < 0 || gx >= dim) continue;
            const d2 = dx * dx + dy * dy;
            if (d2 <= r * r) wSum += (1 - Math.sqrt(d2) / (r + 0.5));
          }
        }
        if (wSum <= 0) return;
        for (let dy = -r; dy <= r; dy++) {
          const gy = cy + dy;
          if (gy < 0 || gy >= dim) continue;
          for (let dx = -r; dx <= r; dx++) {
            const gx = cx + dx;
            if (gx < 0 || gx >= dim) continue;
            const d2 = dx * dx + dy * dy;
            if (d2 <= r * r) {
              const w = (1 - Math.sqrt(d2) / (r + 0.5)) / wSum;
              const idx = gy * dim + gx;
              const dg = gdpVal * w;
              this.gdpGrid[idx] += dg;
              this.popGrid[idx] += popVal * w;
              if (type === 'pri') this.primaryGrid[idx] += dg;
              else if (type === 'sec') this.secondaryGrid[idx] += dg;
              else this.serviceGrid[idx] += dg;
            }
          }
        }
      };

      const GOODS_MAP = window.TradeAssets.GOODS_MAP;
      this.nations.forEach(n => {
        n.factories.forEach(f => {
          const g = GOODS_MAP[f.goodId];
          // 现代自动化流水线运维人数少，避免圈选工业园时人均GDP被虚增人口拉低
          const workerPop = f.zone === 'modern_park' ? 45 : 90;
          splat(f.x, f.y, 3, f.valueAdded * 12, workerPop, g.tier === 'raw' ? 'pri' : 'sec');
        });
        n.cities.forEach(c => splat(c.x, c.y, 6, c.gdp, c.pop, 'srv'));
        Object.values(n.resourceTowns || {}).forEach(t => {
          splat(t.x, t.y, 4, n.gdpPrimary * 0.08, t.pop || 4200, 'pri');
        });
        splat(n.port.x, n.port.y, 5, n.gdpTrade, 900, 'srv');
      });

      const W1 = dim + 1;
      let maxG = 1, maxPC = 1;
      for (let y = 0; y < dim; y++) {
        const rowOff = y * dim, preOff = y * W1;
        this.gdpRowPrefix[preOff] = 0; this.popRowPrefix[preOff] = 0;
        this.priRowPrefix[preOff] = 0; this.secRowPrefix[preOff] = 0; this.srvRowPrefix[preOff] = 0;
        for (let x = 0; x < dim; x++) {
          const g = this.gdpGrid[rowOff + x], p = this.popGrid[rowOff + x];
          if (g > maxG) maxG = g;
          if (p > 10 && (g / (p / 1000)) > maxPC) maxPC = g / (p / 1000);
          this.gdpRowPrefix[preOff + x + 1] = this.gdpRowPrefix[preOff + x] + g;
          this.popRowPrefix[preOff + x + 1] = this.popRowPrefix[preOff + x] + p;
          this.priRowPrefix[preOff + x + 1] = this.priRowPrefix[preOff + x] + this.primaryGrid[rowOff + x];
          this.secRowPrefix[preOff + x + 1] = this.secRowPrefix[preOff + x] + this.secondaryGrid[rowOff + x];
          this.srvRowPrefix[preOff + x + 1] = this.srvRowPrefix[preOff + x] + this.serviceGrid[rowOff + x];
        }
      }
      this.maxCellGdp = maxG;
      this.maxCellPerCapita = maxPC;
    }

    queryPolygonRegion(worldPts) {
      const t0 = performance.now();
      if (!worldPts || worldPts.length < 3) {
        return { gdp: 0, pop: 0, perCapita: 0, primaryGdp: 0, secondaryGdp: 0, serviceGdp: 0, cells: 0, queryMs: 0 };
      }
      const dim = this.gridDim, ws = this.terrain.worldSize, W1 = dim + 1;
      const pts = worldPts.map(p => ({ x: clamp(p.x / ws * dim, 0, dim - 1), y: clamp(p.y / ws * dim, 0, dim - 1) }));
      let minY = dim - 1, maxY = 0;
      for (let i = 0; i < pts.length; i++) {
        if (pts[i].y < minY) minY = pts[i].y;
        if (pts[i].y > maxY) maxY = pts[i].y;
      }
      const y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(dim - 1, Math.ceil(maxY));
      let gdp = 0, pop = 0, pri = 0, sec = 0, srv = 0, cells = 0;
      const nodes = [];

      for (let y = y0; y <= y1; y++) {
        nodes.length = 0;
        const scanY = y + 0.5;
        let j = pts.length - 1;
        for (let i = 0; i < pts.length; i++) {
          const pi = pts[i], pj = pts[j];
          if ((pi.y < scanY && pj.y >= scanY) || (pj.y < scanY && pi.y >= scanY)) {
            nodes.push(pi.x + (scanY - pi.y) / (pj.y - pi.y) * (pj.x - pi.x));
          }
          j = i;
        }
        nodes.sort((a, b) => a - b);
        const preOff = y * W1;
        for (let k = 0; k + 1 < nodes.length; k += 2) {
          const xL = Math.max(0, Math.floor(nodes[k]));
          const xR = Math.min(dim, Math.ceil(nodes[k + 1]));
          if (xR <= xL) continue;
          cells += (xR - xL);
          gdp += this.gdpRowPrefix[preOff + xR] - this.gdpRowPrefix[preOff + xL];
          pop += this.popRowPrefix[preOff + xR] - this.popRowPrefix[preOff + xL];
          pri += this.priRowPrefix[preOff + xR] - this.priRowPrefix[preOff + xL];
          sec += this.secRowPrefix[preOff + xR] - this.secRowPrefix[preOff + xL];
          srv += this.srvRowPrefix[preOff + xR] - this.srvRowPrefix[preOff + xL];
        }
      }
      const perCapita = pop > 10 ? (gdp / (pop / 1000)) : 0;
      return { gdp, pop, perCapita, primaryGdp: pri, secondaryGdp: sec, serviceGdp: srv, cells, queryMs: performance.now() - t0 };
    }
  }

  window.TradeEconomyEngine = TradeEconomyEngine;
  window.TRANSPORT_TIERS = TRANSPORT_TIERS;
})();
