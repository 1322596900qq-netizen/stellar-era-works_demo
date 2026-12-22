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

  function safeInsetPolygon(poly, insetM) {
    if (!poly || poly.length < 3) return [];
    const origArea = Math.abs(polySignedArea(poly));
    const conv = insetConvexPolygon(poly, insetM);
    if (conv.length >= 3 && Math.abs(polySignedArea(conv)) >= origArea * 0.32) {
      return conv;
    }
    // Mitered inward offset fallback for gently concave / curved tensor-field blocks
    let pts = poly.slice();
    if (polySignedArea(pts) < 0) pts.reverse();
    const n = pts.length;
    const out = [];
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];
      const dx1 = curr.x - prev.x, dy1 = curr.y - prev.y;
      const l1 = Math.hypot(dx1, dy1) || 1;
      const nx1 = -dy1 / l1, ny1 = dx1 / l1;
      const dx2 = next.x - curr.x, dy2 = next.y - curr.y;
      const l2 = Math.hypot(dx2, dy2) || 1;
      const nx2 = -dy2 / l2, ny2 = dx2 / l2;
      let bx = nx1 + nx2, by = ny1 + ny2;
      const bl = Math.hypot(bx, by);
      if (bl < 1e-4) {
        out.push({ x: curr.x + nx1 * insetM, y: curr.y + ny1 * insetM });
      } else {
        bx /= bl; by /= bl;
        const cosHalf = Math.max(0.45, bx * nx1 + by * ny1);
        const dist = Math.min(insetM * 2.1, insetM / cosHalf);
        out.push({ x: curr.x + bx * dist, y: curr.y + by * dist });
      }
    }
    if (out.length >= 3 && Math.abs(polySignedArea(out)) >= 120) return out;
    return conv;
  }

  function safeInsetPolygonPerEdge(poly, edgeInsets) {
    if (!poly || poly.length < 3) return [];
    let pts = poly.slice();
    let ins = edgeInsets.slice();
    if (polySignedArea(pts) < 0) {
      pts.reverse();
      ins.reverse();
      // Re-align edge i -> (i+1) after reversing vertex list
      if (ins.length > 1) ins.push(ins.shift());
    }
    const origArea = Math.abs(polySignedArea(pts));
    const n = pts.length;
    let conv = pts;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      const nx = -dy / len, ny = dx / len;
      const dM = ins[i] || 4.3;
      conv = clipPolyHalfPlane(conv, a.x + nx * dM, a.y + ny * dM, nx, ny);
      if (conv.length < 3) { conv = []; break; }
    }
    if (conv.length >= 3 && Math.abs(polySignedArea(conv)) >= origArea * 0.24) {
      return conv;
    }
    // Mitered inward offset fallback with per-edge distances for concave/curved blocks
    const out = [];
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];
      const d1 = ins[(i - 1 + n) % n] || 4.3;
      const d2 = ins[i] || 4.3;
      const dx1 = curr.x - prev.x, dy1 = curr.y - prev.y;
      const l1 = Math.hypot(dx1, dy1) || 1;
      const nx1 = -dy1 / l1, ny1 = dx1 / l1;
      const dx2 = next.x - curr.x, dy2 = next.y - curr.y;
      const l2 = Math.hypot(dx2, dy2) || 1;
      const nx2 = -dy2 / l2, ny2 = dx2 / l2;
      const det = nx1 * ny2 - ny1 * nx2;
      if (Math.abs(det) < 0.12) {
        const dAvg = (d1 + d2) * 0.5;
        out.push({ x: curr.x + nx1 * dAvg, y: curr.y + ny1 * dAvg });
      } else {
        // Intersection of the two offset lines: (p - curr)·n1 = d1, (p - curr)·n2 = d2
        const ox = (d1 * ny2 - d2 * ny1) / det;
        const oy = (nx1 * d2 - nx2 * d1) / det;
        const dist = Math.hypot(ox, oy);
        const maxD = Math.max(d1, d2) * 2.1;
        const scale = dist > maxD ? (maxD / dist) : 1.0;
        out.push({ x: curr.x + ox * scale, y: curr.y + oy * scale });
      }
    }
    if (out.length >= 3 && Math.abs(polySignedArea(out)) >= 110) return out;
    return conv;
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
    constructor(seed = 2026, opts = {}) {
      this.seed = seed;
      this.cbdConfig = {
        primaryCount: Math.max(0, opts.primaryCount !== undefined ? opts.primaryCount : 1),
        secondaryCount: Math.max(0, opts.secondaryCount !== undefined ? opts.secondaryCount : 2),
        primaryQuotaShare: opts.primaryQuotaShare !== undefined ? opts.primaryQuotaShare : 0.58,
        totalCbdShareCap: opts.totalCbdShareCap !== undefined ? opts.totalCbdShareCap : 0.16,
        totalCoreShareCap: opts.totalCoreShareCap !== undefined ? opts.totalCoreShareCap : 0.20,
      };
      this.reset();
    }

    reset() {
      this.blocks = [];
      this.parks = [];
      this.plazas = [];
      this.buildings = [];
      this.cbdCenters = [];
      this._cbdBldgCount = 0;
      this._cbdCountsByCore = new Map();
      this.blockStreetsAdded = 0;
      this._occCell = 28;
      this._occGrid = new Map();
      this._parkGrid = new Map();
      this._committedBlockKeys = new Set();
      this._committedSegKeys = new Set();
    }

    isPointInBuilding(wx, wy, pad = 1.5) {
      if (!this._occGrid || this._occGrid.size === 0) return false;
      const cs = this._occCell || 32;
      const gx0 = Math.floor((wx - pad) / cs), gx1 = Math.floor((wx + pad) / cs);
      const gy0 = Math.floor((wy - pad) / cs), gy1 = Math.floor((wy + pad) / cs);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gy = gy0; gy <= gy1; gy++) {
          const arr = this._occGrid.get(`${gx},${gy}`);
          if (!arr) continue;
          for (let i = 0; i < arr.length; i++) {
            const o = arr[i];
            if (wx < o.bbox.minX - pad || wx > o.bbox.maxX + pad || wy < o.bbox.minY - pad || wy > o.bbox.maxY + pad) continue;
            if (pointInPoly(wx, wy, o.poly)) return true;
            if (pad > 0) {
              const p = o.poly;
              for (let k = 0; k < p.length; k++) {
                const a = p[k], b = p[(k + 1) % p.length];
                const abx = b.x - a.x, aby = b.y - a.y;
                const abLen2 = abx * abx + aby * aby;
                const t = abLen2 > 1e-6 ? Math.max(0, Math.min(1, ((wx - a.x) * abx + (wy - a.y) * aby) / abLen2)) : 0;
                const ddx = wx - (a.x + abx * t), ddy = wy - (a.y + aby * t);
                if (ddx * ddx + ddy * ddy <= pad * pad) return true;
              }
            }
          }
        }
      }
      return false;
    }

    /**
     * 多核成片商务区选址（1 主 CBD 核心 + 1~2 次级商务副中心，类似拉德芳斯 / 伦敦金融城+金丝雀码头）：
     * - 避开中世纪老城、水体、山地与工业枢纽；
     * - 选址在开阔可建平原，并附带低频平滑有机边界参数，彻底取代每 20m 白噪声撒胡椒面。
     */
    _ensureCbdCenters(hubs, bayField, opts = {}) {
      if (this.cbdCenters && this.cbdCenters.length > 0) return this.cbdCenters;
      const primaryCount = Math.max(0, opts.primaryCount !== undefined ? opts.primaryCount : (this.cbdConfig ? this.cbdConfig.primaryCount : 1));
      const secondaryCount = Math.max(0, opts.secondaryCount !== undefined ? opts.secondaryCount : (this.cbdConfig ? this.cbdConfig.secondaryCount : 2));
      const rng = mulberry32(this.seed * 7919 + 41);
      const centers = [];

      const opennessScore = (x, y, checkR) => {
        if (bayField && bayField.isRoadBlocked(x, y, 48)) return -1;
        let ok = 0;
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const sx = x + Math.cos(a) * checkR;
          const sy = y + Math.sin(a) * checkR;
          if (!bayField || !bayField.isRoadBlocked(sx, sy, 22)) ok++;
        }
        return ok;
      };

      const minDistToHubs = (x, y) => {
        let best = Infinity;
        for (let i = 0; i < hubs.length; i++) {
          const d = Math.hypot(x - hubs[i].x, y - hubs[i].y);
          if (d < best) best = d;
        }
        return best;
      };

      const baseAng = rng() * Math.PI * 2;

      // 1. 主 CBD 核心（参数化 primaryCount，默认 1 座；r = 740~1020m，半径 ~360m，高开阔度、远离工业区）
      for (let pi = 0; pi < primaryCount; pi++) {
        let bestPrimary = null;
        let bestPScore = -Infinity;
        for (let ai = 0; ai < 36; ai++) {
          const ang = baseAng + pi * 2.6 + (ai / 36) * Math.PI * 2;
          for (const r of [820, 920, 740, 1020]) {
            const x = Math.cos(ang) * r;
            const y = Math.sin(ang) * r;
            const open = opennessScore(x, y, 190);
            if (open < 6) continue;
            const hubD = minDistToHubs(x, y);
            if (hubD < 400) continue;
            let tooClose = false;
            for (const c of centers) {
              if (Math.hypot(x - c.x, y - c.y) < 920) { tooClose = true; break; }
            }
            if (tooClose) continue;
            const score = open * 25 + Math.min(hubD, 900) * 0.12 - Math.abs(r - 860) * 0.08 + rng() * 6;
            if (score > bestPScore) {
              bestPScore = score;
              bestPrimary = {
                id: pi === 0 ? 'cbd_primary' : `cbd_primary_${pi + 1}`,
                tier: 'primary',
                label: pi === 0 ? '主CBD商务核' : `主CBD商务核#${pi + 1}`,
                x: Math.round(x),
                y: Math.round(y),
                radius: 360,
                p1: rng() * Math.PI * 2,
                p2: rng() * Math.PI * 2,
              };
            }
          }
        }
        if (bestPrimary) centers.push(bestPrimary);
      }

      // 2. 次级商务副中心（参数化 secondaryCount，默认 2 座；r = 1060~1480m，半径 ~245m，与已有中心间隔 >= 920m）
      for (let si = 0; si < secondaryCount; si++) {
        let bestSub = null;
        let bestSScore = -Infinity;
        for (let ai = 0; ai < 36; ai++) {
          const ang = baseAng + 2.1 + si * 2.1 + (ai / 36) * Math.PI * 2;
          for (const r of [1180, 1340, 1060, 1480]) {
            const x = Math.cos(ang) * r;
            const y = Math.sin(ang) * r;
            const open = opennessScore(x, y, 150);
            if (open < 5) continue;
            const hubD = minDistToHubs(x, y);
            if (hubD < 360) continue;
            let tooClose = false;
            for (const c of centers) {
              if (Math.hypot(x - c.x, y - c.y) < 920) { tooClose = true; break; }
            }
            if (tooClose) continue;
            const score = open * 22 + Math.min(hubD, 850) * 0.10 - Math.abs(r - 1240) * 0.06 + rng() * 6;
            if (score > bestSScore) {
              bestSScore = score;
              bestSub = {
                id: `cbd_sub_${si + 1}`,
                tier: 'secondary',
                label: `副CBD中心#${si + 1}`,
                x: Math.round(x),
                y: Math.round(y),
                radius: 245,
                p1: rng() * Math.PI * 2,
                p2: rng() * Math.PI * 2,
              };
            }
          }
        }
        if (bestSub) centers.push(bestSub);
      }

      // 3. 按主/副核加权分配独立配额权重（默认主核 58%，副核均分 42%），防止先被生长波命中的核心吃光全局配额
      const pActual = centers.filter(c => c.tier === 'primary').length;
      const sActual = centers.filter(c => c.tier === 'secondary').length;
      const pShare = (pActual > 0 && sActual > 0)
        ? (this.cbdConfig ? this.cbdConfig.primaryQuotaShare : 0.58)
        : (pActual > 0 ? 1.0 : 0.0);
      const sShare = 1.0 - pShare;
      for (const c of centers) {
        const w = c.tier === 'primary' ? (pShare / Math.max(1, pActual)) : (sShare / Math.max(1, sActual));
        c.quotaWeight = Number(w.toFixed(4));
      }

      this.cbdCenters = centers;
      return centers;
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

    _roadStripHitsOccupancy(p0, p1, halfW = 2.8) {
      const dx = p1.x - p0.x, dy = p1.y - p0.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-3) return false;
      const ux = dx / len, uy = dy / len;
      const nx = -uy * halfW, ny = ux * halfW;
      // Trim 1.5m from endpoints so T-junctions at the outer street don't false-trigger on opposite-side buildings
      const trim = Math.min(1.5, len * 0.15);
      const ax = p0.x + ux * trim, ay = p0.y + uy * trim;
      const bx = p1.x - ux * trim, by = p1.y - uy * trim;
      const stripPoly = [
        { x: ax - nx, y: ay - ny },
        { x: bx - nx, y: by - ny },
        { x: bx + nx, y: by + ny },
        { x: ax + nx, y: ay + ny },
      ];
      const bbox = polyBBox(stripPoly);
      return this._overlapsGrid(this._occGrid, stripPoly, bbox, 0.3);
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
        medRoads = [],
        medBuildings = [],
        medBlocks = [],
        hubs = [],
        bayField = null,
        isInsideMedievalCore = null,
        isInsideCampus = null,
        modernWaveT = 1.0,
        modernStepCount = 999,
        isFinalPass = false,
      } = opts || {};

      if (!this._medOccCount) this._medOccCount = 0;
      for (let mi = this._medOccCount; mi < medBuildings.length; mi++) {
        const mb = medBuildings[mi];
        if (mb && mb.poly && mb.poly.length >= 3) {
          this._registerOccupancy(this._occGrid, mb.poly, polyBBox(mb.poly));
        }
      }
      this._medOccCount = medBuildings.length;
      if (!this._medParkSynced && medBlocks.length > 0) {
        this._medParkSynced = true;
        for (let pi = 0; pi < medBlocks.length; pi++) {
          const blk = medBlocks[pi];
          if (blk && blk.role === 'park' && blk.poly && blk.poly.length >= 3) {
            this._registerOccupancy(this._parkGrid, blk.poly, polyBBox(blk.poly));
          }
        }
      }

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
            const effHalfW = rd.roadWidth ? (rd.roadWidth * 0.5) : halfW;
            indexSeg({ ax: a.x, ay: a.y, bx: b.x, by: b.y, tier, halfW: effHalfW, segBornStep, roadPtsLen, isBlockStreet: !!rd.isBlockStreet });
          }
        }
      };
      pushRoads(majorRoads, 'major', 6.4);
      pushRoads(arterialRoads, 'arterial', 4.1);
      pushRoads(minorRoads, 'minor', 2.4);
      for (let i = 0; i < medRoads.length; i++) {
        const rd = medRoads[i];
        const mx = (rd.ax + rd.bx) * 0.5, my = (rd.ay + rd.by) * 0.5;
        if (Math.hypot(mx, my) < 190) continue;
        const hw = rd.tier === 'major' ? 4.4 : (rd.tier === 'arterial' ? 2.8 : 1.6);
        indexSeg({ ax: rd.ax, ay: rd.ay, bx: rd.bx, by: rd.by, tier: 'med_' + (rd.tier || 'minor'), halfW: hw, segBornStep: 0, roadPtsLen: 2, isMedBorder: true });
      }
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

      // 临时候选 L3 支路列表（仅在 populateMacroBlock 落位建筑期间用于临街可达性校验，落位后再按真实建筑覆盖裁剪提交，彻底杜绝空白无房支路）
      let activePlannedL3 = [];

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
          for (let k = 0; k < activePlannedL3.length; k++) {
            const pl = activePlannedL3[k];
            const d = Math.sqrt(pointSegDistSq(mx, my, pl.p0.x, pl.p0.y, pl.p1.x, pl.p1.y));
            if (d - pl.halfW <= maxSetbackM) return true;
          }
        }
        return false;
      };

      const cbdCenters = this._ensureCbdCenters(hubs, bayField);

      const classifyZone = (cx, cy) => {
        let minHubD = Infinity;
        let nearestHub = null;
        for (let i = 0; i < hubs.length; i++) {
          const d = Math.hypot(cx - hubs[i].x, cy - hubs[i].y);
          if (d < minHubD) { minHubD = d; nearestHub = hubs[i]; }
        }
        const dCore = Math.hypot(cx, cy);
        if (minHubD < 320) {
          return { zone: 'industrial', hub: nearestHub, minHubD, ring: 'industrial', cbdIntensity: 0 };
        }

        // 多核成片商务区判定（距离衰减 + 低频平滑有机边界 + 全城人口/建筑比例上限 16%）
        let bestCbd = null;
        let bestNormD = Infinity;
        for (let i = 0; i < cbdCenters.length; i++) {
          const c = cbdCenters[i];
          const dx = cx - c.x, dy = cy - c.y;
          const dist = Math.hypot(dx, dy);
          const ang = Math.atan2(dy, dx);
          const effR = c.radius * (1.0 + 0.14 * Math.sin(3 * ang + c.p1) + 0.08 * Math.cos(5 * ang + c.p2));
          const nd = dist / Math.max(80, effR);
          if (nd < bestNormD) {
            bestNormD = nd;
            bestCbd = c;
          }
        }

        if (bestCbd && bestNormD <= 1.0 && dCore >= 420) {
          const cbdIntensity = Math.max(0.18, Math.min(1.0, 1.0 - bestNormD * 0.78));
          const totalMod = this.buildings.length;
          const totalCbdCap = Math.max(380, Math.floor(totalMod * (this.cbdConfig ? this.cbdConfig.totalCbdShareCap : 0.16)));
          const totalCoreCap = Math.max(520, Math.floor(totalMod * (this.cbdConfig ? this.cbdConfig.totalCoreShareCap : 0.20)));
          const weight = bestCbd.quotaWeight || (1 / Math.max(1, cbdCenters.length));
          const coreCap = Math.max(bestCbd.tier === 'primary' ? 220 : 120, Math.floor(totalCbdCap * weight));
          const coreInnerCap = Math.max(bestCbd.tier === 'primary' ? 300 : 165, Math.floor(totalCoreCap * weight));
          const coreCount = this._cbdCountsByCore.get(bestCbd.id) || 0;
          // 分核独立配额：防止先被生长波命中的单个核心吃光全城配额饿死副中心，同时保留内核（cbdIntensity >= 0.52）连片完整
          const allowCbd = (cbdIntensity >= 0.52 && coreCount < coreInnerCap) || (coreCount < coreCap);
          if (allowCbd) {
            return {
              zone: 'commercial',
              hub: nearestHub,
              minHubD,
              ring: 'cbd_paris',
              cbdCoreId: bestCbd.id,
              cbdTier: bestCbd.tier,
              cbdIntensity: Number(cbdIntensity.toFixed(4)),
            };
          }
        }

        return {
          zone: 'residential',
          hub: nearestHub,
          minHubD,
          ring: (isInsideMedievalCore && isInsideMedievalCore(cx, cy, 145)) ? 'seam_london' : (dCore < 1820 ? 'slab_moscow' : 'suburb_us'),
          cbdIntensity: 0,
        };
      };

      const isAreaSettled = (cx, cy, zoneInfo, extraDelay = 0) => {
        if (isFinalPass) return true;
        return modernWaveT >= 0.165 + extraDelay * 0.25;
      };

      const tryCommitBuilding = (poly, zone, minGap = 1.2, fabricRing = null, allowRetryInset = true, cbdMeta = null) => {
        if (!poly || poly.length < 3) return false;
        const isDense = fabricRing === 'seam_london' || fabricRing === 'cbd_paris' || fabricRing === 'slab_moscow' || fabricRing === 'industrial';
        const area = Math.abs(polySignedArea(poly));
        if (area < (isDense ? 65 : 95)) return false;
        const c = polyCentroid(poly);
        if (bayField && bayField.isRoadBlocked(c.x, c.y, 3)) return false;
        if (isInsideMedievalCore && isInsideMedievalCore(c.x, c.y, Math.hypot(c.x, c.y) < 230 ? 14 : (isDense ? 1.8 : 3.0))) return false;
        if (isInsideCampus && isInsideCampus(c.x, c.y, 8)) return false;
        if (hitsAnyRoad(c.x, c.y, isDense ? 0.6 : 1.8)) return false;
        if (this._pointInAnyPark(c.x, c.y)) return false;

        // 硬校验：至少有一面直接接入道路（密集主城区地块由内部L3支路切分后均临街，允许12m深进深）
        const maxSetback = zone === 'industrial' ? 11.5 : (fabricRing === 'slab_moscow' ? 16.5 : (isDense ? 12.5 : 8.5));
        if (!hasDirectRoadAccess(poly, maxSetback)) return false;

        const roadEdgePad = isDense ? 0.25 : 0.7;
        let hitRoadEdge = false;
        for (let i = 0; i < poly.length; i++) {
          const p = poly[i];
          const q = poly[(i + 1) % poly.length];
          const mx = (p.x + q.x) * 0.5, my = (p.y + q.y) * 0.5;
          if (bayField && (bayField.isRoadBlocked(p.x, p.y, 2) || bayField.isRoadBlocked(mx, my, 2))) return false;
          const medEdgeR = Math.hypot(mx, my) < 230 ? 10 : (isDense ? 1.0 : 2.0);
          if (isInsideMedievalCore && (isInsideMedievalCore(p.x, p.y, medEdgeR) || isInsideMedievalCore(mx, my, medEdgeR))) return false;
          if (isInsideCampus && (isInsideCampus(p.x, p.y, 4) || isInsideCampus(mx, my, 4))) return false;
          const q1x = p.x * 0.75 + q.x * 0.25, q1y = p.y * 0.75 + q.y * 0.25;
          const q3x = p.x * 0.25 + q.x * 0.75, q3y = p.y * 0.25 + q.y * 0.75;
          if (
            hitsAnyRoad(p.x, p.y, roadEdgePad) ||
            hitsAnyRoad(mx, my, roadEdgePad) ||
            hitsAnyRoad(q1x, q1y, roadEdgePad) ||
            hitsAnyRoad(q3x, q3y, roadEdgePad)
          ) { hitRoadEdge = true; break; }
          if (this._pointInAnyPark(p.x, p.y)) return false;
        }
        if (hitRoadEdge) {
          if (isDense && allowRetryInset && area > 110) {
            const shrunk = safeInsetPolygon(poly, 1.0);
            if (shrunk.length >= 3 && tryCommitBuilding(shrunk, zone, minGap, fabricRing, false, cbdMeta)) return true;
            if (area > 180) {
              const shrunk2 = safeInsetPolygon(poly, 2.2);
              if (shrunk2.length >= 3) return tryCommitBuilding(shrunk2, zone, minGap, fabricRing, false, cbdMeta);
            }
          }
          return false;
        }

        const bbox = polyBBox(poly);
        if (this._overlapsGrid(this._occGrid, poly, bbox, minGap)) {
          if (isDense && allowRetryInset && area > 120) {
            const shrunk = safeInsetPolygon(poly, 0.75);
            if (shrunk.length >= 3) return tryCommitBuilding(shrunk, zone, minGap, fabricRing, false, cbdMeta);
          }
          return false;
        }

        const shade = mulberry32(spatialHash(this.seed, c.x, c.y, 99))();
        this._registerOccupancy(this._occGrid, poly, bbox);
        const effRing = fabricRing || zone;
        const isCbd = effRing === 'cbd_paris';
        const cbdCoreId = isCbd && cbdMeta && cbdMeta.cbdCoreId ? cbdMeta.cbdCoreId : null;
        const cbdTier = isCbd && cbdMeta && cbdMeta.cbdTier ? cbdMeta.cbdTier : null;
        let cbdIntensity = 0;
        if (isCbd) {
          if (cbdCoreId) {
            const coreObj = cbdCenters.find(item => item.id === cbdCoreId);
            if (coreObj) {
              const dxC = c.x - coreObj.x, dyC = c.y - coreObj.y;
              const distC = Math.hypot(dxC, dyC);
              const angC = Math.atan2(dyC, dxC);
              const effRC = coreObj.radius * (1.0 + 0.14 * Math.sin(3 * angC + coreObj.p1) + 0.08 * Math.cos(5 * angC + coreObj.p2));
              const ndC = distC / Math.max(80, effRC);
              cbdIntensity = Number(Math.max(0.18, Math.min(1.0, 1.0 - ndC * 0.78)).toFixed(4));
            }
          }
          if (cbdIntensity <= 0) {
            cbdIntensity = (cbdMeta && typeof cbdMeta.cbdIntensity === 'number' && cbdMeta.cbdIntensity > 0)
              ? Number(cbdMeta.cbdIntensity.toFixed(4))
              : 0.5;
          }
          this._cbdBldgCount++;
          if (cbdCoreId) {
            this._cbdCountsByCore.set(cbdCoreId, (this._cbdCountsByCore.get(cbdCoreId) || 0) + 1);
          }
        }
        this.buildings.push({
          poly,
          cx: c.x,
          cy: c.y,
          area,
          zone,
          ring: effRing,
          shade,
          birthWaveT: modernWaveT,
          cbdIntensity,
          cbdCoreId,
          cbdTier,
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
        if (s.noFrontage || s.isBlockStreet) continue;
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
          for (let guard = 0; guard < 88; guard++) {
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

          if (!closed || cycle.length < 3 || cycle.length > 80) continue;
          const poly = cycle.map(id => ({ x: verts[id].x, y: verts[id].y }));
          const signedA = polySignedArea(poly);
          const maxBlockArea = 160000;
          if (signedA < 320 || signedA > maxBlockArea) continue;
          rawBlocks.push({ poly, area: signedA });
        }
      }

      // 3 & 4. 「二级张量场宏街区 -> 分区先建建筑 -> 建筑行间自然成三级路」生成器 (v4.0)
      // - L1/L2 张量场道路优先形成宏观街区；
      // - 街区内部按 CBD / 高密接缝 / 现代板楼小区 / 工业区 4 种分区规则排布建筑；
      // - 建筑行间与列间留出的精确通道直接生成为两端接通 L1/L2 的 L3 三级支路（0% 穿楼，且各区路宽/规整度截然不同）；
      // - 密集主城区剩余边角与退界统一由 L4 灰色人行广场承接。
      const clipPolyBox = (poly, ux, uy, vx, vy, u0, u1, v0, v1) => {
        let cur = poly;
        cur = clipPolyHalfPlane(cur, u0 * ux, u0 * uy, ux, uy);
        if (cur.length < 3) return [];
        cur = clipPolyHalfPlane(cur, u1 * ux, u1 * uy, -ux, -uy);
        if (cur.length < 3) return [];
        cur = clipPolyHalfPlane(cur, v0 * vx, v0 * vy, vx, vy);
        if (cur.length < 3) return [];
        cur = clipPolyHalfPlane(cur, v1 * vx, v1 * vy, -vx, -vy);
        return cur;
      };

      const emitBlockL3Street = (blockPoly, ox, oy, nx, ny, tx, ty, roadW, roadStyle) => {
        const chord = clipLineToPolyChord(blockPoly, ox, oy, nx, ny, tx, ty);
        if (!chord) return false;
        const [p0, p1] = chord;
        const cLen = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        if (cLen < 16) return false;
        const samples = Math.max(3, Math.ceil(cLen / 12));
        for (let si = 1; si < samples; si++) {
          const t = si / samples;
          const sx = p0.x + (p1.x - p0.x) * t;
          const sy = p0.y + (p1.y - p0.y) * t;
          if (bayField && bayField.isRoadBlocked(sx, sy, 2.5)) return false;
          if (isInsideMedievalCore && isInsideMedievalCore(sx, sy, 6)) return false;
          if (this._pointInAnyPark(sx, sy)) return false;
        }
        if (this._roadStripHitsOccupancy(p0, p1, Math.max(2.0, roadW * 0.40))) return false;

        const newRoad = {
          pts: [p0, p1],
          tier: 'minor',
          isBlockStreet: true,
          roadStyle: roadStyle || 'residential',
          roadWidth: roadW,
          _segBornSteps: [modernStepCount],
        };
        minorRoads.push(newRoad);
        indexSeg({
          ax: p0.x, ay: p0.y, bx: p1.x, by: p1.y,
          tier: 'minor', halfW: roadW * 0.5,
          segBornStep: modernStepCount, roadPtsLen: 4,
        });
        this.blockStreetsAdded++;
        return true;
      };

      const populateMacroBlock = (blockPoly, zoneInfo, rng) => {
        const blkArea = Math.abs(polySignedArea(blockPoly));
        if (blkArea < 180) return;
        const bc = polyCentroid(blockPoly);
        const dCore = Math.hypot(bc.x, bc.y);
        const zone = zoneInfo.zone;
        const ring = zoneInfo.ring || (zone === 'industrial' ? 'industrial' : (dCore < 640 ? 'seam_london' : (zone === 'commercial' && dCore < 960 ? 'cbd_paris' : (dCore < 1180 ? 'slab_moscow' : 'suburb_us'))));
        const isDenseCore = ring === 'seam_london' || ring === 'cbd_paris';

        // v4.5.2 按街区每条边实际相邻道路半宽动态退界（L1主干道退7.05m、L2次干道退4.75m、高速退13.8m），根治整列建筑撞主干道被砍空！
        const baseInset = ring === 'suburb_us' ? 4.8 : (ring === 'industrial' ? 5.2 : 4.3);
        const edgeInsets = [];
        for (let ei = 0; ei < blockPoly.length; ei++) {
          const ea = blockPoly[ei], eb = blockPoly[(ei + 1) % blockPoly.length];
          let maxHalfW = 0;
          for (const frac of [0.25, 0.5, 0.75]) {
            const emx = ea.x + (eb.x - ea.x) * frac;
            const emy = ea.y + (eb.y - ea.y) * frac;
            const egx = Math.floor(emx / cell), egy = Math.floor(emy / cell);
            for (let dx = -1; dx <= 1; dx++) {
              for (let dy = -1; dy <= 1; dy++) {
                const arr = segGrid.get(`${egx + dx},${egy + dy}`);
                if (!arr) continue;
                for (let k = 0; k < arr.length; k++) {
                  const s = rawSegs[arr[k]];
                  if (s.isBlockStreet) continue;
                  const d2 = pointSegDistSq(emx, emy, s.ax, s.ay, s.bx, s.by);
                  const thresh = s.halfW + 4.5;
                  if (d2 <= thresh * thresh && s.halfW > maxHalfW) {
                    maxHalfW = s.halfW;
                  }
                }
              }
            }
          }
          edgeInsets.push(Math.max(baseInset, maxHalfW + 0.75));
        }
        const insetPoly = safeInsetPolygonPerEdge(blockPoly, edgeInsets);
        const insetArea = insetPoly.length >= 3 ? Math.abs(polySignedArea(insetPoly)) : 0;
        if (insetPoly.length < 3 || insetArea < 110) return;

        // v4.5 按分区分层铺设硬质水泥/石材基底（彻底告别住宅区全量铺水泥）：
        // - cbd_paris（成片商务核）：全街区硬质石材广场基底；
        // - industrial（工业区）：工业混凝土装卸/堆场硬地；
        // - seam_london（老城交界住宅）：仅 ~14% 临街商业/枢纽口袋广场铺硬地，其余院落保留自然草地衔接老城；
        // - slab_moscow（中环板楼小区）：回归草地+绿化中庭基底，仅 ~9% 关键节点设社区硬质小广场；
        // - suburb_us（低密郊区）：0% 整块水泥，保留纯自然草地庭院。
        let plazaKind = null;
        if (ring === 'cbd_paris') {
          plazaKind = 'cbd_plaza';
        } else if (ring === 'industrial') {
          plazaKind = 'industrial_yard';
        } else if (ring === 'seam_london') {
          if (insetArea < 4200 && rng() < 0.14) plazaKind = 'pocket_plaza';
        } else if (ring === 'slab_moscow' && dCore < 1680) {
          if (insetArea < 5200 && rng() < 0.09) plazaKind = 'civic_plaza';
        }
        if (plazaKind) {
          this.plazas.push({
            poly: insetPoly, cx: bc.x, cy: bc.y, area: insetArea, ring, kind: plazaKind, birthWaveT: modernWaveT,
          });
        }

        // 外围留少量城市公园（不挖空核心接缝带）
        if (!isDenseCore && ring !== 'industrial' && insetArea > 2600 && insetArea < 15000 && rng() < 0.05) {
          const pBBox = polyBBox(insetPoly);
          if (!this._overlapsGrid(this._occGrid, insetPoly, pBBox, 0.5)) {
            this._registerOccupancy(this._parkGrid, insetPoly, pBBox);
            this.parks.push({ poly: insetPoly, cx: bc.x, cy: bc.y, birthWaveT: modernWaveT });
            return;
          }
        }

        const obb = computeOBB(insetPoly);
        if (!obb || obb.w < 7 || obb.h < 7) return;

        // 统一让 u 为宏街区长轴、v 为短轴
        const alongU = obb.w >= obb.h;
        const ux = alongU ? obb.ux : obb.vx, uy = alongU ? obb.uy : obb.vy;
        const vx = alongU ? obb.vx : obb.ux, vy = alongU ? obb.vy : obb.uy;
        const uMin = alongU ? obb.minU : obb.minV, uMax = alongU ? obb.maxU : obb.maxV;
        const vMin = alongU ? obb.minV : obb.minU, vMax = alongU ? obb.maxV : obb.maxU;
        const lenU = uMax - uMin;
        const lenV = vMax - vMin;

        // === 外环美式郊区独栋：保持疏朗自然间距 ===
        if (ring === 'suburb_us') {
          const rowD = 12.0, roadW = 6.0, pitch = rowD * 2 + 6.0 + roadW;
          const nRows = Math.max(1, Math.floor((lenV + roadW) / pitch));
          for (let ri = 0; ri < nRows; ri++) {
            const vStart = vMin + ri * pitch;
            if (ri > 0) {
              const vRoad = vStart - roadW * 0.5;
              const ox = ((uMin + uMax) * 0.5) * ux + vRoad * vx;
              const oy = ((uMin + uMax) * 0.5) * uy + vRoad * vy;
              emitBlockL3Street(blockPoly, ox, oy, vx, vy, ux, uy, roadW, 'suburb_us');
            }
            for (const subRow of [0, 1]) {
              const va = vStart + subRow * (rowD + 6.0);
              const vb = Math.min(vMax, va + rowD);
              if (vb - va < 8.5) continue;
              const stepU = 17.5;
              for (let u = uMin + 1.5; u + 10 <= uMax - 1.5; u += stepU) {
                const bw = 10.5 + rng() * 3.5;
                const bPoly = clipPolyBox(insetPoly, ux, uy, vx, vy, u, Math.min(uMax, u + bw), va, vb);
                if (bPoly.length >= 3) tryCommitBuilding(bPoly, 'residential', 1.8, 'suburb_us');
              }
            }
          }
          return;
        }

        // === 4 种城市核心分区参数（对齐 Gemini02 风格：CBD整洁笔直、接缝/小区紧凑密集、工业区宽直大跨）===
        const cfg = (ring === 'industrial') ? {
          doubleRow: false, singleD: 25.0, backGap: 0, roadW: 10.5,
          lotMin: 34, lotMax: 52, sideGap: 3.6, crossPitch: 115, crossW: 10.0, minG: 0.7,
        } : (ring === 'cbd_paris') ? {
          doubleRow: false, singleD: 21.5, backGap: 0, roadW: 8.0,
          lotMin: 22, lotMax: 34, sideGap: 0.16, crossPitch: 82, crossW: 7.5, minG: 0.08,
        } : (ring === 'slab_moscow') ? {
          doubleRow: false, singleD: 12.2, backGap: 0, roadW: 6.8,
          lotMin: 26, lotMax: 48, sideGap: 2.8, crossPitch: 110, crossW: 6.4, minG: 0.20,
        } : {
          // seam_london: 高密紧凑双排贴建（0.12m 共墙缝），行间自然留 5.8m L3 街巷
          doubleRow: true, singleD: 11.4, backGap: 0.14, roadW: 5.8,
          lotMin: 13, lotMax: 22, sideGap: 0.14, crossPitch: 88, crossW: 5.6, minG: 0.08,
        };

        const bandDepth = cfg.doubleRow ? (cfg.singleD * 2 + cfg.backGap) : cfg.singleD;
        const pitchV = bandDepth + cfg.roadW;

        // 1. 先按建筑行宽自然规划出所有「建筑带 [va, vb]」与「建筑带之间的 L3 道路中心线 vRoad」
        //    （如果最后剩下一窄条不够放整行建筑，就拉宽各行建筑深度均分吸收，彻底杜绝不可建细条！）
        const nBands = Math.max(1, Math.floor((lenV + cfg.roadW) / pitchV));
        const totalRoadsV = (nBands - 1) * cfg.roadW;
        const actualBandD = (lenV - totalRoadsV) / nBands;
        const clampedBandD = Math.min(bandDepth * 1.32, actualBandD);
        const usedV = nBands * clampedBandD + totalRoadsV;
        const vOffset = vMin + (lenV - usedV) * 0.5;

        // 规划横向正交 L3 穿插路（仅当长轴足够宽时按整齐间距切分，体现 CBD/工业区笔直街格）
        const nCols = lenU >= cfg.crossPitch * 1.25 ? Math.max(2, Math.round(lenU / cfg.crossPitch)) : 1;
        const totalRoadsU = (nCols - 1) * cfg.crossW;
        const colSpanU = (lenU - totalRoadsU) / nCols;

        // 2. 先规划「行间/列间自然通道」候选弦段（暂不落盘，先让建筑带落位，再按实际落位建筑覆盖度裁剪提交，彻底杜绝空地画裸路！）
        const uCenter = (uMin + uMax) * 0.5;
        const vCenter = (vMin + vMax) * 0.5;
        const plannedChords = [];
        const planChord = (ox, oy, nx, ny, tx, ty, roadW) => {
          const chord = clipLineToPolyChord(blockPoly, ox, oy, nx, ny, tx, ty);
          if (!chord) return;
          const [p0, p1] = chord;
          if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < 16) return;
          plannedChords.push({ p0, p1, roadW, halfW: roadW * 0.5 });
        };
        for (let bi = 1; bi < nBands; bi++) {
          const vRoad = vOffset + bi * clampedBandD + (bi - 0.5) * cfg.roadW;
          planChord(uCenter * ux + vRoad * vx, uCenter * uy + vRoad * vy, vx, vy, ux, uy, cfg.roadW);
        }
        for (let ci = 1; ci < nCols; ci++) {
          const uRoad = uMin + ci * colSpanU + (ci - 0.5) * cfg.crossW;
          planChord(uRoad * ux + vCenter * vx, uRoad * uy + vCenter * vy, ux, uy, vx, vy, cfg.crossW);
        }
        activePlannedL3 = plannedChords;

        // 3. 在每个已被 L1/L2/候选L3 围合的建筑带内，按分区尺度裁切落位建筑（贴合弯路边界、无缝咬合）
        const bldgStartIdx = this.buildings.length;
        for (let bi = 0; bi < nBands; bi++) {
          const bandV0 = vOffset + bi * (clampedBandD + cfg.roadW);
          const bandV1 = bandV0 + clampedBandD;
          const subRows = cfg.doubleRow
            ? [
                [bandV0, bandV0 + (clampedBandD - cfg.backGap) * 0.5],
                [bandV0 + (clampedBandD + cfg.backGap) * 0.5, bandV1],
              ]
            : [[bandV0, bandV1]];

          for (let ci = 0; ci < nCols; ci++) {
            const colU0 = uMin + ci * (colSpanU + cfg.crossW);
            const colU1 = colU0 + colSpanU;

            for (let sri = 0; sri < subRows.length; sri++) {
              const [va, vb] = subRows[sri];
              if (vb - va < 6.2) continue;

              // 把 [colU0, colU1] 切分为若干错落有致的地块宽度
              let uCur = colU0;
              while (uCur < colU1 - 6.0) {
                const rem = colU1 - uCur;
                let lotW = cfg.lotMin + rng() * (cfg.lotMax - cfg.lotMin);
                // 如果剩余长度不够再切一栋，直接合并到当前栋，彻底消灭碎边空洞！
                if (rem < lotW + cfg.lotMin * 0.72) lotW = rem;
                const u0 = uCur;
                const u1 = Math.min(colU1, uCur + lotW - cfg.sideGap);
                uCur += lotW;
                if (u1 - u0 < 6.0) continue;

                const curb = 0.45;
                const bPoly = clipPolyBox(insetPoly, ux, uy, vx, vy, u0 + (ci > 0 ? curb : 0), u1 - (ci < nCols - 1 ? curb : 0), va + curb, vb - curb);
                if (bPoly.length >= 3) {
                  tryCommitBuilding(bPoly, zone, cfg.minG, ring, true, zoneInfo);
                }
              }
            }
          }
        }
        activePlannedL3 = [];

        // 4. 建筑落位完成后，仅对真正有建筑紧邻的有效区段提交 L3 支路（自动裁掉楔形空地上的裸路尾巴！）
        const blockBldgs = this.buildings.slice(bldgStartIdx);
        for (let pi = 0; pi < plannedChords.length; pi++) {
          const ch = plannedChords[pi];
          const dx = ch.p1.x - ch.p0.x, dy = ch.p1.y - ch.p0.y;
          const len = Math.hypot(dx, dy);
          if (len < 16 || blockBldgs.length === 0) continue;
          const dirX = dx / len, dirY = dy / len;
          const reach = ch.halfW + Math.max(14, cfg.singleD * 0.85);
          let minProj = Infinity, maxProj = -Infinity, servedCnt = 0;
          for (let k = 0; k < blockBldgs.length; k++) {
            const b = blockBldgs[k];
            const d2 = pointSegDistSq(b.cx, b.cy, ch.p0.x, ch.p0.y, ch.p1.x, ch.p1.y);
            if (d2 <= reach * reach) {
              servedCnt++;
              // Project building vertices onto the chord so the road spans the full built frontage
              for (let vi = 0; vi < b.poly.length; vi++) {
                const pr = (b.poly[vi].x - ch.p0.x) * dirX + (b.poly[vi].y - ch.p0.y) * dirY;
                if (pr < minProj) minProj = pr;
                if (pr > maxProj) maxProj = pr;
              }
            }
          }
          if (servedCnt === 0) continue;
          // Snap to outer road endpoint if built frontage reaches within 22m of it; otherwise trim empty tail!
          const s0 = minProj <= 22 ? 0 : Math.max(0, minProj - 2);
          const s1 = (len - maxProj) <= 22 ? len : Math.min(len, maxProj + 2);
          if (s1 - s0 < 14) continue;
          const tp0 = { x: ch.p0.x + dirX * s0, y: ch.p0.y + dirY * s0 };
          const tp1 = { x: ch.p0.x + dirX * s1, y: ch.p0.y + dirY * s1 };
          // Validate terrain/occupancy and push trimmed L3 street
          const tLen = s1 - s0;
          const samples = Math.max(3, Math.ceil(tLen / 12));
          let blocked = false;
          for (let si = 1; si < samples; si++) {
            const frac = si / samples;
            const sx = tp0.x + (tp1.x - tp0.x) * frac;
            const sy = tp0.y + (tp1.y - tp0.y) * frac;
            if ((bayField && bayField.isRoadBlocked(sx, sy, 2.5)) ||
                (isInsideMedievalCore && isInsideMedievalCore(sx, sy, 6)) ||
                this._pointInAnyPark(sx, sy)) { blocked = true; break; }
          }
          if (blocked || this._roadStripHitsOccupancy(tp0, tp1, Math.max(2.0, ch.roadW * 0.40))) continue;
          minorRoads.push({
            pts: [tp0, tp1],
            tier: 'minor',
            isBlockStreet: true,
            roadStyle: ring || 'residential',
            roadWidth: ch.roadW,
            _segBornSteps: [modernStepCount],
          });
          indexSeg({
            ax: tp0.x, ay: tp0.y, bx: tp1.x, by: tp1.y,
            tier: 'minor', halfW: ch.roadW * 0.5,
            segBornStep: modernStepCount, roadPtsLen: 4, isBlockStreet: true,
          });
          this.blockStreetsAdded++;
        }
      };

      for (let bi = 0; bi < rawBlocks.length; bi++) {
        const blk = rawBlocks[bi];
        const bc = polyCentroid(blk.poly);
        const blockKey = `${Math.round(bc.x / 18)},${Math.round(bc.y / 18)}`;
        if (this._committedBlockKeys.has(blockKey)) continue;

        if (bayField && bayField.isRoadBlocked(bc.x, bc.y, 3)) continue;
        if (isInsideMedievalCore && isInsideMedievalCore(bc.x, bc.y, Math.hypot(bc.x, bc.y) < 230 ? 16 : 4.2)) continue;
        if (isInsideCampus && isInsideCampus(bc.x, bc.y, 10)) continue;

        const zoneInfo = classifyZone(bc.x, bc.y);
        if (!isAreaSettled(bc.x, bc.y, zoneInfo)) continue;

        this._committedBlockKeys.add(blockKey);
        const rng = mulberry32(spatialHash(this.seed, bc.x, bc.y, 31));
        populateMacroBlock(blk.poly, zoneInfo, rng);
      }

      // 5. 全路段沿街渐进填充：外围郊区（>=1780m）随路网平滑建房；主城核心（<1780m）等宏街区充分闭合切完 L3 后再补填未闭合残边
      let step5Processed = 0;
      const maxStep5Segs = isFinalPass ? Infinity : 55;
      if (isFinalPass || modernWaveT >= 0.30) for (let i = 0; i < rawSegs.length; i++) {
        if (step5Processed >= maxStep5Segs) break;
        const s = rawSegs[i];
        if (s.noFrontage || s.isBlockStreet) continue;
        if (s.isMedBorder && Math.hypot((s.ax + s.bx) * 0.5, (s.ay + s.by) * 0.5) < 250) continue;
        const dx = s.bx - s.ax, dy = s.by - s.ay;
        const len = Math.hypot(dx, dy);
        if (len < 12) continue;

        const mx = (s.ax + s.bx) * 0.5, my = (s.ay + s.by) * 0.5;
        const segKey = `${Math.round(mx / 10)},${Math.round(my / 10)},${Math.round(len / 8)}`;
        if (this._committedSegKeys.has(segKey)) continue;

        if (!isFinalPass) {
          if (s.roadPtsLen < 2) continue;
          const distM = Math.hypot(mx, my);
          if (distM < 1780 && modernWaveT < 0.88) continue;
          const minAge = distM >= 1780 ? 10 : 18;
          if (modernStepCount - s.segBornStep < minAge) continue;
        }
        step5Processed++;
        const zoneInfo = classifyZone(mx, my);
        const fRing = s.isMedBorder ? 'seam_london' : (zoneInfo.ring || 'suburb_us');

        this._committedSegKeys.add(segKey);
        const rng = mulberry32(spatialHash(this.seed, mx, my, 53));
        const ux = dx / len, uy = dy / len;
        const nx = -uy, ny = ux;

        // Ring 1 (伦敦贴建边) & Ring 2 (巴黎CBD): 沿街连续零侧距排屋/骑楼！
        // Ring 3 (柏林/莫斯科板楼): 长条板楼，保留宽敞绿地节奏！
        // Ring 4 (美式远郊): 独立小房拉大间距！
        const stepM = zoneInfo.zone === 'industrial' ? 32
          : (fRing === 'seam_london' ? 20
          : (fRing === 'cbd_paris' ? 24
          : (fRing === 'slab_moscow' ? 46 : 18)));
        const nSlots = Math.max(1, Math.floor(len / stepM));

        for (let si = 0; si < nSlots; si++) {
          const t = (si + 0.5) / nSlots;
          const px = s.ax + dx * t;
          const py = s.ay + dy * t;

          for (const side of [-1, 1]) {
            const isDenseF = fRing === 'seam_london' || fRing === 'cbd_paris';
            const slotW = len / nSlots;
            const bw = zoneInfo.zone === 'industrial' ? (24 + rng() * 14)
              : (fRing === 'seam_london' ? Math.max(10, slotW - 0.14)
              : (fRing === 'cbd_paris' ? Math.max(12, slotW - 0.14)
              : (fRing === 'slab_moscow' ? Math.min(44, Math.max(24, slotW * 0.86))
              : (10.5 + rng() * 4.5))));
            const bd = zoneInfo.zone === 'industrial' ? (17 + rng() * 9)
              : (fRing === 'seam_london' ? (12.0 + rng() * 2.5)
              : (fRing === 'cbd_paris' ? (14.0 + rng() * 3.5)
              : (fRing === 'slab_moscow' ? (10.5 + rng() * 2.2)
              : (9.0 + rng() * 3.2))));
            const setback = isDenseF ? 0.85 : (fRing === 'slab_moscow' ? 2.6 : 2.8);
            const off = s.halfW + setback + bd * 0.5;
            const cx = px + nx * off * side;
            const cy = py + ny * off * side;
            const mkRect = (rcx, rcy, rw, rd) => {
              const hw = rw * 0.5, hd = rd * 0.5;
              return [
                { x: rcx - ux * hw - nx * hd, y: rcy - uy * hw - ny * hd },
                { x: rcx + ux * hw - nx * hd, y: rcy + uy * hw - ny * hd },
                { x: rcx + ux * hw + nx * hd, y: rcy + uy * hw + ny * hd },
                { x: rcx - ux * hw + nx * hd, y: rcy - uy * hw + ny * hd },
              ];
            };
            const minG = isDenseF ? 0.10 : (fRing === 'slab_moscow' ? 0.8 : (zoneInfo.zone === 'industrial' ? 2.0 : 1.9));
            const cbdMeta = fRing === 'cbd_paris' ? zoneInfo : null;
            const ok = tryCommitBuilding(mkRect(cx, cy, bw, bd), zoneInfo.zone, minG, fRing, true, cbdMeta);
            // 密集区若整条贴建受弯角/邻房碰撞，自动拆成左右半幅贴建填缝，杜绝无路白洞！
            if (!ok && isDenseF && bw >= 14) {
              const halfW = bw * 0.48;
              const shift = bw * 0.255;
              tryCommitBuilding(mkRect(cx - ux * shift, cy - uy * shift, halfW, bd * 0.88), zoneInfo.zone, 0.10, fRing, true, cbdMeta);
              tryCommitBuilding(mkRect(cx + ux * shift, cy + uy * shift, halfW, bd * 0.88), zoneInfo.zone, 0.10, fRing, true, cbdMeta);
            }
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
