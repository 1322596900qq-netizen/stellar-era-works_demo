// js/building_construction_system.js
// Reuses City3D.ScultaGlbLoader (glb_lod3_loader.js) to load all Medieval Era 1 GLBs across strict LOD0-LOD2:
//  1. Completed Buildings -> GPU-Instanced per (assetId, LOD0/1/2) with frustum culling & terrain-hugging stone plinths
//  2. Blueprint Mode -> Exact 1m x 1m cyan/violet grid + real GLB silhouette hologram + glowing wireframe + delivered 3D material piles
//  3. 4-Stage Gradual Construction (0% -> 100%) -> Earth foundation -> 3D timber scaffolding -> bottom-up clipping-plane rise + dust puffs -> scaffold removal
//  4. Live World-Space DOM Status Badges showing exact resource deficits & construction percentage
(function (global) {
  'use strict';

  class BuildingConstructionSystem {
    constructor(scene, worldMap, labelLayerEl) {
      this.scene = scene;
      this.worldMap = worldMap;
      this.labelLayerEl = labelLayerEl;

      this.root = new THREE.Group();
      this.root.name = 'BuildingsAndConstruction_3LOD';
      this.scene.add(this.root);

      this.catalog = {}; // assetId -> { baseW, baseH, baseD, triCounts:[t0,t1,t2], lods:[{solid,accent}x3], edgeGeo }
      this.builtPools = new Map(); // assetId -> { lodMeshes: [ { solidInst, accentInst, cap } x3 ] }
      this.plinthInst = null; // Grounding stone plinth under every completed building so slopes never float!
      this.plinthCap = 3600;
      this.doorArrowInst = null; // Optional 1-DC verification arrow showing exact +Z front door direction!
      this.doorArrowCap = 3600;
      this.showDoorArrows = false;

      this.previewRoot = new THREE.Group();
      this.previewRoot.name = 'PlayerLandmarkPreview_3D';
      this.previewRoot.visible = false;
      this.root.add(this.previewRoot);
      this._previewState = null;

      this.siteVisuals = new Map(); // buildingInstanceId -> ConstructionSiteVisual
      this.wheatFields = new Map(); // buildingInstanceId -> THREE.Group
      this.campDecorations = new Map(); // factionId -> THREE.Group (campfire + banner + supply crates)

      this.showLabels = true;
      this._frustum = new THREE.Frustum();
      this._projScreen = new THREE.Matrix4();
      this._dummy = new THREE.Object3D();
      this._tmpSphere = new THREE.Sphere(new THREE.Vector3(), 12);
      this._tmpVec3 = new THREE.Vector3();

      this.telemetry = {
        builtCount: 0,
        blueprintCount: 0,
        constructingCount: 0,
        lodCounts: [0, 0, 0],
        lodTris: [0, 0, 0],
        totalTris: 0,
        activeLod: 0,
      };

      this._initSharedMaterials();
    }

    _initSharedMaterials() {
      // Calibrated vertex-color materials for glb_lod3_loader.js (linear vertexColors -> ACESFilmic -> sRGB)
      this.matSolid = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.85,
        metalness: 0.05,
        envMapIntensity: 0.55,
      });
      this.matAccent = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.24,
        metalness: 0.22,
        envMapIntensity: 1.15,
      });

      // Blueprint hologram & grid materials (directly inspired by 建设v7.0/foundation_thatch_house_calibrated.html)
      this.matBpGhost = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#2ecbff').convertSRGBToLinear(),
        emissive: new THREE.Color('#1d4ed8').convertSRGBToLinear(),
        emissiveIntensity: 0.85,
        transparent: true,
        opacity: 0.30,
        roughness: 0.28,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.matBpGhostUpper = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#8b5cf6').convertSRGBToLinear(),
        emissive: new THREE.Color('#4c1d95').convertSRGBToLinear(),
        emissiveIntensity: 0.72,
        transparent: true,
        opacity: 0.20,
        roughness: 0.3,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.matPreviewValid = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#34d399').convertSRGBToLinear(),
        emissive: new THREE.Color('#059669').convertSRGBToLinear(),
        emissiveIntensity: 0.85,
        transparent: true,
        opacity: 0.44,
        roughness: 0.26,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.matPreviewInvalid = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#f87171').convertSRGBToLinear(),
        emissive: new THREE.Color('#dc2626').convertSRGBToLinear(),
        emissiveIntensity: 0.90,
        transparent: true,
        opacity: 0.48,
        roughness: 0.26,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.matDoorArrow = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#10b981'),
        side: THREE.DoubleSide,
      });
      this.matGateArrow = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#facc15'),
        side: THREE.DoubleSide,
      });
      this.matPreviewRing = new THREE.LineBasicMaterial({
        color: new THREE.Color('#c084fc'),
        transparent: true,
        opacity: 0.92,
      });
      this.matBpWire = new THREE.LineBasicMaterial({
        color: new THREE.Color('#7ceeff'),
        transparent: true,
        opacity: 0.85,
      });
      this.matBpWireViolet = new THREE.LineBasicMaterial({
        color: new THREE.Color('#c4b5fd'),
        transparent: true,
        opacity: 0.65,
      });
      this.matBpPadFill = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#0ea5e9'),
        transparent: true,
        opacity: 0.20,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.matBpGrid = new THREE.LineBasicMaterial({
        color: new THREE.Color('#7ceeff'),
        transparent: true,
        opacity: 0.78,
      });
      this.matBpBorder = new THREE.LineBasicMaterial({
        color: new THREE.Color('#ffffff'),
        transparent: true,
        opacity: 0.95,
      });

      // Foundation earth, stone footings, cedar scaffolding poles & plank walkways
      this.matDirtPad = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x8e6f4a).convertSRGBToLinear(),
        roughness: 0.96,
      });
      this.matStoneFooting = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x9a968b).convertSRGBToLinear(),
        roughness: 0.90,
      });
      this.matScaffoldPole = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x9d7042).convertSRGBToLinear(),
        roughness: 0.88,
      });
      this.matScaffoldPlank = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xcfa168).convertSRGBToLinear(),
        roughness: 0.84,
      });
      this.matDust = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xeadcc2),
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      });
      this.matWheatSoil = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x6b5034).convertSRGBToLinear(),
        roughness: 0.96,
      });
      this.matWheatCrop = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xdcb848).convertSRGBToLinear(),
        roughness: 0.86,
      });
    }

    /**
     * Load all required Era 1 building + entity + resource GLBs across strict LOD0/LOD1/LOD2
     * directly reusing City3D.ScultaGlbLoader from glb_lod3_loader.js!
     */
    async preloadAssets(onProgress) {
      const cfg = global.MedievalTownConfig;
      const entries = [];
      for (const id of Object.keys(cfg.BUILDINGS)) {
        entries.push({
          id,
          files: {
            lod0: `models/lod0/${id}.glb`,
            lod1: `models/lod1/${id}.glb`,
            lod2: `models/lod2/${id}.glb`,
          },
        });
      }
      for (const id of cfg.EXTRA_GLBS) {
        entries.push({
          id,
          files: {
            lod0: `models/lod0/${id}.glb`,
            lod1: `models/lod1/${id}.glb`,
            lod2: `models/lod2/${id}.glb`,
          },
        });
      }
      for (const id of cfg.RESOURCE_GLBS) {
        entries.push({
          id,
          files: {
            lod0: `models/resources/lod0/${id}.glb`,
            lod1: `models/resources/lod1/${id}.glb`,
            lod2: `models/resources/lod2/${id}.glb`,
          },
        });
      }

      this.catalog = await global.City3D.ScultaGlbLoader.loadScultaCatalog(
        cfg.ASSET_BASE_URL,
        entries,
        onProgress
      );

      // Build crisp blueprint EdgesGeometry + scaled GPU InstancedMesh pools for dense Stage-3 old town!
      for (const id of Object.keys(cfg.BUILDINGS)) {
        const asset = this.catalog[id];
        if (!asset) continue;
        const def = cfg.BUILDINGS[id];
        const maxPerType = (def && def.poolCap) || 128;

        const edgeSrc = (asset.lods[1] && asset.lods[1].solid) || asset.lods[0].solid;
        asset.edgeGeo = edgeSrc ? new THREE.EdgesGeometry(edgeSrc, 26) : null;

        const lodMeshes = [];
        for (let l = 0; l < 3; l++) {
          const tier = asset.lods[l] || asset.lods[0];
          const solidInst = tier.solid ? new THREE.InstancedMesh(tier.solid, this.matSolid, maxPerType) : null;
          if (solidInst) {
            solidInst.count = 0;
            solidInst.frustumCulled = false;
            solidInst.castShadow = l <= 1;
            solidInst.receiveShadow = true;
            solidInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            this.root.add(solidInst);
          }
          const accentInst = tier.accent ? new THREE.InstancedMesh(tier.accent, this.matAccent, maxPerType) : null;
          if (accentInst) {
            accentInst.count = 0;
            accentInst.frustumCulled = false;
            accentInst.castShadow = false;
            accentInst.receiveShadow = true;
            accentInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            this.root.add(accentInst);
          }
          lodMeshes.push({
            solidInst,
            accentInst,
            tris: asset.triCounts[l] || asset.triCounts[0] || 400,
            cap: maxPerType,
          });
        }
        this.builtPools.set(id, { lodMeshes, asset });
      }

      // Shared terrain-grounding stone plinth InstancedMesh (capacity 3600 for dense metropolis!)
      const plinthGeo = new THREE.BoxGeometry(1, 2.2, 1);
      plinthGeo.translate(0, -1.04, 0);
      this.plinthInst = new THREE.InstancedMesh(plinthGeo, this.matStoneFooting, this.plinthCap);
      this.plinthInst.count = 0;
      this.plinthInst.frustumCulled = false;
      this.plinthInst.receiveShadow = true;
      this.plinthInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(this.plinthInst);

      // 1-DrawCall Door-Direction Verification Arrow pointing cleanly along local +Z (from threshold -> street!)
      const arrowShape = new THREE.Shape();
      arrowShape.moveTo(-0.35, 0.0);
      arrowShape.lineTo(0.35, 0.0);
      arrowShape.lineTo(0.35, 1.55);
      arrowShape.lineTo(0.95, 1.55);
      arrowShape.lineTo(0.0, 2.95);
      arrowShape.lineTo(-0.95, 1.55);
      arrowShape.lineTo(-0.35, 1.55);
      arrowShape.closePath();
      const arrowGeo = new THREE.ShapeGeometry(arrowShape);
      arrowGeo.rotateX(Math.PI * 0.5); // Shape +Y maps to Three.js +Z!
      arrowGeo.translate(0, 0.42, 0);
      this.doorArrowInst = new THREE.InstancedMesh(arrowGeo, this.matDoorArrow, this.doorArrowCap);
      this.doorArrowInst.count = 0;
      this.doorArrowInst.visible = false;
      this.doorArrowInst.frustumCulled = false;
      this.doorArrowInst.renderOrder = 8;
      this.doorArrowInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(this.doorArrowInst);
    }

    /**
     * Build the Day-1 Pioneer Camp Clearing (Campfire + Faction Banner + Starting Supply Stacks)
     * — NOT a pre-built house! Ensures strict compliance with "ZERO instant-spawned buildings"!
     */
    ensureCampClearing(faction) {
      if (this.campDecorations.has(faction.id)) return;
      const g = new THREE.Group();
      const y0 = this.worldMap.getHeight(faction.centerX, faction.centerZ);
      g.position.set(faction.centerX, y0, faction.centerZ);

      // Flagpole + colored faction pennant banner
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.10, 0.14, 7.6, 8),
        this.matScaffoldPole
      );
      pole.position.set(0, 3.8, 0);
      pole.castShadow = true;
      g.add(pole);

      const bannerMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(faction.color).convertSRGBToLinear(),
        roughness: 0.72,
        side: THREE.DoubleSide,
      });
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.35), bannerMat);
      banner.position.set(1.25, 6.7, 0);
      banner.castShadow = true;
      banner.name = 'camp_banner';
      g.add(banner);

      // Stone-ringed warm pioneer campfire
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), this.matStoneFooting);
        st.position.set(2.4 + Math.cos(a) * 0.85, 0.14, 1.8 + Math.sin(a) * 0.85);
        g.add(st);
      }
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.42, 1.05, 6),
        new THREE.MeshBasicMaterial({ color: 0xff8b24 })
      );
      flame.position.set(2.4, 0.55, 1.8);
      flame.name = 'camp_flame';
      g.add(flame);

      // Real Sculta resource stacks sitting at the starting camp clearing!
      const addStack = (resId, ox, oz, rot) => {
        const cat = this.catalog[resId];
        if (!cat || !cat.lods[0].solid) return;
        const m = new THREE.Mesh(cat.lods[0].solid, this.matSolid);
        m.position.set(ox, 0.04, oz);
        m.rotation.y = rot;
        m.scale.setScalar(1.2);
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
      };
      addStack('res_e1_wood', -2.6, 1.8, 0.25);
      addStack('res_e1_plank', -2.8, -1.6, -0.15);
      addStack('res_e1_stone', 2.6, -2.2, 0.4);

      this.root.add(g);
      this.campDecorations.set(faction.id, g);
    }

    /** Create a visible ConstructionSiteVisual for a building in 'blueprint' or 'constructing' state */
    _createSiteVisual(b) {
      const asset = this.catalog[b.typeId];
      if (!asset) return null;
      const def = global.MedievalTownConfig.BUILDINGS[b.typeId];
      const W = Math.max(4.2, asset.baseW || (def ? def.footprint[0] : 8));
      const D = Math.max(4.2, asset.baseD || (def ? def.footprint[1] : 8));
      const H = Math.max(3.5, asset.baseH || 6);
      const hw = W * 0.5 + 0.45;
      const hd = D * 0.5 + 0.45;

      const root = new THREE.Group();
      root.position.set(b.x, b.y, b.z);
      root.rotation.y = b.rot || 0;
      root.scale.set(b.scaleX || 1, b.scaleY || 1, b.scaleZ || 1);

      // 1. Blueprint 1m x 1m Grid Pad + Glowing White Border + Corner Stakes
      const bpGroup = new THREE.Group();
      const padPlane = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.9, D + 0.9), this.matBpPadFill);
      padPlane.rotation.x = -Math.PI * 0.5;
      padPlane.position.y = 0.08;
      bpGroup.add(padPlane);

      const cols = Math.ceil(hw);
      const rows = Math.ceil(hd);
      const gPts = [];
      for (let gx = -cols; gx <= cols; gx++) gPts.push(gx, 0.10, -rows, gx, 0.10, rows);
      for (let gz = -rows; gz <= rows; gz++) gPts.push(-cols, 0.10, gz, cols, 0.10, gz);
      const gGeo = new THREE.BufferGeometry();
      gGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPts, 3));
      bpGroup.add(new THREE.LineSegments(gGeo, this.matBpGrid));

      const bPts = [
        -hw, 0.13, -hd,  hw, 0.13, -hd,
         hw, 0.13, -hd,  hw, 0.13,  hd,
         hw, 0.13,  hd, -hw, 0.13,  hd,
        -hw, 0.13,  hd, -hw, 0.13, -hd,
      ];
      const bGeo = new THREE.BufferGeometry();
      bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPts, 3));
      bpGroup.add(new THREE.LineSegments(bGeo, this.matBpBorder));

      // Corner wooden survey stakes
      const stakeGeo = new THREE.CylinderGeometry(0.06, 0.07, 1.15, 6);
      for (const sx of [-hw, hw]) {
        for (const sz of [-hd, hd]) {
          const st = new THREE.Mesh(stakeGeo, this.matScaffoldPole);
          st.position.set(sx, 0.55, sz);
          bpGroup.add(st);
        }
      }

      // Real GLB holographic blueprint silhouette + glowing wireframe outline!
      const ghostSolid = asset.lods[0].solid
        ? new THREE.Mesh(asset.lods[0].solid, this.matBpGhost)
        : null;
      if (ghostSolid) {
        ghostSolid.renderOrder = 3;
        bpGroup.add(ghostSolid);
      }
      const ghostWire = asset.edgeGeo
        ? new THREE.LineSegments(asset.edgeGeo, this.matBpWire)
        : null;
      if (ghostWire) {
        ghostWire.renderOrder = 4;
        bpGroup.add(ghostWire);
      }
      root.add(bpGroup);

      // 2. Delivered Material Piles (real Sculta wood / plank / stone meshes beside the site!)
      const matPilesGroup = new THREE.Group();
      const pileSlots = [
        { res: 'log',   assetId: 'res_e1_wood',  x: hw + 1.35, z: -hd * 0.45 },
        { res: 'plank', assetId: 'res_e1_plank', x: hw + 1.35, z:  hd * 0.45 },
        { res: 'stone', assetId: 'res_e1_stone', x: -hw - 1.35, z: 0.0 },
      ];
      const pileMeshes = {};
      for (const ps of pileSlots) {
        const resCat = this.catalog[ps.assetId];
        if (!resCat || !resCat.lods[0].solid) continue;
        const pm = new THREE.Mesh(resCat.lods[0].solid, this.matSolid);
        pm.position.set(ps.x, 0.04, ps.z);
        pm.castShadow = true;
        pm.receiveShadow = true;
        pm.visible = false;
        matPilesGroup.add(pm);
        pileMeshes[ps.res] = pm;
      }
      root.add(matPilesGroup);

      // 3. Stage 1: Leveled Earth Foundation + Stone Corner Footings (0% -> 18%)
      const foundGroup = new THREE.Group();
      const earthPad = new THREE.Mesh(new THREE.BoxGeometry(W + 1.2, 0.24, D + 1.2), this.matDirtPad);
      earthPad.position.y = 0.04;
      earthPad.receiveShadow = true;
      foundGroup.add(earthPad);
      // Grounding stone skirt below terrain slope
      const baseSkirt = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, 2.0, D + 0.4), this.matStoneFooting);
      baseSkirt.position.y = -0.96;
      foundGroup.add(baseSkirt);
      for (const sx of [-hw + 0.35, 0, hw - 0.35]) {
        for (const sz of [-hd + 0.35, hd - 0.35]) {
          const ft = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.55, 0.65), this.matStoneFooting);
          ft.position.set(sx, 0.26, sz);
          ft.castShadow = true;
          foundGroup.add(ft);
        }
      }
      foundGroup.visible = false;
      root.add(foundGroup);

      // 4. Stage 2: Full Multi-Tier 3D Wooden Timber Scaffolding (poles + ledgers + X-braces + plank catwalks!)
      const scaffoldGroup = new THREE.Group();
      const scH = Math.min(H + 0.6, Math.max(3.6, H * 0.92));
      const padX = hw + 0.28, padZ = hd + 0.28;
      const postPositions = [];
      const xSteps = Math.max(2, Math.round(W / 3.8));
      const zSteps = Math.max(2, Math.round(D / 3.8));
      for (let i = 0; i <= xSteps; i++) {
        const px = -padX + (i / xSteps) * (padX * 2);
        postPositions.push([px, -padZ], [px, padZ]);
      }
      for (let j = 1; j < zSteps; j++) {
        const pz = -padZ + (j / zSteps) * (padZ * 2);
        postPositions.push([-padX, pz], [padX, pz]);
      }

      const poleGeo = new THREE.CylinderGeometry(0.085, 0.10, scH, 6);
      for (const [px, pz] of postPositions) {
        const p = new THREE.Mesh(poleGeo, this.matScaffoldPole);
        p.position.set(px, scH * 0.5, pz);
        p.castShadow = true;
        scaffoldGroup.add(p);
      }

      const tiers = scH > 5.8 ? [1.8, 3.8, 5.8] : (scH > 3.6 ? [1.6, 3.4] : [1.8]);
      for (const ty of tiers) {
        if (ty >= scH - 0.3) continue;
        // Front & Back horizontal ledgers + wooden walkway planks
        for (const sz of [-padZ, padZ]) {
          const beam = new THREE.Mesh(new THREE.BoxGeometry(padX * 2 + 0.4, 0.14, 0.14), this.matScaffoldPole);
          beam.position.set(0, ty, sz);
          scaffoldGroup.add(beam);
          const plank = new THREE.Mesh(new THREE.BoxGeometry(padX * 2, 0.08, 0.58), this.matScaffoldPlank);
          plank.position.set(0, ty + 0.08, sz + (sz > 0 ? 0.22 : -0.22));
          plank.castShadow = true;
          scaffoldGroup.add(plank);
        }
        // Left & Right horizontal ledgers
        for (const sx of [-padX, padX]) {
          const beam = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, padZ * 2 + 0.4), this.matScaffoldPole);
          beam.position.set(sx, ty, 0);
          scaffoldGroup.add(beam);
        }
        // Diagonal timber cross-braces on front & sides
        const diagLen = Math.hypot(3.2, 1.8);
        const diag = new THREE.Mesh(new THREE.BoxGeometry(diagLen, 0.09, 0.09), this.matScaffoldPole);
        diag.position.set(-padX * 0.4, ty - 0.75, padZ + 0.06);
        diag.rotation.z = 0.52;
        scaffoldGroup.add(diag);
        const diag2 = new THREE.Mesh(new THREE.BoxGeometry(diagLen, 0.09, 0.09), this.matScaffoldPole);
        diag2.position.set(padX * 0.4, ty - 0.75, padZ + 0.06);
        diag2.rotation.z = -0.52;
        scaffoldGroup.add(diag2);
      }
      scaffoldGroup.visible = false;
      root.add(scaffoldGroup);

      // 5. Stage 2-3: Real GLB Building Rising Bottom-Up via Local Clipping Plane!
      const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), b.y + 0.01);
      const buildSolidMat = this.matSolid.clone();
      buildSolidMat.clippingPlanes = [clipPlane];
      buildSolidMat.clipShadows = true;
      buildSolidMat.side = THREE.DoubleSide;

      const buildAccentMat = this.matAccent.clone();
      buildAccentMat.clippingPlanes = [clipPlane];
      buildAccentMat.side = THREE.DoubleSide;

      const riseGroup = new THREE.Group();
      if (asset.lods[0].solid) {
        const rm = new THREE.Mesh(asset.lods[0].solid, buildSolidMat);
        rm.castShadow = true;
        rm.receiveShadow = true;
        riseGroup.add(rm);
      }
      if (asset.lods[0].accent) {
        const ra = new THREE.Mesh(asset.lods[0].accent, buildAccentMat);
        riseGroup.add(ra);
      }
      riseGroup.visible = false;
      root.add(riseGroup);

      // 6. Animated Hammering Dust Puffs (pool of 10 puffs rising during construction)
      const dustGroup = new THREE.Group();
      const dustGeo = new THREE.DodecahedronGeometry(0.32, 0);
      const dusts = [];
      for (let i = 0; i < 10; i++) {
        const dm = new THREE.Mesh(dustGeo, this.matDust);
        dm.visible = false;
        dustGroup.add(dm);
        dusts.push({ mesh: dm, phase: (i / 10) * Math.PI * 2, ang: (i / 10) * Math.PI * 2 });
      }
      root.add(dustGroup);

      // 7. DOM Floating Status Badge
      let badgeEl = null;
      if (this.labelLayerEl) {
        badgeEl = document.createElement('div');
        badgeEl.className = 'site-badge';
        this.labelLayerEl.appendChild(badgeEl);
      }

      this.root.add(root);

      const vis = {
        building: b,
        root,
        bpGroup,
        ghostSolid,
        ghostWire,
        pileMeshes,
        foundGroup,
        scaffoldGroup,
        riseGroup,
        clipPlane,
        buildSolidMat,
        buildAccentMat,
        dusts,
        badgeEl,
        baseH: H,
        hw,
        hd,
      };
      this.siteVisuals.set(b.uid, vis);
      return vis;
    }

    _disposeSiteVisual(uid) {
      const vis = this.siteVisuals.get(uid);
      if (!vis) return;
      this.root.remove(vis.root);
      vis.buildSolidMat.dispose();
      vis.buildAccentMat.dispose();
      if (vis.badgeEl && vis.badgeEl.parentNode) {
        vis.badgeEl.parentNode.removeChild(vis.badgeEl);
      }
      this.siteVisuals.delete(uid);
    }

    /** Ensure golden plowed wheat field rows exist beside built food_farmhouse_barn */
    _ensureWheatField(b) {
      if (this.wheatFields.has(b.uid)) return;
      const g = new THREE.Group();
      const fx = b.x + Math.cos(b.rot + 0.5) * 11.5;
      const fz = b.z + Math.sin(b.rot + 0.5) * 11.5;
      const fy = this.worldMap.getHeight(fx, fz);
      g.position.set(fx, fy + 0.06, fz);
      g.rotation.y = b.rot || 0;

      const W = 13.5, D = 9.5;
      const soil = new THREE.Mesh(new THREE.BoxGeometry(W, 0.14, D), this.matWheatSoil);
      soil.receiveShadow = true;
      g.add(soil);

      const rows = 9;
      const stripGeo = new THREE.BoxGeometry(W - 0.8, 0.68, 0.46);
      const inst = new THREE.InstancedMesh(stripGeo, this.matWheatCrop, rows);
      const m4 = new THREE.Matrix4();
      for (let r = 0; r < rows; r++) {
        m4.makeTranslation(0, 0.36, -D * 0.5 + 0.72 + r * ((D - 1.4) / (rows - 1)));
        inst.setMatrixAt(r, m4);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      g.add(inst);
      this.root.add(g);
      this.wheatFields.set(b.uid, g);
    }

    /**
     * Show interactive 3D placement ghost for a Player Large Landmark:
     *  - Real GLB hologram scaled to tool.scale
     *  - Prominent gold arrow at +Z Main Gate / Front Door so player always knows door orientation!
     *  - Violet R_rebake ring projected directly onto fractal terrain!
     */
    setPlacementPreview(tool, x, z, rot, isValid) {
      if (!tool) {
        this.clearPlacementPreview();
        return;
      }
      const asset = this.catalog[tool.typeId];
      if (!asset) return;

      if (!this._previewState || this._previewState.toolId !== tool.toolId) {
        this.clearPlacementPreview();
        const holder = new THREE.Group();
        const sc = tool.scale || 1.0;

        const ghostSolid = asset.lods[0].solid
          ? new THREE.Mesh(asset.lods[0].solid, this.matPreviewValid)
          : null;
        if (ghostSolid) {
          ghostSolid.scale.setScalar(sc);
          ghostSolid.renderOrder = 5;
          holder.add(ghostSolid);
        }
        const ghostWire = asset.edgeGeo
          ? new THREE.LineSegments(asset.edgeGeo, this.matBpWire)
          : null;
        if (ghostWire) {
          ghostWire.scale.setScalar(sc);
          ghostWire.renderOrder = 6;
          holder.add(ghostWire);
        }

        // Prominent Main Gate (+Z) arrow right outside front door!
        const arrowShape = new THREE.Shape();
        arrowShape.moveTo(-1.4, 0.0);
        arrowShape.lineTo(1.4, 0.0);
        arrowShape.lineTo(1.4, 6.2);
        arrowShape.lineTo(3.4, 6.2);
        arrowShape.lineTo(0.0, 11.4);
        arrowShape.lineTo(-3.4, 6.2);
        arrowShape.lineTo(-1.4, 6.2);
        arrowShape.closePath();
        const gateGeo = new THREE.ShapeGeometry(arrowShape);
        gateGeo.rotateX(Math.PI * 0.5);
        const gateArrow = new THREE.Mesh(gateGeo, this.matGateArrow);
        gateArrow.position.set(0, 0.65, (tool.d * 0.5) + 1.2);
        gateArrow.renderOrder = 9;
        holder.add(gateArrow);

        // Local rebake radius ring (updated to terrain height per move)
        const segs = 72;
        const ringGeo = new THREE.BufferGeometry();
        ringGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(segs * 2 * 3), 3));
        const ringLines = new THREE.LineSegments(ringGeo, this.matPreviewRing);
        ringLines.renderOrder = 7;

        this.previewRoot.add(holder);
        this.previewRoot.add(ringLines);
        this._previewState = { toolId: tool.toolId, holder, ghostSolid, ringLines, segs, radius: tool.rebakeRadius || 165 };
      }

      const st = this._previewState;
      const y = this.worldMap.getHeight(x, z);
      st.holder.position.set(x, y, z);
      st.holder.rotation.y = rot || 0;
      if (st.ghostSolid) {
        st.ghostSolid.material = isValid ? this.matPreviewValid : this.matPreviewInvalid;
      }

      // Project rebake radius ring onto exact fractal terrain height
      const posAttr = st.ringLines.geometry.attributes.position;
      const r = st.radius;
      let cursor = 0;
      for (let k = 0; k < st.segs; k++) {
        const a0 = (k / st.segs) * Math.PI * 2;
        const a1 = ((k + 0.65) / st.segs) * Math.PI * 2;
        const x0 = x + Math.cos(a0) * r, z0 = z + Math.sin(a0) * r;
        const x1 = x + Math.cos(a1) * r, z1 = z + Math.sin(a1) * r;
        posAttr.setXYZ(cursor++, x0, this.worldMap.getHeight(x0, z0) + 1.1, z0);
        posAttr.setXYZ(cursor++, x1, this.worldMap.getHeight(x1, z1) + 1.1, z1);
      }
      posAttr.needsUpdate = true;
      st.ringLines.geometry.computeBoundingSphere();
      this.previewRoot.visible = true;
    }

    clearPlacementPreview() {
      while (this.previewRoot.children.length > 0) {
        const c = this.previewRoot.children[0];
        this.previewRoot.remove(c);
        c.traverse((ch) => {
          if (ch.geometry && ch !== this.doorArrowInst) {
            // Do not dispose shared catalog asset geometries!
            if (!ch.userData || !ch.userData.sharedCatalogGeo) {
              if (ch.type === 'LineSegments' && ch.material === this.matPreviewRing) ch.geometry.dispose();
            }
          }
        });
      }
      this._previewState = null;
      this.previewRoot.visible = false;
    }

    resetVisuals() {
      for (const uid of Array.from(this.siteVisuals.keys())) {
        this._disposeSiteVisual(uid);
      }
      for (const [, wf] of this.wheatFields.entries()) {
        this.root.remove(wf);
      }
      this.wheatFields.clear();
      for (const [, cd] of this.campDecorations.entries()) {
        this.root.remove(cd);
      }
      this.campDecorations.clear();
      this.clearPlacementPreview();
    }

    /**
     * Synchronize all buildings across all Factions:
     *  - Blueprint & Constructing sites -> animated 4-stage ConstructionSiteVisual + DOM badge
     *  - Built buildings -> GPU-Instanced strict 3-Tier LOD0-LOD2 + Frustum Culling + Lot-Fitted Scaling!
     */
    update(factions, camera, timeSec) {
      const cfg = global.MedievalTownConfig;
      const camPos = camera.position;
      const agl = Math.max(0, camPos.y - this.worldMap.getHeight(camPos.x, camPos.z));

      camera.updateMatrixWorld();
      this._projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this._frustum.setFromProjectionMatrix(this._projScreen);

      for (const f of factions) {
        this.ensureCampClearing(f);
        const cd = this.campDecorations.get(f.id);
        if (cd) {
          const fl = cd.getObjectByName('camp_flame');
          if (fl) fl.scale.set(1 + Math.sin(timeSec * 9) * 0.12, 0.9 + Math.cos(timeSec * 12) * 0.2, 1);
          const bn = cd.getObjectByName('camp_banner');
          if (bn) bn.rotation.y = Math.sin(timeSec * 3.2) * 0.22;
        }
      }

      const poolCounters = new Map();
      for (const id of this.builtPools.keys()) poolCounters.set(id, [0, 0, 0]);
      let plinthCount = 0;
      let doorArrowCount = 0;

      const lodCounts = [0, 0, 0];
      const lodTris = [0, 0, 0];
      let builtCount = 0, blueprintCount = 0, constructingCount = 0;
      const activeSiteIds = new Set();
      const liveBuildingIds = new Set();

      const dummy = this._dummy;
      const minHeightLod = agl >= 420 ? 2 : (agl >= 160 ? 1 : 0);

      for (const f of factions) {
        for (const b of f.buildings) {
          liveBuildingIds.add(b.uid);
          const sx = b.scaleX || 1.0;
          const sy = b.scaleY || 1.0;
          const sz = b.scaleZ || 1.0;

          if (b.state === 'built') {
            builtCount++;
            if (this.siteVisuals.has(b.uid)) this._disposeSiteVisual(b.uid);
            const def = cfg.BUILDINGS[b.typeId];
            if (def && def.hasWheatField) this._ensureWheatField(b);

            const pool = this.builtPools.get(b.typeId);
            if (!pool) continue;

            const maxS = Math.max(sx, sy, sz);
            this._tmpSphere.center.set(b.x, b.y + pool.asset.baseH * sy * 0.5, b.z);
            this._tmpSphere.radius = Math.max(pool.asset.baseW, pool.asset.baseD, pool.asset.baseH) * maxS * 0.85;
            if (!this._frustum.intersectsSphere(this._tmpSphere)) continue;

            const dist = Math.hypot(b.x - camPos.x, b.y - camPos.y, b.z - camPos.z);
            let lod = dist < 160 ? 0 : (dist < 420 ? 1 : 2);
            if (minHeightLod > lod) lod = minHeightLod;

            const cntArr = poolCounters.get(b.typeId);
            const lm = pool.lodMeshes[lod];
            const slot = cntArr[lod];
            if (slot < lm.cap) {
              cntArr[lod]++;
              dummy.position.set(b.x, b.y, b.z);
              dummy.rotation.set(0, b.rot || 0, 0);
              dummy.scale.set(sx, sy, sz);
              dummy.updateMatrix();
              if (lm.solidInst) lm.solidInst.setMatrixAt(slot, dummy.matrix);
              if (lm.accentInst) lm.accentInst.setMatrixAt(slot, dummy.matrix);
              lodCounts[lod]++;
              lodTris[lod] += lm.tris;

              // Grounding stone plinth under built buildings (prevents slope floating!)
              if (plinthCount < this.plinthCap) {
                dummy.position.set(b.x, b.y, b.z);
                dummy.rotation.set(0, b.rot || 0, 0);
                dummy.scale.set(pool.asset.baseW * sx * 0.96, 1.0, pool.asset.baseD * sz * 0.96);
                dummy.updateMatrix();
                this.plinthInst.setMatrixAt(plinthCount++, dummy.matrix);
              }

              // Optional 1-DC green arrow at +Z front door pointing directly onto abutting road!
              if (this.showDoorArrows && this.doorArrowInst && doorArrowCount < this.doorArrowCap) {
                const halfD = pool.asset.baseD * sz * 0.5;
                const ax = b.x + Math.sin(b.rot || 0) * halfD;
                const az = b.z + Math.cos(b.rot || 0) * halfD;
                dummy.position.set(ax, this.worldMap.getHeight(ax, az), az);
                dummy.rotation.set(0, b.rot || 0, 0);
                const asc = b.isPlayerLandmark ? 2.4 : 1.0;
                dummy.scale.set(asc, 1.0, asc);
                dummy.updateMatrix();
                this.doorArrowInst.setMatrixAt(doorArrowCount++, dummy.matrix);
              }
            }
          } else {
            activeSiteIds.add(b.uid);
            if (b.state === 'blueprint') blueprintCount++;
            else constructingCount++;

            let vis = this.siteVisuals.get(b.uid);
            if (!vis) vis = this._createSiteVisual(b);
            if (!vis) continue;

            this._updateSiteVisual(vis, b, camera, timeSec);
            lodCounts[0]++;
            const pool = this.builtPools.get(b.typeId);
            if (pool) lodTris[0] += pool.lodMeshes[0].tris;
          }
        }
      }

      // Clean up stale construction sites & relocated farm wheat fields
      for (const uid of Array.from(this.siteVisuals.keys())) {
        if (!activeSiteIds.has(uid)) this._disposeSiteVisual(uid);
      }
      for (const [uid, wf] of Array.from(this.wheatFields.entries())) {
        if (!liveBuildingIds.has(uid)) {
          this.root.remove(wf);
          this.wheatFields.delete(uid);
        }
      }

      // Commit GPU InstancedMesh counts
      for (const [id, pool] of this.builtPools.entries()) {
        const cntArr = poolCounters.get(id);
        for (let l = 0; l < 3; l++) {
          const lm = pool.lodMeshes[l];
          const c = cntArr[l];
          if (lm.solidInst) {
            lm.solidInst.count = c;
            lm.solidInst.visible = c > 0;
            lm.solidInst.instanceMatrix.needsUpdate = true;
          }
          if (lm.accentInst) {
            lm.accentInst.count = c;
            lm.accentInst.visible = c > 0;
            lm.accentInst.instanceMatrix.needsUpdate = true;
          }
        }
      }

      this.plinthInst.count = plinthCount;
      this.plinthInst.visible = plinthCount > 0;
      this.plinthInst.instanceMatrix.needsUpdate = true;

      if (this.doorArrowInst) {
        this.doorArrowInst.count = doorArrowCount;
        this.doorArrowInst.visible = this.showDoorArrows && doorArrowCount > 0;
        if (this.doorArrowInst.visible) this.doorArrowInst.instanceMatrix.needsUpdate = true;
      }

      this.telemetry.builtCount = builtCount;
      this.telemetry.blueprintCount = blueprintCount;
      this.telemetry.constructingCount = constructingCount;
      this.telemetry.lodCounts = lodCounts;
      this.telemetry.lodTris = lodTris;
      this.telemetry.totalTris = lodTris[0] + lodTris[1] + lodTris[2];
      this.telemetry.activeLod = minHeightLod;
    }

    _updateSiteVisual(vis, b, camera, timeSec) {
      const cfg = global.MedievalTownConfig;
      const def = cfg.BUILDINGS[b.typeId];

      // 1. Update Delivered 3D Material Piles beside the blueprint/construction site!
      for (const [resKey, mesh] of Object.entries(vis.pileMeshes)) {
        const need = (def.cost && def.cost[resKey]) || 0;
        const have = b.delivered[resKey] || 0;
        if (need > 0 && have > 0 && b.buildProgress < 0.92) {
          mesh.visible = true;
          const frac = Math.min(1.0, have / need);
          mesh.scale.setScalar(0.55 + frac * 0.72);
        } else {
          mesh.visible = false;
        }
      }

      if (b.state === 'blueprint') {
        // Pure Blueprint Preview Mode: pulsing cyan/violet hologram + 1m grid + wireframe
        vis.bpGroup.visible = true;
        vis.foundGroup.visible = false;
        vis.scaffoldGroup.visible = false;
        vis.riseGroup.visible = false;
        if (vis.ghostSolid) vis.ghostSolid.material = this.matBpGhost;
        if (vis.ghostWire) vis.ghostWire.material = this.matBpWire;
        vis.dusts.forEach((d) => { d.mesh.visible = false; });
      } else {
        // Gradual Construction Mode (0% -> 100%) across 4 clear architectural stages!
        const p = Math.max(0, Math.min(1, b.buildProgress));

        // Stage 1 (0% -> 18%): Earth foundation & stone footings emerge
        vis.foundGroup.visible = true;
        const fScaleY = Math.min(1.0, p / 0.16);
        vis.foundGroup.scale.set(1, Math.max(0.05, fScaleY), 1);

        // Stage 2 (12% -> 88%): 3D timber scaffolding rises & disassembles at 88% -> 100%
        if (p >= 0.10 && p < 0.97) {
          vis.scaffoldGroup.visible = true;
          let scY = 1.0;
          if (p < 0.28) scY = (p - 0.10) / 0.18;
          else if (p > 0.86) scY = Math.max(0.02, 1.0 - (p - 0.86) / 0.11);
          vis.scaffoldGroup.scale.set(1, Math.max(0.04, scY), 1);
        } else {
          vis.scaffoldGroup.visible = false;
        }

        // Stage 3 (16% -> 98%): Real GLB geometry rises bottom-to-top via local clipping plane!
        if (p >= 0.14) {
          vis.riseGroup.visible = true;
          const riseFrac = Math.min(1.0, (p - 0.14) / 0.82);
          const clipWorldY = b.y + riseFrac * (vis.baseH + 0.35);
          vis.clipPlane.constant = clipWorldY;
        } else {
          vis.riseGroup.visible = false;
        }

        // Faint violet upper blueprint guide stays visible while building rises, fades cleanly > 88%
        vis.bpGroup.visible = p < 0.90;
        if (vis.ghostSolid) vis.ghostSolid.material = this.matBpGhostUpper;
        if (vis.ghostWire) vis.ghostWire.material = this.matBpWireViolet;

        // Stage 4: Animated construction dust & woodchip puffs around scaffold while builders hammer
        const activeHammer = b.activeBuilders > 0 || (p > 0.05 && p < 0.95);
        for (const d of vis.dusts) {
          if (!activeHammer) { d.mesh.visible = false; continue; }
          const cyc = ((timeSec * 1.45 + d.phase) % 1.0);
          d.mesh.visible = true;
          const r = Math.max(vis.hw, vis.hd) * (0.72 + cyc * 0.28);
          const py = Math.min(vis.baseH, Math.max(0.4, p * vis.baseH)) + cyc * 1.65;
          d.mesh.position.set(Math.cos(d.ang + timeSec * 0.3) * r, py, Math.sin(d.ang + timeSec * 0.3) * r);
          const sc = Math.sin(cyc * Math.PI) * 1.15;
          d.mesh.scale.setScalar(Math.max(0.05, sc));
        }
      }

      // 2. Project crisp world-space DOM status badge (hidden when far or labels toggled off)
      if (!vis.badgeEl) return;
      const camDist = Math.hypot(b.x - camera.position.x, b.y - camera.position.y, b.z - camera.position.z);
      if (!this.showLabels || camDist > 210) {
        vis.badgeEl.style.display = 'none';
        return;
      }

      this._tmpVec3.set(b.x, b.y + vis.baseH + 1.4, b.z);
      this._tmpVec3.project(camera);
      if (this._tmpVec3.z > 1 || this._tmpVec3.x < -1.1 || this._tmpVec3.x > 1.1 || this._tmpVec3.y < -1.1 || this._tmpVec3.y > 1.1) {
        vis.badgeEl.style.display = 'none';
        return;
      }

      const sx = (this._tmpVec3.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-this._tmpVec3.y * 0.5 + 0.5) * window.innerHeight;
      vis.badgeEl.style.display = 'block';
      vis.badgeEl.style.left = `${sx.toFixed(1)}px`;
      vis.badgeEl.style.top = `${sy.toFixed(1)}px`;

      if (b.state === 'blueprint') {
        vis.badgeEl.className = 'site-badge';
        const parts = [];
        let totNeed = 0, totHave = 0;
        for (const [rk, need] of Object.entries(def.cost || {})) {
          const have = Math.floor(b.delivered[rk] || 0);
          totNeed += need;
          totHave += Math.min(have, need);
          const rm = cfg.RESOURCES[rk];
          parts.push(`${rm ? rm.name : rk} ${have}/${need}`);
        }
        const pct = Math.round((totHave / Math.max(1, totNeed)) * 100);
        vis.badgeEl.innerHTML =
          `<div class="sb-title">📐 蓝图 · ${def.name}</div>` +
          `<div class="sb-sub">备料: ${parts.join(' · ')}</div>` +
          `<div class="sb-bar"><div class="sb-bar-fill" style="width:${pct}%"></div></div>`;
      } else {
        vis.badgeEl.className = 'site-badge constructing';
        const pct = Math.round(b.buildProgress * 100);
        const stageLbl = pct < 18 ? '地基平整与石墩' : (pct < 86 ? '脚手架与主体逐层升起' : '拆脚手架封顶交付');
        vis.badgeEl.innerHTML =
          `<div class="sb-title">🔨 施工中 ${pct}% · ${def.name}</div>` +
          `<div class="sb-sub">${stageLbl}</div>` +
          `<div class="sb-bar"><div class="sb-bar-fill" style="width:${pct}%"></div></div>`;
      }
    }
  }

  global.BuildingConstructionSystem = BuildingConstructionSystem;
})(window);
