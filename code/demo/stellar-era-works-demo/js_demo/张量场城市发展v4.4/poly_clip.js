// Computational Geometry for Authentic Open-Field System (v3.0 — Batch-Parallel Interlocking Furlongs):
// - ZERO rectangular world frame: irregular Voronoi macro-fields clipped by obstacles & organic FBM frontier
// - Batch-parallel strips (4–8 clearly readable strips per furlong, NEVER shredded into hairlines!), then switch angle!
// - Strict aspect ratio control (6:1 ~ 14:1 on flat arable; 3.5:1 ~ 6:1 on slopes/corners; 2–3 wide plots for Demesne)
// - Terrain-curved outer boundaries (never ruler-straight!)
(function () {
  function polyArea(pts) {
    if (!pts || pts.length < 3) return 0;
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      a += p.x * q.y - q.x * p.y;
    }
    return Math.abs(a) * 0.5;
  }

  function polyCentroid(pts) {
    if (!pts || !pts.length) return { x: 0, y: 0 };
    let x = 0, y = 0;
    for (let i = 0; i < pts.length; i++) { x += pts[i].x; y += pts[i].y; }
    return { x: x / pts.length, y: y / pts.length };
  }

  function clipPolyByHalfPlane(poly, ox, oy, nx, ny) {
    if (!poly || poly.length < 3) return [];
    const out = [];
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const da = (a.x - ox) * nx + (a.y - oy) * ny;
      const db = (b.x - ox) * nx + (b.y - oy) * ny;
      if (da >= 0) {
        out.push(a);
        if (db < 0) {
          const t = da / (da - db);
          out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
      } else if (db >= 0) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    return out;
  }

  function insetConvexPoly(poly, margin) {
    if (!poly || poly.length < 3) return poly || [];
    const c = polyCentroid(poly);
    let cur = poly.slice();
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      let nx = -dy / len, ny = dx / len;
      if ((c.x - a.x) * nx + (c.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
      cur = clipPolyByHalfPlane(cur, a.x + nx * margin, a.y + ny * margin, nx, ny);
      if (cur.length < 3) return [];
    }
    return cur;
  }

  function computeVoronoiCell(sites, idx, bounds) {
    const s = sites[idx];
    let poly = [
      { x: -bounds.halfW, y: -bounds.halfH },
      { x: bounds.halfW, y: -bounds.halfH },
      { x: bounds.halfW, y: bounds.halfH },
      { x: -bounds.halfW, y: bounds.halfH },
    ];
    const others = [];
    for (let i = 0; i < sites.length; i++) {
      if (i === idx) continue;
      const o = sites[i];
      others.push({ o, d2: (o.x - s.x) ** 2 + (o.y - s.y) ** 2 });
    }
    others.sort((a, b) => a.d2 - b.d2);
    for (let i = 0; i < others.length; i++) {
      const o = others[i].o;
      const mx = (s.x + o.x) * 0.5, my = (s.y + o.y) * 0.5;
      const dx = s.x - o.x, dy = s.y - o.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      poly = clipPolyByHalfPlane(poly, mx, my, dx / len, dy / len);
      if (poly.length < 3) return [];
    }
    return poly;
  }

  function clipAwayFromCircle(poly, ox, oy, radius) {
    if (!poly || poly.length < 3) return [];
    const c = polyCentroid(poly);
    const dx = c.x - ox, dy = c.y - oy;
    const dist = Math.hypot(dx, dy);
    if (dist < radius * 0.75) return [];
    const nx = dx / (dist || 1), ny = dy / (dist || 1);
    return clipPolyByHalfPlane(poly, ox + nx * radius, oy + ny * radius, nx, ny);
  }

  function slicePolyByCurve(poly, pts, halfWidth) {
    if (!poly || poly.length < 3 || !pts || pts.length < 2) return [poly];
    const c = polyCentroid(poly);
    let bestD = 1e9, bestSeg = 0, bestProj = null;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const vx = b.x - a.x, vy = b.y - a.y;
      const l2 = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((c.x - a.x) * vx + (c.y - a.y) * vy) / l2));
      const px = a.x + t * vx, py = a.y + t * vy;
      const d = Math.hypot(c.x - px, c.y - py);
      if (d < bestD) { bestD = d; bestSeg = i; bestProj = { x: px, y: py }; }
    }
    let maxR = 0;
    for (let i = 0; i < poly.length; i++) {
      const d = Math.hypot(poly[i].x - c.x, poly[i].y - c.y);
      if (d > maxR) maxR = d;
    }
    if (bestD > maxR + halfWidth + 14) return [poly];

    const a = pts[bestSeg], b = pts[bestSeg + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;

    const sideA = clipPolyByHalfPlane(poly, bestProj.x + nx * halfWidth, bestProj.y + ny * halfWidth, nx, ny);
    const sideB = clipPolyByHalfPlane(poly, bestProj.x - nx * halfWidth, bestProj.y - ny * halfWidth, -nx, -ny);
    const res = [];
    if (sideA.length >= 3 && polyArea(sideA) > 2200) res.push(sideA);
    if (sideB.length >= 3 && polyArea(sideB) > 2200) res.push(sideB);
    return res;
  }

  function measurePolyAlongAxis(poly, theta) {
    const ux = Math.cos(theta), uy = Math.sin(theta);
    const vx = -uy, vy = ux;
    let minU = 1e9, maxU = -1e9, minV = 1e9, maxV = -1e9;
    for (let i = 0; i < poly.length; i++) {
      const pu = poly[i].x * ux + poly[i].y * uy;
      const pv = poly[i].x * vx + poly[i].y * vy;
      if (pu < minU) minU = pu; if (pu > maxU) maxU = pu;
      if (pv < minV) minV = pv; if (pv > maxV) maxV = pv;
    }
    return { length: maxU - minU, width: maxV - minV, minU, maxU, minV, maxV };
  }

  // Subdivide large macro-fields into 1–2 Interlocking Furlongs (批量平行然后换方向: 纵/横/斜交错!)
  function splitMacroIntoInterlockingFurlongs(poly, baseTheta, maxFurlongLen, rng) {
    const m = measurePolyAlongAxis(poly, baseTheta);
    const area = polyArea(poly);
    // Only split genuinely large macro-fields so each furlong stays substantial (4–8 clear strips, never tiny fragments!)
    if (area < 34000 && m.length <= maxFurlongLen && m.width <= maxFurlongLen) {
      return [{ poly, theta: baseTheta, isCorner: area < 15000 }];
    }

    const splitAlongU = m.length >= m.width;
    const axisAngle = splitAlongU ? baseTheta : baseTheta + Math.PI * 0.5;
    const ax = Math.cos(axisAngle), ay = Math.sin(axisAngle);
    const minA = splitAlongU ? m.minU : m.minV;
    const maxA = splitAlongU ? m.maxU : m.maxV;
    const midA = minA + (maxA - minA) * (0.43 + rng() * 0.14);
    const gap = 3.2;

    const p1 = clipPolyByHalfPlane(poly, ax * (midA - gap * 0.5), ay * (midA - gap * 0.5), -ax, -ay);
    const p2 = clipPolyByHalfPlane(poly, ax * (midA + gap * 0.5), ay * (midA + gap * 0.5), ax, ay);

    const out = [];
    if (p1.length >= 3 && polyArea(p1) > 4500) {
      out.push({ poly: p1, theta: baseTheta, isCorner: polyArea(p1) < 14000 });
    }
    if (p2.length >= 3 && polyArea(p2) > 4500) {
      // Switch direction cleanly for the neighboring batch: orthogonal (90°) or oblique (45°–70°)!
      const rot = rng() < 0.65 ? (Math.PI * 0.5) : ((rng() < 0.5 ? 1 : -1) * (0.65 + rng() * 0.45));
      out.push({ poly: p2, theta: baseTheta + rot, isCorner: polyArea(p2) < 14000 });
    }
    return out.length ? out : [{ poly, theta: baseTheta, isCorner: false }];
  }

  // Batch-Parallel Open-Field Selion Slicer:
  // - Each Peasant Furlong has ONLY 4 to 7 substantial, crisp parallel strips (NOT 15–20 tiny crowded hairlines!)
  // - Aspect ratio stays cleanly around 6:1 ~ 12:1 on flat arable, 3.5:1 ~ 6:1 on slopes/corners
  // - Lord's Demesne: ONLY 2 to 3 wide prestigious plots!
  function sliceFurlongIntoSelions(poly, theta, opts, rng) {
    if (!poly || poly.length < 3) return [];
    const { tenure, slope = 0, isCorner = false, isModern = false } = opts;

    let useTheta = theta;
    let m = measurePolyAlongAxis(poly, useTheta);
    if (m.length < m.width * 0.68) {
      useTheta = theta + Math.PI * 0.5;
      m = measurePolyAlongAxis(poly, useTheta);
    }

    const vx = -Math.sin(useTheta), vy = Math.cos(useTheta);
    const effLen = Math.max(60, m.length * 0.90);
    const spanV = m.maxV - m.minV;

    let count;
    let balkGap;
    if (tenure === 'demesne') {
      // Lord's Demesne: 2–3 broad plots, never shredded!
      count = Math.max(2, Math.min(3, Math.round(spanV / 75)));
      balkGap = 2.0;
    } else if (isModern) {
      // Modern mechanized blocks: 2–4 wide parcels
      count = Math.max(2, Math.min(4, Math.round(spanV / 82)));
      balkGap = 2.6;
    } else {
      // Peasant Selions: 4–7 clearly readable parallel strips per furlong!
      // On slopes / small corners: even fewer & wider (3–4 strips)!
      const isSlopeOrCorner = slope > 0.28 || isCorner || effLen < 145;
      const targetRatio = isSlopeOrCorner ? (4.5 + rng() * 2.0) : (7.8 + rng() * 3.2); // ~6:1 to 11:1
      const idealW = Math.max(24, effLen / targetRatio);
      const rawCnt = Math.round(spanV / idealW);
      count = isSlopeOrCorner
        ? Math.max(2, Math.min(4, rawCnt))
        : Math.max(4, Math.min(7, rawCnt));
      balkGap = 1.6; // Narrow low grass balk (低矮窄草埂)
    }

    const exactW = spanV / count;
    const rawStrips = [];
    for (let i = 0; i < count; i++) {
      const v0 = m.minV + i * exactW + balkGap * 0.5;
      const v1 = m.minV + (i + 1) * exactW - balkGap * 0.5;
      if (v1 - v0 < 10) continue;
      let sp = clipPolyByHalfPlane(poly, vx * v0, vy * v0, vx, vy);
      sp = clipPolyByHalfPlane(sp, vx * v1, vy * v1, -vx, -vy);
      if (sp.length < 3) continue;
      const sm = measurePolyAlongAxis(sp, useTheta);
      const ar = sm.length / Math.max(1, sm.width);
      if (polyArea(sp) < 420 || ar > 15.0) continue;
      rawStrips.push({ poly: sp, theta: useTheta, length: sm.length, width: sm.width, aspectRatio: ar });
    }
    return rawStrips;
  }

  function bendPolyEdgesByTerrain(poly, seed, amp = 7.5) {
    if (!poly || poly.length < 3) return poly || [];
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const segs = Math.max(1, Math.min(5, Math.floor(len / 60)));
      const nx = -(b.y - a.y) / (len || 1), ny = (b.x - a.x) / (len || 1);
      for (let s = 0; s < segs; s++) {
        const t = s / segs;
        let px = a.x + (b.x - a.x) * t;
        let py = a.y + (b.y - a.y) * t;
        if (s > 0) {
          const n = window.FarmNoise.fbm2D((px + 5000) * 0.007, (py + 5000) * 0.007, seed + 401, 2) - 0.5;
          const fade = Math.sin(t * Math.PI);
          px += nx * n * amp * 2 * fade;
          py += ny * n * amp * 2 * fade;
        }
        out.push({ x: px, y: py });
      }
    }
    return out;
  }

  function pointInConvexPoly(px, py, poly) {
    if (!poly || poly.length < 3) return false;
    let sign = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const cross = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
      if (Math.abs(cross) < 1e-6) continue;
      const s = cross > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (sign !== s) return false;
    }
    return true;
  }

  window.PolyClip = {
    polyArea,
    polyCentroid,
    clipPolyByHalfPlane,
    insetConvexPoly,
    computeVoronoiCell,
    clipAwayFromCircle,
    slicePolyByCurve,
    measurePolyAlongAxis,
    splitMacroIntoInterlockingFurlongs,
    sliceFurlongIntoSelions,
    bendPolyEdgesByTerrain,
    pointInConvexPoly,
  };
})();
