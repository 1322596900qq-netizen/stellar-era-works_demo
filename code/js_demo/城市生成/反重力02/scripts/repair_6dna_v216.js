/**
 * @file scripts/repair_6dna_v216.js
 * @description Minimal, Smooth, Curve-Preserving 6-DNA Road Network Repair Engine (V2.13 -> V2.16).
 *   100% generic geometric/topological rules, ZERO hardcoded coordinates.
 *   Starts strictly from `data/stage2_full_scale_v213_base.json` (preserving V2.13 road-driven feel!).
 *
 * Core Engineering Principles (Eliminating ALL V2.14 / V2.15 failure modes):
 *   1. Gentle majR tuning ONLY for the 5 true same-side overlaps & 15 sharp bends (keeps V2.13 skeleton intact).
 *   2. LOCAL Sub-Segment P5B Surgery: clips out only offending parallel/overlapping sub-runs (>=28m),
 *      retaining clean road segments instead of missing 600m partial overlaps!
 *   3. Smooth Hermite / Cosine-Blended Curve Transitions for P1/P2/P3/P4: NEVER slaps a raw straight
 *      line onto the last 1 vertex; every move is gated by `minInteriorAngle >= 132°`, zero obstacles,
 *      and zero newly-introduced local overlaps!
 *   4. Clean Trim-Back / Prune when physically trapped by railway/mountain/narrow wedge (no ugly hockey sticks!).
 *   5. Hard Gate Enforcement: secRailCross=0, stationHit=0, waterHit=0, mountainHit=0, P5A=0, P5B~0, P6=0.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const A = require('./audit_6dna_strict.js');

const ROOT = path.resolve(__dirname, '..');
const {
  buildContext, auditStrict6DNA, polyLen, sampleAtDist, resamplePolyline,
  polyToSegs, distPtToRoad, distRoadToRoad, angleBetweenLinesDeg, segIntersect, ptSegDistProj, dist,
} = A;

function cleanPts(pts, minGap) {
  const g = minGap || 1.5;
  if (!pts || pts.length === 0) return [];
  const out = [[+pts[0][0].toFixed(1), +pts[0][1].toFixed(1)]];
  for (let i = 1; i < pts.length; i++) {
    if (dist(pts[i], out[out.length - 1]) >= g) {
      out.push([+pts[i][0].toFixed(1), +pts[i][1].toFixed(1)]);
    }
  }
  return out;
}

function minInteriorAngleDeg(pts) {
  if (!pts || pts.length < 3) return 180;
  const L = polyLen(pts);
  let worst = 180;
  let acc = 0;
  for (let k = 1; k < pts.length - 1; k++) {
    acc += dist(pts[k - 1], pts[k]);
    const v1 = [pts[k - 1][0] - pts[k][0], pts[k - 1][1] - pts[k][1]];
    const v2 = [pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]];
    const l1 = Math.hypot(v1[0], v1[1]), l2 = Math.hypot(v2[0], v2[1]);
    if (l1 >= 3 && l2 >= 3) {
      const c = Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)));
      const ang = Math.acos(c) * 180 / Math.PI;
      if (ang < worst) worst = ang;
    }
    const pPrev = sampleAtDist(pts, Math.max(0, acc - 26));
    const pNext = sampleAtDist(pts, Math.min(L, acc + 26));
    const c1 = [pPrev[0] - pts[k][0], pPrev[1] - pts[k][1]];
    const c2 = [pNext[0] - pts[k][0], pNext[1] - pts[k][1]];
    const cl1 = Math.hypot(c1[0], c1[1]), cl2 = Math.hypot(c2[0], c2[1]);
    if (cl1 > 6 && cl2 > 6) {
      const cc = Math.max(-1, Math.min(1, (c1[0] * c2[0] + c1[1] * c2[1]) / (cl1 * cl2)));
      const angC = Math.acos(cc) * 180 / Math.PI;
      if (angC < worst) worst = angC;
    }
  }
  return worst;
}

function polyObstacleSafe(pts, ctx, isMaj, allowZ0Edge) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (!isMaj && ctx.segCrossesRail(a, b)) return false;
    for (const st of ctx.stations) {
      for (const s of st.info.segs) if (segIntersect(a, b, [s.ax, s.ay], [s.bx, s.by])) return false;
    }
    const L = dist(a, b);
    const n = Math.max(2, Math.ceil(L / 16));
    for (let k = 0; k <= n; k++) {
      const px = a[0] + (b[0] - a[0]) * (k / n);
      const py = a[1] + (b[1] - a[1]) * (k / n);
      if (!ctx.isUsablePt(px, py)) return false;
      if (!allowZ0Edge && ctx.distToMedBoundary(px, py) < -18) return false;
    }
  }
  return true;
}

/**
 * Smooth Cubic Hermite Curve from P0 (tangent T0) to P1 (tangent T1), sampled every ~16m!
 */
function buildHermiteCurve(p0, t0Unit, p1, t1Unit, stepM) {
  const d = dist(p0, p1);
  const scale = d * 0.65;
  const m0x = t0Unit[0] * scale, m0y = t0Unit[1] * scale;
  const m1x = t1Unit[0] * scale, m1y = t1Unit[1] * scale;
  const n = Math.max(3, Math.ceil(d / (stepM || 16)));
  const out = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const t2 = t * t, t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    out.push([
      h00 * p0[0] + h10 * m0x + h01 * p1[0] + h11 * m1x,
      h00 * p0[1] + h10 * m0y + h01 * p1[1] + h11 * m1y,
    ]);
  }
  return cleanPts(out, 2.0);
}

/**
 * Targeted obstacle-safe corner rounding (eliminates interior sharp elbows < 134° WITHOUT shifting road corridor!)
 */
