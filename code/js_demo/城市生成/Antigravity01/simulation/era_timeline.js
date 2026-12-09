/**
 * @file simulation/era_timeline.js
 * @description 《星纪工厂 Gemini02》防死锁 T 时代驱动科技点亮状态机（EraTimelineManager · v10.2.0）。
 *
 * 核心设计：
 * 1. 恢复由真实城市建设进度（T01–T11 时代里程碑）按节奏点亮对应科技树节点，彻底解决“科技跑太快导致城市还没建成就跨时代”的问题；
 * 2. 严格内置防死锁护栏（永不因 activeBuildSites > 0 卡死、永不因旧 tradeRoads 数量卡死、提供停滞兜底防极端地形卡死）；
 * 3. 兼容手动 Debug 点亮科技与时代快捷跳转（检测到手动超前点亮科技时自动同步时代指针）。
 * @version 10.2.0
 */
(function (global) {
  'use strict';

  // 各阶段推进门槛（已建路段 + 防死锁停滞兜底）
  // v10.2.2 对齐 Gemini02 原版真实城建规模（自然运行 vs 快捷跳转 1:1 规模校准）
  // 中世纪必须先完成 T01 十字起步 → T02 疏密分化(builtR>=0.42) → T03 村镇路网(>=2200段) → T04 沿疏密轮廓砌城墙合龙 → T05 稳态(>=3200段) 再进现代 T06！
  // v10.3.0 防死锁严格三时代门槛：确保每个阶段在当前 maxHorizon 内 100% 可达成，绝不出现波前锁死！
  const STAGE_GOALS = {
    T01: { built: 95,    minR: 0.24, stallBuilt: 60,   stallLim: 8,  needWall: false, techEra: 'era1' },
    T02: { built: 420,   minR: 0.42, stallBuilt: 300,  stallLim: 10, needWall: false, techEra: 'era1' },
    T03: { built: 880,   minR: 0.53, stallBuilt: 660,  stallLim: 10, needWall: false, techEra: 'era1' },
    T04: { built: 1350,  minR: 0.65, stallBuilt: 1000, stallLim: 12, needWall: true,  techEra: 'era1' },
    T05: { built: 1750,  minR: 0.70, stallBuilt: 1350, stallLim: 10, needWall: false, techEra: 'era1' },
    T06: { built: 2400,  minR: 0.32, minMainPct: 0.48, stallBuilt: 2000, stallLim: 18, needWall: false, needModern: true, techEra: 'era2' },
    T07: { built: 3400,  minR: 0.45, minMainPct: 0.65, stallBuilt: 2900, stallLim: 20, needWall: false, needModern: true, techEra: 'era2' },
    T08: { built: 5600,  minR: 0.60, minMainPct: 0.72, minGlobalPct: 0.50, stallBuilt: 4600, stallLim: 20, needWall: false, needModern: true, techEra: 'era2' },
    T09: { built: 8200,  minR: 0.74, minMainPct: 0.78, minGlobalPct: 0.62, stallBuilt: 6800, stallLim: 20, needWall: false, needModern: true, techEra: 'era3' },
    T10: { built: 11200, minR: 0.84, minMainPct: 0.85, minGlobalPct: 0.75, stallBuilt: 9200, stallLim: 24, needWall: false, needModern: true, techEra: 'era3' },
    T11: { built: 999999, minR: 1.0, stallBuilt: 999999, stallLim: 999, needWall: false, needModern: true, techEra: 'era3' },
  };

  function buildStages() {
    const cfg = global.STELLAR_ECONOMY_CONFIG || {};
    const list = cfg.ERA_OBSERVER_MILESTONES || [];
    return list.map((m) => ({
      id: m.id,
      code: m.code,
      name: m.name,
      era: m.era,
      desc: m.desc,
      requiredTechs: (m.requiredTechs || []).slice(),
      goal: STAGE_GOALS[m.id] || { built: 999999, stallBuilt: 999999, stallLim: 999 },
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
      this.isObserverOnly = false;
      this._stageStayMonths = 0;
      this.reset('era_evolution');
    }

    reset(mode = 'era_evolution') {
      this.mode = mode || 'era_evolution';
      const all = buildStages();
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
      this._stageStayMonths = 0;
    }

    get current() {
      return this.stages[this.currentIndex] || this.stages[this.stages.length - 1];
    }

    get currentId() {
      return this.current ? this.current.id : 'T01';
    }

    hasReached(stageId) {
      const idx = this.stages.findIndex((st) => st.id === stageId);
      if (idx < 0) return false;
      return this.currentIndex >= idx;
    }

    isAt(stageId) {
      return Boolean(this.current && this.current.id === stageId);
    }

    _syncStatuses() {
      for (let i = 0; i < this.stages.length; i++) {
        if (i < this.currentIndex) this.stages[i].status = 'done';
        else if (i === this.currentIndex) this.stages[i].status = 'active';
        else this.stages[i].status = 'pending';
      }
    }

    /** 仅根据已解锁科技向前同步指针（兼容快捷跳转与手动 Debug 点亮科技） */
    observe(sim) {
      if (!sim || !sim.tech || !this.stages.length) return false;
      let highestTechReached = this.currentIndex;
      for (let i = this.currentIndex + 1; i < this.stages.length; i++) {
        const st = this.stages[i];
        if (st.requiredTechs && st.requiredTechs.length && sim.tech.hasAll(st.requiredTechs)) {
          highestTechReached = i;
          if (st.triggerMonth === null) {
            st.triggerMonth = sim.totalMonths || 1;
            st.triggerYear = sim.year || 1;
            st.triggerMonthOfYear = sim.month || 1;
          }
        }
      }
      const changed = highestTechReached !== this.currentIndex;
      if (changed) {
        this.currentIndex = highestTechReached;
        this._stageStayMonths = 0;
      }
      this._syncStatuses();
      return changed;
    }

    _canAdvanceStage(st, sim) {
      if (!st || !sim || this.currentIndex >= this.stages.length - 1) return false;
      const g = st.goal || {};
      // 防止快跳落地或单次跨阈值后在几帧内连续连跳多个时代（每个时代至少驻留 12 月供城建消化）
      if (this._stageStayMonths < 12) return false;
      const built = (sim.stats && sim.stats.builtSegs) || 0;
      const stall = (sim.scheduler && sim.scheduler._stallMonths) || 0;
      if (g.needModern && sim.isMedieval) return false;

      if (g.needWall && sim.medievalWall && sim.medievalWall.verts && sim.medievalWall.verts.length >= 3) {
        const wallDone = (sim.medievalWall.builtSides || 0) >= sim.medievalWall.verts.length;
        // 防死锁：城墙未合龙时等待施工；若极端情况停滞超 18 月则放行防止永久卡死
        if (!wallDone && stall < 18 && this._stageStayMonths < 48) return false;
      }

      // v10.6.0 严格校验真实主城建成率与全图建成率：绝不准主城光秃秃草地冲进 T08~T11！
      const mat = (!sim.isMedieval && typeof sim.getMainCityMaturity === 'function') ? sim.getMainCityMaturity() : null;
      const glob = (!sim.isMedieval && typeof sim.getGlobalBuiltRatio === 'function') ? sim.getGlobalBuiltRatio() : null;
      const mainPctOk = !g.minMainPct || !mat || mat.pct >= g.minMainPct;
      const globPctOk = !g.minGlobalPct || !glob || glob.ratio >= g.minGlobalPct;
      const rOk = !g.minR || (sim.builtR || 0) >= g.minR || stall >= 10;
      if (built >= g.built && rOk && mainPctOk && globPctOk) return true;
      // 仅当真正无路可修（停滞超限且剩余未建蓝图极少）时才触发防死锁兜底，绝不绕过主城真实建成率！
      const noWorkLeft = glob ? (glob.blue + glob.purple < 120) : false;
      if ((noWorkLeft || (stall >= (g.stallLim || 18) && mainPctOk)) && built >= (g.stallBuilt || Math.floor(g.built * 0.72))) return true;
      return false;
    }

    /** 每月按真实城建进度推进 T 时代，并同步点亮该时代对应的科技树节点 */
    tick(sim) {
      if (!sim || !this.stages.length) return false;
      // 快进切时代模式下由 jumpToEra 精准控制目标时代，避免单帧瞬间冲过目标 T 节点！
      if (sim._fastOneShot) return this.observe(sim);
      this._stageStayMonths++;

      // 1. 先兼容手动 Debug 解锁或快进跳转带来的科技领先
      let changed = this.observe(sim);

      // 2. 按真实城建门槛推进下一 T 时代并点亮对应科技树
      const cur = this.stages[this.currentIndex];
      if (cur && this._canAdvanceStage(cur, sim)) {
        this.currentIndex++;
        this._stageStayMonths = 0;
        const nextSt = this.stages[this.currentIndex];
        if (nextSt) {
          nextSt.triggerMonth = sim.totalMonths || 1;
          nextSt.triggerYear = sim.year || 1;
          nextSt.triggerMonthOfYear = sim.month || 1;
          if (sim.tech && typeof sim.tech.unlockForMilestone === 'function') {
            sim.tech.unlockForMilestone(nextSt.id, sim);
          }
        }
        changed = true;
      }

      this._syncStatuses();
      return changed;
    }

    getStageProgressPct(sim) {
      const cur = this.current;
      if (!cur || this.currentIndex >= this.stages.length - 1) return 100;
      const g = cur.goal || {};
      const built = (sim && sim.stats && sim.stats.builtSegs) || 0;
      const prevGoal = this.currentIndex > 0 ? ((this.stages[this.currentIndex - 1].goal || {}).built || 0) : 0;
      const span = Math.max(1, (g.built || 1) - prevGoal);
      return Math.max(0, Math.min(99, Math.round(((built - prevGoal) / span) * 100)));
    }

    _formatStageProgress(st, nextSt, sim) {
      const built = (sim && sim.stats && sim.stats.builtSegs) || 0;
      if (!nextSt) {
        const p1 = (sim && sim.subcenters ? sim.subcenters.filter((s) => s.level === 1).length : 0);
        return `终局稳态 · 已建 ${built} 段 · ${p1 + 1}一级中心`;
      }
      const g = st.goal || {};
      const wallTxt = (g.needWall && sim && sim.medievalWall && sim.medievalWall.verts)
        ? ` · 城墙 ${sim.medievalWall.builtSides || 0}/${sim.medievalWall.verts.length}`
        : '';
      return `城建进度 ${built}/${g.built} 段${wallTxt} → 达成点亮 [${nextSt.id}] 科技`;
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
