/**
 * @file simulation/era_timeline.js
 * @description 《星纪工厂 Antigravity01》上层观测用时代节点视图（EraTimelineManager · Pure Observer）。
 *
 * 架构红线（Antigravity01 重构核心）：
 * 1. 彻底废除旧版“T01–T11 驱动游戏底层逻辑 / 按道路段数卡时代门”的死锁架构；
 * 2. 本模块为**纯只读观测层**（仅用于顶部 HUD 与「⏱ 时序节点」面板展示人类可读的文明里程碑，以及 Debug 快捷跳转的目标索引），
 *    严禁在 `tick()` 中执行任何状态变异（如禁止触发 `_transitionMedievalToModern()`），也不允许底层任何模拟模块依赖 `hasReached/isAt`！
 * 3. 每个节点状态 100% 由 `sim.tech` 科技树解锁进度映射推导。
 * @version 10.0.0
 */
(function (global) {
  'use strict';

  function buildObserverStages() {
    const cfg = global.STELLAR_ECONOMY_CONFIG || {};
    const list = cfg.ERA_OBSERVER_MILESTONES || [];
    return list.map((m) => ({
      id: m.id,
      code: m.code,
      name: m.name,
      era: m.era,
      desc: m.desc,
      requiredTechs: (m.requiredTechs || []).slice(),
      status: 'pending',
      triggerMonth: null,
      triggerYear: null,
      triggerMonthOfYear: null,
    }));
  }

  class EraTimelineManager {
    constructor() {
      this.stages = [];
      this.currentIndex = 0;
      this.mode = 'era_evolution';
      this.isObserverOnly = true;
      this.reset('era_evolution');
    }

    reset(mode = 'era_evolution') {
      this.mode = mode || 'era_evolution';
      const all = buildObserverStages();
      if (this.mode === 'medieval') {
        this.stages = all.slice(0, 5);
      } else if (this.mode === 'modern') {
        this.stages = all.slice(5);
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

    /** 仅供 UI 展示与 Debug 跳转进度条查询，底层模拟禁止用于逻辑门控 */
    hasReached(stageId) {
      const idx = this.stages.findIndex((st) => st.id === stageId);
      if (idx < 0) return false;
      return this.currentIndex >= idx;
    }

    isAt(stageId) {
      return Boolean(this.current && this.current.id === stageId);
    }

    /**
     * 纯观测同步：根据 `sim.tech` 已解锁科技刷新上层展示节点，对游戏底层零副作用！
     */
    observe(sim) {
      if (!sim || !sim.tech || !this.stages.length) return false;
      let highestReached = 0;
      for (let i = 0; i < this.stages.length; i++) {
        const st = this.stages[i];
        const met = sim.tech.hasAll(st.requiredTechs);
        if (met) {
          highestReached = i;
          if (st.triggerMonth === null) {
            st.triggerMonth = sim.totalMonths || 1;
            st.triggerYear = sim.year || 1;
            st.triggerMonthOfYear = sim.month || 1;
          }
        }
      }
      const changed = highestReached !== this.currentIndex;
      this.currentIndex = highestReached;
      for (let i = 0; i < this.stages.length; i++) {
        if (i < this.currentIndex) this.stages[i].status = 'done';
        else if (i === this.currentIndex) this.stages[i].status = 'active';
        else this.stages[i].status = 'pending';
      }
      return changed;
    }

    /** 保持旧调用签名兼容，内部严格仅执行只读观测 */
    tick(sim) {
      return this.observe(sim);
    }

    _formatStageProgress(st, nextSt, sim) {
      if (!sim || !sim.tech) return '';
      const target = nextSt || st;
      const reqs = target.requiredTechs || [];
      const done = [];
      const missing = [];
      for (const tid of reqs) {
        const nd = sim.tech.nodeMap.get(tid);
        const title = nd ? nd.title : tid;
        if (sim.tech.hasUnlocked(tid)) done.push(title);
        else missing.push(title);
      }
      if (!nextSt) {
        const built = (sim.stats && sim.stats.builtSegs) || 0;
        const p1 = (sim.subcenters || []).filter((s) => s.level === 1).length;
        return `科技全满 · 已建 ${built} 段 · ${p1 + 1}一级中心 · 仅观测展示`;
      }
      if (!missing.length) return `已满足下一里程碑 [${nextSt.id}] 科技条件`;
      return `下一里程碑 [${nextSt.id}] 待解锁科技：${missing.join(' + ')}`;
    }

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
        progress: idx === this.currentIndex
          ? this._formatStageProgress(st, this.stages[idx + 1] || null, sim)
          : '',
      }));
    }
  }

  global.EraTimelineManager = EraTimelineManager;
})(typeof window !== 'undefined' ? window : globalThis);
