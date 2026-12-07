/**
 * @file simulation/era_timeline.js
 * @description v7.0 城市演进独立时序管理类（EraTimelineManager）。
 * 核心职责：
 * - 以声明式 10 阶段节点（T01 ~ T10）严格管理中世纪→现代演进的先后次序，彻底消除“先修商道再修城”、“从外往里修”、“未建城先修高速”等时序错乱；
 * - 每个阶段独立封装 { id, code, name, era, desc, canAdvance, getProgress, onEnter }，方便后续随时插入/扩展新时序节点；
 * - 实时记录每个节点的触发年月、状态（pending / active / done）与下一阶段量化进度，供网页「⏱ 时序节点」面板实时可视化审计。
 * @version 7.0.0
 */
(function () {
  /**
   * 统计位于主城半径 rMax 内的现代已建路段数（防止被 5km 远郊小镇欺骗主城规模判断）。
   */
  function isBayActive(sim) {
    return Boolean(sim && sim.field && sim.field.terrain && sim.field.terrain.bayField && sim.field.terrain.bayField.active);
  }

  function countInnerModernBuilt(sim, rMax = 3000) {
    let cx = 0, cy = 0;
    if (sim && sim.field && sim.field.hubs && sim.field.hubs[0]) {
      cx = sim.field.hubs[0].x;
      cy = sim.field.hubs[0].y;
    }
    let cnt = 0;
    for (const s of (sim.plannedSegments || [])) {
      if (s.state !== 'built') continue;
      if (Math.hypot(s.b.x - cx, s.b.y - cy) <= rMax) cnt++;
    }
    return cnt;
  }

  function createStageDefinitions() {
    return [
      {
        id: 'T01',
        code: '01',
        name: '简单道路交会起步',
        era: 'medieval',
        desc: '中心十字道路起步，零商道、零外村、零城墙（建完本批蓝图再进 T02）',
        canAdvance(sim) {
          return sim.stats.builtSegs >= 28 && sim.isCurrentStageBlueprintsDone();
        },
        getProgress(sim) {
          const rem = (sim.scheduler && sim.scheduler.buildableRoadCount) || 0;
          return `城心已建 ${sim.stats.builtSegs}/28 段 · 待修蓝图 ${rem} 街`;
        },
      },
      {
        id: 'T02',
        code: '02',
        name: '中世纪疏密分化探索',
        era: 'medieval',
        desc: '内部密集微巷与城外二级疏密发育完毕（零蓝图残留后才进 T03）',
        canAdvance(sim) {
          const req = isBayActive(sim) ? 105 : 180;
          return sim.stats.builtSegs >= req && sim.builtR >= 0.43 && sim.isCurrentStageBlueprintsDone();
        },
        getProgress(sim) {
          const req = isBayActive(sim) ? 105 : 180;
          const rem = (sim.scheduler && sim.scheduler.buildableRoadCount) || 0;
          return `疏密路网 ${sim.stats.builtSegs}/${req} 段 · 待修蓝图 ${rem} 街`;
        },
      },
      {
        id: 'T03',
        code: '03',
        name: '一级商道连通近郊资源点',
        era: 'medieval',
        desc: '4 条一级商道全部铺通且 4 个近郊资源村路网建完后，才进 T04 砌城墙',
        canAdvance(sim) {
          const nearCount = (sim._corridorOrder || []).length || 4;
          const skipped = (sim._skippedTradeHubIdx && sim._skippedTradeHubIdx.size) || 0;
          const effNear = Math.max(1, nearCount - skipped);
          const pfTownCnt = (sim.playerFactory && sim.playerFactory.enabled)
            ? ((sim._unlockedTradeHubIdx && sim._unlockedTradeHubIdx.size) || 0) : 0;
          const resTrades = (sim.tradeRoads || []).filter((t) => t.kind === 'resource');
          const allTradeBuilt = (Math.max(resTrades.length, pfTownCnt) >= effNear)
            && (sim.tradeRoads || []).every((t) => t.state === 'built');
          const allVillagesAct = sim._activatedHubIndices.size >= effNear + 1;
          const req = isBayActive(sim) ? 180 : 260;
          return allTradeBuilt && allVillagesAct && sim.stats.builtSegs >= req && sim.isCurrentStageBlueprintsDone();
        },
        getProgress(sim) {
          const nearCount = (sim._corridorOrder || []).length || 4;
          const skipped = (sim._skippedTradeHubIdx && sim._skippedTradeHubIdx.size) || 0;
          const effNear = Math.max(1, nearCount - skipped);
          const builtTr = (sim.tradeRoads || []).filter((t) => t.kind === 'resource' && t.state === 'built').length;
          const rem = (sim.scheduler && sim.scheduler.buildableRoadCount) || 0;
          const req = isBayActive(sim) ? 180 : 260;
          const townCnt = (sim.playerFactory && sim.playerFactory.enabled)
            ? ((sim._unlockedTradeHubIdx && sim._unlockedTradeHubIdx.size) || 0) : 0;
          return `资源小镇 ${townCnt}/${effNear} · 商道完工 ${builtTr}/${effNear} · 村落路网 ${sim.stats.builtSegs}/${req} · 蓝图 ${rem} 街`;
        },
      },
      {
        id: 'T04',
        code: '04',
        name: '沿三级路网轮廓砌筑非圆城墙',
        era: 'medieval',
        desc: '城墙全部闭合且最外层三级稀疏农田笼络细路铺完后，才进入 T05 稳态',
        canAdvance(sim) {
          const wallDone = Boolean(sim.medievalWall && sim.medievalWall.builtSides >= sim.medievalWall.verts.length);
          const lanes = sim.farmlandLanes || [];
          const lanesDone = Boolean(sim._farmlandLanesPlanned) && lanes.length > 0 && lanes.every((f) => f.state === 'built');
          return wallDone && lanesDone && sim.isCurrentStageBlueprintsDone();
        },
        getProgress(sim) {
          if (!sim.medievalWall) return '测绘密集区非圆城墙边界中…';
          const fl = sim.farmlandLanes || [];
          const flDone = fl.filter((f) => f.state === 'built').length;
          return `城墙 ${sim.medievalWall.builtSides}/${sim.medievalWall.verts.length} · 农田细路 ${flDone}/${fl.length}`;
        },
      },
      {
        id: 'T05',
        code: '05',
        name: '中世纪古城趋于稳定',
        era: 'medieval',
        desc: '城墙合龙、农田笼络细路完工、零未建蓝图，中世纪稳态停留后转入现代',
        canAdvance(sim) {
          if (!sim.isEraEvolution) return false;
          const t05Obj = sim.timeline.stages.find((s) => s.id === 'T05');
          const stay = sim.totalMonths - ((t05Obj && t05Obj.triggerMonth) || sim.totalMonths);
          return stay >= 4 && sim.isCurrentStageBlueprintsDone();
        },
        getProgress(sim) {
          if (!sim.isEraEvolution) return '纯中世纪古城稳态运行中';
          const t05Obj = sim.timeline.stages.find((s) => s.id === 'T05');
          const stay = sim.totalMonths - ((t05Obj && t05Obj.triggerMonth) || sim.totalMonths);
          return `中世纪稳态展示 ${Math.min(4, stay)}/4 月`;
        },
      },
      {
        id: 'T06',
        code: '06',
        name: '现代转型（城外升格/拆除）',
        era: 'modern',
        desc: '延续方案：城外旧路升格现代二级路并从全末端外延；拆除方案：拆城外旧路仅留城门大道外延',
        onEnter(sim) {
          if (sim.isEraEvolution && sim.eraPhase === 'medieval') {
            sim._transitionMedievalToModern();
          }
        },
        canAdvance(sim) {
          const mAge = sim.totalMonths - (sim._eraModernStartMonth || 0);
          return mAge >= 2;
        },
        getProgress(sim) {
          const mode = (sim.field.eraParams && sim.field.eraParams.outerSuburbMode) === 'clear_regrid' ? '拆除重划' : '延续升格';
          return `已执行【${mode}】转型，开启外延`;
        },
      },
      {
        id: 'T07',
        code: '07',
        name: '现代主城由内向外疏密扩张',
        era: 'modern',
        desc: '严格从古城外缘由内向外铺开现代主城，建够规模后才连通远郊（零高速）',
        canAdvance(sim) {
          const mAge = sim.totalMonths - (sim._eraModernStartMonth || 0);
          const bay = isBayActive(sim);
          const reqSegs = bay ? 650 : 1500;
          const reqMon = bay ? 12 : 18;
          const innerBuilt = countInnerModernBuilt(sim, 3200);
          return mAge >= reqMon && innerBuilt >= reqSegs;
        },
        getProgress(sim) {
          const mAge = sim.totalMonths - (sim._eraModernStartMonth || 0);
          const bay = isBayActive(sim);
          const reqSegs = bay ? 650 : 1500;
          const reqMon = bay ? 12 : 18;
          const innerBuilt = countInnerModernBuilt(sim, 3200);
          return `主城外扩 ${innerBuilt}/${reqSegs} 段 · 现代第 ${mAge}/${reqMon} 月`;
        },
      },
      {
        id: 'T08',
        code: '08',
        name: '卫星小镇发育与双通道走廊贯通',
        era: 'modern',
        desc: '至少 2 座远郊卫星镇沿张量场发育至直径 ≥500m 且与主城连通 ≥2 条地面走廊后，才解锁高速与第二一级中心',
        onEnter(sim) {
          sim._t08EnterMonth = sim.totalMonths;
        },
        canAdvance(sim) {
          const cp = sim.getT08CorridorProgress ? sim.getT08CorridorProgress() : { totalFar: 0, readyTowns: 2, corridorTowns: 2, needTowns: 2 };
          const bay = isBayActive(sim);
          const minSegs = bay ? 1100 : 2100;
          const innerBuilt = countInnerModernBuilt(sim, bay ? 4200 : 3600);
          const townsOk = cp.totalFar === 0 || (cp.readyTowns >= cp.needTowns && cp.corridorTowns >= cp.needTowns);
          // P0-2 兜底：海湾/天险导致第二条地面走廊几何上无法形成时，主城达标 + 至少 1 条走廊 + 120 月后放行，避免时代门永久死等。
          const t08 = sim.timeline && sim.timeline.stages.find((x) => x.id === 'T08');
          const stay = sim.totalMonths - ((t08 && t08.triggerMonth) || sim._t08EnterMonth || sim.totalMonths);
          const corridorFallback = stay >= 120 && cp.readyTowns >= cp.needTowns && cp.corridorTowns >= 1;
          return (townsOk || corridorFallback) && innerBuilt >= minSegs;
        },
        getProgress(sim) {
          const cp = sim.getT08CorridorProgress ? sim.getT08CorridorProgress() : { totalFar: 0, readyTowns: 0, corridorTowns: 0, needTowns: 2 };
          const bay = isBayActive(sim);
          const minSegs = bay ? 1100 : 2100;
          const t08 = sim.timeline && sim.timeline.stages.find((x) => x.id === 'T08');
          const stay = sim.totalMonths - ((t08 && t08.triggerMonth) || sim._t08EnterMonth || sim.totalMonths);
          return `达标小镇(≥500m) ${cp.readyTowns}/${cp.needTowns} · 双通道走廊 ${cp.corridorTowns}/${cp.needTowns} · 主城 ${countInnerModernBuilt(sim, bay ? 4200 : 3600)}/${minSegs} · 兜底 ${Math.min(120, stay)}/120 月`;
        },
      },
      {
        id: 'T09',
        code: '09',
        name: '第二一级中心立项与规模门槛高速',
        era: 'modern',
        desc: '立项高新一级中心，仅对直径 ≥1.0km 的成熟城镇/中心按需修建高速；待高新直径 ≥3.0km 且含 ≥2 座自有二级中心后进 T10',
        canAdvance(sim) {
          const p1 = sim.getPrimaryCenterProgress ? sim.getPrimaryCenterProgress(0) : { exists: false, diamM: 0, ownL2: 0 };
          const bay = isBayActive(sim);
          if (!bay) return p1.exists && p1.diamM >= 3000 && p1.ownL2 >= 2;
          // 海湾地形受大面积海峡水域挤压：高新达 2.2km+1副中心，或在 T09 稳健发育满 180 月且高速网成型后进入 T10（解锁海港船坞/铁路/第三核）
          const t09Obj = sim.timeline && sim.timeline.stages.find((x) => x.id === 'T09');
          const stay = sim.totalMonths - ((t09Obj && t09Obj.triggerMonth) || sim.totalMonths);
          // 兜底必须按“50× 下的真实建设时间”给足：180 月在空中只有几秒，会直接跳过 T09。
          return (p1.exists && p1.diamM >= 2200 && p1.ownL2 >= 1) || (stay >= 600 && (sim.timedHighways || []).length >= 24);
        },
        getProgress(sim) {
          const p1 = sim.getPrimaryCenterProgress ? sim.getPrimaryCenterProgress(0) : { exists: false, diamM: 0, ownL2: 0 };
          const km = (p1.diamM / 1000).toFixed(2);
          const bay = isBayActive(sim);
          const t09Obj = sim.timeline && sim.timeline.stages.find((x) => x.id === 'T09');
          const stay = sim.totalMonths - ((t09Obj && t09Obj.triggerMonth) || sim.totalMonths);
          const fb = bay ? ` · 兜底 ${Math.min(600, stay)}/600 月` : '';
          return p1.exists
            ? `高新直径 ${km}/3.00km · 归属二级中心 ${p1.ownL2}/2 · 高速 ${(sim.timedHighways || []).length} 段${fb}`
            : `等待立项第二一级中心 · 资金 ${Math.round(sim.treasury || 0)}${fb}`;
        },
      },
      {
        id: 'T10',
        code: '10',
        name: '第三一级中心选址与三核联动规划',
        era: 'modern',
        desc: '第二一级中心直径达 3km 并带 2 座自有副中心后，正式触发第三一级中心（天府）选址规划与全网高速合龙',
        onEnter(sim) {
          sim._t10EnterMonth = sim.totalMonths;
          sim._nextSubcenterTryMonth = sim.totalMonths;
        },
        canAdvance(sim) {
          const p1Cnt = (sim.subcenters || []).filter((s) => s.level === 1).length;
          const age = sim.totalMonths - (sim._t10EnterMonth || sim.totalMonths);
          const hw = sim.timedHighways ? sim.timedHighways.length : 0;
          return (p1Cnt >= 2 && age >= 6 && hw >= 6) || age >= 600;
        },
        getProgress(sim) {
          const p1Cnt = (sim.subcenters || []).filter((s) => s.level === 1).length;
          const age = sim.totalMonths - (sim._t10EnterMonth || sim.totalMonths);
          const hw = sim.timedHighways ? sim.timedHighways.length : 0;
          const rn = sim.railNet; const rCnt = (rn && rn.lines) ? rn.lines.length : 0; const ptCnt = (sim.maritimeNet && sim.maritimeNet.ports) ? sim.maritimeNet.ports.length : 0; return `一级中心 ${p1Cnt + 1}/3 · 高速 ${hw} 段 · 铁路 ${rCnt} 线${ptCnt ? ` · 港口 ${ptCnt} 座` : ''} · 兜底 ${Math.min(600, age)}/600 月`;
        },
      },
      {
        id: 'T11',
        code: '11',
        name: '三核稳态与全网高速走廊合龙',
        era: 'modern',
        desc: '全图进入三核稳态：局部去时间化模型持续补齐未饱和辐射带，事件驱动局部灾损维护',
        canAdvance() { return false; },
        getProgress(sim) {
          const hw = sim.timedHighways ? sim.timedHighways.length : 0;
          const p1Cnt = (sim.subcenters || []).filter((s) => s.level === 1).length;
          const rn = sim.railNet; const rCnt = (rn && rn.lines) ? rn.lines.length : 0; const ptCnt = (sim.maritimeNet && sim.maritimeNet.ports) ? sim.maritimeNet.ports.length : 0; return `已建 ${sim.stats.builtSegs} 段 · ${p1Cnt + 1}一级中心 · 高速 ${hw} 段 · 铁路 ${rCnt} 线${ptCnt ? ` · 港口 ${ptCnt} 座` : ''}`;
        },
      },
    ];
  }

  class EraTimelineManager {
    constructor() {
      this.stages = [];
      this.currentIndex = 0;
      this.mode = 'era_evolution';
      this.reset('era_evolution');
    }

    /**
     * 按当前模式初始化时序节点列表：
     * - era_evolution: T01 ~ T10 完整双时代 10 节点
     * - medieval: T01 ~ T05 纯中世纪 5 节点
     * - modern: T07 ~ T10 纯现代 4 节点
     */
    reset(mode = 'era_evolution') {
      this.mode = mode;
      const all = createStageDefinitions();
      if (mode === 'medieval') {
        this.stages = all.slice(0, 5);
      } else if (mode === 'modern') {
        this.stages = all.slice(6);
      } else {
        this.stages = all;
      }
      for (let i = 0; i < this.stages.length; i++) {
        this.stages[i].status = i === 0 ? 'active' : 'pending';
        this.stages[i].triggerMonth = i === 0 ? 1 : null;
        this.stages[i].triggerYear = i === 0 ? 1 : null;
        this.stages[i].triggerMonthOfYear = i === 0 ? 1 : null;
      }
      this.currentIndex = 0;
    }

    get current() {
      return this.stages[this.currentIndex] || this.stages[this.stages.length - 1];
    }

    get currentId() {
      return this.current ? this.current.id : 'T01';
    }

    /**
     * 判断当前演进是否已达到或越过指定节点 ID（例如 hasReached('T09')）。
     */
    hasReached(stageId) {
      const idx = this.stages.findIndex((st) => st.id === stageId);
      if (idx < 0) return false;
      return this.currentIndex >= idx;
    }

    /**
     * 是否正处于某个指定节点。
     */
    isAt(stageId) {
      return this.current && this.current.id === stageId;
    }

    /**
     * 每月推进检查：当当前节点满足 canAdvance(sim) 时，标记完成并严格按序进入下一节点。
     */
    tick(sim) {
      const cur = this.current;
      if (!cur) return false;
      if (this.currentIndex < this.stages.length - 1 && cur.canAdvance && cur.canAdvance(sim)) {
        cur.status = 'done';
        this.currentIndex++;
        const next = this.stages[this.currentIndex];
        next.status = 'active';
        next.triggerMonth = sim.totalMonths;
        next.triggerYear = sim.year;
        next.triggerMonthOfYear = sim.month;
        if (next.onEnter) next.onEnter(sim);
        return true;
      }
      return false;
    }

    /**
     * 导出供网页「⏱ 时序节点」面板渲染的完整状态快照。
     */
    getSnapshot(sim) {
      return this.stages.map((st, idx) => ({
        id: st.id,
        code: st.code,
        name: st.name,
        era: st.era,
        desc: st.desc,
        status: st.status,
        isCurrent: idx === this.currentIndex,
        triggerLabel: st.triggerMonth ? `第${st.triggerYear}年${st.triggerMonthOfYear}月` : '',
        progress: idx === this.currentIndex && st.getProgress ? st.getProgress(sim) : '',
      }));
    }
  }

  window.EraTimelineManager = EraTimelineManager;
})();
