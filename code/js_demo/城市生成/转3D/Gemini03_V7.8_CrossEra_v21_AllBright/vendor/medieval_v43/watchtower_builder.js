// watchtower_builder.js (V1.1)
// Hero Round Watchtower with 3-tier detail level (high / medium / low),
// underground slope skirt, stone buttresses, framed arrow-slit, and 8-pillar open lantern gallery.

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  /**
   * Creates a stylized medieval round watchtower.
   * @param {Object} mats - Shared material library
   * @param {Object} opts - { scale, hasTorch, hasPointLight, variant, detail: 'high'|'medium'|'low' }
   * @returns {THREE.Group}
   */
  function createWatchtower(mats, opts) {
    const o = Object.assign(
      { scale: 1.0, hasTorch: true, hasPointLight: false, variant: 'sandstone', detail: 'high' },
      opts || {}
    );
    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);
    const segs = lod === 2 ? 8 : (lod === 1 ? 10 : 12);

    const group = new THREE.Group();
    const stoneMat = o.variant === 'castle' ? mats.castleStone : mats.towerStone;
    const trimMat = o.variant === 'castle' ? mats.castleStoneTrim : mats.towerStone;

    // 0. Underground slope anti-float skirt (y: -0.35 .. 0)
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(2.26, 2.34, 0.36, segs), mats.foundationStone);
    skirt.position.y = -0.18;
    group.add(skirt);

    // 1. Stepped stone foundation plinth
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.28, 0.78, segs), stoneMat);
    plinth.position.y = 0.39;
    group.add(plinth);

    // LOD0: 4 corner stone buttresses anchoring the base
    if (lod === 0) {
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
        const but = new THREE.Mesh(new THREE.BoxGeometry(0.56, 2.15, 0.62), trimMat);
        but.position.set(Math.cos(ang) * 1.98, 1.08, Math.sin(ang) * 1.98);
        but.rotation.y = -ang + Math.PI * 0.5;
        group.add(but);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.68), mats.castleStoneTrim);
        cap.position.set(Math.cos(ang) * 1.95, 2.22, Math.sin(ang) * 1.95);
        cap.rotation.y = -ang + Math.PI * 0.5;
        group.add(cap);
      }
    }

    // 2. Main tapered stone shaft
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.98, 4.4, segs), stoneMat);
    shaft.position.y = 0.75 + 2.2;
    group.add(shaft);

    // Recessed narrow arrow-slit window with stone lintel & sill
    const slitFrame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.12, 0.24), trimMat);
    slitFrame.position.set(0, 3.0, 1.80);
    group.add(slitFrame);
    const slitGlow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.78, 0.27), mats.lanternGlow);
    slitGlow.position.set(0, 3.0, 1.82);
    group.add(slitGlow);
    if (lod === 0) {
      const slitLintel = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.32), mats.castleStoneTrim);
      slitLintel.position.set(0, 3.60, 1.84);
      group.add(slitLintel);
      const slitSill = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.14, 0.30), mats.castleStoneTrim);
      slitSill.position.set(0, 2.42, 1.84);
      group.add(slitSill);
    }

    // 3. Corbel ring + flared gallery base
    if (lod <= 1) {
      const corbelCount = lod === 0 ? 12 : 8;
      for (let i = 0; i < corbelCount; i++) {
        const ang = (i / corbelCount) * Math.PI * 2;
        const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.65, 0.52), trimMat);
        corbel.position.set(Math.cos(ang) * 1.86, 5.18, Math.sin(ang) * 1.86);
        corbel.rotation.y = -ang + Math.PI / 2;
        group.add(corbel);
      }
    }

    const galleryFloor = new THREE.Mesh(new THREE.CylinderGeometry(2.26, 1.92, 0.68, segs), trimMat);
    galleryFloor.position.y = 5.62;
    group.add(galleryFloor);

    // Low parapet wall + merlons + colonnade pillars
    const parapetRing = new THREE.Mesh(
      new THREE.CylinderGeometry(2.18, 2.18, 0.55, segs, 1, true),
      trimMat
    );
    parapetRing.position.y = 6.22;
    group.add(parapetRing);

    const pillarCount = lod === 2 ? 4 : 8;
    const pillarRadius = 1.92;
    for (let i = 0; i < pillarCount; i++) {
      const ang = (i / pillarCount) * Math.PI * 2 + Math.PI / 8;
      if (lod <= 1) {
        const midAng = ang + Math.PI / pillarCount;
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.42, 0.34), mats.castleStoneTrim);
        merlon.position.set(Math.cos(midAng) * 2.08, 6.52, Math.sin(midAng) * 2.08);
        merlon.rotation.y = -midAng + Math.PI / 2;
        group.add(merlon);
      }

      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.65, 0.32), trimMat);
      pillar.position.set(Math.cos(ang) * pillarRadius, 7.25, Math.sin(ang) * pillarRadius);
      pillar.rotation.y = -ang;
      group.add(pillar);

      if (lod === 0) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.46), mats.castleStoneTrim);
        cap.position.set(Math.cos(ang) * pillarRadius, 8.5, Math.sin(ang) * pillarRadius);
        cap.rotation.y = -ang;
        group.add(cap);
        // Exposed dark timber rafter beam under the roof cornice
        const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.85), mats.timberDark);
        rafter.position.set(Math.cos(ang) * 2.15, 8.66, Math.sin(ang) * 2.15);
        rafter.rotation.y = -ang + Math.PI * 0.5;
        group.add(rafter);
      }
    }

    // Upper stone cornice ring
    const upperCornice = new THREE.Mesh(new THREE.CylinderGeometry(2.28, 2.12, 0.38, segs), mats.castleStoneTrim);
    upperCornice.position.y = 8.72;
    group.add(upperCornice);

    // 4. Hanging iron lantern inside the open colonnade
    if (lod <= 1) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.72, 6), mats.ironDark);
      chain.position.set(0, 8.2, 0);
      group.add(chain);

      const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.25, 6), mats.ironDark);
      lanternCap.position.set(0, 7.82, 0);
      group.add(lanternCap);

      const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.46, 6), mats.lanternGlow);
      lanternGlass.position.set(0, 7.48, 0);
      group.add(lanternGlass);

      const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.14, 0.14, 6), mats.ironDark);
      lanternBase.position.set(0, 7.2, 0);
      group.add(lanternBase);

      if (o.hasPointLight) {
        const pLight = new THREE.PointLight(0xffaa33, 1.2, 12, 1.8);
        pLight.position.set(0, 7.48, 0);
        group.add(pLight);
      }
    }

    // Optional flickering wall torch
    if (o.hasTorch && lod === 0) {
      const torchGroup = new THREE.Group();
      torchGroup.position.set(1.92, 4.35, 0.55);
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.1, 0.1), mats.ironDark);
      bracket.position.x = 0.12;
      torchGroup.add(bracket);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.04, 0.55, 6), mats.timberDark);
      handle.position.set(0.28, 0.12, 0);
      handle.rotation.z = -0.2;
      torchGroup.add(handle);
      const flame = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), mats.flame);
      flame.position.set(0.34, 0.48, 0);
      flame.scale.set(0.85, 1.35, 0.85);
      flame.userData.isFlame = true;
      torchGroup.add(flame);
      group.add(torchGroup);
    }

    // 5. Layered scalloped conical terracotta orange shingled roof
    const roofGroup = new THREE.Group();
    roofGroup.position.y = 8.85;
    if (lod === 2) {
      const simpleCone = new THREE.Mesh(new THREE.ConeGeometry(2.68, 5.25, 8), mats.roofOrange);
      simpleCone.position.y = 2.62;
      roofGroup.add(simpleCone);
    } else {
      const tiers = lod === 0
        ? [
            { y: 0.0, h: 1.05, rBot: 2.68, rTop: 2.18, segs: 12 },
            { y: 0.9, h: 1.0, rBot: 2.28, rTop: 1.78, segs: 12 },
            { y: 1.78, h: 0.95, rBot: 1.88, rTop: 1.38, segs: 12 },
            { y: 2.62, h: 0.9, rBot: 1.48, rTop: 0.98, segs: 12 },
            { y: 3.42, h: 0.88, rBot: 1.08, rTop: 0.56, segs: 10 },
            { y: 4.2, h: 1.05, rBot: 0.66, rTop: 0.06, segs: 10 },
          ]
        : [
            { y: 0.0, h: 1.85, rBot: 2.68, rTop: 1.76, segs: 10 },
            { y: 1.7, h: 1.8, rBot: 1.88, rTop: 0.96, segs: 10 },
            { y: 3.35, h: 1.9, rBot: 1.08, rTop: 0.06, segs: 8 },
          ];
      tiers.forEach((t, idx) => {
        const cone = new THREE.Mesh(new THREE.CylinderGeometry(t.rTop, t.rBot, t.h, t.segs), mats.roofOrange);
        cone.position.y = t.y + t.h * 0.5;
        cone.rotation.y = idx * 0.26;
        roofGroup.add(cone);
      });
    }

    // Iron finial & cross
    const finialBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 0.35, 6), mats.ironDark);
    finialBase.position.y = 5.25;
    roofGroup.add(finialBase);
    const finialPost = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.72, 0.11), mats.ironDark);
    finialPost.position.y = 5.7;
    roofGroup.add(finialPost);
    const finialCross = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.11), mats.ironDark);
    finialCross.position.y = 5.82;
    roofGroup.add(finialCross);

    group.add(roofGroup);
    group.scale.setScalar(o.scale);

    return window.MedievalAssets.finalizeAsset(group, {
      assetId: 'watchtower',
      category: 'fortification',
      detail: o.detail,
      footprint: { w: Number((5.2 * o.scale).toFixed(2)), d: Number((5.2 * o.scale).toFixed(2)), h: Number((15.0 * o.scale).toFixed(2)) },
    });
  }

  window.MedievalAssets.createWatchtower = createWatchtower;
})();
