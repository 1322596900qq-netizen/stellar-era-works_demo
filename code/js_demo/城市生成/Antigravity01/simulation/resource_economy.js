/**
 * @file simulation/resource_economy.js
 * @description 《星纪工厂 Antigravity01》资源经济、一/二级仓库、粮仓、农田人口耦合、资源小镇升级与手工生产线引擎。
 *
 * 核心设计（所有数值均来自 `config/economy_config.js`，彻底解耦）：
 * 1. 杜绝无限免费工厂：开局只有有限初始库存，后续建材与粮食全部依赖一级资源点采集 → 仓库缓存 → 运抵城内 → 工坊加工。
 * 2. 一级资源点仓库（木材/石矿/原油/农田）+ 二级城市综合仓库 + 粮仓（防粮食产出浪费、支撑人口持续增长）。
 * 3. 人口 ↔ 农田耦合：人口上限受农田+粮仓供粮能力约束；缺粮时自动拉高农田/磨坊/粮仓扩建优先级。
 * 4. 资源小镇内生动力：资源储量无限，但小镇建设越大（Lv.1→Lv.5）+ 工人越多 → 采集生产速率成倍提升；
 *    当城市紧缺某一级资源时，需求信号会自动抬升对应资源小镇的板块建设权重，引导市民修路发展资源小镇！
 * 5. 手工生产线与手搓载具：点亮科技（如 e1_cloth 马车）后，必须先以蓝图建成实体作坊建筑，再由市民上岗手搓马车/卡车/私家车/机车/船只，
 *    严禁任何建筑或载具凭空瞬间出现！
 * @version 10.0.0
 */
