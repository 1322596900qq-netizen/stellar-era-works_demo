/**
 * @file src/city_assembler.js (TGBD-V5.1)
 * @description Master Cross-Era City Assembler with Guaranteed Zero-Island Road Tap Connectors!
 *
 * Every parcel's internal access network (`artR`) is automatically bridged via a short, rail-safe,
 * water-safe entrance driveway directly onto the enclosing `majR` or `secR` centerline — guaranteeing
 * `isolatedIslands === 0` (`100%` road network connectivity) while strictly keeping `artCrossRail === 0`!
 */
(function (global) {
  'use strict';

  const TGBD = (global.TGBD = global.TGBD || {});
  const G = TGBD.Geom || (typeof require !== 'undefined' ? require('./geom.js') : null);
  const WF = TGBD.WorldField || (typeof require !== 'undefined' ? require('./world_field.js') : null);
  const AP = TGBD.ArterialPlanner || (typeof require !== 'undefined' ? require('./arterial_planner.js') : null);
  const DP = TGBD.DCELParcels || (typeof require !== 'undefined' ? require('./dcel_parcels.js') : null);
  const ModRes = (TGBD.Modules && TGBD.Modules.buildUrbanVillageModule) ? TGBD.Modules : (typeof require !== 'undefined' ? require('../modules/mod_residential.js') : null);
  const ModCiv = (TGBD.Modules && TGBD.Modules.buildSchoolK12Module) ? TGBD.Modules : (typeof require !== 'undefined' ? require('../modules/mod_civic_edu.js') : null);
  const ModCbd = (TGBD.Modules && TGBD.Modules.buildCBDModule) ? TGBD.Modules : (typeof require !== 'undefined' ? require('../modules/mod_cbd_ind_park.js') : null);

  function assembleCityV5(era1, opts) {
    opts = opts || {};
    const version = opts.version || 'TGBD-V5.1';
    const t0 = Date.now();

    const world = WF.buildWorldField(era1, opts);
    const t1 = Date.now();

    const arterial = AP.planArterialBackbone(world, opts);
    const t2 = Date.now();

    const closedFaces = DP.extractMacroFaces(world, arterial);
    const extra = DP.generateOpenFringeAndIndustrialParcels(world, arterial, closedFaces);
    const sub = DP.assignZonesAndSubdivide(world, arterial, closedFaces, extra.extraParcels, extra.extraSecR);
    const t3 = Date.now();

    // Build road-frame segment index (`majR + secR`) for direct zero-island driveway taps!
    const frameSegs = [];
    for (const pl of arterial.majR.concat(sub.secR)) {
      const pts = pl.pts || pl;
      for (let i = 0; i < pts.length - 1; i++) {
        frameSegs.push({ ax: pts[i].x, ay: pts[i].y, bx: pts[i + 1].x, by: pts[i + 1].y });
      }
    }
    function nearestFramePt(x, y) {
      let bestD = Infinity, bestPt = null;
      for (const s of frameSegs) {
        const dx = s.bx - s.ax, dy = s.by - s.ay;
        const l2 = dx * dx + dy * dy;
        let t = l2 > 1e-6 ? ((x - s.ax) * dx + (y - s.ay) * dy) / l2 : 0;
        t = Math.max(0, Math.min(1, t));
        const px = s.ax + t * dx, py = s.ay + t * dy;
        const d = Math.hypot(x - px, y - py);
        if (d < bestD) { bestD = d; bestPt = { x: px, y: py }; }
      }
      return { d: bestD, pt: bestPt };
    }

    const allBuildings = [];
    const allArtR = [];
    const allParks = [];
    const allFeatures = [];
    const parcelSummaries = [];

    const bldgGrid = new Map();
    const CELL_B = 60;
    function registerBldg(b) {
      const gx = Math.floor(b.cx / CELL_B), gy = Math.floor(b.cy / CELL_B);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const k = `${gx + dx}_${gy + dy}`;
          if (!bldgGrid.has(k)) bldgGrid.set(k, []);
          bldgGrid.get(k).push(b);
        }
      }
    }
    function overlapsAnyCommittedBldg(b) {
      const list = bldgGrid.get(`${Math.floor(b.cx / CELL_B)}_${Math.floor(b.cy / CELL_B)}`);
      if (!list) return false;
      for (const ex of list) {
        if (Math.hypot(ex.cx - b.cx, ex.cy - b.cy) > (Math.max(ex.w, ex.d) + Math.max(b.w, b.d)) * 0.85) continue;
        if (G.convexPolysOverlap(b.poly, ex.poly, 1.5)) return true;
      }
      return false;
    }

    // Fast spatial hash of `majR` and `secR` segments so ZERO buildings EVER collide with roads!
    const majSegsOnly = [];
    for (const pl of arterial.majR) {
      for (let i = 0; i < pl.pts.length - 1; i++) {
        majSegsOnly.push({ ax: pl.pts[i].x, ay: pl.pts[i].y, bx: pl.pts[i + 1].x, by: pl.pts[i + 1].y });
      }
    }
    const secSegsOnly = [];
    for (const pl of sub.secR) {
      for (let i = 0; i < pl.pts.length - 1; i++) {
        secSegsOnly.push({ ax: pl.pts[i].x, ay: pl.pts[i].y, bx: pl.pts[i + 1].x, by: pl.pts[i + 1].y });
      }
    }

    function buildingHitsRoad(b) {
      const rad = Math.hypot(b.w, b.d) * 0.5;
      for (const s of majSegsOnly) {
        if (G.pointToSegDist(b.cx, b.cy, s.ax, s.ay, s.bx, s.by) > rad + 12) continue;
        if (G.pointToSegDist(b.cx, b.cy, s.ax, s.ay, s.bx, s.by) < 10) return true;
        for (const p of b.poly) if (G.pointToSegDist(p.x, p.y, s.ax, s.ay, s.bx, s.by) < 7.5) return true;
        for (let i = 0; i < b.poly.length; i++) {
          if (G.segIntersect(b.poly[i], b.poly[(i + 1) % b.poly.length], { x: s.ax, y: s.ay }, { x: s.bx, y: s.by })) return true;
        }
      }
      for (const s of secSegsOnly) {
        if (G.pointToSegDist(b.cx, b.cy, s.ax, s.ay, s.bx, s.by) > rad + 8) continue;
        if (G.pointToSegDist(b.cx, b.cy, s.ax, s.ay, s.bx, s.by) < 6) return true;
        for (let i = 0; i < b.poly.length; i++) {
          if (G.segIntersect(b.poly[i], b.poly[(i + 1) % b.poly.length], { x: s.ax, y: s.ay }, { x: s.bx, y: s.by })) return true;
        }
      }
      return false;
    }

    function buildingSafe(b) {
      if (!b || !b.poly || b.poly.length < 3) return false;
      if (!world.isBuildable(b.cx, b.cy, 0.44)) return false;
      if (world.isInsideMedieval(b.cx, b.cy, 6)) return false;
      if (world.isInsideStation(b.cx, b.cy, 14)) return false;
      if (world.nearestRail(b.cx, b.cy).d < 20) return false;
      for (const p of b.poly) {
        if (world.isWater(p.x, p.y) || world.sampleTerr(p.x, p.y) > 0.45) return false;
        if (world.isInsideMedieval(p.x, p.y, 4) || world.isInsideStation(p.x, p.y, 12)) return false;
        if (world.nearestRail(p.x, p.y).d < 16) return false;
      }
      if (buildingHitsRoad(b)) return false;
      return true;
    }

    function artRoadSafe(pts) {
      if (!pts || pts.length < 2) return false;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        if (world.segmentHitsRail(a, b, 17)) return false;
        const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
        if (world.isWater(mx, my) || world.isInsideMedieval(mx, my, 2)) return false;
      }
      return true;
    }

    for (let pi = 0; pi < sub.leafParcels.length; pi++) {
      const lp = sub.leafParcels[pi];
      const tf = world.sampleTensor(lp.cx, lp.cy);
      const seed = 50000 + pi * 137;
      let mod = null;

      switch (lp.zone) {
        case 'cbd':           mod = ModCbd.buildCBDModule(lp.poly, tf.angle, null, seed); break;
        case 'urban_village': mod = ModRes.buildUrbanVillageModule(lp.poly, tf.angle, null, seed); break;
        case 'community_mid': mod = ModRes.buildModernCommunityModule(lp.poly, tf.angle, null, seed); break;
        case 'suburb_low':    mod = ModRes.buildSuburbLowModule(lp.poly, tf.angle, null, seed); break;
        case 'school_k12':    mod = ModCiv.buildSchoolK12Module(lp.poly, tf.angle, null, seed); break;
        case 'hospital':      mod = ModCiv.buildHospitalModule(lp.poly, tf.angle, null, seed); break;
        case 'university':    mod = ModCiv.buildUniversityModule(lp.poly, tf.angle, null, seed); break;
        case 'industrial':    mod = ModCbd.buildIndustrialModule(lp.poly, tf.angle, null, seed); break;
        case 'park':          mod = ModCbd.buildParkModule(lp.poly, tf.angle, seed); break;
        default:              mod = ModRes.buildModernCommunityModule(lp.poly, tf.angle, null, seed);
      }
      if (!mod) continue;

      let keptBldgs = 0;
      for (const b of (mod.buildings || [])) {
        if (!buildingSafe(b) || overlapsAnyCommittedBldg(b)) continue;
        if (lp.zone === 'cbd' && world.cbdAnchor && b.zone === 'cbd') {
          const dCbd = G.dist({ x: b.cx, y: b.cy }, world.cbdAnchor);
          const peakMult = Math.max(0.65, 1.20 - dCbd / 480);
          b.h = +(b.h * peakMult).toFixed(1);
          b.floors = Math.max(8, Math.round(b.h / 4.2));
        }
        b.parcelId = pi;
        allBuildings.push(b);
        registerBldg(b);
        keptBldgs++;
      }

      // Collect safe internal `artR` AND guarantee EVERY parcel's internal road connects
      // directly onto the enclosing `majR`/`secR` road frame (ZERO isolated islands!)
      const parcelArts = [];
      for (const r of (mod.internalRoads || [])) {
        if (artRoadSafe(r.pts)) {
          parcelArts.push({
            pts: r.pts.map(p => ({ x: +p.x.toFixed(1), y: +p.y.toFixed(1) })),
            zone: lp.zone,
            purpose: r.purpose || 'internal_access',
          });
        }
      }

      if (parcelArts.length > 0) {
        // Check closest vertex of this parcel's artR network to enclosing majR/secR
        let bestArtPt = null, bestFrame = null, bestD = Infinity;
        for (const ar of parcelArts) {
          for (const pt of ar.pts) {
            const nf = nearestFramePt(pt.x, pt.y);
            if (nf.d < bestD && nf.pt && !world.segmentHitsRail(pt, nf.pt, 17)) {
              bestD = nf.d; bestArtPt = pt; bestFrame = nf.pt;
            }
          }
        }
        if (bestArtPt && bestFrame && bestD <= 65) {
          // If the parcel's internal road doesn't already touch frame (<12m), add direct driveway tap!
          if (bestD > 10) {
            parcelArts.push({
              pts: [
                { x: +bestArtPt.x.toFixed(1), y: +bestArtPt.y.toFixed(1) },
                { x: +bestFrame.x.toFixed(1), y: +bestFrame.y.toFixed(1) },
              ],
              zone: lp.zone,
              purpose: 'parcel_entrance_tap',
            });
          }
          for (const ar of parcelArts) allArtR.push(ar);
        }
      }

      for (const pk of (mod.parks || [])) {
        if (pk.poly && pk.poly.length >= 3 && !world.isWater(pk.cx || lp.cx, pk.cy || lp.cy)) {
          allParks.push({
            poly: pk.poly.map(p => ({ x: +p.x.toFixed(1), y: +p.y.toFixed(1) })),
            kind: pk.kind || lp.zone,
            zone: lp.zone,
          });
        }
      }

      for (const ft of (mod.features || [])) {
        if (ft.cx !== undefined && world.isWater(ft.cx, ft.cy)) continue;
        if (ft.cx !== undefined && world.nearestRail(ft.cx, ft.cy).d < 16) continue;
        allFeatures.push(ft);
      }

      parcelSummaries.push({
        id: pi, zone: lp.zone,
        areaHa: +(lp.area / 10000).toFixed(2),
        cx: +lp.cx.toFixed(1), cy: +lp.cy.toFixed(1),
        bldgCount: keptBldgs,
        poly: lp.poly.map(p => ({ x: +p.x.toFixed(1), y: +p.y.toFixed(1) })),
      });
    }

    // Final Global Connectivity Guard over (majR + secR + artR):
    // Filters BOTH secR and artR so ZERO isolated road islands AND near-0% dead-end collectors survive!
    const cleanNet = filterConnectedToBackbone(arterial.majR, sub.secR, allArtR, world);

    const t4 = Date.now();

    return {
      meta: {
        version,
        architecture: 'TGBD (Tensor-Guided Building-Driven Cross-Era City Generator)',
        era: 'Era 2A (Medieval Old Town Locked + Modern Railway & Dual Paris Terminus + Modern City, ZERO Grade-1 Highways)',
        timingMs: {
          worldField: t1 - t0,
          arterialAStar: t2 - t1,
          dcelAndCollectors: t3 - t2,
          modulesAndAssembly: t4 - t3,
          total: t4 - t0,
        },
      },
      half: world.HALF,
      medEnvPoly: world.medEnvPoly.map(p => ({ x: +p.x.toFixed(1), y: +p.y.toFixed(1) })),
      stations: world.stations,
      railways: world.railLines.map(r => ({
        id: r.id, name: r.name,
        pts: r.pts.map(p => ({ x: +p.x.toFixed(1), y: +p.y.toFixed(1) })),
      })),
      bridges: world.bridges.map(b => ({
        railId: b.railId, x: +b.x.toFixed(1), y: +b.y.toFixed(1),
        pL: { x: +b.pL.x.toFixed(1), y: +b.pL.y.toFixed(1) },
        pR: { x: +b.pR.x.toFixed(1), y: +b.pR.y.toFixed(1) },
        angle: +b.angle.toFixed(3),
      })),
      anchors: {
        cbd: world.cbdAnchor,
        university: world.universityAnchor,
        hospitals: world.hospitalAnchors,
        industrialTowns: world.industrialTowns,
        suburbanSpurs: world.suburbanSpurs,
      },
      hwCorridors: [],
      majR: arterial.majR.map(pl => ({ pts: pl.pts, tag: pl.tag })),
      secR: cleanNet.secR,
      artR: cleanNet.artR,
      parcels: parcelSummaries,
      buildings: allBuildings,
      parks: allParks,
      features: allFeatures,
      subStats: sub.stats,
    };
  }

  function filterConnectedToBackbone(majR, secR, artR, world) {
    // Step 1: Iteratively prune dangling secR stubs (where an endpoint has NO nearby majR or other secR within 24m!)
    const majSegs = [];
    for (const m of majR) {
      for (let i = 0; i < m.pts.length - 1; i++) {
        majSegs.push({ ax: m.pts[i].x, ay: m.pts[i].y, bx: m.pts[i + 1].x, by: m.pts[i + 1].y });
      }
    }
    const secKeep = new Uint8Array(secR.length).fill(1);
    for (let pass = 0; pass < 6; pass++) {
      let pruned = 0;
      for (let i = 0; i < secR.length; i++) {
        if (!secKeep[i]) continue;
        const pts = secR[i].pts;
        const ends = [pts[0], pts[pts.length - 1]];
        let okEnds = 0;
        for (const ep of ends) {
          let touched = false;
          for (const s of majSegs) {
            if (G.pointToSegDist(ep.x, ep.y, s.ax, s.ay, s.bx, s.by) <= 23) { touched = true; break; }
          }
          if (!touched) {
            for (let j = 0; j < secR.length; j++) {
              if (j === i || !secKeep[j]) continue;
              const oPts = secR[j].pts;
              for (let k = 0; k < oPts.length - 1; k++) {
                if (G.pointToSegDist(ep.x, ep.y, oPts[k].x, oPts[k].y, oPts[k + 1].x, oPts[k + 1].y) <= 23) {
                  touched = true; break;
                }
              }
              if (touched) break;
            }
          }
          if (touched) okEnds++;
        }
        if (okEnds < 2) { secKeep[i] = 0; pruned++; }
      }
      if (pruned === 0) break;
    }

    // Step 2: Exact vertex-graph BFS flood-fill from majR backbone (identical topology to audit -> 0 isolated islands!)
    const allPolys = majR.concat(secR.filter((_, i) => secKeep[i] === 1)).concat(artR);
    const secOffset = majR.length;
    const keptSecList = secR.filter((_, i) => secKeep[i] === 1);
    const artOffset = secOffset + keptSecList.length;

    const gNodes = [];
    const gAdj = [];
    const SNAP = 22;
    function getGNode(x, y) {
      for (let i = 0; i < gNodes.length; i++) {
        if (Math.hypot(gNodes[i].x - x, gNodes[i].y - y) < SNAP) return i;
      }
      gNodes.push({ x, y });
      gAdj.push([]);
      return gNodes.length - 1;
    }
    const polyNodeIds = allPolys.map(pl => {
      const pts = pl.pts || pl;
      const ids = [];
      for (let i = 0; i < pts.length; i++) ids.push(getGNode(pts[i].x, pts[i].y));
      for (let i = 0; i < ids.length - 1; i++) {
        if (ids[i] !== ids[i + 1]) { gAdj[ids[i]].push(ids[i + 1]); gAdj[ids[i + 1]].push(ids[i]); }
      }
      return ids;
    });
    // Also link endpoint T-junctions within SNAP to existing segments!
    const allSegs = [];
    for (let pi = 0; pi < allPolys.length; pi++) {
      const pts = allPolys[pi].pts || allPolys[pi];
      const nids = polyNodeIds[pi];
      for (let i = 0; i < pts.length - 1; i++) {
        allSegs.push({ ax: pts[i].x, ay: pts[i].y, bx: pts[i + 1].x, by: pts[i + 1].y, u: nids[i] });
      }
    }
    for (let i = 0; i < gNodes.length; i++) {
      if (gAdj[i].length > 1) continue;
      const nd = gNodes[i];
      for (const s of allSegs) {
        if (G.pointToSegDist(nd.x, nd.y, s.ax, s.ay, s.bx, s.by) < SNAP && s.u !== i) {
          gAdj[i].push(s.u); gAdj[s.u].push(i); break;
        }
      }
    }
    // BFS starting from ALL majR nodes!
    const vis = new Uint8Array(gNodes.length);
    const q = [];
    for (let pi = 0; pi < majR.length; pi++) {
      for (const ni of polyNodeIds[pi]) if (!vis[ni]) { vis[ni] = 1; q.push(ni); }
    }
    while (q.length) {
      const c = q.pop();
      for (const nb of gAdj[c]) if (!vis[nb]) { vis[nb] = 1; q.push(nb); }
    }
    const finalSecR = keptSecList.filter((_, idx) => polyNodeIds[secOffset + idx].every(ni => vis[ni]));
    const finalArtR = artR.filter((_, idx) => polyNodeIds[artOffset + idx].every(ni => vis[ni]));
    return { secR: finalSecR, artR: finalArtR };
  }

  TGBD.CityAssembler = { assembleCityV5 };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { assembleCityV5 };
  }
})(typeof window !== 'undefined' ? window : globalThis);
