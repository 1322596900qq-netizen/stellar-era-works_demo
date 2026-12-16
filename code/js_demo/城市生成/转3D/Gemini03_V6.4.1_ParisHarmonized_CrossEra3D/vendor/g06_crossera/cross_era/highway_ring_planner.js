/**
 * @file src/cross_era/highway_ring_planner.js
 * @description v3.7 现代交通骨架升级引擎（维也纳内环 + 巴黎奥斯曼干道升级 + 郊区一级高速公路网）：
 * 1. 老城外缘闭合二级环线（Inner Ring Boulevard，r≈540~660m）：沿中世纪古镇外缘拆除城墙基址闭合 360° 环城林荫大道，
 *    将外部 13+ 条现代主干接入内环，阻断过境车流倒灌老城；
 * 2. 老城二级放射干道补齐（5~6 条 -> 9~10 条）：在不拆毁古镇建筑的前提下，按方位角缺口精选 4 条贯通性最强的老城三级路，
 *    渐进拓宽升级为现代沥青二级主干并直连内环；
 * 3. 外围一级高速公路（Outer Expressway，宽 18m 全封闭双幅隔离带）+ 互通匝道（Ramps）：
 *    绕开山体与湖泊，沿郊区外环串联石油化工、矿业、林业、农田四大职能工业区及外围主干交叉口，把重卡与过境车流彻底留在外环高速；
 * 4. 严格单调递增建造（Append-Only），零闪烁、零触水、零游离孤岛。
 */
