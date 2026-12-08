/**
 * @file planning/blueprint_scheduler.js
 * @description v7.8 开放式「板块蓝图批处理调度器 + 玩家自修道路模板与局部区域蓝图重算引擎（BlueprintSectorScheduler）」。
 *
 * 核心能力：
 * 1. 板块化发展（Sector-by-Sector）：将城市划分为 6 个方向板块，根据资源点/副中心分布赋予差异化板块权重，
 *    优先把高权重板块的当前蓝图批次修完，再规划下一板块的蓝图；
 * 2. 严守蓝图批次完成门控（Batch Completion Barrier）：当前批次可施工蓝图未全部建完前，
 *    不推进下一批波前规划、也不允许时序管理器抢跑进入下一阶段；
 * 3. 按权重逐条街道修建：低权重板块 1~2 根街/月，高权重核心板块 3~5 根街/月，每根街逐段平滑修到底；
 * 4. 玩家自修道路 & 一键路网模板（自由拉线 / # 井字 / ⊞ 田字 / ✚ 十字 / ⭕ 环岛）+ 精准「局部区域蓝图重算」：
 *    玩家暂停并在蓝图区修建道路后，仅在影响半径内精准清理冲突未开工蓝图（不伤已建路、不伤远处无关蓝图），
 *    把玩家新路注册进 SpatialGrid 防止重叠，并沿玩家新路的所有开放接驳口实时重算新一轮无缝对接的蓝色规划蓝图！
 * @version 7.8.0
 */
