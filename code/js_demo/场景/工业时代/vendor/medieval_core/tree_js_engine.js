// tree_js_engine.js (V4.2 — Authentic @casmo/tree.js@0.9.0 Painterly & Stylized Engine + 6-Tier Smooth LOD0-LOD5)
// V3.9 Upgrades:
//   - All 29 species x 2 styles (painterly / stylized) x 4 seasons preserved 100%
//   - Seamless LOD0 -> LOD1 transition:
//       * Smooth "磨皮" bark with calibrated dark-warm bark texture color matching (zero pale gray jump!)
//       * Smooth un-faceted rounded whole-leaf pads (12-tri soft cushions) with Bent Canopy-Mass Normals
//         (zero sharp diamond octahedrons, zero alpha-test uSprayMap overdraw!)
//   - LOD2: Smooth bent-normal macro canopy domes + lean trunk/fork (~100 tris)
//   - LOD3: Ultra-lean 12–14 tri planet proxy (6-tri trunk + 6-tri conifer cone / 8-tri smooth broadleaf crown)
//           designed for 36,000+ zero-loss Foundation-style planet forests!
(function () {
  'use strict';

  const Core = window.CasmoTreeCore;
  if (!Core) {
    console.error('[TreeJsEngine] CasmoTreeCore not loaded! Ensure js/tree_js_core.js loads before js/tree_js_engine.js.');
    return;
  }

  const SEASON_PRESETS = {
    spring: 0.08,
    summer: 0.40,
    autumn: 0.72,
    winter: 0.92,
  };

  const STYLE_LABELS = {
    painterly: '油画笔触 (Painterly)',
    stylized: '卡通风格化 (Stylized)',
  };

  const SEASON_LABELS = {
    spring: '春 · 早春花期',
    summer: '夏 · 盛夏繁茂',
    autumn: '秋 · 深秋变色挂果',
    winter: '冬 · 隆冬落叶常绿',
  };

  const LOD_LABELS = {
    lod0: 'LOD0 全量',
    lod1: 'LOD1 零丢叶',
    lod2: 'LOD2 方块纯叶',
    lod3: 'LOD3 少叶聚团',
    lod4: 'LOD4 宏观体块',
    lod5: 'LOD5 星球代理',
  };

  // Calibrated average RGB multipliers of official painterly bark textures so LOD1-3 "磨皮" bark
  // matches LOD0 textured bark brightness & warmth seamlessly (eliminating pale/beige jump!)
  const BARK_TEX_TINT = {
    'painterly/bark-furrowed.png': [0.44, 0.30, 0.21],
    'painterly/bark-fibrous.png':  [0.48, 0.34, 0.24],
    'painterly/bark-plated.png':   [0.46, 0.33, 0.24],
    'painterly/bark-smooth.png':   [0.58, 0.52, 0.46],
    'painterly/bark-papery.png':   [0.84, 0.81, 0.76],
  };

  let _activeStyle = 'painterly';
  let _activeSeason = SEASON_PRESETS.summer; // 0.40

  function normalizeStyle(style) {
    if (style === 'stylized' || style === 'cartoon' || style === 'toon') return 'stylized';
    if (style === 'painterly' || style === 'oil') return 'painterly';
    return _activeStyle;
  }

  function normalizeSeason(season) {
    if (typeof season === 'string') {
      const k = season.toLowerCase();
      if (SEASON_PRESETS[k] !== undefined) return SEASON_PRESETS[k];
      const parsed = parseFloat(season);
      if (Number.isFinite(parsed)) return Core.wrapSeason(parsed);
      return _activeSeason;
    }
    if (typeof season === 'number' && Number.isFinite(season)) {
      return Core.wrapSeason(season);
    }
    return _activeSeason;
  }

  function normalizeSpecies(species) {
    if (species && Core.SPECIES[species]) return species;
    return 'oak';
  }

  function normalizeDetailToLod(detail) {
    if (detail === 0 || detail === '0') return 'lod0';
    if (detail === 1 || detail === '1') return 'lod1';
    if (detail === 2 || detail === '2') return 'lod2';
    if (detail === 3 || detail === '3') return 'lod3';
    if (detail === 4 || detail === '4') return 'lod4';
    if (detail === 5 || detail === '5') return 'lod5';
    const d = String(detail || 'lod0').toLowerCase();
    if (d === 'high' || d === 'lod0' || d === 'full') return 'lod0';
    if (d === 'medium' || d === 'med' || d === 'lod1') return 'lod1';
    if (d === 'lod2' || d === 'block') return 'lod2';
    if (d === 'lod3' || d === 'cluster') return 'lod3';
    if (d === 'low' || d === 'lod4' || d === 'macro') return 'lod4';
    if (d === 'proxy' || d === 'lod5' || d === 'planet' || d === 'ultra_low') return 'lod5';
    return 'lod0';
  }

  // ============================================================================
  // Smooth Rounded Primitives with Bent Canopy-Mass Normals (Zero Sharp Facets!)
  // ============================================================================

  // 8-vertex, 12-triangle smooth rounded whole-leaf cushion (for LOD1 un-faceted rounded leaf pads)
  // Soft lenticular pillow: smooth rounded circular silhouette from all angles (NO sharp diamond spikes!)
  const LEAF_PAD_VERTS = (() => {
    const verts = [[0, 0.88, 0]]; // top soft dome
    const invSin60 = 1.0 / Math.sin(Math.PI / 3);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      verts.push([Math.cos(a), 0.0, Math.sin(a) * invSin60]);
    }
    verts.push([0, -0.82, 0]); // bottom soft dome
    return verts;
  })();
  const LEAF_PAD_IDX = [
    // Top cap (6 tris)
    0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 5, 4, 0, 6, 5, 0, 1, 6,
    // Bottom cap (6 tris)
    7, 1, 2, 7, 2, 3, 7, 3, 4, 7, 4, 5, 7, 5, 6, 7, 6, 1,
  ];

  // 6-vertex, 8-triangle smooth-normal dome (for LOD3 broadleaf planet proxy = 14 tris total with trunk)
  const BROAD8_VERTS = [
    [0, 1, 0],
    [1, 0.05, 0],
    [0, 0.05, 1],
    [-1, 0.05, 0],
    [0, 0.05, -1],
    [0, -1, 0],
  ];
  const BROAD8_IDX = [
    0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 1, 4,
    5, 1, 2, 5, 2, 3, 5, 3, 4, 5, 4, 1,
  ];

  // 10-vertex, 16-triangle sculpted low-poly ellipsoid (for LOD2 smooth macro blobs)
  const BLOB16_VERTS = (() => {
    const verts = [[0, 1.0, 0]];
    const rRing = 1.0;
    const yHi = 0.44;
    const yLo = -0.38;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      verts.push([Math.cos(a) * rRing, yHi, Math.sin(a) * rRing]);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      verts.push([Math.cos(a) * rRing * 0.96, yLo, Math.sin(a) * rRing * 0.96]);
    }
    verts.push([0, -1.0, 0]);
    return verts;
  })();
  const BLOB16_IDX = [
    0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 1, 4,
    1, 2, 5, 2, 6, 5,
    2, 3, 6, 3, 7, 6,
    3, 4, 7, 4, 8, 7,
    4, 1, 8, 1, 5, 8,
    9, 5, 6, 9, 6, 7, 9, 7, 8, 9, 8, 5,
  ];

  // 7-vertex, 6-triangle 6-sided open conifer cone (for LOD3 needle/scale species = 12 tris total with trunk!)
  const CONE6_VERTS = (() => {
    const verts = [[0, 1.0, 0]];
    const invSin60 = 1.0 / Math.sin(Math.PI / 3);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      verts.push([Math.cos(a), -1.0, Math.sin(a) * invSin60]);
    }
    return verts;
  })();
  const CONE6_IDX = [
    0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 5, 4, 0, 6, 5, 0, 1, 6,
  ];

  // Append a smooth rounded foliage pad/blob using Bent Canopy-Mass Normals (same math as @casmo/tree.js!)
  // Eliminates harsh polygon crease lines so LOD1 & LOD2 transition seamlessly from LOD0!
  function appendSmoothFoliageBlob(
    outPos, outNor, outCol, outIdx,
    templateVerts, templateIdx,
    cx, cy, cz, rx, ry, rz,
    cr, cg, cb,
    canopyBounds, massBlend, shadeAmp, yawRad
  ) {
    const baseVert = outPos.length / 3;
    const invRx = rx > 1e-4 ? 1 / rx : 1;
    const invRy = ry > 1e-4 ? 1 / ry : 1;
    const invRz = rz > 1e-4 ? 1 / rz : 1;
    const cyaw = yawRad ? Math.cos(yawRad) : 1;
    const syaw = yawRad ? Math.sin(yawRad) : 0;

    const ccx = canopyBounds ? canopyBounds.cx : cx;
    const ccy = canopyBounds ? (canopyBounds.cy - canopyBounds.ry * 0.12) : cy;
    const ccz = canopyBounds ? canopyBounds.cz : cz;
    const cSpanY = canopyBounds ? Math.max(0.2, canopyBounds.maxY - canopyBounds.minY) : Math.max(0.2, ry * 2);
    const cMinY = canopyBounds ? canopyBounds.minY : (cy - ry);

    for (let i = 0; i < templateVerts.length; i++) {
      const tv = templateVerts[i];
      // Optional gentle Y-rotation so rounded leaf pads feel organic & non-grid-aligned
      const lx = tv[0] * cyaw - tv[2] * syaw;
      const lz = tv[0] * syaw + tv[2] * cyaw;
      const ly = tv[1];

      const px = cx + lx * rx;
      const py = cy + ly * ry;
      const pz = cz + lz * rz;
      outPos.push(px, py, pz);

      // Local smooth normal
      let lnx = lx * invRx, lny = ly * invRy, lnz = lz * invRz;
      const ll = Math.hypot(lnx, lny, lnz) || 1;
      lnx /= ll; lny /= ll; lnz /= ll;

      // Canopy-mass radial normal (bent normal -> eliminates hard faceted seams!)
      let mnx = px - ccx, mny = (py - ccy) * 1.15, mnz = pz - ccz;
      const ml = Math.hypot(mnx, mny, mnz) || 1;
      mnx /= ml; mny /= ml; mnz /= ml;

      const b = massBlend != null ? massBlend : 0.72;
      let nx = lnx * (1 - b) + mnx * b;
      let ny = lny * (1 - b) + mny * b;
      let nz = lnz * (1 - b) + mnz * b;
      const nl = Math.hypot(nx, ny, nz) || 1;
      outNor.push(nx / nl, ny / nl, nz / nl);

      // Smooth macro-canopy vertical & radial sunlight gradient matching LOD0 painterly palette
      const crownH = Math.max(0, Math.min(1, (py - cMinY) / cSpanY));
      const localUp = ly * 0.5 + 0.5;
      const up01 = crownH * 0.65 + localUp * 0.35;
      const grad = (1.0 - shadeAmp) + up01 * (shadeAmp * 1.55);
      const warmR = 1.0 + up01 * 0.07;
      const warmB = 1.0 - up01 * 0.04;
      outCol.push(
        Math.min(1.8, Math.max(0.0, cr * grad * warmR)),
        Math.min(1.8, Math.max(0.0, cg * grad)),
        Math.min(1.8, Math.max(0.0, cb * grad * warmB))
      );
    }

    for (let i = 0; i < templateIdx.length; i++) {
      outIdx.push(baseVert + templateIdx[i]);
    }
  }

  function makeOpaqueBufferGeometry(posArr, norArr, colArr, idxArr) {
    if (!idxArr || idxArr.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(posArr), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(norArr), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colArr), 3));
    geo.setIndex(idxArr);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }

  // Build 1 single 3-sided tapered trunk prism (6 triangles) fitted to LOD0 wood bounds
  function buildLod3TrunkGeometry(woodGeo) {
    if (!woodGeo || !woodGeo.attributes || !woodGeo.attributes.position) return null;
    woodGeo.computeBoundingBox();
    const bb = woodGeo.boundingBox;
    const posAttr = woodGeo.attributes.position;
    const vCount = posAttr.count;
    if (vCount === 0) return null;

    const minY = bb.min.y, maxY = bb.max.y;
    const h = Math.max(0.5, maxY - minY);
    const cutY = minY + h * 0.22;
    let sumX = 0, sumZ = 0, cnt = 0;
    for (let i = 0; i < vCount; i++) {
      if (posAttr.getY(i) <= cutY) { sumX += posAttr.getX(i); sumZ += posAttr.getZ(i); cnt++; }
    }
    const baseCx = cnt > 0 ? sumX / cnt : (bb.min.x + bb.max.x) * 0.5;
    const baseCz = cnt > 0 ? sumZ / cnt : (bb.min.z + bb.max.z) * 0.5;

    let maxR = 0;
    for (let i = 0; i < vCount; i++) {
      if (posAttr.getY(i) <= cutY) {
        const r = Math.hypot(posAttr.getX(i) - baseCx, posAttr.getZ(i) - baseCz);
        if (r > maxR) maxR = r;
      }
    }
    const rBot = Math.max(h * 0.032, Math.min(h * 0.14, maxR > 0.02 ? maxR * 0.85 : h * 0.055));
    const rTop = rBot * 0.28;
    const topY = minY + h * 0.84;

    const pos = [], nor = [], col = [], idx = [];
    const sides = 3;
    for (let i = 0; i < sides; i++) {
      const a = (i * Math.PI * 2) / sides + Math.PI * 0.25;
      const ca = Math.cos(a), sa = Math.sin(a);
      pos.push(baseCx + ca * rBot, minY, baseCz + sa * rBot);
      nor.push(ca, 0.12, sa);
      col.push(0.78, 0.78, 0.78);
    }
    for (let i = 0; i < sides; i++) {
      const a = (i * Math.PI * 2) / sides + Math.PI * 0.25;
      const ca = Math.cos(a), sa = Math.sin(a);
      pos.push(baseCx + ca * rTop, topY, baseCz + sa * rTop);
      nor.push(ca, 0.25, sa);
      col.push(0.98, 0.98, 0.98);
    }
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      const b0 = i, b1 = next, t0 = sides + i, t1 = sides + next;
      idx.push(b0, t0, b1, b1, t0, t1);
    }
    return makeOpaqueBufferGeometry(pos, nor, col, idx);
  }

  // Build lean 2-section 5-sided smooth tapered trunk + 3 main fork limbs (~38 triangles)
  function buildLod2TrunkGeometry(woodGeo) {
    if (!woodGeo || !woodGeo.attributes || !woodGeo.attributes.position) return null;
    woodGeo.computeBoundingBox();
    const bb = woodGeo.boundingBox;
    const posAttr = woodGeo.attributes.position;
    const vCount = posAttr.count;
    if (vCount === 0) return null;

    const minY = bb.min.y, maxY = bb.max.y;
    const h = Math.max(0.5, maxY - minY);
    const cutY = minY + h * 0.22;
    let sumX = 0, sumZ = 0, cnt = 0;
    for (let i = 0; i < vCount; i++) {
      if (posAttr.getY(i) <= cutY) { sumX += posAttr.getX(i); sumZ += posAttr.getZ(i); cnt++; }
    }
    const cx = cnt > 0 ? sumX / cnt : (bb.min.x + bb.max.x) * 0.5;
    const cz = cnt > 0 ? sumZ / cnt : (bb.min.z + bb.max.z) * 0.5;
    let maxR = 0;
    for (let i = 0; i < vCount; i++) {
      if (posAttr.getY(i) <= cutY) {
        const r = Math.hypot(posAttr.getX(i) - cx, posAttr.getZ(i) - cz);
        if (r > maxR) maxR = r;
      }
    }
    const rBot = Math.max(h * 0.032, Math.min(h * 0.14, maxR > 0.02 ? maxR * 0.85 : h * 0.055));
    const rMid = rBot * 0.62;
    const rTop = rBot * 0.24;
    const midY = minY + h * 0.45;
    const topY = minY + h * 0.86;

    const pos = [], nor = [], col = [], idx = [];
    const sides = 5;
    const rings = [
      { y: minY, r: rBot, c: 0.78 },
      { y: midY, r: rMid, c: 0.89 },
      { y: topY, r: rTop, c: 0.98 },
    ];
    for (let rg = 0; rg < rings.length; rg++) {
      const { y, r, c } = rings[rg];
      for (let i = 0; i < sides; i++) {
        const a = (i * Math.PI * 2) / sides;
        const ca = Math.cos(a), sa = Math.sin(a);
        pos.push(cx + ca * r, y, cz + sa * r);
        nor.push(ca, 0.15, sa);
        col.push(c, c, c);
      }
    }
    for (let rg = 0; rg < rings.length - 1; rg++) {
      const off0 = rg * sides, off1 = (rg + 1) * sides;
      for (let i = 0; i < sides; i++) {
        const next = (i + 1) % sides;
        idx.push(off0 + i, off1 + i, off0 + next, off0 + next, off1 + i, off1 + next);
      }
    }
    const spanX = Math.max(0.2, bb.max.x - bb.min.x);
    const spanZ = Math.max(0.2, bb.max.z - bb.min.z);
    const spread = Math.min(h * 0.28, Math.max(spanX, spanZ) * 0.24);
    for (let f = 0; f < 3; f++) {
      const fa = (f * Math.PI * 2) / 3 + 0.4;
      const fx = Math.cos(fa), fz = Math.sin(fa);
      const bx = cx + fx * rMid * 0.5, by = midY + h * (0.04 + f * 0.04), bz = cz + fz * rMid * 0.5;
      const tx = cx + fx * spread, ty = Math.min(maxY * 0.92, by + h * 0.24), tz = cz + fz * spread;
      const baseV = pos.length / 3;
      const lr = rMid * 0.42;
      for (let k = 0; k < 3; k++) {
        const ka = (k * Math.PI * 2) / 3;
        const ox = Math.cos(ka) * lr, oz = Math.sin(ka) * lr;
        pos.push(bx + ox, by, bz + oz);
        nor.push(Math.cos(ka), 0.2, Math.sin(ka));
        col.push(0.86, 0.86, 0.86);
      }
      pos.push(tx, ty, tz);
      nor.push(fx, 0.7, fz);
      col.push(0.98, 0.98, 0.98);
      const tipV = baseV + 3;
      idx.push(baseV, tipV, baseV + 1, baseV + 1, tipV, baseV + 2, baseV + 2, tipV, baseV);
    }
    return makeOpaqueBufferGeometry(pos, nor, col, idx);
  }

  // Extract voxelized leaf clouds from LOD0 baked leafGeo in O(V) linear time
  function extractLeafVoxelCloud(lod0LeafGeo, gridRes) {
    if (!lod0LeafGeo || !lod0LeafGeo.attributes || !lod0LeafGeo.attributes.position) return null;
    const pos = lod0LeafGeo.attributes.position.array;
    const col = lod0LeafGeo.attributes.color ? lod0LeafGeo.attributes.color.array : null;
    const vCount = pos.length / 3;
    if (vCount === 0) return null;

    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    let sumR = 0, sumG = 0, sumB = 0;

    for (let i = 0; i < vCount; i++) {
      const i3 = i * 3;
      const x = pos[i3], y = pos[i3 + 1], z = pos[i3 + 2];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
      if (col) {
        sumR += col[i3];
        sumG += col[i3 + 1];
        sumB += col[i3 + 2];
      } else {
        sumR += 0.22; sumG += 0.42; sumB += 0.16;
      }
    }

    const spanX = Math.max(0.1, maxX - minX);
    const spanY = Math.max(0.1, maxY - minY);
    const spanZ = Math.max(0.1, maxZ - minZ);
    const maxSpan = Math.max(spanX, spanY, spanZ);
    const cell = maxSpan / (gridRes || 9);
    const invCell = 1.0 / cell;

    const map = new Map();
    for (let i = 0; i < vCount; i++) {
      const i3 = i * 3;
      const x = pos[i3], y = pos[i3 + 1], z = pos[i3 + 2];
      const gx = Math.floor((x - minX) * invCell);
      const gy = Math.floor((y - minY) * invCell);
      const gz = Math.floor((z - minZ) * invCell);
      const key = (gx * 73856093) ^ (gy * 19349663) ^ (gz * 83492791);
      let cellObj = map.get(key);
      if (!cellObj) {
        cellObj = {
          sx: 0, sy: 0, sz: 0,
          minX: x, maxX: x, minY: y, maxY: y, minZ: z, maxZ: z,
          sr: 0, sg: 0, sb: 0, count: 0,
        };
        map.set(key, cellObj);
      }
      cellObj.sx += x; cellObj.sy += y; cellObj.sz += z;
      if (x < cellObj.minX) cellObj.minX = x;
      if (x > cellObj.maxX) cellObj.maxX = x;
      if (y < cellObj.minY) cellObj.minY = y;
      if (y > cellObj.maxY) cellObj.maxY = y;
      if (z < cellObj.minZ) cellObj.minZ = z;
      if (z > cellObj.maxZ) cellObj.maxZ = z;
      if (col) {
        cellObj.sr += col[i3];
        cellObj.sg += col[i3 + 1];
        cellObj.sb += col[i3 + 2];
      } else {
        cellObj.sr += 0.22; cellObj.sg += 0.42; cellObj.sb += 0.16;
      }
      cellObj.count++;
    }

    const voxels = [];
    map.forEach((c) => {
      const inv = 1 / c.count;
      voxels.push({
        cx: c.sx * inv, cy: c.sy * inv, cz: c.sz * inv,
        minX: c.minX, maxX: c.maxX,
        minY: c.minY, maxY: c.maxY,
        minZ: c.minZ, maxZ: c.maxZ,
        r: c.sr * inv, g: c.sg * inv, b: c.sb * inv,
        count: c.count,
      });
    });

    return {
      voxels,
      cell,
      bounds: {
        minX, maxX, minY, maxY, minZ, maxZ,
        cx: (minX + maxX) * 0.5,
        cy: (minY + maxY) * 0.5,
        cz: (minZ + maxZ) * 0.5,
        rx: spanX * 0.5,
        ry: spanY * 0.5,
        rz: spanZ * 0.5,
        r: sumR / vCount,
        g: sumG / vCount,
        b: sumB / vCount,
      },
    };
  }

  // Deterministic farthest-point K-Means on voxel cloud -> preserves outer silhouette extremities
  function clusterVoxelsKMeans(voxels, targetK, iterations) {
    const n = voxels.length;
    if (n === 0) return [];
    const K = Math.min(n, Math.max(1, targetK));
    if (K === n) {
      return voxels.map((v) => ({
        cx: (v.minX + v.maxX) * 0.5,
        cy: (v.minY + v.maxY) * 0.5,
        cz: (v.minZ + v.maxZ) * 0.5,
        minX: v.minX, maxX: v.maxX,
        minY: v.minY, maxY: v.maxY,
        minZ: v.minZ, maxZ: v.maxZ,
        r: v.r, g: v.g, b: v.b,
        count: v.count,
      }));
    }

    let firstIdx = 0;
    for (let i = 1; i < n; i++) {
      if (voxels[i].cy > voxels[firstIdx].cy) firstIdx = i;
    }
    const centers = [[voxels[firstIdx].cx, voxels[firstIdx].cy, voxels[firstIdx].cz]];
    const minDistSq = new Float32Array(n);
    minDistSq.fill(Infinity);

    for (let k = 1; k < K; k++) {
      const last = centers[k - 1];
      let bestIdx = 0, bestD = -1;
      for (let i = 0; i < n; i++) {
        const dx = voxels[i].cx - last[0];
        const dy = voxels[i].cy - last[1];
        const dz = voxels[i].cz - last[2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < minDistSq[i]) minDistSq[i] = d2;
        if (minDistSq[i] > bestD) {
          bestD = minDistSq[i];
          bestIdx = i;
        }
      }
      centers.push([voxels[bestIdx].cx, voxels[bestIdx].cy, voxels[bestIdx].cz]);
    }

    const assign = new Int32Array(n);
    const iters = iterations || 3;
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < n; i++) {
        const vx = voxels[i].cx, vy = voxels[i].cy, vz = voxels[i].cz;
        let bestK = 0, bestD = Infinity;
        for (let k = 0; k < K; k++) {
          const dx = vx - centers[k][0];
          const dy = vy - centers[k][1];
          const dz = vz - centers[k][2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < bestD) { bestD = d2; bestK = k; }
        }
        assign[i] = bestK;
      }
      for (let k = 0; k < K; k++) {
        let sx = 0, sy = 0, sz = 0, w = 0;
        for (let i = 0; i < n; i++) {
          if (assign[i] === k) {
            const c = voxels[i].count;
            sx += voxels[i].cx * c;
            sy += voxels[i].cy * c;
            sz += voxels[i].cz * c;
            w += c;
          }
        }
        if (w > 0) {
          centers[k][0] = sx / w;
          centers[k][1] = sy / w;
          centers[k][2] = sz / w;
        }
      }
    }

    const groups = [];
    for (let k = 0; k < K; k++) {
      groups.push({
        minX: Infinity, maxX: -Infinity,
        minY: Infinity, maxY: -Infinity,
        minZ: Infinity, maxZ: -Infinity,
        sr: 0, sg: 0, sb: 0, count: 0,
      });
    }
    for (let i = 0; i < n; i++) {
      const g = groups[assign[i]];
      const v = voxels[i];
      if (v.minX < g.minX) g.minX = v.minX;
      if (v.maxX > g.maxX) g.maxX = v.maxX;
      if (v.minY < g.minY) g.minY = v.minY;
      if (v.maxY > g.maxY) g.maxY = v.maxY;
      if (v.minZ < g.minZ) g.minZ = v.minZ;
      if (v.maxZ > g.maxZ) g.maxZ = v.maxZ;
      g.sr += v.r * v.count;
      g.sg += v.g * v.count;
      g.sb += v.b * v.count;
      g.count += v.count;
    }

    return groups.filter((g) => g.count > 0).map((g) => ({
      cx: (g.minX + g.maxX) * 0.5,
      cy: (g.minY + g.maxY) * 0.5,
      cz: (g.minZ + g.maxZ) * 0.5,
      minX: g.minX, maxX: g.maxX,
      minY: g.minY, maxY: g.maxY,
      minZ: g.minZ, maxZ: g.maxZ,
      r: g.sr / g.count,
      g: g.sg / g.count,
      b: g.sb / g.count,
      count: g.count,
    }));
  }

  // V4.0 Painterly LOD1 Leaves: True 1:1 Zero-Leaf-Loss Un-textured Single-Piece Leaf Plates!
  // Keeps 100% of every LOD0 leaf card (0% leaves deleted, 0% K-Means blob merging!),
  // strips uSprayMap texture & alpha-test cutout jaggedness, replaces each 2-tri quad with 1 opaque smooth-shaded leaf triangle
  // while preserving exact LOD0 positions, orientations, seasonal colors, aMass bent normals, and aPaint shading!
  function buildPainterlyLod1LeafGeometry(lod0LeafGeo) {
    if (!lod0LeafGeo || !lod0LeafGeo.attributes || !lod0LeafGeo.attributes.position || !lod0LeafGeo.index) return null;
    const posArr = lod0LeafGeo.attributes.position.array;
    const norArr = lod0LeafGeo.attributes.normal ? lod0LeafGeo.attributes.normal.array : null;
    const colArr = lod0LeafGeo.attributes.color ? lod0LeafGeo.attributes.color.array : null;
    const massArr = lod0LeafGeo.attributes.aMass ? lod0LeafGeo.attributes.aMass.array : null;
    const paintArr = lod0LeafGeo.attributes.aPaint ? lod0LeafGeo.attributes.aPaint.array : null;
    const origArr = lod0LeafGeo.attributes.aOrigin ? lod0LeafGeo.attributes.aOrigin.array : null;
    const idxArr = lod0LeafGeo.index.array;

    const quadCount = Math.floor(idxArr.length / 6);
    if (quadCount === 0) return null;

    const outVerts = quadCount * 3;
    const outPos = new Float32Array(outVerts * 3);
    const outNor = new Float32Array(outVerts * 3);
    const outCol = colArr ? new Float32Array(outVerts * 3) : null;
    const outMass = massArr ? new Float32Array(outVerts * 3) : null;
    const outPaint = paintArr ? new Float32Array(outVerts * 4) : null;
    const outOrig = origArr ? new Float32Array(outVerts * 3) : null;
    const outIdx = (outVerts > 65535) ? new Uint32Array(outVerts) : new Uint16Array(outVerts);

    for (let q = 0; q < quadCount; q++) {
      const iBase = q * 6;
      const a = idxArr[iBase];
      const b = idxArr[iBase + 1];
      const c = idxArr[iBase + 2];
      const d = idxArr[iBase + 5];

      const a3 = a * 3, b3 = b * 3, c3 = c * 3, d3 = d * 3;
      const p0x = posArr[a3], p0y = posArr[a3 + 1], p0z = posArr[a3 + 2];
      const p1x = posArr[b3], p1y = posArr[b3 + 1], p1z = posArr[b3 + 2];
      const p2x = posArr[c3], p2y = posArr[c3 + 1], p2z = posArr[c3 + 2];
      const p3x = posArr[d3], p3y = posArr[d3 + 1], p3z = posArr[d3 + 2];

      // Quad center & local tangent half-axes (exact same plane, position, rotation & scale as LOD0 card)
      const cx = (p0x + p1x + p2x + p3x) * 0.25;
      const cy = (p0y + p1y + p2y + p3y) * 0.25;
      const cz = (p0z + p1z + p2z + p3z) * 0.25;

      const ux = ((p1x - p0x) + (p2x - p3x)) * 0.25;
      const uy = ((p1y - p0y) + (p2y - p3y)) * 0.25;
      const uz = ((p1z - p0z) + (p2z - p3z)) * 0.25;

      const vx = ((p3x - p0x) + (p2x - p1x)) * 0.25;
      const vy = ((p3y - p0y) + (p2y - p1y)) * 0.25;
      const vz = ((p3z - p0z) + (p2z - p1z)) * 0.25;

      // Single opaque whole-leaf triangle matched to spray silhouette extent (zero jagged cutout, 50% fewer tris)
      const vBase = q * 3;
      const o0 = vBase * 3;
      const o1 = (vBase + 1) * 3;
      const o2 = (vBase + 2) * 3;

      outPos[o0]     = cx + vx * 1.15;
      outPos[o0 + 1] = cy + vy * 1.15;
      outPos[o0 + 2] = cz + vz * 1.15;

      outPos[o1]     = cx - ux * 1.08 - vx * 0.78;
      outPos[o1 + 1] = cy - uy * 1.08 - vy * 0.78;
      outPos[o1 + 2] = cz - uz * 1.08 - vz * 0.78;

      outPos[o2]     = cx + ux * 1.08 - vx * 0.78;
      outPos[o2 + 1] = cy + uy * 1.08 - vy * 0.78;
      outPos[o2 + 2] = cz + uz * 1.08 - vz * 0.78;

      // Preserve exact card normal
      let nx = 0, ny = 1, nz = 0;
      if (norArr) {
        nx = (norArr[a3] + norArr[b3] + norArr[c3] + norArr[d3]) * 0.25;
        ny = (norArr[a3 + 1] + norArr[b3 + 1] + norArr[c3 + 1] + norArr[d3 + 1]) * 0.25;
        nz = (norArr[a3 + 2] + norArr[b3 + 2] + norArr[c3 + 2] + norArr[d3 + 2]) * 0.25;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
      }
      outNor[o0] = nx; outNor[o0 + 1] = ny; outNor[o0 + 2] = nz;
      outNor[o1] = nx; outNor[o1 + 1] = ny; outNor[o1 + 2] = nz;
      outNor[o2] = nx; outNor[o2 + 1] = ny; outNor[o2 + 2] = nz;

      if (outCol) {
        const cr = (colArr[a3] + colArr[b3] + colArr[c3] + colArr[d3]) * 0.25;
        const cg = (colArr[a3 + 1] + colArr[b3 + 1] + colArr[c3 + 1] + colArr[d3 + 1]) * 0.25;
        const cb = (colArr[a3 + 2] + colArr[b3 + 2] + colArr[c3 + 2] + colArr[d3 + 2]) * 0.25;
        outCol[o0] = cr; outCol[o0 + 1] = cg; outCol[o0 + 2] = cb;
        outCol[o1] = cr; outCol[o1 + 1] = cg; outCol[o1 + 2] = cb;
        outCol[o2] = cr; outCol[o2 + 1] = cg; outCol[o2 + 2] = cb;
      }

      if (outMass) {
        let mx = (massArr[a3] + massArr[b3] + massArr[c3] + massArr[d3]) * 0.25;
        let my = (massArr[a3 + 1] + massArr[b3 + 1] + massArr[c3 + 1] + massArr[d3 + 1]) * 0.25;
        let mz = (massArr[a3 + 2] + massArr[b3 + 2] + massArr[c3 + 2] + massArr[d3 + 2]) * 0.25;
        const ml = Math.hypot(mx, my, mz) || 1;
        mx /= ml; my /= ml; mz /= ml;
        outMass[o0] = mx; outMass[o0 + 1] = my; outMass[o0 + 2] = mz;
        outMass[o1] = mx; outMass[o1 + 1] = my; outMass[o1 + 2] = mz;
        outMass[o2] = mx; outMass[o2 + 1] = my; outMass[o2 + 2] = mz;
      }

      if (outPaint) {
        const a4 = a * 4, b4 = b * 4, c4 = c * 4, d4 = d * 4;
        const px0 = (paintArr[a4] + paintArr[b4] + paintArr[c4] + paintArr[d4]) * 0.25;
        const px1 = (paintArr[a4 + 1] + paintArr[b4 + 1] + paintArr[c4 + 1] + paintArr[d4 + 1]) * 0.25;
        const px2 = (paintArr[a4 + 2] + paintArr[b4 + 2] + paintArr[c4 + 2] + paintArr[d4 + 2]) * 0.25;
        const px3 = (paintArr[a4 + 3] + paintArr[b4 + 3] + paintArr[c4 + 3] + paintArr[d4 + 3]) * 0.25;
        for (let k = 0; k < 3; k++) {
          const pOff = (vBase + k) * 4;
          outPaint[pOff] = px0;
          outPaint[pOff + 1] = px1;
          outPaint[pOff + 2] = px2;
          outPaint[pOff + 3] = px3;
        }
      }

      if (outOrig) {
        const ox = (origArr[a3] + origArr[b3] + origArr[c3] + origArr[d3]) * 0.25;
        const oy = (origArr[a3 + 1] + origArr[b3 + 1] + origArr[c3 + 1] + origArr[d3 + 1]) * 0.25;
        const oz = (origArr[a3 + 2] + origArr[b3 + 2] + origArr[c3 + 2] + origArr[d3 + 2]) * 0.25;
        outOrig[o0] = ox; outOrig[o0 + 1] = oy; outOrig[o0 + 2] = oz;
        outOrig[o1] = ox; outOrig[o1 + 1] = oy; outOrig[o1 + 2] = oz;
        outOrig[o2] = ox; outOrig[o2 + 1] = oy; outOrig[o2 + 2] = oz;
      }

      outIdx[vBase] = vBase;
      outIdx[vBase + 1] = vBase + 1;
      outIdx[vBase + 2] = vBase + 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(outNor, 3));
    if (outCol) geo.setAttribute('color', new THREE.BufferAttribute(outCol, 3));
    if (outMass) geo.setAttribute('aMass', new THREE.BufferAttribute(outMass, 3));
    if (outPaint) geo.setAttribute('aPaint', new THREE.BufferAttribute(outPaint, 4));
    if (outOrig) geo.setAttribute('aOrigin', new THREE.BufferAttribute(outOrig, 3));
    geo.setIndex(new THREE.BufferAttribute(outIdx, 1));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    geo.userData.leafCardCount = quadCount;
    return geo;
  }

  // V4.2 Painterly LOD2 Leaves: Pure Opaque Square/Blocky Flat Leaf Plates!
  // Merges tightly overlapping interior/neighboring leaf cards into slightly larger flat square plates (~1.5x),
  // preserving outer leafy texture & painterly bent-normal gradient while cutting triangles ~75% vs LOD1!
  function buildPainterlyLod2LeafGeometry(lod0LeafGeo) {
    if (!lod0LeafGeo || !lod0LeafGeo.attributes || !lod0LeafGeo.attributes.position || !lod0LeafGeo.index) return null;
    const posArr = lod0LeafGeo.attributes.position.array;
    const norArr = lod0LeafGeo.attributes.normal ? lod0LeafGeo.attributes.normal.array : null;
    const colArr = lod0LeafGeo.attributes.color ? lod0LeafGeo.attributes.color.array : null;
    const massArr = lod0LeafGeo.attributes.aMass ? lod0LeafGeo.attributes.aMass.array : null;
    const paintArr = lod0LeafGeo.attributes.aPaint ? lod0LeafGeo.attributes.aPaint.array : null;
    const origArr = lod0LeafGeo.attributes.aOrigin ? lod0LeafGeo.attributes.aOrigin.array : null;
    const idxArr = lod0LeafGeo.index.array;
    const quadCount = Math.floor(idxArr.length / 6);
    if (quadCount === 0) return null;

    lod0LeafGeo.computeBoundingBox();
    const bb = lod0LeafGeo.boundingBox;
    const maxSpan = Math.max(0.2, bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z);
    // Fine spatial grid (~15 divisions across canopy) keeps ~650-850 distinct outer square leaf plates (~1,400-1,700 tris)
    const cell = maxSpan / 20.0;
    const invCell = 1.0 / cell;
    const cellMap = new Map();

    for (let q = 0; q < quadCount; q++) {
      const iBase = q * 6;
      const a = idxArr[iBase], b = idxArr[iBase + 1], c = idxArr[iBase + 2], d = idxArr[iBase + 5];
      const a3 = a * 3, b3 = b * 3, c3 = c * 3, d3 = d * 3;
      const p0x = posArr[a3], p0y = posArr[a3 + 1], p0z = posArr[a3 + 2];
      const p1x = posArr[b3], p1y = posArr[b3 + 1], p1z = posArr[b3 + 2];
      const p2x = posArr[c3], p2y = posArr[c3 + 1], p2z = posArr[c3 + 2];
      const p3x = posArr[d3], p3y = posArr[d3 + 1], p3z = posArr[d3 + 2];

      const cx = (p0x + p1x + p2x + p3x) * 0.25;
      const cy = (p0y + p1y + p2y + p3y) * 0.25;
      const cz = (p0z + p1z + p2z + p3z) * 0.25;

      const gx = Math.floor((cx - bb.min.x) * invCell);
      const gy = Math.floor((cy - bb.min.y) * invCell);
      const gz = Math.floor((cz - bb.min.z) * invCell);
      const key = (gx * 73856093) ^ (gy * 19349663) ^ (gz * 83492791);

      const ux = ((p1x - p0x) + (p2x - p3x)) * 0.25;
      const uy = ((p1y - p0y) + (p2y - p3y)) * 0.25;
      const uz = ((p1z - p0z) + (p2z - p3z)) * 0.25;
      const vx = ((p3x - p0x) + (p2x - p1x)) * 0.25;
      const vy = ((p3y - p0y) + (p2y - p1y)) * 0.25;
      const vz = ((p3z - p0z) + (p2z - p1z)) * 0.25;

      let rec = cellMap.get(key);
      if (!rec) {
        rec = {
          sx: 0, sy: 0, sz: 0,
          ux, uy, uz, vx, vy, vz,
          nx: 0, ny: 0, nz: 0,
          cr: 0, cg: 0, cb: 0,
          mx: 0, my: 0, mz: 0,
          px0: 0, px1: 0, px2: 0, px3: 0,
          ox: 0, oy: 0, oz: 0,
          cnt: 0,
        };
        cellMap.set(key, rec);
      }
      rec.sx += cx; rec.sy += cy; rec.sz += cz;
      if (norArr) {
        rec.nx += (norArr[a3] + norArr[b3] + norArr[c3] + norArr[d3]) * 0.25;
        rec.ny += (norArr[a3 + 1] + norArr[b3 + 1] + norArr[c3 + 1] + norArr[d3 + 1]) * 0.25;
        rec.nz += (norArr[a3 + 2] + norArr[b3 + 2] + norArr[c3 + 2] + norArr[d3 + 2]) * 0.25;
      }
      if (colArr) {
        rec.cr += (colArr[a3] + colArr[b3] + colArr[c3] + colArr[d3]) * 0.25;
        rec.cg += (colArr[a3 + 1] + colArr[b3 + 1] + colArr[c3 + 1] + colArr[d3 + 1]) * 0.25;
        rec.cb += (colArr[a3 + 2] + colArr[b3 + 2] + colArr[c3 + 2] + colArr[d3 + 2]) * 0.25;
      }
      if (massArr) {
        rec.mx += (massArr[a3] + massArr[b3] + massArr[c3] + massArr[d3]) * 0.25;
        rec.my += (massArr[a3 + 1] + massArr[b3 + 1] + massArr[c3 + 1] + massArr[d3 + 1]) * 0.25;
        rec.mz += (massArr[a3 + 2] + massArr[b3 + 2] + massArr[c3 + 2] + massArr[d3 + 2]) * 0.25;
      }
      if (paintArr) {
        const a4 = a * 4, b4 = b * 4, c4 = c * 4, d4 = d * 4;
        rec.px0 += (paintArr[a4] + paintArr[b4] + paintArr[c4] + paintArr[d4]) * 0.25;
        rec.px1 += (paintArr[a4 + 1] + paintArr[b4 + 1] + paintArr[c4 + 1] + paintArr[d4 + 1]) * 0.25;
        rec.px2 += (paintArr[a4 + 2] + paintArr[b4 + 2] + paintArr[c4 + 2] + paintArr[d4 + 2]) * 0.25;
        rec.px3 += (paintArr[a4 + 3] + paintArr[b4 + 3] + paintArr[c4 + 3] + paintArr[d4 + 3]) * 0.25;
      }
      if (origArr) {
        rec.ox += (origArr[a3] + origArr[b3] + origArr[c3] + origArr[d3]) * 0.25;
        rec.oy += (origArr[a3 + 1] + origArr[b3 + 1] + origArr[c3 + 1] + origArr[d3 + 1]) * 0.25;
        rec.oz += (origArr[a3 + 2] + origArr[b3 + 2] + origArr[c3 + 2] + origArr[d3 + 2]) * 0.25;
      }
      rec.cnt++;
    }

    const cells = Array.from(cellMap.values());
    const nCells = cells.length;
    if (nCells === 0) return null;

    // Emit 1 opaque flat square plate (4 verts, 2 tris) per merged leaf cell
    const outVerts = nCells * 4;
    const outPos = new Float32Array(outVerts * 3);
    const outNor = new Float32Array(outVerts * 3);
    const outCol = colArr ? new Float32Array(outVerts * 3) : null;
    const outMass = massArr ? new Float32Array(outVerts * 3) : null;
    const outPaint = paintArr ? new Float32Array(outVerts * 4) : null;
    const outOrig = origArr ? new Float32Array(outVerts * 3) : null;
    const outIdx = (outVerts > 65535) ? new Uint32Array(nCells * 6) : new Uint16Array(nCells * 6);

    for (let i = 0; i < nCells; i++) {
      const r = cells[i];
      const inv = 1.0 / r.cnt;
      const cx = r.sx * inv, cy = r.sy * inv, cz = r.sz * inv;
      // Scale up merged square leaf slightly (1.28x ~ 1.62x depending on merged density) to keep full outer silhouette!
      const sc = Math.min(1.62, 1.16 + Math.sqrt(r.cnt) * 0.14);
      const ux = r.ux * sc, uy = r.uy * sc, uz = r.uz * sc;
      const vx = r.vx * sc, vy = r.vy * sc, vz = r.vz * sc;

      const vb = i * 4;
      const corners = [
        [cx - ux - vx, cy - uy - vy, cz - uz - vz],
        [cx + ux - vx, cy + uy - vy, cz + uz - vz],
        [cx + ux + vx, cy + uy + vy, cz + uz + vz],
        [cx - ux + vx, cy - uy + vy, cz - uz + vz],
      ];

      let nx = r.nx * inv, ny = r.ny * inv, nz = r.nz * inv;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;

      let mx = r.mx * inv, my = r.my * inv, mz = r.mz * inv;
      const ml = Math.hypot(mx, my, mz) || 1;
      mx /= ml; my /= ml; mz /= ml;

      const cr = r.cr * inv, cg = r.cg * inv, cb = r.cb * inv;
      const p0 = r.px0 * inv, p1 = r.px1 * inv, p2 = r.px2 * inv, p3 = r.px3 * inv;
      const ox = r.ox * inv, oy = r.oy * inv, oz = r.oz * inv;

      for (let k = 0; k < 4; k++) {
        const o3 = (vb + k) * 3;
        outPos[o3] = corners[k][0]; outPos[o3 + 1] = corners[k][1]; outPos[o3 + 2] = corners[k][2];
        outNor[o3] = nx; outNor[o3 + 1] = ny; outNor[o3 + 2] = nz;
        if (outCol) { outCol[o3] = cr; outCol[o3 + 1] = cg; outCol[o3 + 2] = cb; }
        if (outMass) { outMass[o3] = mx; outMass[o3 + 1] = my; outMass[o3 + 2] = mz; }
        if (outOrig) { outOrig[o3] = ox; outOrig[o3 + 1] = oy; outOrig[o3 + 2] = oz; }
        if (outPaint) {
          const o4 = (vb + k) * 4;
          outPaint[o4] = p0; outPaint[o4 + 1] = p1; outPaint[o4 + 2] = p2; outPaint[o4 + 3] = p3;
        }
      }
      const ib = i * 6;
      outIdx[ib] = vb; outIdx[ib + 1] = vb + 1; outIdx[ib + 2] = vb + 2;
      outIdx[ib + 3] = vb; outIdx[ib + 4] = vb + 2; outIdx[ib + 5] = vb + 3;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(outNor, 3));
    if (outCol) geo.setAttribute('color', new THREE.BufferAttribute(outCol, 3));
    if (outMass) geo.setAttribute('aMass', new THREE.BufferAttribute(outMass, 3));
    if (outPaint) geo.setAttribute('aPaint', new THREE.BufferAttribute(outPaint, 4));
    if (outOrig) geo.setAttribute('aOrigin', new THREE.BufferAttribute(outOrig, 3));
    geo.setIndex(new THREE.BufferAttribute(outIdx, 1));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    geo.userData.leafCardCount = nCells;
    return geo;
  }

  // V4.2 LOD3 Leaves: Small-Group Soft Foliage Clusters (28-38 bent-normal cushions, ~350-460 tris!)
  // Smooth bridge between blocky flat leaves (LOD2) and 3-5 macro canopy domes (LOD4)!
  function buildLod3ClusterLeafGeometry(lod0LeafGeo) {
    const cloud = extractLeafVoxelCloud(lod0LeafGeo, 8);
    if (!cloud || cloud.voxels.length === 0) return null;
    const K = Math.min(36, Math.max(16, Math.round(cloud.voxels.length * 0.42)));
    const clusters = clusterVoxelsKMeans(cloud.voxels, K, 3);

    const pos = [], nor = [], col = [], idx = [];
    const b = cloud.bounds;
    const minRad = Math.max(0.08, cloud.cell * 0.46);
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      let rx = Math.max(minRad, (c.maxX - c.minX) * 0.56);
      let ry = Math.max(minRad * 0.85, (c.maxY - c.minY) * 0.54);
      let rz = Math.max(minRad, (c.maxZ - c.minZ) * 0.56);
      const x0 = Math.max(b.minX, c.cx - rx), x1 = Math.min(b.maxX, c.cx + rx);
      const y0 = Math.max(b.minY, c.cy - ry), y1 = Math.min(b.maxY, c.cy + ry);
      const z0 = Math.max(b.minZ, c.cz - rz), z1 = Math.min(b.maxZ, c.cz + rz);
      const fx = (x0 + x1) * 0.5, fy = (y0 + y1) * 0.5, fz = (z0 + z1) * 0.5;
      rx = Math.max(0.06, (x1 - x0) * 0.5);
      ry = Math.max(0.06, (y1 - y0) * 0.5);
      rz = Math.max(0.06, (z1 - z0) * 0.5);
      const yaw = ((i * 2.39996) % (Math.PI * 2));
      appendSmoothFoliageBlob(
        pos, nor, col, idx,
        LEAF_PAD_VERTS, LEAF_PAD_IDX,
        fx, fy, fz, rx, ry, rz,
        c.r, c.g, c.b,
        b, 0.78, 0.22, yaw
      );
    }
    return makeOpaqueBufferGeometry(pos, nor, col, idx);
  }

  // V3.9 LOD1 Leaves: Smooth un-faceted rounded whole-leaf pads with Bent Canopy-Mass Normals!
  // Replaces jagged alpha-cutout multi-cards with soft rounded whole-leaf pads (NO diamond blocks, NO alpha overdraw!)
  function buildLod1LeafGeometry(lod0LeafGeo) {
    const cloud = extractLeafVoxelCloud(lod0LeafGeo, 10);
    if (!cloud || cloud.voxels.length === 0) return null;
    const K = Math.min(72, Math.max(24, Math.round(cloud.voxels.length * 0.62)));
    const clusters = clusterVoxelsKMeans(cloud.voxels, K, 2);

    const pos = [], nor = [], col = [], idx = [];
    const b = cloud.bounds;
    const minRad = Math.max(0.06, cloud.cell * 0.42);
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      let rx = Math.max(minRad, (c.maxX - c.minX) * 0.54);
      let ry = Math.max(minRad * 0.85, (c.maxY - c.minY) * 0.52);
      let rz = Math.max(minRad, (c.maxZ - c.minZ) * 0.54);
      const x0 = Math.max(b.minX, c.cx - rx), x1 = Math.min(b.maxX, c.cx + rx);
      const y0 = Math.max(b.minY, c.cy - ry), y1 = Math.min(b.maxY, c.cy + ry);
      const z0 = Math.max(b.minZ, c.cz - rz), z1 = Math.min(b.maxZ, c.cz + rz);
      const fx = (x0 + x1) * 0.5, fy = (y0 + y1) * 0.5, fz = (z0 + z1) * 0.5;
      rx = Math.max(0.05, (x1 - x0) * 0.5);
      ry = Math.max(0.05, (y1 - y0) * 0.5);
      rz = Math.max(0.05, (z1 - z0) * 0.5);
      const yaw = ((i * 2.39996) % (Math.PI * 2));
      // 76% bent canopy-mass normal eliminates hard polygon edges -> soft painterly whole-leaf feel!
      appendSmoothFoliageBlob(
        pos, nor, col, idx,
        LEAF_PAD_VERTS, LEAF_PAD_IDX,
        fx, fy, fz, rx, ry, rz,
        c.r, c.g, c.b,
        b, 0.76, 0.22, yaw
      );
    }
    return makeOpaqueBufferGeometry(pos, nor, col, idx);
  }

  // V3.9 LOD2 Leaves: 3–5 smooth bent-normal macro canopy domes (pure opaque, ~48–80 tris)
  function buildLod2LeafGeometry(lod0LeafGeo) {
    const cloud = extractLeafVoxelCloud(lod0LeafGeo, 7);
    if (!cloud || cloud.voxels.length === 0) return null;
    const b = cloud.bounds;
    const aspect = Math.max(b.rx, b.rz) / Math.max(0.2, b.ry);
    const K = aspect > 1.35 ? 5 : (aspect < 0.65 ? 3 : 4);
    const clusters = clusterVoxelsKMeans(cloud.voxels, K, 4);

    const pos = [], nor = [], col = [], idx = [];
    const minRad = Math.max(0.12, Math.min(b.rx, b.ry, b.rz) * 0.22);
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      let rx = Math.max(minRad, (c.maxX - c.minX) * 0.50);
      let ry = Math.max(minRad, (c.maxY - c.minY) * 0.50);
      let rz = Math.max(minRad, (c.maxZ - c.minZ) * 0.50);
      const x0 = Math.max(b.minX, c.cx - rx), x1 = Math.min(b.maxX, c.cx + rx);
      const y0 = Math.max(b.minY, c.cy - ry), y1 = Math.min(b.maxY, c.cy + ry);
      const z0 = Math.max(b.minZ, c.cz - rz), z1 = Math.min(b.maxZ, c.cz + rz);
      const fx = (x0 + x1) * 0.5, fy = (y0 + y1) * 0.5, fz = (z0 + z1) * 0.5;
      rx = Math.max(0.08, (x1 - x0) * 0.5);
      ry = Math.max(0.08, (y1 - y0) * 0.5);
      rz = Math.max(0.08, (z1 - z0) * 0.5);
      appendSmoothFoliageBlob(
        pos, nor, col, idx,
        BLOB16_VERTS, BLOB16_IDX,
        fx, fy, fz, rx, ry, rz,
        c.r, c.g, c.b,
        b, 0.72, 0.24, 0
      );
    }
    return makeOpaqueBufferGeometry(pos, nor, col, idx);
  }

  // V3.9 LOD3 Leaves: Ultra-lean 6–8 tri smooth-normal canopy proxy (total LOD3 = 12–14 tris/tree!)
  function buildLod3LeafGeometry(lod0LeafGeo, def, rawLeafVertCount) {
    if (!lod0LeafGeo || !lod0LeafGeo.attributes || !lod0LeafGeo.attributes.position) return null;
    if (rawLeafVertCount && lod0LeafGeo.attributes.position.count < rawLeafVertCount * 0.15) {
      return null;
    }
    const cloud = extractLeafVoxelCloud(lod0LeafGeo, 4);
    if (!cloud || cloud.voxels.length === 0) return null;
    const b = cloud.bounds;

    const leafType = def && def.leaves ? def.leaves.type : 'broad';
    const isConifer = (leafType === 'needle' || leafType === 'scale') && (b.ry >= Math.max(b.rx, b.rz) * 0.95);

    const pos = [], nor = [], col = [], idx = [];
    if (isConifer) {
      appendSmoothFoliageBlob(
        pos, nor, col, idx,
        CONE6_VERTS, CONE6_IDX,
        b.cx, b.cy, b.cz, b.rx, b.ry, b.rz,
        b.r, b.g, b.b,
        b, 0.68, 0.26, 0
      );
    } else {
      appendSmoothFoliageBlob(
        pos, nor, col, idx,
        BROAD8_VERTS, BROAD8_IDX,
        b.cx, b.cy, b.cz, b.rx, b.ry, b.rz,
        b.r, b.g, b.b,
        b, 0.70, 0.26, 0
      );
    }
    return makeOpaqueBufferGeometry(pos, nor, col, idx);
  }

  // ============================================================================
  // Core @casmo/tree.js Wood / Leaf / Fruit Baking
  // ============================================================================
  function generateSimplifiedWood(fullDef, seed) {
    const trunk = fullDef.trunk || {};
    const branches = fullDef.branches || [];
    // Smooth "磨皮" trunk (sides: 6, sections: 4) + primary branches (sides: 4, sections: 2)
    const b1 = branches.slice(0, 1).map((b) => ({
      ...b,
      sides: 4,
      sections: 2,
      count: Math.max(3, Math.min(b.count || 5, 7)),
    }));
    const def1 = Core.extendDefinition(fullDef, {
      trunk: {
        ...trunk,
        sides: 6,
        sections: Math.max(3, Math.min(trunk.sections || 5, 4)),
      },
      branches: b1,
      leaves: { ...fullDef.leaves, count: 0 },
    });
    return Core.generateTree(def1, seed).wood;
  }

  function buildCompactedGeometry(part, positions, colors, keepVert, extraAttrs) {
    const srcIdx = part.indices;
    if (!srcIdx || srcIdx.length === 0) return null;

    const vCount = positions.length / 3;
    const remap = new Int32Array(vCount);
    remap.fill(-1);
    const newIdx = [];
    let outVerts = 0;

    for (let i = 0; i < srcIdx.length; i += 3) {
      const a = srcIdx[i], b = srcIdx[i + 1], c = srcIdx[i + 2];
      if (keepVert && (!keepVert[a] || !keepVert[b] || !keepVert[c])) continue;
      if (remap[a] === -1) remap[a] = outVerts++;
      if (remap[b] === -1) remap[b] = outVerts++;
      if (remap[c] === -1) remap[c] = outVerts++;
      newIdx.push(remap[a], remap[b], remap[c]);
    }

    if (newIdx.length === 0 || outVerts === 0) return null;

    const outPos = new Float32Array(outVerts * 3);
    const outNor = new Float32Array(outVerts * 3);
    const outUv = part.uvs ? new Float32Array(outVerts * 2) : null;
    const outCol = colors ? new Float32Array(outVerts * 3) : null;

    const outExtras = {};
    if (extraAttrs && part.attributes) {
      for (const name of extraAttrs) {
        const attr = part.attributes[name];
        if (attr && attr.array) {
          outExtras[name] = {
            itemSize: attr.itemSize,
            src: attr.array,
            dst: new Float32Array(outVerts * attr.itemSize),
          };
        }
      }
    }

    const srcNor = part.normals;
    const srcUv = part.uvs;

    for (let v = 0; v < vCount; v++) {
      const nv = remap[v];
      if (nv === -1) continue;
      const v3 = v * 3, nv3 = nv * 3;
      outPos[nv3] = positions[v3];
      outPos[nv3 + 1] = positions[v3 + 1];
      outPos[nv3 + 2] = positions[v3 + 2];

      outNor[nv3] = srcNor[v3];
      outNor[nv3 + 1] = srcNor[v3 + 1];
      outNor[nv3 + 2] = srcNor[v3 + 2];

      if (outUv) {
        outUv[nv * 2] = srcUv[v * 2];
        outUv[nv * 2 + 1] = srcUv[v * 2 + 1];
      }
      if (outCol) {
        outCol[nv3] = colors[v3];
        outCol[nv3 + 1] = colors[v3 + 1];
        outCol[nv3 + 2] = colors[v3 + 2];
      }
      for (const name in outExtras) {
        const ex = outExtras[name];
        const s = ex.itemSize;
        for (let k = 0; k < s; k++) {
          ex.dst[nv * s + k] = ex.src[v * s + k];
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(outNor, 3));
    if (outUv) geo.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
    if (outCol) geo.setAttribute('color', new THREE.BufferAttribute(outCol, 3));
    for (const name in outExtras) {
      const ex = outExtras[name];
      geo.setAttribute(name, new THREE.BufferAttribute(ex.dst, ex.itemSize));
    }
    geo.setIndex(newIdx);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }

  function bakeWoodGeometry(def, wood, scale) {
    if (!wood || !wood.positions || wood.positions.length === 0) return null;
    const vCount = wood.positions.length / 3;
    const pos = new Float32Array(wood.positions.length);
    for (let i = 0; i < pos.length; i++) pos[i] = wood.positions[i] * scale;

    const aAlong = wood.attributes && wood.attributes.aAlong ? wood.attributes.aAlong.array : null;
    const colors = new Float32Array(vCount * 3);
    for (let v = 0; v < vCount; v++) {
      const along = aAlong ? aAlong[v] : 0.5;
      const shade = 0.80 + 0.20 * along;
      colors[v * 3] = shade;
      colors[v * 3 + 1] = shade;
      colors[v * 3 + 2] = shade;
    }

    return buildCompactedGeometry(wood, pos, colors, null, ['aOrigin']);
  }

  function bakeLeavesGeometry(def, leaves, seasonVal, scale) {
    if (!leaves || !leaves.positions || leaves.positions.length === 0) return null;
    const vCount = leaves.positions.length / 3;
    const aSeason = leaves.attributes && leaves.attributes.aSeason ? leaves.attributes.aSeason.array : null;
    const srcColors = leaves.colors || null;

    const pos = new Float32Array(leaves.positions.length);
    const colors = new Float32Array(vCount * 3);
    const keep = new Uint8Array(vCount);

    for (let v = 0; v < vCount; v++) {
      const v3 = v * 3;
      pos[v3] = leaves.positions[v3] * scale;
      pos[v3 + 1] = leaves.positions[v3 + 1] * scale;
      pos[v3 + 2] = leaves.positions[v3 + 2] * scale;

      const part = aSeason ? Core.partSeasonAt(aSeason, v) : { shift: 0, coverageRank: 0, blossomRank: 1 };
      const st = Core.leafSeason(def.season, seasonVal, part);
      keep[v] = st.visible ? 1 : 0;

      colors[v3] = st.color[0] * (srcColors ? srcColors[v3] : 1.0);
      colors[v3 + 1] = st.color[1] * (srcColors ? srcColors[v3 + 1] : 1.0);
      colors[v3 + 2] = st.color[2] * (srcColors ? srcColors[v3 + 2] : 1.0);
    }

    const geo = buildCompactedGeometry(leaves, pos, colors, keep, ['aMass', 'aPaint', 'aOrigin']);
    if (geo && scale !== 1.0 && geo.attributes.aOrigin) {
      const arr = geo.attributes.aOrigin.array;
      for (let i = 0; i < arr.length; i++) arr[i] *= scale;
    }
    if (geo && geo.index) {
      geo.userData.leafCardCount = Math.floor(geo.index.count / 6);
    }
    return geo;
  }

  function bakeFruitGeometry(def, fruit, seasonVal, scale) {
    if (!fruit || !fruit.positions || fruit.positions.length === 0) return null;
    const vCount = fruit.positions.length / 3;
    const aSeason = fruit.attributes && fruit.attributes.aSeason ? fruit.attributes.aSeason.array : null;
    const aOrigin = fruit.attributes && fruit.attributes.aOrigin ? fruit.attributes.aOrigin.array : null;
    const srcColors = fruit.colors || null;
    if (!aSeason || !aOrigin) return null;

    const pos = new Float32Array(fruit.positions.length);
    const colors = new Float32Array(vCount * 3);
    const keep = new Uint8Array(vCount);

    for (let v = 0; v < vCount; v++) {
      const v3 = v * 3;
      const st = Core.fruitSeason(def.season, seasonVal, Core.partSeasonAt(aSeason, v));
      if (st.visible && st.scale > 0.001) {
        keep[v] = 1;
        const sc = st.scale;
        pos[v3] = (aOrigin[v3] + (fruit.positions[v3] - aOrigin[v3]) * sc) * scale;
        pos[v3 + 1] = (aOrigin[v3 + 1] + (fruit.positions[v3 + 1] - aOrigin[v3 + 1]) * sc) * scale;
        pos[v3 + 2] = (aOrigin[v3 + 2] + (fruit.positions[v3 + 2] - aOrigin[v3 + 2]) * sc) * scale;
      } else {
        keep[v] = 0;
        pos[v3] = aOrigin[v3] * scale;
        pos[v3 + 1] = aOrigin[v3 + 1] * scale;
        pos[v3 + 2] = aOrigin[v3 + 2] * scale;
      }
      colors[v3] = st.color[0] * (srcColors ? srcColors[v3] : 1.0);
      colors[v3 + 1] = st.color[1] * (srcColors ? srcColors[v3 + 1] : 1.0);
      colors[v3 + 2] = st.color[2] * (srcColors ? srcColors[v3 + 2] : 1.0);
    }

    const geo = buildCompactedGeometry(fruit, pos, colors, keep, ['aOrigin']);
    if (geo && scale !== 1.0 && geo.attributes.aOrigin) {
      const arr = geo.attributes.aOrigin.array;
      for (let i = 0; i < arr.length; i++) arr[i] *= scale;
    }
    return geo;
  }

  // ============================================================================
  // Material Builders (LOD0 Full + LOD1-3 Smooth Calibrated Opaque)
  // ============================================================================
  const _matCache = {};

  function applySoftToonShader(mat, cacheKey) {
    mat.customProgramCacheKey = () => 'casmo_soft_toon_' + cacheKey;
    mat.onBeforeCompile = function (shader) {
      shader.fragmentShader = shader.fragmentShader.replace(
        'void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {',
        `void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
          float toonDotNL = dot( geometry.normal, directLight.direction );
          float toonBand = mix( 0.5, 1.0, smoothstep( 0.0, 0.2, toonDotNL ) );
          vec3 toonIrradiance = directLight.color * toonBand;
          reflectedLight.directDiffuse += toonIrradiance * BRDF_Lambert( material.diffuseColor );
          return;`
      );
    };
  }

  function applyPainterlyBarkShader(mat, cacheKey) {
    mat.customProgramCacheKey = () => 'casmo_painterly_bark_' + cacheKey;
    mat.onBeforeCompile = function (shader) {
      shader.fragmentShader = shader.fragmentShader.replace(
        'void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {',
        `void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
          float pSoft = smoothstep( 0.0, 1.0, ( dot( geometry.normal, directLight.direction ) + 0.5 ) / 1.5 );
          vec3 pLit = mix( material.diffuseColor, material.diffuseColor * vec3( 1.06, 1.01, 0.94 ), pSoft );
          reflectedLight.directDiffuse += directLight.color * pSoft * BRDF_Lambert( pLit );
          return;`
      );
    };
  }

  function createPainterlyLeafMaterial(sprayMapKey) {
    const cacheKey = 'painterly_leaf_' + (sprayMapKey || 'spray-broad');
    if (_matCache[cacheKey]) return _matCache[cacheKey];

    const sprayTex = window.getTreeJsTexture ? window.getTreeJsTexture(sprayMapKey, false) : null;
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1.0,
      metalness: 0.0,
      side: THREE.DoubleSide,
      vertexColors: true,
    });

    mat.customProgramCacheKey = () => 'casmo_painterly_leaf_v39';
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uSprayMap = { value: sprayTex };
      shader.uniforms.uHasSpray = { value: sprayTex ? 1.0 : 0.0 };
      shader.uniforms.uSunDir = { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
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
          #ifdef USE_INSTANCING
            mat3 m3 = mat3( modelMatrix * instanceMatrix );
          #else
            mat3 m3 = mat3( modelMatrix );
          #endif
          vBentWorldNormal = normalize( m3 * bentObj );
          vPaint = aPaint;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uSprayMap;
          uniform float uHasSpray;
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
          vec4 casmoSp = uHasSpray > 0.5 ? texture2D( uSprayMap, vLeafUv ) : vec4( 0.5, 0.5, 0.5, 1.0 );
          if ( casmoSp.a < 0.45 ) discard;
          vec3 casmoBentObj = normalize( mix( vCardNormalObj, vMassNormalObj, 0.85 ) );
          float casmoUp = casmoBentObj.y * 0.5 + 0.5;
          float casmoShade = -0.06
            + vPaint.x * 0.20
            + casmoUp * 0.34
            + ( vPaint.z - 0.5 ) * 0.25
            - vPaint.y * 0.60
            + ( casmoSp.r - 0.5 ) * ( 0.90 * 0.60 );
          float casmoGap = mix( 1.0, 0.60, ( 1.0 - casmoSp.a ) * 0.60 );
          vec3 casmoBase = diffuseColor.rgb;
          float casmoSoftSun = smoothstep( 0.0, 1.0, ( dot( normalize( vBentWorldNormal ), uSunDir ) + 0.5 ) / 1.5 );
          diffuseColor.rgb = casmoPaintGradient( casmoBase, casmoSoftSun * 0.35, casmoShade, vPaint.w, casmoGap );`
        )
        .replace(
          'void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {',
          `void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
            vec3 bentViewN = normalize( ( viewMatrix * vec4( normalize( vBentWorldNormal ), 0.0 ) ).xyz );
            float pSoft = smoothstep( 0.0, 1.0, ( dot( bentViewN, directLight.direction ) + 0.5 ) / 1.5 );
            reflectedLight.directDiffuse += directLight.color * pSoft * BRDF_Lambert( material.diffuseColor );
            return;`
        );
    };

    if (sprayTex) {
      const depthMat = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: sprayTex,
        alphaTest: 0.45,
        side: THREE.DoubleSide,
      });
      mat.userData.customDepthMaterial = depthMat;
    }

    mat.userData.treeJsKind = cacheKey;
    mat.userData.sprayTexKey = sprayMapKey;
    mat.userData.hasAlphaOverlay = true;
    _matCache[cacheKey] = mat;
    return mat;
  }

  // V4.0 Painterly LOD1 Leaf Material: Pure opaque, ZERO texture fetch, ZERO alpha discard,
  // 100% identical casmoPaintGradient + Bent Canopy-Mass Normal lighting as LOD0!
  function getPainterlyLod1LeafMaterial() {
    const cacheKey = 'painterly_leaf_lod1_zero_loss_v40';
    if (_matCache[cacheKey]) return _matCache[cacheKey];

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1.0,
      metalness: 0.0,
      side: THREE.DoubleSide,
      transparent: false,
      alphaTest: 0,
      map: null,
      vertexColors: true,
    });

    mat.customProgramCacheKey = () => 'casmo_painterly_leaf_lod1_v40';
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uSunDir = { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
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
          #ifdef USE_INSTANCING
            mat3 m3 = mat3( modelMatrix * instanceMatrix );
          #else
            mat3 m3 = mat3( modelMatrix );
          #endif
          vBentWorldNormal = normalize( m3 * bentObj );
          vPaint = aPaint;`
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
          float casmoShade = -0.06
            + vPaint.x * 0.20
            + casmoUp * 0.34
            + ( vPaint.z - 0.5 ) * 0.25
            - vPaint.y * 0.60;
          vec3 casmoBase = diffuseColor.rgb;
          float casmoSoftSun = smoothstep( 0.0, 1.0, ( dot( normalize( vBentWorldNormal ), uSunDir ) + 0.5 ) / 1.5 );
          diffuseColor.rgb = casmoPaintGradientLod1( casmoBase, casmoSoftSun * 0.35, casmoShade, vPaint.w );`
        )
        .replace(
          'void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {',
          `void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
            vec3 bentViewN = normalize( ( viewMatrix * vec4( normalize( vBentWorldNormal ), 0.0 ) ).xyz );
            float pSoft = smoothstep( 0.0, 1.0, ( dot( bentViewN, directLight.direction ) + 0.5 ) / 1.5 );
            reflectedLight.directDiffuse += directLight.color * pSoft * BRDF_Lambert( material.diffuseColor );
            return;`
        );
    };

    mat.userData.treeJsKind = cacheKey;
    mat.userData.hasAlphaOverlay = false;
    _matCache[cacheKey] = mat;
    return mat;
  }

  // Pure opaque, zero-alpha-overdraw smooth-shaded leaf material for LOD1, LOD2, LOD3
  function getOpaqueLodLeafMaterial(style) {
    const cacheKey = `${style}_leaf_opaque_lod_v39`;
    if (_matCache[cacheKey]) return _matCache[cacheKey];

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1.0,
      metalness: 0.0,
      side: THREE.FrontSide,
      transparent: false,
      alphaTest: 0,
      vertexColors: true,
    });
    if (style === 'stylized') {
      applySoftToonShader(mat, 'leaf_opaque_lod_v39');
    } else {
      applyPainterlyBarkShader(mat, 'leaf_opaque_lod_v39');
    }
    mat.userData.treeJsKind = cacheKey;
    mat.userData.hasAlphaOverlay = false;
    _matCache[cacheKey] = mat;
    return mat;
  }

  function getBarkMaterial(style, def, lod) {
    const barkDef = def.materials.bark || {};
    const hex = barkDef.color || '#8f7f6c';
    const isLod0 = (!lod || lod === 'lod0');
    const rawMapKey = barkDef.map || '';
    const mapKey = (style === 'painterly' && isLod0) ? rawMapKey : '';
    const cacheKey = `${style}_bark_v39_${isLod0 ? 'lod0' : 'smooth'}_${hex}_${rawMapKey}`;
    if (_matCache[cacheKey]) return _matCache[cacheKey];

    const map = (style === 'painterly' && isLod0 && mapKey && window.getTreeJsTexture)
      ? window.getTreeJsTexture(mapKey, true)
      : null;

    const barkCol = new THREE.Color(hex);
    // V3.9 "磨皮" color match: multiply LOD1-3 untextured bark by the exact average RGB of its LOD0 bark texture!
    if (style === 'painterly' && !isLod0) {
      const tint = BARK_TEX_TINT[rawMapKey] || [0.45, 0.32, 0.23];
      barkCol.r *= tint[0];
      barkCol.g *= tint[1];
      barkCol.b *= tint[2];
    }

    const mat = new THREE.MeshStandardMaterial({
      color: barkCol,
      map: map || null,
      roughness: 1.0,
      metalness: 0.0,
      transparent: false,
      alphaTest: 0,
      vertexColors: true,
    });

    if (style === 'stylized') {
      applySoftToonShader(mat, 'bark');
    } else {
      applyPainterlyBarkShader(mat, 'bark');
    }

    mat.userData.treeJsKind = cacheKey;
    mat.userData.hasAlphaOverlay = false;
    _matCache[cacheKey] = mat;
    return mat;
  }

  function getLeafMaterial(style, def, lod) {
    const l = normalizeDetailToLod(lod || 'lod0');
    if ((l === 'lod1' || l === 'lod2') && style === 'painterly') {
      return getPainterlyLod1LeafMaterial();
    }
    if (l !== 'lod0') {
      return getOpaqueLodLeafMaterial(style);
    }
    if (style === 'painterly') {
      const mapKey = (def.materials.leaf && def.materials.leaf.map) || 'painterly/spray-broad.png';
      return createPainterlyLeafMaterial(mapKey);
    }
    const cacheKey = 'stylized_leaf_puff';
    if (_matCache[cacheKey]) return _matCache[cacheKey];

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1.0,
      metalness: 0.0,
      vertexColors: true,
    });
    applySoftToonShader(mat, 'leaf');
    mat.userData.treeJsKind = cacheKey;
    mat.userData.hasAlphaOverlay = false;
    _matCache[cacheKey] = mat;
    return mat;
  }

  function getFruitMaterial(style) {
    const cacheKey = `${style}_fruit`;
    if (_matCache[cacheKey]) return _matCache[cacheKey];

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: style === 'stylized' ? 1.0 : 0.72,
      metalness: 0.0,
      vertexColors: true,
    });
    if (style === 'stylized') {
      applySoftToonShader(mat, 'fruit');
    } else {
      applyPainterlyBarkShader(mat, 'fruit');
    }
    mat.userData.treeJsKind = cacheKey;
    mat.userData.hasAlphaOverlay = false;
    _matCache[cacheKey] = mat;
    return mat;
  }

  // ============================================================================
  // 4-Tier Geometry Builder (LOD1-3 derived directly from LOD0 for 100% Silhouette Lock)
  // ============================================================================
  function computeScaleFactor(fullData, normalizeHeight, scale) {
    let s = scale != null ? scale : 1.0;
    if (normalizeHeight && fullData.wood && fullData.wood.positions.length > 0) {
      let minY = Infinity, maxY = -Infinity;
      const wp = fullData.wood.positions;
      for (let i = 1; i < wp.length; i += 3) {
        if (wp[i] < minY) minY = wp[i];
        if (wp[i] > maxY) maxY = wp[i];
      }
      if (fullData.leaves && fullData.leaves.positions.length > 0) {
        const lp = fullData.leaves.positions;
        for (let i = 1; i < lp.length; i += 3) {
          if (lp[i] > maxY) maxY = lp[i];
        }
      }
      const rawH = Math.max(0.5, maxY - minY);
      s = (normalizeHeight / rawH) * s;
    }
    return s;
  }

  function buildTreeAllLods(opts) {
    const o = opts || {};
    const species = normalizeSpecies(o.species);
    const style = normalizeStyle(o.style);
    const season = normalizeSeason(o.season);
    const seed = o.seed != null ? o.seed : 101;
    const sp = Core.SPECIES[species];
    const fullDef = Core.applyStyle(style, sp);
    const fullData = Core.generateTree(fullDef, seed);
    const scale = computeScaleFactor(fullData, o.normalizeHeight, o.scale);
    const rawLeafV = fullData.leaves && fullData.leaves.positions ? fullData.leaves.positions.length / 3 : 0;

    // LOD0: 100% authentic full geometry
    const lod0Bark = bakeWoodGeometry(fullDef, fullData.wood, scale);
    const lod0Leaf = bakeLeavesGeometry(fullDef, fullData.leaves, season, scale);
    const lod0Fruit = bakeFruitGeometry(fullDef, fullData.fruit, season, scale);

    // LOD1: Smooth "磨皮" bark + Painterly 1:1 Zero-Leaf-Loss untextured plates (Stylized keeps rounded puffs)
    const lod1WoodRaw = generateSimplifiedWood(fullDef, seed);
    const lod1Bark = bakeWoodGeometry(fullDef, lod1WoodRaw, scale);
    const lod1Leaf = (style === 'painterly') ? buildPainterlyLod1LeafGeometry(lod0Leaf) : buildLod1LeafGeometry(lod0Leaf);

    // LOD2: Blocky/square flat pure-leaf plates (~75% fewer tris than LOD1, still leafy silhouette!)
    const lod2Bark = buildLod2TrunkGeometry(lod0Bark);
    const lod2Leaf = (style === 'painterly') ? buildPainterlyLod2LeafGeometry(lod0Leaf) : buildLod3ClusterLeafGeometry(lod0Leaf);

    // LOD3: Small-group soft foliage clusters (~30-36 bent-normal cushions, ~420 tris)
    const lod3Bark = buildLod2TrunkGeometry(lod0Bark);
    const lod3Leaf = buildLod3ClusterLeafGeometry(lod0Leaf);

    // LOD4: Macro canopy domes (previous LOD2: 3-5 smooth domes + lean trunk, ~93 tris)
    const lod4Bark = buildLod2TrunkGeometry(lod0Bark);
    const lod4Leaf = buildLod2LeafGeometry(lod0Leaf);

    // LOD5: Ultra-lean 12-14 tri planet proxy (previous LOD3: 1 trunk + 1 crown; bare trunk in winter deciduous)
    const lod5Bark = buildLod3TrunkGeometry(lod0Bark);
    const lod5Leaf = buildLod3LeafGeometry(lod0Leaf, fullDef, rawLeafV);

    const triCount = (g) => (g && g.index ? g.index.count / 3 : 0);

    return {
      species,
      style,
      season,
      seed,
      def: fullDef,
      sprayTexKey: fullDef.materials.leaf ? fullDef.materials.leaf.map : null,
      barkTexKey: fullDef.materials.bark ? fullDef.materials.bark.map : null,
      lods: {
        lod0: {
          barkGeo: lod0Bark,
          leafGeo: lod0Leaf,
          fruitGeo: lod0Fruit,
          barkMat: getBarkMaterial(style, fullDef, 'lod0'),
          leafMat: getLeafMaterial(style, fullDef, 'lod0'),
          fruitMat: getFruitMaterial(style),
          triangles: triCount(lod0Bark) + triCount(lod0Leaf) + triCount(lod0Fruit),
        },
        lod1: {
          barkGeo: lod1Bark,
          leafGeo: lod1Leaf,
          fruitGeo: null,
          barkMat: getBarkMaterial(style, fullDef, 'lod1'),
          leafMat: getLeafMaterial(style, fullDef, 'lod1'),
          fruitMat: null,
          triangles: triCount(lod1Bark) + triCount(lod1Leaf),
        },
        lod2: {
          barkGeo: lod2Bark,
          leafGeo: lod2Leaf,
          fruitGeo: null,
          barkMat: getBarkMaterial(style, fullDef, 'lod2'),
          leafMat: getLeafMaterial(style, fullDef, 'lod2'),
          fruitMat: null,
          triangles: triCount(lod2Bark) + triCount(lod2Leaf),
        },
        lod3: {
          barkGeo: lod3Bark,
          leafGeo: lod3Leaf,
          fruitGeo: null,
          barkMat: getBarkMaterial(style, fullDef, 'lod3'),
          leafMat: getLeafMaterial(style, fullDef, 'lod3'),
          fruitMat: null,
          triangles: triCount(lod3Bark) + triCount(lod3Leaf),
        },
        lod4: {
          barkGeo: lod4Bark,
          leafGeo: lod4Leaf,
          fruitGeo: null,
          barkMat: getBarkMaterial(style, fullDef, 'lod4'),
          leafMat: getLeafMaterial(style, fullDef, 'lod4'),
          fruitMat: null,
          triangles: triCount(lod4Bark) + triCount(lod4Leaf),
        },
        lod5: {
          barkGeo: lod5Bark,
          leafGeo: lod5Leaf,
          fruitGeo: null,
          barkMat: getBarkMaterial(style, fullDef, 'lod5'),
          leafMat: getLeafMaterial(style, fullDef, 'lod5'),
          fruitMat: null,
          triangles: triCount(lod5Bark) + triCount(lod5Leaf),
        },
      },
    };
  }

  function buildTreeGeometries(opts) {
    const o = opts || {};
    const species = normalizeSpecies(o.species);
    const style = normalizeStyle(o.style);
    const season = normalizeSeason(o.season);
    const seed = o.seed != null ? o.seed : 101;
    const lod = normalizeDetailToLod(o.detail || 'lod0');
    const sp = Core.SPECIES[species];
    const fullDef = Core.applyStyle(style, sp);
    const fullData = Core.generateTree(fullDef, seed);
    const scale = computeScaleFactor(fullData, o.normalizeHeight, o.scale);
    const rawLeafV = fullData.leaves && fullData.leaves.positions ? fullData.leaves.positions.length / 3 : 0;

    const lod0Bark = bakeWoodGeometry(fullDef, fullData.wood, scale);
    const lod0Leaf = bakeLeavesGeometry(fullDef, fullData.leaves, season, scale);

    let barkGeo = lod0Bark;
    let leafGeo = lod0Leaf;
    let fruitGeo = null;

    if (lod === 'lod0') {
      fruitGeo = bakeFruitGeometry(fullDef, fullData.fruit, season, scale);
    } else if (lod === 'lod1') {
      barkGeo = bakeWoodGeometry(fullDef, generateSimplifiedWood(fullDef, seed), scale);
      leafGeo = (style === 'painterly') ? buildPainterlyLod1LeafGeometry(lod0Leaf) : buildLod1LeafGeometry(lod0Leaf);
      if (lod0Bark) lod0Bark.dispose();
      if (lod0Leaf) lod0Leaf.dispose();
    } else if (lod === 'lod2') {
      barkGeo = buildLod2TrunkGeometry(lod0Bark);
      leafGeo = (style === 'painterly') ? buildPainterlyLod2LeafGeometry(lod0Leaf) : buildLod3ClusterLeafGeometry(lod0Leaf);
      if (lod0Bark) lod0Bark.dispose();
      if (lod0Leaf) lod0Leaf.dispose();
    } else if (lod === 'lod3') {
      barkGeo = buildLod2TrunkGeometry(lod0Bark);
      leafGeo = buildLod3ClusterLeafGeometry(lod0Leaf);
      if (lod0Bark) lod0Bark.dispose();
      if (lod0Leaf) lod0Leaf.dispose();
    } else if (lod === 'lod4') {
      barkGeo = buildLod2TrunkGeometry(lod0Bark);
      leafGeo = buildLod2LeafGeometry(lod0Leaf);
      if (lod0Bark) lod0Bark.dispose();
      if (lod0Leaf) lod0Leaf.dispose();
    } else {
      barkGeo = buildLod3TrunkGeometry(lod0Bark);
      leafGeo = buildLod3LeafGeometry(lod0Leaf, fullDef, rawLeafV);
      if (lod0Bark) lod0Bark.dispose();
      if (lod0Leaf) lod0Leaf.dispose();
    }

    return {
      species,
      style,
      season,
      seed,
      detail: lod,
      lod,
      def: fullDef,
      barkGeo,
      leafGeo,
      fruitGeo,
    };
  }

  function createTreeJS(opts) {
    const built = buildTreeGeometries(opts);
    const lod = built.lod;
    const group = new THREE.Group();
    group.name = `TreeJS_${built.style}_${built.species}_${lod}`;
    group.userData.treeMeta = {
      species: built.species,
      style: built.style,
      season: built.season,
      seed: built.seed,
      detail: lod,
      lod: lod,
    };

    if (built.barkGeo) {
      const barkMat = getBarkMaterial(built.style, built.def, lod);
      const barkMesh = new THREE.Mesh(built.barkGeo, barkMat);
      barkMesh.name = 'wood';
      barkMesh.castShadow = (lod !== 'lod4' && lod !== 'lod5');
      barkMesh.receiveShadow = true;
      group.add(barkMesh);
    }

    if (built.leafGeo) {
      const leafMat = getLeafMaterial(built.style, built.def, lod);
      const leafMesh = new THREE.Mesh(built.leafGeo, leafMat);
      leafMesh.name = 'leaves';
      leafMesh.castShadow = (lod !== 'lod4' && lod !== 'lod5');
      leafMesh.receiveShadow = true;
      if (lod === 'lod0' && leafMat.userData && leafMat.userData.customDepthMaterial) {
        leafMesh.customDepthMaterial = leafMat.userData.customDepthMaterial;
      }
      group.add(leafMesh);
    }

    if (built.fruitGeo) {
      const fruitMat = getFruitMaterial(built.style);
      const fruitMesh = new THREE.Mesh(built.fruitGeo, fruitMat);
      fruitMesh.name = 'fruit';
      fruitMesh.castShadow = false;
      fruitMesh.receiveShadow = true;
      group.add(fruitMesh);
    }

    return group;
  }

  function buildTreeInstancedData(speciesKey, opts) {
    const o = typeof opts === 'number' ? { seed: opts } : (opts || {});
    const species = normalizeSpecies(speciesKey);
    const style = normalizeStyle(o.style);
    const season = normalizeSeason(o.season);
    const seed = o.seed != null ? o.seed : 307;
    const targetH = o.normalizeHeight || (species === 'spruce' ? 10.4 : (species === 'birch' ? 8.8 : 8.4));

    const all = buildTreeAllLods({
      species,
      style,
      season,
      seed,
      normalizeHeight: targetH,
      scale: 1.0,
    });

    return {
      species,
      style,
      season,
      def: all.def,
      lods: all.lods,
      barkGeo: all.lods.lod0.barkGeo,
      barkMat: all.lods.lod0.barkMat,
      leafGeo: all.lods.lod0.leafGeo,
      leafMat: all.lods.lod0.leafMat,
      fruitGeo: all.lods.lod0.fruitGeo,
      fruitMat: all.lods.lod0.fruitMat,
      sprayTexKey: all.sprayTexKey,
      barkTexKey: all.barkTexKey,
    };
  }

  function buildPainterlyTreeInstancedData(speciesKey, seed) {
    return buildTreeInstancedData(speciesKey, { seed: seed || 307 });
  }

  window.MedievalAssets = window.MedievalAssets || {};
  window.MedievalAssets.createTreeJS = createTreeJS;
  window.MedievalAssets.buildTreeGeometries = buildTreeGeometries;
  window.MedievalAssets.buildTreeAllLods = buildTreeAllLods;
  window.MedievalAssets.buildTreeInstancedData = buildTreeInstancedData;
  window.MedievalAssets.buildPainterlyTreeInstancedData = buildPainterlyTreeInstancedData;
  window.MedievalAssets.normalizeTreeLod = normalizeDetailToLod;
  window.MedievalAssets.TREE_JS_SPECIES = Core.SPECIES_NAMES.slice();
  window.MedievalAssets.TREE_JS_SPECIES_ZH = Core.SPECIES_ZH;
  window.MedievalAssets.TREE_JS_STYLES = ['painterly', 'stylized'];
  window.MedievalAssets.TREE_JS_STYLE_LABELS = STYLE_LABELS;
  window.MedievalAssets.TREE_JS_SEASONS = SEASON_PRESETS;
  window.MedievalAssets.TREE_JS_SEASON_LABELS = SEASON_LABELS;
  window.MedievalAssets.TREE_JS_LOD_LABELS = LOD_LABELS;
  window.MedievalAssets.getTreeStyle = () => _activeStyle;
  window.MedievalAssets.setTreeStyle = (s) => {
    _activeStyle = normalizeStyle(s);
    return _activeStyle;
  };
  window.MedievalAssets.getTreeSeason = () => _activeSeason;
  window.MedievalAssets.setTreeSeason = (s) => {
    _activeSeason = normalizeSeason(s);
    return _activeSeason;
  };
})();
