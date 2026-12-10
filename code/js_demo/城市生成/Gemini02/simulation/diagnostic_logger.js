/**
 * @file simulation/diagnostic_logger.js
 * @description v10.5.0 完全解耦的城建蓝图/路网/时序诊断日志器（默认关闭，零性能开销）。
 * 支持通过 UI 开关或脚本开启，自动审计三项核心不变量：
 *   1) 全量紫色未规划蓝图几何不可变性（mutatedGeomCount === 0, vanishedPlannedCount === 0）
 *   2) 二级骨架优先连通与三级支路区域规划准入（orphanTier3Count === 0, tier3InterTownCount === 0）
 *   3) 主城区 >= 65% 成熟度 + 新旧双工业区就绪后才爆发式规划新区（subcenterBefore65Count === 0）
 */
(function () {
  class CityDiagnosticLogger {
    constructor() {
      this.enabled = false; // 默认关闭，避免常态运行时产生任何内存与遍历开销
      this.records = [];
      this._seenGeom = new Map(); // uid -> "ax,ay,bx,by,tier"
      this._seenUnbuilt = new Set(); // uids that were planned in previous audit
      this._archivedBuiltUids = new Set(); // [OPEN-08] 跨 T05->T06 正常建成并归档进 medievalRoadsArchive 的 uid，消除假阳性
      this._lastEra = null;
      this.summary = {
        totalAudits: 0,
        totalMutatedGeom: 0,
        totalVanishedPlanned: 0,
        totalOrphanTier3: 0,
        totalTier3InterTown: 0,
        subcenterBefore65Violations: 0,
        oldIndustrialLostCount: 0,
        maxVoidTownCount: 0,
        totalMinorOutsideSkelCov: 0,
        lastSkelCoveragePct: 0,
        lastSkelSegRatioPct: 0,
        totalMinorOutsideZoning: 0,
        maxStallMonths: 0,
        highwayBefore65Violations: 0,
        lastPrimaryCentersMinSkelRatio: 100,
        lastDisconnectedPrimaryHubs: 0,
        lastMainZoningCovPct: 0,
        lastModernMinorSep: 0,
      };
    }

    setEnabled(flag) {
      this.enabled = Boolean(flag);
      if (this.enabled) {
        this._seenGeom.clear();
        this._seenUnbuilt.clear();
      }
      return this.enabled;
    }

    reset() {
      this.records = [];
      this._seenGeom.clear();
      this._seenUnbuilt.clear();
      this._archivedBuiltUids.clear();
      this._lastEra = null;
      this.summary = {
        totalAudits: 0,
        totalMutatedGeom: 0,
        totalVanishedPlanned: 0,
        totalOrphanTier3: 0,
        totalTier3InterTown: 0,
        subcenterBefore65Violations: 0,
        oldIndustrialLostCount: 0,
        maxVoidTownCount: 0,
        totalMinorOutsideSkelCov: 0,
        lastSkelCoveragePct: 0,
        lastSkelSegRatioPct: 0,
        totalMinorOutsideZoning: 0,
        maxStallMonths: 0,
        highwayBefore65Violations: 0,
        lastPrimaryCentersMinSkelRatio: 100,
        lastDisconnectedPrimaryHubs: 0,
        lastMainZoningCovPct: 0,
        lastModernMinorSep: 0,
      };
    }

    /** [OPEN-08] 跨时代归档时登记已建/已合法取消的路段 uid，防止两次审计间建成并归档的段被误报为 vanishedPlanned */
    recordArchivedUids(segs) {
      if (!segs || !segs.length) return;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || !s.a || !s.b) continue;
        if (s.state === 'built' || s.state === 'cancelled') {
          if (!s._uid) s._uid = `seg_${i}_${Math.round(s.a.x)}_${Math.round(s.a.y)}_${Math.round(s.b.x)}_${Math.round(s.b.y)}`;
          this._archivedBuiltUids.add(s._uid);
        }
      }
    }

    /** 仅在 enabled === true 时运行，关闭状态下 O(1) 立即返回 */
    audit(sim, tag = 'tick') {
      if (!this.enabled || !sim) return null;
      const segs = sim.plannedSegments || [];
      const era = (sim.timeline && sim.timeline.current) ? sim.timeline.current.id : '?';
      const month = sim.totalMonths || 0;

      // 1. 检查全量蓝图（含紫色未规划）几何是否发生突变或无故消失
      let purple = 0, blue = 0, builtPlan = 0;
      let mutatedGeom = 0, addedNew = 0;
      const curUids = new Set();
      const curBuiltUids = new Set();
      const builtSkelPts = [];

      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || !s.a || !s.b) continue;
        if (!s._uid) s._uid = `seg_${i}_${Math.round(s.a.x)}_${Math.round(s.a.y)}_${Math.round(s.b.x)}_${Math.round(s.b.y)}`;
        const uid = s._uid;
        curUids.add(uid);
        const geom = `${Math.round(s.a.x)},${Math.round(s.a.y)},${Math.round(s.b.x)},${Math.round(s.b.y)}`;
        const prevGeom = this._seenGeom.get(uid);
        if (prevGeom === undefined) {
          this._seenGeom.set(uid, geom);
          addedNew++;
        } else if (prevGeom !== geom) {
          mutatedGeom++;
        }

        if (s.state === 'cancelled') { curBuiltUids.add(uid); continue; }
        if (s.state === 'built') {
          builtPlan++;
          curBuiltUids.add(uid);
          if (s.tier === 'major' || s.tier === 'arterial') {
            builtSkelPts.push({ x: (s.a.x + s.b.x) * 0.5, y: (s.a.y + s.b.y) * 0.5 });
          }
        } else if (s.state === 'planned') {
          if (s._batchReleased) blue++;
          else purple++;
        }
      }

      // 补充历史归档的已建一级/二级骨架点，供三级路辐射检查
      const arch = sim.medievalRoadsArchive || [];
      for (let i = 0; i < arch.length; i++) {
        const r = arch[i];
        if (!r || !r.pts || r.pts.length < 2) continue;
        if (r.tier === 'major' || r.tier === 'arterial') {
          for (let k = 0; k < r.pts.length; k += 2) {
            builtSkelPts.push({ x: r.pts[k].x, y: r.pts[k].y });
          }
        }
      }

      let vanishedPlanned = 0;
      if (this._seenUnbuilt.size > 0) {
        for (const uid of this._seenUnbuilt) {
          if (!curUids.has(uid) && !curBuiltUids.has(uid) && !this._archivedBuiltUids.has(uid)) {
            vanishedPlanned++;
          }
        }
      }
      this._seenUnbuilt.clear();
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (s && s.state === 'planned' && s._uid) this._seenUnbuilt.add(s._uid);
      }

      // 2. 检查二级连通性与三级路区域规划合规率
      let tier3InterTown = 0;
      let orphanTier3 = 0;
      let activeTier3Total = 0;
      const zm = sim.zoningMap;
      const zoningBlocks = (zm && zm.polygons) ? zm.polygons.length : 0;
      const zoningStrips = (zm && zm.mergedDistricts) ? zm.mergedDistricts.length : 0;
      const skelRad = sim.isMedieval ? 210 : 280;
      const skelRad2 = skelRad * skelRad;

      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || s.tier !== 'minor') continue;
        if (s.isTownAccessRoad) tier3InterTown++;
        if (s.state === 'built' || (s.state === 'planned' && s._batchReleased)) {
          activeTier3Total++;
          const mx = (s.a.x + s.b.x) * 0.5;
          const my = (s.a.y + s.b.y) * 0.5;
          let nearSkel = false;
          for (let j = 0; j < builtSkelPts.length; j += 2) {
            const dx = mx - builtSkelPts[j].x, dy = my - builtSkelPts[j].y;
            if (dx * dx + dy * dy <= skelRad2) { nearSkel = true; break; }
          }
          const inZone = !zm || !zm.canBuildMinorAt || (zoningBlocks === 0 && zoningStrips === 0)
            ? true : Boolean(zm.canBuildMinorAt(mx, my, sim.field));
          if (!nearSkel && !inZone) orphanTier3++;
        }
      }

      // 3. 检查主城区成熟度（>=65%门控）与新旧双工业区状态
      const maturity = (typeof sim.getMainCityMaturity === 'function')
        ? sim.getMainCityMaturity()
        : { built: 0, total: 1, pct: 0, oldIndReady: false, newIndReady: false, readyForSubcenters: false };
      const subCount = (sim.subcenters || []).length;
      const subBefore65 = (!sim.isMedieval && subCount > 0 && !maturity.everReached65 && maturity.pct < 0.65) ? 1 : 0;
      const pf = sim.playerFactory;
      const oldIndActive = Boolean(pf && pf.oldIndustrialZone && pf.oldIndustrialZone.active);
      const newIndActive = Boolean(pf && pf.newIndustrialZone && pf.newIndustrialZone.active);

      this.summary.totalAudits++;
      this.summary.totalMutatedGeom += mutatedGeom;
      this.summary.totalVanishedPlanned += vanishedPlanned;
      this.summary.totalOrphanTier3 += orphanTier3;
      this.summary.totalTier3InterTown += tier3InterTown;
      this.summary.subcenterBefore65Violations += subBefore65;
      if (pf && pf.active && !oldIndActive) this.summary.oldIndustrialLostCount++;

      // 4. RL7 虚空小镇/海上悬空工业区审计（检测全部 hubs + subcenters + 新旧工业区 + 火车站）
      let voidTownCount = 0;
      const checkDry = (x, y) => {
        if (!sim.field || !sim.field.terrain) return true;
        const tm = sim.field.terrain;
        const bf = tm.bayField && tm.bayField.active ? tm.bayField : null;
        if (tm.isRoadBlocked && tm.isRoadBlocked(x, y, 20)) return false;
        if (bf && bf.isRoadBlocked && bf.isRoadBlocked(x, y, 20)) return false;
        return true;
      };
      for (const h of (sim.field && sim.field.hubs) || []) {
        if (h && !checkDry(h.x, h.y)) voidTownCount++;
      }
      for (const sc of (sim.subcenters || [])) {
        if (sc && !checkDry(sc.x, sc.y)) voidTownCount++;
      }
      if (pf && pf.oldIndustrialZone && pf.oldIndustrialZone.active && !checkDry(pf.oldIndustrialZone.cx, pf.oldIndustrialZone.cy)) voidTownCount++;
      if (pf && pf.newIndustrialZone && pf.newIndustrialZone.active && !checkDry(pf.newIndustrialZone.cx, pf.newIndustrialZone.cy)) voidTownCount++;

      // 5. RL8 & RL9 二级辐射场覆盖率、一/二级骨架占比、三级路越界野蛮生长审计
      let builtSkelSegs = 0, builtAllSegs = 0, minorOutsideSkelCov = 0;
      for (let i = 0; i < arch.length; i++) {
        const r = arch[i];
        if (!r || !r.pts || r.pts.length < 2) continue;
        const cnt = r.pts.length - 1;
        builtAllSegs += cnt;
        if (r.tier !== 'minor') builtSkelSegs += cnt;
      }
      const scf = sim.skelCoverage;
      if (scf && (!scf.stats || scf.stats.skelSegsStamped === 0)) scf.rebuildFromSim(sim);
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || !s.a || !s.b) continue;
        if (s.state === 'built') {
          builtAllSegs++;
          if (s.tier !== 'minor') builtSkelSegs++;
        }
        if (s.tier === 'minor' && (s.state === 'built' || (s.state === 'planned' && s._batchReleased))) {
          if (scf && scf.lastUpdateMonth >= 0) {
            const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
            if (scf.getCoverageAt(mx, my) < 0.35) minorOutsideSkelCov++;
          }
        }
      }
      const skelCoveragePct = (scf && scf.stats) ? (scf.stats.coveragePct || 0) : 0;
      const skelSegRatioPct = builtAllSegs > 0 ? Math.round((builtSkelSegs / builtAllSegs) * 1000) / 10 : 0;
      // 6. v10.9.0 RL11~RL15 审计：区划外三级路、一级新区局部骨架占比、停滞月数、跨区连通性、主城65%前禁建高速枢纽
      let minorOutsideZoning = 0;
      if (!sim.isMedieval && zm && zm.canBuildMinorAt && zoningBlocks > 0) {
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i];
          if (!s || s.tier !== 'minor' || !s.a || !s.b) continue;
          if (s._medievalEraOrigin || s.isTownCoreCross || (s.road && s.road.isFactoryPinStub)) continue;
          if (s.state === 'built' || (s.state === 'planned' && s._batchReleased)) {
            // [OPEN-13 / OPEN-16] 不可作弊可见面 RL11：强制实时查可见渲染面 getVisiblePolygonAt（绝不查隐形历史索引！），
            // 合法允许闭合 DCEL 街区 (isRoadQuarter) 与地形裁剪后的贴街外缘辐射带 (isStreetRadiation)！
            const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
            const zpLive = zm.getVisiblePolygonAt ? zm.getVisiblePolygonAt(mx, my) : (zm.getPolygonAt ? zm.getPolygonAt(mx, my) : null);
            if (!zpLive || (!zpLive.isRoadQuarter && !zpLive.isStreetRadiation) || !zpLive.allowsMinor) minorOutsideZoning++;
          }
        }
      }
      const stallMonths = (sim.scheduler && sim.scheduler._stallMonths) || 0;
      if (stallMonths > this.summary.maxStallMonths) this.summary.maxStallMonths = stallMonths;

      const hwCnt = (sim.timedHighways ? sim.timedHighways.length : 0)
        + (sim.plannedHighways ? sim.plannedHighways.length : 0)
        + (sim.timedInterchanges ? sim.timedInterchanges.length : 0);
      const hwBefore65 = (!sim.isMedieval && hwCnt > 0 && !maturity.everReached65 && !maturity.readyForSubcenters) ? 1 : 0;
      this.summary.highwayBefore65Violations += hwBefore65;

      // RL12: 一级新区(高新/天府等)局部半径 1800m 内骨架占比审计
      let minPrimarySkelRatio = 100;
      const primaryCenters = (sim.subcenters || []).filter((sc) => sc && sc.level === 1);
      for (const pc of primaryCenters) {
        let pSkel = 0, pAll = 0;
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i];
          if (!s || !s.a || !s.b || (s.state !== 'built' && !(s.state === 'planned' && s._batchReleased))) continue;
          const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
          if (Math.hypot(mx - pc.x, my - pc.y) <= 1800) {
            pAll++;
            if (s.tier !== 'minor') pSkel++;
          }
        }
        if (pAll >= 30) {
          const rPct = Math.round((pSkel / pAll) * 1000) / 10;
          if (rPct < minPrimarySkelRatio) minPrimarySkelRatio = rPct;
        }
      }

      // RL14: 跨区真实道路连通性（检查每个一级新区是否存在与主城相连的跨区桥梁/真实二级通路）
      let disconnectedPrimaryHubs = 0;
      if (primaryCenters.length > 0) {
        for (const pc of primaryCenters) {
          const hasBridge = (sim.timedRoads || []).some((r) => r && r.isInterCenterBridge && String(r.id || '').includes(pc.id)) || (segs || []).some((s) => s && s.isInterCenterBridge && s.road && String(s.road.id || '').includes(pc.id));
          if (!hasBridge) disconnectedPrimaryHubs++;
        }
      }

      if (voidTownCount > this.summary.maxVoidTownCount) this.summary.maxVoidTownCount = voidTownCount;
      this.summary.totalMinorOutsideSkelCov += minorOutsideSkelCov;
      this.summary.totalMinorOutsideZoning += minorOutsideZoning;
      this.summary.lastSkelCoveragePct = skelCoveragePct;
      this.summary.lastSkelSegRatioPct = skelSegRatioPct;
      this.summary.lastPrimaryCentersMinSkelRatio = minPrimarySkelRatio;
      let mainSkelSample = 0, mainSkelZoned = 0;
      const mhZ = (sim.field && sim.field.hubs && sim.field.hubs[0]) || { x: 0, y: 0 };
      if (!sim.isMedieval && zm && zm.getPolygonAt) {
        for (let i = 0; i < segs.length; i += 3) {
          const s = segs[i];
          if (!s || s.state !== 'built' || s.tier === 'minor' || !s.a || !s.b) continue;
          const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
          if (Math.hypot(mx - mhZ.x, my - mhZ.y) > 2200) continue;
          mainSkelSample++;
          const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = (-dy / len) * 24, ny = (dx / len) * 24;
          const p1 = zm.getPolygonAt(mx + nx, my + ny);
          const p2 = zm.getPolygonAt(mx - nx, my - ny);
          if ((p1 && p1.isRoadQuarter) || (p2 && p2.isRoadQuarter)) mainSkelZoned++;
        }
      }
      const mainZoningCovPct = mainSkelSample > 0 ? Math.round((mainSkelZoned / mainSkelSample) * 1000) / 10 : 0;
      const modernMinorSep = (!sim.isMedieval && sim.gen && sim.gen._hCfgs && sim.gen._hCfgs.minor) ? (sim.gen._hCfgs.minor.dSep || 0) : 46;
      this.summary.lastDisconnectedPrimaryHubs = disconnectedPrimaryHubs;
      this.summary.lastMainZoningCovPct = mainZoningCovPct;
      this.summary.lastModernMinorSep = modernMinorSep;

      const rec = {
        tag,
        era,
        prevEra: this._lastEra,
        month,
        built: sim.stats ? sim.stats.builtSegs : 0,
        blue,
        purple,
        addedNew,
        mutatedGeom,
        vanishedPlanned,
        tier3InterTown,
        orphanTier3,
        activeTier3Total,
        zoningBlocks,
        zoningStrips,
        mainCityPct: Math.round((maturity.pct || 0) * 1000) / 10,
        oldIndActive,
        newIndActive,
        subCount,
        subBefore65,
        voidTownCount,
        skelCoveragePct,
        skelSegRatioPct,
        minorOutsideSkelCov,
        minorOutsideZoning,
        stallMonths,
        hwBefore65,
        minPrimarySkelRatio,
        disconnectedPrimaryHubs,
        mainZoningCovPct,
        modernMinorSep,
      };
      this._lastEra = era;
      // OPEN-20 / RL32: 载具明线制造与马车两段式淘汰台账快照
      if (sim && sim.economy) {
        const ec = sim.economy;
        const fl = ec.craftedFleet || {};
        const vehAct = (sim.playerFactory && sim.playerFactory.getActiveVehicleCounts)
          ? sim.playerFactory.getActiveVehicleCounts()
          : { onRoadCarts: 0, onRoadTrucks: 0, onRoadPorters: 0 };
        const trSt = (sim.traffic && sim.traffic.stats) || {};
        const wsCnt = { cart: 0, ship: 0, loco: 0, truck: 0, car: 0 };
        const wsProd = { cart: 0, ship: 0, loco: 0, truck: 0, car: 0 };
        for (const w of (ec.workshops || [])) {
          const k = w.fleetKey === 'horse_cart' ? 'cart' : (w.fleetKey === 'locomotive' ? 'loco' : w.fleetKey);
          if (k && wsCnt[k] !== undefined) {
            if (w.state === 'built') wsCnt[k]++;
            wsProd[k] += Math.round(w.totalProduced || 0);
          }
        }
        rec.fleetLedger = {
          phase: ec.horseCartPhase || 'medieval',
          cartPeak: Math.floor(ec.horseCartPeak || 0),
          cartRetired: Math.floor(ec.horseCartRetiredTotal || 0),
          fleet: {
            horse_cart: Math.floor(fl.horse_cart || 0),
            ship: Math.floor(fl.ship || 0),
            locomotive: Math.floor(fl.locomotive || 0),
            truck: Math.floor(fl.truck || 0),
            car: Math.floor(fl.car || 0),
          },
          onRoad: {
            carts: vehAct.onRoadCarts,
            trucks: vehAct.onRoadTrucks,
            cars: Math.floor(trSt.activeCars || 0),
            trains: Math.floor(trSt.activeTrains || 0),
            ships: Math.floor(trSt.activeShips || 0),
          },
          stock: {
            steel: Math.round((ec.cityStock && ec.cityStock.steel) || 0),
            oil: Math.round((ec.cityStock && ec.cityStock.oil) || 0),
          },
          wsBuilt: wsCnt,
          wsProd,
        };
      }
      this.records.push(rec);
      if (this.records.length > 500) this.records.shift();
      return rec;
    }

    exportJSON() {
      return JSON.stringify({
        summary: this.summary,
        records: this.records,
      }, null, 2);
    }
  }

  window.CityDiagnosticLogger = CityDiagnosticLogger;
})();
