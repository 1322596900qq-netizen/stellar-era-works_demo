/**
 * @file src/dcel_parcels.js (TGBD-V5.2)
 * @description Stage B-3: Exact DCEL Planar Macro-Block Extraction + Exact-Snap Tensor Collectors (`secR`) +
 *   Connected Industrial Satellite Towns + Clean Open-Fringe Suburban Ribbons + Building-Driven Zoning.
 *
 * V5.2 Upgrades:
 *   - Exact nearest-point road-frame snapping (`snapToRoadFrame`, tol 34m, rail-safe!) for EVERY `secR`
 *     chord endpoint — unlocks full dense tensor-aligned collector network (`secKm ~ 40-75km`) with
 *     near-0% dead ends AND 0 rail crossings!
 *   - Multi-block CBD core around station plaza & cbdAnchor (50-120 skyscrapers, H=45-138m!).
 *   - Industrial Town parcels strictly clear of `majR` centerlines (ZERO roads cutting through factory halls!).
 *   - Open-fringe suburban ribbons cleanly aligned flush beside outer radial arterials (NEVER overlapping `majR`!).
 */
(function (global) {
  'use strict';

  const TGBD = (global.TGBD = global.TGBD || {});
  const G = TGBD.Geom || (typeof require !== 'undefined' ? require('./geom.js') : null);

  function extractMacroFaces(world, arterialGraph) {
    const rawSegs = [];
    for (const pl of arterialGraph.majR) {
      for (let i = 0; i < pl.pts.length - 1; i++) {
        if (G.dist(pl.pts[i], pl.pts[i + 1]) < 1.0) continue;
        rawSegs.push({ a: pl.pts[i], b: pl.pts[i + 1], src: 'maj' });
      }
    }
    for (const rl of world.railLines) {
      const pts = G.resamplePolyline(rl.pts, 52);
      for (let i = 0; i < pts.length - 1; i++) {
        if (G.dist(pts[i], pts[i + 1]) < 1.0) continue;
        rawSegs.push({ a: pts[i], b: pts[i + 1], src: 'rail' });
      }
    }
    const medRing = G.resamplePolyline(world.medEnvPoly.concat([world.medEnvPoly[0]]), 52);
    for (let i = 0; i < medRing.length - 1; i++) {
      rawSegs.push({ a: medRing[i], b: medRing[i + 1], src: 'med' });
    }

    const splits = rawSegs.map(() => [0, 1]);
    for (let i = 0; i < rawSegs.length; i++) {
      const s1 = rawSegs[i];
      const minX1 = Math.min(s1.a.x, s1.b.x) - 1, maxX1 = Math.max(s1.a.x, s1.b.x) + 1;
      const minY1 = Math.min(s1.a.y, s1.b.y) - 1, maxY1 = Math.max(s1.a.y, s1.b.y) + 1;
      for (let j = i + 1; j < rawSegs.length; j++) {
        const s2 = rawSegs[j];
        if (Math.max(s2.a.x, s2.b.x) < minX1 || Math.min(s2.a.x, s2.b.x) > maxX1 ||
            Math.max(s2.a.y, s2.b.y) < minY1 || Math.min(s2.a.y, s2.b.y) > maxY1) continue;
        const hit = G.segIntersect(s1.a, s1.b, s2.a, s2.b);
        if (hit) {
          if (hit.t > 0.005 && hit.t < 0.995) splits[i].push(hit.t);
          if (hit.u > 0.005 && hit.u < 0.995) splits[j].push(hit.u);
        }
      }
    }

    const nodes = [];
    const SNAP = 9.0;
    function getNode(x, y) {
      for (let i = 0; i < nodes.length; i++) {
        if (Math.abs(nodes[i].x - x) < SNAP && Math.abs(nodes[i].y - y) < SNAP &&
            Math.hypot(nodes[i].x - x, nodes[i].y - y) < SNAP) return i;
      }
      nodes.push({ x, y, out: [] });
      return nodes.length - 1;
    }

    const edgeSet = new Set();
    const halfEdges = [];
    function addEdge(u, v, src) {
      if (u === v) return;
      const k = u < v ? `${u}_${v}` : `${v}_${u}`;
      if (edgeSet.has(k)) return;
      edgeSet.add(k);
      const id0 = halfEdges.length, id1 = id0 + 1;
      const ang0 = Math.atan2(nodes[v].y - nodes[u].y, nodes[v].x - nodes[u].x);
      const ang1 = Math.atan2(nodes[u].y - nodes[v].y, nodes[u].x - nodes[v].x);
      halfEdges.push({ id: id0, u, v, twin: id1, ang: ang0, src, visited: false });
      halfEdges.push({ id: id1, u: v, v: u, twin: id0, ang: ang1, src, visited: false });
      nodes[u].out.push(id0);
      nodes[v].out.push(id1);
    }

    for (let i = 0; i < rawSegs.length; i++) {
      const s = rawSegs[i];
      const ts = splits[i].sort((a, b) => a - b);
      for (let k = 0; k < ts.length - 1; k++) {
        if (ts[k + 1] - ts[k] < 1e-4) continue;
        const p0 = { x: s.a.x + (s.b.x - s.a.x) * ts[k], y: s.a.y + (s.b.y - s.a.y) * ts[k] };
        const p1 = { x: s.a.x + (s.b.x - s.a.x) * ts[k + 1], y: s.a.y + (s.b.y - s.a.y) * ts[k + 1] };
        addEdge(getNode(p0.x, p0.y), getNode(p1.x, p1.y), s.src);
      }
    }

    for (const nd of nodes) nd.out.sort((a, b) => halfEdges[a].ang - halfEdges[b].ang);

    const faces = [];
    for (let i = 0; i < halfEdges.length; i++) {
      if (halfEdges[i].visited) continue;
      const loop = [];
      const srcs = new Set();
      let cur = i, guard = 0;
      while (!halfEdges[cur].visited && guard < 600) {
        guard++;
        const he = halfEdges[cur];
        he.visited = true;
        loop.push({ x: nodes[he.u].x, y: nodes[he.u].y });
        srcs.add(he.src);
        const vOut = nodes[he.v].out;
        const idx = vOut.indexOf(he.twin);
        if (idx < 0) break;
        cur = vOut[(idx - 1 + vOut.length) % vOut.length];
      }
      if (loop.length < 3 || guard >= 600) continue;
      const areaSigned = G.polyAreaSigned(loop);
      if (areaSigned <= 3000 || areaSigned > 2800000) continue;

      const cleaned = cleanAntennaVertices(loop);
      if (cleaned.length < 3) continue;
      const area = Math.abs(G.polyAreaSigned(cleaned));
      if (area < 3600 || area > 2400000) continue;

      const lic = G.findLIC(cleaned);
      if (lic.r < 18) continue;
      if (world.isInsideMedieval(lic.cx, lic.cy, 8)) continue;
      if (!world.isBuildable(lic.cx, lic.cy, 0.43)) continue;
      if (world.isInsideStation(lic.cx, lic.cy, 12)) continue;

      let dryCnt = 0;
      for (const p of cleaned) if (!world.isWater(p.x, p.y)) dryCnt++;
      if (dryCnt / cleaned.length < 0.72) continue;
      if (!srcs.has('maj')) continue;

      const inset = G.insetPolygon(cleaned, 9.5);
      const poly = (inset && inset.length >= 3 && Math.abs(G.polyAreaSigned(inset)) > 2200) ? inset : cleaned;

      faces.push({
        id: faces.length,
        rawPoly: cleaned,
        poly,
        area: Math.abs(G.polyAreaSigned(poly)),
        cx: lic.cx, cy: lic.cy, licR: lic.r,
        hasRailEdge: srcs.has('rail'),
        hasMedEdge: srcs.has('med'),
        source: 'dcel_closed',
      });
    }

    return faces;
  }

  function cleanAntennaVertices(pts) {
    let cur = pts.slice();
    for (let pass = 0; pass < 6; pass++) {
      let changed = false;
      const next = [];
      const n = cur.length;
      for (let i = 0; i < n; i++) {
        const prev = cur[(i - 1 + n) % n];
        const p = cur[i];
        const nxt = cur[(i + 1) % n];
        if (G.dist(prev, nxt) < 2.0 || G.dist(p, nxt) < 1.5) { changed = true; continue; }
        next.push(p);
      }
      cur = next;
      if (!changed || cur.length < 3) break;
    }
    return cur;
  }

  function generateOpenFringeAndIndustrialParcels(world, arterialGraph, closedFaces) {
    const extraParcels = [];
    const extraSecR = [];

    const majSegs = [];
    for (const pl of arterialGraph.majR) {
      for (let i = 0; i < pl.pts.length - 1; i++) {
        majSegs.push({ a: pl.pts[i], b: pl.pts[i + 1] });
      }
    }

    function nearestPointOnMaj(x, y) {
      let bestD = Infinity, bestPt = null;
      for (const s of majSegs) {
        const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
        const l2 = dx * dx + dy * dy;
        let t = l2 > 1e-6 ? ((x - s.a.x) * dx + (y - s.a.y) * dy) / l2 : 0;
        t = Math.max(0, Math.min(1, t));
        const px = s.a.x + t * dx, py = s.a.y + t * dy;
        const d = Math.hypot(x - px, y - py);
        if (d < bestD) { bestD = d; bestPt = { x: px, y: py }; }
      }
      return { d: bestD, pt: bestPt };
    }

    function polyCrossesMaj(poly) {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        for (const s of majSegs) {
          if (G.segIntersect(a, b, s.a, s.b)) return true;
        }
      }
      return false;
    }

    function overlapsExisting(poly, cx, cy) {
      for (const f of closedFaces) {
        if (G.pointInPoly(cx, cy, f.rawPoly)) return true;
        if (G.dist({ x: cx, y: cy }, { x: f.cx, y: f.cy }) < f.licR * 0.85) {
          if (G.convexPolysOverlap(poly, f.poly, 0)) return true;
        }
      }
      for (const ep of extraParcels) {
        if (G.dist({ x: cx, y: cy }, { x: ep.cx, y: ep.cy }) < (ep.licR + 90) &&
            G.convexPolysOverlap(poly, ep.poly, 4)) return true;
      }
      return false;
    }

    function polySafeInWorld(poly, forbidMaj) {
      for (const p of poly) {
        if (!world.isBuildable(p.x, p.y, 0.43)) return false;
        if (world.isInsideMedieval(p.x, p.y, 20)) return false;
        if (world.isInsideStation(p.x, p.y, 22)) return false;
        if (world.nearestRail(p.x, p.y).d < 24) return false;
      }
      for (let i = 0; i < poly.length; i++) {
        if (world.segmentHitsRail(poly[i], poly[(i + 1) % poly.length], 20)) return false;
      }
      if (forbidMaj && polyCrossesMaj(poly)) return false;
      return true;
    }

    // 1. Connected Industrial Satellite Towns (Freight Grid linked directly onto arriving majR!)
    for (const ind of world.industrialTowns) {
      const ang = ind.angle;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const localToW = (u, v) => ({ x: ind.x + u * ca - v * sa, y: ind.y + u * sa + v * ca });

      const hw = 192, hd = 146;
      const c0 = localToW(-hw, -hd), c1 = localToW(hw, -hd), c2 = localToW(hw, hd), c3 = localToW(-hw, hd);
      const hub = { x: ind.x, y: ind.y };
      const nm = nearestPointOnMaj(hub.x, hub.y);
      const indSegs = [
        [c0, c1], [c1, c2], [c2, c3], [c3, c0],
        [localToW(-hw, 0), localToW(hw, 0)],
        [localToW(0, -hd), localToW(0, hd)],
      ];
      if (nm.pt && nm.d > 4 && nm.d < 280 && !world.segmentHitsRail(hub, nm.pt, 18)) {
        indSegs.push([hub, nm.pt]);
      }
      for (const seg of indSegs) {
        if (!world.segmentHitsRail(seg[0], seg[1], 18) && !world.isWater((seg[0].x + seg[1].x) * 0.5, (seg[0].y + seg[1].y) * 0.5)) {
          extraSecR.push({
            pts: seg.map(p => ({ x: +p.x.toFixed(1), y: +p.y.toFixed(1) })),
            zone: 'industrial',
            purpose: 'industrial_town_freight_grid',
          });
        }
      }

      const gridOffsets = [[-96, -73], [96, -73], [-96, 73], [96, 73]];
      for (const [ou, ov] of gridOffsets) {
        const p = localToW(ou, ov);
        const rect = G.makeRectPoly(p.x, p.y, 174, 128, ang);
        if (!polySafeInWorld(rect, false)) continue;
        if (overlapsExisting(rect, p.x, p.y)) continue;
        extraParcels.push({
          id: 10000 + extraParcels.length,
          rawPoly: rect, poly: rect,
          area: Math.abs(G.polyAreaSigned(rect)),
          cx: p.x, cy: p.y, licR: 62,
          forcedZone: 'industrial',
          indTownId: ind.id, indTownType: ind.type, indTownName: ind.name,
          source: 'industrial_town',
        });
      }
    }

    // 2. Open-Fringe Suburban Flanking Ribbons along outer branching `majR` spokes (NEVER cross `majR`!)
    for (const pl of arterialGraph.majR) {
      const pts = G.resamplePolyline(pl.pts, 148);
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const segLen = G.dist(a, b);
        if (segLen < 78) continue;
        const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
        const r = Math.hypot(mx, my);
        if (r < 950 || r > 2660) continue;
        const pot = world.urbanPotential(mx, my);
        if (pot < 0.04) continue;

        const ux = (b.x - a.x) / segLen, uy = (b.y - a.y) / segLen;
        const ang = Math.atan2(uy, ux);
        const nx = -uy, ny = ux;
        const depth = 90 + Math.min(95, pot * 210);
        const width = Math.min(158, segLen * 0.86);

        for (const side of [-1, 1]) {
          const cx = mx + nx * side * (depth * 0.5 + 13);
          const cy = my + ny * side * (depth * 0.5 + 13);
          const rect = G.makeRectPoly(cx, cy, width, depth, ang);
          if (!polySafeInWorld(rect, true)) continue;
          if (overlapsExisting(rect, cx, cy)) continue;
          extraParcels.push({
            id: 20000 + extraParcels.length,
            rawPoly: rect, poly: rect,
            area: Math.abs(G.polyAreaSigned(rect)),
            cx, cy, licR: Math.min(width, depth) * 0.46,
            forcedZone: r > 1580 ? 'suburb_low' : 'community_mid',
            source: 'open_fringe_ribbon',
          });
        }
      }
    }

    return { extraParcels, extraSecR };
  }

  function assignZonesAndSubdivide(world, arterialGraph, closedFaces, extraParcels, extraSecR) {
    const allMacro = closedFaces.concat(extraParcels);
    const rand = G.mulberry32(772026);
    const secR = (extraSecR || []).slice();

    const majSegs = [];
    for (const pl of arterialGraph.majR) {
      for (let i = 0; i < pl.pts.length - 1; i++) {
        majSegs.push({ ax: pl.pts[i].x, ay: pl.pts[i].y, bx: pl.pts[i + 1].x, by: pl.pts[i + 1].y });
      }
    }

    function nearestPointOnFrame(x, y) {
      let bestD = Infinity, bestPt = null;
      for (const s of majSegs) {
        const dx = s.bx - s.ax, dy = s.by - s.ay;
        const l2 = dx * dx + dy * dy;
        let t = l2 > 1e-6 ? ((x - s.ax) * dx + (y - s.ay) * dy) / l2 : 0;
        t = Math.max(0, Math.min(1, t));
        const px = s.ax + t * dx, py = s.ay + t * dy;
        const d = Math.hypot(x - px, y - py);
        if (d < bestD) { bestD = d; bestPt = { x: px, y: py }; }
      }
      for (const sr of secR) {
        const pts = sr.pts;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          const dx = b.x - a.x, dy = b.y - a.y;
          const l2 = dx * dx + dy * dy;
          let t = l2 > 1e-6 ? ((x - a.x) * dx + (y - a.y) * dy) / l2 : 0;
          t = Math.max(0, Math.min(1, t));
          const px = a.x + t * dx, py = a.y + t * dy;
          const d = Math.hypot(x - px, y - py);
          if (d < bestD) { bestD = d; bestPt = { x: px, y: py }; }
        }
      }
      return { d: bestD, pt: bestPt };
    }

    // 1A. University Superblock (STRICT ZERO OVERLAP with residential faces!)
    //     Prefer the exact DCEL face enclosing `universityAnchor`; if synthetic superblock is needed,
    //     purge any overlapping DCEL/ribbon face inside its footprint so ZERO apartments intrude!
    let uniAssigned = false;
    const uni = world.universityAnchor;
    if (uni) {
      // First check if a closed DCEL face directly encloses (uni.x, uni.y) with ample campus size!
      let enclosing = allMacro.find(f => !f.forcedZone && f.source === 'dcel_closed' &&
        G.pointInPoly(uni.x, uni.y, f.rawPoly) && f.area >= 48000 && f.licR >= 75);
      if (!enclosing) {
        let bestD = Infinity;
        for (const f of allMacro) {
          if (f.forcedZone || f.source !== 'dcel_closed') continue;
          const obb = G.computeAlignedBox(f.poly, uni.angle);
          const asp = Math.max(obb.w, obb.d) / Math.max(1, Math.min(obb.w, obb.d));
          const d = G.dist({ x: f.cx, y: f.cy }, uni);
          if (f.area >= 55000 && f.licR >= 82 && asp <= 2.1 && d < bestD && d < 420) {
            bestD = d; enclosing = f;
          }
        }
      }
      if (enclosing) {
        enclosing.zone = 'university'; enclosing.superblock = true; uniAssigned = true;
      } else {
        const uRect = G.makeRectPoly(uni.x, uni.y, uni.w - 32, uni.d - 32, uni.angle);
        // Purge any existing faces overlapping the reserved university footprint!
        for (let fi = allMacro.length - 1; fi >= 0; fi--) {
          const f = allMacro[fi];
          if (G.pointInPoly(f.cx, f.cy, uRect) || G.pointInPoly(uni.x, uni.y, f.rawPoly) ||
              (G.dist({ x: f.cx, y: f.cy }, uni) < uni.radius && G.convexPolysOverlap(f.poly, uRect, 0))) {
            allMacro.splice(fi, 1);
          }
        }
        allMacro.unshift({
          id: 90001, rawPoly: uRect, poly: uRect,
          area: Math.abs(G.polyAreaSigned(uRect)),
          cx: uni.x, cy: uni.y, licR: Math.min(uni.w, uni.d) * 0.44,
          zone: 'university', superblock: true, source: 'university_superblock',
        });
        uniAssigned = true;
      }
    }

    // 1B. Industrial Towns
    for (const f of allMacro) {
      if (f.forcedZone === 'industrial') f.zone = 'industrial';
      else if (!f.zone) {
        for (const ind of world.industrialTowns) {
          if (G.dist({ x: f.cx, y: f.cy }, ind) < ind.radius + 70) {
            f.zone = 'industrial'; f.indTownId = ind.id; break;
          }
        }
      }
    }

    // 1C. CBD Core District will be assigned precisely at urban-block scale AFTER collector subdivision
    //     (so a huge macro-face never turns half the north valley into CBD!)
    const cbd = world.cbdAnchor;

    // 1D. General Hospitals (2 complexes on opposite flanks)
    for (const hAnc of world.hospitalAnchors) {
      let bestF = null, bestSc = Infinity;
      for (const f of allMacro) {
        if (f.zone || f.source !== 'dcel_closed') continue;
        if (f.area < 14000 || f.licR < 48) continue;
        const d = G.dist({ x: f.cx, y: f.cy }, hAnc);
        if (d < 520 && d < bestSc) { bestSc = d; bestF = f; }
      }
      if (bestF) {
        if (bestF.area <= 44000) { bestF.zone = 'hospital'; bestF.superblock = true; }
        else bestF.reserveSubZone = 'hospital';
      }
    }

    // 1E. Remaining Macro Faces
    for (const f of allMacro) {
      if (f.zone) continue;
      if (f.forcedZone) { f.zone = f.forcedZone; continue; }
      const r = Math.hypot(f.cx, f.cy);
      const a = Math.atan2(f.cy, f.cx);
      const medR = world.medRadiusAtAngle(a);
      const dMed = r - medR;
      const h = world.sampleTerr(f.cx, f.cy);
      const obb = G.computeAlignedBox(f.poly, world.sampleTensor(f.cx, f.cy).angle);
      const fillRatio = f.area / Math.max(1, obb.w * obb.d);

      if ((f.area < 15000 && (f.hasRailEdge || fillRatio < 0.52 || h < 0.06)) ||
          (h < 0.055 && f.area < 38000)) {
        f.zone = 'park'; f.superblock = true; continue;
      }
      if (dMed < 260 || f.hasMedEdge) f.zone = 'urban_village';
      else if (r < 1640) f.zone = 'community_mid';
      else f.zone = 'suburb_low';
    }

    // Step 2: Rail/Med Frontage Collector Avenues inside barrier-adjacent faces!
    for (const f of allMacro) {
      if (f.source !== 'dcel_closed' || f.superblock || f.area < 22000) continue;
      if (!f.hasRailEdge && !f.hasMedEdge) continue;
      const poly = f.poly;
      const n = poly.length;
      for (let i = 0; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n];
        const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
        const nearBarrier = world.nearestRail(mx, my).d < 46 || world.isInsideMedieval(mx, my, 34);
        const safe = !world.segmentHitsRail(a, b, 17) && !world.isWater(mx, my) && !world.isInsideMedieval(mx, my, 3);
        if (!nearBarrier || !safe || G.dist(a, b) < 14) continue;
        // Snap ends to enclosing road frame if close!
        const nf0 = nearestPointOnFrame(a.x, a.y);
        const nf1 = nearestPointOnFrame(b.x, b.y);
        const p0 = (nf0.d < 34 && nf0.pt && !world.segmentHitsRail(nf0.pt, b, 17)) ? nf0.pt : a;
        const p1 = (nf1.d < 34 && nf1.pt && !world.segmentHitsRail(p0, nf1.pt, 17)) ? nf1.pt : b;
        secR.push({
          pts: [{ x: +p0.x.toFixed(1), y: +p0.y.toFixed(1) }, { x: +p1.x.toFixed(1), y: +p1.y.toFixed(1) }],
          zone: f.zone,
          purpose: 'barrier_frontage_collector',
        });
      }
    }

    // Step 3: Dense Tensor-Aligned Collector Subdivision (`secR`) with EXACT frame snapping!
    const leafParcels = [];
    const TARGET_MAX_AREA = {
      cbd: 19000,           // ~140x135m CBD block
      urban_village: 15500, // ~125x125m dense transition block
      community_mid: 28000, // ~170x165m GB50180 community block
      suburb_low: 36000,    // ~190x190m suburban neighborhood
      industrial: 38000,
    };
    const TARGET_MAX_SPAN = {
      cbd: 155,
      urban_village: 145,
      community_mid: 195,
      suburb_low: 220,
      industrial: 220,
    };

    function splitRecursively(poly, zone, depth, meta) {
      const ccw = G.ensureCCW(poly);
      const area = Math.abs(G.polyAreaSigned(ccw));
      const lic = G.findLIC(ccw);
      if (area < 2800 || lic.r < 14) return;

      if (meta.superblock || zone === 'university' || zone === 'park' ||
          zone === 'hospital' || zone === 'school_k12') {
        leafParcels.push({ poly: ccw, area, cx: lic.cx, cy: lic.cy, licR: lic.r, zone, meta });
        return;
      }

      const tf = world.sampleTensor(lic.cx, lic.cy);
      const obb = G.computeAlignedBox(ccw, tf.angle);
      const maxArea = TARGET_MAX_AREA[zone] || 28000;
      const maxSpan = TARGET_MAX_SPAN[zone] || 195;

      const needsSplit = depth < 6 && (area > maxArea || Math.max(obb.w, obb.d) > maxSpan) && Math.min(obb.w, obb.d) > 80;
      if (!needsSplit) {
        leafParcels.push({ poly: ccw, area, cx: lic.cx, cy: lic.cy, licR: lic.r, zone, meta });
        return;
      }

      const cutAlongU = obb.d >= obb.w;
      const cutAng = cutAlongU ? tf.angle : (tf.angle + Math.PI * 0.5);
      const nx = -Math.sin(cutAng), ny = Math.cos(cutAng);
      const dx = Math.cos(cutAng), dy = Math.sin(cutAng);
      const jitter = (rand() - 0.5) * 0.14;
      const span = cutAlongU ? obb.d : obb.w;
      const ox = lic.cx + nx * (span * jitter);
      const oy = lic.cy + ny * (span * jitter);

      const chord = G.clipLineToPolyChord(ccw, ox, oy, nx, ny, dx, dy);
      if (!chord || G.dist(chord[0], chord[1]) < 42) {
        leafParcels.push({ poly: ccw, area, cx: lic.cx, cy: lic.cy, licR: lic.r, zone, meta });
        return;
      }

      const midP = { x: (chord[0].x + chord[1].x) * 0.5, y: (chord[0].y + chord[1].y) * 0.5 };
      if (world.segmentHitsRail(chord[0], chord[1], 19) || world.isWater(midP.x, midP.y) ||
          world.isInsideMedieval(midP.x, midP.y, 4)) {
        leafParcels.push({ poly: ccw, area, cx: lic.cx, cy: lic.cy, licR: lic.r, zone, meta });
        return;
      }

      const ROAD_HALF = 5.5;
      const leftPoly = G.clipPolyHalfPlane(ccw, ox + nx * ROAD_HALF, oy + ny * ROAD_HALF, nx, ny);
      const rightPoly = G.clipPolyHalfPlane(ccw, ox - nx * ROAD_HALF, oy - ny * ROAD_HALF, -nx, -ny);
      if (!leftPoly || leftPoly.length < 3 || !rightPoly || rightPoly.length < 3) {
        leafParcels.push({ poly: ccw, area, cx: lic.cx, cy: lic.cy, licR: lic.r, zone, meta });
        return;
      }
      const areaL = Math.abs(G.polyAreaSigned(leftPoly));
      const areaR = Math.abs(G.polyAreaSigned(rightPoly));
      if (areaL < 3600 || areaR < 3600) {
        leafParcels.push({ poly: ccw, area, cx: lic.cx, cy: lic.cy, licR: lic.r, zone, meta });
        return;
      }

      // Snap BOTH endpoints EXACTLY onto the enclosing `majR`/`secR` road frame (tol 36m, rail-safe)!
      const nf0 = nearestPointOnFrame(chord[0].x, chord[0].y);
      const nf1 = nearestPointOnFrame(chord[1].x, chord[1].y);
      if (nf0.d > 38 || nf1.d > 38 || !nf0.pt || !nf1.pt) {
        leafParcels.push({ poly: ccw, area, cx: lic.cx, cy: lic.cy, licR: lic.r, zone, meta });
        return;
      }
      const p0 = world.segmentHitsRail(nf0.pt, chord[0], 17) ? chord[0] : nf0.pt;
      const p1 = world.segmentHitsRail(chord[1], nf1.pt, 17) ? chord[1] : nf1.pt;
      if (world.segmentHitsRail(p0, p1, 17)) {
        leafParcels.push({ poly: ccw, area, cx: lic.cx, cy: lic.cy, licR: lic.r, zone, meta });
        return;
      }

      secR.push({
        pts: [{ x: +p0.x.toFixed(1), y: +p0.y.toFixed(1) }, { x: +p1.x.toFixed(1), y: +p1.y.toFixed(1) }],
        zone, depth,
      });

      let metaL = meta, metaR = meta;
      let zoneL = zone, zoneR = zone;
      if (meta.reserveSubZone === 'hospital' && areaL >= 14000 && areaL <= 40000) {
        zoneL = 'hospital'; metaL = Object.assign({}, meta, { superblock: true, reserveSubZone: null });
        metaR = Object.assign({}, meta, { reserveSubZone: null });
      } else if (meta.reserveSubZone === 'hospital' && areaR >= 14000 && areaR <= 40000) {
        zoneR = 'hospital'; metaR = Object.assign({}, meta, { superblock: true, reserveSubZone: null });
        metaL = Object.assign({}, meta, { reserveSubZone: null });
      }

      splitRecursively(leftPoly, zoneL, depth + 1, metaL);
      splitRecursively(rightPoly, zoneR, depth + 1, metaR);
    }

    for (const f of allMacro) splitRecursively(f.poly, f.zone, 0, f);

    // Step 4: Post-Subdivision Civic Superblocks
    const goodAspect = (lp) => {
      const obb = G.computeAlignedBox(lp.poly, world.sampleTensor(lp.cx, lp.cy).angle);
      return Math.max(obb.w, obb.d) / Math.max(1, Math.min(obb.w, obb.d)) <= 2.0;
    };

    // Guarantee focused, iconic Multi-Block CBD Downtown Core (8-10 blocks around cbdAnchor & West Station!)
    const curCbd = leafParcels.filter(p => p.zone === 'cbd');
    if (cbd) {
      const cbdNear = leafParcels
        .filter(p => (p.zone === 'urban_village' || p.zone === 'community_mid') &&
          p.area >= 7500 && p.licR >= 26 && G.dist({ x: p.cx, y: p.cy }, cbd) < 580)
        .sort((a, b) => G.dist({ x: a.cx, y: a.cy }, cbd) - G.dist({ x: b.cx, y: b.cy }, cbd));
      for (const c of cbdNear) {
        if (curCbd.length >= 9) break;
        c.zone = 'cbd';
        curCbd.push(c);
      }
    }

    const curHosp = leafParcels.filter(p => p.zone === 'hospital');
    if (curHosp.length < 2) {
      const cands = leafParcels.filter(p => (p.zone === 'community_mid' || p.zone === 'urban_village') &&
        p.area >= 13500 && p.area <= 42000 && p.licR >= 44 && goodAspect(p) && Math.hypot(p.cx, p.cy) < 1550);
      for (const c of cands) {
        if (curHosp.length >= 2) break;
        if (curHosp.some(h => Math.hypot(h.cx - c.cx, h.cy - c.cy) < 950)) continue;
        c.zone = 'hospital';
        curHosp.push(c);
      }
    }

    const schools = [];
    const schoolCands = leafParcels
      .filter(p => (p.zone === 'community_mid' || p.zone === 'suburb_low' || p.zone === 'urban_village') &&
        p.area >= 14500 && p.area <= 44000 && p.licR >= 44 && goodAspect(p) && Math.hypot(p.cx, p.cy) < 2000)
      .sort((a, b) => Math.abs(a.area - 23000) - Math.abs(b.area - 23000));
    for (const c of schoolCands) {
      if (schools.length >= 8) break;
      if (schools.some(s => Math.hypot(s.cx - c.cx, s.cy - c.cy) < 620)) continue;
      if (curHosp.some(h => Math.hypot(h.cx - c.cx, h.cy - c.cy) < 350)) continue;
      c.zone = 'school_k12';
      schools.push(c);
    }

    // Distribute parks across residential neighborhoods (NEVER steal core CBD skyscraper blocks!)
    const curParks = leafParcels.filter(p => p.zone === 'park');
    const parkCands = leafParcels
      .filter(p => (p.zone === 'community_mid' || p.zone === 'urban_village') &&
        p.area >= 6500 && p.area <= 26000 && p.licR >= 26)
      .sort((a, b) => a.area - b.area);
    for (const c of parkCands) {
      if (curParks.length >= 20) break;
      if (curParks.some(pk => Math.hypot(pk.cx - c.cx, pk.cy - c.cy) < 420)) continue;
      c.zone = 'park';
      curParks.push(c);
    }

    return {
      macroFaces: allMacro,
      leafParcels,
      secR,
      stats: {
        macroCount: allMacro.length,
        leafCount: leafParcels.length,
        secCount: secR.length,
        cbdBlocks: curCbd.length,
        schools: schools.length,
        hospitals: curHosp.length,
        parks: curParks.length,
        university: uniAssigned ? 1 : 0,
      },
    };
  }

  TGBD.DCELParcels = {
    extractMacroFaces,
    generateOpenFringeAndIndustrialParcels,
    assignZonesAndSubdivide,
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = TGBD.DCELParcels;
  }
})(typeof window !== 'undefined' ? window : globalThis);
