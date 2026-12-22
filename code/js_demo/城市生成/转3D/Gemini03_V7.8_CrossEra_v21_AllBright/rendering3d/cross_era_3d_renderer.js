(function () {
  'use strict';
  function srgbColor(hex) {
    const c = new THREE.Color(hex);
    if (c.convertSRGBToLinear) c.convertSRGBToLinear();
    return c;
  }


  const THREE = window.THREE;
  if (!THREE) throw new Error('Three.js not loaded');

  window.City3D = window.City3D || {};

  function hash2(x, y) {
    const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return h - Math.floor(h);
  }

  function polyCentroid(pts) {
    let x = 0, y = 0;
    for (let i = 0; i < pts.length; i++) { x += pts[i].x; y += pts[i].y; }
    return { x: x / (pts.length || 1), y: y / (pts.length || 1) };
  }

  function polyRadius(pts, c) {
    let r = 0;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.hypot(pts[i].x - c.x, pts[i].y - c.y);
      if (d > r) r = d;
    }
    return r;
  }

  function pointInPoly(px, py, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
      if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-9) + xi)) inside = !inside;
    }
    return inside;
  }

  function polyOBB(poly) {
    if (!poly || poly.length < 3) return { cx: 0, cz: 0, w: 0, d: 0, rotY: 0 };
    if (poly.length === 4) {
      const p0 = poly[0], p1 = poly[1], p2 = poly[2], p3 = poly[3];
      const cx = (p0.x + p1.x + p2.x + p3.x) * 0.25;
      const cz = (p0.y + p1.y + p2.y + p3.y) * 0.25;
      const e0x = p1.x - p0.x, e0z = p1.y - p0.y;
      const e1x = p2.x - p1.x, e1z = p2.y - p1.y;
      const l0 = Math.hypot(e0x, e0z), l1 = Math.hypot(e1x, e1z);
      if (l1 > l0) {
        return { cx, cz, w: l1, d: l0, rotY: Math.atan2(e1x, e1z) };
      }
      return { cx, cz, w: l0, d: l1, rotY: Math.atan2(e0x, e0z) };
    }
    // General N-gon OBB aligned to longest edge (handles 3, 5, 6+ vertex curved-road buildings cleanly)
    let bestLen = 0, ux = 1, uz = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const dx = b.x - a.x, dz = b.y - a.y;
      const l = Math.hypot(dx, dz);
      if (l > bestLen) { bestLen = l; ux = dx / (l || 1); uz = dz / (l || 1); }
    }
    const vx = -uz, vz = ux;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const u = poly[i].x * ux + poly[i].y * uz;
      const v = poly[i].x * vx + poly[i].y * vz;
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }
    const midU = (minU + maxU) * 0.5, midV = (minV + maxV) * 0.5;
    return {
      cx: midU * ux + midV * vx,
      cz: midU * uz + midV * vz,
      w: Math.max(1, maxU - minU),
      d: Math.max(1, maxV - minV),
      rotY: Math.atan2(ux, uz),
    };
  }

  function simplifyBlockPolyXZ(rawPts, minEdgeM, collinearCos) {
    if (!rawPts || rawPts.length < 3) return null;
    let pts = rawPts.map((p) => ({ x: p.x, z: p.y }));
    // Remove tiny edges
    let changed = true;
    let guard = 0;
    while (changed && pts.length > 3 && guard++ < 40) {
      changed = false;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if (Math.hypot(b.x - a.x, b.z - a.z) < minEdgeM) {
          pts.splice((i + 1) % pts.length, 1);
          changed = true;
          break;
        }
      }
    }
    // Remove nearly collinear vertices
    changed = true; guard = 0;
    while (changed && pts.length > 3 && guard++ < 40) {
      changed = false;
      for (let i = 0; i < pts.length; i++) {
        const prev = pts[(i - 1 + pts.length) % pts.length];
        const curr = pts[i];
        const next = pts[(i + 1) % pts.length];
        const ax = curr.x - prev.x, az = curr.z - prev.z;
        const bx = next.x - curr.x, bz = next.z - curr.z;
        const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
        const cos = (ax * bx + az * bz) / (la * lb);
        if (cos > collinearCos) {
          pts.splice(i, 1);
          changed = true;
          break;
        }
      }
    }
    return pts.length >= 3 ? pts : null;
  }

  function sampleBayFieldRawH(bf, x, z) {
    if (!bf || !bf.heightMap) return 0.04;
    const g = bf.dim || bf.gridRes || 256;
    const half = bf.halfM || 2400;
    const ox = bf.originX || 0;
    const oz = bf.originY || 0;
    const u = ((x + ox) + half) / (half * 2) * (g - 1);
    const v = ((z + oz) + half) / (half * 2) * (g - 1);
    if (u < 0 || u >= g - 1 || v < 0 || v >= g - 1) return 0.04;
    const ix = Math.floor(u), iz = Math.floor(v);
    const fx = u - ix, fz = v - iz;
    const hm = bf.heightMap;
    const h00 = hm[iz * g + ix];
    const h10 = hm[iz * g + ix + 1];
    const h01 = hm[(iz + 1) * g + ix];
    const h11 = hm[(iz + 1) * g + ix + 1];
    return (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz;
  }

  function mapNormalizedHeightToMeters(rawH) {
    if (rawH < 0) return rawH * 42.0;
    if (rawH < 0.045) {
      const t = rawH / 0.045;
      return 1.8 + t * 3.0;
    }
    return 4.8 + Math.pow(rawH - 0.045, 1.38) * 340.0;
  }

  function mergeGeometriesSimple(geos) {
    let totalVerts = 0;
    let totalIdx = 0;
    let hasUV = true;
    for (let i = 0; i < geos.length; i++) {
      const g = geos[i];
      const pos = g.attributes.position;
      if (!pos) continue;
      totalVerts += pos.count;
      totalIdx += g.index ? g.index.count : pos.count;
      if (!g.attributes.uv) hasUV = false;
    }
    if (totalVerts === 0) return null;
    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = hasUV ? new Float32Array(totalVerts * 2) : null;
    const indices = new Uint32Array(totalIdx);

    let vOff = 0, iOff = 0;
    for (let i = 0; i < geos.length; i++) {
      const g = geos[i];
      const pos = g.attributes.position;
      if (!pos) continue;
      if (!g.attributes.normal) g.computeVertexNormals();
      const norm = g.attributes.normal;
      const uv = g.attributes.uv;
      positions.set(pos.array, vOff * 3);
      normals.set(norm.array, vOff * 3);
      if (uvs && uv) uvs.set(uv.array, vOff * 2);
      if (g.index) {
        const arr = g.index.array;
        for (let k = 0; k < arr.length; k++) indices[iOff + k] = arr[k] + vOff;
        iOff += arr.length;
      } else {
        for (let k = 0; k < pos.count; k++) indices[iOff + k] = vOff + k;
        iOff += pos.count;
      }
      vOff += pos.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    if (uvs) out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    out.setIndex(new THREE.BufferAttribute(indices, 1));
    out.computeBoundingSphere();
    return out;
  }

  function mergeGroupByMaterial(rootGroup, skipDispose) {
    rootGroup.updateMatrixWorld(true);
    const buckets = new Map();
    rootGroup.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry || !obj.material) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const key = mat.uuid;
      if (!buckets.has(key)) buckets.set(key, { mat, geos: [] });
      const g = obj.geometry.clone();
      g.applyMatrix4(obj.matrixWorld);
      buckets.get(key).geos.push(g);
    });
    const merged = new THREE.Group();
    buckets.forEach(({ mat, geos }) => {
      const mg = mergeGeometriesSimple(geos);
      geos.forEach((g) => g.dispose());
      if (!mg) return;
      const m = new THREE.Mesh(mg, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      merged.add(m);
    });
    if (!skipDispose) {
      rootGroup.traverse((obj) => {
        if (obj.isMesh && obj.geometry) obj.geometry.dispose();
      });
    }
    return merged;
  }

  // Strictly pure V4.5 mats.roofOrange materials for normal medieval buildings (zero red roof mixing!)
  function createBarcelonaMaterials(mats) {
    const seededRand = (seed) => window.MedievalAssets.mulberry32(seed || 2026);
    const srgbColor = (hex) => new THREE.Color(hex).convertSRGBToLinear();
    const srgbMat = (hex, extra) => new THREE.MeshStandardMaterial(Object.assign({ color: srgbColor(hex) }, extra || {}));

    function makePlazaCheckTex() {
      const sz = 512;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#b4a89a';
      ctx.fillRect(0, 0, sz, sz);
      const n = 8, cell = sz / n;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#9e8c7e' : '#c9beb0';
          ctx.fillRect(x * cell + 2, y * cell + 2, cell - 4, cell - 4);
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(3, 3);
      return tex;
    }

    function makeCompassTex() {
      const sz = 512;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d');
      const cx = sz * 0.5, cy = sz * 0.5;
      ctx.fillStyle = '#d4cec4';
      ctx.fillRect(0, 0, sz, sz);
      ctx.fillStyle = '#4c5158';
      ctx.beginPath(); ctx.arc(cx, cy, sz * 0.47, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8e2d8';
      ctx.beginPath(); ctx.arc(cx, cy, sz * 0.39, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.fillStyle = i % 2 === 0 ? '#3e434a' : '#7e766b';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a - 0.16) * sz * 0.14, cy + Math.sin(a - 0.16) * sz * 0.14);
        ctx.lineTo(cx + Math.cos(a) * sz * 0.36, cy + Math.sin(a) * sz * 0.36);
        ctx.lineTo(cx + Math.cos(a + 0.16) * sz * 0.14, cy + Math.sin(a + 0.16) * sz * 0.14);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#f2ede4';
      ctx.beginPath(); ctx.arc(cx, cy, sz * 0.08, 0, Math.PI * 2); ctx.fill();
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      return tex;
    }

    function makeFacadeTex(wallHex, timberHex, seed) {
      const sz = 256;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d');
      const rand = seededRand(seed);
      ctx.fillStyle = wallHex;
      ctx.fillRect(0, 0, sz, sz);
      ctx.fillStyle = '#b4aca0';
      ctx.fillRect(0, sz * 0.76, sz, sz * 0.24);
      ctx.fillStyle = '#453e38';
      for (let col = 0; col < 4; col++) ctx.fillRect(col * 64 + 14, sz * 0.80, 36, sz * 0.20);
      ctx.fillStyle = timberHex;
      ctx.fillRect(0, sz * 0.25, sz, 5);
      ctx.fillRect(0, sz * 0.50, sz, 5);
      ctx.fillRect(0, sz * 0.75, sz, 6);
      for (let col = 0; col <= 4; col++) ctx.fillRect(col * 64 - 2, 0, 4, sz * 0.76);
      for (let row = 0; row < 3; row++) {
        const wy = row * 64 + 14;
        for (let col = 0; col < 4; col++) {
          const wx = col * 64 + 18;
          ctx.fillStyle = timberHex;
          ctx.fillRect(wx - 3, wy - 3, 34, 40);
          ctx.fillStyle = rand() > 0.25 ? '#3b4856' : '#f2d38b';
          ctx.fillRect(wx, wy, 28, 34);
          ctx.fillStyle = '#e8e2d6';
          ctx.fillRect(wx + 13, wy, 2, 34);
          ctx.fillRect(wx, wy + 15, 28, 2);
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    }

    // V6.4 Parisian Haussmann Zinc / Slate Blue-Grey Roofs (harmonizes seamlessly with Shanghai Modern V2.1!)
    function makeParisZincTex(baseRgb, seed) {
      const sz = 256;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d');
      const rand = seededRand(seed);
      ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
      ctx.fillRect(0, 0, sz, sz);
      // Standing-seam zinc panels & subtle slate patina
      const cols = 16, colW = sz / cols;
      for (let i = 0; i < cols; i++) {
        const d = Math.round((rand() - 0.5) * 14);
        ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, baseRgb[0] + d))},${Math.max(0, Math.min(255, baseRgb[1] + d))},${Math.max(0, Math.min(255, baseRgb[2] + d + 2))})`;
        ctx.fillRect(i * colW + 1, 0, colW - 2, sz);
        // Subtle seam ridge shadow/highlight
        ctx.fillStyle = 'rgba(28,36,46,0.28)';
        ctx.fillRect(i * colW, 0, 1.5, sz);
        ctx.fillStyle = 'rgba(220,230,242,0.16)';
        ctx.fillRect(i * colW + 1.5, 0, 1, sz);
      }
      // Subtle horizontal slate/zinc lap lines
      for (let y = 0; y < sz; y += 32) {
        ctx.fillStyle = 'rgba(30,38,48,0.12)';
        ctx.fillRect(0, y, sz, 1);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(2, 2);
      return tex;
    }

    const parisZincA = new THREE.MeshStandardMaterial({
      map: makeParisZincTex([118, 130, 144], 301),
      roughness: 0.62, metalness: 0.22, side: THREE.DoubleSide,
    });
    const parisZincB = new THREE.MeshStandardMaterial({
      map: makeParisZincTex([136, 146, 158], 307),
      roughness: 0.64, metalness: 0.18, side: THREE.DoubleSide,
    });
    const parisZincC = new THREE.MeshStandardMaterial({
      map: makeParisZincTex([96, 108, 122], 313),
      roughness: 0.60, metalness: 0.24, side: THREE.DoubleSide,
    });

    return {
      whiteLimestone: srgbMat(0xe8e2d6, { roughness: 0.84, metalness: 0.02 }),
      whiteTrim:      srgbMat(0xd0c8ba, { roughness: 0.86, metalness: 0.02 }),
      redBrick:       srgbMat(0x964032, { roughness: 0.88, metalness: 0.02 }),
      roofBurgundy:   parisZincA,
      roofTerracotta: parisZincB,
      roofSienna:     parisZincC,
      roofOrange1:    parisZincA,
      roofOrange2:    parisZincB,
      roofOrange3:    parisZincC,
      roofCharcoal:   (mats && mats.roofSlate) ? mats.roofSlate : srgbMat(0x4a525c, { roughness: 0.82, metalness: 0.05 }),
      facades: [
        new THREE.MeshStandardMaterial({ map: makeFacadeTex('#efeae0', '#4a4e54', 11), roughness: 0.86 }),
        new THREE.MeshStandardMaterial({ map: makeFacadeTex('#e7e1d5', '#464a50', 22), roughness: 0.86 }),
        new THREE.MeshStandardMaterial({ map: makeFacadeTex('#dfd9cc', '#424850', 33), roughness: 0.86 }),
        new THREE.MeshStandardMaterial({ map: makeFacadeTex('#ece6db', '#4c5056', 44), roughness: 0.86 }),
        new THREE.MeshStandardMaterial({ map: makeFacadeTex('#e3ddd0', '#484c52', 55), roughness: 0.86 }),
      ],
      plazaCheck:     new THREE.MeshStandardMaterial({ map: makePlazaCheckTex(), roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -3 }),
      compassMosaic:  new THREE.MeshStandardMaterial({ map: makeCompassTex(), roughness: 0.86, polygonOffset: true, polygonOffsetFactor: -5 }),
      sidewalkStone:  srgbMat(0xc4beb2, { roughness: 0.90, polygonOffset: true, polygonOffsetFactor: -1 }),
      parkGreen:      srgbMat(0x476838, { roughness: 0.96, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: -2 }),
      plinthStone:    srgbMat(0xa8a092, { roughness: 0.90 }),
      timberTrim:     srgbMat(0x4a3626, { roughness: 0.88 }),
      winGlassDark:   srgbMat(0x2f3c4c, { roughness: 0.30, metalness: 0.22 }),
      winGlassWarm:   srgbMat(0xebc678, { roughness: 0.42, metalness: 0.05 }),
      winFrameLight:  srgbMat(0xede7dc, { roughness: 0.84 }),
      shopRecess:     srgbMat(0x2d2926, { roughness: 0.72 }),
      shutterColors:  [srgbMat(0x3f624b, { roughness: 0.85 }), srgbMat(0x6e5c48, { roughness: 0.85 }), srgbMat(0x88765e, { roughness: 0.85 })],
      awningColors:   [srgbMat(0xc4945a, { roughness: 0.86 }), srgbMat(0x4a6b52, { roughness: 0.86 }), srgbMat(0xb68a5c, { roughness: 0.86 })],
      ironRailing:    srgbMat(0x2a3038, { roughness: 0.52, metalness: 0.48 }),
      flowerLeaf:     srgbMat(0x3d6d34, { roughness: 0.90 }),
    };
  }

  function buildRoadStripeMat(bgHex, dashHex, doubleCenter, polyOffsetFactor) {
    // 256x128 dual-band asphalt texture:
    //   u in [0.00, 0.50]: full carriageway with curbs + lane markings
    //   u in [0.50, 1.00]: junction/setback carriageway with curbs + plain asphalt (no center markings)
    //   u in [0.58, 0.92]: pure asphalt interior for round caps & corner join discs
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for (let i = 0; i < 1200; i++) ctx.fillRect((i * 37) % 256, (i * 53) % 128, 2, 2);
    // Left half [0..128]: striped road + curbs
    ctx.fillStyle = '#c8c4bc';
    ctx.fillRect(0, 0, 7, 128);
    ctx.fillRect(121, 0, 7, 128);
    ctx.fillStyle = dashHex;
    if (doubleCenter) {
      ctx.fillRect(60, 0, 3, 128);
      ctx.fillRect(65, 0, 3, 128);
      ctx.fillStyle = 'rgba(240,242,246,0.75)';
      ctx.fillRect(32, 16, 3, 44);
      ctx.fillRect(93, 16, 3, 44);
    } else {
      ctx.fillRect(62, 18, 4, 48);
    }
    // Right half [128..256]: pure intersection/setback asphalt (no curbs cutting across crossings)

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    const pof = Number.isFinite(polyOffsetFactor) ? polyOffsetFactor : -3;
    return new THREE.MeshStandardMaterial({
      map: tex, roughness: 0.88, metalness: 0.04,
      polygonOffset: true, polygonOffsetFactor: pof, polygonOffsetUnits: pof,
    });
  }

  // Preprocess raw streamline polyline:
  // 1) Merge consecutive points closer than 0.8m (preserving endpoints)
  // 2) Iteratively remove 180-degree hairpin/switchback spikes where cos(angle) < -0.35
  function cleanRoadPolyline(rawPts, stats) {
    if (!rawPts || rawPts.length < 2) return null;
    const MERGE_DIST = 0.8;
    const SPIKE_COS = -0.35;

    let pts = [{ x: rawPts[0].x, y: rawPts[0].y }];
    for (let k = 1; k < rawPts.length; k++) {
      const p = rawPts[k];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      const last = pts[pts.length - 1];
      const d = Math.hypot(p.x - last.x, p.y - last.y);
      if (d < MERGE_DIST) {
        if (k === rawPts.length - 1 && pts.length >= 2) {
          pts[pts.length - 1] = { x: p.x, y: p.y };
        }
        if (stats) stats.mergedPts++;
        continue;
      }
      pts.push({ x: p.x, y: p.y });
    }
    if (pts.length < 2) return null;

    // Iteratively strip hairpin spikes (cos < -0.35) without straightening normal curves
    for (let pass = 0; pass < 8 && pts.length >= 3; pass++) {
      let changed = false;
      const next = [pts[0]];
      for (let k = 1; k < pts.length - 1; k++) {
        const a = next[next.length - 1];
        const b = pts[k];
        const c = pts[k + 1];
        const v1x = b.x - a.x, v1y = b.y - a.y;
        const v2x = c.x - b.x, v2y = c.y - b.y;
        const l1 = Math.hypot(v1x, v1y);
        const l2 = Math.hypot(v2x, v2y);
        if (l1 < MERGE_DIST) {
          changed = true;
          if (stats) stats.mergedPts++;
          continue;
        }
        if (l2 < 1e-4) {
          changed = true;
          continue;
        }
        const cosA = (v1x * v2x + v1y * v2y) / (l1 * l2);
        if (cosA < SPIKE_COS) {
          changed = true;
          if (stats) stats.spikesRemoved++;
          continue;
        }
        next.push(b);
      }
      const tail = pts[pts.length - 1];
      if (Math.hypot(tail.x - next[next.length - 1].x, tail.y - next[next.length - 1].y) >= 0.25) {
        next.push(tail);
      } else if (next.length >= 2) {
        next[next.length - 1] = tail;
      }
      pts = next;
      if (!changed) break;
    }
    return pts.length >= 2 ? pts : null;
  }

  function _segIntersect2D(ax, ay, bx, by, cx, cy, dx, dy) {
    const rX = bx - ax, rY = by - ay;
    const sX = dx - cx, sY = dy - cy;
    const denom = rX * sY - rY * sX;
    if (Math.abs(denom) < 1e-6) return -1;
    const qpx = cx - ax, qpy = cy - ay;
    const t = (qpx * sY - qpy * sX) / denom;
    const u = (qpx * rY - qpy * rX) / denom;
    if (t >= 0.02 && t <= 0.98 && u >= 0.02 && u <= 0.98) return t;
    return -1;
  }

  function buildPolylineRoadMesh(polylines, halfW, mat, groundY, yOff, opts) {
    const pos = [], norm = [], uvs = [], idx = [];
    let vOff = 0;
    const MAX_STEP = 10.0;
    const DISC_SEGS = 12;
    const setbackMarkings = !!(opts && opts.setbackMarkings);
    const stats = (opts && opts.stats) || { cleanedLines: 0, spikesRemoved: 0, mergedPts: 0, intersectionsCleared: 0 };

    // 1) Clean all polylines (merge <0.8m + strip cos < -0.35 hairpin spikes)
    const cleaned = [];
    for (let i = 0; i < polylines.length; i++) {
      const cp = cleanRoadPolyline(polylines[i], stats);
      if (cp) cleaned.push(cp);
    }
    stats.cleanedLines += cleaned.length;
    if (!cleaned.length) return null;

    // 2) Spatial grid of segments for L1/L2 intersection lane-marking setback
    const CELL = 45.0;
    const grid = new Map();
    const allCrossSegs = [];
    if (setbackMarkings) {
      const addSegsToGrid = (lines, segHalfW, groupIdOffset) => {
        for (let li = 0; li < lines.length; li++) {
          const pts = lines[li];
          if (!pts || pts.length < 2) continue;
          for (let k = 0; k < pts.length - 1; k++) {
            const a = pts[k], b = pts[k + 1];
            const segIdx = allCrossSegs.length;
            allCrossSegs.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, hw: segHalfW, lid: groupIdOffset + li });
            const minX = Math.floor(Math.min(a.x, b.x) / CELL);
            const maxX = Math.floor(Math.max(a.x, b.x) / CELL);
            const minY = Math.floor(Math.min(a.y, b.y) / CELL);
            const maxY = Math.floor(Math.max(a.y, b.y) / CELL);
            for (let gx = minX; gx <= maxX; gx++) {
              for (let gy = minY; gy <= maxY; gy++) {
                const key = gx + ',' + gy;
                let bucket = grid.get(key);
                if (!bucket) { bucket = []; grid.set(key, bucket); }
                bucket.push(segIdx);
              }
            }
          }
        }
      };
      addSegsToGrid(cleaned, halfW, 0);
      if (opts && Array.isArray(opts.crossLayers)) {
        for (let ci = 0; ci < opts.crossLayers.length; ci++) {
          const cl = opts.crossLayers[ci];
          if (cl && cl.lines && cl.lines.length) {
            addSegsToGrid(cl.lines, cl.halfW || halfW, (ci + 1) * 100000);
          }
        }
      }
    }

    // Helper: emit a terrain-conforming 12-sided pure-asphalt disc at (cx, cz)
    const emitDisc = (cx, cz, yBase) => {
      const cy0 = groundY(cx, cz);
      const centerIdx = vOff;
      pos.push(cx, cy0 + yBase, cz);
      norm.push(0, 1, 0);
      uvs.push(0.75, 0.5);
      vOff++;
      for (let s = 0; s < DISC_SEGS; s++) {
        const ang = (s / DISC_SEGS) * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const px = cx + ca * halfW;
        const pz = cz + sa * halfW;
        const py = Math.max(groundY(px, pz), cy0) + yBase;
        pos.push(px, py, pz);
        norm.push(0, 1, 0);
        uvs.push(0.75 + ca * 0.14, 0.5 + sa * 0.14);
        vOff++;
      }
      for (let s = 0; s < DISC_SEGS; s++) {
        const i1 = centerIdx + 1 + s;
        const i2 = centerIdx + 1 + ((s + 1) % DISC_SEGS);
        // Upward (+Y) winding in XZ plane: (center, next, curr)
        idx.push(centerIdx, i2, i1);
      }
    };

    // Helper: emit one exact-width rectangle sub-segment between (x0,z0) and (x1,z1)
    const emitQuad = (x0, z0, x1, z1, nx, nz, d0, d1, yBase, plainAsphalt) => {
      const uL = plainAsphalt ? 0.502 : 0.002;
      const uR = plainAsphalt ? 0.998 : 0.498;
      const lx0 = x0 + nx * halfW, lz0 = z0 + nz * halfW;
      const rx0 = x0 - nx * halfW, rz0 = z0 - nz * halfW;
      const lx1 = x1 + nx * halfW, lz1 = z1 + nz * halfW;
      const rx1 = x1 - nx * halfW, rz1 = z1 - nz * halfW;
      const cy0 = groundY(x0, z0), cy1 = groundY(x1, z1);
      const ly0 = Math.max(groundY(lx0, lz0), cy0) + yBase;
      const ry0 = Math.max(groundY(rx0, rz0), cy0) + yBase;
      const ly1 = Math.max(groundY(lx1, lz1), cy1) + yBase;
      const ry1 = Math.max(groundY(rx1, rz1), cy1) + yBase;
      pos.push(
        lx0, ly0, lz0,
        rx0, ry0, rz0,
        lx1, ly1, lz1,
        rx1, ry1, rz1
      );
      norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      uvs.push(uL, d0 * 0.08, uR, d0 * 0.08, uL, d1 * 0.08, uR, d1 * 0.08);
      idx.push(vOff, vOff + 2, vOff + 1, vOff + 1, vOff + 2, vOff + 3);
      vOff += 4;
    };

    // 3) Build exact-width terrain-hugging segments + round caps & round corner joins
    for (let i = 0; i < cleaned.length; i++) {
      const pts = cleaned[i];
      // Deterministic tiny per-polyline micro-lift (0..0.0144m) eliminates same-tier Z-fighting
      // while staying far below the 0.07m+ inter-tier elevation separation
      const polyJitter = ((i * 7) % 13) * 0.0012;
      const segY = yOff + polyJitter;
      // Round caps/joins sit 0.8mm below their own striped segments to prevent self Z-fighting
      const discY = segY - 0.0008;

      // Cumulative arc length along cleaned polyline
      const cumDist = new Float64Array(pts.length);
      for (let k = 1; k < pts.length; k++) {
        cumDist[k] = cumDist[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
      }
      const totalLen = cumDist[pts.length - 1];
      if (totalLen < 0.25) continue;

      // Compute plain-asphalt setback intervals [s0, s1] along arc length for L1/L2 markings
      const setbackIntervals = [];
      if (setbackMarkings) {
        const endPad = Math.min(totalLen * 0.38, halfW * 1.18);
        setbackIntervals.push([0, endPad]);
        setbackIntervals.push([totalLen - endPad, totalLen]);

        // Also suppress markings across mid-segment T/cross intersections
        const checked = new Set();
        for (let k = 0; k < pts.length - 1; k++) {
          const a = pts[k], b = pts[k + 1];
          const segLen = cumDist[k + 1] - cumDist[k];
          if (segLen < 0.2) continue;
          const minX = Math.floor(Math.min(a.x, b.x) / CELL);
          const maxX = Math.floor(Math.max(a.x, b.x) / CELL);
          const minY = Math.floor(Math.min(a.y, b.y) / CELL);
          const maxY = Math.floor(Math.max(a.y, b.y) / CELL);
          for (let gx = minX; gx <= maxX; gx++) {
            for (let gy = minY; gy <= maxY; gy++) {
              const bucket = grid.get(gx + ',' + gy);
              if (!bucket) continue;
              for (let bi = 0; bi < bucket.length; bi++) {
                const sIdx = bucket[bi];
                const key = (k << 20) ^ sIdx;
                if (checked.has(key)) continue;
                checked.add(key);
                const os = allCrossSegs[sIdx];
                if (os.lid === i) continue;
                const t = _segIntersect2D(a.x, a.y, b.x, b.y, os.ax, os.ay, os.bx, os.by);
                if (t >= 0) {
                  const crossD = cumDist[k] + t * segLen;
                  const pad = os.hw + halfW * 0.45;
                  setbackIntervals.push([Math.max(0, crossD - pad), Math.min(totalLen, crossD + pad)]);
                  stats.intersectionsCleared++;
                }
              }
            }
          }
        }
      }

      const isInSetback = (dMid) => {
        for (let si = 0; si < setbackIntervals.length; si++) {
          const iv = setbackIntervals[si];
          if (dMid >= iv[0] && dMid <= iv[1]) return true;
        }
        return false;
      };

      // Emit exact-width subdivided rectangles per segment
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k], b = pts[k + 1];
        const dx = b.x - a.x, dz = b.y - a.y;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 0.15) continue;
        const nx = -dz / segLen, nz = dx / segLen;
        const dStart = cumDist[k], dEnd = cumDist[k + 1];

        // Collect split parameters along [0, 1] for terrain conformance & crisp marking setback edges
        const splits = [0, 1];
        const steps = Math.max(1, Math.ceil(segLen / MAX_STEP));
        for (let s = 1; s < steps; s++) splits.push(s / steps);
        if (setbackMarkings) {
          for (let si = 0; si < setbackIntervals.length; si++) {
            const iv = setbackIntervals[si];
            if (iv[0] > dStart + 0.05 && iv[0] < dEnd - 0.05) splits.push((iv[0] - dStart) / segLen);
            if (iv[1] > dStart + 0.05 && iv[1] < dEnd - 0.05) splits.push((iv[1] - dStart) / segLen);
          }
        }
        splits.sort((u, v) => u - v);

        for (let sp = 0; sp < splits.length - 1; sp++) {
          const t0 = splits[sp], t1 = splits[sp + 1];
          if (t1 - t0 < 1e-4) continue;
          const x0 = a.x + dx * t0, z0 = a.y + dz * t0;
          const x1 = a.x + dx * t1, z1 = a.y + dz * t1;
          const d0 = dStart + segLen * t0;
          const d1 = dStart + segLen * t1;
          const plain = setbackMarkings ? isInSetback((d0 + d1) * 0.5) : false;
          emitQuad(x0, z0, x1, z1, nx, nz, d0, d1, segY, plain);
        }
      }

      // Emit 12-sided terrain-conforming round cap & round corner-join discs at every vertex
      for (let k = 0; k < pts.length; k++) {
        emitDisc(pts[k].x, pts[k].y, discY);
      }
    }

    if (pos.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    m.userData.roadStats = stats;
    return m;
  }

  function buildOldTownRoadMesh(medRoads, mat, groundY) {
    const pos = [], norm = [], uvs = [], idx = [];
    let vOff = 0;
    for (let i = 0; i < medRoads.length; i++) {
      const r = medRoads[i];
      if (!Number.isFinite(r.ax) || !Number.isFinite(r.bx)) continue;
      const dx = r.bx - r.ax, dz = r.by - r.ay;
      const len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      const hw = (r.historicTier === 'secondary_arterial' || r.tier === 'major') ? 3.8 : (r.tier === 'arterial' ? 2.6 : 1.55);
      const nx = -dz / len, nz = dx / len;
      const yOff = (r.tier === 'major') ? 0.10 : (r.tier === 'arterial' ? 0.08 : 0.06);
      const x0L = r.ax + nx * hw, z0L = r.ay + nz * hw;
      const x0R = r.ax - nx * hw, z0R = r.ay - nz * hw;
      const x1L = r.bx + nx * hw, z1L = r.by + nz * hw;
      const x1R = r.bx - nx * hw, z1R = r.by - nz * hw;
      pos.push(
        x0L, groundY(x0L, z0L) + yOff, z0L,
        x0R, groundY(x0R, z0R) + yOff, z0R,
        x1L, groundY(x1L, z1L) + yOff, z1L,
        x1R, groundY(x1R, z1R) + yOff, z1R
      );
      norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      uvs.push(0.002, 0, 0.498, 0, 0.002, len * 0.09, 0.498, len * 0.09);
      idx.push(vOff, vOff + 2, vOff + 1, vOff + 1, vOff + 2, vOff + 3);
      vOff += 4;
    }
    if (pos.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    return m;
  }

  function createInstancedPrototypePool(protoGroup, maxCount) {
    protoGroup.updateMatrixWorld(true);
    const parts = [];
    const box = new THREE.Box3().setFromObject(protoGroup);
    const size = new THREE.Vector3();
    box.getSize(size);
    const minY = box.min.y;
    const baseW = Math.max(1, size.x);
    const baseD = Math.max(1, size.z);
    const baseH = Math.max(1, size.y);

    protoGroup.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry || !obj.material) return;
      const g = obj.geometry.clone();
      g.applyMatrix4(obj.matrixWorld);
      g.translate(0, -minY, 0);
      const im = new THREE.InstancedMesh(g, obj.material, Math.max(1, maxCount));
      im.count = 0;
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      parts.push(im);
    });

    const group = new THREE.Group();
    parts.forEach((p) => group.add(p));
    const dummy = new THREE.Object3D();

    return {
      group,
      baseW, baseD, baseH,
      setInstances(list) {
        const n = Math.min(list.length, maxCount);
        for (let i = 0; i < n; i++) {
          const it = list[i];
          dummy.position.set(it.x, it.y, it.z);
          dummy.rotation.set(0, it.rotY || 0, 0);
          dummy.scale.set(it.sx || 1, it.sy || 1, it.sz || 1);
          dummy.updateMatrix();
          for (let p = 0; p < parts.length; p++) parts[p].setMatrixAt(i, dummy.matrix);
        }
        for (let p = 0; p < parts.length; p++) {
          parts[p].count = n;
          parts[p].instanceMatrix.needsUpdate = true;
        }
        return n;
      },
    };
  }

  class CrossEraTown3DApp {
    constructor(canvas) {
      this.canvas = canvas;
      this.state = { seed: 2026, terrainArchetype: 'inland_hills', industrialTriggerPct: 68 };
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
        this._needsRender = true;
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 0.98;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0xc8e4f4);
      this.scene.fog = new THREE.FogExp2(0xcde4f2, 0.00018);

      this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 1.2, 26000);
      this.camTarget = new THREE.Vector3(0, 6, 0);
      this.camSpherical = { radius: 220, theta: 0.72, phi: 0.85 };
      this._initLights();
      this._initControls();

      const LOD6 = window.City3D.CrossEraLOD6;
      this.lodCfg = Object.assign({}, LOD6.DEFAULT_LOD_CFG);
      this.lodHeatMode = false;
      this.forceLod = -1;
      this.modernLod6 = null;
      this.polyModernLod6 = null;
      this.oldTownLod6 = null;
      this.heroCathedralLod6 = null;
      this.heroChurchLod6 = null;
      this._lodTelemetry = { agl: 0, domLod: 0, modern: [0,0,0,0,0,0], oldTownBlocks: [0,0,0,0,0,0], oldTownParcels: [0,0,0,0,0,0] };
      this._onTelemetryCb = null;

      this.medAdapter = { mats: window.MedievalAssets.createMaterials() };
      this.barcelonaMats = createBarcelonaMaterials(this.medAdapter.mats);
      this.modernRoadMats = {
        oldtown: buildRoadStripeMat('#565b63', 'rgba(235,235,235,0.55)', false, -1),
        highway: buildRoadStripeMat('#323842', '#e8a838', true, -5),
        major:   buildRoadStripeMat('#3d434d', '#e4c258', true, -4),
        arterial:buildRoadStripeMat('#4a505a', '#e6e8ec', false, -3),
        minor:   buildRoadStripeMat('#5b626c', 'rgba(230,234,238,0.50)', false, -2),
      };

      this._initHeroLandmarks();
      this.scultaCatalog = {};
      this.scultaLoaded = false;

      this.dynamicGroup = new THREE.Group();
      this.scene.add(this.dynamicGroup);

      window.addEventListener('resize', () => {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight, false);
        this._needsRender = true;
      });

      this._needsRender = true;
      this._lastCamSig = '';
      this._renderOnce = () => {
        this._needsRender = true;
      this.updateLOD6(true);
        this.renderer.render(this.scene, this.camera);
        this._needsRender = false;
      };
      this._animate = () => {
        requestAnimationFrame(this._animate);
        const cp = this.camera.position;
        const cq = this.camera.quaternion;
        const sig = `${cp.x.toFixed(2)},${cp.y.toFixed(2)},${cp.z.toFixed(2)},${cq.x.toFixed(4)},${cq.y.toFixed(4)},${cq.z.toFixed(4)},${cq.w.toFixed(4)}`;
        if (this._needsRender || sig !== this._lastCamSig) {
          this._lastCamSig = sig;
          this._needsRender = false;
          this.updateLOD6(false);
          this.renderer.render(this.scene, this.camera);
        }
      };
      requestAnimationFrame(this._animate);
    }

    _initLights() {
      const hemi = new THREE.HemisphereLight(0xdff0ff, 0x6c7c58, 0.68);
      this.scene.add(hemi);
      const sun = new THREE.DirectionalLight(0xfff4df, 1.22);
      sun.position.set(520, 760, 440);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.left = -900;
      sun.shadow.camera.right = 900;
      sun.shadow.camera.top = 900;
      sun.shadow.camera.bottom = -900;
      sun.shadow.camera.near = 100;
      sun.shadow.camera.far = 2400;
      sun.shadow.bias = -0.0005;
      this.scene.add(sun);
      this.sun = sun;
    }

    _initControls() {
      let dragging = false, panMode = false, lx = 0, ly = 0;
      const updateCam = () => {
        const s = this.camSpherical;
        s.phi = Math.max(0.14, Math.min(1.48, s.phi));
        s.radius = Math.max(35, Math.min(4600, s.radius));
        const sinP = Math.sin(s.phi);
        this.camera.position.set(
          this.camTarget.x + s.radius * sinP * Math.sin(s.theta),
          this.camTarget.y + s.radius * Math.cos(s.phi),
          this.camTarget.z + s.radius * sinP * Math.cos(s.theta)
        );
        this.camera.lookAt(this.camTarget);
      };
      this._updateCam = updateCam;
      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      this.canvas.addEventListener('pointerdown', (e) => {
        dragging = true; panMode = (e.button === 2 || e.shiftKey); lx = e.clientX; ly = e.clientY;
      });
      window.addEventListener('pointerup', () => { dragging = false; });
      window.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - lx, dy = e.clientY - ly;
        lx = e.clientX; ly = e.clientY;
        if (panMode) {
          const scale = this.camSpherical.radius * 0.0014;
          const sinT = Math.sin(this.camSpherical.theta), cosT = Math.cos(this.camSpherical.theta);
          this.camTarget.x -= (dx * cosT + dy * sinT) * scale;
          this.camTarget.z -= (-dx * sinT + dy * cosT) * scale;
        } else {
          this.camSpherical.theta -= dx * 0.006;
          this.camSpherical.phi -= dy * 0.006;
        }
        updateCam();
      });
      this.canvas.addEventListener('wheel', (e) => {
        this.camSpherical.radius *= (1 + Math.sign(e.deltaY) * 0.11);
        updateCam();
      }, { passive: true });
    }

    _initHeroLandmarks() {
      const A = window.MedievalAssets;
      const LOD6 = window.City3D.CrossEraLOD6;
      if (A && A.createWhiteGothicCathedral) {
        this.heroCathedralLod6 = LOD6.createHeroLandmarkLOD6(this.scene, 'white_gothic_cathedral', A.createWhiteGothicCathedral, this.medAdapter.mats, 1.0);
        this.heroCathedral = this.heroCathedralLod6.root;
      }
      if (A && A.createRedBrickGothicChurch) {
        this.heroChurchLod6 = LOD6.createHeroLandmarkLOD6(this.scene, 'red_brick_gothic_church', A.createRedBrickGothicChurch, this.medAdapter.mats, 1.0);
        this.heroChurch = this.heroChurchLod6.root;
      }
    }

    async loadScultaAssets(onProgress) {
      if (this.scultaLoaded && Object.keys(this.scultaCatalog).length > 0) return this.scultaCatalog;
      let assetEntries = [];
      if (window.__SCULTA_MANIFEST_LOD02__ && location.protocol === 'file:') {
        this.scultaManifest = window.__SCULTA_MANIFEST_LOD02__;
        assetEntries = window.__SCULTA_MANIFEST_LOD02__.assets || [];
      } else {
        try {
          const resp = await fetch('vendor/modern_sculta_glb/manifest_lod0_lod2.json');
          if (resp.ok) {
            const manifest = await resp.json();
            this.scultaManifest = manifest;
            assetEntries = Array.isArray(manifest.assets) ? manifest.assets : manifest;
          }
        } catch (_) {}
        if (!assetEntries.length && window.__SCULTA_MANIFEST_LOD02__) {
          this.scultaManifest = window.__SCULTA_MANIFEST_LOD02__;
          assetEntries = window.__SCULTA_MANIFEST_LOD02__.assets || [];
        } else if (!assetEntries.length && window.__SCULTA_GLB_B64__) {
          assetEntries = Object.keys(window.__SCULTA_GLB_B64__);
        }
      }
      this.scultaCatalog = await window.City3D.ScultaGlbLoader.loadScultaCatalog(
        'vendor/modern_sculta_glb',
        assetEntries,
        onProgress
      );
      this.scultaLoaded = true;
      if (window.__SCULTA_GLB_B64__) window.__SCULTA_GLB_B64__ = null;
      return this.scultaCatalog;
    }

    sampleTerrainHeight(x, z) {
      return mapNormalizedHeightToMeters(sampleBayFieldRawH(this.bayField, x, z));
    }

    _disposeDynamicGroup() {
      const matsToDispose = new Set();
      while (this.dynamicGroup.children.length > 0) {
        const ch = this.dynamicGroup.children[0];
        this.dynamicGroup.remove(ch);
        ch.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            const arr = Array.isArray(obj.material) ? obj.material : [obj.material];
            arr.forEach((m) => {
              if (m && m._v63Owned) matsToDispose.add(m);
            });
          }
        });
      }
      matsToDispose.forEach((m) => m.dispose());
      this.lodForest = null;
      this.modernLod6 = null;
      this.polyModernLod6 = null;
      this.oldTownLod6 = null;
    }

    _buildTerrainAndWater(sim) {
      const bf = sim.bayField;
      const half = bf ? bf.halfM : 2400;
      const ox = bf ? bf.originX : 0;
      const oz = bf ? bf.originY : 0;
      const segs = 220;
      const geo = new THREE.PlaneGeometry(half * 2, half * 2, segs, segs);
      geo.rotateX(-Math.PI / 2);

      // Smooth bilinear value noise & 3-octave FBM (eliminates blocky hash2 grid artifacts)
      const smoothNoise2D = (x, y) => {
        const xi = Math.floor(x), yi = Math.floor(y);
        const xf = x - xi, yf = y - yi;
        const u = xf * xf * (3 - 2 * xf);
        const v = yf * yf * (3 - 2 * yf);
        const a = hash2(xi, yi);
        const b = hash2(xi + 1, yi);
        const c = hash2(xi, yi + 1);
        const d = hash2(xi + 1, yi + 1);
        return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
      };
      const fbm2D = (x, y) => (
        smoothNoise2D(x, y) * 0.56 +
        smoothNoise2D(x * 2.07 + 17.3, y * 2.07 + 9.1) * 0.29 +
        smoothNoise2D(x * 4.21 + 31.7, y * 4.21 + 43.2) * 0.15
      );
      const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
      const lerpRGB = (c0, c1, t) => {
        const k = Math.max(0, Math.min(1, t));
        return [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k];
      };

      const pos = geo.attributes.position;
      let minElev = Infinity, maxElev = -Infinity, waterVerts = 0, mtnVerts = 0;
      let lakeX = 0, lakeZ = 0, mtnFocus = { x: 0, z: 0, y: -999 };

      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i) - ox;
        const wz = pos.getZ(i) - oz;
        pos.setX(i, wx);
        pos.setZ(i, wz);
        const rawH = sampleBayFieldRawH(bf, wx, wz);
        const y = mapNormalizedHeightToMeters(rawH);
        pos.setY(i, y);
        if (y < minElev) minElev = y;
        if (y > maxElev) { maxElev = y; mtnFocus = { x: wx, z: wz, y }; }
        if (y < 0) { waterVerts++; lakeX += wx; lakeZ += wz; }
        else if (y >= 24) { mtnVerts++; }
      }
      geo.computeVertexNormals();

      // V7.8.1: Bake 2048x2048 Terrain Splatmap (Planet-2 natural lush meadow grass + sculpted rocky mountains + sand shoreline)
      const SPLAT_SZ = 2048;
      const splatCanvas = document.createElement('canvas');
      splatCanvas.width = SPLAT_SZ;
      splatCanvas.height = SPLAT_SZ;
      const sctx = splatCanvas.getContext('2d');
      const wToPx = (wx) => ((wx + ox + half) / (half * 2)) * SPLAT_SZ;
      const zToPy = (wz) => ((wz + oz + half) / (half * 2)) * SPLAT_SZ;
      const pxPerM = SPLAT_SZ / (half * 2);

      // Planet-2 Reference Palette (TRUE sRGB, decoded via splatTex.encoding = sRGBEncoding)
      const C_SEABED   = [186, 178, 146]; // warm sandy lakebed visible at shore
      const C_SHORE    = [212, 204, 168]; // Planet-2 warm beige shoreline rim
      const C_GRASS_LO = [132, 178, 88];  // Planet-2 natural sunlit meadow green
      const C_GRASS_HI = [104, 150, 68];  // Planet-2 lush natural grass green
      const C_GRASS_W  = [178, 176, 124]; // Planet-2 warm dry meadow/sand-loam transition
      const C_SLOPE_GR = [88, 126, 62];   // deeper foothill moss green
      const C_ROCK_DK  = [96, 100, 92];   // Planet-2 sculpted mountain slate-grey rock
      const C_ROCK_LT  = [136, 134, 124]; // Planet-2 sunlit ridge rock
      const C_PEAK_LT  = [174, 172, 164]; // high peak rocky ridge highlight

      const imgData = sctx.createImageData(SPLAT_SZ, SPLAT_SZ);
      const pxArr = imgData.data;
      const step = 2;
      const gradD = 14.0; // meters for smooth slope/hillshade sampling
      const sunDx = 0.56, sunDz = 0.48, sunDy = 0.67; // matches directional sun

      for (let py = 0; py < SPLAT_SZ; py += step) {
        const wz = ((py + 0.5) / SPLAT_SZ) * (half * 2) - half - oz;
        for (let px = 0; px < SPLAT_SZ; px += step) {
          const wx = ((px + 0.5) / SPLAT_SZ) * (half * 2) - half - ox;
          const y = mapNormalizedHeightToMeters(sampleBayFieldRawH(bf, wx, wz));
          const yR = mapNormalizedHeightToMeters(sampleBayFieldRawH(bf, wx + gradD, wz));
          const yD = mapNormalizedHeightToMeters(sampleBayFieldRawH(bf, wx, wz + gradD));
          const dhx = (yR - y) / gradD;
          const dhz = (yD - y) / gradD;
          const slope = Math.hypot(dhx, dhz);

          // Normal-based subtle hillshade for mountain relief clarity from high altitude
          const invL = 1.0 / Math.hypot(-dhx, 1.0, -dhz);
          const nx = -dhx * invL, ny = invL, nz = -dhz * invL;
          const ndotl = Math.max(0.25, nx * sunDx + ny * sunDy + nz * sunDz);
          const reliefShade = 0.68 + 0.44 * ndotl;

          const fMacro = fbm2D(wx * 0.0018, wz * 0.0018);
          const fMed   = fbm2D(wx * 0.0075 + 5.2, wz * 0.0075 + 11.4);
          const fFine  = smoothNoise2D(wx * 0.032, wz * 0.032);

          let rgb;
          if (y < 0.0) {
            // Sandy lakebed under shallow water
            rgb = lerpRGB(C_SEABED, [52, 108, 134], Math.min(1, -y / 5.5));
          } else if (y < 2.8) {
            // Planet-2 warm beige shore smoothly blending into lush meadow grass
            const tShore = Math.pow(y / 2.8, 0.82);
            const gBase = lerpRGB(C_GRASS_LO, C_GRASS_HI, fMed);
            rgb = lerpRGB(C_SHORE, gBase, tShore);
          } else {
            // Planet-2 lush natural meadow with gentle warm-loam patches
            let gBase = lerpRGB(C_GRASS_HI, C_GRASS_LO, fMacro * 0.65 + fMed * 0.35);
            const warmPatch = Math.max(0, (fMacro - 0.64) / 0.36) * 0.42;
            if (warmPatch > 0) gBase = lerpRGB(gBase, C_GRASS_W, warmPatch);

            // Smooth foothill transition (y > 15.5m)
            const tHill = Math.max(0, Math.min(1, (y - 15.5) / 14.0));
            rgb = lerpRGB(gBase, C_SLOPE_GR, tHill * 0.72);

            // Sculpted mountain rock exposure driven by BOTH elevation (18m..58m) AND slope (>0.025)
            const elevRock = Math.max(0, Math.min(1, (y - 18.0) / 24.0));
            const slopeRock = Math.max(0, Math.min(1, (slope - 0.024) / 0.075));
            const rockMix = Math.max(0, Math.min(1, Math.max(elevRock * 0.94, slopeRock * 0.86) + (fMed - 0.5) * 0.16));
            if (rockMix > 0.02) {
              let rockCol = lerpRGB(C_ROCK_DK, C_ROCK_LT, fMed * 0.68 + fFine * 0.32);
              if (y > 42.0) {
                const peakT = Math.min(1, (y - 42.0) / 20.0);
                rockCol = lerpRGB(rockCol, C_PEAK_LT, peakT * 0.72);
              }
              rgb = lerpRGB(rgb, rockCol, rockMix);
            }
          }

          // Apply subtle natural terrain micro-variation + hillshade relief
          const micro = 0.96 + fFine * 0.08;
          const r = Math.max(0, Math.min(255, Math.round(rgb[0] * micro * reliefShade)));
          const g = Math.max(0, Math.min(255, Math.round(rgb[1] * micro * reliefShade)));
          const b = Math.max(0, Math.min(255, Math.round(rgb[2] * micro * reliefShade)));

          for (let dy = 0; dy < step; dy++) {
            const rowOff = (py + dy) * SPLAT_SZ;
            for (let dx = 0; dx < step; dx++) {
              const idx4 = (rowOff + px + dx) * 4;
              pxArr[idx4] = r;
              pxArr[idx4 + 1] = g;
              pxArr[idx4 + 2] = b;
              pxArr[idx4 + 3] = 255;
            }
          }
        }
      }
      sctx.putImageData(imgData, 0, 0);

      const fillPolySplat = (poly, fillStyle, strokeStyle, strokePx) => {
        if (!poly || poly.length < 3) return;
        sctx.beginPath();
        sctx.moveTo(wToPx(poly[0].x), zToPy(poly[0].y));
        for (let k = 1; k < poly.length; k++) {
          sctx.lineTo(wToPx(poly[k].x), zToPy(poly[k].y));
        }
        sctx.closePath();
        if (fillStyle) {
          sctx.fillStyle = fillStyle;
          sctx.fill();
        }
        if (strokeStyle && strokePx > 0) {
          sctx.strokeStyle = strokeStyle;
          sctx.lineWidth = strokePx;
          sctx.lineJoin = 'round';
          sctx.stroke();
        }
      };

      // 2) Modern Parks: rich park turf harmonized with Planet-2 meadow
      const modParks = sim.modernParks || [];
      for (let i = 0; i < modParks.length; i++) {
        fillPolySplat(modParks[i].poly, '#58943c', '#457a2e', 1.2);
      }

      // 3) Zoned Concrete / Stone Plazas
      const splatPlazas = sim.modernPlazas || (sim.modernBldgGen && sim.modernBldgGen.plazas) || [];
      for (let i = 0; i < splatPlazas.length; i++) {
        const pl = splatPlazas[i];
        const k = pl.kind || (pl.ring === 'cbd_paris' ? 'cbd_plaza' : (pl.ring === 'industrial' ? 'industrial_yard' : (pl.ring === 'seam_london' ? 'pocket_plaza' : 'civic_plaza')));
        if (k === 'cbd_plaza') {
          fillPolySplat(pl.poly, '#a6aeb8', '#89929d', 1.4);
        } else if (k === 'industrial_yard') {
          fillPolySplat(pl.poly, '#7a828c', '#606872', 1.5);
        } else if (k === 'pocket_plaza') {
          fillPolySplat(pl.poly, '#b2aa9c', '#958d80', 1.2);
        } else {
          fillPolySplat(pl.poly, '#9fa6ae', '#858d96', 1.2);
        }
      }

      // 4) Specialized Industrial Campuses: bake cp.parcels & cp.yards concrete directly into terrain
      const visCampuses = (sim && typeof sim.getVisibleCampuses === 'function')
        ? sim.getVisibleCampuses()
        : ((sim && (sim.industrialCampuses || (sim.campusGen && sim.campusGen.campuses))) || []);
      for (let i = 0; i < visCampuses.length; i++) {
        const cp = visCampuses[i];
        const parcels = cp.parcels || [];
        for (let j = 0; j < parcels.length; j++) {
          fillPolySplat(parcels[j].poly, '#7e8690', '#626a74', 1.6);
        }
        const yards = cp.yards || [];
        for (let j = 0; j < yards.length; j++) {
          fillPolySplat(yards[j].poly, '#6e7680', '#555d67', 1.4);
        }
        const quarries = cp.quarries || [];
        for (let j = 0; j < quarries.length; j++) {
          fillPolySplat(quarries[j].poly, '#8c8376', '#6e665a', 1.4);
        }
        const fields = cp.cropFields || [];
        for (let j = 0; j < fields.length; j++) {
          fillPolySplat(fields[j].poly, '#9aa656', '#7d8845', 1.0);
        }
      }

      // 5) 2.5m Hardscape Sidewalk/Apron Skirt around CBD, Seam, Slab & Industrial buildings (0% on suburbs)
      const splatBldgs = sim.builtModernBuildings || [];
      const apronPx = Math.max(2.0, 2.5 * 2 * pxPerM);
      for (let i = 0; i < splatBldgs.length; i++) {
        const b = splatBldgs[i];
        if (!b.poly || b.poly.length < 3) continue;
        const ring = b.ring || '';
        if (ring === 'suburb_us') continue;
        if (ring === 'cbd_paris') {
          fillPolySplat(b.poly, '#a2aab4', '#949ca6', apronPx * 1.15);
        } else if (ring === 'industrial' || b.zone === 'industrial') {
          fillPolySplat(b.poly, '#767e88', '#6e7680', apronPx * 1.35);
        } else if (ring === 'seam_london') {
          fillPolySplat(b.poly, '#a8a196', '#9e978b', apronPx * 0.95);
        } else if (ring === 'slab_moscow') {
          fillPolySplat(b.poly, '#9da3aa', '#9299a1', apronPx * 0.95);
        }
      }

      const splatTex = new THREE.CanvasTexture(splatCanvas);
      splatTex.encoding = THREE.sRGBEncoding;
      if (THREE.SRGBColorSpace) splatTex.colorSpace = THREE.SRGBColorSpace;
      splatTex.anisotropy = 8;
      splatTex.needsUpdate = true;

      const tMat = new THREE.MeshStandardMaterial({
        map: splatTex,
        roughness: 0.92,
        metalness: 0.0,
      });
      tMat._v63Owned = true;
      const tMesh = new THREE.Mesh(geo, tMat);
      tMesh.receiveShadow = true;
      this.dynamicGroup.add(tMesh);

      // Outer horizon grassland skirt (matched to Planet-2 lush meadow green)
      const skirtGeo = new THREE.PlaneGeometry(24000, 24000);
      skirtGeo.rotateX(-Math.PI / 2);
      const skirtMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x5e9440).convertSRGBToLinear(), roughness: 0.94 });
      skirtMat._v63Owned = true;
      const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
      skirtMesh.position.y = -2.2;
      this.dynamicGroup.add(skirtMesh);

      // V7.8.1: Planet-1 Crystal Depth-Graded Turquoise-to-Cerulean Water Map (matches 1000109636.jpg!)
      const WAT_SZ = 1024;
      const watCanvas = document.createElement('canvas');
      watCanvas.width = WAT_SZ;
      watCanvas.height = WAT_SZ;
      const wctx = watCanvas.getContext('2d');
      const wImg = wctx.createImageData(WAT_SZ, WAT_SZ);
      const wArr = wImg.data;
      const C_W_SHALLOW = [118, 228, 238]; // luminous aqua/turquoise shore (Planet-1)
      const C_W_MID     = [46, 174, 232];  // crystal cyan-azure shelf (Planet-1)
      const C_W_DEEP    = [22, 118, 206];  // rich cerulean basin center (Planet-1)
      const C_W_ABYSS   = [14, 84, 168];   // deep lake trench accent

      for (let py = 0; py < WAT_SZ; py++) {
        const wz = ((py + 0.5) / WAT_SZ) * (half * 2) - half - oz;
        for (let px = 0; px < WAT_SZ; px++) {
          const wx = ((px + 0.5) / WAT_SZ) * (half * 2) - half - ox;
          const y = mapNormalizedHeightToMeters(sampleBayFieldRawH(bf, wx, wz));
          const depth = Math.max(0, -y);
          const idx4 = (py * WAT_SZ + px) * 4;
          if (depth <= 0.01) {
            wArr[idx4] = C_W_SHALLOW[0];
            wArr[idx4 + 1] = C_W_SHALLOW[1];
            wArr[idx4 + 2] = C_W_SHALLOW[2];
            wArr[idx4 + 3] = 0;
            continue;
          }
          // Subtle organic seabed caustics & current ripples (Planet-1 luminous underwater feel)
          const ripple = fbm2D(wx * 0.0085 + 3.1, wz * 0.0085 - 4.7);
          const caustic = smoothNoise2D(wx * 0.022 - ripple * 1.4, wz * 0.022 + ripple * 1.4);
          const dEff = Math.max(0, depth + (ripple - 0.5) * 1.4);

          let rgb;
          if (dEff < 2.2) {
            rgb = lerpRGB(C_W_SHALLOW, C_W_MID, dEff / 2.2);
          } else if (dEff < 5.5) {
            rgb = lerpRGB(C_W_MID, C_W_DEEP, (dEff - 2.2) / 3.3);
          } else {
            rgb = lerpRGB(C_W_DEEP, C_W_ABYSS, Math.min(1, (dEff - 5.5) / 4.0));
          }
          const glow = 0.92 + caustic * 0.16;
          wArr[idx4]     = Math.min(255, Math.round(rgb[0] * glow));
          wArr[idx4 + 1] = Math.min(255, Math.round(rgb[1] * glow));
          wArr[idx4 + 2] = Math.min(255, Math.round(rgb[2] * glow));
          // Smooth translucent shore fade so sandy beach peeks through naturally
          const alpha = Math.min(242, Math.round(135 + Math.min(1, depth / 1.4) * 107));
          wArr[idx4 + 3] = alpha;
        }
      }
      wctx.putImageData(wImg, 0, 0);

      const watTex = new THREE.CanvasTexture(watCanvas);
      watTex.encoding = THREE.sRGBEncoding;
      if (THREE.SRGBColorSpace) watTex.colorSpace = THREE.SRGBColorSpace;
      watTex.anisotropy = 4;
      watTex.needsUpdate = true;

      const wGeo = new THREE.PlaneGeometry(half * 2, half * 2);
      wGeo.rotateX(-Math.PI / 2);
      const wMat = new THREE.MeshStandardMaterial({
        map: watTex,
        roughness: 0.16,
        metalness: 0.08,
        transparent: true,
        depthWrite: false,
      });
      wMat._v63Owned = true;
      const wMesh = new THREE.Mesh(wGeo, wMat);
      wMesh.position.set(-ox, 0.05, -oz);
      this.dynamicGroup.add(wMesh);

      return {
        minElevM: Number(minElev.toFixed(1)),
        maxElevM: Number(maxElev.toFixed(1)),
        waterVerts,
        mtnVerts,
        lakeFocus: waterVerts > 0 ? { x: lakeX / waterVerts, z: lakeZ / waterVerts } : { x: 0, z: 0 },
        mountainFocus: mtnFocus,
      };
    }

    _buildIndustrialCampuses(sim, groundY, scultaLists) {
      const campuses = (sim && typeof sim.getVisibleCampuses === 'function')
        ? sim.getVisibleCampuses()
        : ((sim && (sim.industrialCampuses || (sim.campusGen && sim.campusGen.campuses))) || []);
      if (!campuses || !campuses.length) return { count: 0, focus: null, buildingsPlaced: 0 };

      const group = new THREE.Group();
      const padMat = new THREE.MeshStandardMaterial({
        color: srgbColor(0x9ea5ad), roughness: 0.93, metalness: 0.04,
        polygonOffset: true, polygonOffsetFactor: -1, side: THREE.DoubleSide,
      });
      const tankMat = new THREE.MeshStandardMaterial({ color: srgbColor(0xd5dde5), roughness: 0.45, metalness: 0.35 });
      const towerMat = new THREE.MeshStandardMaterial({ color: srgbColor(0xb8c0c8), roughness: 0.78, metalness: 0.12 });
      [padMat, tankMat, towerMat].forEach((m) => { m._v63Owned = true; });

      const pushAsset = (id, x, z, rotY, targetW, targetD, targetH) => {
        const asset = this.scultaCatalog[id];
        if (!asset) return false;
        const by = groundY(x, z);
        if (by < 0.25) return false;
        if (!scultaLists[id]) scultaLists[id] = [];
        const sx = targetW ? Math.max(0.55, Math.min(1.65, targetW / asset.baseW)) : 1.0;
        const sz = targetD ? Math.max(0.55, Math.min(1.65, targetD / asset.baseD)) : 1.0;
        const sy = targetH ? Math.max(0.65, Math.min(1.55, targetH / asset.baseH)) : Math.min(1.35, Math.max(0.8, (sx + sz) * 0.5));
        scultaLists[id].push({ x, y: by - 0.12, z, rotY: rotY || 0, sx, sy, sz });
        return true;
      };

      const CAMPUS_POOLS = {
        petrochemical: ['ind_oil_refinery', 'tech_steam_cracker', 'tech_chem_acid_ammonia', 'tech_polymer_plant', 'tech_sour_scrubber', 'tech_air_separator', 'tech_oil_pumpjack'],
        mining: ['ind_mining_plant', 'tech_blast_furnace', 'tech_mine_headframe', 'tech_steel_bof_caster', 'tech_cement_kiln', 'tech_coke_oven'],
        forestry: ['ind_forestry_mill', 'tech_forester_depot', 'ind_light_shed_open', 'tech_bulk_logistics'],
        agro_industrial: ['ind_agri_silo', 'tech_food_factory', 'ind_high_logistics', 'tech_water_sewage'],
      };

      let focus = null;
      let focusPriority = -1;
      let buildingsPlaced = 0;

      for (let i = 0; i < campuses.length; i++) {
        const cp = campuses[i];
        const cx = cp.cx !== undefined ? cp.cx : (cp.x !== undefined ? cp.x : (cp.center ? cp.center.x : 0));
        const cz = cp.cy !== undefined ? cp.cy : (cp.y !== undefined ? cp.y : (cp.center ? cp.center.y : 0));
        const cy = groundY(cx, cz);
        if (cy < 0.25) continue;

        const cType = cp.type || 'petrochemical';
        const prio = cType === 'petrochemical' ? 4 : (cType === 'mining' ? 3 : (cType === 'agro_industrial' ? 2 : 1));
        if (prio > focusPriority) {
          focusPriority = prio;
          focus = { x: cx, y: cy, z: cz, type: cType };
        }

        // V7.8.1: Industrial campus concrete yards/parcels are baked natively into Terrain Splatmap

        const pool = CAMPUS_POOLS[cType] || CAMPUS_POOLS.petrochemical;
        const bList = cp.buildings || [];
        if (bList.length > 0) {
          for (let bi = 0; bi < bList.length; bi++) {
            const b = bList[bi];
            let bx = b.x, bz = b.y, bw = b.w || 28, bd = b.h || b.d || 20, rotY = b.angle || 0;
            if (b.poly && b.poly.length >= 3) {
              const obb = polyOBB(b.poly);
              bx = obb.cx; bz = obb.cz; bw = obb.w; bd = obb.d; rotY = obb.rotY;
            }
            if (bx === undefined || bz === undefined) continue;
            let chosen = pool[bi % pool.length];
            if (b.kind === 'refinery_unit') chosen = (bi % 2 === 0) ? 'ind_oil_refinery' : 'tech_steam_cracker';
            else if (b.kind === 'warehouse') chosen = 'ind_high_logistics';
            else if (b.kind === 'lumber_yard') chosen = 'ind_forestry_mill';
            if (pushAsset(chosen, bx, bz, rotY, Math.max(18, bw), Math.max(14, bd), null)) {
              buildingsPlaced++;
            }
          }
        } else {
          const slots = [
            [0, 0, 0, pool[0]],
            [-36, -24, 0, pool[1 % pool.length]],
            [36, -22, Math.PI * 0.5, pool[2 % pool.length]],
            [-34, 28, Math.PI, pool[3 % pool.length]],
            [34, 26, -Math.PI * 0.5, pool[4 % pool.length]],
          ];
          slots.forEach(([dx, dz, rot, aid]) => {
            if (pushAsset(aid, cx + dx, cz + dz, rot, null, null, null)) buildingsPlaced++;
          });
        }

        const silos = cp.silos || [];
        for (let si = 0; si < silos.length; si++) {
          const sl = silos[si];
          const sy = groundY(sl.x, sl.y);
          if (sy < 0.25) continue;
          const r = Math.max(4.5, sl.r || 8);
          if (sl.kind === 'cooling_tower') {
            const ct = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.65, r * 0.95, r * 2.1, 14), towerMat);
            ct.position.set(sl.x, sy + r * 1.05, sl.y);
            ct.castShadow = true; ct.receiveShadow = true;
            group.add(ct);
          } else if (sl.kind === 'sphere_tank') {
            const sp = new THREE.Mesh(new THREE.SphereGeometry(r * 0.85, 12, 10), tankMat);
            sp.position.set(sl.x, sy + r * 0.85, sl.y);
            sp.castShadow = true; sp.receiveShadow = true;
            group.add(sp);
          } else {
            const h = sl.kind === 'oil_tank' ? r * 1.15 : r * 2.1;
            const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r * 0.88, h, 12), tankMat);
            cyl.position.set(sl.x, sy + h * 0.5, sl.y);
            cyl.castShadow = true; cyl.receiveShadow = true;
            group.add(cyl);
          }
        }
      }

      this.dynamicGroup.add(group);
      return { count: campuses.length, focus, buildingsPlaced };
    }

    buildCity(opts) {
      const t0 = performance.now();
      Object.assign(this.state, opts || {});

      const simOpts = {
        seed: this.state.seed,
        terrainArchetype: this.state.terrainArchetype,
        industrialTriggerPct: this.state.industrialTriggerPct,
        medievalSlowFactor: 0.22,
      };
      const sim = new window.CrossEraSimulation(simOpts);
      sim.init(simOpts);
      let guard = 0;
      while (!sim.isComplete() && guard++ < 400) sim.step(2);
      this.sim = sim;
      console.log('[V7.1 TIMING] sim done in', Math.round(performance.now()-t0), 'ms, guard=', guard, 'medBlocks=', (sim.builtMedBlocks||[]).length, 'modBldgs=', (sim.builtModernBuildings||[]).length);

      this._disposeDynamicGroup();
      this.bayField = sim.bayField;
      const groundY = (x, z) => this.sampleTerrainHeight(x, z);
      // 1) 3D Terrain & Water
      const terrainStats = this._buildTerrainAndWater(sim);
      // 2) Old Town & Modern Roads
      const medRoads = sim.builtMedRoads || [];
      const oldTownRoadMesh = buildOldTownRoadMesh(medRoads, this.modernRoadMats.oldtown, groundY);
      if (oldTownRoadMesh) this.dynamicGroup.add(oldTownRoadMesh);

      const modHwy = [], modPerim = [], modMaj = [], modArt = [], modMin = [];
      const extractPts = (r) => r && (r.pts || r.points || (Number.isFinite(r.ax) ? [{ x: r.ax, y: r.ay }, { x: r.bx, y: r.by }] : null));
      if (sim.highwayRoads && sim.highwayRoads.length) {
        for (let i = 0; i < sim.highwayRoads.length; i++) {
          const pts = extractPts(sim.highwayRoads[i]);
          if (pts && pts.length >= 2) modHwy.push(pts);
        }
      }
      if (sim.streamlines) {
        const sl = sim.streamlines;
        (sl.majorRoads || []).forEach((r) => { const p = extractPts(r); if (p && p.length >= 2) modMaj.push(p); });
        (sl.arterialRoads || []).forEach((r) => { const p = extractPts(r); if (p && p.length >= 2) modArt.push(p); });
        (sl.minorRoads || []).forEach((r) => { const p = extractPts(r); if (p && p.length >= 2) modMin.push(p); });
      }
      if (sim.builtModernRoads && sim.builtModernRoads.length) {
        sim.builtModernRoads.forEach((r) => {
          const pts = extractPts(r);
          if (!pts || pts.length < 2) return;
          if (r.tier === 'highway') modHwy.push(pts);
          else if (r.isPerimeterMajor) modPerim.push(pts);
          else if (r.tier === 'major') modMaj.push(pts);
          else if (r.tier === 'arterial') modArt.push(pts);
          else modMin.push(pts);
        });
      }
      const roadFixStats = { cleanedLines: 0, spikesRemoved: 0, mergedPts: 0, intersectionsCleared: 0 };
      const mHwy = buildPolylineRoadMesh(modHwy, 7.6, this.modernRoadMats.highway, groundY, 0.44, {
        setbackMarkings: true, stats: roadFixStats,
      });
      const mPerim = buildPolylineRoadMesh(modPerim, 6.4, this.modernRoadMats.major, groundY, 0.38, {
        setbackMarkings: true, stats: roadFixStats,
        crossLayers: [{ lines: modHwy, halfW: 7.6 }, { lines: modMaj, halfW: 5.8 }],
      });
      const mMaj = buildPolylineRoadMesh(modMaj, 5.8, this.modernRoadMats.major, groundY, 0.36, {
        setbackMarkings: true, stats: roadFixStats,
        crossLayers: [{ lines: modHwy, halfW: 7.6 }, { lines: modPerim, halfW: 6.4 }, { lines: modArt, halfW: 3.8 }],
      });
      const mArt = buildPolylineRoadMesh(modArt, 3.8, this.modernRoadMats.arterial, groundY, 0.28, {
        setbackMarkings: true, stats: roadFixStats,
        crossLayers: [{ lines: modHwy, halfW: 7.6 }, { lines: modPerim, halfW: 6.4 }, { lines: modMaj, halfW: 5.8 }],
      });
      const mMin = buildPolylineRoadMesh(modMin, 2.2, this.modernRoadMats.minor, groundY, 0.21, {
        setbackMarkings: false, stats: roadFixStats,
      });
      this._roadFixStats = roadFixStats;
      [mHwy, mPerim, mMaj, mArt, mMin].forEach((m) => { if (m) this.dynamicGroup.add(m); });
      // 3) Central Plaza & Compass Mosaic Roundabout
      const medBlocks = sim.builtMedBlocks || [];
      const plazaBlk = medBlocks.find((b) => b.role === 'plaza');
      const plazaC = (plazaBlk && (plazaBlk.insetPoly || plazaBlk.poly))
        ? polyCentroid(plazaBlk.insetPoly || plazaBlk.poly)
        : { x: 0, y: 0 };
      const plazaY = groundY(plazaC.x, plazaC.y);

      const compassMesh = new THREE.Mesh(new THREE.CircleGeometry(21, 40), this.barcelonaMats.compassMosaic);
      compassMesh.rotation.x = -Math.PI / 2;
      compassMesh.position.set(plazaC.x, plazaY + 0.18, plazaC.y);
      compassMesh.receiveShadow = true;
      this.dynamicGroup.add(compassMesh);

      // 4) V6.3 Alley-Subdivided Dense Modern-Medieval Perimeter Blocks (100% Pure Orange Normal Buildings!)
      const buildableBlocks = [];
      for (let i = 0; i < medBlocks.length; i++) {
        const blk = medBlocks[i];
        if (blk.role === 'plaza' || blk.role === 'park') continue;
        const rawP = blk.insetPoly || blk.poly;
        if (!rawP || rawP.length < 3) continue;
        const c = polyCentroid(rawP);
        buildableBlocks.push({ blk, rawP, c, dist: Math.hypot(c.x - plazaC.x, c.y - plazaC.y) });
      }
      buildableBlocks.sort((a, b) => a.dist - b.dist);

      let cathBlkIdx = -1, churchBlkIdx = -1;
      for (let i = 0; i < Math.min(buildableBlocks.length, 16); i++) {
        const r = polyRadius(buildableBlocks[i].rawP, buildableBlocks[i].c);
        if (cathBlkIdx === -1 && r > 18) { cathBlkIdx = i; continue; }
        if (churchBlkIdx === -1 && i !== cathBlkIdx && r > 14) { churchBlkIdx = i; break; }
      }

      const medMinorSegs = medRoads
        .filter((r) => r.tier === 'minor' && Number.isFinite(r.ax) && Number.isFinite(r.bx))
        .map((r) => ({ ax: r.ax, az: r.ay, bx: r.bx, bz: r.by, mx: (r.ax + r.bx) * 0.5, mz: (r.ay + r.by) * 0.5 }));

      function polyAreaXZ(pts) {
        let a = 0;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i], q = pts[(i + 1) % pts.length];
          a += p.x * q.z - q.x * p.z;
        }
        return Math.abs(a) * 0.5;
      }
      function polyCentroidXZ(pts) {
        let x = 0, z = 0;
        for (let i = 0; i < pts.length; i++) { x += pts[i].x; z += pts[i].z; }
        return { x: x / pts.length, z: z / pts.length };
      }
      function pointInPolyXZLocal(px, pz, pts) {
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const xi = pts[i].x, zi = pts[i].z, xj = pts[j].x, zj = pts[j].z;
          if (((zi > pz) !== (zj > pz)) && (px < (xj - xi) * (pz - zi) / ((zj - zi) || 1e-9) + xi)) inside = !inside;
        }
        return inside;
      }
      function polyOBBStatsXZ(pts) {
        let bestLen = 0, ux = 1, uz = 0;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
          if (l > bestLen) { bestLen = l; ux = dx / (l || 1); uz = dz / (l || 1); }
        }
        const vx = -uz, vz = ux;
        let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
        for (let i = 0; i < pts.length; i++) {
          const u = pts[i].x * ux + pts[i].z * uz;
          const v = pts[i].x * vx + pts[i].z * vz;
          if (u < minU) minU = u; if (u > maxU) maxU = u;
          if (v < minV) minV = v; if (v > maxV) maxV = v;
        }
        const spanU = maxU - minU, spanV = maxV - minV;
        return {
          ux, uz, vx, vz, spanU, spanV,
          longSpan: Math.max(spanU, spanV),
          shortSpan: Math.min(spanU, spanV),
          cx: ((minU + maxU) * 0.5) * ux + ((minV + maxV) * 0.5) * vx,
          cz: ((minU + maxU) * 0.5) * uz + ((minV + maxV) * 0.5) * vz,
        };
      }
      function clipPolyHalfPlaneXZ(poly, ox, oz, nx, nz, offset) {
        const out = [];
        const n = poly.length;
        for (let i = 0; i < n; i++) {
          const a = poly[i], b = poly[(i + 1) % n];
          const da = (a.x - ox) * nx + (a.z - oz) * nz - offset;
          const db = (b.x - ox) * nx + (b.z - oz) * nz - offset;
          if (da >= 0) out.push(a);
          if ((da >= 0) !== (db >= 0)) {
            const t = da / ((da - db) || 1e-9);
            out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
          }
        }
        const clean = [];
        for (let i = 0; i < out.length; i++) {
          const p = out[i], prev = clean.length ? clean[clean.length - 1] : null;
          if (!prev || Math.hypot(p.x - prev.x, p.z - prev.z) > 0.45) clean.push(p);
        }
        if (clean.length >= 3 && Math.hypot(clean[0].x - clean[clean.length - 1].x, clean[0].z - clean[clean.length - 1].z) <= 0.45) {
          clean.pop();
        }
        return clean.length >= 3 ? clean : null;
      }
      function trySplitPolyByLineXZ(poly, ox, oz, dx, dz, halfGap) {
        const len = Math.hypot(dx, dz);
        if (len < 1e-4) return null;
        const ux = dx / len, uz = dz / len;
        const nx = -uz, nz = ux;
        const left = clipPolyHalfPlaneXZ(poly, ox, oz, nx, nz, halfGap);
        const right = clipPolyHalfPlaneXZ(poly, ox, oz, -nx, -nz, halfGap);
        if (!left || !right) return null;
        const aL = polyAreaXZ(left), aR = polyAreaXZ(right);
        if (aL < 240 || aR < 240) return null;
        const sL = polyOBBStatsXZ(left), sR = polyOBBStatsXZ(right);
        if (sL.shortSpan < 14.5 || sR.shortSpan < 14.5) return null;
        let minT = Infinity, maxT = -Infinity;
        for (let i = 0; i < poly.length; i++) {
          const t = (poly[i].x - ox) * ux + (poly[i].z - oz) * uz;
          if (t < minT) minT = t; if (t > maxT) maxT = t;
        }
        const padT = Math.min(2.0, (maxT - minT) * 0.08);
        return {
          left, right,
          balance: Math.min(aL, aR) / Math.max(aL, aR),
          alley: {
            ax: ox + ux * (minT + padT), az: oz + uz * (minT + padT),
            bx: ox + ux * (maxT - padT), bz: oz + uz * (maxT - padT),
            halfW: halfGap + 0.35,
          },
        };
      }
      function subdivideSuperblockXZ(poly, nearbyMinors, alleyStripsOut, depth) {
        const area = polyAreaXZ(poly);
        const obb = polyOBBStatsXZ(poly);
        if (depth >= 2 || (area < 1600 && obb.shortSpan < 40)) return [poly];
        const halfGap = 1.65;
        let bestSplit = null, bestScore = -1;
        for (let i = 0; i < nearbyMinors.length; i++) {
          const seg = nearbyMinors[i];
          if (!pointInPolyXZLocal(seg.mx, seg.mz, poly)) continue;
          const sp = trySplitPolyByLineXZ(poly, seg.mx, seg.mz, seg.bx - seg.ax, seg.bz - seg.ay, halfGap);
          if (sp && sp.balance > 0.24 && sp.balance > bestScore) {
            bestScore = sp.balance; bestSplit = sp;
          }
        }
        if (!bestSplit && (obb.shortSpan >= 40 || area >= 1650)) {
          const cutAlongV = obb.spanU >= obb.spanV;
          const cdx = cutAlongV ? obb.vx : obb.ux;
          const cdz = cutAlongV ? obb.vz : obb.uz;
          bestSplit = trySplitPolyByLineXZ(poly, obb.cx, obb.cz, cdx, cdz, halfGap)
            || trySplitPolyByLineXZ(poly, obb.cx, obb.cz, -cdz, cdx, halfGap);
        }
        if (!bestSplit) return [poly];
        alleyStripsOut.push(bestSplit.alley);
        return subdivideSuperblockXZ(bestSplit.left, nearbyMinors, alleyStripsOut, depth + 1)
          .concat(subdivideSuperblockXZ(bestSplit.right, nearbyMinors, alleyStripsOut, depth + 1));
      }
      function simplifySubPolyXZ(pts, minEdgeM, collinearCos) {
        const raw = pts.map((p) => ({ x: p.x, y: p.z }));
        return simplifyBlockPolyXZ(raw, minEdgeM, collinearCos) || pts;
      }
      function chooseOptimalDepth(subPts, isCore) {
        const candidates = isCore
          ? [12.0, 10.6, 9.4, 8.2, 7.0, 5.8]
          : [10.4, 9.2, 8.0, 6.8, 5.6];
        const P = subPts.slice();
        let area = 0;
        for (let i = 0; i < P.length; i++) {
          const a = P[i], b = P[(i + 1) % P.length];
          area += a.x * b.z - b.x * a.z;
        }
        if (area < 0) P.reverse();
        const zeroW = P.map(() => 0);
        for (let k = 0; k < candidates.length; k++) {
          const d = candidates[k];
          const cand = window.MedievalAssets.insetPolygonWithEdgeWidths(P, zeroW, d);
          if (cand && cand.length === P.length && polyAreaXZ(cand) > 16) {
            let ok = true;
            for (let i = 0; i < P.length; i++) {
              const eLen = Math.hypot(cand[(i + 1) % P.length].x - cand[i].x, cand[(i + 1) % P.length].z - cand[i].z);
              if (eLen < 0.95) { ok = false; break; }
            }
            if (ok) return d;
          }
        }
        return 5.4;
      }

      const medBlocksTemp = new THREE.Group();
      const subBlockEntries = [];
      const courtyardTreeCollector = [];
      const internalAlleyStrips = [];
      let perimeterBlocksBuilt = 0, subBlocksTotal = 0, perimeterParcelsTotal = 0, cornerBuildingsUsed = 0;
      for (let i = 0; i < buildableBlocks.length; i++) {
        if (i % 40 === 0) console.log("[OLD_PROG]", i, "/", buildableBlocks.length, "sub=", subBlocksTotal);
        const item = buildableBlocks[i];
        const by = groundY(item.c.x, item.c.y);
        if (by < 0.4) continue;

        if (i === cathBlkIdx && this.heroCathedral) {
          const sPts = simplifyBlockPolyXZ(item.rawP, 3.0, 0.98) || item.rawP.map((p) => ({ x: p.x, z: p.y }));
          const sh = new THREE.Shape();
          sh.moveTo(sPts[0].x, -sPts[0].z);
          for (let k = 1; k < sPts.length; k++) sh.lineTo(sPts[k].x, -sPts[k].z);
          sh.closePath();
          const sg = new THREE.ShapeGeometry(sh); sg.rotateX(-Math.PI / 2);
          const sm = new THREE.Mesh(sg, this.barcelonaMats.sidewalkStone);
          sm.position.y = by + 0.08;
          medBlocksTemp.add(sm);
          let bestEdgeAng = Math.atan2(plazaC.x - item.c.x, plazaC.y - item.c.y), maxEdgeLen = 0, minEdgeDist = 999;
          for (let k = 0; k < sPts.length; k++) {
            const pA = sPts[k], pB = sPts[(k + 1) % sPts.length];
            const dx = pB.x - pA.x, dz = pB.z - pA.z, el = Math.hypot(dx, dz);
            if (el > maxEdgeLen) { maxEdgeLen = el; bestEdgeAng = Math.atan2(dx, dz); }
            const dEdge = Math.abs((pB.z - pA.z) * item.c.x - (pB.x - pA.x) * item.c.y + pB.x * pA.z - pB.z * pA.x) / (el || 1);
            if (dEdge < minEdgeDist) minEdgeDist = dEdge;
          }
          const cathScale = Math.max(0.42, Math.min(0.86, (minEdgeDist * 1.48) / 14.0, (maxEdgeLen * 0.82) / 36.0));
          this.heroCathedral.visible = true;
          this.heroCathedral.position.set(item.c.x, by + 0.09, item.c.y);
          this.heroCathedral.rotation.set(0, bestEdgeAng, 0);
          this.heroCathedral.scale.setScalar(cathScale);
          perimeterBlocksBuilt++;
          continue;
        }
        if (i === churchBlkIdx && this.heroChurch) {
          const sPts = simplifyBlockPolyXZ(item.rawP, 3.0, 0.98) || item.rawP.map((p) => ({ x: p.x, z: p.y }));
          const sh = new THREE.Shape();
          sh.moveTo(sPts[0].x, -sPts[0].z);
          for (let k = 1; k < sPts.length; k++) sh.lineTo(sPts[k].x, -sPts[k].z);
          sh.closePath();
          const sg = new THREE.ShapeGeometry(sh); sg.rotateX(-Math.PI / 2);
          const sm = new THREE.Mesh(sg, this.barcelonaMats.sidewalkStone);
          sm.position.y = by + 0.08;
          medBlocksTemp.add(sm);
          let cAng = Math.atan2(plazaC.x - item.c.x, plazaC.y - item.c.y), cMaxLen = 0, cMinDist = 999;
          for (let k = 0; k < sPts.length; k++) {
            const pA = sPts[k], pB = sPts[(k + 1) % sPts.length];
            const dx = pB.x - pA.x, dz = pB.z - pA.z, el = Math.hypot(dx, dz);
            if (el > cMaxLen) { cMaxLen = el; cAng = Math.atan2(dx, dz); }
            const dEdge = Math.abs((pB.z - pA.z) * item.c.x - (pB.x - pA.x) * item.c.y + pB.x * pA.z - pB.z * pA.x) / (el || 1);
            if (dEdge < cMinDist) cMinDist = dEdge;
          }
          const chScale = Math.max(0.45, Math.min(0.88, (cMinDist * 1.50) / 10.0, (cMaxLen * 0.80) / 24.0));
          this.heroChurch.visible = true;
          this.heroChurch.position.set(item.c.x, by + 0.09, item.c.y);
          this.heroChurch.rotation.set(0, cAng, 0);
          this.heroChurch.scale.setScalar(chScale);
          perimeterBlocksBuilt++;
          continue;
        }

        const outerPts = simplifyBlockPolyXZ(item.rawP, 5.2, 0.96);
        if (!outerPts) continue;
        const isCore = item.blk.role === 'core' || item.dist < 340;
        let bMinX = Infinity, bMaxX = -Infinity, bMinZ = Infinity, bMaxZ = -Infinity;
        for (let k = 0; k < outerPts.length; k++) {
          if (outerPts[k].x < bMinX) bMinX = outerPts[k].x;
          if (outerPts[k].x > bMaxX) bMaxX = outerPts[k].x;
          if (outerPts[k].z < bMinZ) bMinZ = outerPts[k].z;
          if (outerPts[k].z > bMaxZ) bMaxZ = outerPts[k].z;
        }
        const nearbyMinors = medMinorSegs.filter(
          (s) => s.mx >= bMinX && s.mx <= bMaxX && s.mz >= bMinZ && s.mz <= bMaxZ
        );
        const subPolys = subdivideSuperblockXZ(outerPts, nearbyMinors, internalAlleyStrips, 0);
        for (let si = 0; si < subPolys.length; si++) {
          const cleanSub = simplifySubPolyXZ(subPolys[si], 5.6, 0.955);
          if (!cleanSub || cleanSub.length < 3) continue;
          const sc = polyCentroidXZ(cleanSub);
          const sby = groundY(sc.x, sc.z);
          if (sby < 0.4) continue;
          const optDepth = chooseOptimalDepth(cleanSub, isCore);
          const parisAdapterMats = Object.assign({}, this.medAdapter.mats, {
            roofOrange: this.barcelonaMats.roofOrange1,
            roofTerracotta: this.barcelonaMats.roofOrange2,
          });
          const baseOpts = {
            depth: optDepth,
            minStories: isCore ? 3 : 2,
            maxStories: isCore ? 4 : 3,
            seed: 1601 + i * 37 + si * 13 + this.state.seed,
            orangeOnly: true,
            useCornerBuildings: true,
          };
          const res0 = window.MedievalAssets.buildPerimeterBlock(
            parisAdapterMats, this.barcelonaMats, cleanSub,
            Object.assign({}, baseOpts, { detail: isCore ? 'high' : 'medium', addCourtyardTrees: true, courtyardTreeCollector })
          );
          const res2 = window.MedievalAssets.buildPerimeterBlock(
            parisAdapterMats, this.barcelonaMats, cleanSub,
            Object.assign({}, baseOpts, { detail: 'low', addCourtyardTrees: false })
          );
          const res = res0;
          if (res0 && res0.group && res2 && res2.group) {
            res0.group.position.y = sby - 0.12;
            res2.group.position.y = sby - 0.12;
            // Stream-merge immediately to free hundreds of tiny sub-meshes per subblock (prevents OOM!)
            const mSub0 = mergeGroupByMaterial(res0.group, false);
            const mSub2 = mergeGroupByMaterial(res2.group, false);
            subBlockEntries.push({
              groups: [mSub0, null, mSub2],
              poly: cleanSub,
              cx: sc.x,
              cz: sc.z,
              baseY: sby,
              isCore: isCore,
              parcelCount: res0.parcelCount || 1,
            });
            subBlocksTotal++;
            perimeterParcelsTotal += (res.parcelCount || 1);
            if (!res.isWedge) {
              cornerBuildingsUsed += cleanSub.length;
              if (item.dist >= 260) {
                courtyardTreeCollector.push({
                  species: (si % 2 === 0) ? 'oak' : 'birch',
                  x: sc.x, y: 0.04, z: sc.z,
                  scale: 0.72 + hash2(sc.x, sc.z) * 0.22,
                  rotY: hash2(sc.z, sc.x) * Math.PI * 2,
                });
              }
            }
          }
        }
        perimeterBlocksBuilt++;
      }

      // Safety post-pass: replace any stray burgundy/red flat-cap or red awning inside normal medieval blocks with Parisian zinc roof
      const tmpC = new THREE.Color();
      for (let ei = 0; ei < subBlockEntries.length; ei++) {
        for (let gi = 0; gi < 3; gi++) if (subBlockEntries[ei].groups[gi]) subBlockEntries[ei].groups[gi].traverse((obj) => {
          if (!obj.isMesh || !obj.material || Array.isArray(obj.material)) return;
          const m = obj.material;
          if (!m.map && m.color) {
            tmpC.copy(m.color).convertLinearToSRGB();
            if (tmpC.r > 0.42 && tmpC.g < 0.26 && tmpC.b < 0.24) {
              obj.material = this.barcelonaMats.roofOrange1;
            }
          }
        });
      }

      // Build 250m spatial-chunked 6-tier LOD for all 575 Parisian Zinc-Slate Old-Town sub-blocks
      this.oldTownLod6 = window.City3D.CrossEraLOD6.createOldTownChunkLOD6(
        this.dynamicGroup,
        subBlockEntries,
        this.barcelonaMats,
        mergeGroupByMaterial
      );

      // Internal narrow cobblestone alley strips
      if (internalAlleyStrips.length > 0) {
        const alleyMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(0x52565c).convertSRGBToLinear(),
          roughness: 0.90, metalness: 0.04,
        });
        alleyMat._v63Owned = true;
        for (let ai = 0; ai < internalAlleyStrips.length; ai++) {
          const al = internalAlleyStrips[ai];
          const dx = al.bx - al.ax, dz = al.bz - al.az;
          const len = Math.hypot(dx, dz);
          if (len < 3.0) continue;
          const mx = (al.ax + al.bx) * 0.5, mz = (al.az + al.bz) * 0.5;
          const ay = groundY(mx, mz);
          const g = new THREE.PlaneGeometry(al.halfW * 2, len);
          g.rotateX(-Math.PI / 2);
          const m = new THREE.Mesh(g, alleyMat);
          m.position.set(mx, ay + 0.045, mz);
          m.rotation.y = Math.atan2(dx, dz);
          medBlocksTemp.add(m);
        }
        const mergedAlleys = mergeGroupByMaterial(medBlocksTemp);
        this.dynamicGroup.add(mergedAlleys);
      }
      // 4.5) Gemini06 V4.5.5 Zoned Concrete Paving (cbd_plaza / industrial_yard / pocket_plaza / civic_plaza) & Modern Parks
      const buildPolyPads = (list, hexColor, yBias, roughnessVal) => {
        if (!list || !list.length) return 0;
        const pos = [], norm = [], idx = [];
        let vOff = 0;
        let drawn = 0;
        for (let pi = 0; pi < list.length; pi++) {
          const poly = list[pi].poly;
          if (!poly || poly.length < 3) continue;
          let cx = 0, cz = 0;
          for (let k = 0; k < poly.length; k++) { cx += poly[k].x; cz += poly[k].y; }
          cx /= poly.length; cz /= poly.length;
          const cy = groundY(cx, cz) + yBias;
          pos.push(cx, cy, cz);
          norm.push(0, 1, 0);
          for (let k = 0; k < poly.length; k++) {
            const p = poly[k];
            pos.push(p.x, groundY(p.x, p.y) + yBias, p.y);
            norm.push(0, 1, 0);
          }
          for (let k = 0; k < poly.length; k++) {
            const a = vOff + 1 + k;
            const b = vOff + 1 + ((k + 1) % poly.length);
            idx.push(vOff, b, a);
          }
          vOff += poly.length + 1;
          drawn++;
        }
        if (pos.length === 0) return 0;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
        g.setIndex(idx);
        const m = new THREE.MeshStandardMaterial({
          color: srgbColor(hexColor),
          roughness: roughnessVal || 0.88,
          metalness: 0.03,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          side: THREE.DoubleSide,
        });
        m._v63Owned = true;
        const mesh = new THREE.Mesh(g, m);
        mesh.receiveShadow = true;
        this.dynamicGroup.add(mesh);
        return drawn;
      };

      const modernPlazas = sim.modernPlazas || (sim.modernBldgGen && sim.modernBldgGen.plazas) || [];
      const plazaByKind = { cbd_plaza: [], industrial_yard: [], pocket_plaza: [], civic_plaza: [] };
      for (let i = 0; i < modernPlazas.length; i++) {
        const pl = modernPlazas[i];
        const k = pl.kind || (pl.ring === 'cbd_paris' ? 'cbd_plaza' : (pl.ring === 'industrial' ? 'industrial_yard' : (pl.ring === 'seam_london' ? 'pocket_plaza' : 'civic_plaza')));
        if (plazaByKind[k]) plazaByKind[k].push(pl);
        else plazaByKind.civic_plaza.push(pl);
      }
      // V7.8.1: All zoned plazas & parks are baked natively into the 2048x2048 Terrain Splatmap
      // 5) Full 84-Asset Sculta Modern & Industrial Buildings (V4.5.5 Zoned Ring + Multi-Center CBD Intensity)
      const modBldgs = sim.builtModernBuildings || [];
      const scultaLists = {};
      const polyModernRecords = [];
      const indZoneSamplePts = [];
      const pushSculta = (assetId, obb, by, targetH, fillFactor) => {
        const asset = this.scultaCatalog[assetId];
        if (!asset) return false;
        if (!scultaLists[assetId]) scultaLists[assetId] = [];
        const ff = fillFactor || 0.94;
        const sx = Math.max(0.42, Math.min(1.85, (obb.w * ff) / asset.baseW));
        const sz = Math.max(0.42, Math.min(1.85, (obb.d * ff) / asset.baseD));
        const sy = targetH
          ? Math.max(0.48, Math.min(1.55, targetH / asset.baseH))
          : Math.max(0.68, Math.min(1.28, (sx + sz) * 0.5));
        scultaLists[assetId].push({ x: obb.cx, y: by - 0.14, z: obb.cz, rotY: obb.rotY, sx, sy, sz });
        return true;
      };

      const parkAssets = ['park_conservatory', 'park_fountain_plaza', 'park_pavilion'];
      (sim.modernParks || []).forEach((pk, idx) => {
        if (!pk.poly || pk.poly.length < 3) return;
        const obb = polyOBB(pk.poly);
        const py = groundY(obb.cx, obb.cz);
        if (py < 0.3) return;
        const aid = parkAssets[idx % parkAssets.length];
        if (this.scultaCatalog[aid]) {
          if (!scultaLists[aid]) scultaLists[aid] = [];
          scultaLists[aid].push({ x: obb.cx, y: py + 0.04, z: obb.cz, rotY: obb.rotY, sx: 1.0, sy: 1.0, sz: 1.0 });
        }
      });

      const POOLS = {
        cbdSuper: ['cbd_supertall_twist'],
        cbdCore:  ['cbd_high_curtain', 'com_hotel_plaza', 'com_times_megaboard', 'ped_times_tower', 'cbd_mid_terrace'],
        cbdEdge:  ['cbd_mid_terrace', 'com_cyber_dept_store', 'com_high_mall', 'com_cinema_theater', 'com_mid_mixed', 'cbd_civic_gallery', 'ped_arcade_block'],
        seam:     ['res_mid_paris_haussmann', 'res_row_london_terrace', 'res_row_modern_townhouse', 'com_low_corner', 'ped_arcade_block', 'ped_night_bazaar_row'],
        midHigh:  ['res_high_point_tower', 'res_high_tower', 'res_high_twin_slab'],
        midSlab:  ['res_mid_courtyard', 'res_mid_courtyard_u', 'res_mid_euro_slab', 'res_mid_paris_haussmann', 'res_row_modern_townhouse'],
        civic:    ['civic_school', 'civic_hospital', 'civic_city_hall', 'civic_police_fire', 'com_market_hall', 'civic_stadium'],
        suburb:   ['res_low_cottage_yard', 'res_low_semi_detached', 'res_low_villa', 'com_low_corner', 'ped_plaza_kiosk'],
        indZone:  [
          'ind_high_logistics', 'ind_light_shed_open', 'ind_light_yard_smithy',
          'tech_auto_assembly', 'tech_heavy_machinery', 'tech_engine_foundry',
          'tech_bulk_logistics', 'tech_thermal_power', 'tech_solar_bess',
          'tech_water_sewage', 'tech_recycle_center', 'tech_smt_electronics',
          'tech_wafer_fab', 'tech_ai_datacenter', 'uni_train_station'
        ],
      };

      const supertallPts = [];
      const civicPts = [];
      const densityStats = {
        cbdSupertall: 0, cbdCore: 0, seam: 0, midDensity: 0, lowDensity: 0, industrial: 0, civic: 0, polyAdaptive: 0, scultaGlb: 0,
        plazas: {
          cbd: plazaByKind.cbd_plaza.length,
          industrial: plazaByKind.industrial_yard.length,
          pocket: plazaByKind.pocket_plaza.length,
          civic: plazaByKind.civic_plaza.length,
        },
      };

      let bestCbdPt = null;
      let bestSeamPt = null, bestSeamScore = -1e9;
      let bestSuburbPt = null, bestSuburbScore = -1;
      const cbdSamplePts = [], seamSamplePts = [], suburbSamplePts = [];

      for (let i = 0; i < modBldgs.length; i++) {
        const b = modBldgs[i];
        if (!b.poly || b.poly.length < 3) continue;
        const obb = polyOBB(b.poly);
        if (obb.w < 3.5 || obb.d < 3.5) continue;
        const by = groundY(obb.cx, obb.cz);
        if (by < 0.28) continue;

        const rCity = Math.hypot(obb.cx - plazaC.x, obb.cz - plazaC.y);
        const sv = hash2(obb.cx * 0.13 + i * 0.017, obb.cz * 0.17 - i * 0.011);
        const sv2 = hash2(obb.cx * 0.29 + 7.1, obb.cz * 0.23 - 3.7);
        const ring = b.ring || (b.zone === 'industrial' ? 'industrial' : (b.zone === 'commercial' ? 'cbd_paris' : (rCity < 720 ? 'seam_london' : (rCity < 1750 ? 'slab_moscow' : 'suburb_us'))));
        const cbdInt = typeof b.cbdIntensity === 'number' ? b.cbdIntensity : 0;

        let assetId = null;
        let targetH = null;
        let fillFactor = 0.94;

        if (ring === 'cbd_paris') {
          cbdSamplePts.push({ x: obb.cx, z: obb.cz, intensity: cbdInt, tier: b.cbdTier || '' });
          const isPrimaryCore = (b.cbdTier === 'primary' || cbdInt >= 0.78);
          if (isPrimaryCore && cbdInt >= 0.74 && supertallPts.length < 10 &&
              !supertallPts.some((p) => Math.hypot(p.x - obb.cx, p.z - obb.cz) < 62)) {
            assetId = 'cbd_supertall_twist';
            targetH = 104 + sv * 26;
            supertallPts.push({ x: obb.cx, z: obb.cz });
            densityStats.cbdSupertall++;
          } else if (cbdInt >= 0.54) {
            assetId = POOLS.cbdCore[Math.floor(sv * POOLS.cbdCore.length) % POOLS.cbdCore.length];
            const base = this.scultaCatalog[assetId] ? this.scultaCatalog[assetId].baseH : 48;
            targetH = base * (0.76 + cbdInt * 0.42 + (sv2 - 0.5) * 0.16);
            densityStats.cbdCore++;
          } else {
            assetId = POOLS.cbdEdge[Math.floor(sv * POOLS.cbdEdge.length) % POOLS.cbdEdge.length];
            const base = this.scultaCatalog[assetId] ? this.scultaCatalog[assetId].baseH : 28;
            targetH = base * (0.78 + sv2 * 0.34);
            densityStats.cbdCore++;
          }
          fillFactor = 0.98;
        } else if (ring === 'industrial' || b.zone === 'industrial') {
          indZoneSamplePts.push({ x: obb.cx, z: obb.cz });
          assetId = POOLS.indZone[Math.floor(sv * POOLS.indZone.length) % POOLS.indZone.length];
          fillFactor = 0.96;
          densityStats.industrial++;
        } else if (ring === 'seam_london') {
          seamSamplePts.push({ x: obb.cx, z: obb.cz, rCity });
          const aspect = obb.w / Math.max(1, obb.d);
          densityStats.seam++;
          if (aspect > 1.65 || b.poly.length !== 4) {
            polyModernRecords.push({
              poly: b.poly,
              baseY: by,
              height: 13.5 + sv2 * 9.5,
              ring: 'seam_london',
              seed: sv,
            });
            densityStats.polyAdaptive++;
            continue;
          }
          assetId = POOLS.seam[Math.floor(sv * POOLS.seam.length) % POOLS.seam.length];
          const base = this.scultaCatalog[assetId] ? this.scultaCatalog[assetId].baseH : 16;
          targetH = Math.min(24, base * (0.82 + sv2 * 0.28));
          fillFactor = 0.99;
        } else if (ring === 'slab_moscow') {
          const aspect = obb.w / Math.max(1, obb.d);
          if (sv > 0.965 && obb.w * obb.d > 260 &&
              !civicPts.some((p) => Math.hypot(p.x - obb.cx, p.z - obb.cz) < 220)) {
            assetId = POOLS.civic[civicPts.length % POOLS.civic.length];
            civicPts.push({ x: obb.cx, z: obb.cz });
            densityStats.civic++;
          } else if (aspect > 1.60 || b.poly.length !== 4) {
            const hSlab = (sv < 0.18 && rCity < 1300) ? (28 + sv2 * 16) : (16 + sv2 * 12);
            polyModernRecords.push({
              poly: b.poly,
              baseY: by,
              height: hSlab,
              ring: 'slab_moscow',
              seed: sv,
            });
            densityStats.midDensity++;
            densityStats.polyAdaptive++;
            continue;
          } else if (sv < 0.16 && rCity < 1280 && obb.w * obb.d > 220) {
            assetId = POOLS.midHigh[Math.floor(sv2 * POOLS.midHigh.length) % POOLS.midHigh.length];
            const base = this.scultaCatalog[assetId] ? this.scultaCatalog[assetId].baseH : 54;
            targetH = base * (0.68 + sv2 * 0.28);
            densityStats.midDensity++;
          } else {
            assetId = POOLS.midSlab[Math.floor(sv * POOLS.midSlab.length) % POOLS.midSlab.length];
            const base = this.scultaCatalog[assetId] ? this.scultaCatalog[assetId].baseH : 22;
            targetH = base * (0.76 + sv2 * 0.34);
            densityStats.midDensity++;
          }
          fillFactor = 0.97;
        } else {
          suburbSamplePts.push({ x: obb.cx, z: obb.cz, rCity });
          const pick = sv < 0.86
            ? POOLS.suburb[Math.floor((sv / 0.86) * 3) % 3]
            : POOLS.suburb[3 + (sv > 0.94 ? 1 : 0)];
          assetId = pick;
          const base = this.scultaCatalog[assetId] ? this.scultaCatalog[assetId].baseH : 10;
          targetH = base * (0.85 + sv2 * 0.26);
          fillFactor = 0.90;
          densityStats.lowDensity++;
        }

        if (pushSculta(assetId, obb, by, targetH, fillFactor)) {
          densityStats.scultaGlb++;
        }
      }

      if (supertallPts.length > 0) {
        bestCbdPt = supertallPts[0];
      } else if (cbdSamplePts.length > 0) {
        cbdSamplePts.sort((a, b) => b.intensity - a.intensity);
        bestCbdPt = cbdSamplePts[0];
      } else {
        bestCbdPt = { x: plazaC.x + 560, z: plazaC.y + 220 };
      }

      if (seamSamplePts.length > 0) {
        for (let i = 0; i < seamSamplePts.length; i += 3) {
          const p = seamSamplePts[i];
          const dOld = Math.hypot(p.x - plazaC.x, p.z - plazaC.y);
          const sc = -Math.abs(dOld - 470);
          if (sc > bestSeamScore) { bestSeamScore = sc; bestSeamPt = p; }
        }
      }
      if (!bestSeamPt) bestSeamPt = { x: plazaC.x + 390, z: plazaC.y + 180 };

      if (suburbSamplePts.length > 0) {
        const northSubs = suburbSamplePts.filter((p) => p.z < plazaC.y - 1150 && Math.abs(p.x - plazaC.x) < 750);
        if (northSubs.length >= 20) {
          let nx = 0, nz = 0;
          northSubs.forEach((p) => { nx += p.x; nz += p.z; });
          bestSuburbPt = { x: nx / northSubs.length, z: nz / northSubs.length };
          bestSuburbScore = 1e9;
        }
        const stride = Math.max(1, Math.floor(suburbSamplePts.length / 80));
        for (let i = 0; i < suburbSamplePts.length; i += stride) {
          const p = suburbSamplePts[i];
          if (Math.hypot(p.x, p.z) > 2150) continue;
          let cnt = 0;
          for (let j = 0; j < suburbSamplePts.length; j += stride) {
            if (Math.hypot(suburbSamplePts[j].x - p.x, suburbSamplePts[j].z - p.z) < 220) cnt++;
          }
          if (cnt > bestSuburbScore) { bestSuburbScore = cnt; bestSuburbPt = p; }
        }
      }
      if (!bestSuburbPt) bestSuburbPt = { x: plazaC.x - 1350, z: plazaC.y + 680 };

      const cbdCenter = { x: bestCbdPt.x, z: bestCbdPt.z };
      const peripheryFocus = { x: bestSuburbPt.x, z: bestSuburbPt.z };
      // 6) Specialized Industrial Campuses (Full Sculta Industrial GLBs)
      const indRes = this._buildIndustrialCampuses(sim, groundY, scultaLists);
      densityStats.industrial += indRes.buildingsPlaced;

      this.modernLod6 = window.City3D.CrossEraLOD6.createScultaModernLOD6System(
        this.dynamicGroup,
        this.scultaCatalog,
        scultaLists
      );
      this.polyModernLod6 = (window.City3D.PolygonBuildingEngine && polyModernRecords.length)
        ? window.City3D.PolygonBuildingEngine.createPolyModernLOD6System(
            this.dynamicGroup,
            polyModernRecords,
            (sim.bayField && sim.bayField.halfM) || 2400
          )
        : null;
      // 7) V4.5 6-Tier Smooth LOD Instanced Trees (Parks + Courtyards + Mountain Forests)
      const treePlacements = [];
      const pushTree = (tx, tz, rad, sv, forceConifer) => {
        const ty = groundY(tx, tz);
        if (ty < 1.8 || ty > 155) return;
        const sc = Math.max(0.85, Math.min(1.65, (rad || 4.5) * 0.25));
        const species = forceConifer
          ? (sv < 0.55 ? 'pine' : 'spruce')
          : (sv < 0.40 ? 'oak' : sv < 0.60 ? 'maple' : sv < 0.78 ? 'birch' : sv < 0.90 ? 'spruce' : 'pine');
        treePlacements.push({ x: tx, y: ty - 0.12, z: tz, species, scale: sc, rotY: sv * Math.PI * 2 });
      };

      const parkBlocks = medBlocks.filter((blk) => blk.role === 'park' && (blk.insetPoly || blk.poly));
      parkBlocks.forEach((pb, pIdx) => {
        const pp = pb.insetPoly || pb.poly;
        const c = polyCentroid(pp), rMax = polyRadius(pp, c);
        for (let k = 0; k < 44; k++) {
          const a = hash2(pIdx * 17 + k, 1.3) * Math.PI * 2;
          const d = Math.sqrt(hash2(k, pIdx * 29 + 5.7)) * rMax * 0.86;
          const tx = c.x + Math.cos(a) * d, tz = c.y + Math.sin(a) * d;
          if (pointInPoly(tx, tz, pp)) pushTree(tx, tz, 4.2 + hash2(tx, tz) * 1.8, hash2(tz, tx), false);
        }
      });

      for (let i = 0; i < courtyardTreeCollector.length; i++) {
        const ct = courtyardTreeCollector[i];
        const ty = groundY(ct.x, ct.z);
        if (ty < 1.2 || ty > 155) continue;
        treePlacements.push({
          x: ct.x, y: ty - 0.06, z: ct.z,
          species: ct.species || (i % 3 === 0 ? 'maple' : i % 2 === 0 ? 'oak' : 'birch'),
          scale: Math.max(0.75, Math.min(1.25, (ct.scale || 0.72) * 1.38)),
          rotY: ct.rotY || (i * 1.7),
        });
      }

      const bfHalf = (this.bayField ? this.bayField.halfM : 2400) - 90;
      const bfOx = this.bayField ? this.bayField.originX : 0;
      const bfOz = this.bayField ? this.bayField.originY : 0;
      for (let i = 0; i < 2400; i++) {
        const lx = (hash2(i, 91.7) * 2 - 1) * bfHalf;
        const lz = (hash2(37.1, i) * 2 - 1) * bfHalf;
        const tx = lx - bfOx, tz = lz - bfOz;
        const dCenter = Math.hypot(tx - plazaC.x, tz - plazaC.y);
        if (dCenter < 950) continue;
        const rawH = sampleBayFieldRawH(this.bayField, tx, tz);
        if (rawH < 0.025) continue;
        const ty = mapNormalizedHeightToMeters(rawH);
        if (ty < 3.0 || ty > 140) continue;
        if (ty < 16 && dCenter < 1550) continue;
        pushTree(tx, tz, 5.2 + hash2(i, 4.1) * 2.8, hash2(i, 19.3), ty > 18);
      }

      // Parisian boulevard plane trees lining major avenues across the old town <-> modern transition seam
      for (let i = 0; i < modMaj.length; i++) {
        const pts = modMaj[i];
        let acc = 0;
        for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1], b = pts[k];
          const dx = b.x - a.x, dz = b.y - a.y, segL = Math.hypot(dx, dz);
          if (segL < 1) continue;
          const nx = -dz / segL, nz = dx / segL;
          for (let t = 0; t < segL; t += 28) {
            acc += 28;
            const px = a.x + (dx / segL) * t, pz = a.y + (dz / segL) * t;
            const dC = Math.hypot(px - plazaC.x, pz - plazaC.y);
            if (dC < 180 || dC > 820) continue;
            for (const side of [-1, 1]) {
              const tx = px + nx * side * 7.6, tz = pz + nz * side * 7.6;
              const ty = groundY(tx, tz);
              if (ty < 1.8 || ty > 85) continue;
              treePlacements.push({
                x: tx, y: ty - 0.10, z: tz,
                species: ((i + k) % 2 === 0) ? 'oak' : 'maple',
                scale: 0.78 + hash2(tx, tz) * 0.22,
                rotY: hash2(tz, tx) * Math.PI * 2,
              });
            }
          }
        }
      }

      // V7.8.1: Populate green courtyard trees in slab_moscow residential blocks
      let slabTreeAdded = 0;
      for (let i = 0; i < modBldgs.length && slabTreeAdded < 950; i += 4) {
        const b = modBldgs[i];
        if (!b.poly || b.poly.length < 3 || b.ring !== 'slab_moscow') continue;
        const obb = polyOBB(b.poly);
        const sv = hash2(obb.cx * 0.31, obb.cz * 0.27);
        const offAng = obb.rotY + Math.PI * 0.5;
        const offDist = obb.d * 0.5 + 4.8 + sv * 3.5;
        const tx = obb.cx + Math.sin(offAng) * offDist;
        const tz = obb.cz + Math.cos(offAng) * offDist;
        pushTree(tx, tz, 4.2 + sv * 2.2, sv, false);
        slabTreeAdded++;
      }

      this.lodForest = window.MedievalAssets.createOptimizedLodForest(treePlacements, {
        name: 'CrossEraLodForest_6Tier', chunkSize: 100, seedBase: 6100,
      });
      this.dynamicGroup.add(this.lodForest.group);

      this._focusPoints = {
        plaza: { x: plazaC.x, z: plazaC.y, y: plazaY },
        cbd: { x: cbdCenter.x, z: cbdCenter.z, y: groundY(cbdCenter.x, cbdCenter.z) },
        transition: { x: bestSeamPt.x, z: bestSeamPt.z, y: groundY(bestSeamPt.x, bestSeamPt.z) },
        periphery: { x: peripheryFocus.x, z: peripheryFocus.z, y: groundY(peripheryFocus.x, peripheryFocus.z) },
        industrial: (() => {
          const southInd = indZoneSamplePts.filter((p) => p.z > plazaC.y + 400);
          if (southInd.length >= 15) {
            let sx = 0, sz = 0;
            southInd.forEach((p) => { sx += p.x; sz += p.z; });
            const ix = sx / southInd.length, iz = sz / southInd.length;
            return { x: ix, z: iz, y: groundY(ix, iz), type: 'industrial_district' };
          }
          return indRes.focus || { x: plazaC.x - 900, z: plazaC.y - 800, y: plazaY };
        })(),
        lake: terrainStats.lakeFocus,
        mountain: terrainStats.mountainFocus,
      };

      this._lastAudit = {
        version: 'V7.8.1 (Planet-1 Crystal Water + Planet-2 Meadow Grass & Rocky Mountains + G06 V4.6.1 + G04 LOD0-2)',
        seed: this.state.seed,
        terrainArchetype: this.state.terrainArchetype,
        townName: (sim.medTown && sim.medTown.name) || 'OldTown',
        buildMs: Math.round(performance.now() - t0),
        terrain: terrainStats,
        medievalBlocks: {
          perimeterBlocks: perimeterBlocksBuilt,
          subBlocks: subBlocksTotal,
          internalAlleys: internalAlleyStrips.length,
          courtyardTrees: courtyardTreeCollector.length,
          parcelsTotal: perimeterParcelsTotal,
          cornerJoints: cornerBuildingsUsed,
        },
        buildings: (() => {
          const modPlaced = (densityStats.cbdSupertall || 0) + (densityStats.cbdCore || 0) + (densityStats.seam || 0) + (densityStats.midDensity || 0) + (densityStats.lowDensity || 0) + (densityStats.industrial || 0) + (densityStats.civic || 0);
          return Object.assign({
            medievalParcels: perimeterParcelsTotal,
            modernTotal: modPlaced,
            total3D: perimeterParcelsTotal + modPlaced,
          }, densityStats);
        })(),
        roads: {
          medievalSegments: medRoads.length,
          modernMajorPolylines: modMaj.length,
          modernArterialPolylines: modArt.length,
          modernMinorPolylines: modMin.length,
          industrialCampuses: indRes.count,
        },
        foliage: { trees: treePlacements.length },
        focusPoints: this._focusPoints,
      };

      this._needsRender = true;
      this.updateLOD6(true);
      this.renderer.render(this.scene, this.camera);
      return this.getLiveAudit();
    }

    updateLOD6(force) {
      const LOD6 = window.City3D.CrossEraLOD6;
      const A = window.MedievalAssets;
      const camY = Math.max(0, this.camera.position.y);

      // Dynamic atmospheric fog expansion from street level up to planet scale (2400m+)
      if (this.scene.fog && this.scene.fog.isFogExp2) {
        const t = Math.max(0, Math.min(1, (camY - 200) / 2200));
        this.scene.fog.density = 0.00013 * (1 - t) + 0.000003 * t;
      }

      if (A && A.setPlanetLodConfig) {
        A.setPlanetLodConfig({
          h0: this.lodCfg.h0,
          h1: this.lodCfg.h1,
          h2: this.lodCfg.h2,
          h3: this.lodCfg.h3,
          h4: this.lodCfg.h4,
          distScale: this.lodCfg.distMul,
        });
      }
      if (A && A.setForcedTreeLOD) {
        A.setForcedTreeLOD(this.forceLod >= 0 ? this.forceLod : -1);
      }

      let modCounts = [0, 0, 0, 0, 0, 0];
      if (this.modernLod6) {
        modCounts = this.modernLod6.update(this.camera, this.lodCfg, this.lodHeatMode, this.forceLod, !!force);
      }
      if (this.polyModernLod6) {
        const pCnt = this.polyModernLod6.update(this.camera.position, camY, this.lodCfg, this.forceLod);
        modCounts[0] += pCnt[0];
        modCounts[1] += pCnt[1];
        modCounts[2] += pCnt[2];
      }
      let otRes = { lodSubBlockCounts: [0,0,0,0,0,0], lodParcelCounts: [0,0,0,0,0,0], totalChunks: 0 };
      if (this.oldTownLod6) {
        otRes = this.oldTownLod6.update(this.camera, this.lodCfg, this.lodHeatMode, this.forceLod);
      }
      if (this.heroCathedralLod6) this.heroCathedralLod6.update(this.camera, this.lodCfg, this.forceLod);
      if (this.heroChurchLod6) this.heroChurchLod6.update(this.camera, this.lodCfg, this.forceLod);
      if (this.lodForest) {
        if (this.lodForest.updateLOD) {
          const camDir = new THREE.Vector3();
          this.camera.getWorldDirection(camDir);
          this.lodForest.updateLOD(this.camera.position, camDir, !!force, this.camera);
        } else if (this.lodForest.update) {
          this.lodForest.update(this.camera);
        }
      }

      const groundBelow = this.bayField ? this.sampleTerrainHeight(this.camera.position.x, this.camera.position.z) : 0;
      const agl = Math.max(0, this.camera.position.y - Math.max(0, groundBelow));
      const domLod = LOD6.computeDualFactorLOD(camY, 0, this.lodCfg, this.forceLod);

      this._lodTelemetry = {
        camY: Math.round(camY),
        agl: Math.round(agl),
        domLod,
        domBldgLod: LOD6.worldLodToBuildingLod(domLod),
        forceLod: this.forceLod,
        heatMode: this.lodHeatMode,
        cfg: Object.assign({}, this.lodCfg),
        modern: modCounts.slice(),
        oldTownBlocks: otRes.lodSubBlockCounts.slice(),
        oldTownParcels: otRes.lodParcelCounts.slice(),
        oldTownChunks: otRes.totalChunks,
      };
      if (this._onTelemetryCb) this._onTelemetryCb(this._lodTelemetry);
      return this._lodTelemetry;
    }

    setLodConfig(next) {
      if (!next) return this.lodCfg;
      const c = this.lodCfg;
      if (next.h0 != null) c.h0 = Math.max(20, Math.min(240, Number(next.h0)));
      if (next.h1 != null) c.h1 = Math.max(c.h0 + 20, Math.min(600, Number(next.h1)));
      if (next.h2 != null) c.h2 = Math.max(c.h1 + 30, Math.min(1000, Number(next.h2)));
      if (next.h3 != null) c.h3 = Math.max(c.h2 + 50, Math.min(1800, Number(next.h3)));
      if (next.h4 != null) c.h4 = Math.max(c.h3 + 100, Math.min(3600, Number(next.h4)));
      if (next.distMul != null) c.distMul = Math.max(1.0, Math.min(3.5, Number(next.distMul)));
      this._needsRender = true;
      this.updateLOD6(true);
      this.renderer.render(this.scene, this.camera);
      return this.getLiveAudit();
    }

    setLodHeatMode(on) {
      this.lodHeatMode = !!on;
      this._needsRender = true;
      this.updateLOD6(true);
      this.renderer.render(this.scene, this.camera);
      return this.getLiveAudit();
    }

    setForceLod(tier) {
      this.forceLod = (tier === null || tier === undefined || tier < 0) ? -1 : Math.min(5, tier | 0);
      this._needsRender = true;
      this.updateLOD6(true);
      this.renderer.render(this.scene, this.camera);
      return this.getLiveAudit();
    }

    // Jump camera smoothly to the canonical altitude of any LOD tier (0..5: street -> planet scale!)
    setLodView(tierIdx) {
      const t = Math.max(0, Math.min(5, tierIdx | 0));
      const f = this._focusPoints || { plaza: { x: 0, y: 5, z: 0 }, transition: { x: 240, y: 5, z: 120 }, cbd: { x: 520, y: 5, z: 200 } };
      const c = this.lodCfg;
      // Pick representative altitude right inside each tier's active height band
      const y0 = Math.max(36, Math.round(c.h0 * 0.60));
      const y1 = Math.round((c.h0 + c.h1) * 0.50);
      const y2 = Math.round((c.h1 + c.h2) * 0.50);
      const y3 = Math.round((c.h2 + c.h3) * 0.50);
      const y4 = Math.round((c.h3 + c.h4) * 0.48);
      const y5 = Math.max(2950, Math.round(c.h4 * 1.65));

      if (t === 0) {
        // LOD0: Close-up street & old-town/modern transition detail (camY ~ 48m)
        this.setCameraPose([f.transition.x - 52, y0, f.transition.z + 68], [f.transition.x + 18, f.transition.y + 8, f.transition.z - 12]);
      } else if (t === 1) {
        // LOD1: Neighborhood aerial showing old-town blocks + modern mid-rise windows (camY ~ 130m)
        this.setCameraPose([f.transition.x - 145, y1, f.transition.z + 165], [f.transition.x + 15, f.transition.y + 8, f.transition.z - 10]);
      } else if (t === 2) {
        // LOD2: District view spanning old-town plaza, churches & modern CBD fringe (camY ~ 270m)
        this.setCameraPose([f.plaza.x + 210, y2, f.plaza.z + 290], [f.transition.x - 40, f.plaza.y + 10, f.transition.z - 20]);
      } else if (t === 3) {
        // LOD3: Wide cross-era city view (Old Town + CBD + Parks + Arterial Roads, camY ~ 555m)
        this.setCameraPose([f.plaza.x + 480, y3, f.plaza.z + 680], [f.plaza.x + 110, f.plaza.y + 12, f.plaza.z + 40]);
      } else if (t === 4) {
        // LOD4: High-altitude full-city view (All districts, highways, lakes, hills, camY ~ 1220m)
        this.setCameraPose([f.plaza.x + 920, y4, f.plaza.z + 1320], [f.plaza.x + 40, f.plaza.y + 10, f.plaza.z - 20]);
      } else {
        // LOD5: Planet-scale whole-city macro view (2450m+ orbital overview of entire 4.8km valley & city!)
        this.setCameraPose([f.plaza.x + 1750, y5, f.plaza.z + 2550], [f.plaza.x, f.plaza.y, f.plaza.z - 40]);
      }
      return this.getLiveAudit();
    }

    setCameraPose(posArr, tgtArr) {
      this.camTarget.set(tgtArr[0], tgtArr[1], tgtArr[2]);
      const dx = posArr[0] - tgtArr[0], dy = posArr[1] - tgtArr[1], dz = posArr[2] - tgtArr[2];
      const r = Math.hypot(dx, dy, dz) || 1;
      this.camSpherical.radius = r;
      this.camSpherical.phi = Math.acos(Math.max(-1, Math.min(1, dy / r)));
      this.camSpherical.theta = Math.atan2(dx, dz);
      this._updateCam();
      this.updateLOD6(false);
      this.renderer.render(this.scene, this.camera);
    }

    setCameraView(viewName) {
      const f = this._focusPoints || { plaza: { x: 0, y: 5, z: 0 } };
      if (viewName === 'medieval') {
        this.setCameraPose([f.plaza.x, f.plaza.y + 520, f.plaza.z + 210], [f.plaza.x, f.plaza.y + 4, f.plaza.z]);
      } else if (viewName === 'transition') {
        this.setCameraPose([f.transition.x - 40, f.transition.y + 560, f.transition.z + 260], [f.transition.x - 40, f.transition.y + 6, f.transition.z - 20]);
      } else if (viewName === 'cbd') {
        this.setCameraPose([f.cbd.x, f.cbd.y + 620, f.cbd.z + 310], [f.cbd.x, f.cbd.y + 24, f.cbd.z]);
      } else if (viewName === 'periphery') {
        this.setCameraPose([f.periphery.x, f.periphery.y + 540, f.periphery.z + 240], [f.periphery.x, f.periphery.y + 4, f.periphery.z]);
      } else if (viewName === 'industrial') {
        this.setCameraPose([f.industrial.x, f.industrial.y + 560, f.industrial.z + 260], [f.industrial.x, f.industrial.y + 8, f.industrial.z]);
      } else if (viewName === 'overview_top') {
        this.setCameraPose([f.plaza.x, f.plaza.y + 4750, f.plaza.z + 520], [f.plaza.x, f.plaza.y, f.plaza.z - 160]);
      } else {
        this.setCameraPose([f.plaza.x + 1180, f.plaza.y + 820, f.plaza.z - 1480], [f.plaza.x - 80, f.plaza.y + 20, f.plaza.z + 120]);
      }
    }

    getShowcaseBoxes() {
      const f = this._focusPoints;
      if (!f || !this.camera || !this.renderer) return [];
      this.camera.updateMatrixWorld();
      const w = this.renderer.domElement.clientWidth || 1600;
      const h = this.renderer.domElement.clientHeight || 960;
      const items = [
        { key: 'cbd',        num: 1, tag: '#1', label: '#1 主CBD商务核',       color: '#1e3a8a', pt: f.cbd,        half: 310 },
        { key: 'industrial', num: 2, tag: '#2', label: '#2 工业区',            color: '#334155', pt: f.industrial, half: 310 },
        { key: 'transition', num: 3, tag: '#3', label: '#3 现代中世纪交界处',   color: '#9a3412', pt: f.transition, half: 290 },
        { key: 'periphery',  num: 4, tag: '#4', label: '#4 低密度住宅区',      color: '#57534e', pt: f.periphery,  half: 310 },
      ];
      const v = new THREE.Vector3();
      return items.map((it) => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        const r = it.half;
        const corners = [
          [it.pt.x - r, it.pt.y, it.pt.z - r],
          [it.pt.x + r, it.pt.y, it.pt.z - r],
          [it.pt.x + r, it.pt.y, it.pt.z + r],
          [it.pt.x - r, it.pt.y, it.pt.z + r],
          [it.pt.x - r, it.pt.y + 45, it.pt.z - r],
          [it.pt.x + r, it.pt.y + 45, it.pt.z + r],
        ];
        corners.forEach(([x, y, z]) => {
          v.set(x, y, z).project(this.camera);
          const sx = (v.x * 0.5 + 0.5) * w;
          const sy = (-v.y * 0.5 + 0.5) * h;
          if (sx < minX) minX = sx; if (sx > maxX) maxX = sx;
          if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
        });
        v.set(it.pt.x, it.pt.y + 10, it.pt.z).project(this.camera);
        return {
          key: it.key,
          num: it.num,
          label: it.label,
          color: it.color,
          cx: (v.x * 0.5 + 0.5) * w,
          cy: (-v.y * 0.5 + 0.5) * h,
          x0: minX, y0: minY, x1: maxX, y1: maxY,
          world: it.pt,
        };
      });
    }

    getLiveAudit() {
      const info = this.renderer.info;
      return Object.assign({}, this._lastAudit || {}, {
        lod: this._lodTelemetry,
        gpu: {
          calls: info.render.calls,
          triangles: info.render.triangles,
          geometries: info.memory.geometries,
          textures: info.memory.textures,
        },
      });
    }
  }

  window.City3D.CrossEraTown3DApp = CrossEraTown3DApp;
})();
