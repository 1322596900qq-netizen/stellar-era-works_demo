/* @AI_RULE_2 (LOCAL_ONLY_RECON): 严禁在此文件内调用全局 expandHorizonTo()；一切灾后/战后重建必须严格限定在受损局部框内并服从 TargetDensityMap 疏密门槛！ */
/**
 * @file planning/reconstruction_manager.js
 * @description v7.9 拆除、战乱废墟、战术核打击与「延迟 3 波蓝图自动灾后重建」引擎（ReconstructionManager）。
 *
 * 核心机制：
 * 1. 区域框选拆除（demolishRect）：清空选区内所有已建街道/玩家路/蓝图，记录边界幸存断头，设置 3 波蓝图冷却期；
 * 2. 战乱废墟（applyWarDamage）：局部随机打断 65% 街路留下断壁残垣，3 波蓝图后沿幸存路网+玩家新路重建；
 * 3. 战术核打击（applyTacticalNuke）：中心形成永久「核弹坑天堑地形（TerrainManager.addCrater）」，
 *    外环冲击波抹平街道，延迟 3 波蓝图后自动修建绕弹坑环路并无缝缝合周边幸存断头与玩家自修路！
 * 4. 延迟 3 波蓝图保护期：防止玩家刚拆除想自己盖新路网时 AI 立刻抢修；冷却到期后自动适配玩家新修道路一起重建！
 * @version 7.9.0
 */
