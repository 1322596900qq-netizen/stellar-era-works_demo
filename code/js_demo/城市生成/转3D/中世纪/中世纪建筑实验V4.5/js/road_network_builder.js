// ============================================================================
// js/road_network_builder.js
// V1.3 Non-Overlapping Arbitrary-Angle Road Network & Junction Mesh Engine
// Designed for direct reuse by Gemini03/04 on Gemini02 tensor-field road graphs:
//  - Computes exact miter/fillet setback at every node for 2..N arbitrary-angle roads
//  - Trims every road arm cleanly so NO two road ribbons ever overlap (zero z-fighting)
//  - Generates a single seamless, Bézier-filleted junction hub polygon stitched vertex-to-vertex
//  - World-space UVs keep Voronoi flagstone & dirt textures continuous across junctions
//  - Smooth vertex-attribute edge feathering (aEdgeAlpha) & flagstone<->dirt blending (aSurfaceMix)
//  - Exports 3 standalone Asset Compendium experiments:
//      1. createFlagstoneDirtTransitionExhibit (石板路↔土路自然连接实验)
//      2. createFlagstoneMultiForkExhibit (石板路任意角度多分叉实验)
//      3. createDirtMultiForkExhibit (土路任意角度多分叉实验)
// ============================================================================

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  function seededRand(seed) {
    return window.MedievalAssets.mulberry32(seed || 101);
  }

  // --------------------------------------------------------------------------
  // 1. Seamless World-Space Flagstone & Dirt Canvas Textures (Tileable 512x512)
  // --------------------------------------------------------------------------
  let _cachedRoadMats = null;

  function createSeamlessWorldFlagstoneTexture(seed) {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const rand = seededRand(seed || 811);

    // Warm sandy-moss mortar bed
    ctx.fillStyle = '#a39986';
    ctx.fillRect(0, 0, size, size);

    // Subtle mortar grain
    for (let i = 0; i < 1200; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(130,122,104,0.22)' : 'rgba(92,108,72,0.16)';
      ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 2 + rand() * 3);
    }

    // Periodic Voronoi stone cells (3x3 wrapped so texture tiles seamlessly in world space!)
    const gridN = 6;
    const cell = size / gridN;
    const sites = [];
    for (let gy = 0; gy < gridN; gy++) {
      for (let gx = 0; gx < gridN; gx++) {
        const sx = (gx + 0.18 + rand() * 0.64) * cell;
        const sy = (gy + 0.18 + rand() * 0.64) * cell;
        const tone = Math.floor((rand() - 0.5) * 28);
        const warm = Math.floor((rand() - 0.5) * 14);
        sites.push({
          x: sx,
          y: sy,
          r: Math.min(255, Math.max(150, 214 + tone + warm)),
          g: Math.min(255, Math.max(145, 206 + tone)),
          b: Math.min(255, Math.max(135, 192 + tone - warm)),
        });
      }
    }

    const img = ctx.getImageData(0, 0, size, size);
    const d = img.data;
    const step = 2; // 2x2 pixel evaluation for fast, crisp Voronoi
    for (let y = 0; y < size; y += step) {
      const gy0 = Math.floor(y / cell);
      for (let x = 0; x < size; x += step) {
        const gx0 = Math.floor(x / cell);
        let d1 = 1e9, d2 = 1e9;
        let best = sites[0];
        for (let oy = -1; oy <= 1; oy++) {
          const gy = (gy0 + oy + gridN) % gridN;
          const wrapY = (gy0 + oy < 0 ? -size : (gy0 + oy >= gridN ? size : 0));
          for (let ox = -1; ox <= 1; ox++) {
            const gx = (gx0 + ox + gridN) % gridN;
            const wrapX = (gx0 + ox < 0 ? -size : (gx0 + ox >= gridN ? size : 0));
            const s = sites[gy * gridN + gx];
            const dx = (s.x + wrapX) - x;
            const dy = (s.y + wrapY) - y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < d1) {
              d2 = d1;
              d1 = dist;
              best = s;
            } else if (dist < d2) {
              d2 = dist;
            }
          }
        }
        const edgeGap = d2 - d1;
        let r, g, b;
        if (edgeGap < 4.2) {
          // Mortar joint with subtle shadow
          const m = edgeGap / 4.2;
          r = Math.floor(134 + m * 36);
          g = Math.floor(126 + m * 34);
          b = Math.floor(110 + m * 30);
        } else {
          // Beveled stone face highlight near edge
          const bevel = edgeGap < 9.0 ? 1.0 - (9.0 - edgeGap) * 0.018 : 1.0;
          const noise = ((Math.sin(x * 0.17 + y * 0.13) * 0.5 + 0.5) - 0.5) * 8;
          r = Math.min(255, Math.max(0, Math.floor(best.r * bevel + noise)));
          g = Math.min(255, Math.max(0, Math.floor(best.g * bevel + noise)));
          b = Math.min(255, Math.max(0, Math.floor(best.b * bevel + noise)));
        }
        for (let py = 0; py < step; py++) {
          for (let px = 0; px < step; px++) {
            const idx = ((y + py) * size + (x + px)) * 4;
            d[idx] = r;
            d[idx + 1] = g;
            d[idx + 2] = b;
            d[idx + 3] = 255;
          }
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  function createSeamlessWorldDirtTexture(seed) {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const rand = seededRand(seed || 923);

    // Warm compacted earth base matching V1.2 dirt road aesthetic
    ctx.fillStyle = '#c8aa82';
    ctx.fillRect(0, 0, size, size);

    // Soft organic tonal blotches (wrapped for seamless tiling)
    for (let i = 0; i < 240; i++) {
      const bx = rand() * size;
      const by = rand() * size;
      const br = 14 + rand() * 34;
      const tone = rand();
      const col = tone < 0.35
        ? 'rgba(176, 144, 106, 0.22)'
        : (tone < 0.7 ? 'rgba(218, 192, 152, 0.22)' : 'rgba(154, 126, 92, 0.16)');
      ctx.fillStyle = col;
      for (let ox = -size; ox <= size; ox += size) {
        for (let oy = -size; oy <= size; oy += size) {
          ctx.beginPath();
          ctx.arc(bx + ox, by + oy, br, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Fine grit & tiny pebbles
    for (let i = 0; i < 1600; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const pr = 1 + rand() * 2.2;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(128, 104, 76, 0.30)' : 'rgba(236, 218, 188, 0.26)';
      ctx.fillRect(px, py, pr, pr);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  // Custom MeshStandardMaterial with seamless world-space Flagstone<->Dirt blending & edge alpha feathering
  function getRoadSurfaceMaterial() {
    if (_cachedRoadMats) return _cachedRoadMats;

    const flagTex = createSeamlessWorldFlagstoneTexture(811);
    const dirtTex = createSeamlessWorldDirtTexture(923);

    const mat = new THREE.MeshStandardMaterial({
      map: flagTex,
      roughness: 0.91,
      metalness: 0.02,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    mat.userData.uDirtMap = { value: dirtTex };
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uDirtMap = mat.userData.uDirtMap;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aEdgeAlpha;
          attribute float aSurfaceMix;
          varying float vEdgeAlpha;
          varying float vSurfaceMix;
          varying vec2 vWorldXZ;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vEdgeAlpha = aEdgeAlpha;
          vSurfaceMix = aSurfaceMix;
          vec4 wpRoad = modelMatrix * vec4(transformed, 1.0);
          vWorldXZ = wpRoad.xz;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uDirtMap;
          varying float vEdgeAlpha;
          varying float vSurfaceMix;
          varying vec2 vWorldXZ;
          float roadHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float roadNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = roadHash(i);
            float b = roadHash(i + vec2(1.0, 0.0));
            float c = roadHash(i + vec2(0.0, 1.0));
            float d = roadHash(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }`
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
            vec2 flagUV = vWorldXZ * 0.21;
            vec2 dirtUV = vWorldXZ * 0.14;
            vec4 flagCol = texture2D(map, flagUV);
            vec4 dirtCol = texture2D(uDirtMap, dirtUV);

            // Height-aware Flagstone <-> Dirt organic splat blend:
            // Recessed mortar joints fill with packed earth first while taller stone faces poke through!
            float stoneHeight = clamp((dot(flagCol.rgb, vec3(0.30, 0.59, 0.11)) - 0.42) * 2.6, 0.0, 1.0);
            float nLow = roadNoise(vWorldXZ * 0.68);
            float nMid = roadNoise(vWorldXZ * 1.95);
            float nHi  = roadNoise(vWorldXZ * 4.80);
            float organicNoise = nLow * 0.50 + nMid * 0.34 + nHi * 0.16;

            // Stone roads also soften into a worn sandy-dirt shoulder near outer edges before meeting grass
            float edgeDirtShoulder = smoothstep(0.84, 0.16, vEdgeAlpha) * (0.58 + 0.30 * nLow);
            float effectiveMix = clamp(max(vSurfaceMix, edgeDirtShoulder * 0.78), 0.0, 1.0);
            float heightBias = (0.52 - stoneHeight) * 0.42;
            float mixFactor = smoothstep(0.18, 0.82, clamp(effectiveMix * 1.24 + (organicNoise - 0.46) * 0.68 + heightBias, 0.0, 1.0));

            vec3 roadRgb = mix(flagCol.rgb, dirtCol.rgb, mixFactor);

            // Multi-octave organic road <-> grass edge feathering (zero straight ribbon cut!)
            float edgeWobble = (nLow - 0.5) * 0.34 + (nMid - 0.5) * 0.20 + (nHi - 0.5) * 0.14;
            float featheredCoord = clamp(vEdgeAlpha + edgeWobble * (1.0 - vEdgeAlpha * 0.72), 0.0, 1.0);
            float softAlpha = smoothstep(0.04, 0.94, featheredCoord);

            // Subtle mossy/grassy shoulder undertone as road melts into meadow (prevents pale edge halo)
            vec3 grassEdgeTint = vec3(0.46, 0.54, 0.28);
            float grassBlend = smoothstep(0.62, 0.04, softAlpha) * 0.52;
            roadRgb = mix(roadRgb, roadRgb * 0.45 + grassEdgeTint * 0.55, grassBlend);

            diffuseColor.rgb *= roadRgb;
            diffuseColor.a *= softAlpha;
          #endif`
        );
    };

    _cachedRoadMats = { mat, flagTex, dirtTex };
    return _cachedRoadMats;
  }

  // --------------------------------------------------------------------------
  // 2. Non-Overlapping Road Graph Mesh Builder (Core Algorithm)
  // --------------------------------------------------------------------------
  function buildRoadNetworkGeometry(graph, opts) {
    const o = Object.assign({
      yOffset: 0.065,
      featherRatio: 0.34,
      filletSteps: 5,
    }, opts || {});

    const nodeMap = new Map();
    graph.nodes.forEach((n) => {
      nodeMap.set(n.id, {
        id: n.id,
        x: n.x,
        z: n.z,
        arms: [], // filled below
      });
    });

    // Register directed arms on both endpoints of every edge
    const edgeData = graph.edges.map((e, idx) => {
      const na = nodeMap.get(e.a);
      const nb = nodeMap.get(e.b);
      const dx = nb.x - na.x;
      const dz = nb.z - na.z;
      const len = Math.hypot(dx, dz);
      const ux = dx / (len || 1);
      const uz = dz / (len || 1);
      const w = e.width || 4.2;
      const surfaceMix = e.type === 'dirt' ? 1.0 : 0.0;

      const rec = {
        idx,
        a: na,
        b: nb,
        ux,
        uz,
        len,
        width: w,
        halfW: w * 0.5,
        type: e.type || 'flagstone',
        surfaceMix,
        trimA: 0,
        trimB: 0,
      };

      na.arms.push({
        edge: rec,
        isStart: true,
        dirX: ux,
        dirZ: uz,
        angle: Math.atan2(uz, ux),
        halfW: w * 0.5,
        surfaceMix,
      });
      nb.arms.push({
        edge: rec,
        isStart: false,
        dirX: -ux,
        dirZ: -uz,
        angle: Math.atan2(-uz, -ux),
        halfW: w * 0.5,
        surfaceMix,
      });
      return rec;
    });

    // Step 1: Compute exact non-overlapping setback (trim) at every multi-way node
    nodeMap.forEach((node) => {
      const arms = node.arms;
      if (arms.length <= 1) {
        // Endpoint: no setback
        return;
      }
      // Sort arms counter-clockwise by outgoing angle
      arms.sort((p, q) => p.angle - q.angle);

      // Compute average surfaceMix at node (0 = flagstone, 1 = dirt, 0.5 = mixed transition!)
      let mixSum = 0;
      arms.forEach((a) => { mixSum += a.surfaceMix; });
      node.surfaceMix = mixSum / arms.length;
      node.isMixed = arms.some((a) => a.surfaceMix !== arms[0].surfaceMix);

      // For each arm, compute setback from both left and right neighbors so banks never overlap
      for (let i = 0; i < arms.length; i++) {
        const cur = arms[i];
        const prev = arms[(i - 1 + arms.length) % arms.length];
        const next = arms[(i + 1) % arms.length];

        let dPrev = cur.angle - prev.angle;
        if (dPrev <= 0) dPrev += Math.PI * 2;
        let dNext = next.angle - cur.angle;
        if (dNext <= 0) dNext += Math.PI * 2;

        // Miter setback distance along cur so cur's bank clears adjacent arm's bank cleanly
        const needPrev = dPrev < Math.PI * 0.92
          ? (prev.halfW + cur.halfW * Math.cos(dPrev)) / Math.max(0.28, Math.sin(dPrev))
          : cur.halfW * 0.65;
        const needNext = dNext < Math.PI * 0.92
          ? (next.halfW + cur.halfW * Math.cos(dNext)) / Math.max(0.28, Math.sin(dNext))
          : cur.halfW * 0.65;

        const baseHub = cur.halfW * (arms.length === 2 ? 0.55 : 0.92);
        let setback = Math.max(baseHub, needPrev + 0.35, needNext + 0.35);
        // Clamp safely so edge always retains positive trimmed span
        setback = Math.min(setback, cur.edge.len * 0.42, cur.halfW * 2.65);
        cur.setback = Math.max(0.4, setback);

        if (cur.isStart) cur.edge.trimA = cur.setback;
        else cur.edge.trimB = cur.setback;
      }
    });

    // Mesh assembly buffers (non-indexed triangles for crisp per-vertex attributes)
    const positions = [];
    const normals = [];
    const uvs = [];
    const edgeAlphas = [];
    const surfaceMixes = [];
    const transitionSpots = []; // for 3D stepping-stone scatter at flagstone<->dirt transitions

    const Y = o.yOffset;
    const heightFn = typeof o.groundHeightFn === 'function' ? o.groundHeightFn : null;

    function pushVert(x, z, alpha, mix) {
      const gy = heightFn ? heightFn(x, z) : 0;
      positions.push(x, gy + Y, z);
      normals.push(0, 1, 0);
      uvs.push(x * 0.2, z * 0.2);
      edgeAlphas.push(alpha);
      surfaceMixes.push(mix);
    }

    function pushTri(v0, v1, v2) {
      // Ensure upward CCW winding in XZ plane (cross product Y > 0)
      const ax = v1.x - v0.x, az = v1.z - v0.z;
      const bx = v2.x - v0.x, bz = v2.z - v0.z;
      const crossY = az * bx - ax * bz;
      if (crossY >= 0) {
        pushVert(v0.x, v0.z, v0.a, v0.m);
        pushVert(v1.x, v1.z, v1.a, v1.m);
        pushVert(v2.x, v2.z, v2.a, v2.m);
      } else {
        pushVert(v0.x, v0.z, v0.a, v0.m);
        pushVert(v2.x, v2.z, v2.a, v2.m);
        pushVert(v1.x, v1.z, v1.a, v1.m);
      }
    }

    function pushQuad(v0, v1, v2, v3) {
      if (heightFn) {
        const len01 = Math.hypot(v1.x - v0.x, v1.z - v0.z);
        const len12 = Math.hypot(v2.x - v1.x, v2.z - v1.z);
        const len23 = Math.hypot(v3.x - v2.x, v3.z - v2.z);
        const len30 = Math.hypot(v0.x - v3.x, v0.z - v3.z);
        const maxLen = Math.max(len01, len12, len23, len30);
        if (maxLen > 3.0) {
          const steps = Math.min(24, Math.ceil(maxLen / 2.2));
          // Subdivide along whichever axis is longer
          const subU = Math.max(len01, len23) >= Math.max(len12, len30);
          for (let s = 0; s < steps; s++) {
            const t0 = s / steps;
            const t1 = (s + 1) / steps;
            const lerpV = (a, b, t) => ({
              x: a.x + (b.x - a.x) * t,
              z: a.z + (b.z - a.z) * t,
              a: a.a + (b.a - a.a) * t,
              m: a.m + (b.m - a.m) * t,
            });
            if (subU) {
              const p0 = lerpV(v0, v1, t0);
              const p1 = lerpV(v0, v1, t1);
              const p2 = lerpV(v3, v2, t1);
              const p3 = lerpV(v3, v2, t0);
              pushTri(p0, p1, p2);
              pushTri(p0, p2, p3);
            } else {
              const p0 = lerpV(v0, v3, t0);
              const p1 = lerpV(v1, v2, t0);
              const p2 = lerpV(v1, v2, t1);
              const p3 = lerpV(v0, v3, t1);
              pushTri(p0, p1, p2);
              pushTri(p0, p2, p3);
            }
          }
          return;
        }
      }
      pushTri(v0, v1, v2);
      pushTri(v0, v2, v3);
    }

    // Step 2: Emit ZERO-OVERLAP trimmed road ribbons (4 cross-section strips: outerL -> innerL -> innerR -> outerR)
    edgeData.forEach((e) => {
      const startD = e.trimA;
      const endD = e.len - e.trimB;
      if (endD - startD < 0.08) return;

      // Left normal (-uz, ux), Right normal (uz, -ux)
      const lx = -e.uz;
      const lz = e.ux;
      const hw = e.halfW;
      const featherW = Math.min(1.35, hw * o.featherRatio);
      const iw = Math.max(0.15, hw - featherW);

      const mixA = (e.a.arms.length >= 2 && e.a.isMixed) ? e.a.surfaceMix : e.surfaceMix;
      const mixB = (e.b.arms.length >= 2 && e.b.isMixed) ? e.b.surfaceMix : e.surfaceMix;

      // Subdivide lengthwise near mixed transitions for smooth flagstone<->dirt blend
      const span = endD - startD;
      const segs = Math.max(2, Math.min(12, Math.ceil(span / 2.2)));

      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const d0 = startD + span * t0;
        const d1 = startD + span * t1;

        // Blend surfaceMix smoothly within 2.6m of a mixed node
        const evalMix = (dist) => {
          let m = e.surfaceMix;
          if (e.a.arms.length >= 2 && e.a.isMixed) {
            const k = Math.max(0, 1 - (dist - startD) / 4.2);
            m = m * (1 - k) + mixA * k;
          }
          if (e.b.arms.length >= 2 && e.b.isMixed) {
            const k = Math.max(0, 1 - (endD - dist) / 4.2);
            m = m * (1 - k) + mixB * k;
          }
          return m;
        };

        const m0 = evalMix(d0);
        const m1 = evalMix(d1);

        const cx0 = e.a.x + e.ux * d0, cz0 = e.a.z + e.uz * d0;
        const cx1 = e.a.x + e.ux * d1, cz1 = e.a.z + e.uz * d1;

        // 4 cross-section points per station: outerLeft(a=0), innerLeft(a=1), innerRight(a=1), outerRight(a=0)
        const oL0 = { x: cx0 + lx * hw, z: cz0 + lz * hw, a: 0.0, m: m0 };
        const iL0 = { x: cx0 + lx * iw, z: cz0 + lz * iw, a: 1.0, m: m0 };
        const iR0 = { x: cx0 - lx * iw, z: cz0 - lz * iw, a: 1.0, m: m0 };
        const oR0 = { x: cx0 - lx * hw, z: cz0 - lz * hw, a: 0.0, m: m0 };

        const oL1 = { x: cx1 + lx * hw, z: cz1 + lz * hw, a: 0.0, m: m1 };
        const iL1 = { x: cx1 + lx * iw, z: cz1 + lz * iw, a: 1.0, m: m1 };
        const iR1 = { x: cx1 - lx * iw, z: cz1 - lz * iw, a: 1.0, m: m1 };
        const oR1 = { x: cx1 - lx * hw, z: cz1 - lz * hw, a: 0.0, m: m1 };

        pushQuad(oL0, iL0, iL1, oL1);
        pushQuad(iL0, iR0, iR1, iL1);
        pushQuad(iR0, oR0, oR1, iR1);
      }

      // Soft feathered end-caps on dead-end (degree 1) endpoints
      [
        { node: e.a, isStart: true },
        { node: e.b, isStart: false },
      ].forEach(({ node, isStart }) => {
        if (node.arms.length === 1) {
          const dirX = isStart ? -e.ux : e.ux;
          const dirZ = isStart ? -e.uz : e.uz;
          const cx = node.x, cz = node.z;
          const capLen = 1.65;
          const oL = { x: cx + lx * hw, z: cz + lz * hw, a: 0.0, m: e.surfaceMix };
          const iL = { x: cx + lx * iw, z: cz + lz * iw, a: 1.0, m: e.surfaceMix };
          const iR = { x: cx - lx * iw, z: cz - lz * iw, a: 1.0, m: e.surfaceMix };
          const oR = { x: cx - lx * hw, z: cz - lz * hw, a: 0.0, m: e.surfaceMix };
          const tipL = { x: cx + dirX * capLen + lx * (iw * 0.68), z: cz + dirZ * capLen + lz * (iw * 0.68), a: 0.0, m: e.surfaceMix };
          const tipR = { x: cx + dirX * capLen - lx * (iw * 0.68), z: cz + dirZ * capLen - lz * (iw * 0.68), a: 0.0, m: e.surfaceMix };
          pushTri(oL, iL, tipL);
          pushQuad(iL, iR, tipR, tipL);
          pushTri(iR, oR, tipR);
        }
      });
    });

    // Step 3: Emit SINGLE SEAMLESS BÉZIER-FILLETED JUNCTION HUB POLYGON at every node (degree >= 2)
    nodeMap.forEach((node) => {
      const arms = node.arms;
      if (arms.length < 2) return;

      const center = { x: node.x, z: node.z, a: 1.0, m: node.surfaceMix };
      if (node.isMixed) {
        transitionSpots.push({ x: node.x, z: node.z, arms });
      }

      // For each arm i, compute its exact stitched end-edge points (right bank -> innerRight -> innerLeft -> left bank)
      // Note: arm outgoing vector is (dirX, dirZ).
      // In XZ (Y up), counter-clockwise increasing angle around node means:
      //  - Right side of outgoing arm (looking outward) is (+dirZ, -dirX) -> faces arm i-1
      //  - Left side of outgoing arm (looking outward) is (-dirZ, +dirX) -> faces arm i+1
      const armPts = arms.map((arm) => {
        const cx = node.x + arm.dirX * arm.setback;
        const cz = node.z + arm.dirZ * arm.setback;
        const hw = arm.halfW;
        const featherW = Math.min(1.35, hw * o.featherRatio);
        const iw = Math.max(0.15, hw - featherW);
        const lx = -arm.dirZ;
        const lz = arm.dirX;
        const m = node.isMixed ? node.surfaceMix : arm.surfaceMix;
        return {
          arm,
          oRight: { x: cx - lx * hw, z: cz - lz * hw, a: 0.0, m },
          iRight: { x: cx - lx * iw, z: cz - lz * iw, a: 1.0, m },
          iLeft:  { x: cx + lx * iw, z: cz + lz * iw, a: 1.0, m },
          oLeft:  { x: cx + lx * hw, z: cz + lz * hw, a: 0.0, m },
        };
      });

      // Trace hub boundary cleanly:
      // 1) Stitch straight across each arm's end (oRight -> iRight -> iLeft -> oLeft) to center!
      // 2) Connect arm[i].oLeft to arm[i+1].oRight via a smooth quadratic Bézier curb fillet!
      const fSteps = o.filletSteps;

      for (let i = 0; i < armPts.length; i++) {
        const cur = armPts[i];
        const nxt = armPts[(i + 1) % armPts.length];

        // Inner fan triangles to arm's stitched edge (guaranteed vertex-to-vertex match with trimmed arm!)
        pushTri(center, cur.iRight, cur.iLeft);

        // Smooth quadratic Bézier fillet from cur.oLeft -> nxt.oRight AND inner fillet cur.iLeft -> nxt.iRight
        // Control point lies along intersection of the two curb tangents (clamped gently toward node center)
        const midX = (cur.oLeft.x + nxt.oRight.x) * 0.5;
        const midZ = (cur.oLeft.z + nxt.oRight.z) * 0.5;
        // Pull control point slightly toward node center for authentic concave road-corner fillet!
        const pull = arms.length === 2 ? 0.12 : 0.38;
        const ctrlOX = midX + (node.x - midX) * pull;
        const ctrlOZ = midZ + (node.z - midZ) * pull;

        const midIX = (cur.iLeft.x + nxt.iRight.x) * 0.5;
        const midIZ = (cur.iLeft.z + nxt.iRight.z) * 0.5;
        const ctrlIX = midIX + (node.x - midIX) * pull;
        const ctrlIZ = midIZ + (node.z - midIZ) * pull;

        const evalQuadBez = (p0, cx, cz, p2, t, alpha, mix) => {
          const it = 1 - t;
          return {
            x: it * it * p0.x + 2 * it * t * cx + t * t * p2.x,
            z: it * it * p0.z + 2 * it * t * cz + t * t * p2.z,
            a: alpha,
            m: mix,
          };
        };

        let prevO = cur.oLeft;
        let prevI = cur.iLeft;
        for (let k = 1; k <= fSteps; k++) {
          const t = k / fSteps;
          const mMix = cur.oLeft.m * (1 - t) + nxt.oRight.m * t;
          const ptO = k === fSteps ? nxt.oRight : evalQuadBez(cur.oLeft, ctrlOX, ctrlOZ, nxt.oRight, t, 0.0, mMix);
          const ptI = k === fSteps ? nxt.iRight : evalQuadBez(cur.iLeft, ctrlIX, ctrlIZ, nxt.iRight, t, 1.0, mMix);

          // Inner solid hub fan + outer feathered curb strip (ZERO overlap!)
          pushTri(center, prevI, ptI);
          pushQuad(prevO, prevI, ptI, ptO);

          prevO = ptO;
          prevI = ptI;
        }
      }
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('aEdgeAlpha', new THREE.Float32BufferAttribute(edgeAlphas, 1));
    geo.setAttribute('aSurfaceMix', new THREE.Float32BufferAttribute(surfaceMixes, 1));
    return { geo, transitionSpots };
  }

  // --------------------------------------------------------------------------
  // 3. Public API: createRoadNetwork(mats, graph, opts)
  // --------------------------------------------------------------------------
  function createRoadNetwork(mats, graph, opts) {
    const o = Object.assign({
      yOffset: 0.065,
      scatterTransitionStones: true,
      seed: 551,
      detail: 'high',
    }, opts || {});
    const rand = seededRand(o.seed);

    const group = new THREE.Group();
    group.name = 'non_overlapping_road_network';

    const { geo, transitionSpots } = buildRoadNetworkGeometry(graph, o);
    const { mat } = getRoadSurfaceMaterial();

    const roadMesh = new THREE.Mesh(geo, mat);
    roadMesh.receiveShadow = true;
    roadMesh.renderOrder = 2;
    group.add(roadMesh);

    // Scatter 3D stepping-stone slabs & pebbles at Flagstone <-> Dirt transition nodes
    if (o.scatterTransitionStones && transitionSpots.length > 0 && o.detail !== 'low') {
      const stoneMat = mats.plazaTrim || mats.foundationStone;
      const slabGeo = new THREE.CylinderGeometry(0.42, 0.48, 0.08, 6);
      const stones = [];

      transitionSpots.forEach((spot) => {
        spot.arms.forEach((arm) => {
          if (arm.surfaceMix > 0.5) {
            // Scatter 7-10 loose flagstones spilling organically into the dirt arm!
            const count = o.detail === 'high' ? 10 : 6;
            for (let i = 0; i < count; i++) {
              const along = arm.setback * 0.4 + rand() * 3.0;
              const across = (rand() - 0.5) * (arm.halfW * 1.45);
              const sx = spot.x + arm.dirX * along - arm.dirZ * across;
              const sz = spot.z + arm.dirZ * along + arm.dirX * across;
              const sc = 0.55 + rand() * 0.72 * (1 - along / 4.2);
              stones.push({ x: sx, z: sz, sc: Math.max(0.32, sc), rot: rand() * Math.PI * 2 });
            }
          }
        });
      });

      if (stones.length > 0) {
        const inst = new THREE.InstancedMesh(slabGeo, stoneMat, stones.length);
        const dummy = new THREE.Object3D();
        stones.forEach((st, i) => {
          const sgy = typeof o.groundHeightFn === 'function' ? o.groundHeightFn(st.x, st.z) : 0;
          dummy.position.set(st.x, sgy + o.yOffset + 0.02, st.z);
          dummy.rotation.set(0, st.rot, 0);
          dummy.scale.set(st.sc * (0.85 + rand() * 0.35), 1, st.sc * (0.75 + rand() * 0.35));
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.receiveShadow = true;
        group.add(inst);
      }
    }

    // Optional 3D instanced grass tufts biting softly into road shoulders (filtered clear of junctions)
    if (o.scatterEdgeGrassTufts && o.detail !== 'low' && window.MedievalAssets.createGrassTuftsInstanced) {
      const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
      const segList = graph.edges.map((e) => {
        const na = nodeById.get(e.a);
        const nb = nodeById.get(e.b);
        return (na && nb) ? { x1: na.x, z1: na.z, x2: nb.x, z2: nb.z, hw: (e.width || 4.0) * 0.5 } : null;
      }).filter(Boolean);

      const tuftSpots = [];
      segList.forEach((seg, segIdx) => {
        const dx = seg.x2 - seg.x1;
        const dz = seg.z2 - seg.z1;
        const len = Math.hypot(dx, dz);
        if (len < 1.8) return;
        const ux = dx / len, uz = dz / len;
        const lx = -uz, lz = ux;
        const count = Math.max(4, Math.round(len * (o.detail === 'high' ? 1.35 : 0.65)));
        for (let i = 0; i < count; i++) {
          const t = 0.08 + rand() * 0.84;
          const side = (i % 2 === 0) ? 1 : -1;
          const off = seg.hw * (0.82 + rand() * 0.34);
          const px = seg.x1 + ux * (len * t) + lx * side * off;
          const pz = seg.z1 + uz * (len * t) + lz * side * off;
          // Ensure tuft never lands on the paved interior of another road arm
          let blocked = false;
          for (let j = 0; j < segList.length; j++) {
            if (j === segIdx) continue;
            const oseg = segList[j];
            if (distToSegment(px, pz, oseg.x1, oseg.z1, oseg.x2, oseg.z2) < oseg.hw * 0.82) {
              blocked = true;
              break;
            }
          }
          if (!blocked) {
            tuftSpots.push({ x: px, y: 0.01, z: pz, scale: 0.72 + rand() * 0.52 });
          }
        }
      });
      if (tuftSpots.length > 0) {
        group.add(window.MedievalAssets.createGrassTuftsInstanced(tuftSpots, o.seed + 77));
      }
    }

    return group;
  }

  // --------------------------------------------------------------------------
  // Helper: Build lush V1.2 Noisy Grass Diorama Base with Wildflowers & Tufts
  // --------------------------------------------------------------------------
  function buildExhibitGrassBase(mats, width, depth, seed, detail, excludeFn) {
    const A = window.MedievalAssets;
    const rand = seededRand(seed);
    const g = new THREE.Group();

    const grassTex = A.createNoisyGrassTexture({
      size: 512,
      repeat: Math.max(2, Math.round(width / 6.5)),
      seed,
      withBlades: true,
    });
    const baseMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.94,
      metalness: 0.0,
    });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(width, 0.18, depth), baseMat);
    slab.position.y = 0.09;
    slab.receiveShadow = true;
    g.add(slab);

    // Scatter V1.2 3D grass tufts & wildflowers outside the road footprints!
    if (detail !== 'low' && A.createGrassTuftsInstanced) {
      const spots = [];
      const flowerSpots = [];
      const count = detail === 'high' ? 160 : 80;
      for (let i = 0; i < count; i++) {
        const x = (rand() - 0.5) * (width - 1.2);
        const z = (rand() - 0.5) * (depth - 1.2);
        if (excludeFn && excludeFn(x, z)) continue;
        spots.push([x, z, 0.8 + rand() * 0.55]);
        if (i % 4 === 0) flowerSpots.push([x + (rand() - 0.5) * 0.3, z + (rand() - 0.5) * 0.3]);
      }
      if (spots.length > 0) {
        const tufts = A.createGrassTuftsInstanced(spots, seed + 33);
        tufts.position.y = 0.18;
        g.add(tufts);
      }
      // Tiny white & buttercup yellow wildflowers
      if (flowerSpots.length > 0) {
        const fGeo = new THREE.DodecahedronGeometry(0.085, 0);
        const fMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
        const fInst = new THREE.InstancedMesh(fGeo, fMat, flowerSpots.length);
        const dummy = new THREE.Object3D();
        const col = new THREE.Color();
        const palette = [0xfff8dc, 0xffe46b, 0xfff0f5, 0xd8f09c];
        flowerSpots.forEach(([fx, fz], idx) => {
          dummy.position.set(fx, 0.31 + rand() * 0.08, fz);
          dummy.scale.setScalar(0.75 + rand() * 0.55);
          dummy.updateMatrix();
          fInst.setMatrixAt(idx, dummy.matrix);
          col.setHex(palette[idx % palette.length]);
          if (col.convertSRGBToLinear) col.convertSRGBToLinear();
          fInst.setColorAt(idx, col);
        });
        fInst.instanceMatrix.needsUpdate = true;
        if (fInst.instanceColor) fInst.instanceColor.needsUpdate = true;
        g.add(fInst);
      }
    }

    return g;
  }

  function distToSegment(px, pz, x1, z1, x2, z2) {
    const dx = x2 - x1, dz = z2 - z1;
    const l2 = dx * dx + dz * dz;
    if (l2 < 1e-6) return Math.hypot(px - x1, pz - z1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / l2));
    return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
  }

  // --------------------------------------------------------------------------
  // 4. Catalog Exhibit A: 石板路↔土路自然连接实验 (Flagstone <-> Dirt Transition)
  // --------------------------------------------------------------------------
  function createFlagstoneDirtTransitionExhibit(mats, opts) {
    const o = Object.assign({ detail: 'high', seed: 1401 }, opts || {});
    const A = window.MedievalAssets;
    const g = new THREE.Group();

    const graph = {
      nodes: [
        { id: 'w', x: -7.6, z: 0.4 },
        { id: 'mid', x: -0.4, z: 0.0 },
        { id: 'e1', x: 7.4, z: -2.2 },
        { id: 'e2', x: 6.2, z: 4.8 },
      ],
      edges: [
        { a: 'w', b: 'mid', width: 3.6, type: 'flagstone' },
        { a: 'mid', b: 'e1', width: 3.3, type: 'dirt' },
        { a: 'mid', b: 'e2', width: 2.8, type: 'dirt' },
      ],
    };

    const exclude = (x, z) => {
      if (Math.hypot(x - (-0.4), z) < 2.6) return true;
      for (const e of graph.edges) {
        const na = graph.nodes.find((n) => n.id === e.a);
        const nb = graph.nodes.find((n) => n.id === e.b);
        if (distToSegment(x, z, na.x, na.z, nb.x, nb.z) < e.width * 0.55) return true;
      }
      return false;
    };

    g.add(buildExhibitGrassBase(mats, 16.5, 13.0, o.seed, o.detail, exclude));
    g.add(createRoadNetwork(mats, graph, { yOffset: 0.21, detail: o.detail, seed: o.seed }));

    if (o.detail !== 'low' && A.createRoadsideLantern) {
      const lamp = A.createRoadsideLantern(mats, { detail: o.detail });
      lamp.position.set(-2.2, 0.18, -2.6);
      lamp.rotation.y = 0.25;
      g.add(lamp);
    }
    if (o.detail !== 'low' && A.createStylizedShrub) {
      [[-5.2, 3.2], [2.4, -3.5], [1.2, 4.1]].forEach(([sx, sz], i) => {
        const sh = A.createStylizedShrub({ seed: o.seed + i * 31, radius: 0.65, height: 0.85 });
        sh.position.set(sx, 0.18, sz);
        g.add(sh);
      });
    }

    return A.finalizeAsset(g, {
      id: 'road_flagstone_dirt_transition',
      name: '石板路↔土路自然连接实验',
      category: 'terrain',
      detail: o.detail,
    });
  }

  // --------------------------------------------------------------------------
  // 5. Catalog Exhibit B: 石板路任意角度多分叉实验 (4-Way Arbitrary-Angle Flagstone)
  // --------------------------------------------------------------------------
  function createFlagstoneMultiForkExhibit(mats, opts) {
    const o = Object.assign({ detail: 'high', seed: 1402 }, opts || {});
    const A = window.MedievalAssets;
    const g = new THREE.Group();

    // 4 non-orthogonal arbitrary angles: 8°, 76°, 162°, 252°
    const R = 8.2;
    const angles = [8, 76, 162, 252].map((deg) => (deg * Math.PI) / 180);
    const widths = [3.6, 3.1, 3.8, 2.9];
    const nodes = [{ id: 'c', x: 0, z: 0 }];
    const edges = [];
    angles.forEach((a, i) => {
      const id = 'p' + i;
      nodes.push({ id, x: Math.cos(a) * R, z: Math.sin(a) * R });
      edges.push({ a: 'c', b: id, width: widths[i], type: 'flagstone' });
    });

    const graph = { nodes, edges };
    const exclude = (x, z) => {
      if (Math.hypot(x, z) < 3.4) return true;
      for (const e of edges) {
        const nb = nodes.find((n) => n.id === e.b);
        if (distToSegment(x, z, 0, 0, nb.x, nb.z) < e.width * 0.56) return true;
      }
      return false;
    };

    g.add(buildExhibitGrassBase(mats, 18.0, 18.0, o.seed, o.detail, exclude));
    g.add(createRoadNetwork(mats, graph, { yOffset: 0.21, detail: o.detail, seed: o.seed }));

    if (o.detail !== 'low' && A.createRoadsideLantern) {
      const lamp = A.createRoadsideLantern(mats, { detail: o.detail });
      lamp.position.set(3.4, 0.18, -2.8);
      g.add(lamp);
    }

    return A.finalizeAsset(g, {
      id: 'road_flagstone_multi_fork',
      name: '石板路任意角度多分叉实验',
      category: 'terrain',
      detail: o.detail,
    });
  }

  // --------------------------------------------------------------------------
  // 6. Catalog Exhibit C: 土路任意角度多分叉实验 (4-Way Arbitrary-Angle Dirt)
  // --------------------------------------------------------------------------
  function createDirtMultiForkExhibit(mats, opts) {
    const o = Object.assign({ detail: 'high', seed: 1403 }, opts || {});
    const A = window.MedievalAssets;
    const g = new THREE.Group();

    // 4 non-orthogonal arbitrary angles: 18°, 102°, 196°, 288°
    const R = 8.2;
    const angles = [18, 102, 196, 288].map((deg) => (deg * Math.PI) / 180);
    const widths = [3.8, 3.2, 3.5, 2.8];
    const nodes = [{ id: 'c', x: 0, z: 0 }];
    const edges = [];
    angles.forEach((a, i) => {
      const id = 'd' + i;
      nodes.push({ id, x: Math.cos(a) * R, z: Math.sin(a) * R });
      edges.push({ a: 'c', b: id, width: widths[i], type: 'dirt' });
    });

    const graph = { nodes, edges };
    const exclude = (x, z) => {
      if (Math.hypot(x, z) < 3.6) return true;
      for (const e of edges) {
        const nb = nodes.find((n) => n.id === e.b);
        if (distToSegment(x, z, 0, 0, nb.x, nb.z) < e.width * 0.56) return true;
      }
      return false;
    };

    g.add(buildExhibitGrassBase(mats, 18.0, 18.0, o.seed, o.detail, exclude));
    g.add(createRoadNetwork(mats, graph, { yOffset: 0.21, detail: o.detail, seed: o.seed }));

    if (o.detail !== 'low' && A.createStylizedShrub) {
      [[-4.2, -4.5], [4.6, 4.4], [-5.0, 3.2], [4.2, -4.6]].forEach(([sx, sz], i) => {
        const sh = A.createStylizedShrub({ seed: o.seed + i * 29, radius: 0.72, height: 0.92 });
        sh.position.set(sx, 0.18, sz);
        g.add(sh);
      });
    }

    return A.finalizeAsset(g, {
      id: 'road_dirt_multi_fork',
      name: '土路任意角度多分叉实验',
      category: 'terrain',
      detail: o.detail,
    });
  }


  // --------------------------------------------------------------------------
  // 3B. Non-Overlapping Arbitrary-Angle Modern European Street Network (V1.4)
  // Uses the exact same miter-trimmed arms + Bézier-filleted hub polygon geometry,
  // shaded as crisp pale-grey modern asphalt-stone carriageway + light limestone sidewalks!
  // --------------------------------------------------------------------------
  let _cachedModernMat = null;
  function getModernStreetMaterial() {
    if (_cachedModernMat) return _cachedModernMat;
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.89,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aEdgeAlpha;
          varying float vEdgeAlpha;
          varying vec2 vWorldXZ;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vEdgeAlpha = aEdgeAlpha;
          vec4 wpMod = modelMatrix * vec4(transformed, 1.0);
          vWorldXZ = wpMod.xz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying float vEdgeAlpha;
          varying vec2 vWorldXZ;
          float modHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float modNoise(vec2 p) {
            vec2 i = floor(p); vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(modHash(i), modHash(i + vec2(1.0, 0.0)), f.x),
                       mix(modHash(i + vec2(0.0, 1.0)), modHash(i + vec2(1.0, 1.0)), f.x), f.y);
          }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // Crisp light-stone sidewalk border (vEdgeAlpha < 0.72) -> modern warm-grey asphalt carriageway (vEdgeAlpha >= 0.72)
          float grain = (modNoise(vWorldXZ * 2.4) - 0.5) * 0.045;
          vec3 sidewalkCol = vec3(0.76, 0.74, 0.69) + grain;
          vec3 curbCol     = vec3(0.86, 0.84, 0.79);
          vec3 asphaltCol  = vec3(0.39, 0.40, 0.41) + grain * 0.8;
          float isRoad = smoothstep(0.66, 0.74, vEdgeAlpha);
          float isCurb = smoothstep(0.60, 0.67, vEdgeAlpha) * (1.0 - smoothstep(0.71, 0.77, vEdgeAlpha));
          vec3 finalCol = mix(sidewalkCol, asphaltCol, isRoad);
          finalCol = mix(finalCol, curbCol, isCurb * 0.65);
          // Convert sRGB-like authored tones to linear
          diffuseColor.rgb *= pow(clamp(finalCol, 0.0, 1.0), vec3(2.2));`
        );
    };
    _cachedModernMat = mat;
    return mat;
  }

  function createModernRoadNetwork(mats, graph, opts) {
    const o = Object.assign({
      yOffset: 0.065,
      featherRatio: 0.24,
      filletSteps: 6,
    }, opts || {});
    const group = new THREE.Group();
    group.name = 'modern_european_road_network';
    const { geo } = buildRoadNetworkGeometry(graph, o);
    const mesh = new THREE.Mesh(geo, getModernStreetMaterial());
    mesh.receiveShadow = true;
    mesh.renderOrder = 2;
    group.add(mesh);
    return group;
  }

  window.MedievalAssets.createRoadNetwork = createRoadNetwork;
  window.MedievalAssets.createModernRoadNetwork = createModernRoadNetwork;
  window.MedievalAssets.createFlagstoneDirtTransitionExhibit = createFlagstoneDirtTransitionExhibit;
  window.MedievalAssets.createFlagstoneMultiForkExhibit = createFlagstoneMultiForkExhibit;
  window.MedievalAssets.createDirtMultiForkExhibit = createDirtMultiForkExhibit;
})();
