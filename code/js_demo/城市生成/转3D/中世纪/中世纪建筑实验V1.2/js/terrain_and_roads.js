// terrain_and_roads.js (V1.2)
// Stylized Painterly Terrain & Road Asset Suite for Medieval Cities & Tensor-Field Pipelines
// Exports:
// - Seamless procedural textures: createNoisyGrassTexture, createDirtRoadTexture, createFlagstonePathTexture
// - Standard 3D modular builders (with LOD0/LOD1/LOD2):
//   createNoisyGrassPatch, createDirtRoadSegment, createFlagstonePathSegment,
//   createRoadJunctionDiorama, createRoadsideLantern, createStylizedShrub

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  // --- Periodic 2D Value Noise & Multi-Octave FBM (Seamless Tileable) ---
  function hash2D(ix, iy, seed) {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    h = (h ^ (h >>> 13)) | 0;
    h = Math.imul(h, 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function smoothstep(t) {
    return t * t * (3 - 2 * t);
  }

  function periodicNoise2D(x, y, periodX, periodY, seed) {
    const px = Math.max(1, Math.round(periodX));
    const py = Math.max(1, Math.round(periodY));
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smoothstep(x - x0);
    const fy = smoothstep(y - y0);

    const ix0 = ((x0 % px) + px) % px;
    const iy0 = ((y0 % py) + py) % py;
    const ix1 = (ix0 + 1) % px;
    const iy1 = (iy0 + 1) % py;

    const v00 = hash2D(ix0, iy0, seed);
    const v10 = hash2D(ix1, iy0, seed);
    const v01 = hash2D(ix0, iy1, seed);
    const v11 = hash2D(ix1, iy1, seed);

    const nx0 = v00 + (v10 - v00) * fx;
    const nx1 = v01 + (v11 - v01) * fx;
    return nx0 + (nx1 - nx0) * fy;
  }

  function tileableFBM(u, v, baseFreqX, baseFreqY, octaves, seed) {
    let val = 0;
    let amp = 0.5;
    let norm = 0;
    let fx = baseFreqX;
    let fy = baseFreqY;
    for (let o = 0; o < octaves; o++) {
      val += amp * periodicNoise2D(u * fx, v * fy, fx, fy, seed + o * 97);
      norm += amp;
      amp *= 0.5;
      fx *= 2;
      fy *= 2;
    }
    return val / norm;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRGB(c1, c2, t) {
    const k = Math.max(0, Math.min(1, t));
    return [
      Math.round(lerp(c1[0], c2[0], k)),
      Math.round(lerp(c1[1], c2[1], k)),
      Math.round(lerp(c1[2], c2[2], k)),
    ];
  }

  // Cached texture store
  const texCache = {};

  // =========================================================================
  // 1. Seamless Multi-Frequency Noisy Painterly Grass Texture
  // =========================================================================
  function createNoisyGrassTexture(opts) {
    const o = Object.assign({ size: 512, seed: 301, repeatX: 1, repeatY: 1 }, opts || {});
    const cacheKey = `grass_${o.size}_${o.seed}`;
    let baseTex = texCache[cacheKey];

    if (!baseTex) {
      const S = o.size;
      const canvas = document.createElement('canvas');
      canvas.width = S;
      canvas.height = S;
      const ctx = canvas.getContext('2d');
      const img = ctx.createImageData(S, S);
      const data = img.data;

      // Reference palette: warm sunlit yellow-green, fresh meadow green, lush mid-deep green, cool shadow teal-green
      const colShadow = [70, 126, 72];     // #467e48
      const colDeep = [85, 146, 70];       // #559246
      const colMid = [116, 174, 80];       // #74ae50
      const colWarm = [156, 202, 98];      // #9cca62

      for (let y = 0; y < S; y++) {
        const v = y / S;
        for (let x = 0; x < S; x++) {
          const u = x / S;
          // Macro biome/sunlight patch noise (low frequency)
          const nMacro = tileableFBM(u, v, 3, 3, 4, o.seed);
          // Secondary painterly blotch noise
          const nMid = tileableFBM(u + 0.37, v + 0.19, 7, 7, 3, o.seed + 31);
          // Fine grass grain
          const nFine = tileableFBM(u, v, 24, 24, 2, o.seed + 77);

          const blend = nMacro * 0.62 + nMid * 0.28 + nFine * 0.10;
          let rgb;
          if (blend < 0.36) {
            rgb = lerpRGB(colShadow, colDeep, blend / 0.36);
          } else if (blend < 0.62) {
            rgb = lerpRGB(colDeep, colMid, (blend - 0.36) / 0.26);
          } else {
            rgb = lerpRGB(colMid, colWarm, (blend - 0.62) / 0.38);
          }

          // Subtle micro brightness jitter
          const micro = (nFine - 0.5) * 14;
          const idx = (y * S + x) * 4;
          data[idx] = Math.max(0, Math.min(255, rgb[0] + micro));
          data[idx + 1] = Math.max(0, Math.min(255, rgb[1] + micro));
          data[idx + 2] = Math.max(0, Math.min(255, rgb[2] + micro * 0.7));
          data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);

      // Hand-painted directional grass-blade tufts (wrapped seamlessly across borders)
      const rand = window.MedievalAssets.mulberry32(o.seed + 512);
      const tuftCount = Math.round((S * S) / 420);
      ctx.lineCap = 'round';
      for (let i = 0; i < tuftCount; i++) {
        const cx = rand() * S;
        const cy = rand() * S;
        const light = rand() > 0.45;
        const blades = 2 + Math.floor(rand() * 3);
        ctx.strokeStyle = light ? 'rgba(176, 218, 114, 0.30)' : 'rgba(54, 102, 56, 0.26)';
        ctx.lineWidth = 1.1 + rand() * 1.1;

        for (let ox = -S; ox <= S; ox += S) {
          for (let oy = -S; oy <= S; oy += S) {
            const x = cx + ox;
            const y = cy + oy;
            if (x < -16 || x > S + 16 || y < -16 || y > S + 16) continue;
            for (let b = 0; b < blades; b++) {
              const lean = (b - (blades - 1) * 0.5) * 3.8 + (rand() - 0.5) * 2.2;
              const h = 5 + rand() * 6;
              ctx.beginPath();
              ctx.moveTo(x + (b - 1) * 1.4, y);
              ctx.quadraticCurveTo(x + lean * 0.5, y - h * 0.6, x + lean, y - h);
              ctx.stroke();
            }
          }
        }
      }

      // Sparse tiny stylized meadow flowers (warm ivory & soft buttercup)
      const flowerCount = Math.round((S * S) / 7000);
      for (let i = 0; i < flowerCount; i++) {
        const fx = rand() * S;
        const fy = rand() * S;
        const r = 1.1 + rand() * 1.2;
        ctx.fillStyle = rand() > 0.35 ? 'rgba(248, 245, 224, 0.85)' : 'rgba(245, 222, 118, 0.85)';
        ctx.beginPath();
        ctx.arc(fx, fy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      baseTex = new THREE.CanvasTexture(canvas);
      baseTex.wrapS = THREE.RepeatWrapping;
      baseTex.wrapT = THREE.RepeatWrapping;
      baseTex.anisotropy = 4;
      if (THREE.sRGBEncoding) baseTex.encoding = THREE.sRGBEncoding;
      texCache[cacheKey] = baseTex;
    }

    if (o.repeatX === 1 && o.repeatY === 1) return baseTex;
    const cloned = baseTex.clone();
    cloned.needsUpdate = true;
    cloned.repeat.set(o.repeatX, o.repeatY);
    return cloned;
  }

  // =========================================================================
  // 2. Seamless Feathered-Edge Dirt Road Texture (Tileable along V, Alpha-Feathered along U)
  // =========================================================================
  function createDirtRoadTexture(opts) {
    const o = Object.assign({ width: 512, height: 512, seed: 407, roundEnds: false }, opts || {});
    const cacheKey = `dirt_${o.width}_${o.height}_${o.seed}_${o.roundEnds ? 1 : 0}`;
    if (texCache[cacheKey]) return texCache[cacheKey];

    const W = o.width;
    const H = o.height;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    const data = img.data;

    const colCenter = [223, 200, 174];   // #dfc8ae warm creamy sandy center
    const colMid = [205, 177, 148];      // #cdb194 compacted earth
    const colShoulder = [184, 152, 122]; // #b8987a slightly darker dusty shoulder

    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const dist = Math.abs(u - 0.5) * 2.0; // 0 at center, 1 at left/right border

        // Multi-scale noise for natural dirt mottling
        const nLow = tileableFBM(u, v, 3, 4, 4, o.seed);
        const nDetail = tileableFBM(u + 0.21, v + 0.53, 10, 12, 3, o.seed + 59);
        // Subtle twin wheel-wear ruts around dist ~ 0.36
        const rutDist = Math.abs(dist - 0.36);
        const rutFactor = Math.max(0, 1 - rutDist / 0.14);

        let rgb = lerpRGB(colCenter, colMid, Math.min(1, dist * 1.15));
        rgb = lerpRGB(rgb, colShoulder, Math.max(0, (dist - 0.55) / 0.45));

        // Apply gentle noise & wheel-rut shading
        const shade = (nLow - 0.5) * 22 + (nDetail - 0.5) * 12 - rutFactor * 10;

        // Organic wispy grass-blade edge mask along U (tileable in V!)
        const edgeWobble = (tileableFBM(0.15, v, 1, 6, 3, o.seed + (u < 0.5 ? 11 : 23)) - 0.5) * 0.16;
        const bladeJagged = (tileableFBM(u * 1.5, v, 6, 32, 2, o.seed + 91) - 0.5) * 0.10;
        const edgeCoord = dist + edgeWobble + bladeJagged;

        let alpha = 255;
        if (edgeCoord > 0.78) {
          const fade = 1 - (edgeCoord - 0.78) / 0.15;
          alpha = Math.max(0, Math.min(255, Math.round(fade * 255)));
        }
        if (o.roundEnds) {
          const vDist = Math.abs(v - 0.5) * 2.0;
          const vEdge = vDist + edgeWobble * 0.6;
          if (vEdge > 0.84) {
            const vFade = Math.max(0, 1 - (vEdge - 0.84) / 0.13);
            alpha = Math.round(alpha * vFade);
          }
        }

        const idx = (y * W + x) * 4;
        data[idx] = Math.max(0, Math.min(255, rgb[0] + shade));
        data[idx + 1] = Math.max(0, Math.min(255, rgb[1] + shade * 0.94));
        data[idx + 2] = Math.max(0, Math.min(255, rgb[2] + shade * 0.85));
        data[idx + 3] = alpha;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Scatter tiny warm pebbles & subtle soil flecks near shoulders
    const rand = window.MedievalAssets.mulberry32(o.seed + 888);
    for (let i = 0; i < 160; i++) {
      const side = rand() > 0.5 ? 1 : -1;
      const u = 0.5 + side * (0.24 + rand() * 0.17);
      const px = u * W;
      const py = rand() * H;
      const rx = 1.6 + rand() * 3.0;
      const ry = 1.2 + rand() * 2.4;
      ctx.fillStyle = rand() > 0.45 ? 'rgba(176, 166, 152, 0.55)' : 'rgba(150, 122, 95, 0.40)';
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    texCache[cacheKey] = tex;
    return tex;
  }

  // =========================================================================
  // 3. Seamless Procedural Flagstone Path Texture (for LOD2 & City Ribbons)
  // =========================================================================
  function createFlagstonePathTexture(opts) {
    const o = Object.assign({ width: 512, height: 512, seed: 519 }, opts || {});
    const cacheKey = `flagstone_${o.width}_${o.height}_${o.seed}`;
    if (texCache[cacheKey]) return texCache[cacheKey];

    const W = o.width;
    const H = o.height;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const rand = window.MedievalAssets.mulberry32(o.seed);

    // 1. Warm sandy grout underlay with soft feathered edges
    const groutGrad = ctx.createLinearGradient(0, 0, W, 0);
    groutGrad.addColorStop(0.0, 'rgba(208, 180, 148, 0)');
    groutGrad.addColorStop(0.14, 'rgba(208, 180, 148, 0.92)');
    groutGrad.addColorStop(0.50, 'rgba(218, 192, 160, 0.98)');
    groutGrad.addColorStop(0.86, 'rgba(208, 180, 148, 0.92)');
    groutGrad.addColorStop(1.0, 'rgba(208, 180, 148, 0)');
    ctx.fillStyle = groutGrad;
    ctx.fillRect(0, 0, W, H);

    // 2. Irregular organic polygonal flagstones (tiled seamlessly vertically!)
    const cols = 3;
    const rows = 8;
    const cellW = (W * 0.72) / cols;
    const cellH = H / rows;
    const startX = W * 0.14;
    const stonePalette = ['#d5cec2', '#c8c0b4', '#dfd8cc', '#beb5a8', '#cfc5b5', '#d9d0c2'];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Organic edge variation: occasionally skip or inset outer stones
        const isEdge = c === 0 || c === cols - 1;
        const cx = startX + (c + 0.5) * cellW + (rand() - 0.5) * cellW * 0.34;
        const cy = (r + 0.5) * cellH + (rand() - 0.5) * cellH * 0.28;
        const rx = cellW * (isEdge ? (0.45 + rand() * 0.14) : (0.51 + rand() * 0.13));
        const ry = cellH * (0.47 + rand() * 0.13);
        const sides = 5 + Math.floor(rand() * 3);
        const baseAng = rand() * Math.PI * 2;

        const pts = [];
        for (let s = 0; s < sides; s++) {
          const a = baseAng + (s / sides) * Math.PI * 2 + (rand() - 0.5) * 0.28;
          const radScale = 0.80 + rand() * 0.26;
          pts.push([Math.cos(a) * rx * radScale, Math.sin(a) * ry * radScale]);
        }

        const fillCol = stonePalette[Math.floor(rand() * stonePalette.length)];
        // Draw wrapped vertically so V-tiling is 100% seamless
        for (let oy = -H; oy <= H; oy += H) {
          const py = cy + oy;
          if (py < -cellH || py > H + cellH) continue;

          // Subtle drop shadow in grout
          ctx.beginPath();
          pts.forEach(([dx, dy], idx) => {
            if (idx === 0) ctx.moveTo(cx + dx + 2, py + dy + 3);
            else ctx.lineTo(cx + dx + 2, py + dy + 3);
          });
          ctx.closePath();
          ctx.fillStyle = 'rgba(104, 84, 66, 0.38)';
          ctx.fill();

          // Main stone body
          ctx.beginPath();
          pts.forEach(([dx, dy], idx) => {
            if (idx === 0) ctx.moveTo(cx + dx, py + dy);
            else ctx.lineTo(cx + dx, py + dy);
          });
          ctx.closePath();
          ctx.fillStyle = fillCol;
          ctx.fill();

          // Warm top-left highlight bevel & darker outline
          ctx.strokeStyle = 'rgba(118, 102, 86, 0.58)';
          ctx.lineWidth = 2.0;
          ctx.stroke();

          ctx.beginPath();
          pts.forEach(([dx, dy], idx) => {
            if (idx === 0) ctx.moveTo(cx + dx * 0.78 - 1, py + dy * 0.78 - 1);
            else ctx.lineTo(cx + dx * 0.78 - 1, py + dy * 0.78 - 1);
          });
          ctx.closePath();
          ctx.fillStyle = 'rgba(255, 250, 240, 0.16)';
          ctx.fill();
        }
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    texCache[cacheKey] = tex;
    return tex;
  }

  // =========================================================================
  // Shared Helper: Merge Colored Geometries (with sRGB -> Linear conversion!)
  // =========================================================================
  function mergeVertexColoredGeos(items) {
    let totalVerts = 0;
    const expanded = [];
    for (let k = 0; k < items.length; k++) {
      let g = items[k].geo;
      if (g.index) g = g.toNonIndexed();
      g.computeVertexNormals();
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      expanded.push({ pos, norm, col: items[k].color, count: pos.count });
      totalVerts += pos.count;
    }

    const posArr = new Float32Array(totalVerts * 3);
    const normArr = new Float32Array(totalVerts * 3);
    const colArr = new Float32Array(totalVerts * 3);

    let offset = 0;
    for (let k = 0; k < expanded.length; k++) {
      const e = expanded[k];
      for (let i = 0; i < e.count; i++) {
        const idx = (offset + i) * 3;
        posArr[idx] = e.pos.getX(i);
        posArr[idx + 1] = e.pos.getY(i);
        posArr[idx + 2] = e.pos.getZ(i);
        normArr[idx] = e.norm.getX(i);
        normArr[idx + 1] = e.norm.getY(i);
        normArr[idx + 2] = e.norm.getZ(i);
        colArr[idx] = e.col.r;
        colArr[idx + 1] = e.col.g;
        colArr[idx + 2] = e.col.b;
      }
      offset += e.count;
    }

    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
    out.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    out.computeBoundingSphere();
    return out;
  }

  let sharedBladeGeo = null;
  let sharedBladeMat = null;
  function getGrassTuftAssets() {
    if (!sharedBladeGeo) {
      // 3-blade stylized grass tuft (only 3 triangles per tuft!)
      const pos = [
        // Center tall blade
        -0.055, 0, 0,   0.055, 0, 0,   0.01, 0.34, 0.04,
        // Left angled blade
        -0.08, 0, 0.03, -0.01, 0, -0.03, -0.15, 0.26, 0.06,
        // Right angled blade
        0.01, 0, -0.02,  0.08, 0, 0.04,  0.14, 0.25, -0.05,
      ];
      sharedBladeGeo = new THREE.BufferGeometry();
      sharedBladeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      sharedBladeGeo.computeVertexNormals();
    }
    if (!sharedBladeMat) {
      sharedBladeMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.90,
        metalness: 0.0,
        side: THREE.DoubleSide,
        flatShading: true,
      });
    }
    return { geo: sharedBladeGeo, mat: sharedBladeMat };
  }

  // Helper: build an InstancedMesh of 3D grass tufts at explicit [{x, y, z, scale, hex}] spots
  function createGrassTuftsInstanced(spots, seed) {
    if (!spots || spots.length === 0) return null;
    const { geo, mat } = getGrassTuftAssets();
    const rand = window.MedievalAssets.mulberry32(seed || 77);
    const inst = new THREE.InstancedMesh(geo, mat, spots.length);
    inst.receiveShadow = true;
    inst.castShadow = false;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const grassHexes = [0x67a748, 0x7ab852, 0x569343, 0x8cc65b, 0x4b8544];

    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      dummy.position.set(s.x, s.y || 0, s.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      const sc = (s.scale || 1.0) * (0.75 + rand() * 0.55);
      dummy.scale.set(sc, sc * (0.85 + rand() * 0.4), sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);

      col.setHex(s.hex || grassHexes[Math.floor(rand() * grassHexes.length)]);
      col.multiplyScalar(0.92 + rand() * 0.16);
      if (col.convertSRGBToLinear) col.convertSRGBToLinear();
      inst.setColorAt(i, col);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    return inst;
  }

  // =========================================================================
  // Helper: Stylized Low-Poly Shrub (matches reference bushes next to flagstone path)
  // =========================================================================
  function createStylizedShrub(opts) {
    const o = Object.assign({ seed: 313, scale: 1.0, detail: 'high' }, opts || {});
    const rand = window.MedievalAssets.mulberry32(o.seed);
    const parts = [];
    const palette = [0x3e7744, 0x4f8d49, 0x62a14f, 0x76b457].map((h) => new THREE.Color(h).convertSRGBToLinear());
    const icoDetail = o.detail === 'high' ? 1 : 0;
    const count = o.detail === 'low' ? 3 : (o.detail === 'medium' ? 5 : 7);

    for (let i = 0; i < count; i++) {
      const ang = (i / Math.max(1, count - 1)) * Math.PI * 2 + rand() * 0.5;
      const dist = i === 0 ? 0 : (0.28 + rand() * 0.38);
      const r = i === 0 ? 0.54 : (0.30 + rand() * 0.22);
      const g = new THREE.IcosahedronGeometry(r, icoDetail);
      g.scale(1.15, 0.78 + rand() * 0.18, 1.12);
      g.rotateY(rand() * Math.PI);
      g.translate(Math.cos(ang) * dist, r * 0.56, Math.sin(ang) * dist);
      const c = palette[Math.floor(rand() * palette.length)].clone().multiplyScalar(0.92 + rand() * 0.16);
      parts.push({ geo: g, color: c });
    }

    const merged = mergeVertexColoredGeos(parts);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.90, flatShading: true });
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const grp = new THREE.Group();
    grp.add(mesh);
    grp.scale.setScalar(o.scale);
    return grp;
  }

  // =========================================================================
  // Helper: Build 3D Beveled Flagstone Mesh along a Path (1 DrawCall!)
  // =========================================================================
  function buildFlagstoneMesh3D(length, width, seed, detail) {
    const rand = window.MedievalAssets.mulberry32(seed || 612);
    const cols = width >= 2.2 ? 3 : 2;
    const rows = Math.max(4, Math.round(length / 0.88));
    const cellW = (width * 0.86) / cols;
    const cellL = length / rows;
    const stoneHexes = [0xd6cfc3, 0xc9c1b5, 0xe0d9cd, 0xbfb6a9, 0xd1c7b8, 0xdcd3c5];
    const parts = [];
    const edgeGrassSpots = [];

    const bevelOn = detail === 'high';
    const stoneDepth = detail === 'high' ? 0.042 : 0.032;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const isEdge = c === 0 || c === cols - 1;
        // Organic edge rhythm: occasionally leave a slight notch on outer edges
        if (isEdge && rand() < 0.14) continue;

        const cx = (c - (cols - 1) * 0.5) * cellW + (rand() - 0.5) * cellW * 0.28;
        const cz = -length * 0.5 + (r + 0.5) * cellL + (rand() - 0.5) * cellL * 0.22;
        const rx = cellW * (isEdge ? (0.44 + rand() * 0.14) : (0.50 + rand() * 0.12));
        const rz = cellL * (0.46 + rand() * 0.13);
        const sides = detail === 'high' ? (5 + Math.floor(rand() * 3)) : 5;
        const baseAng = rand() * Math.PI * 2;

        const shape = new THREE.Shape();
        for (let s = 0; s < sides; s++) {
          const a = baseAng + (s / sides) * Math.PI * 2 + (rand() - 0.5) * 0.24;
          const radMul = 0.78 + rand() * 0.26;
          const px = Math.cos(a) * rx * radMul;
          const py = Math.sin(a) * rz * radMul;
          if (s === 0) shape.moveTo(px, py);
          else shape.lineTo(px, py);
        }
        shape.closePath();

        const g = new THREE.ExtrudeGeometry(shape, {
          depth: stoneDepth,
          bevelEnabled: bevelOn,
          bevelThickness: 0.016,
          bevelSize: 0.022,
          bevelSegments: 1,
          curveSegments: 1,
        });
        g.rotateX(-Math.PI / 2);
        g.translate(cx, 0.014, cz);

        const col = new THREE.Color(stoneHexes[Math.floor(rand() * stoneHexes.length)]).convertSRGBToLinear();
        col.multiplyScalar(0.94 + rand() * 0.12);
        parts.push({ geo: g, color: col });

        if (isEdge) {
          const sideSign = c === 0 ? -1 : 1;
          edgeGrassSpots.push({
            x: cx + sideSign * (rx + 0.16 + rand() * 0.24),
            y: 0.01,
            z: cz + (rand() - 0.5) * 0.45,
            scale: 0.85 + rand() * 0.45,
          });
        }
      }
    }

    const merged = mergeVertexColoredGeos(parts);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
    });
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return { mesh, edgeGrassSpots };
  }

  // =========================================================================
  // Builder 1: Noisy Painterly Grass Patch (10×10m)
  // =========================================================================
  function createNoisyGrassPatch(mats, opts) {
    const o = Object.assign({ width: 10, depth: 10, seed: 301, detail: 'high' }, opts || {});
    const g = new THREE.Group();
    const rand = window.MedievalAssets.mulberry32(o.seed);

    // Subtle terrain mesh with micro-undulation
    const segs = o.detail === 'high' ? 16 : (o.detail === 'medium' ? 8 : 2);
    const planeGeo = new THREE.PlaneGeometry(o.width, o.depth, segs, segs);
    planeGeo.rotateX(-Math.PI / 2);
    const pos = planeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // Zero undulation at outer edges so patches tile cleanly
      const edgeFadeX = Math.max(0, 1 - Math.pow(Math.abs(x) / (o.width * 0.5), 4));
      const edgeFadeZ = Math.max(0, 1 - Math.pow(Math.abs(z) / (o.depth * 0.5), 4));
      const h = Math.max(0, tileableFBM((x / o.width) + 0.5, (z / o.depth) + 0.5, 2, 2, 3, o.seed) - 0.25) * 0.28 * edgeFadeX * edgeFadeZ;
      pos.setY(i, h);
    }
    planeGeo.computeVertexNormals();

    const grassTex = createNoisyGrassTexture({ size: 512, seed: o.seed, repeatX: 2, repeatY: 2 });
    const groundMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.94,
      metalness: 0.0,
    });
    const SLAB_H = 0.22;
    const terrain = new THREE.Mesh(planeGeo, groundMat);
    terrain.position.y = SLAB_H;
    terrain.receiveShadow = true;
    g.add(terrain);

    // Clean soil diorama slab (y=0..SLAB_H) so zero Z-fighting with catalog plinth
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(o.width, SLAB_H - 0.01, o.depth),
      new THREE.MeshStandardMaterial({ color: 0x6f553b, roughness: 0.96 })
    );
    base.position.y = (SLAB_H - 0.01) * 0.5;
    base.receiveShadow = true;
    g.add(base);

    // 3D stylized grass tufts (LOD0: 140, LOD1: 55, LOD2: 0)
    const tuftCount = o.detail === 'high' ? 140 : (o.detail === 'medium' ? 55 : 0);
    if (tuftCount > 0) {
      const spots = [];
      for (let i = 0; i < tuftCount; i++) {
        const x = (rand() - 0.5) * (o.width - 0.6);
        const z = (rand() - 0.5) * (o.depth - 0.6);
        spots.push({ x, y: SLAB_H + 0.01, z, scale: 0.95 + rand() * 0.45 });
      }
      g.add(createGrassTuftsInstanced(spots, o.seed + 19));
    }

    // Tiny wildflower accents & 1-2 stylized shrubs on LOD0/LOD1
    if (o.detail !== 'low') {
      const flowerCount = o.detail === 'high' ? 28 : 12;
      const flGeo = new THREE.OctahedronGeometry(0.065, 0);
      const flMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true });
      const flInst = new THREE.InstancedMesh(flGeo, flMat, flowerCount);
      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      for (let i = 0; i < flowerCount; i++) {
        dummy.position.set((rand() - 0.5) * (o.width - 1.0), SLAB_H + 0.12, (rand() - 0.5) * (o.depth - 1.0));
        dummy.scale.set(1, 0.6, 1);
        dummy.updateMatrix();
        flInst.setMatrixAt(i, dummy.matrix);
        col.setHex(rand() > 0.35 ? 0xfaf5dc : 0xf4dc74).convertSRGBToLinear();
        flInst.setColorAt(i, col);
      }
      flInst.instanceMatrix.needsUpdate = true;
      if (flInst.instanceColor) flInst.instanceColor.needsUpdate = true;
      g.add(flInst);

      const shrub = createStylizedShrub({ seed: o.seed + 7, scale: 0.95, detail: o.detail });
      shrub.position.set(o.width * 0.30, SLAB_H, -o.depth * 0.28);
      g.add(shrub);
    }

    return window.MedievalAssets.finalizeAsset(g, {
      assetId: 'ground_noisy_grass',
      category: 'terrain',
      detail: o.detail,
      footprint: { w: o.width, d: o.depth, h: 1.0 },
    });
  }

  // =========================================================================
  // Builder 2: Feathered Dirt Road Segment (12×4.5m on Grass Swatch)
  // =========================================================================
  function createDirtRoadSegment(mats, opts) {
    const o = Object.assign({ length: 12, width: 4.5, padWidth: 9.0, seed: 407, detail: 'high', withGrassBase: true, roundEnds: false }, opts || {});
    const g = new THREE.Group();
    const rand = window.MedievalAssets.mulberry32(o.seed);

    const yOff = o.withGrassBase ? 0.20 : 0.0;
    if (o.withGrassBase) {
      const grassTex = createNoisyGrassTexture({ size: 512, seed: 301, repeatX: 2, repeatY: 2 });
      const pad = new THREE.Mesh(
        new THREE.PlaneGeometry(o.padWidth, o.length),
        new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.94 })
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = yOff;
      pad.receiveShadow = true;
      g.add(pad);

      const skirt = new THREE.Mesh(
        new THREE.BoxGeometry(o.padWidth, yOff - 0.01, o.length),
        new THREE.MeshStandardMaterial({ color: 0x6f553b, roughness: 0.96 })
      );
      skirt.position.y = (yOff - 0.01) * 0.5;
      g.add(skirt);
    }

    // Main feathered dirt road ribbon (ready for tensor-field spline UVs!)
    const dirtTex = createDirtRoadTexture({ width: 512, height: 512, seed: o.seed, roundEnds: o.roundEnds });
    const dirtMat = new THREE.MeshStandardMaterial({
      map: dirtTex,
      transparent: true,
      roughness: 0.95,
      metalness: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(o.width * 1.24, o.length), dirtMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.y = yOff + 0.015;
    roadMesh.receiveShadow = true;
    g.add(roadMesh);

    // 3D edge grass tufts biting softly into road shoulders
    const edgeTufts = o.detail === 'high' ? 76 : (o.detail === 'medium' ? 32 : 0);
    if (edgeTufts > 0) {
      const spots = [];
      for (let i = 0; i < edgeTufts; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (o.width * 0.44 + rand() * 0.72);
        const z = (rand() - 0.5) * (o.length - 0.6);
        spots.push({ x, y: yOff + 0.01, z, scale: 0.85 + rand() * 0.45 });
      }
      g.add(createGrassTuftsInstanced(spots, o.seed + 33));
    }

    // Small rounded roadside pebbles (matching the pale smooth stones in reference)
    if (o.detail !== 'low') {
      const pebbleCount = o.detail === 'high' ? 14 : 6;
      const pebGeo = new THREE.DodecahedronGeometry(0.14, 0);
      const pebMat = new THREE.MeshStandardMaterial({ color: 0xcbc4b8, roughness: 0.88, flatShading: true });
      const pebInst = new THREE.InstancedMesh(pebGeo, pebMat, pebbleCount);
      pebInst.castShadow = true;
      pebInst.receiveShadow = true;
      const dummy = new THREE.Object3D();
      for (let i = 0; i < pebbleCount; i++) {
        const side = rand() > 0.5 ? 1 : -1;
        dummy.position.set(
          side * (o.width * 0.34 + rand() * 0.55),
          yOff + 0.04,
          (rand() - 0.5) * (o.length - 1.0)
        );
        dummy.rotation.set(rand(), rand() * Math.PI, rand());
        const sc = 0.65 + rand() * 1.05;
        dummy.scale.set(sc * 1.2, sc * 0.48, sc * 1.0);
        dummy.updateMatrix();
        pebInst.setMatrixAt(i, dummy.matrix);
      }
      pebInst.instanceMatrix.needsUpdate = true;
      g.add(pebInst);
    }

    return window.MedievalAssets.finalizeAsset(g, {
      assetId: 'road_dirt',
      category: 'terrain',
      detail: o.detail,
      footprint: { w: o.withGrassBase ? o.padWidth : o.width, d: o.length, h: 0.4 },
    });
  }

  // =========================================================================
  // Builder 3: Irregular Flagstone Path Segment (10×2.6m)
  // =========================================================================
  function createFlagstonePathSegment(mats, opts) {
    const o = Object.assign({ length: 10, width: 2.5, padWidth: 6.4, seed: 519, detail: 'high', withGrassBase: true }, opts || {});
    const g = new THREE.Group();

    const yOff = o.withGrassBase ? 0.20 : 0.0;
    if (o.withGrassBase) {
      const grassTex = createNoisyGrassTexture({ size: 512, seed: 301, repeatX: 1.5, repeatY: 2 });
      const pad = new THREE.Mesh(
        new THREE.PlaneGeometry(o.padWidth, o.length),
        new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.94 })
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = yOff;
      pad.receiveShadow = true;
      g.add(pad);

      const skirt = new THREE.Mesh(
        new THREE.BoxGeometry(o.padWidth, yOff - 0.01, o.length),
        new THREE.MeshStandardMaterial({ color: 0x6f553b, roughness: 0.96 })
      );
      skirt.position.y = (yOff - 0.01) * 0.5;
      g.add(skirt);
    }

    if (o.detail === 'low') {
      // LOD2: Ultra-lightweight procedural flagstone ribbon (1 DrawCall / 2 tris!)
      const flagTex = createFlagstonePathTexture({ width: 512, height: 512, seed: o.seed });
      const cloned = flagTex.clone();
      cloned.needsUpdate = true;
      cloned.repeat.set(1, Math.max(1, Math.round(o.length / 4.2)));
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(o.width * 1.16, o.length),
        new THREE.MeshStandardMaterial({
          map: cloned,
          transparent: true,
          roughness: 0.90,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        })
      );
      strip.rotation.x = -Math.PI / 2;
      strip.position.y = yOff + 0.02;
      strip.receiveShadow = true;
      g.add(strip);
    } else {
      // LOD0 & LOD1: Sandy grout underlay + true 3D beveled polygonal flagstones (1 DrawCall!)
      const groutTex = createDirtRoadTexture({ width: 512, height: 512, seed: o.seed + 3 });
      const groutStrip = new THREE.Mesh(
        new THREE.PlaneGeometry(o.width * 1.15, o.length),
        new THREE.MeshStandardMaterial({
          map: groutTex,
          transparent: true,
          roughness: 0.96,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        })
      );
      groutStrip.rotation.x = -Math.PI / 2;
      groutStrip.position.y = yOff + 0.012;
      groutStrip.receiveShadow = true;
      g.add(groutStrip);

      const { mesh: stonesMesh, edgeGrassSpots } = buildFlagstoneMesh3D(o.length, o.width, o.seed, o.detail);
      stonesMesh.position.y = yOff;
      g.add(stonesMesh);

      if (o.detail === 'high' && edgeGrassSpots.length > 0) {
        const tMesh = createGrassTuftsInstanced(edgeGrassSpots, o.seed + 41);
        tMesh.position.y = yOff;
        g.add(tMesh);
      }
    }

    return window.MedievalAssets.finalizeAsset(g, {
      assetId: 'road_flagstone',
      category: 'terrain',
      detail: o.detail,
      footprint: { w: o.withGrassBase ? o.padWidth : o.width, d: o.length, h: 0.35 },
    });
  }

  // =========================================================================
  // Builder 4: Medieval Wooden Roadside Lantern (matches reference street lamp)
  // =========================================================================
  function createRoadsideLantern(mats, opts) {
    const o = Object.assign({ detail: 'high', scale: 1.0 }, opts || {});
    const g = new THREE.Group();

    // Stone collar base
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.22, 0.24, o.detail === 'low' ? 5 : 6),
      mats.stoneLight
    );
    base.position.y = 0.12;
    g.add(base);

    // Dark walnut main post
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.75, 0.16), mats.timberDark);
    post.position.y = 1.48;
    g.add(post);

    // Top cross arm + diagonal brace
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.11, 0.11), mats.timberDark);
    arm.position.set(0.32, 2.74, 0);
    g.add(arm);

    if (o.detail !== 'low') {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.08), mats.timberDark);
      brace.position.set(0.22, 2.52, 0);
      brace.rotation.z = Math.PI * 0.25;
      g.add(brace);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.18, 4), mats.iron);
      cap.position.set(0, 2.94, 0);
      cap.rotation.y = Math.PI * 0.25;
      g.add(cap);
    }

    // Hanging lantern housing
    const lanternGroup = new THREE.Group();
    lanternGroup.position.set(0.62, 2.38, 0);

    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 5), mats.iron);
    chain.position.y = 0.22;
    lanternGroup.add(chain);

    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.22, 4), mats.iron);
    hood.position.y = 0.10;
    hood.rotation.y = Math.PI * 0.25;
    lanternGroup.add(hood);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.24), mats.windowGlow);
    glass.position.y = -0.14;
    lanternGroup.add(glass);

    if (o.detail === 'high') {
      // Dark iron corner struts around the glowing lantern panes
      [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]].forEach(([cx, cz]) => {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.36, 0.032), mats.iron);
        strut.position.set(cx, -0.14, cz);
        lanternGroup.add(strut);
      });
    }

    const bottomCap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.06, 0.10, 4), mats.iron);
    bottomCap.position.y = -0.34;
    bottomCap.rotation.y = Math.PI * 0.25;
    lanternGroup.add(bottomCap);

    g.add(lanternGroup);
    g.scale.setScalar(o.scale);

    return window.MedievalAssets.finalizeAsset(g, {
      assetId: 'prop_lantern',
      category: 'terrain',
      detail: o.detail,
      footprint: { w: 1.0, d: 0.5, h: 3.1 },
    });
  }

  // =========================================================================
  // Builder 5: Road Junction Diorama (12×12m — Recreates Reference Composition)
  // =========================================================================
  function createRoadJunctionDiorama(mats, opts) {
    const o = Object.assign({ seed: 707, detail: 'high' }, opts || {});
    const g = new THREE.Group();
    const rand = window.MedievalAssets.mulberry32(o.seed);

    const J_Y = 0.22;
    // 1. 12×12m Multi-Frequency Noisy Grass Base (elevated diorama slab)
    const grassTex = createNoisyGrassTexture({ size: 512, seed: 301, repeatX: 2.2, repeatY: 2.2 });
    const basePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.94 })
    );
    basePlane.rotation.x = -Math.PI / 2;
    basePlane.position.y = J_Y;
    basePlane.receiveShadow = true;
    g.add(basePlane);

    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(12, J_Y - 0.01, 12),
      new THREE.MeshStandardMaterial({ color: 0x6f553b, roughness: 0.96 })
    );
    skirt.position.y = (J_Y - 0.01) * 0.5;
    g.add(skirt);

    // 2. Wide Feathered Dirt Main Road crossing horizontally/slightly angled
    const dirtRoad = createDirtRoadSegment(mats, {
      length: 12.2, width: 3.9, seed: 407, detail: o.detail, withGrassBase: false,
    });
    dirtRoad.rotation.y = Math.PI / 2 - 0.14;
    dirtRoad.position.set(0, J_Y + 0.008, 1.55);
    g.add(dirtRoad);

    // 3. Irregular Flagstone Garden Path branching north off the dirt road
    const flagPath = createFlagstonePathSegment(mats, {
      length: 6.2, width: 2.2, seed: 519, detail: o.detail, withGrassBase: false,
    });
    flagPath.rotation.y = 0.22;
    flagPath.position.set(1.65, J_Y + 0.014, -2.5);
    g.add(flagPath);

    // 4. Roadside Warm Lantern Post at the T-junction corner
    const lantern = createRoadsideLantern(mats, { detail: o.detail, scale: 0.92 });
    lantern.position.set(-0.35, J_Y, -1.15);
    lantern.rotation.y = 0.35;
    g.add(lantern);

    // 5. Stylized Low-Poly Shrubs flanking the flagstone path
    const shrub1 = createStylizedShrub({ seed: 801, scale: 1.05, detail: o.detail });
    shrub1.position.set(3.4, J_Y, -0.6);
    g.add(shrub1);

    const shrub2 = createStylizedShrub({ seed: 802, scale: 0.85, detail: o.detail });
    shrub2.position.set(4.5, J_Y, -1.9);
    g.add(shrub2);

    // 6. Short Rustic Wooden Fence Segment on the north grass shoulder
    if (o.detail !== 'low') {
      const fence = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.92, 0.08), mats.timberLight);
        post.position.set(-0.8 + i * 0.4, 0.46, 0);
        fence.add(post);
      }
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.09, 0.06), mats.timberLight);
      railTop.position.set(0, 0.72, 0.05);
      fence.add(railTop);
      const railBot = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.09, 0.06), mats.timberLight);
      railBot.position.set(0, 0.32, 0.05);
      fence.add(railBot);
      fence.position.set(-2.3, J_Y, -1.85);
      fence.rotation.y = -0.14;
      g.add(fence);
    }

    // 7. Extra 3D grass tufts scattered in the meadow corners
    const tuftCount = o.detail === 'high' ? 85 : (o.detail === 'medium' ? 35 : 0);
    if (tuftCount > 0) {
      const spots = [];
      for (let i = 0; i < tuftCount; i++) {
        const x = (rand() - 0.5) * 11.0;
        const z = (rand() - 0.5) * 11.0;
        // Avoid placing grass right in the middle of the dirt road
        if (Math.abs(z - 1.55) < 1.55) continue;
        // Avoid placing grass right on top of flagstone center
        if (z < 0 && Math.abs(x - 1.65) < 1.05) continue;
        spots.push({ x, y: 0.01, z, scale: 0.85 + rand() * 0.45 });
      }
      const jt = createGrassTuftsInstanced(spots, o.seed + 55); jt.position.y = J_Y; g.add(jt);
    }

    return window.MedievalAssets.finalizeAsset(g, {
      assetId: 'road_junction',
      category: 'terrain',
      detail: o.detail,
      footprint: { w: 12, d: 12, h: 3.0 },
    });
  }

  // Export all textures & builders onto MedievalAssets
  window.MedievalAssets.createNoisyGrassTexture = createNoisyGrassTexture;
  window.MedievalAssets.createDirtRoadTexture = createDirtRoadTexture;
  window.MedievalAssets.createFlagstonePathTexture = createFlagstonePathTexture;
  window.MedievalAssets.createGrassTuftsInstanced = createGrassTuftsInstanced;
  window.MedievalAssets.createStylizedShrub = createStylizedShrub;
  window.MedievalAssets.createNoisyGrassPatch = createNoisyGrassPatch;
  window.MedievalAssets.createDirtRoadSegment = createDirtRoadSegment;
  window.MedievalAssets.createFlagstonePathSegment = createFlagstonePathSegment;
  window.MedievalAssets.createRoadsideLantern = createRoadsideLantern;
  window.MedievalAssets.createRoadJunctionDiorama = createRoadJunctionDiorama;
})();
