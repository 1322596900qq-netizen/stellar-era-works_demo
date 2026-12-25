'use strict';
const fs = require('fs');
const path = require('path');

const base = 'v5_clean_src/Gemini06_CrossEra_Exp/src';
const outDir = 'output/road_audit_suite';
global.window = global;

for (const f of [
  'vendor_g02/shims.js', 'vendor_g02/noise.js', 'vendor_g02/poly_clip.js', 'vendor_g02/spatial_hash.js',
  'vendor_g02/bay_terrain_field.js', 'vendor_g02/terrain_manager.js', 'vendor_g02/tensor.js',
  'vendor_g02/tensor_field.js',  'vendor_g02/road_graph.js',
  'medieval/geometry.js', 'medieval/town_generator.js',
   'cross_era/industrial_campuses.js', 'cross_era/highway_ring_planner.js',
  'cross_era/corridor_skeleton_v5.js'
]) {
  require(path.resolve(base, f));
}
require(path.resolve(outDir, 'streamlines_fixed.js'));
require(path.resolve(outDir, 'frontier_capture_fixed.js'));
require(path.resolve(outDir, 'modern_buildings_v654.js'));
require(path.resolve(base, 'cross_era/cross_era_sim.js'));

const era1 = JSON.parse(fs.readFileSync(path.join(outDir, 'era1_medieval_stations_base.json'), 'utf8'));
const v650 = JSON.parse(fs.readFileSync(path.join(outDir, 'v650_bridged_rail_tensor.json'), 'utf8'));

const HALF = era1.half;
const TERR = era1.terr;
const TERR_N = TERR.length;
const TARGET_WAVE_T = 1.0;
const OUTER_MAJ_MAX_R = HALF - 30;

function sampleTerrain(x, y) {
  const gx = ((x + HALF) / (2 * HALF)) * (TERR_N - 1);
  const gy = ((y + HALF) / (2 * HALF)) * (TERR_N - 1);
  const ix = Math.max(0, Math.min(TERR_N - 1, Math.round(gx)));
  const iy = Math.max(0, Math.min(TERR_N - 1, Math.round(gy)));
  return TERR[iy][ix];
}

// Parse 4 railways from Era 1 V1.1 base
const railLines = (Array.isArray(era1.railways) ? era1.railways : Object.values(era1.railways || {}))
  .map(r => (r.pts || r).map(p => ({ x: Array.isArray(p) ? p[0] : p.x, y: Array.isArray(p) ? p[1] : p.y })))
  .filter(pts => pts.length >= 2);

const railSegs = [];
for (let ri = 0; ri < railLines.length; ri++) {
  const pts = railLines[ri];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    railSegs.push({
      ri, ax: a.x, ay: a.y, bx: b.x, by: b.y,
      tx: dx / len, ty: dy / len, len,
      minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x),
      minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y),
    });
  }
}

const stations = Object.values(era1.stations || {}).filter(s => s && s.rect);

// Build Medieval Old Town outer radial envelope (72 angular sectors, purely algorithmic from Era 1 V1.1 medB + medRTyped)
const SECTORS = 72;
const medMaxR = new Float64Array(SECTORS).fill(0);
function registerMedPt(x, y) {
  const r = Math.hypot(x, y);
  let a = Math.atan2(y, x);
  if (a < 0) a += 2 * Math.PI;
  const idx = Math.floor((a / (2 * Math.PI)) * SECTORS) % SECTORS;
  if (r > medMaxR[idx]) medMaxR[idx] = r;
}
for (const poly of (era1.medB || [])) {
  for (const pt of poly) registerMedPt(pt[0], pt[1]);
}
for (const r of (era1.medRTyped || [])) {
  for (const pt of (r.pts || [])) registerMedPt(pt[0], pt[1]);
}
// Smooth medMaxR slightly across neighbors
const medEnvR = new Float64Array(SECTORS);
for (let i = 0; i < SECTORS; i++) {
  const prev = medMaxR[(i - 1 + SECTORS) % SECTORS];
  const cur = medMaxR[i];
  const next = medMaxR[(i + 1) % SECTORS];
  medEnvR[i] = Math.max(cur, 0.25 * prev + 0.5 * cur + 0.25 * next);
}

