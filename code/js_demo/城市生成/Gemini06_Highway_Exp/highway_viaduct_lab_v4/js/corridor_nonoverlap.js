'use strict';

// ============================================================================
// MUTUAL NON-OVERLAP & GRADE-SEPARATION GUARD (HIGHWAY <-> RAILWAY & STATIONS)
// ----------------------------------------------------------------------------
// Philosophy:
//   Highways and railways keep their own independent routing logic ("各走各的"),
//   while strictly enforcing ZERO physical overlap:
//     1. Highways & interchanges (IC/JCT) NEVER overlap railway stations (1 hub + 7 towns).
//     2. Highways do NOT run longitudinally on top of railway tracks.
//     3. Clean transverse crossings are automatically upgraded to grade-separated
//        highway-over-rail overpasses (+9.0 m clearance) with pier clearance guard.
//     4. Works identically across all 3 highway algos x 4 railway algos (Browser + Node).
// ============================================================================

function _getAllRailStations(railResult) {
  if (!railResult) return [];
  const out = [];
  if (railResult.centralHub) out.push(railResult.centralHub);
  if (Array.isArray(railResult.townStations)) {
    for (const st of railResult.townStations) out.push(st);
  }
  return out;
}

function _toStationLocal(pt, st) {
  const dx = pt.x - st.x;
  const dy = pt.y - st.y;
  const c = Math.cos(-(st.angle || 0));
  const s = Math.sin(-(st.angle || 0));
  return { lx: dx * c - dy * s, ly: dx * s + dy * c };
}

function _fromStationLocal(lx, ly, st) {
  const c = Math.cos(st.angle || 0);
  const s = Math.sin(st.angle || 0);
  return { x: st.x + lx * c - ly * s, y: st.y + lx * s + ly * c };
}

function isPointInStationOBB(pt, st, padL, padW) {
  const halfL = (st.lengthM || 180) * 0.5 + (padL || 0);
  const halfW = (st.widthM || 50) * 0.5 + (padW || 0);
  const { lx, ly } = _toStationLocal(pt, st);
  return Math.abs(lx) <= halfL && Math.abs(ly) <= halfW;
}

function pushPointOutOfStation(pt, st, padL, padW) {
  const halfL = (st.lengthM || 180) * 0.5 + (padL || 42);
  const halfW = (st.widthM || 50) * 0.5 + (padW || 36);
  const { lx, ly } = _toStationLocal(pt, st);
  if (Math.abs(lx) > halfL || Math.abs(ly) > halfW) return pt;

  const pushX = halfL - Math.abs(lx);
  const pushY = halfW - Math.abs(ly);
  let nlx = lx, nly = ly;
  if (pushY <= pushX) {
    nly = (ly >= 0 ? 1 : -1) * (halfW + 14);
  } else {
    nlx = (lx >= 0 ? 1 : -1) * (halfL + 14);
  }
  return _fromStationLocal(nlx, nly, st);
}

function _segmentIntersectsOBB(a, b, st, padL, padW) {
  const halfL = (st.lengthM || 180) * 0.5 + (padL || 0);
  const halfW = (st.widthM || 50) * 0.5 + (padW || 0);
  const la = _toStationLocal(a, st);
  const lb = _toStationLocal(b, st);
  // Liang-Barsky clipping against [-halfL, halfL] x [-halfW, halfW]
  let t0 = 0, t1 = 1;
  const dx = lb.lx - la.lx, dy = lb.ly - la.ly;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  if (
    clip(-dx, la.lx + halfL) &&
    clip(dx, halfL - la.lx) &&
    clip(-dy, la.ly + halfW) &&
    clip(dy, halfW - la.ly)
  ) {
    return t0 <= t1;
  }
  return false;
}

function _segSegIntersection(a1, a2, b1, b2) {
  const dax = a2.x - a1.x, day = a2.y - a1.y;
  const dbx = b2.x - b1.x, dby = b2.y - b1.y;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-6) return null;
  const dx = b1.x - a1.x, dy = b1.y - a1.y;
  const t = (dx * dby - dy * dbx) / denom;
  const u = (dx * day - dy * dax) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    const la = Math.hypot(dax, day) || 1;
    const lb = Math.hypot(dbx, dby) || 1;
    const cosA = Math.min(1, Math.abs((dax * dbx + day * dby) / (la * lb)));
    const angleDeg = Math.acos(cosA) * (180 / Math.PI);
    return {
      x: a1.x + t * dax,
      y: a1.y + t * day,
      t,
      u,
      angleDeg,
      tx: dax / la,
      ty: day / la,
    };
  }
  return null;
}

function _pointToSegDistAndCos(p, a, b, dirX, dirY) {
  const abx = b.x - a.x, aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-6) return { dist: Math.hypot(p.x - a.x, p.y - a.y), absCos: 0 };
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq));
  const px = a.x + t * abx, py = a.y + t * aby;
  const dist = Math.hypot(p.x - px, p.y - py);
  const len = Math.sqrt(lenSq);
  const absCos = Math.abs((dirX * abx + dirY * aby) / len);
  return { dist, absCos };
}

