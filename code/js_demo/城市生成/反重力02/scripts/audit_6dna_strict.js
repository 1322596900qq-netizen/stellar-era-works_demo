/**
 * @file scripts/audit_6dna_strict.js
 * @description Upgraded Strict 6-DNA Geometric & Topological Auditor for Xingji Factory Road Networks.
 *   100% generic, zero hardcoded coordinates. Catches EVERY defect including the blind spots
 *   that slipped past V2.14 / V2.15:
 *     - P1 (Purple):  Modern secR free endpoint near Medieval Old Town not linked to med_maj/med_sec
 *     - P2 (Red):     Dangling secR free endpoint within 14..115m of valid road network
 *     - P3 (Amber):   Acute junction angle <48° (measured on BOTH 25m approach chord & local tip -> uncheatable!)
 *     - P4 (Cyan):    Collinear facing secR fragment gaps (15..175m, unobstructed)
 *     - P5A (Magenta): Orphan/floating road component not connected to majR / Medieval core
 *     - P5B (HotPink): LOCAL sub-segment overlap or tight parallel radiation violation (>=28m run,
 *                      NOT 55% whole-road average! Covers secR-majR, secR-secR, AND majR-majR!)
 *     - P6 (Lime/Teal): Abnormal interior sharp bend / hockey-stick elbow (<128° interior angle,
 *                      i.e. >52° deflection at a non-junction interior vertex!)
 *     - Hard Gates:   secR rail crossings, station overlaps, lake (terr<0) / mountain (terr>0.29) intrusions.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

function ptSegDistProj(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 1e-9 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  const qx = ax + t * dx, qy = ay + t * dy;
  return { d: Math.hypot(px - qx, py - qy), qx, qy, t };
}

function segIntersect(a, b, c, d) {
  const rX = b[0] - a[0], rY = b[1] - a[1];
  const sX = d[0] - c[0], sY = d[1] - c[1];
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-9) return null;
  const qpX = c[0] - a[0], qpY = c[1] - a[1];
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;
  if (t >= 1e-5 && t <= 1 - 1e-5 && u >= 1e-5 && u <= 1 - 1e-5) {
    return [a[0] + t * rX, a[1] + t * rY];
  }
  return null;
}

function angleBetweenLinesDeg(v1, v2) {
  const n1 = Math.hypot(v1[0], v1[1]), n2 = Math.hypot(v2[0], v2[1]);
  if (n1 < 1e-6 || n2 < 1e-6) return 90;
  const c = Math.min(1, Math.max(0, Math.abs((v1[0] * v2[0] + v1[1] * v2[1]) / (n1 * n2))));
  return Math.acos(c) * 180 / Math.PI;
}

function polyLen(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
  return L;
}

function sampleAtDist(pts, s) {
  if (s <= 0) return pts[0];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = dist(pts[i - 1], pts[i]);
    if (acc + l >= s && l > 1e-6) {
      const t = (s - acc) / l;
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
    }
    acc += l;
  }
  return pts[pts.length - 1];
}

function resamplePolyline(pts, step) {
  const L = polyLen(pts);
  if (L < 1e-3) return [pts[0]];
  const n = Math.max(2, Math.ceil(L / step));
  const out = [];
  for (let k = 0; k <= n; k++) out.push(sampleAtDist(pts, (L * k) / n));
  return out;
}

function polyToSegs(pts) {
  const segs = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const l = dist(a, b);
    if (l < 0.2) continue;
    segs.push({
      ax: a[0], ay: a[1], bx: b[0], by: b[1], len: l,
      ux: (b[0] - a[0]) / l, uy: (b[1] - a[1]) / l,
      s0: acc, s1: acc + l,
    });
    acc += l;
    if (a[0] < minX) minX = a[0]; if (a[0] > maxX) maxX = a[0];
    if (b[0] < minX) minX = b[0]; if (b[0] > maxX) maxX = b[0];
    if (a[1] < minY) minY = a[1]; if (a[1] > maxY) maxY = a[1];
    if (b[1] < minY) minY = b[1]; if (b[1] > maxY) maxY = b[1];
  }
  return { segs, len: acc, minX, maxX, minY, maxY };
}

function distPtToRoad(px, py, roadInfo) {
  if (px < roadInfo.minX - 180 || px > roadInfo.maxX + 180 || py < roadInfo.minY - 180 || py > roadInfo.maxY + 180) {
    return { d: 9999, qx: 0, qy: 0, ux: 1, uy: 0, s: 0 };
  }
  let best = { d: 9999, qx: 0, qy: 0, ux: 1, uy: 0, s: 0 };
  for (const s of roadInfo.segs) {
    const r = ptSegDistProj(px, py, s.ax, s.ay, s.bx, s.by);
    if (r.d < best.d) {
      best = { d: r.d, qx: r.qx, qy: r.qy, ux: s.ux, uy: s.uy, s: s.s0 + r.t * s.len };
    }
  }
  return best;
}

function distRoadToRoad(rA, rB) {
  if (rA.maxX + 20 < rB.minX || rB.maxX + 20 < rA.minX || rA.maxY + 20 < rB.minY || rB.maxY + 20 < rA.minY) return 9999;
  let best = 9999;
  for (const sa of rA.segs) {
    for (const sb of rB.segs) {
      if (segIntersect([sa.ax, sa.ay], [sa.bx, sa.by], [sb.ax, sb.ay], [sb.bx, sb.by])) return 0;
      const d1 = ptSegDistProj(sa.ax, sa.ay, sb.ax, sb.ay, sb.bx, sb.by).d;
      const d2 = ptSegDistProj(sa.bx, sa.by, sb.ax, sb.ay, sb.bx, sb.by).d;
      const d3 = ptSegDistProj(sb.ax, sb.ay, sa.ax, sa.ay, sa.bx, sa.by).d;
      const d4 = ptSegDistProj(sb.bx, sb.by, sa.ax, sa.ay, sa.bx, sa.by).d;
      const m = Math.min(d1, d2, d3, d4);
      if (m < best) best = m;
    }
  }
  return best;
}

function buildContext(base) {
  const HALF = base.half;
  const TERR = base.terr;
  const TN = TERR.length;

  function sampleTerr(x, y) {
    const gx = ((x + HALF) / (2 * HALF)) * (TN - 1);
    const gy = ((y + HALF) / (2 * HALF)) * (TN - 1);
    if (gx < 0 || gy < 0 || gx > TN - 1 || gy > TN - 1) return -0.1;
    const ix = Math.max(0, Math.min(TN - 1, Math.round(gx)));
    const iy = Math.max(0, Math.min(TN - 1, Math.round(gy)));
    return TERR[iy][ix];
  }
  function isUsablePt(x, y) {
    if (Math.abs(x) > HALF - 20 || Math.abs(y) > HALF - 20) return false;
    const t = sampleTerr(x, y);
    return t >= 0.0 && t <= 0.29;
  }

  // Medieval outer envelope (72 sectors)
  const SECTORS = 72;
  const medEnvR = new Float64Array(SECTORS).fill(300);
  for (const poly of base.medB) {
    for (const p of poly) {
      const r = Math.hypot(p[0], p[1]);
      let a = Math.atan2(p[1], p[0]);
      if (a < 0) a += Math.PI * 2;
      const si = Math.floor((a / (Math.PI * 2)) * SECTORS) % SECTORS;
      if (r + 22 > medEnvR[si]) medEnvR[si] = r + 22;
    }
  }
  function medRadiusAt(x, y) {
    let a = Math.atan2(y, x);
    if (a < 0) a += Math.PI * 2;
    const f = (a / (Math.PI * 2)) * SECTORS - 0.5;
    const i0 = ((Math.floor(f) % SECTORS) + SECTORS) % SECTORS;
    const i1 = (i0 + 1) % SECTORS;
    const t = f - Math.floor(f);
    return medEnvR[i0] * (1 - t) + medEnvR[i1] * t;
  }
  function distToMedBoundary(x, y) {
    return Math.hypot(x, y) - medRadiusAt(x, y);
  }

  // Unified naming: med major = 二级主干, med arterial(blue) = 二级次干道
  const medLines = [];
  const medSnapNodes = [];
  function addMN(x, y, tag) {
    if (medSnapNodes.some(m => Math.hypot(m[0] - x, m[1] - y) < 10)) return;
    medSnapNodes.push([x, y, tag]);
  }
  for (const e of (base.medieval_outer_exits || [])) addMN(e[0], e[1], 'med_exit');
  for (const r of base.medRTyped) {
    if (r.tier === 'major' || r.tier === 'arterial') {
      medLines.push(polyToSegs(r.pts));
      addMN(r.pts[0][0], r.pts[0][1], r.tier === 'major' ? 'med_maj' : 'med_sec');
      addMN(r.pts[r.pts.length - 1][0], r.pts[r.pts.length - 1][1], r.tier === 'major' ? 'med_maj' : 'med_sec');
    }
  }

  const railRaw = Array.isArray(base.railways) ? base.railways : Object.values(base.railways);
  const railLines = railRaw.map(r => {
    const pts = (r.pts || r).map(p => Array.isArray(p) ? [p[0], p[1]] : [p.x, p.y]);
    return polyToSegs(pts);
  });

  const stations = Object.values(base.stations || {}).map(s => {
    const rect = s.rect.map(p => [p[0], p[1]]);
    let cx = 0, cy = 0;
    for (const p of rect) { cx += p[0]; cy += p[1]; }
    cx /= rect.length; cy /= rect.length;
    return { rect, cx, cy, info: polyToSegs(rect.concat([rect[0]])) };
  });

  function ptInStation(px, py) {
    for (const st of stations) {
      if (Math.hypot(px - st.cx, py - st.cy) > 75) continue;
      let inside = false;
      const pts = st.rect;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        if (((pts[i][1] > py) !== (pts[j][1] > py)) &&
            (px < (pts[j][0] - pts[i][0]) * (py - pts[i][1]) / (pts[j][1] - pts[i][1]) + pts[i][0])) {
          inside = !inside;
        }
      }
      if (inside) return true;
    }
    return false;
  }

  function segCrossesRail(a, b) {
    for (const rl of railLines) {
      if (Math.max(a[0], b[0]) < rl.minX - 2 || Math.min(a[0], b[0]) > rl.maxX + 2 ||
          Math.max(a[1], b[1]) < rl.minY - 2 || Math.min(a[1], b[1]) > rl.maxY + 2) continue;
      for (const s of rl.segs) {
        if (segIntersect(a, b, [s.ax, s.ay], [s.bx, s.by])) return true;
      }
    }
    return false;
  }

  function segCrossesObstacle(a, b, allowZ0Edge) {
    if (segCrossesRail(a, b)) return true;
    for (const st of stations) {
      for (const s of st.info.segs) {
        if (segIntersect(a, b, [s.ax, s.ay], [s.bx, s.by])) return true;
      }
    }
    const L = dist(a, b);
    const n = Math.max(4, Math.ceil(L / 16));
    for (let k = 1; k < n; k++) {
      const px = a[0] + (b[0] - a[0]) * (k / n);
      const py = a[1] + (b[1] - a[1]) * (k / n);
      if (!isUsablePt(px, py)) return true;
      if (!allowZ0Edge && distToMedBoundary(px, py) < -18) return true;
    }
    return false;
  }

  return {
    HALF, sampleTerr, isUsablePt, distToMedBoundary,
    medLines, medSnapNodes, railLines, stations,
    ptInStation, segCrossesRail, segCrossesObstacle,
  };
}

function normalizeRoadList(raw, pref, minLen) {
  const out = [];
  (raw || []).forEach((pts, idx) => {
    const clean = (pts.pts || pts).map(p => Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [Number(p.x), Number(p.y)]);
    if (clean.length >= 2 && polyLen(clean) >= minLen) {
      out.push({ id: `${pref}${idx + 1}`, pts: clean, info: polyToSegs(clean) });
    }
  });
  return out;
}

/**
 * Run strict 6-DNA audit on a road network JSON!
 */