// Compute nearest railway intersection radius along each angular sector ray from (0,0)
function raySegHitDist(cosA, sinA, ax, ay, bx, by) {
  const sx = bx - ax, sy = by - ay;
  const denom = cosA * sy - sinA * sx;
  if (Math.abs(denom) < 1e-9) return Infinity;
  const t = (ax * sy - ay * sx) / denom;
  const u = (ax * sinA - ay * cosA) / denom;
  if (t > 50 && u >= 0 && u <= 1) return t;
  return Infinity;
}

const railEnvR = new Float64Array(SECTORS).fill(Infinity);
for (let i = 0; i < SECTORS; i++) {
  const ang = ((i + 0.5) / SECTORS) * 2 * Math.PI;
  const c = Math.cos(ang), s = Math.sin(ang);
  let best = Infinity;
  for (let k = 0; k < railSegs.length; k++) {
    const seg = railSegs[k];
    const d = raySegHitDist(c, s, seg.ax, seg.ay, seg.bx, seg.by);
    if (d < best) best = d;
  }
  railEnvR[i] = best;
}

// Algorithmic Layer-1 Inner Collar radius per sector:
// - If enclosed by a railway within 1220m radially (West, South, SE, East): fill up to inner bank of the railway (railEnvR - 22m)
// - On open non-rail sides (North, NE, NW): tight collar = medEnvR + 175m (capped so it never shoots far out)
const layer1EnvR = new Float64Array(SECTORS);
for (let i = 0; i < SECTORS; i++) {
  const openCap = medEnvR[i] + 175;
  if (railEnvR[i] < 1220) {
    layer1EnvR[i] = Math.max(medEnvR[i] + 40, Math.min(railEnvR[i] - 20, medEnvR[i] + 380));
  } else {
    layer1EnvR[i] = openCap;
  }
}
// Smooth layer1EnvR once (preserving hard rail cap)
const layer1SmoothR = new Float64Array(SECTORS);
for (let i = 0; i < SECTORS; i++) {
  const sm = 0.25 * layer1EnvR[(i - 1 + SECTORS) % SECTORS] + 0.5 * layer1EnvR[i] + 0.25 * layer1EnvR[(i + 1) % SECTORS];
  layer1SmoothR[i] = railEnvR[i] < 1220 ? Math.min(sm, railEnvR[i] - 18) : sm;
}

function layer1RadiusAtAngle(ang) {
  if (ang < 0) ang += 2 * Math.PI;
  const f = (ang / (2 * Math.PI)) * SECTORS;
  const i0 = Math.floor(f) % SECTORS;
  const i1 = (i0 + 1) % SECTORS;
  const t = f - Math.floor(f);
  return layer1SmoothR[i0] * (1 - t) + layer1SmoothR[i1] * t;
}

function inLayer1Zone(x, y, pad = 0) {
  const lim = HALF - 60 + pad;
  return Math.abs(x) <= lim && Math.abs(y) <= lim;
}

const layer1BoundaryPoly = [];
for (let i = 0; i < SECTORS; i++) {
  const ang = ((i + 0.5) / SECTORS) * 2 * Math.PI;
  const r = layer1SmoothR[i];
  layer1BoundaryPoly.push([+(Math.cos(ang) * r).toFixed(1), +(Math.sin(ang) * r).toFixed(1)]);
}

function pointToSegDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 > 1e-9 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function pointInPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi + 1e-12) + xi)) inside = !inside;
  }
  return inside;
}

function insideStation(x, y, pad = 12) {
  for (const st of stations) {
    const rect = st.rect;
    if (pointInPoly(x, y, rect)) return true;
    for (let i = 0; i < rect.length; i++) {
      const a = rect[i], b = rect[(i + 1) % rect.length];
      if (pointToSegDist(x, y, a[0], a[1], b[0], b[1]) < pad) return true;
    }
  }
  return false;
}

function nearestRailInfo(x, y) {
  let bestD = Infinity, bestSeg = null;
  for (let i = 0; i < railSegs.length; i++) {
    const s = railSegs[i];
    if (x < s.minX - bestD || x > s.maxX + bestD || y < s.minY - bestD || y > s.maxY + bestD) continue;
    const d = pointToSegDist(x, y, s.ax, s.ay, s.bx, s.by);
    if (d < bestD) { bestD = d; bestSeg = s; }
  }
  return { d: bestD, seg: bestSeg };
}

