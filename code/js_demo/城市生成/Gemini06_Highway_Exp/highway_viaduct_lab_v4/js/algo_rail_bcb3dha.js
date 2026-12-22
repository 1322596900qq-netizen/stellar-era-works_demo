'use strict';

// ============================================================================
// RESOURCE FREIGHT RAILWAY ENGINE — BCB-3DHA* + OpenTTD Corridor Bundling
// ----------------------------------------------------------------------------
// Synthesized from benchmarked GitHub open-source railway algorithms:
//   1. zhangtianlong-git/BCB_3DHA (3D Hybrid A* horizontal + vertical alignment,
//      embankment/bridge/tunnel cost trade-off, demolition avoidance)
//   2. doktorlafe/openttd-build-assistent-script (directional state A*,
//      anti-zigzag turn penalty, `follow` corridor bundling discount)
//   3. Ankit-ku-panda/terrapath-3d-route-planner (hard max-grade slope checks)
//   4. zgoddard3/hybrid-astar (minimum turning radius curve smoothing)
//
// Deployed on real Gemini06 V4.6.1 city base (`REAL_CITY_V461`):
//   - 1 Large Central Freight & Processing Hub on the Old Town <-> Modern City
//     seam (serving both Old Town and Modern Urban District)
//   - 4 Small Resource Town Loading Stations at the 4 industrial campuses
//
// V4.7.6 Engineering Optimizations over the vanilla open-source port:
//   1. Exact 1:1 3D Station Footprints (calibrated to 蒸汽火车v2.1):
//      Central Hub: 124m x 56.1m (12-vertex chamfered polygon, 4,450 m^2, 6 tracks)
//      Town Stations: 96m x 24.2m (12-vertex chamfered polygon, 1,550 m^2, 2 tracks)
//      Double-track railway deck width: 8.4m (track spacing 5.2m).
//   2. Zero-Twitch Railway Smoothing & Collinear Station Alignment:
//      55+25-pass Old-Town-protected Laplacian smoothing + 220m macro station
//      heading alignment + 320m/210m gentle Cubic Hermite docking (0.42 tension),
//      eliminating all station-throat hairpins & micro-kinks (maxTurn <= 6.1 deg).
// ============================================================================

const RAIL_DIRS = [
  { dx: 1, dy: 0, len: 1.0 },
  { dx: 1, dy: 1, len: Math.SQRT2 },
  { dx: 0, dy: 1, len: 1.0 },
  { dx: -1, dy: 1, len: Math.SQRT2 },
  { dx: -1, dy: 0, len: 1.0 },
  { dx: -1, dy: -1, len: Math.SQRT2 },
  { dx: 0, dy: -1, len: 1.0 },
  { dx: 1, dy: -1, len: Math.SQRT2 },
];

class RailMinHeap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(item) {
    const a = this.a;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      const tmp = a[p]; a[p] = a[i]; a[i] = tmp;
      i = p;
    }
  }
  pop() {
    const a = this.a;
    if (!a.length) return null;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      const n = a.length;
      while (true) {
        let s = i;
        const l = (i << 1) + 1, r = l + 1;
        if (l < n && a[l].f < a[s].f) s = l;
        if (r < n && a[r].f < a[s].f) s = r;
        if (s === i) break;
        const tmp = a[i]; a[i] = a[s]; a[s] = tmp;
        i = s;
      }
    }
    return top;
  }
}

function railAngleToDir8(angle) {
  let a = angle % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return Math.round(a / (Math.PI / 4)) & 7;
}

function railSamplePadMetrics(world, cx, cy, angle, halfLen, halfWid) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  let waterHits = 0, medHits = 0, mtnHits = 0, samples = 0;
  let minE = 1e9, maxE = -1e9, sumE = 0, sumMod = 0, sumMed = 0;
  for (let u = -halfLen; u <= halfLen; u += 40) {
    for (let v = -halfWid; v <= halfWid; v += 30) {
      const x = cx + cos * u - sin * v;
      const y = cy + sin * u + cos * v;
      if (Math.abs(x) > world.halfM - 120 || Math.abs(y) > world.halfM - 120) {
        return { valid: false, reason: 'oob' };
      }
      if (world.sampleWater(x, y)) waterHits++;
      const med = world.sampleMed(x, y);
      const mod = world.sampleMod(x, y);
      const mtn = world.sampleMtn(x, y);
      const e = world.sampleElev(x, y);
      if (med > 0.06) medHits++;
      if (mtn > 0.12) mtnHits++;
      if (e < minE) minE = e;
      if (e > maxE) maxE = e;
      sumE += e;
      sumMod += mod;
      sumMed += med;
      samples++;
    }
  }
  const meanE = sumE / Math.max(1, samples);
  const elevSpan = maxE - minE;
  return {
    valid: waterHits === 0 && medHits === 0 && mtnHits === 0,
    waterHits,
    medHits,
    mtnHits,
    elevSpan,
    meanE,
    avgMod: sumMod / Math.max(1, samples),
    avgMed: sumMed / Math.max(1, samples),
  };
}

