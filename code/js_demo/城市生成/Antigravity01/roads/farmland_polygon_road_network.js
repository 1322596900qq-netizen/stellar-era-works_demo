/**
 * ============================================================================
 * FarmlandPolygonRoadNetwork (extends BaseRoadNetwork) — v4.1 (City-Integrated)
 * ============================================================================
 * [ARCHITECTURE NOTES FOR FUTURE AI MAINTAINERS]
 *
 * 1. DECOUPLED RURAL ROAD CLASS:
 *    - Inherits BaseRoadNetwork so urban streamlines, highways, and rural
 *      polygon-boundary roads share one polymorphic lifecycle:
 *      generate() -> updateProgress(P, exclusionFn) -> retireInZone() -> clear().
 *    - NEVER inject farmland segments into urban SpatialGrid or plannedSegments.
 *
 * 2. POLYGON-BOUNDARY ROADS (PLANAR GRAPH DUAL, ZERO INTERIOR STRIPES):
 *    - True rural field tracks are the deduplicated SHARED BOUNDARY EDGES of
 *      Voronoi + Tensor-Guided OBB-subdivided polygons (Emilien 2012, Vanegas 2012).
 *    - NEVER draw parallel stripe lines inside a polygon as "roads".
 *
 * 3. CONVEX FULL-FILL VIA BRIDGING TERTIARY COLLECTORS + R_service GATING:
 *    - Clamps tertiary rural collectors inside a smooth convex arable region and
 *      iteratively bridges unserved blind-spot wedges between collectors until
 *      coverage >= 95% (eliminating concave starfish notches).
 *    - Every farmland polygon strictly requires distToBuiltCollector <= R_service
 *      (Medieval ~460m, Modern ~720m) and unlocks blueprints ONLY AFTER its
 *      servicing tertiary road is constructed.
 *    - Respects ctx.isDryFlat(x, y) to stay strictly out of bays, lakes, rivers,
 *      cliffs, and player exclusion zones.
 * ============================================================================
 */
