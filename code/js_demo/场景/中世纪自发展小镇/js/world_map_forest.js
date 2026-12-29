// js/world_map_forest.js
// 20km x 20km Clipmap Mega-Grassland Terrain (reusing mega_grassland_20km.js)
// + Dual-Layer Strict 6-Tier LOD0-LOD5 Forest:
//     Layer A: 5,200+ Wilderness Mega-Map Forest Trees across 4.2km x 4.2km (reusing createOptimizedLodForest)
//     Layer B: ~420 Interactive Settlement Timber Grove Trees (mature -> felling -> stump -> sapling -> mature!)
//              built from the EXACT same @casmo/tree.js 6-tier LOD0-LOD5 prototypes!
// + Wild Berry Groves, Granite Stone Outcrops & Dynamic Organic Dirt/Flagstone Road Network
(function (global) {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class MegaWorldAndForest {
    constructor(scene, mats) {
      this.scene = scene;
      this.mats = mats;
      this.root = new THREE.Group();
      this.root.name = 'MegaWorld20km_Root';
      this.scene.add(this.root);

      this.terrain = null;
      this.outerForest = null;
      this.interactiveGroup = new THREE.Group();
      this.interactiveGroup.name = 'InteractiveHarvestableForest_6LOD';
      this.root.add(this.interactiveGroup);

      this.propsGroup = new THREE.Group();
      this.propsGroup.name = 'NaturalNodes_BerryAndQuarry';
      this.root.add(this.propsGroup);

      this.roadGroup = new THREE.Group();
      this.roadGroup.name = 'OrganicRoadNetwork_Dynamic';
      this.root.add(this.roadGroup);

      // Interactive trees inside settlement timber zones (supports multi-faction zones!)
      this.trees = []; // { id, factionId, x, y, z, species, baseScale, rotY, state, hp, fallT, fallAng, growth, reservedBy, speciesIdx }
      this.speciesProtos = []; // { species, lodMeshes: [ { bark, leaf, trisPerTree } x6 ] }
      this.stumpInst = null;
      this.logDropInst = null;

      // Natural resource nodes (berry bushes & stone quarry boulders)
      this.berryBushes = []; // { id, factionId, x, y, z, berries, maxBerries, group, berryMesh }
      this.quarryNodes = []; // { id, factionId, x, y, z, group }

      this.telemetry = {
        totalTrees: 0,
        activeTrees: 0,
        lodCounts: [0, 0, 0, 0, 0, 0],
        lodTris: [0, 0, 0, 0, 0, 0],
        treeTriangles: 0,
        matureCount: 0,
        stumpCount: 0,
        saplingCount: 0,
        totalFelled: 0,
        totalPlanted: 0,
      };

      this._frustum = new THREE.Frustum();
      this._projScreen = new THREE.Matrix4();
      this._dummy = new THREE.Object3D();
      this._tmpSphere = new THREE.Sphere(new THREE.Vector3(), 10.5);
      this._dirtyTrees = true;
      this._lastLodCam = new THREE.Vector3(1e9, 1e9, 1e9);
      this._roadMatDirt = null;
      this._roadMatCobble = null;
    }

    getHeight(x, z) {
      const A = global.MedievalAssets;
      if (A && A.sampleMegaGrassHeight) {
        return A.sampleMegaGrassHeight(x, z);
      }
      return 0;
    }

    buildTerrainAndWilderness(seedTownCenters) {
      const A = global.MedievalAssets;
      // 1. Reuse 20km x 20km 6-Ring Clipmap Grassland directly from mega_grassland_20km.js
      // Disable V4.5 hardcoded shader dirt roads so our self-growing town roads shine cleanly!
      if (A && A.getMegaGrassMaterial) {
        const baseMat = A.getMegaGrassMaterial();
        if (baseMat && !baseMat._patchedNoBakedRoads) {
          const origCompile = baseMat.onBeforeCompile;
          baseMat.onBeforeCompile = (shader) => {
            origCompile(shader);
            shader.uniforms.uEnableDirtRoads = { value: 0.0 };
          };
          baseMat._patchedNoBakedRoads = true;
        }
        if (A.setMegaGrassNoiseMode) A.setMegaGrassNoiseMode(5); // Village Dual-Layer Painterly Grass
        this.terrain = A.createMegaGrassland20km(this.mats, { detail: 'high' });
        this.root.add(this.terrain);
      }

      // 2. Build Outer 4.4km x 4.4km Wilderness Mega-Forest (~5,200 trees) using createOptimizedLodForest!
      const rng = mulberry32(20261229);
      const speciesPool = ['oak', 'spruce', 'pine', 'birch', 'maple'];
      const centers = seedTownCenters || [{ x: 0, z: 0, clearR: 165 }];
      const outerPlacements = [];

      // Ring 1 (170m..650m): rich lush belts visible around the settlement & second AI valley
      for (let i = 0; i < 2400; i++) {
        const ang = rng() * Math.PI * 2;
        const r = 175 + Math.pow(rng(), 0.78) * 520;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        let blocked = false;
        for (const c of centers) {
          if (Math.hypot(x - c.x, z - c.z) < (c.clearR || 150)) { blocked = true; break; }
        }
        if (blocked) continue;
        // Organic woodland cluster noise (leaves sunlit meadows between woods!)
        const clump = Math.sin(x * 0.0085 + 0.6) * Math.cos(z * 0.0082 - 0.4) + Math.sin((x + z) * 0.005) * 0.5;
        if (clump < -0.25 && rng() < 0.72) continue;
        outerPlacements.push({
          x, z,
          species: speciesPool[Math.floor(rng() * speciesPool.length)],
          scale: 0.88 + rng() * 0.45,
          rotY: rng() * Math.PI * 2,
        });
      }

      // Ring 2 (650m..2200m): sweeping 4.4km regional timberlands for LOD3-LOD5 aerial sweeps
      for (let i = 0; i < 3400; i++) {
        const ang = rng() * Math.PI * 2;
        const r = 640 + Math.sqrt(rng()) * 1580;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        const clump = Math.sin(x * 0.0042) * Math.cos(z * 0.0046) + Math.cos((x - z) * 0.0028) * 0.45;
        if (clump < -0.18 && rng() < 0.7) continue;
        outerPlacements.push({
          x, z,
          species: speciesPool[Math.floor(rng() * speciesPool.length)],
          scale: 0.95 + rng() * 0.52,
          rotY: rng() * Math.PI * 2,
        });
      }

      if (A && A.createOptimizedLodForest) {
        if (A.setPlanetLodConfig) {
          A.setPlanetLodConfig({ h0: 80, h1: 180, h2: 360, h3: 750, h4: 1800, distScale: 1.65 });
        }
        this.outerForest = A.createOptimizedLodForest(outerPlacements, {
          name: 'WildernessMegaForest_4km_6LOD',
          chunkSize: 120,
          groundHeightFn: (x, z) => this.getHeight(x, z),
          seedBase: 6100,
        });
        this.root.add(this.outerForest.group);
      }

      // 3. Prepare Interactive 6-Tier LOD0-LOD5 Instanced Prototypes (Oak, Spruce, Pine, Birch)
      this._initInteractiveTreePrototypes();
      this._initRoadMaterials();
    }

    _initInteractiveTreePrototypes() {
      const A = global.MedievalAssets;
      if (!A || !A.buildTreeInstancedData) return;

      const maxPerSpecies = 220;
      const speciesList = [
        { key: 'oak',    h: 8.6 },
        { key: 'spruce', h: 10.4 },
        { key: 'pine',   h: 9.8 },
        { key: 'birch',  h: 8.4 },
      ];

      this.speciesProtos = speciesList.map((sp, sIdx) => {
        const built = A.buildTreeInstancedData(sp.key, {
          seed: 910 + sIdx * 71,
          style: 'painterly',
          season: 0.40,
          normalizeHeight: sp.h,
        });
        const lodMeshes = [];
        for (let l = 0; l < 6; l++) {
          const L = built.lods[`lod${l}`] || built.lods.lod0;
          const bark = new THREE.InstancedMesh(L.barkGeo, L.barkMat, maxPerSpecies);
          bark.count = 0;
          bark.frustumCulled = false;
          bark.castShadow = l <= 1;
          bark.receiveShadow = l <= 1;
          bark.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          this.interactiveGroup.add(bark);

          let leaf = null;
          if (L.leafGeo && L.leafMat) {
            leaf = new THREE.InstancedMesh(L.leafGeo, L.leafMat, maxPerSpecies);
            leaf.count = 0;
            leaf.frustumCulled = false;
            leaf.castShadow = l <= 1;
            leaf.receiveShadow = l <= 1;
            leaf.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            this.interactiveGroup.add(leaf);
          }

          lodMeshes.push({
            bark,
            leaf,
            trisPerTree: L.triangles || 80,
          });
        }
        return { species: sp.key, lodMeshes };
      });

      // Cut tree stump InstancedMesh (visible whenever woodcutter fells a tree!)
      const stumpGeo = new THREE.CylinderGeometry(0.32, 0.48, 0.68, 7);
      stumpGeo.translate(0, 0.34, 0);
      const stumpMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x6e4b2c).convertSRGBToLinear(),
        roughness: 0.92,
      });
      this.stumpInst = new THREE.InstancedMesh(stumpGeo, stumpMat, 450);
      this.stumpInst.count = 0;
      this.stumpInst.frustumCulled = false;
      this.stumpInst.castShadow = true;
      this.stumpInst.receiveShadow = true;
      this.stumpInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.interactiveGroup.add(this.stumpInst);

      // Felled raw log stack right next to fresh stump
      const logGeo = new THREE.CylinderGeometry(0.16, 0.17, 1.9, 6);
      logGeo.rotateZ(Math.PI * 0.5);
      logGeo.translate(0, 0.18, 0);
      const logMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x8d5b31).convertSRGBToLinear(),
        roughness: 0.88,
      });
      this.logDropInst = new THREE.InstancedMesh(logGeo, logMat, 260);
      this.logDropInst.count = 0;
      this.logDropInst.frustumCulled = false;
      this.logDropInst.castShadow = true;
      this.logDropInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.interactiveGroup.add(this.logDropInst);
    }

    /**
     * Spawn interactive harvestable woodland groves + berry bushes + stone quarry outcrops
     * around any SettlementFaction center (supports multi-AI civilizations on the same 20km map!).
     */
    populateFactionNaturalResources(factionId, cx, cz, seed) {
      const rng = mulberry32(seed || 1409);
      const speciesCount = Math.max(1, this.speciesProtos.length);

      // 1. Two dense interactive forestry groves (North-East & North-West of settlement center)
      //    Plus a scenic green woodland ring around 65..155m so Woodcutters & Foresters stay busy!
      const groveCenters = [
        { x: cx + 48, z: cz - 52, r: 34, count: 68 },  // Primary Timber Forestry Zone
        { x: cx - 54, z: cz - 46, r: 32, count: 52 },  // Secondary Timber Grove
        { x: cx + 76, z: cz + 38, r: 36, count: 44 },  // South-East Woodland
      ];

      for (let gi = 0; gi < groveCenters.length; gi++) {
        const g = groveCenters[gi];
        for (let i = 0; i < g.count; i++) {
          const ang = rng() * Math.PI * 2;
          const rad = Math.sqrt(rng()) * g.r;
          const tx = g.x + Math.cos(ang) * rad;
          const tz = g.z + Math.sin(ang) * rad;
          // Avoid overlapping other interactive trees too tightly
          let tooClose = false;
          for (let k = Math.max(0, this.trees.length - 180); k < this.trees.length; k++) {
            if (Math.hypot(this.trees[k].x - tx, this.trees[k].z - tz) < 4.4) { tooClose = true; break; }
          }
          if (tooClose) continue;

          const spIdx = Math.floor(rng() * speciesCount);
          this.trees.push({
            id: `tree_${factionId}_${this.trees.length}`,
            factionId,
            groveIdx: gi,
            x: tx,
            y: this.getHeight(tx, tz),
            z: tz,
            speciesIdx: spIdx,
            baseScale: 0.85 + rng() * 0.40,
            rotY: rng() * Math.PI * 2,
            state: 'mature', // 'mature' | 'felling' | 'stump' | 'sapling'
            fallT: 0,
            fallAng: rng() * Math.PI * 2,
            growth: 1.0,
            hasLogs: false,
            reservedBy: null,
          });
        }
      }

      // 2. Wild Berry Bush Cluster (West-North-West of camp: cx - 44, cz + 14)
      const bushGreenMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x2f6b2e).convertSRGBToLinear(),
        roughness: 0.90,
      });
      const berryRedMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xd11f4e).convertSRGBToLinear(),
        roughness: 0.45,
      });

      const berryCenter = { x: cx - 42, z: cz + 12 };
      for (let b = 0; b < 14; b++) {
        const ang = (b / 14) * Math.PI * 2 + rng() * 0.4;
        const rad = 2.5 + rng() * 11.5;
        const bx = berryCenter.x + Math.cos(ang) * rad;
        const bz = berryCenter.z + Math.sin(ang) * rad;
        const by = this.getHeight(bx, bz);

        const bg = new THREE.Group();
        bg.position.set(bx, by, bz);
        for (let p = 0; p < 3; p++) {
          const r = 0.72 + rng() * 0.35;
          const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), bushGreenMat);
          puff.position.set((p - 1) * 0.55, r * 0.65, (rng() - 0.5) * 0.55);
          puff.scale.set(1.15, 0.82, 1.1);
          puff.castShadow = true;
          puff.receiveShadow = true;
          bg.add(puff);
        }
        const berryDots = new THREE.Group();
        for (let d = 0; d < 10; d++) {
          const da = rng() * Math.PI * 2;
          const bm = new THREE.Mesh(new THREE.SphereGeometry(0.11, 5, 4), berryRedMat);
          bm.position.set(Math.cos(da) * (0.55 + rng() * 0.4), 0.55 + rng() * 0.55, Math.sin(da) * (0.45 + rng() * 0.4));
          berryDots.add(bm);
        }
        bg.add(berryDots);
        this.propsGroup.add(bg);

        this.berryBushes.push({
          id: `berry_${factionId}_${b}`,
          factionId,
          x: bx, y: by, z: bz,
          berries: 12,
          maxBerries: 12,
          group: bg,
          berryDots,
        });
      }

      // 3. Granite Stone Quarry Outcrop (East of camp: cx + 62, cz + 4)
      const rockMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x888d92).convertSRGBToLinear(),
        roughness: 0.90,
        flatShading: true,
      });
      const rockDarkMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x646a70).convertSRGBToLinear(),
        roughness: 0.94,
        flatShading: true,
      });
      const quarryCenter = { x: cx + 64, z: cz + 4 };
      for (let q = 0; q < 10; q++) {
        const ang = (q / 10) * Math.PI * 2 + rng() * 0.35;
        const rad = 2.0 + rng() * 11.0;
        const qx = quarryCenter.x + Math.cos(ang) * rad;
        const qz = quarryCenter.z + Math.sin(ang) * rad;
        const qy = this.getHeight(qx, qz);
        const sz = 1.2 + rng() * 1.65;
        const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(sz, 0), q % 2 === 0 ? rockMat : rockDarkMat);
        boulder.position.set(qx, qy + sz * 0.36, qz);
        boulder.scale.set(1.2 + rng() * 0.4, 0.72 + rng() * 0.3, 1.0 + rng() * 0.4);
        boulder.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
        boulder.castShadow = true;
        boulder.receiveShadow = true;
        this.propsGroup.add(boulder);

        this.quarryNodes.push({
          id: `quarry_${factionId}_${q}`,
          factionId,
          x: qx, y: qy, z: qz,
          group: boulder,
        });
      }

      this._dirtyTrees = true;
      return {
        forestryCenter: { x: groveCenters[0].x, z: groveCenters[0].z, r: groveCenters[0].r + 12 },
        berryCenter,
        quarryCenter,
      };
    }

    /** Clear any interactive tree right underneath a newly planned building footprint */
    clearTreesNear(x, z, radius) {
      let cleared = 0;
      for (const tr of this.trees) {
        if (tr.state === 'stump' && !tr.hasLogs) continue;
        if (Math.hypot(tr.x - x, tr.z - z) < radius) {
          tr.state = 'cleared';
          tr.reservedBy = null;
          tr.hasLogs = false;
          cleared++;
        }
      }
      if (cleared > 0) this._dirtyTrees = true;
      return cleared;
    }

    findNearestMatureTree(factionId, x, z, maxDist) {
      let best = null;
      let bestD = maxDist || 220;
      for (const tr of this.trees) {
        if (tr.factionId !== factionId || tr.state !== 'mature' || tr.reservedBy) continue;
        const d = Math.hypot(tr.x - x, tr.z - z);
        if (d < bestD) { bestD = d; best = tr; }
      }
      return best;
    }

    findNearestStumpForForester(factionId, x, z, maxDist) {
      let best = null;
      let bestD = maxDist || 160;
      for (const tr of this.trees) {
        if (tr.factionId !== factionId || tr.state !== 'stump' || tr.reservedBy) continue;
        const d = Math.hypot(tr.x - x, tr.z - z);
        if (d < bestD) { bestD = d; best = tr; }
      }
      return best;
    }

    fellTree(tree) {
      if (!tree || tree.state !== 'mature') return;
      tree.state = 'felling';
      tree.fallT = 0;
      tree.reservedBy = null;
      tree.hasLogs = true;
      this.telemetry.totalFelled++;
      this._dirtyTrees = true;
    }

    plantSaplingAt(treeOrPos, factionId) {
      if (treeOrPos && treeOrPos.state === 'stump') {
        treeOrPos.state = 'sapling';
        treeOrPos.growth = 0.16;
        treeOrPos.hasLogs = false;
        treeOrPos.reservedBy = null;
        this.telemetry.totalPlanted++;
        this._dirtyTrees = true;
        return treeOrPos;
      }
      // Or plant brand new sapling inside forestry zone
      const spIdx = Math.floor(Math.random() * Math.max(1, this.speciesProtos.length));
      const nt = {
        id: `tree_${factionId}_${this.trees.length}`,
        factionId,
        groveIdx: 0,
        x: treeOrPos.x,
        y: this.getHeight(treeOrPos.x, treeOrPos.z),
        z: treeOrPos.z,
        speciesIdx: spIdx,
        baseScale: 0.92 + Math.random() * 0.32,
        rotY: Math.random() * Math.PI * 2,
        state: 'sapling',
        fallT: 0,
        fallAng: Math.random() * Math.PI * 2,
        growth: 0.16,
        hasLogs: false,
        reservedBy: null,
      };
      this.trees.push(nt);
      this.telemetry.totalPlanted++;
      this._dirtyTrees = true;
      return nt;
    }

    stepSimulation(simDt) {
      let changed = false;
      for (let i = 0; i < this.trees.length; i++) {
        const tr = this.trees[i];
        if (tr.state === 'felling') {
          tr.fallT += simDt * 0.85;
          if (tr.fallT >= 1.0) {
            tr.fallT = 1.0;
            tr.state = 'stump';
          }
          changed = true;
        } else if (tr.state === 'sapling') {
          // Sapling visibly grows to mature harvestable tree over ~55 sim seconds!
          tr.growth = Math.min(1.0, tr.growth + simDt * 0.018);
          if (tr.growth >= 1.0) {
            tr.state = 'mature';
          }
          changed = true;
        }
      }

      // Regenerate berry bushes smoothly
      for (let i = 0; i < this.berryBushes.length; i++) {
        const b = this.berryBushes[i];
        if (b.berries < b.maxBerries) {
          b.berries = Math.min(b.maxBerries, b.berries + simDt * 0.22);
        }
        const ratio = Math.max(0.15, b.berries / b.maxBerries);
        if (b.berryDots) b.berryDots.scale.setScalar(ratio);
      }

      if (changed) this._dirtyTrees = true;
    }

    _initRoadMaterials() {
      // Road materials & seamless Voronoi flagstone / warm dirt textures are provided directly
      // by window.MedievalAssets.createRoadNetwork (road_network_builder.js)!
      // Pre-create reusable materials for Dirt Road Grass-Clearing & Flagstone Paving visuals (zero per-rebuild leak!)
      this._roadUiMats = {
        clearGuide: new THREE.MeshBasicMaterial({ color: 0x84cc16, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide }),
        clearedFreshDirt: new THREE.MeshStandardMaterial({ color: new THREE.Color(0x9b7952).convertSRGBToLinear(), roughness: 0.96, side: THREE.DoubleSide }),
        weed: new THREE.MeshStandardMaterial({ color: new THREE.Color(0x3a6f28).convertSRGBToLinear(), roughness: 0.92 }),
        weedLight: new THREE.MeshStandardMaterial({ color: new THREE.Color(0x568e34).convertSRGBToLinear(), roughness: 0.90 }),
        stake: new THREE.MeshStandardMaterial({ color: new THREE.Color(0x8e6238).convertSRGBToLinear(), roughness: 0.88 }),
        paveBp: new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.36, depthWrite: false, side: THREE.DoubleSide }),
        paveActive: new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.44, depthWrite: false, side: THREE.DoubleSide }),
        slabPile: new THREE.MeshStandardMaterial({ color: new THREE.Color(0xd5d0c3).convertSRGBToLinear(), roughness: 0.82 }),
        slabLaid: new THREE.MeshStandardMaterial({ color: new THREE.Color(0xcbc6ba).convertSRGBToLinear(), roughness: 0.86 }),
      };
    }

    /** Helper: build a terrain-conforming flat ribbon mesh between (ax, az) and (bx, bz) with half-width hw */
    _createTerrainRibbonMesh(ax, az, bx, bz, hw, yLift, mat) {
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.25) return null;
      const segs = Math.max(2, Math.ceil(len / 2.6));
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      const positions = new Float32Array((segs + 1) * 2 * 3);
      const indices = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const cx = ax + (bx - ax) * t;
        const cz = az + (bz - az) * t;
        const lx = cx - nx * hw, lz = cz - nz * hw;
        const rx = cx + nx * hw, rz = cz + nz * hw;
        const ly = this.getHeight(lx, lz) + yLift;
        const ry = this.getHeight(rx, rz) + yLift;
        const vi = i * 6;
        positions[vi] = lx; positions[vi + 1] = ly; positions[vi + 2] = lz;
        positions[vi + 3] = rx; positions[vi + 4] = ry; positions[vi + 5] = rz;
        if (i < segs) {
          const v0 = i * 2, v1 = v0 + 1, v2 = v0 + 2, v3 = v0 + 3;
          indices.push(v0, v2, v1, v1, v2, v3);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      return mesh;
    }

    /**
     * Rebuild organic medieval road network directly reusing
     * `window.MedievalAssets.createRoadNetwork(mats, graph, opts)` from `road_network_builder.js`!
     * Conforms all vertices & instanced stepping-stone/tuft props cleanly to the 20km terrain height.
     */
    rebuildRoadsFromFactions(factions) {
      while (this.roadGroup.children.length > 0) {
        const c = this.roadGroup.children[0];
        this.roadGroup.remove(c);
        c.traverse((ch) => {
          if (ch.geometry) ch.geometry.dispose();
        });
      }

      const A = global.MedievalAssets;
      if (!A || !A.createRoadNetwork) return;

      const tmpMat = new THREE.Matrix4();
      const tmpPos = new THREE.Vector3();
      const tmpQuat = new THREE.Quaternion();
      const tmpScl = new THREE.Vector3();
      const uiMats = this._roadUiMats;

      for (let fi = 0; fi < factions.length; fi++) {
        const f = factions[fi];
        if (!f.roadNodes.length || !f.roadEdges.length) continue;

        // Only pass ALREADY-CLEARED roads (roadState === 'dirt' | 'flagstone') to createRoadNetwork!
        // Unfinished clearing_blueprint / clearing segments stay grassy with weed tufts & clearing stakes until workers physically weed them!
        const builtEdges = f.roadEdges.filter((e) => e.roadState === 'dirt' || e.roadState === 'flagstone');
        if (builtEdges.length > 0) {
          const graph = {
            nodes: f.roadNodes.map((n, idx) => ({ id: `n_${idx}`, x: n.x, z: n.z })),
            edges: builtEdges.map((e) => ({
              a: `n_${e.a}`,
              b: `n_${e.b}`,
              width: e.width || 3.4,
              type: e.roadState === 'flagstone' ? 'flagstone' : 'dirt',
            })),
          };

          const netGroup = A.createRoadNetwork(this.mats, graph, {
            yOffset: 0.14,
            detail: 'high',
            seed: 1609 + fi * 97,
          });

          // Conform flat-y road mesh vertices & instanced stepping stones / tufts to 20km rolling terrain height!
          netGroup.traverse((obj) => {
            if (obj.isInstancedMesh) {
              for (let i = 0; i < obj.count; i++) {
                obj.getMatrixAt(i, tmpMat);
                tmpMat.decompose(tmpPos, tmpQuat, tmpScl);
                tmpPos.y += this.getHeight(tmpPos.x, tmpPos.z);
                tmpMat.compose(tmpPos, tmpQuat, tmpScl);
                obj.setMatrixAt(i, tmpMat);
              }
              obj.instanceMatrix.needsUpdate = true;
            } else if (obj.isMesh && obj.geometry && obj.geometry.attributes.position) {
              const posAttr = obj.geometry.attributes.position;
              const bx = obj.position.x, bz = obj.position.z;
              for (let i = 0; i < posAttr.count; i++) {
                const wx = posAttr.getX(i) + bx;
                const wz = posAttr.getZ(i) + bz;
                posAttr.setY(i, posAttr.getY(i) + this.getHeight(wx, wz));
              }
              posAttr.needsUpdate = true;
              obj.geometry.computeBoundingSphere();
            }
          });

          this.roadGroup.add(netGroup);
        }

        // Render terrain-conforming 3D visual overlays for:
        //  (A) Dirt Road Grass-Clearing Construction (fresh cleared dirt strip advancing behind worker + uncut weed tufts & wooden surveyor stakes ahead!)
        //  (B) Flagstone Road Paving Construction (cyan blueprint waiting for dressed flagstones + stacked stone slabs -> progressive laid flagstones -> Voronoi flagstone!)
        for (const e of f.roadEdges) {
          const a = f.roadNodes[e.a], b = f.roadNodes[e.b];
          if (!a || !b) continue;
          const len = Math.hypot(b.x - a.x, b.z - a.z);
          if (len < 1) continue;
          const mx = (a.x + b.x) * 0.5;
          const mz = (a.z + b.z) * 0.5;
          const yaw = Math.atan2(b.x - a.x, b.z - a.z);
          const nx = -(b.z - a.z) / len;
          const nz = (b.x - a.x) / len;
          const hw = (e.width || 3.4) * 0.5;

          // Case A: Uncleared grassy path undergoing weed-clearing to carve out a Dirt Road!
          if (e.roadState === 'clearing_blueprint' || e.roadState === 'clearing') {
            const prog = Math.max(0, Math.min(1, e.clearProgress || 0));
            const pxMid = a.x + (b.x - a.x) * prog;
            const pzMid = a.z + (b.z - a.z) * prog;

            // Already weeded portion shows freshly exposed dirt trail!
            if (prog > 0.04) {
              const clearedStrip = this._createTerrainRibbonMesh(a.x, a.z, pxMid, pzMid, hw * 0.88, 0.14, uiMats.clearedFreshDirt);
              if (clearedStrip) this.roadGroup.add(clearedStrip);
            }
            // Remaining un-cleared portion shows green grass-clearing guide ribbon
            if (prog < 0.98) {
              const guideStrip = this._createTerrainRibbonMesh(pxMid, pzMid, b.x, b.z, hw * 0.92, 0.16, uiMats.clearGuide);
              if (guideStrip) this.roadGroup.add(guideStrip);
            }

            // Wooden surveyor stakes along edges + dense uncut 3D grass/weed clumps on un-cleared portion (t >= prog)!
            const steps = Math.max(3, Math.floor(len / 3.4));
            for (let s = 0; s <= steps; s++) {
              const t = s / steps;
              const px = a.x + (b.x - a.x) * t;
              const pz = a.z + (b.z - a.z) * t;
              const py = this.getHeight(px, pz);
              if (s % 2 === 0 || s === steps) {
                for (const side of [-1, 1]) {
                  const sx = px + nx * side * (hw + 0.18);
                  const sz = pz + nz * side * (hw + 0.18);
                  const st = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.92, 5), uiMats.stake);
                  st.position.set(sx, this.getHeight(sx, sz) + 0.44, sz);
                  st.castShadow = true;
                  this.roadGroup.add(st);
                }
              }
              // Uncut weed/grass tufts remain ONLY on the un-cleared section (t >= prog) — visibly cleared away!
              if (t >= prog) {
                for (let wj = -1; wj <= 1; wj++) {
                  const lat = wj * (hw * 0.46) + (((s + wj) % 2) ? 0.18 : -0.18);
                  const wx = px + nx * lat;
                  const wz = pz + nz * lat;
                  const wy = this.getHeight(wx, wz);
                  const h = 0.56 + ((s * 7 + wj * 3) & 3) * 0.11;
                  const weed = new THREE.Mesh(
                    new THREE.ConeGeometry(0.38, h, 5),
                    ((s + wj) & 1) ? uiMats.weed : uiMats.weedLight
                  );
                  weed.position.set(wx, wy + h * 0.48, wz);
                  weed.rotation.y = (s + wj) * 1.1;
                  this.roadGroup.add(weed);
                }
              }
            }
          }

          // Case B: Dirt road queued/actively being paved with dressed Flagstones (from Stonemason's Hut) into Voronoi Flagstone Road!
          if (e.paveState === 'pave_blueprint' || e.paveState === 'paving') {
            const prog = Math.max(0, Math.min(1, e.paveProgress || 0));
            const pxMid = a.x + (b.x - a.x) * prog;
            const pzMid = a.z + (b.z - a.z) * prog;

            // Active paving blueprint / work strip ahead of current paving front
            const overlayStrip = this._createTerrainRibbonMesh(
              e.paveState === 'paving' ? pxMid : a.x,
              e.paveState === 'paving' ? pzMid : a.z,
              b.x, b.z,
              hw * 0.96,
              0.20,
              e.paveState === 'paving' ? uiMats.paveActive : uiMats.paveBp
            );
            if (overlayStrip) this.roadGroup.add(overlayStrip);

            // Progressive newly-laid 3D dressed flagstone slabs appearing along already-paved portion (0 .. prog)!
            if (e.paveState === 'paving' && prog > 0.04) {
              const pavedLen = len * prog;
              const rows = Math.max(1, Math.floor(pavedLen / 1.55));
              for (let r = 0; r < rows; r++) {
                const t = ((r + 0.5) / Math.max(1, Math.floor(len / 1.55))) * 0.98;
                if (t > prog) break;
                for (const side of [-0.48, 0.48]) {
                  const sx = a.x + (b.x - a.x) * t + nx * side * hw;
                  const sz = a.z + (b.z - a.z) * t + nz * side * hw;
                  const sy = this.getHeight(sx, sz) + 0.19;
                  const laid = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.82, 0.12, 1.25), uiMats.slabLaid);
                  laid.position.set(sx, sy, sz);
                  laid.rotation.y = yaw;
                  laid.receiveShadow = true;
                  this.roadGroup.add(laid);
                }
              }
            }

            // Stacked dressed flagstone slabs piled beside road shoulder as workers haul them from Stonemason's Hut / Storehouse!
            const delivered = e.paveFlagstoneDelivered || 0;
            const pileX = mx + nx * (hw + 0.95);
            const pileZ = mz + nz * (hw + 0.95);
            const pileY = this.getHeight(pileX, pileZ);
            for (let k = 0; k < Math.min(6, delivered); k++) {
              const col = k % 2;
              const layer = Math.floor(k / 2);
              const slab = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 0.72), uiMats.slabPile);
              slab.position.set(
                pileX + nx * col * 0.98,
                pileY + 0.10 + layer * 0.19,
                pileZ + nz * col * 0.98
              );
              slab.rotation.y = yaw + (k % 2 ? 0.08 : -0.06);
              slab.castShadow = true;
              slab.receiveShadow = true;
              this.roadGroup.add(slab);
            }
          }
        }
      }
    }

    /**
     * Update 20km Clipmap Focus + Outer 6-Tier Wilderness Forest + Interactive 6-Tier Grove LOD0-LOD5
     */
    update(timeSec, focusTarget, camera) {
      const A = global.MedievalAssets;
      const camPos = camera.position;
      const camDir = new THREE.Vector3();
      camera.getWorldDirection(camDir);

      // 1. Update 20km Clipmap & Outer Wilderness Forest (reused mega_grassland_20km.js)
      if (A && A.updateMegaGrassWind) {
        A.updateMegaGrassWind(timeSec, focusTarget, camPos, camDir, camera, false);
      }

      // 2. Update Interactive Harvestable 6-Tier LOD0-LOD5 Forest
      const moved = camPos.distanceTo(this._lastLodCam);
      if (this._dirtyTrees || moved > 1.8) {
        this._lastLodCam.copy(camPos);
        this._dirtyTrees = false;
        this._rebuildInteractiveLodInstances(camera);
      }
    }

    _rebuildInteractiveLodInstances(camera) {
      const camPos = camera.position;
      const agl = Math.max(0, camPos.y - this.getHeight(camPos.x, camPos.z));

      camera.updateMatrixWorld();
      this._projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this._frustum.setFromProjectionMatrix(this._projScreen);

      // Exact same 6-tier height thresholds as mega_grassland_20km.js
      let heightLod = 5;
      if (agl < 80) heightLod = 0;
      else if (agl < 180) heightLod = 1;
      else if (agl < 360) heightLod = 2;
      else if (agl < 750) heightLod = 3;
      else if (agl < 1800) heightLod = 4;

      const dTh = [80 * 1.65, 180 * 1.65, 360 * 1.65, 750 * 1.65, 1800 * 1.65];
      const spCounts = this.speciesProtos.map(() => [0, 0, 0, 0, 0, 0]);
      const interLodCounts = [0, 0, 0, 0, 0, 0];
      const interLodTris = [0, 0, 0, 0, 0, 0];
      let stumpCnt = 0;
      let logCnt = 0;
      let matureCount = 0, stumpTotal = 0, saplingCount = 0;

      const dummy = this._dummy;

      for (let i = 0; i < this.trees.length; i++) {
        const tr = this.trees[i];
        if (tr.state === 'cleared') continue;

        if (tr.state === 'mature') matureCount++;
        else if (tr.state === 'stump' || tr.state === 'felling') stumpTotal++;
        else if (tr.state === 'sapling') saplingCount++;

        this._tmpSphere.center.set(tr.x, tr.y + 4.5, tr.z);
        if (!this._frustum.intersectsSphere(this._tmpSphere)) continue;

        if (tr.state === 'stump') {
          if (stumpCnt < 450) {
            dummy.position.set(tr.x, tr.y - 0.05, tr.z);
            dummy.rotation.set(0, tr.rotY, 0);
            dummy.scale.setScalar(tr.baseScale);
            dummy.updateMatrix();
            this.stumpInst.setMatrixAt(stumpCnt++, dummy.matrix);
          }
          if (tr.hasLogs && logCnt < 260) {
            dummy.position.set(tr.x + Math.cos(tr.fallAng) * 1.6, tr.y, tr.z + Math.sin(tr.fallAng) * 1.6);
            dummy.rotation.set(0, tr.fallAng, 0);
            dummy.scale.setScalar(1.0);
            dummy.updateMatrix();
            this.logDropInst.setMatrixAt(logCnt++, dummy.matrix);
          }
          continue;
        }

        const dist = Math.hypot(tr.x - camPos.x, tr.y - camPos.y, tr.z - camPos.z);
        let distLod = 5;
        if (dist < dTh[0]) distLod = 0;
        else if (dist < dTh[1]) distLod = 1;
        else if (dist < dTh[2]) distLod = 2;
        else if (dist < dTh[3]) distLod = 3;
        else if (dist < dTh[4]) distLod = 4;

        const lod = Math.max(heightLod, distLod);
        const sp = this.speciesProtos[tr.speciesIdx];
        if (!sp) continue;
        const lm = sp.lodMeshes[lod];
        const slot = spCounts[tr.speciesIdx][lod];
        if (slot >= 220) continue;
        spCounts[tr.speciesIdx][lod]++;

        const sc = tr.baseScale * (tr.state === 'sapling' ? tr.growth : 1.0);
        dummy.position.set(tr.x, tr.y - 0.06, tr.z);
        if (tr.state === 'felling') {
          // Smooth gravity-accelerated falling tilt (0 -> 82 deg)
          const ease = tr.fallT * tr.fallT;
          dummy.rotation.set(Math.sin(tr.fallAng) * ease * 1.42, tr.rotY, Math.cos(tr.fallAng) * ease * 1.42);
        } else {
          dummy.rotation.set(0, tr.rotY, 0);
        }
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();

        lm.bark.setMatrixAt(slot, dummy.matrix);
        if (lm.leaf) lm.leaf.setMatrixAt(slot, dummy.matrix);
        interLodCounts[lod]++;
        interLodTris[lod] += lm.trisPerTree;
      }

      for (let s = 0; s < this.speciesProtos.length; s++) {
        for (let l = 0; l < 6; l++) {
          const lm = this.speciesProtos[s].lodMeshes[l];
          const cnt = spCounts[s][l];
          lm.bark.count = cnt;
          lm.bark.visible = cnt > 0;
          lm.bark.instanceMatrix.needsUpdate = true;
          if (lm.leaf) {
            lm.leaf.count = cnt;
            lm.leaf.visible = cnt > 0;
            lm.leaf.instanceMatrix.needsUpdate = true;
          }
        }
      }

      this.stumpInst.count = stumpCnt;
      this.stumpInst.visible = stumpCnt > 0;
      this.stumpInst.instanceMatrix.needsUpdate = true;

      this.logDropInst.count = logCnt;
      this.logDropInst.visible = logCnt > 0;
      this.logDropInst.instanceMatrix.needsUpdate = true;

      // Merge telemetry from Outer 4km Wilderness Forest + Interactive Groves!
      const A = global.MedievalAssets;
      const outerStats = (A && A.getPlanetForestStats) ? A.getPlanetForestStats() : null;
      const approxOuterTrisPerLod = [2200, 620, 260, 95, 36, 14];
      const mergedCounts = [0, 0, 0, 0, 0, 0];
      const mergedTris = [0, 0, 0, 0, 0, 0];
      for (let l = 0; l < 6; l++) {
        const oc = outerStats ? (outerStats.lodCounts[l] || 0) : 0;
        mergedCounts[l] = oc + interLodCounts[l];
        mergedTris[l] = Math.round(oc * approxOuterTrisPerLod[l] + interLodTris[l]);
      }

      this.telemetry.totalTrees = (outerStats ? outerStats.totalTrees : 0) + matureCount + saplingCount;
      this.telemetry.activeTrees = mergedCounts.reduce((a, b) => a + b, 0);
      this.telemetry.lodCounts = mergedCounts;
      this.telemetry.lodTris = mergedTris;
      this.telemetry.treeTriangles = (outerStats ? outerStats.treeTriangles : 0) + interLodTris.reduce((a, b) => a + b, 0);
      this.telemetry.matureCount = matureCount;
      this.telemetry.stumpCount = stumpTotal;
      this.telemetry.saplingCount = saplingCount;
    }
  }

  global.MegaWorldAndForest = MegaWorldAndForest;
})(window);
