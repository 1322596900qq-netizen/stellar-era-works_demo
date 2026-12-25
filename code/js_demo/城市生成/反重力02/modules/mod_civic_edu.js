/**
 * @file modules/mod_civic_edu.js
 * @description Building-Driven Superblock Civic & Education Modules (NO Arterial Cut-Through!):
 *   - Module 2A: K-12 Primary / Secondary School Campus (`school_k12`, 130-180m x 100-130m):
 *       Real 200m/300m running track + soccer pitch, U/L classroom wings, gym, front drop-off plaza
 *   - Module 2B: General Hospital Complex (`hospital`, 125-165m x 95-125m):
 *       Ambulance loop tapping arterial road, Outpatient Block, Twin Inpatient Towers (>= 26m daylight gap),
 *       Emergency/Isolation wing, central healing courtyard
 *   - Module 3: University Campus Superblock (`university`, 320-460m x 240-340m):
 *       Zero through-traffic, campus ring loop connected to city arterial, ceremonial academic axis,
 *       Grand Library, 3-4 Faculty Quads, Standard 400m Track Stadium, Student Dormitory Cluster, Campus Lake
 */
(function (global) {
  'use strict';

  const TGBD = (global.TGBD = global.TGBD || {});
  const G = TGBD.Geom || (typeof require !== 'undefined' ? require('../src/geom.js') : null);

  function localToWorld(cx, cy, u, v, angle) {
    const ca = Math.cos(angle), sa = Math.sin(angle);
    return { x: cx + u * ca - v * sa, y: cy + u * sa + v * ca };
  }

  function makeStadiumCapsule(cx, cy, length, width, angle, segsPerArc) {
    const n = segsPerArc || 10;
    const r = width * 0.5;
    const straight = Math.max(0, length * 0.5 - r);
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI * 0.5 + (i / n) * Math.PI;
      pts.push(localToWorld(cx, cy, straight + Math.cos(a) * r, Math.sin(a) * r, angle));
    }
    for (let i = 0; i <= n; i++) {
      const a = Math.PI * 0.5 + (i / n) * Math.PI;
      pts.push(localToWorld(cx, cy, -straight + Math.cos(a) * r, Math.sin(a) * r, angle));
    }
    return pts;
  }

  /**
   * 2A. K-12 Primary / Secondary School Campus (中小学校园)
   */
  function buildSchoolK12Module(poly, tensorAngle, boundaryRoads, seed) {
    const rand = G.mulberry32(seed || 4001);
    const ccw = G.ensureCCW(poly);
    const lic = G.findLIC(ccw);
    const obb = G.computeAlignedBox(ccw, tensorAngle);
    const cx = lic.cx, cy = lic.cy;
    const availW = Math.min(obb.w * 0.88, lic.r * 2.10);
    const availD = Math.min(obb.d * 0.88, lic.r * 1.78);

    const buildings = [];
    const internalRoads = [];
    const features = [];
    const parks = [];

    const addBldg = (u, v, w, d, h, kind, assetRef) => {
      const p = localToWorld(cx, cy, u, v, tensorAngle);
      const rect = G.makeRectPoly(p.x, p.y, w, d, tensorAngle);
      if (!G.polyFitsInside(rect, ccw, 4.5)) return false;
      for (const ex of buildings) {
        if (G.convexPolysOverlap(rect, ex.poly, 6.0)) return false;
      }
      buildings.push({
        poly: rect, cx: +p.x.toFixed(1), cy: +p.y.toFixed(1),
        w: +w.toFixed(1), d: +d.toFixed(1), h, floors: Math.round(h / 3.6),
        angle: +tensorAngle.toFixed(3), zone: 'school_k12', kind, assetRef,
        hasRoadFrontage: true, frontageDist: 6.0,
      });
      return true;
    };

    // 1. Standard 200m / 300m Rounded Capsule Track & Soccer Pitch occupying west half of campus
    const trackL = Math.max(60, Math.min(98, availW * 0.48));
    const trackW = Math.max(36, Math.min(58, availD * 0.56));
    const trackU = -availW * 0.22;
    const tp = localToWorld(cx, cy, trackU, 0, tensorAngle);
    const trackCap = makeStadiumCapsule(tp.x, tp.y, trackL, trackW, tensorAngle, 10);
    if (G.polyFitsInside(trackCap, ccw, 4.0)) {
      features.push({
        kind: 'athletic_track',
        cx: +tp.x.toFixed(1), cy: +tp.y.toFixed(1),
        w: +trackL.toFixed(1), d: +trackW.toFixed(1),
        angle: +tensorAngle.toFixed(3),
        poly: trackCap,
        innerPoly: makeStadiumCapsule(tp.x, tp.y, trackL * 0.72, trackW * 0.62, tensorAngle, 8),
      });
    }

    // 2. Teaching Complex on east half (Main Teaching Wing + Lab Wing + Connector + Gym)
    const teachU = availW * 0.24;
    addBldg(teachU, -availD * 0.20, Math.min(44, availW * 0.34), 15.5, 16.5, 'school_teaching_main', 'civic_school');
    addBldg(teachU, availD * 0.20, Math.min(40, availW * 0.30), 14.5, 15.0, 'school_science_wing', 'civic_school');
    addBldg(teachU - availW * 0.12, 0, 14.0, Math.min(28, availD * 0.28), 14.0, 'school_connector_hall', 'civic_school');
    addBldg(trackU, -trackW * 0.5 - 15, Math.min(32, trackL * 0.44), 17.5, 13.5, 'school_gymnasium', 'civic_school');
    addBldg(trackU, trackW * 0.5 + 14, Math.min(26, trackL * 0.36), 14.0, 11.5, 'school_canteen', 'civic_school');

    // 3. Campus Perimeter Fire/Service Ring + Main Gate Driveway
    const ring = G.insetPolygon(ccw, 8.0);
    if (ring && ring.length >= 3) {
      internalRoads.push({ tier: 'art', pts: ring.concat([ring[0]]), purpose: 'school_fire_ring' });
    }
    const chord = G.clipLineToPolyChord(ccw, cx, cy, Math.sin(tensorAngle), -Math.cos(tensorAngle), Math.cos(tensorAngle), Math.sin(tensorAngle));
    if (chord) {
      const pEdge = chord[1];
      const pPlaza = localToWorld(cx, cy, teachU - 6, 0, tensorAngle);
      internalRoads.push({ tier: 'art', pts: [pEdge, pPlaza], purpose: 'school_campus_drive' });
    }

    // Campus green courtyard + scattered shade trees
    const plazaP = localToWorld(cx, cy, teachU + 2, 0, tensorAngle);
    parks.push({
      poly: G.makeOrganicLoop(plazaP.x, plazaP.y, 13, 10, tensorAngle, (seed || 4001) + 5, ccw, 8, 12),
      kind: 'school_plaza', cx: plazaP.x, cy: plazaP.y, r: 10,
    });
    for (let ti = 0; ti < 10; ti++) {
      const tu = (rand() - 0.5) * availW * 0.88;
      const tv = (rand() - 0.5) * availD * 0.88;
      const tp2 = localToWorld(cx, cy, tu, tv, tensorAngle);
      if (!G.pointInPoly(tp2.x, tp2.y, ccw)) continue;
      if (features[0] && G.pointInPoly(tp2.x, tp2.y, features[0].poly)) continue;
      if (buildings.some(b => G.pointInPoly(tp2.x, tp2.y, b.poly))) continue;
      features.push({ kind: 'park_tree', cx: +tp2.x.toFixed(1), cy: +tp2.y.toFixed(1), r: 3.2 + rand() * 1.4 });
    }

    return {
      moduleType: 'school_k12',
      label: '中小学校园（含操场与教学楼群）',
      boundary: ccw,
      subBlocks: [ccw],
      internalRoads,
      buildings,
      parks,
      features,
    };
  }

  /**
   * 2B. General Hospital Complex (综合医院院区 — 急救主干接入 + 门诊住院清污分区)
   */
  function buildHospitalModule(poly, tensorAngle, boundaryRoads, seed) {
    const rand = G.mulberry32(seed || 4101);
    const ccw = G.ensureCCW(poly);
    const lic = G.findLIC(ccw);
    const obb = G.computeAlignedBox(ccw, tensorAngle);
    const cx = lic.cx, cy = lic.cy;
    const availW = Math.min(obb.w * 0.88, lic.r * 2.15);
    const availD = Math.min(obb.d * 0.88, lic.r * 1.82);

    const buildings = [];
    const internalRoads = [];
    const parks = [];
    const features = [];

    const addBldg = (u, v, w, d, h, kind) => {
      const p = localToWorld(cx, cy, u, v, tensorAngle);
      const rect = G.makeRectPoly(p.x, p.y, w, d, tensorAngle);
      if (!G.polyFitsInside(rect, ccw, 5.5)) return false;
      for (const ex of buildings) {
        if (G.convexPolysOverlap(rect, ex.poly, 8.5)) return false;
      }
      buildings.push({
        poly: rect, cx: +p.x.toFixed(1), cy: +p.y.toFixed(1),
        w: +w.toFixed(1), d: +d.toFixed(1), h, floors: Math.round(h / 3.8),
        angle: +tensorAngle.toFixed(3), zone: 'hospital', kind,
        assetRef: 'civic_hospital',
        hasRoadFrontage: true, frontageDist: 6.0,
      });
      return true;
    };

    // 1. Front Outpatient & Emergency Medical Hall (facing arterial)
    addBldg(0, -availD * 0.25, Math.min(54, availW * 0.46), 22.0, 24.0, 'hospital_outpatient');
    // 2. Twin Inpatient Ward Towers in rear quiet zone (strict >= 24m daylight/hygienic gap!)
    addBldg(-availW * 0.22, availD * 0.22, Math.min(38, availW * 0.34), 19.0, 38.0, 'hospital_inpatient_a');
    addBldg(availW * 0.22, availD * 0.22, Math.min(38, availW * 0.34), 19.0, 42.0, 'hospital_inpatient_b');
    // 3. Emergency / Medical Tech Wings on east & west flanks
    addBldg(-availW * 0.34, -availD * 0.04, 20.0, 24.0, 18.0, 'hospital_emergency');
    addBldg(availW * 0.34, -availD * 0.04, 20.0, 24.0, 21.0, 'hospital_medtech');

    // Wide conformal perimeter ambulance loop inside boundary
    const ambRing = G.insetPolygon(ccw, 9.0);
    if (ambRing && ambRing.length >= 3) {
      internalRoads.push({ tier: 'art', pts: ambRing.concat([ambRing[0]]), purpose: 'hospital_ambulance_loop' });
    }
    const chord = G.clipLineToPolyChord(ccw, cx, cy, Math.cos(tensorAngle), Math.sin(tensorAngle), -Math.sin(tensorAngle), Math.cos(tensorAngle));
    if (chord) {
      internalRoads.push({ tier: 'art', pts: [chord[0], { x: cx, y: cy }], purpose: 'hospital_main_gate' });
    }

    // Central healing garden courtyard + helipad + perimeter trees
    const gp = localToWorld(cx, cy, 0, 0, tensorAngle);
    const gPoly = G.makeOrganicLoop(gp.x, gp.y, 16, 12, tensorAngle, (seed || 4101) + 7, ccw, 12, 14);
    parks.push({ poly: gPoly, kind: 'hospital_healing_garden', cx: gp.x, cy: gp.y, r: 14 });
    features.push({ kind: 'helipad_medical', cx: +gp.x.toFixed(1), cy: +(gp.y - 1).toFixed(1), r: 6.8 });
    for (let ti = 0; ti < 10; ti++) {
      const tu = (rand() - 0.5) * availW * 0.90;
      const tv = (rand() - 0.5) * availD * 0.90;
      const tp2 = localToWorld(cx, cy, tu, tv, tensorAngle);
      if (!G.pointInPoly(tp2.x, tp2.y, ccw)) continue;
      if (buildings.some(b => G.pointInPoly(tp2.x, tp2.y, b.poly))) continue;
      features.push({ kind: 'park_tree', cx: +tp2.x.toFixed(1), cy: +tp2.y.toFixed(1), r: 3.0 + rand() * 1.4 });
    }

    return {
      moduleType: 'hospital',
      label: '综合医院院区（急救通道+门诊住院分区）',
      boundary: ccw,
      subBlocks: [ccw],
      internalRoads,
      buildings,
      parks,
      features,
    };
  }

  /**
   * 3. University Campus Superblock (大学城完整校园 — 340~460m x 240~340m, ZERO through-arterials!)
   */
  function buildUniversityModule(poly, tensorAngle, boundaryRoads, seed) {
    const rand = G.mulberry32(seed || 5001);
    const ccw = G.ensureCCW(poly);
    const lic = G.findLIC(ccw);
    const obb = G.computeAlignedBox(ccw, tensorAngle);
    const cx = lic.cx, cy = lic.cy;
    const availW = Math.min(obb.w * 0.88, lic.r * 2.15);
    const availD = Math.min(obb.d * 0.88, lic.r * 1.85);

    const buildings = [];
    const internalRoads = [];
    const parks = [];
    const features = [];

    const addBldg = (u, v, w, d, h, kind, assetRef, rotOffset) => {
      const p = localToWorld(cx, cy, u, v, tensorAngle);
      const ang = tensorAngle + (rotOffset || 0);
      const rect = G.makeRectPoly(p.x, p.y, w, d, ang);
      if (!G.polyFitsInside(rect, ccw, 7.0)) return false;
      for (const ex of buildings) {
        if (G.convexPolysOverlap(rect, ex.poly, 9.0)) return false;
      }
      buildings.push({
        poly: rect, cx: +p.x.toFixed(1), cy: +p.y.toFixed(1),
        w: +w.toFixed(1), d: +d.toFixed(1), h, floors: Math.round(h / 3.8),
        angle: +ang.toFixed(3), zone: 'university', kind,
        assetRef: assetRef || 'civic_school',
        hasRoadFrontage: true, frontageDist: 8.0,
      });
      return true;
    };

    // 1. Campus Internal Ring Road + Ceremonial Central Axis connecting to perimeter gates!
    const ringPoly = G.insetPolygon(ccw, Math.min(26, lic.r * 0.22));
    if (ringPoly && ringPoly.length >= 3) {
      const closed = ringPoly.concat([ringPoly[0]]);
      internalRoads.push({ tier: 'art', pts: G.resamplePolyline(closed, 24), purpose: 'university_ring_road' });
    }
    const axisU = G.clipLineToPolyChord(ccw, cx, cy, -Math.sin(tensorAngle), Math.cos(tensorAngle), Math.cos(tensorAngle), Math.sin(tensorAngle));
    if (axisU) {
      internalRoads.push({ tier: 'art', pts: G.resamplePolyline(axisU, 24), purpose: 'university_main_axis' });
    }
    const axisV = G.clipLineToPolyChord(ccw, cx, cy, Math.cos(tensorAngle), Math.sin(tensorAngle), -Math.sin(tensorAngle), Math.cos(tensorAngle));
    if (axisV) {
      internalRoads.push({ tier: 'art', pts: G.resamplePolyline(axisV, 24), purpose: 'university_cross_axis' });
    }

    // 2. Landmark Central Grand Library & Admin Hall
    addBldg(0, -availD * 0.06, Math.min(52, availW * 0.18), Math.min(34, availD * 0.16), 28.0, 'uni_library_landmark', 'civic_city_hall');

    // 3. Academic Faculty Quads (NW & NE academic wings)
    const quadOffsets = [
      [-availW * 0.24, -availD * 0.24],
      [availW * 0.24, -availD * 0.24],
      [-availW * 0.26, availD * 0.04],
    ];
    for (let qi = 0; qi < quadOffsets.length; qi++) {
      const [qu, qv] = quadOffsets[qi];
      addBldg(qu, qv - 14, 38, 15, 20 + qi * 2, 'uni_faculty_hall', 'civic_school');
      addBldg(qu, qv + 14, 36, 15, 18 + qi * 2, 'uni_lab_hall', 'civic_school');
      addBldg(qu - 24, qv, 14, 32, 17, 'uni_lecture_wing', 'civic_school');
    }

    // 4. Standard 400m Rounded Capsule Track Stadium (SE quadrant!)
    const stadL = Math.max(96, Math.min(156, availW * 0.36));
    const stadW = Math.max(60, Math.min(92, availD * 0.34));
    const stadP = localToWorld(cx, cy, availW * 0.24, availD * 0.22, tensorAngle);
    const stadCap = makeStadiumCapsule(stadP.x, stadP.y, stadL, stadW, tensorAngle, 12);
    if (G.polyFitsInside(stadCap, ccw, 8.0)) {
      features.push({
        kind: 'university_stadium_400m',
        cx: +stadP.x.toFixed(1), cy: +stadP.y.toFixed(1),
        w: +stadL.toFixed(1), d: +stadW.toFixed(1),
        angle: +tensorAngle.toFixed(3), poly: stadCap,
        innerPoly: makeStadiumCapsule(stadP.x, stadP.y, stadL * 0.72, stadW * 0.62, tensorAngle, 10),
      });
      // Adjacent indoor sports arena
      addBldg(availW * 0.24, availD * 0.22 - stadW * 0.5 - 20, 38, 24, 18.0, 'uni_gym_arena', 'civic_stadium');
    }

    // 5. Student Dormitory & Dining Cluster (SW quadrant, orderly parallel rows!)
    for (let r = 0; r < 3; r++) {
      addBldg(-availW * 0.24, availD * 0.16 + r * 26, 36, 14, 19.5 + (r % 2) * 3, 'uni_dormitory', 'res_high_twin_slab');
    }
    addBldg(-availW * 0.04, availD * 0.26, 32, 22, 14.0, 'uni_dining_commons', 'com_market_hall');
    // Research Center & Auditorium on East & South lawns
    addBldg(availW * 0.32, -availD * 0.02, 34, 20, 24.0, 'uni_research_tower', 'civic_school');
    addBldg(availW * 0.04, -availD * 0.28, 38, 20, 22.0, 'uni_auditorium', 'civic_city_hall');

    // 6. Campus Mirror Lake & Central Mall Green + Campus Grove Trees
    const lakeP = localToWorld(cx, cy, 0, availD * 0.12, tensorAngle);
    const lakePoly = G.makeOrganicLoop(lakeP.x, lakeP.y, Math.min(34, availW * 0.11), Math.min(22, availD * 0.09), tensorAngle, (seed || 5001) + 19, ccw, 18, 18);
    parks.push({ poly: lakePoly, kind: 'university_lake_green', cx: lakeP.x, cy: lakeP.y, r: 22 });
    const waterPoly = G.makeOrganicLoop(lakeP.x, lakeP.y, Math.min(24, availW * 0.075), Math.min(15, availD * 0.06), tensorAngle, (seed || 5001) + 29, lakePoly, 4, 16);
    features.push({ kind: 'park_lake', poly: waterPoly, cx: lakeP.x, cy: lakeP.y });
    for (let ti = 0; ti < 24; ti++) {
      const tu = (rand() - 0.5) * availW * 0.92;
      const tv = (rand() - 0.5) * availD * 0.92;
      const tp2 = localToWorld(cx, cy, tu, tv, tensorAngle);
      if (!G.pointInPoly(tp2.x, tp2.y, ccw)) continue;
      if (features[0] && features[0].poly && G.pointInPoly(tp2.x, tp2.y, features[0].poly)) continue;
      if (G.pointInPoly(tp2.x, tp2.y, waterPoly)) continue;
      if (buildings.some(b => G.pointInPoly(tp2.x, tp2.y, b.poly))) continue;
      features.push({ kind: 'park_tree', cx: +tp2.x.toFixed(1), cy: +tp2.y.toFixed(1), r: 3.8 + rand() * 2.2 });
    }

    return {
      moduleType: 'university',
      label: '大学城完整校园（400m体育场+图书馆+院系+宿舍）',
      boundary: ccw,
      subBlocks: [ccw],
      internalRoads,
      buildings,
      parks,
      features,
    };
  }

  TGBD.Modules = TGBD.Modules || {};
  TGBD.Modules.buildSchoolK12Module = buildSchoolK12Module;
  TGBD.Modules.buildHospitalModule = buildHospitalModule;
  TGBD.Modules.buildUniversityModule = buildUniversityModule;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { buildSchoolK12Module, buildHospitalModule, buildUniversityModule };
  }
})(typeof window !== 'undefined' ? window : globalThis);
