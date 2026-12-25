/**
 * @file js/park_structures.js
 * @description Entity-Preserving LOD0-LOD2 Procedural Park Architecture & Landscape Builder
 *   Includes:
 *   - Conformal arbitrary-polygon park ground slabs, raised stone curbs, perimeter walkways (NO GRASS BLADES!)
 *   - Organic lakes, lotus ponds, lakeside boardwalk piers & central islands
 *   - Meandering rivers/streams with stone banks & stepping stones
 *   - Sculpted Rockeries (Taihu scholar peaks with waterfalls, Alpine boulder mounds, Zen stone gardens)
 *   - Bridges (Arched Stone, Chinese Zigzag Timber, Modern White-Steel Cable Footbridge)
 *   - Park Architecture (Chinese Hex/Oct Pavilions, Modern Timber/Glass Pavilions, Domed Glass Conservatory,
 *     Pergolas, Tiered/Dry Fountains, Sunken Amphitheater, Playgrounds, Tennis/Basketball Courts,
 *     Clock Towers, Modern CBD Sculptures, Tea/Cafe Kiosks, Benches & 4.2m Park Lamps)
 */
(function (global) {
  'use strict';

  const ParkLab = (global.ParkLab = global.ParkLab || {});
  const P = ParkLab.Poly;

  // ==================== BATCHED MULTI-CHANNEL GEOMETRY BUILDER ====================
  class ParkMeshBuilder {
    constructor(lodLevel) {
      this.lod = lodLevel | 0; // 0, 1, 2
      this.channels = {};
      this.entities = new Set();
      this.triCount = 0;
    }

    markEntity(name) {
      this.entities.add(name);
    }

    _chan(matKey) {
      if (!this.channels[matKey]) {
        this.channels[matKey] = { pos: [], norm: [], uv: [], col: [], idx: [], vCount: 0 };
      }
      return this.channels[matKey];
    }

    /** Push any BufferGeometry with world matrix & sRGB hex vertex color. */
    addGeo(geo, matKey, colorHex, matrix) {
      const ch = this._chan(matKey);
      const posAttr = geo.attributes.position;
      if (!posAttr || posAttr.count === 0) return;

      let normAttr = geo.attributes.normal;
      if (!normAttr) {
        geo.computeVertexNormals();
        normAttr = geo.attributes.normal;
      }
      const uvAttr = geo.attributes.uv;
      const c = new THREE.Color(colorHex != null ? colorHex : 0xffffff).convertSRGBToLinear();

      const nMat = matrix ? new THREE.Matrix3().getNormalMatrix(matrix) : null;
      const v = new THREE.Vector3();
      const n = new THREE.Vector3();
      const baseV = ch.vCount;

      for (let i = 0; i < posAttr.count; i++) {
        v.fromBufferAttribute(posAttr, i);
        if (matrix) v.applyMatrix4(matrix);
        ch.pos.push(v.x, v.y, v.z);

        n.fromBufferAttribute(normAttr, i);
        if (nMat) n.applyMatrix3(nMat).normalize();
        ch.norm.push(n.x, n.y, n.z);

        if (uvAttr) {
          ch.uv.push(uvAttr.getX(i), uvAttr.getY(i));
        } else {
          // World-space planar UV projection so stone/turf/water textures tile cleanly with zero stretch!
          ch.uv.push(v.x, v.z);
        }
        ch.col.push(c.r, c.g, c.b);
      }

      if (geo.index) {
        const arr = geo.index.array;
        for (let i = 0; i < arr.length; i++) ch.idx.push(baseV + arr[i]);
        this.triCount += arr.length / 3;
      } else {
        for (let i = 0; i < posAttr.count; i++) ch.idx.push(baseV + i);
        this.triCount += posAttr.count / 3;
      }
      ch.vCount += posAttr.count;
    }

    addBox(w, h, d, x, y, z, matKey, colorHex, rotY, rotX, rotZ) {
      const g = new THREE.BoxGeometry(w, h, d);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX || 0, rotY || 0, rotZ || 0, 'YXZ'));
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
      this.addGeo(g, matKey, colorHex, m);
      g.dispose();
    }

    addCyl(rt, rb, h, segs, x, y, z, matKey, colorHex, rotY, rotX, rotZ) {
      const effSeg = this.lod === 0 ? segs : (this.lod === 1 ? Math.max(5, Math.round(segs * 0.55)) : Math.max(4, Math.round(segs * 0.35)));
      const g = new THREE.CylinderGeometry(rt, rb, h, effSeg);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX || 0, rotY || 0, rotZ || 0, 'YXZ'));
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
      this.addGeo(g, matKey, colorHex, m);
      g.dispose();
    }

    addCone(r, h, segs, x, y, z, matKey, colorHex, rotY) {
      this.addCyl(0.02, r, h, segs, x, y, z, matKey, colorHex, rotY);
    }

    /** Extrude arbitrary 2D {x,z} polygon cleanly into world XZ from y0 to y0 + height. */
    addPolyPrism(poly, y0, height, matKey, colorHex, bevel) {
      if (!poly || poly.length < 3 || height <= 0.001) return;
      const shape = P.polyToShape(poly);
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: height,
        bevelEnabled: !!bevel && this.lod === 0,
        bevelThickness: bevel ? 0.06 : 0,
        bevelSize: bevel ? 0.06 : 0,
        bevelSegments: 1,
      });
      g.rotateX(-Math.PI / 2);
      g.translate(0, y0, 0);
      // Set world-space top-down planar UVs so canvas textures tile uniformly across arbitrary polygons!
      const pos = g.attributes.position;
      const uvs = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        uvs[i * 2] = pos.getX(i);
        uvs[i * 2 + 1] = pos.getZ(i);
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      this.addGeo(g, matKey, colorHex, null);
      g.dispose();
    }

    /** Flat horizontal polygon sheet at exact height y (e.g., water surfaces, paths, court markings). */
    addPolySheet(poly, y, matKey, colorHex) {
      if (!poly || poly.length < 3) return;
      const shape = P.polyToShape(poly);
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(-Math.PI / 2);
      g.translate(0, y, 0);
      const pos = g.attributes.position;
      const uvs = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        uvs[i * 2] = pos.getX(i);
        uvs[i * 2 + 1] = pos.getZ(i);
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      this.addGeo(g, matKey, colorHex, null);
      g.dispose();
    }

    /** Extrude a hollow ring (outerPoly minus innerPoly) — ideal for stone curbs, perimeter walkways, embankments! */
    addPolyRing(outerPoly, innerPoly, y0, height, matKey, colorHex) {
      if (!outerPoly || outerPoly.length < 3) return;
      if (!innerPoly || innerPoly.length < 3) {
        this.addPolyPrism(outerPoly, y0, height, matKey, colorHex, false);
        return;
      }
      const shape = P.polyToShape(outerPoly);
      const hole = new THREE.Path();
      // Hole should wind opposite to outer CCW -> CW
      const ccwIn = P.ensureCCW(innerPoly).slice().reverse();
      hole.moveTo(ccwIn[0].x, -ccwIn[0].z);
      for (let i = 1; i < ccwIn.length; i++) hole.lineTo(ccwIn[i].x, -ccwIn[i].z);
      hole.closePath();
      shape.holes.push(hole);

      const g = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      g.translate(0, y0, 0);
      const pos = g.attributes.position;
      const uvs = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        uvs[i * 2] = pos.getX(i);
        uvs[i * 2 + 1] = pos.getZ(i);
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      this.addGeo(g, matKey, colorHex, null);
      g.dispose();
    }

    toGroup(materials, name) {
      const grp = new THREE.Group();
      grp.name = name || `ParkArch_LOD${this.lod}`;
      for (const [matKey, ch] of Object.entries(this.channels)) {
        if (!ch.pos.length) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(ch.pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(ch.norm, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(ch.uv, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(ch.col, 3));
        geo.setIndex(ch.idx);
        const mesh = new THREE.Mesh(geo, materials[matKey] || materials.stone);
        mesh.name = `park_${matKey}`;
        mesh.castShadow = (matKey !== 'water' && matKey !== 'ground');
        mesh.receiveShadow = true;
        grp.add(mesh);
      }
      return grp;
    }
  }

  // ==================== 1. CONFORMAL PARK GROUND & PERIMETER CURB ====================
  function buildParkGround(b, poly, opts) {
    const o = opts || {};
    const S = ParkLab.SWATCH;
    b.markEntity('ground_base');
    b.markEntity('perimeter_curb');

    // Outer perimeter limestone curb rim (flush with city sidewalks in CBD integration!)
    const curbW = o.curbWidth != null ? o.curbWidth : 0.75;
    const innerCurb = P.insetPolygon(poly, curbW);
    b.addPolyPrism(poly, -0.36, 0.36, 'stone', o.curbColor || S.curbStone, false);

    // Stylized matte park ground surface (NO GRASS BLADES!)
    if (innerCurb) {
      b.addPolyPrism(innerCurb, 0.0, 0.08, 'ground', o.groundColor || S.turfWarm, false);
      // Raised outer stone border lip around the park edges
      b.addPolyRing(poly, innerCurb, 0.0, 0.14, 'stone', o.curbColor || S.curbStone);
    } else {
      b.addPolyPrism(poly, 0.0, 0.08, 'ground', o.groundColor || S.turfWarm, false);
    }

    // Optional perimeter promenade walkway inside the curb
    if (o.perimeterWalk) {
      const walkOuter = P.insetPolygon(poly, curbW + 0.25);
      const walkInner = P.insetPolygon(poly, curbW + 0.25 + (o.walkWidth || 2.0));
      if (walkOuter && walkInner) {
        b.markEntity('perimeter_walkway');
        b.addPolyRing(walkOuter, walkInner, 0.08, 0.05, 'stone', o.walkColor || S.paveLight);
      }
    }
  }

  // ==================== 2. ORGANIC LAKES, PONDS & BOARDWALK PIERS ====================
  function buildLake(b, lakePoly, opts) {
    if (!lakePoly || lakePoly.length < 3) return;
    const o = opts || {};
    const S = ParkLab.SWATCH;
    b.markEntity('lake_water');
    b.markEntity('lake_embankment');

    // Stepped stone/timber retaining bank slightly outside lake edge
    const bankInner = P.insetPolygon(lakePoly, o.bankWidth || 0.75);
    const waterPoly = bankInner || lakePoly;

    // Retaining curb ring
    if (bankInner) {
      b.addPolyRing(
        lakePoly, bankInner, 0.06, 0.14,
        o.bankMat || 'stone',
        o.bankColor || S.bankStone
      );
    }

    // Deeper pond bed for realistic aquatic depth (prevents flat sticker look!)
    b.addPolySheet(waterPoly, 0.095, 'stone', o.bedColor || S.waterBed);
    // Luminous sky-reflecting water sheet
    b.addPolySheet(waterPoly, 0.175, 'water', o.waterColor || S.waterLake);

    // Optional floating lotus pads & blossoms (LOD0: 14-20 pads + blooms, LOD1: 8, LOD2: 4)
    if (o.lotus) {
      b.markEntity('lotus_pads');
      const lic = P.findLIC(waterPoly);
      const rand = P.mulberry32(o.seed || 331);
      const count = b.lod === 0 ? Math.min(20, Math.max(8, Math.round(lic.r * 1.9))) : (b.lod === 1 ? 8 : 4);
      const bb = P.polyBounds(waterPoly);
      let placed = 0;
      for (let tries = 0; tries < count * 8 && placed < count; tries++) {
        const px = bb.minX + rand() * bb.width;
        const pz = bb.minZ + rand() * bb.depth;
        if (!P.pointInPoly(px, pz, waterPoly) || P.distToPolyEdges(px, pz, waterPoly) < 0.8) continue;
        if (o.island && Math.hypot(px - o.island.cx, pz - o.island.cz) < o.island.r + 1.0) continue;
        const pr = 0.42 + rand() * 0.32;
        b.addCyl(pr, pr, 0.03, 7, px, 0.195, pz, 'ground', S.lotusPad, rand() * 6.28);
        if (placed % 3 === 0) {
          b.addCone(pr * 0.36, 0.18, 5, px, 0.28, pz, 'sport', S.lotusBloom, rand() * 6.28);
        }
        placed++;
      }
    }

    // Optional central island inside the lake
    if (o.island && o.island.poly && o.island.poly.length >= 3) {
      b.markEntity('lake_island');
      b.addPolyPrism(o.island.poly, 0.09, 0.30, 'stone', S.bankStone, false);
      const islTop = P.insetPolygon(o.island.poly, 0.45);
      if (islTop) b.addPolyPrism(islTop, 0.39, 0.06, 'ground', S.turfLush, false);
    }

    // Optional wooden viewing pier extending slightly onto lake
    if (o.pier) {
      b.markEntity('lakeside_pier');
      const { x, z, angle, len, w } = o.pier;
      const ca = Math.cos(angle), sa = Math.sin(angle);
      b.addBox(len, 0.14, w, x, 0.32, z, 'wood', S.boardwalkWood, -angle);
      // Timber pilings
      const posts = b.lod === 0 ? 4 : 2;
      for (let i = 0; i < posts; i++) {
        const s = (i / Math.max(1, posts - 1) - 0.5) * (len * 0.82);
        for (const side of [-1, 1]) {
          const px = x + ca * s - sa * side * (w * 0.42);
          const pz = z + sa * s + ca * side * (w * 0.42);
          b.addCyl(0.08, 0.09, 0.50, 6, px, 0.25, pz, 'wood', S.teakWood);
        }
      }
      if (b.lod <= 1) {
        // Low railing on sides
        for (const side of [-1, 1]) {
          const rx = x - sa * side * (w * 0.45);
          const rz = z + ca * side * (w * 0.45);
          b.addBox(len * 0.92, 0.07, 0.07, rx, 0.72, rz, 'wood', S.cedarWood, -angle);
        }
      }
    }
  }

  // ==================== 3. MEANDERING RIVERS & STREAMS ====================
  function buildRiver(b, pts, width, poly, opts) {
    if (!pts || pts.length < 2) return null;
    const o = opts || {};
    const S = ParkLab.SWATCH;
    b.markEntity('river_channel');

    const bankPoly = P.buildRibbonPolygon(pts, width * 0.5 + 0.65);
    const waterPoly = P.buildRibbonPolygon(pts, width * 0.5);
    if (!waterPoly) return null;

    // Clamp every vertex strictly inside park poly!
    const lic = P.findLIC(poly);
    const clampLoop = (lp, m) => P.ensureCCW(lp.map((p) => P.clampPointInside(p.x, p.z, lic.cx, lic.cz, poly, m)));
    const safeBank = clampLoop(bankPoly, 0.85);
    const safeWater = clampLoop(waterPoly, 1.15);

    b.addPolyPrism(safeBank, 0.06, 0.12, 'stone', o.bankColor || S.bankStone, false);
    b.addPolySheet(safeWater, 0.10, 'stone', S.waterBed);
    b.addPolySheet(safeWater, 0.185, 'water', o.waterColor || S.waterRiver);

    // Optional decorative smooth river boulders along banks (entity-preserved across LOD0-LOD2!)
    if (o.boulders) {
      b.markEntity('river_boulders');
      const rand = P.mulberry32(o.seed || 515);
      const step = b.lod === 0 ? 2 : (b.lod === 1 ? 4 : 6);
      for (let i = 1; i < pts.length - 1; i += step) {
        const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
        let tx = p2.x - p0.x, tz = p2.z - p0.z;
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl; tz /= tl;
        const side = (i % 4 === 0) ? 1 : -1;
        const bx = p1.x - tz * side * (width * 0.52 + 0.35);
        const bz = p1.z + tx * side * (width * 0.52 + 0.35);
        if (!P.pointInPoly(bx, bz, poly) || P.distToPolyEdges(bx, bz, poly) < 1.2) continue;
        const br = 0.35 + rand() * 0.35;
        const g = b.lod === 2 ? new THREE.OctahedronGeometry(br, 0) : new THREE.DodecahedronGeometry(br, 0);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(bx, 0.18 + br * 0.25, bz),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(), rand() * 6, rand())),
          new THREE.Vector3(1.25, 0.65, 1.05)
        );
        b.addGeo(g, 'rock', i % 3 === 0 ? S.rockWarm : S.rockTaihu, m);
        g.dispose();
      }
    }

    // Optional stepping stones across shallow brook
    if (o.steppingStones && pts.length >= 5) {
      b.markEntity('stepping_stones');
      const mid = pts[Math.floor(pts.length * 0.35)];
      const nxt = pts[Math.floor(pts.length * 0.35) + 1];
      const ang = Math.atan2(nxt.z - mid.z, nxt.x - mid.x) + Math.PI * 0.5;
      const nx = Math.cos(ang), nz = Math.sin(ang);
      const count = b.lod === 0 ? 5 : 3;
      for (let k = 0; k < count; k++) {
        const s = (k / Math.max(1, count - 1) - 0.5) * (width * 0.85);
        b.addCyl(0.38, 0.42, 0.16, 6, mid.x + nx * s, 0.17, mid.z + nz * s, 'stone', S.paveWarm, k * 0.5);
      }
    }
    return safeBank;
  }

  // ==================== 4. PATHS & PLAZAS ====================
  function buildPathRibbon(b, pts, width, poly, matKey, colorHex, yLift) {
    if (!pts || pts.length < 2) return null;
    const rib = P.buildRibbonPolygon(pts, width * 0.5);
    if (!rib) return null;
    const lic = P.findLIC(poly);
    const safe = P.ensureCCW(rib.map((p) => P.clampPointInside(p.x, p.z, lic.cx, lic.cz, poly, 0.85)));
    b.markEntity('park_path');
    b.addPolyPrism(safe, yLift || 0.08, 0.045, matKey || 'stone', colorHex || ParkLab.SWATCH.gravelPath, false);
    return safe;
  }

  function buildPlaza(b, cx, cz, rx, rz, sides, angle, colorHex, ringHex) {
    const S = ParkLab.SWATCH;
    b.markEntity('civic_plaza');
    const n = Math.max(4, sides || 16);
    const ca = Math.cos(angle || 0), sa = Math.sin(angle || 0);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (n === 4 ? Math.PI * 0.25 : 0);
      const lx = Math.cos(a) * rx;
      const lz = Math.sin(a) * rz;
      pts.push({ x: cx + lx * ca - lz * sa, z: cz + lx * sa + lz * ca });
    }
    const ccw = P.ensureCCW(pts);
    b.addPolyPrism(ccw, 0.08, 0.07, 'stone', colorHex || S.paveLight, false);
    const inner = P.insetPolygon(ccw, Math.min(0.65, Math.min(rx, rz) * 0.16));
    if (inner && ringHex) {
      b.addPolyRing(ccw, inner, 0.15, 0.025, 'stone', ringHex);
    }
    return ccw;
  }

  // ==================== 5. SCULPTED ROCKERIES (假山 / 叠石 / 枯山水) ====================
  function buildRockery(b, cx, cz, r, h, seed, style, poly) {
    const S = ParkLab.SWATCH;
    const rand = P.mulberry32(seed || 808);
    b.markEntity('rockery_formation');

    // Zen dry stone garden (枯山水): raked pale sand ring + sculpted moss rocks
    if (style === 'zen') {
      const zenRing = P.makeOrganicLoop(cx, cz, r, r * 0.84, rand() * 3.14, seed + 17, poly, 1.3, 18);
      b.addPolyPrism(zenRing, 0.08, 0.12, 'stone', S.bankStone, false);
      const sand = P.insetPolygon(zenRing, 0.42);
      if (sand) b.addPolyPrism(sand, 0.12, 0.10, 'stone', S.zenSand, false);
      // Concentric ripple grooves around main stone
      if (b.lod === 0) {
        for (let k = 1; k <= 3; k++) {
          const rr = r * (0.26 + k * 0.18);
          b.addCyl(rr, rr, 0.02, 20, cx, 0.228, cz, 'stone', S.paveWarm);
          b.addCyl(rr - 0.16, rr - 0.16, 0.025, 20, cx, 0.232, cz, 'stone', S.zenSand);
        }
      }
      // 3-5 upright sculptural Zen stones
      const rocks = b.lod === 0 ? 5 : (b.lod === 1 ? 4 : 3);
      for (let i = 0; i < rocks; i++) {
        const dist = i === 0 ? 0 : r * (0.28 + rand() * 0.34);
        const a = (i / Math.max(1, rocks - 1)) * Math.PI * 2 + 0.5;
        const rx = cx + Math.cos(a) * dist;
        const rz = cz + Math.sin(a) * dist;
        const rh = (i === 0 ? 1.0 : 0.45 + rand() * 0.38) * Math.max(1.8, h * 0.65);
        const rw = (i === 0 ? 0.34 : 0.18 + rand() * 0.14) * r;
        const g = new THREE.DodecahedronGeometry(1, b.lod === 0 ? 1 : 0);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(rx, 0.22 + rh * 0.42, rz),
          new THREE.Quaternion().setFromEuler(new THREE.Euler((rand() - 0.5) * 0.25, rand() * 6.28, (rand() - 0.5) * 0.25)),
          new THREE.Vector3(rw, rh * 0.55, rw * (0.7 + rand() * 0.4))
        );
        b.addGeo(g, 'rock', i % 2 === 0 ? S.rockAlpine : S.rockTaihu, m);
        g.dispose();
      }
      return;
    }

    // Taihu Chinese Garden Rockery or Alpine Boulder Mound
    const isTaihu = (style === 'taihu' || style === 'waterfall');
    const peakCount = b.lod === 0 ? (isTaihu ? 12 : 10) : (b.lod === 1 ? 7 : 4);
    const subDiv = b.lod === 0 ? 1 : 0;

    // Stone base apron
    const baseLoop = P.makeOrganicLoop(cx, cz, r * 0.96, r * 0.86, rand() * 3.14, seed + 5, poly, 1.1, 14);
    b.addPolyPrism(baseLoop, 0.08, 0.24, 'rock', isTaihu ? S.rockTaihu : S.rockWarm, false);

    // Build sculpted layered crags (tall main peak + tiered flanking shoulders)
    for (let i = 0; i < peakCount; i++) {
      const isMain = (i === 0);
      const isSecondary = (i === 1 || i === 2);
      const ringFrac = isMain ? 0.08 : (isSecondary ? 0.36 : 0.45 + rand() * 0.38);
      const a = (i * 2.39996) + rand() * 0.35; // golden angle spiral for natural rock composition
      let px = cx + Math.cos(a) * r * ringFrac;
      let pz = cz + Math.sin(a) * r * ringFrac;
      if (poly) {
        const cl = P.clampPointInside(px, pz, cx, cz, poly, 1.4);
        px = cl.x; pz = cl.z;
      }

      const rockH = isMain ? h : (isSecondary ? h * (0.62 + rand() * 0.18) : h * (0.24 + rand() * 0.36));
      const rockW = isMain ? r * 0.42 : (isSecondary ? r * 0.34 : r * (0.18 + rand() * 0.22));
      const rockD = rockW * (0.65 + rand() * 0.45);

      const g = new THREE.DodecahedronGeometry(1.0, subDiv);
      // Sculpt craggy Taihu crevices & layered ledges deterministically
      const gp = g.attributes.position;
      for (let vi = 0; vi < gp.count; vi++) {
        let vx = gp.getX(vi), vy = gp.getY(vi), vz = gp.getZ(vi);
        if (isTaihu) {
          // Slender overhanging upper peak + stratified horizontal grooves
          const taper = vy > 0 ? (0.82 + 0.25 * Math.sin(vy * 3.8 + i)) : (1.12 - vy * 0.15);
          vx *= taper * (1.0 + 0.18 * Math.sin(vy * 5.0 + vx * 3.0 + i));
          vz *= taper * (1.0 + 0.18 * Math.cos(vy * 4.5 + vz * 3.0 + i));
        } else {
          // Natural stepped alpine boulder
          if (vy > 0.45) vy = 0.45 + (vy - 0.45) * 0.55;
          vx *= 1.0 + 0.14 * Math.sin(vz * 4.0 + i);
        }
        gp.setXYZ(vi, vx, vy, vz);
      }
      g.computeVertexNormals();

      const col = (i % 4 === 0) ? S.rockWarm : ((i % 4 === 3) ? S.rockMoss : (isTaihu ? S.rockTaihu : S.rockAlpine));
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(px, 0.16 + rockH * 0.42, pz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler((rand() - 0.5) * 0.22, rand() * 6.28, (rand() - 0.5) * 0.22)),
        new THREE.Vector3(rockW, rockH * 0.52, rockD)
      );
      b.addGeo(g, 'rock', col, m);
      g.dispose();
    }

    // Waterfall cascade ribbon + splash pool for Taihu / Waterfall rockeries!
    if (style === 'waterfall' || (style === 'taihu' && h >= 3.2)) {
      b.markEntity('rockery_waterfall');
      const wfAngle = rand() * Math.PI * 2;
      const dx = Math.cos(wfAngle), dz = Math.sin(wfAngle);
      const wx = cx + dx * r * 0.44;
      const wz = cz + dz * r * 0.44;
      // Tilted foaming cascade sheet flowing down the rock face
      b.addBox(r * 0.28, h * 0.72, 0.22, wx, 0.22 + h * 0.36, wz, 'water_foam', S.waterFoam, -wfAngle + Math.PI * 0.5, 0.34);
      // Splash pool at foot of waterfall
      const px = cx + dx * r * 0.72;
      const pz = cz + dz * r * 0.72;
      if (!poly || P.distToPolyEdges(px, pz, poly) > 1.5) {
        const pr = Math.max(1.4, r * 0.42);
        b.addCyl(pr + 0.3, pr + 0.35, 0.14, 12, px, 0.14, pz, 'stone', S.bankStone);
        b.addCyl(pr, pr, 0.18, 12, px, 0.15, pz, 'water', S.waterFountain);
        b.addCyl(pr * 0.42, pr * 0.48, 0.06, 10, wx + dx * 0.3, 0.23, wz + dz * 0.3, 'water_foam', S.waterFoam);
      }
    }
  }

  // ==================== 6. BRIDGES (拱桥 / 九曲木桥 / 现代钢拱人行桥) ====================
  function buildBridge(b, x, z, angle, span, width, style) {
    const S = ParkLab.SWATCH;
    b.markEntity(`bridge_${style || 'arch_stone'}`);
    const w = width || 2.4;
    const len = Math.max(4.0, span || 7.5);
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const toW = (u, v) => ({ x: x + ca * u - sa * v, z: z + sa * u + ca * v });

    if (style === 'zigzag_wood') {
      // Classic Chinese Jiuqu (九曲木桥): 3-segment zigzag deck with red rails & warm lanterns
      const segs = [
        { u0: -len * 0.52, v0: 0, u1: -len * 0.16, v1: w * 0.45 },
        { u0: -len * 0.16, v0: w * 0.45, u1: len * 0.18, v1: -w * 0.45 },
        { u0: len * 0.18, v0: -w * 0.45, u1: len * 0.52, v1: 0 },
      ];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const du = s.u1 - s.u0, dv = s.v1 - s.v0;
        const slen = Math.hypot(du, dv) + 0.45;
        const sang = angle + Math.atan2(dv, du);
        const mid = toW((s.u0 + s.u1) * 0.5, (s.v0 + s.v1) * 0.5);
        b.addBox(slen, 0.16, w * 0.78, mid.x, 0.42, mid.z, 'wood', S.boardwalkWood, -sang);
        // Side crimson balustrades
        const sca = Math.cos(sang), ssa = Math.sin(sang);
        for (const side of [-1, 1]) {
          const rx = mid.x - ssa * side * (w * 0.36);
          const rz = mid.z + sca * side * (w * 0.36);
          b.addBox(slen * 0.96, 0.08, 0.08, rx, 0.98, rz, 'wood', S.vermilion, -sang);
          if (b.lod === 0) {
            b.addBox(slen * 0.96, 0.06, 0.06, rx, 0.70, rz, 'wood', S.vermilion, -sang);
          }
        }
        // Timber pilings at joints
        const jp = toW(s.u1, s.v1);
        for (const side of [-1, 1]) {
          b.addCyl(0.10, 0.11, 0.65, 6, jp.x - ssa * side * (w * 0.34), 0.32, jp.z + sca * side * (w * 0.34), 'wood', S.teakWood);
        }
        // Corner warm lantern on inner bend!
        if (i < 2) {
          b.addBox(0.14, 0.75, 0.14, jp.x, 0.85, jp.z, 'wood', S.vermilion, -angle);
          b.addBox(0.24, 0.28, 0.24, jp.x, 1.32, jp.z, 'lamp', S.lanternWarm, -angle);
        }
      }
      return;
    }

    if (style === 'modern_steel') {
      // Sleek white-steel pedestrian arch bridge (matches CBD skyscrapers!)
      const archH = Math.min(2.6, len * 0.24);
      const steps = b.lod === 0 ? 9 : (b.lod === 1 ? 5 : 3);
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps - 0.5;
        const t1 = (i + 1) / steps - 0.5;
        const tm = (t0 + t1) * 0.5;
        const y0 = 0.22 + Math.cos(t0 * Math.PI) * 0.65;
        const y1 = 0.22 + Math.cos(t1 * Math.PI) * 0.65;
        const ym = (y0 + y1) * 0.5;
        const pitch = Math.atan2(y1 - y0, len / steps);
        const wp = toW(tm * len, 0);
        b.addBox(len / steps + 0.12, 0.18, w, wp.x, ym, wp.z, 'wood', S.boardwalkWood, -angle, 0, pitch);
        // Twin graceful white steel arch ribs + hangers on sides
        for (const side of [-1, 1]) {
          const ay0 = 0.35 + Math.cos(t0 * Math.PI) * archH;
          const ay1 = 0.35 + Math.cos(t1 * Math.PI) * archH;
          const aym = (ay0 + ay1) * 0.5;
          const apitch = Math.atan2(ay1 - ay0, len / steps);
          const ap = toW(tm * len, side * (w * 0.52));
          b.addBox(len / steps + 0.16, 0.16, 0.14, ap.x, aym, ap.z, 'metal', S.whiteSteel, -angle, 0, apitch);
          // Vertical hanger cable
          const hLen = Math.max(0.1, aym - ym);
          if (b.lod <= 1 && hLen > 0.25) {
            b.addCyl(0.03, 0.03, hLen, 5, ap.x, ym + hLen * 0.5, ap.z, 'metal', S.whiteSteel);
          }
        }
      }
      return;
    }

    // Default: Classic Arched Stone Bridge (石拱桥)
    const archRise = Math.min(1.55, len * 0.16);
    const steps = b.lod === 0 ? 9 : (b.lod === 1 ? 5 : 3);
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps - 0.5;
      const t1 = (i + 1) / steps - 0.5;
      const tm = (t0 + t1) * 0.5;
      const y0 = 0.20 + Math.cos(t0 * Math.PI) * archRise;
      const y1 = 0.20 + Math.cos(t1 * Math.PI) * archRise;
      const ym = (y0 + y1) * 0.5;
      const pitch = Math.atan2(y1 - y0, len / steps);
      const wp = toW(tm * len, 0);
      // Stone arch deck
      b.addBox(len / steps + 0.18, 0.26, w, wp.x, ym, wp.z, 'stone', S.paveLight, -angle, 0, pitch);
      // Stone side parapet walls
      for (const side of [-1, 1]) {
        const sp = toW(tm * len, side * (w * 0.46));
        b.addBox(len / steps + 0.14, 0.62, 0.18, sp.x, ym + 0.42, sp.z, 'stone', S.curbStone, -angle, 0, pitch);
      }
    }
    // Bridge end abutment piers + stone finial posts
    for (const end of [-0.5, 0.5]) {
      const ab = toW(end * len, 0);
      b.addBox(0.9, 0.48, w + 0.4, ab.x, 0.24, ab.z, 'stone', S.bankStone, -angle);
      for (const side of [-1, 1]) {
        const post = toW(end * len, side * (w * 0.48));
        b.addBox(0.28, 1.05, 0.28, post.x, 0.68, post.z, 'stone', S.curbStone, -angle);
        b.addBox(0.20, 0.18, 0.20, post.x, 1.28, post.z, 'lamp', S.lanternWarm, -angle);
      }
    }
  }

  // ==================== 7. CHINESE PAVILION (中式六角/八角亭) ====================
  function buildChinesePavilion(b, x, z, r, style) {
    const S = ParkLab.SWATCH;
    b.markEntity('chinese_pavilion');
    const sides = style === 'oct' ? 8 : 6;
    const rad = Math.max(2.2, r || 3.4);
    const colH = rad * 0.85;
    const colColor = style === 'cedar' ? S.cedarWood : S.vermilion;
    const roofColor = style === 'teal' ? S.roofTeal : S.roofSlate;

    // 2-tier octagonal/hexagonal stone plinth
    b.addCyl(rad * 1.12, rad * 1.18, 0.26, sides, x, 0.21, z, 'stone', S.curbStone);
    b.addCyl(rad * 0.98, rad * 1.04, 0.24, sides, x, 0.46, z, 'stone', S.paveLight);

    // Ring of columns + perimeter seating bench rail
    const colR = rad * 0.78;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const cx = x + Math.cos(a) * colR;
      const cz = z + Math.sin(a) * colR;
      b.addCyl(0.13, 0.15, colH, 6, cx, 0.58 + colH * 0.5, cz, 'wood', colColor);
      // Stone column drum base
      if (b.lod === 0) {
        b.addCyl(0.20, 0.23, 0.18, 6, cx, 0.66, cz, 'stone', S.curbStone);
      }
      // Perimeter wooden bench rail (leave 2 opposite sides open for entry!)
      if (i !== 0 && i !== Math.floor(sides / 2)) {
        const na = ((i + 1) / sides) * Math.PI * 2;
        const nx = x + Math.cos(na) * colR;
        const nz = z + Math.sin(na) * colR;
        const mx = (cx + nx) * 0.5, mz = (cz + nz) * 0.5;
        const segLen = Math.hypot(nx - cx, nz - cz);
        const segAng = Math.atan2(nz - cz, nx - cx);
        b.addBox(segLen, 0.10, 0.36, mx, 0.92, mz, 'wood', S.cedarWood, -segAng);
        if (b.lod <= 1) {
          b.addBox(segLen, 0.08, 0.10, mx, 1.32, mz, 'wood', colColor, -segAng);
        }
      }
    }

    // Ring beam + sweeping double-eave upturned traditional roof!
    const eaveY = 0.58 + colH;
    b.addCyl(colR * 1.06, colR * 1.06, 0.26, sides, x, eaveY, z, 'wood', colColor);
    // Lower sweeping eave
    b.addCyl(rad * 0.72, rad * 1.38, rad * 0.42, sides, x, eaveY + rad * 0.30, z, 'stone', roofColor);
    // Clerestory neck
    b.addCyl(rad * 0.64, rad * 0.68, rad * 0.24, sides, x, eaveY + rad * 0.56, z, 'wood', S.cedarWood);
    // Upper pointed roof tier
    b.addCone(rad * 0.96, rad * 0.68, sides, x, eaveY + rad * 0.98, z, 'stone', roofColor);
    // Golden bronze finial spire
    b.addCyl(0.06, 0.22, 0.72, 6, x, eaveY + rad * 1.44, z, 'metal', S.bronze);
    // Warm glowing central hanging lantern inside pavilion!
    b.addCyl(0.24, 0.24, 0.42, 6, x, eaveY - 0.38, z, 'lamp', S.lanternWarm);
  }

  // ==================== 8. MODERN ARCHITECTURAL PAVILION / TEA HOUSE (现代景亭/茶室) ====================
  function buildModernPavilion(b, x, z, w, d, angle, style) {
    const S = ParkLab.SWATCH;
    b.markEntity('modern_pavilion');
    const pw = Math.max(4.2, w || 7.2);
    const pd = Math.max(3.4, d || 4.8);
    const h = 3.6;
    const ca = Math.cos(angle || 0), sa = Math.sin(angle || 0);
    const toW = (u, v) => ({ x: x + ca * u - sa * v, z: z + sa * u + ca * v });

    // Raised warm timber/stone deck
    b.addBox(pw + 1.0, 0.28, pd + 1.0, x, 0.22, z, 'stone', S.paveWarm, -angle);
    b.addBox(pw + 0.3, 0.10, pd + 0.3, x, 0.40, z, 'wood', S.boardwalkWood, -angle);

    // 4-6 sleek dark/white steel corner columns
    const colPositions = [
      [-pw * 0.42, -pd * 0.40], [pw * 0.42, -pd * 0.40],
      [-pw * 0.42,  pd * 0.40], [pw * 0.42,  pd * 0.40],
    ];
    if (pw > 6.5) {
      colPositions.push([0, -pd * 0.40], [0, pd * 0.40]);
    }
    for (const [u, v] of colPositions) {
      const p = toW(u, v);
      b.addBox(0.22, h, 0.22, p.x, 0.45 + h * 0.5, p.z, 'metal', S.darkSteel, -angle);
    }

    // Glazed tea-house/cafe rear enclosure (for cafe/teahouse style)
    if (style === 'teahouse' || style === 'cafe') {
      const back = toW(0, -pd * 0.14);
      b.addBox(pw * 0.64, h - 0.16, pd * 0.54, back.x, 0.45 + (h - 0.16) * 0.5, back.z, 'glass', S.glassBright, -angle);
      // Warm interior glow core
      b.addBox(pw * 0.46, h * 0.55, pd * 0.34, back.x, 0.45 + h * 0.42, back.z, 'lamp', S.lanternWarm, -angle);
    } else {
      // Back decorative cedar timber screen wall
      const back = toW(0, -pd * 0.38);
      b.addBox(pw * 0.80, h * 0.82, 0.18, back.x, 0.45 + h * 0.44, back.z, 'wood', S.cedarWood, -angle);
    }

    // Cantilevered floating architectural canopy roof with warm cedar soffit!
    b.addBox(pw + 1.8, 0.26, pd + 1.6, x, 0.45 + h + 0.18, z, 'metal', S.whiteSteel, -angle);
    b.addBox(pw + 1.4, 0.10, pd + 1.2, x, 0.45 + h + 0.02, z, 'wood', S.cedarWood, -angle);

    // Timber louver slats on top for crisp overhead roof texture (LOD0-1)
    if (b.lod <= 1) {
      const slats = b.lod === 0 ? 7 : 3;
      for (let i = 0; i < slats; i++) {
        const u = ((i + 0.5) / slats - 0.5) * pw;
        const sp = toW(u, 0);
        b.addBox(0.14, 0.14, pd + 1.2, sp.x, 0.45 + h + 0.36, sp.z, 'wood', S.teakWood, -angle);
      }
    }
    // Warm underside linear light strip
    b.addBox(pw * 0.65, 0.08, 0.24, x, 0.45 + h - 0.05, z, 'lamp', S.lanternWarm, -angle);
  }

  // ==================== 9. DOMED GLASS BOTANICAL CONSERVATORY (玻璃温室花房) ====================
  function buildConservatory(b, x, z, r) {
    const S = ParkLab.SWATCH;
    b.markEntity('glass_conservatory');
    const rad = Math.max(4.5, r || 6.8);
    const segs = b.lod === 0 ? 16 : (b.lod === 1 ? 10 : 8);

    // Limestone base terrace & drum plinth
    b.addCyl(rad * 1.12, rad * 1.16, 0.32, segs, x, 0.24, z, 'stone', S.curbStone);
    b.addCyl(rad, rad * 1.03, 1.05, segs, x, 0.90, z, 'stone', S.paveLight);

    // Luminous sky-blue glass cylinder drum + upper glass dome
    const drumH = rad * 0.48;
    b.addCyl(rad * 0.96, rad * 0.96, drumH, segs, x, 1.42 + drumH * 0.5, z, 'glass', S.glassBright);
    // White steel cornice ring
    b.addCyl(rad * 1.02, rad * 1.02, 0.26, segs, x, 1.42 + drumH, z, 'metal', S.whiteSteel);

    // Hemisphere glass dome
    const domeGeo = new THREE.SphereGeometry(rad * 0.95, segs, b.lod === 0 ? 8 : (b.lod === 1 ? 5 : 4), 0, Math.PI * 2, 0, Math.PI * 0.5);
    const dm = new THREE.Matrix4().makeTranslation(x, 1.42 + drumH, z);
    b.addGeo(domeGeo, 'glass', S.glassBright, dm);
    domeGeo.dispose();

    // Vertical white-steel structural conservatory ribs (entity-preserved across LOD0-2!)
    const ribs = b.lod === 0 ? 8 : (b.lod === 1 ? 6 : 4);
    for (let i = 0; i < ribs; i++) {
      const a = (i / ribs) * Math.PI * 2;
      const rx = x + Math.cos(a) * rad * 0.97;
      const rz = z + Math.sin(a) * rad * 0.97;
      b.addBox(0.16, drumH + 0.15, 0.20, rx, 1.42 + drumH * 0.5, rz, 'metal', S.whiteSteel, -a);
      // Rib arch segments over dome
      const ax = x + Math.cos(a) * rad * 0.62;
      const az = z + Math.sin(a) * rad * 0.62;
      b.addBox(rad * 0.98, 0.14, 0.14, ax, 1.42 + drumH + rad * 0.62, az, 'metal', S.whiteSteel, -a, 0, -0.78);
    }

    // Crown lantern cupola & glowing botanical interior core
    b.addCyl(rad * 0.22, rad * 0.26, rad * 0.24, 8, x, 1.42 + drumH + rad * 0.96, z, 'metal', S.whiteSteel);
    b.addCone(rad * 0.25, rad * 0.26, 8, x, 1.42 + drumH + rad * 1.18, z, 'metal', S.roofCopper);
    b.addCyl(rad * 0.42, rad * 0.48, drumH * 0.85, 8, x, 1.45 + drumH * 0.4, z, 'lamp', S.lanternWarm);

    // Arched entry portico facing +Z
    b.addBox(rad * 0.54, drumH * 0.95, rad * 0.42, x, 0.90 + drumH * 0.48, z + rad * 1.05, 'glass', S.glassBright);
    b.addBox(rad * 0.62, 0.24, rad * 0.50, x, 0.90 + drumH * 0.98, z + rad * 1.05, 'metal', S.whiteSteel);
  }

  // ==================== 10. PERGOLA & TRELLIS WALKWAY (廊架) ====================
  function buildPergola(b, x, z, len, w, angle, style) {
    const S = ParkLab.SWATCH;
    b.markEntity('pergola_trellis');
    const L = Math.max(5.0, len || 11.0);
    const W = Math.max(2.6, w || 3.4);
    const H = 3.1;
    const ca = Math.cos(angle || 0), sa = Math.sin(angle || 0);
    const toW = (u, v) => ({ x: x + ca * u - sa * v, z: z + sa * u + ca * v });

    // Paved walkway floor
    b.addBox(L + 0.8, 0.12, W + 0.8, x, 0.14, z, 'stone', S.paveWarm, -angle);

    // Paired columns along pergola length
    const pairs = b.lod === 0 ? Math.max(3, Math.round(L / 2.8) + 1) : (b.lod === 1 ? 4 : 3);
    const postMat = style === 'modern' ? 'metal' : 'wood';
    const postCol = style === 'modern' ? S.whiteSteel : S.cedarWood;

    for (let i = 0; i < pairs; i++) {
      const u = (i / Math.max(1, pairs - 1) - 0.5) * L;
      for (const side of [-1, 1]) {
        const p = toW(u, side * (W * 0.46));
        b.addBox(0.32, 0.45, 0.32, p.x, 0.36, p.z, 'stone', S.curbStone, -angle);
        b.addBox(0.20, H - 0.35, 0.20, p.x, 0.42 + (H - 0.35) * 0.5, p.z, postMat, postCol, -angle);
      }
      // Crossbeam
      const mid = toW(u, 0);
      b.addBox(0.18, 0.22, W + 0.7, mid.x, H + 0.15, mid.z, 'wood', S.teakWood, -angle);
    }

    // Two longitudinal stringers
    for (const side of [-1, 1]) {
      const sp = toW(0, side * (W * 0.46));
      b.addBox(L + 0.6, 0.22, 0.20, sp.x, H, sp.z, postMat, postCol, -angle);
    }

    // Overhead shade rafters (LOD0 dense, LOD1 half, LOD2 4 beams)
    const rafters = b.lod === 0 ? Math.max(6, Math.round(L * 1.1)) : (b.lod === 1 ? 6 : 4);
    for (let i = 0; i < rafters; i++) {
      const u = (i / Math.max(1, rafters - 1) - 0.5) * (L + 0.2);
      const rp = toW(u, 0);
      b.addBox(0.09, 0.12, W + 0.5, rp.x, H + 0.30, rp.z, 'wood', S.cedarWood, -angle);
    }
  }

  // ==================== 11. FOUNTAINS (多层喷泉 / 互动旱喷) ====================
  function buildFountain(b, x, z, r, style) {
    const S = ParkLab.SWATCH;
    b.markEntity('fountain_feature');
    const rad = Math.max(2.0, r || 4.0);
    const segs = style === 'oct' ? 8 : (b.lod === 0 ? 18 : (b.lod === 1 ? 10 : 8));

    if (style === 'dry_plaza') {
      // Contemporary CBD interactive granite dry-deck fountain
      b.addCyl(rad, rad * 1.04, 0.14, segs, x, 0.15, z, 'stone', S.paveSlate);
      b.addCyl(rad * 0.82, rad * 0.82, 0.16, segs, x, 0.155, z, 'water', S.waterFountain);
      const jets = b.lod === 0 ? 8 : 4;
      for (let i = 0; i < jets; i++) {
        const a = (i / jets) * Math.PI * 2;
        const jx = x + Math.cos(a) * rad * 0.56;
        const jz = z + Math.sin(a) * rad * 0.56;
        b.addCyl(0.07, 0.16, 1.95, 6, jx, 1.15, jz, 'water_foam', S.waterFoam);
      }
      b.addCyl(0.11, 0.24, 2.85, 6, x, 1.62, z, 'water_foam', S.waterFoam);
      b.addCyl(0.35, 0.35, 0.08, 8, x, 0.24, z, 'lamp', S.lanternWarm);
      return;
    }

    // Classic Multi-Tier Civic Fountain
    b.addCyl(rad * 1.06, rad * 1.12, 0.54, segs, x, 0.35, z, 'stone', S.curbStone);
    b.addCyl(rad * 0.92, rad * 0.92, 0.44, segs, x, 0.38, z, 'water', S.waterFountain);
    // Central pedestal + 2 bronze/limestone cascade bowls
    b.addCyl(rad * 0.20, rad * 0.28, 1.45, 8, x, 1.02, z, 'stone', S.paveLight);
    b.addCyl(rad * 0.52, rad * 0.22, 0.32, 10, x, 1.68, z, 'stone', S.curbStone);
    b.addCyl(rad * 0.46, rad * 0.46, 0.10, 10, x, 1.82, z, 'water', S.waterFountain);
    b.addCyl(rad * 0.12, rad * 0.16, 0.95, 8, x, 2.28, z, 'metal', S.bronze);
    b.addCyl(rad * 0.28, rad * 0.12, 0.24, 8, x, 2.75, z, 'metal', S.bronze);
    // Sparkling water jet plume & foaming cascade veil
    b.addCyl(0.08, 0.26, 1.35, 6, x, 3.45, z, 'water_foam', S.waterFoam);
    b.addCyl(rad * 0.48, rad * 0.54, 1.05, 8, x, 1.12, z, 'water_foam', S.waterFoam);
  }

  // ==================== 12. AMPHITHEATER, PLAYGROUND, COURTS & LANDMARKS ====================
  function buildAmphitheater(b, x, z, r, angle) {
    const S = ParkLab.SWATCH;
    b.markEntity('amphitheater_stage');
    const rad = Math.max(5.0, r || 8.5);
    const ca = Math.cos(angle || 0), sa = Math.sin(angle || 0);
    const toW = (u, v) => ({ x: x + ca * u - sa * v, z: z + sa * u + ca * v });

    // Circular performance stage
    const stg = toW(-rad * 0.42, 0);
    b.addCyl(rad * 0.42, rad * 0.46, 0.48, 14, stg.x, 0.32, stg.z, 'wood', S.boardwalkWood);
    // Sculptural timber/white acoustic canopy shell behind stage
    const back = toW(-rad * 0.72, 0);
    b.addBox(0.55, 3.8, rad * 0.78, back.x, 2.2, back.z, 'metal', S.whiteSteel, -angle);
    const roof = toW(-rad * 0.50, 0);
    b.addBox(rad * 0.52, 0.24, rad * 0.84, roof.x, 4.15, roof.z, 'wood', S.cedarWood, -angle, 0, -0.18);
    b.addBox(0.18, 0.18, rad * 0.65, roof.x, 3.92, roof.z, 'lamp', S.lanternWarm, -angle);

    // 4 stepped semicircular limestone seating tiers facing stage
    const tiers = b.lod === 0 ? 4 : (b.lod === 1 ? 3 : 2);
    const segs = b.lod === 0 ? 9 : (b.lod === 1 ? 6 : 4);
    for (let t = 0; t < tiers; t++) {
      const tr = rad * (0.48 + t * 0.16);
      const ty = 0.24 + t * 0.38;
      for (let s = 0; s < segs; s++) {
        const a = -Math.PI * 0.44 + ((s + 0.5) / segs) * Math.PI * 0.88;
        const px = stg.x + Math.cos(angle + a) * tr;
        const pz = stg.z + Math.sin(angle + a) * tr;
        const arcLen = (tr * Math.PI * 0.88) / segs + 0.12;
        b.addBox(0.85, ty, arcLen, px, 0.08 + ty * 0.5, pz, 'stone', t % 2 === 0 ? S.curbStone : S.paveWarm, -(angle + a));
      }
    }
  }

  function buildPlayground(b, x, z, r, angle) {
    const S = ParkLab.SWATCH;
    b.markEntity('kids_playground');
    const rad = Math.max(4.0, r || 6.2);
    const ca = Math.cos(angle || 0), sa = Math.sin(angle || 0);
    const toW = (u, v) => ({ x: x + ca * u - sa * v, z: z + sa * u + ca * v });

    // Colorful rubber safety surface (no grass!)
    b.addCyl(rad, rad * 1.02, 0.12, 16, x, 0.14, z, 'sport', S.safetyOrange);
    b.addCyl(rad * 0.72, rad * 0.72, 0.13, 14, x, 0.145, z, 'sport', S.safetyBlue);

    // 1. Timber climbing tower & bright red slide
    const tPos = toW(-rad * 0.26, -rad * 0.15);
    b.addBox(1.8, 2.2, 1.8, tPos.x, 1.30, tPos.z, 'wood', S.cedarWood, -angle);
    b.addCone(1.55, 1.15, 4, tPos.x, 2.98, tPos.z, 'sport', S.slideRed, -angle + Math.PI * 0.25);
    const slPos = toW(-rad * 0.26 + 1.55, -rad * 0.15);
    b.addBox(2.2, 0.16, 0.65, slPos.x, 1.08, slPos.z, 'sport', S.slideYellow, -angle, 0, -0.58);

    // 2. A-Frame Twin Swing Set (adapted from isometric-city/playgrounds.ts)
    const swPos = toW(rad * 0.34, -rad * 0.18);
    b.addBox(2.8, 0.12, 0.12, swPos.x, 2.45, swPos.z, 'metal', S.whiteSteel, -angle);
    for (const sx of [-1.3, 1.3]) {
      for (const sz of [-0.55, 0.55]) {
        const leg = toW(rad * 0.34 + sx, -rad * 0.18 + sz);
        b.addCyl(0.06, 0.07, 2.45, 5, leg.x, 1.30, leg.z, 'metal', S.darkSteel, -angle, sz > 0 ? -0.22 : 0.22);
      }
    }
    if (b.lod <= 1) {
      for (const seatU of [-0.55, 0.55]) {
        const seat = toW(rad * 0.34 + seatU, -rad * 0.18);
        b.addBox(0.50, 0.08, 0.28, seat.x, 0.72, seat.z, 'sport', S.slideRed, -angle);
      }
    }

    // 3. Timber-rimmed Sandpit
    const spPos = toW(0.15, rad * 0.38);
    b.addBox(rad * 0.68, 0.28, rad * 0.44, spPos.x, 0.26, spPos.z, 'wood', S.teakWood, -angle);
    b.addBox(rad * 0.58, 0.26, rad * 0.34, spPos.x, 0.29, spPos.z, 'stone', S.sandpit, -angle);
  }

  function buildSportsCourt(b, x, z, w, d, angle, kind) {
    const S = ParkLab.SWATCH;
    b.markEntity(`court_${kind || 'tennis'}`);
    const cw = Math.max(10.0, w || 16.0);
    const cd = Math.max(6.5, d || 9.2);
    const ca = Math.cos(angle || 0), sa = Math.sin(angle || 0);
    const toW = (u, v) => ({ x: x + ca * u - sa * v, z: z + sa * u + ca * v });

    // Outer surround court apron
    b.addBox(cw + 2.0, 0.12, cd + 2.0, x, 0.14, z, 'sport', S.courtGreen, -angle);
    const innerCol = kind === 'basketball' ? S.tennisBlue : (kind === 'clay' ? S.tennisClay : S.tennisBlue);
    b.addBox(cw, 0.14, cd, x, 0.15, z, 'sport', innerCol, -angle);

    // Crisp white boundary lines
    for (const s of [-0.5, 0.5]) {
      const p1 = toW(0, s * cd);
      b.addBox(cw, 0.03, 0.14, p1.x, 0.23, p1.z, 'metal', S.whiteSteel, -angle);
      const p2 = toW(s * cw, 0);
      b.addBox(0.14, 0.03, cd, p2.x, 0.23, p2.z, 'metal', S.whiteSteel, -angle);
    }
    // Center line
    b.addBox(0.14, 0.03, cd, x, 0.23, z, 'metal', S.whiteSteel, -angle);

    if (kind === 'basketball') {
      // Twin hoops & backboards at ends
      for (const s of [-1, 1]) {
        const pole = toW(s * (cw * 0.5 + 0.35), 0);
        b.addCyl(0.09, 0.11, 3.2, 6, pole.x, 1.75, pole.z, 'metal', S.darkSteel);
        const bb = toW(s * (cw * 0.5 - 0.15), 0);
        b.addBox(0.10, 1.05, 1.65, bb.x, 3.05, bb.z, 'metal', S.whiteSteel, -angle);
        const rim = toW(s * (cw * 0.5 - 0.52), 0);
        b.addCyl(0.28, 0.28, 0.08, 8, rim.x, 2.78, rim.z, 'sport', S.slideRed);
      }
    } else {
      // Tennis net & posts
      b.addBox(0.10, 0.95, cd + 0.5, x, 0.68, z, 'metal', S.whiteSteel, -angle);
      for (const s of [-1, 1]) {
        const post = toW(0, s * (cd * 0.5 + 0.35));
        b.addCyl(0.07, 0.08, 1.15, 6, post.x, 0.72, post.z, 'metal', S.darkSteel);
      }
    }

    // Perimeter low sports fence posts at corners
    if (b.lod <= 1) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const fp = toW(sx * (cw * 0.5 + 0.9), sz * (cd * 0.5 + 0.9));
          b.addCyl(0.06, 0.07, 2.4, 5, fp.x, 1.35, fp.z, 'metal', S.darkSteel);
        }
      }
    }
  }

  function buildLandmarkProp(b, x, z, angle, kind) {
    const S = ParkLab.SWATCH;
    b.markEntity(`landmark_${kind}`);

    if (kind === 'clock_tower') {
      b.addBox(2.8, 0.45, 2.8, x, 0.30, z, 'stone', S.curbStone, -angle);
      b.addBox(1.85, 7.6, 1.85, x, 4.30, z, 'stone', S.paveLight, -angle);
      b.addBox(2.15, 0.32, 2.15, x, 8.20, z, 'stone', S.curbStone, -angle);
      // 4 glowing clock dials
      b.addBox(1.96, 1.25, 1.10, x, 7.10, z, 'lamp', S.lanternWarm, -angle);
      b.addBox(1.10, 1.25, 1.96, x, 7.10, z, 'lamp', S.lanternWarm, -angle);
      b.addCone(1.55, 2.6, 4, x, 9.65, z, 'metal', S.roofCopper, -angle + Math.PI * 0.25);
    } else if (kind === 'modern_sculpture') {
      // Iconic twisted bronze/steel CBD civic plaza sculpture on granite plinth
      b.addCyl(2.0, 2.2, 0.55, 10, x, 0.36, z, 'stone', S.curbStone);
      b.addCyl(1.4, 1.5, 0.42, 10, x, 0.84, z, 'stone', S.paveSlate);
      const tGeo = new THREE.TorusGeometry(1.55, 0.26, b.lod === 0 ? 10 : 6, b.lod === 0 ? 18 : 10);
      const m1 = new THREE.Matrix4().compose(
        new THREE.Vector3(x, 2.75, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0.32, angle || 0.4, 0.25)),
        new THREE.Vector3(1, 1.28, 1)
      );
      b.addGeo(tGeo, 'metal', S.bronze, m1);
      const m2 = new THREE.Matrix4().compose(
        new THREE.Vector3(x, 3.15, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.35, (angle || 0.4) + 1.4, -0.2)),
        new THREE.Vector3(0.75, 1.05, 0.75)
      );
      b.addGeo(tGeo, 'metal', S.whiteSteel, m2);
      tGeo.dispose();
    } else if (kind === 'memorial_obelisk') {
      b.addBox(3.4, 0.36, 3.4, x, 0.26, z, 'stone', S.paveWarm, -angle);
      b.addBox(2.1, 0.85, 2.1, x, 0.85, z, 'stone', S.curbStone, -angle);
      b.addCyl(0.42, 0.72, 6.2, 4, x, 4.35, z, 'stone', S.paveLight, -angle + Math.PI * 0.25);
      b.addCone(0.44, 0.85, 4, x, 7.88, z, 'metal', S.bronze, -angle + Math.PI * 0.25);
    } else if (kind === 'stone_lantern') {
      b.addCyl(0.52, 0.60, 0.22, 6, x, 0.20, z, 'stone', S.bankStone);
      b.addCyl(0.18, 0.22, 1.25, 6, x, 0.92, z, 'stone', S.curbStone);
      b.addCyl(0.36, 0.36, 0.42, 6, x, 1.72, z, 'lamp', S.lanternWarm);
      b.addCone(0.68, 0.46, 6, x, 2.15, z, 'stone', S.roofSlate);
    } else {
      // Viewing deck / picnic timber terrace
      b.addBox(5.2, 0.26, 4.0, x, 0.21, z, 'wood', S.boardwalkWood, -angle);
      b.addBox(1.8, 0.74, 0.9, x, 0.72, z, 'wood', S.cedarWood, -angle);
      b.addBox(1.8, 0.44, 0.35, x, 0.56, z + 0.95, 'wood', S.teakWood, -angle);
      b.addBox(1.8, 0.44, 0.35, x, 0.56, z - 0.95, 'wood', S.teakWood, -angle);
    }
  }

  // ==================== 13. PARK BENCHES & 4.2m LANTERN LAMPS (from isometric-city/props.ts) ====================
  function buildBenchesAndLamps(b, benches, lamps) {
    const S = ParkLab.SWATCH;
    if (benches && benches.length) {
      b.markEntity('park_benches');
      const step = b.lod === 2 ? 2 : 1;
      for (let i = 0; i < benches.length; i += step) {
        const bn = benches[i];
        const ang = bn.angle || 0;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        // Timber seat + backrest
        b.addBox(1.65, 0.10, 0.48, bn.x, 0.52, bn.z, 'wood', S.cedarWood, -ang);
        const bx = bn.x - sa * 0.20, bz = bn.z + ca * 0.20;
        b.addBox(1.65, 0.38, 0.08, bx, 0.78, bz, 'wood', S.cedarWood, -ang);
        // Dark steel legs
        if (b.lod <= 1) {
          for (const s of [-0.68, 0.68]) {
            b.addBox(0.10, 0.42, 0.44, bn.x + ca * s, 0.30, bn.z + sa * s, 'metal', S.darkSteel, -ang);
          }
        }
      }
    }

    if (lamps && lamps.length) {
      b.markEntity('park_lamps');
      const step = b.lod === 2 ? 2 : 1;
      for (let i = 0; i < lamps.length; i += step) {
        const lp = lamps[i];
        // 4.0m classic urban park lamp post + glowing warm lantern head + cap
        b.addCyl(0.12, 0.16, 0.55, 6, lp.x, 0.36, lp.z, 'metal', S.darkSteel);
        b.addCyl(0.06, 0.09, 3.25, 5, lp.x, 2.22, lp.z, 'metal', S.darkSteel);
        b.addCyl(0.28, 0.22, 0.52, 6, lp.x, 4.08, lp.z, 'lamp', S.lanternWarm);
        b.addCone(0.36, 0.26, 6, lp.x, 4.46, lp.z, 'metal', S.darkSteel);
      }
    }
  }

  ParkLab.Structures = {
    ParkMeshBuilder,
    buildParkGround,
    buildLake,
    buildRiver,
    buildPathRibbon,
    buildPlaza,
    buildRockery,
    buildBridge,
    buildChinesePavilion,
    buildModernPavilion,
    buildConservatory,
    buildPergola,
    buildFountain,
    buildAmphitheater,
    buildPlayground,
    buildSportsCourt,
    buildLandmarkProp,
    buildBenchesAndLamps,
  };
})(typeof window !== 'undefined' ? window : globalThis);
