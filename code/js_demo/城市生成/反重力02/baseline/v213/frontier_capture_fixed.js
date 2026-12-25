/**
 * @file src/cross_era/frontier_capture.js
 * @description 跨时代前沿接管与同级道路无缝衔接器（FrontierCaptureManager v2.1）：
 * 1. 将中世纪古镇外缘划分为 16 个方向扇区，分别收集外缘 3 级道路出射端点：
 *    - majorTips（中世纪二级主干道 7.6m）→ 无缝衔接现代二级主干道（major）
 *    - arterialTips（中世纪三级次干道 3.8m）→ 无缝衔接现代三级次干道（arterial）
 *    - minorTips（中世纪四级小巷 1.84m）→ 无缝衔接现代四级支路（minor）
 * 2. 一旦某一侧接入现代张量场道路，立即标记为 CAPTURED_BY_MODERN：
 *    - 冻结该侧后续未建中世纪扩张；
 *    - 直接以古镇外缘同级道路端点为首点 p0（0m 零断层），平滑过渡切入现代张量场对应层级流线；
 * 3. 记录 tierStitches 统计每级成功焊缝数，供调试视图与红线审计验证。
 */
(function (global) {
  'use strict';

  const TWO_PI = Math.PI * 2;

  function normAngle(a) {
    let r = a % TWO_PI;
    if (r < 0) r += TWO_PI;
    return r;
  }

  class FrontierCaptureManager {
    constructor(sectorCount = 16) {
      this.sectorCount = sectorCount;
      this.sectorSpan = TWO_PI / sectorCount;
      this.sectors = [];
      this.captureEvents = [];
      this.tierStitches = [];
      this._connectedTipKeys = new Set(); // { x, y, tier, sectorId }
      this.reset();
    }

    reset() {
      this.sectors = [];
      this.captureEvents = [];
      this.tierStitches = [];
      for (let i = 0; i < this.sectorCount; i++) {
        const a0 = i * this.sectorSpan;
        const a1 = (i + 1) * this.sectorSpan;
        this.sectors.push({
          id: i,
          angleStart: a0,
          angleEnd: a1,
          angleMid: (a0 + a1) * 0.5,
          state: 'medieval', // 'medieval' | 'captured'
          capturedAtStep: -1,
          capturePoint: null,
          frontierRadius: 120,
          majorTips: [],
          arterialTips: [],
          minorTips: [],
          gateTips: [], // 兼容字段
          modernSeedsSpawned: 0,
          frozenMedievalItems: 0,
          postIndMedievalBuilt: 0,
        });
      }
    }

    angleToSector(x, y) {
      const a = normAngle(Math.atan2(y, x));
      return Math.min(this.sectorCount - 1, Math.floor(a / this.sectorSpan));
    }

    isSectorCaptured(sectorId) {
      const s = this.sectors[sectorId];
      return Boolean(s && s.state === 'captured');
    }

    getCapturedCount() {
      let c = 0;
      for (let i = 0; i < this.sectors.length; i++) {
        if (this.sectors[i].state === 'captured') c++;
      }
      return c;
    }

    getStitchCounts() {
      let major = 0, arterial = 0, minor = 0;
      for (let i = 0; i < this.tierStitches.length; i++) {
        const t = this.tierStitches[i].tier;
        if (t === 'major') major++;
        else if (t === 'arterial') arterial++;
        else minor++;
      }
      return { major, arterial, minor, total: this.tierStitches.length };
    }

    /**
     * 同步各扇区外缘半径，并按 3 级道路（major / arterial / minor）分别采集外缘开放端点。
     */
    syncMedievalFrontier(builtRoads, builtBlocks, bayField = null) {
      for (let i = 0; i < this.sectors.length; i++) {
        const s = this.sectors[i];
        s.majorTips.length = 0;
        s.arterialTips.length = 0;
        s.minorTips.length = 0;
        s.gateTips.length = 0;
      }

      for (let i = 0; i < builtBlocks.length; i++) {
        const b = builtBlocks[i];
        const r = Math.hypot(b.cx, b.cy);
        const sid = this.angleToSector(b.cx, b.cy);
        if (r > this.sectors[sid].frontierRadius) this.sectors[sid].frontierRadius = r;
      }

      // 第一遍更新各扇区外缘最大半径
      for (let i = 0; i < builtRoads.length; i++) {
        const rd = builtRoads[i];
        const ra = Math.hypot(rd.ax, rd.ay);
        const rb = Math.hypot(rd.bx, rd.by);
        const ox = rb >= ra ? rd.bx : rd.ax;
        const oy = rb >= ra ? rd.by : rd.ay;
        const or = Math.max(ra, rb);
        const sid = this.angleToSector(ox, oy);
        if (or > this.sectors[sid].frontierRadius) this.sectors[sid].frontierRadius = or;
      }

      // 统计端点度数（deg === 1 即真实拓扑末梢断头，连同凹谷里的三/四级末梢一网打尽）
      const vDeg = new Map();
      const qKey = (x, y) => `${Math.round(x / 4)},${Math.round(y / 4)}`;
      for (let i = 0; i < builtRoads.length; i++) {
        const rd = builtRoads[i];
        const ka = qKey(rd.ax, rd.ay);
        const kb = qKey(rd.bx, rd.by);
        vDeg.set(ka, (vDeg.get(ka) || 0) + 1);
        vDeg.set(kb, (vDeg.get(kb) || 0) + 1);
      }

      // 第二遍按等级采集靠近外缘或拓扑末梢（deg===1）且前方为可建陆地的开放端点
      for (let i = 0; i < builtRoads.length; i++) {
        const rd = builtRoads[i];
        const ra = Math.hypot(rd.ax, rd.ay);
        const rb = Math.hypot(rd.bx, rd.by);
        const outerX = rb >= ra ? rd.bx : rd.ax;
        const outerY = rb >= ra ? rd.by : rd.ay;
        const innerX = rb >= ra ? rd.ax : rd.bx;
        const innerY = rb >= ra ? rd.ay : rd.by;
        const outerR = Math.max(ra, rb);
        const sid = this.angleToSector(outerX, outerY);
        const sec = this.sectors[sid];

        const deg = vDeg.get(qKey(outerX, outerY)) || 0;
        const isDeadEnd = deg === 1;
        const minFrac = rd.tier === 'major' ? 0.56 : (isDeadEnd ? 0.52 : (rd.tier === 'arterial' ? 0.66 : 0.70));
        if (outerR < Math.max(120, sec.frontierRadius * minFrac)) continue;

        const dx = outerX - innerX;
        const dy = outerY - innerY;
        const dl = Math.hypot(dx, dy) || 1;
        let ux = dx / dl, uy = dy / dl;
        if (ux * outerX + uy * outerY < 0) {
          ux = outerX / (outerR || 1);
          uy = outerY / (outerR || 1);
        }

        // 严格避海/避山：前方 30m 或 68m 为水体/陡山则不作为现代外扩接口
        if (bayField && (bayField.isRoadBlocked(outerX + ux * 28, outerY + uy * 28, 8) || bayField.isRoadBlocked(outerX + ux * 68, outerY + uy * 68, 10))) {
          continue;
        }

        const tip = { x: outerX, y: outerY, dx: ux, dy: uy, r: outerR, tier: rd.tier, isDeadEnd };
        if (rd.tier === 'major') {
          sec.majorTips.push(tip);
          sec.gateTips.push(tip);
        } else if (rd.tier === 'arterial') {
          sec.arterialTips.push(tip);
          sec.gateTips.push(tip);
        } else {
          sec.minorTips.push(tip);
        }
      }

      const pruneTips = (arr, minSep, maxCount) => {
        arr.sort((a, b) => (b.isDeadEnd - a.isDeadEnd) || (b.r - a.r));
        const kept = [];
        for (let i = 0; i < arr.length && kept.length < maxCount; i++) {
          let close = false;
          for (let j = 0; j < kept.length; j++) {
            if (Math.hypot(arr[i].x - kept[j].x, arr[i].y - kept[j].y) < minSep) { close = true; break; }
          }
          if (!close) kept.push(arr[i]);
        }
        arr.length = 0;
        for (let i = 0; i < kept.length; i++) arr.push(kept[i]);
      };

      for (let i = 0; i < this.sectors.length; i++) {
        const s = this.sectors[i];
        pruneTips(s.majorTips, 38, 5);
        pruneTips(s.arterialTips, 24, 10);
        pruneTips(s.minorTips, 16, 12);
        pruneTips(s.gateTips, 36, 6);
      }
    }

    /**
     * 同级无缝焊接：以中世纪道路精确端点 (tip.x, tip.y) 为起点 p0，沿出射切线平滑过渡入现代张量场同级道路！
     */
    _spawnSeamlessTierWeld(tip, targetTier, streamlines, bayField, sectorId) {
      if (!streamlines || !streamlines._hCfgs || !streamlines._hCfgs[targetTier]) return false;
      const cfg = streamlines._hCfgs[targetTier];
      const field = streamlines.field;
      const ux = tip.dx, uy = tip.dy;
      const step0 = targetTier === 'major' ? 22 : (targetTier === 'arterial' ? 16 : 11);
      const p1x = tip.x + ux * step0;
      const p1y = tip.y + uy * step0;

      if (!streamlines._inBounds(p1x, p1y)) return false;
      if (bayField && bayField.isRoadBlocked(p1x, p1y, 8)) return false;

      // 采样前方张量场，取与原中世纪道路切线最平滑对齐的轴（major 或 minor）
      const t0 = field.sample(p1x, p1y);
      const vMaj = t0.getMajor(), vMin = t0.getMinor();
      const isMajorAxis = Math.abs(ux * vMaj.x + uy * vMaj.y) >= Math.abs(ux * vMin.x + uy * vMin.y);
      let tv = isMajorAxis ? vMaj : vMin;
      if (tv.x * ux + tv.y * uy < 0) tv = { x: -tv.x, y: -tv.y };

      // 50% 原中世纪出射切线 + 50% 现代张量场方向，构造平滑过渡点 p2，避免城门口折死角！
      let bx = ux * 0.55 + tv.x * 0.45;
      let by = uy * 0.55 + tv.y * 0.45;
      const bl = Math.hypot(bx, by) || 1;
      bx /= bl; by /= bl;
      const p2x = p1x + bx * step0;
      const p2y = p1y + by * step0;
      if (bayField && bayField.isRoadBlocked(p2x, p2y, 8)) return false;

      const targetGrid = isMajorAxis ? streamlines._hGrids[targetTier].major : streamlines._hGrids[targetTier].minor;
      const tightSep = targetTier === 'major' ? 68 : (targetTier === 'arterial' ? 34 : 18);
      // If a modern road is already ahead of this medieval exit, connect straight via ray-segment T-junction!
      if (streamlines._findForwardSegmentHit) {
        const fakeTip = { sid: -1, tier: targetTier, dir: { x: bx, y: by } };
        const rayHit = streamlines._findForwardSegmentHit(fakeTip, { x: p1x, y: p1y }, Math.max(tightSep * 1.4, 95), false);
        if (rayHit) {
          const sidSnap = streamlines.nextStreamId++;
          const snapRoad = {
            id: sidSnap, tier: targetTier, isMajor: isMajorAxis, isStarter: true, isSeamWeld: true, priority: 0,
            pts: [
              { x: tip.x, y: tip.y, birthT: 0, state: 'built' },
              { x: p1x, y: p1y, birthT: 0, state: 'built' },
              { x: rayHit.x, y: rayHit.y, birthT: 0, state: 'built' }
            ],
          };
          if (targetTier === 'major') streamlines.majorRoads.push(snapRoad);
          else if (targetTier === 'arterial') streamlines.arterialRoads.push(snapRoad);
          else streamlines.minorRoads.push(snapRoad);
          this.tierStitches.push({ x: tip.x, y: tip.y, tier: targetTier, sectorId });
          return true;
        }
      }
      if (targetGrid.hasNear(p2x, p2y, tightSep)) return false;

      const sid = streamlines.nextStreamId++;
      const road = {
        id: sid,
        tier: targetTier,
        isMajor: isMajorAxis,
        isStarter: true,
        isSeamWeld: true,
        priority: 0,
        pts: [
          { x: tip.x, y: tip.y, birthT: 0, state: 'built' },
          { x: p1x, y: p1y, birthT: 0, state: 'built' },
          { x: p2x, y: p2y, birthT: 0, state: 'built' },
        ],
      };

      targetGrid.addPoint(p1x, p1y, sid);
      targetGrid.addPoint(p2x, p2y, sid);
      streamlines._hAllGrid.addPoint(p1x, p1y, sid);
      streamlines._hAllGrid.addPoint(p2x, p2y, sid);

      if (targetTier === 'major') streamlines.majorRoads.push(road);
      else if (targetTier === 'arterial') streamlines.arterialRoads.push(road);
      else streamlines.minorRoads.push(road);
      streamlines._hCounts[targetTier]++;

      // 注入活跃生长尖端，交给 Gemini02 RK4 张量场流线引擎继续向外平滑延展！
      streamlines._hTips[targetTier].push({
        road,
        sid,
        tier: targetTier,
        cfg,
        isMajor: isMajorAxis,
        sign: 1,
        x: p2x,
        y: p2y,
        sx: p2x,
        sy: p2y,
        dir: { x: bx, y: by },
        step: 2,
        graceSteps: targetTier === 'major' ? 4 : 3,
        maxSteps: Math.max(12, Math.round(cfg.maxSteps * 1.15)),
        personalBudget: 1.25,
        alive: true,
        distSinceSeed: 0,
        lastCrossStep: 2,
      });

      // 在焊缝外侧立即播撒正交次级种子，消除古镇外围过渡空白带！
      const nx = -by, ny = bx;
      if (targetTier === 'major' && streamlines._hQueues) {
        for (const side of [-1, 1]) {
          const ax = p2x + nx * 42 * side, ay = p2y + ny * 42 * side;
          if (!bayField || !bayField.isRoadBlocked(ax, ay, 8)) {
            streamlines._hQueues.arterial.push({ x: ax, y: ay, isMajor: !isMajorAxis, priority: 0.01 });
          }
        }
      } else if (targetTier === 'arterial' && streamlines._hQueues) {
        for (const side of [-1, 1]) {
          const mx = p2x + nx * 24 * side, my = p2y + ny * 24 * side;
          if (!bayField || !bayField.isRoadBlocked(mx, my, 6)) {
            streamlines._hQueues.minor.push({ x: mx, y: my, isMajor: !isMajorAxis, priority: 0.02 });
          }
        }
      }

      this.tierStitches.push({ x: tip.x, y: tip.y, tier: targetTier, sectorId });
      return true;
    }

    /**
     * 接管指定扇区，并按「二级→二级、三级→三级、四级→四级」原则直接从古镇外缘同级道路端点无缝续接现代张量场道路！
     */
    captureSector(sectorId, capturePoint, streamlines, stepCount, reason = 'modern_road_contact', bayField = null) {
      const sec = this.sectors[sectorId];
      if (!sec || sec.state === 'captured') return false;

      sec.state = 'captured';
      sec.capturedAtStep = stepCount;
      sec.capturePoint = capturePoint ? { x: capturePoint.x, y: capturePoint.y } : {
        x: Math.cos(sec.angleMid) * sec.frontierRadius,
        y: Math.sin(sec.angleMid) * sec.frontierRadius,
      };

      this.captureEvents.push({
        sectorId,
        step: stepCount,
        point: sec.capturePoint,
        reason,
      });

      if (streamlines) {
        let spawned = 0;
        // 1. 中世纪二级主干道 → 现代二级主干道（major）
        for (let i = 0; i < sec.majorTips.length; i++) {
          if (this._spawnSeamlessTierWeld(sec.majorTips[i], 'major', streamlines, bayField, sectorId)) spawned++;
        }
        // 2. 中世纪三级次干道 → 现代三级次干道（arterial）
        for (let i = 0; i < sec.arterialTips.length; i++) {
          if (this._spawnSeamlessTierWeld(sec.arterialTips[i], 'arterial', streamlines, bayField, sectorId)) spawned++;
        }
        // 3. 中世纪四级小巷 → 现代四级支路（minor），全量接通外缘末梢
        for (let i = 0; i < sec.minorTips.length; i++) {
          if (this._spawnSeamlessTierWeld(sec.minorTips[i], 'minor', streamlines, bayField, sectorId)) spawned++;
        }
        // 若该扇区外缘恰好没有开放 major 端点，从接管点补发一条现代主干道保证外延连贯
        if (spawned === 0) {
          const fallbackTip = {
            x: sec.capturePoint.x,
            y: sec.capturePoint.y,
            dx: Math.cos(sec.angleMid),
            dy: Math.sin(sec.angleMid),
            tier: 'arterial',
          };
          if (this._spawnSeamlessTierWeld(fallbackTip, 'arterial', streamlines, bayField, sectorId)) spawned++;
        }
        sec.modernSeedsSpawned += spawned;
      }

      return true;
    }

    /**
     * 监测现代张量场道路是否触达尚未接管的古镇外缘扇区。
     */
    detectAndCapture(modernRoads, streamlines, stepCount, captureDist = 110, bayField = null) {
      if (!modernRoads || !modernRoads.length) return 0;
      const distSqLimit = captureDist * captureDist;
      let newlyCaptured = 0;

      for (let rIdx = 0; rIdx < modernRoads.length; rIdx++) {
        const road = modernRoads[rIdx];
        if (!road.pts || road.pts.length < 2) continue;
        for (let pIdx = 0; pIdx < road.pts.length; pIdx += 2) {
          const pt = road.pts[pIdx];
          const pr = Math.hypot(pt.x, pt.y);
          if (pr > 1500) continue;

          const sid = this.angleToSector(pt.x, pt.y);
          const sec = this.sectors[sid];
          if (!sec || sec.state === 'captured') continue;

          let hit = false;
          const checkList = sec.majorTips.length ? sec.majorTips : sec.arterialTips;
          for (let t = 0; t < checkList.length; t++) {
            const g = checkList[t];
            const dx = pt.x - g.x, dy = pt.y - g.y;
            if (dx * dx + dy * dy <= distSqLimit) { hit = true; break; }
          }
          if (!hit && pr <= sec.frontierRadius + captureDist * 0.9 && pr >= Math.max(85, sec.frontierRadius * 0.55)) {
            hit = true;
          }

          if (hit) {
            if (this.captureSector(sid, pt, streamlines, stepCount, 'modern_road_contact', bayField)) {
              newlyCaptured++;
            }
          }
        }
      }

      return newlyCaptured;
    }

    /**
     * v2.7 末梢全量收口搭桥：把仍悬在古城外缘的三级/四级末梢端点，顺出射切线平滑搭桥接入 145m 内最近的现代路网节点！
     */
    connectRemainingPeripheralTips(modernRoads, streamlines, bayField, isInsideCoreFn) {
      if (!streamlines || !modernRoads || !modernRoads.length) return 0;
      if (!this._connectedTipKeys) this._connectedTipKeys = new Set();

      // 收集现代路网外围可吸附顶点
      const modPts = [];
      for (let i = 0; i < modernRoads.length; i++) {
        const pts = modernRoads[i].pts;
        if (!pts || pts.length < 2) continue;
        for (let k = 0; k < pts.length; k += 2) {
          const p = pts[k];
          if (Math.hypot(p.x, p.y) > 1350) continue;
          modPts.push(p);
        }
      }
      if (!modPts.length) return 0;

      let bridged = 0;
      for (let sid = 0; sid < this.sectors.length; sid++) {
        const sec = this.sectors[sid];
        if (sec.state !== 'captured') continue;

        const candidates = [
          ...sec.arterialTips.map(t => ({ tip: t, tier: 'arterial' })),
          ...sec.minorTips.map(t => ({ tip: t, tier: 'minor' })),
        ];

        for (let ci = 0; ci < candidates.length; ci++) {
          const { tip, tier } = candidates[ci];
          const tk = `${tier}:${Math.round(tip.x / 10)},${Math.round(tip.y / 10)}`;
          if (this._connectedTipKeys.has(tk)) continue;

          // 检查该末梢是否已被焊缝接入（18m 内已有现代路点则视为已连通）
          let alreadyConnected = false;
          let bestPt = null;
          let bestD2 = 195 * 195;

          for (let mi = 0; mi < modPts.length; mi++) {
            const mp = modPts[mi];
            const dx = mp.x - tip.x;
            const dy = mp.y - tip.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < 18 * 18) { alreadyConnected = true; break; }
            if (d2 >= bestD2) continue;
            const d = Math.sqrt(d2);
            // 优先向前方/侧前方连接，禁止向古镇内部回折
            const dot = (dx * tip.dx + dy * tip.dy) / (d || 1);
            if (dot < -0.15) continue;
            bestD2 = d2;
            bestPt = mp;
          }

          if (alreadyConnected) {
            this._connectedTipKeys.add(tk);
            continue;
          }
          if (!bestPt) continue;

          // 构造平滑单弯贝塞尔过渡点，确保不穿水域/山崖且不穿古城建筑/公园
          const d = Math.sqrt(bestD2);
          const lead = Math.min(26, d * 0.35);
          const mx = tip.x + tip.dx * lead * 0.6 + (bestPt.x - tip.x) * 0.45;
          const my = tip.y + tip.dy * lead * 0.6 + (bestPt.y - tip.y) * 0.45;

          if (bayField && (bayField.isRoadBlocked(mx, my, 6) || bayField.isRoadBlocked((tip.x + mx) * 0.5, (tip.y + my) * 0.5, 6))) {
            continue;
          }
          if (isInsideCoreFn && isInsideCoreFn(mx, my, 5.5)) {
            continue;
          }

          const sidNew = streamlines.nextStreamId++;
          const bridgeRoad = {
            id: sidNew,
            tier,
            isMajor: false,
            isSeamWeld: true,
            isPeripheralBridge: true,
            pts: [
              { x: tip.x, y: tip.y, birthT: 0, state: 'built' },
              { x: mx, y: my, birthT: 0, state: 'built' },
              { x: bestPt.x, y: bestPt.y, birthT: 0, state: 'built' },
            ],
          };
          if (tier === 'arterial') streamlines.arterialRoads.push(bridgeRoad);
          else streamlines.minorRoads.push(bridgeRoad);

          this.tierStitches.push({ x: tip.x, y: tip.y, tier, sectorId: sid });
          this._connectedTipKeys.add(tk);
          bridged++;
        }
      }
      return bridged;
    }
  }

  global.FrontierCaptureManager = FrontierCaptureManager;
})(window);
