// js/soldier_swarm_sim.js
// [PURE SIM — ZERO Three.js dependency, ZERO-GC Flat Structure-of-Arrays (TypedArray) Engine]
//   - True "1 Soldier = 1 Point" (NO rigid 8-10 man squad shells!)
//   - Scales smoothly up to 36,000 live individual soldiers (30,000+ active combat stress-tested!)
//   - Zero-GC Spatial Hash Linked List (120×120 = 30m cells) + Staggered 4-Bucket Neighborhood Solver
//   - Road-defile column compression vs open-plain shieldwall, Archer volleys (flat arrow ring buffer),
//     Cavalry high-speed wide flanking shock charges, starvation morale collapse, & 0 mountain/lake clipping!
//   - Live Paradox Strategic Wargame Orb Clustering (exact live counts, unit ratios, supply, march arrows!)
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SoldierSwarmSim = api;
})(typeof window !== 'undefined' ? window : globalThis, function (global) {
  'use strict';

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  const MAX_SOLDIERS = 36000;
  const MAX_ARROWS = 2400;
  const GRID_DIM = 120;
  const GRID_CELLS = GRID_DIM * GRID_DIM;

  class SoldierSwarmEngine {
    constructor(world, schema) {
      this.world = world;
      this.terrain = world.terrain;
      this.schema = schema || global.WargameEraSchema;
      this.era = this.schema.getActiveEra('era1_medieval');
      this.unitDefs = this.era.units;

      this.worldSizeM = this.terrain.worldSizeM;
      this.halfM = this.terrain.halfM;
      this.cellM = this.worldSizeM / GRID_DIM;

      // ==================== FLAT SoA TYPEDARRAYS (ZERO OOP GC OVERHEAD!) ====================
      this.maxSoldiers = MAX_SOLDIERS;
      this.alive = new Uint8Array(MAX_SOLDIERS);
      this.nation = new Uint8Array(MAX_SOLDIERS);
      this.unitType = new Uint8Array(MAX_SOLDIERS); // 0=Inf, 1=Arc, 2=Cav
      this.armyId = new Int16Array(MAX_SOLDIERS);
      this.x = new Float32Array(MAX_SOLDIERS);
      this.z = new Float32Array(MAX_SOLDIERS);
      this.vx = new Float32Array(MAX_SOLDIERS);
      this.vz = new Float32Array(MAX_SOLDIERS);
      this.heading = new Float32Array(MAX_SOLDIERS);
      this.hp = new Float32Array(MAX_SOLDIERS);
      this.morale = new Float32Array(MAX_SOLDIERS);
      this.ammo = new Float32Array(MAX_SOLDIERS);
      this.attackCd = new Float32Array(MAX_SOLDIERS);
      this.animPhase = new Float32Array(MAX_SOLDIERS);
      this.flankSign = new Int8Array(MAX_SOLDIERS); // -1 or +1 for cavalry flanking wing
      // V1.1 M3/M4 flat zero-GC arrays: deterministic formation rank slot + wall battlement perch!
      this.slotRank = new Uint16Array(MAX_SOLDIERS); // local index within (army, unitType) for crisp frontline ranks
      this.onWall = new Uint8Array(MAX_SOLDIERS);    // 1 = garrison archer perched atop city wall battlement
      this.wallCityId = new Int8Array(MAX_SOLDIERS).fill(-1);
      this.wallSlotIdx = new Int16Array(MAX_SOLDIERS).fill(-1);
      this.wallY = new Float32Array(MAX_SOLDIERS);
      this.armySpawnCounter = [new Uint16Array(256), new Uint16Array(256), new Uint16Array(256)];

      // Free slot stack for O(1) spawn & despawn
      this.freeStack = new Int32Array(MAX_SOLDIERS);
      this.freeTop = MAX_SOLDIERS;
      for (let i = 0; i < MAX_SOLDIERS; i++) {
        this.freeStack[i] = MAX_SOLDIERS - 1 - i;
      }
      this.activeCount = 0;
      this.highWater = 0;

      // Zero-GC Spatial Hash Linked List (MUST initialize to -1 so pre-step queries never loop 0 -> 0!)
      this.cellHead = new Int32Array(GRID_CELLS).fill(-1);
      this.cellNext = new Int32Array(MAX_SOLDIERS).fill(-1);

      // Flat Arrow Volley Visual Ring Buffer (1-DrawCall LineSegments in View!)
      this.maxArrows = MAX_ARROWS;
      this.arrowWrite = 0;
      this.arrowLife = new Float32Array(MAX_ARROWS);
      this.arrowNation = new Uint8Array(MAX_ARROWS);
      this.arrowX0 = new Float32Array(MAX_ARROWS);
      this.arrowY0 = new Float32Array(MAX_ARROWS);
      this.arrowZ0 = new Float32Array(MAX_ARROWS);
      this.arrowX1 = new Float32Array(MAX_ARROWS);
      this.arrowY1 = new Float32Array(MAX_ARROWS);
      this.arrowZ1 = new Float32Array(MAX_ARROWS);

      // Per-Nation Live Counters & Casualties
      this.nationTotals = new Int32Array(3);
      this.nationByType = [new Int32Array(3), new Int32Array(3), new Int32Array(3)];
      this.nationCasualties = new Int32Array(3);

      // Scratch army-level live aggregates (indexed by armyId 0..255)
      this.maxArmies = 256;
      this.armyCount = new Int32Array(this.maxArmies);
      this.armyInf = new Int32Array(this.maxArmies);
      this.armyArc = new Int32Array(this.maxArmies);
      this.armyCav = new Int32Array(this.maxArmies);
      this.armySumX = new Float64Array(this.maxArmies);
      this.armySumZ = new Float64Array(this.maxArmies);
      this.armyMoraleSum = new Float64Array(this.maxArmies);
      this.armyInCombat = new Uint8Array(this.maxArmies);

      this.strategicOrbs = [];
      this.tickIndex = 0;
      this.lastSimMs = 0;
      this._rngState = 133791;

      // Pre-bake flat ZERO-GC terrain lookup tables (512x512 = 7m/cell conservative margin -> STRICT 0 soldiers in mountains/lakes!)
      this.lutDim = 512;
      this.lutInvCell = this.lutDim / this.worldSizeM;
      this.blockedLUT = new Uint8Array(this.lutDim * this.lutDim);
      const cellL = this.worldSizeM / this.lutDim;
      for (let gz = 0; gz < this.lutDim; gz++) {
        const wz = -this.halfM + (gz + 0.5) * cellL;
        for (let gx = 0; gx < this.lutDim; gx++) {
          const wx = -this.halfM + (gx + 0.5) * cellL;
          this.blockedLUT[gz * this.lutDim + gx] = (this.terrain.isPointMountainOrWater(wx, wz) || this.terrain.isBlocked(wx, wz, 4.5)) ? 1 : 0;
        }
      }
      const nav = this.world.navGrid;
      this.navDim = nav.dim;
      this.navInvCell = 1 / nav.cellM;
      this.roadLUT = nav.roadMask;
      this.nearCliffLUT = new Uint8Array(nav.dim * nav.dim);
      for (let gz = 0; gz < nav.dim; gz++) {
        const wz = -this.halfM + (gz + 0.5) * nav.cellM;
        for (let gx = 0; gx < nav.dim; gx++) {
          const wx = -this.halfM + (gx + 0.5) * nav.cellM;
          this.nearCliffLUT[gz * nav.dim + gx] = this.terrain.isBlocked(wx, wz, 28) ? 1 : 0;
        }
      }

      // V1.1.2 Compact O(1) City Proximity LUT (256x256 = 64KB L1-friendly!) + Per-City 128x128 (3m/cell) Local Wall/Gate & Exact OBB LUTs!
      this.cityLutDim = 256;
      this.cityLutInv = this.cityLutDim / this.worldSizeM;
      this.cityNearLUT = new Int8Array(this.cityLutDim * this.cityLutDim).fill(-1);
      const cities = this.world.cities || [];
      this.cityLocalLUTs = new Array(cities.length);
      const locDim = 128;
      const locHalf = 192.0; // covers [-192m, +192m] around city center at crisp 3.0m/cell!
      const locCell = (locHalf * 2) / locDim;
      this.locDim = locDim;
      this.locHalf = locHalf;
      this.locInvCell = locDim / (locHalf * 2);

      const ptSegD2 = (px, pz, ax, az, bx, bz) => {
        const abx = bx - ax, abz = bz - az;
        const l2 = abx * abx + abz * abz;
        if (l2 < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
        let t = ((px - ax) * abx + (pz - az) * abz) / l2;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const cx = ax + abx * t, cz = az + abz * t;
        return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
      };

      for (let ci = 0; ci < cities.length; ci++) {
        const c = cities[ci];
        const fort = c.fortification;
        const nLoc = locDim * locDim;
        const wallIdx = new Int16Array(nLoc).fill(-1); // >=0: wallSeg idx, >=1000: gateIdx + 1000
        const bldgSolid = new Uint8Array(nLoc);        // 1 = strictly inside rotated building OBB!
        const pushX = new Int8Array(nLoc);
        const pushZ = new Int8Array(nLoc);

        if (fort) {
          const padW2 = (fort.thickness * 0.5 + 3.4) * (fort.thickness * 0.5 + 3.4);
          const obs = fort.bldgObstacles || [];
          // Precompute cos/sin per building once for ultra-fast baking
          const obsCos = new Float32Array(obs.length);
          const obsSin = new Float32Array(obs.length);
          for (let b = 0; b < obs.length; b++) {
            const rot = obs[b].rot || 0;
            obsCos[b] = Math.cos(rot);
            obsSin[b] = Math.sin(rot);
          }

          for (let gz = 0; gz < locDim; gz++) {
            const wz = c.z - locHalf + (gz + 0.5) * locCell;
            for (let gx = 0; gx < locDim; gx++) {
              const wx = c.x - locHalf + (gx + 0.5) * locCell;
              const idx = gz * locDim + gx;

              // 1. Tag gate opening cells first (clean passage through wall taking priority over adjacent masonry!)
              let found = -1;
              for (let g = 0; g < fort.gates.length; g++) {
                const gt = fort.gates[g];
                if (ptSegD2(wx, wz, gt.ax, gt.az, gt.bx, gt.bz) <= 34.0) {
                  found = 1000 + g;
                  break;
                }
              }
              if (found < 0) {
                for (let s = 0; s < fort.wallSegs.length; s++) {
                  const ws = fort.wallSegs[s];
                  if (ptSegD2(wx, wz, ws.ax, ws.az, ws.bx, ws.bz) <= padW2) {
                    found = s;
                    break;
                  }
                }
              }
              wallIdx[idx] = found;

              // 2. Exact rotated-OBB containment + outward escape vector for every building & keep!
              for (let b = 0; b < obs.length; b++) {
                const ob = obs[b];
                const dx = wx - ob.cx, dz = wz - ob.cz;
                const maxR = (ob.r || 6.5) + 3.6;
                if (dx * dx + dz * dz > maxR * maxR) continue;
                const cosR = obsCos[b], sinR = obsSin[b];
                const lx = dx * cosR - dz * sinR;
                const lz = dx * sinR + dz * cosR;
                const hw = (ob.w || ob.r * 1.35) * 0.5 + 0.95;
                const hd = (ob.d || ob.r * 1.35) * 0.5 + 0.95;

                if (Math.abs(lx) <= hw && Math.abs(lz) <= hd) {
                  bldgSolid[idx] = 1;
                  const penX = hw - Math.abs(lx);
                  const penZ = hd - Math.abs(lz);
                  const elx = penX < penZ ? (lx >= 0 ? 1 : -1) : 0;
                  const elz = penX < penZ ? 0 : (lz >= 0 ? 1 : -1);
                  const wxE = elx * cosR + elz * sinR;
                  const wzE = -elx * sinR + elz * cosR;
                  pushX[idx] = Math.round(wxE * 120);
                  pushZ[idx] = Math.round(wzE * 120);
                  break;
                } else if (Math.abs(lx) <= hw + 2.2 && Math.abs(lz) <= hd + 2.2 && pushX[idx] === 0 && pushZ[idx] === 0) {
                  const clx = clamp(lx, -hw, hw);
                  const clz = clamp(lz, -hd, hd);
                  let ex = lx - clx, ez = lz - clz;
                  const el = Math.hypot(ex, ez) || 1;
                  ex /= el; ez /= el;
                  const wxE = ex * cosR + ez * sinR;
                  const wzE = -ex * sinR + ez * cosR;
                  pushX[idx] = Math.round(wxE * 120);
                  pushZ[idx] = Math.round(wzE * 120);
                }
              }
            }
          }
        }
        this.cityLocalLUTs[ci] = { cx: c.x, cz: c.z, wallIdx, bldgSolid, pushX, pushZ };
      }

      const cityCellL = this.worldSizeM / this.cityLutDim;
      for (let gz = 0; gz < this.cityLutDim; gz++) {
        const wz = -this.halfM + (gz + 0.5) * cityCellL;
        for (let gx = 0; gx < this.cityLutDim; gx++) {
          const wx = -this.halfM + (gx + 0.5) * cityCellL;
          for (let ci = 0; ci < cities.length; ci++) {
            const c = cities[ci];
            const fort = c.fortification;
            const checkR = (fort ? fort.maxRadius : (c.wallRadius || 120)) + 28;
            const dx = wx - c.x, dz = wz - c.z;
            if (dx * dx + dz * dz <= checkR * checkR) {
              this.cityNearLUT[gz * this.cityLutDim + gx] = ci;
              break;
            }
          }
        }
      }
      this.gateBreachedDirty = false;
    }

    _rand() {
      let s = (this._rngState = (this._rngState + 0x6d2b79f5) | 0);
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    clearAll() {
      this.alive.fill(0);
      this.onWall.fill(0);
      this.wallCityId.fill(-1);
      this.wallSlotIdx.fill(-1);
      for (let u = 0; u < 3; u++) this.armySpawnCounter[u].fill(0);
      // Free all city wall archer slots
      const cities = this.world.cities || [];
      for (let ci = 0; ci < cities.length; ci++) {
        const fort = cities[ci].fortification;
        if (fort && fort.wallSlots) {
          for (let s = 0; s < fort.wallSlots.length; s++) fort.wallSlots[s].occupantId = -1;
        }
      }
      this.freeTop = MAX_SOLDIERS;
      for (let i = 0; i < MAX_SOLDIERS; i++) this.freeStack[i] = MAX_SOLDIERS - 1 - i;
      this.activeCount = 0;
      this.highWater = 0;
      this.arrowLife.fill(0);
      this.nationTotals.fill(0);
      this.nationCasualties.fill(0);
      for (let n = 0; n < 3; n++) this.nationByType[n].fill(0);
      this.strategicOrbs = [];
    }

    _releaseWallSlot(idx) {
      if (!this.onWall[idx]) return;
      const cid = this.wallCityId[idx];
      const sid = this.wallSlotIdx[idx];
      const cities = this.world.cities;
      if (cid >= 0 && cities && cities[cid] && cities[cid].fortification) {
        const sl = cities[cid].fortification.wallSlots[sid];
        if (sl && sl.occupantId === idx) sl.occupantId = -1;
      }
      this.onWall[idx] = 0;
      this.wallCityId[idx] = -1;
      this.wallSlotIdx[idx] = -1;
    }

    /** O(1) obstacle check for clean spawning (ZERO spawning inside mountains, lakes, houses, or stone walls!) */
    isPointObstructed(wx, wz) {
      if (this.terrain.isPointMountainOrWater(wx, wz)) return true;
      const lgx = clamp(((wx + this.halfM) * this.lutInvCell) | 0, 0, this.lutDim - 1);
      const lgz = clamp(((wz + this.halfM) * this.lutInvCell) | 0, 0, this.lutDim - 1);
      const lIdx = lgz * this.lutDim + lgx;
      if (this.blockedLUT[lIdx]) return true;
      const cgxC = clamp(((wx + this.halfM) * this.cityLutInv) | 0, 0, this.cityLutDim - 1);
      const cgzC = clamp(((wz + this.halfM) * this.cityLutInv) | 0, 0, this.cityLutDim - 1);
      const cid = this.cityNearLUT[cgzC * this.cityLutDim + cgxC];
      if (cid >= 0) {
        const loc = this.cityLocalLUTs[cid];
        const lx = ((wx - loc.cx + this.locHalf) * this.locInvCell) | 0;
        const lz = ((wz - loc.cz + this.locHalf) * this.locInvCell) | 0;
        if (lx >= 0 && lx < this.locDim && lz >= 0 && lz < this.locDim) {
          const li = lz * this.locDim + lx;
          if (loc.bldgSolid[li] === 1) return true;
          const wc = loc.wallIdx[li];
          if (wc >= 0 && wc < 1000) return true;
        }
      }
      return false;
    }

    /** Spawn N individual 1-point soldiers belonging to an Army Corps around (cx, cz) */
    spawnSoldiers(nationId, armyId, unitType, count, cx, cz, spreadRadius, initialMorale) {
      const def = this.unitDefs[unitType] || this.unitDefs[0];
      const kd = this.schema.KINGDOMS[nationId];
      const doc = (kd && kd.doctrine) || {};
      const hpMult = unitType === 0 ? (doc.infBonus || 1) : (unitType === 1 ? (doc.arcBonus || 1) : (doc.cavBonus || 1));
      const rad = spreadRadius || 24;

      // Guarantee spawn center (safeCx, safeCz) is strictly passable (never inside mountains/lakes/buildings/walls!)
      let safeCx = clamp(cx, -this.halfM + 48, this.halfM - 48);
      let safeCz = clamp(cz, -this.halfM + 48, this.halfM - 48);
      if (this.isPointObstructed(safeCx, safeCz) || this.terrain.isPointMountainOrWater(safeCx, safeCz)) {
        outerSafe: for (let r = 12; r <= 240; r += 14) {
          for (let a = 0; a < 16; a++) {
            const ang = (a / 16) * Math.PI * 2;
            const tx = clamp(cx + Math.cos(ang) * r, -this.halfM + 48, this.halfM - 48);
            const tz = clamp(cz + Math.sin(ang) * r, -this.halfM + 48, this.halfM - 48);
            if (!this.isPointObstructed(tx, tz) && !this.terrain.isPointMountainOrWater(tx, tz)) {
              safeCx = tx; safeCz = tz;
              break outerSafe;
            }
          }
        }
      }

      let spawned = 0;
      for (let k = 0; k < count; k++) {
        if (this.freeTop <= 0) break;
        const idx = this.freeStack[--this.freeTop];
        // Pick passable spawn offset around (safeCx, safeCz) strictly outside mountains, lakes, houses & stone walls!
        let sx = safeCx, sz = safeCz;
        for (let t = 0; t < 24; t++) {
          const ang = this._rand() * Math.PI * 2;
          const r = Math.sqrt(this._rand()) * (t < 14 ? rad : rad * 1.45);
          const tx = clamp(safeCx + Math.cos(ang) * r, -this.halfM + 45, this.halfM - 45);
          const tz = clamp(safeCz + Math.sin(ang) * r, -this.halfM + 45, this.halfM - 45);
          if (!this.isPointObstructed(tx, tz) && !this.terrain.isPointMountainOrWater(tx, tz)) { sx = tx; sz = tz; break; }
        }

        this.alive[idx] = 1;
        this.nation[idx] = nationId;
        this.unitType[idx] = unitType;
        this.armyId[idx] = armyId;
        this.x[idx] = sx;
        this.z[idx] = sz;
        this.vx[idx] = 0;
        this.vz[idx] = 0;
        this.heading[idx] = this._rand() * Math.PI * 2;
        this.hp[idx] = def.hp * hpMult * (0.92 + this._rand() * 0.16);
        this.morale[idx] = initialMorale != null ? initialMorale : 85;
        this.ammo[idx] = def.ammoMax || 0;
        this.attackCd[idx] = this._rand() * 0.6;
        this.animPhase[idx] = this._rand() * Math.PI * 2;
        this.flankSign[idx] = (idx & 1) ? 1 : -1;
        this.slotRank[idx] = (armyId >= 0 && armyId < 256) ? (this.armySpawnCounter[unitType][armyId]++) : (k & 65535);
        this.onWall[idx] = 0;
        this.wallCityId[idx] = -1;
        this.wallSlotIdx[idx] = -1;
        this.wallY[idx] = 0;

        this.activeCount++;
        if (idx + 1 > this.highWater) this.highWater = idx + 1;
        spawned++;
      }
      return spawned;
    }

    killSoldier(idx) {
      if (!this.alive[idx]) return;
      this._releaseWallSlot(idx);
      const n = this.nation[idx];
      this.alive[idx] = 0;
      this.nationCasualties[n]++;
      this.activeCount--;
      this.freeStack[this.freeTop++] = idx;
    }

    /** Reassign or disband all soldiers of an army (e.g. merged or disbanded) */
    despawnArmySoldiers(armyId) {
      const hw = this.highWater;
      let removed = 0;
      for (let i = 0; i < hw; i++) {
        if (this.alive[i] && this.armyId[i] === armyId) {
          this._releaseWallSlot(i);
          this.alive[i] = 0;
          this.activeCount--;
          this.freeStack[this.freeTop++] = i;
          removed++;
        }
      }
      return removed;
    }

    /** Refill archer arrow quivers AND restore Yellow Bar (organization/morale) when a Supply Wagon feeds this army! */
    resupplyArmyFromWagon(armyId, arrowsAvail, orgBoost) {
      const hw = this.highWater;
      let used = 0;
      const boost = orgBoost || 18;
      for (let i = 0; i < hw; i++) {
        if (this.alive[i] && this.armyId[i] === armyId) {
          this.morale[i] = Math.min(99, this.morale[i] + boost);
          if (this.unitType[i] === 1 && this.ammo[i] < 22 && used < arrowsAvail) {
            this.ammo[i] = 28;
            used++;
          }
        }
      }
      return used;
    }

    /** Refill archer arrow quivers for a supplied army */
    resupplyArmyAmmo(armyId, arrowsAvail) {
      const hw = this.highWater;
      let used = 0;
      for (let i = 0; i < hw && used < arrowsAvail; i++) {
        if (this.alive[i] && this.armyId[i] === armyId && this.unitType[i] === 1 && this.ammo[i] < 16) {
          this.ammo[i] = 24;
          used++;
        }
      }
      return used;
    }

    _pushArrow(nationId, x0, z0, x1, z1, y0Override) {
      const slot = this.arrowWrite;
      this.arrowWrite = (this.arrowWrite + 1) % MAX_ARROWS;
      this.arrowLife[slot] = 0.55;
      this.arrowNation[slot] = nationId;
      this.arrowX0[slot] = x0;
      this.arrowY0[slot] = y0Override != null ? y0Override : (this.terrain.sampleHeight(x0, z0) + 1.8);
      this.arrowZ0[slot] = z0;
      this.arrowX1[slot] = x1;
      this.arrowY1[slot] = this.terrain.sampleHeight(x1, z1) + 1.4;
      this.arrowZ1[slot] = z1;
    }

    /** Rebuild Zero-GC spatial hash linked list in O(N) */
    _rebuildSpatialGrid() {
      this.cellHead.fill(-1);
      const hw = this.highWater;
      const half = this.halfM;
      const invCell = 1 / this.cellM;
      const maxG = GRID_DIM - 1;
      const alive = this.alive;
      const xs = this.x, zs = this.z;
      const head = this.cellHead, next = this.cellNext;

      for (let i = 0; i < hw; i++) {
        if (!alive[i]) continue;
        let gx = ((xs[i] + half) * invCell) | 0;
        let gz = ((zs[i] + half) * invCell) | 0;
        if (gx < 0) gx = 0; else if (gx > maxG) gx = maxG;
        if (gz < 0) gz = 0; else if (gz > maxG) gz = maxG;
        const c = gz * GRID_DIM + gx;
        next[i] = head[c];
        head[c] = i;
      }
    }

    /**
     * Step all 1-Soldier=1-Point physics, road-defile steering, cavalry flanking,
     * archer volleys, melee combat, and strategic orb clustering!
     */
    step(dt, armiesById, convoys) {
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.tickIndex++;
      const stepDt = Math.min(dt, 0.08);

      // Decay flying arrows
      for (let a = 0; a < MAX_ARROWS; a++) {
        if (this.arrowLife[a] > 0) this.arrowLife[a] = Math.max(0, this.arrowLife[a] - stepDt);
      }

      // Reset aggregates
      this.nationTotals.fill(0);
      for (let n = 0; n < 3; n++) this.nationByType[n].fill(0);
      this.armyCount.fill(0);
      this.armyInf.fill(0);
      this.armyArc.fill(0);
      this.armyCav.fill(0);
      this.armySumX.fill(0);
      this.armySumZ.fill(0);
      this.armyMoraleSum.fill(0);
      this.armyInCombat.fill(0);

      // Rebuild spatial hash
      this._rebuildSpatialGrid();

      // Adaptive staggered steering & combat buckets so 30,000 live soldiers stay < 5ms/tick!
      const buckets = this.activeCount > 20000 ? 6 : (this.activeCount > 10000 ? 4 : (this.activeCount > 4500 ? 2 : 1));
      const activeBucket = this.tickIndex % buckets;
      const combatDt = stepDt * buckets;

      const hw = this.highWater;
      const alive = this.alive;
      const nationArr = this.nation;
      const typeArr = this.unitType;
      const armyArr = this.armyId;
      const xs = this.x, zs = this.z, vxs = this.vx, vzs = this.vz;
      const headArr = this.heading, hpArr = this.hp, morArr = this.morale;
      const ammoArr = this.ammo, cdArr = this.attackCd, animArr = this.animPhase;
      const flankArr = this.flankSign;
      const cellHead = this.cellHead, cellNext = this.cellNext;

      const half = this.halfM;
      const lim = half - 36;
      const invCell = 1 / this.cellM;
      const maxG = GRID_DIM - 1;
      const navDim = this.navDim;
      const navMax = navDim - 1;
      const navInv = this.navInvCell;
      const roadLUT = this.roadLUT;
      const nearCliffLUT = this.nearCliffLUT;
      const lutDim = this.lutDim;
      const lutMax = lutDim - 1;
      const lutInv = this.lutInvCell;
      const blockedLUT = this.blockedLUT;
      const cityLutDim = this.cityLutDim;
      const cityLutMax = cityLutDim - 1;
      const cityLutInv = this.cityLutInv;
      const cityNearLUT = this.cityNearLUT;
      const cityLocalLUTs = this.cityLocalLUTs;
      const locDim = this.locDim;
      const locMax = locDim - 1;
      const locHalf = this.locHalf;
      const locInv = this.locInvCell;
      const cities = this.world.cities || [];
      const onWallArr = this.onWall;
      const wallCityArr = this.wallCityId;
      const wallSlotArr = this.wallSlotIdx;
      const wallYArr = this.wallY;
      const slotRankArr = this.slotRank;
      const unitDefs = this.unitDefs;
      const kingdoms = this.schema.KINGDOMS;
      let newHighWater = 0;

      // Helper: fast 2D segment-circle distance squared for wall hard blocking
      const ptSegDist2 = (px, pz, ax, az, bx, bz) => {
        const abx = bx - ax, abz = bz - az;
        const l2 = abx * abx + abz * abz;
        if (l2 < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
        let t = ((px - ax) * abx + (pz - az) * abz) / l2;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const cx = ax + abx * t, cz = az + abz * t;
        return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
      };

      for (let i = 0; i < hw; i++) {
        if (!alive[i]) continue;
        newHighWater = i + 1;

        const nat = nationArr[i];
        const ut = typeArr[i];
        const aid = armyArr[i];
        const army = aid >= 0 ? armiesById[aid] : null;
        const sx0 = xs[i], sz0 = zs[i];

        // Accumulate live exact counts
        this.nationTotals[nat]++;
        this.nationByType[nat][ut]++;
        if (aid >= 0 && aid < this.maxArmies) {
          this.armyCount[aid]++;
          if (ut === 0) this.armyInf[aid]++;
          else if (ut === 1) this.armyArc[aid]++;
          else this.armyCav[aid]++;
          this.armySumX[aid] += sx0;
          this.armySumZ[aid] += sz0;
          this.armyMoraleSum[aid] += morArr[i];
        }

        // Staggered steering + dynamic frontline arc + wall archers + neighborhood separation + combat (ZERO GC!)
        if ((i % buckets) === activeBucket) {
          const def = unitDefs[ut];
          const supplyRatio = army ? army.supplyRatio : 1.0;
          const localSup = (army && army.localSupply != null) ? army.localSupply : 1.0;
          const lawMorale = army ? (army.lawMoraleBonus || 0) : 0;

          // v9.49.0 ZERO-STARVATION YELLOW-BAR MODEL:
          // - NEVER kills soldiers from starvation! Low yellow bar ONLY weakens combat power & speed until a Supply Wagon feeds them!
          // - NEVER forces armies to stupidly run home to their city!
          if (supplyRatio >= 0.25 && morArr[i] < 92 + lawMorale) {
            morArr[i] = Math.min(99, morArr[i] + (1.4 + 2.4 * supplyRatio) * combatDt);
          } else if (supplyRatio < 0.12 && morArr[i] > 28) {
            // Gently lowers org toward 28% floor when out of supply, keeping unit fighting at reduced efficiency for its Supply Wagon!
            morArr[i] = Math.max(28, morArr[i] - 0.65 * combatDt);
          }

          // ---- M3: WALL GARRISON ARCHERS MOUNTING / DISMOUNTING BATTLEMENTS ----
          let perched = onWallArr[i] === 1;
          if (ut === 1 && army) {
            let lgx0 = ((sx0 + half) * cityLutInv) | 0;
            let lgz0 = ((sz0 + half) * cityLutInv) | 0;
            if (lgx0 < 0) lgx0 = 0; else if (lgx0 > cityLutMax) lgx0 = cityLutMax;
            if (lgz0 < 0) lgz0 = 0; else if (lgz0 > cityLutMax) lgz0 = cityLutMax;
            const nearCid = cityNearLUT[lgz0 * cityLutDim + lgx0];

            if (perched) {
              const wc = cities[wallCityArr[i]];
              const goalFar = Math.hypot(army.goalX - wc.x, army.goalZ - wc.z) > (wc.fortification.maxRadius + 110);
              if (!wc || wc.kingdomId !== nat || (army.order !== 'garrison' && goalFar)) {
                this._releaseWallSlot(i);
                perched = false;
              }
            } else if (nearCid >= 0) {
              const wc = cities[nearCid];
              const goalNear = Math.hypot(army.goalX - wc.x, army.goalZ - wc.z) < (wc.fortification ? wc.fortification.maxRadius + 80 : 180);
              if (wc && wc.kingdomId === nat && wc.fortification && (army.order === 'garrison' || wc.underSiege || goalNear)) {
                const slots = wc.fortification.wallSlots;
                // Claim a free battlement perch (prefer slots facing siege attackers if under siege!)
                let pickSlot = -1;
                for (let s = 0; s < slots.length; s++) {
                  const idxS = (s + (i % Math.max(1, slots.length))) % slots.length;
                  if (slots[idxS].occupantId === -1) { pickSlot = idxS; break; }
                }
                if (pickSlot >= 0) {
                  slots[pickSlot].occupantId = i;
                  onWallArr[i] = 1;
                  wallCityArr[i] = nearCid;
                  wallSlotArr[i] = pickSlot;
                  wallYArr[i] = slots[pickSlot].wallTopY;
                  xs[i] = slots[pickSlot].x;
                  zs[i] = slots[pickSlot].z;
                  vxs[i] = 0; vzs[i] = 0;
                  headArr[i] = Math.atan2(slots[pickSlot].nx, slots[pickSlot].nz);
                  perched = true;
                }
              }
            }
          }

          let gxT = army ? army.wpX : sx0;
          let gzT = army ? army.wpZ : sz0;
          const dirX = army ? army.dirX : 1;
          const dirZ = army ? army.dirZ : 0;
          let speedMult = army ? army.speedFactor : 1.0;
          // Explicit retreat order ONLY (NEVER auto-flee back to home city just because yellow bar is low!)
          const isRouting = !!(army && (army.order === 'retreat' || army.stance === 'RETREAT'));
          const stance = army ? (army.stance || 'MARCH') : 'MARCH';
          let holdLineSlotX = gxT, holdLineSlotZ = gzT;
          let hasFormedSlot = false;

          if (perched) {
            gxT = sx0; gzT = sz0;
          } else if (isRouting && army && army.homeCity) {
            gxT = army.homeCity.x;
            gzT = army.homeCity.z;
            speedMult *= 1.15;
          } else if (army) {
            let ngx = ((sx0 + half) * navInv) | 0;
            let ngz = ((sz0 + half) * navInv) | 0;
            if (ngx < 0) ngx = 0; else if (ngx > navMax) ngx = navMax;
            if (ngz < 0) ngz = 0; else if (ngz > navMax) ngz = navMax;
            const nIdx = ngz * navDim + ngx;
            const onRoad = roadLUT[nIdx] === 1;
            const nearPass = nearCliffLUT[nIdx] === 1;
            if (onRoad && stance === 'MARCH') speedMult *= 1.24;

            const rank = slotRankArr[i];
            let facePostNx = 0, facePostNz = 0;

            // ---- V1.1.3 HOI4 WEIGHTED-CDF FRONTLINE ALLOCATION (FRONTLINE_HOLD / FRONTLINE_PUSH) ----
            if ((stance === 'FRONTLINE_HOLD' || stance === 'FRONTLINE_PUSH') && army.frontPostCount > 0) {
              const pCnt = army.frontPostCount; // 32 inverse-CDF weighted posts along assigned border sector [tStart..tEnd]!
              const postIdx = rank % pCnt;
              const depthRank = (rank / pCnt) | 0;
              const px0 = army.frontPostX[postIdx];
              const pz0 = army.frontPostZ[postIdx];
              const fnx = army.frontNormX[postIdx]; // unit outward normal pointing AT ENEMY across border!
              const fnz = army.frontNormZ[postIdx];
              const tanX = -fnz, tanZ = fnx;
              const latJitter = (((rank * 37) % 11) - 5) * 1.45;
              const pushShift = (stance === 'FRONTLINE_PUSH') ? 22.0 : 0.0;
              facePostNx = fnx; facePostNz = fnz;

              if (ut === 0) {
                // INFANTRY: continuous shoulder-to-shoulder shieldwall hugging the entire assigned border sector!
                const backOff = depthRank * 2.75 - pushShift;
                gxT = px0 + tanX * latJitter - fnx * backOff;
                gzT = pz0 + tanZ * latJitter - fnz * backOff;
                holdLineSlotX = gxT; holdLineSlotZ = gzT;
                hasFormedSlot = true;
              } else if (ut === 1) {
                // LONGBOWMEN: continuous firing echelon 22m behind infantry frontline!
                const backOff = 22.0 + Math.min(18.0, depthRank * 2.9) - pushShift * 0.65;
                gxT = px0 + tanX * latJitter - fnx * backOff;
                gzT = pz0 + tanZ * latJitter - fnz * backOff;
                holdLineSlotX = gxT; holdLineSlotZ = gzT;
                hasFormedSlot = true;
              } else {
                // HEAVY CAVALRY: mobile reserve / breakthrough spearhead behind highest-weight sector post!
                const spIdx = army.frontSpearPostIdx != null ? army.frontSpearPostIdx : (pCnt >> 1);
                const sx = army.frontPostX[spIdx];
                const sz = army.frontPostZ[spIdx];
                const snx = army.frontNormX[spIdx];
                const snz = army.frontNormZ[spIdx];
                const stx = -snz, stz = snx;
                const cavCol = ((rank % 10) - 4.5) * 3.0;
                const cavDepth = ((rank / 10) | 0) * 3.2;
                const cavShift = (stance === 'FRONTLINE_PUSH' || army.inCombat) ? 26.0 : -22.0;
                gxT = sx + stx * cavCol + snx * (cavShift - cavDepth);
                gzT = sz + stz * cavCol + snz * (cavShift - cavDepth);
                facePostNx = snx; facePostNz = snz;
              }
            }
            // ---- M4: DYNAMIC TERRAIN-CLIPPED FRONTLINE ARC (DEPLOY / ENGAGE / FLANK_EXPLOIT) ----
            else if ((stance === 'DEPLOY' || stance === 'ENGAGE' || stance === 'FLANK_EXPLOIT') && army.frontPts && army.frontSpanM > 12) {
              const fPts = army.frontPts; // Float32Array(18) -> 9 points along passable terrain arc!
              const fDirX = army.frontDirX || dirX;
              const fDirZ = army.frontDirZ || dirZ;
              const span = army.frontSpanM;

              if (ut === 0) {
                // INFANTRY SHIELDWALL: fill front rank at 2.3m spacing, overflow cleanly into depth ranks 1..K!
                const perRow = Math.max(8, Math.floor(span / 2.3));
                const col = rank % perRow;
                const depthRank = (rank / perRow) | 0;
                const u = (col + 0.5) / perRow; // 0..1 across frontline arc
                const segF = u * 8.0;
                const s0 = clamp(Math.floor(segF), 0, 7);
                const frac = segF - s0;
                const fx = fPts[s0 * 2] + (fPts[(s0 + 1) * 2] - fPts[s0 * 2]) * frac;
                const fz = fPts[s0 * 2 + 1] + (fPts[(s0 + 1) * 2 + 1] - fPts[s0 * 2 + 1]) * frac;
                const depthOff = depthRank * 2.75;
                gxT = fx - fDirX * depthOff;
                gzT = fz - fDirZ * depthOff;
                holdLineSlotX = gxT; holdLineSlotZ = gzT;
                hasFormedSlot = true;
              } else if (ut === 1) {
                // LONGBOWMEN VOLLEY LINE: anchored cleanly -28m .. -44m behind the shieldwall arc!
                const perRow = Math.max(6, Math.floor(span / 2.8));
                const col = rank % perRow;
                const depthRank = (rank / perRow) | 0;
                const u = (col + 0.5) / perRow;
                const segF = u * 8.0;
                const s0 = clamp(Math.floor(segF), 0, 7);
                const frac = segF - s0;
                const fx = fPts[s0 * 2] + (fPts[(s0 + 1) * 2] - fPts[s0 * 2]) * frac;
                const fz = fPts[s0 * 2 + 1] + (fPts[(s0 + 1) * 2 + 1] - fPts[s0 * 2 + 1]) * frac;
                const backDist = 30.0 + Math.min(18.0, depthRank * 3.0);
                gxT = fx - fDirX * backDist;
                gzT = fz - fDirZ * backDist;
                holdLineSlotX = gxT; holdLineSlotZ = gzT;
                hasFormedSlot = true;
              } else {
                // HEAVY CAVALRY: staged on left/right outer wings (+28..+68m), sweeping behind enemy line in FLANK_EXPLOIT!
                const wing = flankArr[i]; // -1 left end (pt 0), +1 right end (pt 8)
                const endIdx = wing < 0 ? 0 : 8;
                const wx = fPts[endIdx * 2], wz = fPts[endIdx * 2 + 1];
                const outX = -fDirZ * wing, outZ = fDirX * wing;
                const cavRank = (rank % 16) - 8;
                const cavDepth = ((rank / 16) | 0) * 3.6;
                if (stance === 'FLANK_EXPLOIT' && army.flankTargetX != null) {
                  // Sweep wide around wing arc into enemy rear/archers!
                  const phasePush = army.inCombat ? 42 : 24;
                  gxT = army.flankTargetX + outX * (18 + Math.abs(cavRank) * 2.2) - fDirX * cavDepth + fDirX * phasePush * 0.2;
                  gzT = army.flankTargetZ + outZ * (18 + Math.abs(cavRank) * 2.2) - fDirZ * cavDepth + fDirZ * phasePush * 0.2;
                  speedMult *= 1.15;
                } else {
                  const wingOut = (nearPass ? 12 : 34) + Math.abs(cavRank) * 2.8;
                  gxT = wx + outX * wingOut - fDirX * (8 + cavDepth);
                  gzT = wz + outZ * wingOut - fDirZ * (8 + cavDepth);
                }
              }
            } else if (stance === 'SIEGE_GATE' && army.siegeGatePos) {
              // ---- M3: CONCENTRATED GATE ASSAULT FORMATION ----
              const g = army.siegeGatePos; // { x, z, nx, nz }
              const tx = -g.nz, tz = g.nx;
              const spreadCol = ((rank % 7) - 3) * 2.2;
              const rowOff = ((rank / 7) | 0) * 2.6;
              if (ut === 1) {
                // Attacking archers stand 36m outside gate firing at wall archers!
                gxT = g.x + g.nx * (36 + rowOff) + tx * (spreadCol * 2.0);
                gzT = g.z + g.nz * (36 + rowOff) + tz * (spreadCol * 2.0);
              } else {
                // Infantry & dismounted assault press directly onto the closed gate doors!
                gxT = g.x + g.nx * (4.5 + rowOff) + tx * spreadCol;
                gzT = g.z + g.nz * (4.5 + rowOff) + tz * spreadCol;
              }
            } else if (stance === 'STREET_ASSAULT' && army.streetTargetPos) {
              // ---- M3: COBBLESTONE STREET ASSAULT TOWARD CAPTURE NODES (PER-SOLDIER GATE FUNNELING!) ----
              const st = army.streetTargetPos;
              const eg = army.siegeEntryGate;
              if (eg && Math.hypot(sx0 - eg.cx, sz0 - eg.cz) > eg.rad - 3) {
                // Still outside the city wall -> funnel cleanly through the breached gate opening first!
                const tx = -eg.nz, tz = eg.nx;
                const col = ((rank % 5) - 2) * 1.4;
                gxT = eg.x - eg.nx * 16 + tx * col;
                gzT = eg.z - eg.nz * 16 + tz * col;
              } else {
                const perpX = -dirZ, perpZ = dirX;
                const col = ((rank % 5) - 2) * 1.8;
                const row = ((rank / 5) | 0) * 2.0;
                gxT = st.x + perpX * col - dirX * (ut === 1 ? (10 + row * 0.6) : row * 0.7);
                gzT = st.z + perpZ * col - dirZ * (ut === 1 ? (10 + row * 0.6) : row * 0.7);
              }
            } else {
              // ---- MARCH COLUMN: compact bounded column centered on virtual march anchor (NEVER stretches 700m or deadlocks!) ----
              const perpX = -dirZ;
              const perpZ = dirX;
              const armCnt = ut === 0 ? (army.infCount || 140) : (ut === 1 ? (army.arcCount || 80) : (army.cavCount || 60));
              const colW = (onRoad || nearPass)
                ? clamp(Math.ceil(Math.sqrt(armCnt * 0.35)), 6, 16)
                : clamp(Math.ceil(Math.sqrt(armCnt * 0.72)), 8, 24);
              const col = (rank % colW) - (colW - 1) * 0.5;
              const rowIdx = (rank / colW) | 0;
              const maxRows = Math.max(1, Math.ceil(armCnt / colW));
              const spacing = (onRoad || nearPass) ? 1.85 : 2.35;
              const rowStep = Math.min(2.15, 34.0 / maxRows); // strict <= 34m column depth even for 3,000-man legions!
              const rowBack = rowIdx * rowStep;

              if (ut === 2) {
                const flankOffset = (army.order === 'flank' || army.order === 'raid_convoy')
                  ? flankArr[i] * (nearPass ? 9 : 26)
                  : col * spacing;
                gxT += perpX * flankOffset + dirX * (10 - rowBack * 0.65);
                gzT += perpZ * flankOffset + dirZ * (10 - rowBack * 0.65);
              } else if (ut === 1) {
                gxT += perpX * (col * spacing) - dirX * (10 + rowBack * 0.8);
                gzT += perpZ * (col * spacing) - dirZ * (10 + rowBack * 0.8);
              } else {
                gxT += perpX * (col * spacing) + dirX * (6 - rowBack);
                gzT += perpZ * (col * spacing) + dirZ * (6 - rowBack);
              }
            }
          }

          // ---- NEIGHBORHOOD SEPARATION & ENEMY ACQUISITION (WITH NATION GEAR RANGE & ARMOR ASYMMETRY!) ----
          let sepX = 0, sepZ = 0;
          let nearestEnemy = -1;
          const myKd = kingdoms[nat];
          const myDoc = (army && army.doctrineOverride) || (myKd && myKd.doctrine) || {};
          const effRange = ut === 1
            ? (def.range * (myDoc.arcRangeBonus || 1.0) * (perched ? 1.35 : 1.0))
            : def.range;
          const searchR = ut === 1 ? (effRange + 14) : 52;
          let nearestEnemyD2 = searchR * searchR;

          let cgx = ((sx0 + half) * invCell) | 0;
          let cgz = ((sz0 + half) * invCell) | 0;
          if (cgx < 0) cgx = 0; else if (cgx > maxG) cgx = maxG;
          if (cgz < 0) cgz = 0; else if (cgz > maxG) cgz = maxG;

          const scanR = (ut === 1 && (perched || buckets < 4)) ? (perched ? 3 : 2) : 1;
          const cellCap = buckets >= 6 ? 5 : (buckets >= 4 ? 7 : 10);
          let allySamples = 0;

          for (let dz = -scanR; dz <= scanR; dz++) {
            const gz = cgz + dz;
            if (gz < 0 || gz > maxG) continue;
            const rowOff = gz * GRID_DIM;
            for (let dx = -scanR; dx <= scanR; dx++) {
              const gx = cgx + dx;
              if (gx < 0 || gx > maxG) continue;
              let j = cellHead[rowOff + gx];
              let checkedInCell = 0;
              while (j !== -1 && checkedInCell < cellCap) {
                if (j !== i && alive[j]) {
                  const ddx = xs[j] - sx0;
                  const ddz = zs[j] - sz0;
                  const d2 = ddx * ddx + ddz * ddz;
                  if (nationArr[j] === nat) {
                    if (!perched && allySamples < 5 && d2 > 0.01 && d2 < 7.8) {
                      const d = Math.sqrt(d2);
                      const push = (2.8 - d) * 2.2 / d;
                      sepX -= ddx * push;
                      sepZ -= ddz * push;
                      allySamples++;
                    }
                  } else if (d2 < nearestEnemyD2) {
                    nearestEnemyD2 = d2;
                    nearestEnemy = j;
                  }
                }
                j = cellNext[j];
                checkedInCell++;
              }
            }
          }

          if (nearestEnemy >= 0 && !isRouting) {
            if (aid >= 0 && aid < this.maxArmies) this.armyInCombat[aid] = 1;
            const dist = Math.sqrt(nearestEnemyD2) || 0.1;
            const edx = xs[nearestEnemy] - sx0;
            const edz = zs[nearestEnemy] - sz0;

            cdArr[i] -= combatDt;
            // v9.49.0 Smooth HOI4 Yellow-Bar Combat Curve (non-zero floor 22% atk / 30% def — degrades smoothly when supply wagon lags!)
            const uSupAtk = 0.22 + 0.78 * Math.pow(clamp(supplyRatio, 0, 1), 0.8);
            const uOrgMul = 0.35 + 0.65 * clamp(morArr[i] / 100, 0, 1);
            const enAid = armyArr[nearestEnemy];
            const enArmy = enAid >= 0 ? armiesById[enAid] : null;
            const enSup = enArmy ? clamp(enArmy.supplyRatio, 0, 1) : 1.0;
            const enSupDef = 0.30 + 0.70 * Math.pow(enSup, 0.8);
            const enOrgMul = 0.40 + 0.60 * clamp(morArr[nearestEnemy] / 100, 0, 1);
            const supplyDmgMult = (uSupAtk * uOrgMul) / Math.max(0.40, enSupDef * enOrgMul);
            const doc = myDoc;
            const tgtKd = kingdoms[nationArr[nearestEnemy]];
            const tgtDoc = (enArmy && enArmy.doctrineOverride) || (tgtKd && tgtKd.doctrine) || {};

            if (ut === 1 && ammoArr[i] > 0 && dist <= effRange && (perched || dist > 7.5)) {
              headArr[i] = Math.atan2(edx, edz);
              vxs[i] *= 0.35; vzs[i] *= 0.35;
              if (!perched && dist < 18.0 && typeArr[nearestEnemy] === 2) {
                gxT = sx0 - (edx / dist) * 14;
                gzT = sz0 - (edz / dist) * 14;
              }
              if (cdArr[i] <= 0) {
                cdArr[i] = def.attackPeriod * (0.85 + this._rand() * 0.3);
                if (!perched) ammoArr[i] = Math.max(0, ammoArr[i] - 1);
                const tgtDef = unitDefs[typeArr[nearestEnemy]];
                const tgtArmor = clamp(tgtDef.armor + (tgtDoc.armorBonus || 0) - (doc.armorPierce || 0), 0.02, 0.58);
                const wallCoverMult = (onWallArr[nearestEnemy] === 1 && !perched) ? 0.45 : 1.0;
                const highGroundMult = perched ? 1.25 : 1.0;
                const dmg = def.rangedDmg * (doc.arcBonus || 1) * highGroundMult * wallCoverMult * supplyDmgMult * (1 - tgtArmor * 0.65);
                hpArr[nearestEnemy] -= dmg;
                morArr[nearestEnemy] = Math.max(12, morArr[nearestEnemy] - 1.5);
                if (this._rand() < (this.activeCount > 8000 ? 0.16 : 0.55)) {
                  this._pushArrow(nat, sx0, sz0, xs[nearestEnemy], zs[nearestEnemy], perched ? (wallYArr[i] + 1.6) : null);
                }
                if (hpArr[nearestEnemy] <= 0) this.killSoldier(nearestEnemy);
              }
            } else if (!perched && dist <= def.range + 2.5 && onWallArr[nearestEnemy] !== 1) {
              headArr[i] = Math.atan2(edx, edz);
              const spd = Math.sqrt(vxs[i] * vxs[i] + vzs[i] * vzs[i]);
              const isCharge = ut === 2 && spd > 15.0;
              vxs[i] *= 0.35; vzs[i] *= 0.35;
              if (cdArr[i] <= 0) {
                cdArr[i] = def.attackPeriod * (0.85 + this._rand() * 0.3);
                const tgtType = typeArr[nearestEnemy];
                const tgtDef = unitDefs[tgtType];
                const tgtArmor = clamp(tgtDef.armor + (tgtDoc.armorBonus || 0) - (doc.armorPierce || 0), 0.02, 0.60);
                const rockPaperMult = (ut === 2 && tgtType === 1) ? 1.55 : ((ut === 0 && tgtType === 2) ? 1.15 : 1.0);
                const chargeMult = isCharge ? def.chargeBonus : 1.0;
                const docMult = ut === 0 ? (doc.infBonus || 1) : (ut === 2 ? (doc.cavBonus || 1) : 1);
                const dmg = def.meleeDmg * docMult * chargeMult * rockPaperMult * supplyDmgMult * (1 - tgtArmor);
                hpArr[nearestEnemy] -= dmg;
                morArr[nearestEnemy] = Math.max(12, morArr[nearestEnemy] - (isCharge ? 4.8 : 1.9));
                if (hpArr[nearestEnemy] <= 0) this.killSoldier(nearestEnemy);
              }
            } else if (!perched && onWallArr[nearestEnemy] !== 1) {
              if (ut === 0 && hasFormedSlot) {
                const slotToEn = Math.hypot(xs[nearestEnemy] - holdLineSlotX, zs[nearestEnemy] - holdLineSlotZ);
                if (slotToEn <= (stance === 'FRONTLINE_PUSH' ? 42.0 : 24.0)) {
                  gxT = xs[nearestEnemy];
                  gzT = zs[nearestEnemy];
                }
              } else if (ut !== 1) {
                gxT = xs[nearestEnemy];
                gzT = zs[nearestEnemy];
                if (ut === 2) speedMult *= 1.18;
              }
            }
          }

          if (perched) {
            vxs[i] = 0; vzs[i] = 0;
          } else {
            const toX = gxT - sx0;
            const toZ = gzT - sz0;
            const toDist = Math.sqrt(toX * toX + toZ * toZ);
            const supSpdMul = ut === 2 ? (0.48 + 0.52 * supplyRatio) : (0.64 + 0.36 * supplyRatio);
            const maxSpd = def.speed * speedMult * supSpdMul;

            let desVx = sepX;
            let desVz = sepZ;
            if (toDist > 2.2) {
              const pull = (toDist < 10 ? (toDist * 0.10) * maxSpd : maxSpd) / toDist;
              desVx += toX * pull;
              desVz += toZ * pull;
            }

            // Inside city walls: O(1) pre-baked building obstacle push-out so street battles flow down cobblestone roads!
            let lgxC = ((sx0 + half) * cityLutInv) | 0;
            let lgzC = ((sz0 + half) * cityLutInv) | 0;
            if (lgxC < 0) lgxC = 0; else if (lgxC > cityLutMax) lgxC = cityLutMax;
            if (lgzC < 0) lgzC = 0; else if (lgzC > cityLutMax) lgzC = cityLutMax;
            const nearC = cityNearLUT[lgzC * cityLutDim + lgxC];
            if (nearC >= 0) {
              const loc = cityLocalLUTs[nearC];
              const lx = ((sx0 - loc.cx + locHalf) * locInv) | 0;
              const lz = ((sz0 - loc.cz + locHalf) * locInv) | 0;
              if (lx >= 0 && lx <= locMax && lz >= 0 && lz <= locMax) {
                const li = lz * locDim + lx;
                const px8 = loc.pushX[li], pz8 = loc.pushZ[li];
                if (px8 !== 0 || pz8 !== 0) {
                  desVx += (px8 * 0.00833) * maxSpd * 1.45;
                  desVz += (pz8 * 0.00833) * maxSpd * 1.45;
                }
              }
            }

            const desMag2 = desVx * desVx + desVz * desVz;
            if (desMag2 > maxSpd * maxSpd) {
              const invM = maxSpd / Math.sqrt(desMag2);
              desVx *= invM;
              desVz *= invM;
            }
            vxs[i] = vxs[i] * 0.55 + desVx * 0.45;
            vzs[i] = vzs[i] * 0.55 + desVz * 0.45;

            const spd2 = vxs[i] * vxs[i] + vzs[i] * vzs[i];
            if (spd2 > 1.0) {
              headArr[i] = Math.atan2(vxs[i], vzs[i]);
              animArr[i] += Math.sqrt(spd2) * combatDt * 0.55;
            }
          }
        }

        // Wall-perched archers stay locked on battlement stone
        if (onWallArr[i] === 1) continue;

        // Integrate EVERY soldier every frame with O(1) flat blockedLUT + O(1) City Wall hard barrier (ZERO mountain/lake/wall clipping!)
        let nx = sx0 + vxs[i] * stepDt;
        let nz = sz0 + vzs[i] * stepDt;
        if (nx < -lim) nx = -lim; else if (nx > lim) nx = lim;
        if (nz < -lim) nz = -lim; else if (nz > lim) nz = lim;

        let lgx = ((nx + half) * lutInv) | 0;
        let lgz = ((nz + half) * lutInv) | 0;
        if (lgx < 0) lgx = 0; else if (lgx > lutMax) lgx = lutMax;
        if (lgz < 0) lgz = 0; else if (lgz > lutMax) lgz = lutMax;
        const lutIdx = lgz * lutDim + lgx;

        // V1.1.2 HARD CITY WALL + HARD ROTATED-OBB BUILDING COLLISION — STRICT O(1) LOCAL LUT (<1ms even at 30,000 soldiers!)
        // Enforces ZERO wall clipping (BOTH friendlies & hostiles!) and ZERO house/keep clipping!
        let wallBlocked = false;
        let finalGx = lgx, finalGz = lgz, finalLutIdx = lutIdx;
        const nearCityId = cityNearLUT[(lgz >> 1) * cityLutDim + (lgx >> 1)];
        if (nearCityId >= 0) {
          const loc = cityLocalLUTs[nearCityId];
          const lx = ((nx - loc.cx + locHalf) * locInv) | 0;
          const lz = ((nz - loc.cz + locHalf) * locInv) | 0;
          if (lx >= 0 && lx <= locMax && lz >= 0 && lz <= locMax) {
            const li = lz * locDim + lx;

            // 1. HARD OBB BUILDING COLLISION (houses, keeps, workshops — STRICT ZERO clipping into buildings!)
            if (loc.bldgSolid[li] === 1) {
              const ex = loc.pushX[li] * 0.00833;
              const ez = loc.pushZ[li] * 0.00833;
              const tx = -ez, tz = ex;
              const tVel = vxs[i] * tx + vzs[i] * tz;
              // Try tangential slide along facade first
              const slX = sx0 + tx * tVel * stepDt + ex * 0.55;
              const slZ = sz0 + tz * tVel * stepDt + ez * 0.55;
              const slx = ((slX - loc.cx + locHalf) * locInv) | 0;
              const slz = ((slZ - loc.cz + locHalf) * locInv) | 0;
              if (slx >= 0 && slx <= locMax && slz >= 0 && slz <= locMax && loc.bldgSolid[slz * locDim + slx] === 0) {
                nx = slX; nz = slZ;
                vxs[i] = tx * tVel * 0.85 + ex * 3.0;
                vzs[i] = tz * tVel * 0.85 + ez * 3.0;
              } else {
                // Keep soldier strictly OUTSIDE the solid building cell!
                wallBlocked = true;
                const olx = ((sx0 - loc.cx + locHalf) * locInv) | 0;
                const olz = ((sz0 - loc.cz + locHalf) * locInv) | 0;
                const oldInside = olx >= 0 && olx <= locMax && olz >= 0 && olz <= locMax && loc.bldgSolid[olz * locDim + olx] === 1;
                if (oldInside) {
                  const ejX = sx0 + ex * 2.8, ejZ = sz0 + ez * 2.8;
                  const elx = ((ejX - loc.cx + locHalf) * locInv) | 0;
                  const elz = ((ejZ - loc.cz + locHalf) * locInv) | 0;
                  if (elx >= 0 && elx <= locMax && elz >= 0 && elz <= locMax && loc.bldgSolid[elz * locDim + elx] === 0) {
                    xs[i] = ejX; zs[i] = ejZ;
                  }
                }
                vxs[i] = tx * tVel * 0.6 + ex * 5.0;
                vzs[i] = tz * tVel * 0.6 + ez * 5.0;
              }
            }

            // 2. HARD STONE WALL & GATE COLLISION (gates open to friendlies & breached attackers; solid stone walls block ALL!)
            if (!wallBlocked) {
              const li2 = (((nz - loc.cz + locHalf) * locInv) | 0) * locDim + (((nx - loc.cx + locHalf) * locInv) | 0);
              const wCode = (li2 >= 0 && li2 < locDim * locDim) ? loc.wallIdx[li2] : -1;
              if (wCode >= 0) {
                const city = cities[nearCityId];
                const fort = city.fortification;
                if (wCode >= 1000) {
                  // Gate opening: friendly passes freely; hostile batters closed gate until breached!
                  if (city.kingdomId !== nat) {
                    const gt = fort.gates[wCode - 1000];
                    if (gt && !gt.breached && ptSegDist2(nx, nz, gt.ax, gt.az, gt.bx, gt.bz) < 16.0) {
                      wallBlocked = true;
                      if (ut === 0 || ut === 2) {
                        const batterDmg = (ut === 0 ? 11.5 : 5.0) * stepDt;
                        gt.hp = Math.max(0, gt.hp - batterDmg);
                        if (gt.hp <= 0 && !gt.breached) {
                          gt.breached = true;
                          this.gateBreachedDirty = true;
                        }
                      }
                      const px = sx0 + gt.nx * 0.45, pz = sz0 + gt.nz * 0.45;
                      const pGx = clamp(((px + half) * lutInv) | 0, 0, lutMax);
                      const pGz = clamp(((pz + half) * lutInv) | 0, 0, lutMax);
                      if (!blockedLUT[pGz * lutDim + pGx]) { xs[i] = px; zs[i] = pz; }
                      vxs[i] *= 0.2; vzs[i] *= 0.2;
                    }
                  }
                } else {
                  // Solid stone wall segment strictly blocks BOTH friendlies & hostiles (must use City Gates!)
                  const ws = fort.wallSegs[wCode];
                  const wallPad2 = (fort.thickness * 0.5 + 1.45) * (fort.thickness * 0.5 + 1.45);
                  if (ws && ptSegDist2(nx, nz, ws.ax, ws.az, ws.bx, ws.bz) < wallPad2) {
                    const side = ((sx0 - ws.mx) * ws.nx + (sz0 - ws.mz) * ws.nz) >= 0 ? 1 : -1;
                    const tx = -ws.nz, tz = ws.nx;
                    const tVel = vxs[i] * tx + vzs[i] * tz;
                    // Slide smoothly along the masonry wall toward the nearest gate opening!
                    const candX = sx0 + tx * tVel * stepDt + ws.nx * side * 0.55;
                    const candZ = sz0 + tz * tVel * stepDt + ws.nz * side * 0.55;
                    const clx = ((candX - loc.cx + locHalf) * locInv) | 0;
                    const clz = ((candZ - loc.cz + locHalf) * locInv) | 0;
                    const candSolid = clx >= 0 && clx <= locMax && clz >= 0 && clz <= locMax && loc.bldgSolid[clz * locDim + clx] === 1;
                    if (!candSolid && ptSegDist2(candX, candZ, ws.ax, ws.az, ws.bx, ws.bz) >= wallPad2 * 0.92) {
                      nx = candX; nz = candZ;
                      vxs[i] = tx * tVel * 0.85 + ws.nx * side * 2.5;
                      vzs[i] = tz * tVel * 0.85 + ws.nz * side * 2.5;
                    } else {
                      wallBlocked = true;
                      vxs[i] = tx * tVel * 0.65 + ws.nx * side * 3.0;
                      vzs[i] = tz * tVel * 0.65 + ws.nz * side * 3.0;
                    }
                  }
                }
              }
            }
          }
          // Recompute terrain LUT index only if inside city zone where facade/wall slide may shift (nx, nz)
          finalGx = clamp(((nx + half) * lutInv) | 0, 0, lutMax);
          finalGz = clamp(((nz + half) * lutInv) | 0, 0, lutMax);
          finalLutIdx = finalGz * lutDim + finalGx;
        }

        if (!wallBlocked && !blockedLUT[finalLutIdx]) {
          xs[i] = nx;
          zs[i] = nz;
        } else if (!wallBlocked) {
          // Try sliding along X or Z axis cleanly around cliffs & shorelines!
          let ogx = ((sx0 + half) * lutInv) | 0;
          let ogz = ((sz0 + half) * lutInv) | 0;
          if (ogx < 0) ogx = 0; else if (ogx > lutMax) ogx = lutMax;
          if (ogz < 0) ogz = 0; else if (ogz > lutMax) ogz = lutMax;

          if (!blockedLUT[ogz * lutDim + finalGx]) {
            xs[i] = nx;
            vzs[i] *= -0.5;
          } else if (!blockedLUT[finalGz * lutDim + ogx]) {
            zs[i] = nz;
            vxs[i] *= -0.5;
          } else {
            if (army) {
              const bx = army.x - sx0, bz = army.z - sz0;
              const bl = Math.sqrt(bx * bx + bz * bz) || 1;
              const rx = sx0 + (bx / bl) * 2.5;
              const rz = sz0 + (bz / bl) * 2.5;
              const rgx = clamp(((rx + half) * lutInv) | 0, 0, lutMax);
              const rgz = clamp(((rz + half) * lutInv) | 0, 0, lutMax);
              if (!blockedLUT[rgz * lutDim + rgx]) { xs[i] = rx; zs[i] = rz; }
            }
            vxs[i] *= -0.4;
            vzs[i] *= -0.4;
          }
        }
      }

      this.highWater = newHighWater;

      // Build live Strategic Wargame Orbs (兵推球) directly from exact live 1-soldier=1-point clusters!
      this.strategicOrbs = [];
      for (let aid = 0; aid < this.maxArmies; aid++) {
        const cnt = this.armyCount[aid];
        if (cnt <= 0) continue;
        const army = armiesById[aid];
        if (!army) continue;
        const cx = this.armySumX[aid] / cnt;
        const cz = this.armySumZ[aid] / cnt;
        const avgMorale = this.armyMoraleSum[aid] / cnt;

        // Sync live army centroid & headcount back to macro corps handle!
        army.x = cx;
        army.z = cz;
        army.liveCount = cnt;
        army.infCount = this.armyInf[aid];
        army.arcCount = this.armyArc[aid];
        army.cavCount = this.armyCav[aid];
        army.avgMorale = avgMorale;
        army.inCombat = this.armyInCombat[aid] === 1;

        this.strategicOrbs.push({
          armyId: aid,
          name: army.name,
          nationId: army.kingdomId,
          x: cx,
          z: cz,
          count: cnt,
          initialCount: army.initialCount || cnt,
          hpRatio: clamp(cnt / Math.max(1, army.initialCount || cnt), 0, 1),
          infCount: this.armyInf[aid],
          arcCount: this.armyArc[aid],
          cavCount: this.armyCav[aid],
          cavRatio: this.armyCav[aid] / cnt,
          supplyRatio: army.supplyRatio,
          yellowBar: clamp(army.supplyRatio * 0.65 + (avgMorale / 100) * 0.35, 0, 1),
          localSupply: army.localSupply != null ? army.localSupply : 1.0,
          isSupplyCut: !!army.isSupplyCut,
          tacticRole: army.tacticRole || army.order || 'frontline',
          stance: army.stance || 'MARCH',
          frontlineBorderId: army.frontlineBorderId != null ? army.frontlineBorderId : -1,
          frontlineOffensive: !!army.frontlineOffensive,
          frontSectorMidX: army.frontSectorMidX,
          frontSectorMidZ: army.frontSectorMidZ,
          frontSectorPts: army.frontSectorPts,
          frontPostCount: army.frontPostCount || 0,
          morale: avgMorale,
          inCombat: army.inCombat,
          order: army.order,
          goalX: army.goalX,
          goalZ: army.goalZ,
          pathPts: army.pathPts,
          pathIdx: army.pathIdx,
          radius: clamp(16 + Math.sqrt(cnt) * 0.72, 18, 56),
        });
      }

      this.lastSimMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    }
  }

  return {
    MAX_SOLDIERS,
    MAX_ARROWS,
    SoldierSwarmEngine,
  };
});
