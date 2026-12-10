/**
 * @file simulation/tech_tree_engine.js
 * @description 《星纪工厂 Antigravity01》科技树核心驱动引擎（TechTreeEngine）。
 *
 * 核心职责：
 * 1. 作为整个城市发育的唯一底层能力门控真相源（彻底取代旧版 T01–T11 时代状态机与段数门槛）；
 * 2. 所有节点、前置依赖与科研速率全部读取 `STELLAR_ECONOMY_CONFIG`；
 * 3. 支持玩家在科技树面板手动点选研发，也支持一键开关“自动顺序研发”；
 * 4. 绝不以城市规模/已建路段数反向锁死科技研发，彻底根治“没路→不进时代→更没路”的鸡生蛋死锁；
 * 5. 保留 `unlockForMilestone(Txx)` 仅供 Debug 时代快捷跳转工具使用。
 * @version 10.0.0
 */
(function (global) {
  'use strict';

  class TechTreeEngine {
    constructor() {
      this.cfg = global.STELLAR_ECONOMY_CONFIG || {};
      this.nodes = (this.cfg.TECH_TREE || []).map((n) => ({ ...n, prereq: (n.prereq || []).slice() }));
      this.nodeMap = new Map(this.nodes.map((n) => [n.id, n]));
      this.unlocked = new Set();
      this.activeTechId = null;
      this.progressRP = 0;
      this.progressPlanetDays = 0;
      this.totalRP = 0;
      this.rpPerMonth = 0;
      this.autoResearch = this.cfg.RESEARCH_CONFIG ? Boolean(this.cfg.RESEARCH_CONFIG.autoResearchDefault) : true;
      // OPEN-36 / RL41: 科研绑定星球天（初步每项 2~3 星球天，支持后续大学数量抵消难度递增的平滑过渡）
      this.eraDrivenMode = false;
      this.mode = 'era_evolution'; // 'era_evolution' | 'medieval' | 'modern'
      this.unlockHistory = [];
      this.version = 1;
      this.reset('era_evolution');
    }

    reset(mode = 'era_evolution') {
      this.mode = mode || 'era_evolution';
      this.unlocked.clear();
      this.activeTechId = null;
      this.progressRP = 0;
      this.progressPlanetDays = 0;
      this.totalRP = 0;
      this.rpPerMonth = (this.cfg.RESEARCH_CONFIG && this.cfg.RESEARCH_CONFIG.basePioneerRPPerMonth) || 9.0;
      this.unlockHistory = [];

      for (const n of this.nodes) {
        if (n.starter) {
          this.unlocked.add(n.id);
          this.unlockHistory.push({ id: n.id, title: n.title, month: 0, year: 1, monthOfYear: 1 });
        }
      }

      // 若直接开启「纯现代多中心 / 海港城市」预设，初始自动点亮时代一及现代基础科技
      if (this.mode === 'modern') {
        const modernStarters = [
          'e1_wood', 'e1_storage1', 'e1_wheat', 'e1_mine1', 'e1_smelt',
          'e1_cloth', 'e1_build2', 'e1_smelt2', 'e1_plow', 'e1_port',
          'e1_regime', 'e2_steel', 'e2_build3', 'e2_storage2', 'e2_greenhouse',
        ];
        for (const id of modernStarters) {
          if (this.nodeMap.has(id) && !this.unlocked.has(id)) {
            this.unlocked.add(id);
            const nd = this.nodeMap.get(id);
            this.unlockHistory.push({ id, title: nd.title, month: 0, year: 1, monthOfYear: 1 });
          }
        }
      }

      this._pickNextAutoTech();
      this.version++;
    }

    hasUnlocked(id) {
      return this.unlocked.has(id);
    }

    hasAll(ids) {
      if (!ids || !ids.length) return true;
      for (let i = 0; i < ids.length; i++) {
        if (!this.unlocked.has(ids[i])) return false;
      }
      return true;
    }

    canResearch(id, maxEraRank = 3) {
      const nd = this.nodeMap.get(id);
      if (!nd || this.unlocked.has(id)) return false;
      if (this.mode === 'medieval' && (id === 'e1_regime' || nd.era !== 'era1')) return false;
      const eraRank = nd.era === 'era3' ? 3 : (nd.era === 'era2' ? 2 : 1);
      if (eraRank > maxEraRank) return false;
      return this.hasAll(nd.prereq);
    }

    getAvailableTechs() {
      const out = [];
      for (const nd of this.nodes) {
        if (this.canResearch(nd.id)) out.push(nd);
      }
      return out;
    }

    selectResearch(id) {
      if (!this.canResearch(id)) return false;
      if (this.activeTechId !== id) {
        this.activeTechId = id;
        // 切换目标时保留已有科研点池（不清空，提升手感），并封顶不超过目标消耗
        const nd = this.nodeMap.get(id);
        if (nd && this.progressRP > nd.costRP * 0.95) {
          this.progressRP = nd.costRP * 0.95;
        }
        this.version++;
      }
      return true;
    }

    setAutoResearch(flag) {
      this.autoResearch = Boolean(flag);
      if (this.autoResearch && !this.activeTechId) this._pickNextAutoTech();
      this.version++;
    }

    _pickNextAutoTech() {
      if (!this.autoResearch) return null;
      const order = (this.cfg.RESEARCH_CONFIG && this.cfg.RESEARCH_CONFIG.autoOrder) || [];
      for (let i = 0; i < order.length; i++) {
        const id = order[i];
        if (this.canResearch(id)) {
          this.activeTechId = id;
          return id;
        }
      }
      const avail = this.getAvailableTechs();
      if (avail.length) {
        this.activeTechId = avail[0].id;
        return this.activeTechId;
      }
      this.activeTechId = null;
      return null;
    }

    _completeNode(id, sim) {
      const nd = this.nodeMap.get(id);
      if (!nd || this.unlocked.has(id)) return false;
      this.unlocked.add(id);
      this.unlockHistory.push({
        id,
        title: nd.title,
        month: (sim && sim.totalMonths) || 0,
        year: (sim && sim.year) || 1,
        monthOfYear: (sim && sim.month) || 1,
      });
      if (this.activeTechId === id) {
        this.activeTechId = null;
      }
      this.version++;
      if (sim && typeof sim._onTechUnlocked === 'function') {
        sim._onTechUnlocked(id, nd);
      }
      return true;
    }

    /**
     * 立即解锁指定科技及其所有前置科技（仅供 Debug 时代快捷跳转 / 手动测试使用）
     */
    unlockWithPrereqs(id, sim) {
      const nd = this.nodeMap.get(id);
      if (!nd) return [];
      const newlyUnlocked = [];
      const visit = (tid) => {
        if (this.unlocked.has(tid)) return;
        const n = this.nodeMap.get(tid);
        if (!n) return;
        for (const pre of (n.prereq || [])) visit(pre);
        if (this._completeNode(tid, sim)) newlyUnlocked.push(tid);
      };
      visit(id);
      if (!this.activeTechId && this.autoResearch) this._pickNextAutoTech();
      return newlyUnlocked;
    }

    /**
     * 按上层观测里程碑（T01–T11）一键补齐该里程碑及之前全部对应科技（用于快捷跳转 Debug）
     */
    unlockForMilestone(milestoneId, sim) {
      const list = (this.cfg.ERA_OBSERVER_MILESTONES || []);
      const idx = list.findIndex((m) => m.id === milestoneId);
      if (idx < 0) return [];
      const unlockedList = [];
      for (let i = 0; i <= idx; i++) {
        for (const tid of (list[i].requiredTechs || [])) {
          const added = this.unlockWithPrereqs(tid, sim);
          for (const a of added) unlockedList.push(a);
        }
      }
      return unlockedList;
    }

    /**
     * 获取指定科技的目标研发星球天数（初步 2.0~3.0 星球天；TODO 后续叠加时代难度与大学算力平衡）
     */
    getTargetPlanetDays(nd) {
      if (!nd) return 2.5;
      if (nd.targetPlanetDays > 0) return nd.targetPlanetDays;
      const byEra = (this.cfg.RESEARCH_CONFIG && this.cfg.RESEARCH_CONFIG.planetDaysPerTechByEra) || { era1: 2.0, era2: 2.5, era3: 3.0 };
      return byEra[nd.era] || 2.5;
    }

    /**
     * OPEN-36 / RL41: 按星球分钟推进科技研发（1 星球天 = 1440 星球分钟；初步每项科技 2~3 星球天）
     */
    stepPlanetMinutes(deltaPlanetMin, sim) {
      const dm = Math.max(0, Number(deltaPlanetMin) || 0);
      if (dm <= 0) return null;
      if (!this.activeTechId && this.autoResearch) {
        this._pickNextAutoTech();
      }
      if (!this.activeTechId) return null;
      const cur = this.nodeMap.get(this.activeTechId);
      if (!cur || this.unlocked.has(cur.id)) {
        this.activeTechId = null;
        if (this.autoResearch) this._pickNextAutoTech();
        return null;
      }
      const targetDays = this.getTargetPlanetDays(cur);
      const schoolBonus = (sim && sim.economy && sim.economy.stats) ? (sim.economy.stats.schoolResearchBonus || 0) : 0;
      // TODO: 后续科研难度递增时由大学/科研所数量平滑抵消，当前基础倍率 1.0 起步
      const uniMult = 1.0 + Math.min(0.5, schoolBonus * 0.015);
      const dDays = (dm / 1440) * uniMult;
      this.progressPlanetDays = (this.progressPlanetDays || 0) + dDays;
      const costRP = cur.costRP || 100;
      this.progressRP = Math.min(costRP, (this.progressPlanetDays / targetDays) * costRP);
      this.rpPerMonth = Number(((costRP / targetDays) / 24).toFixed(2));
      this.totalRP += (dDays / targetDays) * costRP;
      let unlockedNow = null;
      if (this.progressPlanetDays >= targetDays) {
        this.progressPlanetDays = Math.max(0, this.progressPlanetDays - targetDays);
        this.progressRP = 0;
        this._completeNode(cur.id, sim);
        unlockedNow = cur.id;
        if (this.autoResearch) this._pickNextAutoTech();
      }
      return unlockedNow;
    }

    /**
     * 兼容旧每星球小时调用（已由 stepPlanetMinutes 按星球天平滑驱动，此处仅做无活跃科技时的自动补选）
     */
    stepMonth(sim) {
      if (!this.eraDrivenMode) {
        if (!this.activeTechId && this.autoResearch) this._pickNextAutoTech();
        return null;
      }
      // v10.2.0 T时代驱动模式：不再凭空按月狂飙科研点提前跨时代，而是将下一 T 时代的待点亮科技作为当前目标，进度同步反映真实城建进度！
      if (this.eraDrivenMode && sim && sim.timeline) {
        const tl = sim.timeline;
        const nextSt = tl.stages && tl.stages[tl.currentIndex + 1];
        if (nextSt && nextSt.requiredTechs && nextSt.requiredTechs.length) {
          const nextTid = nextSt.requiredTechs.find((tid) => !this.unlocked.has(tid)) || nextSt.requiredTechs[0];
          const nd = this.nodeMap.get(nextTid);
          this.activeTechId = (nd && !this.unlocked.has(nextTid)) ? nextTid : null;
          const pct = tl.getStageProgressPct ? tl.getStageProgressPct(sim) : 0;
          this.progressRP = nd ? Math.round((pct / 100) * (nd.costRP || 100)) : 0;
        } else {
          this.activeTechId = null;
          this.progressRP = 0;
        }
        this.rpPerMonth = 0;
        return null;
      }
      const rc = this.cfg.RESEARCH_CONFIG || {};
      const baseRP = rc.basePioneerRPPerMonth || 9.0;
      const pop = (sim && sim.economy && sim.economy.population)
        || (sim && sim.traffic && sim.traffic.stats && sim.traffic.stats.population)
        || 200;
      const builtWs = (sim && sim.economy && sim.economy.stats) ? (sim.economy.stats.builtWorkshops || 0) : 0;
      const schoolBonus = (sim && sim.economy && sim.economy.stats) ? (sim.economy.stats.schoolResearchBonus || 0) : 0;

      const rp = baseRP
        + (pop / 1000) * (rc.rpPer1000PopPerMonth || 2.8)
        + builtWs * (rc.rpPerBuiltWorkshopPerMonth || 1.4)
        + schoolBonus;
      this.rpPerMonth = Number(rp.toFixed(1));
      this.totalRP += rp;

      if (!this.activeTechId && this.autoResearch) {
        this._pickNextAutoTech();
      }
      if (!this.activeTechId) return null;

      const cur = this.nodeMap.get(this.activeTechId);
      if (!cur || this.unlocked.has(cur.id)) {
        this.activeTechId = null;
        if (this.autoResearch) this._pickNextAutoTech();
        return null;
      }

      this.progressRP += rp;
      let unlockedNow = null;
      if (this.progressRP >= cur.costRP) {
        this.progressRP = Math.max(0, this.progressRP - cur.costRP);
        this._completeNode(cur.id, sim);
        unlockedNow = cur.id;
        if (this.autoResearch) this._pickNextAutoTech();
      }
      return unlockedNow;
    }

    /** 当前最高科技所对应的文明大时代（纯基于科技，非段数） */
    getCurrentEraKey() {
      if (this.hasUnlocked('e3_oil')) return 'era3';
      if (this.hasUnlocked('e1_regime')) return 'era2';
      return 'era1';
    }

    getSnapshot() {
      const activeNode = this.activeTechId ? this.nodeMap.get(this.activeTechId) : null;
      const pct = activeNode && activeNode.costRP > 0
        ? Math.min(100, Math.round((this.progressRP / activeNode.costRP) * 100))
        : 0;
      return {
        eraKey: this.getCurrentEraKey(),
        unlockedCount: this.unlocked.size,
        totalCount: this.nodes.length,
        autoResearch: this.autoResearch,
        rpPerMonth: this.rpPerMonth,
        activeTechId: this.activeTechId,
        activeTitle: activeNode ? activeNode.title : '全部研发完成 / 待选择',
        activePct: pct,
        progressRP: Math.round(this.progressRP),
        costRP: activeNode ? activeNode.costRP : 0,
        progressPlanetDays: Number((this.progressPlanetDays || 0).toFixed(2)),
        targetPlanetDays: activeNode ? this.getTargetPlanetDays(activeNode) : 0,
        nodes: this.nodes.map((n) => {
          const isUnlocked = this.unlocked.has(n.id);
          const isActive = this.activeTechId === n.id;
          const isAvail = !isUnlocked && !isActive && this.canResearch(n.id);
          const prereqTitles = (n.prereq || []).map((pid) => {
            const pn = this.nodeMap.get(pid);
            return { id: pid, title: pn ? pn.title : pid, done: this.unlocked.has(pid) };
          });
          return {
            id: n.id,
            era: n.era,
            col: n.col,
            title: n.title,
            costRP: n.costRP,
            prereq: n.prereq,
            prereqTitles,
            unlockSummary: n.unlockSummary || '',
            desc: n.unlockSummary || n.desc || '',
            unlocked: isUnlocked,
            isActive,
            available: isAvail,
            status: isUnlocked ? 'unlocked' : (isActive ? 'researching' : (isAvail ? 'available' : 'locked')),
          };
        }),
      };
    }
  }

  global.TechTreeEngine = TechTreeEngine;
})(typeof window !== 'undefined' ? window : globalThis);
