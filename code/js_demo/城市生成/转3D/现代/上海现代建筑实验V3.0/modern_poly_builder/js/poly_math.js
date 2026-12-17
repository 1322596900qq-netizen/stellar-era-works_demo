/**
 * poly_math.js — 任意 2D 多边形几何运算、自交检测、OBB、最大内切定向矩形 (MIR)、
 * 任意角度折线斜接偏移 (Miter-Join Bent Ribbon) 与 Gemini06 V4.3 真实地块预设。
 */
(function () {
  'use strict';

  window.PolyGen = window.PolyGen || {};

  function signedArea(poly) {
    let a = 0;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      a += p.x * q.y - q.x * p.y;
    }
    return a * 0.5;
  }

  function ensureCCW(poly) {
    const pts = poly.map(p => ({ x: p.x, y: p.y }));
    if (signedArea(pts) < 0) pts.reverse();
    return pts;
  }

  function polyArea(poly) {
    return Math.abs(signedArea(poly));
  }

  function polyPerimeter(poly) {
    let len = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      len += Math.hypot(q.x - p.x, q.y - p.y);
    }
    return len;
  }

  function polyCentroid(poly) {
    let a = 0, cx = 0, cy = 0;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      const cr = p.x * q.y - q.x * p.y;
      a += cr;
      cx += (p.x + q.x) * cr;
      cy += (p.y + q.y) * cr;
    }
    if (Math.abs(a) < 1e-6) {
      let sx = 0, sy = 0;
      for (const p of poly) { sx += p.x; sy += p.y; }
      return { x: sx / n, y: sy / n };
    }
    return { x: cx / (3 * a), y: cy / (3 * a) };
  }

  function segIntersect(a, b, c, d) {
    const cross = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    const d1 = cross(a, b, c), d2 = cross(a, b, d);
    const d3 = cross(c, d, a), d4 = cross(c, d, b);
    return ((d1 > 1e-5 && d2 < -1e-5) || (d1 < -1e-5 && d2 > 1e-5)) &&
           ((d3 > 1e-5 && d4 < -1e-5) || (d3 < -1e-5 && d4 > 1e-5));
  }

  function isSelfIntersecting(poly) {
    const n = poly.length;
    if (n < 4) return false;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const c = poly[j], d = poly[(j + 1) % n];
        if (segIntersect(a, b, c, d)) return true;
      }
    }
    return false;
  }

  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const hit = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi);
      if (hit) inside = !inside;
    }
    return inside;
  }

  function distPointToSeg(px, py, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-9) return Math.hypot(px - a.x, py - a.y);
    const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l2));
    return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
  }

  /**
   * 计算最小面积定向包围盒 (OBB)
   */
  function computeOBB(poly) {
    const n = poly.length;
    let best = null;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      const ux = dx / len, uy = dy / len;
      const vx = -uy, vy = ux;
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (const p of poly) {
        const u = p.x * ux + p.y * uy;
        const v = p.x * vx + p.y * vy;
        if (u < minU) minU = u; if (u > maxU) maxU = u;
        if (v < minV) minV = v; if (v > maxV) maxV = v;
      }
      const w = maxU - minU, h = maxV - minV;
      const area = w * h;
      if (!best || area < best.area) {
        const cu = (minU + maxU) * 0.5, cv = (minV + maxV) * 0.5;
        best = {
          ux, uy, vx, vy, minU, maxU, minV, maxV, w, h, area,
          cx: cu * ux + cv * vx,
          cy: cu * uy + cv * vy,
          angle: Math.atan2(uy, ux),
        };
      }
    }
    return best;
  }

  /**
   * 在任意凸/凹多边形内寻找一个稳健的最大内切定向矩形 (MIR)
   * 用于高密度 CBD「异形裙楼 + 正交标准主塔」及低密度独栋落位
   */
  function findInscribedRect(poly, pad = 1.2) {
    const obb = computeOBB(poly);
    if (!obb) return null;

    // 候选中心点：质心、OBB中心、以及网格采样点（兼容 L 形 / 凹多边形）
    const cands = [polyCentroid(poly), { x: obb.cx, y: obb.cy }];
    const steps = 6;
    for (let iu = 1; iu < steps; iu++) {
      for (let iv = 1; iv < steps; iv++) {
        const u = obb.minU + (obb.w * iu) / steps;
        const v = obb.minV + (obb.h * iv) / steps;
        const x = u * obb.ux + v * obb.vx;
        const y = u * obb.uy + v * obb.vy;
        if (pointInPoly(x, y, poly)) cands.push({ x, y });
      }
    }

    const rectInside = (cx, cy, hw, hd, ux, uy, vx, vy) => {
      const corners = [
        { x: cx - ux * hw - vx * hd, y: cy - uy * hw - vy * hd },
        { x: cx + ux * hw - vx * hd, y: cy + uy * hw - vy * hd },
        { x: cx + ux * hw + vx * hd, y: cy + uy * hw + vy * hd },
        { x: cx - ux * hw + vx * hd, y: cy - uy * hw + vy * hd },
      ];
      for (const c of corners) {
        if (!pointInPoly(c.x, c.y, poly)) return false;
      }
      // 采样每条边中点防止穿过凹角
      for (let i = 0; i < 4; i++) {
        const a = corners[i], b = corners[(i + 1) % 4];
        const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
        if (!pointInPoly(mx, my, poly)) return false;
        for (let k = 0; k < poly.length; k++) {
          if (segIntersect(a, b, poly[k], poly[(k + 1) % poly.length])) return false;
        }
      }
      return true;
    };

    let best = null;
    for (const pt of cands) {
      if (!pointInPoly(pt.x, pt.y, poly)) continue;
      // 先找最大内切圆半径作为基础尺寸，再沿 u/v 双向扩张
      let minD = Infinity;
      for (let i = 0; i < poly.length; i++) {
        const d = distPointToSeg(pt.x, pt.y, poly[i], poly[(i + 1) % poly.length]);
        if (d < minD) minD = d;
      }
      const baseR = Math.max(0.5, minD - pad * 0.6);
      let hw = baseR * 0.72, hd = baseR * 0.72;
      if (!rectInside(pt.x, pt.y, hw, hd, obb.ux, obb.uy, obb.vx, obb.vy)) continue;

      // 交替向 u/v 方向贪心扩张
      for (let iter = 0; iter < 12; iter++) {
        const step = Math.max(0.35, baseR * 0.35 * Math.pow(0.75, iter));
        if (rectInside(pt.x, pt.y, hw + step, hd, obb.ux, obb.uy, obb.vx, obb.vy)) hw += step;
        if (rectInside(pt.x, pt.y, hw, hd + step, obb.ux, obb.uy, obb.vx, obb.vy)) hd += step;
      }
      const w = Math.max(2, hw * 2 - pad * 0.5);
      const d = Math.max(2, hd * 2 - pad * 0.5);
      // 偏好方正一点的塔楼/独栋核心（避免极细长条）
      const aspectPenalty = Math.min(w, d) / Math.max(w, d);
      const score = w * d * (0.65 + 0.35 * aspectPenalty);
      if (!best || score > best.score) {
        best = { cx: pt.x, cy: pt.y, w, d, ux: obb.ux, uy: obb.uy, vx: obb.vx, vy: obb.vy, angle: obb.angle, score };
      }
    }
    if (!best) {
      const c = polyCentroid(poly);
      return { cx: c.x, cy: c.y, w: Math.max(4, obb.w * 0.45), d: Math.max(4, obb.h * 0.45), ux: obb.ux, uy: obb.uy, vx: obb.vx, vy: obb.vy, angle: obb.angle };
    }
    return best;
  }

  /**
   * 任意角度折线 → Miter-Join 偏移闭合带状多边形（用于任意弯折板楼/商业体）
   */
  function buildBentRibbon(spinePts, depth = 11.5) {
    const hd = depth * 0.5;
    const left = [], right = [];
    const n = spinePts.length;
    for (let i = 0; i < n; i++) {
      let nx = 0, ny = 0;
      if (i === 0) {
        const dx = spinePts[1].x - spinePts[0].x, dy = spinePts[1].y - spinePts[0].y;
        const l = Math.hypot(dx, dy) || 1;
        nx = -dy / l; ny = dx / l;
        left.push({ x: spinePts[i].x + nx * hd, y: spinePts[i].y + ny * hd });
        right.push({ x: spinePts[i].x - nx * hd, y: spinePts[i].y - ny * hd });
      } else if (i === n - 1) {
        const dx = spinePts[i].x - spinePts[i - 1].x, dy = spinePts[i].y - spinePts[i - 1].y;
        const l = Math.hypot(dx, dy) || 1;
        nx = -dy / l; ny = dx / l;
        left.push({ x: spinePts[i].x + nx * hd, y: spinePts[i].y + ny * hd });
        right.push({ x: spinePts[i].x - nx * hd, y: spinePts[i].y - ny * hd });
      } else {
        const d1x = spinePts[i].x - spinePts[i - 1].x, d1y = spinePts[i].y - spinePts[i - 1].y;
        const l1 = Math.hypot(d1x, d1y) || 1;
        const n1x = -d1y / l1, n1y = d1x / l1;
        const d2x = spinePts[i + 1].x - spinePts[i].x, d2y = spinePts[i + 1].y - spinePts[i].y;
        const l2 = Math.hypot(d2x, d2y) || 1;
        const n2x = -d2y / l2, n2y = d2x / l2;
        let mx = n1x + n2x, my = n1y + n2y;
        const ml = Math.hypot(mx, my) || 1;
        mx /= ml; my /= ml;
        const dot = Math.max(0.45, mx * n1x + my * n1y);
        const miter = Math.min(hd * 1.65, hd / dot);
        left.push({ x: spinePts[i].x + mx * miter, y: spinePts[i].y + my * miter });
        right.push({ x: spinePts[i].x - mx * miter, y: spinePts[i].y - my * miter });
      }
    }
    return ensureCCW([...left, ...right.reverse()]);
  }

  /**
   * 计算 CCW 多边形每个顶点的内角（弧度）与每条边的外法线
   */
  function analyzePolygonEdges(ccwPoly) {
    const n = ccwPoly.length;
    const edges = [];
    const innerAngles = [];
    for (let i = 0; i < n; i++) {
      const prev = ccwPoly[(i - 1 + n) % n];
      const curr = ccwPoly[i];
      const next = ccwPoly[(i + 1) % n];
      const v1x = prev.x - curr.x, v1y = prev.y - curr.y;
      const v2x = next.x - curr.x, v2y = next.y - curr.y;
      const l1 = Math.hypot(v1x, v1y) || 1;
      const l2 = Math.hypot(v2x, v2y) || 1;
      const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
      const cross = (v1x * v2y - v1y * v2x) / (l1 * l2);
      // CCW 多边形：cross < 0 为凸角（<180°），cross > 0 为凹角（>180°）
      let ang = Math.acos(dot);
      if (cross > 0) ang = Math.PI * 2 - ang;
      innerAngles.push(ang);

      const dx = next.x - curr.x, dy = next.y - curr.y;
      const len = Math.hypot(dx, dy);
      const tx = dx / (len || 1), ty = dy / (len || 1);
      // CCW 绕序的外法线为 (ty, -tx)
      edges.push({
        i, a: curr, b: next, len,
        tx, ty,
        nx: ty, ny: -tx,
        angle: Math.atan2(dy, dx),
      });
    }
    return { edges, innerAngles };
  }

  // 预设多边形（含 Gemini06 V4.3 5 圈层典型真实地块与任意弯折带）
  const PRESETS = {
    rect: {
      name: '标准矩形',
      pts: [{ x: -12, y: -8 }, { x: 12, y: -8 }, { x: 12, y: 8 }, { x: -12, y: 8 }],
    },
    trapezoid: {
      name: '弯路梯形',
      pts: [{ x: -13, y: -7.5 }, { x: 13, y: -7.5 }, { x: 9.5, y: 8.5 }, { x: -12, y: 6.5 }],
    },
    pentagon: {
      name: 'CBD切角五边形',
      pts: [{ x: -13, y: -11 }, { x: 8, y: -11 }, { x: 14, y: -3 }, { x: 12, y: 11 }, { x: -13, y: 10 }],
    },
    lshape: {
      name: 'L形转角折带',
      pts: [
        { x: -14, y: -12 }, { x: 14, y: -12 }, { x: 14, y: -1 },
        { x: -2, y: -1 }, { x: -2, y: 13 }, { x: -14, y: 13 },
      ],
    },
    bent125: {
      name: '125°任意弯折',
      pts: buildBentRibbon([{ x: -18, y: -7 }, { x: -2, y: -4 }, { x: 15, y: 9 }], 11.2),
    },
    arc3seg: {
      name: '三段弧形弯折',
      pts: buildBentRibbon([{ x: -20, y: -9 }, { x: -6, y: -1 }, { x: 8, y: 1 }, { x: 20, y: -7 }], 10.6),
    },
  };

  // Gemini06 V4.3 真实 5 圈层弯路地块抽样库
  const GEMINI06_SAMPLES = [
    {
      label: 'seam_london 弯城墙梯形 (18×11.4m)',
      type: 'residential', density: 'medium',
      pts: [{ x: -9.2, y: -5.6 }, { x: 9.5, y: -5.8 }, { x: 7.4, y: 5.7 }, { x: -8.6, y: 5.4 }],
    },
    {
      label: 'cbd_paris 切角商业地块 (28×21.5m)',
      type: 'commercial', density: 'high',
      pts: [{ x: -14, y: -10.5 }, { x: 9.5, y: -10.5 }, { x: 14.5, y: -4.0 }, { x: 13.5, y: 10.8 }, { x: -14, y: 10.2 }],
    },
    {
      label: 'slab_moscow 弯折长条板楼 (38×12.2m)',
      type: 'residential', density: 'medium',
      pts: buildBentRibbon([{ x: -19, y: -4 }, { x: 0, y: 2 }, { x: 19, y: -3 }], 12.2),
    },
    {
      label: 'suburb_us 郊区轻斜角独栋 (13×12m)',
      type: 'residential', density: 'low',
      pts: [{ x: -6.8, y: -6.0 }, { x: 6.5, y: -6.0 }, { x: 5.8, y: 6.0 }, { x: -6.6, y: 5.6 }],
    },
    {
      label: 'industrial 大跨斜边厂房 (42×25m)',
      type: 'industrial', density: 'medium',
      pts: [{ x: -21, y: -12.5 }, { x: 21, y: -12.5 }, { x: 18, y: 12.5 }, { x: -21, y: 12.5 }],
    },
  ];

  window.PolyGen.Math = {
    signedArea, ensureCCW, polyArea, polyPerimeter, polyCentroid,
    isSelfIntersecting, pointInPoly, computeOBB, findInscribedRect,
    buildBentRibbon, analyzePolygonEdges, PRESETS, GEMINI06_SAMPLES,
  };
})();
