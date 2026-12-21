'use strict';

// ==================== SHARED UTILITIES & GEOMETRY ====================
function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function dist2(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

function decodeB64U8(b64) {
  if (typeof Buffer !== 'undefined' && typeof atob === 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function rdpSimplify(pts, eps) {
  if (!pts || pts.length <= 2) return pts ? pts.slice() : [];
  let maxD = 0, idx = 0;
  const a = pts[0], b = pts[pts.length - 1];
  const abx = b.x - a.x, aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby || 1;
  for (let i = 1; i < pts.length - 1; i++) {
    const t = clamp(((pts[i].x - a.x) * abx + (pts[i].y - a.y) * aby) / lenSq, 0, 1);
    const px = a.x + abx * t, py = a.y + aby * t;
    const d = Math.hypot(pts[i].x - px, pts[i].y - py);
    if (d > maxD) { maxD = d; idx = i; }
  }
  if (maxD > eps) {
    const left = rdpSimplify(pts.slice(0, idx + 1), eps);
    const right = rdpSimplify(pts.slice(idx), eps);
    return left.slice(0, -1).concat(right);
  }
  return [a, b];
}

function filletPolyline(pts, radius) {
  if (!pts || pts.length <= 2) return pts ? pts.slice() : [];
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
    const d1 = dist2(p0, p1), d2 = dist2(p1, p2);
    const cut = Math.min(radius, d1 * 0.42, d2 * 0.42);
    if (cut < 14) { out.push(p1); continue; }
    const q0 = { x: p1.x + (p0.x - p1.x) * (cut / d1), y: p1.y + (p0.y - p1.y) * (cut / d1) };
    const q2 = { x: p1.x + (p2.x - p1.x) * (cut / d2), y: p1.y + (p2.y - p1.y) * (cut / d2) };
    const steps = 6;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, u = 1 - t;
      out.push({
        x: u * u * q0.x + 2 * u * t * p1.x + t * t * q2.x,
        y: u * u * q0.y + 2 * u * t * p1.y + t * t * q2.y,
      });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// ==================== TOPIC 1 SHARED STATE ====================
const hwCanvas = typeof document !== 'undefined' ? document.getElementById('hwCanvas') : null;
const hwCtx = hwCanvas ? hwCanvas.getContext('2d') : null;
const profCanvas = typeof document !== 'undefined' ? document.getElementById('profileCanvas') : null;
const profCtx = profCanvas ? profCanvas.getContext('2d') : null;

const hwState = {
  seed: 2026,
  algo: 'gabriel',
  demoPenalty: 2.4,
  bridgeCost: 3.5,
  filletRadius: 140,
  showHeatmap: false,
  showRawTrace: true,
  showIC: true,
  showHighway: true,
  showRail: true,
  railAlgo: 'bcb3dha',
  railTunnelPenalty: 35.0,
  railTensorWeight: 0.16,
  railResult: null,
  preventOverlap: true,
  overlapAudit: null,
  animT: 1,
  animRaf: 0,
  world: null,
  result: null,
};

// ==================== REAL GEMINI06 V4.6.1 CITY WORLD ====================
// 100% authentic terrain, lakes, mountains, medieval core, modern outward growth,
// and 4 industrial campuses baked directly from Gemini06_CrossEra_Exp V4.6.1 (#2026 inland_hills).
// ZERO circular placeholder shapes!
function buildCityWorld(seed) {
  const data = (typeof REAL_CITY_V461 !== 'undefined') ? REAL_CITY_V461 : ((typeof window !== 'undefined' && window.REAL_CITY_V461) || (typeof REAL_CITY_V310 !== 'undefined' ? REAL_CITY_V310 : window.REAL_CITY_V310));
  const gridN = data.meta.gridN; // 96
  const halfM = data.meta.halfM; // 2400 (4.8km x 4.8km)
  const elevMin = data.meta.elevMin;
  const elevMax = data.meta.elevMax;

  const elevU8 = decodeB64U8(data.elevB64);
  const waterGrid = decodeB64U8(data.waterB64);
  const mtnGrid = decodeB64U8(data.mtnB64);
  const medGrid = decodeB64U8(data.medB64);
  const modGrid = decodeB64U8(data.modB64);
  const indGrid = decodeB64U8(data.indB64);

  const elevGrid = new Float32Array(gridN * gridN);
  for (let i = 0; i < gridN * gridN; i++) {
    elevGrid[i] = elevMin + (elevU8[i] / 255) * (elevMax - elevMin);
  }

  // Real districts extracted from V4.6.1 building clusters & 4 industrial campuses
  // Optional light seed jitter on demand weights only (never distorts real city geometry!)
  const rng = mulberry32(seed);
  const isDefaultSeed = (seed === 2026);
  const districts = data.districts.map(d => ({
    ...d,
    pop: isDefaultSeed ? d.pop : clamp(d.pop * (0.85 + rng() * 0.30), 0.55, 1.35),
  }));
  const hubs = districts.filter(d => d.role !== 'core');
  const borderGates = data.borderGates.map(g => ({ ...g }));
  const campuses = data.campuses.map(c => ({ ...c }));

  function toIdx(x, y) {
    const gx = clamp(Math.floor(((x / halfM) * 0.5 + 0.5) * gridN), 0, gridN - 1);
    const gy = clamp(Math.floor(((y / halfM) * 0.5 + 0.5) * gridN), 0, gridN - 1);
    return gy * gridN + gx;
  }

  function sampleWater(x, y) { return waterGrid[toIdx(x, y)] > 0; }
  function sampleElev(x, y) { return elevGrid[toIdx(x, y)]; }
  function sampleMtn(x, y) { return mtnGrid[toIdx(x, y)] / 255; }
  function sampleMed(x, y) { return medGrid[toIdx(x, y)] / 255; }
  function sampleMod(x, y) { return modGrid[toIdx(x, y)] / 255; }
  function samplePopulation(x, y) {
    const idx = toIdx(x, y);
    return (medGrid[idx] * 1.1 + modGrid[idx] * 0.95 + indGrid[idx] * 0.55) / 255;
  }

  return {
    seed,
    meta: data.meta,
    gridN,
    halfM,
    elevMin,
    elevMax,
    elevGrid,
    waterGrid,
    mtnGrid,
    medGrid,
    modGrid,
    indGrid,
    districts,
    hubs,
    campuses,
    borderGates,
    modRoads: data.modRoads || [],
    sampleElev,
    sampleWater,
    sampleMtn,
    sampleMed,
    sampleMod,
    samplePopulation,
  };
}

function worldToGrid(world, p) {
  const gx = clamp(Math.floor(((p.x / world.halfM) * 0.5 + 0.5) * world.gridN), 0, world.gridN - 1);
  const gy = clamp(Math.floor(((p.y / world.halfM) * 0.5 + 0.5) * world.gridN), 0, world.gridN - 1);
  return { gx, gy };
}

function gridToWorld(world, gx, gy) {
  return {
    x: ((gx + 0.5) / world.gridN * 2 - 1) * world.halfM,
    y: ((gy + 0.5) / world.gridN * 2 - 1) * world.halfM,
  };
}

// Unified scene cost raster built 100% from real Gemini06 V4.6.1 terrain & building density rasters
function buildSceneCostRaster(world, demoPenalty, bridgeCost, reuseMask) {
  const N = world.gridN;
  const halfM = world.halfM;
  const cellM = (2 * halfM) / N;
  const cost = new Float32Array(N * N);
  const sliderFactor = Math.max(0, demoPenalty - 0.5);

  for (let gy = 0; gy < N; gy++) {
    for (let gx = 0; gx < N; gx++) {
      const idx = gy * N + gx;
      let c = 1.0;

      // Real terrain slope + mountain mask
      const e0 = world.elevGrid[idx];
      const ex = world.elevGrid[gy * N + Math.min(N - 1, gx + 1)];
      const ey = world.elevGrid[Math.min(N - 1, gy + 1) * N + gx];
      const slope = Math.hypot(ex - e0, ey - e0) / cellM;
      c += slope * slope * 24.0;

      const mtn = world.mtnGrid[idx] / 255;
      if (mtn > 0.1) c += mtn * mtn * 14.0;

      // Real lake / water bridge cost
      if (world.waterGrid[idx]) c += bridgeCost * 2.6;

      // Real irregular Medieval Old Town demolition penalty (NO circle!)
      const medD = world.medGrid[idx] / 255;
      if (medD > 0.05) {
        c += sliderFactor * (1.2 + 3.4 * medD * medD);
      }

      // Real irregular Modern Urban building density penalty (NO circle!)
      const modD = world.modGrid[idx] / 255;
      if (modD > 0.05) {
        c += sliderFactor * (0.35 + 1.15 * modD);
      }

      // Real Industrial Campus interior avoidance (hug campus edges instead of bulldozing factories)
      const indD = world.indGrid[idx] / 255;
      if (indD > 0.1) {
        c += 0.9 + sliderFactor * 0.55;
      }

      if (reuseMask && reuseMask[idx]) {
        c *= 0.45;
      }
      if (world.railExclusionRaster && world.railExclusionRaster[idx] > 0) {
        c += world.railExclusionRaster[idx];
      }
      cost[idx] = Math.max(0.25, c);
    }
  }
  return cost;
}
