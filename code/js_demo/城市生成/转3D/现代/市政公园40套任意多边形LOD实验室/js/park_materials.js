/**
 * @file js/park_materials.js
 * @description Calibrated sRGB + HDR PMREM PBR Material Palette for Civic Parks
 *   - Strictly aligned with CBD50 (renderer.outputEncoding = sRGBEncoding, ACESFilmicToneMapping)
 *   - ZERO grass blades! Stylized clean matte park turf-earth ground slab + stone paving + lumber boardwalk
 *   - Luminous clear turquoise-cerulean Water (NEVER dark/muddy/black) with sky reflections
 *   - Natural granite/Taihu rockery stone, bright glass conservatory glazing, cedar timber, bronze & warm dusk lanterns
 */
(function (global) {
  'use strict';

  const ParkLab = (global.ParkLab = global.ParkLab || {});

  function linColor(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  function makeCanvasTex(w, h, drawFn, repeatX, repeatY) {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    drawFn(ctx, w, h);
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = 4;
    return tex;
  }

  /**
   * Procedural HDR Sky + Sun + Horizon + Ground Bounce PMREM environment (matches CBD50 exactly!).
   */
  function buildProceduralEnvMap(renderer, mode) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    const isDusk = mode === 'dusk';

    const domeGeo = new THREE.SphereGeometry(60, 32, 20);
    const pos = domeGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const cZenith  = linColor(isDusk ? 0x1b335c : 0x56a3e8).multiplyScalar(isDusk ? 1.15 : 1.38);
    const cMidSky  = linColor(isDusk ? 0x5c7ca8 : 0xa8d6f7).multiplyScalar(isDusk ? 1.25 : 1.58);
    const cHorizon = linColor(isDusk ? 0xf5a662 : 0xecf5fc).multiplyScalar(isDusk ? 1.80 : 1.78);
    const cGround  = linColor(isDusk ? 0x263245 : 0x8ea0b2).multiplyScalar(isDusk ? 0.70 : 0.92);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const ny = pos.getY(i) / 60;
      if (ny >= 0.35) tmp.copy(cMidSky).lerp(cZenith, (ny - 0.35) / 0.65);
      else if (ny >= 0.0) tmp.copy(cHorizon).lerp(cMidSky, ny / 0.35);
      else tmp.copy(cHorizon).lerp(cGround, Math.min(1, -ny / 0.35));
      cols[i * 3] = tmp.r;
      cols[i * 3 + 1] = tmp.g;
      cols[i * 3 + 2] = tmp.b;
    }
    domeGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const domeMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    const addPanel = (w, h, hex, mul, x, y, z) => {
      const p = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: linColor(hex).multiplyScalar(mul), side: THREE.DoubleSide })
      );
      p.position.set(x, y, z);
      p.lookAt(0, 0, 0);
      envScene.add(p);
    };
    addPanel(26, 26, isDusk ? 0xffb86b : 0xfff8e8, isDusk ? 3.2 : 3.5, isDusk ? -38 : 34, isDusk ? 22 : 38, 32);
    addPanel(38, 22, isDusk ? 0x7cb0e6 : 0xd6eeff, isDusk ? 1.65 : 1.95, isDusk ? 38 : -36, 18, -32);
    addPanel(36, 16, isDusk ? 0xa3c2e2 : 0xe6f4ff, isDusk ? 1.35 : 1.70, 0, 14, 46);
    addPanel(36, 16, isDusk ? 0x6f97c4 : 0xdcf0ff, isDusk ? 1.30 : 1.60, 0, 14, -46);

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    domeGeo.dispose();
    domeMat.dispose();
    return rt;
  }

  /**
   * Calibrated PBR material palette for Civic Parks.
   * Uses vertexColors: true on architectural & landscape channels so an entire park renders in <= 10 draw calls!
   */
  function createParkMaterials() {
    // 1. Stylized NO-GRASS park ground texture (soft painterly turf-earth tonal variation, zero grass blades!)
    const turfGroundTex = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#edf2e6';
      ctx.fillRect(0, 0, w, h);
      let s = 4201;
      const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
      for (let i = 0; i < 650; i++) {
        const x = rnd() * w, y = rnd() * h, r = 6 + rnd() * 20;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 165, 108, 0.065)' : 'rgba(248, 245, 226, 0.075)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle mineral pebble grain
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = i % 3 === 0 ? 'rgba(95, 120, 82, 0.05)' : 'rgba(255, 255, 255, 0.05)';
        ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
      }
    }, 0.08, 0.08);

    // 2. Limestone / Park Paving tile texture
    const stonePaveTex = makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#f2efe8';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(110, 105, 95, 0.14)';
      ctx.lineWidth = 1.5;
      for (let y = 0; y < h; y += 32) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        const off = ((y / 32) % 2) * 16;
        for (let x = off; x < w; x += 32) {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 32); ctx.stroke();
        }
      }
      for (let i = 0; i < 320; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(120,115,105,0.05)' : 'rgba(255,255,255,0.08)';
        ctx.fillRect((i * 37) % w, (i * 71) % h, 3, 3);
      }
    }, 0.22, 0.22);

    // 3. Water caustic shimmer texture
    const waterTex = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#e4f6fc';
      ctx.fillRect(0, 0, w, h);
      let s = 9007;
      const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
      for (let i = 0; i < 160; i++) {
        const x = rnd() * w, y = rnd() * h;
        const rx = 14 + rnd() * 28, ry = 3 + rnd() * 6;
        ctx.fillStyle = i % 2 ? 'rgba(255, 255, 255, 0.16)' : 'rgba(65, 165, 205, 0.12)';
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }, 0.11, 0.11);

    // 4. Rockery stone crag texture
    const rockTex = makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#ecebe6';
      ctx.fillRect(0, 0, w, h);
      let s = 3119;
      const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
      for (let i = 0; i < 240; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(90, 96, 102, 0.09)' : 'rgba(255, 252, 244, 0.09)';
        ctx.fillRect(rnd() * w, rnd() * h, 6 + rnd() * 14, 3 + rnd() * 8);
      }
    }, 0.35, 0.35);

    const mats = {
      ground: new THREE.MeshStandardMaterial({
        name: 'park_ground_slab',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        map: turfGroundTex,
        roughness: 0.90,
        metalness: 0.0,
        envMapIntensity: 0.36,
      }),
      stone: new THREE.MeshStandardMaterial({
        name: 'park_stone_paving',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        map: stonePaveTex,
        roughness: 0.80,
        metalness: 0.04,
        envMapIntensity: 0.48,
      }),
      rock: new THREE.MeshStandardMaterial({
        name: 'park_rockery_stone',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        map: rockTex,
        roughness: 0.86,
        metalness: 0.05,
        envMapIntensity: 0.42,
        flatShading: true,
      }),
      wood: new THREE.MeshStandardMaterial({
        name: 'park_timber_wood',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        roughness: 0.74,
        metalness: 0.04,
        envMapIntensity: 0.45,
      }),
      metal: new THREE.MeshStandardMaterial({
        name: 'park_architectural_metal',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        roughness: 0.32,
        metalness: 0.62,
        envMapIntensity: 1.15,
      }),
      glass: new THREE.MeshStandardMaterial({
        name: 'park_conservatory_glass',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        roughness: 0.09,
        metalness: 0.28,
        envMapIntensity: 1.65,
        transparent: true,
        opacity: 0.80,
        emissive: linColor(0x4f9cc8),
        emissiveIntensity: 0.22,
      }),
      water: new THREE.MeshStandardMaterial({
        name: 'park_water_surface',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        map: waterTex,
        roughness: 0.09,
        metalness: 0.22,
        envMapIntensity: 1.58,
        transparent: true,
        opacity: 0.86,
        emissive: linColor(0x1f6e8c),
        emissiveIntensity: 0.14,
      }),
      water_foam: new THREE.MeshStandardMaterial({
        name: 'park_waterfall_foam',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        roughness: 0.28,
        metalness: 0.05,
        envMapIntensity: 1.10,
        transparent: true,
        opacity: 0.88,
        emissive: linColor(0xbcecff),
        emissiveIntensity: 0.25,
      }),
      lamp: new THREE.MeshStandardMaterial({
        name: 'park_lantern_glow',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        roughness: 0.24,
        metalness: 0.04,
        envMapIntensity: 0.4,
        emissive: linColor(0xffd27a),
        emissiveIntensity: 0.45,
      }),
      sport: new THREE.MeshStandardMaterial({
        name: 'park_sport_rubber',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.02,
        envMapIntensity: 0.35,
      }),
    };

    mats.setLightMode = function (mode) {
      const isDusk = mode === 'dusk';
      mats.lamp.emissiveIntensity = isDusk ? 2.45 : 0.42;
      mats.glass.emissive.copy(linColor(isDusk ? 0xffdfa0 : 0x4f9cc8));
      mats.glass.emissiveIntensity = isDusk ? 0.56 : 0.22;
      mats.water.emissive.copy(linColor(isDusk ? 0x1e5c7a : 0x1f6e8c));
      mats.water.emissiveIntensity = isDusk ? 0.22 : 0.14;
    };

    return mats;
  }

  /**
   * Calibrated sRGB color swatches for Civic Parks (harmonized with CBD50 & isometric-city).
   */
  const SWATCH = {
    // Stylized matte park ground (NO grass blades!)
    turfWarm:       0x86b368,
    turfLush:       0x77a65c,
    turfSage:       0x83a872,
    turfDry:        0x9ab36e,
    zenSand:        0xe0d8c6,
    earthBed:       0xa39278,

    // Paving, curbs & paths
    curbStone:      0xded8cc,
    paveLight:      0xd5cfc2,
    paveWarm:       0xcfc5b2,
    paveSlate:      0x9aa4b0,
    gravelPath:     0xd9cfb8,
    terracottaTile: 0xc97b5b,
    brickWalk:      0xba7c62,

    // Water & embankments
    waterLake:      0x45b4d6,
    waterRiver:     0x4ec0de,
    waterFountain:  0x66d0eb,
    waterBed:       0x2b758e,
    waterFoam:      0xdff6ff,
    bankStone:      0xb5afa3,

    // Rockeries
    rockTaihu:      0x999ea3,
    rockWarm:       0xa89f91,
    rockAlpine:     0x8a929c,
    rockMoss:       0x7a8f72,

    // Architecture: Pavilions, Bridges, Conservatories, Courts
    cedarWood:      0xb58052,
    teakWood:       0x94643f,
    boardwalkWood:  0xc29568,
    vermilion:      0xb84637,
    roofSlate:      0x4e5d6e,
    roofTeal:       0x3f7572,
    roofCopper:     0x67a393,
    whiteSteel:     0xe8eef4,
    darkSteel:      0x586575,
    bronze:         0xb88f54,
    glassBright:    0x78c0e6,
    lanternWarm:    0xffdfa0,
    lanternDay:     0xf7eed8,

    // Sports & Playgrounds
    tennisClay:     0xc46b4b,
    tennisBlue:     0x4586b8,
    courtGreen:     0x4c9468,
    safetyOrange:   0xe38f4b,
    safetyBlue:     0x5da7d6,
    sandpit:        0xe6d3a5,
    slideRed:       0xd9594c,
    slideYellow:    0xf0c246,
    lotusPad:       0x529c56,
    lotusBloom:     0xf29eb8,
  };

  ParkLab.linColor = linColor;
  ParkLab.buildProceduralEnvMap = buildProceduralEnvMap;
  ParkLab.createParkMaterials = createParkMaterials;
  ParkLab.SWATCH = SWATCH;
})(typeof window !== 'undefined' ? window : globalThis);
