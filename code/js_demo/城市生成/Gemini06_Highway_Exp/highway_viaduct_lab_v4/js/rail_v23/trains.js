// 精细化 3D 蒸汽机车（锅炉铆钉箍环/汽包/沙箱/管路/动轮连杆实时往复动画/驾驶室）
// + 独立铰接煤水车 + 4类专运货运车厢（煤矿漏斗车/原木插桩平车/散粮棚车/波纹集装箱专车 + 转向架）
window.SteamRail = window.SteamRail || {};

(function () {
  const CFG = window.SteamRail.CONFIG;
  const PAL = CFG.PALETTE;
  const lin = (hex) => window.SteamRail.linColor(hex);

  // 共享低开销基础几何体（转向架轮对、波纹板、木桩等）
  const SHARED = {
    wheelSmallGeo: (() => { const g = new THREE.CylinderGeometry(0.36, 0.36, 0.16, 12); g.rotateZ(Math.PI / 2); return g; })(),
    wheelDriveGeo: (() => { const g = new THREE.CylinderGeometry(0.58, 0.58, 0.18, 16); g.rotateZ(Math.PI / 2); return g; })(),
    wheelRimGeo:   (() => { const g = new THREE.TorusGeometry(0.56, 0.055, 6, 16); g.rotateY(Math.PI / 2); return g; })(),
    axleGeo:       (() => { const g = new THREE.CylinderGeometry(0.065, 0.065, 1.85, 6); g.rotateZ(Math.PI / 2); return g; })(),
    bufferGeo:     (() => { const g = new THREE.CylinderGeometry(0.14, 0.12, 0.32, 8); g.rotateX(Math.PI / 2); return g; })(),
    matSteel:      null,
    matBright:     null,
    matIron:       null,
    matCoal:       null,
    matBrass:      null,
    matWood:       null,
    matWoodLight:  null,
    matRedBuf:     null,
    matWarm:       null,
    matFire:       null,
    matTailRed:    null
  };

  function ensureSharedMats() {
    if (SHARED.matSteel) return;
    SHARED.matSteel     = new THREE.MeshStandardMaterial({ color: lin(0x363e47), roughness: 0.52, metalness: 0.5 });
    SHARED.matBright    = new THREE.MeshStandardMaterial({ color: lin(0xa6b3c0), roughness: 0.25, metalness: 0.85 });
    SHARED.matIron      = new THREE.MeshStandardMaterial({ color: lin(PAL.locoSmokebox), roughness: 0.72, metalness: 0.35 });
    SHARED.matCoal      = new THREE.MeshStandardMaterial({ color: lin(0x212428), roughness: 0.96 });
    SHARED.matBrass     = new THREE.MeshStandardMaterial({ color: lin(PAL.locoTrim), roughness: 0.32, metalness: 0.78 });
    SHARED.matWood      = new THREE.MeshStandardMaterial({ color: lin(PAL.wagonWood), roughness: 0.86 });
    SHARED.matWoodLight = new THREE.MeshStandardMaterial({ color: lin(0xdcc094), roughness: 0.84 });
    SHARED.matRedBuf    = new THREE.MeshStandardMaterial({ color: lin(0xb83834), roughness: 0.55 });
    SHARED.matWarm      = new THREE.MeshBasicMaterial({ color: 0xffe49e });
    SHARED.matFire      = new THREE.MeshBasicMaterial({ color: 0xff7b29 });
    SHARED.matTailRed   = new THREE.MeshBasicMaterial({ color: 0xff3b4e });
  }

  // 构建标准两轴转向架（含侧架、弹簧包、两根车轴与4个带钢箍车轮）
  function buildBogie(zOffset, wheelList) {
    const bg = new THREE.Group();
    bg.position.set(0, 0.36, zOffset);

    // 左右铸钢侧架 + 中央摇枕弹簧
    [-0.94, 0.94].forEach((sx) => {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 1.56), SHARED.matSteel);
      frame.position.set(sx, 0.04, 0);
      bg.add(frame);
      const spring = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 6), SHARED.matIron);
      spring.position.set(sx, 0.06, 0);
      bg.add(spring);
    });
    const bolster = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.16, 0.36), SHARED.matIron);
    bolster.position.y = 0.14;
    bg.add(bolster);

    // 前后两根轮对
    [-0.56, 0.56].forEach((az) => {
      const axleGroup = new THREE.Group();
      axleGroup.position.set(0, 0, az);
      axleGroup.add(new THREE.Mesh(SHARED.axleGeo, SHARED.matIron));
      [-0.82, 0.82].forEach((wx) => {
        const w = new THREE.Mesh(SHARED.wheelSmallGeo, SHARED.matSteel);
        w.position.x = wx;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.035, 5, 12).rotateY(Math.PI / 2), SHARED.matBright);
        rim.position.x = wx;
        axleGroup.add(w, rim);
      });
      bg.add(axleGroup);
      if (wheelList) wheelList.push(axleGroup);
    });

    return bg;
  }

  // 构建高精细 3D 蒸汽机车头（2-6-0 经典蒸汽货运机车 + 动轮连杆机构）
  function buildLocomotiveMesh(accentColor) {
    ensureSharedMats();
    const g = new THREE.Group();
    const matBoiler = new THREE.MeshStandardMaterial({ color: lin(PAL.locoBody), roughness: 0.58, metalness: 0.32 });
    const matAccent = new THREE.MeshStandardMaterial({ color: lin(accentColor || PAL.locoRed), roughness: 0.56, metalness: 0.18 });
    const matWhite  = new THREE.MeshStandardMaterial({ color: lin(0xeef1f4), roughness: 0.7 });

    const driveWheels = [];
    const siderods = [];

    // 1. 重型铸铁底盘车架 + 红色前端缓冲梁 + 双缓冲器 + 栅栏式排障器 (Cowcatcher)
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.48, 6.7), SHARED.matIron);
    frame.position.set(0, 0.82, 0.1);
    frame.castShadow = true;
    g.add(frame);

    // 两侧带护栏的检修走板 (Running Boards)
    [-1.08, 1.08].forEach((rx) => {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 4.9), matAccent);
      board.position.set(rx, 1.24, 0.85);
      g.add(board);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 4.3, 6), SHARED.matBrass);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(rx * 0.88, 2.02, 0.9);
      g.add(rail);
    });

    const frontBeam = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.44, 0.34), SHARED.matRedBuf);
    frontBeam.position.set(0, 0.84, 3.45);
    g.add(frontBeam);

    [-0.78, 0.78].forEach((bx) => {
      const buf = new THREE.Mesh(SHARED.bufferGeo, SHARED.matSteel);
      buf.position.set(bx, 0.86, 3.70);
      g.add(buf);
    });

    // 多栅条排障器（牛栏）
    const pilotGroup = new THREE.Group();
    pilotGroup.position.set(0, 0.44, 3.68);
    const pilotCore = new THREE.Mesh(new THREE.ConeGeometry(0.88, 0.96, 4), SHARED.matIron);
    pilotCore.rotation.x = Math.PI / 2;
    pilotCore.rotation.y = Math.PI / 4;
    pilotGroup.add(pilotCore);
    for (let s = -3; s <= 3; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.56, 0.06), matAccent);
      slat.position.set(s * 0.22, -0.02, 0.22 - Math.abs(s) * 0.09);
      slat.rotation.x = -0.45;
      pilotGroup.add(slat);
    }
    g.add(pilotGroup);

    // 2. 蒸汽锅炉主体 + 烟箱（带前门与铆钉环）+ 4 道抛光黄铜锅炉箍
    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.88, 3.45, 16), matBoiler);
    boiler.rotation.x = Math.PI / 2;
    boiler.position.set(0, 1.82, 0.45);
    boiler.castShadow = true;
    g.add(boiler);

    const smokebox = new THREE.Mesh(new THREE.CylinderGeometry(0.90, 0.90, 1.35, 16), SHARED.matIron);
    smokebox.rotation.x = Math.PI / 2;
    smokebox.position.set(0, 1.82, 2.55);
    smokebox.castShadow = true;
    g.add(smokebox);

    // 烟箱前凸圆门 + 中央锁紧把手 + 铆钉环
    const sbDoor = new THREE.Mesh(new THREE.SphereGeometry(0.76, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), SHARED.matIron);
    sbDoor.rotation.x = Math.PI / 2;
    sbDoor.position.set(0, 1.82, 3.02);
    g.add(sbDoor);
    const sbRing = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.045, 6, 16), SHARED.matSteel);
    sbRing.position.set(0, 1.82, 3.22);
    g.add(sbRing);
    const sbDart = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 0.14), SHARED.matBrass);
    sbDart.position.set(0, 1.82, 3.38);
    g.add(sbDart);

    // 黄铜锅炉紧固箍环 (4道)
    [-0.85, 0.05, 0.95, 1.85].forEach((bz) => {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.90, 0.90, 0.11, 16), SHARED.matBrass);
      band.rotation.x = Math.PI / 2;
      band.position.set(0, 1.82, bz);
      g.add(band);
    });

    // 锅炉顶部机械细节：喇叭形烟囱 + 蒸汽汽包(Steam Dome) + 沙箱(Sand Dome) + 铜铃 + 汽笛安全阀
    const stackBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.42, 12), SHARED.matIron);
    stackBase.position.set(0, 2.75, 2.60);
    const stackTube = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 1.15, 12), SHARED.matIron);
    stackTube.position.set(0, 3.32, 2.60);
    stackTube.castShadow = true;
    const stackCrown = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.055, 6, 12).rotateX(Math.PI / 2), SHARED.matBrass);
    stackCrown.position.set(0, 3.88, 2.60);
    g.add(stackBase, stackTube, stackCrown);

    // 汽包 (Steam Dome)
    const steamDome = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.65, 12), matAccent);
    steamDome.position.set(0, 2.86, 0.35);
    const steamCap = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), SHARED.matBrass);
    steamCap.position.set(0, 3.18, 0.35);
    g.add(steamDome, steamCap);

    // 沙箱 (Sand Dome)
    const sandDome = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.52, 12), matBoiler);
    sandDome.position.set(0, 2.80, 1.45);
    const sandCap = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), matBoiler);
    sandCap.position.set(0, 3.06, 1.45);
    g.add(sandDome, sandCap);

    // 黄铜铜铃 & 蒸汽汽笛
    const bell = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 10), SHARED.matBrass);
    bell.position.set(0, 2.82, 2.02);
    const whistle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.42, 8), SHARED.matBrass);
    whistle.position.set(0.24, 2.86, -0.45);
    g.add(bell, whistle);

    // 锅炉侧面蒸汽导管与空气压缩泵
    [-0.92, 0.92].forEach((px) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 3.4, 6), SHARED.matSteel);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(px, 1.62, 0.85);
      g.add(pipe);
    });
    const airPump = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.85, 8), SHARED.matSteel);
    airPump.position.set(-0.96, 1.72, -0.4);
    g.add(airPump);

    // 黄铜大探照前灯（烟箱上方）
    const lampCase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.42, 10), SHARED.matIron);
    lampCase.rotation.x = Math.PI / 2;
    lampCase.position.set(0, 2.74, 3.22);
    const lampLens = new THREE.Mesh(new THREE.CircleGeometry(0.22, 10), new THREE.MeshBasicMaterial({ color: 0xfff6c4 }));
    lampLens.position.set(0, 2.74, 3.44);
    g.add(lampCase, lampLens);

    // 3. 精细驾驶室（带凹陷窗框、暖光炉膛与外挑弧形顶盖）
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.26, 2.28, 2.15), matAccent);
    cab.position.set(0, 2.20, -2.08);
    cab.castShadow = true;
    g.add(cab);

    // 弧形出檐驾驶室顶盖 + 顶部通风天窗
    const cabRoof = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 2.62, 12, 1, false, -0.75, 1.5), SHARED.matIron);
    cabRoof.rotation.x = Math.PI / 2;
    cabRoof.scale.set(0.92, 1, 0.28);
    cabRoof.position.set(0, 3.16, -2.10);
    cabRoof.castShadow = true;
    g.add(cabRoof);

    const cabVent = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.22, 0.92), SHARED.matIron);
    cabVent.position.set(0, 3.55, -2.10);
    g.add(cabVent);

    // 驾驶室两侧双窗（黄铜窗框 + 暖灯玻璃 + 炉膛橘红火光）
    [-1.14, 1.14].forEach((wx) => {
      [-2.42, -1.68].forEach((wz) => {
        const wFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.84, 0.56), SHARED.matBrass);
        wFrame.position.set(wx, 2.48, wz);
        const wPane = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.44), SHARED.matWarm);
        wPane.position.set(wx, 2.48, wz);
        g.add(wFrame, wPane);
      });
    });
    const firebox = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, 0.14), SHARED.matFire);
    firebox.position.set(0, 1.72, -3.14);
    g.add(firebox);

    // 4. 蒸汽汽缸 + 3 对红色配重驱动大轮 + 1 对前导向轮 + 实时往复传动连杆
    [-1.08, 1.08].forEach((cx) => {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.12, 10), SHARED.matIron);
      cyl.rotation.x = Math.PI / 2;
      cyl.position.set(cx, 0.76, 2.48);
      cyl.castShadow = true;
      g.add(cyl);
      const cylCap = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 10), SHARED.matBrass);
      cylCap.rotation.x = Math.PI / 2;
      cylCap.position.set(cx, 0.76, 3.06);
      g.add(cylCap);
    });

    // 前导向小轮 (z = 2.65)
    const leadAxle = new THREE.Group();
    leadAxle.position.set(0, 0.36, 2.68);
    leadAxle.add(new THREE.Mesh(SHARED.axleGeo, SHARED.matIron));
    [-0.84, 0.84].forEach((wx) => {
      const w = new THREE.Mesh(SHARED.wheelSmallGeo, matAccent);
      w.position.x = wx;
      leadAxle.add(w);
    });
    g.add(leadAxle);
    driveWheels.push({ group: leadAxle, ratio: 1.6 });

    // 三对大动轮 (z = -1.25, 0.05, 1.35) —— 带红轮心、白配重块与亮钢轮箍
    const driveZs = [-1.22, 0.08, 1.38];
    driveZs.forEach((wz) => {
      const wg = new THREE.Group();
      wg.position.set(0, 0.58, wz);
      wg.add(new THREE.Mesh(SHARED.axleGeo, SHARED.matIron));
      [-0.90, 0.90].forEach((wx) => {
        const disc = new THREE.Mesh(SHARED.wheelDriveGeo, matAccent);
        disc.position.x = wx;
        const rim = new THREE.Mesh(SHARED.wheelRimGeo, SHARED.matBright);
        rim.position.x = wx;
        const cw = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.52), matWhite);
        cw.position.set(wx, -0.26, 0);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.26, 8).rotateZ(Math.PI / 2), SHARED.matBrass);
        hub.position.x = wx;
        wg.add(disc, rim, cw, hub);
      });
      g.add(wg);
      driveWheels.push({ group: wg, ratio: 1.0 });
    });

    // 左右往复传动连杆 (Connecting / Side Rods)
    [-1.06, 1.06].forEach((sx, sideIdx) => {
      const rod = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.13, 2.95), SHARED.matBright);
      rod.position.set(sx, 0.58, 0.08);
      g.add(rod);
      siderods.push({ mesh: rod, baseY: 0.58, baseZ: 0.08, phaseOff: sideIdx * Math.PI * 0.5 });

      // 活塞推杆（连接汽缸与中间动轮）
      const piston = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.10, 1.45), SHARED.matBright);
      piston.position.set(sx * 1.03, 0.72, 1.72);
      g.add(piston);
    });

    g.userData.driveWheels = driveWheels;
    g.userData.siderods = siderods;
    return g;
  }

  // 构建独立铰接煤水车 (Coal Tender，紧跟机车后方)
  function buildTenderMesh(accentColor) {
    ensureSharedMats();
    const g = new THREE.Group();
    const matBody = new THREE.MeshStandardMaterial({ color: lin(PAL.locoBody), roughness: 0.62, metalness: 0.28 });
    const matAccent = new THREE.MeshStandardMaterial({ color: lin(accentColor || PAL.locoRed), roughness: 0.58 });
    const wheelList = [];

    // 底盘与前后两副转向架
    const sill = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.34, 4.15), SHARED.matIron);
    sill.position.set(0, 0.76, 0);
    sill.castShadow = true;
    g.add(sill);

    g.add(buildBogie(-1.15, wheelList), buildBogie(1.15, wheelList));

    // 水箱与煤槽车身 + 机身涂装腰带
    const tank = new THREE.Mesh(new THREE.BoxGeometry(2.08, 1.38, 3.88), matBody);
    tank.position.set(0, 1.62, 0);
    tank.castShadow = true;
    g.add(tank);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.24, 3.92), matAccent);
    stripe.position.set(0, 1.56, 0);
    g.add(stripe);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.08, 3.94), SHARED.matBrass);
    trim.position.set(0, 2.28, 0);
    g.add(trim);

    // 凸起尖棱黑煤堆
    const coalHeap = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), SHARED.matCoal);
    coalHeap.scale.set(0.84, 0.52, 1.45);
    coalHeap.position.set(0, 2.42, 0.35);
    g.add(coalHeap);

    // 尾部加水口盖与攀爬小铁梯
    const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.16, 8), SHARED.matSteel);
    hatch.position.set(0, 2.38, -1.42);
    g.add(hatch);

    g.userData.wheels = wheelList;
    return g;
  }

  // 构建 4 合 1 专用货运车厢（按 cargoType 实时切换为：煤矿漏斗车 / 原木插桩平车 / 散粮棚车 / 波纹集装箱专车）
  function buildSpecializedWagonMesh() {
    ensureSharedMats();
    const g = new THREE.Group();
    const wheelList = [];

    // 1. 通用精细铁路底架（钢制中梁、空气制动缸、缓冲器、两副两轴转向架）
    const sill = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.32, 5.15), SHARED.matIron);
    sill.position.y = 0.76;
    sill.castShadow = true;
    g.add(sill);

    const airTank = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 1.25, 8).rotateX(Math.PI / 2), SHARED.matSteel);
    airTank.position.set(0.45, 0.56, 0);
    g.add(airTank);

    [-2.62, 2.62].forEach((cz) => {
      const coupler = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.36), SHARED.matSteel);
      coupler.position.set(0, 0.74, cz);
      g.add(coupler);
    });

    g.add(buildBogie(-1.55, wheelList), buildBogie(1.55, wheelList));

    // === 形态 A：煤/铁矿钢制筋肋敞口漏斗车 (Hopper Car) ===
    const hopperGroup = new THREE.Group();
    const matHopper = new THREE.MeshStandardMaterial({ color: lin(PAL.wagonSteel), roughness: 0.74, metalness: 0.35 });
    const hWallL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.32, 4.86), matHopper);
    hWallL.position.set(-0.98, 1.56, 0);
    hWallL.castShadow = true;
    const hWallR = hWallL.clone();
    hWallR.position.x = 0.98;
    const hWallF = new THREE.Mesh(new THREE.BoxGeometry(2.08, 1.32, 0.14), matHopper);
    hWallF.position.set(0, 1.56, 2.38);
    const hWallB = hWallF.clone();
    hWallB.position.z = -2.38;
    hopperGroup.add(hWallL, hWallR, hWallF, hWallB);
    // 车帮外部竖向加强钢肋 + 底部漏斗斗门
    for (let rz = -1.8; rz <= 1.85; rz += 0.9) {
      [-1.06, 1.06].forEach((rx) => {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.34, 0.10), SHARED.matIron);
        rib.position.set(rx, 1.56, rz);
        hopperGroup.add(rib);
      });
    }
    [-0.95, 0.95].forEach((hz) => {
      const chute = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.28, 0.42, 4), SHARED.matIron);
      chute.rotation.y = Math.PI / 4;
      chute.position.set(0, 0.56, hz);
      hopperGroup.add(chute);
    });
    const bulkMat = new THREE.MeshStandardMaterial({ color: lin(PAL.cargoCoal), roughness: 0.94 });
    const bulkHeap = new THREE.Group();
    [-1.15, 0, 1.15].forEach((mz, idx) => {
      const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(0.88, 0), bulkMat);
      mound.scale.set(0.95, 0.62 + (idx === 1 ? 0.12 : 0), 1.05);
      mound.position.set(0, 2.08, mz);
      bulkHeap.add(mound);
    });
    hopperGroup.add(bulkHeap);
    g.add(hopperGroup);

    // === 形态 B：原木插桩平车 (Timber Stake Flatcar) ===
    const timberGroup = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.14, 4.95), SHARED.matWood);
    deck.position.y = 0.98;
    timberGroup.add(deck);
    // 5 对两侧钢立桩
    for (let sz = -2.0; sz <= 2.05; sz += 1.0) {
      [-1.02, 1.02].forEach((sx) => {
        const stake = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.55, 0.09), SHARED.matRedBuf);
        stake.position.set(sx, 1.72, sz);
        timberGroup.add(stake);
      });
    }
    const logBundle = new THREE.Group();
    const logGeo = new THREE.CylinderGeometry(0.24, 0.24, 4.68, 8).rotateX(Math.PI / 2);
    const capGeo = new THREE.CircleGeometry(0.22, 8);
    const logOffsets = [
      [-0.54, 1.28], [0, 1.28], [0.54, 1.28],
      [-0.30, 1.68], [0.30, 1.68],
      [0, 2.04]
    ];
    logOffsets.forEach(([lx, ly]) => {
      const log = new THREE.Mesh(logGeo, SHARED.matWood);
      log.position.set(lx, ly, 0);
      log.castShadow = true;
      logBundle.add(log);
      [-2.35, 2.35].forEach((cz) => {
        const cap = new THREE.Mesh(capGeo, SHARED.matWoodLight);
        cap.position.set(lx, ly, cz);
        if (cz < 0) cap.rotation.y = Math.PI;
        logBundle.add(cap);
      });
    });
    timberGroup.add(logBundle);
    timberGroup.visible = false;
    g.add(timberGroup);

    // === 形态 C：散粮圆顶棚车 (Covered Grain Hopper) ===
    const grainGroup = new THREE.Group();
    const matGrainCar = new THREE.MeshStandardMaterial({ color: lin(0xd9c286), roughness: 0.72 });
    const gBody = new THREE.Mesh(new THREE.BoxGeometry(2.06, 1.48, 4.72), matGrainCar);
    gBody.position.y = 1.68;
    gBody.castShadow = true;
    const gRoof = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.06, 4.76, 12, 1, false, -0.75, 1.5), SHARED.matSteel);
    gRoof.rotation.x = Math.PI / 2;
    gRoof.scale.set(1, 1, 0.28);
    gRoof.position.set(0, 2.34, 0);
    const walkway = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 4.5), SHARED.matIron);
    walkway.position.set(0, 2.66, 0);
    grainGroup.add(gBody, gRoof, walkway);
    [-1.4, 0, 1.4].forEach((hz) => {
      const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.16, 8), SHARED.matBrass);
      hatch.position.set(0, 2.74, hz);
      grainGroup.add(hatch);
    });
    grainGroup.visible = false;
    g.add(grainGroup);

    // === 形态 D：波纹集装箱平车 (Corrugated ISO Container Car) ===
    const contGroup = new THREE.Group();
    const flatDeck = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.14, 5.0), SHARED.matSteel);
    flatDeck.position.y = 0.98;
    contGroup.add(flatDeck);

    const contBoxGroup = new THREE.Group();
    const contPalette = [0xe8743b, 0x2fa39c, 0x3b7bc4, 0xebb949];
    const contMat = new THREE.MeshStandardMaterial({ color: lin(contPalette[Math.floor(Math.random() * contPalette.length)]), roughness: 0.72 });
    const cBody = new THREE.Mesh(new THREE.BoxGeometry(1.98, 1.82, 4.46), contMat);
    cBody.position.y = 1.96;
    cBody.castShadow = true;
    contBoxGroup.add(cBody);
    // 集装箱侧壁竖向波纹加强筋 + 门锁杆
    for (let cz = -1.9; cz <= 1.95; cz += 0.48) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(2.04, 1.66, 0.11), contMat);
      rib.position.set(0, 1.96, cz);
      contBoxGroup.add(rib);
    }
    [-0.36, 0.36].forEach((lx) => {
      const lockBar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.72, 5), SHARED.matBright);
      lockBar.position.set(lx, 1.96, -2.25);
      contBoxGroup.add(lockBar);
    });
    contGroup.add(contBoxGroup);
    contGroup.visible = false;
    g.add(contGroup);

    g.userData = {
      wheels: wheelList,
      variants: { hopper: hopperGroup, timber: timberGroup, grain: grainGroup, container: contGroup },
      bulkHeap,
      bulkMat,
      logBundle,
      contBoxGroup,
      contMat
    };
    return g;
  }

  class SteamTrain {
    constructor(id, name, routeA, routeB, accentColor, manager) {
      this.id = id;
      this.name = name;
      this.routeA = routeA;
      this.routeB = routeB;
      this.targetStationId = routeB;
      this.originStationId = routeA;
      this.accentColor = accentColor;
      this.mgr = manager;

      this.state = 'running';
      this.loadTimer = 0;
      this.cargoType = null;
      this.cargoAmount = 0;
      this.statusText = '发车中';

      this.pathEdges = [];
      this.edgeIndex = 0;
      this.distOnEdge = 0;
      this.reservedEdgeId = null;

      this.trail = [];
      this.wheelAngle = 0;

      // 完整编组：蒸汽机车 + 独立铰接煤水车 + 3 节专运货车厢
      this.locoMesh = buildLocomotiveMesh(accentColor);
      this.tenderMesh = buildTenderMesh(accentColor);
      this.wagons = [buildSpecializedWagonMesh(), buildSpecializedWagonMesh(), buildSpecializedWagonMesh()];
      this.mgr.group.add(this.locoMesh);
      this.mgr.group.add(this.tenderMesh);
      this.wagons.forEach((w) => this.mgr.group.add(w));

      this.smokeTimer = 0;
      this.currentPos = new THREE.Vector3();
      this.currentTan = new THREE.Vector3(0, 0, 1);
    }

    setCargoVisual(cargoKey, loaded) {
      const info = cargoKey ? CFG.CARGO_TYPES[cargoKey] : null;
      const contPalette = [0xe8743b, 0x2fa39c, 0x3b7bc4, 0xebb949, 0x5ca856];
      this.wagons.forEach((w, idx) => {
        const ud = w.userData;
        const v = ud.variants;
        v.hopper.visible = false;
        v.timber.visible = false;
        v.grain.visible = false;
        v.container.visible = false;

        if (cargoKey === 'timber') {
          v.timber.visible = true;
          ud.logBundle.visible = !!loaded;
        } else if (cargoKey === 'grain') {
          v.grain.visible = true;
        } else if (cargoKey === 'container') {
          v.container.visible = true;
          ud.contBoxGroup.visible = !!loaded;
          ud.contMat.color.copy(lin(contPalette[(idx + (this.id.charCodeAt(1) || 0)) % contPalette.length]));
        } else {
          v.hopper.visible = true;
          ud.bulkHeap.visible = !!loaded;
          if (info) ud.bulkMat.color.copy(lin(info.color));
        }
      });
    }

    planRouteTo(stationId, startNodeId) {
      const targetSt = this.mgr.stationMgr.stations.get(stationId);
      if (!targetSt) return false;

      const targetNodes = targetSt.platformEdges.map((e) => e.toId);
      const path = this.mgr.railNet.findPath(startNodeId, targetNodes, this.id);
      if (!path || path.length === 0) {
        this.state = 'no_path';
        this.statusText = `无单向通路前往 ${targetSt.def.name}`;
        return false;
      }
      this.pathEdges = path;
      this.edgeIndex = 0;
      this.distOnEdge = 0;
      this.state = 'running';
      const lastEdge = path[path.length - 1];
      const laneNum = (lastEdge.platformIdx >= 0 ? lastEdge.platformIdx + 1 : 1);
      this.statusText = `驶向 ${targetSt.def.name} (${laneNum}道)`;
      return true;
    }

    placeAtStationStart(stationId) {
      const st = this.mgr.stationMgr.stations.get(stationId);
      if (!st) return false;
      for (let i = 0; i < st.platformEdges.length; i++) {
        const pe = st.platformEdges[i];
        if (this.planRouteTo(this.targetStationId, pe.toId)) {
          const prod = st.def.produces[0];
          this.cargoType = prod;
          this.cargoAmount = 24;
          this.setCargoVisual(prod, true);
          const pt = this.mgr.railNet.sampleEdgeAt(this.pathEdges[0], 0);
          this.currentPos.copy(pt.pos);
          this.currentTan.copy(pt.tan);
          this.initTrail(pt.pos, pt.tan);
          this.syncConsistTransforms(0);
          return true;
        }
      }
      return false;
    }

    initTrail(pos, tan) {
      this.trail = [];
      for (let i = 0; i < 60; i++) {
        this.trail.push({
          pos: pos.clone().addScaledVector(tan, -i * 0.55),
          tan: tan.clone()
        });
      }
    }

    releaseReservation() {
      if (this.reservedEdgeId) {
        this.mgr.railNet.setEdgeReserved(this.reservedEdgeId, null);
        this.reservedEdgeId = null;
      }
    }

    // 同步机车、煤水车、3节专运车厢位置与动轮/连杆实时往复运动
    syncConsistTransforms(stepDist) {
      const pt = { pos: this.currentPos, tan: this.currentTan };
      this.locoMesh.position.copy(pt.pos);
      this.locoMesh.rotation.set(0, Math.atan2(pt.tan.x, pt.tan.z), 0);

      // 驱动大轮旋转 & 传动连杆轨道圆周往复运动
      if (stepDist > 0) {
        this.wheelAngle += stepDist / 0.58;
        const dw = this.locoMesh.userData.driveWheels;
        for (let i = 0; i < dw.length; i++) {
          dw[i].group.rotation.x = this.wheelAngle * dw[i].ratio;
        }
        const rods = this.locoMesh.userData.siderods;
        const crankR = 0.22;
        for (let i = 0; i < rods.length; i++) {
          const r = rods[i];
          const a = this.wheelAngle + r.phaseOff;
          r.mesh.position.y = r.baseY + Math.sin(a) * crankR;
          r.mesh.position.z = r.baseZ + Math.cos(a) * crankR;
        }
        const tWheels = this.tenderMesh.userData.wheels;
        for (let i = 0; i < tWheels.length; i++) tWheels[i].rotation.x = this.wheelAngle * 1.6;
        for (let w = 0; w < this.wagons.length; w++) {
          const ww = this.wagons[w].userData.wheels;
          for (let i = 0; i < ww.length; i++) ww[i].rotation.x = this.wheelAngle * 1.6;
        }
      }

      // 煤水车紧贴机车后方 5.35m，3节专运货车厢依次间隔 5.55m 跟随
      const tp = this.sampleTrail(5.35);
      this.tenderMesh.position.copy(tp.pos);
      this.tenderMesh.rotation.set(0, Math.atan2(tp.tan.x, tp.tan.z), 0);

      const wagonLags = [10.4, 15.95, 21.5];
      for (let i = 0; i < this.wagons.length; i++) {
        const wp = this.sampleTrail(wagonLags[i]);
        this.wagons[i].position.copy(wp.pos);
        this.wagons[i].rotation.set(0, Math.atan2(wp.tan.x, wp.tan.z), 0);
      }
    }

    update(dt) {
      if (this.state === 'no_path') {
        this.loadTimer += dt;
        if (this.loadTimer > 1.5) {
          this.loadTimer = 0;
          const curEdge = this.pathEdges[this.edgeIndex];
          if (curEdge) this.planRouteTo(this.targetStationId, curEdge.toId);
        }
        return;
      }

      if (this.state === 'loading') {
        this.loadTimer -= dt;
        this.spawnSmoke(dt * 0.45);
        if (this.loadTimer <= 0) {
          const st = this.mgr.stationMgr.stations.get(this.targetStationId);
          if (this.cargoAmount > 0 && st) {
            st.totalUnloaded += this.cargoAmount;
            this.mgr.totalDeliveredTons += this.cargoAmount;
            if (st.id === 'S5' && this.mgr.portMgr) {
              this.mgr.portMgr.onTrainDeliveredToPort(this.cargoAmount);
            }
          }
          if (st) {
            const cargoKey = st.def.produces[Math.floor(Math.random() * st.def.produces.length)];
            const take = Math.min(24, Math.floor(st.inventory[cargoKey] || 24));
            st.inventory[cargoKey] = Math.max(0, (st.inventory[cargoKey] || 0) - take);
            st.totalLoaded += take;
            this.cargoType = cargoKey;
            this.cargoAmount = take || 18;
            this.setCargoVisual(this.cargoType, true);
            if (st.id === 'S5' && this.mgr.portMgr) {
              this.mgr.portMgr.onTrainPickedUpFromPort(this.cargoAmount);
            }
          }

          const lastEdge = this.pathEdges[this.pathEdges.length - 1];
          const prevOrigin = this.originStationId;
          this.originStationId = this.targetStationId;
          this.targetStationId = prevOrigin;

          const targetSt = this.mgr.stationMgr.stations.get(this.targetStationId);
          const targetNodes = targetSt ? targetSt.platformEdges.map((e) => e.toId) : [];

          const pathThru = this.mgr.railNet.findPath(lastEdge.toId, targetNodes, this.id);
          const pathRev  = this.mgr.railNet.findPath(lastEdge.fromId, targetNodes, this.id);
          const lenOf = (p) => p ? p.reduce((a, e) => a + e.length, 0) : Infinity;

          if (lenOf(pathRev) + 15 < lenOf(pathThru)) {
            this.pathEdges = pathRev;
            this.edgeIndex = 0;
            this.distOnEdge = 0;
            this.state = 'running';
            const pt = this.mgr.railNet.sampleEdgeAt(pathRev[0], 0);
            this.currentPos.copy(pt.pos);
            this.currentTan.copy(pt.tan);
            this.initTrail(pt.pos, pt.tan);
            this.syncConsistTransforms(0);
            const fin = pathRev[pathRev.length - 1];
            const laneNum = (fin.platformIdx >= 0 ? fin.platformIdx + 1 : 1);
            this.statusText = `换端发车 → ${targetSt.def.name} (${laneNum}道)`;
          } else {
            this.planRouteTo(this.targetStationId, lastEdge.toId);
          }
        }
        return;
      }

      const edge = this.pathEdges[this.edgeIndex];
      if (!edge) return;

      if (edge.reservedBy && edge.reservedBy !== this.id && this.distOnEdge < 2.5) {
        this.state = 'waiting';
        this.statusText = '信号灯等候会车';
        this.spawnSmoke(dt * 0.35);
        return;
      }

      this.state = 'running';
      if (this.reservedEdgeId !== edge.id) {
        this.releaseReservation();
        this.mgr.railNet.setEdgeReserved(edge.id, this.id);
        this.reservedEdgeId = edge.id;
      }

      const speed = edge.isPlatform ? CFG.TRAIN_APPROACH_SPEED : CFG.TRAIN_BASE_SPEED;
      const step = speed * dt;
      this.distOnEdge += step;

      while (this.distOnEdge >= edge.length) {
        const overflow = this.distOnEdge - edge.length;
        if (this.edgeIndex + 1 < this.pathEdges.length) {
          const nextEdge = this.pathEdges[this.edgeIndex + 1];
          if (nextEdge.reservedBy && nextEdge.reservedBy !== this.id) {
            this.distOnEdge = edge.length - 0.1;
            this.state = 'waiting';
            this.statusText = '道岔前红灯等候';
            break;
          }
          this.edgeIndex++;
          this.distOnEdge = overflow;
          this.releaseReservation();
          this.mgr.railNet.setEdgeReserved(nextEdge.id, this.id);
          this.reservedEdgeId = nextEdge.id;
        } else {
          this.distOnEdge = edge.length;
          this.state = 'loading';
          this.loadTimer = CFG.LOAD_DURATION;
          const cName = this.cargoType ? CFG.CARGO_TYPES[this.cargoType].name : '货物';
          const laneNum = (edge.platformIdx >= 0 ? edge.platformIdx + 1 : 1);
          this.statusText = `${laneNum}道装卸 ${cName}`;
          break;
        }
      }

      const activeEdge = this.pathEdges[this.edgeIndex];
      const pt = this.mgr.railNet.sampleEdgeAt(activeEdge, this.distOnEdge);
      this.currentPos.copy(pt.pos);
      this.currentTan.copy(pt.tan);

      if (this.trail.length === 0 || this.trail[0].pos.distanceTo(pt.pos) > 0.42) {
        this.trail.unshift({ pos: pt.pos.clone(), tan: pt.tan.clone() });
        if (this.trail.length > 96) this.trail.pop();
      }

      this.syncConsistTransforms(step);
      if (pt.structType !== 'tunnel') {
        this.spawnSmoke(dt);
      }
    }

    sampleTrail(targetDist) {
      let acc = 0;
      for (let i = 0; i < this.trail.length - 1; i++) {
        const a = this.trail[i];
        const b = this.trail[i + 1];
        const seg = a.pos.distanceTo(b.pos);
        if (acc + seg >= targetDist) {
          const f = (targetDist - acc) / Math.max(1e-4, seg);
          return {
            pos: a.pos.clone().lerp(b.pos, f),
            tan: a.tan.clone().lerp(b.tan, f).normalize()
          };
        }
        acc += seg;
      }
      return this.trail[this.trail.length - 1] || { pos: this.currentPos, tan: this.currentTan };
    }

    spawnSmoke(dt) {
      this.smokeTimer += dt;
      if (this.smokeTimer > 0.16) {
        this.smokeTimer = 0;
        const p = this.currentPos.clone().addScaledVector(this.currentTan, 2.55);
        p.y += 4.05;
        this.mgr.spawnPuff(p);
      }
    }
  }

  class TrainManager {
    constructor(scene, railNet, stationMgr) {
      this.scene = scene;
      this.railNet = railNet;
      this.stationMgr = stationMgr;

      this.group = new THREE.Group();
      this.group.name = 'TrainsGroup';
      this.scene.add(this.group);

      this.trains = [];
      this.puffs = [];
      this.nextTrainId = 1;
      this.totalDeliveredTons = 0;
      this.followTrainId = null;

      this.puffGeo = new THREE.SphereGeometry(0.45, 7, 7);
      this.puffMat = new THREE.MeshBasicMaterial({ color: 0xf7fafc, transparent: true, opacity: 0.72 });

      // 初始开出 8 列蒸汽货运列车（全面覆盖大小站、港铁、空铁、跨镜湖高架桥与翠岭穿山隧道！）
      this.spawnTrain('S1', 'S2', 0xb83c38, '苍松-镜湖 1号');
      this.spawnTrain('S1', 'S3', 0x2f75b5, '苍松-炭谷 2号');
      this.spawnTrain('S1', 'S4', 0x3b8c5a, '北南特快 3号');
      this.spawnTrain('S2', 'S4', 0xc97d2e, '镜湖-总站 4号');
      this.spawnTrain('S5', 'S4', 0xe8743b, '港铁进口 5号');
      this.spawnTrain('S1', 'S5', 0x2fa39c, '港铁出口 6号');
      this.spawnTrain('S2', 'S6', 0x38b6ff, '跨湖空铁 7号');
      this.spawnTrain('S1', 'S6', 0x9b5de5, '翠岭穿山 8号');
    }

    spawnTrain(fromId, toId, colorHex, customName) {
      if (fromId === toId) return null;
      const palette = [0xb83c38, 0x2f75b5, 0x3b8c5a, 0xc97d2e, 0x7c4da8, 0x2d8a8a];
      const id = 'T' + this.nextTrainId++;
      const color = colorHex || palette[(this.nextTrainId - 2) % palette.length];
      const name = customName || `蒸汽货运 ${this.nextTrainId - 1}号`;
      const tr = new SteamTrain(id, name, fromId, toId, color, this);
      const ok = tr.placeAtStationStart(fromId);
      if (!ok) {
        this.group.remove(tr.locoMesh);
        this.group.remove(tr.tenderMesh);
        tr.wagons.forEach((w) => this.group.remove(w));
        return null;
      }
      this.trains.push(tr);
      return tr;
    }

    spawnPuff(pos) {
      if (this.puffs.length > 90) return;
      const m = new THREE.Mesh(this.puffGeo, this.puffMat.clone());
      m.position.copy(pos);
      m.userData = { age: 0, maxAge: 1.5, vx: (Math.random() - 0.5) * 0.8, vz: (Math.random() - 0.5) * 0.8 };
      this.group.add(m);
      this.puffs.push(m);
    }

    update(dt) {
      for (let i = 0; i < this.trains.length; i++) {
        this.trains[i].update(dt);
      }

      for (let i = this.puffs.length - 1; i >= 0; i--) {
        const p = this.puffs[i];
        p.userData.age += dt;
        const t = p.userData.age / p.userData.maxAge;
        if (t >= 1) {
          this.group.remove(p);
          p.material.dispose();
          this.puffs.splice(i, 1);
          continue;
        }
        p.position.y += dt * 2.6;
        p.position.x += p.userData.vx * dt;
        p.position.z += p.userData.vz * dt;
        const s = 0.7 + t * 2.1;
        p.scale.set(s, s, s);
        p.material.opacity = 0.7 * (1 - t);
      }
    }
  }

  window.SteamRail.TrainManager = TrainManager;
})();
