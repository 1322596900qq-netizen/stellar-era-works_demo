// Strano et al. (2012) Exploration -> Lateral Densification RK4 Streamline Generator v4.0
// Key Fix: Roads NO LONGER stop at the same length or grow simultaneously!
// 1) A few priority Major Spines shoot FAR out unevenly along tensor corridors & highways (Exploration).
// 2) Secondary Arterials branch laterally off Major Spines with variable, tapering reach (Fishbone / Dendritic Sprawl).
// 3) Minor Streets slowly infill behind active arterials — ZERO circular cookie-cutter boundary!
(function () {
  function hashSeed(x, y, id) {
    let h = Math.imul(Math.round(x), 374761393) + Math.imul(Math.round(y), 668265263) + Math.imul(id, 1442695041);
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  class SpatialGrid {
    constructor(cellSize) { this.cellSize = cellSize; this.cells = new Map(); }
    addPoint(x, y, streamId) {
      const cx = Math.floor(x / this.cellSize), cy = Math.floor(y / this.cellSize);
      const k = `${cx},${cy}`;
      let arr = this.cells.get(k);
      if (!arr) { arr = []; this.cells.set(k, arr); }
      arr.push({ x, y, streamId });
    }
    findNearest(x, y, radius, excludeStreamId = -1) {
      const r2 = radius * radius;
      const cx0 = Math.floor((x - radius) / this.cellSize), cx1 = Math.floor((x + radius) / this.cellSize);
      const cy0 = Math.floor((y - radius) / this.cellSize), cy1 = Math.floor((y + radius) / this.cellSize);
      let best = null, bestD2 = r2;
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cy = cy0; cy <= cy1; cy++) {
          const arr = this.cells.get(`${cx},${cy}`);
          if (!arr) continue;
          for (let i = 0; i < arr.length; i++) {
            const p = arr[i];
            if (p.streamId === excludeStreamId) continue;
            const dx = p.x - x, dy = p.y - y;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2) { bestD2 = d2; best = p; }
          }
        }
      }
      return best;
    }
  }

  class StreamlineRoadGenerator {
    constructor(tensorField, bounds = { halfW: 3600, halfH: 2700 }) {
      this.field = tensorField;
      this.bounds = bounds;
      this.majorRoads = [];
      this.arterialRoads = [];
      this.minorRoads = [];
      this.nextStreamId = 1;
    }

    _inBounds(x, y) {
      return Math.abs(x) <= this.bounds.halfW && Math.abs(y) <= this.bounds.halfH;
    }

    _sampleAlignedVec(x, y, isMajor, prevDir) {
      const t = this.field.sample(x, y);
      let v = isMajor ? t.getMajor() : t.getMinor();
      if (prevDir && v.x * prevDir.x + v.y * prevDir.y < 0) v = { x: -v.x, y: -v.y };
      return v;
    }

    _rk4Step(x, y, isMajor, prevDir, stepLen) {
      const k1 = this._sampleAlignedVec(x, y, isMajor, prevDir);
      const k2 = this._sampleAlignedVec(x + k1.x * stepLen * 0.5, y + k1.y * stepLen * 0.5, isMajor, k1);
      const k3 = this._sampleAlignedVec(x + k2.x * stepLen * 0.5, y + k2.y * stepLen * 0.5, isMajor, k2);
      const k4 = this._sampleAlignedVec(x + k3.x * stepLen, y + k3.y * stepLen, isMajor, k3);
      let dx = (k1.x + 2 * k2.x + 2 * k3.x + k4.x) / 6;
      let dy = (k1.y + 2 * k2.y + 2 * k3.y + k4.y) / 6;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      return { x: x + dx * stepLen, y: y + dy * stepLen, dir: { x: dx, y: dy } };
    }

    _traceHalf(sx, sy, isMajor, sign, cfg, ownGrid, allGrid, streamId, personalBudget) {
      const pts = [];
      let x = sx, y = sy;
      const initT = this.field.sample(x, y);
      const baseV = isMajor ? initT.getMajor() : initT.getMinor();
      let dir = { x: baseV.x * sign, y: baseV.y * sign };

      let outsideSteps = 0;
      const maxSteps = Math.max(4, Math.round(cfg.maxSteps * personalBudget));

      for (let step = 0; step < maxSteps; step++) {
        const next = this._rk4Step(x, y, isMajor, dir, cfg.stepLen);
        x = next.x; y = next.y; dir = next.dir;

        if (!this._inBounds(x, y)) break;
        if (this.field.inInterchangeExclusion(x, y, -10)) break;

        // Per-road variable density threshold so roads NEVER terminate on a smooth circular arc!
        const density = this.field.urbanDensity(x, y);
        const localMinD = cfg.minDensity * (1.28 - personalBudget * 0.52);
        if (density < localMinD) {
          outsideSteps++;
          if (outsideSteps > cfg.fringeSteps) break;
        } else {
          outsideSteps = 0;
        }

        let hitCore = false;
        for (let k = 0; k < this.field.basisFields.length; k++) {
          const bf = this.field.basisFields[k];
          if (bf.type === 'radial' && Math.hypot(x - bf.x, y - bf.y) < 36) { hitCore = true; break; }
        }
        if (hitCore) { pts.push({ x, y }); break; }

        if (step > 6) {
          if (Math.hypot(x - sx, y - sy) < cfg.stepLen * 1.6) { pts.push({ x: sx, y: sy }); break; }
          let selfHit = false;
          for (let m = 0; m < pts.length - 6; m += 2) {
            if (Math.hypot(x - pts[m].x, y - pts[m].y) < cfg.dTest * 0.72) {
              pts.push({ x: pts[m].x, y: pts[m].y }); selfHit = true; break;
            }
          }
          if (selfHit) break;
        }

        if (step >= 2) {
          const hitOwn = ownGrid.findNearest(x, y, cfg.dTest, streamId);
          if (hitOwn) { pts.push({ x: hitOwn.x, y: hitOwn.y }); break; }
          if (allGrid && cfg.snapToHigher) {
            const hitHigher = allGrid.findNearest(x, y, cfg.stepLen * 1.15, streamId);
            if (hitHigher) { pts.push({ x: hitHigher.x, y: hitHigher.y }); break; }
          }
        }
        pts.push({ x, y });
      }
      return pts;
    }

    _generateTier(seeds, cfg, existingAllGrid) {
      const ownMajorGrid = new SpatialGrid(Math.max(20, cfg.dSep * 0.5));
      const ownMinorGrid = new SpatialGrid(Math.max(20, cfg.dSep * 0.5));
      const roads = [];
      const queue = seeds.slice();

      let safety = 0;
      while (queue.length > 0 && safety < cfg.maxRoads) {
        const seed = queue.shift();
        if (!this._inBounds(seed.x, seed.y)) continue;
        if (this.field.inInterchangeExclusion(seed.x, seed.y, -4)) continue;
        if (this.field.urbanDensity(seed.x, seed.y) < cfg.minDensity * 0.85) continue;

        const targetGrid = seed.isMajor ? ownMajorGrid : ownMinorGrid;
        if (targetGrid.findNearest(seed.x, seed.y, cfg.dSep * 0.88) !== null) continue;

        const sid = this.nextStreamId++;
        // Asymmetric individual road length budget (0.45..1.45) — breaks uniform circular termination!
        const h = hashSeed(seed.x, seed.y, sid + this.field.seed);
        const budgetFwd = seed.isStarter ? 1.25 : (0.62 + h * 0.56);
        const budgetBwd = seed.isStarter ? 1.20 : (0.58 + ((h * 7.3) % 1) * 0.54);

        const fwd = this._traceHalf(seed.x, seed.y, seed.isMajor, 1, cfg, targetGrid, existingAllGrid, sid, budgetFwd);
        const bwd = this._traceHalf(seed.x, seed.y, seed.isMajor, -1, cfg, targetGrid, existingAllGrid, sid, budgetBwd);
        bwd.reverse();
        const full = bwd.concat([{ x: seed.x, y: seed.y }], fwd);
        if (full.length < cfg.minPoints) continue;

        for (let i = 0; i < full.length; i++) {
          targetGrid.addPoint(full[i].x, full[i].y, sid);
          if (existingAllGrid) existingAllGrid.addPoint(full[i].x, full[i].y, sid);
        }

        // Priority rank for staggered hierarchical growth (early spines shoot out FIRST!)
        roads.push({
          id: sid,
          tier: cfg.tier,
          isMajor: seed.isMajor,
          isStarter: Boolean(seed.isStarter),
          priority: seed.priority !== undefined ? seed.priority : (safety / Math.max(1, cfg.maxRoads)),
          pts: full,
        });
        safety++;

        const stride = Math.max(2, Math.round(cfg.dSep / cfg.stepLen));
        for (let i = stride; i < full.length - 1; i += stride) {
          const p = full[i], prev = full[i - 1];
          const dx = p.x - prev.x, dy = p.y - prev.y;
          const dl = Math.hypot(dx, dy) || 1;
          const nx = -dy / dl, ny = dx / dl;
          queue.push({ x: p.x, y: p.y, isMajor: !seed.isMajor, priority: (seed.priority || 0.2) + 0.12 });
          queue.push({ x: p.x + nx * cfg.dSep, y: p.y + ny * cfg.dSep, isMajor: seed.isMajor, priority: (seed.priority || 0.2) + 0.18 });
          queue.push({ x: p.x - nx * cfg.dSep, y: p.y - ny * cfg.dSep, isMajor: seed.isMajor, priority: (seed.priority || 0.2) + 0.18 });
        }
      }
      return roads;
    }

    // Prune unnatural ultra-long dangling road needles (> maxOverhang past last cross-street)
    // Preserves natural 0.5~1 block exploratory tips (yellow arrows), eliminates ugly 300m empty spikes (red arrows)!
    _pruneLongWhiskers(maxOverhang = 52) {
      const all = [...this.majorRoads, ...this.arterialRoads, ...this.minorRoads];
      const grid = new SpatialGrid(24);
      for (const r of all) {
        for (const p of r.pts) grid.addPoint(p.x, p.y, r.id);
      }
      for (const hw of this.field.highways) {
        for (const p of hw.pts) grid.addPoint(p.x, p.y, -999);
      }

      const trimOneEnd = (pts, roadId, fromStart) => {
        if (pts.length < 3) return pts;
        const arr = fromStart ? pts : pts.slice().reverse();
        // Find first index along `arr` that touches another road/highway within 26m
        let firstJct = -1;
        for (let i = 0; i < arr.length; i++) {
          if (grid.findNearest(arr[i].x, arr[i].y, 26, roadId) !== null) {
            firstJct = i;
            break;
          }
        }
        if (firstJct <= 0) return pts;
        // Walk backwards from firstJct keeping at most `maxOverhang` meters of exploratory tip!
        let acc = 0;
        let keepFrom = firstJct;
        for (let i = firstJct; i > 0; i--) {
          acc += Math.hypot(arr[i].x - arr[i - 1].x, arr[i].y - arr[i - 1].y);
          if (acc <= maxOverhang) keepFrom = i - 1;
          else break;
        }
        const trimmed = arr.slice(keepFrom);
        return fromStart ? trimmed : trimmed.reverse();
      };

      for (const list of [this.majorRoads, this.arterialRoads, this.minorRoads]) {
        for (let i = list.length - 1; i >= 0; i--) {
          const r = list[i];
          r.pts = trimOneEnd(r.pts, r.id, true);
          r.pts = trimOneEnd(r.pts, r.id, false);
          if (r.pts.length < 2) list.splice(i, 1);
        }
      }
    }

    generateAll(params) {
      this.majorRoads = [];
      this.arterialRoads = [];
      this.minorRoads = [];
      this.nextStreamId = 1;

      this.field.detectInterchanges();
      const allGrid = new SpatialGrid(28);

      const majorSeeds = [];
      for (const hb of this.field.hubs) {
        majorSeeds.push({ x: hb.x, y: hb.y, isMajor: true, isStarter: true, priority: 0.0 });
        majorSeeds.push({ x: hb.x, y: hb.y, isMajor: false, isStarter: true, priority: 0.0 });
      }
      if (!majorSeeds.length) {
        majorSeeds.push({ x: 0, y: 0, isMajor: true, isStarter: true, priority: 0.0 });
        majorSeeds.push({ x: 0, y: 0, isMajor: false, isStarter: true, priority: 0.0 });
      }

      for (const cr of this.field.highwayNet.collectorRings) {
        const crId = this.nextStreamId++;
        for (const p of cr.pts) allGrid.addPoint(p.x, p.y, crId);
      }
      for (const hw of this.field.highways) {
        const hwId = this.nextStreamId++;
        for (let i = 0; i < hw.pts.length; i++) {
          const p = hw.pts[i];
          allGrid.addPoint(p.x, p.y, hwId);
          if (i % 4 === 1 && !this.field.inInterchangeExclusion(p.x, p.y) && this.field.urbanDensity(p.x, p.y) >= 0.24) {
            majorSeeds.push({ x: p.x, y: p.y, isMajor: false, priority: 0.15 });
            majorSeeds.push({ x: p.x, y: p.y, isMajor: true, priority: 0.15 });
          }
        }
      }

      // Stage 1: Priority Major Arterials (Long, uneven exploration spines!)
      this.majorRoads = this._generateTier(
        majorSeeds,
        {
          tier: 'major',
          dSep: params.majorSep,
          dTest: params.majorSep * 0.54,
          stepLen: 20,
          maxSteps: 135,
          minPoints: 4,
          maxRoads: 155,
          minDensity: 0.22,
          fringeSteps: 1,
          snapToHigher: false,
        },
        allGrid
      );

      // Stage 2: Secondary Arterials (Lateral fishbone expansion off Major Spines)
      const artSeeds = [];
      for (const r of this.majorRoads) {
        const stride = Math.max(2, Math.round(params.arterialSep / 20));
        for (let i = stride; i < r.pts.length - 1; i += stride) {
          artSeeds.push({ x: r.pts[i].x, y: r.pts[i].y, isMajor: !r.isMajor, priority: r.priority + 0.25 });
        }
      }
      this.arterialRoads = this._generateTier(
        artSeeds,
        {
          tier: 'arterial',
          dSep: params.arterialSep,
          dTest: params.arterialSep * 0.52,
          stepLen: 15,
          maxSteps: 72,
          minPoints: 4,
          maxRoads: 350,
          minDensity: 0.34,
          fringeSteps: 1,
          snapToHigher: false,
        },
        allGrid
      );

      // Stage 3: Minor Local Streets (Slow local block infill behind active arterials)
      const minorSeeds = [];
      const parents = this.arterialRoads.concat(this.majorRoads);
      for (const r of parents) {
        const stride = Math.max(2, Math.round(params.minorSep / 15));
        for (let i = stride; i < r.pts.length - 1; i += stride) {
          minorSeeds.push({ x: r.pts[i].x, y: r.pts[i].y, isMajor: !r.isMajor, priority: r.priority + 0.45 });
        }
      }
      this.minorRoads = this._generateTier(
        minorSeeds,
        {
          tier: 'minor',
          dSep: params.minorSep,
          dTest: params.minorSep * 0.52,
          stepLen: 12,
          maxSteps: 36,
          minPoints: 3,
          maxRoads: 880,
          minDensity: 0.44,
          fringeSteps: 1,
          snapToHigher: true,
        },
        allGrid
      );

      this._pruneLongWhiskers(52);

      return {
        highwayCount: this.field.highways.length,
        interchangeCount: this.field.interchanges.length,
        majorCount: this.majorRoads.length,
        arterialCount: this.arterialRoads.length,
        minorCount: this.minorRoads.length,
      };
    }
  }

  window.StreamlineRoadGenerator = StreamlineRoadGenerator;
})();
