// js/sandbox_future.js
// Era 4 Hard-Sci-Fi Planetary Metropolis, Dyson Launch Complex, Starfleet Spaceport & 5 Megastructure Wonders Sandbox!
// Features:
//  - All 50 Sculta 0.4.7 Era 4 Hard-Sci-Fi Assets (LOD0-LOD2, 100% Entity Retention)
//  - 5 Ultimate Megastructure Wonders with live dynamic subnode animation (Space Elevator Climber Pod ascending 116m CNT tether,
//    rotating Dyson Shell, Laplace Wormhole Rings, Equatorial Eden Ringworld, and L1 Magnetic Shield Gyro Rings!)
//  - 3 Complete Live Contactless Maglev & 6-Color Magnetic-Confinement Plasma Production Lines:
//      1. He-3 + D-T Plasma -> Tokamak Fusion -> Hadron Collider & Penning Trap -> Antimatter Bottles / Strangelets / Warp Cores
//      2. X-Ray Cracker + Superheavy Fab -> CNT/Graphene + Superconducting Coils + Quantum Chips -> Solar Sails & Dyson Nodes -> EM-Rail Ejectors & Rocket Silos
//      3. Nanobot Universal Fab -> Nanobot Capsules & Genesis Bio-Seeds -> Interstellar Logistics Tower & Geodesic Biosphere Dome
//  - Orbital & Surface Wargame Starport (42m Twin-Ring Alcubierre Warp Ship, Interstellar Frigates, Mirror-Chrome Neutron-Sheath Droplets,
//    Quad-Tilt Dropships, Hypersonic Spaceplanes, Hover Dual-Railgun Tanks & Surface-to-Orbit Particle-Beam Defense Bastions)
//  - tree.js 6-Tier Terraformed Biosphere Forest (LOD0-LOD5) + 36 Era 4 Astronauts / Fusion Physicists / Eden Citizens
(function () {
  'use strict';

  const SANDBOX_PRESETS = [
    { id: 'overview',    label: '🌌 未来星港总览',       target: [6, 18, 8],      dist: 275, yaw: 0.48, pitch: 0.48 },
    { id: 'elevator',    label: '🗼 太空电梯与生态城',   target: [-74, 34, -44],  dist: 155, yaw: 0.56, pitch: 0.36 },
    { id: 'dyson_line',  label: '☀️ 戴森球与电磁弹射阵', target: [76, 12, -52],   dist: 112, yaw: 0.42, pitch: 0.44 },
    { id: 'antimatter',  label: '⚛️ 聚变/强子环/反物质线',target: [56, 8, 22],     dist: 96,  yaw: 0.38, pitch: 0.44 },
    { id: 'plasma6',     label: '🧪 6色磁约束等离子管廊', target: [34, 5, -14],    dist: 48,  yaw: 0.30, pitch: 0.38 },
    { id: 'starfleet',   label: '🚀 曲率星舰与水滴星港', target: [84, 10, 106],   dist: 115, yaw: -0.34,pitch: 0.40 },
    { id: 'eden_dome',   label: '🌿 伊甸星环与生态穹顶', target: [-82, 12, 68],   dist: 122, yaw: 0.44, pitch: 0.42 },
    { id: 'laplace_l1',  label: '🔮 拉普拉斯脑与L1磁盾', target: [-2, 14, -106],  dist: 118, yaw: 0.24, pitch: 0.40 },
    { id: 'orbit',       label: '⟳ 环绕巡礼',           orbit: true },
  ];

  const GLB_PLACEMENTS = [
    // ==================== 5 ULTIMATE ERA 4 MEGASTRUCTURE WONDERS ====================
    { id: 'won_e4_space_elevator',        x: -88,  z: -62,  ry: 0.0,           scale: 1.0  },
    { id: 'won_e4_dyson_hub',             x: 112,  z: -86,  ry: 0.0,           scale: 1.0  },
    { id: 'won_e4_laplace_nexus',         x: -24,  z: -108, ry: 0.0,           scale: 1.0  },
    { id: 'won_e4_l1_magnetic_shield',    x: 34,   z: -108, ry: 0.0,           scale: 1.0  },
    { id: 'won_e4_equatorial_eden_ring',  x: -98,  z: 96,   ry: 0.0,           scale: 1.0  },

    // ==================== LIFETREE ARCOLOGY, MAGLEV METROPOLIS & TERRAFORMING BIOME ====================
    { id: 'fut_arcology_lifetree',        x: -136, z: -38,  ry: 0.0,           scale: 1.05 },
    { id: 'fut_arcology_lifetree',        x: -44,  z: -36,  ry: 1.05,          scale: 0.96 },
    { id: 'fut_arcology_lifetree',        x: -136, z: 22,   ry: 2.1,           scale: 0.98 },
    { id: 'fut_holo_quantum_nexus',       x: -44,  z: 22,   ry: 0.0,           scale: 1.0  },
    { id: 'fut_gene_ascension_clinic',    x: -88,  z: 24,   ry: 0.0,           scale: 1.0  },
    { id: 'fut_maglev_transit_hub',       x: -86,  z: -4,   ry: 0.0,           scale: 1.0  },
    { id: 'fut_exo_geodesic_dome',        x: -54,  z: 68,   ry: 0.0,           scale: 1.0  },
    { id: 'fut_exo_geodesic_dome',        x: -124, z: 64,   ry: Math.PI / 3,   scale: 0.92 },
    { id: 'fut_sf6_atmo_processor',       x: -146, z: -98,  ry: 0.0,           scale: 1.0  },
    { id: 'fut_hydro_cycle_station',      x: -44,  z: 108,  ry: 0.0,           scale: 1.0  },
    { id: 'fut_drone_swarm_spaceport',    x: -8,   z: 54,   ry: 0.0,           scale: 1.0  },

    // ==================== LINE 1 & 2: DYSON LAUNCH COMPLEX, X-RAY CNT & FUSION-COLLIDER CORE ====================
    { id: 'fut_xray_cracker_cnt',         x: 16,   z: -48,  ry: 0.0,           scale: 1.0  },
    { id: 'fut_superheavy_foundry',       x: 52,   z: -48,  ry: 0.0,           scale: 1.0  },
    { id: 'fut_em_rail_ejector',          x: 86,   z: -44,  ry: -0.35,         scale: 1.0  },
    { id: 'fut_em_rail_ejector',          x: 112,  z: -44,  ry: -0.35,         scale: 1.0  },
    { id: 'fut_em_rail_ejector',          x: 138,  z: -44,  ry: -0.35,         scale: 1.0  },
    { id: 'fut_vertical_launch_silo',     x: 74,   z: -82,  ry: 0.0,           scale: 1.0  },
    { id: 'fut_vertical_launch_silo',     x: 146,  z: -82,  ry: 0.0,           scale: 1.0  },

    { id: 'fut_tokamak_fusion_plant',     x: 18,   z: 16,   ry: 0.0,           scale: 1.0  },
    { id: 'fut_vacuum_radiator_array',    x: 18,   z: -16,  ry: 0.0,           scale: 1.0  },
    { id: 'fut_giant_hadron_ring',        x: 62,   z: 16,   ry: 0.0,           scale: 1.0  },
    { id: 'fut_mini_antimatter_collider', x: 104,  z: 16,   ry: 0.0,           scale: 1.0  },
    { id: 'fut_nano_universal_fab',       x: 52,   z: 54,   ry: 0.0,           scale: 1.0  },
    { id: 'fut_interstellar_logistics_tower', x: 96, z: 54, ry: 0.0,           scale: 1.0  },
    { id: 'fut_interstellar_logistics_tower', x: 140,z: 16, ry: 0.0,           scale: 0.96 },

    // ==================== MODULAR MAGLEV & PLASMA PIPELINE SHOWCASE PIECES ====================
    { id: 'fut_pipe_manifold_rack',       x: 42,   z: -16,  ry: 0.0,           scale: 1.0  },
    { id: 'fut_pipe_plasma_straight',     x: 56,   z: -16,  ry: 0.0,           scale: 1.0  },
    { id: 'fut_pipe_plasma_elbow',        x: 64,   z: -16,  ry: 0.0,           scale: 1.0  },
    { id: 'fut_pipe_maglev_straight',     x: 76,   z: -16,  ry: 0.0,           scale: 1.0  },
    { id: 'fut_pipe_maglev_curve',        x: 86,   z: -16,  ry: 0.0,           scale: 1.0  },
    { id: 'fut_pipe_maglev_splitter',     x: 96,   z: -16,  ry: 0.0,           scale: 1.0  },

    // ==================== SOUTHERN ORBITAL STARPORT & INTERSTELLAR WARGAME FLEET ====================
    { id: 'mil_e4_alcubierre_warp_ship',  x: 94,   z: 118,  ry: Math.PI / 2,   scale: 1.05 },
    { id: 'mil_e4_interstellar_frigate',  x: 42,   z: 116,  ry: Math.PI / 2,   scale: 1.0  },
    { id: 'mil_e4_interstellar_frigate',  x: 144,  z: 116,  ry: Math.PI / 2,   scale: 1.0  },
    { id: 'mil_e4_neutron_sheath_shuttle',x: 62,   z: 92,   ry: Math.PI / 2,   scale: 1.0  },
    { id: 'mil_e4_neutron_sheath_shuttle',x: 124,  z: 92,   ry: -Math.PI / 2,  scale: 1.0  },
    { id: 'mil_e4_armed_dropship',        x: 24,   z: 88,   ry: 0.0,           scale: 1.0  },
    { id: 'mil_e4_hypersonic_fighter',    x: 4,    z: 90,   ry: 0.0,           scale: 1.0  },
    { id: 'mil_e4_hypersonic_fighter',    x: 152,  z: 88,   ry: -0.4,          scale: 1.0  },

    // Surface Hover-Armor Brigade & Planetary Particle-Beam Defense Bastions
    { id: 'mil_e4_orbital_defense_tower', x: -12,  z: 116,  ry: 0.0,           scale: 1.0  },
    { id: 'mil_e4_orbital_defense_tower', x: 156,  z: 54,   ry: -0.6,          scale: 1.0  },
    { id: 'mil_e4_hover_railgun_tank',    x: 122,  z: 52,   ry: 0.0,           scale: 1.0  },
    { id: 'mil_e4_hover_railgun_tank',    x: 130,  z: 52,   ry: 0.0,           scale: 1.0  },
    { id: 'mil_e4_hover_railgun_tank',    x: 126,  z: 66,   ry: 0.15,          scale: 1.0  },
  ];

  // Static Sci-Fi Cargo Staging Pads around Starport & Space Elevator
  const STARPORT_PRODUCT_PADS = [
    { id: 'res_e4_antimatter_bottle',    x: 78,   z: 102, ry: 0.0, scale: 1.45 },
    { id: 'res_e4_antimatter_bottle',    x: 81,   z: 102, ry: 0.4, scale: 1.45 },
    { id: 'res_e4_warp_engine_core',     x: 108,  z: 102, ry: 0.0, scale: 1.45 },
    { id: 'res_e4_antimatter_warhead',   x: 48,   z: 102, ry: 0.0, scale: 1.45 },
    { id: 'res_e4_antimatter_warhead',   x: 51,   z: 102, ry: 0.0, scale: 1.45 },
    { id: 'res_e4_dyson_frame_node',     x: -66,  z: -62, ry: 0.2, scale: 1.45 },
    { id: 'res_e4_solar_sail_pack',      x: 96,   z: -58, ry: 0.0, scale: 1.45 },
    { id: 'res_e4_he3_deuterium_tank',   x: 2,    z: 16,  ry: 0.0, scale: 1.45 },
    { id: 'res_e4_info_wormhole_beacon', x: -10,  z: -98, ry: 0.0, scale: 1.45 },
    { id: 'res_e4_terra_bio_seed',       x: -74,  z: 68,  ry: 0.0, scale: 1.45 },
  ];

  class FutureSandboxWorld {
    constructor(scene, futureManifest) {
      this.scene = scene;
      this.manifest = futureManifest;
      this.assetMap = new Map(futureManifest.assets.map((a) => [a.id, a]));

      this.root = new THREE.Group();
      this.root.name = 'era4_future_sandbox';
      this.scene.add(this.root);

      this.bldgLod = 'lod0';
      this.worldLod = 0;
      this.treeStyle = 'painterly';
      this.treeSeason = 'summer';
      this.flowEnabled = true;

      this.glbInstances = [];
      this.staticProdInstances = [];
      this.dynamicSubnodes = []; // { node, type } for live Megastructure & Reactor animation!
      this.maglevCapsule = null;
      this.maglevPhase = 0.25;
      this.citizens = [];
      this.pickables = [];

      this.treeGroup = new THREE.Group();
      this.treeGroup.name = 'terraformed_biosphere_forest';
      this.root.add(this.treeGroup);
      this.treeSpots = [];
      this.treeDataCache = new Map();
      this.treeStats = { count: 0, trisPerLod: [0, 0, 0, 0, 0, 0] };
      this.pipelineSys = null;
    }

    setVisible(v) { this.root.visible = v; }

    async build(onProgress) {
      this._buildPlanetaryTerrainAndStarport();
      this._buildMaglevBoulevardsAndElevatedTransit();

      const uniqueIds = [...new Set(GLB_PLACEMENTS.map((p) => p.id))];
      let loaded = 0;
      for (const id of uniqueIds) {
        const asset = this.assetMap.get(id);
        loaded++;
        if (onProgress) onProgress(loaded, uniqueIds.length, asset ? asset.name : id);
        if (asset && asset.files && asset.files.lod0) {
          await window.FutureGLBLoader.load(asset.files.lod0);
        }
      }

      for (const p of GLB_PLACEMENTS) {
        const asset = this.assetMap.get(p.id);
        if (!asset || !asset.files || !asset.files.lod0) continue;
        const model = await window.FutureGLBLoader.load(asset.files.lod0);
        const holder = new THREE.Group();
        holder.position.set(p.x, p.y || 0, p.z);
        holder.rotation.y = p.ry || 0;
        const sc = p.scale || 1.0;
        model.scale.setScalar(sc);
        holder.add(model);
        holder.userData.asset = asset;
        holder.traverse((c) => { if (c.isMesh) c.userData.pickAsset = asset; });
        this._registerDynamicHooks(model, asset.id);

        this.root.add(holder);
        this.pickables.push(holder);
        this.glbInstances.push({
          group: holder,
          asset,
          lodCache: { lod0: model },
          activeLod: 'lod0',
          scale: sc,
        });
      }

      for (const sp of STARPORT_PRODUCT_PADS) {
        const asset = this.assetMap.get(sp.id);
        if (!asset) continue;
        const m = await window.FutureGLBLoader.load(asset.files.lod0);
        const holder = new THREE.Group();
        holder.position.set(sp.x, 0, sp.z);
        holder.rotation.y = sp.ry || 0;
        m.scale.setScalar(sp.scale || 1.0);
        holder.add(m);
        holder.userData.asset = asset;
        holder.traverse((c) => { if (c.isMesh) c.userData.pickAsset = asset; });
        this.root.add(holder);
        this.pickables.push(holder);
        this.staticProdInstances.push({ group: holder, asset, lodCache: { lod0: m }, activeLod: 'lod0', scale: sp.scale || 1.0 });
      }

      await this._buildSciFiMaglevPipelines();
      this._buildTreeForest();
      this._buildCitizens();
    }

    _registerDynamicHooks(modelRoot, assetId) {
      modelRoot.traverse((nd) => {
        if (!nd.name) return;
        if (assetId === 'won_e4_space_elevator' && nd.name.includes('climber_pod')) {
          this.dynamicSubnodes.push({ node: nd, type: 'climber', baseY: nd.position.y });
        } else if (
          nd.name.includes('dyson_shell') ||
          nd.name.includes('wormhole_rings') ||
          nd.name.includes('gyro_rings') ||
          nd.name.includes('holo_rings') ||
          nd.name.includes('orbital_ring')
        ) {
          this.dynamicSubnodes.push({ node: nd, type: 'spin_y' });
        }
      });
    }

    _buildPlanetaryTerrainAndStarport() {
      const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

      // 3800m x 3800m Terraformed Planetary Plain (emerald-teal terraformed biome + basalt ridges)
      const horizonPlain = new THREE.Mesh(
        new THREE.PlaneGeometry(3800, 3800),
        new THREE.MeshStandardMaterial({ color: lin(0x36544a), roughness: 0.90, metalness: 0.04 })
      );
      horizonPlain.rotation.x = -Math.PI / 2;
      horizonPlain.position.set(0, -0.16, -450);
      this.root.add(horizonPlain);

      // Terraformed Metropolis & Dyson Complex Raised Continental Platform
      const land = new THREE.Mesh(
        new THREE.BoxGeometry(390, 2.2, 310),
        new THREE.MeshStandardMaterial({ color: lin(0x416456), roughness: 0.88 })
      );
      land.position.set(4, -1.12, -10);
      land.receiveShadow = true;
      this.root.add(land);

      // Western Arcology & Biosphere Titanium-Slate Plaza Deck
      const cityPlaza = new THREE.Mesh(
        new THREE.BoxGeometry(168, 0.09, 246),
        new THREE.MeshStandardMaterial({ color: lin(0x7c8794), roughness: 0.56, metalness: 0.16 })
      );
      cityPlaza.position.set(-88, 0.015, -2);
      cityPlaza.receiveShadow = true;
      this.root.add(cityPlaza);

      // Eastern Post-Scarcity Fusion, Dyson & Orbital Starport Composite Apron
      const indDeck = new THREE.Mesh(
        new THREE.BoxGeometry(182, 0.09, 260),
        new THREE.MeshStandardMaterial({ color: lin(0x495362), roughness: 0.62, metalness: 0.24 })
      );
      indDeck.position.set(84, 0.015, 6);
      indDeck.receiveShadow = true;
      this.root.add(indDeck);

      // Southern Terraformed Eden Ocean & Reflective Coastal Embankment (z > 144)
      const seawall = new THREE.Mesh(
        new THREE.BoxGeometry(390, 2.5, 2.4),
        new THREE.MeshStandardMaterial({ color: lin(0xaeb9c6), roughness: 0.42, metalness: 0.28 })
      );
      seawall.position.set(4, -1.12, 144.5);
      this.root.add(seawall);

      const ocean = new THREE.Mesh(
        new THREE.PlaneGeometry(3800, 2400),
        new THREE.MeshStandardMaterial({ color: lin(0x165e88), roughness: 0.12, metalness: 0.26, envMapIntensity: 1.65 })
      );
      ocean.rotation.x = -Math.PI / 2;
      ocean.position.set(0, -1.35, 1345);
      this.root.add(ocean);
    }

    _buildMaglevBoulevardsAndElevatedTransit() {
      const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();
      const roadMat = new THREE.MeshStandardMaterial({ color: lin(0x232a34), roughness: 0.54, metalness: 0.22 });
      const cyanStrip = new THREE.MeshStandardMaterial({ color: lin(0x38ebff), emissive: lin(0x1ec8e8), emissiveIntensity: 1.25 });
      const tiWhite = new THREE.MeshStandardMaterial({ color: lin(0xe2eaf2), metalness: 0.28, roughness: 0.26 });

      const addSciFiAvenue = (x, z, w, l, horiz) => {
        const rd = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, l), roadMat);
        rd.position.set(x, 0.04, z);
        rd.receiveShadow = true;
        this.root.add(rd);

        // Glowing Inductive EV / Hover-Vehicle Guidance Strip down centerline
        const glow = new THREE.Mesh(
          new THREE.BoxGeometry(horiz ? w - 4 : 0.18, 0.025, horiz ? 0.18 : l - 4),
          cyanStrip
        );
        glow.position.set(x, 0.09, z);
        this.root.add(glow);
      };

      addSciFiAvenue(4, -70, 344, 8.6, true);
      addSciFiAvenue(4, -4,  344, 9.2, true);
      addSciFiAvenue(4, 76,  344, 8.8, true);
      addSciFiAvenue(-4, 6,  9.2, 256, false);

      // 310m ELEVATED CONTACTLESS SUPERCONDUCTING MAGLEV TRANSIT GUIDEWAY along z = -4 (matching `fut_maglev_transit_hub` Z=7.4m!)
      const yGuide = 7.42;
      const spans = [[-162, -106], [-66, 158]];
      spans.forEach(([x0, x1]) => {
        const len = x1 - x0;
        const cx = (x0 + x1) * 0.5;
        const beam = new THREE.Mesh(new THREE.BoxGeometry(len, 0.46, 8.4), roadMat);
        beam.position.set(cx, yGuide - 0.24, -4);
        this.root.add(beam);

        [-3.2, 3.2].forEach((dz) => {
          [-0.78, 0.78].forEach((rOff) => {
            const strip = new THREE.Mesh(new THREE.BoxGeometry(len, 0.10, 0.12), cyanStrip);
            strip.position.set(cx, yGuide + 0.05, -4 + dz + rOff);
            this.root.add(strip);
          });
        });

        for (let px = x0 + 8; px <= x1 - 6; px += 18) {
          const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.68, yGuide - 0.3, 10), tiWhite);
          pylon.position.set(px, (yGuide - 0.3) * 0.5, -4);
          this.root.add(pylon);
        }
      });

      // Live Animated Hovering Titanium-White Maglev Capsule Train gliding along the 310m Elevated Guideway (z = -0.8m, y = 8.95m)!
      const trainGrp = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, 15.5, 16), tiWhite);
      body.rotation.z = Math.PI / 2;
      trainGrp.add(body);
      [-7.75, 7.75].forEach((nx) => {
        const nose = new THREE.Mesh(new THREE.SphereGeometry(1.12, 16, 12), tiWhite);
        nose.scale.set(2.1, 0.96, 0.96);
        nose.position.x = nx;
        trainGrp.add(nose);
      });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(17.6, 0.14, 2.30), cyanStrip);
      strip.position.y = -0.25;
      trainGrp.add(strip);
      trainGrp.position.set(0, yGuide + 1.48, -0.8);
      this.root.add(trainGrp);
      this.maglevCapsule = trainGrp;
    }

    async _buildSciFiMaglevPipelines() {
      const sys = new window.SciFiMaglevPipelineSystem(this.root, this.manifest);
      this.pipelineSys = sys;

      // =========================================================================
      // 1. 6-COLOR MAGNETIC-CONFINEMENT TRANSPARENT PLASMA / CRYO PIPE NETWORK
      // =========================================================================
      // Helium-3 (Ice Blue) & Deuterium-Tritium (Electric Cyan) -> Tokamak Fusion Plant (18, 16)
      sys.addPlasmaPipeLine([[-32, 2.4, 108], [-18, 2.4, 108], [-18, 2.4, 19], [6, 2.4, 19]], 'he3', { radius: 0.38 });
      sys.addPlasmaPipeLine([[6, 2.8, 13], [-14, 2.8, 13], [-14, 2.8, -56], [-74, 2.8, -56]], 'deut', { radius: 0.38 });

      // Quark-Gluon / Fusion Energy Plasma (Golden Amber): Tokamak -> Vacuum Radiator, Giant Hadron Ring & Dyson Hub!
      sys.addPlasmaPipeLine([[18, 3.0, 4], [18, 3.0, -8]], 'qgp', { radius: 0.40 });
      sys.addPlasmaPipeLine([[30, 2.6, 16], [48, 2.6, 16]], 'qgp', { radius: 0.40 });
      sys.addPlasmaPipeLine([[76, 3.2, 16], [92, 3.2, 16]], 'qgp', { radius: 0.38 });

      // Antimatter Positron Stream (Luminous Violet-Pink): Penning Antimatter Collider -> Vertical Dyson Rocket Silo & Starport!
      sys.addPlasmaPipeLine([[114, 3.6, 16], [124, 3.6, 16], [124, 3.6, -78], [134, 3.6, -78]], 'anti', { radius: 0.38 });
      sys.addPlasmaPipeLine([[104, 3.8, 26], [104, 3.8, 38], [116, 3.8, 38], [116, 3.8, 98]], 'anti', { radius: 0.38 });

      // Nanobot Colloid (Emerald-Silver): Nanobot Universal Fab -> Gene Ascension Clinic & Geodesic Biosphere Dome!
      sys.addPlasmaPipeLine([[52, 2.8, 44], [52, 2.8, 34], [-76, 2.8, 34], [-76, 2.8, 26]], 'nano', { radius: 0.36 });

      // SF6 Terraforming Greenhouse Gas (Warm Orange): SF6 Atmo Processor -> X-Ray Cracker!
      sys.addPlasmaPipeLine([[-134, 3.2, -98], [-134, 3.2, -82], [4, 3.2, -82], [4, 3.2, -48]], 'sf6', { radius: 0.36 });

      // Parallel 6-Plasma Transparent Showcase Conduit Array at (x = 28..52, z = -22..-10) for instant visual comparison!
      const all6 = ['he3', 'deut', 'anti', 'qgp', 'nano', 'sf6'];
      all6.forEach((pk, idx) => {
        const py = idx < 3 ? 2.4 : 4.1;
        const pz = -17.6 + (idx % 3) * 1.6;
        sys.addPlasmaPipeLine([[30, py, pz], [54, py, pz]], pk, { radius: 0.34, speed: 4.8 });
      });

      // =========================================================================
      // 2. CONTACTLESS SUPERCONDUCTING MAGLEV LOGISTICS RAILS (FLOATING 3D PRODUCTS!)
      // =========================================================================
      // Line A: X-Ray Cracker -> CNT/Graphene -> Superheavy Foundry -> Superconducting Coils -> EM-Rail Ejector Battery & Rocket Silos!
      await sys.addMaglevLine([[26, 1.35, -48], [42, 1.35, -48]], 'res_e4_cnt_graphene', { spacing: 3.8, speed: 3.2, itemScale: 0.88 });
      await sys.addMaglevLine([[62, 1.35, -48], [76, 1.35, -48]], 'res_e4_supercond_coil', { spacing: 3.8, speed: 3.4, itemScale: 0.86 });
      await sys.addMaglevLine([[76, 1.45, -56], [138, 1.45, -56]], 'res_e4_solar_sail_pack', { spacing: 4.6, speed: 3.8, itemScale: 0.86 });
      await sys.addMaglevLine([[52, 1.5, -58], [52, 1.5, -82], [63, 1.5, -82]], 'res_e4_dyson_frame_node', { spacing: 4.4, speed: 3.5, itemScale: 0.88 });

      // Line B: Holo-Quantum Nexus -> Quantum Chips -> Laplace Nexus & Interstellar Logistics Tower!
      await sys.addMaglevLine([[-32, 1.4, 22], [-32, 1.4, 38], [40, 1.4, 38], [40, 1.4, 54]], 'res_e4_quantum_chip', { spacing: 5.2, speed: 4.0, itemScale: 0.88 });

      // Line C: Giant Hadron Ring -> Strangelet Cores -> Antimatter Trap -> Antimatter Penning Bottles & Warp Cores -> Starport & ILS Tower!
      await sys.addMaglevLine([[74, 1.45, 22], [94, 1.45, 22]], 'res_e4_strangelet_core', { spacing: 3.8, speed: 3.2, itemScale: 0.86 });
      await sys.addMaglevLine([[114, 1.45, 22], [130, 1.45, 22]], 'res_e4_antimatter_bottle', { spacing: 3.6, speed: 3.2, itemScale: 0.88 });
      await sys.addMaglevLine([[96, 1.5, 65], [96, 1.5, 102]], 'res_e4_warp_engine_core', { spacing: 4.6, speed: 3.6, itemScale: 0.88 });

      // Line D: Nanobot Universal Fab -> Nanobot Capsules & Metamaterial Armor -> ILS Tower & Drone Spaceport!
      await sys.addMaglevLine([[63, 1.4, 54], [85, 1.4, 54]], 'res_e4_nanobot_capsule', { spacing: 3.8, speed: 3.3, itemScale: 0.88 });
      await sys.addMaglevLine([[41, 1.4, 54], [6, 1.4, 54]], 'res_e4_polymer_composite', { spacing: 4.6, speed: 3.5, itemScale: 0.88 });
    }

    _generateTreeSpots() {
      const specs = [];
      let seed = 44019;
      const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      const types = ['oak', 'maple', 'birch', 'pine', 'spruce'];

      // 1. Biophilic Arcology & Biosphere Park Corridors
      for (let x = -154; x <= -18; x += 16) {
        specs.push({ x, z: -12, species: 'birch', scale: 0.82, rotY: rand() * 6.28 });
        specs.push({ x, z: 44,  species: 'maple', scale: 0.84, rotY: rand() * 6.28 });
      }
      // Lush Terraformed Eden Ring Garden around (-98, 96)
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        specs.push({ x: -98 + Math.cos(ang) * 26, z: 96 + Math.sin(ang) * 24, species: types[a % types.length], scale: 0.90, rotY: rand() * 6.28 });
      }
      // Northern Terraformed Planetary Forest Belt (110 trees)
      for (let i = 0; i < 110; i++) {
        const x = -175 + rand() * 360;
        const z = -134 - rand() * 64;
        specs.push({ x, z, species: types[Math.floor(rand() * types.length)], scale: 0.88 + rand() * 0.45, rotY: rand() * 6.28 });
      }
      // Outer Horizon Biosphere Ring for 795m / 1880m LOD4-5 overview (100 trees)
      for (let i = 0; i < 100; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side < 0 ? (-186 - rand() * 140) : (186 + rand() * 140);
        const z = -170 + rand() * 290;
        specs.push({ x, z, species: types[Math.floor(rand() * types.length)], scale: 0.92 + rand() * 0.50, rotY: rand() * 6.28 });
      }
      this.treeSpots = specs;
    }

    _getSpeciesData(species, seedIdx) {
      const A = window.MedievalAssets;
      const key = `${this.treeStyle}_${this.treeSeason}_${species}`;
      if (!this.treeDataCache.has(key)) {
        const data = A.buildTreeInstancedData(species, {
          style: this.treeStyle,
          season: this.treeSeason,
          seed: 901 + seedIdx * 59,
          normalizeHeight: species === 'spruce' || species === 'pine' ? 11.6 : 9.2,
        });
        this.treeDataCache.set(key, data);
      }
      return this.treeDataCache.get(key);
    }

    _buildTreeForest() {
      const A = window.MedievalAssets;
      if (!A || !A.buildTreeInstancedData) return;
      if (this.treeSpots.length === 0) this._generateTreeSpots();

      while (this.treeGroup.children.length > 0) {
        this.treeGroup.remove(this.treeGroup.children[0]);
      }

      const geoTris = (geo) => {
        if (!geo) return 0;
        return geo.index ? geo.index.count / 3 : (geo.attributes.position ? geo.attributes.position.count / 3 : 0);
      };

      const lodKey = `lod${this.worldLod}`;
      const bySpecies = new Map();
      this.treeSpots.forEach((sp) => {
        if (!bySpecies.has(sp.species)) bySpecies.set(sp.species, []);
        bySpecies.get(sp.species).push(sp);
      });

      const dummy = new THREE.Object3D();
      const tierSums = [0, 0, 0, 0, 0, 0];
      let seedIdx = 0;

      for (const [species, list] of bySpecies.entries()) {
        seedIdx++;
        const data = this._getSpeciesData(species, seedIdx);

        for (let lv = 0; lv <= 5; lv++) {
          const td = data.lods[`lod${lv}`] || data.lods.lod0;
          const perTree = geoTris(td.barkGeo) + geoTris(td.leafGeo) + geoTris(td.fruitGeo);
          tierSums[lv] += Math.round(perTree * list.length);
        }

        const tier = data.lods[lodKey] || data.lods.lod0;
        const addInst = (geo, mat) => {
          if (!geo || !mat) return;
          const im = new THREE.InstancedMesh(geo, mat, list.length);
          im.castShadow = this.worldLod <= 2;
          im.receiveShadow = true;
          list.forEach((sp, idx) => {
            dummy.position.set(sp.x, 0, sp.z);
            dummy.rotation.set(0, sp.rotY, 0);
            dummy.scale.setScalar(sp.scale);
            dummy.updateMatrix();
            im.setMatrixAt(idx, dummy.matrix);
          });
          im.instanceMatrix.needsUpdate = true;
          this.treeGroup.add(im);
        };

        addInst(tier.barkGeo, tier.barkMat);
        addInst(tier.leafGeo, tier.leafMat);
        if (tier.fruitGeo && tier.fruitMat) addInst(tier.fruitGeo, tier.fruitMat);
      }

      this.treeStats = { count: this.treeSpots.length, trisPerLod: tierSums };
    }

    _buildCitizens() {
      const ch = window.FutureCharacterHelper;
      if (!ch) return;
      const roles = ch.getEra4Roles();
      if (!roles.length) return;

      const spots = [
        [-66, -48], [-110, -48], [-64, 12], [-108, 12], [-88, 46], [-54, 48],
        [-72, 92], [-122, 92], [-24, -84], [34, -84], [92, -68], [126, -68],
        [34, -32], [68, -32], [104, -32], [38, 2], [82, 2], [120, 2],
        [24, 38], [72, 38], [112, 38], [18, 70], [64, 70], [108, 70],
        [36, 100], [72, 100], [114, 100], [140, 100], [-16, 82], [-32, 68],
        [6, -24], [6, 28], [-22, -24], [-62, -24], [144, -24], [144, 36],
      ];

      spots.forEach((pt, idx) => {
        const r = roles[idx % roles.length];
        const mode = idx % 3 === 0 ? 'walk' : (idx % 3 === 1 ? 'work' : 'idle');
        const mesh = ch.createFutureCitizenMesh(r.id, { mode, phase: idx * 0.72 });
        if (!mesh) return;
        mesh.position.set(pt[0], 0.10, pt[1]);
        mesh.rotation.y = (idx * 1.21) % (Math.PI * 2);
        this.root.add(mesh);
        this.citizens.push(mesh);
      });
    }

    async setWorldLod(wLod) {
      const nextLod = Math.max(0, Math.min(5, wLod | 0));
      this.worldLod = nextLod;
      this._buildTreeForest();

      const bIdx = nextLod <= 1 ? 0 : (nextLod <= 3 ? 1 : 2);
      const bKey = bIdx === 0 ? 'lod0' : (bIdx === 1 ? 'lod1' : 'lod2');
      if (this.bldgLod === bKey) return;
      this.bldgLod = bKey;

      const switchList = [...this.glbInstances, ...this.staticProdInstances];
      await Promise.all(switchList.map(async (inst) => {
        if (inst.activeLod === bKey) return;
        const oldM = inst.lodCache[inst.activeLod];
        if (oldM) oldM.visible = false;
        let nextM = inst.lodCache[bKey];
        if (!nextM && inst.asset.files[bKey]) {
          nextM = await window.FutureGLBLoader.load(inst.asset.files[bKey]);
          nextM.scale.setScalar(inst.scale || 1.0);
          if (inst.group.userData.asset) {
            nextM.traverse((c) => { if (c.isMesh) c.userData.pickAsset = inst.group.userData.asset; });
          }
          inst.group.add(nextM);
          inst.lodCache[bKey] = nextM;
        }
        if (nextM) nextM.visible = true;
        inst.activeLod = bKey;
      }));

      if (this.pipelineSys) {
        await this.pipelineSys.setBuildingLod(bKey);
      }
    }

    setTreeStyle(style) {
      this.treeStyle = style;
      this._buildTreeForest();
    }

    setTreeSeason(season) {
      this.treeSeason = season;
      this._buildTreeForest();
    }

    setFlowEnabled(flag) {
      this.flowEnabled = !!flag;
      if (this.pipelineSys) this.pipelineSys.setFlowEnabled(flag);
    }

    getTelemetry() {
      const bTotals = [0, 0, 0];
      for (const inst of this.glbInstances) {
        bTotals[0] += inst.asset.lod.lod0Tris || 0;
        bTotals[1] += inst.asset.lod.lod1Tris || 0;
        bTotals[2] += inst.asset.lod.lod2Tris || 0;
      }

      const pTotals = this.pipelineSys ? this.pipelineSys.getLodTotals() : [0, 0, 0];
      for (const sp of this.staticProdInstances) {
        pTotals[0] += sp.asset.lod.lod0Tris || 0;
        pTotals[1] += sp.asset.lod.lod1Tris || 0;
        pTotals[2] += sp.asset.lod.lod2Tris || 0;
      }

      const bIdx = this.bldgLod === 'lod0' ? 0 : (this.bldgLod === 'lod1' ? 1 : 2);
      const tTotals = this.treeStats.trisPerLod;
      return {
        placements: this.glbInstances.length,
        bldgLod: this.bldgLod.toUpperCase(),
        bldgTris: bTotals[bIdx],
        bldgLodTotals: bTotals,
        pipeResTotals: pTotals,
        pipeResTris: pTotals[bIdx],
        activeItems: (this.pipelineSys ? this.pipelineSys.getTotalItemCount() : 0) + this.staticProdInstances.length,
        worldLod: this.worldLod,
        trees: this.treeStats.count,
        treeTris: tTotals[this.worldLod] || 0,
        treeLodTotals: tTotals,
        citizens: this.citizens.length,
      };
    }

    update(dt, timeSec) {
      if (!this.root.visible) return;
      if (this.pipelineSys) this.pipelineSys.update(dt);

      if (this.flowEnabled) {
        // Animate elevated Maglev Capsule Train gliding contactlessly across the 310m city guideway!
        if (this.maglevCapsule) {
          this.maglevPhase = (this.maglevPhase + dt * 0.085) % 1;
          this.maglevCapsule.position.x = -155 + this.maglevPhase * 310;
        }
        // Animate Space Elevator Climber Pod & Megastructure Dyson/Wormhole/Eden/L1 Rings!
        for (const h of this.dynamicSubnodes) {
          if (h.type === 'climber') {
            h.node.position.y = h.baseY + Math.sin(timeSec * 0.55) * 26.0;
          } else if (h.type === 'spin_y') {
            h.node.rotation.y += dt * 0.32;
          }
        }
      }

      if (window.FutureCharacterHelper) {
        for (const c of this.citizens) {
          window.FutureCharacterHelper.updateWorkerPose(c, timeSec);
        }
      }
    }
  }

  window.FutureSandboxWorld = FutureSandboxWorld;
  window.FUTURE_SANDBOX_PRESETS = SANDBOX_PRESETS;
})();
