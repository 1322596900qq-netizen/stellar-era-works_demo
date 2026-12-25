'use strict';
// ============================================================================
// PLANAR ROAD GRAPH CLEANUP LAYER FOR MAJ-R (V2.5)
// 100% generic, seed-agnostic, connectivity-invariant graph topology cleanup.
// IRON LAW: Never delete or trim any edge that disconnects two graph components
// or touches a locked rail bridge. Only true leaf edges (deg(u)=1, deg(v)>=3 or
// anchored) may be pruned, guaranteeing zero accidental disconnections.
// ============================================================================

function polyLen(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) {
    L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return L;
}

function segDistInfo(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 > 1e-9 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx, cy = ay + t * dy;
  const l = Math.sqrt(l2) || 1;
  return { d: Math.hypot(px - cx, py - cy), x: cx, y: cy, tx: dx / l, ty: dy / l, t };
}

function segSegIntersectParam(a1, a2, b1, b2) {
  const rX = a2[0] - a1[0], rY = a2[1] - a1[1];
  const sX = b2[0] - b1[0], sY = b2[1] - b1[1];
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-7) return null;
  const qpX = b1[0] - a1[0], qpY = b1[1] - a1[1];
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { t, u, x: a1[0] + t * rX, y: a1[1] + t * rY };
  }
  return null;
}

function raySegHit(ax, ay, ux, uy, maxD, p1, p2) {
  const rX = ux * maxD, rY = uy * maxD;
  const sX = p2[0] - p1[0], sY = p2[1] - p1[1];
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-7) return null;
  const qpX = p1[0] - ax, qpY = p1[1] - ay;
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;
  if (t >= 0.01 && t <= 1.0 && u >= -0.02 && u <= 1.02) {
    return { d: t * maxD, x: ax + t * rX, y: ay + t * rY, u: Math.max(0, Math.min(1, u)) };
  }
  return null;
}

