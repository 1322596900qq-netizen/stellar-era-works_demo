/**
 * @file modules/mod_cbd_ind_park.js
 * @description Building-Driven CBD, Industrial & Arbitrary-Polygon Civic Park Modules:
 *   - Module 4: CBD Business District (`cbd`): Manhattan/Lujiazui-style 80-105m tensor grid,
 *       measured CBD50 skyscraper lots (24-42m x 18-32m, H=45-135m skyline gradient), central CBD park
 *   - Module 5: Industrial Campus / Outer Satellite Industrial Town (`industrial`):
 *       4 real archetypes (mining, forestry, petrochemical, agro_industrial), wide 15m heavy-truck loop,
 *       large-span factories (36-44m x 22-30m), cylindrical silos, logistics yards, green buffer
 *   - Module 6: Arbitrary-Polygon Civic Park & Plaza (`park`):
 *       LIC-fitted organic lake/pond, stone walkways, pavilion/conservatory/fountain, zero grass blades!
 */
(function (global) {
  'use strict';

  const TGBD = (global.TGBD = global.TGBD || {});
  const G = TGBD.Geom || (typeof require !== 'undefined' ? require('../src/geom.js') : null);
  const Res = TGBD.Modules || (typeof require !== 'undefined' ? require('./mod_residential.js') : null);

  function localToWorld(cx, cy, u, v, angle) {
    const ca = Math.cos(angle), sa = Math.sin(angle);
    return { x: cx + u * ca - v * sa, y: cy + u * sa + v * ca };
  }

  /**
   * 4. CBD Business Core Module (CBD 商务核心区 — 对标 CBD50 摩天楼真实尺码与天际线梯度!)
   */
  function buildCBDModule(poly, tensorAngle, boundaryRoads, seed, cbdCenter) {
    const rand = G.mulberry32(seed || 6001);
    const ccw = G.ensureCCW(poly);
    const cent = cbdCenter || G.findLIC(ccw);
    const internalRoads = [];
    // Crisp Manhattan / Lujiazui CBD avenues: 88m x 82m block rhythm!
    const subBlocks = Res.subdivideParcelWithStreets(ccw, tensorAngle, 108, 96, 'art', internalRoads, 0);

    const buildings = [];
    const parks = [];
    const features = [];

    // Pick 1 central sub-block (if >= 4 sub-blocks) to become the embedded CBD Central Park!
    let parkIdx = -1;
    if (subBlocks.length >= 4) {
      let bestD = Infinity;
      for (let i = 0; i < subBlocks.length; i++) {
        const sc = G.polyCentroid(subBlocks[i]);
        const d = Math.hypot(sc.x - cent.cx, sc.y - cent.cy);
        if (d < bestD && G.polyArea(subBlocks[i]) >= 2200) { bestD = d; parkIdx = i; }
      }
    }

    for (let si = 0; si < subBlocks.length; si++) {
      const sb = subBlocks[si];
      if (si === parkIdx) {
        const pk = buildParkModule(sb, tensorAngle, boundaryRoads, (seed || 6001) + 77, 'cbd_central');
        parks.push(...pk.parks);
        features.push(...pk.features);
        buildings.push(...pk.buildings);
        continue;
      }

      const sbC = G.polyCentroid(sb);
      const distCore = Math.hypot(sbC.x - cent.cx, sbC.y - cent.cy);
      // True metropolitan skyline profile: peak supertalls at core (90-138m) tapering outward (45-85m)
      const peakFactor = Math.max(0.35, 1.0 - distCore / 320);

      // Place real CBD50 skyscraper lots strictly facing block streets (16-24m setback plazas!)
      const cfg = {
        zone: 'cbd',
        setback: 7.5,
        cornerPad: 8.0,
        gap: 13.5,
        extraLotGap: 4.5,
        minW: 24.0, maxW: 38.0,
        minD: 20.0, maxD: 30.0,
        minH: 42.0 + peakFactor * 28.0,
        maxH: 76.0 + peakFactor * 64.0,
        kindFn: (w, d, h) => h >= 92 ? 'cbd_supertall' : (h >= 64 ? 'cbd_high_tower' : 'cbd_commercial_hq'),
        assetFn: (w, d, h, r) => {
          const idx = 1 + Math.floor(r() * 50);
          return `cbd_${String(idx).padStart(2, '0')}`;
        },
      };
      Res.placePerimeterFrontageBuildings(sb, (boundaryRoads || []).concat(internalRoads), cfg, rand, buildings, buildings);
    }

    return {
      moduleType: 'cbd',
      label: 'CBD 商务核心区（CBD50 真实占地 + 天际线梯度 + 中央公园）',
      boundary: ccw,
      subBlocks,
      internalRoads,
      buildings,
      parks,
      features,
    };
  }

  /**
   * 5. Industrial Campus & Outer Satellite Industrial Town Module (工业区与外围工业小镇)
   */
  function buildIndustrialModule(poly, tensorAngle, boundaryRoads, seed, subtype) {
    const rand = G.mulberry32(seed || 7001);
    const kind = subtype || 'heavy_manufacturing';
    const ccw = G.ensureCCW(poly);
    const lic = G.findLIC(ccw);
    const internalRoads = [];
    // Wide heavy-truck industrial block grid (130-165m blocks for 42x28m factory halls + 15m turn radii!)
    const subBlocks = Res.subdivideParcelWithStreets(ccw, tensorAngle, 168, 142, 'art', internalRoads, 0);
    const allRoads = (boundaryRoads || []).concat(internalRoads);

    const buildings = [];
    const features = [];
    const parks = [];

    for (let si = 0; si < subBlocks.length; si++) {
      const sb = subBlocks[si];
      const cfg = {
        zone: 'industrial',
        setback: 9.0,
        cornerPad: 10.0,
        gap: 13.0, // GB 50016 Class-C industrial fire separation >= 10-13m!
        extraLotGap: 6.0,
        minW: 26.0, maxW: 44.0,
        minD: 18.0, maxD: 28.0,
        minH: 10.0, maxH: 22.0,
        kindFn: (w, d, h, r) => {
          if (kind === 'mining') return r() < 0.45 ? 'ind_smelter_hall' : 'ind_mining_plant';
          if (kind === 'petrochemical') return r() < 0.5 ? 'ind_refinery_unit' : 'ind_chem_plant';
          if (kind === 'forestry') return 'ind_timber_mill';
          if (kind === 'agro_industrial') return 'ind_food_processing';
          return w > 34 ? 'ind_assembly_hall' : 'ind_logistics_warehouse';
        },
        assetFn: (w, d, h, r) => {
          if (kind === 'mining') return 'ind_mining_plant';
          if (kind === 'petrochemical') return 'tech_blast_furnace';
          if (kind === 'forestry') return 'ind_forestry_mill';
          if (kind === 'agro_industrial') return 'ind_agri_silo';
          return w > 34 ? 'tech_auto_assembly' : 'ind_high_logistics';
        },
      };
      const localPlaced = [];
      Res.placePerimeterFrontageBuildings(sb, allRoads, cfg, rand, localPlaced, buildings);
      // Note: placePerimeterFrontageBuildings already pushes into buildings when sharedPlaced !== placedOut!

      // Add industrial silos / storage tanks / open cargo yards in the spacious interior of each block!
      const sLic = G.findLIC(sb);
      if (sLic.r >= 22) {
        if (kind === 'petrochemical' || kind === 'agro_industrial' || kind === 'mining') {
          const tankCount = kind === 'petrochemical' ? 4 : 3;
          for (let ti = 0; ti < tankCount; ti++) {
            const ang = tensorAngle + (ti / tankCount) * Math.PI * 2 + 0.3;
            const dist = Math.min(sLic.r * 0.40, 14);
            const sx = sLic.cx + Math.cos(ang) * dist;
            const sy = sLic.cy + Math.sin(ang) * dist;
            const sr = kind === 'petrochemical' ? 7.5 : 6.2;
            const sRect = G.makeRectPoly(sx, sy, sr * 2, sr * 2, tensorAngle);
            if (!G.polyFitsInside(sRect, sb, 4.0)) continue;
            let clash = false;
            for (const ex of buildings) { if (G.convexPolysOverlap(sRect, ex.poly, 4.5)) { clash = true; break; } }
            if (!clash) {
              features.push({ kind: kind === 'petrochemical' ? 'storage_tank' : 'grain_silo', cx: +sx.toFixed(1), cy: +sy.toFixed(1), r: sr, h: 18 });
            }
          }
        } else {
          // Open container / timber logistics yard
          const yRect = G.makeRectPoly(sLic.cx, sLic.cy, Math.min(34, sLic.r * 0.9), Math.min(22, sLic.r * 0.65), tensorAngle);
          if (G.polyFitsInside(yRect, sb, 5.0)) {
            let clash = false;
            for (const ex of buildings) { if (G.convexPolysOverlap(yRect, ex.poly, 4.0)) { clash = true; break; } }
            if (!clash) features.push({ kind: 'logistics_yard', poly: yRect, cx: +sLic.cx.toFixed(1), cy: +sLic.cy.toFixed(1) });
          }
        }
      }
    }

    return {
      moduleType: 'industrial',
      subtype: kind,
      label: `工业区 / 外围工业小镇 (${kind})`,
      boundary: ccw,
      subBlocks,
      internalRoads,
      buildings,
      parks,
      features,
    };
  }

  /**
   * 6. Adaptive Arbitrary-Polygon Civic Park & Plaza Module (任意多边形市政公园 — 零草地, 适配任意角/凹地块!)
   */
  function buildParkModule(poly, tensorAngle, boundaryRoads, seed, style) {
    const rand = G.mulberry32(seed || 8001);
    const ccw = G.ensureCCW(poly);
    const area = G.polyArea(ccw);
    const lic = G.findLIC(ccw);
    const st = style || (area > 4500 ? 'central_lake' : (area > 2000 ? 'community_park' : 'pocket_plaza'));

    const parks = [{ poly: ccw, kind: st, cx: +lic.cx.toFixed(1), cy: +lic.cy.toFixed(1), r: +lic.r.toFixed(1) }];
    const features = [];
    const buildings = [];
    const internalRoads = [];

    // Organic mirror lake inside LIC (if park has space r >= 16m)
    if (lic.r >= 16 && st !== 'pocket_plaza') {
      const rx = Math.min(lic.r * 0.54, 42);
      const ry = rx * (0.72 + rand() * 0.16);
      const lakePoly = G.makeOrganicLoop(lic.cx, lic.cy, rx, ry, tensorAngle, (seed || 8001) + 11, ccw, 6.0, 20);
      features.push({ kind: 'park_lake', poly: lakePoly, cx: +lic.cx.toFixed(1), cy: +lic.cy.toFixed(1), r: +rx.toFixed(1) });

      // Island pavilion or lakeside conservatory
      const pavP = st === 'cbd_central'
        ? localToWorld(lic.cx, lic.cy, rx * 0.65, 0, tensorAngle)
        : { x: lic.cx, y: lic.cy };
      const pavRect = G.makeRectPoly(pavP.x, pavP.y, 12, 12, tensorAngle);
      if (G.polyFitsInside(pavRect, ccw, 4.0)) {
        buildings.push({
          poly: pavRect, cx: +pavP.x.toFixed(1), cy: +pavP.y.toFixed(1),
          w: 12, d: 12, h: 8.5, floors: 1, angle: +tensorAngle.toFixed(3),
          zone: 'park', kind: st === 'cbd_central' ? 'park_conservatory' : 'park_pavilion',
          assetRef: st === 'cbd_central' ? 'park_conservatory' : 'park_pavilion',
          hasRoadFrontage: true, frontageDist: 6.0,
        });
      }
    } else if (lic.r >= 9) {
      // Civic fountain / monument plaza for pocket wedges
      features.push({ kind: 'park_fountain', cx: +lic.cx.toFixed(1), cy: +lic.cy.toFixed(1), r: Math.min(7.5, lic.r * 0.35) });
    }

    // Conformal inset promenade path inside park (not vehicle road — pedestrian loop!)
    const walkRing = G.insetPolygon(ccw, Math.min(7.5, lic.r * 0.24));
    if (walkRing && walkRing.length >= 3 && !G.isSelfIntersecting(walkRing)) {
      features.push({ kind: 'park_walkway', pts: walkRing.concat([walkRing[0]]) });
    }

    // Scattered 6-tier Medieval tree canopies & instanced shrub clusters (ZERO grass!)
    const bb = G.polyBounds(ccw);
    const step = Math.max(9.0, Math.min(14.0, Math.sqrt(area / 36)));
    const lakeFeat = features.find(f => f.kind === 'park_lake');
    for (let x = bb.minX + 5; x <= bb.maxX - 5; x += step) {
      for (let y = bb.minY + 5; y <= bb.maxY - 5; y += step) {
        const tx = x + (rand() - 0.5) * step * 0.65;
        const ty = y + (rand() - 0.5) * step * 0.65;
        if (!G.pointInPoly(tx, ty, ccw) || G.distToPolyEdges(tx, ty, ccw) < 3.8) continue;
        if (lakeFeat && G.pointInPoly(tx, ty, lakeFeat.poly)) continue;
        features.push({ kind: 'park_tree', cx: +tx.toFixed(1), cy: +ty.toFixed(1), r: +(3.6 + rand() * 2.2).toFixed(1) });
      }
    }

    return {
      moduleType: 'park',
      label: `任意多边形市政公园 (${st})`,
      boundary: ccw,
      subBlocks: [ccw],
      internalRoads,
      buildings,
      parks,
      features,
    };
  }

  TGBD.Modules = TGBD.Modules || {};
  TGBD.Modules.buildCBDModule = buildCBDModule;
  TGBD.Modules.buildIndustrialModule = buildIndustrialModule;
  TGBD.Modules.buildParkModule = buildParkModule;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { buildCBDModule, buildIndustrialModule, buildParkModule };
  }
})(typeof window !== 'undefined' ? window : globalThis);
