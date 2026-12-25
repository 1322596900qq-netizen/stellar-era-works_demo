'use strict';
/**
 * 01_measure_and_audit_baseline.js
 * Step 1 Pre-work:
 *   1. Field-measure real 3D asset footprints & heights across local repo:
 *      - Medieval Old Town (era1_medieval_stations_base.json + 中世纪建筑实验V4.5)
 *      - Modern 84 Buildings (现代84栋实体保留LOD0-2实验室)
 *      - CBD 50 Skyscrapers (CBD50栋参数化摩天楼LOD0-2实验室)
 *      - Civic Parks 40 Sets (市政公园40套任意多边形LOD实验室)
 *      - Train Stations (Era1 Paris Terminus + Gemini06/SteamTrain Bidirectional/Hub Stations)
 *   2. Run full quantitative topology, rail-clearance, parallelism, angle, island, and building audit
 *      on BOTH baseline versions: V4.7.17 (mainline) & V2.13 (rail tensor branch).
 */
const fs = require('fs');
const path = require('path');

const REPO = 'D:/gitcode/stellar-era-works_demo/code/js_demo';
const ROOT = path.join(REPO, '城市生成/反重力02');

// ==================== PART A: REAL 3D ASSET FIELD MEASUREMENTS ====================
function readGlbBounds(glbPath) {
  const buf = fs.readFileSync(glbPath);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const acc of (json.accessors || [])) {
    if (acc.type === 'VEC3' && acc.min && acc.max && acc.min.length === 3) {
      // Position accessors have finite ranges > 0.1 usually; ignore unit normals ([-1,1]) if mesh has larger bounds
      // Check if referenced as POSITION
    }
  }
  const posAccSet = new Set();
  for (const m of (json.meshes || [])) {
    for (const pr of (m.primitives || [])) {
      if (pr.attributes && pr.attributes.POSITION !== undefined) posAccSet.add(pr.attributes.POSITION);
    }
  }
  for (const idx of posAccSet) {
    const acc = json.accessors[idx];
    if (!acc || !acc.min || !acc.max) continue;
    minX = Math.min(minX, acc.min[0]); maxX = Math.max(maxX, acc.max[0]);
    minY = Math.min(minY, acc.min[1]); maxY = Math.max(maxY, acc.max[1]);
    minZ = Math.min(minZ, acc.min[2]); maxZ = Math.max(maxZ, acc.max[2]);
  }
  if (!Number.isFinite(minX)) return null;
  return {
    w: +(maxX - minX).toFixed(1),
    d: +(maxZ - minZ).toFixed(1),
    h: +(maxY - minY).toFixed(1),
    area: +((maxX - minX) * (maxZ - minZ)).toFixed(0),
  };
}