function auditStrict6DNA(roadJson, ctx, label) {
  const maj = normalizeRoadList(roadJson.majR, 'M', 25);
  const sec = normalizeRoadList(roadJson.secR, 'S', 20);

  const CONN_TOL = 14.0;
  const defects = {
    P1_med_unlinked: [],      // 紫: 老城外缘次干断口
    P2_disconnected: [],      // 红: 道路悬空未接入 (14..115m)
    P3_bad_angle: [],         // 橙黄: 路口锐角 <48° (按25m接近弦+末段双测)
    P4_sec_fragmented: [],    // 青蓝: 次干同轴碎片断链 (15..175m)
    P5A_orphan: [],           // 深品红: 拓扑游离(未接主干/老城)
    P5B_local_overlap: [],    // 亮品红: 局部子段重叠或平行净距不足 (>=28m连续段! 含sec-maj, sec-sec, maj-maj)
    P6_sharp_elbow: [],       // 青绿: 异常急折角/生硬拐肘 (非路口内角<128° / 30m弦拐角<122°)
  };

  // --- 1. Connectivity Graph (P5A) ---
  const nSec = sec.length;
  const secGrounded = new Uint8Array(nSec);
  const secAdj = Array.from({ length: nSec }, () => []);
  for (let i = 0; i < nSec; i++) {
    for (let m = 0; m < maj.length; m++) {
      if (distRoadToRoad(sec[i].info, maj[m].info) <= CONN_TOL) { secGrounded[i] = 1; break; }
    }
    if (!secGrounded[i]) {
      for (const ml of ctx.medLines) {
        if (distRoadToRoad(sec[i].info, ml) <= CONN_TOL) { secGrounded[i] = 1; break; }
      }
    }
    for (let j = i + 1; j < nSec; j++) {
      if (distRoadToRoad(sec[i].info, sec[j].info) <= CONN_TOL) {
        secAdj[i].push(j); secAdj[j].push(i);
      }
    }
  }
  const vis = new Uint8Array(nSec);
  const q = [];
  for (let i = 0; i < nSec; i++) if (secGrounded[i]) { vis[i] = 1; q.push(i); }
  while (q.length) {
    const c = q.pop();
    for (const nb of secAdj[c]) if (!vis[nb]) { vis[nb] = 1; q.push(nb); }
  }
  for (let i = 0; i < nSec; i++) {
    if (!vis[i]) {
      const mp = sampleAtDist(sec[i].pts, sec[i].info.len * 0.5);
      defects.P5A_orphan.push({ roadId: sec[i].id, tier: 'secR', pt: mp, pts: sec[i].pts });
    }
  }

  // --- 2. Strict LOCAL Sub-Segment Overlap & Parallel Radiation Audit (P5B) ---
  // Samples every 12m along each road and detects ANY contiguous violating sub-run >= 28m
  // (excluding valid T/X junctions within 26m of an actual crossing/endpoint!).
  function findLocalViolations(roadA, listB, isSameList, idxA, parallelDist, overlapDist, parallelAng, jctExcl, tag) {
    const L = roadA.info.len;
    const STEP = 12.0;
    const nS = Math.max(3, Math.floor(L / STEP));
    const samples = [];
    for (let k = 1; k < nS; k++) {
      const s = (L * k) / nS;
      const pt = sampleAtDist(roadA.pts, s);
      const p0 = sampleAtDist(roadA.pts, Math.max(0, s - 8));
      const p1 = sampleAtDist(roadA.pts, Math.min(L, s + 8));
      const tan = [p1[0] - p0[0], p1[1] - p0[1]];
      let bad = false, minD = 999, hitId = null, isOv = false;

      for (let j = 0; j < listB.length; j++) {
        if (isSameList && j <= idxA) continue; // avoid double-counting pairs
        const rb = listB[j];
        if (pt[0] < rb.info.minX - parallelDist || pt[0] > rb.info.maxX + parallelDist ||
            pt[1] < rb.info.minY - parallelDist || pt[1] > rb.info.maxY + parallelDist) continue;
        const r = distPtToRoad(pt[0], pt[1], rb.info);
        if (r.d >= parallelDist) continue;
        // Roads on OPPOSITE sides of a railway are physically separated frontage roads, NOT parallel overlaps!
        if (r.d > 6.0 && ctx.segCrossesRail(pt, [r.qx, r.qy])) continue;
        // Skip collinear end-to-end continuation segments sharing the same junction vertex!
        const endClose = Math.min(
          dist(roadA.pts[0], rb.pts[0]), dist(roadA.pts[0], rb.pts[rb.pts.length - 1]),
          dist(roadA.pts[roadA.pts.length - 1], rb.pts[0]), dist(roadA.pts[roadA.pts.length - 1], rb.pts[rb.pts.length - 1])
        );
        const nearEndA = (s < jctExcl || (L - s) < jctExcl);
        const nearEndB = (r.s < jctExcl || (rb.info.len - r.s) < jctExcl);
        if (isSameList && endClose < 18.0 && nearEndA && nearEndB) continue;
        // Skip points right at a valid T/X crossing (>=42°) near either endpoint
        const ang = angleBetweenLinesDeg(tan, [r.ux, r.uy]);
        if (ang >= 42 && (nearEndA || nearEndB || r.d > overlapDist)) continue;

        // Overlap (< overlapDist) OR close-parallel (< parallelDist & angle < parallelAng)!
        if (r.d < overlapDist && ang < 38) {
          bad = true; isOv = true; if (r.d < minD) { minD = r.d; hitId = rb.id; }
        } else if (r.d < parallelDist && ang < parallelAng) {
          // Ignore legitimate short junction approach (< jctExcl from crossing)
          if (nearEndA && r.d < 22 && ang > 22) continue;
          bad = true; if (r.d < minD) { minD = r.d; hitId = rb.id; }
        }
      }
      samples.push({ s, pt, bad, minD, hitId, isOv });
    }

    // Group contiguous bad samples into local offending sub-runs (>= 28m!)
    let run = [];
    const flush = () => {
      if (run.length >= 2) {
        const runLen = run[run.length - 1].s - run[0].s + STEP;
        const minD = Math.min(...run.map(x => x.minD));
        const hasOv = run.some(x => x.isOv);
        if (runLen >= 28.0 || (hasOv && runLen >= 16.0)) {
          const mid = run[Math.floor(run.length / 2)];
          defects.P5B_local_overlap.push({
            sub: tag,
            roadId: roadA.id,
            otherId: mid.hitId,
            runLenM: +runLen.toFixed(1),
            minDistM: +minD.toFixed(1),
            isDirectOverlap: hasOv,
            pt: mid.pt,
            pts: run.map(x => x.pt),
          });
        }
      }
      run = [];
    };
    for (const sp of samples) {
      if (sp.bad) run.push(sp); else flush();
    }
    flush();
  }

  // Check secR vs majR (parallel <48m, overlap <14m), secR vs secR (parallel <38m, overlap <12m), AND majR vs majR (<44m, overlap <12m)!
  for (let i = 0; i < sec.length; i++) {
    findLocalViolations(sec[i], maj, false, i, 48.0, 14.0, 30.0, 26.0, 'sec_vs_maj');
    findLocalViolations(sec[i], sec, true, i, 38.0, 12.0, 26.0, 24.0, 'sec_vs_sec');
  }
  for (let i = 0; i < maj.length; i++) {
    findLocalViolations(maj[i], maj, true, i, 44.0, 12.0, 24.0, 32.0, 'maj_vs_maj');
  }

  // --- 3. Endpoint Checks (P1, P2, P3, P4) ---
  const freeEndpoints = [];
  for (let i = 0; i < nSec; i++) {
    const r = sec[i];
    const pts = r.pts;
    for (const isStart of [true, false]) {
      const ep = isStart ? pts[0] : pts[pts.length - 1];
      // Local tip tangent AND 28m approach chord tangent (prevents cheating with a 3m micro-hook!)
      const tipAdj = isStart ? pts[1] : pts[pts.length - 2];
      const inTip = [tipAdj[0] - ep[0], tipAdj[1] - ep[1]];
      const chordPt = isStart ? sampleAtDist(pts, Math.min(30, r.info.len * 0.45))
                              : sampleAtDist(pts, Math.max(0, r.info.len - Math.min(30, r.info.len * 0.45)));
      const inChord = [chordPt[0] - ep[0], chordPt[1] - ep[1]];
      const outDir = [-inTip[0], -inTip[1]];

      let dMaj = 9999, bestMaj = null;
      for (const m of maj) {
        const res = distPtToRoad(ep[0], ep[1], m.info);
        if (res.d < dMaj) { dMaj = res.d; bestMaj = { res, road: m }; }
      }
      let dSec = 9999, bestSec = null;
      for (let j = 0; j < nSec; j++) {
        if (j === i) continue;
        const res = distPtToRoad(ep[0], ep[1], sec[j].info);
        if (res.d < dSec) { dSec = res.d; bestSec = { res, road: sec[j] }; }
      }
      let dMed = 9999;
      for (const ml of ctx.medLines) {
        const res = distPtToRoad(ep[0], ep[1], ml);
        if (res.d < dMed) dMed = res.d;
      }
      const dAny = Math.min(dMaj, dSec, dMed);

      if (dAny <= CONN_TOL) {
        // P3: Check junction angle using BOTH local tip AND 30m approach chord!
        let minAng = 90;
        let hitRef = null;
        if (dMaj <= CONN_TOL && bestMaj) {
          const tO = [bestMaj.res.ux, bestMaj.res.uy];
          const a1 = angleBetweenLinesDeg(inTip, tO);
          const a2 = angleBetweenLinesDeg(inChord, tO);
          minAng = Math.min(a1, a2);
          hitRef = bestMaj.road.id;
        } else if (dSec <= CONN_TOL && bestSec) {
          const tO = [bestSec.res.ux, bestSec.res.uy];
          // If it's a smooth collinear end-to-end continuation (<16m from other's endpoint), skip P3!
          const otherEndD = Math.min(dist(ep, bestSec.road.pts[0]), dist(ep, bestSec.road.pts[bestSec.road.pts.length - 1]));
          const a1 = angleBetweenLinesDeg(inTip, tO);
          const a2 = angleBetweenLinesDeg(inChord, tO);
          if (!(otherEndD < 16 && a1 < 22)) {
            minAng = Math.min(a1, a2);
            hitRef = bestSec.road.id;
          }
        }
        if (minAng < 48.0) {
          defects.P3_bad_angle.push({ roadId: r.id, isStart, pt: ep, angle: +minAng.toFixed(1), targetId: hitRef });
        }
      } else {
        freeEndpoints.push({ i, isStart, ep, outDir });
        const dZ0 = ctx.distToMedBoundary(ep[0], ep[1]);
        if (dZ0 > -15 && dZ0 < 155 && dMed > CONN_TOL) {
          let bestMN = null, bestDM = 9999;
          for (const mn of ctx.medSnapNodes) {
            const dm = Math.hypot(mn[0] - ep[0], mn[1] - ep[1]);
            if (dm < bestDM) { bestDM = dm; bestMN = mn; }
          }
          if (bestMN && bestDM < 180 && !ctx.segCrossesObstacle(ep, [bestMN[0], bestMN[1]], true)) {
            defects.P1_med_unlinked.push({ roadId: r.id, isStart, pt: ep, target: [bestMN[0], bestMN[1]], dist: +bestDM.toFixed(1) });
            continue;
          }
        }
        if (dAny > CONN_TOL && dAny < 115.0) {
          // Only flag P2 if there is an UNOBSTRUCTED (same-side of railway/lake/mountain) target road within 115m!
          let hasReachableTarget = false;
          for (const m of maj) {
            const res = distPtToRoad(ep[0], ep[1], m.info);
            if (res.d > CONN_TOL && res.d < 115.0 && !ctx.segCrossesObstacle(ep, [res.qx, res.qy], true)) { hasReachableTarget = true; break; }
          }
          if (!hasReachableTarget) {
            for (let j = 0; j < nSec; j++) {
              if (j === i) continue;
              const res = distPtToRoad(ep[0], ep[1], sec[j].info);
              if (res.d > CONN_TOL && res.d < 115.0 && !ctx.segCrossesObstacle(ep, [res.qx, res.qy], true)) { hasReachableTarget = true; break; }
            }
          }
          if (!hasReachableTarget) {
            for (const ml of ctx.medLines) {
              const res = distPtToRoad(ep[0], ep[1], ml);
              if (res.d > CONN_TOL && res.d < 115.0 && !ctx.segCrossesObstacle(ep, [res.qx, res.qy], true)) { hasReachableTarget = true; break; }
            }
          }
          if (hasReachableTarget) {
            defects.P2_disconnected.push({ roadId: r.id, isStart, pt: ep, dist: +dAny.toFixed(1) });
          }
        }
      }
    }
  }

  // P4: Collinear facing secR endpoints
  const usedP4 = new Set();
  for (let a = 0; a < freeEndpoints.length; a++) {
    const f1 = freeEndpoints[a];
    const k1 = `${f1.i}_${f1.isStart}`;
    if (usedP4.has(k1)) continue;
    const n1 = Math.hypot(f1.outDir[0], f1.outDir[1]);
    if (n1 < 1e-6) continue;
    const u1 = [f1.outDir[0] / n1, f1.outDir[1] / n1];
    for (let b = a + 1; b < freeEndpoints.length; b++) {
      const f2 = freeEndpoints[b];
      const k2 = `${f2.i}_${f2.isStart}`;
      if (f1.i === f2.i || usedP4.has(k2)) continue;
      const gap = dist(f1.ep, f2.ep);
      if (gap <= 15 || gap >= 175) continue;
      const vx = (f2.ep[0] - f1.ep[0]) / gap, vy = (f2.ep[1] - f1.ep[1]) / gap;
      const n2 = Math.hypot(f2.outDir[0], f2.outDir[1]);
      if (n2 < 1e-6) continue;
      const u2 = [f2.outDir[0] / n2, f2.outDir[1] / n2];
      if ((u1[0] * vx + u1[1] * vy) > 0.72 && -(u2[0] * vx + u2[1] * vy) > 0.72 && !ctx.segCrossesObstacle(f1.ep, f2.ep, false)) {
        usedP4.add(k1); usedP4.add(k2);
        defects.P4_sec_fragmented.push({ road1: sec[f1.i].id, road2: sec[f2.i].id, pt1: f1.ep, pt2: f2.ep, gap: +gap.toFixed(1) });
      }
    }
  }

  // --- 4. NEW P6: Abnormal Interior Sharp Bend / Hockey-Stick Elbow Detector! ---
  // Catches any interior non-junction vertex with interior angle < 128° (deflection > 52°),
  // OR sudden elbow over ±28m chord (< 122°) — catches EVERY ugly bend V2.14/V2.15 created!
  function checkElbows(roadList, tier) {
    for (const r of roadList) {
      const pts = r.pts;
      if (pts.length < 3) continue;
      const L = r.info.len;
      let acc = 0;
      let lastFlagS = -999;
      for (let k = 1; k < pts.length - 1; k++) {
        acc += dist(pts[k - 1], pts[k]);
        const v1 = [pts[k - 1][0] - pts[k][0], pts[k - 1][1] - pts[k][1]];
        const v2 = [pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]];
        const l1 = Math.hypot(v1[0], v1[1]), l2 = Math.hypot(v2[0], v2[1]);
        if (l1 < 3 || l2 < 3) continue;
        const cosLoc = Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)));
        const intAngLoc = Math.acos(cosLoc) * 180 / Math.PI; // 180° = straight, 90° = right-angle elbow!

        // Also check ±26m chord interior angle (catches tight 2-vertex S-hooks!)
        const pPrev = sampleAtDist(pts, Math.max(0, acc - 26));
        const pNext = sampleAtDist(pts, Math.min(L, acc + 26));
        const c1 = [pPrev[0] - pts[k][0], pPrev[1] - pts[k][1]];
        const c2 = [pNext[0] - pts[k][0], pNext[1] - pts[k][1]];
        const cl1 = Math.hypot(c1[0], c1[1]), cl2 = Math.hypot(c2[0], c2[1]);
        let intAngChord = 180;
        if (cl1 > 6 && cl2 > 6) {
          intAngChord = Math.acos(Math.max(-1, Math.min(1, (c1[0] * c2[0] + c1[1] * c2[1]) / (cl1 * cl2)))) * 180 / Math.PI;
        }

        const worstInt = Math.min(intAngLoc, intAngChord);
        if (worstInt < 128.0 && (acc - lastFlagS) > 22.0) {
          defects.P6_sharp_elbow.push({
            roadId: r.id, tier, pt: pts[k],
            interiorAngle: +worstInt.toFixed(1),
            deflectionDeg: +(180 - worstInt).toFixed(1),
            nearEnd: (acc < 60 || (L - acc) < 60),
          });
          lastFlagS = acc;
        }
      }
    }
  }
  checkElbows(sec, 'secR');
  checkElbows(maj, 'majR');

  // --- 5. Hard Physical Gates ---
  let secRailCross = 0, stationHit = 0, waterHit = 0, mountainHit = 0;
  for (const r of sec) {
    for (const s of r.info.segs) {
      if (ctx.segCrossesRail([s.ax, s.ay], [s.bx, s.by])) { secRailCross++; break; }
    }
    for (const p of r.pts) {
      if (ctx.ptInStation(p[0], p[1])) stationHit++;
      const t = ctx.sampleTerr(p[0], p[1]);
      if (t < 0.0) waterHit++;
      else if (t > 0.295) mountainHit++;
    }
  }

  const p5bBreakdown = {
    sec_vs_maj: defects.P5B_local_overlap.filter(x => x.sub === 'sec_vs_maj').length,
    sec_vs_sec: defects.P5B_local_overlap.filter(x => x.sub === 'sec_vs_sec').length,
    maj_vs_maj: defects.P5B_local_overlap.filter(x => x.sub === 'maj_vs_maj').length,
  };
  const p6Breakdown = {
    secR: defects.P6_sharp_elbow.filter(x => x.tier === 'secR').length,
    majR: defects.P6_sharp_elbow.filter(x => x.tier === 'majR').length,
    nearEndElbows: defects.P6_sharp_elbow.filter(x => x.nearEnd).length,
  };

  return {
    label,
    counts: {
      majR: maj.length,
      secR: sec.length,
      P1_med_unlinked: defects.P1_med_unlinked.length,
      P2_disconnected: defects.P2_disconnected.length,
      P3_bad_angle: defects.P3_bad_angle.length,
      P4_sec_fragmented: defects.P4_sec_fragmented.length,
      P5A_orphan: defects.P5A_orphan.length,
      P5B_local_overlap: defects.P5B_local_overlap.length,
      P5B_breakdown: p5bBreakdown,
      P6_sharp_elbow: defects.P6_sharp_elbow.length,
      P6_breakdown: p6Breakdown,
    },
    hardGates: { secRailCross, stationHit, waterHit, mountainHit },
    defects,
  };
}

