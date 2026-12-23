/**
 * @file js/cbd_materials.js
 * @description Calibrated sRGB + HDR PMREM PBR Material Palette & Procedural Curtain-Wall Textures
 *   Strictly eliminates black-glass / crushed-metal artifacts:
 *   - All color hexes convertSRGBToLinear() for renderer.outputEncoding = THREE.sRGBEncoding
 *   - CanvasTextures explicitly set encoding = THREE.sRGBEncoding
 *   - Offline procedural HDR Sky + Sun + Horizon + Ground Bounce PMREM environment (Day & Dusk)
 *   - Supports multiple architectural facade themes (Default / Shanghai Blue / Emerald / Champagne / Graphite / Warm Deco)
 */
(function (global) {
  'use strict';

  const CBD = (global.CBDLab = global.CBDLab || {});

  function linColor(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  function makeCanvasTex(w, h, drawFn, repeatX = 1, repeatY = 1) {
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
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 4;
    return tex;
  }

  /**
   * Build procedural HDR Sky PMREM environment map (Day or Dusk).
   * Guarantees crisp luminous sky reflections on glass curtain walls & metallic crowns offline.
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
      if (ny >= 0.35) {
        tmp.copy(cMidSky).lerp(cZenith, (ny - 0.35) / 0.65);
      } else if (ny >= 0.0) {
        tmp.copy(cHorizon).lerp(cMidSky, ny / 0.35);
      } else {
        tmp.copy(cHorizon).lerp(cGround, Math.min(1, -ny / 0.35));
      }
      cols[i * 3] = tmp.r;
      cols[i * 3 + 1] = tmp.g;
      cols[i * 3 + 2] = tmp.b;
    }
    domeGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const domeMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    // Bright HDR sun disc + opposite sky reflectors so all 4 glass facades reflect bright daylight
    const sunPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 26),
      new THREE.MeshBasicMaterial({
        color: linColor(isDusk ? 0xffb86b : 0xfff8e8).multiplyScalar(isDusk ? 3.2 : 3.5),
        side: THREE.DoubleSide,
      })
    );
    sunPanel.position.set(isDusk ? -38 : 34, isDusk ? 22 : 38, 32);
    sunPanel.lookAt(0, 0, 0);
    envScene.add(sunPanel);

    const fillPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(38, 22),
      new THREE.MeshBasicMaterial({
        color: linColor(isDusk ? 0x7cb0e6 : 0xd6eeff).multiplyScalar(isDusk ? 1.65 : 1.95),
        side: THREE.DoubleSide,
      })
    );
    fillPanel.position.set(isDusk ? 38 : -36, 18, -32);
    fillPanel.lookAt(0, 0, 0);
    envScene.add(fillPanel);

    const sideStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 16),
      new THREE.MeshBasicMaterial({
        color: linColor(isDusk ? 0xa3c2e2 : 0xe6f4ff).multiplyScalar(isDusk ? 1.35 : 1.70),
        side: THREE.DoubleSide,
      })
    );
    sideStrip.position.set(0, 14, 46);
    sideStrip.lookAt(0, 0, 0);
    envScene.add(sideStrip);

    const backStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 16),
      new THREE.MeshBasicMaterial({
        color: linColor(isDusk ? 0x6f97c4 : 0xdcf0ff).multiplyScalar(isDusk ? 1.3 : 1.6),
        side: THREE.DoubleSide,
      })
    );
    backStrip.position.set(0, 14, -46);
    backStrip.lookAt(0, 0, 0);
    envScene.add(backStrip);

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    domeGeo.dispose();
    domeMat.dispose();
    return rt;
  }

  /**
   * 6 Architectural Facade Colorway Themes (applied live without rebuilding geometry or on rebuild).
   */
  const COLOR_THEMES = {
    default: {
      label: '原型本色',
      glassTint: null,
      accentTint: null,
      metalTint: null,
    },
    azure: {
      label: '浦东晴空蓝',
      glassTint: 0x4b92cf,
      accentTint: 0x7ec2eb,
      metalTint: 0xc2cddb,
    },
    emerald: {
      label: '港湾翡翠青',
      glassTint: 0x3b968e,
      accentTint: 0x6ec7be,
      metalTint: 0xbac7c5,
    },
    champagne: {
      label: '香槟金幕墙',
      glassTint: 0x8ea3b0,
      accentTint: 0xd4b684,
      metalTint: 0xc9ae7e,
    },
    graphite: {
      label: '都会石墨银',
      glassTint: 0x5c7c9e,
      accentTint: 0x8fa9c4,
      metalTint: 0x7d8a9a,
    },
    warm_deco: {
      label: '暖石装饰艺',
      glassTint: 0x5684ad,
      accentTint: 0xd9a868,
      metalTint: 0xd6c7b0,
    },
  };

  /**
   * Build calibrated PBR material library (16 distinct architectural channels).
   * Safe for both Browser Three.js and headless Node.js benchmarking.
   */
  function createMaterialPalette() {
    // Procedural glass curtain-wall micro-texture (subtle floor spandrel bands + interior office warmth)
    const curtainDayTex = makeCanvasTex(128, 256, (ctx, w, h) => {
      ctx.fillStyle = '#ddebf7';
      ctx.fillRect(0, 0, w, h);
      // Horizontal floor-slab spandrel rhythm
      for (let y = 0; y < h; y += 32) {
        ctx.fillStyle = 'rgba(72, 108, 142, 0.28)';
        ctx.fillRect(0, y, w, 7);
        // Subtle sky-reflection gradient inside glazing bay
        const g = ctx.createLinearGradient(0, y + 7, 0, y + 32);
        g.addColorStop(0, 'rgba(255,255,255,0.22)');
        g.addColorStop(0.55, 'rgba(180,220,248,0.08)');
        g.addColorStop(1, 'rgba(90,130,170,0.16)');
        ctx.fillStyle = g;
        ctx.fillRect(0, y + 7, w, 25);
        // Subtle office bay vertical mullions
        ctx.fillStyle = 'rgba(255,255,255,0.24)';
        for (let x = 0; x < w; x += 16) {
          ctx.fillRect(x, y + 7, 2, 25);
        }
      }
    }, 1, 2);

    const curtainDuskEmissiveTex = makeCanvasTex(128, 256, (ctx, w, h) => {
      ctx.fillStyle = '#08121f';
      ctx.fillRect(0, 0, w, h);
      // Lit office bay patches for warm nocturnal skyline vibrancy
      let seed = 1337;
      const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      for (let row = 0; row < 8; row++) {
        const y = row * 32 + 9;
        for (let col = 0; col < 8; col++) {
          const r = rand();
          if (r > 0.42) {
            const warm = r > 0.62;
            ctx.fillStyle = warm ? 'rgba(255, 214, 142, 0.85)' : 'rgba(155, 218, 255, 0.62)';
            ctx.fillRect(col * 16 + 2, y, 12, 19);
          }
        }
      }
    }, 1, 2);

    const stoneTex = makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#f2efe9';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = 'rgba(110,104,96,0.08)';
        ctx.fillRect(0, y, w, 1);
      }
      for (let i = 0; i < 450; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(130,124,114,0.05)' : 'rgba(255,255,255,0.07)';
        ctx.fillRect((i * 41) % w, (i * 67) % h, 3, 3);
      }
    }, 2, 2);

    // Every material uses vertexColors: true so 50 towers can express distinct colors while sharing <= 10 batched draw calls!
    const mats = {
      glass: new THREE.MeshStandardMaterial({
        name: 'cbd_glass_curtain',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        map: curtainDayTex,
        roughness: 0.11,
        metalness: 0.36,
        envMapIntensity: 1.55,
        emissive: linColor(0x284e72),
        emissiveIntensity: 0.14,
      }),
      glass_clear: new THREE.MeshStandardMaterial({
        name: 'cbd_glass_skylobby',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        roughness: 0.08,
        metalness: 0.30,
        envMapIntensity: 1.65,
        emissive: linColor(0x5da4d6),
        emissiveIntensity: 0.24,
      }),
      metal_bright: new THREE.MeshStandardMaterial({
        name: 'cbd_metal_bright',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        roughness: 0.24,
        metalness: 0.78,
        envMapIntensity: 1.22,
      }),
      metal_frame: new THREE.MeshStandardMaterial({
        name: 'cbd_metal_frame',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        roughness: 0.36,
        metalness: 0.44, // Calibrated per AllBright fix so dark structural steel never crushes to pure black
        envMapIntensity: 1.05,
      }),
      metal_bronze: new THREE.MeshStandardMaterial({
        name: 'cbd_metal_bronze',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        roughness: 0.26,
        metalness: 0.74,
        envMapIntensity: 1.22,
      }),
      stone: new THREE.MeshStandardMaterial({
        name: 'cbd_stone_architectural',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        map: stoneTex,
        roughness: 0.80,
        metalness: 0.04,
        envMapIntensity: 0.48,
      }),
      concrete: new THREE.MeshStandardMaterial({
        name: 'cbd_concrete',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        roughness: 0.84,
        metalness: 0.05,
        envMapIntensity: 0.45,
      }),
      foliage: new THREE.MeshStandardMaterial({
        name: 'cbd_foliage',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        roughness: 0.82,
        metalness: 0.0,
        envMapIntensity: 0.44,
      }),
      neon: new THREE.MeshStandardMaterial({
        name: 'cbd_neon_emissive',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        roughness: 0.22,
        metalness: 0.05,
        envMapIntensity: 0.35,
        emissive: linColor(0xffffff),
        emissiveIntensity: 0.85,
      }),
      roof_pad: new THREE.MeshStandardMaterial({
        name: 'cbd_roof_accent',
        color: new THREE.Color(1, 1, 1),
        vertexColors: true,
        roughness: 0.52,
        metalness: 0.12,
        envMapIntensity: 0.55,
      }),
    };

    // Store textures for Day/Dusk toggle
    mats._textures = { curtainDayTex, curtainDuskEmissiveTex, stoneTex };

    mats.setLightMode = function (mode) {
      const isDusk = mode === 'dusk';
      if (isDusk) {
        mats.glass.emissive.copy(linColor(0xffdfa6));
        mats.glass.emissiveMap = curtainDuskEmissiveTex;
        mats.glass.emissiveIntensity = 0.72;
        mats.glass.needsUpdate = true;

        mats.glass_clear.emissive.copy(linColor(0x9ed4ff));
        mats.glass_clear.emissiveIntensity = 0.58;

        mats.neon.emissiveIntensity = 1.45;
      } else {
        mats.glass.emissive.copy(linColor(0x284e72));
        mats.glass.emissiveMap = null;
        mats.glass.emissiveIntensity = 0.14;
        mats.glass.needsUpdate = true;

        mats.glass_clear.emissive.copy(linColor(0x5da4d6));
        mats.glass_clear.emissiveIntensity = 0.24;

        mats.neon.emissiveIntensity = 0.82;
      }
    };

    return mats;
  }

  /**
   * Standard Architectural Color Swatches (sRGB hex — converted to linear when written to vertex colors)
   * Explicitly calibrated to avoid dark/black glass or muddy frames.
   */
  const SWATCH = {
    // Architectural Curtain Glass (all luminous, rich daytime architectural tints)
    glassBlue:       0x4c90cc,
    glassSky:        0x66a9de,
    glassSapphire:   0x3d7ab8,
    glassTeal:       0x429995,
    glassEmerald:    0x4a9e8c,
    glassGlacier:    0x82b4d6,
    glassSlate:      0x587da3,
    glassChampagne:  0x8fa3b3,
    glassAqua:       0x55aac4,
    glassBronzeTint: 0x7c8e9e,
    glassWarmLobby:  0x7eb8de,
    glassSkyLobby:   0x82c4ea,

    // Metals & Structural Frames (aligned with AllBright >= #5a6575 minimum for dark steel)
    silver:          0xc4cedb,
    silverBright:    0xdce4ee,
    titanium:        0x919fb0,
    steelCharcoal:   0x5d6878,
    steelMid:        0x768394,
    bronze:          0xbe955e,
    champagne:       0xd1bc97,
    copper:          0xb57b52,
    copperPatina:    0x6ba698,
    whiteMetal:      0xe8edf2,

    // Masonry, Stone & Concrete
    limestone:       0xded5c5,
    graniteLight:    0xc8c3ba,
    graniteWarm:     0xc4b5a2,
    plasterWhite:    0xedf0f2,
    concreteLight:   0xb8bfc7,
    concreteMid:     0x949ca6,
    concreteDark:    0x78808c,
    terracotta:      0xc76b4c,
    brickWarm:       0xb57458,
    woodCedar:       0xb5865a,

    // Foliage, Roof & Accents
    foliageLush:     0x4d9448,
    foliageBright:   0x62ab56,
    helipadYellow:   0xf0bd35,
    helipadPad:      0x6d7582,
    neonCyan:        0x48dcff,
    neonAmber:       0xffbe55,
    neonWhite:       0xedf6ff,
    neonMagenta:     0xff5e8a,
    neonLime:        0x78e86b,
    beaconRed:       0xff4558,
    waterPool:       0x4cb8db,
  };

  CBD.linColor = linColor;
  CBD.buildProceduralEnvMap = buildProceduralEnvMap;
  CBD.createMaterialPalette = createMaterialPalette;
  CBD.COLOR_THEMES = COLOR_THEMES;
  CBD.SWATCH = SWATCH;
})(typeof window !== 'undefined' ? window : globalThis);