(function (global) {
  'use strict';

  class ResourceEconomyEngine {
    constructor(field) {
      this.field = field;
      this.cfg = global.STELLAR_ECONOMY_CONFIG || {};
      this.cityStock = {};
      this.craftedFleet = {};
      this.monthlyProd = {};
      this.monthlyCons = {};
      this.totalExtracted = {};
      this.totalCrafted = {};
      this.resourceTowns = new Map(); // hubIdx -> town state + Tier-1 warehouse
      this.workshops = [];            // 实体工坊/手工产线/粮仓/二级仓库（planned -> constructing -> built）
      this._wsSeq = 1;
      this.population = 180;
      this.foodCapPop = 260;
      this.foodReserveMonths = 6.0;
      this.needsMoreFarmland = false;
      this.farmUnits = 2;
      this.demandUrgency = {};        // resId -> 0..1 紧缺度（用于驱动资源小镇建设倾斜）
      this.stats = {
        builtWorkshops: 0,
        constructingWorkshops: 0,
        plannedWorkshops: 0,
        totalJobs: 0,
        filledJobs: 0,
        schoolResearchBonus: 0,
        granaryCap: 420,
        granaryUsed: 0,
        warehouseT2Cap: 320,
        tier1TotalStored: 0,
        tier1TotalCap: 0,
      };
      this._lastTownRoadScanMonth = -10;
      this.reset();
    }

    reset() {
      const initStock = this.cfg.INITIAL_STOCK || {};
      const initFleet = this.cfg.INITIAL_FLEET || {};
      const resMap = this.cfg.RESOURCES || {};
      this.cityStock = {};
      this.monthlyProd = {};
      this.monthlyCons = {};
      this.totalExtracted = {};
      this.totalCrafted = {};
      this.demandUrgency = {};
      for (const k of Object.keys(resMap)) {
        if (resMap[k].storage === 'fleet') continue;
        this.cityStock[k] = Number(initStock[k] || 0);
        this.monthlyProd[k] = 0;
        this.monthlyCons[k] = 0;
        this.totalExtracted[k] = 0;
        this.totalCrafted[k] = 0;
        this.demandUrgency[k] = 0;
      }
      this.craftedFleet = {
        horse_cart: Number(initFleet.horse_cart || 0),
        truck: Number(initFleet.truck || 0),
        car: Number(initFleet.car || 0),
        locomotive: Number(initFleet.locomotive || 0),
        ship: Number(initFleet.ship || 0),
      };
      this.resourceTowns.clear();
      this.workshops = [];
      this._wsSeq = 1;
      this.population = (this.cfg.POPULATION_FOOD_CONFIG && this.cfg.POPULATION_FOOD_CONFIG.minStarterPop) || 140;
      this.foodCapPop = 260;
      this.foodReserveMonths = 6.0;
      this.needsMoreFarmland = false;
      this.farmUnits = 2;
      this._lastTownRoadScanMonth = -10;
      this._recalcCapacities(null);
    }

    /** 推断资源小镇主资源类型 */
    _inferTownKind(hub) {
      const lbl = String((hub && hub.label) || '');
      const role = String((hub && hub.role) || '');
      if (lbl.includes('油') || role === 'oil') return 'oil';
      if (lbl.includes('林') || lbl.includes('木') || role === 'forestry') return 'forestry';
      if (lbl.includes('矿') || lbl.includes('石') || lbl.includes('铁') || role === 'mining') return 'mining';
      if (lbl.includes('重工') || lbl.includes('冶炼') || role === 'industry' || role === 'heavy') return 'heavy';
      return 'mixed';
    }

    /** 获取二级城市仓库单项容量（固体建材 / 液体） */
    getCityResourceCap(resId, tech) {
      const wc = this.cfg.WAREHOUSE_CONFIG || {};
      const resMeta = (this.cfg.RESOURCES || {})[resId];
      if (!resMeta) return 500;
      if (resMeta.storage === 'grain') return this.stats.granaryCap;

      let mult = 1.0;
      if (tech && tech.hasUnlocked('e2_storage2')) mult = wc.tier2Storage2Mult || 3.4;
      else if (tech && tech.hasUnlocked('e1_storage1')) mult = wc.tier2Storage1Mult || 1.8;

      let extra = 0;
      for (const w of this.workshops) {
        if (w.state === 'built' && w.warehouseCapacityAdd) extra += w.warehouseCapacityAdd;
      }
      return Math.round((wc.tier2BaseCapacity || 320) * mult + extra);
    }

    /** 重新计算粮仓、二级仓、就业与科研加成 */
    _recalcCapacities(tech) {
      const wc = this.cfg.WAREHOUSE_CONFIG || {};
      let granaryCap = wc.granaryBaseCapacity || 420;
      if (tech && tech.hasUnlocked('e1_storage1')) granaryCap += (wc.granaryStorage1Bonus || 680);
      if (tech && tech.hasUnlocked('e1_plow')) granaryCap += (wc.granaryPlowBonus || 700);
      if (tech && tech.hasUnlocked('e2_storage2')) granaryCap += (wc.granaryStorage2Bonus || 1800);

      let builtWs = 0, constructingWs = 0, plannedWs = 0;
      let totalJobs = 0, schoolBonus = 0, extraT2 = 0;
      for (const w of this.workshops) {
        if (w.state === 'built') {
          builtWs++;
          totalJobs += (w.jobs || 0);
          if (w.granaryCapacityAdd) granaryCap += w.granaryCapacityAdd;
          if (w.warehouseCapacityAdd) extraT2 += w.warehouseCapacityAdd;
          if (w.researchBonusPerMonth) schoolBonus += w.researchBonusPerMonth;
        } else if (w.state === 'constructing') {
          constructingWs++;
        } else {
          plannedWs++;
        }
      }
      // 资源小镇在岗工人也计入总岗位
      for (const t of this.resourceTowns.values()) {
        if (t.unlocked) totalJobs += (t.workersAssigned || 0);
      }

      let t2Mult = 1.0;
      if (tech && tech.hasUnlocked('e2_storage2')) t2Mult = wc.tier2Storage2Mult || 3.4;
      else if (tech && tech.hasUnlocked('e1_storage1')) t2Mult = wc.tier2Storage1Mult || 1.8;
      const t2Cap = Math.round((wc.tier2BaseCapacity || 320) * t2Mult + extraT2);

      let t1Stored = 0, t1Cap = 0;
      for (const t of this.resourceTowns.values()) {
        t1Cap += t.warehouseCap;
        for (const v of Object.values(t.localStock)) t1Stored += v;
      }

      this.stats.builtWorkshops = builtWs;
      this.stats.constructingWorkshops = constructingWs;
      this.stats.plannedWorkshops = plannedWs;
      this.stats.totalWorkshops = this.workshops.length;
      this.stats.totalJobs = totalJobs;
      this.stats.workshopJobs = totalJobs;
      this.stats.filledJobs = Math.min(totalJobs, Math.round(this.population * 0.62));
      this.stats.schoolResearchBonus = schoolBonus;
      this.stats.granaryCap = Math.round(granaryCap);
      this.stats.granaryUsed = Math.round((this.cityStock.grain || 0) + (this.cityStock.food || 0));
      this.stats.warehouseT2Cap = t2Cap;
      this.stats.tier1TotalStored = Math.round(t1Stored);
      this.stats.tier1TotalCap = Math.round(t1Cap);
    }

    getStockCap(resId, tech) {
      return this.getCityResourceCap(resId, tech);
    }

    /** 向城市仓库/粮仓存入物资（严格尊重容量上限，避免无限膨胀） */
    addCityStock(resId, amount, tech) {
      if (!amount || amount <= 0) return 0;
      const meta = (this.cfg.RESOURCES || {})[resId];
      if (!meta) return 0;
      if (meta.storage === 'fleet') {
        this.craftedFleet[resId] = (this.craftedFleet[resId] || 0) + amount;
        this.totalCrafted[resId] = (this.totalCrafted[resId] || 0) + amount;
        return amount;
      }
      let added = amount;
      if (meta.storage === 'grain') {
        const used = (this.cityStock.grain || 0) + (this.cityStock.food || 0);
        const space = Math.max(0, this.stats.granaryCap - used);
        added = Math.min(amount, space);
      } else {
        const cap = this.getCityResourceCap(resId, tech);
        const cur = this.cityStock[resId] || 0;
        added = Math.min(amount, Math.max(0, cap - cur));
      }
      if (added > 0) {
        this.cityStock[resId] = (this.cityStock[resId] || 0) + added;
        this.monthlyProd[resId] = (this.monthlyProd[resId] || 0) + added;
      }
      return added;
    }

    /** 检查是否拥有完整配料 */
    hasMaterials(costMap) {
      if (!costMap) return true;
      for (const [k, v] of Object.entries(costMap)) {
        if ((this.cityStock[k] || 0) < v - 1e-6) return false;
      }
      return true;
    }

    /** 扣除真实物资（返回是否成功） */
    consumeMaterials(costMap) {
      if (!this.hasMaterials(costMap)) return false;
      for (const [k, v] of Object.entries(costMap)) {
        this.cityStock[k] = Math.max(0, (this.cityStock[k] || 0) - v);
        this.monthlyCons[k] = (this.monthlyCons[k] || 0) + v;
      }
      return true;
    }

    /** 退回物资（工地取消时归还仓库，绝不凭空消失） */
    refundMaterials(costMap, tech) {
      if (!costMap) return;
      for (const [k, v] of Object.entries(costMap)) {
        this.addCityStock(k, v, tech);
      }
    }

    /** 计算当前待建/未满编关键工坊与载具产线急需保留的最低原料安全垫，防止修路在月内把原料抽空饿死手搓产线！ */
    _getWorkshopReserveMap() {
      const res = {};
      for (let i = 0; i < this.workshops.length; i++) {
        const w = this.workshops[i];
        if (!w) continue;
        if (w.state === 'planned' && w.buildCost) {
          for (const [k, v] of Object.entries(w.buildCost)) {
            res[k] = Math.max(res[k] || 0, Math.min(24, v));
          }
        } else if (w.state === 'built' && w.inputs) {
          // 关键基础建材工坊 & 未达上限的手搓载具厂保留小额原料安全垫
          const needVeh = Boolean(w.fleetKey && w.fleetCap && (this.craftedFleet[w.fleetKey] || 0) < Math.min(w.fleetCap, w.fleetKey === 'car' ? 120 : 12));
          const isCoreMat = (w.defId === 'ws_sawmill' || w.defId === 'ws_brick_kiln' || w.defId === 'ws_steel_mill' || w.defId === 'ws_cement_plant' || w.defId === 'ws_asphalt_refinery');
          if (needVeh || isCoreMat) {
            for (const [k, v] of Object.entries(w.inputs)) {
              res[k] = Math.max(res[k] || 0, Math.min(18, v * 3));
            }
          }
        }
      }
      return res;
    }

    /**
     * 施工工地扣料统一接口：读取 `config/economy_config.js` 的 CONSTRUCTION_COSTS，
     * 返回 `{ ok, consumed, missing, durationSec }`。
     */
    reserveConstructionCost(costKey) {
      const table = this.cfg.CONSTRUCTION_COSTS || {};
      const entry = table[costKey] || table.medieval_minor || { costs: { wood: 1.5 }, durationSec: 2.2 };
      const reserve = (costKey === 'medieval_wall' || costKey === 'highway_seg' || costKey === 'rail_seg')
        ? {} : this._getWorkshopReserveMap();
      const canSpend = (costMap) => {
        if (!costMap) return true;
        for (const [k, v] of Object.entries(costMap)) {
          const floor = reserve[k] || 0;
          if ((this.cityStock[k] || 0) - v < floor - 1e-6) return false;
        }
        return true;
      };
      if (canSpend(entry.costs)) {
        this.consumeMaterials(entry.costs);
        return { ok: true, consumed: { ...entry.costs }, missing: null, durationSec: entry.durationSec || 2.2 };
      }
      if (entry.fallback && canSpend(entry.fallback)) {
        this.consumeMaterials(entry.fallback);
        return { ok: true, consumed: { ...entry.fallback }, missing: null, durationSec: (entry.durationSec || 2.2) * 1.15 };
      }
      // 找出缺口最大的物资用于抬升对应资源小镇需求权重
      let missing = null;
      let maxDef = -1;
      for (const [k, v] of Object.entries(entry.costs)) {
        const def = v + (reserve[k] || 0) - (this.cityStock[k] || 0);
        if (def > maxDef) { maxDef = def; missing = k; }
      }
      return { ok: false, consumed: null, missing, durationSec: entry.durationSec || 2.2 };
    }

    /**
     * 同步地图上全部一级资源小镇（绑定 Tier-1 本地仓库、等级 Lv.1~5 与产出速率倍率）
     */
    syncResourceTowns(sim) {
      const hubs = (this.field && this.field.hubs) || [];
      const tech = sim && sim.tech;
      const wc = this.cfg.WAREHOUSE_CONFIG || {};
      const tgc = this.cfg.TOWN_GROWTH_CONFIG || {};
      const levels = tgc.levels || [{ level: 1, name: 'Lv.1', minRoadSegs: 0, rateMult: 1, maxWorkers: 12 }];

      for (let hi = 1; hi < hubs.length; hi++) {
        const h = hubs[hi];
        if (!h || h.role === 'industrial_zone') continue;
        let t = this.resourceTowns.get(hi);
        if (!t) {
          const kind = this._inferTownKind(h);
          t = {
            hubIdx: hi,
            x: h.x,
            y: h.y,
            label: h.label || `资源镇#${hi}`,
            era: h.era || 'medieval_near',
            kind,
            level: 1,
            levelName: levels[0].name,
            rateMult: levels[0].rateMult,
            builtRoadSegs: 0,
            workersAssigned: 6,
            maxWorkers: levels[0].maxWorkers,
            unlocked: false,
            warehouseBuilt: false,
            warehouseCap: wc.tier1BaseCapacity || 240,
            localStock: { wood: 0, stone: 0, ore: 0, coal: 0, oil: 0, grain: 0 },
            monthlyOutput: {},
            demandWeight: 0.4,
          };
          // 初始营地给少量已开采堆料，确保开局第一趟就能从一级资源点拉回原木/石料
          if (h.era !== 'modern_far') {
            if (kind === 'forestry') t.localStock.wood = 24;
            else if (kind === 'mining') { t.localStock.stone = 20; t.localStock.ore = 8; }
            else if (kind === 'mixed') { t.localStock.grain = 24; t.localStock.wood = 12; }
          }
          this.resourceTowns.set(hi, t);
        }

        // 科技解锁判定（完全由科技驱动，不看 T 时代！远郊 modern_far 资源镇需跨入现代或对应工业科技）
        let techUnlocked = false;
        const isFar = (t.era === 'modern_far');
        if (t.kind === 'forestry') {
          techUnlocked = Boolean(!tech || (isFar ? tech.hasUnlocked('e1_regime') : tech.hasUnlocked('e1_stone_tool')));
        } else if (t.kind === 'mining') {
          techUnlocked = Boolean(tech && (isFar ? tech.hasUnlocked('e2_steel') : tech.hasUnlocked('e1_stone_tool')));
        } else if (t.kind === 'oil') {
          techUnlocked = Boolean(tech && tech.hasUnlocked('e3_oil'));
        } else if (t.kind === 'heavy') {
          techUnlocked = Boolean(tech && tech.hasUnlocked('e2_steel'));
        } else {
          // mixed / 农贸村
          techUnlocked = Boolean(!tech || (isFar ? tech.hasUnlocked('e1_regime') : tech.hasUnlocked('e1_berry')));
        }

        // 近郊中世纪村庄开局即可徒步采掘（修通十字路与升级 Lv.2~Lv.5 可大幅提速）；远郊小镇解锁科技后即开矿
        t.unlocked = techUnlocked;
        t.warehouseBuilt = Boolean(tech && tech.hasUnlocked('e1_storage1') && t.unlocked);

        // 刷新本地仓库容量（小镇等级越高 + 存储科技越高 → 一级仓容越大）
        let capMult = 1.0;
        if (tech && tech.hasUnlocked('e2_storage2')) capMult = wc.tier1Storage2Mult || 2.6;
        else if (tech && tech.hasUnlocked('e1_storage1')) capMult = wc.tier1Storage1Mult || 1.5;
        t.warehouseCap = Math.round(((wc.tier1BaseCapacity || 240) + (t.level - 1) * (wc.tier1LevelBonus || 160)) * capMult);
      }

      // 每 3 个模拟月重算一次各资源小镇周边 720m 已建道路数 → 驱动 Lv.1~Lv.5 升级！
      const nowM = (sim && sim.totalMonths) || 0;
      if (sim && (nowM - this._lastTownRoadScanMonth >= 3 || sim._fastOneShot)) {
        this._lastTownRoadScanMonth = nowM;
        for (const t of this.resourceTowns.values()) t.builtRoadSegs = 0;
        const segs = sim.plannedSegments || [];
        const R2 = 720 * 720;
        const townList = Array.from(this.resourceTowns.values());
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i];
          if (!s || s.state !== 'built' || !s.a || !s.b) continue;
          const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
          for (let j = 0; j < townList.length; j++) {
            const t = townList[j];
            const dx = mx - t.x, dy = my - t.y;
            if (dx * dx + dy * dy <= R2) { t.builtRoadSegs++; break; }
          }
        }
        // 也统计跨入现代后归档保留在中世纪历史路网中的近郊资源镇道路
        const arch = sim.medievalRoadsArchive || [];
        for (let i = 0; i < arch.length; i++) {
          const r = arch[i];
          if (!r || !r.pts || r.pts.length < 2) continue;
          const p0 = r.pts[0];
          for (let j = 0; j < townList.length; j++) {
            const t = townList[j];
            const dx = p0.x - t.x, dy = p0.y - t.y;
            if (dx * dx + dy * dy <= R2) { t.builtRoadSegs += Math.max(1, r.pts.length - 1); break; }
          }
        }
        for (const t of townList) {
          let chosen = levels[0];
          for (const lv of levels) {
            if (t.builtRoadSegs >= lv.minRoadSegs) chosen = lv;
          }
          t.level = chosen.level;
          t.levelName = chosen.name;
          t.rateMult = chosen.rateMult;
          t.maxWorkers = chosen.maxWorkers;
          // 小镇工人随着总人口与小镇规模自然增长
          const desiredWorkers = Math.min(t.maxWorkers, Math.max(6, Math.round(6 + t.builtRoadSegs * 0.9)));
          t.workersAssigned = Math.min(desiredWorkers, Math.max(6, Math.round(this.population * 0.14)));
        }
      }
    }

    /**
     * 为已解锁科技规划实体工坊 / 手工生产线 / 粮仓 / 二级仓库蓝图（绝不凭空瞬间出现！）
     * 建筑落位于主城/副中心周边非禁建平地（避开玩家预留空工业区内部）。
     */
    _syncWorkshopBlueprints(sim) {
      const tech = sim && sim.tech;
      if (!tech) return;
      const eraKey = tech.getCurrentEraKey();
      const defs = this.cfg.WORKSHOPS || [];
      const hub0 = (this.field && this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const tm = this.field && this.field.terrain;
      const bf = tm && tm.bayField && tm.bayField.active ? tm.bayField : null;
      const pf = sim && sim.playerFactory;

      // Gemini02 探索版规范：取消将零散科技/工坊建筑拆散到城市中，100% 集中放置在玩家规划的二级工业区（playerFactory 橘色区域）内部！
      const computeFactorySlot = (slotIdx) => {
        const cols = 4;
        const rows = 4;
        const col = slotIdx % cols;
        const row = Math.floor(slotIdx / cols) % rows;
        const fx = (pf && pf.halfW) ? pf.halfW : 110;
        const fy = (pf && pf.halfH) ? pf.halfH : 75;
        const lx = -fx * 0.68 + (cols > 1 ? (col / (cols - 1)) * (fx * 1.36) : 0);
        const ly = -fy * 0.64 + (rows > 1 ? (row / (rows - 1)) * (fy * 1.28) : 0);
        if (pf && pf._localToWorld) {
          const wp = pf._localToWorld(lx, ly);
          return { x: Math.round(wp.x), y: Math.round(wp.y), localLx: lx, localLy: ly, slotIdx };
        }
        const cx = (pf && pf.cx) || hub0.x;
        const cy = (pf && pf.cy) || (hub0.y + 420);
        return { x: Math.round(cx + lx), y: Math.round(cy + ly), localLx: lx, localLy: ly, slotIdx };
      };
      // 同步所有已有工坊锚定在当前玩家工业区内部（兼容工业区扩张与 T06 外迁）
      for (let wi = 0; wi < this.workshops.length; wi++) {
        const w = this.workshops[wi];
        const pt = computeFactorySlot(w.slotIdx !== undefined ? w.slotIdx : wi);
        w.x = pt.x; w.y = pt.y; w.localLx = pt.localLx; w.localLy = pt.localLy; w.slotIdx = pt.slotIdx;
        w.inPlayerFactory = true;
      }
      const pickSpot = (idx) => computeFactorySlot(Math.max(0, idx - 1));

      for (const def of defs) {
        if (!tech.hasUnlocked(def.requiredTech)) continue;
        // 造船坞仅在海港地形规划
        if (def.id === 'ws_shipyard' && sim && sim.maritimeNet && !sim.maritimeNet.isHarborCity()) continue;

        let targetCnt = (def.targetCountByEra && def.targetCountByEra[eraKey]) || 1;
        // 缺粮时自动额外扩建磨坊与粮仓
        if (this.needsMoreFarmland && (def.id === 'ws_bakery' || def.id === 'ws_granary')) {
          targetCnt += 1;
        }
        const existing = this.workshops.filter((w) => w.defId === def.id);
        if (existing.length >= targetCnt) continue;
        // 同类工坊同时最多只挂 1 个未建成蓝图，避免一口气刷出一排空框
        if (existing.some((w) => w.state !== 'built')) continue;

        const spot = pickSpot(this.workshops.length + 1, def.category);
        const ws = {
          uid: this._wsSeq++,
          defId: def.id,
          name: def.name,
          icon: def.icon,
          category: def.category,
          isManual: Boolean(def.isManual),
          jobs: def.jobs || 8,
          buildCost: { ...(def.buildCost || {}) },
          buildTimeSec: def.buildTimeSec || 5.0,
          inputs: { ...(def.inputs || {}) },
          outputs: { ...(def.outputs || {}) },
          cyclesPerMonth: def.cyclesPerMonth || 0,
          fleetCap: def.fleetCap || 0,
          fleetKey: def.fleetKey || null,
          granaryCapacityAdd: def.granaryCapacityAdd || 0,
          warehouseCapacityAdd: def.warehouseCapacityAdd || 0,
          researchBonusPerMonth: def.researchBonusPerMonth || 0,
          x: spot.x,
          y: spot.y,
          localLx: spot.localLx,
          localLy: spot.localLy,
          slotIdx: spot.slotIdx,
          inPlayerFactory: true,
          state: sim._fastOneShot ? 'built' : 'planned',
          progress: sim._fastOneShot ? 1 : 0,
          craftAccum: 0,
          totalProduced: 0,
          activeEfficiency: 0,
          siteQueued: false,
        };
        this.workshops.push(ws);
      }
    }

    /** 将待建工坊蓝图推送进实体工地系统（与道路一样需要真实扣料 + 施工队到场建造！） */
    enqueueWorkshopBuildSites(sim) {
      if (!sim || !sim.playerFactory || !sim.playerFactory.active) return;
      const pf = sim.playerFactory;
      if (sim._fastOneShot) {
        for (const ws of this.workshops) {
          if (ws.state !== 'built') { ws.state = 'built'; ws.progress = 1; ws.siteQueued = false; }
        }
        return;
      }
      // 最多同时建造 4 座实体工坊/仓库/粮仓；优先建造尚无建成实例的新类工坊（确保马车/炼钢/水泥/沥青/卡车/汽车产线第一时间落地！）
      let activeWsSites = 0;
      for (const st of (pf.activeBuildSites || [])) {
        if (st.isWorkshopSite) activeWsSites++;
      }
      if (activeWsSites >= 4) return;

      const builtByDef = new Map();
      for (const w of this.workshops) {
        if (w.state === 'built') builtByDef.set(w.defId, (builtByDef.get(w.defId) || 0) + 1);
      }
      const candidates = this.workshops
        .filter((ws) => ws.state === 'planned' && !ws.siteQueued)
        .sort((a, b) => {
          const ha = builtByDef.get(a.defId) || 0;
          const hb = builtByDef.get(b.defId) || 0;
          if ((ha === 0) !== (hb === 0)) return ha === 0 ? -1 : 1;
          const pa = a.category === 'vehicle' ? 0 : (a.category === 'material' ? 1 : 2);
          const pb = b.category === 'vehicle' ? 0 : (b.category === 'material' ? 1 : 2);
          return pa - pb;
        });

      for (const ws of candidates) {
        if (activeWsSites >= 4) break;
        // 只有真实仓库具备建造所需材料才扣料开工（绝不凭空免费建造！）
        if (!this.hasMaterials(ws.buildCost)) continue;
        this.consumeMaterials(ws.buildCost);
        ws.state = 'constructing';
        ws.siteQueued = true;
        pf.enqueueWorkshopSite(ws, sim);
        activeWsSites++;
      }
    }

    /** 上游搬运工/马车/卡车从一级资源小镇本地仓库取货（真扣减本地库存！） */
    pickupFromTownWarehouse(hubIdx, maxCargo, sim) {
      const t = this.resourceTowns.get(hubIdx);
      if (!t || !t.unlocked) return null;
      // 优先挑选城市未满仓且最紧缺的一级资源（避免粮仓已满还从混合镇拉原粮而不拉原木/石料！）
      let bestRes = null, bestScore = -1;
      for (const [resId, amt] of Object.entries(t.localStock)) {
        if (amt < 2) continue;
        const curCity = this.cityStock[resId] || 0;
        const capCity = this.getCityResourceCap(resId, sim && sim.tech);
        const fillRatio = curCity / Math.max(1, capCity);
        if (fillRatio > 0.92) continue;
        const scarcity = 1.8 - fillRatio;
        const urg = 0.5 + (this.demandUrgency[resId] || 0);
        const score = Math.min(amt, maxCargo * 2) * scarcity * urg;
        if (score > bestScore) { bestScore = score; bestRes = resId; }
      }
      if (!bestRes) return null;
      const take = Math.min(maxCargo, t.localStock[bestRes]);
      t.localStock[bestRes] = Math.max(0, t.localStock[bestRes] - take);
      return { resId: bestRes, amount: take, townLabel: t.label };
    }

    /** 搬运工/马车/卡车运抵城市仓库卸货 */
    deliverToCityWarehouse(payload, sim) {
      if (!payload || !payload.resId || payload.amount <= 0) return 0;
      const added = this.addCityStock(payload.resId, payload.amount, sim && sim.tech);
      this.totalExtracted[payload.resId] = (this.totalExtracted[payload.resId] || 0) + added;
      return added;
    }

    /** 统计当前有效农田单元数（OPEN-04：彻底移除静态科技白给农田，严格绑定真实已建农田路网 + Z.FARMLAND 面积 + 农贸小镇！） */
    _computeFarmUnits(sim) {
      const pfc = this.cfg.POPULATION_FOOD_CONFIG || {};
      const fw = pfc.farmUnitWeights || {};
      let units = fw.starterPioneerUnits ?? 1.0;

      // 1. 中世纪农田笼络细路（按真实已建段数折算）
      const lanes = (sim && sim.farmlandLanes) || [];
      const laneW = fw.medievalLaneUnit ?? 0.95;
      for (let i = 0; i < lanes.length; i++) {
        if (lanes[i] && lanes[i].state === 'built') units += laneW;
      }

      // 2. 城市内大尺度多边形农田路网（Gemini01 FarmlandPolygonRoadNetwork 真实已建集散路 + 未退耕多边形田埂）
      const rm = this.field && this.field.resourceMap;
      let netUnits = 0;
      if (rm && typeof rm.getActiveFarmlandStats === 'function') {
        const fs = rm.getActiveFarmlandStats();
        netUnits = (fs.collectorsBuilt || 0) * (fw.farmlandCollectorUnit ?? 1.35)
          + (fs.parcelsActive || 0) * (fw.farmlandParcelUnit ?? 0.22);
      } else if (rm && rm.farmlandNet && rm.farmlandNet.collectors) {
        netUnits = rm.farmlandNet.collectors.length * (fw.farmlandCollectorUnit ?? 1.35);
      }
      units += Math.min(fw.maxFarmlandNetUnits ?? 42.0, netUnits);

      // 3. 真实 Z.FARMLAND 农田规划区面积（来自 zoningMap 实测几何面积）
      const zm = sim && sim.zoningMap;
      if (zm && zm.polygons && zm.polygons.length) {
        let farmAreaM2 = 0;
        for (let i = 0; i < zm.polygons.length; i++) {
          const p = zm.polygons[i];
          if (p && p.zoneId === 8 && p.area > 0) farmAreaM2 += p.area;
        }
        units += (farmAreaM2 / 1e6) * (fw.zonedFarmlandKm2Unit ?? 4.5);
      }

      // 4. 已解锁的农贸/磨坊资源小镇农耕产出（按实际城镇等级倍率折算）
      const townW = fw.agriTownRateMultUnit ?? 1.6;
      for (const t of this.resourceTowns.values()) {
        if (t.unlocked && t.kind === 'mixed') units += townW * t.rateMult;
      }

      // 科技树只通过 techFarmYieldMult 提升单产倍率，绝不凭空赠送静态农田单元！
      return Math.max(0.5, Number(units.toFixed(1)));
    }

    /**
     * 每模拟月执行完整资源经济闭环：
     * 1) 一级资源小镇采集入本地仓库（受 Lv.1~5 与工人速率加成，满仓暂停防浪费）；
     * 2) 农田原粮产出入粮仓（受科技倍率加成）；
     * 3) 已建成的手工生产线/加工工坊消耗一级原料产出二级建材/口粮/日用品与手搓载具；
     * 4) 人口消费口粮 + 计算农田承载人口上限 `foodCapPop`；
     * 5) 更新各资源紧缺度 `demandUrgency` → 反哺资源小镇发展权重。
     */
    stepMonth(sim) {
      const tech = sim && sim.tech;
      const resMap = this.cfg.RESOURCES || {};
      for (const k of Object.keys(resMap)) {
        if (resMap[k].storage === 'fleet') continue;
        this.monthlyProd[k] = 0;
        this.monthlyCons[k] = 0;
      }

      this.syncResourceTowns(sim);
      this._syncWorkshopBlueprints(sim);
      this.enqueueWorkshopBuildSites(sim);
      this._recalcCapacities(tech);

      // 1. 一级资源小镇采集（进入小镇本地 Tier-1 仓库！）
      const tgc = this.cfg.TOWN_GROWTH_CONFIG || {};
      const baseExt = tgc.baseExtractionPerMonth || {};
      const powerBoost = (tech && tech.hasUnlocked('e2_power1')) ? 1.45 : 1.0;
      const toolBoost = (tech && tech.hasUnlocked('e1_smelt2')) ? 1.25 : 1.0;

      for (const t of this.resourceTowns.values()) {
        t.monthlyOutput = {};
        if (!t.unlocked) continue;
        const spec = baseExt[t.kind] || baseExt.mixed || {};
        const workerFactor = Math.max(0.45, Math.min(1.25, (t.workersAssigned || 6) / Math.max(6, t.maxWorkers * 0.75)));
        let techKindMult = 1.0;
        if (t.kind === 'forestry' && tech && !tech.hasUnlocked('e1_wood')) techKindMult = 0.45;
        if (t.kind === 'mining' && tech && !tech.hasUnlocked('e1_mine1')) techKindMult = 0.40;
        const mult = t.rateMult * workerFactor * techKindMult * toolBoost * powerBoost;

        let localTotal = 0;
        for (const v of Object.values(t.localStock)) localTotal += v;
        let room = Math.max(0, t.warehouseCap - localTotal);

        for (const [resId, baseAmt] of Object.entries(spec)) {
          let amt = baseAmt * mult;
          if (resId === 'coal' && tech && tech.hasUnlocked('e1_mine1')) {
            amt = (tgc.coalAfterMine1PerMonth || 14) * mult;
          }
          if (amt <= 0 || room <= 0) continue;
          const put = Math.min(amt, room);
          t.localStock[resId] = (t.localStock[resId] || 0) + put;
          t.monthlyOutput[resId] = Number(put.toFixed(1));
          room -= put;
        }
        // 快进模式（Debug 跳转）时同步折算铁路/车队自动转运至城市仓库
        if (sim && sim._fastOneShot) {
          for (const [resId, amt] of Object.entries(t.localStock)) {
            if (amt > 10) {
              const mv = amt * 0.75;
              t.localStock[resId] -= mv;
              this.deliverToCityWarehouse({ resId, amount: mv }, sim);
            }
          }
        }
      }

      // 1b. 建成货运铁路 + 造出机车后，真实执行大宗干线铁路调运（实扣远郊小镇一级仓，入城市二级仓！）
      const builtRailLines = (sim && sim.railNet && sim.railNet.lines)
        ? sim.railNet.lines.filter((rl) => rl && rl.state === 'built').length
        : 0;
      const locos = Math.floor(this.craftedFleet.locomotive || 0);
      if (builtRailLines > 0 && locos > 0 && !(sim && sim._fastOneShot)) {
        let railCapLeft = Math.min(builtRailLines, locos) * 95;
        for (const t of this.resourceTowns.values()) {
          if (!t.unlocked || railCapLeft <= 0) continue;
          for (const [resId, amt] of Object.entries(t.localStock)) {
            if (amt < 12 || railCapLeft <= 0) continue;
            const take = Math.min(amt * 0.65, railCapLeft);
            t.localStock[resId] -= take;
            this.deliverToCityWarehouse({ resId, amount: take }, sim);
            railCapLeft -= take;
          }
        }
      }

      // 2. 农田原粮产出（进入粮仓，满仓停止防浪费）
      const pfc = this.cfg.POPULATION_FOOD_CONFIG || {};
      this.farmUnits = this._computeFarmUnits(sim);
      const yMap = pfc.techFarmYieldMult || {};
      let farmMult = 0.45; // 仅浆果采集期
      if (tech && tech.hasUnlocked('e3_city_recycle')) farmMult = yMap.e3_city_recycle || 3.8;
      else if (tech && tech.hasUnlocked('e2_greenhouse')) farmMult = yMap.e2_greenhouse || 2.6;
      else if (tech && tech.hasUnlocked('e1_plow')) farmMult = yMap.e1_plow || 1.65;
      else if (tech && tech.hasUnlocked('e1_wheat')) farmMult = yMap.e1_wheat || 1.0;

      const berryGrain = (tech && tech.hasUnlocked('e1_berry')) ? (pfc.berryBaseGrainPerMonth || 7.5) : 0;
      const farmGrain = (tech && tech.hasUnlocked('e1_wheat'))
        ? (this.farmUnits * (pfc.grainPerFarmUnitPerMonth || 6.2) * farmMult)
        : 0;
      const totalGrainGen = berryGrain + farmGrain;
      this.addCityStock('grain', totalGrainGen, tech);

      // 3. 已建成手工生产线 / 现代工坊按供应链顺序（基础建材 → 载具手搓/装配 → 食品 → 日用品）真实扣料生产！
      const totalPop = Math.max(100, this.population);
      const workforcePool = Math.round(totalPop * 0.62);
      const laborRatio = this.stats.totalJobs > 0 ? Math.min(1.0, Math.max(0.45, workforcePool / this.stats.totalJobs)) : 1.0;
      const wsSpeedBoost = (tech && tech.hasUnlocked('e2_power1')) ? 1.45 : ((tech && tech.hasUnlocked('e2_steam')) ? 1.2 : 1.0);

      const catRank = { material: 0, vehicle: 1, food: 2, goods: 3, storage: 4, research: 5 };
      const orderedWs = this.workshops
        .filter((w) => w.state === 'built' && w.cyclesPerMonth)
        .sort((a, b) => (catRank[a.category] ?? 9) - (catRank[b.category] ?? 9));

      // 统计每种共享原料有多少活跃工坊共同需求，避免首家工厂单轮把共享原料(wood/coal/oil)全抽干饿死兄弟工坊
      const sharedConsumers = {};
      for (const w of orderedWs) {
        if (w.fleetKey && w.fleetCap && (this.craftedFleet[w.fleetKey] || 0) >= w.fleetCap) continue;
        for (const k of Object.keys(w.inputs || {})) {
          sharedConsumers[k] = (sharedConsumers[k] || 0) + 1;
        }
      }

      for (const ws of orderedWs) {
        // 载具装配线到达编队上限后暂停消耗原料
        if (ws.fleetKey && ws.fleetCap && (this.craftedFleet[ws.fleetKey] || 0) >= ws.fleetCap) {
          ws.activeEfficiency = 0;
          continue;
        }
        const effCycles = ws.cyclesPerMonth * laborRatio * wsSpeedBoost;
        ws.craftAccum += effCycles;
        const wholeRuns = Math.floor(ws.craftAccum);
        if (wholeRuns <= 0) continue;
        // 同一原料多家共享时，非载具基础建材厂单轮最多消耗当前库存的 60%（保留余量给炼钢/砖窑/车厂）
        const shareGuard = (ws.category === 'material');
        let ran = 0;
        for (let r = 0; r < wholeRuns; r++) {
          if (ws.fleetKey && ws.fleetCap && (this.craftedFleet[ws.fleetKey] || 0) >= ws.fleetCap) break;
          // 检查输出仓是否已满（防止空烧原料浪费！）
          let outFull = true;
          for (const [outK] of Object.entries(ws.outputs)) {
            const meta = resMap[outK];
            if (!meta) continue;
            if (meta.storage === 'fleet') { outFull = false; break; }
            if (meta.storage === 'grain') {
              if ((this.cityStock.grain || 0) + (this.cityStock.food || 0) < this.stats.granaryCap - 1) { outFull = false; break; }
            } else if ((this.cityStock[outK] || 0) < this.getCityResourceCap(outK, tech) - 1) {
              outFull = false; break;
            }
          }
          if (outFull) break;
          if (!this.hasMaterials(ws.inputs)) break;
          if (shareGuard && r >= 2) {
            let starvedSibling = false;
            for (const [inK, inV] of Object.entries(ws.inputs)) {
              if ((sharedConsumers[inK] || 0) > 1 && (this.cityStock[inK] || 0) - inV < 8) {
                starvedSibling = true; break;
              }
            }
            if (starvedSibling) break;
          }
          this.consumeMaterials(ws.inputs);
          for (const [outK, outAmt] of Object.entries(ws.outputs)) {
            this.addCityStock(outK, outAmt, tech);
            this.totalCrafted[outK] = (this.totalCrafted[outK] || 0) + outAmt;
            ws.totalProduced += outAmt;
          }
          ran++;
        }
        ws.craftAccum -= wholeRuns;
        ws.activeEfficiency = Math.min(1, ran / Math.max(1, wholeRuns));
      }

      // 4. 人口口粮消耗 & 农田-人口上限耦合结算
      const curPop = (sim && sim.traffic && sim.traffic.stats && sim.traffic.stats.population)
        ? sim.traffic.stats.population
        : this.population;
      this.population = Math.max(pfc.minStarterPop || 140, curPop);
      const foodPer100 = pfc.foodPer100PopPerMonth || 2.4;
      const foodNeeded = (this.population / 100) * foodPer100;
      let fed = 0;
      const takeFood = Math.min(this.cityStock.food || 0, foodNeeded);
      if (takeFood > 0) {
        this.cityStock.food -= takeFood;
        this.monthlyCons.food = (this.monthlyCons.food || 0) + takeFood;
        fed += takeFood;
      }
      const remNeed = foodNeeded - fed;
      if (remNeed > 0.01) {
        const rawRatio = pfc.rawGrainFallbackRatio || 1.35;
        const grainNeed = remNeed * rawRatio;
        const takeGrain = Math.min(this.cityStock.grain || 0, grainNeed);
        if (takeGrain > 0) {
          this.cityStock.grain -= takeGrain;
          this.monthlyCons.grain = (this.monthlyCons.grain || 0) + takeGrain;
          fed += takeGrain / rawRatio;
        }
      }

      const hasBakery = this.workshops.some((w) => w.defId === 'ws_bakery' && w.state === 'built');
      const effMonthlyFoodSupply = hasBakery ? (totalGrainGen * 1.45) : (totalGrainGen / (pfc.rawGrainFallbackRatio || 1.35));
      const granaryFoodEquiv = (this.cityStock.food || 0) + (this.cityStock.grain || 0) / (pfc.rawGrainFallbackRatio || 1.35);
      this.foodReserveMonths = foodNeeded > 0.1 ? Number((granaryFoodEquiv / foodNeeded).toFixed(1)) : 99;
      this.needsMoreFarmland = this.foodReserveMonths < (pfc.lowFoodReserveMonths || 3.5);

      const rawFoodCap = Math.floor((effMonthlyFoodSupply / (foodPer100 / 100)) * (pfc.foodHeadroomMult || 1.12));
      const reserveBonus = Math.min(3000, Math.floor(granaryFoodEquiv * 1.4));
      this.foodCapPop = Math.max(
        pfc.minStarterPop || 140,
        Math.min(pfc.maxSingleCityPop || 30000, rawFoodCap + reserveBonus)
      );

      // 5. 计算各资源紧缺度（0..1）以引导市民主动修路发育对应的资源小镇！
      const watchPrimary = ['wood', 'stone', 'ore', 'coal', 'oil', 'grain'];
      for (const rk of watchPrimary) {
        const cap = Math.max(1, this.getCityResourceCap(rk, tech));
        const ratio = (this.cityStock[rk] || 0) / cap;
        this.demandUrgency[rk] = Number(Math.max(0, Math.min(1, 1.0 - ratio * 1.6)).toFixed(2));
      }
      for (const t of this.resourceTowns.values()) {
        if (t.kind === 'forestry') t.demandWeight = this.demandUrgency.wood || 0.3;
        else if (t.kind === 'mining') t.demandWeight = Math.max(this.demandUrgency.stone || 0, this.demandUrgency.ore || 0, this.demandUrgency.coal || 0);
        else if (t.kind === 'oil') t.demandWeight = (tech && tech.hasUnlocked('e3_oil')) ? (this.demandUrgency.oil || 0.6) : 0;
        else if (t.kind === 'heavy') t.demandWeight = Math.max(this.demandUrgency.ore || 0, this.demandUrgency.coal || 0);
        else t.demandWeight = this.needsMoreFarmland ? 0.95 : (this.demandUrgency.grain || 0.3);
      }

      this._recalcCapacities(tech);
    }

    /** Debug 跳转时期时，一次性把对应科技已解锁的基础工坊与首批手搓载具按配额落地，避免跳转后空仓空车 */
    bootstrapForFastJump(sim) {
      const tech = sim && sim.tech;
      if (!tech) return;
      this.syncResourceTowns(sim);
      this._syncWorkshopBlueprints(sim);
      for (const ws of this.workshops) {
        ws.state = 'built';
        ws.progress = 1;
        ws.siteQueued = false;
      }
      this._recalcCapacities(tech);
      // 填充合理仓库与粮仓周转库存
      const fill = (k, frac) => {
        const cap = this.getCityResourceCap(k, tech);
        this.cityStock[k] = Math.max(this.cityStock[k] || 0, Math.round(cap * frac));
      };
      fill('wood', 0.45);
      fill('stone', 0.45);
      fill('grain', 0.30);
      fill('food', 0.35);
      if (tech.hasUnlocked('e1_wood')) fill('plank', 0.45);
      if (tech.hasUnlocked('e1_mine1')) { fill('ore', 0.40); fill('coal', 0.35); }
      if (tech.hasUnlocked('e1_smelt')) fill('brick', 0.45);
      if (tech.hasUnlocked('e1_smelt2')) fill('iron', 0.40);
      if (tech.hasUnlocked('e1_cloth')) {
        fill('goods', 0.35);
        this.craftedFleet.horse_cart = Math.max(this.craftedFleet.horse_cart, 12);
      }
      if (tech.hasUnlocked('e1_port')) this.craftedFleet.ship = Math.max(this.craftedFleet.ship, 3);
      if (tech.hasUnlocked('e2_steel')) fill('steel', 0.45);
      if (tech.hasUnlocked('e2_build3')) fill('concrete', 0.45);
      if (tech.hasUnlocked('e2_train')) this.craftedFleet.locomotive = Math.max(this.craftedFleet.locomotive, 4);
      if (tech.hasUnlocked('e3_oil')) { fill('oil', 0.45); fill('asphalt', 0.45); }
      if (tech.hasUnlocked('e3_mine2')) {
        this.craftedFleet.truck = Math.max(this.craftedFleet.truck, 24);
        this.craftedFleet.car = Math.max(this.craftedFleet.car, 360);
      }
      this._recalcCapacities(tech);
    }

    /**
     * 在主画布上绘制实体手工生产线/工坊/粮仓/二级仓库（蓝图虚线 → 建造进度条 → 实心建成）
     * 以及各一级资源小镇的等级与 Tier-1 仓库满载条！
     */
    render(renderer) {
      if (!renderer || !renderer.ctx) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;
      const cw = renderer.canvas.width, ch = renderer.canvas.height;

      ctx.save();
      // 1. 绘制城内/副中心实体工坊、粮仓与二级仓库
      for (let i = 0; i < this.workshops.length; i++) {
        const ws = this.workshops[i];
        const sp = renderer.worldToScreen(ws.x, ws.y);
        if (sp.x < -60 || sp.x > cw + 60 || sp.y < -60 || sp.y > ch + 60) continue;
        const r = Math.max(4.5, Math.min(13, 22 * z));
        ctx.save();
        if (ws.state === 'built') {
          ctx.fillStyle = ws.category === 'storage' ? 'rgba(14, 116, 144, 0.88)'
            : (ws.category === 'vehicle' ? 'rgba(217, 119, 6, 0.90)'
            : (ws.category === 'food' ? 'rgba(202, 138, 4, 0.88)' : 'rgba(51, 65, 85, 0.90)'));
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 1.3;
          ctx.fillRect(sp.x - r, sp.y - r, r * 2, r * 2);
          ctx.strokeRect(sp.x - r, sp.y - r, r * 2, r * 2);
        } else if (ws.state === 'constructing') {
          ctx.fillStyle = 'rgba(251, 146, 60, 0.35)';
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1.5;
          ctx.fillRect(sp.x - r, sp.y - r, r * 2, r * 2);
          ctx.strokeRect(sp.x - r, sp.y - r, r * 2, r * 2);
          // 建造进度条
          ctx.setLineDash([]);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(sp.x - r, sp.y + r + 2, r * 2, 3.2);
          ctx.fillStyle = '#ec4899';
          ctx.fillRect(sp.x - r, sp.y + r + 2, r * 2 * Math.max(0.06, ws.progress), 3.2);
        } else {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.3;
          ctx.fillRect(sp.x - r, sp.y - r, r * 2, r * 2);
          ctx.strokeRect(sp.x - r, sp.y - r, r * 2, r * 2);
        }
        if (z >= 0.24) {
          ctx.setLineDash([]);
          ctx.font = 'bold 9.5px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(ws.icon || '⚒', sp.x, sp.y + 3.5);
          if (z >= 0.38) {
            const tag = ws.state === 'built' ? `${ws.name}` : `${ws.name}(${Math.round(ws.progress * 100)}%)`;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
            const tw = ctx.measureText(tag).width + 8;
            ctx.fillRect(sp.x - tw * 0.5, sp.y - r - 15, tw, 13);
            ctx.fillStyle = ws.state === 'built' ? '#e2e8f0' : '#7dd3fc';
            ctx.fillText(tag, sp.x, sp.y - r - 5);
          }
        }
        ctx.restore();
      }

      // 2. 绘制各一级资源小镇等级与 Tier-1 仓库存量条（仅在缩放适宜时绘制）
      if (z >= 0.11) {
        ctx.font = '600 9.5px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        for (const t of this.resourceTowns.values()) {
          if (!t.unlocked) continue;
          const sp = renderer.worldToScreen(t.x, t.y);
          if (sp.x < -90 || sp.x > cw + 90 || sp.y < -60 || sp.y > ch + 60) continue;
          let stored = 0;
          for (const v of Object.values(t.localStock)) stored += v;
          const fillPct = Math.min(1, stored / Math.max(1, t.warehouseCap));
          const txt = `Lv.${t.level}(×${t.rateMult.toFixed(1)}) · 仓 ${Math.round(stored)}/${t.warehouseCap}`;
          const tw = ctx.measureText(txt).width + 10;
          const by = sp.y + 14;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
          ctx.fillRect(sp.x - tw * 0.5, by, tw, 17);
          ctx.strokeStyle = t.demandWeight > 0.65 ? '#f59e0b' : 'rgba(56, 189, 248, 0.5)';
          ctx.lineWidth = 1.0;
          ctx.strokeRect(sp.x - tw * 0.5, by, tw, 17);
          ctx.fillStyle = '#e2e8f0';
          ctx.fillText(txt, sp.x, by + 11);
          // 仓库填充细条
          ctx.fillStyle = 'rgba(51, 65, 85, 0.9)';
          ctx.fillRect(sp.x - tw * 0.5 + 2, by + 13.5, tw - 4, 2.5);
          ctx.fillStyle = fillPct > 0.85 ? '#f59e0b' : '#22c55e';
          ctx.fillRect(sp.x - tw * 0.5 + 2, by + 13.5, (tw - 4) * fillPct, 2.5);
        }
      }
      ctx.restore();
    }

    getSummary() {
      const towns = [];
      for (const t of this.resourceTowns.values()) {
        let stored = 0;
        for (const v of Object.values(t.localStock)) stored += v;
        towns.push({
          hubIdx: t.hubIdx,
          label: t.label,
          kind: t.kind,
          era: t.era,
          unlocked: t.unlocked,
          level: t.level,
          levelName: t.levelName,
          rateMult: t.rateMult,
          builtRoadSegs: t.builtRoadSegs,
          workersAssigned: t.workersAssigned,
          warehouseStored: Math.round(stored),
          warehouseCap: t.warehouseCap,
          demandWeight: t.demandWeight,
        });
      }
      return {
        stock: { ...this.cityStock },
        fleet: { ...this.craftedFleet },
        monthlyProd: { ...this.monthlyProd },
        monthlyCons: { ...this.monthlyCons },
        population: this.population,
        foodCapPop: this.foodCapPop,
        foodReserveMonths: this.foodReserveMonths,
        needsMoreFarmland: this.needsMoreFarmland,
        farmUnits: this.farmUnits,
        stats: { ...this.stats },
        workshops: this.workshops.map((w) => ({
          uid: w.uid, defId: w.defId, name: w.name, icon: w.icon, category: w.category,
          isManual: w.isManual, jobs: w.jobs, state: w.state,
          progress: Math.round((w.progress || 0) * 100),
          totalProduced: Math.round(w.totalProduced || 0),
          activeEfficiency: Math.round((w.activeEfficiency || 0) * 100),
        })),
        towns,
      };
    }
  }

  global.ResourceEconomyEngine = ResourceEconomyEngine;
})(typeof window !== 'undefined' ? window : globalThis);
