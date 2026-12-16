/**
 * modern_lod6_builder.js — V3.1 现代建筑与道路 6 级渐进抽稀通用引擎（LOD0–LOD5）
 * 核心原则：前 4 个层级（LOD0–LOD3）必须保留窗户、门面、招牌、核心退台/坡顶等基本建筑特征！
 *  - LOD0 全量精模：完整 3D 窗格 + 窗台线 + 层间腰线 + 阳台栏杆 + 屋顶 HVAC/天线 + 道路细部
 *  - LOD1 去微饰（保真全窗）：剔除窗台板、屋顶空调冷机/风扇/天线等微饰；所有独立窗格无损降为单面外向 2 面片（面数降 83% 且视觉 100% 保留每扇窗）
 *  - LOD2 平贴窗（保真全窗）：剔除层间腰线与细小凸出栏杆/装饰条，完整保留全部独立窗格（2 面片，含暖光窗节奏）与门面/屋顶特征，切换无贴图线性色对齐哑光材质
 *  - LOD3 窗带团（保留窗带特征）：将同层同立面独立窗格自动合并为连续水平玻璃窗带（每层每面仅 2 面），并保留底层落地橱窗/门头/主轮廓，彻底告别“光秃白块”
 *  - LOD4 双色块：远景（750–1800m）按原型重建双色/三色特征剪影体块（24~64 面）
 *  - LOD5 星球块：星球视距（1800m+）无底面 8 面墙 + 2~4 面顶盖（10~12 面），支撑数万栋渲染
 */