function segIntersect(a1, a2, b1, b2) {
  const rX = a2.x - a1.x, rY = a2.y - a1.y;
  const sX = b2.x - b1.x, sY = b2.y - b1.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-9) return false;
  const qpX = b1.x - a1.x, qpY = b1.y - a1.y;
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

function isBlockedByRail(x, y, pad = 19) {
  if (insideStation(x, y, 10)) return true;
  return nearestRailInfo(x, y).d < pad;
}

function segCrossesRail(p1, p2, pad = 17) {
  if (isBlockedByRail((p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5, pad)) return true;
  const minX = Math.min(p1.x, p2.x) - pad, maxX = Math.max(p1.x, p2.x) + pad;
  const minY = Math.min(p1.y, p2.y) - pad, maxY = Math.max(p1.y, p2.y) + pad;
  for (let i = 0; i < railSegs.length; i++) {
    const s = railSegs[i];
    if (maxX < s.minX || minX > s.maxX || maxY < s.minY || minY > s.maxY) continue;
    if (segIntersect(p1, p2, { x: s.ax, y: s.ay }, { x: s.bx, y: s.by })) return true;
  }
  return false;
}

function resampleLine(pts, step = 15) {
  if (!pts || pts.length < 2) return pts || [];
  const out = [{ x: pts[0].x, y: pts[0].y }];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1].x, ay = pts[i - 1].y, bx = pts[i].x, by = pts[i].y;
    const segL = Math.hypot(bx - ax, by - ay);
    if (segL < 1e-6) continue;
    let d = step - acc;
    while (d <= segL) {
      const t = d / segL;
      out.push({ x: ax + t * (bx - ax), y: ay + t * (by - ay) });
      d += step;
    }
    acc = segL - (d - step);
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last.x - out[out.length - 1].x, last.y - out[out.length - 1].y) > 2) {
    out.push({ x: last.x, y: last.y });
  }
  return out;
}

function polyLenXY(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) {
    const ax = Array.isArray(pts[i - 1]) ? pts[i - 1][0] : pts[i - 1].x;
    const ay = Array.isArray(pts[i - 1]) ? pts[i - 1][1] : pts[i - 1].y;
    const bx = Array.isArray(pts[i]) ? pts[i][0] : pts[i].x;
    const by = Array.isArray(pts[i]) ? pts[i][1] : pts[i].y;
    L += Math.hypot(bx - ax, by - ay);
  }
  return L;
}

