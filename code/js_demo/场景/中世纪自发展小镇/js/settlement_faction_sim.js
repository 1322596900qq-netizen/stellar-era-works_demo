// js/settlement_faction_sim.js
// Decoupled Multi-AI Medieval Settlement Simulation (Foundation Closed Loop + Zero Instant Spawns):
//  - `SettlementFaction`: self-contained town/civilization owning independent inventory, buildings (blueprint -> constructing -> built),
//    road graph, villagers (with real professions, paths, carried cargo & animations), wagons & autonomous AI expansion planner!
//  - `WorldSimulation`: manages 1..N independent SettlementFactions on the shared 20km x 20km map.
(function (global) {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  let _globalUid = 1;

  class SettlementFaction {
    constructor(opts, worldMap) {
      this.id = opts.id || `faction_${_globalUid++}`;
      this.name = opts.name || '橡木谷自治镇';
      this.color = opts.color || '#d97724';
      this.isAI = opts.isAI !== false;
      this.centerX = opts.centerX || 0;
      this.centerZ = opts.centerZ || 0;
      this.worldMap = worldMap;
      this.rng = mulberry32(opts.seed || 1388);

      // Natural resource anchors populated on the 20km map for this faction
      this.anchors = worldMap.populateFactionNaturalResources(this.id, this.centerX, this.centerZ, opts.seed || 1388);

      // Starter camp supplies (ZERO pre-built buildings, ZERO pre-cleared dirt roads, ZERO pre-cut flagstones!)
      this.stock = {
        log: 36,
        plank: 22,
        stone: 16,
        flagstone: 0,
        berry: 34,
        wheat: 8,
        flour: 0,
        bread: 6,
        ale: 4,
        tool: 6,
        gold: 90,
      };

      this.happiness = 70;
      this.immigrationMeter = 0;
      this.territoryRadius = 46;
      this.buildings = []; // { uid, typeId, x, y, z, rot, state:'blueprint'|'constructing'|'built', delivered:{}, buildProgress, activeBuilders, localOut:{}, workTimer, workers:[] }
      this.villagers = [];
      this.wagons = [];
      this.roadNodes = []; // { x, z }
      this.roadEdges = []; // { a, b, width, type:'dirt'|'flagstone' }
      this.roadsDirty = true;
      this.logs = [];
      this._aiTimer = 0.2;
      this._foodTimer = 0;
      this._rebalanceTimer = 0;
      this._planStep = 0;

      // Initialize central plaza road node + 4 short 34m pioneer dirt spokes (matching 城市演化IDemo spoke-first philosophy!)
      this._initStarterRoads();
      // Spawn initial 10 Foundation pioneer Serfs around the campfire clearing
      for (let i = 0; i < 10; i++) {
        this._spawnVillager(i < 4 ? 'builder' : (i < 6 ? 'transporter' : (i < 8 ? 'woodcutter' : 'forager')));
      }
      // Immediately lay down the first wave of BLUEPRINTS (zero instant finished buildings!)
      this._bootstrapOpeningBlueprints();
    }

    pushLog(msg, simDay) {
      const yr = Math.floor((simDay || 0) / 120) + 1;
      const dy = Math.floor((simDay || 0) % 120) + 1;
      this.logs.unshift(`[Y${yr}D${dy}] ${msg}`);
      if (this.logs.length > 26) this.logs.pop();
    }

    _makeRoadEdge(a, b, width) {
      return {
        uid: `rd_${_globalUid++}`,
        a,
        b,
        width: width || 3.2,
        type: 'dirt',
        roadState: 'clearing_blueprint', // STRICT: EVERY road starts grassy and must be weeded into 'dirt' first!
        clearProgress: 0,
        _lastClearStep: 0,
        paveState: null, // null | 'pave_blueprint' | 'paving' | 'done'
        paveFlagstoneNeed: 3,
        paveFlagstoneDelivered: 0,
        paveFlagstoneReserved: 0,
        paveProgress: 0,
        _lastPaveStep: 0,
      };
    }

    _initStarterRoads() {
      this.roadNodes = [{ x: this.centerX, z: this.centerZ }];
      const dirs = [
        [1, 0], [-1, 0], [0, -1], [0, 1],
        [0.72, -0.70], [-0.72, 0.70],
      ];
      for (let i = 0; i < 4; i++) {
        const len = 34;
        const ni = this.roadNodes.length;
        this.roadNodes.push({
          x: this.centerX + dirs[i][0] * len,
          z: this.centerZ + dirs[i][1] * len,
        });
        this.roadEdges.push(this._makeRoadEdge(0, ni, 3.8));
      }
      this.roadsDirty = true;
    }

    _connectRoadTo(x, z, width) {
      let bestIdx = 0;
      let bestD = Infinity;
      for (let i = 0; i < this.roadNodes.length; i++) {
        const d = Math.hypot(this.roadNodes[i].x - x, this.roadNodes[i].z - z);
        if (d < bestD) { bestD = d; bestIdx = i; }
      }
      if (bestD < 7.5) return bestIdx;
      // Add smooth intermediate bend node if segment is long (organic medieval feel!)
      if (bestD > 26) {
        const a = this.roadNodes[bestIdx];
        const mx = (a.x + x) * 0.5 + (this.rng() - 0.5) * 6.5;
        const mz = (a.z + z) * 0.5 + (this.rng() - 0.5) * 6.5;
        const midIdx = this.roadNodes.length;
        this.roadNodes.push({ x: mx, z: mz });
        this.roadEdges.push(this._makeRoadEdge(bestIdx, midIdx, width || 3.2));
        bestIdx = midIdx;
      }
      const newIdx = this.roadNodes.length;
      this.roadNodes.push({ x, z });
      this.roadEdges.push(this._makeRoadEdge(bestIdx, newIdx, width || 3.2));
      this.roadsDirty = true;
      return newIdx;
    }

    _spawnVillager(profession) {
      const ang = this.rng() * Math.PI * 2;
      const r = 3.2 + this.rng() * 5.2;
      const vx = this.centerX + Math.cos(ang) * r;
      const vz = this.centerZ + Math.sin(ang) * r;
      const v = {
        uid: `v_${_globalUid++}`,
        factionId: this.id,
        profession: profession || 'builder',
        workplaceUid: null,
        x: vx,
        z: vz,
        yaw: this.rng() * Math.PI * 2,
        phase: this.rng() * Math.PI * 2,
        scale: 0.96 + this.rng() * 0.08,
        state: 'idle', // 'idle' | 'move_to_pickup' | 'move_to_work' | 'working' | 'move_to_drop' | 'tavern_relax'
        animMode: 'idle',
        targetX: vx,
        targetZ: vz,
        workTimer: 0,
        carryType: null,
        carryAmt: 0,
        task: null,
        socialTimer: 22 + this.rng() * 35,
      };
      this.villagers.push(v);
      return v;
    }

    _spawnWagon(postBuilding, modelId) {
      const w = {
        uid: `wag_${_globalUid++}`,
        factionId: this.id,
        postUid: postBuilding.uid,
        modelId: modelId || 'ent_oxcart_barrow',
        x: postBuilding.x + 2.5,
        z: postBuilding.z + 4.5,
        yaw: 0,
        phase: this.rng() * Math.PI * 2,
        moving: false,
        state: 'idle', // 'idle' | 'to_src' | 'loading' | 'to_dst' | 'unloading'
        srcBuilding: null,
        dstBuilding: null,
        cargoType: null,
        cargoAmt: 0,
        waitTimer: 1.0,
        speed: modelId === 'ent_trade_wagon' ? 8.2 : 6.4,
        capacity: modelId === 'ent_trade_wagon' ? 10 : 7,
      };
      this.wagons.push(w);
      return w;
    }

    getBuiltCount(typeId) {
      let c = 0;
      for (const b of this.buildings) {
        if (b.state === 'built' && (!typeId || b.typeId === typeId)) c++;
      }
      return c;
    }

    getTotalCount(typeId) {
      let c = 0;
      for (const b of this.buildings) {
        if (!typeId || b.typeId === typeId) c++;
      }
      return c;
    }

    getActiveSiteCount() {
      let c = 0;
      for (const b of this.buildings) if (b.state !== 'built') c++;
      return c;
    }

    getHousingCapacity() {
      const cfg = global.MedievalTownConfig.BUILDINGS;
      let cap = 0;
      for (const b of this.buildings) {
        if (b.state === 'built') cap += (cfg[b.typeId]?.housing || 0);
      }
      return cap;
    }

    getStockpileAnchor() {
      const built = this.buildings.find((b) => b.state === 'built' && (b.typeId === 'log_storehouse' || b.typeId === 'civ_trading_post'));
      if (built) return { x: built.x, z: built.z, building: built };
      return { x: this.centerX, z: this.centerZ, building: null };
    }

    getGranaryAnchor() {
      const built = this.buildings.find((b) => b.state === 'built' && (b.typeId === 'log_granary' || b.typeId === 'log_storehouse'));
      if (built) return { x: built.x, z: built.z, building: built };
      return { x: this.centerX, z: this.centerZ, building: null };
    }

    /** Collision-safe organic placement near target zone anchor, facing nearest road */
    _findValidBuildSpot(typeId, preferredAnchor, minR, maxR) {
      const def = global.MedievalTownConfig.BUILDINGS[typeId];
      const padR = (def ? def.radius : 7.0) + 2.8;
      const ax = preferredAnchor ? preferredAnchor.x : this.centerX;
      const az = preferredAnchor ? preferredAnchor.z : this.centerZ;

      for (let attempt = 0; attempt < 72; attempt++) {
        const ang = this.rng() * Math.PI * 2;
        const rad = minR + (attempt / 72) * (maxR - minR) + this.rng() * 8;
        const x = ax + Math.cos(ang) * rad;
        const z = az + Math.sin(ang) * rad;

        // Stay clear of campfire clearing center (r < 11m)
        if (Math.hypot(x - this.centerX, z - this.centerZ) < 12.5) continue;

        // Avoid steep terrain (check local slope on 20km rolling hills)
        const h0 = this.worldMap.getHeight(x, z);
        const hx = this.worldMap.getHeight(x + 4, z);
        const hz = this.worldMap.getHeight(x, z + 4);
        if (Math.abs(hx - h0) > 1.9 || Math.abs(hz - h0) > 1.9) continue;

        // Check collision with existing buildings (including active blueprints!)
        let clash = false;
        for (const ob of this.buildings) {
          const odef = global.MedievalTownConfig.BUILDINGS[ob.typeId];
          const minSep = padR + ((odef ? odef.radius : 7.0) + 2.2);
          if (Math.hypot(ob.x - x, ob.z - z) < minSep) { clash = true; break; }
        }
        if (clash) continue;

        // Keep berry bushes & quarry rocks clear (build beside them, not on top of them!)
        if (def.zone !== 'berry' && Math.hypot(x - this.anchors.berryCenter.x, z - this.anchors.berryCenter.z) < 12) continue;
        if (def.zone !== 'quarry' && Math.hypot(x - this.anchors.quarryCenter.x, z - this.anchors.quarryCenter.z) < 12) continue;

        // Compute nice road-facing rotation toward settlement center or nearest road node
        const rot = Math.atan2(this.centerX - x, this.centerZ - z);
        return { x, y: h0, z, rot };
      }
      return null;
    }

    /**
     * Place a brand-new BLUEPRINT (NEVER an instant completed building!)
     */
    placeBlueprint(typeId, simDay, customSpot) {
      const def = global.MedievalTownConfig.BUILDINGS[typeId];
      if (!def) return null;

      let spot = customSpot;
      if (!spot) {
        if (def.zone === 'forest') {
          const fc = this.anchors.forestryCenter;
          // Edge of forestry grove facing town!
          const mid = { x: this.centerX * 0.42 + fc.x * 0.58, z: this.centerZ * 0.42 + fc.z * 0.58 };
          spot = this._findValidBuildSpot(typeId, mid, 6, 36);
        } else if (def.zone === 'berry') {
          const bc = this.anchors.berryCenter;
          const mid = { x: this.centerX * 0.35 + bc.x * 0.65, z: this.centerZ * 0.35 + bc.z * 0.65 };
          spot = this._findValidBuildSpot(typeId, mid, 5, 22);
        } else if (def.zone === 'quarry') {
          const qc = this.anchors.quarryCenter;
          const mid = { x: this.centerX * 0.35 + qc.x * 0.65, z: this.centerZ * 0.35 + qc.z * 0.65 };
          spot = this._findValidBuildSpot(typeId, mid, 5, 26);
        } else if (def.zone === 'farm') {
          const farmAnchor = { x: this.centerX - 18, z: this.centerZ + 44 };
          spot = this._findValidBuildSpot(typeId, farmAnchor, 6, 46);
        } else if (def.zone === 'core') {
          spot = this._findValidBuildSpot(typeId, { x: this.centerX, z: this.centerZ }, 15, Math.max(44, this.territoryRadius * 0.72));
        } else {
          // Residential expands organically outward along roads!
          spot = this._findValidBuildSpot(typeId, { x: this.centerX, z: this.centerZ }, 16, Math.max(48, this.territoryRadius + 24));
        }
      }
      if (!spot) return null;

      // Clear trees directly under the building footprint
      this.worldMap.clearTreesNear(spot.x, spot.z, (def.radius || 6) + 2.2);

      // Connect organic grass-clearing survey spur road cleanly to the building entrance (workers weed it into dirt first!)
      const distCenter = Math.hypot(spot.x - this.centerX, spot.z - this.centerZ);
      const frontX = spot.x + Math.sin(spot.rot) * (def.radius * 0.82);
      const frontZ = spot.z + Math.cos(spot.rot) * (def.radius * 0.82);
      this._connectRoadTo(frontX, frontZ, def.zone === 'core' ? 3.8 : 3.0);

      if (distCenter + 18 > this.territoryRadius) {
        this.territoryRadius = Math.min(260, distCenter + 22);
      }

      const delivered = {};
      const reserved = {};
      for (const rk of Object.keys(def.cost || {})) {
        delivered[rk] = 0;
        reserved[rk] = 0;
      }

      const b = {
        uid: `bldg_${_globalUid++}`,
        factionId: this.id,
        typeId,
        x: spot.x,
        y: spot.y,
        z: spot.z,
        rot: spot.rot,
        state: 'blueprint', // STRICT: ALWAYS starts as blueprint!
        delivered,
        reserved,
        buildProgress: 0,
        activeBuilders: 0,
        localOut: {},
        workTimer: 0,
        workers: [],
      };
      this.buildings.push(b);
      this.pushLog(`📐 规划蓝图：${def.name}（待运送建材）`, simDay || 0);
      return b;
    }

    _bootstrapOpeningBlueprints() {
      // Day-1 opening blueprint set — EVERY ONE starts in Blueprint Mode for builders to haul & build!
      this.placeBlueprint('ind_builders_guild', 0, this._findValidBuildSpot('ind_builders_guild', { x: this.centerX + 14, z: this.centerZ + 6 }, 2, 14));
      this.placeBlueprint('res_logging_camp', 0);
      this.placeBlueprint('food_forager_hut', 0);
      this.placeBlueprint('res_pioneer_tent_hut', 0, this._findValidBuildSpot('res_pioneer_tent_hut', { x: this.centerX - 14, z: this.centerZ - 14 }, 2, 16));
      this.placeBlueprint('log_storehouse', 0, this._findValidBuildSpot('log_storehouse', { x: this.centerX + 2, z: this.centerZ - 19 }, 2, 14));
    }

    /** Check if a blueprint has received all required materials */
    _isBlueprintSupplied(b) {
      const def = global.MedievalTownConfig.BUILDINGS[b.typeId];
      for (const [rk, need] of Object.entries(def.cost || {})) {
        if ((b.delivered[rk] || 0) < need) return false;
      }
      return true;
    }

    /** Find the next needed material for a blueprint accounting for IN-TRANSIT reservations (ZERO over-delivery!) */
    _pickNeededAvailableMat(b) {
      const def = global.MedievalTownConfig.BUILDINGS[b.typeId];
      for (const [rk, need] of Object.entries(def.cost || {})) {
        const committed = (b.delivered[rk] || 0) + (b.reserved[rk] || 0);
        const deficit = need - committed;
        if (deficit > 0 && (this.stock[rk] || 0) >= 1) {
          return { res: rk, amt: Math.min(deficit, Math.floor(this.stock[rk]), 2) };
        }
      }
      return null;
    }

    /** Release any in-transit reservation if a building or road-paving haul task completes or aborts */
    _releaseHaulReservation(task) {
      if (!task || !(task.reservedAmt > 0)) return;
      if (task.kind === 'haul_bp' && task.bldg) {
        const b = task.bldg;
        b.reserved[task.res] = Math.max(0, (b.reserved[task.res] || 0) - task.reservedAmt);
        task.reservedAmt = 0;
      } else if (task.kind === 'haul_pave' && task.edge) {
        task.edge.paveFlagstoneReserved = Math.max(0, (task.edge.paveFlagstoneReserved || 0) - task.reservedAmt);
        task.reservedAmt = 0;
      }
    }

    /** Count villagers currently assigned to a specific road edge task (or any road task of that kind) */
    _countWorkersOnRoad(edge, kind) {
      let c = 0;
      for (const v of this.villagers) {
        if (v.task && v.task.kind === kind && (!edge || v.task.edge === edge)) c++;
      }
      return c;
    }

    /** Count builders currently working on a specific constructing building */
    _countBuildersOnBuilding(bldg) {
      let c = 0;
      for (const v of this.villagers) {
        if (v.task && v.task.kind === 'construct' && v.task.bldg === bldg) c++;
      }
      return c;
    }

    /** Pick an active flagstone-paving blueprint edge that still needs dressed flagstones */
    _pickFlagstonePaveHaul() {
      if ((this.stock.flagstone || 0) < 1) return null;
      for (const e of this.roadEdges) {
        if (e.paveState !== 'pave_blueprint') continue;
        const committed = (e.paveFlagstoneDelivered || 0) + (e.paveFlagstoneReserved || 0);
        const deficit = (e.paveFlagstoneNeed || 3) - committed;
        if (deficit > 0) {
          return { edge: e, amt: Math.min(deficit, Math.floor(this.stock.flagstone), 2) };
        }
      }
      return null;
    }

    /** Deliver carried material to blueprint with strict need cap & automatic excess refund */
    _deliverToBlueprint(b, resKey, amt, simDay, sourceLabel) {
      const cfg = global.MedievalTownConfig;
      const def = cfg.BUILDINGS[b.typeId];
      const need = (def && def.cost && def.cost[resKey]) || 0;
      if (b.state === 'blueprint' && need > 0) {
        const remain = Math.max(0, need - (b.delivered[resKey] || 0));
        const accept = Math.min(amt, remain);
        const excess = amt - accept;
        b.delivered[resKey] = (b.delivered[resKey] || 0) + accept;
        if (excess > 0) this.stock[resKey] = (this.stock[resKey] || 0) + excess;
        if (this._isBlueprintSupplied(b)) {
          b.state = 'constructing';
          b.buildProgress = 0.01;
          this.pushLog(`🔨 ${sourceLabel}：${def.name} 建材齐备，开工搭建脚手架！`, simDay);
        }
      } else {
        this.stock[resKey] = (this.stock[resKey] || 0) + amt;
      }
    }

    /** Sticky Round-Robin Foundation Profession Assignment:
     *  Preserves each villager's existing job so Foresters, Foragers, Farmers, Wagoners & Tavern Keepers
     *  never thrash, while staffing 1st worker at EVERY newly completed building immediately! */
    _rebalanceProfessions() {
      const cfg = global.MedievalTownConfig.BUILDINGS;
      const queues = [];

      const builtGuilds = this.buildings.filter((b) => b.state === 'built' && b.typeId === 'ind_builders_guild');
      const builderCap = Math.max(3, builtGuilds.length * 4 + 1);
      const bq = [];
      for (let i = 0; i < builderCap; i++) {
        bq.push({ profession: 'builder', workplaceUid: builtGuilds[i % Math.max(1, builtGuilds.length)]?.uid || null });
      }
      queues.push(bq);

      let hasTransporter = false;
      for (const b of this.buildings) {
        if (b.state !== 'built' || b.typeId === 'ind_builders_guild') continue;
        const def = cfg[b.typeId];
        if (!def || !def.jobs) continue;
        const q = [];
        for (const [prof, cnt] of Object.entries(def.jobs)) {
          if (prof === 'transporter') hasTransporter = true;
          for (let k = 0; k < cnt; k++) q.push({ profession: prof, workplaceUid: b.uid });
        }
        if (q.length) queues.push(q);
      }

      if (!hasTransporter) {
        queues.push([
          { profession: 'transporter', workplaceUid: null },
          { profession: 'transporter', workplaceUid: null },
        ]);
      }

      const desiredSlots = [];
      if (queues[0] && queues[0].length >= 2) {
        desiredSlots.push(queues[0].shift(), queues[0].shift());
      }
      let remaining = true;
      while (remaining) {
        remaining = false;
        for (const q of queues) {
          if (q.length > 0) {
            desiredSlots.push(q.shift());
            remaining = true;
          }
        }
      }

      // Match villagers to their current slot first (sticky!), then fill remaining unfilled slots round-robin!
      const usedSlotIdx = new Set();
      const unassigned = [];

      for (const v of this.villagers) {
        let matched = -1;
        for (let si = 0; si < desiredSlots.length; si++) {
          if (usedSlotIdx.has(si)) continue;
          const sl = desiredSlots[si];
          if (sl.profession === v.profession && (sl.workplaceUid === v.workplaceUid || !v.workplaceUid)) {
            matched = si;
            break;
          }
        }
        if (matched >= 0) {
          usedSlotIdx.add(matched);
          v.workplaceUid = desiredSlots[matched].workplaceUid;
        } else {
          unassigned.push(v);
        }
      }

      let cursor = 0;
      for (const v of unassigned) {
        while (cursor < desiredSlots.length && usedSlotIdx.has(cursor)) cursor++;
        const sl = cursor < desiredSlots.length
          ? desiredSlots[cursor++]
          : desiredSlots[this.villagers.indexOf(v) % desiredSlots.length];
        if (cursor <= desiredSlots.length) usedSlotIdx.add(cursor - 1);
        if (!v.carryType) {
          this._releaseHaulReservation(v.task);
          v.profession = sl.profession;
          v.workplaceUid = sl.workplaceUid;
          v.state = 'idle';
          v.task = null;
        }
      }
    }

    /**
     * Autonomous Zero-Interference Town Expansion Planner!
     * Drives the settlement organically from Pioneer Camp -> Forestry Loop -> Farms/Wagons -> Bakery/Brewery/Tavern -> Thriving Town!
     */
    _runAutoExpansion(simDay) {
      // 0. Flagstone Road Paving Queue (independent of building slot cap!):
      //    STRICTLY requires built Stonemason's Hut (石匠小屋) AND processed Flagstones (石板) — NEVER uses raw stone!
      //    Only upgrades ALREADY-CLEARED core 'dirt' roads; outer forest/farm roads stay feathered dirt roads!
      if (this.getBuiltCount('res_stonecutter_camp') >= 1 && (this.stock.flagstone || 0) >= 1) {
        const pavingNow = this.roadEdges.filter((e) => e.paveState === 'pave_blueprint' || e.paveState === 'paving').length;
        if (pavingNow < 2) {
          // Pick closest cleared core dirt road to town center
          let bestEdge = null;
          let bestMid = Infinity;
          for (const e of this.roadEdges) {
            if (e.roadState === 'dirt' && !e.paveState) {
              const a = this.roadNodes[e.a], b = this.roadNodes[e.b];
              const midDist = Math.hypot((a.x + b.x) * 0.5 - this.centerX, (a.z + b.z) * 0.5 - this.centerZ);
              const maxEndDist = Math.max(
                Math.hypot(a.x - this.centerX, a.z - this.centerZ),
                Math.hypot(b.x - this.centerX, b.z - this.centerZ)
              );
              if (midDist < 36 && maxEndDist < 50 && midDist < bestMid) {
                bestMid = midDist;
                bestEdge = e;
              }
            }
          }
          if (bestEdge) {
            bestEdge.paveState = 'pave_blueprint';
            bestEdge.paveFlagstoneNeed = 3;
            bestEdge.paveFlagstoneDelivered = 0;
            bestEdge.paveFlagstoneReserved = 0;
            bestEdge.paveProgress = 0;
            bestEdge._lastPaveStep = 0;
            this.roadsDirty = true;
            this.pushLog('📐 规划石板主街工程：等待搬运石匠小屋加工的【石板】(0/3) 至路基铺设！', simDay);
          }
        }
      }

      const activeSites = this.getActiveSiteCount();
      const maxConcurrent = this.villagers.length >= 24 ? 5 : 4;
      if (activeSites >= maxConcurrent) return;

      const pop = this.villagers.length;
      const housingCap = this.getHousingCapacity();
      const plannedHousing = this.buildings
        .filter((b) => b.state !== 'built')
        .reduce((s, b) => s + (global.MedievalTownConfig.BUILDINGS[b.typeId]?.housing || 0), 0);

      // 1. Core Foundation Economy First: Forester, Sawmill, Quarry (raw stone) -> Stonemason's Hut (dressed flagstone)!
      const coreBootstrap = [
        { type: 'res_forester_lodge',   minTotal: 1, req: () => this.getBuiltCount('res_logging_camp') >= 1 },
        { type: 'res_sawmill',          minTotal: 1, req: () => this.getBuiltCount('res_logging_camp') >= 1 },
        { type: 'res_shaft_mine',       minTotal: 1, req: () => this.getBuiltCount('ind_builders_guild') >= 1 },
        { type: 'res_stonecutter_camp', minTotal: 1, req: () => this.getBuiltCount('res_shaft_mine') >= 1 },
      ];
      for (const m of coreBootstrap) {
        if (this.getTotalCount(m.type) < m.minTotal && m.req()) {
          if (this.placeBlueprint(m.type, simDay)) return;
        }
      }

      // 2. Housing pressure: always ensure villagers have homes!
      if (housingCap + plannedHousing < pop + 2) {
        const houseType = pop >= 34 && this.stock.stone >= 8 && this.stock.plank >= 10
          ? 'res_merchant_house'
          : (pop >= 20 && this.stock.plank >= 8 && this.stock.stone >= 5
            ? 'res_timber_burgage'
            : (this.getBuiltCount('res_sawmill') >= 1 && this.stock.plank >= 4 ? 'res_thatch_cottage' : 'res_pioneer_tent_hut'));
        if (this.placeBlueprint(houseType, simDay)) return;
      }

      // 3. Ordered Foundation Industrial & Civic Milestone Progression!
      const milestones = [
        { type: 'food_village_well',     minTotal: 1, req: () => this.getBuiltCount() >= 3 },
        { type: 'log_wagon_post',        minTotal: 1, req: () => this.getBuiltCount('log_storehouse') >= 1 && this.getBuiltCount('res_sawmill') >= 1 },
        { type: 'food_farmhouse_barn',   minTotal: 1, req: () => this.getBuiltCount('res_sawmill') >= 1 },
        { type: 'log_granary',           minTotal: 1, req: () => this.getBuiltCount('food_farmhouse_barn') >= 1 },
        { type: 'ind_blacksmith',        minTotal: 1, req: () => this.getBuiltCount('res_shaft_mine') >= 1 },
        { type: 'food_windmill',         minTotal: 1, req: () => this.getBuiltCount('food_farmhouse_barn') >= 1 },
        { type: 'food_bakery_oven',      minTotal: 1, req: () => this.getBuiltCount('food_windmill') >= 1 },
        { type: 'food_brewery_malthouse',minTotal: 1, req: () => this.getBuiltCount('food_farmhouse_barn') >= 1 },
        { type: 'civ_tavern_inn',        minTotal: 1, req: () => this.getBuiltCount('food_brewery_malthouse') >= 1 },
        { type: 'civ_trading_post',      minTotal: 1, req: () => this.getBuiltCount('log_wagon_post') >= 1 && pop >= 14 },
        { type: 'res_logging_camp',      minTotal: 2, req: () => pop >= 18 },
        { type: 'res_forester_lodge',    minTotal: 2, req: () => this.getBuiltCount('res_logging_camp') >= 2 },
        { type: 'food_farmhouse_barn',   minTotal: 2, req: () => pop >= 20 },
        { type: 'civ_parish_church',     minTotal: 1, req: () => pop >= 22 && this.getBuiltCount('civ_tavern_inn') >= 1 },
        { type: 'ind_builders_guild',    minTotal: 2, req: () => pop >= 26 },
        { type: 'log_wagon_post',        minTotal: 2, req: () => pop >= 28 },
        { type: 'log_storehouse',        minTotal: 2, req: () => pop >= 30 },
        { type: 'civ_manor_hall',        minTotal: 1, req: () => pop >= 34 && this.getBuiltCount('civ_parish_church') >= 1 },
        { type: 'food_bakery_oven',      minTotal: 2, req: () => pop >= 40 },
        { type: 'civ_tavern_inn',        minTotal: 2, req: () => pop >= 46 },
      ];

      for (const m of milestones) {
        if (this.getTotalCount(m.type) < m.minTotal && m.req()) {
          if (this.placeBlueprint(m.type, simDay)) return;
        }
      }

      // 4. Continuous organic residential + town prosperity growth as population grows!
      if (this.buildings.length < 52 && this.stock.log >= 8 && this.stock.plank >= 6) {
        const roll = this.rng();
        const nextType = roll < 0.45 ? 'res_timber_burgage' : (roll < 0.72 ? 'res_thatch_cottage' : 'res_merchant_house');
        this.placeBlueprint(nextType, simDay);
      }
    }

    /** Move an entity toward (tx, tz) with smooth steering and return true upon arrival */
    _moveToward(ent, tx, tz, speed, dt) {
      const dx = tx - ent.x;
      const dz = tz - ent.z;
      const d = Math.hypot(dx, dz);
      if (d <= Math.max(0.45, speed * dt)) {
        ent.x = tx;
        ent.z = tz;
        return true;
      }
      const targetYaw = Math.atan2(dx, dz);
      // Smooth heading interpolation so wagons & villagers turn naturally without snap-drifting
      const diff = ((targetYaw - (ent.yaw || 0) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      ent.yaw = (ent.yaw || 0) + diff * Math.min(1, dt * 8.0);
      ent.x += (dx / d) * speed * dt;
      ent.z += (dz / d) * speed * dt;
      return false;
    }

    _stepVillager(v, dt, simDay) {
      const cfg = global.MedievalTownConfig;
      const prof = cfg.PROFESSIONS[v.profession] || cfg.PROFESSIONS.builder;
      const speed = prof.speed || 4.4;
      const wp = v.workplaceUid ? this.buildings.find((b) => b.uid === v.workplaceUid) : null;

      // Off-duty Tavern Visit (when built tavern has ale/food -> boosts satisfaction!)
      v.socialTimer -= dt;
      if (v.state === 'idle' && v.socialTimer <= 0 && !v.carryType) {
        const tavern = this.buildings.find((b) => b.state === 'built' && b.typeId === 'civ_tavern_inn');
        if (tavern && (this.stock.ale >= 1 || this.stock.bread >= 1 || this.stock.berry >= 1)) {
          v.socialTimer = 38 + this.rng() * 35;
          v.state = 'tavern_relax';
          v.task = { targetBuilding: tavern, phase: 'walk' };
          v.targetX = tavern.x + (this.rng() - 0.5) * 6;
          v.targetZ = tavern.z + 5.8 + (this.rng() - 0.5) * 2.5;
        } else {
          v.socialTimer = 18;
        }
      }

      if (v.state === 'tavern_relax') {
        if (v.task.phase === 'walk') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            v.task.phase = 'drink';
            v.workTimer = 3.2;
            if (this.stock.ale >= 1) { this.stock.ale--; this.stock.gold += 3; }
            else if (this.stock.bread >= 1) { this.stock.bread--; this.stock.gold += 2; }
          }
        } else {
          v.animMode = 'cheer';
          v.workTimer -= dt;
          if (v.workTimer <= 0) {
            v.state = 'idle';
            v.task = null;
          }
        }
        return;
      }

      // ==================== 1. BUILDER / PAVER (Construct Buildings + Weed Grass into Dirt Roads + Haul Flagstone & Pave Flagstone Roads) ====================
      if (v.profession === 'builder') {
        if (v.state === 'idle') {
          const totalBuilders = this.villagers.filter((x) => x.profession === 'builder').length;
          const maxSimultaneousClearers = Math.max(2, Math.floor(totalBuilders * 0.5));

          // Priority A: Work on an actively constructing building (< 2 builders on it)
          const activeConstruct = this.buildings.find((b) => b.state === 'constructing' && this._countBuildersOnBuilding(b) < 2);
          if (activeConstruct) {
            const ang = this.rng() * Math.PI * 2;
            const r = (cfg.BUILDINGS[activeConstruct.typeId]?.radius || 6) + 0.4;
            v.state = 'move_to_work';
            v.task = { kind: 'construct', bldg: activeConstruct };
            v.targetX = activeConstruct.x + Math.cos(ang) * r;
            v.targetZ = activeConstruct.z + Math.sin(ang) * r;
            return;
          }

          // Priority B: Weed / Clear Grass on planned roads so they become real Dirt Roads!
          if (this._countWorkersOnRoad(null, 'clear_road') < maxSimultaneousClearers) {
            const clearEdge = this.roadEdges.find((e) =>
              (e.roadState === 'clearing' || e.roadState === 'clearing_blueprint') && this._countWorkersOnRoad(e, 'clear_road') === 0
            );
            if (clearEdge) {
              const na = this.roadNodes[clearEdge.a], nb = this.roadNodes[clearEdge.b];
              const t = Math.max(0.05, Math.min(0.95, clearEdge.clearProgress || 0.05));
              v.state = 'move_to_work';
              v.task = { kind: 'clear_road', edge: clearEdge };
              v.targetX = na.x + (nb.x - na.x) * t;
              v.targetZ = na.z + (nb.z - na.z) * t;
              return;
            }
          }

          // Priority C: Physically Pave road edges that already received dressed Flagstones (0% -> 100% Voronoi Flagstone!)
          const pavingEdge = this.roadEdges.find((e) => e.paveState === 'paving' && this._countWorkersOnRoad(e, 'pave_road') === 0);
          if (pavingEdge) {
            const na = this.roadNodes[pavingEdge.a], nb = this.roadNodes[pavingEdge.b];
            const t = Math.max(0.05, Math.min(0.95, pavingEdge.paveProgress || 0.05));
            v.state = 'move_to_work';
            v.task = { kind: 'pave_road', edge: pavingEdge };
            v.targetX = na.x + (nb.x - na.x) * t;
            v.targetZ = na.z + (nb.z - na.z) * t;
            return;
          }

          // Priority D: Haul dressed Flagstones (石板 from Stonemason's Hut) to 'pave_blueprint' road shoulder!
          const paveHaul = this._pickFlagstonePaveHaul();
          if (paveHaul) {
            paveHaul.edge.paveFlagstoneReserved = (paveHaul.edge.paveFlagstoneReserved || 0) + paveHaul.amt;
            const sp = this.getStockpileAnchor();
            v.state = 'move_to_pickup';
            v.task = { kind: 'haul_pave', edge: paveHaul.edge, res: 'flagstone', amt: paveHaul.amt, reservedAmt: paveHaul.amt };
            v.targetX = sp.x + (this.rng() - 0.5) * 3.5;
            v.targetZ = sp.z + (this.rng() - 0.5) * 3.5;
            return;
          }

          // Priority E: Haul missing building material from Stockpile -> Blueprint (with strict in-transit reservation!)
          for (const bp of this.buildings) {
            if (bp.state !== 'blueprint') continue;
            const need = this._pickNeededAvailableMat(bp);
            if (need) {
              bp.reserved[need.res] = (bp.reserved[need.res] || 0) + need.amt;
              const sp = this.getStockpileAnchor();
              v.state = 'move_to_pickup';
              v.task = { kind: 'haul_bp', bldg: bp, res: need.res, amt: need.amt, reservedAmt: need.amt };
              v.targetX = sp.x + (this.rng() - 0.5) * 4;
              v.targetZ = sp.z + (this.rng() - 0.5) * 4;
              return;
            }
          }

          // Priority F: Fallback assist any constructing building or any uncleared/paving road!
          const anyConstruct = this.buildings.find((b) => b.state === 'constructing');
          if (anyConstruct) {
            const ang = this.rng() * Math.PI * 2;
            const r = (cfg.BUILDINGS[anyConstruct.typeId]?.radius || 6) + 0.4;
            v.state = 'move_to_work';
            v.task = { kind: 'construct', bldg: anyConstruct };
            v.targetX = anyConstruct.x + Math.cos(ang) * r;
            v.targetZ = anyConstruct.z + Math.sin(ang) * r;
            return;
          }
          const anyClear = this.roadEdges.find((e) => e.roadState === 'clearing' || e.roadState === 'clearing_blueprint');
          if (anyClear) {
            const na = this.roadNodes[anyClear.a], nb = this.roadNodes[anyClear.b];
            const t = Math.max(0.05, Math.min(0.95, anyClear.clearProgress || 0.05));
            v.state = 'move_to_work';
            v.task = { kind: 'clear_road', edge: anyClear };
            v.targetX = na.x + (nb.x - na.x) * t;
            v.targetZ = na.z + (nb.z - na.z) * t;
            return;
          }
          const anyPave = this.roadEdges.find((e) => e.paveState === 'paving');
          if (anyPave) {
            const na = this.roadNodes[anyPave.a], nb = this.roadNodes[anyPave.b];
            const t = Math.max(0.05, Math.min(0.95, anyPave.paveProgress || 0.05));
            v.state = 'move_to_work';
            v.task = { kind: 'pave_road', edge: anyPave };
            v.targetX = na.x + (nb.x - na.x) * t;
            v.targetZ = na.z + (nb.z - na.z) * t;
            return;
          }
          v.animMode = 'idle';
          return;
        }

        // Building blueprint haul pickup & drop
        if (v.state === 'move_to_pickup' && v.task?.kind === 'haul_bp') {
          v.animMode = 'walk';
          if (v.task.bldg.state !== 'blueprint') {
            this._releaseHaulReservation(v.task);
            v.state = 'idle'; v.task = null;
            return;
          }
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            const avail = Math.min(v.task.amt, Math.floor(this.stock[v.task.res] || 0));
            if (avail > 0) {
              this.stock[v.task.res] -= avail;
              if (avail < v.task.reservedAmt) {
                v.task.bldg.reserved[v.task.res] = Math.max(0, (v.task.bldg.reserved[v.task.res] || 0) - (v.task.reservedAmt - avail));
                v.task.reservedAmt = avail;
              }
              v.carryType = v.task.res;
              v.carryAmt = avail;
              v.state = 'move_to_drop';
              v.targetX = v.task.bldg.x + (this.rng() - 0.5) * 4;
              v.targetZ = v.task.bldg.z + (this.rng() - 0.5) * 4;
            } else {
              this._releaseHaulReservation(v.task);
              v.state = 'idle';
              v.task = null;
            }
          }
          return;
        }

        if (v.state === 'move_to_drop' && v.task?.kind === 'haul_bp') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed * 0.92, dt)) {
            this._releaseHaulReservation(v.task);
            this._deliverToBlueprint(v.task.bldg, v.carryType, v.carryAmt, simDay, '建筑工备料完成');
            v.carryType = null;
            v.carryAmt = 0;
            v.state = 'idle';
            v.task = null;
          }
          return;
        }

        // Flagstone road haul pickup & drop (dressed Flagstone slabs from Stockpile -> road shoulder!)
        if (v.state === 'move_to_pickup' && v.task?.kind === 'haul_pave') {
          v.animMode = 'walk';
          const e = v.task.edge;
          if (e.paveState !== 'pave_blueprint') {
            this._releaseHaulReservation(v.task);
            v.state = 'idle'; v.task = null;
            return;
          }
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            const avail = Math.min(v.task.amt, Math.floor(this.stock.flagstone || 0));
            if (avail > 0) {
              this.stock.flagstone -= avail;
              if (avail < v.task.reservedAmt) {
                e.paveFlagstoneReserved = Math.max(0, (e.paveFlagstoneReserved || 0) - (v.task.reservedAmt - avail));
                v.task.reservedAmt = avail;
              }
              v.carryType = 'flagstone';
              v.carryAmt = avail;
              const na = this.roadNodes[e.a], nb = this.roadNodes[e.b];
              v.state = 'move_to_drop';
              v.targetX = (na.x + nb.x) * 0.5;
              v.targetZ = (na.z + nb.z) * 0.5;
            } else {
              this._releaseHaulReservation(v.task);
              v.state = 'idle'; v.task = null;
            }
          }
          return;
        }

        if (v.state === 'move_to_drop' && v.task?.kind === 'haul_pave') {
          v.animMode = 'walk';
          const e = v.task.edge;
          if (this._moveToward(v, v.targetX, v.targetZ, speed * 0.88, dt)) {
            this._releaseHaulReservation(v.task);
            if (e.paveState === 'pave_blueprint') {
              const remain = Math.max(0, (e.paveFlagstoneNeed || 3) - (e.paveFlagstoneDelivered || 0));
              const accept = Math.min(v.carryAmt, remain);
              const excess = v.carryAmt - accept;
              e.paveFlagstoneDelivered = (e.paveFlagstoneDelivered || 0) + accept;
              if (excess > 0) this.stock.flagstone = (this.stock.flagstone || 0) + excess;
              this.roadsDirty = true;
              if (e.paveFlagstoneDelivered >= (e.paveFlagstoneNeed || 3)) {
                e.paveState = 'paving';
                e.paveProgress = 0.02;
                e._lastPaveStep = 0;
                this.pushLog(`⬜ 石板运抵路基（${e.paveFlagstoneDelivered}/${e.paveFlagstoneNeed}），铺路工开始铺砌石板路！`, simDay);
              }
            } else {
              this.stock.flagstone = (this.stock.flagstone || 0) + v.carryAmt;
            }
            v.carryType = null;
            v.carryAmt = 0;
            v.state = 'idle';
            v.task = null;
          }
          return;
        }

        // Grass-clearing road worker (weeds grassy survey strip from 0% -> 100% into real Dirt Road!)
        if (v.state === 'move_to_work' && v.task?.kind === 'clear_road') {
          v.animMode = 'walk';
          const e = v.task.edge;
          if (e.roadState !== 'clearing_blueprint' && e.roadState !== 'clearing') { v.state = 'idle'; v.task = null; return; }
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            e.roadState = 'clearing';
            this.roadsDirty = true;
            v.state = 'working';
          }
          return;
        }

        if (v.state === 'working' && v.task?.kind === 'clear_road') {
          const e = v.task.edge;
          if (e.roadState !== 'clearing_blueprint' && e.roadState !== 'clearing') { v.state = 'idle'; v.task = null; return; }
          e.roadState = 'clearing';
          v.animMode = 'work';
          e.clearProgress = Math.min(1.0, (e.clearProgress || 0) + dt / 4.2);
          // Physically walk along the road edge as weeds are cleared behind the worker!
          const na = this.roadNodes[e.a], nb = this.roadNodes[e.b];
          const px = na.x + (nb.x - na.x) * e.clearProgress;
          const pz = na.z + (nb.z - na.z) * e.clearProgress;
          v.yaw = Math.atan2(nb.x - na.x, nb.z - na.z);
          v.x = v.x * 0.85 + px * 0.15;
          v.z = v.z * 0.85 + pz * 0.15;

          const step = Math.floor(e.clearProgress * 5);
          if (step > (e._lastClearStep || 0)) {
            e._lastClearStep = step;
            this.roadsDirty = true;
          }
          if (e.clearProgress >= 1.0) {
            e.roadState = 'dirt';
            e.type = 'dirt';
            e.clearProgress = 1.0;
            this.roadsDirty = true;
            this.pushLog('🌿 除草清表完工：踏出自然羽化乡间土路！', simDay);
            v.state = 'idle';
            v.task = null;
          }
          return;
        }

        // Flagstone paving road worker (lays dressed Flagstones from 0% -> 100% into Voronoi Flagstone Road!)
        if (v.state === 'move_to_work' && v.task?.kind === 'pave_road') {
          v.animMode = 'walk';
          if (v.task.edge.paveState !== 'paving') { v.state = 'idle'; v.task = null; return; }
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            v.state = 'working';
          }
          return;
        }

        if (v.state === 'working' && v.task?.kind === 'pave_road') {
          const e = v.task.edge;
          if (e.paveState !== 'paving') { v.state = 'idle'; v.task = null; return; }
          v.animMode = 'work';
          e.paveProgress = Math.min(1.0, (e.paveProgress || 0) + dt / 5.2);
          // Physically walk along the road laying flagstones!
          const na = this.roadNodes[e.a], nb = this.roadNodes[e.b];
          const px = na.x + (nb.x - na.x) * e.paveProgress;
          const pz = na.z + (nb.z - na.z) * e.paveProgress;
          v.yaw = Math.atan2(nb.x - na.x, nb.z - na.z);
          v.x = v.x * 0.85 + px * 0.15;
          v.z = v.z * 0.85 + pz * 0.15;

          const step = Math.floor(e.paveProgress * 5);
          if (step > (e._lastPaveStep || 0)) {
            e._lastPaveStep = step;
            this.roadsDirty = true;
          }
          if (e.paveProgress >= 1.0) {
            e.paveState = 'done';
            e.roadState = 'flagstone';
            e.type = 'flagstone';
            e.width = Math.max(e.width || 3.4, 4.2);
            this.roadsDirty = true;
            this.pushLog('⬜ 石板路铺设竣工：已切换为 Voronoi 无缝石板主街！', simDay);
            v.state = 'idle';
            v.task = null;
          }
          return;
        }

        if (v.state === 'move_to_work' && v.task?.kind === 'construct') {
          v.animMode = 'walk';
          if (v.task.bldg.state !== 'constructing') { v.state = 'idle'; v.task = null; return; }
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            v.state = 'working';
            v.yaw = Math.atan2(v.task.bldg.x - v.x, v.task.bldg.z - v.z);
          }
          return;
        }

        if (v.state === 'working' && v.task?.kind === 'construct') {
          const b = v.task.bldg;
          if (b.state !== 'constructing') { v.state = 'idle'; v.task = null; return; }
          v.animMode = 'work';
          b.activeBuilders++;
          const def = cfg.BUILDINGS[b.typeId];
          const buildDur = Math.max(6, def ? def.buildTime : 12);
          b.buildProgress = Math.min(1.0, b.buildProgress + dt / buildDur);
          if (b.buildProgress >= 1.0) {
            b.state = 'built';
            b.buildProgress = 1.0;
            this.pushLog(`✅ 竣工交付使用：${def.name}`, simDay);
            // If Wagon Post just completed, immediately commission its real Ox-Cart & Covered Trade Wagon!
            if (b.typeId === 'log_wagon_post') {
              this._spawnWagon(b, 'ent_oxcart_barrow');
              this._spawnWagon(b, 'ent_trade_wagon');
              this.pushLog(`🛒 车马驿站投入运营：派出牛车与四轮篷布马车承担跨区大宗转运！`, simDay);
            }
            v.state = 'idle';
            v.task = null;
            this._rebalanceProfessions();
          }
          return;
        }
      }

      // ==================== 2. WOODCUTTER (Fell Real Trees -> Log, OR Sawmill Log -> Plank) ====================
      if (v.profession === 'woodcutter') {
        const isSawmill = wp && wp.typeId === 'res_sawmill';
        if (isSawmill) {
          this._stepProcessorWorker(v, wp, 'log', 2, 'plank', 5, 3.8, speed, dt);
          return;
        }
        if (v.state === 'idle') {
          const base = wp || { x: this.anchors.forestryCenter.x, z: this.anchors.forestryCenter.z };
          const tree = this.worldMap.findNearestMatureTree(this.id, base.x, base.z, 140);
          if (tree) {
            tree.reservedBy = v.uid;
            v.state = 'move_to_work';
            v.task = { kind: 'chop', tree };
            v.targetX = tree.x + 1.2;
            v.targetZ = tree.z + 1.2;
          } else {
            v.animMode = 'idle';
          }
          return;
        }
        if (v.state === 'move_to_work' && v.task?.kind === 'chop') {
          v.animMode = 'walk';
          if (v.task.tree.state !== 'mature') { v.state = 'idle'; v.task = null; return; }
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            v.state = 'working';
            v.workTimer = 3.2;
            v.yaw = Math.atan2(v.task.tree.x - v.x, v.task.tree.z - v.z);
          }
          return;
        }
        if (v.state === 'working' && v.task?.kind === 'chop') {
          v.animMode = 'work';
          v.workTimer -= dt;
          if (v.workTimer <= 0) {
            this.worldMap.fellTree(v.task.tree);
            v.carryType = 'log';
            v.carryAmt = 3;
            v.state = 'move_to_drop';
            const dst = wp || this.getStockpileAnchor();
            v.targetX = dst.x + (this.rng() - 0.5) * 4;
            v.targetZ = dst.z + (this.rng() - 0.5) * 4;
          }
          return;
        }
        if (v.state === 'move_to_drop' && v.task?.kind === 'chop') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed * 0.9, dt)) {
            if (wp) wp.localOut.log = (wp.localOut.log || 0) + v.carryAmt;
            this.stock.log += v.carryAmt;
            v.carryType = null;
            v.carryAmt = 0;
            v.state = 'idle';
            v.task = null;
          }
          return;
        }
      }

      // ==================== 3. FORESTER (Replant Cut Stumps & Forestry Clearings -> Growing Saplings!) ====================
      if (v.profession === 'forester') {
        if (v.state === 'idle') {
          const base = wp || this.anchors.forestryCenter;
          const stump = this.worldMap.findNearestStumpForForester(this.id, base.x, base.z, 130);
          if (stump) {
            stump.reservedBy = v.uid;
            v.state = 'move_to_work';
            v.task = { kind: 'plant', stump };
            v.targetX = stump.x + 1.0;
            v.targetZ = stump.z + 1.0;
          } else {
            // Patrol forestry zone & plant fresh sapling in open glade if trees < 145
            const fc = this.anchors.forestryCenter;
            const ang = this.rng() * Math.PI * 2;
            const rad = 6 + this.rng() * (fc.r - 8);
            const px = fc.x + Math.cos(ang) * rad;
            const pz = fc.z + Math.sin(ang) * rad;
            v.state = 'move_to_work';
            v.task = { kind: 'plant_new', pos: { x: px, z: pz } };
            v.targetX = px;
            v.targetZ = pz;
          }
          return;
        }
        if (v.state === 'move_to_work') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            v.state = 'working';
            v.workTimer = 2.6;
          }
          return;
        }
        if (v.state === 'working') {
          v.animMode = 'work';
          v.workTimer -= dt;
          if (v.workTimer <= 0) {
            if (v.task?.kind === 'plant' && v.task.stump) {
              this.worldMap.plantSaplingAt(v.task.stump, this.id);
            } else if (v.task?.kind === 'plant_new' && this.worldMap.telemetry.matureCount + this.worldMap.telemetry.saplingCount < 165) {
              this.worldMap.plantSaplingAt(v.task.pos, this.id);
            }
            v.state = 'idle';
            v.task = null;
          }
          return;
        }
      }

      // ==================== 4. FORAGER (Wild Berry Bushes -> Berry Basket -> Hut/Granary) ====================
      if (v.profession === 'forager') {
        if (v.state === 'idle') {
          const bushes = this.worldMap.berryBushes.filter((b) => b.factionId === this.id && b.berries >= 2);
          const pick = bushes.length ? bushes[Math.floor(this.rng() * bushes.length)] : null;
          if (pick) {
            v.state = 'move_to_work';
            v.task = { kind: 'berry', bush: pick };
            v.targetX = pick.x + 1.1;
            v.targetZ = pick.z + 1.1;
          }
          return;
        }
        if (v.state === 'move_to_work') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            v.state = 'working';
            v.workTimer = 2.8;
          }
          return;
        }
        if (v.state === 'working') {
          v.animMode = 'work';
          v.workTimer -= dt;
          if (v.workTimer <= 0) {
            const b = v.task.bush;
            const take = Math.min(3, Math.max(1, Math.floor(b.berries)));
            b.berries = Math.max(0, b.berries - take);
            v.carryType = 'berry';
            v.carryAmt = take;
            v.state = 'move_to_drop';
            const dst = wp || this.getGranaryAnchor();
            v.targetX = dst.x + (this.rng() - 0.5) * 3;
            v.targetZ = dst.z + (this.rng() - 0.5) * 3;
          }
          return;
        }
        if (v.state === 'move_to_drop') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            if (wp) wp.localOut.berry = (wp.localOut.berry || 0) + v.carryAmt;
            this.stock.berry += v.carryAmt;
            v.carryType = null;
            v.carryAmt = 0;
            v.state = 'idle';
            v.task = null;
          }
          return;
        }
      }

      // ==================== 5. STONECUTTER (Quarry Boulders -> Stone -> Camp/Storehouse) ====================
      if (v.profession === 'stonecutter') {
        if (v.state === 'idle') {
          const rocks = this.worldMap.quarryNodes.filter((q) => q.factionId === this.id);
          const pick = rocks.length ? rocks[Math.floor(this.rng() * rocks.length)] : null;
          if (pick) {
            v.state = 'move_to_work';
            v.task = { kind: 'mine', rock: pick };
            v.targetX = pick.x + 1.6;
            v.targetZ = pick.z + 1.6;
          }
          return;
        }
        if (v.state === 'move_to_work') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            v.state = 'working';
            v.workTimer = 3.5;
          }
          return;
        }
        if (v.state === 'working') {
          v.animMode = 'work';
          v.workTimer -= dt;
          if (v.workTimer <= 0) {
            v.carryType = 'stone';
            v.carryAmt = 4;
            v.state = 'move_to_drop';
            const dst = wp || this.getStockpileAnchor();
            v.targetX = dst.x + (this.rng() - 0.5) * 4;
            v.targetZ = dst.z + (this.rng() - 0.5) * 4;
          }
          return;
        }
        if (v.state === 'move_to_drop') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed * 0.88, dt)) {
            if (wp) wp.localOut.stone = (wp.localOut.stone || 0) + v.carryAmt;
            this.stock.stone += v.carryAmt;
            v.carryType = null;
            v.carryAmt = 0;
            v.state = 'idle';
            v.task = null;
          }
          return;
        }
      }

      // ==================== 5B. STONEMASON (Stonemason's Hut: Raw Stone x2 -> Dressed Flagstone x3!) ====================
      if (v.profession === 'stonemason' && wp) {
        this._stepProcessorWorker(v, wp, 'stone', 2, 'flagstone', 3, 4.0, speed, dt);
        return;
      }

      // ==================== 6. FARMER (Plowed Wheat Field beside Farmhouse Barn -> Wheat!) ====================
      if (v.profession === 'farmer') {
        const barn = wp || this.buildings.find((b) => b.state === 'built' && b.typeId === 'food_farmhouse_barn');
        if (!barn) { v.animMode = 'idle'; return; }
        if (v.state === 'idle') {
          const fx = barn.x + Math.cos(barn.rot + 0.5) * 11.5 + (this.rng() - 0.5) * 9;
          const fz = barn.z + Math.sin(barn.rot + 0.5) * 11.5 + (this.rng() - 0.5) * 6;
          v.state = 'move_to_work';
          v.targetX = fx;
          v.targetZ = fz;
          return;
        }
        if (v.state === 'move_to_work') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            v.state = 'working';
            v.workTimer = 3.6;
          }
          return;
        }
        if (v.state === 'working') {
          v.animMode = 'work';
          v.workTimer -= dt;
          if (v.workTimer <= 0) {
            v.carryType = 'wheat';
            v.carryAmt = 3;
            v.state = 'move_to_drop';
            v.targetX = barn.x;
            v.targetZ = barn.z;
          }
          return;
        }
        if (v.state === 'move_to_drop') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            barn.localOut.wheat = (barn.localOut.wheat || 0) + v.carryAmt;
            this.stock.wheat += v.carryAmt;
            v.carryType = null;
            v.carryAmt = 0;
            v.state = 'idle';
          }
          return;
        }
      }

      // ==================== 7. ARTISAN (Windmill / Bakery / Brewery / Blacksmith) ====================
      if (v.profession === 'artisan' && wp) {
        if (wp.typeId === 'food_windmill') {
          this._stepProcessorWorker(v, wp, 'wheat', 2, 'flour', 3, 5.2, speed, dt);
        } else if (wp.typeId === 'food_bakery_oven') {
          this._stepProcessorWorker(v, wp, 'flour', 2, 'bread', 4, 4.8, speed, dt);
        } else if (wp.typeId === 'food_brewery_malthouse') {
          this._stepProcessorWorker(v, wp, 'wheat', 2, 'ale', 3, 5.4, speed, dt);
        } else if (wp.typeId === 'ind_blacksmith') {
          this._stepProcessorWorker(v, wp, 'stone', 1, 'tool', 2, 6.2, speed, dt);
        }
        return;
      }

      // ==================== 8. TAVERN KEEPER (Stocks Ale & Serves Tavern Patrons) ====================
      if (v.profession === 'tavern_keeper' && wp) {
        if (v.state === 'idle') {
          const gran = this.getGranaryAnchor();
          v.state = 'move_to_pickup';
          v.targetX = gran.x;
          v.targetZ = gran.z;
          return;
        }
        if (v.state === 'move_to_pickup') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            v.carryType = 'ale';
            v.carryAmt = 1;
            v.state = 'move_to_drop';
            v.targetX = wp.x + (this.rng() - 0.5) * 4;
            v.targetZ = wp.z + 4.5;
          }
          return;
        }
        if (v.state === 'move_to_drop') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            v.carryType = null;
            v.carryAmt = 0;
            v.state = 'working';
            v.workTimer = 6.5;
          }
          return;
        }
        if (v.state === 'working') {
          v.animMode = 'wave';
          v.workTimer -= dt;
          if (v.workTimer <= 0) v.state = 'idle';
          return;
        }
      }

      // ==================== 9. TRANSPORTER & WAGONER (Storehouse / Granary Logistics + Blueprint Supply) ====================
      if (v.profession === 'transporter' || v.profession === 'wagoner') {
        if (v.state === 'idle') {
          // Help deliver materials to any active blueprint first (strict in-transit reservation)!
          for (const bp of this.buildings) {
            if (bp.state !== 'blueprint') continue;
            const need = this._pickNeededAvailableMat(bp);
            if (need) {
              bp.reserved[need.res] = (bp.reserved[need.res] || 0) + need.amt;
              const sp = this.getStockpileAnchor();
              v.state = 'move_to_pickup';
              v.task = { kind: 'haul_bp', bldg: bp, res: need.res, amt: need.amt, reservedAmt: need.amt };
              v.targetX = sp.x + (this.rng() - 0.5) * 3.5;
              v.targetZ = sp.z + (this.rng() - 0.5) * 3.5;
              return;
            }
          }
          // Help deliver dressed Flagstones to any queued flagstone road paving site!
          const paveHaul = this._pickFlagstonePaveHaul();
          if (paveHaul) {
            paveHaul.edge.paveFlagstoneReserved = (paveHaul.edge.paveFlagstoneReserved || 0) + paveHaul.amt;
            const sp = this.getStockpileAnchor();
            v.state = 'move_to_pickup';
            v.task = { kind: 'haul_pave', edge: paveHaul.edge, res: 'flagstone', amt: paveHaul.amt, reservedAmt: paveHaul.amt };
            v.targetX = sp.x + (this.rng() - 0.5) * 3.5;
            v.targetZ = sp.z + (this.rng() - 0.5) * 3.5;
            return;
          }
          // Otherwise shuttle goods from any workshop to Storehouse / Granary / Trading Post!
          const producers = this.buildings.filter((b) => b.state === 'built' && (
            b.typeId === 'res_logging_camp' || b.typeId === 'res_sawmill' || b.typeId === 'food_forager_hut'
            || b.typeId === 'food_farmhouse_barn' || b.typeId === 'res_shaft_mine' || b.typeId === 'res_stonecutter_camp'
            || b.typeId === 'food_bakery_oven' || b.typeId === 'food_brewery_malthouse'
          ));
          if (producers.length > 0) {
            const src = producers[Math.floor(this.rng() * producers.length)];
            const dst = (src.typeId.startsWith('food_')) ? this.getGranaryAnchor() : this.getStockpileAnchor();
            const cType = src.typeId === 'res_logging_camp' ? 'log'
              : (src.typeId === 'res_sawmill' ? 'plank'
              : (src.typeId === 'res_shaft_mine' ? 'stone'
              : (src.typeId === 'res_stonecutter_camp' ? 'flagstone'
              : (src.typeId === 'food_farmhouse_barn' ? 'wheat'
              : (src.typeId === 'food_bakery_oven' ? 'bread'
              : (src.typeId === 'food_brewery_malthouse' ? 'ale' : 'berry'))))));
            v.state = 'move_to_pickup';
            v.task = { kind: 'shuttle', src, dst, res: cType };
            v.targetX = src.x + (this.rng() - 0.5) * 3;
            v.targetZ = src.z + (this.rng() - 0.5) * 3;
          } else {
            v.animMode = 'idle';
          }
          return;
        }

        if (v.state === 'move_to_pickup') {
          v.animMode = 'walk';
          if (v.task?.kind === 'haul_bp' && v.task.bldg.state !== 'blueprint') {
            this._releaseHaulReservation(v.task);
            v.state = 'idle'; v.task = null;
            return;
          }
          if (v.task?.kind === 'haul_pave' && v.task.edge.paveState !== 'pave_blueprint') {
            this._releaseHaulReservation(v.task);
            v.state = 'idle'; v.task = null;
            return;
          }
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            if (v.task?.kind === 'haul_bp') {
              const avail = Math.min(v.task.amt, Math.floor(this.stock[v.task.res] || 0));
              if (avail > 0) {
                this.stock[v.task.res] -= avail;
                if (avail < v.task.reservedAmt) {
                  v.task.bldg.reserved[v.task.res] = Math.max(0, (v.task.bldg.reserved[v.task.res] || 0) - (v.task.reservedAmt - avail));
                  v.task.reservedAmt = avail;
                }
                v.carryType = v.task.res;
                v.carryAmt = avail;
                v.state = 'move_to_drop';
                v.targetX = v.task.bldg.x;
                v.targetZ = v.task.bldg.z;
              } else {
                this._releaseHaulReservation(v.task);
                v.state = 'idle'; v.task = null;
              }
            } else if (v.task?.kind === 'haul_pave') {
              const e = v.task.edge;
              const avail = Math.min(v.task.amt, Math.floor(this.stock.flagstone || 0));
              if (avail > 0) {
                this.stock.flagstone -= avail;
                if (avail < v.task.reservedAmt) {
                  e.paveFlagstoneReserved = Math.max(0, (e.paveFlagstoneReserved || 0) - (v.task.reservedAmt - avail));
                  v.task.reservedAmt = avail;
                }
                v.carryType = 'flagstone';
                v.carryAmt = avail;
                const na = this.roadNodes[e.a], nb = this.roadNodes[e.b];
                v.state = 'move_to_drop';
                v.targetX = (na.x + nb.x) * 0.5;
                v.targetZ = (na.z + nb.z) * 0.5;
              } else {
                this._releaseHaulReservation(v.task);
                v.state = 'idle'; v.task = null;
              }
            } else if (v.task?.kind === 'shuttle') {
              v.carryType = v.task.res;
              v.carryAmt = 2;
              v.state = 'move_to_drop';
              v.targetX = v.task.dst.x + (this.rng() - 0.5) * 3.5;
              v.targetZ = v.task.dst.z + (this.rng() - 0.5) * 3.5;
            }
          }
          return;
        }

        if (v.state === 'move_to_drop') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed * 0.94, dt)) {
            if (v.task?.kind === 'haul_bp') {
              this._releaseHaulReservation(v.task);
              this._deliverToBlueprint(v.task.bldg, v.carryType, v.carryAmt, simDay, '货栈配料送达');
            } else if (v.task?.kind === 'haul_pave') {
              const e = v.task.edge;
              this._releaseHaulReservation(v.task);
              if (e.paveState === 'pave_blueprint') {
                const remain = Math.max(0, (e.paveFlagstoneNeed || 3) - (e.paveFlagstoneDelivered || 0));
                const accept = Math.min(v.carryAmt, remain);
                const excess = v.carryAmt - accept;
                e.paveFlagstoneDelivered = (e.paveFlagstoneDelivered || 0) + accept;
                if (excess > 0) this.stock.flagstone = (this.stock.flagstone || 0) + excess;
                this.roadsDirty = true;
                if (e.paveFlagstoneDelivered >= (e.paveFlagstoneNeed || 3)) {
                  e.paveState = 'paving';
                  e.paveProgress = 0.02;
                  e._lastPaveStep = 0;
                  this.pushLog(`⬜ 搬运工运抵石板（${e.paveFlagstoneDelivered}/${e.paveFlagstoneNeed}），铺路工开工铺砌石板路！`, simDay);
                }
              } else {
                this.stock.flagstone = (this.stock.flagstone || 0) + v.carryAmt;
              }
            } else if (v.task?.kind === 'shuttle') {
              // Bonus logistics throughput efficiency from storehouse/trading post!
              if (this.getBuiltCount('civ_trading_post') >= 1) this.stock.gold += 1;
            }
            v.carryType = null;
            v.carryAmt = 0;
            v.state = 'idle';
            v.task = null;
          }
          return;
        }
      }
    }

    _stepProcessorWorker(v, wp, inRes, inAmt, outRes, outAmt, workSec, speed, dt) {
      if (v.state === 'idle') {
        if ((this.stock[inRes] || 0) >= inAmt) {
          const sp = inRes === 'wheat' || inRes === 'flour' ? this.getGranaryAnchor() : this.getStockpileAnchor();
          v.state = 'move_to_pickup';
          v.targetX = sp.x + (this.rng() - 0.5) * 3.5;
          v.targetZ = sp.z + (this.rng() - 0.5) * 3.5;
        } else {
          v.animMode = 'idle';
        }
        return;
      }
      if (v.state === 'move_to_pickup') {
        v.animMode = 'walk';
        if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
          if ((this.stock[inRes] || 0) >= inAmt) {
            this.stock[inRes] -= inAmt;
            v.carryType = inRes;
            v.carryAmt = inAmt;
            v.state = 'move_to_work';
            v.targetX = wp.x + (this.rng() - 0.5) * 3.5;
            v.targetZ = wp.z + (this.rng() - 0.5) * 3.5;
          } else {
            v.state = 'idle';
          }
        }
        return;
      }
      if (v.state === 'move_to_work') {
        v.animMode = 'walk';
        if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
          v.carryType = null;
          v.carryAmt = 0;
          v.state = 'working';
          v.workTimer = workSec;
        }
        return;
      }
      if (v.state === 'working') {
        v.animMode = 'work';
        v.workTimer -= dt;
        if (v.workTimer <= 0) {
          this.stock[outRes] = (this.stock[outRes] || 0) + outAmt;
          wp.localOut[outRes] = (wp.localOut[outRes] || 0) + outAmt;
          v.state = 'idle';
        }
      }
    }

    /** Compute road-following waypoint path along this faction's organic road graph (BFS) so wagons drive ON roads! */
    _findRoadPath(ax, az, bx, bz) {
      if (this.roadNodes.length < 2) return [{ x: bx, z: bz }];
      const nearestNode = (px, pz) => {
        let best = 0, bestD = Infinity;
        for (let i = 0; i < this.roadNodes.length; i++) {
          const d = Math.hypot(this.roadNodes[i].x - px, this.roadNodes[i].z - pz);
          if (d < bestD) { bestD = d; best = i; }
        }
        return best;
      };
      const start = nearestNode(ax, az);
      const goal = nearestNode(bx, bz);
      if (start === goal) return [{ x: bx, z: bz }];

      const runBfs = (onlyCleared) => {
        const adj = Array.from({ length: this.roadNodes.length }, () => []);
        for (const e of this.roadEdges) {
          if (onlyCleared && e.roadState !== 'dirt' && e.roadState !== 'flagstone') continue;
          adj[e.a].push(e.b);
          adj[e.b].push(e.a);
        }
        const prev = new Int32Array(this.roadNodes.length).fill(-1);
        const q = [start];
        prev[start] = start;
        while (q.length) {
          const u = q.shift();
          if (u === goal) break;
          for (const nxt of adj[u]) {
            if (prev[nxt] === -1) { prev[nxt] = u; q.push(nxt); }
          }
        }
        return prev;
      };
      let prev = runBfs(true);
      if (prev[goal] === -1) prev = runBfs(false);
      if (prev[goal] === -1) return [{ x: bx, z: bz }];
      const pts = [];
      let cur = goal;
      while (cur !== start) {
        pts.push({ x: this.roadNodes[cur].x, z: this.roadNodes[cur].z });
        cur = prev[cur];
      }
      pts.reverse();
      pts.push({ x: bx, z: bz });
      return pts;
    }

    /** Step animated Horse-Drawn Wagons & Ox-Carts driving along the organic road network! */
    _stepWagon(w, dt) {
      if (w.state === 'idle') {
        const outposts = this.buildings.filter((b) => b.state === 'built' && (
          b.typeId === 'res_logging_camp' || b.typeId === 'res_sawmill' || b.typeId === 'res_shaft_mine'
          || b.typeId === 'res_stonecutter_camp' || b.typeId === 'food_farmhouse_barn' || b.typeId === 'food_brewery_malthouse'
        ));
        const hubs = this.buildings.filter((b) => b.state === 'built' && (
          b.typeId === 'log_storehouse' || b.typeId === 'log_granary' || b.typeId === 'civ_trading_post' || b.typeId === 'civ_tavern_inn'
        ));
        if (outposts.length && hubs.length) {
          w.srcBuilding = outposts[Math.floor(this.rng() * outposts.length)];
          w.dstBuilding = hubs[Math.floor(this.rng() * hubs.length)];
          w.waypoints = this._findRoadPath(w.x, w.z, w.srcBuilding.x, w.srcBuilding.z + 4.8);
          w.wpIdx = 0;
          w.state = 'to_src';
          w.moving = true;
        } else {
          w.moving = false;
        }
        return;
      }
      if (w.state === 'to_src' || w.state === 'to_dst') {
        w.moving = true;
        const wp = w.waypoints && w.waypoints[w.wpIdx];
        if (!wp) {
          w.moving = false;
          if (w.state === 'to_src') { w.state = 'loading'; w.waitTimer = 1.6; }
          else { w.state = 'unloading'; w.waitTimer = 1.4; }
          return;
        }
        if (this._moveToward(w, wp.x, wp.z, w.speed, dt)) {
          w.wpIdx++;
          if (w.wpIdx >= w.waypoints.length) {
            w.moving = false;
            if (w.state === 'to_src') { w.state = 'loading'; w.waitTimer = 1.6; }
            else { w.state = 'unloading'; w.waitTimer = 1.4; }
          }
        }
        return;
      }
      if (w.state === 'loading') {
        w.moving = false;
        w.waitTimer -= dt;
        if (w.waitTimer <= 0) {
          const sid = w.srcBuilding.typeId;
          w.cargoType = sid === 'res_logging_camp' ? 'log'
            : (sid === 'res_sawmill' ? 'plank'
            : (sid === 'res_shaft_mine' ? 'stone'
            : (sid === 'res_stonecutter_camp' ? 'flagstone'
            : (sid === 'food_brewery_malthouse' ? 'ale' : 'wheat'))));
          w.cargoAmt = Math.min(4, w.capacity);
          w.waypoints = this._findRoadPath(w.x, w.z, w.dstBuilding.x, w.dstBuilding.z + 5.2);
          w.wpIdx = 0;
          w.state = 'to_dst';
          w.moving = true;
        }
        return;
      }
      if (w.state === 'unloading') {
        w.moving = false;
        w.waitTimer -= dt;
        if (w.waitTimer <= 0) {
          if (w.cargoType) {
            // Only Stonemason's Hut produces flagstones; wagons transport real bulk cargo + trade gold!
            if (w.cargoType !== 'flagstone') {
              this.stock[w.cargoType] = (this.stock[w.cargoType] || 0) + 2;
            }
            if (w.dstBuilding.typeId === 'civ_trading_post') this.stock.gold += 6;
          }
          w.cargoType = null;
          w.cargoAmt = 0;
          w.state = 'idle';
        }
      }
    }

    /** Update Happiness, Food Consumption, Immigration & Autonomous Expansion */
    step(dt, simDay) {
      for (const b of this.buildings) b.activeBuilders = 0;

      for (let i = 0; i < this.villagers.length; i++) {
        this._stepVillager(this.villagers[i], dt, simDay);
      }
      for (let i = 0; i < this.wagons.length; i++) {
        this._stepWagon(this.wagons[i], dt);
      }

      // Periodically rebalance professions
      this._rebalanceTimer -= dt;
      if (this._rebalanceTimer <= 0) {
        this._rebalanceTimer = 2.4;
        this._rebalanceProfessions();
      }

      // Food consumption, happiness calculation & Foundation organic immigration!
      this._foodTimer += dt;
      if (this._foodTimer >= 6.0) {
        this._foodTimer = 0;
        const pop = this.villagers.length;
        const needFood = Math.max(1, Math.round(pop * 0.14));
        let fed = 0;
        for (const fk of ['bread', 'berry', 'wheat']) {
          const take = Math.min(needFood - fed, Math.floor(this.stock[fk] || 0));
          if (take > 0) { this.stock[fk] -= take; fed += take; }
        }

        const cfg = global.MedievalTownConfig.BUILDINGS;
        let bonus = 0;
        for (const b of this.buildings) {
          if (b.state === 'built') bonus += (cfg[b.typeId]?.happinessBonus || 0);
        }
        const housingRatio = Math.min(1.15, (this.getHousingCapacity() + 2) / Math.max(1, pop));
        const foodRatio = fed / Math.max(1, needFood);
        const targetHappy = Math.max(35, Math.min(98, Math.round(48 + foodRatio * 20 + housingRatio * 14 + Math.min(26, bonus * 0.65))));
        this.happiness = Math.round(this.happiness * 0.72 + targetHappy * 0.28);

        // Organic immigration when happiness >= 60 and population < 95!
        if (this.happiness >= 60 && pop < 95) {
          this.immigrationMeter += (this.happiness - 45) * 0.48;
          if (this.immigrationMeter >= 100) {
            this.immigrationMeter -= 100;
            const newcomers = this.getBuiltCount('civ_tavern_inn') >= 1 ? 2 : 1;
            for (let k = 0; k < newcomers; k++) this._spawnVillager('builder');
            this._rebalanceProfessions();
            this.pushLog(`🧳 满意度 ${this.happiness}% 吸引 ${newcomers} 名新移民定居（总人口 ${this.villagers.length}）`, simDay);
          }
        }
      }

      // Autonomous zero-interference expansion tick!
      this._aiTimer -= dt;
      if (this._aiTimer <= 0) {
        this._aiTimer = 3.2;
        this._runAutoExpansion(simDay);
      }
    }

    getProfessionCounts() {
      const counts = {};
      for (const k of Object.keys(global.MedievalTownConfig.PROFESSIONS)) counts[k] = 0;
      for (const v of this.villagers) counts[v.profession] = (counts[v.profession] || 0) + 1;
      return counts;
    }
  }

  /**
   * Top-level Multi-AI WorldSimulation holding 1..N independent SettlementFactions!
   */
  class WorldSimulation {
    constructor(worldMap) {
      this.worldMap = worldMap;
      this.factions = [];
      this.simTimeSec = 0;
      this.simDay = 0;
      this.speed = 1; // 0, 1, 5, 20
    }

    spawnFaction(opts) {
      const f = new SettlementFaction(opts, this.worldMap);
      this.factions.push(f);
      this.worldMap.rebuildRoadsFromFactions(this.factions);
      f.roadsDirty = false;
      return f;
    }

    getPrimaryFaction() {
      return this.factions[0] || null;
    }

    step(realDt) {
      if (this.speed <= 0) return;
      const totalSimDt = Math.min(realDt, 0.05) * this.speed;
      // Fixed-size substeps (max 0.12s per substep) ensure rock-solid pathing & building at 20x speed!
      const subSteps = Math.max(1, Math.ceil(totalSimDt / 0.12));
      const stepDt = totalSimDt / subSteps;

      let anyRoadDirty = false;
      for (let s = 0; s < subSteps; s++) {
        this.simTimeSec += stepDt;
        this.simDay = this.simTimeSec / 8.0; // 1 medieval day = 8 sim seconds -> ~2.5 days/sec at 20x!
        this.worldMap.stepSimulation(stepDt);
        for (const f of this.factions) {
          f.step(stepDt, this.simDay);
          if (f.roadsDirty) anyRoadDirty = true;
        }
      }

      if (anyRoadDirty) {
        this.worldMap.rebuildRoadsFromFactions(this.factions);
        for (const f of this.factions) f.roadsDirty = false;
      }
    }
  }

  global.SettlementFaction = SettlementFaction;
  global.WorldSimulation = WorldSimulation;
})(window);