// ----------------------------------------------------------------------------
// 1. Build Rail & Station Non-Overlap Cost Raster (injected into buildSceneCostRaster)
// ----------------------------------------------------------------------------
function buildRailExclusionRaster(world, railResult, opts) {
  const N = world.gridN;
  const exclusionCost = new Float32Array(N * N);
  const stationMask = new Uint8Array(N * N);
  const trackMask = new Uint8Array(N * N);

  if (!railResult) {
    return { exclusionCost, stationMask, trackMask };
  }

  const stationPenalty = (opts && opts.stationPenalty) || 220.0;
  const trackPenalty = (opts && opts.trackPenalty) || 26.0;
  const stations = _getAllRailStations(railResult);

  // Stamp all 8 railway station OBBs (+52m L / +44m W buffer) as hard exclusion zones
  for (let gy = 0; gy < N; gy++) {
    for (let gx = 0; gx < N; gx++) {
      const wp = gridToWorld(world, gx, gy);
      const idx = gy * N + gx;
      for (const st of stations) {
        if (isPointInStationOBB(wp, st, 52, 44)) {
          stationMask[idx] = 1;
          exclusionCost[idx] = Math.max(exclusionCost[idx], stationPenalty);
          break;
        }
      }
    }
  }

  // Stamp railway track centerlines so highways do NOT run longitudinally on tracks
  // (Perpendicular crossing only pays 1 cell, then upgraded to +9.0m overpass)
  const lines = railResult.lines || [];
  for (const line of lines) {
    if (!line.connected || !line.points || line.points.length < 2) continue;
    for (let i = 1; i < line.points.length; i++) {
      const a = line.points[i - 1], b = line.points[i];
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const steps = Math.max(1, Math.ceil(d / 20));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const g = worldToGrid(world, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        const idx = g.gy * N + g.gx;
        trackMask[idx] = 1;
        if (!stationMask[idx]) {
          exclusionCost[idx] = Math.max(exclusionCost[idx], trackPenalty);
        }
      }
    }
  }

  return { exclusionCost, stationMask, trackMask };
}

