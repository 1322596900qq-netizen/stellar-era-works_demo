// js/sandbox_modern.js
// Era 3 Modern Metropolis, Captain-of-Industry Live Automated Pipelines & 5 Modern Wonders Sandbox!
// Combines:
//  - 16 Reused CBD50 Parametric Skyscrapers (real procedural LOD0/1/2 switching!)
//  - 34 Reused Modern 83 Urban / Civic / Tech / Industrial GLB Buildings (LOD0-LOD2)
//  - ALL 31 New Sculta Modern Facilities, Modular Pipeline Pieces & 5 Monumental Modern Wonders (LOD0-LOD2)
//  - 3 Complete Live Captain-of-Industry Automated Pipelines:
//      1. Petrochem 10-Fluid Transparent Sight-Glass Network (Crude, Diesel, Heavy, Naphtha, Water, Brine, Waste, Acid, Steam, Gas)
//      2. Semiconductor Cleanroom Conveyor Line (Quartz Sand + Copper Wire + Pellets -> Silicon Wafers -> Gold-Finger PCBs -> Microchips)
//      3. EV Heavy Assembly -> Container Deep-Water Port Line (Lithium Packs + Steel Coils + Tires -> Auto -> CNC/Appliances -> 20ft Containers)
//  - tree.js 6-Tier Urban Park & Horizon Forest (LOD0-LOD5) + 36 Era 3 Blockman Workers
(function () {
  'use strict';

  const SANDBOX_PRESETS = [
    { id: 'overview',   label: '🌐 现代都会总览',     target: [18, 16, 16],    dist: 275, yaw: 0.46, pitch: 0.50 },
    { id: 'hsr_line',   label: '🚄 复兴号高架高铁',   target: [-22, 11, 62],   dist: 66,  yaw: 0.38, pitch: 0.38 },
    { id: 'mil_base',   label: '🪖 陆海空军工基地',   target: [188, 8, 22],    dist: 128, yaw: -0.44,pitch: 0.46 },
    { id: 'carrier_csg',label: '⚓ 航母打击群与深水港', target: [84, 6, 148],   dist: 96,  yaw: 0.28, pitch: 0.38 },
    { id: 'pipelines',  label: '➰ 自动化流水线核心', target: [66, 6, 18],     dist: 96,  yaw: 0.46, pitch: 0.48 },
    { id: 'fluids10',   label: '🧪 10色流体管网',     target: [58, 5, -24],    dist: 52,  yaw: 0.34, pitch: 0.40 },
    { id: 'semicon',    label: '💻 芯片/PCB传送带',   target: [94, 4, 42],     dist: 58,  yaw: 0.54, pitch: 0.42 },
    { id: 'cbd_sky',    label: '🏙️ CBD摩天群与云巅塔', target: [-84, 34, -64], dist: 155, yaw: 0.58, pitch: 0.36 },
    { id: 'wonders',    label: '🌉 跨海大桥与歌剧院', target: [-48, 12, 134],  dist: 130, yaw: 0.30, pitch: 0.34 },
    { id: 'orbit',      label: '⟳ 环绕巡礼',         orbit: true },
  ];

  // Reused CBD50 parametric skyscraper placements (exact IDs from CBDLab.CATALOG!)
  const CBD50_PLACEMENTS = [
    { id: 'cbd_01_spiral_spire',        x: -116, z: -88, ry: 0.0,  hScale: 1.05, wScale: 0.92, dScale: 0.92 },
    { id: 'cbd_03_pagoda_tiers',        x: -116, z: -50, ry: 0.0,  hScale: 0.95, wScale: 0.88, dScale: 0.88 },
    { id: 'cbd_04_y_buttress',          x: -116, z: -20, ry: 0.4,  hScale: 0.88, wScale: 0.85, dScale: 0.85 },
    { id: 'cbd_02_aperture_monolith',   x: -54,  z: -90, ry: 0.0,  hScale: 1.02, wScale: 0.90, dScale: 0.90 },
    { id: 'cbd_16_twin_skybridge',      x: -54,  z: -48, ry: 0.0,  hScale: 0.92, wScale: 0.90, dScale: 0.90 },
    { id: 'cbd_08_pingan_chevron',      x: -54,  z: -16, ry: 0.0,  hScale: 0.86, wScale: 0.86, dScale: 0.86 },
    { id: 'cbd_09_gherkin_dome',        x: -84,  z: -100,ry: 0.0,  hScale: 0.92, wScale: 0.88, dScale: 0.88 },
    { id: 'cbd_07_citic_zun',           x: -84,  z: -24, ry: 0.0,  hScale: 0.90, wScale: 0.88, dScale: 0.88 },
    { id: 'cbd_06_shard_prism',         x: -144, z: -72, ry: 0.0,  hScale: 0.90, wScale: 0.88, dScale: 0.88 },
    { id: 'cbd_17_gate_arch',           x: -144, z: -32, ry: Math.PI / 2, hScale: 0.85, wScale: 0.90, dScale: 0.90 },
    { id: 'cbd_35_chicago_bundle',      x: -26,  z: -74, ry: 0.0,  hScale: 0.88, wScale: 0.86, dScale: 0.86 },
    { id: 'cbd_36_spiral_gardens',      x: -26,  z: -34, ry: 0.0,  hScale: 0.82, wScale: 0.86, dScale: 0.86 },
    { id: 'cbd_41_exoskeleton_tech',    x: -144, z: -104,ry: 0.0,  hScale: 0.84, wScale: 0.85, dScale: 0.85 },
    { id: 'cbd_49_canary_pyramid_hq',   x: -84,  z: 14,  ry: 0.0,  hScale: 0.76, wScale: 0.86, dScale: 0.86 },
    { id: 'cbd_50_curved_crescent_hq',  x: -116, z: 14,  ry: 0.0,  hScale: 0.80, wScale: 0.85, dScale: 0.85 },
    { id: 'cbd_24_cheesegrater_wedge',  x: -54,  z: 14,  ry: 0.0,  hScale: 0.78, wScale: 0.84, dScale: 0.84 },
  ];

  // Unified GLB placements (New 31 Modern + Reused Modern 83)
  const GLB_PLACEMENTS = [
    // ==================== 5 MONUMENTAL MODERN WONDERS ====================
    { id: 'won_mod_sky_needle',        x: -84,  z: -62,  ry: 0.0,           scale: 1.05 },
    { id: 'won_mod_olympic_stadium',   x: -116, z: 82,   ry: 0.0,           scale: 1.0  },
    { id: 'won_mod_particle_collider', x: 22,   z: -98,  ry: 0.0,           scale: 1.0  },
    { id: 'won_mod_sail_opera',        x: -12,  z: 138,  ry: Math.PI,       scale: 1.02 },
    { id: 'won_mod_cable_bridge',      x: -86,  z: 148,  ry: 0.0,           scale: 1.08 },

    // ==================== PIPELINE 1: PETROCHEM & 10-COLOR FLUID NETWORK ====================
    { id: 'tech_oil_pumpjack',         x: 12,   z: -48,  ry: 0.0,           scale: 0.92 },
    { id: 'mod_coi_distillation_tower',x: 44,   z: -48,  ry: 0.0,           scale: 1.0  },
    { id: 'mod_coi_tank_farm',         x: 82,   z: -48,  ry: 0.0,           scale: 1.0  },
    { id: 'mod_coi_fluid_pump_hub',    x: 106,  z: -48,  ry: 0.0,           scale: 1.0  },
    { id: 'mod_gas_turbine_ccgt',      x: 132,  z: -44,  ry: -Math.PI / 2,  scale: 1.0  },
    { id: 'tech_sour_scrubber',        x: 14,   z: -16,  ry: 0.0,           scale: 0.92 },
    { id: 'mod_asphalt_batch_plant',   x: 44,   z: -16,  ry: 0.0,           scale: 1.0  },
    { id: 'mod_coi_hydrocracker_unit', x: 78,   z: -16,  ry: 0.0,           scale: 1.0  },
    { id: 'tech_polymer_plant',        x: 108,  z: -16,  ry: 0.0,           scale: 0.92 },
    { id: 'tech_chem_acid_ammonia',    x: 14,   z: 14,   ry: 0.0,           scale: 0.92 },
    { id: 'mod_chlor_alkali_plant',    x: 44,   z: 14,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_nitration_tnt_plant',   x: 14,   z: 44,   ry: 0.0,           scale: 1.0  },

    // ==================== PIPELINE 2: SEMICONDUCTOR CLEANROOM CONVEYOR LINE ====================
    { id: 'tech_polysi_cvd',           x: 76,   z: 14,   ry: 0.0,           scale: 0.90 },
    { id: 'tech_copper_electrolysis',  x: 104,  z: 14,   ry: 0.0,           scale: 0.90 },
    { id: 'mod_synthetic_rubber_plant',x: 134,  z: 14,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_lithium_battery_fab',   x: 46,   z: 44,   ry: 0.0,           scale: 1.0  },
    { id: 'tech_wafer_fab',            x: 82,   z: 44,   ry: 0.0,           scale: 0.92 },
    { id: 'tech_smt_electronics',      x: 112,  z: 44,   ry: 0.0,           scale: 0.92 },
    { id: 'mod_drone_logistics_hub',   x: 138,  z: 44,   ry: -Math.PI / 2,  scale: 1.0  },

    // ==================== PIPELINE 3: EV HEAVY ASSEMBLY & DEEP-WATER PORT ====================
    { id: 'tech_steel_bof_caster',     x: 14,   z: 76,   ry: 0.0,           scale: 0.92 },
    { id: 'mod_freight_interchange',   x: 46,   z: 76,   ry: 0.0,           scale: 1.0  },
    { id: 'tech_auto_assembly',        x: 80,   z: 76,   ry: 0.0,           scale: 0.92 },
    { id: 'mod_coi_belt_warehouse',    x: 112,  z: 76,   ry: 0.0,           scale: 1.0  },
    { id: 'tech_desalination',         x: 18,   z: 108,  ry: Math.PI,       scale: 0.92 },
    { id: 'uni_port_crane',            x: 48,   z: 113,  ry: 0.0,           scale: 0.95 },
    { id: 'mod_container_terminal_hub',x: 84,   z: 108,  ry: 0.0,           scale: 1.0  },
    { id: 'uni_port_crane',            x: 120,  z: 113,  ry: 0.0,           scale: 0.95 },
    { id: 'uni_cargo_ship',            x: 86,   z: 140,  ry: Math.PI / 2,   scale: 1.0  },

    // ==================== MODULAR PIPELINE SHOWCASE PIECES (ALL 10 SCULTA MODULES) ====================
    { id: 'pipe_belt_balancer',        x: 64,   z: 28,   ry: 0.0,           scale: 1.0  },
    { id: 'pipe_belt_straight',        x: 94,   z: 28,   ry: 0.0,           scale: 1.0  },
    { id: 'pipe_belt_curve',           x: 102,  z: 28,   ry: 0.0,           scale: 1.0  },
    { id: 'pipe_belt_ramp',            x: 64,   z: 36,   ry: 0.0,           scale: 1.0  },
    { id: 'pipe_belt_bulk_u',          x: 30,   z: 36,   ry: 0.0,           scale: 1.0  },
    { id: 'pipe_fluid_rack',           x: 61,   z: -32,  ry: 0.0,           scale: 1.0  },
    { id: 'pipe_fluid_port_dock',      x: 52,   z: -32,  ry: 0.0,           scale: 1.0  },
    { id: 'pipe_fluid_straight',       x: 70,   z: -32,  ry: 0.0,           scale: 1.0  },
    { id: 'pipe_fluid_elbow',          x: 78,   z: -32,  ry: 0.0,           scale: 1.0  },
    { id: 'pipe_fluid_tee',            x: 86,   z: -32,  ry: 0.0,           scale: 1.0  },

    // ==================== NORTHERN SCIENCE, AEROSPACE & CLEAN ENERGY CAMPUS ====================
    { id: 'tech_ai_datacenter',        x: -16,  z: -98,  ry: 0.0,           scale: 0.92 },
    { id: 'tech_rocket_vab',           x: 72,   z: -98,  ry: 0.0,           scale: 0.95 },
    { id: 'tech_nuclear_pwr',          x: 118,  z: -100, ry: 0.0,           scale: 0.95 },
    { id: 'tech_solar_bess',           x: 120,  z: -68,  ry: 0.0,           scale: 0.95 },
    { id: 'mod_wind_turbine_array',    x: 154,  z: -90,  ry: -0.35,         scale: 1.0  },
    { id: 'mod_wind_turbine_array',    x: 154,  z: -56,  ry: -0.35,         scale: 1.0  },
    { id: 'mod_telecom_5g_tower',      x: -12,  z: -48,  ry: 0.0,           scale: 1.0  },
    { id: 'tech_water_sewage',         x: 138,  z: 78,   ry: 0.0,           scale: 0.90 },
    { id: 'tech_uranium_centrifuge',   x: 152,  z: -16,  ry: 0.0,           scale: 0.90 },

    // ==================== WESTERN CIVIC, URBAN RESIDENTIAL & 330m ELEVATED HSR CORRIDOR ====================
    { id: 'com_times_megaboard',       x: -24,  z: 4,    ry: 0.0,           scale: 0.88 },
    { id: 'com_high_mall',             x: -144, z: 14,   ry: 0.0,           scale: 0.90 },
    { id: 'civic_city_hall',           x: -66,  z: 36,   ry: 0.0,           scale: 0.92 },
    { id: 'civic_hospital',            x: -108, z: 36,   ry: 0.0,           scale: 0.90 },
    { id: 'civic_police_fire',         x: -144, z: 36,   ry: 0.0,           scale: 0.92 },
    { id: 'park_fountain_plaza',       x: -66,  z: 88,   ry: 0.0,           scale: 0.95 },
    { id: 'cbd_civic_gallery',         x: -26,  z: 90,   ry: 0.0,           scale: 0.92 },
    { id: 'res_high_point_tower',      x: -148, z: 88,   ry: 0.0,           scale: 0.92 },
    { id: 'res_high_twin_slab',        x: -148, z: 110,  ry: 0.0,           scale: 0.90 },
    { id: 'res_mid_courtyard',         x: -64,  z: 110,  ry: 0.0,           scale: 0.90 },
    { id: 'ped_times_tower',           x: -26,  z: -16,  ry: 0.0,           scale: 0.90 },

    // Modern Large-Span Wave-Wing Glass-Dome HSR Hub + 18 Continuous CRTS III Ballastless Elevated Viaduct Spans (z = 62)!
    { id: 'mod_hsr_terminal_station',  x: -26,  z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: -156, z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: -140, z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: -124, z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: -108, z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: -92,  z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: -76,  z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: -60,  z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: 8,    z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: 24,   z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: 40,   z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: 56,   z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: 72,   z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: 88,   z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: 104,  z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: 120,  z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: 136,  z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: 152,  z: 62,   ry: 0.0,           scale: 1.0  },
    { id: 'mod_hsr_viaduct_module',    x: 168,  z: 62,   ry: 0.0,           scale: 1.0  },

    // ==================== EASTERN MODERN DEFENSE, AIRBASE & WARGAME PROVING GROUND ====================
    { id: 'mil_e3_missile_radar_site', x: 192,  z: -90,  ry: 0.0,           scale: 1.0  },
    { id: 'mil_e3_transport_aircraft', x: 192,  z: -54,  ry: -Math.PI / 2,  scale: 1.0  },
    { id: 'mil_e3_military_airbase',   x: 194,  z: -14,  ry: 0.0,           scale: 1.0  },
    { id: 'mil_e3_stealth_fighter',    x: 184,  z: -20,  ry: -Math.PI / 2,  scale: 1.0  },
    { id: 'mil_e3_attack_heli',        x: 205,  z: -20,  ry: -0.35,         scale: 1.0  },
    { id: 'mil_e3_arsenal_plant',      x: 184,  z: 36,   ry: 0.0,           scale: 1.0  },

    // Armored Land Wargame Brigade Formation (Tanks, 155mm/L52 SPH, 8x8 IFV, HQ-9/S-400 SAM TELAR & Ammo Skids)
    { id: 'mil_e3_mbt_tank',           x: 174,  z: 82,   ry: 0.0,           scale: 1.0  },
    { id: 'mil_e3_mbt_tank',           x: 182,  z: 82,   ry: 0.0,           scale: 1.0  },
    { id: 'mil_e3_ifv_apc',            x: 191,  z: 82,   ry: 0.0,           scale: 1.0  },
    { id: 'mil_e3_ifv_apc',            x: 199,  z: 82,   ry: 0.0,           scale: 1.0  },
    { id: 'mil_e3_sph_artillery',      x: 176,  z: 98,   ry: 0.0,           scale: 1.0  },
    { id: 'mil_e3_sph_artillery',      x: 185,  z: 98,   ry: 0.0,           scale: 1.0  },
    { id: 'mil_e3_sam_launcher',       x: 198,  z: 99,   ry: 0.0,           scale: 1.0  },
    { id: 'mil_e3_ammo_parts_pallet',  x: 168,  z: 88,   ry: 0.0,           scale: 1.15 },
    { id: 'mil_e3_ammo_parts_pallet',  x: 168,  z: 93,   ry: 0.2,           scale: 1.15 },

    // Offshore Modern Carrier Strike Group (EMALS Aircraft Carrier + Twin Type 055 Aegis Destroyers at Waterline y=-1.32m!)
    { id: 'mil_e3_aircraft_carrier',   x: 84,   y: -1.32, z: 172, ry: Math.PI / 2, scale: 1.05 },
    { id: 'mil_e3_aegis_destroyer',    x: 32,   y: -1.32, z: 158, ry: Math.PI / 2, scale: 1.0  },
    { id: 'mil_e3_aegis_destroyer',    x: 138,  y: -1.32, z: 162, ry: Math.PI / 2, scale: 1.0  },
  ];

  // Static Freight Yard, Heavy Equipment & Port Apron Resource Stacks (showcasing reworked photo-real 3D products!)
  const PORT_RESOURCE_STACKS = [
    { id: 'res_e3_container_20ft',      x: 64,  z: 112, ry: 0.0,  scale: 1.0  },
    { id: 'res_e3_container_20ft',      x: 64,  z: 108, ry: 0.0,  scale: 1.0  },
    { id: 'res_e3_container_20ft',      x: 102, z: 112, ry: 0.0,  scale: 1.0  },
    { id: 'res_e3_container_20ft',      x: 102, z: 108, ry: 0.0,  scale: 1.0  },
    { id: 'res_e3_oil_barrel',          x: 70,  z: -48, ry: 0.3,  scale: 1.35 },
    { id: 'res_e3_ibc_tote',            x: 30,  z: 14,  ry: 0.0,  scale: 1.35 },
    { id: 'res_e3_ibc_tote',            x: 32,  z: 14,  ry: 0.4,  scale: 1.35 },
    { id: 'res_e3_solar_panel',         x: 108, z: -68, ry: 0.0,  scale: 1.4  },
    { id: 'res_e3_uranium_rod',         x: 136, z: -98, ry: 0.0,  scale: 1.4  },
    { id: 'res_e3_asphalt_block',       x: 32,  z: -16, ry: 0.2,  scale: 1.35 },
    { id: 'res_e3_tnt_crate',           x: 28,  z: 44,  ry: 0.0,  scale: 1.35 },
    { id: 'res_e3_medicine_box',        x: -96, z: 36,  ry: 0.0,  scale: 1.4  },
    { id: 'res_e3_titanium_alloy',      x: 56,  z: -94, ry: 0.0,  scale: 1.4  },
    { id: 'res_e3_heavy_tbm',           x: 158, z: 84,  ry: 0.0,  scale: 1.0  },
    { id: 'res_e3_hydraulic_excavator', x: 158, z: 96,  ry: 0.4,  scale: 1.0  },
    { id: 'res_e3_mining_dump_truck',   x: 158, z: 106, ry: -0.3, scale: 1.0  },
    { id: 'res_e3_passenger_airliner',  x: 96,  z: -98, ry: 0.25, scale: 1.0  },
    { id: 'res_e3_gps_satellite',       x: 54,  z: -102,ry: 0.0,  scale: 1.25 },
    { id: 'res_e3_omnic_robot',         x: 92,  z: 76,  ry: 0.0,  scale: 1.25 },
    { id: 'res_e3_v8_diesel_engine',    x: 168, z: 38,  ry: 0.0,  scale: 1.25 },
  ];

  class ModernSandboxCity {
    constructor(scene, mats, allGlbAssetsMap, resourceManifest, cbdMats) {
      this.scene = scene;
      this.mats = mats;
      this.assetMap = allGlbAssetsMap;
      this.resourceManifest = resourceManifest;
      this.resMap = new Map(resourceManifest.assets.map((a) => [a.id, a]));
      this.cbdMats = cbdMats;

      this.root = new THREE.Group();
      this.root.name = 'modern_sandbox_city';
      this.scene.add(this.root);

      this.bldgLod = 'lod0';
      this.worldLod = 0;
      this.treeStyle = 'painterly';
      this.treeSeason = 'summer';

      this.glbInstances = [];    // { group, asset, lodCache, activeLod, scale }
      this.cbdInstances = [];    // { group, def, built, activeLodIdx }
      this.staticResInstances = [];
      this.workers = [];
      this.pickables = [];
      this.treeGroup = new THREE.Group();
      this.treeGroup.name = 'modern_tree_forest';
      this.root.add(this.treeGroup);
      this.treeSpots = [];
      this.treeDataCache = new Map();
      this.treeStats = { count: 0, trisPerLod: [0, 0, 0, 0, 0, 0] };
      this.pipelineSys = null;
      this.hsrTrains = [];
      this.flowEnabled = true;
    }

    setVisible(v) { this.root.visible = v; }

    async build(onProgress) {
      this._buildTerrainAndHarbor();
      this._buildModernRoadsAndAprons();

      // 1. Build 16 Reused CBD50 Parametric Skyscrapers (LOD0-LOD2 procedural!)
      this._buildCbd50District();

      // 2. Load & Place all GLB Buildings (New 47 incl. HSR/Military + Reused M83)
      const uniqueIds = [...new Set([...GLB_PLACEMENTS.map((p) => p.id), 'mod_hsr_fuxing_trainset'])];
      let loaded = 0;
      for (const id of uniqueIds) {
        const asset = this.assetMap.get(id);
        loaded++;
        if (onProgress) onProgress(loaded, uniqueIds.length, asset ? asset.name : id);
        if (asset && asset.files && asset.files.lod0) {
          await window.ModernGLBLoader.load(asset.files.lod0);
        }
      }

      for (const p of GLB_PLACEMENTS) {
        const asset = this.assetMap.get(p.id);
        if (!asset || !asset.files || !asset.files.lod0) continue;
        const model = await window.ModernGLBLoader.load(asset.files.lod0);
        const holder = new THREE.Group();
        holder.position.set(p.x, p.y || 0, p.z);
        holder.rotation.y = p.ry || 0;
        const sc = p.scale || 1.0;
        model.scale.setScalar(sc);
        holder.add(model);
        holder.userData.asset = asset;
        holder.traverse((c) => { if (c.isMesh) c.userData.pickAsset = asset; });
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

      // 2b. Spawn Twin Animated CR400AF "Fuxing" High-Speed Bullet Trainsets gliding on the 330m Elevated HSR Viaduct (y = 8.48m)!
      const hsrAsset = this.assetMap.get('mod_hsr_fuxing_trainset');
      if (hsrAsset && hsrAsset.files && hsrAsset.files.lod0) {
        const trainCfgs = [
          { trackZ: 59.5, dir: -1, ry: 0.0,       phase: 0.18, speed: 24.0 }, // Westbound (-X nose leading!)
          { trackZ: 64.5, dir:  1, ry: Math.PI,   phase: 0.68, speed: 22.0 }, // Eastbound (+X nose leading!)
        ];
        for (const tc of trainCfgs) {
          const tm = await window.ModernGLBLoader.load(hsrAsset.files.lod0);
          const th = new THREE.Group();
          th.position.set(0, 8.53, tc.trackZ);
          th.rotation.y = tc.ry;
          th.add(tm);
          th.userData.asset = hsrAsset;
          th.traverse((c) => { if (c.isMesh) c.userData.pickAsset = hsrAsset; });
          this.root.add(th);
          this.pickables.push(th);
          const instObj = { group: th, asset: hsrAsset, lodCache: { lod0: tm }, activeLod: 'lod0', scale: 1.0 };
          this.glbInstances.push(instObj);
          this.hsrTrains.push(Object.assign({ holder: th }, tc));
        }
      }

      // 3. Static Freight Yard & Port Apron Resource Stacks
      for (const st of PORT_RESOURCE_STACKS) {
        const asset = this.resMap.get(st.id);
        if (!asset) continue;
        const m = await window.ModernGLBLoader.load(asset.files.lod0);
        const holder = new THREE.Group();
        holder.position.set(st.x, 0, st.z);
        holder.rotation.y = st.ry || 0;
        m.scale.setScalar(st.scale || 1.0);
        holder.add(m);
        this.root.add(holder);
        this.staticResInstances.push({ group: holder, asset, lodCache: { lod0: m }, activeLod: 'lod0', scale: st.scale || 1.0 });
      }

      // 4. Build Captain-of-Industry Live Automated Pipelines (Conveyors + 10-Color Transparent Fluid Pipes!)
      await this._buildCoIPipelines();

      // 5. Build tree.js 6-Tier Urban Park & Horizon Forest + Era 3 Blockman Workers
      this._buildTreeForest();
      this._buildWorkers();
    }

    _buildTerrainAndHarbor() {
      const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

      // 3600m x 3600m seamless metropolitan coastal plain (supports 1875m LOD5 jump cleanly!)
      const horizonGrass = new THREE.Mesh(
        new THREE.PlaneGeometry(3600, 3600),
        new THREE.MeshStandardMaterial({ color: lin(0x526b4a), roughness: 0.94, metalness: 0.0 })
      );
      horizonGrass.rotation.x = -Math.PI / 2;
      horizonGrass.position.set(0, -0.18, -600);
      this.root.add(horizonGrass);

      // Urban Land Mass (z from -190 to +120, expanded East to +235 for Defense & Military Airbase District!)
      const landMat = new THREE.MeshStandardMaterial({ color: lin(0x637959), roughness: 0.92 });
      const land = new THREE.Mesh(new THREE.BoxGeometry(416, 2.2, 310), landMat);
      land.position.set(28, -1.12, -35);
      land.receiveShadow = true;
      this.root.add(land);

      // Concrete Harbor Quay Seawall along z = 120
      const wallMat = new THREE.MeshStandardMaterial({ color: lin(0x88919a), roughness: 0.84 });
      const seawall = new THREE.Mesh(new THREE.BoxGeometry(416, 2.5, 2.2), wallMat);
      seawall.position.set(28, -1.15, 120.5);
      seawall.receiveShadow = true;
      this.root.add(seawall);

      // Opera House Reclaimed Waterfront Peninsula Cape (at x = -12, z = 138)
      const cape = new THREE.Mesh(new THREE.CylinderGeometry(24, 26, 2.4, 24), wallMat);
      cape.position.set(-12, -1.12, 138);
      cape.receiveShadow = true;
      this.root.add(cape);
      const capeLink = new THREE.Mesh(new THREE.BoxGeometry(16, 2.3, 20), wallMat);
      capeLink.position.set(-12, -1.10, 124);
      this.root.add(capeLink);

      // Deep-Water Container Terminal Pier Apron (x = 8..136, z = 96..121)
      const pierApron = new THREE.Mesh(
        new THREE.BoxGeometry(132, 0.14, 28),
        new THREE.MeshStandardMaterial({ color: lin(0x7c848d), roughness: 0.86 })
      );
      pierApron.position.set(72, 0.03, 107);
      pierApron.receiveShadow = true;
      this.root.add(pierApron);

      // Deep Modern Sapphire Harbor Sea (z > 120, extending 2400m to southern horizon)
      const seaMat = new THREE.MeshStandardMaterial({
        color: lin(0x1f5c82), roughness: 0.14, metalness: 0.22, envMapIntensity: 1.55,
      });
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(3600, 2400), seaMat);
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(0, -1.45, 1320);
      this.root.add(sea);
    }

    _buildModernRoadsAndAprons() {
      const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();
      const asphaltMat = new THREE.MeshStandardMaterial({ color: lin(0x2e333a), roughness: 0.86 });
      const padMat = new THREE.MeshStandardMaterial({ color: lin(0x6c737c), roughness: 0.88 });
      const cbdPlazaMat = new THREE.MeshStandardMaterial({ color: lin(0x889098), roughness: 0.80 });
      const stripeMat = new THREE.MeshBasicMaterial({ color: 0xeaf0f6 });
      const yellowLine = new THREE.MeshBasicMaterial({ color: 0xf0be32 });

      // Concrete Industrial Park & Eastern Military Proving Ground Apron
      const indPad = new THREE.Mesh(new THREE.BoxGeometry(224, 0.08, 196), padMat);
      indPad.position.set(112, 0.01, 10);
      indPad.receiveShadow = true;
      this.root.add(indPad);

      // CBD Stone Plaza Deck (West North)
      const cbdPad = new THREE.Mesh(new THREE.BoxGeometry(148, 0.08, 136), cbdPlazaMat);
      cbdPad.position.set(-86, 0.01, -48);
      cbdPad.receiveShadow = true;
      this.root.add(cbdPad);

      const addRoad = (x, z, w, l, horizontal) => {
        const road = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, l), asphaltMat);
        road.position.set(x, 0.035, z);
        road.receiveShadow = true;
        this.root.add(road);

        // Center double-yellow divider + dashed white lane markings
        const line = new THREE.Mesh(
          new THREE.BoxGeometry(horizontal ? w - 4 : 0.22, 0.02, horizontal ? 0.22 : l - 4),
          yellowLine
        );
        line.position.set(x, 0.085, z);
        this.root.add(line);

        const len = horizontal ? w : l;
        const nDash = Math.floor(len / 9);
        for (let i = 0; i < nDash; i++) {
          const offset = -len * 0.5 + 4.5 + i * 9;
          [-2.6, 2.6].forEach((side) => {
            const d = new THREE.Mesh(
              new THREE.BoxGeometry(horizontal ? 3.2 : 0.16, 0.02, horizontal ? 0.16 : 3.2),
              stripeMat
            );
            d.position.set(horizontal ? x + offset : x + side, 0.085, horizontal ? z + side : z + offset);
            this.root.add(d);
          });
        }
      };

      // Major 4-Lane Modern Boulevards
      addRoad(-10, -72, 316, 9.6, true);   // North Ring Blvd
      addRoad(-10, -2,  316, 10.0, true);  // Central Metropolis Ave
      addRoad(-10, 62,  316, 9.6, true);   // South Harbor Ave
      addRoad(-84, 24,  10.0, 210, false); // CBD - Harbor Bridge Spine
      addRoad(-6,  4,   10.0, 232, false); // Central Industrial / Civic Divider
      addRoad(148, 6,   9.0,  220, false); // East Industrial Perimeter Road
    }

    _buildCbd50District() {
      const cat = (window.CBDLab && window.CBDLab.CATALOG) || [];
      const catMap = new Map(cat.map((d) => [d.id, d]));

      for (const p of CBD50_PLACEMENTS) {
        const def = catMap.get(p.id);
        if (!def) continue;
        const built = window.CBDLab.Geom.buildTowerAllLods(def, this.cbdMats, {
          hScale: p.hScale, wScale: p.wScale, dScale: p.dScale, theme: 'default',
        });
        const holder = new THREE.Group();
        holder.position.set(p.x, 0, p.z);
        holder.rotation.y = p.ry || 0;

        built.lods.forEach((l, idx) => {
          l.group.visible = idx === 0;
          holder.add(l.group);
        });

        const assetInfo = this.assetMap.get(def.id);
        if (assetInfo) {
          holder.userData.asset = assetInfo;
          holder.traverse((c) => { if (c.isMesh) c.userData.pickAsset = assetInfo; });
          this.pickables.push(holder);
        }

        this.root.add(holder);
        this.cbdInstances.push({ group: holder, def, built, activeLodIdx: 0 });
      }
    }

    async _buildCoIPipelines() {
      const sys = new window.CoIPipelineSystem(this.root, this.resourceManifest);
      this.pipelineSys = sys;

      // =========================================================================
      // PIPELINE 1: PETROCHEM 10-COLOR TRANSPARENT SIGHT-GLASS FLUID PIPE NETWORK
      // =========================================================================
      // 1. Crude Oil: Pumpjack -> Distillation Tower
      sys.addFluidPipeLine([[20, 2.4, -48], [34, 2.4, -48]], 'crude', { radius: 0.42 });

      // 2. Diesel (Amber): Distillation Tower -> Tank Farm -> Fluid Pump Hub -> Gas Turbine CCGT
      sys.addFluidPipeLine([[54, 2.8, -50], [72, 2.8, -50]], 'diesel', { radius: 0.38 });
      sys.addFluidPipeLine([[92, 2.4, -48], [100, 2.4, -48]], 'diesel', { radius: 0.38 });
      sys.addFluidPipeLine([[112, 2.8, -48], [122, 2.8, -48], [122, 2.8, -44]], 'diesel', { radius: 0.38 });

      // 3. Heavy Oil (Dark Brown): Distillation Tower -> Asphalt Batch Plant
      sys.addFluidPipeLine([[44, 3.2, -38], [44, 3.2, -24]], 'heavy', { radius: 0.38 });

      // 4. Naphtha (Yellow): Distillation Tower -> Hydrocracker -> Polymer Plant
      sys.addFluidPipeLine([[52, 4.2, -40], [78, 4.2, -40], [78, 4.2, -24]], 'naphtha', { radius: 0.38 });
      sys.addFluidPipeLine([[88, 3.2, -16], [98, 3.2, -16]], 'naphtha', { radius: 0.36 });

      // 5. Sour Waste Water (Olive Green): Distillation Tower -> Sour Water Scrubber
      sys.addFluidPipeLine([[36, 2.2, -42], [24, 2.2, -42], [24, 2.2, -22]], 'waste', { radius: 0.38 });

      // 6. Clean Water (Sky Blue): Sour Scrubber -> Acid Plant & Cooling loop
      sys.addFluidPipeLine([[14, 2.6, -8], [14, 2.6, 6]], 'water', { radius: 0.38 });
      sys.addFluidPipeLine([[24, 3.4, -14], [36, 3.4, -14], [36, 3.4, -40]], 'water', { radius: 0.34 });

      // 7. Brine (Teal): Coastal Desalination -> Chlor-Alkali Electrolysis Plant
      sys.addFluidPipeLine([[24, 3.2, 102], [28, 3.2, 102], [28, 3.2, 18], [35, 3.2, 18]], 'brine', { radius: 0.36 });

      // 8. Fuel Gas / Chlorine (Cyan): Chlor-Alkali -> Hydrocracker -> Synthetic Rubber Plant
      sys.addFluidPipeLine([[53, 4.0, 10], [64, 4.0, 10], [64, 4.0, -16], [70, 4.0, -16]], 'gas', { radius: 0.36 });
      sys.addFluidPipeLine([[116, 3.8, -14], [134, 3.8, -14], [134, 3.8, 6]], 'gas', { radius: 0.34 });

      // 9. High-Pressure Steam (White): Gas Turbine CCGT -> Hydrocracker & Tank Farm
      sys.addFluidPipeLine([[124, 4.8, -36], [96, 4.8, -36], [96, 4.8, -22], [86, 4.8, -22]], 'steam', { radius: 0.36 });

      // 10. Strong Acid (Vivid Purple): Acid Plant -> TNT Plant, Lithium Battery Fab & Wafer Fab!
      sys.addFluidPipeLine([[14, 2.6, 22], [14, 2.6, 36]], 'acid', { radius: 0.38 });
      sys.addFluidPipeLine([[23, 3.6, 16], [32, 3.6, 16], [32, 3.6, 42], [38, 3.6, 42]], 'acid', { radius: 0.36 });
      sys.addFluidPipeLine([[55, 4.4, 36], [74, 4.4, 36], [74, 4.4, 40]], 'acid', { radius: 0.34 });

      // 10-Fluid Parallel Sight-Glass Demo Manifold right along Pipe Rack (x = 50..74, z = -34..-26)
      // Shows ALL 10 vivid fluid colors parallel side-by-side for instant visual inspection!
      const all10 = ['crude', 'diesel', 'heavy', 'naphtha', 'water', 'brine', 'waste', 'acid', 'steam', 'gas'];
      all10.forEach((fk, i) => {
        const tierY = i < 5 ? 2.4 : 4.2;
        const zOff = -34.2 + (i % 5) * 1.15;
        sys.addFluidPipeLine([[52, tierY, zOff], [72, tierY, zOff]], fk, { radius: 0.32, speed: 3.8 });
      });

      // =========================================================================
      // PIPELINE 2: SEMICONDUCTOR CLEANROOM CONVEYOR LINE (REAL 3D WAFERS / PCBS / CHIPS!)
      // =========================================================================
      // Quartz Sand (U-Bulk) -> PolySi CVD
      await sys.addConveyorLine([[56, 1.35, 14], [68, 1.35, 14]], 'res_e1_sand', { bulkU: true, spacing: 3.4, speed: 2.4, itemScale: 1.05 });

      // Silicon Wafer FOUP Pods: PolySi CVD -> Wafer Fab
      await sys.addConveyorLine([[76, 1.5, 22], [76, 1.5, 36]], 'res_e3_silicon_wafer', { spacing: 3.4, speed: 2.6, itemScale: 1.12 });

      // Copper Wire Reels: Copper Electrolysis -> Wafer Fab & SMT
      await sys.addConveyorLine([[104, 1.6, 22], [104, 1.6, 30], [88, 1.6, 30], [88, 1.6, 36]], 'res_e2_copper_wire', { spacing: 4.0, speed: 2.7, itemScale: 1.05 });

      // Plastic Pellets (U-Bulk): Polymer Plant -> SMT Electronics
      await sys.addConveyorLine([[114, 3.6, -8], [114, 3.6, 36]], 'res_e3_plastic_pellets', { bulkU: true, spacing: 4.4, speed: 3.0, itemScale: 1.05 });

      // Gold-Finger PCBs: Wafer Fab -> SMT Electronics
      await sys.addConveyorLine([[91, 1.45, 44], [103, 1.45, 44]], 'res_e3_pcb_board', { spacing: 3.0, speed: 2.6, itemScale: 1.25 });

      // AI Microchips / TPUs: SMT Electronics -> Belt Warehouse & Drone Logistics Hub
      await sys.addConveyorLine([[112, 1.5, 52], [112, 1.5, 68]], 'res_e3_microchip', { spacing: 3.4, speed: 2.8, itemScale: 1.22 });
      await sys.addConveyorLine([[121, 1.5, 44], [131, 1.5, 44]], 'res_e3_microchip', { spacing: 3.0, speed: 2.6, itemScale: 1.22 });

      // =========================================================================
      // PIPELINE 3: EV HEAVY ASSEMBLY -> DEEP-WATER CONTAINER PORT LINE!
      // =========================================================================
      // Cold-Rolled Steel Coils: Steel BOF Caster -> Freight Interchange -> Auto Assembly
      await sys.addConveyorLine([[24, 1.4, 76], [38, 1.4, 76]], 'res_e2_steel_coil', { spacing: 3.6, speed: 2.5, itemScale: 1.05 });
      await sys.addConveyorLine([[55, 1.4, 76], [70, 1.4, 76]], 'res_e2_steel_coil', { spacing: 3.6, speed: 2.6, itemScale: 1.05 });

      // EV Lithium Battery Packs: Lithium Battery Fab -> Auto Assembly
      await sys.addConveyorLine([[48, 1.5, 53], [48, 1.5, 66], [74, 1.5, 66], [74, 1.5, 70]], 'res_e3_lithium_battery', { spacing: 3.8, speed: 2.8, itemScale: 1.15 });

      // Rubber Tires: Synthetic Rubber Plant -> Elevated Belt -> Auto Assembly
      await sys.addConveyorLine([[134, 4.4, 24], [126, 4.4, 24], [126, 4.4, 62], [86, 4.4, 62], [86, 1.6, 68]], 'res_e3_rubber_tire', { spacing: 4.6, speed: 3.2, itemScale: 1.15 });

      // Precision CNC & Home Appliances: Auto Assembly & Belt Warehouse -> Deep-Water Container Terminal!
      await sys.addConveyorLine([[80, 1.5, 85], [80, 1.5, 99]], 'res_e3_precision_cnc', { spacing: 3.6, speed: 2.6, itemScale: 1.12 });
      await sys.addConveyorLine([[106, 1.5, 84], [106, 1.5, 94], [92, 1.5, 94], [92, 1.5, 100]], 'res_e3_appliance_box', { spacing: 3.8, speed: 2.7, itemScale: 1.15 });

      // Defense Ordnance Line: TNT Plant & Steel BOF -> Heavy Defense Arsenal + JP-8 Aviation Fuel Pipe -> Military Airbase!
      await sys.addConveyorLine([[122, 1.5, 76], [164, 1.5, 76], [164, 1.5, 39], [171, 1.5, 39]], 'res_e2_steel_coil', { spacing: 4.4, speed: 2.8, itemScale: 1.05 });
      await sys.addConveyorLine([[24, 3.8, 44], [24, 3.8, 33], [171, 3.8, 33]], 'res_e3_tnt_crate', { spacing: 5.5, speed: 3.1, itemScale: 1.15 });
      sys.addFluidPipeLine([[112, 3.2, -48], [162, 3.2, -48], [162, 3.2, -8], [178, 3.2, -8]], 'diesel', { radius: 0.36 });
    }

    _generateTreeSpots() {
      const specs = [];
      let seed = 31029;
      const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      const types = ['oak', 'oak', 'maple', 'birch', 'pine', 'spruce'];

      // 1. Urban Avenue & Civic Park Trees (cleanly framing boulevards & civic plaza)
      for (let x = -152; x <= -16; x += 15) {
        specs.push({ x, z: -7.5, species: 'maple', scale: 0.78, rotY: rand() * 6.28 });
        specs.push({ x, z: 68.5, species: 'oak', scale: 0.76, rotY: rand() * 6.28 });
      }
      // Civic Park ring around Fountain Plaza (-66, 84)
      for (let a = 0; a < 14; a++) {
        const ang = (a / 14) * Math.PI * 2;
        specs.push({ x: -66 + Math.cos(ang) * 19, z: 84 + Math.sin(ang) * 15, species: types[a % types.length], scale: 0.85, rotY: rand() * 6.28 });
      }
      // Northern Science Campus & Ecological Greenbelt Forest (115 trees)
      for (let i = 0; i < 115; i++) {
        const x = -168 + rand() * 345;
        const z = -124 - rand() * 62;
        specs.push({ x, z, species: types[Math.floor(rand() * types.length)], scale: 0.85 + rand() * 0.45, rotY: rand() * 6.28 });
      }
      // Outer Horizon Forest Ring (West & East hills, outside x=-178..+232) for rich 790m / 1875m LOD4-5 overview!
      for (let i = 0; i < 105; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side < 0 ? (-178 - rand() * 135) : (234 + rand() * 135);
        const z = -175 + rand() * 285;
        specs.push({ x, z, species: types[Math.floor(rand() * types.length)], scale: 0.90 + rand() * 0.50, rotY: rand() * 6.28 });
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
          seed: 701 + seedIdx * 53,
          normalizeHeight: species === 'spruce' || species === 'pine' ? 11.4 : 9.0,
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

    _buildWorkers() {
      const wh = window.ModernWorkerHelper;
      if (!wh) return;
      const roles = wh.getEra3Roles();
      if (!roles.length) return;

      const spots = [
        [36, -34], [54, -34], [72, -34], [46, -2], [82, -2], [108, -2],
        [46, 30], [78, 30], [104, 30], [82, 58], [112, 58], [46, 60],
        [68, 96], [84, 96], [102, 96], [52, 104], [116, 104],
        [-84, -38], [-54, -30], [-66, 66], [-108, 64], [-26, 66], [-12, 122],
        [22, -76], [-16, -78], [72, -78], [118, -80], [134, -26],
        [14, 2], [14, 30], [14, 60], [64, 42], [96, 42], [96, 76], [-48, 36], [-96, 36],
      ];

      spots.forEach((pt, idx) => {
        const r = roles[idx % roles.length];
        const mode = idx % 3 === 0 ? 'walk' : (idx % 3 === 1 ? 'work' : 'idle');
        const mesh = wh.createModernWorkerMesh(r.id, { mode, phase: idx * 0.7 });
        if (!mesh) return;
        mesh.position.set(pt[0], 0.08, pt[1]);
        mesh.rotation.y = (idx * 1.15) % (Math.PI * 2);
        this.root.add(mesh);
        this.workers.push(mesh);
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

      // Switch 16 CBD50 parametric towers
      for (const ci of this.cbdInstances) {
        ci.built.lods.forEach((l, i) => { l.group.visible = i === bIdx; });
        ci.activeLodIdx = bIdx;
      }

      // Switch all GLB buildings + static resource stacks
      const switchList = [...this.glbInstances, ...this.staticResInstances];
      await Promise.all(switchList.map(async (inst) => {
        if (inst.activeLod === bKey) return;
        const oldM = inst.lodCache[inst.activeLod];
        if (oldM) oldM.visible = false;
        let nextM = inst.lodCache[bKey];
        if (!nextM && inst.asset.files[bKey]) {
          nextM = await window.ModernGLBLoader.load(inst.asset.files[bKey]);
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

      // Switch all moving conveyor belt 3D Resource GLBs!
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
      for (const ci of this.cbdInstances) {
        bTotals[0] += ci.built.stats.lod0Tris || 0;
        bTotals[1] += ci.built.stats.lod1Tris || 0;
        bTotals[2] += ci.built.stats.lod2Tris || 0;
      }

      const pTotals = this.pipelineSys ? this.pipelineSys.getLodTotals() : [0, 0, 0];
      for (const sr of this.staticResInstances) {
        pTotals[0] += sr.asset.lod.lod0Tris || 0;
        pTotals[1] += sr.asset.lod.lod1Tris || 0;
        pTotals[2] += sr.asset.lod.lod2Tris || 0;
      }

      const bIdx = this.bldgLod === 'lod0' ? 0 : (this.bldgLod === 'lod1' ? 1 : 2);
      const tTotals = this.treeStats.trisPerLod;
      return {
        placements: this.glbInstances.length + this.cbdInstances.length,
        cbdCount: this.cbdInstances.length,
        glbCount: this.glbInstances.length,
        bldgLod: this.bldgLod.toUpperCase(),
        bldgTris: bTotals[bIdx],
        bldgLodTotals: bTotals,
        pipeResTotals: pTotals,
        pipeResTris: pTotals[bIdx],
        activeItems: (this.pipelineSys ? this.pipelineSys.getTotalItemCount() : 0) + this.staticResInstances.length,
        worldLod: this.worldLod,
        trees: this.treeStats.count,
        treeTris: tTotals[this.worldLod] || 0,
        treeLodTotals: tTotals,
        workers: this.workers.length,
      };
    }

    update(dt, timeSec) {
      if (!this.root.visible) return;
      if (this.pipelineSys) this.pipelineSys.update(dt);
      if (this.flowEnabled && this.hsrTrains.length > 0) {
        const span = 324; // x from -156 to +168
        for (const tr of this.hsrTrains) {
          tr.phase = (tr.phase + (dt * tr.speed) / span) % 1;
          const u = tr.dir > 0 ? tr.phase : (1.0 - tr.phase);
          tr.holder.position.x = -156 + u * span;
        }
      }
      if (window.ModernWorkerHelper) {
        for (const w of this.workers) {
          window.ModernWorkerHelper.updateWorkerPose(w, timeSec);
        }
      }
    }
  }

  window.ModernSandboxCity = ModernSandboxCity;
  window.MODERN_SANDBOX_PRESETS = SANDBOX_PRESETS;
})();
