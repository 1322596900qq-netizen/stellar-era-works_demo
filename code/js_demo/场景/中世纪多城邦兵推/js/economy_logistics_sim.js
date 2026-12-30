// js/economy_logistics_sim.js
// [PURE SIM — ZERO Three.js dependency, 100% Node-testable!]
//   - HOI4 × Mount & Blade Strategic Simulation Layer:
//       * Per-City-State Population, Civilian Workforce vs Conscription Law trade-offs (5 tiers: 4% -> 42%)
//       * 4 Physical Medieval War Goods: food (rations), sword (infantry), bow (archers/ammo), horse (cavalry)
//       * Mount & Blade Field Armies (cavalry-ratio speed, carried rations, starvation collapse, tactical orders)
//       * Physical Supply Convoys riding real A* intercity roads (vulnerable to fast Cavalry interception & looting!)
//       * City-State Sieges (warzone freeze -> siege progress -> full city & territory ownership flip!)
//       * Autonomous AI Kingdom Commanders + Historical Force/Casualty/Territory Time-Series Telemetry
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.EconomyLogisticsSim = api;
})(typeof window !== 'undefined' ? window : globalThis, function (global) {
  'use strict';

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  class GrandStrategySimulation {
    constructor(world, swarm, schema) {
      this.world = world;
      this.swarm = swarm;
      this.schema = schema || global.WargameEraSchema;
      this.era = this.schema.getActiveEra('era1_medieval');

      this.simDay = 1;
      this.simTimeSec = 0;
      this.speed = 1; // 0, 1, 3, 8
      this.playerKingdomId = 0; // Player controls Iron Crown by default (can switch to any Kingdom or -1 Observer)
      this.aiControlPlayer = false; // Player can let AI auto-command their kingdom too

      // 1. Initialize Kingdom Strategic State
      this.kingdoms = this.schema.KINGDOMS.map((kd) => ({
        id: kd.id,
        key: kd.key,
        name: kd.name,
        shortName: kd.shortName,
        colorHex: kd.colorHex,
        colorLight: kd.colorLight,
        colorDark: kd.colorDark,
        colorRgb: kd.colorRgb,
        doctrine: kd.doctrine,
        conscriptionLawId: kd.defaultLaw || 'regular_levy',
        // National aggregated stockpiles (synced from owned city-states)
        stock: { food: 0, sword: 0, bow: 0, horse: 0 },
        netRate: { food: 0, sword: 0, bow: 0, horse: 0 }, // per sim-day net delta!
        totalPop: 0,
        eligibleManpower: 0,
        availableManpower: 0,
        activeSoldiers: 0,
        casualties: 0,
        areaKm2: 0,
        cityCount: 0,
        convoysLost: 0,
        convoysRaided: 0,
        stability: 78,
        warExhaustion: 0,
      }));

      // 2. Initialize Per-City-State Economic & Garrison State
      this.cities = this.world.cities.map((c) => {
        // Count actual compiled medieval buildings to drive realistic production!
        const bCounts = { farm: 0, forge: 0, fletcher: 0, stable: 0, granary: 0, market: 0 };
        for (let i = 0; i < c.buildings.length; i++) {
          const t = c.buildings[i].typeId;
          if (t === 'food_farmhouse_barn' || t === 'food_windmill' || t === 'food_bakery_oven' || t === 'food_butcher_shop') bCounts.farm++;
          else if (t === 'ind_blacksmith') bCounts.forge++;
          else if (t === 'food_hunter_camp') bCounts.fletcher++;
          else if (t === 'live_horse_stable') bCounts.stable++;
          else if (t === 'log_granary' || t === 'log_storehouse') bCounts.granary++;
          else if (t === 'civ_trading_post') bCounts.market++;
        }
        const roleMult = c.role === 'capital' ? 1.55 : (c.role === 'town' ? 1.10 : 0.85);
        return Object.assign(c, {
          pop: c.basePop,
          maxPop: Math.round(c.basePop * 1.45),
          prosperity: c.role === 'capital' ? 88 : 74,
          buildingCounts: bCounts,
          // Per-city stockpiles of the 4 physical war goods
          stock: {
            food: Math.round((c.specialty === 'granary' ? 2400 : 1450) * roleMult),
            sword: Math.round((c.specialty === 'forge' ? 680 : 360) * roleMult),
            bow: Math.round((c.specialty === 'fletcher' ? 640 : 310) * roleMult),
            horse: Math.round((c.specialty === 'stables' ? 460 : 185) * roleMult),
          },
          prodRate: { food: 0, sword: 0, bow: 0, horse: 0 },
          workforceRatio: 0.88,
          manpowerPool: Math.round(c.basePop * 0.14),
          underSiege: false,
          siegeByKingdom: -1,
          siegeProgress: 0, // 0..100
          siegeAttackers: 0,
          siegeDefenders: 0,
          convoyCooldown: 0,
        });
      });

      // 3. Field Armies (Mount & Blade Warband/Legion handles wrapping individual 1-point soldiers)
      this.armies = [];
      this.armiesById = new Array(256).fill(null);
      this._nextArmyId = 1;
      this._armySerial = [1, 1, 1];

      // 4. Physical Supply Convoys (3D trade wagons riding A* intercity roads!)
      this.convoys = [];
      this._nextConvoyId = 1;

      // 5. Event Feed & Historical Attrition Curve (every 2.5s sim time)
      this.events = [];
      this.history = []; // [{ day, troops:[n0,n1,n2], casualties:[c0,c1,c2], areas:[a0,a1,a2] }]
      this._econAccum = 0;
      this._territoryAccum = 0;
      this._aiAccum = 0;
      this._histAccum = 0;
      this.isWarActive = true;
      this.stressMode30k = false;

      // Spawn balanced opening armies across all 3 Kingdoms (~4,200 live 1-point soldiers!)
      this._bootstrapOpeningCampaign();
    }

    pushEvent(text, kind) {
      const yr = Math.floor((this.simDay - 1) / 360) + 1;
      const dy = Math.floor((this.simDay - 1) % 360) + 1;
      this.events.unshift({
        time: `Y${yr}D${dy}`,
        text,
        kind: kind || 'info',
      });
      if (this.events.length > 36) this.events.pop();
    }

    getConscriptionLaw(kingdomId) {
      const k = this.kingdoms[kingdomId];
      return this.schema.getConscriptionLaw(k ? k.conscriptionLawId : 'regular_levy');
    }

    /** Switch HOI4-style Conscription Law for a Kingdom (immediately shifts Manpower Cap vs Economy Output!) */
    setKingdomConscriptionLaw(kingdomId, lawId) {
      const k = this.kingdoms[kingdomId];
      const law = this.schema.getConscriptionLaw(lawId);
      if (!k || !law) return false;
      const prev = k.conscriptionLawId;
      k.conscriptionLawId = law.id;
      k.stability = law.stability;
      for (let i = 0; i < this.armies.length; i++) {
        if (this.armies[i].kingdomId === kingdomId) {
          this.armies[i].lawMoraleBonus = law.moraleBonus;
        }
      }
      this._recomputeNationalEconomy(0);
      if (prev !== law.id) {
        this.pushEvent(
          `📜 【${k.name}】颁布《${law.name}》（征兵 ${Math.round(law.ratio * 100)}%）：产粮 ${Math.round(law.foodProdMult * 100)}% · 军备 ${Math.round(law.armsProdMult * 100)}%`,
          'policy'
        );
      }
      return true;
    }

    /** Compute path via 20m A* NavGrid avoiding mountains & lakes */
    _planArmyRoute(army, targetX, targetZ) {
      const pts = this.world.navGrid.findPath(army.x, army.z, targetX, targetZ);
      if (pts && pts.length >= 2) {
        army.pathPts = pts;
        army.pathIdx = 1;
      } else {
        army.pathPts = [[army.x, army.z], [targetX, targetZ]];
        army.pathIdx = 1;
      }
      army.goalX = targetX;
      army.goalZ = targetZ;
      army.wpX = army.pathPts[army.pathIdx][0];
      army.wpZ = army.pathPts[army.pathIdx][1];
    }

    /**
     * Draft a new Mount & Blade Army from a friendly City-State, consuming REAL manpower + swords + bows + warhorses + carried food!
     */
    draftArmy(cityId, templateId, opts) {
      const o = opts || {};
      const city = this.cities[cityId];
      if (!city) return null;
      const k = this.kingdoms[city.kingdomId];
      const law = this.getConscriptionLaw(city.kingdomId);
      const tpl = this.schema.ARMY_TEMPLATES.find((t) => t.id === templateId) || this.schema.ARMY_TEMPLATES[0];

      const freeId = this._allocArmyId();
      if (freeId < 0) return null;

      let reqSize = o.size || tpl.size;
      const mix = o.mix || tpl.mix;
      let reqInf = Math.round(reqSize * mix[0]);
      let reqArc = Math.round(reqSize * mix[1]);
      let reqCav = Math.max(0, reqSize - reqInf - reqArc);

      if (!o.freeSpawn) {
        // Enforce real physical war goods & available manpower!
        const availMan = Math.max(0, Math.floor(city.manpowerPool + k.availableManpower * 0.35));
        if (availMan < 40) return null;
        const scaleMan = Math.min(1, availMan / Math.max(1, reqSize));
        reqInf = Math.floor(reqInf * scaleMan);
        reqArc = Math.floor(reqArc * scaleMan);
        reqCav = Math.floor(reqCav * scaleMan);

        // Cap each arm by actual Swords / Bows / Warhorses stockpiled in this Kingdom!
        const kCities = this.cities.filter((c) => c.kingdomId === city.kingdomId);
        const sumGood = (gk) => kCities.reduce((s, c) => s + c.stock[gk], 0);
        const consumeGood = (gk, amt) => {
          let rem = amt;
          // Draw from drafting city first, then sibling cities of same kingdom
          const ordered = [city, ...kCities.filter((c) => c.id !== city.id)];
          for (let i = 0; i < ordered.length && rem > 0; i++) {
            const take = Math.min(ordered[i].stock[gk], rem);
            ordered[i].stock[gk] -= take;
            rem -= take;
          }
        };

        const availHorses = Math.floor(sumGood('horse'));
        const availBows = Math.floor(sumGood('bow'));
        const availSwords = Math.floor(sumGood('sword'));

        reqCav = Math.min(reqCav, availHorses, availSwords);
        reqArc = Math.min(reqArc, availBows);
        reqInf = Math.min(reqInf, Math.max(0, availSwords - reqCav));

        const totalDrafted = reqInf + reqArc + reqCav;
        if (totalDrafted < 30) return null;

        consumeGood('horse', reqCav);
        consumeGood('sword', reqInf + reqCav);
        consumeGood('bow', reqArc);
        const foodStart = Math.min(sumGood('food') * 0.45, totalDrafted * 2.2);
        consumeGood('food', foodStart);
        city.manpowerPool = Math.max(0, city.manpowerPool - totalDrafted * 0.75);
        o._initialFood = foodStart;
      }

      const totalCount = reqInf + reqArc + reqCav;
      if (totalCount <= 0) return null;

      const serial = this._armySerial[city.kingdomId]++;
      const namePrefix = tpl.id === 'cavalry' ? '铁骑' : (tpl.id === 'siege' ? '攻城军' : (tpl.id === 'garrison' ? '守备营' : '军团'));
      const army = {
        id: freeId,
        name: o.name || `${k.shortName}第${serial}${namePrefix}`,
        kingdomId: city.kingdomId,
        homeCityId: city.id,
        homeCity: city,
        x: city.x + (Math.cos(freeId * 1.7) * 32),
        z: city.z + (Math.sin(freeId * 1.7) * 32),
        wpX: city.x,
        wpZ: city.z,
        goalX: city.x,
        goalZ: city.z,
        dirX: 1,
        dirZ: 0,
        pathPts: [[city.x, city.z]],
        pathIdx: 0,
        order: o.order || 'garrison',
        targetArmyId: -1,
        targetCityId: -1,
        targetConvoyId: -1,
        liveCount: totalCount,
        infCount: reqInf,
        arcCount: reqArc,
        cavCount: reqCav,
        foodCap: Math.max(240, totalCount * 2.4),
        foodCarried: o._initialFood != null ? o._initialFood : Math.max(240, totalCount * 2.2),
        supplyRatio: 0.95,
        daysOfSupply: 18,
        speedFactor: 1.0,
        avgMorale: 86 + law.moraleBonus,
        lawMoraleBonus: law.moraleBonus,
        inCombat: false,
        hasInboundConvoy: false,
      };

      // Spawn REAL 1-Soldier = 1-Point individuals inside flat TypedArray swarm engine!
      const spread = clamp(18 + Math.sqrt(totalCount) * 1.15, 22, 65);
      if (reqInf > 0) this.swarm.spawnSoldiers(city.kingdomId, freeId, 0, reqInf, army.x, army.z, spread, army.avgMorale);
      if (reqArc > 0) this.swarm.spawnSoldiers(city.kingdomId, freeId, 1, reqArc, army.x, army.z, spread, army.avgMorale);
      if (reqCav > 0) this.swarm.spawnSoldiers(city.kingdomId, freeId, 2, reqCav, army.x, army.z, spread, army.avgMorale);

      this._updateArmyMobility(army);
      this.armies.push(army);
      this.armiesById[freeId] = army;

      if (!o.silent) {
        this.pushEvent(
          `🚩 【${city.name}】编组 ${army.name}（${totalCount}人：步${reqInf}/弓${reqArc}/骑${reqCav}）`,
          'draft'
        );
      }
      return army;
    }

    _allocArmyId() {
      for (let id = 1; id < 255; id++) {
        if (!this.armiesById[id]) return id;
      }
      return -1;
    }

    /** Compute Mount & Blade dynamic army speed from Cavalry ratio + baggage weight */
    _updateArmyMobility(army) {
      const cnt = Math.max(1, army.liveCount);
      const cavRatio = army.cavCount / cnt;
      const baggageWeight = clamp(army.foodCarried / Math.max(1, army.foodCap), 0, 1);
      // Heavy cavalry force reaches ~1.68x base march factor; heavy overloaded infantry ~0.82x!
      army.speedFactor = Number(clamp(0.84 + cavRatio * 0.86 - baggageWeight * 0.10, 0.72, 1.72).toFixed(2));
      army.supplyRatio = clamp(army.foodCarried / Math.max(1, army.foodCap), 0, 1);
      const dailyBurn = (army.infCount * 0.055 + army.arcCount * 0.048 + army.cavCount * 0.095) * 6.0;
      army.daysOfSupply = dailyBurn > 0.1 ? Number((army.foodCarried / dailyBurn).toFixed(1)) : 99;
    }

    /** Issue explicit Mount & Blade tactical order to an army */
    orderArmyMarch(armyId, tx, tz, orderKind) {
      const army = this.armiesById[armyId];
      if (!army) return false;
      if (this.world.terrain.isPointMountainOrWater(tx, tz)) return false;
      army.order = orderKind || 'march';
      army.targetArmyId = -1;
      army.targetCityId = -1;
      army.targetConvoyId = -1;
      this._planArmyRoute(army, tx, tz);
      return true;
    }

    orderArmyBesiege(armyId, cityId) {
      const army = this.armiesById[armyId];
      const city = this.cities[cityId];
      if (!army || !city) return false;
      army.order = 'besiege';
      army.targetCityId = cityId;
      army.targetArmyId = -1;
      army.targetConvoyId = -1;
      this._planArmyRoute(army, city.x, city.z);
      return true;
    }

    orderArmyAttack(armyId, enemyArmyId, isFlank) {
      const army = this.armiesById[armyId];
      const enemy = this.armiesById[enemyArmyId];
      if (!army || !enemy) return false;
      army.order = isFlank ? 'flank' : 'attack_army';
      army.targetArmyId = enemyArmyId;
      army.targetCityId = -1;
      army.targetConvoyId = -1;
      this._planArmyRoute(army, enemy.x, enemy.z);
      return true;
    }

    orderArmyRaidConvoys(armyId) {
      const army = this.armiesById[armyId];
      if (!army) return false;
      const enemyConvoys = this.convoys.filter((c) => c.alive && c.kingdomId !== army.kingdomId);
      army.order = 'raid_convoy';
      if (enemyConvoys.length > 0) {
        enemyConvoys.sort((a, b) => Math.hypot(a.x - army.x, a.z - army.z) - Math.hypot(b.x - army.x, b.z - army.z));
        const tgt = enemyConvoys[0];
        army.targetConvoyId = tgt.id;
        this._planArmyRoute(army, tgt.x, tgt.z);
        this.pushEvent(`🐎 ${army.name} 奉命迂回穿插，猎杀敌方运粮车队！`, 'raid');
      } else {
        // Patrol near enemy supply corridor between enemy capital & enemy fortress
        const enemyFort = this.cities.find((c) => c.kingdomId !== army.kingdomId && c.role === 'fortress');
        if (enemyFort) this._planArmyRoute(army, enemyFort.x, enemyFort.z);
      }
      return true;
    }

    /** Dispatch a physical 3D Supply Convoy from nearest well-stocked friendly city along intercity roads! */
    dispatchSupplyConvoy(army) {
      if (!army || army.hasInboundConvoy) return null;
      const friendlyCities = this.cities
        .filter((c) => c.kingdomId === army.kingdomId && !c.underSiege && c.stock.food >= 280 && c.convoyCooldown <= 0)
        .sort((a, b) => Math.hypot(a.x - army.x, a.z - army.z) - Math.hypot(b.x - army.x, b.z - army.z));
      if (!friendlyCities.length) return null;

      const src = friendlyCities[0];
      const foodLoad = Math.min(src.stock.food * 0.45, Math.max(360, (army.foodCap - army.foodCarried) * 1.15));
      if (foodLoad < 140) return null;
      const bowLoad = Math.min(src.stock.bow, 35);
      src.stock.food -= foodLoad;
      src.stock.bow -= bowLoad;
      src.convoyCooldown = 8.0;

      const pts = this.world.navGrid.findPath(src.x, src.z, army.x, army.z) || [[src.x, src.z], [army.x, army.z]];
      const convoy = {
        id: this._nextConvoyId++,
        kingdomId: army.kingdomId,
        fromCityId: src.id,
        fromCityName: src.name,
        targetArmyId: army.id,
        x: src.x,
        z: src.z,
        heading: 0,
        pathPts: pts,
        pathIdx: 1,
        speed: this.era.convoySpeed || 22.0,
        foodCargo: Math.round(foodLoad),
        bowCargo: Math.round(bowLoad),
        alive: true,
        raided: false,
      };
      army.hasInboundConvoy = true;
      this.convoys.push(convoy);
      return convoy;
    }

    /** Bootstrap vivid opening 3-Kingdom conflict (~4,200 live soldiers + active convoys + border tension!) */
    _bootstrapOpeningCampaign() {
      for (let k = 0; k < 3; k++) {
        const cap = this.cities.find((c) => c.kingdomId === k && c.role === 'capital');
        const town = this.cities.find((c) => c.kingdomId === k && c.role === 'town');
        const fort = this.cities.find((c) => c.kingdomId === k && c.role === 'fortress');
        if (cap) {
          const mainArmy = this.draftArmy(cap.id, 'balanced', { size: 680, freeSpawn: true, silent: true });
          const targetEnemyFort = this.cities.find((c) => c.kingdomId === (k + 1) % 3 && c.role === 'fortress');
          if (mainArmy && targetEnemyFort) {
            // Advance halfway toward contested border pass!
            const midX = (cap.x * 0.42 + targetEnemyFort.x * 0.58);
            const midZ = (cap.z * 0.42 + targetEnemyFort.z * 0.58);
            const spot = this._findNearestPassable(midX, midZ);
            this.orderArmyMarch(mainArmy.id, spot.x, spot.z, 'march');
          }
        }
        if (town) {
          const cavArmy = this.draftArmy(town.id, 'cavalry', { size: 360, freeSpawn: true, silent: true });
          const targetEnemyTown = this.cities.find((c) => c.kingdomId === (k + 2) % 3 && c.role === 'fortress');
          if (cavArmy && targetEnemyTown) {
            const spot = this._findNearestPassable((town.x + targetEnemyTown.x) * 0.5, (town.z + targetEnemyTown.z) * 0.5);
            this.orderArmyMarch(cavArmy.id, spot.x, spot.z, 'flank');
          }
        }
        if (fort) {
          this.draftArmy(fort.id, 'garrison', { size: 360, freeSpawn: true, silent: true });
        }
      }

      // Immediately dispatch 3 initial supply convoys so supply lines are visibly alive on Day 1!
      for (let i = 0; i < this.armies.length; i++) {
        if (this.armies[i].order === 'march') {
          this.armies[i].foodCarried *= 0.62;
          this.dispatchSupplyConvoy(this.armies[i]);
        }
      }

      this._recomputeNationalEconomy(0);
      this.swarm.step(0.016, this.armiesById, this.convoys);
      this._recordHistoryPoint();
      this.pushEvent('⚔️ 三国多城邦兵推开局：9 座中世纪城邦已就绪，前线军团与运粮补给车队正沿山谷大道机动！', 'war');
    }

    _findNearestPassable(x, z) {
      if (!this.world.terrain.isBlocked(x, z, 12)) return { x, z };
      for (let r = 24; r <= 240; r += 24) {
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          const tx = x + Math.cos(ang) * r;
          const tz = z + Math.sin(ang) * r;
          if (!this.world.terrain.isBlocked(tx, tz, 12)) return { x: tx, z: tz };
        }
      }
      return { x: 0, z: 0 };
    }

    /** One-click Scenario: Mount & Blade Cavalry Flanking & Supply Convoy Interception Demo! */
    triggerCavalryRaidScenario() {
      const k = this.playerKingdomId >= 0 ? this.playerKingdomId : 0;
      const enemyK = (k + 1) % 3;
      const enemyArmy = this.armies.find((a) => a.kingdomId === enemyK && a.liveCount > 150);
      const myTown = this.cities.find((c) => c.kingdomId === k && (c.role === 'fortress' || c.role === 'town'))
        || this.cities.find((c) => c.kingdomId === k);
      if (enemyArmy) {
        enemyArmy.foodCarried = enemyArmy.foodCap * 0.22;
        enemyArmy.hasInboundConvoy = false;
        const conv = this.dispatchSupplyConvoy(enemyArmy);
        if (myTown) {
          const raiders = this.draftArmy(myTown.id, 'cavalry', {
            name: `${this.kingdoms[k].shortName}破袭铁骑`,
            size: 380,
            freeSpawn: true,
          });
          if (raiders && conv) {
            raiders.order = 'raid_convoy';
            raiders.targetConvoyId = conv.id;
            this._planArmyRoute(raiders, (conv.x + enemyArmy.x) * 0.5, (conv.z + enemyArmy.z) * 0.5);
            this.pushEvent(`🐎 【骑兵断粮演习】${raiders.name}（75%重骑）全速穿插，目标截断 ${this.kingdoms[enemyK].name} 运粮车队！`, 'raid');
            return { raiders, convoy: conv, targetArmy: enemyArmy };
          }
        }
      }
      return null;
    }

    /**
     * ⚡ 30,000-SOLDIER CONTINENT-WIDE STRESS TEST!
     * Mobilizes 30,000 true 1-soldier=1-point units (~10,000 per Kingdom across 18 armies)
     * converging in real-time multi-front medieval warfare across the fractal valleys!
     */
    triggerStressTest30k() {
      this.swarm.clearAll();
      this.armies = [];
      this.armiesById.fill(null);
      this.convoys = [];
      this._armySerial = [1, 1, 1];
      this.stressMode30k = true;

      // Each of the 9 city-states raises ~3,334 soldiers -> ~30,006 live 1-point soldiers!
      // 3 Capitals raise 2 big armies each (~2,300 + ~1,700), 3 Towns raise 2 armies (~1,800 + ~1,200), 3 Fortresses raise 1 army (~3,000)!
      const planByRole = {
        capital:  [
          { tpl: 'balanced', size: 2400, order: 'besiege' },
          { tpl: 'cavalry',  size: 1600, order: 'flank' },
        ],
        town: [
          { tpl: 'siege',    size: 1850, order: 'besiege' },
          { tpl: 'cavalry',  size: 1150, order: 'flank' },
        ],
        fortress: [
          { tpl: 'balanced', size: 3000, order: 'attack_army' },
        ],
      };

      for (let ci = 0; ci < this.cities.length; ci++) {
        const city = this.cities[ci];
        const specs = planByRole[city.role] || planByRole.fortress;
        const enemyCities = this.cities
          .filter((c) => c.kingdomId !== city.kingdomId)
          .sort((a, b) => Math.hypot(a.x - city.x, a.z - city.z) - Math.hypot(b.x - city.x, b.z - city.z));

        for (let s = 0; s < specs.length; s++) {
          const sp = specs[s];
          const army = this.draftArmy(city.id, sp.tpl, {
            size: sp.size,
            freeSpawn: true,
            silent: true,
          });
          if (!army) continue;
          const targetCity = enemyCities[s % enemyCities.length];
          if (targetCity) {
            if (sp.order === 'besiege') {
              this.orderArmyBesiege(army.id, targetCity.id);
            } else {
              const mid = this._findNearestPassable(
                city.x * 0.35 + targetCity.x * 0.65,
                city.z * 0.35 + targetCity.z * 0.65
              );
              this.orderArmyMarch(army.id, mid.x, mid.z, sp.order);
            }
          }
        }
      }

      // Launch active convoys for front armies
      for (let i = 0; i < this.armies.length; i += 2) {
        this.armies[i].foodCarried *= 0.65;
        this.dispatchSupplyConvoy(this.armies[i]);
      }

      this.swarm.step(0.016, this.armiesById, this.convoys);
      this._recomputeNationalEconomy(0);
      this.pushEvent(`⚡ 【3万人压测启动】全图已实装 ${this.swarm.activeCount.toLocaleString()} 名真 1人1点 士兵（三国 15 支主力军团全面会战）！`, 'war');
      return this.swarm.activeCount;
    }

    /** Recompute population, workforce penalty, 4 war goods rates & national stockpiles */
    _recomputeNationalEconomy(dtDays) {
      // Reset kingdom totals
      for (let k = 0; k < this.kingdoms.length; k++) {
        const kd = this.kingdoms[k];
        kd.totalPop = 0;
        kd.eligibleManpower = 0;
        kd.availableManpower = 0;
        kd.cityCount = 0;
        kd.stock.food = 0; kd.stock.sword = 0; kd.stock.bow = 0; kd.stock.horse = 0;
        kd.netRate.food = 0; kd.netRate.sword = 0; kd.netRate.bow = 0; kd.netRate.horse = 0;
        kd.activeSoldiers = this.swarm.nationTotals[k] || 0;
        kd.casualties = this.swarm.nationCasualties[k] || 0;
        kd.areaKm2 = (this.world.territory.nationLabels[k] && this.world.territory.nationLabels[k].areaKm2) || 0;
      }

      for (let i = 0; i < this.cities.length; i++) {
        const c = this.cities[i];
        const kd = this.kingdoms[c.kingdomId];
        const law = this.getConscriptionLaw(c.kingdomId);
        const doc = kd.doctrine || {};

        // Labor drain from conscription law: higher mobilization drains farmers & artisans!
        const siegeFreeze = c.underSiege ? 0.15 : 1.0; // Gemini01 warzone production freeze!
        const wf = clamp(1.0 - Math.max(0, law.ratio - 0.06) * 1.15, 0.42, 1.0);
        c.workforceRatio = Number(wf.toFixed(2));

        // Realistic per-day output tied to city buildings + specialty + conscription law
        const bc = c.buildingCounts;
        const popScale = c.pop / 2200;
        const foodGross = (42 + bc.farm * 11 + bc.granary * 7 + (c.specialty === 'granary' ? 48 : 0)) * popScale * law.foodProdMult * wf * siegeFreeze;
        const civilianFoodUse = c.pop * 0.012;
        const foodNet = foodGross - civilianFoodUse;

        const swordProd = (7 + bc.forge * 4.2 + (c.specialty === 'forge' ? 14 : 0)) * popScale * law.armsProdMult * (doc.swordProd || 1) * wf * siegeFreeze;
        const bowProd   = (6 + bc.fletcher * 4.0 + (c.specialty === 'fletcher' ? 13 : 0)) * popScale * law.armsProdMult * (doc.bowProd || 1) * wf * siegeFreeze;
        const horseProd = (2.8 + bc.stable * 2.6 + (c.specialty === 'stables' ? 9.5 : 0)) * popScale * law.armsProdMult * (doc.horseProd || 1) * wf * siegeFreeze;

        c.prodRate.food = Number(foodNet.toFixed(1));
        c.prodRate.sword = Number(swordProd.toFixed(1));
        c.prodRate.bow = Number(bowProd.toFixed(1));
        c.prodRate.horse = Number(horseProd.toFixed(1));

        if (dtDays > 0) {
          c.stock.food  = clamp(c.stock.food  + foodNet * dtDays, 0, 8500);
          c.stock.sword = clamp(c.stock.sword + swordProd * dtDays, 0, 2600);
          c.stock.bow   = clamp(c.stock.bow   + bowProd * dtDays, 0, 2600);
          c.stock.horse = clamp(c.stock.horse + horseProd * dtDays, 0, 1600);

          // Peacetime population growth (drives peaceful territory expansion!)
          if (!c.underSiege && c.stock.food > 220) {
            c.pop = Math.min(c.maxPop, c.pop + c.pop * 0.0025 * dtDays);
          } else if (c.underSiege || c.stock.food < 40) {
            c.pop = Math.max(450, c.pop - c.pop * 0.005 * dtDays);
          }

          // Refill city manpower pool up to conscription law target
          const targetMan = c.pop * law.ratio;
          if (c.manpowerPool < targetMan) {
            c.manpowerPool = Math.min(targetMan, c.manpowerPool + (12 + c.pop * 0.004) * law.recruitRateMult * dtDays);
          } else {
            c.manpowerPool = Math.max(targetMan, c.manpowerPool - 18 * dtDays);
          }
          if (c.convoyCooldown > 0) c.convoyCooldown = Math.max(0, c.convoyCooldown - dtDays * 4);
        }

        kd.totalPop += Math.round(c.pop);
        kd.eligibleManpower += Math.round(c.pop * law.ratio);
        kd.availableManpower += Math.round(c.manpowerPool);
        kd.cityCount++;
        kd.stock.food  += Math.round(c.stock.food);
        kd.stock.sword += Math.round(c.stock.sword);
        kd.stock.bow   += Math.round(c.stock.bow);
        kd.stock.horse += Math.round(c.stock.horse);
        kd.netRate.food  += foodNet;
        kd.netRate.sword += swordProd;
        kd.netRate.bow   += bowProd;
        kd.netRate.horse += horseProd;
      }

      // Subtract live army daily ration consumption from Kingdom net food rate!
      for (let i = 0; i < this.armies.length; i++) {
        const a = this.armies[i];
        const burnPerDay = (a.infCount * 0.055 + a.arcCount * 0.048 + a.cavCount * 0.095) * 6.0;
        this.kingdoms[a.kingdomId].netRate.food -= burnPerDay;
      }
    }

    /** Step all active field armies: waypoint marching, carried ration consumption, war-paint & siege! */
    _stepArmiesAndSieges(dt) {
      const dtMin = dt / 6.0; // 6 sim-sec = 1 sim-min
      const deadArmies = [];

      // Reset city siege tallies
      for (let i = 0; i < this.cities.length; i++) {
        this.cities[i].siegeAttackers = 0;
        this.cities[i].siegeDefenders = 0;
        this.cities[i].siegeByKingdom = -1;
      }

      for (let i = 0; i < this.armies.length; i++) {
        const a = this.armies[i];
        if (a.liveCount <= 0) {
          deadArmies.push(a);
          continue;
        }

        // 1. Carried Ration Burn (Mount & Blade supply realism!)
        const burn = (a.infCount * 0.055 + a.arcCount * 0.048 + a.cavCount * 0.095) * dtMin * 6.0;
        a.foodCarried = Math.max(0, a.foodCarried - burn);

        // Instant resupply if standing inside/beside an un-besieged friendly city!
        for (let ci = 0; ci < this.cities.length; ci++) {
          const c = this.cities[ci];
          if (c.kingdomId === a.kingdomId && !c.underSiege) {
            if (Math.hypot(a.x - c.x, a.z - c.z) < 125) {
              const need = a.foodCap - a.foodCarried;
              if (need > 5 && c.stock.food > 20) {
                const take = Math.min(need, c.stock.food * 0.25, 180 * dt);
                c.stock.food -= take;
                a.foodCarried += take;
              }
              if (c.stock.bow > 2) {
                const refilled = this.swarm.resupplyArmyAmmo(a.id, Math.min(Math.floor(c.stock.bow), 24));
                c.stock.bow -= refilled * 0.4;
              }
              break;
            }
          }
        }

        // Request physical Supply Convoy if field army drops below 68% rations!
        this._updateArmyMobility(a);
        if (a.supplyRatio < 0.68 && !a.hasInboundConvoy) {
          this.dispatchSupplyConvoy(a);
        }

        // 2. Dynamic target tracking (chasing enemy army or enemy supply convoy!)
        if (a.order === 'raid_convoy') {
          const conv = this.convoys.find((c) => c.id === a.targetConvoyId && c.alive);
          if (conv) {
            a.wpX = conv.x; a.wpZ = conv.z;
            a.goalX = conv.x; a.goalZ = conv.z;
          } else {
            const nextC = this.convoys.find((c) => c.alive && c.kingdomId !== a.kingdomId);
            if (nextC) {
              a.targetConvoyId = nextC.id;
              this._planArmyRoute(a, nextC.x, nextC.z);
            } else {
              a.order = 'flank';
            }
          }
        } else if (a.order === 'attack_army' || a.order === 'flank') {
          const en = this.armiesById[a.targetArmyId];
          if (en && en.liveCount > 0) {
            if (Math.hypot(en.x - a.goalX, en.z - a.goalZ) > 95) {
              this._planArmyRoute(a, en.x, en.z);
            }
          }
        }

        // Advance along A* waypoints
        if (a.pathPts && a.pathIdx < a.pathPts.length) {
          const wp = a.pathPts[a.pathIdx];
          a.wpX = wp[0];
          a.wpZ = wp[1];
          const dx = wp[0] - a.x, dz = wp[1] - a.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 1) {
            a.dirX = dx / dist;
            a.dirZ = dz / dist;
          }
          if (dist < 46 && a.pathIdx < a.pathPts.length - 1) {
            a.pathIdx++;
            a.wpX = a.pathPts[a.pathIdx][0];
            a.wpZ = a.pathPts[a.pathIdx][1];
          }
        }

        // 3. Paint dynamic wartime territory occupation as armies advance!
        if (a.liveCount >= 40) {
          this.world.territory.paintArmyControl(
            a.x, a.z, a.kingdomId,
            clamp(58 + Math.sqrt(a.liveCount) * 2.2, 65, 145),
            clamp(0.45 + a.liveCount / 900, 0.5, 2.2) * dt
          );
        }

        // 4. Register Siege Participation near City-States!
        for (let ci = 0; ci < this.cities.length; ci++) {
          const c = this.cities[ci];
          const d = Math.hypot(a.x - c.x, a.z - c.z);
          if (d < 135) {
            if (c.kingdomId === a.kingdomId) {
              c.siegeDefenders += a.liveCount;
            } else {
              // Siege pressure weighted by supply & infantry siege power!
              const eff = a.liveCount * (a.supplyRatio > 0.1 ? 1.0 : 0.35);
              if (eff > c.siegeAttackers) {
                c.siegeByKingdom = a.kingdomId;
              }
              c.siegeAttackers += eff;
            }
          }
        }
      }

      // Clean up wiped armies
      for (let i = 0; i < deadArmies.length; i++) {
        const d = deadArmies[i];
        this.armiesById[d.id] = null;
        this.pushEvent(`💀 ${d.name} 在战场上全军覆没！`, 'loss');
      }
      if (deadArmies.length > 0) {
        this.armies = this.armies.filter((a) => a.liveCount > 0);
      }

      // 5. Resolve City-State Sieges & Full Territory Flip on Capture!
      for (let ci = 0; ci < this.cities.length; ci++) {
        const c = this.cities[ci];
        if (c.siegeAttackers > 60 && c.siegeAttackers > c.siegeDefenders * 1.15 && c.siegeByKingdom >= 0) {
          c.underSiege = true;
          const advantage = clamp((c.siegeAttackers - c.siegeDefenders) / (c.role === 'capital' ? 420 : 260), 0.35, 3.2);
          c.siegeProgress = Math.min(100, c.siegeProgress + advantage * 5.8 * dt);
          if (c.siegeProgress >= 100) {
            const oldK = this.kingdoms[c.kingdomId];
            const newK = this.kingdoms[c.siegeByKingdom];
            c.kingdomId = c.siegeByKingdom;
            c.siegeProgress = 0;
            c.underSiege = false;
            c.prosperity = Math.max(35, c.prosperity - 18);
            // Flip entire city-state & surrounding territory cleanly!
            this.world.territory.onCityCaptured(c, c.kingdomId);
            this.world.territory.recompute(this.cities, 0);
            this.pushEvent(`🏰 【城邦陷落】${newK.name} 攻陷 ${oldK.name} 的「${c.name}」！整城与周边领土易主！`, 'capture');
          }
        } else {
          c.underSiege = c.siegeAttackers > 40;
          if (!c.underSiege && c.siegeProgress > 0) {
            c.siegeProgress = Math.max(0, c.siegeProgress - 6.0 * dt);
          }
        }
      }
    }

    /** Step Physical Supply Convoys & Cavalry Raid Interceptions! */
    _stepSupplyConvoys(dt) {
      for (let i = 0; i < this.convoys.length; i++) {
        const cv = this.convoys[i];
        if (!cv.alive) continue;
        const tgt = this.armiesById[cv.targetArmyId];
        if (!tgt || tgt.liveCount <= 0) {
          cv.alive = false;
          continue;
        }

        // Move convoy smoothly along A* road spline toward field army
        let tx = tgt.x, tz = tgt.z;
        if (cv.pathPts && cv.pathIdx < cv.pathPts.length) {
          tx = cv.pathPts[cv.pathIdx][0];
          tz = cv.pathPts[cv.pathIdx][1];
        }
        const dx = tx - cv.x, dz = tz - cv.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.5) {
          cv.heading = Math.atan2(dx, dz);
          const step = Math.min(dist, cv.speed * dt);
          cv.x += (dx / dist) * step;
          cv.z += (dz / dist) * step;
        }
        if (dist < 22 && cv.pathPts && cv.pathIdx < cv.pathPts.length - 1) {
          cv.pathIdx++;
        }

        // Check arrival at target friendly army!
        if (Math.hypot(tgt.x - cv.x, tgt.z - cv.z) < 52) {
          tgt.foodCarried = Math.min(tgt.foodCap, tgt.foodCarried + cv.foodCargo);
          this.swarm.resupplyArmyAmmo(tgt.id, cv.bowCargo * 2);
          tgt.hasInboundConvoy = false;
          cv.alive = false;
          continue;
        }

        // Check ENEMY INTERCEPTION (Cavalry raiding supply line!)
        let raider = null;
        let friendlyEscort = false;
        for (let ai = 0; ai < this.armies.length; ai++) {
          const a = this.armies[ai];
          if (a.liveCount < 25) continue;
          const d = Math.hypot(a.x - cv.x, a.z - cv.z);
          if (a.kingdomId === cv.kingdomId && d < 62) { friendlyEscort = true; break; }
          if (a.kingdomId !== cv.kingdomId && d < 58) {
            if (!raider || a.cavCount > raider.cavCount) raider = a;
          }
        }

        if (raider && !friendlyEscort) {
          cv.alive = false;
          cv.raided = true;
          tgt.hasInboundConvoy = false;
          // Raiders loot half the rations for themselves & starve the target enemy army!
          const loot = Math.round(cv.foodCargo * 0.5);
          raider.foodCarried = Math.min(raider.foodCap, raider.foodCarried + loot);
          this.kingdoms[cv.kingdomId].convoysLost++;
          this.kingdoms[raider.kingdomId].convoysRaided++;
          this.pushEvent(
            `🔥 【截断粮道】${raider.name} 截杀 ${this.kingdoms[cv.kingdomId].name} 运粮车队！缴获 ${loot} 担军粮，${tgt.name} 陷入断粮危机！`,
            'raid'
          );
        }
      }

      this.convoys = this.convoys.filter((c) => c.alive);
    }

    /** Autonomous Strategic AI Commanders for rival kingdoms (and optionally player kingdom) */
    _stepStrategicAI() {
      if (!this.isWarActive) return;

      for (let k = 0; k < this.kingdoms.length; k++) {
        if (k === this.playerKingdomId && !this.aiControlPlayer) continue;
        const kd = this.kingdoms[k];
        const myCities = this.cities.filter((c) => c.kingdomId === k);
        if (!myCities.length) continue;

        // 1. Dynamic Conscription Law escalation if losing cities or heavily outnumbered
        const avgTroops = (this.kingdoms[0].activeSoldiers + this.kingdoms[1].activeSoldiers + this.kingdoms[2].activeSoldiers) / 3;
        if (myCities.length <= 2 || kd.activeSoldiers < avgTroops * 0.72) {
          if (kd.conscriptionLawId === 'regular_levy' || kd.conscriptionLawId === 'feudal_retinue') {
            this.setKingdomConscriptionLaw(k, 'war_mobilization');
          }
        } else if (kd.stock.food < 1200 && kd.conscriptionLawId === 'war_mobilization') {
          this.setKingdomConscriptionLaw(k, 'regular_levy');
        }

        // 2. Draft fresh armies if below cap and stocked with manpower + equipment
        const myArmies = this.armies.filter((a) => a.kingdomId === k);
        if (!this.stressMode30k && myArmies.length < 5 && kd.activeSoldiers < 2600) {
          const cap = myCities.find((c) => !c.underSiege && c.stock.sword >= 140 && c.stock.food >= 550);
          if (cap) {
            const wantCav = cap.stock.horse >= 140 && myArmies.filter((a) => a.cavCount > a.infCount).length < 2;
            this.draftArmy(cap.id, wantCav ? 'cavalry' : 'balanced', { size: wantCav ? 260 : 380 });
          }
        }

        // 3. Assign tactical orders to idle / garrison armies
        const enemyCities = this.cities.filter((c) => c.kingdomId !== k);
        const besiegedMine = myCities.find((c) => c.underSiege);
        const enemyConvoys = this.convoys.filter((c) => c.alive && c.kingdomId !== k);

        for (let i = 0; i < myArmies.length; i++) {
          const a = myArmies[i];
          if (a.liveCount < 40) continue;

          // Starving army retreats to nearest friendly city to resupply!
          if (a.supplyRatio < 0.08 && a.order !== 'retreat') {
            const safe = myCities.find((c) => !c.underSiege) || myCities[0];
            if (safe) {
              a.order = 'retreat';
              this._planArmyRoute(a, safe.x, safe.z);
            }
            continue;
          }
          if (a.order === 'retreat' && a.supplyRatio > 0.65) {
            a.order = 'garrison';
          }

          // Fast Cavalry raids enemy supply convoys!
          const cavRatio = a.cavCount / Math.max(1, a.liveCount);
          if (cavRatio >= 0.45 && enemyConvoys.length > 0 && a.order !== 'raid_convoy' && !a.inCombat) {
            const nearConv = enemyConvoys.find((cv) => Math.hypot(cv.x - a.x, cv.z - a.z) < 750);
            if (nearConv) {
              a.order = 'raid_convoy';
              a.targetConvoyId = nearConv.id;
              this._planArmyRoute(a, nearConv.x, nearConv.z);
              continue;
            }
          }

          // Relieve besieged friendly city OR push into nearest enemy fortress/town!
          const reachedGoal = Math.hypot(a.goalX - a.x, a.goalZ - a.z) < 85;
          if (a.order === 'garrison' || reachedGoal) {
            if (besiegedMine) {
              this.orderArmyMarch(a.id, besiegedMine.x, besiegedMine.z, 'march');
            } else if (enemyCities.length > 0) {
              enemyCities.sort((c1, c2) => Math.hypot(c1.x - a.x, c1.z - a.z) - Math.hypot(c2.x - a.x, c2.z - a.z));
              const tgt = enemyCities[i % Math.min(2, enemyCities.length)];
              this.orderArmyBesiege(a.id, tgt.id);
            }
          }
        }
      }
    }

    _recordHistoryPoint() {
      this.history.push({
        day: Math.floor(this.simDay),
        troops: [this.kingdoms[0].activeSoldiers, this.kingdoms[1].activeSoldiers, this.kingdoms[2].activeSoldiers],
        casualties: [this.kingdoms[0].casualties, this.kingdoms[1].casualties, this.kingdoms[2].casualties],
        areas: [this.kingdoms[0].areaKm2, this.kingdoms[1].areaKm2, this.kingdoms[2].areaKm2],
      });
      if (this.history.length > 90) this.history.shift();
    }

    step(realDt) {
      if (this.speed <= 0) return;
      const dt = Math.min(realDt, 0.05) * this.speed;
      this.simTimeSec += dt;
      this.simDay = 1 + this.simTimeSec / 6.0;

      // 1. Step 1-Soldier=1-Point flat TypedArray swarm engine!
      this.swarm.step(dt, this.armiesById, this.convoys);

      // 2. Step Armies, Carried Rations, Wartime Territory Paint & City Sieges
      this._stepArmiesAndSieges(dt);

      // 3. Step Physical Supply Convoys & Cavalry Raid Interceptions
      this._stepSupplyConvoys(dt);

      // 4. Periodic Economy & Conscription Production Tick (every 0.6s sim)
      this._econAccum += dt;
      if (this._econAccum >= 0.6) {
        const dtDays = this._econAccum / 6.0;
        this._econAccum = 0;
        this._recomputeNationalEconomy(dtDays);
      }

      // 5. Dynamic Territory Border Recompute (Marching Squares + Chaikin every 1.4s sim)
      this._territoryAccum += dt;
      if (this._territoryAccum >= 1.4) {
        this.world.territory.recompute(this.cities, this._territoryAccum);
        this._territoryAccum = 0;
      }

      // 6. Strategic AI Commanders (every 2.4s sim)
      this._aiAccum += dt;
      if (this._aiAccum >= 2.4) {
        this._aiAccum = 0;
        this._stepStrategicAI();
      }

      // 7. Historical Attrition & Force Curves (every 2.5s sim)
      this._histAccum += dt;
      if (this._histAccum >= 2.5) {
        this._histAccum = 0;
        this._recordHistoryPoint();
      }
    }
  }

  return {
    GrandStrategySimulation,
  };
});