(function () {
  'use strict';

  window.Diorama3D = window.Diorama3D || {};

  const DEFAULT_LOD_CFG = {
    h0: 80,
    h1: 180,
    h2: 360,
    h3: 750,
    h4: 1800,
    distMul: 1.8,
  };

  const LOD_LABELS = [
    { key: 'lod0', badge: 'LOD0', name: 'LOD0 全量' },
    { key: 'lod1', badge: 'LOD1', name: 'LOD1 去微饰' },
    { key: 'lod2', badge: 'LOD2', name: 'LOD2 平贴窗' },
    { key: 'lod3', badge: 'LOD3', name: 'LOD3 窗带团' },
    { key: 'lod4', badge: 'LOD4', name: 'LOD4 双色块' },
    { key: 'lod5', badge: 'LOD5', name: 'LOD5 星球块' },
  ];

  // LOD 热力诊断色（可选开启，直观验证双因子抽稀环带）
  const LOD_HEAT_COLORS = [
    0x38bdf8, // LOD0 亮青
    0x4ade80, // LOD1 翠绿
    0xfacc15, // LOD2 明黄
    0xfb923c, // LOD3 暖橙
    0xf87171, // LOD4 珊瑚红
    0xc084fc, // LOD5 星球紫
  ];

  function countTris(g) {
    if (!g) return 0;
    const n = g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0);
    return Math.round(n / 3);
  }

  /**
   * 为 LOD2–LOD5 构建等色相无贴图纯哑光材质（线性空间精确对齐，消除远景纹理摩尔纹与发白）
   */
  function createFlatMaterials(mats) {
    const flat = {};
    const keys = ['cityClay', 'landmarkGlass', 'landmarkMatte', 'roadDeck', 'foliage'];
    for (const k of keys) {
      const m = mats[k];
      if (!m) continue;
      flat[k] = new THREE.MeshStandardMaterial({
        vertexColors: true,
        color: m.color ? m.color.clone() : new THREE.Color(0xffffff),
        roughness: Math.max(0.76, m.roughness !== undefined ? m.roughness : 0.88),
        metalness: Math.min(0.14, m.metalness || 0.02),
      });
    }
    return flat;
  }

  // ==================== 极简面片与低面代理几何构造器 ====================

  /**
   * 将任意贴墙窗格 / 落地橱窗 BoundingBox 降为 2 三角面外向单面片（零背面/侧面冗余面，法线严格朝外）
   */
  function createOutwardQuad(bb, face) {
    const x0 = bb.min.x, x1 = bb.max.x;
    const y0 = bb.min.y, y1 = bb.max.y;
    const z0 = bb.min.z, z1 = bb.max.z;
    let verts;
    if (face === 'pz') {
      const z = z1 + 0.008;
      verts = new Float32Array([
        x0, y0, z,  x1, y0, z,  x1, y1, z,
        x0, y0, z,  x1, y1, z,  x0, y1, z,
      ]);
    } else if (face === 'nz') {
      const z = z0 - 0.008;
      verts = new Float32Array([
        x1, y0, z,  x0, y0, z,  x0, y1, z,
        x1, y0, z,  x0, y1, z,  x1, y1, z,
      ]);
    } else if (face === 'px') {
      const x = x1 + 0.008;
      verts = new Float32Array([
        x, y0, z1,  x, y0, z0,  x, y1, z0,
        x, y0, z1,  x, y1, z0,  x, y1, z1,
      ]);
    } else {
      const x = x0 - 0.008;
      verts = new Float32Array([
        x, y0, z0,  x, y0, z1,  x, y1, z1,
        x, y0, z0,  x, y1, z1,  x, y1, z0,
      ]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }

  function inferFaceFromBox(inf, refCenter) {
    if (inf.item.face) return inf.item.face;
    if (inf.size.z <= inf.size.x && inf.size.z <= inf.size.y) {
      return inf.center.z >= refCenter.z ? 'pz' : 'nz';
    }
    return inf.center.x >= refCenter.x ? 'px' : 'nx';
  }

  function createOpenWallBox(w, h, l, cx, yBottom, cz) {
    const hw = w * 0.5, hl = l * 0.5;
    const y0 = yBottom || 0, y1 = y0 + h;
    const x0 = (cx || 0) - hw, x1 = (cx || 0) + hw;
    const z0 = (cz || 0) - hl, z1 = (cz || 0) + hl;
    const verts = new Float32Array([
      x0, y0, z1,  x1, y0, z1,  x1, y1, z1,  x0, y0, z1,  x1, y1, z1,  x0, y1, z1,
      x1, y0, z0,  x0, y0, z0,  x0, y1, z0,  x1, y0, z0,  x0, y1, z0,  x1, y1, z0,
      x0, y0, z0,  x0, y0, z1,  x0, y1, z1,  x0, y0, z0,  x0, y1, z1,  x0, y1, z0,
      x1, y0, z1,  x1, y0, z0,  x1, y1, z0,  x1, y0, z1,  x1, y1, z0,  x1, y1, z1,
    ]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }

  function createFlatRoofCap(w, l, cx, y, cz) {
    const hw = w * 0.5, hl = l * 0.5;
    const x0 = (cx || 0) - hw, x1 = (cx || 0) + hw;
    const z0 = (cz || 0) - hl, z1 = (cz || 0) + hl;
    const verts = new Float32Array([
      x0, y, z1,  x1, y, z1,  x1, y, z0,
      x0, y, z1,  x1, y, z0,  x0, y, z0,
    ]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }

  function createPyramidCap(w, h, l, cx, yBottom, cz) {
    const hw = w * 0.5, hl = l * 0.5;
    const x0 = (cx || 0) - hw, x1 = (cx || 0) + hw;
    const z0 = (cz || 0) - hl, z1 = (cz || 0) + hl;
    const y0 = yBottom || 0, y1 = y0 + h;
    const mx = cx || 0, mz = cz || 0;
    const verts = new Float32Array([
      x0, y0, z1,  x1, y0, z1,  mx, y1, mz,
      x1, y0, z1,  x1, y0, z0,  mx, y1, mz,
      x1, y0, z0,  x0, y0, z0,  mx, y1, mz,
      x0, y0, z0,  x0, y0, z1,  mx, y1, mz,
    ]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }

  function createRibbonStrip(w, h, l, cx, yBottom, cz) {
    const hw = w * 0.5, hl = l * 0.5;
    const x0 = (cx || 0) - hw, x1 = (cx || 0) + hw;
    const z0 = (cz || 0) - hl, z1 = (cz || 0) + hl;
    const y0 = yBottom || 0, y1 = y0 + h;
    const verts = new Float32Array([
      x0, y1, z1,  x1, y1, z1,  x1, y1, z0,  x0, y1, z1,  x1, y1, z0,  x0, y1, z0,
      x0, y0, z0,  x0, y0, z1,  x0, y1, z1,  x0, y0, z0,  x0, y1, z1,  x0, y1, z0,
      x1, y0, z1,  x1, y0, z0,  x1, y1, z0,  x1, y0, z1,  x1, y1, z0,  x1, y1, z1,
    ]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }

  function boxAt(w, h, d, x, y, z) {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    return g;
  }

  function colorLum(c) {
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  }

  function isGlassOrFeatureColor(c) {
    // 蓝灰玻璃窗、深色门窗、暖黄亮灯窗、蓝/橙/红门头招牌
    const isBlueGlass = (c.b > c.r * 1.08 && c.b > 0.14 && colorLum(c) < 0.45);
    const isDarkOpening = (colorLum(c) < 0.18);
    const isWarmWindow = (c.r > 0.55 && c.g > 0.35 && c.b < 0.28 && (c.r - c.b) > 0.22);
    return isBlueGlass || isDarkOpening || isWarmWindow;
  }

  function analyzeParts(parts, category) {
    const refBox = new THREE.Box3();
    const infos = parts.map((item, idx) => {
      const g = item.geo;
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox;
      refBox.union(bb);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      bb.getSize(size);
      bb.getCenter(center);
      const vol = Math.max(0.0001, size.x * size.y * size.z);
      const minDim = Math.min(size.x, size.y, size.z);
      const maxDim = Math.max(size.x, size.y, size.z);

      // 自动识别未显式打标的落地窗/侧窗/门洞（低密1F-3F、商铺橱窗、地标玻璃门等）
      const isVerticalThin = (
        (size.z <= 0.26 && size.x >= 0.42 && size.y >= 0.38) ||
        (size.x <= 0.26 && size.z >= 0.42 && size.y >= 0.38)
      );
      const autoWindow = (
        category !== '道路系统' &&
        !item.role &&
        isVerticalThin &&
        isGlassOrFeatureColor(item.color)
      );
      const isWindow = item.role === 'window' || autoWindow;

      return {
        item,
        idx,
        bb,
        size,
        center,
        vol,
        maxDim,
        minDim,
        lum: colorLum(item.color),
        role: item.role || (autoWindow ? 'window_auto' : 'struct'),
        isWindow,
      };
    });
    const refSize = new THREE.Vector3();
    const refCenter = new THREE.Vector3();
    refBox.getSize(refSize);
    refBox.getCenter(refCenter);
    const refScale = Math.max(refSize.x, refSize.y, refSize.z, 0.5);
    const refVol = Math.max(0.5, refSize.x * refSize.y * refSize.z);
    return { infos, refBox, refSize, refCenter, refScale, refVol };
  }

  /**
   * 按体积加权采样建筑主体色、基座色与屋顶色，确保 LOD4/LOD5 与精模无缝衔接不跳色
   */
  function sampleAssetPalette(infos, refBox) {
    const h = Math.max(0.5, refBox.max.y - refBox.min.y);
    const accum = () => ({ r: 0, g: 0, b: 0, w: 0 });
    const wall = accum(), roof = accum(), base = accum();

    for (const inf of infos) {
      if (inf.isWindow || inf.role === 'sill' || inf.role === 'micro') continue;
      const relY = (inf.center.y - refBox.min.y) / h;
      const w = inf.vol;
      const c = inf.item.color;
      if (relY > 0.74) {
        roof.r += c.r * w; roof.g += c.g * w; roof.b += c.b * w; roof.w += w;
      } else if (relY < 0.22) {
        base.r += c.r * w; base.g += c.g * w; base.b += c.b * w; base.w += w;
      }
      if (relY >= 0.14 && relY <= 0.82 && inf.lum > 0.14) {
        wall.r += c.r * w; wall.g += c.g * w; wall.b += c.b * w; wall.w += w;
      }
    }

    const toCol = (a, fallback) => {
      if (a.w > 0.0001) return new THREE.Color(a.r / a.w, a.g / a.w, a.b / a.w);
      return fallback.clone();
    };
    const fallbackWall = infos[0] ? infos[0].item.color.clone() : new THREE.Color(0.75, 0.72, 0.65);
    const wallCol = toCol(wall, fallbackWall);
    const roofCol = toCol(roof, wallCol.clone().multiplyScalar(0.86));
    const baseCol = toCol(base, wallCol.clone().multiplyScalar(0.78));
    return { wallCol, roofCol, baseCol };
  }

  /**
   * 为 LOD3 将同层同立面的独立窗格合并为连续水平玻璃窗带（每层每面仅 2 三角面），
   * 同时保留所有手动落地橱窗 / 侧窗为 2 面片，确保 LOD3 仍完整保留现代建筑立面窗户特征！
   */
  function buildLOD3WindowBands(infos, refCenter) {
    const groups = new Map();
    const standaloneQuads = [];

    for (const inf of infos) {
      if (!inf.isWindow) continue;
      if (inf.item.bandKey) {
        if (!groups.has(inf.item.bandKey)) {
          groups.set(inf.item.bandKey, {
            face: inf.item.face || inferFaceFromBox(inf, refCenter),
            bb: inf.bb.clone(),
            r: 0, g: 0, b: 0, n: 0,
            coolR: 0, coolG: 0, coolB: 0, coolN: 0,
          });
        }
        const g = groups.get(inf.item.bandKey);
        g.bb.union(inf.bb);
        const c = inf.item.color;
        g.r += c.r; g.g += c.g; g.b += c.b; g.n++;
        // 优先取深蓝灰冷色窗作主窗带色，略混 20% 暖光色保持柔和层次
        if (c.b >= c.r * 0.9) {
          g.coolR += c.r; g.coolG += c.g; g.coolB += c.b; g.coolN++;
        }
      } else {
        // 手动落地橱窗、侧窗、车窗等直接降为 2 面片完整保留
        const face = inferFaceFromBox(inf, refCenter);
        standaloneQuads.push({ geo: createOutwardQuad(inf.bb, face), color: inf.item.color });
      }
    }

    const bands = [];
    for (const g of groups.values()) {
      let col;
      if (g.coolN > 0) {
        const cr = g.coolR / g.coolN, cg = g.coolG / g.coolN, cb = g.coolB / g.coolN;
        const ar = g.r / g.n, ag = g.g / g.n, ab = g.b / g.n;
        col = new THREE.Color(cr * 0.8 + ar * 0.2, cg * 0.8 + ag * 0.2, cb * 0.8 + ab * 0.2);
      } else {
        col = new THREE.Color(g.r / g.n, g.g / g.n, g.b / g.n);
      }
      bands.push({ geo: createOutwardQuad(g.bb, g.face), color: col });
    }
    return bands.concat(standaloneQuads);
  }

  // ==================== LOD4 双色特征体块（24~64 面） ====================
  function buildLOD4Parts(id, category, refBox, refSize, refCenter, pal) {
    const { srgb } = window.Diorama3D;
    const sx = refSize.x, sy = refSize.y, sz = refSize.z;
    const cx = refCenter.x, cz = refCenter.z, y0 = refBox.min.y;
    const p = [];

    if (id === 'cbd_shanghai_tower') {
      const cGlass = srgb(0x9fb8c9), cBand = srgb(0x63798a);
      const segs = [
        { r1: sx * 0.44, r2: sx * 0.37, h: sy * 0.35, y: y0 + sy * 0.175 },
        { r1: sx * 0.37, r2: sx * 0.28, h: sy * 0.35, y: y0 + sy * 0.525 },
        { r1: sx * 0.28, r2: sx * 0.18, h: sy * 0.30, y: y0 + sy * 0.85 },
      ];
      segs.forEach((s, i) => {
        const g = new THREE.CylinderGeometry(s.r2, s.r1, s.h, 6, 1, false);
        g.rotateY(i * 0.35);
        g.translate(cx, s.y, cz);
        p.push({ geo: g, color: i === 1 ? cBand : cGlass });
      });
      return p;
    }

    if (id === 'cbd_swfc') {
      const cGlass = srgb(0x88a5b8), cDark = srgb(0x526b7c);
      p.push({ geo: boxAt(sx * 0.84, sy * 0.72, sz * 0.78, cx, y0 + sy * 0.36, cz), color: cGlass });
      p.push({ geo: boxAt(sx * 0.18, sy * 0.20, sz * 0.52, cx - sx * 0.28, y0 + sy * 0.82, cz), color: cDark });
      p.push({ geo: boxAt(sx * 0.18, sy * 0.20, sz * 0.52, cx + sx * 0.28, y0 + sy * 0.82, cz), color: cDark });
      p.push({ geo: boxAt(sx * 0.74, sy * 0.08, sz * 0.52, cx, y0 + sy * 0.96, cz), color: cGlass });
      return p;
    }

    if (id === 'cbd_jinmao') {
      const cGlass = srgb(0xa4b9c8), cTip = srgb(0xd4dce2);
      p.push({ geo: boxAt(sx * 0.82, sy * 0.42, sz * 0.82, cx, y0 + sy * 0.21, cz), color: cGlass });
      p.push({ geo: boxAt(sx * 0.62, sy * 0.30, sz * 0.62, cx, y0 + sy * 0.57, cz), color: cGlass });
      p.push({ geo: boxAt(sx * 0.40, sy * 0.16, sz * 0.40, cx, y0 + sy * 0.80, cz), color: cTip });
      p.push({ geo: createPyramidCap(sx * 0.38, sy * 0.14, sz * 0.38, cx, y0 + sy * 0.88, cz), color: cTip });
      return p;
    }

    if (id === 'cbd_oriental_pearl') {
      const cRed = srgb(0xd85552), cWhite = srgb(0xebe7df);
      const shaft = new THREE.CylinderGeometry(sx * 0.08, sx * 0.16, sy * 0.76, 6);
      shaft.translate(cx, y0 + sy * 0.38, cz);
      p.push({ geo: shaft, color: cWhite });
      const s1 = new THREE.IcosahedronGeometry(sx * 0.34, 0);
      s1.translate(cx, y0 + sy * 0.28, cz);
      const s2 = new THREE.IcosahedronGeometry(sx * 0.25, 0);
      s2.translate(cx, y0 + sy * 0.64, cz);
      p.push({ geo: s1, color: cRed }, { geo: s2, color: cRed });
      const spire = new THREE.ConeGeometry(sx * 0.06, sy * 0.24, 4);
      spire.translate(cx, y0 + sy * 0.88, cz);
      p.push({ geo: spire, color: cWhite });
      return p;
    }

    if (category === '道路系统') {
      const isElevated = (id === 'viaduct_module' || id === 'road_viaduct_ramp');
      if (isElevated) {
        p.push({ geo: boxAt(sx * 0.88, sy * 0.14, sz, cx, y0 + sy * 0.68, cz), color: pal.wallCol });
        p.push({ geo: boxAt(sx * 0.78, sy * 0.05, sz, cx, y0 + sy * 0.76, cz), color: srgb(0x495058) });
        p.push({ geo: boxAt(sx * 0.22, sy * 0.64, sz * 0.08, cx, y0 + sy * 0.32, cz - sz * 0.28), color: pal.baseCol });
        p.push({ geo: boxAt(sx * 0.22, sy * 0.64, sz * 0.08, cx, y0 + sy * 0.32, cz + sz * 0.28), color: pal.baseCol });
      } else {
        p.push({ geo: boxAt(sx, Math.max(0.32, sy * 0.09), sz, cx, y0 + Math.max(0.16, sy * 0.045), cz), color: pal.baseCol });
        p.push({ geo: boxAt(sx * 0.76, Math.max(0.12, sy * 0.04), sz, cx, y0 + Math.max(0.38, sy * 0.11), cz), color: pal.wallCol });
      }
      return p;
    }

    if (id === 'tree_cluster') {
      const trunk = new THREE.CylinderGeometry(sx * 0.08, sx * 0.12, sy * 0.42, 5);
      trunk.translate(cx, y0 + sy * 0.21, cz);
      const crown = new THREE.IcosahedronGeometry(Math.max(sx, sz) * 0.44, 0);
      crown.translate(cx, y0 + sy * 0.66, cz);
      p.push({ geo: trunk, color: srgb(0x5e4934) }, { geo: crown, color: srgb(0x5ca436) });
      return p;
    }

    if (id === 'mod_pitched_villa' || id === 'low_2f_townhouse' || id === 'yuyuan_pavilion') {
      const wallH = sy * 0.66, roofH = sy * 0.34;
      p.push({ geo: createOpenWallBox(sx * 0.88, wallH, sz * 0.88, cx, y0, cz), color: pal.wallCol });
      p.push({ geo: createPyramidCap(sx * 0.96, roofH, sz * 0.96, cx, y0 + wallH, cz), color: pal.roofCol });
      return p;
    }

    if (id === 'mod_l_courtyard') {
      p.push({ geo: boxAt(sx * 0.92, sy * 0.62, sz * 0.46, cx, y0 + sy * 0.31, cz - sz * 0.22), color: pal.wallCol });
      p.push({ geo: boxAt(sx * 0.46, sy * 0.94, sz * 0.92, cx - sx * 0.22, y0 + sy * 0.47, cz), color: pal.roofCol });
      return p;
    }

    if (id === 'mod_twin_slab') {
      p.push({ geo: boxAt(sx * 0.94, sy * 0.20, sz * 0.90, cx, y0 + sy * 0.10, cz), color: pal.baseCol });
      p.push({ geo: boxAt(sx * 0.38, sy * 0.82, sz * 0.84, cx - sx * 0.26, y0 + sy * 0.59, cz), color: pal.wallCol });
      p.push({ geo: boxAt(sx * 0.38, sy * 0.72, sz * 0.84, cx + sx * 0.26, y0 + sy * 0.54, cz), color: pal.wallCol });
      p.push({ geo: boxAt(sx * 0.32, sy * 0.16, sz * 0.56, cx, y0 + sy * 0.56, cz), color: pal.roofCol });
      return p;
    }

    const baseH = sy * 0.18;
    const midH = sy * 0.60;
    const topH = sy * 0.22;
    p.push({ geo: boxAt(sx * 0.94, baseH, sz * 0.94, cx, y0 + baseH * 0.5, cz), color: pal.baseCol });
    p.push({ geo: boxAt(sx * 0.88, midH, sz * 0.88, cx, y0 + baseH + midH * 0.5, cz), color: pal.wallCol });
    p.push({ geo: boxAt(sx * 0.68, topH, sz * 0.68, cx, y0 + baseH + midH + topH * 0.5, cz), color: pal.roofCol });
    return p;
  }

  // ==================== LOD5 星球级 10~14 面代理 ====================
  function buildLOD5Parts(id, category, refBox, refSize, refCenter, pal) {
    const sx = Math.max(0.8, refSize.x * 0.88);
    const sy = Math.max(0.4, refSize.y);
    const sz = Math.max(0.8, refSize.z * 0.88);
    const cx = refCenter.x, cz = refCenter.z, y0 = refBox.min.y;

    if (category === '道路系统') {
      const h = (id === 'viaduct_module' || id === 'road_viaduct_ramp') ? sy * 0.65 : Math.max(0.35, sy * 0.12);
      return [{ geo: createRibbonStrip(refSize.x * 0.92, h, refSize.z, cx, y0, cz), color: pal.wallCol }];
    }

    if (id === 'tree_cluster') {
      const crown = new THREE.OctahedronGeometry(Math.max(sx, sz) * 0.5, 0);
      crown.translate(cx, y0 + sy * 0.55, cz);
      return [{ geo: crown, color: window.Diorama3D.srgb(0x5ba035) }];
    }

    const pitched = (
      id === 'mod_pitched_villa' || id === 'low_2f_townhouse' || id === 'yuyuan_pavilion' ||
      id === 'cbd_jinmao' || id === 'cbd_shanghai_tower' || id === 'cbd_oriental_pearl' || id === 'bund_classic'
    );
    if (pitched) {
      const wh = sy * 0.68;
      const rh = sy * 0.32;
      return [
        { geo: createOpenWallBox(sx, wh, sz, cx, y0, cz), color: pal.wallCol },
        { geo: createPyramidCap(sx * 1.04, rh, sz * 1.04, cx, y0 + wh, cz), color: pal.roofCol },
      ];
    }

    return [
      { geo: createOpenWallBox(sx, sy * 0.94, sz, cx, y0, cz), color: pal.wallCol },
      { geo: createFlatRoofCap(sx, sz, cx, y0 + sy * 0.94, cz), color: pal.roofCol },
    ];
  }

  /**
   * 为单个资产一次性构建 6 级渐进 LOD（LOD0–LOD5）
   * 保证前 4 级（LOD0 / LOD1 / LOD2 / LOD3）全部保留窗户与基本立面特征
   */
  function buildSixTierLODs(id, category, parts, matKey) {
    const { mergeColoredParts } = window.Diorama3D;
    const { infos, refBox, refSize, refCenter, refScale, refVol } = analyzeParts(parts, category);
    const pal = sampleAssetPalette(infos, refBox);

    // LOD0: 100% 全量精模（完整 3D 窗格 + 窗台线 + 阳台 + HVAC + 道路细部）
    const geo0 = mergeColoredParts(parts);

    // LOD1: 去微饰（保真全窗）— 剔除窗台板(sill)与空调/天线等微饰(micro)，全部独立窗格降为 2 面外向片（视觉 100% 保留每扇窗）
    const p1 = [];
    for (const inf of infos) {
      if (inf.role === 'sill' || inf.role === 'micro') continue;
      if (inf.isWindow) {
        const face = inferFaceFromBox(inf, refCenter);
        p1.push({ geo: createOutwardQuad(inf.bb, face), color: inf.item.color });
        continue;
      }
      // 仅剔除极小非窗微件（如门框细铝条、警示柱、井盖小圆片）
      const isTinyNonWin = inf.maxDim < refScale * 0.085 && inf.minDim < 0.20 && inf.vol < refVol * 0.0004;
      if (isTinyNonWin) continue;
      p1.push(inf.item);
    }
    const safeP1 = p1.length >= Math.min(3, parts.length) ? p1 : parts;
    const geo1 = mergeColoredParts(safeP1);

    // LOD2: 平贴窗（保真全窗 + 哑光去贴图）— 剔除层间腰线(ledge)与细小凸出栏杆/护栏/路灯杆，保留 100% 独立窗格（2 面片）+ 门面/屋顶主特征
    const p2 = [];
    for (const inf of infos) {
      if (inf.role === 'sill' || inf.role === 'micro' || inf.role === 'ledge') continue;
      if (inf.isWindow) {
        const face = inferFaceFromBox(inf, refCenter);
        p2.push({ geo: createOutwardQuad(inf.bb, face), color: inf.item.color });
        continue;
      }
      const isSmallTrim = inf.maxDim < refScale * 0.16 && inf.vol < refVol * 0.004;
      const isThinRail = inf.minDim < Math.max(0.14, refScale * 0.015) && inf.maxDim < refScale * 0.48 && category !== '道路系统';
      const isRoofMicro = inf.center.y > refBox.min.y + refSize.y * 0.80 && inf.vol < refVol * 0.012 && inf.maxDim < refScale * 0.28;
      if (isSmallTrim || isThinRail || isRoofMicro) continue;
      p2.push(inf.item);
    }
    const safeP2 = p2.length >= Math.min(3, parts.length) ? p2 : safeP1;
    const geo2 = mergeColoredParts(safeP2);

    // LOD3: 窗带团（保留窗带与基本特征）— 保留主体楼块/退台/屋顶/门头 + 合并同层同立面窗格为连续水平窗带（每层每面 2 面）
    const p3Struct = [];
    for (const inf of infos) {
      if (inf.isWindow || inf.role === 'sill' || inf.role === 'micro' || inf.role === 'ledge') continue;
      const isFlatPlate = inf.minDim < Math.max(0.24, refScale * 0.022) && category !== '道路系统';
      const isSmallMass = inf.vol < refVol * 0.012 && inf.maxDim < refScale * 0.34;
      if (isFlatPlate || isSmallMass) continue;
      p3Struct.push(inf.item);
    }
    let safeP3Struct = p3Struct;
    if (safeP3Struct.length < 2) {
      safeP3Struct = infos.filter(x => !x.isWindow).sort((a, b) => b.vol - a.vol).slice(0, Math.min(4, parts.length)).map(x => x.item);
    }
    const lod3Bands = buildLOD3WindowBands(infos, refCenter);
    const safeP3 = safeP3Struct.concat(lod3Bands);
    const geo3 = mergeColoredParts(safeP3);

    // LOD4: 双色特征体块（远景 750–1800m）
    const p4 = buildLOD4Parts(id, category, refBox, refSize, refCenter, pal);
    const geo4 = mergeColoredParts(p4);

    // LOD5: 10~14 面星球级代理（1800m+）
    const p5 = buildLOD5Parts(id, category, refBox, refSize, refCenter, pal);
    const geo5 = mergeColoredParts(p5);

    const t0 = countTris(geo0);
    const pack = (geo, partCount, useFlatMat, idx) => {
      const tris = countTris(geo);
      return {
        lodIndex: idx,
        key: LOD_LABELS[idx].key,
        badge: LOD_LABELS[idx].badge,
        name: LOD_LABELS[idx].name,
        geo,
        partCount,
        triangles: tris,
        ratioPct: t0 > 0 ? Math.max(0.1, (tris / t0) * 100) : 100,
        useFlatMat,
        matKey,
      };
    };

    const levels = [
      pack(geo0, parts.length, false, 0),
      pack(geo1, safeP1.length, false, 1),
      pack(geo2, safeP2.length, true, 2),
      pack(geo3, safeP3.length, true, 3),
      pack(geo4, p4.length, true, 4),
      pack(geo5, p5.length, true, 5),
    ];

    return {
      levels,
      lod0: levels[0],
      lod1: levels[1],
      lod2: levels[2],
      lod3: levels[3],
      lod4: levels[4],
      lod5: levels[5],
      high: levels[0],
      medium: levels[2],
      low: levels[4],
    };
  }

  /**
   * 双因子（高度 + 远度）LOD 计算器 — 对齐中世纪 V4.3 max(heightLod, distLod)
   */
  function computeDualFactorLOD(camY, dist, cfg) {
    const c = cfg || DEFAULT_LOD_CFG;
    const m = c.distMul || 1.8;
    let hLod = 5;
    if (camY < c.h0) hLod = 0;
    else if (camY < c.h1) hLod = 1;
    else if (camY < c.h2) hLod = 2;
    else if (camY < c.h3) hLod = 3;
    else if (camY < c.h4) hLod = 4;

    let dLod = 5;
    if (dist < c.h0 * m) dLod = 0;
    else if (dist < c.h1 * m) dLod = 1;
    else if (dist < c.h2 * m) dLod = 2;
    else if (dist < c.h3 * m) dLod = 3;
    else if (dist < c.h4 * m) dLod = 4;

    return hLod > dLod ? hLod : dLod;
  }

  window.Diorama3D.ModernLOD6 = {
    DEFAULT_LOD_CFG,
    LOD_LABELS,
    LOD_HEAT_COLORS,
    createFlatMaterials,
    buildSixTierLODs,
    computeDualFactorLOD,
    countTris,
  };
})();