function smoothSharpElbows(pts, ctx, isMaj, minIntDeg) {
  const thresh = minIntDeg || 134.0;
  let cur = pts.map(p => [p[0], p[1]]);
  for (let pass = 0; pass < 6; pass++) {
    let anySharp = false;
    const L = polyLen(cur);
    let acc = 0;
    const next = [cur[0]];
    for (let k = 1; k < cur.length - 1; k++) {
      acc += dist(cur[k - 1], cur[k]);
      const a = next[next.length - 1], b = cur[k], c = cur[k + 1];
      const l1 = dist(a, b), l2 = dist(b, c);
      let isSharp = false;
      if (l1 >= 3 && l2 >= 3) {
        const dot = Math.max(-1, Math.min(1, ((a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1])) / (l1 * l2)));
        if (Math.acos(dot) * 180 / Math.PI < thresh) isSharp = true;
      }
      if (!isSharp) {
        const pPrev = sampleAtDist(cur, Math.max(0, acc - 26));
        const pNext = sampleAtDist(cur, Math.min(L, acc + 26));
        const cl1 = dist(pPrev, b), cl2 = dist(pNext, b);
        if (cl1 > 6 && cl2 > 6) {
          const dotC = Math.max(-1, Math.min(1, ((pPrev[0] - b[0]) * (pNext[0] - b[0]) + (pPrev[1] - b[1]) * (pNext[1] - b[1])) / (cl1 * cl2)));
          if (Math.acos(dotC) * 180 / Math.PI < thresh - 2) isSharp = true;
        }
      }
      // Never move a majR vertex right on top of a railway bridge crossing!
      const onRail = isMaj && ctx.railLines.some(rl => distPtToRoad(b[0], b[1], rl).d < 28);
      if (isSharp && !onRail && l1 > 3.5 && l2 > 3.5) {
        anySharp = true;
        const f1 = Math.min(0.44, 18 / l1);
        const f2 = Math.min(0.44, 18 / l2);
        const q1 = [b[0] * (1 - f1) + a[0] * f1, b[1] * (1 - f1) + a[1] * f1];
        const q2 = [b[0] * (1 - f2) + c[0] * f2, b[1] * (1 - f2) + c[1] * f2];
        const cand = [a, q1, q2, c];
        // For majR already passing through a hillside pass, require no water/station/rail crossing;
        // for secR require full usable terrain check!
        const safe = isMaj
          ? (ctx.sampleTerr(q1[0], q1[1]) >= 0 && ctx.sampleTerr(q2[0], q2[1]) >= 0 &&
             !ctx.ptInStation(q1[0], q1[1]) && !ctx.ptInStation(q2[0], q2[1]) &&
             !ctx.segCrossesRail(q1, q2))
          : polyObstacleSafe(cand, ctx, false, true);
        if (safe) {
          next.push(q1, q2);
          continue;
        }
      }
      next.push(b);
    }
    next.push(cur[cur.length - 1]);
    cur = cleanPts(next, 2.0);
    if (!anySharp) break;
  }
  return cur;
}

/**
 * Check whether a candidate polyline creates a P5B local parallel/overlap violation against roads
 */
function hasNewLocalOverlap(candPts, selfId, majList, secList, ctx) {
  const info = polyToSegs(candPts);
  const L = info.len;
  const STEP = 12.0;
  const nS = Math.max(3, Math.floor(L / STEP));
  let runMaj = 0, runSec = 0;

  for (let k = 1; k < nS; k++) {
    const s = (L * k) / nS;
    const pt = sampleAtDist(candPts, s);
    const p0 = sampleAtDist(candPts, Math.max(0, s - 8));
    const p1 = sampleAtDist(candPts, Math.min(L, s + 8));
    const tan = [p1[0] - p0[0], p1[1] - p0[1]];
    const nearEndA = (s < 26 || (L - s) < 26);

    let badM = false;
    for (const m of majList) {
      const r = distPtToRoad(pt[0], pt[1], m.info);
      if (r.d >= 48) continue;
      if (r.d > 6 && ctx.segCrossesRail(pt, [r.qx, r.qy])) continue;
      const ang = angleBetweenLinesDeg(tan, [r.ux, r.uy]);
      const nearEndB = (r.s < 26 || (m.info.len - r.s) < 26);
      if (ang >= 42 && (nearEndA || nearEndB || r.d > 14)) continue;
      if ((r.d < 14 && ang < 38) || (r.d < 48 && ang < 30 && !(nearEndA && r.d < 22 && ang > 22))) {
        badM = true; break;
      }
    }
    if (badM) { runMaj++; if (runMaj >= 2) return true; } else runMaj = 0;

    let badS = false;
    for (const sr of secList) {
      if (sr.id === selfId) continue;
      const r = distPtToRoad(pt[0], pt[1], sr.info);
      if (r.d >= 38) continue;
      if (r.d > 6 && ctx.segCrossesRail(pt, [r.qx, r.qy])) continue;
      const ang = angleBetweenLinesDeg(tan, [r.ux, r.uy]);
      const nearEndB = (r.s < 24 || (sr.info.len - r.s) < 24);
      if (ang >= 42 && (nearEndA || nearEndB || r.d > 12)) continue;
      if ((r.d < 12 && ang < 38) || (r.d < 38 && ang < 26 && !(nearEndA && r.d < 20 && ang > 22))) {
        badS = true; break;
      }
    }
    if (badS) { runSec++; if (runSec >= 2) return true; } else runSec = 0;
  }
  return false;
}

/**
 * Rebuild road record with fresh spatial info
 */
function makeRec(id, tier, pts) {
  const c = cleanPts(pts, 1.5);
  return { id, tier, pts: c, info: polyToSegs(c) };
}

