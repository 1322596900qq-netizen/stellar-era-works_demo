// 精细化深水货运港模块：
// 球鼻艏外飘船壳货轮（悬挑舰桥翼/救生艇/旋转雷达桅/波纹集装箱）
// + A字桁架斜撑红色岸桥（机房/全景玻璃司机室/多轮行走台车/4索伸缩吊具）
// + 码头橡胶防撞护舷/集装箱箱位标线/高杆探照灯塔/海关闸口/港口搬运小人
window.SteamRail = window.SteamRail || {};

(function () {
  const CFG = window.SteamRail.CONFIG;
  const lin = (hex) => window.SteamRail.linColor(hex);

  const BOX_HEX = [
    0xe8743b, // 活力橙
    0x2fa39c, // 港湾青
    0xebb949, // 鹅黄
    0x3b7bc4, // 海军蓝
    0x5ca856, // 集装箱绿
    0xebe6d8, // 象牙白
    0xc94747  // 砖红
  ];

  // 共享集装箱波纹几何（角件+波纹体）
  const BOX_BASE_GEO = new THREE.BoxGeometry(4.1, 1.82, 2.12);
  const BOX_RIB_GEO = new THREE.BoxGeometry(3.85, 1.62, 2.20);
  const CORNER_GEO = new THREE.BoxGeometry(4.18, 0.22, 2.20);

  function buildCorrugatedContainer(colorHex) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: lin(colorHex), roughness: 0.74, metalness: 0.12 });
    const body = new THREE.Mesh(BOX_BASE_GEO, mat);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    const rib = new THREE.Mesh(BOX_RIB_GEO, mat);
    g.add(rib);
    const topBand = new THREE.Mesh(CORNER_GEO, mat);
    topBand.position.y = 0.82;
    g.add(topBand);
    return { group: g, mat };
  }

  // 创建精细 3D 远洋集装箱货轮（球鼻艏 + 干舷护舷 + 货舱围板 + 四层阶梯尾楼 + 悬挑桥翼 + 双橙色救生艇 + 旋转雷达桅）
  function buildCargoShipMesh(isExportShip) {
    const root = new THREE.Group();

    const hullMat = new THREE.MeshStandardMaterial({ color: lin(0x23303d), roughness: 0.68, metalness: 0.18 });
    const waterLineMat = new THREE.MeshStandardMaterial({ color: lin(0xa83832), roughness: 0.76 });
    const stripeWhiteMat = new THREE.MeshStandardMaterial({ color: lin(0xf1f3f5), roughness: 0.6 });
    const deckMat = new THREE.MeshStandardMaterial({ color: lin(0x525d66), roughness: 0.84 });
    const coamingMat = new THREE.MeshStandardMaterial({ color: lin(0x7c3e32), roughness: 0.78 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: lin(0xf3f1eb), roughness: 0.64 });
    const glassMat = new THREE.MeshStandardMaterial({ color: lin(0x3f789c), roughness: 0.16, metalness: 0.38, envMapIntensity: 1.35 });
    const funnelMat = new THREE.MeshStandardMaterial({ color: lin(isExportShip ? 0x2682b0 : 0xcf4534), roughness: 0.62 });
    const lifeboatMat = new THREE.MeshStandardMaterial({ color: lin(0xff6b24), roughness: 0.55 });
    const steelMat = new THREE.MeshStandardMaterial({ color: lin(0x3a434d), roughness: 0.55, metalness: 0.45 });

    // 1. 船体与外飘尖船首 (+X 为船首，总长 ~38.5m，宽 9.6m)
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-14.6, -4.4);
    hullShape.lineTo(12.2, -4.7);
    hullShape.quadraticCurveTo(17.2, -3.6, 21.8, 0);
    hullShape.quadraticCurveTo(17.2,  3.6, 12.2, 4.7);
    hullShape.lineTo(-14.6, 4.4);
    hullShape.quadraticCurveTo(-16.0, 2.2, -16.0, 0);
    hullShape.quadraticCurveTo(-16.0, -2.2, -14.6, -4.4);

    const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 2.9, bevelEnabled: false });
    hullGeo.rotateX(Math.PI / 2);
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.set(0, 2.95, 0);
    hull.castShadow = true;
    hull.receiveShadow = true;
    root.add(hull);

    // 红色防污吃水线底壳 + 白色吃水标线
    const wlGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.95, bevelEnabled: false });
    wlGeo.rotateX(Math.PI / 2);
    const wl = new THREE.Mesh(wlGeo, waterLineMat);
    wl.scale.set(1.006, 1, 1.008);
    wl.position.set(0, 0.82, 0);
    root.add(wl);

    const draftBand = new THREE.Mesh(new THREE.BoxGeometry(27.0, 0.14, 9.52), stripeWhiteMat);
    draftBand.position.set(-1.0, 0.95, 0);
    root.add(draftBand);

    // 标志性红色球鼻艏 (Bulbous Bow)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(1.18, 12, 10), waterLineMat);
    bulb.scale.set(2.1, 0.9, 0.88);
    bulb.position.set(21.4, 0.35, 0);
    root.add(bulb);

    // 抬高船首楼甲板 (Forecastle) + 锚机 + 船首防浪桅杆
    const forecastle = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.15, 6.4), hullMat);
    forecastle.position.set(15.2, 3.45, 0);
    forecastle.castShadow = true;
    root.add(forecastle);

    const bowMast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 3.6, 6), whiteMat);
    bowMast.position.set(17.8, 5.2, 0);
    root.add(bowMast);
    const bowLamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfff6c2 }));
    bowLamp.position.set(17.8, 7.0, 0);
    root.add(bowLamp);

    // 锚链孔双铁锚
    [-2.5, 2.5].forEach((az) => {
      const anchor = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.72, 0.22), steelMat);
      anchor.position.set(16.8, 2.35, az);
      root.add(anchor);
    });

    // 货舱主甲板 + 舱口围板与防浪舷墙 (Bulwarks & Hatch Coamings)
    const deck = new THREE.Mesh(new THREE.BoxGeometry(26.2, 0.24, 8.6), deckMat);
    deck.position.set(-0.6, 2.98, 0);
    deck.receiveShadow = true;
    root.add(deck);

    [-4.55, 4.55].forEach((bz) => {
      const bulwark = new THREE.Mesh(new THREE.BoxGeometry(26.8, 0.65, 0.22), hullMat);
      bulwark.position.set(-0.4, 3.28, bz);
      root.add(bulwark);
    });
    for (let cx = -7.8; cx <= 10.2; cx += 4.45) {
      const coaming = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.55, 7.8), coamingMat);
      coaming.position.set(cx, 3.22, 0);
      root.add(coaming);
    }

    // 2. 四层阶梯白色尾楼上层建筑 + 悬挑左右舰桥翼 (Cantilevered Bridge Wings)
    const tier1 = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.4, 8.2), whiteMat);
    tier1.position.set(-11.4, 4.2, 0);
    tier1.castShadow = true;
    root.add(tier1);

    const tier2 = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.2, 7.6), whiteMat);
    tier2.position.set(-11.2, 6.5, 0);
    tier2.castShadow = true;
    root.add(tier2);

    const tier3 = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.9, 7.0), whiteMat);
    tier3.position.set(-11.0, 8.5, 0);
    tier3.castShadow = true;
    root.add(tier3);

    // 宽体悬挑驾驶室与左右瞭望桥翼 (总宽 11.4m 超出船舷!)
    const bridgeWing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.45, 11.4), whiteMat);
    bridgeWing.position.set(-10.4, 10.1, 0);
    bridgeWing.castShadow = true;
    root.add(bridgeWing);

    const bridgeGlass = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.72, 9.6), glassMat);
    bridgeGlass.position.set(-10.32, 10.22, 0);
    root.add(bridgeGlass);

    const bridgeCap = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.26, 11.8), whiteMat);
    bridgeCap.position.set(-10.4, 10.95, 0);
    root.add(bridgeCap);

    // 左右舷翼红/绿航行灯
    const portLight = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff3b4e }));
    portLight.position.set(-10.4, 10.65, -5.8);
    const stbdLight = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), new THREE.MeshBasicMaterial({ color: 0x2ee67a }));
    stbdLight.position.set(-10.4, 10.65, 5.8);
    root.add(portLight, stbdLight);

    // 双舷亮橙色封闭救生艇 (Lifeboats on Davits)
    [-4.35, 4.35].forEach((lz) => {
      const boat = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 2.3, 8).rotateZ(Math.PI / 2), lifeboatMat);
      boat.position.set(-11.6, 5.65, lz);
      root.add(boat);
    });

    // 斜向烟囱（含航司涂装带与双排气管）
    const funnel = new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.8, 2.4), funnelMat);
    funnel.position.set(-13.1, 9.6, 0);
    funnel.rotation.z = 0.14;
    funnel.castShadow = true;
    root.add(funnel);
    const funnelTop = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.55, 2.45), steelMat);
    funnelTop.position.set(-13.35, 11.4, 0);
    funnelTop.rotation.z = 0.14;
    root.add(funnelTop);

    // 舰桥顶雷达桅杆 + 旋转雷达扫描臂
    const mastPole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 3.6, 6), whiteMat);
    mastPole.position.set(-10.4, 12.7, 0);
    root.add(mastPole);
    const radarArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 2.3), whiteMat);
    radarArm.position.set(-10.4, 14.3, 0);
    root.add(radarArm);

    // 船尾白色尾流波纹板
    const wake = new THREE.Mesh(
      new THREE.PlaneGeometry(11.5, 5.6),
      new THREE.MeshBasicMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0.44, side: THREE.DoubleSide })
    );
    wake.rotation.x = -Math.PI / 2;
    wake.position.set(-21.8, 0.16, 0);
    root.add(wake);

    // 3. 甲板 24 个波纹集装箱槽位 (4列 × 3排 × 2层)
    const slots = [];
    let idx = 0;
    for (let tier = 0; tier < 2; tier++) {
      for (let col = 0; col < 4; col++) {
        for (let row = 0; row < 3; row++) {
          const cHex = BOX_HEX[(idx * 3 + (isExportShip ? 2 : 0)) % BOX_HEX.length];
          const cObj = buildCorrugatedContainer(cHex);
          const bx = -5.6 + col * 4.45;
          const by = 4.08 + tier * 1.90;
          const bz = -2.42 + row * 2.42;
          cObj.group.position.set(bx, by, bz);
          root.add(cObj.group);
          slots.push({ mesh: cObj.group, colorHex: cHex });
          idx++;
        }
      }
    }

    return { root, wake, radarArm, slots };
  }

  // 创建精细红色集装箱岸桥（A字斜撑门架 + 多轮行走台车 + 顶部机房 + 桁架悬臂大梁 + 玻璃司机室 + 四索吊具）
  function buildRedGantryCrane(xPos, zRail) {
    const group = new THREE.Group();
    group.position.set(xPos, 2.4, zRail);

    const redMat = new THREE.MeshStandardMaterial({ color: lin(0xd13f31), roughness: 0.58, metalness: 0.22 });
    const redDarkMat = new THREE.MeshStandardMaterial({ color: lin(0xa62f24), roughness: 0.62, metalness: 0.22 });
    const darkMat = new THREE.MeshStandardMaterial({ color: lin(0x2a313a), roughness: 0.65, metalness: 0.4 });
    const cabMat = new THREE.MeshStandardMaterial({ color: lin(0xf4f1e8), roughness: 0.62 });
    const glassMat = new THREE.MeshStandardMaterial({ color: lin(0x2d5878), roughness: 0.2, metalness: 0.35 });
    const spreadMat = new THREE.MeshStandardMaterial({ color: lin(0xf0b83a), roughness: 0.58 });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });

    // 1. 底部钢轨行走多轮均衡台车 + 黄色防撞端头
    [-2.5, 2.5].forEach((lz) => {
      const sill = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.72, 0.92), redMat);
      sill.position.set(0, 0.65, lz);
      sill.castShadow = true;
      group.add(sill);

      // 每侧 4 个钢轨大车车轮
      [-3.1, -1.2, 1.2, 3.1].forEach((wx) => {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.42, 8).rotateX(Math.PI / 2), darkMat);
        wheel.position.set(wx, 0.28, lz);
        group.add(wheel);
      });
      [-4.1, 4.1].forEach((bx) => {
        const bump = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.44, 0.62), spreadMat);
        bump.position.set(bx, 0.65, lz);
        group.add(bump);
      });
    });

    // 2. 四根微斜 A 字门架主腿 + X 形斜撑
    const legH = 14.0;
    [[-2.8, -2.5], [2.8, -2.5], [-2.8, 2.5], [2.8, 2.5]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.72, legH, 0.72), redMat);
      leg.position.set(lx * 0.92, legH * 0.5 + 0.6, lz);
      leg.rotation.z = lx > 0 ? 0.04 : -0.04;
      leg.castShadow = true;
      group.add(leg);
    });

    // 中部与顶部联系箱梁 + 侧面斜撑杆
    [7.4, 13.8].forEach((ly) => {
      [-2.5, 2.5].forEach((lz) => {
        const bx = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.68, 0.58), redDarkMat);
        bx.position.set(0, ly, lz);
        group.add(bx);
      });
      [-2.55, 2.55].forEach((lx) => {
        const bz = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.68, 5.8), redDarkMat);
        bz.position.set(lx, ly, 0);
        group.add(bz);
      });
    });
    // X 型对角斜撑（门架侧面）
    [-2.55, 2.55].forEach((lx) => {
      [-1, 1].forEach((dir) => {
        const diag = new THREE.Mesh(new THREE.BoxGeometry(0.24, 7.6, 0.24), redMat);
        diag.position.set(lx, 10.6, 0);
        diag.rotation.x = dir * 0.68;
        group.add(diag);
      });
    });

    // 3. 顶部 A 字拉索人字塔架 + 白色高位卷扬机房 (Machinery House)
    [-2.4, 2.4].forEach((lx) => {
      const aFront = new THREE.Mesh(new THREE.BoxGeometry(0.54, 7.8, 0.54), redMat);
      aFront.position.set(lx, 17.5, 1.5);
      aFront.rotation.x = 0.22;
      aFront.castShadow = true;
      const aBack = new THREE.Mesh(new THREE.BoxGeometry(0.54, 7.8, 0.54), redMat);
      aBack.position.set(lx, 17.5, -1.2);
      aBack.rotation.x = -0.34;
      group.add(aFront, aBack);
    });
    const apexBeam = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.72, 0.85), redDarkMat);
    apexBeam.position.set(0, 21.1, 0.3);
    group.add(apexBeam);

    // 机房（带蓝色百叶散热窗与顶检护栏）
    const machHouse = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.8, 7.2), cabMat);
    machHouse.position.set(0, 15.6, -1.6);
    machHouse.castShadow = true;
    group.add(machHouse);
    const machVent = new THREE.Mesh(new THREE.BoxGeometry(4.52, 0.9, 5.2), darkMat);
    machVent.position.set(0, 15.8, -1.6);
    group.add(machVent);

    // 4. 双主悬臂桁架大梁 (z = -15..+19) + 前后双组斜拉钢索 + 臂架照明探照灯
    [-1.45, 1.45].forEach((lx) => {
      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.05, 34.0), redMat);
      boom.position.set(lx, 12.8, 2.2);
      boom.castShadow = true;
      group.add(boom);

      // 悬臂前拉索（双档）
      const stayF1 = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 19.2, 6), darkMat);
      stayF1.position.set(lx, 16.9, 9.5);
      stayF1.rotation.x = Math.PI * 0.36;
      const stayF2 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 13.0, 6), darkMat);
      stayF2.position.set(lx, 16.9, 5.8);
      stayF2.rotation.x = Math.PI * 0.27;
      // 悬臂后拉索
      const stayB = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 17.5, 6), darkMat);
      stayB.position.set(lx, 16.9, -6.8);
      stayB.rotation.x = -Math.PI * 0.35;
      group.add(stayF1, stayF2, stayB);
    });
    // 悬臂横联杆 + 下悬探照灯
    for (let bz = -13; bz <= 17; bz += 6) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.32, 0.32), redDarkMat);
      tie.position.set(0, 13.25, bz);
      group.add(tie);
    }
    [-8, 6, 15].forEach((fz) => {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.42), lampMat);
      lamp.position.set(0, 12.15, fz);
      group.add(lamp);
    });

    // 5. 行走小车 + 全景玻璃下挂司机室 + 4根卷扬钢索 + 黄色伸缩集装箱吊具
    const trolley = new THREE.Group();
    trolley.position.set(0, 11.9, 0);
    group.add(trolley);

    const tCarriage = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.55, 2.8), darkMat);
    trolley.add(tCarriage);
    const cabBody = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.35, 2.2), cabMat);
    cabBody.position.set(0, -0.92, 0.35);
    const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.85, 1.85), glassMat);
    cabGlass.position.set(0, -1.02, 0.55);
    trolley.add(cabBody, cabGlass);

    const cableL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1, 5), darkMat);
    cableL.position.set(-1.35, -0.5, 0);
    const cableR = cableL.clone();
    cableR.position.set(1.35, -0.5, 0);
    trolley.add(cableL, cableR);

    const spreader = new THREE.Group();
    spreader.position.set(0, -4.0, 0);
    trolley.add(spreader);

    const spFrame = new THREE.Mesh(new THREE.BoxGeometry(4.35, 0.38, 2.35), spreadMat);
    spreader.add(spFrame);
    // 四个转锁导板角件
    [[-2.05, -1.08], [2.05, -1.08], [-2.05, 1.08], [2.05, 1.08]].forEach(([fx, fz]) => {
      const flipper = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.52, 0.28), darkMat);
      flipper.position.set(fx, -0.18, fz);
      spreader.add(flipper);
    });

    const heldObj = buildCorrugatedContainer(BOX_HEX[0]);
    heldObj.group.position.set(0, -1.12, 0);
    heldObj.group.visible = false;
    spreader.add(heldObj.group);

    return { group, trolley, cableL, cableR, spreader, heldBox: heldObj.group, heldBoxMat: heldObj.mat };
  }

  // 创建 Q 版 3D 港口小人
  function buildPortWorkerMesh(vestHex, helmetHex) {
    const g = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: lin(0xf1c7a5), roughness: 0.8 });
    const vestMat = new THREE.MeshStandardMaterial({ color: lin(vestHex), roughness: 0.75 });
    const pantMat = new THREE.MeshStandardMaterial({ color: lin(0x2f3c4d), roughness: 0.85 });
    const helmMat = new THREE.MeshStandardMaterial({ color: lin(helmetHex), roughness: 0.5 });

    const legGeo = new THREE.BoxGeometry(0.24, 0.68, 0.24);
    legGeo.translate(0, -0.34, 0);
    const legL = new THREE.Mesh(legGeo, pantMat);
    legL.position.set(-0.16, 0.68, 0);
    const legR = new THREE.Mesh(legGeo, pantMat);
    legR.position.set(0.16, 0.68, 0);
    g.add(legL, legR);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.76, 0.38), vestMat);
    torso.position.set(0, 1.06, 0);
    torso.castShadow = true;
    g.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), skinMat);
    head.position.set(0, 1.66, 0);
    g.add(head);

    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.29, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), helmMat);
    helmet.position.set(0, 1.72, 0);
    g.add(helmet);

    const armGeo = new THREE.BoxGeometry(0.18, 0.62, 0.18);
    armGeo.translate(0, -0.26, 0);
    const armL = new THREE.Mesh(armGeo, vestMat);
    armL.position.set(-0.41, 1.36, 0);
    const armR = new THREE.Mesh(armGeo, vestMat);
    armR.position.set(0.41, 1.36, 0);
    g.add(armL, armR);

    const boxMat = new THREE.MeshStandardMaterial({ color: lin(0xe8743b), roughness: 0.78 });
    const carryBox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.52), boxMat);
    carryBox.position.set(0, 1.12, 0.48);
    carryBox.visible = false;
    g.add(carryBox);

    g.scale.set(1.45, 1.45, 1.45);
    return { group: g, legL, legR, armL, armR, carryBox, boxMat };
  }

  class CargoPortManager {
    constructor(scene, terrain, stationMgr) {
      this.scene = scene;
      this.terrain = terrain;
      this.stationMgr = stationMgr;

      this.group = new THREE.Group();
      this.group.name = 'CargoPortGroup';
      this.scene.add(this.group);

      this.importYardStock = 22;
      this.exportYardStock = 24;
      this.maxYardVisual = 48;
      this.totalUnloadedFromShips = 0;
      this.totalLoadedToShips = 0;
      this.shipsArrived = 1;
      this.shipsDispatched = 0;

      this.importYardMeshes = [];
      this.exportYardMeshes = [];
      this.cranes = [];
      this.workers = [];

      this.inboundShip = null;
      this.outboundShip = null;

      this.buildQuayAndYards();
      this.buildCranes();
      this.initShips();
      this.buildWorkers();
      this.syncYardVisuals();
    }

    buildQuayAndYards() {
      const yTop = this.terrain.stationPadHeight;

      const quayMat = new THREE.MeshStandardMaterial({ color: lin(0xc8c7c0), roughness: 0.88 });
      const wallMat = new THREE.MeshStandardMaterial({ color: lin(0x888780), roughness: 0.92 });
      const stripeMat = new THREE.MeshStandardMaterial({ color: lin(0xebb949), roughness: 0.78 });
      const whiteLineMat = new THREE.MeshStandardMaterial({ color: lin(0xf2f3f5), roughness: 0.8 });
      const railMat = new THREE.MeshStandardMaterial({ color: lin(0x4b5560), roughness: 0.42, metalness: 0.55 });
      const rubberMat = new THREE.MeshStandardMaterial({ color: lin(0x1f2429), roughness: 0.9 });
      const steelMat = new THREE.MeshStandardMaterial({ color: lin(0x4a5562), roughness: 0.55, metalness: 0.45 });
      const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff6d2 });

      // 1. 混凝土码头坪与深水护岸墙
      const apron = new THREE.Mesh(new THREE.BoxGeometry(148, 0.5, 38), quayMat);
      apron.position.set(0, yTop - 0.12, 178);
      apron.receiveShadow = true;
      this.group.add(apron);

      const seawall = new THREE.Mesh(new THREE.BoxGeometry(148.4, 5.2, 1.8), wallMat);
      seawall.position.set(0, yTop - 2.6, 196.6);
      this.group.add(seawall);

      // 岸边黄色警示线 + 黑色橡胶靠泊防撞护舷 + 双角系缆桩
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(146, 0.06, 0.65), stripeMat);
      stripe.position.set(0, yTop + 0.16, 196.0);
      this.group.add(stripe);

      const bollardGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.72, 8);
      const fenderGeo = new THREE.CylinderGeometry(0.36, 0.36, 2.2, 8).rotateZ(Math.PI / 2);
      for (let bx = -66; bx <= 66; bx += 12) {
        const bol = new THREE.Mesh(bollardGeo, rubberMat);
        bol.position.set(bx, yTop + 0.46, 196.1);
        this.group.add(bol);
        const fend = new THREE.Mesh(fenderGeo, rubberMat);
        fend.position.set(bx + 6, yTop - 0.55, 197.65);
        this.group.add(fend);
      }

      // 岸桥行走重型双钢轨
      [190.5, 195.5].forEach((rz) => {
        const cr = new THREE.Mesh(new THREE.BoxGeometry(138, 0.16, 0.32), railMat);
        cr.position.set(0, yTop + 0.19, rz);
        this.group.add(cr);
      });

      // 堆场白色车道标线与通道分隔带
      [-62, -2, 2, 62].forEach((lx) => {
        const lane = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.05, 16.5), whiteLineMat);
        lane.position.set(lx, yTop + 0.15, 182.2);
        this.group.add(lane);
      });

      // 4 座港区高杆探照照明灯塔 (High-Mast Floodlight Towers)
      [[-66, 174], [-4, 188], [4, 188], [66, 174]].forEach(([tx, tz]) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 15.5, 8), steelMat);
        pole.position.set(tx, yTop + 7.8, tz);
        pole.castShadow = true;
        const head = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.7, 0.65), steelMat);
        head.position.set(tx, yTop + 15.6, tz);
        const light = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 0.72), lampMat);
        light.position.set(tx, yTop + 15.5, tz);
        this.group.add(pole, head, light);
      });

      // 港区西侧海关与调度办公楼
      const office = new THREE.Mesh(new THREE.BoxGeometry(10.5, 4.8, 6.2), new THREE.MeshStandardMaterial({ color: lin(0xeae6dc), roughness: 0.8 }));
      office.position.set(-66, yTop + 2.5, 184);
      office.castShadow = true;
      const offRoof = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.45, 6.8), new THREE.MeshStandardMaterial({ color: lin(0x3b5875), roughness: 0.7 }));
      offRoof.position.set(-66, yTop + 5.1, 184);
      const offWin = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.5, 6.35), new THREE.MeshStandardMaterial({ color: lin(0x2a5473), roughness: 0.25 }));
      offWin.position.set(-66, yTop + 3.2, 184);
      this.group.add(office, offRoof, offWin);

      // 2. 进口堆场 (西侧) 与 出口堆场 (东侧) 波纹集装箱阵列
      const buildYardGrid = (startX, outList, seedOffset) => {
        let idx = 0;
        for (let tier = 0; tier < 3; tier++) {
          for (let row = 0; row < 4; row++) {
            for (let col = 0; col < 4; col++) {
              const hex = BOX_HEX[(idx * 5 + seedOffset) % BOX_HEX.length];
              const cObj = buildCorrugatedContainer(hex);
              const px = startX + col * 11.2 + (row % 2) * 4.5;
              const py = yTop + 1.05 + tier * 1.9;
              const pz = 177.2 + row * 3.1;
              cObj.group.position.set(px, py, pz);
              this.group.add(cObj.group);
              outList.push(cObj.group);
              idx++;
            }
          }
        }
      };

      buildYardGrid(-56, this.importYardMeshes, 1);
      buildYardGrid(12, this.exportYardMeshes, 4);
    }

    buildCranes() {
      const specs = [
        { x: -45, mode: 'unload', phase: 0.0 },
        { x: -24, mode: 'unload', phase: 0.5 },
        { x:  24, mode: 'load',   phase: 0.15 },
        { x:  45, mode: 'load',   phase: 0.65 }
      ];
      specs.forEach((sp) => {
        const mesh = buildRedGantryCrane(sp.x, 193.0);
        this.group.add(mesh.group);
        this.cranes.push({
          ...sp,
          ...mesh,
          cycle: sp.phase,
          activeBoxColor: BOX_HEX[0]
        });
      });
    }

    initShips() {
      const inMesh = buildCargoShipMesh(false);
      this.group.add(inMesh.root);
      this.inboundShip = {
        ...inMesh,
        state: 'arriving',
        x: -135,
        z: 207,
        berthX: -35,
        berthZ: 206.8,
        cargoCount: 24,
        maxCargo: 24,
        statusText: '满载进港中'
      };
      this.updateShipCargoVisual(this.inboundShip);

      const outMesh = buildCargoShipMesh(true);
      this.group.add(outMesh.root);
      this.outboundShip = {
        ...outMesh,
        state: 'arriving',
        x: 140,
        z: 207,
        berthX: 35,
        berthZ: 206.8,
        cargoCount: 4,
        maxCargo: 24,
        statusText: '空货轮进港中'
      };
      this.updateShipCargoVisual(this.outboundShip);
    }

    updateShipCargoVisual(ship) {
      for (let i = 0; i < ship.slots.length; i++) {
        ship.slots[i].mesh.visible = i < ship.cargoCount;
      }
    }

    buildWorkers() {
      const yBase = this.terrain.stationPadHeight + 0.14;
      for (let i = 0; i < 6; i++) {
        const w = buildPortWorkerMesh(0xff9a2e, 0xffd54f);
        this.group.add(w.group);
        this.workers.push({
          ...w,
          role: 'import_to_train',
          ax: -52 + i * 7.5, az: 179 + (i % 2) * 3,
          bx: -22 + i * 3.8, bz: 171.2,
          t: i / 6,
          dir: 1,
          speed: 0.22 + (i % 3) * 0.04,
          yBase,
          walkPhase: i * 1.1
        });
      }
      for (let i = 0; i < 6; i++) {
        const w = buildPortWorkerMesh(0x38b6ff, 0xffffff);
        this.group.add(w.group);
        this.workers.push({
          ...w,
          role: 'train_to_export',
          ax: 6 + i * 3.8,  az: 171.2,
          bx: 14 + i * 7.5, bz: 180 + (i % 2) * 3,
          t: (i + 0.5) / 6,
          dir: 1,
          speed: 0.22 + (i % 3) * 0.04,
          yBase,
          walkPhase: i * 1.4
        });
      }
      for (let i = 0; i < 4; i++) {
        const w = buildPortWorkerMesh(0x5be38b, 0xff5c6c);
        this.group.add(w.group);
        const cx = [-45, -24, 24, 45][i];
        this.workers.push({
          ...w,
          role: 'supervisor',
          ax: cx - 5, az: 192.5,
          bx: cx + 5, bz: 192.5,
          t: i * 0.25,
          dir: 1,
          speed: 0.16,
          yBase,
          walkPhase: i * 0.9
        });
      }
    }

    syncYardVisuals() {
      const showIn = Math.min(this.importYardMeshes.length, Math.max(2, Math.round(this.importYardStock)));
      for (let i = 0; i < this.importYardMeshes.length; i++) {
        this.importYardMeshes[i].visible = i < showIn;
      }
      const showOut = Math.min(this.exportYardMeshes.length, Math.max(2, Math.round(this.exportYardStock)));
      for (let i = 0; i < this.exportYardMeshes.length; i++) {
        this.exportYardMeshes[i].visible = i < showOut;
      }
    }

    onTrainDeliveredToPort(tons) {
      const boxes = Math.max(2, Math.round(tons / 6));
      this.exportYardStock = Math.min(this.maxYardVisual, this.exportYardStock + boxes);
      this.syncYardVisuals();
    }

    onTrainPickedUpFromPort(tons) {
      const boxes = Math.max(1, Math.round(tons / 8));
      this.importYardStock = Math.max(2, this.importYardStock - boxes);
      this.syncYardVisuals();
    }

    forceDispatchWave() {
      if (this.inboundShip.state === 'departing') {
        this.inboundShip.x = -120;
        this.inboundShip.z = 206.8;
        this.inboundShip.cargoCount = this.inboundShip.maxCargo;
        this.inboundShip.state = 'arriving';
        this.updateShipCargoVisual(this.inboundShip);
      }
      if (this.outboundShip.state === 'departing') {
        this.outboundShip.x = 120;
        this.outboundShip.z = 206.8;
        this.outboundShip.cargoCount = 0;
        this.outboundShip.state = 'arriving';
        this.updateShipCargoVisual(this.outboundShip);
      }
      this.exportYardStock = Math.min(this.maxYardVisual, this.exportYardStock + 10);
      this.syncYardVisuals();
    }

    update(dt, elapsed) {
      if (dt <= 0) return;
      this.updateInboundShip(dt, elapsed);
      this.updateOutboundShip(dt, elapsed);
      this.updateCranes(dt);
      this.updateWorkers(dt);
    }

    updateInboundShip(dt, elapsed) {
      const s = this.inboundShip;
      const bob = Math.sin(elapsed * 1.8) * 0.08;
      if (s.radarArm) s.radarArm.rotation.y += dt * 3.2;
      if (s.state === 'arriving') {
        s.x += dt * 18.0;
        s.z = s.berthZ + Math.max(0, (s.berthX - s.x) * 0.06);
        s.root.rotation.y = 0;
        s.wake.visible = true;
        s.statusText = '满载进港靠泊中';
        if (s.x >= s.berthX) {
          s.x = s.berthX;
          s.z = s.berthZ;
          s.state = 'unloading';
          s.wake.visible = false;
        }
      } else if (s.state === 'unloading') {
        s.statusText = `岸桥卸货中 (余 ${s.cargoCount}/${s.maxCargo}箱)`;
        if (s.cargoCount <= 0) {
          s.state = 'departing';
          s.wake.visible = true;
        }
      } else if (s.state === 'departing') {
        s.x -= dt * 21.0;
        s.z += dt * 4.5;
        s.root.rotation.y = Math.PI + 0.18;
        s.statusText = '已卸空 · 离港返航';
        if (s.x < -275) {
          s.x = -265;
          s.z = 218;
          s.cargoCount = s.maxCargo;
          s.state = 'arriving';
          this.shipsArrived++;
          this.updateShipCargoVisual(s);
        }
      }
      s.root.position.set(s.x, 0.1 + bob, s.z);
    }

    updateOutboundShip(dt, elapsed) {
      const s = this.outboundShip;
      const bob = Math.sin(elapsed * 1.6 + 1.4) * 0.08;
      if (s.radarArm) s.radarArm.rotation.y += dt * 3.2;
      if (s.state === 'arriving') {
        s.x -= dt * 18.0;
        s.z = s.berthZ + Math.max(0, (s.x - s.berthX) * 0.06);
        s.root.rotation.y = Math.PI;
        s.wake.visible = true;
        s.statusText = '空货轮进港靠泊中';
        if (s.x <= s.berthX) {
          s.x = s.berthX;
          s.z = s.berthZ;
          s.state = 'loading';
          s.wake.visible = false;
        }
      } else if (s.state === 'loading') {
        s.statusText = `岸桥装货中 (${s.cargoCount}/${s.maxCargo}箱)`;
        if (s.cargoCount >= s.maxCargo) {
          s.state = 'departing';
          s.wake.visible = true;
          this.shipsDispatched++;
        }
      } else if (s.state === 'departing') {
        s.x += dt * 22.0;
        s.z += dt * 5.2;
        s.root.rotation.y = -0.2;
        s.statusText = '满载集装箱 · 发往远方';
        if (s.x > 295) {
          s.x = 275;
          s.z = 218;
          s.cargoCount = 0;
          s.state = 'arriving';
          this.updateShipCargoVisual(s);
        }
      }
      s.root.position.set(s.x, 0.1 + bob, s.z);
    }

    updateCranes(dt) {
      const zShip = 13.4;
      const zYard = -11.0;

      this.cranes.forEach((cr) => {
        const isUnload = cr.mode === 'unload';
        const active = isUnload
          ? (this.inboundShip.state === 'unloading' && this.inboundShip.cargoCount > 0)
          : (this.outboundShip.state === 'loading' && this.outboundShip.cargoCount < this.outboundShip.maxCargo && this.exportYardStock > 0);

        if (!active) {
          cr.trolley.position.z += (0 - cr.trolley.position.z) * Math.min(1, dt * 3);
          cr.spreader.position.y += (-3.0 - cr.spreader.position.y) * Math.min(1, dt * 3);
          cr.heldBox.visible = false;
          this.syncCraneCables(cr);
          return;
        }

        const prevCycle = cr.cycle;
        cr.cycle = (cr.cycle + dt * 0.36) % 1.0;

        const srcZ = isUnload ? zShip : zYard;
        const dstZ = isUnload ? zYard : zShip;

        if (prevCycle < 0.22 && cr.cycle >= 0.22) {
          if (isUnload && this.inboundShip.cargoCount > 0) {
            const slot = this.inboundShip.slots[this.inboundShip.cargoCount - 1];
            cr.activeBoxColor = slot ? slot.colorHex : BOX_HEX[0];
            cr.heldBoxMat.color.copy(lin(cr.activeBoxColor));
            this.inboundShip.cargoCount--;
            this.updateShipCargoVisual(this.inboundShip);
          } else if (!isUnload && this.exportYardStock > 0) {
            cr.activeBoxColor = BOX_HEX[Math.floor(Math.random() * BOX_HEX.length)];
            cr.heldBoxMat.color.copy(lin(cr.activeBoxColor));
            this.exportYardStock = Math.max(0, this.exportYardStock - 1);
            this.syncYardVisuals();
          }
        }
        if (prevCycle < 0.72 && cr.cycle >= 0.72) {
          if (isUnload) {
            this.importYardStock = Math.min(this.maxYardVisual, this.importYardStock + 1);
            this.totalUnloadedFromShips++;
            const portSt = this.stationMgr.stations.get('S5');
            if (portSt) portSt.inventory.container = Math.min(240, (portSt.inventory.container || 0) + 8);
            this.syncYardVisuals();
          } else if (this.outboundShip.cargoCount < this.outboundShip.maxCargo) {
            this.outboundShip.cargoCount++;
            this.totalLoadedToShips++;
            this.updateShipCargoVisual(this.outboundShip);
          }
        }

        let tz = srcZ;
        let sy = -3.0;
        let holding = false;

        if (cr.cycle < 0.25) {
          const p = cr.cycle / 0.25;
          tz = srcZ;
          sy = -3.0 - Math.sin(p * Math.PI) * 5.2;
          holding = cr.cycle >= 0.16;
        } else if (cr.cycle < 0.55) {
          const p = (cr.cycle - 0.25) / 0.30;
          tz = srcZ + (dstZ - srcZ) * p;
          sy = -3.0;
          holding = true;
        } else if (cr.cycle < 0.75) {
          const p = (cr.cycle - 0.55) / 0.20;
          tz = dstZ;
          sy = -3.0 - Math.sin(p * Math.PI) * 5.2;
          holding = cr.cycle < 0.68;
        } else {
          const p = (cr.cycle - 0.75) / 0.25;
          tz = dstZ + (srcZ - dstZ) * p;
          sy = -3.0;
          holding = false;
        }

        cr.trolley.position.z = tz;
        cr.spreader.position.y = sy;
        cr.heldBox.visible = holding;
        this.syncCraneCables(cr);
      });
    }

    syncCraneCables(cr) {
      const h = Math.max(0.5, -cr.spreader.position.y);
      cr.cableL.scale.y = h;
      cr.cableL.position.y = -h * 0.5;
      cr.cableR.scale.y = h;
      cr.cableR.position.y = -h * 0.5;
    }

    updateWorkers(dt) {
      for (let i = 0; i < this.workers.length; i++) {
        const w = this.workers[i];
        w.t += dt * w.speed * w.dir;
        if (w.t >= 1) {
          w.t = 1;
          w.dir = -1;
          if (w.role === 'train_to_export' && this.exportYardStock < this.maxYardVisual) {
            this.exportYardStock = Math.min(this.maxYardVisual, this.exportYardStock + 0.35);
            this.syncYardVisuals();
          }
        } else if (w.t <= 0) {
          w.t = 0;
          w.dir = 1;
        }

        const x = w.ax + (w.bx - w.ax) * w.t;
        const z = w.az + (w.bz - w.az) * w.t;
        const dx = (w.bx - w.ax) * w.dir;
        const dz = (w.bz - w.az) * w.dir;

        w.group.position.set(x, w.yBase, z);
        w.group.rotation.y = Math.atan2(dx, dz);

        w.walkPhase += dt * 9.5;
        const swing = Math.sin(w.walkPhase) * 0.55;
        w.legL.rotation.x = swing;
        w.legR.rotation.x = -swing;

        const carrying = (w.role === 'import_to_train' && w.dir > 0) || (w.role === 'train_to_export' && w.dir > 0);
        w.carryBox.visible = carrying;
        if (carrying) {
          w.armL.rotation.x = -1.1;
          w.armR.rotation.x = -1.1;
        } else {
          w.armL.rotation.x = -swing * 0.7;
          w.armR.rotation.x = swing * 0.7;
        }
      }
    }
  }

  window.SteamRail.CargoPortManager = CargoPortManager;
})();