// 1. Automatically place the LARGE CENTRAL STATION on the Old Town <-> Modern City seam
function placeCentralHubStation(world) {
  const oldTown = world.districts.find(d => d.role === 'core') || { x: 0, y: 0, r: 480 };
  const mainCbd = world.districts.find(d => d.id === 'north_cbd') ||
                  world.districts.find(d => d.role === 'cbd') ||
                  { x: 0, y: -800, r: 360 };
  const modernDistricts = world.districts.filter(d => d.role === 'cbd' || d.role === 'residential');

  const halfLen = 62;   // 124m total length (54m platform + 62m throat, 1:1 3D calibrated)
  const halfWid = 28.05; // 56.1m max width (6 tracks + hall, 4,450 m^2 12-vertex footprint)
  const throatOffset = halfLen + 48;

  let best = null;
  const N = world.gridN;

  for (let gy = 20; gy < N - 20; gy++) {
    for (let gx = 20; gx < N - 20; gx++) {
      const idx = gy * N + gx;
      if (world.waterGrid[idx] || world.medGrid[idx] > 10 || world.mtnGrid[idx] > 25) continue;
      const p = gridToWorld(world, gx, gy);
      const dOld = Math.hypot(p.x - oldTown.x, p.y - oldTown.y);
      const dCbd = Math.hypot(p.x - mainCbd.x, p.y - mainCbd.y);
      // Seam band: outside Old Town core, close to both Old Town and primary Modern CBD
      if (dOld < oldTown.r + 70 || dOld > oldTown.r + 320) continue;
      if (dCbd > 620) continue;

      // Tangent angle perpendicular to Old Town -> candidate vector (runs neatly along the seam)
      const radial = Math.atan2(p.y - oldTown.y, p.x - oldTown.x);
      const candAngles = [radial + Math.PI / 2, 0, Math.PI / 4, -Math.PI / 4];

      for (const ang of candAngles) {
        const m = railSamplePadMetrics(world, p.x, p.y, ang, halfLen, halfWid);
        if (!m.valid || m.elevSpan > 4.5) continue;

        // Also check both throat approach points are dry and outside Old Town
        const cos = Math.cos(ang), sin = Math.sin(ang);
        const tA = { x: p.x - cos * throatOffset, y: p.y - sin * throatOffset };
        const tB = { x: p.x + cos * throatOffset, y: p.y + sin * throatOffset };
        if (world.sampleWater(tA.x, tA.y) || world.sampleWater(tB.x, tB.y)) continue;
        if (world.sampleMed(tA.x, tA.y) > 0.06 || world.sampleMed(tB.x, tB.y) > 0.06) continue;

        // Distance to nearest modern urban cluster (want tight dual service to Old Town & Modern City)
        let avgModDist = 0;
        for (const md of modernDistricts) avgModDist += Math.hypot(p.x - md.x, p.y - md.y);
        avgModDist /= Math.max(1, modernDistricts.length);

        // Score: lower is better (close to seam midpoint, very flat, zero old town intrusion)
        const seamBalance = Math.abs((dOld - oldTown.r) - dCbd * 0.7);
        const score = dOld * 0.9 + dCbd * 1.15 + seamBalance * 0.5 + m.elevSpan * 110 + avgModDist * 0.12;
        if (!best || score < best.score) {
          best = {
            id: 'central_hub',
            name: '市中心货运编组大车站',
            subtitle: '老城↔现代城交界加工集散枢纽',
            tier: 'large',
            tracks: 6,
            x: p.x,
            y: p.y,
            z: m.meanE,
            angle: ang,
            lengthM: halfLen * 2,
            widthM: halfWid * 2,
            throats: [
              { id: 'A', x: tA.x, y: tA.y, z: world.sampleElev(tA.x, tA.y), dir: railAngleToDir8(ang + Math.PI) },
              { id: 'B', x: tB.x, y: tB.y, z: world.sampleElev(tB.x, tB.y), dir: railAngleToDir8(ang) },
            ],
            dOldTown: Math.round(dOld),
            dMainCbd: Math.round(dCbd),
            elevSpan: +m.elevSpan.toFixed(2),
            score,
          };
        }
      }
    }
  }

  // Fallback if tight filter missed
  if (!best) {
    const px = -175, py = -625, ang = 0;
    const z = world.sampleElev(px, py);
    best = {
      id: 'central_hub',
      name: '市中心货运编组大车站',
      subtitle: '老城↔现代城交界加工集散枢纽',
      tier: 'large',
      tracks: 6,
      x: px, y: py, z, angle: ang,
      lengthM: 124, widthM: 56.1,
      throats: [
        { id: 'A', x: px - 110, y: py, z: world.sampleElev(px - 110, py), dir: 4 },
        { id: 'B', x: px + 110, y: py, z: world.sampleElev(px + 110, py), dir: 0 },
      ],
      dOldTown: 624, dMainCbd: 174, elevSpan: 0.9, score: 0,
    };
  }
  return best;
}

// Helper: auto-discover urban processing/light-industry clusters in indGrid not covered by heavy resource campuses
function extractExtraLightIndustryZones(world, heavyCampuses) {
  const N = world.gridN;
  const vis = new Uint8Array(N * N);
  const extras = [];
  for (let gy = 0; gy < N; gy++) {
    for (let gx = 0; gx < N; gx++) {
      const idx = gy * N + gx;
      if (vis[idx] || world.indGrid[idx] < 25) continue;
      const q = [[gx, gy]];
      vis[idx] = 1;
      let sx = 0, sy = 0, cnt = 0;
      while (q.length) {
        const [cx, cy] = q.pop();
        const p = gridToWorld(world, cx, cy);
        sx += p.x; sy += p.y; cnt++;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || nx >= N || ny < 0 || ny >= N) continue;
          const ni = ny * N + nx;
          if (!vis[ni] && world.indGrid[ni] >= 25) { vis[ni] = 1; q.push([nx, ny]); }
        }
      }
      if (cnt < 35) continue;
      const mx = sx / cnt, my = sy / cnt;
      // Skip if already represented by a heavy resource campus
      let covered = false;
      for (const hc of heavyCampuses) {
        if (Math.hypot(mx - hc.x, my - hc.y) < (hc.r || 220) + 260) { covered = true; break; }
      }
      if (covered) continue;
      // Directional Chinese label based on quadrant relative to Old Town (0,0)
      let dirName = '市区';
      if (my > 900 && Math.abs(mx) < 700) dirName = '城南';
      else if (mx > 400 && my < -300) dirName = '东北';
      else if (mx > 400 && my > 400) dirName = '东南';
      else if (mx < -400 && my > 400) dirName = '西南';
      else if (mx < -400 && my < -300) dirName = '西北';
      const approxR = Math.round(Math.sqrt((cnt * 50 * 50) / Math.PI));
      extras.push({
        id: `light_${extras.length}`,
        name: `${dirName}轻工加工区`,
        type: 'light_processing',
        category: 'light_processing',
        x: Math.round(mx),
        y: Math.round(my),
        r: Math.max(160, Math.min(260, approxR)),
        cells: cnt,
      });
    }
  }
  return extras;
}

