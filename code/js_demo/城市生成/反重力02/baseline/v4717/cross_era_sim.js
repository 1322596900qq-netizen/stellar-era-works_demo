/**
 * @file src/cross_era/cross_era_sim.js
 * @description 双时代跨尺度城市演化核心引擎 v2.1：
 * - 100% 沿用 Gemini06 v7.2 原生 birthT 非饼状生长 + 地形前置避海（零向海延伸二级路）；
 * - 4.8km × 4.8km 黄金都市圈尺度；
 * - 优先单侧工业化启动，随后依次激活北/西/南全陆地外围工业枢纽，将古镇四周陆地全面铺开现代张量场三级路网；
 * - 彻底消除中世纪外缘“排斥护城河”，实现二级→二级、三级→三级、四级→四级零断层无缝衔接！
 */
(function (global) {
  'use strict';

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function polyCentroid(poly) {
    if (!poly || !poly.length) return { x: 0, y: 0 };
    let sx = 0, sy = 0;
    for (let i = 0; i < poly.length; i++) {
      sx += poly[i].x;
      sy += poly[i].y;
    }
    return { x: sx / poly.length, y: sy / poly.length };
  }

  class CrossEraSimulation {
    constructor(opts = {}) {
      this.seed = opts.seed || 2026;
      this.terrainArchetype = opts.terrainArchetype || 'csl_peninsula';
      this.industrialTriggerPct = Math.max(30, Math.min(100, opts.industrialTriggerPct ?? 68));
      this.medievalSlowFactor = opts.medievalSlowFactor ?? 0.22;
      this.worldSizeM = 6400;

      this.terrain = null;
      this.bayField = null;
      this.tensorField = null;
      this.streamlines = null;
      this.highwayRoads = [];
      this.highwayPlanner = null; // v3.8: 取消强制几何环线与外环高速，回归有机中世纪二级路网演进
      this._finalPruned = false;
      this.modernParks = [];
      this.modernPlazas = [];
      this.builtModernBuildings = [];
      this.highwayRoads = [];
      this.highwayPlanner = null; // v3.8: 取消强制几何环线与外环高速，回归有机中世纪二级路网演进
      this.modernBldgGen = global.ModernBuildingGenerator ? new global.ModernBuildingGenerator(this.seed) : null;
      this.builtModernBuildings = [];
      this.modernParks = [];
      this._finalBldgsSynced = false;
      this.frontier = new global.FrontierCaptureManager(16);

      this.townName = '';
      this.rawTown = null;
      this.plazaBlock = null;
      this.allMedBlocks = [];
      this.allMedRoads = [];
      this.allMedBuildings = [];
      this.allMedTrees = [];
      this.allMedFarms = [];

      this.builtMedBlocks = [];
      this.builtMedRoads = [];
      this.builtMedBuildings = [];
      this.builtMedTrees = [];
      this.builtMedFarms = [];

      this._blkCursor = 0;
      this._rdCursor = 0;
      this._bldgCursor = 0;
      this._treeCursor = 0;
      this._farmCursor = 0;
      this._medProgress = 0;
      this.medievalProgressPct = 0;

      this.industrialized = false;
      this.industrializedAtPct = null;
      this.modernWaveT = 0;
      this.modernStepCount = 0;
      this.stepCount = 0;
      this.activeHubIndices = new Set();
      this.modernHubs = [];


      this.stats = {
        genMs: 0,
        medTotalBuildings: 0,
        medBuiltBuildings: 0,
        medPostIndBuildings: 0,
        medFrozenBuildings: 0,
        medBuiltRoads: 0,
        modernMajorRoads: 0,
        modernArterialRoads: 0,
        modernMinorRoads: 0,
        modernTotalSegments: 0,
        modernBuildings: 0,
        capturedSectors: 0,
        majorStitches: 0,
        arterialStitches: 0,
        minorStitches: 0,
        waterOverlapBuildings: 0,
        waterOverlapMedRoads: 0,
      };
    }

    init(opts = {}) {
      const t0 = performance.now();
      if (opts.seed !== undefined) this.seed = Number(opts.seed) || 2026;
      if (opts.terrainArchetype !== undefined) this.terrainArchetype = opts.terrainArchetype;
      if (opts.industrialTriggerPct !== undefined) {
        this.industrialTriggerPct = Math.max(30, Math.min(100, Number(opts.industrialTriggerPct)));
      }
      if (opts.medievalSlowFactor !== undefined) {
        this.medievalSlowFactor = Math.max(0.05, Math.min(0.6, Number(opts.medievalSlowFactor)));
      }

      // 1. 初始化 Gemini02 地形与张量场（4800m 都市圈尺度）
      this.tensorField = new global.TensorField(this.seed);
      this.terrain = this.tensorField.terrain;
      this.terrain.bayField = new global.BayTerrainField(512, this.worldSizeM);
      this.bayField = this.terrain.bayField;

      const isBay = this.terrainArchetype !== 'inland_hills';
      const mountainRatio = isBay ? 26 : 22;

      this.tensorField.clear();
      this.bayField.generate(this.terrainArchetype, this.seed, mountainRatio, { centerOnMain: true });
      // 严禁任何枢纽或现代道路越出 512x512 地形图外缘（图外默认为海域不可建）
      const _origBlocked = this.bayField.isRoadBlocked.bind(this.bayField);
      this.bayField.isRoadBlocked = (wx, wy, pad = 0) => {
        if (this.bayField._toIdx(wx, wy) < 0) return true;
        if (pad > 12) {
          if (
            this.bayField._toIdx(wx + pad, wy) < 0 ||
            this.bayField._toIdx(wx - pad, wy) < 0 ||
            this.bayField._toIdx(wx, wy + pad) < 0 ||
            this.bayField._toIdx(wx, wy - pad) < 0
          ) return true;
        }
        return _origBlocked(wx, wy, pad);
      };

      this.tensorField.isMedieval = false;
      this.tensorField.isEraEvolution = true;
      this.tensorField.eraTerrainMode = isBay ? 'bay' : 'inland_hills';
      this.tensorField.noiseAmount = 0.05;
      this.tensorField.highwayPull = 0;
      this.tensorField._lutHalfSpan = this.worldSizeM * 0.92;

      // 主城核 (0, 0)
      this.tensorField.addHub(0, 0, 920, 0.22, {
        role: 'main',
        era: 'main',
        label: isBay ? '历史海湾古城核' : '历史内陆古城核',
        startT: 0,
      });

      // 2. 围绕古镇所有陆地方向依次布设 4 座渐进激活的外部工业/制造枢纽（确保先一边起步，再逐步包抄铺满四周！）
      this.modernHubs = [];
      const satSpots = (this.bayField.satSpots || []).slice();
      satSpots.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
      const hubLabels = [
        isBay ? '工业海港新区' : '东翼工业枢纽',
        '北翼制造新区',
        '西翼物流园区',
        '外围能源重工镇',
      ];
      const roles = ['industry', 'mining', 'forestry', 'industry'];

      const tryAddHub = (sx, sy, kind) => {
        if (this.bayField.isRoadBlocked(sx, sy, 30)) return false;
        const d = Math.hypot(sx, sy);
        if (d < 1050 || d > 2350) return false;
        for (const h of this.modernHubs) {
          if (Math.hypot(h.x - sx, h.y - sy) < 760) return false;
        }
        const idx = this.modernHubs.length;
        const hub = {
          x: Math.round(sx),
          y: Math.round(sy),
          radius: 1320,
          strength: 0.96,
          role: roles[idx % roles.length],
          era: 'modern_far',
          label: hubLabels[idx % hubLabels.length],
          kind: kind || 'inland',
          // 严格错峰时序启动：第 1 枢纽（0.02）先单侧起势，随后第 2/3/4 枢纽在 0.28 / 0.54 / 0.76 依次接棒！
          startT: idx === 0 ? 0.12 : (idx === 1 ? 0.26 : (idx === 2 ? 0.40 : (idx === 3 ? 0.54 : (idx === 4 ? 0.68 : 0.80)))),
          angle: Math.atan2(sy, sx),
        };
        this.tensorField.addHub(hub.x, hub.y, hub.radius, hub.strength, hub);
        this.modernHubs.push(hub);
        return true;
      };

      // 先从 BFS 连通卫星点沿走廊拉近添加
      for (let i = 0; i < satSpots.length && this.modernHubs.length < 6; i++) {
        let sx = satSpots[i].x, sy = satSpots[i].y;
        const rawD = Math.hypot(sx, sy);
        if (rawD > 1750 && this.bayField.landCorridors) {
          let bestCorr = null, bestCd = Infinity;
          for (const c of this.bayField.landCorridors) {
            if (!c.pts || c.pts.length < 2) continue;
            const last = c.pts[c.pts.length - 1];
            const cd = Math.hypot(last.x - sx, last.y - sy);
            if (cd < bestCd) { bestCd = cd; bestCorr = c; }
          }
          if (bestCorr) {
            for (const pt of bestCorr.pts) {
              const dp = Math.hypot(pt.x, pt.y);
              if (dp >= 1020 && dp <= 1650 && !this.bayField.isRoadBlocked(pt.x, pt.y, 32)) {
                sx = pt.x; sy = pt.y; break;
              }
            }
          }
        }
        tryAddHub(sx, sy, satSpots[i].kind);
      }

      // 补足其余陆地方向（按与首枢纽的方位角由近到远环绕布点，实现“先一边、再周围逐步全铺开”！）
      const baseAng = this.modernHubs.length > 0 ? this.modernHubs[0].angle : 0;
      const rngFb = mulberry32(this.seed * 131 + 19);
      const sweepOffsets = [1.05, -1.05, 2.05, -2.05, 2.95, 0.55, -0.55, 1.55, -1.55, 2.55, -2.55];
      for (let oi = 0; oi < sweepOffsets.length && this.modernHubs.length < 6; oi++) {
        const ang = baseAng + sweepOffsets[oi] + (rngFb() - 0.5) * 0.22;
        for (const dist of [1480, 1780, 1280, 2050]) {
          const sx = Math.cos(ang) * dist;
          const sy = Math.sin(ang) * dist;
          if (tryAddHub(sx, sy, 'inland')) break;
        }
      }

      this.tensorField.morphParams = {
        mainRadiusScale: 1.95,
        mainFalloff: 0.72,
        satRadiusScale: 1.65,
        satFalloff: 0.76,
        funnelStrength: 0.42,
        funnelNearW: 620,
        funnelFarW: 420,
        majorMinD: 0.04,
        arterialMinD: 0.14,
        minorMinD: 0.30,
        sparse3xScale: 2.0,
        sparse4xScale: 2.8,
      };
      this.tensorField.initRunStochasticity(this.seed);
      this.tensorField.invalidateFieldCache();

      // 3. 地形前置生成 Gemini06 v7.2 100% 大都会
      const terrainBlockedFn = (x, y, pad = 8) => this.bayField.isRoadBlocked(x, y, pad);
      const rawTown = global.TownGenerator.generateTown({
        seed: String(this.seed),
        sizePreset: 'metropolis',
        enableMinorRoads: true,
        terrainBlocked: terrainBlockedFn,
      });
      this.rawTown = rawTown;
      this.townName = rawTown.townName || `Town-${this.seed}`;
      this._prepareNativeMedievalQueues(rawTown);

      this.frontier.reset();
      this._medBldgCells = new Map();
      this._medCellSize = 36;
      this.campusGen = global.IndustrialCampusGenerator ? new global.IndustrialCampusGenerator(this.seed) : null;
      if (this.campusGen) {
        this.campusGen.planCampuses({
          bayField: this.bayField,
          tensorField: this.tensorField,
          hubs: this.modernHubs,
        });
      }
      this.tensorField.isInsideMedievalCore = (wx, wy, r = 10) =>
        this.isInsideMedievalCore(wx, wy, Math.min(r, 11)) ||
        (this.campusGen && this.campusGen.isPointInCampus(wx, wy, 2));
      this.builtMedBlocks = [];
      this.builtMedRoads = [];
      this.builtMedBuildings = [];
      this.builtMedTrees = [];
      this.builtMedFarms = [];
      this._blkCursor = 0;
      this._rdCursor = 0;
      this._bldgCursor = 0;
      this._treeCursor = 0;
      this._farmCursor = 0;
      this._medProgress = 0;
      this.medievalProgressPct = 0;

      this.industrialized = false;
      this.industrializedAtPct = null;
      this.modernWaveT = 0;
      this.modernStepCount = 0;
      this.stepCount = 0;
      this.activeHubIndices.clear();
      this.streamlines = null;

      this.modernBldgGen = global.ModernBuildingGenerator ? new global.ModernBuildingGenerator(this.seed) : null;
      this.tensorField.isInsideModernBuilding = (wx, wy, pad = 1.5) =>
        this.modernBldgGen ? this.modernBldgGen.isPointInBuilding(wx, wy, pad) : false;
      this._advanceMedievalTo(0.12);
      this._refreshStats();
      this.stats.genMs = Math.round(performance.now() - t0);
      return this;
    }

    _prepareNativeMedievalQueues(rawTown) {
      this.plazaBlock = rawTown.plazaBlock || null;

      const blocks = [];
      for (let i = 0; i < (rawTown.blocks || []).length; i++) {
        const b = rawTown.blocks[i];
        const c = polyCentroid(b.poly);
        if (this.bayField.isRoadBlocked(c.x, c.y, 6)) continue;
        b.cx = c.x; b.cy = c.y;
        b.sectorId = this.frontier.angleToSector(c.x, c.y);
        b._nativeT = b.birthT !== undefined ? b.birthT : 0.2;
        blocks.push(b);
      }

      const roads = [];
      for (let i = 0; i < (rawTown.roads || []).length; i++) {
        const rd = rawTown.roads[i];
        const mx = (rd.ax + rd.bx) * 0.5;
        const my = (rd.ay + rd.by) * 0.5;
        if (
          this.bayField.isRoadBlocked(rd.ax, rd.ay, 4) ||
          this.bayField.isRoadBlocked(rd.bx, rd.by, 4) ||
          this.bayField.isRoadBlocked(mx, my, 4)
        ) continue;
        rd.mx = mx; rd.my = my;
        rd.sectorId = this.frontier.angleToSector(mx, my);
        rd._nativeT = rd.birthT !== undefined ? rd.birthT : 0.25;
        rd.distFromCore = Math.hypot(mx, my);
        rd.asphaltT = 0;
        roads.push(rd);
      }

      const buildings = [];
      for (let i = 0; i < (rawTown.buildings || []).length; i++) {
        const b = rawTown.buildings[i];
        const c = polyCentroid(b.poly);
        if (this.bayField.isRoadBlocked(c.x, c.y, 4)) continue;
        let cornerBlocked = false;
        for (let pi = 0; pi < b.poly.length; pi++) {
          if (this.bayField.isRoadBlocked(b.poly[pi].x, b.poly[pi].y, 2)) { cornerBlocked = true; break; }
        }
        if (cornerBlocked) continue;
        b.cx = c.x; b.cy = c.y;
        b.sectorId = this.frontier.angleToSector(c.x, c.y);
        b._nativeT = b.birthT !== undefined ? b.birthT : 0.35;
        b.builtPostInd = false;
        buildings.push(b);
      }

      const trees = [];
      for (let i = 0; i < (rawTown.trees || []).length; i++) {
        const tr = rawTown.trees[i];
        if (this.bayField.isRoadBlocked(tr.x, tr.y, 4)) continue;
        tr.sectorId = this.frontier.angleToSector(tr.x, tr.y);
        tr._nativeT = tr.birthT !== undefined ? tr.birthT : 0.78;
        trees.push(tr);
      }

      const farms = [];
      for (let i = 0; i < (rawTown.farmStrips || []).length; i++) {
        const f = rawTown.farmStrips[i];
        const c = polyCentroid(f.poly);
        if (this.bayField.isRoadBlocked(c.x, c.y, 8)) continue;
        f.sectorId = this.frontier.angleToSector(c.x, c.y);
        f._nativeT = f.birthT !== undefined ? f.birthT : 0.65;
        farms.push(f);
      }

      blocks.sort((a, b) => a._nativeT - b._nativeT);
      roads.sort((a, b) => a._nativeT - b._nativeT);
      buildings.sort((a, b) => a._nativeT - b._nativeT);
      trees.sort((a, b) => a._nativeT - b._nativeT);
      farms.sort((a, b) => a._nativeT - b._nativeT);

      this.allMedBlocks = blocks;
      this.allMedRoads = roads;
      this.allMedBuildings = buildings;
      this.allMedTrees = trees;
      this.allMedFarms = farms;
      this.stats.medTotalBuildings = buildings.length;
    }

    getMedievalTownView() {
      return {
        townName: this.townName,
        plazaBlock: this.plazaBlock,
        blocks: this.builtMedBlocks,
        roads: this.builtMedRoads,
        buildings: this.builtMedBuildings,
        trees: this.builtMedTrees,
        farmStrips: this.builtMedFarms,
      };
    }

    /**
     * 仅将中世纪道路注册进 _hAllGrid（用于防穿透古城与现代支路 T 字吸附），
     * 绝不向 _hGrids.major/arterial 注入外缘宽排斥护城河，确保现代 2/3/4 级道路紧贴古镇边缘无缝焊接！
     */
    _addMedBldgToGrid(x, y) {
      if (!this._medBldgCells) return;
      const cs = this._medCellSize || 36;
      const gx = Math.floor(x / cs);
      const gy = Math.floor(y / cs);
      const k = `${gx},${gy}`;
      let arr = this._medBldgCells.get(k);
      if (!arr) { arr = []; this._medBldgCells.set(k, arr); }
      arr.push(x, y);
    }

    isInsideMedievalCore(wx, wy, radius = 10) {
      if (!this._medBldgCells || this._medBldgCells.size === 0) return false;
      const cs = this._medCellSize || 36;
      const gx = Math.floor(wx / cs);
      const gy = Math.floor(wy / cs);
      const r2 = radius * radius;
      const span = Math.max(1, Math.ceil(radius / cs));
      for (let dx = -span; dx <= span; dx++) {
        for (let dy = -span; dy <= span; dy++) {
          const arr = this._medBldgCells.get(`${gx + dx},${gy + dy}`);
          if (!arr) continue;
          for (let i = 0; i < arr.length; i += 2) {
            const ddx = wx - arr[i];
            const ddy = wy - arr[i + 1];
            if (ddx * ddx + ddy * ddy <= r2) return true;
          }
        }
      }
      return false;
    }

    _registerMedievalIntoAllGridOnly(roads) {
      if (!this.streamlines || !this.streamlines._hAllGrid || !roads || !roads.length) return;
      const allG = this.streamlines._hAllGrid;
      for (let i = 0; i < roads.length; i++) {
        const rd = roads[i];
        const sid = this.streamlines.nextStreamId++;
        allG.addPoint(rd.ax, rd.ay, sid);
        allG.addPoint(rd.bx, rd.by, sid);
        const d = Math.hypot(rd.bx - rd.ax, rd.by - rd.ay);
        const steps = Math.min(8, Math.floor(d / 18));
        for (let k = 1; k < steps; k++) {
          const t = k / steps;
          allG.addPoint(rd.ax + (rd.bx - rd.ax) * t, rd.ay + (rd.by - rd.ay) * t, sid);
        }
      }
    }

    _advanceMedievalTo(targetP) {
      const p = Math.max(this._medProgress, Math.min(1, targetP));
      this._medProgress = p;
      this.medievalProgressPct = Math.round(p * 100);

      const isPostInd = this.industrialized;

      while (this._blkCursor < this.allMedBlocks.length && this.allMedBlocks[this._blkCursor]._nativeT <= p) {
        const blk = this.allMedBlocks[this._blkCursor++];
        if (isPostInd && this.frontier.isSectorCaptured(blk.sectorId)) {
          this.frontier.sectors[blk.sectorId].frozenMedievalItems++;
          continue;
        }
        this.builtMedBlocks.push(blk);
        // 同步保护中世纪公园绿地，防止现代干道横穿公园
        if (blk.role === 'park' && blk.poly && blk.poly.length >= 3) {
          this._addMedBldgToGrid(blk.cx, blk.cy);
          for (let pi = 0; pi < blk.poly.length; pi++) {
            const p = blk.poly[pi];
            this._addMedBldgToGrid((blk.cx + p.x) * 0.5, (blk.cy + p.y) * 0.5);
            this._addMedBldgToGrid(blk.cx * 0.25 + p.x * 0.75, blk.cy * 0.25 + p.y * 0.75);
          }
        }
      }

      const newRoads = [];
      while (this._rdCursor < this.allMedRoads.length && this.allMedRoads[this._rdCursor]._nativeT <= p) {
        const rd = this.allMedRoads[this._rdCursor++];
        if (isPostInd && this.frontier.isSectorCaptured(rd.sectorId)) {
          this.frontier.sectors[rd.sectorId].frozenMedievalItems++;
          continue;
        }
        this.builtMedRoads.push(rd);
        newRoads.push(rd);
      }

      while (this._bldgCursor < this.allMedBuildings.length && this.allMedBuildings[this._bldgCursor]._nativeT <= p) {
        const b = this.allMedBuildings[this._bldgCursor++];
        if (isPostInd && this.frontier.isSectorCaptured(b.sectorId)) {
          this.frontier.sectors[b.sectorId].frozenMedievalItems++;
          this.stats.medFrozenBuildings++;
          continue;
        }
        b.builtPostInd = isPostInd;
        this.builtMedBuildings.push(b);
        this._addMedBldgToGrid(b.cx, b.cy);
        if (isPostInd) {
          this.stats.medPostIndBuildings++;
          this.frontier.sectors[b.sectorId].postIndMedievalBuilt++;
        }
      }

      while (this._treeCursor < this.allMedTrees.length && this.allMedTrees[this._treeCursor]._nativeT <= p) {
        const tr = this.allMedTrees[this._treeCursor++];
        if (isPostInd && this.frontier.isSectorCaptured(tr.sectorId)) continue;
        this.builtMedTrees.push(tr);
      }

      while (this._farmCursor < this.allMedFarms.length && this.allMedFarms[this._farmCursor]._nativeT <= p) {
        const f = this.allMedFarms[this._farmCursor++];
        if (isPostInd && this.frontier.isSectorCaptured(f.sectorId)) continue;
        this.builtMedFarms.push(f);
      }

      this.frontier.syncMedievalFrontier(this.builtMedRoads, this.builtMedBlocks, this.bayField);

      if (isPostInd && this.streamlines && newRoads.length > 0) {
        this._registerMedievalIntoAllGridOnly(newRoads);
      }
    }

    triggerIndustrialization() {
      if (this.industrialized) return false;
      if (this.medievalProgressPct < 30) {
        this._advanceMedievalTo(0.30);
      }
      this.industrialized = true;
      this.industrializedAtPct = this.medievalProgressPct;
      this.modernWaveT = 0.16;

      const halfBound = this.worldSizeM * 0.92;
      this.streamlines = new global.StreamlineRoadGenerator(this.tensorField, { halfW: halfBound, halfH: halfBound });
      this.streamlines.setRunNonce(this.seed * 37 + this.industrializedAtPct);
      this.streamlines.initHorizonOnline({
        majorSep: 120,
        arterialSep: 66,
        minorSep: 34,
        skipMainHubSeed: true,
      });

      // 只注册进 _hAllGrid 防止穿透古镇内部，绝不在外缘形成排斥护城河！
      this._registerMedievalIntoAllGridOnly(this.builtMedRoads);
      this.frontier.syncMedievalFrontier(this.builtMedRoads, this.builtMedBlocks, this.bayField);

      // v3.10 严禁外围空投孤立枢纽：只从面向首工业方向、已连通的古镇外缘路端率先向外生长现代路网！
      if (this.modernHubs.length > 0) {
        const firstHub = this.modernHubs[0];
        this.activeHubIndices.add(0);

        const targetSectorId = this.frontier.angleToSector(firstHub.x, firstHub.y);
        const sec = this.frontier.sectors[targetSectorId];
        const capPt = (sec.majorTips && sec.majorTips.length > 0)
          ? { x: sec.majorTips[0].x, y: sec.majorTips[0].y }
          : {
            x: Math.cos(sec.angleMid) * Math.max(160, sec.frontierRadius),
            y: Math.sin(sec.angleMid) * Math.max(160, sec.frontierRadius),
          };
        this.frontier.captureSector(targetSectorId, capPt, this.streamlines, this.stepCount, 'initial_industrial_corridor', this.bayField);
      }

      if (this.highwayPlanner) {
        this.highwayPlanner.planAll({
          bayField: this.bayField,
          frontier: this.frontier,
          builtMedRoads: this.builtMedRoads,
          campuses: this.campusGen ? this.campusGen.plannedCampuses : [],
          hubs: this.modernHubs,
          isInsideMedievalCore: (x, y, r) => this.isInsideMedievalCore(x, y, r),
        });
      }

      this._refreshStats();
      return true;
    }

    step(speedMul = 1) {
      this.stepCount++;
      const baseMedDelta = 0.0085 * speedMul;

      if (!this.industrialized) {
        const nextP = Math.min(1.0, this._medProgress + baseMedDelta);
        this._advanceMedievalTo(nextP);
        if (this.medievalProgressPct >= this.industrialTriggerPct) {
          this.triggerIndustrialization();
        }
      } else {
        // v4.6: 工业化一触发立即彻底冻结中世纪建筑扩张（禁止用中世纪房子去填补凹湾/空隙，避免把老城填成圆形大饼！）
        // 所有老城边缘凹湾与空隙，全部交由现代街道与现代建筑自然补齐。

        this.modernStepCount++;
        // 受控时序推进：现代扩张波前匀速增长（~175步走完 0.03->1.0），告别单帧爆发！
        this.modernWaveT = Math.min(1.0, this.modernWaveT + 0.0044 * speedMul);

        // v3.10 严禁在未连通的郊区空投种子：只随波前依次解锁面向各方向的古镇外缘扇区，100% 从已有路网末端向外延展！
        for (let i = 0; i < this.modernHubs.length; i++) {
          if (!this.activeHubIndices.has(i) && this.modernWaveT >= this.modernHubs[i].startT) {
            const hb = this.modernHubs[i];
            this.activeHubIndices.add(i);
            // 当新方位工业枢纽激活时，顺便把面向该枢纽的古镇外缘扇区也接通，测试四面八方同级衔接！
            const sid = this.frontier.angleToSector(hb.x, hb.y);
            const sec = this.frontier.sectors[sid];
            if (sec && sec.state === 'medieval') {
              const tip = (sec.majorTips && sec.majorTips[0]) || (sec.arterialTips && sec.arterialTips[0]);
              const pt = tip ? { x: tip.x, y: tip.y } : { x: Math.cos(sec.angleMid) * sec.frontierRadius, y: Math.sin(sec.angleMid) * sec.frontierRadius };
              this.frontier.captureSector(sid, pt, this.streamlines, this.stepCount, 'hub_corridor_connect', this.bayField);
            }
          }
        }

        const corrs = (this.bayField && this.bayField.landCorridors) || [];
        // 严格限额步进（v2.2 时序控制）：每步定量推进主干/次干/支路，清晰可见道路逐段生长与扇区渐进接管
        const budget = {
          major: Math.max(6, Math.round(18 * speedMul)),
          arterial: Math.max(10, Math.round(28 * speedMul)),
          minor: Math.max(12, Math.round(36 * speedMul)),
          maxLaunch: Math.max(4, Math.round(8 * speedMul)),
          tipStepCap: 3,
          maxRounds: 2,
        };
        this.streamlines.expandHorizonTo(this.modernWaveT, corrs, budget);

        const allModern = this.getAllModernRoads();
        this.frontier.detectAndCapture(allModern, this.streamlines, this.stepCount, 105, this.bayField);
        if (this.modernWaveT >= 0.32 && this.modernStepCount % 12 === 0) {
          this.frontier.connectRemainingPeripheralTips(
            this.getAllModernRoads(),
            this.streamlines,
            this.bayField,
            (x, y, r) => this.isInsideMedievalCore(x, y, r)
          );
        }
        if (this.modernStepCount === 205 || (this.modernWaveT >= 0.999 && !this._finalPruned)) {
          this._finalPruned = true;
          this.frontier.connectRemainingPeripheralTips(
            this.getAllModernRoads(),
            this.streamlines,
            this.bayField,
            (x, y, r) => this.isInsideMedievalCore(x, y, r)
          );
          this._connectPerimeterMajorBelt();
          this._tagMainConnectedRoads();
          if (this.campusGen) {
            this.campusGen.syncActiveCampuses({
              modernWaveT: this.modernWaveT,
              streamlines: this.streamlines,
              bayField: this.bayField,
              isFinalPass: true,
            });
          }
          this.pruneTinyModernIslands(true);
        }
        if (this.highwayPlanner) {
          this.highwayPlanner.syncProgress({
            modernWaveT: this.modernWaveT,
            streamlines: this.streamlines,
            highwayRoads: this.highwayRoads,
            bayField: this.bayField,
            campuses: this.campusGen ? this.campusGen.plannedCampuses : [],
            isFinalPass: this._finalPruned,
          });
        }
        this._stampModernRoadBirthSteps();
        this._updateMedievalAsphaltUpgrade();
        if (this.modernBldgGen) {
          const isFinal = this._finalPruned && !this._finalBldgsSynced;
          if (isFinal) {
            this._finalBldgsSynced = true;
            this._tagMainConnectedRoads();
            this._syncModernBuildings(true);
            this.pruneTinyModernIslands(true);
          } else if (this.modernStepCount % 2 === 0) {
            this._tagMainConnectedRoads();
            this._syncModernBuildings(false);
          }
        }
      }

      this._refreshStats();
    }

    /**
     * 工业化后渐进将中世纪二级(major)与三级(arterial)道路改造铺设为现代沥青路：
     * - 未工业化时全部保持 0（原版中世纪石板/土路）；
     * - 工业化启动后，二级主干率先从外缘接驳口向城心渐进铺装，三级次干紧随其后；
     * - 四级小巷(minor)保持中世纪传统石板步行巷肌理。
     */
    _updateMedievalAsphaltUpgrade() {
      if (!this.industrialized) return;
      const w = this.modernWaveT;
      let maxR = 620;
      for (let i = 0; i < this.builtMedRoads.length; i++) {
        if (this.builtMedRoads[i].distFromCore > maxR) maxR = this.builtMedRoads[i].distFromCore;
      }
      for (let i = 0; i < this.builtMedRoads.length; i++) {
        const rd = this.builtMedRoads[i];
        if (rd.tier === 'major') {
          rd.historicTier = 'secondary_arterial'; // 主城区历史原因限宽：二级次干道 (7.6m)
        } else if (rd.tier === 'arterial') {
          rd.historicTier = 'historic_local';
        }
        if (rd.tier !== 'major' && rd.tier !== 'arterial') {
          rd.asphaltT = 0;
          continue;
        }
        const radialNorm = Math.min(1, (rd.distFromCore || 0) / maxR);
        // 外缘先铺、城心后铺（模拟工业化从接驳口沿干道向老城渗透）
        const inwardDelay = (1 - radialNorm) * 0.22;
        const capBonus = this.frontier.isSectorCaptured(rd.sectorId) ? 0.08 : 0.0;
        const startW = (rd.tier === 'major' ? 0.16 : 0.26) + inwardDelay - capBonus;
        const span = rd.tier === 'major' ? 0.16 : 0.20;
        const t = Math.max(0, Math.min(1, (w - startW) / span));
        if (t > (rd.asphaltT || 0)) rd.asphaltT = t;
      }
    }

    /**
     * 清理外围山脚处与主路网完全脱节的微型孤岛碎段（<= 5 段的悬空十字/毛刺）
     */
    /**
     * 拓扑连通性标记：计算每条现代道路是否与主城路网（中世纪古城核相连的最大连通分量）连通。
     * 建筑生成仅在 _connectedToMain === true 的道路上推进，从源头杜绝游离孤岛路上建房。
     */
    /**
     * v4.6.1 顺城二级主干有机连通：
     * 沿老城真实不规则轮廓外侧（不画人工正圆），在现有现代路网（major / arterial / minor）上
     * 寻找连接各方位径向二级主干出口的最短有机路径，将沿线次干道升级为二级主干道，
     * 使主城区周围的二级主干道首尾连贯成网，且绝不切穿老城内部或水域/山地。
     */
    _connectPerimeterMajorBelt() {
      if (!this.streamlines || !this.builtMedBuildings || this.builtMedBuildings.length === 0) return;
      if (this._perimeterBeltConnected) return;
      this._perimeterBeltConnected = true;

      const cs = 48;
      const medGrid = new Map();
      for (let i = 0; i < this.builtMedBuildings.length; i++) {
        const b = this.builtMedBuildings[i];
        const gx = Math.floor(b.cx / cs), gy = Math.floor(b.cy / cs);
        const k = `${gx},${gy}`;
        if (!medGrid.has(k)) medGrid.set(k, []);
        medGrid.get(k).push(b);
      }
      const distToMed = (x, y) => {
        const gx = Math.floor(x / cs), gy = Math.floor(y / cs);
        let bestSq = Infinity;
        for (let rad = 1; rad <= 10; rad++) {
          for (let dx = -rad; dx <= rad; dx++) {
            for (let dy = -rad; dy <= rad; dy++) {
              if (rad > 1 && Math.abs(dx) < rad && Math.abs(dy) < rad) continue;
              const arr = medGrid.get(`${gx + dx},${gy + dy}`);
              if (!arr) continue;
              for (let i = 0; i < arr.length; i++) {
                const ddx = x - arr[i].cx, ddy = y - arr[i].cy;
                const d2 = ddx * ddx + ddy * ddy;
                if (d2 < bestSq) bestSq = d2;
              }
            }
          }
          if (bestSq < (rad * cs) * (rad * cs)) break;
        }
        return Math.sqrt(bestSq);
      };

      const snapCs = 18;
      const nodeGrid = new Map();
      const nodes = [];
      const getOrAddNode = (x, y, isMajor) => {
        const gx = Math.floor(x / snapCs), gy = Math.floor(y / snapCs);
        let bestIdx = -1, bestD2 = 17 * 17;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const arr = nodeGrid.get(`${gx + dx},${gy + dy}`);
            if (!arr) continue;
            for (let i = 0; i < arr.length; i++) {
              const idx = arr[i];
              const d2 = (nodes[idx].x - x) ** 2 + (nodes[idx].y - y) ** 2;
              if (d2 < bestD2) { bestD2 = d2; bestIdx = idx; }
            }
          }
        }
        if (bestIdx >= 0) {
          if (isMajor) nodes[bestIdx].isMajor = true;
          return bestIdx;
        }
        const idx = nodes.length;
        const dMed = distToMed(x, y);
        const ang = (Math.atan2(y, x) + Math.PI * 2) % (Math.PI * 2);
        nodes.push({ x, y, dMed, ang, isMajor: !!isMajor, adj: [] });
        const k = `${gx},${gy}`;
        if (!nodeGrid.has(k)) nodeGrid.set(k, []);
        nodeGrid.get(k).push(idx);
        return idx;
      };

      const addRoadList = (list, tier) => {
        const isMajor = (tier === 'major');
        for (let i = 0; i < list.length; i++) {
          const rd = list[i];
          if (!rd || !rd.pts || rd.pts.length < 2) continue;
          let prevIdx = -1;
          for (let j = 0; j < rd.pts.length; j++) {
            const p = rd.pts[j];
            if (Math.hypot(p.x, p.y) > 1400) { prevIdx = -1; continue; }
            const curIdx = getOrAddNode(p.x, p.y, isMajor);
            if (prevIdx >= 0 && prevIdx !== curIdx) {
              const u = nodes[prevIdx], v = nodes[curIdx];
              const len = Math.hypot(u.x - v.x, u.y - v.y);
              if (len > 0.5 && len < 160) {
                const dMed = (u.dMed + v.dMed) * 0.5;
                u.adj.push({ to: curIdx, len, tier, dMed });
                v.adj.push({ to: prevIdx, len, tier, dMed });
              }
            }
            prevIdx = curIdx;
          }
        }
      };

      addRoadList(this.streamlines.majorRoads || [], 'major');
      addRoadList(this.streamlines.arterialRoads || [], 'arterial');
      addRoadList(this.streamlines.minorRoads || [], 'minor');

      // 在 16 个方位扇区中各选 1 个老城外缘的二级主干锚点（按真实边缘距离 dMed ∈ [24, 340]）
      const NSEC = 16;
      const anchors = [];
      for (let s = 0; s < NSEC; s++) {
        const a0 = (s / NSEC) * Math.PI * 2;
        const a1 = ((s + 1) / NSEC) * Math.PI * 2;
        let bestMajor = -1, bestMajorScore = Infinity;
        let bestArt = -1, bestArtScore = Infinity;
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          if (n.adj.length === 0) continue;
          if (n.ang < a0 || n.ang >= a1) continue;
          if (n.dMed < 24 || n.dMed > 360) continue;
          const score = Math.abs(n.dMed - 105);
          if (n.isMajor && score < bestMajorScore) {
            bestMajorScore = score;
            bestMajor = i;
          } else if (!n.isMajor && score < bestArtScore) {
            bestArtScore = score;
            bestArt = i;
          }
        }
        const pick = bestMajor >= 0 ? bestMajor : bestArt;
        if (pick >= 0) anchors.push(pick);
      }
      if (anchors.length < 4) return;

      const promotedEdgeKeys = new Set();
      const promotedPolylines = [];

      const runDijkstra = (startIdx, endIdx) => {
        const dist = new Float64Array(nodes.length).fill(Infinity);
        const prev = new Int32Array(nodes.length).fill(-1);
        const prevTier = new Array(nodes.length);
        const visited = new Uint8Array(nodes.length);
        dist[startIdx] = 0;
        const heap = [[0, startIdx]];
        const push = (d, u) => {
          heap.push([d, u]);
          let i = heap.length - 1;
          while (i > 0) {
            const p = (i - 1) >> 1;
            if (heap[p][0] <= heap[i][0]) break;
            const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp;
            i = p;
          }
        };
        const pop = () => {
          const top = heap[0];
          const last = heap.pop();
          if (heap.length > 0) {
            heap[0] = last;
            let i = 0;
            while (true) {
              let l = i * 2 + 1, r = l + 1, m = i;
              if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
              if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
              if (m === i) break;
              const tmp = heap[i]; heap[i] = heap[m]; heap[m] = tmp;
              i = m;
            }
          }
          return top;
        };
        while (heap.length > 0) {
          const [du, u] = pop();
          if (visited[u]) continue;
          visited[u] = 1;
          if (u === endIdx) break;
          if (du > 4200) break;
          const adj = nodes[u].adj;
          for (let i = 0; i < adj.length; i++) {
            const e = adj[i];
            if (visited[e.to]) continue;
            if (e.dMed < 16) continue;
            const tierMul = e.tier === 'major' ? 0.35 : (e.tier === 'arterial' ? 1.0 : 2.6);
            let bandMul = 1.0;
            if (e.dMed < 32) bandMul = 1.7;
            else if (e.dMed > 250) bandMul = 1.0 + Math.pow((e.dMed - 250) / 130, 2);
            const nd = du + e.len * tierMul * bandMul;
            if (nd < dist[e.to]) {
              dist[e.to] = nd;
              prev[e.to] = u;
              prevTier[e.to] = e.tier;
              push(nd, e.to);
            }
          }
        }
        if (prev[endIdx] < 0) return null;
        const path = [];
        let cur = endIdx;
        while (cur >= 0) {
          path.push({ idx: cur, tierFromPrev: prevTier[cur] });
          if (cur === startIdx) break;
          cur = prev[cur];
        }
        path.reverse();
        return path;
      };

      let linkedPairs = 0;
      for (let k = 0; k < anchors.length; k++) {
        const a = anchors[k];
        const b = anchors[(k + 1) % anchors.length];
        if (a === b) continue;
        const path = runDijkstra(a, b);
        if (!path || path.length < 2) continue;
        linkedPairs++;
        let curPts = [];
        const flush = () => {
          if (curPts.length >= 2) {
            promotedPolylines.push({
              pts: curPts,
              tier: 'major',
              isPerimeterMajor: true,
              _connectedToMain: true,
            });
          }
          curPts = [];
        };
        for (let i = 1; i < path.length; i++) {
          const u = path[i - 1].idx, v = path[i].idx;
          const tier = path[i].tierFromPrev;
          const ek = u < v ? `${u}-${v}` : `${v}-${u}`;
          if (tier !== 'major' && !promotedEdgeKeys.has(ek)) {
            promotedEdgeKeys.add(ek);
            if (curPts.length === 0) curPts.push({ x: nodes[u].x, y: nodes[u].y });
            curPts.push({ x: nodes[v].x, y: nodes[v].y });
          } else {
            flush();
          }
        }
        flush();
      }

      for (let i = 0; i < promotedPolylines.length; i++) {
        this.streamlines.majorRoads.push(promotedPolylines[i]);
      }
      this._perimeterMajorAdded = promotedPolylines.length;
      this._perimeterLinkedPairs = linkedPairs;
      this._perimeterAnchorCount = anchors.length;
    }

    _tagMainConnectedRoads() {
      if (!this.streamlines) return { all: [], isMainRoot: () => false, find: (x) => x };
      const lists = [this.streamlines.majorRoads, this.streamlines.arterialRoads, this.streamlines.minorRoads, this.highwayRoads || []];
      const all = [];
      for (let li = 0; li < lists.length; li++) {
        for (let i = 0; i < lists[li].length; i++) {
          all.push({ listIdx: li, road: lists[li][i], isMed: false });
        }
      }
      const modCount = all.length;
      for (let i = 0; i < this.builtMedRoads.length; i++) {
        const rd = this.builtMedRoads[i];
        all.push({
          listIdx: -1,
          road: { pts: [{ x: rd.ax, y: rd.ay }, { x: rd.bx, y: rd.by }] },
          isMed: true,
        });
      }
      if (!all.length) return { all, isMainRoot: () => false, find: (x) => x };

      // 3x3 邻域精确距离联合（dist <= 20m 视为路网连通，彻底消除网格边界漏连）
      const cell = 24;
      const grid = new Map();
      const addPt = (x, y, idx) => {
        const gx = Math.floor(x / cell);
        const gy = Math.floor(y / cell);
        const k = `${gx},${gy}`;
        let arr = grid.get(k);
        if (!arr) { arr = []; grid.set(k, arr); }
        arr.push({ x, y, idx });
      };

      const parent = new Int32Array(all.length);
      for (let i = 0; i < all.length; i++) parent[i] = i;
      const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
      const unite = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };

      const linkR2 = 20 * 20;
      for (let i = 0; i < all.length; i++) {
        const pts = all[i].road.pts;
        if (!pts || pts.length < 2) continue;
        for (let k = 0; k < pts.length; k++) {
          const px = pts[k].x, py = pts[k].y;
          const gx = Math.floor(px / cell);
          const gy = Math.floor(py / cell);
          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
              const arr = grid.get(`${gx + dx},${gy + dy}`);
              if (!arr) continue;
              for (let j = 0; j < arr.length; j++) {
                const it = arr[j];
                const ddx = px - it.x, ddy = py - it.y;
                if (ddx * ddx + ddy * ddy <= linkR2) {
                  unite(i, it.idx);
                }
              }
            }
          }
          addPt(px, py, i);
          // 较长路段补中点，防止跨格漏检 T 字路口
          if (k + 1 < pts.length) {
            const qx = pts[k + 1].x, qy = pts[k + 1].y;
            const d = Math.hypot(qx - px, qy - py);
            if (d > 22) {
              const steps = Math.min(8, Math.ceil(d / 16));
              for (let s = 1; s < steps; s++) {
                const t = s / steps;
                const mx = px + (qx - px) * t;
                const my = py + (qy - py) * t;
                const mgx = Math.floor(mx / cell), mgy = Math.floor(my / cell);
                for (let dx = -1; dx <= 1; dx++) {
                  for (let dy = -1; dy <= 1; dy++) {
                    const arr = grid.get(`${mgx + dx},${mgy + dy}`);
                    if (!arr) continue;
                    for (let j = 0; j < arr.length; j++) {
                      const it = arr[j];
                      const ddx = mx - it.x, ddy = my - it.y;
                      if (ddx * ddx + ddy * ddy <= linkR2) unite(i, it.idx);
                    }
                  }
                }
                addPt(mx, my, i);
              }
            }
          }
        }
      }

      // 找到包含中世纪古镇的最大主连通分量
      const compSize = new Map();
      const compHasMed = new Map();
      for (let i = 0; i < all.length; i++) {
        const r = find(i);
        compSize.set(r, (compSize.get(r) || 0) + 1);
        if (all[i].isMed) compHasMed.set(r, true);
      }

      let mainRoot = -1;
      let mainSize = -1;
      for (const [r, sz] of compSize.entries()) {
        if (compHasMed.get(r) && sz > mainSize) {
          mainSize = sz;
          mainRoot = r;
        }
      }
      if (mainRoot < 0) {
        for (const [r, sz] of compSize.entries()) {
          if (sz > mainSize) { mainSize = sz; mainRoot = r; }
        }
      }

      for (let i = 0; i < modCount; i++) {
        all[i].road._connectedToMain = (find(i) === mainRoot);
      }
      return { all, modCount, mainRoot, find };
    }

    /**
     * 严格清理所有未接入主城路网的游离孤岛道路（无论其含 5 段还是 30 段，彻底消除右上角等悬空路！）
     */
    pruneTinyModernIslands(strictFinal = true) {
      if (!this.streamlines) return;
      const { all, modCount, mainRoot, find } = this._tagMainConnectedRoads();
      if (!modCount) return;

      const nextLists = [[], [], [], []];
      for (let i = 0; i < modCount; i++) {
        const item = all[i];
        const ptsLen = item.road && item.road.pts ? item.road.pts.length : 0;
        if (ptsLen >= 2) {
          nextLists[item.listIdx].push(item.road);
        }
      }
      this.streamlines.majorRoads = nextLists[0];
      this.streamlines.arterialRoads = nextLists[1];
      this.streamlines.minorRoads = nextLists[2];
      this.highwayRoads = nextLists[3];
    }

    _stampModernRoadBirthSteps() {
      if (!this.streamlines) return;
      const lists = [this.streamlines.majorRoads, this.streamlines.arterialRoads, this.streamlines.minorRoads];
      for (let li = 0; li < lists.length; li++) {
        const arr = lists[li];
        for (let i = 0; i < arr.length; i++) {
          const rd = arr[i];
          const segCount = Math.max(0, (rd.pts ? rd.pts.length : 0) - 1);
          if (!rd._segBornSteps) rd._segBornSteps = [];
          while (rd._segBornSteps.length < segCount) {
            rd._segBornSteps.push(this.modernStepCount);
          }
        }
      }
    }

    _syncModernBuildings(isFinalPass = false) {
      if (!this.modernBldgGen || !this.streamlines) return;
      if (this.campusGen) {
        this.campusGen.syncActiveCampuses({
          modernWaveT: this.modernWaveT,
          streamlines: this.streamlines,
          bayField: this.bayField,
          isFinalPass,
        });
      }
      this.modernBldgGen.updateIncremental({
        majorRoads: this.streamlines.majorRoads,
        arterialRoads: this.streamlines.arterialRoads,
        minorRoads: this.streamlines.minorRoads,
        highwayRoads: this.highwayRoads || [],
        medRoads: this.builtMedRoads || [],
        medBuildings: this.builtMedBuildings || [],
        medBlocks: this.builtMedBlocks || [],
        hubs: this.modernHubs,
        bayField: this.bayField,
        isInsideMedievalCore: (x, y, r) => this.isInsideMedievalCore(x, y, r),
        isInsideCampus: (x, y, r) => this.campusGen ? this.campusGen.isPointInCampus(x, y, r) : false,
        modernWaveT: this.modernWaveT,
        modernStepCount: this.modernStepCount,
        isFinalPass,
      });
      this.builtModernBuildings = this.modernBldgGen.buildings;
      this.modernParks = this.modernBldgGen.parks;
      this.cbdCenters = this.modernBldgGen.cbdCenters || [];
      this.modernPlazas = this.modernBldgGen.plazas || [];
    }

    getVisibleCampuses() {
      if (!this.industrialized || !this.campusGen) return [];
      return this.campusGen.getVisibleCampuses(this.modernWaveT);
    }

    getAllModernRoads() {
      if (!this.streamlines) return [];
      return [
        ...this.streamlines.majorRoads,
        ...this.streamlines.arterialRoads,
        ...this.streamlines.minorRoads,
      ];
    }

    isComplete() {
      const allCaptured = this.frontier.getCapturedCount() >= this.frontier.sectorCount;
      return this.industrialized && this.modernWaveT >= 0.999 && (this._medProgress >= 0.999 || allCaptured);
    }

    _refreshStats() {
      const st = this.stats;
      st.medTotalBuildings = this.allMedBuildings.length;
      st.medBuiltBuildings = this.builtMedBuildings.length;
      st.medBuiltRoads = this.builtMedRoads.length;
      st.capturedSectors = this.frontier.getCapturedCount();
      const sc = this.frontier.getStitchCounts();
      st.majorStitches = sc.major;
      st.arterialStitches = sc.arterial;
      st.minorStitches = sc.minor;

      if (this.streamlines) {
        st.modernMajorRoads = this.streamlines.majorRoads.length;
        st.modernArterialRoads = this.streamlines.arterialRoads.length;
        st.modernMinorRoads = this.streamlines.minorRoads.length;
        let segs = 0;
        const countSegs = (arr) => {
          for (let i = 0; i < arr.length; i++) {
            const p = arr[i].pts;
            if (p && p.length > 1) segs += p.length - 1;
          }
        };
        countSegs(this.streamlines.majorRoads);
        countSegs(this.streamlines.arterialRoads);
        countSegs(this.streamlines.minorRoads);
        st.modernTotalSegments = segs;
        st.modernBuildings = this.builtModernBuildings.length;
      } else {
        st.modernMajorRoads = 0;
        st.modernArterialRoads = 0;
        st.modernMinorRoads = 0;
        st.modernTotalSegments = 0;
      }
    }

    runTerrainAudit() {
      let waterBldg = 0;
      for (let i = 0; i < this.builtMedBuildings.length; i++) {
        const b = this.builtMedBuildings[i];
        if (this.bayField.isRoadBlocked(b.cx, b.cy, 2)) waterBldg++;
      }
      let waterMedRd = 0;
      for (let i = 0; i < this.builtMedRoads.length; i++) {
        const r = this.builtMedRoads[i];
        if (this.bayField.isRoadBlocked(r.mx, r.my, 2)) waterMedRd++;
      }
      this.stats.waterOverlapBuildings = waterBldg;
      this.stats.waterOverlapMedRoads = waterMedRd;
      return {
        waterOverlapBuildings: waterBldg,
        waterOverlapMedRoads: waterMedRd,
        medBuiltBuildings: this.builtMedBuildings.length,
        medPostIndBuildings: this.stats.medPostIndBuildings,
        medFrozenBuildings: this.stats.medFrozenBuildings,
        capturedSectors: this.stats.capturedSectors,
        modernTotalSegments: this.stats.modernTotalSegments,
        majorStitches: this.stats.majorStitches,
        arterialStitches: this.stats.arterialStitches,
        minorStitches: this.stats.minorStitches,
      };
    }
  }

  global.CrossEraSimulation = CrossEraSimulation;
})(window);