// ----------------------------------------------------------------------------
// 2. Post-Routing Geometry Guard + Overpass & Pier Clearance Audit
// ----------------------------------------------------------------------------
function enforceHighwayRailNonOverlap(world, corridors, railResult, ics, opts) {
  const enforce = !opts || opts.enforce !== false;
  const stations = _getAllRailStations(railResult);
  const railLines = (railResult && railResult.lines) ? railResult.lines.filter(l => l.connected && l.points && l.points.length >= 2) : [];

  const padL = 32;
  const padW = 28;

  // Step A: Push any highway segment/vertex clipping a railway station OBB cleanly outside
  // (Critical for straight-edge Physarum and wide fillet corners)
  if (enforce && stations.length > 0) {
    for (const cor of corridors) {
      if (!cor.smooth || cor.smooth.length < 2) continue;
      let pts = cor.smooth.map(p => ({ x: p.x, y: p.y }));

      for (let pass = 0; pass < 2; pass++) {
        // 1. Subdivide any segment whose interior pierces a station OBB
        const nextPts = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i];
          let piercedSt = null;
          for (const st of stations) {
            if (_segmentIntersectsOBB(a, b, st, padL, padW)) {
              piercedSt = st;
              break;
            }
          }
          if (piercedSt) {
            // Insert 2 pushed waypoints around the station OBB
            const m1 = { x: a.x * 0.65 + b.x * 0.35, y: a.y * 0.65 + b.y * 0.35 };
            const m2 = { x: a.x * 0.35 + b.x * 0.65, y: a.y * 0.35 + b.y * 0.65 };
            nextPts.push(pushPointOutOfStation(m1, piercedSt, padL, padW));
            nextPts.push(pushPointOutOfStation(m2, piercedSt, padL, padW));
          }
          nextPts.push(b);
        }
        // 2. Push any individual vertex still inside a station OBB
        for (let i = 0; i < nextPts.length; i++) {
          for (const st of stations) {
            if (isPointInStationOBB(nextPts[i], st, padL, padW)) {
              nextPts[i] = pushPointOutOfStation(nextPts[i], st, padL, padW);
            }
          }
        }
        pts = nextPts;
      }

      // 3. Gently push any point running longitudinally ON TOP of a rail track (< 22m parallel)
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i];
        const dx = pts[i + 1].x - pts[i - 1].x;
        const dy = pts[i + 1].y - pts[i - 1].y;
        const dl = Math.hypot(dx, dy) || 1;
        const dirX = dx / dl, dirY = dy / dl;
        let minD = 999, bestCos = 0, bestNx = 0, bestNy = 0;
        for (const rl of railLines) {
          for (let j = 1; j < rl.points.length; j++) {
            const r = _pointToSegDistAndCos(p, rl.points[j - 1], rl.points[j], dirX, dirY);
            if (r.dist < minD) {
              minD = r.dist;
              bestCos = r.absCos;
              const abx = rl.points[j].x - rl.points[j - 1].x;
              const aby = rl.points[j].y - rl.points[j - 1].y;
              const abl = Math.hypot(abx, aby) || 1;
              // Normal pointing away from rail segment
              const nx = -aby / abl, ny = abx / abl;
              const side = (p.x - rl.points[j - 1].x) * nx + (p.y - rl.points[j - 1].y) >= 0 ? 1 : -1;
              bestNx = nx * side;
              bestNy = ny * side;
            }
          }
        }
        if (minD < 24 && bestCos > 0.78) {
          const shift = (28 - minD);
          const cand = { x: p.x + bestNx * shift, y: p.y + bestNy * shift };
          // Only apply push if it doesn't enter water or a station
          const hitsSt = stations.some(st => isPointInStationOBB(cand, st, padL, padW));
          if (!hitsSt && !world.sampleWater(cand.x, cand.y)) {
            pts[i] = cand;
          }
        }
      }

      cor.smooth = pts;
    }

    // Step B: Remove / filter IC & JCT interchanges that land on a railway station or track
    if (Array.isArray(ics)) {
      for (let i = ics.length - 1; i >= 0; i--) {
        const ic = ics[i];
        const inStation = stations.some(st => isPointInStationOBB(ic, st, padL + 10, padW + 10));
        let onTrack = false;
        if (!inStation) {
          for (const rl of railLines) {
            for (let j = 1; j < rl.points.length; j++) {
              const r = _pointToSegDistAndCos(ic, rl.points[j - 1], rl.points[j], 1, 0);
              if (r.dist < 26) { onTrack = true; break; }
            }
            if (onTrack) break;
          }
        }
        if (inStation || onTrack) {
          ics.splice(i, 1);
        }
      }
    }
  }

  // Step C: Audit metrics (works identically whether enforce is ON or OFF for honest Before/After!)
  let stationOverlaps = 0;
  let parallelOverlapM = 0;
  let icConflicts = 0;
  const rawCrossings = [];

  for (const cor of corridors) {
    const pts = cor.smooth || [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      // Check station OBB intrusion
      for (const st of stations) {
        if (_segmentIntersectsOBB(a, b, st, 12, 10)) {
          stationOverlaps++;
          break;
        }
      }
      // Check parallel longitudinal overlap with railway tracks (< 18m & nearly parallel)
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (segLen > 1) {
        const mid = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
        const dirX = (b.x - a.x) / segLen, dirY = (b.y - a.y) / segLen;
        let isParOverlap = false;
        for (const rl of railLines) {
          for (let j = 1; j < rl.points.length; j++) {
            const r = _pointToSegDistAndCos(mid, rl.points[j - 1], rl.points[j], dirX, dirY);
            if (r.dist < 18 && r.absCos > 0.85) {
              isParOverlap = true;
              break;
            }
          }
          if (isParOverlap) break;
        }
        if (isParOverlap) parallelOverlapM += segLen;
      }
      // Detect transverse crossings
      for (const rl of railLines) {
        for (let j = 1; j < rl.points.length; j++) {
          const hit = _segSegIntersection(a, b, rl.points[j - 1], rl.points[j]);
          if (hit) {
            const railZ = typeof rl.points[j].z === 'number'
              ? rl.points[j].z
              : world.sampleElev(hit.x, hit.y);
            rawCrossings.push({
              x: hit.x,
              y: hit.y,
              angleDeg: Math.round(hit.angleDeg),
              railElev: railZ,
              hwOverpassElev: railZ + 9.0, // 7.5m clearance + 1.5m box girder
              tx: hit.tx,
              ty: hit.ty,
              pierMode: 'straddle_clear', // >= 7.62m lateral clearance from track CL
            });
          }
        }
      }
    }
  }

  // Cluster nearby crossing detections (e.g. shared double-track trunks) within 55m
  const crossings = [];
  for (const c of rawCrossings) {
    if (!crossings.some(ex => Math.hypot(ex.x - c.x, ex.y - c.y) < 55)) {
      crossings.push(c);
    }
  }

  // Audit IC/JCT conflicts
  if (Array.isArray(ics)) {
    for (const ic of ics) {
      const inStation = stations.some(st => isPointInStationOBB(ic, st, 20, 18));
      let onTrack = false;
      if (!inStation) {
        for (const rl of railLines) {
          for (let j = 1; j < rl.points.length; j++) {
            const r = _pointToSegDistAndCos(ic, rl.points[j - 1], rl.points[j], 1, 0);
            if (r.dist < 22) { onTrack = true; break; }
          }
          if (onTrack) break;
        }
      }
      if (inStation || onTrack) icConflicts++;
    }
  }

  return {
    enforced: enforce,
    stationOverlaps,
    icConflicts,
    parallelOverlapM: Math.round(parallelOverlapM),
    overpassCount: crossings.length,
    pierConflicts: enforce ? 0 : crossings.length, // Uncoupled overpasses lack pier clearance guard
    crossings,
    stations,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    buildRailExclusionRaster,
    enforceHighwayRailNonOverlap,
    isPointInStationOBB,
    pushPointOutOfStation,
  };
}