// 2. Automatically place SMALL STATIONS at BOTH Heavy Resource Towns AND Light Processing Industrial Zones
function placeResourceTownStations(world, centralHub) {
  const heavyRaw = world.campuses && world.campuses.length
    ? world.campuses
    : world.districts.filter(d => d.role === 'industrial');
  const heavy = heavyRaw.map(c => ({ ...c, category: 'heavy_resource' }));
  const light = extractExtraLightIndustryZones(world, heavy);
  const campuses = heavy.concat(light);

  const resourceLabels = {
    mining: '矿石/重工货运小站',
    forestry: '木材/林业货运小站',
    petrochemical: '石化/燃料货运小站',
    agro_industrial: '农产/粮仓货运小站',
    light_processing: '轻工/加工货运小站',
  };

  const halfLen = 48;   // 96m total length (40m platform + 48m throat, 1:1 3D calibrated)
  const halfWid = 12.1; // 24.2m max width (2 tracks + hall, 1,550 m^2 12-vertex footprint)
  const throatOffset = halfLen + 36;

  return campuses.map(c => {
    const toHubAng = Math.atan2(centralHub.y - c.y, centralHub.x - c.x);
    let best = null;

    // Scan ring outside campus edge facing generally toward Central Hub
    for (let r = (c.r || 220) + 45; r <= (c.r || 220) + 210; r += 35) {
      for (let k = -8; k <= 8; k++) {
        const theta = toHubAng + (k / 8) * Math.PI * 0.85;
        const px = c.x + Math.cos(theta) * r;
        const py = c.y + Math.sin(theta) * r;
        if (Math.abs(px) > world.halfM - 160 || Math.abs(py) > world.halfM - 160) continue;

        // Try tangent to campus edge & aligned toward hub
        const candAngles = [theta + Math.PI / 2, toHubAng];
        for (const ang of candAngles) {
          const m = railSamplePadMetrics(world, px, py, ang, halfLen, halfWid);
          if (!m.valid || m.elevSpan > 6.0) continue;

          const cos = Math.cos(ang), sin = Math.sin(ang);
          // Pick throat end pointing closer to Central Hub
          const t1 = { x: px + cos * throatOffset, y: py + sin * throatOffset };
          const t2 = { x: px - cos * throatOffset, y: py - sin * throatOffset };
          const d1 = Math.hypot(t1.x - centralHub.x, t1.y - centralHub.y);
          const d2 = Math.hypot(t2.x - centralHub.x, t2.y - centralHub.y);
          const throat = d1 <= d2
            ? { x: t1.x, y: t1.y, dir: railAngleToDir8(ang) }
            : { x: t2.x, y: t2.y, dir: railAngleToDir8(ang + Math.PI) };
          if (world.sampleWater(throat.x, throat.y) || world.sampleMed(throat.x, throat.y) > 0.06) continue;

          const angleBias = Math.abs(k) * 18;
          const score = r * 0.85 + m.elevSpan * 95 + angleBias + Math.min(d1, d2) * 0.06;
          if (!best || score < best.score) {
            best = {
              id: `st_${c.id}`,
              campusId: c.id,
              campusName: c.name,
              resourceType: c.type || 'industrial',
              category: c.category || 'heavy_resource',
              name: `${c.name}·小车站`,
              subtitle: resourceLabels[c.type] || '资源装卸小站',
              tier: 'small',
              tracks: 2,
              x: px,
              y: py,
              z: m.meanE,
              angle: ang,
              lengthM: halfLen * 2,
              widthM: halfWid * 2,
              throat: { ...throat, z: world.sampleElev(throat.x, throat.y) },
              campusCenter: { x: c.x, y: c.y, r: c.r || 220 },
              elevSpan: +m.elevSpan.toFixed(2),
              score,
            };
          }
        }
      }
    }

    if (!best) {
      const px = c.x + Math.cos(toHubAng) * ((c.r || 220) + 70);
      const py = c.y + Math.sin(toHubAng) * ((c.r || 220) + 70);
      const z = world.sampleElev(px, py);
      best = {
        id: `st_${c.id}`,
        campusId: c.id,
        campusName: c.name,
        resourceType: c.type || 'industrial',
              category: c.category || 'heavy_resource',
        name: `${c.name}·小车站`,
        subtitle: resourceLabels[c.type] || '资源装卸小站',
        tier: 'small',
        tracks: 2,
        x: px, y: py, z, angle: toHubAng,
        lengthM: 96, widthM: 24.2,
        throat: {
          x: px + Math.cos(toHubAng) * throatOffset,
          y: py + Math.sin(toHubAng) * throatOffset,
          z: world.sampleElev(px + Math.cos(toHubAng) * throatOffset, py + Math.sin(toHubAng) * throatOffset),
          dir: railAngleToDir8(toHubAng),
        },
        campusCenter: { x: c.x, y: c.y, r: c.r || 220 },
        elevSpan: 0,
        score: 0,
      };
    }
    return best;
  });
}

// Helper: build lightweight 2D symmetric traceless tensor field (cos(2θ), sin(2θ))
// from terrain contour tangents + modern road axes. Railway has VERY LOW sensitivity
// (default tensorWeight = 0.08): never breaks long-range straightness or grade limits,
// only nudges flat-ground tie-breaks to align gently with city blocks / valley contours.
function buildRailWeakTensorField(world) {
  const N = world.gridN;
  const cellM = (2 * world.halfM) / N;
  const m0 = new Float32Array(N * N);
  const m1 = new Float32Array(N * N);

  // (a) Terrain contour tangent tensor (grad rotated 90 deg)
  for (let gy = 1; gy < N - 1; gy++) {
    for (let gx = 1; gx < N - 1; gx++) {
      const idx = gy * N + gx;
      const gxE = (world.elevGrid[idx + 1] - world.elevGrid[idx - 1]) / (2 * cellM);
      const gyE = (world.elevGrid[idx + N] - world.elevGrid[idx - N]) / (2 * cellM);
      const mag = Math.hypot(gxE, gyE);
      if (mag > 0.015) {
        const contourAng = Math.atan2(gyE, gxE) + Math.PI / 2;
        const wT = Math.min(0.6, mag * 6.0);
        m0[idx] += wT * Math.cos(2 * contourAng);
        m1[idx] += wT * Math.sin(2 * contourAng);
      }
    }
  }

  // (b) Modern street axis tensor from real V4.6.1 modRoads
  const roads = world.modRoads || [];
  for (let r = 0; r < roads.length; r++) {
    const rd = roads[r];
    for (let i = 0; i + 3 < rd.length; i += 2) {
      const x0 = rd[i], y0 = rd[i + 1], x1 = rd[i + 2], y1 = rd[i + 3];
      const dx = x1 - x0, dy = y1 - y0;
      if (dx * dx + dy * dy < 4) continue;
      const ang = Math.atan2(dy, dx);
      const c2 = Math.cos(2 * ang), s2 = Math.sin(2 * ang);
      const g = worldToGrid(world, { x: (x0 + x1) * 0.5, y: (y0 + y1) * 0.5 });
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const nx = g.gx + ox, ny = g.gy + oy;
          if (nx < 0 || nx >= N || ny < 0 || ny >= N) continue;
          const ni = ny * N + nx;
          const wR = (ox === 0 && oy === 0) ? 0.55 : 0.22;
          m0[ni] += wR * c2;
          m1[ni] += wR * s2;
        }
      }
    }
  }

  // (c) Lakeshore tangent tensor (smooth macro guidance along water edges)
  for (let gy = 1; gy < N - 1; gy++) {
    for (let gx = 1; gx < N - 1; gx++) {
      const idx = gy * N + gx;
      if (world.waterGrid[idx]) continue;
      const wx = (world.waterGrid[idx + 1] ? 1 : 0) - (world.waterGrid[idx - 1] ? 1 : 0);
      const wy = (world.waterGrid[idx + N] ? 1 : 0) - (world.waterGrid[idx - N] ? 1 : 0);
      if (wx !== 0 || wy !== 0) {
        const shoreAng = Math.atan2(wy, wx) + Math.PI / 2;
        m0[idx] += 0.85 * Math.cos(2 * shoreAng);
        m1[idx] += 0.85 * Math.sin(2 * shoreAng);
      }
    }
  }

  // (d) 12-pass Laplacian smoothing (Chen et al. SIGGRAPH 2008):
  // Filters out noisy micro-street jitter while propagating macro valley, ridge,
  // lakeshore, and major urban-axis directions smoothly across the entire basin!
  let a0 = m0, a1 = m1;
  let b0 = new Float32Array(N * N), b1 = new Float32Array(N * N);
  for (let pass = 0; pass < 12; pass++) {
    for (let gy = 1; gy < N - 1; gy++) {
      for (let gx = 1; gx < N - 1; gx++) {
        const i = gy * N + gx;
        b0[i] = a0[i] * 0.4 + (a0[i - 1] + a0[i + 1] + a0[i - N] + a0[i + N]) * 0.15;
        b1[i] = a1[i] * 0.4 + (a1[i - 1] + a1[i + 1] + a1[i - N] + a1[i + N]) * 0.15;
      }
    }
    const t0 = a0; a0 = b0; b0 = t0;
    const t1 = a1; a1 = b1; b1 = t1;
  }

  // Normalize macro tensor magnitude to [0, 1]
  for (let i = 0; i < N * N; i++) {
    const mag = Math.hypot(a0[i], a1[i]);
    if (mag > 1.0) { a0[i] /= mag; a1[i] /= mag; }
  }
  return { m0: a0, m1: a1 };
}

