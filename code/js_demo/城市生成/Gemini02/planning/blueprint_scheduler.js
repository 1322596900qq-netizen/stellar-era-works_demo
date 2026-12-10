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
      this.inProgressSiteCount = 0;
      this.activeRingRadiusM = 145;
      // v9.58.0 细粒度微批次蓝图再拆分器（不改城市规划几何，仅按 80% 完工门控 + 疏密比例 + 二级辐射校验分批释放！）
      this.microBatchIndex = 0;
      this.currentBatchSegs = [];
      this.lastBatchCompletionPct = 100;
      this.currentMinorRatio = 0;
      this.orphanMinorBlockedCount = 0;
      this.buildingNowCount = 0;
      this.batchId = 1;
      this.activeRingRadiusM = 145;
      this.microBatchIndex = 0;
      this.currentBatchSegs = [];
      this.lastBatchCompletionPct = 100;
      this.currentMinorRatio = 0;
      this.orphanMinorBlockedCount = 0;
      this._stallMonths = 0;
      this._selfHealCount = 0;
      this._selfHealCells = new Set();
      this._lastSelfHealMonth = -99;
      this._lastZeroRefreshSkel = -1;
      this._lastZeroRefreshMonth = -99;
      this._dormantWakeSig = '';
      this._cityBuildoutComplete = false;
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
      this._selfHealCount = 0;
      if (this._selfHealCells) this._selfHealCells.clear(); else this._selfHealCells = new Set();
      this._lastSelfHealMonth = -99;
      this._lastZeroRefreshSkel = -1;
      this._lastZeroRefreshMonth = -99;
      this._dormantWakeSig = '';
      this._cityBuildoutComplete = false;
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
        let boost = (sim._activatedHubIndices && sim._activatedHubIndices.has(i)) ? 0.55 : 0.25;
        // [Antigravity01] 资源需求反哺资源小镇发展：某一级资源紧缺时自动拉高对应资源小镇扇区权重，驱动市民扩建小镇提升产率！
        const town = sim && sim.economy && sim.economy.resourceTowns && sim.economy.resourceTowns.get(i);
        if (town && town.unlocked && town.demandWeight > 0.35) {
          const urgBoost = (window.STELLAR_ECONOMY_CONFIG && window.STELLAR_ECONOMY_CONFIG.TOWN_GROWTH_CONFIG && window.STELLAR_ECONOMY_CONFIG.TOWN_GROWTH_CONFIG.demandUrgencyBoost) || 0.65;
          boost += town.demandWeight * urgBoost * 0.55;
        }
        w[sIdx] = Math.min(1.2, w[sIdx] + boost);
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
      // BUG-21 修复：只要仍有“道路类”在建施工工地（inProgressRoadSiteCount > 0），严禁提前放行新蓝图或跨时代！
      // 非道路工地（城墙/沥青/小镇附属）不参与路网批次完成判定，否则跨海运输一跑就是几十秒，会把现代外扩永久钉死。
      if (this.inProgressRoadSiteCount > 0) return false;
      return this.buildableRoadCount === 0 || this._stallMonths >= 4;
    }

    /**
     * v9.58.0 微批次蓝图再拆分器：
     * - 不改动任何已有道路规划几何，仅将未释放蓝图拆为极细粒度批次；
     * - 中世纪：开局仅放 3~4 根稀疏核心街道，之后每次仅放 3~5 根街道；
     * - 现代：每次按「单个街区（约 1 条次干 + 周边 4~6 条支路）」释放；
     * - 疏密比例锁死：统计 (已建 + 已释放蓝图) 的三级道路占比，低于目标时优先在二级/一级辐射半径内补齐三级道路；
     * - 严禁空规划三级路：任何三级道路必须处于已建或已释放的二级/一级道路辐射范围内（中世纪 115m / 现代 185m）才允许放蓝图！
     */
    _releaseNextMicroBatch(sim, isMedieval, unreleasedGroups, hub0) {
      if (sim && sim.skelCoverage && (sim.skelCoverage.lastUpdateMonth !== (sim.totalMonths || 0) || !sim.skelCoverage.stats || sim.skelCoverage.stats.skelSegsStamped === 0)) {
        sim.skelCoverage.rebuildFromSim(sim);
      }
      if (!unreleasedGroups || !unreleasedGroups.length) return 0;

      // 1. 收集所有已建或已释放的 1+2 级骨架锚点，以及实时 (已建 + 已释放蓝图) 的疏密比例
      const skelAnchors = [];
      let skelSegs = 0, minorSegs = 0;
      const allSegs = sim.plannedSegments || [];
      for (let i = 0; i < allSegs.length; i++) {
        const s = allSegs[i];
        if (!s || !s.a || !s.b) continue;
        if (s.state === 'built') {
          if (s.tier === 'minor') minorSegs++;
          else {
            skelSegs++;
            // v10.5.0 仅用已真实建成的 1/2 级骨架作为三级路辐射锚点，杜绝未建先长三级路
            skelAnchors.push({ x: (s.a.x + s.b.x) * 0.5, y: (s.a.y + s.b.y) * 0.5 });
          }
        } else if (s.state === 'planned' && s._batchReleased) {
          if (s.tier === 'minor') minorSegs++;
          else skelSegs++;
        }
      }
      // 同时计入中世纪归档骨架/升级商道/环城大道
      for (const list of [sim.medievalRoadsArchive, sim.ringBoulevardRoads, sim.upgradedTradeRoads]) {
        for (const r of list || []) {
          const pts = r && r.pts;
          if (!pts || pts.length < 2) continue;
          for (let k = 1; k < pts.length; k += 2) {
            skelSegs++;
            skelAnchors.push({ x: pts[k].x, y: pts[k].y });
          }
        }
      }

      const radM = isMedieval ? 130 : 235;
      const radM2 = radM * radM;
      const invRad = 1 / radM;
      // 空间哈希索引全部已建 1/2 级骨架锚点：将 O(10,000) 线性遍历降至 O(1) 3×3 邻格查表，100% 几何等价！
      const skelGrid = new Map();
      for (let i = 0; i < skelAnchors.length; i++) {
        const a = skelAnchors[i];
        const k = ((Math.floor(a.x * invRad) + 4096) << 13) | (Math.floor(a.y * invRad) + 4096);
        let b = skelGrid.get(k);
        if (!b) { b = []; skelGrid.set(k, b); }
        b.push(a);
      }
      // v10.7.0 提高一/二级骨架占比（目标 >= 35%~45%），三级路严格作为二级大格内部填充，对齐 v9.26！
      // v10.8.0 双向均衡配比：确保一/二级骨架占 35%~55%、三级街区填充占 45%~65%！
      const targetMin = isMedieval ? 0.54 : 0.68;
      const targetMax = isMedieval ? 0.68 : 0.72;

      const radCache = new Map();
      const isRadiatedBySkel = (grp, extraAnchors) => {
        const useCache = !extraAnchors || extraAnchors.length === 0;
        if (useCache) {
          const hit = radCache.get(grp.id);
          if (hit !== undefined) return hit;
        }
        const pts = [grp.mid, grp.firstPt, grp.lastPt];
        let ok = false;
        outerRad: for (let p = 0; p < pts.length; p++) {
          const pt = pts[p];
          if (!pt) continue;
          if (extraAnchors && extraAnchors.length) {
            for (let i = 0; i < extraAnchors.length; i++) {
              const dx = pt.x - extraAnchors[i].x, dy = pt.y - extraAnchors[i].y;
              if (dx * dx + dy * dy <= radM2) { ok = true; break outerRad; }
            }
          }
          const gx = Math.floor(pt.x * invRad), gy = Math.floor(pt.y * invRad);
          for (let ox = -1; ox <= 1; ox++) {
            const hi = (gx + ox + 4096) << 13;
            for (let oy = -1; oy <= 1; oy++) {
              const bucket = skelGrid.get(hi | (gy + oy + 4096));
              if (!bucket) continue;
              for (let i = 0; i < bucket.length; i++) {
                const dx = pt.x - bucket[i].x, dy = pt.y - bucket[i].y;
                if (dx * dx + dy * dy <= radM2) { ok = true; break outerRad; }
              }
            }
          }
        }
        if (useCache) radCache.set(grp.id, ok);
        return ok;
      };

      // 按距核心中心由近及远排序（由内往外！）
      // v10.5.0 主城区成熟度 < 65% 时自然优先排主城区(<=2400m)蓝图；>= 65% 后再向新区爆发铺开
      const mainMat = (!isMedieval && typeof sim.getMainCityMaturity === 'function') ? sim.getMainCityMaturity() : null;
      const prioritizeMain = Boolean(mainMat && (!mainMat.readyForSubcenters || (mainMat.pct || 0) < 0.90));
      if (prioritizeMain) {
        const mainR2 = 2850 * 2850;
        for (let i = 0; i < unreleasedGroups.length; i++) {
          const g = unreleasedGroups[i];
          const dx = g.mid.x - hub0.x, dy = g.mid.y - hub0.y;
          g._inMain2850 = (dx * dx + dy * dy <= mainR2) ? 0 : 1;
        }
      }
      unreleasedGroups.sort((a, b) => {
        if (prioritizeMain && a._inMain2850 !== b._inMain2850) return a._inMain2850 - b._inMain2850;
        return a.distToCore - b.distToCore;
      });
      const zm = sim.zoningMap;
      let hasZoningData = Boolean(zm && zm.canBuildMinorAt && zm.polygons && zm.polygons.length > 0);
      const isMinorSegAllowedStrict = (s) => {
        if (!s || !s.a || !s.b) return false;
        const smx = (s.a.x + s.b.x) * 0.5, smy = (s.a.y + s.b.y) * 0.5;
        if (sim.skelCoverage && sim.skelCoverage.lastUpdateMonth >= 0 && sim.skelCoverage.getCoverageAt(smx, smy) < 0.40) return false;
        if (!isMedieval) {
          if (!hasZoningData) return false;
          if (!zm.canBuildMinorAt(smx, smy, sim.field)) return false;
          if (!zm.canBuildMinorAt(s.a.x * 0.70 + s.b.x * 0.30, s.a.y * 0.70 + s.b.y * 0.30, sim.field)) return false;
          if (!zm.canBuildMinorAt(s.a.x * 0.30 + s.b.x * 0.70, s.a.y * 0.30 + s.b.y * 0.70, sim.field)) return false;
        }
        return true;
      };
      const zoneCache = new Map();
      const isMinorAllowedByZone = (g) => {
        // v11.0.0 逐段一致性校验：与释放循环完全同源，杜绝「选出整组但逐段全被拒」的 0 蓝图假死锁！
        if (!g || !g.segs || !g.segs.length) return false;
        const hit = zoneCache.get(g.id);
        if (hit !== undefined) return hit;
        let ok = false;
        for (let si = 0; si < g.segs.length; si++) {
          if (isMinorSegAllowedStrict(g.segs[si])) { ok = true; break; }
        }
        zoneCache.set(g.id, ok);
        return ok;
      };

      const isOpening = (this.microBatchIndex === 0);
      const scCnt = (!isMedieval && sim && sim.subcenters) ? sim.subcenters.length : 0;
      const maxRoads = isMedieval ? (isOpening ? 4 : 6) : Math.min(24, 8 + scCnt * 2);
      const maxSegs = isMedieval ? (isOpening ? 28 : 56) : Math.min(220, 95 + scCnt * 14);
      const multiCenterParallel = (!isMedieval && scCnt >= 1);

      const chosen = [];
      const chosenIds = new Set();
      const extraSkelAnchors = [];
      let chosenSegCount = 0;
      let curSkel = skelSegs, curMinor = minorSegs;
      let blockCenter = null; // 现代模式锁定单个街区中心（~195m 半径）

      const addGroup = (g) => {
        chosen.push(g);
        chosenIds.add(g.id);
        chosenSegCount += g.segs.length;
        if (g.isMinor) {
          curMinor += g.segs.length;
        } else {
          curSkel += g.segs.length;
          for (const s of g.segs) {
            extraSkelAnchors.push({ x: (s.a.x + s.b.x) * 0.5, y: (s.a.y + s.b.y) * 0.5 });
          }
        }
        if (!blockCenter) blockCenter = g.mid;
      };

      const majorCands = unreleasedGroups.filter((g) => g.tier === 'major');
      const arterialCands = unreleasedGroups.filter((g) => g.tier === 'arterial');
      const skelCands = majorCands.concat(arterialCands);
      const minorCands = unreleasedGroups.filter((g) => g.isMinor);

      if (isOpening && skelCands.length > 0) {
        for (const g of skelCands) {
          if (chosen.length >= maxRoads || chosenSegCount >= maxSegs) break;
          addGroup(g);
        }
      } else {
        // v10.9.0 严格「从高到低」分级优先：高速 > 主干(major) > 次干(arterial) > 已入闭合区划的三级(minor)
        // 每批次优先放出主干与次干闭合街区，若当前骨架已够且有已入 DCEL 区划的三级路再同步填充大格内部！
        const hasZonedMinorReady = minorCands.some((g) => isRadiatedBySkel(g, []) && isMinorAllowedByZone(g));
        const curMinorFrac0 = curMinor / Math.max(1, curSkel + curMinor);
        const skelQuota = (curMinorFrac0 < 0.44 && hasZonedMinorReady) ? 0 : (curMinorFrac0 < 0.48 ? 1 : Math.max(2, Math.ceil(maxRoads * 0.45)));
        let skelPickedThisBatch = 0;
        for (let iter = 0; iter < maxRoads; iter++) {
          if (chosen.length >= maxRoads || chosenSegCount >= maxSegs) break;
          const curRatio = curMinor / Math.max(1, curSkel + curMinor);
          let picked = null;

          // 1. 最高优先：先放主干 (major) 与 次干 (arterial) 闭合骨架，保证二级路永远走在三级路前面！
          if (skelPickedThisBatch < skelQuota) {
            for (const g of majorCands) {
              if (chosenIds.has(g.id)) continue;
              if (!isMedieval && !multiCenterParallel && blockCenter && Math.hypot(g.mid.x - blockCenter.x, g.mid.y - blockCenter.y) > 280) continue;
              picked = g; break;
            }
            if (!picked) {
              for (const g of arterialCands) {
                if (chosenIds.has(g.id)) continue;
                if (!isMedieval && !multiCenterParallel && blockCenter && Math.hypot(g.mid.x - blockCenter.x, g.mid.y - blockCenter.y) > 280) continue;
                picked = g; break;
              }
            }
            if (picked) skelPickedThisBatch++;
          }

          // 2. 次优先：只要当前三级占比不足，优先放行全城已闭合 DCEL 区划内（无 240m 局域死锁）的三级街区路！
          if (!picked && curRatio < targetMax) {
            for (const g of minorCands) {
              if (chosenIds.has(g.id)) continue;
              if (isRadiatedBySkel(g, []) && isMinorAllowedByZone(g)) { picked = g; break; }
            }
          }

          // 3. 若本批尚未选出任何路（新片区亟需二级骨架先闭合）或当前三级占比已健康(>=0.46)，再放行剩余主干/次干外扩！
          if (!picked && (chosen.length === 0 || curRatio >= 0.34)) {
            for (const g of skelCands) {
              if (chosenIds.has(g.id)) continue;
              picked = g; break;
            }
          }
          // 4. 若骨架已全部放完，继续放行全城任意已入闭合 DCEL 区划的三级路
          if (!picked) {
            for (const g of minorCands) {
              if (chosenIds.has(g.id)) continue;
              if (isRadiatedBySkel(g, []) && isMinorAllowedByZone(g)) { picked = g; break; }
            }
          }
          if (!picked) break;
          addGroup(picked);
        }

        // [OPEN-14 / OPEN-15 根治] T09~T11 零蓝图死锁自愈 + 限频 DCEL 刷新 + 不可闭合外缘紫图非破坏性休眠池！
        if (chosen.length === 0) {
          const nowM = sim.totalMonths || 0;
          const skelNow = (sim._archivedSkeletonCount || 0) + (sim._builtSkeletonCount || 0);
          // 严禁在死锁/完工稳态下每帧无脑 force=true 重算 DCEL（此前在 50x 下造成 123ms/帧卡顿！）
          const needForceZm = (skelNow !== this._lastZeroRefreshSkel) || ((nowM - (this._lastZeroRefreshMonth || -99)) >= 12);
          if (needForceZm) {
            this._lastZeroRefreshSkel = skelNow;
            this._lastZeroRefreshMonth = nowM;
            if (sim.zoningMap && sim.zoningMap.updateFromSim) {
              sim.zoningMap.updateFromSim(sim, true);
              hasZoningData = Boolean(zm && zm.canBuildMinorAt && zm.polygons && zm.polygons.length > 0);
              zoneCache.clear();
            }
            if (sim.skelCoverage && sim.skelCoverage.rebuildFromSim) sim.skelCoverage.rebuildFromSim(sim);
          }
          if (skelCands.length > 0) {
            addGroup(skelCands[0]);
          } else if (minorCands.length > 0) {
            const validMinor = minorCands.find((g) => isRadiatedBySkel(g, []) && isMinorAllowedByZone(g));
            if (validMinor) {
              addGroup(validMinor);
            } else if (!isMedieval && this._stallMonths >= 4 && (this._selfHealCount || 0) < 24 && (nowM - (this._lastSelfHealMonth || -99)) >= 6 && sim.gen && sim.gen._hCfgs && typeof sim._ingestPlanned === 'function') {
              if (!this._selfHealCells) this._selfHealCells = new Set();
              // 按 600m 网格分区冷却自愈，突破旧版全局仅 6 次硬上限，确保全图各片区均可独立补种破锁！
              let healGroup = null;
              let healKey = null;
              for (let mi = 0; mi < minorCands.length; mi++) {
                const mc = minorCands[mi];
                if (!mc || !mc.mid) continue;
                const ck = `${Math.floor(mc.mid.x / 600)}_${Math.floor(mc.mid.y / 600)}`;
                if (!this._selfHealCells.has(ck)) { healGroup = mc; healKey = ck; break; }
              }
              if (healGroup) {
                this._selfHealCells.add(healKey);
                this._selfHealCount = (this._selfHealCount || 0) + 1;
                this._lastSelfHealMonth = nowM;
                const seedTarget = healGroup.mid;
                sim.gen._hCfgs.major.maxRoads += 16;
                sim.gen._hCfgs.arterial.maxRoads += 32;
                sim.gen._spawnHorizonStream(seedTarget.x, seedTarget.y, true, 'major', true, 0);
                sim.gen._spawnHorizonStream(seedTarget.x, seedTarget.y, false, 'major', true, 0);
                sim.gen._spawnHorizonStream(seedTarget.x + 65, seedTarget.y + 65, true, 'arterial', true, 0);
                sim.gen._spawnHorizonStream(seedTarget.x - 65, seedTarget.y - 65, false, 'arterial', true, 0);
                const extraSegs = sim.gen.expandHorizonTo(Math.max(sim.horizonR || 0.90, 0.95), sim.activeCorridors || []);
                if (extraSegs && extraSegs.length) {
                  sim._ingestPlanned(extraSegs);
                  const newlySkel = extraSegs.filter((es) => es && (es.tier === 'major' || es.tier === 'arterial'));
                  for (const ns of newlySkel.slice(0, 60)) {
                    if (!ns._batchReleased) { ns._batchReleased = true; ns._releasedMonth = sim.totalMonths || 0; }
                    ns._ringLocked = false;
                  }
                  if (newlySkel.length > 0) {
                    this.microBatchIndex++;
                    this.currentBatchSegs = newlySkel.slice(0, 60);
                    this.lastBatchCompletionPct = 0;
                    return this.currentBatchSegs.length;
                  }
                }
              }
            }
            // [OPEN-14 / OPEN-15] 若已到达终局波前(builtR>=0.88)且经自愈后仍无任何合法可释放骨架/三级路，
            // 将外缘孤立不可闭合紫段移入非破坏性休眠池 _dormantPlannedSegments（绝不删 plannedSegments，RL1/RL5 零作弊！），
            // 待区划或骨架变动时自动唤醒，彻底消除 T11 每帧空扫 5,876 段与 1,446 月停滞！
            if (chosen.length === 0 && !isMedieval && (sim.builtR || 0) >= 0.88 && this._stallMonths >= 6 && sim.activePlannedSegments) {
              const curEraId = (sim.timeline && sim.timeline.current) ? sim.timeline.current.id : '';
              const healExhausted = (this._selfHealCount || 0) >= 24 || curEraId === 'T11';
              if (healExhausted) {
                if (!sim._dormantPlannedSegments) sim._dormantPlannedSegments = [];
                const sleepSet = new Set();
                for (let mi = 0; mi < minorCands.length; mi++) {
                  const segsM = minorCands[mi].segs || [];
                  for (let si = 0; si < segsM.length; si++) sleepSet.add(segsM[si]);
                }
                if (sleepSet.size > 0) {
                  const actArr = sim.activePlannedSegments;
                  for (let ai = actArr.length - 1; ai >= 0; ai--) {
                    if (sleepSet.has(actArr[ai])) {
                      sim._dormantPlannedSegments.push(actArr[ai]);
                      actArr[ai] = actArr[actArr.length - 1];
                      actArr.pop();
                    }
                  }
                  this._dormantWakeSig = `${(zm && zm.version) || 0}|${skelNow}|${sim._cacheEpoch || 0}|${Math.round((sim.builtR || 0) * 100)}`;
                }
              }
            }
          }
          if (chosen.length === 0) this.orphanMinorBlockedCount += minorCands.length;
        }
      }

      const newlyReleased = [];
      for (const g of chosen) {
        for (const s of g.segs) {
          // v10.7.0-r3 RL9 逐段门控：严禁三级路任何一段越界伸出二级辐射场(<0.50)盲区！
          if (s.tier === 'minor' && s.a && s.b) {
            const smx = (s.a.x + s.b.x) * 0.5, smy = (s.a.y + s.b.y) * 0.5;
            if (sim.skelCoverage && sim.skelCoverage.lastUpdateMonth >= 0 && sim.skelCoverage.getCoverageAt(smx, smy) < 0.40) continue;
            if (!isMedieval) {
              // v11.0.0 严格全段内含校验：无真实闭合 DCEL 区划绝不放行任何一段三级路！
              if (!hasZoningData) continue;
              if (!isMinorSegAllowedStrict(s)) continue;
            }
            s._zoningApprovedAtRelease = true;
          }
          if (!s._batchReleased) { s._batchReleased = true; s._releasedMonth = sim.totalMonths || 0; }
          s._ringLocked = false;
          newlyReleased.push(s);
        }
      }
      if (newlyReleased.length === 0 && skelCands.length > 0) {
        for (const s of skelCands[0].segs) {
          if (!s._batchReleased) { s._batchReleased = true; s._releasedMonth = sim.totalMonths || 0; }
          s._ringLocked = false;
          newlyReleased.push(s);
        }
      }
      if (newlyReleased.length > 0) {
        this.microBatchIndex++;
        this.currentBatchSegs = newlyReleased;
        this.lastBatchCompletionPct = 0;
        this.currentMinorRatio = Number((curMinor / Math.max(1, curSkel + curMinor)).toFixed(3));
      }
      return newlyReleased.length;
    }

    stepBuildStreets(sim, isMedieval, filterSegmentFn) {
      this.updateSectorWeights(sim);
      const byRoad = new Map();
      const inProgressRoadIds = new Set();
      const unreleasedByRoad = new Map();
      const hub0 = (this.field && this.field.hubs && this.field.hubs[0]) ? this.field.hubs[0] : { x: 0, y: 0 };
      const roadHasBuilt = sim._builtRoadIds || new Set();
      // [OPEN-14 / OPEN-15] 若区划/骨架/波前有新变化，自动唤醒休眠外缘紫段重新参选
      if (sim._dormantPlannedSegments && sim._dormantPlannedSegments.length > 0 && sim.activePlannedSegments) {
        const skelNowW = (sim._archivedSkeletonCount || 0) + (sim._builtSkeletonCount || 0);
        const curWakeSig = `${(sim.zoningMap && sim.zoningMap.version) || 0}|${skelNowW}|${sim._cacheEpoch || 0}|${Math.round((sim.builtR || 0) * 100)}`;
        if (curWakeSig !== this._dormantWakeSig) {
          for (let di = 0; di < sim._dormantPlannedSegments.length; di++) {
            const ds = sim._dormantPlannedSegments[di];
            if (ds && ds.state === 'planned') sim.activePlannedSegments.push(ds);
          }
          sim._dormantPlannedSegments.length = 0;
          this._dormantWakeSig = curWakeSig;
          this._cityBuildoutComplete = false;
        }
      }
      const active = sim.activePlannedSegments || sim.plannedSegments || [];

      // 计算当前已释放微批次的实际建成率（必须 >= 80% 才允许规划/释放下一微批次蓝图！）
      let batchValid = 0, batchBuilt = 0;
      for (let bi = 0; bi < this.currentBatchSegs.length; bi++) {
        const bs = this.currentBatchSegs[bi];
        if (!bs || bs.state === 'cancelled' || (bs.a && bs.a._pruned) || (bs.b && bs.b._pruned)) continue;
        batchValid++;
        if (bs.state === 'built') batchBuilt++;
      }
      const batchRatio = batchValid > 0 ? (batchBuilt / batchValid) : 1.0;
      this.lastBatchCompletionPct = Math.round(batchRatio * 100);
      this._batchCompletedThisMonth = (batchRatio >= 0.80);

      // 第一遍：清理无效段，并区分已释放段 vs 未释放段（含小镇核心十字路/引脚直通释放）
      const releasedActiveSegs = [];
      const fld = this.field;
      const hasDynamicZone = Boolean(
        (fld && fld.playerPlan && fld.playerPlan.zones && fld.playerPlan.zones.length > 0)
        || (fld && fld.recon && fld.recon.zones && fld.recon.zones.length > 0)
      );
      const pfRef = fld ? fld.playerFactoryRef : null;
      const pfVer = (pfRef && pfRef.active)
        ? (((pfRef.phase || 0) << 20) ^ ((pfRef.cx | 0) * 31) ^ ((pfRef.cy | 0) * 131) ^ ((pfRef.width | 0) << 6) ^ (pfRef.newIndustrialZone ? 0x5555 : 0) ^ (pfRef.oldIndustrialZone ? ((pfRef.oldIndustrialZone.width | 0) << 12) : 0))
        : 0;
      const tmFeatLen = (fld && fld.terrain && fld.terrain.features) ? fld.terrain.features.length : 0;
      const bayAct = (fld && fld.terrain && fld.terrain.bayField && fld.terrain.bayField.active) ? 1 : 0;
      const curPzVer = (pfVer ^ (tmFeatLen * 4099) ^ (bayAct << 28) ^ ((sim._cacheEpoch || 0) * 17) ^ 0x13572468) | 0;
      const warActive = Boolean(sim && sim.warfare && sim.warfare.active && sim.warfare.isPointFrozenByOccupation);
      const subs = (!isMedieval && sim.subcenters && sim.subcenters.length) ? sim.subcenters : null;
      const hub0x = hub0.x, hub0y = hub0.y;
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
        if (warActive && sim.warfare.isPointFrozenByOccupation(mx, my)) continue;
        if (hasDynamicZone || s._pzOkVer !== curPzVer) {
          if (fld.inPlayerZone(mx, my, 4)) {
            s.state = 'cancelled';
            active[i] = active[active.length - 1]; active.pop();
            continue;
          }
          if (!hasDynamicZone) s._pzOkVer = curPzVer;
        }

        const decision = filterSegmentFn(s, mx, my);
        if (decision === 'cancel') {
          s.state = 'cancelled';
          active[i] = active[active.length - 1]; active.pop();
          continue;
        }
        if (decision !== 'buildable') continue;

        // v10.6.0-r2 防止 T06 远郊小镇联络道一次性 autoRelease 导致蓝色蓝图瞬间冲破 1200 段！
        // [PERF] 先判轻量 wantAuto 再判 minorCovOk，避免对 99.9% 不自动释放的三级段白跑 25 万次 getPolygonAt！
        const wantAuto = Boolean(sim._fastOneShot || s.isTownCoreCross || (s.road && s.road.isFactoryPinStub)
          || (s.isTownAccessRoad && ((mx - hub0x) * (mx - hub0x) + (my - hub0y) * (my - hub0y) <= 2400 * 2400)));
        if (wantAuto) {
          const minorCovOk = (s.tier !== 'minor') || ((!sim.skelCoverage || sim.skelCoverage.getCoverageAt(mx, my) >= 0.40) && (isMedieval || Boolean(sim.zoningMap && sim.zoningMap.canBuildMinorAt && sim.zoningMap.polygons && sim.zoningMap.polygons.length > 0 && sim.zoningMap.canBuildMinorAt(mx, my, sim.field))));
          if (minorCovOk) { if (!s._batchReleased) { s._batchReleased = true; s._releasedMonth = sim.totalMonths || 0; } if (s.tier === 'minor') s._zoningApprovedAtRelease = true; }
        }

        if (!s._batchReleased) {
          s._ringLocked = true;
          let ug = unreleasedByRoad.get(s.road.id);
          if (!ug) {
            const dx0 = mx - hub0x, dy0 = my - hub0y;
            let bestD2 = dx0 * dx0 + dy0 * dy0;
            if (subs) {
              for (let si = 0; si < subs.length; si++) {
                const sc = subs[si];
                const dxs = mx - sc.x, dys = my - sc.y;
                const d2 = dxs * dxs + dys * dys;
                if (d2 < bestD2) bestD2 = d2;
              }
            }
            ug = {
              id: s.road.id,
              isMinor: s.tier === 'minor',
              tier: s.tier || 'minor',
              segs: [s],
              distToCore: Math.sqrt(bestD2),
              mid: null,
              firstPt: { x: s.a.x, y: s.a.y },
              lastPt: null,
            };
            unreleasedByRoad.set(s.road.id, ug);
          } else {
            ug.segs.push(s);
          }
          continue;
        }
        s._ringLocked = false;
        releasedActiveSegs.push({ s, mx, my });
      }
      // 延后按路计算一次 mid / lastPt（仅在需要释放微批次时执行，消除每段重复对象分配！）
      const finalizeUnreleasedGroups = () => {
        const arr = [];
        for (const ug of unreleasedByRoad.values()) {
          const lastSeg = ug.segs[ug.segs.length - 1];
          const midSeg = ug.segs[ug.segs.length >> 1];
          ug.lastPt = { x: lastSeg.b.x, y: lastSeg.b.y };
          ug.mid = { x: (midSeg.a.x + midSeg.b.x) * 0.5, y: (midSeg.a.y + midSeg.b.y) * 0.5 };
          arr.push(ug);
        }
        return arr;
      };

      // 80% 完工门控 + v9.67.0 防死锁自愈：若已释放可建段为 0 且当前在建工地为 0（如旧批次残段被波前过滤），立即放行下一微批次！
      const curActiveSites = (!sim._fastOneShot && sim.playerFactory && sim.playerFactory.active && sim.playerFactory.activeBuildSites)
        ? sim.playerFactory.activeBuildSites.length : 0;
      const curActiveRoadSites = curActiveSites
        ? sim.playerFactory.activeBuildSites.filter((st) => !!st.seg).length : 0;
      // 非道路工地（跨海运输的城墙/沥青/小镇附属）不能阻止紧急微批次释放；
      // 否则会出现“道路工地 0、当前批次全部被波前过滤、只剩 4 个非道路工地”时永久空转。
      // v10.6.0 严格蓝色蓝图积压水龙头：杜绝把上万段紫色潜路倾倒成蓝色却不修！
      // 中世纪上限 180 段、现代主城熟成期上限 360 段、主城>=65%后全城爆发期上限 720 段
      const matTap = (!isMedieval && typeof sim.getMainCityMaturity === 'function') ? sim.getMainCityMaturity() : null;
      const maxBlueCap = isMedieval ? 180 : ((matTap && matTap.readyForSubcenters) ? 640 : 340);
      const lowWaterMark = Math.floor(maxBlueCap * 0.45);
      const underBlueCap = releasedActiveSegs.length < maxBlueCap;
      const needRelease = releasedActiveSegs.length < lowWaterMark
        || (batchRatio >= 0.80 && releasedActiveSegs.length < Math.floor(maxBlueCap * 0.80))
        || (curActiveRoadSites === 0 && releasedActiveSegs.length < maxBlueCap);
      if (!sim._fastOneShot && underBlueCap && needRelease && unreleasedByRoad.size > 0) {
        const releasedNow = this._releaseNextMicroBatch(sim, isMedieval, finalizeUnreleasedGroups(), hub0);
        if (releasedNow > 0) {
          for (const s of this.currentBatchSegs) {
            if (s && s.state === 'planned' && s._batchReleased) {
              releasedActiveSegs.push({ s, mx: (s.a.x + s.b.x) * 0.5, my: (s.a.y + s.b.y) * 0.5 });
            }
          }
          // 从未释放表剔除已放出的道路
          for (const s of this.currentBatchSegs) {
            if (s && s.road) unreleasedByRoad.delete(s.road.id);
          }
        }
      }

      const ringLockedCount = unreleasedByRoad.size;

      for (let ri = 0; ri < releasedActiveSegs.length; ri++) {
        const { s, mx, my } = releasedActiveSegs[ri];
        if (!sim._fastOneShot && s._buildSiteQueued) {
          inProgressRoadIds.add(s.road.id);
          continue;
        }
        if (sim._fastOneShot && s._buildSiteQueued) s._buildSiteQueued = false;
        const _relM = (s._releasedMonth !== undefined) ? s._releasedMonth : (s.plannedMonth || 0);
        const mature = sim._fastOneShot || ((sim.totalMonths || 0) - _relM) >= 1;

        let grp = byRoad.get(s.road.id);
        if (!grp) {
          const sIdx = this.getSectorIndex(mx, my);
          const dVal = this.field.urbanDensity(mx, my);
          const _mainBoost = (!isMedieval && matTap && (matTap.pct || 0) < 0.86 && Math.hypot(mx - hub0.x, my - hub0.y) <= 2400) ? 5 : 0;
          const tierScore = (s.tier === 'major' ? 2.2 : (s.tier === 'arterial' ? 1.8 : 1.5)) + _mainBoost;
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
            townPrio: s.isTownCoreCross ? 2 : (s.isTownAccessRoad ? 1 : 0),
          };
          byRoad.set(s.road.id, grp);
        }
        grp.segs.push(s);
        if (mature) grp.matureSegs.push(s);
      }

      const activeSiteCnt = (!sim._fastOneShot && sim.playerFactory && sim.playerFactory.active && sim.playerFactory.activeBuildSites)
        ? sim.playerFactory.activeBuildSites.length : 0;
      // 非道路工地（城墙/沥青/小镇附属）不能代表“路网还在推进”；它们可能正在跑 10km+ 跨海运输，却把 stall 永久清零。
      const activeRoadSiteCnt = activeSiteCnt
        ? sim.playerFactory.activeBuildSites.filter((st) => !!st.seg).length : 0;
      this.inProgressSiteCount = activeSiteCnt;
      this.inProgressRoadSiteCount = activeRoadSiteCnt;
      this.buildableRoadCount = byRoad.size + inProgressRoadIds.size;
      if (byRoad.size === 0) {
        this.buildingNowCount = activeRoadSiteCnt > 0 ? Math.max(1, inProgressRoadIds.size) : 0;
        if (ringLockedCount > 0) {
          this.buildableRoadCount = Math.max(1, ringLockedCount + inProgressRoadIds.size);
        }
        const curEraIdEnd = (sim.timeline && sim.timeline.current) ? sim.timeline.current.id : '';
        const allDormantEnd = curEraIdEnd === 'T11' && ringLockedCount === 0 && activeRoadSiteCnt === 0 && inProgressRoadIds.size === 0 && sim._dormantPlannedSegments && sim._dormantPlannedSegments.length > 0;
        if (allDormantEnd) {
          this._cityBuildoutComplete = true;
          this._stallMonths = 0;
        } else {
          // P0-2：只有“真的还有道路工地在建”才清零 stall；非道路工地不算。
          this._stallMonths = (activeRoadSiteCnt > 0 || inProgressRoadIds.size > 0) ? 0 : (this._stallMonths + 1);
        }
        return { builtStreets: 0, remainingRoads: this.buildableRoadCount };
      }

      const matureGroups = Array.from(byRoad.values()).filter((g) => g.matureSegs.length > 0);
      if (!matureGroups.length) {
        this.buildingNowCount = 0;
        // 同理：没有成熟道路组时，非道路工地不能阻止 stall 累加，否则会像本轮 T07 一样冻结 60s+。
        this._stallMonths = (activeRoadSiteCnt > 0 || inProgressRoadIds.size > 0) ? 0 : (this._stallMonths + 1);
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
        // v9.61.0 最高优先级：先修资源小镇核心十字路(2) → 再修小镇↔工业区/主城联络土路(1) → 最后修城内街道(0)！
        if ((a.townPrio || 0) !== (b.townPrio || 0)) return (b.townPrio || 0) - (a.townPrio || 0);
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
      const pf = (!sim._fastOneShot && sim.playerFactory && sim.playerFactory.active) ? sim.playerFactory : null;
      const maxSitesCap = (pf && pf.getMaxActiveSites) ? pf.getMaxActiveSites(sim) : (isMedieval ? 20 : 48);
      let maxStreets;
      if (sim._fastOneShot) {
        maxStreets = 999;
      } else if (sim.totalMonths === 0) {
        maxStreets = 2;
      } else if (isMedieval) {
        maxStreets = effWeight >= 0.72 ? 4 : (effWeight >= 0.45 ? 3 : 2);
      } else {
        maxStreets = Math.max(6, Math.min(22, Math.floor(maxSitesCap / 5)));
      }

      // v9.67.0 严格双轨配额并行调度：给主城街道与资源小镇各自硬保留工地配额（默认各占 50%），彻底根治小镇长土路霸占全部工地槽位饿死主城！
      const townGroups = matureGroups.filter((g) => (g.townPrio || 0) > 0);
      const cityGroups = matureGroups.filter((g) => (g.townPrio || 0) === 0);
      const townQuota = sim._fastOneShot ? townGroups.length : Math.min(Math.max(2, Math.floor(maxStreets * 0.35)), townGroups.length);
      const cityQuota = sim._fastOneShot ? cityGroups.length : Math.max(2, maxStreets - townQuota);
      // 交替排列：先 1 条主城干道、再 1 条小镇路，确保任何时候主城都能稳拿一半工地！
      const orderedGroups = [];
      const cgSlice = cityGroups.slice(0, cityQuota);
      const tgSlice = townGroups.slice(0, townQuota);
      const maxPair = Math.max(cgSlice.length, tgSlice.length);
      for (let pi = 0; pi < maxPair; pi++) {
        if (pi < cgSlice.length) orderedGroups.push(cgSlice[pi]);
        if (pi < tgSlice.length) orderedGroups.push(tgSlice[pi]);
      }

      let curTownSites = 0, curCitySites = 0;
      if (pf && pf.activeBuildSites) {
        for (const st of pf.activeBuildSites) {
          if (st.isWallSite || st.isWorkshopSite) continue;
          if (st.seg && (st.seg.isTownCoreCross || st.seg.isTownAccessRoad)) curTownSites++;
          else curCitySites++;
        }
      }
      const townSiteCap = cityGroups.length > 0 ? Math.floor(maxSitesCap * 0.45) : maxSitesCap;
      const citySiteCap = townGroups.length > 0 ? (maxSitesCap - townSiteCap) : maxSitesCap;

      let builtStreets = 0;
      let builtAny = false;
      // v10.5.0-iter4 主城区成熟度 < 65% 时自然优先施工主城区(<=1950m)蓝图，使其率先达到 >=65% 后再自然溢出到新区！
      const matNow = (!isMedieval && typeof sim.getMainCityMaturity === 'function') ? sim.getMainCityMaturity() : null;
      if (matNow && !matNow.readyForSubcenters && orderedGroups.length > 1) {
        const mh0 = (sim.field && sim.field.hubs && sim.field.hubs[0]) || { x: 0, y: 0 };
        orderedGroups.sort((ga, gb) => {
          const sa = ga.matureSegs && ga.matureSegs[0];
          const sb = gb.matureSegs && gb.matureSegs[0];
          const da = sa ? Math.hypot((sa.a.x + sa.b.x) * 0.5 - mh0.x, (sa.a.y + sa.b.y) * 0.5 - mh0.y) : 99999;
          const db = sb ? Math.hypot((sb.a.x + sb.b.x) * 0.5 - mh0.x, (sb.a.y + sb.b.y) * 0.5 - mh0.y) : 99999;
          const aIn = da <= 1950 ? 0 : 1;
          const bIn = db <= 1950 ? 0 : 1;
          if (aIn !== bIn) return aIn - bIn;
          return da - db;
        });
      }
      for (const g of orderedGroups) {
        builtStreets++;
        const isTownGrp = (g.townPrio || 0) > 0;
        const segQuota = sim._fastOneShot
          ? 999
          : (isMedieval ? (g.density >= 0.65 ? 10 : 6) : (g.density >= 0.68 ? 48 : (g.density >= 0.45 ? 36 : 26)));
        // [Antigravity01] 连通前沿优先：优先排布“一端已建成”的连续段，最大程度消除视觉蓝图断裂带！
        if (!sim._fastOneShot && g.matureSegs.length > 1) {
          g.matureSegs.sort((sa, sb) => {
            const ca = ((sa.a && sa.a.state === 'built') || (sa.b && sa.b.state === 'built')) ? 1 : 0;
            const cb = ((sb.a && sb.a.state === 'built') || (sb.b && sb.b.state === 'built')) ? 1 : 0;
            return cb - ca;
          });
        }
        const n = Math.min(segQuota, g.matureSegs.length);
        for (let i = 0; i < n; i++) {
          const s = g.matureSegs[i];
          if (pf && pf.enqueueRoadBuildSite) {
            if (s._unreachableUntilMonth && (sim.totalMonths || 0) < s._unreachableUntilMonth) continue;
            if (isTownGrp && curTownSites >= townSiteCap) break;
            if (!isTownGrp && curCitySites >= citySiteCap) break;
            if (!pf.enqueueRoadBuildSite(s, isMedieval, sim)) break;
            if (isTownGrp) curTownSites++; else curCitySites++;
            builtAny = true;
            continue;
          }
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
      const postActiveSites = (!sim._fastOneShot && sim.playerFactory && sim.playerFactory.active && sim.playerFactory.activeBuildSites)
        ? sim.playerFactory.activeBuildSites.length : 0;
      const postRoadSites = postActiveSites
        ? sim.playerFactory.activeBuildSites.filter((st) => !!st.seg).length : 0;
      this.inProgressSiteCount = postActiveSites;
      this.inProgressRoadSiteCount = postRoadSites;
      const totalRem = rem + inProgressRoadIds.size + (ringLockedCount > 0 ? 1 : 0);
      this.buildableRoadCount = totalRem;
      this.buildingNowCount = builtStreets + (postRoadSites > 0 ? 1 : 0);
      const curBuiltNow = (sim.stats && sim.stats.builtSegs) || 0;
      const madeRealBuiltProgress = curBuiltNow > (this._lastBuiltSegs || 0);
      this._lastBuiltSegs = curBuiltNow;
      this._stallMonths = (madeRealBuiltProgress || builtAny) ? 0 : (this._stallMonths + 1);
      return { builtStreets, remainingRoads: totalRem };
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
      this._selfHealCount = 0;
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
