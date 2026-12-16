/**
 * @file core/spatial_hash.js
 * @description 通用 2D 均匀网格空间哈希（SpatialHash），用于 O(1) 均摊复杂度的道路、建筑与树木近邻碰撞检测。
 * 从 city_growth.js 解耦抽离，供城市生长、建筑退线、森林避让与未来 RoadGraph 节点焊接共用。
 * @version 4.5.0
 */
(function () {
  /**
   * 2D 空间哈希碰撞查询网格。
   * 将平面按固定步长 cellSize 划分为单元格，每个圆形图元注册到其外接包围盒覆盖的所有单元格中。
   *
   * @class FastSpatialHash
   * @property {number} cs - 单个哈希网格单元格的边长（世界单位，米）
   * @property {Map<string, Array<{x: number, y: number, r: number}>>} cells - 网格键 "gx,gy" 到圆心与半径对象数组的映射
   */
  class FastSpatialHash {
    /**
     * 构造空间哈希实例。
     * @param {number} [cellSize=36] - 哈希单元格尺寸（建议与典型检测半径同量级）
     */
    constructor(cellSize = 36) {
      /** @type {number} */
      this.cs = cellSize;
      /** @type {Map<string, Array<{x: number, y: number, r: number}>>} */
      this.cells = new Map();
    }

    /**
     * 向空间哈希网格插入一个圆形占位体（例如道路采样点或建筑外接圆）。
     * @param {number} x - 圆心世界 X 坐标
     * @param {number} y - 圆心世界 Y 坐标
     * @param {number} r - 占位半径
     * @returns {void}
     */
    add(x, y, r) {
      const x0 = Math.floor((x - r) / this.cs);
      const x1 = Math.floor((x + r) / this.cs);
      const y0 = Math.floor((y - r) / this.cs);
      const y1 = Math.floor((y + r) / this.cs);
      const item = { x, y, r };
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const k = `${gx},${gy}`;
          let a = this.cells.get(k);
          if (!a) {
            a = [];
            this.cells.set(k, a);
          }
          a.push(item);
        }
      }
    }

    /**
     * 检测给定圆 (x, y, r) 是否与网格中任意已注册占位体发生相交碰撞。
     * @param {number} x - 待检测圆心世界 X 坐标
     * @param {number} y - 待检测圆心世界 Y 坐标
     * @param {number} r - 待检测半径
     * @returns {boolean} 若存在任意重叠返回 true，否则返回 false
     */
    hits(x, y, r) {
      const x0 = Math.floor((x - r) / this.cs);
      const x1 = Math.floor((x + r) / this.cs);
      const y0 = Math.floor((y - r) / this.cs);
      const y1 = Math.floor((y + r) / this.cs);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const a = this.cells.get(`${gx},${gy}`);
          if (!a) continue;
          for (let i = 0; i < a.length; i++) {
            const p = a[i];
            const d = r + p.r;
            const dx = x - p.x;
            const dy = y - p.y;
            if (dx * dx + dy * dy < d * d) return true;
          }
        }
      }
      return false;
    }

    /**
     * 清空空间哈希网格中的所有数据。
     * @returns {void}
     */
    clear() {
      this.cells.clear();
    }
  }

  /**
   * 根据中心点、旋转角与长宽生成定向矩形的 4 个世界坐标顶点。
   * @param {number} cx - 矩形中心 X 坐标
   * @param {number} cy - 矩形中心 Y 坐标
   * @param {number} angle - 朝向弧度角（绕 Z 轴逆时针）
   * @param {number} w - 沿主轴方向长度
   * @param {number} d - 沿副轴方向宽度
   * @returns {Array<{x: number, y: number}>} 按顺/逆时针顺序排列的 4 个角点数组
   */
  function makeOrientedRect(cx, cy, angle, w, d) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const hw = w * 0.5;
    const hd = d * 0.5;
    return [
      { x: cx + (-hw) * c - (-hd) * s, y: cy + (-hw) * s + (-hd) * c },
      { x: cx + hw * c - (-hd) * s, y: cy + hw * s + (-hd) * c },
      { x: cx + hw * c - hd * s, y: cy + hw * s + hd * c },
      { x: cx + (-hw) * c - hd * s, y: cy + (-hw) * s + hd * c },
    ];
  }

  window.FastSpatialHash = FastSpatialHash;
  window.makeOrientedRect = makeOrientedRect;
})();
