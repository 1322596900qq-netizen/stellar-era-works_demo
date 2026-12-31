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
      this.civiliansGroup = new THREE.Group();
      this.wallsGroup = new THREE.Group();

      this.root.add(
        this.terrainGroup,
        this.roadsGroup,
        this.buildingsGroup,
        this.wallsGroup,
        this.forestGroup,
        this.territoryGroup,
        this.arrowsOrdersGroup,
        this.soldiersGroup,
        this.convoysGroup,
        this.civiliansGroup
      );

      // Layer visibility toggles
      this.showNationBorders = true;
      this.showCityBorders = true;
      this.showSupplyRoutes = true;
      this.showSupplyHeatmap = false;
      this.showFrontlines = true;
      this.showDoorArrows = false;
      this.selectedArmyId = -1;
      this.selectedCityId = -1;
      this._initialized = false;

      this.terrainMesh = null;
      this.waterMesh = null;
      this.territoryOverlayMesh = null;
      this.territoryTex = null;
      this.territoryCanvas = null;
      this.territoryCtx = null;
      this._lastTerritoryVer = -1;
      this._lastSupplyVer = -1;
      this._lastSupplyNation = -1;
      this.civRoleMeshes = [];
      this.civCargoInst = null;
      this.mineNodesInst = null;
      this.farmPlotsInst = null;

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

      // DOM Labels Cache (Nation Nameplates, City Banners, Strategic Wargame Orbs, Convoy Badges, Production Site Badges)
      this._nationDom = [];
      this._cityDom = [];
      this._orbDomPool = [];
      this._convoyDomPool = [];
      this._prodDomPool = [];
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

      if (onProgress) onProgress(80, '实例化 9 座城邦建筑、石砌城墙与箭塔、城内活态平民与 3D 单兵...');
      this._buildBuildingPools();
      this._buildCityFortifications();
      this._buildInitialForest();
      this._buildSoldierLayers();
      this._buildCiviliansAndResourceSites();
      this._buildTerritoryOverlayMesh();
      this._initDomLabelPools();
      this._syncTerritoryVisuals();
      this._updateBuildingsLod(new THREE.Vector3(0, 900, 900), true);
      this._initialized = true;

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

    // ==================== 2. INTERCITY HIGHWAYS + 9 CITY-STATE URBAN COBBLESTONE ROADS (SEPARATED!) ====================
    _drapeRoadGroupToTerrain(netGroup) {
      const tmpMat = new THREE.Matrix4();
      const tmpPos = new THREE.Vector3();
      const tmpQuat = new THREE.Quaternion();
      const tmpScl = new THREE.Vector3();
      netGroup.traverse((obj) => {
        if (obj.isInstancedMesh) {
          for (let i = 0; i < obj.count; i++) {
            obj.getMatrixAt(i, tmpMat);
            tmpMat.decompose(tmpPos, tmpQuat, tmpScl);
            tmpPos.y += this.terrain.sampleHeight(tmpPos.x, tmpPos.z);
            tmpMat.compose(tmpPos, tmpQuat, tmpScl);
            obj.setMatrixAt(i, tmpMat);
          }
          obj.instanceMatrix.needsUpdate = true;
          obj.receiveShadow = true;
          obj.castShadow = false;
        } else if (obj.isMesh && obj.geometry && obj.geometry.attributes.position) {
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
    }

    _buildRoadGraphFromSegments(segs, prefix) {
      const nodes = [];
      const edges = [];
      const nodeMap = new Map();
      const getNode = (x, z) => {
        const k = `${Math.round(x * 0.5)},${Math.round(z * 0.5)}`;
        let id = nodeMap.get(k);
        if (id != null) return id;
        id = `${prefix}_${nodes.length}`;
        nodes.push({ id, x, z });
        nodeMap.set(k, id);
        return id;
      };
      const edgeSeen = new Set();
      for (let i = 0; i < segs.length; i++) {
        const r = segs[i];
        const a = getNode(r.ax, r.az);
        const b = getNode(r.bx, r.bz);
        if (a === b) continue;
        const ek = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (edgeSeen.has(ek)) continue;
        edgeSeen.add(ek);
        edges.push({
          a,
          b,
          width: r.fullW || (r.tier === 'major' ? 7.2 : (r.tier === 'arterial' ? 4.6 : 2.8)),
          type: r.isStonePaved ? 'flagstone' : 'dirt',
        });
      }
      return { nodes, edges };
    }

    _buildAllRoads() {
      const A = global.MedievalAssets;
      if (!A || !A.createRoadNetwork) return;

      // 1. Build EACH of the 9 City-States' internal cobblestone streets separately at `detail: 'medium'`
      //    (crisp Voronoi medieval flagstones inside city walls; eliminates highway gate weld distortion!)
      for (let ci = 0; ci < this.world.cities.length; ci++) {
        const city = this.world.cities[ci];
        if (!city.roads || !city.roads.length) continue;
        const graph = this._buildRoadGraphFromSegments(city.roads, `c${ci}`);
        if (!graph.edges.length) continue;
        const cityNet = A.createRoadNetwork(this.mats, graph, {
          yOffset: 0.19,
          detail: 'medium',
          scatterTransitionStones: true,
          scatterEdgeGrassTufts: false,
          seed: 7100 + ci * 97,
        });
        this._drapeRoadGroupToTerrain(cityNet);
        this.roadsGroup.add(cityNet);
      }

      // 2. Build the 15 Inter-City Stone Highways separately (draped cleanly across valleys & passes!)
      if (this.world.highwaySegments && this.world.highwaySegments.length > 0) {
        const hwGraph = this._buildRoadGraphFromSegments(this.world.highwaySegments, 'hw');
        if (hwGraph.edges.length > 0) {
          const hwNet = A.createRoadNetwork(this.mats, hwGraph, {
            yOffset: 0.15,
            detail: 'low',
            scatterTransitionStones: false,
            scatterEdgeGrassTufts: false,
            seed: 7077,
          });
          this._drapeRoadGroupToTerrain(hwNet);
          this.roadsGroup.add(hwNet);
        }
      }
    }

    // ==================== 3. SCULTA MEDIEVAL GLB ASSETS & SHARED BUILDING POOLS ====================
    async _loadScultaAssets(onProgress) {
      const usedTypes = new Set();
      for (let i = 0; i < this.world.allBuildings.length; i++) {
        usedTypes.add(this.world.allBuildings[i].typeId);
      }
      usedTypes.add('ent_trade_wagon');
      usedTypes.add('ent_ore_quarry_nodes');
      usedTypes.add('mil_frontier_outpost');
      usedTypes.add('mil_stone_keep');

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

    // ==================== 3B. V1.1 M3 BATCHED 3D STONE CITY WALLS, MERLONS, GATEHOUSES & CAPTURE RINGS ====================
    _buildCityFortifications() {
      const cities = this.world.cities || [];
      const stoneWallSegs = [];
      const rampartSegs = [];
      const merlons = [];
      const towers = [];
      const gates = [];

      for (let ci = 0; ci < cities.length; ci++) {
        const fort = cities[ci].fortification;
        if (!fort) continue;
        for (let s = 0; s < fort.wallSegs.length; s++) {
          const ws = fort.wallSegs[s];
          if (ws.style === 'rampart') rampartSegs.push(ws);
          else stoneWallSegs.push(ws);

          // Crenellation merlons spaced every 4.2m along outer parapet lip!
          const mCount = Math.max(1, Math.floor(ws.len / 4.2));
          const dx = ws.bx - ws.ax, dz = ws.bz - ws.az;
          for (let m = 0; m < mCount; m++) {
            const t = (m + 0.5) / mCount;
            const mx = ws.ax + dx * t + ws.nx * (ws.thickness * 0.34);
            const mz = ws.az + dz * t + ws.nz * (ws.thickness * 0.34);
            const my = this.terrain.sampleHeight(mx, mz) + ws.height;
            merlons.push({ x: mx, y: my, z: mz, rot: ws.rot, isRampart: ws.style === 'rampart' });
          }
        }
        for (let ti = 0; ti < fort.towers.length; ti++) towers.push(fort.towers[ti]);
        for (let gi = 0; gi < fort.gates.length; gi++) gates.push(fort.gates[gi]);
      }

      const d = this._dummy;
      const wallBox = new THREE.BoxGeometry(1, 1, 1);
      // Center Y shifted so box extends downward 3.2m below terrain (zero floating on slopes!)
      const buildWallBatch = (segs, mat) => {
        if (!segs.length) return null;
        const inst = new THREE.InstancedMesh(wallBox, mat, segs.length);
        for (let i = 0; i < segs.length; i++) {
          const ws = segs[i];
          const totalH = ws.height + 3.2;
          d.position.set(ws.mx, ws.y + ws.height * 0.5 - 1.6, ws.mz);
          d.rotation.set(0, ws.rot, 0);
          d.scale.set(ws.thickness, totalH, ws.len + 1.2);
          d.updateMatrix();
          inst.setMatrixAt(i, d.matrix);
        }
        inst.count = segs.length;
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = true;
        inst.receiveShadow = true;
        this.wallsGroup.add(inst);
        return inst;
      };

      const stoneWallMat = (this.mats && this.mats.towerStone) || new THREE.MeshStandardMaterial({ color: linColor(0xb8b1a3), roughness: 0.88 });
      const rampartMat = (this.mats && this.mats.foundationStone) || new THREE.MeshStandardMaterial({ color: linColor(0x9a8870), roughness: 0.92 });
      this.stoneWallInst = buildWallBatch(stoneWallSegs, stoneWallMat);
      this.rampartWallInst = buildWallBatch(rampartSegs, rampartMat);

      // Battlement merlon teeth (1 DrawCall!)
      if (merlons.length > 0) {
        const mGeo = new THREE.BoxGeometry(1.15, 1.45, 2.1);
        const mMat = (this.mats && this.mats.castleStoneTrim) || stoneWallMat;
        this.wallMerlonInst = new THREE.InstancedMesh(mGeo, mMat, merlons.length);
        for (let i = 0; i < merlons.length; i++) {
          const m = merlons[i];
          d.position.set(m.x, m.y + 0.65, m.z);
          d.rotation.set(0, m.rot, 0);
          d.scale.set(1, m.isRampart ? 0.78 : 1.0, 1);
          d.updateMatrix();
          this.wallMerlonInst.setMatrixAt(i, d.matrix);
        }
        this.wallMerlonInst.count = merlons.length;
        this.wallMerlonInst.instanceMatrix.needsUpdate = true;
        this.wallMerlonInst.receiveShadow = true;
        this.wallsGroup.add(this.wallMerlonInst);
      }

      // Flanking Gatehouse & Corner Watchtowers (reusing mil_frontier_outpost.glb LOD1!)
      if (towers.length > 0) {
        const twAsset = this.catalog && this.catalog.mil_frontier_outpost;
        const twGeo = twAsset && ((twAsset.lods[1] && twAsset.lods[1].solid) || twAsset.lods[0].solid);
        const twMat = twGeo ? this.matBldgSolid : stoneWallMat;
        this.wallTowerInst = new THREE.InstancedMesh(
          twGeo || new THREE.BoxGeometry(6.5, 14.5, 6.5).translate(0, 7.25, 0),
          twMat,
          towers.length
        );
        for (let i = 0; i < towers.length; i++) {
          const t = towers[i];
          const sc = t.isGateTower ? 0.92 : 0.78;
          d.position.set(t.x, t.y - 0.5, t.z);
          d.rotation.set(0, t.rot, 0);
          d.scale.set(sc, sc * 1.15, sc);
          d.updateMatrix();
          this.wallTowerInst.setMatrixAt(i, d.matrix);
        }
        this.wallTowerInst.count = towers.length;
        this.wallTowerInst.instanceMatrix.needsUpdate = true;
        this.wallTowerInst.castShadow = true;
        this.wallTowerInst.receiveShadow = true;
        this.wallsGroup.add(this.wallTowerInst);
      }

      // Overhead Stone Gate Arch Lintels + Dynamic Closed Gate Leaves (vanish cleanly when gate.breached === true!)
      this._allGates = gates;
      if (gates.length > 0) {
        const archMat = (this.mats && this.mats.castleStone) || stoneWallMat;
        this.gateArchInst = new THREE.InstancedMesh(wallBox, archMat, gates.length);
        for (let i = 0; i < gates.length; i++) {
          const g = gates[i];
          d.position.set(g.x, g.y + g.height - 1.2, g.z);
          d.rotation.set(0, g.rot, 0);
          d.scale.set(4.6, 2.8, g.width + 2.4);
          d.updateMatrix();
          this.gateArchInst.setMatrixAt(i, d.matrix);
        }
        this.gateArchInst.count = gates.length;
        this.gateArchInst.instanceMatrix.needsUpdate = true;
        this.wallsGroup.add(this.gateArchInst);

        const doorMat = (this.mats && this.mats.timberDark) || new THREE.MeshStandardMaterial({ color: linColor(0x3a2414), roughness: 0.85 });
        this.gateDoorInst = new THREE.InstancedMesh(wallBox, doorMat, gates.length);
        this.gateDoorInst.frustumCulled = false;
        this.wallsGroup.add(this.gateDoorInst);
        this._syncGateDoors();
      }

      // Glowing Cobblestone Street Capture Node Rings (shown cleanly when a city is under siege!)
      const ringGeo = new THREE.RingGeometry(8.5, 11.2, 24);
      ringGeo.rotateX(-Math.PI * 0.5);
      this.captureNodeRingInst = new THREE.InstancedMesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.86, side: THREE.DoubleSide, depthWrite: false }),
        64
      );
      this.captureNodeRingInst.count = 0;
      this.captureNodeRingInst.frustumCulled = false;
      this.captureNodeRingInst.renderOrder = 8;
      this.wallsGroup.add(this.captureNodeRingInst);

      // M4 + V1.1.3 Live HOI4 Frontline Sector Assignment Brackets, Tethers & Battlefront Arcs (1-DrawCall LineSegments!)
      const maxArcVerts = 2400;
      this.frontArcPosArr = new Float32Array(maxArcVerts * 3);
      this.frontArcColArr = new Float32Array(maxArcVerts * 3);
      const arcGeo = new THREE.BufferGeometry();
      arcGeo.setAttribute('position', new THREE.BufferAttribute(this.frontArcPosArr, 3));
      arcGeo.setAttribute('color', new THREE.BufferAttribute(this.frontArcColArr, 3));
      arcGeo.setDrawRange(0, 0);
      this.frontArcLine = new THREE.LineSegments(
        arcGeo,
        new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.90 })
      );
      this.frontArcLine.frustumCulled = false;
      this.frontArcLine.renderOrder = 8;
      this.arrowsOrdersGroup.add(this.frontArcLine);
    }

    _syncGateDoors() {
      if (!this.gateDoorInst || !this._allGates) return;
      const d = this._dummy;
      let cnt = 0;
      for (let i = 0; i < this._allGates.length; i++) {
        const g = this._allGates[i];
        if (g.breached) continue; // Breached gate opens a dramatic rubble gap!
        const doorH = Math.max(4.5, g.height - 2.4);
        d.position.set(g.x, g.y + doorH * 0.5 - 0.4, g.z);
        d.rotation.set(0, g.rot, 0);
        d.scale.set(1.6, doorH, g.width - 0.6);
        d.updateMatrix();
        this.gateDoorInst.setMatrixAt(cnt++, d.matrix);
      }
      this.gateDoorInst.count = cnt;
      this.gateDoorInst.instanceMatrix.needsUpdate = true;
    }

    _updateSiegeNodesAndFrontArcs(agl) {
      // 1. Update closed/breached gate doors whenever any gate changes state
      if (this.swarm && this.swarm.gateBreachedDirty) {
        this.swarm.gateBreachedDirty = false;
        this._syncGateDoors();
      }

      // 2. Render glowing street capture node rings in cities under siege
      if (this.captureNodeRingInst) {
        const d = this._dummy;
        const kHex = this.schema.KINGDOMS.map((k) => linColor(k.colorHex));
        let cnt = 0;
        for (let ci = 0; ci < this.sim.cities.length; ci++) {
          const c = this.sim.cities[ci];
          if (!c.underSiege && !c.anyGateBreached) continue;
          const fort = c.fortification;
          if (!fort || !fort.captureNodes) continue;
          for (let ni = 0; ni < fort.captureNodes.length && cnt < 64; ni++) {
            const nd = fort.captureNodes[ni];
            const y = this.terrain.sampleHeight(nd.x, nd.z) + 0.65;
            const sc = nd.isCore ? 1.35 : 0.95;
            d.position.set(nd.x, y, nd.z);
            d.rotation.set(0, 0, 0);
            d.scale.set(sc, 1, sc);
            d.updateMatrix();
            this.captureNodeRingInst.setMatrixAt(cnt, d.matrix);
            this.captureNodeRingInst.setColorAt(cnt, kHex[nd.ownerNation] || kHex[0]);
            cnt++;
          }
        }
        this.captureNodeRingInst.count = cnt;
        this.captureNodeRingInst.visible = cnt > 0;
        if (cnt > 0) {
          this.captureNodeRingInst.instanceMatrix.needsUpdate = true;
          if (this.captureNodeRingInst.instanceColor) this.captureNodeRingInst.instanceColor.needsUpdate = true;
        }
      }

      // 3. Render HOI4 Frontline Sector Assignment Brackets, Orb-to-Sector Tethers & Tactical Battlefront Arcs (1 DrawCall!)
      if (this.frontArcLine) {
        let verts = 0;
        const maxV = (this.frontArcPosArr.length / 3) - 8;
        const pos = this.frontArcPosArr;
        const col = this.frontArcColArr;
        const kRgb = this.schema.KINGDOMS.map((k) => [k.colorRgb[0] / 255, k.colorRgb[1] / 255, k.colorRgb[2] / 255]);
        const pushSeg = (x0, y0, z0, x1, y1, z1, r, g, b) => {
          if (verts + 2 > maxV) return;
          const p = verts * 3;
          pos[p] = x0; pos[p + 1] = y0; pos[p + 2] = z0;
          pos[p + 3] = x1; pos[p + 4] = y1; pos[p + 5] = z1;
          col[p] = r; col[p + 1] = g; col[p + 2] = b;
          col[p + 3] = r; col[p + 4] = g; col[p + 5] = b;
          verts += 2;
        };

        for (let ai = 0; ai < this.sim.armies.length; ai++) {
          const a = this.sim.armies[ai];
          if (!a || a.liveCount < 25) continue;
          const rgb = kRgb[a.kingdomId];
          const isSel = a.id === this.selectedArmyId;
          const brR = isSel ? 1.0 : Math.min(1.0, rgb[0] * 1.15 + 0.15);
          const brG = isSel ? 0.96 : Math.min(1.0, rgb[1] * 1.15 + 0.15);
          const brB = isSel ? 0.55 : Math.min(1.0, rgb[2] * 1.15 + 0.15);

          // A. HOI4 Assigned Frontline Sector Strip + End-Cap Brackets + Army-to-Sector Tether!
          if (this.showFrontlines && a.order === 'frontline' && a.frontSectorPts && a.frontSectorPts.length >= 2) {
            const pts = a.frontSectorPts;
            const yLift = 2.0 + smoothstep(300, 1400, agl) * 3.0;
            for (let k = 0; k < pts.length - 1; k++) {
              const x0 = pts[k][0], z0 = pts[k][1];
              const x1 = pts[k + 1][0], z1 = pts[k + 1][1];
              pushSeg(x0, this.terrain.sampleHeight(x0, z0) + yLift, z0, x1, this.terrain.sampleHeight(x1, z1) + yLift, z1, brR, brG, brB);
            }
            // Crisp perpendicular HOI4 sector boundary end-caps (`|===|`)
            if (a.frontPostCount > 0) {
              const capLen = 14.0;
              const drawCap = (px, pz, nx, nz) => {
                const y = this.terrain.sampleHeight(px, pz) + yLift;
                pushSeg(px - nx * capLen * 0.6, y, pz - nz * capLen * 0.6, px + nx * capLen * 0.4, y, pz + nz * capLen * 0.4, 1.0, 0.95, 0.72);
              };
              drawCap(pts[0][0], pts[0][1], a.frontNormX[0], a.frontNormZ[0]);
              drawCap(pts[pts.length - 1][0], pts[pts.length - 1][1], a.frontNormX[a.frontPostCount - 1], a.frontNormZ[a.frontPostCount - 1]);
            }
            // Tether from army centroid to assigned frontline sector midpoint when marching up!
            const distMid = Math.hypot(a.frontSectorMidX - a.x, a.frontSectorMidZ - a.z);
            if (distMid > 55) {
              pushSeg(
                a.x, this.terrain.sampleHeight(a.x, a.z) + yLift + 1.0, a.z,
                a.frontSectorMidX, this.terrain.sampleHeight(a.frontSectorMidX, a.frontSectorMidZ) + yLift + 1.0, a.frontSectorMidZ,
                brR, brG, brB
              );
            }
          }

          // B. Open-field DEPLOY / ENGAGE dynamic battlefront arc
          if (agl < 980 && (a.stance === 'DEPLOY' || a.stance === 'ENGAGE') && a.frontSpanM > 14) {
            const fPts = a.frontPts;
            for (let k = 0; k < 8; k++) {
              const x0 = fPts[k * 2], z0 = fPts[k * 2 + 1];
              const x1 = fPts[(k + 1) * 2], z1 = fPts[(k + 1) * 2 + 1];
              pushSeg(x0, this.terrain.sampleHeight(x0, z0) + 1.6, z0, x1, this.terrain.sampleHeight(x1, z1) + 1.6, z1, rgb[0], rgb[1], rgb[2]);
            }
          }
        }
        this.frontArcLine.geometry.attributes.position.needsUpdate = true;
        this.frontArcLine.geometry.attributes.color.needsUpdate = true;
        this.frontArcLine.geometry.setDrawRange(0, verts);
      }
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

    // ==================== 5. PARADOX (EU4 × HOI4) HIGH-RES DRAPED POLITICAL MAP & DUAL-COLOR FRONTLINES ====================
    _buildTerritoryOverlayMesh() {
      const size = this.terrain.worldSizeM;
      // Exact 144x144 grid match with terrainMesh -> ZERO z-fighting, ZERO floating over mountain ridges!
      const segs = 144;
      const geo = new THREE.PlaneGeometry(size, size, segs, segs);
      geo.rotateX(-Math.PI * 0.5);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        pos.setY(i, this.terrain.sampleHeight(pos.getX(i), pos.getZ(i)) + 0.34);
      }
      geo.computeVertexNormals();

      // Upgraded 1024x1024 high-res draped canvas (3.5m/px!) + 120x120 inner-glow scratch buffer
      this.territoryCanvas = document.createElement('canvas');
      this.territoryCanvas.width = 1024;
      this.territoryCanvas.height = 1024;
      this.territoryCtx = this.territoryCanvas.getContext('2d');

      this._glowCanvas = document.createElement('canvas');
      this._glowCanvas.width = 120;
      this._glowCanvas.height = 120;
      this._glowCtx = this._glowCanvas.getContext('2d');
      this._glowImgData = this._glowCtx.createImageData(120, 120);

      this.territoryTex = new THREE.CanvasTexture(this.territoryCanvas);
      this.territoryTex.encoding = THREE.sRGBEncoding;
      this.territoryTex.minFilter = THREE.LinearMipmapLinearFilter;
      this.territoryTex.magFilter = THREE.LinearFilter;
      this.territoryTex.anisotropy = 4;

      this.territoryOverlayMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        map: this.territoryTex,
        transparent: true,
        opacity: 0.90,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -2,
      }));
      this.territoryOverlayMesh.renderOrder = 3;
      this.territoryGroup.add(this.territoryOverlayMesh);

      this.borderLinesGroup = new THREE.Group();
      this.territoryGroup.add(this.borderLinesGroup);

      this._arrowUniformTime = { value: 0 };
    }

    /** Build subdivided terrain-hugging offset dual-side ribbon for HOI4 Frontlines (never floats or clips!) */
    _createOffsetFrontlineMesh(dualChains, sideSign, offsetM, widthM, yLift, nationColorGetter, opacity, renderOrder) {
      const positions = [];
      const colors = [];
      const halfW = widthM * 0.5;
      const tmpC = new THREE.Color();

      for (let ci = 0; ci < dualChains.length; ci++) {
        const ch = dualChains[ci];
        const pts = ch.pts;
        const n = pts.length;
        if (n < 2) continue;
        const hex = nationColorGetter(ch);
        tmpC.set(hex).convertSRGBToLinear();

        // Precompute offset polyline vertices along left normal (sideSign = +1 -> nationA, -1 -> nationB)
        const offPts = [];
        for (let i = 0; i < n; i++) {
          const pPrev = pts[i > 0 ? i - 1 : (ch.closed ? n - 1 : 0)];
          const pNext = pts[i < n - 1 ? i + 1 : (ch.closed ? 0 : n - 1)];
          const dx = pNext[0] - pPrev[0], dz = pNext[1] - pPrev[1];
          const len = Math.hypot(dx, dz) || 1;
          const nx = (-dz / len) * sideSign;
          const nz = (dx / len) * sideSign;
          offPts.push([pts[i][0] + nx * offsetM, pts[i][1] + nz * offsetM]);
        }

        const segCount = ch.closed ? n : (n - 1);
        let distAccum = 0;
        for (let i = 0; i < segCount; i++) {
          const a = offPts[i];
          const b = offPts[(i + 1) % n];
          const dx = b[0] - a[0], dz = b[1] - a[1];
          const segLen = Math.hypot(dx, dz);
          if (segLen < 0.5) continue;
          const nx = (-dz / segLen) * halfW;
          const nz = (dx / segLen) * halfW;
          // Subdivide every ~12m so ribbon hugs slopes tightly + create crisp HOI4 dash cadence!
          const sub = Math.max(1, Math.ceil(segLen / 12.0));
          for (let s = 0; s < sub; s++) {
            const t0 = s / sub, t1 = (s + 1) / sub;
            const subLen = segLen / sub;
            // HOI4 bold dash pattern (18m solid, 7m crisp break)
            const phase = (distAccum % 25.0);
            distAccum += subLen;
            if (phase > 18.5) continue;

            const x0 = a[0] + dx * t0, z0 = a[1] + dz * t0;
            const x1 = a[0] + dx * t1, z1 = a[1] + dz * t1;
            const y0 = this.terrain.sampleHeight(x0, z0) + yLift;
            const y1 = this.terrain.sampleHeight(x1, z1) + yLift;
            positions.push(
              x0 + nx, y0, z0 + nz, x0 - nx, y0, z0 - nz, x1 + nx, y1, z1 + nz,
              x0 - nx, y0, z0 - nz, x1 - nx, y1, z1 - nz, x1 + nx, y1, z1 + nz
            );
            for (let v = 0; v < 6; v++) colors.push(tmpC.r, tmpC.g, tmpC.b);
          }
        }
      }
      if (!positions.length) return null;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }));
      mesh.renderOrder = renderOrder || 6;
      return mesh;
    }

    _syncTerritoryVisuals() {
      if (!this.territoryCtx || !this.borderLinesGroup) return;
      const terr = this.world.territory;
      const supplyNation = this.sim.playerKingdomId >= 0 ? this.sim.playerKingdomId : 0;
      const needSupplyRedraw = this.showSupplyHeatmap && (terr.supplyVersion !== this._lastSupplyVer || supplyNation !== this._lastSupplyNation);
      if (terr.version === this._lastTerritoryVer && !needSupplyRedraw) return;
      this._lastTerritoryVer = terr.version;
      this._lastSupplyVer = terr.supplyVersion;
      this._lastSupplyNation = supplyNation;

      // 1. Paint EU4 / Vic3 Inner-Glow Political Map OR HOI4 Spatial Supply Heatmap onto 1024x1024 Terrain-Draped Canvas!
      const ctx = this.territoryCtx;
      const S = 1024;
      const scale = S / this.terrain.worldSizeM;
      const half = this.terrain.halfM;
      ctx.clearRect(0, 0, S, S);

      if (this.showSupplyHeatmap && terr.supplyField && terr.supplyField[supplyNation]) {
        // ===== V1.1 HOI4 HIGH-CONTRAST SPATIAL SUPPLY HEATMAP MODE =====
        const dim = terr.dim;
        const sup = terr.supplyField[supplyNation];
        const blk = terr.supplyBlocked[supplyNation];
        const data = this._glowImgData.data;
        for (let i = 0; i < dim * dim; i++) {
          const p4 = i * 4;
          if (!terr.passableMask[i]) {
            data[p4] = 0; data[p4 + 1] = 0; data[p4 + 2] = 0; data[p4 + 3] = 0;
            continue;
          }
          const v = sup[i];
          if (blk && blk[i]) {
            // Hostile interdiction / severed corridor: vivid magenta-crimson warning!
            data[p4] = 239; data[p4 + 1] = 28; data[p4 + 2] = 68; data[p4 + 3] = 235;
          } else if (v >= 0.60) {
            // Well-supplied: vivid HOI4 teal-cyan emerald (pops clearly over grass!)
            const t = clamp((v - 0.60) / 0.40, 0, 1);
            data[p4] = Math.round(14 + (1 - t) * 28);
            data[p4 + 1] = Math.round(196 + t * 44);
            data[p4 + 2] = Math.round(168 + t * 56);
            data[p4 + 3] = 212;
          } else if (v >= 0.20) {
            // Strained supply: bright HOI4 amber-yellow!
            const t = (v - 0.20) / 0.40;
            data[p4] = 248;
            data[p4 + 1] = Math.round(126 + t * 92);
            data[p4 + 2] = 18;
            data[p4 + 3] = 205;
          } else if (v > 0.01) {
            // Critical low supply: bright crimson!
            data[p4] = 225; data[p4 + 1] = 42; data[p4 + 2] = 42; data[p4 + 3] = 195;
          } else {
            // Out of supply / unreached: dark crimson wash
            data[p4] = 153; data[p4 + 1] = 27; data[p4 + 2] = 27; data[p4 + 3] = 128;
          }
        }
        this._glowCtx.putImageData(this._glowImgData, 0, 0);
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(this._glowCanvas, 0, 0, S, S);

        // Highlight Stone Supply Highways & Hub -> Frontline Supply Flow Arrows!
        ctx.strokeStyle = 'rgba(255, 251, 235, 0.92)';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        for (let i = 0; i < this.world.highways.length; i++) {
          const pts = this.world.highways[i].pts;
          if (pts.length < 2) continue;
          ctx.beginPath();
          ctx.moveTo((pts[0][0] + half) * scale, (pts[0][1] + half) * scale);
          for (let j = 1; j < pts.length; j++) ctx.lineTo((pts[j][0] + half) * scale, (pts[j][1] + half) * scale);
          ctx.stroke();
        }

        // Draw Supply Hub Rings on friendly unbesieged cities + flow arrows to friendly armies
        const hubs = this.sim.cities.filter((c) => c.kingdomId === supplyNation && !c.underSiege);
        for (let i = 0; i < hubs.length; i++) {
          const h = hubs[i];
          const hx = (h.x + half) * scale, hz = (h.z + half) * scale;
          ctx.beginPath();
          ctx.arc(hx, hz, h.role === 'capital' ? 22 : 16, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(16,185,129,0.58)';
          ctx.fill();
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 3.8;
          ctx.stroke();
        }
        for (let i = 0; i < this.sim.armies.length; i++) {
          const a = this.sim.armies[i];
          if (a.kingdomId !== supplyNation || a.liveCount <= 0 || !hubs.length) continue;
          let bestH = hubs[0], bestD = Infinity;
          for (let j = 0; j < hubs.length; j++) {
            const d = Math.hypot(hubs[j].x - a.x, hubs[j].z - a.z);
            if (d < bestD) { bestD = d; bestH = hubs[j]; }
          }
          const x0 = (bestH.x + half) * scale, z0 = (bestH.z + half) * scale;
          const x1 = (a.x + half) * scale, z1 = (a.z + half) * scale;
          ctx.strokeStyle = a.isSupplyCut ? '#fecaca' : (a.localSupply >= 0.6 ? '#ffffff' : '#fde047');
          ctx.lineWidth = 4.0;
          ctx.setLineDash([12, 6]);
          ctx.beginPath();
          ctx.moveTo(x0, z0);
          ctx.lineTo(x1, z1);
          ctx.stroke();
        }
        ctx.restore();

        // Update texture and clear 3D frontline accents so Supply Heatmap stays crystal clear!
        this.territoryTex.needsUpdate = true;
        while (this.borderLinesGroup.children.length > 0) {
          const ch = this.borderLinesGroup.children[0];
          this.borderLinesGroup.remove(ch);
          if (ch.geometry) ch.geometry.dispose();
          if (ch.material) ch.material.dispose();
        }
        return;
      } else if (this.showNationBorders && terr.borderDist) {
        // 1A. EU4 / Vic3 Inner-Glow Gradient Shading (borderDist 0..6 cells: vivid near border -> whisper-light interior!)
        const dim = terr.dim;
        const data = this._glowImgData.data;
        const kRgbs = this.schema.KINGDOMS.map((k) => k.colorRgb);
        // Smooth EU4/Vic3 alpha curve: border edge rich, deep heartland crystal-clear (0.07)!
        const alphaLut = [0.64, 0.40, 0.24, 0.14, 0.10, 0.08, 0.07];
        for (let i = 0; i < dim * dim; i++) {
          const n = terr.nationOwner[i];
          const p4 = i * 4;
          if (n < 0 || !terr.passableMask[i]) {
            data[p4] = 0; data[p4 + 1] = 0; data[p4 + 2] = 0; data[p4 + 3] = 0;
          } else {
            const rgb = kRgbs[n];
            const d = terr.borderDist[i];
            const a = d < alphaLut.length ? alphaLut[d] : 0.07;
            data[p4] = rgb[0];
            data[p4 + 1] = rgb[1];
            data[p4 + 2] = rgb[2];
            data[p4 + 3] = Math.round(a * 255);
          }
        }
        this._glowCtx.putImageData(this._glowImgData, 0, 0);
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(this._glowCanvas, 0, 0, S, S);
        ctx.restore();
      }

      const strokeChains = (chains, strokeStyle, lineW, dash) => {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (dash) ctx.setLineDash(dash);
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = lineW || 2;
        for (let i = 0; i < chains.length; i++) {
          const pts = chains[i].pts;
          if (pts.length < 2) continue;
          ctx.beginPath();
          ctx.moveTo((pts[0][0] + half) * scale, (pts[0][1] + half) * scale);
          for (let j = 1; j < pts.length; j++) {
            ctx.lineTo((pts[j][0] + half) * scale, (pts[j][1] + half) * scale);
          }
          if (chains[i].closed) ctx.closePath();
          ctx.stroke();
        }
        ctx.restore();
      };

      const fillChains = (chains, fillStyle) => {
        ctx.save();
        ctx.fillStyle = fillStyle;
        for (let i = 0; i < chains.length; i++) {
          const pts = chains[i].pts;
          if (pts.length < 3) continue;
          ctx.beginPath();
          ctx.moveTo((pts[0][0] + half) * scale, (pts[0][1] + half) * scale);
          for (let j = 1; j < pts.length; j++) {
            ctx.lineTo((pts[j][0] + half) * scale, (pts[j][1] + half) * scale);
          }
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      };

      // 1B. SEPARATE Gemini01-Style City Urban Ranges (deeper city fill + crisp solid bright urban perimeter around each city's walls/farms/mines!)
      //     Clearly separated from wider National Territory Range (`nationPolys`)!
      if (this.showCityBorders) {
        if (terr.domesticCityBorders) {
          strokeChains(terr.domesticCityBorders, 'rgba(248,238,208,0.40)', 1.5, [7, 8]);
        }
        if (terr.cityUrbanPolys) {
          for (let ci = 0; ci < this.sim.cities.length; ci++) {
            const chains = terr.cityUrbanPolys[ci];
            if (!chains || !chains.length) continue;
            const city = this.sim.cities[ci];
            const kd = this.schema.KINGDOMS[city.kingdomId];
            if (!kd) continue;
            // Deeper Gemini01 urban core fill (clearly richer than outer 0.07 national countryside!)
            fillChains(chains, `rgba(${kd.colorRgb[0]},${kd.colorRgb[1]},${kd.colorRgb[2]},0.28)`);
            // Crisp double-ring urban city contour (outer ink + bright inner gold/faction rim!)
            strokeChains(chains, 'rgba(10,15,28,0.74)', 4.2, null);
            strokeChains(chains, city.role === 'capital' ? '#fef08a' : kd.colorLight, city.role === 'capital' ? 2.4 : 1.9, null);
          }
        }
      }

      // 1C. Crisp EU4 Dual-Layer National Borders (outer dark faction ink + inner luminous trim!)
      if (this.showNationBorders) {
        for (let n = 0; n < this.schema.KINGDOMS.length; n++) {
          const kd = this.schema.KINGDOMS[n];
          strokeChains(terr.nationPolys[n], kd.colorDark, 4.6, null);
          strokeChains(terr.nationPolys[n], kd.colorHex, 2.8, null);
          strokeChains(terr.nationPolys[n], kd.colorLight, 1.2, null);
        }
      }

      // 1D. HOI4 Directed Dual-Color Confrontation Frontlines on the 1024x1024 draped map!
      if (this.showFrontlines && terr.dualFrontlines && terr.dualFrontlines.length > 0) {
        const drawOffsetSide = (pts, closed, sideSign, offsetM, colorHex, lightHex) => {
          const n = pts.length;
          if (n < 2) return;
          const off = [];
          for (let i = 0; i < n; i++) {
            const pPrev = pts[i > 0 ? i - 1 : (closed ? n - 1 : 0)];
            const pNext = pts[i < n - 1 ? i + 1 : (closed ? 0 : n - 1)];
            const dx = pNext[0] - pPrev[0], dz = pNext[1] - pPrev[1];
            const len = Math.hypot(dx, dz) || 1;
            const nx = (-dz / len) * sideSign;
            const nz = (dx / len) * sideSign;
            off.push([(pts[i][0] + nx * offsetM + half) * scale, (pts[i][1] + nz * offsetM + half) * scale]);
          }
          ctx.save();
          ctx.lineCap = 'butt';
          ctx.lineJoin = 'round';
          // Bold faction battlefront line
          ctx.strokeStyle = colorHex;
          ctx.lineWidth = 3.2;
          ctx.setLineDash([9, 4]);
          ctx.beginPath();
          ctx.moveTo(off[0][0], off[0][1]);
          for (let i = 1; i < off.length; i++) ctx.lineTo(off[i][0], off[i][1]);
          if (closed) ctx.closePath();
          ctx.stroke();
          // Crisp highlight inner core
          ctx.strokeStyle = lightHex;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
        };

        // Dark central no-man's-land seam between the two hostile lines
        strokeChains(terr.dualFrontlines, 'rgba(10,15,28,0.88)', 2.4, null);
        for (let fi = 0; fi < terr.dualFrontlines.length; fi++) {
          const fl = terr.dualFrontlines[fi];
          const kdA = this.schema.KINGDOMS[fl.nationA];
          const kdB = this.schema.KINGDOMS[fl.nationB];
          if (!kdA || !kdB) continue;
          drawOffsetSide(fl.pts, fl.closed, +1, 6.2, kdA.colorHex, kdA.colorLight);
          drawOffsetSide(fl.pts, fl.closed, -1, 6.2, kdB.colorHex, kdB.colorLight);
        }
      }

      this.territoryTex.needsUpdate = true;

      // 2. Rebuild Slim Terrain-Hugging 3D HOI4 Dual-Color Frontline Accents (NO chunky 14m plastic borders!)
      while (this.borderLinesGroup.children.length > 0) {
        const ch = this.borderLinesGroup.children[0];
        this.borderLinesGroup.remove(ch);
        if (ch.geometry) ch.geometry.dispose();
        if (ch.material) ch.material.dispose();
      }

      if (this.showFrontlines && terr.dualFrontlines && terr.dualFrontlines.length > 0) {
        const sideA = this._createOffsetFrontlineMesh(
          terr.dualFrontlines, +1, 5.8, 3.8, 0.56,
          (fl) => this.schema.KINGDOMS[fl.nationA].colorHex, 0.90, 6
        );
        const sideB = this._createOffsetFrontlineMesh(
          terr.dualFrontlines, -1, 5.8, 3.8, 0.56,
          (fl) => this.schema.KINGDOMS[fl.nationB].colorHex, 0.90, 6
        );
        if (sideA) { sideA.name = 'hoi4_frontline_a'; this.borderLinesGroup.add(sideA); }
        if (sideB) { sideB.name = 'hoi4_frontline_b'; this.borderLinesGroup.add(sideB); }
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
            float baseSize = aType > 1.5 ? 2750.0 : (aType > 0.5 ? 2150.0 : 2300.0);
            float pxSize = (baseSize / max(120.0, -mvPosition.z)) * uPixelRatio;
            gl_PointSize = clamp(pxSize, 3.8, 14.5);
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

    // ==================== 6B. V1.1 LIVE CITY CIVILIANS, SUBURBAN ORE MINES & WHEAT PLOTS (<=6 EXTRA DRAWCALLS!) ====================
    _buildCiviliansAndResourceSites() {
      const G = global.Geom;
      const mkBox = (w, h, d, x, y, z, col) => G
        ? G.box(w, h, d, x, y, z, col)
        : new THREE.BoxGeometry(w, h, d).translate(x, y, z);
      const merge = (arr) => G ? G.merge(arr) : arr[0];

      const civMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        map: global.Pixel ? global.Pixel.noise() : null,
        flatShading: true,
      });

      const roleSpecs = [
        // 0: farmer (straw hat + ochre tunic + scythe/hoe)
        { shirt: '#d97706', pants: '#78350f', hat: '#e8c85a', hatW: 0.78, hatH: 0.16, tool: '#a16207', toolH: 1.25 },
        // 1: miner (iron helmet + slate tunic + pickaxe)
        { shirt: '#64748b', pants: '#334155', hat: '#475569', hatW: 0.56, hatH: 0.24, tool: '#cbd5e1', toolH: 1.05 },
        // 2: blacksmith (crimson apron + soot hair + heavy forge hammer)
        { shirt: '#991b1b', pants: '#27272a', hat: '#3f3f46', hatW: 0.50, hatH: 0.20, tool: '#94a3b8', toolH: 0.85 },
        // 3: fletcher/hunter (forest green hood + bow)
        { shirt: '#15803d', pants: '#44403c', hat: '#166534', hatW: 0.54, hatH: 0.26, tool: '#b45309', toolH: 1.32 },
        // 4: herder (warm tan vest + staff)
        { shirt: '#b45309', pants: '#57534e', hat: '#713f12', hatW: 0.62, hatH: 0.18, tool: '#92400e', toolH: 1.45 },
        // 5: porter (linen vest + cap)
        { shirt: '#a8a29e', pants: '#57534e', hat: '#78716c', hatW: 0.54, hatH: 0.18, tool: null, toolH: 0 },
      ];

      this.civRoleMeshes = roleSpecs.map((sp) => {
        const parts = [
          mkBox(0.42, 0.66, 0.30, 0, 0.33, 0, sp.pants),
          mkBox(0.58, 0.72, 0.36, 0, 1.02, 0, sp.shirt),
          mkBox(0.44, 0.44, 0.44, 0, 1.60, 0, '#f1c7a5'),
          mkBox(sp.hatW, sp.hatH, sp.hatW, 0, 1.88, 0, sp.hat),
        ];
        if (sp.tool) {
          parts.push(mkBox(0.09, sp.toolH, 0.09, 0.40, 1.08, 0.24, sp.tool));
        }
        const geo = merge(parts);
        const inst = new THREE.InstancedMesh(geo, civMat, 200);
        inst.count = 0;
        inst.frustumCulled = false;
        this.civiliansGroup.add(inst);
        return inst;
      });

      // Shared carried resource bundle in civilian hands (1 DrawCall for wheat/ore/swords/arrows!)
      const cargoGeo = new THREE.BoxGeometry(0.58, 0.44, 0.62);
      this.civCargoInst = new THREE.InstancedMesh(
        cargoGeo,
        new THREE.MeshLambertMaterial({ color: 0xffffff }),
        380
      );
      this.civCargoInst.count = 0;
      this.civCargoInst.frustumCulled = false;
      this.civiliansGroup.add(this.civCargoInst);

      // Suburban Iron/Stone Ore Quarry Outcrops (`ent_ore_quarry_nodes.glb`, 1 DrawCall across all 9 cities!)
      const allMines = [];
      const allFarms = [];
      for (let ci = 0; ci < this.world.cities.length; ci++) {
        const c = this.world.cities[ci];
        if (c.mineSites) c.mineSites.forEach((m) => allMines.push(m));
        if (c.farmPlots) c.farmPlots.forEach((f) => allFarms.push(f));
      }

      const d = this._dummy;
      if (allMines.length > 0) {
        const mineAsset = this.catalog && this.catalog.ent_ore_quarry_nodes;
        const mineGeo = mineAsset && ((mineAsset.lods[1] && mineAsset.lods[1].solid) || mineAsset.lods[0].solid);
        const mineMat = mineGeo ? this.matBldgSolid : (this.mats.rock || this.matPlinth);
        this.mineNodesInst = new THREE.InstancedMesh(
          mineGeo || new THREE.DodecahedronGeometry(3.8, 1),
          mineMat,
          allMines.length
        );
        for (let i = 0; i < allMines.length; i++) {
          const m = allMines[i];
          d.position.set(m.x, m.y - 0.15, m.z);
          d.rotation.set(0, m.rot || 0, 0);
          d.scale.set(1.35, 1.35, 1.35);
          d.updateMatrix();
          this.mineNodesInst.setMatrixAt(i, d.matrix);
        }
        this.mineNodesInst.count = allMines.length;
        this.mineNodesInst.instanceMatrix.needsUpdate = true;
        this.mineNodesInst.receiveShadow = true;
        this.buildingsGroup.add(this.mineNodesInst);
      }

      // V1.1.2 Rich 3D Furrowed Golden Medieval Wheat Fields + Haystacks + Timber Fences (1 DrawCall!)
      if (allFarms.length > 0) {
        const farmParts = [
          // Dark plowed fertile earth base
          mkBox(19.6, 0.48, 15.0, 0, 0.12, 0, '#5a3e22'),
        ];
        // 6 parallel golden ripe wheat crop ridges separated by plowed furrows
        const rowColors = ['#eab308', '#d9a429', '#f2c138', '#d49e24', '#eab308', '#e0ac2b'];
        for (let r = 0; r < 6; r++) {
          const rz = -5.4 + r * 2.16;
          farmParts.push(mkBox(16.8, 1.08, 1.32, -0.4, 0.72, rz, rowColors[r]));
        }
        // Bundled golden haystack at corner + cap
        farmParts.push(mkBox(2.5, 1.9, 2.5, 7.6, 1.15, -5.0, '#f3cc54'));
        farmParts.push(mkBox(1.8, 1.0, 1.8, 7.6, 2.35, -5.0, '#fde047'));
        // Timber corner fence posts & low rails framing the wheat plot
        const postPos = [
          [-9.5, -7.2], [0, -7.2], [9.5, -7.2],
          [-9.5,  7.2], [0,  7.2], [9.5,  7.2],
          [-9.5, 0], [9.5, 0],
        ];
        for (let p = 0; p < postPos.length; p++) {
          farmParts.push(mkBox(0.36, 1.65, 0.36, postPos[p][0], 0.85, postPos[p][1], '#6b4423'));
        }
        farmParts.push(mkBox(19.2, 0.22, 0.18, 0, 1.25, -7.2, '#7c512c'));
        farmParts.push(mkBox(19.2, 0.22, 0.18, 0, 1.25,  7.2, '#7c512c'));
        farmParts.push(mkBox(0.18, 0.22, 14.5, -9.5, 1.25, 0, '#7c512c'));
        farmParts.push(mkBox(0.18, 0.22, 14.5,  9.5, 1.25, 0, '#7c512c'));

        const plotGeo = merge(farmParts);
        this.farmPlotsInst = new THREE.InstancedMesh(plotGeo, civMat, allFarms.length);
        for (let i = 0; i < allFarms.length; i++) {
          const fp = allFarms[i];
          d.position.set(fp.x, fp.y - 0.05, fp.z);
          d.rotation.set(0, fp.rot || 0, 0);
          d.scale.set(1, 1, 1);
          d.updateMatrix();
          this.farmPlotsInst.setMatrixAt(i, d.matrix);
        }
        this.farmPlotsInst.count = allFarms.length;
        this.farmPlotsInst.instanceMatrix.needsUpdate = true;
        this.farmPlotsInst.receiveShadow = true;
        this.buildingsGroup.add(this.farmPlotsInst);
      }
    }

    _updateCiviliansVisuals(camera, agl) {
      const civSys = this.sim && this.sim.civilians;
      if (!civSys || !this.civRoleMeshes.length) return;

      // V1.1.2 Keep live producing civilians clearly visible all the way up to fortress overview zoom (AGL < 680m)!
      const showCivs = agl < 680;
      const counts = [0, 0, 0, 0, 0, 0];
      let cargoCnt = 0;

      if (showCivs) {
        const camPos = camera.position;
        const maxR2 = 760 * 760;
        const civScale = clamp(1.70 + smoothstep(130, 500, agl) * 1.45, 1.70, 3.15);
        const cargoScale = civScale * 0.92;
        const d = this._dummy;
        const col = this._tmpCol;
        const cargoColors = { food: 0xfacc15, ore: 0x94a3b8, sword: 0xf8fafc, bow: 0x38bdf8, horse: 0xb45309 };

        for (let i = 0; i < civSys.civilians.length; i++) {
          const c = civSys.civilians[i];
          if (!c.active) continue;
          const dx = c.x - camPos.x, dz = c.z - camPos.z;
          if (dx * dx + dz * dz > maxR2) continue;
          const y = this.terrain.sampleHeight(c.x, c.z);
          this._tmpSphere.center.set(c.x, y + 1.2, c.z);
          if (!this._frustum.intersectsSphere(this._tmpSphere)) continue;

          const ri = c.roleIdx;
          const slot = counts[ri];
          if (slot >= 200) continue;
          const bob = Math.abs(Math.sin(c.phase)) * (c.state === 'work_src' ? 0.22 : 0.34);
          d.position.set(c.x, y + bob, c.z);
          d.rotation.set(0, c.heading, 0);
          d.scale.set(civScale, civScale, civScale);
          d.updateMatrix();
          this.civRoleMeshes[ri].setMatrixAt(slot, d.matrix);
          counts[ri]++;

          if (c.carrying && cargoCnt < 380) {
            const fx = Math.sin(c.heading) * (0.52 * civScale);
            const fz = Math.cos(c.heading) * (0.52 * civScale);
            d.position.set(c.x + fx, y + 1.05 * civScale + bob, c.z + fz);
            d.rotation.set(0, c.heading, 0);
            d.scale.set(cargoScale, cargoScale, cargoScale);
            d.updateMatrix();
            this.civCargoInst.setMatrixAt(cargoCnt, d.matrix);
            col.setHex(cargoColors[c.carryGood] || 0xfacc15).convertSRGBToLinear();
            this.civCargoInst.setColorAt(cargoCnt, col);
            cargoCnt++;
          }
        }
      }

      for (let r = 0; r < this.civRoleMeshes.length; r++) {
        this.civRoleMeshes[r].count = counts[r];
        this.civRoleMeshes[r].visible = counts[r] > 0;
        if (counts[r] > 0) this.civRoleMeshes[r].instanceMatrix.needsUpdate = true;
      }
      if (this.civCargoInst) {
        this.civCargoInst.count = cargoCnt;
        this.civCargoInst.visible = cargoCnt > 0;
        if (cargoCnt > 0) {
          this.civCargoInst.instanceMatrix.needsUpdate = true;
          if (this.civCargoInst.instanceColor) this.civCargoInst.instanceColor.needsUpdate = true;
        }
      }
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

      // Pool of 18 Persistent White-Cross Supply Wagon Badges (v9.51.0 3-bar: Green HP / Yellow Org / Purple Cargo!)
      this._convoyDomPool = [];
      for (let i = 0; i < 18; i++) {
        const el = document.createElement('div');
        el.className = 'map-convoy-badge';
        el.style.display = 'none';
        this.labelsContainer.appendChild(el);
        this._convoyDomPool.push(el);
      }

      // Pool of 24 Suburban Production Site Mini-Badges (🌾麦田 农夫×N / ⛏️铁矿 矿工×N at close-to-mid zoom!)
      this._prodDomPool = [];
      for (let i = 0; i < 24; i++) {
        const el = document.createElement('div');
        el.className = 'map-prod-badge';
        el.style.display = 'none';
        this.labelsContainer.appendChild(el);
        this._prodDomPool.push(el);
      }
    }

    /** Rebuild HOI4 Operational Plan Arrows (translucent fill + bright edge rails + flowing chevrons!) */
    _rebuildOrderArrows(agl, orbAlpha) {
      while (this.orderArrowMeshes.length > 0) {
        const m = this.orderArrowMeshes.pop();
        this.arrowsOrdersGroup.remove(m);
        if (m.geometry) m.geometry.dispose();
        if (m.material) m.material.dispose();
      }

      const arrowOpacity = clamp(0.36 + orbAlpha * 0.56, 0.28, 0.92);
      const ribbonW = clamp(agl * 0.016, 6.0, 20.0);

      // Helper to build a single flowing HOI4 Shader Ribbon + Arrowhead mesh from polyline `pts`
      const pushRibbonArrow = (pts, colHex, rimHex, halfW, headScale, opMul, yLift) => {
        if (!pts || pts.length < 2) return;
        const positions = [];
        const uvs = [];
        let distV = 0;
        const lift = yLift || 1.8;

        for (let s = 0; s < pts.length - 1; s++) {
          const p0 = pts[s], p1 = pts[s + 1];
          const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
          const segLen = Math.hypot(dx, dz);
          if (segLen < 1.0) continue;
          const nx = (-dz / segLen) * halfW, nz = (dx / segLen) * halfW;
          const sub = Math.max(1, Math.ceil(segLen / 18.0));
          for (let k = 0; k < sub; k++) {
            const t0 = k / sub, t1 = (k + 1) / sub;
            const x0 = p0[0] + dx * t0, z0 = p0[1] + dz * t0;
            const x1 = p0[0] + dx * t1, z1 = p0[1] + dz * t1;
            const y0 = this.terrain.sampleHeight(x0, z0) + lift;
            const y1 = this.terrain.sampleHeight(x1, z1) + lift;
            const v0 = distV / Math.max(10, halfW * 3.2);
            distV += segLen / sub;
            const v1 = distV / Math.max(10, halfW * 3.2);
            positions.push(
              x0 + nx, y0, z0 + nz, x0 - nx, y0, z0 - nz, x1 + nx, y1, z1 + nz,
              x0 - nx, y0, z0 - nz, x1 - nx, y1, z1 - nz, x1 + nx, y1, z1 + nz
            );
            uvs.push(
              0, v0, 1, v0, 0, v1,
              1, v0, 1, v1, 0, v1
            );
          }
        }
        if (!positions.length) return;

        // Bold HOI4 Arrowhead at destination (solid-bordered head via uv.y < -1 sentinel)
        const pLast = pts[pts.length - 1];
        const pPrev = pts[pts.length - 2];
        const adx = pLast[0] - pPrev[0], adz = pLast[1] - pPrev[1];
        const alen = Math.hypot(adx, adz) || 1;
        const ux = adx / alen, uz = adz / alen;
        const px = -uz, pz = ux;
        const headL = halfW * 3.8 * (headScale || 1.0);
        const headW = halfW * 2.55 * (headScale || 1.0);
        const tipX = pLast[0] + ux * (headL * 0.35);
        const tipZ = pLast[1] + uz * (headL * 0.35);
        const baseX = tipX - ux * headL;
        const baseZ = tipZ - uz * headL;
        const yt = this.terrain.sampleHeight(tipX, tipZ) + lift + 0.4;
        const yb = this.terrain.sampleHeight(baseX, baseZ) + lift + 0.4;
        positions.push(
          tipX, yt, tipZ,
          baseX + px * headW, yb, baseZ + pz * headW,
          baseX - px * headW, yb, baseZ - pz * headW
        );
        uvs.push(0.5, -2.0, 0.0, -3.0, 1.0, -3.0);

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: this._arrowUniformTime,
            uFill: { value: linColor(colHex) },
            uRim: { value: linColor(rimHex) },
            uOpacity: { value: arrowOpacity * (opMul || 1.0) },
          },
          vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            varying vec2 vUv;
            uniform float uTime;
            uniform vec3 uFill;
            uniform vec3 uRim;
            uniform float uOpacity;
            void main() {
              if (vUv.y < -0.5) {
                float edge = min(min(vUv.x, 1.0 - vUv.x), (-vUv.y - 2.0));
                vec3 col = mix(uFill, uRim, clamp(1.0 - smoothstep(0.0, 0.16, edge), 0.0, 1.0));
                gl_FragColor = vec4(col, uOpacity * 0.96);
                return;
              }
              float centerDist = abs(vUv.x - 0.5) * 2.0;
              float rail = smoothstep(0.72, 0.86, centerDist);
              float chevCoord = fract(vUv.y * 0.95 - uTime * 1.45 - centerDist * 0.55);
              float chev = smoothstep(0.66, 0.78, chevCoord) * (1.0 - smoothstep(0.84, 0.94, chevCoord)) * (1.0 - rail);
              vec3 col = mix(uFill, uRim, clamp(rail * 0.92 + chev * 0.88, 0.0, 1.0));
              float alpha = uOpacity * (0.42 + rail * 0.54 + chev * 0.46);
              gl_FragColor = vec4(col, alpha);
            }
          `,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        });

        const mesh = new THREE.Mesh(geo, mat);
        mesh.renderOrder = 7;
        this.arrowsOrdersGroup.add(mesh);
        this.orderArrowMeshes.push(mesh);
      };

      // 1. V1.2 CURVED THEATER COMMANDER OFFENSIVE PLAN ARROWS (Gemini02 v9.53.0 主攻箭头!)
      const commanders = (this.sim && this.sim.commanders) || [];
      for (let ci = 0; ci < commanders.length; ci++) {
        const cmd = commanders[ci];
        if (!cmd || !cmd.arrows || !cmd.arrows.length) continue;
        const kd = this.schema.KINGDOMS[cmd.kingdomId];
        if (!kd) continue;
        for (let ai = 0; ai < cmd.arrows.length; ai++) {
          const ar = cmd.arrows[ai];
          const curvePts = [];
          const segs = 18;
          for (let s = 0; s <= segs; s++) {
            const t = s / segs;
            const omt = 1 - t;
            const qx = omt * omt * ar.startX + 2 * omt * t * ar.midX + t * t * ar.endX;
            const qz = omt * omt * ar.startZ + 2 * omt * t * ar.midZ + t * t * ar.endZ;
            curvePts.push([qx, qz]);
          }
          pushRibbonArrow(curvePts, kd.colorHex, kd.colorLight, ribbonW * 0.86, 1.18, 0.86, 2.6);
        }
      }

      // 2. Individual Army Tactical March / Raid / Besiege Arrows
      const orbs = this.swarm.strategicOrbs;
      for (let i = 0; i < orbs.length; i++) {
        const orb = orbs[i];
        if (!orb.pathPts || orb.pathPts.length < 2) continue;
        const distGoal = Math.hypot(orb.goalX - orb.x, orb.goalZ - orb.z);
        if (distGoal < 58) continue;

        const pts = [[orb.x, orb.z]];
        const startIdx = clamp(orb.pathIdx || 1, 1, orb.pathPts.length - 1);
        for (let k = startIdx; k < orb.pathPts.length; k++) pts.push(orb.pathPts[k]);
        if (pts.length < 2) continue;

        const kd = this.schema.KINGDOMS[orb.nationId];
        const colHex = orb.order === 'raid_convoy' ? '#facc15' : (orb.armyId === this.selectedArmyId ? '#ffffff' : kd.colorHex);
        const rimHex = orb.order === 'raid_convoy' ? '#fef08a' : (orb.armyId === this.selectedArmyId ? '#fde68a' : kd.colorLight);
        const halfW = ribbonW * (orb.armyId === this.selectedArmyId ? 0.56 : 0.36);
        pushRibbonArrow(pts, colHex, rimHex, halfW, 0.92, 0.72, 1.8);
      }
    }

    /** Main Per-Frame Render Sync across ALL 3 Paradox Zoom Tiers! */
    update(camera, timeSec) {
      if (!this._initialized) return;
      const camPos = camera.position;
      const groundH = this.terrain.sampleHeight(camPos.x, camPos.z);
      const agl = Math.max(4, camPos.y - Math.max(groundH, this.terrain.waterLevel));
      this.telemetry.agl = agl;

      // Classify active Paradox Zoom Tier & smooth crossfade alphas
      // V1.1.3 Keep 1-Soldier = 1-Point GPU frontline soldiers clearly visible ALL THE WAY up to Strategic Overview!
      const orbAlpha = smoothstep(560, 820, agl);
      const dotAlpha = clamp(1.0 - smoothstep(1450, 2700, agl) * 0.36, 0.64, 1.0) * smoothstep(52, 108, agl);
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

      // Dynamic EU4/HOI4 political inner-glow opacity (crisp & translucent on strategy map, whisper-light on street close-up!)
      if (this.territoryOverlayMesh) {
        this.territoryOverlayMesh.visible = this.showNationBorders || this.showCityBorders || this.showFrontlines || this.showSupplyHeatmap;
        this.territoryOverlayMesh.material.opacity = this.showSupplyHeatmap
          ? 0.86
          : clamp(0.32 + smoothstep(140, 820, agl) * 0.60, 0.32, 0.92);
      }

      if (this._arrowUniformTime) this._arrowUniformTime.value = timeSec;

      // Sync Territory Contours whenever DynamicTerritoryEngine recomputed
      this._syncTerritoryVisuals();

      // Gentle pulse on HOI4 dual-color 3D frontline accents
      const flA = this.borderLinesGroup.getObjectByName('hoi4_frontline_a');
      const flB = this.borderLinesGroup.getObjectByName('hoi4_frontline_b');
      if (flA || flB) {
        const op = 0.72 + Math.sin(timeSec * 3.8) * 0.22;
        if (flA) flA.material.opacity = op;
        if (flB) flB.material.opacity = op;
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
          dp[p3 + 1] = swarm.onWall[i] ? (swarm.wallY[i] + 1.1) : (hLut[hgz * hDim + hgx] + yBoost);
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

      // Update Tier 3: Frustum-Culled 3D Medieval Soldiers, Live City Civilians, Gate Doors & Frontline Arcs!
      this._projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this._frustum.setFromProjectionMatrix(this._projScreen);
      this._updateCiviliansVisuals(camera, agl);
      this._updateSiegeNodesAndFrontArcs(agl);

      let cntInf = 0, cntArc = 0, cntCav = 0;
      if (show3dSoldiers) {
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
                  const sy = swarm.onWall[i] ? swarm.wallY[i] : this.terrain.sampleHeight(sx, sz);
                  this._tmpSphere.center.set(sx, sy + 1.2, sz);
                  if (this._frustum.intersectsSphere(this._tmpSphere)) {
                    const ut = swarm.unitType[i];
                    const bob = swarm.onWall[i] ? 0 : Math.abs(Math.sin(swarm.animPhase[i])) * 0.22;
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
        const gateTag = c.anyGateBreached
          ? ` · 💥破门 街${c.capturedStreetNodes || 0}/${c.totalStreetNodes || 1}`
          : ((c.underSiege && c.gateHpPct != null) ? ` · 🚪门${c.gateHpPct}%` : '');
        const siegeHtml = c.siegeProgress > 0
          ? `<div class="cb-siege"><span style="width:${Math.round(c.siegeProgress)}%"></span></div>`
          : '';
        el.innerHTML = `<span class="cb-dot" style="background:${kd.colorHex}"></span><b>${icon} ${c.name}</b> <small>${Math.round(c.pop)}人 · 🍞${Math.round(c.stock.food)}${gateTag}</small>${siegeHtml}`;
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

        const roleIcon = orb.tacticRole === 'spearhead' ? '🗡️' : (orb.cavRatio >= 0.45 ? '🐎' : (orb.tacticRole === 'garrison' ? '🏰' : (orb.inCombat ? '⚔️' : '🛡️')));
        const hpPct = Math.round(clamp(orb.hpRatio != null ? orb.hpRatio : 1, 0, 1) * 100);
        const yelPct = Math.round(clamp(orb.yellowBar != null ? orb.yellowBar : orb.supplyRatio, 0, 1) * 100);
        const yelCol = yelPct < 20 ? '#ef4444' : (yelPct < 45 ? '#f97316' : '#facc15');
        const hpCol = hpPct < 35 ? '#f87171' : '#22c55e';

        if (compactMode) {
          el.innerHTML = `<span class="orb-dot" style="background:${kd.colorHex}"></span><b>${roleIcon}${orb.count.toLocaleString()}</b><span class="orb-dual-mini"><span class="b-hp"><i style="width:${hpPct}%;background:${hpCol}"></i></span><span class="b-yel"><i style="width:${yelPct}%;background:${yelCol}"></i></span></span>`;
        } else {
          el.innerHTML = `
            <div class="orb-cnt">${roleIcon}${orb.count.toLocaleString()}</div>
            <div class="orb-mix">步${Math.round((orb.infCount / orb.count) * 100)} 弓${Math.round((orb.arcCount / orb.count) * 100)}</div>
            <div class="orb-dual-bars">
              <div class="orb-bar-hp"><span style="width:${hpPct}%;background:${hpCol}"></span></div>
              <div class="orb-bar-yel"><span style="width:${yelPct}%;background:${yelCol}"></span></div>
            </div>
          `;
        }
      }
      this.telemetry.visibleOrbs = visOrbs;

      // 4. V1.2 Persistent White-Cross Supply Wagon Badges (v9.51.0: White Cross `+` + Green HP / Yellow Org / Purple Cargo 3-bar!)
      const convoys = this.sim.convoys;
      for (let i = 0; i < this._convoyDomPool.length; i++) {
        const el = this._convoyDomPool[i];
        if (!this.showSupplyRoutes || i >= convoys.length || !convoys[i].alive) {
          el.style.display = 'none';
          continue;
        }
        const w = convoys[i];
        const pt = this._projectToScreen(camera, w.x, this.terrain.sampleHeight(w.x, w.z) + 12, w.z);
        if (!pt) { el.style.display = 'none'; continue; }
        const kd = this.schema.KINGDOMS[w.kingdomId];
        const hpP = Math.round(clamp((w.hp || 100) / (w.maxHp || 100), 0, 1) * 100);
        const orgP = Math.round(clamp((w.org || 100) / (w.maxOrg || 100), 0, 1) * 100);
        const carP = Math.round(clamp((w.cargo != null ? w.cargo : w.foodCargo) / Math.max(1, w.maxCargo || 1100), 0, 1) * 100);
        const stTxt = w.state === 'waiting_factory'
          ? '等产粮'
          : (w.state === 'reloading' ? '返仓' : (w.servedCount > 0 ? `补×${w.servedCount}` : `粮${Math.round(w.cargo)}`));
        el.style.display = 'flex';
        el.style.borderColor = kd.colorHex;
        el.style.transform = `translate(-50%, -100%) translate(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px)`;
        el.innerHTML = `<span class="wagon-cross" style="background:${kd.colorHex}">✚</span><span class="wagon-info"><b>${stTxt}</b><span class="wagon-bars"><i class="wb-hp" style="width:${hpP}%"></i><i class="wb-org" style="width:${orgP}%"></i><i class="wb-cargo" style="width:${carP}%"></i></span></span>`;
      }

      // 5. Suburban Production Site Badges (🌾麦田·农夫×N / ⛏️铁矿·矿工×N visible when zoomed in AGL < 480m!)
      let pSlot = 0;
      if (agl < 480 && this._prodDomPool.length) {
        const camPos = camera.position;
        const maxD2 = 620 * 620;
        for (let ci = 0; ci < this.sim.cities.length && pSlot < this._prodDomPool.length; ci++) {
          const c = this.sim.cities[ci];
          if (!c.prodSites || !c.prodSites.length) continue;
          if ((c.x - camPos.x) * (c.x - camPos.x) + (c.z - camPos.z) * (c.z - camPos.z) > maxD2) continue;
          for (let si = 0; si < c.prodSites.length && pSlot < this._prodDomPool.length; si++) {
            const ps = c.prodSites[si];
            if (!ps.workers) continue;
            const pt = this._projectToScreen(camera, ps.x, this.terrain.sampleHeight(ps.x, ps.z) + 7.5, ps.z);
            if (!pt) continue;
            const el = this._prodDomPool[pSlot++];
            el.style.display = 'block';
            el.className = `map-prod-badge kind-${ps.kind}`;
            el.style.transform = `translate(-50%, -100%) translate(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px)`;
            el.textContent = `${ps.icon} ${ps.label} · ${ps.kind === 'farm' ? '农夫' : '矿工'}×${ps.workers}`;
          }
        }
      }
      for (let i = pSlot; i < this._prodDomPool.length; i++) {
        this._prodDomPool[i].style.display = 'none';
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
