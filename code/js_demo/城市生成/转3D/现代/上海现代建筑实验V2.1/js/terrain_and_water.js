/**
 * @file js/terrain_and_water.js
 * @description 概念图沙盘地形底板、剖切岸壁（黄浦江S弯/陆家嘴半岛/北岸崇明长岛）与水体构建
 *   坐标系：X 向右（东），Z 向下（南），Y 向上（高程）。
 *   全沙盘尺度约 320 × 280 单位，高度基准：桌面 y = -4.2，水面 y = 0，陆地顶面 y = 3.2。
 */
(function () {
  window.Diorama3D = window.Diorama3D || {};

  function pointInPoly2D(x, z, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], zi = pts[i][1];
      const xj = pts[j][0], zj = pts[j][1];
      const inter = ((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi);
      if (inter) inside = !inside;
    }
    return inside;
  }

  function distToPolyEdge2D(x, z, pts) {
    let minD = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
      const px = a[0] + t * dx, pz = a[1] + t * dz;
      const d = Math.hypot(x - px, z - pz);
      if (d < minD) minD = d;
    }
    return minD;
  }

  /**
   * 概念图三大陆地轮廓（严格还原图1/图2/图3黄浦江S弯、陆家嘴凸咀、右下集装箱港湾与北方长岛）
   */
  const LAND_POLYGONS = {
    // 1. 浦西主城区 + 西南延伸 + 南部港区后方陆地
    puxi: [
      [-132, -74], [-92, -84], [-46, -80], [-20, -68], [-12, -52],
      [-26, -34], [-38, -14], [-36, 10], [-20, 28], [6, 36],
      [28, 44], [26, 62], [24, 92], [38, 110], [82, 114],
      [114, 108], [116, 120], [82, 130], [30, 130], [-32, 122],
      [-86, 108], [-126, 78], [-142, 34], [-144, -22]
    ],
    // 2. 陆家嘴半岛 + 浦东机场东翼（中间S弯内侧凸出半岛 + 右下港口对岸）
    pudong: [
      [-2, -46], [24, -52], [58, -46], [96, -24], [128, -4],
      [148, 22], [150, 56], [134, 72], [104, 62], [72, 48],
      [48, 30], [20, 20], [-8, 12], [-22, -4], [-18, -28]
    ],
    // 3. 集装箱码头半岛（位于右下港湾内，三面临水，对应图2近景）
    portQuay: [
      [54, 54], [96, 52], [118, 66], [116, 94], [64, 98], [48, 84], [48, 64]
    ],
    // 4. 北方绿洲长岛（主岛南段，跨斜拉桥北端）
    northIslandSouth: [
      [-104, -106], [-32, -102], [38, -94], [98, -88], [122, -96],
      [112, -110], [48, -114], [-30, -118], [-98, -118]
    ],
    // 5. 北方最远长岛（狭长水道以北）
    northIslandFar: [
      [-116, -128], [-34, -126], [48, -124], [118, -122], [126, -134],
      [58, -142], [-28, -142], [-108, -138]
    ]
  };

  // 绿地公园晕染中心（让地面呈现图1/图2/图3自然草绿与暖灰城地的渐变融合）
  const GREEN_PATCHES = [
    // 豫园绿带
    { x: -10, z: 58, rx: 32, rz: 26, str: 0.95 },
    // 浦西外滩西侧林荫带与公园
    { x: -64, z: -48, rx: 38, rz: 28, str: 0.72 },
    { x: -96, z: -18, rx: 32, rz: 36, str: 0.65 },
    { x: -78, z: 68, rx: 34, rz: 26, str: 0.60 },
    { x: -115, z: 42, rx: 28, rz: 34, str: 0.75 },
    { x: -34, z: 102, rx: 40, rz: 20, str: 0.68 },
    { x: 24, z: 106, rx: 32, rz: 18, str: 0.72 },
    // 陆家嘴外缘与浦东绿地
    { x: 74, z: -18, rx: 34, rz: 24, str: 0.70 },
    { x: 108, z: 14, rx: 28, rz: 24, str: 0.75 },
    { x: 52, z: 16, rx: 22, rz: 18, str: 0.52 },
    { x: 24, z: -38, rx: 24, rz: 16, str: 0.55 },
    // 北方长岛几乎全绿
    { x: 0, z: -110, rx: 140, rz: 20, str: 0.96 },
    { x: 0, z: -134, rx: 140, rz: 18, str: 0.98 },
  ];

  /**
   * 构建带剖切侧面与顶面草地/城地渐变的陆地板块
   */
  function buildLandSlab(pts, topY, bottomY, mats, isPort = false) {
    const group = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i][0], -pts[i][1]);
    }
    shape.closePath();

    const depth = topY - bottomY;
    const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: depth,
      bevelEnabled: true,
      bevelThickness: 0.35,
      bevelSize: 0.35,
      bevelSegments: 2,
      curveSegments: 1,
    });
    // ExtrudeGeometry 沿 +Z 拉伸，旋转 -90°X 后，原 (x, -z) 映射到世界 (x, y, z)
    extrudeGeo.rotateX(-Math.PI / 2);
    extrudeGeo.translate(0, bottomY, 0);

    // 仅保留侧面岸壁材质（ExtrudeGeometry groups: 0=顶底盖, 1=侧面）
    const srgb = window.Diorama3D.srgb;
    const urbanBase = srgb(isPort ? 0xcac6bd : 0xcfc9bc);
    const grassLush = srgb(0x52962a);
    const grassLight = srgb(0x74b53c);
    const edgeDark = srgb(0x8f8878);

    // 为顶面生成细分网格以呈现平滑的绿地/城地顶点渐变
    const pos = extrudeGeo.attributes.position;
    const count = pos.count;
    const colors = new Float32Array(count * 3);
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);

      if (vy > topY - 0.5) {
        if (isPort) {
          tmp.copy(urbanBase);
        } else {
          let gWeight = 0.0;
          for (const gp of GREEN_PATCHES) {
            const dx = (vx - gp.x) / gp.rx;
            const dz = (vz - gp.z) / gp.rz;
            const d2 = dx * dx + dz * dz;
            if (d2 < 1.3) {
              const w = Math.max(0, 1 - d2 / 1.3) * gp.str;
              if (w > gWeight) gWeight = w;
            }
          }
          // 叠加柔和噪点
          const n = 0.5 + 0.5 * Math.sin(vx * 0.09) * Math.cos(vz * 0.11);
          tmp.copy(urbanBase).lerp(n > 0.5 ? grassLush : grassLight, Math.min(1, gWeight));
        }
        // 靠水边缘轻微压暗勾边
        const ed = distToPolyEdge2D(vx, vz, pts);
        if (ed < 2.2) tmp.lerp(edgeDark, (1 - ed / 2.2) * 0.35);
      } else {
        tmp.copy(edgeDark);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    extrudeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const slabMesh = new THREE.Mesh(extrudeGeo, [mats.landBase, mats.landRim]);
    slabMesh.receiveShadow = true;
    slabMesh.castShadow = true;
    group.add(slabMesh);

    // 在顶面再叠加一层细密顶点着色的草地/广场贴地微起伏层，消除大三角形顶点色插值生硬感
    if (!isPort) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of pts) {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minZ) minZ = p[1];
        if (p[1] > maxZ) maxZ = p[1];
      }
      const step = 6.0;
      const gPos = [];
      const gCol = [];
      const pushTri = (ax, az, bx, bz, cx, cz) => {
        const verts = [[ax, az], [bx, bz], [cx, cz]];
        for (const [x, z] of verts) {
          let gw = 0;
          for (const gp of GREEN_PATCHES) {
            const dx = (x - gp.x) / gp.rx;
            const dz = (z - gp.z) / gp.rz;
            const d2 = dx * dx + dz * dz;
            if (d2 < 1.35) {
              const w = Math.pow(Math.max(0, 1 - d2 / 1.35), 0.75) * gp.str;
              if (w > gw) gw = w;
            }
          }
          const n = 0.5 + 0.5 * Math.sin(x * 0.13 + z * 0.07) * Math.cos(z * 0.11 - x * 0.05);
          tmp.copy(urbanBase).lerp(n > 0.45 ? grassLush : grassLight, Math.min(1, gw));
          gPos.push(x, topY + 0.44, z);
          gCol.push(tmp.r, tmp.g, tmp.b);
        }
      };

      for (let x = minX; x < maxX; x += step) {
        for (let z = minZ; z < maxZ; z += step) {
          const x1 = x + step, z1 = z + step;
          const c00 = pointInPoly2D(x, z, pts) && distToPolyEdge2D(x, z, pts) > 1.4;
          const c10 = pointInPoly2D(x1, z, pts) && distToPolyEdge2D(x1, z, pts) > 1.4;
          const c11 = pointInPoly2D(x1, z1, pts) && distToPolyEdge2D(x1, z1, pts) > 1.4;
          const c01 = pointInPoly2D(x, z1, pts) && distToPolyEdge2D(x, z1, pts) > 1.4;
          if (c00 && c10 && c11) pushTri(x, z, x1, z1, x1, z);
          if (c00 && c11 && c01) pushTri(x, z, x, z1, x1, z1);
        }
      }
      if (gPos.length > 0) {
        const overlayGeo = new THREE.BufferGeometry();
        overlayGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
        overlayGeo.setAttribute('color', new THREE.Float32BufferAttribute(gCol, 3));
        overlayGeo.computeVertexNormals();
        const overlayMesh = new THREE.Mesh(overlayGeo, mats.landBase);
        overlayMesh.receiveShadow = true;
        group.add(overlayMesh);
      }
    }

    // 沿岸浅白水际线/波浪轮廓线
    const foamPts = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      foamPts.push(new THREE.Vector3(a[0], 0.12, a[1]), new THREE.Vector3(b[0], 0.12, b[1]));
    }
    const foamGeo = new THREE.BufferGeometry().setFromPoints(foamPts);
    const foamMat = new THREE.LineBasicMaterial({
      color: srgb(0xcfe5f0),
      transparent: true,
      opacity: 0.45,
    });
    group.add(new THREE.LineSegments(foamGeo, foamMat));

    return group;
  }

  function buildTerrainAndWater(scene, mats) {
    const group = new THREE.Group();
    group.name = 'TerrainAndWater';

    // 1. 复古地图展示桌面（圆角厚木/纸板沙盘展台感，对应图3全景边缘）
    const tableGeo = new THREE.BoxGeometry(460, 4.0, 420);
    const tableMesh = new THREE.Mesh(tableGeo, mats.tabletop);
    tableMesh.position.set(0, -6.4, -4);
    tableMesh.receiveShadow = true;
    group.add(tableMesh);

    // 2. 河海深水底床 + 半透明水体（限定在沙盘海域范围内）
    const waterShape = new THREE.Shape();
    const wPts = [
      [-150, -148], [156, -148], [160, 82], [122, 134], [-146, 134], [-156, -20]
    ];
    waterShape.moveTo(wPts[0][0], -wPts[0][1]);
    for (let i = 1; i < wPts.length; i++) waterShape.lineTo(wPts[i][0], -wPts[i][1]);
    waterShape.closePath();

    const bedGeo = new THREE.ShapeGeometry(waterShape);
    bedGeo.rotateX(-Math.PI / 2);
    const bedMesh = new THREE.Mesh(bedGeo, mats.seabed);
    bedMesh.position.y = -4.25;
    group.add(bedMesh);

    const waterGeo = new THREE.ShapeGeometry(waterShape);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMesh = new THREE.Mesh(waterGeo, mats.water);
    waterMesh.position.y = 0.0;
    waterMesh.receiveShadow = true;
    group.add(waterMesh);

    // 3. 五大陆地板块（带剖切岸壁）
    const TOP_Y = 3.2;
    const BOT_Y = -4.2;
    group.add(buildLandSlab(LAND_POLYGONS.puxi, TOP_Y, BOT_Y, mats, false));
    group.add(buildLandSlab(LAND_POLYGONS.pudong, TOP_Y, BOT_Y, mats, false));
    group.add(buildLandSlab(LAND_POLYGONS.portQuay, TOP_Y + 0.15, BOT_Y, mats, true));
    group.add(buildLandSlab(LAND_POLYGONS.northIslandSouth, TOP_Y - 0.2, BOT_Y, mats, false));
    group.add(buildLandSlab(LAND_POLYGONS.northIslandFar, TOP_Y - 0.2, BOT_Y, mats, false));

    scene.add(group);

    return {
      group,
      waterMesh,
      topY: TOP_Y + 0.38,
      polygons: LAND_POLYGONS,
      isOnLand(x, z, margin = 2.5) {
        for (const key of ['puxi', 'pudong', 'northIslandSouth', 'northIslandFar']) {
          const poly = LAND_POLYGONS[key];
          if (pointInPoly2D(x, z, poly) && distToPolyEdge2D(x, z, poly) >= margin) {
            return key;
          }
        }
        return null;
      },
      pointInPoly2D,
      distToPolyEdge2D,
    };
  }

  window.Diorama3D.buildTerrainAndWater = buildTerrainAndWater;
})();