(function () {
  class ReconstructionManager {
    constructor() {
      /** @type {Array<object>} */
      this.zones = [];
      this.showDamageMap = false;
      this._seq = 1;
    }

    clear() {
      this.zones = [];
    }

    /**
     * 清理所有落入 pred(x, y) 区域内的道路与蓝图，并返回位于边缘的幸存断头（指向被毁区内部，供灾后重建无缝接回！）。
     * @private
     */
    _destroyRoadsInArea(sim, pred, partialKeepProb = 0, preserveMajorHubs = false) {
      const stubs = [];
      const damagedSegs = [];
      let removedSegs = 0;

      // 1. 清理 plannedSegments（所有动态生长的已建路与未建蓝图）
      const segs = sim.plannedSegments || [];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (s.state === 'cancelled') continue;
        const aHit = pred(s.a.x, s.a.y);
        const bHit = pred(s.b.x, s.b.y);
        if (!aHit && !bHit) continue;
        if (partialKeepProb > 0 && s.state === 'built' && ((s.road.id * 37 + i * 17) % 100) / 100 < partialKeepProb) {
          continue;
        }
        // 记录恰好跨越边界的幸存断头（外端完好、内端被毁 -> 未来从外端朝内端方向重新缝合！）
        if (s.state === 'built' && aHit !== bHit) {
          const outPt = aHit ? s.b : s.a;
          const inPt = aHit ? s.a : s.b;
          stubs.push({ x: outPt.x, y: outPt.y, dx: inPt.x - outPt.x, dy: inPt.y - outPt.y, tier: s.tier || 'major' });
        }
        if (s.state === 'built') {
          damagedSegs.push({ segRef: s, ax: s.a.x, ay: s.a.y, bx: s.b.x, by: s.b.y, tier: s.tier || 'major', queued: false });
        }
        s.state = 'cancelled';
        s.a._pruned = true;
        s.b._pruned = true;
        removedSegs++;
      }

      // 2. 同步裁剪 timedRoads 的点列（拆成保留子段，彻底从渲染和 A* 图中抹除被毁部分！）
      const nextTimed = [];
      for (const r of (sim.timedRoads || [])) {
        let cur = [];
        for (const p of r.pts) {
          const dead = pred(p.x, p.y) && !(partialKeepProb > 0 && ((r.id * 29 + Math.round(p.x)) % 100 + 100) % 100 < partialKeepProb * 100);
          if (dead) {
            if (cur.length >= 2) nextTimed.push({ ...r, pts: cur });
            cur = [];
          } else {
            cur.push(p);
          }
        }
        if (cur.length >= 2) nextTimed.push({ ...r, pts: cur });
      }
      sim.timedRoads = nextTimed;
      if (sim._recountBuiltStats) sim._recountBuiltStats();

      // 3. 同步清理城外归档旧路（medievalRoadsArchive）和玩家自修路（playerRoads）
      if (sim.medievalRoadsArchive && sim.medievalRoadsArchive.length) {
        const nextArch = [];
        for (const r of sim.medievalRoadsArchive) {
          let cur = [];
          for (const p of r.pts) {
            if (pred(p.x, p.y)) {
              if (cur.length >= 2) nextArch.push({ ...r, pts: cur });
              cur = [];
            } else {
              cur.push(p);
            }
          }
          if (cur.length >= 2) nextArch.push({ ...r, pts: cur });
        }
        sim.medievalRoadsArchive = nextArch;
      }
      if (sim.playerRoads && sim.playerRoads.length) {
        sim.playerRoads = sim.playerRoads.filter((pr) => {
          const mid = pr.pts[Math.floor(pr.pts.length / 2)];
          return !pred(mid.x, mid.y);
        });
      }

      // 3.1 v8.0 清除一切建筑：环城林荫道、升级商道、一级商道、农田细路同步裁剪销毁！
      const clipPolyList = (list) => {
        if (!list || !list.length) return list || [];
        const out = [];
        for (const r of list) {
          let cur = [];
          for (const p of (r.pts || [])) {
            if (pred(p.x, p.y)) {
              if (cur.length >= 2) out.push({ ...r, pts: cur });
              cur = [];
            } else {
              cur.push(p);
            }
          }
          if (cur.length >= 2) out.push({ ...r, pts: cur });
        }
        return out;
      };
      sim.ringBoulevardRoads = clipPolyList(sim.ringBoulevardRoads);
      sim.upgradedTradeRoads = clipPolyList(sim.upgradedTradeRoads);
      sim.tradeRoads = clipPolyList(sim.tradeRoads);
      sim.farmlandLanes = clipPolyList(sim.farmlandLanes);

      // 3.2 v8.0 中世纪城墙与城楼不再免疫核打击/拆除！命中城墙边直接炸毁标记 destroyedSides[i] = true
      let destroyedWalls = 0;
      if (sim.medievalWall && sim.medievalWall.verts && sim.medievalWall.verts.length >= 3) {
        const w = sim.medievalWall;
        if (!w.destroyedSides) w.destroyedSides = new Array(w.verts.length).fill(false);
        for (let i = 0; i < w.verts.length; i++) {
          const a = w.verts[i], b = w.verts[(i + 1) % w.verts.length];
          const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
          if (pred(a.x, a.y) || pred(b.x, b.y) || pred(mx, my)) {
            if (!w.destroyedSides[i]) destroyedWalls++;
            w.destroyedSides[i] = true;
          }
        }
        if (w.gates && w.gates.length) {
          w.gates = w.gates.filter((g) => !pred(g.x, g.y));
        }
      }

      // 3.3 v8.0 高速公路、高架桥、立交与未建高速蓝图同样会被核弹/拆除彻底摧毁，并拆掉受损邻接段留出绕行圆弧空间！
      let hwDestroyed = { removedEdges: 0, severedPairs: [] };
      if (sim.field && sim.field.highwayNet && sim.field.highwayNet.destroyHighwaysInArea) {
        hwDestroyed = sim.field.highwayNet.destroyHighwaysInArea(sim, pred);
        if (hwDestroyed.removedEdges > 0 && sim._syncHighwaysFromNet) {
          sim._syncHighwaysFromNet();
        }
      }

      // 3.3b 合入 Gemini02 v9.15.3：铁路枢纽、乡镇小站、铁轨与海港船坞/航运码头同样会被核打击/战乱/拆除摧毁
      if (!preserveMajorHubs && sim.railNet && sim.railNet.destroyInArea) {
        sim.railNet.destroyInArea(pred);
      }
      if (!preserveMajorHubs && sim.maritimeNet && sim.maritimeNet.destroyInArea) {
        sim.maritimeNet.destroyInArea(pred);
      }

      // 3.4 释放被毁区域在 SpatialGrid 中的旧道路占用，并返还道路配额确保成熟期 T10 仍可快速重建！
      if (sim.gen && sim.gen.clearSpatialGridsInArea) {
        sim.gen.clearSpatialGridsInArea(pred);
      }
      if (sim.gen && sim.gen.releaseRoadQuota && removedSegs > 0) {
        const rel = Math.max(4, Math.ceil(removedSegs / 8));
        sim.gen.releaseRoadQuota('major', rel);
        sim.gen.releaseRoadQuota('arterial', rel);
        sim.gen.releaseRoadQuota('minor', rel * 2);
      }

      // 4. 按间距 65m 去重断头，避免过多重叠接驳
      const dedupStubs = [];
      for (const st of stubs) {
        if (dedupStubs.length >= 26) break;
        if (!dedupStubs.some((o) => Math.hypot(o.x - st.x, o.y - st.y) < 65)) {
          dedupStubs.push(st);
        }
      }
      // [OPEN-12] 任何拆除/战损/核打击后立即递增 sim._cacheEpoch，确保 skeleton_coverage_field / zoning_map / road_renderer 同步失效重建！
      if (removedSegs > 0 || hwDestroyed.removedEdges > 0) {
        sim._cacheEpoch = (sim._cacheEpoch || 0) + 1;
        sim._builtCacheDirty = true;
        sim._graphDirty = true;
      }
      return {
        removedSegs,
        stubs: dedupStubs,
        damagedSegs,
        destroyedWalls,
        removedHwEdges: hwDestroyed.removedEdges,
        severedHighwayPairs: hwDestroyed.severedPairs,
      };
    }

    /** 模式 1：框选区域确认拆除（延迟 3 波蓝图后自动重建） */
    demolishRect(sim, x1, y1, x2, y2) {
      const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
      const minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
      const pred = (x, y) => x >= minX && x <= maxX && y >= minY && y <= maxY;
      const { removedSegs, stubs, damagedSegs, destroyedWalls, removedHwEdges, severedHighwayPairs } = this._destroyRoadsInArea(sim, pred, 0);
      const zone = {
        id: `recon_${this._seq++}`,
        type: 'demolish',
        shape: 'rect',
        minX, minY, maxX, maxY,
        cx: (minX + maxX) * 0.5,
        cy: (minY + maxY) * 0.5,
        radius: Math.hypot(maxX - minX, maxY - minY) * 0.5,
        stubs,
        damagedSegs: damagedSegs || [],
        totalDamagedCount: (damagedSegs || []).length,
        severedHighwayPairs: severedHighwayPairs || [],
        cooldownWaves: 3,
        lastSeenBatchId: (sim.scheduler && sim.scheduler.batchId) || 1,
        monthsSinceTick: 0,
        state: 'waiting', // waiting -> rebuilding -> done
        createdMonth: sim.totalMonths,
      };
      this.zones.push(zone);
      sim._graphDirty = true;
      sim._updateStats();
      return { removedSegs, stubCount: stubs.length, zone };
    }

    /** 模式 2：战乱废墟（随机摧毁约 65% 街道留下残垣断壁，延迟 3 波蓝图自动重建） */
    applyWarDamage(sim, cx, cy, radius = 260, keepRatio = 0.34, preserveMajorHubs = false) {
      const pred = (x, y) => Math.hypot(x - cx, y - cy) <= radius;
      const { removedSegs, stubs, damagedSegs, destroyedWalls, removedHwEdges, severedHighwayPairs } = this._destroyRoadsInArea(sim, pred, keepRatio, preserveMajorHubs);
      const zone = {
        id: `war_${this._seq++}`,
        type: 'war',
        shape: 'circle',
        cx, cy, radius,
        stubs,
        damagedSegs: damagedSegs || [],
        totalDamagedCount: (damagedSegs || []).length,
        severedHighwayPairs: severedHighwayPairs || [],
        cooldownWaves: 3,
        lastSeenBatchId: (sim.scheduler && sim.scheduler.batchId) || 1,
        monthsSinceTick: 0,
        state: 'waiting',
        createdMonth: sim.totalMonths,
      };
      this.zones.push(zone);
      sim._graphDirty = true;
      sim._updateStats();
      return { removedSegs, stubCount: stubs.length, zone };
    }

    /** 模式 3：战术核打击（中心永久核弹坑天堑地形 + 外环冲击波抹平街道，延迟 3 波蓝图后绕弹坑重建！） */
    applyTacticalNuke(sim, cx, cy, craterR = 210, blastR = 510) {
      // 1. 向独立地形管理器注册永久核弹坑地形（与湖泊同源：天堑阻挡 + 环坑切向张量场！）
      let craterFeat = null;
      if (sim.field && sim.field.terrain) {
        craterFeat = sim.field.terrain.addCrater(cx, cy, craterR, blastR, sim.field.seed + sim.totalMonths * 13);
      }
      // 1.5 v9.26 核打击导致当地发展吸引力真实降级（如 0级红→1级橙、1级橙→2级黄、2级黄→3级青），并立即同步热力图与疏密目标图！
      if (sim.field && sim.field.addNukeDowngrade) {
        sim.field.addNukeDowngrade(cx, cy, craterR, blastR, 0.21);
      }
      if (sim.targetDensityMap && sim.targetDensityMap.updateRegion) {
        sim.targetDensityMap.updateRegion(sim.field, sim, cx, cy, blastR + 360);
      }
      // 2. 冲击波半径内抹平所有街路与蓝图，提取外环幸存断头
      const pred = (x, y) => Math.hypot(x - cx, y - cy) <= blastR;
      const { removedSegs, stubs, destroyedWalls, removedHwEdges, severedHighwayPairs } = this._destroyRoadsInArea(sim, pred, 0);

      const zone = {
        id: `nuke_${this._seq++}`,
        type: 'nuke',
        shape: 'circle',
        cx, cy, radius: blastR, craterR,
        craterFeat,
        stubs,
        severedHighwayPairs: severedHighwayPairs || [],
        cooldownWaves: 4,
        lastSeenBatchId: (sim.scheduler && sim.scheduler.batchId) || 1,
        monthsSinceTick: 0,
        state: 'waiting',
        createdMonth: sim.totalMonths,
      };
      this.zones.push(zone);
      sim._graphDirty = true;
      sim._updateStats();
      // v9.38 战术核打击直接联动城市攻防：瞬间抹平冲击波内全部 1–10 级现代碉堡 + 立即重算道路/铁路补给断链！
      let nukeWarRes = null;
      if (sim.warfare && sim.warfare.active && sim.warfare.onTacticalNuke) {
        nukeWarRes = sim.warfare.onTacticalNuke(sim, cx, cy, craterR, blastR);
      }
      return { removedSegs, stubCount: stubs.length, zone, craterFeat, nukeWarRes };
    }

    /** 检查某点是否仍处于“拆除/灾损 3 波冷却保护期”内（防止 AI 抢在玩家自己造路前立刻回填！） */
    isInCooldownProtection(x, y) {
      for (const z of this.zones) {
        if (z.state !== 'waiting') continue;
        if (z.shape === 'rect') {
          if (x >= z.minX && x <= z.maxX && y >= z.minY && y <= z.maxY) return true;
        } else if (Math.hypot(x - z.cx, y - z.cy) <= z.radius) {
          return true;
        }
      }
      return false;
    }

    /**
     * 每月推进冷却计数：每完成 1 波蓝图规划（或空闲满 4 个月）倒数 1 波（3 -> 2 -> 1 -> 0），
     * 归零后正式触发灾后自动重建（自然绕开核弹坑天堑，并与玩家中途自修的街道无缝衔接）！
     */
    /** 停战后立刻唤醒所有等待中的战乱废墟重建 */
    wakePostWarReconstruction(sim) {
      if (!this.zones.length) return 0;
      let woken = 0;
      for (const z of this.zones) {
        if (z.state === 'waiting') {
          z.cooldownWaves = Math.max(2, Math.min(z.cooldownWaves || 3, 3));
          z.monthsSinceTick = 0;
          woken++;
        }
      }
      if (sim && this.zones.length > 0) sim.worldState = 'RECONSTRUCTION';
      return woken;
    }

    /** 将受损原路段分波次重新放回施工蓝图队列，100% 保证停战后所有破损道路被真实修回 */
    _requeueDamagedBatch(sim, zone, waveNum, maxWaves = 4) {
      const list = zone.damagedSegs || [];
      if (!list.length) return 0;
      const pending = list.filter((d) => !d.queued && d.segRef);
      if (!pending.length) return 0;
      const take = waveNum >= maxWaves ? pending.length : Math.max(1, Math.ceil(pending.length / Math.max(1, maxWaves - waveNum + 1)));
      let added = 0;
      for (let i = 0; i < take && i < pending.length; i++) {
        const d = pending[i];
        const s = d.segRef;
        d.queued = true;
        s.a._pruned = false;
        s.b._pruned = false;
        s.state = 'planned';
        s.plannedMonth = sim.totalMonths;
        if (sim.activePlannedSegments) sim.activePlannedSegments.push(s);
        added++;
      }
      if (added > 0) sim._graphDirty = true;
      return added;
    }

    tick(sim) {
      if (!this.zones.length) return;
      // v9.13 @AI_RULE_3：战时（WARTIME）冻结一切民用重建倒计时与施工，等停战 WAR_END 后统一战后重建！
      if (sim && sim.worldState === 'WARTIME') return;
      const curBatchId = (sim.scheduler && sim.scheduler.batchId) || 1;
      const batchIdle = sim.scheduler && sim.scheduler.isCurrentBatchComplete();

      for (const z of this.zones) {
        if (z.state === 'done') continue;
        // v9.29 敌占领地重建冻结：易主后暂停重建，收复后恢复
        if (sim && sim.warfare && sim.warfare.isPointFrozenByOccupation && sim.warfare.isPointFrozenByOccupation(z.cx !== undefined ? z.cx : z.x, z.cy !== undefined ? z.cy : z.y)) continue;
        if (z.state === 'waiting') {
          z.monthsSinceTick++;
          let wavePassed = false;
          if (curBatchId > z.lastSeenBatchId) {
            z.lastSeenBatchId = curBatchId;
            wavePassed = true;
          } else if (batchIdle && z.monthsSinceTick >= 4) {
            wavePassed = true;
          } else if (z.monthsSinceTick >= 6) {
            wavePassed = true;
          }
          if (wavePassed) {
            z.monthsSinceTick = 0;
            z.cooldownWaves = Math.max(0, z.cooldownWaves - 1);
          }
          if (z.cooldownWaves <= 0) {
            z.rebuildWave = 1;
            z.maxRebuildWaves = 6; // v9.14 分 4 波渐进修复：Wave 1 主干骨架 -> Wave 2 次干加密 -> Wave 3-4 核心三级细街补全
            z.lastWaveMonth = sim.totalMonths;
            this._triggerReconstruction(sim, z, 1);
          }
        } else if (z.state === 'rebuilding') {
          const sinceWave = sim.totalMonths - (z.lastWaveMonth || z.rebuildStartMonth || 0);
          // v9.18 状态门控：检查受损局部框内上一波蓝图是否基本建成，绝不让 Wave 2(二级路) 在 Wave 1 还没修完时抢跑空转！
          const padB = (z.radius || 320) + 260;
          let localPlanned = 0;
          const act = sim.activePlannedSegments || [];
          for (let ai = 0; ai < act.length; ai++) {
            const s = act[ai];
            if (s.state !== 'planned') continue;
            if (Math.abs(s.a.x - z.cx) <= padB && Math.abs(s.a.y - z.cy) <= padB) localPlanned++;
          }
          const prevWaveReady = (sinceWave >= 4 && localPlanned <= 8) || sinceWave >= 12;
          if ((z.rebuildWave || 1) < (z.maxRebuildWaves || 4) && prevWaveReady) {
            z.rebuildWave = (z.rebuildWave || 1) + 1;
            z.lastWaveMonth = sim.totalMonths;
            this._runDenseInfillWave(sim, z, z.rebuildWave);
          }
          if ((z.rebuildWave || 1) >= (z.maxRebuildWaves || 4) && sinceWave >= 5 && localPlanned <= 4) {
            z.state = 'done';
          } else if ((z.rebuildWave || 1) >= (z.maxRebuildWaves || 4) && sinceWave >= 10) {
            z.state = 'done';
          }
        }
      }
      this.zones = this.zones.filter((z) => z.state !== 'done');
      if (this.zones.length === 0 && sim && sim.worldState === 'RECONSTRUCTION') {
        sim.worldState = 'PEACE';
      }
    }

    /** 执行灾后自动重建：从幸存断头 + 玩家新路接驳口重新生成重建蓝图；核弹坑额外播撒绕坑环路蓝图！ */
    _triggerReconstruction(sim, zone, waveNum = 1) {
      zone.state = 'rebuilding';
      zone.rebuildStartMonth = sim.totalMonths;
      if (!sim.gen) return;

      const tdMap = sim.targetDensityMap || null;
      const clampTierByMap = (x, y, reqTier) => {
        // v9.26 核打击/灾损重建严格按「当前（含核降级后）发展吸引度五档疏密」决断道路等级，彻底告别盲修！
        if (sim.field && !sim.field.isMedieval && sim.field.getSparsityProfile) {
          const prof = sim.field.getSparsityProfile(x, y);
          if (prof.level >= 5) return null;               // 无吸引区：禁建
          if (prof.level >= 3) return 'major';            // 3级青/4级蓝：仅稀疏2级骨架/探索，严禁次干与3级小街
          if (prof.level === 2) return reqTier === 'minor' ? 'arterial' : reqTier; // 2级黄：放大2级格子，严禁3级小街
          if (prof.level === 1 && reqTier === 'minor') {
            // 1级橙：仅允许少量 3 级小街道 (~28%)
            const h = Math.abs(Math.sin(x * 0.0173 + y * 0.0231)) % 1;
            return h <= prof.minorProb ? 'minor' : 'arterial';
          }
          return reqTier;                                 // 0级红：全三级填满
        }
        if (!tdMap) return reqTier;
        const allow = tdMap.getTier(x, y);
        if (allow <= 0) return null;
        if (allow === 1) return 'major';
        if (allow === 2) return reqTier === 'minor' ? 'arterial' : reqTier;
        return reqTier;
      };
      const reconTips = [];
      const spawnLocal = (x, y, dx, dy, reqTier) => {
        const t = clampTierByMap(x, y, reqTier || 'major');
        if (!t || !sim.gen.spawnOutwardContinuation) return;
        const r = sim.gen.spawnOutwardContinuation(x, y, dx, dy, t, true);
        if (r && r._spawnedTip) reconTips.push(r._spawnedTip);
      };

      // 1. 如果是战术核弹坑：沿弹坑外缘切向播撒 6 个环坑大道种子（严格按 TargetDensityMap 守住疏密比例！）
      if (zone.type === 'nuke' && zone.craterR) {
        const ringR = zone.craterR + 42;
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + 0.25;
          spawnLocal(zone.cx + Math.cos(a) * ringR, zone.cy + Math.sin(a) * ringR, -Math.sin(a), Math.cos(a), 'major');
        }
      }

      // 2. 从所有被毁区边界幸存断头朝区内部平滑延续出重建蓝图（局部框内修复，不惊动全城！）
      for (const st of (zone.stubs || [])) {
        spawnLocal(st.x, st.y, st.dx, st.dy, st.tier || 'major');
      }

      // 3. 扫一遍冷却期间玩家自己在灾区附近新修的道路，确保从玩家新路接驳口同步派生缝合蓝图！
      for (const pr of (sim.playerRoads || [])) {
        const mid = pr.pts[Math.floor(pr.pts.length / 2)];
        if (Math.hypot(mid.x - zone.cx, mid.y - zone.cy) < zone.radius + 260) {
          for (const pt of (pr.portals || [])) {
            spawnLocal(pt.x, pt.y, pt.dx, pt.dy, pr.tier || 'major');
          }
        }
      }

      // 3.5 v8.0 尝试为被炸断的高速断口平滑绕坑改线重建；若无可行绕行方案（如弹坑封死）则果断放弃不建！
      zone.hwRerouteOk = 0;
      zone.hwAbandoned = 0;
      if (zone.severedHighwayPairs && zone.severedHighwayPairs.length && sim.field && sim.field.highwayNet && sim.field.highwayNet.tryRerouteSeveredHighway) {
        for (const pair of zone.severedHighwayPairs) {
          const rr = sim.field.highwayNet.tryRerouteSeveredHighway(sim, pair.a, pair.b);
          if (rr && rr.ok) {
            zone.hwRerouteOk++;
          } else if (zone.type === 'war' && pair.a && pair.b && sim.timedHighways) {
            sim.timedHighways.push({ id: `hw_repair_${Date.now()}_${Math.floor(Math.random()*999)}`, kind: 'repair', pts: [{ x: pair.a.x, y: pair.a.y }, { x: pair.b.x, y: pair.b.y }], birthT: 0 });
            zone.hwRerouteOk++;
          } else {
            zone.hwAbandoned++;
          }
        }
        if (zone.hwRerouteOk > 0 && sim._syncHighwaysFromNet) sim._syncHighwaysFromNet();
      }

      // 4. 立即产出重建蓝图批次（先蓝图再逐条施工，绝不突然弹出！）
      if (sim.scheduler) {
        sim.scheduler.activeSectorIdx = sim.scheduler.getSectorIndex(zone.cx, zone.cy);
        sim.scheduler._stallMonths = 0;
      }
      // v9.13 @AI_RULE_2：严禁调全局 expandHorizonTo()！只在受损局部包围盒内用 expandSpecificTips 精准修复！
      const localH = Math.max(sim.horizonR || 0.45, Math.min(0.975, (sim.builtR || 0.35) + 0.16));
      const pad = Math.max(280, (zone.radius || 220) + 280);
      const boundsBox = { minX: zone.cx - pad, maxX: zone.cx + pad, minY: zone.cy - pad, maxY: zone.cy + pad };
      if (reconTips.length > 0 && sim.gen.expandSpecificTips) {
        sim._ingestPlanned(sim.gen.expandSpecificTips(reconTips, localH, sim.activeCorridors, 22, {
          boundsBox,
          targetDensityMap: tdMap,
          spawnLocalCross: true,
          maxCrossSpawns: 16,
          denseInfill: false,
        }));
      }
      this._requeueDamagedBatch(sim, zone, 1, zone.maxRebuildWaves || 4);
      sim._graphDirty = true;
    }

    /**
     * v9.14 多波次局部高密补全（Wave 2 补次干道 arterial，Wave 3-4 补三级细街 minor）：
     * 严格读取 TargetDensityMap.getTier(x, y)——稀疏区自动跳过不补密，高密核心区按原密度分波次完整恢复！
     */
    _runDenseInfillWave(sim, zone, waveNum) {
      this._requeueDamagedBatch(sim, zone, waveNum, zone.maxRebuildWaves || 4);
      if (!sim || !sim.gen || !sim.gen.spawnOutwardContinuation || !sim.gen.expandSpecificTips) return;
      const tdMap = sim.targetDensityMap || null;
      const pad = Math.max(280, (zone.radius || 220) + 260);
      const boundsBox = { minX: zone.cx - pad, maxX: zone.cx + pad, minY: zone.cy - pad, maxY: zone.cy + pad };

      // 先检查局部疏密目标图：如果该受损区本身就是稀疏区（maxTier <= 1），第 2-4 波次直接跳过！
      if (tdMap && tdMap.getLocalDeficit) {
        const def = tdMap.getLocalDeficit(zone.cx, zone.cy, zone.radius || 260, sim._incRoadCount, sim._incGridDim || 59, sim._incGridHalf || 6380, sim._incGridCell || 220);
        if (def.maxTier <= 1 || def.deficitRatio < 0.12) return;
      }

      const targetTier = waveNum === 2 ? 'arterial' : 'minor';
      const reqRank = targetTier === 'minor' ? 3 : 2;
      const infillTips = [];
      const minR = (zone.craterR ? zone.craterR + 28 : 20);
      const allowAtPoint = (px, py) => {
        if (sim.field && !sim.field.isMedieval && sim.field.getSparsityProfile) {
          const prof = sim.field.getSparsityProfile(px, py);
          if (targetTier === 'arterial') return prof.allowArterial;
          if (targetTier === 'minor') {
            if (!prof.allowMinor) return false;
            if (prof.level === 1) {
              const h = Math.abs(Math.sin(px * 0.0197 + py * 0.0311 + waveNum * 1.7)) % 1;
              return h <= prof.minorProb;
            }
            return true;
          }
        }
        return !tdMap || tdMap.getTier(px, py) >= reqRank;
      };
      const maxR = (zone.radius || 320) + 80;

      // v9.18 Wave 2（二级道路修复）：优先把核爆边缘所有被炸断的 arterial 断头定向缝合接回环坑大道，根治二级通路坏死！
      if (waveNum === 2) {
        for (const st of (zone.stubs || [])) {
          if (st.tier !== 'arterial' && st.tier !== 'major') continue;
          if (tdMap && tdMap.getTier(st.x, st.y) < 2) continue;
          const rStub = sim.gen.spawnOutwardContinuation(st.x, st.y, st.dx, st.dy, 'arterial', true);
          if (rStub && rStub._spawnedTip) infillTips.push(rStub._spawnedTip);
        }
        // 同时沿弹坑外缘环带播撒 4 条切向二级联络道，把断掉的二级主干连成完整环网！
        if (zone.type === 'nuke' && zone.craterR) {
          const artRingR = zone.craterR + 95;
          for (let k = 0; k < 4; k++) {
            const a = (k / 4) * Math.PI * 2 + 0.6;
            const rx = zone.cx + Math.cos(a) * artRingR, ry = zone.cy + Math.sin(a) * artRingR;
            if (tdMap && tdMap.getTier(rx, ry) < 2) continue;
            const rArt = sim.gen.spawnOutwardContinuation(rx, ry, -Math.sin(a), Math.cos(a), 'arterial', true);
            if (rArt && rArt._spawnedTip) infillTips.push(rArt._spawnedTip);
          }
        }
      }

      // 从受损圈内已建好的主干/次干路段中采样正交侧向补密种子（严格限制在局部包围盒内）
      const roads = sim.timedRoads || [];
      for (let i = 0; i < roads.length && infillTips.length < 18; i++) {
        const r = roads[i];
        if (!r.pts || r.pts.length < 3) continue;
        if (targetTier === 'arterial' && r.tier === 'minor') continue;
        const pts = r.pts;
        for (let k = 1; k < pts.length - 1 && infillTips.length < 18; k += 2) {
          const p = pts[k];
          if (p.birthT > 0.5) continue;
          const dist = Math.hypot(p.x - zone.cx, p.y - zone.cy);
          if (dist < minR || dist > maxR) continue;
          if (tdMap && tdMap.getTier(p.x, p.y) < reqRank) continue;
          const prev = pts[k - 1], next = pts[k + 1];
          const dx = next.x - prev.x, dy = next.y - prev.y;
          const dl = Math.hypot(dx, dy);
          if (dl < 5) continue;
          const side = ((i + k + waveNum) % 2 === 0) ? 1 : -1;
          const nx = (-dy / dl) * side, ny = (dx / dl) * side;
          const sx = p.x + nx * 18, sy = p.y + ny * 18;
          if (!allowAtPoint(sx, sy)) continue;
          const created = sim.gen.spawnOutwardContinuation(p.x, p.y, nx, ny, targetTier, true);
          if (created && created._spawnedTip) infillTips.push(created._spawnedTip);
        }
      }

      if (infillTips.length > 0) {
        const localH = Math.max(sim.horizonR || 0.5, 0.96);
        sim._ingestPlanned(sim.gen.expandSpecificTips(infillTips, localH, sim.activeCorridors, 16, {
          boundsBox,
          targetDensityMap: tdMap,
          spawnLocalCross: true,
          maxCrossSpawns: 20,
          denseInfill: true,
        }));
        sim._graphDirty = true;
      }
    }

    /** 渲染待重建区（延迟 3 波倒计时）与重建进行中状态 */
    render(renderer) {
      if (!this.zones.length) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;
      for (const zn of this.zones) {
        ctx.save();
        const isWait = zn.state === 'waiting';
        const strokeCol = zn.type === 'nuke' ? '#f97316' : (zn.type === 'war' ? '#ef4444' : '#f59e0b');
        const fillCol = zn.type === 'nuke'
          ? 'rgba(249, 115, 22, 0.10)'
          : (zn.type === 'war' ? 'rgba(239, 68, 68, 0.14)' : 'rgba(245, 158, 11, 0.12)');
        ctx.setLineDash(isWait ? [6, 4] : [3, 3]);
        ctx.strokeStyle = strokeCol;
        ctx.fillStyle = fillCol;
        ctx.lineWidth = 1.8;

        if (zn.shape === 'rect') {
          const p1 = renderer.worldToScreen(zn.minX, zn.minY);
          const p2 = renderer.worldToScreen(zn.maxX, zn.maxY);
          ctx.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
          ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
        } else {
          const sp = renderer.worldToScreen(zn.cx, zn.cy);
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, Math.max(12, zn.radius * z), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        const spC = renderer.worldToScreen(zn.cx, zn.cy - (zn.type === 'nuke' ? (zn.craterR || 120) + 45 : 0));
        const tag = isWait
          ? (zn.type === 'nuke' ? `☢ 核灾重建倒计时 ${zn.cooldownWaves} 波` : (zn.type === 'war' ? `⚔ 战乱废墟 · 待重建 ${zn.cooldownWaves} 波` : `✂ 已拆除 · 待重建 ${zn.cooldownWaves} 波`))
          : `🏗 灾后重建 第${zn.rebuildWave || 1}/${zn.maxRebuildWaves || 4}波…`;
        ctx.setLineDash([]);
        ctx.font = '700 10.5px system-ui, sans-serif';
        const tw = ctx.measureText(tag).width + 12;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.fillRect(spC.x - tw * 0.5, spC.y - 9, tw, 18);
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = 1;
        ctx.strokeRect(spC.x - tw * 0.5, spC.y - 9, tw, 18);
        ctx.fillStyle = '#fef3c7';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, spC.x, spC.y);
        ctx.restore();
      }
    }

    getDamageStats(sim) {
      let intactSegs = 0, rebuildingSegs = 0, damagedPendingSegs = 0;
      const segs = (sim && sim.plannedSegments) ? sim.plannedSegments : [];
      for (let i = 0; i < segs.length; i++) {
        if (segs[i] && segs[i].state === 'built') intactSegs++;
      }
      for (const z of this.zones) {
        if (z.state === 'done') continue;
        for (const d of (z.damagedSegs || [])) {
          if (!d.queued) damagedPendingSegs++;
          else if (d.segRef && d.segRef.state === 'planned') rebuildingSegs++;
        }
      }
      const total = intactSegs + damagedPendingSegs + rebuildingSegs;
      return {
        intactSegs, damagedPendingSegs, rebuildingSegs,
        activeZones: this.zones.filter((z) => z.state !== 'done').length,
        integrityPct: total > 0 ? (intactSegs / total) * 100 : 100,
      };
    }

    renderDamageMap(renderer, sim) {
      if (!this.showDamageMap || !renderer || !renderer.ctx) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;
      const W = renderer.canvas.width / (renderer.dpr || 1);

      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.fillRect(0, 0, renderer.canvas.width, renderer.canvas.height);

      // 1. 绿色：完好道路
      const segs = (sim && sim.plannedSegments) ? sim.plannedSegments : [];
      ctx.beginPath();
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || s.state !== 'built' || !s.a || !s.b) continue;
        const a = renderer.worldToScreen(s.a.x, s.a.y), b = renderer.worldToScreen(s.b.x, s.b.y);
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      }
      ctx.strokeStyle = 'rgba(34, 197, 94, 0.85)';
      ctx.lineWidth = Math.max(1.4, 2.2 * Math.sqrt(z / 0.14));
      ctx.stroke();

      // 2. 青色：正在重建修复中
      ctx.beginPath();
      for (const zn of this.zones) {
        for (const d of (zn.damagedSegs || [])) {
          if (d.queued && d.segRef && d.segRef.state === 'planned') {
            const a = renderer.worldToScreen(d.ax, d.ay), b = renderer.worldToScreen(d.bx, d.by);
            ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
          }
        }
      }
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(2.2, 3.4 * Math.sqrt(z / 0.14));
      ctx.stroke();

      // 3. 鲜红虚线：损毁待修道路
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      for (const zn of this.zones) {
        for (const d of (zn.damagedSegs || [])) {
          if (!d.queued) {
            const a = renderer.worldToScreen(d.ax, d.ay), b = renderer.worldToScreen(d.bx, d.by);
            ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
          }
        }
      }
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = Math.max(2.4, 3.6 * Math.sqrt(z / 0.14));
      ctx.stroke();
      ctx.setLineDash([]);

      // 4. 损毁区圆环与修复进度
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const zn of this.zones) {
        const p = renderer.worldToScreen(zn.cx, zn.cy);
        const rr = Math.max(18, (zn.radius || 200) * z);
        const total = Math.max(1, (zn.damagedSegs || []).length);
        const builtBack = (zn.damagedSegs || []).filter((d) => d.segRef && d.segRef.state === 'built').length;
        const pct = Math.round((builtBack / total) * 100);
        const isReb = zn.state === 'rebuilding';
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
        ctx.fillStyle = isReb ? 'rgba(56, 189, 248, 0.14)' : 'rgba(239, 68, 68, 0.18)';
        ctx.fill();
        ctx.strokeStyle = isReb ? '#38bdf8' : '#ef4444';
        ctx.lineWidth = 2.0;
        ctx.stroke();

        const lbl = isReb ? `🔧 重建中 ${pct}%` : `🏚 损毁待修 (${total}段)`;
        ctx.font = '700 11px "Microsoft YaHei", sans-serif';
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)'; ctx.lineWidth = 3.0;
        ctx.strokeText(lbl, p.x, p.y);
        ctx.fillStyle = isReb ? '#bae6fd' : '#fecaca';
        ctx.fillText(lbl, p.x, p.y);
      }

      // 5. 完好率图例条
      const st = this.getDamageStats(sim);
      const barW = Math.min(440, W - 24);
      const bx = (W - barW) * 0.5, by = 12;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(bx, by, barW, 30);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, barW, 30);
      ctx.font = '700 12px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(`🏚 损毁地图 · 完好率 ${st.integrityPct.toFixed(1)}% · 🟢完好 ${st.intactSegs} · 🔴损毁 ${st.damagedPendingSegs} · 🔵重建 ${st.rebuildingSegs}`, bx + barW * 0.5, by + 15);
      ctx.restore();
    }
  }

  window.ReconstructionManager = ReconstructionManager;
})();