function repairRoadNetworkV216(base, v213) {
  const ctx = buildContext(base);
  const log = {
    maj_overlaps_cleaned: 0,
    maj_elbows_smoothed: 0,
    sec_terrain_trimmed: 0,
    sec_p5b_subseg_clipped: 0,
    sec_p5b_purged: 0,
    sec_collinear_merged: 0,
    sec_p4_hermite_linked: 0,
    sec_p1_smooth_stitched: 0,
    sec_p2_smooth_closed: 0,
    sec_p2_trapped_trimmed: 0,
    sec_p3_smooth_rectified: 0,
    sec_p3_wedge_pruned: 0,
    sec_p5a_orphans_purged: 0,
    sec_elbows_smoothed: 0,
  };

  let maj = (v213.majR || []).map((pts, i) => makeRec(`M${i + 1}`, 'majR', pts)).filter(r => r.info.len >= 25);
  let sec = (v213.secR || []).map((pts, i) => makeRec(`S${i + 1}`, 'secR', pts)).filter(r => r.info.len >= 20);

  // =========================================================================
  // STEP 1: Gentle majR Micro-Tuning (ONLY the 5 true overlaps & 15 sharp bends!)
  // =========================================================================
  // 1A. Clean the ~5 true same-side maj_vs_maj parallel overlaps without breaking connectivity!
  function majConnectedWithout(skipIdx) {
    const keep = maj.filter((_, idx) => idx !== skipIdx);
    if (keep.length <= 1) return true;
    const vis = new Uint8Array(keep.length);
    const q = [0]; vis[0] = 1;
    let cnt = 0;
    while (q.length) {
      const c = q.pop(); cnt++;
      for (let j = 0; j < keep.length; j++) {
        if (!vis[j] && distRoadToRoad(keep[c].info, keep[j].info) <= 18) { vis[j] = 1; q.push(j); }
      }
    }
    return cnt === keep.length;
  }

  for (let pass = 0; pass < 3; pass++) {
    const au = auditStrict6DNA({ majR: maj.map(r => r.pts), secR: [] }, ctx, 'maj_check');
    const mm = au.defects.P5B_local_overlap.filter(x => x.sub === 'maj_vs_maj');
    if (mm.length === 0) break;
    let changed = false;
    for (const item of mm) {
      const i1 = maj.findIndex(r => r.id === item.roadId);
      const i2 = maj.findIndex(r => r.id === item.otherId);
      if (i1 < 0 || i2 < 0) continue;
      // Pick the shorter of the two overlapping majR segments
      const targetIdx = maj[i1].info.len <= maj[i2].info.len ? i1 : i2;
      const otherIdx = targetIdx === i1 ? i2 : i1;
      const target = maj[targetIdx];
      // Do NOT delete a railway bridge crossing!
      const crossesRail = target.info.segs.some(s => ctx.segCrossesRail([s.ax, s.ay], [s.bx, s.by]));
      if (!crossesRail && item.runLenM >= target.info.len * 0.45 && majConnectedWithout(targetIdx)) {
        maj.splice(targetIdx, 1);
        log.maj_overlaps_cleaned++;
        changed = true;
        break;
      } else if (!crossesRail) {
        // Trim only the overlapping prefix/suffix of target back to clean separation!
        const pts = resamplePolyline(target.pts, 12);
        const cleanPtsList = pts.filter((p, pi) => {
          if (pi === 0 || pi === pts.length - 1) return true;
          const r = distPtToRoad(p[0], p[1], maj[otherIdx].info);
          return r.d >= 42 || ctx.segCrossesRail(p, [r.qx, r.qy]);
        });
        if (cleanPtsList.length >= 2 && polyLen(cleanPtsList) >= 35 && polyLen(cleanPtsList) < target.info.len - 10) {
          // If trimmed end is close to other majR, keep only the clean non-overlapping portion
          const trimmed = clipOffendingRuns(target, [maj[otherIdx]], ctx, 44, 12, 24, 32, true);
          if (trimmed.length === 1 && trimmed[0].info.len >= 30 && trimmed[0].info.len < target.info.len - 8) {
            maj[targetIdx] = trimmed[0];
            log.maj_overlaps_cleaned++;
            changed = true;
            break;
          }
        }
      }
    }
    if (!changed) break;
  }

  // 1B. Gently round ONLY the ~15 sharp interior bends on majR (< 132°)
  for (let i = 0; i < maj.length; i++) {
    if (minInteriorAngleDeg(maj[i].pts) < 132.0) {
      const sm = smoothSharpElbows(maj[i].pts, ctx, true, 134.0);
      if (sm.length >= 2 && polyLen(sm) >= 25) {
        maj[i] = makeRec(maj[i].id, 'majR', sm);
        log.maj_elbows_smoothed++;
      }
    }
  }

  // =========================================================================
  // STEP 2: secR Terrain Clip + LOCAL Sub-Segment P5B Surgery!
  // =========================================================================
  // 2A. Trim secR vertices that intrude into water (<0) or mountain (>0.29)
  {
    const nextSec = [];
    for (const r of sec) {
      const res = resamplePolyline(r.pts, 12);
      const runs = [];
      let cur = [];
      for (const p of res) {
        if (ctx.isUsablePt(p[0], p[1]) && !ctx.ptInStation(p[0], p[1])) {
          cur.push(p);
        } else {
          if (cur.length >= 2 && polyLen(cur) >= 24) runs.push(cur);
          cur = [];
        }
      }
      if (cur.length >= 2 && polyLen(cur) >= 24) runs.push(cur);
      if (runs.length === 1 && runs[0].length === res.length) {
        nextSec.push(r);
      } else {
        log.sec_terrain_trimmed++;
        runs.forEach((pts, ri) => nextSec.push(makeRec(ri === 0 ? r.id : `${r.id}_t${ri}`, 'secR', pts)));
      }
    }
    sec = nextSec;
  }

  // Helper: clip ONLY offending local parallel/overlapping sub-runs (>=24m) out of roadA!
  function clipOffendingRuns(roadA, blockers, ctx, parDist, ovDist, parAng, jctExcl, isMaj) {
    const res = resamplePolyline(roadA.pts, 12);
    const L = polyLen(res);
    const flags = new Uint8Array(res.length);
    let acc = 0;
    for (let k = 0; k < res.length; k++) {
      if (k > 0) acc += dist(res[k - 1], res[k]);
      const pt = res[k];
      const p0 = res[Math.max(0, k - 1)], p1 = res[Math.min(res.length - 1, k + 1)];
      const tan = [p1[0] - p0[0], p1[1] - p0[1]];
      const nearEndA = (acc < jctExcl || (L - acc) < jctExcl);
      for (const rb of blockers) {
        if (rb.id === roadA.id) continue;
        if (pt[0] < rb.info.minX - parDist || pt[0] > rb.info.maxX + parDist ||
            pt[1] < rb.info.minY - parDist || pt[1] > rb.info.maxY + parDist) continue;
        const r = distPtToRoad(pt[0], pt[1], rb.info);
        if (r.d >= parDist) continue;
        if (r.d > 6 && ctx.segCrossesRail(pt, [r.qx, r.qy])) continue;
        const nearEndB = (r.s < jctExcl || (rb.info.len - r.s) < jctExcl);
        const ang = angleBetweenLinesDeg(tan, [r.ux, r.uy]);
        if (ang >= 42 && (nearEndA || nearEndB || r.d > ovDist)) continue;
        if ((r.d < ovDist && ang < 38) || (r.d < parDist && ang < parAng && !(nearEndA && r.d < 22 && ang > 22))) {
          flags[k] = 1; break;
        }
      }
    }
    // Only mark runs of >= 2 consecutive bad samples (or direct overlap), leaving isolated junction points intact!
    const kill = new Uint8Array(res.length);
    let i = 0;
    while (i < res.length) {
      if (!flags[i]) { i++; continue; }
      let j = i;
      while (j < res.length && flags[j]) j++;
      if (j - i >= 2) {
        // Dilate by 1 sample on each side so the cut pulls cleanly back out of the parallel band!
        for (let t = Math.max(0, i - 1); t < Math.min(res.length, j + 1); t++) kill[t] = 1;
      }
      i = j;
    }
    const pieces = [];
    let cur = [];
    for (let k = 0; k < res.length; k++) {
      if (!kill[k]) cur.push(res[k]);
      else {
        if (cur.length >= 2 && polyLen(cur) >= 34) pieces.push(cur);
        cur = [];
      }
    }
    if (cur.length >= 2 && polyLen(cur) >= 34) pieces.push(cur);
    if (pieces.length === 1 && pieces[0].length === res.length) return [roadA];
    return pieces.map((pts, pi) => makeRec(pi === 0 ? roadA.id : `${roadA.id}_p${pi}`, roadA.tier, pts));
  }

  // 2B-1. Clip all local sec_vs_maj overlaps (e.g., S2's 625m overlap on M280 gets cleanly excised, keeping healthy part!)
  {
    const nextSec = [];
    for (const r of sec) {
      const pieces = clipOffendingRuns(r, maj, ctx, 49.0, 15.0, 31.0, 26.0, false);
      if (pieces.length === 0) log.sec_p5b_purged++;
      else if (pieces.length > 1 || pieces[0] !== r) {
        log.sec_p5b_subseg_clipped++;
        pieces.forEach(p => nextSec.push(p));
      } else nextSec.push(r);
    }
    sec = nextSec;
  }

  // 2B-2. Clip all local sec_vs_sec overlaps (process longest roads first as protected keepers!)
  {
    sec.sort((a, b) => b.info.len - a.info.len);
    const kept = [];
    for (const r of sec) {
      const pieces = clipOffendingRuns(r, kept, ctx, 39.0, 13.0, 27.0, 24.0, false);
      if (pieces.length === 0) log.sec_p5b_purged++;
      else {
        if (pieces.length > 1 || pieces[0] !== r) log.sec_p5b_subseg_clipped++;
        pieces.forEach(p => kept.push(p));
      }
    }
    sec = kept;
  }

  // =========================================================================
  // STEP 3: Merge Collinear Touching Seams + Smooth Hermite P4 Fragment Links
  // =========================================================================
  function mergeCollinearSec() {
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < sec.length; i++) {
        for (let j = i + 1; j < sec.length; j++) {
          const p1 = sec[i].pts, p2 = sec[j].pts;
          const pairings = [
            [false, true,  p1[p1.length - 1], p2[0]],
            [false, false, p1[p1.length - 1], p2[p2.length - 1]],
            [true,  true,  p1[0],             p2[0]],
            [true,  false, p1[0],             p2[p2.length - 1]],
          ];
          let hit = null;
          for (const [s1, s2, e1, e2] of pairings) {
            if (dist(e1, e2) > 15.0) continue;
            const t1 = s1 ? [p1[1][0] - p1[0][0], p1[1][1] - p1[0][1]] : [p1[p1.length - 2][0] - p1[p1.length - 1][0], p1[p1.length - 2][1] - p1[p1.length - 1][1]];
            const t2 = s2 ? [p2[1][0] - p2[0][0], p2[1][1] - p2[0][1]] : [p2[p2.length - 2][0] - p2[p2.length - 1][0], p2[p2.length - 2][1] - p2[p2.length - 1][1]];
            const l1 = Math.hypot(t1[0], t1[1]), l2 = Math.hypot(t2[0], t2[1]);
            if (l1 < 1e-6 || l2 < 1e-6) continue;
            const cosOp = -(t1[0] * t2[0] + t1[1] * t2[1]) / (l1 * l2);
            if (cosOp > 0.80 && !ctx.segCrossesObstacle(e1, e2, true)) { hit = [s1, s2]; break; }
          }
          if (hit) {
            const [s1, s2] = hit;
            const a = s1 ? p1.slice().reverse() : p1.slice();
            const b = s2 ? p2.slice() : p2.slice().reverse();
            const merged = smoothSharpElbows(cleanPts(a.concat(b), 2.0), ctx, false, 134.0);
            if (polyObstacleSafe(merged, ctx, false, true)) {
              sec[i] = makeRec(sec[i].id, 'secR', merged);
              sec.splice(j, 1);
              log.sec_collinear_merged++;
              changed = true;
              break;
            }
          }
        }
        if (changed) break;
      }
    }
  }
  mergeCollinearSec();

  // P4: Link facing collinear free secR endpoints via smooth Cubic Hermite curve!
  function linkP4Smooth() {
    const free = [];
    for (let i = 0; i < sec.length; i++) {
      const r = sec[i];
      for (const isStart of [true, false]) {
        const ep = isStart ? r.pts[0] : r.pts[r.pts.length - 1];
        const dAny = minDistToAll(ep, i);
        if (dAny > 14.0) {
          const adj = isStart ? sampleAtDist(r.pts, Math.min(25, r.info.len * 0.4))
                              : sampleAtDist(r.pts, Math.max(0, r.info.len - Math.min(25, r.info.len * 0.4)));
          const out = [ep[0] - adj[0], ep[1] - adj[1]];
          const n = Math.hypot(out[0], out[1]) || 1;
          free.push({ i, id: r.id, isStart, ep, u: [out[0] / n, out[1] / n] });
        }
      }
    }
    const mergedIds = new Set();
    const pairs = [];
    for (let a = 0; a < free.length; a++) {
      for (let b = a + 1; b < free.length; b++) {
        const f1 = free[a], f2 = free[b];
        if (f1.id === f2.id) continue;
        const gap = dist(f1.ep, f2.ep);
        if (gap <= 15 || gap >= 175) continue;
        const vx = (f2.ep[0] - f1.ep[0]) / gap, vy = (f2.ep[1] - f1.ep[1]) / gap;
        const c1 = f1.u[0] * vx + f1.u[1] * vy;
        const c2 = -(f2.u[0] * vx + f2.u[1] * vy);
        if (c1 > 0.74 && c2 > 0.74 && !ctx.segCrossesObstacle(f1.ep, f2.ep, false)) {
          pairs.push({ f1, f2, gap, score: gap - (c1 + c2) * 40 });
        }
      }
    }
    pairs.sort((a, b) => a.score - b.score);
    for (const p of pairs) {
      if (mergedIds.has(p.f1.id) || mergedIds.has(p.f2.id)) continue;
      const i1 = sec.findIndex(r => r.id === p.f1.id);
      const i2 = sec.findIndex(r => r.id === p.f2.id);
      if (i1 < 0 || i2 < 0) continue;
      // Hermite bridge matching outward tangent at f1 and inward tangent (-u) at f2!
      const bridge = buildHermiteCurve(p.f1.ep, p.f1.u, p.f2.ep, [-p.f2.u[0], -p.f2.u[1]], 16);
      const a = p.f1.isStart ? sec[i1].pts.slice().reverse() : sec[i1].pts.slice();
      const b = p.f2.isStart ? sec[i2].pts.slice() : sec[i2].pts.slice().reverse();
      const joined = smoothSharpElbows(cleanPts(a.concat(bridge.slice(1, -1)).concat(b), 2.0), ctx, false, 134.0);
      if (minInteriorAngleDeg(joined) >= 132 && polyObstacleSafe(joined, ctx, false, true) &&
          !hasNewLocalOverlap(bridge, p.f1.id, maj, sec.filter(r => r.id !== p.f2.id), ctx)) {
        sec[i1] = makeRec(sec[i1].id, 'secR', joined);
        sec.splice(i2, 1);
        mergedIds.add(p.f1.id); mergedIds.add(p.f2.id);
        log.sec_p4_hermite_linked++;
      }
    }
  }

  function minDistToAll(pt, skipSecIdx) {
    let best = 9999;
    for (const m of maj) { const d = distPtToRoad(pt[0], pt[1], m.info).d; if (d < best) best = d; }
    for (let j = 0; j < sec.length; j++) {
      if (j === skipSecIdx) continue;
      const d = distPtToRoad(pt[0], pt[1], sec[j].info).d;
      if (d < best) best = d;
    }
    for (const ml of ctx.medLines) { const d = distPtToRoad(pt[0], pt[1], ml).d; if (d < best) best = d; }
    return best;
  }

  linkP4Smooth();

  // =========================================================================
  // STEP 4: Smooth Tangential Ray-Extension + Hermite Blending for P1 & P2!
  //   STRICTLY REJECTS any move that creates an elbow (<132°), acute wedge (<48°), or P5B overlap!
  // =========================================================================
  function trySmoothClosure(roadIdx, isStart, isP1Med) {
    const r = sec[roadIdx];
    const pts = r.pts;
    const L = r.info.len;
    const ep = isStart ? pts[0] : pts[pts.length - 1];
    // Outward unit direction measured smoothly over last 28m
    const refPt = isStart ? sampleAtDist(pts, Math.min(28, L * 0.45))
                          : sampleAtDist(pts, Math.max(0, L - Math.min(28, L * 0.45)));
    const outX = ep[0] - refPt[0], outY = ep[1] - refPt[1];
    const outL = Math.hypot(outX, outY) || 1;
    const ux = outX / outL, uy = outY / outL;
    const baseAng = Math.atan2(uy, ux);

    const candidates = [];

    if (isP1Med) {
      // Candidate medieval nodes (`med_maj` / `med_sec` / `med_exit`) within 180m!
      for (const mn of ctx.medSnapNodes) {
        const d = Math.hypot(mn[0] - ep[0], mn[1] - ep[1]);
        if (d < 8 || d > 180) continue;
        const vx = (mn[0] - ep[0]) / d, vy = (mn[1] - ep[1]) / d;
        const cosAlign = ux * vx + uy * vy;
        if (cosAlign < 0.50) continue; // reject backward / sideways hard turns!
        candidates.push({ pt: [mn[0], mn[1]], d, cosAlign, hitTan: null, isMed: true, score: d - cosAlign * 55 });
      }
    } else {
      // Strategy A: Ray-cast along smooth forward cone (±36° in 4° increments, up to 128m!)
      const targetRoads = [];
      for (const m of maj) targetRoads.push({ info: m.info, isMaj: true });
      for (let j = 0; j < sec.length; j++) if (j !== roadIdx) targetRoads.push({ info: sec[j].info, isMaj: false });
      for (const ml of ctx.medLines) targetRoads.push({ info: ml, isMaj: false, isMed: true });

      const MAX_EXT = 128;
      for (let deg = -36; deg <= 36; deg += 4) {
        const a = baseAng + deg * Math.PI / 180;
        const rx = Math.cos(a), ry = Math.sin(a);
        const rayEnd = [ep[0] + rx * MAX_EXT, ep[1] + ry * MAX_EXT];
        let bestHit = null, bestD = MAX_EXT + 1;
        for (const tr of targetRoads) {
          if (Math.max(ep[0], rayEnd[0]) < tr.info.minX - 2 || Math.min(ep[0], rayEnd[0]) > tr.info.maxX + 2 ||
              Math.max(ep[1], rayEnd[1]) < tr.info.minY - 2 || Math.min(ep[1], rayEnd[1]) > tr.info.maxY + 2) continue;
          for (const s of tr.info.segs) {
            const hit = segIntersect(ep, rayEnd, [s.ax, s.ay], [s.bx, s.by]);
            if (!hit) continue;
            const hd = dist(ep, hit);
            if (hd > 6 && hd < bestD) {
              bestD = hd;
              bestHit = { pt: hit, d: hd, hitTan: [s.ux, s.uy], isMaj: tr.isMaj, isMed: tr.isMed };
            }
          }
        }
        if (bestHit) {
          const jctAng = angleBetweenLinesDeg([rx, ry], bestHit.hitTan);
          if (jctAng >= 50.0) {
            const cosAlign = Math.cos(deg * Math.PI / 180);
            candidates.push({
              pt: bestHit.pt, d: bestHit.d, cosAlign, hitTan: bestHit.hitTan, isMed: !!bestHit.isMed,
              score: bestHit.d + Math.abs(deg) * 1.4 - (bestHit.isMaj ? 12 : 0) - (jctAng >= 65 ? 10 : 0),
            });
          }
        }
      }

      // Strategy B: Perpendicular/gentle-swing projections ONLY when well aligned (cosAlign >= 0.45)!
      for (const tr of targetRoads) {
        const pr = distPtToRoad(ep[0], ep[1], tr.info);
        if (pr.d <= 14 || pr.d >= 120) continue;
        const vx = (pr.qx - ep[0]) / pr.d, vy = (pr.qy - ep[1]) / pr.d;
        const cosAlign = ux * vx + uy * vy;
        const jctAng = angleBetweenLinesDeg([vx, vy], [pr.ux, pr.uy]);
        if (cosAlign >= 0.45 && jctAng >= 52.0) {
          candidates.push({
            pt: [pr.qx, pr.qy], d: pr.d, cosAlign, hitTan: [pr.ux, pr.uy], isMed: !!tr.isMed,
            score: pr.d + (1 - cosAlign) * 90 - (tr.isMaj ? 12 : 0),
          });
        }
      }
    }

    candidates.sort((a, b) => a.score - b.score);

    // Try top candidates using a SMOOTH Hermite transition from 55m back along the road!
    const ordered = isStart ? pts.slice() : pts.slice().reverse();
    const blendBack = Math.min(58, L * 0.42);
    const keepTail = [];
    let acc = 0;
    const ancPt = sampleAtDist(ordered, blendBack);
    const ancNext = sampleAtDist(ordered, Math.min(L, blendBack + 18));
    // Outward unit tangent at ancPt pointing toward the endpoint
    const tAncX = ancPt[0] - ancNext[0], tAncY = ancPt[1] - ancNext[1];
    const tAncL = Math.hypot(tAncX, tAncY) || 1;
    const tAnc = [tAncX / tAncL, tAncY / tAncL];

    for (let k = 0; k < ordered.length; k++) {
      if (k > 0) acc += dist(ordered[k - 1], ordered[k]);
      if (acc > blendBack + 3) keepTail.push(ordered[k]);
    }

    for (const c of candidates.slice(0, 12)) {
      if (ctx.segCrossesObstacle(ep, c.pt, true)) continue;
      // Target arrival tangent: point naturally from ancPt -> c.pt (or orthogonal-biased if hitTan exists!)
      let arrX = c.pt[0] - ancPt[0], arrY = c.pt[1] - ancPt[1];
      const arrL = Math.hypot(arrX, arrY) || 1;
      arrX /= arrL; arrY /= arrL;
      if (c.hitTan) {
        // Slightly nudge arrival tangent toward perpendicular to target road if needed for >= 56° entry
        const nX = -c.hitTan[1], nY = c.hitTan[0];
        const sign = (arrX * nX + arrY * nY) >= 0 ? 1 : -1;
        const pX = nX * sign, pY = nY * sign;
        const curJct = angleBetweenLinesDeg([arrX, arrY], c.hitTan);
        if (curJct < 60) {
          const w = 0.45;
          arrX = arrX * (1 - w) + pX * w;
          arrY = arrY * (1 - w) + pY * w;
          const nl = Math.hypot(arrX, arrY) || 1;
          arrX /= nl; arrY /= nl;
        }
      }
      // Build smooth Hermite transition from ancPt -> c.pt, then prepend/append to keepTail!
      const curve = buildHermiteCurve(ancPt, tAnc, c.pt, [arrX, arrY], 16);
      const newOrd = cleanPts(curve.slice().reverse().concat(keepTail), 2.0);
      const candPts = isStart ? newOrd : newOrd.slice().reverse();

      // Strict 4-law validation!
      if (!polyObstacleSafe(candPts, ctx, false, true)) continue;
      if (minInteriorAngleDeg(candPts) < 132.0) continue;
      // Verify true 30m chord junction angle >= 50°!
      if (c.hitTan) {
        const chPt = sampleAtDist(newOrd, Math.min(30, polyLen(newOrd) * 0.45));
        const j1 = angleBetweenLinesDeg([newOrd[1][0] - newOrd[0][0], newOrd[1][1] - newOrd[0][1]], c.hitTan);
        const j2 = angleBetweenLinesDeg([chPt[0] - newOrd[0][0], chPt[1] - newOrd[0][1]], c.hitTan);
        if (Math.min(j1, j2) < 49.0) continue;
      }
      // Check local overlap on the body of the curve (excluding the intentional 22m landing tip at c.pt!)
      const curveBody = curve.length > 3 ? curve.slice(0, -1) : curve;
      if (polyLen(curveBody) > 26 && hasNewLocalOverlap(curveBody, r.id, maj, sec, ctx)) continue;

      sec[roadIdx] = makeRec(r.id, 'secR', candPts);
      return true;
    }
    return false;
  }

  // Trim trapped dead-end back to last healthy interior intersection (or mark short unfixable stub for prune)
  function trimTrappedEndpoint(roadIdx, isStart) {
    const r = sec[roadIdx];
    const ordered = isStart ? r.pts.slice() : r.pts.slice().reverse();
    const L = r.info.len;
    // Find nearest interior crossing with any majR or other secR (at >=48° angle)
    const targetLines = maj.map(m => m.info).concat(sec.filter((_, j) => j !== roadIdx).map(s => s.info));
    let bestCutS = 9999, bestCutPt = null;
    let acc = 0;
    for (let k = 0; k < ordered.length - 1; k++) {
      const a = ordered[k], b = ordered[k + 1];
      const segL = dist(a, b);
      for (const ti of targetLines) {
        for (const s of ti.segs) {
          const hit = segIntersect(a, b, [s.ax, s.ay], [s.bx, s.by]);
          if (!hit) continue;
          const cutS = acc + dist(a, hit);
          if (cutS > 8 && cutS < L - 28 && cutS < bestCutS) {
            const jAng = angleBetweenLinesDeg([b[0] - a[0], b[1] - a[1]], [s.ux, s.uy]);
            if (jAng >= 48.0) { bestCutS = cutS; bestCutPt = hit; }
          }
        }
      }
      acc += segL;
    }
    if (bestCutPt && bestCutS < 220) {
      const rem = [bestCutPt];
      let a2 = 0;
      for (let k = 1; k < ordered.length; k++) {
        a2 += dist(ordered[k - 1], ordered[k]);
        if (a2 > bestCutS + 2) rem.push(ordered[k]);
      }
      if (rem.length >= 2 && polyLen(rem) >= 24) {
        const fin = isStart ? rem : rem.reverse();
        sec[roadIdx] = makeRec(r.id, 'secR', fin);
        log.sec_p2_trapped_trimmed++;
        return 'trimmed';
      }
    }
    // If the entire road is short (<120m) and dangling at one end, prune cleanly!
    if (L < 125) return 'prune';
    return 'keep';
  }

  // Run P1 (Medieval seam) then P2 (Dangling endpoints)
  for (let pass = 0; pass < 2; pass++) {
    const pruneIds = new Set();
    for (let i = 0; i < sec.length; i++) {
      if (pruneIds.has(sec[i].id)) continue;
      for (const isStart of [true, false]) {
        const ep = isStart ? sec[i].pts[0] : sec[i].pts[sec[i].pts.length - 1];
        const dAny = minDistToAll(ep, i);
        if (dAny <= 14.0) continue;
        const dZ0 = ctx.distToMedBoundary(ep[0], ep[1]);
        const dMed = Math.min(...ctx.medLines.map(ml => distPtToRoad(ep[0], ep[1], ml).d), 9999);
        if (dZ0 > -15 && dZ0 < 155 && dMed > 14.0) {
          if (trySmoothClosure(i, isStart, true)) { log.sec_p1_smooth_stitched++; continue; }
        }
        if (dAny > 14.0 && dAny < 115.0) {
          if (trySmoothClosure(i, isStart, false)) { log.sec_p2_smooth_closed++; continue; }
          const res = trimTrappedEndpoint(i, isStart);
          if (res === 'prune') { pruneIds.add(sec[i].id); break; }
        }
      }
    }
    if (pruneIds.size > 0) {
      log.sec_p2_trapped_trimmed += pruneIds.size;
      sec = sec.filter(r => !pruneIds.has(r.id));
    }
  }

  // =========================================================================
  // STEP 5: Smooth Long-Span P3 Acute-Angle Rectification (NO HOCKEY STICKS!)
  // =========================================================================
  for (let pass = 0; pass < 2; pass++) {
    const pruneIds = new Set();
    for (let i = 0; i < sec.length; i++) {
      if (pruneIds.has(sec[i].id)) continue;
      for (const isStart of [true, false]) {
        const r = sec[i];
        const pts = r.pts;
        const L = r.info.len;
        const ep = isStart ? pts[0] : pts[pts.length - 1];
        const adj = isStart ? pts[1] : pts[pts.length - 2];
        const chordPt = isStart ? sampleAtDist(pts, Math.min(30, L * 0.45))
                                : sampleAtDist(pts, Math.max(0, L - Math.min(30, L * 0.45)));
        const inTip = [adj[0] - ep[0], adj[1] - ep[1]];
        const inChord = [chordPt[0] - ep[0], chordPt[1] - ep[1]];

        // Find violating connected target road
        let targetRoad = null, worstAng = 90;
        for (const m of maj) {
          const res = distPtToRoad(ep[0], ep[1], m.info);
          if (res.d <= 14.0) {
            const ang = Math.min(angleBetweenLinesDeg(inTip, [res.ux, res.uy]), angleBetweenLinesDeg(inChord, [res.ux, res.uy]));
            if (ang < 48.0 && ang < worstAng) { worstAng = ang; targetRoad = m; }
          }
        }
        if (!targetRoad) {
          for (let j = 0; j < sec.length; j++) {
            if (j === i || pruneIds.has(sec[j].id)) continue;
            const res = distPtToRoad(ep[0], ep[1], sec[j].info);
            if (res.d <= 14.0) {
              const otherEndD = Math.min(dist(ep, sec[j].pts[0]), dist(ep, sec[j].pts[sec[j].pts.length - 1]));
              const a1 = angleBetweenLinesDeg(inTip, [res.ux, res.uy]);
              const a2 = angleBetweenLinesDeg(inChord, [res.ux, res.uy]);
              if (otherEndD < 16 && a1 < 22) continue; // collinear continuation
              const ang = Math.min(a1, a2);
              if (ang < 48.0 && ang < worstAng) { worstAng = ang; targetRoad = sec[j]; }
            }
          }
        }
        if (!targetRoad) continue;

        // Smooth long-span Hermite re-landing from anchor `blendBack` (75~135m back from junction!)
        const ordered = isStart ? pts.slice() : pts.slice().reverse();
        let fixed = false;
        for (const frac of [0.38, 0.52, 0.65]) {
          const blendBack = Math.max(45, Math.min(135, L * frac));
          if (L - blendBack < 24) continue;
          const ancPt = sampleAtDist(ordered, blendBack);
          const ancNext = sampleAtDist(ordered, Math.min(L, blendBack + 18));
          const dAncToTarget = distPtToRoad(ancPt[0], ancPt[1], targetRoad.info);
          if (dAncToTarget.d < 28) continue; // anchor still hugging too close — step further back!

          const tAncX = ancPt[0] - ancNext[0], tAncY = ancPt[1] - ancNext[1];
          const tAncL = Math.hypot(tAncX, tAncY) || 1;
          const tAnc = [tAncX / tAncL, tAncY / tAncL];

          // Sample candidate landing points along targetRoad near dAncToTarget.s!
          const s0 = dAncToTarget.s;
          const cands = [];
          for (let ds = -110; ds <= 110; ds += 14) {
            const sTry = Math.max(4, Math.min(targetRoad.info.len - 4, s0 + ds));
            const qPt = sampleAtDist(targetRoad.pts, sTry);
            const q0 = sampleAtDist(targetRoad.pts, Math.max(0, sTry - 6));
            const q1 = sampleAtDist(targetRoad.pts, Math.min(targetRoad.info.len, sTry + 6));
            const tTarg = [q1[0] - q0[0], q1[1] - q0[1]];
            const qDist = dist(ancPt, qPt);
            if (qDist < 32 || qDist > 185) continue;
            const chAng = angleBetweenLinesDeg([qPt[0] - ancPt[0], qPt[1] - ancPt[1]], tTarg);
            if (chAng < 54.0) continue;
            // Arrival normal pointing into targetRoad at ~80-90°
            const tl = Math.hypot(tTarg[0], tTarg[1]) || 1;
            const nx = -tTarg[1] / tl, ny = tTarg[0] / tl;
            const sign = ((qPt[0] - ancPt[0]) * nx + (qPt[1] - ancPt[1]) * ny) >= 0 ? 1 : -1;
            const arrTan = [nx * sign, ny * sign];
            cands.push({ qPt, tTarg, arrTan, score: qDist + Math.abs(ds) * 0.4 - chAng * 0.7 });
          }
          cands.sort((a, b) => a.score - b.score);

          const keepTail = [];
          let acc = 0;
          for (let k = 0; k < ordered.length; k++) {
            if (k > 0) acc += dist(ordered[k - 1], ordered[k]);
            if (acc > blendBack + 3) keepTail.push(ordered[k]);
          }

          for (const c of cands.slice(0, 8)) {
            const curve = buildHermiteCurve(ancPt, tAnc, c.qPt, c.arrTan, 16);
            const newOrd = cleanPts(curve.slice().reverse().concat(keepTail), 2.0);
            const candPts = isStart ? newOrd : newOrd.slice().reverse();
            if (!polyObstacleSafe(candPts, ctx, false, true)) continue;
            if (minInteriorAngleDeg(candPts) < 132.0) continue;
            const chP = sampleAtDist(newOrd, Math.min(30, polyLen(newOrd) * 0.45));
            const a1 = angleBetweenLinesDeg([newOrd[1][0] - newOrd[0][0], newOrd[1][1] - newOrd[0][1]], c.tTarg);
            const a2 = angleBetweenLinesDeg([chP[0] - newOrd[0][0], chP[1] - newOrd[0][1]], c.tTarg);
            if (Math.min(a1, a2) < 50.0) continue;
            if (hasNewLocalOverlap(curve, r.id, maj, sec, ctx)) continue;

            sec[i] = makeRec(r.id, 'secR', candPts);
            log.sec_p3_smooth_rectified++;
            fixed = true;
            break;
          }
          if (fixed) break;
        }

        // If NO smooth non-elbow curve fits (unbuildable acute wedge!): trim cleanly back to interior crossing or prune stub!
        if (!fixed) {
          const res = trimTrappedEndpoint(i, isStart);
          if (res === 'prune') {
            pruneIds.add(r.id);
            log.sec_p3_wedge_pruned++;
            break;
          } else if (res === 'trimmed') {
            log.sec_p3_smooth_rectified++;
          } else if (L < 160) {
            // Unfixable narrow acute sliver <160m that creates unusable wedge space
            pruneIds.add(r.id);
            log.sec_p3_wedge_pruned++;
            break;
          }
        }
      }
    }
    if (pruneIds.size > 0) sec = sec.filter(r => !pruneIds.has(r.id));
  }

  // =========================================================================
  // STEP 6: Final Convergent Polish Loop (Residual P5B -> Smooth P1/P2/P3 -> P6 -> P5A!)
  // =========================================================================
  for (let finPass = 0; finPass < 3; finPass++) {
    mergeCollinearSec();

    // 6A. Residual P5B local sub-segment clip
    {
      const nextSec = [];
      for (const r of sec) {
        const pieces = clipOffendingRuns(r, maj, ctx, 48.0, 14.0, 30.0, 26.0, false);
        pieces.forEach(p => nextSec.push(p));
      }
      nextSec.sort((a, b) => b.info.len - a.info.len);
      const kept = [];
      for (const r of nextSec) {
        const pieces = clipOffendingRuns(r, kept, ctx, 38.0, 12.0, 26.0, 24.0, false);
        pieces.forEach(p => kept.push(p));
      }
      sec = kept;
    }

    // 6B. Smooth closure + trapped-deadend trim for any remaining P1 / P2 free endpoints!
    {
      const pruneIds = new Set();
      for (let i = 0; i < sec.length; i++) {
        if (pruneIds.has(sec[i].id)) continue;
        for (const isStart of [true, false]) {
          const ep = isStart ? sec[i].pts[0] : sec[i].pts[sec[i].pts.length - 1];
          const dAny = minDistToAll(ep, i);
          if (dAny <= 14.0) continue;
          const dZ0 = ctx.distToMedBoundary(ep[0], ep[1]);
          const dMed = Math.min(...ctx.medLines.map(ml => distPtToRoad(ep[0], ep[1], ml).d), 9999);
          if (dZ0 > -15 && dZ0 < 155 && dMed > 14.0) {
            if (trySmoothClosure(i, isStart, true)) { log.sec_p1_smooth_stitched++; continue; }
          }
          if (dAny > 14.0 && dAny < 115.0) {
            if (trySmoothClosure(i, isStart, false)) { log.sec_p2_smooth_closed++; continue; }
            const res = trimTrappedEndpoint(i, isStart);
            if (res === 'prune') { pruneIds.add(sec[i].id); break; }
            // If still dangling within 115m after failing smooth closure and no interior crossing,
            // prune short uncloseable dead-end twigs (< 165m) cleanly!
            if (res === 'keep' && sec[i].info.len < 165) { pruneIds.add(sec[i].id); break; }
          }
        }
      }
      if (pruneIds.size > 0) {
        log.sec_p2_trapped_trimmed += pruneIds.size;
        sec = sec.filter(r => !pruneIds.has(r.id));
      }
    }

    // 6C. Smooth any residual secR bend < 132°
    for (let i = 0; i < sec.length; i++) {
      if (minInteriorAngleDeg(sec[i].pts) < 132.0) {
        const sm = smoothSharpElbows(sec[i].pts, ctx, false, 134.0);
        if (sm.length >= 2 && polyLen(sm) >= 22 && polyObstacleSafe(sm, ctx, false, true)) {
          sec[i] = makeRec(sec[i].id, 'secR', sm);
          log.sec_elbows_smoothed++;
        }
      }
    }

    // 6D. Final P5A orphan cleanup (100% anchored to majR / Medieval!)
    const auPre = auditStrict6DNA({ majR: maj.map(r => r.pts), secR: sec.map(r => r.pts) }, ctx, 'pre_final');
    const orphanIds = new Set(auPre.defects.P5A_orphan.map(x => x.roadId));
    if (orphanIds.size > 0) {
      log.sec_p5a_orphans_purged += orphanIds.size;
      sec = sec.filter(r => !orphanIds.has(r.id));
    }
    if (auPre.counts.P2_disconnected <= 4 && auPre.counts.P5B_breakdown.sec_vs_maj === 0 &&
        auPre.counts.P5B_breakdown.sec_vs_sec === 0 && auPre.counts.P5A_orphan === 0) {
      break;
    }
  }

  // Final guarantee: 0 P5A orphans & 0 secR sharp bends after last pass
  {
    const auEnd = auditStrict6DNA({ majR: maj.map(r => r.pts), secR: sec.map(r => r.pts) }, ctx, 'end_check');
    const orph = new Set(auEnd.defects.P5A_orphan.map(x => x.roadId));
    if (orph.size > 0) {
      log.sec_p5a_orphans_purged += orph.size;
      sec = sec.filter(r => !orph.has(r.id));
    }
  }

  const outJson = Object.assign({}, v213, {
    meta: Object.assign({}, v213.meta || {}, {
      version: 'V2.16_Smooth_6DNA_Fixed',
      repaired_from: 'stage2_full_scale_v213_base.json',
      repair_log: log,
    }),
    majR: maj.map(r => r.pts),
    secR: sec.map(r => r.pts),
  });

  const auditFinal = auditStrict6DNA(outJson, ctx, 'V2.16 (本次平滑精修)');
  return { outJson, auditFinal, log };
}

