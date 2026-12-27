/**
 * V2.22 Secondary-Arterial (二级主干道 majR ONLY) P1–P9 Segment-Level Honest Audit Script
 * Strictly read-only: does NOT mutate any roads. Outputs structured JSON for PNG + interactive HTML visualization.
 *
 * Finalized radiation radius (V2.20): majR = 120m (full corridor width 2R = 240m)
 *   - >=90% local overlap  <=> centerline distance <= 24m  (MUST FIX)
 *   - 70%~90% local overlap <=> centerline distance 24~72m (HIGH SUSPECT / REVIEW)
 *   - 50%~70% local overlap <=> centerline distance 72~120m (MODERATE / REVIEW)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const argHtml = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'editor', 'road_vector_editor_v222.html');
const argOut  = process.argv[3] ? path.resolve(process.argv[3]) : path.join(ROOT, 'data', 'audit_majr_p1_p9_v222.json');
const htmlPath = argHtml;
const basePath = path.join(ROOT, 'data', 'era1_medieval_stations_base.json');
const outJsonPath = argOut;

const html = fs.readFileSync(htmlPath, 'utf8');
const md = JSON.parse(html.match(/const MAP_DATA = (\{[\s\S]*?\});\n/)[1]);
const base = JSON.parse(fs.readFileSync(basePath, 'utf8'));

const HALF = Number(md.half);
const TERR = base.terr;
const TN = TERR.length;
const R_MAJ = 120; // Finalized V2.20 majR single-side radiation radius (m)

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const r1 = (v) => Math.round(v * 10) / 10;

function sampleTerr(wx, wy) {
  const fx = ((wx + HALF) / (2 * HALF)) * (TN - 1);
  const fy = ((wy + HALF) / (2 * HALF)) * (TN - 1);
  const ix = Math.max(0, Math.min(TN - 1, Math.round(fx)));
  const iy = Math.max(0, Math.min(TN - 1, Math.round(fy)));
  return TERR[iy][ix];
}

function pointInPoly(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi + 1e-12) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function segsIntersect(a, b, c, d) {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  return false;
}

const railsRaw = Array.isArray(base.railways) ? base.railways : Object.values(base.railways || {});
const railPolys = railsRaw.map(rl => (Array.isArray(rl) ? rl : rl.pts)).filter(p => p && p.length >= 2);
const stationRects = Object.values(base.stations || {}).map(s => s.rect).filter(Boolean);

function segCrossesRail(a, b) {
  for (const rl of railPolys) {
    for (let i = 0; i < rl.length - 1; i++) {
      if (segsIntersect(a, b, rl[i], rl[i + 1])) return true;
    }
  }
  return false;
}

function segObstacleInfo(a, b) {
  const len = dist(a, b);
  const steps = Math.max(4, Math.ceil(len / 5));
  let water = false, mountain = false, station = false;
  for (let i = 1; i < steps; i++) {
    const f = i / steps;
    const x = a[0] + (b[0] - a[0]) * f;
    const y = a[1] + (b[1] - a[1]) * f;
    const tv = sampleTerr(x, y);
    if (tv < 0.0) water = true;
    if (tv > 0.29) mountain = true;
    for (const rect of stationRects) {
      if (pointInPoly([x, y], rect)) station = true;
    }
  }
  const rail = segCrossesRail(a, b);
  return { water, mountain, station, rail, blocked: water || mountain || station || rail };
}

function ptToPolyInfo(pt, pts, ux = 0, uy = 0) {
  let bd = 1e9, bcos = 0, bq = null, bSeg = -1, bT = 0, bClampedEnd = false, bLongRatio = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const rawT = l2 > 1e-9 ? ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / l2 : 0;
    const t = Math.max(0, Math.min(1, rawT));
    const qx = a[0] + t * dx, qy = a[1] + t * dy;
    const d = Math.hypot(pt[0] - qx, pt[1] - qy);
    if (d < bd) {
      bd = d;
      bq = [qx, qy];
      bSeg = i;
      bT = t;
      const ol = Math.sqrt(l2) || 1;
      const tx = dx / ol, ty = dy / ol;
      bcos = Math.abs(ux * tx + uy * ty);
      // True end-to-end overhang: projection clamped beyond the very start or very end of the polyline
      bClampedEnd = (i === 0 && rawT < 0) || (i === pts.length - 2 && rawT > 1);
      // Longitudinal ratio: |((pt - q) · tangent)| / |pt - q| — near 1.0 means pt is AHEAD/BEHIND q along the road axis, NOT beside it!
      bLongRatio = d > 1e-6 ? Math.abs((pt[0] - qx) * tx + (pt[1] - qy) * ty) / d : 0;
    }
  }
  return { d: bd, cos: bcos, q: bq, seg: bSeg, t: bT, clampedEnd: bClampedEnd, longRatio: bLongRatio };
}

function polyLen(pts) {
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) s += dist(pts[i], pts[i + 1]);
  return s;
}

const maj = md.roads.filter(r => r.tier === 'majR');
const medTyped = md.medRoadsTyped || [];
const medNodes = md.medNodes || [];
const z0Ring = md.z0Ring || [];
const exits = md.exits || [];

// Collect all MED_ROADS_TYPED endpoints
const medEnds = [];
for (let i = 0; i < medTyped.length; i++) {
  const [tier, pts] = medTyped[i];
  if (!pts || pts.length < 2) continue;
  for (const which of ['start', 'end']) {
    const p = which === 'start' ? pts[0] : pts[pts.length - 1];
    const dRing = ptToPolyInfo(p, z0Ring).d;
    const insideZ0 = pointInPoly(p, z0Ring);
    let dNode = 1e9, nearNode = null;
    for (const mn of medNodes) {
      const dd = dist(p, mn);
      if (dd < dNode) { dNode = dd; nearNode = mn; }
    }
    medEnds.push({ idx: i, tier, which, pt: [r1(p[0]), r1(p[1])], dRing: r1(dRing), insideZ0, dNode: r1(dNode), nearNode });
  }
}

// ============================================================
// P1: Medieval Major Exits Unlinked (strict <= 2.0m)
// ============================================================
const P1 = [];
const checkedExits = [];
for (let i = 0; i < exits.length; i++) {
  checkedExits.push({ src: `MAP_DATA.exits#${i}`, tier: 0, pt: exits[i] });
}
for (const me of medEnds) {
  if (me.tier !== 0 || me.dRing > 28) continue;
  if (!checkedExits.some(ce => dist(ce.pt, me.pt) < 4.0)) {
    checkedExits.push({ src: `medRoadsTyped#${me.idx}`, tier: 0, pt: me.pt });
  }
}
for (const ex of checkedExits) {
  let best = { d: 1e9, id: null, q: null };
  for (const r of maj) {
    const inf = ptToPolyInfo(ex.pt, r.ctrl);
    if (inf.d < best.d) best = { d: inf.d, id: r.id, q: inf.q };
  }
  if (best.d > 2.0) {
    P1.push({
      id: `P1_${P1.length + 1}`,
      src: ex.src,
      pt: [r1(ex.pt[0]), r1(ex.pt[1])],
      nearMaj: best.id,
      nearPt: [r1(best.q[0]), r1(best.q[1])],
      gapM: r1(best.d),
      reason: `老城主干出口距最近现代主干 ${best.id} 断开 ${r1(best.d)}m（旧脚本因<=22m误判为已联通）`
    });
  }
}

// ============================================================
// P6-A: Modern majR Penetrating INSIDE Medieval Old Town (z0Ring)
// ============================================================
const P6A_z0Overlap = [];
for (const r of maj) {
  const insideSegs = [];
  const insidePts = [];
  let maxDepth = 0, minMedDist = 1e9;
  for (let i = 0; i < r.ctrl.length - 1; i++) {
    const a = r.ctrl[i], b = r.ctrl[i + 1];
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const inA = pointInPoly(a, z0Ring) && ptToPolyInfo(a, z0Ring).d > 4.0;
    const inB = pointInPoly(b, z0Ring) && ptToPolyInfo(b, z0Ring).d > 4.0;
    const inM = pointInPoly(mid, z0Ring) && ptToPolyInfo(mid, z0Ring).d > 4.0;
    if (inA || inB || inM) {
      insideSegs.push(i + 1);
      if (insidePts.length === 0) insidePts.push(a);
      insidePts.push(b);
      for (const p of [a, mid, b]) {
        if (pointInPoly(p, z0Ring)) {
          const dr = ptToPolyInfo(p, z0Ring).d;
          if (dr > maxDepth) maxDepth = dr;
        }
      }
      for (const [tier, pts] of medTyped) {
        const dm = ptToPolyInfo(mid, pts).d;
        if (dm < minMedDist) minMedDist = dm;
      }
    }
  }
  if (insideSegs.length > 0 && maxDepth > 4.0) {
    // Exclude roads that merely terminate cleanly (<=2m) at a legitimate outer medieval exit (including tier=0 medMaj terminals up to 35m inside z0Ring buffer!)
    const endA = r.ctrl[0], endB = r.ctrl[r.ctrl.length - 1];
    const cleanExitA = pointInPoly(endA, z0Ring) && medEnds.some(e => (e.dRing <= 28 || (e.tier === 0 && e.dRing <= 35)) && dist(endA, e.pt) <= 2.0) && insideSegs.length === 1 && insideSegs[0] === 1 && ((maxDepth <= 35 && minMedDist >= 8.0) || maxDepth <= 6.0);
    const cleanExitB = pointInPoly(endB, z0Ring) && medEnds.some(e => (e.dRing <= 28 || (e.tier === 0 && e.dRing <= 35)) && dist(endB, e.pt) <= 2.0) && insideSegs.length === 1 && insideSegs[0] === r.ctrl.length - 1 && ((maxDepth <= 35 && minMedDist >= 8.0) || maxDepth <= 6.0);
    if (cleanExitA || cleanExitB) continue;

    // Also check if entire road is inside z0Ring
    const allIn = insideSegs.length === (r.ctrl.length - 1);
    P6A_z0Overlap.push({
      id: `P6A_${r.id}`,
      roadId: r.id,
      totalSegs: r.ctrl.length - 1,
      insideSegs,
      allInside: allIn,
      maxDepthM: r1(maxDepth),
      minMedDistM: r1(minMedDist),
      pts: insidePts.map(p => [r1(p[0]), r1(p[1])]),
      center: insidePts[Math.floor(insidePts.length / 2)].map(r1),
      reason: `${r.id} 第${insideSegs[0]}~${insideSegs[insideSegs.length - 1]}段越界扎入老城 ${r1(maxDepth)}m，叠压老城路(间距仅${r1(minMedDist)}m)`
    });
  }
}
P6A_z0Overlap.sort((a, b) => b.maxDepthM - a.maxDepthM);

// ============================================================
// P2 & P9: majR Dangling Endpoints vs Near-Miss Unobstructed Disconnects
// ============================================================
const P9_nearDisconnect = [];
const P2_dangling = [];
const insideZ0RoadIds = new Set(P6A_z0Overlap.map(x => x.roadId));

for (const r of maj) {
  for (const which of ['A', 'B']) {
    const p = which === 'A' ? r.ctrl[0] : r.ctrl[r.ctrl.length - 1];
    const dEdge = Math.min(HALF - Math.abs(p[0]), HALF - Math.abs(p[1]));
    if (dEdge <= 40) continue; // outer map boundary exit

    const otherEnd = which === 'A' ? r.ctrl[r.ctrl.length - 1] : r.ctrl[0];
    let bestMaj = { d: 1e9, id: null, q: null };
    for (const o of maj) {
      if (o.id === r.id) continue;
      const inf = ptToPolyInfo(p, o.ctrl);
      // Do not treat the road's OWN base junction (at its opposite end) as a P9 disconnect target!
      if (dist(inf.q, otherEnd) < 12.0) continue;
      if (inf.d < bestMaj.d) bestMaj = { d: inf.d, id: o.id, q: inf.q };
    }
    let bestMed = { d: 1e9, pt: null, tier: -1 };
    for (const me of medEnds) {
      const dd = dist(p, me.pt);
      if (dd < bestMed.d) bestMed = { d: dd, pt: me.pt, tier: me.tier };
    }

    const dNet = Math.min(bestMaj.d, bestMed.d);
    if (dNet <= 2.0) continue; // cleanly connected!

    // Skip endpoints that are deep inside z0Ring (already counted as P6-A!)
    const inZ0 = pointInPoly(p, z0Ring) && ptToPolyInfo(p, z0Ring).d > 4.0;
    if (inZ0) continue;

    const targetIsMed = bestMed.d < bestMaj.d && bestMed.d <= 45;
    const targetPt = targetIsMed ? bestMed.pt : bestMaj.q;
    const targetGap = targetIsMed ? bestMed.d : bestMaj.d;
    const targetLabel = targetIsMed ? `老城路端(T${bestMed.tier})` : bestMaj.id;
    const obs = segObstacleInfo(p, targetPt);

    if (targetGap <= 85 && !obs.blocked) {
      P9_nearDisconnect.push({
        id: `P9_${r.id}_${which}`,
        roadId: r.id,
        end: which,
        pt: [r1(p[0]), r1(p[1])],
        target: targetLabel,
        targetPt: [r1(targetPt[0]), r1(targetPt[1])],
        gapM: r1(targetGap),
        reason: `${r.id} ${which}端距 ${targetLabel} 仅 ${r1(targetGap)}m 且无山/水/铁障碍，本该连通却断开`
      });
    } else {
      const reasons = [];
      if (obs.rail) reasons.push('隔铁路');
      if (obs.mountain) reasons.push('隔山体');
      if (obs.water) reasons.push('隔水体');
      if (obs.station) reasons.push('隔车站');
      if (targetGap > 85) reasons.push(`距最近主干${r1(targetGap)}m(外围尽端)`);
      P2_dangling.push({
        id: `P2_${r.id}_${which}`,
        roadId: r.id,
        end: which,
        pt: [r1(p[0]), r1(p[1])],
        target: targetLabel,
        targetPt: [r1(targetPt[0]), r1(targetPt[1])],
        gapM: r1(targetGap),
        blockedBy: reasons.join('+') || '未知',
        reason: `${r.id} ${which}端城内悬空（${reasons.join('+')}）`
      });
    }
  }
}
P9_nearDisconnect.sort((a, b) => a.gapM - b.gapM);
P2_dangling.sort((a, b) => a.gapM - b.gapM);

// ============================================================
// P3: Acute Junction Angles (< 48 deg) + Sharp Internal Kinks (< 120 deg)
// ============================================================
const P3_acute = [];
function dirOut(pts, isStart) {
  const a = isStart ? pts[0] : pts[pts.length - 1];
  const b = isStart ? pts[1] : pts[pts.length - 2];
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
  return [dx / l, dy / l];
}
const seenP3 = new Set();
for (let i = 0; i < maj.length; i++) {
  for (const wi of [0, maj[i].ctrl.length - 1]) {
    const pi = maj[i].ctrl[wi];
    const di = dirOut(maj[i].ctrl, wi === 0);
    for (let j = 0; j < maj.length; j++) {
      if (i === j) continue;
      const o = maj[j];
      // Endpoint-to-endpoint
      for (const wj of [0, o.ctrl.length - 1]) {
        if (j < i) continue;
        const pj = o.ctrl[wj];
        if (dist(pi, pj) <= 4.0) {
          const dj = dirOut(o.ctrl, wj === 0);
          const ang = Math.acos(Math.max(-1, Math.min(1, di[0] * dj[0] + di[1] * dj[1]))) * 180 / Math.PI;
          if (ang < 48) {
            const key = [maj[i].id, o.id, Math.round(pi[0]), Math.round(pi[1])].sort().join('|');
            if (!seenP3.has(key)) {
              seenP3.add(key);
              P3_acute.push({
                id: `P3_${P3_acute.length + 1}`,
                kind: 'end-end',
                roadA: maj[i].id,
                roadB: o.id,
                angleDeg: r1(ang),
                pt: [r1(pi[0]), r1(pi[1])],
                reason: `${maj[i].id} 与 ${o.id} 路口夹角仅 ${r1(ang)}°（<48° 锐角）`
              });
            }
          }
        }
      }
      // Endpoint-to-interior T-junction
      const inf = ptToPolyInfo(pi, o.ctrl);
      if (inf.d <= 4.0 && dist(pi, o.ctrl[0]) > 6 && dist(pi, o.ctrl[o.ctrl.length - 1]) > 6) {
        const a = o.ctrl[inf.seg], b = o.ctrl[inf.seg + 1];
        const l = dist(a, b) || 1;
        const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
        const c = Math.abs(di[0] * ux + di[1] * uy);
        const ang = Math.acos(Math.min(1, c)) * 180 / Math.PI;
        if (ang < 48) {
          const key = `T|${maj[i].id}|${o.id}|${Math.round(pi[0])}|${Math.round(pi[1])}`;
          if (!seenP3.has(key)) {
            seenP3.add(key);
            P3_acute.push({
              id: `P3_${P3_acute.length + 1}`,
              kind: 'T-junc',
              roadA: maj[i].id,
              roadB: o.id,
              angleDeg: r1(ang),
              pt: [r1(pi[0]), r1(pi[1])],
              reason: `${maj[i].id} 丁字斜插 ${o.id} 夹角仅 ${r1(ang)}°（<48°）`
            });
          }
        }
      }
    }
  }
}

// Also inspect internal sharp elbows (<125 deg) on majR
const P3_kinks = [];
for (const r of maj) {
  for (let i = 1; i < r.ctrl.length - 1; i++) {
    const a = r.ctrl[i - 1], b = r.ctrl[i], c = r.ctrl[i + 1];
    const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    const l1 = Math.hypot(v1[0], v1[1]), l2 = Math.hypot(v2[0], v2[1]);
    if (l1 < 5 || l2 < 5) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)))) * 180 / Math.PI;
    if (ang < 125) {
      P3_kinks.push({
        id: `KINK_${r.id}_${i}`,
        roadId: r.id,
        nodeIdx: i,
        angleDeg: r1(ang),
        pt: [r1(b[0]), r1(b[1])],
        reason: `${r.id} 第${i}号节点弯折角 ${r1(ang)}°（<125° 急拐）`
      });
    }
  }
}

// ============================================================
// P5: Floating / Disconnected Components (strict <= 4.0m)
// ============================================================
const adj = new Map(maj.map(r => [r.id, new Set()]));
for (let i = 0; i < maj.length; i++) {
  for (let j = i + 1; j < maj.length; j++) {
    let ok = false;
    for (const p of maj[i].ctrl) { if (ptToPolyInfo(p, maj[j].ctrl).d <= 4.0) { ok = true; break; } }
    if (!ok) for (const p of maj[j].ctrl) { if (ptToPolyInfo(p, maj[i].ctrl).d <= 4.0) { ok = true; break; } }
    if (ok) { adj.get(maj[i].id).add(maj[j].id); adj.get(maj[j].id).add(maj[i].id); }
  }
}
const touchMed = new Set();
for (const r of maj) {
  for (const p of r.ctrl) {
    if (medEnds.some(e => dist(p, e.pt) <= 4.0)) { touchMed.add(r.id); break; }
  }
}
const vis = new Set(), comps = [];
for (const r of maj) {
  if (vis.has(r.id)) continue;
  const q = [r.id], c = []; vis.add(r.id);
  while (q.length) {
    const cur = q.shift(); c.push(cur);
    for (const nb of adj.get(cur)) if (!vis.has(nb)) { vis.add(nb); q.push(nb); }
    if (touchMed.has(cur)) for (const mId of touchMed) if (!vis.has(mId)) { vis.add(mId); q.push(mId); }
  }
  comps.push(c);
}
comps.sort((a, b) => b.length - a.length);
const P5_orphans = comps.slice(1).map((c, idx) => ({ id: `P5_${idx + 1}`, roads: c }));

// ============================================================
// P6-B & P6-C: Outside-z0Ring Local Per-Segment Parallel Radiation Overlap (R = 120m)
// Excludes legitimate >=42 deg crossings near shared junctions & collinear end-to-end continuations
// ============================================================
// Precompute dense 10m samples for every majR outside z0Ring
const roadSamples = new Map();
for (const r of maj) {
  const arr = [];
  for (let k = 0; k < r.ctrl.length - 1; k++) {
    const a = r.ctrl[k], b = r.ctrl[k + 1], len = dist(a, b);
    if (len < 1) continue;
    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
    const n = Math.max(1, Math.round(len / 10));
    const step = len / n;
    for (let s = 0; s < n; s++) {
      const f = (s + 0.5) / n;
      const pt = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      const inZ0 = pointInPoly(pt, z0Ring) && ptToPolyInfo(pt, z0Ring).d > 4.0;
      arr.push({ pt, ux, uy, seg: k + 1, step, inZ0 });
    }
  }
  roadSamples.set(r.id, arr);
}

// Precompute shared junctions between pairs of majR
function getSharedJunctions(r, o) {
  const jpts = [];
  for (const p of [r.ctrl[0], r.ctrl[r.ctrl.length - 1]]) {
    const inf = ptToPolyInfo(p, o.ctrl);
    if (inf.d <= 8.0) jpts.push(p);
  }
  for (const p of [o.ctrl[0], o.ctrl[o.ctrl.length - 1]]) {
    const inf = ptToPolyInfo(p, r.ctrl);
    if (inf.d <= 8.0) jpts.push(p);
  }
  return jpts;
}

const P6B_ge90 = [];
const P6C_70_90 = [];
const P6C_50_70 = [];

for (let i = 0; i < maj.length; i++) {
  const r = maj[i];
  const rLen = polyLen(r.ctrl);
  for (let j = i + 1; j < maj.length; j++) {
    const o = maj[j];
    const oLen = polyLen(o.ctrl);
    // Always evaluate samples along the SHORTER road (so redundant sub-segments are highlighted cleanly!)
    const primary = rLen <= oLen ? r : o;
    const partner = rLen <= oLen ? o : r;
    const samps = roadSamples.get(primary.id);
    const sharedJuncs = getSharedJunctions(primary, partner);

    // Quick bounding box rejection
    let pMinX = 1e9, pMaxX = -1e9, pMinY = 1e9, pMaxY = -1e9;
    for (const p of primary.ctrl) { if (p[0] < pMinX) pMinX = p[0]; if (p[0] > pMaxX) pMaxX = p[0]; if (p[1] < pMinY) pMinY = p[1]; if (p[1] > pMaxY) pMaxY = p[1]; }
    let oMinX = 1e9, oMaxX = -1e9, oMinY = 1e9, oMaxY = -1e9;
    for (const p of partner.ctrl) { if (p[0] < oMinX) oMinX = p[0]; if (p[0] > oMaxX) oMaxX = p[0]; if (p[1] < oMinY) oMinY = p[1]; if (p[1] > oMaxY) oMaxY = p[1]; }
    if (pMaxX + 130 < oMinX || oMaxX + 130 < pMinX || pMaxY + 130 < oMinY || oMaxY + 130 < pMinY) continue;

    // Evaluate each sample along primary
    let curRun = null;
    const runs = [];
    for (let si = 0; si < samps.length; si++) {
      const sp = samps[si];
      if (sp.inZ0) {
        if (curRun) { runs.push(curRun); curRun = null; }
        continue;
      }
      const inf = ptToPolyInfo(sp.pt, partner.ctrl, sp.ux, sp.uy);
      const ov = Math.max(0, 1 - inf.d / (2 * R_MAJ));
      const angDeg = Math.acos(Math.min(1, inf.cos)) * 180 / Math.PI;

      // Filter 1: True side-by-side parallel overlap (angle <= 40 deg AND NOT ahead/behind partner's endpoint longitudinally!)
      const isLongitudinalOverhang = inf.clampedEnd && inf.longRatio > 0.50;
      let valid = (ov >= 0.50 && angDeg <= 40 && !isLongitudinalOverhang);

      // Filter 2: Exclude collinear end-to-end continuation right at shared endpoint
      if (valid && sharedJuncs.length > 0) {
        const dJunc = Math.min(...sharedJuncs.map(jp => dist(sp.pt, jp)));
        // Check if this is an end-to-end continuation (two endpoints meet & project onto opposite sides)
        const nearPrimEnd = Math.min(dist(sp.pt, primary.ctrl[0]), dist(sp.pt, primary.ctrl[primary.ctrl.length - 1]));
        const nearPartEnd = Math.min(dist(inf.q, partner.ctrl[0]), dist(inf.q, partner.ctrl[partner.ctrl.length - 1]));
        if (dJunc < 35 && nearPrimEnd < 35 && nearPartEnd < 35) {
          // Check dot product of outward vectors from shared junction: if < -0.5, they go in OPPOSITE directions (normal continuous street!)
          const pIsStart = dist(sp.pt, primary.ctrl[0]) < dist(sp.pt, primary.ctrl[primary.ctrl.length - 1]);
          const oIsStart = dist(inf.q, partner.ctrl[0]) < dist(inf.q, partner.ctrl[partner.ctrl.length - 1]);
          const dp = dirOut(primary.ctrl, pIsStart);
          const dq = dirOut(partner.ctrl, oIsStart);
          if (dp[0] * dq[0] + dp[1] * dq[1] < -0.5) valid = false;
        }
        // Also exclude small Y-fork departure zone (<30m from shared junction) unless angle is razor-sharp (<25 deg)
        if (dJunc < 30 && angDeg >= 25) valid = false;
      }

      // Filter 3: Check if separated by a railway right between them
      const acrossRail = valid ? segCrossesRail(sp.pt, inf.q) : false;

      if (valid) {
        if (!curRun) {
          curRun = { pts: [], partnerPts: [], segs: new Set(), len: 0, len90: 0, len70: 0, minD: 1e9, maxOv: 0, sumOv: 0, cnt: 0, railCnt: 0, sumAng: 0 };
        }
        curRun.pts.push([r1(sp.pt[0]), r1(sp.pt[1])]);
        curRun.partnerPts.push([r1(inf.q[0]), r1(inf.q[1])]);
        curRun.segs.add(sp.seg);
        curRun.len += sp.step;
        if (ov >= 0.90) curRun.len90 += sp.step;
        if (ov >= 0.70) curRun.len70 += sp.step;
        if (inf.d < curRun.minD) curRun.minD = inf.d;
        if (ov > curRun.maxOv) curRun.maxOv = ov;
        curRun.sumOv += ov;
        curRun.sumAng += angDeg;
        curRun.cnt++;
        if (acrossRail) curRun.railCnt++;
      } else {
        if (curRun) { runs.push(curRun); curRun = null; }
      }
    }
    if (curRun) runs.push(curRun);

    for (const run of runs) {
      const avgOv = run.sumOv / Math.max(1, run.cnt);
      const avgAng = run.sumAng / Math.max(1, run.cnt);
      const acrossRail = (run.railCnt / Math.max(1, run.cnt)) > 0.5;
      const segList = Array.from(run.segs).sort((a, b) => a - b);
      const center = run.pts[Math.floor(run.pts.length / 2)];
      const rec = {
        roadId: primary.id,
        vsId: partner.id,
        segs: segList,
        runLenM: Math.round(run.len),
        len90M: Math.round(run.len90),
        len70M: Math.round(run.len70),
        minDistM: r1(run.minD),
        maxOvPct: Math.round(run.maxOv * 100),
        avgOvPct: Math.round(avgOv * 100),
        avgAngDeg: r1(avgAng),
        acrossRail,
        sharedJunc: sharedJuncs.length > 0,
        pts: run.pts,
        partnerPts: run.partnerPts,
        center
      };
      if (acrossRail) continue; // Roads on opposite sides of a railway cannot be merged across tracks!

      if (run.len90 >= 18 || (run.maxOv >= 0.90 && run.len >= 25)) {
        rec.id = `P6B_${P6B_ge90.length + 1}`;
        rec.severity = 'P6B_ge90';
        rec.reason = `${primary.id}(#${segList.join(',')}) 与 ${partner.id} 平行贴身重叠达 ${rec.maxOvPct}%（最近仅 ${rec.minDistM}m，重度段长 ${rec.runLenM}m）`;
        P6B_ge90.push(rec);
      } else if (run.len70 >= 45 && run.len >= 55) {
        rec.id = `P6C70_${P6C_70_90.length + 1}`;
        rec.severity = 'P6C_70_90';
        rec.reason = `${primary.id}(#${segList.join(',')}) 与 ${partner.id} 平行重叠 ${rec.avgOvPct}%~${rec.maxOvPct}%（最近 ${rec.minDistM}m，伴行 ${rec.runLenM}m）`;
        P6C_70_90.push(rec);
      } else if (run.len >= 85) {
        rec.id = `P6C50_${P6C_50_70.length + 1}`;
        rec.severity = 'P6C_50_70';
        rec.reason = `${primary.id}(#${segList.join(',')}) 与 ${partner.id} 平行重叠 ${rec.avgOvPct}%~${rec.maxOvPct}%（最近 ${rec.minDistM}m，伴行 ${rec.runLenM}m）`;
        P6C_50_70.push(rec);
      }
    }
  }
}

P6B_ge90.sort((a, b) => b.len90M - a.len90M || a.minDistM - b.minDistM);
P6C_70_90.sort((a, b) => b.len70M - a.len70M || a.minDistM - b.minDistM);
P6C_50_70.sort((a, b) => b.runLenM - a.runLenM || a.minDistM - b.minDistM);

// ============================================================
// P7: Missing Medieval Outer Road Endpoint Snap Nodes
// ============================================================
const P7_outerMissing = [];
const P7_innerMissingCount = medEnds.filter(e => e.dNode > 1.0 && e.dRing > 30).length;
const seenP7 = new Set();
for (const me of medEnds) {
  if (me.dNode <= 1.0 || me.dRing > 30) continue;
  const k = `${Math.round(me.pt[0])},${Math.round(me.pt[1])}`;
  if (seenP7.has(k)) continue;
  seenP7.add(k);
  P7_outerMissing.push({
    id: `P7_${P7_outerMissing.length + 1}`,
    medIdx: me.idx,
    tier: me.tier,
    tierName: me.tier === 0 ? '老城主干(橙)' : (me.tier === 1 ? '老城次干(蓝)' : '老城三级(灰)'),
    pt: me.pt,
    dRingM: me.dRing,
    nearestMedNodeDistM: me.dNode,
    reason: `${me.tier === 0 ? '老城主干' : me.tier === 1 ? '老城次干' : '老城三级'}外缘路尾不在 MED_NODES 中（最近节点偏离 ${me.dNode}m）`
  });
}
P7_outerMissing.sort((a, b) => a.tier - b.tier || b.nearestMedNodeDistM - a.nearestMedNodeDistM);

const summary = {
  version: 'V2.22_majR_Audit',
  radMajM: R_MAJ,
  totalMajR: maj.length,
  counts: {
    P1_med_exit_unlinked: P1.length,
    P2_dangling_other: P2_dangling.length,
    P3_acute_junction: P3_acute.length,
    P3_sharp_kink: P3_kinks.length,
    P5_orphan_islands: P5_orphans.length,
    P6A_z0_intrusion: P6A_z0Overlap.length,
    P6B_ge90_overlap: P6B_ge90.length,
    P6C_70_90_overlap: P6C_70_90.length,
    P6C_50_70_overlap: P6C_50_70.length,
    P7_outer_med_snap_missing: P7_outerMissing.length,
    P7_inner_med_snap_missing: P7_innerMissingCount,
    P9_near_unobstructed_disconnect: P9_nearDisconnect.length
  },
  issues: {
    P1,
    P9_nearDisconnect,
    P2_dangling,
    P3_acute,
    P3_kinks,
    P5_orphans,
    P6A_z0Overlap,
    P6B_ge90,
    P6C_70_90,
    P6C_50_70,
    P7_outerMissing
  }
};

fs.writeFileSync(outJsonPath, JSON.stringify(summary, null, 2), 'utf8');

console.log('=== V2.22 二级主干道 (majR) P1–P9 诚实审计汇总 (R=120m) ===');
console.log(JSON.stringify(summary.counts, null, 2));
console.log('\n[P1] 老城主干出口未接:', P1.map(x => `${x.pt} -> ${x.nearMaj} (${x.gapM}m)`));
console.log('\n[P9] 近距无障碍断开 (全部):');
P9_nearDisconnect.forEach(x => console.log(' ', x.reason));
console.log('\n[P3] 锐角路口 (<48°):');
P3_acute.forEach(x => console.log(' ', x.reason));
console.log('\n[P3_kinks] 节点急拐 (<125°):', P3_kinks.length);
P3_kinks.slice(0, 10).forEach(x => console.log(' ', x.reason));
console.log('\n[P6A] 越界扎入老城叠压 (Top 10 / ' + P6A_z0Overlap.length + '):');
P6A_z0Overlap.slice(0, 10).forEach(x => console.log(' ', x.reason));
console.log('\n[P6B] 城外 >=90% 局段重叠 (全部 ' + P6B_ge90.length + '):');
P6B_ge90.forEach(x => console.log(' ', x.reason));
console.log('\n[P6C 70-90%] 城外重度平行伴行 (Top 15 / ' + P6C_70_90.length + '):');
P6C_70_90.slice(0, 15).forEach(x => console.log(' ', x.reason));
console.log('\n[P6C 50-70%] 城外中度平行伴行 (Top 10 / ' + P6C_50_70.length + '):');
P6C_50_70.slice(0, 10).forEach(x => console.log(' ', x.reason));
console.log('\n[P7] 老城外缘缺失吸附点 (tier=0 主干):', P7_outerMissing.filter(x => x.tier === 0).length, '| tier=1 次干:', P7_outerMissing.filter(x => x.tier === 1).length, '| tier=2 三级:', P7_outerMissing.filter(x => x.tier === 2).length);
console.log('\nSaved audit JSON:', outJsonPath);
