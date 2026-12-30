// js/wargame_view_3d.js
// [PURE VIEW LAYER — Paradox × Mount & Blade 3-Tier Seamless Zoom 3D WebGL Renderer]
//   - Native 3D BayTerrainField fractal mountains & lakes + 9 moderate-scale Sculta GLB city-states (100% doors -> roads!)
//   - Dual-layer dynamic territory visuals: Smooth Chaikin political wash + Thick National Borders (国界) + Dashed City Borders (城邦界) + Pulsing Frontline (战线)
//   - Seamless 3-Tier Paradox Zoom Crossfade:
//       * Strategic Far (AGL >= 620m): Grand Nation Nameplates + City Shields + Clustered Wargame Orbs (兵推球) + Curved March/Flank/Raid Arrows
//       * Tactical Mid (140..760m):    1-DrawCall Custom GLSL 1-Soldier = 1-Point Living Tide (30,000+ soldiers, distinct Inf/Arc/Cav shapes!) + Arrow Volleys
//       * Street Close-Up (AGL < 190m): Frustum-culled 3D Voxel Medieval Infantry / Longbowmen / Mounted Knights (3 DrawCalls!) + 3D Supply Wagons (ent_trade_wagon.glb)
(function (global) {
  'use strict';

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function linColor(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  class WargameView3D {
    constructor(scene, world, sim, swarm, labelsContainer, mats) {
      this.scene = scene;
      this.world = world;
      this.sim = sim;
      this.swarm = swarm;
      this.schema = world.schema;
      this.terrain = world.terrain;
      this.labelsContainer = labelsContainer;
      this.mats = mats;

      this.root = new THREE.Group();
      this.root.name = 'MedievalMultiCityWargame_Root';
      this.scene.add(this.root);

      this.terrainGroup = new THREE.Group();
      this.roadsGroup = new THREE.Group();
      this.buildingsGroup = new THREE.Group();
      this.forestGroup = new THREE.Group();
      this.territoryGroup = new THREE.Group();
      this.arrowsOrdersGroup = new THREE.Group();
      this.soldiersGroup = new THREE.Group();
      this.convoysGroup = new THREE.Group();

      this.root.add(
        this.terrainGroup,
        this.roadsGroup,
        this.buildingsGroup,
        this.forestGroup,
        this.territoryGroup,
        this.arrowsOrdersGroup,
        this.soldiersGroup,
        this.convoysGroup
      );

      // Layer visibility toggles
      this.showNationBorders = true;
      this.showCityBorders = true;
      this.showSupplyRoutes = true;
      this.showFrontlines = true;
      this.showDoorArrows = false;
      this.selectedArmyId = -1;
      this.selectedCityId = -1;

      this.terrainMesh = null;
      this.waterMesh = null;
      this.territoryOverlayMesh = null;
      this.territoryTex = null;
      this.territoryCanvas = null;
      this.territoryCtx = null;
      this._lastTerritoryVer = -1;

      // Building GLB catalog & shared GPU InstancedMesh pools across all 9 city-states
      this.catalog = null;
      this.bldgPools = new Map();
      this.plinthInst = null;
      this.doorArrowInst = null;
      this.wagonInst = null;
      this.convoyTrailLine = null;
      this.convoyTrailPos = null;

      // Tier 2: 1-DrawCall Custom Shader 1-Soldier=1-Point Tide (36,000 capacity!)
      this.dotPoints = null;
      this.dotPosArr = null;
      this.dotColArr = null;
      this.dotTypeArr = null;
      this.dotMat = null;

      // Flying Arrow Volleys (1-DrawCall LineSegments!)
      this.volleyLine = null;
      this.volleyPosArr = null;
      this.volleyColArr = null;

      // Tier 3: Frustum-Culled Close-Up 3D Medieval Soldiers (3 DrawCalls: Inf / Arc / Cav!)
      this.soldier3dInf = null;
      this.soldier3dArc = null;
      this.soldier3dCav = null;
      this.max3dInf = 1000;
      this.max3dArc = 600;
      this.max3dCav = 600;

      // Tier 1: Strategic 3D Army Discs & March Arrows
      this.orbBaseDiscInst = null;
      this.orderArrowMeshes = [];

      // DOM Labels Cache (Nation Nameplates, City Banners, Strategic Wargame Orbs, Convoy Badges)
      this._nationDom = [];
      this._cityDom = [];
      this._orbDomPool = [];
      this._convoyDomPool = [];
      this.onSelectArmy = null;
      this.onSelectCity = null;

      // Scratch objects (zero GC in render loop!)
      this._frustum = new THREE.Frustum();
      this._projScreen = new THREE.Matrix4();
      this._dummy = new THREE.Object3D();
      this._tmpVec = new THREE.Vector3();
      this._tmpCol = new THREE.Color();
      this._tmpSphere = new THREE.Sphere(new THREE.Vector3(), 6.0);
      this._lastBldgLodCam = new THREE.Vector3(1e9, 1e9, 1e9);

      this.telemetry = {
        zoomTier: 'strategic',
        zoomLabel: '🌍 战略远景（兵推球 + 国界版图）',
        agl: 900,
        renderedDots: 0,
        rendered3dSoldiers: 0,
        visibleOrbs: 0,
        visibleBuildings: 0,
        bldgLodCounts: [0, 0, 0],
      };

      // Shared building materials (bright medieval palette, matching V2.1)
      this.matBldgSolid = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.05,
        side: THREE.DoubleSide,
      });
      this.matBldgAccent = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.56,
        metalness: 0.14,
        side: THREE.DoubleSide,
      });
      this.matPlinth = new THREE.MeshStandardMaterial({
        color: linColor(0x8e8a7f),
        roughness: 0.92,
      });
    }

    async init(onProgress) {
      if (onProgress) onProgress(10, '构建 3D 原生分形山脉、自然湖泊与 20km 远山裙边...');
      this._buildTerrainAndWater();

      // Pre-bake 256x256 Float32Array heightLUT for sub-millisecond 30,000-dot GPU uploads!
      this._hLutDim = 256;
      this._hLutInv = this._hLutDim / this.terrain.worldSizeM;
      this._hLut = new Float32Array(this._hLutDim * this._hLutDim);
      const hCell = this.terrain.worldSizeM / this._hLutDim;
      for (let gz = 0; gz < this._hLutDim; gz++) {
        const wz = -this.terrain.halfM + (gz + 0.5) * hCell;
        for (let gx = 0; gx < this._hLutDim; gx++) {
          const wx = -this.terrain.halfM + (gx + 0.5) * hCell;
          this._hLut[gz * this._hLutDim + gx] = this.terrain.sampleHeight(wx, wz);
        }
      }

      if (onProgress) onProgress(22, '铺设 15 条跨城大道与 9 座中世纪城邦三级路网...');
      this._buildAllRoads();

      if (onProgress) onProgress(34, '加载 Sculta 中世纪 27 类建筑 LOD0–LOD2 与运粮马车 GLB...');
      await this._loadScultaAssets((done, total, id) => {
        if (onProgress) {
          const pct = 34 + Math.round((done / Math.max(1, total)) * 42);
          onProgress(pct, `加载中世纪 3D 资产 (${done}/${total}): ${id}`);
        }
      });

      if (onProgress) onProgress(80, '实例化 9 座城邦建筑、盆地原始林区与 3D 单兵模型...');
      this._buildBuildingPools();
      this._buildInitialForest();
      this._buildSoldierLayers();
      this._buildTerritoryOverlayMesh();
      this._initDomLabelPools();
      this._syncTerritoryVisuals();
      this._updateBuildingsLod(new THREE.Vector3(0, 900, 900), true);

      if (onProgress) onProgress(100, '三国多城邦 1人1点 兵推战场就绪！');
    }

    // ==================== 1. FRACTAL TERRAIN, LAKES & HORIZON SKIRT ====================
    _buildTerrainAndWater() {
      const size = this.terrain.worldSizeM;
      const segs = 144;
      const geo = new THREE.PlaneGeometry(size, size, segs, segs);
      geo.rotateX(-Math.PI * 0.5);

      const pos = geo.attributes.position;
      const count = pos.count;
      for (let i = 0; i < count; i++) {
        pos.setY(i, this.terrain.sampleHeight(pos.getX(i), pos.getZ(i)));
      }
      geo.computeVertexNormals();

      const norm = geo.attributes.normal;
      const cols = new Float32Array(count * 3);
      const cDeepWater = linColor(0x365b63);
      const cShore     = linColor(0xcab892);
      const cMeadowA   = linColor(0x84a852);
      const cMeadowB   = linColor(0x709641);
      const cMeadowDry = linColor(0x9aae5b);
      const cFoothill  = linColor(0x6d7f46);
      const cRock      = linColor(0x666a6f);
      const cHighRock  = linColor(0x8f949a);
      const cSnow      = linColor(0xdbe1e6);
      const tmp = new THREE.Color();
      const bf = this.terrain.bayField;

      for (let i = 0; i < count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const ny = norm.getY(i);
        const idx = bf._toIdx(x, z);
        const isWater = idx >= 0 && bf.waterMask[idx] >= 1;
        const nPatch = Math.sin(x * 0.008) * Math.cos(z * 0.0085) * 0.5 + 0.5;

        if (isWater || y < this.terrain.waterLevel + 0.1) {
          tmp.copy(cDeepWater).lerp(cShore, smoothstep(-4.0, -0.4, y));
        } else if (y < 1.2) {
          tmp.copy(cShore).lerp(cMeadowA, smoothstep(0.0, 1.2, y));
        } else if (y < 14.0) {
          tmp.copy(cMeadowB).lerp(cMeadowA, nPatch);
          if (nPatch > 0.72) tmp.lerp(cMeadowDry, (nPatch - 0.72) * 1.4);
          if (ny < 0.88) tmp.lerp(cRock, smoothstep(0.88, 0.72, ny));
        } else if (y < 42.0) {
          tmp.copy(cFoothill).lerp(cRock, smoothstep(14.0, 34.0, y));
          if (ny < 0.84) tmp.lerp(cRock, smoothstep(0.84, 0.68, ny));
        } else {
          tmp.copy(cRock).lerp(cHighRock, smoothstep(42.0, 72.0, y));
          if (y > 68.0) tmp.lerp(cSnow, smoothstep(68.0, 96.0, y) * clamp(ny, 0.4, 1.0));
        }
        cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

      const grassTex = (global.MedievalAssets && global.MedievalAssets.createNoisyGrassTexture)
        ? global.MedievalAssets.createNoisyGrassTexture({ size: 512, repeat: 150, seed: 202612, withBlades: false })
        : null;

      this.terrainMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: grassTex,
        roughness: 0.94,
        metalness: 0.0,
      }));
      this.terrainMesh.receiveShadow = true;
      this.terrainMesh.castShadow = false;
      this.terrainGroup.add(this.terrainMesh);

      // Outer 11km distant backdrop hills skirt
      const outerGeo = new THREE.PlaneGeometry(11000, 11000, 40, 40);
      outerGeo.rotateX(-Math.PI * 0.5);
      const oPos = outerGeo.attributes.position;
      for (let i = 0; i < oPos.count; i++) {
        const x = oPos.getX(i), z = oPos.getZ(i);
        const edge = Math.max(Math.abs(x), Math.abs(z));
        if (edge < 1760) {
          oPos.setY(i, -18.0);
        } else {
          const t = smoothstep(1760, 2600, edge);
          const h = 14 + Math.sin(x * 0.0007) * Math.cos(z * 0.0007) * 32 + Math.abs(Math.sin((x + z) * 0.0005)) * 28;
          oPos.setY(i, -12 * (1 - t) + h * t);
        }
      }
      outerGeo.computeVertexNormals();
      const outerMesh = new THREE.Mesh(outerGeo, new THREE.MeshStandardMaterial({
        color: linColor(0x6d874e),
        roughness: 0.96,
      }));
      this.terrainGroup.add(outerMesh);

      // Natural shimmering lake water sheet at y = -1.2m
      const waterGeo = new THREE.PlaneGeometry(size - 20, size - 20, 12, 12);
      waterGeo.rotateX(-Math.PI * 0.5);
      this.waterMesh = new THREE.Mesh(waterGeo, new THREE.MeshStandardMaterial({
        color: linColor(0x2d7496),
        roughness: 0.24,
        metalness: 0.14,
        transparent: true,
        opacity: 0.88,
      }));
      this.waterMesh.position.y = this.terrain.waterLevel;
      this.waterMesh.renderOrder = 1;
      this.terrainGroup.add(this.waterMesh);
    }

    // ==================== 2. INTERCITY HIGHWAYS + 9 CITY-STATE URBAN ROADS ====================
    _buildAllRoads() {
      const A = global.MedievalAssets;
      if (!A || !A.createRoadNetwork) return;

      // Merge all welded urban roads + intercity highway segments into a clean road network graph
      const nodes = [];
      const edges = [];
      const nodeMap = new Map();
      const getNode = (x, z) => {
        const k = `${Math.round(x * 0.5)},${Math.round(z * 0.5)}`;
        let id = nodeMap.get(k);
        if (id != null) return id;
        id = `rn_${nodes.length}`;
        nodes.push({ id, x, z });
        nodeMap.set(k, id);
        return id;
      };

      const allSegs = [...this.world.allUrbanRoads, ...this.world.highwaySegments];
      const edgeSeen = new Set();
      for (let i = 0; i < allSegs.length; i++) {
        const r = allSegs[i];
        const a = getNode(r.ax, r.az);
        const b = getNode(r.bx, r.bz);
        if (a === b) continue;
        const ek = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (edgeSeen.has(ek)) continue;
        edgeSeen.add(ek);
        edges.push({
          a,
          b,
          width: r.fullW || (r.tier === 'major' ? 7.2 : (r.tier === 'arterial' ? 4.4 : 2.1)),
          type: r.isStonePaved ? 'flagstone' : 'dirt',
        });
      }

      const netGroup = A.createRoadNetwork(this.mats, { nodes, edges }, {
        yOffset: 0.18,
        detail: 'low',
        scatterTransitionStones: false,
        scatterEdgeGrassTufts: false,
        seed: 7077,
      });

      // Drape road vertices cleanly onto real 3D fractal terrain height
      netGroup.traverse((obj) => {
        if (obj.isMesh && obj.geometry && obj.geometry.attributes.position) {
          const p = obj.geometry.attributes.position;
          for (let i = 0; i < p.count; i++) {
            const wx = p.getX(i) + obj.position.x;
            const wz = p.getZ(i) + obj.position.z;
            p.setY(i, p.getY(i) + this.terrain.sampleHeight(wx, wz));
          }
          p.needsUpdate = true;
          obj.geometry.computeBoundingSphere();
          obj.receiveShadow = true;
          obj.castShadow = false;
        }
      });
      this.roadsGroup.add(netGroup);
    }

    // ==================== 3. SCULTA MEDIEVAL GLB ASSETS & SHARED BUILDING POOLS ====================
    async _loadScultaAssets(onProgress) {
      const usedTypes = new Set();
      for (let i = 0; i < this.world.allBuildings.length; i++) {
        usedTypes.add(this.world.allBuildings[i].typeId);
      }
      usedTypes.add('ent_trade_wagon');

      const entries = [];
      usedTypes.forEach((id) => {
        entries.push({
          id,
          files: {
            lod0: `models/lod0/${id}.glb`,
            lod1: `models/lod1/${id}.glb`,
            lod2: `models/lod2/${id}.glb`,
          },
        });
      });

      this.catalog = await global.City3D.ScultaGlbLoader.loadScultaCatalog(
        this.schema.ASSET_BASE_URL,
        entries,
        onProgress
      );
    }

    _buildBuildingPools() {
      const countsByType = new Map();
      for (let i = 0; i < this.world.allBuildings.length; i++) {
        const t = this.world.allBuildings[i].typeId;
        countsByType.set(t, (countsByType.get(t) || 0) + 1);
      }

      countsByType.forEach((cnt, id) => {
        const asset = this.catalog && this.catalog[id];
        if (!asset) return;
        const cap = Math.max(8, cnt + 4);
        const lodMeshes = [];
        for (let l = 0; l < 3; l++) {
          const tier = asset.lods[l] || asset.lods[0];
          const solidInst = tier.solid ? new THREE.InstancedMesh(tier.solid, this.matBldgSolid, cap) : null;
          if (solidInst) {
            solidInst.count = 0;
            solidInst.frustumCulled = false;
            solidInst.castShadow = l === 0; // only close-up LOD0 casts shadows -> massive FPS win!
            solidInst.receiveShadow = l <= 1;
            this.buildingsGroup.add(solidInst);
          }
          const accentInst = tier.accent ? new THREE.InstancedMesh(tier.accent, this.matBldgAccent, cap) : null;
          if (accentInst) {
            accentInst.count = 0;
            accentInst.frustumCulled = false;
            accentInst.castShadow = false;
            accentInst.receiveShadow = l <= 1;
            this.buildingsGroup.add(accentInst);
          }
          lodMeshes.push({ solidInst, accentInst });
        }
        this.bldgPools.set(id, { lodMeshes, asset });
      });

      // Shared terrain-grounding plinths (1 DrawCall for all ~860 buildings!)
      const totalB = Math.max(16, this.world.allBuildings.length);
      const plinthGeo = new THREE.BoxGeometry(1, 2.6, 1);
      plinthGeo.translate(0, -1.25, 0);
      this.plinthInst = new THREE.InstancedMesh(plinthGeo, this.matPlinth, totalB);
      this.plinthInst.frustumCulled = false;
      this.plinthInst.receiveShadow = true;

      // 1-DrawCall Green 3D Door Verification Arrows (proving 100% +Z doors face roads!)
      const sh = new THREE.Shape();
      sh.moveTo(-0.35, 0); sh.lineTo(0.35, 0); sh.lineTo(0.35, 1.4);
      sh.lineTo(0.9, 1.4); sh.lineTo(0, 2.75); sh.lineTo(-0.9, 1.4); sh.lineTo(-0.35, 1.4); sh.closePath();
      const arrowGeo = new THREE.ShapeGeometry(sh);
      arrowGeo.rotateX(Math.PI * 0.5);
      arrowGeo.translate(0, 0.45, 0);
      this.doorArrowInst = new THREE.InstancedMesh(
        arrowGeo,
        new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }),
        totalB
      );
      this.doorArrowInst.visible = false;
      this.doorArrowInst.frustumCulled = false;

      const d = this._dummy;
      for (let i = 0; i < this.world.allBuildings.length; i++) {
        const b = this.world.allBuildings[i];
        d.position.set(b.cx, b.y, b.cz);
        d.rotation.set(0, b.rot, 0);
        d.scale.set(b.w * 0.92, 1.0, b.d * 0.92);
        d.updateMatrix();
        this.plinthInst.setMatrixAt(i, d.matrix);

        const fx = b.cx + Math.sin(b.rot) * (b.d * 0.5 + 0.4);
        const fz = b.cz + Math.cos(b.rot) * (b.d * 0.5 + 0.4);
        d.position.set(fx, this.terrain.sampleHeight(fx, fz) + 0.2, fz);
        d.rotation.set(0, b.rot, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        this.doorArrowInst.setMatrixAt(i, d.matrix);
      }
      this.plinthInst.count = this.world.allBuildings.length;
      this.plinthInst.instanceMatrix.needsUpdate = true;
      this.doorArrowInst.count = this.world.allBuildings.length;
      this.doorArrowInst.instanceMatrix.needsUpdate = true;
      this.buildingsGroup.add(this.plinthInst, this.doorArrowInst);

      // 3D Supply Convoy Wagon InstancedMesh (ent_trade_wagon.glb LOD1!)
      const wagAsset = this.catalog && this.catalog.ent_trade_wagon;
      const wagGeo = wagAsset && ((wagAsset.lods[1] && wagAsset.lods[1].solid) || wagAsset.lods[0].solid);
      if (wagGeo) {
        this.wagonInst = new THREE.InstancedMesh(wagGeo, this.matBldgSolid, 64);
      } else {
        this.wagonInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, 2.2, 5.4), this.matBldgAccent, 64);
      }
      this.wagonInst.count = 0;
      this.wagonInst.frustumCulled = false;
      this.wagonInst.castShadow = false;
      this.convoysGroup.add(this.wagonInst);

      // Supply Route Dashed Line Trail
      const maxTrailVerts = 1200;
      this.convoyTrailPos = new Float32Array(maxTrailVerts * 3);
      const trailGeo = new THREE.BufferGeometry();
      trailGeo.setAttribute('position', new THREE.BufferAttribute(this.convoyTrailPos, 3));
      this.convoyTrailLine = new THREE.LineSegments(
        trailGeo,
        new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.78 })
      );
      this.convoyTrailLine.frustumCulled = false;
      this.convoyTrailLine.renderOrder = 7;
      this.convoysGroup.add(this.convoyTrailLine);
    }

    _updateBuildingsLod(camPos, force) {
      if (!force && camPos.distanceToSquared(this._lastBldgLodCam) < 400) return;
      this._lastBldgLodCam.copy(camPos);

      const counters = new Map();
      this.bldgPools.forEach((pool, id) => {
        counters.set(id, [0, 0, 0]);
      });

      const d = this._dummy;
      const lodTotals = [0, 0, 0];
      const cities = this.world.cities;

      for (let ci = 0; ci < cities.length; ci++) {
        const city = cities[ci];
        const distCity = Math.hypot(city.x - camPos.x, city.z - camPos.z);
        const cityLod = distCity < 220 ? 0 : (distCity < 580 ? 1 : 2);
        const bldgs = city.buildings;
        for (let i = 0; i < bldgs.length; i++) {
          const b = bldgs[i];
          const pool = this.bldgPools.get(b.typeId);
          if (!pool) continue;
          const lod = cityLod;
          const cArr = counters.get(b.typeId);
          const idx = cArr[lod]++;
          lodTotals[lod]++;
          const lm = pool.lodMeshes[lod];
          d.position.set(b.cx, b.y, b.cz);
          d.rotation.set(0, b.rot, 0);
          d.scale.set(b.scaleX, b.scaleY, b.scaleZ);
          d.updateMatrix();
          if (lm.solidInst && idx < lm.solidInst.instanceMatrix.count) lm.solidInst.setMatrixAt(idx, d.matrix);
          if (lm.accentInst && idx < lm.accentInst.instanceMatrix.count) lm.accentInst.setMatrixAt(idx, d.matrix);
        }
      }

      this.bldgPools.forEach((pool, id) => {
        const cArr = counters.get(id);
        for (let l = 0; l < 3; l++) {
          const lm = pool.lodMeshes[l];
          if (lm.solidInst) { lm.solidInst.count = cArr[l]; lm.solidInst.instanceMatrix.needsUpdate = true; }
          if (lm.accentInst) { lm.accentInst.count = cArr[l]; lm.accentInst.instanceMatrix.needsUpdate = true; }
        }
      });

      this.telemetry.bldgLodCounts = lodTotals;
      this.telemetry.visibleBuildings = lodTotals[0] + lodTotals[1] + lodTotals[2];
    }

    // ==================== 4. INITIAL WOODLAND FOREST (LEAN 4-DRAWCALL GPU INSTANCING) ====================
    _buildInitialForest() {
      const A = global.MedievalAssets;
      if (!A || !A.buildTreeInstancedData) return;

      const species = ['oak', 'pine'];
      const buckets = species.map((sp, idx) => {
        const built = A.buildTreeInstancedData(sp, { seed: 410 + idx * 89, style: 'painterly', season: 0.35, normalizeHeight: 10.5 });
        const L = built.lods.lod2 || built.lods.lod1;
        return { barkGeo: L.barkGeo, barkMat: L.barkMat, leafGeo: L.leafGeo, leafMat: L.leafMat, mats: [] };
      });

      const d = this._dummy;
      const cities = this.world.cities;
      const nav = this.world.navGrid;
      let rngS = 777123;
      const rand = () => {
        rngS = (rngS + 0x6d2b79f5) | 0;
        let t = Math.imul(rngS ^ (rngS >>> 15), 1 | rngS);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };

      for (let i = 0; i < 2800; i++) {
        const x = (rand() - 0.5) * 3350;
        const z = (rand() - 0.5) * 3350;
        if (this.terrain.isBlocked(x, z, 6.0)) continue;
        const y = this.terrain.sampleHeight(x, z);
        if (y < 0.4 || y > 34.0) continue;
        // Clear around cities & intercity roads
        let tooClose = false;
        for (let ci = 0; ci < cities.length; ci++) {
          if (Math.hypot(x - cities[ci].x, z - cities[ci].z) < cities[ci].urbanRadius + 24) { tooClose = true; break; }
        }
        if (tooClose) continue;
        const [gx, gz] = nav.toGrid(x, z);
        if (nav.roadMask[gz * nav.dim + gx]) continue;
        // Organic woodland glade clustering
        const clump = Math.sin(x * 0.0055 + 0.4) * Math.cos(z * 0.0052 - 0.3);
        if (clump < -0.10 && rand() < 0.72) continue;

        const bi = rand() < 0.55 ? 0 : 1;
        if (buckets[bi].mats.length >= 650) continue;
        const s = 0.85 + rand() * 0.60;
        d.position.set(x, y - 0.15, z);
        d.rotation.set(0, rand() * Math.PI * 2, 0);
        d.scale.set(s, s, s);
        d.updateMatrix();
        buckets[bi].mats.push(d.matrix.clone());
      }

      for (let b = 0; b < buckets.length; b++) {
        const bk = buckets[b];
        if (!bk.mats.length) continue;
        const barkInst = new THREE.InstancedMesh(bk.barkGeo, bk.barkMat, bk.mats.length);
        const leafInst = bk.leafGeo ? new THREE.InstancedMesh(bk.leafGeo, bk.leafMat, bk.mats.length) : null;
        for (let i = 0; i < bk.mats.length; i++) {
          barkInst.setMatrixAt(i, bk.mats[i]);
          if (leafInst) leafInst.setMatrixAt(i, bk.mats[i]);
        }
        barkInst.instanceMatrix.needsUpdate = true;
        barkInst.castShadow = false;
        this.forestGroup.add(barkInst);
        if (leafInst) {
          leafInst.instanceMatrix.needsUpdate = true;
          leafInst.castShadow = false;
          this.forestGroup.add(leafInst);
        }
      }
    }

    // ==================== 5. DUAL-LAYER DYNAMIC TERRITORY RENDERING (POLITICAL WASH + CHAIKIN RIBBONS) ====================
    _buildTerritoryOverlayMesh() {
      const size = this.terrain.worldSizeM;
      const segs = 120;
      const geo = new THREE.PlaneGeometry(size, size, segs, segs);
      geo.rotateX(-Math.PI * 0.5);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        pos.setY(i, this.terrain.sampleHeight(pos.getX(i), pos.getZ(i)) + 0.55);
      }
      geo.computeVertexNormals();

      this.territoryCanvas = document.createElement('canvas');
      this.territoryCanvas.width = 512;
      this.territoryCanvas.height = 512;
      this.territoryCtx = this.territoryCanvas.getContext('2d');
      this.territoryTex = new THREE.CanvasTexture(this.territoryCanvas);
      this.territoryTex.encoding = THREE.sRGBEncoding;
      this.territoryTex.minFilter = THREE.LinearFilter;
      this.territoryTex.magFilter = THREE.LinearFilter;

      this.territoryOverlayMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        map: this.territoryTex,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }));
      this.territoryOverlayMesh.renderOrder = 3;
      this.territoryGroup.add(this.territoryOverlayMesh);

      this.borderLinesGroup = new THREE.Group();
      this.territoryGroup.add(this.borderLinesGroup);
    }

    /** Build flat terrain-hugging 3D ribbon strip along Chaikin contour chains (far crisper than 1px WebGL lines!) */
    _createContourRibbonMesh(chains, widthM, yLift, colorHex, opacity, renderOrder) {
      const positions = [];
      const halfW = widthM * 0.5;
      for (let ci = 0; ci < chains.length; ci++) {
        const ch = chains[ci];
        const pts = ch.pts;
        const n = pts.length;
        if (n < 2) continue;
        const segCount = ch.closed ? n : (n - 1);
        for (let i = 0; i < segCount; i++) {
          const p0 = pts[i];
          const p1 = pts[(i + 1) % n];
          const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
          const len = Math.hypot(dx, dz);
          if (len < 0.5) continue;
          const nx = (-dz / len) * halfW;
          const nz = (dx / len) * halfW;
          const y0 = this.terrain.sampleHeight(p0[0], p0[1]) + yLift;
          const y1 = this.terrain.sampleHeight(p1[0], p1[1]) + yLift;
          const aL = [p0[0] + nx, y0, p0[1] + nz];
          const aR = [p0[0] - nx, y0, p0[1] - nz];
          const bL = [p1[0] + nx, y1, p1[1] + nz];
          const bR = [p1[0] - nx, y1, p1[1] - nz];
          positions.push(
            aL[0], aL[1], aL[2], aR[0], aR[1], aR[2], bL[0], bL[1], bL[2],
            aR[0], aR[1], aR[2], bR[0], bR[1], bR[2], bL[0], bL[1], bL[2]
          );
        }
      }
      if (!positions.length) return null;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
      }));
      mesh.renderOrder = renderOrder || 5;
      return mesh;
    }

    _syncTerritoryVisuals() {
      const terr = this.world.territory;
      if (terr.version === this._lastTerritoryVer) return;
      this._lastTerritoryVer = terr.version;

      // 1. Paint smooth Chaikin National Political Tint + subtle City Borders onto 512x512 CanvasTexture
      const ctx = this.territoryCtx;
      const S = 512;
      const scale = S / this.terrain.worldSizeM;
      const half = this.terrain.halfM;
      ctx.clearRect(0, 0, S, S);

      const drawChains = (chains, fillStyle, strokeStyle, lineW, dash) => {
        ctx.save();
        if (dash) ctx.setLineDash(dash);
        for (let i = 0; i < chains.length; i++) {
          const pts = chains[i].pts;
          if (pts.length < 3) continue;
          ctx.beginPath();
          ctx.moveTo((pts[0][0] + half) * scale, (pts[0][1] + half) * scale);
          for (let j = 1; j < pts.length; j++) {
            ctx.lineTo((pts[j][0] + half) * scale, (pts[j][1] + half) * scale);
          }
          if (chains[i].closed) ctx.closePath();
          if (fillStyle) { ctx.fillStyle = fillStyle; ctx.fill(); }
          if (strokeStyle) { ctx.strokeStyle = strokeStyle; ctx.lineWidth = lineW || 2; ctx.stroke(); }
        }
        ctx.restore();
      };

      if (this.showNationBorders) {
        for (let n = 0; n < this.schema.KINGDOMS.length; n++) {
          const rgb = this.schema.KINGDOMS[n].colorRgb;
          drawChains(
            terr.nationPolys[n],
            `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.42)`,
            `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.95)`,
            3.2,
            null
          );
        }
      }

      if (this.showCityBorders) {
        for (let c = 0; c < this.sim.cities.length; c++) {
          drawChains(
            terr.cityPolys[c],
            null,
            'rgba(255,250,235,0.68)',
            1.4,
            [4, 4]
          );
        }
      }

      this.territoryTex.needsUpdate = true;

      // 2. Rebuild Crisp 3D Elevated Chaikin Border Ribbons (National Borders vs City Borders vs Frontlines!)
      while (this.borderLinesGroup.children.length > 0) {
        const ch = this.borderLinesGroup.children[0];
        this.borderLinesGroup.remove(ch);
        if (ch.geometry) ch.geometry.dispose();
        if (ch.material) ch.material.dispose();
      }

      if (this.showNationBorders) {
        for (let n = 0; n < this.schema.KINGDOMS.length; n++) {
          const kd = this.schema.KINGDOMS[n];
          const outer = this._createContourRibbonMesh(terr.nationPolys[n], 14.0, 1.05, kd.colorHex, 0.88, 5);
          const inner = this._createContourRibbonMesh(terr.nationPolys[n], 4.2, 1.28, kd.colorLight, 0.92, 6);
          if (outer) this.borderLinesGroup.add(outer);
          if (inner) this.borderLinesGroup.add(inner);
        }
      }

      if (this.showCityBorders) {
        const allCityChains = [];
        for (let c = 0; c < terr.cityPolys.length; c++) {
          for (let j = 0; j < terr.cityPolys[c].length; j++) allCityChains.push(terr.cityPolys[c][j]);
        }
        const cityRib = this._createContourRibbonMesh(allCityChains, 4.4, 0.88, '#f8fafc', 0.56, 4);
        if (cityRib) this.borderLinesGroup.add(cityRib);
      }

      if (this.showFrontlines && terr.frontlinePolys.length > 0) {
        const frontRib = this._createContourRibbonMesh(terr.frontlinePolys, 16.0, 1.55, '#fbbf24', 0.92, 7);
        if (frontRib) {
          frontRib.name = 'contested_frontline_ribbon';
          this.borderLinesGroup.add(frontRib);
        }
      }
    }

    // ==================== 6. PARADOX 3-TIER SOLDIER LAYERS (ORBS <-> 1-SOLDIER=1-POINT SHADER <-> 3D FRUSTUM SOLDIERS) ====================
    _buildSoldierLayers() {
      const maxS = this.swarm.maxSoldiers;

      // --- Tier 2: 1-DrawCall Custom GLSL 1-Soldier=1-Point Tide (handles 30,000+ live dots effortlessly!) ---
      this.dotPosArr = new Float32Array(maxS * 3);
      this.dotColArr = new Float32Array(maxS * 3);
      this.dotTypeArr = new Float32Array(maxS);

      const dotGeo = new THREE.BufferGeometry();
      dotGeo.setAttribute('position', new THREE.BufferAttribute(this.dotPosArr, 3));
      dotGeo.setAttribute('aColor', new THREE.BufferAttribute(this.dotColArr, 3));
      dotGeo.setAttribute('aType', new THREE.BufferAttribute(this.dotTypeArr, 1));
      dotGeo.setDrawRange(0, 0);

      this.dotMat = new THREE.ShaderMaterial({
        uniforms: {
          uOpacity: { value: 1.0 },
          uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
        },
        vertexShader: `
          attribute vec3 aColor;
          attribute float aType;
          varying vec3 vColor;
          varying float vType;
          uniform float uPixelRatio;
          void main() {
            vColor = aColor;
            vType = aType;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            float baseSize = aType > 1.5 ? 2550.0 : (aType > 0.5 ? 1950.0 : 2100.0);
            float pxSize = (baseSize / max(120.0, -mvPosition.z)) * uPixelRatio;
            gl_PointSize = clamp(pxSize, 3.2, 14.5);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          varying float vType;
          uniform float uOpacity;
          void main() {
            vec2 p = gl_PointCoord * 2.0 - 1.0;
            float alpha = 0.0;
            vec3 col = vColor;
            if (vType > 1.5) {
              // CAVALRY: Bold shield/chevron silhouette with bright gold border!
              float d = max(abs(p.x) * 1.15, abs(p.y));
              if (d > 0.92) discard;
              float rim = smoothstep(0.62, 0.88, d);
              col = mix(col, vec3(1.0, 0.86, 0.32), rim * 0.85);
              alpha = 1.0;
            } else if (vType > 0.5) {
              // ARCHER: Crisp diamond dot with bright light core!
              float d = abs(p.x) + abs(p.y);
              if (d > 0.96) discard;
              float rim = smoothstep(0.68, 0.95, d);
              col = mix(mix(col, vec3(1.0), 0.28), vec3(0.08, 0.12, 0.18), rim * 0.78);
              alpha = 1.0;
            } else {
              // INFANTRY: Classic crisp circle dot with dark contrast rim!
              float d = length(p);
              if (d > 0.92) discard;
              float rim = smoothstep(0.64, 0.90, d);
              col = mix(col, vec3(0.06, 0.08, 0.12), rim * 0.76);
              alpha = 1.0;
            }
            gl_FragColor = vec4(col, alpha * uOpacity);
          }
        `,
        transparent: true,
        depthWrite: false,
      });

      this.dotPoints = new THREE.Points(dotGeo, this.dotMat);
      this.dotPoints.frustumCulled = false;
      this.dotPoints.renderOrder = 8;
      this.soldiersGroup.add(this.dotPoints);

      // --- 1-DrawCall Flying Arrow Volley Streaks ---
      const maxA = this.swarm.maxArrows;
      this.volleyPosArr = new Float32Array(maxA * 2 * 3);
      this.volleyColArr = new Float32Array(maxA * 2 * 3);
      const vGeo = new THREE.BufferGeometry();
      vGeo.setAttribute('position', new THREE.BufferAttribute(this.volleyPosArr, 3));
      vGeo.setAttribute('color', new THREE.BufferAttribute(this.volleyColArr, 3));
      vGeo.setDrawRange(0, 0);
      this.volleyLine = new THREE.LineSegments(vGeo, new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
      }));
      this.volleyLine.frustumCulled = false;
      this.volleyLine.renderOrder = 9;
      this.soldiersGroup.add(this.volleyLine);

      // --- Tier 3: Frustum-Culled 3D Medieval Soldiers (Reusing 城镇人物v3.0 Geom + Pixel!) ---
      const G = global.Geom;
      const soldierMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        map: global.Pixel ? global.Pixel.noise() : null,
        flatShading: true,
      });

      const mkBox = (w, h, d, x, y, z, col) => G
        ? G.box(w, h, d, x, y, z, col)
        : new THREE.BoxGeometry(w, h, d).translate(x, y, z);
      const merge = (arr) => G ? G.merge(arr) : arr[0];

      // 1) 3D Medieval Sword-and-Shield Infantry (~1.85m tall, white tunic tinted per-instance by Kingdom color!)
      const infGeo = merge([
        mkBox(0.50, 0.72, 0.34, 0, 0.36, 0, '#475569'),       // armored greaves
        mkBox(0.68, 0.78, 0.42, 0, 1.10, 0, '#ffffff'),       // kingdom surcoat (instanceColor tinted!)
        mkBox(0.52, 0.52, 0.52, 0, 1.72, 0, '#cbd5e1'),       // steel kettle helmet
        mkBox(0.14, 0.88, 0.66, -0.44, 1.06, 0.24, '#e2e8f0'),// kite shield
        mkBox(0.10, 0.92, 0.14, 0.46, 1.24, 0.34, '#f8fafc'), // iron sword raised forward!
      ]);
      this.soldier3dInf = new THREE.InstancedMesh(infGeo, soldierMat, this.max3dInf);
      this.soldier3dInf.count = 0;
      this.soldier3dInf.frustumCulled = false;

      // 2) 3D Medieval Longbowman (hooded tunic + back quiver + tall curved longbow!)
      const arcGeo = merge([
        mkBox(0.46, 0.70, 0.32, 0, 0.35, 0, '#3f3f46'),
        mkBox(0.60, 0.74, 0.38, 0, 1.06, 0, '#ffffff'),
        mkBox(0.48, 0.48, 0.48, 0, 1.66, 0, '#f1c7a5'),
        mkBox(0.24, 0.64, 0.20, -0.10, 1.18, -0.28, '#92400e'), // arrow quiver
        mkBox(0.10, 1.48, 0.14, 0.36, 1.18, 0.36, '#b45309'),   // tall yew longbow!
      ]);
      this.soldier3dArc = new THREE.InstancedMesh(arcGeo, soldierMat, this.max3dArc);
      this.soldier3dArc.count = 0;
      this.soldier3dArc.frustumCulled = false;

      // 3) 3D Mounted Medieval Cavalry (voxel warhorse + caparison + armored knight + couched lance!)
      const cavGeo = merge([
        mkBox(0.76, 0.92, 1.95, 0, 1.12, 0, '#78350f'),         // warhorse torso
        mkBox(0.22, 0.85, 0.24, -0.26, 0.42, 0.72, '#451a03'),  // front-left leg
        mkBox(0.22, 0.85, 0.24,  0.26, 0.42, 0.72, '#451a03'),  // front-right leg
        mkBox(0.22, 0.85, 0.24, -0.26, 0.42, -0.72, '#451a03'), // rear-left leg
        mkBox(0.22, 0.85, 0.24,  0.26, 0.42, -0.72, '#451a03'), // rear-right leg
        mkBox(0.44, 0.78, 0.52, 0, 1.72, 0.86, '#5c280b'),      // horse neck & head
        mkBox(0.84, 0.48, 1.45, 0, 1.24, 0.04, '#ffffff'),      // kingdom barding cloth!
        mkBox(0.62, 0.76, 0.42, 0, 1.98, -0.05, '#ffffff'),     // knight armored torso
        mkBox(0.48, 0.52, 0.48, 0, 2.58, -0.05, '#e2e8f0'),     // knight great helm
        mkBox(0.10, 0.12, 2.85, 0.46, 2.02, 1.05, '#facc15'),   // golden couched lance!
      ]);
      this.soldier3dCav = new THREE.InstancedMesh(cavGeo, soldierMat, this.max3dCav);
      this.soldier3dCav.count = 0;
      this.soldier3dCav.frustumCulled = false;

      this.soldiersGroup.add(this.soldier3dInf, this.soldier3dArc, this.soldier3dCav);

      // --- Tier 1: Strategic 3D Ground Halo Ring under each Wargame Orb ---
      const ringGeo = new THREE.RingGeometry(0.76, 1.0, 28);
      ringGeo.rotateX(-Math.PI * 0.5);
      this.orbBaseDiscInst = new THREE.InstancedMesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
        48
      );
      this.orbBaseDiscInst.count = 0;
      this.orbBaseDiscInst.frustumCulled = false;
      this.orbBaseDiscInst.renderOrder = 8;
      this.arrowsOrdersGroup.add(this.orbBaseDiscInst);
    }

    // ==================== 7. DOM STRATEGIC NAMEPLATES & WARGAME ORBS (EU4 / CK3 / HOI4 STYLE) ====================
    _initDomLabelPools() {
      this.labelsContainer.innerHTML = '';

      // 3 Grand Kingdom Nameplates
      this._nationDom = this.schema.KINGDOMS.map((kd) => {
        const el = document.createElement('div');
        el.className = 'map-nation-label';
        el.style.color = kd.colorLight;
        el.style.textShadow = `0 2px 12px rgba(0,0,0,0.92), 0 0 24px ${kd.colorHex}`;
        el.innerHTML = `<div class="mn-title">${kd.name}</div><div class="mn-sub">${kd.motto}</div>`;
        this.labelsContainer.appendChild(el);
        return el;
      });

      // 9 City-State Banners (clickable -> inspect / fly-to!)
      this._cityDom = this.sim.cities.map((c) => {
        const el = document.createElement('div');
        el.className = `map-city-badge role-${c.role}`;
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (this.onSelectCity) this.onSelectCity(c.id);
        });
        this.labelsContainer.appendChild(el);
        return el;
      });

      // Pool of 28 Strategic Wargame Orbs (兵推球 — clickable -> select army!)
      this._orbDomPool = [];
      for (let i = 0; i < 28; i++) {
        const el = document.createElement('div');
        el.className = 'map-wargame-orb';
        el.style.display = 'none';
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const aid = Number(el.dataset.armyId);
          if (aid > 0 && this.onSelectArmy) this.onSelectArmy(aid);
        });
        this.labelsContainer.appendChild(el);
        this._orbDomPool.push(el);
      }

      // Pool of 12 Convoy Badges
      this._convoyDomPool = [];
      for (let i = 0; i < 12; i++) {
        const el = document.createElement('div');
        el.className = 'map-convoy-badge';
        el.style.display = 'none';
        this.labelsContainer.appendChild(el);
        this._convoyDomPool.push(el);
      }
    }

    /** Rebuild 3D Curved March / Flank / Siege Arrows along active armies' A* routes */
    _rebuildOrderArrows(agl, orbAlpha) {
      while (this.orderArrowMeshes.length > 0) {
        const m = this.orderArrowMeshes.pop();
        this.arrowsOrdersGroup.remove(m);
        if (m.geometry) m.geometry.dispose();
        if (m.material) m.material.dispose();
      }

      const arrowOpacity = clamp(0.28 + orbAlpha * 0.62, 0.22, 0.90);
      const ribbonW = clamp(agl * 0.018, 6.0, 22.0);
      const orbs = this.swarm.strategicOrbs;

      for (let i = 0; i < orbs.length; i++) {
        const orb = orbs[i];
        if (!orb.pathPts || orb.pathPts.length < 2) continue;
        const distGoal = Math.hypot(orb.goalX - orb.x, orb.goalZ - orb.z);
        if (distGoal < 48) continue;

        const pts = [[orb.x, orb.z]];
        const startIdx = clamp(orb.pathIdx || 1, 1, orb.pathPts.length - 1);
        for (let k = startIdx; k < orb.pathPts.length; k++) pts.push(orb.pathPts[k]);
        if (pts.length < 2) continue;

        const kd = this.schema.KINGDOMS[orb.nationId];
        const colHex = orb.order === 'raid_convoy' ? '#facc15' : (orb.armyId === this.selectedArmyId ? '#ffffff' : kd.colorHex);

        // Ribbon shaft + triangular arrowhead!
        const positions = [];
        const halfW = ribbonW * (orb.armyId === this.selectedArmyId ? 0.62 : 0.44);
        for (let s = 0; s < pts.length - 1; s++) {
          const p0 = pts[s], p1 = pts[s + 1];
          const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
          const len = Math.hypot(dx, dz);
          if (len < 1.0) continue;
          const nx = (-dz / len) * halfW, nz = (dx / len) * halfW;
          const y0 = this.terrain.sampleHeight(p0[0], p0[1]) + 3.2;
          const y1 = this.terrain.sampleHeight(p1[0], p1[1]) + 3.2;
          positions.push(
            p0[0] + nx, y0, p0[1] + nz, p0[0] - nx, y0, p0[1] - nz, p1[0] + nx, y1, p1[1] + nz,
            p0[0] - nx, y0, p0[1] - nz, p1[0] - nx, y1, p1[1] - nz, p1[0] + nx, y1, p1[1] + nz
          );
        }

        // Bold Arrowhead at destination
        const pLast = pts[pts.length - 1];
        const pPrev = pts[pts.length - 2];
        const adx = pLast[0] - pPrev[0], adz = pLast[1] - pPrev[1];
        const alen = Math.hypot(adx, adz) || 1;
        const ux = adx / alen, uz = adz / alen;
        const px = -uz, pz = ux;
        const headL = ribbonW * 1.9;
        const headW = ribbonW * 1.35;
        const tipX = pLast[0] + ux * (headL * 0.4);
        const tipZ = pLast[1] + uz * (headL * 0.4);
        const baseX = tipX - ux * headL;
        const baseZ = tipZ - uz * headL;
        const yt = this.terrain.sampleHeight(tipX, tipZ) + 3.6;
        const yb = this.terrain.sampleHeight(baseX, baseZ) + 3.6;
        positions.push(
          tipX, yt, tipZ,
          baseX + px * headW, yb, baseZ + pz * headW,
          baseX - px * headW, yb, baseZ - pz * headW
        );

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
          color: colHex,
          transparent: true,
          opacity: arrowOpacity,
          depthWrite: false,
          side: THREE.DoubleSide,
        }));
        mesh.renderOrder = 7;
        this.arrowsOrdersGroup.add(mesh);
        this.orderArrowMeshes.push(mesh);
      }
    }

    /** Main Per-Frame Render Sync across ALL 3 Paradox Zoom Tiers! */
    update(camera, timeSec) {
      const camPos = camera.position;
      const groundH = this.terrain.sampleHeight(camPos.x, camPos.z);
      const agl = Math.max(4, camPos.y - Math.max(groundH, this.terrain.waterLevel));
      this.telemetry.agl = agl;

      // Classify active Paradox Zoom Tier & smooth crossfade alphas
      const orbAlpha = smoothstep(520, 780, agl);
      const dotAlpha = (1.0 - smoothstep(640, 880, agl)) * smoothstep(58, 120, agl);
      const show3dSoldiers = agl < 210;

      if (agl >= 650) {
        this.telemetry.zoomTier = 'strategic';
        this.telemetry.zoomLabel = '🌍 战略远景 · 势力版图 + 兵推球';
      } else if (agl >= 170) {
        this.telemetry.zoomTier = 'tactical';
        this.telemetry.zoomLabel = '⚔️ 战术中景 · 1人1点 潮汐兵推';
      } else {
        this.telemetry.zoomTier = 'street';
        this.telemetry.zoomLabel = '🏰 街头近景 · 3D单兵 + 实景城邦';
      }

      // Dynamic political wash opacity (vivid on grand strategy map, subtle on street view!)
      if (this.territoryOverlayMesh) {
        this.territoryOverlayMesh.visible = this.showNationBorders || this.showCityBorders;
        this.territoryOverlayMesh.material.opacity = clamp(0.14 + smoothstep(140, 950, agl) * 0.36, 0.14, 0.50);
      }

      // Sync Territory Contours whenever DynamicTerritoryEngine recomputed
      this._syncTerritoryVisuals();

      // Pulse contested frontline ribbon
      const frontRib = this.borderLinesGroup.getObjectByName('contested_frontline_ribbon');
      if (frontRib) {
        frontRib.material.opacity = 0.62 + Math.sin(timeSec * 4.5) * 0.30;
      }

      // Update Building LODs (cached by camera distance)
      this._updateBuildingsLod(camPos, false);

      // Update Tier 2: 1-Soldier = 1-Point GPU Shader Tide (1 SINGLE DRAWCALL!)
      const swarm = this.swarm;
      this.dotPoints.visible = dotAlpha > 0.02;
      let dotCount = 0;
      if (this.dotPoints.visible) {
        this.dotMat.uniforms.uOpacity.value = dotAlpha;
        const hw = swarm.highWater;
        const alive = swarm.alive, natArr = swarm.nation, utArr = swarm.unitType;
        const xs = swarm.x, zs = swarm.z;
        const dp = this.dotPosArr, dc = this.dotColArr, dt = this.dotTypeArr;
        const kRgb = this.schema.KINGDOMS.map((k) => [k.colorRgb[0] / 255, k.colorRgb[1] / 255, k.colorRgb[2] / 255]);
        const yBoost = 1.6 + smoothstep(150, 750, agl) * 2.2;

        const hLut = this._hLut;
        const hDim = this._hLutDim;
        const hMax = hDim - 1;
        const hInv = this._hLutInv;
        const half = this.terrain.halfM;

        for (let i = 0; i < hw; i++) {
          if (!alive[i]) continue;
          const x = xs[i], z = zs[i];
          const p3 = dotCount * 3;
          let hgx = ((x + half) * hInv) | 0;
          let hgz = ((z + half) * hInv) | 0;
          if (hgx < 0) hgx = 0; else if (hgx > hMax) hgx = hMax;
          if (hgz < 0) hgz = 0; else if (hgz > hMax) hgz = hMax;
          dp[p3] = x;
          dp[p3 + 1] = hLut[hgz * hDim + hgx] + yBoost;
          dp[p3 + 2] = z;
          const rgb = kRgb[natArr[i]];
          dc[p3] = rgb[0];
          dc[p3 + 1] = rgb[1];
          dc[p3 + 2] = rgb[2];
          dt[dotCount] = utArr[i];
          dotCount++;
        }
        const geo = this.dotPoints.geometry;
        geo.attributes.position.needsUpdate = true;
        geo.attributes.aColor.needsUpdate = true;
        geo.attributes.aType.needsUpdate = true;
        geo.setDrawRange(0, dotCount);
      }
      this.telemetry.renderedDots = dotCount;

      // Update Flying Arrow Volley Streaks (1 DrawCall)
      let arrowVerts = 0;
      if (agl < 950) {
        const vp = this.volleyPosArr, vc = this.volleyColArr;
        const kRgb = this.schema.KINGDOMS.map((k) => [k.colorRgb[0] / 255, k.colorRgb[1] / 255, k.colorRgb[2] / 255]);
        for (let a = 0; a < swarm.maxArrows; a++) {
          const life = swarm.arrowLife[a];
          if (life <= 0) continue;
          const prog = 1.0 - life / 0.55; // 0 -> 1 along parabolic flight!
          const t0 = clamp(prog - 0.18, 0, 1);
          const t1 = clamp(prog + 0.08, 0, 1);
          const arc0 = Math.sin(t0 * Math.PI) * 14.0;
          const arc1 = Math.sin(t1 * Math.PI) * 14.0;
          const p = arrowVerts * 3;
          vp[p]     = swarm.arrowX0[a] + (swarm.arrowX1[a] - swarm.arrowX0[a]) * t0;
          vp[p + 1] = swarm.arrowY0[a] + (swarm.arrowY1[a] - swarm.arrowY0[a]) * t0 + arc0;
          vp[p + 2] = swarm.arrowZ0[a] + (swarm.arrowZ1[a] - swarm.arrowZ0[a]) * t0;
          vp[p + 3] = swarm.arrowX0[a] + (swarm.arrowX1[a] - swarm.arrowX0[a]) * t1;
          vp[p + 4] = swarm.arrowY0[a] + (swarm.arrowY1[a] - swarm.arrowY0[a]) * t1 + arc1;
          vp[p + 5] = swarm.arrowZ0[a] + (swarm.arrowZ1[a] - swarm.arrowZ0[a]) * t1;
          const rgb = kRgb[swarm.arrowNation[a]];
          vc[p] = 1.0; vc[p + 1] = 0.94; vc[p + 2] = 0.65;
          vc[p + 3] = rgb[0]; vc[p + 4] = rgb[1]; vc[p + 5] = rgb[2];
          arrowVerts += 2;
        }
        this.volleyLine.geometry.attributes.position.needsUpdate = true;
        this.volleyLine.geometry.attributes.color.needsUpdate = true;
      }
      this.volleyLine.geometry.setDrawRange(0, arrowVerts);

      // Update Tier 3: Frustum-Culled 3D Medieval Soldiers (ONLY inside camera frustum at street close-up!)
      let cntInf = 0, cntArc = 0, cntCav = 0;
      if (show3dSoldiers) {
        this._projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        this._frustum.setFromProjectionMatrix(this._projScreen);
        const d = this._dummy;
        const kHex = this.schema.KINGDOMS.map((k) => linColor(k.colorHex));
        const maxRange = 280;
        const maxR2 = maxRange * maxRange;

        // Fast spatial-grid frustum lookup around camera target area (never loops all 30k needlessly!)
        const half = swarm.halfM;
        const cellM = swarm.cellM;
        const gx0 = clamp(Math.floor((camPos.x - maxRange + half) / cellM), 0, 119);
        const gx1 = clamp(Math.floor((camPos.x + maxRange + half) / cellM), 0, 119);
        const gz0 = clamp(Math.floor((camPos.z - maxRange + half) / cellM), 0, 119);
        const gz1 = clamp(Math.floor((camPos.z + maxRange + half) / cellM), 0, 119);

        for (let gz = gz0; gz <= gz1; gz++) {
          const row = gz * 120;
          for (let gx = gx0; gx <= gx1; gx++) {
            let i = swarm.cellHead[row + gx];
            while (i !== -1) {
              if (swarm.alive[i]) {
                const sx = swarm.x[i], sz = swarm.z[i];
                const d2 = (sx - camPos.x) * (sx - camPos.x) + (sz - camPos.z) * (sz - camPos.z);
                if (d2 <= maxR2) {
                  const sy = this.terrain.sampleHeight(sx, sz);
                  this._tmpSphere.center.set(sx, sy + 1.2, sz);
                  if (this._frustum.intersectsSphere(this._tmpSphere)) {
                    const ut = swarm.unitType[i];
                    const bob = Math.abs(Math.sin(swarm.animPhase[i])) * 0.22;
                    d.position.set(sx, sy + bob, sz);
                    d.rotation.set(0, swarm.heading[i], 0);
                    d.scale.set(1.15, 1.15, 1.15);
                    d.updateMatrix();
                    const col = kHex[swarm.nation[i]];
                    if (ut === 0 && cntInf < this.max3dInf) {
                      this.soldier3dInf.setMatrixAt(cntInf, d.matrix);
                      this.soldier3dInf.setColorAt(cntInf, col);
                      cntInf++;
                    } else if (ut === 1 && cntArc < this.max3dArc) {
                      this.soldier3dArc.setMatrixAt(cntArc, d.matrix);
                      this.soldier3dArc.setColorAt(cntArc, col);
                      cntArc++;
                    } else if (ut === 2 && cntCav < this.max3dCav) {
                      this.soldier3dCav.setMatrixAt(cntCav, d.matrix);
                      this.soldier3dCav.setColorAt(cntCav, col);
                      cntCav++;
                    }
                  }
                }
              }
              i = swarm.cellNext[i];
            }
          }
        }
      }
      this.soldier3dInf.count = cntInf;
      this.soldier3dArc.count = cntArc;
      this.soldier3dCav.count = cntCav;
      if (cntInf > 0) { this.soldier3dInf.instanceMatrix.needsUpdate = true; if (this.soldier3dInf.instanceColor) this.soldier3dInf.instanceColor.needsUpdate = true; }
      if (cntArc > 0) { this.soldier3dArc.instanceMatrix.needsUpdate = true; if (this.soldier3dArc.instanceColor) this.soldier3dArc.instanceColor.needsUpdate = true; }
      if (cntCav > 0) { this.soldier3dCav.instanceMatrix.needsUpdate = true; if (this.soldier3dCav.instanceColor) this.soldier3dCav.instanceColor.needsUpdate = true; }
      this.telemetry.rendered3dSoldiers = cntInf + cntArc + cntCav;

      // Update Physical 3D Supply Convoys & Golden Supply Lines!
      const convoys = this.sim.convoys;
      const d = this._dummy;
      let wagCnt = 0;
      let trailVerts = 0;
      const tp = this.convoyTrailPos;
      for (let i = 0; i < convoys.length && wagCnt < 64; i++) {
        const cv = convoys[i];
        if (!cv.alive) continue;
        const y = this.terrain.sampleHeight(cv.x, cv.z);
        const wagScale = clamp(1.25 + smoothstep(180, 900, agl) * 2.2, 1.25, 3.6);
        d.position.set(cv.x, y + 0.15, cv.z);
        d.rotation.set(0, cv.heading, 0);
        d.scale.set(wagScale, wagScale, wagScale);
        d.updateMatrix();
        this.wagonInst.setMatrixAt(wagCnt++, d.matrix);

        if (this.showSupplyRoutes && cv.pathPts && cv.pathPts.length >= 2) {
          for (let s = Math.max(0, cv.pathIdx - 1); s < cv.pathPts.length - 1 && trailVerts < 1190; s++) {
            const p0 = cv.pathPts[s], p1 = cv.pathPts[s + 1];
            const k = trailVerts * 3;
            tp[k] = p0[0]; tp[k + 1] = this.terrain.sampleHeight(p0[0], p0[1]) + 2.4; tp[k + 2] = p0[1];
            tp[k + 3] = p1[0]; tp[k + 4] = this.terrain.sampleHeight(p1[0], p1[1]) + 2.4; tp[k + 5] = p1[1];
            trailVerts += 2;
          }
        }
      }
      this.wagonInst.count = wagCnt;
      if (wagCnt > 0) this.wagonInst.instanceMatrix.needsUpdate = true;
      this.convoyTrailLine.visible = this.showSupplyRoutes && trailVerts > 0;
      if (this.convoyTrailLine.visible) {
        this.convoyTrailLine.geometry.attributes.position.needsUpdate = true;
        this.convoyTrailLine.geometry.setDrawRange(0, trailVerts);
      }

      // Update Strategic 3D Ground Rings & Curved March Arrows
      const orbs = swarm.strategicOrbs;
      let discCnt = 0;
      if (orbAlpha > 0.05 || this.selectedArmyId > 0) {
        for (let i = 0; i < orbs.length && discCnt < 48; i++) {
          const orb = orbs[i];
          const isSel = orb.armyId === this.selectedArmyId;
          if (orbAlpha <= 0.05 && !isSel) continue;
          const y = this.terrain.sampleHeight(orb.x, orb.z) + 2.0;
          const pulse = orb.inCombat ? (1.0 + Math.sin(timeSec * 8.0) * 0.14) : 1.0;
          const rad = orb.radius * (isSel ? 1.25 : 1.0) * pulse;
          d.position.set(orb.x, y, orb.z);
          d.rotation.set(0, 0, 0);
          d.scale.set(rad, 1, rad);
          d.updateMatrix();
          this.orbBaseDiscInst.setMatrixAt(discCnt, d.matrix);
          const col = isSel ? linColor('#ffffff') : linColor(this.schema.KINGDOMS[orb.nationId].colorHex);
          this.orbBaseDiscInst.setColorAt(discCnt, col);
          discCnt++;
        }
      }
      this.orbBaseDiscInst.count = discCnt;
      if (discCnt > 0) {
        this.orbBaseDiscInst.instanceMatrix.needsUpdate = true;
        if (this.orbBaseDiscInst.instanceColor) this.orbBaseDiscInst.instanceColor.needsUpdate = true;
      }

      // Refresh 3D March/Flank/Siege Arrows every ~8 frames (lightweight!)
      if ((Math.floor(timeSec * 60) % 8) === 0) {
        this._rebuildOrderArrows(agl, orbAlpha);
      }

      // Sync HTML/SVG Projected Labels (Grand Nation Nameplates, City Banners, Strategic Wargame Orbs, Convoy Badges)
      this._syncProjectedLabels(camera, agl, orbAlpha, timeSec);
    }

    _projectToScreen(camera, wx, wy, wz) {
      this._tmpVec.set(wx, wy, wz).project(camera);
      if (this._tmpVec.z > 1.0 || this._tmpVec.z < -1.0) return null;
      const sx = (this._tmpVec.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-this._tmpVec.y * 0.5 + 0.5) * window.innerHeight;
      if (sx < -120 || sx > window.innerWidth + 120 || sy < -80 || sy > window.innerHeight + 80) return null;
      return { x: sx, y: sy };
    }

    _syncProjectedLabels(camera, agl, orbAlpha, timeSec) {
      // 1. Grand Kingdom Nameplates (EU4 / CK3 bold floating nation names at mid-to-far zoom!)
      const nationAlpha = smoothstep(320, 620, agl);
      for (let n = 0; n < this._nationDom.length; n++) {
        const el = this._nationDom[n];
        const nl = this.world.territory.nationLabels[n];
        const kd = this.sim.kingdoms[n];
        if (!nl || nl.areaKm2 <= 0.05 || nationAlpha < 0.04 || !this.showNationBorders) {
          el.style.display = 'none';
          continue;
        }
        const pt = this._projectToScreen(camera, nl.x, this.terrain.sampleHeight(nl.x, nl.z) + 46, nl.z);
        if (!pt) { el.style.display = 'none'; continue; }
        el.style.display = 'block';
        el.style.opacity = (nationAlpha * 0.92).toFixed(2);
        el.style.transform = `translate(-50%, -50%) translate(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px)`;
        const sub = el.querySelector('.mn-sub');
        if (sub) sub.textContent = `${kd.cityCount} 城 · ${kd.activeSoldiers.toLocaleString()} 兵 · ${nl.areaKm2.toFixed(2)} km²`;
      }

      // 2. City-State Nameplates (City Role + Pop + Granary + Active Siege Progress!)
      for (let i = 0; i < this.sim.cities.length; i++) {
        const c = this.sim.cities[i];
        const el = this._cityDom[i];
        const pt = this._projectToScreen(camera, c.x, c.y + (c.role === 'capital' ? 28 : 20), c.z);
        if (!pt) { el.style.display = 'none'; continue; }
        const kd = this.schema.KINGDOMS[c.kingdomId];
        const icon = c.role === 'capital' ? '👑' : (c.role === 'town' ? '🏘️' : '🛡️');
        const isSel = c.id === this.selectedCityId;
        el.style.display = 'block';
        el.classList.toggle('selected', isSel);
        el.classList.toggle('under-siege', c.underSiege);
        el.style.borderColor = kd.colorHex;
        el.style.transform = `translate(-50%, -100%) translate(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px)`;
        const siegeHtml = c.siegeProgress > 0
          ? `<div class="cb-siege"><span style="width:${Math.round(c.siegeProgress)}%"></span></div>`
          : '';
        el.innerHTML = `<span class="cb-dot" style="background:${kd.colorHex}"></span><b>${icon} ${c.name}</b> <small>${Math.round(c.pop)}人 · 🍞${Math.round(c.stock.food)}</small>${siegeHtml}`;
      }

      // 3. Strategic Wargame Orbs (兵推球 — prominent at Strategic Far Zoom, sleek mini-tag at Tactical Mid!)
      const orbs = this.swarm.strategicOrbs;
      let visOrbs = 0;
      for (let i = 0; i < this._orbDomPool.length; i++) {
        const el = this._orbDomPool[i];
        if (i >= orbs.length) { el.style.display = 'none'; continue; }
        const orb = orbs[i];
        const pt = this._projectToScreen(camera, orb.x, this.terrain.sampleHeight(orb.x, orb.z) + 18, orb.z);
        if (!pt || agl < 115) { el.style.display = 'none'; continue; }

        visOrbs++;
        const kd = this.schema.KINGDOMS[orb.nationId];
        const isSel = orb.armyId === this.selectedArmyId;
        const compactMode = orbAlpha < 0.35; // Tactical mid shows compact army header above the 1-soldier=1-point tide!
        el.style.display = 'flex';
        el.dataset.armyId = String(orb.armyId);
        el.classList.toggle('compact', compactMode);
        el.classList.toggle('selected', isSel);
        el.classList.toggle('in-combat', orb.inCombat);
        el.classList.toggle('starving', orb.supplyRatio < 0.14);

        const sizePx = compactMode ? 0 : Math.round(clamp(44 + Math.sqrt(orb.count) * 0.48, 46, 76));
        if (!compactMode) {
          el.style.width = `${sizePx}px`;
          el.style.height = `${sizePx}px`;
        } else {
          el.style.width = 'auto';
          el.style.height = 'auto';
        }
        el.style.borderColor = isSel ? '#ffffff' : kd.colorHex;
        el.style.background = compactMode
          ? `rgba(15,23,42,0.82)`
          : `radial-gradient(circle at 32% 30%, ${kd.colorLight}44, ${kd.colorHex}e8 68%, ${kd.colorDark}f5)`;
        el.style.transform = `translate(-50%, -50%) translate(${pt.x.toFixed(1)}px, ${(pt.y - (compactMode ? 24 : 0)).toFixed(1)}px)`;

        const cavBadge = orb.cavRatio >= 0.45 ? '🐎' : (orb.inCombat ? '⚔️' : '');
        const supPct = Math.round(orb.supplyRatio * 100);
        const supCol = supPct < 20 ? '#ef4444' : (supPct < 55 ? '#f59e0b' : '#22c55e');

        if (compactMode) {
          el.innerHTML = `<span class="orb-dot" style="background:${kd.colorHex}"></span><b>${cavBadge}${orb.count.toLocaleString()}</b><span class="orb-sup-mini"><i style="width:${supPct}%;background:${supCol}"></i></span>`;
        } else {
          el.innerHTML = `
            <div class="orb-cnt">${cavBadge}${orb.count.toLocaleString()}</div>
            <div class="orb-mix">步${Math.round((orb.infCount / orb.count) * 100)} 骑${Math.round(orb.cavRatio * 100)}</div>
            <div class="orb-sup"><span style="width:${supPct}%;background:${supCol}"></span></div>
          `;
        }
      }
      this.telemetry.visibleOrbs = visOrbs;

      // 4. Physical Supply Convoy Badges
      const convoys = this.sim.convoys;
      for (let i = 0; i < this._convoyDomPool.length; i++) {
        const el = this._convoyDomPool[i];
        if (!this.showSupplyRoutes || i >= convoys.length || !convoys[i].alive) {
          el.style.display = 'none';
          continue;
        }
        const cv = convoys[i];
        const pt = this._projectToScreen(camera, cv.x, this.terrain.sampleHeight(cv.x, cv.z) + 12, cv.z);
        if (!pt) { el.style.display = 'none'; continue; }
        const kd = this.schema.KINGDOMS[cv.kingdomId];
        el.style.display = 'block';
        el.style.borderColor = kd.colorHex;
        el.style.transform = `translate(-50%, -100%) translate(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px)`;
        el.textContent = `🛒 粮${cv.foodCargo}`;
      }
    }

    setDoorArrowsVisible(flag) {
      this.showDoorArrows = !!flag;
      if (this.doorArrowInst) this.doorArrowInst.visible = this.showDoorArrows;
    }

    forceTerritoryRefresh() {
      this._lastTerritoryVer = -1;
      this._syncTerritoryVisuals();
    }
  }

  global.WargameView3D = WargameView3D;
})(window);