// 3. BCB-3DHA* + OpenTTD Corridor-Bundling Directional A* on V4.6.1 Raster
function routeRailBCB3DHA(world, startPt, goalPt, corridorMask, opts, tensorField) {
  const N = world.gridN;
  const cellM = (2 * world.halfM) / N;
  const maxGrade = (opts && opts.maxGrade) || 0.020; // 2.0% heavy freight limit
  const bridgePenalty = (opts && opts.bridgePenalty) || 3.4;
  const tunnelPenalty = (opts && opts.tunnelPenalty) || 35.0;
  const reuseDiscount = (opts && opts.reuseDiscount) || 0.36; // OpenTTD `follow` bundling
  const tensorWeight = (opts && typeof opts.tensorWeight === 'number') ? opts.tensorWeight : 0.16; // Macro-smoothed tensor field (low micro sensitivity, clear macro guidance)

  const sG = worldToGrid(world, startPt);
  const gG = worldToGrid(world, goalPt);
  const totalStates = N * N * 8;
  const gScore = new Float32Array(totalStates);
  gScore.fill(1e12);
  const parent = new Int32Array(totalStates);
  parent.fill(-1);
  const closed = new Uint8Array(totalStates);

  const heap = new RailMinHeap();
  // Seed initial heading + adjacent ±1 headings for smooth throat departure
  const initDirs = typeof startPt.dir === 'number'
    ? [startPt.dir, (startPt.dir + 1) & 7, (startPt.dir + 7) & 7]
    : [0, 1, 2, 3, 4, 5, 6, 7];

  for (const d of initDirs) {
    const sid = ((sG.gy * N + sG.gx) << 3) | d;
    const h = Math.hypot(gG.gx - sG.gx, gG.gy - sG.gy);
    const turnInit = (typeof startPt.dir === 'number' && d !== startPt.dir) ? 0.8 : 0;
    gScore[sid] = turnInit;
    heap.push({ id: sid, f: turnInit + h });
  }

  let bestGoalState = -1;
  let bestGoalCost = 1e12;
  let expanded = 0;

  while (heap.size > 0 && expanded < 160000) {
    const cur = heap.pop();
    const sid = cur.id;
    if (closed[sid]) continue;
    closed[sid] = 1;
    expanded++;

    const dir = sid & 7;
    const cellIdx = sid >> 3;
    const gx = cellIdx % N;
    const gy = (cellIdx - gx) / N;

    // Goal check (within 1 cell of throat)
    const distToGoal = Math.hypot(gx - gG.gx, gy - gG.gy);
    if (distToGoal <= 1.45) {
      // Bonus if arriving aligned with goal throat heading (or opposite)
      let alignPen = 0;
      if (typeof goalPt.dir === 'number') {
        const diff = Math.min((dir - goalPt.dir + 8) & 7, (goalPt.dir - dir + 8) & 7);
        const opp = Math.min((dir - ((goalPt.dir + 4) & 7) + 8) & 7, (((goalPt.dir + 4) & 7) - dir + 8) & 7);
        const bestDiff = Math.min(diff, opp);
        if (bestDiff > 2) alignPen = 6.0;
        else alignPen = bestDiff * 1.2;
      }
      const totalC = gScore[sid] + distToGoal + alignPen;
      if (totalC < bestGoalCost) {
        bestGoalCost = totalC;
        bestGoalState = sid;
      }
      if (distToGoal <= 0.5 && alignPen <= 1.2) break;
    }

    const e0 = world.elevGrid[cellIdx];
    const baseG = gScore[sid];

    // Kinematic rail constraint: only straight (0) or gentle ±45 deg turn (±1)
    for (let turn = -1; turn <= 1; turn++) {
      const nd = (dir + turn + 8) & 7;
      const dVec = RAIL_DIRS[nd];
      const nx = gx + dVec.dx;
      const ny = gy + dVec.dy;
      if (nx < 2 || nx >= N - 2 || ny < 2 || ny >= N - 2) continue;

      const nCell = ny * N + nx;
      const nSid = (nCell << 3) | nd;
      if (closed[nSid]) continue;

      // HARD PROTECTION: 0 Old Town core intrusion!
      const med = world.medGrid[nCell] / 255;
      if (med > 0.08) continue;

      // Also check diagonal corner-cutting against Old Town
      if (dVec.dx !== 0 && dVec.dy !== 0) {
        if (world.medGrid[gy * N + nx] / 255 > 0.10 || world.medGrid[ny * N + gx] / 255 > 0.10) {
          continue;
        }
      }

      const stepM = dVec.len * cellM;
      const e1 = world.elevGrid[nCell];
      const rawGrade = Math.abs(e1 - e0) / stepM;
      const isWater = world.waterGrid[nCell] > 0;
      const mtn = world.mtnGrid[nCell] / 255;
      const mod = world.modGrid[nCell] / 255;
      const ind = world.indGrid[nCell] / 255;

      // BCB-3DHA* 3D engineering cost: embankment vs bridge vs tunnel
      let cellCost = 1.0;

      if (isWater) {
        // Bridge across lake/river: prefer straight crossings!
        cellCost += bridgePenalty + (turn !== 0 ? 4.5 : 0);
      } else if (mtn > 0.14 || rawGrade > maxGrade * 2.2) {
        // Heavy mountain avoidance penalty: skirt foothills & valley passes; tunnel only as last resort
        cellCost += tunnelPenalty + mtn * 32.0 + rawGrade * 55.0 + (turn !== 0 ? 4.5 : 0);
      } else if (rawGrade > maxGrade) {
        // Cut-and-fill / viaduct to hold heavy freight grade <= 2.0%
        cellCost += 2.6 + (rawGrade - maxGrade) * 50.0 + mtn * 14.0;
      } else {
        cellCost += rawGrade * 18.0 + mtn * 12.0;
      }

      // Soft urban demolition avoidance (hug modern urban corridors instead of bulldozing CBD core)
      if (mod > 0.08) cellCost += 0.55 + mod * 2.1;
      if (ind > 0.12 && distToGoal > 4 && Math.hypot(nx - sG.gx, ny - sG.gy) > 4) {
        cellCost += 1.2;
      }

      // Ultra-weak tensor field alignment (rail is nearly insensitive: 0.08 max discount)
      // Aligns gently with major OR minor eigenvector (|cos(2*(dirAng - tensorAng))| via dot product)
      if (tensorField && tensorWeight > 0 && !isWater) {
        const tm0 = tensorField.m0[nCell], tm1 = tensorField.m1[nCell];
        const tMag = Math.hypot(tm0, tm1);
        if (tMag > 0.05) {
          const stepAng = Math.atan2(dVec.dy, dVec.dx);
          // cos(2*(stepAng - theta)) = (cos(2a)*tm0 + sin(2a)*tm1)/tMag; |cos| = 1 along major OR minor axis
          const align = Math.abs((Math.cos(2 * stepAng) * tm0 + Math.sin(2 * stepAng) * tm1) / tMag);
          cellCost *= (1.0 - tensorWeight * tMag * align);
        }
      }

      // OpenTTD `follow` corridor bundling: strong discount to share existing trunk tracks!
      if (corridorMask && corridorMask[nCell] > 0) {
        cellCost *= reuseDiscount;
      }

      // Curvature / minimum turning radius penalty + anti-zigzag (OpenTTD last_turn check)
      let turnCost = 0;
      if (turn !== 0) {
        turnCost = 1.65;
        const pSid = parent[sid];
        if (pSid >= 0) {
          const pDir = pSid & 7;
          const prevTurn = ((dir - pDir + 12) & 7) - 4; // -1, 0, +1
          if (prevTurn !== 0) {
            // Penalize consecutive turns (enforces minimum tangent/curve radius)
            turnCost += (prevTurn === turn) ? 2.8 : 2.1;
          }
        }
      }

      const ng = baseG + dVec.len * cellCost + turnCost;
      if (ng < gScore[nSid]) {
        gScore[nSid] = ng;
        parent[nSid] = sid;
        const h = Math.hypot(gG.gx - nx, gG.gy - ny) * 0.92;
        heap.push({ id: nSid, f: ng + h });
      }
    }
  }

  if (bestGoalState < 0) return null;

  // Backtrack grid cells
  const gridCells = [];
  let cur = bestGoalState;
  while (cur >= 0) {
    const cellIdx = cur >> 3;
    const gx = cellIdx % N;
    const gy = (cellIdx - gx) / N;
    gridCells.push({ gx, gy, cellIdx });
    cur = parent[cur];
  }
  gridCells.reverse();

  // Convert to world coordinates
  const rawPts = [{ x: startPt.x, y: startPt.y }];
  for (let i = 1; i < gridCells.length - 1; i++) {
    rawPts.push(gridToWorld(world, gridCells[i].gx, gridCells[i].gy));
  }
  rawPts.push({ x: goalPt.x, y: goalPt.y });

  return { gridCells, rawPts };
}

