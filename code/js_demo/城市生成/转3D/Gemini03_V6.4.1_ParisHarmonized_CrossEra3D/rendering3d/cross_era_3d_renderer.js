(function () {
  'use strict';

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
    const p0 = poly[0], p1 = poly[1], p2 = poly[2], p3 = poly[3];
    const cx = (p0.x + p1.x + p2.x + p3.x) * 0.25;
    const cz = (p0.y + p1.y + p2.y + p3.y) * 0.25;
    const e0x = p1.x - p0.x, e0z = p1.y - p0.y;
    const e1x = p2.x - p1.x, e1z = p2.y - p1.y;
    const w = Math.hypot(e0x, e0z);
    const d = Math.hypot(e1x, e1z);
    const rotY = Math.atan2(e0x, e0z);
    return { cx, cz, w, d, rotY };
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

  function mergeGroupByMaterial(rootGroup) {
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
    // Dispose temporary source geometries
    rootGroup.traverse((obj) => {
      if (obj.isMesh && obj.geometry) obj.geometry.dispose();
    });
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

  function buildRoadStripeMat(bgHex, dashHex, doubleCenter) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for (let i = 0; i < 600; i++) ctx.fillRect((i * 37) % 128, (i * 53) % 128, 2, 2);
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
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return new THREE.MeshStandardMaterial({
      map: tex, roughness: 0.88, metalness: 0.04,
      polygonOffset: true, polygonOffsetFactor: -2,
    });
  }

  function buildPolylineRoadMesh(polylines, halfW, mat, groundY, yOff) {
    const pos = [], norm = [], uvs = [], idx = [];
    let vOff = 0;
    const MAX_STEP = 10.0;
    for (let i = 0; i < polylines.length; i++) {
      const rawPts = polylines[i];
      if (!rawPts || rawPts.length < 2) continue;
      const pts = [rawPts[0]];
      for (let k = 1; k < rawPts.length; k++) {
        const a = rawPts[k - 1], b = rawPts[k];
        const segLen = Math.hypot(b.x - a.x, b.y - a.y);
        if (segLen < 0.2) continue;
        const steps = Math.max(1, Math.ceil(segLen / MAX_STEP));
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
      }
      if (pts.length < 2) continue;
      let dist = 0;
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k];
        const prev = k > 0 ? pts[k - 1] : p;
        const next = k < pts.length - 1 ? pts[k + 1] : p;
        if (k > 0) dist += Math.hypot(p.x - prev.x, p.y - prev.y);
        let dx = next.x - prev.x, dz = next.y - prev.y;
        const l = Math.hypot(dx, dz) || 1;
        dx /= l; dz /= l;
        const nx = -dz, nz = dx;
        const lx = p.x + nx * halfW, lz = p.y + nz * halfW;
        const rx = p.x - nx * halfW, rz = p.y - nz * halfW;
        const cy = groundY(p.x, p.y);
        const ly = Math.max(groundY(lx, lz), cy) + yOff;
        const ry = Math.max(groundY(rx, rz), cy) + yOff;
        pos.push(lx, ly, lz, rx, ry, rz);
        norm.push(0, 1, 0, 0, 1, 0);
        uvs.push(0, dist * 0.08, 1, dist * 0.08);
        if (k > 0) {
          const a = vOff + (k - 1) * 2;
          const b = a + 1, c = a + 2, d = a + 3;
          idx.push(a, c, b, b, c, d);
        }
      }
      vOff += pts.length * 2;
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

  function buildOldTownRoadMesh(medRoads, mat, groundY) {
    const pos = [], norm = [], uvs = [], idx = [];
    let vOff = 0;
    for (let i = 0; i < medRoads.length; i++) {
      const r = medRoads[i];
      if (!Number.isFinite(r.ax) || !Number.isFinite(r.bx)) continue;
      const dx = r.bx - r.ax, dz = r.by - r.ay;
      const len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      const hw = (r.tier === 'major') ? 4.2 : (r.tier === 'arterial' ? 2.6 : 1.55);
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
      uvs.push(0, 0, 1, 0, 0, len * 0.09, 1, len * 0.09);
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
      this.state = { seed: 2026, terrainArchetype: 'inland_hills', industrialTriggerPct: 50 };
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.06;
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

      this.medAdapter = { mats: window.MedievalAssets.createMaterials() };
      this.barcelonaMats = createBarcelonaMaterials(this.medAdapter.mats);
      this.modernRoadMats = {
        oldtown: buildRoadStripeMat('#565b63', 'rgba(235,235,235,0.55)', false),
        highway: buildRoadStripeMat('#323842', '#e8a838', true),
        major:   buildRoadStripeMat('#3d434d', '#e4c258', true),
        arterial:buildRoadStripeMat('#4a505a', '#e6e8ec', false),
        minor:   buildRoadStripeMat('#5b626c', 'rgba(230,234,238,0.50)', false),
      };

      this._initHeroLandmarks();
      this._initShanghaiPools();

      this.dynamicGroup = new THREE.Group();
      this.scene.add(this.dynamicGroup);

      window.addEventListener('resize', () => {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight, false);
      });

      this._animate = () => {
        requestAnimationFrame(this._animate);
        if (this.lodForest && this.lodForest.update) this.lodForest.update(this.camera);
        this.renderer.render(this.scene, this.camera);
      };
      requestAnimationFrame(this._animate);
    }

    _initLights() {
      const hemi = new THREE.HemisphereLight(0xdff0ff, 0x6c7c58, 0.78);
      this.scene.add(hemi);
      const sun = new THREE.DirectionalLight(0xfff4df, 1.38);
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
      if (A && A.createWhiteGothicCathedral) {
        this.heroCathedral = A.createWhiteGothicCathedral(this.medAdapter.mats, { detail: "high", scale: 1.0 });
        this.heroCathedral.visible = false;
        this.scene.add(this.heroCathedral);
      }
      if (A && A.createRedBrickGothicChurch) {
        this.heroChurch = A.createRedBrickGothicChurch(this.medAdapter.mats, { detail: "high", scale: 1.0 });
        this.heroChurch.visible = false;
        this.scene.add(this.heroChurch);
      }
    }

    _initShanghaiPools() {
      const D3 = window.Diorama3D;
      const shMats = D3.createMaterials();
      const { byId } = D3.buildAssetCatalog(shMats);

      const defs = [
        ['cbd_shanghai_tower', 'cbd_shanghai_tower', 12],
        ['cbd_swfc',           'cbd_swfc',           12],
        ['cbd_jinmao',         'cbd_jinmao',         12],
        ['cbd_oriental_pearl', 'cbd_oriental_pearl',  8],
        ['cbd_office_a',       'mod_high_tower',    700],
        ['cbd_office_b',       'mod_comm_plaza',    700],
        ['mid_apt_a',          'mod_stepped_apt',  1800],
        ['mid_apt_b',          'mod_twin_slab',    1800],
        ['low_house_a',        'low_2f_townhouse', 3200],
        ['low_house_b',        'low_1f_bungalow',  3200],
        ['ind_rail',           'rail_station',       32],
        ['ind_crane',          'port_crane',         32],
      ];

      this.shPools = {};
      defs.forEach(([key, assetId, cap]) => {
        const item = byId[assetId];
        const proto = new THREE.Group();
        if (item && item.mesh) {
          proto.add(item.mesh.clone());
        } else if (item && item.geo) {
          const mat = item.mat || shMats[item.matKey || 'clay'] || shMats.clay;
          proto.add(new THREE.Mesh(item.geo.clone(), mat));
        }
        const pool = createInstancedPrototypePool(proto, cap);
        this.shPools[key] = pool;
        this.scene.add(pool.group);
      });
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
    }

    _buildTerrainAndWater(sim) {
      const bf = sim.bayField;
      const half = bf ? bf.halfM : 2400;
      const ox = bf ? bf.originX : 0;
      const oz = bf ? bf.originY : 0;
      const segs = 160;
      const geo = new THREE.PlaneGeometry(half * 2, half * 2, segs, segs);
      geo.rotateX(-Math.PI / 2);

      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const col = new THREE.Color();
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
        if (y < 0) {
          waterVerts++;
          lakeX += wx; lakeZ += wz;
          col.setHex(0x4b7488).convertSRGBToLinear();
        } else if (y < 2.4) {
          col.setHex(0x9ca67c).convertSRGBToLinear();
        } else if (y < 24) {
          const n = hash2(Math.floor(wx * 0.05), Math.floor(wz * 0.05));
          col.setHex(n > 0.5 ? 0x6ea054 : 0x66964e).convertSRGBToLinear();
        } else if (y < 88) {
          mtnVerts++;
          col.setHex(0x5b824a).convertSRGBToLinear();
        } else {
          mtnVerts++;
          col.setHex(0x8e938a).convertSRGBToLinear();
        }
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();

      const tMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0 });
      tMat._v63Owned = true;
      const tMesh = new THREE.Mesh(geo, tMat);
      tMesh.receiveShadow = true;
      this.dynamicGroup.add(tMesh);

      // Outer horizon grassland skirt
      const skirtGeo = new THREE.PlaneGeometry(24000, 24000);
      skirtGeo.rotateX(-Math.PI / 2);
      const skirtMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x6c9c54).convertSRGBToLinear(), roughness: 0.96 });
      skirtMat._v63Owned = true;
      const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
      skirtMesh.position.y = -2.2;
      this.dynamicGroup.add(skirtMesh);

      // Shimmering y=0 water surface
      const wGeo = new THREE.PlaneGeometry(24000, 24000);
      wGeo.rotateX(-Math.PI / 2);
      const wMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x6ba8c4).convertSRGBToLinear(),
        roughness: 0.22, metalness: 0.14, transparent: true, opacity: 0.90,
      });
      wMat._v63Owned = true;
      const wMesh = new THREE.Mesh(wGeo, wMat);
      wMesh.position.y = 0.0;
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

    _buildIndustrialCampuses(sim, groundY, shLists) {
      const campuses = (sim.campusGen && sim.campusGen.activeCampuses) ? sim.campusGen.activeCampuses : [];
      const group = new THREE.Group();
      const padMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xaab0b6).convertSRGBToLinear(), roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1 });
      const hallWallMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xdce0e4).convertSRGBToLinear(), roughness: 0.80 });
      const hallRoofMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x4b6a82).convertSRGBToLinear(), roughness: 0.72, metalness: 0.12 });
      const tankMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xe6eaee).convertSRGBToLinear(), roughness: 0.45, metalness: 0.25 });
      const stackMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xb85c48).convertSRGBToLinear(), roughness: 0.82 });
      [padMat, hallWallMat, hallRoofMat, tankMat, stackMat].forEach((m) => { m._v63Owned = true; });

      let indFocus = null;
      campuses.forEach((cp, cIdx) => {
        const cx = cp.cx || (cp.center && cp.center.x) || 0;
        const cz = cp.cy || (cp.center && cp.center.y) || 0;
        const cy = groundY(cx, cz);
        if (cy < 0.6) return;
        if (!indFocus) indFocus = { x: cx, z: cz, y: cy };

        const padW = (cp.radius || 110) * 1.65;
        const pad = new THREE.Mesh(new THREE.BoxGeometry(padW, 0.3, padW * 0.85), padMat);
        pad.position.set(cx, cy - 0.05, cz);
        pad.receiveShadow = true;
        group.add(pad);

        // Two industrial warehouse halls
        for (let h = 0; h < 2; h++) {
          const hx = cx + (h === 0 ? -42 : 46), hz = cz + (h === 0 ? 36 : -28);
          const hy = groundY(hx, hz);
          const hw = 48, hh = 11, hd = 26;
          const body = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, hd), hallWallMat);
          body.position.set(hx, hy + hh * 0.5, hz);
          body.castShadow = true; body.receiveShadow = true;
          group.add(body);
          const roof = new THREE.Mesh(new THREE.BoxGeometry(hw + 0.8, 1.2, hd + 0.8), hallRoofMat);
          roof.position.set(hx, hy + hh + 0.6, hz);
          group.add(roof);
        }

        // Storage tank farm (3x3 silos)
        for (let tx = 0; tx < 3; tx++) {
          for (let tz = 0; tz < 3; tz++) {
            const sx = cx - 44 + tx * 20, sz = cz - 52 + tz * 20;
            const sy = groundY(sx, sz);
            const tank = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 12.5, 16), tankMat);
            tank.position.set(sx, sy + 6.25, sz);
            tank.castShadow = true;
            group.add(tank);
          }
        }

        // Smokestack
        const stx = cx + 68, stz = cz - 40;
        const stack = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 3.2, 34, 12), stackMat);
        stack.position.set(stx, groundY(stx, stz) + 17, stz);
        stack.castShadow = true;
        group.add(stack);

        // Place Shanghai rail station & port crane
        shLists.ind_rail.push({ x: cx, y: cy + 0.1, z: cz + 4, rotY: 0.4, sx: 1, sy: 1, sz: 1 });
        shLists.ind_crane.push({ x: cx + 26, y: cy + 0.1, z: cz + 4, rotY: 0.4, sx: 1, sy: 1, sz: 1 });
      });

      this.dynamicGroup.add(group);
      return { count: campuses.length, focus: indFocus };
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

      this._disposeDynamicGroup();
      this.bayField = sim.bayField;
      const groundY = (x, z) => this.sampleTerrainHeight(x, z);

      // 1) 3D Terrain & Water
      const terrainStats = this._buildTerrainAndWater(sim);

      // 2) Old Town & Modern Roads
      const medRoads = sim.builtMedRoads || [];
      const oldTownRoadMesh = buildOldTownRoadMesh(medRoads, this.modernRoadMats.oldtown, groundY);
      if (oldTownRoadMesh) this.dynamicGroup.add(oldTownRoadMesh);

      const modHwy = [], modMaj = [], modArt = [], modMin = [];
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
          else if (r.tier === 'major') modMaj.push(pts);
          else if (r.tier === 'arterial') modArt.push(pts);
          else modMin.push(pts);
        });
      }
      const mHwy = buildPolylineRoadMesh(modHwy, 7.6, this.modernRoadMats.highway, groundY, 0.44);
      const mMaj = buildPolylineRoadMesh(modMaj, 5.8, this.modernRoadMats.major, groundY, 0.36);
      const mArt = buildPolylineRoadMesh(modArt, 3.8, this.modernRoadMats.arterial, groundY, 0.28);
      const mMin = buildPolylineRoadMesh(modMin, 2.2, this.modernRoadMats.minor, groundY, 0.21);
      [mHwy, mMaj, mArt, mMin].forEach((m) => { if (m) this.dynamicGroup.add(m); });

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
      const courtyardTreeCollector = [];
      const internalAlleyStrips = [];
      let perimeterBlocksBuilt = 0, subBlocksTotal = 0, perimeterParcelsTotal = 0, cornerBuildingsUsed = 0;

      for (let i = 0; i < buildableBlocks.length; i++) {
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
          const res = window.MedievalAssets.buildPerimeterBlock(
            parisAdapterMats,
            this.barcelonaMats,
            cleanSub,
            {
              depth: optDepth,
              minStories: isCore ? 3 : 2,
              maxStories: isCore ? 4 : 3,
              detail: (item.dist < 260) ? 'medium' : 'low',
              seed: 1601 + i * 37 + si * 13 + this.state.seed,
              addCourtyardTrees: true,
              courtyardTreeCollector,
              orangeOnly: true,
              useCornerBuildings: true,
            }
          );
          if (res && res.group) {
            res.group.position.y = sby - 0.12;
            medBlocksTemp.add(res.group);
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

      // Safety post-pass: replace any stray burgundy/red flat-cap or red awning inside normal medieval blocks with pure orange!
      const tmpC = new THREE.Color();
      medBlocksTemp.traverse((obj) => {
        if (!obj.isMesh || !obj.material || Array.isArray(obj.material)) return;
        const m = obj.material;
        if (!m.map && m.color) {
          tmpC.copy(m.color).convertLinearToSRGB();
          // Detect dark burgundy/red flat caps (e.g., #7c342b, #9a3a2e, #8e332a) -> replace with pure orange roof
          if (tmpC.r > 0.42 && tmpC.g < 0.26 && tmpC.b < 0.24) {
            obj.material = this.barcelonaMats.roofOrange1;
          }
        }
      });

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
      }

      const mergedMedOldTown = mergeGroupByMaterial(medBlocksTemp);
      this.dynamicGroup.add(mergedMedOldTown);

      // 5) Shanghai Modern V2.1 Buildings (CBD Core vs Mid-Density vs Low-Density Periphery)
      const modBldgs = sim.builtModernBuildings || [];
      const shLists = {};
      Object.keys(this.shPools).forEach((k) => { shLists[k] = []; });

      const innerComm = modBldgs.filter((b) => b.zone === 'commercial' && Math.hypot(b.cx - plazaC.x, b.cy - plazaC.y) < 760);
      let cbdCenter = { x: plazaC.x + 560, z: plazaC.y + 220 };
      if (innerComm.length > 0) {
        let bestIdx = 0, bestNeighbors = -1;
        for (let i = 0; i < innerComm.length; i += 2) {
          let cnt = 0;
          const bi = innerComm[i];
          for (let j = 0; j < innerComm.length; j += 2) {
            if (Math.hypot(innerComm[j].cx - bi.cx, innerComm[j].cy - bi.cy) < 180) cnt++;
          }
          if (cnt > bestNeighbors) { bestNeighbors = cnt; bestIdx = i; }
        }
        cbdCenter = { x: innerComm[bestIdx].cx, z: innerComm[bestIdx].cy };
      }

      const cbdLandmarkSlots = [];
      for (let i = 0; i < modBldgs.length; i++) {
        const b = modBldgs[i];
        if (b.zone !== 'commercial') continue;
        const dCbd = Math.hypot(b.cx - cbdCenter.x, b.cy - cbdCenter.z);
        if (dCbd < 190) cbdLandmarkSlots.push({ i, dCbd, area: b.area || 200 });
      }
      cbdLandmarkSlots.sort((a, b) => a.dCbd - b.dCbd);
      const landmarkAssign = new Map();
      const iconSeq = ['cbd_shanghai_tower', 'cbd_swfc', 'cbd_jinmao', 'cbd_oriental_pearl', 'cbd_shanghai_tower', 'cbd_swfc', 'cbd_jinmao'];
      const chosenPts = [];
      let iconPtr = 0;
      for (let k = 0; k < cbdLandmarkSlots.length && iconPtr < iconSeq.length; k++) {
        const b = modBldgs[cbdLandmarkSlots[k].i];
        if (chosenPts.some((p) => Math.hypot(p.x - b.cx, p.z - b.cy) < 42)) continue;
        landmarkAssign.set(cbdLandmarkSlots[k].i, iconSeq[iconPtr++]);
        chosenPts.push({ x: b.cx, z: b.cy });
      }

      const densityStats = { cbdLandmarks: 0, cbdHigh: 0, midDensity: 0, lowDensity: 0, industrial: 0 };
      let peripheryFocus = { x: plazaC.x - 1150, z: plazaC.y + 420 };
      let bestPeripheryScore = Infinity;

      for (let i = 0; i < modBldgs.length; i++) {
        const b = modBldgs[i];
        if (!b.poly || b.poly.length !== 4) continue;
        const obb = polyOBB(b.poly);
        const by = groundY(obb.cx, obb.cz);
        if (by < 0.3) continue;

        const rCity = Math.hypot(obb.cx - plazaC.x, obb.cz - plazaC.y);
        const rCbd = Math.hypot(obb.cx - cbdCenter.x, obb.cz - cbdCenter.z);
        const sv = hash2(obb.cx * 0.13, obb.cz * 0.17);
        let poolKey, targetH;

        if (landmarkAssign.has(i)) {
          poolKey = landmarkAssign.get(i);
          targetH = 128 + sv * 34;
          densityStats.cbdLandmarks++;
        } else if (rCbd < 235 && b.zone === 'commercial') {
          poolKey = sv > 0.48 ? 'cbd_office_a' : 'cbd_office_b';
          targetH = 38 + (1 - rCbd / 235) * 34 + sv * 14;
          densityStats.cbdHigh++;
        } else if (rCity < 920) {
          poolKey = sv > 0.5 ? 'mid_apt_a' : 'mid_apt_b';
          targetH = 16 + sv * 14;
          densityStats.midDensity++;
        } else {
          poolKey = sv > 0.5 ? 'low_house_a' : 'low_house_b';
          targetH = 7.5 + sv * 6.5;
          densityStats.lowDensity++;
          const pScore = Math.abs(rCity - 1200);
          if (pScore < bestPeripheryScore) {
            bestPeripheryScore = pScore;
            peripheryFocus = { x: obb.cx, z: obb.cz };
          }
        }

        const pool = this.shPools[poolKey];
        const sx = Math.max(0.45, Math.min(1.6, (obb.w * 0.92) / pool.baseW));
        const sz = Math.max(0.45, Math.min(1.6, (obb.d * 0.92) / pool.baseD));
        const sy = Math.max(0.45, Math.min(1.8, targetH / pool.baseH));
        shLists[poolKey].push({ x: obb.cx, y: by - 0.15, z: obb.cz, rotY: obb.rotY, sx, sy, sz });
      }

      // 6) Industrial Campuses
      const indRes = this._buildIndustrialCampuses(sim, groundY, shLists);
      densityStats.industrial = indRes.count * 9;

      let modPlaced = 0;
      Object.keys(shLists).forEach((k) => { modPlaced += this.shPools[k].setInstances(shLists[k]); });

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

      this.lodForest = window.MedievalAssets.createOptimizedLodForest(treePlacements, {
        name: 'CrossEraLodForest_6Tier', chunkSize: 100, seedBase: 6100,
      });
      this.dynamicGroup.add(this.lodForest.group);

      const transMid = { x: plazaC.x * 0.45 + cbdCenter.x * 0.55, z: plazaC.y * 0.45 + cbdCenter.z * 0.55 };
      this._focusPoints = {
        plaza: { x: plazaC.x, z: plazaC.y, y: plazaY },
        cbd: { x: cbdCenter.x, z: cbdCenter.z, y: groundY(cbdCenter.x, cbdCenter.z) },
        transition: { x: transMid.x, z: transMid.z, y: groundY(transMid.x, transMid.z) },
        periphery: { x: peripheryFocus.x, z: peripheryFocus.z, y: groundY(peripheryFocus.x, peripheryFocus.z) },
        industrial: indRes.focus || { x: plazaC.x - 900, z: plazaC.y - 800, y: plazaY },
        lake: terrainStats.lakeFocus,
        mountain: terrainStats.mountainFocus,
      };

      this._lastAudit = {
        version: 'V6.4 (Parisian Zinc-Slate Harmonized Modern-Medieval Blocks + Arbitrary-Angle Corners + 3D Terrain + Shanghai V2.1)',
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
        buildings: Object.assign({
          medievalParcels: perimeterParcelsTotal,
          modernTotal: modPlaced,
          total3D: perimeterParcelsTotal + modPlaced,
        }, densityStats),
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

      this.renderer.render(this.scene, this.camera);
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
      if (this.lodForest && this.lodForest.update) this.lodForest.update(this.camera);
      this.renderer.render(this.scene, this.camera);
    }

    setCameraView(viewName) {
      const f = this._focusPoints || { plaza: { x: 0, y: 5, z: 0 } };
      if (viewName === 'medieval') {
        this.setCameraPose([f.plaza.x + 135, f.plaza.y + 165, f.plaza.z + 150], [f.plaza.x, f.plaza.y + 4, f.plaza.z]);
      } else if (viewName === 'transition') {
        this.setCameraPose([f.transition.x - 165, f.transition.y + 130, f.transition.z + 185], [f.transition.x + 30, f.transition.y + 6, f.transition.z - 20]);
      } else if (viewName === 'cbd') {
        this.setCameraPose([f.cbd.x - 220, f.cbd.y + 165, f.cbd.z + 240], [f.cbd.x, f.cbd.y + 38, f.cbd.z]);
      } else if (viewName === 'periphery') {
        this.setCameraPose([f.periphery.x + 150, f.periphery.y + 95, f.periphery.z + 165], [f.periphery.x, f.periphery.y + 8, f.periphery.z]);
      } else if (viewName === 'industrial') {
        this.setCameraPose([f.industrial.x + 165, f.industrial.y + 115, f.industrial.z + 175], [f.industrial.x, f.industrial.y + 10, f.industrial.z]);
      } else {
        this.setCameraPose([f.plaza.x + 1180, f.plaza.y + 820, f.plaza.z - 1480], [f.plaza.x - 80, f.plaza.y + 20, f.plaza.z + 120]);
      }
    }

    getLiveAudit() {
      const info = this.renderer.info;
      return Object.assign({}, this._lastAudit || {}, {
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
