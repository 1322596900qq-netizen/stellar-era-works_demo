/**
 * city_builder_v2.js
 * 使用 V2.0 高精细资产库（20 套中世纪同级模型）组装完整上海现代城市微缩沙盘。
 * 所有现代建筑、道路高架、车辆、岸桥、货轮、豫园与植被均复用 asset_library_v2.js 精细网格并合批渲染。
 */
(function () {
  'use strict';

  window.Diorama3D = window.Diorama3D || {};

  function createRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function makeBox(w, h, d, x, y, z, ry) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    return g;
  }

  function spawnAssetMesh(asset, mats) {
    const m = new THREE.Mesh(asset.geo, mats[asset.matKey] || mats.cityClay);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  /**
   * 精细陆家嘴配楼（带裙房、玻璃分格、竖向立柱与屋顶设备间）
   */
  function buildDetailedCompanionTower(w, h, d, cWall, cAccent, chamferTop, mats) {
    const { srgb, mergeColoredParts } = window.Diorama3D;
    const p = [];
    const colMain = srgb(cWall);
    const colLight = srgb(cAccent);
    const colRib = srgb(0x64798a);
    const colStone = srgb(0x9b9890);

    // 商业裙房
    p.push({ geo: makeBox(w + 1.0, 2.6, d + 1.0, 0, 1.3, 0), color: colStone });
    p.push({ geo: makeBox(w + 0.4, 0.35, d + 0.4, 0, 2.75, 0), color: colLight });

    // 主体塔身
    p.push({ geo: makeBox(w, h - 2.6, d, 0, 2.6 + (h - 2.6) * 0.5, 0), color: colMain });

    // 竖向幕墙金属肋条
    for (let i = -2; i <= 2; i++) {
      const ox = (i / 2) * (w * 0.44);
      p.push({ geo: makeBox(0.16, h - 3.0, d + 0.16, ox, 2.6 + (h - 2.6) * 0.5, 0), color: colRib });
      const oz = (i / 2) * (d * 0.44);
      p.push({ geo: makeBox(w + 0.16, h - 3.0, 0.16, 0, 2.6 + (h - 2.6) * 0.5, oz), color: colRib });
    }

    // 水平腰线与避难层
    const bands = Math.max(3, Math.floor(h / 4.2));
    for (let i = 1; i <= bands; i++) {
      const by = 2.6 + (i / (bands + 0.5)) * (h - 2.6);
      p.push({ geo: makeBox(w + 0.24, 0.28, d + 0.24, 0, by, 0), color: colLight });
    }

    // 屋顶皇冠 / 尖顶 + 设备间
    if (chamferTop) {
      const cap = new THREE.ConeGeometry(Math.min(w, d) * 0.62, 4.4, 4);
      cap.rotateY(Math.PI * 0.25);
      cap.translate(0, h + 2.2, 0);
      p.push({ geo: cap, color: colLight });
    } else {
      p.push({ geo: makeBox(w + 0.18, 0.85, d + 0.18, 0, h + 0.42, 0), color: colLight });
      p.push({ geo: makeBox(w * 0.52, 1.3, d * 0.48, 0, h + 1.05, 0), color: colStone });
    }

    const m = new THREE.Mesh(mergeColoredParts(p), mats.landmarkGlass);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  /**
   * 精细豫园周边古典厅堂（台基、朱红立柱、白墙灰窗、双坡飞檐黑瓦、脊饰）
   */
  function pushDetailedChineseHall(parts, cx, yBase, cz, w, d, wallH, roofH, yaw) {
    const { srgb } = window.Diorama3D;
    const baseStone = srgb(0xdcd6c8);
    const wallWhite = srgb(0xf2ede2);
    const pillarRed = srgb(0x9e3028);
    const darkRoof = srgb(0x2d3339);
    const ridgeCol = srgb(0x4a525a);
    const winCol = srgb(0x3a4854);

    const add = (g, col) => {
      g.rotateY(yaw);
      g.translate(cx, yBase, cz);
      parts.push({ geo: g, color: col });
    };

    // 石台基
    add(makeBox(w + 0.9, 0.55, d + 0.9, 0, 0.275, 0), baseStone);
    // 白墙主体
    add(makeBox(w - 0.5, wallH, d - 0.5, 0, 0.55 + wallH * 0.5, 0), wallWhite);
    // 窗格
    add(makeBox(w - 0.35, wallH * 0.46, d - 1.1, 0, 0.55 + wallH * 0.52, 0), winCol);
    add(makeBox(w - 1.1, wallH * 0.46, d - 0.35, 0, 0.55 + wallH * 0.52, 0), winCol);
    // 周围朱红廊柱
    const nx = Math.max(2, Math.round(w / 2.2));
    for (let i = 0; i <= nx; i++) {
      const px = -w * 0.46 + (i / nx) * (w * 0.92);
      for (const sz of [-1, 1]) {
        const col = new THREE.CylinderGeometry(0.12, 0.14, wallH, 6);
        col.translate(px, 0.55 + wallH * 0.5, sz * (d * 0.46));
        add(col, pillarRed);
      }
    }
    // 檐口枋梁
    add(makeBox(w + 0.5, 0.28, d + 0.5, 0, 0.55 + wallH + 0.14, 0), pillarRed);
    // 黑瓦挑檐屋顶
    const diag = Math.hypot(w + 1.8, d + 1.8);
    const roof = new THREE.ConeGeometry(diag * 0.5, roofH, 4);
    roof.rotateY(Math.PI * 0.25);
    roof.scale((w + 1.8) / diag * 1.41, 1, (d + 1.8) / diag * 1.41);
    roof.translate(0, 0.55 + wallH + roofH * 0.52, 0);
    add(roof, darkRoof);
    // 正脊
    const ridgeLen = Math.max(0.8, Math.abs(w - d) * 0.65);
    add(makeBox(w >= d ? ridgeLen : 0.32, 0.28, w >= d ? 0.32 : ridgeLen, 0, 0.55 + wallH + roofH + 0.04, 0), ridgeCol);
  }

  function buildCityV2(cityRoot, terrain, mats, catalog) {
    const { srgb, mergeColoredParts } = window.Diorama3D;
    const byId = catalog.byId;
    const yBase = terrain.topY;
    const stats = { buildings: 0, vehicles: 0, trees: 0, containers: 0 };

    // =========================================================================
    // 1. 陆家嘴核心天际线 + 外滩新古典建筑群
    // =========================================================================
    const ljzGroup = new THREE.Group();
    ljzGroup.name = 'LujiazuiAndBundV2';

    const pearl = spawnAssetMesh(byId['cbd_oriental_pearl'], mats);
    pearl.position.set(1.5, yBase, -24.5);
    ljzGroup.add(pearl);

    const shTower = spawnAssetMesh(byId['cbd_shanghai_tower'], mats);
    shTower.position.set(11.5, yBase, -21.0);
    ljzGroup.add(shTower);

    const jinMao = spawnAssetMesh(byId['cbd_jinmao'], mats);
    jinMao.position.set(19.0, yBase, -25.5);
    ljzGroup.add(jinMao);

    const swfc = spawnAssetMesh(byId['cbd_swfc'], mats);
    swfc.position.set(27.5, yBase, -22.5);
    swfc.rotation.y = -0.22;
    ljzGroup.add(swfc);

    const companions = [
      { x: -1.5, z: -12.5, w: 6.4, h: 21.0, d: 6.0, c1: 0xd9e3ea, c2: 0xeef4f8, ch: false, yaw: 0.15 },
      { x: 17.5, z: -12.0, w: 5.6, h: 24.5, d: 5.6, c1: 0xeae1cc, c2: 0xf4eee0, ch: true,  yaw: 0.25 },
      { x: 26.5, z: -10.5, w: 6.2, h: 22.0, d: 5.8, c1: 0x9db4c4, c2: 0xb6cad8, ch: false, yaw: -0.18 },
      { x: 36.5, z: -14.5, w: 6.8, h: 27.5, d: 5.8, c1: 0xa6bccb, c2: 0xc2d4e0, ch: false, yaw: -0.25 },
      { x: 23.0, z: -3.0,  w: 5.8, h: 17.0, d: 5.4, c1: 0xc5d2dc, c2: 0xdbe5ec, ch: false, yaw: 0.10 },
      { x: 9.0,  z: -33.0, w: 6.2, h: 18.5, d: 5.5, c1: 0xb2c5d4, c2: 0xd2e0ea, ch: false, yaw: 0.08 },
    ];
    for (const c of companions) {
      const m = buildDetailedCompanionTower(c.w, c.h, c.d, c.c1, c.c2, c.ch, mats);
      m.position.set(c.x, yBase, c.z);
      m.rotation.y = c.yaw;
      ljzGroup.add(m);
    }

    // 外滩 7 栋新古典精细建筑（复用 bund_classic 精细网格，微调比例与朝向）
    const bundLine = [
      { x: -33, z: -26, sx: 0.85, sy: 0.78, sz: 0.85, yaw: 0.45 + Math.PI * 0.5 },
      { x: -37, z: -18, sx: 0.94, sy: 0.94, sz: 0.92, yaw: 0.22 + Math.PI * 0.5 },
      { x: -40, z: -9,  sx: 1.02, sy: 0.88, sz: 0.95, yaw: 0.06 + Math.PI * 0.5 },
      { x: -40, z: 0,   sx: 0.98, sy: 1.12, sz: 0.96, yaw: -0.05 + Math.PI * 0.5 },
      { x: -37, z: 9,   sx: 0.96, sy: 0.86, sz: 0.92, yaw: -0.28 + Math.PI * 0.5 },
      { x: -32, z: 17,  sx: 0.90, sy: 0.80, sz: 0.88, yaw: -0.52 + Math.PI * 0.5 },
      { x: -24, z: 23,  sx: 0.86, sy: 0.76, sz: 0.86, yaw: -0.78 + Math.PI * 0.5 },
    ];
    for (const b of bundLine) {
      const m = spawnAssetMesh(byId['bund_classic'], mats);
      m.position.set(b.x, yBase, b.z);
      m.scale.set(b.sx, b.sy, b.sz);
      m.rotation.y = b.yaw;
      ljzGroup.add(m);
    }
    cityRoot.add(ljzGroup);

    // =========================================================================
    // 2. 豫园古典园林（碧水荷塘 + 带栏杆九曲桥 + 精细湖心亭 + 7座周边殿宇）
    // =========================================================================
    const yuGroup = new THREE.Group();
    yuGroup.name = 'YuGardenV2';
    const yx = -10, yz = 58;

    const pondShape = new THREE.Shape();
    pondShape.absellipse(0, 0, 14.5, 9.8, 0, Math.PI * 2, false, 0);
    const pondGeo = new THREE.ShapeGeometry(pondShape, 28);
    pondGeo.rotateX(-Math.PI / 2);
    const pondMesh = new THREE.Mesh(pondGeo, mats.pondWater);
    pondMesh.position.set(yx, yBase + 0.14, yz);
    pondMesh.receiveShadow = true;
    yuGroup.add(pondMesh);

    const yuParts = [];
    const rim = new THREE.RingGeometry(14.3, 15.8, 32);
    rim.rotateX(-Math.PI / 2);
    rim.scale(1.0, 1.0, 9.8 / 14.5);
    rim.translate(yx, yBase + 0.18, yz);
    yuParts.push({ geo: rim, color: srgb(0xdcd6c8) });

    // 精细九曲桥（石桥面 + 两侧汉白玉栏板 + 望柱）
    const zigPts = [
      [-14.5, 2.5], [-10.5, 2.5], [-10.5, -1.2], [-6.8, -1.2], [-6.8, 0.8],
      [-2.5, 0.8], [2.5, 0.8], [6.5, 0.8], [6.5, -2.0], [10.8, -2.0], [10.8, 1.8], [14.6, 1.8]
    ];
    for (let i = 0; i < zigPts.length - 1; i++) {
      const a = zigPts[i], b = zigPts[i + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) + 0.85;
      const yaw = -Math.atan2(dz, dx);
      const mx = yx + (a[0] + b[0]) * 0.5;
      const mz = yz + (a[1] + b[1]) * 0.5;
      yuParts.push({ geo: makeBox(len, 0.42, 1.5, mx, yBase + 0.40, mz, yaw), color: srgb(0xe8e3d8) });
      // 两侧石栏杆
      for (const s of [-1, 1]) {
        const ox = -Math.sin(yaw) * s * 0.68;
        const oz = Math.cos(yaw) * s * 0.68;
        yuParts.push({ geo: makeBox(len, 0.32, 0.12, mx + ox, yBase + 0.72, mz + oz, yaw), color: srgb(0xf2eee5) });
      }
      // 转角望柱
      yuParts.push({ geo: makeBox(0.24, 0.62, 0.24, yx + a[0], yBase + 0.68, yz + a[1]), color: srgb(0xf4f0e8) });
    }

    // 环绕池塘的 7 座精细殿宇
    const halls = [
      { dx: -12, dz: -11, w: 8.5, d: 4.5, h: 2.2, r: 2.0, yaw: 0.25 },
      { dx: 0,   dz: -12.5, w: 9.2, d: 4.6, h: 2.4, r: 2.2, yaw: -0.05 },
      { dx: 12,  dz: -9.5, w: 7.4, d: 4.4, h: 2.1, r: 1.9, yaw: -0.55 },
      { dx: 17.5, dz: 1.5, w: 4.6, d: 8.4, h: 2.1, r: 1.9, yaw: 0.12 },
      { dx: 11,  dz: 11.5, w: 7.8, d: 4.4, h: 2.0, r: 1.8, yaw: 0.35 },
      { dx: -4,  dz: 12.2, w: 8.2, d: 4.2, h: 2.0, r: 1.8, yaw: -0.10 },
      { dx: -16.5, dz: 3.0, w: 4.4, d: 7.6, h: 2.0, r: 1.8, yaw: -0.18 },
    ];
    for (const h of halls) {
      pushDetailedChineseHall(yuParts, yx + h.dx, yBase + 0.05, yz + h.dz, h.w, h.d, h.h, h.r, h.yaw);
    }

    const yuMesh = new THREE.Mesh(mergeColoredParts(yuParts), mats.landmarkMatte);
    yuMesh.castShadow = true;
    yuMesh.receiveShadow = true;
    yuGroup.add(yuMesh);

    // 精细双层湖心亭（复用 yuyuan_pavilion）
    const huxinting = spawnAssetMesh(byId['yuyuan_pavilion'], mats);
    huxinting.position.set(yx, yBase + 0.16, yz - 0.5);
    huxinting.scale.set(0.92, 0.92, 0.92);
    huxinting.rotation.y = 0.06;
    yuGroup.add(huxinting);

    cityRoot.add(yuGroup);

    // =========================================================================
    // 3. 集装箱码头（混凝土堆场 + 4座精细红岸桥 + 远洋货轮 + 彩虹集装箱 + 游船）
    // =========================================================================
    const portGroup = new THREE.Group();
    portGroup.name = 'ContainerPortV2';

    const apron = new THREE.Mesh(new THREE.BoxGeometry(56, 0.5, 42), mats.portConcrete);
    apron.position.set(82, yBase + 0.08, 74);
    apron.receiveShadow = true;
    portGroup.add(apron);

    // 4 座精细红色岸桥龙门吊（复用 port_crane，悬臂朝向西侧开阔港湾）
    const cranePositions = [
      [56, 61], [56, 70], [56, 79], [56, 88],
    ];
    for (const [cx, cz] of cranePositions) {
      const crane = spawnAssetMesh(byId['port_crane'], mats);
      crane.position.set(cx, yBase + 0.25, cz);
      crane.scale.set(0.86, 0.86, 0.86);
      portGroup.add(crane);
    }

    // 远洋集装箱货轮（干净停泊于开阔港湾水面）
    const ship = spawnAssetMesh(byId['veh_container_ship'], mats);
    ship.position.set(39.5, 0.0, 75.0);
    ship.rotation.y = 0.06;
    ship.scale.set(0.95, 0.95, 0.95);
    portGroup.add(ship);

    // 彩色集装箱堆场（InstancedMesh）
    const boxPalette = [0xd64830, 0x2e6ea6, 0x3b8c52, 0xe8a428, 0xe8e4da, 0xc75c28, 0x45808f].map(srgb);
    const yardContainers = [];
    const rngPort = createRng(99123);
    for (let gx = 63; gx <= 105; gx += 4.2) {
      for (let gz = 57; gz <= 92; gz += 2.35) {
        if (Math.abs(gx - 82) < 2.2 || Math.abs(gz - 74) < 1.8) continue;
        if (rngPort() < 0.20) continue;
        const stack = 1 + Math.floor(rngPort() * 3);
        for (let k = 0; k < stack; k++) {
          yardContainers.push({
            x: gx + (rngPort() - 0.5) * 0.2,
            y: yBase + 0.88 + k * 1.16,
            z: gz + (rngPort() - 0.5) * 0.15,
            col: boxPalette[Math.floor(rngPort() * boxPalette.length)],
          });
        }
      }
    }
    const contGeo = new THREE.BoxGeometry(3.4, 1.12, 1.52);
    const contInst = new THREE.InstancedMesh(contGeo, mats.containerMat, yardContainers.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < yardContainers.length; i++) {
      const c = yardContainers[i];
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      contInst.setMatrixAt(i, dummy.matrix);
      contInst.setColorAt(i, c.col);
    }
    contInst.instanceMatrix.needsUpdate = true;
    if (contInst.instanceColor) contInst.instanceColor.needsUpdate = true;
    contInst.castShadow = true;
    contInst.receiveShadow = true;
    portGroup.add(contInst);
    stats.containers = yardContainers.length;

    // 黄浦江双层游船（2艘）
    const addCruiseBoat = (x, z, yaw) => {
      const bp = [];
      bp.push({ geo: makeBox(3.4, 0.9, 9.2, 0, 0.45, 0), color: srgb(0xf2e4c2) });
      bp.push({ geo: makeBox(2.9, 0.85, 6.8, 0, 1.32, 0.1), color: srgb(0xfaf4e2) });
      bp.push({ geo: makeBox(2.98, 0.34, 6.2, 0, 1.38, 0.1), color: srgb(0x3b5870) });
      bp.push({ geo: makeBox(2.3, 0.65, 4.6, 0, 2.05, 0.2), color: srgb(0xfffaf0) });
      const bm = new THREE.Mesh(mergeColoredParts(bp), mats.landmarkMatte);
      bm.position.set(x, 0.12, z);
      bm.rotation.y = yaw;
      bm.castShadow = true;
      portGroup.add(bm);
    };
    addCruiseBoat(-10, 28, -0.45);
    addCruiseBoat(28, 32, 0.12);
    cityRoot.add(portGroup);

    // =========================================================================
    // 4. 跨江双塔斜拉桥（主塔复用 cable_bridge_pylon + 带标线主梁 + 扇形拉索）
    // =========================================================================
    const bridgeGroup = new THREE.Group();
    bridgeGroup.name = 'CableStayedBridgeV2';
    const ax = 48, az = -44, bx = 86, bz = -94;
    const bdx = bx - ax, bdz = bz - az;
    const bLen = Math.hypot(bdx, bdz);
    const bYaw = Math.atan2(bdx, bdz);
    const deckY = yBase + 7.2;

    const bParts = [];
    // 主桥箱梁 + 沥青路面 + 护栏 + 黄中线
    bParts.push({ geo: makeBox(5.4, 0.95, bLen, 0, deckY - 0.15, 0), color: srgb(0xe8e4dc) });
    bParts.push({ geo: makeBox(4.6, 0.14, bLen, 0, deckY + 0.36, 0), color: srgb(0x525960) });
    bParts.push({ geo: makeBox(0.14, 0.06, bLen, 0, deckY + 0.45, 0), color: srgb(0xe6ba3c) });
    for (const s of [-1, 1]) {
      bParts.push({ geo: makeBox(0.32, 0.65, bLen, s * 2.52, deckY + 0.58, 0), color: srgb(0xf0ece4) });
    }
    const bridgeDeckMesh = new THREE.Mesh(mergeColoredParts(bParts), mats.roadDeck);
    bridgeDeckMesh.position.set((ax + bx) * 0.5, 0, (az + bz) * 0.5);
    bridgeDeckMesh.rotation.y = bYaw;
    bridgeDeckMesh.castShadow = true;
    bridgeDeckMesh.receiveShadow = true;
    bridgeGroup.add(bridgeDeckMesh);

    // 引桥
    const addRamp = (px, pz, dirSign) => {
      const rLen = 18;
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.9, rLen), mats.bridgeWhite);
      const ux = (bdx / bLen) * dirSign, uz = (bdz / bLen) * dirSign;
      ramp.position.set(px + ux * rLen * 0.45, (deckY + yBase) * 0.5, pz + uz * rLen * 0.45);
      ramp.rotation.y = bYaw;
      ramp.rotation.x = dirSign * 0.32;
      bridgeGroup.add(ramp);
    };
    addRamp(ax, az, -1);
    addRamp(bx, bz, 1);

    // 双主塔（复用精细 cable_bridge_pylon）
    for (const t of [0.32, 0.68]) {
      const pMesh = spawnAssetMesh(byId['cable_bridge_pylon'], mats);
      pMesh.position.set(ax + bdx * t, 0, az + bdz * t);
      pMesh.rotation.y = bYaw;
      pMesh.scale.set(1.0, 1.24, 1.0);
      bridgeGroup.add(pMesh);
    }
    cityRoot.add(bridgeGroup);

    // =========================================================================
    // 5. 精细化城市高架路网（箱梁 + T型花瓶墩 + 沥青路面 + 白虚线/黄中线 + 护栏 + 双臂路灯）
    //    以及精细化小汽车与集装箱卡车（InstancedMesh 复用 veh_sedan & veh_truck）
    // =========================================================================
    const infraGroup = new THREE.Group();
    infraGroup.name = 'UrbanInfrastructureV2';

    const roadParts = [];
    const colAsphalt = srgb(0x4e555c);
    const colBoxGirder = srgb(0xbcb8af);
    const colPier = srgb(0xa39f96);
    const colRail = srgb(0xd8d4cc);
    const colYellow = srgb(0xe8bc38);
    const colWhite = srgb(0xf2f0eb);
    const colPole = srgb(0x636c74);
    const colLamp = srgb(0xfff1c4);

    const addDetailedViaduct = (ctrlPts, width = 4.6, lift = 3.4, withVehicles = true, withLamps = true) => {
      const curve = new THREE.CatmullRomCurve3(
        ctrlPts.map(p => new THREE.Vector3(p[0], yBase + (p[2] !== undefined ? p[2] : lift), p[1]))
      );
      const segs = 38;
      const pts = curve.getPoints(segs);
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const dx = b.x - a.x, dz = b.z - a.z;
        const len = Math.hypot(dx, dz) + 0.22;
        const yaw = Math.atan2(dx, dz);
        const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5, mz = (a.z + b.z) * 0.5;
        const cosY = Math.cos(yaw), sinY = Math.sin(yaw);

        // 下部混凝土箱梁
        roadParts.push({ geo: makeBox(width * 0.72, 0.72, len, mx, my - 0.36, mz, yaw), color: colBoxGirder });
        // 顶部桥面板
        roadParts.push({ geo: makeBox(width, 0.28, len, mx, my + 0.14, mz, yaw), color: colRail });
        // 沥青行车道
        roadParts.push({ geo: makeBox(width - 0.65, 0.08, len, mx, my + 0.30, mz, yaw), color: colAsphalt });
        // 中央黄色双实线
        roadParts.push({ geo: makeBox(0.14, 0.05, len, mx, my + 0.35, mz, yaw), color: colYellow });
        // 两侧白色虚线标线（隔段）
        if (i % 2 === 0) {
          for (const s of [-1, 1]) {
            const ox = cosY * s * (width * 0.24), oz = -sinY * s * (width * 0.24);
            roadParts.push({ geo: makeBox(0.10, 0.05, len * 0.58, mx + ox, my + 0.35, mz + oz, yaw), color: colWhite });
          }
        }
        // 两侧防撞混凝土护栏
        for (const s of [-1, 1]) {
          const ox = cosY * s * (width * 0.47), oz = -sinY * s * (width * 0.47);
          roadParts.push({ geo: makeBox(0.28, 0.52, len, mx + ox, my + 0.54, mz + oz, yaw), color: colRail });
        }

        // T 型盖梁桥墩（每 3 段）
        if (i % 3 === 1) {
          const ph = Math.max(1.6, my - yBase + 1.4);
          roadParts.push({ geo: makeBox(width * 0.64, 0.52, 1.0, mx, my - 0.85, mz, yaw), color: colPier });
          roadParts.push({ geo: makeBox(0.95, ph, 0.95, mx, my - 0.85 - ph * 0.5, mz, yaw), color: colPier });
        }

        // 周期性双臂高架路灯（每 5 段）
        if (withLamps && i % 5 === 2) {
          roadParts.push({ geo: makeBox(0.14, 2.35, 0.14, mx, my + 1.48, mz, yaw), color: colPole });
          roadParts.push({ geo: makeBox(1.55, 0.10, 0.10, mx, my + 2.62, mz, yaw), color: colPole });
          for (const s of [-1, 1]) {
            const ox = cosY * s * 0.72, oz = -sinY * s * 0.72;
            roadParts.push({ geo: makeBox(0.32, 0.12, 0.18, mx + ox, my + 2.58, mz + oz, yaw), color: colLamp });
          }
        }
      }
      return withVehicles ? pts : [];
    };

    const carCurves = [];
    carCurves.push(addDetailedViaduct([
      [-126, -68], [-98, -42], [-88, 6], [-78, 56], [-48, 92], [12, 114], [78, 118]
    ], 4.6, 3.4, true, true));
    carCurves.push(addDetailedViaduct([
      [-134, -18], [-110, 26], [-84, 72], [-34, 108]
    ], 4.0, 2.8, true, true));
    carCurves.push(addDetailedViaduct([
      [42, -32], [74, -12], [96, 16], [108, 44], [96, 56]
    ], 4.0, 3.0, true, true));
    addDetailedViaduct([[32, 46], [56, 48], [84, 48]], 3.6, 4.4, false, false);
    addDetailedViaduct([[-32, -32], [-18, -28], [-6, -24]], 3.4, 3.8, false, false);

    const roadMesh = new THREE.Mesh(mergeColoredParts(roadParts), mats.roadDeck);
    roadMesh.castShadow = true;
    roadMesh.receiveShadow = true;
    infraGroup.add(roadMesh);

    // 在高架上实例化精细小汽车（veh_sedan）与集装箱卡车（veh_truck）
    const sedanList = [];
    const truckList = [];
    const sedanTints = [0xffffff, 0xffe4df, 0xdcecff, 0xfff0cc, 0xdff5e6].map(srgb);
    let vIdx = 0;
    for (const pts of carCurves) {
      for (let i = 1; i < pts.length - 2; i += 2) {
        const a = pts[i], b = pts[i + 1];
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        const dirSign = (vIdx % 2 === 0) ? 1 : -1;
        const laneOffset = dirSign * 0.92;
        const item = {
          x: a.x + Math.cos(yaw) * laneOffset,
          y: a.y + 0.34,
          z: a.z - Math.sin(yaw) * laneOffset,
          yaw: dirSign > 0 ? yaw : yaw + Math.PI,
          tint: sedanTints[vIdx % sedanTints.length],
        };
        if (vIdx % 5 === 0) truckList.push(item);
        else sedanList.push(item);
        vIdx++;
      }
    }

    const sedanInst = new THREE.InstancedMesh(byId['veh_sedan'].geo, mats.landmarkMatte, sedanList.length);
    for (let i = 0; i < sedanList.length; i++) {
      const v = sedanList[i];
      dummy.position.set(v.x, v.y, v.z);
      dummy.rotation.set(0, v.yaw, 0);
      dummy.scale.set(0.50, 0.50, 0.50);
      dummy.updateMatrix();
      sedanInst.setMatrixAt(i, dummy.matrix);
      sedanInst.setColorAt(i, v.tint);
    }
    sedanInst.instanceMatrix.needsUpdate = true;
    if (sedanInst.instanceColor) sedanInst.instanceColor.needsUpdate = true;
    sedanInst.castShadow = true;
    infraGroup.add(sedanInst);

    const truckInst = new THREE.InstancedMesh(byId['veh_truck'].geo, mats.landmarkMatte, truckList.length);
    for (let i = 0; i < truckList.length; i++) {
      const v = truckList[i];
      dummy.position.set(v.x, v.y, v.z);
      dummy.rotation.set(0, v.yaw, 0);
      dummy.scale.set(0.46, 0.46, 0.46);
      dummy.updateMatrix();
      truckInst.setMatrixAt(i, dummy.matrix);
    }
    truckInst.instanceMatrix.needsUpdate = true;
    truckInst.castShadow = true;
    infraGroup.add(truckInst);
    stats.vehicles = sedanList.length + truckList.length;

    // 大跨度拱形高铁站（复用 rail_station）
    const station = spawnAssetMesh(byId['rail_station'], mats);
    station.position.set(-82, yBase, 24);
    station.rotation.y = 0.25;
    infraGroup.add(station);

    // 浦东东侧迷你机场（跑道标线 + 航站楼 + 塔台 + 3架飞机）
    const apGroup = new THREE.Group();
    apGroup.position.set(126, yBase + 0.08, 34);
    apGroup.rotation.y = -0.35;
    for (const rx of [0, 7.2]) {
      const rw = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 44), mats.runwayMat);
      rw.position.set(rx, 0.08, 0);
      rw.receiveShadow = true;
      apGroup.add(rw);
      for (let z = -19; z <= 19; z += 4.2) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 2.0), mats.craneWhite);
        dash.position.set(rx, 0.10, z);
        apGroup.add(dash);
      }
    }
    const termP = [];
    termP.push({ geo: makeBox(8.6, 2.6, 15.0, -7.8, 1.3, 2.0), color: srgb(0xe8e4da) });
    termP.push({ geo: makeBox(9.2, 0.45, 16.0, -7.8, 2.8, 2.0), color: srgb(0xd8dde2) });
    termP.push({ geo: makeBox(0.3, 1.7, 13.4, -3.5, 1.35, 2.0), color: srgb(0x4b6e88) });
    // 塔台
    const tShaft = new THREE.CylinderGeometry(0.9, 1.3, 6.2, 10);
    tShaft.translate(-6.2, 3.1, -10.5);
    termP.push({ geo: tShaft, color: srgb(0xedeae2) });
    const tCab = new THREE.CylinderGeometry(2.1, 1.4, 1.6, 10);
    tCab.translate(-6.2, 6.8, -10.5);
    termP.push({ geo: tCab, color: srgb(0x3a5d75) });
    const tCap = new THREE.CylinderGeometry(2.2, 2.2, 0.35, 10);
    tCap.translate(-6.2, 7.75, -10.5);
    termP.push({ geo: tCap, color: srgb(0xf2efe8) });
    const termMesh = new THREE.Mesh(mergeColoredParts(termP), mats.landmarkMatte);
    termMesh.castShadow = true;
    termMesh.receiveShadow = true;
    apGroup.add(termMesh);

    const makePlane = () => {
      const pg = new THREE.Group();
      pg.add(new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.5, 4.4), mats.craneWhite));
      const wing = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 1.05), mats.craneWhite);
      wing.position.set(0, 0, 0.25);
      pg.add(wing);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.85, 0.55), mats.craneWhite);
      tail.position.set(0, 0.35, -1.7);
      pg.add(tail);
      return pg;
    };
    const p1 = makePlane(); p1.position.set(7.2, 0.55, -8); apGroup.add(p1);
    const p2 = makePlane(); p2.position.set(0.0, 0.55, 7); p2.rotation.y = 0.8; apGroup.add(p2);
    infraGroup.add(apGroup);

    const flyPlane = makePlane();
    flyPlane.position.set(-28, 27, -84);
    flyPlane.rotation.y = 1.25;
    flyPlane.scale.setScalar(1.35);
    infraGroup.add(flyPlane);

    // 北方生态岛风力发电机群（9座）
    const windPos = [
      [-55, -114], [-18, -116], [20, -112], [58, -110], [102, -106],
      [-76, -138], [-22, -142], [35, -140], [88, -136],
    ];
    for (const [wx, wz] of windPos) {
      const wg = new THREE.Group();
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.44, 9.8, 8), mats.craneWhite);
      mast.position.y = 4.9;
      wg.add(mast);
      const hub = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 1.0), mats.craneWhite);
      hub.position.set(0, 9.8, 0.25);
      wg.add(hub);
      for (let b = 0; b < 3; b++) {
        const piv = new THREE.Group();
        piv.position.set(0, 9.8, 0.55);
        piv.rotation.z = (b * Math.PI * 2) / 3 + 0.4;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.8, 0.08), mats.craneWhite);
        blade.position.y = 1.9;
        piv.add(blade);
        wg.add(piv);
      }
      wg.position.set(wx, yBase - 0.2, wz);
      infraGroup.add(wg);
    }
    cityRoot.add(infraGroup);

    // =========================================================================
    // 6. 高精细现代建筑群（6 套中世纪同级现代建筑 InstancedMesh 合批）+ 多层次树木
    // =========================================================================
    const fabricGroup = new THREE.Group();
    fabricGroup.name = 'ModernCityFabricV2';
    const rng = createRng(20260418);

    const modIds = [
      'mod_stepped_apt',
      'mod_pitched_villa',
      'mod_l_courtyard',
      'mod_high_tower',
      'mod_comm_plaza',
      'mod_twin_slab',
    ];
    const buckets = {};
    for (const id of modIds) buckets[id] = [];

    // 轻微暖白/米白乘色微调，保持每栋建筑窗格/阳台/屋顶细节色彩清晰
    const tintPalette = [0xffffff, 0xfbf8f2, 0xf6f1e6, 0xf4f6f8, 0xf8f3eb].map(srgb);

    const exclusions = [
      { x: 14, z: -22, r: 22 },   // 陆家嘴核心
      { x: -35, z: -4, r: 16 },   // 外滩建筑群
      { x: -10, z: 58, r: 26 },   // 豫园整体
      { x: 78, z: 74, r: 34 },    // 集装箱码头
      { x: -82, z: 24, r: 18 },   // 高铁站
      { x: 124, z: 34, r: 27 },   // 浦东机场
      { x: 64, z: -64, r: 15 },   // 斜拉桥引桥
    ];
    const isExcluded = (x, z) => {
      for (const e of exclusions) {
        if (Math.hypot(x - e.x, z - e.z) < e.r) return true;
      }
      return false;
    };

    const step = 7.2;
    for (let gx = -132; gx <= 130; gx += step) {
      for (let gz = -94; gz <= 116; gz += step) {
        const x = gx + (rng() - 0.5) * 2.2;
        const z = gz + (rng() - 0.5) * 2.2;
        const zone = terrain.isOnLand(x, z, 3.8);
        if (!zone || zone === 'northIslandSouth' || zone === 'northIslandFar') continue;
        if (isExcluded(x, z)) continue;

        const dCore = Math.min(
          Math.hypot(x - 14, z + 18),
          Math.hypot(x + 28, z - 12),
          Math.hypot(x + 12, z - 56)
        );
        const density = dCore < 55 ? 0.84 : (dCore < 92 ? 0.62 : 0.30);
        if (rng() > density) continue;

        // 按距离核心区分配 6 套精细现代建筑类型
        let chosenId;
        const r = rng();
        if (dCore < 46) {
          if (r < 0.30) chosenId = 'mod_high_tower';
          else if (r < 0.54) chosenId = 'mod_comm_plaza';
          else if (r < 0.78) chosenId = 'mod_twin_slab';
          else chosenId = 'mod_stepped_apt';
        } else if (dCore < 84) {
          if (r < 0.28) chosenId = 'mod_stepped_apt';
          else if (r < 0.52) chosenId = 'mod_l_courtyard';
          else if (r < 0.72) chosenId = 'mod_twin_slab';
          else if (r < 0.88) chosenId = 'mod_comm_plaza';
          else chosenId = 'mod_high_tower';
        } else {
          if (r < 0.46) chosenId = 'mod_pitched_villa';
          else if (r < 0.76) chosenId = 'mod_l_courtyard';
          else chosenId = 'mod_stepped_apt';
        }

        const sFoot = 0.68 + rng() * 0.28;
        const sH = (dCore < 46 ? 0.85 : 0.70) + rng() * 0.42;
        const yaw = Math.floor(rng() * 4) * (Math.PI * 0.5) + (rng() - 0.5) * 0.14;
        buckets[chosenId].push({
          x, y: yBase - 0.05, z,
          sx: sFoot, sy: sH, sz: sFoot,
          yaw,
          tint: tintPalette[Math.floor(rng() * tintPalette.length)],
        });
      }
    }

    // 北方岛屿点缀少量精细洋房
    for (let i = 0; i < 24; i++) {
      const x = -110 + rng() * 220;
      const z = -148 + rng() * 52;
      const zone = terrain.isOnLand(x, z, 3.0);
      if (zone === 'northIslandSouth' || zone === 'northIslandFar') {
        buckets['mod_pitched_villa'].push({
          x, y: yBase - 0.22, z,
          sx: 0.65, sy: 0.65, sz: 0.65,
          yaw: rng() * Math.PI * 2,
          tint: tintPalette[i % tintPalette.length],
        });
      }
    }

    for (const id of modIds) {
      const arr = buckets[id];
      if (!arr.length) continue;
      const im = new THREE.InstancedMesh(byId[id].geo, mats.cityClay, arr.length);
      for (let i = 0; i < arr.length; i++) {
        const b = arr[i];
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, b.yaw, 0);
        dummy.scale.set(b.sx, b.sy, b.sz);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        im.setColorAt(i, b.tint);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = true;
      im.receiveShadow = true;
      fabricGroup.add(im);
      stats.buildings += arr.length;
    }

    // 多层次黏土景观树（复用 tree_cluster，豫园外环 + 滨江绿带 + 北方生态岛）
    const trees = [];
    const treeTints = [0xffffff, 0xf2f8ec, 0xe8f3dc, 0xfaf6e4].map(srgb);

    // 豫园外围茂密绿环（避开建筑与水面）
    for (let i = 0; i < 120; i++) {
      const ang = (i / 120) * Math.PI * 2 + (rng() - 0.5) * 0.14;
      const rad = 18.8 + rng() * 7.2;
      const tx = yx + Math.cos(ang) * rad;
      const tz = yz + Math.sin(ang) * (rad * 0.80);
      if (Math.hypot((tx - yx) / 16.5, (tz - yz) / 11.8) < 1.0) continue;
      trees.push({ x: tx, y: yBase, z: tz, s: 0.72 + rng() * 0.42, yaw: rng() * 6.28 });
    }

    // 城市边缘与北方生态岛景观树
    for (let i = 0; i < 360; i++) {
      const x = -136 + rng() * 272;
      const z = -150 + rng() * 268;
      const zone = terrain.isOnLand(x, z, 2.2);
      if (!zone) continue;
      if (Math.hypot(x - 14, z + 22) < 28) continue;
      if (Math.hypot(x - 78, z - 74) < 34) continue;
      if (Math.hypot(x - 124, z - 34) < 26) continue;
      if (Math.hypot(x - yx, z - yz) < 26) continue;
      const isNorth = (zone === 'northIslandSouth' || zone === 'northIslandFar');
      if (!isNorth && rng() > 0.42) continue;
      trees.push({
        x,
        y: isNorth ? yBase - 0.2 : yBase,
        z,
        s: (isNorth ? 0.65 : 0.72) + rng() * 0.45,
        yaw: rng() * 6.28,
      });
    }

    const treeInst = new THREE.InstancedMesh(byId['tree_cluster'].geo, mats.foliage, trees.length);
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      treeInst.setMatrixAt(i, dummy.matrix);
      treeInst.setColorAt(i, treeTints[i % treeTints.length]);
    }
    treeInst.instanceMatrix.needsUpdate = true;
    if (treeInst.instanceColor) treeInst.instanceColor.needsUpdate = true;
    treeInst.castShadow = true;
    treeInst.receiveShadow = true;
    fabricGroup.add(treeInst);
    stats.trees = trees.length;

    cityRoot.add(fabricGroup);
    return stats;
  }

  window.Diorama3D.buildCityV2 = buildCityV2;
})();