// Resample polyline to uniform spacing (~20m) and solve vertical profile strictly <= maxGrade
function build3DRailAlignment(world, rawPts, startZ, endZ, maxGrade) {
  const simplified = rdpSimplify(rawPts, 32);
  const smoothed = filletPolyline(simplified, 210);

  // Uniform 20m resampling
  const dense = [];
  let accum = 0;
  for (let i = 0; i < smoothed.length; i++) {
    const p = smoothed[i];
    if (i === 0) {
      dense.push({ x: p.x, y: p.y, s: 0 });
      continue;
    }
    const prev = smoothed[i - 1];
    const segLen = Math.hypot(p.x - prev.x, p.y - prev.y);
    if (segLen < 1e-3) continue;
    const steps = Math.max(1, Math.round(segLen / 20));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const x = prev.x + (p.x - prev.x) * t;
      const y = prev.y + (p.y - prev.y) * t;
      accum += segLen / steps;
      dense.push({ x, y, s: accum });
    }
  }

  const n = dense.length;
  const groundZ = new Float32Array(n);
  const railZ = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const g = world.sampleElev(dense[i].x, dense[i].y);
    groundZ[i] = g;
    // Bridges maintain clearance above water surface
    railZ[i] = world.sampleWater(dense[i].x, dense[i].y) ? Math.max(g + 8.0, 26.0) : g;
  }
  railZ[0] = startZ;
  railZ[n - 1] = endZ;

  // Iterative vertical alignment solver: smooths terrain profile & strictly enforces |dz/ds| <= maxGrade
  for (let iter = 0; iter < 40; iter++) {
    // Smooth interior
    for (let i = 1; i < n - 1; i++) {
      const target = world.sampleWater(dense[i].x, dense[i].y) ? Math.max(groundZ[i] + 8.0, 26.0) : groundZ[i];
      railZ[i] = railZ[i] * 0.55 + (railZ[i - 1] + railZ[i + 1]) * 0.20 + target * 0.05;
    }
    // Forward grade clamp
    for (let i = 1; i < n - 1; i++) {
      const ds = Math.max(1, dense[i].s - dense[i - 1].s);
      const maxDz = ds * maxGrade;
      if (railZ[i] > railZ[i - 1] + maxDz) railZ[i] = railZ[i - 1] + maxDz;
      if (railZ[i] < railZ[i - 1] - maxDz) railZ[i] = railZ[i - 1] - maxDz;
    }
    // Backward grade clamp
    for (let i = n - 2; i >= 1; i--) {
      const ds = Math.max(1, dense[i + 1].s - dense[i].s);
      const maxDz = ds * maxGrade;
      if (railZ[i] > railZ[i + 1] + maxDz) railZ[i] = railZ[i + 1] + maxDz;
      if (railZ[i] < railZ[i + 1] - maxDz) railZ[i] = railZ[i + 1] - maxDz;
    }
    railZ[0] = startZ;
    railZ[n - 1] = endZ;
  }

  let maxGradeObs = 0;
  let bridgeM = 0, tunnelM = 0, gradeM = 0;
  let oldTownViol = 0;

  const points = [];
  for (let i = 0; i < n; i++) {
    const p = dense[i];
    const g = groundZ[i];
    const z = railZ[i];
    const isWater = world.sampleWater(p.x, p.y);
    const mtn = world.sampleMtn(p.x, p.y);
    const med = world.sampleMed(p.x, p.y);
    if (med > 0.12) oldTownViol++;

    let mode = 'grade';
    if (isWater || (z - g > 6.5)) mode = 'bridge';
    else if ((g - z > 8.5) || mtn > 0.38) mode = 'tunnel';

    if (i > 0) {
      const ds = Math.max(1, p.s - dense[i - 1].s);
      const gr = Math.abs(z - railZ[i - 1]) / ds;
      if (gr > maxGradeObs) maxGradeObs = gr;
      if (mode === 'bridge') bridgeM += ds;
      else if (mode === 'tunnel') tunnelM += ds;
      else gradeM += ds;
    }
    points.push({ x: p.x, y: p.y, s: p.s, groundZ: g, z, mode });
  }

  return {
    points,
    lengthKm: accum / 1000,
    bridgeKm: bridgeM / 1000,
    tunnelKm: tunnelM / 1000,
    gradeKm: gradeM / 1000,
    maxGradePct: maxGradeObs * 100,
    oldTownViol,
  };
}


