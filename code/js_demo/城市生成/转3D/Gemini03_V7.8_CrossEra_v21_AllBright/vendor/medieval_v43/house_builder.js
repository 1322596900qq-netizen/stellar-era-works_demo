// house_builder.js (V1.1)
// Medieval Half-Timbered House Family with 3-tier detail control (high / medium / low):
// 1. createHalfTimberHouse - Standard 2-story jettied townhouse with corbel brackets, true gable dormers, recessed window frames
// 2. createCottage - Compact 1-story rural cottage (orange terracotta or thatch roof)
// 3. createLManor - L-shaped corner manor house with courtyard & market awning
// 4. createMerchantTownhouse - Tall 3-story jettied old-town merchant house

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  function addFramedWindow(parent, mats, x, y, z, w, h, rotY, lod, withFlowerBox) {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = rotY;

    // Glowing pane recessed inside timber frame
    const paneGeo = lod === 2 ? new THREE.PlaneGeometry(w, h) : new THREE.BoxGeometry(w, h, 0.08);
    const pane = new THREE.Mesh(paneGeo, mats.windowGlow);
    pane.userData.lodPart = 'window';
    if (lod === 2) pane.position.z = 0.085;
    wg.add(pane);

    if (lod <= 1) {
      const f = 0.09;
      const top = new THREE.Mesh(new THREE.BoxGeometry(w + f * 2, f, 0.16), mats.timberDark);
      top.position.set(0, h * 0.5 + f * 0.35, 0.04);
      wg.add(top);
      const bot = new THREE.Mesh(new THREE.BoxGeometry(w + f * 2.6, 0.12, 0.22), mats.castleStoneTrim);
      bot.position.set(0, -h * 0.5 - 0.05, 0.06);
      wg.add(bot);
      [-1, 1].forEach((s) => {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(f, h, 0.15), mats.timberDark);
        jamb.position.set(s * (w * 0.5 + f * 0.4), 0, 0.04);
        wg.add(jamb);
      });
    }

    if (lod === 0) {
      // Crisp 3D cross-mullions (十字木窗格) inside the glowing glass pane
      const mv = new THREE.Mesh(new THREE.BoxGeometry(0.055, h, 0.11), mats.timberDark);
      mv.position.set(0, 0, 0.02);
      wg.add(mv);
      const mh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.055, 0.11), mats.timberDark);
      mh.position.set(0, 0.04, 0.02);
      wg.add(mh);

      // Projecting carved timber/stone header hood above window
      const hood = new THREE.Mesh(new THREE.BoxGeometry(w + 0.28, 0.08, 0.22), mats.timberMid);
      hood.position.set(0, h * 0.5 + 0.12, 0.07);
      wg.add(hood);

      // Open 3D wooden shutters flanking upper windows
      const shW = Math.min(0.32, w * 0.36);
      [-1, 1].forEach((s) => {
        const shutter = new THREE.Mesh(new THREE.BoxGeometry(shW, h + 0.04, 0.06), mats.timberMid);
        shutter.position.set(s * (w * 0.5 + shW * 0.5 + 0.11), 0, 0.05);
        wg.add(shutter);
      });
    }

    if (lod === 0 && withFlowerBox) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.18, 0.24), mats.timberMid);
      box.position.set(0, -h * 0.5 - 0.16, 0.13);
      wg.add(box);
      const bush = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.18, 0.20), mats.flowerBoxGreen);
      bush.position.set(0, -h * 0.5 - 0.04, 0.14);
      wg.add(bush);
      [-0.30, -0.08, 0.12, 0.32].forEach((fx, idx) => {
        const fl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.068, 0), mats.flowerAccent);
        fl.position.set(fx * w, -h * 0.5 + (idx % 2 === 0 ? 0.04 : 0.01), 0.17);
        wg.add(fl);
      });
    }

    parent.add(wg);
  }

  function addTrueGableDormer(parent, mats, roofMat, x, y, z, side, lod) {
    const dormer = new THREE.Group();
    dormer.position.set(x, y, z);

    const dW = 1.08;
    const dH = 0.92;
    const dL = 1.18;
    const dBox = new THREE.Mesh(new THREE.BoxGeometry(dL, dH, dW), mats.plaster);
    dormer.add(dBox);

    // Timber corner posts on dormer front
    if (lod === 0) {
      [-1, 1].forEach((s) => {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, dH, 0.12), mats.timberDark);
        p.position.set(side * (dL * 0.5), 0, s * (dW * 0.46));
        dormer.add(p);
      });
    }

    dormer.userData.lodPart = 'dormer';
    const dWinGeo = lod === 2 ? new THREE.PlaneGeometry(0.54, 0.52) : new THREE.BoxGeometry(0.12, 0.52, 0.54);
    const dWin = new THREE.Mesh(dWinGeo, mats.windowGlow);
    if (lod === 2) {
      dWin.rotation.y = side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      dWin.position.set(side * (dL * 0.5 + 0.05), -0.02, 0);
    } else {
      dWin.position.set(side * (dL * 0.5 + 0.02), -0.02, 0);
    }
    dWin.userData.lodPart = 'window';
    dormer.add(dWin);

    if (lod === 0) {
      const dMulV = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.045), mats.timberDark);
      dMulV.position.set(side * (dL * 0.5 + 0.03), -0.02, 0);
      dormer.add(dMulV);
      const dMulH = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.54), mats.timberDark);
      dMulH.position.set(side * (dL * 0.5 + 0.03), -0.02, 0);
      dormer.add(dMulH);
      const dSill = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.08, 0.72), mats.castleStoneTrim);
      dSill.position.set(side * (dL * 0.5 + 0.05), -0.30, 0);
      dormer.add(dSill);
    }

    // True pitched mini-gable roof (instead of cone pyramid)
    const rH = 0.58;
    const halfW = dW * 0.5 + 0.22;
    const slopeLen = Math.hypot(halfW, rH);
    const slopeAng = Math.atan2(rH, halfW);
    [-1, 1].forEach((s) => {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(dL + 0.34, 0.12, slopeLen), roofMat);
      slab.position.set(side * 0.06, dH * 0.5 + rH * 0.5, s * (halfW * 0.5));
      slab.rotation.x = s * slopeAng;
      dormer.add(slab);
    });
    const dRidge = new THREE.Mesh(new THREE.BoxGeometry(dL + 0.42, 0.14, 0.14), mats.timberDark);
    dRidge.position.set(side * 0.06, dH * 0.5 + rH + 0.04, 0);
    dormer.add(dRidge);

    parent.add(dormer);
  }

  function addPitchedRoof(parent, mats, W, L, baseY, roofH, opts, lod) {
    const roofMat = opts.roofStyle === 'thatch'
      ? mats.roofThatch
      : (opts.roofStyle === 'slate' && mats.roofSlate
        ? mats.roofSlate
        : (opts.roofStyle === 'terracotta' ? mats.roofTerracotta : mats.roofOrange));

    const overhangX = 0.52;
    const overhangZ = 0.45;
    const halfW = W * 0.5 + overhangX;
    const slopeLen = Math.hypot(halfW, roofH);
    const slopeAngle = Math.atan2(roofH, halfW);
    const roofThick = 0.22;

    [-1, 1].forEach((side) => {
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(slopeLen, roofThick, L + overhangZ * 2),
        roofMat
      );
      slab.position.set(side * (halfW * 0.5), baseY + roofH * 0.5 + 0.05, 0);
      slab.rotation.z = -side * slopeAngle;
      parent.add(slab);

      {
        const eave = new THREE.Mesh(
          new THREE.BoxGeometry(0.22, 0.24, L + overhangZ * 2 + 0.06),
          mats.timberDark
        );
        eave.position.set(side * (halfW - 0.06), baseY + 0.02, 0);
        parent.add(eave);

        // LOD0: Exposed timber rafter tails (檐口露木椽条) supporting the overhanging roof eaves
        if (lod === 0) {
          const rCount = Math.max(4, Math.min(8, Math.round(L / 1.05)));
          for (let ri = 0; ri < rCount; ri++) {
            const rz = -L * 0.46 + (ri / (rCount - 1)) * (L * 0.92);
            const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.10), mats.timberDark);
            rafter.position.set(side * (W * 0.5 + overhangX * 0.52), baseY + 0.06, rz);
            rafter.rotation.z = -side * slopeAngle;
            parent.add(rafter);
          }
        }

        [-1, 1].forEach((end) => {
          const barge = new THREE.Mesh(
            new THREE.BoxGeometry(slopeLen + 0.08, 0.24, 0.18),
            mats.timberDark
          );
          barge.position.set(side * (halfW * 0.5), baseY + roofH * 0.5 + 0.04, end * (L * 0.5 + overhangZ - 0.06));
          barge.rotation.z = -side * slopeAngle;
          parent.add(barge);
        });
      }
    });

    const ridge = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.28, L + overhangZ * 2 + 0.14),
      mats.timberDark
    );
    ridge.position.set(0, baseY + roofH + 0.08, 0);
    parent.add(ridge);

    // Triangular gable walls + timber truss
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-W * 0.5, 0);
    gableShape.lineTo(W * 0.5, 0);
    gableShape.lineTo(0, roofH);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.18, bevelEnabled: false });

    [-1, 1].forEach((end) => {
      const gz = end * (L * 0.5 - 0.09);
      const gable = new THREE.Mesh(gableGeo, mats.plaster);
      gable.position.set(0, baseY, gz - 0.09);
      parent.add(gable);

      {
        const kp = new THREE.Mesh(new THREE.BoxGeometry(0.18, roofH - 0.1, 0.16), mats.timberDark);
        kp.position.set(0, baseY + roofH * 0.5, end * (L * 0.5 + 0.02));
        parent.add(kp);

        const collar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.52, 0.16, 0.16), mats.timberDark);
        collar.position.set(0, baseY + roofH * 0.45, end * (L * 0.5 + 0.02));
        parent.add(collar);
      }

      if (lod === 0) {
        [-1, 1].forEach((s) => {
          const strut = new THREE.Mesh(new THREE.BoxGeometry(0.14, roofH * 0.52, 0.15), mats.timberDark);
          strut.position.set(s * W * 0.17, baseY + roofH * 0.24, end * (L * 0.5 + 0.02));
          strut.rotation.z = s * 0.52;
          parent.add(strut);
        });
      }
    });

    if (lod === 0) {
      [-1, 1].forEach((end) => {
        const fPost = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.1), mats.ironDark);
        fPost.position.set(0, baseY + roofH + 0.35, end * (L * 0.5 + overhangZ * 0.65));
        parent.add(fPost);
      });
    }

    // True gable dormers: 100% preserved across LOD0/LOD1/LOD2 (never deleted!)
    {
      const dormerCount = opts.dormers || 0;
      for (let d = 0; d < dormerCount; d++) {
        const zOff = dormerCount === 1 ? 0 : (d === 0 ? -L * 0.24 : L * 0.24);
        const dSide = opts.dormerSide || 1;
        addTrueGableDormer(parent, mats, roofMat, dSide * (W * 0.28), baseY + roofH * 0.44, zOff, dSide, lod);
      }
    }

    // Stepped stone chimney(s)
    const chimneys = opts.chimneys || 0;
    for (let c = 0; c < chimneys; c++) {
      const cz = chimneys === 1 ? -L * 0.28 : (c === 0 ? -L * 0.32 : L * 0.25);
      const cx = -0.35;
      const chH = roofH + 1.05;
      const ch = new THREE.Group(); ch.userData.lodPart = 'chimney';
      ch.position.set(cx, baseY + chH * 0.5 - 0.1, cz);

      const stack = new THREE.Mesh(new THREE.BoxGeometry(0.76, chH, 0.76), mats.castleStone);
      ch.add(stack);

      if (lod <= 1) {
        const cap1 = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.18, 0.94), mats.castleStoneTrim);
        cap1.position.y = chH * 0.5 + 0.08;
        ch.add(cap1);
        const flue = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.56), mats.ironDark);
        flue.position.y = chH * 0.5 + 0.18;
        ch.add(flue);
        if (lod === 0) {
          [-0.14, 0.14].forEach((pz) => {
            const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.34, 6), mats.roofTerracotta);
            pot.position.set(0, chH * 0.5 + 0.34, pz);
            ch.add(pot);
          });
        }
      }

      const smokeMarker = new THREE.Object3D();
      smokeMarker.position.set(0, chH * 0.5 + 0.4, 0);
      smokeMarker.userData.isSmokeEmitter = true;
      ch.add(smokeMarker);
      parent.add(ch);
    }
  }

  function addTimberFraming(parent, mats, uW, uL, baseY, storyH, lod) {
    const beamT = 0.18;
    // Sill & eaves beams
    [baseY + 0.08, baseY + storyH - 0.08].forEach((by) => {
      [-1, 1].forEach((s) => {
        const bx = new THREE.Mesh(new THREE.BoxGeometry(uW + 0.12, beamT, beamT), mats.timberDark);
        bx.position.set(0, by, s * (uL * 0.5 + 0.02));
        parent.add(bx);
        const bz = new THREE.Mesh(new THREE.BoxGeometry(beamT, beamT, uL + 0.12), mats.timberDark);
        bz.position.set(s * (uW * 0.5 + 0.02), by, 0);
        parent.add(bz);
      });
    });

    // Keep corner & center structural timber posts across LOD0/LOD1/LOD2 so half-timber silhouette never vanishes!

    const xPosts = lod === 0 ? [-uW * 0.5, -uW * 0.18, uW * 0.18, uW * 0.5] : [-uW * 0.5, uW * 0.5];
    const zPosts = lod === 0 ? [-uL * 0.5, -uL * 0.17, uL * 0.17, uL * 0.5] : [-uL * 0.5, 0, uL * 0.5];

    [-1, 1].forEach((end) => {
      xPosts.forEach((px) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(beamT, storyH, beamT), mats.timberDark);
        post.position.set(px, baseY + storyH * 0.5, end * (uL * 0.5 + 0.01));
        parent.add(post);
      });
      if (lod === 0) {
        const midRail = new THREE.Mesh(new THREE.BoxGeometry(uW + 0.08, 0.14, 0.14), mats.timberDark);
        midRail.position.set(0, baseY + storyH * 0.45, end * (uL * 0.5 + 0.02));
        parent.add(midRail);
      }
    });

    [-1, 1].forEach((side) => {
      zPosts.forEach((pz) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(beamT, storyH, beamT), mats.timberDark);
        post.position.set(side * (uW * 0.5 + 0.01), baseY + storyH * 0.5, pz);
        parent.add(post);
      });
      if (lod === 0) {
        [-1, 1].forEach((end) => {
          const brace = new THREE.Mesh(new THREE.BoxGeometry(0.14, storyH * 0.85, 0.14), mats.timberDark);
          brace.position.set(side * (uW * 0.5 + 0.02), baseY + storyH * 0.5, end * (uL * 0.34));
          brace.rotation.x = end * 0.55;
          parent.add(brace);
        });
      }
    });
  }

  /**
   * 1. Standard 2-story Half-Timbered Medieval Townhouse (V1.1 upgraded)
   */
  function createHalfTimberHouse(mats, opts) {
    const o = Object.assign(
      {
        width: 4.4,
        length: 6.2,
        dormers: 2,
        dormerSide: 1,
        chimneys: 1,
        hasAwning: false,
        hasCourtyard: false,
        hasBarrels: true,
        roofStyle: 'orange',
        detail: 'high',
        scale: 1.0,
      },
      opts || {}
    );
    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);

    const group = new THREE.Group();
    const W = o.width;
    const L = o.length;
    const baseH = 1.25;
    const upperH = 1.75;
    const roofH = W * 0.58;

    // Underground anti-float skirt
    const subSkirt = new THREE.Mesh(new THREE.BoxGeometry(W + 0.18, 0.36, L + 0.18), mats.foundationStone);
    subSkirt.position.y = -0.18;
    group.add(subSkirt);

    // 1. Stone foundation story
    const foundation = new THREE.Mesh(new THREE.BoxGeometry(W, baseH, L), mats.foundationStone);
    foundation.position.y = baseH * 0.5;
    group.add(foundation);

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(W + 0.14, 0.22, L + 0.14), mats.timberDark);
    skirt.position.y = 0.11;
    group.add(skirt);

    // 2. Jettied cream plaster upper story + cantilevered corbel brackets
    const uW = W + 0.26;
    const uL = L + 0.26;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(uW, upperH, uL), mats.plaster);
    upper.position.y = baseH + upperH * 0.5;
    group.add(upper);

    if (lod === 0) {
      [-L * 0.36, 0, L * 0.36].forEach((bz) => {
        [-1, 1].forEach((side) => {
          const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.16), mats.timberDark);
          corbel.position.set(side * (W * 0.5 + 0.05), baseH - 0.12, bz);
          corbel.rotation.z = side * 0.42;
          group.add(corbel);
        });
      });
    }

    // 3. 3D Dark Walnut Timber Framing
    addTimberFraming(group, mats, uW, uL, baseH, upperH, lod);

    // 4. Recessed framed glowing windows + flower boxes
    [-1, 1].forEach((end) => {
      addFramedWindow(group, mats, 0, baseH + upperH * 0.56, end * (uL * 0.5 + 0.02), 0.92, 0.78, end === 1 ? 0 : Math.PI, lod, end === 1);
      addFramedWindow(group, mats, 0, baseH * 0.54, end * (L * 0.5 + 0.02), 0.68, 0.62, end === 1 ? 0 : Math.PI, lod, false);
    });

    // Side recessed wooden door with stone doorstep
    if (lod <= 1) {
      const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.44, 1.06), mats.timberDark);
      doorFrame.position.set(W * 0.5 + 0.03, 0.72, L * 0.15);
      group.add(doorFrame);
    }
    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.32, 0.86), mats.timberMid);
    doorPanel.position.set(W * 0.5 + 0.06, 0.68, L * 0.15);
    doorPanel.userData.lodPart = 'door';
    group.add(doorPanel);
    if (lod === 0) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 1.18), mats.castleStoneTrim);
      step.position.set(W * 0.5 + 0.20, 0.08, L * 0.15);
      group.add(step);
      // Carved stone/timber door lintel + wrought-iron wall lantern beside entrance
      const dHeader = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 1.24), mats.castleStoneTrim);
      dHeader.position.set(W * 0.5 + 0.08, 1.46, L * 0.15);
      group.add(dHeader);
      const lArm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.06), mats.ironDark);
      lArm.position.set(W * 0.5 + 0.16, 1.22, L * 0.15 - 0.68);
      group.add(lArm);
      const lGlow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.14), mats.windowGlow);
      lGlow.position.set(W * 0.5 + 0.28, 1.09, L * 0.15 - 0.68);
      group.add(lGlow);
      // Corner stone quoins (底楼石砌转角咬合块)
      [-1, 1].forEach((sx) => {
        [-1, 1].forEach((sz) => {
          for (let q = 0; q < 3; q++) {
            const quoin = new THREE.Mesh(
              new THREE.BoxGeometry(q % 2 === 0 ? 0.34 : 0.22, 0.26, q % 2 === 0 ? 0.22 : 0.34),
              mats.castleStoneTrim
            );
            quoin.position.set(sx * (W * 0.5 - 0.06), 0.34 + q * 0.34, sz * (L * 0.5 - 0.06));
            group.add(quoin);
          }
        });
      });
    }

    [-L * 0.25, L * 0.25].forEach((wz) => {
      addFramedWindow(group, mats, uW * 0.5 + 0.02, baseH + upperH * 0.56, wz, 0.76, 0.72, Math.PI * 0.5, lod, wz < 0);
    });

    // 5. Steep Terracotta Pitched Roof + True Gable Dormers + Chimney
    addPitchedRoof(group, mats, uW, uL, baseH + upperH, roofH, o, lod);

    // 6. Micro props
    if (o.hasBarrels && lod === 0) {
      const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.26, 0.62, 8), mats.timberMid);
      b1.position.set(W * 0.5 + 0.45, 0.31, -L * 0.28);
      group.add(b1);
      const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.58, 8), mats.timberDark);
      b2.position.set(W * 0.5 + 0.92, 0.29, -L * 0.14);
      group.add(b2);
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.52, 0.58), mats.palisadeWood);
      crate.position.set(W * 0.5 + 0.52, 0.26, -L * 0.42);
      crate.rotation.y = 0.3;
      group.add(crate);
    }

    if (o.hasAwning) {
      const awning = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.10, 2.25), mats.awningRed);
      awning.position.set(W * 0.5 + 0.75, 1.65, L * 0.15);
      awning.rotation.z = -0.34;
      awning.userData.lodPart = 'awning';
      group.add(awning);
      if (lod <= 1) {
        const pSegs = lod === 0 ? 6 : 4;
        [-0.95, 0.95].forEach((dz) => {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.48, pSegs), mats.timberDark);
          pole.position.set(W * 0.5 + 1.4, 0.74, L * 0.15 + dz);
          group.add(pole);
        });
      }
    }

    if (o.hasCourtyard && lod <= 1) {
      const segs = lod === 0 ? 10 : 6;
      const rad = 2.6;
      for (let i = 0; i < segs; i++) {
        const a = -Math.PI * 0.45 + (i / (segs - 1)) * Math.PI * 0.9;
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.65, 0.75), mats.castleStone);
        st.position.set(W * 0.45 + Math.cos(a) * rad, 0.32, Math.sin(a) * rad);
        st.rotation.y = -a;
        group.add(st);
      }
    }

    group.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(group, {
      assetId: 'house_standard',
      category: 'residential',
      detail: o.detail,
      footprint: {
        w: Number(((W + (o.hasCourtyard ? 3.2 : 1.2)) * o.scale).toFixed(2)),
        d: Number(((L + 1.0) * o.scale).toFixed(2)),
        h: Number(((baseH + upperH + roofH + 1.1) * o.scale).toFixed(2)),
      },
    });
  }

  /**
   * 2. Compact 1-Story Rural Cottage (for low-density / farmland edge)
   */
  function createCottage(mats, opts) {
    const o = Object.assign({ roofStyle: 'thatch', detail: 'high', scale: 1.0 }, opts || {});
    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);
    const group = new THREE.Group();
    const W = 3.8;
    const L = 4.8;
    const baseH = 0.55;
    const wallH = 1.65;
    const roofH = 2.35;

    const subSkirt = new THREE.Mesh(new THREE.BoxGeometry(W + 0.16, 0.35, L + 0.16), mats.foundationStone);
    subSkirt.position.y = -0.175;
    group.add(subSkirt);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(W + 0.08, baseH, L + 0.08), mats.foundationStone);
    plinth.position.y = baseH * 0.5;
    group.add(plinth);

    const wall = new THREE.Mesh(new THREE.BoxGeometry(W, wallH, L), mats.plasterWarm);
    wall.position.y = baseH + wallH * 0.5;
    group.add(wall);

    addTimberFraming(group, mats, W, L, baseH, wallH, lod);

    // Front wooden door + glowing side windows
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.45, 0.16), mats.timberDark);
    door.position.set(0, 0.725, L * 0.5 + 0.04);
    group.add(door);
    addFramedWindow(group, mats, W * 0.5 + 0.02, baseH + wallH * 0.52, 0, 0.74, 0.68, Math.PI * 0.5, lod, true);
    addFramedWindow(group, mats, -W * 0.5 - 0.02, baseH + wallH * 0.52, 0, 0.74, 0.68, -Math.PI * 0.5, lod, false);

    addPitchedRoof(group, mats, W, L, baseH + wallH, roofH, {
      roofStyle: o.roofStyle,
      dormers: 0,
      chimneys: 1,
    }, lod);

    // Firewood stack beside cottage
    if (lod === 0) {
      for (let i = 0; i < 3; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.05, 6), mats.palisadeWood);
        log.rotation.x = Math.PI * 0.5;
        log.position.set(-W * 0.5 - 0.25, 0.12 + (i === 2 ? 0.18 : 0), -L * 0.2 + (i === 1 ? 0.22 : (i === 2 ? 0.11 : 0)));
        group.add(log);
      }
    }

    group.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(group, {
      assetId: 'house_cottage',
      category: 'residential',
      detail: o.detail,
      footprint: { w: Number((4.8 * o.scale).toFixed(2)), d: Number((5.6 * o.scale).toFixed(2)), h: Number((5.6 * o.scale).toFixed(2)) },
    });
  }

  /**
   * 3. L-Shaped Corner Manor House
   */
  function createLManor(mats, opts) {
    const o = Object.assign({ detail: 'high', scale: 1.0 }, opts || {});
    const group = new THREE.Group();

    const mainWing = createHalfTimberHouse(mats, {
      width: 4.4,
      length: 7.4,
      dormers: 2,
      dormerSide: 1,
      chimneys: 2,
      hasAwning: true,
      hasCourtyard: false,
      hasBarrels: true,
      roofStyle: 'orange',
      detail: o.detail,
      scale: 1.0,
    });
    mainWing.position.set(-1.1, 0, 0);
    group.add(mainWing);

    const sideWing = createHalfTimberHouse(mats, {
      width: 3.8,
      length: 5.2,
      dormers: 1,
      dormerSide: 1,
      chimneys: 0,
      hasAwning: false,
      hasCourtyard: false,
      hasBarrels: false,
      roofStyle: 'terracotta',
      detail: o.detail,
      scale: 0.94,
    });
    sideWing.rotation.y = Math.PI * 0.5;
    sideWing.position.set(1.8, 0, -1.6);
    group.add(sideWing);

    group.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(group, {
      assetId: 'house_l_manor',
      category: 'residential',
      detail: o.detail,
      footprint: { w: Number((8.2 * o.scale).toFixed(2)), d: Number((8.2 * o.scale).toFixed(2)), h: Number((7.2 * o.scale).toFixed(2)) },
    });
  }

  /**
   * 4. Tall 3-Story Jettied Merchant Townhouse (for dense old-town core)
   */
  function createMerchantTownhouse(mats, opts) {
    const o = Object.assign({
      width: 4.2,
      length: 5.4,
      roofStyle: 'orange',
      hasAwning: true,
      detail: 'high',
      scale: 1.0,
    }, opts || {});
    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);
    const group = new THREE.Group();

    const W = o.width;
    const L = o.length;
    const h1 = 1.6;
    const h2 = 1.75;
    const h3 = 1.75;
    const roofH = 2.95;

    const subSkirt = new THREE.Mesh(new THREE.BoxGeometry(W + 0.16, 0.36, L + 0.16), mats.foundationStone);
    subSkirt.position.y = -0.18;
    group.add(subSkirt);

    // Ground stone shopfront
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(W, h1, L), mats.castleStone);
    s1.position.y = h1 * 0.5;
    group.add(s1);

    // 2nd story (jettied +0.26m)
    const w2 = W + 0.26, l2 = L + 0.26;
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(w2, h2, l2), mats.plaster);
    s2.position.y = h1 + h2 * 0.5;
    group.add(s2);
    addTimberFraming(group, mats, w2, l2, h1, h2, lod);

    // 3rd story (double-jettied +0.52m)
    const w3 = W + 0.52, l3 = L + 0.52;
    const s3 = new THREE.Mesh(new THREE.BoxGeometry(w3, h3, l3), mats.plasterWarm);
    s3.position.y = h1 + h2 + h3 * 0.5;
    group.add(s3);
    addTimberFraming(group, mats, w3, l3, h1 + h2, h3, lod);

    // Shopfront awning & timber door
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.42, 0.18), mats.timberDark);
    door.position.set(-0.7, 0.71, L * 0.5 + 0.04);
    group.add(door);
    addFramedWindow(group, mats, 0.85, 0.85, L * 0.5 + 0.04, 1.15, 0.78, 0, lod, false);

    // LOD0: 3D timber corbel brackets under both 2nd & 3rd floor jetties + door lantern
    if (lod === 0) {
      [-W * 0.34, 0, W * 0.34].forEach((bx) => {
        [-1, 1].forEach((end) => {
          const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.30, 0.24), mats.timberDark);
          c2.position.set(bx, h1 - 0.10, end * (L * 0.5 + 0.06));
          c2.rotation.x = -end * 0.42;
          group.add(c2);
          const c3 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.30, 0.24), mats.timberDark);
          c3.position.set(bx, h1 + h2 - 0.10, end * (l2 * 0.5 + 0.06));
          c3.rotation.x = -end * 0.42;
          group.add(c3);
        });
      });
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.16, 0.42), mats.castleStoneTrim);
      step.position.set(-0.7, 0.08, L * 0.5 + 0.22);
      group.add(step);
    }

    if (o.hasAwning && lod <= 1) {
      const awning = new THREE.Mesh(new THREE.BoxGeometry(Math.min(2.6, W * 0.62), 0.10, 1.20), mats.awningBlue);
      awning.position.set(0.15, 1.62, L * 0.5 + 0.58);
      awning.rotation.x = 0.32;
      group.add(awning);
    }

    // Upper floor windows (front, back & sides!)
    [-1, 1].forEach((end) => {
      const rot = end === 1 ? 0 : Math.PI;
      const wxOff = Math.min(0.85, W * 0.22);
      addFramedWindow(group, mats, -wxOff, h1 + h2 * 0.55, end * (l2 * 0.5 + 0.02), 0.78, 0.76, rot, lod, end === 1);
      addFramedWindow(group, mats, wxOff, h1 + h2 * 0.55, end * (l2 * 0.5 + 0.02), 0.78, 0.76, rot, lod, end === 1);
      addFramedWindow(group, mats, 0, h1 + h2 + h3 * 0.55, end * (l3 * 0.5 + 0.02), 1.02, 0.82, rot, lod, false);
    });
    if (lod <= 1) {
      [-1, 1].forEach((side) => {
        const sRot = side === 1 ? Math.PI * 0.5 : -Math.PI * 0.5;
        addFramedWindow(group, mats, side * (w2 * 0.5 + 0.02), h1 + h2 * 0.55, 0, 0.74, 0.72, sRot, lod, false);
        addFramedWindow(group, mats, side * (w3 * 0.5 + 0.02), h1 + h2 + h3 * 0.55, 0, 0.74, 0.72, sRot, lod, false);
      });
    }

    addPitchedRoof(group, mats, w3, l3, h1 + h2 + h3, roofH, {
      roofStyle: o.roofStyle,
      dormers: 1,
      dormerSide: 1,
      chimneys: 1,
    }, lod);

    group.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(group, {
      assetId: 'house_tall_merchant',
      category: 'residential',
      detail: o.detail,
      footprint: { w: Number((5.8 * o.scale).toFixed(2)), d: Number((7.2 * o.scale).toFixed(2)), h: Number((9.2 * o.scale).toFixed(2)) },
    });
  }

  window.MedievalAssets.createHalfTimberHouse = createHalfTimberHouse;
  window.MedievalAssets.createCottage = createCottage;
  window.MedievalAssets.createLManor = createLManor;
  window.MedievalAssets.createMerchantTownhouse = createMerchantTownhouse;
})();
