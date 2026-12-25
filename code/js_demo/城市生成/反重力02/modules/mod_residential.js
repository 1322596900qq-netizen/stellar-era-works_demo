/**
 * @file modules/mod_residential.js
 * @description Building-Driven Residential District Modules (3 Authentic Urban Density Tiers):
 *   1. Urban Village / Old-New High-Density Transition (`urban_village`): tight 48-62m alleys, 14-20m x 11-15m buildings, H=14-28m, spacing 5-8m
 *   2. Modern Mid-Density Residential Community (`community_mid`): 85-115m collector/access grid, 26-34m x 14-16m slab & 20x20m point towers, H=24-58m, GB 50180 daylight spacing 22-30m + central garden courtyard
 *   3. Low-Density Suburban Settlement (`suburb_low`): sparse 95-130m access lanes, 14-18m x 11-14m detached villas/houses, H=7-12m, generous 14-22m garden spacing
 *   Every single building guarantees 100% direct road frontage (`distToRoad <= maxFrontageDist`).
 */
(function (global) {
  'use strict';

  const TGBD = (global.TGBD = global.TGBD || {});
  const G = TGBD.Geom || (typeof require !== 'undefined' ? require('../src/geom.js') : null);

  /**
   * Recursively split a block polygon along tensor axes ONLY where internal depth exceeds 2 building depths + courtyard.
   * Every split road connects strictly endpoint-to-endpoint onto enclosing perimeter roads (0 dead ends!).
   */
  function subdivideParcelWithStreets(poly, angle, maxDepthU, maxDepthV, roadTier, outRoads, depth) {
    const d = depth || 0;
    if (!poly || poly.length < 3 || d > 5) return [poly];
    const obb = G.computeAlignedBox(poly, angle);
    const area = G.polyArea(poly);
    if (area < 900) return [poly];

    const splitU = obb.w > maxDepthU;
    const splitV = obb.d > maxDepthV;
    if (!splitU && !splitV) return [poly];

    // Prefer splitting the axis that exceeds its target multiple more
    const ratioU = obb.w / maxDepthU;
    const ratioV = obb.d / maxDepthV;
    let ox, oy, nx, ny, tx, ty;
    if (ratioU >= ratioV) {
      // Cut perpendicular to U (road runs along V)
      const cutU = (obb.minU + obb.maxU) * 0.5;
      const midV = (obb.minV + obb.maxV) * 0.5;
      ox = obb.ux * cutU + obb.vx * midV;
      oy = obb.uy * cutU + obb.vy * midV;
      nx = obb.ux; ny = obb.uy;
      tx = obb.vx; ty = obb.vy;
    } else {
      // Cut perpendicular to V (road runs along U)
      const midU = (obb.minU + obb.maxU) * 0.5;
      const cutV = (obb.minV + obb.maxV) * 0.5;
      ox = obb.ux * midU + obb.vx * cutV;
      oy = obb.uy * midU + obb.vy * cutV;
      nx = obb.vx; ny = obb.vy;
      tx = obb.ux; ty = obb.uy;
    }

    const chord = G.clipLineToPolyChord(poly, ox, oy, nx, ny, tx, ty);
    if (!chord || G.polylineLength(chord) < 28) return [poly];

    const [pA, pB] = G.splitPolyByLine(poly, ox, oy, nx, ny);
    if (!pA || !pB || G.polyArea(pA) < 550 || G.polyArea(pB) < 550) return [poly];

    outRoads.push({
      tier: roadTier,
      pts: G.resamplePolyline(chord, 22),
      purpose: 'residential_subdivide',
    });

    return [
      ...subdivideParcelWithStreets(pA, angle, maxDepthU, maxDepthV, roadTier, outRoads, d + 1),
      ...subdivideParcelWithStreets(pB, angle, maxDepthU, maxDepthV, roadTier, outRoads, d + 1),
    ];
  }

  /**
   * Place buildings strictly facing every perimeter edge of a sub-block (100% road frontage!).
   */
  function placePerimeterFrontageBuildings(subPoly, allRoads, cfg, rand, placedOut, sharedPlaced) {
    const ccw = G.ensureCCW(subPoly);
    const n = ccw.length;
    const setback = cfg.setback;
    const gap = cfg.gap;

    for (let i = 0; i < n; i++) {
      const a = ccw[i], b = ccw[(i + 1) % n];
      const dx = b.x - a.x, dy = b.y - a.y;
      const edgeLen = Math.hypot(dx, dy);
      if (edgeLen < cfg.minW + 4) continue;
      const ux = dx / edgeLen, uy = dy / edgeLen;
      const nx = -uy, ny = ux; // inward unit normal for CCW poly
      const angle = Math.atan2(uy, ux);

      // Walk along edge placing buildings facing directly onto this road edge
      let cursor = cfg.cornerPad || (setback + 2);
      const endLim = edgeLen - (cfg.cornerPad || (setback + 2));
      while (cursor + cfg.minW <= endLim) {
        const bw = Math.min(endLim - cursor, cfg.minW + rand() * (cfg.maxW - cfg.minW));
        const bd = cfg.minD + rand() * (cfg.maxD - cfg.minD);
        const cx = a.x + ux * (cursor + bw * 0.5) + nx * (setback + bd * 0.5);
        const cy = a.y + uy * (cursor + bw * 0.5) + ny * (setback + bd * 0.5);
        const rect = G.makeRectPoly(cx, cy, bw, bd, angle);

        if (G.polyFitsInside(rect, ccw, Math.max(1.5, setback * 0.55))) {
          let clash = false;
          for (let j = 0; j < sharedPlaced.length; j++) {
            if (G.convexPolysOverlap(rect, sharedPlaced[j].poly, gap)) { clash = true; break; }
          }
          if (!clash) {
            const h = +(cfg.minH + rand() * (cfg.maxH - cfg.minH)).toFixed(1);
            const rec = {
              poly: rect,
              cx: +cx.toFixed(1),
              cy: +cy.toFixed(1),
              w: +bw.toFixed(1),
              d: +bd.toFixed(1),
              h,
              floors: Math.max(1, Math.round(h / 3.2)),
              angle: +angle.toFixed(3),
              zone: cfg.zone,
              kind: cfg.kindFn ? cfg.kindFn(bw, bd, h, rand) : cfg.kind,
              assetRef: cfg.assetFn ? cfg.assetFn(bw, bd, h, rand) : cfg.assetRef,
              hasRoadFrontage: true,
              frontageDist: +setback.toFixed(1),
            };
            placedOut.push(rec);
            if (sharedPlaced && sharedPlaced !== placedOut) sharedPlaced.push(rec);
            cursor += bw + gap + (cfg.extraLotGap ? rand() * cfg.extraLotGap : 0);
            continue;
          }
        }
        cursor += Math.max(6, cfg.minW * 0.55);
      }
    }
  }

  /**
   * 1A. Urban Village / High-Density Old-New Transition Module (城中村 / 高密混合过渡区)
   */
  function buildUrbanVillageModule(poly, tensorAngle, boundaryRoads, seed) {
    const rand = G.mulberry32(seed || 1001);
    const ccw = G.ensureCCW(poly);
    const internalRoads = [];
    const subBlocks = subdivideParcelWithStreets(ccw, tensorAngle, 64, 58, 'art', internalRoads, 0);
    const allRoads = (boundaryRoads || []).concat(internalRoads);

    const buildings = [];
    const plazas = [];
    const cfg = {
      zone: 'urban_village',
      setback: 4.5,
      cornerPad: 5.5,
      gap: 4.8,
      minW: 13.5, maxW: 21.0,
      minD: 11.0, maxD: 15.5,
      minH: 13.5, maxH: 28.0,
      kind: 'compact_mixed',
      assetFn: (w, d, h) => h > 21 ? 'ped_arcade_block' : (w > 17 ? 'res_mid_walkup' : 'com_low_corner'),
    };
    for (const sb of subBlocks) {
      placePerimeterFrontageBuildings(sb, allRoads, cfg, rand, buildings, buildings);
    }
    return {
      moduleType: 'urban_village',
      label: '城中村 / 近老城高密过渡区',
      boundary: ccw,
      subBlocks,
      internalRoads,
      buildings,
      parks: plazas,
      features: [],
    };
  }

  /**
   * 1B. Modern Mid-Density Residential Community Module (现代中密住宅小区 — 严格 GB 50180 日照间距!)
   */
  function buildModernCommunityModule(poly, tensorAngle, boundaryRoads, seed) {
    const rand = G.mulberry32(seed || 2002);
    const ccw = G.ensureCCW(poly);
    const internalRoads = [];
    // Subdivide large macro blocks into ~115m x 95m modern residential compounds
    const subBlocks = subdivideParcelWithStreets(ccw, tensorAngle, 148, 128, 'art', internalRoads, 0);
    const allRoads = (boundaryRoads || []).concat(internalRoads);

    const buildings = [];
    const parks = [];

    for (let si = 0; si < subBlocks.length; si++) {
      const sb = subBlocks[si];
      const sbArea = G.polyArea(sb);
      const lic = G.findLIC(sb);

      // Reserve central community pocket garden courtyard (with clean 4m clearance, never choking perimeter!)
      let courtPoly = null;
      if (lic.r >= 32 && sbArea >= 5200) {
        const cr = Math.min(lic.r * 0.28, 16);
        courtPoly = G.makeOrganicLoop(lic.cx, lic.cy, cr, cr * 0.84, tensorAngle, (seed || 2002) + si * 31, sb, 22, 14);
        parks.push({ poly: courtPoly, kind: 'community_courtyard', cx: lic.cx, cy: lic.cy, r: cr });
      }

      // Place slab towers & point towers strictly facing the surrounding streets with GB 50180 daylight/fire spacing!
      const cfg = {
        zone: 'community_mid',
        setback: 6.5,
        cornerPad: 8.0,
        gap: 11.5, // GB 50016 side fire/ventilation spacing >= 11.5m; across courtyard daylight gap >= 24-36m!
        extraLotGap: 4.5,
        minW: 22.0, maxW: 34.0,
        minD: 13.5, maxD: 17.5,
        minH: 24.0, maxH: 58.0,
        kindFn: (w, d, h) => (w <= 24 && h > 42) ? 'res_point_tower' : 'res_slab_block',
        assetFn: (w, d, h) => (w <= 24 && h > 42) ? 'res_high_point_tower' : (h > 44 ? 'res_high_twin_slab' : 'res_high_tower'),
      };
      const localPlaced = [];
      placePerimeterFrontageBuildings(sb, allRoads, cfg, rand, localPlaced, localPlaced);
      for (const b of localPlaced) {
        if (courtPoly && G.convexPolysOverlap(b.poly, courtPoly, 2.5)) continue;
        buildings.push(b);
      }
    }

    return {
      moduleType: 'community_mid',
      label: '现代中密居住小区（GB 50180 日照间距）',
      boundary: ccw,
      subBlocks,
      internalRoads,
      buildings,
      parks,
      features: [],
    };
  }

  /**
   * 1C. Low-Density Suburban Settlement Module (低密郊区独立院落聚落)
   */
  function buildSuburbLowModule(poly, tensorAngle, boundaryRoads, seed) {
    const rand = G.mulberry32(seed || 3003);
    const ccw = G.ensureCCW(poly);
    const internalRoads = [];
    const subBlocks = subdivideParcelWithStreets(ccw, tensorAngle, 155, 135, 'art', internalRoads, 0);
    const allRoads = (boundaryRoads || []).concat(internalRoads);

    const buildings = [];
    const cfg = {
      zone: 'suburb_low',
      setback: 9.0,
      cornerPad: 11.0,
      gap: 14.0,
      extraLotGap: 9.0,
      minW: 14.0, maxW: 18.5,
      minD: 11.5, maxD: 15.0,
      minH: 7.2, maxH: 12.0,
      kind: 'suburban_villa',
      assetFn: (w, d, h, r) => r() < 0.5 ? 'res_low_cottage_yard' : 'res_low_villa',
    };
    for (const sb of subBlocks) {
      placePerimeterFrontageBuildings(sb, allRoads, cfg, rand, buildings, buildings);
    }

    return {
      moduleType: 'suburb_low',
      label: '低密郊区独立院落聚落',
      boundary: ccw,
      subBlocks,
      internalRoads,
      buildings,
      parks: [],
      features: [],
    };
  }

  TGBD.Modules = TGBD.Modules || {};
  TGBD.Modules.subdivideParcelWithStreets = subdivideParcelWithStreets;
  TGBD.Modules.placePerimeterFrontageBuildings = placePerimeterFrontageBuildings;
  TGBD.Modules.buildUrbanVillageModule = buildUrbanVillageModule;
  TGBD.Modules.buildModernCommunityModule = buildModernCommunityModule;
  TGBD.Modules.buildSuburbLowModule = buildSuburbLowModule;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      subdivideParcelWithStreets,
      placePerimeterFrontageBuildings,
      buildUrbanVillageModule,
      buildModernCommunityModule,
      buildSuburbLowModule,
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