// Only build inner-bank rail frontage roads INSIDE Layer 1 + bridges crossing out of Layer 1
function buildLayer1FrontagesAndBridges(isInsideMed) {
  const frontages = [];
  const OFFSET = 28;
  for (let ri = 0; ri < railLines.length; ri++) {
    const dens = resampleLine(railLines[ri], 16);
    for (const side of [-1, 1]) {
      let cur = [];
      const flush = () => {
        if (cur.length >= 3 && polyLenXY(cur) >= 60) frontages.push(cur);
        cur = [];
      };
      for (let i = 0; i < dens.length; i++) {
        const prev = dens[Math.max(0, i - 1)];
        const next = dens[Math.min(dens.length - 1, i + 1)];
        const dx = next.x - prev.x, dy = next.y - prev.y;
        const l = Math.hypot(dx, dy) || 1;
        const nx = -dy / l, ny = dx / l;
        const px = dens[i].x + side * OFFSET * nx;
        const py = dens[i].y + side * OFFSET * ny;
        const h = sampleTerrain(px, py);
        const nearOtherRail = nearestRailInfo(px, py).d < 21;
        // STRICTLY only inside Layer-1 inner collar!
        let angF = Math.atan2(py, px); if (angF < 0) angF += 2 * Math.PI;
        const secF = Math.floor((angF / (2 * Math.PI)) * SECTORS) % SECTORS;
        const inRailInnerBank = railEnvR[secF] < 1220 && Math.hypot(px, py) <= railEnvR[secF] - 12;
        if (!inLayer1Zone(px, py, 0) || h < 0.02 || h > 0.45 || isInsideMed(px, py, 16) || insideStation(px, py, 14) || nearOtherRail) {
          flush();
          continue;
        }
        cur.push({ x: px, y: py, birthT: 0.02, state: 'built' });
      }
      flush();
    }
  }

  // Only bridges touching the Layer-1 collar boundary (for outward majR corridors)
  const waveBridges = [];
  const bridgeSeeds = [];
  for (const br of (v650.ortho_bridges_all_4_rails || [])) {
    if (!br || !br.p1 || !br.p2) continue;
    const p0 = { x: br.p1[0], y: br.p1[1] };
    const p1 = { x: br.p2[0], y: br.p2[1] };
    if (!inLayer1Zone(p0.x, p0.y, 0) && !inLayer1Zone(p1.x, p1.y, 0)) continue;
    waveBridges.push([[+p0.x.toFixed(1), +p0.y.toFixed(1)], [+p1.x.toFixed(1), +p1.y.toFixed(1)]]);
    const dx = p1.x - p0.x, dy = p1.y - p0.y;
    const L = Math.hypot(dx, dy) || 1;
    for (const [end, dir] of [[p0, -1], [p1, 1]]) {
      const sx = end.x + dir * 28 * (dx / L);
      const sy = end.y + dir * 28 * (dy / L);
      const h = sampleTerrain(sx, sy);
      if (h >= 0.02 && h <= 0.44 && !isInsideMed(sx, sy, 20) && !isBlockedByRail(sx, sy, 22)) {
        bridgeSeeds.push({ x: sx, y: sy });
      }
    }
  }
  return { frontages, waveBridges, bridgeSeeds };
}

// ============================================================================
// RUN NATIVE CrossEraSimulation + IndustrialCampusGenerator FOR LAYER 1
// ============================================================================
const sim = new global.CrossEraSimulation({
  seed: 2026,
  terrainArchetype: 'inland_hills',
  industrialTriggerPct: 68,
});
sim.init({ seed: 2026, terrainArchetype: 'inland_hills', industrialTriggerPct: 68 });

// Localized Gaussian rail tensor band (d <= 165m)
const origSample = sim.tensorField.sample.bind(sim.tensorField);
sim.tensorField.sample = function(x, y) {
  const baseT = origSample(x, y);
  if (this.isMedieval || !baseT) return baseT;
  const info = nearestRailInfo(x, y);
  if (!info.seg || info.d > 165) return baseT;
  const u = Math.max(0, (info.d - 20) / 145);
  const w = 0.88 * Math.exp(-3.0 * u * u) * (1 - u);
  if (w < 0.01) return baseT;
  const ang = Math.atan2(info.seg.ty, info.seg.tx);
  const rC = Math.cos(2 * ang), rS = Math.sin(2 * ang);
  if (typeof baseT.m0 === 'number' && typeof baseT.m1 === 'number') {
    const mag = Math.hypot(baseT.m0, baseT.m1) || 1;
    const bC = baseT.m0 / mag, bS = baseT.m1 / mag;
    const nC = bC * (1 - w) + rC * w;
    const nS = bS * (1 - w) + rS * w;
    const nMag = Math.hypot(nC, nS) || 1;
    return new global.Tensor(mag, (nC / nMag) * mag, (nS / nMag) * mag);
  }
  return baseT;
};

let hooked = false;
let waveBridges = [];
let builtFrontages = [];
let frontageCount = 0;

