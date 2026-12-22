// ============================================================================
// js/barcelona_medieval_builder.js (V1.4.1)
// Scene 3: Organic Winding Modern-Medieval Town (曲折现代街道的中世纪小镇)
// Combines:
//  - Watabou/Candlebark-style non-orthogonal winding medieval street network
//    (zero rectangular grid; miter-trimmed non-overlapping modern asphalt &
//     limestone-sidewalk road mesh via createModernRoadNetwork)
//  - European half-timbered & pastel-stucco townhouses packed shoulder-to-shoulder
//    strictly tangent along both sides of every winding street, enclosing organic
//    green inner courtyards
//  - Grand White Gothic Cathedral in a blossom-tree park, Red-Brick Gothic Church,
//    Civic Monument Square (checkerboard + white obelisk with teal dome + fountain),
//    5-way Star Roundabout with compass mosaic, and Curving Turquoise Canal with bridges
//  - Animated modern city buses, red trams & cars following curved winding routes
// ============================================================================

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  function seededRand(seed) {
    return window.MedievalAssets.mulberry32(seed || 2026);
  }

  function distToSegment(px, pz, ax, az, bx, bz) {
    const abx = bx - ax, abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
    return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
  }

  let _bMats = null;
  function getBarcelonaMaterials(mats) {
    if (_bMats) return _bMats;

    // Warm burgundy-terracotta checkerboard plaza texture
    function makePlazaCheckTex() {
      const sz = 512;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#c4a68e';
      ctx.fillRect(0, 0, sz, sz);
      const n = 8, cell = sz / n;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#b79782' : '#c9b29d';
          ctx.fillRect(x * cell + 2, y * cell + 2, cell - 4, cell - 4);
        }
      }
      ctx.strokeStyle = 'rgba(92,78,68,0.35)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= n; i++) {
        ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, sz); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(sz, i * cell); ctx.stroke();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(4, 4);
      return tex;
    }

    // Star roundabout compass mosaic texture
    function makeCompassTex() {
      const sz = 512;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d');
      const cx = sz * 0.5, cy = sz * 0.5;
      ctx.fillStyle = '#dfd8cc';
      ctx.fillRect(0, 0, sz, sz);
      ctx.fillStyle = '#c8c0b2';
      ctx.beginPath(); ctx.arc(cx, cy, sz * 0.46, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8e2d8';
      ctx.beginPath(); ctx.arc(cx, cy, sz * 0.38, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.fillStyle = i % 2 === 0 ? '#4e545c' : '#8a7f72';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a - 0.16) * sz * 0.14, cy + Math.sin(a - 0.16) * sz * 0.14);
        ctx.lineTo(cx + Math.cos(a) * sz * 0.35, cy + Math.sin(a) * sz * 0.35);
        ctx.lineTo(cx + Math.cos(a + 0.16) * sz * 0.14, cy + Math.sin(a + 0.16) * sz * 0.14);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#f2ede4';
      ctx.beginPath(); ctx.arc(cx, cy, sz * 0.08, 0, Math.PI * 2); ctx.fill();
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      return tex;
    }

    // European multi-story facade texture (windows + half-timber / stucco trim)
    function makeFacadeTex(wallHex, timberHex, seed) {
      const sz = 256;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d');
      const rand = seededRand(seed);
      ctx.fillStyle = wallHex;
      ctx.fillRect(0, 0, sz, sz);

      // Ground floor stone arcade / shopfront plinth
      ctx.fillStyle = '#b4aca0';
      ctx.fillRect(0, sz * 0.76, sz, sz * 0.24);
      ctx.fillStyle = '#4e463f';
      for (let col = 0; col < 4; col++) {
        ctx.fillRect(col * 64 + 14, sz * 0.80, 36, sz * 0.20);
      }

      // Half-timber horizontal & vertical beams
      ctx.fillStyle = timberHex;
      ctx.fillRect(0, sz * 0.25, sz, 5);
      ctx.fillRect(0, sz * 0.50, sz, 5);
      ctx.fillRect(0, sz * 0.75, sz, 6);
      for (let col = 0; col <= 4; col++) {
        ctx.fillRect(col * 64 - 2, 0, 4, sz * 0.76);
      }

      // 3 upper stories × 4 window bays
      for (let row = 0; row < 3; row++) {
        const wy = row * 64 + 14;
        for (let col = 0; col < 4; col++) {
          const wx = col * 64 + 18;
          ctx.fillStyle = timberHex;
          ctx.fillRect(wx - 3, wy - 3, 34, 40);
          ctx.fillStyle = rand() > 0.28 ? '#3d4a58' : '#f4d58d';
          ctx.fillRect(wx, wy, 28, 34);
          ctx.fillStyle = '#e8e2d6';
          ctx.fillRect(wx + 13, wy, 2, 34);
          ctx.fillRect(wx, wy + 15, 28, 2);
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    }

    // Helper: Three.js r149 does NOT auto-convert MeshStandardMaterial hex colors from sRGB to Linear.
    // Always call convertSRGBToLinear() so solid colors match sRGB-encoded CanvasTextures without double-gamma washout!
    function srgbColor(hex) {
      return new THREE.Color(hex).convertSRGBToLinear();
    }
    function srgbMat(hex, extra) {
      return new THREE.MeshStandardMaterial(Object.assign({ color: srgbColor(hex) }, extra || {}));
    }

    // Rich European burgundy scalloped-tile roof reusing V1.2/V1.3 roofTerracotta tile albedo + bumpMap
    const roofBurgundyMat = mats.roofTerracotta ? mats.roofTerracotta.clone() : srgbMat(0x7c2e24, { roughness: 0.80 });
    if (mats.roofTerracotta) {
      roofBurgundyMat.color = srgbColor(0xb86458);
      roofBurgundyMat.roughness = 0.80;
    }

    _bMats = {
      whiteLimestone: srgbMat(0xe8e2d6, { roughness: 0.84, metalness: 0.02 }),
      whiteTrim:      srgbMat(0xd0c8ba, { roughness: 0.86, metalness: 0.02 }),
      cathedralRoof:  srgbMat(0x5c6974, { roughness: 0.78, metalness: 0.08 }),
      redBrick:       srgbMat(0x964032, { roughness: 0.88, metalness: 0.02 }),
      redBrickDark:   srgbMat(0x6e2b22, { roughness: 0.90, metalness: 0.02 }),
      darkSlate:      srgbMat(0x38404a, { roughness: 0.82, metalness: 0.06 }),
      // Reuse calibrated V1.2/V1.3 scalloped-tile bump-mapped roof materials!
      roofBurgundy:   roofBurgundyMat,
      roofTerracotta: mats.roofTerracotta || srgbMat(0xb84c2e, { roughness: 0.78, metalness: 0.03 }),
      roofSienna:     mats.roofOrange     || srgbMat(0xd66430, { roughness: 0.76, metalness: 0.03 }),
      roofOrange1:    mats.roofOrange     || srgbMat(0xd86630, { roughness: 0.76, metalness: 0.03 }),
      roofOrange2:    (function () { const m = (mats.roofOrange || srgbMat(0xe87d43)).clone(); m.color = srgbColor(mats.roofOrange ? 0xfff2dc : 0xe87d43); m.roughness = 0.78; return m; })(),
      roofOrange3:    (function () { const m = (mats.roofOrange || srgbMat(0xd66430)).clone(); m.color = srgbColor(mats.roofOrange ? 0xf4dab8 : 0xd66430); m.roughness = 0.78; return m; })(),
      roofCharcoal:   mats.roofSlate      || srgbMat(0x4b5562, { roughness: 0.80, metalness: 0.05 }),
      facades: [
        new THREE.MeshStandardMaterial({ map: makeFacadeTex('#f0ebe0', '#4d3b2c', 11), roughness: 0.88 }),
        new THREE.MeshStandardMaterial({ map: makeFacadeTex('#e8d8be', '#564130', 22), roughness: 0.88 }),
        new THREE.MeshStandardMaterial({ map: makeFacadeTex('#dce2d6', '#464d42', 33), roughness: 0.88 }),
        new THREE.MeshStandardMaterial({ map: makeFacadeTex('#d4dde6', '#3d4752', 44), roughness: 0.88 }),
        new THREE.MeshStandardMaterial({ map: makeFacadeTex('#e6d2c8', '#523b34', 55), roughness: 0.88 }),
      ],
      plazaCheck:     new THREE.MeshStandardMaterial({ map: makePlazaCheckTex(), roughness: 0.88 }),
      compassMosaic:  new THREE.MeshStandardMaterial({ map: makeCompassTex(), roughness: 0.88 }),
      asphaltStone:   srgbMat(0x64666a, { roughness: 0.90 }),
      sidewalkStone:  srgbMat(0xc8c2b6, { roughness: 0.90 }),
      canalWater:     srgbMat(0x1e747a, { roughness: 0.18, metalness: 0.16 }),
      domeTeal:       srgbMat(0x2a948a, { roughness: 0.36, metalness: 0.25 }),
      blossomPink:    srgbMat(0xe8a4b6, { roughness: 0.86 }),
      parkGreen:      srgbMat(0x4a7d38, { roughness: 0.92 }),
      darkCypress:    srgbMat(0x265230, { roughness: 0.88 }),
      roseGlass:      srgbMat(0x364a68, { roughness: 0.35, metalness: 0.20 }),
      busWhite:       srgbMat(0xf2efe8, { roughness: 0.42, metalness: 0.10 }),
      tramRed:        srgbMat(0xc43c2c, { roughness: 0.45, metalness: 0.12 }),
      carColors: [
        srgbMat(0xd8a22e, { roughness: 0.40, metalness: 0.15 }),
        srgbMat(0x366aa0, { roughness: 0.40, metalness: 0.15 }),
        srgbMat(0xe4e0d8, { roughness: 0.40, metalness: 0.15 }),
        srgbMat(0x4e5864, { roughness: 0.40, metalness: 0.15 }),
      ],
      // V1.5.2 In-place refinement materials for V1.4.3 modern-medieval townhouses
      plinthStone:   srgbMat(0xaba396, { roughness: 0.90 }),
      timberTrim:    srgbMat(0x4a3626, { roughness: 0.88 }),
      winGlassDark:  srgbMat(0x2f3c4c, { roughness: 0.30, metalness: 0.22 }),
      winGlassWarm:  srgbMat(0xebc678, { roughness: 0.42, metalness: 0.05 }),
      winFrameLight: srgbMat(0xede7dc, { roughness: 0.84 }),
      shopRecess:    srgbMat(0x302c2a, { roughness: 0.65 }),
      ironRailing:   srgbMat(0x282d33, { roughness: 0.52, metalness: 0.45 }),
      shutterColors: [
        srgbMat(0x3f624b, { roughness: 0.84 }),
        srgbMat(0x445e78, { roughness: 0.84 }),
        srgbMat(0x823e32, { roughness: 0.84 }),
        srgbMat(0x5e4732, { roughness: 0.84 }),
      ],
      awningColors: [
        srgbMat(0x9e3c30, { roughness: 0.86 }),
        srgbMat(0x34624c, { roughness: 0.86 }),
        srgbMat(0x38587a, { roughness: 0.86 }),
      ],
      flowerLeaf:    srgbMat(0x3f6e34, { roughness: 0.90 }),
      flowerBloom:   srgbMat(0xcc4c42, { roughness: 0.86 }),
    };
    return _bMats;
  }

  // Helper: pitched prism roof centered at y=0 (ridge along X axis, width along X, depth along Z)
  function createGableRoof(lengthX, depthZ, heightY, mat) {
    const hw = lengthX * 0.5;
    const hd = depthZ * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(-hd, 0);
    shape.lineTo(hd, 0);
    shape.lineTo(0, heightY);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: lengthX, bevelEnabled: false });
    geo.translate(0, 0, -hw);
    geo.rotateY(Math.PI * 0.5);
    const uv = geo.attributes.uv;
    if (uv) {
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * 0.22, uv.getY(i) * 0.22);
      }
      uv.needsUpdate = true;
    }
    return new THREE.Mesh(geo, mat);
  }

  // --------------------------------------------------------------------------
  // 1. Standalone Catalog Asset: Grand White Gothic Cathedral
  // --------------------------------------------------------------------------
  function createWhiteGothicCathedral(mats, opts) {
    const o = Object.assign({ detail: 'high', scale: 1.0 }, opts || {});
    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);
    const bm = getBarcelonaMaterials(mats);
    const g = new THREE.Group();

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(20.5, 0.75, 36.0), bm.whiteTrim);
    plinth.position.y = 0.375;
    g.add(plinth);

    const nave = new THREE.Mesh(new THREE.BoxGeometry(10.6, 12.2, 29.0), bm.whiteLimestone);
    nave.position.set(0, 6.85, -1.0);
    g.add(nave);

    const aisles = new THREE.Mesh(new THREE.BoxGeometry(16.2, 6.8, 26.5), bm.whiteLimestone);
    aisles.position.set(0, 4.15, -1.2);
    g.add(aisles);

    const transept = new THREE.Mesh(new THREE.BoxGeometry(21.4, 11.8, 8.6), bm.whiteLimestone);
    transept.position.set(0, 6.65, -2.5);
    g.add(transept);

    const apseSeg = lod === 0 ? 12 : (lod === 1 ? 10 : 8);
    const apse = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.4, 11.4, apseSeg), bm.whiteLimestone);
    apse.position.set(0, 6.45, -15.2);
    g.add(apse);
    const apseRoof = new THREE.Mesh(new THREE.ConeGeometry(5.4, 4.2, apseSeg), bm.cathedralRoof);
    apseRoof.position.set(0, 14.2, -15.2);
    g.add(apseRoof);

    const naveRoof = createGableRoof(29.2, 10.8, 4.4, bm.cathedralRoof);
    naveRoof.rotation.y = Math.PI * 0.5;
    naveRoof.position.set(0, 12.95, -1.0);
    g.add(naveRoof);

    const transRoof = createGableRoof(21.6, 8.8, 4.0, bm.cathedralRoof);
    transRoof.position.set(0, 12.55, -2.5);
    g.add(transRoof);

    [-5.2, 5.2].forEach((tx) => {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(5.0, 21.5, 5.2), bm.whiteLimestone);
      tower.position.set(tx, 11.5, 12.8);
      g.add(tower);

      const crown = new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.1, 5.6), bm.whiteTrim);
      crown.position.set(tx, 22.4, 12.8);
      g.add(crown);

      const arch = new THREE.Mesh(new THREE.BoxGeometry(2.1, 4.8, 5.35), bm.roseGlass); arch.userData.lodPart = 'window';
      arch.position.set(tx, 17.8, 12.8);
      g.add(arch);

      {
        [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]].forEach(([px, pz]) => {
          const pin = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.2, 4), bm.whiteLimestone);
          pin.position.set(tx + px, 24.4, 12.8 + pz);
          g.add(pin);
        });
      }
    });

    const facadeCenter = new THREE.Mesh(new THREE.BoxGeometry(5.6, 15.0, 4.6), bm.whiteLimestone);
    facadeCenter.position.set(0, 8.2, 12.8);
    g.add(facadeCenter);

    const roseTube = lod === 0 ? 8 : (lod === 1 ? 5 : 4);
    const roseRad = lod === 0 ? 20 : (lod === 1 ? 12 : 8);
    const roseRim = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.26, roseTube, roseRad), bm.whiteTrim);
    roseRim.position.set(0, 11.2, 15.15);
    g.add(roseRim);
    const roseGlass = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 0.14, roseRad), bm.roseGlass); roseGlass.userData.lodPart = 'window';
    roseGlass.rotation.x = Math.PI * 0.5;
    roseGlass.position.set(0, 11.2, 15.1);
    g.add(roseGlass);

    [-3.2, 0, 3.2].forEach((px, idx) => {
      const h = idx === 1 ? 4.4 : 3.4;
      const portal = new THREE.Mesh(new THREE.BoxGeometry(2.1, h, 0.5), bm.darkSlate); portal.userData.lodPart = 'door';
      portal.position.set(px, 0.75 + h * 0.5, 15.2);
      g.add(portal);
    });

    const spireSeg = lod === 0 ? 8 : (lod === 1 ? 6 : 4);
    const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.45, 3.5, spireSeg), bm.whiteTrim);
    spireBase.position.set(0, 17.6, -2.5);
    g.add(spireBase);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(1.15, 12.5, spireSeg), bm.cathedralRoof);
    spire.position.set(0, 25.5, -2.5);
    g.add(spire);

    if (lod < 2) {
      const buttZ = [7.6, 4.2, -7.8, -11.2, -14.2];
      buttZ.forEach((bz) => {
        [-1, 1].forEach((side) => {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(0.95, 10.6, 1.15), bm.whiteTrim);
          pier.position.set(side * 8.4, 6.0, bz);
          g.add(pier);

          const pin = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.4, 4), bm.whiteLimestone);
          pin.position.set(side * 8.4, 12.4, bz);
          g.add(pin);

          const flyer = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.55, 0.65), bm.whiteTrim);
          flyer.position.set(side * 6.8, 10.2, bz);
          flyer.rotation.z = side * -0.42;
          g.add(flyer);
        });
      });
    }

    g.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(g, {
      id: 'white_gothic_cathedral',
      name: '白色哥特大教堂',
      category: 'civic',
      detail: o.detail,
    });
  }

  // --------------------------------------------------------------------------
  // 2. Standalone Catalog Asset: Red-Brick Gothic Church
  // --------------------------------------------------------------------------
  function createRedBrickGothicChurch(mats, opts) {
    const o = Object.assign({ detail: 'high', scale: 1.0 }, opts || {});
    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);
    const bm = getBarcelonaMaterials(mats);
    const g = new THREE.Group();

    const base = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.6, 20.5), bm.whiteTrim);
    base.position.y = 0.3;
    g.add(base);

    const nave = new THREE.Mesh(new THREE.BoxGeometry(9.2, 8.6, 15.8), bm.redBrick);
    nave.position.set(0, 4.9, -1.6);
    g.add(nave);

    const naveRoof = createGableRoof(16.0, 9.5, 4.6, bm.darkSlate);
    naveRoof.rotation.y = Math.PI * 0.5;
    naveRoof.position.set(0, 9.2, -1.6);
    g.add(naveRoof);

    const tower = new THREE.Mesh(new THREE.BoxGeometry(5.2, 16.5, 5.2), bm.redBrick);
    tower.position.set(0, 8.8, 7.2);
    g.add(tower);

    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.6, 9.5, 4), bm.darkSlate);
    spire.rotation.y = Math.PI * 0.25;
    spire.position.set(0, 21.8, 7.2);
    g.add(spire);

    if (lod < 2) {
      [-5.6, -2.0, 1.6].forEach((bz) => {
        [-4.75, 4.75].forEach((bx) => {
          const b = new THREE.Mesh(new THREE.BoxGeometry(0.55, 7.8, 0.75), bm.redBrickDark);
          b.position.set(bx, 4.4, bz);
          g.add(b);
        });
      });
      const portal = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.8, 0.4), bm.darkSlate);
      portal.position.set(0, 2.5, 9.85);
      g.add(portal);
      const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.16, 16), bm.whiteLimestone);
      clock.rotation.x = Math.PI * 0.5;
      clock.position.set(0, 13.5, 9.85);
      g.add(clock);
    }

    g.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(g, {
      id: 'red_brick_gothic_church',
      name: '红砖哥特教堂',
      category: 'civic',
      detail: o.detail,
    });
  }

  // --------------------------------------------------------------------------
  // 3. Standalone Catalog Asset: European Courtyard Block (kept for 36-item catalog)
  // --------------------------------------------------------------------------
  function createBarcelonaCourtyardBlock(mats, opts) {
    const o = Object.assign({
      width: 24.0,
      depth: 20.0,
      wingDepth: 4.8,
      stories: 3,
      seed: 701,
      detail: 'high',
      scale: 1.0,
    }, opts || {});
    const bm = getBarcelonaMaterials(mats);
    const A = window.MedievalAssets;
    // Irregular non-rectangular European pentagon perimeter block (Brussels / Cities: Skylines style!)
    const hw = o.width * 0.5, hd = o.depth * 0.5;
    const outerPts = [
      { x: -hw * 0.95, z:  hd * 0.85 },
      { x:  hw * 0.72, z:  hd * 0.98 },
      { x:  hw * 1.04, z: -hd * 0.12 },
      { x:  hw * 0.32, z: -hd * 0.98 },
      { x: -hw * 0.88, z: -hd * 0.62 },
    ];
    const res = A.buildPerimeterBlock(mats, bm, outerPts, {
      depth: o.wingDepth,
      minStories: o.stories,
      maxStories: o.stories + 1,
      detail: o.detail,
      seed: o.seed,
      addCourtyardTrees: true,
    });
    res.group.scale.setScalar(o.scale);
    return A.finalizeAsset(res.group, {
      id: 'barcelona_courtyard_block',
      name: '欧陆非矩形围合街区',
      category: 'residential',
      detail: o.detail,
    });
  }

  // --------------------------------------------------------------------------
  // Helper: V1.5.2 Refined Modern-Medieval Townhouse (In-Place Upgrade of V1.4.3!)
  // Preserves exact V1.4.3 warm orange/terracotta/burgundy roofs, pastel multi-story
  // facades & dense street proportions, upgraded with real 3D architectural relief
  // and 3-tier LOD ('high' = LOD0, 'medium' = LOD1, 'low' = LOD2).
  // Local +Z = along street, Local +X = facing street
  // --------------------------------------------------------------------------
  function buildEuropeanTownhouse(bm, widthAlongStreet, depth, height, rand, detailOrBool, orangeOnly) {
    const lod = detailOrBool === 'high' ? 0
      : (detailOrBool === 'medium' || detailOrBool === true ? 1 : 2);

    // Warm orange-only palette when orangeOnly=true (V2.1), otherwise classic multi-tone
    const roofPalette = orangeOnly
      ? [bm.roofOrange1, bm.roofOrange2, bm.roofOrange3]
      : [bm.roofSienna, bm.roofTerracotta, bm.roofBurgundy, bm.roofSienna, bm.roofCharcoal];
    const fMat = bm.facades[Math.floor(rand() * bm.facades.length)];
    const rMat = orangeOnly
      ? roofPalette[Math.floor(rand() * roofPalette.length)]
      : roofPalette[Math.floor(rand() * (rand() < 0.86 ? 4 : 5))];
    const shutterMat = bm.shutterColors[Math.floor(rand() * bm.shutterColors.length)];
    const awningMat = bm.awningColors[Math.floor(rand() * bm.awningColors.length)];

    const g = new THREE.Group();
    const W = widthAlongStreet;
    const D = depth;
    const H = height;
    const frontX = D * 0.5;
    const stories = Math.max(2, Math.min(4, Math.round(H / 2.35)));
    const groundH = Math.min(2.55, H * 0.34);
    const upperStories = Math.max(1, stories - 1);
    const upperStoryH = (H - groundH) / upperStories;

    // 1. Main multi-story townhouse body (preserving V1.4.3 pastel/half-timber texture)
    const body = new THREE.Mesh(new THREE.BoxGeometry(D, H, W), fMat);
    body.position.y = H * 0.5;
    g.add(body);

    // 2. Overhanging pitched scalloped-tile roof + ridge cap
    const roofH = D * (0.48 + rand() * 0.18);
    const roof = createGableRoof(W + 0.32, D + 0.48, roofH, rMat);
    roof.rotation.y = Math.PI * 0.5;
    roof.position.y = H;
    g.add(roof);

    // Roof ridge beam (LOD0/1/2)
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.18, W + 0.38), bm.timberTrim);
    ridge.position.set(0, H + roofH + 0.04, 0);
    g.add(ridge);

    if (lod === 2) {
      return g; // LOD2: ultra-lightweight silhouette with exact V1.4.3 colors
    }

    // 3. Stone ground-floor plinth, stringcourse belt & projecting eaves cornice (LOD0 & LOD1)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(D + 0.14, 0.42, W + 0.08), bm.plinthStone);
    plinth.position.y = 0.21;
    g.add(plinth);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(D + 0.18, 0.14, W + 0.10), bm.whiteTrim);
    belt.position.y = groundH;
    g.add(belt);

    const eavesCornice = new THREE.Mesh(new THREE.BoxGeometry(D + 0.28, 0.18, W + 0.16), bm.whiteTrim);
    eavesCornice.position.y = H - 0.05;
    g.add(eavesCornice);

    // Ground floor 3D recessed shopfront & timber doorway on street facade (+X)
    const shopW = Math.min(W * 0.42, 2.05);
    const shopFrame = new THREE.Mesh(new THREE.BoxGeometry(0.14, groundH * 0.64, shopW + 0.16), bm.whiteTrim);
    shopFrame.position.set(frontX + 0.04, groundH * 0.46, -W * 0.17);
    g.add(shopFrame);
    const shopGlass = new THREE.Mesh(new THREE.BoxGeometry(0.16, groundH * 0.54, shopW), bm.shopRecess);
    shopGlass.position.set(frontX + 0.05, groundH * 0.45, -W * 0.17);
    g.add(shopGlass);

    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.14, groundH * 0.72, 1.02), bm.whiteTrim);
    doorFrame.position.set(frontX + 0.04, groundH * 0.40, W * 0.26);
    g.add(doorFrame);
    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.16, groundH * 0.65, 0.80), bm.timberTrim);
    doorPanel.position.set(frontX + 0.05, groundH * 0.37, W * 0.26);
    g.add(doorPanel);

    // 4. True 3D Gabled Roof Dormer(s) replacing the crude V1.4.3 cube+cone!
    const dormerCount = (lod === 0 && W > 4.9) ? 2 : 1;
    for (let di = 0; di < dormerCount; di++) {
      const dz = dormerCount === 1 ? 0 : (di === 0 ? -W * 0.24 : W * 0.24);
      const dx = D * 0.24;
      const dy = H + roofH * 0.36;
      const dBody = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.96, 0.98), bm.whiteLimestone);
      dBody.position.set(dx, dy, dz);
      g.add(dBody);
      const dWin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.58, 0.56), rand() < 0.3 ? bm.winGlassWarm : bm.winGlassDark);
      dWin.position.set(dx + 0.54, dy, dz);
      g.add(dWin);
      // True pitched mini-gable dormer roof matching the main scalloped-tile roof!
      const dRoof = createGableRoof(1.28, 1.24, 0.62, rMat);
      dRoof.position.set(dx + 0.04, dy + 0.47, dz);
      g.add(dRoof);
      if (lod === 0) {
        const dmV = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.58, 0.045), bm.winFrameLight);
        dmV.position.set(dx + 0.56, dy, dz);
        g.add(dmV);
        const dmH = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.045, 0.56), bm.winFrameLight);
        dmH.position.set(dx + 0.56, dy, dz);
        g.add(dmH);
      }
    }

    // 5. Stepped brick/stone chimney with cap & clay pots
    if (rand() > 0.32) {
      const cz = (rand() - 0.5) * W * 0.44;
      const chY = H + roofH * 0.72;
      const chim = new THREE.Mesh(new THREE.BoxGeometry(0.54, 1.45, 0.54), bm.redBrick);
      chim.position.set(-D * 0.14, chY, cz);
      g.add(chim);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.68), bm.whiteTrim);
      cap.position.set(-D * 0.14, chY + 0.76, cz);
      g.add(cap);
      if (lod === 0) {
        [-0.12, 0.12].forEach((pz) => {
          const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.26, 6), bm.roofTerracotta);
          pot.position.set(-D * 0.14, chY + 0.94, cz + pz);
          g.add(pot);
        });
      }
    }

    // 6. LOD0 High-Detail 3D Facade Relief (framed windows, mullions, shutters, balconies, awning, pilasters)
    if (lod === 0) {
      // Subtle vertical corner pilasters framing the street facade
      [-W * 0.5 + 0.11, W * 0.5 - 0.11].forEach((pz) => {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.12, H - 0.42, 0.22), bm.whiteTrim);
        pil.position.set(frontX + 0.03, 0.42 + (H - 0.42) * 0.5, pz);
        g.add(pil);
      });

      // Slanted café/shop awning over ground shopfront (45% of core townhouses)
      if (rand() < 0.45) {
        const awning = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.09, shopW + 0.28), awningMat);
        awning.position.set(frontX + 0.38, groundH - 0.24, -W * 0.17);
        awning.rotation.z = -0.34;
        g.add(awning);
      }

      // 3D Framed Upper-Story Windows with sills, mullions, shutters / flower boxes / Juliette balcony
      const bays = Math.max(2, Math.min(3, Math.round(W / 1.75)));
      const hasShutters = rand() < 0.55;
      const hasBalcony = rand() < 0.42;
      for (let s = 0; s < upperStories; s++) {
        const wy = groundH + s * upperStoryH + upperStoryH * 0.52;
        // Subtle floor timber/stone stringcourse between upper stories
        if (s > 0) {
          const band = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, W + 0.04), bm.timberTrim);
          band.position.set(frontX + 0.03, groundH + s * upperStoryH, 0);
          g.add(band);
        }
        for (let b = 0; b < bays; b++) {
          const wz = -W * 0.5 + ((b + 0.5) / bays) * W;
          const winW = 0.70, winH = Math.min(1.08, upperStoryH * 0.54);

          const wFrame = new THREE.Mesh(new THREE.BoxGeometry(0.10, winH + 0.14, winW + 0.14), bm.winFrameLight);
          wFrame.position.set(frontX + 0.03, wy, wz);
          g.add(wFrame);

          const wPane = new THREE.Mesh(new THREE.BoxGeometry(0.12, winH, winW), rand() < 0.26 ? bm.winGlassWarm : bm.winGlassDark);
          wPane.position.set(frontX + 0.04, wy, wz);
          g.add(wPane);

          // Cross mullions
          const mv = new THREE.Mesh(new THREE.BoxGeometry(0.135, winH, 0.045), bm.winFrameLight);
          mv.position.set(frontX + 0.045, wy, wz);
          g.add(mv);
          const mh = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.045, winW), bm.winFrameLight);
          mh.position.set(frontX + 0.045, wy, wz);
          g.add(mh);

          // Projecting stone window sill + header lintel
          const sill = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.08, winW + 0.24), bm.whiteTrim);
          sill.position.set(frontX + 0.08, wy - winH * 0.5 - 0.05, wz);
          g.add(sill);

          if (hasShutters) {
            const sw = winW * 0.42;
            [-1, 1].forEach((side) => {
              const sh = new THREE.Mesh(new THREE.BoxGeometry(0.06, winH + 0.04, sw), shutterMat);
              sh.position.set(frontX + 0.06, wy, wz + side * (winW * 0.5 + sw * 0.5 + 0.05));
              g.add(sh);
            });
          }

          if (s === 0 && b === Math.floor(bays / 2) && hasBalcony) {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, winW + 0.30), bm.ironRailing);
            rail.position.set(frontX + 0.16, wy - winH * 0.26, wz);
            g.add(rail);
          } else if (s === 0 && !hasBalcony && (b === 0 || b === bays - 1)) {
            const fbox = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.14, winW * 0.88), bm.timberTrim);
            fbox.position.set(frontX + 0.13, wy - winH * 0.5 + 0.03, wz);
            g.add(fbox);
            const flf = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.13, winW * 0.82), bm.flowerLeaf);
            flf.position.set(frontX + 0.14, wy - winH * 0.5 + 0.13, wz);
            g.add(flf);
            const fbl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, winW * 0.48), bm.flowerBloom);
            fbl.position.set(frontX + 0.15, wy - winH * 0.5 + 0.19, wz);
            g.add(fbl);
          }
        }
      }
    }
    return g;
  }

  // --------------------------------------------------------------------------
  // 4. Master Scene Assembly: Scene 3 Organic Winding Modern-Medieval Town (V1.4.1)
  // --------------------------------------------------------------------------
  function createBarcelonaMedievalCity(mats, opts) {
    const A = window.MedievalAssets;
    const bm = getBarcelonaMaterials(mats);
    const rand = seededRand(1419);
    const root = new THREE.Group();
    root.name = 'organic_modern_medieval_town_v141';

    // === A. LUSH V1.2 PAINTERLY NOISY GRASS COUNTRYSIDE + CURVING TURQUOISE CANAL ===
    // Curving southern canal centerline z = canalCenterZ(x)
    function canalCenterZ(x) {
      return 68.0 + Math.sin(x * 0.028 + 0.35) * 9.5 + Math.cos(x * 0.015) * 3.5;
    }

    // Lush painterly noisy meadow terrain (reusing V1.2 grass material so countryside feels alive!)
    const meadowGeo = new THREE.PlaneGeometry(310, 310, 64, 64);
    meadowGeo.rotateX(-Math.PI * 0.5);
    const pos = meadowGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    // Near-white linear multipliers so V1.2/V1.3 createNoisyGrassTexture displays at full calibrated richness!
    const cMeadow = new THREE.Color(0xffffff);
    const cMeadowWarm = new THREE.Color(0xf6f8e2).convertSRGBToLinear();
    const cTownLawn = new THREE.Color(0xe6edd8).convertSRGBToLinear();
    const cCanalBed = new THREE.Color(0x1a4a50).convertSRGBToLinear();
    const tmpCol = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const cz = canalCenterZ(x);
      const dCanal = Math.abs(z - cz);
      let y = 0;
      if (dCanal < 11.5) {
        const depthT = 1.0 - Math.max(0, (dCanal - 7.5) / 4.0);
        y = -2.2 * depthT;
      } else {
        const rTown = Math.hypot(x * 0.92, (z + 6) * 1.05);
        const outerFade = Math.max(0, Math.min(1, (rTown - 68) / 38));
        y = outerFade * (Math.sin(x * 0.045) * Math.cos(z * 0.04) * 1.8 + 0.6);
      }
      pos.setY(i, y);

      const n = 0.5 + 0.5 * Math.sin(x * 0.09 + z * 0.07) * Math.cos(x * 0.05 - z * 0.08);
      if (dCanal < 11.0) {
        tmpCol.copy(cCanalBed);
      } else {
        tmpCol.copy(cMeadow).lerp(cMeadowWarm, n * 0.45);
        if (Math.hypot(x, z + 6) < 62) tmpCol.lerp(cTownLawn, 0.35);
      }
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }
    meadowGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    meadowGeo.computeVertexNormals();

    const grassMap = A.createNoisyGrassTexture
      ? A.createNoisyGrassTexture({ size: 512, seed: 301, repeatX: 18, repeatY: 18 })
      : null;
    const meadowMat = A.createUnifiedGrassMaterial
      ? A.createUnifiedGrassMaterial({ canalBedFade: true, canalBedY: -0.22 })
      : new THREE.MeshStandardMaterial({
          map: grassMap,
          vertexColors: true,
          roughness: 0.94,
          metalness: 0.0,
        });
    const meadowMesh = new THREE.Mesh(meadowGeo, meadowMat);
    meadowMesh.receiveShadow = true;
    root.add(meadowMesh);

    // Curving Turquoise-Emerald Canal Water Ribbon
    const canalSegs = 60;
    const canalGeo = new THREE.BufferGeometry();
    const cVerts = [];
    const cIdx = [];
    for (let i = 0; i <= canalSegs; i++) {
      const x = -145 + (i / canalSegs) * 290;
      const cz = canalCenterZ(x);
      cVerts.push(x, -0.58, cz - 11.2);
      cVerts.push(x, -0.58, cz + 11.2);
      if (i < canalSegs) {
        const b = i * 2;
        cIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    canalGeo.setAttribute('position', new THREE.Float32BufferAttribute(cVerts, 3));
    canalGeo.setIndex(cIdx);
    canalGeo.computeVertexNormals();
    const canalWater = new THREE.Mesh(canalGeo, bm.canalWater);
    canalWater.receiveShadow = true;
    root.add(canalWater);

    // Dressed stone embankment quay walls along both banks of the curving canal
    for (let i = 0; i < canalSegs; i++) {
      const x1 = -125 + (i / canalSegs) * 250;
      const x2 = -125 + ((i + 1) / canalSegs) * 250;
      const z1 = canalCenterZ(x1);
      const z2 = canalCenterZ(x2);
      const segLen = Math.hypot(x2 - x1, z2 - z1) + 0.25;
      const ang = Math.atan2(x2 - x1, z2 - z1);
      [-10.4, 10.4].forEach((off) => {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.35, segLen), bm.whiteTrim);
        wall.position.set((x1 + x2) * 0.5, -0.56, (z1 + z2) * 0.5 + off); // top at y=+0.115: proud of grass, flush under y=0.14 bridge decks!
        wall.rotation.y = ang;
        wall.receiveShadow = true;
        root.add(wall);
      });
    }

    // === B. ORGANIC WINDING NON-ORTHOGONAL MODERN STREET GRAPH (Candlebark Style) ===
    // Zero 90-degree grid! 32 organic nodes & 45 winding edges rendered as 1 non-overlapping mesh.
    const nodes = [
      // Central Star Roundabout & Civic Core
      { id: 'rb',    x: 12,   z: -8  },
      { id: 'cmid',  x: -2,   z: 2   },
      { id: 'sq_nw', x: -28,  z: -10 },
      { id: 'sq_sw', x: -26,  z: 18  },
      { id: 'sq_e',  x: -2,   z: 17  },

      // NW Winding Quarter (Cotton Knot / North Mire)
      { id: 'nw1',   x: -4,   z: -26 },
      { id: 'nw2',   x: -22,  z: -42 },
      { id: 'nw3',   x: -38,  z: -60 },
      { id: 'nw_ex', x: -58,  z: -92 },
      { id: 'n1',    x: 2,    z: -50 },
      { id: 'n_ex',  x: 10,   z: -90 },

      // NE Cathedral Park & East Candlebark
      { id: 'ne1',   x: 19,   z: -28 },
      { id: 'ne2',   x: 30,   z: -48 },
      { id: 'ne_ex', x: 42,   z: -86 },
      { id: 'ec1',   x: 52,   z: -34 },
      { id: 'e1',    x: 28,   z: -3  },
      { id: 'e2',    x: 47,   z: -8  },
      { id: 'e3',    x: 68,   z: -16 },
      { id: 'e_ex',  x: 106,  z: -26 },

      // West Quarter (White Crosses)
      { id: 'w1',    x: -44,  z: -28 },
      { id: 'w2',    x: -55,  z: -7  },
      { id: 'w3',    x: -52,  z: 15  },
      { id: 'w_ex',  x: -96,  z: -14 },
      { id: 'sw2',   x: -46,  z: 34  },
      { id: 'sw3',   x: -72,  z: 40  },
      { id: 'sw_ex', x: -110, z: 48  },

      // South & Southeast Quarters (Dragonfire End / Cherry Orchard / Dawn Ridge)
      { id: 's1',    x: 15,   z: 14  },
      { id: 's2',    x: 11,   z: 35  },
      { id: 's3',    x: 8,    z: 54  },
      { id: 'se1',   x: 34,   z: 18  },
      { id: 'se2',   x: 37,   z: 38  },
      { id: 'se3',   x: 40,   z: 54  },
      { id: 'ec2',   x: 56,   z: 11  },
      { id: 'ec3',   x: 62,   z: 32  },
      { id: 'se_ex', x: 96,   z: 46  },
      { id: 'ch1',   x: -34,  z: 50  },
      { id: 'ch2',   x: -14,  z: 53  },

      // V4.5 South-Bank Bridgeheads & Continuous Waterfront Boulevard (organic bridge<->road integration!)
      { id: 'sb_w_ex', x: -84, z: 82 },
      { id: 'br_w_s',  x: -38, z: 88 },
      { id: 'br_c_s',  x: 6,   z: 92 },
      { id: 'br_e_s',  x: 43,  z: 92 },
      { id: 'sb_e_ex', x: 88,  z: 86 },
    ];

    const nodeMap = {};
    nodes.forEach((n) => { nodeMap[n.id] = n; });

    const edges = [
      // 5 Radiating Arterials from Star Roundabout (rb)
      { a: 'rb', b: 'e1',    width: 6.4 },
      { a: 'rb', b: 'ne1',   width: 5.8 },
      { a: 'rb', b: 'nw1',   width: 6.0 },
      { a: 'rb', b: 'cmid',  width: 6.2 },
      { a: 'rb', b: 's1',    width: 6.2 },

      // Monument Square irregular perimeter
      { a: 'cmid',  b: 'sq_e',  width: 5.8 },
      { a: 'sq_e',  b: 'sq_sw', width: 5.8 },
      { a: 'sq_sw', b: 'sq_nw', width: 5.6 },
      { a: 'sq_nw', b: 'cmid',  width: 5.4 },

      // NW & North Winding Loop
      { a: 'nw1', b: 'sq_nw', width: 5.2 },
      { a: 'nw1', b: 'nw2',   width: 5.8 },
      { a: 'nw2', b: 'nw3',   width: 5.6 },
      { a: 'nw3', b: 'nw_ex', width: 5.4, rural: true },
      { a: 'nw1', b: 'n1',    width: 5.0 },
      { a: 'nw2', b: 'n1',    width: 5.0 },
      { a: 'n1',  b: 'ne2',   width: 5.0 },
      { a: 'n1',  b: 'n_ex',  width: 5.2, rural: true },

      // NE & Cathedral Park Perimeter
      { a: 'ne1', b: 'ne2',   width: 5.6 },
      { a: 'ne2', b: 'ne_ex', width: 5.4, rural: true },
      { a: 'ne2', b: 'ec1',   width: 5.2 },
      { a: 'ec1', b: 'e2',    width: 5.0 },
      { a: 'ec1', b: 'e3',    width: 5.0 },
      { a: 'e1',  b: 'e2',    width: 6.2 },
      { a: 'e2',  b: 'e3',    width: 6.0 },
      { a: 'e3',  b: 'e_ex',  width: 5.6, rural: true },

      // West Quarter Winding Streets
      { a: 'nw2',   b: 'w1',    width: 5.0 },
      { a: 'w1',    b: 'sq_nw', width: 4.8 },
      { a: 'w1',    b: 'w2',    width: 5.2 },
      { a: 'w2',    b: 'w_ex',  width: 5.2, rural: true },
      { a: 'w2',    b: 'sq_sw', width: 4.8 },
      { a: 'w2',    b: 'w3',    width: 5.0 },
      { a: 'w3',    b: 'sw2',   width: 5.2 },
      { a: 'sq_sw', b: 'sw2',   width: 5.6 },
      { a: 'sw2',   b: 'sw3',   width: 5.6 },
      { a: 'sw3',   b: 'sw_ex', width: 5.4, rural: true },

      // South & Southeast Winding Quarters
      { a: 's1',  b: 's2',    width: 6.0 },
      { a: 's2',  b: 's3',    width: 6.0 },
      { a: 's1',  b: 'se1',   width: 5.0 },
      { a: 'e1',  b: 'se1',   width: 5.2 },
      { a: 'se1', b: 'se2',   width: 5.4 },
      { a: 'se2', b: 'se3',   width: 5.6 },
      { a: 'e2',  b: 'ec2',   width: 5.2 },
      { a: 'se1', b: 'ec2',   width: 4.8 },
      { a: 'ec2', b: 'ec3',   width: 5.2 },
      { a: 'se2', b: 'ec3',   width: 4.8 },
      { a: 'ec3', b: 'se_ex', width: 5.4, rural: true },

      // Southern Waterfront & Cherry Orchard Quay Loop
      { a: 'sw2',   b: 'ch1', width: 5.2 },
      { a: 'sq_sw', b: 'ch2', width: 4.8 },
      { a: 'sq_e',  b: 's2',  width: 5.0 },
      { a: 'ch1',   b: 'ch2', width: 5.4 },
      { a: 'ch2',   b: 's3',  width: 5.6 },
      { a: 's3',    b: 'se3', width: 5.6 },
      { a: 'se3',   b: 'ec3', width: 5.2 },

      // V4.5 Seamless Bridge Carriageways (same material, height & filleted sidewalks as street grid!)
      { a: 'ch1',     b: 'br_w_s',  width: 6.0 },
      { a: 's3',      b: 'br_c_s',  width: 6.8 },
      { a: 'se3',     b: 'br_e_s',  width: 6.4 },

      // South-Bank Waterfront Connecting Avenue
      { a: 'sb_w_ex', b: 'br_w_s',  width: 5.4, rural: true },
      { a: 'br_w_s',  b: 'br_c_s',  width: 5.8 },
      { a: 'br_c_s',  b: 'br_e_s',  width: 5.8 },
      { a: 'br_e_s',  b: 'sb_e_ex', width: 5.4, rural: true },
    ];

    // Render the entire winding street graph in ONE non-overlapping mesh!
    const modernRoadNet = A.createModernRoadNetwork(mats, { nodes, edges }, {
      yOffset: 0.14,
      featherRatio: 0.24,
      filletSteps: 6,
    });
    root.add(modernRoadNet);

    // 3 Organic Modern-Medieval Stone Bridges (flush with modernRoadNet at y=0.14; zero height step!)
    const bridges = [
      { id: 'west',   x1: -34, z1: 50, x2: -38, z2: 88, w: 6.0 },
      { id: 'center', x1: 8,   z1: 54, x2: 6,   z2: 92, w: 6.8 },
      { id: 'east',   x1: 40,  z1: 54, x2: 43,  z2: 92, w: 6.4 },
    ];
    bridges.forEach((br) => {
      const dx = br.x2 - br.x1, dz = br.z2 - br.z1;
      const len = Math.hypot(dx, dz);
      const ang = Math.atan2(dx, dz);
      const cx = (br.x1 + br.x2) * 0.5;
      const cz = (br.z1 + br.z2) * 0.5;

      // Span length strictly over the canal banks (~24.6m) so parapets never poke into street intersections!
      const clearSpan = Math.min(len - 11.0, 25.0);
      const bg = new THREE.Group();

      // Structural limestone under-deck strictly below modernRoadNet (top at y = 0.125 < road y = 0.14)
      const deck = new THREE.Mesh(new THREE.BoxGeometry(br.w + 1.5, 0.55, clearSpan + 2.2), bm.whiteLimestone);
      deck.position.y = -0.15;
      deck.receiveShadow = true;
      bg.add(deck);

      // Twin stone river piers supporting the bridge inside the canal
      [-clearSpan * 0.28, clearSpan * 0.28].forEach((pz) => {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(br.w + 1.1, 2.2, 1.35), bm.whiteLimestone);
        pier.position.set(0, -1.35, pz);
        bg.add(pier);
      });

      // Side stone coping & low parapets flanking the sidewalk edge (only over the river span)
      const railX = br.w * 0.5 + 0.52;
      [-railX, railX].forEach((rx) => {
        // Low continuous stone parapet wall
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.72, clearSpan), bm.whiteTrim);
        rail.position.set(rx, 0.44, 0);
        rail.castShadow = true;
        rail.receiveShadow = true;
        bg.add(rail);

        // Top cap stone ledge
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.10, clearSpan + 0.2), bm.whiteLimestone);
        cap.position.set(rx, 0.84, 0);
        bg.add(cap);

        // Terminal stone abutment piers at both ends of the parapet (gracefully framing sidewalk entry)
        [-clearSpan * 0.5, clearSpan * 0.5].forEach((ez) => {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.05, 0.72), bm.whiteLimestone);
          post.position.set(rx, 0.58, ez);
          post.castShadow = true;
          bg.add(post);
          const finial = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.14, 0.84), bm.whiteTrim);
          finial.position.set(rx, 1.16, ez);
          bg.add(finial);
        });
      });

      bg.position.set(cx, 0, cz);
      bg.rotation.y = ang;
      root.add(bg);
    });

    // === C. STAR ROUNDABOUT WITH COMPASS MOSAIC (Hub of 5 Winding Avenues) ===
    const rbX = 12, rbZ = -8;
    const rbRing = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 8.8, 0.20, 36), bm.asphaltStone);
    rbRing.position.set(rbX, 0.10, rbZ);
    rbRing.receiveShadow = true;
    rbRing.renderOrder = 3;
    root.add(rbRing);

    const rbMosaic = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 5.2, 0.26, 32), bm.compassMosaic);
    rbMosaic.position.set(rbX, 0.13, rbZ);
    rbMosaic.receiveShadow = true;
    rbMosaic.renderOrder = 4;
    root.add(rbMosaic);

    // === D. CIVIC MONUMENT SQUARE (Irregular Plaza with Checkerboard + Obelisk + Fountain) ===
    // Fits organically inside [sq_nw(-28,-10), cmid(-2,2), sq_e(-2,17), sq_sw(-26,18)]
    const sqShape = new THREE.Shape();
    sqShape.moveTo(-23.8, -5.6);
    sqShape.lineTo(-5.8, 3.6);
    sqShape.lineTo(-5.8, 13.6);
    sqShape.lineTo(-22.6, 14.2);
    sqShape.closePath();
    const sqGeo = new THREE.ExtrudeGeometry(sqShape, { depth: 0.24, bevelEnabled: false });
    sqGeo.rotateX(Math.PI * 0.5);
    const sqMesh = new THREE.Mesh(sqGeo, bm.plazaCheck);
    sqMesh.position.y = 0.24;
    sqMesh.receiveShadow = true;
    sqMesh.renderOrder = 3;
    root.add(sqMesh);

    // Tall White Obelisk Monument with Turquoise Cupola Dome
    const obX = -17.5, obZ = 5.5;
    const obBase = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.9, 1.25, 8), bm.whiteTrim);
    obBase.position.set(obX, 0.78, obZ);
    root.add(obBase);
    const obShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 1.5, 11.2, 8), bm.whiteLimestone);
    obShaft.position.set(obX, 6.9, obZ);
    root.add(obShaft);
    const obDome = new THREE.Mesh(new THREE.SphereGeometry(1.02, 14, 10), bm.domeTeal);
    obDome.position.set(obX, 13.0, obZ);
    root.add(obDome);

    // Octagonal Dark-Water Plaza Fountain
    const fX = -9.6, fZ = 8.4;
    const fRim = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, 0.62, 8), bm.whiteTrim);
    fRim.position.set(fX, 0.55, fZ);
    root.add(fRim);
    const fWat = new THREE.Mesh(new THREE.CylinderGeometry(1.78, 1.78, 0.14, 8), bm.canalWater);
    fWat.position.set(fX, 0.90, fZ);
    root.add(fWat);
    const fCore = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.58, 1.35, 8), bm.whiteLimestone);
    fCore.position.set(fX, 1.22, fZ);
    root.add(fCore);

    // === E. RED-BRICK GOTHIC CHURCH (Centered inside clear NW churchyard block, zero road overlap!) ===
    const redChurch = createRedBrickGothicChurch(mats, { detail: 'high', scale: 0.82 });
    redChurch.position.set(-24.5, 0.02, -26.5);
    redChurch.rotation.y = 0.58;
    root.add(redChurch);

    // === F. GRAND WHITE GOTHIC CATHEDRAL + BLOSSOM PARK ===
    const parkX = 35.5, parkZ = -24.5;
    const cathedral = createWhiteGothicCathedral(mats, { detail: 'high', scale: 0.78 });
    cathedral.position.set(parkX, 0.08, parkZ);
    cathedral.rotation.y = -Math.PI * 0.42;
    root.add(cathedral);

    // V4.4 Unified 6-Tier Optimized Tree Collector (Cathedral Park + Enclosed Courtyards + Countryside)
    const bcnTreePlacements = [];
    const blossomSpots = [
      [25, -13], [31, -12], [38, -12], [44, -14],
      [25, -35], [32, -37], [40, -35], [46, -30],
    ];
    blossomSpots.forEach(([bx, bz], i) => {
      bcnTreePlacements.push({
        species: i % 3 === 0 ? 'spruce' : 'cherry',
        x: bx, y: 0, z: bz,
        scale: i % 3 === 0 ? 0.72 : 0.78,
        rotY: rand() * Math.PI * 2,
      });
    });

    // === G. DENSE WINDING-STREET-ALIGNED EUROPEAN TOWNHOUSES (Candlebark Style!) ===
    // Every townhouse marches shoulder-to-shoulder along BOTH sides of every winding street,
    // strictly tangent to the street angle, with exact collision clearance against all roads,
    // plazas, landmarks, canal & neighboring buildings!
    const placedHouses = []; // { x, z, r }

    function isClearForHouse(x, z, r) {
      // 1. Keep north of curving canal bank
      if (z > canalCenterZ(x) - 12.2 - r * 0.4) return false;
      // 2. Keep clear of Star Roundabout
      if (Math.hypot(x - rbX, z - rbZ) < 9.6 + r) return false;
      // 3. Keep clear of Civic Monument Square
      if (x > -27.2 - r * 0.5 && x < -2.2 + r * 0.5 && z > -7.8 - r * 0.5 && z < 17.0 + r * 0.5) return false;
      // 4. Keep clear of Red-Brick Gothic Church
      if (Math.hypot(x + 24.5, z + 26.5) < 11.2 + r * 0.8) return false;
      // 5. Keep clear of Grand White Gothic Cathedral Park
      if (Math.hypot(x - parkX, z - parkZ) < 15.8 + r * 0.7) return false;
      // 6. Strict clearance from all winding road segments (zero road encroachment)
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const na = nodeMap[e.a], nb = nodeMap[e.b];
        if (distToSegment(x, z, na.x, na.z, nb.x, nb.z) < e.width * 0.5 + r * 0.96) {
          return false;
        }
      }
      // 7. Strict non-overlapping house-to-house clearance (zero wall/roof z-fighting)
      for (let i = 0; i < placedHouses.length; i++) {
        const h = placedHouses[i];
        if (Math.hypot(x - h.x, z - h.z) < (r + h.r) * 1.04) return false;
      }
      return true;
    }

    // Pass 1: Primary dense facades lining BOTH sides of every urban winding street
    // === G2. V1.6 NON-RECTANGULAR EUROPEAN PERIMETER BLOCKS (BRUSSELS / CITIES: SKYLINES FABRIC) ===
    // Automatically extract every closed irregular polygon city block from the non-orthogonal
    // street graph, inset by exact road widths, and generate wall-to-wall mitered corner
    // buildings & acute-angle flatiron wedges enclosing lush private green courtyards!
    const planarBlocks = A.extractPlanarBlocks ? A.extractPlanarBlocks(nodes, edges) : [];
    let perimeterParcels = 0;
    let blockCount = 0;

    planarBlocks.forEach((face, bi) => {
      const c = face.centroid;
      // Skip the 3 dedicated Civic / Landmark faces (Monument Square, Cathedral Park, Red-Brick Churchyard)
      if (Math.hypot(c.x - (-14), c.z - 6) < 12.0) return;          // Monument Square
      if (Math.hypot(c.x - parkX, c.z - parkZ) < 15.0) return;       // White Gothic Cathedral Park
      if (Math.hypot(c.x - (-24.5), c.z - (-26.5)) < 11.5) return;   // Red-Brick Churchyard
      if (Math.abs(c.z - canalCenterZ(c.x)) < 18.0) return;          // V4.5 Skip canal water faces enclosed by bridges

      const outerPts = A.insetPolygonWithEdgeWidths(face.pts, face.widths, 0.55);
      if (!outerPts) return;

      // Gently push any corner vertex that intrudes into the Star Roundabout (rbX, rbZ) radially outward
      for (let vi = 0; vi < outerPts.length; vi++) {
        const vx = outerPts[vi].x - rbX;
        const vz = outerPts[vi].z - rbZ;
        const vd = Math.hypot(vx, vz);
        if (vd > 0.01 && vd < 8.6) {
          outerPts[vi].x = rbX + (vx / vd) * 8.8;
          outerPts[vi].z = rbZ + (vz / vd) * 8.8;
        }
      }

      const distCore = Math.hypot(c.x, c.z);
      const lodStr = distCore < 42 ? 'high' : (distCore < 68 ? 'medium' : 'low');
      const res = A.buildPerimeterBlock(mats, bm, outerPts, {
        depth: 4.5,
        minStories: distCore < 38 ? 3 : 2,
        maxStories: distCore < 38 ? 4 : 3,
        detail: lodStr,
        seed: 1620 + bi * 97,
        addCourtyardTrees: true,
        courtyardTreeCollector: bcnTreePlacements,
        orangeOnly: true,
        useCornerBuildings: true,
      });
      root.add(res.group);
      perimeterParcels += res.parcelCount;
      blockCount++;
      placedHouses.push({ x: c.x, z: c.z, r: Math.sqrt(face.area) * 0.45 });
    });

    // Pass 2: Continuous Wall-to-Wall Curving Waterfront Terraces across the Southern Canal
    const bankSpans = [
      { x0: -56, x1: -43 },
      { x0: -31, x1: -1.5 },
      { x0: 14.5, x1: 35.5 },
      { x0: 49.5, x1: 66 },
    ];
    bankSpans.forEach((span, si) => {
      const steps = Math.max(2, Math.round((span.x1 - span.x0) / 5.4));
      const depth = 4.6;
      for (let k = 0; k < steps; k++) {
        const xa = span.x0 + (k / steps) * (span.x1 - span.x0);
        const xb = span.x0 + ((k + 1) / steps) * (span.x1 - span.x0);
        const za = canalCenterZ(xa) + 12.2;
        const zb = canalCenterZ(xb) + 12.2;
        // In buildTrapezoidTownhouse, out = (uz, -ux). With xa -> xb (+X), outZ = -ux = -1 (NORTH toward canal)!
        const pOut0 = { x: xa, z: za };
        const pOut1 = { x: xb, z: zb };
        const pIn0  = { x: xa, z: za + depth };
        const pIn1  = { x: xb, z: zb + depth };
        const h = (2.8 + rand() * 1.1) * 2.35;
        const parcel = A.buildTrapezoidTownhouse(bm, pOut0, pOut1, pIn1, pIn0, h, rand, 'medium', true);
        root.add(parcel);
        perimeterParcels++;
        placedHouses.push({ x: (xa + xb) * 0.5, z: (za + zb) * 0.5 + depth * 0.5, r: 3.4 });
      }
    });

    // Pass 3: Sparse Rural Approach Cottages along outer exit roads
    edges.forEach((e) => {
      if (!e.rural) return;
      const na = nodeMap[e.a], nb = nodeMap[e.b];
      const dx = nb.x - na.x, dz = nb.z - na.z;
      const len = Math.hypot(dx, dz);
      const ux = dx / len, uz = dz / len;
      const streetAng = Math.atan2(dx, dz);
      [-1, 1].forEach((side) => {
        for (let d = 6.5; d < Math.min(18, len - 8); d += 6.0) {
          if (rand() > 0.55) continue;
          const segW = 4.6 + rand() * 1.2;
          const depth = 4.2 + rand() * 0.8;
          const height = 4.8 + rand() * 1.6;
          const r = Math.max(segW, depth) * 0.54;
          const nx = side * (-uz), nz = side * ux;
          const offset = e.width * 0.5 + depth * 0.5 + 0.65;
          const hx = na.x + ux * d + nx * offset;
          const hz = na.z + uz * d + nz * offset;
          if (isClearForHouse(hx, hz, r)) {
            const house = buildEuropeanTownhouse(bm, segW, depth, height, rand, 'low', true);
            house.position.set(hx, 0, hz);
            house.rotation.y = streetAng + (side > 0 ? Math.PI : 0);
            root.add(house);
            perimeterParcels++;
            placedHouses.push({ x: hx, z: hz, r });
          }
        }
      });
    });

    // === H. ORGANIC INNER COURTYARD TREES & COUNTRYSIDE FOREST (tree.js) ===
    // Scatter lush green trees inside irregular enclosed courtyard pockets & surrounding countryside
    const speciesPool = ['oak', 'birch', 'pine', 'oak', 'aspen'];
    let treesPlaced = 0;
    for (let attempt = 0; attempt < 520 && treesPlaced < 155; attempt++) {
      const tx = (rand() - 0.5) * 210;
      const tz = (rand() - 0.5) * 195 - 5;
      // Keep out of canal
      if (Math.abs(tz - canalCenterZ(tx)) < 13.0) continue;
      // Keep out of Monument Square & Star Roundabout
      if (Math.hypot(tx - rbX, tz - rbZ) < 11.0) continue;
      if (tx > -28 && tx < -1 && tz > -9 && tz < 18) continue;
      if (Math.hypot(tx - parkX, tz - parkZ) < 15.5) continue;
      if (Math.hypot(tx + 24.5, tz + 26.5) < 11.5) continue;

      // Keep clear of all roads & bridges
      let blocked = false;
      for (let i = 0; i < edges.length; i++) {
        const na = nodeMap[edges[i].a], nb = nodeMap[edges[i].b];
        if (distToSegment(tx, tz, na.x, na.z, nb.x, nb.z) < edges[i].width * 0.5 + 2.4) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      // Keep clear of placed houses
      for (let i = 0; i < placedHouses.length; i++) {
        if (Math.hypot(tx - placedHouses[i].x, tz - placedHouses[i].z) < placedHouses[i].r + 2.2) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const isInner = Math.hypot(tx, tz + 6) < 62;
      const sp = speciesPool[treesPlaced % speciesPool.length];
      bcnTreePlacements.push({
        species: sp,
        x: tx, y: 0, z: tz,
        scale: isInner ? (0.72 + rand() * 0.24) : (0.95 + rand() * 0.45),
        rotY: rand() * Math.PI * 2,
      });
      treesPlaced++;
    }

    if (A.createOptimizedLodForest && bcnTreePlacements.length > 0) {
      const optForest = A.createOptimizedLodForest(bcnTreePlacements, {
        name: 'Barcelona_OptimizedLodForest_V44',
        chunkSize: 60,
        seedBase: 6300,
      });
      root.add(optForest.group);
    }
    treesPlaced = bcnTreePlacements.length;

    // === I. ANIMATED MODERN VEHICLES FOLLOWING WINDING POLYLINE ROUTES ===
    function buildPolyline(nodeIds) {
      const pts = nodeIds.map((id) => nodeMap[id]);
      const segs = [];
      let total = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const dx = pts[i + 1].x - pts[i].x;
        const dz = pts[i + 1].z - pts[i].z;
        const len = Math.hypot(dx, dz);
        segs.push({ ax: pts[i].x, az: pts[i].z, bx: pts[i + 1].x, bz: pts[i + 1].z, len, acc: total, ang: Math.atan2(dx, dz) });
        total += len;
      }
      return { segs, total };
    }

    const routes = {
      ew: buildPolyline(['sw_ex', 'sw3', 'sw2', 'sq_sw', 'sq_e', 'cmid', 'rb', 'e1', 'e2', 'e3', 'e_ex']),
      ns: buildPolyline(['nw_ex', 'nw3', 'nw2', 'nw1', 'rb', 's1', 's2', 's3']),
      ne: buildPolyline(['ne_ex', 'ne2', 'ne1', 'rb', 'e1', 'se1', 'se2', 'se3']),
      westLoop: buildPolyline(['w_ex', 'w2', 'w1', 'nw2', 'n1', 'ne2', 'ec1', 'e2', 'ec2', 'ec3', 'se_ex']),
    };

    const vehicles = [];
    function spawnRouteVehicle(isBus, colorMat, route, speed, phase, laneOffset) {
      const vg = new THREE.Group();
      vg.userData.isDynamic = true;
      const len = isBus ? 4.1 : 2.0;
      const wid = isBus ? 1.28 : 1.0;
      const hgt = isBus ? 1.48 : 0.82;
      const body = new THREE.Mesh(new THREE.BoxGeometry(wid, hgt, len), colorMat);
      body.position.y = hgt * 0.5 + 0.25;
      vg.add(body);
      const win = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.04, hgt * 0.36, len * 0.78), bm.darkSlate);
      win.position.y = hgt * 0.72 + 0.25;
      vg.add(win);
      root.add(vg);
      vehicles.push({ mesh: vg, route, speed, phase, laneOffset });
    }

    spawnRouteVehicle(true,  bm.busWhite,     routes.ew,       5.2,  0.12,  0.95);
    spawnRouteVehicle(true,  bm.tramRed,      routes.ew,      -4.6,  0.58, -0.95);
    spawnRouteVehicle(true,  bm.busWhite,     routes.ns,       5.0,  0.25,  0.90);
    spawnRouteVehicle(false, bm.carColors[0], routes.ew,       6.8,  0.34,  0.95);
    spawnRouteVehicle(false, bm.carColors[1], routes.ns,      -6.4,  0.72, -0.90);
    spawnRouteVehicle(false, bm.carColors[2], routes.ne,       6.0,  0.18,  0.85);
    spawnRouteVehicle(false, bm.carColors[3], routes.westLoop, 6.2,  0.42,  0.85);
    spawnRouteVehicle(false, bm.carColors[0], routes.westLoop,-5.8,  0.80, -0.85);

    // Enable crisp shadows
    root.traverse((obj) => {
      if (obj.isMesh && obj !== canalWater && obj !== meadowMesh && obj.parent !== modernRoadNet) {
        if (obj.geometry && obj.geometry.type !== 'PlaneGeometry') {
          obj.castShadow = true;
        }
        obj.receiveShadow = true;
      }
    });

    function updateVehicles(t) {
      vehicles.forEach((v) => {
        const L = v.route.total;
        const raw = ((t * v.speed) / L + v.phase) % 1;
        const frac = raw < 0 ? raw + 1 : raw;
        const dist = frac * L;
        let seg = v.route.segs[v.route.segs.length - 1];
        for (let i = 0; i < v.route.segs.length; i++) {
          const s = v.route.segs[i];
          if (dist >= s.acc && dist <= s.acc + s.len) {
            seg = s;
            break;
          }
        }
        const localT = seg.len > 1e-4 ? (dist - seg.acc) / seg.len : 0;
        const cx = seg.ax + (seg.bx - seg.ax) * localT;
        const cz = seg.az + (seg.bz - seg.az) * localT;
        const nx = -(seg.bz - seg.az) / Math.max(1e-4, seg.len);
        const nz = (seg.bx - seg.ax) / Math.max(1e-4, seg.len);
        v.mesh.position.set(cx + nx * v.laneOffset, 0.15, cz + nz * v.laneOffset);
        v.mesh.rotation.y = v.speed >= 0 ? seg.ang : seg.ang + Math.PI;
      });
    }
    updateVehicles(0);

    return {
      group: root,
      updateVehicles,
      stats: {
        scene: 'barcelona',
        windingStreets: edges.length,
        townhouses: perimeterParcels, perimeterBlocks: blockCount,
        trees: treesPlaced,
        landmarks: 3,
      },
    };
  }

  window.MedievalAssets.createWhiteGothicCathedral = createWhiteGothicCathedral;
  window.MedievalAssets.createRedBrickGothicChurch = createRedBrickGothicChurch;
  window.MedievalAssets.createBarcelonaCourtyardBlock = createBarcelonaCourtyardBlock;
  window.MedievalAssets.createBarcelonaMedievalCity = createBarcelonaMedievalCity;
})();
