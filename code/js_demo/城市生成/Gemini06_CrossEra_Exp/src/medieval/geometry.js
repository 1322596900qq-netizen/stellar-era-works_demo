// ============================================================================
// Gemini06 Medieval Town Web — Deterministic Geometry & Spatial Utilities
// ============================================================================
(function (global) {
  'use strict';

  function hashSeed(input) {
    if (typeof input === 'number' && Number.isFinite(input)) {
      return (Math.floor(Math.abs(input)) >>> 0) || 2026;
    }
    const str = String(input == null ? '2026' : input).trim();
    if (/^\d+$/.test(str)) {
      return (parseInt(str, 10) >>> 0) || 2026;
    }
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h || 2026;
  }

  function createRng(seedInput) {
    let s = hashSeed(seedInput) >>> 0;
    return function rng() {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function signedArea(poly) {
    if (!poly || poly.length < 3) return 0;
    let a = 0;
    for (let i = 0, n = poly.length; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      a += p.x * q.y - q.x * p.y;
    }
    return a * 0.5;
  }

  function polyCentroid(poly) {
    if (!poly || !poly.length) return { x: 0, y: 0 };
    let cx = 0, cy = 0, a = 0;
    for (let i = 0, n = poly.length; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      const cr = p.x * q.y - q.x * p.y;
      a += cr;
      cx += (p.x + q.x) * cr;
      cy += (p.y + q.y) * cr;
    }
    if (Math.abs(a) < 1e-6) {
      let sx = 0, sy = 0;
      for (const p of poly) { sx += p.x; sy += p.y; }
      return { x: sx / poly.length, y: sy / poly.length };
    }
    return { x: cx / (3 * a), y: cy / (3 * a) };
  }

  function polyBBox(poly) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  }

  // Keep half-plane (p - p0) · n <= 0
  function clipPolyHalfPlane(poly, px, py, nx, ny) {
    if (!poly || poly.length < 3) return [];
    const out = [];
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const da = (a.x - px) * nx + (a.y - py) * ny;
      const db = (b.x - px) * nx + (b.y - py) * ny;
      const aIn = da <= 1e-6;
      const bIn = db <= 1e-6;
      if (aIn && bIn) {
        out.push({ x: b.x, y: b.y });
      } else if (aIn && !bIn) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      } else if (!aIn && bIn) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        out.push({ x: b.x, y: b.y });
      }
    }
    return out;
  }

  function cleanPolygonCCW(poly, minEdge = 0.8, colinearCos = 0.996) {
    if (!poly || poly.length < 3) return null;
    let pts = poly.map(p => ({ x: p.x, y: p.y }));
    if (signedArea(pts) < 0) pts.reverse();

    // Remove near-duplicate vertices
    const dedup = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const prev = dedup[dedup.length - 1];
      if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) >= minEdge) {
        dedup.push(p);
      }
    }
    if (dedup.length > 2 && Math.hypot(dedup[0].x - dedup[dedup.length - 1].x, dedup[0].y - dedup[dedup.length - 1].y) < minEdge) {
      dedup.pop();
    }
    if (dedup.length < 3) return null;

    // Remove nearly colinear vertices
    const cleaned = [];
    const n = dedup.length;
    for (let i = 0; i < n; i++) {
      const prev = dedup[(i + n - 1) % n];
      const curr = dedup[i];
      const next = dedup[(i + 1) % n];
      const ux = curr.x - prev.x, uy = curr.y - prev.y;
      const vx = next.x - curr.x, vy = next.y - curr.y;
      const ul = Math.hypot(ux, uy), vl = Math.hypot(vx, vy);
      if (ul < 1e-4 || vl < 1e-4) continue;
      const cosA = (ux * vx + uy * vy) / (ul * vl);
      if (cosA < colinearCos) cleaned.push(curr);
    }
    if (cleaned.length < 3) return dedup;
    if (signedArea(cleaned) < 0) cleaned.reverse();
    return cleaned;
  }

  function shrinkPolyPerEdge(poly, insets) {
    let cur = poly.map(pt => ({ x: pt.x, y: pt.y }));
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const dx = b.x - a.x, dy = b.y - a.y;
      const l = Math.hypot(dx, dy);
      if (l < 1e-4) continue;
      const inx = -dy / l, iny = dx / l;
      const off = insets[i] || 1.2;
      cur = clipPolyHalfPlane(cur, a.x + inx * off, a.y + iny * off, -inx, -iny);
      if (cur.length < 3) return [];
    }
    return cur;
  }

  function polyMinWidthAndAspect(poly) {
    if (!poly || poly.length < 3) return { minDim: 0, maxDim: 0, aspect: 99, ang: 0 };
    let bestMin = Infinity, bestMax = 0, bestAng = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const ca = Math.cos(-ang), sa = Math.sin(-ang);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const q of poly) {
        const rx = q.x * ca - q.y * sa;
        const ry = q.x * sa + q.y * ca;
        if (rx < minX) minX = rx;
        if (rx > maxX) maxX = rx;
        if (ry < minY) minY = ry;
        if (ry > maxY) maxY = ry;
      }
      const w = maxX - minX, h = maxY - minY;
      const mn = Math.min(w, h), mx = Math.max(w, h);
      if (mn < bestMin) {
        bestMin = mn;
        bestMax = mx;
        bestAng = w >= h ? ang : ang + Math.PI * 0.5;
      }
    }
    return { minDim: bestMin, maxDim: bestMax, aspect: bestMax / Math.max(0.1, bestMin), ang: bestAng };
  }

  function distPointToSegSq(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-9) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
    let t = ((px - ax) * dx + (py - ay) * dy) / l2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const cx = ax + t * dx, cy = ay + t * dy;
    return (px - cx) * (px - cx) + (py - cy) * (py - cy);
  }

  function segsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
    const ccw = (p1x, p1y, p2x, p2y, p3x, p3y) => (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
    return ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
           ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy);
  }

  function pointInConvexPoly(px, py, poly) {
    for (let i = 0, n = poly.length; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      if ((b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x) < -1e-4) return false;
    }
    return true;
  }

  function distPolyToSeg(poly, ax, ay, bx, by) {
    if (pointInConvexPoly(ax, ay, poly) || pointInConvexPoly(bx, by, poly)) return 0;
    let minD2 = Infinity;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      if (segsIntersect(p.x, p.y, q.x, q.y, ax, ay, bx, by)) return 0;
      const d1 = distPointToSegSq(p.x, p.y, ax, ay, bx, by);
      const d2 = distPointToSegSq(ax, ay, p.x, p.y, q.x, q.y);
      const d3 = distPointToSegSq(bx, by, p.x, p.y, q.x, q.y);
      if (d1 < minD2) minD2 = d1;
      if (d2 < minD2) minD2 = d2;
      if (d3 < minD2) minD2 = d3;
    }
    return Math.sqrt(minD2);
  }

  function convexPolysOverlap(polyA, polyB, pad = 0) {
    const polys = [polyA, polyB];
    for (let pIdx = 0; pIdx < 2; pIdx++) {
      const poly = polys[pIdx];
      for (let i = 0, n = poly.length; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n];
        const dx = b.x - a.x, dy = b.y - a.y;
        const l = Math.hypot(dx, dy);
        if (l < 1e-6) continue;
        const nx = -dy / l, ny = dx / l;
        let minA = Infinity, maxA = -Infinity;
        for (const q of polyA) {
          const v = q.x * nx + q.y * ny;
          if (v < minA) minA = v;
          if (v > maxA) maxA = v;
        }
        let minB = Infinity, maxB = -Infinity;
        for (const q of polyB) {
          const v = q.x * nx + q.y * ny;
          if (v < minB) minB = v;
          if (v > maxB) maxB = v;
        }
        if (maxA + pad <= minB || maxB + pad <= minA) return false;
      }
    }
    return true;
  }

  // Build clipped Voronoi cells for a set of sites within [-bound, bound]^2
  function buildVoronoiCells(sites, bound = 900) {
    const cells = [];
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i];
      let poly = [
        { x: -bound, y: -bound },
        { x: bound, y: -bound },
        { x: bound, y: bound },
        { x: -bound, y: bound },
      ];
      // Sort neighbors by distance for faster early clipping
      const order = [];
      for (let j = 0; j < sites.length; j++) {
        if (j === i) continue;
        const dx = sites[j].x - s.x, dy = sites[j].y - s.y;
        order.push({ j, d2: dx * dx + dy * dy });
      }
      order.sort((a, b) => a.d2 - b.d2);

      for (let k = 0; k < order.length; k++) {
        const o = sites[order[k].j];
        const mx = (s.x + o.x) * 0.5;
        const my = (s.y + o.y) * 0.5;
        const nx = o.x - s.x;
        const ny = o.y - s.y;
        poly = clipPolyHalfPlane(poly, mx, my, nx, ny);
        if (poly.length < 3) break;
      }
      const clean = cleanPolygonCCW(poly, 0.5, 0.999);
      cells.push(clean || []);
    }
    return cells;
  }

  function buildSegHash(segs, cellSize = 40) {
    const map = new Map();
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const pad = (s.halfW || 2) + 4;
      const x0 = Math.floor((Math.min(s.ax, s.bx) - pad) / cellSize);
      const x1 = Math.floor((Math.max(s.ax, s.bx) + pad) / cellSize);
      const y0 = Math.floor((Math.min(s.ay, s.by) - pad) / cellSize);
      const y1 = Math.floor((Math.max(s.ay, s.by) + pad) / cellSize);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const key = `${gx},${gy}`;
          let arr = map.get(key);
          if (!arr) { arr = []; map.set(key, arr); }
          arr.push(s);
        }
      }
    }
    return {
      cellSize,
      queryBBox(bb, extra = 4) {
        const seen = new Set();
        const res = [];
        const x0 = Math.floor((bb.minX - extra) / cellSize);
        const x1 = Math.floor((bb.maxX + extra) / cellSize);
        const y0 = Math.floor((bb.minY - extra) / cellSize);
        const y1 = Math.floor((bb.maxY + extra) / cellSize);
        for (let gx = x0; gx <= x1; gx++) {
          for (let gy = y0; gy <= y1; gy++) {
            const arr = map.get(`${gx},${gy}`);
            if (!arr) continue;
            for (const s of arr) {
              if (!seen.has(s)) { seen.add(s); res.push(s); }
            }
          }
        }
        return res;
      }
    };
  }

  global.TownGeom = {
    hashSeed,
    createRng,
    signedArea,
    polyCentroid,
    polyBBox,
    clipPolyHalfPlane,
    cleanPolygonCCW,
    shrinkPolyPerEdge,
    polyMinWidthAndAspect,
    distPointToSegSq,
    segsIntersect,
    pointInConvexPoly,
    distPolyToSeg,
    convexPolysOverlap,
    buildVoronoiCells,
    buildSegHash,
  };
})(window);