function measureAllAssets() {
  const out = {};

  // 1. Modern 84 Buildings (GLB LOD0 real bounds!)
  const mod84Dir = path.join(REPO, '城市生成/转3D/现代/现代84栋实体保留LOD0-2实验室/models/lod0');
  const byCat = {};
  if (fs.existsSync(mod84Dir)) {
    for (const f of fs.readdirSync(mod84Dir).filter(x => x.endsWith('.glb'))) {
      const id = f.replace(/\.glb$/, '');
      const cat = id.split('_')[0];
      const b = readGlbBounds(path.join(mod84Dir, f));
      if (!b) continue;
      if (!byCat[cat]) byCat[cat] = [];
      byCat[cat].push({ id, ...b });
    }
  }
  const mod84Summary = {};
  for (const [cat, list] of Object.entries(byCat)) {
    const ws = list.map(x => x.w), ds = list.map(x => x.d), hs = list.map(x => x.h);
    mod84Summary[cat] = {
      count: list.length,
      wRange: `${Math.min(...ws)}~${Math.max(...ws)}m`,
      dRange: `${Math.min(...ds)}~${Math.max(...ds)}m`,
      hRange: `${Math.min(...hs)}~${Math.max(...hs)}m`,
      samples: list.slice(0, 6).map(x => `${x.id}(${x.w}x${x.d}x${x.h}m)`),
    };
  }
  out.modern84 = mod84Summary;

  // 2. CBD 50 Skyscrapers
  const cbdManifestPath = path.join(REPO, '城市生成/转3D/现代/CBD50栋参数化摩天楼LOD0-2实验室/manifest_cbd50_lod.json');
  if (fs.existsSync(cbdManifestPath)) {
    const cm = JSON.parse(fs.readFileSync(cbdManifestPath, 'utf8'));
    const list = cm.assets || cm.buildings || cm.towers || [];
    const ws = list.map(x => x.baseW || (x.bounds && x.bounds.width) || 26);
    const ds = list.map(x => x.baseD || (x.bounds && x.bounds.depth) || 26);
    const hs = list.map(x => x.baseH || (x.bounds && x.bounds.height) || 60);
    out.cbd50 = {
      count: list.length,
      baseW: `${Math.min(...ws).toFixed(1)}~${Math.max(...ws).toFixed(1)}m (scalable 50%-180%)`,
      baseD: `${Math.min(...ds).toFixed(1)}~${Math.max(...ds).toFixed(1)}m`,
      baseH: `${Math.min(...hs).toFixed(1)}~${Math.max(...hs).toFixed(1)}m (scalable 50%-200% => ${(Math.min(...hs)*0.5).toFixed(0)}~${(Math.max(...hs)*2).toFixed(0)}m)`,
    };
  }

  // 3. Civic Parks 40 Sets
  const parkManifestPath = path.join(REPO, '城市生成/转3D/现代/市政公园40套任意多边形LOD实验室/manifest_parks40_lod.json');
  if (fs.existsSync(parkManifestPath)) {
    const pm = JSON.parse(fs.readFileSync(parkManifestPath, 'utf8'));
    out.civicParks40 = {
      count: pm.totalTemplates,
      range: 'Pocket 750~1500m2 (30x25m) | Community 2300~3100m2 (55x50m) | Central/Mega 4300~6800m2 (90x70m) | Arbitrary Polygon Conformal',
    };
  }

  // 4. Era 1 Medieval Old Town + Paris Terminus Stations (from era1_medieval_stations_base.json)
  const era1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'baseline/v213/era1_medieval_stations_base.json'), 'utf8'));
  const medAreas = [], medSpans = [];
  for (const poly of (era1.medB || [])) {
    if (!poly || poly.length < 3) continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, area = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      minX = Math.min(minX, a[0]); maxX = Math.max(maxX, a[0]);
      minY = Math.min(minY, a[1]); maxY = Math.max(maxY, a[1]);
      area += a[0] * b[1] - b[0] * a[1];
    }
    medAreas.push(Math.abs(area) * 0.5);
    medSpans.push(Math.max(maxX - minX, maxY - minY));
  }
  medAreas.sort((a, b) => a - b);
  medSpans.sort((a, b) => a - b);
  const pct = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] || 0;

  const era1Stations = Object.entries(era1.stations || {}).map(([k, s]) => {
    if (!s || !s.rect) return { id: k };
    const r = s.rect;
    const e0 = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]);
    const e1 = Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]);
    return {
      id: k,
      type: s.type || 'paris_terminus',
      cx: +((r[0][0] + r[2][0]) * 0.5).toFixed(1),
      cy: +((r[0][1] + r[2][1]) * 0.5).toFixed(1),
      lengthM: +Math.max(e0, e1).toFixed(1),
      widthM: +Math.min(e0, e1).toFixed(1),
    };
  });

  out.medievalOldTown = {
    buildingCount: medAreas.length,
    areaP10_P50_P90: `${pct(medAreas, 0.1).toFixed(0)} / ${pct(medAreas, 0.5).toFixed(0)} / ${pct(medAreas, 0.9).toFixed(0)} m2`,
    spanP10_P50_P90: `${pct(medSpans, 0.1).toFixed(1)} / ${pct(medSpans, 0.5).toFixed(1)} / ${pct(medSpans, 0.9).toFixed(1)} m`,
    era1Stations,
  };

  // 5. SteamTrain / Gemini06 Rail Stations (Bidirectional through hub vs Small town station)
  const stCfgPath = path.join(REPO, '蒸汽火车v2.1/js/config.js');
  if (fs.existsSync(stCfgPath)) {
    const txt = fs.readFileSync(stCfgPath, 'utf8');
    const stMatch = txt.match(/STATIONS:\s*\[[\s\S]*?\]/);
    out.steamTrainStations = {
      note: 'Hub S4 (6-12 tracks bidirectional through): ~160-220m x 55-95m + throat yards (~120m each end); Small town S1-S3 (2-4 tracks): ~90-120m x 28-42m; Paris Terminus (PW/PE in Era1): ~150m x 55m single-end.',
      hasConfigSnippet: !!stMatch,
    };
  }
  return out;
}