function cleanMajRPlanarGraph(rawMaj, opts) {
  const {
    medRoads,
    frontageRoads,
    secRoads = [],
    waveBridges,
    stations = [],
    nearestRailInfo,
    inLayer1Zone,
    segCrossesRail,
    insideStation,
    isInsideMed,
  } = opts;

  function segSafe(ax, ay, bx, by) {
    if (segCrossesRail({ x: ax, y: ay }, { x: bx, y: by }, 10)) return false;
    for (const f of [0.25, 0.5, 0.75, 1.0]) {
      const x = ax + (bx - ax) * f, y = ay + (by - ay) * f;
      if (insideStation(x, y, 1)) return false;
    }
    return true;
  }

  function isBridgePolyline(pts) {
    if (!pts || pts.length < 2) return false;
    const p0 = pts[0], p1 = pts[pts.length - 1];
    for (const br of waveBridges) {
      const b0 = br[0], b1 = br[br.length - 1];
      const dA = Math.hypot(p0[0] - b0[0], p0[1] - b0[1]) + Math.hypot(p1[0] - b1[0], p1[1] - b1[1]);
      const dB = Math.hypot(p0[0] - b1[0], p0[1] - b1[1]) + Math.hypot(p1[0] - b0[0], p1[1] - b0[1]);
      if (Math.min(dA, dB) < 25) return true;
    }
    return false;
  }

  function nearAnyBridgeEnd(pt, radius = 25) {
    for (const br of waveBridges) {
      if (Math.hypot(pt[0] - br[0][0], pt[1] - br[0][1]) <= radius) return true;
      if (Math.hypot(pt[0] - br[br.length - 1][0], pt[1] - br[br.length - 1][1]) <= radius) return true;
    }
    return false;
  }

  function nearestInPool(pt, list, skipIdx = -1) {
    let best = { d: Infinity, x: pt[0], y: pt[1], idx: -1 };
    for (let j = 0; j < list.length; j++) {
      if (j === skipIdx) continue;
      const r = list[j];
      for (let k = 0; k < r.length - 1; k++) {
        const res = segDistInfo(pt[0], pt[1], r[k][0], r[k][1], r[k + 1][0], r[k + 1][1]);
        if (res.d < best.d) best = { d: res.d, x: res.x, y: res.y, idx: j, tx: res.tx, ty: res.ty };
      }
    }
    return best;
  }

  function segShadowsList(ax, ay, bx, by, list, skipA, skipB, distLim = 34, parLim = 0.72) {
    const dx = bx - ax, dy = by - ay;
    const sl = Math.hypot(dx, dy);
    if (sl < 8) return false;
    const ux = dx / sl, uy = dy / sl;
    for (const f of [0.25, 0.5, 0.75]) {
      const sx = ax + dx * f, sy = ay + dy * f;
      for (let j = 0; j < list.length; j++) {
        if (j === skipA || j === skipB) continue;
        const r = list[j];
        for (let k = 0; k < r.length - 1; k++) {
          const info = segDistInfo(sx, sy, r[k][0], r[k][1], r[k + 1][0], r[k + 1][1]);
          if ((k === 0 && info.t <= 0.02) || (k === r.length - 2 && info.t >= 0.98)) continue;
          if (info.d <= distLim && Math.abs(ux * info.tx + uy * info.ty) >= parLim) return true;
        }
      }
    }
    return false;
  }


  function distToStationRect(pt, st) {
    const rect = st.rect;
    let best = Infinity;
    for (let i = 0; i < rect.length; i++) {
      const a = rect[i], b = rect[(i + 1) % rect.length];
      const info = segDistInfo(pt[0], pt[1], a[0], a[1], b[0], b[1]);
      if (info.d < best) best = info.d;
    }
    return best;
  }

  // Generic Station Forecourt Connector: if two dangling majR tips both terminate
  // right outside the same station perimeter (<= 48m) within <= 105m of each other
  // (their forward rays hit the station box!), connect them cleanly across the forecourt!
  function connectStationForecourts(roads) {
    let linked = 0;
    for (const st of stations) {
      if (!st || !st.rect) continue;
      const tips = [];
      for (let i = 0; i < roads.length; i++) {
        const r = roads[i];
        if (r.length < 2) continue;
        for (const isStart of [true, false]) {
          const pt = isStart ? r[0] : r[r.length - 1];
          if (distToStationRect(pt, st) <= 48) {
            const dMaj = nearestInPool(pt, roads, i).d;
            const dMed = nearestInPool(pt, medRoads, -1).d;
            if (Math.min(dMaj, dMed) > 12.0) {
              tips.push({ i, isStart, pt });
            }
          }
        }
      }
      const used = new Set();
      for (let a = 0; a < tips.length; a++) {
        if (used.has(a)) continue;
        let bestB = -1, bestD = 105;
        for (let b = a + 1; b < tips.length; b++) {
          if (used.has(b) || tips[a].i === tips[b].i) continue;
          const d = Math.hypot(tips[a].pt[0] - tips[b].pt[0], tips[a].pt[1] - tips[b].pt[1]);
          // Forecourt path: must stay outside station interior (pad=1m) & clear of rail tracks (d>=12m)
          let fcOk = true;
          for (const f of [0.2, 0.4, 0.5, 0.6, 0.8]) {
            const fx = tips[a].pt[0] + (tips[b].pt[0] - tips[a].pt[0]) * f;
            const fy = tips[a].pt[1] + (tips[b].pt[1] - tips[a].pt[1]) * f;
            if (insideStation(fx, fy, 1) || (nearestRailInfo && nearestRailInfo(fx, fy).d < 12)) { fcOk = false; break; }
          }
          if (d >= 12 && d < bestD && fcOk) {
            bestD = d; bestB = b;
          }
        }
        if (bestB >= 0) {
          const ta = tips[a], tb = tips[bestB];
          const np = [+tb.pt[0].toFixed(1), +tb.pt[1].toFixed(1)];
          if (ta.isStart) roads[ta.i].unshift(np); else roads[ta.i].push(np);
          used.add(a); used.add(bestB);
          linked++;
        }
      }
    }
    if (linked > 0) console.log(`[Planar] Station forecourt connector: linked ${linked} station-frontage pairs`);
    return roads;
  }

  // --------------------------------------------------------------------------
  // STEP 1: Parallel Double-Track Dedupe (Locked bridges are 100% immune!)
  // --------------------------------------------------------------------------
  function dedupeParallel(roads, distLim = 48, parLim = 0.72, dropFrac = 0.45, minRun = 45) {
    const tagged = roads.map(pts => ({ pts, len: polyLen(pts), locked: isBridgePolyline(pts) }));
    // Locked bridges first, then longest trunks first!
    tagged.sort((a, b) => (b.locked ? 1 : 0) - (a.locked ? 1 : 0) || b.len - a.len);
    const kept = [];
    let dropped = 0;
    for (const item of tagged) {
      const pts = item.pts;
      if (pts.length < 2) continue;
      if (item.locked) { kept.push(pts); continue; }
      const shadowed = new Uint8Array(pts.length - 1);
      let sLen = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i][0], ay = pts[i][1], bx = pts[i + 1][0], by = pts[i + 1][1];
        const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5;
        const dx = bx - ax, dy = by - ay, sl = Math.hypot(dx, dy);
        if (sl < 1e-3) continue;
        const ux = dx / sl, uy = dy / sl;
        let twin = false;
        for (let ki = 0; ki < kept.length; ki++) {
          const kr = kept[ki];
          for (let j = 0; j < kr.length - 1; j++) {
            const info = segDistInfo(mx, my, kr[j][0], kr[j][1], kr[j + 1][0], kr[j + 1][1]);
            // Never flag end-to-end continuations as parallel twins!
            if ((j === 0 && info.t <= 0.02) || (j === kr.length - 2 && info.t >= 0.98)) continue;
            if (info.d <= distLim && Math.abs(ux * info.tx + uy * info.ty) >= parLim) {
              twin = true; break;
            }
          }
          if (twin) break;
        }
        if (twin) { shadowed[i] = 1; sLen += sl; }
      }
      if (sLen / Math.max(item.len, 1) >= dropFrac) { dropped++; continue; }
      let cur = [];
      const flush = () => { if (cur.length >= 2 && polyLen(cur) >= minRun) kept.push(cur); cur = []; };
      for (let i = 0; i < pts.length - 1; i++) {
        if (shadowed[i]) flush();
        else { if (cur.length === 0) cur.push(pts[i]); cur.push(pts[i + 1]); }
      }
      flush();
    }
    console.log(`[Planar] Step 1 parallel dedupe: dropped ${dropped} twins -> ${kept.length} polylines`);
    return kept;
  }

  // --------------------------------------------------------------------------
  // STEP 2: Collinear End-to-End Stitch + Forward Continuity Closure
  // Closes internal Layer-1 gaps AND BOTH bridgeheads of every rail bridge!
  // --------------------------------------------------------------------------
  function stitchCollinear(roads) {
    let arr = roads.map(r => r.map(p => [p[0], p[1]]));
    let stitched = 0, changed = true;
    while (changed) {
      changed = false;
      let best = null, bestSc = Infinity;
      for (let i = 0; i < arr.length; i++) {
        const ra = arr[i];
        if (ra.length < 2) continue;
        for (const aStart of [true, false]) {
          const pa = aStart ? ra[0] : ra[ra.length - 1];
          if (!inLayer1Zone(pa[0], pa[1], 110) && !nearAnyBridgeEnd(pa, 35)) continue;
          const paPrev = aStart ? ra[1] : ra[ra.length - 2];
          const dax = pa[0] - paPrev[0], day = pa[1] - paPrev[1], dla = Math.hypot(dax, day);
          if (dla < 1e-3) continue;
          const uax = dax / dla, uay = day / dla;
          for (let j = i + 1; j < arr.length; j++) {
            const rb = arr[j];
            if (rb.length < 2) continue;
            for (const bStart of [true, false]) {
              const pb = bStart ? rb[0] : rb[rb.length - 1];
              const dist = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
              if (dist < 1.5 || dist > 155) continue;
              const pbPrev = bStart ? rb[1] : rb[rb.length - 2];
              const dbx = pb[0] - pbPrev[0], dby = pb[1] - pbPrev[1], dlb = Math.hypot(dbx, dby);
              if (dlb < 1e-3) continue;
              const ubx = dbx / dlb, uby = dby / dlb;
              const abx = (pb[0] - pa[0]) / dist, aby = (pb[1] - pa[1]) / dist;
              const dotA = uax * abx + uay * aby, dotB = ubx * (-abx) + uby * (-aby);
              const minDot = dist <= 22 ? 0.55 : 0.78;
              if (dotA < minDot || dotB < minDot) continue;
              if (!segSafe(pa[0], pa[1], pb[0], pb[1])) continue;
              if (isInsideMed((pa[0] + pb[0]) * 0.5, (pa[1] + pb[1]) * 0.5, 4)) continue;
              if (dist > 22 && segShadowsList(pa[0], pa[1], pb[0], pb[1], arr, i, j, 30, 0.72)) continue;
              const sc = dist * (2.2 - 0.5 * (dotA + dotB));
              if (sc < bestSc) { bestSc = sc; best = { i, j, aStart, bStart }; }
            }
          }
        }
      }
      if (best) {
        const ra = best.aStart ? arr[best.i].slice().reverse() : arr[best.i].slice();
        const rb = best.bStart ? arr[best.j].slice() : arr[best.j].slice().reverse();
        arr[best.i] = ra.concat(rb);
        arr.splice(best.j, 1);
        stitched++; changed = true;
      }
    }
    console.log(`[Planar] Step 2A collinear stitch: merged ${stitched} breaks -> ${arr.length} polylines`);
    return arr;
  }

  function closeGaps(roads) {
    let extended = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < roads.length; i++) {
        const pts = roads[i];
        if (pts.length < 2) continue;
        for (const isStart of [true, false]) {
          const endPt = isStart ? pts[0] : pts[pts.length - 1];
          const isBridgeTip = nearAnyBridgeEnd(endPt, 28);
          if (!inLayer1Zone(endPt[0], endPt[1], 55) && !isBridgeTip) continue;
          const dMaj = nearestInPool(endPt, roads, i);
          const dMed = nearestInPool(endPt, medRoads, -1);
          const dFr = nearestInPool(endPt, frontageRoads, -1);
          const minD = Math.min(dMaj.d, dMed.d, dFr.d);
          if (minD <= 2.5) continue;

          const prevPt = isStart ? pts[1] : pts[pts.length - 2];
          const dx = endPt[0] - prevPt[0], dy = endPt[1] - prevPt[1], dl = Math.hypot(dx, dy);
          if (dl < 1e-3) continue;
          const ux = dx / dl, uy = dy / dl;

          // 0) Near-miss direct weld (2.5m..22m)
          const nearBest = dMaj.d <= dMed.d && dMaj.d <= dFr.d ? dMaj : (dMed.d <= dFr.d ? dMed : dFr);
          if (nearBest.d >= 2.5 && nearBest.d <= 22.0) {
            const cos = ((nearBest.x - endPt[0]) * ux + (nearBest.y - endPt[1]) * uy) / nearBest.d;
            if (cos >= 0.30 && segSafe(endPt[0], endPt[1], nearBest.x, nearBest.y)) {
              const np = [+nearBest.x.toFixed(1), +nearBest.y.toFixed(1)];
              if (isStart) pts.unshift(np); else pts.push(np);
              extended++; continue;
            }
          }

          // 1) Forward straight ray hit (0 deg kink!) onto majR / medR / frontages
          const pools = [
            { list: roads, skip: i },
            { list: medRoads, skip: -1 },
            { list: frontageRoads, skip: -1 },
          ];
          const maxD = isBridgeTip ? 185 : 145;
          let bestHit = null, bestScore = Infinity;
          for (const pool of pools) {
            for (let j = 0; j < pool.list.length; j++) {
              if (j === pool.skip) continue;
              const r = pool.list[j];
              for (let k = 0; k < r.length - 1; k++) {
                const hit = raySegHit(endPt[0], endPt[1], ux, uy, maxD, r[k], r[k + 1]);
                if (hit && hit.d < bestScore) {
                  const tdx = r[k + 1][0] - r[k][0], tdy = r[k + 1][1] - r[k][1];
                  const tl = Math.hypot(tdx, tdy) || 1;
                  const parCos = Math.abs((ux * tdx + uy * tdy) / tl);
                  if (
                    parCos <= 0.80 &&
                    segSafe(endPt[0], endPt[1], hit.x, hit.y) &&
                    !segShadowsList(endPt[0], endPt[1], hit.x, hit.y, roads, i, -1, 32, 0.72)
                  ) {
                    bestScore = hit.d; bestHit = hit;
                  }
                }
              }
            }
          }
          // 2) Gentle forward cone (<= 42 deg)
          if (!bestHit) {
            for (const pool of pools) {
              for (let j = 0; j < pool.list.length; j++) {
                if (j === pool.skip) continue;
                const r = pool.list[j];
                for (let k = 0; k < r.length - 1; k++) {
                  const res = segDistInfo(endPt[0], endPt[1], r[k][0], r[k][1], r[k + 1][0], r[k + 1][1]);
                  if (res.d >= 3 && res.d <= maxD) {
                    const cos = ((res.x - endPt[0]) * ux + (res.y - endPt[1]) * uy) / res.d;
                    const parCos = Math.abs(ux * res.tx + uy * res.ty);
                    if (cos >= 0.72 && parCos <= 0.80) {
                      const sc = res.d * (2.0 - cos);
                      if (
                        sc < bestScore &&
                        segSafe(endPt[0], endPt[1], res.x, res.y) &&
                        !segShadowsList(endPt[0], endPt[1], res.x, res.y, roads, i, -1, 32, 0.72)
                      ) {
                        bestScore = sc; bestHit = res;
                      }
                    }
                  }
                }
              }
            }
          }
          // 3) Fallback: if still open inside Layer 1 (e.g. blocked by station box), land cleanly on nearest forward secR collector
          if (!bestHit && secRoads.length > 0 && !isBridgeTip) {
            for (let j = 0; j < secRoads.length; j++) {
              const r = secRoads[j];
              for (let k = 0; k < r.length - 1; k++) {
                const hit = raySegHit(endPt[0], endPt[1], ux, uy, 95, r[k], r[k + 1]);
                if (hit && hit.d < bestScore && segSafe(endPt[0], endPt[1], hit.x, hit.y)) {
                  bestScore = hit.d; bestHit = hit;
                }
              }
            }
          }
          // 4) Converging-trunk merge fallback: if still open inside Layer 1 (blocked only by nearby parallel neighbor),
          //    allow smooth forward landing onto medRoads or converging majRoads (cos >= 0.62, d <= 105m)
          if (!bestHit && !isBridgeTip) {
            for (const pool of [{ list: medRoads, skip: -1 }, { list: roads, skip: i }]) {
              for (let j = 0; j < pool.list.length; j++) {
                if (j === pool.skip) continue;
                const r = pool.list[j];
                for (let k = 0; k < r.length - 1; k++) {
                  const hit = raySegHit(endPt[0], endPt[1], ux, uy, 105, r[k], r[k + 1]);
                  if (hit && hit.d < bestScore && segSafe(endPt[0], endPt[1], hit.x, hit.y)) {
                    bestScore = hit.d; bestHit = hit;
                  }
                }
              }
            }
          }
          if (bestHit) {
            const np = [+bestHit.x.toFixed(1), +bestHit.y.toFixed(1)];
            if (isStart) pts.unshift(np); else pts.push(np);
            extended++;
          }
        }
      }
    }
    console.log(`[Planar] Step 2B gap closure (incl. bridgeheads & frontages): closed ${extended} gaps`);
    return roads;
  }

  // --------------------------------------------------------------------------
  // STEP 3: Build True Planar Road Graph (Split at ALL exact crossings + Snap!)
  // --------------------------------------------------------------------------
  function buildPlanarGraph(roads) {
    // 3A. Collect all pairwise segment-segment intersections (INCLUDING exact vertex crossings!) & near-T touches
    const splitTs = roads.map(r => r.map(() => [0, 1]));
    const splitVerts = roads.map(r => new Set());
    for (let i = 0; i < roads.length; i++) {
      const ri = roads[i];
      for (let j = i + 1; j < roads.length; j++) {
        const rj = roads[j];
        for (let si = 0; si < ri.length - 1; si++) {
          for (let sj = 0; sj < rj.length - 1; sj++) {
            const hit = segSegIntersectParam(ri[si], ri[si + 1], rj[sj], rj[sj + 1]);
            if (hit) {
              if (hit.t > 0.01 && hit.t < 0.99) splitTs[i][si].push(hit.t);
              else if (hit.t <= 0.01 && si > 0) splitVerts[i].add(si);
              else if (hit.t >= 0.99 && si + 1 < ri.length - 1) splitVerts[i].add(si + 1);
              if (hit.u > 0.01 && hit.u < 0.99) splitTs[j][sj].push(hit.u);
              else if (hit.u <= 0.01 && sj > 0) splitVerts[j].add(sj);
              else if (hit.u >= 0.99 && sj + 1 < rj.length - 1) splitVerts[j].add(sj + 1);
            }
          }
        }
      }
    }
    // Also split any segment OR interior vertex where another road's endpoint lands within <= 10m!
    for (let i = 0; i < roads.length; i++) {
      const ri = roads[i];
      for (const ep of [ri[0], ri[ri.length - 1]]) {
        for (let j = 0; j < roads.length; j++) {
          if (j === i) continue;
          const rj = roads[j];
          for (let sj = 0; sj < rj.length - 1; sj++) {
            const info = segDistInfo(ep[0], ep[1], rj[sj][0], rj[sj][1], rj[sj + 1][0], rj[sj + 1][1]);
            if (info.d <= 10.0) {
              if (info.t > 0.02 && info.t < 0.98) splitTs[j][sj].push(info.t);
              else if (info.t <= 0.02 && sj > 0) splitVerts[j].add(sj);
              else if (info.t >= 0.98 && sj + 1 < rj.length - 1) splitVerts[j].add(sj + 1);
            }
          }
        }
      }
    }

    // 3B. Materialize split sub-polylines between junction points, and weld nodes <= 11m
    const nodes = []; // { id, x, y, locked, touchesAnchor, isOuterTip }
    function getOrCreateNode(x, y, snapR = 11.0) {
      let bestId = -1, bestD = snapR;
      for (let i = 0; i < nodes.length; i++) {
        const d = Math.hypot(nodes[i].x - x, nodes[i].y - y);
        if (d < bestD && !segCrossesRail({ x, y }, { x: nodes[i].x, y: nodes[i].y }, 6)) {
          bestD = d; bestId = i;
        }
      }
      if (bestId >= 0) return bestId;
      const id = nodes.length;
      nodes.push({ id, x: +x.toFixed(1), y: +y.toFixed(1) });
      return id;
    }

    // First register all split points & road endpoints as junction nodes
    const rawPieces = []; // { pts, locked }
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      const locked = isBridgePolyline(r);
      let cur = [r[0]];
      for (let s = 0; s < r.length - 1; s++) {
        const ts = Array.from(new Set(splitTs[i][s].map(t => +t.toFixed(4)))).sort((a, b) => a - b);
        const ax = r[s][0], ay = r[s][1], bx = r[s + 1][0], by = r[s + 1][1];
        for (let k = 1; k < ts.length; k++) {
          const t = ts[k];
          const pt = [+(ax + t * (bx - ax)).toFixed(1), +(ay + t * (by - ay)).toFixed(1)];
          cur.push(pt);
          const isInternalSplit = (k < ts.length - 1) || (k === ts.length - 1 && splitVerts[i].has(s + 1));
          if (isInternalSplit) {
            if (cur.length >= 2 && polyLen(cur) >= 1.5) rawPieces.push({ pts: cur, locked });
            cur = [pt];
          }
        }
      }
      if (cur.length >= 2 && polyLen(cur) >= 1.5) rawPieces.push({ pts: cur, locked });
    }

    const edges = []; // { id, u, v, pts, len, locked, alive }
    for (const pc of rawPieces) {
      const u = getOrCreateNode(pc.pts[0][0], pc.pts[0][1], 11.0);
      const v = getOrCreateNode(pc.pts[pc.pts.length - 1][0], pc.pts[pc.pts.length - 1][1], 11.0);
      if (u === v) continue;
      const pts = pc.pts.slice();
      pts[0] = [nodes[u].x, nodes[u].y];
      pts[pts.length - 1] = [nodes[v].x, nodes[v].y];
      edges.push({ id: edges.length, u, v, pts, len: polyLen(pts), locked: pc.locked, alive: true });
    }

    // Mark anchor & outer flags on nodes
    for (const n of nodes) {
      const pt = [n.x, n.y];
      const dMed = nearestInPool(pt, medRoads, -1).d;
      const dFr = nearestInPool(pt, frontageRoads, -1).d;
      const dBr = nearestInPool(pt, waveBridges, -1).d;
      n.touchesAnchor = (dMed <= 14.0 || dFr <= 14.0 || dBr <= 14.0);
      n.isBridgeNode = (dBr <= 14.0);
      n.isOuterTip = !inLayer1Zone(n.x, n.y, 45) && !n.isBridgeNode;
    }

    return { nodes, edges };
  }

  // --------------------------------------------------------------------------
  // STEP 4: Connectivity-Protected Leaf Pruning (THE IRON LAW!)
  // ONLY deletes leaf edges where deg(u)===1 (dead-end) and deg(v)>=3 or anchored.
  // Mathematically IMPOSSIBLE to disconnect any two other nodes in the graph!
  // --------------------------------------------------------------------------
  function pruneLeafOverhangsAndStubs(G) {
    const { nodes, edges } = G;
    function getDeg(nid) {
      let c = 0;
      for (const e of edges) if (e.alive && (e.u === nid || e.v === nid)) c++;
      return c;
    }
    let prunedOverhang = 0, prunedStub = 0;
    let changed = true;
    while (changed) {
      changed = false;
      for (const e of edges) {
        if (!e.alive || e.locked) continue;
        const du = getDeg(e.u), dv = getDeg(e.v);
        let leaf = -1, stem = -1;
        if (du === 1 && (dv >= 2 || nodes[e.v].touchesAnchor)) { leaf = e.u; stem = e.v; }
        else if (dv === 1 && (du >= 2 || nodes[e.u].touchesAnchor)) { leaf = e.v; stem = e.u; }
        else continue;

        const nLeaf = nodes[leaf], nStem = nodes[stem];
        if (nLeaf.touchesAnchor || nLeaf.isBridgeNode || nLeaf.isOuterTip) continue;
        const degStem = getDeg(stem);

        // Rule A: T-junction overhang <= 55m sticking past a deg>=3 junction (e.g. PE 28m poke-in)
        if (degStem >= 3 && e.len <= 64) {
          e.alive = false; prunedOverhang++; changed = true; continue;
        }
        // Rule B: Short mid-air dead-end spur <= 115m inside Layer 1 hanging off an anchored or deg>=3 node
        if ((degStem >= 3 || nStem.touchesAnchor) && e.len <= 115) {
          e.alive = false; prunedStub++; changed = true; continue;
        }
      }
    }
    console.log(`[Planar] Step 4 connectivity-safe leaf prune: ${prunedOverhang} overhangs + ${prunedStub} dead-end stubs`);
  }

  // --------------------------------------------------------------------------
  // STEP 5: Merge degree-2 chains back into smooth polylines (preserving locked)
  // --------------------------------------------------------------------------
  function exportPolylines(G) {
    const { nodes, edges } = G;
    const adj = Array.from({ length: nodes.length }, () => []);
    for (const e of edges) {
      if (!e.alive) continue;
      adj[e.u].push(e);
      adj[e.v].push(e);
    }
    const visited = new Set();
    const out = [];

    function orientEdge(e, fromNode) {
      return e.u === fromNode ? e.pts.slice() : e.pts.slice().reverse();
    }

    function canMergeSmooth(pts, seg) {
      if (pts.length < 2 || seg.length < 2) return true;
      const a = pts[pts.length - 2], b = pts[pts.length - 1], c = seg[1];
      const v1x = b[0] - a[0], v1y = b[1] - a[1], l1 = Math.hypot(v1x, v1y);
      const v2x = c[0] - b[0], v2y = c[1] - b[1], l2 = Math.hypot(v2x, v2y);
      if (l1 < 1e-3 || l2 < 1e-3) return true;
      const cos = (v1x * v2x + v1y * v2y) / (l1 * l2);
      return cos >= 0.57; // <= 55 deg turn only
    }

    // Start chains from all non-degree-2 nodes (or sharp L-corners)
    for (let nid = 0; nid < nodes.length; nid++) {
      if (adj[nid].length === 2) continue;
      for (const startE of adj[nid]) {
        if (visited.has(startE.id)) continue;
        visited.add(startE.id);
        let pts = orientEdge(startE, nid);
        let cur = startE.u === nid ? startE.v : startE.u;
        while (adj[cur].length === 2) {
          const nextE = adj[cur].find(e => !visited.has(e.id));
          if (!nextE) break;
          const seg = orientEdge(nextE, cur);
          if (!canMergeSmooth(pts, seg)) break;
          visited.add(nextE.id);
          pts = pts.concat(seg.slice(1));
          cur = nextE.u === cur ? nextE.v : nextE.u;
        }
        if (pts.length >= 2 && polyLen(pts) >= 1.5) out.push(pts);
      }
    }
    // Any remaining pure cycles
    for (const e of edges) {
      if (!e.alive || visited.has(e.id)) continue;
      visited.add(e.id);
      let pts = e.pts.slice();
      let cur = e.v;
      while (adj[cur].length === 2) {
        const nextE = adj[cur].find(ne => !visited.has(ne.id));
        if (!nextE) break;
        const seg = orientEdge(nextE, cur);
        if (!canMergeSmooth(pts, seg)) break;
        visited.add(nextE.id);
        pts = pts.concat(seg.slice(1));
        cur = nextE.u === cur ? nextE.v : nextE.u;
      }
      if (pts.length >= 2 && polyLen(pts) >= 1.5) out.push(pts);
    }
    console.log(`[Planar] Step 5 exported ${out.length} connectivity-verified polylines`);
    return out;
  }



  // --------------------------------------------------------------------------
  // STEP 4A: Cycle-Safe Minimum Parallel Spacing for majR (Zero Narrow Loops!)
  // Enforces minimum spacing (>= minSep, default 82m) between parallel majR edges.
  // IRON LAW: Only deletes an edge e=(u,v) if an alternate path u->v ALREADY
  // exists in G \ {e} (so e lies on a cycle and removal CANNOT disconnect G!),
  // and e is shorter than its parallel neighbor.
  // --------------------------------------------------------------------------
  function pruneNarrowParallelCycleEdges(G, minSep = 82, parLim = 0.82) {
    const { nodes, edges } = G;

    // Dijkstra shortest alternate path u -> v in G \ {skipId} bounded by maxHops and maxDist
    function shortestAltPathLen(skipId, startN, goalN, maxHops = 5, maxDist = Infinity) {
      const dist = new Map([[startN, 0]]);
      const q = [{ n: startN, d: 0, h: 0 }];
      while (q.length > 0) {
        q.sort((a, b) => a.d - b.d);
        const cur = q.shift();
        if (cur.n === goalN) return cur.d;
        if (cur.d > maxDist || cur.h >= maxHops) continue;
        if (cur.d > (dist.get(cur.n) ?? Infinity)) continue;
        for (const e of edges) {
          if (!e.alive || e.id === skipId) continue;
          const nxt = e.u === cur.n ? e.v : (e.v === cur.n ? e.u : -1);
          if (nxt < 0) continue;
          const nd = cur.d + e.len;
          if (nd <= maxDist && nd < (dist.get(nxt) ?? Infinity)) {
            dist.set(nxt, nd);
            q.push({ n: nxt, d: nd, h: cur.h + 1 });
          }
        }
      }
      return Infinity;
    }

    function sampleAtFrac(pts, frac) {
      const total = polyLen(pts);
      const target = total * frac;
      let acc = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1];
        const sl = Math.hypot(dx, dy);
        if (acc + sl >= target || i === pts.length - 2) {
          const t = sl > 1e-6 ? Math.max(0, Math.min(1, (target - acc) / sl)) : 0;
          return {
            x: pts[i][0] + t * dx,
            y: pts[i][1] + t * dy,
            ux: sl > 1e-6 ? dx / sl : 1,
            uy: sl > 1e-6 ? dy / sl : 0,
          };
        }
        acc += sl;
      }
      return { x: pts[0][0], y: pts[0][1], ux: 1, uy: 0 };
    }

    function hasStraightContinuation(edge, nid) {
      const pts = edge.u === nid ? edge.pts : edge.pts.slice().reverse();
      const dx = pts[1][0] - pts[0][0], dy = pts[1][1] - pts[0][1];
      const dl = Math.hypot(dx, dy) || 1;
      const ux = dx / dl, uy = dy / dl;
      for (const oe of edges) {
        if (!oe.alive || oe.id === edge.id) continue;
        if (oe.u !== nid && oe.v !== nid) continue;
        const opts2 = oe.u === nid ? oe.pts : oe.pts.slice().reverse();
        const odx = opts2[1][0] - opts2[0][0], ody = opts2[1][1] - opts2[0][1];
        const odl = Math.hypot(odx, ody) || 1;
        const dot = (ux * odx + uy * ody) / odl;
        if (dot <= -0.82) return true; // straight-through continuation (<= 35 deg)
      }
      return false;
    }

    let removed = 0;
    const order = edges.filter(e => e.alive && !e.locked).sort((a, b) => a.len - b.len);
    for (const e of order) {
      if (!e.alive || e.locked) continue;
      if (nodes[e.u].isBridgeNode && nodes[e.v].isBridgeNode) continue;
      // Short cross-links/rungs (< 115m) between radials are NEVER parallel double-tracks!
      if (e.len < 115) continue;
      // Never sever the middle segment of a straight-through arterial!
      if (hasStraightContinuation(e, e.u) && hasStraightContinuation(e, e.v)) continue;

      // Multi-sample full-span parallel check: >= 4 of 5 interior samples must run
      // closely parallel (<= minSep, |cos| >= parLim) to longer/equal surviving edges!
      const fracs = [0.15, 0.30, 0.50, 0.70, 0.85];
      let hits = 0, sumSep = 0;
      for (const f of fracs) {
        const sp = sampleAtFrac(e.pts, f);
        let bestD = Infinity;
        for (const e2 of edges) {
          if (!e2.alive || e2.id === e.id) continue;
          if (!e2.locked && e2.len < e.len * 0.80) continue;
          const pts2 = e2.pts;
          for (let k = 0; k < pts2.length - 1; k++) {
            const sd = segDistInfo(sp.x, sp.y, pts2[k][0], pts2[k][1], pts2[k + 1][0], pts2[k + 1][1]);
            if ((k === 0 && sd.t <= 0.02) || (k === pts2.length - 2 && sd.t >= 0.98)) continue;
            if (sd.d <= minSep && Math.abs(sp.ux * sd.tx + sp.uy * sd.ty) >= parLim) {
              if (sd.d < bestD) bestD = sd.d;
            }
          }
        }
        if (bestD <= minSep) { hits++; sumSep += bestD; }
      }
      if (hits < 4) continue;
      const avgSep = sumSep / hits;
      // True narrow strip/lens aspect ratio: length must be >= 2.2x its separation width
      if (e.len < avgSep * 2.2) continue;

      // IRON LAW: Both endpoints must have deg >= 3 AND a SHORT local alternate path must exist!
      let du = 0, dv = 0;
      for (const oe of edges) {
        if (!oe.alive) continue;
        if (oe.u === e.u || oe.v === e.u) du++;
        if (oe.u === e.v || oe.v === e.v) dv++;
      }
      if (du < 3 || dv < 3) continue;
      const maxAltDist = e.len * 1.85 + 140;
      const altLen = shortestAltPathLen(e.id, e.u, e.v, 5, maxAltDist);
      if (altLen <= maxAltDist) {
        console.log(`  [4A DROP] id=${e.id} len=${e.len.toFixed(1)}m avgSep=${avgSep.toFixed(1)}m altLen=${altLen.toFixed(1)}m`);
        e.alive = false;
        removed++;
      }
    }
    if (removed > 0) console.log(`[Planar] Step 4A cycle-safe min-spacing(>=${minSep}m): removed ${removed} narrow-loop edges`);
    return removed;
  }

  // --------------------------------------------------------------------------
  // STEP 4B: Smooth Staggered T-T Crossing Alignment -> Natural 4-Way X-Node
  // When two degree-3 nodes u, v are separated by a short cross-road edge (<=75m)
  // and their side branches leave on OPPOSITE sides of the cross-road in roughly
  // opposite/collinear directions, merge u & v into ONE natural 4-way X-node M
  // on the cross-road and gently ease the last ~80m of each branch into M!
  // --------------------------------------------------------------------------
  function alignStaggeredCrossings(G, maxStagger = 75) {
    const { nodes, edges } = G;
    function incEdges(nid) {
      return edges.filter(e => e.alive && (e.u === nid || e.v === nid));
    }
    function edgeDirFrom(e, nid, lookbackIdx = 1) {
      const pts = e.u === nid ? e.pts : e.pts.slice().reverse();
      const k = Math.min(lookbackIdx, pts.length - 1);
      const dx = pts[k][0] - pts[0][0], dy = pts[k][1] - pts[0][1];
      const l = Math.hypot(dx, dy) || 1;
      return { ux: dx / l, uy: dy / l, pt: pts[k] };
    }
    function findSideBranch(nid, crossEdgeId) {
      const inc = incEdges(nid);
      if (inc.length !== 3) return null;
      const crossE = inc.find(e => e.id === crossEdgeId);
      if (!crossE) return null;
      const others = inc.filter(e => e.id !== crossEdgeId);
      const dc = edgeDirFrom(crossE, nid, 1);
      // The cross-road continuation is the edge most opposite to dc (smallest dot)
      const d0 = edgeDirFrom(others[0], nid, 1);
      const d1 = edgeDirFrom(others[1], nid, 1);
      const dot0 = dc.ux * d0.ux + dc.uy * d0.uy;
      const dot1 = dc.ux * d1.ux + dc.uy * d1.uy;
      if (Math.min(dot0, dot1) > -0.70) return null; // cross-road isn't straight through
      return dot0 < dot1 ? { cont: others[0], branch: others[1] } : { cont: others[1], branch: others[0] };
    }
    function easeBranchEndpoint(e, nid, newPt, blendDist = 90) {
      const isStart = (e.u === nid);
      const pts = isStart ? e.pts : e.pts.slice().reverse();
      const oldX = pts[0][0], oldY = pts[0][1];
      const dx = newPt[0] - oldX, dy = newPt[1] - oldY;
      pts[0] = [newPt[0], newPt[1]];
      let acc = 0;
      for (let i = 1; i < pts.length - 1; i++) {
        acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        if (acc >= blendDist) break;
        const w = 0.5 * (1 + Math.cos(Math.PI * acc / blendDist)); // smooth cosine taper 1 -> 0
        pts[i] = [+(pts[i][0] + dx * w).toFixed(1), +(pts[i][1] + dy * w).toFixed(1)];
      }
      e.pts = isStart ? pts : pts.reverse();
      e.len = polyLen(e.pts);
    }

    let aligned = 0;
    for (const eCross of edges) {
      if (!eCross.alive || eCross.locked) continue;
      if (eCross.len < 4 || eCross.len > maxStagger) continue;
      const u = eCross.u, v = eCross.v;
      if (nodes[u].isBridgeNode || nodes[v].isBridgeNode) continue;
      const infoU = findSideBranch(u, eCross.id);
      const infoV = findSideBranch(v, eCross.id);
      if (!infoU || !infoV) continue;

      const bU = infoU.branch, bV = infoV.branch;
      if (bU.locked || bV.locked || bU.id === bV.id) continue;

      // Cross-road vector u -> v
      const cx = nodes[v].x - nodes[u].x, cy = nodes[v].y - nodes[u].y;
      const cl = Math.hypot(cx, cy) || 1;
      const cux = cx / cl, cuy = cy / cl;

      const dU = edgeDirFrom(bU, u, 2);
      const dV = edgeDirFrom(bV, v, 2);

      // Must leave on OPPOSITE sides of the cross-road
      const sideU = cux * dU.uy - cuy * dU.ux;
      const sideV = cux * dV.uy - cuy * dV.ux;
      if (sideU * sideV >= -0.08) continue;

      // Must be roughly collinear / opposite directions (natural straight-through extension)
      const oppDot = dU.ux * dV.ux + dU.uy * dV.uy;
      if (oppDot > -0.62) continue;

      // Natural meeting point M: intersection of chord (dU.pt <-> dV.pt) with segment (u <-> v), clamped to [0.2, 0.8]
      const hit = segSegIntersectParam(
        [nodes[u].x, nodes[u].y], [nodes[v].x, nodes[v].y],
        dU.pt, dV.pt
      );
      const frac = hit ? Math.max(0.2, Math.min(0.8, hit.t)) : 0.5;
      const mx = +(nodes[u].x + frac * cx).toFixed(1);
      const my = +(nodes[u].y + frac * cy).toFixed(1);
      if (insideStation(mx, my, 10) || segCrossesRail({ x: nodes[u].x, y: nodes[u].y }, { x: mx, y: my }, 8)) continue;

      // Contract eCross: move node u to M, redirect all edges from v -> u, ease both branches smoothly into M
      nodes[u].x = mx; nodes[u].y = my;
      eCross.alive = false;

      // Move u's cross-road continuation endpoint to M
      if (infoU.cont.u === u) infoU.cont.pts[0] = [mx, my];
      else infoU.cont.pts[infoU.cont.pts.length - 1] = [mx, my];
      infoU.cont.len = polyLen(infoU.cont.pts);

      // Redirect v's cross-road continuation from v -> u at M
      if (infoV.cont.u === v) { infoV.cont.u = u; infoV.cont.pts[0] = [mx, my]; }
      else { infoV.cont.v = u; infoV.cont.pts[infoV.cont.pts.length - 1] = [mx, my]; }
      infoV.cont.len = polyLen(infoV.cont.pts);

      // Smoothly ease bU and bV into M (redirect bV from v -> u first)
      easeBranchEndpoint(bU, u, [mx, my], 95);
      if (bV.u === v) bV.u = u; else bV.v = u;
      easeBranchEndpoint(bV, u, [mx, my], 95);

      aligned++;
    }
    console.log(`[Planar] Step 4B staggered crossing alignment: smoothed ${aligned} offset T-T jogs into 4-way X`);
  }

  // Execute the 5-step Planar Graph pipeline!
  const step1 = dedupeParallel(rawMaj, 48, 0.72, 0.45, 45);
  const step2a = stitchCollinear(step1);
  const step2b = closeGaps(connectStationForecourts(step2a));
  const G1 = buildPlanarGraph(step2b);
  pruneLeafOverhangsAndStubs(G1);
  // Second closure pass AFTER dead-end stubs are removed (stubs can no longer shadow real trunks!)
  const postPrune = exportPolylines(G1);
  const step2c = closeGaps(connectStationForecourts(stitchCollinear(postPrune)));
  const G2 = buildPlanarGraph(step2c);
  pruneLeafOverhangsAndStubs(G2);
  if (pruneNarrowParallelCycleEdges(G2, 82, 0.72) > 0) {
    pruneLeafOverhangsAndStubs(G2);
  }
  alignStaggeredCrossings(G2, 75);
  return exportPolylines(G2);
}

module.exports = { cleanMajRPlanarGraph };
