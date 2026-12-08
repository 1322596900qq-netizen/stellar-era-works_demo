/**
 * @file planning/player_zone.js
 * @description 玩家运行前交互规划管理器（PlayerZoneManager）。
 * 支持玩家在城市生长前（或随时重置前）手动：
 * 1) 点三下围出三角形工业区，并拖拽顶点或边中点「+」手柄拉成四边形/任意多边形；
 * 2) 铺设玩家工业大道（自动作为城市主干道接驳口与张量场引导）；
 * 3) 在工业区内自由放置玩家 2.5D 厂房建筑（城市 AI 严格禁止在工业区内乱建建筑或穿行道路）。
 * @version 4.6.2
 */
(function () {
  const makeOrientedRect = window.makeOrientedRect;

  /**
   * 射线法判断点 (px, py) 是否位于简单多边形 poly 内部。
   * @param {number} px - 待测点 X
   * @param {number} py - 待测点 Y
   * @param {Array<{x: number, y: number}>} poly - 多边形顶点序列
   * @returns {boolean} 在内部返回 true
   */
  function pointInPolygon(px, py, poly) {
    if (!poly || poly.length < 3) return false;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > py) !== (yj > py)) &&
        (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  /**
   * 计算点 (px, py) 到多边形所有边的最短距离。
   * @param {number} px - 待测点 X
   * @param {number} py - 待测点 Y
   * @param {Array<{x: number, y: number}>} poly - 多边形顶点序列
   * @returns {number} 最短欧氏距离（米）
   */
  function distToPolygonEdges(px, py, poly) {
    if (!poly || poly.length < 2) return Infinity;
    let best = Infinity;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const d = window.distToSegment(px, py, a.x, a.y, b.x, b.y).dist;
      if (d < best) best = d;
    }
    return best;
  }

  /**
   * 玩家交互规划数据与几何查询管理器。
   *
   * @class PlayerZoneManager
   * @property {Array<{id: number, name: string, pts: Array<{x: number, y: number}>}>} zones - 玩家划定的工业区多边形列表
   * @property {Array<{id: number, pts: Array<{x: number, y: number}>}>} roads - 玩家铺设的工业大道列表
   * @property {Array<object>} buildings - 玩家手动放置的 2.5D 厂房列表
   * @property {{x: number, y: number}|null} draftRoadStart - 正在铺设中的工业大道起点
   */
  class PlayerZoneManager {
    /**
     * 构造玩家规划管理器。
     */
    constructor() {
      /** @type {Array<{id: number, name: string, pts: Array<{x: number, y: number}>}>} */
      this.zones = [];
      /** @type {Array<{id: number, pts: Array<{x: number, y: number}>}>} */
      this.roads = [];
      /** @type {Array<object>} */
      this.buildings = [];
      /** @type {{x: number, y: number}|null} */
      this.draftRoadStart = null;
      this._nextId = 1;
    }

    /**
     * 清空所有玩家规划的工业区、工业大道与厂房。
     * @returns {void}
     */
    clear() {
      this.zones = [];
      this.roads = [];
      this.buildings = [];
      this.draftRoadStart = null;
    }

    /**
     * 获取当前正在编辑的主工业区（若不存在则自动创建一个空多边形）。
     * @returns {{id: number, name: string, pts: Array<{x: number, y: number}>}} 工业区对象
     */
    getOrCreateActiveZone() {
      if (!this.zones.length) {
        this.zones.push({ id: this._nextId++, name: '玩家工业区', pts: [] });
      }
      return this.zones[this.zones.length - 1];
    }

    /**
     * 向当前工业区追加一个顶点（点 3 下自动围成三角形，继续拖拽中点可变成四边形/多边形）。
     * @param {number} x - 世界 X 坐标
     * @param {number} y - 世界 Y 坐标
     * @returns {{id: number, name: string, pts: Array<{x: number, y: number}>}} 当前工业区
     */
    addZoneVertex(x, y) {
      const z = this.getOrCreateActiveZone();
      z.pts.push({ x, y });
      return z;
    }

    /**
     * 在工业区第 edgeIdx 条边的中点处插入一个新顶点（用于“拖拽边中点把三角形拉成四边形”）。
     * @param {number} zoneIdx - 工业区索引
     * @param {number} edgeIdx - 边起始顶点索引
     * @param {number} x - 新顶点 X
     * @param {number} y - 新顶点 Y
     * @returns {number} 新插入顶点的索引
     */
    insertZoneVertex(zoneIdx, edgeIdx, x, y) {
      const z = this.zones[zoneIdx];
      if (!z) return -1;
      const insertAt = edgeIdx + 1;
      z.pts.splice(insertAt, 0, { x, y });
      return insertAt;
    }

    /**
     * 添加一条玩家工业大道（从 pA 到 pB，自动采样中间点便于张量场对齐与接驳）。
     * @param {{x: number, y: number}} pA - 起点世界坐标
     * @param {{x: number, y: number}} pB - 终点世界坐标
     * @returns {object|null} 新建工业大道对象
     */
    addIndustrialRoad(pA, pB) {
      const dist = Math.hypot(pB.x - pA.x, pB.y - pA.y);
      if (dist < 28) return null;
      const steps = Math.max(4, Math.ceil(dist / 24));
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        pts.push({ x: pA.x + (pB.x - pA.x) * t, y: pA.y + (pB.y - pA.y) * t, birthT: 0 });
      }
      const road = { id: this._nextId++, pts };
      this.roads.push(road);
      return road;
    }

    /**
     * 在玩家工业区内（或指定位置）手动放置一栋玩家 2.5D 厂房。
     * @param {number} x - 世界 X 坐标
     * @param {number} y - 世界 Y 坐标
     * @returns {object} 新建的厂房建筑对象
     */
    addPlayerFactory(x, y) {
      // 自动对齐到最近的玩家工业大道朝向（若无大道则按 0° 摆放）
      let ang = 0;
      let bestD = Infinity;
      for (let i = 0; i < this.roads.length; i++) {
        const pts = this.roads[i].pts;
        for (let k = 0; k < pts.length - 1; k++) {
          const info = window.distToSegment(x, y, pts[k].x, pts[k].y, pts[k + 1].x, pts[k + 1].y);
          if (info.dist < bestD) { bestD = info.dist; ang = info.angle; }
        }
      }
      const types = ['sawtooth', 'silo', 'tank'];
      const roofType = types[this.buildings.length % types.length];
      const bw = roofType === 'tank' ? 20 : 28;
      const bd = roofType === 'tank' ? 20 : 18;
      const height = roofType === 'silo' ? 20 : (roofType === 'tank' ? 16 : 13);

      const bld = {
        id: this._nextId++,
        cx: x, cy: y, angle: ang, w: bw, d: bd,
        poly: makeOrientedRect(x, y, ang, bw, bd),
        zone: 'mining',
        roofType,
        height,
        isGlass: false,
        isPlayer: true,
        pop: 0,
        jobs: 280,
        variant: this.buildings.length % 4,
        birthT: 0,
      };
      this.buildings.push(bld);
      return bld;
    }

    /**
     * 一键生成示例四边形工业区 + 2 条工业大道 + 6 栋厂房，方便快速体验避让与自动连通效果。
     * @returns {void}
     */
    loadSamplePark() {
      this.clear();
      this.zones.push({
        id: this._nextId++,
        name: '玩家工业区',
        pts: [
          { x: 260, y: -380 },
          { x: 640, y: -320 },
          { x: 600, y: -40 },
          { x: 230, y: -90 },
        ],
      });
      // 铺设 2 条从工业区向外伸出的工业大道（向西直指主城、向南延伸接驳）
      this.addIndustrialRoad({ x: 560, y: -210 }, { x: 160, y: -220 });
      this.addIndustrialRoad({ x: 430, y: -320 }, { x: 420, y: 40 });
      // 在工业区内放置 6 栋玩家厂房
      const spots = [
        [330, -290], [490, -280], [560, -130],
        [320, -140], [470, -120], [380, -270],
      ];
      for (const [fx, fy] of spots) this.addPlayerFactory(fx, fy);
    }

    /**
     * 判断世界坐标 (x, y) 是否落在任意已闭合的玩家工业区内部（含外扩边距 pad）。
     * @param {number} x - 世界 X 坐标
     * @param {number} y - 世界 Y 坐标
     * @param {number} [pad=0] - 外扩安全边距（米）
     * @returns {boolean} 命中工业区返回 true
     */
    inPlayerZone(x, y, pad = 0) {
      for (let i = 0; i < this.zones.length; i++) {
        const pts = this.zones[i].pts;
        if (!pts || pts.length < 3) continue;
        if (pointInPolygon(x, y, pts)) return true;
        if (pad > 0 && distToPolygonEdges(x, y, pts) < pad) return true;
      }
      return false;
    }

    /**
     * 查询点 (x, y) 附近最近的玩家工业大道切向与距离（供张量场自然对齐引导）。
     * @param {number} x - 世界 X
     * @param {number} y - 世界 Y
     * @returns {{dist: number, angle: number}|null} 最近工业大道信息或 null
     */
    nearestPlayerRoad(x, y) {
      if (!this.roads.length) return null;
      let bestDist = Infinity, bestAngle = 0;
      for (let i = 0; i < this.roads.length; i++) {
        const pts = this.roads[i].pts;
        for (let k = 0; k < pts.length - 1; k++) {
          const info = window.distToSegment(x, y, pts[k].x, pts[k].y, pts[k + 1].x, pts[k + 1].y);
          if (info.dist < bestDist) { bestDist = info.dist; bestAngle = info.angle; }
        }
      }
      return bestDist < Infinity ? { dist: bestDist, angle: bestAngle } : null;
    }

    /**
     * 提取所有玩家工业大道的外部接驳端点（供城市主干道自动对接连通）。
     * @returns {Array<{x: number, y: number, dx: number, dy: number}>} 接驳端口列表
     */
    getRoadPortals() {
      const portals = [];
      for (let i = 0; i < this.roads.length; i++) {
        const pts = this.roads[i].pts;
        if (pts.length < 2) continue;
        const a = pts[0], a1 = pts[1];
        const b = pts[pts.length - 1], b1 = pts[pts.length - 2];
        const la = Math.hypot(a.x - a1.x, a.y - a1.y) || 1;
        const lb = Math.hypot(b.x - b1.x, b.y - b1.y) || 1;
        // 优先把落在工业区外的端点，或向外延伸方向作为接驳口
        portals.push({ x: a.x, y: a.y, dx: (a.x - a1.x) / la, dy: (a.y - a1.y) / la, outside: !this.inPlayerZone(a.x, a.y, -2) });
        portals.push({ x: b.x, y: b.y, dx: (b.x - b1.x) / lb, dy: (b.y - b1.y) / lb, outside: !this.inPlayerZone(b.x, b.y, -2) });
      }
      return portals;
    }

    /**
     * 计算工业区多边形重心坐标（用于标注徽章）。
     * @param {Array<{x: number, y: number}>} pts - 多边形顶点
     * @returns {{x: number, y: number}} 重心坐标
     */
    getCentroid(pts) {
      if (!pts || !pts.length) return { x: 0, y: 0 };
      let sx = 0, sy = 0;
      for (let i = 0; i < pts.length; i++) { sx += pts[i].x; sy += pts[i].y; }
      return { x: sx / pts.length, y: sy / pts.length };
    }
  }

  window.PlayerZoneManager = PlayerZoneManager;
})();