(function () {
  function pointDistToPolyline(px, py, pts) {
    let best = 1e9, bestFrac = 0, bestPt = pts[0];
    const nSeg = Math.max(1, pts.length - 1);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const vx = b.x - a.x, vy = b.y - a.y;
      const l2 = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((px - a.x) * vx + (py - a.y) * vy) / l2));
      const cx = a.x + vx * t, cy = a.y + vy * t;
      const d = Math.hypot(px - cx, py - cy);
      if (d < best) {
        best = d;
        bestFrac = (i + t) / nSeg;
        bestPt = { x: cx, y: cy };
      }
    }
    return { dist: best, frac: bestFrac, pt: bestPt };
  }

  function traceBridgingCollector(farmField, startX, startY, initAngle, maxDist, stepLen, isMinor, ctx, opts = {}) {
    const pts = [{ x: startX, y: startY }];
    let x = startX, y = startY;
    let dir = { x: Math.cos(initAngle), y: Math.sin(initAngle) };
    let traveled = 0;

    const wpX = opts.wpX ?? null;
    const wpY = opts.wpY ?? null;
    const endX = opts.endX ?? null;
    const endY = opts.endY ?? null;
    let passedWp = (wpX === null);

    const existingCollectors = opts.existingCollectors || [];
    const parentRoadIdx = opts.parentRoadIdx ?? -1;

    const sampleVec = (px, py, ref) => {
      const t = farmField.sample(px, py);
      let v = isMinor ? t.getMinor() : t.getMajor();
      if (v.x * ref.x + v.y * ref.y < 0) v = { x: -v.x, y: -v.y };

      let bx = v.x * 0.48 + ref.x * 0.52;
      let by = v.y * 0.48 + ref.y * 0.52;

      const tx = !passedWp ? wpX : endX;
      const ty = !passedWp ? wpY : endY;
      if (tx !== null && ty !== null) {
        const dx = tx - px, dy = ty - py;
        const d = Math.hypot(dx, dy);
        if (d > 40) {
          const pull = !passedWp ? 0.62 : 0.72;
          bx += (dx / d) * pull;
          by += (dy / d) * pull;
        }
      }

      if (ctx.getSlopeGradient) {
        const g = ctx.getSlopeGradient(px, py);
        bx -= g.x * 0.28;
        by -= g.y * 0.28;
      }

      const l = Math.hypot(bx, by) || 1;
      return { x: bx / l, y: by / l };
    };

    while (traveled < maxDist) {
      if (!passedWp && Math.hypot(x - wpX, y - wpY) < 150) passedWp = true;

      const k1 = sampleVec(x, y, dir);
      const k2 = sampleVec(x + k1.x * stepLen * 0.5, y + k1.y * stepLen * 0.5, k1);
      const k3 = sampleVec(x + k2.x * stepLen * 0.5, y + k2.y * stepLen * 0.5, k2);
      const k4 = sampleVec(x + k3.x * stepLen, y + k3.y * stepLen, k3);
      const dx = (k1.x + 2 * k2.x + 2 * k3.x + k4.x) / 6;
      const dy = (k1.y + 2 * k2.y + 2 * k3.y + k4.y) / 6;
      const l = Math.hypot(dx, dy) || 1;
      dir = { x: dx / l, y: dy / l };

      const nx = x + dir.x * stepLen;
      const ny = y + dir.y * stepLen;

      if (ctx.isDryFlat && (!ctx.isDryFlat(nx, ny) || !ctx.isDryFlat((x + nx) * 0.5, (y + ny) * 0.5))) break;
      if (ctx.isInsideInitialCity && ctx.isInsideInitialCity(nx, ny, 24)) break;
      if (ctx.inArableZone && !ctx.inArableZone(nx, ny, ctx.centerX, ctx.centerY, ctx.maxArableR * 0.94)) {
        if (traveled > 180) break;
      }

      x = nx; y = ny;
      traveled += stepLen;
      pts.push({ x, y });

      if (passedWp && traveled > 280 && existingCollectors.length > 0) {
        let bestSnap = null, bestD = 200;
        for (let ci = 0; ci < existingCollectors.length; ci++) {
          if (ci === parentRoadIdx) continue;
          const res = pointDistToPolyline(x, y, existingCollectors[ci].pts);
          if (res.dist < bestD) { bestD = res.dist; bestSnap = res.pt; }
        }
        if (bestSnap) {
          pts.push({ x: (x + bestSnap.x) * 0.5, y: (y + bestSnap.y) * 0.5 });
          pts.push({ x: bestSnap.x, y: bestSnap.y });
          break;
        }
      }

      if (passedWp && endX !== null && Math.hypot(x - endX, y - endY) < 95) {
        pts.push({ x: endX, y: endY });
        break;
      }
    }
    return pts;
  }

  function splitConvexPolyByLine(poly, ox, oy, nx, ny) {
    const left = [], right = [];
    const evalSide = (p) => (p.x - ox) * nx + (p.y - oy) * ny;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const da = evalSide(a);
      const db = evalSide(b);
      if (da >= -1e-6) left.push(a);
      if (da <= 1e-6) right.push(a);
      if ((da > 1e-6 && db < -1e-6) || (da < -1e-6 && db > 1e-6)) {
        const t = da / (da - db);
        const ip = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        left.push(ip);
        right.push(ip);
      }
    }
    return [left, right];
  }

  function subdivideFieldOBB(poly, farmField, depth, maxDepth, rng, outPolys) {
    const area = window.PolyClip.polyArea(poly);
    if (poly.length < 3 || area < 14000) return;

    const c = window.PolyClip.polyCentroid(poly);
    const theta = farmField.sample(c.x, c.y).getTheta() + (rng() - 0.5) * 0.24;
    const ux = Math.cos(theta), uy = Math.sin(theta);
    const vx = -uy, vy = ux;

    let minU = 1e9, maxU = -1e9, minV = 1e9, maxV = -1e9;
    for (const p of poly) {
      const pu = (p.x - c.x) * ux + (p.y - c.y) * uy;
      const pv = (p.x - c.x) * vx + (p.y - c.y) * vy;
      if (pu < minU) minU = pu; if (pu > maxU) maxU = pu;
      if (pv < minV) minV = pv; if (pv > maxV) maxV = pv;
    }
    const spanU = maxU - minU;
    const spanV = maxV - minV;

    if (depth >= maxDepth || (area < 54000 && Math.max(spanU, spanV) < 310) || (depth >= 1 && rng() < 0.24)) {
      outPolys.push({ poly, cx: c.x, cy: c.y, area, depth });
      return;
    }

    const splitAlongU = spanU >= spanV;
    const ratio = 0.42 + rng() * 0.16;
    let ox, oy, nx, ny;
    if (splitAlongU) {
      const uMid = minU + spanU * ratio;
      ox = c.x + ux * uMid; oy = c.y + uy * uMid;
      const a = theta + (rng() - 0.5) * 0.16;
      nx = Math.cos(a); ny = Math.sin(a);
    } else {
      const vMid = minV + spanV * ratio;
      ox = c.x + vx * vMid; oy = c.y + vy * vMid;
      const a = theta + Math.PI * 0.5 + (rng() - 0.5) * 0.16;
      nx = Math.cos(a); ny = Math.sin(a);
    }

    const [pA, pB] = splitConvexPolyByLine(poly, ox, oy, nx, ny);
    const aA = pA.length >= 3 ? window.PolyClip.polyArea(pA) : 0;
    const aB = pB.length >= 3 ? window.PolyClip.polyArea(pB) : 0;
    if (aA < 13000 || aB < 13000) {
      outPolys.push({ poly, cx: c.x, cy: c.y, area, depth });
      return;
    }
    subdivideFieldOBB(pA, farmField, depth + 1, maxDepth, rng, outPolys);
    subdivideFieldOBB(pB, farmField, depth + 1, maxDepth, rng, outPolys);
  }

  class FarmlandPolygonRoadNetwork extends window.BaseRoadNetwork {
    constructor() {
      super('farmland_polygon_roads');
      this.serviceRadius = 680;
      this.collectors = [];
      this.polygons = [];
      this.unservedCount = 0;
      this.graphStats = {
        serviceRadiusM: 680,
        collectorCount: 0,
        servedPolygons: 0,
        unservedPolygons: 0,
        coveragePct: 0,
        uniqueEdges: 0,
      };
    }

    clear() {
      super.clear();
      this.collectors = [];
      this.polygons = [];
      this.unservedCount = 0;
      this.graphStats = {
        serviceRadiusM: this.serviceRadius,
        collectorCount: 0,
        servedPolygons: 0,
        unservedPolygons: 0,
        coveragePct: 0,
        uniqueEdges: 0,
      };
    }

    /**
     * Generate one convex-filled agricultural zone around (centerX, centerY) and APPEND
     * its tertiary collectors + deduplicated polygon-boundary tracks to this network.
     * Supports multiple agricultural towns/villages on the same city map!
     */
    retireInZone(exclusionFn) {
      super.retireInZone(exclusionFn);
      if (!exclusionFn || !this.polygons || !this.polygons.length) return;
      for (let i = 0; i < this.polygons.length; i++) {
        const fp = this.polygons[i];
        if (!fp) continue;
        let ex = Boolean(exclusionFn(fp.cx, fp.cy));
        if (!ex && fp.poly) {
          for (let k = 0; k < fp.poly.length; k++) {
            if (exclusionFn(fp.poly[k].x, fp.poly[k].y)) { ex = true; break; }
          }
        }
        fp.retired = ex;
      }
    }

    generateZone(ctx) {
      const zoneIdx = ctx.zoneIdx ?? (this._zoneCount || 0);
      this._zoneCount = Math.max((this._zoneCount || 0) + 1, zoneIdx + 1);
      const segStartIdx = this.segments.length;
      const polyStartIdx = this.polygons.length;
      const colStartIdx = this.collectors.length;
      const noiseApi = window.FarmNoise || window.TensorNoise;
      const {
        seed, rng, farmField, centerX, centerY,
        isDryFlat, inArableZone, isInsideInitialCity,
        serviceRadius = 680, maxArableR = 1480, era = 'modern',
      } = ctx;

      this.serviceRadius = serviceRadius;
      const R_srv = serviceRadius;
      const zoneCollectors = [];

      // Local bounding box for Voronoi clipping around this agricultural town
      const localBounds = {
        minX: centerX - maxArableR - 420,
        maxX: centerX + maxArableR + 420,
        minY: centerY - maxArableR - 420,
        maxY: centerY + maxArableR + 420,
      };

      // 1. Initial Cross-Region Winding Tertiary Spine (Wave 0)
      const hubTheta = farmField.sample(centerX, centerY).getTheta();
      const rootSpecs = [
        { ang: hubTheta, minor: false },
        { ang: hubTheta + Math.PI, minor: false },
        { ang: hubTheta + Math.PI * 0.56 + (rng() - 0.5) * 0.2, minor: true },
        { ang: hubTheta - Math.PI * 0.44 + (rng() - 0.5) * 0.2, minor: true },
      ];
      for (let i = 0; i < rootSpecs.length; i++) {
        const sp = rootSpecs[i];
        const pts = traceBridgingCollector(farmField, centerX, centerY, sp.ang, maxArableR * 1.12, 58, sp.minor, ctx);
        if (pts.length < 4) continue;
        zoneCollectors.push({
          id: `col_${this.collectors.length}_${i}`,
          kind: 'collector_t3_root',
          wave: 0,
          pts,
          bpStart: 0.02 + i * 0.012,
          bStart: 0.04 + i * 0.015,
          bEnd: 0.16 + i * 0.018,
        });
      }
      if (!zoneCollectors.length) return;

      // 2. Convex-Fill Wedge-Bridging Tertiary Loop (Waves 1..10)
      const arableSamples = [];
      for (let sx = centerX - maxArableR; sx <= centerX + maxArableR; sx += 190) {
        for (let sy = centerY - maxArableR; sy <= centerY + maxArableR; sy += 190) {
          if (!inArableZone(sx, sy, centerX, centerY, maxArableR)) continue;
          if (isDryFlat && !isDryFlat(sx, sy)) continue;
          if (isInsideInitialCity && isInsideInitialCity(sx, sy, 45)) continue;
          arableSamples.push({ x: sx, y: sy });
        }
      }

      const maxBridgeWaves = R_srv <= 480 ? 10 : 6;
      for (let wave = 1; wave <= maxBridgeWaves; wave++) {
        const blindSpots = [];
        for (const pt of arableSamples) {
          let minD = 1e9;
          for (const col of zoneCollectors) {
            const d = pointDistToPolyline(pt.x, pt.y, col.pts).dist;
            if (d < minD) minD = d;
          }
          if (minD > R_srv * 0.88) blindSpots.push({ x: pt.x, y: pt.y, minD });
        }
        const coveredRatio = 1 - blindSpots.length / Math.max(1, arableSamples.length);
        if (blindSpots.length < 3 || coveredRatio >= 0.96) break;

        let bestWp = blindSpots[0], bestScore = -1;
        for (const bs of blindSpots) {
          let density = 0;
          for (const o of blindSpots) {
            if (Math.hypot(bs.x - o.x, bs.y - o.y) < R_srv * 1.1) density++;
          }
          const score = density * 1.4 + bs.minD * 0.003;
          if (score > bestScore) { bestScore = score; bestWp = bs; }
        }

        const candidates = [];
        for (let ci = 0; ci < zoneCollectors.length; ci++) {
          const col = zoneCollectors[ci];
          const res = pointDistToPolyline(bestWp.x, bestWp.y, col.pts);
          const localTime = col.bStart + res.frac * (col.bEnd - col.bStart);
          candidates.push({ ci, pt: res.pt, dist: res.dist, localTime });
        }
        candidates.sort((a, b) => a.dist - b.dist);
        if (!candidates.length) break;
        const anchorA = candidates[0];
        let anchorB = null;
        for (let k = 1; k < candidates.length; k++) {
          if (Math.hypot(candidates[k].pt.x - anchorA.pt.x, candidates[k].pt.y - anchorA.pt.y) > R_srv * 0.95) {
            anchorB = candidates[k];
            break;
          }
        }

        const initAng = Math.atan2(bestWp.y - anchorA.pt.y, bestWp.x - anchorA.pt.x);
        const bridgeDist = anchorB
          ? Math.min(2000, Math.hypot(anchorB.pt.x - anchorA.pt.x, anchorB.pt.y - anchorA.pt.y) * 1.45 + 280)
          : Math.min(1400, anchorA.dist + R_srv * 0.65);

        const spurPts = traceBridgingCollector(
          farmField, anchorA.pt.x, anchorA.pt.y, initAng, bridgeDist, 58, wave % 2 === 1, ctx,
          {
            wpX: bestWp.x, wpY: bestWp.y,
            endX: anchorB ? anchorB.pt.x : null, endY: anchorB ? anchorB.pt.y : null,
            existingCollectors: zoneCollectors, parentRoadIdx: anchorA.ci,
          }
        );
        if (spurPts.length < 4) continue;

        const bpStart = Math.min(0.62, Math.max(anchorA.localTime + 0.03, 0.14 + (wave - 1) * 0.065));
        const bStart = bpStart + 0.04;
        const bEnd = Math.min(0.84, bStart + 0.10);
        zoneCollectors.push({
          id: `col_${this.collectors.length}_b${wave}`,
          kind: 'collector_t3_spur',
          wave,
          pts: spurPts,
          bpStart,
          bStart,
          bEnd,
        });
      }

      // Emit progressive blueprint -> construction chunks for zone collectors
      for (const col of zoneCollectors) {
        this.collectors.push(col);
        const chunkPts = 3;
        const totalChunks = Math.max(1, Math.ceil((col.pts.length - 1) / chunkPts));
        for (let ci = 0; ci < totalChunks; ci++) {
          const i0 = ci * chunkPts;
          const i1 = Math.min(col.pts.length - 1, (ci + 1) * chunkPts);
          const sub = col.pts.slice(i0, i1 + 1);
          if (sub.length < 2) continue;
          const frac = ci / totalChunks;
          const bpT = col.bpStart + frac * 0.045;
          const bStart = col.bStart + frac * (col.bEnd - col.bStart);
          const bEnd = Math.min(0.91, bStart + 0.045);
          this.addSegment({
            tier: col.kind,
            pts: sub,
            width: col.kind === 'collector_t3_root' ? 6.2 : 4.8,
            blueprintT: bpT,
            buildStartT: bStart,
            buildEndT: bEnd,
            meta: { era, wave: col.wave },
          });
        }
      }

      // 3. Local-Coordinate Voronoi + OBB Recursive Subdivision + Strict R_srv Gate
      const sites = [];
      const baseStep = era === 'medieval' ? 360 : 410;
      const halfSpan = maxArableR + 280;
      for (let dx = -halfSpan; dx <= halfSpan; dx += baseStep) {
        for (let dy = -halfSpan; dy <= halfSpan; dy += baseStep) {
          const gx = centerX + dx, gy = centerY + dy;
          const t = farmField.sample(gx, gy);
          const maj = t.getMajor(), min = t.getMinor();
          const j1 = (rng() - 0.5) * baseStep * 0.64;
          const j2 = (rng() - 0.5) * baseStep * 0.44;
          sites.push({ x: dx + maj.x * j1 + min.x * j2, y: dy + maj.y * j1 + min.y * j2 });
        }
      }

      const relBounds = { halfW: halfSpan + 160, halfH: halfSpan + 160 };
      const macroPolys = [];
      for (let i = 0; i < sites.length; i++) {
        const wx = centerX + sites[i].x, wy = centerY + sites[i].y;
        if (!inArableZone(wx, wy, centerX, centerY, maxArableR)) continue;
        if (isDryFlat && !isDryFlat(wx, wy)) continue;
        if (isInsideInitialCity && isInsideInitialCity(wx, wy, 20)) continue;

        let relPoly = window.PolyClip.computeVoronoiCell(sites, i, relBounds);
        if (relPoly.length < 3) continue;
        // Shift back to world coordinates
        let poly = relPoly.map((p) => ({ x: p.x + centerX, y: p.y + centerY }));

        let pieces = [poly];
        for (const col of zoneCollectors) {
          const next = [];
          for (const p of pieces) next.push(...window.PolyClip.slicePolyByCurve(p, col.pts, 8));
          pieces = next;
        }

        for (const pc of pieces) {
          const area = window.PolyClip.polyArea(pc);
          if (pc.length < 3 || area < 14000) continue;
          const c = window.PolyClip.polyCentroid(pc);
          if (!inArableZone(c.x, c.y, centerX, centerY, maxArableR)) continue;
          if (isDryFlat && !isDryFlat(c.x, c.y)) continue;
          if (isInsideInitialCity && isInsideInitialCity(c.x, c.y, 20)) continue;
          macroPolys.push({ poly: pc, cx: c.x, cy: c.y, area });
        }
      }

      const candidatePolys = [];
      for (const mp of macroPolys) {
        const distC = Math.hypot(mp.cx - centerX, mp.cy - centerY);
        if (distC > maxArableR * 0.55 && rng() < 0.20) {
          candidatePolys.push({ poly: mp.poly, cx: mp.cx, cy: mp.cy, area: mp.area, depth: 0 });
        } else {
          subdivideFieldOBB(mp.poly, farmField, 0, 2, rng, candidatePolys);
        }
      }

      const servedPolys = [];
      let unserved = 0;
      for (const fp of candidatePolys) {
        let bestCol = null, bestDist = 1e9, bestLocalDoneT = 1.0;
        for (const col of zoneCollectors) {
          const res = pointDistToPolyline(fp.cx, fp.cy, col.pts);
          if (res.dist <= R_srv) {
            const localDoneT = col.bStart + res.frac * (col.bEnd - col.bStart) + 0.035;
            if (!bestCol || localDoneT + res.dist * 0.00018 < bestLocalDoneT + bestDist * 0.00018) {
              bestCol = col; bestDist = res.dist; bestLocalDoneT = localDoneT;
            }
          }
        }
        if (!bestCol) { unserved++; continue; }
        const radialLag = (bestDist / R_srv) * 0.10;
        const nPatch = (noiseApi.fbm2D((fp.cx + 3000) * 0.0022, (fp.cy + 3000) * 0.0022, seed + 211, 2) - 0.5) * 0.035;
        if (isDryFlat) {
          if (!isDryFlat(fp.cx, fp.cy)) continue;
          let polyDry = true;
          for (let vi = 0; vi < fp.poly.length; vi++) {
            if (!isDryFlat(fp.poly[vi].x, fp.poly[vi].y)) { polyDry = false; break; }
          }
          if (!polyDry) continue;
        }
        fp.birthT = Math.max(bestLocalDoneT + 0.012, Math.min(0.86, bestLocalDoneT + 0.018 + radialLag + nPatch));
        fp.distToCollector = bestDist;
        servedPolys.push(fp);
        this.polygons.push(fp);
      }
      this.unservedCount += unserved;

      // 4. Deduplicated Shared Polygon Edges as Field Boundary Tracks
      const SNAP = 16;
      const nodeMap = new Map();
      const nodes = [];
      const getNodeId = (x, y) => {
        const kx = Math.round(x / SNAP), ky = Math.round(y / SNAP);
        const key = `${kx}_${ky}`;
        if (nodeMap.has(key)) {
          const id = nodeMap.get(key);
          const n = nodes[id];
          n.x = (n.x * n.count + x) / (n.count + 1);
          n.y = (n.y * n.count + y) / (n.count + 1);
          n.count++;
          return id;
        }
        const id = nodes.length;
        nodes.push({ id, x, y, count: 1 });
        nodeMap.set(key, id);
        return id;
      };

      const edgeMap = new Map();
      for (const fp of servedPolys) {
        const poly = fp.poly;
        for (let i = 0; i < poly.length; i++) {
          const idA = getNodeId(poly[i].x, poly[i].y);
          const idB = getNodeId(poly[(i + 1) % poly.length].x, poly[(i + 1) % poly.length].y);
          if (idA === idB) continue;
          const a = Math.min(idA, idB), b = Math.max(idA, idB);
          const eKey = `${a}_${b}`;
          if (edgeMap.has(eKey)) {
            const e = edgeMap.get(eKey);
            e.sharedCount++;
            if (fp.birthT < e.birthT) e.birthT = fp.birthT;
            if (fp.depth === 0) e.isMacroEdge = true;
          } else {
            edgeMap.set(eKey, { a, b, sharedCount: 1, birthT: fp.birthT, isMacroEdge: fp.depth === 0 });
          }
        }
      }

      let uniqueEdges = 0;
      for (const e of edgeMap.values()) {
        const nA = nodes[e.a], nB = nodes[e.b];
        const len = Math.hypot(nB.x - nA.x, nB.y - nA.y);
        if (len < 24) continue;
        const midX = (nA.x + nB.x) * 0.5, midY = (nA.y + nB.y) * 0.5;
        if (isDryFlat && (!isDryFlat(nA.x, nA.y) || !isDryFlat(nB.x, nB.y) || !isDryFlat(midX, midY))) continue;

        let onCollector = false;
        for (const col of zoneCollectors) {
          if (pointDistToPolyline(midX, midY, col.pts).dist < 20 &&
              pointDistToPolyline(nA.x, nA.y, col.pts).dist < 26 &&
              pointDistToPolyline(nB.x, nB.y, col.pts).dist < 26) {
            onCollector = true; break;
          }
        }
        if (onCollector) continue;

        uniqueEdges++;
        const dx = nB.x - nA.x, dy = nB.y - nA.y;
        const nx = -dy / len, ny = dx / len;
        let bend = (noiseApi.fbm2D((midX + 1400) * 0.0042, (midY + 1400) * 0.0042, seed + 503, 2) - 0.5) * Math.min(18, len * 0.11);
        const bx = midX + nx * bend, by = midY + ny * bend;
        if (isDryFlat && !isDryFlat(bx, by)) bend = 0;
        const pts = (len > 90 && Math.abs(bend) > 0.5)
          ? [{ x: nA.x, y: nA.y }, { x: midX + nx * bend, y: midY + ny * bend }, { x: nB.x, y: nB.y }]
          : [{ x: nA.x, y: nA.y }, { x: nB.x, y: nB.y }];

        const isMajorBoundary = e.isMacroEdge || e.sharedCount >= 2;
        const bpT = e.birthT;
        const bStart = Math.min(0.93, bpT + 0.045);
        const bEnd = Math.min(0.99, bStart + 0.045);
        this.addSegment({
          tier: isMajorBoundary ? 'polygon_major' : 'polygon_minor',
          pts,
          width: isMajorBoundary ? 3.2 : 2.1,
          blueprintT: bpT,
          buildStartT: bStart,
          buildEndT: bEnd,
          midX: midX + nx * bend * 0.5,
          midY: midY + ny * bend * 0.5,
          meta: { era },
        });
      }

      for (let ci = colStartIdx; ci < this.collectors.length; ci++) {
        this.collectors[ci].zoneIdx = zoneIdx;
      }
      const remapP = (ctx.remapToProgress !== undefined && ctx.remapToProgress !== null) ? ctx.remapToProgress : null;
      for (let pi = polyStartIdx; pi < this.polygons.length; pi++) {
        const fp = this.polygons[pi];
        fp.zoneIdx = zoneIdx;
        fp.retired = false;
        if (remapP !== null) {
          fp.birthT = Math.max(0.01, Math.min(remapP, remapP - 0.04 + (fp.birthT || 0) * 0.04));
        }
      }
      // RL28 铁闸：对本片区新增的每一条农田路网线段做全点+中点干地校验，任何落水点直接退役/剔除！
      if (isDryFlat) {
        const drySegs = [];
        for (let si = segStartIdx; si < this.segments.length; si++) {
          const seg = this.segments[si];
          if (!seg || !seg.pts || seg.pts.length < 2) continue;
          let ok = true;
          for (let k = 0; k < seg.pts.length; k++) {
            const pt = seg.pts[k];
            if (!isDryFlat(pt.x, pt.y)) { ok = false; break; }
            if (k > 0) {
              const prev = seg.pts[k - 1];
              if (!isDryFlat((prev.x + pt.x) * 0.5, (prev.y + pt.y) * 0.5)) { ok = false; break; }
            }
          }
          if (ok) drySegs.push(seg);
        }
        this.segments.splice(segStartIdx, this.segments.length - segStartIdx, ...drySegs);
      }
      for (let si = segStartIdx; si < this.segments.length; si++) {
        const seg = this.segments[si];
        seg.zoneIdx = zoneIdx;
        if (remapP !== null) {
          const span = Math.max(0.015, Math.min(0.08, 1.0 - remapP));
          seg.blueprintT = Math.max(0.01, remapP - 0.06 + (seg.blueprintT || 0) * 0.05);
          seg.buildStartT = Math.max(seg.blueprintT, remapP - 0.04 + (seg.buildStartT || 0) * 0.04);
          seg.buildEndT = Math.min(0.995, Math.max(seg.buildStartT + 0.01, remapP + (seg.buildEndT || 0) * span * 0.5));
        }
      }

      this.graphStats = {
        serviceRadiusM: R_srv,
        collectorCount: this.collectors.length,
        servedPolygons: this.polygons.length,
        unservedPolygons: this.unservedCount,
        coveragePct: Math.round((this.polygons.length / Math.max(1, this.polygons.length + this.unservedCount)) * 100),
        uniqueEdges: this.graphStats.uniqueEdges + uniqueEdges,
      };
    }

    generate(ctx) {
      this.clear();
      this.generateZone(ctx);
    }
  }

  window.FarmlandPolygonRoadNetwork = FarmlandPolygonRoadNetwork;
})();