(function () {
  const NUM_SECTORS = 6;

  function sampleLinePts(x1, y1, x2, y2, step = 24) {
    const d = Math.hypot(x2 - x1, y2 - y1);
    const n = Math.max(2, Math.ceil(d / step));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t, birthT: 0, state: 'built' });
    }
    return pts;
  }

  function rotPt(lx, ly, cx, cy, cosA, sinA) {
    return { x: cx + lx * cosA - ly * sinA, y: cy + lx * sinA + ly * cosA };
  }

  function ptSegDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    if (l2 < 1e-6) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
  }

  class BlueprintSectorScheduler {
    constructor(field) {
      this.field = field;
      this.activeSectorIdx = 0;
      this.sectorWeights = new Array(NUM_SECTORS).fill(0.5);
      this.buildableRoadCount = 0;
      this.buildingNowCount = 0;
      this.batchId = 1;
      this._stallMonths = 0;
      this._sectorRunBias = new Array(NUM_SECTORS).fill(0);
    }

    setRunNonce(nonce) {
      let a = ((nonce >>> 0) ^ 0x9e3779b9) >>> 0;
      this._schedRng = function () {
        a |= 0; a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      // 每次建城给 6 个城市扇区赋予不同发展倾向（±0.16），同一张地图每次先繁荣的片区都不一样！
      this._sectorRunBias = Array.from({ length: NUM_SECTORS }, () => (this._schedRng() - 0.48) * 0.32);
    }

    reset() {
      this.activeSectorIdx = 0;
      this.sectorWeights = new Array(NUM_SECTORS).fill(0.5);
      this.buildableRoadCount = 0;
      this.buildingNowCount = 0;
      this.batchId = 1;
      this._stallMonths = 0;
    }

    getSectorIndex(x, y) {
      const ang = Math.atan2(y, x) + Math.PI;
      return Math.min(NUM_SECTORS - 1, Math.floor((ang / (Math.PI * 2)) * NUM_SECTORS));
    }

    updateSectorWeights(sim) {
      const w = new Array(NUM_SECTORS).fill(0.35);
      const hubs = (this.field && this.field.hubs) || [];
      for (let i = 1; i < hubs.length; i++) {
        const h = hubs[i];
        if (sim.isMedieval && h.era === 'modern_far') continue;
        const sIdx = this.getSectorIndex(h.x, h.y);
        const boost = (sim._activatedHubIndices && sim._activatedHubIndices.has(i)) ? 0.55 : 0.25;
        w[sIdx] = Math.min(1.0, w[sIdx] + boost);
      }
      for (const sc of (sim.subcenters || [])) {
        const sIdx = this.getSectorIndex(sc.x, sc.y);
        w[sIdx] = Math.min(1.0, w[sIdx] + 0.45);
      }
      const doWave = !(this.field && this.field.randConfig && this.field.randConfig.sectorWave === false);
      if (doWave && this._sectorRunBias) {
        for (let k = 0; k < NUM_SECTORS; k++) {
          w[k] = Math.max(0.18, Math.min(1.0, w[k] + (this._sectorRunBias[k] || 0)));
        }
      }
      this.sectorWeights = w;
    }

    isCurrentBatchComplete() {
      return this.buildableRoadCount === 0 || this._stallMonths >= 2;
    }

    stepBuildStreets(sim, isMedieval, filterSegmentFn) {
      this.updateSectorWeights(sim);
      const byRoad = new Map();
      const roadHasBuilt = sim._builtRoadIds || new Set();
      const active = sim.activePlannedSegments || sim.plannedSegments || [];

      // v9.11 仅扫描轻量活跃待建列表 activePlannedSegments，建成/取消/剪枝即 swap-pop 移出（33ms → <0.8ms！）
      for (let i = active.length - 1; i >= 0; i--) {
        if (window.PerfStats) window.PerfStats.schedScans++;
        const s = active[i];
        if (s.state !== 'planned') {
          if (s.state === 'built') roadHasBuilt.add(s.road.id);
          active[i] = active[active.length - 1]; active.pop();
          continue;
        }
        if (s.a._pruned || s.b._pruned) {
          s.state = 'cancelled';
          active[i] = active[active.length - 1]; active.pop();
          continue;
        }
        const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
        // v9.29 敌占领地施工冻结：敌军占领区内暂缓修路（保留蓝图），收复后自动恢复修建
        if (sim && sim.warfare && sim.warfare.isPointFrozenByOccupation && sim.warfare.isPointFrozenByOccupation(mx, my)) continue;
        if (this.field.inPlayerZone(mx, my, 4)) {
          s.state = 'cancelled';
          active[i] = active[active.length - 1]; active.pop();
          continue;
        }

        const decision = filterSegmentFn(s, mx, my);
        if (decision === 'cancel') {
          s.state = 'cancelled';
          active[i] = active[active.length - 1]; active.pop();
          continue;
        }
        if (decision !== 'buildable') continue;

        const mature = sim._fastOneShot || sim.totalMonths === 0 || (sim.totalMonths - (s.plannedMonth || 0)) >= 1;

        let grp = byRoad.get(s.road.id);
        if (!grp) {
          const sIdx = this.getSectorIndex(mx, my);
          const dVal = this.field.urbanDensity(mx, my);
          const tierScore = s.tier === 'major' ? 3 : (s.tier === 'arterial' ? 2 : 1);
          // v9.6 一级新区中心建设倾斜：高新区/天府新区出现后，把更多施工资源倾斜给一级新区（主城成熟后自然放缓）！
          let primaryBoost = 0;
          let inPrimaryZone = false;
          if (!isMedieval && sim.subcenters && sim.subcenters.length) {
            for (const sc of sim.subcenters) {
              if (sc.level === 1 && Math.hypot(mx - sc.x, my - sc.y) < 2750) {
                primaryBoost = 1.2;
                inPrimaryZone = true;
                break;
              }
            }
          }
          grp = {
            id: s.road.id,
            segs: [],
            matureSegs: [],
            inProg: roadHasBuilt.has(s.road.id),
            inPrimaryZone,
            sectorIdx: sIdx,
            sectorWeight: Math.min(2.2, (this.sectorWeights[sIdx] || 0.4) + primaryBoost),
            density: dVal + primaryBoost * 0.5,
            tierScore,
          };
          byRoad.set(s.road.id, grp);
        }
        grp.segs.push(s);
        if (mature) grp.matureSegs.push(s);
      }

      this.buildableRoadCount = byRoad.size;
      if (byRoad.size === 0) {
        this.buildingNowCount = 0;
        this._stallMonths++;
        return { builtStreets: 0, remainingRoads: 0 };
      }

      const matureGroups = Array.from(byRoad.values()).filter((g) => g.matureSegs.length > 0);
      if (!matureGroups.length) {
        this.buildingNowCount = 0;
        this._stallMonths = 0;
        return { builtStreets: 0, remainingRoads: byRoad.size };
      }

      const hasInActive = matureGroups.some((g) => g.sectorIdx === this.activeSectorIdx);
      if (!hasInActive) {
        let bestS = matureGroups[0].sectorIdx;
        let bestW = -1;
        for (const g of matureGroups) {
          const doWave2 = !(this.field && this.field.randConfig && this.field.randConfig.sectorWave === false);
          const jitter = (doWave2 && this._schedRng) ? (this._schedRng() - 0.5) * 0.14 : 0;
          const score = g.sectorWeight + g.density * 0.35 + jitter;
          if (score > bestW) { bestW = score; bestS = g.sectorIdx; }
        }
        this.activeSectorIdx = bestS;
      }

      matureGroups.sort((a, b) => {
        if (a.inProg !== b.inProg) return a.inProg ? -1 : 1;
        if (a.inPrimaryZone !== b.inPrimaryZone) return a.inPrimaryZone ? -1 : 1;
        const aFocus = a.sectorIdx === this.activeSectorIdx ? 1 : 0;
        const bFocus = b.sectorIdx === this.activeSectorIdx ? 1 : 0;
        if (aFocus !== bFocus) return bFocus - aFocus;
        if (Math.abs(a.sectorWeight - b.sectorWeight) > 0.08) return b.sectorWeight - a.sectorWeight;
        if (a.tierScore !== b.tierScore) return b.tierScore - a.tierScore;
        return b.density - a.density;
      });

      const lead = matureGroups[0];
      const effWeight = Math.max(lead.density, lead.sectorWeight);
      let maxStreets;
      if (sim._fastOneShot) {
        maxStreets = 999;
      } else if (sim.totalMonths === 0) {
        maxStreets = 2;
      } else if (isMedieval) {
        maxStreets = effWeight >= 0.72 ? 3 : (effWeight >= 0.48 ? 2 : 1);
      } else {
        maxStreets = effWeight >= 0.72 ? 5 : (effWeight >= 0.48 ? 3 : 2);
      }

      let builtStreets = 0;
      let builtAny = false;
      for (const g of matureGroups) {
        if (builtStreets >= maxStreets) break;
        builtStreets++;
        const segQuota = sim._fastOneShot
          ? 999
          : (isMedieval ? (g.density >= 0.65 ? 8 : 5) : (g.density >= 0.68 ? 10 : (g.density >= 0.45 ? 7 : 5)));
        const n = Math.min(segQuota, g.matureSegs.length);
        for (let i = 0; i < n; i++) {
          const s = g.matureSegs[i];
          if (sim.markSegmentBuilt) {
            sim.markSegmentBuilt(s);
          } else {
            s.state = 'built';
            s.a.birthT = 0; s.b.birthT = 0;
            s.a.state = 'built'; s.b.state = 'built';
          }
          builtAny = true;
        }
      }

      let rem = 0;
      for (const g of byRoad.values()) {
        if (g.segs.some((s) => s.state === 'planned')) rem++;
      }
      if (builtAny && sim.activePlannedSegments) {
        const act = sim.activePlannedSegments;
        for (let i = act.length - 1; i >= 0; i--) {
          if (act[i].state !== 'planned') {
            act[i] = act[act.length - 1]; act.pop();
          }
        }
      }
      this.buildableRoadCount = rem;
      this.buildingNowCount = builtStreets;
      this._stallMonths = builtAny ? 0 : (this._stallMonths + 1);
      return { builtStreets, remainingRoads: rem };
    }

    /**
     * 一键路网模板生成器：支持 井字(#) / 田字(⊞) / 十字(✚) / 环岛放射(⭕) / 自由拉线(✏)。
     * 每条返回道路附带 `{ tier, pts, portals }`，其中 `portals` 显式标出所有对外接驳端点与出射向量！
     */
    static buildStampTemplate(type, cx, cy, angleDeg = 0, scale = 260, tier = 'major') {
      const rad = (angleDeg * Math.PI) / 180;
      const cosA = Math.cos(rad), sinA = Math.sin(rad);
      const mkRoad = (ax, ay, bx, by, hasStartPortal = true, hasEndPortal = true) => {
        const p1 = rotPt(ax, ay, cx, cy, cosA, sinA);
        const p2 = rotPt(bx, by, cx, cy, cosA, sinA);
        const pts = sampleLinePts(p1.x, p1.y, p2.x, p2.y, 24);
        const dx = p2.x - p1.x, dy = p2.y - p1.y;
        const portals = [];
        if (hasStartPortal) portals.push({ x: p1.x, y: p1.y, dx: -dx, dy: -dy });
        if (hasEndPortal) portals.push({ x: p2.x, y: p2.y, dx, dy });
        return { tier, pts, portals, isPlayerRoad: true };
      };

      const h = scale * 0.5;
      if (type === 'hash') {
        // # 井字路网：2 横 2 纵，8 个对外接驳口
        const o = scale * 0.24;
        const ext = scale * 0.68;
        return [
          mkRoad(-ext, -o, ext, -o, true, true),
          mkRoad(-ext, o, ext, o, true, true),
          mkRoad(-o, -ext, -o, ext, true, true),
          mkRoad(o, -ext, o, ext, true, true),
        ];
      }
      if (type === 'grid_tian') {
        // ⊞ 田字路网：外框闭合 + 内部十字并探出 4 个对外接驳口
        const ext = h * 1.24;
        return [
          mkRoad(-h, -h, h, -h, false, false),
          mkRoad(-h, h, h, h, false, false),
          mkRoad(-h, -h, -h, h, false, false),
          mkRoad(h, -h, h, h, false, false),
          mkRoad(-ext, 0, ext, 0, true, true),
          mkRoad(0, -ext, 0, ext, true, true),
        ];
      }
      if (type === 'cross') {
        // ✚ 十字干道：4 个对外接驳口
        const ext = scale * 0.68;
        return [
          mkRoad(-ext, 0, ext, 0, true, true),
          mkRoad(0, -ext, 0, ext, true, true),
        ];
      }
      if (type === 'roundabout') {
        // ⭕ 环岛放射：16 边形光滑圆岛 + 4 向放射干道
        const rRing = scale * 0.27;
        const rOut = scale * 0.72;
        const ringPts = [];
        const segs = 16;
        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2 + rad;
          ringPts.push({ x: cx + Math.cos(a) * rRing, y: cy + Math.sin(a) * rRing, birthT: 0, state: 'built' });
        }
        const roads = [{ tier, pts: ringPts, portals: [], isPlayerRoad: true }];
        for (let k = 0; k < 4; k++) {
          const a = k * Math.PI * 0.5;
          const lx1 = Math.cos(a) * rRing, ly1 = Math.sin(a) * rRing;
          const lx2 = Math.cos(a) * rOut, ly2 = Math.sin(a) * rOut;
          roads.push(mkRoad(lx1, ly1, lx2, ly2, false, true));
        }
        return roads;
      }
      return [];
    }

    static buildLineRoad(x1, y1, x2, y2, tier = 'major') {
      const pts = sampleLinePts(x1, y1, x2, y2, 24);
      const dx = x2 - x1, dy = y2 - y1;
      return [{
        tier,
        pts,
        portals: [
          { x: x1, y: y1, dx: -dx, dy: -dy },
          { x: x2, y: y2, dx, dy },
        ],
        isPlayerRoad: true,
      }];
    }

    /**
     * 精准「局部区域蓝图重算（Regional Replan）」：
     * 1. 仅在玩家新修道路的影响区（包围盒外扩 320m，且距新路 < 105m）精准取消冲突未开工蓝图；
     *    已建实体道路 100% 永久锁定不动，远处无关板块蓝图完全保留！
     * 2. 把玩家新路注册进 SpatialGrid（防重叠、让 AI 新蓝图自动 T 字吸附止步）；
     * 3. 从玩家新路的全部开放接驳口平滑向外派生新一轮蓝色规划蓝图，玩家暂停时即可立刻看见重算结果！
     */
    replanAfterPlayerRoadEdit(sim, newPlayerRoads = []) {
      if (!newPlayerRoads.length) return { cancelledCount: 0, newBlueprintSegs: 0, portalCount: 0, box: null };

      // 1. 计算局部重算影响包围盒（玩家新路外扩 260m）
      let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
      for (const pr of newPlayerRoads) {
        for (const p of (pr.pts || [])) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
      }
      const pad = sim.isMedieval ? 160 : 280;
      const box = { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad, createdMonth: sim.totalMonths };

      // 2. 局部冲突蓝图精准清理（只取消距玩家新路 < conflictR 的未开工蓝图！）
      const conflictR = sim.isMedieval ? 68 : 108;
      let cancelledCount = 0;
      const replanPool = sim.activePlannedSegments || sim.plannedSegments || [];
      for (let ri = replanPool.length - 1; ri >= 0; ri--) {
        const s = replanPool[ri];
        if (s.state !== 'planned') {
          if (sim.activePlannedSegments) { replanPool[ri] = replanPool[replanPool.length - 1]; replanPool.pop(); }
          continue;
        }
        const mx = (s.a.x + s.b.x) * 0.5, my = (s.a.y + s.b.y) * 0.5;
        if (mx < box.minX || mx > box.maxX || my < box.minY || my > box.maxY) continue;
        let hit = false;
        for (const pr of newPlayerRoads) {
          const pts = pr.pts || [];
          for (let i = 0; i < pts.length - 1; i++) {
            if (ptSegDist(mx, my, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) < conflictR) {
              hit = true;
              break;
            }
          }
          if (hit) break;
        }
        if (hit) {
          s.state = 'cancelled';
          if (sim.activePlannedSegments) { replanPool[ri] = replanPool[replanPool.length - 1]; replanPool.pop(); }
          cancelledCount++;
        }
      }

      // 3. 把玩家新路注册进 SpatialGrid（防 AI 新蓝图压线重叠），并沿所有对外接驳口派生新蓝图！
      if (sim.gen && sim.gen.registerInheritedRoads) {
        sim.gen.registerInheritedRoads(newPlayerRoads, sim.medievalWall ? sim.medievalWall.verts : null);
      }
      let portalCount = 0;
      for (const pr of newPlayerRoads) {
        const tier = pr.tier || 'major';
        const portals = pr.portals && pr.portals.length
          ? pr.portals
          : (pr.pts && pr.pts.length >= 2 ? [
              { x: pr.pts[0].x, y: pr.pts[0].y, dx: pr.pts[0].x - pr.pts[1].x, dy: pr.pts[0].y - pr.pts[1].y },
              { x: pr.pts[pr.pts.length - 1].x, y: pr.pts[pr.pts.length - 1].y, dx: pr.pts[pr.pts.length - 1].x - pr.pts[pr.pts.length - 2].x, dy: pr.pts[pr.pts.length - 1].y - pr.pts[pr.pts.length - 2].y },
            ] : []);
        for (const pt of portals) {
          if (sim.gen && sim.gen.spawnOutwardContinuation) {
            sim.gen.spawnOutwardContinuation(pt.x, pt.y, pt.dx, pt.dy, tier);
            portalCount++;
          }
        }
      }

      // 4. 立即针对新接驳口生成一轮新的蓝色规划蓝图（不改变远处波前，但确保玩家新路周边立刻亮出重算蓝图！）
      this.batchId++;
      this._stallMonths = 0;
      const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5;
      this.activeSectorIdx = this.getSectorIndex(cx, cy);
      let newBlueprintSegs = 0;
      if (sim.gen && sim._ingestPlanned) {
        const localHorizon = Math.max(sim.horizonR || 0.35, Math.min(0.92, (sim.builtR || 0.30) + 0.14));
        const extra = sim.gen.expandHorizonTo(localHorizon, sim.activeCorridors);
        sim._ingestPlanned(extra);
        newBlueprintSegs = extra.length;
      }
      sim.lastReplanBox = box;
      return { cancelledCount, newBlueprintSegs, portalCount, box };
    }
  }

  window.BlueprintSectorScheduler = BlueprintSectorScheduler;
})();
