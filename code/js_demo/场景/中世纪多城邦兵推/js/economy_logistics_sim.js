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
      this.playerKingdomId = 1; // Default to Blue (蔚蓝公国) or switchable to any Kingdom / Observer!
      this.aiControlPlayer = true; // Factory-Logistics Game: Autonomous Theater Commanders execute frontline tactics for ALL kingdoms by default!
      this.techAsymmetry = 'blue_masterwork';
      this.totalSupplyDeliveries = 0;
      this.totalCitiesCaptured = 0;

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
        gearLabel: kd.gearLabel || '',
        doctrine: Object.assign({}, kd.doctrine),
        baseDoctrine: Object.assign({}, kd.doctrine),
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
        supplyDeliveries: 0,
        wagonRebuildCd: 0,
        stability: 78,
        warExhaustion: 0,
      }));

      // 1B. Autonomous Theater Commanders (Gemini02 v9.53.0: curved offensive plan arrows & combined-arms tasking!)
      this.commanders = this.kingdoms.map((kd) => ({
        kingdomId: kd.id,
        targetCityId: -1,
        targetCityName: '',
        posture: 'ADVANCE',
        arrows: [],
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
        const roleMult = c.role === 'capital' ? 1.55 : (c.role === 'town' ? 1.15 : 0.90);
        const defaultProd = c.specialty === 'fletcher' ? 'bow_focus' : (c.specialty === 'granary' ? 'food_focus' : 'balanced');
        return Object.assign(c, {
          pop: c.basePop,
          maxPop: Math.round(c.basePop * 1.45),
          prosperity: c.role === 'capital' ? 88 : 74,
          buildingCounts: bCounts,
          prodMode: defaultProd,
          civDelivered: { food: 0, sword: 0, bow: 0, horse: 0 },
          // Per-city stockpiles of the 4 physical war goods
          stock: {
            food: Math.round((c.specialty === 'granary' ? 2800 : 1850) * roleMult),
            sword: Math.round((c.specialty === 'forge' ? 760 : 420) * roleMult),
            bow: Math.round((c.specialty === 'fletcher' ? 780 : 380) * roleMult),
            horse: Math.round((c.specialty === 'stables' ? 480 : 210) * roleMult),
          },
          prodRate: { food: 0, sword: 0, bow: 0, horse: 0 },
          workforceRatio: 0.88,
          manpowerPool: Math.round(c.basePop * 0.16),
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
      this._supplyAccum = 0;
      this._frontPlanAccum = 0;
      this._tacticAccum = 0;
      this._aiAccum = 0;
      this._histAccum = 0;
      this.isWarActive = true;
      this.stressMode30k = false;

      // V1.1 Live City Civilians Economy Engine (pure Sim, zero Three.js!)
      this.civilians = (global.CivilianEconomySim && global.CivilianEconomySim.CivilianEconomyEngine)
        ? new global.CivilianEconomySim.CivilianEconomyEngine(this.world, this.schema)
        : null;

      // Spawn balanced opening armies across all 3 Kingdoms (~4,200 live 1-point soldiers!)
      this._bootstrapOpeningCampaign();
      if (this.world.territory && this.world.territory.recomputeSupplyField) {
        this.world.territory.recomputeSupplyField(this.cities, this.armies, this.schema.SUPPLY_CONSTANTS);
      }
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

    /** Factory-Game Core Control: Switch a City-State's workshop/farm production focus! */
    setCityProdMode(cityId, modeId) {
      const c = this.cities[cityId];
      const mode = this.schema.getCityProdMode(modeId);
      if (!c || !mode) return false;
      c.prodMode = mode.id;
      this._recomputeNationalEconomy(0);
      this.pushEvent(`🏭 【${c.name}】切换工业产线为「${mode.name}」（${mode.desc}）`, 'policy');
      return true;
    }

    /** Switch Nation Gear / Tech Asymmetry Preset (e.g., Blue Masterwork Longbows & Steel vs Balanced vs Red Ironclad)! */
    setTechAsymmetry(modeId) {
      this.techAsymmetry = modeId || 'blue_masterwork';
      const presets = {
        blue_masterwork: [
          { infBonus: 1.04, arcBonus: 0.88, cavBonus: 0.92, armorBonus: 0.03, arcRangeBonus: 1.00, armorPierce: 0.00, swordProd: 1.20, bowProd: 0.90, horseProd: 0.95, foodProd: 1.00, wagonSpeed: 30, wagonCargo: 1050, wagonCount: 3, label: '标准铁甲步阵' },
          { infBonus: 1.42, arcBonus: 1.85, cavBonus: 1.36, armorBonus: 0.20, arcRangeBonus: 1.34, armorPierce: 0.26, swordProd: 1.48, bowProd: 1.82, horseProd: 1.30, foodProd: 1.32, wagonSpeed: 44, wagonCargo: 1650, wagonCount: 5, label: '⭐ 精良长弓 + 精钢锻甲' },
          { infBonus: 0.86, arcBonus: 0.88, cavBonus: 1.10, armorBonus: 0.00, arcRangeBonus: 1.00, armorPierce: 0.00, swordProd: 0.90, bowProd: 0.90, horseProd: 1.28, foodProd: 1.18, wagonSpeed: 28, wagonCargo: 950,  wagonCount: 3, label: '原野轻骑游击' },
        ],
        balanced: [
          { infBonus: 1.08, arcBonus: 1.00, cavBonus: 1.00, armorBonus: 0.06, arcRangeBonus: 1.00, armorPierce: 0.05, swordProd: 1.15, bowProd: 1.05, horseProd: 1.05, foodProd: 1.10, wagonSpeed: 34, wagonCargo: 1200, wagonCount: 4, label: '均衡步兵军团' },
          { infBonus: 1.02, arcBonus: 1.12, cavBonus: 1.00, armorBonus: 0.06, arcRangeBonus: 1.08, armorPierce: 0.06, swordProd: 1.05, bowProd: 1.18, horseProd: 1.05, foodProd: 1.10, wagonSpeed: 34, wagonCargo: 1200, wagonCount: 4, label: '均衡长弓军团' },
          { infBonus: 0.98, arcBonus: 1.00, cavBonus: 1.15, armorBonus: 0.05, arcRangeBonus: 1.00, armorPierce: 0.05, swordProd: 1.05, bowProd: 1.05, horseProd: 1.20, foodProd: 1.12, wagonSpeed: 34, wagonCargo: 1200, wagonCount: 4, label: '均衡骑兵军团' },
        ],
        red_ironclad: [
          { infBonus: 1.56, arcBonus: 1.38, cavBonus: 1.34, armorBonus: 0.24, arcRangeBonus: 1.18, armorPierce: 0.22, swordProd: 1.75, bowProd: 1.35, horseProd: 1.25, foodProd: 1.30, wagonSpeed: 42, wagonCargo: 1600, wagonCount: 5, label: '⭐ 铁冠精钢板甲优势' },
          { infBonus: 0.94, arcBonus: 1.06, cavBonus: 0.95, armorBonus: 0.03, arcRangeBonus: 1.04, armorPierce: 0.04, swordProd: 0.95, bowProd: 1.05, horseProd: 0.95, foodProd: 1.02, wagonSpeed: 30, wagonCargo: 1000, wagonCount: 3, label: '普通长弓军团' },
          { infBonus: 0.88, arcBonus: 0.90, cavBonus: 1.12, armorBonus: 0.00, arcRangeBonus: 1.00, armorPierce: 0.00, swordProd: 0.92, bowProd: 0.92, horseProd: 1.25, foodProd: 1.15, wagonSpeed: 28, wagonCargo: 950,  wagonCount: 3, label: '原野轻骑游击' },
        ],
      };
      const cfg = presets[this.techAsymmetry] || presets.blue_masterwork;
      for (let k = 0; k < 3; k++) {
        Object.assign(this.kingdoms[k].doctrine, cfg[k]);
        this.kingdoms[k].gearLabel = cfg[k].label;
        if (this.schema.KINGDOMS[k] && this.schema.KINGDOMS[k].doctrine) {
          Object.assign(this.schema.KINGDOMS[k].doctrine, cfg[k]);
          this.schema.KINGDOMS[k].gearLabel = cfg[k].label;
        }
      }
      // Adjust existing supply wagons' speed/capacity
      for (let i = 0; i < this.convoys.length; i++) {
        const w = this.convoys[i];
        const doc = this.kingdoms[w.kingdomId].doctrine;
        w.speed = doc.wagonSpeed || 32;
        w.maxCargo = doc.wagonCargo || 1100;
      }
      this._ensureKingdomSupplyWagons();
      this._recomputeNationalEconomy(0);
      const modeMeta = (this.schema.TECH_ASYMMETRY_MODES || []).find((m) => m.id === this.techAsymmetry);
      this.pushEvent(`⚙️ 切换三国军备质量格局：【${modeMeta ? modeMeta.label : this.techAsymmetry}】`, 'policy');
      return true;
    }

    /** Compute path via 20m A* NavGrid avoiding mountains & lakes, exiting friendly city walls cleanly through nearest Gate! */
    _planArmyRoute(army, targetX, targetZ) {
      let startX = army.x, startZ = army.z;
      const prefixPts = [[army.x, army.z]];

      // If starting inside a friendly city's walls and heading outside, route smoothly out through the nearest City Gate!
      for (let ci = 0; ci < this.cities.length; ci++) {
        const c = this.cities[ci];
        if (c.kingdomId !== army.kingdomId || !c.fortification || !c.fortification.gates.length) continue;
        const fort = c.fortification;
        if (Math.hypot(army.x - c.x, army.z - c.z) < fort.maxRadius + 4 && Math.hypot(targetX - c.x, targetZ - c.z) > fort.maxRadius + 20) {
          let bestG = fort.gates[0], bestD = Infinity;
          for (let gi = 0; gi < fort.gates.length; gi++) {
            const g = fort.gates[gi];
            const d = Math.hypot(g.x - targetX, g.z - targetZ);
            if (d < bestD) { bestD = d; bestG = g; }
          }
          const gxIn = bestG.x - bestG.nx * 14;
          const gzIn = bestG.z - bestG.nz * 14;
          const gxOut = bestG.x + bestG.nx * 26;
          const gzOut = bestG.z + bestG.nz * 26;
          prefixPts.push([gxIn, gzIn], [bestG.x, bestG.z], [gxOut, gzOut]);
          startX = gxOut;
          startZ = gzOut;
          break;
        }
      }

      const rawPts = this.world.navGrid.findPath(startX, startZ, targetX, targetZ);
      let fullPts = (rawPts && rawPts.length >= 2)
        ? (prefixPts.length > 1 ? [...prefixPts, ...rawPts.slice(1)] : rawPts)
        : [...prefixPts, [targetX, targetZ]];

      // V1.2 Bypass Ring: deflect intermediate waypoints outside ANY intermediate walled city's stone perimeter
      // (so marching field armies skirt cleanly around friendly fortresses instead of jamming into their stone walls!)
      const skirted = [];
      for (let pi = 0; pi < fullPts.length; pi++) {
        let px = fullPts[pi][0], pz = fullPts[pi][1];
        const isEnd = (pi === 0 || pi === fullPts.length - 1);
        if (!isEnd) {
          for (let ci = 0; ci < this.cities.length; ci++) {
            const c = this.cities[ci];
            if (!c.fortification) continue;
            // Do NOT deflect around the city we are starting inside or actually besieging/targeting!
            if (Math.hypot(targetX - c.x, targetZ - c.z) < c.fortification.maxRadius + 30) continue;
            if (Math.hypot(army.x - c.x, army.z - c.z) < c.fortification.maxRadius + 8 && pi <= prefixPts.length) continue;
            const ringR = c.fortification.maxRadius + 24;
            const dx = px - c.x, dz = pz - c.z;
            const d = Math.hypot(dx, dz);
            if (d < ringR) {
              const ang = d > 1 ? Math.atan2(dz, dx) : Math.atan2(targetZ - startZ, targetX - startX) + Math.PI * 0.5;
              const candA = [c.x + Math.cos(ang) * ringR, c.z + Math.sin(ang) * ringR];
              if (!this.world.terrain.isBlocked(candA[0], candA[1], 8)) {
                px = candA[0]; pz = candA[1];
              } else {
                const candB = [c.x - Math.cos(ang) * ringR, c.z - Math.sin(ang) * ringR];
                if (!this.world.terrain.isBlocked(candB[0], candB[1], 8)) { px = candB[0]; pz = candB[1]; }
              }
            }
          }
        }
        skirted.push([px, pz]);
      }

      army.pathPts = skirted;
      army.pathIdx = 1;
      army.goalX = targetX;
      army.goalZ = targetZ;
      army.anchorX = army.x;
      army.anchorZ = army.z;
      army.wpX = army.pathPts[army.pathIdx][0];
      army.wpZ = army.pathPts[army.pathIdx][1];
      const dx = army.wpX - army.x, dz = army.wpZ - army.z;
      const dl = Math.hypot(dx, dz) || 1;
      army.dirX = dx / dl;
      army.dirZ = dz / dl;
    }

    /** Pick an active Gemini01-style Frontline Anchor Slot along kingdomId's hostile border so field armies deploy to the real front! */
    _pickFrontlineSlotFor(kingdomId, serialIdx, refX, refZ, preferEnemyKingdom) {
      const allSlots = (this.world.territory && this.world.territory.frontlineSlots) || [];
      let matching = allSlots.filter((sl) => sl.nationA === kingdomId || sl.nationB === kingdomId);
      if (preferEnemyKingdom != null && preferEnemyKingdom >= 0) {
        const specific = matching.filter((sl) => sl.nationA === preferEnemyKingdom || sl.nationB === preferEnemyKingdom);
        if (specific.length > 0) matching = specific;
      }
      if (matching.length > 0) {
        // Sort by proximity to reference point when provided, then spread deterministically across slots!
        if (refX != null && refZ != null) {
          matching = [...matching].sort((a, b) => Math.hypot(a.x - refX, a.z - refZ) - Math.hypot(b.x - refX, b.z - refZ));
        }
        const pick = matching[Math.abs(serialIdx || 0) % matching.length];
        // Stage 34m on our friendly side of the confrontation border!
        const sign = pick.nationA === kingdomId ? 1 : -1;
        const tx = pick.x + pick.nxA * sign * 34;
        const tz = pick.z + pick.nzA * sign * 34;
        return this._findNearestPassable(tx, tz);
      }
      // Fallback: midpoint toward nearest enemy border fortress
      const myRefX = refX != null ? refX : 0, myRefZ = refZ != null ? refZ : 0;
      const enemyForts = this.cities
        .filter((c) => c.kingdomId !== kingdomId)
        .sort((a, b) => Math.hypot(a.x - myRefX, a.z - myRefZ) - Math.hypot(b.x - myRefX, b.z - myRefZ));
      const tgt = enemyForts[(serialIdx || 0) % Math.max(1, enemyForts.length)];
      if (tgt) return this._findNearestPassable(myRefX * 0.45 + tgt.x * 0.55, myRefZ * 0.45 + tgt.z * 0.55);
      return this._findNearestPassable(0, 0);
    }

    /** Pick clean muster point OUTSIDE the city wall gate facing the frontline (ONLY garrisons spawn inside walls!) */
    _pickCityMusterPoint(city, isGarrison, serialIdx, preferX, preferZ) {
      const fort = city.fortification;
      if (isGarrison || !fort || !fort.gates || !fort.gates.length) {
        // Garrison stands on open central cobblestone plaza (captureNodes[0]) — never inside a building!
        const core = fort && fort.captureNodes && fort.captureNodes[0];
        const gx = core ? core.x : city.x;
        const gz = core ? core.z : city.z;
        return { x: gx, z: gz, dirX: 1, dirZ: 0 };
      }

      // Field army musters cleanly OUTSIDE the gate facing our target / nearest enemy!
      let refX = preferX, refZ = preferZ;
      if (refX == null || refZ == null) {
        const enemyC = this.cities
          .filter((c) => c.kingdomId !== city.kingdomId)
          .sort((a, b) => Math.hypot(a.x - city.x, a.z - city.z) - Math.hypot(b.x - city.x, b.z - city.z))[0];
        refX = enemyC ? enemyC.x : 0;
        refZ = enemyC ? enemyC.z : 0;
      }

      // Always pick the gate facing our frontline target (offset laterally slightly by serialIdx so sibling corps never cut back through city!)
      const sortedGates = [...fort.gates].sort((g1, g2) => Math.hypot(g1.x - refX, g1.z - refZ) - Math.hypot(g2.x - refX, g2.z - refZ));
      const g = sortedGates[0];
      const latSign = ((serialIdx || 0) % 3) - 1; // -1, 0, +1
      const tx = -g.nz, tz = g.nx;

      for (const distOut of [38, 50, 30, 62]) {
        const mx = g.x + g.nx * distOut + tx * (latSign * 22);
        const mz = g.z + g.nz * distOut + tz * (latSign * 22);
        if (!this.world.terrain.isBlocked(mx, mz, 14) && Math.hypot(mx - city.x, mz - city.z) > fort.avgRadius + 16) {
          return { x: mx, z: mz, dirX: g.nx, dirZ: g.nz };
        }
      }
      const fb = this._findNearestPassable(g.x + g.nx * 46, g.z + g.nz * 46);
      return { x: fb.x, z: fb.z, dirX: g.nx, dirZ: g.nz };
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
      const isGarrison = (tpl.id === 'garrison' || o.order === 'garrison');
      const muster = this._pickCityMusterPoint(city, isGarrison, serial - 1, o.preferX, o.preferZ);

      const army = {
        id: freeId,
        name: o.name || `${k.shortName}第${serial}${namePrefix}`,
        kingdomId: city.kingdomId,
        homeCityId: city.id,
        homeCity: city,
        x: muster.x,
        z: muster.z,
        anchorX: muster.x,
        anchorZ: muster.z,
        wpX: muster.x,
        wpZ: muster.z,
        goalX: muster.x,
        goalZ: muster.z,
        dirX: muster.dirX,
        dirZ: muster.dirZ,
        pathPts: [[muster.x, muster.z]],
        pathIdx: 0,
        order: o.order || (isGarrison ? 'garrison' : 'frontline'),
        tacticRole: o.tacticRole || (isGarrison ? 'garrison' : 'frontline'),
        targetArmyId: -1,
        targetCityId: -1,
        targetConvoyId: -1,
        liveCount: totalCount,
        initialCount: totalCount,
        infCount: reqInf,
        arcCount: reqArc,
        cavCount: reqCav,
        // V1.2 Realistic Campaign Provisions (Yellow Bar): 6.0 rations/man (~90+ sim-days field endurance; ZERO starvation deaths!)
        foodCap: Math.max(600, totalCount * 6.0),
        foodCarried: o._initialFood != null ? o._initialFood : Math.max(600, totalCount * 5.88),
        supplyRatio: 0.98,
        localSupply: 1.0,
        isSupplyCut: false,
        stance: 'MARCH',
        daysOfSupply: 90,
        speedFactor: 1.0,
        avgMorale: 88 + law.moraleBonus,
        lawMoraleBonus: law.moraleBonus,
        inCombat: false,
        hasInboundConvoy: false,
        reinforceCd: 0,
        _wagonFeedCd: 0,
        // V1.1.3 HOI4 Frontline Allocation Planner State (ZERO-GC TypedArrays for 32 Inverse-CDF Weighted Border Posts!)
        frontlineBorderId: -1,
        frontlinePairKey: '',
        frontlineOffensive: !!o.frontlineOffensive,
        frontSectorStart: 0,
        frontSectorEnd: 0,
        frontSectorMidX: muster.x,
        frontSectorMidZ: muster.z,
        frontSectorPts: [],
        frontPostX: new Float32Array(32),
        frontPostZ: new Float32Array(32),
        frontNormX: new Float32Array(32),
        frontNormZ: new Float32Array(32),
        frontPostCount: 0,
        frontSpearPostIdx: 16,
        // V1.1 M3/M4 zero-GC dynamic frontline arc & siege handles
        frontPts: new Float32Array(18),
        frontDirX: muster.dirX,
        frontDirZ: muster.dirZ,
        frontSpanM: 0,
        flankTargetX: null,
        flankTargetZ: null,
        siegeGatePos: null,
        siegeEntryGate: null,
        streetTargetPos: null,
      };

      // Spawn REAL 1-Soldier = 1-Point individuals cleanly outside city gates (or in street plaza for garrison)!
      const spread = isGarrison ? 18 : clamp(14 + Math.sqrt(totalCount) * 0.56, 16, 34);
      if (reqInf > 0) this.swarm.spawnSoldiers(city.kingdomId, freeId, 0, reqInf, army.x, army.z, spread, army.avgMorale);
      if (reqArc > 0) this.swarm.spawnSoldiers(city.kingdomId, freeId, 1, reqArc, army.x, army.z, spread, army.avgMorale);
      if (reqCav > 0) this.swarm.spawnSoldiers(city.kingdomId, freeId, 2, reqCav, army.x, army.z, spread, army.avgMorale);

      this._updateArmyMobility(army);
      this.armies.push(army);
      this.armiesById[freeId] = army;

      // Non-garrison drafted field armies automatically join the HOI4 Frontline Allocation Planner!
      if (!isGarrison && !o.noAutoFrontline) {
        army.order = 'frontline';
        this._runHOI4FrontlinePlanner();
      }

      if (!o.silent) {
        this.pushEvent(
          `🚩 【${city.name}】城外校场编组 ${army.name}（${totalCount}人：步${reqInf}/弓${reqArc}/骑${reqCav}），已编入 HOI4 前线分配序列！`,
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
      army.speedFactor = Number(clamp(0.86 + cavRatio * 0.84 - baggageWeight * 0.08, 0.76, 1.72).toFixed(2));
      army.supplyRatio = clamp(army.foodCarried / Math.max(1, army.foodCap), 0, 1);
      // Realistic campaign ration burn rate (matches _stepArmiesAndSieges -> ~90+ sim-days on full supply!)
      const dailyBurn = (army.infCount * 0.0085 + army.arcCount * 0.0075 + army.cavCount * 0.0135) * 6.0;
      army.daysOfSupply = dailyBurn > 0.1 ? Number((army.foodCarried / dailyBurn).toFixed(1)) : 99;
    }

    /** Assign a single army to the HOI4 Frontline Allocation Planner (hold or offensive push!) */
    assignArmyToFrontline(armyId, offensive) {
      const army = this.armiesById[armyId];
      if (!army) return false;
      army.order = 'frontline';
      army.frontlineOffensive = !!offensive;
      army.targetArmyId = -1;
      army.targetCityId = -1;
      army.targetConvoyId = -1;
      this._runHOI4FrontlinePlanner();
      this.pushEvent(
        `🛡️ ${army.name} 已编入 HOI4 前线分配（${army.frontlineOffensive ? '⚔️ 发起全线推进' : '🛡️ 沿边界按威胁权重均匀驻防'}）！`,
        'war'
      );
      return true;
    }

    /** Assign ALL field armies of a Kingdom to the HOI4 Frontline Planner (auto-balanced across all hostile borders!) */
    assignKingdomFrontlines(kingdomId, offensive) {
      const kd = this.kingdoms[kingdomId];
      if (!kd) return 0;
      let count = 0;
      for (let i = 0; i < this.armies.length; i++) {
        const a = this.armies[i];
        if (!a || a.kingdomId !== kingdomId || a.liveCount < 20) continue;
        // Keep small fortress wall garrisons on their stone walls unless explicitly small-count
        if (a.order === 'garrison' && a.homeCity && a.homeCity.role === 'fortress' && a.liveCount <= 300) continue;
        a.order = 'frontline';
        a.frontlineOffensive = !!offensive;
        a.targetArmyId = -1;
        a.targetCityId = -1;
        a.targetConvoyId = -1;
        count++;
      }
      this._runHOI4FrontlinePlanner();
      this.pushEvent(
        `🛡️ 【${kd.name}】HOI4 前线指挥：${count} 支主力军团按防交叉 + 威胁权重算法重新分配至全线防区（${offensive ? '⚔️ 全线推进' : '🛡️ 严密布防'}）！`,
        'war'
      );
      return count;
    }

    /**
     * ==================== V1.1.3 TRUE HEARTS OF IRON IV (HOI4) FRONTLINE ALLOCATION ALGORITHM ====================
     * 1. Live Cross-Border Threat & Road-Choke Weighting per Frontline Tile (~36m grid along every hostile border)
     * 2. Balanced Multi-Front Kingdom Assignment (minimizes `assignedStrength / borderWeight` variance across fronts)
     * 3. Anti-Crossing Geometric Projection Sort (projects armies along border arc -> ZERO criss-cross shuffling!)
     * 4. Strength-Proportional Contiguous Sector Partition + 32-Post Inverse-CDF Weighted Soldier Distribution!
     */
    _runHOI4FrontlinePlanner() {
      const borders = (this.world.territory && this.world.territory.frontlineBorders) || [];
      if (!borders.length) return;

      // Step 1: Compute live per-tile enemy threat & highway choke weight on every hostile border!
      const borderTotalW = borders.map(() => [0, 0]); // [sumWeightA, sumWeightB]
      for (let bi = 0; bi < borders.length; bi++) {
        const b = borders[bi];
        let sumA = 0, sumB = 0;
        for (let ti = 0; ti < b.tiles.length; ti++) {
          const tile = b.tiles[ti];
          const tallies = this._tallySoldiersAround(tile.x, tile.z, 145);
          tile.threatForA = tallies[b.nationB] || 0;
          tile.threatForB = tallies[b.nationA] || 0;
          const roadBonus = tile.isRoadChoke ? 0.65 : 0;
          tile.weightA = 1.0 + Math.min(2.8, tile.threatForA / 95) + roadBonus;
          tile.weightB = 1.0 + Math.min(2.8, tile.threatForB / 95) + roadBonus;
          sumA += tile.weightA;
          sumB += tile.weightB;
        }
        borderTotalW[bi][0] = sumA || 1;
        borderTotalW[bi][1] = sumB || 1;
      }

      // Step 2: Balance each Kingdom's frontline armies across ALL hostile borders touching that Kingdom!
      for (let k = 0; k < this.kingdoms.length; k++) {
        const kBorders = [];
        for (let bi = 0; bi < borders.length; bi++) {
          if (borders[bi].nationA === k || borders[bi].nationB === k) kBorders.push(bi);
        }
        if (!kBorders.length) continue;

        const frontArmies = this.armies.filter((a) => a && a.liveCount > 0 && a.kingdomId === k && a.order === 'frontline');
        if (!frontArmies.length) continue;

        // Track current assigned strength per border for balanced allocation
        const assignedStr = new Map();
        kBorders.forEach((bi) => assignedStr.set(bi, 0));

        // First keep existing valid border assignments if balanced; unassign stale IDs
        const unassigned = [];
        for (let i = 0; i < frontArmies.length; i++) {
          const a = frontArmies[i];
          const validBi = kBorders.find((bi) => bi === a.frontlineBorderId && borders[bi].pairKey === a.frontlinePairKey);
          if (validBi != null) {
            assignedStr.set(validBi, assignedStr.get(validBi) + a.liveCount);
          } else {
            a.frontlineBorderId = -1;
            unassigned.push(a);
          }
        }

        // If any active border has 0 defenders while another border has >= 2 armies, peel the closest army to cover the open border!
        if (kBorders.length > 1 && frontArmies.length >= kBorders.length) {
          for (let i = 0; i < kBorders.length; i++) {
            const bi = kBorders[i];
            if (assignedStr.get(bi) > 0) continue;
            // Find border with >= 2 armies and pull one
            const donorBi = kBorders.find((db) => frontArmies.filter((a) => a.frontlineBorderId === db).length >= 2);
            if (donorBi != null) {
              const donorArmy = frontArmies.find((a) => a.frontlineBorderId === donorBi);
              if (donorArmy) {
                assignedStr.set(donorBi, assignedStr.get(donorBi) - donorArmy.liveCount);
                donorArmy.frontlineBorderId = -1;
                unassigned.push(donorArmy);
              }
            }
          }
        }

        // Greedily assign each unassigned army to the border with lowest (assignedStrength / borderWeight) ratio (biasing proximity!)
        for (let i = 0; i < unassigned.length; i++) {
          const a = unassigned[i];
          let bestBi = kBorders[0];
          let bestScore = Infinity;
          for (let j = 0; j < kBorders.length; j++) {
            const bi = kBorders[j];
            const b = borders[bi];
            const bW = b.nationA === k ? borderTotalW[bi][0] : borderTotalW[bi][1];
            const ratio = assignedStr.get(bi) / bW;
            const midT = b.tiles[b.tiles.length >> 1];
            const distPenalty = Math.hypot(midT.x - a.x, midT.z - a.z) * 0.015;
            const score = ratio + (assignedStr.get(bi) === 0 ? -1000 : 0) + distPenalty;
            if (score < bestScore) { bestScore = score; bestBi = bi; }
          }
          a.frontlineBorderId = bestBi;
          a.frontlinePairKey = borders[bestBi].pairKey;
          assignedStr.set(bestBi, assignedStr.get(bestBi) + a.liveCount);
        }
      }

      // Step 3 & Step 4: Anti-Crossing Geometric Ordering + Contiguous Sector Partition + 32-Post Inverse-CDF Sampling!
      for (let bi = 0; bi < borders.length; bi++) {
        const b = borders[bi];
        const tiles = b.tiles;
        const M = tiles.length;
        if (M === 0) continue;

        for (let side = 0; side < 2; side++) {
          const nationId = side === 0 ? b.nationA : b.nationB;
          const isA = side === 0;
          const sign = isA ? 1 : -1;

          const sideArmies = this.armies.filter((a) => a && a.liveCount > 0 && a.kingdomId === nationId && a.order === 'frontline' && a.frontlineBorderId === bi);
          if (!sideArmies.length) continue;

          // 3A. Anti-Crossing Geometric Sort: project each army onto nearest tile index along border polyline!
          const proj = sideArmies.map((a) => {
            let bestIdx = 0, bestD2 = Infinity;
            for (let ti = 0; ti < M; ti++) {
              const dx = tiles[ti].x - a.x, dz = tiles[ti].z - a.z;
              const d2 = dx * dx + dz * dz;
              if (d2 < bestD2) { bestD2 = d2; bestIdx = ti; }
            }
            return { army: a, projIdx: bestIdx };
          });
          proj.sort((p1, p2) => (p1.projIdx - p2.projIdx) || (p1.army.id - p2.army.id));

          // 3B. Build Cumulative Weight Array `cumW[0..M]` across tiles
          const cumW = new Float32Array(M + 1);
          for (let ti = 0; ti < M; ti++) {
            cumW[ti + 1] = cumW[ti] + (isA ? tiles[ti].weightA : tiles[ti].weightB);
          }
          const totalW = cumW[M] || 1;
          let totalStr = 0;
          for (let k = 0; k < proj.length; k++) totalStr += Math.max(40, proj[k].army.liveCount);

          // 3C. Partition [0, totalW] into contiguous non-overlapping sectors proportional to army strength!
          let wCursor = 0;
          for (let k = 0; k < proj.length; k++) {
            const a = proj[k].army;
            const share = Math.max(40, a.liveCount) / totalStr;
            const wLo = wCursor;
            const wHi = (k === proj.length - 1) ? totalW : Math.min(totalW, wCursor + totalW * share);
            wCursor = wHi;

            // Map weight interval [wLo, wHi] -> tile span [tStart..tEnd] & 32 Inverse-CDF Weighted Posts!
            let tStart = 0, tEnd = M - 1;
            for (let ti = 0; ti < M; ti++) {
              if (cumW[ti + 1] >= wLo) { tStart = ti; break; }
            }
            for (let ti = tStart; ti < M; ti++) {
              tEnd = ti;
              if (cumW[ti + 1] >= wHi - 1e-4) break;
            }
            a.frontSectorStart = tStart;
            a.frontSectorEnd = tEnd;

            // Sample 32 Inverse-CDF posts so dense enemy threats & highway chokes automatically get MORE soldiers!
            const P = 32;
            const pX = a.frontPostX, pZ = a.frontPostZ, nX = a.frontNormX, nZ = a.frontNormZ;
            let bestSpearW = -1, bestSpearIdx = 16;
            let sumPx = 0, sumPz = 0;
            let tScan = tStart;

            for (let p = 0; p < P; p++) {
              const targetW = wLo + ((p + 0.5) / P) * Math.max(1e-4, wHi - wLo);
              while (tScan < M - 1 && cumW[tScan + 1] < targetW) tScan++;
              const w0 = cumW[tScan], w1 = cumW[tScan + 1];
              const frac = clamp((targetW - w0) / Math.max(1e-4, w1 - w0), 0, 1);
              const t0 = tiles[tScan];
              const t1 = tiles[Math.min(M - 1, tScan + 1)];
              const bx = t0.x + (t1.x - t0.x) * frac;
              const bz = t0.z + (t1.z - t0.z) * frac;
              let fnx = (t0.nxA + (t1.nxA - t0.nxA) * frac) * sign;
              let fnz = (t0.nzA + (t1.nzA - t0.nzA) * frac) * sign;
              const fl = Math.hypot(fnx, fnz) || 1;
              fnx /= fl; fnz /= fl;

              // Stage post 16m on friendly side of the border (verified passable!)
              let px = bx + fnx * 16.0;
              let pz = bz + fnz * 16.0;
              if (this.world.terrain.isBlocked(px, pz, 5.0)) {
                px = bx + fnx * 6.0;
                pz = bz + fnz * 6.0;
                if (this.world.terrain.isBlocked(px, pz, 4.0)) { px = bx; pz = bz; }
              }
              pX[p] = px;
              pZ[p] = pz;
              // Outward facing normal points AT ENEMY (-fnx, -fnz)!
              nX[p] = -fnx;
              nZ[p] = -fnz;
              sumPx += px; sumPz += pz;

              const tw = isA ? t0.weightA : t0.weightB;
              if (tw > bestSpearW) { bestSpearW = tw; bestSpearIdx = p; }
            }

            a.frontPostCount = P;
            a.frontSpearPostIdx = bestSpearIdx;
            const midX = sumPx / P;
            const midZ = sumPz / P;
            a.frontSectorMidX = midX;
            a.frontSectorMidZ = midZ;

            // Store clean polyline along assigned sector for glowing HOI4 Frontline Assignment Strip in 3D View!
            const secPts = [];
            for (let ti = tStart; ti <= tEnd; ti++) {
              const t = tiles[ti];
              secPts.push([t.x + t.nxA * sign * 11.0, t.z + t.nzA * sign * 11.0]);
            }
            if (secPts.length === 1) {
              secPts.push([pX[0], pZ[0]], [pX[P - 1], pZ[P - 1]]);
            }
            a.frontSectorPts = secPts;

            // If army is still in rear (far from its assigned sector), route smoothly via A* stone highway to sector midpoint!
            const distMid = Math.hypot(a.x - midX, a.z - midZ);
            if (distMid > 210 && Math.hypot(a.goalX - midX, a.goalZ - midZ) > 95) {
              const dest = this._findNearestPassable(midX, midZ);
              this._planArmyRoute(a, dest.x, dest.z);
            }
          }
        }
      }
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

    /**
     * V1.2 PERSISTENT MULTI-STOP WHITE-CROSS SUPPLY WAGONS (Gemini02 v9.51.0 faithful!)
     * - Drawn physically from city warehouses (`city.stock`, produced by living civilians & city workshops!).
     * - ONE Supply Wagon sequentially feeds MANY frontline armies (refilling Yellow Bar + Arrows + Reinforcements)
     *   until Purple Cargo runs low, then shuttles back to a friendly city warehouse to reload!
     */
    _spawnSupplyWagon(kingdomId, city, targetArmy) {
      const kd = this.kingdoms[kingdomId];
      if (!kd || !city) return null;
      const doc = kd.doctrine || {};
      const maxCargo = doc.wagonCargo || 1100;
      const takeFood = Math.min(maxCargo, Math.max(0, city.stock.food * 0.50));
      const takeSword = Math.min(36, Math.max(0, city.stock.sword * 0.25));
      const takeBow = Math.min(54, Math.max(0, city.stock.bow * 0.25));
      city.stock.food = Math.max(0, city.stock.food - takeFood);
      city.stock.sword = Math.max(0, city.stock.sword - takeSword);
      city.stock.bow = Math.max(0, city.stock.bow - takeBow);

      const cargoNow = Math.max(220, takeFood);
      const startPt = this._pickCityMusterPoint(city, false, this._nextConvoyId, targetArmy ? targetArmy.x : 0, targetArmy ? targetArmy.z : 0);
      const destX = targetArmy ? targetArmy.x : startPt.x;
      const destZ = targetArmy ? targetArmy.z : startPt.z;
      const pts = this.world.navGrid.findPath(startPt.x, startPt.z, destX, destZ) || [[startPt.x, startPt.z], [destX, destZ]];

      const wagon = {
        id: this._nextConvoyId++,
        kingdomId,
        isSupplyWagon: true,
        homeCityId: city.id,
        fromCityId: city.id,
        fromCityName: city.name,
        targetArmyId: targetArmy ? targetArmy.id : -1,
        state: takeFood >= 160 ? 'delivering' : 'waiting_factory',
        x: startPt.x,
        z: startPt.z,
        heading: Math.atan2(destX - startPt.x, destZ - startPt.z),
        pathPts: pts,
        pathIdx: 1,
        speed: doc.wagonSpeed || 32.0,
        hp: 100,
        maxHp: 100,
        org: 100,
        maxOrg: 100,
        cargo: Math.round(cargoNow),
        maxCargo,
        foodCargo: Math.round(cargoNow),
        swordCargo: Math.round(takeSword),
        bowCargo: Math.round(takeBow),
        servedCount: 0,
        totalDelivered: 0,
        replanCd: 0,
        alive: true,
        raided: false,
      };
      this.convoys.push(wagon);
      return wagon;
    }

    /** Ensure each Kingdom maintains its doctrinal White-Cross Supply Wagon fleet (rebuilding lost wagons from friendly cities!) */
    _ensureKingdomSupplyWagons() {
      for (let k = 0; k < this.kingdoms.length; k++) {
        const kd = this.kingdoms[k];
        const wantCnt = (kd.doctrine && kd.doctrine.wagonCount) || 3;
        const curCnt = this.convoys.filter((w) => w.alive && w.kingdomId === k).length;
        if (curCnt >= wantCnt) continue;
        const kCities = this.cities
          .filter((c) => c.kingdomId === k && !c.underSiege)
          .sort((a, b) => b.stock.food - a.stock.food);
        if (!kCities.length) continue;
        const fieldArmies = this.armies.filter((a) => a.kingdomId === k && a.liveCount > 20 && a.order !== 'garrison');
        for (let n = curCnt; n < wantCnt; n++) {
          const src = kCities[n % kCities.length];
          const tgt = fieldArmies[n % Math.max(1, fieldArmies.length)] || null;
          this._spawnSupplyWagon(k, src, tgt);
        }
      }
    }

    /** Redirect nearest idle/delivering Supply Wagon to assist an army (or spawn one if under fleet cap) */
    dispatchSupplyConvoy(army) {
      if (!army) return null;
      const myWagons = this.convoys.filter((w) => w.alive && w.kingdomId === army.kingdomId && w.state === 'delivering' && w.cargo > 140);
      if (myWagons.length > 0) {
        myWagons.sort((a, b) => Math.hypot(a.x - army.x, a.z - army.z) - Math.hypot(b.x - army.x, b.z - army.z));
        const w = myWagons[0];
        w.targetArmyId = army.id;
        w.pathPts = this.world.navGrid.findPath(w.x, w.z, army.x, army.z) || [[w.x, w.z], [army.x, army.z]];
        w.pathIdx = 1;
        return w;
      }
      const src = this.cities
        .filter((c) => c.kingdomId === army.kingdomId && !c.underSiege)
        .sort((a, b) => b.stock.food - a.stock.food)[0];
      return src ? this._spawnSupplyWagon(army.kingdomId, src, army) : null;
    }

    /** Bootstrap vivid V1.2 Factory-Logistics + Theater Commander + HOI4 Frontline 3-Kingdom Campaign! */
    _bootstrapOpeningCampaign() {
      const forwardCorps = [];
      for (let k = 0; k < 3; k++) {
        const cap = this.cities.find((c) => c.kingdomId === k && c.role === 'capital');
        const town = this.cities.find((c) => c.kingdomId === k && c.role === 'town');
        const fort = this.cities.find((c) => c.kingdomId === k && c.role === 'fortress');
        const isBlue = (k === 1);

        // 1. Forward HOI4 Frontline Corps (immediately arrayed along the dual-color border on Day 1!)
        if (fort) {
          const frontCorps = this.draftArmy(fort.id, 'balanced', {
            name: `${this.kingdoms[k].shortName}前线第1军团`,
            size: isBlue ? 560 : 480,
            mix: isBlue ? [0.48, 0.38, 0.14] : [0.55, 0.27, 0.18],
            freeSpawn: true, silent: true, noAutoFrontline: true,
            order: 'frontline', tacticRole: 'frontline', frontlineOffensive: isBlue,
          });
          if (frontCorps) forwardCorps.push(frontCorps);
        }
        // 2. Theater Spearhead / Siege Assault Corps (Blue fields masterwork longbow + steel assault legion!)
        if (cap) {
          const enemyNear = this.cities
            .filter((c) => c.kingdomId !== k)
            .sort((a, b) => Math.hypot(a.x - cap.x, a.z - cap.z) - Math.hypot(b.x - cap.x, b.z - cap.z))[0];
          const spear = this.draftArmy(cap.id, isBlue ? 'siege' : 'balanced', {
            name: `${this.kingdoms[k].shortName}主攻破城军`,
            size: isBlue ? 720 : 520,
            mix: isBlue ? [0.52, 0.36, 0.12] : [0.58, 0.26, 0.16],
            freeSpawn: true, silent: true, noAutoFrontline: true,
            order: 'besiege', tacticRole: 'spearhead',
            preferX: enemyNear ? enemyNear.x : 0, preferZ: enemyNear ? enemyNear.z : 0,
          });
          if (spear && enemyNear) {
            this.orderArmyBesiege(spear.id, enemyNear.id);
          }
        }
        // 3. Town Fast Cavalry Wing (flanking archers & intercepting enemy Supply Wagons!)
        if (town) {
          const frontB = this._pickFrontlineSlotFor(k, 1, town.x, town.z, (k + 2) % 3);
          this.draftArmy(town.id, 'cavalry', {
            name: `${this.kingdoms[k].shortName}铁骑侧翼`,
            size: isBlue ? 420 : 320,
            freeSpawn: true, silent: true, noAutoFrontline: true,
            order: 'frontline', tacticRole: 'flank', frontlineOffensive: true,
            preferX: frontB.x, preferZ: frontB.z,
          });
        }
        // 4. Border Fortress Wall Garrison (archers mount stone battlements!)
        if (fort) {
          this.draftArmy(fort.id, 'garrison', { size: 220, freeSpawn: true, silent: true, order: 'garrison', tacticRole: 'garrison' });
        }
      }

      // Run HOI4 Frontline Allocation Planner immediately so every kingdom's borders are cleanly partitioned into weighted sectors!
      this._runHOI4FrontlinePlanner();

      // Stage the 3 Forward Frontline Corps directly onto their 32 Inverse-CDF weighted border posts so the HOI4 line is vividly visible from Frame 1!
      for (let fi = 0; fi < forwardCorps.length; fi++) {
        const a = forwardCorps[fi];
        if (!a || a.frontPostCount <= 0) continue;
        const pCnt = a.frontPostCount;
        for (let i = 0; i < this.swarm.highWater; i++) {
          if (!this.swarm.alive[i] || this.swarm.armyId[i] !== a.id) continue;
          const rank = this.swarm.slotRank[i];
          const ut = this.swarm.unitType[i];
          const pIdx = rank % pCnt;
          const depth = (rank / pCnt) | 0;
          const fnx = a.frontNormX[pIdx], fnz = a.frontNormZ[pIdx];
          const tanX = -fnz, tanZ = fnx;
          const lat = (((rank * 37) % 11) - 5) * 1.4;
          const back = ut === 1 ? (22 + depth * 2.8) : (ut === 2 ? (24 + depth * 3.0) : (depth * 2.7));
          const tx = a.frontPostX[pIdx] + tanX * lat - fnx * back;
          const tz = a.frontPostZ[pIdx] + tanZ * lat - fnz * back;
          if (!this.swarm.isPointObstructed(tx, tz)) {
            this.swarm.x[i] = tx;
            this.swarm.z[i] = tz;
            this.swarm.heading[i] = Math.atan2(fnx, fnz);
          }
        }
        a.x = a.frontSectorMidX; a.z = a.frontSectorMidZ;
        a.anchorX = a.x; a.anchorZ = a.z;
        a.goalX = a.x; a.goalZ = a.z;
        a.stance = a.frontlineOffensive ? 'FRONTLINE_PUSH' : 'FRONTLINE_HOLD';
      }

      // Apply default Tech Asymmetry (Blue masterwork bows & steel) & spawn persistent White-Cross Supply Wagon fleets (3/5/3)!
      this.setTechAsymmetry(this.techAsymmetry);
      this._ensureKingdomSupplyWagons();

      // Run Theater Commanders immediately so Curved Offensive Arrows & Assault Corps are live from Frame 1!
      this._updateTheaterCommanders();
      this._runHOI4FrontlinePlanner();
      this._updateArmyTacticsAndFrontArcs(0.4);
      if (this.world.territory && this.world.territory.recomputeSupplyField) {
        this.world.territory.recomputeSupplyField(this.cities, this.armies, this.schema.SUPPLY_CONSTANTS);
      }

      this._recomputeNationalEconomy(0);
      this.swarm.step(0.016, this.armiesById, this.convoys);
      this._recordHistoryPoint();
      this.pushEvent('🏭⚔️ 【工厂后勤兵推开局】城内农夫/铁匠/制弓户实产入库 → 白十字拉货马车往返前线逐队补给黄条 → 三国战区将军自主规划主攻箭头推线攻城！', 'war');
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

    /** One-click Scenario (M4): Two opposing armies deploy Dynamic Frontline Arcs across open valley plain (Inf Shieldwall + Archers + Cav Flanks)! */
    triggerFrontlineClashScenario() {
      const k0 = this.playerKingdomId >= 0 ? this.playerKingdomId : 0;
      const k1 = (k0 + 1) % 3;
      const c0 = this.cities.find((c) => c.kingdomId === k0) || this.cities[0];
      const c1 = this.cities.find((c) => c.kingdomId === k1) || this.cities[3];
      const mid = this._findNearestPassable((c0.x + c1.x) * 0.5, (c0.z + c1.z) * 0.5);

      const a0 = this.draftArmy(c0.id, 'balanced', { name: `${this.kingdoms[k0].shortName}战线主力`, size: 620, freeSpawn: true, silent: true });
      const a1 = this.draftArmy(c1.id, 'balanced', { name: `${this.kingdoms[k1].shortName}迎击军团`, size: 620, freeSpawn: true, silent: true });
      if (!a0 || !a1) return null;

      // Place opposing armies ~145m apart across the valley so both immediately fan into DEPLOY -> ENGAGE shieldwall arcs!
      const p0 = this._findNearestPassable(mid.x - 72, mid.z);
      const p1 = this._findNearestPassable(mid.x + 72, mid.z);
      for (let i = 0; i < this.swarm.highWater; i++) {
        if (!this.swarm.alive[i]) continue;
        if (this.swarm.armyId[i] === a0.id) {
          this.swarm.x[i] = p0.x + (this.swarm._rand() - 0.5) * 24;
          this.swarm.z[i] = p0.z + (this.swarm._rand() - 0.5) * 44;
        } else if (this.swarm.armyId[i] === a1.id) {
          this.swarm.x[i] = p1.x + (this.swarm._rand() - 0.5) * 24;
          this.swarm.z[i] = p1.z + (this.swarm._rand() - 0.5) * 44;
        }
      }
      a0.x = p0.x; a0.z = p0.z;
      a1.x = p1.x; a1.z = p1.z;
      this.orderArmyAttack(a0.id, a1.id, false);
      this.orderArmyAttack(a1.id, a0.id, false);
      this._updateArmyTacticsAndFrontArcs(0.4);
      this.pushEvent(`⚔️ 【战线迎击演习】${a0.name} 与 ${a1.name} 在山谷平原列阵展开：步兵盾墙抗线、长弓后排齐射、重骑两翼迂回！`, 'war');
      return { a0, a1, center: mid };
    }

    /** One-click Scenario (M3): Heavy Siege Army assaults walled Fortress Gate defended by Wall Battlement Archers -> Gate Breach -> Cobblestone Street Combat! */
    triggerWallSiegeScenario() {
      const k0 = this.playerKingdomId >= 0 ? this.playerKingdomId : 0;
      const myCity = this.cities.find((c) => c.kingdomId === k0) || this.cities[0];
      const tgtFort = this.cities.find((c) => c.kingdomId !== k0 && c.role === 'fortress' && c.fortification && c.fortification.gates.length)
        || this.cities.find((c) => c.kingdomId !== k0 && c.fortification && c.fortification.gates.length);
      if (!tgtFort) return null;

      const gate = tgtFort.fortification.gates[0];
      gate.breached = false;
      gate.hp = Math.round(gate.maxHp * 0.45); // Already battered partway so player watches active gate-breaching + wall archer volleys immediately!
      this.swarm.gateBreachedDirty = true;

      // Ensure fortress has active wall-top garrison archers!
      const defGarrison = this.draftArmy(tgtFort.id, 'garrison', { name: `${tgtFort.name}城防弓兵`, size: 220, freeSpawn: true, silent: true });
      const siegeForce = this.draftArmy(myCity.id, 'siege', { name: `${this.kingdoms[k0].shortName}破门攻城军`, size: 560, freeSpawn: true, silent: true });
      if (!siegeForce) return null;

      const ax = gate.x + gate.nx * 24;
      const az = gate.z + gate.nz * 24;
      for (let i = 0; i < this.swarm.highWater; i++) {
        if (!this.swarm.alive[i]) continue;
        if (this.swarm.armyId[i] === siegeForce.id) {
          this.swarm.x[i] = ax + (this.swarm._rand() - 0.5) * 18;
          this.swarm.z[i] = az + (this.swarm._rand() - 0.5) * 18;
        }
      }
      siegeForce.x = ax; siegeForce.z = az;
      this.orderArmyBesiege(siegeForce.id, tgtFort.id);
      this._updateArmyTacticsAndFrontArcs(0.4);
      this.pushEvent(`🏰 【破门攻城演习】${siegeForce.name} 抵近【${tgtFort.name}】城门强攻！守城弓手登墙垛齐射压制，破门后将沿石板街巷逐点夺城！`, 'war');
      return { siegeForce, defGarrison, city: tgtFort, gate };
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

      // Each of the 9 city-states musters field corps OUTSIDE city gates -> 30,000 soldiers auto-allocated across ALL HOI4 Frontlines!
      const planByRole = {
        capital:  [
          { tpl: 'balanced', size: 2400, offensive: true },
          { tpl: 'cavalry',  size: 1600, offensive: true },
        ],
        town: [
          { tpl: 'siege',    size: 1850, offensive: true },
          { tpl: 'cavalry',  size: 1150, offensive: false },
        ],
        fortress: [
          { tpl: 'balanced', size: 3000, offensive: true },
        ],
      };

      const slotCursor = [0, 0, 0];
      for (let ci = 0; ci < this.cities.length; ci++) {
        const city = this.cities[ci];
        const specs = planByRole[city.role] || planByRole.fortress;
        for (let s = 0; s < specs.length; s++) {
          const sp = specs[s];
          const kIdx = city.kingdomId;
          const fSlot = this._pickFrontlineSlotFor(kIdx, slotCursor[kIdx]++, city.x, city.z);
          this.draftArmy(city.id, sp.tpl, {
            size: sp.size,
            freeSpawn: true,
            silent: true,
            noAutoFrontline: true,
            order: 'frontline',
            frontlineOffensive: sp.offensive,
            preferX: fSlot.x,
            preferZ: fSlot.z,
          });
        }
      }

      // Immediately run HOI4 Frontline Allocation Planner across all 15 armies (anti-crossing + threat-weighted sectors!)
      this._runHOI4FrontlinePlanner();
      this._updateArmyTacticsAndFrontArcs(0.4);
      if (this.world.territory && this.world.territory.recomputeSupplyField) {
        this.world.territory.recomputeSupplyField(this.cities, this.armies, this.schema.SUPPLY_CONSTANTS);
      }

      // Launch active convoys for front armies (full rations — NO food penalty!)
      for (let i = 0; i < this.armies.length; i += 3) {
        this.dispatchSupplyConvoy(this.armies[i]);
      }

      this.swarm.step(0.016, this.armiesById, this.convoys);
      this._recomputeNationalEconomy(0);
      this.pushEvent(`⚡ 【3万人 HOI4 前线压测】全图实装 ${this.swarm.activeCount.toLocaleString()} 名真 1人1点 士兵，15 支军团按防交叉加权算法全线开赴双色战线！`, 'war');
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

        // Realistic per-day output tied to city buildings + specialty + conscription law + Factory Production Mode!
        const bc = c.buildingCounts;
        const pMode = (this.schema.getCityProdMode ? this.schema.getCityProdMode(c.prodMode) : null) || { mult: { food: 1, sword: 1, bow: 1, horse: 1 } };
        const pm = pMode.mult || { food: 1, sword: 1, bow: 1, horse: 1 };
        const popScale = c.pop / 2200;
        const foodGross = (44 + bc.farm * 11.5 + bc.granary * 7.5 + (c.specialty === 'granary' ? 48 : 0)) * popScale * law.foodProdMult * (doc.foodProd || 1) * pm.food * wf * siegeFreeze;
        const civilianFoodUse = c.pop * 0.011;
        const foodNet = foodGross - civilianFoodUse;

        const swordProd = (8 + bc.forge * 4.5 + (c.specialty === 'forge' ? 15 : 0)) * popScale * law.armsProdMult * (doc.swordProd || 1) * pm.sword * wf * siegeFreeze;
        const bowProd   = (7 + bc.fletcher * 4.2 + (c.specialty === 'fletcher' ? 15 : 0)) * popScale * law.armsProdMult * (doc.bowProd || 1) * pm.bow * wf * siegeFreeze;
        const horseProd = (3.2 + bc.stable * 2.8 + (c.specialty === 'stables' ? 10 : 0)) * popScale * law.armsProdMult * (doc.horseProd || 1) * pm.horse * wf * siegeFreeze;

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

      // Subtract realistic live army daily ration consumption from Kingdom net food rate!
      for (let i = 0; i < this.armies.length; i++) {
        const a = this.armies[i];
        const burnPerDay = (a.infCount * 0.0085 + a.arcCount * 0.0075 + a.cavCount * 0.0135) * 6.0;
        this.kingdoms[a.kingdomId].netRate.food -= burnPerDay;
      }
    }

    /**
     * V1.1 M3/M4: Compute 5-State Tactical Stance FSM + Zero-GC 9-Point Terrain-Clipped Frontline Arc + Siege Gate/Street Targets!
     * Runs every 0.4s sim time (<0.15ms total).
     */
    _updateArmyTacticsAndFrontArcs(dt) {
      const terrain = this.world.terrain;

      for (let i = 0; i < this.armies.length; i++) {
        const a = this.armies[i];
        if (!a || a.liveCount <= 0) continue;

        a.siegeGatePos = null;
        a.siegeEntryGate = null;
        a.streetTargetPos = null;
        a.flankTargetX = null;
        a.flankTargetZ = null;

        // 1. Explicit Retreat order ONLY (NEVER auto-retreat back to city just because yellow bar or morale dipped!)
        if (a.order === 'retreat') {
          a.stance = 'RETREAT';
          a.frontSpanM = 0;
          continue;
        }

        // 2. M3 Real 3-Stage Siege Handling (ApproachGate -> BreachGate -> StreetCombat -> CaptureNodes!)
        let siegeCity = null;
        if (a.order === 'besiege' && a.targetCityId >= 0) {
          const tc = this.cities[a.targetCityId];
          if (tc && tc.kingdomId !== a.kingdomId) siegeCity = tc;
        }
        if (!siegeCity) {
          // Also enter siege stance if right outside an enemy city wall
          for (let ci = 0; ci < this.cities.length; ci++) {
            const c = this.cities[ci];
            if (c.kingdomId === a.kingdomId || !c.fortification) continue;
            if (Math.hypot(a.x - c.x, a.z - c.z) < c.fortification.maxRadius + 85) {
              siegeCity = c;
              break;
            }
          }
        }

        if (siegeCity && siegeCity.fortification && siegeCity.fortification.gates.length > 0) {
          const fort = siegeCity.fortification;
          const distCenter = Math.hypot(a.x - siegeCity.x, a.z - siegeCity.z);
          if (distCenter < fort.maxRadius + 160) {
            const breachedGates = fort.gates.filter((g) => g.breached);
            if (breachedGates.length === 0) {
              // Stage 1 & 2: Funnel cleanly onto nearest closed City Gate & batter it open!
              let bestG = fort.gates[0], bestD = Infinity;
              for (let gi = 0; gi < fort.gates.length; gi++) {
                const g = fort.gates[gi];
                const d = Math.hypot(a.x - g.x, a.z - g.z);
                if (d < bestD) { bestD = d; bestG = g; }
              }
              a.stance = 'SIEGE_GATE';
              a.siegeGatePos = { x: bestG.x, z: bestG.z, nx: bestG.nx, nz: bestG.nz };
              a.wpX = bestG.x + bestG.nx * 10;
              a.wpZ = bestG.z + bestG.nz * 10;
              a.dirX = -bestG.nx;
              a.dirZ = -bestG.nz;
              a.frontSpanM = 0;

              // Steady physical siege-ram battering when infantry/cavalry press against the closed gate!
              if (bestD < 78 && (a.infCount + a.cavCount) > 15) {
                const kdDoc = (this.kingdoms[a.kingdomId] && this.kingdoms[a.kingdomId].doctrine) || {};
                const ramDmg = (34 + Math.sqrt(a.infCount + a.cavCount) * 5.4) * dt * (kdDoc.infBonus || 1.0) * (0.45 + 0.55 * a.supplyRatio);
                bestG.hp = Math.max(0, bestG.hp - ramDmg);
                if (bestG.hp <= 0 && !bestG.breached) {
                  bestG.breached = true;
                  this.swarm.gateBreachedDirty = true;
                  this.pushEvent(`💥 【城门告破】${a.name} 撞破【${siegeCity.name}】城门！重步沿石板主街涌入展开巷战！`, 'war');
                }
              }
              continue;
            } else {
              // Stage 3: Gate Breached -> Pour through broken gate & capture cobblestone street nodes -> Central Keep!
              let entryGate = breachedGates[0], bestGD = Infinity;
              for (let gi = 0; gi < breachedGates.length; gi++) {
                const g = breachedGates[gi];
                const d = Math.hypot(a.x - g.x, a.z - g.z);
                if (d < bestGD) { bestGD = d; entryGate = g; }
              }
              // Pick nearest uncaptured street node (capture inner gate streets first, then Central Keep Plaza!)
              const uncaptured = fort.captureNodes.filter((n) => n.ownerNation !== a.kingdomId);
              let tgtNode = uncaptured.find((n) => !n.isCore) || uncaptured[0] || fort.captureNodes[0];
              if (uncaptured.length > 1) {
                uncaptured.sort((n1, n2) => {
                  const s1 = Math.hypot(n1.x - a.x, n1.z - a.z) + (n1.isCore ? 28 : 0);
                  const s2 = Math.hypot(n2.x - a.x, n2.z - a.z) + (n2.isCore ? 28 : 0);
                  return s1 - s2;
                });
                tgtNode = uncaptured[0];
              }
              a.stance = 'STREET_ASSAULT';
              a.siegeEntryGate = {
                x: entryGate.x, z: entryGate.z, nx: entryGate.nx, nz: entryGate.nz,
                cx: siegeCity.x, cz: siegeCity.z, rad: fort.avgRadius,
              };
              a.streetTargetPos = { x: tgtNode.x, z: tgtNode.z };
              a.wpX = a.streetTargetPos.x;
              a.wpZ = a.streetTargetPos.z;
              const sdx = a.wpX - a.x, sdz = a.wpZ - a.z;
              const sdl = Math.hypot(sdx, sdz) || 1;
              a.dirX = sdx / sdl;
              a.dirZ = sdz / sdl;
              a.frontSpanM = 0;
              continue;
            }
          }
        }

        // 2B. V1.1.3 HOI4 Assigned Frontline Stance (`FRONTLINE_HOLD` / `FRONTLINE_PUSH`) when army arrives in its border sector!
        if (a.order === 'frontline' && a.frontPostCount > 0) {
          let minPostD = Infinity;
          for (let p = 0; p < a.frontPostCount; p += 4) {
            const d = Math.hypot(a.frontPostX[p] - a.x, a.frontPostZ[p] - a.z);
            if (d < minPostD) minPostD = d;
          }
          const distMid = Math.hypot(a.frontSectorMidX - a.x, a.frontSectorMidZ - a.z);
          if (minPostD <= 245 || distMid <= 245) {
            a.stance = a.frontlineOffensive ? 'FRONTLINE_PUSH' : 'FRONTLINE_HOLD';
            a.frontSpanM = 0;
            const midIdx = a.frontPostCount >> 1;
            a.dirX = a.frontNormX[midIdx] || 1;
            a.dirZ = a.frontNormZ[midIdx] || 0;
            continue;
          }
        }

        // 3. M4 Open-Field Encounter Detection -> Dynamic Terrain-Clipped Frontline Arc (`DEPLOY` / `ENGAGE` / `FLANK_EXPLOIT`)!
        let nearestEnemy = null;
        let nearestD = 295;
        for (let j = 0; j < this.armies.length; j++) {
          const other = this.armies[j];
          if (!other || other.liveCount < 20 || other.kingdomId === a.kingdomId) continue;
          const d = Math.hypot(other.x - a.x, other.z - a.z);
          if (d < nearestD) { nearestD = d; nearestEnemy = other; }
        }

        if (nearestEnemy) {
          const dx = nearestEnemy.x - a.x, dz = nearestEnemy.z - a.z;
          const dl = Math.hypot(dx, dz) || 1;
          const fx = dx / dl, fz = dz / dl;
          const px = -fz, pz = fx; // perpendicular axis for battleline spread

          const cavRatio = a.cavCount / Math.max(1, a.liveCount);
          if (cavRatio >= 0.45 && (a.order === 'flank' || a.order === 'raid_convoy' || nearestEnemy.inCombat)) {
            a.stance = 'FLANK_EXPLOIT';
            const enFx = nearestEnemy.frontDirX || (-fx);
            const enFz = nearestEnemy.frontDirZ || (-fz);
            // Aim directly behind enemy frontline (where enemy longbowmen stand!)
            a.flankTargetX = nearestEnemy.x - enFx * 34;
            a.flankTargetZ = nearestEnemy.z - enFz * 34;
          } else if (nearestD <= 165 || a.inCombat) {
            a.stance = 'ENGAGE';
          } else {
            a.stance = 'DEPLOY';
          }

          // Probe terrain left & right from advancing battlefront anchor so shieldwalls march boldly into contact in formation!
          const isHolding = a.order === 'garrison';
          const advanceLead = isHolding
            ? Math.min(22, Math.max(0, nearestD * 0.22))
            : Math.min(68, Math.max(18, nearestD * 0.48));
          const anchorX = a.x + fx * advanceLead;
          const anchorZ = a.z + fz * advanceLead;
          const idealHalf = clamp(Math.sqrt(a.infCount + a.arcCount + 40) * 3.8, 30, 128);

          let leftSpan = 12;
          for (let s = 12; s <= idealHalf; s += 10) {
            if (terrain.isBlocked(anchorX - px * s, anchorZ - pz * s, 6.5)) break;
            leftSpan = s;
          }
          let rightSpan = 12;
          for (let s = 12; s <= idealHalf; s += 10) {
            if (terrain.isBlocked(anchorX + px * s, anchorZ + pz * s, 6.5)) break;
            rightSpan = s;
          }

          const totalSpan = leftSpan + rightSpan;
          const bowAmt = Math.min(12, totalSpan * 0.07);
          const fPts = a.frontPts;
          for (let k = 0; k < 9; k++) {
            const u = k / 8;
            const lat = -leftSpan + u * totalSpan;
            const bow = Math.sin(u * Math.PI) * bowAmt;
            fPts[k * 2]     = anchorX + px * lat + fx * bow;
            fPts[k * 2 + 1] = anchorZ + pz * lat + fz * bow;
          }
          a.frontDirX = fx;
          a.frontDirZ = fz;
          a.frontSpanM = totalSpan;
          a.dirX = fx;
          a.dirZ = fz;
        } else {
          a.stance = (a.order === 'flank' || a.order === 'raid_convoy') ? 'FLANK_EXPLOIT' : 'MARCH';
          a.frontSpanM = 0;
        }
      }
    }

    /** Count real live 1-point soldiers around (wx, wz) within radM using Swarm's Zero-GC spatial hash! */
    _tallySoldiersAround(wx, wz, radM) {
      const sw = this.swarm;
      const half = sw.halfM, invC = 1 / sw.cellM, maxG = 119;
      const cgx = clamp(Math.floor((wx + half) * invC), 0, maxG);
      const cgz = clamp(Math.floor((wz + half) * invC), 0, maxG);
      const scan = Math.max(1, Math.ceil(radM / sw.cellM));
      const r2 = radM * radM;
      const counts = [0, 0, 0];
      for (let dz = -scan; dz <= scan; dz++) {
        const gz = cgz + dz;
        if (gz < 0 || gz > maxG) continue;
        const row = gz * 120;
        for (let dx = -scan; dx <= scan; dx++) {
          const gx = cgx + dx;
          if (gx < 0 || gx > maxG) continue;
          let j = sw.cellHead[row + gx];
          while (j !== -1) {
            if (sw.alive[j] && !sw.onWall[j]) {
              const ddx = sw.x[j] - wx, ddz = sw.z[j] - wz;
              if (ddx * ddx + ddz * ddz <= r2) counts[sw.nation[j]]++;
            }
            j = sw.cellNext[j];
          }
        }
      }
      return counts;
    }

    /** Step all active field armies: waypoint marching, carried ration consumption, war-paint & 3-stage street siege! */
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

        // 1. V1.2 ZERO-STARVATION YELLOW-BAR FIELD SUPPLY MODEL (Gemini02 v9.49–v9.51 faithful!)
        // - Near friendly unbesieged city (<= 220m): ZERO drain + draws rations/arrows from city warehouse (`city.stock`)!
        // - In the field: slow realistic campaign drain (lasts 5-15+ minutes on pack rations; NEVER starves en route to frontline!).
        // - When Yellow Bar drops, combat efficiency smoothly degrades — soldiers NEVER run home; White-Cross Supply Wagons feed them!
        const locSup = this.world.territory.getSupplyAt ? this.world.territory.getSupplyAt(a.kingdomId, a.x, a.z) : 1.0;
        a.localSupply = Number(locSup.toFixed(2));
        const supCfg = this.schema.SUPPLY_CONSTANTS || { goodThreshold: 0.45, lowThreshold: 0.14 };
        a.isSupplyCut = locSup < supCfg.lowThreshold;

        let nearFriendlyCity = null;
        for (let ci = 0; ci < this.cities.length; ci++) {
          const c = this.cities[ci];
          if (c.kingdomId === a.kingdomId && !c.underSiege && Math.hypot(a.x - c.x, a.z - c.z) < 220) {
            nearFriendlyCity = c;
            break;
          }
        }

        if (nearFriendlyCity) {
          // Near friendly city warehouse: zero drain & gently top up carried provisions & quivers from physical city.stock!
          const need = Math.max(0, a.foodCap - a.foodCarried);
          if (need > 5 && nearFriendlyCity.stock.food > 25) {
            const take = Math.min(need, nearFriendlyCity.stock.food * 0.25, 220 * dt);
            nearFriendlyCity.stock.food -= take;
            a.foodCarried += take;
          }
          if (nearFriendlyCity.stock.bow > 2 && (a.reinforceCd || 0) <= 0) {
            a.reinforceCd = 4.0;
            const refilled = this.swarm.resupplyArmyFromWagon(a.id, Math.min(Math.floor(nearFriendlyCity.stock.bow), 24), 10);
            nearFriendlyCity.stock.bow = Math.max(0, nearFriendlyCity.stock.bow - refilled * 0.35);
          }
        } else {
          // Realistic slow campaign ration consumption in the field (Yellow Bar gradually drains -> fed by White-Cross Supply Wagons!)
          const terrMul = locSup >= supCfg.goodThreshold ? 0.55 : (locSup >= supCfg.lowThreshold ? 1.05 : 1.75);
          const combatMul = a.inCombat ? 1.55 : 1.0;
          const postureMul = a.order === 'garrison' ? 0.15 : 1.0;
          const burn = Math.max(0.5, a.liveCount) * 0.011 * terrMul * combatMul * postureMul * dt;
          a.foodCarried = Math.max(0, a.foodCarried - burn);
        }
        if (a.reinforceCd > 0) a.reinforceCd = Math.max(0, a.reinforceCd - dt);
        if (a._wagonFeedCd > 0) a._wagonFeedCd = Math.max(0, a._wagonFeedCd - dt);

        this._updateArmyMobility(a);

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

        // Advance virtual march anchor smoothly along A* polyline (ZERO centroid deadlock even for 3,000-man corps!)
        if (a.stance === 'SIEGE_GATE' || a.stance === 'STREET_ASSAULT' || a.stance === 'FRONTLINE_HOLD' || a.stance === 'FRONTLINE_PUSH') {
          a.anchorX = a.x;
          a.anchorZ = a.z;
        } else if (a.order !== 'raid_convoy' && a.pathPts && a.pathIdx < a.pathPts.length) {
          if (a.anchorX == null) { a.anchorX = a.x; a.anchorZ = a.z; }
          const lag = Math.hypot(a.anchorX - a.x, a.anchorZ - a.z);
          if (a.inCombat && lag > 44) {
            // Pull anchor gently back near active melee clash
            a.anchorX += (a.x - a.anchorX) * Math.min(1, dt * 1.5);
            a.anchorZ += (a.z - a.anchorZ) * Math.min(1, dt * 1.5);
          } else {
            const catchMult = a.inCombat ? 0.25 : (lag < 58 ? 1.0 : (lag < 92 ? 0.38 : 0.10));
            let moveRem = 17.5 * a.speedFactor * catchMult * dt;
            let guard = 0;
            while (moveRem > 0.05 && a.pathIdx < a.pathPts.length && guard++ < 6) {
              const wp = a.pathPts[a.pathIdx];
              const dx = wp[0] - a.anchorX;
              const dz = wp[1] - a.anchorZ;
              const dist = Math.hypot(dx, dz);
              if (dist > 0.5) {
                a.dirX = dx / dist;
                a.dirZ = dz / dist;
              }
              if (dist <= moveRem + 10) {
                a.anchorX = wp[0];
                a.anchorZ = wp[1];
                if (a.pathIdx < a.pathPts.length - 1) {
                  a.pathIdx++;
                  moveRem = Math.max(0, moveRem - dist);
                } else {
                  moveRem = 0;
                  break;
                }
              } else {
                a.anchorX += (dx / dist) * moveRem;
                a.anchorZ += (dz / dist) * moveRem;
                moveRem = 0;
              }
            }
          }
          a.wpX = a.anchorX;
          a.wpZ = a.anchorZ;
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

      // 5. V1.1 M3 Real 3-Stage Siege Resolution (Breach Gate -> Street Nodes >=60% + Central Keep -> City Capture!)
      for (let ci = 0; ci < this.cities.length; ci++) {
        const c = this.cities[ci];
        const fort = c.fortification;
        if (!fort || !fort.gates.length || !fort.captureNodes.length) continue;

        // Check gate breach status & update siege awareness when enemy armies approach walls!
        let minGateRatio = 1.0;
        let anyGateBreached = false;
        for (let gi = 0; gi < fort.gates.length; gi++) {
          const g = fort.gates[gi];
          if (g.breached) { anyGateBreached = true; minGateRatio = 0; }
          else {
            const r = g.hp / Math.max(1, g.maxHp);
            if (r < minGateRatio) minGateRatio = r;
          }
        }

        // Detect hostile pressure around wall perimeter
        let nearHostiles = 0;
        let domAtkNation = -1;
        for (let ai = 0; ai < this.armies.length; ai++) {
          const a = this.armies[ai];
          if (!a || a.liveCount < 25 || a.kingdomId === c.kingdomId) continue;
          if (Math.hypot(a.x - c.x, a.z - c.z) < fort.maxRadius + 95) {
            if (a.liveCount > nearHostiles) domAtkNation = a.kingdomId;
            nearHostiles += a.liveCount;
          }
        }
        c.underSiege = nearHostiles > 40 || anyGateBreached;
        c.siegeByKingdom = domAtkNation;

        // Update individual cobblestone street capture nodes when any gate is breached or contested!
        let enemyOwnedNodes = 0;
        const nodesByNation = [0, 0, 0];
        if (anyGateBreached || c.underSiege) {
          for (let ni = 0; ni < fort.captureNodes.length; ni++) {
            const nd = fort.captureNodes[ni];
            const tallies = this._tallySoldiersAround(nd.x, nd.z, 44);
            const curOwn = nd.ownerNation;
            const ownCnt = tallies[curOwn] || 0;
            let bestChallenger = -1, bestCnt = 0;
            for (let n = 0; n < 3; n++) {
              if (n !== curOwn && tallies[n] > bestCnt) { bestCnt = tallies[n]; bestChallenger = n; }
            }
            if (bestChallenger >= 0 && bestCnt >= 8 && bestCnt > ownCnt * 1.1) {
              const rate = clamp((bestCnt - ownCnt) / 18, 0.8, 5.5) * 20.0 * dt;
              nd.contestNation = bestChallenger;
              nd.captureProg = Math.max(0, nd.captureProg - rate);
              if (nd.captureProg <= 0) {
                nd.ownerNation = bestChallenger;
                nd.captureProg = 100;
                nd.contestNation = -1;
                this.pushEvent(`⚔️ 【街道夺控】${this.kingdoms[bestChallenger].name} 攻占【${c.name}】${nd.name}！`, 'war');
              }
            } else if (ownCnt > bestCnt && nd.captureProg < 100) {
              nd.captureProg = Math.min(100, nd.captureProg + 14.0 * dt);
            }
            if (nd.ownerNation !== c.kingdomId) {
              enemyOwnedNodes++;
              nodesByNation[nd.ownerNation]++;
            }
          }
        } else {
          // Peacetime repair of damaged gates & street order
          for (let gi = 0; gi < fort.gates.length; gi++) {
            const g = fort.gates[gi];
            if (!g.breached && g.hp < g.maxHp) g.hp = Math.min(g.maxHp, g.hp + 18 * dt);
          }
        }

        const totalNodes = fort.captureNodes.length;
        const coreNode = fort.captureNodes[0];
        const coreFlipped = coreNode.ownerNation !== c.kingdomId;
        c.capturedStreetNodes = enemyOwnedNodes;
        c.totalStreetNodes = totalNodes;
        c.gateHpPct = Math.round(minGateRatio * 100);
        c.anyGateBreached = anyGateBreached;

        if (!anyGateBreached) {
          c.siegeProgress = Math.round((1 - minGateRatio) * 30);
        } else {
          c.siegeProgress = Math.min(100, Math.round(30 + (enemyOwnedNodes / totalNodes) * 70));
        }

        // OFFICIAL CITY CAPTURE: Central Keep Plaza captured AND >= 60% of key cobblestone street nodes held!
        if (coreFlipped && (enemyOwnedNodes / totalNodes) >= 0.60) {
          const newKid = coreNode.ownerNation;
          const newK = this.kingdoms[newKid];
          c.kingdomId = newKid;
          c.siegeProgress = 0;
          c.underSiege = false;
          c.prosperity = Math.max(40, c.prosperity - 14);
          this.totalCitiesCaptured++;
          for (let ni = 0; ni < fort.captureNodes.length; ni++) {
            fort.captureNodes[ni].ownerNation = newKid;
            fort.captureNodes[ni].captureProg = 100;
            fort.captureNodes[ni].contestNation = -1;
          }
          // Rebuild gates to 65% strength for the conquering kingdom!
          for (let gi = 0; gi < fort.gates.length; gi++) {
            fort.gates[gi].breached = false;
            fort.gates[gi].hp = Math.round(fort.gates[gi].maxHp * 0.65);
          }
          // Release any besieging armies that targeted this newly conquered city so Theater Commander immediately pushes onward!
          for (let ai = 0; ai < this.armies.length; ai++) {
            const ar = this.armies[ai];
            if (ar && ar.kingdomId === newKid && ar.order === 'besiege' && ar.targetCityId === c.id) {
              ar.targetCityId = -1;
              ar.order = 'frontline';
            }
          }
          this.swarm.gateBreachedDirty = true;
          this.world.territory.onCityCaptured(c, c.kingdomId);
          this.world.territory.recompute(this.cities, 0);
          if (this.world.territory.recomputeSupplyField) {
            this.world.territory.recomputeSupplyField(this.cities, this.armies, this.schema.SUPPLY_CONSTANTS);
          }
          this._updateTheaterCommanders();
          this._runHOI4FrontlinePlanner();
          this.pushEvent(`🏰 【城邦陷落】${newK.name} 破门占街攻克【${c.name}】主堡广场！整城工厂与周边领土划归 ${newK.name}！`, 'capture');
        }
      }
    }

    /**
     * V1.2 PERSISTENT MULTI-STOP WHITE-CROSS SUPPLY WAGONS (Gemini02 v9.51.0 faithful!)
     * - ONE Supply Wagon sequentially feeds MANY frontline armies within 175m (refilling Yellow Bar + Arrows + Reinforcements)
     *   until Purple Cargo runs low (<= 85), then shuttles back to a friendly city warehouse to physically reload from `city.stock`!
     * - Drains own Yellow Stamina (`org`), auto self-refilling `+65` org from `cargo -= 65` when `org < 25`!
     */
    _stepSupplyConvoys(dt) {
      // Rebuild lost wagons on cooldown if a kingdom is below its doctrinal wagon fleet count
      for (let k = 0; k < this.kingdoms.length; k++) {
        const kd = this.kingdoms[k];
        if (kd.wagonRebuildCd > 0) kd.wagonRebuildCd = Math.max(0, kd.wagonRebuildCd - dt);
        const wantCnt = (kd.doctrine && kd.doctrine.wagonCount) || 3;
        const curCnt = this.convoys.filter((w) => w.alive && w.kingdomId === k).length;
        if (curCnt < wantCnt && kd.wagonRebuildCd <= 0) {
          const src = this.cities.filter((c) => c.kingdomId === k && !c.underSiege).sort((a, b) => b.stock.food - a.stock.food)[0];
          if (src && src.stock.food >= 200) {
            const fieldA = this.armies.find((a) => a.kingdomId === k && a.liveCount > 20 && a.order !== 'garrison');
            this._spawnSupplyWagon(k, src, fieldA || null);
            kd.wagonRebuildCd = 10.0;
          }
        }
      }

      for (let i = 0; i < this.convoys.length; i++) {
        const w = this.convoys[i];
        if (!w.alive) continue;
        const kd = this.kingdoms[w.kingdomId];
        if (w.replanCd > 0) w.replanCd = Math.max(0, w.replanCd - dt);

        // Wagon Yellow Stamina (`org`) slow drain while driving; auto self-refills +65 from own cargo when < 25!
        if (w.state === 'delivering' || w.state === 'reloading') {
          w.org = Math.max(0, w.org - 0.42 * dt);
          if (w.org < 25 && w.cargo >= 70) {
            w.org = Math.min(w.maxOrg, w.org + 65);
            w.cargo = Math.max(0, w.cargo - 65);
            w.foodCargo = Math.round(w.cargo);
          }
        }

        // ---- STATE 1: DELIVERING ALONG FRONTLINE (MULTI-STOP SEQUENTIAL FEEDING!) ----
        if (w.state === 'delivering') {
          // 1A. Opportunistically feed EVERY hungry friendly army within 175m (one wagon feeds many units!)
          for (let ai = 0; ai < this.armies.length && w.cargo > 65; ai++) {
            const f = this.armies[ai];
            if (!f || f.liveCount <= 0 || f.kingdomId !== w.kingdomId) continue;
            if ((f._wagonFeedCd || 0) > 0) continue;
            const d = Math.hypot(f.x - w.x, f.z - w.z);
            if (d <= 175 && (f.supplyRatio < 0.94 || f.avgMorale < 84)) {
              const need = Math.max(120, f.foodCap - f.foodCarried);
              const give = Math.min(need, Math.max(140, w.cargo * 0.42), 580, w.cargo);
              f.foodCarried = Math.min(f.foodCap, f.foodCarried + give);
              f._wagonFeedCd = 2.6;
              w.cargo = Math.max(0, w.cargo - give);
              w.foodCargo = Math.round(w.cargo);
              // Refill archer arrows + boost Yellow Bar (organization/morale)!
              const arrowUse = this.swarm.resupplyArmyFromWagon(f.id, Math.min(48, Math.max(18, w.bowCargo)), 24);
              w.bowCargo = Math.max(0, w.bowCargo - Math.round(arrowUse * 0.35));
              // Light field reinforcement from wagon sword reserves!
              if (!this.stressMode30k && w.swordCargo >= 6 && f.liveCount < (f.initialCount || 400) * 0.92) {
                const addN = Math.min(10, Math.floor(w.swordCargo * 0.35), (f.initialCount || 400) - f.liveCount);
                if (addN >= 2) {
                  this.swarm.spawnSoldiers(f.kingdomId, f.id, 0, addN, f.x, f.z, 18, f.avgMorale);
                  w.swordCargo = Math.max(0, w.swordCargo - addN);
                }
              }
              w.servedCount++;
              w.totalDelivered += Math.round(give);
              this.totalSupplyDeliveries++;
              kd.supplyDeliveries++;
              this._updateArmyMobility(f);
            }
          }

          // If Purple Cargo is nearly empty (<= 85), return to nearest stocked friendly city warehouse to reload!
          if (w.cargo <= 85) {
            w.state = 'reloading';
            w.targetArmyId = -1;
            const warehouses = this.cities
              .filter((c) => c.kingdomId === w.kingdomId && !c.underSiege)
              .sort((a, b) => (Math.hypot(a.x - w.x, a.z - w.z) - (a.stock.food >= 250 ? 280 : 0))
                - (Math.hypot(b.x - w.x, b.z - w.z) - (b.stock.food >= 250 ? 280 : 0)));
            const wh = warehouses[0];
            if (wh) {
              w.homeCityId = wh.id;
              w.fromCityId = wh.id;
              w.fromCityName = wh.name;
              w.pathPts = this.world.navGrid.findPath(w.x, w.z, wh.x, wh.z) || [[w.x, w.z], [wh.x, wh.z]];
              w.pathIdx = 1;
            }
            continue;
          }

          // Pick or maintain the neediest friendly field army to drive toward next!
          let tgt = this.armiesById[w.targetArmyId];
          if (!tgt || tgt.liveCount <= 0 || tgt.kingdomId !== w.kingdomId || (tgt.supplyRatio > 0.92 && (tgt._wagonFeedCd || 0) > 0)) {
            let bestA = null, bestScore = Infinity;
            for (let ai = 0; ai < this.armies.length; ai++) {
              const cand = this.armies[ai];
              if (!cand || cand.liveCount <= 0 || cand.kingdomId !== w.kingdomId || cand.order === 'garrison') continue;
              const dist = Math.hypot(cand.x - w.x, cand.z - w.z);
              // Prioritize low yellow bar + frontline/besieging armies + proximity!
              const score = cand.supplyRatio * 950 + dist * 0.45 - (cand.order === 'besiege' ? 180 : 0) + ((cand._wagonFeedCd || 0) > 0 ? 400 : 0);
              if (score < bestScore) { bestScore = score; bestA = cand; }
            }
            tgt = bestA;
            w.targetArmyId = tgt ? tgt.id : -1;
            if (tgt) {
              w.pathPts = this.world.navGrid.findPath(w.x, w.z, tgt.x, tgt.z) || [[w.x, w.z], [tgt.x, tgt.z]];
              w.pathIdx = 1;
              w.replanCd = 3.0;
            }
          } else if (w.replanCd <= 0 && w.pathPts && w.pathPts.length) {
            const lastP = w.pathPts[w.pathPts.length - 1];
            if (Math.hypot(tgt.x - lastP[0], tgt.z - lastP[1]) > 110) {
              w.pathPts = this.world.navGrid.findPath(w.x, w.z, tgt.x, tgt.z) || [[w.x, w.z], [tgt.x, tgt.z]];
              w.pathIdx = 1;
              w.replanCd = 3.2;
            }
          }

          if (tgt) {
            this._advanceWagonAlongPath(w, tgt.x, tgt.z, dt);
          }
        }
        // ---- STATE 2 & 3: RETURNING TO CITY WAREHOUSE / WAITING FOR FACTORY PRODUCTION ----
        else {
          let wh = this.cities[w.homeCityId];
          if (!wh || wh.kingdomId !== w.kingdomId || wh.underSiege) {
            wh = this.cities
              .filter((c) => c.kingdomId === w.kingdomId && !c.underSiege)
              .sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
            if (wh) {
              w.homeCityId = wh.id;
              w.fromCityName = wh.name;
              w.pathPts = this.world.navGrid.findPath(w.x, w.z, wh.x, wh.z) || [[w.x, w.z], [wh.x, wh.z]];
              w.pathIdx = 1;
            }
          }
          if (!wh) continue;

          const dWh = Math.hypot(wh.x - w.x, wh.z - w.z);
          if (dWh > 96) {
            this._advanceWagonAlongPath(w, wh.x, wh.z, dt);
          } else {
            // Arrived at friendly city warehouse: recover HP & Yellow Stamina, draw REAL factory stock from `wh.stock`!
            w.hp = w.maxHp;
            w.org = w.maxOrg;
            w.servedCount = 0;
            const wantFood = Math.max(0, w.maxCargo - w.cargo);
            if (wh.stock.food < 160 && w.cargo < 220) {
              // Factory warehouse is dry -> wait visibly in `waiting_factory` until civilians & farms deliver grain!
              w.state = 'waiting_factory';
            } else {
              const takeFood = Math.min(wantFood, wh.stock.food * 0.55);
              const takeSword = Math.min(36 - w.swordCargo, Math.max(0, wh.stock.sword * 0.30));
              const takeBow = Math.min(54 - w.bowCargo, Math.max(0, wh.stock.bow * 0.30));
              wh.stock.food = Math.max(0, wh.stock.food - takeFood);
              wh.stock.sword = Math.max(0, wh.stock.sword - takeSword);
              wh.stock.bow = Math.max(0, wh.stock.bow - takeBow);
              w.cargo = Math.min(w.maxCargo, Math.round(w.cargo + takeFood));
              w.foodCargo = Math.round(w.cargo);
              w.swordCargo = Math.round(w.swordCargo + takeSword);
              w.bowCargo = Math.round(w.bowCargo + takeBow);
              w.state = 'delivering';
              w.targetArmyId = -1;
            }
          }
        }

        // ---- ENEMY CAVALRY INTERCEPTION (RAIDS ON UNESCORTED SUPPLY WAGONS!) ----
        if (w.state !== 'waiting_factory') {
          let raider = null;
          let friendlyEscort = false;
          for (let ai = 0; ai < this.armies.length; ai++) {
            const a = this.armies[ai];
            if (a.liveCount < 25) continue;
            const d = Math.hypot(a.x - w.x, a.z - w.z);
            if (a.kingdomId === w.kingdomId && d < 92) { friendlyEscort = true; break; }
            if (a.kingdomId !== w.kingdomId && d < 58) {
              if (!raider || a.cavCount > raider.cavCount) raider = a;
            }
          }
          if (raider && !friendlyEscort) {
            const cavMul = (raider.cavCount / Math.max(1, raider.liveCount)) >= 0.4 ? 1.7 : 1.0;
            w.hp -= 28 * cavMul * dt;
            if (w.hp <= 0) {
              w.alive = false;
              w.raided = true;
              const loot = Math.round(w.cargo * 0.45);
              raider.foodCarried = Math.min(raider.foodCap, raider.foodCarried + loot);
              kd.convoysLost++;
              kd.wagonRebuildCd = 10.0;
              this.kingdoms[raider.kingdomId].convoysRaided++;
              this.pushEvent(
                `🔥 【截杀补给车】${raider.name} 击毁 ${kd.name} 白十字拉货马车，缴获 ${loot} 担军粮！`,
                'raid'
              );
            }
          }
        }
      }

      this.convoys = this.convoys.filter((w) => w.alive);
    }

    _advanceWagonAlongPath(w, fallbackX, fallbackZ, dt) {
      let tx = fallbackX, tz = fallbackZ;
      if (w.pathPts && w.pathIdx < w.pathPts.length) {
        tx = w.pathPts[w.pathIdx][0];
        tz = w.pathPts[w.pathIdx][1];
      }
      const dx = tx - w.x, dz = tz - w.z;
      const dist = Math.hypot(dx, dz);
      const effSpd = w.speed * (0.55 + 0.45 * clamp(w.org / 100, 0, 1));
      if (dist > 0.5) {
        w.heading = Math.atan2(dx, dz);
        const step = Math.min(dist, effSpd * dt);
        w.x += (dx / dist) * step;
        w.z += (dz / dist) * step;
      }
      if (dist < 26 && w.pathPts && w.pathIdx < w.pathPts.length - 1) {
        w.pathIdx++;
      }
    }

    /**
     * V1.2 AUTONOMOUS THEATER COMMANDERS (Gemini02 v9.53.0: Curved Offensive Arrows + Combined-Arms Frontline Push & Siege!)
     * Runs for ALL kingdoms with AI Commander active (including Player Kingdom by default — Factory Game design!).
     */
    _updateTheaterCommanders() {
      if (!this.isWarActive) return;

      for (let k = 0; k < this.kingdoms.length; k++) {
        const cmd = this.commanders[k];
        if (!cmd) continue;
        if (k === this.playerKingdomId && !this.aiControlPlayer) {
          cmd.arrows = [];
          continue;
        }
        const kd = this.kingdoms[k];
        const myCities = this.cities.filter((c) => c.kingdomId === k);
        const enemyCities = this.cities.filter((c) => c.kingdomId !== k);
        if (!myCities.length || !enemyCities.length) {
          cmd.arrows = [];
          continue;
        }

        // 1. Choose high-priority reachable enemy target city (prefer keeping momentum on a city we are already assaulting!)
        let targetCity = this.cities[cmd.targetCityId];
        if (!targetCity || targetCity.kingdomId === k) {
          let bestC = enemyCities[0], bestScore = Infinity;
          for (let ei = 0; ei < enemyCities.length; ei++) {
            const ec = enemyCities[ei];
            let minD = Infinity;
            for (let mi = 0; mi < myCities.length; mi++) {
              const d = Math.hypot(ec.x - myCities[mi].x, ec.z - myCities[mi].z);
              if (d < minD) minD = d;
            }
            const roleBonus = ec.role === 'fortress' ? -160 : (ec.role === 'town' ? -80 : 90);
            const siegeBonus = (ec.underSiege && ec.siegeByKingdom === k) ? -480 : 0;
            const score = minD + roleBonus + siegeBonus;
            if (score < bestScore) { bestScore = score; bestC = ec; }
          }
          targetCity = bestC;
        }
        cmd.targetCityId = targetCity.id;
        cmd.targetCityName = targetCity.name;

        // 2. Plot Curved Theater Offensive Plan Arrow from closest friendly staging city/frontline -> targetCity!
        const stageCity = [...myCities].sort((a, b) => Math.hypot(a.x - targetCity.x, a.z - targetCity.z) - Math.hypot(b.x - targetCity.x, b.z - targetCity.z))[0];
        const sx = stageCity.x, sz = stageCity.z;
        const ex = targetCity.x, ez = targetCity.z;
        const vx = ex - sx, vz = ez - sz;
        const vl = Math.hypot(vx, vz) || 1;
        const curveSign = (k === 1) ? 1 : -1;
        const curveAmp = clamp(vl * 0.14, 55, 130) * curveSign;
        const midX = (sx + ex) * 0.5 + (-vz / vl) * curveAmp;
        const midZ = (sz + ez) * 0.5 + (vx / vl) * curveAmp;

        cmd.arrows = [{
          side: k,
          startX: sx, startZ: sz,
          midX, midZ,
          endX: ex, endZ: ez,
          targetCityId: targetCity.id,
          targetCityName: targetCity.name,
          tacticTag: '主攻破城',
        }];

        // 3. Assign Combined-Arms Tactical Roles across this Kingdom's live armies!
        //    - NEVER retreat home on low supply!
        //    - Spearhead Assault Corps follow the Curved Offensive Arrow straight to `targetCity`!
        //    - Frontline Line Corps man & push borders via HOI4 32-Post Weighted-CDF Planner!
        //    - Fast Cavalry Wings raid enemy Supply Wagons or flank enemy defenders!
        const myArmies = this.armies.filter((a) => a && a.liveCount > 25 && a.kingdomId === k);
        const fieldArmies = myArmies.filter((a) => !(a.order === 'garrison' && a.homeCity && a.homeCity.role === 'fortress' && a.liveCount <= 260));
        const besiegedMine = myCities.find((c) => c.underSiege && c.siegeAttackers > 180);
        const enemyWagons = this.convoys.filter((w) => w.alive && w.kingdomId !== k && w.state !== 'waiting_factory');

        // Sort field armies by strength + proximity to targetCity to pick 1–2 Spearhead Assault Corps!
        const infCorps = fieldArmies
          .filter((a) => (a.cavCount / Math.max(1, a.liveCount)) < 0.45)
          .sort((a, b) => (b.liveCount - Math.hypot(b.x - ex, b.z - ez) * 0.30) - (a.liveCount - Math.hypot(a.x - ex, a.z - ez) * 0.30));

        const wantSpearheads = (k === 1 && infCorps.length >= 2) ? 2 : 1;
        const spearIds = new Set();
        for (let s = 0; s < Math.min(wantSpearheads, infCorps.length); s++) {
          spearIds.add(infCorps[s].id);
        }

        for (let i = 0; i < fieldArmies.length; i++) {
          const a = fieldArmies[i];
          const cavRatio = a.cavCount / Math.max(1, a.liveCount);

          if (spearIds.has(a.id)) {
            // SPEARHEAD ASSAULT CORPS: follow Theater Commander's Main Offensive Arrow -> Breach Gate -> Capture City!
            a.tacticRole = 'spearhead';
            if (a.order !== 'besiege' || a.targetCityId !== targetCity.id) {
              this.orderArmyBesiege(a.id, targetCity.id);
            } else if (a.stance === 'MARCH' && Math.hypot(a.goalX - ex, a.goalZ - ez) > 95) {
              this._planArmyRoute(a, ex, ez);
            }
          } else if (cavRatio >= 0.45) {
            // FAST CAVALRY WING: raid enemy White-Cross Supply Wagons or support Spearhead siege!
            a.tacticRole = 'flank';
            if (besiegedMine && Math.hypot(besiegedMine.x - a.x, besiegedMine.z - a.z) < 620) {
              this.orderArmyMarch(a.id, besiegedMine.x, besiegedMine.z, 'march');
            } else if (enemyWagons.length > 0 && !a.inCombat) {
              const nearW = [...enemyWagons].sort((w1, w2) => Math.hypot(w1.x - a.x, w1.z - a.z) - Math.hypot(w2.x - a.x, w2.z - a.z))[0];
              if (nearW && Math.hypot(nearW.x - a.x, nearW.z - a.z) < 880) {
                a.order = 'raid_convoy';
                a.targetConvoyId = nearW.id;
                this._planArmyRoute(a, nearW.x, nearW.z);
                continue;
              }
            }
            if (a.order !== 'besiege' && a.order !== 'frontline') {
              a.order = 'frontline';
              a.frontlineOffensive = true;
            }
          } else {
            // FRONTLINE LINE CORPS: hold & push hostile borders via HOI4 32-Post Weighted-CDF Planner, or relieve besieged home city!
            a.tacticRole = 'frontline';
            if (besiegedMine && Math.hypot(besiegedMine.x - a.x, besiegedMine.z - a.z) < 580) {
              this.orderArmyMarch(a.id, besiegedMine.x, besiegedMine.z, 'march');
            } else {
              a.order = 'frontline';
              a.frontlineOffensive = (a.supplyRatio > 0.35 && (a.liveCount >= 340 || k === 1));
            }
          }
        }
      }
    }

    /** Autonomous Strategic AI Economy & Factory Drafting + Theater Commander Invocation */
    _stepStrategicAI() {
      if (!this.isWarActive) return;

      const avgTroops = (this.kingdoms[0].activeSoldiers + this.kingdoms[1].activeSoldiers + this.kingdoms[2].activeSoldiers) / 3;

      for (let k = 0; k < this.kingdoms.length; k++) {
        const kd = this.kingdoms[k];
        const myCities = this.cities.filter((c) => c.kingdomId === k);
        if (!myCities.length) continue;

        // 1. Rival kingdoms adjust Conscription Law automatically (Player controls their own Conscription Law & City Prod Modes!)
        if (k !== this.playerKingdomId) {
          if (myCities.length <= 2 || kd.activeSoldiers < avgTroops * 0.72) {
            if (kd.conscriptionLawId === 'regular_levy' || kd.conscriptionLawId === 'feudal_retinue') {
              this.setKingdomConscriptionLaw(k, 'war_mobilization');
            }
          } else if (kd.stock.food < 1200 && kd.conscriptionLawId === 'war_mobilization') {
            this.setKingdomConscriptionLaw(k, 'regular_levy');
          }
        }

        // 2. Factory-Driven Drafting: turn stockpiled city warehouse manpower + swords + bows + horses + food into fresh armies!
        if (k !== this.playerKingdomId || this.aiControlPlayer) {
          const myArmies = this.armies.filter((a) => a.kingdomId === k);
          const maxArmies = k === 1 ? 7 : 6;
          const troopCap = k === 1 ? 3400 : 2700;
          if (!this.stressMode30k && myArmies.length < maxArmies && kd.activeSoldiers < troopCap) {
            const bestCity = [...myCities]
              .filter((c) => !c.underSiege && c.stock.sword >= 110 && c.stock.food >= 420 && c.manpowerPool >= 90)
              .sort((a, b) => (b.stock.sword + b.stock.bow + b.manpowerPool) - (a.stock.sword + a.stock.bow + a.manpowerPool))[0];
            if (bestCity) {
              const wantCav = bestCity.stock.horse >= 140 && myArmies.filter((a) => a.cavCount > a.infCount).length < 2;
              const tplId = wantCav ? 'cavalry' : (k === 1 ? 'siege' : 'balanced');
              this.draftArmy(bestCity.id, tplId, { size: wantCav ? 260 : (k === 1 ? 420 : 360) });
            }
          }
        }
      }

      // 3. Run Autonomous Theater Commanders (Curved Offensive Arrows + Frontline Push + Siege Assaults!)
      this._updateTheaterCommanders();
    }

    _recordHistoryPoint() {
      this.history.push({
        day: Math.floor(this.simDay),
        troops: [this.kingdoms[0].activeSoldiers, this.kingdoms[1].activeSoldiers, this.kingdoms[2].activeSoldiers],
        casualties: [this.kingdoms[0].casualties, this.kingdoms[1].casualties, this.kingdoms[2].casualties],
        areas: [this.kingdoms[0].areaKm2, this.kingdoms[1].areaKm2, this.kingdoms[2].areaKm2],
        cities: [this.kingdoms[0].cityCount, this.kingdoms[1].cityCount, this.kingdoms[2].cityCount],
      });
      if (this.history.length > 90) this.history.shift();
    }

    step(realDt) {
      if (this.speed <= 0) return;
      const dt = Math.min(realDt, 0.05) * this.speed;
      this.simTimeSec += dt;
      this.simDay = 1 + this.simTimeSec / 6.0;

      // 0. V1.1.3 HOI4 Frontline Allocation Planner (anti-crossing + threat-weighted 32-post distribution every 0.85s sim!)
      this._frontPlanAccum += dt;
      if (this._frontPlanAccum >= 0.85) {
        this._frontPlanAccum = 0;
        this._runHOI4FrontlinePlanner();
      }

      // 1. M3/M4 Tactical Stance FSM & Zero-GC Dynamic Frontline Arcs (every 0.4s sim)
      this._tacticAccum += dt;
      if (this._tacticAccum >= 0.4) {
        this._updateArmyTacticsAndFrontArcs(this._tacticAccum);
        this._tacticAccum = 0;
      }

      // 2. Step 1-Soldier=1-Point flat TypedArray swarm engine!
      this.swarm.step(dt, this.armiesById, this.convoys);

      // 3. Step Armies, Zero-Starvation Yellow-Bar Provisions, Wartime Territory Paint & 3-Stage City Sieges
      this._stepArmiesAndSieges(dt);

      // 4. Step Persistent Multi-Stop White-Cross Supply Wagons + Live City Civilians producing into warehouses!
      this._stepSupplyConvoys(dt);
      if (this.civilians) this.civilians.step(dt, this.cities);

      // 5. Periodic Economy & Conscription Production Tick (every 0.6s sim)
      this._econAccum += dt;
      if (this._econAccum >= 0.6) {
        const dtDays = this._econAccum / 6.0;
        this._econAccum = 0;
        this._recomputeNationalEconomy(dtDays);
      }

      // 6. Dynamic Territory Border Recompute (Marching Squares + Dual Frontlines every 1.4s sim)
      this._territoryAccum += dt;
      if (this._territoryAccum >= 1.4) {
        this.world.territory.recompute(this.cities, this._territoryAccum);
        this._territoryAccum = 0;
      }

      // 6B. HOI4 Spatial Supply Field BFS/Dijkstra Recompute (every 1.5s sim, <0.5ms!)
      this._supplyAccum += dt;
      if (this._supplyAccum >= 1.5) {
        this._supplyAccum = 0;
        if (this.world.territory && this.world.territory.recomputeSupplyField) {
          this.world.territory.recomputeSupplyField(this.cities, this.armies, this.schema.SUPPLY_CONSTANTS);
        }
      }

      // 7. Autonomous Theater Commanders & Factory-Driven Drafting (every 2.8s sim)
      this._aiAccum += dt;
      if (this._aiAccum >= 2.8) {
        this._aiAccum = 0;
        this._stepStrategicAI();
      }

      // 8. Historical Attrition & Force Curves (every 2.5s sim)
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