for (let step = 0; step < 500; step++) {
  sim.step(1);
  if (sim.industrialized && !hooked) {
    hooked = true;
    const st = sim.streamlines;
    if (st._hCfgs && st._hCfgs.minor) {
      st._hCfgs.minor.dSep = Math.max(st._hCfgs.minor.dSep || 44, 52);
      st._hCfgs.minor.dTest = st._hCfgs.minor.dSep * 0.56;
    }
    st.v5Skeleton = {
      isRoadBlockedByCorridor: (x, y, tier) => isBlockedByRail(x, y, 19),
      segmentCrossesCorridor: (p1, p2, tier) => segCrossesRail(p1, p2, 17),
      clipNonPortalRoadList: (roads) => roads,
    };

    const isMed = (x, y, m) => sim.isInsideMedievalCore(x, y, m);
    const built = buildLayer1FrontagesAndBridges(isMed);
    waveBridges = built.waveBridges;
    builtFrontages = built.frontages.map(pts => pts.map(p => [+p.x.toFixed(1), +p.y.toFixed(1)]));
    frontageCount = built.frontages.length;

    for (const raw of waveBridges) {
      const pts = resampleLine(raw.map(p => ({ x: p[0], y: p[1] })), 14)
        .map(p => ({ x: p.x, y: p.y, birthT: 0.01, state: 'built' }));
      const sid = st.nextStreamId++;
      st.majorRoads.push({ id: sid, tier: 'major', pts, isLockedBridge: true });
      for (const p of pts) {
        if (st._hAllGrid) st._hAllGrid.addPoint(p.x, p.y, sid);
      }
    }
    for (const pts of built.frontages) {
      const sid = st.nextStreamId++;
      st.arterialRoads.push({ id: sid, tier: 'arterial', pts, isRailFrontage: true });
      for (const p of pts) {
        if (st._hAllGrid) st._hAllGrid.addPoint(p.x, p.y, sid);
        if (st._hArtGrid) st._hArtGrid.addPoint(p.x, p.y, sid);
      }
    }
    // Bridge-head outward relays ONLY for leading majR
    for (const s of built.bridgeSeeds) {
      st._spawnHorizonStream(s.x, s.y, true, 'major', true, 0.14);
    }
  }
  if (sim.industrialized && sim.modernWaveT >= TARGET_WAVE_T) break;
}

if (sim.campusGen) {
  sim.campusGen.syncActiveCampuses({
    modernWaveT: sim.modernWaveT,
    streamlines: sim.streamlines,
    bayField: sim.bayField,
    isFinalPass: true,
  });
}

const st = sim.streamlines;
const isInsideMed = (x, y, m = 10) => sim.isInsideMedievalCore(x, y, m);

// Clip roads:
// - majR: allowed inside Layer 1 AND leading corridors outside Layer 1 up to OUTER_MAJ_MAX_R
// - secR & artR: STRICTLY INSIDE Layer-1 Inner Collar ONLY!
function clipRoadList(roadList, blockMed, medPad, allowOutsideLayer1, allowBridge) {
  const out = [];
  for (const r of roadList) {
    const pts = (r.pts || []).map(p => [+p.x.toFixed(1), +p.y.toFixed(1)]);
    if (pts.length < 2) continue;
    if (allowBridge && r.isLockedBridge) {
      out.push(pts);
      continue;
    }
    let cur = [];
    const flush = () => { if (cur.length >= 2 && polyLenXY(cur) >= 18) out.push(cur); cur = []; };
    for (let i = 0; i < pts.length; i++) {
      const p = { x: pts[i][0], y: pts[i][1] };
      if (!allowOutsideLayer1 && !r.isRailFrontage && !inLayer1Zone(p.x, p.y, 8)) { flush(); continue; }
      if (allowOutsideLayer1 && (Math.abs(p.x) > OUTER_MAJ_MAX_R || Math.abs(p.y) > OUTER_MAJ_MAX_R)) { flush(); continue; }
      if (nearestRailInfo(p.x, p.y).d < 14 || insideStation(p.x, p.y, 9)) { flush(); continue; }
      if (blockMed && isInsideMed(p.x, p.y, medPad)) { flush(); continue; }
      if (cur.length > 0) {
        const prev = { x: cur[cur.length - 1][0], y: cur[cur.length - 1][1] };
        const mx = (prev.x + p.x) * 0.5, my = (prev.y + p.y) * 0.5;
        if (segCrossesRail(prev, p, 12) || (blockMed && isInsideMed(mx, my, medPad))) {
          flush();
          cur = [pts[i]];
          continue;
        }
      }
      cur.push(pts[i]);
    }
    flush();
  }
  return out;
}

const rawMaj = clipRoadList(st.majorRoads || [], true, 2, true, true);
const rawSec = clipRoadList(st.arterialRoads || [], true, 12, true, false);
const rawArt = clipRoadList(st.minorRoads || [], true, 6, true, false);

const medAnchorRoads = [
  ...(era1.medRTyped || []).filter(r => r.tier === 'major' || r.tier === 'arterial').map(r => r.pts),
  ...waveBridges,
];