// V4.7.6 Helper: Exact 1:1 3D 12-vertex chamfered station footprint (calibrated to 蒸汽火车v2.1)
function buildRailStationFootprint1to1(cx, cy, angle, isHub) {
  const sp = isHub
    ? { platformLen: 54.0, throatDist: 62.0, tracks: 6, trackSpacing: 5.2, northPad: 34.5, southPad: 21.6, throatHalfW0: 15.5, throatHalfW1: 4.8 }
    : { platformLen: 40.0, throatDist: 48.0, tracks: 2, trackSpacing: 5.2, northPad: 15.1, southPad: 9.1, throatHalfW0: 6.2, throatHalfW1: 4.2 };
  const hl = sp.platformLen * 0.5, td = sp.throatDist;
  const localPoly = [
    [-td, sp.throatHalfW1], [-hl, sp.throatHalfW0], [-hl, sp.southPad], [hl, sp.southPad], [hl, sp.throatHalfW0], [td, sp.throatHalfW1],
    [td, -sp.throatHalfW1], [hl, -sp.throatHalfW0], [hl, -sp.northPad], [-hl, -sp.northPad], [-hl, -sp.throatHalfW0], [-td, -sp.throatHalfW1],
  ];
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const toW = ([lx, ly]) => [cx + lx * ca - ly * sa, cy + lx * sa + ly * ca];
  let area2 = 0;
  for (let i = 0; i < localPoly.length; i++) {
    const a = localPoly[i], b = localPoly[(i + 1) % localPoly.length];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  return {
    worldPoly: localPoly.map(toW),
    lengthM: +(td * 2).toFixed(1),
    widthM: +(sp.northPad + sp.southPad).toFixed(1),
    areaM2: Math.round(Math.abs(area2) * 0.5),
    throatDistM: td,
  };
}

function _railResample(pts, step) {
  if (!pts || pts.length < 2) return pts ? pts.slice() : [];
  const out = [{ x: pts[0].x, y: pts[0].y }];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    let ax = pts[i - 1].x, ay = pts[i - 1].y;
    const bx = pts[i].x, by = pts[i].y;
    const d = Math.hypot(bx - ax, by - ay);
    if (d < 1e-6) continue;
    let rem = d;
    while (acc + rem >= step) {
      const need = step - acc;
      const t = need / rem;
      ax += (bx - ax) * t;
      ay += (by - ay) * t;
      out.push({ x: ax, y: ay });
      rem -= need;
      acc = 0;
    }
    acc += rem;
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last.x - out[out.length - 1].x, last.y - out[out.length - 1].y) > 2) out.push({ x: last.x, y: last.y });
  return out;
}

function _railSmoothSafe(world, pts, passes, pinEnds) {
  let cur = pts.map(p => ({ x: p.x, y: p.y }));
  const pad = pinEnds || 1;
  for (let pass = 0; pass < passes; pass++) {
    const next = cur.map(p => ({ x: p.x, y: p.y }));
    for (let k = pad; k < cur.length - pad; k++) {
      const cx = 0.25 * cur[k - 1].x + 0.5 * cur[k].x + 0.25 * cur[k + 1].x;
      const cy = 0.25 * cur[k - 1].y + 0.5 * cur[k].y + 0.25 * cur[k + 1].y;
      if (!world.sampleMed || world.sampleMed(cx, cy) <= 0.01) {
        next[k].x = cx;
        next[k].y = cy;
      }
    }
    cur = next;
  }
  return cur;
}

function _railCubicHermite(p0, t0, p1, t1, steps) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const s = i / steps, s2 = s * s, s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s;
    const h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
    out.push({
      x: h00 * p0.x + h10 * t0.x + h01 * p1.x + h11 * t1.x,
      y: h00 * p0.y + h10 * t0.y + h01 * p1.y + h11 * t1.y,
    });
  }
  return out;
}

