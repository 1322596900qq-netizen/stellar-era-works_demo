// ============================================================================
// js/corner_building_builder.js (V1.7)
// Arbitrary-Angle European Corner Building Generator (任意角度欧陆转角建筑)
// Solves how real European old-town buildings (Brussels / Strasbourg / Cities: Skylines)
// turn ANY street bend angle (45° acute flatiron -> 90° L-corner -> 155° gentle bend):
//  - ONE unified corner building owns BOTH wings + the corner joint (same height,
//    same roof pitch, same facade palette -> zero jagged miter height steps!)
//  - True geometric Hip + Valley roof (外阳脊 + 内阴谷无缝交汇)
//  - 3 Authentic Corner Styles:
//      1. 'chamfer' - 削角转角商住楼 (beveled corner facade + doorway + hipped dormer)
//      2. 'turret'  - 转角八角尖塔楼 (cantilevered corner oriel turret + copper spire)
//      3. 'sharp'   - 锐利转角双脊楼 (crisp un-chamfered corner + single outer hip ridge)
//  - Clean 90° vertical gable party walls at both ends so neighboring straight
//    townhouses snap flush with zero gaps!
//  - Full 3-tier LOD ('high' / 'medium' / 'low') + optional street-bend reference curb.
// ============================================================================

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  function srgbColor(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }
  function srgbMat(hex, extra) {
    return new THREE.MeshStandardMaterial(Object.assign({ color: srgbColor(hex) }, extra || {}));
  }

  let _cMats = null;
  function getCornerMats(mats) {
    if (_cMats) return _cMats;

    function cloneRoof(baseMat, tintHex, roughness) {
      if (baseMat && baseMat.map) {
        const m = baseMat.clone();
        if (tintHex) m.color = srgbColor(tintHex);
        m.roughness = roughness || 0.80;
        m.side = THREE.DoubleSide;
        return m;
      }
      return srgbMat(tintHex || 0xc45832, { roughness: roughness || 0.80, side: THREE.DoubleSide });
    }

    function makePlasterTex(wallHex, trimHex) {
      const sz = 256;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d');
      ctx.fillStyle = wallHex;
      ctx.fillRect(0, 0, sz, sz);
      // Ground floor stone base
      ctx.fillStyle = '#b4aca0';
      ctx.fillRect(0, sz * 0.74, sz, sz * 0.26);
      // Subtle horizontal timber/stone belt bands
      ctx.fillStyle = trimHex;
      ctx.fillRect(0, sz * 0.25, sz, 4);
      ctx.fillRect(0, sz * 0.50, sz, 4);
      ctx.fillRect(0, sz * 0.74, sz, 5);
      // Subtle plaster grain
      ctx.fillStyle = 'rgba(0,0,0,0.03)';
      for (let i = 0; i < 180; i++) {
        ctx.fillRect((i * 73) % sz, (i * 137) % (sz * 0.74), 6, 4);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    }


    function makeBrickTex() {
      const sz = 256;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#7e362b';
      ctx.fillRect(0, 0, sz, sz);
      // Brick courses
      const rows = 32, cols = 8;
      const rh = sz / rows, cw = sz / cols;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw * 0.5);
        for (let col = -1; col <= cols; col++) {
          const shade = ((r * 17 + col * 31) & 7) - 3;
          const R = Math.max(85, Math.min(155, 126 + shade * 4));
          const G = Math.max(36, Math.min(72, 52 + shade * 2));
          const B = Math.max(30, Math.min(62, 42 + shade * 2));
          ctx.fillStyle = `rgb(${R},${G},${B})`;
          ctx.fillRect(col * cw + off + 1, r * rh + 1, cw - 2, rh - 1.5);
        }
      }
      // Stone stringcourses between stories
      ctx.fillStyle = '#c8bfb0';
      ctx.fillRect(0, sz * 0.24, sz, 4);
      ctx.fillRect(0, sz * 0.49, sz, 4);
      ctx.fillRect(0, sz * 0.74, sz, 6);
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    }

    function makeFachwerkTex() {
      const sz = 256;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#f2ede2';
      ctx.fillRect(0, 0, sz, sz);
      // Stone ground floor
      ctx.fillStyle = '#aba396';
      ctx.fillRect(0, sz * 0.74, sz, sz * 0.26);
      // Oxblood / dark walnut half-timbering on upper stories
      ctx.strokeStyle = '#5c2c20';
      ctx.lineWidth = 7;
      // Horizontal floor & sill beams
      [0.02, 0.25, 0.37, 0.50, 0.62, 0.74].forEach((f) => {
        ctx.beginPath(); ctx.moveTo(0, sz * f); ctx.lineTo(sz, sz * f); ctx.stroke();
      });
      // Vertical posts
      [0, 64, 128, 192, 256].forEach((x) => {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, sz * 0.74); ctx.stroke();
      });
      // Diagonal X-braces in outer bays
      ctx.lineWidth = 5;
      [[0, 0, 64, 0.25], [192, 0, 256, 0.25], [0, 0.25, 64, 0.50], [192, 0.25, 256, 0.50],
       [64, 0.50, 128, 0.74], [128, 0.50, 192, 0.74]].forEach(([x1, y1, x2, y2]) => {
        ctx.beginPath(); ctx.moveTo(x1, sz * y1); ctx.lineTo(x2, sz * y2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x2, sz * y1); ctx.lineTo(x1, sz * y2); ctx.stroke();
      });
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    }


    function makeBlueFachwerkTex() {
      const sz = 256;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#f4f5f7';
      ctx.fillRect(0, 0, sz, sz);
      ctx.fillStyle = '#b4b8be';
      ctx.fillRect(0, sz * 0.74, sz, sz * 0.26);
      ctx.strokeStyle = '#325a8c';
      ctx.lineWidth = 7;
      [0.02, 0.25, 0.37, 0.50, 0.62, 0.74].forEach((f) => {
        ctx.beginPath(); ctx.moveTo(0, sz * f); ctx.lineTo(sz, sz * f); ctx.stroke();
      });
      [0, 64, 128, 192, 256].forEach((x) => {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, sz * 0.74); ctx.stroke();
      });
      ctx.lineWidth = 5;
      [[0, 0, 64, 0.25], [192, 0, 256, 0.25], [0, 0.25, 64, 0.50], [192, 0.25, 256, 0.50],
       [64, 0.50, 128, 0.74], [128, 0.50, 192, 0.74]].forEach(([x1, y1, x2, y2]) => {
        ctx.beginPath(); ctx.moveTo(x1, sz * y1); ctx.lineTo(x2, sz * y2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x2, sz * y1); ctx.lineTo(x1, sz * y2); ctx.stroke();
      });
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    }

    function makeWarmTimberTex() {
      const sz = 256;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#f3e7ce';
      ctx.fillRect(0, 0, sz, sz);
      ctx.fillStyle = '#b3aa9c';
      ctx.fillRect(0, sz * 0.75, sz, sz * 0.25);
      ctx.strokeStyle = '#8b6844';
      ctx.lineWidth = 6;
      [0.04, 0.28, 0.52, 0.75].forEach((f) => {
        ctx.beginPath(); ctx.moveTo(0, sz * f); ctx.lineTo(sz, sz * f); ctx.stroke();
      });
      [0, 85, 170, 256].forEach((x) => {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, sz * 0.75); ctx.stroke();
      });
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    }

    _cMats = {
      roofTerracotta: cloneRoof(mats.roofTerracotta, null, 0.80),
      roofOrange:     cloneRoof(mats.roofOrange,     null, 0.78),
      roofOrangeWarm: cloneRoof(mats.roofOrange,     0xfff2dc, 0.78),
      roofOrangeSoft: cloneRoof(mats.roofOrange,     0xf4dab8, 0.78),
      roofBurgundy:   cloneRoof(mats.roofTerracotta, 0xa84c40, 0.82),
      roofSlate:      cloneRoof(mats.roofSlate,      null, 0.82),
      wallCream:      new THREE.MeshStandardMaterial({ map: makePlasterTex('#f0ebe0', '#4f3d2e'), roughness: 0.88 }),
      wallSand:       new THREE.MeshStandardMaterial({ map: makePlasterTex('#e8d9c0', '#5a4432'), roughness: 0.88 }),
      wallPlaster:    srgbMat(0xefe9dc, { roughness: 0.88 }),
      stonePlinth:    srgbMat(0xaba396, { roughness: 0.90 }),
      stoneTrim:      srgbMat(0xdad3c6, { roughness: 0.86 }),
      timberDark:     srgbMat(0x3f2e20, { roughness: 0.88 }),
      winGlassDark:   srgbMat(0x2e3c4c, { roughness: 0.28, metalness: 0.22 }),
      winGlassWarm:   srgbMat(0xedc87a, { roughness: 0.42, metalness: 0.05 }),
      winFrameLight:  srgbMat(0xf0eae0, { roughness: 0.84 }),
      shopDark:       srgbMat(0x2c2927, { roughness: 0.65 }),
      shutterGreen:   srgbMat(0x3d6049, { roughness: 0.84 }),
      shutterBlue:    srgbMat(0x415c76, { roughness: 0.84 }),
      awningRed:      srgbMat(0x9a3a2e, { roughness: 0.86 }),
      awningGreen:    srgbMat(0x34624c, { roughness: 0.86 }),
      ironDark:       srgbMat(0x262b31, { roughness: 0.50, metalness: 0.48 }),
      brickRed:       srgbMat(0x9a4636, { roughness: 0.88 }),
      copperTeal:     srgbMat(0x38847a, { roughness: 0.40, metalness: 0.30 }),
      flowerLeaf:     srgbMat(0x3e6d33, { roughness: 0.90 }),
      flowerBloom:    srgbMat(0xc84a40, { roughness: 0.86 }),
      wallRedBrick:   new THREE.MeshStandardMaterial({ map: makeBrickTex(), roughness: 0.90 }),
      wallFachwerk:   new THREE.MeshStandardMaterial({ map: makeFachwerkTex(), roughness: 0.88 }),
      wallTaupe:      new THREE.MeshStandardMaterial({ map: makePlasterTex('#cfc8bc', '#564d44'), roughness: 0.88 }),
      wallOchre:      new THREE.MeshStandardMaterial({ map: makePlasterTex('#e6c28b', '#6b4728'), roughness: 0.88 }),
      wallSkyBlue:    new THREE.MeshStandardMaterial({ map: makePlasterTex('#7cb5d6', '#eef3f7'), roughness: 0.86 }),
      wallPureWhite:  new THREE.MeshStandardMaterial({ map: makePlasterTex('#f6f4ef', '#c4beb3'), roughness: 0.86 }),
      wallPaleYellow: new THREE.MeshStandardMaterial({ map: makePlasterTex('#f5e8ba', '#8c3b2e'), roughness: 0.88 }),
      wallWarmTimber: new THREE.MeshStandardMaterial({ map: makeWarmTimberTex(), roughness: 0.88 }),
      wallBlueFW:     new THREE.MeshStandardMaterial({ map: makeBlueFachwerkTex(), roughness: 0.86 }),
      timberBlue:     srgbMat(0x325a8c, { roughness: 0.84 }),
      shutterRed:     srgbMat(0x8e332a, { roughness: 0.84 }),
      roofFlatCap:    srgbMat(0x7c342b, { roughness: 0.86, side: THREE.DoubleSide }),
      dormerTan:      srgbMat(0xc99672, { roughness: 0.84 }),
      cobbleYard:     srgbMat(0x6e7680, { roughness: 0.92 }),
      whiteChimney:   srgbMat(0xeceae4, { roughness: 0.88 }),
      brickDarkSolid: srgbMat(0x7c362c, { roughness: 0.88 }),
      timberOxblood:  srgbMat(0x5c2c20, { roughness: 0.86 }),
      parasolYellow:  srgbMat(0xe8b938, { roughness: 0.82, side: THREE.DoubleSide }),
      parasolCoral:   srgbMat(0xd65b4a, { roughness: 0.82, side: THREE.DoubleSide }),
      parasolTeal:    srgbMat(0x3a948e, { roughness: 0.82, side: THREE.DoubleSide }),
      guideAsphalt:   srgbMat(0x5d6166, { roughness: 0.92, side: THREE.DoubleSide }),
      guideCurb:      srgbMat(0xcac4b8, { roughness: 0.90, side: THREE.DoubleSide }),
    };
    return _cMats;
  }

  function pushTriOutward(verts, uvs, p0, p1, p2, uv0, uv1, uv2, outDir) {
    const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
    const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const dot = nx * outDir[0] + ny * outDir[1] + nz * outDir[2];
    if (dot >= 0) {
      verts.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
      uvs.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1]);
    } else {
      verts.push(p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p1[0], p1[1], p1[2]);
      uvs.push(uv0[0], uv0[1], uv2[0], uv2[1], uv1[0], uv1[1]);
    }
  }

  function pushQuadOutward(verts, uvs, p0, p1, p2, p3, uv0, uv1, uv2, uv3, outDir) {
    pushTriOutward(verts, uvs, p0, p1, p2, uv0, uv1, uv2, outDir);
    pushTriOutward(verts, uvs, p0, p2, p3, uv0, uv2, uv3, outDir);
  }

  // Helper: pitched mini-gable roof for dormers (facing +X in local group)
  function makeDormerRoof(lenX, spanZ, hY, mat) {
    const hx = lenX * 0.5, hz = spanZ * 0.5;
    const v = [], uv = [];
    pushQuadOutward(v, uv, [-hx, 0, hz], [hx, 0, hz], [hx, hY, 0], [-hx, hY, 0],
      [0, 0], [lenX * 0.25, 0], [lenX * 0.25, hY * 0.3], [0, hY * 0.3], [0, 1, 1]);
    pushQuadOutward(v, uv, [hx, 0, -hz], [-hx, 0, -hz], [-hx, hY, 0], [hx, hY, 0],
      [0, 0], [lenX * 0.25, 0], [lenX * 0.25, hY * 0.3], [0, hY * 0.3], [0, 1, -1]);
    pushTriOutward(v, uv, [hx, 0, -hz], [hx, 0, hz], [hx, hY, 0], [0, 0], [0.3, 0], [0.15, 0.25], [1, 0, 0]);
    pushTriOutward(v, uv, [-hx, 0, hz], [-hx, 0, -hz], [-hx, hY, 0], [0, 0], [0.3, 0], [0.15, 0.25], [-1, 0, 0]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, mat);
  }


  // Helper: Wide Shed Dormer (宽体单坡平顶老虎窗)
  function addShedDormer(fg, cm, roofMat, dx, dy, dz, wZ, hY, dX, rand, lod) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(dX, hY, wZ), cm.wallPlaster);
    body.position.set(dx, dy, dz);
    fg.add(body);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, hY * 0.62, wZ * 0.68), rand() < 0.30 ? cm.winGlassWarm : cm.winGlassDark);
    win.position.set(dx + dX * 0.5 - 0.01, dy - hY * 0.04, dz);
    fg.add(win);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(dX + 0.24, 0.12, wZ + 0.22), roofMat);
    lid.position.set(dx + 0.02, dy + hY * 0.52, dz);
    lid.rotation.z = -0.22;
    fg.add(lid);
    if (lod === 0) {
      const mv = new THREE.Mesh(new THREE.BoxGeometry(0.10, hY * 0.62, 0.045), cm.winFrameLight);
      mv.position.set(dx + dX * 0.5 + 0.01, dy - hY * 0.04, dz);
      fg.add(mv);
    }
  }

  // Helper: Curved Eyebrow / Arched Dormer (圆弧眉形老虎窗 — +X faces street, arch bows UP in +Y!)
  function addEyebrowDormer(fg, cm, roofMat, dx, dy, dz, rad, lenX, rand) {
    // CylinderGeometry default axis = Y, theta=0 is +Z, theta=PI/2 is +X.
    // Rotate Z by -PI/2 -> axis along +X, theta=0 is +Z, theta=PI/2 is -Y; so use thetaStart = Math.PI to bow UP in +Y!
    const archHood = new THREE.Mesh(
      new THREE.CylinderGeometry(rad, rad * 1.08, lenX, 12, 1, false, Math.PI, Math.PI),
      roofMat
    );
    archHood.rotation.z = -Math.PI * 0.5;
    archHood.position.set(dx, dy, dz);
    fg.add(archHood);
    const face = new THREE.Mesh(
      new THREE.CylinderGeometry(rad * 0.86, rad * 0.86, 0.16, 12, 1, false, Math.PI, Math.PI),
      cm.wallPlaster
    );
    face.rotation.z = -Math.PI * 0.5;
    face.position.set(dx + lenX * 0.46, dy, dz);
    fg.add(face);
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(rad * 0.58, rad * 0.58, 0.18, 10, 1, false, Math.PI, Math.PI),
      rand() < 0.35 ? cm.winGlassWarm : cm.winGlassDark
    );
    glass.rotation.z = -Math.PI * 0.5;
    glass.position.set(dx + lenX * 0.48, dy, dz);
    fg.add(glass);
  }

  // Helper: add 3D beam segment between two 3D points (for roof ridges & hip ribs)
  function addBeam3D(parent, pA, pB, thick, mat) {
    const vA = new THREE.Vector3(pA[0], pA[1], pA[2]);
    const vB = new THREE.Vector3(pB[0], pB[1], pB[2]);
    const dir = new THREE.Vector3().subVectors(vB, vA);
    const len = dir.length();
    if (len < 0.1) return;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(thick, thick, len + thick * 0.5), mat);
    mesh.position.copy(vA).add(vB).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
    parent.add(mesh);
  }

  // Helper: populate architectural facade details along any straight street edge (pA -> pB)
  // outN = outward unit normal facing street
  function populateFacadeEdge(parent, cm, pA, pB, outN, opts) {
    const { H, stories, groundH, roofH, depth, roofMat, lod, isCornerFace, shutterMat, awningMat, rand, archetype, wingIndex } = opts;
    const dx = pB.x - pA.x, dz = pB.z - pA.z;
    const W = Math.hypot(dx, dz);
    if (W < 1.1) return;

    const midX = (pA.x + pB.x) * 0.5;
    const midZ = (pA.z + pB.z) * 0.5;
    // Build local frame where +X = outN (facing street), +Y = up, +Z = right along edge
    const fg = new THREE.Group();
    fg.position.set(midX, 0, midZ);
    // Construct rotation from basis: X = (outN.x, 0, outN.z), Y = (0,1,0), Z = X cross Y? Wait: Y cross X = (-outN.z, 0, outN.x)
    // Wait: in right-handed Three.js: X x Y = Z => (outN.x, 0, outN.z) x (0, 1, 0) = (-outN.z, 0, outN.x)
    const angY = Math.atan2(-outN.z, outN.x);
    fg.rotation.y = angY;
    parent.add(fg);

    // 1. Stone plinth, ground belt & projecting top eaves cornice (LOD0 & LOD1)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, W + 0.06), cm.stonePlinth);
    plinth.position.set(0.04, 0.22, 0);
    fg.add(plinth);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.14, W + 0.08), cm.stoneTrim);
    belt.position.set(0.06, groundH, 0);
    fg.add(belt);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, W + 0.10), cm.stoneTrim);
    cornice.position.set(0.08, H - 0.05, 0);
    fg.add(cornice);

    // 2. Ground-floor shopfront / corner doorway
    if (isCornerFace) {
      const doorW = Math.min(1.25, W * 0.54);
      const dFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, groundH * 0.78, doorW + 0.22), cm.stoneTrim);
      dFrame.position.set(0.05, groundH * 0.42, 0);
      fg.add(dFrame);
      const dDoor = new THREE.Mesh(new THREE.BoxGeometry(0.18, groundH * 0.70, doorW), cm.timberDark);
      dDoor.position.set(0.06, groundH * 0.39, 0);
      fg.add(dDoor);
      if (lod === 0) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, doorW + 0.32), cm.stonePlinth);
        step.position.set(0.18, 0.08, 0);
        fg.add(step);
      }
    } else if (archetype === 'long_courtyard' && wingIndex === 0 && W > 7.0) {
      // Iconic European arched courtyard carriageway entrance in the middle + flanking shopfronts!
      const archW = 2.55, archH = groundH * 0.84;
      const aFrame = new THREE.Mesh(new THREE.BoxGeometry(0.20, archH, archW + 0.34), cm.stoneTrim);
      aFrame.position.set(0.05, archH * 0.5, 0);
      fg.add(aFrame);
      const aHole = new THREE.Mesh(new THREE.BoxGeometry(0.24, archH * 0.86, archW), cm.shopDark);
      aHole.position.set(0.06, archH * 0.43, 0);
      fg.add(aHole);
      const aTop = new THREE.Mesh(new THREE.CylinderGeometry(archW * 0.5, archW * 0.5, 0.24, 12, 1, false, 0, Math.PI), cm.shopDark);
      aTop.rotation.z = Math.PI * 0.5;
      aTop.rotation.x = Math.PI * 0.5;
      aTop.position.set(0.06, archH * 0.72, 0);
      fg.add(aTop);
      [-W * 0.32, W * 0.32].forEach((sz) => {
        const sw = Math.min(2.1, W * 0.22);
        const sf = new THREE.Mesh(new THREE.BoxGeometry(0.14, groundH * 0.64, sw + 0.16), cm.stoneTrim);
        sf.position.set(0.04, groundH * 0.45, sz);
        fg.add(sf);
        const sg = new THREE.Mesh(new THREE.BoxGeometry(0.16, groundH * 0.54, sw), cm.shopDark);
        sg.position.set(0.05, groundH * 0.44, sz);
        fg.add(sg);
      });
    } else if (W > 2.8) {
      const shopCount = W > 9.2 ? 3 : (W > 6.2 ? 2 : 1);
      for (let si = 0; si < shopCount; si++) {
        const sz = shopCount === 1 ? 0 : (-W * 0.32 + (si / (shopCount - 1)) * (W * 0.64));
        const sw = Math.min(2.2, (W / shopCount) * 0.58);
        const sf = new THREE.Mesh(new THREE.BoxGeometry(0.14, groundH * 0.66, sw + 0.18), cm.stoneTrim);
        sf.position.set(0.04, groundH * 0.46, sz);
        fg.add(sf);
        const sg = new THREE.Mesh(new THREE.BoxGeometry(0.16, groundH * 0.56, sw), cm.shopDark);
        sg.position.set(0.05, groundH * 0.45, sz);
        fg.add(sg);
        if (lod === 0) {
          const awning = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.08, sw + 0.26), awningMat);
          awning.position.set(0.38, groundH - 0.24, sz);
          awning.rotation.z = -0.34;
          fg.add(awning);
        }
      }
    }

    // 3. Upper-story 3D framed windows, mullions, shutters, balconies & flower boxes (LOD0)
    const upperStories = Math.max(1, stories - 1);
    const upperStoryH = (H - groundH) / upperStories;
    if (lod === 0) {
      const bays = isCornerFace ? 1 : Math.max(1, Math.min(4, Math.round((W - 0.8) / 1.95)));
      for (let s = 0; s < upperStories; s++) {
        const wy = groundH + s * upperStoryH + upperStoryH * 0.52;
        if (s > 0) {
          const band = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.09, W + 0.04), cm.timberDark);
          band.position.set(0.03, groundH + s * upperStoryH, 0);
          fg.add(band);
        }
        for (let b = 0; b < bays; b++) {
          const wz = isCornerFace ? 0 : (-W * 0.42 + ((b + 0.5) / bays) * (W * 0.84));
          const winW = isCornerFace ? Math.min(0.95, W * 0.46) : Math.min(0.76, (W * 0.52) / bays);
          const winH = Math.min(1.12, upperStoryH * 0.56);

          const wFrame = new THREE.Mesh(new THREE.BoxGeometry(0.10, winH + 0.14, winW + 0.14), cm.winFrameLight);
          wFrame.position.set(0.04, wy, wz);
          fg.add(wFrame);
          const wPane = new THREE.Mesh(new THREE.BoxGeometry(0.12, winH, winW), rand() < 0.28 ? cm.winGlassWarm : cm.winGlassDark);
          wPane.position.set(0.05, wy, wz);
          fg.add(wPane);
          const mv = new THREE.Mesh(new THREE.BoxGeometry(0.135, winH, 0.045), cm.winFrameLight);
          mv.position.set(0.055, wy, wz);
          fg.add(mv);
          const mh = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.045, winW), cm.winFrameLight);
          mh.position.set(0.055, wy, wz);
          fg.add(mh);
          const sill = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.08, winW + 0.24), cm.stoneTrim);
          sill.position.set(0.08, wy - winH * 0.5 - 0.05, wz);
          fg.add(sill);

          if (!isCornerFace) {
            const sw = winW * 0.40;
            [-1, 1].forEach((side) => {
              const sh = new THREE.Mesh(new THREE.BoxGeometry(0.06, winH + 0.04, sw), shutterMat);
              sh.position.set(0.06, wy, wz + side * (winW * 0.5 + sw * 0.5 + 0.05));
              fg.add(sh);
            });
          }

          if (isCornerFace && s === 0) {
            // Iconic European corner wrought-iron Juliette balcony!
            const balSlab = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.10, winW + 0.46), cm.stoneTrim);
            balSlab.position.set(0.24, wy - winH * 0.5 - 0.08, 0);
            fg.add(balSlab);
            const balRail = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, winW + 0.42), cm.ironDark);
            balRail.position.set(0.24, wy - winH * 0.5 + 0.16, 0);
            fg.add(balRail);
          } else if (!isCornerFace && s === 0 && (b === 0 || b === bays - 1)) {
            const fbox = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.14, winW * 0.88), cm.timberDark);
            fbox.position.set(0.13, wy - winH * 0.5 + 0.03, wz);
            fg.add(fbox);
            const flf = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.13, winW * 0.82), cm.flowerLeaf);
            flf.position.set(0.14, wy - winH * 0.5 + 0.13, wz);
            fg.add(flf);
            const fbl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, winW * 0.48), cm.flowerBloom);
            fbl.position.set(0.15, wy - winH * 0.5 + 0.19, wz);
            fg.add(fbl);
          }
        }
      }
    }

    // 4. Roof Dormers on Wing slopes (LOD0 & LOD1) — supports Pitched, Tight Box, Double-Row Shed & Double-Row Eyebrow!
    if (!isCornerFace && W > 3.0) {
      if (archetype === 'low_flattop') {
        // Dense wrap-around box/shed dormers sitting right above eaves (Crop 3 bottom-center!)
        const dCount = (lod === 0 && W > 4.6) ? 3 : 2;
        for (let di = 0; di < dCount; di++) {
          const dz = dCount === 1 ? 0 : (-W * 0.33 + (di / (dCount - 1)) * (W * 0.66));
          addShedDormer(fg, cm, roofMat, -depth * 0.16, H + roofH * 0.30, dz, 1.05, 0.88, 1.15, rand, lod);
        }
      } else if (archetype === 'jerkinhead_shed') {
        // Two staggered rows of wide Shed Dormers (Crop 1 top-right & Crop 2 mid-left!)
        const loCount = (lod === 0 && W > 5.0) ? 2 : 1;
        for (let di = 0; di < loCount; di++) {
          const dz = loCount === 1 ? 0 : (-W * 0.25 + (di / (loCount - 1)) * (W * 0.50));
          addShedDormer(fg, cm, roofMat, -depth * 0.20, H + roofH * 0.30, dz, 1.55, 0.92, 1.25, rand, lod);
        }
        if (lod === 0 && W > 4.4) {
          addShedDormer(fg, cm, roofMat, -depth * 0.35, H + roofH * 0.66, 0, 1.15, 0.72, 1.05, rand, lod);
        }
      } else if (archetype === 'eyebrow_blue_timber') {
        // Two staggered rows of curved Eyebrow / Arched Dormers (Crop 3 top-left & right!)
        const loCount = (lod === 0 && W > 5.2) ? 3 : 2;
        for (let di = 0; di < loCount; di++) {
          const dz = loCount === 1 ? 0 : (-W * 0.31 + (di / (loCount - 1)) * (W * 0.62));
          addEyebrowDormer(fg, cm, roofMat, -depth * 0.09, H + roofH * 0.24, dz, 0.72, 1.35, rand);
        }
        if (lod === 0 && W > 5.4) {
          [-W * 0.18, W * 0.18].forEach((dz) => {
            addEyebrowDormer(fg, cm, roofMat, -depth * 0.24, H + roofH * 0.64, dz, 0.60, 1.22, rand);
          });
        }
      } else if (archetype === 'deep_hip_courtyard') {
        // Subtle single upper eyebrow dormer on massive clean steep hip roof (Crop 2 top-center!)
        if (lod === 0 && W > 5.0) {
          addEyebrowDormer(fg, cm, roofMat, -depth * 0.16, H + roofH * 0.34, 0, 0.64, 1.25, rand);
        }
      } else {
        const dCount = (lod === 0 && W > 9.0) ? 3 : ((lod === 0 && W > 5.2) ? 2 : 1);
        for (let di = 0; di < dCount; di++) {
          const dz = dCount === 1 ? 0 : (-W * 0.30 + (di / (dCount - 1)) * (W * 0.60));
          const dx = archetype === 'mansard' ? (-depth * 0.14) : (-depth * 0.24);
          const dy = archetype === 'mansard' ? (H + roofH * 0.32) : (H + roofH * 0.38);
          const dBody = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.96, 0.96), cm.wallPlaster);
          dBody.position.set(dx, dy, dz);
          fg.add(dBody);
          const dWin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.58, 0.54), rand() < 0.30 ? cm.winGlassWarm : cm.winGlassDark);
          dWin.position.set(dx + 0.54, dy, dz);
          fg.add(dWin);
          const dRoof = makeDormerRoof(1.26, 1.22, 0.60, roofMat);
          dRoof.position.set(dx + 0.04, dy + 0.47, dz);
          fg.add(dRoof);
          if (lod === 0) {
            const dmV = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.58, 0.045), cm.winFrameLight);
            dmV.position.set(dx + 0.56, dy, dz);
            fg.add(dmV);
            const dmH = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.045, 0.54), cm.winFrameLight);
            dmH.position.set(dx + 0.56, dy, dz);
            fg.add(dmH);
          }
        }
      }
    }
  }

  // ==========================================================================
  // Main API: createCornerBuilding(mats, opts)
  // ==========================================================================
  function createCornerBuilding(mats, opts) {
    const o = Object.assign({
      angleDeg: 90,           // Any interior street corner angle: 45° ~ 155°!
      wingA: 8.6,             // Left wing outer street length (m)
      wingB: 8.6,             // Right wing outer street length (m)
      depth: 5.0,             // Uniform building wing depth (m)
      stories: 3,             // 2 ~ 4 stories
      archetype: 'standard',  // 'standard' | 'mansard' | 'redbrick_flatiron' | 'halftimber' | 'long_courtyard' | 'compact_wedge' | 'pastel_curve'
      cornerStyle: 'chamfer', // 'chamfer' | 'turret' | 'sharp'
      roofStyle: 'terracotta',// 'terracotta' | 'orange' | 'burgundy' | 'slate'
      detail: 'high',         // 'high' (LOD0) | 'medium' (LOD1) | 'low' (LOD2)
      seed: 1701,
      showStreetGuide: false, // Catalog street-bend reference curb
      noCenterShift: false,   // When true, local (0,0,0) = exact outer street corner apex
      allowShortWing: false,  // When true, allow tighter minWing for dense town blocks
      scale: 1.0,
    }, opts || {});

    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);
    const cm = getCornerMats(mats);
    const rand = window.MedievalAssets.mulberry32(o.seed);
    const root = new THREE.Group();

    // Clamp angle cleanly to [45°, 158°]
    const angleDeg = Math.max(45, Math.min(158, Number(o.angleDeg) || 90));
    const theta = (angleDeg * Math.PI) / 180;
    const alpha = theta * 0.5;
    const sinA = Math.sin(alpha);
    const cosA = Math.cos(alpha);
    const D = o.depth;

    // Auto-extend minimum wing length on sharp acute angles so inner corner stays well inside wings!
    const minExtra = o.allowShortWing ? 1.4 : 3.8;
    const minBase = o.allowShortWing ? 4.4 : 5.8;
    const minWing = Math.max(minBase, (cosA > 0.05 ? (D * cosA / sinA) : 0) + minExtra);
    const L1 = Math.max(o.wingA, minWing);
    const L2 = Math.max(o.wingB, minWing);

    // Directions & outward street normals in XZ (exterior corner points toward +Z!)
    const u1 = { x: -sinA, z: -cosA };
    const u2 = { x:  sinA, z: -cosA };
    const n1 = { x: -cosA, z:  sinA }; // outward normal of Wing 1
    const n2 = { x:  cosA, z:  sinA }; // outward normal of Wing 2

    // Chamfer cut along both wings from apex (0,0)
    const useChamfer = o.cornerStyle !== 'sharp';
    const targetChamferW = angleDeg < 75 ? 2.8 : (angleDeg < 120 ? 2.5 : 1.9);
    const cLen = useChamfer ? Math.min(L1 * 0.30, L2 * 0.30, targetChamferW / (2 * sinA)) : 0;

    // Key 2D Footprint Vertices (CCW in XZ!)
    const E1 = { x: u1.x * L1, z: u1.z * L1 };
    const C1 = { x: u1.x * cLen, z: u1.z * cLen };
    const C2 = { x: u2.x * cLen, z: u2.z * cLen };
    const E2 = { x: u2.x * L2, z: u2.z * L2 };

    // Perpendicular 90° party-wall inner endpoints
    const I1 = { x: E1.x - n1.x * D, z: E1.z - n1.z * D };
    const I2 = { x: E2.x - n2.x * D, z: E2.z - n2.z * D };
    // Exact mitered inner courtyard corner on the -Z bisector
    const Ic = { x: 0, z: -D / sinA };

    // Exact mitered roof ridge intersection & wing ridge endpoints
    const Rc = { x: 0, z: -(D * 0.5) / sinA };
    const R1 = { x: (E1.x + I1.x) * 0.5, z: (E1.z + I1.z) * 0.5 };
    const R2 = { x: (E2.x + I2.x) * 0.5, z: (E2.z + I2.z) * 0.5 };

    // Center the whole model around its bounding midpoint in Z so catalog framing is balanced!
    const zShift = o.noCenterShift ? 0 : -(Ic.z * 0.45);
    function sh(p) { return { x: p.x, z: p.z + zShift }; }
    const pE1 = sh(E1), pC1 = sh(C1), pC2 = sh(C2), pE2 = sh(E2);
    const pI1 = sh(I1), pIc = sh(Ic), pI2 = sh(I2);
    const pRc = sh(Rc), pR1 = sh(R1), pR2 = sh(R2);

    const groundH = 2.65;
    const upperStoryH = 2.20;
    const H = groundH + Math.max(1, o.stories - 1) * upperStoryH;
    const roofH = o.archetype === 'deep_hip_courtyard' ? (D * 0.66) : (o.archetype === 'low_flattop' ? (D * 0.52) : (o.archetype === 'eyebrow_blue_timber' ? (D * 0.62) : (D * 0.56)));

    const roofMat = o.roofStyle === 'orange' ? cm.roofOrange
      : (o.roofStyle === 'orange_warm' ? cm.roofOrangeWarm
        : (o.roofStyle === 'orange_soft' ? cm.roofOrangeSoft
          : (o.roofStyle === 'burgundy' ? cm.roofBurgundy
            : (o.roofStyle === 'slate' ? cm.roofSlate : cm.roofTerracotta))));
    const wallMat = o.archetype === 'redbrick_flatiron' ? cm.wallRedBrick
      : (o.archetype === 'halftimber' ? cm.wallFachwerk
        : (o.archetype === 'long_courtyard' ? cm.wallTaupe
          : (o.archetype === 'compact_wedge' ? cm.wallOchre
            : (o.archetype === 'pastel_curve' ? cm.wallSkyBlue
              : (o.archetype === 'low_flattop' ? cm.wallPureWhite
                : (o.archetype === 'deep_hip_courtyard' ? cm.wallWarmTimber
                  : (o.archetype === 'jerkinhead_shed' ? cm.wallPaleYellow
                    : (o.archetype === 'eyebrow_blue_timber' ? cm.wallBlueFW
                      : (o.seed % 2 === 0 ? cm.wallSand : cm.wallCream)))))))));
    const gableMat = o.archetype === 'redbrick_flatiron' ? cm.brickDarkSolid
      : (o.archetype === 'pastel_curve' ? cm.wallSkyBlue
        : (o.archetype === 'compact_wedge' ? cm.wallOchre
          : (o.archetype === 'long_courtyard' ? cm.wallTaupe : cm.wallPlaster)));
    const shutterMat = o.archetype === 'jerkinhead_shed' ? cm.shutterRed : ((o.archetype === 'halftimber' || o.archetype === 'compact_wedge') ? cm.shutterGreen
      : (o.archetype === 'pastel_curve' ? cm.winFrameLight
        : (o.seed % 2 === 0 ? cm.shutterGreen : cm.shutterBlue)));
    const awningMat = (o.archetype === 'compact_wedge' || o.archetype === 'mansard') ? cm.awningRed : cm.awningGreen;

    // 1. Unified Non-Rectangular Bent Wall Prism (0.0mm gaps!)
    const wallRing = useChamfer
      ? [pE1, pC1, pC2, pE2, pI2, pIc, pI1]
      : [pE1, pC1, pE2, pI2, pIc, pI1];
    const wVerts = [], wUvs = [];
    for (let i = 0; i < wallRing.length; i++) {
      const a = wallRing[i], b = wallRing[(i + 1) % wallRing.length];
      const elen = Math.hypot(b.x - a.x, b.z - a.z);
      if (elen < 0.05) continue;
      // Compute outward normal for each edge of our known ring!
      // Ring goes: E1 -> C1 -> (C2) -> E2 -> I2 -> Ic -> I1 -> E1
      // Check: E1(-x,-z) -> C1(0,+z) -> E2(+x,-z): in (x,z), dx>0, dz<0 on C2->E2, outward is (+cosA, +sinA) = (-dz, dx)!
      // Wait: on E1->C1, dx = +sinA, dz = +cosA -> (-dz, dx) = (-cosA, +sinA) = n1! EXACT!
      const outX = -(b.z - a.z) / elen;
      const outZ =  (b.x - a.x) / elen;
      const uRep = Math.max(0.5, elen / 3.2);
      pushQuadOutward(
        wVerts, wUvs,
        [a.x, 0, a.z], [b.x, 0, b.z], [b.x, H, b.z], [a.x, H, a.z],
        [0, 0], [uRep, 0], [uRep, 1], [0, 1],
        [outX, 0, outZ]
      );
    }
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wVerts, 3));
    wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUvs, 2));
    wallGeo.computeVertexNormals();
    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    root.add(wallMesh);

    // 2. Watertight Unified Hip-and-Valley Roof (外阳脊 + 内阴谷无缝交汇!)
    const eaveO = 0.30;
    const eaveI = 0.22;
    const pE1e = { x: pE1.x + n1.x * eaveO, z: pE1.z + n1.z * eaveO };
    const pE2e = { x: pE2.x + n2.x * eaveO, z: pE2.z + n2.z * eaveO };
    const pI1e = { x: pI1.x - n1.x * eaveI, z: pI1.z - n1.z * eaveI };
    const pI2e = { x: pI2.x - n2.x * eaveI, z: pI2.z - n2.z * eaveI };
    const pIce = sh({ x: 0, z: -(D - eaveI) / sinA });

    // Outer corner eave intersection
    let pC1e, pC2e;
    if (useChamfer) {
      // Intersect Wing 1 outward-offset eave line with front chamfer outward-offset line z = C1.z + eaveO
      const zFront = C1.z + eaveO;
      // Wing 1 eave line passes through (n1.x * eaveO, n1.z * eaveO) with direction u1=(-sinA, -cosA)
      // At z = zFront: t = (n1.z * eaveO - zFront) / cosA (handle cosA near 0 gracefully)
      const x1e = Math.abs(cosA) > 0.05
        ? (n1.x * eaveO + u1.x * ((n1.z * eaveO - zFront) / cosA))
        : (C1.x - eaveO);
      pC1e = sh({ x: x1e, z: zFront });
      pC2e = sh({ x: -x1e, z: zFront });
    } else {
      const sharpE = sh({ x: 0, z: eaveO / sinA });
      pC1e = sharpE;
      pC2e = sharpE;
    }

    const rVerts = [], rUvs = [];
    const uvS = 0.24;
    const slopeLen = Math.hypot(D * 0.5 + eaveO, roofH);
    const w1OutLen = Math.hypot(pC1e.x - pE1e.x, pC1e.z - pE1e.z);
    const w2OutLen = Math.hypot(pE2e.x - pC2e.x, pE2e.z - pC2e.z);
    const w1InLen  = Math.hypot(pIce.x - pI1e.x, pIce.z - pI1e.z);
    const w2InLen  = Math.hypot(pI2e.x - pIce.x, pI2e.z - pIce.z);

    if (o.archetype === 'low_flattop') {
      // FLAT-TOP TRUNCATED-HIP CHAMFERED ROOF (Crop 3 bottom-center!)
      const lerpP = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      const topY = H + roofH;
      const tE1 = lerpP(pE1e, pR1, 0.62);
      const tC1 = lerpP(pC1e, pRc, 0.62);
      const tC2 = lerpP(pC2e, pRc, 0.62);
      const tE2 = lerpP(pE2e, pR2, 0.62);
      const tI1 = lerpP(pI1e, pR1, 0.62);
      const tIc = lerpP(pIce, pRc, 0.62);
      const tI2 = lerpP(pI2e, pR2, 0.62);
      // Outer & inner sloped faces
      pushQuadOutward(rVerts, rUvs, [pE1e.x, H, pE1e.z], [pC1e.x, H, pC1e.z], [tC1.x, topY, tC1.z], [tE1.x, topY, tE1.z],
        [0, 0], [w1OutLen * uvS, 0], [w1OutLen * uvS, slopeLen * uvS], [0, slopeLen * uvS], [n1.x, 0.8, n1.z]);
      pushQuadOutward(rVerts, rUvs, [pC2e.x, H, pC2e.z], [pE2e.x, H, pE2e.z], [tE2.x, topY, tE2.z], [tC2.x, topY, tC2.z],
        [0, 0], [w2OutLen * uvS, 0], [w2OutLen * uvS, slopeLen * uvS], [0, slopeLen * uvS], [n2.x, 0.8, n2.z]);
      if (useChamfer) {
        const cW = Math.hypot(pC2e.x - pC1e.x, pC2e.z - pC1e.z);
        pushQuadOutward(rVerts, rUvs, [pC1e.x, H, pC1e.z], [pC2e.x, H, pC2e.z], [tC2.x, topY, tC2.z], [tC1.x, topY, tC1.z],
          [0, 0], [cW * uvS, 0], [cW * 0.5 * uvS, slopeLen * uvS], [0, slopeLen * uvS], [0, 0.8, 1.0]);
      }
      pushQuadOutward(rVerts, rUvs, [pIce.x, H, pIce.z], [pI1e.x, H, pI1e.z], [tI1.x, topY, tI1.z], [tIc.x, topY, tIc.z],
        [0, 0], [w1InLen * uvS, 0], [w1InLen * uvS, slopeLen * uvS], [0, slopeLen * uvS], [-n1.x, 0.8, -n1.z]);
      pushQuadOutward(rVerts, rUvs, [pI2e.x, H, pI2e.z], [pIce.x, H, pIce.z], [tIc.x, topY, tIc.z], [tI2.x, topY, tI2.z],
        [0, 0], [w2InLen * uvS, 0], [w2InLen * uvS, slopeLen * uvS], [0, slopeLen * uvS], [-n2.x, 0.8, -n2.z]);
      // Flat top plateau cap (watertight quads along both wings + corner!)
      const capV = [], capUv = [];
      pushQuadOutward(capV, capUv, [tE1.x, topY, tE1.z], [tC1.x, topY, tC1.z], [tIc.x, topY, tIc.z], [tI1.x, topY, tI1.z], [0,0],[1,0],[1,1],[0,1], [0, 1, 0]);
      pushQuadOutward(capV, capUv, [tC2.x, topY, tC2.z], [tE2.x, topY, tE2.z], [tI2.x, topY, tI2.z], [tIc.x, topY, tIc.z], [0,0],[1,0],[1,1],[0,1], [0, 1, 0]);
      if (useChamfer) {
        pushTriOutward(capV, capUv, [tC1.x, topY, tC1.z], [tC2.x, topY, tC2.z], [tIc.x, topY, tIc.z], [0,0],[1,0],[0.5,1], [0, 1, 0]);
      }
      const capGeo = new THREE.BufferGeometry();
      capGeo.setAttribute('position', new THREE.Float32BufferAttribute(capV, 3));
      capGeo.setAttribute('uv', new THREE.Float32BufferAttribute(capUv, 2));
      capGeo.computeVertexNormals();
      const isOrangeMode = o.roofStyle === 'orange' || o.roofStyle === 'orange_warm' || o.roofStyle === 'orange_soft';
      root.add(new THREE.Mesh(capGeo, isOrangeMode ? roofMat : cm.roofFlatCap));
      // Close end trapezoids cleanly
      const eG = [], eU = [];
      pushQuadOutward(eG, eU, [pE1.x, H, pE1.z], [pI1.x, H, pI1.z], [tI1.x, topY, tI1.z], [tE1.x, topY, tE1.z], [0,0],[1,0],[0.8,1],[0.2,1], [u1.x, 0, u1.z]);
      pushQuadOutward(eG, eU, [pI2.x, H, pI2.z], [pE2.x, H, pE2.z], [tE2.x, topY, tE2.z], [tI2.x, topY, tI2.z], [0,0],[1,0],[0.8,1],[0.2,1], [u2.x, 0, u2.z]);
      const egGeo = new THREE.BufferGeometry();
      egGeo.setAttribute('position', new THREE.Float32BufferAttribute(eG, 3));
      egGeo.setAttribute('uv', new THREE.Float32BufferAttribute(eU, 2));
      egGeo.computeVertexNormals();
      root.add(new THREE.Mesh(egGeo, gableMat));
    } else if (o.archetype === 'jerkinhead_shed') {
      // JERKINHEAD (CLIPPED-GABLE / 半歇山) ROOF ENDS!
      const clipL = 1.45;
      const pR1c = { x: pR1.x - u1.x * clipL, z: pR1.z - u1.z * clipL };
      const pR2c = { x: pR2.x - u2.x * clipL, z: pR2.z - u2.z * clipL };
      const jH = H + roofH * 0.56;
      const lerpP = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      const jE1 = lerpP(pE1e, pR1, 0.56), jI1 = lerpP(pI1e, pR1, 0.56);
      const jE2 = lerpP(pE2e, pR2, 0.56), jI2 = lerpP(pI2e, pR2, 0.56);
      // Outer & inner slopes meeting clipped ridge pR1c -> pRc -> pR2c
      pushQuadOutward(rVerts, rUvs, [pE1e.x, H, pE1e.z], [pC1e.x, H, pC1e.z], [pRc.x, H + roofH, pRc.z], [pR1c.x, H + roofH, pR1c.z],
        [0, 0], [w1OutLen * uvS, 0], [w1OutLen * uvS, slopeLen * uvS], [0, slopeLen * uvS], [n1.x, 1.0, n1.z]);
      pushTriOutward(rVerts, rUvs, [pE1e.x, H, pE1e.z], [pR1c.x, H + roofH, pR1c.z], [jE1.x, jH, jE1.z], [0,0],[0.5,1],[0,0.5], [n1.x, 1.0, n1.z]);
      pushQuadOutward(rVerts, rUvs, [pC2e.x, H, pC2e.z], [pE2e.x, H, pE2e.z], [pR2c.x, H + roofH, pR2c.z], [pRc.x, H + roofH, pRc.z],
        [0, 0], [w2OutLen * uvS, 0], [w2OutLen * uvS, slopeLen * uvS], [0, slopeLen * uvS], [n2.x, 1.0, n2.z]);
      pushTriOutward(rVerts, rUvs, [pE2e.x, H, pE2e.z], [jE2.x, jH, jE2.z], [pR2c.x, H + roofH, pR2c.z], [0,0],[0,0.5],[0.5,1], [n2.x, 1.0, n2.z]);
      if (useChamfer) {
        const cW = Math.hypot(pC2e.x - pC1e.x, pC2e.z - pC1e.z);
        pushTriOutward(rVerts, rUvs, [pC1e.x, H, pC1e.z], [pC2e.x, H, pC2e.z], [pRc.x, H + roofH, pRc.z], [0,0],[cW*uvS,0],[cW*0.5*uvS,slopeLen*uvS], [0,1,1]);
      }
      pushQuadOutward(rVerts, rUvs, [pIce.x, H, pIce.z], [pI1e.x, H, pI1e.z], [pR1c.x, H + roofH, pR1c.z], [pRc.x, H + roofH, pRc.z],
        [0, 0], [w1InLen * uvS, 0], [w1InLen * uvS, slopeLen * uvS], [0, slopeLen * uvS], [-n1.x, 1.0, -n1.z]);
      pushTriOutward(rVerts, rUvs, [pI1e.x, H, pI1e.z], [jI1.x, jH, jI1.z], [pR1c.x, H + roofH, pR1c.z], [0,0],[0,0.5],[0.5,1], [-n1.x, 1.0, -n1.z]);
      pushQuadOutward(rVerts, rUvs, [pI2e.x, H, pI2e.z], [pIce.x, H, pIce.z], [pRc.x, H + roofH, pRc.z], [pR2c.x, H + roofH, pR2c.z],
        [0, 0], [w2InLen * uvS, 0], [w2InLen * uvS, slopeLen * uvS], [0, slopeLen * uvS], [-n2.x, 1.0, -n2.z]);
      pushTriOutward(rVerts, rUvs, [pI2e.x, H, pI2e.z], [pR2c.x, H + roofH, pR2c.z], [jI2.x, jH, jI2.z], [0,0],[0.5,1],[0,0.5], [-n2.x, 1.0, -n2.z]);
      // Clipped-gable upper hip triangles at BOTH ends!
      pushTriOutward(rVerts, rUvs, [jE1.x, jH, jE1.z], [jI1.x, jH, jI1.z], [pR1c.x, H + roofH, pR1c.z], [0,0],[1,0],[0.5,0.6], [u1.x, 0.8, u1.z]);
      pushTriOutward(rVerts, rUvs, [jI2.x, jH, jI2.z], [jE2.x, jH, jE2.z], [pR2c.x, H + roofH, pR2c.z], [0,0],[1,0],[0.5,0.6], [u2.x, 0.8, u2.z]);
      // Lower clipped-gable end trapezoid walls
      const jgV = [], jgU = [];
      const jwE1 = lerpP(pE1, pR1, 0.56), jwI1 = lerpP(pI1, pR1, 0.56);
      const jwE2 = lerpP(pE2, pR2, 0.56), jwI2 = lerpP(pI2, pR2, 0.56);
      pushQuadOutward(jgV, jgU, [pE1.x, H, pE1.z], [pI1.x, H, pI1.z], [jwI1.x, jH, jwI1.z], [jwE1.x, jH, jwE1.z], [0,0],[1,0],[0.78,0.6],[0.22,0.6], [u1.x, 0, u1.z]);
      pushQuadOutward(jgV, jgU, [pI2.x, H, pI2.z], [pE2.x, H, pE2.z], [jwE2.x, jH, jwE2.z], [jwI2.x, jH, jwI2.z], [0,0],[1,0],[0.78,0.6],[0.22,0.6], [u2.x, 0, u2.z]);
      const jgGeo = new THREE.BufferGeometry();
      jgGeo.setAttribute('position', new THREE.Float32BufferAttribute(jgV, 3));
      jgGeo.setAttribute('uv', new THREE.Float32BufferAttribute(jgU, 2));
      jgGeo.computeVertexNormals();
      root.add(new THREE.Mesh(jgGeo, cm.wallPaleYellow));
    } else if (o.archetype === 'mansard' || o.archetype === 'eyebrow_blue_timber') {
      // TRUE 2-TIER MANSARD DOUBLE-SLOPE BENT ROOF (steep lower skirt + gentle upper hip cap!)
      const mH = H + roofH * 0.64;
      const lerpP = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      const mE1 = lerpP(pE1e, pR1, 0.30);
      const mC1 = lerpP(pC1e, pRc, 0.30);
      const mC2 = lerpP(pC2e, pRc, 0.30);
      const mE2 = lerpP(pE2e, pR2, 0.30);
      const mI1 = lerpP(pI1e, pR1, 0.30);
      const mIc = lerpP(pIce, pRc, 0.30);
      const mI2 = lerpP(pI2e, pR2, 0.30);
      const sLo = slopeLen * 0.56, sHi = slopeLen * 0.44;
      // Lower steep mansard skirt (outer W1, corner chamfer, outer W2, inner W1, inner W2)
      pushQuadOutward(rVerts, rUvs, [pE1e.x, H, pE1e.z], [pC1e.x, H, pC1e.z], [mC1.x, mH, mC1.z], [mE1.x, mH, mE1.z],
        [0, 0], [w1OutLen * uvS, 0], [w1OutLen * uvS, sLo * uvS], [0, sLo * uvS], [n1.x, 0.4, n1.z]);
      pushQuadOutward(rVerts, rUvs, [pC2e.x, H, pC2e.z], [pE2e.x, H, pE2e.z], [mE2.x, mH, mE2.z], [mC2.x, mH, mC2.z],
        [0, 0], [w2OutLen * uvS, 0], [w2OutLen * uvS, sLo * uvS], [0, sLo * uvS], [n2.x, 0.4, n2.z]);
      if (useChamfer) {
        const cW = Math.hypot(pC2e.x - pC1e.x, pC2e.z - pC1e.z);
        pushQuadOutward(rVerts, rUvs, [pC1e.x, H, pC1e.z], [pC2e.x, H, pC2e.z], [mC2.x, mH, mC2.z], [mC1.x, mH, mC1.z],
          [0, 0], [cW * uvS, 0], [cW * 0.7 * uvS, sLo * uvS], [cW * 0.3 * uvS, sLo * uvS], [0, 0.4, 1.0]);
      }
      pushQuadOutward(rVerts, rUvs, [pIce.x, H, pIce.z], [pI1e.x, H, pI1e.z], [mI1.x, mH, mI1.z], [mIc.x, mH, mIc.z],
        [0, 0], [w1InLen * uvS, 0], [w1InLen * uvS, sLo * uvS], [0, sLo * uvS], [-n1.x, 0.4, -n1.z]);
      pushQuadOutward(rVerts, rUvs, [pI2e.x, H, pI2e.z], [pIce.x, H, pIce.z], [mIc.x, mH, mIc.z], [mI2.x, mH, mI2.z],
        [0, 0], [w2InLen * uvS, 0], [w2InLen * uvS, sLo * uvS], [0, sLo * uvS], [-n2.x, 0.4, -n2.z]);
      // Upper gentle mansard cap
      pushQuadOutward(rVerts, rUvs, [mE1.x, mH, mE1.z], [mC1.x, mH, mC1.z], [pRc.x, H + roofH, pRc.z], [pR1.x, H + roofH, pR1.z],
        [0, 0], [w1OutLen * uvS, 0], [w1OutLen * uvS, sHi * uvS], [0, sHi * uvS], [n1.x, 1.4, n1.z]);
      pushQuadOutward(rVerts, rUvs, [mC2.x, mH, mC2.z], [mE2.x, mH, mE2.z], [pR2.x, H + roofH, pR2.z], [pRc.x, H + roofH, pRc.z],
        [0, 0], [w2OutLen * uvS, 0], [w2OutLen * uvS, sHi * uvS], [0, sHi * uvS], [n2.x, 1.4, n2.z]);
      if (useChamfer) {
        const mcW = Math.hypot(mC2.x - mC1.x, mC2.z - mC1.z);
        pushTriOutward(rVerts, rUvs, [mC1.x, mH, mC1.z], [mC2.x, mH, mC2.z], [pRc.x, H + roofH, pRc.z],
          [0, 0], [mcW * uvS, 0], [mcW * 0.5 * uvS, sHi * uvS], [0, 1.4, 1.0]);
      }
      pushQuadOutward(rVerts, rUvs, [mIc.x, mH, mIc.z], [mI1.x, mH, mI1.z], [pR1.x, H + roofH, pR1.z], [pRc.x, H + roofH, pRc.z],
        [0, 0], [w1InLen * uvS, 0], [w1InLen * uvS, sHi * uvS], [0, sHi * uvS], [-n1.x, 1.4, -n1.z]);
      pushQuadOutward(rVerts, rUvs, [mI2.x, mH, mI2.z], [mIc.x, mH, mIc.z], [pRc.x, H + roofH, pRc.z], [pR2.x, H + roofH, pR2.z],
        [0, 0], [w2InLen * uvS, 0], [w2InLen * uvS, sHi * uvS], [0, sHi * uvS], [-n2.x, 1.4, -n2.z]);
      // Crisp horizontal Mansard break-line trim beams (LOD0 & LOD1)
      if (lod <= 1) {
        addBeam3D(root, [mE1.x, mH + 0.03, mE1.z], [mC1.x, mH + 0.03, mC1.z], 0.13, cm.stoneTrim);
        addBeam3D(root, [mC1.x, mH + 0.03, mC1.z], [mC2.x, mH + 0.03, mC2.z], 0.13, cm.stoneTrim);
        addBeam3D(root, [mC2.x, mH + 0.03, mC2.z], [mE2.x, mH + 0.03, mE2.z], 0.13, cm.stoneTrim);
      }
    } else {
      // Standard single-slope watertight Hip-and-Valley Roof
      pushQuadOutward(rVerts, rUvs,
        [pE1e.x, H, pE1e.z], [pC1e.x, H, pC1e.z], [pRc.x, H + roofH, pRc.z], [pR1.x, H + roofH, pR1.z],
        [0, 0], [w1OutLen * uvS, 0], [w1OutLen * uvS, slopeLen * uvS], [0, slopeLen * uvS],
        [n1.x, 1.0, n1.z]
      );
      pushQuadOutward(rVerts, rUvs,
        [pC2e.x, H, pC2e.z], [pE2e.x, H, pE2e.z], [pR2.x, H + roofH, pR2.z], [pRc.x, H + roofH, pRc.z],
        [0, 0], [w2OutLen * uvS, 0], [w2OutLen * uvS, slopeLen * uvS], [0, slopeLen * uvS],
        [n2.x, 1.0, n2.z]
      );
      if (useChamfer) {
        const cHipW = Math.hypot(pC2e.x - pC1e.x, pC2e.z - pC1e.z);
        pushTriOutward(rVerts, rUvs,
          [pC1e.x, H, pC1e.z], [pC2e.x, H, pC2e.z], [pRc.x, H + roofH, pRc.z],
          [0, 0], [cHipW * uvS, 0], [cHipW * 0.5 * uvS, slopeLen * uvS],
          [0, 1.0, 1.0]
        );
      }
      pushQuadOutward(rVerts, rUvs,
        [pIce.x, H, pIce.z], [pI1e.x, H, pI1e.z], [pR1.x, H + roofH, pR1.z], [pRc.x, H + roofH, pRc.z],
        [0, 0], [w1InLen * uvS, 0], [w1InLen * uvS, slopeLen * uvS], [0, slopeLen * uvS],
        [-n1.x, 1.0, -n1.z]
      );
      pushQuadOutward(rVerts, rUvs,
        [pI2e.x, H, pI2e.z], [pIce.x, H, pIce.z], [pRc.x, H + roofH, pRc.z], [pR2.x, H + roofH, pR2.z],
        [0, 0], [w2InLen * uvS, 0], [w2InLen * uvS, slopeLen * uvS], [0, slopeLen * uvS],
        [-n2.x, 1.0, -n2.z]
      );
    }

    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(rVerts, 3));
    roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUvs, 2));
    roofGeo.computeVertexNormals();
    const roofMesh = new THREE.Mesh(roofGeo, roofMat);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    root.add(roofMesh);

    // Clean vertical 90° gable end triangles (skipped for low_flattop & jerkinhead_shed which build custom trapezoids)
    if (o.archetype !== 'low_flattop' && o.archetype !== 'jerkinhead_shed') {
      const gVerts = [], gUvs = [];
      pushTriOutward(gVerts, gUvs, [pE1.x, H, pE1.z], [pI1.x, H, pI1.z], [pR1.x, H + roofH, pR1.z], [0, 0], [1, 0], [0.5, 0.5], [u1.x, 0, u1.z]);
      pushTriOutward(gVerts, gUvs, [pI2.x, H, pI2.z], [pE2.x, H, pE2.z], [pR2.x, H + roofH, pR2.z], [0, 0], [1, 0], [0.5, 0.5], [u2.x, 0, u2.z]);
      const gableGeo = new THREE.BufferGeometry();
      gableGeo.setAttribute('position', new THREE.Float32BufferAttribute(gVerts, 3));
      gableGeo.setAttribute('uv', new THREE.Float32BufferAttribute(gUvs, 2));
      gableGeo.computeVertexNormals();
      root.add(new THREE.Mesh(gableGeo, gableMat));
    }

    // Crisp Dark-Timber Ridge Beams & Outer Corner Hip Ribs
    if (o.archetype !== 'low_flattop' && o.archetype !== 'jerkinhead_shed') {
      addBeam3D(root, [pR1.x, H + roofH + 0.04, pR1.z], [pRc.x, H + roofH + 0.04, pRc.z], 0.18, cm.timberDark);
    addBeam3D(root, [pRc.x, H + roofH + 0.04, pRc.z], [pR2.x, H + roofH + 0.04, pR2.z], 0.18, cm.timberDark);
    if (lod <= 1) {
      addBeam3D(root, [pRc.x, H + roofH + 0.03, pRc.z], [pC1e.x, H + 0.04, pC1e.z], 0.12, cm.timberDark);
      if (useChamfer) {
        addBeam3D(root, [pRc.x, H + roofH + 0.03, pRc.z], [pC2e.x, H + 0.04, pC2e.z], 0.12, cm.timberDark);
      }
    }
    }

    // 3. Architectural Facade Details on Wing 1, Wing 2, and Chamfer Corner (LOD0 & LOD1)
    if (lod <= 1) {
      const fOpts = { H, stories: o.stories, groundH, roofH, depth: D, roofMat, lod, shutterMat, awningMat, rand, archetype: o.archetype };
      populateFacadeEdge(root, cm, pE1, pC1, n1, Object.assign({}, fOpts, { isCornerFace: false, wingIndex: 0 }));
      populateFacadeEdge(root, cm, pC2, pE2, n2, Object.assign({}, fOpts, { isCornerFace: false, wingIndex: 1 }));
      if (useChamfer) {
        populateFacadeEdge(root, cm, pC1, pC2, { x: 0, z: 1 }, Object.assign({}, fOpts, { isCornerFace: true }));
      }

      // Corner Crown Feature: Chamfer Corner Dormer OR Cantilevered Octagonal Corner Turret!
      if (o.archetype === 'redbrick_flatiron') {
        // Full-height monumental cylindrical red-brick corner tower + tall verdigris copper conical spire!
        const tx = 0;
        const tz = (pC1.z + pC2.z) * 0.5 + 0.18;
        const towerH = H + 1.55;
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.62, towerH, 12), cm.brickDarkSolid);
        drum.position.set(tx, towerH * 0.5, tz);
        drum.castShadow = true;
        root.add(drum);
        // Stone plinth & top cornice ring
        const tBase = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.78, 0.72, 12), cm.stonePlinth);
        tBase.position.set(tx, 0.36, tz);
        root.add(tBase);
        const tRing = new THREE.Mesh(new THREE.CylinderGeometry(1.70, 1.66, 0.24, 12), cm.stoneTrim);
        tRing.position.set(tx, towerH - 0.12, tz);
        root.add(tRing);
        // Multi-tier wrap-around window bands on the red-brick tower
        for (let s = 0; s < o.stories; s++) {
          const wy = groundH * 0.5 + s * upperStoryH + 0.45;
          if (wy > towerH - 0.9) continue;
          const band = new THREE.Mesh(new THREE.CylinderGeometry(1.59, 1.59, 0.92, 12), s === 0 ? cm.shopDark : (s % 2 === 1 ? cm.winGlassWarm : cm.winGlassDark));
          band.position.set(tx, wy, tz);
          root.add(band);
          if (lod === 0) {
            for (let m = 0; m < 8; m++) {
              const a = (m / 8) * Math.PI * 2;
              const mul = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.02, 0.11), cm.brickDarkSolid);
              mul.position.set(tx + Math.sin(a) * 1.59, wy, tz + Math.cos(a) * 1.59);
              mul.rotation.y = a;
              root.add(mul);
            }
          }
        }
        // Tall iconic copper-green conical spire + iron finial
        const spire = new THREE.Mesh(new THREE.ConeGeometry(1.78, 4.35, 12), cm.copperTeal);
        spire.position.set(tx, towerH + 2.18, tz);
        spire.castShadow = true;
        root.add(spire);
        const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.15, 6), cm.ironDark);
        finial.position.set(tx, towerH + 4.75, tz);
        root.add(finial);
      } else if (o.cornerStyle === 'turret') {
        const tx = 0;
        const tz = (pC1.z + pC2.z) * 0.5 + 0.22;
        const turH = (H - groundH) + 0.85;
        const turY = groundH + turH * 0.5;
        // Stone corbel cone supporting turret above ground floor
        const corbel = new THREE.Mesh(new THREE.ConeGeometry(1.18, 1.05, 8), cm.stoneTrim);
        corbel.rotation.x = Math.PI;
        corbel.position.set(tx, groundH - 0.35, tz);
        root.add(corbel);
        // Octagonal turret drum
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.20, turH, 8), cm.wallPlaster);
        drum.position.set(tx, turY, tz);
        root.add(drum);
        // Glazed wrap-around turret window band + mullions
        const tGlass = new THREE.Mesh(new THREE.CylinderGeometry(1.29, 1.29, 1.25, 8), cm.winGlassDark);
        tGlass.position.set(tx, H - 0.85, tz);
        root.add(tGlass);
        if (lod === 0) {
          for (let m = 0; m < 8; m++) {
            const a = (m / 8) * Math.PI * 2;
            const mul = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.32, 0.08), cm.stoneTrim);
            mul.position.set(tx + Math.sin(a) * 1.29, H - 0.85, tz + Math.cos(a) * 1.29);
            mul.rotation.y = a;
            root.add(mul);
          }
        }
        // Iconic teal-copper steep octagonal spire cap!
        const spire = new THREE.Mesh(new THREE.ConeGeometry(1.48, 3.25, 8), cm.copperTeal);
        spire.position.set(tx, groundH + turH + 1.62, tz);
        root.add(spire);
        const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 5), cm.ironDark);
        finial.position.set(tx, groundH + turH + 3.55, tz);
        root.add(finial);
      } else if (useChamfer) {
        // Centerpiece front-facing corner dormer above chamfered facade!
        const cMidZ = (pC1e.z + pC2e.z) * 0.5;
        const dz = cMidZ + (pRc.z - cMidZ) * 0.36;
        const dg = new THREE.Group();
        dg.position.set(0, H + roofH * 0.36, dz);
        dg.rotation.y = -Math.PI * 0.5; // local +X -> +Z (facing corner street!)
        dg.add(new THREE.Mesh(new THREE.BoxGeometry(1.16, 1.02, 1.04), cm.wallPlaster));
        const dw = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.60, 0.58), cm.winGlassWarm);
        dw.position.set(0.56, 0, 0);
        dg.add(dw);
        const dr = makeDormerRoof(1.30, 1.26, 0.64, roofMat);
        dr.position.set(0.04, 0.50, 0);
        dg.add(dr);
        root.add(dg);
      }

      // Twin brick chimneys on the two wings
      [[pR1, pRc], [pR2, pRc]].forEach((pair) => {
        const cx = pair[0].x * 0.55 + pair[1].x * 0.45;
        const cz = pair[0].z * 0.55 + pair[1].z * 0.45;
        const ch = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.50, 0.56), cm.brickRed);
        ch.position.set(cx, H + roofH * 0.78, cz);
        root.add(ch);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.12, 0.70), cm.stoneTrim);
        cap.position.set(cx, H + roofH * 0.78 + 0.78, cz);
        root.add(cap);
      });
    }


    // Archetype signature 3D accents (LOD0 & LOD1)
    if (lod <= 1 && (o.archetype === 'halftimber' || o.archetype === 'eyebrow_blue_timber')) {
      const pMat = o.archetype === 'eyebrow_blue_timber' ? cm.timberBlue : cm.timberOxblood;
      // Projecting 3D oxblood timber corner posts + jettied upper eaves beam
      [pE1, pC1, pC2, pE2].forEach((pt) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, H - groundH + 0.1, 0.22), pMat);
        post.position.set(pt.x, groundH + (H - groundH) * 0.5, pt.z);
        root.add(post);
      });
    }
    if (lod === 0 && o.archetype === 'pastel_curve') {
      // Iconic colorful waterfront outdoor café parasols along the gentle-bend sidewalk!
      const pCols = [cm.parasolYellow, cm.parasolCoral, cm.parasolTeal];
      const paraPts = [
        { x: (pE1.x + pC1.x) * 0.5 + n1.x * 1.55, z: (pE1.z + pC1.z) * 0.5 + n1.z * 1.55 },
        { x: (pC1.x + pC2.x) * 0.5, z: (pC1.z + pC2.z) * 0.5 + 1.65 },
        { x: (pC2.x + pE2.x) * 0.5 + n2.x * 1.55, z: (pC2.z + pE2.z) * 0.5 + n2.z * 1.55 },
      ];
      paraPts.forEach((pp, idx) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.05, 6), cm.ironDark);
        pole.position.set(pp.x, 1.02, pp.z);
        root.add(pole);
        const top = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.42, 8), pCols[idx % 3]);
        top.position.set(pp.x, 2.05, pp.z);
        root.add(top);
      });
    }

    // 4. Optional Street-Bend Reference Curb (continuous mitered/rounded street bend!)
    if (o.showStreetGuide) {
      const roadW = 4.2;
      const curbOff = 0.62;
      const extEnd = 1.4;
      // Compute outer curb & asphalt mitered corner points along both wings + smooth arc at corner
      const d1 = { x: pE1.x - pC1.x, z: pE1.z - pC1.z };
      const l1 = Math.hypot(d1.x, d1.z) || 1;
      const u1 = { x: d1.x / l1, z: d1.z / l1 };
      const d2 = { x: pE2.x - pC2.x, z: pE2.z - pC2.z };
      const l2 = Math.hypot(d2.x, d2.z) || 1;
      const u2 = { x: d2.x / l2, z: d2.z / l2 };

      function buildBandMesh(innerPts, outerPts, yBot, yTop, mat) {
        const pos = [];
        const addTri = (a, b, c) => {
          pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        };
        const n = innerPts.length;
        for (let i = 0; i < n - 1; i++) {
          const i0 = innerPts[i], i1 = innerPts[i + 1];
          const o0 = outerPts[i], o1 = outerPts[i + 1];
          addTri([i0.x, yTop, i0.z], [o0.x, yTop, o0.z], [o1.x, yTop, o1.z]);
          addTri([i0.x, yTop, i0.z], [o1.x, yTop, o1.z], [i1.x, yTop, i1.z]);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, mat);
        m.receiveShadow = true;
        return m;
      }

      // Inner street-edge polyline hugging building front: E1_ext -> pC1 -> pC2 -> E2_ext
      const e1Ext = { x: pE1.x + u1.x * extEnd, z: pE1.z + u1.z * extEnd };
      const e2Ext = { x: pE2.x + u2.x * extEnd, z: pE2.z + u2.z * extEnd };
      const nMid = { x: n1.x + n2.x, z: n1.z + n2.z };
      const nmL = Math.hypot(nMid.x, nMid.z) || 1;
      nMid.x /= nmL; nMid.z /= nmL;

      const buildOffsetPoly = (dist) => {
        const pts = [];
        pts.push({ x: e1Ext.x + n1.x * dist, z: e1Ext.z + n1.z * dist });
        pts.push({ x: pC1.x + n1.x * dist, z: pC1.z + n1.z * dist });
        // Smooth 5-step arc around corner from n1 to n2
        const a1 = Math.atan2(n1.z, n1.x);
        const a2 = Math.atan2(n2.z, n2.x);
        let da = a2 - a1;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        const cMid = { x: (pC1.x + pC2.x) * 0.5, z: (pC1.z + pC2.z) * 0.5 };
        for (let k = 1; k <= 4; k++) {
          const t = k / 5;
          const ang = a1 + da * t;
          pts.push({ x: cMid.x + Math.cos(ang) * dist, z: cMid.z + Math.sin(ang) * dist });
        }
        pts.push({ x: pC2.x + n2.x * dist, z: pC2.z + n2.z * dist });
        pts.push({ x: e2Ext.x + n2.x * dist, z: e2Ext.z + n2.z * dist });
        return pts;
      };

      const inner0 = buildOffsetPoly(0.0);
      const curbOut = buildOffsetPoly(curbOff);
      const roadOut = buildOffsetPoly(curbOff + roadW);
      root.add(buildBandMesh(inner0, curbOut, 0.0, 0.055, cm.guideCurb));
      root.add(buildBandMesh(curbOut, roadOut, 0.0, 0.025, cm.guideAsphalt));
    }

    root.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(root, {
      id: 'corner_building_arbitrary',
      name: `任意角度欧陆转角建筑 (${angleDeg}°)` ,
      category: 'residential',
      detail: o.detail,
    });
  }



  // ==========================================================================
  // V2.0 Interlocking Asymmetric Cross-Wing Building (高低错落主副双翼穿插合体建筑)
  // Matches the exact Cities: Skylines European old-town interlocking buildings:
  //  - Taller Main Wing (Jerkinhead/Gable) + Lower/Narrower Cross-Wing
  //  - Cross-wing roof cleanly tucks into the main wing's roof slope at ANY angle (45°~158°)
  //  - Two variants: 'courtyard' (图1内院白墙交叉双翼屋) & 'street' (图2临街高低穿插山墙屋)
  // ==========================================================================
  function buildStraightWing(parent, cm, opts) {
    const {
      length, depth, H, roofH, stories, wallMat, gableMat, roofMat,
      jerkinhead, dormerStyle, dormerCount, dormerMat, lod, rand,
      hasShopfront, showSideA, showSideB, showEndGable, wingTag,
    } = opts;

    const g = new THREE.Group();
    parent.add(g);

    const hl = length * 0.5, hd = depth * 0.5;
    // 1. Main Wall Box (solid prism)
    const wallBox = new THREE.Mesh(new THREE.BoxGeometry(length, H, depth), wallMat);
    wallBox.position.set(0, H * 0.5, 0);
    wallBox.castShadow = true;
    wallBox.receiveShadow = true;
    g.add(wallBox);

    // 2. Watertight Pitched or Jerkinhead Roof (along X axis: -hl to +hl)
    const eO = 0.24;
    const rV = [], rU = [];
    const uvS = 0.24;
    const slopeL = Math.hypot(hd + eO, roofH);

    if (jerkinhead) {
      const clip = Math.min(1.45, length * 0.18);
      const jH = H + roofH * 0.56;
      const jz = (hd + eO) * 0.44;
      const xL = -hl - eO, xR = hl + eO;
      const rxL = -hl + clip, rxR = hl - clip;
      // Front (+Z) & Back (-Z) main slopes
      pushQuadOutward(rV, rU, [xL, H, hd + eO], [xR, H, hd + eO], [rxR, H + roofH, 0], [rxL, H + roofH, 0],
        [0,0],[length*uvS,0],[length*uvS,slopeL*uvS],[0,slopeL*uvS], [0, 1, 1]);
      pushTriOutward(rV, rU, [xL, H, hd + eO], [rxL, H + roofH, 0], [xL + clip * 0.56, jH, jz], [0,0],[0.5,1],[0,0.5], [0,1,1]);
      pushTriOutward(rV, rU, [xR, H, hd + eO], [xR - clip * 0.56, jH, jz], [rxR, H + roofH, 0], [0,0],[0,0.5],[0.5,1], [0,1,1]);

      pushQuadOutward(rV, rU, [xR, H, -hd - eO], [xL, H, -hd - eO], [rxL, H + roofH, 0], [rxR, H + roofH, 0],
        [0,0],[length*uvS,0],[length*uvS,slopeL*uvS],[0,slopeL*uvS], [0, 1, -1]);
      pushTriOutward(rV, rU, [xL, H, -hd - eO], [xL + clip * 0.56, jH, -jz], [rxL, H + roofH, 0], [0,0],[0,0.5],[0.5,1], [0,1,-1]);
      pushTriOutward(rV, rU, [xR, H, -hd - eO], [rxR, H + roofH, 0], [xR - clip * 0.56, jH, -jz], [0,0],[0.5,1],[0,0.5], [0,1,-1]);

      // Clipped-gable hip triangles at both ends
      pushTriOutward(rV, rU, [xL + clip * 0.56, jH, -jz], [xL + clip * 0.56, jH, jz], [rxL, H + roofH, 0], [0,0],[1,0],[0.5,0.6], [-1, 0.8, 0]);
      pushTriOutward(rV, rU, [xR - clip * 0.56, jH, jz], [xR - clip * 0.56, jH, -jz], [rxR, H + roofH, 0], [0,0],[1,0],[0.5,0.6], [1, 0.8, 0]);

      // Lower gable trapezoids
      const gV = [], gU = [];
      const jwZ = hd * 0.44;
      pushQuadOutward(gV, gU, [-hl, H, -hd], [-hl, H, hd], [-hl + clip * 0.56, jH, jwZ], [-hl + clip * 0.56, jH, -jwZ], [0,0],[1,0],[0.78,0.6],[0.22,0.6], [-1,0,0]);
      pushQuadOutward(gV, gU, [hl, H, hd], [hl, H, -hd], [hl - clip * 0.56, jH, -jwZ], [hl - clip * 0.56, jH, jwZ], [0,0],[1,0],[0.78,0.6],[0.22,0.6], [1,0,0]);
      const gGeo = new THREE.BufferGeometry();
      gGeo.setAttribute('position', new THREE.Float32BufferAttribute(gV, 3));
      gGeo.setAttribute('uv', new THREE.Float32BufferAttribute(gU, 2));
      gGeo.computeVertexNormals();
      g.add(new THREE.Mesh(gGeo, gableMat));

      addBeam3D(g, [rxL, H + roofH + 0.04, 0], [rxR, H + roofH + 0.04, 0], 0.16, cm.timberDark);
    } else {
      pushQuadOutward(rV, rU, [-hl - eO, H, hd + eO], [hl + eO, H, hd + eO], [hl + eO, H + roofH, 0], [-hl - eO, H + roofH, 0],
        [0,0],[length*uvS,0],[length*uvS,slopeL*uvS],[0,slopeL*uvS], [0, 1, 1]);
      pushQuadOutward(rV, rU, [hl + eO, H, -hd - eO], [-hl - eO, H, -hd - eO], [-hl - eO, H + roofH, 0], [hl + eO, H + roofH, 0],
        [0,0],[length*uvS,0],[length*uvS,slopeL*uvS],[0,slopeL*uvS], [0, 1, -1]);

      const gV = [], gU = [];
      pushTriOutward(gV, gU, [-hl, H, -hd], [-hl, H, hd], [-hl, H + roofH, 0], [0,0],[1,0],[0.5,0.6], [-1, 0, 0]);
      pushTriOutward(gV, gU, [hl, H, hd], [hl, H, -hd], [hl, H + roofH, 0], [0,0],[1,0],[0.5,0.6], [1, 0, 0]);
      const gGeo = new THREE.BufferGeometry();
      gGeo.setAttribute('position', new THREE.Float32BufferAttribute(gV, 3));
      gGeo.setAttribute('uv', new THREE.Float32BufferAttribute(gU, 2));
      gGeo.computeVertexNormals();
      g.add(new THREE.Mesh(gGeo, gableMat));

      addBeam3D(g, [-hl - eO, H + roofH + 0.04, 0], [hl + eO, H + roofH + 0.04, 0], 0.16, cm.timberDark);
    }

    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.Float32BufferAttribute(rV, 3));
    rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rU, 2));
    rGeo.computeVertexNormals();
    const rMesh = new THREE.Mesh(rGeo, roofMat);
    rMesh.castShadow = true;
    rMesh.receiveShadow = true;
    g.add(rMesh);

    // Keep 100% of shopfronts, windows, doors, awnings & roof dormers across LOD0/LOD1/LOD2!

    // 3. Windows, plinths & dormers along Front (+Z) and Back (-Z) facades
    const groundH = 2.35;
    const upperStories = Math.max(1, stories - 1);
    const upperH = (H - groundH) / upperStories;

    const addFacadeDetails = (zSign) => {
      const f = new THREE.Group();
      f.position.set(0, 0, zSign * hd);
      if (zSign < 0) f.rotation.y = Math.PI;
      g.add(f);

      if (lod <= 1) {
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(length + 0.04, 0.36, 0.12), cm.stonePlinth);
        plinth.position.set(0, 0.18, 0.03);
        f.add(plinth);
        const cornice = new THREE.Mesh(new THREE.BoxGeometry(length + 0.08, 0.14, 0.20), cm.stoneTrim);
        cornice.position.set(0, H - 0.04, 0.05);
        f.add(cornice);
      }

      if (hasShopfront) {
        const sCount = length > 8.5 ? 2 : 1;
        for (let si = 0; si < sCount; si++) {
          const sx = sCount === 1 ? 0 : (si === 0 ? -length * 0.24 : length * 0.24);
          const sw = 1.9;
          const sgGeo = lod === 2 ? new THREE.PlaneGeometry(sw, groundH * 0.56) : new THREE.BoxGeometry(sw, groundH * 0.56, 0.14);
          const sg = new THREE.Mesh(sgGeo, cm.shopDark);
          sg.position.set(sx, groundH * 0.42, lod === 2 ? 0.06 : 0.03);
          sg.userData.lodPart = 'door';
          f.add(sg);
          const awn = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.2, 0.08, 0.72), cm.awningRed);
          awn.position.set(sx, groundH - 0.18, 0.32);
          awn.rotation.x = 0.34;
          awn.userData.lodPart = 'awning';
          f.add(awn);
        }
      }

      {
        const bays = Math.max(2, Math.min(5, Math.round((length - 1.2) / 2.0)));
        for (let s = 0; s < stories; s++) {
          if (s === 0 && hasShopfront) continue;
          const wy = s === 0 ? (groundH * 0.50) : (groundH + (s - 1) * upperH + upperH * 0.52);
          for (let b = 0; b < bays; b++) {
            const wx = -length * 0.38 + (b / Math.max(1, bays - 1)) * (length * 0.76);
            const glassMat = rand() < 0.25 ? cm.winGlassWarm : cm.winGlassDark;
            if (lod === 0) {
              const wf = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.94, 0.09), cm.winFrameLight);
              wf.position.set(wx, wy, 0.03);
              f.add(wf);
            }
            const wpGeo = lod === 2 ? new THREE.PlaneGeometry(0.66, 0.84) : new THREE.BoxGeometry(0.62, 0.80, 0.11);
            const wp = new THREE.Mesh(wpGeo, glassMat);
            wp.position.set(wx, wy, lod === 2 ? 0.06 : 0.04);
            wp.userData.lodPart = 'window';
            f.add(wp);
          }
        }
      }

      // Shed Dormers along this roof slope (+Z in local f)
      if (dormerCount > 0) {
        for (let di = 0; di < dormerCount; di++) {
          const dx = dormerCount === 1 ? 0 : (-length * 0.26 + (di / (dormerCount - 1)) * (length * 0.52));
          if (dormerStyle === 'long_shed') {
            // Iconic long flat-topped wood/tan shed dormers from Image 1 & 2!
            const dBody = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.72, 1.55), gableMat);
            dBody.position.set(dx, H + roofH * 0.44, -hd * 0.36);
            dBody.userData.lodPart = 'dormer';
            f.add(dBody);
            const dLidGeo = lod === 2 ? new THREE.PlaneGeometry(1.30, 1.75) : new THREE.BoxGeometry(1.30, 0.12, 1.75);
            const dLid = new THREE.Mesh(dLidGeo, dormerMat || cm.dormerTan);
            dLid.position.set(dx, H + roofH * 0.44 + (lod === 2 ? 0.39 : 0.34), -hd * 0.36);
            dLid.rotation.x = lod === 2 ? (-Math.PI * 0.5 + 0.24) : 0.24;
            f.add(dLid);
            const dWinGeo = lod === 2 ? new THREE.PlaneGeometry(0.84, 0.42) : new THREE.BoxGeometry(0.84, 0.42, 0.10);
            const dWin = new THREE.Mesh(dWinGeo, cm.winGlassDark);
            dWin.position.set(dx, H + roofH * 0.44 - 0.02, -hd * 0.36 + (lod === 2 ? 0.80 : 0.76));
            dWin.userData.lodPart = 'window';
            f.add(dWin);
          } else {
            // Tight row of classic shed dormers from Image 1 & 2!
            const dBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.76, 1.12), gableMat);
            dBody.position.set(dx, H + roofH * 0.36, -hd * 0.24);
            dBody.userData.lodPart = 'dormer';
            f.add(dBody);
            const dLidGeo = lod === 2 ? new THREE.PlaneGeometry(1.08, 1.26) : new THREE.BoxGeometry(1.08, 0.11, 1.26);
            const dLid = new THREE.Mesh(dLidGeo, roofMat);
            dLid.position.set(dx, H + roofH * 0.36 + (lod === 2 ? 0.40 : 0.36), -hd * 0.24);
            dLid.rotation.x = lod === 2 ? (-Math.PI * 0.5 + 0.22) : 0.22;
            f.add(dLid);
            const dWinGeo = lod === 2 ? new THREE.PlaneGeometry(0.62, 0.46) : new THREE.BoxGeometry(0.62, 0.46, 0.10);
            const dWin = new THREE.Mesh(dWinGeo, rand() < 0.3 ? cm.winGlassWarm : cm.winGlassDark);
            dWin.position.set(dx, H + roofH * 0.36, -hd * 0.24 + (lod === 2 ? 0.58 : 0.54));
            dWin.userData.lodPart = 'window';
            f.add(dWin);
          }
        }
      }
    };

    if (showSideA) addFacadeDetails(1);
    if (showSideB) addFacadeDetails(-1);

    // 4. End Gable Windows (at +hl end wall facing street/courtyard!)
    if (showEndGable) {
      for (let s = 0; s < stories; s++) {
        const wy = s === 0 ? 1.35 : (groundH + (s - 1) * upperH + upperH * 0.52);
        [-hd * 0.42, hd * 0.42].forEach((wz) => {
          const wpGeo = lod === 2 ? new THREE.PlaneGeometry(0.60, 0.78) : new THREE.BoxGeometry(0.10, 0.78, 0.60);
          const wp = new THREE.Mesh(wpGeo, rand() < 0.25 ? cm.winGlassWarm : cm.winGlassDark);
          if (lod === 2) {
            wp.rotation.y = Math.PI * 0.5;
            wp.position.set(hl + 0.05, wy, wz);
          } else {
            wp.position.set(hl + 0.02, wy, wz);
          }
          wp.userData.lodPart = 'window';
          g.add(wp);
        });
      }
      // Attic gable window (100% preserved across LOD0/LOD1/LOD2!)
      const awGeo = lod === 2 ? new THREE.PlaneGeometry(0.54, 0.62) : new THREE.BoxGeometry(0.10, 0.62, 0.54);
      const aw = new THREE.Mesh(awGeo, cm.winGlassDark);
      if (lod === 2) {
        aw.rotation.y = Math.PI * 0.5;
        aw.position.set(hl + 0.05, H + roofH * 0.34, 0);
      } else {
        aw.position.set(hl + 0.02, H + roofH * 0.34, 0);
      }
      aw.userData.lodPart = 'window';
      g.add(aw);
    }

    return g;
  }

  function createInterlockingWingBuilding(mats, opts) {
    const o = Object.assign({
      angleDeg: 90,          // Angle between Main Wing & Cross-Wing (45° ~ 158°)
      variant: 'courtyard',  // 'courtyard' (图1内院白墙交叉双翼) | 'street' (图2临街高低穿插山墙)
      roofStyle: null,       // Optional override ('orange' | 'orange_warm' | 'orange_soft')
      detail: 'high',
      seed: 2001,
      showStreetGuide: true,
      scale: 1.0,
    }, opts || {});

    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);
    const cm = getCornerMats(mats);
    const rand = window.MedievalAssets.mulberry32(o.seed);
    const root = new THREE.Group();

    const angleDeg = Math.max(45, Math.min(158, Number(o.angleDeg) || 90));
    const rad = (angleDeg * Math.PI) / 180;

    const isCourtyard = o.variant === 'courtyard';
    const mainWallMat = isCourtyard ? cm.wallPureWhite : cm.wallPaleYellow;
    const crossWallMat = isCourtyard ? cm.wallPureWhite : cm.wallCream;
    const roofMat = o.roofStyle === 'orange' ? cm.roofOrange
      : (o.roofStyle === 'orange_warm' ? cm.roofOrangeWarm
        : (o.roofStyle === 'orange_soft' ? cm.roofOrangeSoft
          : (isCourtyard ? cm.roofBurgundy : cm.roofTerracotta)));

    // 1. Main Taller Wing (runs along X-axis at z = -2.2)
    const mainL = isCourtyard ? 12.6 : 13.4;
    const mainD = isCourtyard ? 5.2 : 5.4;
    const mainH = isCourtyard ? 6.6 : 7.0;
    const mainRoofH = isCourtyard ? 3.3 : 3.5;

    const mainWing = buildStraightWing(root, cm, {
      length: mainL,
      depth: mainD,
      H: mainH,
      roofH: mainRoofH,
      stories: 3,
      wallMat: mainWallMat,
      gableMat: mainWallMat,
      roofMat,
      jerkinhead: true,
      dormerStyle: 'long_shed',
      dormerCount: 2,
      dormerMat: cm.dormerTan,
      lod,
      rand,
      hasShopfront: !isCourtyard,
      showSideA: true,
      showSideB: true,
      showEndGable: true,
    });
    mainWing.position.set(0, 0, -2.4);

    // 2. Lower Cross-Wing protruding at arbitrary angle `angleDeg` from Main Wing!
    // Main wing direction is +X (0°). Cross-wing rotates by -rad in Y so it projects toward +Z!
    const crossL = isCourtyard ? 7.8 : 7.4;
    const crossD = isCourtyard ? 4.4 : 4.2;
    const crossH = isCourtyard ? 5.2 : 5.6;
    const crossRoofH = isCourtyard ? 2.55 : 2.75;

    const crossPivot = new THREE.Group();
    crossPivot.position.set(isCourtyard ? -1.4 : -0.6, 0, -2.4);
    crossPivot.rotation.y = -rad; // +X local now points at angleDeg toward +Z courtyard/street!
    root.add(crossPivot);

    const crossWing = buildStraightWing(crossPivot, cm, {
      length: crossL,
      depth: crossD,
      H: crossH,
      roofH: crossRoofH,
      stories: 2,
      wallMat: crossWallMat,
      gableMat: crossWallMat,
      roofMat,
      jerkinhead: !isCourtyard, // 图1白墙端头为尖山墙，图2临街端头为半歇山切角
      dormerStyle: 'tight_shed',
      dormerCount: 3,
      dormerMat: roofMat,
      lod,
      rand,
      hasShopfront: !isCourtyard,
      showSideA: true,
      showSideB: true,
      showEndGable: true,
    });
    // Shift crossWing so its inner end (x = -crossL/2) embeds cleanly inside Main Wing core (x=0),
    // and its outer end extends out to x = crossL - 1.2!
    crossWing.position.set(crossL * 0.5 - 1.0, 0, 0);

    // 3. Tall White Chimney right at the Main/Cross-Wing roof valley junction (signature detail in 图1 & 图2!)
    {
      const ch = new THREE.Mesh(new THREE.BoxGeometry(0.54, 2.25, 0.54), cm.whiteChimney);
      ch.userData.lodPart = 'chimney';
      ch.position.set((isCourtyard ? -1.4 : -0.6) + Math.cos(rad) * 2.2, crossH + crossRoofH + 0.65, -2.4 + Math.sin(rad) * 2.2);
      ch.castShadow = true;
      root.add(ch);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.68), cm.stoneTrim);
      cap.position.set(ch.position.x, ch.position.y + 1.15, ch.position.z);
      root.add(cap);
    }

    // 4. Cozy Cobblestone Courtyard / Street Reference Guide
    if (o.showStreetGuide) {
      if (isCourtyard) {
        const yard = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.04, 7.6), cm.cobbleYard);
        yard.position.set(1.2, 0.02, 2.4);
        yard.receiveShadow = true;
        root.add(yard);
      } else {
        const road = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.04, 4.4), cm.guideAsphalt);
        road.position.set(0.4, 0.02, 6.2);
        road.receiveShadow = true;
        root.add(road);
        const curb = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.07, 0.7), cm.guideCurb);
        curb.position.set(0.4, 0.035, 3.8);
        root.add(curb);
      }
    }

    root.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(root, {
      id: isCourtyard ? 'corner_cross_wing_courtyard' : 'corner_cross_wing_street',
      name: isCourtyard ? '高低错落·内院双翼穿插屋' : '高低错落·临街山墙穿插楼',
      category: 'corner',
      detail: o.detail,
    });
  }

  window.MedievalAssets.createInterlockingWingBuilding = createInterlockingWingBuilding;

  window.MedievalAssets.createCrossWingCourtyardBuilding = (mats, opts) => createInterlockingWingBuilding(mats, Object.assign({
    variant: 'courtyard', angleDeg: 90, seed: 2001,
  }, opts || {}));

  window.MedievalAssets.createCrossWingStreetBuilding = (mats, opts) => createInterlockingWingBuilding(mats, Object.assign({
    variant: 'street', angleDeg: 75, seed: 2002,
  }, opts || {}));

  window.MedievalAssets.createCornerBuilding = createCornerBuilding;

  window.MedievalAssets.createCornerMansardBuilding = (mats, opts) => createCornerBuilding(mats, Object.assign({
    archetype: 'mansard', cornerStyle: 'chamfer', roofStyle: 'burgundy',
    angleDeg: 100, wingA: 9.2, wingB: 9.2, depth: 5.2, stories: 3, seed: 1801,
  }, opts || {}));

  window.MedievalAssets.createCornerRedbrickFlatiron = (mats, opts) => createCornerBuilding(mats, Object.assign({
    archetype: 'redbrick_flatiron', cornerStyle: 'chamfer', roofStyle: 'slate',
    angleDeg: 60, wingA: 9.6, wingB: 9.6, depth: 4.8, stories: 4, seed: 1802,
  }, opts || {}));

  window.MedievalAssets.createCornerHalfTimberBuilding = (mats, opts) => createCornerBuilding(mats, Object.assign({
    archetype: 'halftimber', cornerStyle: 'chamfer', roofStyle: 'orange',
    angleDeg: 90, wingA: 8.6, wingB: 8.6, depth: 5.0, stories: 3, seed: 1803,
  }, opts || {}));

  window.MedievalAssets.createCornerLongCourtyardBuilding = (mats, opts) => createCornerBuilding(mats, Object.assign({
    archetype: 'long_courtyard', cornerStyle: 'chamfer', roofStyle: 'burgundy',
    angleDeg: 90, wingA: 11.4, wingB: 11.4, depth: 5.2, stories: 3, seed: 1804,
  }, opts || {}));

  window.MedievalAssets.createCornerCompactWedgeBuilding = (mats, opts) => createCornerBuilding(mats, Object.assign({
    archetype: 'compact_wedge', cornerStyle: 'chamfer', roofStyle: 'terracotta',
    angleDeg: 65, wingA: 6.2, wingB: 6.2, depth: 4.4, stories: 2, seed: 1805,
  }, opts || {}));

  window.MedievalAssets.createCornerPastelCurveBuilding = (mats, opts) => createCornerBuilding(mats, Object.assign({
    archetype: 'pastel_curve', cornerStyle: 'chamfer', roofStyle: 'burgundy',
    angleDeg: 138, wingA: 9.0, wingB: 9.0, depth: 4.8, stories: 3, seed: 1806,
  }, opts || {}));

  window.MedievalAssets.createCornerLowFlatTopBuilding = (mats, opts) => createCornerBuilding(mats, Object.assign({
    archetype: 'low_flattop', cornerStyle: 'chamfer', roofStyle: 'burgundy',
    angleDeg: 95, wingA: 7.4, wingB: 7.4, depth: 5.4, stories: 2, seed: 1901,
  }, opts || {}));

  window.MedievalAssets.createCornerDeepHipBuilding = (mats, opts) => createCornerBuilding(mats, Object.assign({
    archetype: 'deep_hip_courtyard', cornerStyle: 'sharp', roofStyle: 'terracotta',
    angleDeg: 90, wingA: 9.4, wingB: 9.4, depth: 7.2, stories: 3, seed: 1902,
  }, opts || {}));

  window.MedievalAssets.createCornerJerkinheadShedBuilding = (mats, opts) => createCornerBuilding(mats, Object.assign({
    archetype: 'jerkinhead_shed', cornerStyle: 'chamfer', roofStyle: 'burgundy',
    angleDeg: 90, wingA: 9.2, wingB: 9.2, depth: 5.2, stories: 3, seed: 1903,
  }, opts || {}));

  window.MedievalAssets.createCornerEyebrowBlueTimberBuilding = (mats, opts) => createCornerBuilding(mats, Object.assign({
    archetype: 'eyebrow_blue_timber', cornerStyle: 'chamfer', roofStyle: 'terracotta',
    angleDeg: 105, wingA: 9.6, wingB: 9.6, depth: 5.6, stories: 3, seed: 1904,
  }, opts || {}));
})();
