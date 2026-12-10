/**
 * @file core/city_event_bus.js
 * @description v9.13 纯事件驱动总线（CityEventBus）与世界运行态管理。
 *
 * ============================================================================
 * @AI_RULE_1 (ZERO_POLLING):
 *   严禁在 stepMonth() / Update() 中新增全图道路/网格轮询来检测玩家拆建、战争、核打击
 *   或疏密变化。以下全部功能必须通过 CityEventBus.emit(type, payload) 事件驱动：
 *     - PLAYER_BUILD      : 玩家自修路 / 拍模板 / 战时大后方建工厂
 *     - PLAYER_DEMOLISH   : 玩家框选拆除
 *     - WAR_START         : 外部战争爆发（立即冻结民用扩张，前线/沦陷区锁死）
 *     - WAR_END           : 停战（统一将 warDamageZones 转入局部框战后重建）
 *     - NUKE_STRIKE       : 战术核打击（永久弹坑 + 局部受损框，绝不唤醒全城）
 *     - CENTER_PLANNED    : 新建一级/二级中心（局部刷新 TargetDensityMap 与局部 Ki）
 *     - TECH_UNLOCK       : 跨时代/科技突破（抬升受影响区域的承载力 Ki）
 *     - ZONE_CHANGED      : 禁建区/绿地公园变更（局部更新可建面积与 Ki）
 *
 * @AI_RULE_2 (LOCAL_ONLY_RECON):
 *   事件驱动的修复严禁调用全局 gen.expandHorizonTo()，必须限定在局部包围盒 (cx, cy, r)
 *   内调用 gen.expandSpecificTips() 并严格遵循 TargetDensityMap.getTier(x, y) 疏密门槛。
 *
 * @AI_RULE_3 (WARTIME_FREEZE):
 *   worldState === 'WARTIME' 时冻结民用扩张；仅安全大后方的 PLAYER_BUILD 事件可触发局部接驳。
 * ============================================================================
 * @version 9.13.0
 */
(function () {
  const EVENT_TYPES = Object.freeze({
    PLAYER_BUILD: 'PLAYER_BUILD',
    PLAYER_DEMOLISH: 'PLAYER_DEMOLISH',
    WAR_START: 'WAR_START',
    WAR_END: 'WAR_END',
    NUKE_STRIKE: 'NUKE_STRIKE',
    CENTER_PLANNED: 'CENTER_PLANNED',
    TECH_UNLOCK: 'TECH_UNLOCK',
    ZONE_CHANGED: 'ZONE_CHANGED',
  });

  const WORLD_STATES = Object.freeze({
    PEACE: 'PEACE',
    WARTIME: 'WARTIME',
    RECONSTRUCTION: 'RECONSTRUCTION',
  });

  class CityEventBus {
    constructor() {
      this._listeners = new Map();
      this.eventCount = 0;
      this.lastEvent = null;
      this.history = [];
    }

    on(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      const list = this._listeners.get(type);
      if (!list.includes(fn)) list.push(fn);
      return () => this.off(type, fn);
    }

    off(type, fn) {
      const list = this._listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    }

    emit(type, payload = {}) {
      this.eventCount++;
      this.lastEvent = { type, payload, ts: Date.now() };
      if (this.history.length >= 40) this.history.shift();
      this.history.push(this.lastEvent);
      const list = this._listeners.get(type);
      if (!list || !list.length) return 0;
      let handled = 0;
      for (let i = 0; i < list.length; i++) {
        list[i](payload, type);
        handled++;
      }
      return handled;
    }

    clearHistory() {
      this.history.length = 0;
      this.lastEvent = null;
    }
  }

  window.CITY_EVENTS = EVENT_TYPES;
  window.WORLD_STATES = WORLD_STATES;
  window.CityEventBus = CityEventBus;
})();
