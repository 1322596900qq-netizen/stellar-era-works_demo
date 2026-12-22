// ============================================================================
// js/mega_grassland_20km.js (V2.5 — Drop-in upgrade for 中世纪建筑实验V2.4)
// 20km x 20km (400 km²) Mainstream Game Grass Tech Lab + 5-Ring LOD
//
// Usage: Replace `js/mega_grassland_20km.js` inside `中世纪建筑实验V2.4.zip`,
// then open `index.html` (or run `node build_standalone.js`).
//
// 6 Real-Time Switchable Mainstream Game Grass Solutions (based on #5 Billow):
//   0 (A): Near/Mid/Far 3-Tier Distance Blend + Billow Macro (UE / Cities: Skylines 2)
//   1 (B): Height-Based Grass/Soil/Clover Interlock Blend (Cities: Skylines 2 PBR Splat)
//   2 (C): Billow Cushions x UnityLabs Hex Stochastic Grass Blades (Unity MicroSplat)
//   3 (D): UE5 RVT Root-Matched 3D GPU Instanced Grass (14,000 tufts / 1 DC + Billow Ground)
//   4 (E): Pure #5 Billow Baseline (V2.4 Selected Reference)
//   5 (F): Worley / Voronoi Wild Moss Clumps (Cellular Reference)
// ============================================================================

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  const NOISE_MODES = [
    { id: 0, key: 'distance_billow', label: 'A.三段距离+Billow(UE/天际线)', short: '方案A: 三段距离混合+Billow' },
    { id: 1, key: 'height_splat',    label: 'B.高度图草土互锁(天际线2)',    short: '方案B: 高度图草土互锁混合' },
    { id: 2, key: 'billow_hex',      label: 'C.Billow×六角草叶(Unity)',     short: '方案C: Billow×六角草叶轰炸' },
    { id: 3, key: 'rvt_3d_grass',    label: 'D.RVT融合3D真草片(UE5推荐)',    short: '方案D: UE5 RVT+3D真草片(1 DC)' },
    { id: 4, key: 'billow_pure',     label: 'E.5号Billow纯净原版(对照)',    short: '方案E: 5号Billow纯净基线' },
    { id: 5, key: 'village_dual',    label: 'F.小村庄生态双层(新)',       short: '方案F: 小村庄双层草地+3D风吹生态' },
  ];

  // Default to Scheme D (UE5 RVT + 3D Instanced Grass)
  let currentNoiseMode = 5;
  let sharedGrassUniforms = null;
  let sharedBladeTexture = null;
  let sharedWindUniform = { value: 0.0 };
  let sharedFocusUniform = { value: new THREE.Vector2(0.0, 0.0) };
  const active3DGrassMeshes = new Set();

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 512x512 seamless crisp real-grass-blade CanvasTexture (ZERO sin/cos waves)
  function getRealGrassBladeTexture() {
    if (sharedBladeTexture) return sharedBladeTexture;
    const S = 512;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#7ea346';
    ctx.fillRect(0, 0, S, S);
    const rng = mulberry32(20261212);

    for (let i = 0; i < 1400; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 3 + rng() * 11;
      const dark = rng() < 0.55;
      ctx.fillStyle = dark
        ? `rgba(74, 102, 34, ${(0.08 + rng() * 0.14).toFixed(3)})`
        : `rgba(154, 186, 78, ${(0.07 + rng() * 0.13).toFixed(3)})`;
      for (let ox = -S; ox <= S; ox += S) {
        for (let oy = -S; oy <= S; oy += S) {
          if (x + ox + r < 0 || x + ox - r > S || y + oy + r < 0 || y + oy - r > S) continue;
          ctx.beginPath();
          ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const palette = [
      [88, 122, 38],
      [112, 148, 52],
      [136, 172, 64],
      [158, 188, 78],
      [164, 158, 86],
      [70, 98, 32],
    ];

    ctx.lineCap = 'round';
    for (let i = 0; i < 24000; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const ang = rng() * Math.PI * 2;
      const len = 3.0 + rng() * 8.5;
      const bend = (rng() - 0.5) * 3.2;
      const lw = 0.7 + rng() * 1.15;
      const pick = rng();
      const col =
        pick < 0.22 ? palette[0] :
        pick < 0.50 ? palette[1] :
        pick < 0.76 ? palette[2] :
        pick < 0.90 ? palette[3] :
        pick < 0.96 ? palette[4] : palette[5];
      const alpha = (0.42 + rng() * 0.45).toFixed(2);
      ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${alpha})`;
      ctx.lineWidth = lw;

      const dx = Math.cos(ang) * len;
      const dy = Math.sin(ang) * len;
      const mx = x + dx * 0.5 - Math.sin(ang) * bend;
      const my = y + dy * 0.5 + Math.cos(ang) * bend;
      const ex = x + dx;
      const ey = y + dy;

      const pad = 12;
      for (let ox = -S; ox <= S; ox += S) {
        if (x + ox < -pad || x + ox > S + pad) continue;
        for (let oy = -S; oy <= S; oy += S) {
          if (y + oy < -pad || y + oy > S + pad) continue;
          ctx.beginPath();
          ctx.moveTo(x + ox, y + oy);
          ctx.quadraticCurveTo(mx + ox, my + oy, ex + ox, ey + oy);
          ctx.stroke();
        }
      }
    }

    for (let i = 0; i < 3500; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const sz = 1.0 + rng() * 1.6;
      ctx.fillStyle = rng() > 0.45 ? 'rgba(182,206,96,0.34)' : 'rgba(58,82,26,0.32)';
      ctx.fillRect(x, y, sz, sz);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    sharedBladeTexture = tex;
    return tex;
  }

  function _rawMegaHeight(x, z) {
    const h1 = Math.sin(x * 0.00072 + 0.4) * Math.cos(z * 0.00068 - 0.3) * 34.0;
    const h2 = Math.sin((x * 0.62 + z * 0.78) * 0.00155 + 1.2) * 16.5;
    const h3 = Math.cos((x * 0.81 - z * 0.59) * 0.0031 - 0.7) * 7.5;
    const ridge = Math.abs(Math.sin((x * 0.45 - z * 0.89) * 0.00052)) * 18.0;
    return h1 + h2 + h3 + ridge;
  }
  const RAW_ORIGIN_HEIGHT = _rawMegaHeight(0, 0);

  function sampleMegaGrassHeight(x, z) {
    const r = Math.hypot(x, z);
    const pad = Math.max(0, Math.min(1, (r - 26) / 68));
    const smoothPad = pad * pad * (3 - 2 * pad);
    if (smoothPad <= 0.0001) return 0;
    return (_rawMegaHeight(x, z) - RAW_ORIGIN_HEIGHT) * smoothPad;
  }

  function sampleMegaGrassNormal(x, z, out) {
    const eps = 8.0;
    const hL = sampleMegaGrassHeight(x - eps, z);
    const hR = sampleMegaGrassHeight(x + eps, z);
    const hD = sampleMegaGrassHeight(x, z - eps);
    const hU = sampleMegaGrassHeight(x, z + eps);
    const nx = hL - hR;
    const ny = 2.0 * eps;
    const nz = hD - hU;
    const inv = 1.0 / Math.hypot(nx, ny, nz);
    out[0] = nx * inv;
    out[1] = ny * inv;
    out[2] = nz * inv;
    return out;
  }

  // ============================================================================
  // V4.5 Restored Organic Dirt Road Network (20km Grassland Village & Forest Trails)
  // Matches GLSL mgEvalDirtRoad(vec2 p) 1:1 for 3D Grass Verge & Forest Corridor clearing!
  // ============================================================================
  function _mgSegDist(px, pz, ax, az, bx, bz) {
    const abx = bx - ax, abz = bz - az;
    const apx = px - ax, apz = pz - az;
    const lenSq = abx * abx + abz * abz;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, (apx * abx + apz * abz) / lenSq)) : 0;
    const cx = ax + abx * t - px;
    const cz = az + abz * t - pz;
    return Math.hypot(cx, cz);
  }

  // Winding 4-way dirt roads radiating from Village Square (2, -6) into the 20km forest
  // Returns { dist, halfW, isPlaza, mask } where mask in [0..1] (1 = road center)
  function evalMegaDirtRoadJS(x, z) {
    // Fast bounding reject (roads extend ~1600m from village center)
    if (Math.abs(x) > 1650 || Math.abs(z) > 1650) return { dist: 999, halfW: 3.0, mask: 0 };

    // 1) Central organic village crossroads plaza near (2, -6), connecting Cathedral(0,-36), House1(-14,-14), House2(16,12)
    const pdx = x - 1.5, pdz = z + 5.5;
    const plazaD = Math.hypot(pdx, pdz) - 8.2;

    // 2) South-Southwest winding country road: (1.5,-5.5) -> (-6, 55) -> (-32, 160) -> (-95, 360) -> (-220, 760) -> (-420, 1450)
    // Analytical smooth wave along each cardinal arm (matches GLSL identically!)
    let minNorm = 999.0;

    // Arm S: z in [-6, 1480], x_c(z)
    if (z >= -14 && z <= 1500) {
      const t = Math.max(0, Math.min(1, (z + 6) / 1480));
      const xc = 1.5 - t * 240.0 + Math.sin(z * 0.011) * 18.0 + Math.sin(z * 0.029 + 0.7) * 5.2;
      const d = Math.abs(x - xc);
      const hw = 3.25 + (1.0 - Math.min(1, z / 120)) * 0.9;
      minNorm = Math.min(minNorm, d / hw);
    }

    // Arm N: z in [-1480, -4], passes just east of Cathedral (0,-36) -> curves north into hills
    if (z <= 4 && z >= -1500) {
      const u = Math.max(0, (-z - 6));
      const t = Math.min(1, u / 1480);
      const xc = 1.5 + Math.sin(u * 0.010 + 0.4) * 20.0 + Math.sin(u * 0.027 - 0.5) * 4.8 + t * 180.0
                 + Math.exp(-Math.pow((z + 36) / 22.0, 2.0)) * 16.5; // gracefully skirts Cathedral east flank
      const d = Math.abs(x - xc);
      const hw = 3.1 + (1.0 - Math.min(1, u / 120)) * 0.8;
      minNorm = Math.min(minNorm, d / hw);
    }

    // Arm E: x in [0, 1480], z_c(x)
    if (x >= -8 && x <= 1500) {
      const u = Math.max(0, x - 1.5);
      const t = Math.min(1, u / 1480);
      const zc = -5.5 + Math.sin(u * 0.012 - 0.3) * 19.0 + Math.sin(u * 0.031 + 1.1) * 4.5 + t * 150.0
                 - Math.exp(-Math.pow((x - 16) / 18.0, 2.0)) * 7.5; // gracefully passes north of House2(16,12)
      const d = Math.abs(z - zc);
      const hw = 3.05 + (1.0 - Math.min(1, u / 120)) * 0.75;
      minNorm = Math.min(minNorm, d / hw);
    }

    // Arm W: x in [-1480, 4], z_c(x)
    if (x <= 10 && x >= -1500) {
      const u = Math.max(0, 1.5 - x);
      const t = Math.min(1, u / 1480);
      const zc = -5.5 + Math.sin(u * 0.0115 + 1.2) * 21.0 + Math.sin(u * 0.028 - 0.9) * 4.6 - t * 140.0
                 + Math.exp(-Math.pow((x + 14) / 18.0, 2.0)) * 9.0; // gracefully passes south of House1(-14,-14)
      const d = Math.abs(z - zc);
      const hw = 3.05 + (1.0 - Math.min(1, u / 120)) * 0.75;
      minNorm = Math.min(minNorm, d / hw);
    }

    // Short spur to Cathedral front steps (0, -24)
    const spurD = _mgSegDist(x, z, 1.5, -5.5, 0.0, -24.5);
    minNorm = Math.min(minNorm, spurD / 3.4);

    // Combine plaza smoothly
    const plazaNorm = Math.max(0, (plazaD + 3.5) / 3.5);
    const normDist = Math.min(minNorm, plazaNorm);
    const mask = normDist < 1.0 ? 1.0 : (normDist < 1.65 ? 1.0 - (normDist - 1.0) / 0.65 : 0.0);
    return { normDist, mask };
  }

  function getMegaGrassMaterial() {
    if (window.MedievalAssets._megaGrassMatV25) {
      return window.MedievalAssets._megaGrassMatV25;
    }

    const bladeTex = getRealGrassBladeTexture();
    const uniforms = {
      uNoiseMode: { value: currentNoiseMode },
      uBladeTex: { value: bladeTex },
      uEnableDirtRoads: { value: 1.0 },
    };
    sharedGrassUniforms = uniforms;

    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    mat.extensions = { derivatives: true };

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uNoiseMode = uniforms.uNoiseMode;
      shader.uniforms.uBladeTex = uniforms.uBladeTex;
      shader.uniforms.uEnableDirtRoads = uniforms.uEnableDirtRoads;
      shader.uniforms.uClipmapCenterXZ = sharedFocusUniform;
      shader.uniforms.uWindTime = sharedWindUniform;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform vec2 uClipmapCenterXZ;
           varying vec3 vMegaWorldPos;
           varying vec3 vMegaWorldNormal;
           varying float vMegaCamDist;

           float mgRawH(vec2 p) {
             float h1 = sin(p.x * 0.00072 + 0.4) * cos(p.y * 0.00068 - 0.3) * 34.0;
             float h2 = sin((p.x * 0.62 + p.y * 0.78) * 0.00155 + 1.2) * 16.5;
             float h3 = cos((p.x * 0.81 - p.y * 0.59) * 0.0031 - 0.7) * 7.5;
             float ridge = abs(sin((p.x * 0.45 - p.y * 0.89) * 0.00052)) * 18.0;
             return h1 + h2 + h3 + ridge;
           }
           float mgEvalHeight(vec2 p) {
             float r = length(p);
             float pad = clamp((r - 26.0) / 68.0, 0.0, 1.0);
             float sp = pad * pad * (3.0 - 2.0 * pad);
             if (sp <= 0.0001) return 0.0;
             float h0 = mgRawH(vec2(0.0, 0.0));
             return (mgRawH(p) - h0) * sp;
           }
           vec3 mgEvalNormal(vec2 p) {
             float e = 6.0;
             float hL = mgEvalHeight(p - vec2(e, 0.0));
             float hR = mgEvalHeight(p + vec2(e, 0.0));
             float hD = mgEvalHeight(p - vec2(0.0, e));
             float hU = mgEvalHeight(p + vec2(0.0, e));
             return normalize(vec3(hL - hR, 2.0 * e, hD - hU));
           }`
        )
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
           vec2 clipCenter = floor(uClipmapCenterXZ / 13.020833) * 13.020833;
           vec2 mgWorldXZ = position.xz + clipCenter;
           vec3 mgN = mgEvalNormal(mgWorldXZ);
           objectNormal = mgN;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float mgY = mgEvalHeight(mgWorldXZ);
           transformed = vec3(mgWorldXZ.x, mgY, mgWorldXZ.y);
           vMegaWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vMegaWorldNormal = normalize(mat3(modelMatrix) * mgN);
           vMegaCamDist = length((viewMatrix * vec4(vMegaWorldPos, 1.0)).xyz);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vMegaWorldPos;
           varying vec3 vMegaWorldNormal;
           varying float vMegaCamDist;
           uniform float uNoiseMode;
           uniform float uEnableDirtRoads;
           uniform sampler2D uBladeTex;
           uniform float uWindTime;

           float mgHash12(vec2 p) {
             vec3 p3 = fract(vec3(p.xyx) * 0.1031);
             p3 += dot(p3, p3.yzx + 33.33);
             return fract((p3.x + p3.y) * p3.z);
           }

           vec2 mgHash22(vec2 p) {
             vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
             p3 += dot(p3, p3.yzx + 33.33);
             return fract((p3.xx + p3.yz) * p3.zy);
           }

           const mat2 MG_ROT = mat2(0.6184, -0.7859, 0.7859, 0.6184);

           vec3 mgMod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
           vec2 mgMod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
           vec3 mgPermute(vec3 x) { return mgMod289(((x * 34.0) + 10.0) * x); }

           float mgSnoise(vec2 v) {
             const vec4 C = vec4(
               0.211324865405187,
               0.366025403784439,
              -0.577350269189626,
               0.024390243902439
             );
             vec2 i  = floor(v + dot(v, C.yy));
             vec2 x0 = v - i + dot(i, C.xx);
             vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
             vec4 x12 = x0.xyxy + C.xxzz;
             x12.xy -= i1;
             i = mgMod289(i);
             vec3 p = mgPermute(mgPermute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
             vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
             m = m * m;
             m = m * m;
             vec3 x = 2.0 * fract(p * C.www) - 1.0;
             vec3 h = abs(x) - 0.5;
             vec3 ox = floor(x + 0.5);
             vec3 a0 = x - ox;
             m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
             vec3 g;
             g.x  = a0.x * x0.x + h.x * x0.y;
             g.yz = a0.yz * x12.xz + h.yz * x12.yw;
             return 130.0 * dot(m, g);
           }

           vec2 mgPerlinGrad(vec2 i) {
             float a = mgHash12(i) * 6.2831853;
             return vec2(cos(a), sin(a));
           }
           float mgPerlin(vec2 p) {
             vec2 i = floor(p);
             vec2 f = fract(p);
             vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
             float a = dot(mgPerlinGrad(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
             float b = dot(mgPerlinGrad(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
             float c = dot(mgPerlinGrad(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
             float d = dot(mgPerlinGrad(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
             return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
           }
           float mgPerlinFbm(vec2 p) {
             float v = 0.0;
             float a = 0.52;
             for (int i = 0; i < 4; i++) {
               v += a * mgPerlin(p);
               p = MG_ROT * p * 2.13 + vec2(11.4, 23.9);
               a *= 0.50;
             }
             return clamp(v * 0.68 + 0.5, 0.0, 1.0);
           }

           // Cusp-free smooth meadow cushion fBm (eliminates 1-|n| sharp cantaloupe web lines!)
           float mgBillowFbm(vec2 p) {
             float v = 0.0;
             float a = 0.52;
             float norm = 0.0;
             for (int i = 0; i < 4; i++) {
               float n = mgSnoise(p) * 0.5 + 0.5;
               // Smooth rounded S-curve cushion (C1 continuous everywhere -> ZERO net/vein lines!)
               float cushion = n * n * (3.0 - 2.0 * n);
               v += a * cushion;
               norm += a;
               p = MG_ROT * p * 2.11 + vec2(19.1, 7.3);
               a *= 0.46;
             }
             return clamp(v / norm, 0.0, 1.0);
           }

           // 1) Variance-Preserving Nyquist-Filtered 7-Octave World-Space fBm (3600m -> 2.8m)
           //    - Fixed world-space phases (ZERO concentric camDist rings!)
           //    - Smooth pixel-footprint Nyquist cutoff (ZERO cantaloupe aliasing at any distance!)
           //    - L2 root-sum-square variance normalization (ZERO flat/blurry washout at 2.8km..20km!)
           float mgNyquistFbm(vec2 wp, float pxSize, vec2 seedOffset, float gain) {
             float sum = 0.0;
             float varSum = 0.0;
             float amp = 1.0;
             // 7 fixed world-space wavelengths: 3600m, 1450m, 580m, 230m, 90m, 34m, 12m
             float lam = 3600.0;
             vec2 p = wp;
             for (int i = 0; i < 7; i++) {
               // Nyquist anti-aliasing window: fade out smoothly BEFORE wavelength approaches 2x pixel size
               float nyq = smoothstep(pxSize * 2.4, pxSize * 7.2, lam);
               float w = amp * nyq;
               if (w > 0.001) {
                 float n = mgPerlin(p / lam + seedOffset + vec2(float(i) * 17.3, float(i) * 9.7));
                 sum += w * n;
                 varSum += w * w;
               }
               p = MG_ROT * p;
               lam *= 0.395;
               amp *= gain;
             }
             float stdDev = max(sqrt(varSum), 0.08);
             return clamp(0.5 + (sum / stdDev) * 0.42, 0.0, 1.0);
           }

           // 1b) Variance-Preserving Nyquist-Filtered Smooth Cushion fBm (for Mode E — ZERO 680m cantaloupe!)
           float mgNyquistCushionFbm(vec2 wp, float pxSize, vec2 seedOffset) {
             float sum = 0.0;
             float varSum = 0.0;
             float amp = 1.0;
             float lam = 2400.0;
             vec2 p = wp;
             for (int i = 0; i < 7; i++) {
               float nyq = smoothstep(pxSize * 2.8, pxSize * 8.0, lam);
               float w = amp * nyq;
               if (w > 0.001) {
                 float n = mgSnoise(p / lam + seedOffset + vec2(float(i) * 19.1, float(i) * 7.3)) * 0.5 + 0.5;
                 float cush = n * n * (3.0 - 2.0 * n) - 0.5;
                 sum += w * cush;
                 varSum += w * w;
               }
               p = MG_ROT * p;
               lam *= 0.41;
               amp *= 0.72;
             }
             float stdDev = max(sqrt(varSum), 0.08);
             return clamp(0.5 + (sum / stdDev) * 0.78, 0.0, 1.0);
           }

           // 2) Continuous Relief Heightfield for Per-Pixel Raking Sunlight & Shadow (3D rolling hills & turf)
           float mgReliefField(vec2 wp, float pxSize) {
             float sum = 0.0;
             float wSum = 0.0;
             float amp = 1.0;
             float lam = 1600.0;
             vec2 p = wp;
             for (int i = 0; i < 6; i++) {
               float nyq = smoothstep(pxSize * 2.8, pxSize * 8.0, lam);
               float w = amp * nyq;
               if (w > 0.001) {
                 sum += w * mgPerlin(p / lam + vec2(41.2 + float(i) * 11.7, 19.8 + float(i) * 23.1));
                 wSum += w * w;
               }
               p = MG_ROT * p;
               lam *= 0.41;
               amp *= 0.62;
             }
             return sum / max(sqrt(wSum), 0.1);
           }

           // Per-pixel directional sunlight relief factor (gives crisp 3D topographic depth at 24m..20km!)
           float mgReliefSunShade(vec2 wp, float pxSize, vec3 wNorm) {
             float eps = max(pxSize * 1.5, 0.55);
             float h0 = mgReliefField(wp, pxSize);
             float hx = mgReliefField(wp + vec2(eps, 0.0), pxSize);
             float hz = mgReliefField(wp + vec2(0.0, eps), pxSize);
             // Scale-adaptive relief strength so macro hills & local mounds both catch raking sunlight naturally
             float reliefScale = mix(0.28, 0.48, smoothstep(0.5, 18.0, pxSize));
             vec3 microN = normalize(vec3((h0 - hx) * reliefScale / eps * eps * 4.5, 1.0, (h0 - hz) * reliefScale / eps * eps * 4.5));
             // Blend with true geometric terrain normal
             vec3 n = normalize(vec3(wNorm.x + microN.x * 0.55, wNorm.y, wNorm.z + microN.z * 0.55));
             vec3 sunDir = normalize(vec3(-0.56, 0.72, 0.41));
             float ndl = dot(n, sunDir);
             float baseNdl = dot(vec3(0.0, 1.0, 0.0), sunDir);
             return clamp(1.0 + (ndl - baseNdl) * 1.45, 0.64, 1.32);
           }

           // 3) Loop-Free AAA Countryside Geomorphology (Manor Lords / Wildlands / CS2 style)
           //    ZERO abs(noise) contour lines! Only organic asymmetric biome masses, moisture basins, dry heath, and slope scree.
           vec4 mgCountrysideBiomes(vec2 wp, vec3 wNorm, float elevY, float pxSize) {
             // Gentle organic continental warp (broad 2km-5km geological drift)
             vec2 warp = vec2(
               mgPerlin(wp * 0.00024 + vec2(2.3, 6.1)),
               mgPerlin(wp * 0.00024 + vec2(9.4, 1.8))
             ) * 480.0;
             vec2 q = wp + warp;

             // Channel 1: Broad fertility / lush-vs-open-pasture gradient (variance-preserving across all scales)
             float fertility = mgNyquistFbm(q, pxSize, vec2(3.1, 7.4), 0.74);

             // Channel 2: Deep moist meadow / woodland-edge hollows (organic blobs, NEVER closed wormy contour loops!)
             float moistRaw = mgNyquistFbm((MG_ROT * q) + vec2(320.0, -190.0), pxSize, vec2(15.7, 29.3), 0.68);
             float lushBasin = smoothstep(0.58, 0.84, moistRaw) * smoothstep(26.0, -4.0, elevY);

             // Channel 3: Sun-warmed golden-olive dry upland heath / straw meadow patches
             float dryRaw = mgNyquistFbm((MG_ROT * MG_ROT * q) - vec2(410.0, 270.0), pxSize, vec2(44.2, 11.9), 0.70);
             float dryHeath = smoothstep(0.54, 0.80, dryRaw) * (1.0 - lushBasin * 0.8) * smoothstep(-8.0, 18.0, elevY + 10.0);

             // Channel 4: Physical slope & rocky ridge scree exposure
             float slope = clamp(1.0 - wNorm.y, 0.0, 1.0);
             float screeNoise = mgNyquistFbm(wp, pxSize, vec2(71.5, 33.8), 0.76);
             float screeMask = clamp(smoothstep(0.025, 0.14, slope) * (0.6 + 0.7 * screeNoise) + smoothstep(26.0, 58.0, elevY) * 0.35 * screeNoise, 0.0, 1.0);

             return vec4(fertility, clamp(lushBasin, 0.0, 1.0), clamp(dryHeath, 0.0, 1.0), screeMask);
           }

           vec3 mgVoronoi(vec2 p) {
             vec2 n = floor(p);
             vec2 f = fract(p);
             float md1 = 8.0;
             float md2 = 8.0;
             float cid = 0.0;
             for (int j = -1; j <= 1; j++) {
               for (int i = -1; i <= 1; i++) {
                 vec2 g = vec2(float(i), float(j));
                 vec2 o = mgHash22(n + g);
                 vec2 r = g + o - f;
                 float d = dot(r, r);
                 if (d < md1) {
                   md2 = md1;
                   md1 = d;
                   cid = mgHash12(n + g + vec2(7.1, 13.7));
                 } else if (d < md2) {
                   md2 = d;
                 }
               }
             }
             return vec3(sqrt(md1), sqrt(md2) - sqrt(md1), cid);
           }

           float mgValueJitter(vec2 p) {
             vec2 i = floor(p);
             vec2 f = fract(p);
             f = f * f * (3.0 - 2.0 * f);
             float a = mgHash12(i);
             float b = mgHash12(i + vec2(1.0, 0.0));
             float c = mgHash12(i + vec2(0.0, 1.0));
             float d = mgHash12(i + vec2(1.0, 1.0));
             return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
           }
           float mgGrassMicroGrain(vec2 wp, float fade) {
             float g1 = mgValueJitter(wp * 3.8);
             float g2 = mgValueJitter((MG_ROT * wp) * 8.1 + vec2(41.2, 13.7));
             float g3 = mgValueJitter((MG_ROT * MG_ROT * wp) * 16.0 + vec2(7.9, 63.1));
             return mix(0.5, g1 * 0.44 + g2 * 0.36 + g3 * 0.20, fade);
           }

           // === Mode F (V2.9): Classic Village Dual-Layer Non-Repeating Random Noise ===
           // Exact smooth cubic Value-Noise FBM character from createNoisyGrassTexture (V1.2),
           // upgraded to 100% aperiodic world-space with golden-angle octave rotation & painterly Nyquist gating.

           // Layer 1: Small-Scale Village Random Noise (0.45m .. 18m, gradient Perlin FBM -> ZERO square grid!)
           vec2 mgVillageSmallLayer(vec2 wp, float pxSize) {
             float sum = 0.0;
             float varSum = 0.0;
             // 5 small-scale octaves: 16.0m, 7.6m, 3.6m, 1.7m, 0.80m
             float lam = 16.0;
             float amp = 1.0;
             vec2 p = wp;
             for (int i = 0; i < 5; i++) {
               float nyq = smoothstep(pxSize * 4.5, pxSize * 13.0, lam);
               float w = amp * nyq;
               if (w > 0.001) {
                 float n = mgPerlin(p / lam + vec2(17.3 + float(i) * 31.7, 9.4 + float(i) * 19.1));
                 sum += w * n;
                 varSum += w * w;
               }
               p = MG_ROT * p;
               lam *= 0.475;
               amp *= 0.60;
             }
             // Secondary painterly blotch (offset & rotated, 6.0m -> 1.3m)
             float lam2 = 6.0;
             float amp2 = 0.52;
             vec2 p2 = MG_ROT * wp + vec2(63.1, 29.7);
             for (int i = 0; i < 3; i++) {
               float nyq = smoothstep(pxSize * 4.5, pxSize * 13.0, lam2);
               float w = amp2 * nyq;
               if (w > 0.001) {
                 float n = mgPerlin(p2 / lam2 + vec2(41.9 + float(i) * 23.3, 55.2 + float(i) * 13.7));
                 sum += w * n;
                 varSum += w * w;
               }
               p2 = MG_ROT * p2;
               lam2 *= 0.47;
               amp2 *= 0.56;
             }
             // Smoothly retire small layer before 680m so a lone 16m octave NEVER gets narrow-band boosted!
             float smallGate = smoothstep(0.85, 0.22, pxSize);
             float energy = smoothstep(0.18, 0.75, sqrt(varSum)) * smallGate;
             float normVal = clamp(0.5 + (sum / sqrt(varSum + 0.35)) * 0.82, 0.0, 1.0);
             return vec2(normVal, energy);
           }

           // Layer 2: Large-Scale Village Random Noise (48m .. 5400m, gradient Perlin FBM -> ZERO 680m blocks/cantaloupe!)
           float mgVillageLargeLayer(vec2 wp, float pxSize) {
             // Gentle organic domain warp using gradient Perlin (zero grid alignment)
             vec2 warp = vec2(
               mgPerlin(wp * 0.00032 + vec2(4.2, 8.7)),
               mgPerlin(wp * 0.00032 + vec2(15.9, 2.3))
             ) * 360.0;
             vec2 q = wp + warp;

             float sum = 0.0;
             float varSum = 0.0;
             // 7 large-scale octaves: 5400m, 2400m, 1060m, 470m, 210m, 92m, 42m
             float lam = 5400.0;
             float amp = 1.0;
             vec2 p = q;
             for (int i = 0; i < 7; i++) {
               float nyq = smoothstep(pxSize * 9.0, pxSize * 26.0, lam);
               float w = amp * nyq;
               if (w > 0.001) {
                 float n = mgPerlin(p / lam + vec2(73.1 + float(i) * 27.9, 12.6 + float(i) * 41.3));
                 sum += w * n;
                 varSum += w * w;
               }
               p = MG_ROT * p;
               lam *= 0.445;
               amp *= 0.66;
             }
             // Secondary macro painterly blotch (2400m -> 64m)
             float lam2 = 2400.0;
             float amp2 = 0.55;
             vec2 p2 = MG_ROT * q + vec2(-180.0, 240.0);
             for (int i = 0; i < 6; i++) {
               float nyq = smoothstep(pxSize * 9.0, pxSize * 26.0, lam2);
               float w = amp2 * nyq;
               if (w > 0.001) {
                 float n = mgPerlin(p2 / lam2 + vec2(19.4 + float(i) * 37.1, 88.2 + float(i) * 17.9));
                 sum += w * n;
                 varSum += w * w;
               }
               p2 = MG_ROT * p2;
               lam2 *= 0.45;
               amp2 *= 0.64;
             }
             return clamp(0.5 + (sum / max(sqrt(varSum), 0.08)) * 0.78, 0.0, 1.0);
           }

           // Exact 4-stop Classic Village Grass Palette (sRGB -> Linear RGB calibrated to createNoisyGrassTexture)
           vec3 mgVillagePalette(float t) {
             vec3 vShadow = vec3(0.0460, 0.2050, 0.0840); // Ghibli cool emerald-teal shadow hollow
             vec3 vDeep   = vec3(0.0820, 0.3050, 0.0680); // Lush velvety spring meadow green
             vec3 vMid    = vec3(0.1820, 0.4620, 0.0780); // Luminous healing valley green
             vec3 vWarm   = vec3(0.3780, 0.6480, 0.1240); // Sunlit Ghibli golden-lime crest
             float k = clamp(t, 0.0, 1.0);
             if (k < 0.36) {
               return mix(vShadow, vDeep, k / 0.36);
             } else if (k < 0.62) {
               return mix(vDeep, vMid, (k - 0.36) / 0.26);
             } else {
               return mix(vMid, vWarm, (k - 0.62) / 0.38);
             }
           }

           vec2 mgRotUV(vec2 uv, float a) {
             float c = cos(a);
             float s = sin(a);
             return mat2(c, -s, s, c) * uv;
           }
           vec3 mgHexStochasticGrass(vec2 worldXZ, float tileMeters) {
             vec2 uv = worldXZ / tileMeters;
             const mat2 gridToSkew = mat2(1.0, 0.0, -0.57735027, 1.15470054);
             vec2 skewUV = gridToSkew * uv * 3.46410161;
             vec2 vxID = floor(skewUV);
             vec3 barry = vec3(fract(skewUV), 0.0);
             barry.z = 1.0 - barry.x - barry.y;

             vec2 v1, v2, v3;
             vec3 w;
             if (barry.z > 0.0) {
               v1 = vxID; v2 = vxID + vec2(0.0, 1.0); v3 = vxID + vec2(1.0, 0.0);
               w = vec3(barry.z, barry.y, barry.x);
             } else {
               v1 = vxID + vec2(1.0, 1.0); v2 = vxID + vec2(1.0, 0.0); v3 = vxID + vec2(0.0, 1.0);
               w = vec3(-barry.z, 1.0 - barry.y, 1.0 - barry.x);
             }
             vec2 h1 = mgHash22(v1);
             vec2 h2 = mgHash22(v2);
             vec2 h3 = mgHash22(v3);
             vec3 s1 = texture2D(uBladeTex, mgRotUV(uv, h1.x * 6.2831853) + h1 * 1.73).rgb;
             vec3 s2 = texture2D(uBladeTex, mgRotUV(uv, h2.x * 6.2831853) + h2 * 1.73).rgb;
             vec3 s3 = texture2D(uBladeTex, mgRotUV(uv, h3.x * 6.2831853) + h3 * 1.73).rgb;
             vec3 lum = vec3(dot(s1, vec3(0.299, 0.587, 0.114)), dot(s2, vec3(0.299, 0.587, 0.114)), dot(s3, vec3(0.299, 0.587, 0.114)));
             vec3 bw = pow(max(w, 0.0001), vec3(2.2)) * (0.35 + 1.15 * lum);
             bw /= (bw.x + bw.y + bw.z);
             return bw.x * s1 + bw.y * s2 + bw.z * s3;
           }

           
           // === V4.5 Organic 4-Way Dirt Road Distance Field (matches JS evalMegaDirtRoadJS 1:1) ===
           // Returns vec2(normDist, isPlaza): normDist <= 1.0 is main dirt track, 1.0..1.75 is feathered grass-dirt verge
           vec2 mgEvalDirtRoad(vec2 p) {
             if (abs(p.x) > 1650.0 || abs(p.y) > 1650.0) return vec2(99.0, 0.0);
             float minNorm = 99.0;

             // Organic micro edge wobble (prevents sterile geometric ribbon look!)
             float wobble = mgPerlin(p * 0.14 + vec2(3.7, -5.2)) * 0.20 + mgPerlin(p * 0.42 + vec2(-9.1, 4.3)) * 0.09;

             // 1) Central village crossroads plaza near (1.5, -5.5)
             float plazaR = length(p - vec2(1.5, -5.5));
             float plazaNorm = max(0.0, (plazaR - 8.2 + 3.5) / 3.5) + wobble * 0.35;
             float isPlaza = 1.0 - smoothstep(7.0, 12.5, plazaR);

             // 2) Arm S (z >= -8)
             if (p.y >= -14.0 && p.y <= 1500.0) {
               float t = clamp((p.y + 6.0) / 1480.0, 0.0, 1.0);
               float xc = 1.5 - t * 240.0 + sin(p.y * 0.011) * 18.0 + sin(p.y * 0.029 + 0.7) * 5.2;
               float d = abs(p.x - xc);
               float hw = 3.25 + (1.0 - min(1.0, max(0.0, p.y) / 120.0)) * 0.9;
               float cap = smoothstep(-14.0, -4.0, p.y) * (1.0 - smoothstep(1440.0, 1500.0, p.y));
               minNorm = min(minNorm, mix(99.0, d / hw + wobble, cap));
             }
             // 3) Arm N (z <= 4, skirts Cathedral east flank)
             if (p.y <= 4.0 && p.y >= -1500.0) {
               float u = max(0.0, -p.y - 6.0);
               float t = min(1.0, u / 1480.0);
               float kCat = (p.y + 36.0) / 22.0;
               float xc = 1.5 + sin(u * 0.010 + 0.4) * 20.0 + sin(u * 0.027 - 0.5) * 4.8 + t * 180.0 + exp(-kCat * kCat) * 16.5;
               float d = abs(p.x - xc);
               float hw = 3.1 + (1.0 - min(1.0, u / 120.0)) * 0.8;
               float cap = smoothstep(4.0, -6.0, p.y) * (1.0 - smoothstep(1440.0, 1500.0, u));
               minNorm = min(minNorm, mix(99.0, d / hw + wobble, cap));
             }
             // 4) Arm E (x >= -8, skirts House2 north)
             if (p.x >= -8.0 && p.x <= 1500.0) {
               float u = max(0.0, p.x - 1.5);
               float t = min(1.0, u / 1480.0);
               float kH2 = (p.x - 16.0) / 18.0;
               float zc = -5.5 + sin(u * 0.012 - 0.3) * 19.0 + sin(u * 0.031 + 1.1) * 4.5 + t * 150.0 - exp(-kH2 * kH2) * 7.5;
               float d = abs(p.y - zc);
               float hw = 3.05 + (1.0 - min(1.0, u / 120.0)) * 0.75;
               float cap = smoothstep(-8.0, 2.0, p.x) * (1.0 - smoothstep(1440.0, 1500.0, u));
               minNorm = min(minNorm, mix(99.0, d / hw + wobble, cap));
             }
             // 5) Arm W (x <= 10, skirts House1 south)
             if (p.x <= 10.0 && p.x >= -1500.0) {
               float u = max(0.0, 1.5 - p.x);
               float t = min(1.0, u / 1480.0);
               float kH1 = (p.x + 14.0) / 18.0;
               float zc = -5.5 + sin(u * 0.0115 + 1.2) * 21.0 + sin(u * 0.028 - 0.9) * 4.6 - t * 140.0 + exp(-kH1 * kH1) * 9.0;
               float d = abs(p.y - zc);
               float hw = 3.05 + (1.0 - min(1.0, u / 120.0)) * 0.75;
               float cap = smoothstep(10.0, 0.0, p.x) * (1.0 - smoothstep(1440.0, 1500.0, u));
               minNorm = min(minNorm, mix(99.0, d / hw + wobble, cap));
             }
             // 6) Cathedral front approach spur: (1.5, -5.5) -> (0.0, -24.5)
             {
               vec2 a = vec2(1.5, -5.5), b = vec2(0.0, -24.5);
               vec2 ab = b - a;
               float tt = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
               float d = length(p - (a + ab * tt));
               minNorm = min(minNorm, d / 3.4 + wobble * 0.6);
             }

             // Smooth-min junction fillet between arms and plaza
             float k = 0.28;
             float h = clamp(0.5 + 0.5 * (plazaNorm - minNorm) / k, 0.0, 1.0);
             float res = mix(plazaNorm, minNorm, h) - k * h * (1.0 - h);
             return vec2(max(0.0, res), isPlaza);
           }

           float mgHeightBlendWeight(float hA, float hB, float maskB, float sharpness) {
             float a = hA + (1.0 - maskB);
             float b = hB + maskB;
             float ma = max(a, b) - sharpness;
             float wa = max(a - ma, 0.0);
             float wb = max(b - ma, 0.0);
             return wb / max(wa + wb, 0.0001);
           }`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
           vec2 wp = vMegaWorldPos.xz;
           float camDist = vMegaCamDist;

           // V2.8: Strict Per-Octave Nyquist Filtering across ALL 6 Modes (ZERO 680m cantaloupe, ZERO rings, ZERO blur)
           float pxSize = max(length(dFdx(wp)), length(dFdy(wp)));
           pxSize = max(pxSize, camDist * 0.0009);

           // Exact pixel-footprint Nyquist gates (replace arbitrary camDist patchFade that leaked into 680m!)
           float grainNyq = smoothstep(0.14, 0.032, pxSize);      // micro grass grain (active only when px < 14cm)
           float cushNyq  = smoothstep(2.6, 0.75, pxSize);        // 7m near cushion (fades cleanly before 680m)
           float voroMicroNyq = smoothstep(0.22, 0.06, pxSize);   // 0.6m micro Worley
           float voroClumpNyq = smoothstep(1.25, 0.35, pxSize);   // 3.6m clump Worley
           float voroMacroNyq = smoothstep(4.0, 1.3, pxSize);     // 68m macro Worley (fades cleanly before 2.8km!)

           // Authentic European countryside linear-RGB palette
           vec3 cDeepMeadow = vec3(0.058, 0.165, 0.022);
           vec3 cRichMoss   = vec3(0.128, 0.258, 0.044);
           vec3 cMidPasture = vec3(0.215, 0.372, 0.068);
           vec3 cBrightTurf = vec3(0.365, 0.525, 0.105);
           vec3 cDryHeath   = vec3(0.455, 0.412, 0.118);
           vec3 cEarth      = vec3(0.295, 0.228, 0.122);
           vec3 cClover     = vec3(0.142, 0.292, 0.052);

           vec3 wNorm = normalize(vMegaWorldNormal);
           vec4 geo = mgCountrysideBiomes(wp, wNorm, vMegaWorldPos.y, pxSize);
           float fertility = geo.x;
           float lushBasin = geo.y;
           float dryHeath  = geo.z;
           float scree     = geo.w;

           float localTex  = mgNyquistFbm(wp, pxSize, vec2(93.1, 51.4), 0.82);
           float nearCush  = mix(0.5, mgBillowFbm(wp * 0.14 + vec2(3.2, 8.7)), cushNyq);
           float grain     = mgGrassMicroGrain(wp, grainNyq);

           float tone = clamp(fertility * 0.56 + localTex * 0.44, 0.0, 1.0);
           vec3 meadowBase = mix(cRichMoss, cMidPasture, smoothstep(0.18, 0.54, tone));
           meadowBase = mix(meadowBase, cBrightTurf, smoothstep(0.50, 0.86, tone));
           meadowBase = mix(meadowBase, cDeepMeadow * (0.85 + 0.30 * localTex), lushBasin * 0.72);
           meadowBase = mix(meadowBase, cDryHeath * (0.86 + 0.28 * localTex), dryHeath * 0.68);
           meadowBase = mix(meadowBase, cEarth * (0.82 + 0.36 * localTex), scree * 0.62);

           float reliefSun = mgReliefSunShade(wp, pxSize, wNorm);
           meadowBase *= reliefSun * (0.82 + 0.36 * localTex);

           vec3 col = meadowBase;

           if (uNoiseMode < 0.5) {
             // === MODE 0 (A): Nyquist Multi-Octave + Geomorphology + 3D Relief ===
             col = meadowBase * (1.0 + (grain - 0.5) * 0.46 * grainNyq + (nearCush - 0.5) * 0.22 * cushNyq);

           } else if (uNoiseMode < 1.5) {
             // === MODE 1 (B): Height-Based Grass/Soil/Clover Interlock (100% Nyquist-safe) ===
             vec3 grassCol = meadowBase * (1.0 + (grain - 0.5) * 0.40 * grainNyq);
             float grassH = clamp(localTex * 0.62 + grain * 0.38, 0.0, 1.0);
             float soilPatch = mgNyquistFbm(wp, pxSize, vec2(21.4, 8.9), 0.72);
             float soilMask = clamp(dryHeath * 0.52 + scree * 0.68 + smoothstep(0.64, 0.86, soilPatch) * 0.32, 0.0, 0.85);
             float pebbleH = mix(localTex, mgValueJitter(wp * 5.2 + vec2(3.7, 9.1)), grainNyq);
             vec3 soilCol = cEarth * (0.78 + 0.44 * pebbleH) * reliefSun;
             float wSoil = mgHeightBlendWeight(grassH, pebbleH, soilMask, 0.14);
             col = mix(grassCol, soilCol, wSoil * 0.72);
             float cloverH = mgNyquistCushionFbm(wp, pxSize, vec2(14.2, 37.6));
             float wClover = mgHeightBlendWeight(grassH, cloverH, lushBasin * 0.70, 0.16);
             col = mix(col, cClover * (0.88 + 0.28 * localTex) * reliefSun, wClover * 0.48);

           } else if (uNoiseMode < 2.5) {
             // === MODE 2 (C): Geomorphology x UnityLabs Hex Stochastic Grass Blades (Smooth Dual-LOD) ===
             float hexL = log2(max(pxSize * 46.0, 6.2) / 6.2);
             float h0 = floor(max(hexL, 0.0));
             float hf = fract(max(hexL, 0.0));
             vec3 b0 = mgHexStochasticGrass(wp, 6.2 * pow(2.0, h0));
             vec3 b1 = mgHexStochasticGrass(wp, 6.2 * pow(2.0, h0 + 1.0));
             vec3 bladeTex = mix(b0, b1, smoothstep(0.15, 0.85, hf));
             vec3 texMeanLinear = vec3(0.215, 0.365, 0.068);
             col = bladeTex * (meadowBase / texMeanLinear);

           } else if (uNoiseMode < 3.5) {
             // === MODE 3 (D): UE5 RVT Geomorphology Ground + Infinite 20km Toroidal 3D Grass (1 DC) ===
             col = meadowBase * (0.96 + (grain - 0.5) * 0.36 * grainNyq);

           } else if (uNoiseMode < 4.5) {
             // === MODE 4 (E): Nyquist-Filtered Smooth Cushion + Geomorphology (ZERO 680m Cantaloupe!) ===
             float nyqCush = mgNyquistCushionFbm(wp, pxSize, vec2(3.2, 8.7));
             col = meadowBase * (0.88 + 0.26 * nyqCush) * (1.0 + (grain - 0.5) * 0.40 * grainNyq);

           } else {
             // === MODE 5 (F): Classic Village Dual-Layer Non-Repeating Random Noise (V2.9) ===
             // Layer 1 (Small-Scale 0.5m..12m): Classic village turf FBM, Nyquist-gated so ZERO 680m cantaloupe
             vec2 smallLayer = mgVillageSmallLayer(wp, pxSize);
             float smallVal = smallLayer.x;
             float smallVis = smallLayer.y;

             // Layer 2 (Large-Scale 38m..2600m): Matching village meadow macro FBM, rich at 680m..20km
             float largeVal = mgVillageLargeLayer(wp, pxSize);

             // Variance-preserving dual-layer blend (constant contrast from 24m all the way to 20km!)
             float wSmall = 0.60 * smallVis;
             float wLarge = 1.0 - 0.38 * smallVis;
             float dualDev = ((smallVal - 0.5) * wSmall + (largeVal - 0.5) * wLarge) / max(sqrt(wSmall * wSmall + wLarge * wLarge), 0.15);
             float vBlend = clamp(0.5 + dualDev * 1.06, 0.0, 1.0);

             vec3 vCol = mgVillagePalette(vBlend);

             // === V3.6 Zelda/Genshin/Tsushima High-Altitude Living Meadow Shader ===
             // 1) Pure 2D Advected Anisotropic Perlin Wind Gusts (ZERO sin() parallel stripes, 100% organic flowing meadow waves!)
             vec2 wDir = vec2(0.82, 0.57);
             vec2 wPerp = vec2(-0.57, 0.82);
             // Rotate into wind frame & gently elongate gusts across wind direction (2.2:1)
             vec2 wCoordNear = vec2(dot(wp, wDir) * 0.024 - uWindTime * 0.42, dot(wp, wPerp) * 0.011);
             float wNearNyq = smoothstep(pxSize * 2.5, pxSize * 9.0, 42.0);
             float gustNear = mgPerlin(wCoordNear + vec2(4.1, 8.3)) * 0.65 + mgPerlin(wCoordNear * 2.05 + vec2(17.2, -5.4)) * 0.35;

             vec2 wCoordMacro = vec2(dot(wp, wDir) * 0.0046 - uWindTime * 0.085, dot(wp, wPerp) * 0.0022);
             float wMacroNyq = smoothstep(pxSize * 3.0, pxSize * 12.0, 220.0);
             float gustMacro = mgPerlin(wCoordMacro + vec2(12.7, -6.4)) * 0.65 + mgPerlin(wCoordMacro * 2.1 + vec2(-9.3, 14.8)) * 0.35;

             float gustVal = mix(gustMacro, gustNear, 0.45 * wNearNyq);
             float windCrest = smoothstep(0.05, 0.52, gustVal) * max(wNearNyq, wMacroNyq * 0.85);

             // 2) Slow drifting Ghibli cloud shadows across the 20km valley (gives poetic depth at 150m..2.8km!)
             vec2 cloudPos = wp * 0.00145 + vec2(-uWindTime * 0.0065, -uWindTime * 0.0042);
             float cloudN = mgPerlin(cloudPos) * 0.65 + mgPerlin(cloudPos * 2.15 + vec2(11.3, 5.7)) * 0.35;
             float cloudShade = mix(0.84, 1.05, smoothstep(-0.28, 0.36, cloudN));

             // 3) Angle-aware velvety grass micro-grain (replaces flat plastic look once 3D grass melts into ground!)
             float velvetNyq = smoothstep(pxSize * 1.8, pxSize * 6.5, 4.5);
             float velvetGrain = (grain - 0.5) * 0.22 * grainNyq + (mgPerlin(wp * 0.55 + vec2(7.2, 3.1)) * 0.10 * velvetNyq);

             float vRelief = mix(1.0, reliefSun, 0.40);
             vec3 sunlitWaveCol = vCol * vec3(1.12, 1.18, 0.88) + vec3(0.028, 0.052, 0.006);
             vec3 windCol = mix(vCol * 0.95, sunlitWaveCol, windCrest * 0.68);
             col = windCol * vRelief * cloudShade * (1.0 + velvetGrain);
           }

           
           // === V4.5 Restored Organic Dirt Road Shading (Height-Interlock + Twin Ruts + High-Altitude AA) ===
           if (uEnableDirtRoads > 0.5) {
             vec2 rdInfo = mgEvalDirtRoad(wp);
             float rdNorm = rdInfo.x;
             float rdPlaza = rdInfo.y;
             if (rdNorm < 1.85) {
               // Multi-scale soil & pebble micro-texture (Nyquist-filtered at high altitude so zero shimmer!)
               float dirtNyq = smoothstep(pxSize * 2.0, pxSize * 7.5, 3.2);
               float pebbleNyq = smoothstep(pxSize * 2.0, pxSize * 6.0, 0.9);
               float dN1 = mgPerlin(wp * 0.22 + vec2(5.1, 2.3)) * 0.5 + 0.5;
               float dN2 = mgPerlin(wp * 0.85 + vec2(-3.4, 9.7)) * 0.5 + 0.5;
               float dFine = mgPerlin(wp * 3.1 + vec2(11.2, -6.8)) * 0.5 + 0.5;
               float dirtH = clamp(0.42 + (dN1 - 0.5) * 0.34 + (dN2 - 0.5) * 0.28 * dirtNyq + (dFine - 0.5) * 0.16 * pebbleNyq, 0.0, 1.0);

               // Warm sunlit packed ochre dirt + darker compacted twin wheel ruts + light dusty pebbles
               vec3 dryDirt   = vec3(0.56, 0.45, 0.31);
               vec3 wetRutCol = vec3(0.39, 0.30, 0.19);
               vec3 dustyEdge = vec3(0.62, 0.53, 0.37);

               // Twin cart wheel ruts at |normDist| ~ 0.42 (suppressed inside open village plaza)
               float rutBand = exp(-pow((rdNorm - 0.42) / 0.17, 2.0)) * (1.0 - rdPlaza * 0.85);
               // Subtle grassy/dusty center crown ridge between twin ruts
               float centerStrip = exp(-pow(rdNorm / 0.20, 2.0)) * (1.0 - rdPlaza * 0.90);

               vec3 roadCol = mix(dryDirt, dustyEdge, smoothstep(0.55, 0.95, rdNorm) * 0.55);
               roadCol = mix(roadCol, wetRutCol, rutBand * (0.58 + 0.25 * dirtNyq));
               roadCol *= (0.90 + 0.22 * dirtH);

               // Subtle center-ridge dusty tufts between the two ruts
               float centerGrass = centerStrip * smoothstep(0.48, 0.78, dN1 * 0.65 + dN2 * 0.35) * 0.34 * (1.0 - smoothstep(220.0, 600.0, vMegaCamDist));
               roadCol = mix(roadCol, col * 0.94, centerGrass);

               // Height-Interlock grass-to-dirt blend along road verge (zero sharp polygon edges!)
               // At high altitude (pxSize large), soften transition slightly for crisp anti-aliased ribbons
               float aaSoft = clamp(pxSize * 0.08, 0.0, 0.22);
               float roadMaskRaw = 1.0 - smoothstep(0.74 - aaSoft, 1.48 + aaSoft, rdNorm);
               float gHeight = clamp(0.45 + (dN2 - 0.5) * 0.45 + (grain - 0.5) * 0.25 * grainNyq, 0.0, 1.0);
               float wRoad = mgHeightBlendWeight(gHeight, dirtH, roadMaskRaw, 0.16 + aaSoft * 0.5);
               // Guarantee solid center core so high-altitude valley tracks stay readable at 260m+
               wRoad = max(wRoad, 1.0 - smoothstep(0.62, 0.86 + aaSoft, rdNorm));

               // Apply cloud shade & gentle terrain relief so road integrates into the 20km valley lighting
               col = mix(col, roadCol * mix(1.0, reliefSun, 0.35), clamp(wRoad, 0.0, 1.0));
             }
           }

           diffuseColor.rgb = clamp(col, 0.0, 1.0);`
        );
    };

    mat.customProgramCacheKey = () => 'mega_grassland_20km_v45_dirt_roads';
    window.MedievalAssets._megaGrassMatV25 = mat;
    return mat;
  }

  // ============================================================================
  // V4.5 Unified Scene-4 Living Meadow Material for ALL Scenes (Classic / Walled / Barcelona)
  // Reuses the exact same V3.6 Zelda/Genshin/Tsushima shader, palette, wind waves & cloud shadows
  // while preserving each scene's own mesh geometry height (hills, canal bed, flat plaza)!
  // ============================================================================
  function createUnifiedGrassMaterial(opts) {
    const o = Object.assign({
      canalBedFade: false,
      canalBedY: -0.18,
    }, opts || {});

    // Ensure shared uniforms exist
    getMegaGrassMaterial();

    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    mat.extensions = { derivatives: true };

    // Copy the exact fragment shader logic from getMegaGrassMaterial, but use mesh world pos/normal
    const baseMat = getMegaGrassMaterial();
    mat.onBeforeCompile = (shader) => {
      // Run baseMat's onBeforeCompile first to populate all GLSL helper functions & fragment shader!
      baseMat.onBeforeCompile(shader);
      // Override uEnableDirtRoads = 0 for non-20km scenes (they use explicit road_network_builder meshes)
      shader.uniforms.uEnableDirtRoads = { value: 0.0 };
      shader.uniforms.uCanalBedFade = { value: o.canalBedFade ? 1.0 : 0.0 };
      shader.uniforms.uCanalBedY = { value: o.canalBedY };

      // Replace vertex shader clipmap height override with direct mesh world position & normal!
      shader.vertexShader = shader.vertexShader
        .replace(
          `vec2 clipCenter = floor(uClipmapCenterXZ / 13.020833) * 13.020833;
           vec2 mgWorldXZ = position.xz + clipCenter;
           vec3 mgN = mgEvalNormal(mgWorldXZ);
           objectNormal = mgN;`,
          `vec3 mgN = normal;
           objectNormal = normal;`
        )
        .replace(
          `float mgY = mgEvalHeight(mgWorldXZ);
           transformed = vec3(mgWorldXZ.x, mgY, mgWorldXZ.y);
           vMegaWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vMegaWorldNormal = normalize(mat3(modelMatrix) * mgN);
           vMegaCamDist = length((viewMatrix * vec4(vMegaWorldPos, 1.0)).xyz);`,
          `transformed = position;
           vMegaWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vMegaWorldNormal = normalize(mat3(modelMatrix) * normal);
           vMegaCamDist = length((viewMatrix * vec4(vMegaWorldPos, 1.0)).xyz);`
        );

      // Optional smooth canal-bed tinting for Barcelona's sunken turquoise canal
      shader.fragmentShader = shader.fragmentShader
        .replace(
          'uniform float uEnableDirtRoads;',
          `uniform float uEnableDirtRoads;
           uniform float uCanalBedFade;
           uniform float uCanalBedY;`
        )
        .replace(
          'diffuseColor.rgb = clamp(col, 0.0, 1.0);',
          `if (uCanalBedFade > 0.5 && vMegaWorldPos.y < uCanalBedY + 0.35) {
             float bedT = 1.0 - smoothstep(uCanalBedY - 0.45, uCanalBedY + 0.30, vMegaWorldPos.y);
             col = mix(col, vec3(0.06, 0.24, 0.27), bedT);
           }
           diffuseColor.rgb = clamp(col, 0.0, 1.0);`
        );
    };

    mat.customProgramCacheKey = () => o.canalBedFade ? 'unified_grass_v45_canal' : 'unified_grass_v45_standard';
    return mat;
  }


  // V3.6 Ultra-Slender Tall Curved Ghibli Grass Cluster (8 razor-thin arched strands per tuft, aspect ~1:18, 24 tris/tuft!)
  // V3.6 Open-Source Zelda BOTW / Ghost of Tsushima (simondevyoutube/Quick_Grass)
  // + Painted Valley Circular-Arc Blade Model (achrefelouafi/GrassSystemThreeJS)
  // Every single grass blade is an independent 3-segment tapered ribbon instance
  // (7 verts, 5 tris/blade, 130,000 independent blades = 1 DrawCall, ZERO parallel sticks!)
  function buildSingleGrassBladeGeometry() {
    const segments = 3;
    const positions = [];
    const normals = [];
    const indices = [];

    for (let j = 0; j < segments; j++) {
      const t = j / segments;
      positions.push(-0.5, t, 0.0, 0.5, t, 0.0);
      normals.push(0.0, 0.0, 1.0, 0.0, 0.0, 1.0);
    }
    // Single sharp tapered tip vertex at t = 1.0
    positions.push(0.0, 1.0, 0.0);
    normals.push(0.0, 0.0, 1.0);

    for (let j = 0; j < segments - 1; j++) {
      const a = j * 2;
      indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
    const lastRow = (segments - 1) * 2;
    const tipIdx = segments * 2;
    indices.push(lastRow, lastRow + 1, tipIdx);

    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setIndex(indices);
    return geo;
  }

  const sharedNoiseModeUniform = { value: currentNoiseMode };

  // Shared GLSL terrain height + fast 2D Perlin noise for all toroidal 3D eco-props (grass, flowers, shrubs, rocks, trees)
  const ECO_GLSL_COMMON = `
    uniform float uWindTime;
    uniform vec2 uGrassFocusXZ;

    float ecoHash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    vec2 ecoGrad(vec2 i) {
      float a = ecoHash12(i) * 6.2831853;
      return vec2(cos(a), sin(a));
    }
    float ecoPerlin(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
      float a = dot(ecoGrad(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
      float b = dot(ecoGrad(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
      float c = dot(ecoGrad(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
      float d = dot(ecoGrad(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }
    float mgRawH(vec2 p) {
      float h1 = sin(p.x * 0.00072 + 0.4) * cos(p.y * 0.00068 - 0.3) * 34.0;
      float h2 = sin((p.x * 0.62 + p.y * 0.78) * 0.00155 + 1.2) * 16.5;
      float h3 = cos((p.x * 0.81 - p.y * 0.59) * 0.0031 - 0.7) * 7.5;
      float ridge = abs(sin((p.x * 0.45 - p.y * 0.89) * 0.00052)) * 18.0;
      return h1 + h2 + h3 + ridge;
    }
    float mgSampleHeight(vec2 p) {
      float r = length(p);
      float pad = clamp((r - 26.0) / 68.0, 0.0, 1.0);
      float sp = pad * pad * (3.0 - 2.0 * pad);
      if (sp <= 0.0001) return 0.0;
      return (mgRawH(p) - mgRawH(vec2(0.0, 0.0))) * sp;
    }
    float ecoInBuildingPad(vec2 p, float margin) {
      if (length(p - vec2(-14.0, -14.0)) < 11.5 + margin) return 1.0;
      if (length(p - vec2(16.0, 12.0)) < 12.0 + margin) return 1.0;
      if (abs(p.x) < 13.5 + margin && abs(p.y + 36.0) < 18.5 + margin) return 1.0;
      return 0.0;
    }
    // Gentle organic height undulation (0.85..1.10, NO bald holes!)
    
  float ecoEvalDirtRoadClear(vec2 p) {
    if (abs(p.x) > 1650.0 || abs(p.y) > 1650.0) return 1.0;
    float minNorm = 99.0;
    float plazaR = length(p - vec2(1.5, -5.5));
    float plazaNorm = max(0.0, (plazaR - 8.2 + 3.5) / 3.5);
    if (p.y >= -14.0 && p.y <= 1500.0) {
      float t = clamp((p.y + 6.0) / 1480.0, 0.0, 1.0);
      float xc = 1.5 - t * 240.0 + sin(p.y * 0.011) * 18.0 + sin(p.y * 0.029 + 0.7) * 5.2;
      float hw = 3.25 + (1.0 - min(1.0, max(0.0, p.y) / 120.0)) * 0.9;
      minNorm = min(minNorm, abs(p.x - xc) / hw);
    }
    if (p.y <= 4.0 && p.y >= -1500.0) {
      float u = max(0.0, -p.y - 6.0);
      float t = min(1.0, u / 1480.0);
      float kCat = (p.y + 36.0) / 22.0;
      float xc = 1.5 + sin(u * 0.010 + 0.4) * 20.0 + sin(u * 0.027 - 0.5) * 4.8 + t * 180.0 + exp(-kCat * kCat) * 16.5;
      float hw = 3.1 + (1.0 - min(1.0, u / 120.0)) * 0.8;
      minNorm = min(minNorm, abs(p.x - xc) / hw);
    }
    if (p.x >= -8.0 && p.x <= 1500.0) {
      float u = max(0.0, p.x - 1.5);
      float t = min(1.0, u / 1480.0);
      float kH2 = (p.x - 16.0) / 18.0;
      float zc = -5.5 + sin(u * 0.012 - 0.3) * 19.0 + sin(u * 0.031 + 1.1) * 4.5 + t * 150.0 - exp(-kH2 * kH2) * 7.5;
      float hw = 3.05 + (1.0 - min(1.0, u / 120.0)) * 0.75;
      minNorm = min(minNorm, abs(p.y - zc) / hw);
    }
    if (p.x <= 10.0 && p.x >= -1500.0) {
      float u = max(0.0, 1.5 - p.x);
      float t = min(1.0, u / 1480.0);
      float kH1 = (p.x + 14.0) / 18.0;
      float zc = -5.5 + sin(u * 0.0115 + 1.2) * 21.0 + sin(u * 0.028 - 0.9) * 4.6 - t * 140.0 + exp(-kH1 * kH1) * 9.0;
      float hw = 3.05 + (1.0 - min(1.0, u / 120.0)) * 0.75;
      minNorm = min(minNorm, abs(p.y - zc) / hw);
    }
    {
      vec2 a = vec2(1.5, -5.5), b = vec2(0.0, -24.5);
      vec2 ab = b - a;
      float tt = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
      minNorm = min(minNorm, length(p - (a + ab * tt)) / 3.4);
    }
    float rdNorm = min(minNorm, plazaNorm);
    // 0 on packed dirt core (<0.88), smooth 3D grass verge rise from 0.88 -> 1.55
    return smoothstep(1.08, 1.68, rdNorm);
  }

  float ecoMeadowHeightUndulation(vec2 wp) {
      float n1 = ecoPerlin(wp * 0.06 + vec2(3.7, 8.2));
      float n2 = ecoPerlin(wp * 0.16 + vec2(21.4, -9.1));
      return clamp(0.96 + n1 * 0.14 + n2 * 0.08, 0.80, 1.14);
    }
  `;

  // V3.6 Zelda BOTW / Ghost of Tsushima / Painted Valley Per-Blade Instanced Material
  // Features: Circular-Arc Curl + Per-Blade 360° Yaw + True Axis-Rotation Wind Waves
  //         + GDC View-Space Thickening + Rounded Blade Normals blended with Sky UP
  //         + Base AO + Sunlit Backlight Translucency + 80m->152m Seamless Zelda Melt
  function create3DGrassLODMaterial(cfg) {
    const mat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = sharedWindUniform;
      shader.uniforms.uGrassFocusXZ = sharedFocusUniform;
      shader.uniforms.uNoiseMode = sharedNoiseModeUniform;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           attribute vec2  iPos;
           attribute float iYaw;
           attribute vec4  iMeta; // x=heightMul, y=widthMul, z=curlMul, w=colorVar
           uniform float uNoiseMode;
           varying vec3  vBladeWorldPos;
           varying float vBladeH;
           varying float vSide;
           varying float vColorVar;
           varying float vWindCrest;
           varying float vMeltFactor;
           varying vec3  vRoundedNormalWorld;
           ${ECO_GLSL_COMMON}

           mat3 mgRotateAxis(vec3 axis, float angle) {
             axis = normalize(axis);
             float s = sin(angle);
             float c = cos(angle);
             float oc = 1.0 - c;
             return mat3(
               oc * axis.x * axis.x + c,           oc * axis.x * axis.y - axis.z * s,  oc * axis.z * axis.x + axis.y * s,
               oc * axis.x * axis.y + axis.z * s,  oc * axis.y * axis.y + c,           oc * axis.y * axis.z - axis.x * s,
               oc * axis.z * axis.x - axis.y * s,  oc * axis.y * axis.z + axis.x * s,  oc * axis.z * axis.z + c
             );
           }`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float t = position.y;      // 0.0 (root) .. 1.0 (tip)
           float side = position.x;   // -0.5 .. +0.5 (0 at tip)
           vBladeH = t;
           vSide = side;
           vColorVar = iMeta.w;

           const float G_SPAN = ${cfg.span.toFixed(1)};
           const float G_HALF = ${(cfg.span * 0.5).toFixed(1)};
           vec2 focusXZ = uGrassFocusXZ;
           vec2 relXZ = mod(iPos - focusXZ + G_HALF, G_SPAN) - G_HALF;
           vec2 wrapXZ = focusXZ + relXZ;
           float groundY = mgSampleHeight(wrapXZ);

           // Organic distance fade & thinning strictly starting at 80m -> 152m (100% dense inside 80m, zero building bald moat)
           float instHash = ecoHash12(iPos * 7.13 + vec2(13.7, 29.1));
           float orgJitter = ecoPerlin(wrapXZ * 0.045 + vec2(9.1, 4.7)) * 9.0 + (instHash - 0.5) * 7.0;
           float edgeFade = 1.0 - smoothstep(${(cfg.span * 0.37).toFixed(1)}, ${(cfg.span * 0.49).toFixed(1)}, length(relXZ) + orgJitter * 0.6);

           float distToCam = length((viewMatrix * vec4(wrapXZ.x, groundY, wrapXZ.y, 1.0)).xyz);
           float camSink = 1.0 - smoothstep(80.0, 152.0, distToCam + orgJitter);
           float thinT = smoothstep(80.0, 144.0, distToCam);
           float thinKeep = step(instHash, mix(1.0, 0.20, thinT));

           float roadClear = ecoEvalDirtRoadClear(wrapXZ);
           float melt = edgeFade * camSink * thinKeep * roadClear;
           vMeltFactor = melt;

           // Organic meadow height undulation + per-blade length & curved easeOut width taper
           float heightWave = ecoMeadowHeightUndulation(wrapXZ);
           float h = 0.72 * iMeta.x * heightWave * melt;
           // EaseOut curved leaf silhouette (plump organic base tapering gracefully to sharp tip)
           float baseW = 0.118 * iMeta.y * step(0.015, melt) * (0.85 + 0.15 * melt);
           float w = baseW * pow(max(0.0, 1.0 - t), 0.62) * (1.0 - 0.12 * t);

           // Exact Circular-Arc Curl (achrefelouafi/GrassSystemThreeJS & Painted Valley model)
           float A = 0.78 * iMeta.z;
           float yA = h * sin(A * t) / max(A, 0.001);
           float zA = h * (1.0 - cos(A * t)) / max(A, 0.001);
           float Tc = cos(A * t);
           float Ts = sin(A * t);

           vec3 pLocal = vec3(side * w, yA, zA);
           // Rounded cross-section normal (Ghost of Tsushima GDC trick: twist left/right edges +-0.28pi)
           float twistAng = side * 1.45;
           float cTw = cos(twistAng), sTw = sin(twistAng);
           vec3 nArc = vec3(0.0, -Ts, Tc);
           vec3 nLocal = vec3(nArc.z * sTw, nArc.y, nArc.z * cTw);

           // Independent 360° per-blade yaw (ZERO parallel sticks!)
           float cy = cos(iYaw), sy = sin(iYaw);
           vec3 pYaw = vec3(pLocal.x * cy + pLocal.z * sy, pLocal.y, -pLocal.x * sy + pLocal.z * cy);
           vec3 nYaw = vec3(nLocal.x * cy + nLocal.z * sy, nLocal.y, -nLocal.x * sy + nLocal.z * cy);
           vec3 faceNYaw = vec3(sy, 0.0, cy);

           // Coherent 2D Perlin wind gusts + subtle per-blade flutter using TRUE axis rotation (no rubber shearing!)
           vec2 windDir = normalize(vec2(0.82, 0.57));
           float wN1 = ecoPerlin(wrapXZ * 0.042 - windDir * uWindTime * 0.58);
           float wN2 = ecoPerlin(wrapXZ * 0.135 - windDir * uWindTime * 1.18 + vec2(11.3, 5.7));
           float gust = clamp(0.42 + wN1 * 0.58 + wN2 * 0.28, 0.0, 1.30);
           float flutter = sin(uWindTime * 3.8 + instHash * 6.28318) * 0.065;
           vWindCrest = clamp(gust * 0.78, 0.0, 1.0);

           // Rotate blade around perpendicular wind axis so blades bow & recover naturally keeping exact length!
           vec3 windAxis = vec3(-windDir.y, 0.0, windDir.x);
           float windAngle = (0.12 + gust * 0.56 + flutter) * (0.28 + 0.72 * t) * melt;
           mat3 windRot = mgRotateAxis(windAxis, windAngle);

           vec3 pBent = windRot * pYaw;
           vec3 nBent = normalize(windRot * nYaw);

           // Zelda BOTW / Ghost of Tsushima sky-normal blend: 72% terrain UP + 28% curved blade normal
           // Locks seamlessly to terrain lighting at distance while keeping lush 3D ribbon shading up close
           float bladeNormRatio = 0.30 * smoothstep(0.08, 0.70, melt);
           vRoundedNormalWorld = normalize(mix(vec3(0.0, 1.0, 0.0), nBent, bladeNormRatio));

           vec3 mgBladeWorld = vec3(wrapXZ.x + pBent.x, groundY - 0.025 + pBent.y, wrapXZ.y + pBent.z);
           vBladeWorldPos = mgBladeWorld;
           transformed = mgBladeWorld;`
        )
        .replace(
          '#include <project_vertex>',
          `vec4 mvPosition = viewMatrix * vec4(transformed, 1.0);
           // GDC Ghost of Tsushima (simondevyoutube/Quick_Grass) View-Space Edge Thickening:
           // Prevents edge-on blades from collapsing into thin flickering 1px wire lines!
           vec3 viewDirXZ = normalize(vec3(cameraPosition.x - wrapXZ.x, 0.0, cameraPosition.z - wrapXZ.y) + vec3(1e-4, 0.0, 0.0));
           vec3 faceNxz = normalize(vec3(faceNYaw.x, 0.0, faceNYaw.z) + vec3(1e-4, 0.0, 0.0));
           float viewDotN = abs(dot(faceNxz, viewDirXZ));
           float viewThicken = pow(1.0 - viewDotN, 3.0) * smoothstep(0.0, 0.22, 1.0 - viewDotN) * (1.0 - t);
           mvPosition.x += viewThicken * side * baseW * 0.55 * melt;
           gl_Position = projectionMatrix * mvPosition;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uNoiseMode;
           varying vec3  vBladeWorldPos;
           varying float vBladeH;
           varying float vSide;
           varying float vColorVar;
           varying float vWindCrest;
           varying float vMeltFactor;
           varying vec3  vRoundedNormalWorld;
           const mat2 MG_ROT = mat2(0.6184, -0.7859, 0.7859, 0.6184);
           float mgHash12(vec2 p) {
             vec3 p3 = fract(vec3(p.xyx) * 0.1031);
             p3 += dot(p3, p3.yzx + 33.33);
             return fract((p3.x + p3.y) * p3.z);
           }
           vec2 mgPerlinGrad(vec2 i) {
             float a = mgHash12(i) * 6.2831853;
             return vec2(cos(a), sin(a));
           }
           float mgPerlin(vec2 p) {
             vec2 i = floor(p);
             vec2 f = fract(p);
             vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
             float a = dot(mgPerlinGrad(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
             float b = dot(mgPerlinGrad(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
             float c = dot(mgPerlinGrad(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
             float d = dot(mgPerlinGrad(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
             return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
           }
           vec3 mgVillagePalGrass(float t) {
             vec3 vShadow = vec3(0.0460, 0.2050, 0.0840);
             vec3 vDeep   = vec3(0.0820, 0.3050, 0.0680);
             vec3 vMid    = vec3(0.1820, 0.4620, 0.0780);
             vec3 vWarm   = vec3(0.3780, 0.6480, 0.1240);
             float k = clamp(t, 0.0, 1.0);
             if (k < 0.36) return mix(vShadow, vDeep, k / 0.36);
             if (k < 0.62) return mix(vDeep, vMid, (k - 0.36) / 0.26);
             return mix(vMid, vWarm, (k - 0.62) / 0.38);
           }`
        )
        .replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>
           normal = normalize((viewMatrix * vec4(vRoundedNormalWorld, 0.0)).xyz);`
        )
        .replace(
          '#include <color_fragment>',
          `vec2 wp = vBladeWorldPos.xz;
           vec3 rootCol;
           vec3 tipCol;
           float meltVis = smoothstep(0.06, 0.72, vMeltFactor);
           float perBladeTone = mix(0.84, 1.16, vColorVar);
           // Quick_Grass center midrib subtle brightness
           float midrib = mix(0.90, 1.05, 1.0 - clamp(abs(vSide * 2.0), 0.0, 1.0));
           // Base Ambient Occlusion (GrassSystemThreeJS & Quick_Grass)
           float baseAO = mix(0.62, 1.0, smoothstep(0.0, 0.40, vBladeH));

           if (uNoiseMode > 4.5) {
             float nS = mgPerlin(wp / 16.0 + vec2(17.3, 9.4)) * 0.60 + mgPerlin((MG_ROT * wp) / 7.6 + vec2(49.0, 28.5)) * 0.40;
             float nL = mgPerlin(wp / 470.0 + vec2(156.8, 136.5));
             float t = clamp(0.5 + nS * 0.46 + nL * 0.32, 0.0, 1.0);
             vec3 gCol = mgVillagePalGrass(t);
             vec3 deepRoot = gCol * vec3(0.62, 0.78, 0.66);
             rootCol = mix(gCol, deepRoot, meltVis);
             float sheen = smoothstep(0.32, 0.92, vWindCrest);
             vec3 sunlitTip = (mgVillagePalGrass(min(1.0, t + 0.16)) * vec3(1.00, 1.15, 0.78)
                             + vec3(0.018, 0.044, 0.004) + vec3(0.055, 0.095, 0.008) * sheen) * perBladeTone;
             tipCol = mix(gCol, sunlitTip, meltVis);
           } else {
             float tone = clamp(0.5 + mgPerlin(wp / 240.0 + vec2(3.1, 7.4)) * 0.45 + mgPerlin(wp / 24.0 + vec2(93.1, 51.4)) * 0.30, 0.0, 1.0);
             rootCol = mix(vec3(0.115, 0.248, 0.042), vec3(0.320, 0.495, 0.095), tone);
             tipCol  = mix(rootCol, (rootCol * vec3(1.22, 1.24, 0.98) + vec3(0.022, 0.040, 0.006)) * perBladeTone, meltVis);
           }
           vec3 bladeCol = mix(rootCol, tipCol, smoothstep(0.04, 0.92, vBladeH));
           bladeCol *= mix(1.0, baseAO * midrib, meltVis);

           // Sunlit subsurface backlight translucency (GrassSystemThreeJS & Quick_Grass)
           vec3 viewDirW = normalize(cameraPosition - vBladeWorldPos);
           vec3 sunDirW  = normalize(vec3(0.58, 0.68, 0.45));
           float backGlow = pow(clamp(dot(-viewDirW, sunDirW), 0.0, 1.0), 2.4) * vBladeH * meltVis;
           bladeCol += tipCol * backGlow * 0.28;

           diffuseColor.rgb = clamp(bladeCol, 0.0, 1.0);`
        );
    };

    mat.customProgramCacheKey = () => 'mega_grass_3d_quickgrass_arc_v36';
    return mat;
  }

  function createInstanced3DGrassField() {
    const cfg = { span: 116.0, count: 130000, seed: 20261229 };
    const geo = buildSingleGrassBladeGeometry();
    const rng = mulberry32(cfg.seed);

    const gridN = Math.ceil(Math.sqrt(cfg.count));
    const cell = cfg.span / gridN;
    const iPos  = new Float32Array(cfg.count * 2);
    const iYaw  = new Float32Array(cfg.count);
    const iMeta = new Float32Array(cfg.count * 4);

    let idx = 0;
    for (let gy = 0; gy < gridN && idx < cfg.count; gy++) {
      for (let gx = 0; gx < gridN && idx < cfg.count; gx++) {
        iPos[idx * 2]     = -cfg.span * 0.5 + (gx + rng()) * cell;
        iPos[idx * 2 + 1] = -cfg.span * 0.5 + (gy + rng()) * cell;
        iYaw[idx]         = rng() * Math.PI * 2.0;
        // x=heightMul (0.72..1.30), y=widthMul (0.80..1.25), z=curlMul (0.55..1.40), w=colorVar (0..1)
        iMeta[idx * 4 + 0] = 0.72 + rng() * 0.58;
        iMeta[idx * 4 + 1] = 0.80 + rng() * 0.45;
        iMeta[idx * 4 + 2] = 0.55 + rng() * 0.85;
        iMeta[idx * 4 + 3] = rng();
        idx++;
      }
    }

    geo.setAttribute('iPos',  new THREE.InstancedBufferAttribute(iPos, 2));
    geo.setAttribute('iYaw',  new THREE.InstancedBufferAttribute(iYaw, 1));
    geo.setAttribute('iMeta', new THREE.InstancedBufferAttribute(iMeta, 4));
    geo.instanceCount = idx;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 25000);

    const mat = create3DGrassLODMaterial(cfg);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'Eco_InstancedGrass3D_QuickGrassArc';
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.visible = (currentNoiseMode === 3 || currentNoiseMode === 5);
    mesh.userData.isDynamic = true;
    active3DGrassMeshes.add(mesh);
    return mesh;
  }

  // Helper: Merge simple colored BufferGeometries with uv.y wind weight
  function mergeEcoGeo(parts) {
    let total = 0;
    const list = [];
    for (let k = 0; k < parts.length; k++) {
      let g = parts[k].geo;
      if (g.index) g = g.toNonIndexed();
      g.computeVertexNormals();
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      list.push({ pos, norm, col: parts[k].color, wind: parts[k].wind || 0, count: pos.count });
      total += pos.count;
    }
    const posArr = new Float32Array(total * 3);
    const normArr = new Float32Array(total * 3);
    const colArr = new Float32Array(total * 3);
    const uvArr = new Float32Array(total * 2);
    let off = 0;
    for (let k = 0; k < list.length; k++) {
      const e = list[k];
      for (let i = 0; i < e.count; i++) {
        const idx = (off + i) * 3;
        const ui = (off + i) * 2;
        posArr[idx] = e.pos.getX(i);
        posArr[idx + 1] = e.pos.getY(i);
        posArr[idx + 2] = e.pos.getZ(i);
        normArr[idx] = e.norm.getX(i);
        normArr[idx + 1] = e.norm.getY(i);
        normArr[idx + 2] = e.norm.getZ(i);
        colArr[idx] = e.col.r;
        colArr[idx + 1] = e.col.g;
        colArr[idx + 2] = e.col.b;
        uvArr[ui] = e.wind;
        uvArr[ui + 1] = Math.max(0, e.pos.getY(i));
      }
      off += e.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
    out.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    out.computeBoundingSphere();
    return out;
  }

  // Generic Toroidal GPU-Instanced Eco Material (V3.7: synchronized wind + Painterly & Stylized @casmo/tree.js support)
  function createToroidalEcoMaterial(cfg) {
    const matOpts = {
      color: cfg.baseColor != null ? cfg.baseColor : 0xffffff,
      vertexColors: true,
      side: cfg.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    };
    if (cfg.map && !cfg.painterlySprayMap) matOpts.map = cfg.map;
    if (cfg.alphaTest && !cfg.painterlySprayMap) matOpts.alphaTest = cfg.alphaTest;
    const mat = new THREE.MeshLambertMaterial(matOpts);
    const useHeightW = !!(cfg.useHeightWind || cfg.map || cfg.painterlySprayMap);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = sharedWindUniform;
      shader.uniforms.uGrassFocusXZ = sharedFocusUniform;
      if (cfg.painterlySprayMap) {
        shader.uniforms.uSprayMap = { value: cfg.painterlySprayMap };
        shader.uniforms.uSunDir = { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() };
      }
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           ${ECO_GLSL_COMMON}
           ${cfg.painterlySprayMap ? `
           attribute vec3 aMass;
           attribute vec4 aPaint;
           varying vec2 vLeafUv;
           varying vec3 vCardNormalObj;
           varying vec3 vMassNormalObj;
           varying vec3 vBentWorldNormal;
           varying vec4 vPaint;` : ''}`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           ${cfg.painterlySprayMap ? `
           vLeafUv = uv;
           vCardNormalObj = normalize( normal );
           vMassNormalObj = length( aMass ) > 0.001 ? normalize( aMass ) : normalize( normal );
           vec3 pBentObj = normalize( mix( vCardNormalObj, vMassNormalObj, 0.85 ) );
           #ifdef USE_INSTANCING
             vBentWorldNormal = normalize( mat3( instanceMatrix ) * pBentObj );
           #else
             vBentWorldNormal = normalize( mat3( modelMatrix ) * pBentObj );
           #endif
           vPaint = aPaint;` : ''}
           #ifdef USE_INSTANCING
             vec2 baseXZ = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
           #else
             vec2 baseXZ = vec2(0.0, 0.0);
           #endif
           const float E_SPAN = ${cfg.span.toFixed(1)};
           const float E_HALF = ${(cfg.span * 0.5).toFixed(1)};
           vec2 focusXZ = uGrassFocusXZ;
           vec2 relXZ = mod(baseXZ - focusXZ + E_HALF, E_SPAN) - E_HALF;
           vec2 wrapXZ = focusXZ + relXZ;
           float groundY = mgSampleHeight(wrapXZ);

           float inBldg = ${cfg.ignoreBuildingPad ? '0.0' : `ecoInBuildingPad(wrapXZ, ${cfg.bldgMargin.toFixed(1)})`};
           float clusterMask = ${cfg.clusterGLSL};
           float edgeFade = 1.0 - smoothstep(${(cfg.span * 0.32).toFixed(1)}, ${(cfg.span * 0.48).toFixed(1)}, length(relXZ));
           float distToCam = length((viewMatrix * vec4(wrapXZ.x, groundY, wrapXZ.y, 1.0)).xyz);
           float camFade = 1.0 - smoothstep(${cfg.fadeStart.toFixed(1)}, ${cfg.fadeEnd.toFixed(1)}, distToCam);
           float finalScale = edgeFade * camFade * (1.0 - inBldg) * clusterMask;

           transformed *= finalScale;
           ${cfg.windStrength > 0 ? `
             float wMask = ${useHeightW ? `clamp((position.y - 0.15) * ${cfg.windHeightScale.toFixed(2)}, 0.0, 1.0)` : `uv.x * clamp(uv.y * ${cfg.windHeightScale.toFixed(2)}, 0.0, 1.0)`} * finalScale;
             float wPhase = wrapXZ.x * 0.12 + wrapXZ.y * 0.09 + uWindTime * ${cfg.windSpeed.toFixed(2)};
             transformed.x += sin(wPhase) * ${cfg.windStrength.toFixed(3)} * wMask;
             transformed.z += cos(wPhase * 0.82) * ${(cfg.windStrength * 0.72).toFixed(3)} * wMask;
           ` : ''}
           vec3 ecoWorldCenter = vec3(wrapXZ.x, groundY - ${cfg.sinkY.toFixed(2)}, wrapXZ.y);`
        )
        .replace(
          '#include <project_vertex>',
          `vec4 mvPosition = vec4( transformed, 1.0 );
           #ifdef USE_INSTANCING
             mat3 instRotScale = mat3(instanceMatrix);
             vec3 worldPos = instRotScale * transformed + ecoWorldCenter;
             mvPosition = viewMatrix * vec4(worldPos, 1.0);
           #else
             mvPosition = modelViewMatrix * mvPosition;
           #endif
           gl_Position = projectionMatrix * mvPosition;`
        );

      if (cfg.painterlySprayMap) {
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
             uniform sampler2D uSprayMap;
             uniform vec3 uSunDir;
             varying vec2 vLeafUv;
             varying vec3 vCardNormalObj;
             varying vec3 vMassNormalObj;
             varying vec3 vBentWorldNormal;
             varying vec4 vPaint;
             vec3 casmoInstPaintGradient( vec3 base, float lit, float shade, float massRand, float gap ) {
               float lum = dot( base, vec3( 0.2126, 0.7152, 0.0722 ) );
               float pale = smoothstep( 0.2, 0.6, lum );
               vec3 deepMul = mix( vec3( 0.22, 0.32, 0.45 ), vec3( 0.42, 0.42, 0.46 ), pale );
               vec3 deep = mix( base * deepMul, vec3( 0.0033, 0.0176, 0.0203 ), mix( 0.35, 0.15, pale ) );
               vec3 mid = base * 1.12;
               vec3 sunlit = base * 1.25 + vec3( 0.15, 0.13, 0.0 );
               vec3 cream = vec3( 1.0, 0.97, 0.8 ) * max( dot( sunlit, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.5 );
               vec3 tip = mix( sunlit, cream, pale * 0.45 );
               float t = clamp( shade + lit, 0.0, 1.0 );
               vec3 ramp = mix( mix( deep, mid, smoothstep( 0.0, 0.55, t ) ), tip, smoothstep( 0.5, 1.0, t ) );
               vec3 massTint = mix( vec3( 1.05, 1.0, 0.92 ), vec3( 0.95, 1.0, 1.06 ), massRand );
               return ramp * massTint * ( 1.0 + ( massRand - 0.5 ) * 0.12 ) * gap;
             }`
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
             vec4 cSp = texture2D( uSprayMap, vLeafUv );
             if ( cSp.a < 0.45 ) discard;
             vec3 cBent = normalize( mix( vCardNormalObj, vMassNormalObj, 0.85 ) );
             float cUp = cBent.y * 0.5 + 0.5;
             float cShade = -0.06 + vPaint.x * 0.20 + cUp * 0.34 + ( vPaint.z - 0.5 ) * 0.25 - vPaint.y * 0.60 + ( cSp.r - 0.5 ) * ( 0.90 * 0.60 );
             float cGap = mix( 1.0, 0.60, ( 1.0 - cSp.a ) * 0.60 );
             float cSoft = smoothstep( 0.0, 1.0, ( dot( normalize( vBentWorldNormal ), uSunDir ) + 0.5 ) / 1.5 );
             diffuseColor.rgb = casmoInstPaintGradient( diffuseColor.rgb, cSoft * 0.35, cShade, vPaint.w, cGap );`
          );
      } else if (cfg.stylizedToon) {
        shader.fragmentShader = shader.fragmentShader.replace(
          'void RE_Direct_Lambert( const in IncidentLight directLight, const in GeometricContext geometry, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {',
          `void RE_Direct_Lambert( const in IncidentLight directLight, const in GeometricContext geometry, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
             float toonDotNL = dot( geometry.normal, directLight.direction );
             float toonBand = mix( 0.5, 1.0, smoothstep( 0.0, 0.2, toonDotNL ) );
             reflectedLight.directDiffuse += directLight.color * toonBand * BRDF_Lambert( material.diffuseColor );
             return;`
        );
      }
    };
    mat.customProgramCacheKey = () => 'eco_toroidal_v37_' + cfg.key;
    return mat;
  }

  // 1) V3.6 Ghibli Dense White Meadow Daisies (floating right at grass canopy height + 抽稀 LOD!)
  function createInstanced3DWildflowers() {
    const parts = [];
    const stemCol = new THREE.Color(0x52a23c).convertSRGBToLinear();
    const petalCol = new THREE.Color(0xffffff);
    const centerCol = new THREE.Color(0xffd23a).convertSRGBToLinear();

    // 3 crisp white daisies per cluster sitting right at uniform grass canopy height (~0.46 - 0.54m)
    const offsets = [
      { x:  0.00, z:  0.00, h: 0.76, r: 0.110, leanX:  0.03, leanZ:  0.02 },
      { x:  0.22, z:  0.14, h: 0.70, r: 0.098, leanX: -0.03, leanZ:  0.03 },
      { x: -0.18, z:  0.16, h: 0.73, r: 0.104, leanX:  0.02, leanZ: -0.03 },
    ];
    for (const o of offsets) {
      // Ultra-slender stem blended into dense grass
      const stem = new THREE.CylinderGeometry(0.007, 0.011, o.h, 3, 1, true);
      stem.translate(o.x, o.h * 0.5, o.z);
      parts.push({ geo: stem, color: stemCol, wind: 0.85 });

      const bloom = new THREE.CircleGeometry(o.r, 5);
      bloom.rotateX(-Math.PI * 0.5 + o.leanZ * 2.2);
      bloom.rotateZ(-o.leanX * 2.2);
      bloom.translate(o.x + o.leanX, o.h + 0.015, o.z + o.leanZ);
      parts.push({ geo: bloom, color: petalCol, wind: 1.0 });

      const bud = new THREE.CircleGeometry(o.r * 0.36, 5);
      bud.rotateX(-Math.PI * 0.5);
      bud.translate(o.x + o.leanX, o.h + 0.024, o.z + o.leanZ);
      parts.push({ geo: bud, color: centerCol, wind: 1.0 });
    }

    const geo = mergeEcoGeo(parts);
    const mat = createToroidalEcoMaterial({
      key: 'wildflowers_ghibli_v34',
      span: 108.0,
      bldgMargin: 0.0,
      ignoreBuildingPad: true,
      // 60% lower density (3,600 over 108m^2 = 0.31 clusters/m^2 vs V3.6's 0.89), fades ONLY after 80m!
      clusterGLSL: 'smoothstep(0.32, 0.62, ecoPerlin(wrapXZ * 0.045 + vec2(3.7, 8.2)) * 0.58 + ecoPerlin(wrapXZ * 0.13 + vec2(14.2, -5.8)) * 0.42 + 0.52)',
      fadeStart: 80.0,
      fadeEnd: 132.0,
      windStrength: 0.135,
      windSpeed: 2.05,
      windHeightScale: 2.1,
      sinkY: 0.01,
      doubleSide: true,
    });

    const COUNT = 3600;
    const inst = new THREE.InstancedMesh(geo, mat, COUNT);
    inst.name = 'Eco_InstancedWildflowers3D';
    inst.frustumCulled = false;
    inst.castShadow = false;
    inst.receiveShadow = false;

    const rng = mulberry32(20261231);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const gridN = Math.ceil(Math.sqrt(COUNT));
    const cell = 108.0 / gridN;
    // 86% crisp creamy white Ghibli daisies, 10% soft buttercup yellow, 4% pale sky-white
    const flowerHexes = [
      0xffffff, 0xffffff, 0xfffef6, 0xfffdf2, 0xffffff,
      0xffffff, 0xfffef5, 0xfffcf2, 0xffffff, 0xfffdf4,
      0xfff2a6, 0xeef7ff
    ];
    let idx = 0;
    for (let gy = 0; gy < gridN && idx < COUNT; gy++) {
      for (let gx = 0; gx < gridN && idx < COUNT; gx++) {
        dummy.position.set(
          -54.0 + (gx + 0.08 + rng() * 0.84) * cell,
          0,
          -54.0 + (gy + 0.08 + rng() * 0.84) * cell
        );
        dummy.rotation.set(0, rng() * Math.PI * 2, 0);
        const s = 0.85 + rng() * 0.35;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        col.setHex(flowerHexes[Math.floor(rng() * flowerHexes.length)]).convertSRGBToLinear();
        inst.setColorAt(idx, col);
        idx++;
      }
    }
    inst.count = idx;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.userData.isDynamic = true;
    return inst;
  }

  // 2) V3.6 Painterly Alpha-Cutout Shrubs (using @casmo/tree.js spray-broad.png cards, 1 DC!)
  function createInstanced3DShrubs() {
    const pos = [], nor = [], uv = [], col = [], idx = [];
    const rngG = mulberry32(8801);
    const colDeep = [0.022, 0.092, 0.032];
    const colMid  = [0.072, 0.265, 0.044];
    const colSun  = [0.255, 0.535, 0.068];
    const cardCount = 12;
    const golden = 2.3999632;
    let vCount = 0;
    const centerRef = new THREE.Vector3(0, 0.42, 0);

    for (let c = 0; c < cardCount; c++) {
      const phi = Math.acos(1 - 1.35 * ((c + 0.5) / cardCount));
      const theta = c * golden + (rngG() - 0.5) * 0.5;
      const rad = 0.32 + rngG() * 0.30;
      const cx = Math.sin(phi) * Math.cos(theta) * rad * 1.25;
      const cy = 0.34 + Math.cos(phi) * rad * 0.68;
      const cz = Math.sin(phi) * Math.sin(theta) * rad * 1.25;
      const sz = 0.85 + rngG() * 0.42;
      const hw = sz * 0.5;
      const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        (phi - Math.PI * 0.45) * 0.6 + (rngG() - 0.5) * 0.5,
        theta + (rngG() - 0.5) * 1.0,
        (rngG() - 0.5) * 1.2,
        'YXZ'
      ));
      const lpts = [
        new THREE.Vector3(-hw, -hw, 0.04),
        new THREE.Vector3( hw, -hw, 0.04),
        new THREE.Vector3( hw,  hw, -0.03),
        new THREE.Vector3(-hw,  hw, -0.03),
      ];
      const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
      const baseV = vCount;
      for (let i = 0; i < 4; i++) {
        const wp = lpts[i].clone().applyQuaternion(quat).add(new THREE.Vector3(cx, cy, cz));
        const outN = wp.clone().sub(centerRef);
        outN.y += 0.42;
        outN.normalize();
        const t = Math.max(0, Math.min(1, 0.42 + (wp.y - 0.35) * 0.72 + outN.x * 0.18 + (uvs[i][1] - 0.5) * 0.12));
        let r, g, b;
        if (t < 0.5) {
          const k = t * 2.0;
          r = colDeep[0] + (colMid[0] - colDeep[0]) * k;
          g = colDeep[1] + (colMid[1] - colDeep[1]) * k;
          b = colDeep[2] + (colMid[2] - colDeep[2]) * k;
        } else {
          const k = (t - 0.5) * 2.0;
          r = colMid[0] + (colSun[0] - colMid[0]) * k;
          g = colMid[1] + (colSun[1] - colMid[1]) * k;
          b = colMid[2] + (colSun[2] - colMid[2]) * k;
        }
        pos.push(wp.x, wp.y, wp.z);
        nor.push(outN.x, outN.y, outN.z);
        uv.push(uvs[i][0], uvs[i][1]);
        col.push(r, g, b);
        vCount++;
      }
      idx.push(baseV, baseV + 1, baseV + 2, baseV, baseV + 2, baseV + 3);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();

    const sprayMap = window.getTreeJsTexture ? window.getTreeJsTexture('spray-broad', false) : null;
    const mat = createToroidalEcoMaterial({
      key: 'shrubs_painterly_v31',
      span: 240.0,
      bldgMargin: 3.5,
      clusterGLSL: 'step(0.55, ecoPerlin(wrapXZ * 0.022 + vec2(31.2, -17.4)) * 0.65 + ecoPerlin(wrapXZ * 0.065 + vec2(5.9, 12.1)) * 0.35 + 0.5)',
      fadeStart: 135.0,
      fadeEnd: 205.0,
      windStrength: 0.075,
      windSpeed: 1.6,
      windHeightScale: 1.0,
      sinkY: 0.08,
      doubleSide: true,
      map: sprayMap,
      alphaTest: 0.44,
    });

    const COUNT = 380;
    const inst = new THREE.InstancedMesh(geo, mat, COUNT);
    inst.name = 'Eco_InstancedShrubs3D';
    inst.frustumCulled = false;
    inst.castShadow = false;
    inst.receiveShadow = false;

    const rng = mulberry32(20261233);
    const dummy = new THREE.Object3D();
    const cTmp = new THREE.Color();
    for (let i = 0; i < COUNT; i++) {
      dummy.position.set((rng() - 0.5) * 240.0, 0, (rng() - 0.5) * 240.0);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const sx = 0.80 + rng() * 0.95;
      const sy = 0.72 + rng() * 0.85;
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      const v = 0.92 + rng() * 0.18;
      cTmp.setRGB(v, v * (0.98 + rng() * 0.05), v * 0.96);
      inst.setColorAt(i, cTmp);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.userData.isDynamic = true;
    return inst;
  }

  // 3) 3D Natural Limestone Boulders & Rock Clusters (1 DC)
  function createInstanced3DRocks() {
    const parts = [];
    const rockMain = new THREE.Color(0xb4b1a6).convertSRGBToLinear();
    const rockSub  = new THREE.Color(0x9a988e).convertSRGBToLinear();
    const rockMoss = new THREE.Color(0x7c8a68).convertSRGBToLinear();

    const specs = [
      { x: 0.0, y: 0.36, z: 0.0, sx: 0.95, sy: 0.62, sz: 0.78, col: rockMain, rx: 0.2, ry: 0.5 },
      { x: 0.68, y: 0.20, z: 0.32, sx: 0.48, sy: 0.36, sz: 0.42, col: rockSub, rx: -0.3, ry: 1.8 },
      { x: -0.55, y: 0.16, z: -0.28, sx: 0.42, sy: 0.28, sz: 0.38, col: rockMoss, rx: 0.15, ry: 2.7 },
    ];
    for (const sp of specs) {
      const g = new THREE.DodecahedronGeometry(1.0, 0);
      const pAttr = g.attributes.position;
      for (let i = 0; i < pAttr.count; i++) {
        const vx = pAttr.getX(i), vy = pAttr.getY(i), vz = pAttr.getZ(i);
        const flat = vy < -0.25 ? 0.55 : 1.0;
        const j = 0.90 + Math.abs(Math.sin(vx * 4.3 + vz * 3.1)) * 0.20;
        pAttr.setXYZ(i, vx * sp.sx * j, vy * sp.sy * flat * j, vz * sp.sz * j);
      }
      g.rotateX(sp.rx);
      g.rotateY(sp.ry);
      g.translate(sp.x, sp.y, sp.z);
      parts.push({ geo: g, color: sp.col, wind: 0.0 });
    }
    const geo = mergeEcoGeo(parts);
    const mat = createToroidalEcoMaterial({
      key: 'rocks',
      span: 320.0,
      bldgMargin: 4.5,
      clusterGLSL: 'step(0.60, ecoPerlin(wrapXZ * 0.016 + vec2(-22.8, 41.5)) * 0.70 + ecoPerlin(wrapXZ * 0.05 + vec2(9.1, -13.7)) * 0.30 + 0.5)',
      fadeStart: 185.0,
      fadeEnd: 270.0,
      windStrength: 0.0,
      windSpeed: 0.0,
      windHeightScale: 0.0,
      sinkY: 0.12,
      doubleSide: false,
    });

    const COUNT = 280;
    const inst = new THREE.InstancedMesh(geo, mat, COUNT);
    inst.name = 'Eco_InstancedRocks3D';
    inst.frustumCulled = false;
    inst.castShadow = false;
    inst.receiveShadow = true;

    const rng = mulberry32(20261235);
    const dummy = new THREE.Object3D();
    const cTmp = new THREE.Color();
    for (let i = 0; i < COUNT; i++) {
      dummy.position.set((rng() - 0.5) * 320.0, 0, (rng() - 0.5) * 320.0);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const s = 0.65 + rng() * 1.35;
      dummy.scale.set(s, s * (0.75 + rng() * 0.4), s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      const v = 0.88 + rng() * 0.24;
      cTmp.setRGB(v, v, v * 0.98);
      inst.setColorAt(i, cTmp);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.userData.isDynamic = true;
    return inst;
  }

  // 4) V3.8 20km Planet-Scale Zero-Loss Forest (15,000 Persistent Trees + 4-Tier Silhouette-Preserving LOD + Budget Guard)
  let activePlanetForest = null;
  let forcedTreeLodGlobal = null; // null = auto, or 0..5
  // V4.2 Dual-Factor 6-Tier LOD Config:
  //   - Height (AGL) thresholds [h0..h4]: faster decimation as camera rises (ground area grows ~H^2)
  //   - View Distance ratio (distScale): horizon trees step down more gradually (d_k = h_k * distScale)
  //   - Final tree LOD = max(heightLod(AGL), distLod(3D dist)) with ZERO forced triangle budget cutoff!
  const planetLodConfig = {
    h0: 80,
    h1: 180,
    h2: 360,
    h3: 750,
    h4: 1800,
    distScale: 1.8,
  };

  function hash2D(ix, iz) {
    let n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }
  function valueNoise2D(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hash2D(ix, iz), b = hash2D(ix + 1, iz);
    const c = hash2D(ix, iz + 1), d = hash2D(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  }
  function forestBiomeDensity(x, z) {
    const n1 = valueNoise2D(x * 0.00042 + 11.3, z * 0.00042 - 7.1);
    const n2 = valueNoise2D(x * 0.00135 - 4.7, z * 0.00135 + 19.2);
    const n3 = valueNoise2D(x * 0.0038 + 2.1, z * 0.0038 + 5.4);
    return n1 * 0.56 + n2 * 0.30 + n3 * 0.14;
  }

  // World-space Instanced Tree Material (ZERO distance fade-out, ZERO toroidal culling, synchronized wind on LOD0-2, pure opaque on LOD1-3!)
  function createPlanetTreeMaterial(opts) {
    const isLod0 = opts.lod === 0;
    const useSpray = !!(isLod0 && opts.painterlySprayMap);
    const usePainterlyLod1 = !!((opts.lod === 1 || opts.lod === 2) && opts.painterlyLod1);
    const mat = new THREE.MeshStandardMaterial({
      color: opts.baseColor !== undefined ? opts.baseColor : 0xffffff,
      roughness: 1.0,
      metalness: 0.0,
      side: (useSpray || usePainterlyLod1) ? THREE.DoubleSide : THREE.FrontSide,
      transparent: false,
      alphaTest: 0,
      vertexColors: true,
      map: (isLod0 && opts.map) ? opts.map : null,
    });
    mat.userData.hasAlphaOverlay = useSpray;

    const windStrength = opts.windStrength || 0.0;
    const windSpeed = opts.windSpeed || 1.15;
    const windHeightScale = opts.windHeightScale || 0.16;
    const stylizedToon = !!opts.stylizedToon;

    mat.customProgramCacheKey = () => `planet_tree_v40_${opts.key}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = sharedWindUniform;
      if (useSpray) {
        shader.uniforms.uSprayMap = { value: opts.painterlySprayMap };
        shader.uniforms.uSunDir = { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() };
      } else if (usePainterlyLod1) {
        shader.uniforms.uSunDir = { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() };
      }

      if (useSpray) {
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uWindTime;
            attribute vec3 aMass;
            attribute vec4 aPaint;
            varying vec2 vLeafUv;
            varying vec3 vCardNormalObj;
            varying vec3 vMassNormalObj;
            varying vec3 vBentWorldNormal;
            varying vec4 vPaint;`
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vLeafUv = uv;
            vCardNormalObj = normalize( normal );
            vMassNormalObj = length( aMass ) > 0.001 ? normalize( aMass ) : normalize( normal );
            vec3 bentObj = normalize( mix( vCardNormalObj, vMassNormalObj, 0.85 ) );
            mat3 instM3 = mat3( instanceMatrix );
            vBentWorldNormal = normalize( instM3 * bentObj );
            vPaint = aPaint;
            vec3 instOrigin = vec3( instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2] );
            float wH = clamp( position.y * ${windHeightScale.toFixed(4)}, 0.0, 1.4 );
            float wPhase = uWindTime * ${windSpeed.toFixed(4)} + instOrigin.x * 0.065 + instOrigin.z * 0.055;
            transformed.x += sin( wPhase ) * ${windStrength.toFixed(4)} * wH;
            transformed.z += cos( wPhase * 0.83 ) * ${(windStrength * 0.7).toFixed(4)} * wH;`
          );

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform sampler2D uSprayMap;
            uniform vec3 uSunDir;
            varying vec2 vLeafUv;
            varying vec3 vCardNormalObj;
            varying vec3 vMassNormalObj;
            varying vec3 vBentWorldNormal;
            varying vec4 vPaint;
            vec3 casmoPaintGradient( vec3 base, float lit, float shade, float massRand, float gap ) {
              float lum = dot( base, vec3( 0.2126, 0.7152, 0.0722 ) );
              float pale = smoothstep( 0.2, 0.6, lum );
              vec3 deepMul = mix( vec3( 0.22, 0.32, 0.45 ), vec3( 0.42, 0.42, 0.46 ), pale );
              vec3 deep = mix( base * deepMul, vec3( 0.0033, 0.0176, 0.0203 ), mix( 0.35, 0.15, pale ) );
              vec3 mid = base * 1.12;
              vec3 sunlit = base * 1.25 + vec3( 0.15, 0.13, 0.0 );
              vec3 cream = vec3( 1.0, 0.97, 0.8 ) * max( dot( sunlit, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.5 );
              vec3 tip = mix( sunlit, cream, pale * 0.45 );
              float t = clamp( shade + lit, 0.0, 1.0 );
              vec3 ramp = mix( mix( deep, mid, smoothstep( 0.0, 0.55, t ) ), tip, smoothstep( 0.5, 1.0, t ) );
              vec3 massTint = mix( vec3( 1.05, 1.0, 0.92 ), vec3( 0.95, 1.0, 1.06 ), massRand );
              return ramp * massTint * ( 1.0 + ( massRand - 0.5 ) * 0.12 ) * gap;
            }`
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            vec4 casmoSp = texture2D( uSprayMap, vLeafUv );
            if ( casmoSp.a < 0.45 ) discard;
            vec3 casmoBentObj = normalize( mix( vCardNormalObj, vMassNormalObj, 0.85 ) );
            float casmoUp = casmoBentObj.y * 0.5 + 0.5;
            float casmoShade = -0.06 + vPaint.x * 0.20 + casmoUp * 0.34 + ( vPaint.z - 0.5 ) * 0.25 - vPaint.y * 0.60 + ( casmoSp.r - 0.5 ) * 0.54;
            float casmoGap = mix( 1.0, 0.60, ( 1.0 - casmoSp.a ) * 0.60 );
            float casmoSoftSun = smoothstep( 0.0, 1.0, ( dot( normalize( vBentWorldNormal ), uSunDir ) + 0.5 ) / 1.5 );
            diffuseColor.rgb = casmoPaintGradient( diffuseColor.rgb, casmoSoftSun * 0.35, casmoShade, vPaint.w, casmoGap );`
          );
      } else if (usePainterlyLod1) {
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uWindTime;
            attribute vec3 aMass;
            attribute vec4 aPaint;
            varying vec3 vCardNormalObj;
            varying vec3 vMassNormalObj;
            varying vec3 vBentWorldNormal;
            varying vec4 vPaint;`
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vCardNormalObj = normalize( normal );
            vMassNormalObj = length( aMass ) > 0.001 ? normalize( aMass ) : normalize( normal );
            vec3 bentObj = normalize( mix( vCardNormalObj, vMassNormalObj, 0.85 ) );
            mat3 instM3 = mat3( instanceMatrix );
            vBentWorldNormal = normalize( instM3 * bentObj );
            vPaint = aPaint;
            vec3 instOrigin = vec3( instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2] );
            float wH = clamp( position.y * ${windHeightScale.toFixed(4)}, 0.0, 1.4 );
            float wPhase = uWindTime * ${windSpeed.toFixed(4)} + instOrigin.x * 0.065 + instOrigin.z * 0.055;
            transformed.x += sin( wPhase ) * ${windStrength.toFixed(4)} * wH;
            transformed.z += cos( wPhase * 0.83 ) * ${(windStrength * 0.7).toFixed(4)} * wH;`
          );

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform vec3 uSunDir;
            varying vec3 vCardNormalObj;
            varying vec3 vMassNormalObj;
            varying vec3 vBentWorldNormal;
            varying vec4 vPaint;
            vec3 casmoPaintGradientLod1( vec3 base, float lit, float shade, float massRand ) {
              float lum = dot( base, vec3( 0.2126, 0.7152, 0.0722 ) );
              float pale = smoothstep( 0.2, 0.6, lum );
              vec3 deepMul = mix( vec3( 0.22, 0.32, 0.45 ), vec3( 0.42, 0.42, 0.46 ), pale );
              vec3 deep = mix( base * deepMul, vec3( 0.0033, 0.0176, 0.0203 ), mix( 0.35, 0.15, pale ) );
              vec3 mid = base * 1.12;
              vec3 sunlit = base * 1.25 + vec3( 0.15, 0.13, 0.0 );
              vec3 cream = vec3( 1.0, 0.97, 0.8 ) * max( dot( sunlit, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.5 );
              vec3 tip = mix( sunlit, cream, pale * 0.45 );
              float t = clamp( shade + lit, 0.0, 1.0 );
              vec3 ramp = mix( mix( deep, mid, smoothstep( 0.0, 0.55, t ) ), tip, smoothstep( 0.5, 1.0, t ) );
              vec3 massTint = mix( vec3( 1.05, 1.0, 0.92 ), vec3( 0.95, 1.0, 1.06 ), massRand );
              return ramp * massTint * ( 1.0 + ( massRand - 0.5 ) * 0.12 );
            }`
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            vec3 casmoBentObj = normalize( mix( vCardNormalObj, vMassNormalObj, 0.85 ) );
            float casmoUp = casmoBentObj.y * 0.5 + 0.5;
            float casmoShade = -0.06 + vPaint.x * 0.20 + casmoUp * 0.34 + ( vPaint.z - 0.5 ) * 0.25 - vPaint.y * 0.60;
            float casmoSoftSun = smoothstep( 0.0, 1.0, ( dot( normalize( vBentWorldNormal ), uSunDir ) + 0.5 ) / 1.5 );
            diffuseColor.rgb = casmoPaintGradientLod1( diffuseColor.rgb, casmoSoftSun * 0.35, casmoShade, vPaint.w );`
          );
      } else if (windStrength > 0.0001) {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>\nuniform float uWindTime;`)
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vec3 instOrigin = vec3( instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2] );
            float wH = clamp( position.y * ${windHeightScale.toFixed(4)}, 0.0, 1.4 );
            float wPhase = uWindTime * ${windSpeed.toFixed(4)} + instOrigin.x * 0.065 + instOrigin.z * 0.055;
            transformed.x += sin( wPhase ) * ${windStrength.toFixed(4)} * wH;
            transformed.z += cos( wPhase * 0.83 ) * ${(windStrength * 0.7).toFixed(4)} * wH;`
          );
      }

      if (stylizedToon) {
        shader.fragmentShader = shader.fragmentShader.replace(
          'void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {',
          `void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
            float toonDotNL = dot( geometry.normal, directLight.direction );
            float toonBand = mix( 0.5, 1.0, smoothstep( 0.0, 0.2, toonDotNL ) );
            reflectedLight.directDiffuse += directLight.color * toonBand * BRDF_Lambert( material.diffuseColor );
            return;`
        );
      } else if (useSpray || usePainterlyLod1) {
        shader.fragmentShader = shader.fragmentShader.replace(
          'void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {',
          `void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
            vec3 bentViewN = normalize( ( viewMatrix * vec4( normalize( vBentWorldNormal ), 0.0 ) ).xyz );
            float pSoft = smoothstep( 0.0, 1.0, ( dot( bentViewN, directLight.direction ) + 0.5 ) / 1.5 );
            reflectedLight.directDiffuse += directLight.color * pSoft * BRDF_Lambert( material.diffuseColor );
            return;`
        );
      } else {
        shader.fragmentShader = shader.fragmentShader.replace(
          'void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {',
          `void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
            float pSoft = smoothstep( 0.0, 1.0, ( dot( geometry.normal, directLight.direction ) + 0.5 ) / 1.5 );
            vec3 pLit = mix( material.diffuseColor, material.diffuseColor * vec3( 1.06, 1.01, 0.94 ), pSoft );
            reflectedLight.directDiffuse += directLight.color * pSoft * BRDF_Lambert( pLit );
            return;`
        );
      }
    };
    return mat;
  }

  function createPlanetForest20km() {
    const A = window.MedievalAssets;
    if (!A.buildTreeInstancedData) return null;

    const style = A.getTreeStyle ? A.getTreeStyle() : 'painterly';
    const season = A.getTreeSeason ? A.getTreeSeason() : 0.40;
    const isMobile = (typeof window !== 'undefined') && (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth <= 820);

    // V3.9: 30,000 persistent Foundation-style dense forest trees across the 20km x 20km planet! (2x V3.8)
    const SPECIES_SPECS = [
      { id: 'oak',    count: 13500, seed: 3101, height: 8.6 },
      { id: 'spruce', count: 9000,  seed: 4207, height: 10.6 },
      { id: 'birch',  count: 4500,  seed: 5309, height: 8.8 },
      { id: 'cherry', count: 3000,  seed: 6413, height: 7.8 },
    ];
    const TOTAL_TREES = SPECIES_SPECS.reduce((acc, s) => acc + s.count, 0); // 36,000
    const WORLD_HALF = 9600;
    const CHUNK_SIZE = 250;

    const root = new THREE.Group();
    root.name = 'PlanetForest20km_ZeroLoss_V42_6Tier';
    root.userData.isDynamic = true;

    const speciesRuntime = [];
    const chunksMap = new Map();
    const dummy = new THREE.Object3D();
    const cBark = new THREE.Color();
    const cLeaf = new THREE.Color();
    const rng = mulberry32(2026039);

    // Pre-generate Foundation-style tight forest grove nuclei:
    // (A) 38 lush showcase groves tightly framing the starting village & cathedral (36m ~ 470m)
    const nearGroves = [];
    for (let g = 0; g < 38; g++) {
      const ang = (g / 38) * Math.PI * 2 + (rng() - 0.5) * 0.22;
      const rad = g < 14 ? (48 + rng() * 68) : (115 + rng() * 320);
      const gx = Math.cos(ang) * rad;
      const gz = Math.sin(ang) * rad;
      if (Math.abs(gx) < 34 && gz > -56 && gz < 34) continue;
      nearGroves.push({ x: gx, z: gz, r: 16 + rng() * 26 });
    }
    // (B) 1,650 outer planet forest nuclei inside high-contrast biome woodland belts
    const outerGroves = [];
    for (let g = 0; g < 1650; g++) {
      let gx = 0, gz = 0;
      for (let t = 0; t < 16; t++) {
        gx = (rng() * 2 - 1) * WORLD_HALF;
        gz = (rng() * 2 - 1) * WORLD_HALF;
        if (Math.hypot(gx, gz) < 420) continue;
        if (forestBiomeDensity(gx, gz) > 0.53 || t >= 12) break;
      }
      outerGroves.push({ x: gx, z: gz, r: 22 + rng() * 68 });
    }

    for (let sIdx = 0; sIdx < SPECIES_SPECS.length; sIdx++) {
      const spec = SPECIES_SPECS[sIdx];
      const built = A.buildTreeInstancedData(spec.id, {
        seed: spec.seed,
        style,
        season,
        normalizeHeight: spec.height,
      });
      if (!built || !built.lods) continue;

      const styleTag = `${spec.id}_${style}_${Math.round(season * 100)}`;
      const lodMeshes = [];
      const caps = [
        Math.min(spec.count, 420),
        Math.min(spec.count, 1400),
        Math.min(spec.count, 3600),
        Math.min(spec.count, 6400),
        Math.min(spec.count, 9600),
        spec.count, // FULL capacity on LOD5 -> 0 trees ever lost!
      ];

      for (let lod = 0; lod < 6; lod++) {
        const L = built.lods[`lod${lod}`];
        const cap = caps[lod];
        const windStr = lod < 4 ? 0.085 : 0.0;

        const barkMat = createPlanetTreeMaterial({
          key: `bark_${styleTag}_lod${lod}`,
          lod,
          baseColor: L.barkMat.color.getHex(),
          map: (lod === 0 && style === 'painterly') ? (L.barkMat.map || null) : null,
          windStrength: windStr,
          windSpeed: 1.15,
          windHeightScale: 0.16,
          stylizedToon: style === 'stylized',
        });
        const barkInst = new THREE.InstancedMesh(L.barkGeo, barkMat, cap);
        barkInst.name = `PlanetTree_${spec.id}_LOD${lod}_Bark`;
        barkInst.frustumCulled = false;
        barkInst.castShadow = false;
        barkInst.receiveShadow = false;
        barkInst.count = 0;
        barkInst.userData.isDynamic = true;
        barkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        barkInst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
        barkInst.instanceColor.setUsage(THREE.DynamicDrawUsage);
        root.add(barkInst);

        let leafInst = null;
        if (L.leafGeo) {
          const sprayTex = (lod === 0 && style === 'painterly' && built.sprayTexKey && window.getTreeJsTexture)
            ? window.getTreeJsTexture(built.sprayTexKey, false)
            : null;
          const leafMat = createPlanetTreeMaterial({
            key: `leaf_${styleTag}_lod${lod}`,
            lod,
            painterlySprayMap: sprayTex,
            painterlyLod1: ((lod === 1 || lod === 2) && style === 'painterly'),
            windStrength: windStr,
            windSpeed: 1.15,
            windHeightScale: 0.16,
            stylizedToon: style === 'stylized',
          });
          leafInst = new THREE.InstancedMesh(L.leafGeo, leafMat, cap);
          leafInst.name = `PlanetTree_${spec.id}_LOD${lod}_Leaf`;
          leafInst.frustumCulled = false;
          leafInst.castShadow = false;
          leafInst.receiveShadow = false;
          leafInst.count = 0;
          leafInst.userData.isDynamic = true;
          leafInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          leafInst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
          leafInst.instanceColor.setUsage(THREE.DynamicDrawUsage);
          root.add(leafInst);
        }

        let fruitInst = null;
        if (lod === 0 && L.fruitGeo) {
          const fruitMat = createPlanetTreeMaterial({
            key: `fruit_${styleTag}_lod0`,
            lod: 0,
            windStrength: windStr,
            windSpeed: 1.15,
            windHeightScale: 0.16,
            stylizedToon: style === 'stylized',
          });
          fruitInst = new THREE.InstancedMesh(L.fruitGeo, fruitMat, cap);
          fruitInst.name = `PlanetTree_${spec.id}_LOD0_Fruit`;
          fruitInst.frustumCulled = false;
          fruitInst.castShadow = false;
          fruitInst.receiveShadow = false;
          fruitInst.count = 0;
          fruitInst.userData.isDynamic = true;
          fruitInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          root.add(fruitInst);
        }

        lodMeshes.push({
          bark: barkInst,
          leaf: leafInst,
          fruit: fruitInst,
          cap,
          trisPerTree: L.triangles,
        });
      }

      const matrices = new Float32Array(spec.count * 16);
      const barkCols = new Float32Array(spec.count * 3);
      const leafCols = new Float32Array(spec.count * 3);
      const posX = new Float32Array(spec.count);
      const posY = new Float32Array(spec.count);
      const posZ = new Float32Array(spec.count);

      // ~4.2% (~1,512 trees total) form lush Foundation-style dense woodland right around the town & hills!
      const nearQuota = Math.round(spec.count * 0.050);

      for (let i = 0; i < spec.count; i++) {
        let x = 0, z = 0;
        for (let attempt = 0; attempt < 12; attempt++) {
          if (i < nearQuota && nearGroves.length > 0) {
            const g = nearGroves[(i * 7 + sIdx * 3 + attempt) % nearGroves.length];
            const a = rng() * Math.PI * 2;
            // Tight Foundation-style canopy clustering (concentrated core + feathered woodland edge)
            const r = Math.pow(rng(), 0.62) * g.r;
            x = g.x + Math.cos(a) * r;
            z = g.z + Math.sin(a) * r;
            if (Math.abs(x) < 29 && z > -50 && z < 30) continue;
            break;
          } else {
            const g = outerGroves[(i * 13 + sIdx * 17 + attempt) % outerGroves.length];
            const a = rng() * Math.PI * 2;
            const r = Math.pow(rng(), 0.60) * g.r;
            x = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, g.x + Math.cos(a) * r));
            z = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, g.z + Math.sin(a) * r));
            if (Math.abs(x) < 30 && z > -52 && z < 32) continue;
            break;
          }
        }

        const y = sampleMegaGrassHeight(x, z) - 0.14;
        posX[i] = x;
        posY[i] = y;
        posZ[i] = z;

        const rotY = rng() * Math.PI * 2;
        const s = 0.86 + rng() * 0.60;
        const sy = s * (0.90 + rng() * 0.24);
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(s, sy, s);
        dummy.updateMatrix();
        matrices.set(dummy.matrix.elements, i * 16);

        const bv = 0.90 + rng() * 0.18;
        cBark.setRGB(bv, bv, bv);
        barkCols[i * 3] = cBark.r;
        barkCols[i * 3 + 1] = cBark.g;
        barkCols[i * 3 + 2] = cBark.b;

        const lv = 0.90 + rng() * 0.20;
        cLeaf.setRGB(lv, lv, lv);
        leafCols[i * 3] = cLeaf.r;
        leafCols[i * 3 + 1] = cLeaf.g;
        leafCols[i * 3 + 2] = cLeaf.b;

        const gx = Math.floor((x + WORLD_HALF) / CHUNK_SIZE);
        const gz = Math.floor((z + WORLD_HALF) / CHUNK_SIZE);
        const cKey = gx * 256 + gz;
        let chunk = chunksMap.get(cKey);
        if (!chunk) {
          const minX = -WORLD_HALF + gx * CHUNK_SIZE;
          const minZ = -WORLD_HALF + gz * CHUNK_SIZE;
          chunk = {
            minX, maxX: minX + CHUNK_SIZE,
            minY: y, maxY: y,
            minZ, maxZ: minZ + CHUNK_SIZE,
            items: [],
          };
          chunksMap.set(cKey, chunk);
        } else {
          if (y < chunk.minY) chunk.minY = y;
          if (y > chunk.maxY) chunk.maxY = y;
        }
        chunk.items.push((sIdx << 16) | i);
      }

      speciesRuntime.push({
        id: spec.id,
        count: spec.count,
        lodMeshes,
        matrices,
        barkCols,
        leafCols,
        posX,
        posY,
        posZ,
      });
    }

    const chunks = Array.from(chunksMap.values());
    for (let c = 0; c < chunks.length; c++) {
      const ch = chunks[c];
      ch.packed = new Int32Array(ch.items);
      ch.box = new THREE.Box3(
        new THREE.Vector3(ch.minX - 18, ch.minY - 6, ch.minZ - 18),
        new THREE.Vector3(ch.maxX + 18, ch.maxY + 28, ch.maxZ + 18)
      );
      delete ch.items;
    }

    const state = {
      group: root,
      totalTrees: TOTAL_TREES,
      activeTrees: TOTAL_TREES,
      lodCounts: [0, 0, 0, 0, 0, TOTAL_TREES],
      treeTriangles: 0,
      forcedLod: forcedTreeLodGlobal,
      agl: 0,
      heightLod: 0,
      culledChunks: 0,
      totalChunks: chunks.length,
      lastCamX: Infinity,
      lastCamY: Infinity,
      lastCamZ: Infinity,
      lastDirX: 0,
      lastDirZ: -1,
      lastForced: undefined,
      lastCamera: null,
    };

    const _frustum = new THREE.Frustum();
    const _projScreenMat = new THREE.Matrix4();
    const _tmpSphere = new THREE.Sphere(new THREE.Vector3(), 15);

    function writeInstance(sr, lod, slot, idx) {
      const lm = sr.lodMeshes[lod];
      const mOff = idx * 16;
      const dstM = slot * 16;
      const cOff = idx * 3;
      const dstC = slot * 3;
      const srcM = sr.matrices;

      const bArr = lm.bark.instanceMatrix.array;
      for (let k = 0; k < 16; k++) bArr[dstM + k] = srcM[mOff + k];
      const bcArr = lm.bark.instanceColor.array;
      bcArr[dstC] = sr.barkCols[cOff];
      bcArr[dstC + 1] = sr.barkCols[cOff + 1];
      bcArr[dstC + 2] = sr.barkCols[cOff + 2];

      if (lm.leaf) {
        const lArr = lm.leaf.instanceMatrix.array;
        for (let k = 0; k < 16; k++) lArr[dstM + k] = srcM[mOff + k];
        const lcArr = lm.leaf.instanceColor.array;
        lcArr[dstC] = sr.leafCols[cOff];
        lcArr[dstC + 1] = sr.leafCols[cOff + 1];
        lcArr[dstC + 2] = sr.leafCols[cOff + 2];
      }
      if (lm.fruit) {
        const fArr = lm.fruit.instanceMatrix.array;
        for (let k = 0; k < 16; k++) fArr[dstM + k] = srcM[mOff + k];
      }
    }

    function updateLOD(camPos, camDir, forceRefresh, cameraObj) {
      if (!camPos) return;
      if (cameraObj) state.lastCamera = cameraObj;
      const activeCam = cameraObj || state.lastCamera;

      const cx = camPos.x, cy = camPos.y, cz = camPos.z;
      let dxFwd = camDir ? camDir.x : state.lastDirX;
      let dzFwd = camDir ? camDir.z : state.lastDirZ;
      const fLen = Math.hypot(dxFwd, dzFwd);
      if (fLen > 0.01) { dxFwd /= fLen; dzFwd /= fLen; }
      else { dxFwd = state.lastDirX; dzFwd = state.lastDirZ; }

      const moved = Math.hypot(cx - state.lastCamX, cy - state.lastCamY, cz - state.lastCamZ);
      const turned = Math.hypot(dxFwd - state.lastDirX, dzFwd - state.lastDirZ);
      if (!forceRefresh && state.lastForced === forcedTreeLodGlobal && moved < 2.0 && turned < 0.06) {
        return;
      }
      state.lastCamX = cx;
      state.lastCamY = cy;
      state.lastCamZ = cz;
      state.lastDirX = dxFwd;
      state.lastDirZ = dzFwd;
      state.lastForced = forcedTreeLodGlobal;
      state.forcedLod = forcedTreeLodGlobal;

      // V4.2 Dual-Factor 6-Tier LOD (Altitude Floor + View-Distance Falloff, ZERO Budget Cutoff!)
      const agl = Math.max(0, cy - sampleMegaGrassHeight(cx, cz));
      state.agl = agl;

      const { h0, h1, h2, h3, h4, distScale } = planetLodConfig;
      let heightLod = 5;
      if (agl < h0) heightLod = 0;
      else if (agl < h1) heightLod = 1;
      else if (agl < h2) heightLod = 2;
      else if (agl < h3) heightLod = 3;
      else if (agl < h4) heightLod = 4;
      state.heightLod = heightLod;

      const d0 = h0 * distScale;
      const d1 = h1 * distScale;
      const d2 = h2 * distScale;
      const d3 = h3 * distScale;
      const d4 = h4 * distScale;
      const d0Sq = d0 * d0, d1Sq = d1 * d1, d2Sq = d2 * d2, d3Sq = d3 * d3, d4Sq = d4 * d4;

      let hasFrustum = false;
      if (activeCam && activeCam.projectionMatrix && activeCam.matrixWorldInverse) {
        activeCam.updateMatrixWorld();
        _projScreenMat.multiplyMatrices(activeCam.projectionMatrix, activeCam.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_projScreenMat);
        hasFrustum = true;
      }

      const counts = speciesRuntime.map(() => [0, 0, 0, 0, 0, 0]);
      const globalLodCounts = [0, 0, 0, 0, 0, 0];
      let culledChunks = 0;
      const enableFrustumCull = hasFrustum && agl < 6500 && forcedTreeLodGlobal === null;

      for (let c = 0; c < chunks.length; c++) {
        const ch = chunks[c];
        if (enableFrustumCull && !_frustum.intersectsBox(ch.box)) {
          culledChunks++;
          continue;
        }

        const nx = cx < ch.minX ? ch.minX : (cx > ch.maxX ? ch.maxX : cx);
        const nz = cz < ch.minZ ? ch.minZ : (cz > ch.maxZ ? ch.maxZ : cz);
        const dxC = cx - nx, dzC = cz - nz;
        const minHorizSq = dxC * dxC + dzC * dzC;
        const arr = ch.packed;

        // Fast-path: planet/ultra-far chunks straight to LOD5
        if (forcedTreeLodGlobal === null && (heightLod === 5 || minHorizSq > d4Sq)) {
          for (let i = 0; i < arr.length; i++) {
            const p = arr[i];
            const sIdx = p >> 16;
            const idx = p & 0xffff;
            const sr = speciesRuntime[sIdx];
            const slot = counts[sIdx][5]++;
            writeInstance(sr, 5, slot, idx);
            globalLodCounts[5]++;
          }
          continue;
        }

        const perTreeSphereCull = enableFrustumCull && agl < 700 && minHorizSq < 460 * 460;
        for (let i = 0; i < arr.length; i++) {
          const p = arr[i];
          const sIdx = p >> 16;
          const idx = p & 0xffff;
          const sr = speciesRuntime[sIdx];

          if (forcedTreeLodGlobal !== null) {
            let lod = forcedTreeLodGlobal;
            while (lod < 5 && counts[sIdx][lod] >= sr.lodMeshes[lod].cap) lod++;
            const slot = counts[sIdx][lod]++;
            writeInstance(sr, lod, slot, idx);
            globalLodCounts[lod]++;
            continue;
          }

          if (perTreeSphereCull) {
            _tmpSphere.center.set(sr.posX[idx], sr.posY[idx] + 4.5, sr.posZ[idx]);
            if (!_frustum.intersectsSphere(_tmpSphere)) continue;
          }

          const dx = sr.posX[idx] - cx;
          const dy = sr.posY[idx] - cy;
          const dz = sr.posZ[idx] - cz;
          const d2 = dx * dx + dy * dy + dz * dz;

          let distLod = 5;
          if (d2 < d0Sq) distLod = 0;
          else if (d2 < d1Sq) distLod = 1;
          else if (d2 < d2Sq) distLod = 2;
          else if (d2 < d3Sq) distLod = 3;
          else if (d2 < d4Sq) distLod = 4;

          let lod = heightLod > distLod ? heightLod : distLod;
          while (lod < 5 && counts[sIdx][lod] >= sr.lodMeshes[lod].cap) lod++;
          const slot = counts[sIdx][lod]++;
          writeInstance(sr, lod, slot, idx);
          globalLodCounts[lod]++;
        }
      }

      state.culledChunks = culledChunks;

      let totalTris = 0;
      for (let s = 0; s < speciesRuntime.length; s++) {
        const sr = speciesRuntime[s];
        for (let l = 0; l < 6; l++) {
          const cnt = counts[s][l];
          const lm = sr.lodMeshes[l];
          lm.bark.count = cnt;
          lm.bark.visible = cnt > 0;
          lm.bark.instanceMatrix.needsUpdate = true;
          lm.bark.instanceColor.needsUpdate = true;
          if (lm.leaf) {
            lm.leaf.count = cnt;
            lm.leaf.visible = cnt > 0;
            lm.leaf.instanceMatrix.needsUpdate = true;
            lm.leaf.instanceColor.needsUpdate = true;
          }
          if (lm.fruit) {
            lm.fruit.count = cnt;
            lm.fruit.visible = cnt > 0;
            lm.fruit.instanceMatrix.needsUpdate = true;
          }
          totalTris += cnt * lm.trisPerTree;
        }
      }

      state.lodCounts = globalLodCounts;
      state.activeTrees = globalLodCounts[0] + globalLodCounts[1] + globalLodCounts[2] + globalLodCounts[3] + globalLodCounts[4] + globalLodCounts[5];
      state.treeTriangles = Math.round(totalTris);
    }

    state.updateLOD = updateLOD;
    updateLOD(new THREE.Vector3(24, 28, 36), new THREE.Vector3(-0.5, -0.4, -0.7), true);
    activePlanetForest = state;
    return state;
  }


  // V4.4 Unified 6-Tier Optimized LOD Forest Builder (shared by ALL 4 scenes!)
  // Uses the exact same @casmo/tree.js 6-tier LOD0-LOD5 prototypes, wind shader,
  // Painterly/Stylized styles, 4 seasons, CPU chunk frustum culling & dual-factor
  // altitude + view-distance decimation as the 20km Planet Forest.
  function createOptimizedLodForest(placements, opts) {
    const A = window.MedievalAssets;
    if (!A.buildTreeInstancedData || !placements || placements.length === 0) {
      const empty = new THREE.Group();
      empty.name = (opts && opts.name) || 'OptimizedLodForest_Empty';
      empty.userData.isDynamic = true;
      return { group: empty, totalTrees: 0, activeTrees: 0, lodCounts: [0, 0, 0, 0, 0, 0], treeTriangles: 0, updateLOD: () => {} };
    }

    const o = Object.assign({
      name: 'OptimizedLodForest_V44_6Tier',
      chunkSize: 60,
      groundHeightFn: null,
      seedBase: 4100,
    }, opts || {});

    const style = A.getTreeStyle ? A.getTreeStyle() : 'painterly';
    const season = A.getTreeSeason ? A.getTreeSeason() : 0.40;
    const rng = mulberry32(o.seedBase + 917);

    // Group placements by normalized species ID
    const bySpecies = new Map();
    const defaultHeights = {
      oak: 8.6, spruce: 10.6, pine: 10.2, birch: 8.8, goldenBirch: 8.6,
      maple: 8.5, crimsonMaple: 8.5, cherry: 7.6, aspen: 8.9, cypress: 9.8,
    };

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const spKey = p.species || 'oak';
      if (!bySpecies.has(spKey)) bySpecies.set(spKey, []);
      bySpecies.get(spKey).push(p);
    }

    const root = new THREE.Group();
    root.name = o.name;
    root.userData.isDynamic = true;

    const speciesRuntime = [];
    const chunksMap = new Map();
    const dummy = new THREE.Object3D();
    const cBark = new THREE.Color();
    const cLeaf = new THREE.Color();
    const CHUNK_SIZE = o.chunkSize;
    let totalTrees = 0;

    let sIdx = 0;
    bySpecies.forEach((list, spKey) => {
      const count = list.length;
      if (count === 0) return;

      const baseH = defaultHeights[spKey] || 8.6;
      const built = A.buildTreeInstancedData(spKey, {
        seed: o.seedBase + sIdx * 137,
        style,
        season,
        normalizeHeight: baseH,
      });
      if (!built || !built.lods) return;

      const styleTag = `opt_${spKey}_${style}_${Math.round(season * 100)}`;
      const lodMeshes = [];

      for (let lod = 0; lod < 6; lod++) {
        const L = built.lods[`lod${lod}`];
        const cap = count; // full capacity per tier for town scenes -> zero unexpected overflow
        const windStr = lod < 4 ? 0.085 : 0.0;

        const barkMat = createPlanetTreeMaterial({
          key: `bark_${styleTag}_lod${lod}`,
          lod,
          baseColor: L.barkMat.color.getHex(),
          map: (lod === 0 && style === 'painterly') ? (L.barkMat.map || null) : null,
          windStrength: windStr,
          windSpeed: 1.15,
          windHeightScale: 0.16,
          stylizedToon: style === 'stylized',
        });
        const barkInst = new THREE.InstancedMesh(L.barkGeo, barkMat, cap);
        barkInst.name = `${o.name}_${spKey}_LOD${lod}_Bark`;
        barkInst.frustumCulled = false;
        barkInst.castShadow = false;
        barkInst.receiveShadow = false;
        barkInst.count = 0;
        barkInst.userData.isDynamic = true;
        barkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        barkInst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
        barkInst.instanceColor.setUsage(THREE.DynamicDrawUsage);
        root.add(barkInst);

        let leafInst = null;
        if (L.leafGeo) {
          const sprayTex = (lod === 0 && style === 'painterly' && built.sprayTexKey && window.getTreeJsTexture)
            ? window.getTreeJsTexture(built.sprayTexKey, false)
            : null;
          const leafMat = createPlanetTreeMaterial({
            key: `leaf_${styleTag}_lod${lod}`,
            lod,
            painterlySprayMap: sprayTex,
            painterlyLod1: ((lod === 1 || lod === 2) && style === 'painterly'),
            windStrength: windStr,
            windSpeed: 1.15,
            windHeightScale: 0.16,
            stylizedToon: style === 'stylized',
          });
          leafInst = new THREE.InstancedMesh(L.leafGeo, leafMat, cap);
          leafInst.name = `${o.name}_${spKey}_LOD${lod}_Leaf`;
          leafInst.frustumCulled = false;
          leafInst.castShadow = false;
          leafInst.receiveShadow = false;
          leafInst.count = 0;
          leafInst.userData.isDynamic = true;
          leafInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          leafInst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
          leafInst.instanceColor.setUsage(THREE.DynamicDrawUsage);
          root.add(leafInst);
        }

        let fruitInst = null;
        if (lod === 0 && L.fruitGeo) {
          const fruitMat = createPlanetTreeMaterial({
            key: `fruit_${styleTag}_lod0`,
            lod: 0,
            windStrength: windStr,
            windSpeed: 1.15,
            windHeightScale: 0.16,
            stylizedToon: style === 'stylized',
          });
          fruitInst = new THREE.InstancedMesh(L.fruitGeo, fruitMat, cap);
          fruitInst.name = `${o.name}_${spKey}_LOD0_Fruit`;
          fruitInst.frustumCulled = false;
          fruitInst.castShadow = false;
          fruitInst.receiveShadow = false;
          fruitInst.count = 0;
          fruitInst.userData.isDynamic = true;
          fruitInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          root.add(fruitInst);
        }

        lodMeshes.push({
          bark: barkInst,
          leaf: leafInst,
          fruit: fruitInst,
          cap,
          trisPerTree: L.triangles,
        });
      }

      const matrices = new Float32Array(count * 16);
      const barkCols = new Float32Array(count * 3);
      const leafCols = new Float32Array(count * 3);
      const posX = new Float32Array(count);
      const posY = new Float32Array(count);
      const posZ = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const p = list[i];
        const x = p.x || 0;
        const z = p.z || 0;
        const y = p.y != null ? p.y : (o.groundHeightFn ? o.groundHeightFn(x, z) : 0);
        const s = p.scale != null ? p.scale : (0.90 + rng() * 0.25);
        const rotY = p.rotY != null ? p.rotY : rng() * Math.PI * 2;

        dummy.position.set(x, y - 0.08, z);
        dummy.rotation.set(
          (rng() - 0.5) * 0.05,
          rotY,
          (rng() - 0.5) * 0.05
        );
        dummy.scale.set(s * (0.94 + rng() * 0.12), s * (0.92 + rng() * 0.16), s * (0.94 + rng() * 0.12));
        dummy.updateMatrix();
        matrices.set(dummy.matrix.elements, i * 16);

        posX[i] = x;
        posY[i] = y;
        posZ[i] = z;

        const bv = 0.88 + rng() * 0.22;
        cBark.setRGB(bv, bv * (0.97 + rng() * 0.05), bv * 0.94);
        barkCols[i * 3] = cBark.r;
        barkCols[i * 3 + 1] = cBark.g;
        barkCols[i * 3 + 2] = cBark.b;

        if (p.leafTint) {
          cLeaf.setHex(p.leafTint);
        } else {
          const lv = 0.88 + rng() * 0.22;
          const warmShift = (rng() - 0.5) * 0.08;
          cLeaf.setRGB(
            Math.min(1.16, lv + warmShift),
            Math.min(1.18, lv + warmShift * 0.35),
            Math.max(0.74, lv - warmShift * 0.4)
          );
        }
        leafCols[i * 3] = cLeaf.r;
        leafCols[i * 3 + 1] = cLeaf.g;
        leafCols[i * 3 + 2] = cLeaf.b;

        const cxIdx = Math.floor(x / CHUNK_SIZE);
        const czIdx = Math.floor(z / CHUNK_SIZE);
        const cKey = `${cxIdx},${czIdx}`;
        let ch = chunksMap.get(cKey);
        if (!ch) {
          ch = {
            minX: cxIdx * CHUNK_SIZE,
            maxX: (cxIdx + 1) * CHUNK_SIZE,
            minZ: czIdx * CHUNK_SIZE,
            maxZ: (czIdx + 1) * CHUNK_SIZE,
            minY: Infinity,
            maxY: -Infinity,
            packed: [],
          };
          chunksMap.set(cKey, ch);
        }
        if (y - 2 < ch.minY) ch.minY = y - 2;
        if (y + 22 > ch.maxY) ch.maxY = y + 22;
        ch.packed.push((sIdx << 16) | i);
      }

      speciesRuntime.push({
        id: spKey,
        count,
        lodMeshes,
        matrices,
        barkCols,
        leafCols,
        posX,
        posY,
        posZ,
      });
      totalTrees += count;
      sIdx++;
    });

    const chunks = [];
    chunksMap.forEach((ch) => {
      ch.box = new THREE.Box3(
        new THREE.Vector3(ch.minX - 10, ch.minY, ch.minZ - 10),
        new THREE.Vector3(ch.maxX + 10, ch.maxY, ch.maxZ + 10)
      );
      chunks.push(ch);
    });

    const _frustum = new THREE.Frustum();
    const _projScreenMat = new THREE.Matrix4();
    const _tmpSphere = new THREE.Sphere(new THREE.Vector3(), 11.5);

    const state = {
      group: root,
      totalTrees,
      activeTrees: totalTrees,
      lodCounts: [0, 0, 0, 0, 0, 0],
      treeTriangles: 0,
      lastCamX: 1e9,
      lastCamY: 1e9,
      lastCamZ: 1e9,
      lastDirX: 0,
      lastDirZ: -1,
      lastForced: null,
      lastCamera: null,
      forcedLod: null,
      agl: 25,
      heightLod: 0,
      culledChunks: 0,
      totalChunks: chunks.length,
    };

    function writeInstance(sr, lod, slot, srcIdx) {
      const lm = sr.lodMeshes[lod];
      const srcM = sr.matrices;
      const mOff = srcIdx * 16;
      const dstM = slot * 16;
      const cOff = srcIdx * 3;
      const dstC = slot * 3;

      const bArr = lm.bark.instanceMatrix.array;
      for (let k = 0; k < 16; k++) bArr[dstM + k] = srcM[mOff + k];
      const bcArr = lm.bark.instanceColor.array;
      bcArr[dstC] = sr.barkCols[cOff];
      bcArr[dstC + 1] = sr.barkCols[cOff + 1];
      bcArr[dstC + 2] = sr.barkCols[cOff + 2];

      if (lm.leaf) {
        const lArr = lm.leaf.instanceMatrix.array;
        for (let k = 0; k < 16; k++) lArr[dstM + k] = srcM[mOff + k];
        const lcArr = lm.leaf.instanceColor.array;
        lcArr[dstC] = sr.leafCols[cOff];
        lcArr[dstC + 1] = sr.leafCols[cOff + 1];
        lcArr[dstC + 2] = sr.leafCols[cOff + 2];
      }
      if (lm.fruit) {
        const fArr = lm.fruit.instanceMatrix.array;
        for (let k = 0; k < 16; k++) fArr[dstM + k] = srcM[mOff + k];
      }
    }

    function updateLOD(camPos, camDir, forceRefresh, cameraObj) {
      if (!camPos) return;
      if (cameraObj) state.lastCamera = cameraObj;
      const activeCam = cameraObj || state.lastCamera;

      const cx = camPos.x, cy = camPos.y, cz = camPos.z;
      let dxFwd = camDir ? camDir.x : state.lastDirX;
      let dzFwd = camDir ? camDir.z : state.lastDirZ;
      const fLen = Math.hypot(dxFwd, dzFwd);
      if (fLen > 0.01) { dxFwd /= fLen; dzFwd /= fLen; }
      else { dxFwd = state.lastDirX; dzFwd = state.lastDirZ; }

      const moved = Math.hypot(cx - state.lastCamX, cy - state.lastCamY, cz - state.lastCamZ);
      const turned = Math.hypot(dxFwd - state.lastDirX, dzFwd - state.lastDirZ);
      if (!forceRefresh && state.lastForced === forcedTreeLodGlobal && moved < 1.2 && turned < 0.04) {
        return;
      }
      state.lastCamX = cx;
      state.lastCamY = cy;
      state.lastCamZ = cz;
      state.lastDirX = dxFwd;
      state.lastDirZ = dzFwd;
      state.lastForced = forcedTreeLodGlobal;
      state.forcedLod = forcedTreeLodGlobal;

      const groundAtCam = o.groundHeightFn ? o.groundHeightFn(cx, cz) : 0;
      const agl = Math.max(0, cy - groundAtCam);
      state.agl = agl;

      const { h0, h1, h2, h3, h4, distScale } = planetLodConfig;
      let heightLod = 5;
      if (agl < h0) heightLod = 0;
      else if (agl < h1) heightLod = 1;
      else if (agl < h2) heightLod = 2;
      else if (agl < h3) heightLod = 3;
      else if (agl < h4) heightLod = 4;
      state.heightLod = heightLod;

      const d0 = h0 * distScale;
      const d1 = h1 * distScale;
      const d2 = h2 * distScale;
      const d3 = h3 * distScale;
      const d4 = h4 * distScale;
      const d0Sq = d0 * d0, d1Sq = d1 * d1, d2Sq = d2 * d2, d3Sq = d3 * d3, d4Sq = d4 * d4;

      let hasFrustum = false;
      if (activeCam && activeCam.projectionMatrix && activeCam.matrixWorldInverse) {
        activeCam.updateMatrixWorld();
        _projScreenMat.multiplyMatrices(activeCam.projectionMatrix, activeCam.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_projScreenMat);
        hasFrustum = true;
      }

      const counts = speciesRuntime.map(() => [0, 0, 0, 0, 0, 0]);
      const globalLodCounts = [0, 0, 0, 0, 0, 0];
      let culledChunks = 0;
      const enableFrustumCull = hasFrustum && forcedTreeLodGlobal === null;

      for (let c = 0; c < chunks.length; c++) {
        const ch = chunks[c];
        if (enableFrustumCull && !_frustum.intersectsBox(ch.box)) {
          culledChunks++;
          continue;
        }
        const arr = ch.packed;
        for (let i = 0; i < arr.length; i++) {
          const p = arr[i];
          const sIdx2 = p >> 16;
          const idx = p & 0xffff;
          const sr = speciesRuntime[sIdx2];

          if (forcedTreeLodGlobal !== null) {
            const lod = forcedTreeLodGlobal;
            const slot = counts[sIdx2][lod]++;
            writeInstance(sr, lod, slot, idx);
            globalLodCounts[lod]++;
            continue;
          }

          if (enableFrustumCull) {
            _tmpSphere.center.set(sr.posX[idx], sr.posY[idx] + 4.5, sr.posZ[idx]);
            if (!_frustum.intersectsSphere(_tmpSphere)) continue;
          }

          const dx = sr.posX[idx] - cx;
          const dy = sr.posY[idx] - cy;
          const dz = sr.posZ[idx] - cz;
          const d2 = dx * dx + dy * dy + dz * dz;

          let distLod = 5;
          if (d2 < d0Sq) distLod = 0;
          else if (d2 < d1Sq) distLod = 1;
          else if (d2 < d2Sq) distLod = 2;
          else if (d2 < d3Sq) distLod = 3;
          else if (d2 < d4Sq) distLod = 4;

          const lod = heightLod > distLod ? heightLod : distLod;
          const slot = counts[sIdx2][lod]++;
          writeInstance(sr, lod, slot, idx);
          globalLodCounts[lod]++;
        }
      }

      state.culledChunks = culledChunks;
      let totalTris = 0;
      for (let s = 0; s < speciesRuntime.length; s++) {
        const sr = speciesRuntime[s];
        for (let l = 0; l < 6; l++) {
          const cnt = counts[s][l];
          const lm = sr.lodMeshes[l];
          lm.bark.count = cnt;
          lm.bark.visible = cnt > 0;
          lm.bark.instanceMatrix.needsUpdate = true;
          lm.bark.instanceColor.needsUpdate = true;
          if (lm.leaf) {
            lm.leaf.count = cnt;
            lm.leaf.visible = cnt > 0;
            lm.leaf.instanceMatrix.needsUpdate = true;
            lm.leaf.instanceColor.needsUpdate = true;
          }
          if (lm.fruit) {
            lm.fruit.count = cnt;
            lm.fruit.visible = cnt > 0;
            lm.fruit.instanceMatrix.needsUpdate = true;
          }
          totalTris += cnt * lm.trisPerTree;
        }
      }

      state.lodCounts = globalLodCounts;
      state.activeTrees = globalLodCounts[0] + globalLodCounts[1] + globalLodCounts[2] + globalLodCounts[3] + globalLodCounts[4] + globalLodCounts[5];
      state.treeTriangles = Math.round(totalTris);
    }

    state.updateLOD = updateLOD;
    updateLOD(new THREE.Vector3(35, 35, 55), new THREE.Vector3(-0.5, -0.4, -0.7), true);
    activePlanetForest = state;
    return state;
  }

  function clearActiveOptimizedForest() {
    activePlanetForest = null;
  }

  function setForcedTreeLOD(lod) {
    if (lod === null || lod === undefined || lod === 'auto') {
      forcedTreeLodGlobal = null;
    } else {
      const n = Number(lod);
      forcedTreeLodGlobal = (Number.isFinite(n) && n >= 0 && n <= 5) ? Math.round(n) : null;
    }
    if (activePlanetForest && activePlanetForest.updateLOD) {
      activePlanetForest.updateLOD(
        new THREE.Vector3(activePlanetForest.lastCamX, activePlanetForest.lastCamY, activePlanetForest.lastCamZ),
        new THREE.Vector3(activePlanetForest.lastDirX, 0, activePlanetForest.lastDirZ),
        true,
        activePlanetForest.lastCamera
      );
    }
    return forcedTreeLodGlobal;
  }

  function getPlanetLodConfig() {
    return {
      h0: planetLodConfig.h0,
      h1: planetLodConfig.h1,
      h2: planetLodConfig.h2,
      h3: planetLodConfig.h3,
      h4: planetLodConfig.h4,
      distScale: planetLodConfig.distScale,
    };
  }

  function setPlanetLodConfig(next) {
    if (!next) return getPlanetLodConfig();
    let h0 = next.h0 != null ? Math.round(Number(next.h0)) : planetLodConfig.h0;
    let h1 = next.h1 != null ? Math.round(Number(next.h1)) : planetLodConfig.h1;
    let h2 = next.h2 != null ? Math.round(Number(next.h2)) : planetLodConfig.h2;
    let h3 = next.h3 != null ? Math.round(Number(next.h3)) : planetLodConfig.h3;
    let h4 = next.h4 != null ? Math.round(Number(next.h4)) : planetLodConfig.h4;
    let ds = next.distScale != null ? Number(next.distScale) : planetLodConfig.distScale;

    if (!Number.isFinite(h0)) h0 = 80;
    if (!Number.isFinite(h1)) h1 = 180;
    if (!Number.isFinite(h2)) h2 = 360;
    if (!Number.isFinite(h3)) h3 = 750;
    if (!Number.isFinite(h4)) h4 = 1800;
    if (!Number.isFinite(ds)) ds = 1.8;

    h0 = Math.max(10, Math.min(300, h0));
    h1 = Math.max(h0 + 20, Math.min(800, h1));
    h2 = Math.max(h1 + 30, Math.min(1600, h2));
    h3 = Math.max(h2 + 50, Math.min(3000, h3));
    h4 = Math.max(h3 + 100, Math.min(5000, h4));
    ds = Math.max(1.0, Math.min(3.5, Math.round(ds * 10) / 10));

    planetLodConfig.h0 = h0;
    planetLodConfig.h1 = h1;
    planetLodConfig.h2 = h2;
    planetLodConfig.h3 = h3;
    planetLodConfig.h4 = h4;
    planetLodConfig.distScale = ds;

    if (activePlanetForest && activePlanetForest.updateLOD && Number.isFinite(activePlanetForest.lastCamX)) {
      activePlanetForest.updateLOD(
        new THREE.Vector3(activePlanetForest.lastCamX, activePlanetForest.lastCamY, activePlanetForest.lastCamZ),
        new THREE.Vector3(activePlanetForest.lastDirX, 0, activePlanetForest.lastDirZ),
        true,
        activePlanetForest.lastCamera
      );
    }
    return getPlanetLodConfig();
  }

  function getPlanetForestStats() {
    if (!activePlanetForest) return null;
    return {
      totalTrees: activePlanetForest.totalTrees,
      activeTrees: activePlanetForest.activeTrees,
      lodCounts: activePlanetForest.lodCounts.slice(),
      treeTriangles: activePlanetForest.treeTriangles,
      forcedLod: activePlanetForest.forcedLod,
      heightLod: activePlanetForest.heightLod,
      culledChunks: activePlanetForest.culledChunks,
      totalChunks: activePlanetForest.totalChunks,
      lodConfig: getPlanetLodConfig(),
    };
  }

  function setMegaGrassNoiseMode(modeIndex) {
    const idx = Math.max(0, Math.min(NOISE_MODES.length - 1, Math.round(Number(modeIndex) || 0)));
    currentNoiseMode = idx;
    if (sharedGrassUniforms) sharedGrassUniforms.uNoiseMode.value = idx;
    sharedNoiseModeUniform.value = idx;
    active3DGrassMeshes.forEach((m) => { if (m) m.visible = (idx === 3 || idx === 5); });
    return NOISE_MODES[idx];
  }

  function getMegaGrassNoiseMode() {
    return NOISE_MODES[currentNoiseMode];
  }

  function updateMegaGrassWind(timeSec, focusTarget, cameraPos, cameraDir, cameraObj, forceLodRefresh) {
    sharedWindUniform.value = timeSec;
    if (focusTarget) {
      sharedFocusUniform.value.set(focusTarget.x || 0, focusTarget.z || 0);
    }
    if (activePlanetForest && activePlanetForest.updateLOD && cameraPos) {
      activePlanetForest.updateLOD(cameraPos, cameraDir, !!forceLodRefresh, cameraObj);
    }
  }

  function pushTriUp(indices, pos, a, b, c) {
    const ax = pos[a * 3], az = pos[a * 3 + 2];
    const bx = pos[b * 3], bz = pos[b * 3 + 2];
    const cx = pos[c * 3], cz = pos[c * 3 + 2];
    const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (crossY >= 0) indices.push(a, b, c);
    else indices.push(a, c, b);
  }

  function buildClipmapRingGeometry(ringIndex, N, R_outer) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    const nTmp = [0, 1, 0];

    const step = (2 * R_outer) / N;
    const q = N / 4;
    const q3 = (3 * N) / 4;
    const isHollow = ringIndex > 0;

    const gridIdx = new Int32Array((N + 1) * (N + 1));
    gridIdx.fill(-1);

    function addVertex(x, z) {
      const id = positions.length / 3;
      positions.push(x, 0, z);
      normals.push(0, 1, 0);
      uvs.push(x * 0.01, z * 0.01);
      return id;
    }

    function getGridVert(i, j) {
      const slot = j * (N + 1) + i;
      if (gridIdx[slot] !== -1) return gridIdx[slot];
      const x = -R_outer + i * step;
      const z = -R_outer + j * step;
      const id = addVertex(x, z);
      gridIdx[slot] = id;
      return id;
    }

    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        if (isHollow && i >= q && i < q3 && j >= q && j < q3) continue;

        const v00 = getGridVert(i, j);
        const v10 = getGridVert(i + 1, j);
        const v11 = getGridVert(i + 1, j + 1);
        const v01 = getGridVert(i, j + 1);

        const onInnerTop    = isHollow && j === q - 1 && i >= q && i < q3;
        const onInnerBottom = isHollow && j === q3    && i >= q && i < q3;
        const onInnerLeft   = isHollow && i === q - 1 && j >= q && j < q3;
        const onInnerRight  = isHollow && i === q3    && j >= q && j < q3;

        if (onInnerTop) {
          const vMid = addVertex(-R_outer + (i + 0.5) * step, -R_outer + (j + 1) * step);
          pushTriUp(indices, positions, v01, vMid, v00);
          pushTriUp(indices, positions, vMid, v10, v00);
          pushTriUp(indices, positions, vMid, v11, v10);
        } else if (onInnerBottom) {
          const vMid = addVertex(-R_outer + (i + 0.5) * step, -R_outer + j * step);
          pushTriUp(indices, positions, v00, v01, vMid);
          pushTriUp(indices, positions, vMid, v01, v11);
          pushTriUp(indices, positions, vMid, v11, v10);
        } else if (onInnerLeft) {
          const vMid = addVertex(-R_outer + (i + 1) * step, -R_outer + (j + 0.5) * step);
          pushTriUp(indices, positions, v10, v00, vMid);
          pushTriUp(indices, positions, vMid, v00, v01);
          pushTriUp(indices, positions, vMid, v01, v11);
        } else if (onInnerRight) {
          const vMid = addVertex(-R_outer + i * step, -R_outer + (j + 0.5) * step);
          pushTriUp(indices, positions, v00, vMid, v10);
          pushTriUp(indices, positions, vMid, v11, v10);
          pushTriUp(indices, positions, vMid, v01, v11);
        } else {
          pushTriUp(indices, positions, v00, v01, v10);
          pushTriUp(indices, positions, v10, v01, v11);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeBoundingSphere();
    return geo;
  }

  function createMegaGrassland20km(mats, opts) {
    const o = Object.assign({ detail: 'high' }, opts || {});
    const N = o.detail === 'low' ? 12 : (o.detail === 'medium' ? 24 : 48);
    const mat = getMegaGrassMaterial();
    const root = new THREE.Group();
    root.name = 'MegaGrassland20km';

    const ringRadii = [312.5, 625, 1250, 2500, 5000, 10000];
    let totalTris = 0;

    for (let r = 0; r < ringRadii.length; r++) {
      const geo = buildClipmapRingGeometry(r, N, ringRadii[r]);
      totalTris += geo.index.count / 3;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `GrassLODRing_${r}_${ringRadii[r]}m`;
      mesh.receiveShadow = r === 0;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.userData.isDynamic = true;
      root.add(mesh);
    }

    root.userData.isMegaTerrain = true;
    root.userData.terrainSize = 20000;
    root.userData.lodRings = ringRadii.length;
    root.userData.ringTriangles = Math.round(totalTris);

    return window.MedievalAssets.finalizeAsset(root, {
      id: 'mega_grassland_20km',
      name: '20km 主流游戏草地实验室 (V3.6)',
      category: 'terrain',
      detail: o.detail,
    });
  }

  function createMegaGrasslandStressScene(mats, opts) {
    const o = Object.assign({ detail: 'high' }, opts || {});
    const root = new THREE.Group();
    const terrain = createMegaGrassland20km(mats, { detail: o.detail });
    root.add(terrain);

    const grass3D = createInstanced3DGrassField();
    root.add(grass3D);

    // V3.6 Ecological 3D Nature Props (Toroidal GPU Instancing, only +5 DrawCalls total!)
    const flowers3D = createInstanced3DWildflowers();
    const shrubs3D  = createInstanced3DShrubs();
    const rocks3D   = createInstanced3DRocks();
    const planetForest = createPlanetForest20km();
    root.add(flowers3D);
    root.add(shrubs3D);
    root.add(rocks3D);
    if (planetForest && planetForest.group) root.add(planetForest.group);

    const A = window.MedievalAssets;
    if (A.createCornerMansardBuilding) {
      const refGroup = new THREE.Group();
      const b1 = A.createCornerMansardBuilding(mats, { angleDeg: 90, roofStyle: 'orange', detail: 'medium', showStreetGuide: false });
      b1.position.set(-14, 0, -14);
      refGroup.add(b1);
      if (A.createCrossWingCourtyardBuilding) {
        const b2 = A.createCrossWingCourtyardBuilding(mats, { angleDeg: 90, roofStyle: 'orange_warm', detail: 'medium', showStreetGuide: false });
        b2.position.set(16, 0, 12);
        refGroup.add(b2);
      }
      if (A.createWhiteGothicCathedral) {
        const cath = A.createWhiteGothicCathedral(mats, { detail: 'medium', scale: 1.0 });
        cath.position.set(0, 0, -36);
        refGroup.add(cath);
      }
      root.add(refGroup);
    }

    return {
      group: root,
      terrain,
      grass3D,
      planetForest,
      updateVehicles: (t, target, camPos, camDir, camObj, forceLod) => updateMegaGrassWind(t, target, camPos, camDir, camObj, forceLod),
      stats: {
        scene: 'grass20km',
        sizeKm: 20,
        lodRings: 5,
        triangles: terrain.userData.ringTriangles,
      },
    };
  }

  window.MedievalAssets.MEGA_GRASS_NOISE_MODES = NOISE_MODES;
  window.MedievalAssets.setMegaGrassNoiseMode = setMegaGrassNoiseMode;
  window.MedievalAssets.getMegaGrassNoiseMode = getMegaGrassNoiseMode;
  window.MedievalAssets.updateMegaGrassWind = updateMegaGrassWind;
  window.MedievalAssets.updateMegaGrassFocus = (x, z) => { sharedFocusUniform.value.set(x || 0, z || 0); };
  window.MedievalAssets.sampleMegaGrassHeight = sampleMegaGrassHeight;
  window.MedievalAssets.getMegaGrassMaterial = getMegaGrassMaterial;
  window.MedievalAssets.createUnifiedGrassMaterial = createUnifiedGrassMaterial;
  window.MedievalAssets.evalMegaDirtRoadJS = evalMegaDirtRoadJS;
  window.MedievalAssets.createMegaGrassland20km = createMegaGrassland20km;
  window.MedievalAssets.createMegaGrasslandStressScene = createMegaGrasslandStressScene;
  window.MedievalAssets.getPlanetForestStats = getPlanetForestStats;
  window.MedievalAssets.getPlanetLodConfig = getPlanetLodConfig;
  window.MedievalAssets.setPlanetLodConfig = setPlanetLodConfig;
  window.MedievalAssets.setForcedTreeLOD = setForcedTreeLOD;
  window.MedievalAssets.createOptimizedLodForest = createOptimizedLodForest;
  window.MedievalAssets.clearActiveOptimizedForest = clearActiveOptimizedForest;
})();
