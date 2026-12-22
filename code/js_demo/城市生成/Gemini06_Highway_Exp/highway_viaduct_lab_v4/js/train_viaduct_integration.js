'use strict';

// ============================================================================
// INTEGRATED 3D STEAM TRAIN + ELEVATED RAIL + 15° SLOPE & SWITCHBACK MODULE
// Ported locomotive/tender/wagon 3D geometry from `蒸汽火车v2.1/js/trains.js`
// Integrated cleanly into `highway_viaduct_lab_v4` Topic 2 (Three.js 3D Lab):
//   1. Elevated / Lowered Railway Viaduct (0m ground <-> 28m top viaduct) + Live Train
//   2. Mountain Slope (0°~20°, default 15° = 26.8% grade) Direct Climb vs Auto Switchback
//      - Highway Hairpin Switchbacks (<= 6.0% / 3.4°)
//      - Railway Cross-Slope Spiral / Zigzag Viaduct (<= 3.5% / 2.0°)
// ============================================================================

(function () {
  let _mats = null;
  let _geos = null;

  function ensureTrainAssets() {
    if (_mats) return;
    _mats = {
      steel:     new THREE.MeshStandardMaterial({ color: 0x363e47, roughness: 0.52, metalness: 0.50 }),
      bright:    new THREE.MeshStandardMaterial({ color: 0xa6b3c0, roughness: 0.25, metalness: 0.85 }),
      iron:      new THREE.MeshStandardMaterial({ color: 0x1e2329, roughness: 0.72, metalness: 0.35 }),
      boiler:    new THREE.MeshStandardMaterial({ color: 0x242a32, roughness: 0.56, metalness: 0.34 }),
      accent:    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.52, metalness: 0.20 }),
      coal:      new THREE.MeshStandardMaterial({ color: 0x181a1e, roughness: 0.96 }),
      brass:     new THREE.MeshStandardMaterial({ color: 0xd4a437, roughness: 0.32, metalness: 0.78 }),
      wood:      new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.86 }),
      woodLight: new THREE.MeshStandardMaterial({ color: 0xd4b483, roughness: 0.84 }),
      white:     new THREE.MeshStandardMaterial({ color: 0xeef1f4, roughness: 0.70 }),
      warm:      new THREE.MeshBasicMaterial({ color: 0xffe49e }),
      fire:      new THREE.MeshBasicMaterial({ color: 0xff7b29 }),
      container: new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.50, metalness: 0.25 }),
      railSteel: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.32, metalness: 0.82 }),
      sleeper:   new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.90 }),
      ballast:   new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.94 }),
      pier:           new THREE.MeshStandardMaterial({ color: 0xa5a49c, roughness: 0.88 }),
      cap:            new THREE.MeshStandardMaterial({ color: 0x8d8e87, roughness: 0.80 }),
      girder:         new THREE.MeshStandardMaterial({ color: 0x9ea29d, roughness: 0.82 }),
      bridgeSteel:    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.65 }),
      tunnelStone:    new THREE.MeshStandardMaterial({ color: 0x6b6f6a, roughness: 0.92 }),
      ballastDark:    new THREE.MeshStandardMaterial({ color: 0x4b525a, roughness: 0.95 }),
      tiePlate:       new THREE.MeshStandardMaterial({ color: 0x262b31, roughness: 0.55, metalness: 0.60 }),
      lightCyan:      new THREE.MeshBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: 0.86 }),
    };
    _geos = {
      wheelSmall: (() => { const g = new THREE.CylinderGeometry(0.36, 0.36, 0.16, 10); g.rotateZ(Math.PI / 2); return g; })(),
      wheelDrive: (() => { const g = new THREE.CylinderGeometry(0.58, 0.58, 0.18, 14); g.rotateZ(Math.PI / 2); return g; })(),
      wheelRim:   (() => { const g = new THREE.TorusGeometry(0.56, 0.055, 6, 14); g.rotateY(Math.PI / 2); return g; })(),
      axle:       (() => { const g = new THREE.CylinderGeometry(0.065, 0.065, 1.85, 6); g.rotateZ(Math.PI / 2); return g; })(),
      buffer:     (() => { const g = new THREE.CylinderGeometry(0.14, 0.12, 0.32, 8); g.rotateX(Math.PI / 2); return g; })(),
    };
  }

  function buildBogie(zOffset, wheelList) {
    const bg = new THREE.Group();
    bg.position.set(0, 0.36, zOffset);
    [-0.94, 0.94].forEach((sx) => {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 1.56), _mats.steel);
      frame.position.set(sx, 0.04, 0);
      bg.add(frame);
    });
    const bolster = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.16, 0.36), _mats.iron);
    bolster.position.y = 0.14;
    bg.add(bolster);
    [-0.56, 0.56].forEach((az) => {
      const axleGroup = new THREE.Group();
      axleGroup.position.set(0, 0, az);
      axleGroup.add(new THREE.Mesh(_geos.axle, _mats.iron));
      [-0.82, 0.82].forEach((wx) => {
        const w = new THREE.Mesh(_geos.wheelSmall, _mats.steel);
        w.position.x = wx;
        axleGroup.add(w);
      });
      bg.add(axleGroup);
      if (wheelList) wheelList.push(axleGroup);
    });
    return bg;
  }

  // Ported 2-6-0 Steam Locomotive from `蒸汽火车v2.1/js/trains.js`
  function buildSteamLocomotiveMesh() {
    ensureTrainAssets();
    const g = new THREE.Group();
    const driveWheels = [];
    const siderods = [];

    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.48, 6.7), _mats.iron);
    frame.position.set(0, 0.82, 0.1);
    frame.castShadow = true;
    g.add(frame);

    [-1.08, 1.08].forEach((rx) => {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 4.9), _mats.accent);
      board.position.set(rx, 1.24, 0.85);
      g.add(board);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 4.3, 6), _mats.brass);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(rx * 0.88, 2.02, 0.9);
      g.add(rail);
    });

    const frontBeam = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.44, 0.34), _mats.accent);
    frontBeam.position.set(0, 0.84, 3.45);
    g.add(frontBeam);
    [-0.78, 0.78].forEach((bx) => {
      const buf = new THREE.Mesh(_geos.buffer, _mats.steel);
      buf.position.set(bx, 0.86, 3.70);
      g.add(buf);
    });

    const pilotCore = new THREE.Mesh(new THREE.ConeGeometry(0.88, 0.96, 4), _mats.iron);
    pilotCore.rotation.x = Math.PI / 2;
    pilotCore.rotation.y = Math.PI / 4;
    pilotCore.position.set(0, 0.44, 3.68);
    g.add(pilotCore);

    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.88, 3.45, 14), _mats.boiler);
    boiler.rotation.x = Math.PI / 2;
    boiler.position.set(0, 1.82, 0.45);
    boiler.castShadow = true;
    g.add(boiler);

    const smokebox = new THREE.Mesh(new THREE.CylinderGeometry(0.90, 0.90, 1.35, 14), _mats.iron);
    smokebox.rotation.x = Math.PI / 2;
    smokebox.position.set(0, 1.82, 2.55);
    g.add(smokebox);

    [-0.85, 0.05, 0.95, 1.85].forEach((bz) => {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.90, 0.90, 0.11, 14), _mats.brass);
      band.rotation.x = Math.PI / 2;
      band.position.set(0, 1.82, bz);
      g.add(band);
    });

    const stackTube = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 1.45, 10), _mats.iron);
    stackTube.position.set(0, 3.18, 2.60);
    const stackCrown = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.055, 6, 10).rotateX(Math.PI / 2), _mats.brass);
    stackCrown.position.set(0, 3.88, 2.60);
    g.add(stackTube, stackCrown);

    const steamDome = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.65, 10), _mats.accent);
    steamDome.position.set(0, 2.86, 0.35);
    const sandDome = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.52, 10), _mats.boiler);
    sandDome.position.set(0, 2.80, 1.45);
    g.add(steamDome, sandDome);

    const lampLens = new THREE.Mesh(new THREE.CircleGeometry(0.24, 10), _mats.warm);
    lampLens.position.set(0, 2.74, 3.38);
    g.add(lampLens);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.26, 2.28, 2.15), _mats.accent);
    cab.position.set(0, 2.20, -2.08);
    cab.castShadow = true;
    g.add(cab);

    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.22, 2.52), _mats.iron);
    cabRoof.position.set(0, 3.42, -2.10);
    g.add(cabRoof);

    [-1.15, 1.15].forEach((wx) => {
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.78, 1.15), _mats.warm);
      pane.position.set(wx, 2.48, -2.05);
      g.add(pane);
    });
    const firebox = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, 0.14), _mats.fire);
    firebox.position.set(0, 1.72, -3.16);
    g.add(firebox);

    [-1.22, 0.08, 1.38].forEach((wz) => {
      const wg = new THREE.Group();
      wg.position.set(0, 0.58, wz);
      wg.add(new THREE.Mesh(_geos.axle, _mats.iron));
      [-0.90, 0.90].forEach((wx) => {
        const disc = new THREE.Mesh(_geos.wheelDrive, _mats.accent);
        disc.position.x = wx;
        const rim = new THREE.Mesh(_geos.wheelRim, _mats.bright);
        rim.position.x = wx;
        const cw = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.52), _mats.white);
        cw.position.set(wx, -0.26, 0);
        wg.add(disc, rim, cw);
      });
      g.add(wg);
      driveWheels.push({ group: wg, ratio: 1.0 });
    });

    [-1.06, 1.06].forEach((sx, sideIdx) => {
      const rod = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.13, 2.95), _mats.bright);
      rod.position.set(sx, 0.58, 0.08);
      g.add(rod);
      siderods.push({ mesh: rod, baseY: 0.58, baseZ: 0.08, phaseOff: sideIdx * Math.PI * 0.5 });
    });

    g.userData.driveWheels = driveWheels;
    g.userData.siderods = siderods;
    return g;
  }

  function buildTenderMesh() {
    ensureTrainAssets();
    const g = new THREE.Group();
    const wheels = [];
    const sill = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.34, 4.15), _mats.iron);
    sill.position.set(0, 0.76, 0);
    g.add(sill, buildBogie(-1.15, wheels), buildBogie(1.15, wheels));
    const tank = new THREE.Mesh(new THREE.BoxGeometry(2.08, 1.38, 3.88), _mats.boiler);
    tank.position.set(0, 1.62, 0);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.24, 3.92), _mats.accent);
    stripe.position.set(0, 1.56, 0);
    const coalHeap = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), _mats.coal);
    coalHeap.scale.set(0.84, 0.52, 1.45);
    coalHeap.position.set(0, 2.42, 0.35);
    g.add(tank, stripe, coalHeap);
    g.userData.wheels = wheels;
    return g;
  }

  function buildFreightWagonMesh(kind) {
    ensureTrainAssets();
    const g = new THREE.Group();
    const wheels = [];
    const sill = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.32, 5.15), _mats.iron);
    sill.position.y = 0.76;
    g.add(sill, buildBogie(-1.55, wheels), buildBogie(1.55, wheels));

    if (kind === 'coal') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(2.04, 1.35, 4.75), _mats.steel);
      box.position.y = 1.58;
      const heap = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), _mats.coal);
      heap.scale.set(0.85, 0.45, 1.85);
      heap.position.y = 2.28;
      g.add(box, heap);
    } else if (kind === 'timber') {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.16, 4.85), _mats.wood);
      deck.position.y = 1.00;
      g.add(deck);
      for (let r = 0; r < 2; r++) {
        for (let c = -1; c <= 1; c++) {
          const log = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 4.55, 8), _mats.woodLight);
          log.rotation.x = Math.PI / 2;
          log.position.set(c * 0.52, 1.32 + r * 0.44, 0);
          g.add(log);
        }
      }
    } else {
      const cont = new THREE.Mesh(new THREE.BoxGeometry(2.08, 1.85, 4.72), _mats.container);
      cont.position.y = 1.86;
      const band = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.22, 4.74), _mats.white);
      band.position.y = 1.86;
      g.add(cont, band);
    }
    g.userData.wheels = wheels;
    return g;
  }

  // Build full 5-car train consist (Loco + Tender + 3 Wagons)
  function createSteamTrainConsist(scale) {
    const s = scale || 1.15;
    const cars = [
      { mesh: buildSteamLocomotiveMesh(), offsetM: 0, isLoco: true },
      { mesh: buildTenderMesh(), offsetM: 6.2 * s },
      { mesh: buildFreightWagonMesh('coal'), offsetM: 11.4 * s },
      { mesh: buildFreightWagonMesh('timber'), offsetM: 17.2 * s },
      { mesh: buildFreightWagonMesh('container'), offsetM: 23.0 * s },
    ];
    for (const c of cars) c.mesh.scale.setScalar(s);
    return cars;
  }

  // Build a 3D railway track + viaduct deck + sleepers + steel rails + concrete piers along pts3
  // Ported v2.3 `蒸汽火车v2.1/js/rail_network.js` Swept-Profile Builder
  function buildSweptProfile3D(pts, startIdx, endIdx, profilePts, mat, castShadow = false) {
    if (endIdx - startIdx < 1) return null;
    const count = endIdx - startIdx + 1;
    const pLen = profilePts.length;
    const positions = new Float32Array(count * pLen * 3);
    const indices = [];
    let vOff = 0;
    for (let i = startIdx; i <= endIdx; i++) {
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const tx = next.x - prev.x, tz = next.z - prev.z;
      const tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl, nz = tx / tl;
      for (let j = 0; j < pLen; j++) {
        const pr = profilePts[j];
        positions[vOff++] = p.x + nx * pr.l;
        positions[vOff++] = p.y + pr.y;
        positions[vOff++] = p.z + nz * pr.l;
      }
    }
    for (let i = 0; i < count - 1; i++) {
      const r0 = i * pLen;
      const r1 = (i + 1) * pLen;
      for (let j = 0; j < pLen - 1; j++) {
        indices.push(r0 + j, r1 + j, r1 + j + 1);
        indices.push(r0 + j, r1 + j + 1, r0 + j + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    return mesh;
  }

  // Build v2.3 Railway Track: Ground Ballast + Elevated Concrete Box Girder + Double Steel Handrails + Twin-Column Hammerhead Piers + Stone Abutments + 3D I-Rails + Cyan Light Strip
  function buildRailwayViaductGroup(pts, showPiers, pierSpacing) {
    ensureTrainAssets();
    const grp = new THREE.Group();
    if (!pts || pts.length < 2) return { group: grp, pierCount: 0, totalLen: 0 };

    const cum = buildCumDist(pts);
    const totalLen = cum[cum.length - 1] || 1;
    const halfGauge = 0.85;
    let pierCount = 0;

    // Classify ground (y <= 1.65m) vs elevated / rising / descending bridge ramp
    const isBridge = pts.map(p => p.y > 1.65);

    let segStart = 0;
    while (segStart < pts.length - 1) {
      const br = isBridge[segStart];
      let segEnd = segStart + 1;
      while (segEnd < pts.length - 1 && isBridge[segEnd] === br) segEnd++;

      if (!br) {
        const ballastProf = [
          { l: -2.05, y: -0.36 },
          { l: -1.38, y: -0.04 },
          { l:  1.38, y: -0.04 },
          { l:  2.05, y: -0.36 }
        ];
        const bMesh = buildSweptProfile3D(pts, segStart, segEnd, ballastProf, _mats.ballast, false);
        if (bMesh) grp.add(bMesh);
      } else {
        // v2.3 Concrete trapezoidal box girder (top 3.84m, bottom 2.36m, height 1.18m)
        const boxProfile = [
          { l: -1.92, y: -0.08 },
          { l:  1.92, y: -0.08 },
          { l:  1.92, y: -0.34 },
          { l:  1.18, y: -1.18 },
          { l: -1.18, y: -1.18 },
          { l: -1.92, y: -0.34 },
          { l: -1.92, y: -0.08 }
        ];
        const deck = buildSweptProfile3D(pts, segStart, segEnd, boxProfile, _mats.girder, true);
        if (deck) grp.add(deck);

        const deckBed = buildSweptProfile3D(pts, segStart, segEnd, [
          { l: -1.35, y: -0.06 },
          { l:  1.35, y: -0.06 }
        ], _mats.ballastDark, false);
        if (deckBed) grp.add(deckBed);

        // Side concrete crash curbs + double-bar steel handrails
        [-1.84, 1.84].forEach((side) => {
          const curbProf = [
            { l: side - 0.16, y: -0.08 },
            { l: side - 0.16, y:  0.34 },
            { l: side + 0.16, y:  0.34 },
            { l: side + 0.16, y: -0.08 }
          ];
          const curb = buildSweptProfile3D(pts, segStart, segEnd, curbProf, _mats.pier, false);
          if (curb) grp.add(curb);

          [0.72, 1.12].forEach((ry) => {
            const railProf = [
              { l: side - 0.05, y: ry },
              { l: side + 0.05, y: ry },
              { l: side + 0.05, y: ry + 0.08 },
              { l: side - 0.05, y: ry + 0.08 }
            ];
            const hr = buildSweptProfile3D(pts, segStart, segEnd, railProf, _mats.bridgeSteel, false);
            if (hr) grp.add(hr);
          });
        });

        // Instanced steel handrail posts
        const postS = [];
        for (let s = cum[segStart]; s <= cum[segEnd]; s += 4.5) postS.push(s);
        if (postS.length > 0) {
          const postGeo = new THREE.BoxGeometry(0.11, 0.92, 0.11);
          const posts = new THREE.InstancedMesh(postGeo, _mats.bridgeSteel, postS.length * 2);
          const dummy = new THREE.Object3D();
          let pIdx = 0;
          for (const s of postS) {
            const { pos, dir } = samplePolylineAtDist(pts, cum, s);
            const nx = -dir.z, nz = dir.x;
            const yaw = Math.atan2(dir.x, dir.z);
            [-1.84, 1.84].forEach((side) => {
              dummy.position.set(pos.x + nx * side, pos.y + 0.72, pos.z + nz * side);
              dummy.rotation.set(0, yaw, 0);
              dummy.updateMatrix();
              posts.setMatrixAt(pIdx++, dummy.matrix);
            });
          }
          posts.instanceMatrix.needsUpdate = true;
          grp.add(posts);
        }

        // v2.3 Hammerhead Pier Cap + Twin Cylindrical Columns + Footing
        if (showPiers) {
          const gap = Math.max(15, Math.min(20, pierSpacing || 16.5));
          const spanLen = cum[segEnd] - cum[segStart];
          const nPiers = Math.max(1, Math.floor(spanLen / gap));
          for (let k = 1; k <= nPiers; k++) {
            const s = cum[segStart] + (spanLen * k) / (nPiers + 1);
            const { pos, dir } = samplePolylineAtDist(pts, cum, s);
            if (pos.y < 2.4) continue;
            const pg = new THREE.Group();
            pg.position.set(pos.x, pos.y - 1.15, pos.z);
            pg.rotation.y = Math.atan2(dir.x, dir.z);

            const cap = new THREE.Mesh(new THREE.BoxGeometry(3.75, 0.72, 1.38), _mats.girder);
            cap.position.y = -0.32;
            cap.castShadow = true;
            pg.add(cap);

            const pierH = Math.max(1.2, pos.y - 1.5);
            [-0.95, 0.95].forEach((px) => {
              const col = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.58, pierH, 8), _mats.pier);
              col.position.set(px, -0.65 - pierH * 0.5, 0);
              col.castShadow = true;
              pg.add(col);
            });

            const foot = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.9, 1.85), _mats.pier);
            foot.position.set(0, -pos.y + 1.55, 0);
            pg.add(foot);

            grp.add(pg);
            pierCount++;
          }
        }

        // Stone Bridge Abutments at start/end of elevated ramp transition
        [segStart, segEnd].forEach((idx) => {
          const p = pts[idx];
          if (p.y < 1.2 || p.y > 6.5) return;
          const prev = pts[Math.max(0, idx - 1)], next = pts[Math.min(pts.length - 1, idx + 1)];
          const yaw = Math.atan2(next.x - prev.x, next.z - prev.z);
          const ab = new THREE.Mesh(new THREE.BoxGeometry(4.4, Math.max(1.8, p.y + 0.4), 2.4), _mats.tunnelStone);
          ab.position.set(p.x, (p.y - 0.1) * 0.5, p.z);
          ab.rotation.y = yaw;
          grp.add(ab);
        });
      }
      segStart = segEnd;
    }

    // 2. Twin 3D Steel I-Rails (railWeb + bright railHead)
    [-halfGauge, halfGauge].forEach((lat) => {
      const railWeb = [
        { l: lat - 0.11, y: 0.02 },
        { l: lat - 0.08, y: 0.17 },
        { l: lat + 0.08, y: 0.17 },
        { l: lat + 0.11, y: 0.02 }
      ];
      const mWeb = buildSweptProfile3D(pts, 0, pts.length - 1, railWeb, _mats.steel, false);
      if (mWeb) grp.add(mWeb);

      const railHead = [
        { l: lat - 0.085, y: 0.175 },
        { l: lat + 0.085, y: 0.175 }
      ];
      const mHead = buildSweptProfile3D(pts, 0, pts.length - 1, railHead, _mats.bright, false);
      if (mHead) grp.add(mHead);
    });

    // 3. v2.3 Signature Glowing Cyan Light-Rail Guide Strip down center
    const lightStrip = buildSweptProfile3D(pts, 0, pts.length - 1, [
      { l: -0.12, y: 0.13 },
      { l:  0.12, y: 0.13 }
    ], _mats.lightCyan, false);
    if (lightStrip) grp.add(lightStrip);

    // 4. Instanced Wooden Sleepers + Iron Tie-Plates
    const sleeperGap = 1.6;
    const sleeperCount = Math.max(2, Math.floor(totalLen / sleeperGap));
    const sleeperGeo = new THREE.BoxGeometry(2.65, 0.12, 0.24);
    const plateGeo = new THREE.BoxGeometry(0.32, 0.05, 0.28);
    const sleepers = new THREE.InstancedMesh(sleeperGeo, _mats.sleeper, sleeperCount);
    const plates = new THREE.InstancedMesh(plateGeo, _mats.tiePlate, sleeperCount * 2);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < sleeperCount; i++) {
      const s = (i + 0.5) * (totalLen / sleeperCount);
      const { pos, dir } = samplePolylineAtDist(pts, cum, s);
      const yaw = Math.atan2(dir.x, dir.z);
      const pitch = -Math.asin(Math.max(-0.99, Math.min(0.99, dir.y)));
      dummy.position.set(pos.x, pos.y + 0.01, pos.z);
      dummy.rotation.set(pitch, yaw, 0, 'YXZ');
      dummy.updateMatrix();
      sleepers.setMatrixAt(i, dummy.matrix);

      const nx = -dir.z, nz = dir.x;
      [-halfGauge, halfGauge].forEach((lat, sideIdx) => {
        dummy.position.set(pos.x + nx * lat, pos.y + 0.07, pos.z + nz * lat);
        dummy.updateMatrix();
        plates.setMatrixAt(i * 2 + sideIdx, dummy.matrix);
      });
    }
    sleepers.instanceMatrix.needsUpdate = true;
    plates.instanceMatrix.needsUpdate = true;
    grp.add(sleepers, plates);

    return { group: grp, pierCount, totalLen };
  }

  // Helper: sample point & tangent on polyline at arc distance s (wrapping smoothly)
  function samplePolylineAtDist(pts, cumD, s) {
    const total = cumD[cumD.length - 1] || 1;
    let d = s % total;
    if (d < 0) d += total;
    let k = 0;
    while (k < cumD.length - 2 && cumD[k + 1] < d) k++;
    const frac = (d - cumD[k]) / Math.max(1e-4, cumD[k + 1] - cumD[k]);
    const pos = new THREE.Vector3().lerpVectors(pts[k], pts[k + 1], frac);
    const next = pts[Math.min(pts.length - 1, k + 1)];
    const prev = pts[Math.max(0, k)];
    const dir = new THREE.Vector3().subVectors(next, prev).normalize();
    return { pos, dir };
  }

  function buildCumDist(pts) {
    const cumD = [0];
    for (let i = 1; i < pts.length; i++) cumD.push(cumD[i - 1] + pts[i].distanceTo(pts[i - 1]));
    return cumD;
  }

  // --------------------------------------------------------------------------
  // Build Integrated 3D Railway + 15° Slope & Auto-Switchback Mountain Showcase
  // --------------------------------------------------------------------------
  function buildIntegratedRailAndSlope3D(parentGroup, animState, cfg) {
    ensureTrainAssets();
    const outTrains = [];
    const outSlopeCars = [];
    let extraPiers = 0;

    const railElev = typeof cfg.railElev === 'number' ? cfg.railElev : 14.0;
    const railZ = typeof cfg.railZ === 'number' ? cfg.railZ : 58.0;
    const slopeDeg = typeof cfg.slopeDeg === 'number' ? cfg.slopeDeg : 15.0;
    const slopeMode = cfg.slopeMode || 'direct'; // 'direct' | 'switchback'
    const showRail = cfg.showRail !== false;
    const showSlopeLab = cfg.showSlopeLab !== false;

    // 1. Main Railway Line crossing the 6-way highway scene (raisable/lowerable 0m <-> 28m!)
    if (showRail) {
      const railPts = [];
      const halfSpan = 195;
      const steps = 72;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = -halfSpan + u * (halfSpan * 2);
        let y = Math.max(0.45, railElev);
        if (cfg.railRampEnds && railElev > 1.2) {
          // Explicit 5-zone Raise & Lower profile:
          // [0..0.12] Ground Ballast -> [0.12..0.34] Rising Ramp (抬升) -> [0.34..0.66] Elevated Viaduct -> [0.66..0.88] Descending Ramp (降低) -> [0.88..1.0] Ground Ballast
          if (u <= 0.12 || u >= 0.88) {
            y = 0.45;
          } else if (u < 0.34) {
            const t = (u - 0.12) / 0.22;
            y = 0.45 + (railElev - 0.45) * (t * t * (3 - 2 * t));
          } else if (u > 0.66) {
            const t = (0.88 - u) / 0.22;
            y = 0.45 + (railElev - 0.45) * (t * t * (3 - 2 * t));
          }
        }
        railPts.push(new THREE.Vector3(x, y, railZ));
      }
      const rBuilt = buildRailwayViaductGroup(railPts, cfg.showPiers !== false, cfg.pierGap || 24);
      parentGroup.add(rBuilt.group);
      extraPiers += rBuilt.pierCount;

      const consist = createSteamTrainConsist(1.15);
      for (const c of consist) parentGroup.add(c.mesh);
      outTrains.push({
        cars: consist,
        pts: railPts,
        cumD: buildCumDist(railPts),
        dist: 35,
        speed: 22.0, // m/s
        wheelPhase: 0,
      });
    }

    // 2. Mountain Slope & Switchback Engineering Demo (x = +175..+315, z = -95..+95)
    let slopeStats = {
      terrainDeg: slopeDeg,
      terrainGradePct: +(Math.tan(slopeDeg * Math.PI / 180) * 100).toFixed(1),
      hwActualGradePct: +(Math.tan(slopeDeg * Math.PI / 180) * 100).toFixed(1),
      railActualGradePct: +(Math.tan(slopeDeg * Math.PI / 180) * 100).toFixed(1),
      hwStatus: slopeDeg > 3.5 ? '超限(需盘山)' : '合规',
      railStatus: slopeDeg > 2.3 ? '超限(需展线)' : '合规',
    };

    if (showSlopeLab) {
      const slopeGroup = new THREE.Group();
      const baseX = 180;
      const runX = 120; // horizontal mountain ramp length (m)
      const rad = Math.max(1, Math.min(22, slopeDeg)) * Math.PI / 180;
      const riseY = runX * Math.tan(rad);
      const widthZ = 192;

      // 3D Mountain Wedge Mesh (shows exact slope angle visually!)
      const wedgeShape = new THREE.Shape();
      wedgeShape.moveTo(0, 0);
      wedgeShape.lineTo(runX + 26, 0);
      wedgeShape.lineTo(runX + 26, riseY);
      wedgeShape.lineTo(runX, riseY);
      wedgeShape.closePath();
      const wedgeGeo = new THREE.ExtrudeGeometry(wedgeShape, { depth: widthZ, bevelEnabled: false });
      wedgeGeo.translate(baseX, 0, -widthZ * 0.5);
      const mtnMat = new THREE.MeshStandardMaterial({ color: 0x3f4f3c, roughness: 0.92, metalness: 0.04 });
      const mtnMesh = new THREE.Mesh(wedgeGeo, mtnMat);
      mtnMesh.receiveShadow = true;
      slopeGroup.add(mtnMesh);

      // Subtle contour lines on the mountain slope every 5m elevation
      const contourMat = new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.35 });
      for (let cy = 5; cy < riseY; cy += 5) {
        const cx = baseX + cy / Math.tan(rad);
        const geo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(cx, cy + 0.15, -widthZ * 0.49),
          new THREE.Vector3(cx, cy + 0.15, widthZ * 0.49),
        ]);
        slopeGroup.add(new THREE.Line(geo, contourMat));
      }

      const hwPts = [];
      const railSlopePts = [];

      if (slopeMode === 'direct') {
        // Mode A: Direct climb straight up the exact slopeDeg (e.g. 15° = 26.8% grade!)
        for (let i = 0; i <= 28; i++) {
          const u = i / 28;
          const x = baseX - 18 + u * (runX + 38);
          let y = 1.2;
          if (x > baseX && x < baseX + runX) y = 1.2 + (x - baseX) * Math.tan(rad);
          else if (x >= baseX + runX) y = 1.2 + riseY;
          hwPts.push(new THREE.Vector3(x, y, -26));
          railSlopePts.push(new THREE.Vector3(x, y, 26));
        }
      } else {
        // Mode B: Realistic Mountain Cross-Slope Engineering!
        // 1) Highway: Smooth Semicircular Hairpin Switchbacks (盘山发卡弯, zero V-spikes)
        const hwLegs = Math.max(2, Math.min(5, Math.ceil(slopeDeg / 3.6)));
        const zA = -82, zB = -14;
        const dxLeg = runX / hwLegs;
        const turnR = Math.min(13, dxLeg * 0.48);
        const rawHw = [new THREE.Vector3(baseX - 18, 1.2, zA)];
        for (let l = 0; l < hwLegs; l++) {
          const x0 = baseX + l * dxLeg;
          const x1 = baseX + (l + 1) * dxLeg;
          const zStart = (l % 2 === 0) ? zA : zB;
          const zEnd = (l % 2 === 0) ? zB : zA;
          const dirZ = zEnd > zStart ? 1 : -1;
          const y0 = 1.4 + (l / hwLegs) * riseY;
          const y1 = 1.4 + ((l + 1) / hwLegs) * riseY;
          // Straight cross-slope traverse segment
          const segSteps = 8;
          for (let s = 0; s <= segSteps; s++) {
            const u = s / segSteps;
            const z = zStart + (zEnd - zStart) * (0.12 + 0.76 * u);
            const x = x0 + (x1 - x0) * (0.15 + 0.70 * u);
            const y = y0 + (y1 - y0) * (0.12 + 0.76 * u);
            rawHw.push(new THREE.Vector3(x, y, z));
          }
          // Smooth semicircular hairpin U-turn arc connecting leg l -> leg l+1
          if (l < hwLegs - 1) {
            const cx = x1;
            const cz = zEnd;
            const arcSteps = 7;
            for (let a = 1; a < arcSteps; a++) {
              const ang = (a / arcSteps) * Math.PI; // 0..PI
              const ax = cx - Math.cos(ang) * turnR * 0.55;
              const az = cz + dirZ * Math.sin(ang) * turnR;
              const ay = y1 + (a / arcSteps) * (riseY / hwLegs) * 0.16;
              rawHw.push(new THREE.Vector3(ax, ay, az));
            }
          }
        }
        rawHw.push(new THREE.Vector3(baseX + runX + 20, 1.4 + riseY, (hwLegs % 2 === 0) ? zA : zB));
        const hwCurve = new THREE.CatmullRomCurve3(rawHw, false, 'centripetal', 0.5);
        for (const p of hwCurve.getPoints(120)) hwPts.push(p);

        // 2) Railway: Brusio-style Open 360° Spiral Viaduct (enters along +X at z=loopCz+loopR, loops 360° CCW, exits tangentially along +X!)
        const loopCx = baseX + runX * 0.48;
        const loopCz = 46;
        const loopR = 33;
        const yEntry = 1.8 + riseY * 0.14;
        const yLoopRise = riseY * 0.68;
        const rawRail = [
          new THREE.Vector3(baseX - 18, 1.6, loopCz + loopR),
          new THREE.Vector3(loopCx - 16, yEntry * 0.85, loopCz + loopR),
        ];
        // At theta = +PI/2, point is (loopCx, loopCz + loopR) and CCW tangent (decreasing theta) is (+1, 0) = +X!
        // So entering along +X and exiting after 2*PI along +X is 100% C1 tangential with ZERO kinks!
        const spiralSteps = 36;
        for (let i = 0; i <= spiralSteps; i++) {
          const u = i / spiralSteps;
          const theta = Math.PI * 0.5 - u * Math.PI * 2;
          const px = loopCx + Math.cos(theta) * loopR;
          const pz = loopCz + Math.sin(theta) * loopR;
          const py = yEntry + u * yLoopRise;
          rawRail.push(new THREE.Vector3(px, py, pz));
        }
        rawRail.push(new THREE.Vector3(loopCx + 24, yEntry + yLoopRise + riseY * 0.08, loopCz + loopR));
        rawRail.push(new THREE.Vector3(baseX + runX + 20, 1.8 + riseY, loopCz + loopR));
        const railCurve = new THREE.CatmullRomCurve3(rawRail, false, 'centripetal', 0.5);
        for (const p of railCurve.getPoints(140)) railSlopePts.push(p);
      }

      // Compute actual achieved climb grade (active climbing zone inside the slope x in [baseX, baseX + runX])
      const calcAvgGradePct = (pts) => {
        let len = 0, dySum = 0;
        for (let i = 1; i < pts.length; i++) {
          const midX = (pts[i].x + pts[i - 1].x) * 0.5;
          if (midX < baseX || midX > baseX + runX) continue;
          len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
          dySum += Math.abs(pts[i].y - pts[i - 1].y);
        }
        return +(dySum / Math.max(1, len) * 100).toFixed(1);
      };
      slopeStats.hwActualGradePct = calcAvgGradePct(hwPts);
      slopeStats.railActualGradePct = calcAvgGradePct(railSlopePts);
      slopeStats.hwStatus = slopeStats.hwActualGradePct > 6.5 ? '超限(>6%)' : '盘山合规';
      slopeStats.railStatus = slopeStats.railActualGradePct > 4.0 ? '超限(>4%)' : '展线合规';

      // Render Highway Slope/Switchback Deck
      if (typeof buildBoxGirderMesh === 'function') {
        const hwOver = (slopeMode === 'direct' && slopeStats.hwActualGradePct > 6.5);
        const hwDeck = buildBoxGirderMesh(hwPts, 8.6, hwOver ? 0x7f1d1d : 0x263140, hwOver ? 0xef4444 : 0xf59e0b, true, 1.0);
        if (hwDeck) slopeGroup.add(hwDeck);
      }
      // Render Railway Slope/Switchback Viaduct + Live Climbing Train!
      const srBuilt = buildRailwayViaductGroup(railSlopePts, cfg.showPiers !== false, 22);
      slopeGroup.add(srBuilt.group);
      extraPiers += srBuilt.pierCount;

      const climbTrain = createSteamTrainConsist(0.95);
      for (const c of climbTrain) slopeGroup.add(c.mesh);
      outTrains.push({
        cars: climbTrain,
        pts: railSlopePts,
        cumD: buildCumDist(railSlopePts),
        dist: 24,
        speed: 14.0,
        wheelPhase: 0,
      });

      // Spawn 3 demo cars climbing the highway slope/switchback
      const carGeo = new THREE.BoxGeometry(2.1, 1.3, 4.0);
      const hwCum = buildCumDist(hwPts);
      for (let i = 0; i < 3; i++) {
        const car = new THREE.Mesh(carGeo, new THREE.MeshStandardMaterial({ color: i === 0 ? 0xfbbf24 : 0x38bdf8, roughness: 0.4 }));
        slopeGroup.add(car);
        outSlopeCars.push({ mesh: car, pts: hwPts, cumD: hwCum, dist: i * 38, speed: 18.0 });
      }

      parentGroup.add(slopeGroup);
    }

    animState.trains = outTrains;
    animState.slopeCars = outSlopeCars;
    return { extraPiers, slopeStats };
  }

  // Per-frame animation update for all trains & slope vehicles
  function tickIntegratedTrainsAndSlope(animState, dt) {
    if (!animState) return;
    const stepDt = Math.min(0.05, dt || 0.016);

    if (Array.isArray(animState.trains)) {
      for (const tr of animState.trains) {
        tr.dist += tr.speed * stepDt;
        tr.wheelPhase += tr.speed * stepDt * 1.4;
        for (const car of tr.cars) {
          const s = tr.dist - car.offsetM;
          const { pos, dir } = samplePolylineAtDist(tr.pts, tr.cumD, s);
          car.mesh.position.set(pos.x, pos.y + 0.32, pos.z);
          car.mesh.lookAt(pos.x + dir.x * 5, pos.y + 0.32 + dir.y * 5, pos.z + dir.z * 5);

          // Animate driving wheels & reciprocating connecting rods
          if (car.mesh.userData.driveWheels) {
            for (const dw of car.mesh.userData.driveWheels) {
              dw.group.rotation.x = tr.wheelPhase * (dw.ratio || 1);
            }
          }
          if (car.mesh.userData.siderods) {
            for (const sr of car.mesh.userData.siderods) {
              const ph = tr.wheelPhase + sr.phaseOff;
              sr.mesh.position.y = sr.baseY + Math.sin(ph) * 0.14;
              sr.mesh.position.z = sr.baseZ + Math.cos(ph) * 0.14;
            }
          }
          if (car.mesh.userData.wheels) {
            for (const ax of car.mesh.userData.wheels) ax.rotation.x = tr.wheelPhase * 1.5;
          }
        }
      }
    }

    if (Array.isArray(animState.slopeCars)) {
      for (const c of animState.slopeCars) {
        c.dist += c.speed * stepDt;
        const { pos, dir } = samplePolylineAtDist(c.pts, c.cumD, c.dist);
        c.mesh.position.set(pos.x, pos.y + 0.9, pos.z);
        c.mesh.lookAt(pos.x + dir.x * 5, pos.y + 0.9 + dir.y * 5, pos.z + dir.z * 5);
      }
    }
  }

  window.TrainViaductIntegration = {
    buildIntegratedRailAndSlope3D,
    tickIntegratedTrainsAndSlope,
  };
})();
