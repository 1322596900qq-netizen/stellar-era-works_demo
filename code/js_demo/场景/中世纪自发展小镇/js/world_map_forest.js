// js/world_map_forest.js
// Real 3D Gemini06 Native BayTerrainField Fractal Mountains + Natural Lakes (3.6km High-Res Basin + 20km Horizon)
// + Dual-Layer Strict 6-Tier LOD0-LOD5 Forest with Dynamic Urban Expansion Deforestation
// + Foothill Quarries, Meadow Berry Groves & 3-Tier Medieval Roads (Wide Stone Major / Narrow Stone Arterial / Dirt Minor)
// + Toggleable 3D Latent Masterplan & Player Local-Rebake Ring Overlay
(function (global) {
  'use strict';

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / ((e1 - e0) || 1e-6), 0, 1);
    return t * t * (3 - 2 * t);
  }

  class MegaWorldAndForest {
    constructor(scene, mats) {
      this.scene = scene;
      this.mats = mats;
      this.root = new THREE.Group();
      this.root.name = 'MegaWorld20km_Root';
      this.scene.add(this.root);

      this.seed = 1388;
      this.worldSizeM = 3600;
      this.halfM = 1800;
      this.waterLevel = -1.2;
      this.bayField = null;

      this.terrainGroup = new THREE.Group();
      this.terrainGroup.name = 'FractalBayTerrain_3D';
      this.root.add(this.terrainGroup);
      this.terrainMesh = null;
      this.outerHorizonMesh = null;
      this.waterMesh = null;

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

      this.latentOverlayGroup = new THREE.Group();
      this.latentOverlayGroup.name = 'LatentMasterplanOverlay_3D';
      this.latentOverlayGroup.visible = false;
      this.root.add(this.latentOverlayGroup);
      this.showLatentOverlay = false;

      // Interactive trees inside settlement timber zones + expandable basin ring
      this.trees = [];
      this.speciesProtos = [];
      this.maxPerSpecies = 950;
      this.stumpInst = null;
      this.logDropInst = null;

      // Natural resource nodes (berry bushes & stone quarry boulders)
      this.berryBushes = [];
      this.quarryNodes = [];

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
        urbanClearedTrees: 0,
      };

      this._frustum = new THREE.Frustum();
      this._projScreen = new THREE.Matrix4();
      this._dummy = new THREE.Object3D();
      this._tmpSphere = new THREE.Sphere(new THREE.Vector3(), 10.5);
      this._dirtyTrees = true;
      this._lastLodCam = new THREE.Vector3(1e9, 1e9, 1e9);
      this._grassDetailTex = null;
      this._roadUiMats = null;
      this._protosInitialized = false;
    }

    /**
     * Exact bilinear elevation from native BayTerrainField heightMap:
     *  - Natural lakes carved cleanly below waterLevel (-1.2m)
     *  - Valley plains kept gently undulating (0.0m .. 2.8m) so dense co-wall medieval rowhouses sit cleanly
     *  - Irregular ridged+fbm fractal mountain ridges rising dramatically to ~95..125m!
     */
    _sampleBayHeight(x, z) {
      const bf = this.bayField;
      if (!bf || !bf.heightMap) return 0;
      const dim = bf.dim;
      const fx = clamp(((x + bf.originX + bf.halfM) / bf.worldSizeM) * (dim - 1), 0, dim - 1.001);
      const fz = clamp(((z + bf.originY + bf.halfM) / bf.worldSizeM) * (dim - 1), 0, dim - 1.001);
      const x0 = Math.floor(fx), z0 = Math.floor(fz);
      const tx = fx - x0, tz = fz - z0;
      const i00 = z0 * dim + x0;
      const i10 = i00 + 1;
      const i01 = i00 + dim;
      const i11 = i01 + 1;

      const hRaw =
        (bf.heightMap[i00] * (1 - tx) + bf.heightMap[i10] * tx) * (1 - tz) +
        (bf.heightMap[i01] * (1 - tx) + bf.heightMap[i11] * tx) * tz;

      const mRaw =
        (bf.mountainMask[i00] * (1 - tx) + bf.mountainMask[i10] * tx) * (1 - tz) +
        (bf.mountainMask[i01] * (1 - tx) + bf.mountainMask[i11] * tx) * tz;

      const wRaw =
        (bf.waterMask[i00] * (1 - tx) + bf.waterMask[i10] * tx) * (1 - tz) +
        (bf.waterMask[i01] * (1 - tx) + bf.waterMask[i11] * tx) * tz;

      // Protect central pioneer plaza (r < 76m) as gently leveled buildable basin
      const rCenter = Math.hypot(x, z);
      const centerCalm = smoothstep(32, 92, rCenter);

      if (hRaw <= 0.0 || wRaw > 0.55) {
        const depth = Math.min(0, hRaw) * 34.0 - wRaw * 2.2;
        return Math.max(-14.0, depth * centerCalm);
      }

      // Plain gentle micro-undulation (0..2.8m)
      const plainH = clamp(hRaw, 0, 0.145) * 18.0 * centerCalm;
      // Fractal mountain relief rising organically where hRaw > 0.145 or mountainMask active
      const mtnExcess = Math.max(0, hRaw - 0.142);
      const mtnRelief = Math.pow(mtnExcess / 0.56, 1.28) * 112.0 + mRaw * 4.8;
      return plainH + mtnRelief * centerCalm;
    }

    _sampleOuterHorizonHeight(x, z) {
      const h1 = Math.sin(x * 0.00062 + 0.5) * Math.cos(z * 0.00058 - 0.3) * 28.0;
      const h2 = Math.sin((x * 0.65 + z * 0.76) * 0.0014 + 1.1) * 14.0;
      const ridge = Math.abs(Math.sin((x * 0.42 - z * 0.90) * 0.00048)) * 22.0;
      return Math.max(2.0, 12.0 + h1 + h2 + ridge);
    }

    getHeight(x, z) {
      if (!this.bayField) return 0;
      const ax = Math.abs(x), az = Math.abs(z);
      const edge = Math.max(ax, az);
      if (edge <= this.halfM - 180) {
        return this._sampleBayHeight(x, z);
      }
      if (edge >= this.halfM) {
        return this._sampleOuterHorizonHeight(x, z);
      }
      const t = smoothstep(this.halfM - 180, this.halfM, edge);
      return this._sampleBayHeight(x, z) * (1 - t) + this._sampleOuterHorizonHeight(x, z) * t;
    }

    isBlockedTerrain(x, z, pad) {
      const bf = this.bayField;
      if (!bf) return false;
      if (x * x + z * z < 76 * 76) return false;
      return bf.isRoadBlocked(x, z, pad || 0);
    }

    _createPainterlyGrassTexture() {
      if (this._grassDetailTex) return this._grassDetailTex;
      const A = global.MedievalAssets;
      if (A && A.createNoisyGrassTexture) {
        const tex = A.createNoisyGrassTexture({ size: 512, repeat: 180, seed: 202612, withBlades: true });
        this._grassDetailTex = tex;
        return tex;
      }
      const S = 256;
      const c = document.createElement('canvas');
      c.width = S; c.height = S;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#dcdcdc';
      ctx.fillRect(0, 0, S, S);
      const rng = mulberry32(4211);
      for (let i = 0; i < 6000; i++) {
        const v = Math.floor(195 + (rng() - 0.5) * 44);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(rng() * S, rng() * S, 2, 4);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(160, 160);
      tex.encoding = THREE.sRGBEncoding;
      this._grassDetailTex = tex;
      return tex;
    }

    _clearTerrainGroup() {
      while (this.terrainGroup.children.length > 0) {
        const ch = this.terrainGroup.children[0];
        this.terrainGroup.remove(ch);
        if (ch.geometry) ch.geometry.dispose();
        if (ch.material) {
          if (Array.isArray(ch.material)) ch.material.forEach((m) => m.dispose());
          else ch.material.dispose();
        }
      }
      this.terrainMesh = null;
      this.outerHorizonMesh = null;
      this.waterMesh = null;
    }

    _buildFractalBasinTerrainMesh() {
      this._clearTerrainGroup();
      const bf = this.bayField;
      const size = this.worldSizeM; // 3600m x 3600m
      const segs = 144;
      const geo = new THREE.PlaneGeometry(size, size, segs, segs);
      geo.rotateX(-Math.PI * 0.5);

      const pos = geo.attributes.position;
      const count = pos.count;
      for (let i = 0; i < count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        pos.setY(i, this.getHeight(x, z));
      }
      geo.computeVertexNormals();

      const norm = geo.attributes.normal;
      const colors = new Float32Array(count * 3);

      // Rich biome palette (sRGB -> linear for ACESFilmic lighting!)
      const cDeepWater = new THREE.Color(0x3a5b5f).convertSRGBToLinear();
      const cShore     = new THREE.Color(0xcab991).convertSRGBToLinear();
      const cMeadowA   = new THREE.Color(0x88ae52).convertSRGBToLinear();
      const cMeadowB   = new THREE.Color(0x749c42).convertSRGBToLinear();
      const cMeadowDry = new THREE.Color(0x9fb25c).convertSRGBToLinear();
      const cFoothill  = new THREE.Color(0x6f8444).convertSRGBToLinear();
      const cCliffRock = new THREE.Color(0x686b6d).convertSRGBToLinear();
      const cHighRock  = new THREE.Color(0x8e9296).convertSRGBToLinear();
      const cAlpine    = new THREE.Color(0xd2d8dc).convertSRGBToLinear();
      const tmp = new THREE.Color();

      for (let i = 0; i < count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const ny = norm.getY(i);
        const idx = bf._toIdx(x, z);
        const isWater = idx >= 0 && bf.waterMask[idx] >= 1;
        const isMtn = idx >= 0 && bf.mountainMask[idx] === 1;

        const patch = 0.5 + 0.5 * Math.sin(x * 0.009 + Math.cos(z * 0.008) * 1.4) * Math.cos(z * 0.0085 - 0.6);
        const micro = 0.5 + 0.5 * Math.sin(x * 0.031 + z * 0.027);

        if (y < this.waterLevel + 0.15 || isWater) {
          const tShore = smoothstep(-7.0, this.waterLevel + 0.15, y);
          tmp.copy(cDeepWater).lerp(cShore, tShore * 0.85);
        } else if (y < 0.75 && idx >= 0) {
          const nearW = bf.isRoadBlocked(x, z, 18) && !isMtn;
          tmp.copy(cMeadowA).lerp(cMeadowB, patch);
          if (nearW) tmp.lerp(cShore, smoothstep(0.75, -0.3, y) * 0.65);
        } else if (!isMtn && y < 7.5) {
          tmp.copy(cMeadowB).lerp(cMeadowA, patch).lerp(cMeadowDry, micro * 0.24);
        } else {
          const elevT = smoothstep(5.0, 42.0, y);
          const slopeRock = smoothstep(0.90, 0.68, ny);
          tmp.copy(cFoothill).lerp(cCliffRock, Math.max(slopeRock, elevT * 0.82));
          if (y > 42.0) tmp.lerp(cHighRock, smoothstep(42.0, 78.0, y));
          if (y > 82.0) tmp.lerp(cAlpine, smoothstep(82.0, 112.0, y) * (0.5 + 0.5 * ny));
        }

        colors[i * 3] = tmp.r;
        colors[i * 3 + 1] = tmp.g;
        colors[i * 3 + 2] = tmp.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const detailTex = this._createPainterlyGrassTexture();
      const terrainMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: detailTex,
        roughness: 0.94,
        metalness: 0.02,
      });

      this.terrainMesh = new THREE.Mesh(geo, terrainMat);
      this.terrainMesh.name = 'FractalBayTerrainMesh';
      this.terrainMesh.receiveShadow = true;
      this.terrainMesh.castShadow = false;
      this.terrainGroup.add(this.terrainMesh);

      // Outer 20km seamless rolling horizon skirt (48x48 = 4.6k tris, depressed under 3.6km basin!)
      const outerGeo = new THREE.PlaneGeometry(20000, 20000, 48, 48);
      outerGeo.rotateX(-Math.PI * 0.5);
      const oPos = outerGeo.attributes.position;
      const oCol = new Float32Array(oPos.count * 3);
      for (let i = 0; i < oPos.count; i++) {
        const ox = oPos.getX(i);
        const oz = oPos.getZ(i);
        const edge = Math.max(Math.abs(ox), Math.abs(oz));
        let oy = this._sampleOuterHorizonHeight(ox, oz);
        if (edge < this.halfM - 25) {
          oy = -28.0;
        } else if (edge < this.halfM + 60) {
          const blend = smoothstep(this.halfM - 25, this.halfM + 40, edge);
          oy = -28.0 * (1 - blend) + this.getHeight(ox, oz) * blend;
        }
        oPos.setY(i, oy);
        const tH = smoothstep(6.0, 52.0, oy);
        tmp.copy(cMeadowB).lerp(cFoothill, tH * 0.7).lerp(cCliffRock, smoothstep(38, 72, oy) * 0.5);
        oCol[i * 3] = tmp.r;
        oCol[i * 3 + 1] = tmp.g;
        oCol[i * 3 + 2] = tmp.b;
      }
      outerGeo.computeVertexNormals();
      outerGeo.setAttribute('color', new THREE.BufferAttribute(oCol, 3));
      const outerMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.96,
        metalness: 0.0,
      });
      this.outerHorizonMesh = new THREE.Mesh(outerGeo, outerMat);
      this.outerHorizonMesh.receiveShadow = false;
      this.terrainGroup.add(this.outerHorizonMesh);

      // Sparkling natural lake water plane at y = waterLevel (-1.2m) — flat plane only needs 12x12 segs!
      const waterGeo = new THREE.PlaneGeometry(size, size, 12, 12);
      waterGeo.rotateX(-Math.PI * 0.5);
      const waterMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x3a8ec4).convertSRGBToLinear(),
        emissive: new THREE.Color(0x0c2d48).convertSRGBToLinear(),
        emissiveIntensity: 0.25,
        roughness: 0.16,
        metalness: 0.22,
        transparent: true,
        opacity: 0.86,
      });
      this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
      this.waterMesh.position.y = this.waterLevel;
      this.waterMesh.receiveShadow = false;
      this.waterMesh.renderOrder = 1;
      this.terrainGroup.add(this.waterMesh);
    }

    /**
     * Build native BayTerrainField fractal mountains + lakes + 6-tier LOD wilderness forest!
     */
    buildTerrainAndWilderness(seedTownCenters, opts) {
      const o = opts || {};
      this.seed = o.seed != null ? Number(o.seed) : 1388;

      // 1. Generate or reuse native Gemini06 BayTerrainField(512, 3600) ('inland_hills')
      if (o.bayField) {
        this.bayField = o.bayField;
      } else if (global.BayTerrainField) {
        this.bayField = new global.BayTerrainField(512, this.worldSizeM);
        this.bayField.generate('inland_hills', this.seed, o.mtnRatio != null ? o.mtnRatio : 34);
      }

      // 2. Construct high-res 3D fractal terrain + natural lakes + 20km outer horizon
      this._buildFractalBasinTerrainMesh();

      // 3. Remove previous outer forest if rebuilding on seed change
      if (this.outerForest && this.outerForest.group) {
        this.root.remove(this.outerForest.group);
        this.outerForest = null;
      }

      // 4. Build Outer 4.4km Wilderness Mega-Forest (~4,400 trees) strictly avoiding lakes, steep peaks & central town core!
      const A = global.MedievalAssets;
      const rng = mulberry32(this.seed * 197 + 20261);
      const speciesPool = ['oak', 'spruce', 'pine', 'birch', 'maple'];
      const centers = seedTownCenters || [{ x: 0, z: 0, clearR: 460 }];
      const outerPlacements = [];

      // Ring 1 (440m..1050m): rich forested mountain foothills & meadow fringes surrounding the medieval basin!
      for (let i = 0; i < 2400; i++) {
        const ang = rng() * Math.PI * 2;
        const r = 420 + Math.pow(rng(), 0.85) * 720;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        let blocked = false;
        for (const c of centers) {
          if (Math.hypot(x - c.x, z - c.z) < (c.clearR || 440)) { blocked = true; break; }
        }
        if (blocked) continue;
        // Skip water and high barren mountain peaks (allow foothill trees up to y=32m!)
        const idx = this.bayField ? this.bayField._toIdx(x, z) : -1;
        if (idx >= 0 && this.bayField.waterMask[idx] >= 1) continue;
        const y = this.getHeight(x, z);
        if (y < this.waterLevel + 1.0 || y > 34.0) continue;
        const clump = Math.sin(x * 0.0085 + 0.6) * Math.cos(z * 0.0082 - 0.4) + Math.sin((x + z) * 0.005) * 0.5;
        if (clump < -0.22 && rng() < 0.72) continue;
        outerPlacements.push({
          x, z,
          species: speciesPool[Math.floor(rng() * speciesPool.length)],
          scale: 0.90 + rng() * 0.48,
          rotY: rng() * Math.PI * 2,
        });
      }

      // Ring 2 (1050m..2300m): sweeping regional timberlands for LOD3-LOD5 aerial views
      for (let i = 0; i < 2600; i++) {
        const ang = rng() * Math.PI * 2;
        const r = 1020 + Math.sqrt(rng()) * 1300;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        const idx = this.bayField ? this.bayField._toIdx(x, z) : -1;
        if (idx >= 0 && this.bayField.waterMask[idx] >= 1) continue;
        const y = this.getHeight(x, z);
        if (y < this.waterLevel + 1.2 || y > 40.0) continue;
        const clump = Math.sin(x * 0.0042) * Math.cos(z * 0.0046) + Math.cos((x - z) * 0.0028) * 0.45;
        if (clump < -0.18 && rng() < 0.7) continue;
        outerPlacements.push({
          x, z,
          species: speciesPool[Math.floor(rng() * speciesPool.length)],
          scale: 0.98 + rng() * 0.52,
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
          seedBase: 6100 + this.seed,
        });
        this.root.add(this.outerForest.group);
      }

      if (!this._protosInitialized) {
        this._initInteractiveTreePrototypes();
        this._initRoadMaterials();
        this._protosInitialized = true;
      }
    }

    _initInteractiveTreePrototypes() {
      const A = global.MedievalAssets;
      if (!A || !A.buildTreeInstancedData) return;

      const maxPerSpecies = this.maxPerSpecies;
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

      const stumpGeo = new THREE.CylinderGeometry(0.32, 0.48, 0.68, 7);
      stumpGeo.translate(0, 0.34, 0);
      const stumpMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x6e4b2c).convertSRGBToLinear(),
        roughness: 0.92,
      });
      this.stumpInst = new THREE.InstancedMesh(stumpGeo, stumpMat, 600);
      this.stumpInst.count = 0;
      this.stumpInst.frustumCulled = false;
      this.stumpInst.castShadow = true;
      this.stumpInst.receiveShadow = true;
      this.stumpInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.interactiveGroup.add(this.stumpInst);

      const logGeo = new THREE.CylinderGeometry(0.16, 0.17, 1.9, 6);
      logGeo.rotateZ(Math.PI * 0.5);
      logGeo.translate(0, 0.18, 0);
      const logMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x8d5b31).convertSRGBToLinear(),
        roughness: 0.88,
      });
      this.logDropInst = new THREE.InstancedMesh(logGeo, logMat, 360);
      this.logDropInst.count = 0;
      this.logDropInst.frustumCulled = false;
      this.logDropInst.castShadow = true;
      this.logDropInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.interactiveGroup.add(this.logDropInst);
    }

    /**
     * Spawn interactive harvestable woodland groves + dynamic basin forest belt (cleared as the town expands!)
     * + foothill granite stone quarries + meadow berry bushes anchored directly to the Latent Masterplan!
     */
    populateFactionNaturalResources(factionId, cx, cz, seed, masterplan) {
      const rng = mulberry32(seed || 1409);
      const speciesCount = Math.max(1, this.speciesProtos.length);

      const addTreeIfClear = (tx, tz, groveIdx, minSep) => {
        if (this.isBlockedTerrain(tx, tz, 4.0)) return false;
        const y = this.getHeight(tx, tz);
        if (y < this.waterLevel + 0.8 || y > 24.0) return false;
        if (masterplan && masterplan.isResourceBlocked && masterplan.isResourceBlocked(tx, tz, 6.0)) return false;
        const sep = minSep || 4.8;
        for (let k = Math.max(0, this.trees.length - 260); k < this.trees.length; k++) {
          if (Math.hypot(this.trees[k].x - tx, this.trees[k].z - tz) < sep) return false;
        }
        const spIdx = Math.floor(rng() * speciesCount);
        this.trees.push({
          id: `tree_${factionId}_${this.trees.length}`,
          factionId,
          groveIdx,
          x: tx,
          y,
          z: tz,
          speciesIdx: spIdx,
          baseScale: 0.85 + rng() * 0.44,
          rotY: rng() * Math.PI * 2,
          state: 'mature',
          fallT: 0,
          fallAng: rng() * Math.PI * 2,
          growth: 1.0,
          hasLogs: false,
          reservedBy: null,
        });
        return true;
      };

      // 1A. Primary interactive forestry groves anchored from masterplan (or fallback)
      const groveCenters = (masterplan && masterplan.forestryGroves && masterplan.forestryGroves.length)
        ? masterplan.forestryGroves.map((g) => ({ x: g.x, z: g.z, r: g.r || 36, count: 56 }))
        : [
            { x: cx + 52, z: cz - 54, r: 34, count: 60 },
            { x: cx - 58, z: cz - 48, r: 32, count: 48 },
            { x: cx + 78, z: cz + 40, r: 36, count: 42 },
          ];

      for (let gi = 0; gi < groveCenters.length; gi++) {
        const g = groveCenters[gi];
        for (let i = 0; i < g.count; i++) {
          const ang = rng() * Math.PI * 2;
          const rad = Math.sqrt(rng()) * g.r;
          addTreeIfClear(g.x + Math.cos(ang) * rad, g.z + Math.sin(ang) * rad, gi, 4.6);
        }
      }

      // 1B. Virgin Basin Forest (12m .. 440m) so at Day 0 there are ONLY trees across the valley,
      //     and trees get DYNAMICALLY CLEARED as roads and buildings expand outward!
      for (let i = 0; i < 1950; i++) {
        const ang = rng() * Math.PI * 2;
        const rad = 12 + Math.sqrt(rng()) * 430;
        const tx = cx + Math.cos(ang) * rad;
        const tz = cz + Math.sin(ang) * rad;
        const n = Math.sin(tx * 0.012 + 0.7) * Math.cos(tz * 0.011 - 0.3);
        if (n < -0.35 && rng() < 0.45) continue;
        addTreeIfClear(tx, tz, 99, 5.4);
      }

      // 2. Meadow Berry Groves — GPU InstancedMesh (2 DrawCalls total instead of 364!)
      const bushGreenMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x2f6b2e).convertSRGBToLinear(),
        roughness: 0.90,
      });
      const berryRedMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xd11f4e).convertSRGBToLinear(),
        roughness: 0.45,
      });

      const berrySpots = (masterplan && masterplan.berries && masterplan.berries.length)
        ? masterplan.berries
        : [{ x: cx - 54, z: cz + 18, r: 28 }];

      const bushPuffMats = [];
      const berryDotMats = [];
      const dummy = this._dummy;

      for (let bi = 0; bi < berrySpots.length; bi++) {
        const bc = berrySpots[bi];
        for (let b = 0; b < 14; b++) {
          const ang = (b / 14) * Math.PI * 2 + rng() * 0.4;
          const rad = 3.0 + rng() * 14.0;
          const bx = bc.x + Math.cos(ang) * rad;
          const bz = bc.z + Math.sin(ang) * rad;
          const by = this.getHeight(bx, bz);

          for (let p = 0; p < 2; p++) {
            const r = 0.85 + rng() * 0.35;
            dummy.position.set(bx + (p - 0.5) * 0.65, by + r * 0.62, bz + (rng() - 0.5) * 0.5);
            dummy.rotation.set(0, rng() * Math.PI * 2, 0);
            dummy.scale.set(r * 1.15, r * 0.82, r * 1.1);
            dummy.updateMatrix();
            bushPuffMats.push(dummy.matrix.clone());
          }
          for (let d = 0; d < 6; d++) {
            const da = rng() * Math.PI * 2;
            dummy.position.set(bx + Math.cos(da) * (0.55 + rng() * 0.4), by + 0.58 + rng() * 0.52, bz + Math.sin(da) * (0.45 + rng() * 0.4));
            dummy.rotation.set(0, 0, 0);
            dummy.scale.setScalar(1.0);
            dummy.updateMatrix();
            berryDotMats.push(dummy.matrix.clone());
          }

          this.berryBushes.push({
            id: `berry_${factionId}_${bi}_${b}`,
            factionId,
            x: bx, y: by, z: bz,
            berries: 12,
            maxBerries: 12,
            group: null,
            berryDots: null,
          });
        }
      }

      if (bushPuffMats.length > 0) {
        const puffInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.0, 1), bushGreenMat, bushPuffMats.length);
        for (let i = 0; i < bushPuffMats.length; i++) puffInst.setMatrixAt(i, bushPuffMats[i]);
        puffInst.instanceMatrix.needsUpdate = true;
        puffInst.castShadow = true;
        puffInst.receiveShadow = true;
        this.propsGroup.add(puffInst);
      }
      if (berryDotMats.length > 0) {
        const dotInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 5, 4), berryRedMat, berryDotMats.length);
        for (let i = 0; i < berryDotMats.length; i++) dotInst.setMatrixAt(i, berryDotMats[i]);
        dotInst.instanceMatrix.needsUpdate = true;
        this.propsGroup.add(dotInst);
      }

      // 3. Foothill Granite Stone Quarry Outcrops — GPU InstancedMesh (1 DrawCall total!)
      const rockMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x7c8187).convertSRGBToLinear(),
        roughness: 0.92,
        flatShading: true,
      });

      const quarrySpots = (masterplan && masterplan.quarries && masterplan.quarries.length)
        ? masterplan.quarries
        : [{ x: cx + 78, z: cz + 8, r: 34 }];

      const rockMats = [];
      for (let qi = 0; qi < quarrySpots.length; qi++) {
        const qc = quarrySpots[qi];
        for (let q = 0; q < 12; q++) {
          const ang = (q / 12) * Math.PI * 2 + rng() * 0.35;
          const rad = 3.0 + rng() * 14.5;
          const qx = qc.x + Math.cos(ang) * rad;
          const qz = qc.z + Math.sin(ang) * rad;
          const qy = this.getHeight(qx, qz);
          const sz = 1.4 + rng() * 2.0;
          dummy.position.set(qx, qy + sz * 0.36, qz);
          dummy.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
          dummy.scale.set(sz * (1.25 + rng() * 0.4), sz * (0.72 + rng() * 0.3), sz * (1.0 + rng() * 0.38));
          dummy.updateMatrix();
          rockMats.push(dummy.matrix.clone());

          this.quarryNodes.push({
            id: `quarry_${factionId}_${qi}_${q}`,
            factionId,
            x: qx, y: qy, z: qz,
            group: null,
          });
        }
      }
      if (rockMats.length > 0) {
        const rockInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.0, 0), rockMat, rockMats.length);
        for (let i = 0; i < rockMats.length; i++) rockInst.setMatrixAt(i, rockMats[i]);
        rockInst.instanceMatrix.needsUpdate = true;
        rockInst.castShadow = true;
        rockInst.receiveShadow = true;
        this.propsGroup.add(rockInst);
      }

      this._dirtyTrees = true;
      return {
        forestryCenter: { x: groveCenters[0].x, z: groveCenters[0].z, r: groveCenters[0].r + 12 },
        berryCenter: { x: berrySpots[0].x, z: berrySpots[0].z },
        quarryCenter: { x: quarrySpots[0].x, z: quarrySpots[0].z },
        quarries: quarrySpots,
        berries: berrySpots,
        forestryGroves: groveCenters,
      };
    }

    /** Dynamically clear trees underneath newly built houses/roads (urban deforestation!) */
    clearTreesNear(x, z, radius) {
      let cleared = 0;
      const r2 = radius * radius;
      for (let i = 0; i < this.trees.length; i++) {
        const tr = this.trees[i];
        if (tr.state === 'cleared') continue;
        if ((tr.x - x) ** 2 + (tr.z - z) ** 2 < r2) {
          tr.state = 'cleared';
          tr.reservedBy = null;
          tr.hasLogs = false;
          cleared++;
        }
      }
      if (cleared > 0) {
        this.telemetry.urbanClearedTrees += cleared;
        this._dirtyTrees = true;
      }
      return cleared;
    }

    findNearestMatureTree(factionId, x, z, maxDist) {
      let best = null;
      let bestD = maxDist || 280;
      for (let i = 0; i < this.trees.length; i++) {
        const tr = this.trees[i];
        if (tr.factionId !== factionId || tr.state !== 'mature' || tr.reservedBy) continue;
        const d = Math.hypot(tr.x - x, tr.z - z);
        if (d < bestD) { bestD = d; best = tr; }
      }
      return best;
    }

    findNearestStumpForForester(factionId, x, z, maxDist) {
      let best = null;
      let bestD = maxDist || 220;
      for (let i = 0; i < this.trees.length; i++) {
        const tr = this.trees[i];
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
      if (this.isBlockedTerrain(treeOrPos.x, treeOrPos.z, 4.0)) return null;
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
          tr.growth = Math.min(1.0, tr.growth + simDt * 0.018);
          if (tr.growth >= 1.0) tr.state = 'mature';
          changed = true;
        }
      }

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
        latentMajor: new THREE.LineBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.72 }),
        latentArterial: new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.62 }),
        latentMinor: new THREE.LineBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.42 }),
        rebakeRing: new THREE.LineBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.90 }),
      };
    }

    _createTerrainRibbonMesh(ax, az, bx, bz, hw, yLift, mat) {
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.25) return null;
      const segs = Math.max(2, Math.ceil(len / 3.0));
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
     * Rebuild optional 3D Latent Masterplan overlay (shows unbuilt latent streets + player rebake rings on terrain)
     */
    rebuildLatentOverlay(faction) {
      while (this.latentOverlayGroup.children.length > 0) {
        const c = this.latentOverlayGroup.children[0];
        this.latentOverlayGroup.remove(c);
        if (c.geometry) c.geometry.dispose();
      }
      if (!faction || !faction.masterplan || !this._roadUiMats) return;

      const mp = faction.masterplan;
      const buckets = { major: [], arterial: [], minor: [] };

      for (let i = 0; i < mp.roads.length; i++) {
        const r = mp.roads[i];
        const arr = buckets[r.tier] || buckets.minor;
        const steps = Math.max(1, Math.ceil((r.len || 10) / 8));
        for (let s = 0; s < steps; s++) {
          const t0 = s / steps;
          const t1 = (s + 1) / steps;
          const x0 = r.ax + (r.bx - r.ax) * t0;
          const z0 = r.az + (r.bz - r.az) * t0;
          const x1 = r.ax + (r.bx - r.ax) * t1;
          const z1 = r.az + (r.bz - r.az) * t1;
          arr.push(x0, this.getHeight(x0, z0) + 0.55, z0);
          arr.push(x1, this.getHeight(x1, z1) + 0.55, z1);
        }
      }

      const addLines = (pts, mat) => {
        if (!pts.length) return;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        const ls = new THREE.LineSegments(g, mat);
        ls.renderOrder = 6;
        this.latentOverlayGroup.add(ls);
      };
      addLines(buckets.major, this._roadUiMats.latentMajor);
      addLines(buckets.arterial, this._roadUiMats.latentArterial);
      addLines(buckets.minor, this._roadUiMats.latentMinor);

      // Player local-rebake rings on terrain
      const pbs = mp.playerBuildings || [];
      for (let i = 0; i < pbs.length; i++) {
        const pb = pbs[i];
        const r = pb.rebakeRadius || 165;
        const segs = 72;
        const rPts = [];
        for (let k = 0; k < segs; k++) {
          const a0 = (k / segs) * Math.PI * 2;
          const a1 = ((k + 1) / segs) * Math.PI * 2;
          if (k % 2 === 1) continue; // dashed circle
          const x0 = pb.cx + Math.cos(a0) * r, z0 = pb.cz + Math.sin(a0) * r;
          const x1 = pb.cx + Math.cos(a1) * r, z1 = pb.cz + Math.sin(a1) * r;
          rPts.push(x0, this.getHeight(x0, z0) + 0.9, z0, x1, this.getHeight(x1, z1) + 0.9, z1);
        }
        addLines(rPts, this._roadUiMats.rebakeRing);
      }

      this.latentOverlayGroup.visible = this.showLatentOverlay;
    }

    setLatentOverlayVisible(flag) {
      this.showLatentOverlay = !!flag;
      this.latentOverlayGroup.visible = this.showLatentOverlay;
    }

    /**
     * Rebuild organic 3-tier medieval road network:
     *  - major (7.6m wide cobblestone)
     *  - arterial (4.4m narrow cobblestone)
     *  - minor (2.1m compacted dirt lane — NEVER stone-paved!)
     * Renders all cleared/paved roads in 1 DrawCall via road_network_builder.js!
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

        const builtEdges = f.roadEdges.filter((e) => e.roadState === 'dirt' || e.roadState === 'flagstone');
        if (builtEdges.length > 0) {
          // Only include nodes referenced by builtEdges so createRoadNetwork stays ultra-fast even at 1,200+ edges!
          const usedNodeSet = new Set();
          for (let i = 0; i < builtEdges.length; i++) {
            usedNodeSet.add(builtEdges[i].a);
            usedNodeSet.add(builtEdges[i].b);
          }
          const nodesArr = [];
          usedNodeSet.forEach((ni) => {
            const n = f.roadNodes[ni];
            if (n) nodesArr.push({ id: `n_${ni}`, x: n.x, z: n.z });
          });

          const graph = {
            nodes: nodesArr,
            edges: builtEdges.map((e) => {
              // STRICT 3-TIER SURFACE ENFORCEMENT: minor lanes NEVER get flagstone!
              const isStone = e.tier !== 'minor' && e.roadState === 'flagstone';
              const w = e.width || (e.tier === 'major' ? 7.6 : (e.tier === 'arterial' ? 4.4 : 2.1));
              return {
                a: `n_${e.a}`,
                b: `n_${e.b}`,
                width: w,
                type: isStone ? 'flagstone' : 'dirt',
              };
            }),
          };

          const denseMode = builtEdges.length > 220;
          const netGroup = A.createRoadNetwork(this.mats, graph, {
            yOffset: 0.16,
            detail: denseMode ? 'medium' : 'high',
            scatterTransitionStones: !denseMode,
            scatterEdgeGrassTufts: false,
            seed: 1609 + fi * 97,
          });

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
              if (obj.material && !obj.material.userData._tonedDown) {
                obj.material.userData._tonedDown = true;
                const darkenCanvasTex = (tex, multR, multG, multB) => {
                  if (!tex || !tex.image || !tex.image.getContext) return;
                  const c = tex.image;
                  const ctx = c.getContext('2d');
                  if (!ctx) return;
                  const imgD = ctx.getImageData(0, 0, c.width, c.height);
                  const d = imgD.data;
                  for (let k = 0; k < d.length; k += 4) {
                    d[k]     = Math.min(255, Math.round(d[k] * multR));
                    d[k + 1] = Math.min(255, Math.round(d[k + 1] * multG));
                    d[k + 2] = Math.min(255, Math.round(d[k + 2] * multB));
                  }
                  ctx.putImageData(imgD, 0, 0);
                  tex.needsUpdate = true;
                };
                // Weathered warm grey-stone for major/arterial flagstones, warm earthy brown for minor dirt lanes
                darkenCanvasTex(obj.material.map, 0.72, 0.70, 0.65);
                if (obj.material.userData && obj.material.userData.uDirtMap && obj.material.userData.uDirtMap.value) {
                  darkenCanvasTex(obj.material.userData.uDirtMap.value, 0.78, 0.70, 0.58);
                }
              }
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

        // Render 3D roadwork visuals using GPU InstancedMeshes (3 DrawCalls total instead of 300+!)
        const stakeMatrices = [];
        const weedMatrices = [];
        const slabMatrices = [];
        const dummy = this._dummy;
        let activeVisuals = 0;

        for (const e of f.roadEdges) {
          const isClearing = e.roadState === 'clearing_blueprint' || e.roadState === 'clearing';
          const isPaving = e.paveState === 'pave_blueprint' || e.paveState === 'paving';
          if (!isClearing && !isPaving) continue;
          if (++activeVisuals > 14) break;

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

          if (isClearing) {
            const prog = clamp(e.clearProgress || 0, 0, 1);
            const pxMid = a.x + (b.x - a.x) * prog;
            const pzMid = a.z + (b.z - a.z) * prog;
            if (prog > 0.04) {
              const clearedStrip = this._createTerrainRibbonMesh(a.x, a.z, pxMid, pzMid, hw * 0.88, 0.16, uiMats.clearedFreshDirt);
              if (clearedStrip) this.roadGroup.add(clearedStrip);
            }
            if (prog < 0.98) {
              const guideStrip = this._createTerrainRibbonMesh(pxMid, pzMid, b.x, b.z, hw * 0.90, 0.18, uiMats.clearGuide);
              if (guideStrip) this.roadGroup.add(guideStrip);
            }
            const steps = Math.max(2, Math.min(6, Math.floor(len / 5.0)));
            for (let s = 0; s <= steps; s++) {
              const t = s / steps;
              const px = a.x + (b.x - a.x) * t;
              const pz = a.z + (b.z - a.z) * t;
              if (s % 2 === 0 || s === steps) {
                for (const side of [-1, 1]) {
                  const sx = px + nx * side * (hw + 0.18);
                  const sz = pz + nz * side * (hw + 0.18);
                  dummy.position.set(sx, this.getHeight(sx, sz) + 0.44, sz);
                  dummy.rotation.set(0, 0, 0);
                  dummy.scale.setScalar(1.0);
                  dummy.updateMatrix();
                  stakeMatrices.push(dummy.matrix.clone());
                }
              }
              if (t >= prog) {
                const wx = px + nx * (((s % 2) ? 0.25 : -0.25) * hw);
                const wz = pz + nz * (((s % 2) ? 0.25 : -0.25) * hw);
                const h = 0.56 + (s & 3) * 0.10;
                dummy.position.set(wx, this.getHeight(wx, wz) + h * 0.48, wz);
                dummy.rotation.set(0, s * 1.1, 0);
                dummy.scale.set(1.0, h / 0.65, 1.0);
                dummy.updateMatrix();
                weedMatrices.push(dummy.matrix.clone());
              }
            }
          }

          if (isPaving) {
            const prog = clamp(e.paveProgress || 0, 0, 1);
            const pxMid = a.x + (b.x - a.x) * prog;
            const pzMid = a.z + (b.z - a.z) * prog;
            const overlayStrip = this._createTerrainRibbonMesh(
              e.paveState === 'paving' ? pxMid : a.x,
              e.paveState === 'paving' ? pzMid : a.z,
              b.x, b.z,
              hw * 0.96,
              0.22,
              e.paveState === 'paving' ? uiMats.paveActive : uiMats.paveBp
            );
            if (overlayStrip) this.roadGroup.add(overlayStrip);

            const delivered = e.paveFlagstoneDelivered || 0;
            const pileX = mx + nx * (hw + 0.95);
            const pileZ = mz + nz * (hw + 0.95);
            const pileY = this.getHeight(pileX, pileZ);
            for (let k = 0; k < Math.min(6, delivered); k++) {
              const col = k % 2;
              const layer = Math.floor(k / 2);
              dummy.position.set(pileX + nx * col * 0.98, pileY + 0.10 + layer * 0.19, pileZ + nz * col * 0.98);
              dummy.rotation.set(0, yaw + (k % 2 ? 0.08 : -0.06), 0);
              dummy.scale.setScalar(1.0);
              dummy.updateMatrix();
              slabMatrices.push(dummy.matrix.clone());
            }
          }
        }

        if (stakeMatrices.length > 0) {
          const stInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.065, 0.92, 5), uiMats.stake, stakeMatrices.length);
          for (let i = 0; i < stakeMatrices.length; i++) stInst.setMatrixAt(i, stakeMatrices[i]);
          stInst.instanceMatrix.needsUpdate = true;
          this.roadGroup.add(stInst);
        }
        if (weedMatrices.length > 0) {
          const wdInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.36, 0.65, 5), uiMats.weed, weedMatrices.length);
          for (let i = 0; i < weedMatrices.length; i++) wdInst.setMatrixAt(i, weedMatrices[i]);
          wdInst.instanceMatrix.needsUpdate = true;
          this.roadGroup.add(wdInst);
        }
        if (slabMatrices.length > 0) {
          const slInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.95, 0.18, 0.72), uiMats.slabPile, slabMatrices.length);
          for (let i = 0; i < slabMatrices.length; i++) slInst.setMatrixAt(i, slabMatrices[i]);
          slInst.instanceMatrix.needsUpdate = true;
          this.roadGroup.add(slInst);
        }
      }
    }

    update(timeSec, focusTarget, camera) {
      const A = global.MedievalAssets;
      const camPos = camera.position;
      const camDir = new THREE.Vector3();
      camera.getWorldDirection(camDir);

      // Gentle animated lake water shimmer
      if (this.waterMesh) {
        this.waterMesh.position.y = this.waterLevel + Math.sin(timeSec * 1.1) * 0.04;
      }

      // Update outer 6-tier wilderness forest LODs
      if (A && A.updateMegaGrassWind) {
        A.updateMegaGrassWind(timeSec, focusTarget, camPos, camDir, camera, false);
      }

      // Update interactive + basin 6-tier LOD0-LOD5 forest
      const moved = camPos.distanceTo(this._lastLodCam);
      if (this._dirtyTrees || moved > 2.2) {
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
          if (stumpCnt < 600) {
            dummy.position.set(tr.x, tr.y - 0.05, tr.z);
            dummy.rotation.set(0, tr.rotY, 0);
            dummy.scale.setScalar(tr.baseScale);
            dummy.updateMatrix();
            this.stumpInst.setMatrixAt(stumpCnt++, dummy.matrix);
          }
          if (tr.hasLogs && logCnt < 360) {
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
        if (slot >= this.maxPerSpecies) continue;
        spCounts[tr.speciesIdx][lod]++;

        const sc = tr.baseScale * (tr.state === 'sapling' ? tr.growth : 1.0);
        dummy.position.set(tr.x, tr.y - 0.06, tr.z);
        if (tr.state === 'felling') {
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
