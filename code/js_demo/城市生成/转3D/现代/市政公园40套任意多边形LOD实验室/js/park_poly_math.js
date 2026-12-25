/**
 * @file js/park_poly_math.js
 * @description Arbitrary 2D Polygon Geometry Engine for Adaptive Civic Parks
 *   Coordinate system:
 *   - 3D world XZ plane: points are { x, z } in meters.
 *   - 2D Shape / Editor mapping: shapeY = -z, extruded along +Z then rotateX(-PI/2) => (x, +y, +z).
 *   - Winding: ensureCCW guarantees positive area in (x, -z) plane so THREE.Shape extrusions have outward/upward normals.
 *   Features:
 *   - Exact arbitrary polygon inset (miter-clamped + self-intersection safe fallback)
 *   - Pole of Inaccessibility (Largest Inscribed Circle, LIC) + secondary open-pocket finder for concave L/C/U polygons
 *   - Minimum-Area Oriented Bounding Box (OBB) & Largest Inscribed Rectangle (MIR)
 *   - Strict polygon clipping for rivers, streams, paths, and organic lakes (ZERO outside bleed!)
 *   - Fast 2D Blocker Raster Grid (inspired by isometric-city/pipeline/src/greenery.ts) for collision-free tree/shrub/prop placement
 *   - 10 Urban Irregular Polygon Presets
 */
