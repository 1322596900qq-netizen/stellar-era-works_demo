/**
 * @file js/park_engine.js
 * @description Unified Arbitrary-Polygon Adaptive Civic Park Generator
 *   Takes ANY valid non-self-intersecting 2D polygon + any of the 40 Civic Park templates,
 *   computes spatial anchors (LIC, secondary wing pockets, OBB, MIR, BlockerGrid),
 *   and constructs:
 *     - Entity-preserving Architecture/Landscape LOD0, LOD1, LOD2 (batched <= 9 draw calls)
 *     - Authentic Medieval V4.5 6-Tier Instanced Trees (LOD0..LOD5)
 *     - Bent-Normal Instanced Low-Poly Shrubs & Hedges (3-Tier LOD, ZERO GRASS BLADES!)
 *   Guarantees 100% strict interior compliance (ZERO bleed outside arbitrary polygon!).
 */
(function (global) {
  'use strict';

  const ParkLab = (global.ParkLab = global.ParkLab || {});
  const P = ParkLab.Poly;
  const ST = ParkLab.Structures;
  const VG = ParkLab.Vegetation;
  const S = ParkLab.SWATCH;

  /**
   * Plan the spatial layout of a park template inside an arbitrary 2D polygon ONCE,
   * so all 3 architecture LODs and vegetation share 100% identical geometry coordinates & anchors!
   */
  function planParkLayout(template, rawPoly, opts) {
    const o = opts || {};
    const poly = P.ensureCCW(rawPoly);
    const area = P.polyArea(poly);
    const perim = P.polyPerimeter(poly);
    const lic = P.findLIC(poly);
    const obb = P.computeOBB(poly);
    const mir = P.findMIR(poly, 1.0);
    const secondaries = P.findSecondaryAnchors(poly, [lic], 3, Math.max(8.0, lic.r * 0.95));
    const seed = (template.seed || 101) + (o.seedOffset || 0);
    const rand = P.mulberry32(seed);
    const blocker = new P.BlockerGrid(poly, 1.0);

    const plan = {
      poly,
      area,
      perim,
      lic,
      obb,
      mir,
      secondaries,
      seed,
      groundOpts: Object.assign({
        curbWidth: Math.min(0.85, Math.max(0.45, lic.r * 0.045)),
        groundColor: template.groundColor || S.turfWarm,
        curbColor: template.curbColor || S.curbStone,
        perimeterWalk: !!template.perimeterWalk,
        walkWidth: Math.min(2.4, Math.max(1.4, lic.r * 0.14)),
        walkColor: template.walkColor || S.paveLight,
      }, template.groundOpts || {}),
      lakes: [],
      rivers: [],
      paths: [],
      plazas: [],
      rockeries: [],
      bridges: [],
      pavilions: [],
      conservatories: [],
      pergolas: [],
      fountains: [],
      amphitheaters: [],
      playgrounds: [],
      courts: [],
      landmarks: [],
      benches: [],
      lamps: [],
      trees: [],
      shrubs: [],
    };

    // Reserve perimeter walkway on blocker if enabled
    if (plan.groundOpts.perimeterWalk) {
      const innerWalk = P.insetPolygon(poly, plan.groundOpts.curbWidth + 0.25 + plan.groundOpts.walkWidth);
      if (innerWalk) {
        // Mark outer rim as path (bit 2) using sampled points along perimeter ring
        const walkRing = P.insetPolygon(poly, plan.groundOpts.curbWidth + 0.25 + plan.groundOpts.walkWidth * 0.5);
        if (walkRing && walkRing.length >= 3) {
          const closed = walkRing.concat([walkRing[0]]);
          blocker.markPolyline(closed, plan.groundOpts.walkWidth * 0.52, 2);
        }
      }
    }

    // Helper: pick an anchor (0 = primary LIC, 1..3 = secondary wing pockets, falling back to safe offset inside LIC)
    const getAnchor = (idx, fallbackFrac) => {
      if (idx === 0) return lic;
      if (secondaries[idx - 1]) return secondaries[idx - 1];
      const ang = obb.angle + idx * 2.1;
      const dist = lic.r * (fallbackFrac || 0.45);
      const px = lic.cx + Math.cos(ang) * dist;
      const pz = lic.cz + Math.sin(ang) * dist;
      const cl = P.clampPointInside(px, pz, lic.cx, lic.cz, poly, 2.6);
      return { cx: cl.x, cz: cl.z, r: Math.max(2.6, P.distToPolyEdges(cl.x, cl.z, poly)) };
    };

    const marginSafe = Math.max(1.8, Math.min(3.4, lic.r * 0.18));
    const f = template.features || {};

    // ==================== 1. LAKES ====================
    if (f.lake) {
      const lk = f.lake;
      const anc = getAnchor(lk.anchor || 0);
      const rx = Math.max(2.6, Math.min(anc.r * (lk.scale || 0.58), obb.w * 0.34));
      const rz = Math.max(2.4, Math.min(anc.r * (lk.scale || 0.58) * (lk.aspect || 0.82), obb.d * 0.34));
      const lakePoly = P.makeOrganicLoop(anc.cx, anc.cz, rx, rz, obb.angle + (lk.rot || 0), seed + 11, poly, marginSafe, 24);
      const lakeRec = {
        poly: lakePoly,
        cx: anc.cx,
        cz: anc.cz,
        rx,
        rz,
        lotus: !!lk.lotus,
        waterColor: lk.waterColor || S.waterLake,
        bankColor: lk.bankColor || S.bankStone,
        bankMat: lk.bankMat || 'stone',
        seed: seed + 19,
        island: null,
        pier: null,
      };
      // Optional central island
      if (lk.island && rx >= 5.2 && rz >= 4.5) {
        const ir = Math.max(2.2, Math.min(rx, rz) * 0.40);
        const islPoly = P.makeOrganicLoop(anc.cx, anc.cz, ir, ir * 0.92, 0.4, seed + 29, lakePoly, 1.8, 16);
        lakeRec.island = { cx: anc.cx, cz: anc.cz, r: ir, poly: islPoly };
        // Add bridge from lake shore to island!
        const bAng = obb.angle + Math.PI * 0.5;
        const bSpan = Math.max(3.6, rz - ir + 1.8);
        const bx = anc.cx + Math.cos(bAng) * (ir + (rz - ir) * 0.48);
        const bz = anc.cz + Math.sin(bAng) * (ir + (rz - ir) * 0.48);
        if (P.pointInPoly(bx, bz, poly) && P.distToPolyEdges(bx, bz, poly) > 1.8) {
          plan.bridges.push({ x: bx, z: bz, angle: bAng, span: bSpan, width: 2.0, style: lk.islandBridge || 'zigzag_wood' });
        }
      }
      // Optional lakeside viewing pier
      if (lk.pier && rx >= 3.8) {
        const pAng = obb.angle + (lk.pierAngle || 0.25);
        const px = anc.cx + Math.cos(pAng) * (rx * 0.84);
        const pz = anc.cz + Math.sin(pAng) * (rx * 0.84);
        if (P.pointInPoly(px, pz, poly) && P.distToPolyEdges(px, pz, poly) > 2.2) {
          lakeRec.pier = { x: px, z: pz, angle: pAng, len: Math.min(5.2, rx * 0.52), w: 2.3 };
        }
      }
      plan.lakes.push(lakeRec);
      blocker.markPoly(lakePoly, 1.0, 1);
    }

    // Optional second pond (for Twin Lakes!)
    if (f.secondLake && secondaries.length > 0) {
      const anc2 = secondaries[0];
      if (anc2.r >= 4.5) {
        const rx2 = Math.max(2.4, anc2.r * 0.56);
        const lakePoly2 = P.makeOrganicLoop(anc2.cx, anc2.cz, rx2, rx2 * 0.82, obb.angle + 0.6, seed + 41, poly, marginSafe, 20);
        plan.lakes.push({
          poly: lakePoly2, cx: anc2.cx, cz: anc2.cz, rx: rx2, rz: rx2 * 0.82,
          lotus: !!f.secondLake.lotus, waterColor: S.waterLake, bankColor: S.bankStone, seed: seed + 47,
        });
        blocker.markPoly(lakePoly2, 1.0, 1);
        // Connect twin lakes with a stone arch bridge / narrow channel!
        if (plan.lakes.length >= 2) {
          const l0 = plan.lakes[0], l1 = plan.lakes[1];
          const chanPts = [
            { x: l0.cx, z: l0.cz },
            { x: (l0.cx + l1.cx) * 0.5, z: (l0.cz + l1.cz) * 0.5 },
            { x: l1.cx, z: l1.cz },
          ];
          const midX = chanPts[1].x, midZ = chanPts[1].z;
          if (P.pointInPoly(midX, midZ, poly) && P.distToPolyEdges(midX, midZ, poly) > 2.8) {
            plan.rivers.push({ pts: chanPts, width: Math.min(3.4, lic.r * 0.22), boulders: false, steppingStones: false, seed: seed + 53 });
            const cAng = Math.atan2(l1.cz - l0.cz, l1.cx - l0.cx) + Math.PI * 0.5;
            plan.bridges.push({ x: midX, z: midZ, angle: cAng, span: Math.min(6.4, lic.r * 0.45), width: 2.3, style: 'arch_stone' });
            blocker.markPolyline(chanPts, 2.2, 1);
          }
        }
      }
    }

    // ==================== 2. MEANDERING RIVERS & BRIDGES ====================
    if (f.river) {
      const rv = f.river;
      const rWidth = Math.max(2.2, Math.min(rv.width || 4.0, lic.r * 0.34));
      const made = P.makeMeanderRiver(poly, obb, rWidth, seed + 61, 1.9);
      if (made.pts.length >= 3) {
        plan.rivers.push({
          pts: made.pts,
          width: rWidth,
          boulders: rv.boulders !== false,
          steppingStones: !!rv.steppingStones,
          waterColor: rv.waterColor || S.waterRiver,
          bankColor: rv.bankColor || S.bankStone,
          seed: seed + 67,
        });
        blocker.markPolyline(made.pts, rWidth * 0.58 + 0.9, 1);
        const maxBridges = rv.bridgeCount != null ? rv.bridgeCount : 1;
        for (let i = 0; i < Math.min(maxBridges, made.bridges.length); i++) {
          const br = made.bridges[i];
          plan.bridges.push({
            x: br.x, z: br.z, angle: br.angle,
            span: Math.min(br.span, lic.r * 1.1),
            width: rv.bridgeWidth || 2.3,
            style: rv.bridgeStyle || 'arch_stone',
          });
          blocker.markRect(br.x, br.z, br.span + 1.5, 3.6, br.angle, 0.4, 2);
        }
      }
    }

    // ==================== 3. CIVIC PLAZAS & FOUNTAINS ====================
    if (f.plaza) {
      const pl = f.plaza;
      const anc = getAnchor(pl.anchor || 0);
      const pr = Math.max(3.2, Math.min(anc.r * (pl.scale || 0.50), 14.0));
      plan.plazas.push({
        cx: anc.cx, cz: anc.cz,
        rx: pr, rz: pr * (pl.aspect || 1.0),
        sides: pl.sides || 12,
        angle: obb.angle,
        colorHex: pl.colorHex || S.paveLight,
        ringHex: pl.ringHex || S.paveWarm,
      });
      blocker.markCircle(anc.cx, anc.cz, pr + 0.6, 2);

      // Connect radial entrance paths from plaza to polygon edge midpoints
      if (pl.radialPaths) {
        const maxPaths = Math.min(4, poly.length);
        const step = Math.max(1, Math.floor(poly.length / maxPaths));
        for (let i = 0; i < poly.length; i += step) {
          const a = poly[i], b = poly[(i + 1) % poly.length];
          const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
          const end = P.clampPointInside(mx, mz, anc.cx, anc.cz, poly, 1.2);
          const pPts = [{ x: anc.cx, z: anc.cz }, end];
          plan.paths.push({ pts: pPts, width: Math.min(2.6, pr * 0.34), matKey: 'stone', colorHex: pl.pathColor || S.paveLight });
          blocker.markPolyline(pPts, Math.min(1.6, pr * 0.20), 2);
        }
      }
    }

    if (f.fountain) {
      const ft = f.fountain;
      const anc = f.plaza ? { cx: plan.plazas[0].cx, cz: plan.plazas[0].cz, r: plan.plazas[0].rx } : getAnchor(ft.anchor || 0);
      const fr = Math.max(1.8, Math.min(ft.r || 3.8, anc.r * 0.44));
      plan.fountains.push({ x: anc.cx, z: anc.cz, r: fr, style: ft.style || 'tiered' });
      blocker.markCircle(anc.cx, anc.cz, fr + 1.0, 4);
    }

    // ==================== 4. ROCKERIES (假山 / 叠石 / 枯山水) ====================
    if (f.rockery) {
      const rks = Array.isArray(f.rockery) ? f.rockery : [f.rockery];
      rks.forEach((rk, idx) => {
        const anc = getAnchor(rk.anchor != null ? rk.anchor : (plan.lakes.length > 0 ? 1 : 0));
        // If anchor collides with lake water, shift cleanly toward safe edge
        let rx = anc.cx, rz = anc.cz, rr = anc.r;
        if (blocker.isBlocked(rx, rz, 1)) {
          const alt = P.sampleInteriorSpots(poly, blocker, { spacing: 4.5, edgeMargin: 3.0, radius: 2.2, maxCount: 1, seed: seed + 101 + idx });
          if (alt.length) {
            rx = alt[0].x; rz = alt[0].z;
            rr = P.distToPolyEdges(rx, rz, poly);
          } else {
            return;
          }
        }
        const rad = Math.max(2.2, Math.min(rk.r || 5.2, rr * 0.56));
        const h = Math.max(2.4, Math.min(rk.h || 5.6, rad * 1.18));
        plan.rockeries.push({ cx: rx, cz: rz, r: rad, h, seed: seed + 131 + idx * 17, style: rk.style || 'taihu' });
        blocker.markCircle(rx, rz, rad + 1.2, 4);
      });
    }

    // ==================== 5. PARK ARCHITECTURE (Pavilions, Conservatories, Pergolas, Courts, Playgrounds) ====================
    if (f.conservatory) {
      const anc = getAnchor(f.conservatory.anchor || 0);
      const rad = Math.max(3.6, Math.min(f.conservatory.r || 6.6, anc.r * 0.50));
      if (!blocker.isBlocked(anc.cx, anc.cz, 1)) {
        plan.conservatories.push({ x: anc.cx, z: anc.cz, r: rad });
        blocker.markCircle(anc.cx, anc.cz, rad + 1.6, 4);
      }
    }

    if (f.pavilion) {
      const pv = f.pavilion;
      let px, pz, pr;
      if (pv.onIsland && plan.lakes.length > 0 && plan.lakes[0].island) {
        px = plan.lakes[0].island.cx;
        pz = plan.lakes[0].island.cz;
        pr = Math.max(2.0, Math.min(3.5, plan.lakes[0].island.r * 0.78));
      } else {
        const anc = getAnchor(pv.anchor != null ? pv.anchor : (plan.lakes.length > 0 || plan.fountains.length > 0 ? 1 : 0));
        px = anc.cx; pz = anc.cz; pr = anc.r;
        if (blocker.isBlocked(px, pz, 5)) {
          const alt = P.sampleInteriorSpots(poly, blocker, { spacing: 4.5, edgeMargin: 3.4, radius: 2.5, maxCount: 1, seed: seed + 173 });
          if (alt.length) { px = alt[0].x; pz = alt[0].z; pr = P.distToPolyEdges(px, pz, poly); }
          else { px = null; }
        }
      }
      if (px != null) {
        if (pv.kind === 'modern' || pv.kind === 'teahouse' || pv.kind === 'cafe') {
          const pw = Math.max(4.0, Math.min(pv.w || 7.2, pr * 1.15));
          const pd = Math.max(3.2, Math.min(pv.d || 4.8, pr * 0.85));
          plan.pavilions.push({ kind: pv.kind, x: px, z: pz, w: pw, d: pd, angle: obb.angle });
          blocker.markRect(px, pz, pw + 1.6, pd + 1.6, obb.angle, 0.5, 4);
        } else {
          const rad = Math.max(2.1, Math.min(pv.r || 3.4, pr * 0.55));
          plan.pavilions.push({ kind: 'chinese', x: px, z: pz, r: rad, style: pv.style || 'hex' });
          blocker.markCircle(px, pz, rad + 1.3, 4);
        }
      }
    }

    if (f.pergola) {
      const pg = f.pergola;
      const count = pg.count || 1;
      for (let i = 0; i < count; i++) {
        const alt = P.sampleInteriorSpots(poly, blocker, { spacing: 5.5, edgeMargin: 3.8, radius: 2.4, maxCount: 1, seed: seed + 211 + i * 29 });
        if (!alt.length) continue;
        const p = alt[0];
        const freeR = P.distToPolyEdges(p.x, p.z, poly);
        const len = Math.max(5.0, Math.min(pg.len || 10.5, freeR * 1.45));
        const w = Math.min(3.4, freeR * 0.55);
        // Verify pergola ends stay inside poly
        const ang = obb.angle + (i % 2 === 1 ? Math.PI * 0.5 : 0);
        const ca = Math.cos(ang), sa = Math.sin(ang);
        if (P.pointInPoly(p.x + ca * len * 0.52, p.z + sa * len * 0.52, poly) &&
            P.pointInPoly(p.x - ca * len * 0.52, p.z - sa * len * 0.52, poly)) {
          plan.pergolas.push({ x: p.x, z: p.z, len, w, angle: ang, style: pg.style || 'wood' });
          blocker.markRect(p.x, p.z, len + 1.2, w + 1.2, ang, 0.5, 4);
        }
      }
    }

    if (f.amphitheater) {
      const anc = getAnchor(0);
      const rad = Math.max(4.6, Math.min(9.2, anc.r * 0.62));
      if (!blocker.isBlocked(anc.cx, anc.cz, 5)) {
        plan.amphitheaters.push({ x: anc.cx, z: anc.cz, r: rad, angle: obb.angle });
        blocker.markCircle(anc.cx, anc.cz, rad + 1.2, 4);
      }
    }

    if (f.playground) {
      const anc = getAnchor(f.playground.anchor || 0);
      let px = anc.cx, pz = anc.cz, pr = anc.r;
      if (blocker.isBlocked(px, pz, 5)) {
        const alt = P.sampleInteriorSpots(poly, blocker, { spacing: 5.0, edgeMargin: 4.0, radius: 3.0, maxCount: 1, seed: seed + 251 });
        if (alt.length) { px = alt[0].x; pz = alt[0].z; pr = P.distToPolyEdges(px, pz, poly); }
        else px = null;
      }
      if (px != null && pr >= 4.2) {
        const rad = Math.max(3.6, Math.min(6.8, pr * 0.62));
        plan.playgrounds.push({ x: px, z: pz, r: rad, angle: obb.angle });
        blocker.markCircle(px, pz, rad + 1.2, 4);
      }
    }

    if (f.court) {
      // Fit tennis/basketball court into MIR (or scale gracefully inside smaller irregular polygons!)
      const cw = Math.min(18.0, mir.w * 0.72);
      const cd = Math.min(10.2, mir.d * 0.72);
      if (cw >= 9.0 && cd >= 5.8 && !blocker.isBlocked(mir.cx, mir.cz, 5)) {
        plan.courts.push({ x: mir.cx, z: mir.cz, w: cw, d: cd, angle: mir.angle, kind: f.court.kind || 'tennis' });
        blocker.markRect(mir.cx, mir.cz, cw + 2.6, cd + 2.6, mir.angle, 0.5, 4);
      }
    }

    if (f.landmark) {
      const lm = f.landmark;
      let lx = lic.cx, lz = lic.cz;
      if (blocker.isBlocked(lx, lz, 5) && !lm.onPlaza) {
        const alt = P.sampleInteriorSpots(poly, blocker, { spacing: 4.0, edgeMargin: 2.8, radius: 1.8, maxCount: 1, seed: seed + 281 });
        if (alt.length) { lx = alt[0].x; lz = alt[0].z; }
        else lx = null;
      }
      if (lx != null) {
        plan.landmarks.push({ x: lx, z: lz, angle: obb.angle, kind: lm.kind || 'modern_sculpture' });
        blocker.markCircle(lx, lz, lm.kind === 'viewing_deck' ? 3.4 : 2.2, 4);
      }
    }

    // ==================== 6. ADAPTIVE WINDING WALKWAY NETWORK ====================
    if (f.windingPath !== false) {
      // Build an organic interior loop/promenade strictly following inset polygon edges
      // Splits into contiguous interior runs so chords NEVER cut across concave L/C notches!
      const walkInset = Math.max(2.6, Math.min(5.8, lic.r * 0.30));
      const loopPoly = P.insetPolygon(poly, walkInset);
      if (loopPoly && loopPoly.length >= 3 && P.polyArea(loopPoly) > 45) {
        const pw = Math.min(2.1, Math.max(1.3, lic.r * 0.10));
        const matKey = f.boardwalkPath ? 'wood' : 'stone';
        const colHex = f.boardwalkPath ? S.boardwalkWood : (f.pathColor || S.gravelPath);
        const n = loopPoly.length;
        let run = [];
        const flushRun = () => {
          if (run.length >= 2) {
            plan.paths.push({ pts: run.slice(), width: pw, matKey, colorHex: colHex });
            blocker.markPolyline(run, pw * 0.65, 2);
          }
          run = [];
        };
        for (let i = 0; i < n; i++) {
          const a = loopPoly[i];
          const b = loopPoly[(i + 1) % n];
          const midX = (a.x + b.x) * 0.5, midZ = (a.z + b.z) * 0.5;
          const edgeSafe =
            P.pointInPoly(a.x, a.z, poly) &&
            P.pointInPoly(b.x, b.z, poly) &&
            P.pointInPoly(midX, midZ, poly) &&
            P.distToPolyEdges(midX, midZ, poly) >= 1.1 &&
            !blocker.isBlocked(midX, midZ, 5);
          if (edgeSafe) {
            if (run.length === 0) run.push(a);
            run.push(b);
          } else {
            flushRun();
          }
        }
        flushRun();
      }
    }

    // ==================== 7. BENCHES & 4.2m PARK LANTERN LAMPS (from isometric-city/props.ts) ====================
    const lampRing = P.sampleEdgeBelt(poly, Math.max(1.6, Math.min(3.0, lic.r * 0.16)), Math.max(11.0, perim / 12), blocker, 5);
    const maxLamps = Math.min(14, Math.max(3, Math.round(perim / 16)));
    for (let i = 0; i < Math.min(maxLamps, lampRing.length); i++) {
      const pt = lampRing[i];
      plan.lamps.push({ x: pt.x, z: pt.z });
      blocker.markCircle(pt.x, pt.z, 0.9, 4);
      // Pair every other lamp with a bench facing inward toward park center!
      if (i % 2 === 0 && plan.benches.length < 10) {
        const nx = -Math.sin(pt.angle), nz = Math.cos(pt.angle);
        const bx = pt.x + nx * 1.15, bz = pt.z + nz * 1.15;
        if (blocker.isClear(bx, bz, 0.85, 1.5, 5)) {
          plan.benches.push({ x: bx, z: bz, angle: pt.angle });
          blocker.markCircle(bx, bz, 1.0, 4);
        }
      }
    }

    // Optional stone lanterns around Japanese/Chinese gardens
    if (f.stoneLanterns) {
      const sSpots = P.sampleInteriorSpots(poly, blocker, { spacing: 8.5, edgeMargin: 2.5, radius: 0.9, maxCount: 4, seed: seed + 313 });
      for (const sp of sSpots) {
        plan.landmarks.push({ x: sp.x, z: sp.z, angle: 0, kind: 'stone_lantern' });
        blocker.markCircle(sp.x, sp.z, 1.0, 4);
      }
    }

    // ==================== 8. AUTHENTIC 6-TIER MEDIEVAL TREES (Instanced, ZERO Overlap!) ====================
    const vCfg = template.veg || {};
    const speciesPool = vCfg.trees && vCfg.trees.length ? vCfg.trees : ['oak', 'maple', 'birch'];
    const treeDensity = vCfg.treeDensity != null ? vCfg.treeDensity : 1.0;
    const baseTreeSpacing = Math.max(4.0, (vCfg.treeSpacing || 5.4) / Math.sqrt(Math.max(0.4, treeDensity)));
    const targetTrees = Math.max(6, Math.min(92, Math.round((area / 42) * treeDensity)));

    // Tree alley along perimeter edges if formal park
    if (vCfg.perimeterAlley) {
      const alley = P.sampleEdgeBelt(poly, Math.max(2.2, Math.min(3.8, lic.r * 0.20)), Math.max(5.8, baseTreeSpacing), blocker, 7);
      for (let i = 0; i < Math.min(alley.length, Math.round(targetTrees * 0.55)); i++) {
        const pt = alley[i];
        const sp = speciesPool[i % speciesPool.length];
        const sc = (vCfg.treeScale || 0.90) * (0.86 + rand() * 0.28);
        plan.trees.push({ species: sp, x: pt.x, y: 0.06, z: pt.z, scale: sc, rotY: rand() * Math.PI * 2 });
        blocker.markCircle(pt.x, pt.z, 1.8, 8);
      }
    }

    const interiorTrees = P.sampleInteriorSpots(poly, blocker, {
      spacing: baseTreeSpacing,
      edgeMargin: Math.max(1.9, Math.min(3.0, lic.r * 0.14)),
      radius: 1.0,
      maxCount: Math.max(4, targetTrees - plan.trees.length),
      mask: 15, // avoid water | path | structure | existing trees
      preferWater: !!vCfg.preferWaterTrees,
      preferEdge: !!vCfg.preferEdgeTrees,
      markBit: 8,
      markRadius: 1.5,
      seed: seed + 401,
    });
    for (let i = 0; i < interiorTrees.length; i++) {
      const pt = interiorTrees[i];
      const sp = speciesPool[Math.floor(rand() * speciesPool.length)];
      const sc = (vCfg.treeScale || 0.92) * (0.78 + rand() * 0.44);
      plan.trees.push({ species: sp, x: pt.x, y: 0.06, z: pt.z, scale: sc, rotY: rand() * Math.PI * 2 });
    }

    // ==================== 9. INSTANCED SHRUBS, HEDGES & FLOWERING BUSHES (ZERO GRASS!) ====================
    const season = o.season || 'summer';
    const pal = VG.SHRUB_PALETTES[season] || VG.SHRUB_PALETTES.summer;
    const shrubDensity = vCfg.shrubDensity != null ? vCfg.shrubDensity : 1.0;

    // A. Perimeter clipped boxwood hedges (for formal plazas / CBD parks / labyrinths — inspired by isometric-city/gardens.ts)
    if (vCfg.perimeterHedge || vCfg.labyrinthHedges) {
      const hedgeInset = Math.max(1.5, Math.min(2.6, lic.r * 0.12));
      const hBelt = P.sampleEdgeBelt(poly, hedgeInset, 2.05, blocker, 7);
      for (let i = 0; i < hBelt.length; i++) {
        const pt = hBelt[i];
        plan.shrubs.push({
          kind: 'hedge_box',
          x: pt.x, y: 0.07, z: pt.z,
          sx: Math.min(2.15, pt.segLen * 0.94),
          sy: 0.92 + rand() * 0.22,
          sz: 1.15,
          rotY: -pt.angle,
          colorHex: pal.hedge[i % pal.hedge.length],
        });
      }
      // Extra concentric boxwood hedge rings for Labyrinth / Botanical Rose Garden
      if (vCfg.labyrinthHedges && lic.r >= 8.0) {
        for (const ringFrac of [0.36, 0.58]) {
          const hr = lic.r * ringFrac;
          const segs = Math.max(12, Math.round((hr * Math.PI * 2) / 2.2));
          for (let i = 0; i < segs; i++) {
            // Leave 4 cardinal walkways open!
            if (i % Math.max(3, Math.floor(segs / 4)) === 0) continue;
            const a = (i / segs) * Math.PI * 2;
            const hx = lic.cx + Math.cos(a) * hr;
            const hz = lic.cz + Math.sin(a) * hr;
            if (!blocker.isClear(hx, hz, 0.8, 1.5, 7)) continue;
            plan.shrubs.push({
              kind: 'hedge_box',
              x: hx, y: 0.07, z: hz,
              sx: 1.9, sy: 1.05, sz: 1.1,
              rotY: -(a + Math.PI * 0.5),
              colorHex: pal.hedge[i % pal.hedge.length],
            });
          }
        }
      }
    }

    // B. Perimeter flowering shrub clusters (softening edges, framing curbs)
    const edgeShrubs = P.sampleEdgeBelt(poly, Math.max(1.6, Math.min(2.8, lic.r * 0.14)), Math.max(2.6, 3.8 / shrubDensity), blocker, 7);
    for (let i = 0; i < edgeShrubs.length; i++) {
      if (vCfg.perimeterHedge && i % 2 === 0) continue;
      const pt = edgeShrubs[i];
      const isBloom = rand() < (vCfg.bloomRatio != null ? vCfg.bloomRatio : 0.36);
      const kind = isBloom ? 'bush_bloom' : (rand() < 0.48 ? 'bush_broad' : 'bush_round');
      const sc = 0.82 + rand() * 0.62;
      const col = isBloom
        ? pal.blooms[Math.floor(rand() * pal.blooms.length)]
        : pal.foliage[Math.floor(rand() * pal.foliage.length)];
      plan.shrubs.push({
        kind, x: pt.x, y: 0.06, z: pt.z,
        sx: sc * (0.9 + rand() * 0.3), sy: sc * (0.78 + rand() * 0.36), sz: sc * (0.9 + rand() * 0.3),
        rotY: rand() * Math.PI * 2,
        colorHex: col,
      });
    }

    // C. Interior shrub clusters & groundcover mounds (completely replaces grass with rich low-cost bush beds!)
    const targetShrubs = Math.max(24, Math.min(260, Math.round((area / 18) * shrubDensity)));
    const intShrubs = P.sampleInteriorSpots(poly, blocker, {
      spacing: Math.max(2.0, 3.0 / Math.sqrt(Math.max(0.4, shrubDensity))),
      edgeMargin: 1.5,
      radius: 0.85,
      maxCount: targetShrubs,
      mask: 7, // allow tucked naturally under tree canopies!
      seed: seed + 509,
    });
    for (let i = 0; i < intShrubs.length; i++) {
      const pt = intShrubs[i];
      const r0 = rand();
      const bloomChance = vCfg.bloomRatio != null ? vCfg.bloomRatio : 0.28;
      let kind, col;
      if (r0 < bloomChance) {
        kind = 'bush_bloom';
        col = pal.blooms[Math.floor(rand() * pal.blooms.length)];
      } else if (r0 < bloomChance + 0.42) {
        kind = 'bush_broad';
        col = pal.foliage[Math.floor(rand() * pal.foliage.length)];
      } else {
        kind = 'bush_round';
        col = pal.foliage[Math.floor(rand() * pal.foliage.length)];
      }
      const sc = 0.72 + rand() * 0.74;
      plan.shrubs.push({
        kind, x: pt.x, y: 0.06, z: pt.z,
        sx: sc * (0.88 + rand() * 0.32),
        sy: sc * (0.72 + rand() * 0.40),
        sz: sc * (0.88 + rand() * 0.32),
        rotY: rand() * Math.PI * 2,
        colorHex: col,
      });
    }

    // D. Waterside sculptural reed/cattail tufts strictly along lake/river shores!
    if (plan.lakes.length > 0 || plan.rivers.length > 0) {
      const shoreTargets = [];
      for (const lk of plan.lakes) {
        for (let i = 0; i < lk.poly.length; i += 2) shoreTargets.push(lk.poly[i]);
      }
      for (const rv of plan.rivers) {
        for (let i = 1; i < rv.pts.length - 1; i += 2) {
          const p0 = rv.pts[i - 1], p1 = rv.pts[i], p2 = rv.pts[i + 1];
          const tx = p2.x - p0.x, tz = p2.z - p0.z;
          const tl = Math.hypot(tx, tz) || 1;
          const side = i % 4 === 0 ? 1 : -1;
          shoreTargets.push({ x: p1.x - (tz / tl) * side * (rv.width * 0.55), z: p1.z + (tx / tl) * side * (rv.width * 0.55) });
        }
      }
      const reedFactor = vCfg.wetlandReeds ? 1.0 : 0.48;
      for (let i = 0; i < shoreTargets.length; i++) {
        if (rand() > reedFactor) continue;
        const sp = shoreTargets[i];
        if (!P.pointInPoly(sp.x, sp.z, poly) || P.distToPolyEdges(sp.x, sp.z, poly) < 1.2) continue;
        if (blocker.isBlocked(sp.x, sp.z, 6)) continue; // avoid paths/structures/bridges
        const sc = 0.78 + rand() * 0.52;
        plan.shrubs.push({
          kind: 'reed_clump',
          x: sp.x, y: 0.09, z: sp.z,
          sx: sc, sy: sc * (0.85 + rand() * 0.35), sz: sc,
          rotY: rand() * Math.PI * 2,
          colorHex: pal.reeds[i % pal.reeds.length],
        });
      }
    }

    return plan;
  }

  /**
   * Realize a planned park layout at Architecture LOD (0, 1, or 2) into batched Three.js meshes.
   */
  function buildArchAtLod(plan, materials, lodLevel) {
    const b = new ST.ParkMeshBuilder(lodLevel);
    ST.buildParkGround(b, plan.poly, plan.groundOpts);

    for (const pl of plan.plazas) {
      ST.buildPlaza(b, pl.cx, pl.cz, pl.rx, pl.rz, pl.sides, pl.angle, pl.colorHex, pl.ringHex);
    }
    for (const pt of plan.paths) {
      ST.buildPathRibbon(b, pt.pts, pt.width, plan.poly, pt.matKey, pt.colorHex, 0.085);
    }
    for (const lk of plan.lakes) {
      ST.buildLake(b, lk.poly, lk);
    }
    for (const rv of plan.rivers) {
      ST.buildRiver(b, rv.pts, rv.width, plan.poly, rv);
    }
    for (const rk of plan.rockeries) {
      ST.buildRockery(b, rk.cx, rk.cz, rk.r, rk.h, rk.seed, rk.style, plan.poly);
    }
    for (const br of plan.bridges) {
      ST.buildBridge(b, br.x, br.z, br.angle, br.span, br.width, br.style);
    }
    for (const pv of plan.pavilions) {
      if (pv.kind === 'chinese') ST.buildChinesePavilion(b, pv.x, pv.z, pv.r, pv.style);
      else ST.buildModernPavilion(b, pv.x, pv.z, pv.w, pv.d, pv.angle, pv.kind);
    }
    for (const cv of plan.conservatories) {
      ST.buildConservatory(b, cv.x, cv.z, cv.r);
    }
    for (const pg of plan.pergolas) {
      ST.buildPergola(b, pg.x, pg.z, pg.len, pg.w, pg.angle, pg.style);
    }
    for (const ft of plan.fountains) {
      ST.buildFountain(b, ft.x, ft.z, ft.r, ft.style);
    }
    for (const am of plan.amphitheaters) {
      ST.buildAmphitheater(b, am.x, am.z, am.r, am.angle);
    }
    for (const pg of plan.playgrounds) {
      ST.buildPlayground(b, pg.x, pg.z, pg.r, pg.angle);
    }
    for (const ct of plan.courts) {
      ST.buildSportsCourt(b, ct.x, ct.z, ct.w, ct.d, ct.angle, ct.kind);
    }
    for (const lm of plan.landmarks) {
      ST.buildLandmarkProp(b, lm.x, lm.z, lm.angle, lm.kind);
    }
    ST.buildBenchesAndLamps(b, plan.benches, plan.lamps);

    const group = b.toGroup(materials, `ParkArch_LOD${lodLevel}`);
    return {
      group,
      triCount: Math.round(b.triCount),
      drawCalls: group.children.length,
      entities: Array.from(b.entities),
    };
  }

  /**
   * Build a complete live Adaptive Civic Park with:
   *  - Arch LOD0..LOD2
   *  - Tree LOD0..LOD5 (authentic local Medieval V4.5 engine!)
   *  - Shrub LOD0..LOD2 (bent-normal instanced shrubs, ZERO grass!)
   */
  function buildAdaptivePark(template, rawPoly, materials, opts) {
    const o = opts || {};
    const plan = planParkLayout(template, rawPoly, o);
    const root = new THREE.Group();
    root.name = `CivicPark_${template.id}`;

    const archLods = [
      buildArchAtLod(plan, materials, 0),
      buildArchAtLod(plan, materials, 1),
      buildArchAtLod(plan, materials, 2),
    ];
    archLods.forEach((al, idx) => {
      al.group.visible = (idx === 0);
      root.add(al.group);
    });

    const veg = VG.buildVegetationGroup(plan.trees, plan.shrubs, {
      treeStyle: o.treeStyle || 'painterly',
      season: o.season || 'summer',
    });
    root.add(veg.group);

    let activeArchLod = 0;
    let activeTreeLod = 0;
    let activeShrubLod = 0;

    function setLodTier(tier0to5) {
      const t = Math.max(0, Math.min(5, tier0to5 | 0));
      activeTreeLod = t;
      // Map 6-tier park LOD smoothly onto 3-tier arch/shrub LODs:
      // LOD0 -> arch0/shrub0, LOD1-2 -> arch1/shrub1, LOD3-5 -> arch2/shrub2
      activeArchLod = t === 0 ? 0 : (t <= 2 ? 1 : 2);
      activeShrubLod = activeArchLod;
      for (let i = 0; i < 3; i++) archLods[i].group.visible = (i === activeArchLod);
      veg.setTreeLod(activeTreeLod);
      veg.setShrubLod(activeShrubLod);
    }

    function setTreeLodOnly(tier0to5) {
      activeTreeLod = Math.max(0, Math.min(5, tier0to5 | 0));
      veg.setTreeLod(activeTreeLod);
    }

    function getStats() {
      const vs = veg.getStats();
      const archTris = [archLods[0].triCount, archLods[1].triCount, archLods[2].triCount];
      const totalByLod = [];
      for (let t = 0; t <= 5; t++) {
        const aIdx = t === 0 ? 0 : (t <= 2 ? 1 : 2);
        totalByLod.push(archTris[aIdx] + vs.treeTrisByLod[t] + vs.shrubTrisByLod[aIdx]);
      }
      return {
        id: template.id,
        nameZh: template.nameZh,
        category: template.category,
        area: Math.round(plan.area),
        perimeter: Math.round(plan.perim),
        vertexCount: plan.poly.length,
        treeCount: vs.treeCount,
        shrubCount: vs.shrubCount,
        speciesCount: vs.speciesCount,
        archTrisByLod: archTris,
        treeTrisByLod: vs.treeTrisByLod,
        shrubTrisByLod: vs.shrubTrisByLod,
        totalTrisByLod: totalByLod,
        activeArchLod,
        activeTreeLod,
        activeShrubLod,
        activeTris: totalByLod[activeTreeLod],
        activeDrawCalls: archLods[activeArchLod].drawCalls + vs.activeDrawCalls,
        entitiesLod0: archLods[0].entities,
        entitiesLod2: archLods[2].entities,
      };
    }

    function dispose() {
      archLods.forEach((al) => {
        al.group.traverse((obj) => {
          if (obj.isMesh && obj.geometry) obj.geometry.dispose();
        });
      });
      veg.dispose();
    }

    return {
      group: root,
      plan,
      archLods,
      veg,
      setLodTier,
      setTreeLodOnly,
      getStats,
      dispose,
    };
  }

  ParkLab.Engine = {
    planParkLayout,
    buildArchAtLod,
    buildAdaptivePark,
  };
})(typeof window !== 'undefined' ? window : globalThis);