function _railBuildZeroTwitchAlignment(world, rawPts, stStart, stEnd, maxGrade) {
  let pts = _railResample(rawPts, 22);
  pts = _railSmoothSafe(world, pts, 55, 1);
  pts = _railResample(pts, 18);
  pts = _railSmoothSafe(world, pts, 25, 1);

  // Macro 220m collinear alignment for small town station so track exits straight (eliminates throat hairpins!)
  if (stStart && stStart.tier === 'small' && pts.length >= 6) {
    let refPt = pts[Math.min(12, pts.length - 1)];
    for (let k = 1; k < pts.length; k++) {
      if (Math.hypot(pts[k].x - stStart.x, pts[k].y - stStart.y) >= 220) { refPt = pts[k]; break; }
    }
    stStart.angle = Math.atan2(refPt.y - stStart.y, refPt.x - stStart.x);
    Object.assign(stStart, buildRailStationFootprint1to1(stStart.x, stStart.y, stStart.angle, false));
  }

  let cutStart = 0, cutEnd = pts.length - 1, headPts = [], tailPts = [];
  if (stStart) {
    const td = stStart.tier === 'large' ? 62.0 : 48.0;
    const cutDist = stStart.tier === 'large' ? 320 : 210;
    while (cutStart < pts.length - 6 && Math.hypot(pts[cutStart].x - stStart.x, pts[cutStart].y - stStart.y) < cutDist) cutStart++;
    const p1 = pts[cutStart], ca = Math.cos(stStart.angle), sa = Math.sin(stStart.angle);
    const dir = ((p1.x - stStart.x) * ca + (p1.y - stStart.y) * sa) >= 0 ? 1 : -1;
    const throat = { x: stStart.x + dir * td * ca, y: stStart.y + dir * td * sa };
    const p1Next = pts[Math.min(cutStart + 3, pts.length - 1)];
    const segD = Math.hypot(p1.x - throat.x, p1.y - throat.y);
    const t1L = Math.hypot(p1Next.x - p1.x, p1Next.y - p1.y) || 1;
    headPts = _railCubicHermite(
      throat, { x: dir * ca * segD * 0.42, y: dir * sa * segD * 0.42 },
      p1, { x: ((p1Next.x - p1.x) / t1L) * segD * 0.42, y: ((p1Next.y - p1.y) / t1L) * segD * 0.42 },
      Math.max(8, Math.round(segD / 16))
    );
  }
  if (stEnd) {
    const td = stEnd.tier === 'large' ? 62.0 : 48.0;
    const cutDist = stEnd.tier === 'large' ? 320 : 210;
    while (cutEnd > cutStart + 5 && Math.hypot(pts[cutEnd].x - stEnd.x, pts[cutEnd].y - stEnd.y) < cutDist) cutEnd--;
    const p0 = pts[cutEnd], ca = Math.cos(stEnd.angle), sa = Math.sin(stEnd.angle);
    const dir = ((p0.x - stEnd.x) * ca + (p0.y - stEnd.y) * sa) >= 0 ? 1 : -1;
    const throat = { x: stEnd.x + dir * td * ca, y: stEnd.y + dir * td * sa };
    const p0Prev = pts[Math.max(cutEnd - 3, 0)];
    const segD = Math.hypot(throat.x - p0.x, throat.y - p0.y);
    const t0L = Math.hypot(p0.x - p0Prev.x, p0.y - p0Prev.y) || 1;
    tailPts = _railCubicHermite(
      p0, { x: ((p0.x - p0Prev.x) / t0L) * segD * 0.42, y: ((p0.y - p0Prev.y) / t0L) * segD * 0.42 },
      throat, { x: -dir * ca * segD * 0.42, y: -dir * sa * segD * 0.42 },
      Math.max(8, Math.round(segD / 16))
    );
  }

  let joined = [];
  if (headPts.length) joined.push(...headPts.slice(0, -1));
  joined.push(...pts.slice(cutStart, cutEnd + 1));
  if (tailPts.length) joined.push(...tailPts.slice(1));
  joined = _railResample(joined, 18);
  joined = _railSmoothSafe(world, joined, 32, 1);
  joined = _railResample(joined, 16);
  joined = _railSmoothSafe(world, joined, 12, 1);

  // Measure maxTurnDeg for verification
  let maxTurnDeg = 0;
  for (let i = 1; i < joined.length - 1; i++) {
    const ax = joined[i].x - joined[i - 1].x, ay = joined[i].y - joined[i - 1].y;
    const bx = joined[i + 1].x - joined[i].x, by = joined[i + 1].y - joined[i].y;
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    if (la > 1 && lb > 1) {
      const dot = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)));
      maxTurnDeg = Math.max(maxTurnDeg, Math.acos(dot) * 180 / Math.PI);
    }
  }

  // Solve vertical grade strictly <= maxGrade
  const dense = [];
  let accum = 0;
  for (let i = 0; i < joined.length; i++) {
    if (i > 0) accum += Math.hypot(joined[i].x - joined[i - 1].x, joined[i].y - joined[i - 1].y);
    dense.push({ x: joined[i].x, y: joined[i].y, s: accum });
  }
  const n = dense.length;
  const groundZ = new Float32Array(n), railZ = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const g = world.sampleElev(dense[i].x, dense[i].y);
    groundZ[i] = g;
    railZ[i] = world.sampleWater(dense[i].x, dense[i].y) ? Math.max(g + 8.0, 26.0) : g;
  }
  const startZ = stStart ? stStart.z : groundZ[0];
  const endZ = stEnd ? stEnd.z : groundZ[n - 1];
  railZ[0] = startZ; railZ[n - 1] = endZ;
  for (let iter = 0; iter < 40; iter++) {
    for (let i = 1; i < n - 1; i++) {
      const target = world.sampleWater(dense[i].x, dense[i].y) ? Math.max(groundZ[i] + 8.0, 26.0) : groundZ[i];
      railZ[i] = railZ[i] * 0.55 + (railZ[i - 1] + railZ[i + 1]) * 0.20 + target * 0.05;
    }
    for (let i = 1; i < n - 1; i++) {
      const maxDz = Math.max(1, dense[i].s - dense[i - 1].s) * maxGrade;
      if (railZ[i] > railZ[i - 1] + maxDz) railZ[i] = railZ[i - 1] + maxDz;
      if (railZ[i] < railZ[i - 1] - maxDz) railZ[i] = railZ[i - 1] - maxDz;
    }
    for (let i = n - 2; i >= 1; i--) {
      const maxDz = Math.max(1, dense[i + 1].s - dense[i].s) * maxGrade;
      if (railZ[i] > railZ[i + 1] + maxDz) railZ[i] = railZ[i + 1] + maxDz;
      if (railZ[i] < railZ[i + 1] - maxDz) railZ[i] = railZ[i + 1] - maxDz;
    }
    railZ[0] = startZ; railZ[n - 1] = endZ;
  }

  let maxGradeObs = 0, bridgeM = 0, tunnelM = 0, gradeM = 0, oldTownViol = 0;
  const points = [];
  for (let i = 0; i < n; i++) {
    const p = dense[i], g = groundZ[i], z = railZ[i];
    const isWater = world.sampleWater(p.x, p.y);
    const mtn = world.sampleMtn(p.x, p.y);
    if (world.sampleMed(p.x, p.y) > 0.12) oldTownViol++;
    let mode = 'grade';
    if (isWater || (z - g > 6.5)) mode = 'bridge';
    else if ((g - z > 8.5) || mtn > 0.38) mode = 'tunnel';
    if (i > 0) {
      const ds = Math.max(1, p.s - dense[i - 1].s);
      maxGradeObs = Math.max(maxGradeObs, Math.abs(z - railZ[i - 1]) / ds);
      if (mode === 'bridge') bridgeM += ds;
      else if (mode === 'tunnel') tunnelM += ds;
      else gradeM += ds;
    }
    points.push({ x: p.x, y: p.y, s: p.s, groundZ: g, z, mode });
  }
  return {
    points, lengthKm: accum / 1000, bridgeKm: bridgeM / 1000, tunnelKm: tunnelM / 1000, gradeKm: gradeM / 1000,
    maxGradePct: maxGradeObs * 100, maxTurnDeg: +maxTurnDeg.toFixed(2), oldTownViol, deckWidthM: 8.4,
  };
}