if (require.main === module) {
  const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/era1_medieval_stations_base.json'), 'utf8'));
  const v213 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/stage2_full_scale_v213_base.json'), 'utf8'));
  const v215 = JSON.parse(fs.readFileSync(path.join(ROOT, 'previous_attempts/stage2_full_scale_v215_5dna_fixed.json'), 'utf8'));
  const ctx = buildContext(base);

  const r213 = auditStrict6DNA(v213, ctx, 'V2.13 (原始起点)');
  const r215 = auditStrict6DNA(v215, ctx, 'V2.15 (前任AI修后)');

  console.log('=== STRICT 6-DNA AUDIT: V2.13 vs PREVIOUS AI V2.15 ===');
  console.log('V2.13:', JSON.stringify({ counts: r213.counts, hardGates: r213.hardGates }, null, 2));
  console.log('V2.15:', JSON.stringify({ counts: r215.counts, hardGates: r215.hardGates }, null, 2));

  fs.writeFileSync(path.join(ROOT, 'scripts/strict_audit_v213_vs_v215.json'), JSON.stringify({ v213: r213, v215: r215 }));
}

module.exports = { buildContext, auditStrict6DNA, polyLen, sampleAtDist, resamplePolyline, polyToSegs, distPtToRoad, distRoadToRoad, angleBetweenLinesDeg, segIntersect, ptSegDistProj, dist };
