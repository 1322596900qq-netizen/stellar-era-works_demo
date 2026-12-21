/**
 * poly_building_gen.js — 任意多边形 / 任意角度弯折现代建筑 3D 实时生成器
 * 支持：
 * - 4 类建筑：住宅 (residential) / 商业CBD (commercial) / 工业厂房 (industrial) / 公共设施 (civic)
 * - 3 档密度：低密度 (1–3F 院落独栋) / 中密度 (4–8F 任意多边形逐边排窗) / 高密度 (异形满铺裙楼 + MIR正交主塔 或 满铺异形高塔)
 * - 3 级保窗 LOD：LOD0 全量立体窗框与微饰 / LOD1 去微饰保 2-tri 外贴窗 / LOD2 平贴窗哑光极简
 * - 坡地自动地下挡土裙座（任意坡度不悬空）
 */
(function () {
  'use strict';

  window.PolyGen = window.PolyGen || {};

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 2D 坐标 (x, y) 映射到 Three.js 3D 坐标 (x, elev, -y) — 注意 THREE.Shape.extrude 后绕 X 转 -90° 时 (sx, sy) → (sx, 0, -sy)
  function to3D(x, y, elev = 0) {
    return new THREE.Vector3(x, elev, -y);
  }

  function makeExtrudedSlab(ccwPoly, yBottom, height, material) {
    const shape = new THREE.Shape();
    ccwPoly.forEach((p, i) => {
      if (i === 0) shape.moveTo(p.x, p.y);
      else shape.lineTo(p.x, p.y);
    });
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: height,
      bevelEnabled: false,
      curveSegments: 1,
    });
    // 将 XY 拉伸(+Z) 旋转至 XZ 平面向上(+Y)
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, yBottom, 0);
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function makeEdgeBox(a, b, nx, ny, alongCenter, w, h, d, yCenter, outOffset, mat) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len, ty = dy / len;
    const px = a.x + tx * alongCenter + nx * outOffset;
    const py = a.y + ty * alongCenter + ny * outOffset;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(px, yCenter, -py);
    // 盒子的局部 +X 沿边方向 (tx, 0, -ty)，局部 +Z 沿外法线 (nx, 0, -ny)
    // 因为 2D(x, y) → 3D(x, 0, -y)，CCW 外法线 (ty, -tx) 映射到 3D (ty, 0, tx)，
    // 绕 Y 旋转 angle = atan2(dy, dx) 使局部 +X → (cos, 0, -sin) = (tx, 0, -ty)，局部 +Z → (sin, 0, cos) = (ty, 0, tx)！完美吻合！
    mesh.rotation.y = Math.atan2(dy, dx);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function makeEdgeQuad(a, b, nx, ny, alongCenter, w, h, yCenter, outOffset, mat) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len, ty = dy / len;
    const px = a.x + tx * alongCenter + nx * outOffset;
    const py = a.y + ty * alongCenter + ny * outOffset;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(px, yCenter, -py);
    mesh.rotation.y = Math.atan2(dy, dx);
    return mesh;
  }

  function createPalette(type, rng, lod) {
    const isFlat = (lod === 'lod2');
    const mk = (hex, r = 0.86, m = 0.04) => new THREE.MeshStandardMaterial({
      color: hex,
      roughness: isFlat ? Math.max(0.86, r) : r,
      metalness: isFlat ? 0.02 : m,
    });
    const pick = (arr) => arr[Math.floor(rng() * arr.length)];

    if (type === 'commercial') {
      return {
        wall: mk(pick([0xdce2e8, 0xe2dfd7, 0xcbd5e1, 0xe8e4db]), 0.72, 0.10),
        podium: mk(pick([0x5a6573, 0x6b7280, 0x4b5563]), 0.78, 0.14),
        trim: mk(0xc5cdd6, 0.76, 0.16),
        glass: mk(pick([0x2f6387, 0x3b7699, 0x2a5675]), isFlat ? 0.80 : 0.34, isFlat ? 0.05 : 0.28),
        warm: mk(0xe2be79, 0.58, 0.05),
        frame: mk(0x36414d, 0.65, 0.25),
        accent: mk(pick([0xd95f36, 0x2563eb, 0x0f766e]), 0.65, 0.08),
        roof: mk(0x646e78, 0.88, 0.08),
        yard: mk(0xc4c9c2, 0.92, 0.02),
      };
    }
    if (type === 'industrial') {
      return {
        wall: mk(pick([0xb9bec4, 0xc7c2b8, 0xa8b2bc]), 0.84, 0.18),
        podium: mk(0x737980, 0.90, 0.10),
        trim: mk(0xd99b26, 0.75, 0.12),
        glass: mk(0x3a5468, isFlat ? 0.85 : 0.45, 0.15),
        warm: mk(0xdab870, 0.65, 0.05),
        frame: mk(0x474f57, 0.72, 0.28),
        accent: mk(pick([0xc94a38, 0xd98a2b, 0x3b6e8c]), 0.72, 0.14),
        roof: mk(0x7c858e, 0.82, 0.22),
        yard: mk(0x9ca19e, 0.94, 0.02),
      };
    }
    if (type === 'civic') {
      return {
        wall: mk(pick([0xeeeae0, 0xe8e5dd, 0xe2e8ec]), 0.82, 0.04),
        podium: mk(0x9a9c99, 0.88, 0.05),
        trim: mk(0xd4cfc2, 0.80, 0.06),
        glass: mk(0x3c7194, isFlat ? 0.80 : 0.38, 0.22),
        warm: mk(0xe5c98a, 0.60, 0.04),
        frame: mk(0x4b5563, 0.70, 0.15),
        accent: mk(pick([0xd63d35, 0x2b6cb0, 0x2f855a]), 0.68, 0.06),
        roof: mk(0x6e767e, 0.86, 0.08),
        yard: mk(0x88ab75, 0.92, 0.02),
      };
    }
    // residential
    return {
      wall: mk(pick([0xeae3d5, 0xe5d8c6, 0xdde2e6, 0xebe6dc]), 0.86, 0.03),
      podium: mk(pick([0x7c828a, 0x8b8478, 0x6f7780]), 0.88, 0.04),
      trim: mk(0xd4ccbc, 0.84, 0.04),
      glass: mk(0x3b6078, isFlat ? 0.82 : 0.42, 0.18),
      warm: mk(0xe0bc78, 0.56, 0.04),
      frame: mk(0x4c545e, 0.72, 0.12),
      accent: mk(pick([0xc84b36, 0x2e6ca4, 0x3b7a57, 0xd47634]), 0.75, 0.05),
      roof: mk(0x6c737a, 0.88, 0.06),
      yard: mk(0x7ca668, 0.92, 0.02),
    };
  }

  /**
   * 逐边模数立面展开器（自动避让锐角转角，支持 LOD0 / LOD1 / LOD2 保窗抽稀）
   */
  function decoratePolygonEdges(group, ccwPoly, info, opts) {
    const { edges, innerAngles } = info;
    const {
      yStart, floors, floorH, groundH, type, lod, mats, rng,
      hasGroundShop = true, hasBalcony = false, isCurtainWall = false,
    } = opts;

    const bayW = isCurtainWall ? 3.2 : (type === 'industrial' ? 4.4 : 3.0);
    const protrude = (lod === 'lod0') ? 0.28 : 0.04;

    edges.forEach((e, ei) => {
      if (e.len < 3.4) return;
      // 锐角转角动态避让保护：防止相邻两面窗户在尖角打架穿模
      const angA = innerAngles[ei];
      const angB = innerAngles[(ei + 1) % ccwPoly.length];
      const marginA = Math.min(e.len * 0.28, Math.max(0.75, angA < 1.3 ? 0.75 / Math.tan(Math.max(0.35, angA * 0.5)) : 0.75));
      const marginB = Math.min(e.len * 0.28, Math.max(0.75, angB < 1.3 ? 0.75 / Math.tan(Math.max(0.35, angB * 0.5)) : 0.75));
      const usable = e.len - marginA - marginB;
      if (usable < 1.8) return;

      const nBays = Math.max(1, Math.floor(usable / bayW));
      const step = usable / nBays;

      // 1. 首层临街立面（商铺橱窗/工业卷帘门/入户门头）
      if (groundH > 0) {
        for (let bi = 0; bi < nBays; bi++) {
          const cx = marginA + (bi + 0.5) * step;
          if (type === 'industrial') {
            const isDoor = (bi === Math.floor(nBays / 2));
            const w = step * (isDoor ? 0.72 : 0.62);
            const h = isDoor ? Math.min(groundH * 0.78, 3.4) : 1.4;
            const yc = yStart + (isDoor ? h * 0.5 + 0.05 : groundH * 0.65);
            if (lod === 'lod2') {
              group.add(makeEdgeQuad(e.a, e.b, e.nx, e.ny, cx, w, h, yc, 0.06, isDoor ? mats.frame : mats.glass));
            } else {
              group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, cx, w, h, 0.14, yc, 0.06, isDoor ? mats.frame : mats.glass));
            }
          } else if (hasGroundShop) {
            const w = step * 0.76;
            const h = Math.min(2.5, groundH * 0.64);
            const yc = yStart + h * 0.5 + 0.25;
            if (lod === 'lod2') {
              group.add(makeEdgeQuad(e.a, e.b, e.nx, e.ny, cx, w, h, yc, 0.06, mats.glass));
            } else {
              group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, cx, w, h, 0.12, yc, 0.06, mats.glass));
              if (lod === 'lod0') {
                // 彩色雨棚 + 门头招牌（仅 LOD0）
                group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, cx, step * 0.84, 0.12, 0.75, yStart + h + 0.35, 0.38, bi % 2 === 0 ? mats.accent : mats.trim));
                group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, cx, step * 0.82, 0.48, 0.18, yStart + groundH - 0.38, 0.10, mats.accent));
              }
            }
          }
        }
      }

      // 2. 标准层逐层排窗 / 幕墙 / 阳台
      const baseFloorY = yStart + groundH;
      for (let f = 0; f < floors; f++) {
        const fy = baseFloorY + f * floorH + floorH * 0.5;
        // 水平腰线（仅 LOD0/LOD1 的商业或中式楼）
        if (lod === 'lod0' && isCurtainWall) {
          group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, marginA + usable * 0.5, usable + 0.4, 0.18, 0.16, baseFloorY + f * floorH, 0.08, mats.trim));
        }
        for (let bi = 0; bi < nBays; bi++) {
          const cx = marginA + (bi + 0.5) * step;
          const isWarm = ((f * 5 + bi * 3 + ei * 7) % 6 === 0);
          const winMat = isWarm ? mats.warm : mats.glass;
          const winW = isCurtainWall ? step * 0.82 : step * 0.58;
          const winH = isCurtainWall ? floorH * 0.72 : floorH * 0.52;

          if (lod === 'lod2') {
            // LOD2：纯 2-tri 平贴窗（零凸起、极低面数、保留完整窗户韵律）
            group.add(makeEdgeQuad(e.a, e.b, e.nx, e.ny, cx, winW, winH, fy + 0.05, 0.06, winMat));
          } else if (lod === 'lod1') {
            // LOD1：去微饰，保留外贴 2-tri 窗 + 简化阳台体积
            group.add(makeEdgeQuad(e.a, e.b, e.nx, e.ny, cx, winW, winH, fy + 0.05, 0.06, winMat));
            if (hasBalcony && bi % 2 === 0 && e.len > 7) {
              group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, cx, step * 0.74, 0.95, 0.42, fy - floorH * 0.24, 0.21, mats.trim));
            }
          } else {
            // LOD0：全量立体窗框 + 阳台 + 空调外机 / 幕墙竖挺
            if (hasBalcony && bi % 2 === 0 && e.len > 7) {
              group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, cx, step * 0.78, 0.96, 0.56, fy - floorH * 0.22, 0.28, mats.trim));
              group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, cx, step * 0.70, winH * 0.88, 0.44, fy + floorH * 0.14, 0.22, winMat));
              group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, cx, step * 0.82, 0.12, 0.62, fy + floorH * 0.38, 0.30, mats.frame));
            } else {
              group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, cx, winW, winH, 0.12, fy + 0.05, 0.06, winMat));
              group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, cx, winW + 0.16, 0.12, 0.20, fy - winH * 0.5, 0.10, mats.trim));
              if (isCurtainWall) {
                group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, cx - step * 0.46, 0.14, floorH * 0.96, protrude, fy, protrude * 0.5, mats.frame));
              } else if (type === 'residential' && bi % 2 === 1) {
                // 空调外机
                group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, cx + step * 0.26, 0.55, 0.42, 0.28, fy - 0.55, 0.16, mats.trim));
              }
            }
          }
        }
      }
    });
  }

  /**
   * 屋顶女儿墙 + 机电设备 / 屋顶招牌 / 直升机停机坪
   */
  function addRoofDetails(group, ccwPoly, mir, roofY, type, lod, mats) {
    // 沿多边形边做简洁女儿墙（LOD0/LOD1）
    if (lod !== 'lod2') {
      const info = window.PolyGen.Math.analyzePolygonEdges(ccwPoly);
      info.edges.forEach(e => {
        if (e.len < 1.5) return;
        group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, e.len * 0.5, e.len, 0.55, 0.28, roofY + 0.27, -0.14, mats.trim));
      });
    }
    if (!mir) return;
    // 核心机房 / 屋顶设备
    const coreW = Math.min(mir.w * 0.36, 6.0);
    const coreD = Math.min(mir.d * 0.36, 5.2);
    const mech = new THREE.Mesh(new THREE.BoxGeometry(coreW, 2.2, coreD), mats.roof);
    mech.position.set(mir.cx, roofY + 1.1, -mir.cy);
    mech.rotation.y = mir.angle;
    mech.castShadow = true;
    group.add(mech);

    if (lod === 'lod0') {
      if (type === 'civic' && Math.min(mir.w, mir.d) >= 7) {
        // 屋顶直升机停机坪
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.16, 18), mats.podium);
        pad.position.set(mir.cx + mir.ux * (mir.w * 0.18), roofY + 0.12, -(mir.cy + mir.uy * (mir.w * 0.18)));
        group.add(pad);
      } else if (type === 'industrial') {
        // 工业排风烟囱
        for (const off of [-0.25, 0.25]) {
          const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 4.2, 10), mats.accent);
          stack.position.set(mir.cx + mir.ux * (mir.w * off), roofY + 2.1, -(mir.cy + mir.uy * (mir.w * off)));
          stack.castShadow = true;
          group.add(stack);
        }
      } else if (type === 'residential') {
        // 屋顶灯箱招牌
        const sign = new THREE.Mesh(new THREE.BoxGeometry(Math.min(mir.w * 0.55, 8), 1.4, 0.24), mats.accent);
        sign.position.set(mir.cx, roofY + 1.5, -mir.cy);
        sign.rotation.y = mir.angle;
        sign.castShadow = true;
        group.add(sign);
      }
    }
  }

  /**
   * 规则定向矩形多边形生成（用于低密独栋 / 高密 MIR 主塔）
   */
  function makeRectPoly(cx, cy, w, d, ux, uy, vx, vy) {
    const hw = w * 0.5, hd = d * 0.5;
    return window.PolyGen.Math.ensureCCW([
      { x: cx - ux * hw - vx * hd, y: cy - uy * hw - vy * hd },
      { x: cx + ux * hw - vx * hd, y: cy + uy * hw - vy * hd },
      { x: cx + ux * hw + vx * hd, y: cy + uy * hw + vy * hd },
      { x: cx - ux * hw + vx * hd, y: cy - uy * hw + vy * hd },
    ]);
  }

  /**
   * 主入口：给定任意多边形 + 类型 + 密度 + LOD + 地形坡度 → 生成 3D 现代建筑 Group
   */
  function generateBuilding(rawPoly, options = {}) {
    const M = window.PolyGen.Math;
    const ccwPoly = M.ensureCCW(rawPoly);
    const {
      type = 'residential',
      density = 'medium', // 'low' | 'medium' | 'high'
      lod = 'lod0',       // 'lod0' | 'lod1' | 'lod2'
      highMode = 'podium_tower', // 'podium_tower' | 'full_poly'
      slopeDeg = 0,
      seed = 101,
    } = options;

    const rng = mulberry32(seed);
    const mats = createPalette(type, rng, lod);
    const group = new THREE.Group();
    const obb = M.computeOBB(ccwPoly);
    const area = M.polyArea(ccwPoly);
    const mir = M.findInscribedRect(ccwPoly, density === 'low' ? 1.8 : 1.4);
    const info = M.analyzePolygonEdges(ccwPoly);

    // 1. 坡地自动地下挡土基座（地形倾斜时，按顶点最大高差自动向下延展混凝土基座，绝不悬空）
    const slopeRad = (slopeDeg * Math.PI) / 180;
    let foundationDepth = 0.25;
    if (slopeDeg > 0.1) {
      let maxDrop = 0;
      for (const p of ccwPoly) {
        const drop = Math.abs(p.x) * Math.tan(slopeRad);
        if (drop > maxDrop) maxDrop = drop;
      }
      foundationDepth = maxDrop + 1.2;
      group.add(makeExtrudedSlab(ccwPoly, -foundationDepth, foundationDepth, mats.podium));
    }

    let summary = { strategy: '', floors: 0, height: 0, area: Math.round(area) };

    // ==================== 低密度 (1–3F 独栋 / 院落 / 小厂房) ====================
    if (density === 'low') {
      // 整个任意多边形铺设院落/停车坪垫底（吃掉所有异形边角）
      group.add(makeExtrudedSlab(ccwPoly, 0, 0.22, mats.yard));
      // 院墙（仅 LOD0）
      if (lod === 'lod0') {
        info.edges.forEach((e, idx) => {
          if (idx === 0 || e.len < 2) return; // 留出主入口边
          group.add(makeEdgeBox(e.a, e.b, e.nx, e.ny, e.len * 0.5, e.len, 0.95, 0.22, 0.65, -0.11, mats.trim));
        });
      }
      const bw = Math.min(mir.w * 0.86, type === 'industrial' ? 24 : 13.5);
      const bd = Math.min(mir.d * 0.86, type === 'industrial' ? 16 : 11.0);
      const bPoly = makeRectPoly(mir.cx, mir.cy, Math.max(4.5, bw), Math.max(4.5, bd), mir.ux, mir.uy, mir.vx, mir.vy);
      const bInfo = M.analyzePolygonEdges(bPoly);
      const floors = type === 'industrial' ? 1 : (type === 'commercial' ? 2 : (2 + Math.floor(rng() * 2)));
      const groundH = type === 'industrial' ? 5.6 : 3.4;
      const floorH = 3.0;
      const totalH = groundH + Math.max(0, floors - 1) * floorH;

      group.add(makeExtrudedSlab(bPoly, 0.22, totalH, mats.wall));
      decoratePolygonEdges(group, bPoly, bInfo, {
        yStart: 0.22,
        floors: Math.max(0, floors - 1),
        floorH,
        groundH,
        type,
        lod,
        mats,
        rng,
        hasGroundShop: type !== 'residential',
        hasBalcony: type === 'residential',
        isCurtainWall: false,
      });
      // 屋顶微坡 / 挑檐
      group.add(makeExtrudedSlab(bPoly, 0.22 + totalH, 0.42, mats.roof));
      if (type === 'industrial' && lod !== 'lod2') {
        // 厂区储罐
        const silo = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 5.2, 14), mats.trim);
        silo.position.set(mir.cx + mir.ux * (bw * 0.42), 2.8, -(mir.cy + mir.uy * (bw * 0.42)));
        silo.castShadow = true;
        group.add(silo);
      }
      summary = { strategy: '管线A · 低密院落 + MIR 独栋等比落位', floors, height: totalH + 0.64, area: Math.round(area) };
    }

    // ==================== 中密度 (4–8F 任意多边形满铺 + 逐边排窗) ====================
    else if (density === 'medium') {
      const floors = type === 'industrial' ? 2 : (4 + Math.floor(rng() * 4));
      const groundH = type === 'industrial' ? 5.2 : 3.8;
      const floorH = type === 'industrial' ? 4.2 : 3.05;
      const upperFloors = Math.max(1, floors - 1);
      const upperH = upperFloors * floorH;
      const totalH = groundH + upperH;

      // 首层裙座 + 上层主体（100% 贴合任意梯形/五边形/L形/125°弯折带！）
      group.add(makeExtrudedSlab(ccwPoly, 0, groundH, mats.podium));
      group.add(makeExtrudedSlab(ccwPoly, groundH, upperH, mats.wall));

      decoratePolygonEdges(group, ccwPoly, info, {
        yStart: 0,
        floors: upperFloors,
        floorH,
        groundH,
        type,
        lod,
        mats,
        rng,
        hasGroundShop: type !== 'civic',
        hasBalcony: type === 'residential',
        isCurtainWall: type === 'commercial' || type === 'civic',
      });
      addRoofDetails(group, ccwPoly, mir, totalH, type, lod, mats);
      summary = { strategy: '管线C · 任意多边形原生拉伸 + 逐边防撞排窗', floors, height: totalH + 2.2, area: Math.round(area) };
    }

    // ==================== 高密度 (12–24F 异形裙楼 + MIR 正交主塔 / 满铺高塔) ====================
    else {
      const podiumFloors = type === 'industrial' ? 2 : 3;
      const podiumGroundH = 4.2;
      const podiumFloorH = 3.4;
      const podiumH = podiumGroundH + (podiumFloors - 1) * podiumFloorH;
      const towerFloors = type === 'industrial' ? 5 : (10 + Math.floor(rng() * 10));
      const towerFloorH = 3.2;
      const towerH = towerFloors * towerFloorH;

      // 底层裙楼 100% 贴满任意多边形地界（街道界面 0 白洞）
      group.add(makeExtrudedSlab(ccwPoly, 0, podiumH, mats.podium));
      decoratePolygonEdges(group, ccwPoly, info, {
        yStart: 0,
        floors: podiumFloors - 1,
        floorH: podiumFloorH,
        groundH: podiumGroundH,
        type: type === 'residential' ? 'commercial' : type,
        lod,
        mats,
        rng,
        hasGroundShop: true,
        hasBalcony: false,
        isCurtainWall: true,
      });

      const useFullPolyTower = (highMode === 'full_poly') || (Math.min(mir.w, mir.d) < 6.5);
      const towerPoly = useFullPolyTower
        ? ccwPoly
        : makeRectPoly(mir.cx, mir.cy, Math.min(mir.w * 0.92, 24), Math.min(mir.d * 0.92, 22), mir.ux, mir.uy, mir.vx, mir.vy);
      const towerInfo = M.analyzePolygonEdges(towerPoly);

      // 主塔垂直升起
      group.add(makeExtrudedSlab(towerPoly, podiumH, towerH, mats.wall));
      decoratePolygonEdges(group, towerPoly, towerInfo, {
        yStart: podiumH,
        floors: towerFloors,
        floorH: towerFloorH,
        groundH: 0,
        type,
        lod,
        mats,
        rng,
        hasGroundShop: false,
        hasBalcony: type === 'residential',
        isCurtainWall: type !== 'residential',
      });

      // 顶部退台冠部 + 塔尖/机房
      const crownH = 2.6;
      const crownPoly = makeRectPoly(mir.cx, mir.cy, Math.max(4, mir.w * 0.56), Math.max(4, mir.d * 0.56), mir.ux, mir.uy, mir.vx, mir.vy);
      group.add(makeExtrudedSlab(crownPoly, podiumH + towerH, crownH, mats.podium));
      if (lod === 'lod0' && type === 'commercial') {
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.25, 6.5, 8), mats.trim);
        spire.position.set(mir.cx, podiumH + towerH + crownH + 3.25, -mir.cy);
        spire.castShadow = true;
        group.add(spire);
      }

      summary = {
        strategy: useFullPolyTower ? '管线C · 满铺异形高塔（逐边幕墙）' : '管线C+B · 异形满铺裙楼 + MIR 正交主塔',
        floors: podiumFloors + towerFloors,
        height: podiumH + towerH + crownH,
        area: Math.round(area),
      };
    }

    // 统计三角面
    let tris = 0;
    group.traverse(ch => {
      if (ch.isMesh && ch.geometry) {
        const g = ch.geometry;
        const n = g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0);
        tris += Math.round(n / 3);
      }
    });
    summary.tris = tris;
    summary.obbW = obb ? obb.w : 0;
    summary.obbD = obb ? obb.h : 0;
    summary.verts = ccwPoly.length;

    return { group, summary, mir };
  }

  window.PolyGen.generateBuilding = generateBuilding;
})();
