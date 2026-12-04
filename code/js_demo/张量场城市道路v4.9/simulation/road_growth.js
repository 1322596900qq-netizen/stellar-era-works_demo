/**
 * @file simulation/road_growth.js
 * @description 纯道路双时代「真·按月波前增量生长」模拟器（零建筑、零农田、零树木，100% 专注研究路网拓扑与演进）：
 * - 中世纪古城路网：稀疏非对称起步 → 初期打通 4 资源干道 + 2 农道 → 核心逐月加密 → 逐段砌筑非圆形石砌城墙（零穿墙、零突变）→ 城门外稀疏关厢与 4 村舒展；
 * - 现代 15km 多中心路网：中心十字大道起步 → 资金与需求驱动的非对称波前外扩 → 按需打通矿业/林业/石油高速与立交 → 多中心路网衔接；
 * - 双模式全程支持蓝图预览（plannedSegments）与玩家暂停划禁建区实时取消/绕开。
 * @version 3.0.0
 */
(function () {
  const FastSpatialHash = window.FastSpatialHash;

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function segIntersect(p1, p2, p3, p4) {
    const d1x = p2.x - p1.x, d1y = p2.y - p1.y;
    const d2x = p4.x - p3.x, d2y = p4.y - p3.y;
    const denom = d1x * d2y - d1y * d2x;
    if (Math.abs(denom) < 1e-6) return null;
    const t = ((p3.x - p1.x) * d2y - (p3.y - p1.y) * d2x) / denom;
    const u = ((p3.x - p1.x) * d1y - (p3.y - p1.y) * d1x) / denom;
    if (t >= 0 && t <= 1 && u >= 0.08 && u <= 0.92) {
      return { x: p1.x + t * d1x, y: p1.y + t * d1y, t, u };
    }
    return null;
  }

  class PureRoadGrowthSim {
    constructor(field, gen) {
      this.field = field;
      this.gen = gen;
      this._lastParams = { majorSep: 175, arterialSep: 92, minorSep: 50 };
      this._rng = mulberry32(2026);

      this.isMedieval = false;
      this.year = 1;
      this.month = 1;
      this.totalMonths = 1;
      this._dayAccum = 0;
      this.treasury = 90;
      this.monthlyIncome = 24;
      this.builtR = 0.06;
      this.horizonR = 0.09;

      this.activeCorridors = [];
      this.plannedSegments = [];
      this.timedRoads = [];
      this.timedHighways = [];
      this.timedInterchanges = [];
      this.tradeRoads = [];
      this.medievalWall = null;
      this.medievalGates = [];
      this.subcenters = [];
      this._corridorOrder = [];

      this._trackedRoadIds = new Set();
      this._activatedHubIndices = new Set([0]);
      this._unlockedHwIds = new Set();
      this._unlockedTradeHubIdx = new Set();
      this._farmRoadsBuilt = false;
      this._ruralPairsDone = new Set();
      this._allHwCandidates = [];
      this._allIcCandidates = [];
      this.roadGraph = new window.UnifiedRoadGraph();
      this._graphDirty = true;

      this._graphDirty = true;
      this.stats = {
        builtSegs: 0,
        plannedSegs: 0,
        highways: 0,
        tradeRoads: 0,
        diameterM: 200,
        stageLabel: '阶段 I · 十字路口起步',
      };
    }

    rebuildFromTensorField(params) {
      if (params) this._lastParams = { ...params };
      this._graphDirty = true;
      this._rng = mulberry32(this.field.seed + 77);
      this.field.cityScale = 1.0;
      this.field.farmlandRef = null;
      this.isMedieval = Boolean(this.field.isMedieval);

      this.year = 1;
      this.month = 1;
      this.totalMonths = 1;
      this._dayAccum = 0;

      this.activeCorridors = [];
      this.plannedSegments = [];
      this.timedRoads = [];
      this.timedHighways = [];
      this.timedInterchanges = [];
      this.tradeRoads = [];
      this.medievalWall = null;
      this.medievalGates = [];
      this.subcenters = [];
      this.field.subcentersRef = this.subcenters;
      this._corridorOrder = [];
      this.field.medievalWallRef = null;
      this.field.medievalTradeRoadsRef = [];

      this._trackedRoadIds = new Set();
      this._activatedHubIndices = new Set([0]);
      this._unlockedHwIds = new Set();
      this._unlockedTradeHubIdx = new Set();
      this._farmRoadsBuilt = false;

      if (this.field.playerPlan && this.field.playerPlan.roads) {
        for (const pr of this.field.playerPlan.roads) pr._hRegistered = false;
      }

      if (this.isMedieval) {
        this._initMedievalOnline(this._lastParams);
      } else {
        this._initModernOnline(this._lastParams);
      }
    }

    resetTime() {
      this.rebuildFromTensorField(this._lastParams);
    }

    _ingestPlanned(segs) {
      for (const s of segs) {
        this.plannedSegments.push(s);
        if (!this._trackedRoadIds.has(s.road.id)) {
          this._trackedRoadIds.add(s.road.id);
          this.timedRoads.push(s.road);
        }
      }
    }

    /** 玩家在暂停状态下划定禁建区后：立即取消被占用蓝图并实时绕开重算 */
    onPlayerPlanChanged() {
      let cancelled = 0;
      for (const s of this.plannedSegments) {
        if (s.a._pruned || s.b._pruned) { s.state = 'cancelled'; continue; }
        if (s.state !== 'planned') continue;
        const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
        if (this.field.inPlayerZone(mx, my, 4) || this.field.inPlayerZone(s.b.x, s.b.y, 4)) {
          s.state = 'cancelled';
          cancelled++;
        }
      }
      this.gen.injectPlayerPortalsHorizon();
      const extra = this.gen.expandHorizonTo(this.horizonR, this.activeCorridors);
      this._ingestPlanned(extra);
      this._graphDirty = true;
      this._updateStats();
      return cancelled;
    }

    stepDays(days) {
      this._dayAccum += days;
      let guard = 0;
      while (this._dayAccum >= 30 && guard < 6) {
        this._dayAccum -= 30;
        this.stepMonth();
        guard++;
      }
    }

    stepMonths(count) {
      const n = Math.max(1, Math.min(120, Math.round(count)));
      for (let i = 0; i < n; i++) this.stepMonth();
    }

    stepMonth() {
      this.totalMonths++;
      this.month++;
      if (this.month > 12) { this.month = 1; this.year++; }
      this._graphDirty = true;
      if (this.isMedieval) this._stepMedievalMonth();
      else this._stepModernMonth();
    }

    runOneShotFullMap() {
      this.rebuildFromTensorField(this._lastParams);
      const steps = this.isMedieval ? 42 : 38;
      for (let i = 0; i < steps; i++) this.stepMonth();
    }

    /* ===================== 1. 中世纪古城纯路网真增量引擎 ===================== */
    _initMedievalOnline(params) {
      this.treasury = 60;
      this.monthlyIncome = 18;
      this.builtR = 0.128;
      this.horizonR = 0.175;

      const hubs = this.field.hubs || [];
      this._corridorOrder = [];
      for (let i = 1; i < hubs.length; i++) this._corridorOrder.push(i);
      for (let i = this._corridorOrder.length - 1; i > 0; i--) {
        const j = Math.floor(this._rng() * (i + 1));
        const tmp = this._corridorOrder[i]; this._corridorOrder[i] = this._corridorOrder[j]; this._corridorOrder[j] = tmp;
      }
      if (this._corridorOrder.length > 0) {
        const h1 = hubs[this._corridorOrder[0]];
        this.activeCorridors.push({ x: h1.x, y: h1.y, weight: 0.88, hubIdx: this._corridorOrder[0], activatedHub: false });
      }
      if (this._corridorOrder.length > 1) {
        const h2 = hubs[this._corridorOrder[1]];
        this.activeCorridors.push({ x: h2.x, y: h2.y, weight: 0.45, hubIdx: this._corridorOrder[1], activatedHub: false });
      }

      this.gen.initHorizonOnline(params || { majorSep: 96, arterialSep: 54, minorSep: 28 });
      this._ingestPlanned(this.gen.expandHorizonTo(this.horizonR, this.activeCorridors));
      this._commitMedievalSegments();
      this._updateStats();
    }

    _commitMedievalSegments() {
      const mw = this.field.medievalWallRef;
      for (const s of this.plannedSegments) {
        if (s.state !== 'planned') continue;
        const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
        if (this.field.inPlayerZone(mx, my, 4)) { s.state = 'cancelled'; continue; }
        const ws = this.gen.getWaveScore(mx, my, s.tier, this.activeCorridors);
        if (ws > this.builtR) continue;

        const dCore = Math.hypot(mx, my);
        if (dCore > 240 && s.tier !== 'major' && !s.hitCross && !this.gen.hasCrossRoadNear(mx, my, s.road.id, 72)) {
          continue;
        }
        if (mw && mw.innerPoly && mw.outerPoly) {
          const aIn = window.PolyClip.pointInConvexPoly(s.a.x, s.a.y, mw.innerPoly);
          const bIn = window.PolyClip.pointInConvexPoly(s.b.x, s.b.y, mw.innerPoly);
          const aOut = window.PolyClip.pointInConvexPoly(s.a.x, s.a.y, mw.outerPoly);
          const bOut = window.PolyClip.pointInConvexPoly(s.b.x, s.b.y, mw.outerPoly);
          if (aIn !== bIn || (!aIn && aOut) || (!bIn && bOut)) { s.state = 'cancelled'; continue; }
          if (!aIn) {
            let dOuterHub = 1e9;
            for (let hi = 1; hi < this.field.hubs.length; hi++) {
              const dh = Math.hypot(mx - this.field.hubs[hi].x, my - this.field.hubs[hi].y);
              if (dh < dOuterHub) dOuterHub = dh;
            }
            let nearGateSuburb = false;
            for (const g of this.medievalGates) {
              if (Math.hypot(mx - (g.x + g.nx * 90), my - (g.y + g.ny * 90)) < 175) { nearGateSuburb = true; break; }
            }
            const inOuterSkirt = dCore < 515 && s.tier === 'major';
            if (dOuterHub > 250 && !nearGateSuburb && !inOuterSkirt) { s.state = 'cancelled'; continue; }
          }
        }

        s.state = 'built';
        s.a.birthT = 0; s.b.birthT = 0;
        s.a.state = 'built'; s.b.state = 'built';
      }
    }

    _unlockEarlyMedievalTradeRoad(hubIdx) {
      if (this._unlockedTradeHubIdx.has(hubIdx)) return;
      const oh = this.field.hubs[hubIdx];
      if (!oh) return;
      this._unlockedTradeHubIdx.add(hubIdx);

      const dirLen = Math.hypot(oh.x, oh.y) || 1;
      const ux = oh.x / dirLen, uy = oh.y / dirLen;
      const startX = ux * 95, startY = uy * 95;
      const endX = oh.x + ux * 75, endY = oh.y + uy * 75;
      const pts = [];
      const steps = 18;
      const dx = endX - startX, dy = endY - startY;
      const len = Math.hypot(dx, dy) || 1;
      const px = -dy / len, py = dx / len;
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const bend = Math.sin(f * Math.PI) * 34 * (hubIdx % 2 === 0 ? 1 : -1);
        pts.push({ x: startX + dx * f + px * bend, y: startY + dy * f + py * bend, birthT: 0 });
      }
      this.tradeRoads.push({ birthT: 0, pts, hubIdx, kind: 'resource' });
      this.field.medievalTradeRoadsRef = this.tradeRoads;

      this._activatedHubIndices.add(hubIdx);
      const existing = this.activeCorridors.find((c) => c.hubIdx === hubIdx);
      if (existing) { existing.weight = 1.0; existing.activatedHub = true; }
      else this.activeCorridors.push({ x: oh.x, y: oh.y, weight: 1.0, hubIdx, activatedHub: true });
      this.gen.activateHubHorizon(oh);
    }

    _buildMedievalFarmAccessRoads() {
      if (this._farmRoadsBuilt) return;
      this._farmRoadsBuilt = true;
      // 自动寻找当前随机资源小村之间的 2 个最大空旷角度扇区，绝不与任意资源干道并行重叠！
      const hubAngles = [];
      for (let i = 1; i < (this.field.hubs || []).length; i++) {
        hubAngles.push(Math.atan2(this.field.hubs[i].y, this.field.hubs[i].x));
      }
      hubAngles.sort((a, b) => a - b);
      const gaps = [];
      for (let i = 0; i < hubAngles.length; i++) {
        const a1 = hubAngles[i];
        const a2 = i + 1 < hubAngles.length ? hubAngles[i + 1] : hubAngles[0] + Math.PI * 2;
        gaps.push({ mid: a1 + (a2 - a1) * 0.5, span: a2 - a1 });
      }
      gaps.sort((a, b) => b.span - a.span);
      const farmAngles = gaps.slice(0, 2).filter((g) => g.span > 0.72).map((g) => g.mid);
      if (!farmAngles.length) farmAngles.push(-1.54);
      for (let fi = 0; fi < farmAngles.length; fi++) {
        const ang = farmAngles[fi];
        const ux = Math.cos(ang), uy = Math.sin(ang);
        const px = -uy, py = ux;
        const pts = [];
        for (let s = 0; s <= 12; s++) {
          const f = s / 12;
          const r = 110 + f * 640;
          const bend = Math.sin(f * Math.PI) * 24 * (fi === 0 ? 1 : -1);
          pts.push({ x: ux * r + px * bend, y: uy * r + py * bend, birthT: 0 });
        }
        this.tradeRoads.push({ birthT: 0, pts, hubIdx: -1, kind: 'farm' });
      }
      this.field.medievalTradeRoadsRef = this.tradeRoads;
    }

    _buildDynamicNonCircularMedievalWall() {
      const rng = this._rng;
      const sides = this.field.wallSidesCount || 10;
      const wallAxis = this.field.wallAxisAngle !== undefined ? this.field.wallAxisAngle : 0.65;
      const sectorR = new Array(sides).fill(0);
      for (const s of this.plannedSegments) {
        if (s.state !== 'built') continue;
        const d = Math.hypot(s.b.x, s.b.y);
        if (d > 345) continue;
        let a = Math.atan2(s.b.y, s.b.x);
        if (a < 0) a += Math.PI * 2;
        const idx = Math.floor((a / (Math.PI * 2)) * sides) % sides;
        if (d > sectorR[idx]) sectorR[idx] = d;
      }

      const wallVerts = [];
      for (let i = 0; i < sides; i++) {
        const prev = sectorR[(i + sides - 1) % sides];
        const cur = sectorR[i];
        const next = sectorR[(i + 1) % sides];
        const a = (i / sides) * Math.PI * 2 + 0.16;
        const asymTarget = 268 + Math.cos((a - wallAxis) * 2) * 76 + Math.sin((a + wallAxis) * 3) * 26;
        const measured = Math.max(cur, (prev + next) * 0.44);
        const r = Math.max(205, Math.min(390, Math.max(asymTarget * 0.85, Math.min(asymTarget + 22, measured + 26)) + (rng() - 0.5) * 12));
        wallVerts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
      }

      const sortedPts = wallVerts.slice().sort((p, q) => p.x === q.x ? p.y - q.y : p.x - q.x);
      const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
      const lo = [], hi = [];
      for (const p of sortedPts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
      for (let i = sortedPts.length - 1; i >= 0; i--) { const p = sortedPts[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
      lo.pop(); hi.pop();
      const convexVerts = lo.concat(hi);
      if (convexVerts.length >= 6) {
        wallVerts.length = 0;
        for (const v of convexVerts) wallVerts.push(v);
      }
      const wallSides = wallVerts.length;
      const avgRadius = wallVerts.reduce((acc, v) => acc + Math.hypot(v.x, v.y), 0) / wallSides;

      const usedEdges = new Set();
      this.medievalGates = [];
      for (let ti = 0; ti < this.tradeRoads.length; ti++) {
        const tr = this.tradeRoads[ti];
        let hitEdge = -1, hitPt = null;
        for (let pi = 0; pi < tr.pts.length - 1 && hitEdge < 0; pi++) {
          for (let ei = 0; ei < wallSides; ei++) {
            if (usedEdges.has(ei)) continue;
            const res = segIntersect(tr.pts[pi], tr.pts[pi + 1], wallVerts[ei], wallVerts[(ei + 1) % wallSides]);
            if (res) { hitEdge = ei; hitPt = res; break; }
          }
        }
        if (hitEdge < 0) {
          const endPt = tr.pts[tr.pts.length - 1];
          const targetAng = Math.atan2(endPt.y, endPt.x);
          let bestDiff = 1e9;
          for (let ei = 0; ei < wallSides; ei++) {
            if (usedEdges.has(ei)) continue;
            const a = wallVerts[ei], b = wallVerts[(ei + 1) % wallSides];
            const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
            let diff = Math.abs(Math.atan2(my, mx) - targetAng);
            if (diff > Math.PI) diff = Math.PI * 2 - diff;
            if (diff < bestDiff) { bestDiff = diff; hitEdge = ei; hitPt = { x: mx, y: my }; }
          }
        }
        if (hitEdge >= 0 && hitPt) {
          usedEdges.add(hitEdge);
          const a = wallVerts[hitEdge], b = wallVerts[(hitEdge + 1) % wallSides];
          const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          const tx = (b.x - a.x) / len, ty = (b.y - a.y) / len;
          let nx = -ty, ny = tx;
          if (nx * hitPt.x + ny * hitPt.y < 0) { nx = -nx; ny = -ny; }
          this.medievalGates.push({ edgeIdx: hitEdge, hubIdx: tr.hubIdx, x: hitPt.x, y: hitPt.y, tx, ty, nx, ny, gateWidth: 42 });
        }
      }

      const innerPoly = window.PolyClip.insetConvexPoly(wallVerts, 14);
      const outerPoly = window.PolyClip.insetConvexPoly(wallVerts, -14);
      this.medievalWall = { birthT: 0, verts: wallVerts, avgRadius, gates: this.medievalGates, builtSides: 1 };
      this.field.medievalWallRef = { verts: wallVerts, innerPoly, outerPoly, gates: this.medievalGates };

      this._clipMedievalRoadsByWall(innerPoly, outerPoly);
      for (const g of this.medievalGates) {
        this.gen.activateHubHorizon({ x: g.x + g.nx * 88, y: g.y + g.ny * 88, role: 'suburb' });
      }
    }

    _clipMedievalRoadsByWall(innerPoly, outerPoly) {
      const isOutsideMasonry = (x, y) => !window.PolyClip.pointInConvexPoly(x, y, outerPoly);
      const newTimedRoads = [];
      for (const r of this.timedRoads) {
        if (!r.pts || r.pts.length < 2) continue;
        let curZone = 0, curPts = [];
        const flush = () => {
          if (curPts.length >= 2) newTimedRoads.push({ id: this.gen.nextStreamId++, tier: r.tier, pts: curPts });
          curPts = [];
        };
        for (const p of r.pts) {
          const z = window.PolyClip.pointInConvexPoly(p.x, p.y, innerPoly) ? 1 : (isOutsideMasonry(p.x, p.y) ? 2 : 0);
          if (z === 0) { flush(); curZone = 0; }
          else if (z !== curZone) { flush(); curZone = z; curPts.push(p); }
          else curPts.push(p);
        }
        flush();
      }
      this.timedRoads = newTimedRoads;

      for (const s of this.plannedSegments) {
        if (s.state === 'cancelled') continue;
        const aIn = window.PolyClip.pointInConvexPoly(s.a.x, s.a.y, innerPoly);
        const bIn = window.PolyClip.pointInConvexPoly(s.b.x, s.b.y, innerPoly);
        if (aIn && bIn) continue;
        if (!aIn && !bIn && isOutsideMasonry(s.a.x, s.a.y) && isOutsideMasonry(s.b.x, s.b.y)) continue;
        s.state = 'cancelled';
      }
    }

    _stepMedievalMonth() {
      for (let k = 0; k < this._corridorOrder.length; k++) {
        const hIdx = this._corridorOrder[k];
        if (this.totalMonths >= 3 + k * 3 && !this._unlockedTradeHubIdx.has(hIdx)) {
          this._unlockEarlyMedievalTradeRoad(hIdx);
        }
      }
      if (this.totalMonths >= 8 && !this._farmRoadsBuilt) this._buildMedievalFarmAccessRoads();

      const maxHorizon = this.medievalWall ? 0.72 : 0.46;
      const slowDown = this.builtR > 0.40 ? 0.45 : 1.0;
      const stepDelta = 0.015 * slowDown;
      if (this.builtR < maxHorizon) {
        this.builtR = Math.min(maxHorizon, this.builtR + stepDelta);
        this.horizonR = Math.min(maxHorizon + 0.048, this.builtR + 0.042);
      }

      this._ingestPlanned(this.gen.expandHorizonTo(this.horizonR, this.activeCorridors));
      this._commitMedievalSegments();

      if (!this.medievalWall && this.totalMonths >= 20) {
        this._buildDynamicNonCircularMedievalWall();
      } else if (this.medievalWall && this.medievalWall.builtSides < this.medievalWall.verts.length) {
        this.medievalWall.builtSides = Math.min(this.medievalWall.verts.length, this.medievalWall.builtSides + 2);
      }
      this._updateStats();
    }

    /* ===================== 2. 现代 15km 多中心纯路网真增量引擎 ===================== */
    _initModernOnline(params) {
      this._allHwCandidates = (this.field.highways || []).map((hw) => ({
        id: hw.id, kind: hw.kind, purpose: hw.purpose || '快速通道', pts: hw.pts, built: false,
      }));
      this._allIcCandidates = (this.field.interchanges || []).map((ic) => {
        ic.built = false;
        return { ...ic, built: false };
      });
      this.field.highwayPull = 0.0;

      this.treasury = 90;
      this.monthlyIncome = 24;
      this.builtR = 0.055;
      this.horizonR = 0.082;

      const hubs = this.field.hubs || [];
      this._corridorOrder = [];
      for (let i = 1; i < hubs.length; i++) this._corridorOrder.push(i);
      for (let i = this._corridorOrder.length - 1; i > 0; i--) {
        const j = Math.floor(this._rng() * (i + 1));
        const tmp = this._corridorOrder[i]; this._corridorOrder[i] = this._corridorOrder[j]; this._corridorOrder[j] = tmp;
      }
      if (this._corridorOrder.length > 0) {
        const h1 = hubs[this._corridorOrder[0]];
        this.activeCorridors.push({ x: h1.x, y: h1.y, weight: 0.80, hubIdx: this._corridorOrder[0], activatedHub: false });
      }

      this.gen.initHorizonOnline(params || { majorSep: 175, arterialSep: 92, minorSep: 50 });
      this._ingestPlanned(this.gen.expandHorizonTo(this.horizonR, this.activeCorridors));
      this._commitModernSegments();
      this._updateStats();
    }

    _unlockModernHighwayForHub(hubIdx) {
      const hubs = this.field.hubs || [];
      const hub = hubs[hubIdx];
      if (!hub) return false;
      let bestHw = null, bestD = 1e9;
      for (const hw of this._allHwCandidates) {
        if (hw.built) continue;
        let minD = 1e9;
        for (const p of hw.pts) {
          const d = Math.hypot(p.x - hub.x, p.y - hub.y);
          if (d < minD) minD = d;
        }
        if (minD < bestD) { bestD = minD; bestHw = hw; }
      }
      // 即使该小镇共用已建高速或距离略远，也必须确保其走廊与中心街网被激活（绝不出现 0 路网死镇！）
      if (bestHw && bestD <= 1500) {

      bestHw.built = true;
      this._unlockedHwIds.add(bestHw.id);
      this.timedHighways.push({ id: bestHw.id, kind: bestHw.kind, purpose: bestHw.purpose, pts: bestHw.pts, birthT: 0 });
      this.field.highwayPull = Math.min(0.68, this.field.highwayPull + 0.22);

      for (const ic of this._allIcCandidates) {
        if (ic.built) continue;
        let touches = false;
        for (const p of bestHw.pts) {
          if (Math.hypot(p.x - ic.x, p.y - ic.y) < 150) { touches = true; break; }
        }
        if (touches) {
          ic.built = true;
          this.timedInterchanges.push({ ...ic, birthT: 0 });
        }
      }

      } else if (!this.timedHighways.some((hw) => hw.pts.some((p) => Math.hypot(p.x - hub.x, p.y - hub.y) < 900))) {
        // 若周边暂无直连高速，自动补修一条主城至该小镇的直连高速
        this.timedHighways.push({
          id: `hw_direct_${hubIdx}`, kind: 'radial', purpose: `${hub.label}直连高速`,
          pts: [{ x: 0, y: 0 }, { x: hub.x * 0.5, y: hub.y * 0.5 }, { x: hub.x, y: hub.y }],
          birthT: 0,
        });
      }

      this._activatedHubIndices.add(hubIdx);
      const ex = this.activeCorridors.find((c) => c.hubIdx === hubIdx);
      if (ex) { ex.weight = 1.0; ex.activatedHub = true; }
      else this.activeCorridors.push({ x: hub.x, y: hub.y, weight: 1.0, hubIdx, activatedHub: true });
      this.gen.activateHubHorizon(hub);
      return true;
    }

    _commitModernSegments() {
      for (const s of this.plannedSegments) {
        if (s.state !== 'planned') continue; // 已建路段永久锁定，绝不回退或闪烁！
        if (s.a._pruned || s.b._pruned) { s.state = 'cancelled'; continue; }
        const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
        if (this.field.inPlayerZone(mx, my, 4)) { s.state = 'cancelled'; continue; }
        const ws = this.gen.getWaveScore(mx, my, s.tier, this.activeCorridors);
        if (ws > this.builtR) continue;
        const dCore = Math.hypot(mx, my);
        if (dCore > 900 && s.tier !== 'major' && !s.hitCross && !this.gen.hasCrossRoadNear(mx, my, s.road.id, 115)) {
          continue;
        }
        s.state = 'built';
        s.a.birthT = 0; s.b.birthT = 0;
        s.a.state = 'built'; s.b.state = 'built';
      }
    }

    _stepModernMonth() {
      const connectedRes = this._activatedHubIndices.size - 1;
      this.monthlyIncome = 24 + connectedRes * 32 + Math.round(this.totalMonths * 2.5);
      this.treasury += this.monthlyIncome;

      // 按随机先发顺序依次打通 3~6 个远郊资源小镇高速与本地路网
      for (let k = 0; k < this._corridorOrder.length; k++) {
        const hIdx = this._corridorOrder[k];
        if (this.totalMonths >= 4 + k * 3 && !this._activatedHubIndices.has(hIdx)) {
          this._unlockModernHighwayForHub(hIdx);
        }
      }
      // 现代城市发展到一定规模后自然涌现 2~4 个副中心（但主中心永远保持最大最密！）
      this._maybeSpawnModernSubcenter();
      if (this.totalMonths >= 26) {
        for (const hw of this._allHwCandidates) {
          if (!hw.built) {
            hw.built = true;
            this.timedHighways.push({ id: hw.id, kind: hw.kind, purpose: hw.purpose, pts: hw.pts, birthT: 0 });
            break;
          }
        }
      }

      // 到达 10km 稳态后温和减速，保持外围稀疏触角感，不硬切圆饼
      const slowDown = this.builtR > 0.62 ? 0.42 : 1.0;
      const delta = 0.022 * slowDown;
      if (this.builtR < 0.88) {
        this.builtR = Math.min(0.88, this.builtR + delta);
        this.horizonR = Math.min(0.94, this.builtR + 0.055);
      }

      this._ingestPlanned(this.gen.expandHorizonTo(this.horizonR, this.activeCorridors));
      this._commitModernSegments();
      this._updateStats();
    }

    /**
     * 现代城市发展到一定规模后，在主城外环（1.5km~2.9km）动态涌现 2~4 个副中心，
     * 同时保证主中心（0,0）永远是最大核心。
     * @private
     */
    _maybeSpawnModernSubcenter() {
      const mpSub = this.field.morphParams && this.field.morphParams.subcenterMax;
      const targetMax = mpSub !== undefined ? mpSub : (2 + (this.field.seed % 3));
      if (this.subcenters.length >= targetMax) return;
      if (this.totalMonths < 11 + this.subcenters.length * 6) return;

      const names = ['✦ 商业副中心', '✦ 科技副中心', '✦ 枢纽副中心', '✦ 新城副中心'];
      const candidates = [];
      for (const ic of this.timedInterchanges) {
        const d = Math.hypot(ic.x, ic.y);
        if (d >= 1350 && d <= 2950) candidates.push({ x: ic.x, y: ic.y });
      }
      // 兜底：若外环立交较少，则沿已激活走廊的中段（1.7km~2.5km）选址
      for (const c of this.activeCorridors) {
        if (c.hubIdx > 0) {
          const d = Math.hypot(c.x, c.y) || 1;
          const r = 1750 + this._rng() * 750;
          candidates.push({ x: (c.x / d) * r, y: (c.y / d) * r });
        }
      }
      for (const cand of candidates) {
        if (this.field.inPlayerZone(cand.x, cand.y, 40)) continue;
        let tooClose = false;
        for (const sc of this.subcenters) {
          if (Math.hypot(sc.x - cand.x, sc.y - cand.y) < 1550) { tooClose = true; break; }
        }
        if (tooClose) continue;
        const idx = this.subcenters.length;
        const sc = {
          x: Math.round(cand.x),
          y: Math.round(cand.y),
          label: names[idx % names.length],
          weight: Number((0.56 + this._rng() * 0.14).toFixed(2)), // 严格低于主中心 1.0！
        };
        this.subcenters.push(sc);
        this.gen.activateHubHorizon({ x: sc.x, y: sc.y, role: 'subcenter' });
        break;
      }
    }

    _updateStats() {
      this._graphDirty = true;
      let builtSegs = 0, plannedSegs = 0, maxR = 140;
      for (const s of this.plannedSegments) {
        if (s.a._pruned || s.b._pruned) { s.state = 'cancelled'; continue; }
        if (s.state === 'built') {
          builtSegs++;
          const d = Math.hypot(s.b.x, s.b.y);
          if (d > maxR) maxR = d;
        } else if (s.state === 'planned') {
          plannedSegs++;
        }
      }
      const diamM = Math.round(maxR * 2);
      let stageLabel = '';
      if (this.isMedieval) {
        if (this.medievalWall && this.medievalWall.builtSides >= this.medievalWall.verts.length) {
          stageLabel = '🏰 阶段 IV · 非圆石墙合龙 + 稀疏关厢与四村路网';
        } else if (this.medievalWall) {
          stageLabel = `🏰 阶段 III · 非圆石墙逐段修筑中 (${this.medievalWall.builtSides}/${this.medievalWall.verts.length})`;
        } else if (this.totalMonths >= 12) {
          stageLabel = '🏰 阶段 II · 城心微巷加密 + 贸易干道连通';
        } else {
          stageLabel = '🏰 阶段 I · 稀疏非对称起步 + 探索干道';
        }
      } else {
        const km = diamM >= 1000 ? `${(diamM / 1000).toFixed(1)}km` : `${diamM}m`;
        if (this.subcenters.length >= 2) stageLabel = `🏙 阶段 IV · 主核+${this.subcenters.length}副中心多核路网 (${km})`;
        else if (this._activatedHubIndices.size >= 2) stageLabel = `🏙 阶段 III · 资源走廊高速贯通 + 小镇联动 (${km})`;
        else if (this.totalMonths >= 4) stageLabel = `🏙 阶段 II · 主城干道网非对称外扩 (${km})`;
        else stageLabel = `🏙 阶段 I · 十字大道起步 (${km})`;
      }
      this.stats = {
        builtSegs,
        plannedSegs,
        highways: this.timedHighways.length,
        tradeRoads: this.tradeRoads.length,
        diameterM: diamM,
        stageLabel,
      };
    }

    ensureRoadGraph() {
      if (this._graphDirty) {
        this.roadGraph.buildFromSim(this);
        this._graphDirty = false;
      }
      return this.roadGraph;
    }

    findPath(startPt, endPt) {
      this.ensureRoadGraph();
      return this.roadGraph.findPath(startPt, endPt);
    }

    exportRoadJSON() {
      this.ensureRoadGraph();
      return {
        lab: 'tensor_roads_lab_v3',
        era: this.isMedieval ? 'medieval' : 'modern',
        year: this.year,
        month: this.month,
        diameterM: this.stats.diameterM,
        highways: this.timedHighways.map((h) => ({ id: h.id, kind: h.kind, pts: h.pts })),
        tradeRoads: this.tradeRoads.map((t) => ({ kind: t.kind, pts: t.pts })),
        wall: this.medievalWall ? { verts: this.medievalWall.verts, gates: this.medievalGates } : null,
        roads: this.timedRoads.map((r) => ({ tier: r.tier, pts: r.pts.filter((p) => p.state === 'built') })).filter((r) => r.pts.length >= 2),
        graph: { nodes: this.roadGraph.nodes, edges: this.roadGraph.edges },
      };
    }
  }

  window.PureRoadGrowthSim = PureRoadGrowthSim;
})();
