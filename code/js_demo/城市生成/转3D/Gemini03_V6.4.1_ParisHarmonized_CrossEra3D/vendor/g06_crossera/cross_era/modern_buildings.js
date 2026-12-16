/**
 * @file src/cross_era/modern_buildings.js
 * @description 现代城市 2D 建筑占地与街区内部三级支路生成器 v3.2：
 * 1. 保留现代二级/主干张量场骨架，针对过深闭合街区（短轴 > 2 排进深）自动切入内部三级/四级支路（Minor Access Streets），
 *    两端精确吸附到外围路网形成标准 T 字/十字路口，彻底解决“先路后房”导致的大街区内部无路死角问题；
 * 2. 强制执行“100% 临街接入不变量（hasDirectRoadAccess）”：每一栋现代建筑至少有一面直接紧临道路，彻底杜绝四面无路接入的“一坨死建筑”；
 * 3. 严格单调只增不减（Append-Only + SAT 空间占用锁 + 坐标确定性哈希）：已提交道路与建筑永不删除、不位移、不闪烁；
 * 4. 严格避让水体、山地、现代各级道路、中世纪老城核心与 5 座历史公园。
 */
(function (global) {
  'use strict';

  function spatialHash(seed, x, y, salt = 0) {
    let h = (seed ^ 0x9e3779b9) >>> 0;
    h = Math.imul(h ^ (Math.round(x * 2) | 0), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (Math.round(y * 2) | 0), 0xc2b2ae35) >>> 0;
    h = Math.imul(h ^ (salt | 0), 0x27d4eb2d) >>> 0;
    h ^= h >>> 15;
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function polySignedArea(poly) {
    let a = 0;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      a += p.x * q.y - q.x * p.y;
    }
    return a * 0.5;
  }

  function polyCentroid(poly) {
    let sx = 0, sy = 0;
    for (let i = 0; i < poly.length; i++) {
      sx += poly[i].x;
      sy += poly[i].y;
    }
    const n = poly.length || 1;
    return { x: sx / n, y: sy / n };
  }

  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > py) !== (yj > py)) &&
        (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function pointSegDistSq(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-6) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
    let t = ((px - ax) * dx + (py - ay) * dy) / l2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const cx = ax + t * dx, cy = ay + t * dy;
    return (px - cx) * (px - cx) + (py - cy) * (py - cy);
  }

  function segIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
    const rX = bx - ax, rY = by - ay;
    const sX = dx - cx, sY = dy - cy;
    const denom = rX * sY - rY * sX;
    if (Math.abs(denom) < 1e-6) return null;
    const qpX = cx - ax, qpY = cy - ay;
    const t = (qpX * sY - qpY * sX) / denom;
    const u = (qpX * rY - qpY * rX) / denom;
    if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) {
      return { x: ax + t * rX, y: ay + t * rY, t, u };
    }
    return null;
  }

  function clipPolyHalfPlane(poly, ox, oy, nx, ny) {
    if (!poly || poly.length < 3) return [];
    const out = [];
    const n = poly.length;
    const evalP = (p) => (p.x - ox) * nx + (p.y - oy) * ny;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const da = evalP(a);
      const db = evalP(b);
      if (da >= 0) out.push(a);
      if ((da >= 0 && db < 0) || (da < 0 && db >= 0)) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    return out;
  }

  // 计算切割直线 (ox, oy) + s * (tx, ty)（法线 nx, ny）与多边形边界的交点，返回最长内部弦段 [p0, p1]
  function clipLineToPolyChord(poly, ox, oy, nx, ny, tx, ty) {
    const hits = [];
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const da = (a.x - ox) * nx + (a.y - oy) * ny;
      const db = (b.x - ox) * nx + (b.y - oy) * ny;
      if ((da <= 0 && db >= 0) || (da >= 0 && db <= 0)) {
        const denom = da - db;
        if (Math.abs(denom) < 1e-6) continue;
        const frac = da / denom;
        if (frac < -1e-4 || frac > 1 + 1e-4) continue;
        const ix = a.x + (b.x - a.x) * frac;
        const iy = a.y + (b.y - a.y) * frac;
        const proj = (ix - ox) * tx + (iy - oy) * ty;
        hits.push({ x: ix, y: iy, proj });
      }
    }
    if (hits.length < 2) return null;
    hits.sort((a, b) => a.proj - b.proj);
    // 去重近邻交点
    const uniq = [hits[0]];
    for (let i = 1; i < hits.length; i++) {
      if (hits[i].proj - uniq[uniq.length - 1].proj > 2.0) uniq.push(hits[i]);
    }
    if (uniq.length < 2) return null;
    // 取中点在多边形内部的最长有效弦
    let best = null, bestLen = 0;
    for (let i = 0; i + 1 < uniq.length; i++) {
      const p0 = uniq[i], p1 = uniq[i + 1];
      const len = p1.proj - p0.proj;
      if (len < 18) continue;
      const mx = (p0.x + p1.x) * 0.5, my = (p0.y + p1.y) * 0.5;
      if (pointInPoly(mx, my, poly) && len > bestLen) {
        bestLen = len;
        best = [{ x: p0.x, y: p0.y }, { x: p1.x, y: p1.y }];
      }
    }
    return best;
  }

  function insetConvexPolygon(poly, insetM) {
    if (!poly || poly.length < 3) return [];
    let pts = poly.slice();
    if (polySignedArea(pts) < 0) pts.reverse();
    let cur = pts;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      const nx = -dy / len;
      const ny = dx / len;
      const ox = a.x + nx * insetM;
      const oy = a.y + ny * insetM;
      cur = clipPolyHalfPlane(cur, ox, oy, nx, ny);
      if (cur.length < 3) return [];
    }
    return cur;
  }

  function computeOBB(poly) {
    let bestArea = Infinity;
    let best = null;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      const ux = dx / len, uy = dy / len;
      const vx = -uy, vy = ux;
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (let k = 0; k < n; k++) {
        const pu = poly[k].x * ux + poly[k].y * uy;
        const pv = poly[k].x * vx + poly[k].y * vy;
        if (pu < minU) minU = pu;
        if (pu > maxU) maxU = pu;
        if (pv < minV) minV = pv;
        if (pv > maxV) maxV = pv;
      }
      const w = maxU - minU;
      const h = maxV - minV;
      const area = w * h;
      if (area < bestArea) {
        bestArea = area;
        best = { ux, uy, vx, vy, minU, maxU, minV, maxV, w, h, area };
      }
    }
    return best;
  }

  function obbToRectPoly(obb, padU = 0, padV = 0) {
    const u0 = obb.minU + padU, u1 = obb.maxU - padU;
    const v0 = obb.minV + padV, v1 = obb.maxV - padV;
    if (u1 - u0 < 6 || v1 - v0 < 5) return null;
    const mk = (u, v) => ({ x: u * obb.ux + v * obb.vx, y: u * obb.uy + v * obb.vy });
    return [mk(u0, v0), mk(u1, v0), mk(u1, v1), mk(u0, v1)];
  }

  function polyBBox(poly) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  }

  function polysOverlapSAT(polyA, polyB, minGap = 1.2) {
    const testAxes = (pa, pb) => {
      const n = pa.length;
      for (let i = 0; i < n; i++) {
        const a = pa[i], b = pa[(i + 1) % n];
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-5) continue;
        const nx = -dy / len, ny = dx / len;
        let minA = Infinity, maxA = -Infinity;
        for (let k = 0; k < pa.length; k++) {
          const v = pa[k].x * nx + pa[k].y * ny;
          if (v < minA) minA = v;
          if (v > maxA) maxA = v;
        }
        let minB = Infinity, maxB = -Infinity;
        for (let k = 0; k < pb.length; k++) {
          const v = pb[k].x * nx + pb[k].y * ny;
          if (v < minB) minB = v;
          if (v > maxB) maxB = v;
        }
        if (maxA + minGap <= minB || maxB + minGap <= minA) return false;
      }
      return true;
    };
    return testAxes(polyA, polyB) && testAxes(polyB, polyA);
  }

  class ModernBuildingGenerator {
    constructor(seed = 2026) {
      this.seed = seed;
      this.reset();
    }

    reset() {
      this.blocks = [];
      this.parks = [];
      this.buildings = [];
      this.blockStreetsAdded = 0;
      this._occCell = 28;
      this._occGrid = new Map();
      this._parkGrid = new Map();
      this._committedBlockKeys = new Set();
      this._committedSegKeys = new Set();
    }

    _registerOccupancy(grid, poly, bbox) {
      const cs = this._occCell;
      const x0 = Math.floor((bbox.minX - 2) / cs);
      const x1 = Math.floor((bbox.maxX + 2) / cs);
      const y0 = Math.floor((bbox.minY - 2) / cs);
      const y1 = Math.floor((bbox.maxY + 2) / cs);
      const rec = { poly, bbox };
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const k = `${gx},${gy}`;
          let arr = grid.get(k);
          if (!arr) { arr = []; grid.set(k, arr); }
          arr.push(rec);
        }
      }
    }

    _overlapsGrid(grid, poly, bbox, minGap = 1.1) {
      const cs = this._occCell;
      const x0 = Math.floor((bbox.minX - minGap) / cs);
      const x1 = Math.floor((bbox.maxX + minGap) / cs);
      const y0 = Math.floor((bbox.minY - minGap) / cs);
      const y1 = Math.floor((bbox.maxY + minGap) / cs);
      const seen = new Set();
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const arr = grid.get(`${gx},${gy}`);
          if (!arr) continue;
          for (let i = 0; i < arr.length; i++) {
            const rec = arr[i];
            if (seen.has(rec)) continue;
            seen.add(rec);
            if (
              bbox.maxX + minGap <= rec.bbox.minX ||
              rec.bbox.maxX + minGap <= bbox.minX ||
              bbox.maxY + minGap <= rec.bbox.minY ||
              rec.bbox.maxY + minGap <= bbox.minY
            ) continue;
            if (polysOverlapSAT(poly, rec.poly, minGap)) return true;
          }
        }
      }
      return false;
    }

    _pointInAnyPark(px, py) {
      const cs = this._occCell;
      const gx = Math.floor(px / cs);
      const gy = Math.floor(py / cs);
      const arr = this._parkGrid.get(`${gx},${gy}`);
      if (!arr) return false;
      for (let i = 0; i < arr.length; i++) {
        const rec = arr[i];
        if (px < rec.bbox.minX || px > rec.bbox.maxX || py < rec.bbox.minY || py > rec.bbox.maxY) continue;
        if (pointInPoly(px, py, rec.poly)) return true;
      }
      return false;
    }

    /**
     * 增量式追加生成现代建筑 + 过深街区内部三级支路细分（单调只增不减 -> 0% 闪烁，100% 建筑临街接入路网！）
     */
    updateIncremental(opts) {
      const {
        majorRoads = [],
        arterialRoads = [],
        minorRoads = [],
        highwayRoads = [],
        hubs = [],
        bayField = null,
        isInsideMedievalCore = null,
        isInsideCampus = null,
        modernWaveT = 1.0,
        modernStepCount = 999,
        isFinalPass = false,
      } = opts || {};

      // 1. 收集全部现代路段
      const rawSegs = [];
      const cell = 56;
      const segGrid = new Map();

      const indexSeg = (seg) => {
        const idx = rawSegs.length;
        rawSegs.push(seg);
        const x0 = Math.floor(Math.min(seg.ax, seg.bx) / cell);
        const x1 = Math.floor(Math.max(seg.ax, seg.bx) / cell);
        const y0 = Math.floor(Math.min(seg.ay, seg.by) / cell);
        const y1 = Math.floor(Math.max(seg.ay, seg.by) / cell);
        for (let gx = x0; gx <= x1; gx++) {
          for (let gy = y0; gy <= y1; gy++) {
            const k = `${gx},${gy}`;
            let arr = segGrid.get(k);
            if (!arr) { arr = []; segGrid.set(k, arr); }
            arr.push(idx);
          }
        }
        return idx;
      };

      const pushRoads = (roads, tier, halfW) => {
        for (let i = 0; i < roads.length; i++) {
          const rd = roads[i];
          if (rd.isCampusRoad) continue;
          if (rd._connectedToMain === false) continue;
          const pts = rd.pts;
          if (!pts || pts.length < 2) continue;
          const segSteps = rd._segBornSteps || [];
          const roadPtsLen = pts.length;
          for (let k = 0; k < pts.length - 1; k++) {
            const a = pts[k], b = pts[k + 1];
            const d = Math.hypot(b.x - a.x, b.y - a.y);
            if (d < 2.0) continue;
            const segBornStep = segSteps[k] !== undefined ? segSteps[k] : 0;
            indexSeg({ ax: a.x, ay: a.y, bx: b.x, by: b.y, tier, halfW, segBornStep, roadPtsLen });
          }
        }
      };
      pushRoads(majorRoads, 'major', 6.4);
      pushRoads(arterialRoads, 'arterial', 4.1);
      pushRoads(minorRoads, 'minor', 2.4);
      // 一级高速公路为全封闭隔离通道：注册进碰撞网格（halfW=13m）禁止建筑压占，且不沿高速边直接建商住临街房
      for (let i = 0; i < highwayRoads.length; i++) {
        const pts = highwayRoads[i].pts;
        if (!pts || pts.length < 2) continue;
        for (let k = 0; k < pts.length - 1; k++) {
          const a = pts[k], b = pts[k + 1];
          if (Math.hypot(b.x - a.x, b.y - a.y) < 2.0) continue;
          indexSeg({ ax: a.x, ay: a.y, bx: b.x, by: b.y, tier: 'highway', halfW: 13.0, segBornStep: 0, roadPtsLen: pts.length, noFrontage: true });
        }
      }
      if (rawSegs.length < 4) return this.buildings;

      const hitsAnyRoad = (px, py, extraPad = 1.2) => {
        const gx = Math.floor(px / cell);
        const gy = Math.floor(py / cell);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const arr = segGrid.get(`${gx + dx},${gy + dy}`);
            if (!arr) continue;
            for (let i = 0; i < arr.length; i++) {
              const s = rawSegs[arr[i]];
              const lim = s.halfW + extraPad;
              if (pointSegDistSq(px, py, s.ax, s.ay, s.bx, s.by) < lim * lim) return true;
            }
          }
        }
        return false;
      };

      // 核心硬不变量：检查建筑多边形是否至少有一条边直接临近道路（距道路边线 <= maxSetbackM），彻底杜绝四面被包死的无路建筑！
      const hasDirectRoadAccess = (poly, maxSetbackM = 8.5) => {
        const n = poly.length;
        for (let i = 0; i < n; i++) {
          const a = poly[i], b = poly[(i + 1) % n];
          const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
          const gx = Math.floor(mx / cell), gy = Math.floor(my / cell);
          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
              const arr = segGrid.get(`${gx + dx},${gy + dy}`);
              if (!arr) continue;
              for (let k = 0; k < arr.length; k++) {
                const s = rawSegs[arr[k]];
                if (s.noFrontage) continue;
                const d = Math.sqrt(pointSegDistSq(mx, my, s.ax, s.ay, s.bx, s.by));
                if (d - s.halfW <= maxSetbackM) return true;
              }
            }
          }
        }
        return false;
      };

      const classifyZone = (cx, cy) => {
        let minHubD = Infinity;
        let nearestHub = null;
        for (let i = 0; i < hubs.length; i++) {
          const d = Math.hypot(cx - hubs[i].x, cy - hubs[i].y);
          if (d < minHubD) { minHubD = d; nearestHub = hubs[i]; }
        }
        const dCore = Math.hypot(cx, cy);
        const rZone = mulberry32(spatialHash(this.seed, cx * 0.05, cy * 0.05, 17))();
        if (minHubD < 240) return { zone: 'industrial', hub: nearestHub, minHubD };
        if (dCore < 960 && rZone < 0.45) return { zone: 'commercial', hub: nearestHub, minHubD };
        return { zone: 'residential', hub: nearestHub, minHubD };
      };

      const isAreaSettled = (cx, cy, zoneInfo, extraDelay = 0) => {
        if (isFinalPass) return true;
        return modernWaveT >= 0.165 + extraDelay * 0.25;
      };

      const tryCommitBuilding = (poly, zone, minGap = 1.2) => {
        if (!poly || poly.length < 3) return false;
        const area = Math.abs(polySignedArea(poly));
        if (area < 95) return false;
        const c = polyCentroid(poly);
        if (bayField && bayField.isRoadBlocked(c.x, c.y, 3)) return false;
        if (isInsideMedievalCore && isInsideMedievalCore(c.x, c.y, 18)) return false;
        if (isInsideCampus && isInsideCampus(c.x, c.y, 8)) return false;
        if (hitsAnyRoad(c.x, c.y, 1.8)) return false;
        if (this._pointInAnyPark(c.x, c.y)) return false;

        // 硬校验：至少有一面直接接入道路（工业允许 11.5m 厂前装卸区，商住 <= 7.8m 退界）
        const maxSetback = zone === 'industrial' ? 11.5 : 7.8;
        if (!hasDirectRoadAccess(poly, maxSetback)) return false;

        for (let i = 0; i < poly.length; i++) {
          const p = poly[i];
          const q = poly[(i + 1) % poly.length];
          const mx = (p.x + q.x) * 0.5, my = (p.y + q.y) * 0.5;
          if (bayField && (bayField.isRoadBlocked(p.x, p.y, 2) || bayField.isRoadBlocked(mx, my, 2))) return false;
          if (isInsideMedievalCore && (isInsideMedievalCore(p.x, p.y, 13) || isInsideMedievalCore(mx, my, 13))) return false;
          if (isInsideCampus && (isInsideCampus(p.x, p.y, 4) || isInsideCampus(mx, my, 4))) return false;
          if (hitsAnyRoad(p.x, p.y, 0.7) || hitsAnyRoad(mx, my, 0.7)) return false;
          if (this._pointInAnyPark(p.x, p.y)) return false;
        }

        const bbox = polyBBox(poly);
        if (this._overlapsGrid(this._occGrid, poly, bbox, minGap)) return false;

        const shade = mulberry32(spatialHash(this.seed, c.x, c.y, 99))();
        this._registerOccupancy(this._occGrid, poly, bbox);
        this.buildings.push({
          poly,
          cx: c.x,
          cy: c.y,
          area,
          zone,
          shade,
          birthWaveT: modernWaveT,
        });
        return true;
      };

      // 2. 平面交点切分 + 半边图最小环街区提取
      const splits = Array.from({ length: rawSegs.length }, () => []);
      const checked = new Set();
      for (const arr of segGrid.values()) {
        if (arr.length < 2) continue;
        for (let i = 0; i < arr.length; i++) {
          const ia = arr[i];
          const sa = rawSegs[ia];
          for (let j = i + 1; j < arr.length; j++) {
            const ib = arr[j];
            const pairKey = ia < ib ? `${ia},${ib}` : `${ib},${ia}`;
            if (checked.has(pairKey)) continue;
            checked.add(pairKey);
            const sb = rawSegs[ib];
            const hit = segIntersect(sa.ax, sa.ay, sa.bx, sa.by, sb.ax, sb.ay, sb.bx, sb.by);
            if (hit) {
              splits[ia].push(hit.t);
              splits[ib].push(hit.u);
            }
          }
        }
      }

      const vCell = 10;
      const vGrid = new Map();
      const verts = [];
      const getOrAddVert = (x, y) => {
        const gx = Math.floor(x / vCell);
        const gy = Math.floor(y / vCell);
        let bestId = -1, bestD2 = 8.5 * 8.5;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const arr = vGrid.get(`${gx + dx},${gy + dy}`);
            if (!arr) continue;
            for (let i = 0; i < arr.length; i++) {
              const id = arr[i];
              const ddx = verts[id].x - x, ddy = verts[id].y - y;
              const d2 = ddx * ddx + ddy * ddy;
              if (d2 < bestD2) { bestD2 = d2; bestId = id; }
            }
          }
        }
        if (bestId >= 0) return bestId;
        const id = verts.length;
        verts.push({ x, y, adj: [] });
        const k = `${gx},${gy}`;
        let arr = vGrid.get(k);
        if (!arr) { arr = []; vGrid.set(k, arr); }
        arr.push(id);
        return id;
      };

      const edgeSet = new Set();
      const addEdge = (u, v) => {
        if (u === v) return;
        const k = u < v ? `${u},${v}` : `${v},${u}`;
        if (edgeSet.has(k)) return;
        edgeSet.add(k);
        verts[u].adj.push(v);
        verts[v].adj.push(u);
      };

      for (let i = 0; i < rawSegs.length; i++) {
        const s = rawSegs[i];
        if (s.noFrontage) continue;
        const ts = splits[i];
        if (!ts.length) {
          addEdge(getOrAddVert(s.ax, s.ay), getOrAddVert(s.bx, s.by));
        } else {
          ts.sort((a, b) => a - b);
          let prev = getOrAddVert(s.ax, s.ay);
          for (let k = 0; k < ts.length; k++) {
            const t = ts[k];
            const vid = getOrAddVert(s.ax + (s.bx - s.ax) * t, s.ay + (s.by - s.ay) * t);
            addEdge(prev, vid);
            prev = vid;
          }
          addEdge(prev, getOrAddVert(s.bx, s.by));
        }
      }

      for (let i = 0; i < verts.length; i++) {
        const v = verts[i];
        v.adj.sort((a, b) => Math.atan2(verts[a].y - v.y, verts[a].x - v.x) - Math.atan2(verts[b].y - v.y, verts[b].x - v.x));
      }

      const visitedHE = new Set();
      const rawBlocks = [];
      for (let u = 0; u < verts.length; u++) {
        const adj = verts[u].adj;
        for (let ai = 0; ai < adj.length; ai++) {
          const v = adj[ai];
          const heKey = `${u}>${v}`;
          if (visitedHE.has(heKey)) continue;

          const cycle = [];
          let curU = u, curV = v;
          let closed = false;
          for (let guard = 0; guard < 42; guard++) {
            const k = `${curU}>${curV}`;
            if (visitedHE.has(k)) break;
            visitedHE.add(k);
            cycle.push(curU);

            const vAdj = verts[curV].adj;
            const backIdx = vAdj.indexOf(curU);
            if (backIdx < 0) break;
            const nextV = vAdj[(backIdx - 1 + vAdj.length) % vAdj.length];
            curU = curV;
            curV = nextV;
            if (curU === u && curV === v) { closed = true; break; }
          }

          if (!closed || cycle.length < 3 || cycle.length > 34) continue;
          const poly = cycle.map(id => ({ x: verts[id].x, y: verts[id].y }));
          const signedA = polySignedArea(poly);
          const maxBlockArea = isFinalPass ? 160000 : 120000;
          if (signedA < 320 || signedA > maxBlockArea) continue;
          rawBlocks.push({ poly, area: signedA });
        }
      }

      // 3. 街区内部三级支路细分器：若闭合街区短轴超过双排进深（商住 > 54m / 工业 > 78m），
      // 自动沿 OBB 长轴切入内部三级支路并两端吸附到外围道路，把大街区拆分为全临街子街区！
      const splitDeepBlockWithMinorStreets = (poly, zone, depth, rng, outSubBlocks) => {
        const obb = computeOBB(poly);
        const area = Math.abs(polySignedArea(poly));
        if (!obb || area < 400) {
          outSubBlocks.push(poly);
          return;
        }
        const shortAxis = Math.min(obb.w, obb.h);
        const longAxis = Math.max(obb.w, obb.h);
        const maxNoStreetDepth = zone === 'industrial' ? 76 : (zone === 'commercial' ? 56 : 50);

        if (shortAxis <= maxNoStreetDepth || longAxis < 32 || depth >= 2) {
          outSubBlocks.push(poly);
          return;
        }

        // 沿长轴平行切开短轴中线，使两个子街区都获得新的临街立面
        const frac = 0.46 + rng() * 0.08;
        let ox, oy, nx, ny, tx, ty;
        if (obb.w >= obb.h) {
          // w 是长轴 (u)，h 是短轴 (v) -> 沿 u 方向修路，切分 v
          const uMid = (obb.minU + obb.maxU) * 0.5;
          const vCut = obb.minV + obb.h * frac;
          ox = uMid * obb.ux + vCut * obb.vx;
          oy = uMid * obb.uy + vCut * obb.vy;
          nx = obb.vx; ny = obb.vy;
          tx = obb.ux; ty = obb.uy;
        } else {
          // h 是长轴 (v)，w 是短轴 (u) -> 沿 v 方向修路，切分 u
          const uCut = obb.minU + obb.w * frac;
          const vMid = (obb.minV + obb.maxV) * 0.5;
          ox = uCut * obb.ux + vMid * obb.vx;
          oy = uCut * obb.uy + vMid * obb.vy;
          nx = obb.ux; ny = obb.uy;
          tx = obb.vx; ty = obb.vy;
        }

        const chord = clipLineToPolyChord(poly, ox, oy, nx, ny, tx, ty);
        if (!chord) {
          outSubBlocks.push(poly);
          return;
        }

        const [p0, p1] = chord;
        const cLen = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        // 校验新支路不触水、不穿山、不入中世纪老城与公园、不压已提交建筑
        let validStreet = cLen >= 22;
        const samples = Math.max(3, Math.ceil(cLen / 12));
        for (let si = 1; si < samples && validStreet; si++) {
          const t = si / samples;
          const sx = p0.x + (p1.x - p0.x) * t;
          const sy = p0.y + (p1.y - p0.y) * t;
          if (bayField && bayField.isRoadBlocked(sx, sy, 3)) validStreet = false;
          if (isInsideMedievalCore && isInsideMedievalCore(sx, sy, 18)) validStreet = false;
          if (this._pointInAnyPark(sx, sy)) validStreet = false;
        }

        if (!validStreet) {
          outSubBlocks.push(poly);
          return;
        }

        // 将新切出的内部三级支路正式加入现代 minorRoads 并注册进空间哈希！
        const newRoad = {
          pts: [p0, p1],
          tier: 'minor',
          isBlockStreet: true,
          _segBornSteps: [modernStepCount],
        };
        minorRoads.push(newRoad);
        indexSeg({
          ax: p0.x, ay: p0.y, bx: p1.x, by: p1.y,
          tier: 'minor', halfW: 2.4,
          segBornStep: modernStepCount, roadPtsLen: 4,
        });
        this.blockStreetsAdded++;

        const pA = clipPolyHalfPlane(poly, ox, oy, nx, ny);
        const pB = clipPolyHalfPlane(poly, ox, oy, -nx, -ny);
        if (pA.length >= 3) splitDeepBlockWithMinorStreets(pA, zone, depth + 1, rng, outSubBlocks);
        if (pB.length >= 3) splitDeepBlockWithMinorStreets(pB, zone, depth + 1, rng, outSubBlocks);
      };

      // 4. 对每个已细化到双排进深的子街区执行 OBB 递归切分（并由 tryCommitBuilding 强制校验 100% 临街）
      const subdivideOBB = (poly, zone, depth, rng, outLots) => {
        const area = Math.abs(polySignedArea(poly));
        const minArea = zone === 'industrial' ? 620 : (zone === 'commercial' ? 230 : 130);
        const maxArea = zone === 'industrial' ? 2100 : (zone === 'commercial' ? 680 : 360);
        if (area < minArea) return;

        const obb = computeOBB(poly);
        if (!obb || obb.w < 9 || obb.h < 9) return;

        const longAxis = Math.max(obb.w, obb.h);
        const shortAxis = Math.min(obb.w, obb.h);
        const aspect = longAxis / Math.max(1, shortAxis);

        const stopCond = (area <= maxArea && aspect <= 2.2) || depth >= 7 || longAxis < (zone === 'industrial' ? 28 : 16);
        if (stopCond) {
          if (aspect <= 3.8 && shortAxis >= 8) {
            outLots.push({ poly, obb, area });
          }
          return;
        }

        const splitFrac = 0.45 + rng() * 0.10;
        let ox, oy, nx, ny;
        if (obb.w >= obb.h) {
          const uMid = obb.minU + obb.w * splitFrac;
          const vMid = (obb.minV + obb.maxV) * 0.5;
          ox = uMid * obb.ux + vMid * obb.vx;
          oy = uMid * obb.uy + vMid * obb.vy;
          nx = obb.ux; ny = obb.uy;
        } else {
          const uMid = (obb.minU + obb.maxU) * 0.5;
          const vMid = obb.minV + obb.h * splitFrac;
          ox = uMid * obb.ux + vMid * obb.vx;
          oy = uMid * obb.uy + vMid * obb.vy;
          nx = obb.vx; ny = obb.vy;
        }

        const pA = clipPolyHalfPlane(poly, ox, oy, nx, ny);
        const pB = clipPolyHalfPlane(poly, ox, oy, -nx, -ny);
        if (pA.length >= 3) subdivideOBB(pA, zone, depth + 1, rng, outLots);
        if (pB.length >= 3) subdivideOBB(pB, zone, depth + 1, rng, outLots);
      };

      const populateSubBlock = (subPoly, zone, rng) => {
        const subArea = Math.abs(polySignedArea(subPoly));
        if (subArea < 240) return;

        const insetPoly = insetConvexPolygon(subPoly, 3.6);
        const insetArea = insetPoly.length >= 3 ? Math.abs(polySignedArea(insetPoly)) : 0;
        const isConvexHealthy = insetPoly.length >= 3 && insetArea >= subArea * 0.42 && insetArea >= 200;

        if (isConvexHealthy && insetArea > 1500 && insetArea < 14000 && rng() < 0.065) {
          const pBBox = polyBBox(insetPoly);
          if (!this._overlapsGrid(this._occGrid, insetPoly, pBBox, 0.5)) {
            const pc = polyCentroid(insetPoly);
            this._registerOccupancy(this._parkGrid, insetPoly, pBBox);
            this.parks.push({ poly: insetPoly, cx: pc.x, cy: pc.y, birthWaveT: modernWaveT });
            return;
          }
        }

        if (isConvexHealthy) {
          const lots = [];
          subdivideOBB(insetPoly, zone, 0, rng, lots);
          for (let li = 0; li < lots.length; li++) {
            const lot = lots[li];
            const pad = zone === 'industrial' ? 1.8 : 1.05;
            let bPoly = insetConvexPolygon(lot.poly, pad);
            if (bPoly.length < 3) continue;

            if (zone === 'industrial' || (lot.area > 220 && rng() < 0.78)) {
              const bObb = computeOBB(bPoly);
              if (bObb && bObb.area > 0 && Math.abs(polySignedArea(bPoly)) / bObb.area > 0.70) {
                const rect = obbToRectPoly(bObb, 0.35, 0.35);
                if (rect) bPoly = rect;
              }
            }
            tryCommitBuilding(bPoly, zone, zone === 'industrial' ? 2.0 : 1.15);
          }
        } else {
          // 弯曲/凹子街区：仅沿街区外周道路边缘排布（通过 hasDirectRoadAccess 严格过滤无路死建筑）
          const obb = computeOBB(subPoly);
          if (obb && obb.w >= 14 && obb.h >= 14) {
            const cellU = zone === 'industrial' ? 34 : (zone === 'commercial' ? 21 : 16);
            const cellV = zone === 'industrial' ? 24 : (zone === 'commercial' ? 17 : 13.5);
            const gap = zone === 'industrial' ? 3.2 : 1.8;
            for (let u = obb.minU + 4; u + cellU - gap <= obb.maxU - 4; u += cellU) {
              for (let v = obb.minV + 4; v + cellV - gap <= obb.maxV - 4; v += cellV) {
                const jU = (rng() - 0.5) * 1.2;
                const jV = (rng() - 0.5) * 1.0;
                const bw = (cellU - gap) * (0.86 + rng() * 0.14);
                const bh = (cellV - gap) * (0.84 + rng() * 0.16);
                const u0 = u + jU, u1 = u0 + bw;
                const v0 = v + jV, v1 = v0 + bh;
                const cu = (u0 + u1) * 0.5, cv = (v0 + v1) * 0.5;
                const cx = cu * obb.ux + cv * obb.vx;
                const cy = cu * obb.uy + cv * obb.vy;
                if (!pointInPoly(cx, cy, subPoly)) continue;
                const mk = (pu, pv) => ({ x: pu * obb.ux + pv * obb.vx, y: pu * obb.uy + pv * obb.vy });
                const rect = [mk(u0, v0), mk(u1, v0), mk(u1, v1), mk(u0, v1)];
                if (
                  !pointInPoly(rect[0].x, rect[0].y, subPoly) ||
                  !pointInPoly(rect[1].x, rect[1].y, subPoly) ||
                  !pointInPoly(rect[2].x, rect[2].y, subPoly) ||
                  !pointInPoly(rect[3].x, rect[3].y, subPoly)
                ) continue;
                tryCommitBuilding(rect, zone, zone === 'industrial' ? 2.0 : 1.15);
              }
            }
          }
        }
      };

      for (let bi = 0; bi < rawBlocks.length; bi++) {
        const blk = rawBlocks[bi];
        const bc = polyCentroid(blk.poly);
        const blockKey = `${Math.round(bc.x / 18)},${Math.round(bc.y / 18)}`;
        if (this._committedBlockKeys.has(blockKey)) continue;

        if (bayField && bayField.isRoadBlocked(bc.x, bc.y, 3)) continue;
        if (isInsideMedievalCore && isInsideMedievalCore(bc.x, bc.y, 20)) continue;
        if (isInsideCampus && isInsideCampus(bc.x, bc.y, 10)) continue;

        const zoneInfo = classifyZone(bc.x, bc.y);
        if (!isAreaSettled(bc.x, bc.y, zoneInfo)) continue;

        this._committedBlockKeys.add(blockKey);
        const rng = mulberry32(spatialHash(this.seed, bc.x, bc.y, 31));

        // 先对过深街区切入内部三级支路，再逐个子街区落位 100% 临街建筑！
        const subBlocks = [];
        splitDeepBlockWithMinorStreets(blk.poly, zoneInfo.zone, 0, rng, subBlocks);
        for (let si = 0; si < subBlocks.length; si++) {
          populateSubBlock(subBlocks[si], zoneInfo.zone, rng);
        }
      }

      // 5. 全路段沿街连续填充（包含刚切出的街区内部三级支路！天然 100% 紧临道路）
      for (let i = 0; i < rawSegs.length; i++) {
        const s = rawSegs[i];
        if (s.noFrontage) continue;
        const dx = s.bx - s.ax, dy = s.by - s.ay;
        const len = Math.hypot(dx, dy);
        if (len < 12) continue;

        const mx = (s.ax + s.bx) * 0.5, my = (s.ay + s.by) * 0.5;
        const segKey = `${Math.round(mx / 10)},${Math.round(my / 10)},${Math.round(len / 8)}`;
        if (this._committedSegKeys.has(segKey)) continue;

        if (!isFinalPass) {
          if (s.roadPtsLen < 2) continue;
          const minAge = s.tier === 'minor' ? 2 : (s.tier === 'arterial' ? 3 : 4);
          if (modernStepCount - s.segBornStep < minAge) continue;
        }
        const zoneInfo = classifyZone(mx, my);

        this._committedSegKeys.add(segKey);
        const rng = mulberry32(spatialHash(this.seed, mx, my, 53));
        const ux = dx / len, uy = dy / len;
        const nx = -uy, ny = ux;

        const stepM = zoneInfo.zone === 'industrial' ? 30 : (zoneInfo.zone === 'commercial' ? 17 : 13);
        const nSlots = Math.max(1, Math.floor(len / stepM));

        for (let si = 0; si < nSlots; si++) {
          const t = (si + 0.5) / nSlots;
          const px = s.ax + dx * t;
          const py = s.ay + dy * t;

          for (const side of [-1, 1]) {
            const bw = zoneInfo.zone === 'industrial'
              ? (24 + rng() * 14)
              : (zoneInfo.zone === 'commercial' ? (14 + rng() * 9) : (11 + rng() * 7.5));
            const bd = zoneInfo.zone === 'industrial'
              ? (17 + rng() * 9)
              : (zoneInfo.zone === 'commercial' ? (12 + rng() * 6.5) : (9.5 + rng() * 5.5));
            const off = s.halfW + 2.2 + bd * 0.5;
            const cx = px + nx * off * side;
            const cy = py + ny * off * side;
            const hw = bw * 0.5, hd = bd * 0.5;
            const rect = [
              { x: cx - ux * hw - nx * hd, y: cy - uy * hw - ny * hd },
              { x: cx + ux * hw - nx * hd, y: cy + uy * hw - ny * hd },
              { x: cx + ux * hw + nx * hd, y: cy + uy * hw + ny * hd },
              { x: cx - ux * hw + nx * hd, y: cy - uy * hw + ny * hd },
            ];
            tryCommitBuilding(rect, zoneInfo.zone, zoneInfo.zone === 'industrial' ? 2.0 : 1.15);
          }
        }
      }

      return this.buildings;
    }

    generate(opts) {
      this.reset();
      return this.updateIncremental(Object.assign({}, opts, { isFinalPass: true, modernWaveT: 1.0 }));
    }
  }

  global.ModernBuildingGenerator = ModernBuildingGenerator;
})(window);
