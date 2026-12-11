// ============================================================================
// js/walled_town_builder.js
// V1.3 Walled Medieval Town Builder (Built strictly on V1.2 modeling & noisy grass)
// Features:
//  - Polygonal stone city walls + 10 round crenellated wall towers
//  - Twin-banner fortified South Gatehouse + cobblestone approach road
//  - South Entrance Square Paved Plaza (matching ref 1)
//  - Central 8-Spoke Circular Radial Fountain Plaza + East Terraced Courtyard (matching ref 2)
//  - Dense street-aligned V1.2 half-timbered houses (orange / terracotta / slate roofs)
//  - Backyard gardens, low stone walls & courtyard greenery
//  - 420+ instanced tree.js mixed evergreen & golden/yellow/crimson autumn forest
// ============================================================================

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  function seededRand(seed) {
    return window.MedievalAssets.mulberry32(seed);
  }

  let _extraMats = null;
  function getExtraMats() {
    if (!_extraMats) {
      _extraMats = {
        darkSlit: new THREE.MeshStandardMaterial({ color: 0x221f1c, roughness: 0.95, metalness: 0.0 }),
        cypressGreen: new THREE.MeshStandardMaterial({ color: 0x254f2f, roughness: 0.88, metalness: 0.0 }),
        gardenSoil: new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.95, metalness: 0.0 }),
        gardenLeaf: new THREE.MeshStandardMaterial({ color: 0x4b7f36, roughness: 0.88, metalness: 0.0 }),
        benchWood: new THREE.MeshStandardMaterial({ color: 0x6e4a2e, roughness: 0.86, metalness: 0.02 }),
      };
    }
    return _extraMats;
  }

  // --------------------------------------------------------------------------
  // 0. Standalone Asset: V1.3 Flat-Crenellated Stone City Wall Segment (12m)
  // --------------------------------------------------------------------------
  function createCityWallSegment(mats, opts) {
    const o = Object.assign({
      length: 12.0,
      height: 6.2,
      thickness: 2.0,
      detail: 'high',
      scale: 1.0,
    }, opts || {});
    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);
    const L = o.length, H = o.height, T = o.thickness;

    const g = new THREE.Group();

    // Anti-float skirt
    const sub = new THREE.Mesh(
      new THREE.BoxGeometry(T + 0.44, 0.45, L + 0.1),
      mats.foundationStone
    );
    sub.position.y = -0.225;
    g.add(sub);

    // Splayed base plinth
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(T + 0.36, 1.15, L),
      mats.foundationStone
    );
    plinth.position.y = 0.575;
    g.add(plinth);

    // Main coursed ashlar wall body
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(T, H, L),
      mats.castleStone
    );
    body.position.y = H * 0.5;
    g.add(body);

    // Stone wall-walk top deck
    const walk = new THREE.Mesh(
      new THREE.BoxGeometry(T - 0.15, 0.16, L),
      mats.plazaTrim || mats.foundationStone
    );
    walk.position.y = H + 0.08;
    g.add(walk);

    // Inner low parapet curb (LOD0/LOD1)
    if (lod < 2) {
      const innerCurb = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.45, L),
        mats.foundationStone
      );
      innerCurb.position.set(-T * 0.5 + 0.14, H + 0.25, 0);
      g.add(innerCurb);
    }

    // Outer crenellated merlons
    const merlonCount = lod === 2 ? Math.max(2, Math.floor(L / 2.6)) : Math.max(3, Math.floor(L / 1.85));
    const mGeo = new THREE.BoxGeometry(0.46, 0.88, 0.96);
    for (let i = 0; i < merlonCount; i++) {
      const t = (i + 0.5) / merlonCount - 0.5;
      const m = new THREE.Mesh(mGeo, mats.castleStone);
      m.position.set(T * 0.5 - 0.22, H + 0.46, t * (L - 0.8));
      g.add(m);
    }

    // Subtle stone buttresses on outer face (LOD0)
    if (lod === 0) {
      const bCount = Math.max(2, Math.floor(L / 4.5));
      for (let i = 0; i < bCount; i++) {
        const t = (i + 0.5) / bCount - 0.5;
        const but = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, H * 0.72, 0.75),
          mats.foundationStone
        );
        but.position.set(T * 0.5 + 0.12, H * 0.36, t * (L - 2.0));
        g.add(but);
      }
    }

    g.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(g, {
      id: 'city_wall_segment',
      name: '平顶雉堞石城墙段 (12m)',
      category: 'fortification',
      detail: o.detail,
    });
  }

  // --------------------------------------------------------------------------
  // 1. Standalone Asset: Round Crenellated Stone Wall Tower
  // --------------------------------------------------------------------------
  function createWallRoundTower(mats, opts) {
    const o = Object.assign({
      radius: 2.55,
      height: 8.6,
      detail: 'high',
      scale: 1.0,
    }, opts || {});
    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);
    const segs = lod === 2 ? 10 : (lod === 1 ? 14 : 18);

    const g = new THREE.Group();
    const R = o.radius;
    const H = o.height;

    // Anti-float plinth
    const sub = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 1.12, R * 1.16, 0.5, segs),
      mats.foundationStone
    );
    sub.position.y = -0.25;
    g.add(sub);

    // Splayed base plinth
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 1.02, R * 1.12, 1.35, segs),
      mats.foundationStone
    );
    base.position.y = 0.675;
    g.add(base);

    // Main cylindrical ashlar shaft
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 0.96, R * 1.02, H - 1.35, segs),
      mats.castleStone
    );
    shaft.position.y = 1.35 + (H - 1.35) * 0.5;
    g.add(shaft);

    // Corbelled parapet crown
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 1.06, R * 0.98, 0.55, segs),
      mats.castleStone
    );
    crown.position.y = H + 0.25;
    g.add(crown);

    // Flat paved roof deck
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 0.96, R * 0.96, 0.14, segs),
      mats.plazaTrim || mats.foundationStone
    );
    deck.position.y = H + 0.48;
    g.add(deck);

    // Ring of crenellated stone merlons
    const merlonCount = lod === 2 ? 6 : 10;
    const mGeo = new THREE.BoxGeometry(0.68, 0.72, 0.42);
    for (let i = 0; i < merlonCount; i++) {
      const a = (i / merlonCount) * Math.PI * 2;
      const m = new THREE.Mesh(mGeo, mats.castleStone);
      m.position.set(Math.cos(a) * (R * 0.92), H + 0.84, Math.sin(a) * (R * 0.92));
      m.rotation.y = -a + Math.PI * 0.5;
      g.add(m);
    }

    // Arrow slits (LOD0/LOD1)
    if (lod < 2) {
      const slitGeo = new THREE.BoxGeometry(0.16, 0.82, 0.14);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        const slit = new THREE.Mesh(slitGeo, getExtraMats().darkSlit);
        slit.position.set(Math.cos(a) * (R * 0.97), H * 0.65, Math.sin(a) * (R * 0.97));
        slit.rotation.y = -a + Math.PI * 0.5;
        g.add(slit);
      }
    }

    g.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(g, {
      id: 'wall_round_tower',
      name: '城墙圆塔',
      category: 'castle',
      detail: o.detail,
    });
  }

  // --------------------------------------------------------------------------
  // 2. Standalone Asset: Twin-Banner Fortified Stone Gatehouse (Ref 1)
  // --------------------------------------------------------------------------
  function createBannerGatehouse(mats, opts) {
    const o = Object.assign({
      width: 11.6,
      depth: 6.2,
      height: 8.8,
      detail: 'high',
      scale: 1.0,
    }, opts || {});
    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);

    const g = new THREE.Group();
    const W = o.width;
    const D = o.depth;
    const H = o.height;
    const archW = 4.2;
    const archH = 4.3;
    const pierW = (W - archW) * 0.5;

    // Left & right massive flanking gate piers
    [-1, 1].forEach((s) => {
      const px = s * (archW * 0.5 + pierW * 0.5);
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(pierW + 0.25, 1.2, D + 0.25),
        mats.foundationStone
      );
      base.position.set(px, 0.6, 0);
      g.add(base);

      const pier = new THREE.Mesh(
        new THREE.BoxGeometry(pierW, H, D),
        mats.castleStone
      );
      pier.position.set(px, H * 0.5, 0);
      g.add(pier);

      // Corner buttresses on outer front
      if (lod < 2) {
        const buttress = new THREE.Mesh(
          new THREE.BoxGeometry(0.75, H * 0.85, 0.55),
          mats.foundationStone
        );
        buttress.position.set(s * (W * 0.5 - 0.35), H * 0.425, D * 0.5 + 0.15);
        g.add(buttress);
      }
    });

    // Overhead bridge chamber spanning the archway
    const bridgeH = H - archH;
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(archW + 0.2, bridgeH, D - 0.15),
      mats.castleStone
    );
    bridge.position.set(0, archH + bridgeH * 0.5, 0);
    g.add(bridge);

    // Recessed arch keystone frame & dark portcullis grille
    const archTrim = new THREE.Mesh(
      new THREE.BoxGeometry(archW + 0.55, 0.55, D + 0.25),
      mats.foundationStone
    );
    archTrim.position.set(0, archH + 0.15, 0);
    g.add(archTrim);

    // Recessed arch ceiling shadow
    const vaultDark = new THREE.Mesh(
      new THREE.BoxGeometry(archW - 0.08, 0.25, D - 0.3),
      getExtraMats().darkSlit
    );
    vaultDark.position.set(0, archH - 0.12, 0);
    g.add(vaultDark);

    // Raised wooden portcullis bars near top of arch
    if (lod < 2) {
      const barMat = mats.timberDark;
      for (let i = -3; i <= 3; i++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.25, 0.10), barMat);
        bar.position.set(i * 0.52, archH - 0.65, D * 0.35);
        g.add(bar);
      }
      const crossBar = new THREE.Mesh(new THREE.BoxGeometry(archW - 0.2, 0.14, 0.12), barMat);
      crossBar.position.set(0, archH - 0.85, D * 0.35);
      g.add(crossBar);
    }

    // Flat paved rooftop deck
    const roofDeck = new THREE.Mesh(
      new THREE.BoxGeometry(W - 0.4, 0.18, D - 0.4),
      mats.plazaTrim || mats.foundationStone
    );
    roofDeck.position.set(0, H + 0.08, 0);
    g.add(roofDeck);

    // Crenellated battlements all around the top
    const merlonGeo = new THREE.BoxGeometry(0.92, 0.88, 0.48);
    const frontCount = lod === 2 ? 5 : 8;
    for (let i = 0; i < frontCount; i++) {
      const mx = -W * 0.44 + (i / (frontCount - 1)) * (W * 0.88);
      [-1, 1].forEach((sz) => {
        const m = new THREE.Mesh(merlonGeo, mats.castleStone);
        m.position.set(mx, H + 0.48, sz * (D * 0.5 - 0.22));
        g.add(m);
      });
    }
    // Side merlons
    const sideCount = 3;
    for (let i = 0; i < sideCount; i++) {
      const mz = -D * 0.32 + (i / (sideCount - 1)) * (D * 0.64);
      [-1, 1].forEach((sx) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.88, 0.92), mats.castleStone);
        m.position.set(sx * (W * 0.5 - 0.22), H + 0.48, mz);
        g.add(m);
      });
    }

    // Twin Royal-Blue Heraldic Banners on the front face (iconic Ref 1 detail!)
    const bannerMat = mats.bannerBlue || mats.awningBlue;
    [-1, 1].forEach((s) => {
      const bx = s * (archW * 0.5 + pierW * 0.48);
      const rod = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.12, 0.12), mats.timberDark);
      rod.position.set(bx, H * 0.78, D * 0.5 + 0.14);
      g.add(rod);

      const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.75, 0.06), bannerMat);
      cloth.position.set(bx, H * 0.78 - 1.42, D * 0.5 + 0.16);
      g.add(cloth);

      // Subtle gold emblem strip on banner
      const emblem = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.08), mats.goldMetal);
      emblem.position.set(bx, H * 0.78 - 1.15, D * 0.5 + 0.18);
      emblem.rotation.z = Math.PI * 0.25;
      g.add(emblem);
    });

    // Upper arrow-slit windows
    if (lod < 2) {
      [-1.1, 0, 1.1].forEach((wx) => {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.75, 0.15), getExtraMats().darkSlit);
        w.position.set(wx, H * 0.76, D * 0.5 + 0.02);
        g.add(w);
      });
    }

    g.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(g, {
      id: 'banner_gatehouse',
      name: '双旗石城门',
      category: 'castle',
      detail: o.detail,
    });
  }

  // --------------------------------------------------------------------------
  // 3. Standalone Asset: 8-Spoke Circular Radial Fountain Plaza (Ref 2)
  // --------------------------------------------------------------------------
  function createRadialFountainPlaza(mats, opts) {
    const o = Object.assign({
      radius: 14.5,
      includeTrees: true,
      detail: 'high',
      scale: 1.0,
    }, opts || {});
    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);
    const R = o.radius;

    const g = new THREE.Group();

    // Outer circular stone apron
    const apronMat = mats.plazaPaving.clone();
    if (apronMat.map) {
      apronMat.map = apronMat.map.clone();
      apronMat.map.needsUpdate = true;
      apronMat.map.repeat.set(6, 6);
    }
    const baseDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(R, R + 0.2, 0.16, 48),
      apronMat
    );
    baseDisc.position.y = 0.08;
    baseDisc.receiveShadow = true;
    g.add(baseDisc);

    // Contrasting outer circular stone curb ring
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(R - 0.65, R - 0.06, 48),
      mats.plazaTrim
    );
    outerRing.rotation.x = -Math.PI * 0.5;
    outerRing.position.y = 0.175;
    outerRing.receiveShadow = true;
    g.add(outerRing);

    // Mid promenade ring
    const midRing = new THREE.Mesh(
      new THREE.RingGeometry(R * 0.76, R * 0.79, 48),
      mats.plazaTrim
    );
    midRing.rotation.x = -Math.PI * 0.5;
    midRing.position.y = 0.176;
    midRing.receiveShadow = true;
    g.add(midRing);

    // Inner fountain surround ring
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(3.4, 3.95, 36),
      mats.plazaTrim
    );
    innerRing.rotation.x = -Math.PI * 0.5;
    innerRing.position.y = 0.178;
    innerRing.receiveShadow = true;
    g.add(innerRing);

    // 8 Radial stone spokes (signature pattern of Ref 2!)
    const spokeLen = R - 3.9;
    const spokeGeo = new THREE.BoxGeometry(0.42, 0.04, spokeLen);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, mats.plazaTrim);
      spoke.position.set(
        Math.sin(a) * (3.9 + spokeLen * 0.5),
        0.17,
        Math.cos(a) * (3.9 + spokeLen * 0.5)
      );
      spoke.rotation.y = a;
      spoke.receiveShadow = true;
      g.add(spoke);
    }

    // Grand central tiered stone fountain with deep dark-blue water
    const basinOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(3.15, 3.35, 0.72, 24),
      mats.castleStone
    );
    basinOuter.position.y = 0.50;
    g.add(basinOuter);

    const basinRim = new THREE.Mesh(
      new THREE.TorusGeometry(3.05, 0.18, 8, 28),
      mats.plazaTrim
    );
    basinRim.rotation.x = Math.PI * 0.5;
    basinRim.position.y = 0.88;
    g.add(basinRim);

    const waterLower = new THREE.Mesh(
      new THREE.CylinderGeometry(2.88, 2.88, 0.12, 24),
      mats.fountainWaterDeep || mats.water
    );
    waterLower.position.y = 0.84;
    g.add(waterLower);

    // Inner tier pedestal & upper bowl
    const ped1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 1.15, 1.35, 14),
      mats.castleStone
    );
    ped1.position.y = 1.25;
    g.add(ped1);

    const upperBowl = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.05, 0.42, 18),
      mats.plazaTrim
    );
    upperBowl.position.y = 1.98;
    g.add(upperBowl);

    const waterUpper = new THREE.Mesh(
      new THREE.CylinderGeometry(1.36, 1.36, 0.08, 18),
      mats.fountainWaterDeep || mats.water
    );
    waterUpper.position.y = 2.18;
    g.add(waterUpper);

    const finial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.46, 1.05, 10),
      mats.castleStone
    );
    finial.position.y = 2.65;
    g.add(finial);

    // 8 Perimeter wooden market benches / stalls & planter shrubs (LOD0/LOD1)
    if (lod < 2) {
      const benchMat = getExtraMats().benchWood;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const br = R * 0.86;
        // Curved-feel wooden bench / market table
        const bench = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.52, 0.82), benchMat);
        bench.position.set(Math.sin(a) * br, 0.42, Math.cos(a) * br);
        bench.rotation.y = a;
        g.add(bench);

        // Small terracotta/stone planter & cypress or golden shrub at spoke midpoints
        const sa = (i / 8) * Math.PI * 2;
        const sr = R * 0.56;
        if (i % 2 === 0) {
          const planter = new THREE.Mesh(
            new THREE.CylinderGeometry(0.55, 0.64, 0.42, 10),
            mats.foundationStone
          );
          planter.position.set(Math.sin(sa) * sr, 0.36, Math.cos(sa) * sr);
          g.add(planter);

          const bush = new THREE.Mesh(
            new THREE.ConeGeometry(0.46, 1.55, 7),
            getExtraMats().cypressGreen
          );
          bush.position.set(Math.sin(sa) * sr, 1.28, Math.cos(sa) * sr);
          g.add(bush);
        } else if (o.includeTrees && window.MedievalAssets.createStylizedShrub) {
          const shrub = window.MedievalAssets.createStylizedShrub({
            seed: 700 + i * 19,
            radius: 0.72,
            height: 0.95,
          });
          shrub.position.set(Math.sin(sa) * (R * 0.92), 0.16, Math.cos(sa) * (R * 0.92));
          g.add(shrub);
        }
      }
    }

    g.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(g, {
      id: 'radial_fountain_plaza',
      name: '圆形放射喷泉广场',
      category: 'road',
      detail: o.detail,
    });
  }

  // --------------------------------------------------------------------------
  // Geometry helpers for walled town placement
  // --------------------------------------------------------------------------
  function pointInPolygon(x, z, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], zi = poly[i][1];
      const xj = poly[j][0], zj = poly[j][1];
      const intersect = ((zi > z) !== (zj > z)) &&
        (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function distPointToSeg(px, pz, x1, z1, x2, z2) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-6) return Math.hypot(px - x1, pz - z1);
    let t = ((px - x1) * dx + (pz - z1) * dz) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
  }

  function distToPolyBoundary(px, pz, poly) {
    let minD = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const d = distPointToSeg(px, pz, a[0], a[1], b[0], b[1]);
      if (d < minD) minD = d;
    }
    return minD;
  }

  // Build flat crenellated stone curtain wall segment between (x1,z1) and (x2,z2)
  function buildStoneWallSegment(mats, x1, z1, x2, z2, height, thickness) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) return new THREE.Group();

    const g = new THREE.Group();
    const angle = Math.atan2(dx, dz);

    // Base plinth
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(thickness + 0.36, 1.15, len),
      mats.foundationStone
    );
    plinth.position.y = 0.575;
    g.add(plinth);

    // Main wall body
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(thickness, height, len),
      mats.castleStone
    );
    body.position.y = height * 0.5;
    g.add(body);

    // Stone wall-walk top
    const walk = new THREE.Mesh(
      new THREE.BoxGeometry(thickness - 0.15, 0.16, len),
      mats.plazaTrim || mats.foundationStone
    );
    walk.position.y = height + 0.08;
    g.add(walk);

    // Crenellated merlons along outer edge
    const merlonCount = Math.max(2, Math.floor(len / 1.85));
    const mGeo = new THREE.BoxGeometry(0.46, 0.85, 0.96);
    for (let i = 0; i < merlonCount; i++) {
      const t = (i + 0.5) / merlonCount - 0.5;
      const m = new THREE.Mesh(mGeo, mats.castleStone);
      m.position.set(thickness * 0.5 - 0.22, height + 0.45, t * (len - 0.8));
      g.add(m);
    }

    g.position.set((x1 + x2) * 0.5, 0, (z1 + z2) * 0.5);
    g.rotation.y = angle;
    return g;
  }

  // Build pale cobblestone street ribbon from (x1,z1) to (x2,z2)
  function buildCobbleStreet(mats, x1, z1, x2, z2, width, yOffset) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) return null;

    const tex = window.MedievalAssets.createFlagstonePathTexture({
      size: 512,
      seed: Math.floor((x1 * 13 + z2 * 29) & 1023) + 101,
    });
    tex.repeat.set(1.0, Math.max(1, len / (width * 1.05)));

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      color: 0xf4efe6,
      roughness: 0.90,
      metalness: 0.02,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, len), mat);
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.rotation.z = -Math.atan2(dx, dz);
    mesh.position.set((x1 + x2) * 0.5, yOffset || 0.06, (z1 + z2) * 0.5);
    mesh.receiveShadow = true;
    return mesh;
  }

  // --------------------------------------------------------------------------
  // 4. Master Scene Assembly: Walled Medieval Town (V1.3)
  // --------------------------------------------------------------------------
  function createWalledMedievalTown(mats, opts) {
    const A = window.MedievalAssets;
    const rand = seededRand(1307);
    const root = new THREE.Group();
    root.name = 'walled_medieval_town_v13';

    // === A. GROUND: Rich V1.2 Painterly Noisy Grass + World-Space FBM Color Gradients ===
    const grassTex = A.createNoisyGrassTexture({
      size: 1024,
      repeat: 22,
      seed: 404,
      withBlades: true,
    });
    const groundGeo = new THREE.PlaneGeometry(250, 250, 120, 120);
    groundGeo.rotateX(-Math.PI * 0.5);

    // Smooth value noise for organic sunlit / mossy meadow gradients (eliminates flat green floor!)
    function gHash(ix, iz) {
      const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
      return n - Math.floor(n);
    }
    function gNoise(x, z) {
      const ix = Math.floor(x), iz = Math.floor(z);
      const fx = x - ix, fz = z - iz;
      const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
      const a = gHash(ix, iz), b = gHash(ix + 1, iz);
      const c = gHash(ix, iz + 1), d = gHash(ix + 1, iz + 1);
      return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
    }
    function gFbm(x, z) {
      return gNoise(x * 0.035, z * 0.035) * 0.52 +
             gNoise(x * 0.095 + 17.3, z * 0.095 - 9.1) * 0.31 +
             gNoise(x * 0.22 - 5.4, z * 0.22 + 12.7) * 0.17;
    }

    const gPos = groundGeo.attributes.position;
    const gColors = new Float32Array(gPos.count * 3);
    const tmpCol = new THREE.Color();
    for (let i = 0; i < gPos.count; i++) {
      const gx = gPos.getX(i);
      const gz = gPos.getZ(i);
      const distFromTown = Math.max(0, Math.hypot(gx, gz - 6) - 66);
      const hill = distFromTown > 0
        ? Math.min(5.5, (distFromTown / 38) * (1.2 + Math.sin(gx * 0.045) * 0.8 + Math.cos(gz * 0.04) * 0.7))
        : 0;
      gPos.setY(i, hill);

      // Rich painterly tonal tinting: sunlit golden-meadow <-> fresh grass <-> cool moss shadow
      const f = gFbm(gx, gz);
      const f2 = gNoise(gx * 0.14 + 31, gz * 0.14 - 19);
      let r, g, b;
      if (f < 0.42) {
        // Cool deep mossy grass patches
        const t = f / 0.42;
        r = 0.74 + t * 0.18;
        g = 0.84 + t * 0.12;
        b = 0.76 + t * 0.12;
      } else if (f < 0.68) {
        // Vibrant meadow green
        const t = (f - 0.42) / 0.26;
        r = 0.92 + t * 0.14;
        g = 0.96 + t * 0.06;
        b = 0.88 - t * 0.08;
      } else {
        // Warm sunlit golden-ochre meadow highlights
        const t = Math.min(1, (f - 0.68) / 0.32);
        r = 1.06 + t * 0.10;
        g = 1.02 + t * 0.02;
        b = 0.80 - t * 0.10;
      }
      // Subtle micro warm/cool variation
      r += (f2 - 0.5) * 0.09;
      g += (f2 - 0.5) * 0.06;
      tmpCol.setRGB(Math.min(1.2, r), Math.min(1.15, g), Math.max(0.55, b));
      if (tmpCol.convertSRGBToLinear) tmpCol.convertSRGBToLinear();
      gColors[i * 3] = tmpCol.r;
      gColors[i * 3 + 1] = tmpCol.g;
      gColors[i * 3 + 2] = tmpCol.b;
    }
    groundGeo.setAttribute('color', new THREE.BufferAttribute(gColors, 3));
    groundGeo.computeVertexNormals();

    const groundMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      vertexColors: true,
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.0,
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.receiveShadow = true;
    root.add(groundMesh);

    // Helper to query terrain height at (x, z)
    function sampleGroundY(gx, gz) {
      const distFromTown = Math.max(0, Math.hypot(gx, gz - 6) - 66);
      if (distFromTown <= 0) return 0;
      return Math.min(5.5, (distFromTown / 38) * (1.2 + Math.sin(gx * 0.045) * 0.8 + Math.cos(gz * 0.04) * 0.7));
    }

    // === B. POLYGONAL STONE CITY WALL RING + ROUND TOWERS + BANNER GATEHOUSE ===
    // Counter-clockwise polygon enclosing the town (south wall at z = +46)
    const wallPoly = [
      [-18, 46],   // 0: South-West of gate
      [-38, 44],   // 1: South-West corner
      [-47, 26],   // 2: West-South
      [-47, -6],   // 3: West-Mid
      [-41, -34],  // 4: North-West
      [-14, -45],  // 5: North-West-Mid
      [18, -45],   // 6: North-East-Mid
      [44, -32],   // 7: North-East
      [48, 2],     // 8: East-Mid
      [44, 34],    // 9: South-East corner
      [20, 46],    // 10: South-East of gate
    ];

    const wallsGroup = new THREE.Group();
    wallsGroup.name = 'city_walls';
    const wallH = 6.2;
    const wallT = 2.0;

    // Build wall segments along polygon (skipping the gate opening between v10 and v0)
    for (let i = 0; i < wallPoly.length - 1; i++) {
      const a = wallPoly[i];
      const b = wallPoly[i + 1];
      wallsGroup.add(buildStoneWallSegment(mats, a[0], a[1], b[0], b[1], wallH, wallT));
    }
    // Connect South-West wall v0 [-18,46] -> gate west edge [-5.6, 46]
    wallsGroup.add(buildStoneWallSegment(mats, -18, 46, -5.6, 46, wallH, wallT));
    // Connect gate east edge [5.6, 46] -> South-East wall v10 [20, 46]
    wallsGroup.add(buildStoneWallSegment(mats, 5.6, 46, 20, 46, wallH, wallT));

    // Place Round Crenellated Stone Towers at every polygon vertex!
    wallPoly.forEach(([tx, tz]) => {
      const tower = createWallRoundTower(mats, {
        radius: 2.65,
        height: 8.6,
        detail: 'medium',
      });
      tower.position.set(tx, 0, tz);
      wallsGroup.add(tower);
    });

    // Place Grand Twin-Banner Stone Gatehouse at South center (0, 46)
    const gatehouse = createBannerGatehouse(mats, {
      width: 11.8,
      depth: 6.4,
      height: 8.9,
      detail: 'high',
    });
    gatehouse.position.set(0, 0, 46);
    wallsGroup.add(gatehouse);
    root.add(wallsGroup);

    // === C. SOUTH ENTRANCE SQUARE PLAZA (Ref 1) ===
    const gatePlazaGroup = new THREE.Group();
    const gpW = 24.5;
    const gpD = 21.5;
    const gpZ = 31.8;

    const gpMat = mats.plazaPaving.clone();
    if (gpMat.map) {
      gpMat.map = gpMat.map.clone();
      gpMat.map.needsUpdate = true;
      gpMat.map.repeat.set(5, 4.4);
    }
    const gpSlab = new THREE.Mesh(new THREE.BoxGeometry(gpW, 0.16, gpD), gpMat);
    gpSlab.position.set(0, 0.08, gpZ);
    gpSlab.receiveShadow = true;
    gatePlazaGroup.add(gpSlab);

    // Crisp stone border trim around Square Plaza
    const trimH = 0.22;
    [
      [0, gpZ - gpD * 0.5, gpW + 0.5, 0.55],
      [0, gpZ + gpD * 0.5, gpW + 0.5, 0.55],
      [-gpW * 0.5, gpZ, 0.55, gpD + 0.5],
      [gpW * 0.5, gpZ, 0.55, gpD + 0.5],
    ].forEach(([bx, bz, bw, bd]) => {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(bw, trimH, bd), mats.plazaTrim);
      curb.position.set(bx, trimH * 0.5, bz);
      curb.receiveShadow = true;
      gatePlazaGroup.add(curb);
    });

    // Central stone medallion + 4 symmetrical planters & slender cypresses (Ref 1 details!)
    const gpMedallion = new THREE.Mesh(
      new THREE.CylinderGeometry(2.3, 2.4, 0.06, 24),
      mats.plazaTrim
    );
    gpMedallion.position.set(0, 0.18, gpZ);
    gpMedallion.receiveShadow = true;
    gatePlazaGroup.add(gpMedallion);

    [[-5.8, gpZ - 4.4], [5.8, gpZ - 4.4], [-5.8, gpZ + 4.4], [5.8, gpZ + 4.4]].forEach(([px, pz]) => {
      const planter = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.42, 12), mats.foundationStone);
      planter.position.set(px, 0.32, pz);
      gatePlazaGroup.add(planter);
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.08, 12), getExtraMats().gardenSoil);
      soil.position.set(px, 0.52, pz);
      gatePlazaGroup.add(soil);
    });
    [[-3.2, gpZ - 2.2], [3.2, gpZ + 2.2]].forEach(([cx, cz]) => {
      const cyp = new THREE.Mesh(new THREE.ConeGeometry(0.52, 2.6, 7), getExtraMats().cypressGreen);
      cyp.position.set(cx, 1.45, cz);
      gatePlazaGroup.add(cyp);
    });
    root.add(gatePlazaGroup);

    // === D. CENTRAL CIRCULAR RADIAL FOUNTAIN PLAZA (Ref 2) ===
    const circPlazaX = 0;
    const circPlazaZ = -3.5;
    const circPlazaR = 14.5;
    const radialPlaza = createRadialFountainPlaza(mats, {
      radius: circPlazaR,
      includeTrees: true,
      detail: 'high',
    });
    radialPlaza.position.set(circPlazaX, 0, circPlazaZ);
    root.add(radialPlaza);

    // === E. EAST TERRACED COURTYARD PLAZA (Right side of Ref 2) ===
    const eastPlazaGroup = new THREE.Group();
    const epX = 27.5;
    const epZ = -3.5;
    const epW = 15.5;
    const epD = 18.5;

    // Connecting wide stone terrace walkway between Circular Plaza & East Courtyard
    const connWalk = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.17, 7.6), mats.plazaPaving);
    connWalk.position.set(16.2, 0.085, epZ);
    connWalk.receiveShadow = true;
    eastPlazaGroup.add(connWalk);

    const epSlab = new THREE.Mesh(new THREE.BoxGeometry(epW, 0.17, epD), gpMat);
    epSlab.position.set(epX, 0.085, epZ);
    epSlab.receiveShadow = true;
    eastPlazaGroup.add(epSlab);

    // Second circular dark-water fountain in East Courtyard
    const efOuter = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.55, 0.68, 22), mats.castleStone);
    efOuter.position.set(epX, 0.50, epZ);
    eastPlazaGroup.add(efOuter);
    const efRim = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.14, 8, 24), mats.plazaTrim);
    efRim.rotation.x = Math.PI * 0.5;
    efRim.position.set(epX, 0.85, epZ);
    eastPlazaGroup.add(efRim);
    const efWater = new THREE.Mesh(new THREE.CylinderGeometry(2.12, 2.12, 0.10, 22), mats.fountainWaterDeep);
    efWater.position.set(epX, 0.82, epZ);
    eastPlazaGroup.add(efWater);
    const efSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.55, 1.15, 10), mats.plazaTrim);
    efSpire.position.set(epX, 1.15, epZ);
    eastPlazaGroup.add(efSpire);

    // Symmetrical semicircular planters
    [-4.8, 4.8].forEach((dz) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.42, 12), mats.foundationStone);
      p.position.set(epX, 0.34, epZ + dz);
      eastPlazaGroup.add(p);
    });
    root.add(eastPlazaGroup);

    // === F. NON-OVERLAPPING ROAD NETWORK GRAPH (Zero Overlap + Natural Flagstone<->Dirt Transitions) ===
    const roadNodes = [
      // South approach road + natural branching dirt country trails outside gate!
      { id: 'app_s',    x: -1.5, z: 112.0 },
      { id: 'app_fork', x: -0.9, z: 76.0 },
      { id: 'dirt_w',   x: -36.0, z: 86.0 },
      { id: 'dirt_e',   x: 34.0,  z: 84.0 },
      { id: 'gate_in',  x: 0.0,   z: 42.2 },

      // Plaza connector nodes
      { id: 'gp_n',     x: 0.0,   z: 21.0 },
      { id: 'cp_s',     x: 0.0,   z: 10.6 },
      { id: 'cp_n',     x: 0.0,   z: -17.6 },
      { id: 'cp_w',     x: -14.2, z: -3.5 },
      { id: 'cp_nw',    x: -10.0, z: -13.5 },
      { id: 'cp_ne',    x: 10.2,  z: -13.5 },
      { id: 'cp_sw',    x: -10.5, z: 6.5 },
      { id: 'cp_se',    x: 10.5,  z: 6.5 },

      // Clean shared interior junction hubs (NO crossing overlaps!)
      { id: 'n_end',    x: 0.0,   z: -41.0 },
      { id: 'w_end',    x: -42.5, z: -3.5 },
      { id: 'nw_hub',   x: -23.5, z: -22.8 },
      { id: 'nw_end',   x: -35.8, z: -32.2 },
      { id: 'nw_n',     x: -12.8, z: -34.0 },
      { id: 'ne_hub',   x: 23.5,  z: -21.5 },
      { id: 'ne_end',   x: 36.5,  z: -29.5 },
      { id: 'ne_e',     x: 38.5,  z: -14.5 },
      { id: 'sw_hub',   x: -23.0, z: 20.5 },
      { id: 'sw_end',   x: -38.0, z: 33.8 },
      { id: 'se_hub',   x: 23.2,  z: 19.5 },
      { id: 'se_end',   x: 38.5,  z: 31.0 },
      { id: 'e_in',     x: 35.0,  z: -3.5 },
      { id: 'e_end',    x: 44.5,  z: -3.5 },
    ];

    const roadEdges = [
      // South approach cobblestone + 2 natural dirt country forks
      { a: 'app_s',    b: 'app_fork', width: 5.0, type: 'flagstone', align: false },
      { a: 'app_fork', b: 'gate_in',  width: 5.0, type: 'flagstone', align: false },
      { a: 'app_fork', b: 'dirt_w',   width: 3.4, type: 'dirt',      align: false },
      { a: 'app_fork', b: 'dirt_e',   width: 3.2, type: 'dirt',      align: false },

      // Internal radiating cobblestone streets (connected cleanly at hubs -> zero overlap!)
      { a: 'gp_n',   b: 'cp_s',   width: 5.2, type: 'flagstone', align: true },
      { a: 'cp_n',   b: 'n_end',  width: 4.6, type: 'flagstone', align: true },
      { a: 'cp_w',   b: 'w_end',  width: 4.5, type: 'flagstone', align: true },

      { a: 'cp_nw',  b: 'nw_hub', width: 4.4, type: 'flagstone', align: true },
      { a: 'nw_hub', b: 'nw_end', width: 4.2, type: 'flagstone', align: true },
      { a: 'nw_hub', b: 'nw_n',   width: 3.8, type: 'flagstone', align: true },

      { a: 'cp_ne',  b: 'ne_hub', width: 4.4, type: 'flagstone', align: true },
      { a: 'ne_hub', b: 'ne_end', width: 4.2, type: 'flagstone', align: true },
      { a: 'ne_hub', b: 'ne_e',   width: 3.8, type: 'flagstone', align: true },

      { a: 'cp_sw',  b: 'sw_hub', width: 4.4, type: 'flagstone', align: true },
      { a: 'sw_hub', b: 'sw_end', width: 4.2, type: 'flagstone', align: true },

      { a: 'cp_se',  b: 'se_hub', width: 4.4, type: 'flagstone', align: true },
      { a: 'se_hub', b: 'se_end', width: 4.2, type: 'flagstone', align: true },

      { a: 'e_in',   b: 'e_end',  width: 4.2, type: 'flagstone', align: false },
    ];

    const roadNetGroup = A.createRoadNetwork(mats, { nodes: roadNodes, edges: roadEdges }, {
      yOffset: 0.065,
      scatterTransitionStones: true,
      seed: 1309,
      detail: 'high',
    });
    root.add(roadNetGroup);

    // Flatten edges into urbanStreets array for house alignment & clearance checks
    const nodeLookup = new Map(roadNodes.map((n) => [n.id, n]));
    const urbanStreets = roadEdges.map((e) => {
      const na = nodeLookup.get(e.a);
      const nb = nodeLookup.get(e.b);
      return { x1: na.x, z1: na.z, x2: nb.x, z2: nb.z, w: e.width, align: e.align };
    });

    // === G. DENSE STREET-ALIGNED V1.2 HALF-TIMBERED HOUSES ===
    const housesGroup = new THREE.Group();
    housesGroup.name = 'street_aligned_houses';
    const placedFootprints = []; // { x, z, r }

    function canPlaceBuilding(x, z, r) {
      // 1. Must be safely inside city wall polygon (with clearance for wall & towers)
      if (!pointInPolygon(x, z, wallPoly)) return false;
      if (distToPolyBoundary(x, z, wallPoly) < r + 2.6) return false;

      // 2. Must not overlap Square Gate Plaza
      if (Math.abs(x) < gpW * 0.5 + r * 0.72 && Math.abs(z - gpZ) < gpD * 0.5 + r * 0.72) {
        return false;
      }

      // 3. Must not overlap Circular Radial Plaza
      if (Math.hypot(x - circPlazaX, z - circPlazaZ) < circPlazaR + r * 0.72) {
        return false;
      }

      // 4. Must not overlap East Terraced Courtyard or its connecting terrace
      if (Math.abs(x - epX) < epW * 0.5 + r * 0.72 && Math.abs(z - epZ) < epD * 0.5 + r * 0.72) {
        return false;
      }
      if (x > 11 && x < 22 && Math.abs(z - epZ) < 4.2 + r * 0.72) {
        return false;
      }

      // 5. Must not overlap any urban street carriageway
      for (let i = 0; i < urbanStreets.length; i++) {
        const st = urbanStreets[i];
        const d = distPointToSeg(x, z, st.x1, st.z1, st.x2, st.z2);
        if (d < st.w * 0.5 + r * 0.58) return false;
      }

      // 6. Must not overlap already placed houses
      for (let i = 0; i < placedFootprints.length; i++) {
        const p = placedFootprints[i];
        if (Math.hypot(x - p.x, z - p.z) < r + p.r - 0.65) return false;
      }
      return true;
    }

    function pickRoofStyle() {
      const v = rand();
      if (v < 0.62) return 'orange';
      if (v < 0.82) return 'terracotta';
      return 'slate';
    }

    function spawnTownHouse(x, z, rotY, preferLarge) {
      const roofStyle = pickRoofStyle();
      const roll = rand();
      let house;
      let footprintR;

      if (preferLarge && roll < 0.36) {
        house = A.createMerchantTownhouse(mats, {
          roofStyle,
          detail: 'medium',
          scale: 0.92 + rand() * 0.14,
        });
        footprintR = 3.55;
      } else if (preferLarge && roll < 0.56) {
        house = A.createLManor(mats, {
          roofStyle,
          detail: 'medium',
          scale: 0.82 + rand() * 0.12,
        });
        footprintR = 4.35;
      } else {
        const w = 3.7 + rand() * 1.1;
        const l = 5.0 + rand() * 1.6;
        house = A.createHalfTimberHouse(mats, {
          width: w,
          length: l,
          dormers: rand() > 0.35 ? 2 : 1,
          dormerSide: rand() > 0.5 ? 1 : -1,
          chimneys: rand() > 0.25 ? 1 : 0,
          hasAwning: rand() > 0.58,
          hasBarrels: rand() > 0.45,
          roofStyle,
          detail: 'medium',
          scale: 0.92 + rand() * 0.16,
        });
        footprintR = Math.max(w, l) * 0.46;
      }

      if (!canPlaceBuilding(x, z, footprintR)) return false;

      house.position.set(x, 0, z);
      house.rotation.y = rotY;
      housesGroup.add(house);
      placedFootprints.push({ x, z, r: footprintR });
      return true;
    }

    // 1) Ring of hero houses framing the Circular Radial Plaza (Ref 2!)
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + 0.12;
      const dist = circPlazaR + 3.45;
      const hx = circPlazaX + Math.sin(a) * dist;
      const hz = circPlazaZ + Math.cos(a) * dist;
      // Face inward toward the fountain
      spawnTownHouse(hx, hz, a + Math.PI, true);
    }

    // 2) Hero houses framing the Square Gate Plaza (Left, Right, North edges — Ref 1!)
    // Left edge (x = -15.6)
    for (let z = 21.5; z <= 41.0; z += 4.7) {
      spawnTownHouse(-15.8, z, Math.PI * 0.5, true);
    }
    // Right edge (x = +15.6)
    for (let z = 21.5; z <= 41.0; z += 4.7) {
      spawnTownHouse(15.8, z, -Math.PI * 0.5, true);
    }
    // North edge flanking the avenue to Circular Plaza
    [-9.2, 9.2].forEach((hx) => {
      spawnTownHouse(hx, 17.6, 0, true);
    });

    // 3) Strict shoulder-to-shoulder marching along BOTH sides of every urban street
    urbanStreets.forEach((st) => {
      if (!st.align) return;
      const dx = st.x2 - st.x1;
      const dz = st.z2 - st.z1;
      const len = Math.hypot(dx, dz);
      const ux = dx / len;
      const uz = dz / len;
      // Normal perpendicular to street
      const nx = -uz;
      const nz = ux;
      const streetAngle = Math.atan2(dx, dz);

      const step = 4.7;
      for (let d = 2.0; d <= len - 1.5; d += step) {
        const cx = st.x1 + ux * d;
        const cz = st.z1 + uz * d;
        [-1, 1].forEach((side) => {
          const offset = st.w * 0.5 + 3.15;
          const hx = cx + nx * side * offset;
          const hz = cz + nz * side * offset;
          // Align roof ridge parallel to street, facade facing street
          const rotY = streetAngle + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
          spawnTownHouse(hx, hz, rotY, false);
        });
      }
    });

    // 4) Second-row infill houses tucked into deep urban blocks (creating dense medieval clusters!)
    for (let attempt = 0; attempt < 420; attempt++) {
      const hx = (rand() - 0.5) * 86;
      const hz = (rand() - 0.5) * 84;
      // Find nearest street to align orientation cleanly
      let bestAngle = 0;
      let bestDist = Infinity;
      for (let i = 0; i < urbanStreets.length; i++) {
        const st = urbanStreets[i];
        const d = distPointToSeg(hx, hz, st.x1, st.z1, st.x2, st.z2);
        if (d < bestDist) {
          bestDist = d;
          bestAngle = Math.atan2(st.x2 - st.x1, st.z2 - st.z1);
        }
      }
      if (bestDist < 16.5) {
        const rot = bestAngle + (rand() > 0.5 ? 0 : Math.PI * 0.5);
        spawnTownHouse(hx, hz, rot, false);
      }
    }

    root.add(housesGroup);

    // === H. BACKYARD GARDENS, STONE YARD WALLS & COURTYARD GREENERY ===
    const gardensGroup = new THREE.Group();
    gardensGroup.name = 'backyard_gardens';

    // Scatter stylized shrubs, small garden plots & courtyard trees in open interior pockets
    const courtyardTreeSpots = [];
    for (let i = 0; i < 140; i++) {
      const gx = (rand() - 0.5) * 84;
      const gz = (rand() - 0.5) * 82;
      if (!canPlaceBuilding(gx, gz, 1.35)) continue;

      if (i % 5 === 0) {
        // Neat medieval kitchen-garden stone border + soil bed
        const bed = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, 0.16, 1.6),
          mats.foundationStone
        );
        bed.position.set(gx, 0.08, gz);
        bed.rotation.y = rand() * Math.PI;
        gardensGroup.add(bed);
        const greens = new THREE.Mesh(
          new THREE.BoxGeometry(2.0, 0.14, 1.2),
          getExtraMats().gardenLeaf
        );
        greens.position.set(gx, 0.18, gz);
        greens.rotation.y = bed.rotation.y;
        gardensGroup.add(greens);
        placedFootprints.push({ x: gx, z: gz, r: 1.5 });
      } else if (i % 4 === 0 && courtyardTreeSpots.length < 34) {
        courtyardTreeSpots.push([gx, gz]);
        placedFootprints.push({ x: gx, z: gz, r: 1.6 });
      } else if (A.createStylizedShrub) {
        const sh = A.createStylizedShrub({
          seed: 900 + i * 11,
          radius: 0.65 + rand() * 0.45,
          height: 0.8 + rand() * 0.5,
        });
        sh.position.set(gx, 0, gz);
        gardensGroup.add(sh);
      }
    }
    root.add(gardensGroup);

    // === H2. LUSH 3D GRASS TUFTS & WILDFLOWERS (Restoring V1.2 meadow richness!) ===
    if (A.createGrassTuftsInstanced) {
      const tuftSpots = [];
      const flowerSpots = [];
      for (let i = 0; i < 3200 && tuftSpots.length < 1850; i++) {
        // Bias 60% inside/near town & approach meadow so inner grass looks rich & alive!
        const innerBias = i < 1900;
        const tx = innerBias ? (rand() - 0.5) * 96 : (rand() - 0.5) * 180;
        const tz = innerBias ? ((rand() - 0.5) * 116 + 14) : (rand() - 0.5) * 185;

        // Keep off plazas
        if (Math.abs(tx) < gpW * 0.5 + 0.6 && Math.abs(tz - gpZ) < gpD * 0.5 + 0.6) continue;
        if (Math.hypot(tx - circPlazaX, tz - circPlazaZ) < circPlazaR + 0.6) continue;
        if (Math.abs(tx - epX) < epW * 0.5 + 0.6 && Math.abs(tz - epZ) < epD * 0.5 + 0.6) continue;
        if (tx > 11 && tx < 22 && Math.abs(tz - epZ) < 4.3) continue;

        // Keep off roads
        let onRoad = false;
        for (let s = 0; s < urbanStreets.length; s++) {
          const st = urbanStreets[s];
          if (distPointToSeg(tx, tz, st.x1, st.z1, st.x2, st.z2) < st.w * 0.52) {
            onRoad = true;
            break;
          }
        }
        if (onRoad) continue;

        // Keep off house footprints
        let onHouse = false;
        for (let h = 0; h < placedFootprints.length; h++) {
          const p = placedFootprints[h];
          if (Math.hypot(tx - p.x, tz - p.z) < p.r + 0.35) {
            onHouse = true;
            break;
          }
        }
        if (onHouse) continue;

        const gy = sampleGroundY(tx, tz);
        if (gy > 0.25) continue; // Keep tufts grounded on flat town/meadow zone
        tuftSpots.push([tx, tz, 0.82 + rand() * 0.65]);
        if (flowerSpots.length < 680 && i % 3 === 0) {
          flowerSpots.push([tx + (rand() - 0.5) * 0.45, tz + (rand() - 0.5) * 0.45]);
        }
      }

      if (tuftSpots.length > 0) {
        root.add(A.createGrassTuftsInstanced(tuftSpots, 1317));
      }
      if (flowerSpots.length > 0) {
        const flGeo = new THREE.DodecahedronGeometry(0.11, 0);
        const flMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
        const flInst = new THREE.InstancedMesh(flGeo, flMat, flowerSpots.length);
        const fDummy = new THREE.Object3D();
        const fCol = new THREE.Color();
        const fPalette = [0xfff9e2, 0xffe05a, 0xffd2e2, 0xe8f5a6, 0xfff3c4];
        flowerSpots.forEach(([fx, fz], idx) => {
          fDummy.position.set(fx, 0.18 + rand() * 0.12, fz);
          fDummy.rotation.set(rand(), rand(), rand());
          fDummy.scale.setScalar(0.75 + rand() * 0.65);
          fDummy.updateMatrix();
          flInst.setMatrixAt(idx, fDummy.matrix);
          fCol.setHex(fPalette[idx % fPalette.length]);
          if (fCol.convertSRGBToLinear) fCol.convertSRGBToLinear();
          flInst.setColorAt(idx, fCol);
        });
        flInst.instanceMatrix.needsUpdate = true;
        if (flInst.instanceColor) flInst.instanceColor.needsUpdate = true;
        root.add(flInst);
      }
    }

    // === I. 420+ INSTANCED TREE.JS MIXED EVERGREEN + AUTUMN FOREST ===
    // Builds authentic @casmo/tree.js prototypes and instances them for ultra-smooth FPS!
    const forestGroup = new THREE.Group();
    forestGroup.name = 'treejs_autumn_conifer_forest';

    const speciesConfigs = [
      { key: 'spruce',       seed: 101, scaleRange: [1.05, 1.48] },
      { key: 'spruce',       seed: 109, scaleRange: [1.00, 1.40] },
      { key: 'pine',         seed: 203, scaleRange: [1.02, 1.38] },
      { key: 'maple',        seed: 307, scaleRange: [1.05, 1.42] },
      { key: 'maple',        seed: 319, scaleRange: [0.95, 1.35] },
      { key: 'goldenBirch',  seed: 401, scaleRange: [0.95, 1.32] },
      { key: 'crimsonMaple', seed: 509, scaleRange: [0.98, 1.36] },
      { key: 'oak',          seed: 613, scaleRange: [0.95, 1.30] },
    ];

    const prototypes = speciesConfigs.map((cfg) => {
      const proto = A.createTreeJS({
        species: cfg.key,
        seed: cfg.seed,
        detail: 'medium',
        scale: 1.0,
      });
      const meshes = [];
      proto.traverse((ch) => {
        if (ch.isMesh && ch.geometry) {
          meshes.push({ geo: ch.geometry, mat: ch.material });
        }
      });
      return { cfg, meshes, matrices: [] };
    });

    const dummy = new THREE.Object3D();

    function addForestTree(protoIdx, x, z, customScale) {
      const p = prototypes[protoIdx];
      const y = sampleGroundY(x, z);
      const s = customScale || (p.cfg.scaleRange[0] + rand() * (p.cfg.scaleRange[1] - p.cfg.scaleRange[0]));
      dummy.position.set(x, y - 0.08, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      p.matrices.push(dummy.matrix.clone());
    }

    // 1) Courtyard ornamental trees inside the walls (golden birch, oak, maple)
    courtyardTreeSpots.forEach(([tx, tz], idx) => {
      const pIdx = idx % 3 === 0 ? 5 : (idx % 3 === 1 ? 7 : 3);
      addForestTree(pIdx, tx, tz, 0.72 + rand() * 0.22);
    });

    // 2) Dense outer forest wrapping the entire walled town!
    const outerTrees = [];
    for (let attempt = 0; attempt < 2600 && outerTrees.length < 760; attempt++) {
      const tx = (rand() - 0.5) * 215;
      const tz = (rand() - 0.5) * 215;

      // Stay outside the city walls with clean 4.8m moat/meadow margin
      if (pointInPolygon(tx, tz, wallPoly)) continue;
      if (distToPolyBoundary(tx, tz, wallPoly) < 4.2) continue;

      // Keep the iconic grassy meadow corridor open along the South approach road (Ref 1!)
      if (tz > 44 && Math.abs(tx) < 12.5 + (tz - 44) * 0.06) continue;

      // Keep minimum spacing between trees
      let tooClose = false;
      for (let k = 0; k < outerTrees.length; k++) {
        const dx = tx - outerTrees[k][0];
        const dz = tz - outerTrees[k][1];
        if (dx * dx + dz * dz < 8.6) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      outerTrees.push([tx, tz]);

      // Regional species mix matching Ref 1 & Ref 2:
      // West & North-West: rich golden-orange maples + yellow birches + dark spruces
      // South-East: dark spruces & pines + vivid crimson maples + bright yellow birches
      const r = rand();
      let protoIdx;
      if (tx < -10 && tz < 60) {
        // West wall autumn-conifer forest (iconic orange & dark pine mix from Ref 1 & Ref 2)
        if (r < 0.34) protoIdx = r < 0.18 ? 0 : 1; // spruce
        else if (r < 0.46) protoIdx = 2;           // pine
        else if (r < 0.74) protoIdx = r < 0.60 ? 3 : 4; // golden-orange maple
        else if (r < 0.90) protoIdx = 5;           // bright yellow goldenBirch
        else protoIdx = 6;                         // crimson accent
      } else if (tx > 10 && tz > 35) {
        // South-East meadow flank (spruce + yellow + vivid red crimson maple accents like Ref 1!)
        if (r < 0.40) protoIdx = r < 0.22 ? 0 : 1; // spruce
        else if (r < 0.54) protoIdx = 2;           // pine
        else if (r < 0.68) protoIdx = 5;           // yellow birch
        else if (r < 0.84) protoIdx = 6;           // crimson maple
        else if (r < 0.94) protoIdx = 3;           // orange maple
        else protoIdx = 7;                         // oak
      } else {
        // North / South-West / East mixed evergreen + autumn forest
        if (r < 0.36) protoIdx = r < 0.18 ? 0 : 1;
        else if (r < 0.50) protoIdx = 2;
        else if (r < 0.68) protoIdx = 3;
        else if (r < 0.82) protoIdx = 5;
        else if (r < 0.91) protoIdx = 6;
        else protoIdx = 7;
      }

      addForestTree(protoIdx, tx, tz);
    }

    // Materialize InstancedMeshes for all tree.js prototypes
    let totalTreeCount = 0;
    prototypes.forEach((p) => {
      const count = p.matrices.length;
      if (count === 0) return;
      totalTreeCount += count;
      p.meshes.forEach((m) => {
        const inst = new THREE.InstancedMesh(m.geo, m.mat, count);
        inst.castShadow = true;
        inst.receiveShadow = true;
        for (let i = 0; i < count; i++) {
          inst.setMatrixAt(i, p.matrices[i]);
        }
        inst.instanceMatrix.needsUpdate = true;
        forestGroup.add(inst);
      });
    });
    root.add(forestGroup);

    // Enable shadow casting/receiving on town buildings & walls
    root.traverse((obj) => {
      if (obj.isMesh && !obj.isInstancedMesh && obj !== groundMesh) {
        if (obj.geometry && obj.geometry.type !== 'PlaneGeometry' && obj.geometry.type !== 'RingGeometry') {
          obj.castShadow = true;
        }
        obj.receiveShadow = true;
      }
    });

    return {
      group: root,
      stats: {
        houseCount: placedFootprints.length - courtyardTreeSpots.length,
        treeCount: totalTreeCount,
        wallTowers: wallPoly.length,
      },
    };
  }

  window.MedievalAssets.createCityWallSegment = createCityWallSegment;
  window.MedievalAssets.createWallRoundTower = createWallRoundTower;
  window.MedievalAssets.createBannerGatehouse = createBannerGatehouse;
  window.MedievalAssets.createRadialFountainPlaza = createRadialFountainPlaza;
  window.MedievalAssets.createWalledMedievalTown = createWalledMedievalTown;
})();
