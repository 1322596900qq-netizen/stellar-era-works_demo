// castle_and_palisade.js (V1.1)
// Modular Fortification & Civic Props Suite with 3-tier detail level (high / medium / low):
// - createCastleTurret, createCastleKeep, createCastleDonjon, createCurtainWall, createStoneGatehouse
// - createCastleComplex (composed from modular pieces!)
// - createPalisadeSegment, createPalisadeGatehouse
// - createTrebuchet, createStoneFountain, createStoneWell, createMarketStall

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  /**
   * Modular crenellated limestone curtain wall segment (centered at origin along Z, or between two points).
   */
  function createCurtainWall(mats, opts) {
    const o = Object.assign({ length: 10.0, height: 5.0, thickness: 1.6, detail: 'high' }, opts || {});
    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);
    const len = o.length;
    const height = o.height;
    const thickness = o.thickness;

    const wallGroup = new THREE.Group();

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(thickness + 0.25, 0.36, len + 0.1), mats.foundationStone);
    skirt.position.y = -0.18;
    wallGroup.add(skirt);

    const body = new THREE.Mesh(new THREE.BoxGeometry(thickness, height, len), mats.castleStone);
    body.position.y = height * 0.5;
    wallGroup.add(body);

    const ledge = new THREE.Mesh(new THREE.BoxGeometry(thickness + 0.36, 0.32, len + 0.1), mats.castleStoneTrim);
    ledge.position.y = height + 0.12;
    wallGroup.add(ledge);

    // Exterior stone buttresses on LOD0
    if (lod === 0) {
      const bCount = Math.max(2, Math.floor(len / 4.2));
      for (let i = 0; i < bCount; i++) {
        const bz = -len * 0.4 + (bCount === 1 ? 0 : (i / (bCount - 1)) * len * 0.8);
        const but = new THREE.Mesh(new THREE.BoxGeometry(0.45, height * 0.72, 0.65), mats.castleStoneTrim);
        but.position.set(thickness * 0.5 + 0.18, height * 0.36, bz);
        wallGroup.add(but);
      }
    }

    if (lod <= 1) {
      const step = lod === 0 ? 1.45 : 2.2;
      const count = Math.max(2, Math.floor(len / step));
      for (let i = 0; i < count; i++) {
        const mz = -len * 0.5 + (i + 0.5) * (len / count);
        [-1, 1].forEach((side) => {
          const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.65, 0.72), mats.castleStoneTrim);
          merlon.position.set(side * (thickness * 0.5), height + 0.55, mz);
          wallGroup.add(merlon);
        });
      }
    }

    return window.MedievalAssets.finalizeAsset(wallGroup, {
      assetId: 'castle_wall',
      category: 'fortification',
      detail: o.detail,
      footprint: { w: Number((thickness + 0.8).toFixed(2)), d: Number(len.toFixed(2)), h: Number((height + 1.0).toFixed(2)) },
    });
  }

  function addCurtainWall(parent, mats, x1, z1, x2, z2, height, thickness, detail) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) return;
    const ang = Math.atan2(dx, dz);
    const seg = createCurtainWall(mats, { length: len, height, thickness, detail: detail || 'high' });
    seg.position.set((x1 + x2) * 0.5, 0, (z1 + z2) * 0.5);
    seg.rotation.y = ang;
    parent.add(seg);
  }

  /**
   * Solid round castle turret / keep tower with battlements and layered orange cone roof.
   */
  function createCastleTurret(mats, radius, height, roofH, hasFlag, detail) {
    const oDetail = detail || 'high';
    const lod = oDetail === 'low' ? 2 : (oDetail === 'medium' ? 1 : 0);
    const segs = lod === 2 ? 8 : (lod === 1 ? 10 : 12);

    const g = new THREE.Group();

    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.06, radius * 1.12, 0.36, segs), mats.foundationStone);
    skirt.position.y = -0.18;
    g.add(skirt);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.94, radius * 1.06, height, segs), mats.castleStone);
    base.position.y = height * 0.5;
    g.add(base);

    // Arrow slits on tall keeps/turrets
    if (lod === 0) {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.95, 0.22), mats.lanternGlow);
        slit.position.set(Math.cos(a) * radius * 0.96, height * 0.62, Math.sin(a) * radius * 0.96);
        slit.rotation.y = -a + Math.PI * 0.5;
        g.add(slit);
      }
    }

    const crown = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.14, radius * 0.96, 0.85, segs), mats.castleStoneTrim);
    crown.position.y = height + 0.35;
    g.add(crown);

    if (lod <= 1) {
      const mCount = lod === 0 ? 10 : 6;
      for (let i = 0; i < mCount; i++) {
        const a = (i / mCount) * Math.PI * 2;
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.58, 0.36), mats.castleStoneTrim);
        m.position.set(Math.cos(a) * radius * 1.04, height + 1.02, Math.sin(a) * radius * 1.04);
        m.rotation.y = -a + Math.PI / 2;
        g.add(m);
      }
    }

    if (roofH > 0) {
      if (lod === 2) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.24, roofH, 8), mats.roofOrange);
        cone.position.y = height + 1.35 + roofH * 0.5;
        g.add(cone);
      } else {
        const tiers = lod === 0 ? 4 : 2;
        for (let t = 0; t < tiers; t++) {
          const f0 = t / tiers;
          const f1 = (t + 1) / tiers;
          const rB = radius * 1.24 * (1 - f0 * 0.88);
          const rT = radius * 1.24 * (1 - f1 * 0.96);
          const th = (roofH / tiers) * 1.12;
          const cone = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(0.05, rT), rB, th, segs), mats.roofOrange);
          cone.position.y = height + 1.38 + f0 * roofH + th * 0.45;
          cone.rotation.y = t * 0.25;
          g.add(cone);
        }
      }

      const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 1.35, 6), mats.ironDark);
      finial.position.y = height + 1.38 + roofH + 0.5;
      g.add(finial);

      if (hasFlag) {
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.68), mats.flagRed);
        flag.position.set(0.72, height + 1.38 + roofH + 0.85, 0);
        flag.userData.isFlag = true;
        g.add(flag);
      }
    }

    return window.MedievalAssets.finalizeAsset(g, {
      assetId: hasFlag ? 'castle_keep' : 'castle_turret',
      category: 'fortification',
      detail: oDetail,
      footprint: { w: Number((radius * 2.5).toFixed(2)), d: Number((radius * 2.5).toFixed(2)), h: Number((height + roofH + 2.5).toFixed(2)) },
    });
  }

  /**
   * Detailed Square Stone Donjon with corner buttresses, arrow slits, battlements & hipped orange roof.
   */
  function createCastleDonjon(mats, opts) {
    const o = Object.assign({ width: 6.8, depth: 6.2, height: 7.4, detail: 'high' }, opts || {});
    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);
    const W = o.width, D = o.depth, H = o.height;
    const g = new THREE.Group();

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, 0.36, D + 0.4), mats.foundationStone);
    skirt.position.y = -0.18;
    g.add(skirt);

    const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), mats.castleStone);
    body.position.y = H * 0.5;
    g.add(body);

    // Corner buttress pilasters + upper stone cornice
    if (lod <= 1) {
      [-1, 1].forEach((sx) => {
        [-1, 1].forEach((sz) => {
          const pil = new THREE.Mesh(new THREE.BoxGeometry(0.95, H + 0.3, 0.95), mats.castleStoneTrim);
          pil.position.set(sx * (W * 0.5 - 0.15), H * 0.5, sz * (D * 0.5 - 0.15));
          g.add(pil);
        });
      });
    }

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(W + 0.55, 0.45, D + 0.55), mats.castleStoneTrim);
    cornice.position.y = H + 0.15;
    g.add(cornice);

    // Battlement merlons + glowing narrow windows on LOD0
    if (lod === 0) {
      for (let i = -2; i <= 2; i++) {
        [-1, 1].forEach((s) => {
          const mx = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.65, 0.42), mats.castleStoneTrim);
          mx.position.set(i * 1.45, H + 0.68, s * (D * 0.5 + 0.08));
          g.add(mx);
          const mz = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.65, 0.75), mats.castleStoneTrim);
          mz.position.set(s * (W * 0.5 + 0.08), H + 0.68, i * 1.32);
          g.add(mz);
        });
      }
      [-1, 1].forEach((s) => {
        [-1.3, 1.3].forEach((ox) => {
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.15, 0.16), mats.windowGlow);
          win.position.set(ox, H * 0.64, s * (D * 0.5 + 0.04));
          g.add(win);
        });
      });
    }

    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(W, D) * 0.56, 3.8, 4), mats.roofOrange);
    roof.position.y = H + 2.2;
    roof.rotation.y = Math.PI * 0.25;
    g.add(roof);

    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 1.2, 6), mats.ironDark);
    finial.position.y = H + 4.4;
    g.add(finial);

    return window.MedievalAssets.finalizeAsset(g, {
      assetId: 'castle_donjon',
      category: 'fortification',
      detail: o.detail,
      footprint: { w: Number((W + 0.8).toFixed(2)), d: Number((D + 0.8).toFixed(2)), h: Number((H + 5.1).toFixed(2)) },
    });
  }

  /**
   * Modular Stone Castle Gatehouse with true recessed arch portal & iron portcullis grille.
   */
  function createStoneGatehouse(mats, opts) {
    const o = Object.assign({ detail: 'high', scale: 1.0 }, opts || {});
    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);
    const g = new THREE.Group();

    // Flanking twin stone turrets
    [-3.1, 3.1].forEach((tx) => {
      const t = createCastleTurret(mats, 1.72, 6.2, 3.2, false, o.detail);
      t.position.set(tx, 0, 0);
      g.add(t);
    });

    // Left/Right portal piers + upper lintel creating a real recessed tunnel
    [-1.45, 1.45].forEach((px) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.1, 4.8, 2.4), mats.castleStone);
      pier.position.set(px, 2.4, 0);
      g.add(pier);
    });
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.8, 2.5), mats.castleStone);
    lintel.position.set(0, 4.2, 0);
    g.add(lintel);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.35, 2.8), mats.castleStoneTrim);
    cap.position.set(0, 5.2, 0);
    g.add(cap);

    // Recessed oak double doors + iron portcullis bars
    const doorBack = new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.1, 0.35), mats.timberDark); doorBack.userData.lodPart = 'door';
    doorBack.position.set(0, 1.55, -0.35);
    g.add(doorBack);

    {
      const vIdx = lod === 0 ? [-2, -1, 0, 1, 2] : (lod === 1 ? [-2, 0, 2] : [-1, 1]);
      vIdx.forEach((i) => {
        const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.1, 0.08), mats.ironDark);
        vBar.position.set(i * 0.42, 1.7, 0.55);
        g.add(vBar);
      });
      const hYs = lod === 0 ? [1.1, 2.0, 2.8] : (lod === 1 ? [1.3, 2.5] : [1.9]);
      hYs.forEach((hy) => {
        const hBar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.08), mats.ironDark);
        hBar.position.set(0, hy, 0.55);
        g.add(hBar);
      });
    }

    [-1.3, 0, 1.3].forEach((mx) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.6, 0.38), mats.castleStoneTrim);
      m.position.set(mx, 5.65, 1.15);
      g.add(m);
    });

    g.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(g, {
      assetId: 'castle_gatehouse',
      category: 'fortification',
      detail: o.detail,
      footprint: { w: Number((9.6 * o.scale).toFixed(2)), d: Number((4.4 * o.scale).toFixed(2)), h: Number((10.8 * o.scale).toFixed(2)) },
    });
  }

  /**
   * Wooden Siege Trebuchet
   */
  function createTrebuchet(mats, opts) {
    const o = Object.assign({ detail: 'high', scale: 1.0 }, opts || {});
    const lod = o.detail === 'low' ? 2 : 0;
    const g = new THREE.Group();

    [-0.95, 0.95].forEach((x) => {
      const skid = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 3.6), mats.timberDark);
      skid.position.set(x, 0.22, 0);
      g.add(skid);
    });
    [-1.2, 0, 1.2].forEach((z) => {
      const cb = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.22, 0.24), mats.timberMid);
      cb.position.set(0, 0.26, z);
      g.add(cb);
    });
    [-0.85, 0.85].forEach((x) => {
      [-1, 1].forEach((s) => {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.9, 0.22), mats.timberDark);
        strut.position.set(x, 1.45, s * 0.55);
        strut.rotation.x = -s * 0.35;
        g.add(strut);
      });
    });

    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.2, 8), mats.ironDark);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, 2.55, 0);
    g.add(axle);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 4.8), mats.timberMid);
    arm.position.set(0, 2.7, 0.45);
    arm.rotation.x = -0.32;
    g.add(arm);

    const cw = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 0.95), mats.timberDark);
    cw.position.set(0, 1.75, -1.45);
    g.add(cw);

    if (lod < 2) {
      [-1.12, 1.12].forEach((x) => {
        [-1.1, 1.1].forEach((z) => {
          const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.16, 10), mats.timberDark);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(x, 0.45, z);
          g.add(wheel);
        });
      });
    }

    g.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(g, {
      assetId: 'trebuchet',
      category: 'civic',
      detail: o.detail,
      footprint: { w: 2.5, d: 4.8, h: 4.1 },
    });
  }

  /**
   * Tiered Stone Courtyard Fountain
   */
  function createStoneFountain(mats, opts) {
    const o = Object.assign({ detail: 'high', scale: 1.0 }, opts || {});
    const segs = o.detail === 'low' ? 6 : 10;
    const g = new THREE.Group();
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.1, 0.65, segs), mats.castleStone);
    basin.position.y = 0.325;
    g.add(basin);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.62, 0.12, segs), mats.water);
    water.position.y = 0.62;
    g.add(water);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 1.6, segs), mats.castleStoneTrim);
    col.position.y = 1.2;
    g.add(col);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.35, 0.35, segs), mats.castleStoneTrim);
    bowl.position.y = 1.9;
    g.add(bowl);
    const topSpire = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.75, segs), mats.castleStoneTrim);
    topSpire.position.y = 2.4;
    g.add(topSpire);
    g.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(g, {
      assetId: 'fountain',
      category: 'civic',
      detail: o.detail,
      footprint: { w: 4.2, d: 4.2, h: 2.8 },
    });
  }

  /**
   * Medieval Village Stone Well with Pitched Roof & Bucket Crank
   */
  function createStoneWell(mats, opts) {
    const o = Object.assign({ detail: 'high', scale: 1.0 }, opts || {});
    const segs = o.detail === 'low' ? 6 : 10;
    const g = new THREE.Group();

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.85, segs), mats.castleStone);
    base.position.y = 0.425;
    g.add(base);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.08, segs), mats.water);
    water.position.y = 0.72;
    g.add(water);

    [-0.78, 0.78].forEach((px) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.75, 0.16), mats.timberDark);
      post.position.set(px, 1.55, 0);
      g.add(post);
    });

    if (o.detail !== 'low') {
      const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.55, 6), mats.timberMid);
      crank.rotation.z = Math.PI * 0.5;
      crank.position.y = 1.75;
      g.add(crank);
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.28, 6), mats.timberMid);
      bucket.position.set(0, 1.25, 0);
      g.add(bucket);
    }

    // Mini pitched orange roof
    [-1, 1].forEach((s) => {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.12, 1.25), mats.roofOrange);
      slab.position.set(0, 2.75, s * 0.44);
      slab.rotation.x = s * 0.62;
      g.add(slab);
    });

    g.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(g, {
      assetId: 'well',
      category: 'civic',
      detail: o.detail,
      footprint: { w: 2.2, d: 2.2, h: 3.3 },
    });
  }

  /**
   * Medieval Market Stall with Striped Awning, Counter & Goods Crates
   */
  function createMarketStall(mats, opts) {
    const o = Object.assign({ detail: 'high', color: 'red', scale: 1.0 }, opts || {});
    const g = new THREE.Group();
    const awningMat = o.color === 'blue' ? mats.awningBlue : mats.awningRed;

    // 4 wooden corner posts
    [-1.4, 1.4].forEach((px) => {
      [-0.85, 0.85].forEach((pz) => {
        const h = pz > 0 ? 2.15 : 2.55;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.14), mats.timberDark);
        post.position.set(px, h * 0.5, pz);
        g.add(post);
      });
    });

    // Timber display counter
    const counter = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.88, 0.95), mats.timberMid);
    counter.position.set(0, 0.44, 0.42);
    g.add(counter);

    // Striped cloth awning
    const awning = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.10, 2.25), awningMat);
    awning.position.set(0, 2.38, 0);
    awning.rotation.x = 0.22;
    g.add(awning);

    if (o.detail !== 'low') {
      // Goods crates & barrels on/beside counter
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.52), mats.palisadeWood);
      c1.position.set(-0.75, 1.08, 0.42);
      g.add(c1);
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.48), mats.roofThatch);
      c2.position.set(0.35, 1.05, 0.42);
      g.add(c2);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.25, 0.65, 8), mats.timberDark);
      barrel.position.set(1.75, 0.325, 0.35);
      g.add(barrel);
    }

    g.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(g, {
      assetId: 'market_stall',
      category: 'civic',
      detail: o.detail,
      footprint: { w: 3.9, d: 2.4, h: 2.7 },
    });
  }

  /**
   * Composed Left-Side Stone Castle Complex built from modular components
   */
  function createCastleComplex(mats, opts) {
    const o = Object.assign({ detail: 'high' }, opts || {});
    const castle = new THREE.Group();

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(19.5, 1.1, 17.5), mats.castleStone);
    plinth.position.set(-1.5, 0.55, 0.5);
    castle.add(plinth);

    const mainKeep = createCastleTurret(mats, 3.1, 10.2, 5.4, true, o.detail);
    mainKeep.position.set(-3.2, 1.0, -2.5);
    castle.add(mainKeep);

    const keepHall = window.MedievalAssets.createHalfTimberHouse(mats, {
      width: 4.5,
      length: 7.2,
      dormers: 1,
      chimneys: 1,
      hasBarrels: false,
      detail: o.detail,
      scale: 0.95,
    });
    keepHall.position.set(-1.2, 1.0, 1.8);
    keepHall.rotation.y = 0.25;
    castle.add(keepHall);

    const donjon = createCastleDonjon(mats, { width: 6.8, depth: 6.2, height: 7.2, detail: o.detail });
    donjon.position.set(-6.5, 1.0, 0.2);
    castle.add(donjon);

    addCurtainWall(castle, mats, -10.5, -7.5, 5.5, -7.5, 5.2, 1.6, o.detail);
    addCurtainWall(castle, mats, 5.5, -7.5, 7.2, 2.5, 5.0, 1.6, o.detail);
    addCurtainWall(castle, mats, 7.2, 2.5, 2.5, 8.8, 4.8, 1.6, o.detail);
    addCurtainWall(castle, mats, 2.5, 8.8, -10.5, 8.8, 4.8, 1.6, o.detail);
    addCurtainWall(castle, mats, -10.5, 8.8, -10.5, -7.5, 5.2, 1.6, o.detail);

    const turretPositions = [
      { x: 5.5, z: -7.5, r: 1.85, h: 6.6, rh: 3.4 },
      { x: 7.2, z: 2.5, r: 1.75, h: 6.2, rh: 3.2 },
      { x: -10.5, z: -7.5, r: 1.9, h: 6.4, rh: 3.3 },
      { x: -10.5, z: 8.8, r: 1.85, h: 6.2, rh: 0 },
      { x: 1.2, z: 8.6, r: 1.7, h: 6.0, rh: 3.2 },
      { x: -4.2, z: 8.6, r: 1.7, h: 6.0, rh: 3.2 },
    ];
    turretPositions.forEach((tp) => {
      const t = createCastleTurret(mats, tp.r, tp.h, tp.rh, false, o.detail);
      t.position.set(tp.x, 0, tp.z);
      castle.add(t);
    });

    const gateArch = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.6, 2.1), mats.castleStoneTrim);
    gateArch.position.set(-1.5, 1.8, 8.8);
    castle.add(gateArch);
    const gateDoor = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.7, 2.25), mats.timberDark);
    gateDoor.position.set(-1.5, 1.35, 8.8);
    castle.add(gateDoor);

    return window.MedievalAssets.finalizeAsset(castle, {
      assetId: 'castle_complex',
      category: 'fortification',
      detail: o.detail,
    });
  }

  /**
   * Wooden palisade wall segment with sharpened stakes & rear wooden walkway
   */
  function createPalisadeSegment(mats, x1, z1, x2, z2, seed, detail) {
    const oDetail = detail || 'high';
    const rand = window.MedievalAssets.mulberry32(seed || 501);
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, dz);
    const group = new THREE.Group();
    group.position.set((x1 + x2) * 0.5, 0, (z1 + z2) * 0.5);
    group.rotation.y = ang;

    const spacing = oDetail === 'low' ? 0.68 : 0.46;
    const count = Math.max(2, Math.floor(len / spacing));
    const segs = oDetail === 'low' ? 5 : 6;
    const logGeo = new THREE.CylinderGeometry(0.2, 0.23, 3.2, segs);
    const tipGeo = new THREE.ConeGeometry(0.2, 0.55, segs);

    const logInst = new THREE.InstancedMesh(logGeo, mats.palisadeWood, count);
    const tipInst = new THREE.InstancedMesh(tipGeo, mats.palisadeWood, count);
    logInst.castShadow = true;
    logInst.receiveShadow = true;
    tipInst.castShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const z = -len * 0.5 + (i + 0.5) * (len / count);
      const hScale = 0.92 + rand() * 0.18;
      const tiltX = (rand() - 0.5) * 0.06;
      const tiltZ = (rand() - 0.5) * 0.05;

      dummy.position.set((rand() - 0.5) * 0.06, 1.5 * hScale, z);
      dummy.rotation.set(tiltX, rand() * Math.PI, tiltZ);
      dummy.scale.set(0.92 + rand() * 0.16, hScale, 0.92 + rand() * 0.16);
      dummy.updateMatrix();
      logInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set((rand() - 0.5) * 0.06, 3.05 * hScale + 0.25, z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tipInst.setMatrixAt(i, dummy.matrix);

      const shade = 0.82 + rand() * 0.34;
      color.setHex(0x6c513a).multiplyScalar(shade);
      logInst.setColorAt(i, color);
      tipInst.setColorAt(i, color);
    }
    logInst.instanceMatrix.needsUpdate = true;
    tipInst.instanceMatrix.needsUpdate = true;
    if (logInst.instanceColor) logInst.instanceColor.needsUpdate = true;
    if (tipInst.instanceColor) tipInst.instanceColor.needsUpdate = true;

    group.add(logInst);
    group.add(tipInst);

    [0.95, 2.35].forEach((ry) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, len), mats.timberDark);
      rail.position.set(0.2, ry, 0);
      rail.castShadow = true;
      group.add(rail);
    });

    const walkway = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, len), mats.timberMid);
    walkway.position.set(-0.62, 1.75, 0);
    walkway.castShadow = true;
    walkway.receiveShadow = true;
    group.add(walkway);

    group.userData = { assetId: 'palisade_segment', category: 'fortification', detail: oDetail };
    return group;
  }

  /**
   * Palisade Gatehouse flanked by twin Watchtowers
   */
  function createPalisadeGatehouse(mats, opts) {
    const g = new THREE.Group();
    const o = Object.assign({ towerScale: 0.78, detail: 'high' }, opts || {});

    const leftTower = window.MedievalAssets.createWatchtower(mats, {
      scale: o.towerScale,
      hasTorch: true,
      hasPointLight: false,
      variant: 'sandstone',
      detail: o.detail,
    });
    leftTower.position.set(-3.4, 0, 0);
    g.add(leftTower);

    const rightTower = window.MedievalAssets.createWatchtower(mats, {
      scale: o.towerScale,
      hasTorch: true,
      hasPointLight: false,
      variant: 'sandstone',
      detail: o.detail,
    });
    rightTower.position.set(3.4, 0, 0);
    g.add(rightTower);

    const gateWall = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.8, 1.4), mats.castleStone);
    gateWall.position.set(0, 1.9, 0);
    g.add(gateWall);

    const door = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.8, 1.55), mats.timberDark);
    door.position.set(0, 1.4, 0);
    g.add(door);

    const lintelRoof = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.3, 2.2), mats.roofOrange);
    lintelRoof.position.set(0, 3.95, 0);
    lintelRoof.rotation.x = 0.28;
    g.add(lintelRoof);

    return window.MedievalAssets.finalizeAsset(g, {
      assetId: 'palisade_gate',
      category: 'fortification',
      detail: o.detail,
      footprint: { w: 11.2, d: 4.6, h: Number((14.8 * o.towerScale).toFixed(2)) },
    });
  }

  window.MedievalAssets.createCurtainWall = createCurtainWall;
  window.MedievalAssets.createCastleTurret = createCastleTurret;
  window.MedievalAssets.createCastleDonjon = createCastleDonjon;
  window.MedievalAssets.createStoneGatehouse = createStoneGatehouse;
  window.MedievalAssets.createCastleComplex = createCastleComplex;
  window.MedievalAssets.createPalisadeSegment = createPalisadeSegment;
  window.MedievalAssets.createPalisadeGatehouse = createPalisadeGatehouse;
  window.MedievalAssets.createTrebuchet = createTrebuchet;
  window.MedievalAssets.createStoneFountain = createStoneFountain;
  window.MedievalAssets.createStoneWell = createStoneWell;
  window.MedievalAssets.createMarketStall = createMarketStall;
})();
