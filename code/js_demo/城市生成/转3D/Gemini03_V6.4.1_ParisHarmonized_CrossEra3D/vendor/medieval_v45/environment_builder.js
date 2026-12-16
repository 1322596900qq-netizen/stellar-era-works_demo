// environment_builder.js (V1.1)
// Exports standalone environment props (createWheatPatch, createRockCluster)
// and builds the town diorama environment using @casmo/tree.js ported trees (with V1.0 legacy comparison toggle).

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  function createWheatPatch(mats, opts) {
    const o = Object.assign({ rows: 10, cols: 14, withHives: true, seed: 909, detail: 'high' }, opts || {});
    const rand = window.MedievalAssets.mulberry32(o.seed);
    const wheatGroup = new THREE.Group();

    const rows = o.detail === 'low' ? Math.max(4, Math.floor(o.rows * 0.5)) : o.rows;
    const cols = o.detail === 'low' ? Math.max(5, Math.floor(o.cols * 0.5)) : o.cols;
    const spanX = cols * 0.82;
    const spanZ = rows * 0.72;

    // Rich dark soil bed under wheat
    const soil = new THREE.Mesh(
      new THREE.BoxGeometry(spanX + 0.6, 0.14, spanZ + 0.6),
      new THREE.MeshStandardMaterial({ color: 0x5c4b2d, roughness: 0.96 })
    );
    soil.position.y = 0.05;
    soil.receiveShadow = true;
    wheatGroup.add(soil);

    const stalkGeo = new THREE.ConeGeometry(0.16, 1.15, 5);
    const stalkMat = new THREE.MeshStandardMaterial({
      color: 0xd9bc4b,
      roughness: 0.85,
      flatShading: true,
    });
    const wheatInst = new THREE.InstancedMesh(stalkGeo, stalkMat, rows * cols);
    wheatInst.castShadow = true;
    wheatInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const wCol = new THREE.Color();
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wx = -spanX * 0.5 + (c + 0.5) * 0.82 + (rand() - 0.5) * 0.2;
        const wz = -spanZ * 0.5 + (r + 0.5) * 0.72 + (rand() - 0.5) * 0.18;
        dummy.position.set(wx, 0.56, wz);
        dummy.rotation.set((rand() - 0.5) * 0.2, rand() * Math.PI, (rand() - 0.5) * 0.2);
        dummy.scale.set(0.9 + rand() * 0.3, 0.85 + rand() * 0.35, 0.9 + rand() * 0.3);
        dummy.updateMatrix();
        wheatInst.setMatrixAt(idx, dummy.matrix);
        wCol.setHex(0xdcc04e).multiplyScalar(0.86 + rand() * 0.24);
        wheatInst.setColorAt(idx, wCol);
        idx++;
      }
    }
    wheatInst.instanceMatrix.needsUpdate = true;
    if (wheatInst.instanceColor) wheatInst.instanceColor.needsUpdate = true;
    wheatGroup.add(wheatInst);

    if (o.withHives && o.detail !== 'low') {
      const hiveOffsets = [
        [-spanX * 0.32, -spanZ * 0.25],
        [spanX * 0.28, spanZ * 0.22],
      ];
      hiveOffsets.forEach(([bx, bz]) => {
        const hive = new THREE.Group();
        hive.position.set(bx, 0.08, bz);
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.95, 0.62), mats.plaster);
        body.position.y = 0.65;
        hive.add(body);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.45, 4), mats.roofOrange);
        roof.position.y = 1.32;
        roof.rotation.y = Math.PI * 0.25;
        hive.add(roof);
        wheatGroup.add(hive);
      });
    }

    return window.MedievalAssets.finalizeAsset(wheatGroup, {
      assetId: 'wheat_patch',
      category: 'nature',
      detail: o.detail,
      footprint: { w: Number((spanX + 0.6).toFixed(2)), d: Number((spanZ + 0.6).toFixed(2)), h: 1.8 },
    });
  }

  function createRockCluster(mats, opts) {
    const o = Object.assign({ seed: 404, scale: 1.0, detail: 'high' }, opts || {});
    const rand = window.MedievalAssets.mulberry32(o.seed);
    const g = new THREE.Group();
    const specs = o.detail === 'low'
      ? [[0, 0, 1.15]]
      : [[0, 0, 1.2], [1.05, 0.45, 0.72], [-0.85, 0.55, 0.65], [0.25, -0.95, 0.55]];
    specs.forEach(([x, z, s]) => {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), mats.rock);
      r.position.set(x, s * 0.4, z);
      r.scale.set(1.25, 0.72, 1.05);
      r.rotation.set(rand(), rand() * Math.PI, rand());
      g.add(r);
    });
    g.scale.setScalar(o.scale);
    return window.MedievalAssets.finalizeAsset(g, {
      assetId: 'rock_cluster',
      category: 'nature',
      detail: o.detail,
      footprint: { w: 3.1, d: 2.7, h: 1.5 },
    });
  }

  // Legacy V1.0 simple puff/cone trees (kept only for live A/B comparison toggle)
  function createLegacyTreesGroup(mats, rand) {
    const grp = new THREE.Group();
    const leafMats = [
      new THREE.MeshStandardMaterial({ color: 0x2f6a3b, roughness: 0.88, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x529e3b, roughness: 0.86, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x7bc244, roughness: 0.84, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0xd4983a, roughness: 0.84, flatShading: true }),
    ];
    const pineMat1 = new THREE.MeshStandardMaterial({ color: 0x295f3a, roughness: 0.88, flatShading: true });
    const pineMat2 = new THREE.MeshStandardMaterial({ color: 0x3b7c43, roughness: 0.86, flatShading: true });

    function makeBroadleaf(scale, matIdx) {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 1.8, 6), mats.timberDark);
      trunk.position.y = 0.9;
      trunk.castShadow = true;
      g.add(trunk);
      const m = leafMats[matIdx % leafMats.length];
      [[0, 2.45, 0, 1.45], [-0.85, 2.05, 0.45, 1.05], [0.85, 2.15, -0.35, 1.1], [0.15, 2.15, 0.85, 0.95], [-0.35, 2.95, -0.25, 0.92]].forEach(([x, y, z, r]) => {
        const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m);
        s.position.set(x, y, z);
        s.castShadow = true;
        s.receiveShadow = true;
        g.add(s);
      });
      g.scale.setScalar(scale);
      return g;
    }

    function makePine(scale) {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 1.4, 6), mats.timberDark);
      trunk.position.y = 0.7;
      trunk.castShadow = true;
      g.add(trunk);
      const m = rand() > 0.45 ? pineMat1 : pineMat2;
      [[1.55, 2.1, 1.9], [1.22, 1.9, 3.1], [0.82, 1.6, 4.2]].forEach(([r, h, y]) => {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), m);
        cone.position.y = y;
        cone.castShadow = true;
        cone.receiveShadow = true;
        g.add(cone);
      });
      g.scale.setScalar(scale);
      return g;
    }

    NORTH_TREES.forEach(([x, z, s, speciesIdx]) => {
      const t = makeBroadleaf(s, speciesIdx);
      t.position.set(x, 0, z);
      t.rotation.y = rand() * Math.PI * 2;
      grp.add(t);
    });
    SW_CONIFERS.forEach(([x, z, s]) => {
      const p = makePine(s);
      p.position.set(x, 0, z);
      p.rotation.y = rand() * Math.PI * 2;
      grp.add(p);
    });
    return grp;
  }

  // Tree coordinates for the town diorama
  const NORTH_TREES = [
    [-6, -33, 1.35, 0, 'oak'], [-1, -35, 1.45, 1, 'oak'], [4, -34, 1.30, 3, 'maple'],
    [9, -36, 1.55, 0, 'oak'], [14, -33, 1.25, 2, 'birch'], [18, -37, 1.45, 1, 'oak'],
    [1, -39, 1.40, 3, 'maple'], [7, -40, 1.50, 1, 'oak'], [12, -39, 1.35, 2, 'birch'],
    [-10, -35, 1.20, 1, 'oak'], [23, -38, 1.25, 2, 'birch'], [38, -22, 1.35, 1, 'oak'],
    [41, -17, 1.25, 3, 'maple'], [40, -12, 1.30, 0, 'oak'],
  ];

  const SW_CONIFERS = [
    [-32, 22, 1.35, 'spruce'], [-29, 27, 1.48, 'spruce'], [-34, 30, 1.38, 'pine'],
    [-25, 31, 1.25, 'spruce'], [-36, 18, 1.20, 'pine'], [-21, 34, 1.18, 'spruce'],
    [-31, 36, 1.42, 'spruce'],
  ];

  function createTreeJSForestGroup(detail) {
    const A = window.MedievalAssets;
    const rand = A.mulberry32(2026);
    const placements = [];
    NORTH_TREES.forEach(([x, z, s, _m, sp]) => {
      placements.push({
        species: sp,
        x, y: 0, z,
        scale: s * 0.92,
        rotY: rand() * Math.PI * 2,
      });
    });
    SW_CONIFERS.forEach(([x, z, s, sp]) => {
      placements.push({
        species: sp,
        x, y: 0, z,
        scale: s * 0.95,
        rotY: rand() * Math.PI * 2,
      });
    });
    if (A.createOptimizedLodForest) {
      const forest = A.createOptimizedLodForest(placements, {
        name: 'ClassicTown_OptimizedLodForest_V44',
        chunkSize: 45,
        seedBase: 4100,
      });
      return forest.group;
    }
    const grp = new THREE.Group();
    placements.forEach((p, i) => {
      const t = A.createTreeJS({ species: p.species, seed: 1000 + i * 37, scale: p.scale, detail: detail || 'high' });
      t.position.set(p.x, p.y, p.z);
      t.rotation.y = p.rotY;
      grp.add(t);
    });
    return grp;
  }

  function createEnvironment(mats, opts) {
    const o = Object.assign({ detail: 'high' }, opts || {});
    const env = new THREE.Group();
    const rand = window.MedievalAssets.mulberry32(909);

    // 1. Multi-Frequency Noisy Painterly Grass Ground + Feathered Dirt & Flagstone Town Roads (V1.2)
    const A = window.MedievalAssets;
    const noisyGrassTex = A.createNoisyGrassTexture({ size: 512, seed: 301, repeatX: 16, repeatY: 16 });
    const groundMat = A.createUnifiedGrassMaterial
      ? A.createUnifiedGrassMaterial({ canalBedFade: false })
      : new THREE.MeshStandardMaterial({ map: noisyGrassTex, roughness: 0.94, metalness: 0.0 });
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(360, 360, 32, 32),
      groundMat
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    env.add(ground);

    // Unified V4.3 Organic Road Network for Classic Medieval Town:
    //  - Flagstone core connecting Castle Gate, Central Crossroads, Fountain Plaza, Market & Hero House
    //  - Seamless height-aware Flagstone <-> Dirt transitions with loose stepping stones
    //  - Wide organic multi-octave Road <-> Grass feathered gradient + 3D shoulder grass tufts (zero z-fighting)
    const classicRoadNodes = [
      { id: 'castle_gate',    x: -6.4,  z: 6.0 },
      { id: 'plaza_center',   x:  0.2,  z: 6.2 },
      { id: 'market_hub',     x:  3.6,  z: 1.4 },
      { id: 'mid_avenue',     x:  8.8,  z: -5.4 },
      { id: 'hero_fork',      x: 13.4,  z: -11.8 },
      { id: 'north_approach', x: 18.8,  z: -18.8 },
      { id: 'north_gate',     x: 22.5,  z: -23.5 },
      { id: 'north_trail',    x: 26.5,  z: -31.2 },

      { id: 'fountain_plaza', x: -3.4,  z: 12.8 },
      { id: 'sw_lane',        x: -8.8,  z: 17.2 },
      { id: 'sw_gate',        x: -14.5, z: 20.5 },
      { id: 'sw_trail',       x: -20.5, z: 25.8 },

      { id: 'east_lane_1',    x: 10.6,  z: 4.8 },
      { id: 'east_lane_2',    x:  9.4,  z: 11.4 },
      { id: 'east_lane_3',    x:  5.8,  z: 18.0 },
      { id: 'east_lane_4',    x:  2.2,  z: 24.8 },

      { id: 'merchant_mid',   x: -3.6,  z: -2.0 },
      { id: 'merchant_door',  x: -7.4,  z: -7.2 },
    ];

    const classicRoadEdges = [
      // Core Flagstone heart (Castle Gate <-> Central Plaza <-> Market <-> Hero House & Fountain)
      { a: 'castle_gate',    b: 'plaza_center',   width: 4.2, type: 'flagstone' },
      { a: 'plaza_center',   b: 'market_hub',     width: 4.8, type: 'flagstone' },
      { a: 'market_hub',     b: 'mid_avenue',     width: 4.6, type: 'flagstone' },
      { a: 'mid_avenue',     b: 'hero_fork',      width: 4.4, type: 'flagstone' },
      { a: 'plaza_center',   b: 'fountain_plaza', width: 4.4, type: 'flagstone' },

      // Organic Flagstone -> Dirt transitions leading out to Gates, East Houses & Merchant lane
      { a: 'hero_fork',      b: 'north_approach', width: 4.6, type: 'dirt' },
      { a: 'north_approach', b: 'north_gate',     width: 4.8, type: 'dirt' },
      { a: 'north_gate',     b: 'north_trail',    width: 4.2, type: 'dirt' },

      { a: 'fountain_plaza', b: 'sw_lane',        width: 4.4, type: 'dirt' },
      { a: 'sw_lane',        b: 'sw_gate',        width: 4.6, type: 'dirt' },
      { a: 'sw_gate',        b: 'sw_trail',       width: 4.0, type: 'dirt' },

      { a: 'market_hub',     b: 'east_lane_1',    width: 4.2, type: 'dirt' },
      { a: 'east_lane_1',    b: 'east_lane_2',    width: 4.0, type: 'dirt' },
      { a: 'east_lane_2',    b: 'east_lane_3',    width: 3.8, type: 'dirt' },
      { a: 'east_lane_3',    b: 'east_lane_4',    width: 3.4, type: 'dirt' },

      { a: 'market_hub',     b: 'merchant_mid',   width: 3.2, type: 'dirt' },
      { a: 'merchant_mid',   b: 'merchant_door',  width: 2.9, type: 'dirt' },
    ];

    if (A.createRoadNetwork) {
      const classicRoadNet = A.createRoadNetwork(mats, {
        nodes: classicRoadNodes,
        edges: classicRoadEdges,
      }, {
        yOffset: 0.028,
        featherRatio: 0.36,
        filletSteps: 6,
        scatterTransitionStones: true,
        scatterEdgeGrassTufts: true,
        seed: 551,
        detail: o.detail,
      });
      env.add(classicRoadNet);
    }

    // Roadside glowing lanterns & stylized shrubs along key junctions
    const lanternCoords = [
      [5.8, 3.6, -0.4], [-3.2, 9.4, 0.8], [13.2, -13.2, -0.6], [19.0, -21.2, 0.2], [-10.5, 19.2, 0.5],
    ];
    lanternCoords.forEach(([lx, lz, lrot]) => {
      const lp = A.createRoadsideLantern(mats, { detail: o.detail, scale: 0.95 });
      lp.position.set(lx, 0, lz);
      lp.rotation.y = lrot;
      env.add(lp);
    });

    const shrubCoords = [
      [8.2, 2.2, 1.0], [1.4, 8.8, 0.9], [10.6, -9.8, 1.1], [-5.2, 11.8, 0.85], [16.5, -14.8, 0.95],
    ];
    shrubCoords.forEach(([sx, sz, sc], idx) => {
      const sh = A.createStylizedShrub({ seed: 810 + idx * 13, scale: sc, detail: o.detail });
      sh.position.set(sx, 0, sz);
      env.add(sh);
    });

    // 2. Trees: @casmo/tree.js ported forest (default visible) + legacy V1.0 comparison group (hidden by default)
    const treeJSGroup = createTreeJSForestGroup(o.detail);
    treeJSGroup.name = 'treejs_forest';
    env.add(treeJSGroup);

    const legacyTreesGroup = new THREE.Group();
    legacyTreesGroup.name = 'legacy_forest';
    legacyTreesGroup.visible = false;

    // 3. Golden Wheat Field behind the Northeast Palisade
    const wheatPatch = createWheatPatch(mats, { rows: 14, cols: 22, withHives: true, seed: 909, detail: o.detail });
    wheatPatch.position.set(34.0, 0, -30.2);
    env.add(wheatPatch);

    // 4. Faceted Grey Boulders scattered inside & south of town
    const rockCoords = [
      [-18, -14, 1.3], [-15, -16, 0.95], [-11, -13, 1.1], [-8, -17, 1.2],
      [-5, 27, 1.35], [-1, 29, 1.15], [3, 27, 1.25], [1, 32, 1.0],
      [-9, 30, 1.1], [6, 30, 0.9], [16, -24, 0.85], [27, 14, 1.0],
    ];
    rockCoords.forEach(([x, z, s]) => {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), mats.rock);
      r.position.set(x, s * 0.42, z);
      r.scale.set(1.25, 0.72, 1.05);
      r.rotation.set(rand(), rand() * Math.PI, rand());
      r.castShadow = true;
      r.receiveShadow = true;
      env.add(r);
    });

    // 5. Wildflowers (instanced)
    const flowerGeo = new THREE.ConeGeometry(0.18, 0.85, 5);
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true });
    const fCount = 160;
    const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, fCount);
    const fColors = [0x8c8fe8, 0xa89cf0, 0xf092a6, 0xe8e2f8];
    const flowerZones = [
      [8, -12, 6], [24, -10, 5], [14, 15, 6], [-20, -24, 8], [18, -32, 7], [-14, 24, 5],
    ];
    const dummy = new THREE.Object3D();
    const wCol = new THREE.Color();
    for (let i = 0; i < fCount; i++) {
      const z = flowerZones[i % flowerZones.length];
      const fx = z[0] + (rand() - 0.5) * z[2] * 2;
      const fz = z[1] + (rand() - 0.5) * z[2] * 2;
      dummy.position.set(fx, 0.35, fz);
      dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI, (rand() - 0.5) * 0.25);
      dummy.scale.setScalar(0.75 + rand() * 0.55);
      dummy.updateMatrix();
      flowerInst.setMatrixAt(i, dummy.matrix);
      wCol.setHex(fColors[i % fColors.length]);
      flowerInst.setColorAt(i, wCol);
    }
    flowerInst.instanceMatrix.needsUpdate = true;
    if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
    env.add(flowerInst);

    // 6. Toggleable Stylized Figures
    const figuresGroup = new THREE.Group();
    figuresGroup.name = 'stylized_figures';
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x3ec8f5, side: THREE.DoubleSide, transparent: true, opacity: 0.82 });
    const tunicTanMat = new THREE.MeshStandardMaterial({ color: 0xc98a52, roughness: 0.8 });
    const cloakBlueMat = new THREE.MeshStandardMaterial({ color: 0x5aa4e6, roughness: 0.78 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4c79e, roughness: 0.75 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0xb86634, roughness: 0.85 });

    function createStylizedFigure(isBlue) {
      const fg = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.65, 0.82, 20), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      fg.add(ring);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 1.05, 8), isBlue ? cloakBlueMat : tunicTanMat);
      body.position.y = 0.68;
      body.castShadow = true;
      fg.add(body);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.52), skinMat);
      head.position.y = 1.48;
      head.castShadow = true;
      fg.add(head);
      const hair = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.58), hairMat);
      hair.position.y = 1.78;
      fg.add(hair);
      return fg;
    }

    [
      [4.5, -2.2, true], [6.2, -3.5, true], [9.5, -1.0, true], [10.2, 0.8, true],
      [15.8, -14.8, false], [14.2, -13.2, false], [12.6, -11.4, false],
    ].forEach(([fx, fz, isBlue]) => {
      const fig = createStylizedFigure(isBlue);
      fig.position.set(fx, 0, fz);
      fig.rotation.y = Math.PI * 0.25;
      figuresGroup.add(fig);
    });

    env.add(figuresGroup);
    return { envGroup: env, figuresGroup, treeJSGroup, legacyTreesGroup };
  }

  window.MedievalAssets.createWheatPatch = createWheatPatch;
  window.MedievalAssets.createRockCluster = createRockCluster;
  window.MedievalAssets.createEnvironment = createEnvironment;
})();