// ==================== PART B: QUANTITATIVE TOPOLOGY & QUALITY AUDIT ====================
function extractPolylines(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.map(item => {
    const raw = Array.isArray(item) ? item : (item.pts || item.points || []);
    return raw.map(p => Array.isArray(p) ? { x: p[0], y: p[1] } : { x: p.x, y: p.y });
  }).filter(pts => pts.length >= 2);
}

function polylineLen(pts) {
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) s += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  return s;
}

function segsIntersect(a, b, c, d) {
  const ccw = (p1, p2, p3) => (p3.y - p1.y) * (p2.x - p1.x) - (p2.y - p1.y) * (p3.x - p1.x);
  const d1 = ccw(a, b, c), d2 = ccw(a, b, d), d3 = ccw(c, d, a), d4 = ccw(c, d, b);
  return ((d1 > 1e-6 && d2 < -1e-6) || (d1 < -1e-6 && d2 > 1e-6)) &&
         ((d3 > 1e-6 && d4 < -1e-6) || (d3 < -1e-6 && d4 > 1e-6));
}

function ptSegDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 > 1e-9 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function auditRoadNetwork(label, data, railLines) {
  const maj = extractPolylines(data.majR || data.modernMajor || []);
  const sec = extractPolylines(data.secR || data.modernSec || []);
  const art = extractPolylines(data.artR || data.modernMinor || []);
  const med = extractPolylines(data.medRTyped || data.medR || []);

  const allTiers = [
    ...med.map(pts => ({ tier: 'med', rank: 2, pts })),
    ...maj.map(pts => ({ tier: 'maj', rank: 2, pts })),
    ...sec.map(pts => ({ tier: 'sec', rank: 1, pts })),
    ...art.map(pts => ({ tier: 'art', rank: 0, pts })),
  ];

  // Build spatial vertex graph (snap radius 8m) to measure true connectivity, islands & dead ends
  const SNAP = 10.0;
  const nodes = [];
  const grid = new Map();
  function getNode(x, y) {
    const gx = Math.floor(x / SNAP), gy = Math.floor(y / SNAP);
    let best = -1, bestD = SNAP;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = grid.get(`${gx + dx},${gy + dy}`);
        if (!list) continue;
        for (const ni of list) {
          const d = Math.hypot(nodes[ni].x - x, nodes[ni].y - y);
          if (d < bestD) { bestD = d; best = ni; }
        }
      }
    }
    if (best >= 0) return best;
    const id = nodes.length;
    nodes.push({ x, y, adj: new Set(), tiers: new Set(), maxRank: -1 });
    const k = `${gx},${gy}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(id);
    return id;
  }

  // Also allow T-junction snapping (endpoint within 10m of any existing segment)
  const segs = [];
  for (let ei = 0; ei < allTiers.length; ei++) {
    const r = allTiers[ei];
    const pts = r.pts;
    let prevN = getNode(pts[0].x, pts[0].y);
    nodes[prevN].tiers.add(r.tier);
    nodes[prevN].maxRank = Math.max(nodes[prevN].maxRank, r.rank);
    for (let i = 1; i < pts.length; i++) {
      const curN = getNode(pts[i].x, pts[i].y);
      nodes[curN].tiers.add(r.tier);
      nodes[curN].maxRank = Math.max(nodes[curN].maxRank, r.rank);
      if (curN !== prevN) {
        nodes[prevN].adj.add(curN);
        nodes[curN].adj.add(prevN);
      }
      segs.push({
        ei, tier: r.tier, rank: r.rank,
        ax: pts[i - 1].x, ay: pts[i - 1].y, bx: pts[i].x, by: pts[i].y,
        na: prevN, nb: curN,
      });
      prevN = curN;
    }
  }

  // Link T-junctions (road endpoints touching interior of another segment within 12m)
  const segCell = 60;
  const segGrid = new Map();
  for (let si = 0; si < segs.length; si++) {
    const s = segs[si];
    const x0 = Math.floor(Math.min(s.ax, s.bx) / segCell), x1 = Math.floor(Math.max(s.ax, s.bx) / segCell);
    const y0 = Math.floor(Math.min(s.ay, s.by) / segCell), y1 = Math.floor(Math.max(s.ay, s.by) / segCell);
    for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) {
      const k = `${gx},${gy}`;
      if (!segGrid.has(k)) segGrid.set(k, []);
      segGrid.get(k).push(si);
    }
  }
  for (let ni = 0; ni < nodes.length; ni++) {
    const nd = nodes[ni];
    if (nd.adj.size > 1) continue; // check endpoints
    const gx = Math.floor(nd.x / segCell), gy = Math.floor(nd.y / segCell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const list = segGrid.get(`${gx + dx},${gy + dy}`);
      if (!list) continue;
      for (const si of list) {
        const s = segs[si];
        if (s.na === ni || s.nb === ni) continue;
        if (ptSegDist(nd.x, nd.y, s.ax, s.ay, s.bx, s.by) <= 14.0) {
          nodes[ni].adj.add(s.na); nodes[s.na].adj.add(ni);
          nodes[ni].adj.add(s.nb); nodes[s.nb].adj.add(ni);
          nodes[ni].maxRank = Math.max(nodes[ni].maxRank, s.rank);
        }
      }
    }
  }

  // Connected components across entire network
  const vis = new Uint8Array(nodes.length);
  const comps = [];
  for (let i = 0; i < nodes.length; i++) {
    if (vis[i]) continue;
    const q = [i]; vis[i] = 1;
    let qi = 0;
    while (qi < q.length) {
      const u = q[qi++];
      for (const v of nodes[u].adj) {
        if (!vis[v]) { vis[v] = 1; q.push(v); }
      }
    }
    comps.push(q.length);
  }
  comps.sort((a, b) => b - a);

  // Connected components of MAJR + MED ONLY (same-tier / higher-tier arterial backbone check!)
  const majVis = new Uint8Array(nodes.length);
  const majComps = [];
  const majAdj = Array.from({ length: nodes.length }, () => new Set());
  for (const s of segs) {
    if (s.rank >= 2) { majAdj[s.na].add(s.nb); majAdj[s.nb].add(s.na); }
  }
  // Also connect maj endpoints that T-snap to rank>=2 segs
  for (let ni = 0; ni < nodes.length; ni++) {
    if (!nodes[ni].tiers.has('maj') && !nodes[ni].tiers.has('med')) continue;
    const gx = Math.floor(nodes[ni].x / segCell), gy = Math.floor(nodes[ni].y / segCell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const list = segGrid.get(`${gx + dx},${gy + dy}`);
      if (!list) continue;
      for (const si of list) {
        const s = segs[si];
        if (s.rank < 2 || s.na === ni || s.nb === ni) continue;
        if (ptSegDist(nodes[ni].x, nodes[ni].y, s.ax, s.ay, s.bx, s.by) <= 16.0) {
          majAdj[ni].add(s.na); majAdj[s.na].add(ni);
          majAdj[ni].add(s.nb); majAdj[s.nb].add(ni);
        }
      }
    }
  }
  for (let i = 0; i < nodes.length; i++) {
    if (majVis[i] || majAdj[i].size === 0) continue;
    const q = [i]; majVis[i] = 1;
    let qi = 0;
    while (qi < q.length) {
      const u = q[qi++];
      for (const v of majAdj[u]) { if (!majVis[v]) { majVis[v] = 1; q.push(v); } }
    }
    majComps.push(q.length);
  }
  majComps.sort((a, b) => b - a);

  // Dead-end & sharp-bend & short-stub & parallel-overlap checks
  let majDeadEnds = 0, secDeadEnds = 0, artDeadEnds = 0;
  let sharpBendsMaj = 0, sharpBendsSec = 0, shortStubsMaj = 0, shortStubsSec = 0;
  const checkPolyQuality = (list, tier) => {
    for (const pts of list) {
      const len = polylineLen(pts);
      if (len < 22) {
        if (tier === 'maj') shortStubsMaj++;
        if (tier === 'sec') shortStubsSec++;
      }
      const n0 = getNode(pts[0].x, pts[0].y);
      const n1 = getNode(pts[pts.length - 1].x, pts[pts.length - 1].y);
      const d0 = nodes[n0].adj.size <= 1;
      const d1 = nodes[n1].adj.size <= 1;
      if (d0 || d1) {
        if (tier === 'maj') majDeadEnds++;
        if (tier === 'sec') secDeadEnds++;
        if (tier === 'art') artDeadEnds++;
      }
      for (let i = 1; i < pts.length - 1; i++) {
        const ux = pts[i].x - pts[i - 1].x, uy = pts[i].y - pts[i - 1].y;
        const vx = pts[i + 1].x - pts[i].x, vy = pts[i + 1].y - pts[i].y;
        const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
        if (lu < 3 || lv < 3) continue;
        const cos = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)));
        const deg = Math.acos(cos) * 180 / Math.PI;
        if (deg > 62) {
          if (tier === 'maj') sharpBendsMaj++;
          if (tier === 'sec') sharpBendsSec++;
        }
      }
    }
  };
  checkPolyQuality(maj, 'maj');
  checkPolyQuality(sec, 'sec');
  checkPolyQuality(art, 'art');

  // Parallel close-overlap check on majR (< 55m parallel same-tier pairs, excluding shared endpoints)
  let parallelCloseMaj = 0;
  const majSegs = segs.filter(s => s.tier === 'maj' && Math.hypot(s.bx - s.ax, s.by - s.ay) >= 12);
  for (let i = 0; i < majSegs.length; i++) {
    const a = majSegs[i];
    const ax = a.bx - a.ax, ay = a.by - a.ay, la = Math.hypot(ax, ay);
    const mx = (a.ax + a.bx) * 0.5, my = (a.ay + a.by) * 0.5;
    for (let j = i + 1; j < majSegs.length; j++) {
      const b = majSegs[j];
      if (a.ei === b.ei) continue;
      if (Math.abs(mx - (b.ax + b.bx) * 0.5) > 70 || Math.abs(my - (b.ay + b.by) * 0.5) > 70) continue;
      const bx = b.bx - b.ax, by = b.by - b.ay, lb = Math.hypot(bx, by);
      const cos = Math.abs((ax * bx + ay * by) / (la * lb));
      if (cos < 0.85) continue;
      const d = ptSegDist(mx, my, b.ax, b.ay, b.bx, b.by);
      if (d > 2 && d < 55) {
        // Ignore meeting at same junction
        const endDist = Math.min(
          Math.hypot(a.ax - b.ax, a.ay - b.ay), Math.hypot(a.ax - b.bx, a.ay - b.by),
          Math.hypot(a.bx - b.ax, a.by - b.ay), Math.hypot(a.bx - b.bx, a.by - b.by)
        );
        if (endDist > 18) { parallelCloseMaj++; break; }
      }
    }
  }

  // Rail crossing audit
  let majCrossRail = 0, secCrossRail = 0, artCrossRail = 0, obliqueRailCross = 0;
  const rSegs = [];
  for (const rl of (railLines || [])) {
    for (let i = 0; i < rl.length - 1; i++) rSegs.push([rl[i], rl[i + 1]]);
  }
  for (const s of segs) {
    if (s.tier === 'med') continue;
    const p1 = { x: s.ax, y: s.ay }, p2 = { x: s.bx, y: s.by };
    for (const [ra, rb] of rSegs) {
      if (segsIntersect(p1, p2, ra, rb)) {
        if (s.tier === 'maj') {
          majCrossRail++;
          const ux = p2.x - p1.x, uy = p2.y - p1.y, lu = Math.hypot(ux, uy) || 1;
          const rx = rb.x - ra.x, ry = rb.y - ra.y, lr = Math.hypot(rx, ry) || 1;
          const ang = Math.acos(Math.min(1, Math.abs((ux * rx + uy * ry) / (lu * lr)))) * 180 / Math.PI;
          if (ang < 55) obliqueRailCross++;
        } else if (s.tier === 'sec') secCrossRail++;
        else if (s.tier === 'art') artCrossRail++;
        break;
      }
    }
  }

  // Building audit (if present in JSON)
  let bldgStats = null;
  const modB = data.modB || data.modernB || [];
  if (Array.isArray(modB) && modB.length > 0) {
    const areas = [], spans = [], heights = [];
    for (const b of modB) {
      const poly = Array.isArray(b) ? b : (b.poly || b.pts);
      if (b.h || b.height) heights.push(b.h || b.height);
      if (!poly || poly.length < 3) continue;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, ar = 0;
      for (let i = 0; i < poly.length; i++) {
        const p0 = Array.isArray(poly[i]) ? { x: poly[i][0], y: poly[i][1] } : poly[i];
        const p1 = Array.isArray(poly[(i + 1) % poly.length]) ? { x: poly[(i + 1) % poly.length][0], y: poly[(i + 1) % poly.length][1] } : poly[(i + 1) % poly.length];
        minX = Math.min(minX, p0.x); maxX = Math.max(maxX, p0.x);
        minY = Math.min(minY, p0.y); maxY = Math.max(maxY, p0.y);
        ar += p0.x * p1.y - p1.x * p0.y;
      }
      areas.push(Math.abs(ar) * 0.5);
      spans.push(Math.max(maxX - minX, maxY - minY));
    }
    areas.sort((a, b) => a - b); spans.sort((a, b) => a - b);
    const p = (a, f) => a[Math.min(a.length - 1, Math.floor(a.length * f))] || 0;
    bldgStats = {
      count: modB.length,
      areaP10_P50_P90_Max: `${p(areas, 0.1).toFixed(0)} / ${p(areas, 0.5).toFixed(0)} / ${p(areas, 0.9).toFixed(0)} / ${(areas[areas.length - 1] || 0).toFixed(0)} m2`,
      spanP10_P50_P90_Max: `${p(spans, 0.1).toFixed(1)} / ${p(spans, 0.5).toFixed(1)} / ${p(spans, 0.9).toFixed(1)} / ${(spans[spans.length - 1] || 0).toFixed(1)} m`,
      hasHeightField: heights.length > 0,
      canFitSchool90m: spans.filter(s => s >= 85).length,
      canFitCBD30m: spans.filter(s => s >= 28 && s <= 50).length,
    };
  }

  return {
    label,
    majCount: maj.length, majKm: +(maj.reduce((s, p) => s + polylineLen(p), 0) / 1000).toFixed(2),
    secCount: sec.length, secKm: +(sec.reduce((s, p) => s + polylineLen(p), 0) / 1000).toFixed(2),
    artCount: art.length, artKm: +(art.reduce((s, p) => s + polylineLen(p), 0) / 1000).toFixed(2),
    totalComponents: comps.length,
    isolatedIslands: comps.length - 1,
    largestCompPct: +((comps[0] || 0) / Math.max(1, nodes.length) * 100).toFixed(1),
    majBackboneComponents: majComps.length,
    majDisconnectedIslands: Math.max(0, majComps.length - 1),
    majDeadEnds,
    secDeadEnds,
    secDeadEndPct: +(secDeadEnds / Math.max(1, sec.length) * 100).toFixed(1),
    artDeadEnds,
    sharpBendsMaj, sharpBendsSec,
    shortStubsMaj, shortStubsSec,
    parallelCloseMajUnder55m: parallelCloseMaj,
    railCrossings: { maj: majCrossRail, sec: secCrossRail, art: artCrossRail, obliqueMajUnder55deg: obliqueRailCross },
    bldgStats,
  };
}

// Run both parts
const assets = measureAllAssets();
const era1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'baseline/v213/era1_medieval_stations_base.json'), 'utf8'));
const railLines = (Array.isArray(era1.railways) ? era1.railways : Object.values(era1.railways || {}))
  .map(r => (r.pts || r).map(p => Array.isArray(p) ? { x: p[0], y: p[1] } : { x: p.x, y: p.y }))
  .filter(pts => pts.length >= 2);

const v4717 = JSON.parse(fs.readFileSync(path.join(ROOT, 'baseline/v4717/v4717_with_medieval_tier2.json'), 'utf8'));
const v213  = JSON.parse(fs.readFileSync(path.join(ROOT, 'baseline/v213/stage2_full_scale_v211.json'), 'utf8'));

console.log('=== PART A: REAL 3D ASSET FIELD MEASUREMENTS ===');
console.log(JSON.stringify(assets, null, 2));
console.log('\n=== PART B: V4.7.17 KEYS ===', Object.keys(v4717).join(', '));
console.log('=== PART B: V2.13 KEYS ===', Object.keys(v213).join(', '));

const audit4717 = auditRoadNetwork('V4.7.17_Mainline', v4717, railLines);
const audit213  = auditRoadNetwork('V2.13_RailTensor', v213, railLines);

console.log('\n=== BASELINE AUDIT: V4.7.17 (Mainline) ===');
console.log(JSON.stringify(audit4717, null, 2));
console.log('\n=== BASELINE AUDIT: V2.13 (Rail Tensor Branch) ===');
console.log(JSON.stringify(audit213, null, 2));

fs.writeFileSync(
  path.join(ROOT, 'tests/baseline_audit_metrics.json'),
  JSON.stringify({ assets, audit4717, audit213 }, null, 2),
  'utf8'
);
