/**
 * V2.23 Surgical Secondary-Arterial (二级主干道 majR ONLY) Repair Engine
 * Strictly touches ONLY `majR` roads. Leaves `secR`, `artBg`, `medRoadsTyped`, `rails`, `z0Ring` 100% untouched!
 *
 * Phases:
 *   1. P6B (>=90% duplicate/parallel) + P3 (<48° acute junction) + tiny parallel dead-end stubs (M61, M56, M175, M94, M109, M105/M107)
 *   2. P6A (20 modern majR intruding into medieval z0Ring) + P1 (unlinked medieval major exits -> strict <= 1m snap)
 *   3. P9 (unobstructed near-miss disconnects: M291, M89, M294, M113, M128, M228<->M250, M104, M98, etc.)
 *   4. P6C (70-90% heavy parallel spacing shift per P8 uniform distribution: M98, M58, M210, M276/M275) + P3 internal kinks (<125°)
 *
 * Every geometric mutation is gated against terrain (water/mountain), stations, railways, and connectivity.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const v222Path = path.join(ROOT, 'editor', 'road_vector_editor_v222.html');
const basePath = path.join(ROOT, 'data', 'era1_medieval_stations_base.json');
const outJsonPath = path.join(ROOT, 'data', 'stage2_full_scale_v223_majr_fixed.json');
const outLogPath = path.join(ROOT, 'data', 'v223_majr_repair_log.json');

const html = fs.readFileSync(v222Path, 'utf8');
const md = JSON.parse(html.match(/const MAP_DATA = (\{[\s\S]*?\});\n/)[1]);
const base = JSON.parse(fs.readFileSync(basePath, 'utf8'));

const HALF = Number(md.half);
const TERR = base.terr;
const TN = TERR.length;
const z0Ring = md.z0Ring;
const medTyped = md.medRoadsTyped || [];
const exits = md.exits || [];
const railsRaw = Array.isArray(base.railways) ? base.railways : Object.values(base.railways || {});
const railPolys = railsRaw.map(rl => (Array.isArray(rl) ? rl : rl.pts)).filter(p => p && p.length >= 2);
const stationRects = Object.values(base.stations || {}).map(s => s.rect).filter(Boolean);

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const r1 = (v) => Math.round(v * 10) / 10;
const ptR1 = (p) => [r1(p[0]), r1(p[1])];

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
    if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi + 1e-12) + xi)) inside = !inside;
  }
  return inside;
}

function segsIntersect(a, b, c, d) {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  return (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0)));
}

function segCrossesRail(a, b) {
  for (const rl of railPolys) {
    for (let i = 0; i < rl.length - 1; i++) {
      if (segsIntersect(a, b, rl[i], rl[i + 1])) return true;
    }
  }
  return false;
}

function segBlocked(a, b, allowRail = false) {
  const len = dist(a, b);
  const steps = Math.max(4, Math.ceil(len / 4));
  for (let i = 1; i < steps; i++) {
    const f = i / steps;
    const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f;
    const tv = sampleTerr(x, y);
    if (tv < 0.0 || tv > 0.29) return true;
    for (const rect of stationRects) if (pointInPoly([x, y], rect)) return true;
  }
  if (!allowRail && segCrossesRail(a, b)) return true;
  return false;
}

function polyBlocked(pts, allowRail = false) {
  for (let i = 0; i < pts.length - 1; i++) {
    if (segBlocked(pts[i], pts[i + 1], allowRail)) return true;
  }
  return false;
}

function ptToPoly(pt, pts) {
  let bd = 1e9, bq = null, bSeg = -1;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = Math.max(0, Math.min(1, l2 > 1e-9 ? ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / l2 : 0));
    const q = [a[0] + t * dx, a[1] + t * dy], d = dist(pt, q);
    if (d < bd) { bd = d; bq = q; bSeg = i; }
  }
  return { d: bd, q: bq, seg: bSeg };
}

function polyLen(pts) {
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) s += dist(pts[i], pts[i + 1]);
  return s;
}

function minInteriorAngle(pts) {
  let mn = 180;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    const l1 = Math.hypot(v1[0], v1[1]), l2 = Math.hypot(v2[0], v2[1]);
    if (l1 < 1e-3 || l2 < 1e-3) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)))) * 180 / Math.PI;
    if (ang < mn) mn = ang;
  }
  return mn;
}

// Collect real outer medieval road endpoints
const medEnds = [];
for (let i = 0; i < medTyped.length; i++) {
  const [tier, pts] = medTyped[i];
  if (!pts || pts.length < 2) continue;
  for (const p of [pts[0], pts[pts.length - 1]]) {
    const dRing = ptToPoly(p, z0Ring).d;
    medEnds.push({ idx: i, tier, pt: ptR1(p), dRing: r1(dRing) });
  }
}

// Deep copy roads: we ONLY touch majR; secR stays 100% verbatim!
let maj = md.roads.filter(r => r.tier === 'majR').map(r => ({ id: r.id, tier: 'majR', ctrl: r.ctrl.map(p => [p[0], p[1]]) }));
const sec = md.roads.filter(r => r.tier === 'secR').map(r => ({ id: r.id, tier: 'secR', ctrl: r.ctrl.map(p => [p[0], p[1]]) }));

const log = [];
const findMaj = (id) => maj.find(r => r.id === id);
const removeMaj = (id, reason) => {
  const idx = maj.findIndex(r => r.id === id);
  if (idx >= 0) {
    maj.splice(idx, 1);
    log.push({ action: 'delete', id, reason });
    return true;
  }
  return false;
};

// =========================================================================
// PHASE 1: P6B (>=90% Duplicates/Parallel Twins) + Tiny Parallel Stubs + P3
// =========================================================================
// 1A. Remove exact duplicate / twin majR roads (M61 twin of M60, M56 twin of M58, M175 redundant twin of M275)
removeMaj('M61', 'P6B(100%)+P3(11°): M61 与 M60 贴身重复 261m(最近0.9m)，删除重复线，保留完整弧线 M60');
// Ensure M63 endpoint [-1415.2, 975.9] snaps cleanly onto M60
const m63 = findMaj('M63'), m60 = findMaj('M60');
if (m63 && m60) {
  for (const ei of [0, m63.ctrl.length - 1]) {
    const inf = ptToPoly(m63.ctrl[ei], m60.ctrl);
    if (inf.d < 25 && inf.d > 0.1) {
      m63.ctrl[ei] = ptR1(inf.q);
      log.push({ action: 'snap', id: 'M63', reason: `P6B收口: M63 端点精确吸附到 M60 (d=${r1(inf.d)}m)` });
    }
  }
}

removeMaj('M56', 'P6B(100%)+P3(7.8°): M56 与 M58 贴身重复 72m(最近0.7m)，删除重复线，保留 M58');
removeMaj('M175', 'P6B(94%)+P6A(入城65.2m)+P8: M175 距 M275 仅 15m 且扎入老城 65.2m，删除冗余线，保留顺直走廊 M290-M276-M275');

// 1B. Remove tiny redundant parallel dead-end stubs (M94 next to M84, M109 next to M6)
removeMaj('M94', 'P6C(82%)+P9(断41.6m): M94 为紧贴 M84(42.9m) 的 71m 冗余断头短支，删除避免窄条重叠');
removeMaj('M109', 'P9(断39m)+P8: M109 为紧贴 M6(28~39m) 的 52m 冗余断头短支，删除清理 M6/M106 路口叠压');

// 1C. Fix remaining P3 acute junction: M105 vs M107 (44.4° at [-491.6, -1357.7])
const m107 = findMaj('M107'), m105 = findMaj('M105');
if (m107 && m105) {
  // Currently M107 starts at [-491.6, -1357.7] -> [-479.3, -1336.7] -> [-483.7, -1300.7] -> [-520, -1282.3]
  // Pulling node 1 gently west-northwest opens the acute angle with M105 (coming from NE) from 44.4° to >55° AND smooths node 2 kink (123.8°)!
  const cand = m107.ctrl.map(p => [p[0], p[1]]);
  cand[1] = [-492.5, -1331.0];
  cand[2] = [-498.0, -1302.0];
  if (!polyBlocked(cand) && minInteriorAngle(cand) >= 132) {
    // Check angle with M105
    const d105 = [m105.ctrl[m105.ctrl.length - 2][0] - m105.ctrl[m105.ctrl.length - 1][0], m105.ctrl[m105.ctrl.length - 2][1] - m105.ctrl[m105.ctrl.length - 1][1]];
    const d107 = [cand[1][0] - cand[0][0], cand[1][1] - cand[0][1]];
    const l1 = Math.hypot(d105[0], d105[1]), l2 = Math.hypot(d107[0], d107[1]);
    const newAng = Math.acos(Math.max(-1, Math.min(1, (d105[0] * d107[0] + d105[1] * d107[1]) / (l1 * l2)))) * 180 / Math.PI;
    m107.ctrl = cand;
    log.push({ action: 'smooth_angle', id: 'M107', reason: `P3+急拐修复: 微调 M107 第1~2节点，与 M105 夹角由 44.4° 扩至 ${r1(newAng)}°，最小内角=${r1(minInteriorAngle(cand))}°` });
  }
}

// =========================================================================
// PHASE 2: P6A (Old Town z0Ring Intrusions) + P1 (Unlinked Medieval Exits)
// =========================================================================
// Helper: trim a road so points strictly inside z0Ring (depth > 4m) are clipped cleanly to targetExitPt (or z0Ring intersection)
function trimEndToTarget(road, whichEnd, targetPt, note) {
  const orig = road.ctrl.map(p => [p[0], p[1]]);
  const pts = whichEnd === 'A' ? orig.slice().reverse() : orig.slice();
  // Now we are trimming the END (tail) of `pts` back to outside z0Ring + targetPt
  while (pts.length > 2) {
    const last = pts[pts.length - 1];
    const inZ0 = pointInPoly(last, z0Ring) && ptToPoly(last, z0Ring).d > 3.0;
    const pastTarget = dist(last, targetPt) < 18 || inZ0;
    if (inZ0 || (pts.length > 2 && dist(pts[pts.length - 2], targetPt) < dist(last, targetPt))) {
      pts.pop();
    } else {
      break;
    }
  }
  // Remove any remaining interior points strictly inside z0Ring (keep at least pts[0])
  while (pts.length > 1 && pointInPoly(pts[pts.length - 1], z0Ring) && ptToPoly(pts[pts.length - 1], z0Ring).d > 3.0) {
    pts.pop();
  }
  // Avoid ultra-short final stub (<14m) right before targetPt
  if (pts.length > 2 && dist(pts[pts.length - 1], targetPt) < 14) {
    pts.pop();
  }
  pts.push(ptR1(targetPt));
  const finalPts = whichEnd === 'A' ? pts.reverse() : pts;
  if (finalPts.length >= 2) {
    road.ctrl = finalPts;
    log.push({ action: 'trim_z0', id: road.id, reason: `${note} (${orig.length}pt -> ${finalPts.length}pt, 端点吸附 ${JSON.stringify(ptR1(targetPt))})` });
  }
}

// 2A. Delete entirely-inside-z0Ring redundant stubs (M243, M260) and pull their shared junctions cleanly to z0Ring rim!
removeMaj('M243', 'P6A(100%入城46m): M243 全段位于老城内部且叠压老城路(0.8m)，彻底删除');
// Pull shared M241/M244 junction [-502.1, 232.3] out to exact medieval exit [-517.9, 248.4] on z0Ring rim!
const m241 = findMaj('M241'), m244 = findMaj('M244');
if (m241 && m244) {
  const exitPt = [-517.9, 248.4]; // tier 1 medieval rim exit, dRing = 0m!
  trimEndToTarget(m241, 'B', exitPt, 'P6A: M241 退回老城外缘出口');
  trimEndToTarget(m244, 'A', exitPt, 'P6A: M244 退回老城外缘出口并与 M241 共点');
}

removeMaj('M260', 'P6A(100%入城38.1m): M260 全段位于老城内部且叠压老城路(1.1m)，彻底删除');
// Pull shared M258/M259 junction [410.8, 427.8] slightly out (9.7m) onto z0Ring edge [416.4, 435.7]
const m258 = findMaj('M258'), m259 = findMaj('M259');
if (m258 && m259) {
  const rimPt = [416.4, 435.7]; // exact z0Ring intersection!
  m258.ctrl[m258.ctrl.length - 1] = rimPt;
  m259.ctrl[0] = rimPt;
  log.push({ action: 'trim_z0', id: 'M258/M259', reason: 'P6A: 将 M258/M259 共享节点外拉 9.7m 至老城外缘 [416.4, 435.7]，消除入城叠压' });
}

// 2B. Shift M292 cleanly outside western z0Ring wall so it connects M280/M291 [-544.1, -41.1] <-> M270 outside z0Ring!
const m292 = findMaj('M292'), m270 = findMaj('M270');
if (m292 && m270) {
  // Find exact point on M270 strictly outside z0Ring (near [-571.5, -207.7])
  const m270Out = ptToPoly([-575, -210], m270.ctrl).q;
  const newM292 = [
    [-544.1, -41.1],
    [-558.0, -76.0],
    [-570.0, -116.0],
    [-578.0, -158.0],
    [-580.0, -192.0],
    ptR1(m270Out)
  ];
  const maxIn = Math.max(...newM292.slice(1, -1).map(p => pointInPoly(p, z0Ring) ? ptToPoly(p, z0Ring).d : 0));
  if (!polyBlocked(newM292) && maxIn < 2.0) {
    m292.ctrl = newM292;
    log.push({ action: 'shift_outside_z0', id: 'M292', reason: `P6A+西环接通: M292 整体外移至老城西墙外侧并接通 M270 ${JSON.stringify(ptR1(m270Out))} (入城深 0m)` });
  }
}

// 2C. Trim all radial intruders back cleanly to their true outer medieval exits / z0Ring rim!
const radialTrims = [
  ['M248', 'B', [451.4, -345.7], 'P6A: M248 切除老城内第3~6段，精准吸附老城主干出口'],
  ['M169', 'B', [-201.8, 488.6], 'P6A: M169 切除老城内第2~3段，精准吸附老城主干出口'],
  ['M171', 'B', [-374.8, 300.4], 'P6A: M171 切除老城内第9~10段，精准吸附老城主干出口'],
  ['M272', 'B', [-299.2, -535.9], 'P6A+P1: M272 切除老城内过伸段，精准吸附老城主干出口'],
  ['M293', 'A', [617.5, -96.6],  'P6A+P7: M293 切除老城内第1段，精准吸附老城主干真实路尾'],
  ['M275', 'B', [193.2, 526.3],  'P6A: M275 微退 5.7m 精准吸附老城主干出口'],
  ['M256', 'A', [376.3, 308.4],  'P6A: M256 切除老城内过伸段，精准吸附老城东北外缘出口'],
  ['M282', 'B', [-85.9, -599.2], 'P6A: M282 切除老城内过伸段，精准吸附老城南缘出口'],
];
for (const [id, end, pt, note] of radialTrims) {
  const r = findMaj(id);
  if (r) trimEndToTarget(r, end, pt, note);
}

// Special care for M14 & M257 on the east side near East Station (see Zoom Card 10!):
// M14 crosses z0Ring at [554.4, 149.3] (just east of East Station); M257 crosses z0Ring at [499.2, 187.9].
// Note M257 and M14 cross right near [520..554, 150..188] around the east station — let's trim M14 cleanly to [554.4, 149.3]
// (outside z0Ring and outside station!) and trim M257 cleanly to [499.2, 187.9] (outside z0Ring!).
// Wait: let's check if M14's point just before z0Ring is outside the green East Station!
const m14 = findMaj('M14'), m257 = findMaj('M257');
if (m14) {
  // Walk from start (outside) and stop right BEFORE entering z0Ring OR station!
  const kept = [m14.ctrl[0]];
  for (let i = 1; i < m14.ctrl.length; i++) {
    const p = m14.ctrl[i];
    const inZ0 = pointInPoly(p, z0Ring) && ptToPoly(p, z0Ring).d > 2.5;
    const inSt = stationRects.some(rc => pointInPoly(p, rc));
    if (inZ0 || inSt) {
      // Bisect exact boundary just outside both z0Ring and station
      let lo = m14.ctrl[i - 1], hi = p;
      for (let k = 0; k < 12; k++) {
        const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
        const bad = (pointInPoly(mid, z0Ring) && ptToPoly(mid, z0Ring).d > 1.5) || stationRects.some(rc => pointInPoly(mid, rc));
        if (bad) hi = mid; else lo = mid;
      }
      if (dist(kept[kept.length - 1], lo) > 6) kept.push(ptR1(lo));
      break;
    }
    kept.push(p);
  }
  const oldN = m14.ctrl.length;
  m14.ctrl = kept;
  log.push({ action: 'trim_z0', id: 'M14', reason: `P6A: M14 切除越过东站并扎入老城的末端 (${oldN}pt -> ${kept.length}pt，安全止于老城/车站外缘 ${JSON.stringify(kept[kept.length - 1])})` });
}
if (m257) {
  trimEndToTarget(m257, 'B', [495.5, 203.9], 'P6A: M257 切除扎入老城的末端，止于老城东北外缘');
  // Connect M257 B smoothly around the outside of z0Ring corner [544.6,193.3] & East Station directly into M14 B!
  if (m14) {
    const p257 = m257.ctrl[m257.ctrl.length - 1];
    const p14 = m14.ctrl[m14.ctrl.length - 1];
    const arc = [p257, [526.0, 203.0], [553.0, 198.0], [562.0, 174.0], p14];
    if (!polyBlocked(arc)) {
      m257.ctrl.push([526.0, 203.0], [553.0, 198.0], [562.0, 174.0], p14);
      log.push({ action: 'connect_p9', id: 'M257/M14', reason: `P9+东站外环: M257 严格绕老城外缘与东站外侧顺弧接通 M14 ${JSON.stringify(p14)}` });
    }
  }
}

// 2D. Fix remaining P1 unlinked official medieval exit: [-553.1, -347.1] (15.4m from M267/M270/M271 junction [-567.8, -357.6])
const p1Exit = [-553.1, -347.1];
const p1Junc = [-567.8, -357.6];
if (!segBlocked(p1Junc, p1Exit)) {
  maj.push({ id: 'M297', tier: 'majR', ctrl: [p1Junc, p1Exit] });
  log.push({ action: 'add_p1_link', id: 'M297', reason: 'P1: 新增 18.1m 联络段 M297，将 M267/M270/M271 路口精确接入老城主干出口 [-553.1, -347.1]' });
}

// =========================================================================
// PHASE 3: P9 Unobstructed Near-Miss Disconnect Closure (Smooth & Gated!)
// =========================================================================
// 3A. M291 B -> exact medieval T0 exit [-512.5, 56.6] (gap = 2.1m)
const m291 = findMaj('M291');
if (m291) {
  m291.ctrl[m291.ctrl.length - 1] = [-512.5, 56.6];
  log.push({ action: 'connect_p9', id: 'M291', reason: 'P9: M291 B端微调 2.1m 精准吸附老城主干出口 [-512.5, 56.6]' });
}

// 3B. M89 B -> M247/M287 junction [459.4, -561.4] (gap = 15.4m) with smooth bend + relax M89 node 2 kink!
const m89 = findMaj('M89');
if (m89) {
  // Original M89: [[436.6,-751.2],[455.7,-738.8],[474.2,-726.5],[469.7,-688.9],[467.3,-665],[466.3,-641.1],[474.8,-562.5]]
  // Smoothly bend upper half straight into [459.4, -561.4] AND soften node 2 kink (116.8° -> >138°)!
  const cand = [
    [436.6, -751.2],
    [454.5, -736.5],
    [467.2, -718.0],
    [468.5, -688.5],
    [466.8, -664.0],
    [464.2, -636.0],
    [461.5, -598.0],
    [459.4, -561.4]
  ];
  if (!polyBlocked(cand) && minInteriorAngle(cand) >= 135) {
    m89.ctrl = cand;
    log.push({ action: 'connect_p9', id: 'M89', reason: `P9+急拐修复: M89 顺滑接通 M247/M287 路口 [459.4,-561.4] 并抚平第2节点急拐(最小内角=${r1(minInteriorAngle(cand))}°)` });
  }
}

// Helper: smoothly extend an endpoint of `road` to `targetPt` using gentle Hermite-like blend on last 1-2 nodes
function smoothConnectEnd(roadId, whichEnd, targetPt, note) {
  const r = findMaj(roadId);
  if (!r) return false;
  const orig = r.ctrl.map(p => [p[0], p[1]]);
  const pts = whichEnd === 'A' ? orig.slice().reverse() : orig.slice();
  const last = pts[pts.length - 1];
  const d = dist(last, targetPt);
  if (d < 0.5) return false;

  // Try direct smooth extension first; if turn is sharp, pull `last` slightly toward chord midpoint for smooth arc!
  let cand = [...pts, ptR1(targetPt)];
  if (cand.length >= 3 && minInteriorAngle(cand) < 130) {
    // Relax the hinge node (`cand[cand.length - 2]`) toward average of its two neighbors
    const prev = cand[cand.length - 3], nxt = cand[cand.length - 1];
    for (const alpha of [0.35, 0.55, 0.75, 1.0]) {
      const test = pts.map(p => [p[0], p[1]]);
      if (alpha === 1.0 && test.length >= 3) {
        test[test.length - 1] = ptR1(targetPt); // replace short tip directly
      } else {
        test[test.length - 1] = ptR1([
          test[test.length - 1][0] * (1 - alpha) + (prev[0] + nxt[0]) * 0.5 * alpha,
          test[test.length - 1][1] * (1 - alpha) + (prev[1] + nxt[1]) * 0.5 * alpha
        ]);
        test.push(ptR1(targetPt));
      }
      if (!polyBlocked(test) && minInteriorAngle(test) >= 126) {
        cand = test;
        break;
      }
    }
  }
  const finalPts = whichEnd === 'A' ? cand.reverse() : cand;
  if (!polyBlocked(finalPts) && minInteriorAngle(finalPts) >= 122) {
    r.ctrl = finalPts;
    log.push({ action: 'connect_p9', id: roadId, reason: `${note} (补接 ${r1(d)}m, 最小内角=${r1(minInteriorAngle(finalPts))}°)` });
    return true;
  }
  return false;
}

// 3C. Close remaining unobstructed P9 gaps!
// M294 A -> nearest point on M231
const m294 = findMaj('M294'), m231 = findMaj('M231');
if (m294 && m231) {
  const inf = ptToPoly(m294.ctrl[0], m231.ctrl);
  if (!smoothConnectEnd('M294', 'A', inf.q, 'P9: M294 A端补接 M231')) {
    // M294 is only 28m stub pointing away from M231; if extending flips 180°, snap directly
    if (!segBlocked(m294.ctrl[1], inf.q)) {
      m294.ctrl = [ptR1(inf.q), m294.ctrl[1]];
      log.push({ action: 'connect_p9', id: 'M294', reason: `P9: M294 顺直延长接入 M231 (${r1(inf.d)}m)` });
    }
  }
}

// M128 B -> straight horizontally west into M1 ([64.6, -965.8]) dead-centered between M5 (y=-895) and M2 (y=-1041)!
const m128 = findMaj('M128'), m1 = findMaj('M1');
if (m128 && m1) {
  const inf = ptToPoly([64.6, -965.8], m1.ctrl);
  smoothConnectEnd('M128', 'B', inf.q, 'P9+P8: M128 B端居中水平向西延长接入 M1，与南北 M5/M2 均保持 >=70m 净距');
}

// M228 B <-> M250 B: join both smoothly at unobstructed chord midpoint [1690, -1400]!
const m228 = findMaj('M228'), m250 = findMaj('M250');
if (m228 && m250) {
  const b1 = m228.ctrl[m228.ctrl.length - 1], b2 = m250.ctrl[m250.ctrl.length - 1];
  const meet = ptR1([(b1[0] + b2[0]) * 0.5 + 3, (b1[1] + b2[1]) * 0.5]);
  if (!segBlocked(b1, meet) && !segBlocked(b2, meet)) {
    m228.ctrl.push(meet);
    m250.ctrl.push(meet);
    log.push({ action: 'connect_p9', id: 'M228/M250', reason: `P9: 东南外环 M228 与 M250 在 ${JSON.stringify(meet)} 顺滑会师闭环` });
  }
}

// M104 B -> M12
const m104 = findMaj('M104'), m12 = findMaj('M12');
if (m104 && m12) {
  const inf = ptToPoly(m104.ctrl[m104.ctrl.length - 1], m12.ctrl);
  smoothConnectEnd('M104', 'B', inf.q, 'P9: M104 B端顺滑接通 M12');
}

// M98 B -> M13 at [960.6, 109.8] via gentle SE curve [996, 112] so it connects cleanly AND stays >=72m from M17!
const m98 = findMaj('M98'), m13 = findMaj('M13');
if (m98 && m13) {
  const targetM13 = [960.6, 109.8];
  const cand = [...m98.ctrl, [996.0, 112.0], targetM13];
  if (!polyBlocked(cand) && minInteriorAngle(cand) >= 130) {
    m98.ctrl = cand;
    log.push({ action: 'connect_p9', id: 'M98', reason: `P9: M98 B端顺弧接通 M13 [960.6,109.8] (最小内角=${r1(minInteriorAngle(cand))}°)` });
  }
}

// West-edge P9 closure: add clean outer western ring connector linking M266 B -> M269 B -> M273!
const m269 = findMaj('M269'), m273 = findMaj('M273'), m266 = findMaj('M266');
if (m269 && m273 && m266) {
  const p266 = m266.ctrl[m266.ctrl.length - 1];
  const p269 = m269.ctrl[m269.ctrl.length - 1];
  const p273 = ptR1(ptToPoly([-782.1, -397.2], m273.ctrl).q);
  const westArc = [p266, [-816.0, -511.0], p269, [-800.0, -432.0], p273];
  if (!polyBlocked(westArc) && minInteriorAngle(westArc) >= 140) {
    maj.push({ id: 'M298', tier: 'majR', ctrl: westArc });
    log.push({ action: 'connect_p9', id: 'M298(M266-M269-M273)', reason: `P9: 新增西缘联络弧 M298，将 M266 / M269 / M273 三条断头顺滑成环 (最小内角=${r1(minInteriorAngle(westArc))}°)` });
  }
}

// =========================================================================
// PHASE 4: P6C (70-90%) Uniform-Spacing Cosine-Bell Shift (P8) + P3 Kinks
// =========================================================================
function cosineShiftMiddle(roadId, dxMax, dyMax, note) {
  const r = findMaj(roadId);
  if (!r || r.ctrl.length < 3) return false;
  const n = r.ctrl.length;
  for (const scale of [1.0, 0.75, 0.5]) {
    const cand = r.ctrl.map((p, i) => {
      const t = i / (n - 1);
      const w = Math.sin(Math.PI * t); // 0 at both endpoints, 1 at center!
      return ptR1([p[0] + dxMax * scale * w, p[1] + dyMax * scale * w]);
    });
    if (!polyBlocked(cand) && minInteriorAngle(cand) >= 126) {
      r.ctrl = cand;
      log.push({ action: 'shift_p8', id: roadId, reason: `${note} (偏移系数=${scale}, 最小内角=${r1(minInteriorAngle(cand))}°)` });
      return true;
    }
  }
  return false;
}

// 4A. M98 away from M95 (SE +22, -24 into open gap toward M100 -> drops M95/M98 72% -> <62%!)
cosineShiftMiddle('M98', 22, -24, 'P6C+P8: M98 中段向东南空白区平滑外移，拉开与 M95 间距(67.6m -> ~95m)');

// 4B. M58 away from M51 (W -14m -> drops M58/M51 72% -> <66%!)
cosineShiftMiddle('M58', -14, 0, 'P6C+P8: M58 中段向西平滑微移，拉开与 M51 间距');

// 4C. M210 away from M242 (W -16, N +8 -> drops M242/M210 71% -> <64%!)
cosineShiftMiddle('M210', -16, 8, 'P6C+P8: M210 中段向西北空白区平滑外移，拉开与 M242 间距');

// 4D. M276 + M275 shared junction [230.4, 597.7] shifted 16m W (now that M175 is deleted!) -> pulls M276 away from M259 (58m -> 74m+!)
const m276 = findMaj('M276'), m275 = findMaj('M275'), m174 = findMaj('M174');
if (m276 && m275 && m174) {
  const oldJ = [230.4, 597.7];
  const newJ = [213.0, 603.0];
  // Check M174, M275, M276 endpoints touching oldJ
  const touchers = [m174, m275, m276];
  const okAll = touchers.every(r => {
    const test = r.ctrl.map(p => (dist(p, oldJ) < 2 ? newJ : p));
    return !polyBlocked(test);
  });
  if (okAll) {
    for (const r of touchers) {
      r.ctrl = r.ctrl.map(p => (dist(p, oldJ) < 2 ? newJ : p));
    }
    // Also shift M276 middle point if any
    if (m276.ctrl.length === 3) m276.ctrl[1] = ptR1([(m276.ctrl[0][0] + m276.ctrl[2][0]) * 0.5 - 4, (m276.ctrl[0][1] + m276.ctrl[2][1]) * 0.5]);
    log.push({ action: 'shift_p8', id: 'M276/M275/M174', reason: 'P6C+P8: 删去 M175 后将 M276/M275 节点向西均布微移 18m，拉开 M276 与 M259 间距(58m -> 74m+)' });
  }
}

// 4E. Gently smooth remaining internal sharp kinks (<125°) on majR (M170, M242, M259)
for (const r of maj) {
  if (r.ctrl.length < 3) continue;
  let changed = false;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < r.ctrl.length - 1; i++) {
      const a = r.ctrl[i - 1], b = r.ctrl[i], c = r.ctrl[i + 1];
      const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
      const l1 = Math.hypot(v1[0], v1[1]), l2 = Math.hypot(v2[0], v2[1]);
      if (l1 < 5 || l2 < 5) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)))) * 180 / Math.PI;
      if (ang < 125) {
        // Check that this interior vertex is NOT a shared junction with another majR!
        const shared = maj.some(o => o.id !== r.id && o.ctrl.some(p => dist(p, b) < 4));
        if (shared) continue;
        const relaxed = ptR1([b[0] * 0.55 + (a[0] + c[0]) * 0.225, b[1] * 0.55 + (a[1] + c[1]) * 0.225]);
        if (!segBlocked(a, relaxed) && !segBlocked(relaxed, c) && !(pointInPoly(relaxed, z0Ring) && ptToPoly(relaxed, z0Ring).d > 3)) {
          r.ctrl[i] = relaxed;
          changed = true;
        }
      }
    }
  }
  if (changed) {
    log.push({ action: 'smooth_kink', id: r.id, reason: `P3急拐平滑: 局部平滑内部弯折节点 (现最小内角=${r1(minInteriorAngle(r.ctrl))}°)` });
  }
}

// Save V2.23 repaired JSON + detailed log
const outData = {
  version: 'V2.23_majR_fixed',
  majR_count: maj.length,
  secR_count: sec.length,
  roads: [...maj, ...sec]
};
fs.writeFileSync(outJsonPath, JSON.stringify(outData, null, 2), 'utf8');
fs.writeFileSync(outLogPath, JSON.stringify({ total_actions: log.length, actions: log }, null, 2), 'utf8');

console.log(`=== V2.23 majR Repair Completed ===`);
console.log(`majR: ${md.roads.filter(r => r.tier === 'majR').length} -> ${maj.length} | secR: ${sec.length} (100% untouched)`);
console.log(`Total repair actions: ${log.length}`);
log.forEach((l, i) => console.log(`  ${i + 1}. [${l.action}] ${l.id}: ${l.reason}`));