(function (global) {
  'use strict';

  function smoothRingPoints(pts, iterations = 3, closed = true) {
    let cur = pts.map(p => ({ x: p.x, y: p.y }));
    const n = cur.length;
    if (n < 4) return cur;
    for (let it = 0; it < iterations; it++) {
      const next = [];
      for (let i = 0; i < n; i++) {
        if (!closed && (i === 0 || i === n - 1)) {
          next.push({ x: cur[i].x, y: cur[i].y });
          continue;
        }
        const prev = cur[(i - 1 + n) % n];
        const curr = cur[i];
        const nxt = cur[(i + 1) % n];
        next.push({
          x: prev.x * 0.22 + curr.x * 0.56 + nxt.x * 0.22,
          y: prev.y * 0.22 + curr.y * 0.56 + nxt.y * 0.22,
        });
      }
      cur = next;
    }
    return cur;
  }

  class HighwayRingPlanner {
    constructor(seed = 2026) {
      this.seed = seed;
      this.reset();
    }

    reset() {
      this.plannedRingPts = [];
      this.ringRoadObj = null;
      this.ringCommittedCount = 0;

      this.plannedHighwayPolys = []; // 1+ continuous terrain-clear expressway arcs
      this.highwayRoadObjs = [];     // active growing highway objects (pushed to sim.highwayRoads)
      this.highwayProgress = [];     // committed vertex count per arc

      this.plannedRamps = [];
      this.rampCommitted = new Set();

      this.upgradedMedRoadSet = new Set();
      this.plannedMedUpgrades = [];  // { road, birthWaveT }
      this.medUpgradesApplied = 0;
      this.initialized = false;
    }

    /**
     * 工业化启动时规划：1) 闭合老城外缘二级环线；2) 老城 4 条三级放射线升级二级；3) 郊区一级高速绕山避水并串联四大工业区
     */
    planAll({ bayField, frontier, builtMedRoads, campuses = [], hubs = [], isInsideMedievalCore }) {
      this.reset();
      if (!bayField || !frontier) return;
      this.initialized = true;

      this._planInnerRing({ bayField, frontier, isInsideMedievalCore });
      this._planMedievalSpokeUpgrades({ builtMedRoads });
      this._planOuterExpressway({ bayField, campuses, hubs });
    }

    _planInnerRing({ bayField, frontier, isInsideMedievalCore }) {
      const N = 48;
      const raw = [];
      for (let i = 0; i < N; i++) {
        const ang = (i / N) * Math.PI * 2;
        const secId = frontier.angleToSector(Math.cos(ang) * 500, Math.sin(ang) * 500);
        const sec = frontier.sectors[secId];
        const baseR = Math.max(515, Math.min(640, (sec ? sec.frontierRadius : 520) + 56));

        // 在 [baseR, baseR + 120] 或微调向内寻找不压老城建筑、不触水/陡山的平滑环线点
        let chosenR = baseR;
        let found = false;
        const offsets = [0, 18, -14, 36, 56, -28, 78, 102, -42];
        for (const dr of offsets) {
          const r = baseR + dr;
          const x = Math.cos(ang) * r;
          const y = Math.sin(ang) * r;
          if (bayField.isRoadBlocked(x, y, 5)) continue;
          if (isInsideMedievalCore && isInsideMedievalCore(x, y, 16)) continue;
          chosenR = r;
          found = true;
          break;
        }
        raw.push({
          x: Math.cos(ang) * chosenR,
          y: Math.sin(ang) * chosenR,
          valid: found,
        });
      }

      const smoothed = smoothRingPoints(raw, 4, true);
      // 保留所有陆地安全点并闭合首尾
      const ringPts = [];
      for (let i = 0; i < smoothed.length; i++) {
        const p = smoothed[i];
        if (!bayField.isRoadBlocked(p.x, p.y, 3)) {
          ringPts.push(p);
        }
      }
      if (ringPts.length >= 16) {
        // 如果首尾距离合理且中点陆地可通，闭合 360° 环线
        const first = ringPts[0], last = ringPts[ringPts.length - 1];
        const mx = (first.x + last.x) * 0.5, my = (first.y + last.y) * 0.5;
        if (Math.hypot(first.x - last.x, first.y - last.y) < 220 && !bayField.isRoadBlocked(mx, my, 3)) {
          ringPts.push({ x: first.x, y: first.y });
        }
        this.plannedRingPts = ringPts;
      }
    }

    /**
     * 找出老城中现有二级(major)主干放射线的方位角缺口，精选 4 条贯通性最好的三级(arterial)路走廊升级为二级主干
     */
    _planMedievalSpokeUpgrades({ builtMedRoads }) {
      if (!builtMedRoads || !builtMedRoads.length) return;

      // 1. 统计现有中世纪 major 干道在 r=320m 附近的方位角
      const existingAngles = [];
      for (let i = 0; i < builtMedRoads.length; i++) {
        const rd = builtMedRoads[i];
        if (rd.tier !== 'major') continue;
        const d = Math.hypot(rd.mx, rd.my);
        if (d >= 180 && d <= 480) {
          const ang = Math.atan2(rd.my, rd.mx);
          if (!existingAngles.some(a => Math.abs(Math.atan2(Math.sin(ang - a), Math.cos(ang - a))) < 0.34)) {
            existingAngles.push(ang);
          }
        }
      }

      // 2. 在 360° 选出 4 个距离现有 major 最远的缺口方位角
      const targetGaps = [];
      const allCovered = existingAngles.slice();
      for (let k = 0; k < 4; k++) {
        let bestAng = 0;
        let bestMinSep = -1;
        for (let deg = 0; deg < 360; deg += 5) {
          const ang = (deg * Math.PI) / 180;
          let minSep = Math.PI;
          for (const a of allCovered) {
            const sep = Math.abs(Math.atan2(Math.sin(ang - a), Math.cos(ang - a)));
            if (sep < minSep) minSep = sep;
          }
          if (minSep > bestMinSep) {
            bestMinSep = minSep;
            bestAng = ang;
          }
        }
        if (bestMinSep >= 0.28) {
          targetGaps.push(bestAng);
          allCovered.push(bestAng);
        }
      }

      // 3. 沿每个缺口方位角（±14° 扇面内，且路段走向偏径向），挑选连续的 arterial 路段升级为 major
      const seen = new Set();
      for (let gi = 0; gi < targetGaps.length; gi++) {
        const gapAng = targetGaps[gi];
        const dirX = Math.cos(gapAng), dirY = Math.sin(gapAng);
        const candidates = [];

        for (let i = 0; i < builtMedRoads.length; i++) {
          const rd = builtMedRoads[i];
          if (rd.tier !== 'arterial' || seen.has(rd)) continue;
          const d = Math.hypot(rd.mx, rd.my);
          if (d < 65 || d > 560) continue;
          const ang = Math.atan2(rd.my, rd.mx);
          const sep = Math.abs(Math.atan2(Math.sin(ang - gapAng), Math.cos(ang - gapAng)));
          if (sep > 0.22) continue;

          // 检验路段方向是否以径向为主（避免把整圈横街都拓宽）
          const dx = rd.bx - rd.ax, dy = rd.by - rd.ay;
          const L = Math.hypot(dx, dy) || 1;
          const radialAlign = Math.abs((dx * dirX + dy * dirY) / L);
          if (radialAlign < 0.52) continue;

          candidates.push({ rd, d, sep });
        }

        // 按半径分段，每 45m 选最贴近缺口中轴的 1~2 条动脉段，形成干净的贯通升级放射线
        candidates.sort((a, b) => a.d - b.d);
        const bucketCount = new Map();
        for (const c of candidates) {
          const b = Math.floor(c.d / 45);
          const cnt = bucketCount.get(b) || 0;
          if (cnt >= 2) continue;
          bucketCount.set(b, cnt + 1);
          seen.add(c.rd);
          const radialNorm = Math.min(1, c.d / 550);
          // 从外缘向城心渐进拓宽升级（0.28 -> 0.56）
          const birthWaveT = 0.28 + (1 - radialNorm) * 0.22 + gi * 0.025;
          this.plannedMedUpgrades.push({ road: c.rd, birthWaveT });
        }
      }
    }

    /**
     * 规划外围一级高速公路环（Outer Industrial Expressway）：
     * 绕开山体与湖泊，串联 4 座郊区职能工业区（保持安全缓冲不穿厂房），并预规划工业区与放射主干的互通匝道
     */
    _planOuterExpressway({ bayField, campuses = [], hubs = [] }) {
      const N = 72;
      const samples = [];

      // 为每个方位角计算理想高速半径：尽量靠近该扇区的郊区工业区外缘（或 1580m 标准外环）
      for (let i = 0; i < N; i++) {
        const ang = (i / N) * Math.PI * 2;
        let targetR = 1520;
        let weightSum = 0.4;
        let weightedR = targetR * weightSum;

        for (let ci = 0; ci < campuses.length; ci++) {
          const c = campuses[ci];
          const cAng = Math.atan2(c.cy, c.cx);
          const sep = Math.abs(Math.atan2(Math.sin(ang - cAng), Math.cos(ang - cAng)));
          if (sep < 0.65) {
            const w = Math.pow(1 - sep / 0.65, 2) * 2.2;
            const cR = Math.hypot(c.cx, c.cy);
            // 从工业区外侧/内侧 160m 处优雅擦边通过（绝不劈穿厂区！）
            const passR = cR > 1650 ? (cR - 195) : (cR + 185);
            weightedR += passR * w;
            weightSum += w;
          }
        }
        targetR = Math.max(1180, Math.min(1980, weightedR / weightSum));

        // 避让水体、陡山、以及四大工业区内部地块
        const isBlockedForHwy = (x, y) => {
          if (bayField.isRoadBlocked(x, y, 8)) return true;
          if (Math.hypot(x, y) < 1020) return true;
          for (let ci = 0; ci < campuses.length; ci++) {
            const c = campuses[ci];
            const dx = x - c.cx, dy = y - c.cy;
            const u = dx * c.ux + dy * c.uy;
            const v = dx * c.vx + dy * c.vy;
            for (let pi = 0; pi < c.parcels.length; pi++) {
              const pr = c.parcels[pi];
              if (u >= pr.u0 - 22 && u <= pr.u1 + 22 && v >= pr.v0 - 22 && v <= pr.v1 + 22) return true;
            }
          }
          return false;
        };

        let chosen = null;
        const deltas = [0, 35, -35, 75, -75, 120, -120, 175, -175, 235, -235, 300, -300];
        for (const dr of deltas) {
          const r = targetR + dr;
          if (r < 1060 || r > 2180) continue;
          const x = Math.cos(ang) * r;
          const y = Math.sin(ang) * r;
          if (!isBlockedForHwy(x, y)) {
            chosen = { x, y, ang, r };
            break;
          }
        }
        samples.push(chosen);
      }

      // 把连续有效点拆分成平滑连续的高速公路弧段（允许在极陡山脊处断开而不穿山）
      const rawArcs = [];
      let curArc = [];
      const flushArc = () => {
        if (curArc.length >= 6) rawArcs.push(curArc);
        curArc = [];
      };

      const segClear = (a, b) => {
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d > 380) return false;
        const steps = Math.max(3, Math.ceil(d / 20));
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const sx = a.x + (b.x - a.x) * t;
          const sy = a.y + (b.y - a.y) * t;
          if (bayField.isRoadBlocked(sx, sy, 4)) return false;
        }
        return true;
      };

      for (let i = 0; i < N; i++) {
        const pt = samples[i];
        if (!pt) { flushArc(); continue; }
        if (curArc.length > 0 && !segClear(curArc[curArc.length - 1], pt)) {
          flushArc();
        }
        curArc.push(pt);
      }
      flushArc();

      // 如果首弧与尾弧能在 0° 处无缝合龙，合并成一个完整闭环或大连续弧！
      if (rawArcs.length >= 2) {
        const firstArc = rawArcs[0];
        const lastArc = rawArcs[rawArcs.length - 1];
        if (segClear(lastArc[lastArc.length - 1], firstArc[0])) {
          const merged = [...lastArc, ...firstArc];
          rawArcs.pop();
          rawArcs[0] = merged;
        }
      }

      for (let ai = 0; ai < rawArcs.length; ai++) {
        const arc = rawArcs[ai];
        const isClosed = arc.length >= 24 && segClear(arc[arc.length - 1], arc[0]);
        const sm = smoothRingPoints(arc, 3, isClosed);
        if (isClosed) sm.push({ x: sm[0].x, y: sm[0].y });
        // 加密重采样为 ~38m 均匀节点，让 GIF 里的逐段修建动画极其丝滑
        const dense = [];
        for (let k = 0; k < sm.length - 1; k++) {
          const a = sm[k], b = sm[k + 1];
          const d = Math.hypot(b.x - a.x, b.y - a.y);
          const steps = Math.max(1, Math.round(d / 38));
          for (let s = 0; s < steps; s++) {
            const t = s / steps;
            dense.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
          }
        }
        dense.push(sm[sm.length - 1]);
        if (dense.length >= 12) {
          this.plannedHighwayPolys.push(dense);
          this.highwayProgress.push(0);
        }
      }
    }

    /**
     * 随 modernWaveT 单调推进内环二级大道、老城放射干道升级、外围一级高速与互通匝道（0% 闪烁）
     */
    syncProgress({ modernWaveT, streamlines, highwayRoads, bayField, campuses = [], isFinalPass = false }) {
      if (!this.initialized || !streamlines) return;

      // 1. 渐进修建老城外缘闭合二级环线（waveT 0.22 -> 0.54）
      if (this.plannedRingPts.length >= 10 && (isFinalPass || modernWaveT >= 0.22)) {
        const frac = isFinalPass ? 1.0 : Math.min(1.0, (modernWaveT - 0.22) / 0.32);
        const targetCount = Math.max(2, Math.round(frac * this.plannedRingPts.length));
        if (targetCount > this.ringCommittedCount) {
          if (!this.ringRoadObj) {
            this.ringRoadObj = {
              pts: this.plannedRingPts.slice(0, targetCount),
              tier: 'major',
              isRingBoulevard: true,
              _segBornSteps: [],
            };
            streamlines.majorRoads.push(this.ringRoadObj);
          } else {
            for (let k = this.ringCommittedCount; k < targetCount; k++) {
              this.ringRoadObj.pts.push(this.plannedRingPts[k]);
            }
          }
          this.ringCommittedCount = targetCount;
        }
      }

      // 2. 渐进将精选的 4 条老城三级放射线升级为二级沥青主干（waveT 0.28 -> 0.58）
      for (let i = 0; i < this.plannedMedUpgrades.length; i++) {
        const up = this.plannedMedUpgrades[i];
        if (this.upgradedMedRoadSet.has(up.road)) continue;
        if (!isFinalPass && modernWaveT < up.birthWaveT) continue;
        this.upgradedMedRoadSet.add(up.road);
        up.road.tier = 'major';
        up.road.upgradedToMajor = true;
        up.road.asphaltT = Math.max(up.road.asphaltT || 0, 0.85);
        this.medUpgradesApplied++;
      }

      // 3. 渐进修建外围一级高速公路环（waveT 0.42 -> 0.88）
      if (highwayRoads && (isFinalPass || modernWaveT >= 0.42)) {
        const frac = isFinalPass ? 1.0 : Math.min(1.0, (modernWaveT - 0.42) / 0.46);
        for (let ai = 0; ai < this.plannedHighwayPolys.length; ai++) {
          const poly = this.plannedHighwayPolys[ai];
          const targetCount = Math.max(2, Math.round(frac * poly.length));
          if (targetCount > this.highwayProgress[ai]) {
            if (!this.highwayRoadObjs[ai]) {
              const obj = {
                pts: poly.slice(0, targetCount),
                tier: 'highway',
                isHighway: true,
                _segBornSteps: [],
              };
              this.highwayRoadObjs[ai] = obj;
              highwayRoads.push(obj);
            } else {
              for (let k = this.highwayProgress[ai]; k < targetCount; k++) {
                this.highwayRoadObjs[ai].pts.push(poly[k]);
              }
            }
            this.highwayProgress[ai] = targetCount;
          }
        }
      }

      // 4. 自动为已建成的高速公路段接通互通匝道（连接四大郊区工业区 + 外部主干道）
      if (this.highwayRoadObjs.length > 0 && (isFinalPass || modernWaveT >= 0.52)) {
        this._syncHighwayRamps({ streamlines, highwayRoads, bayField, campuses, isFinalPass });
      }
    }

    _syncHighwayRamps({ streamlines, highwayRoads, bayField, campuses, isFinalPass }) {
      // 收集当前已建成的高速公路节点
      const hwyPts = [];
      for (let i = 0; i < this.highwayRoadObjs.length; i++) {
        const obj = this.highwayRoadObjs[i];
        if (!obj || !obj.pts) continue;
        for (let k = 0; k < obj.pts.length; k += 2) {
          hwyPts.push(obj.pts[k]);
        }
      }
      if (!hwyPts.length) return;

      const tryAddRamp = (key, targetPt, maxDist) => {
        if (this.rampCommitted.has(key)) return;
        let bestH = null, bestD = maxDist;
        for (let i = 0; i < hwyPts.length; i++) {
          const hp = hwyPts[i];
          const d = Math.hypot(hp.x - targetPt.x, hp.y - targetPt.y);
          if (d >= 18 && d < bestD) {
            bestD = d;
            bestH = hp;
          }
        }
        if (!bestH) return;

        // 校验匝道不触水、不穿山
        const steps = Math.max(3, Math.ceil(bestD / 16));
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const sx = bestH.x + (targetPt.x - bestH.x) * t;
          const sy = bestH.y + (targetPt.y - bestH.y) * t;
          if (bayField && bayField.isRoadBlocked(sx, sy, 2)) return;
        }

        // 双线平滑斜坡匝道（模拟标准高速出口立交）
        const ramp = {
          pts: [{ x: bestH.x, y: bestH.y }, { x: targetPt.x, y: targetPt.y }],
          tier: 'major',
          isHighwayRamp: true,
          isCampusRoad: false,
          _segBornSteps: [],
        };
        this.rampCommitted.add(key);
        this.plannedRamps.push(ramp);
        streamlines.majorRoads.push(ramp);
      };

      // A. 每个郊区职能工业区优先修 1 条直连高速的货运互通匝道
      for (let ci = 0; ci < campuses.length; ci++) {
        const c = campuses[ci];
        if (!c.activated) continue;
        // 选取距离高速最近的一个工业区接口
        let bestStub = null, bestD = 360;
        for (let si = 0; si < (c.gateStubs || []).length; si++) {
          const st = c.gateStubs[si];
          for (let hi = 0; hi < hwyPts.length; hi++) {
            const d = Math.hypot(hwyPts[hi].x - st.pt.x, hwyPts[hi].y - st.pt.y);
            if (d < bestD) { bestD = d; bestStub = st; }
          }
        }
        if (bestStub) {
          tryAddRamp(`campus_${c.id}`, bestStub.pt, 360);
        }
      }

      // B. 每 60° 方位角扇区，将 1 条最靠近高速的现代主干(major)接入高速形成城市立交口（全城约 5~6 座主干立交）
      for (let bin = 0; bin < 6; bin++) {
        const key = `sector_${bin}`;
        if (this.rampCommitted.has(key)) continue;
        const binMin = (bin / 6) * Math.PI * 2 - Math.PI;
        const binMax = ((bin + 1) / 6) * Math.PI * 2 - Math.PI;
        let bestRdPt = null, bestD = isFinalPass ? 260 : 200;

        for (let ri = 0; ri < streamlines.majorRoads.length; ri++) {
          const rd = streamlines.majorRoads[ri];
          if (rd.isRingBoulevard || rd.isHighwayRamp || rd.isCampusRoad) continue;
          const pts = rd.pts;
          if (!pts || pts.length < 3) continue;
          for (let k = 0; k < pts.length; k += 2) {
            const p = pts[k];
            const dCore = Math.hypot(p.x, p.y);
            if (dCore < 1050) continue;
            const ang = Math.atan2(p.y, p.x);
            if (ang < binMin || ang >= binMax) continue;
            for (let hi = 0; hi < hwyPts.length; hi++) {
              const d = Math.hypot(hwyPts[hi].x - p.x, hwyPts[hi].y - p.y);
              if (d >= 20 && d < bestD) {
                bestD = d;
                bestRdPt = p;
              }
            }
          }
        }
        if (bestRdPt) {
          tryAddRamp(key, bestRdPt, 260);
        }
      }
    }
  }

  global.HighwayRingPlanner = HighwayRingPlanner;
})(window);
