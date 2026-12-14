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
      this.industrialTriggerPct = Math.max(30, Math.min(100, opts.industrialTriggerPct ?? 50));
      this.medievalSlowFactor = opts.medievalSlowFactor ?? 0.22;
      this.worldSizeM = 4800;

      this.terrain = null;
      this.bayField = null;
      this.tensorField = null;
      this.streamlines = null;
      this._finalPruned = false;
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
      this.tensorField.addHub(0, 0, 920, 1.0, {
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
        if (d < 820 || d > 1900) return false;
        for (const h of this.modernHubs) {
          if (Math.hypot(h.x - sx, h.y - sy) < 760) return false;
        }
        const idx = this.modernHubs.length;
        const hub = {
          x: Math.round(sx),
          y: Math.round(sy),
          radius: 860,
          strength: 0.96,
          role: roles[idx % roles.length],
          era: 'modern_far',
          label: hubLabels[idx % hubLabels.length],
          kind: kind || 'inland',
          // 严格错峰时序启动：第 1 枢纽（0.02）先单侧起势，随后第 2/3/4 枢纽在 0.28 / 0.54 / 0.76 依次接棒！
          startT: idx === 0 ? 0.14 : (idx === 1 ? 0.36 : (idx === 2 ? 0.58 : 0.78)),
          angle: Math.atan2(sy, sx),
        };
        this.tensorField.addHub(hub.x, hub.y, hub.radius, hub.strength, hub);
        this.modernHubs.push(hub);
        return true;
      };

      // 先从 BFS 连通卫星点沿走廊拉近添加
      for (let i = 0; i < satSpots.length && this.modernHubs.length < 4; i++) {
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
      for (let oi = 0; oi < sweepOffsets.length && this.modernHubs.length < 4; oi++) {
        const ang = baseAng + sweepOffsets[oi] + (rngFb() - 0.5) * 0.22;
        for (const dist of [1180, 1420, 960, 1650]) {
          const sx = Math.cos(ang) * dist;
          const sy = Math.sin(ang) * dist;
          if (tryAddHub(sx, sy, 'inland')) break;
        }
      }

      this.tensorField.morphParams = {
        mainRadiusScale: 1.35,
        mainFalloff: 0.88,
        satRadiusScale: 1.22,
        satFalloff: 0.95,
        funnelStrength: 0.42,
        funnelNearW: 620,
        funnelFarW: 420,
        majorMinD: 0.08,
        arterialMinD: 0.26,
        minorMinD: 0.40,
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
      this.tensorField.isInsideMedievalCore = (wx, wy) => this.isInsideMedievalCore(wx, wy);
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

    isInsideMedievalCore(wx, wy, radius = 24) {
      if (!this._medBldgCells || this._medBldgCells.size === 0) return false;
      const cs = this._medCellSize || 36;
      const gx = Math.floor(wx / cs);
      const gy = Math.floor(wy / cs);
      const r2 = radius * radius;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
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

      // 优先激活第 0 个工业枢纽 + 面向该枢纽的首批古镇扇区（单侧率先接管并同级焊接 2/3/4 级道路！）
      if (this.modernHubs.length > 0) {
        const firstHub = this.modernHubs[0];
        this.streamlines.activateHubHorizon(firstHub);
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
        if (this._medProgress < 1.0) {
          const slowDelta = baseMedDelta * this.medievalSlowFactor;
          this._advanceMedievalTo(Math.min(1.0, this._medProgress + slowDelta));
        }

        this.modernStepCount++;
        // 受控时序推进：现代扩张波前匀速增长（~175步走完 0.03->1.0），告别单帧爆发！
        this.modernWaveT = Math.min(1.0, this.modernWaveT + 0.0044 * speedMul);

        // 随 modernWaveT 错峰激活其余周围工业枢纽（先东、再北、再西，逐步把四周全铺开！）
        for (let i = 0; i < this.modernHubs.length; i++) {
          if (!this.activeHubIndices.has(i) && this.modernWaveT >= this.modernHubs[i].startT) {
            const hb = this.modernHubs[i];
            this.streamlines.activateHubHorizon(hb);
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
          major: Math.max(3, Math.round(9 * speedMul)),
          arterial: Math.max(4, Math.round(13 * speedMul)),
          minor: Math.max(6, Math.round(24 * speedMul)),
          maxLaunch: Math.max(2, Math.round(4 * speedMul)),
          tipStepCap: 2,
          maxRounds: 1,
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
          this.pruneTinyModernIslands();
        }
        this._updateMedievalAsphaltUpgrade();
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
    pruneTinyModernIslands() {
      if (!this.streamlines) return;
      const lists = [this.streamlines.majorRoads, this.streamlines.arterialRoads, this.streamlines.minorRoads];
      const all = [];
      for (let li = 0; li < lists.length; li++) {
        for (let i = 0; i < lists[li].length; i++) {
          all.push({ listIdx: li, road: lists[li][i] });
        }
      }
      if (!all.length) return;
      const cell = 28;
      const grid = new Map();
      const addG = (x, y, idx) => {
        const k = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
        let arr = grid.get(k);
        if (!arr) { arr = []; grid.set(k, arr); }
        arr.push(idx);
      };
      for (let i = 0; i < all.length; i++) {
        const pts = all[i].road.pts;
        if (!pts) continue;
        for (let k = 0; k < pts.length; k++) addG(pts[k].x, pts[k].y, i);
      }

      const parent = new Int32Array(all.length);
      for (let i = 0; i < all.length; i++) parent[i] = i;
      const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
      const unite = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };

      for (const arr of grid.values()) {
        for (let i = 1; i < arr.length; i++) unite(arr[0], arr[i]);
      }

      const compSegs = new Map();
      for (let i = 0; i < all.length; i++) {
        const r = find(i);
        const segs = Math.max(0, (all[i].road.pts ? all[i].road.pts.length : 1) - 1);
        compSegs.set(r, (compSegs.get(r) || 0) + segs);
      }

      const keepFlag = new Uint8Array(all.length);
      for (let i = 0; i < all.length; i++) {
        const r = find(i);
        if ((compSegs.get(r) || 0) >= 12 || all[i].road.isSeamWeld) keepFlag[i] = 1;
      }

      const nextLists = [[], [], []];
      for (let i = 0; i < all.length; i++) {
        if (keepFlag[i]) nextLists[all[i].listIdx].push(all[i].road);
      }
      this.streamlines.majorRoads = nextLists[0];
      this.streamlines.arterialRoads = nextLists[1];
      this.streamlines.minorRoads = nextLists[2];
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
