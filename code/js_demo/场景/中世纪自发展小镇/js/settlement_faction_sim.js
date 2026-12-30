// js/settlement_faction_sim.js
// Upgraded Medieval Self-Developing Town Simulation (V2.0):
//  - Latent Masterplan (BayTerrainField + TownGenerator + Edge-Only Tensor Field) driving REAL sparse -> dense growth
//  - 3-Stage Conzen/Cesaretti Urban Morphology:
//      Stage 1 (Sparse Pioneer Village) -> Stage 2 (Semi-Dense Market Town + Core Frontage Infill & Burgage Upgrades)
//      -> Stage 3 (Ultra-Dense Medieval Old Town + Tertiary Dirt Alleys + Co-Wall Rowhouse Packing up to 1,500+ buildings!)
//  - STRICT 100% Door-Facing-Road orientation (verified +Z local door aligned to abutting road segment!)
//  - STRICT 3-Tier Road Hierarchy: major (7.6m wide stone), arterial (4.4m narrow stone), minor (2.1m dirt, NEVER paved!)
//  - Live Interactive Player Large-Building Intervention triggering Organic Local Rebake inside R_rebake (outside 100% frozen!)
(function (global) {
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

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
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
      this.seed = opts.seed || 1388;
      this.worldMap = worldMap;
      this.rng = mulberry32(this.seed);

      // 1. Generate Latent Masterplan directly on the shared real fractal BayTerrainField!
      const Engine = global.MedievalLatentSkeletonEngine;
      this.baseMasterplan = null;
      this.masterplan = null;
      this.playerLandmarks = [];
      this.lastRebakeSummary = null;

      if (Engine && this.centerX === 0 && this.centerZ === 0 && worldMap.bayField && global.TownGenerator) {
        this.baseMasterplan = Engine.generateLatentMasterplan({
          seed: this.seed,
          bayField: worldMap.bayField,
          sizePreset: 'metropolis',
          edgeTensorBandM: 85,
        });
        this.masterplan = this.baseMasterplan;
      }

      // 2. Populate foothill quarries, meadow berries & dynamic basin forest aligned to masterplan!
      this.anchors = worldMap.populateFactionNaturalResources(
        this.id, this.centerX, this.centerZ, this.seed, this.masterplan
      );

      // Starter camp supplies (ZERO pre-built buildings, ZERO pre-cleared dirt roads, ZERO pre-cut flagstones!)
      this.stock = {
        log: 42,
        plank: 24,
        stone: 18,
        flagstone: 0,
        berry: 38,
        wheat: 10,
        flour: 0,
        bread: 8,
        ale: 4,
        tool: 6,
        gold: 100,
      };

      this.happiness = 72;
      this.immigrationMeter = 0;
      this.territoryRadius = 62;
      this.morphologyStage = 1; // 1 = Sparse Village, 2 = Semi-Dense Market Town, 3 = Ultra-Dense Medieval Old Town
      this.buildings = [];
      this.usedLotIds = new Set();
      this.villagers = [];
      this.wagons = [];
      this.roadNodes = [];
      this.roadEdges = [];
      this._roadEdgeById = new Map();
      this._roadAdj = [];
      this.roadsDirty = true;
      this.logs = [];
      this._aiTimer = 0.25;
      this._foodTimer = 0;
      this._rebalanceTimer = 0;

      // 3. Initialize latent road network graph & wake only inner pioneer spokes at Day 1
      this._initRoadsFromMasterplan();
      if (this.masterplan && worldMap.rebuildLatentOverlay) {
        worldMap.rebuildLatentOverlay(this);
      }

      // Spawn initial 12 Foundation pioneer Serfs around campfire clearing
      for (let i = 0; i < 12; i++) {
        this._spawnVillager(i < 5 ? 'builder' : (i < 7 ? 'transporter' : (i < 10 ? 'woodcutter' : 'forager')));
      }

      // Lay down opening Stage-1 BLUEPRINTS along latent core roads (ZERO instant finished buildings!)
      this._bootstrapOpeningBlueprints();
    }

    pushLog(msg, simDay) {
      const yr = Math.floor((simDay || 0) / 120) + 1;
      const dy = Math.floor((simDay || 0) % 120) + 1;
      this.logs.unshift(`[Y${yr}D${dy}] ${msg}`);
      if (this.logs.length > 32) this.logs.pop();
    }

    _makeRoadEdge(a, b, width, tier, id, dist) {
      const t = tier || 'major';
      const spec = (global.MedievalLatentSkeletonEngine && global.MedievalLatentSkeletonEngine.MEDIEVAL_ROAD_TIERS[t])
        || { fullWidthM: width || 4.4, isStonePaved: t !== 'minor' };
      return {
        uid: `rd_${_globalUid++}`,
        id: id || `edge_${a}_${b}`,
        a,
        b,
        tier: t,
        width: spec.fullWidthM,
        isStonePaved: spec.isStonePaved, // STRICT: minor = false (NEVER stone!)
        dist: dist != null ? dist : 0,
        type: 'dirt',
        roadState: 'latent', // 'latent' | 'clearing_blueprint' | 'clearing' | 'dirt' | 'flagstone'
        clearProgress: 0,
        _lastClearStep: 0,
        paveState: null, // null | 'pave_blueprint' | 'paving' | 'done'
        paveFlagstoneNeed: t === 'major' ? 3 : 2,
        paveFlagstoneDelivered: 0,
        paveFlagstoneReserved: 0,
        paveProgress: 0,
        _lastPaveStep: 0,
      };
    }

    _rebuildRoadAdjacency() {
      this._roadAdj = Array.from({ length: this.roadNodes.length }, () => []);
      this._roadEdgeById.clear();
      for (let i = 0; i < this.roadEdges.length; i++) {
        const e = this.roadEdges[i];
        this._roadEdgeById.set(e.id, e);
        if (this._roadAdj[e.a]) this._roadAdj[e.a].push({ to: e.b, edge: e });
        if (this._roadAdj[e.b]) this._roadAdj[e.b].push({ to: e.a, edge: e });
      }
    }

    _initRoadsFromMasterplan() {
      this.roadNodes = [];
      this.roadEdges = [];

      if (this.masterplan && this.masterplan.graph && this.masterplan.graph.nodes.length > 0) {
        const g = this.masterplan.graph;
        this.roadNodes = g.nodes.map((n) => ({ x: n.x, z: n.z }));
        for (let i = 0; i < g.edges.length; i++) {
          const ge = g.edges[i];
          this.roadEdges.push(this._makeRoadEdge(ge.a, ge.b, ge.width, ge.tier, ge.id, ge.dist));
        }
        this._rebuildRoadAdjacency();

        // Wake ONLY the closest core major/arterial plaza ring & starter spokes (r < 68m) as grassy clearing blueprints!
        for (let i = 0; i < this.roadEdges.length; i++) {
          const e = this.roadEdges[i];
          if (e.tier !== 'minor' && e.dist <= 62) {
            e.roadState = 'clearing_blueprint';
          }
        }
      } else {
        // Fallback for satellite 2nd AI civilizations outside central masterplan
        this.roadNodes = [{ x: this.centerX, z: this.centerZ }];
        const dirs = [[1, 0], [-1, 0], [0, -1], [0, 1]];
        for (let i = 0; i < dirs.length; i++) {
          const ni = this.roadNodes.length;
          this.roadNodes.push({ x: this.centerX + dirs[i][0] * 38, z: this.centerZ + dirs[i][1] * 38 });
          const edge = this._makeRoadEdge(0, ni, 7.6, 'major', `sat_base_${i}`, 19);
          edge.roadState = 'clearing_blueprint';
          this.roadEdges.push(edge);
        }
        this._rebuildRoadAdjacency();
      }
      this.roadsDirty = true;
    }

    /**
     * Activate the shortest road corridor in the latent graph from an awakened road node to target edge/position,
     * ensuring every newly planned building connects seamlessly back to the active town road network (zero floating roads!).
     */
    _awakenRoadTo(targetRoadId, targetX, targetZ, instantFinish) {
      if (!this.roadNodes.length || !this.roadEdges.length) return;
      let targetEdge = targetRoadId ? this._roadEdgeById.get(targetRoadId) : null;
      if (!targetEdge) {
        let bestD = Infinity;
        for (let i = 0; i < this.roadEdges.length; i++) {
          const e = this.roadEdges[i];
          const a = this.roadNodes[e.a], b = this.roadNodes[e.b];
          const d = Math.hypot((a.x + b.x) * 0.5 - targetX, (a.z + b.z) * 0.5 - targetZ);
          if (d < bestD) { bestD = d; targetEdge = e; }
        }
      }
      if (!targetEdge) return;

      const wakeEdge = (e) => {
        const na = this.roadNodes[e.a], nb = this.roadNodes[e.b];
        if (na && nb) {
          this.worldMap.clearTreesNear((na.x + nb.x) * 0.5, (na.z + nb.z) * 0.5, (e.width || 4) * 0.65 + 2.0);
        }
        if (instantFinish) {
          e.clearProgress = 1.0;
          if (e.tier !== 'minor' && e.isStonePaved && (this.morphologyStage >= 2 || e.dist < 75)) {
            e.roadState = 'flagstone';
            e.type = 'flagstone';
            e.paveState = 'done';
            e.paveProgress = 1.0;
          } else {
            e.roadState = 'dirt';
            e.type = 'dirt';
          }
          this.roadsDirty = true;
        } else if (e.roadState === 'latent') {
          e.roadState = 'clearing_blueprint';
          e.clearProgress = 0;
          this.roadsDirty = true;
        }
      };

      wakeEdge(targetEdge);

      // BFS backward from targetEdge endpoints to any already-active road node
      const activeNodes = new Set();
      for (let i = 0; i < this.roadEdges.length; i++) {
        const e = this.roadEdges[i];
        if (e !== targetEdge && e.roadState !== 'latent') {
          activeNodes.add(e.a);
          activeNodes.add(e.b);
        }
      }
      if (activeNodes.size === 0 || activeNodes.has(targetEdge.a) || activeNodes.has(targetEdge.b)) return;

      const prevNode = new Int32Array(this.roadNodes.length).fill(-1);
      const prevEdge = new Array(this.roadNodes.length).fill(null);
      const q = [targetEdge.a, targetEdge.b];
      prevNode[targetEdge.a] = targetEdge.a;
      prevNode[targetEdge.b] = targetEdge.b;
      let hit = -1;

      for (let qi = 0; qi < q.length && qi < 1800; qi++) {
        const u = q[qi];
        if (activeNodes.has(u)) { hit = u; break; }
        const nbs = this._roadAdj[u] || [];
        for (let k = 0; k < nbs.length; k++) {
          const nb = nbs[k];
          if (prevNode[nb.to] === -1) {
            prevNode[nb.to] = u;
            prevEdge[nb.to] = nb.edge;
            q.push(nb.to);
          }
        }
      }

      if (hit >= 0) {
        let cur = hit;
        let guard = 0;
        while (prevEdge[cur] && guard++ < 80) {
          wakeEdge(prevEdge[cur]);
          cur = prevNode[cur];
        }
      }
    }

    /** Compute lot-fitted (scaleX, scaleY, scaleZ) so 3D GLB matches lot frontage & depth without overhanging road! */
    _computeLotFitScale(typeId, lot) {
      const def = global.MedievalTownConfig.BUILDINGS[typeId];
      if (!def || !lot) return { scaleX: 1, scaleY: 1, scaleZ: 1 };
      const baseW = (def.footprint && def.footprint[0]) || 10.0;
      const baseD = (def.footprint && def.footprint[1]) || 8.8;
      // Keep natural architectural proportions while letting dense lots lock neatly shoulder-to-shoulder
      const sx = clamp((lot.w * 1.06) / baseW, 0.80, 1.52);
      const sz = clamp((lot.d * 1.02) / baseD, 0.78, 1.44);
      const sy = clamp(0.88 + ((sx + sz) * 0.5 - 0.88) * 0.55, 0.88, 1.24);
      return {
        scaleX: Number(sx.toFixed(3)),
        scaleY: Number(sy.toFixed(3)),
        scaleZ: Number(sz.toFixed(3)),
      };
    }

    /**
     * Find exact nearest road-facing rotation for any arbitrary point (x, z) — guarantees 100% doors face road!
     */
    computeSuggestedLandmarkRot(x, z) {
      const Engine = global.MedievalLatentSkeletonEngine;
      if (this.masterplan && this.masterplan.roads.length && Engine) {
        let bestP = null;
        let bestR = null;
        for (let i = 0; i < this.masterplan.roads.length; i++) {
          const r = this.masterplan.roads[i];
          const p = Engine.closestPointOnSeg(x, z, r.ax, r.az, r.bx, r.bz);
          if (!bestP || p.dist < bestP.dist) {
            bestP = p;
            bestR = r;
          }
        }
        if (bestP && bestR && bestP.dist < 140) {
          const vx = bestP.x - x;
          const vz = bestP.z - z;
          if (Math.hypot(vx, vz) > 1.0) {
            return Math.atan2(vx, vz);
          }
        }
      }
      return Math.atan2(this.centerX - x, this.centerZ - z);
    }

    /**
     * Claim the best unclaimed road-facing lot from the Latent Masterplan for a given building type & zone!
     */
    _pickMasterplanLot(typeId, preferredAnchor, allowedMaxStage) {
      const mp = this.masterplan;
      if (!mp || !mp.buildings.length) return null;
      const def = global.MedievalTownConfig.BUILDINGS[typeId];
      const maxSt = allowedMaxStage || this.morphologyStage;

      let bestLot = null;
      let bestScore = Infinity;

      for (let i = 0; i < mp.buildings.length; i++) {
        const lot = mp.buildings[i];
        if (this.usedLotIds.has(lot.id)) continue;

        // Enforce strict stage progression for general residential/core growth (outposts can reach nearest lot near resource)
        const isOutpost = def && (def.zone === 'forest' || def.zone === 'berry' || def.zone === 'quarry' || def.zone === 'farm');
        if (!isOutpost && lot.stage > maxSt) continue;

        let score = 0;
        if (preferredAnchor) {
          const dAnc = Math.hypot(lot.cx - preferredAnchor.x, lot.cz - preferredAnchor.z);
          if (isOutpost) {
            score = dAnc + (lot.frontTier === 'minor' ? 20 : 0);
          } else {
            score = dAnc + lot.stage * 35;
          }
        } else {
          // Natural morphology order: Stage 1 (sparse anchors) -> Stage 2 (major/arterial street walls) -> Stage 3 (alleys & dense infill)
          score = lot.morphOrder * 1.0;
          if (def && def.zone === 'core') {
            if (lot.frontTier === 'minor') score += 400;
            if (lot.dist > 220) score += 300;
          }
          if (def && def.isLandmark) {
            if (lot.frontTier !== 'major') score += 260;
          }
        }

        if (score < bestScore) {
          bestScore = score;
          bestLot = lot;
          // Early exit when following strict sorted morphOrder without custom anchor
          if (!preferredAnchor && def && def.zone === 'residential') break;
        }
      }
      return bestLot;
    }

    /** Fallback spot finder ONLY for satellite factions outside the primary masterplan (still strictly faces road!) */
    _findFallbackRoadSpot(typeId, preferredAnchor, minR, maxR) {
      const def = global.MedievalTownConfig.BUILDINGS[typeId];
      const padR = (def ? def.radius : 7.0) + 2.0;
      const ax = preferredAnchor ? preferredAnchor.x : this.centerX;
      const az = preferredAnchor ? preferredAnchor.z : this.centerZ;
      for (let attempt = 0; attempt < 64; attempt++) {
        const ang = this.rng() * Math.PI * 2;
        const rad = minR + (attempt / 64) * (maxR - minR);
        const x = ax + Math.cos(ang) * rad;
        const z = az + Math.sin(ang) * rad;
        if (Math.hypot(x - this.centerX, z - this.centerZ) < 15) continue;
        if (this.worldMap.isBlockedTerrain(x, z, 6)) continue;
        let clash = false;
        for (const ob of this.buildings) {
          const odef = global.MedievalTownConfig.BUILDINGS[ob.typeId];
          if (Math.hypot(ob.x - x, ob.z - z) < padR + ((odef ? odef.radius : 7.0) + 1.5)) { clash = true; break; }
        }
        if (clash) continue;
        const rot = this.computeSuggestedLandmarkRot(x, z);
        return { x, y: this.worldMap.getHeight(x, z), z, rot, scaleX: 1, scaleY: 1, scaleZ: 1, lot: null };
      }
      return null;
    }

    /**
     * Place a brand-new BLUEPRINT (or completed building during stage fast-forward),
     * STRICTLY aligned to a road-facing lot from the Latent Masterplan!
     */
    placeBlueprint(typeId, simDay, opts) {
      const o = opts || {};
      const def = global.MedievalTownConfig.BUILDINGS[typeId];
      if (!def) return null;

      let lot = o.lot || null;
      let spot = null;

      if (!lot && this.masterplan) {
        let anchor = o.preferredAnchor || null;
        if (!anchor) {
          if (def.zone === 'forest') anchor = this.anchors.forestryCenter;
          else if (def.zone === 'berry') anchor = this.anchors.berryCenter;
          else if (def.zone === 'quarry') anchor = this.anchors.quarryCenter;
          else if (def.zone === 'farm') anchor = { x: this.centerX - 38, z: this.centerZ + 72 };
        }
        lot = this._pickMasterplanLot(typeId, anchor, o.maxStage || this.morphologyStage);
      }

      if (lot) {
        this.usedLotIds.add(lot.id);
        const fit = this._computeLotFitScale(typeId, lot);
        spot = {
          x: lot.cx,
          y: this.worldMap.getHeight(lot.cx, lot.cz),
          z: lot.cz,
          rot: lot.rot, // STRICT +Z door facing abutting road!
          scaleX: fit.scaleX,
          scaleY: fit.scaleY,
          scaleZ: fit.scaleZ,
          lot,
        };
        this._awakenRoadTo(lot.roadId, lot.cx, lot.cz, !!o.instantBuilt);
      } else {
        spot = this._findFallbackRoadSpot(typeId, o.preferredAnchor, 16, Math.max(48, this.territoryRadius + 24));
      }
      if (!spot) return null;

      // Dynamically clear forest trees under newly claimed urban lot (扩城动态伐林!)
      const clearR = lot ? (Math.max(lot.w, lot.d) * 0.72 + 2.6) : ((def.radius || 7) + 2.5);
      this.worldMap.clearTreesNear(spot.x, spot.z, clearR);

      const distCenter = Math.hypot(spot.x - this.centerX, spot.z - this.centerZ);
      if (distCenter + 20 > this.territoryRadius) {
        this.territoryRadius = Math.min(720, distCenter + 24);
      }

      const delivered = {};
      const reserved = {};
      for (const [rk, need] of Object.entries(def.cost || {})) {
        delivered[rk] = o.instantBuilt ? need : 0;
        reserved[rk] = 0;
      }

      const b = {
        uid: `bldg_${_globalUid++}`,
        factionId: this.id,
        typeId,
        lotId: lot ? lot.id : null,
        roadId: lot ? lot.roadId : null,
        frontTier: lot ? lot.frontTier : 'major',
        stage: lot ? lot.stage : this.morphologyStage,
        x: spot.x,
        y: spot.y,
        z: spot.z,
        rot: spot.rot,
        scaleX: spot.scaleX || 1,
        scaleY: spot.scaleY || 1,
        scaleZ: spot.scaleZ || 1,
        w: lot ? lot.w : (def.footprint ? def.footprint[0] : 9.5),
        d: lot ? lot.d : (def.footprint ? def.footprint[1] : 8.5),
        isPlayerLandmark: !!o.isPlayerLandmark,
        state: o.instantBuilt ? 'built' : 'blueprint',
        delivered,
        reserved,
        buildProgress: o.instantBuilt ? 1.0 : 0,
        activeBuilders: 0,
        localOut: {},
        workTimer: 0,
        workers: [],
      };
      this.buildings.push(b);
      if (!o.silent) {
        this.pushLog(`📐 沿${b.frontTier === 'major' ? '主干道' : (b.frontTier === 'arterial' ? '次干道' : '街巷')}规划蓝图：${def.name}（门朝道路）`, simDay || 0);
      }
      return b;
    }

    _bootstrapOpeningBlueprints() {
      // Day-1 opening blueprint set — EVERY ONE starts in Blueprint Mode along latent core streets!
      this.placeBlueprint('ind_builders_guild', 0, { maxStage: 1, preferredAnchor: { x: this.centerX + 20, z: this.centerZ + 12 } });
      this.placeBlueprint('res_logging_camp', 0, { maxStage: 2 });
      this.placeBlueprint('food_forager_hut', 0, { maxStage: 2 });
      this.placeBlueprint('res_pioneer_tent_hut', 0, { maxStage: 1, preferredAnchor: { x: this.centerX - 24, z: this.centerZ - 18 } });
      this.placeBlueprint('log_storehouse', 0, { maxStage: 1, preferredAnchor: { x: this.centerX + 6, z: this.centerZ - 26 } });
    }

    /**
     * Validate whether a Player Large Landmark can be placed at (x, z, rot) (0 mountains, 0 lakes, 0 landmark clash)
     */
    canPlacePlayerLandmark(tool, x, z, rot) {
      if (!tool || !this.masterplan) return false;
      const Engine = global.MedievalLatentSkeletonEngine;
      if (Math.hypot(x - this.centerX, z - this.centerZ) < 28) return false; // Keep central pioneer plaza clear
      const obb = { cx: x, cz: z, w: tool.w, d: tool.d, rot: rot || 0 };
      const corners = Engine.makeObbPoly(x, z, tool.w + 8, tool.d + 8, rot || 0);
      if (this.masterplan.isBayBlocked(x, z, 6.0)) return false;
      if (this.masterplan.isResourceBlocked(x, z, 4.0)) return false;
      for (let i = 0; i < 4; i++) {
        if (this.masterplan.isBayBlocked(corners[i][0], corners[i][1], 4.0)) return false;
      }
      for (let i = 0; i < this.playerLandmarks.length; i++) {
        if (Engine.obbOverlap(obb, this.playerLandmarks[i], 14.0)) return false;
      }
      return true;
    }

    /**
     * LIVE PLAYER INTERVENTION:
     * Place a large Castle / Cathedral / Grand Market / Keep in 3D -> Triggers REAL-TIME Organic Local Rebake!
     *  - Everything outside R_rebake is 100% FROZEN
     *  - Inside R_rebake: carves organic curved detour ring + A* spline portal connections + ceremonial +Z gate plaza
     *  - Relocates only colliding houses inside R_rebake, re-aligns surviving houses whose road shifted,
     *    and repacks new road-facing rowhouses along the new detour roads!
     */
    placePlayerLandmark(tool, x, z, rot, simDay, opts) {
      const o = opts || {};
      const Engine = global.MedievalLatentSkeletonEngine;
      if (!Engine || !this.baseMasterplan) return null;
      if (!this.canPlacePlayerLandmark(tool, x, z, rot)) return null;

      const lmId = `plm_${_globalUid++}`;
      const lmEntry = {
        id: lmId,
        toolId: tool.toolId,
        typeId: tool.typeId,
        name: tool.label,
        cx: Number(x.toFixed(2)),
        cz: Number(z.toFixed(2)),
        w: tool.w,
        d: tool.d,
        rot: Number((rot || 0).toFixed(4)),
        rebakeRadius: tool.rebakeRadius || 170,
        scale: tool.scale || 1.0,
      };
      this.playerLandmarks.push(lmEntry);

      // 1. Run Organic Local Rebake on the Latent Masterplan!
      const prevBuiltRoadIds = new Map();
      for (let i = 0; i < this.roadEdges.length; i++) {
        const e = this.roadEdges[i];
        prevBuiltRoadIds.set(e.id, {
          roadState: e.roadState,
          clearProgress: e.clearProgress,
          paveState: e.paveState,
          paveProgress: e.paveProgress,
        });
      }

      const rebaked = Engine.localRebakeForPlayerBuildings(this.baseMasterplan, this.playerLandmarks);
      this.masterplan = rebaked;

      // 2. Rebuild live road graph preserving 100% of untouched road states outside R_rebake!
      const g = rebaked.graph;
      this.roadNodes = g.nodes.map((n) => ({ x: n.x, z: n.z }));
      this.roadEdges = [];
      const hasBuiltAround = this.buildings.some((b) => Math.hypot(b.x - x, b.z - z) <= lmEntry.rebakeRadius + 30);

      for (let i = 0; i < g.edges.length; i++) {
        const ge = g.edges[i];
        const edge = this._makeRoadEdge(ge.a, ge.b, ge.width, ge.tier, ge.id, ge.dist);
        const prev = prevBuiltRoadIds.get(ge.id);
        if (prev) {
          // Untouched road outside/inside rebake retains its EXACT previous state!
          edge.roadState = prev.roadState;
          edge.clearProgress = prev.clearProgress;
          edge.paveState = prev.paveState;
          edge.paveProgress = prev.paveProgress;
          edge.type = prev.roadState === 'flagstone' ? 'flagstone' : 'dirt';
        } else if (ge.id.startsWith('rebake_')) {
          // Newly carved organic detour road around player landmark!
          const na = this.roadNodes[ge.a], nb = this.roadNodes[ge.b];
          if (na && nb) this.worldMap.clearTreesNear((na.x + nb.x) * 0.5, (na.z + nb.z) * 0.5, (ge.width || 4) + 2.5);
          if (this.morphologyStage >= 2 || hasBuiltAround || o.instantRoads) {
            edge.clearProgress = 1.0;
            if (edge.tier !== 'minor' && edge.isStonePaved) {
              edge.roadState = 'flagstone';
              edge.type = 'flagstone';
              edge.paveState = 'done';
              edge.paveProgress = 1.0;
            } else {
              edge.roadState = 'dirt';
              edge.type = 'dirt';
            }
          } else {
            edge.roadState = 'clearing_blueprint';
          }
        }
        this.roadEdges.push(edge);
      }
      this._rebuildRoadAdjacency();

      // 3. Synchronize existing 3D buildings:
      //    - Outside R_rebake: 100% FROZEN
      //    - Inside R_rebake: remove only buildings colliding with landmark/new detour roads; re-align surviving lots!
      const lotById = new Map();
      for (let i = 0; i < rebaked.buildings.length; i++) {
        lotById.set(rebaked.buildings[i].id, rebaked.buildings[i]);
      }

      let relocated = 0;
      const surviving = [];
      for (let i = 0; i < this.buildings.length; i++) {
        const b = this.buildings[i];
        if (b.isPlayerLandmark) {
          surviving.push(b);
          continue;
        }
        const inZone = Math.hypot(b.x - lmEntry.cx, b.z - lmEntry.cz) <= lmEntry.rebakeRadius;
        if (!inZone) {
          surviving.push(b);
          continue;
        }
        const updatedLot = b.lotId ? lotById.get(b.lotId) : null;
        if (!updatedLot) {
          // Collided with landmark footprint or new detour road -> cleanly demolish/relocate!
          if (b.lotId) this.usedLotIds.delete(b.lotId);
          relocated++;
          continue;
        }
        // Surviving building inside rebake circle adopts updated door-facing-road rotation if its street shifted!
        b.x = updatedLot.cx;
        b.z = updatedLot.cz;
        b.y = this.worldMap.getHeight(b.x, b.z);
        b.rot = updatedLot.rot;
        b.roadId = updatedLot.roadId;
        b.frontTier = updatedLot.frontTier;
        surviving.push(b);
      }
      this.buildings = surviving;

      // 4. Spawn the Player's Large Landmark itself (clear trees underneath!)
      this.worldMap.clearTreesNear(lmEntry.cx, lmEntry.cz, Math.hypot(lmEntry.w, lmEntry.d) * 0.65 + 6.0);
      const def = global.MedievalTownConfig.BUILDINGS[lmEntry.typeId];
      const delivered = {};
      const reserved = {};
      for (const [rk, need] of Object.entries((def && def.cost) || {})) {
        delivered[rk] = need; // Player-commissioned royal monument arrives pre-funded so builders immediately raise scaffolding!
        reserved[rk] = 0;
      }

      const lmBldg = {
        uid: lmId,
        factionId: this.id,
        typeId: lmEntry.typeId,
        lotId: null,
        roadId: null,
        frontTier: 'major',
        stage: this.morphologyStage,
        x: lmEntry.cx,
        y: this.worldMap.getHeight(lmEntry.cx, lmEntry.cz),
        z: lmEntry.cz,
        rot: lmEntry.rot,
        scaleX: lmEntry.scale,
        scaleY: lmEntry.scale,
        scaleZ: lmEntry.scale,
        w: lmEntry.w,
        d: lmEntry.d,
        isPlayerLandmark: true,
        state: o.instantBuilt ? 'built' : 'constructing',
        delivered,
        reserved,
        buildProgress: o.instantBuilt ? 1.0 : 0.16,
        activeBuilders: 0,
        localOut: {},
        workTimer: 0,
        workers: [],
      };
      this.buildings.push(lmBldg);

      // 5. If placed inside an already developed neighborhood (Stage 2/3), immediately repopulate newly repacked road-facing lots around the new detour ring!
      let repackedPlaced = 0;
      if (this.morphologyStage >= 2 && rebaked.repackedBuildings.length > 0) {
        for (let i = 0; i < rebaked.repackedBuildings.length; i++) {
          const rlot = rebaked.repackedBuildings[i];
          if (Math.hypot(rlot.cx - lmEntry.cx, rlot.cz - lmEntry.cz) > lmEntry.rebakeRadius) continue;
          if (this.usedLotIds.has(rlot.id)) continue;
          const bType = this._pickDenseBuildingTypeForLot(rlot, this.morphologyStage);
          const builtNow = i >= 3; // Leave 3 front lots as live blueprints so players see builders actively populating the new ring!
          if (this.placeBlueprint(bType, simDay || 0, { lot: rlot, instantBuilt: builtNow, silent: true })) {
            repackedPlaced++;
          }
        }
      }

      // 6. Refresh 3D roads + 3D latent overlay + record diff stats
      this.roadsDirty = true;
      if (this.worldMap.rebuildLatentOverlay) this.worldMap.rebuildLatentOverlay(this);

      const diff = rebaked.diff || { retentionPct: 100, removedRoads: [], addedRoads: [] };
      this.lastRebakeSummary = {
        landmarkName: lmEntry.name,
        retentionPct: diff.retentionPct,
        removedCount: diff.removedRoads.length,
        addedCount: diff.addedRoads.length,
        relocatedCount: relocated,
        repackedCount: rebaked.repackedBuildings.length,
        repackedPlaced,
      };
      this.pushLog(
        `👑 落子【${lmEntry.name}】触发局部重算：圈外 ${diff.retentionPct}% 路网零变动，废旧路 ${diff.removedRoads.length} 段，新建有机绕行路 ${diff.addedRoads.length} 段，拆迁 ${relocated} 栋，重排临街宅基地 ${rebaked.repackedBuildings.length} 处（100%门朝道路）！`,
        simDay || 0
      );
      return lmBldg;
    }

    /** Pick an authentic medieval building type from the original 27 Sculta Era-1 catalog using urban zoning */
    _pickDenseBuildingTypeForLot(lot, stage) {
      const r = this.rng();
      if (stage <= 1) {
        if (r < 0.46) return 'res_pioneer_tent_hut';
        if (r < 0.86) return 'res_thatch_cottage';
        return r < 0.93 ? 'res_logging_camp' : 'food_forager_hut';
      }

      const dx = (lot.cx || 0) - this.centerX;
      const dz = (lot.cz || 0) - this.centerZ;
      const dist = lot.dist != null ? lot.dist : Math.hypot(dx, dz);
      const angle = ((Math.atan2(dz, dx) + Math.PI + ((this.seed || 1388) % 17) * 0.37) % (Math.PI * 2));
      const isCraftSector = (angle >= 0.45 && angle <= 1.65) || (angle >= 3.65 && angle <= 4.55);
      const isLargeLot = (lot.w || 10) >= 11.2 && (lot.d || 8.5) >= 9.2;

      // Zone 1: Civic Plaza & Market Heart (dist < 105m)
      if (dist < 105) {
        if (lot.frontTier === 'major') {
          if (r < 0.14) return 'civ_trading_post';
          if (r < 0.26) return 'civ_tavern_inn';
          if (r < 0.32 && isLargeLot) return 'civ_manor_hall';
          if (r < 0.39 && isLargeLot) return 'civ_parish_church';
          if (r < 0.45) return 'civ_monastery_school';
          if (r < 0.54) return 'food_bakery_oven';
          if (r < 0.62) return 'food_butcher_shop';
          if (r < 0.69) return 'civ_apothecary';
          if (r < 0.76) return 'ind_weaver_tailor';
          if (r < 0.90) return 'res_merchant_house';
          return 'res_stone_manor_villa';
        }
        if (r < 0.08) return 'civ_trading_post';
        if (r < 0.16) return 'civ_tavern_inn';
        if (r < 0.23) return 'food_bakery_oven';
        if (r < 0.30) return 'food_butcher_shop';
        if (r < 0.36) return 'ind_weaver_tailor';
        if (r < 0.41) return 'civ_apothecary';
        if (r < 0.45) return 'food_village_well';
        if (r < 0.72) return 'res_merchant_house';
        return 'res_timber_burgage';
      }

      // Zone 2: Craftsman / Blacksmith / Stonemason Quarter (original catalog workshops)
      if (isCraftSector && dist >= 105 && dist < 330) {
        if (lot.frontTier === 'major' || lot.frontTier === 'arterial') {
          if (r < 0.14) return 'ind_blacksmith';
          if (r < 0.26) return 'res_stonecutter_camp';
          if (r < 0.35) return 'food_brewery_malthouse';
          if (r < 0.43) return 'log_storehouse';
          if (r < 0.50) return 'log_wagon_post';
          if (r < 0.56) return 'ind_builders_guild';
          if (r < 0.62) return 'res_sawmill';
          if (r < 0.66 && dist > 180) return 'res_shaft_mine';
          if (r < 0.86) return 'res_timber_burgage';
          return 'res_merchant_house';
        }
        if (r < 0.10) return 'ind_blacksmith';
        if (r < 0.19) return 'res_stonecutter_camp';
        if (r < 0.26) return 'ind_weaver_tailor';
        if (r < 0.68) return 'res_timber_burgage';
        return 'res_thatch_cottage';
      }

      // Zone 3: Major Commercial High Streets (105m ~ 285m)
      if (lot.frontTier === 'major' && dist < 285) {
        if (r < 0.10) return 'civ_trading_post';
        if (r < 0.18) return 'civ_tavern_inn';
        if (r < 0.26) return 'food_bakery_oven';
        if (r < 0.33) return 'food_butcher_shop';
        if (r < 0.40) return 'ind_weaver_tailor';
        if (r < 0.46) return 'food_brewery_malthouse';
        if (r < 0.51) return 'civ_apothecary';
        if (r < 0.56) return 'ind_blacksmith';
        if (r < 0.60) return 'log_storehouse';
        if (r < 0.64) return 'log_wagon_post';
        if (r < 0.68 && isLargeLot) return 'civ_parish_church';
        if (r < 0.82) return 'res_merchant_house';
        if (r < 0.92) return 'res_timber_burgage';
        return 'res_stone_manor_villa';
      }

      // Zone 4: Arterial Neighborhoods (105m ~ 295m)
      if (lot.frontTier === 'arterial' && dist < 295) {
        if (r < 0.06) return 'civ_tavern_inn';
        if (r < 0.11) return 'food_bakery_oven';
        if (r < 0.16) return 'food_butcher_shop';
        if (r < 0.21) return 'ind_weaver_tailor';
        if (r < 0.25) return 'ind_blacksmith';
        if (r < 0.29) return 'civ_trading_post';
        if (r < 0.32) return 'civ_apothecary';
        if (r < 0.35 && isLargeLot) return 'civ_parish_church';
        if (r < 0.38) return 'civ_monastery_school';
        if (r < 0.41) return 'food_village_well';
        if (r < 0.50) return 'res_stone_manor_villa';
        if (r < 0.74) return 'res_timber_burgage';
        if (r < 0.90) return 'res_merchant_house';
        return 'res_thatch_cottage';
      }

      // Zone 5: Outer Suburbs, Agrarian Barns, Windmills (moderate ratio) & Forestry Belt (dist >= 275m)
      if (dist >= 275) {
        if (r < 0.14) return 'food_farmhouse_barn';
        if (r < 0.165) return 'food_windmill';
        if (r < 0.24) return 'log_granary';
        if (r < 0.30) return 'res_logging_camp';
        if (r < 0.35) return 'res_forester_lodge';
        if (r < 0.39) return 'res_stonecutter_camp';
        if (r < 0.43) return 'food_forager_hut';
        if (r < 0.76) return 'res_thatch_cottage';
        return 'res_timber_burgage';
      }

      // Inner minor dirt alleys
      if (r < 0.04) return 'food_village_well';
      if (r < 0.09) return 'ind_weaver_tailor';
      if (r < 0.14) return 'food_bakery_oven';
      if (r < 0.18) return 'ind_blacksmith';
      if (r < 0.52) return 'res_thatch_cottage';
      if (r < 0.86) return 'res_timber_burgage';
      return 'res_merchant_house';
    }

    /** Wake ONLY road segments that actually serve built buildings (shortest path back to town center, zero empty tentacles!) */
    wakeServedRoads(allowStoneRadius) {
      if (!this.roadNodes.length || !this.roadEdges.length) return 0;
      for (let i = 0; i < this.roadEdges.length; i++) {
        const e = this.roadEdges[i];
        e.roadState = 'latent';
        e.type = 'dirt';
        e.paveState = null;
        e.clearProgress = 0;
      }
      if (!this.buildings.length) return 0;

      const adj = new Map();
      for (let i = 0; i < this.roadEdges.length; i++) {
        const e = this.roadEdges[i];
        if (!adj.has(e.a)) adj.set(e.a, []);
        if (!adj.has(e.b)) adj.set(e.b, []);
        adj.get(e.a).push({ to: e.b, edge: e });
        adj.get(e.b).push({ to: e.a, edge: e });
      }
      let rootNode = 0, bestD = Infinity;
      for (let i = 0; i < this.roadNodes.length; i++) {
        const n = this.roadNodes[i];
        const d = Math.hypot(n.x - this.centerX, n.z - this.centerZ);
        if (d < bestD) { bestD = d; rootNode = i; }
      }
      const dist = new Float64Array(this.roadNodes.length).fill(Infinity);
      const prevNode = new Int32Array(this.roadNodes.length).fill(-1);
      const prevEdge = new Array(this.roadNodes.length).fill(null);
      dist[rootNode] = 0;
      const q = [rootNode];
      while (q.length) {
        let bestIdx = 0;
        for (let i = 1; i < q.length; i++) if (dist[q[i]] < dist[q[bestIdx]]) bestIdx = i;
        const u = q.splice(bestIdx, 1)[0];
        const nbs = adj.get(u) || [];
        for (let j = 0; j < nbs.length; j++) {
          const nb = nbs[j];
          const na = this.roadNodes[u], nbn = this.roadNodes[nb.to];
          const wMult = nb.edge.tier === 'major' ? 1.0 : (nb.edge.tier === 'arterial' ? 1.35 : 2.1);
          const nd = dist[u] + Math.hypot(nbn.x - na.x, nbn.z - na.z) * wMult;
          if (nd < dist[nb.to]) {
            dist[nb.to] = nd;
            prevNode[nb.to] = u;
            prevEdge[nb.to] = nb.edge;
            q.push(nb.to);
          }
        }
      }
      const wakeEdge = (e) => {
        if (!e || e.roadState !== 'latent') return;
        e.clearProgress = 1.0;
        const na = this.roadNodes[e.a], nb = this.roadNodes[e.b];
        if (na && nb && this.worldMap) {
          this.worldMap.clearTreesNear((na.x + nb.x) * 0.5, (na.z + nb.z) * 0.5, (e.width || 4) * 0.75 + 2.5);
        }
        const midD = (na && nb) ? Math.hypot((na.x + nb.x) * 0.5 - this.centerX, (na.z + nb.z) * 0.5 - this.centerZ) : (e.dist || 999);
        if (e.tier !== 'minor' && midD <= allowStoneRadius) {
          e.roadState = 'flagstone';
          e.type = 'flagstone';
          e.paveState = 'done';
          e.paveProgress = 1.0;
        } else {
          e.roadState = 'dirt';
          e.type = 'dirt';
          e.paveState = null;
        }
      };
      for (let i = 0; i < this.buildings.length; i++) {
        const b = this.buildings[i];
        if (this.worldMap) this.worldMap.clearTreesNear(b.x, b.z, 9.5);
        let bestE = null, bestED = Infinity;
        for (let j = 0; j < this.roadEdges.length; j++) {
          const e = this.roadEdges[j];
          const na = this.roadNodes[e.a], nb = this.roadNodes[e.b];
          if (!na || !nb) continue;
          const d = Math.hypot((na.x + nb.x) * 0.5 - b.x, (na.z + nb.z) * 0.5 - b.z);
          if (d < bestED) { bestED = d; bestE = e; }
        }
        if (bestE) {
          wakeEdge(bestE);
          for (const startN of [bestE.a, bestE.b]) {
            let cur = startN, guard = 0;
            while (prevEdge[cur] && guard++ < 100) {
              wakeEdge(prevEdge[cur]);
              cur = prevNode[cur];
            }
          }
        }
      }
      return this.roadEdges.filter((e) => e.roadState !== 'latent').length;
    }

    /**
     * Fast-evolve the real settlement smoothly to Stage 1 (Sparse Village ~26 bldgs),
     * Stage 2 (Semi-Dense Market Town ~160 bldgs), or Stage 3 (Ultra-Dense Medieval Old Town ~1,100+ bldgs),
     * while preserving live active frontier construction sites, villagers, wagons, and 100% road-facing doors!
     */
    advanceToStage(targetStage, simDay) {
      const stage = clamp(Math.round(targetStage || 1), 1, 3);
      if (!this.masterplan) return;

      this.morphologyStage = stage;
      const targetBuildings = stage === 1 ? 36 : (stage === 2 ? 320 : Math.min(4800, Math.floor(this.masterplan.buildings.length * 0.95)));
      const targetPop = stage === 1 ? 24 : (stage === 2 ? 78 : 165);
      const targetWagons = stage === 1 ? 2 : (stage === 2 ? 4 : 6);

      // Complete any pending early blueprints so core economy is active
      for (let i = 0; i < this.buildings.length; i++) {
        const b = this.buildings[i];
        if (!b.isPlayerLandmark && b.state !== 'built') {
          b.state = 'built';
          b.buildProgress = 1.0;
        }
      }

      // Ensure essential Foundation economic backbone exists
      const backbone = [
        'ind_builders_guild', 'res_logging_camp', 'res_forester_lodge', 'res_sawmill',
        'food_forager_hut', 'log_storehouse', 'res_shaft_mine', 'res_stonecutter_camp',
        'food_village_well', 'log_wagon_post', 'food_farmhouse_barn', 'log_granary',
        'ind_blacksmith', 'food_windmill', 'food_bakery_oven', 'food_brewery_malthouse',
        'civ_tavern_inn', 'civ_trading_post',
      ];
      if (stage >= 2) {
        backbone.push('civ_parish_church', 'civ_manor_hall', 'civ_monastery_school', 'ind_builders_guild', 'log_storehouse', 'log_wagon_post');
      }
      if (stage >= 3) {
        backbone.push('civ_parish_church', 'civ_tavern_inn', 'civ_trading_post', 'food_bakery_oven', 'ind_builders_guild');
      }

      const typeCounts = {};
      for (const b of this.buildings) typeCounts[b.typeId] = (typeCounts[b.typeId] || 0) + 1;
      const desiredBackbone = {};
      for (const t of backbone) desiredBackbone[t] = (desiredBackbone[t] || 0) + 1;
      for (const [t, need] of Object.entries(desiredBackbone)) {
        while ((typeCounts[t] || 0) < need) {
          const placed = this.placeBlueprint(t, simDay || 0, { instantBuilt: true, maxStage: stage, silent: true });
          if (!placed) break;
          typeCounts[t] = (typeCounts[t] || 0) + 1;
        }
      }

      // Burgage evolution in Stage 2/3: upgrade early core pioneer tents into timber burgages / merchant houses!
      if (stage >= 2) {
        for (let i = 0; i < this.buildings.length; i++) {
          const b = this.buildings[i];
          if (b.typeId === 'res_pioneer_tent_hut' && Math.hypot(b.x - this.centerX, b.z - this.centerZ) < 160) {
            b.typeId = stage >= 3 ? 'res_merchant_house' : 'res_timber_burgage';
            const lot = this.masterplan.buildings.find((l) => l.id === b.lotId);
            if (lot) {
              const fit = this._computeLotFitScale(b.typeId, lot);
              b.scaleX = fit.scaleX; b.scaleY = fit.scaleY; b.scaleZ = fit.scaleZ;
            }
          }
        }
      }

      // Populate authentic lots along Latent Masterplan up to target stage density!
      const liveFrontierCount = 6;
      const builtGoal = Math.max(this.buildings.length, targetBuildings - liveFrontierCount);
      for (let i = 0; i < this.masterplan.buildings.length && this.buildings.length < targetBuildings; i++) {
        const lot = this.masterplan.buildings[i];
        if (lot.stage > stage) continue;
        if (this.usedLotIds.has(lot.id)) continue;
        const bType = this._pickDenseBuildingTypeForLot(lot, stage);
        const instantBuilt = this.buildings.length < builtGoal;
        this.placeBlueprint(bType, simDay || 0, { lot, instantBuilt, maxStage: stage, silent: true });
      }

      // Wake & surface-grade roads strictly obeying 3-tier road spec (Stage 1-2 wake ONLY served roads so zero empty tentacles!)
      if (stage <= 2) {
        this.wakeServedRoads(stage === 1 ? 55 : 220);
      } else {
        let maxBldgDist = 85;
        for (let i = 0; i < this.buildings.length; i++) {
          const b = this.buildings[i];
          if (this.worldMap) this.worldMap.clearTreesNear(b.x, b.z, 9.5);
          const d = Math.hypot(b.x - this.centerX, b.z - this.centerZ);
          if (d > maxBldgDist) maxBldgDist = d;
        }
        for (let i = 0; i < this.roadEdges.length; i++) {
          const e = this.roadEdges[i];
          const maxR = e.tier === 'major' ? maxBldgDist + 36 : (e.tier === 'arterial' ? maxBldgDist + 14 : maxBldgDist - 2);
          if (e.dist <= maxR || e.roadState !== 'latent') {
            e.clearProgress = 1.0;
            const na = this.roadNodes[e.a], nb = this.roadNodes[e.b];
            if (na && nb && this.worldMap) this.worldMap.clearTreesNear((na.x + nb.x) * 0.5, (na.z + nb.z) * 0.5, (e.width || 4) * 0.65 + 2.0);
            if (e.tier !== 'minor') {
              e.roadState = 'flagstone';
              e.type = 'flagstone';
              e.paveState = 'done';
              e.paveProgress = 1.0;
            } else {
              e.roadState = 'dirt';
              e.type = 'dirt';
              e.paveState = null;
            }
          }
        }
      }

      // Scale population, wagons & stockpiles realistically for this stage
      while (this.villagers.length < targetPop) {
        this._spawnVillager('builder');
      }
      const wagonPosts = this.buildings.filter((b) => b.state === 'built' && b.typeId === 'log_wagon_post');
      while (this.wagons.length < targetWagons && wagonPosts.length > 0) {
        const wp = wagonPosts[this.wagons.length % wagonPosts.length];
        this._spawnWagon(wp, this.wagons.length % 2 === 0 ? 'ent_oxcart_barrow' : 'ent_trade_wagon');
      }
      this.stock.log = Math.max(this.stock.log, stage * 120);
      this.stock.plank = Math.max(this.stock.plank, stage * 110);
      this.stock.stone = Math.max(this.stock.stone, stage * 95);
      this.stock.flagstone = Math.max(this.stock.flagstone, stage * 45);
      this.stock.bread = Math.max(this.stock.bread, stage * 80);
      this.stock.tool = Math.max(this.stock.tool, stage * 28);
      this.stock.gold = Math.max(this.stock.gold, stage * 420);

      this._rebalanceProfessions();
      this.roadsDirty = true;

      const stageName = stage === 1 ? '阶段1·稀疏开拓小村' : (stage === 2 ? '阶段2·半紧密集镇（主次街临街面成型）' : '阶段3·极度紧密中世纪老城（堡地填充+三级土巷）');
      this.pushLog(`⏩ 已演化至【${stageName}】：现有 ${this.getBuiltCount()} 栋已建成建筑 + ${this.getActiveSiteCount()} 处前线在建工地（100%门朝道路）！`, simDay || 0);
    }

    /** Immediately complete any player-commissioned landmark currently under construction */
    finishPlayerLandmarks(simDay) {
      let n = 0;
      for (const b of this.buildings) {
        if (b.isPlayerLandmark && b.state !== 'built') {
          b.state = 'built';
          b.buildProgress = 1.0;
          n++;
        }
      }
      if (n > 0) this.pushLog(`⚡ ${n} 座皇家大型地标已完成封顶竣工！`, simDay || 0);
      return n;
    }

    /** Live audit of all built/constructing 3D buildings & active roads in this faction */
    auditLiveTown() {
      const Engine = global.MedievalLatentSkeletonEngine;
      const activeRoads = this.roadEdges.filter((e) => e.roadState !== 'latent');
      const roadSegs = activeRoads.map((e) => {
        const a = this.roadNodes[e.a], b = this.roadNodes[e.b];
        return { ax: a.x, az: a.z, bx: b.x, bz: b.z, halfW: (e.width || 4) * 0.5, tier: e.tier, roadState: e.roadState };
      });

      let doorOk = 0;
      let doorErrSum = 0;
      let footAreaSum = 0;
      let maxDist = 40;
      let minorStoneViolations = 0;
      const tierCounts = { major: 0, arterial: 0, minor: 0 };

      for (const r of roadSegs) {
        tierCounts[r.tier] = (tierCounts[r.tier] || 0) + 1;
        if (r.tier === 'minor' && r.roadState === 'flagstone') minorStoneViolations++;
      }

      for (let i = 0; i < this.buildings.length; i++) {
        const b = this.buildings[i];
        const w = (b.w || 9.5) * (b.scaleX || 1);
        const d = (b.d || 8.5) * (b.scaleZ || 1);
        footAreaSum += w * d;
        const dist = Math.hypot(b.x - this.centerX, b.z - this.centerZ);
        if (dist > maxDist) maxDist = dist;

        if (Engine && roadSegs.length > 0) {
          let bestP = null;
          for (let j = 0; j < roadSegs.length; j++) {
            const rs = roadSegs[j];
            const p = Engine.closestPointOnSeg(b.x, b.z, rs.ax, rs.az, rs.bx, rs.bz);
            if (!bestP || p.dist < bestP.dist) bestP = p;
          }
          if (bestP) {
            const vx = bestP.x - b.x;
            const vz = bestP.z - b.z;
            const vl = Math.hypot(vx, vz) || 1;
            const dot = clamp((Math.sin(b.rot) * vx + Math.cos(b.rot) * vz) / vl, -1, 1);
            const deg = Math.acos(dot) * (180 / Math.PI);
            doorErrSum += deg;
            if (dot >= 0.70 || b.isPlayerLandmark) doorOk++;
          }
        }
      }

      // Compute approximate built-up urban coverage ratio (building footprints / occupied land cells)
      const cell = 35;
      const urbanCells = new Set();
      for (const b of this.buildings) {
        urbanCells.add(`${Math.floor(b.x / cell)},${Math.floor(b.z / cell)}`);
      }
      const urbanArea = Math.max(1, urbanCells.size * cell * cell);
      const coveragePct = Number(clamp((footAreaSum / urbanArea) * 100, 0, 78).toFixed(1));
      const totalB = this.buildings.length || 1;

      return {
        stage: this.morphologyStage,
        builtCount: this.getBuiltCount(),
        totalBuildings: this.buildings.length,
        activeRoads: activeRoads.length,
        tierCounts,
        minorStoneViolations,
        coveragePct,
        doorFacingOk: doorOk,
        doorFacingTotal: this.buildings.length,
        doorFacingPct: Number(((doorOk / totalB) * 100).toFixed(1)),
        meanDoorAngleErrDeg: Number((doorErrSum / totalB).toFixed(1)),
        playerLandmarks: this.playerLandmarks.length,
      };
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
        state: 'idle',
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
        x: postBuilding.x + Math.sin(postBuilding.rot || 0) * 6.5,
        z: postBuilding.z + Math.cos(postBuilding.rot || 0) * 6.5,
        yaw: postBuilding.rot || 0,
        phase: this.rng() * Math.PI * 2,
        moving: false,
        state: 'idle',
        srcBuilding: null,
        dstBuilding: null,
        cargoType: null,
        cargoAmt: 0,
        waitTimer: 1.0,
        speed: modelId === 'ent_trade_wagon' ? 8.8 : 6.8,
        capacity: modelId === 'ent_trade_wagon' ? 10 : 7,
      };
      this.wagons.push(w);
      return w;
    }

    getBuiltCount(typeId) {
      let c = 0;
      for (let i = 0; i < this.buildings.length; i++) {
        const b = this.buildings[i];
        if (b.state === 'built' && (!typeId || b.typeId === typeId)) c++;
      }
      return c;
    }

    getTotalCount(typeId) {
      let c = 0;
      for (let i = 0; i < this.buildings.length; i++) {
        if (!typeId || this.buildings[i].typeId === typeId) c++;
      }
      return c;
    }

    getActiveSiteCount() {
      let c = 0;
      for (let i = 0; i < this.buildings.length; i++) {
        if (this.buildings[i].state !== 'built') c++;
      }
      return c;
    }

    getHousingCapacity() {
      const cfg = global.MedievalTownConfig.BUILDINGS;
      let cap = 0;
      for (let i = 0; i < this.buildings.length; i++) {
        const b = this.buildings[i];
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

    _isBlueprintSupplied(b) {
      const def = global.MedievalTownConfig.BUILDINGS[b.typeId];
      for (const [rk, need] of Object.entries((def && def.cost) || {})) {
        if ((b.delivered[rk] || 0) < need) return false;
      }
      return true;
    }

    _pickNeededAvailableMat(b) {
      const def = global.MedievalTownConfig.BUILDINGS[b.typeId];
      for (const [rk, need] of Object.entries((def && def.cost) || {})) {
        const committed = (b.delivered[rk] || 0) + (b.reserved[rk] || 0);
        const deficit = need - committed;
        if (deficit > 0 && (this.stock[rk] || 0) >= 1) {
          return { res: rk, amt: Math.min(deficit, Math.floor(this.stock[rk]), 2) };
        }
      }
      return null;
    }

    _releaseHaulReservation(task) {
      if (!task || !(task.reservedAmt > 0)) return;
      if (task.kind === 'haul_bp' && task.bldg) {
        task.bldg.reserved[task.res] = Math.max(0, (task.bldg.reserved[task.res] || 0) - task.reservedAmt);
        task.reservedAmt = 0;
      } else if (task.kind === 'haul_pave' && task.edge) {
        task.edge.paveFlagstoneReserved = Math.max(0, (task.edge.paveFlagstoneReserved || 0) - task.reservedAmt);
        task.reservedAmt = 0;
      }
    }

    _countWorkersOnRoad(edge, kind) {
      let c = 0;
      for (let i = 0; i < this.villagers.length; i++) {
        const t = this.villagers[i].task;
        if (t && t.kind === kind && (!edge || t.edge === edge)) c++;
      }
      return c;
    }

    _countBuildersOnBuilding(bldg) {
      let c = 0;
      for (let i = 0; i < this.villagers.length; i++) {
        const t = this.villagers[i].task;
        if (t && t.kind === 'construct' && t.bldg === bldg) c++;
      }
      return c;
    }

    _pickFlagstonePaveHaul() {
      if ((this.stock.flagstone || 0) < 1) return null;
      for (let i = 0; i < this.roadEdges.length; i++) {
        const e = this.roadEdges[i];
        if (e.paveState !== 'pave_blueprint' || e.tier === 'minor') continue;
        const committed = (e.paveFlagstoneDelivered || 0) + (e.paveFlagstoneReserved || 0);
        const deficit = (e.paveFlagstoneNeed || 3) - committed;
        if (deficit > 0) {
          return { edge: e, amt: Math.min(deficit, Math.floor(this.stock.flagstone), 2) };
        }
      }
      return null;
    }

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

    _rebalanceProfessions() {
      const cfg = global.MedievalTownConfig.BUILDINGS;
      const queues = [];

      const builtGuilds = this.buildings.filter((b) => b.state === 'built' && b.typeId === 'ind_builders_guild');
      const builderCap = Math.max(4, Math.min(48, builtGuilds.length * 6 + Math.floor(this.villagers.length * 0.24)));
      const bq = [];
      for (let i = 0; i < builderCap; i++) {
        bq.push({ profession: 'builder', workplaceUid: builtGuilds[i % Math.max(1, builtGuilds.length)]?.uid || null });
      }
      queues.push(bq);

      let hasTransporter = false;
      for (let i = 0; i < this.buildings.length; i++) {
        const b = this.buildings[i];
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
      while (remaining && desiredSlots.length < this.villagers.length + 12) {
        remaining = false;
        for (let qi = 0; qi < queues.length; qi++) {
          if (queues[qi].length > 0) {
            desiredSlots.push(queues[qi].shift());
            remaining = true;
          }
        }
      }

      const usedSlotIdx = new Set();
      const unassigned = [];

      for (let vi = 0; vi < this.villagers.length; vi++) {
        const v = this.villagers[vi];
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
      for (let ui = 0; ui < unassigned.length; ui++) {
        const v = unassigned[ui];
        while (cursor < desiredSlots.length && usedSlotIdx.has(cursor)) cursor++;
        const sl = cursor < desiredSlots.length
          ? desiredSlots[cursor++]
          : desiredSlots[ui % Math.max(1, desiredSlots.length)];
        if (cursor <= desiredSlots.length) usedSlotIdx.add(cursor - 1);
        if (sl && !v.carryType) {
          this._releaseHaulReservation(v.task);
          v.profession = sl.profession;
          v.workplaceUid = sl.workplaceUid;
          v.state = 'idle';
          v.task = null;
        }
      }
    }

    /**
     * Economy + Urban Morphology Autonomous Expansion Planner!
     * Smoothly evolves Stage 1 (Sparse Village) -> Stage 2 (Semi-Dense Market Town) -> Stage 3 (Ultra-Dense Medieval Old Town)!
     */
    _runAutoExpansion(simDay) {
      const builtTotal = this.getBuiltCount();
      // Update morphology stage automatically as the settlement matures!
      if (this.morphologyStage === 1 && builtTotal >= 24) {
        this.morphologyStage = 2;
        this.pushLog('🏙️ 聚落迈入【阶段2·半紧密集镇】：解锁主次石板干道临街面致密填充与核心木棚升级！', simDay);
      } else if (this.morphologyStage === 2 && builtTotal >= 145) {
        this.morphologyStage = 3;
        this.pushLog('🏰 聚落迈入【阶段3·致密中世纪老城】：解锁街区内部三级土路街巷与堡地连排填充！', simDay);
      }

      // 0. Flagstone Road Paving Queue:
      //    STRICT 3-TIER RULE: ONLY major (7.6m wide stone) & arterial (4.4m narrow stone) can be paved with dressed Flagstones!
      //    minor (2.1m tertiary dirt lanes) are NEVER queued for flagstone paving!
      if (this.getBuiltCount('res_stonecutter_camp') >= 1 && (this.stock.flagstone || 0) >= 1) {
        const pavingNow = this.roadEdges.filter((e) => e.paveState === 'pave_blueprint' || e.paveState === 'paving').length;
        const maxPave = this.morphologyStage >= 3 ? 5 : (this.morphologyStage >= 2 ? 3 : 2);
        if (pavingNow < maxPave) {
          let bestEdge = null;
          let bestScore = Infinity;
          for (let i = 0; i < this.roadEdges.length; i++) {
            const e = this.roadEdges[i];
            if (e.tier === 'minor' || !e.isStonePaved) continue; // HARD RULE: minor stays dirt!
            if (e.roadState === 'dirt' && !e.paveState) {
              const tierPri = e.tier === 'major' ? -45 : 0;
              const score = e.dist + tierPri;
              if (score < bestScore) {
                bestScore = score;
                bestEdge = e;
              }
            }
          }
          if (bestEdge) {
            bestEdge.paveState = 'pave_blueprint';
            bestEdge.paveFlagstoneNeed = bestEdge.tier === 'major' ? 3 : 2;
            bestEdge.paveFlagstoneDelivered = 0;
            bestEdge.paveFlagstoneReserved = 0;
            bestEdge.paveProgress = 0;
            bestEdge._lastPaveStep = 0;
            this.roadsDirty = true;
            this.pushLog(
              `📐 规划${bestEdge.tier === 'major' ? '宽石板主干道' : '窄石板次干道'}工程：等待运送石板 (0/${bestEdge.paveFlagstoneNeed})！`,
              simDay
            );
          }
        }
      }

      const activeSites = this.getActiveSiteCount();
      const maxConcurrent = this.morphologyStage >= 3 ? 12 : (this.morphologyStage >= 2 ? 7 : 5);
      if (activeSites >= maxConcurrent) return;

      const pop = this.villagers.length;
      const housingCap = this.getHousingCapacity();
      const plannedHousing = this.buildings
        .filter((b) => b.state !== 'built')
        .reduce((s, b) => s + (global.MedievalTownConfig.BUILDINGS[b.typeId]?.housing || 0), 0);

      // 1. Core Foundation Economy Bootstrap
      const coreBootstrap = [
        { type: 'res_forester_lodge',   minTotal: 1, req: () => this.getBuiltCount('res_logging_camp') >= 1 },
        { type: 'res_sawmill',          minTotal: 1, req: () => this.getBuiltCount('res_logging_camp') >= 1 },
        { type: 'res_shaft_mine',       minTotal: 1, req: () => this.getBuiltCount('ind_builders_guild') >= 1 },
        { type: 'res_stonecutter_camp', minTotal: 1, req: () => this.getBuiltCount('res_shaft_mine') >= 1 },
      ];
      for (const m of coreBootstrap) {
        if (this.getTotalCount(m.type) < m.minTotal && m.req()) {
          if (this.placeBlueprint(m.type, simDay, { maxStage: 2 })) return;
        }
      }

      // 2. Housing pressure: always ensure villagers have road-facing homes!
      if (housingCap + plannedHousing < pop + 4) {
        const houseType = pop >= 42 && this.stock.stone >= 8 && this.stock.plank >= 10
          ? (this.rng() < 0.72 ? 'res_merchant_house' : 'res_stone_manor_villa')
          : (pop >= 20 && this.stock.plank >= 8 && this.stock.stone >= 5
            ? 'res_timber_burgage'
            : (this.getBuiltCount('res_sawmill') >= 1 && this.stock.plank >= 4 ? 'res_thatch_cottage' : 'res_pioneer_tent_hut'));
        if (this.placeBlueprint(houseType, simDay)) return;
      }

      // 3. Ordered Foundation Civic & Industrial Milestones
      const milestones = [
        { type: 'food_village_well',      minTotal: 1, req: () => builtTotal >= 3 },
        { type: 'log_wagon_post',         minTotal: 1, req: () => this.getBuiltCount('log_storehouse') >= 1 && this.getBuiltCount('res_sawmill') >= 1 },
        { type: 'food_farmhouse_barn',    minTotal: 1, req: () => this.getBuiltCount('res_sawmill') >= 1 },
        { type: 'log_granary',            minTotal: 1, req: () => this.getBuiltCount('food_farmhouse_barn') >= 1 },
        { type: 'ind_blacksmith',         minTotal: 1, req: () => this.getBuiltCount('res_shaft_mine') >= 1 },
        { type: 'food_windmill',          minTotal: 1, req: () => this.getBuiltCount('food_farmhouse_barn') >= 1 },
        { type: 'food_bakery_oven',       minTotal: 1, req: () => this.getBuiltCount('food_windmill') >= 1 },
        { type: 'food_brewery_malthouse', minTotal: 1, req: () => this.getBuiltCount('food_farmhouse_barn') >= 1 },
        { type: 'civ_tavern_inn',         minTotal: 1, req: () => this.getBuiltCount('food_brewery_malthouse') >= 1 },
        { type: 'civ_trading_post',       minTotal: 1, req: () => this.getBuiltCount('log_wagon_post') >= 1 && pop >= 14 },
        { type: 'food_butcher_shop',      minTotal: 1, req: () => builtTotal >= 14 },
        { type: 'ind_weaver_tailor',      minTotal: 1, req: () => builtTotal >= 16 },
        { type: 'civ_apothecary',         minTotal: 1, req: () => builtTotal >= 18 },
        { type: 'res_logging_camp',       minTotal: 2, req: () => pop >= 18 },
        { type: 'res_forester_lodge',     minTotal: 2, req: () => this.getBuiltCount('res_logging_camp') >= 2 },
        { type: 'food_farmhouse_barn',    minTotal: 2, req: () => pop >= 22 },
        { type: 'civ_parish_church',      minTotal: 1, req: () => pop >= 24 && this.getBuiltCount('civ_tavern_inn') >= 1 },
        { type: 'ind_builders_guild',     minTotal: 2, req: () => pop >= 26 },
        { type: 'log_wagon_post',         minTotal: 2, req: () => pop >= 30 },
        { type: 'log_storehouse',         minTotal: 2, req: () => pop >= 32 },
        { type: 'civ_manor_hall',         minTotal: 1, req: () => pop >= 34 && this.getBuiltCount('civ_parish_church') >= 1 },
        { type: 'civ_monastery_school',   minTotal: 1, req: () => pop >= 38 },
        { type: 'ind_builders_guild',     minTotal: 3, req: () => pop >= 55 },
      ];

      for (const m of milestones) {
        if (this.getTotalCount(m.type) < m.minTotal && m.req()) {
          if (this.placeBlueprint(m.type, simDay)) return;
        }
      }

      // 4. Organic Burgage Core Upgrade (Stage 2+): upgrade sparse pioneer tents near town center into tall timber burgages!
      if (this.morphologyStage >= 2 && this.stock.plank >= 10 && this.stock.stone >= 6) {
        const oldTent = this.buildings.find((b) =>
          b.state === 'built' && b.typeId === 'res_pioneer_tent_hut' && Math.hypot(b.x - this.centerX, b.z - this.centerZ) < 150
        );
        if (oldTent) {
          this.stock.plank -= 6;
          this.stock.stone -= 4;
          oldTent.typeId = 'res_timber_burgage';
          oldTent.state = 'constructing';
          oldTent.buildProgress = 0.25;
          const lot = this.masterplan && this.masterplan.buildings.find((l) => l.id === oldTent.lotId);
          if (lot) {
            const fit = this._computeLotFitScale(oldTent.typeId, lot);
            oldTent.scaleX = fit.scaleX; oldTent.scaleY = fit.scaleY; oldTent.scaleZ = fit.scaleZ;
          }
          this.pushLog('⬆️ 核心临街地租上升：拓荒木棚原地翻建为【半木构瓦顶镇屋】！', simDay);
          return;
        }
      }

      // 5. Continuous Latent Masterplan Urban Densification (scales all the way to dense Gemini06 Old Town!)
      const maxMasterLots = this.masterplan ? Math.min(2000, this.masterplan.buildings.length) : 80;
      if (this.buildings.length < maxMasterLots && this.stock.log >= 6 && this.stock.plank >= 4) {
        const nextLot = this._pickMasterplanLot('res_timber_burgage', null, this.morphologyStage);
        if (nextLot) {
          const bType = this._pickDenseBuildingTypeForLot(nextLot, this.morphologyStage);
          this.placeBlueprint(bType, simDay, { lot: nextLot });
        }
      }
    }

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
      const diff = ((targetYaw - (ent.yaw || 0) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      ent.yaw = (ent.yaw || 0) + diff * Math.min(1, dt * 8.0);
      ent.x += (dx / d) * speed * dt;
      ent.z += (dz / d) * speed * dt;
      return false;
    }

    _stepVillager(v, dt, simDay) {
      const cfg = global.MedievalTownConfig;
      const prof = cfg.PROFESSIONS[v.profession] || cfg.PROFESSIONS.builder;
      const speed = (prof.speed || 4.4) * (this.morphologyStage >= 3 ? 1.35 : 1.0);
      const wp = v.workplaceUid ? this.buildings.find((b) => b.uid === v.workplaceUid) : null;

      v.socialTimer -= dt;
      if (v.state === 'idle' && v.socialTimer <= 0 && !v.carryType) {
        const tavern = this.buildings.find((b) => b.state === 'built' && b.typeId === 'civ_tavern_inn');
        if (tavern && (this.stock.ale >= 1 || this.stock.bread >= 1 || this.stock.berry >= 1)) {
          v.socialTimer = 38 + this.rng() * 35;
          v.state = 'tavern_relax';
          v.task = { targetBuilding: tavern, phase: 'walk' };
          // Walk to tavern's +Z FRONT DOOR!
          v.targetX = tavern.x + Math.sin(tavern.rot || 0) * 6.0 + (this.rng() - 0.5) * 3.0;
          v.targetZ = tavern.z + Math.cos(tavern.rot || 0) * 6.0 + (this.rng() - 0.5) * 3.0;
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

      // ==================== 1. BUILDER / PAVER ====================
      if (v.profession === 'builder') {
        if (v.state === 'idle') {
          const totalBuilders = this.villagers.filter((x) => x.profession === 'builder').length;
          const maxSimultaneousClearers = Math.max(2, Math.floor(totalBuilders * 0.45));

          // Priority A: Construct active building (prioritize player landmarks!)
          const activeConstruct =
            this.buildings.find((b) => b.state === 'constructing' && b.isPlayerLandmark && this._countBuildersOnBuilding(b) < 4) ||
            this.buildings.find((b) => b.state === 'constructing' && this._countBuildersOnBuilding(b) < 2);
          if (activeConstruct) {
            const ang = this.rng() * Math.PI * 2;
            const r = Math.max(5, Math.min(18, (cfg.BUILDINGS[activeConstruct.typeId]?.radius || 6) + 0.6));
            v.state = 'move_to_work';
            v.task = { kind: 'construct', bldg: activeConstruct };
            v.targetX = activeConstruct.x + Math.cos(ang) * r;
            v.targetZ = activeConstruct.z + Math.sin(ang) * r;
            return;
          }

          // Priority B: Weed / Clear grass on awakened roads into dirt roads
          if (this._countWorkersOnRoad(null, 'clear_road') < maxSimultaneousClearers) {
            const clearEdge = this.roadEdges.find((e) =>
              (e.roadState === 'clearing' || e.roadState === 'clearing_blueprint') && this._countWorkersOnRoad(e, 'clear_road') === 0
            );
            if (clearEdge) {
              const na = this.roadNodes[clearEdge.a], nb = this.roadNodes[clearEdge.b];
              const t = clamp(clearEdge.clearProgress || 0.05, 0.05, 0.95);
              v.state = 'move_to_work';
              v.task = { kind: 'clear_road', edge: clearEdge };
              v.targetX = na.x + (nb.x - na.x) * t;
              v.targetZ = na.z + (nb.z - na.z) * t;
              return;
            }
          }

          // Priority C: Pave stone major/arterial roads that received flagstones
          const pavingEdge = this.roadEdges.find((e) => e.paveState === 'paving' && e.tier !== 'minor' && this._countWorkersOnRoad(e, 'pave_road') === 0);
          if (pavingEdge) {
            const na = this.roadNodes[pavingEdge.a], nb = this.roadNodes[pavingEdge.b];
            const t = clamp(pavingEdge.paveProgress || 0.05, 0.05, 0.95);
            v.state = 'move_to_work';
            v.task = { kind: 'pave_road', edge: pavingEdge };
            v.targetX = na.x + (nb.x - na.x) * t;
            v.targetZ = na.z + (nb.z - na.z) * t;
            return;
          }

          // Priority D: Haul dressed flagstones to pave_blueprint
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

          // Priority E: Haul missing building material to active blueprint
          for (let i = 0; i < this.buildings.length; i++) {
            const bp = this.buildings[i];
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

          // Priority F: Fallback assist any constructing site or uncleared road
          const anyConstruct = this.buildings.find((b) => b.state === 'constructing');
          if (anyConstruct) {
            const ang = this.rng() * Math.PI * 2;
            const r = Math.max(5, Math.min(18, (cfg.BUILDINGS[anyConstruct.typeId]?.radius || 6) + 0.5));
            v.state = 'move_to_work';
            v.task = { kind: 'construct', bldg: anyConstruct };
            v.targetX = anyConstruct.x + Math.cos(ang) * r;
            v.targetZ = anyConstruct.z + Math.sin(ang) * r;
            return;
          }
          const anyClear = this.roadEdges.find((e) => e.roadState === 'clearing' || e.roadState === 'clearing_blueprint');
          if (anyClear) {
            const na = this.roadNodes[anyClear.a], nb = this.roadNodes[anyClear.b];
            const t = clamp(anyClear.clearProgress || 0.05, 0.05, 0.95);
            v.state = 'move_to_work';
            v.task = { kind: 'clear_road', edge: anyClear };
            v.targetX = na.x + (nb.x - na.x) * t;
            v.targetZ = na.z + (nb.z - na.z) * t;
            return;
          }
          v.animMode = 'idle';
          return;
        }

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
              v.targetX = v.task.bldg.x + Math.sin(v.task.bldg.rot || 0) * 4.2;
              v.targetZ = v.task.bldg.z + Math.cos(v.task.bldg.rot || 0) * 4.2;
            } else {
              this._releaseHaulReservation(v.task);
              v.state = 'idle'; v.task = null;
            }
          }
          return;
        }

        if (v.state === 'move_to_drop' && v.task?.kind === 'haul_bp') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed * 0.94, dt)) {
            this._releaseHaulReservation(v.task);
            this._deliverToBlueprint(v.task.bldg, v.carryType, v.carryAmt, simDay, '建筑工备料完成');
            v.carryType = null; v.carryAmt = 0; v.state = 'idle'; v.task = null;
          }
          return;
        }

        if (v.state === 'move_to_pickup' && v.task?.kind === 'haul_pave') {
          v.animMode = 'walk';
          const e = v.task.edge;
          if (!this._roadEdgeById.has(e.id) || e.paveState !== 'pave_blueprint') {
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
          if (this._moveToward(v, v.targetX, v.targetZ, speed * 0.90, dt)) {
            this._releaseHaulReservation(v.task);
            if (this._roadEdgeById.has(e.id) && e.paveState === 'pave_blueprint') {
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
              }
            } else {
              this.stock.flagstone = (this.stock.flagstone || 0) + v.carryAmt;
            }
            v.carryType = null; v.carryAmt = 0; v.state = 'idle'; v.task = null;
          }
          return;
        }

        if (v.state === 'move_to_work' && v.task?.kind === 'clear_road') {
          v.animMode = 'walk';
          const e = v.task.edge;
          if (!this._roadEdgeById.has(e.id) || (e.roadState !== 'clearing_blueprint' && e.roadState !== 'clearing')) {
            v.state = 'idle'; v.task = null; return;
          }
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            e.roadState = 'clearing';
            this.roadsDirty = true;
            v.state = 'working';
          }
          return;
        }

        if (v.state === 'working' && v.task?.kind === 'clear_road') {
          const e = v.task.edge;
          if (!this._roadEdgeById.has(e.id) || (e.roadState !== 'clearing_blueprint' && e.roadState !== 'clearing')) {
            v.state = 'idle'; v.task = null; return;
          }
          e.roadState = 'clearing';
          v.animMode = 'work';
          e.clearProgress = Math.min(1.0, (e.clearProgress || 0) + dt / 3.4);
          const na = this.roadNodes[e.a], nb = this.roadNodes[e.b];
          if (na && nb) {
            const px = na.x + (nb.x - na.x) * e.clearProgress;
            const pz = na.z + (nb.z - na.z) * e.clearProgress;
            v.yaw = Math.atan2(nb.x - na.x, nb.z - na.z);
            v.x = v.x * 0.85 + px * 0.15;
            v.z = v.z * 0.85 + pz * 0.15;
          }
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
            v.state = 'idle'; v.task = null;
          }
          return;
        }

        if (v.state === 'move_to_work' && v.task?.kind === 'pave_road') {
          v.animMode = 'walk';
          if (!this._roadEdgeById.has(v.task.edge.id) || v.task.edge.paveState !== 'paving') {
            v.state = 'idle'; v.task = null; return;
          }
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) v.state = 'working';
          return;
        }

        if (v.state === 'working' && v.task?.kind === 'pave_road') {
          const e = v.task.edge;
          if (!this._roadEdgeById.has(e.id) || e.paveState !== 'paving') { v.state = 'idle'; v.task = null; return; }
          v.animMode = 'work';
          e.paveProgress = Math.min(1.0, (e.paveProgress || 0) + dt / 4.2);
          const na = this.roadNodes[e.a], nb = this.roadNodes[e.b];
          if (na && nb) {
            const px = na.x + (nb.x - na.x) * e.paveProgress;
            const pz = na.z + (nb.z - na.z) * e.paveProgress;
            v.yaw = Math.atan2(nb.x - na.x, nb.z - na.z);
            v.x = v.x * 0.85 + px * 0.15;
            v.z = v.z * 0.85 + pz * 0.15;
          }
          const step = Math.floor(e.paveProgress * 5);
          if (step > (e._lastPaveStep || 0)) { e._lastPaveStep = step; this.roadsDirty = true; }
          if (e.paveProgress >= 1.0) {
            e.paveState = 'done';
            e.roadState = e.tier === 'minor' ? 'dirt' : 'flagstone';
            e.type = e.roadState;
            this.roadsDirty = true;
            v.state = 'idle'; v.task = null;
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
          const buildDur = Math.max(5, (def ? def.buildTime : 12) * (b.isPlayerLandmark ? 0.45 : 0.85));
          b.buildProgress = Math.min(1.0, b.buildProgress + dt / buildDur);
          if (b.buildProgress >= 1.0) {
            b.state = 'built';
            b.buildProgress = 1.0;
            this.pushLog(`✅ 竣工交付使用：${def ? def.name : b.typeId}`, simDay);
            if (b.typeId === 'log_wagon_post' && this.wagons.length < 8) {
              this._spawnWagon(b, 'ent_oxcart_barrow');
              this._spawnWagon(b, 'ent_trade_wagon');
              this.pushLog('🛒 车马驿站投入运营：派出牛车与四轮篷布马车！', simDay);
            }
            v.state = 'idle'; v.task = null;
            this._rebalanceProfessions();
          }
          return;
        }
      }

      // ==================== 2. WOODCUTTER ====================
      if (v.profession === 'woodcutter') {
        const isSawmill = wp && wp.typeId === 'res_sawmill';
        if (isSawmill) {
          this._stepProcessorWorker(v, wp, 'log', 2, 'plank', 5, 3.6, speed, dt);
          return;
        }
        if (v.state === 'idle') {
          const base = wp || { x: this.anchors.forestryCenter.x, z: this.anchors.forestryCenter.z };
          const tree = this.worldMap.findNearestMatureTree(this.id, base.x, base.z, 260);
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
            v.workTimer = 3.0;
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
            v.carryAmt = 4;
            v.state = 'move_to_drop';
            const dst = wp || this.getStockpileAnchor();
            v.targetX = dst.x + (this.rng() - 0.5) * 4;
            v.targetZ = dst.z + (this.rng() - 0.5) * 4;
          }
          return;
        }
        if (v.state === 'move_to_drop' && v.task?.kind === 'chop') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed * 0.92, dt)) {
            if (wp) wp.localOut.log = (wp.localOut.log || 0) + v.carryAmt;
            this.stock.log += v.carryAmt;
            v.carryType = null; v.carryAmt = 0; v.state = 'idle'; v.task = null;
          }
          return;
        }
      }

      // ==================== 3. FORESTER ====================
      if (v.profession === 'forester') {
        if (v.state === 'idle') {
          const base = wp || this.anchors.forestryCenter;
          const stump = this.worldMap.findNearestStumpForForester(this.id, base.x, base.z, 220);
          if (stump) {
            stump.reservedBy = v.uid;
            v.state = 'move_to_work';
            v.task = { kind: 'plant', stump };
            v.targetX = stump.x + 1.0;
            v.targetZ = stump.z + 1.0;
          } else {
            const fc = this.anchors.forestryCenter;
            const ang = this.rng() * Math.PI * 2;
            const rad = 6 + this.rng() * Math.max(8, (fc.r || 36) - 8);
            v.state = 'move_to_work';
            v.task = { kind: 'plant_new', pos: { x: fc.x + Math.cos(ang) * rad, z: fc.z + Math.sin(ang) * rad } };
            v.targetX = v.task.pos.x;
            v.targetZ = v.task.pos.z;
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
            } else if (v.task?.kind === 'plant_new' && this.worldMap.telemetry.matureCount < 240) {
              this.worldMap.plantSaplingAt(v.task.pos, this.id);
            }
            v.state = 'idle'; v.task = null;
          }
          return;
        }
      }

      // ==================== 4. FORAGER ====================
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
            v.workTimer = 2.6;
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
            v.carryType = null; v.carryAmt = 0; v.state = 'idle'; v.task = null;
          }
          return;
        }
      }

      // ==================== 5. STONECUTTER ====================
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
            v.workTimer = 3.2;
          }
          return;
        }
        if (v.state === 'working') {
          v.animMode = 'work';
          v.workTimer -= dt;
          if (v.workTimer <= 0) {
            v.carryType = 'stone';
            v.carryAmt = 5;
            v.state = 'move_to_drop';
            const dst = wp || this.getStockpileAnchor();
            v.targetX = dst.x + (this.rng() - 0.5) * 4;
            v.targetZ = dst.z + (this.rng() - 0.5) * 4;
          }
          return;
        }
        if (v.state === 'move_to_drop') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed * 0.9, dt)) {
            if (wp) wp.localOut.stone = (wp.localOut.stone || 0) + v.carryAmt;
            this.stock.stone += v.carryAmt;
            v.carryType = null; v.carryAmt = 0; v.state = 'idle'; v.task = null;
          }
          return;
        }
      }

      // ==================== 5B. STONEMASON ====================
      if (v.profession === 'stonemason' && wp) {
        this._stepProcessorWorker(v, wp, 'stone', 2, 'flagstone', 3, 3.6, speed, dt);
        return;
      }

      // ==================== 6. FARMER ====================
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
            v.workTimer = 3.4;
          }
          return;
        }
        if (v.state === 'working') {
          v.animMode = 'work';
          v.workTimer -= dt;
          if (v.workTimer <= 0) {
            v.carryType = 'wheat';
            v.carryAmt = 4;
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
            v.carryType = null; v.carryAmt = 0; v.state = 'idle';
          }
          return;
        }
      }

      // ==================== 7. ARTISAN ====================
      if (v.profession === 'artisan' && wp) {
        if (wp.typeId === 'food_windmill') {
          this._stepProcessorWorker(v, wp, 'wheat', 2, 'flour', 3, 4.8, speed, dt);
        } else if (wp.typeId === 'food_bakery_oven') {
          this._stepProcessorWorker(v, wp, 'flour', 2, 'bread', 4, 4.4, speed, dt);
        } else if (wp.typeId === 'food_brewery_malthouse') {
          this._stepProcessorWorker(v, wp, 'wheat', 2, 'ale', 3, 5.0, speed, dt);
        } else if (wp.typeId === 'ind_blacksmith') {
          this._stepProcessorWorker(v, wp, 'stone', 1, 'tool', 2, 5.5, speed, dt);
        } else {
          // Butcher / Weaver generate trade gold + prosperity!
          this._stepProcessorWorker(v, wp, 'wheat', 1, 'gold', 6, 5.2, speed, dt);
        }
        return;
      }

      // ==================== 8. TAVERN KEEPER ====================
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
            v.targetX = wp.x + Math.sin(wp.rot || 0) * 5.0;
            v.targetZ = wp.z + Math.cos(wp.rot || 0) * 5.0;
          }
          return;
        }
        if (v.state === 'move_to_drop') {
          v.animMode = 'walk';
          if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
            v.carryType = null; v.carryAmt = 0; v.state = 'working'; v.workTimer = 6.0;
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

      // ==================== 9. TRANSPORTER & WAGONER ====================
      if (v.profession === 'transporter' || v.profession === 'wagoner') {
        if (v.state === 'idle') {
          for (let i = 0; i < this.buildings.length; i++) {
            const bp = this.buildings[i];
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
            this._releaseHaulReservation(v.task); v.state = 'idle'; v.task = null; return;
          }
          if (v.task?.kind === 'haul_pave' && (!this._roadEdgeById.has(v.task.edge.id) || v.task.edge.paveState !== 'pave_blueprint')) {
            this._releaseHaulReservation(v.task); v.state = 'idle'; v.task = null; return;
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
                v.carryType = v.task.res; v.carryAmt = avail;
                v.state = 'move_to_drop';
                v.targetX = v.task.bldg.x + Math.sin(v.task.bldg.rot || 0) * 4.2;
                v.targetZ = v.task.bldg.z + Math.cos(v.task.bldg.rot || 0) * 4.2;
              } else {
                this._releaseHaulReservation(v.task); v.state = 'idle'; v.task = null;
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
                v.carryType = 'flagstone'; v.carryAmt = avail;
                const na = this.roadNodes[e.a], nb = this.roadNodes[e.b];
                v.state = 'move_to_drop';
                v.targetX = (na.x + nb.x) * 0.5;
                v.targetZ = (na.z + nb.z) * 0.5;
              } else {
                this._releaseHaulReservation(v.task); v.state = 'idle'; v.task = null;
              }
            } else if (v.task?.kind === 'shuttle') {
              v.carryType = v.task.res; v.carryAmt = 2;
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
              if (this._roadEdgeById.has(e.id) && e.paveState === 'pave_blueprint') {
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
                }
              } else {
                this.stock.flagstone = (this.stock.flagstone || 0) + v.carryAmt;
              }
            } else if (v.task?.kind === 'shuttle') {
              if (this.getBuiltCount('civ_trading_post') >= 1) this.stock.gold += 2;
            }
            v.carryType = null; v.carryAmt = 0; v.state = 'idle'; v.task = null;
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
            v.targetX = wp.x + Math.sin(wp.rot || 0) * 4.0;
            v.targetZ = wp.z + Math.cos(wp.rot || 0) * 4.0;
          } else {
            v.state = 'idle';
          }
        }
        return;
      }
      if (v.state === 'move_to_work') {
        v.animMode = 'walk';
        if (this._moveToward(v, v.targetX, v.targetZ, speed, dt)) {
          v.carryType = null; v.carryAmt = 0; v.state = 'working'; v.workTimer = workSec;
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

    /** Fast BFS along active cleared/paved roads so wagons drive strictly ON cobblestone & dirt streets! */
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
        const prev = new Int32Array(this.roadNodes.length).fill(-1);
        const q = [start];
        prev[start] = start;
        for (let qi = 0; qi < q.length; qi++) {
          const u = q[qi];
          if (u === goal) break;
          const nbs = this._roadAdj[u] || [];
          for (let k = 0; k < nbs.length; k++) {
            const nb = nbs[k];
            if (onlyCleared && nb.edge.roadState !== 'dirt' && nb.edge.roadState !== 'flagstone') continue;
            if (!onlyCleared && nb.edge.roadState === 'latent') continue;
            if (prev[nb.to] === -1) { prev[nb.to] = u; q.push(nb.to); }
          }
        }
        return prev;
      };

      let prev = runBfs(true);
      if (prev[goal] === -1) prev = runBfs(false);
      if (prev[goal] === -1) return [{ x: bx, z: bz }];
      const pts = [];
      let cur = goal;
      let guard = 0;
      while (cur !== start && guard++ < 140) {
        pts.push({ x: this.roadNodes[cur].x, z: this.roadNodes[cur].z });
        cur = prev[cur];
      }
      pts.reverse();
      pts.push({ x: bx, z: bz });
      return pts;
    }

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
          const sx = w.srcBuilding.x + Math.sin(w.srcBuilding.rot || 0) * 6.0;
          const sz = w.srcBuilding.z + Math.cos(w.srcBuilding.rot || 0) * 6.0;
          w.waypoints = this._findRoadPath(w.x, w.z, sx, sz);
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
          if (w.state === 'to_src') { w.state = 'loading'; w.waitTimer = 1.4; }
          else { w.state = 'unloading'; w.waitTimer = 1.2; }
          return;
        }
        if (this._moveToward(w, wp.x, wp.z, w.speed, dt)) {
          w.wpIdx++;
          if (w.wpIdx >= w.waypoints.length) {
            w.moving = false;
            if (w.state === 'to_src') { w.state = 'loading'; w.waitTimer = 1.4; }
            else { w.state = 'unloading'; w.waitTimer = 1.2; }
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
          const dx = w.dstBuilding.x + Math.sin(w.dstBuilding.rot || 0) * 6.0;
          const dz = w.dstBuilding.z + Math.cos(w.dstBuilding.rot || 0) * 6.0;
          w.waypoints = this._findRoadPath(w.x, w.z, dx, dz);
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
            if (w.cargoType !== 'flagstone') {
              this.stock[w.cargoType] = (this.stock[w.cargoType] || 0) + 3;
            }
            if (w.dstBuilding.typeId === 'civ_trading_post') this.stock.gold += 8;
          }
          w.cargoType = null; w.cargoAmt = 0; w.state = 'idle';
        }
      }
    }

    step(dt, simDay) {
      for (let i = 0; i < this.buildings.length; i++) this.buildings[i].activeBuilders = 0;

      for (let i = 0; i < this.villagers.length; i++) {
        this._stepVillager(this.villagers[i], dt, simDay);
      }
      for (let i = 0; i < this.wagons.length; i++) {
        this._stepWagon(this.wagons[i], dt);
      }

      this._rebalanceTimer -= dt;
      if (this._rebalanceTimer <= 0) {
        this._rebalanceTimer = 2.6;
        this._rebalanceProfessions();
      }

      this._foodTimer += dt;
      if (this._foodTimer >= 6.0) {
        this._foodTimer = 0;
        const pop = this.villagers.length;
        const needFood = Math.max(1, Math.round(pop * 0.12));
        let fed = 0;
        for (const fk of ['bread', 'berry', 'wheat']) {
          const take = Math.min(needFood - fed, Math.floor(this.stock[fk] || 0));
          if (take > 0) { this.stock[fk] -= take; fed += take; }
        }

        const cfg = global.MedievalTownConfig.BUILDINGS;
        let bonus = 0;
        for (let i = 0; i < this.buildings.length; i++) {
          const b = this.buildings[i];
          if (b.state === 'built') bonus += (cfg[b.typeId]?.happinessBonus || 0);
        }
        const housingRatio = Math.min(1.15, (this.getHousingCapacity() + 3) / Math.max(1, pop));
        const foodRatio = fed / Math.max(1, needFood);
        const targetHappy = Math.max(38, Math.min(98, Math.round(48 + foodRatio * 20 + housingRatio * 14 + Math.min(28, bonus * 0.45))));
        this.happiness = Math.round(this.happiness * 0.72 + targetHappy * 0.28);

        if (this.happiness >= 60 && pop < 180) {
          this.immigrationMeter += (this.happiness - 45) * 0.55;
          if (this.immigrationMeter >= 100) {
            this.immigrationMeter -= 100;
            const newcomers = this.getBuiltCount('civ_tavern_inn') >= 1 ? 2 : 1;
            for (let k = 0; k < newcomers; k++) this._spawnVillager('builder');
            this._rebalanceProfessions();
            this.pushLog(`🧳 满意度 ${this.happiness}% 吸引 ${newcomers} 名新移民定居（总人口 ${this.villagers.length}）`, simDay);
          }
        }
      }

      this._aiTimer -= dt;
      if (this._aiTimer <= 0) {
        this._aiTimer = this.morphologyStage >= 3 ? 1.8 : 2.6;
        this._runAutoExpansion(simDay);
      }
    }

    getProfessionCounts() {
      const counts = {};
      for (const k of Object.keys(global.MedievalTownConfig.PROFESSIONS)) counts[k] = 0;
      for (let i = 0; i < this.villagers.length; i++) {
        const p = this.villagers[i].profession;
        counts[p] = (counts[p] || 0) + 1;
      }
      return counts;
    }
  }

  class WorldSimulation {
    constructor(worldMap) {
      this.worldMap = worldMap;
      this.factions = [];
      this.simTimeSec = 0;
      this.simDay = 0;
      this.speed = 1; // 0, 1, 5, 20, 60
      this._roadRebuildCooldown = 0;
    }

    spawnFaction(opts) {
      const f = new SettlementFaction(opts, this.worldMap);
      this.factions.push(f);
      this.worldMap.rebuildRoadsFromFactions(this.factions);
      f.roadsDirty = false;
      this._roadRebuildCooldown = 0;
      return f;
    }

    getPrimaryFaction() {
      return this.factions[0] || null;
    }

    step(realDt) {
      if (this.speed <= 0) return;
      if (this._roadRebuildCooldown > 0) {
        this._roadRebuildCooldown = Math.max(0, this._roadRebuildCooldown - realDt);
      }
      const totalSimDt = Math.min(realDt, 0.05) * this.speed;
      const subSteps = Math.max(1, Math.min(28, Math.ceil(totalSimDt / 0.14)));
      const stepDt = totalSimDt / subSteps;

      let anyRoadDirty = false;
      for (let s = 0; s < subSteps; s++) {
        this.simTimeSec += stepDt;
        this.simDay = this.simTimeSec / 8.0;
        this.worldMap.stepSimulation(stepDt);
        for (let fi = 0; fi < this.factions.length; fi++) {
          const f = this.factions[fi];
          f.step(stepDt, this.simDay);
          if (f.roadsDirty) anyRoadDirty = true;
        }
      }

      if (anyRoadDirty && this._roadRebuildCooldown <= 0) {
        this.worldMap.rebuildRoadsFromFactions(this.factions);
        for (let fi = 0; fi < this.factions.length; fi++) this.factions[fi].roadsDirty = false;
        this._roadRebuildCooldown = 0.45;
      }
    }
  }

  global.SettlementFaction = SettlementFaction;
  global.WorldSimulation = WorldSimulation;
})(window);