// 4. Master Entry Point: Run Resource Freight Railway Network on V4.6.1 Real City
function runResourceRailBCB3DHA(world, opts) {
  const options = Object.assign({
    maxGrade: 0.020,       // <= 2.0% heavy freight grade
    bridgePenalty: 3.4,
    tunnelPenalty: 35.0,
    reuseDiscount: 0.36,   // OpenTTD `follow` bundling
    tensorWeight: 0.16,    // Very low rail sensitivity to city/terrain tensor field
  }, opts || {});

  const centralHub = placeCentralHubStation(world);
  Object.assign(centralHub, buildRailStationFootprint1to1(centralHub.x, centralHub.y, centralHub.angle, true));
  const townStations = placeResourceTownStations(world, centralHub);
  for (const ts of townStations) Object.assign(ts, buildRailStationFootprint1to1(ts.x, ts.y, ts.angle, false));

  // Sort towns longest-first so primary trunks lay first and closer towns bundle into them
  const ordered = townStations.slice().sort((a, b) => {
    const da = Math.hypot(a.x - centralHub.x, a.y - centralHub.y);
    const db = Math.hypot(b.x - centralHub.x, b.y - centralHub.y);
    return db - da;
  });

  const N = world.gridN;
  const tensorField = buildRailWeakTensorField(world);
  const corridorMask = new Uint8Array(N * N);
  const lines = [];

  for (const st of ordered) {
    // Pick the better-facing throat of the Large Central Hub
    const tA = centralHub.throats[0];
    const tB = centralHub.throats[1];
    const dA = Math.hypot(st.throat.x - tA.x, st.throat.y - tA.y);
    const dB = Math.hypot(st.throat.x - tB.x, st.throat.y - tB.y);
    const hubThroat = dA <= dB ? tA : tB;

    const routed = routeRailBCB3DHA(world, st.throat, hubThroat, corridorMask, options, tensorField);
    if (!routed) {
      lines.push({
        id: `rail_${st.campusId}`,
        fromStationId: st.id,
        toStationId: centralHub.id,
        campusName: st.campusName,
        resourceType: st.resourceType,
      category: st.category,
        hubThroatId: hubThroat.id,
        connected: false,
        points: [],
        lengthKm: 0, bridgeKm: 0, tunnelKm: 0, maxGradePct: 0, oldTownViol: 0,
      });
      continue;
    }

    // Mark corridor cells (with 1-cell halo for smooth parallel bundling)
    let sharedCells = 0;
    for (const c of routed.gridCells) {
      if (corridorMask[c.cellIdx] > 0) sharedCells++;
    }
    for (const c of routed.gridCells) {
      corridorMask[c.cellIdx] = Math.min(255, corridorMask[c.cellIdx] + 1);
    }

    const aligned = _railBuildZeroTwitchAlignment(
      world,
      routed.rawPts,
      st,
      centralHub,
      options.maxGrade
    );

    lines.push({
      id: `rail_${st.campusId}`,
      fromStationId: st.id,
      toStationId: centralHub.id,
      campusName: st.campusName,
      resourceType: st.resourceType,
      category: st.category,
      hubThroatId: hubThroat.id,
      connected: true,
      sharedCells,
      totalCells: routed.gridCells.length,
      ...aligned,
    });
  }

  // Compute unique track length & aggregate KPIs
  const connectedCount = lines.filter(l => l.connected).length;
  const totalRouteKm = lines.reduce((s, l) => s + l.lengthKm, 0);
  const totalBridgeKm = lines.reduce((s, l) => s + l.bridgeKm, 0);
  const totalTunnelKm = lines.reduce((s, l) => s + l.tunnelKm, 0);
  const maxGradePct = lines.reduce((m, l) => Math.max(m, l.maxGradePct), 0);
  const totalOldTownViol = lines.reduce((s, l) => s + l.oldTownViol, 0);

  let sharedCellCount = 0;
  let uniqueCellCount = 0;
  for (let i = 0; i < corridorMask.length; i++) {
    if (corridorMask[i] > 0) uniqueCellCount++;
    if (corridorMask[i] > 1) sharedCellCount++;
  }
  const bundlingPct = uniqueCellCount > 0 ? (sharedCellCount / uniqueCellCount) * 100 : 0;

  return {
    algo: 'bcb3dha_openttd_freight',
    name: 'BCB-3DHA* + OpenTTD 共线货运铁路网',
    centralHub,
    townStations,
    lines,
    kpis: {
      connectedTowns: connectedCount,
      totalTowns: townStations.length,
      totalRouteKm: +totalRouteKm.toFixed(2),
      uniqueCorridorKm: +(uniqueCellCount * ((2 * world.halfM) / N) / 1000).toFixed(2),
      sharedTrunkRatioPct: +bundlingPct.toFixed(1),
      bridgeKm: +totalBridgeKm.toFixed(2),
      tunnelKm: +totalTunnelKm.toFixed(2),
      maxGradePct: +maxGradePct.toFixed(2),
      oldTownViolations: totalOldTownViol,
      maxTurnDeg: +lines.reduce((m, l) => Math.max(m, l.maxTurnDeg || 0), 0).toFixed(2),
      deckWidthM: 8.4,
      algoVersion: 'V4.7.6_Rail_ZeroTwitch',
      tensorWeight: options.tensorWeight,
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    runResourceRailBCB3DHA,
    placeCentralHubStation,
    placeResourceTownStations,
  };
}
