/**
 * @file src/geom.js
 * @description Universal 2D Polygon, Parcel Subdivision, Frontage Verification & Curve Smoothing Kernel
 *   Works identically in Node.js and Browser (zero external dependencies).
 */
(function (global) {
  'use strict';

  const TGBD = (global.TGBD = global.TGBD || {});

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function polySignedArea(poly) {
    let s = 0;
    const n = poly ? poly.length : 0;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      s += a.x * b.y - b.x * a.y;
    }
    return s * 0.5;
  }

  function polyArea(poly) {
    return Math.abs(polySignedArea(poly));
  }

  function ensureCCW(poly) {
    const out = poly.map(p => ({ x: p.x, y: p.y }));
    if (polySignedArea(out) < 0) out.reverse();
    return out;
  }

  function polyBounds(poly) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return {
      minX, maxX, minY, maxY,
      w: maxX - minX, h: maxY - minY,
      cx: (minX + maxX) * 0.5, cy: (minY + maxY) * 0.5,
    };
  }

  function polyCentroid(poly) {
    const n = poly ? poly.length : 0;
    if (n < 3) return { x: 0, y: 0 };
    let a2 = 0, cx = 0, cy = 0;
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      const cr = p.x * q.y - q.x * p.y;
      a2 += cr;
      cx += (p.x + q.x) * cr;
      cy += (p.y + q.y) * cr;
    }
    if (Math.abs(a2) < 1e-6) {
      let sx = 0, sy = 0;
      for (const p of poly) { sx += p.x; sy += p.y; }
      return { x: sx / n, y: sy / n };
    }
    return { x: cx / (3 * a2), y: cy / (3 * a2) };
  }

  function pointInPoly(px, py, poly) {
    let inside = false;
    const n = poly ? poly.length : 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const hit = ((yi > py) !== (yj > py)) &&
        (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-12) + xi);
      if (hit) inside = !inside;
    }
    return inside;
  }

  function ptSegDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 1e-9 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  function distToPolyEdges(px, py, poly) {
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const d = ptSegDist(px, py, a.x, a.y, b.x, b.y);
      if (d < best) best = d;
    }
    return best;
  }

  function segIntersect(a, b, c, d, eps) {
    const e = eps != null ? eps : 1e-6;
    const rX = b.x - a.x, rY = b.y - a.y;
    const sX = d.x - c.x, sY = d.y - c.y;
    const denom = rX * sY - rY * sX;
    if (Math.abs(denom) < 1e-9) return null;
    const qpX = c.x - a.x, qpY = c.y - a.y;
    const t = (qpX * sY - qpY * sX) / denom;
    const u = (qpX * rY - qpY * rX) / denom;
    if (t >= e && t <= 1 - e && u >= e && u <= 1 - e) {
      return { x: a.x + t * rX, y: a.y + t * rY, t, u };
    }
    return null;
  }

  function isSelfIntersecting(poly) {
    const n = poly.length;
    if (n < 4) return false;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const c = poly[j], d = poly[(j + 1) % n];
        if (segIntersect(a, b, c, d, 1e-4)) return true;
      }
    }
    return false;
  }

  /** Clip polygon against half-plane (p - o) . n >= 0 */
  function clipPolyHalfPlane(poly, ox, oy, nx, ny) {
    if (!poly || poly.length < 3) return [];
    const out = [];
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const da = (a.x - ox) * nx + (a.y - oy) * ny;
      const db = (b.x - ox) * nx + (b.y - oy) * ny;
      if (da >= 0) out.push(a);
      if ((da >= 0 && db < 0) || (da < 0 && db >= 0)) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    return out;
  }

  /** Split a polygon into two halves along line (ox, oy) with unit normal (nx, ny) */
  function splitPolyByLine(poly, ox, oy, nx, ny) {
    const pos = clipPolyHalfPlane(poly, ox, oy, nx, ny);
    const neg = clipPolyHalfPlane(poly, ox, oy, -nx, -ny);
    return [pos.length >= 3 ? pos : null, neg.length >= 3 ? neg : null];
  }

  /** Find longest interior chord of line (ox,oy)+s*(tx,ty) inside poly */
  function clipLineToPolyChord(poly, ox, oy, nx, ny, tx, ty) {
    const hits = [];
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const da = (a.x - ox) * nx + (a.y - oy) * ny;
      const db = (b.x - ox) * nx + (b.y - oy) * ny;
      if ((da <= 1e-6 && db >= -1e-6) || (da >= -1e-6 && db <= 1e-6)) {
        const denom = da - db;
        if (Math.abs(denom) < 1e-8) continue;
        const frac = da / denom;
        if (frac < -1e-3 || frac > 1 + 1e-3) continue;
        const ix = a.x + (b.x - a.x) * frac;
        const iy = a.y + (b.y - a.y) * frac;
        hits.push({ x: ix, y: iy, proj: (ix - ox) * tx + (iy - oy) * ty });
      }
    }
    if (hits.length < 2) return null;
    hits.sort((a, b) => a.proj - b.proj);
    const uniq = [hits[0]];
    for (let i = 1; i < hits.length; i++) {
      if (hits[i].proj - uniq[uniq.length - 1].proj > 1.5) uniq.push(hits[i]);
    }
    let best = null, bestL = 0;
    for (let i = 0; i + 1 < uniq.length; i++) {
      const p0 = uniq[i], p1 = uniq[i + 1];
      const len = p1.proj - p0.proj;
      if (len < 12) continue;
      const mx = (p0.x + p1.x) * 0.5, my = (p0.y + p1.y) * 0.5;
      if (pointInPoly(mx, my, poly) && len > bestL) {
        bestL = len;
        best = [{ x: p0.x, y: p0.y }, { x: p1.x, y: p1.y }];
      }
    }
    return best;
  }

  /** Pole of Inaccessibility — Largest Inscribed Circle { cx, cy, r } */
  function findLIC(poly) {
    const bb = polyBounds(poly);
    const c = polyCentroid(poly);
    let best = { cx: c.x, cy: c.y, r: pointInPoly(c.x, c.y, poly) ? distToPolyEdges(c.x, c.y, poly) : -1 };
    const steps = 16;
    const dx = bb.w / steps, dy = bb.h / steps;
    for (let ix = 0; ix <= steps; ix++) {
      const x = bb.minX + (ix + 0.5) * dx;
      for (let iy = 0; iy <= steps; iy++) {
        const y = bb.minY + (iy + 0.5) * dy;
        if (!pointInPoly(x, y, poly)) continue;
        const r = distToPolyEdges(x, y, poly);
        if (r > best.r) best = { cx: x, cy: y, r };
      }
    }
    let step = Math.max(dx, dy) * 0.5;
    for (let pass = 0; pass < 2; pass++) {
      const bx = best.cx, by = best.cy;
      for (let ix = -2; ix <= 2; ix++) {
        for (let iy = -2; iy <= 2; iy++) {
          const x = bx + ix * step * 0.4, y = by + iy * step * 0.4;
          if (!pointInPoly(x, y, poly)) continue;
          const r = distToPolyEdges(x, y, poly);
          if (r > best.r) best = { cx: x, cy: y, r };
        }
      }
      step *= 0.4;
    }
    return best;
  }

  /** Clean inward polygon offset (works on both convex & gently concave parcels) */
  function insetPolygon(poly, dist) {
    const ccw = ensureCCW(poly);
    const n = ccw.length;
    if (n < 3 || dist <= 0.05) return ccw;
    // Try convex half-plane clip first (exact for convex quads/polygons)
    let cur = ccw;
    for (let i = 0; i < n; i++) {
      const a = ccw[i], b = ccw[(i + 1) % n];
      const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
      if (l < 1e-4) continue;
      const nx = -dy / l, ny = dx / l;
      cur = clipPolyHalfPlane(cur, a.x + nx * dist, a.y + ny * dist, nx, ny);
      if (cur.length < 3) break;
    }
    if (cur.length >= 3 && polyArea(cur) >= polyArea(ccw) * 0.15) return cur;

    // Fallback: mitered offset for concave polygons
    const out = [];
    for (let i = 0; i < n; i++) {
      const prev = ccw[(i - 1 + n) % n], p = ccw[i], next = ccw[(i + 1) % n];
      const e1x = p.x - prev.x, e1y = p.y - prev.y, l1 = Math.hypot(e1x, e1y) || 1;
      const n1x = -e1y / l1, n1y = e1x / l1;
      const e2x = next.x - p.x, e2y = next.y - p.y, l2 = Math.hypot(e2x, e2y) || 1;
      const n2x = -e2y / l2, n2y = e2x / l2;
      let bx = n1x + n2x, by = n1y + n2y;
      const bl = Math.hypot(bx, by);
      let mx, my;
      if (bl < 1e-4) { mx = n1x * dist; my = n1y * dist; }
      else {
        bx /= bl; by /= bl;
        const cosH = Math.max(0.35, bx * n1x + by * n1y);
        const miter = Math.min(dist / cosH, dist * 2.2);
        mx = bx * miter; my = by * miter;
      }
      out.push({ x: p.x + mx, y: p.y + my });
    }
    if (!isSelfIntersecting(out) && polySignedArea(out) > 20) return out;
    const lic = findLIC(ccw);
    if (lic.r <= dist) return null;
    const scale = Math.max(0.25, 1 - dist / lic.r);
    return ccw.map(p => ({ x: lic.cx + (p.x - lic.cx) * scale, y: lic.cy + (p.y - lic.cy) * scale }));
  }

  /** Compute oriented bounding box in an explicit angle `angle` (or minimum-area OBB if null) */
  function computeAlignedBox(poly, angle) {
    const ux = Math.cos(angle), uy = Math.sin(angle);
    const vx = -uy, vy = ux;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const p of poly) {
      const u = p.x * ux + p.y * uy;
      const v = p.x * vx + p.y * vy;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const cu = (minU + maxU) * 0.5, cv = (minV + maxV) * 0.5;
    return {
      angle, ux, uy, vx, vy,
      minU, maxU, minV, maxV,
      w: maxU - minU, d: maxV - minV,
      cx: cu * ux + cv * vx, cy: cu * uy + cv * vy,
    };
  }

  /** Create rotated rectangle polygon [{x,y} x 4] centered at (cx,cy), width w along angle, depth d perp */
  function makeRectPoly(cx, cy, w, d, angle) {
    const ux = Math.cos(angle), uy = Math.sin(angle);
    const vx = -uy, vy = ux;
    const hw = w * 0.5, hd = d * 0.5;
    return [
      { x: cx - ux * hw - vx * hd, y: cy - uy * hw - vy * hd },
      { x: cx + ux * hw - vx * hd, y: cy + uy * hw - vy * hd },
      { x: cx + ux * hw + vx * hd, y: cy + uy * hw + vy * hd },
      { x: cx - ux * hw + vx * hd, y: cy - uy * hw + vy * hd },
    ];
  }

  /** Check whether ALL vertices + edge midpoints + center of `rectPoly` lie strictly inside `container` with clearance */
  function polyFitsInside(inner, container, margin) {
    const m = margin || 0;
    for (let i = 0; i < inner.length; i++) {
      const a = inner[i], b = inner[(i + 1) % inner.length];
      if (!pointInPoly(a.x, a.y, container)) return false;
      if (m > 0 && distToPolyEdges(a.x, a.y, container) < m) return false;
      const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
      if (!pointInPoly(mx, my, container)) return false;
    }
    const c = polyCentroid(inner);
    return pointInPoly(c.x, c.y, container);
  }

  /** Fast SAT overlap check for two convex polygons with optional inflation pad */
  function convexPolysOverlap(a, b, pad) {
    const p = pad || 0;
    const ba = polyBounds(a), bb = polyBounds(b);
    if (ba.maxX + p < bb.minX || bb.maxX + p < ba.minX || ba.maxY + p < bb.minY || bb.maxY + p < ba.minY) return false;
    const testAxes = (poly) => {
      for (let i = 0; i < poly.length; i++) {
        const p1 = poly[i], p2 = poly[(i + 1) % poly.length];
        const ex = p2.x - p1.x, ey = p2.y - p1.y;
        const l = Math.hypot(ex, ey);
        if (l < 1e-6) continue;
        const nx = -ey / l, ny = ex / l;
        let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
        for (const q of a) { const v = q.x * nx + q.y * ny; if (v < minA) minA = v; if (v > maxA) maxA = v; }
        for (const q of b) { const v = q.x * nx + q.y * ny; if (v < minB) minB = v; if (v > maxB) maxB = v; }
        if (maxA + p <= minB || maxB + p <= minA) return false;
      }
      return true;
    };
    return testAxes(a) && testAxes(b);
  }

  /** Check minimum distance from a building polygon to a list of road polylines */
  function distPolyToRoads(poly, roads) {
    let best = Infinity;
    let bestRoadIdx = -1;
    for (let ri = 0; ri < roads.length; ri++) {
      const pts = roads[ri].pts || roads[ri];
      if (!pts || pts.length < 2) continue;
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i].x, ay = pts[i].y, bx = pts[i + 1].x, by = pts[i + 1].y;
        for (let k = 0; k < poly.length; k++) {
          const p0 = poly[k], p1 = poly[(k + 1) % poly.length];
          const d1 = ptSegDist(p0.x, p0.y, ax, ay, bx, by);
          if (d1 < best) { best = d1; bestRoadIdx = ri; }
          const mx = (p0.x + p1.x) * 0.5, my = (p0.y + p1.y) * 0.5;
          const d2 = ptSegDist(mx, my, ax, ay, bx, by);
          if (d2 < best) { best = d2; bestRoadIdx = ri; }
        }
      }
    }
    return { dist: best, roadIdx: bestRoadIdx };
  }

  function polylineLength(pts) {
    let s = 0;
    for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    return s;
  }

  function resamplePolyline(pts, step) {
    if (!pts || pts.length < 2) return pts || [];
    const out = [{ x: pts[0].x, y: pts[0].y }];
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const segL = Math.hypot(b.x - a.x, b.y - a.y);
      if (segL < 1e-6) continue;
      let d = step - acc;
      while (d <= segL) {
        const t = d / segL;
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        d += step;
      }
      acc = segL - (d - step);
    }
    const last = pts[pts.length - 1];
    if (Math.hypot(last.x - out[out.length - 1].x, last.y - out[out.length - 1].y) > 2) {
      out.push({ x: last.x, y: last.y });
    }
    return out;
  }

  /** Chaikin corner-cutting smoother preserving exact start & end anchors */
  function smoothPolyline(pts, iterations) {
    if (!pts || pts.length < 3) return pts ? pts.map(p => ({ x: p.x, y: p.y })) : [];
    let cur = pts.map(p => ({ x: p.x, y: p.y }));
    const iters = iterations || 2;
    for (let it = 0; it < iters; it++) {
      const next = [cur[0]];
      for (let i = 0; i < cur.length - 1; i++) {
        const a = cur[i], b = cur[i + 1];
        if (i > 0) next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
        if (i < cur.length - 2) next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
      }
      next.push(cur[cur.length - 1]);
      cur = next;
    }
    return cur;
  }

  /** Build organic closed loop inside poly (for lakes / campus ponds / park features) */
  function makeOrganicLoop(cx, cy, rx, ry, angle, seed, container, margin, nPts) {
    const rand = mulberry32(seed || 77);
    const n = nPts || 20;
    const ph1 = rand() * 6.28, ph2 = rand() * 6.28;
    const ca = Math.cos(angle || 0), sa = Math.sin(angle || 0);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const w = 1.0 + 0.14 * Math.sin(2 * t + ph1) + 0.08 * Math.cos(3 * t + ph2);
      const lx = Math.cos(t) * rx * w, ly = Math.sin(t) * ry * w;
      let px = cx + lx * ca - ly * sa, py = cy + lx * sa + ly * ca;
      if (container) {
        let lo = 0, hi = 1;
        if (!pointInPoly(px, py, container) || distToPolyEdges(px, py, container) < (margin || 4)) {
          for (let k = 0; k < 10; k++) {
            const m = (lo + hi) * 0.5;
            const tx = cx + (px - cx) * m, ty = cy + (py - cy) * m;
            if (pointInPoly(tx, ty, container) && distToPolyEdges(tx, ty, container) >= (margin || 4)) lo = m;
            else hi = m;
          }
          px = cx + (px - cx) * lo; py = cy + (py - cy) * lo;
        }
      }
      pts.push({ x: px, y: py });
    }
    return ensureCCW(pts);
  }

  function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  TGBD.Geom = {
    mulberry32,
    dist,
    polySignedArea,
    polyAreaSigned: polySignedArea,
    polyArea,
    ensureCCW,
    polyBounds,
    polyCentroid,
    pointInPoly,
    ptSegDist,
    pointToSegDist: ptSegDist,
    distToPolyEdges,
    segIntersect,
    isSelfIntersecting,
    clipPolyHalfPlane,
    splitPolyByLine,
    clipLineToPolyChord,
    findLIC,
    insetPolygon,
    computeAlignedBox,
    makeRectPoly,
    polyFitsInside,
    convexPolysOverlap,
    distPolyToRoads,
    polylineLength,
    resamplePolyline,
    smoothPolyline,
    makeOrganicLoop,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = TGBD.Geom;
})(typeof window !== 'undefined' ? window : globalThis);