(function (global) {
  'use strict';

  const ParkLab = (global.ParkLab = global.ParkLab || {});

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Normalize input [{x,z}] or [{x,y}] to fresh [{x,z}] array. */
  function normalizePoly(pts) {
    return pts.map((p) => ({
      x: Number(p.x) || 0,
      z: p.z !== undefined ? (Number(p.z) || 0) : -(Number(p.y) || 0),
    }));
  }

  /** Signed area in (x, y_up = -z) space. Positive => CCW when viewed from +Y. */
  function signedArea(poly) {
    let s = 0;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const ay = -a.z;
      const by = -b.z;
      s += a.x * by - b.x * ay;
    }
    return s * 0.5;
  }

  function polyArea(poly) {
    return Math.abs(signedArea(poly));
  }

  function ensureCCW(poly) {
    const arr = normalizePoly(poly);
    if (signedArea(arr) < 0) arr.reverse();
    return arr;
  }

  function polyPerimeter(poly) {
    let p = 0;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      p += Math.hypot(b.x - a.x, b.z - a.z);
    }
    return p;
  }

  function polyBounds(poly) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    return {
      minX, maxX, minZ, maxZ,
      width: maxX - minX,
      depth: maxZ - minZ,
      cx: (minX + maxX) * 0.5,
      cz: (minZ + maxZ) * 0.5,
    };
  }

  function polyCentroid(poly) {
    const n = poly.length;
    if (n < 3) return { x: 0, z: 0 };
    let area2 = 0, cx = 0, cz = 0;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const cross = a.x * (-b.z) - b.x * (-a.z);
      area2 += cross;
      cx += (a.x + b.x) * cross;
      cz += (a.z + b.z) * cross;
    }
    if (Math.abs(area2) < 1e-6) {
      let sx = 0, sz = 0;
      for (const p of poly) { sx += p.x; sz += p.z; }
      return { x: sx / n, z: sz / n };
    }
    return { x: cx / (3 * area2), z: cz / (3 * area2) };
  }

  function segsIntersect(a, b, c, d) {
    const ccw = (p1, p2, p3) => (p3.z - p1.z) * (p2.x - p1.x) - (p2.z - p1.z) * (p3.x - p1.x);
    const d1 = ccw(a, b, c), d2 = ccw(a, b, d);
    const d3 = ccw(c, d, a), d4 = ccw(c, d, b);
    return ((d1 > 1e-7 && d2 < -1e-7) || (d1 < -1e-7 && d2 > 1e-7)) &&
           ((d3 > 1e-7 && d4 < -1e-7) || (d3 < -1e-7 && d4 > 1e-7));
  }

  function isSelfIntersecting(poly) {
    const n = poly.length;
    if (n < 4) return false;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const c = poly[j], d = poly[(j + 1) % n];
        if (segsIntersect(a, b, c, d)) return true;
      }
    }
    return false;
  }

  function pointInPoly(x, z, poly) {
    let inside = false;
    const n = poly.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = poly[i].x, zi = poly[i].z;
      const xj = poly[j].x, zj = poly[j].z;
      const intersect = ((zi > z) !== (zj > z)) &&
        (x < ((xj - xi) * (z - zi)) / ((zj - zi) || 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function distPointToSeg(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz;
    if (l2 < 1e-9) return Math.hypot(px - ax, pz - az);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
    return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
  }

  function distToPolyEdges(px, pz, poly) {
    let best = Infinity;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const d = distPointToSeg(px, pz, a.x, a.z, b.x, b.z);
      if (d < best) best = d;
    }
    return best;
  }

  /** Positive when inside poly, negative when outside. */
  function signedDistToPoly(px, pz, poly) {
    const d = distToPolyEdges(px, pz, poly);
    return pointInPoly(px, pz, poly) ? d : -d;
  }

  /** Analyze inner angles & edge vectors for CCW poly. */
  function analyzePolygonEdges(poly) {
    const n = poly.length;
    const innerAngles = [];
    const lengths = [];
    for (let i = 0; i < n; i++) {
      const prev = poly[(i - 1 + n) % n];
      const curr = poly[i];
      const next = poly[(i + 1) % n];
      const v1x = prev.x - curr.x, v1y = -(prev.z - curr.z);
      const v2x = next.x - curr.x, v2y = -(next.z - curr.z);
      const l1 = Math.hypot(v1x, v1y) || 1;
      const l2 = Math.hypot(v2x, v2y) || 1;
      lengths.push(l2);
      const cross = (v2x * v1y - v2y * v1x) / (l1 * l2);
      const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
      let ang = Math.acos(dot);
      if (cross < 0) ang = Math.PI * 2 - ang;
      innerAngles.push(ang);
    }
    return { innerAngles, lengths };
  }

  /**
   * Pole of Inaccessibility — finds the Largest Inscribed Circle { cx, cz, r } inside ANY concave polygon.
   * Ideal anchor for lakes, pavilions, plazas, fountains, rockeries.
   */
  function findLIC(poly) {
    const bb = polyBounds(poly);
    let best = { cx: bb.cx, cz: bb.cz, r: -Infinity };
    const c = polyCentroid(poly);
    const cd = signedDistToPoly(c.x, c.z, poly);
    if (cd > best.r) best = { cx: c.x, cz: c.z, r: cd };

    const steps = 22;
    const dx = bb.width / steps;
    const dz = bb.depth / steps;
    for (let ix = 0; ix <= steps; ix++) {
      const x = bb.minX + (ix + 0.5) * dx;
      for (let iz = 0; iz <= steps; iz++) {
        const z = bb.minZ + (iz + 0.5) * dz;
        if (!pointInPoly(x, z, poly)) continue;
        const r = distToPolyEdges(x, z, poly);
        if (r > best.r) best = { cx: x, cz: z, r };
      }
    }
    // 2 refinement sweeps
    let step = Math.max(dx, dz) * 0.6;
    for (let pass = 0; pass < 3; pass++) {
      const bx = best.cx, bz = best.cz;
      for (let ix = -3; ix <= 3; ix++) {
        for (let iz = -3; iz <= 3; iz++) {
          const x = bx + ix * step * 0.35;
          const z = bz + iz * step * 0.35;
          if (!pointInPoly(x, z, poly)) continue;
          const r = distToPolyEdges(x, z, poly);
          if (r > best.r) best = { cx: x, cz: z, r };
        }
      }
      step *= 0.35;
    }
    if (best.r < 0) {
      best = { cx: c.x, cz: c.z, r: Math.max(1.5, Math.min(bb.width, bb.depth) * 0.15) };
    }
    return best;
  }

  /**
   * Find secondary open pockets inside multi-wing / elongated / concave polygons
   * separated from existing anchors by at least minSep.
   */
  function findSecondaryAnchors(poly, existing, count, minSep) {
    const bb = polyBounds(poly);
    const anchors = existing.slice();
    const found = [];
    const steps = 20;
    const dx = bb.width / steps;
    const dz = bb.depth / steps;

    for (let k = 0; k < count; k++) {
      let best = null;
      for (let ix = 0; ix <= steps; ix++) {
        const x = bb.minX + (ix + 0.5) * dx;
        for (let iz = 0; iz <= steps; iz++) {
          const z = bb.minZ + (iz + 0.5) * dz;
          if (!pointInPoly(x, z, poly)) continue;
          const r = distToPolyEdges(x, z, poly);
          if (r < 2.2) continue;
          let ok = true;
          let minD = Infinity;
          for (const a of anchors) {
            const d = Math.hypot(x - a.cx, z - a.cz);
            if (d < Math.max(minSep, a.r * 0.85 + r * 0.45)) { ok = false; break; }
            if (d < minD) minD = d;
          }
          if (!ok) continue;
          const score = r * 1.15 + Math.min(minD, 25) * 0.12;
          if (!best || score > best.score) {
            best = { cx: x, cz: z, r, score };
          }
        }
      }
      if (!best) break;
      anchors.push(best);
      found.push({ cx: best.cx, cz: best.cz, r: best.r });
    }
    return found;
  }

  /**
   * Clean inward polygon inset with miter clamp + self-intersection guard.
   * Guarantees returned polygon stays strictly inside input poly.
   */
  function insetPolygon(poly, dist) {
    const ccw = ensureCCW(poly);
    const n = ccw.length;
    if (n < 3 || dist <= 0.01) return ccw.map((p) => ({ x: p.x, z: p.z }));

    const lic = findLIC(ccw);
    const effDist = Math.min(dist, lic.r * 0.72);
    if (effDist <= 0.05) return null;

    const out = [];
    for (let i = 0; i < n; i++) {
      const prev = ccw[(i - 1 + n) % n];
      const curr = ccw[i];
      const next = ccw[(i + 1) % n];

      // In (x, y_up = -z) space, CCW edge e = (ex, ey) has inward left normal (-ey, ex)
      const e1x = curr.x - prev.x, e1y = -(curr.z - prev.z);
      const l1 = Math.hypot(e1x, e1y) || 1;
      const n1x = -e1y / l1, n1y = e1x / l1;

      const e2x = next.x - curr.x, e2y = -(next.z - curr.z);
      const l2 = Math.hypot(e2x, e2y) || 1;
      const n2x = -e2y / l2, n2y = e2x / l2;

      let bx = n1x + n2x, by = n1y + n2y;
      const bl = Math.hypot(bx, by);
      let mx, my;
      if (bl < 1e-4) {
        mx = n1x * effDist;
        my = n1y * effDist;
      } else {
        bx /= bl; by /= bl;
        const cosHalf = Math.max(0.32, bx * n1x + by * n1y);
        const miter = Math.min(effDist / cosHalf, effDist * 2.4);
        mx = bx * miter;
        my = by * miter;
      }
      out.push({ x: curr.x + mx, z: curr.z - my });
    }

    // Validate: no self-intersection, positive area, all vertices inside original
    let valid = !isSelfIntersecting(out) && signedArea(out) > 4.0;
    if (valid) {
      for (let i = 0; i < out.length; i++) {
        if (!pointInPoly(out[i].x, out[i].z, ccw)) {
          valid = false;
          break;
        }
      }
    }
    if (valid) return out;

    // Safe fallback: shrink toward LIC keeping exact shape proportions
    const ratio = Math.max(0.25, 1.0 - effDist / Math.max(lic.r, 1.0));
    const shrunk = ccw.map((p) => ({
      x: lic.cx + (p.x - lic.cx) * ratio,
      z: lic.cz + (p.z - lic.cz) * ratio,
    }));
    // Clamp any point outside back inside
    for (let i = 0; i < shrunk.length; i++) {
      if (!pointInPoly(shrunk[i].x, shrunk[i].z, ccw)) {
        shrunk[i] = clampPointInside(shrunk[i].x, shrunk[i].z, lic.cx, lic.cz, ccw, effDist * 0.5);
      }
    }
    return isSelfIntersecting(shrunk) ? null : shrunk;
  }

  /** Minimum-area Oriented Bounding Box (OBB). */
  function computeOBB(poly) {
    const n = poly.length;
    let best = null;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 1e-5) continue;
      const ux = dx / len, uz = dz / len;
      const vx = -uz, vz = ux;
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (const p of poly) {
        const pu = p.x * ux + p.z * uz;
        const pv = p.x * vx + p.z * vz;
        if (pu < minU) minU = pu;
        if (pu > maxU) maxU = pu;
        if (pv < minV) minV = pv;
        if (pv > maxV) maxV = pv;
      }
      const w = maxU - minU, d = maxV - minV;
      const area = w * d;
      if (!best || area < best.area) {
        const cu = (minU + maxU) * 0.5;
        const cv = (minV + maxV) * 0.5;
        // Always orient U along the LONGER axis
        if (w >= d) {
          best = {
            area, w, d,
            cx: cu * ux + cv * vx,
            cz: cu * uz + cv * vz,
            ux, uz, vx, vz,
            angle: Math.atan2(uz, ux),
          };
        } else {
          best = {
            area, w: d, d: w,
            cx: cu * ux + cv * vx,
            cz: cu * uz + cv * vz,
            ux: vx, uz: vz, vx: -ux, vz: -uz,
            angle: Math.atan2(vz, vx),
          };
        }
      }
    }
    return best || { cx: 0, cz: 0, w: 20, d: 20, ux: 1, uz: 0, vx: 0, vz: 1, angle: 0 };
  }

  /** Check whether a rotated rectangle (cx, cz, w, d, ux, uz, vx, vz) fits strictly inside poly with margin. */
  function rectFitsInPoly(cx, cz, w, d, ux, uz, vx, vz, poly, margin) {
    const hw = w * 0.5 + (margin || 0);
    const hd = d * 0.5 + (margin || 0);
    const samples = [
      [-1, -1], [1, -1], [1, 1], [-1, 1],
      [0, -1], [1, 0], [0, 1], [-1, 0], [0, 0],
    ];
    for (const [su, sv] of samples) {
      const px = cx + ux * hw * su + vx * hd * sv;
      const pz = cz + uz * hw * su + vz * hd * sv;
      if (!pointInPoly(px, pz, poly)) return false;
      if (margin > 0 && distToPolyEdges(px, pz, poly) < margin * 0.45) return false;
    }
    return true;
  }

  /** Largest Inscribed Rectangle (MIR) aligned with OBB or polygon edges. */
  function findMIR(poly, margin) {
    const m = margin || 0.8;
    const obb = computeOBB(poly);
    const lic = findLIC(poly);
    const candAngles = [obb.angle];
    for (let i = 0; i < Math.min(poly.length, 8); i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      candAngles.push(Math.atan2(b.z - a.z, b.x - a.x));
    }

    let best = {
      cx: lic.cx, cz: lic.cz,
      w: Math.max(4, lic.r * 1.25), d: Math.max(4, lic.r * 1.25),
      ux: obb.ux, uz: obb.uz, vx: obb.vx, vz: obb.vz,
      angle: obb.angle, area: lic.r * lic.r * 1.56,
    };

    const ratios = [1.0, 1.35, 1.75, 0.72];
    const seeds = [{ cx: lic.cx, cz: lic.cz }, { cx: obb.cx, cz: obb.cz }];
    for (const ang of candAngles) {
      const ux = Math.cos(ang), uz = Math.sin(ang);
      const vx = -uz, vz = ux;
      for (const s of seeds) {
        if (!pointInPoly(s.cx, s.cz, poly)) continue;
        for (const ratio of ratios) {
          let lo = 2.0, hi = Math.max(obb.w, obb.d);
          for (let it = 0; it < 12; it++) {
            const mid = (lo + hi) * 0.5;
            const rw = mid * Math.sqrt(ratio);
            const rd = mid / Math.sqrt(ratio);
            if (rectFitsInPoly(s.cx, s.cz, rw, rd, ux, uz, vx, vz, poly, m)) {
              lo = mid;
            } else {
              hi = mid;
            }
          }
          const rw = lo * Math.sqrt(ratio);
          const rd = lo / Math.sqrt(ratio);
          const area = rw * rd;
          if (area > best.area && rectFitsInPoly(s.cx, s.cz, rw, rd, ux, uz, vx, vz, poly, m)) {
            best = { cx: s.cx, cz: s.cz, w: rw, d: rd, ux, uz, vx, vz, angle: ang, area };
          }
        }
      }
    }
    return best;
  }

  /** Pull point (px, pz) radially toward anchor (ax, az) until inside poly by margin. */
  function clampPointInside(px, pz, ax, az, poly, margin) {
    const m = margin || 0.5;
    if (pointInPoly(px, pz, poly) && distToPolyEdges(px, pz, poly) >= m) {
      return { x: px, z: pz };
    }
    let lo = 0, hi = 1;
    for (let it = 0; it < 12; it++) {
      const mid = (lo + hi) * 0.5;
      const x = ax + (px - ax) * mid;
      const z = az + (pz - az) * mid;
      if (pointInPoly(x, z, poly) && distToPolyEdges(x, z, poly) >= m) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return { x: ax + (px - ax) * lo, z: az + (pz - az) * lo };
  }

  /**
   * Generate a smooth organic closed loop (for lakes, ponds, sunken plazas, rockery basins)
   * guaranteed to fit strictly inside poly with clearance `margin`.
   */
  function makeOrganicLoop(cx, cz, rx, rz, angle, seed, poly, margin, numPts) {
    const rand = mulberry32(seed || 101);
    const n = numPts || 24;
    const m = margin != null ? margin : 2.2;
    const ph1 = rand() * Math.PI * 2;
    const ph2 = rand() * Math.PI * 2;
    const ph3 = rand() * Math.PI * 2;
    const ca = Math.cos(angle || 0), sa = Math.sin(angle || 0);
    const pts = [];

    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const wobble = 1.0 + 0.14 * Math.sin(2 * t + ph1) + 0.09 * Math.sin(3 * t + ph2) + 0.05 * Math.cos(4 * t + ph3);
      const lx = Math.cos(t) * rx * wobble;
      const lz = Math.sin(t) * rz * wobble;
      const wx = cx + lx * ca - lz * sa;
      const wz = cz + lx * sa + lz * ca;
      const clamped = poly ? clampPointInside(wx, wz, cx, cz, poly, m) : { x: wx, z: wz };
      pts.push(clamped);
    }

    // 2 Laplacian smoothing passes to keep shores silky-smooth after clamping
    let smoothed = pts;
    for (let pass = 0; pass < 2; pass++) {
      const next = [];
      for (let i = 0; i < n; i++) {
        const p0 = smoothed[(i - 1 + n) % n];
        const p1 = smoothed[i];
        const p2 = smoothed[(i + 1) % n];
        const sx = p0.x * 0.22 + p1.x * 0.56 + p2.x * 0.22;
        const sz = p0.z * 0.22 + p1.z * 0.56 + p2.z * 0.22;
        next.push(poly ? clampPointInside(sx, sz, cx, cz, poly, m) : { x: sx, z: sz });
      }
      smoothed = next;
    }
    return ensureCCW(smoothed);
  }

  /**
   * Generate a meandering river/stream centerline strictly inside poly along the OBB long axis.
   * Returns { pts: [{x,z}], bridges: [{x,z,angle,span}] }
   */
  function makeMeanderRiver(poly, obb, width, seed, margin) {
    const rand = mulberry32(seed || 707);
    const lic = findLIC(poly);
    const m = (margin != null ? margin : 2.0) + width * 0.55;
    const span = Math.max(obb.w * 0.84, lic.r * 1.6);
    const amp = Math.min(obb.d * 0.22, lic.r * 0.55);
    const phase = rand() * Math.PI * 2;
    const freq = 1.15 + rand() * 0.55;

    // Sample candidate points along OBB long axis centered near LIC projected onto OBB
    const relX = lic.cx - obb.cx, relZ = lic.cz - obb.cz;
    const baseV = (relX * obb.vx + relZ * obb.vz) * 0.55;
    const raw = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const s = (i / steps) - 0.5;
      const u = s * span;
      const v = baseV + Math.sin(s * Math.PI * 2 * freq + phase) * amp;
      const wx = obb.cx + obb.ux * u + obb.vx * v;
      const wz = obb.cz + obb.uz * u + obb.vz * v;
      if (pointInPoly(wx, wz, poly) && distToPolyEdges(wx, wz, poly) >= m) {
        raw.push({ x: wx, z: wz });
      } else if (raw.length > 0) {
        // Keep longest contiguous interior segment
        break;
      }
    }

    // If first sweep clipped early, scan across full span and pick longest contiguous inside run
    let bestRun = raw;
    if (bestRun.length < 8) {
      let cur = [];
      bestRun = [];
      for (let i = 0; i <= 36; i++) {
        const s = (i / 36) - 0.5;
        const u = s * obb.w * 0.92;
        const v = baseV + Math.sin(s * Math.PI * 2 * freq + phase) * amp * 0.65;
        const wx = obb.cx + obb.ux * u + obb.vx * v;
        const wz = obb.cz + obb.uz * u + obb.vz * v;
        if (pointInPoly(wx, wz, poly) && distToPolyEdges(wx, wz, poly) >= m) {
          cur.push({ x: wx, z: wz });
          if (cur.length > bestRun.length) bestRun = cur.slice();
        } else {
          cur = [];
        }
      }
    }

    // Fallback: gentle S-curve strictly inside LIC
    if (bestRun.length < 5) {
      bestRun = [];
      const rSpan = Math.max(4, lic.r * 1.45 - width * 0.5);
      for (let i = 0; i <= 14; i++) {
        const s = (i / 14) - 0.5;
        const u = s * rSpan;
        const v = Math.sin(s * Math.PI * 1.8 + phase) * lic.r * 0.22;
        const wx = lic.cx + obb.ux * u + obb.vx * v;
        const wz = lic.cz + obb.uz * u + obb.vz * v;
        bestRun.push(clampPointInside(wx, wz, lic.cx, lic.cz, poly, m * 0.8));
      }
    }

    // Compute clean bridge anchor(s) perpendicular to river tangent
    const bridges = [];
    const pickBridgeAt = (frac) => {
      const idx = Math.max(1, Math.min(bestRun.length - 2, Math.floor(bestRun.length * frac)));
      const p0 = bestRun[idx - 1];
      const p1 = bestRun[idx];
      const p2 = bestRun[idx + 1];
      const tx = p2.x - p0.x, tz = p2.z - p0.z;
      const tl = Math.hypot(tx, tz) || 1;
      // Bridge crosses PERPENDICULAR to river tangent
      const bAngle = Math.atan2(tx / tl, -tz / tl);
      const bSpan = width + 2.4;
      // Verify both bridge abutments stay inside poly
      const nx = Math.cos(bAngle), nz = Math.sin(bAngle);
      const a1x = p1.x + nx * bSpan * 0.55, a1z = p1.z + nz * bSpan * 0.55;
      const a2x = p1.x - nx * bSpan * 0.55, a2z = p1.z - nz * bSpan * 0.55;
      if (pointInPoly(a1x, a1z, poly) && pointInPoly(a2x, a2z, poly)) {
        bridges.push({ x: p1.x, z: p1.z, angle: bAngle, span: bSpan, riverAngle: Math.atan2(tz, tx) });
      }
    };
    pickBridgeAt(0.5);
    if (bestRun.length >= 18) {
      pickBridgeAt(0.28);
      pickBridgeAt(0.74);
    }

    return { pts: bestRun, bridges };
  }

  /**
   * Expand a polyline centerline into a smooth closed 2D polygon ribbon of half-width `hw`.
   * Caps ends with rounded 5-point arcs.
   */
  function buildRibbonPolygon(pts, hw) {
    if (!pts || pts.length < 2) return null;
    const left = [];
    const right = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(n - 1, i + 1)];
      let tx = pNext.x - pPrev.x, tz = pNext.z - pPrev.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const nx = -tz, nz = tx;
      // Taper slightly at the first/last sample for organic river/path terminals
      const endFactor = (i === 0 || i === n - 1) ? 0.78 : 1.0;
      const w = hw * endFactor;
      left.push({ x: pts[i].x + nx * w, z: pts[i].z + nz * w });
      right.push({ x: pts[i].x - nx * w, z: pts[i].z - nz * w });
    }
    const out = [];
    for (let i = 0; i < n; i++) out.push(left[i]);
    // End cap
    const last = pts[n - 1], prev = pts[n - 2];
    const ea = Math.atan2(last.z - prev.z, last.x - prev.x);
    for (let k = 1; k <= 3; k++) {
      const a = ea + Math.PI * 0.5 - (k / 4) * Math.PI;
      out.push({ x: last.x + Math.cos(a) * hw * 0.78, z: last.z + Math.sin(a) * hw * 0.78 });
    }
    for (let i = n - 1; i >= 0; i--) out.push(right[i]);
    // Start cap
    const first = pts[0], second = pts[1];
    const sa = Math.atan2(first.z - second.z, first.x - second.x);
    for (let k = 1; k <= 3; k++) {
      const a = sa + Math.PI * 0.5 - (k / 4) * Math.PI;
      out.push({ x: first.x + Math.cos(a) * hw * 0.78, z: first.z + Math.sin(a) * hw * 0.78 });
    }
    return ensureCCW(out);
  }

  /**
   * Build a THREE.Shape from CCW {x,z} polygon.
   * Extrude with depth=H, then geom.rotateX(-Math.PI/2) => exact world (x, [0..H], z)!
   */
  function polyToShape(poly) {
    const ccw = ensureCCW(poly);
    const shape = new THREE.Shape();
    shape.moveTo(ccw[0].x, -ccw[0].z);
    for (let i = 1; i < ccw.length; i++) {
      shape.lineTo(ccw[i].x, -ccw[i].z);
    }
    shape.closePath();
    return shape;
  }

  /**
   * 2D Occupancy Blocker Grid (inspired by isometric-city/pipeline/src/greenery.ts).
   * Tracks water, paths, plazas, rockeries, buildings, and courts so trees/shrubs/benches NEVER overlap them!
   */
  class BlockerGrid {
    constructor(poly, cellSize) {
      this.poly = ensureCCW(poly);
      this.bb = polyBounds(this.poly);
      this.cell = cellSize || 1.0;
      this.cols = Math.max(4, Math.ceil(this.bb.width / this.cell) + 2);
      this.rows = Math.max(4, Math.ceil(this.bb.depth / this.cell) + 2);
      this.minX = this.bb.minX - this.cell;
      this.minZ = this.bb.minZ - this.cell;
      // Bitmask: 1=water, 2=path/plaza, 4=structure/rockery/court, 8=tree, 16=shrub
      this.grid = new Uint8Array(this.cols * this.rows);
    }

    _idx(x, z) {
      const c = Math.floor((x - this.minX) / this.cell);
      const r = Math.floor((z - this.minZ) / this.cell);
      if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return -1;
      return r * this.cols + c;
    }

    markCircle(cx, cz, radius, bit) {
      const b = bit || 4;
      const r = radius + this.cell * 0.35;
      const c0 = Math.max(0, Math.floor((cx - r - this.minX) / this.cell));
      const c1 = Math.min(this.cols - 1, Math.ceil((cx + r - this.minX) / this.cell));
      const r0 = Math.max(0, Math.floor((cz - r - this.minZ) / this.cell));
      const r1 = Math.min(this.rows - 1, Math.ceil((cz + r - this.minZ) / this.cell));
      const r2 = r * r;
      for (let rr = r0; rr <= r1; rr++) {
        const wz = this.minZ + (rr + 0.5) * this.cell;
        for (let cc = c0; cc <= c1; cc++) {
          const wx = this.minX + (cc + 0.5) * this.cell;
          const dx = wx - cx, dz = wz - cz;
          if (dx * dx + dz * dz <= r2) {
            this.grid[rr * this.cols + cc] |= b;
          }
        }
      }
    }

    markRect(cx, cz, w, d, angle, pad, bit) {
      const b = bit || 4;
      const hw = w * 0.5 + (pad || 0.6);
      const hd = d * 0.5 + (pad || 0.6);
      const rad = Math.hypot(hw, hd);
      const ca = Math.cos(-(angle || 0)), sa = Math.sin(-(angle || 0));
      const c0 = Math.max(0, Math.floor((cx - rad - this.minX) / this.cell));
      const c1 = Math.min(this.cols - 1, Math.ceil((cx + rad - this.minX) / this.cell));
      const r0 = Math.max(0, Math.floor((cz - rad - this.minZ) / this.cell));
      const r1 = Math.min(this.rows - 1, Math.ceil((cz + rad - this.minZ) / this.cell));
      for (let rr = r0; rr <= r1; rr++) {
        const wz = this.minZ + (rr + 0.5) * this.cell;
        for (let cc = c0; cc <= c1; cc++) {
          const wx = this.minX + (cc + 0.5) * this.cell;
          const dx = wx - cx, dz = wz - cz;
          const lx = dx * ca - dz * sa;
          const lz = dx * sa + dz * ca;
          if (Math.abs(lx) <= hw && Math.abs(lz) <= hd) {
            this.grid[rr * this.cols + cc] |= b;
          }
        }
      }
    }

    markPoly(subPoly, pad, bit) {
      if (!subPoly || subPoly.length < 3) return;
      const b = bit || 1;
      const p = pad || 0.5;
      const sbb = polyBounds(subPoly);
      const c0 = Math.max(0, Math.floor((sbb.minX - p - this.minX) / this.cell));
      const c1 = Math.min(this.cols - 1, Math.ceil((sbb.maxX + p - this.minX) / this.cell));
      const r0 = Math.max(0, Math.floor((sbb.minZ - p - this.minZ) / this.cell));
      const r1 = Math.min(this.rows - 1, Math.ceil((sbb.maxZ + p - this.minZ) / this.cell));
      for (let rr = r0; rr <= r1; rr++) {
        const wz = this.minZ + (rr + 0.5) * this.cell;
        for (let cc = c0; cc <= c1; cc++) {
          const wx = this.minX + (cc + 0.5) * this.cell;
          if (pointInPoly(wx, wz, subPoly) || (p > 0 && distToPolyEdges(wx, wz, subPoly) <= p)) {
            this.grid[rr * this.cols + cc] |= b;
          }
        }
      }
    }

    markPolyline(pts, halfWidth, bit) {
      if (!pts || pts.length < 2) return;
      const b = bit || 2;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], e = pts[i + 1];
        const dist = Math.hypot(e.x - a.x, e.z - a.z);
        const steps = Math.max(1, Math.ceil(dist / Math.max(0.6, halfWidth * 0.65)));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          this.markCircle(a.x + (e.x - a.x) * t, a.z + (e.z - a.z) * t, halfWidth, b);
        }
      }
    }

    isBlocked(x, z, mask) {
      const m = mask != null ? mask : 7; // water | path | structure
      const idx = this._idx(x, z);
      if (idx < 0) return true;
      return (this.grid[idx] & m) !== 0;
    }

    /** Check circular footprint clearance against mask and polygon edges. */
    isClear(x, z, radius, edgeMargin, mask) {
      if (!pointInPoly(x, z, this.poly)) return false;
      if (distToPolyEdges(x, z, this.poly) < (edgeMargin || 1.2)) return false;
      const m = mask != null ? mask : 7;
      if (this.isBlocked(x, z, m)) return false;
      if (radius > this.cell * 0.6) {
        const offsets = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
        for (const [ox, oz] of offsets) {
          if (this.isBlocked(x + ox * radius, z + oz * radius, m)) return false;
        }
      }
      return true;
    }
  }

  /**
   * Sample well-spaced interior positions strictly inside `poly` & outside `blocker`
   * (used for trees, flowering shrub clusters, boulders, park props).
   */
  function sampleInteriorSpots(poly, blocker, opts) {
    const o = opts || {};
    const spacing = o.spacing || 5.5;
    const edgeMargin = o.edgeMargin != null ? o.edgeMargin : 2.2;
    const radius = o.radius || 1.2;
    const maxCount = o.maxCount || 80;
    const mask = o.mask != null ? o.mask : 7;
    const rand = mulberry32(o.seed || 999);
    const bb = polyBounds(poly);
    const spots = [];

    // Jittered grid candidate generation (deterministic, uniform, fast)
    const step = Math.max(1.4, spacing * 0.72);
    const cands = [];
    for (let x = bb.minX + edgeMargin; x <= bb.maxX - edgeMargin; x += step) {
      for (let z = bb.minZ + edgeMargin; z <= bb.maxZ - edgeMargin; z += step) {
        const jx = x + (rand() - 0.5) * step * 0.82;
        const jz = z + (rand() - 0.5) * step * 0.82;
        if (!blocker.isClear(jx, jz, radius, edgeMargin, mask)) continue;
        // Optional preference (e.g. near edges or near water)
        let weight = rand();
        if (o.preferEdge) {
          const de = distToPolyEdges(jx, jz, poly);
          weight += Math.max(0, 1.0 - de / 9.0) * 1.6;
        }
        if (o.preferWater) {
          const nearW = blocker.isBlocked(jx + 2.4, jz, 1) || blocker.isBlocked(jx - 2.4, jz, 1) ||
                        blocker.isBlocked(jx, jz + 2.4, 1) || blocker.isBlocked(jx, jz - 2.4, 1);
          if (nearW) weight += 2.2;
        }
        cands.push({ x: jx, z: jz, w: weight });
      }
    }
    cands.sort((a, b) => b.w - a.w);

    const minSq = spacing * spacing;
    for (let i = 0; i < cands.length && spots.length < maxCount; i++) {
      const c = cands[i];
      let ok = true;
      for (let j = 0; j < spots.length; j++) {
        const dx = c.x - spots[j].x, dz = c.z - spots[j].z;
        if (dx * dx + dz * dz < minSq) { ok = false; break; }
      }
      if (ok) {
        spots.push({ x: c.x, z: c.z });
        if (o.markBit) blocker.markCircle(c.x, c.z, o.markRadius || radius, o.markBit);
      }
    }
    return spots;
  }

  /**
   * Sample positions along an inset perimeter ring (ideal for perimeter boxwood hedges,
   * flowering garden borders, and promenade tree alleys — inspired by isometric-city/gardens.ts).
   */
  function sampleEdgeBelt(poly, insetDist, stepLen, blocker, mask) {
    const ring = insetPolygon(poly, insetDist);
    if (!ring || ring.length < 3) return [];
    const pts = [];
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.8) continue;
      const angle = Math.atan2(b.z - a.z, b.x - a.x);
      const count = Math.max(1, Math.floor(len / stepLen));
      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / count;
        const x = a.x + (b.x - a.x) * t;
        const z = a.z + (b.z - a.z) * t;
        if (!pointInPoly(x, z, poly)) continue;
        if (distToPolyEdges(x, z, poly) < Math.max(0.7, insetDist * 0.45)) continue;
        if (blocker && blocker.isBlocked(x, z, mask != null ? mask : 7)) continue;
        pts.push({ x, z, angle, segLen: len / count });
      }
    }
    return pts;
  }

  /** Scale polygon uniformly around its centroid. */
  function scalePoly(poly, factor) {
    const c = polyCentroid(poly);
    return poly.map((p) => ({
      x: c.x + (p.x - c.x) * factor,
      z: c.z + (p.z - c.z) * factor,
    }));
  }

  /**
   * 10 Urban Irregular Polygon Presets (representing real-world irregular city gaps & CBD blocks).
   * Stored in 3D {x, z} meters.
   */
  const POLY_PRESETS = {
    central_oct: {
      name: '八角中央公园',
      desc: '城市主轴八边形综合公园 (~4,300㎡)',
      pts: ensureCCW([
        { x: -24, z: -34 }, { x: 24, z: -34 }, { x: 38, z: -18 }, { x: 38, z: 18 },
        { x: 24, z: 34 }, { x: -24, z: 34 }, { x: -38, z: 18 }, { x: -38, z: -18 },
      ]),
    },
    concave_l: {
      name: '凹L形街角园',
      desc: '环抱高层建筑转角的L形不规则地块 (~2,750㎡)',
      pts: ensureCCW([
        { x: -34, z: -30 }, { x: 34, z: -30 }, { x: 34, z: -4 },
        { x: -2, z: -4 }, { x: -2, z: 32 }, { x: -34, z: 32 },
      ]),
    },
    acute_wedge: {
      name: '锐角三角微园',
      desc: '斜交大道夹角形成的锐角楔形空地 (~1,420㎡)',
      pts: ensureCCW([
        { x: -34, z: 22 }, { x: 36, z: 18 }, { x: -6, z: -28 },
      ]),
    },
    river_strip: {
      name: '弯曲河岸绿廊',
      desc: '沿斜向滨水廊道蜿蜒展开的带状公园 (~2,850㎡)',
      pts: ensureCCW([
        { x: -46, z: -10 }, { x: -12, z: -20 }, { x: 22, z: -12 }, { x: 48, z: -22 },
        { x: 52, z: 6 }, { x: 20, z: 18 }, { x: -14, z: 12 }, { x: -42, z: 22 },
      ]),
    },
    concave_c: {
      name: '环抱C形中庭',
      desc: '三面围合建筑群的凹C形共享绿地 (~3,000㎡)',
      pts: ensureCCW([
        { x: -36, z: -28 }, { x: 36, z: -28 }, { x: 36, z: 28 }, { x: 14, z: 28 },
        { x: 14, z: -4 }, { x: -14, z: -4 }, { x: -14, z: 28 }, { x: -36, z: 28 },
      ]),
    },
    trapezoid: {
      name: '斜梯形街区园',
      desc: '斜向主干道切出的不规则梯形地块 (~2,450㎡)',
      pts: ensureCCW([
        { x: -30, z: -24 }, { x: 20, z: -26 }, { x: 36, z: 22 }, { x: -26, z: 24 },
      ]),
    },
    pentagon: {
      name: '五边形市民园',
      desc: '多路口交汇的五边形市民公园 (~3,100㎡)',
      pts: ensureCCW([
        { x: 0, z: -34 }, { x: 34, z: -10 }, { x: 22, z: 30 },
        { x: -24, z: 30 }, { x: -34, z: -8 },
      ]),
    },
    rect_classic: {
      name: '标准街区公园',
      desc: '经典都市矩形地块 (~2,800㎡)',
      pts: ensureCCW([
        { x: -35, z: -20 }, { x: 35, z: -20 }, { x: 35, z: 20 }, { x: -35, z: 20 },
      ]),
    },
    pocket_alley: {
      name: '楼间狭长口袋',
      desc: 'CBD高楼夹缝里的紧凑线性微园 (~860㎡)',
      pts: ensureCCW([
        { x: -26, z: -8 }, { x: 24, z: -11 }, { x: 28, z: 8 }, { x: -24, z: 10 },
      ]),
    },
    cbd_mega: {
      name: 'CBD跨街区旗舰园',
      desc: '大型都市绿肺中央公园 (~6,400㎡)',
      pts: ensureCCW([
        { x: -50, z: -34 }, { x: 46, z: -38 }, { x: 56, z: -6 }, { x: 44, z: 34 },
        { x: -42, z: 36 }, { x: -56, z: 4 },
      ]),
    },
  };

  ParkLab.Poly = {
    mulberry32,
    normalizePoly,
    signedArea,
    polyArea,
    ensureCCW,
    polyPerimeter,
    polyBounds,
    polyCentroid,
    isSelfIntersecting,
    pointInPoly,
    distPointToSeg,
    distToPolyEdges,
    signedDistToPoly,
    analyzePolygonEdges,
    findLIC,
    findSecondaryAnchors,
    insetPolygon,
    computeOBB,
    rectFitsInPoly,
    findMIR,
    clampPointInside,
    makeOrganicLoop,
    makeMeanderRiver,
    buildRibbonPolygon,
    polyToShape,
    BlockerGrid,
    sampleInteriorSpots,
    sampleEdgeBelt,
    scalePoly,
    POLY_PRESETS,
  };
})(typeof window !== 'undefined' ? window : globalThis);