function filterConnected(anchors, cands, tol = 34) {
  const CELL = tol * 2;
  const all = anchors.concat(cands);
  const nA = anchors.length;
  const g = new Map();
  for (let ri = 0; ri < all.length; ri++) {
    const pts = all[ri];
    for (let i = 0; i < pts.length; i++) {
      const x = pts[i][0], y = pts[i][1];
      const k = `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
      if (!g.has(k)) g.set(k, []);
      g.get(k).push({ id: ri, x, y });
    }
  }
  const adj = Array.from({ length: all.length }, () => new Set());
  for (let ri = nA; ri < all.length; ri++) {
    const pts = all[ri];
    for (let i = 0; i < pts.length; i++) {
      const x = pts[i][0], y = pts[i][1];
      const gx = Math.floor(x / CELL), gy = Math.floor(y / CELL);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const b = g.get(`${gx + dx},${gy + dy}`);
          if (!b) continue;
          for (const it of b) {
            if (it.id === ri) continue;
            if (Math.hypot(it.x - x, it.y - y) <= tol) {
              adj[ri].add(it.id);
              adj[it.id].add(ri);
            }
          }
        }
      }
    }
  }
  const vis = new Uint8Array(all.length);
  const q = [];
  for (let i = 0; i < nA; i++) { vis[i] = 1; q.push(i); }
  while (q.length > 0) {
    const u = q.shift();
    for (const v of adj[u]) {
      if (!vis[v]) { vis[v] = 1; q.push(v); }
    }
  }
  const kept = [];
  for (let i = 0; i < cands.length; i++) {
    if (vis[nA + i]) kept.push(cands[i]);
  }
  return kept;
}


const { cleanMajRPlanarGraph } = require(path.resolve(outDir, 'planar_majr_cleanup.js'));
const medAllMajorArt = (era1.medRTyped || []).filter(r => r.tier === 'major' || r.tier === 'arterial').map(r => r.pts);
const planarMaj = cleanMajRPlanarGraph(rawMaj, {
  medRoads: medAllMajorArt,
  frontageRoads: builtFrontages,
  secRoads: rawSec,
  waveBridges,
  stations,
  nearestRailInfo,
  inLayer1Zone,
  segCrossesRail,
  insideStation,
  isInsideMed,
});
const cleanMaj = filterConnected(medAnchorRoads, planarMaj, 36);
const cleanSec = filterConnected(medAnchorRoads.concat(cleanMaj), rawSec, 30);
const cleanArt = filterConnected(medAnchorRoads.concat(cleanMaj, cleanSec), rawArt, 26);

// Algorithmic railway-clearance shift for any active industrial campus overlapping a railway track!
function shiftCampusOffRails(c) {
  const samplePts = [{ x: c.cx, y: c.cy }];
  for (const p of (c.parcels || [])) {
    const poly = p.poly || [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      samplePts.push(a);
      samplePts.push({ x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 });
    }
  }
  let minD = Infinity, bestSeg = null;
  for (const pt of samplePts) {
    const info = nearestRailInfo(pt.x, pt.y);
    if (info.d < minD) { minD = info.d; bestSeg = info.seg; }
  }
  if (minD >= 42 || !bestSeg) return { dx: 0, dy: 0 };
  const nx = -bestSeg.ty, ny = bestSeg.tx;
  let bestShift = { dx: 0, dy: 0, score: -1e9 };
  for (const side of [1, -1]) {
    for (const dist of [100, 140, 180, 220, 260, 300]) {
      const dx = side * nx * dist, dy = side * ny * dist;
      let ok = true, minRailD = Infinity;
      for (const pt of samplePts) {
        const x2 = pt.x + dx, y2 = pt.y + dy;
        const h = sampleTerrain(x2, y2);
        if (h < 0.02 || h > 0.72) { ok = false; break; }
        const rd = nearestRailInfo(x2, y2).d;
        if (rd < minRailD) minRailD = rd;
      }
      if (ok && minRailD >= 36) {
        const sc = -dist + Math.min(minRailD, 90) * 0.5;
        if (sc > bestShift.score) bestShift = { dx, dy, score: sc };
      }
    }
  }
  return { dx: bestShift.dx, dy: bestShift.dy };
}

const visCampuses = sim.getVisibleCampuses();
const activeCampusesExport = visCampuses.map(c => {
  const sh = shiftCampusOffRails(c);
  const trPt = (pt) => [+(pt.x + sh.dx).toFixed(1), +(pt.y + sh.dy).toFixed(1)];
  return {
    id: c.id, type: c.type, name: c.name, subtitle: c.subtitle,
    cx: +(c.cx + sh.dx).toFixed(1), cy: +(c.cy + sh.dy).toFixed(1),
    railShiftM: +Math.hypot(sh.dx, sh.dy).toFixed(1),
    roadConnections: c.roadConnections,
    parcels: (c.parcels || []).map(p => ({ role: p.role, poly: (p.poly || []).map(trPt) })),
    cropFields: (c.cropFields || []).map(cf => ({
      tone: cf.tone || 0,
      poly: (cf.poly || []).map(trPt),
      furrows: (cf.furrows || []).map(seg => [trPt(seg[0]), trPt(seg[1])]),
    })),
    greenhouses: (c.greenhouses || []).map(gh => ({
      poly: (gh.poly || []).map(trPt),
      mullions: (gh.mullions || []).map(seg => [trPt(seg[0]), trPt(seg[1])]),
    })),
    buildings: (c.buildings || []).map(b => ({
      kind: b.kind, zoneType: b.zoneType || c.type, shade: b.shade || 0.5,
      poly: (b.poly || []).map(trPt),
      roofLines: (b.roofLines || []).map(seg => [trPt(seg[0]), trPt(seg[1])]),
    })),
    silos: (c.silos || []).map(s => ({ x: +(s.x + sh.dx).toFixed(1), y: +(s.y + sh.dy).toFixed(1), r: +s.r.toFixed(1) })),
    quarries: (c.quarries || []).map(q => ({
      tiers: (q.tiers || []).map(ring => (ring || []).map(trPt)),
    })),
    yards: (c.yards || []).map(y => ({
      kind: y.kind || 'timber',
      poly: (y.poly || []).map(trPt),
      hatchLines: (y.hatchLines || []).map(seg => [trPt(seg[0]), trPt(seg[1])]),
    })),
    linearFeatures: (c.linearFeatures || []).map(lf => ({ kind: lf.kind, pts: (lf.pts || []).map(trPt) })),
  };
});

function countRailCrossings(roads) {
  let cnt = 0;
  for (const pts of roads) {
    let crossed = false;
    for (let i = 0; i < pts.length - 1; i++) {
      if (segCrossesRail({ x: pts[i][0], y: pts[i][1] }, { x: pts[i + 1][0], y: pts[i + 1][1] }, 6)) {
        crossed = true; break;
      }
    }
    if (crossed) cnt++;
  }
  return cnt;
}

const km = (arr) => +(arr.reduce((s, pts) => s + polyLenXY(pts), 0) / 1000).toFixed(2);
const stats = {
  modernWaveT: +sim.modernWaveT.toFixed(3),
  majR_count: cleanMaj.length, majR_km: km(cleanMaj),
  secR_count: cleanSec.length, secR_km: km(cleanSec),
  artR_count: cleanArt.length, artR_km: km(cleanArt),
  bridges_count: waveBridges.length,
  frontages_count: frontageCount,
  secR_rail_crossings: countRailCrossings(cleanSec),
  artR_rail_crossings: countRailCrossings(cleanArt),
  active_campuses: activeCampusesExport.map(c => `${c.name}(shift=${c.railShiftM}m, ${c.parcels.length}parcels)`),
};

console.log('=== STAGE 2 FULL-SCALE UNSEALED (V2.11 CODE) STATS ===');
console.log(JSON.stringify(stats, null, 2));

fs.writeFileSync(
  path.join(outDir, 'stage2_full_scale_v211.json'),
  JSON.stringify({
    meta: stats,
    layer1Boundary: layer1BoundaryPoly,
    majR: cleanMaj,
    secR: cleanSec,
    artR: cleanArt,
    bridges: waveBridges,
    activeCampuses: activeCampusesExport,
  })
);
console.log('Saved stage2_full_scale_v211.json');
