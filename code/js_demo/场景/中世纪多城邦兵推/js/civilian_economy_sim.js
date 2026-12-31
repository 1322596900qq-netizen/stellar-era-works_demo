// js/civilian_economy_sim.js
// [PURE SIM — ZERO Three.js dependency, 100% Node-testable!]
//   - Live Medieval City-State Civilians performing real visible production loops:
//       * Farmers (r05_farmer): wheat plots <-> granary/farmhouse -> real `food` inflow
//       * Miners (r09_miner1): suburban iron/stone ore outcrops <-> blacksmith forge -> ore delivery
//       * Blacksmiths (r10_blacksmith): forge <-> storehouse/armory -> real `sword` inflow
//       * Fletchers (r08_hunter): hunter camp / woods <-> armory -> real `bow` inflow
//       * Herders (r11_herder): horse pasture <-> stables -> real `horse` inflow
//       * Porters (r03_porter): granary / forge <-> wagon post -> loading frontline supply convoys
//   - Directly linked to HOI4 Conscription Law (`city.workforceRatio`) & Siege state:
//     raising conscription 16% -> 42% visibly drains active farmers, miners & smiths from the city!
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.CivilianEconomySim = api;
})(typeof window !== 'undefined' ? window : globalThis, function (global) {
  'use strict';

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const ROLE_LIST = ['farmer', 'miner', 'blacksmith', 'fletcher', 'herder', 'porter'];
  const ROLE_IDX = { farmer: 0, miner: 1, blacksmith: 2, fletcher: 3, herder: 4, porter: 5 };

  class CivilianEconomyEngine {
    constructor(world, schema) {
      this.world = world;
      this.terrain = world.terrain;
      this.schema = schema || global.WargameEraSchema;
      this.roleDefs = this.schema.CIVILIAN_ROLES || {};
      this.rng = mulberry32((world.seed || 1388) * 7919 + 42);

      this.civilians = []; // flat array of ~240–300 city civilians
      this.cityBuckets = []; // per-city list of civilian indices for fast conscription throttling
      this.totalActive = 0;

      this._initCityCivilians();
    }

    _pickBuildingOf(city, typeIds, fallback) {
      const matches = [];
      for (let i = 0; i < city.buildings.length; i++) {
        const b = city.buildings[i];
        if (typeIds.indexOf(b.typeId) >= 0) matches.push(b);
      }
      if (matches.length > 0) {
        const pick = matches[Math.floor(this.rng() * matches.length)];
        // Stand cleanly at the building front door (+Z)!
        return {
          x: pick.cx + Math.sin(pick.rot) * (pick.d * 0.5 + 1.4),
          z: pick.cz + Math.cos(pick.rot) * (pick.d * 0.5 + 1.4),
        };
      }
      return fallback;
    }

    _initCityCivilians() {
      const cities = this.world.cities;
      this.civilians = [];
      this.cityBuckets = Array.from({ length: cities.length }, () => []);

      for (let ci = 0; ci < cities.length; ci++) {
        const city = cities[ci];
        const centerPt = { x: city.x, z: city.z };
        const fort = city.fortification;
        const gates = (fort && fort.gates) || [];
        const wallR = (fort && fort.avgRadius) || (city.wallRadius || 100);

        const pickNearestGate = (px, pz) => {
          if (!gates.length) return null;
          let best = gates[0], bestD = Infinity;
          for (let g = 0; g < gates.length; g++) {
            const d = Math.hypot(gates[g].x - px, gates[g].z - pz);
            if (d < bestD) { bestD = d; best = gates[g]; }
          }
          return best;
        };

        // V1.1.2 Rich living medieval civilian workforce (36..56 per city -> ~410 total across 9 cities!)
        const counts = city.role === 'capital'
          ? { farmer: 14, miner: 9, blacksmith: 8, fletcher: 7, herder: 6, porter: 8 }
          : (city.role === 'town'
            ? { farmer: 12, miner: 7, blacksmith: 6, fletcher: 5, herder: 5, porter: 6 }
            : { farmer: 9, miner: 7, blacksmith: 6, fletcher: 5, herder: 4, porter: 5 });

        // Boost specialty profession so Granary/Forge/Fletcher/Stable towns visibly buzz with their craft!
        if (city.specialty === 'granary') counts.farmer += 5;
        else if (city.specialty === 'forge') { counts.miner += 4; counts.blacksmith += 4; }
        else if (city.specialty === 'fletcher') counts.fletcher += 5;
        else if (city.specialty === 'stables') counts.herder += 5;

        const farms = (city.farmPlots && city.farmPlots.length) ? city.farmPlots : [{ x: city.x + 55, z: city.z + 45 }];
        const mines = (city.mineSites && city.mineSites.length) ? city.mineSites : [{ x: city.x - 65, z: city.z - 55 }];

        // Track live production site badges (wheat farms & iron ore quarries) so player immediately sees producing civilians!
        const prodSites = [];
        for (let fi = 0; fi < farms.length; fi++) {
          prodSites.push({ kind: 'farm', icon: '🌾', label: '麦田', x: farms[fi].x, z: farms[fi].z, workers: 0 });
        }
        for (let mi = 0; mi < mines.length; mi++) {
          prodSites.push({ kind: 'mine', icon: '⛏️', label: '铁矿', x: mines[mi].x, z: mines[mi].z, workers: 0 });
        }
        city.prodSites = prodSites;

        for (let r = 0; r < ROLE_LIST.length; r++) {
          const role = ROLE_LIST[r];
          const rDef = this.roleDefs[role] || { speed: 7.4, good: 'food' };
          const n = counts[role] || 0;

          for (let k = 0; k < n; k++) {
            let srcPt, dstPt, carryGood, prodGood, prodYield;
            let siteIdx = -1;
            if (role === 'farmer') {
              const fi = k % farms.length;
              const fp = farms[fi];
              siteIdx = fi;
              srcPt = { x: fp.x + (this.rng() - 0.5) * 14, z: fp.z + (this.rng() - 0.5) * 10 };
              dstPt = this._pickBuildingOf(city, ['log_granary', 'food_farmhouse_barn', 'food_windmill', 'food_bakery_oven'], centerPt);
              carryGood = 'food'; prodGood = 'food'; prodYield = 3.2;
            } else if (role === 'miner') {
              const mi = k % mines.length;
              const mp = mines[mi];
              siteIdx = farms.length + mi;
              srcPt = { x: mp.x + (this.rng() - 0.5) * 8, z: mp.z + (this.rng() - 0.5) * 8 };
              dstPt = this._pickBuildingOf(city, ['ind_blacksmith', 'log_storehouse', 'log_wagon_post'], centerPt);
              carryGood = 'ore'; prodGood = 'sword'; prodYield = 0.75;
            } else if (role === 'blacksmith') {
              srcPt = this._pickBuildingOf(city, ['ind_blacksmith'], centerPt);
              dstPt = this._pickBuildingOf(city, ['log_storehouse', 'log_wagon_post', 'civ_trading_post'], centerPt);
              if (Math.hypot(srcPt.x - dstPt.x, srcPt.z - dstPt.z) < 8) {
                dstPt = { x: centerPt.x + (this.rng() - 0.5) * 18, z: centerPt.z + (this.rng() - 0.5) * 18 };
              }
              carryGood = 'sword'; prodGood = 'sword'; prodYield = 1.1;
            } else if (role === 'fletcher') {
              const camp = this._pickBuildingOf(city, ['food_hunter_camp'], null);
              if (camp) {
                srcPt = { x: camp.x + (this.rng() - 0.5) * 10, z: camp.z + (this.rng() - 0.5) * 10 };
              } else {
                const ang = this.rng() * Math.PI * 2;
                const rr = wallR + 18;
                srcPt = { x: city.x + Math.cos(ang) * rr, z: city.z + Math.sin(ang) * rr };
              }
              dstPt = this._pickBuildingOf(city, ['log_storehouse', 'log_wagon_post', 'civ_trading_post'], centerPt);
              carryGood = 'bow'; prodGood = 'bow'; prodYield = 1.15;
            } else if (role === 'herder') {
              const st = this._pickBuildingOf(city, ['live_horse_stable'], centerPt);
              const ang = this.rng() * Math.PI * 2;
              srcPt = { x: st.x + Math.cos(ang) * 16, z: st.z + Math.sin(ang) * 16 };
              dstPt = st;
              carryGood = 'horse'; prodGood = 'horse'; prodYield = 0.65;
            } else {
              // Porter shuttling crates from Granary/Blacksmith to Wagon Post / Central Plaza
              srcPt = this._pickBuildingOf(city, ['log_granary', 'ind_blacksmith', 'food_bakery_oven'], centerPt);
              dstPt = this._pickBuildingOf(city, ['log_wagon_post', 'civ_trading_post', 'log_storehouse'], centerPt);
              if (Math.hypot(srcPt.x - dstPt.x, srcPt.z - dstPt.z) < 10) {
                dstPt = { x: centerPt.x + (this.rng() - 0.5) * 20, z: centerPt.z + (this.rng() - 0.5) * 20 };
              }
              carryGood = (k % 2 === 0) ? 'food' : 'sword';
              prodGood = 'food';
              prodYield = 1.2;
            }

            // Clamp source point out of mountain/lake just in case
            if (this.terrain.isPointMountainOrWater(srcPt.x, srcPt.z)) {
              srcPt = { x: city.x + (this.rng() - 0.5) * 26, z: city.z + (this.rng() - 0.5) * 26 };
            }
            if (this.terrain.isPointMountainOrWater(dstPt.x, dstPt.z)) {
              dstPt = centerPt;
            }

            // Gate-aware suburban commute: if src is outside walls and dst is inside walls, walk cleanly through nearest City Gate!
            const srcOut = Math.hypot(srcPt.x - city.x, srcPt.z - city.z) > wallR - 5;
            const dstIn = Math.hypot(dstPt.x - city.x, dstPt.z - city.z) < wallR - 4;
            const gate = (srcOut && dstIn) ? pickNearestGate(srcPt.x, srcPt.z) : null;

            const t0 = this.rng();
            const startX = gate
              ? (t0 < 0.5 ? (srcPt.x + (gate.x - srcPt.x) * (t0 * 2)) : (gate.x + (dstPt.x - gate.x) * ((t0 - 0.5) * 2)))
              : (srcPt.x + (dstPt.x - srcPt.x) * t0);
            const startZ = gate
              ? (t0 < 0.5 ? (srcPt.z + (gate.z - srcPt.z) * (t0 * 2)) : (gate.z + (dstPt.z - gate.z) * ((t0 - 0.5) * 2)))
              : (srcPt.z + (dstPt.z - srcPt.z) * t0);

            const idx = this.civilians.length;
            this.civilians.push({
              id: idx,
              cityId: ci,
              role,
              roleIdx: ROLE_IDX[role],
              siteIdx,
              speed: (rDef.speed || 7.4) * (0.9 + this.rng() * 0.2),
              x: startX,
              z: startZ,
              heading: Math.atan2(dstPt.x - srcPt.x, dstPt.z - srcPt.z),
              state: t0 < 0.5 ? 'to_dst' : 'to_src', // 'to_src' | 'work_src' | 'to_dst' | 'drop_dst'
              leg: gate ? (t0 < 0.5 ? 0 : 1) : 1,     // 0 = approaching gate, 1 = final leg!
              hasGate: !!gate,
              gateX: gate ? gate.x : 0,
              gateZ: gate ? gate.z : 0,
              workTimer: 1.5 + this.rng() * 2.5,
              phase: this.rng() * Math.PI * 2,
              carrying: t0 < 0.5,
              carryGood,
              prodGood,
              prodYield,
              srcX: srcPt.x,
              srcZ: srcPt.z,
              dstX: dstPt.x,
              dstZ: dstPt.z,
              active: true,
            });
            this.cityBuckets[ci].push(idx);
          }
        }
      }
    }

    /** Step all city civilians & throttle visible workers proportionally to Conscription Law + Siege freeze! */
    step(dt, simCities) {
      const stepDt = Math.min(dt, 0.12);
      let activeTotal = 0;

      for (let ci = 0; ci < simCities.length; ci++) {
        const city = simCities[ci];
        const bucket = this.cityBuckets[ci];
        if (!bucket) continue;
        // Direct visual reflection of HOI4 Conscription Law (`workforceRatio`) & Siege shelter!
        const ratio = (city.workforceRatio != null ? city.workforceRatio : 0.88) * (city.underSiege ? 0.22 : 1.0);
        const targetActive = Math.max(2, Math.round(bucket.length * ratio));
        city.activeCivilians = targetActive;
        city.totalCivilians = bucket.length;
        if (city.prodSites) {
          for (let ps = 0; ps < city.prodSites.length; ps++) city.prodSites[ps].workers = 0;
        }

        for (let bi = 0; bi < bucket.length; bi++) {
          const c = this.civilians[bucket[bi]];
          // Deterministic stride selection so every profession shrinks evenly as conscription rises!
          const isActive = ((bi * 7) % bucket.length) < targetActive;
          c.active = isActive;
          if (!isActive) continue;
          activeTotal++;
          if (city.prodSites && c.siteIdx >= 0 && city.prodSites[c.siteIdx]) {
            city.prodSites[c.siteIdx].workers++;
          }

          if (c.state === 'to_src' || c.state === 'to_dst') {
            const viaGate = c.hasGate && c.leg === 0;
            const tx = viaGate ? c.gateX : (c.state === 'to_src' ? c.srcX : c.dstX);
            const tz = viaGate ? c.gateZ : (c.state === 'to_src' ? c.srcZ : c.dstZ);
            const dx = tx - c.x, dz = tz - c.z;
            const dist = Math.hypot(dx, dz);
            const spd = c.speed * (c.carrying ? 0.86 : 1.0);
            if (dist <= Math.max(1.5, spd * stepDt)) {
              c.x = tx;
              c.z = tz;
              if (viaGate) {
                c.leg = 1; // Passed cleanly through City Gate -> continue final leg!
              } else if (c.state === 'to_src') {
                c.state = 'work_src';
                c.carrying = false;
                c.workTimer = 2.4 + (c.id % 5) * 0.45;
              } else {
                // Deliver real factory-produced war good into city warehouse (scaled by player's City Production Mode!)
                if (city.stock && city.stock[c.prodGood] != null) {
                  const cap = c.prodGood === 'food' ? 9500 : (c.prodGood === 'horse' ? 1800 : 3000);
                  const modeDef = this.schema.getCityProdMode ? this.schema.getCityProdMode(city.prodMode) : null;
                  const modeMult = (modeDef && modeDef.mult && modeDef.mult[c.prodGood]) || 1.0;
                  const gain = c.prodYield * modeMult * 1.45;
                  city.stock[c.prodGood] = Math.min(cap, city.stock[c.prodGood] + gain);
                  if (city.civDelivered) city.civDelivered[c.prodGood] = (city.civDelivered[c.prodGood] || 0) + gain;
                }
                c.carrying = false;
                c.state = 'drop_dst';
                c.workTimer = 0.9;
              }
            } else {
              const nx = c.x + (dx / dist) * spd * stepDt;
              const nz = c.z + (dz / dist) * spd * stepDt;
              if (!this.terrain.isPointMountainOrWater(nx, nz)) {
                c.x = nx;
                c.z = nz;
              }
              c.heading = Math.atan2(dx, dz);
              c.phase += spd * stepDt * 0.85;
            }
          } else {
            // Working (harvesting wheat / mining iron / hammering sword) or unloading at granary/armory
            c.phase += stepDt * 6.5;
            c.workTimer -= stepDt;
            if (c.workTimer <= 0) {
              c.leg = c.hasGate ? 0 : 1;
              if (c.state === 'work_src') {
                c.carrying = true;
                c.state = 'to_dst';
              } else {
                c.carrying = false;
                c.state = 'to_src';
              }
            }
          }
        }
      }

      this.totalActive = activeTotal;
    }
  }

  return {
    ROLE_LIST,
    ROLE_IDX,
    CivilianEconomyEngine,
  };
});
