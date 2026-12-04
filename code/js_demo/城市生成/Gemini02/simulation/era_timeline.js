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
  function stageStayMonths(sim, id) {
    const st = sim && sim.timeline && sim.timeline.stages && sim.timeline.stages.find((x) => x.id === id);
    if (!st || st.triggerMonth == null) return 0;
    return Math.max(0, (sim.totalMonths || 0) - st.triggerMonth);
  }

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
          const rem = (sim.scheduler && sim.scheduler.buildableRoadCount) || 0;
          return `疏密路网 ${sim.stats.builtSegs}/180 段 · 待修蓝图 ${rem} 街`;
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
          const allTradeBuilt = (sim.tradeRoads || []).filter((t) => t.kind === 'resource').length >= nearCount
            && (sim.tradeRoads || []).every((t) => t.state === 'built');
          const allVillagesAct = sim._activatedHubIndices.size >= nearCount + 1;
          const req = isBayActive(sim) ? 190 : 300;
          return allTradeBuilt && allVillagesAct && sim.stats.builtSegs >= req && sim.isCurrentStageBlueprintsDone();
        },
        getProgress(sim) {
          const nearCount = (sim._corridorOrder || []).length || 4;
          const builtTr = (sim.tradeRoads || []).filter((t) => t.kind === 'resource' && t.state === 'built').length;
          const rem = (sim.scheduler && sim.scheduler.buildableRoadCount) || 0;
          return `商道完工 ${builtTr}/${nearCount} · 村落路网 ${sim.stats.builtSegs}/300 · 蓝图 ${rem} 街`;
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
          const lanesDone = Boolean(sim._farmlandLanesPlanned) && (sim.farmlandLanes || []).every((f) => f.state === 'built');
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
          return (mAge >= reqMon && innerBuilt >= reqSegs) || stageStayMonths(sim, 'T07') >= 42;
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
        name: '疏密走廊连通最外层卫星镇',
        era: 'modern',
        desc: '主城成型、远郊卫星镇全通且涌现副中心后，启动高速立项',
        canAdvance(sim) {
          const mAge = sim.totalMonths - (sim._eraModernStartMonth || 0);
          const bay = isBayActive(sim);
          const reqSegs = bay ? 1050 : 2400;
          const reqSubs = bay ? 1 : 2;
          const reqMon = bay ? 24 : 36;
          const farTotal = (sim._corridorOrder || []).length;
          const farActive = Math.max(0, sim._activatedHubIndices.size - 1);
          const innerBuilt = countInnerModernBuilt(sim, bay ? 4200 : 3600);
          return (farActive >= farTotal && innerBuilt >= reqSegs && sim.subcenters.length >= reqSubs && mAge >= reqMon) || stageStayMonths(sim, 'T08') >= 54;
        },
        getProgress(sim) {
          const bay = isBayActive(sim);
          const reqSegs = bay ? 1050 : 2400;
          const reqSubs = bay ? 1 : 2;
          const farTotal = (sim._corridorOrder || []).length;
          const farActive = Math.max(0, sim._activatedHubIndices.size - 1);
          const innerBuilt = countInnerModernBuilt(sim, bay ? 4200 : 3600);
          return `远郊小镇 ${farActive}/${farTotal} · 主城 ${innerBuilt}/${reqSegs} · 副中心 ${sim.subcenters.length}/${reqSubs}`;
        },
      },
      {
        id: 'T09',
        code: '09',
        name: '现代高速按需蓝图规划与修建',
        era: 'modern',
        desc: '城市成型后按真实拥堵痛点逐条出 C¹ Hermite 蓝图 → 施工 → 永久锁定',
        canAdvance(sim) {
          const farTotal = (sim._corridorOrder || []).length;
          const builtC = (sim.field.highwayNet && sim.field.highwayNet._corridorSeq) || 0;
          const noBp = (sim.field.highwayNet.plannedCorridors || []).length === 0;
          const stay = stageStayMonths(sim, 'T09');
          return (builtC >= farTotal + 2 && noBp) || (builtC >= 2 && noBp && stay >= 36) || (noBp && stay >= 60);
        },
        getProgress(sim) {
          const farTotal = (sim._corridorOrder || []).length;
          const builtC = (sim.field.highwayNet && sim.field.highwayNet._corridorSeq) || 0;
          const bpN = (sim.field.highwayNet && sim.field.highwayNet.plannedCorridors) ? sim.field.highwayNet.plannedCorridors.length : 0;
          return `高速走廊 ${builtC}/${farTotal + 2} 条 · 施工蓝图 ${bpN} 条`;
        },
      },
      {
        id: 'T10',
        code: '10',
        name: '综合交通枢纽、铁路与港口蓝图修建',
        era: 'modern',
        desc: '高速网成型后立项中心交通枢纽站、乡镇小站、港铁联运与逐月铺轨蓝图（造价高于高速，工期更缓）',
        canAdvance(sim) {
          const rn = sim.railNet;
          if (!rn || !rn.lines || rn.lines.length === 0) return false;
          const allDone = rn.lines.every((l) => l.state === 'built' || (l.buildProgress || 0) >= 0.99);
          const t10Obj = sim.timeline && sim.timeline.stages.find((st) => st.id === 'T10');
          const stay = sim.totalMonths - ((t10Obj && t10Obj.triggerMonth) || sim.totalMonths);
          return (allDone && stay >= 4) || stageStayMonths(sim, 'T10') >= 36;
        },
        getProgress(sim) {
          const rn = sim.railNet;
          const total = (rn && rn.lines) ? rn.lines.length : 0;
          const built = (rn && rn.lines) ? rn.lines.filter((l) => l.state === 'built' || (l.buildProgress || 0) >= 0.99).length : 0;
          const stCnt = (rn && rn.stations) ? rn.stations.length : 0;
          const ptCnt = (sim.maritimeNet && sim.maritimeNet.ports) ? sim.maritimeNet.ports.length : 0;
          return `枢纽/小站 ${stCnt} 座 · 铁路完工 ${built}/${total} 线${ptCnt ? ` · 港口 ${ptCnt} 座` : ''}`;
        },
      },
      {
        id: 'T11',
        code: '11',
        name: '多核稳态与海陆综合交通合龙',
        era: 'modern',
        desc: '主城绕城高速、全城铁路枢纽与海港航运网络全面稳态运行',
        canAdvance() {
          return false; // 终态
        },
        getProgress(sim) {
          const s = sim.stats || {};
          const rn = sim.railNet;
          return `高速 ${s.highways || 0} 段 · 铁路 ${(rn && rn.lines) ? rn.lines.length : 0} 线 · 3向${s.jct3Way || 0}/4向${s.jct4Way || 0}`;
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
