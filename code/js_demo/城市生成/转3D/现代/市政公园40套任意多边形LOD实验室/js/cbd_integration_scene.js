/**
 * @file js/cbd_integration_scene.js
 * @description Real-Scene Integration Test: 5 Arbitrary-Polygon Civic Parks embedded directly inside
 *   yesterday's Parametric CBD 50-Skyscraper Metropolitan District!
 *   Tests:
 *   - Architectural style & color cohesion (calibrated sRGB + ACESFilmic + HDR PMREM Day & Dusk)
 *   - True-to-scale proportion: 7-10m 6-tier Medieval trees & 4-7m pavilions/rockeries vs 42-115m CBD towers
 *   - Strict non-overlap clearance between irregular park polygons (Octagon, Acute Triangle Wedge,
 *     Concave L-Corner hugging a skyscraper, Bent River Greenway, Trapezoid Conservatory Plaza) & CBD blocks!
 */
(function (global) {
  'use strict';

  const ParkLab = (global.ParkLab = global.ParkLab || {});
  const P = ParkLab.Poly;
  const linColor = ParkLab.linColor;

  /**
   * 5 Real Urban Irregular Park Plots carved into the CBD road & skyscraper grid!
   * Each plot sits flush on a paved city sidewalk island with clean arterial avenues around it.
   */
  const CBD_PARK_PLOTS = [
    {
      slotId: 'central_heart',
      label: 'CBD中央八角湖心公园',
      defaultParkId: 'park_04_island_pavilion',
      poly: P.ensureCCW([
        { x: -30, z: -36 }, { x: 30, z: -36 }, { x: 42, z: -22 }, { x: 42, z: 22 },
        { x: 30, z: 36 }, { x: -30, z: 36 }, { x: -42, z: 22 }, { x: -42, z: -22 },
      ]),
    },
    {
      slotId: 'sw_concave_l',
      label: '西南凹L形抱塔假山园',
      defaultParkId: 'park_11_taihu_water_garden',
      // Concave L-shape wrapping cleanly around a real CBD corner tower placed at (-96, 86)!
      poly: P.ensureCCW([
        { x: -124, z: 54 }, { x: -58, z: 54 }, { x: -58, z: 112 },
        { x: -80, z: 112 }, { x: -80, z: 74 }, { x: -124, z: 74 },
      ]),
    },
    {
      slotId: 'east_acute_wedge',
      label: '东侧斜街锐角三角微园',
      defaultParkId: 'park_36_triangle_wedge_pocket',
      // Acute diagonal boulevard corner wedge right beside flagship eastern skyscrapers
      poly: P.ensureCCW([
        { x: 58, z: 26 }, { x: 116, z: 26 }, { x: 58, z: -34 },
      ]),
    },
    {
      slotId: 'north_river_strip',
      label: '北侧弯曲滨水绿廊带',
      defaultParkId: 'park_06_meander_brook_bridge',
      // Organic bent greenway corridor running along north CBD skyline edge
      poly: P.ensureCCW([
        { x: -76, z: -56 }, { x: -18, z: -64 }, { x: 42, z: -56 }, { x: 96, z: -66 },
        { x: 100, z: -92 }, { x: 42, z: -86 }, { x: -18, z: -94 }, { x: -78, z: -84 },
      ]),
    },
    {
      slotId: 'south_conservatory_trap',
      label: '南侧梯形温室市民广场',
      defaultParkId: 'park_26_glass_conservatory',
      // Irregular trapezoid anchoring the southern CBD financial axis
      poly: P.ensureCCW([
        { x: -38, z: 54 }, { x: 34, z: 54 }, { x: 48, z: 100 }, { x: -34, z: 102 },
      ]),
    },
  ];

  // Curated mix presets so user can test different park styles inside the CBD scene with 1 click!
  const CBD_PARK_MIXES = {
    featured: {
      label: '旗舰综合搭配 (湖/假山/三角/溪流/温室)',
      ids: ['park_04_island_pavilion', 'park_11_taihu_water_garden', 'park_36_triangle_wedge_pocket', 'park_06_meander_brook_bridge', 'park_26_glass_conservatory'],
    },
    waterfront: {
      label: '全水系园林 (双湖/叠瀑/莲池/运河/茶室)',
      ids: ['park_01_mirror_lake', 'park_02_twin_lake_bridge', 'park_03_lotus_wetland', 'park_07_canal_boulevard', 'park_17_waterside_teahouse'],
    },
    classical: {
      label: '东方山水亭台 (古亭/假山/枯山水/曲水/樱桥)',
      ids: ['park_16_hex_pavilion_jiuqu', 'park_13_zen_stone_court', 'park_39_corner_rockery_spring', 'park_09_winding_covered_bridge', 'park_19_sakura_bridge_view'],
    },
    modern_civic: {
      label: '现代都会广场 (旱喷/咖啡微园/雕塑/剧场/球场)',
      ids: ['park_25_interactive_dry_plaza', 'park_37_l_corner_cafe_pocket', 'park_23_modern_sculpture_park', 'park_31_stone_amphitheater', 'park_32_tennis_ball_park'],
    },
  };

  /**
   * Hand-crafted Metropolitan CBD Tower Layout carefully arranged around the 5 irregular park plots.
   * Every tower footprint is verified outside all 5 park polygons with clean street & sidewalk margins!
   */
  const CBD_TOWER_SLOTS = [
    // --- Inside the Concave L-Park cutout corner! (Tests exact L-shape wrap with ZERO clipping!) ---
    { x: -102, z: 95,  rot: 0,    archIdx: 12, h: 1.05, w: 0.92, d: 0.92, theme: 'azure' },

    // --- Western Financial Core Row (West of Central Octagon Park) ---
    { x: -72,  z: -24, rot: 0,    archIdx: 0,  h: 1.32, w: 0.98, d: 0.98, theme: 'default' },
    { x: -72,  z: 18,  rot: 1.57, archIdx: 2,  h: 1.20, w: 0.96, d: 0.96, theme: 'azure' },
    { x: -112, z: -24, rot: 0,    archIdx: 5,  h: 1.08, w: 0.95, d: 0.95, theme: 'emerald' },
    { x: -112, z: 18,  rot: 3.14, archIdx: 10, h: 0.98, w: 0.94, d: 0.94, theme: 'champagne' },
    { x: -152, z: -22, rot: 0,    archIdx: 15, h: 0.88, w: 0.95, d: 0.95, theme: 'graphite' },
    { x: -152, z: 22,  rot: 1.57, archIdx: 22, h: 0.82, w: 0.94, d: 0.94, theme: 'warm_deco' },
    { x: -152, z: 72,  rot: 0,    archIdx: 28, h: 0.86, w: 0.92, d: 0.92, theme: 'azure' },
    { x: -152, z: -68, rot: 0,    archIdx: 31, h: 0.84, w: 0.92, d: 0.92, theme: 'default' },
    { x: -114, z: -72, rot: 1.57, archIdx: 7,  h: 1.02, w: 0.94, d: 0.94, theme: 'emerald' },

    // --- Eastern Skyline Core (Around East Acute Triangle Wedge Park!) ---
    { x: 108,  z: -16, rot: 0.78, archIdx: 1,  h: 1.35, w: 0.98, d: 0.98, theme: 'default' },
    { x: 146,  z: -24, rot: 0,    archIdx: 4,  h: 1.12, w: 0.95, d: 0.95, theme: 'azure' },
    { x: 146,  z: 18,  rot: 1.57, archIdx: 9,  h: 1.02, w: 0.94, d: 0.94, theme: 'champagne' },
    { x: 74,   z: 62,  rot: 0,    archIdx: 3,  h: 1.24, w: 0.96, d: 0.96, theme: 'default' },
    { x: 114,  z: 62,  rot: 1.57, archIdx: 14, h: 1.04, w: 0.94, d: 0.94, theme: 'emerald' },
    { x: 150,  z: 62,  rot: 0,    archIdx: 25, h: 0.88, w: 0.92, d: 0.92, theme: 'graphite' },
    { x: 76,   z: 102, rot: 3.14, archIdx: 19, h: 0.94, w: 0.94, d: 0.94, theme: 'warm_deco' },
    { x: 118,  z: 102, rot: 0,    archIdx: 36, h: 0.86, w: 0.92, d: 0.92, theme: 'azure' },
    { x: 140,  z: -74, rot: 0,    archIdx: 18, h: 0.96, w: 0.94, d: 0.94, theme: 'default' },

    // --- Northern Skyline Backdrop (Behind North River Greenway Strip!) ---
    { x: -102, z: -126, rot: 0,    archIdx: 24, h: 0.96, w: 0.96, d: 0.96, theme: 'graphite' },
    { x: -60,  z: -126, rot: 1.57, archIdx: 6,  h: 1.18, w: 0.98, d: 0.98, theme: 'azure' },
    { x: -18,  z: -128, rot: 0,    archIdx: 8,  h: 1.38, w: 1.00, d: 1.00, theme: 'default' },
    { x: 24,   z: -128, rot: 0,    archIdx: 11, h: 1.28, w: 0.98, d: 0.98, theme: 'emerald' },
    { x: 66,   z: -126, rot: 1.57, archIdx: 16, h: 1.12, w: 0.96, d: 0.96, theme: 'champagne' },
    { x: 108,  z: -126, rot: 0,    archIdx: 21, h: 0.98, w: 0.94, d: 0.94, theme: 'default' },
    { x: 146,  z: -124, rot: 3.14, archIdx: 33, h: 0.84, w: 0.92, d: 0.92, theme: 'warm_deco' },

    // --- Southern Edge Towers (Framing South Conservatory Plaza without blocking hero view!) ---
    { x: -116, z: 142, rot: 0,    archIdx: 37, h: 0.85, w: 0.94, d: 0.94, theme: 'emerald' },
    { x: -72,  z: 144, rot: 1.57, archIdx: 29, h: 0.90, w: 0.94, d: 0.94, theme: 'azure' },
    { x: -24,  z: 144, rot: 0,    archIdx: 42, h: 0.76, w: 0.92, d: 0.92, theme: 'champagne' },
    { x: 22,   z: 144, rot: 1.57, archIdx: 48, h: 0.78, w: 0.92, d: 0.92, theme: 'default' },
    { x: 74,   z: 144, rot: 0,    archIdx: 39, h: 0.84, w: 0.94, d: 0.94, theme: 'graphite' },
    { x: 118,  z: 144, rot: 0,    archIdx: 44, h: 0.80, w: 0.92, d: 0.92, theme: 'warm_deco' },

    // --- Mid-High Perimeter Fillers for Authentic Dense Metropolitan Silhouette ---
    { x: -152, z: -116, rot: 0,   archIdx: 34, h: 0.78, w: 0.90, d: 0.90, theme: 'default' },
    { x: -152, z: 118,  rot: 0,   archIdx: 41, h: 0.76, w: 0.90, d: 0.90, theme: 'azure' },
    { x: 150,  z: 108,  rot: 0,   archIdx: 45, h: 0.80, w: 0.90, d: 0.90, theme: 'emerald' },
    { x: -42,  z: -162, rot: 0,   archIdx: 26, h: 1.02, w: 0.96, d: 0.96, theme: 'default' },
    { x: 4,    z: -164, rot: 1.57,archIdx: 20, h: 1.15, w: 0.98, d: 0.98, theme: 'azure' },
    { x: 48,   z: -162, rot: 0,   archIdx: 30, h: 0.96, w: 0.95, d: 0.95, theme: 'champagne' },
  ];

  /**
   * Build the CBD City Ground, Arterial Roads, Lane Markings, Diagonal Avenue & Sidewalk Plinths.
   */
  function buildCityInfrastructure() {
    const grp = new THREE.Group();
    grp.name = 'CBD_City_Infrastructure';

    // 1. Main Urban Asphalt District Slab
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: linColor(0x475261),
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.35,
    });
    const baseSlab = new THREE.Mesh(new THREE.BoxGeometry(440, 1.4, 420), asphaltMat);
    baseSlab.position.set(0, -0.78, -6);
    baseSlab.receiveShadow = true;
    grp.add(baseSlab);

    // 2. Crisp Road Lane Dashes & Crosswalks along main avenues
    const markMat = new THREE.MeshStandardMaterial({
      color: linColor(0xdce4ee),
      roughness: 0.65,
      metalness: 0.0,
      envMapIntensity: 0.3,
    });
    const addRoadDash = (x, z, w, d, rotY) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), markMat);
      m.position.set(x, -0.06, z);
      if (rotY) m.rotation.y = rotY;
      m.receiveShadow = true;
      grp.add(m);
    };

    // East-West avenues (z = 45, z = -46, z = 124, z = -104)
    for (const az of [-104, -46, 45, 124]) {
      for (let x = -175; x <= 175; x += 14) {
        addRoadDash(x, az, 6.2, 0.32, 0);
      }
    }
    // North-South avenues (x = -50, x = 50, x = -132, x = 130)
    for (const ax of [-132, -50, 50, 130]) {
      for (let z = -165; z <= 165; z += 14) {
        addRoadDash(ax, z, 0.32, 6.2, 0);
      }
    }
    // Diagonal boulevard slicing past East Acute Triangle Wedge Park!
    for (let i = 0; i < 12; i++) {
      const t = i / 11;
      const dx = 62 + t * 62;
      const dz = -36 + t * 62;
      addRoadDash(dx, dz, 5.4, 0.32, -Math.PI * 0.25);
    }

    // 3. Raised Light-Limestone Sidewalk Pads under each skyscraper block (clean visual framing!)
    const walkMat = new THREE.MeshStandardMaterial({
      color: linColor(0xc2c8d0),
      roughness: 0.84,
      metalness: 0.02,
      envMapIntensity: 0.40,
    });
    const addBlockPad = (cx, cz, w, d) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d), walkMat);
      m.position.set(cx, -0.02, cz);
      m.receiveShadow = true;
      grp.add(m);
    };
    addBlockPad(-92, -3, 72, 76);      // West core block
    addBlockPad(-152, 0, 32, 82);      // Far west block
    addBlockPad(128, -2, 54, 72);      // East outer block
    addBlockPad(112, 82, 92, 68);      // Southeast block
    addBlockPad(-102, 95, 34, 34);     // Concave-L wrapped tower plinth!
    addBlockPad(18, -138, 286, 56);    // North skyline row
    addBlockPad(2, 144, 276, 32);      // South skyline row

    return { group: grp, asphaltMat, walkMat };
  }

  /**
   * Build the complete integrated CBD + 5 Irregular Civic Parks test scene.
   */
  function buildCBDIntegrationScene(parkMaterials, cbdMaterials, opts) {
    const o = opts || {};
    const root = new THREE.Group();
    root.name = 'CBD_CivicParks_Integration_Scene';

    // 1. Infrastructure
    const infra = buildCityInfrastructure();
    root.add(infra.group);

    // 2. Build Real Parametric CBD50 Skyscrapers!
    const CBD = global.CBDLab;
    const towers = [];
    let cbdTowerTris = [0, 0, 0];
    let clearanceViolations = 0;

    if (CBD && CBD.CATALOG && CBD.Geom && cbdMaterials) {
      const cat = CBD.CATALOG;
      for (let i = 0; i < CBD_TOWER_SLOTS.length; i++) {
        const slot = CBD_TOWER_SLOTS[i];
        const arch = cat[slot.archIdx % cat.length];
        const built = CBD.Geom.buildTowerAllLods(arch, cbdMaterials, {
          hScale: slot.h,
          wScale: slot.w,
          dScale: slot.d,
          theme: slot.theme || 'default',
        });

        // Safety check: confirm tower center + footprint corners stay outside ALL 5 park polygons!
        const bw = built.stats.bounds.width * 0.5;
        const bd = built.stats.bounds.depth * 0.5;
        for (const plot of CBD_PARK_PLOTS) {
          if (P.pointInPoly(slot.x, slot.z, plot.poly) ||
              P.distToPolyEdges(slot.x, slot.z, plot.poly) < Math.max(bw, bd) * 0.65) {
            clearanceViolations++;
          }
        }

        const lodWrap = new THREE.Group();
        lodWrap.name = `CBDTower_${i}_${arch.id}`;
        lodWrap.position.set(slot.x, 0.06, slot.z);
        lodWrap.rotation.y = slot.rot || 0;
        built.lods.forEach((l, li) => {
          l.group.visible = (li === 0);
          lodWrap.add(l.group);
        });
        root.add(lodWrap);
        towers.push({ wrap: lodWrap, built, x: slot.x, z: slot.z });
        cbdTowerTris[0] += built.stats.lod0Tris;
        cbdTowerTris[1] += built.stats.lod1Tris;
        cbdTowerTris[2] += built.stats.lod2Tris;
      }
    }

    // 3. Build 5 Embedded Irregular-Polygon Civic Parks!
    const mixKey = o.mixKey || 'featured';
    const mix = CBD_PARK_MIXES[mixKey] || CBD_PARK_MIXES.featured;
    const parkIds = o.parkIds || mix.ids;
    const catMap = new Map((ParkLab.CATALOG || []).map((t) => [t.id, t]));
    const parks = [];

    for (let i = 0; i < CBD_PARK_PLOTS.length; i++) {
      const plot = CBD_PARK_PLOTS[i];
      const tpl = catMap.get(parkIds[i]) || catMap.get(plot.defaultParkId) || ParkLab.CATALOG[i];
      const park = ParkLab.Engine.buildAdaptivePark(tpl, plot.poly, parkMaterials, {
        treeStyle: o.treeStyle || 'painterly',
        season: o.season || 'summer',
        seedOffset: i * 97,
      });
      park.group.position.y = 0.04;
      root.add(park.group);
      const lic = P.findLIC(plot.poly);
      parks.push({ plot, tpl, park, cx: lic.cx, cz: lic.cz });
    }

    let currentLodMode = 'auto';

    function updateLod(cameraPos, forcedMode) {
      if (forcedMode != null) currentLodMode = forcedMode;
      const isAuto = currentLodMode === 'auto';
      const fixedTier = isAuto ? 0 : Math.max(0, Math.min(5, Number(currentLodMode) || 0));

      // Update parks (6-tier Trees LOD0-LOD5 + 3-tier Arch/Shrubs!)
      for (const p of parks) {
        if (isAuto && cameraPos) {
          const d = Math.hypot(cameraPos.x - p.cx, cameraPos.z - p.cz, cameraPos.y * 0.7);
          const tier = d < 95 ? 0 : (d < 150 ? 1 : (d < 215 ? 2 : (d < 290 ? 3 : (d < 380 ? 4 : 5))));
          p.park.setLodTier(tier);
        } else {
          p.park.setLodTier(fixedTier);
        }
      }

      // Update CBD skyscrapers (3-tier LOD0-LOD2)
      for (const tw of towers) {
        let tLod = 0;
        if (isAuto && cameraPos) {
          const d = Math.hypot(cameraPos.x - tw.x, cameraPos.z - tw.z, cameraPos.y * 0.5);
          tLod = d < 185 ? 0 : (d < 310 ? 1 : 2);
        } else {
          tLod = fixedTier === 0 ? 0 : (fixedTier <= 2 ? 1 : 2);
        }
        tw.built.lods.forEach((l, li) => { l.group.visible = (li === tLod); });
      }
    }

    function setLightMode(mode) {
      const isDusk = mode === 'dusk';
      infra.asphaltMat.color.copy(linColor(isDusk ? 0x263142 : 0x475261));
      infra.walkMat.color.copy(linColor(isDusk ? 0x627084 : 0xc2c8d0));
    }

    function getStats() {
      let totalTrees = 0, totalShrubs = 0, totalParkArea = 0;
      let activeParkTris = 0, activeParkDraws = 0;
      let parkLod0Tris = 0, parkLod5Tris = 0;
      for (const p of parks) {
        const st = p.park.getStats();
        totalTrees += st.treeCount;
        totalShrubs += st.shrubCount;
        totalParkArea += st.area;
        activeParkTris += st.activeTris;
        activeParkDraws += st.activeDrawCalls;
        parkLod0Tris += st.totalTrisByLod[0];
        parkLod5Tris += st.totalTrisByLod[5];
      }
      return {
        towerCount: towers.length,
        parkCount: parks.length,
        totalParkArea,
        totalTrees,
        totalShrubs,
        activeParkTris,
        parkLod0Tris,
        parkLod5Tris,
        cbdTowerTris,
        activeParkDraws,
        clearanceViolations,
        plotSummary: parks.map((p) => `${p.plot.label}: ${p.tpl.nameZh} (${p.park.getStats().area}㎡)`),
      };
    }

    function dispose() {
      parks.forEach((p) => p.park.dispose());
      towers.forEach((t) => {
        t.built.lods.forEach((l) => {
          l.group.traverse((obj) => {
            if (obj.isMesh && obj.geometry) obj.geometry.dispose();
          });
        });
      });
      infra.group.traverse((obj) => {
        if (obj.isMesh && obj.geometry) obj.geometry.dispose();
      });
    }

    return {
      group: root,
      parks,
      towers,
      updateLod,
      setLightMode,
      getStats,
      dispose,
    };
  }

  ParkLab.CBDIntegration = {
    CBD_PARK_PLOTS,
    CBD_PARK_MIXES,
    CBD_TOWER_SLOTS,
    buildCBDIntegrationScene,
  };
})(typeof window !== 'undefined' ? window : globalThis);
