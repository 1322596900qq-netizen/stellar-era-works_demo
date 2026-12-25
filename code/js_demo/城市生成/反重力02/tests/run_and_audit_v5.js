/**
 * @file tests/run_and_audit_v5.js
 * @description Runs TGBD-V5.x city generation on the locked Era-1 base, exports city JSON,
 *   and executes full dual-dimension (Macroscopic + Microscopic) automated topology & urban-rules audit
 *   using the EXACT same mathematical definitions as `01_measure_and_audit_baseline.js`.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const G = require(path.join(ROOT, 'src/geom.js'));
const { assembleCityV5 } = require(path.join(ROOT, 'src/city_assembler.js'));

const versionTag = process.argv[2] || 'v50';
const versionName = 'TGBD-' + versionTag.toUpperCase().replace(/^V(\d)(\d+)/, 'V$1.$2');

const era1Path = path.join(ROOT, 'baseline/v213/era1_medieval_stations_base.json');
const era1 = JSON.parse(fs.readFileSync(era1Path, 'utf8'));

const city = assembleCityV5(era1, { version: versionName, seed: 202605 });

// ------------------------------------------------------------------
// Full Quantitative Audit (apples-to-apples with V4.7.17 & V2.13!)
// ------------------------------------------------------------------
function polyLengthM(pts) {
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) s += G.dist(pts[i], pts[i + 1]);
  return s;
}

function toSegs(polylines) {
  const segs = [];
  for (let pi = 0; pi < polylines.length; pi++) {
    const pts = polylines[pi].pts || polylines[pi];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const len = G.dist(a, b);
      if (len < 0.5) continue;
      segs.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, len, pi, si: i, ux: (b.x - a.x) / len, uy: (b.y - a.y) / len });
    }
  }
  return segs;
}

function countComponents(polylines, snapTol) {
  const tol = snapTol || 28;
  const nodes = [];
  const adj = [];
  function getNode(x, y) {
    for (let i = 0; i < nodes.length; i++) {
      if (Math.hypot(nodes[i].x - x, nodes[i].y - y) < tol) return i;
    }
    nodes.push({ x, y });
    adj.push([]);
    return nodes.length - 1;
  }
  for (const pl of polylines) {
    const pts = pl.pts || pl;
    for (let i = 0; i < pts.length - 1; i++) {
      const u = getNode(pts[i].x, pts[i].y);
      const v = getNode(pts[i + 1].x, pts[i + 1].y);
      if (u !== v) { adj[u].push(v); adj[v].push(u); }
    }
  }
  // Also link T-junctions where a node falls within tol of another segment!
  const allSegs = toSegs(polylines);
  for (let i = 0; i < nodes.length; i++) {
    if (adj[i].length > 1) continue; // only need to check endpoints/deg-1 for T-snaps
    const nd = nodes[i];
    for (const s of allSegs) {
      if (G.pointToSegDist(nd.x, nd.y, s.ax, s.ay, s.bx, s.by) < tol) {
        const u = getNode(s.ax, s.ay);
        if (u !== i) { adj[i].push(u); adj[u].push(i); break; }
      }
    }
  }
  const vis = new Uint8Array(nodes.length);
  const sizes = [];
  for (let i = 0; i < nodes.length; i++) {
    if (vis[i] || adj[i].length === 0) continue;
    let cnt = 0;
    const q = [i]; vis[i] = 1;
    while (q.length) {
      const c = q.pop(); cnt++;
      for (const nb of adj[c]) if (!vis[nb]) { vis[nb] = 1; q.push(nb); }
    }
    sizes.push(cnt);
  }
  sizes.sort((a, b) => b - a);
  const totalNodes = sizes.reduce((a, b) => a + b, 0) || 1;
  return {
    components: sizes.length,
    isolatedIslands: Math.max(0, sizes.length - 1),
    largestPct: +((sizes[0] || 0) * 100 / totalNodes).toFixed(1),
  };
}

function countDeadEnds(targetPolys, allContextPolys, tol) {
  const snap = tol || 22;
  const ctxSegs = toSegs(allContextPolys);
  let deadEnds = 0;
  for (let pi = 0; pi < targetPolys.length; pi++) {
    const pts = targetPolys[pi].pts || targetPolys[pi];
    if (pts.length < 2) continue;
    for (const endIdx of [0, pts.length - 1]) {
      const ep = pts[endIdx];
      let hits = 0;
      for (const s of ctxSegs) {
        if (G.pointToSegDist(ep.x, ep.y, s.ax, s.ay, s.bx, s.by) < snap) {
          hits++;
          if (hits >= 2) break;
        }
      }
      if (hits < 2) deadEnds++;
    }
  }
  return deadEnds;
}

function countSharpBends(polylines, degThresh) {
  const cosLim = Math.cos((degThresh || 62) * Math.PI / 180);
  let cnt = 0;
  for (const pl of polylines) {
    const pts = pl.pts || pl;
    for (let i = 1; i < pts.length - 1; i++) {
      const v1x = pts[i].x - pts[i - 1].x, v1y = pts[i].y - pts[i - 1].y;
      const v2x = pts[i + 1].x - pts[i].x, v2y = pts[i + 1].y - pts[i].y;
      const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
      if (l1 < 5 || l2 < 5) continue;
      const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
      if (dot < cosLim) cnt++;
    }
  }
  return cnt;
}

function countParallelClosePairs(polylines, distThresh) {
  const segs = toSegs(polylines);
  let pairs = 0;
  for (let i = 0; i < segs.length; i++) {
    const a = segs[i];
    if (a.len < 12) continue;
    const amx = (a.ax + a.bx) * 0.5, amy = (a.ay + a.by) * 0.5;
    for (let j = i + 1; j < segs.length; j++) {
      const b = segs[j];
      if (b.len < 12) continue;
      if (a.pi === b.pi && Math.abs(a.si - b.si) <= 2) continue;
      // Skip segments sharing a junction node!
      if (Math.hypot(a.ax - b.ax, a.ay - b.ay) < 28 || Math.hypot(a.ax - b.bx, a.ay - b.by) < 28 ||
          Math.hypot(a.bx - b.ax, a.by - b.ay) < 28 || Math.hypot(a.bx - b.bx, a.by - b.by) < 28) continue;
      const align = Math.abs(a.ux * b.ux + a.uy * b.uy);
      if (align < 0.88) continue;
      const bmx = (b.ax + b.bx) * 0.5, bmy = (b.ay + b.by) * 0.5;
      if (Math.hypot(amx - bmx, amy - bmy) > (a.len + b.len) * 0.6 + distThresh) continue;
      const d = Math.min(
        G.pointToSegDist(amx, amy, b.ax, b.ay, b.bx, b.by),
        G.pointToSegDist(bmx, bmy, a.ax, a.ay, a.bx, a.by)
      );
      if (d < distThresh && d > 2.0) pairs++;
    }
  }
  return pairs;
}

function auditRailCrossings(polylines, railSegs) {
  let total = 0, obliqueUnder55 = 0;
  const sinLim = Math.sin(55 * Math.PI / 180);
  const segs = toSegs(polylines);
  for (const s of segs) {
    for (const r of railSegs) {
      const hit = G.segIntersect({ x: s.ax, y: s.ay }, { x: s.bx, y: s.by }, { x: r.ax, y: r.ay }, { x: r.bx, y: r.by });
      if (hit) {
        total++;
        const cross = Math.abs(s.ux * r.uy - s.uy * r.ux);
        if (cross < sinLim) obliqueUnder55++;
      }
    }
  }
  return { total, obliqueUnder55 };
}

const railSegs = toSegs(city.railways);
const majSegs = toSegs(city.majR);
const allRoadPolys = city.majR.concat(city.secR).concat(city.artR);

const majKm = +(city.majR.reduce((s, p) => s + polyLengthM(p.pts), 0) / 1000).toFixed(2);
const secKm = +(city.secR.reduce((s, p) => s + polyLengthM(p.pts), 0) / 1000).toFixed(2);
const artKm = +(city.artR.reduce((s, p) => s + polyLengthM(p.pts), 0) / 1000).toFixed(2);

const majComp = countComponents(city.majR, 28);
const allComp = countComponents(allRoadPolys, 28);
const majDead = countDeadEnds(city.majR, city.majR, 24);
const secDead = countDeadEnds(city.secR, city.majR.concat(city.secR), 24);
const majCross = auditRailCrossings(city.majR, railSegs);
const secCross = auditRailCrossings(city.secR, railSegs);
const artCross = auditRailCrossings(city.artR, railSegs);
const sharpMaj = countSharpBends(city.majR, 62);
const sharpSec = countSharpBends(city.secR, 62);
const parCloseMaj = countParallelClosePairs(city.majR, 55);

// Industrial Town Arterial Accessibility!
const indAccess = city.anchors.industrialTowns.map(ind => {
  let minD = Infinity;
  for (const s of majSegs) {
    const d = G.pointToSegDist(ind.x, ind.y, s.ax, s.ay, s.bx, s.by);
    if (d < minD) minD = d;
  }
  return { type: ind.type, name: ind.name, distToMajM: +minD.toFixed(1), connected: minD <= 95 };
});

// Building & Urban Rules Audit
const bldgs = city.buildings;
const areas = bldgs.map(b => Math.abs(G.polyAreaSigned(b.poly))).sort((a, b) => a - b);
const heights = bldgs.map(b => b.h || 0).sort((a, b) => a - b);
const pct = (arr, q) => arr.length ? +arr[Math.min(arr.length - 1, Math.floor(arr.length * q))].toFixed(1) : 0;

const zoneCounts = {};
const zoneAvgH = {};
for (const b of bldgs) {
  zoneCounts[b.zone] = (zoneCounts[b.zone] || 0) + 1;
  zoneAvgH[b.zone] = (zoneAvgH[b.zone] || 0) + b.h;
}
for (const k of Object.keys(zoneAvgH)) {
  zoneAvgH[k] = +(zoneAvgH[k] / zoneCounts[k]).toFixed(1);
}

// Verify 0 water/rail/building overlaps!
const HALF = era1.half;
const TERR = era1.terr;
const TN = TERR.length;
function sampleTerr(x, y) {
  const gx = ((x + HALF) / (2 * HALF)) * (TN - 1);
  const gy = ((y + HALF) / (2 * HALF)) * (TN - 1);
  if (gx < 0 || gy < 0 || gx > TN - 1 || gy > TN - 1) return -0.1;
  const x0 = Math.floor(gx), y0 = Math.floor(gy);
  const x1 = Math.min(TN - 1, x0 + 1), y1 = Math.min(TN - 1, y0 + 1);
  const fx = gx - x0, fy = gy - y0;
  return (TERR[y0][x0] * (1 - fx) + TERR[y0][x1] * fx) * (1 - fy) + (TERR[y1][x0] * (1 - fx) + TERR[y1][x1] * fx) * fy;
}

let waterOverlap = 0, railBldgOverlap = 0, bldgOverlaps = 0, noFrontage = 0;
const bGrid = new Map();
for (let i = 0; i < bldgs.length; i++) {
  const b = bldgs[i];
  if (!b.hasRoadFrontage) noFrontage++;
  if (sampleTerr(b.cx, b.cy) < 0.01) waterOverlap++;
  for (const r of railSegs) {
    if (G.pointToSegDist(b.cx, b.cy, r.ax, r.ay, r.bx, r.by) < 15) { railBldgOverlap++; break; }
  }
  const gx = Math.floor(b.cx / 60), gy = Math.floor(b.cy / 60);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const list = bGrid.get(`${gx + dx}_${gy + dy}`);
      if (!list) continue;
      for (const j of list) {
        const o = bldgs[j];
        if (Math.hypot(b.cx - o.cx, b.cy - o.cy) < (Math.max(b.w, b.d) + Math.max(o.w, o.d)) * 0.72) {
          if (G.convexPolysOverlap(b.poly, o.poly, -0.2)) bldgOverlaps++;
        }
      }
    }
  }
  const k = `${gx}_${gy}`;
  if (!bGrid.has(k)) bGrid.set(k, []);
  bGrid.get(k).push(i);
}

const audit = {
  version: versionName,
  timingMs: city.meta.timingMs,
  roads: {
    zeroHighways: city.hwCorridors.length === 0,
    majCount: city.majR.length, majKm,
    secCount: city.secR.length, secKm,
    artCount: city.artR.length, artKm,
    majBackboneComponents: majComp.components,
    majDisconnectedIslands: majComp.isolatedIslands,
    totalComponents: allComp.components,
    isolatedIslands: allComp.isolatedIslands,
    largestCompPct: allComp.largestPct,
    majDeadEnds: majDead,
    secDeadEnds: secDead,
    secDeadEndPct: +(secDead * 100 / Math.max(1, city.secR.length * 2)).toFixed(1),
    sharpBendsMaj: sharpMaj,
    sharpBendsSec: sharpSec,
    parallelCloseMajUnder55m: parCloseMaj,
    railCrossings: {
      maj: majCross.total,
      obliqueMajUnder55deg: majCross.obliqueUnder55,
      sec: secCross.total,
      art: artCross.total,
    },
    bridgesPlanned: city.bridges.length,
  },
  industrialAccess: {
    allConnectedPct: +(indAccess.filter(x => x.connected).length * 100 / Math.max(1, indAccess.length)).toFixed(1),
    towns: indAccess,
  },
  buildings: {
    totalModernBuildings: bldgs.length,
    lockedMedievalBuildings: era1.medB.length,
    zoneCounts,
    zoneAvgHeightM: zoneAvgH,
    areaM2_P10_P50_P90_Max: `${pct(areas, 0.1)} / ${pct(areas, 0.5)} / ${pct(areas, 0.9)} / ${pct(areas, 1.0)}`,
    heightM_P10_P50_P90_Max: `${pct(heights, 0.1)} / ${pct(heights, 0.5)} / ${pct(heights, 0.9)} / ${pct(heights, 1.0)}`,
    waterOverlap,
    railBldgOverlap,
    bldgOverlaps,
    roadFrontagePct: +((bldgs.length - noFrontage) * 100 / Math.max(1, bldgs.length)).toFixed(1),
  },
  civicSuperblocks: city.subStats,
};

city.audit = audit;
const outCityPath = path.join(ROOT, 'renders', `city_${versionTag}.json`);
const outAuditPath = path.join(ROOT, 'tests', `audit_${versionTag}.json`);
fs.writeFileSync(outCityPath, JSON.stringify(city));
fs.writeFileSync(outAuditPath, JSON.stringify(audit, null, 2));

console.log(`=== ${versionName} GENERATION & AUDIT COMPLETE (${city.meta.timingMs.total}ms) ===`);
console.log(JSON.stringify(audit, null, 2));
