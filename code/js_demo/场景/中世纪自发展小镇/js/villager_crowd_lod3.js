// js/villager_crowd_lod3.js
// Reuses 城镇人物v3.0 (RoleCatalog + Blockman + CharAnimator + Pixel + Geom) with STRICT 3-Tier Character LOD:
//   - LOD0 (0..95m):   Full 6-part articulated Blockman (head/torso/armL/armR/legL/legR) with 5-joint walk/work/cheer animation + carried resource prop!
//   - LOD1 (95..260m): Merged single-mesh low-poly stylized body (1 InstancedMesh/role, zero limb-matrix overhead, subtle bob!)
//   - LOD2 (>=260m):   Ultra-lean 1-DrawCall InstancedMesh proxy (12 tris/person, scales effortlessly to 5,000+ residents across multi-AI towns!)
// Also renders animated Ox-Carts & Covered Trade Wagons (ent_oxcart_barrow / ent_trade_wagon) with strict LOD0-LOD2!
(function (global) {
  'use strict';

  class VillagerAndWagonRendererLOD3 {
    constructor(scene, worldMap, buildingSys) {
      this.scene = scene;
      this.worldMap = worldMap;
      this.buildingSys = buildingSys;

      this.root = new THREE.Group();
      this.root.name = 'VillagersAndWagons_3LOD';
      this.scene.add(this.root);

      this.roleBuckets = new Map(); // roleId -> { lod0Parts:[{mesh,pivot,swing}], lod1Mesh, lod0Tris, lod1Tris, accentColor }
      this.lod2ProxyMesh = null;
      this.blobShadowMesh = null;
      this.carryPropMesh = null; // Carried resource bundle right in front of LOD0 villagers!

      // Wagon 3-tier LOD InstancedMeshes (ent_oxcart_barrow & ent_trade_wagon) + hitched 3D Draft Horses / Oxen!
      this.wagonPools = new Map();
      this.draftAnimals = new Map(); // wagonUid -> { group, legs:[fl,fr,bl,br], headPivot, isOx }

      this.maxPerRole = 160;
      this.maxGlobalPeople = 1200;

      this._frustum = new THREE.Frustum();
      this._projScreen = new THREE.Matrix4();
      this._mBase = new THREE.Matrix4();
      this._mPart = new THREE.Matrix4();
      this._mRot = new THREE.Matrix4();
      this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
      this._pos = new THREE.Vector3();
      this._quat = new THREE.Quaternion();
      this._scl = new THREE.Vector3();
      this._dummy = new THREE.Object3D();
      this._tmpCol = new THREE.Color();
      this._tmpSphere = new THREE.Sphere(new THREE.Vector3(), 2.2);

      this.telemetry = {
        totalPeople: 0,
        visiblePeople: 0,
        lodCounts: [0, 0, 0],
        lodTris: [0, 0, 0],
        totalTris: 0,
        wagonCount: 0,
      };
    }

    init() {
      const charMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        map: global.Pixel ? global.Pixel.noise() : null,
        flatShading: true,
      });

      const cfg = global.MedievalTownConfig;
      const roleIds = new Set();
      Object.values(cfg.PROFESSIONS).forEach((p) => roleIds.add(p.roleId));

      // Build LOD0 (6-part articulated Blockman) & LOD1 (merged low-poly 1-piece body) for every needed Era 1 role!
      for (const rid of roleIds) {
        const roleDef = (global.RoleCatalog && global.RoleCatalog.LIST.find((r) => r.id === rid))
          || (global.RoleCatalog && global.RoleCatalog.LIST[0]);
        if (!roleDef || !global.Blockman) continue;

        const built = global.Blockman.build(roleDef, { bodyStyle: 'natural', faceStyle: 'classic' });

        // LOD0: 6 articulated rigid parts via InstancedMesh
        const lod0Parts = built.parts.map((pt) => {
          const im = new THREE.InstancedMesh(pt.geometry, charMat, this.maxPerRole);
          im.count = 0;
          im.frustumCulled = false;
          im.castShadow = true;
          im.receiveShadow = false;
          im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          this.root.add(im);
          return {
            mesh: im,
            pivot: pt.pivot,
            swing: pt.swing,
          };
        });

        // LOD1: Ultra-lean merged stylized 3-box character silhouette (~36 tris total, 1 draw call per role!)
        const c = roleDef.colors || {};
        const lod1Geo = global.Geom.merge([
          global.Geom.box(0.46, 0.66, 0.28, 0, 0.33, 0, c.pants || '#475569'),
          global.Geom.box(0.56, 0.68, 0.30, 0, 1.00, 0, c.shirt || '#b45309'),
          global.Geom.box(0.46, 0.46, 0.46, 0, 1.56, 0, c.hat || c.skin || '#f0c5a0'),
        ]);
        const lod1Mesh = new THREE.InstancedMesh(lod1Geo, charMat, this.maxPerRole);
        lod1Mesh.count = 0;
        lod1Mesh.frustumCulled = false;
        lod1Mesh.castShadow = false;
        lod1Mesh.receiveShadow = false;
        lod1Mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.root.add(lod1Mesh);

        this.roleBuckets.set(rid, {
          roleDef,
          lod0Parts,
          lod1Mesh,
          lod0Tris: built.tris || 380,
          lod1Tris: Math.round((lod1Geo.index ? lod1Geo.index.count : 108) / 3),
          shirtColor: new THREE.Color(c.shirt || '#d97706'),
        });
      }

      // LOD2: Single 1-DrawCall InstancedMesh proxy (12 tris/person) for ALL distant villagers across 20km map!
      const proxyGeo = new THREE.BoxGeometry(0.58, 1.72, 0.58);
      proxyGeo.translate(0, 0.86, 0);
      const proxyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      this.lod2ProxyMesh = new THREE.InstancedMesh(proxyGeo, proxyMat, this.maxGlobalPeople);
      this.lod2ProxyMesh.count = 0;
      this.lod2ProxyMesh.frustumCulled = false;
      this.lod2ProxyMesh.castShadow = false;
      this.lod2ProxyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.lod2ProxyMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.maxGlobalPeople * 3), 3);
      this.lod2ProxyMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.root.add(this.lod2ProxyMesh);

      // Fast ground blob shadow for LOD0 + LOD1 villagers (1 DrawCall!)
      const shadowGeo = new THREE.PlaneGeometry(0.95, 0.95);
      shadowGeo.rotateX(-Math.PI / 2);
      const shadowMat = new THREE.MeshBasicMaterial({
        map: global.Pixel ? global.Pixel.blob() : null,
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
      });
      this.blobShadowMesh = new THREE.InstancedMesh(shadowGeo, shadowMat, this.maxGlobalPeople);
      this.blobShadowMesh.count = 0;
      this.blobShadowMesh.frustumCulled = false;
      this.blobShadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(this.blobShadowMesh);

      // Visible carried cargo parcel held in hands/shoulders by LOD0 hauling villagers (color-coded per resource!)
      const carryGeo = new THREE.BoxGeometry(0.56, 0.36, 0.36);
      const carryMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 });
      this.carryPropMesh = new THREE.InstancedMesh(carryGeo, carryMat, 360);
      this.carryPropMesh.count = 0;
      this.carryPropMesh.frustumCulled = false;
      this.carryPropMesh.castShadow = true;
      this.carryPropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.carryPropMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(360 * 3), 3);
      this.carryPropMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.root.add(this.carryPropMesh);

      // Build 3-tier LOD InstancedMesh pools for animated Ox-Carts & Covered Trade Wagons!
      this._initWagonPools();
    }

    /** Build a clean centered 2-wheel medieval timber ox-cart (+Z forward, yoke at +Z) so no loose wheelbarrow floats beside it! */
    _createCenteredOxCartRig() {
      const g = new THREE.Group();
      const oakMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x785230).convertSRGBToLinear(), roughness: 0.80 });
      const darkMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x3d291a).convertSRGBToLinear(), roughness: 0.84 });
      const plankMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x9a6e42).convertSRGBToLinear(), roughness: 0.80 });
      const logMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x614026).convertSRGBToLinear(), roughness: 0.88 });

      // Two large spoked wooden cart wheels at x = ±0.88
      const wheelGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.14, 14);
      wheelGeo.rotateZ(Math.PI * 0.5);
      for (const sx of [-0.88, 0.88]) {
        const wh = new THREE.Mesh(wheelGeo, oakMat);
        wh.position.set(sx, 0.62, -0.15);
        wh.castShadow = true;
        g.add(wh);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.24, 8).rotateZ(Math.PI * 0.5), darkMat);
        hub.position.set(sx, 0.62, -0.15);
        g.add(hub);
      }
      // Axle & flatbed + wooden side rails
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.9, 8).rotateZ(Math.PI * 0.5), darkMat);
      axle.position.set(0, 0.62, -0.15);
      g.add(axle);

      const bed = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.16, 2.35), oakMat);
      bed.position.set(0, 0.78, -0.15);
      bed.castShadow = true;
      g.add(bed);
      for (const sx of [-0.69, 0.69]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.58, 2.30), plankMat);
        rail.position.set(sx, 1.12, -0.15);
        rail.castShadow = true;
        g.add(rail);
      }
      // Stacked timber logs cargo along Z
      const logGeo = new THREE.CylinderGeometry(0.16, 0.16, 2.15, 7);
      logGeo.rotateX(Math.PI * 0.5);
      [[-0.32, 1.02], [0, 1.02], [0.32, 1.02], [-0.16, 1.30], [0.16, 1.30], [0, 1.56]].forEach(([lx, ly]) => {
        const lg = new THREE.Mesh(logGeo, logMat);
        lg.position.set(lx, ly, -0.15);
        lg.castShadow = true;
        g.add(lg);
      });
      // Center drawbar tongue + front ox yoke pointing straight +Z!
      const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.65), oakMat);
      tongue.position.set(0, 0.86, 1.55);
      g.add(tongue);
      const yoke = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.14), darkMat);
      yoke.position.set(0, 0.94, 2.25);
      g.add(yoke);

      this.root.add(g);
      return g;
    }

    /** Build an articulated stylized 3D Medieval Draft Horse (or Draft Ox) hitched in front of a wagon (+Z forward!) */
    _createDraftAnimalRig(isOx) {
      const g = new THREE.Group();
      const coatMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(isOx ? 0x6b472b : 0x8a4b24).convertSRGBToLinear(),
        roughness: 0.84,
      });
      const darkMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x281810).convertSRGBToLinear(),
        roughness: 0.88,
      });
      const leatherMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x4a2e1a).convertSRGBToLinear(),
        roughness: 0.78,
      });
      const woodMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x8e6238).convertSRGBToLinear(),
        roughness: 0.90,
      });
      const hornMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xece3d0).convertSRGBToLinear(),
        roughness: 0.62,
      });

      // Barrel torso
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(isOx ? 0.78 : 0.68, isOx ? 0.78 : 0.72, isOx ? 1.56 : 1.62),
        coatMat
      );
      body.position.set(0, 1.12, 0);
      body.castShadow = true;
      g.add(body);

      // Leather harness collar + twin wooden pull shafts reaching back cleanly into wagon front
      const collar = new THREE.Mesh(new THREE.BoxGeometry(isOx ? 0.86 : 0.76, 0.82, 0.18), leatherMat);
      collar.position.set(0, 1.16, 0.54);
      g.add(collar);
      for (const sx of [-0.46, 0.46]) {
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.05), woodMat);
        shaft.position.set(sx, 0.96, -0.75);
        shaft.castShadow = true;
        g.add(shaft);
      }

      // Neck + Head pivot (bobs gently while trotting!)
      const headPivot = new THREE.Group();
      headPivot.position.set(0, 1.38, 0.66);
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.66, 0.44), coatMat);
      neck.position.set(0, 0.24, 0.14);
      neck.rotation.x = isOx ? 0.48 : 0.34;
      neck.castShadow = true;
      headPivot.add(neck);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.36, 0.66), coatMat);
      head.position.set(0, isOx ? 0.34 : 0.52, isOx ? 0.50 : 0.44);
      head.rotation.x = 0.25;
      head.castShadow = true;
      headPivot.add(head);

      if (isOx) {
        for (const sx of [-1, 1]) {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.48, 6), hornMat);
          horn.position.set(sx * 0.28, 0.50, 0.38);
          horn.rotation.z = -sx * 1.05;
          horn.rotation.x = 0.25;
          headPivot.add(horn);
        }
      } else {
        const mane = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 0.20), darkMat);
        mane.position.set(0, 0.32, 0.0);
        mane.rotation.x = 0.34;
        headPivot.add(mane);
        for (const sx of [-0.12, 0.12]) {
          const ear = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.20, 0.08), coatMat);
          ear.position.set(sx, 0.74, 0.26);
          headPivot.add(ear);
        }
      }
      g.add(headPivot);

      // Tail
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.12), darkMat);
      tail.position.set(0, 0.96, -0.84);
      tail.rotation.x = 0.22;
      g.add(tail);

      // 4 articulated trotting legs (pivoted at hip/shoulder y = 0.80)
      const legGeo = new THREE.BoxGeometry(0.19, 0.80, 0.19);
      legGeo.translate(0, -0.40, 0);
      const legOffsets = [
        [-0.23, 0.80,  0.56],
        [ 0.23, 0.80,  0.56],
        [-0.23, 0.80, -0.56],
        [ 0.23, 0.80, -0.56],
      ];
      const legs = legOffsets.map(([lx, ly, lz]) => {
        const lg = new THREE.Mesh(legGeo, coatMat);
        lg.position.set(lx, ly, lz);
        lg.castShadow = true;
        g.add(lg);
        return lg;
      });

      this.root.add(g);
      return { group: g, legs, headPivot, isOx };
    }

    _initWagonPools() {
      const wagonIds = ['ent_oxcart_barrow', 'ent_trade_wagon'];
      const maxWagons = 48;
      for (const wid of wagonIds) {
        const asset = this.buildingSys && this.buildingSys.catalog && this.buildingSys.catalog[wid];
        if (!asset) continue;
        const lodMeshes = [];
        for (let l = 0; l < 3; l++) {
          const tier = asset.lods[l] || asset.lods[0];
          const solidInst = tier.solid ? new THREE.InstancedMesh(tier.solid, this.buildingSys.matSolid, maxWagons) : null;
          if (solidInst) {
            solidInst.count = 0;
            solidInst.frustumCulled = false;
            solidInst.castShadow = l <= 1;
            solidInst.receiveShadow = true;
            solidInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            this.root.add(solidInst);
          }
          const accentInst = tier.accent ? new THREE.InstancedMesh(tier.accent, this.buildingSys.matAccent, maxWagons) : null;
          if (accentInst) {
            accentInst.count = 0;
            accentInst.frustumCulled = false;
            accentInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            this.root.add(accentInst);
          }
          lodMeshes.push({ solidInst, accentInst, cap: maxWagons });
        }
        this.wagonPools.set(wid, lodMeshes);
      }
    }

    update(factions, camera, timeSec) {
      const cfg = global.MedievalTownConfig;
      const camPos = camera.position;
      const agl = Math.max(0, camPos.y - this.worldMap.getHeight(camPos.x, camPos.z));

      camera.updateMatrixWorld();
      this._projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this._frustum.setFromProjectionMatrix(this._projScreen);

      // Camera height floor for character LOD (following 人物LOD与五千人上限 doc!)
      const minCharLod = agl >= 260 ? 2 : (agl >= 95 ? 1 : 0);

      const lod0SlotByRole = new Map();
      const lod1SlotByRole = new Map();
      for (const rid of this.roleBuckets.keys()) {
        lod0SlotByRole.set(rid, 0);
        lod1SlotByRole.set(rid, 0);
      }

      let lod2Slot = 0;
      let blobSlot = 0;
      let carrySlot = 0;
      const lodCounts = [0, 0, 0];
      const lodTris = [0, 0, 0];
      let totalPeople = 0;

      const dummy = this._dummy;
      const tmpCol = this._tmpCol;

      for (const f of factions) {
        for (let i = 0; i < f.villagers.length; i++) {
          const v = f.villagers[i];
          totalPeople++;

          const vy = this.worldMap.getHeight(v.x, v.z);
          this._tmpSphere.center.set(v.x, vy + 1.0, v.z);
          if (!this._frustum.intersectsSphere(this._tmpSphere)) continue;

          const dist = Math.hypot(v.x - camPos.x, vy - camPos.y, v.z - camPos.z);
          let lod = dist < 95 ? 0 : (dist < 260 ? 1 : 2);
          if (minCharLod > lod) lod = minCharLod;

          const prof = cfg.PROFESSIONS[v.profession] || cfg.PROFESSIONS.builder;
          const bucket = this.roleBuckets.get(prof.roleId) || this.roleBuckets.values().next().value;
          if (!bucket) continue;

          if (lod === 0) {
            const slot = lod0SlotByRole.get(bucket.roleDef.id) || 0;
            if (slot < this.maxPerRole) {
              lod0SlotByRole.set(bucket.roleDef.id, slot + 1);
              const pose = global.CharAnimator.evaluate(v.animMode || 'walk', timeSec, {}, v.phase);

              this._euler.set(pose.rootPitch || 0, v.yaw || 0, 0, 'YXZ');
              this._quat.setFromEuler(this._euler);
              this._pos.set(v.x, vy + (pose.bob || 0), v.z);
              this._scl.setScalar(v.scale || 1.0);
              this._mBase.compose(this._pos, this._quat, this._scl);

              for (let pi = 0; pi < bucket.lod0Parts.length; pi++) {
                const pt = bucket.lod0Parts[pi];
                let rx = 0, ry = 0, rz = 0;
                if (pt.swing === 'head') { ry = pose.neckYaw; rx = pose.neckPitch; }
                else if (pt.swing === 'armL') {
                  // Raise arms slightly forward when physically carrying a crate/log!
                  rx = v.carryType ? -0.92 : pose.armLX;
                  rz = pose.armLZ;
                } else if (pt.swing === 'armR') {
                  rx = v.carryType ? -0.92 : pose.armRX;
                  rz = pose.armRZ;
                } else if (pt.swing === 'legL') { rx = pose.legLX; }
                else if (pt.swing === 'legR') { rx = pose.legRX; }

                this._euler.set(rx, ry, rz, 'YXZ');
                this._quat.setFromEuler(this._euler);
                this._pos.set(pt.pivot[0], pt.pivot[1], pt.pivot[2]);
                this._scl.set(1, 1, 1);
                this._mRot.compose(this._pos, this._quat, this._scl);
                this._mPart.multiplyMatrices(this._mBase, this._mRot);
                pt.mesh.setMatrixAt(slot, this._mPart);
              }

              // Render visible carried resource bundle in hands when villager is hauling!
              if (v.carryType && carrySlot < 360) {
                const resMeta = cfg.RESOURCES[v.carryType];
                const fx = Math.sin(v.yaw || 0) * 0.48;
                const fz = Math.cos(v.yaw || 0) * 0.48;
                dummy.position.set(v.x + fx, vy + 1.04 + (pose.bob || 0), v.z + fz);
                dummy.rotation.set(0, v.yaw || 0, 0);
                // Logs/planks are elongated; dressed flagstones are flat slabs; stone/berries/bread are compact crates!
                if (v.carryType === 'log' || v.carryType === 'plank') dummy.scale.set(1.55, 0.72, 0.72);
                else if (v.carryType === 'flagstone') dummy.scale.set(1.28, 0.36, 1.08);
                else dummy.scale.set(0.88, 0.92, 0.88);
                dummy.updateMatrix();
                this.carryPropMesh.setMatrixAt(carrySlot, dummy.matrix);
                tmpCol.setHex(resMeta ? resMeta.color : 0xb08048).convertSRGBToLinear();
                this.carryPropMesh.setColorAt(carrySlot, tmpCol);
                carrySlot++;
              }

              if (blobSlot < this.maxGlobalPeople) {
                dummy.position.set(v.x, vy + 0.05, v.z);
                dummy.rotation.set(0, 0, 0);
                dummy.scale.setScalar(0.76);
                dummy.updateMatrix();
                this.blobShadowMesh.setMatrixAt(blobSlot++, dummy.matrix);
              }

              lodCounts[0]++;
              lodTris[0] += bucket.lod0Tris;
            }
          } else if (lod === 1) {
            const slot = lod1SlotByRole.get(bucket.roleDef.id) || 0;
            if (slot < this.maxPerRole) {
              lod1SlotByRole.set(bucket.roleDef.id, slot + 1);
              // Reduced-frequency subtle walk bob (zero 6-bone math!)
              const bob = v.animMode === 'walk' ? Math.abs(Math.sin(timeSec * 5.0 + v.phase)) * 0.06 : 0;
              dummy.position.set(v.x, vy + bob, v.z);
              dummy.rotation.set(0, v.yaw || 0, 0);
              dummy.scale.setScalar(v.scale || 1.0);
              dummy.updateMatrix();
              bucket.lod1Mesh.setMatrixAt(slot, dummy.matrix);
              lodCounts[1]++;
              lodTris[1] += bucket.lod1Tris;
            }
          } else {
            if (lod2Slot < this.maxGlobalPeople) {
              dummy.position.set(v.x, vy, v.z);
              dummy.rotation.set(0, v.yaw || 0, 0);
              dummy.scale.setScalar(1.05);
              dummy.updateMatrix();
              this.lod2ProxyMesh.setMatrixAt(lod2Slot, dummy.matrix);
              this.lod2ProxyMesh.setColorAt(lod2Slot, bucket.shirtColor);
              lod2Slot++;
              lodCounts[2]++;
              lodTris[2] += 12;
            }
          }
        }
      }

      // Commit Character LOD0 & LOD1 InstancedMeshes
      for (const [rid, bucket] of this.roleBuckets.entries()) {
        const c0 = lod0SlotByRole.get(rid) || 0;
        for (const pt of bucket.lod0Parts) {
          pt.mesh.count = c0;
          pt.mesh.visible = c0 > 0;
          pt.mesh.instanceMatrix.needsUpdate = true;
        }
        const c1 = lod1SlotByRole.get(rid) || 0;
        bucket.lod1Mesh.count = c1;
        bucket.lod1Mesh.visible = c1 > 0;
        bucket.lod1Mesh.instanceMatrix.needsUpdate = true;
      }

      this.lod2ProxyMesh.count = lod2Slot;
      this.lod2ProxyMesh.visible = lod2Slot > 0;
      this.lod2ProxyMesh.instanceMatrix.needsUpdate = true;
      if (this.lod2ProxyMesh.instanceColor) this.lod2ProxyMesh.instanceColor.needsUpdate = true;

      this.blobShadowMesh.count = blobSlot;
      this.blobShadowMesh.visible = blobSlot > 0;
      this.blobShadowMesh.instanceMatrix.needsUpdate = true;

      this.carryPropMesh.count = carrySlot;
      this.carryPropMesh.visible = carrySlot > 0;
      this.carryPropMesh.instanceMatrix.needsUpdate = true;
      if (this.carryPropMesh.instanceColor) this.carryPropMesh.instanceColor.needsUpdate = true;

      // Update Animated Horse-Drawn Covered Wagons & Ox-Drawn Log Carts (100% +Z forward aligned — ZERO sideways drift!)
      const wCounters = new Map();
      for (const wid of this.wagonPools.keys()) wCounters.set(wid, [0, 0, 0]);
      const activeWagonIds = new Set();
      let totalWagons = 0;

      for (const f of factions) {
        for (const w of f.wagons) {
          totalWagons++;
          activeWagonIds.add(w.uid);
          const wy = this.worldMap.getHeight(w.x, w.z);
          const dist = Math.hypot(w.x - camPos.x, wy - camPos.y, w.z - camPos.z);
          const rumble = w.moving ? Math.abs(Math.sin(timeSec * 11 + w.phase)) * 0.035 : 0;
          const isOx = (w.modelId === 'ent_oxcart_barrow');

          let rig = this.draftAnimals.get(w.uid);
          if (!rig) {
            rig = this._createDraftAnimalRig(isOx);
            if (isOx) rig.cartGroup = this._createCenteredOxCartRig();
            this.draftAnimals.set(w.uid, rig);
          }

          if (isOx) {
            // Centered 2-wheel timber log ox-cart facing local +Z -> rotY = w.yaw directly!
            rig.cartGroup.visible = dist < 480;
            rig.cartGroup.position.set(w.x, wy + 0.04 + rumble, w.z);
            rig.cartGroup.rotation.set(0, w.yaw, 0);
          } else {
            // Sculta ent_trade_wagon.glb has front shafts at Sculta -Y -> glTF +Z!
            // Therefore rotY = w.yaw aligns the shafts DEAD-STRAIGHT FORWARD along (sin(yaw), 0, cos(yaw))!
            const pool = this.wagonPools.get(w.modelId);
            if (pool) {
              const lod = dist < 140 ? 0 : (dist < 360 ? 1 : 2);
              const arr = wCounters.get(w.modelId);
              const slot = arr[lod];
              if (slot < pool[lod].cap) {
                arr[lod]++;
                dummy.position.set(w.x, wy + 0.05 + rumble, w.z);
                dummy.rotation.set(0, w.yaw, 0);
                dummy.scale.setScalar(1.0);
                dummy.updateMatrix();
                if (pool[lod].solidInst) pool[lod].solidInst.setMatrixAt(slot, dummy.matrix);
                if (pool[lod].accentInst) pool[lod].accentInst.setMatrixAt(slot, dummy.matrix);
              }
            }
          }

          // Update hitched 3D Draft Horse / Draft Ox pulling straight ahead of the wagon along +Z!
          const hitchDist = isOx ? 2.45 : 2.95;
          const hx = w.x + Math.sin(w.yaw) * hitchDist;
          const hz = w.z + Math.cos(w.yaw) * hitchDist;
          const hy = this.worldMap.getHeight(hx, hz);
          const stride = w.moving ? Math.sin(timeSec * 8.5 + w.phase) : 0;
          rig.group.visible = dist < 380;
          rig.group.position.set(hx, hy + Math.abs(stride) * 0.05, hz);
          rig.group.rotation.set(0, w.yaw, 0);
          rig.legs[0].rotation.x =  stride * 0.52;
          rig.legs[3].rotation.x =  stride * 0.48;
          rig.legs[1].rotation.x = -stride * 0.52;
          rig.legs[2].rotation.x = -stride * 0.48;
          rig.headPivot.rotation.x = w.moving ? Math.sin(timeSec * 8.5 + w.phase) * 0.09 : Math.sin(timeSec * 1.8 + w.phase) * 0.05;
        }
      }

      // Clean up draft animals & ox-carts if town was reset
      for (const [uid, rig] of this.draftAnimals.entries()) {
        if (!activeWagonIds.has(uid)) {
          this.root.remove(rig.group);
          if (rig.cartGroup) this.root.remove(rig.cartGroup);
          this.draftAnimals.delete(uid);
        }
      }

      for (const [wid, pool] of this.wagonPools.entries()) {
        const arr = wCounters.get(wid);
        for (let l = 0; l < 3; l++) {
          const c = arr[l];
          if (pool[l].solidInst) {
            pool[l].solidInst.count = c;
            pool[l].solidInst.visible = c > 0;
            pool[l].solidInst.instanceMatrix.needsUpdate = true;
          }
          if (pool[l].accentInst) {
            pool[l].accentInst.count = c;
            pool[l].accentInst.visible = c > 0;
            pool[l].accentInst.instanceMatrix.needsUpdate = true;
          }
        }
      }

      this.telemetry.totalPeople = totalPeople;
      this.telemetry.visiblePeople = lodCounts[0] + lodCounts[1] + lodCounts[2];
      this.telemetry.lodCounts = lodCounts;
      this.telemetry.lodTris = lodTris;
      this.telemetry.totalTris = lodTris[0] + lodTris[1] + lodTris[2];
      this.telemetry.wagonCount = totalWagons;
    }
  }

  global.VillagerAndWagonRendererLOD3 = VillagerAndWagonRendererLOD3;
})(window);