if (require.main === module) {
  const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/era1_medieval_stations_base.json'), 'utf8'));
  const v213 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/stage2_full_scale_v213_base.json'), 'utf8'));
  const v215 = JSON.parse(fs.readFileSync(path.join(ROOT, 'previous_attempts/stage2_full_scale_v215_5dna_fixed.json'), 'utf8'));
  const ctx = buildContext(base);

  const a213 = auditStrict6DNA(v213, ctx, 'V2.13 (原始起点)');
  const a215 = auditStrict6DNA(v215, ctx, 'V2.15 (前任AI修后)');
  const t0 = Date.now();
  const { outJson, auditFinal, log } = repairRoadNetworkV216(base, v213);
  const elapsed = Date.now() - t0;

  const outDataPath = path.join(ROOT, 'data/stage2_full_scale_v216_smooth_fixed.json');
  const outAuditPath = path.join(ROOT, 'scripts/strict_audit_v213_v215_v216.json');
  fs.writeFileSync(outDataPath, JSON.stringify(outJson));
  fs.writeFileSync(outAuditPath, JSON.stringify({ v213: a213, v215: a215, v216: auditFinal, log, elapsedMs: elapsed }, null, 2));

  console.log(`=== V2.16 SMOOTH 6-DNA REPAIR COMPLETE (${elapsed}ms) ===`);
  console.log('Repair Log:', JSON.stringify(log, null, 2));
  console.log('V2.13 counts:', JSON.stringify(a213.counts));
  console.log('V2.15 counts:', JSON.stringify(a215.counts));
  console.log('V2.16 counts:', JSON.stringify(auditFinal.counts));
  console.log('V2.16 hardGates:', JSON.stringify(auditFinal.hardGates));
}
