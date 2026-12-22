// 精细化国际货运机场模块：
// 流线旋转体宽体货运飞机（渐缩后掠翼/融合翼梢小翼/吊挂双涡扇发动机/驾驶舱多格风挡/双轮起落架）
// + 外露钢肋拱顶机库（半开滑门/采光天窗/ULD拖车牵引车）
// + 棱肋渐变混凝土空管塔台（外挑观测廊道/倒锥全景玻璃指挥室/弧面旋转雷达/天线阵）
// + 跑道瞄准点标线/滑行道引导线/风向袋
window.SteamRail = window.SteamRail || {};

(function () {
  const lin = (hex) => window.SteamRail.linColor(hex);

  const AIR_BOX_HEX = [0x3b82f6, 0xf59e0b, 0x10b981, 0xef4444, 0xeae5d8];

  // 构建高精细 3D 宽体货运飞机（机头朝 +X）
  function buildCargoPlaneMesh(stripeHex) {
    const root = new THREE.Group();

    const whiteMat = new THREE.MeshStandardMaterial({ color: lin(0xf4f5f7), roughness: 0.42, metalness: 0.14 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: lin(0xd5dce3), roughness: 0.48, metalness: 0.2 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: lin(stripeHex), roughness: 0.48, metalness: 0.14 });
    const wingMat = new THREE.MeshStandardMaterial({ color: lin(0xdde3e9), roughness: 0.48, metalness: 0.22 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: lin(0xcad2da), roughness: 0.22, metalness: 0.85 });
    const darkMat = new THREE.MeshStandardMaterial({ color: lin(0x272f37), roughness: 0.62, metalness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: lin(0x3a6f94), roughness: 0.14, metalness: 0.4, envMapIntensity: 1.35 });

    // 1. 平滑旋转体机身 (LatheGeometry：圆润雷达罩机头 + 圆柱主舱 + 流线收尾 APU 尾锥)
    const lathePts = [
      new THREE.Vector2(0.01, -9.8),
      new THREE.Vector2(0.28, -9.5),
      new THREE.Vector2(0.68, -7.8),
      new THREE.Vector2(1.06, -5.6),
      new THREE.Vector2(1.22, -4.0),
      new THREE.Vector2(1.24,  4.8),
      new THREE.Vector2(1.16,  6.2),
      new THREE.Vector2(0.92,  7.5),
      new THREE.Vector2(0.55,  8.4),
      new THREE.Vector2(0.18,  8.85),
      new THREE.Vector2(0.01,  9.0)
    ];
    const fuseGeo = new THREE.LatheGeometry(lathePts, 18);
    fuseGeo.rotateZ(-Math.PI / 2); // 旋转使 Y 轴（机头 +9）对齐 +X
    const fuselage = new THREE.Mesh(fuseGeo, whiteMat);
    fuselage.position.set(0, 2.35, 0);
    fuselage.castShadow = true;
    root.add(fuselage);

    // 机身航司彩色涂装腰线 + 机腹翼盒整流罩
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.255, 1.255, 10.6, 16, 1, true), stripeMat);
    stripe.rotation.z = Math.PI / 2;
    stripe.scale.set(1, 1, 0.26); // 压缩为沿侧腰的色带
    stripe.position.set(0.2, 2.32, 0);
    // 两侧更清晰的立体色带
    [-1.23, 1.23].forEach((sz) => {
      const band = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.34, 0.06), stripeMat);
      band.position.set(0.2, 2.28, sz);
      root.add(band);
    });

    const belly = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.72, 2.0), bellyMat);
    belly.position.set(0.2, 1.48, 0);
    root.add(belly);

    // 货机前部侧大型主甲板货舱门轮廓线
    const cargoDoor = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.15, 0.06), darkMat);
    cargoDoor.position.set(3.4, 2.62, -1.21);
    root.add(cargoDoor);

    // 驾驶舱多格风挡玻璃（带阶梯前倾角）
    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.56, 1.62), glassMat);
    cockpit.position.set(6.55, 2.86, 0);
    cockpit.rotation.z = -0.22;
    root.add(cockpit);

    // 2. 渐缩后掠梯形主翼（ExtrudeGeometry 真实翼型平面 + 上反融合翼梢小翼 Winglets）
    [-1, 1].forEach((side) => {
      const wShape = new THREE.Shape();
      wShape.moveTo(2.4, 0);
      wShape.lineTo(-1.4, 0);
      wShape.lineTo(-3.4, side * 9.2);
      wShape.lineTo(-1.6, side * 9.2);
      wShape.closePath();
      const wGeo = new THREE.ExtrudeGeometry(wShape, { depth: 0.26, bevelEnabled: false });
      wGeo.rotateX(Math.PI / 2);
      const wing = new THREE.Mesh(wGeo, wingMat);
      wing.position.set(0.4, 1.98, side * 0.9);
      wing.rotation.x = side * -0.05; // 真实机翼上反角
      wing.castShadow = true;
      root.add(wing);

      // 上翘融合式翼梢小翼 (Blended Winglet)
      const wl = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.35, 0.14), stripeMat);
      wl.position.set(-2.05, 2.95, side * 10.15);
      wl.rotation.x = side * 0.22;
      wl.rotation.z = 0.28;
      root.add(wl);

      // 翼下襟翼滑轨整流罩 (Flap Track Fairings)
      [3.8, 6.4].forEach((fz) => {
        const fairing = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.22, 0.22), bellyMat);
        fairing.position.set(-0.6 - fz * 0.18, 1.72 + fz * 0.04, side * fz);
        root.add(fairing);
      });

      // 吊挂式大涵道比涡扇发动机（吊架 + 亮铬进气唇口 + 暗黑风扇盘 + 白色整流锥 + 涂装短舱 + 喷口）
      const ez = side * 3.8;
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.72, 0.24), bellyMat);
      pylon.position.set(1.25, 1.68, ez);
      root.add(pylon);

      const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.56, 2.35, 14).rotateZ(Math.PI / 2), stripeMat);
      nacelle.position.set(1.45, 1.25, ez);
      nacelle.castShadow = true;
      root.add(nacelle);

      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.61, 0.08, 8, 14).rotateY(Math.PI / 2), chromeMat);
      lip.position.set(2.62, 1.25, ez);
      root.add(lip);

      const fanFace = new THREE.Mesh(new THREE.CircleGeometry(0.56, 12).rotateY(Math.PI / 2), darkMat);
      fanFace.position.set(2.58, 1.25, ez);
      root.add(fanFace);

      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.36, 8).rotateZ(-Math.PI / 2), whiteMat);
      spinner.position.set(2.74, 1.25, ez);
      root.add(spinner);

      const exhaust = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.95, 10).rotateZ(Math.PI / 2), darkMat);
      exhaust.position.set(0.05, 1.25, ez);
      root.add(exhaust);
    });

    // 3. 梯形后掠垂直尾翼 + 渐缩水平尾翼
    const vShape = new THREE.Shape();
    vShape.moveTo(0, 0);
    vShape.lineTo(3.4, 0);
    vShape.lineTo(1.2, 4.1);
    vShape.lineTo(-0.4, 4.1);
    vShape.closePath();
    const vGeo = new THREE.ExtrudeGeometry(vShape, { depth: 0.24, bevelEnabled: false });
    vGeo.translate(0, 0, -0.12);
    const vTail = new THREE.Mesh(vGeo, stripeMat);
    vTail.position.set(-9.1, 2.85, 0);
    vTail.castShadow = true;
    root.add(vTail);

    [-1, 1].forEach((side) => {
      const hShape = new THREE.Shape();
      hShape.moveTo(1.2, 0);
      hShape.lineTo(-0.8, 0);
      hShape.lineTo(-1.8, side * 3.6);
      hShape.lineTo(-0.6, side * 3.6);
      hShape.closePath();
      const hGeo = new THREE.ExtrudeGeometry(hShape, { depth: 0.18, bevelEnabled: false });
      hGeo.rotateX(Math.PI / 2);
      const hTail = new THREE.Mesh(hGeo, wingMat);
      hTail.position.set(-8.2, 2.75, side * 0.45);
      root.add(hTail);
    });

    // 4. 精细前三点双轮起落架（镀铬减震支柱 + 双轮胎 + 滑行大灯）
    const gearGroup = new THREE.Group();
    const strutGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.35, 8);
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.20, 10).rotateX(Math.PI / 2);
    [[5.8, 0], [-0.4, -1.85], [-0.4, 1.85]].forEach(([gx, gz]) => {
      const strut = new THREE.Mesh(strutGeo, chromeMat);
      strut.position.set(gx, 0.95, gz);
      gearGroup.add(strut);
      [-0.18, 0.18].forEach((wz) => {
        const wh = new THREE.Mesh(wheelGeo, darkMat);
        wh.position.set(gx, 0.32, gz + wz);
        gearGroup.add(wh);
      });
    });
    const taxiLamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfff8d6 }));
    taxiLamp.position.set(6.0, 0.85, 0);
    gearGroup.add(taxiLamp);
    root.add(gearGroup);

    // 翼尖红绿航行灯
    const navL = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff3850 }));
    navL.position.set(-2.1, 2.55, -10.15);
    const navR = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), new THREE.MeshBasicMaterial({ color: 0x2ee67a }));
    navR.position.set(-2.1, 2.55, 10.15);
    root.add(navL, navR);

    return { root, gearGroup, navL, navR };
  }

  function buildCrewMesh() {
    const g = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: lin(0xf1c7a5), roughness: 0.8 });
    const vestMat = new THREE.MeshStandardMaterial({ color: lin(0xd9f53b), roughness: 0.72 });
    const pantMat = new THREE.MeshStandardMaterial({ color: lin(0x283340), roughness: 0.85 });
    const helmMat = new THREE.MeshStandardMaterial({ color: lin(0xffffff), roughness: 0.5 });

    const legGeo = new THREE.BoxGeometry(0.24, 0.66, 0.24);
    legGeo.translate(0, -0.33, 0);
    const legL = new THREE.Mesh(legGeo, pantMat);
    legL.position.set(-0.16, 0.66, 0);
    const legR = new THREE.Mesh(legGeo, pantMat);
    legR.position.set(0.16, 0.66, 0);
    g.add(legL, legR);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.74, 0.36), vestMat);
    torso.position.set(0, 1.04, 0);
    g.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), skinMat);
    head.position.set(0, 1.62, 0);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), helmMat);
    helm.position.set(0, 1.68, 0);
    g.add(head, helm);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.5, 0.5),
      new THREE.MeshStandardMaterial({ color: lin(0x3b82f6), roughness: 0.75 })
    );
    box.position.set(0, 1.1, 0.46);
    g.add(box);

    g.scale.set(1.4, 1.4, 1.4);
    return { group: g, legL, legR, box };
  }

  class CargoAirportManager {
    constructor(scene, terrain, stationMgr) {
      this.scene = scene;
      this.terrain = terrain;
      this.stationMgr = stationMgr;

      this.group = new THREE.Group();
      this.group.name = 'CargoAirportGroup';
      this.scene.add(this.group);

      this.centerX = 34;
      this.runwayZ = -40;
      this.apronZ = -23;
      this.yBase = this.terrain.stationPadHeight;

      this.flightsCompleted = 0;
      this.airCargoTons = 0;
      this.radarDish = null;
      this.beaconLamp = null;
      this.windsock = null;
      this.planes = [];
      this.crews = [];
      this.contrails = [];

      this.contrailGeo = new THREE.SphereGeometry(0.55, 6, 6);
      this.contrailMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });

      this.buildAirportFacility();
      this.initPlanes();
      this.buildCrew();
    }

    buildAirportFacility() {
      const y = this.yBase;
      const cx = this.centerX;
      const rz = this.runwayZ;
      const az = this.apronZ;

      const asphaltMat = new THREE.MeshStandardMaterial({ color: lin(0x3a414a), roughness: 0.9 });
      const concreteMat = new THREE.MeshStandardMaterial({ color: lin(0xc9c8c0), roughness: 0.88 });
      const whiteMat = new THREE.MeshStandardMaterial({ color: lin(0xf3f4f6), roughness: 0.75 });
      const yellowMat = new THREE.MeshStandardMaterial({ color: lin(0xf2be3c), roughness: 0.75 });
      const hangarWallMat = new THREE.MeshStandardMaterial({ color: lin(0xe7e4da), roughness: 0.82 });
      const hangarRoofMat = new THREE.MeshStandardMaterial({ color: lin(0x46637f), roughness: 0.65, metalness: 0.22 });
      const steelDarkMat = new THREE.MeshStandardMaterial({ color: lin(0x2f3a45), roughness: 0.52, metalness: 0.45 });
      const glassMat = new THREE.MeshStandardMaterial({ color: lin(0x3da8cc), roughness: 0.22, metalness: 0.35 });
      const warmGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });
      const orangeMat = new THREE.MeshStandardMaterial({ color: lin(0xf06224), roughness: 0.68 });

      // 1. 机场混凝土总坪 + 主跑道 (104m × 13.8m)
      const apronPad = new THREE.Mesh(new THREE.BoxGeometry(108, 0.34, 35), concreteMat);
      apronPad.position.set(cx, y - 0.08, -31);
      apronPad.receiveShadow = true;
      this.group.add(apronPad);

      const runway = new THREE.Mesh(new THREE.BoxGeometry(104, 0.22, 13.8), asphaltMat);
      runway.position.set(cx, y + 0.04, rz);
      runway.receiveShadow = true;
      this.group.add(runway);

      // 跑道入口斑马线 (Threshold) + 瞄准点大白块 (Aiming Points) + 中轴虚线 + 边线
      [-46, 46].forEach((dx) => {
        for (let k = -4.6; k <= 4.6; k += 1.84) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.05, 0.75), whiteMat);
          bar.position.set(cx + dx, y + 0.17, rz + k);
          this.group.add(bar);
        }
      });
      [-28, 28].forEach((dx) => {
        [-3.4, 3.4].forEach((dz) => {
          const aim = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.05, 1.55), whiteMat);
          aim.position.set(cx + dx, y + 0.17, rz + dz);
          this.group.add(aim);
        });
      });
      [-6.5, 6.5].forEach((dz) => {
        const edge = new THREE.Mesh(new THREE.BoxGeometry(102, 0.05, 0.32), whiteMat);
        edge.position.set(cx, y + 0.17, rz + dz);
        this.group.add(edge);
      });
      for (let dx = -36; dx <= 36; dx += 8) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.05, 0.45), whiteMat);
        dash.position.set(cx + dx, y + 0.17, rz);
        this.group.add(dash);
      }

      // 跑道两侧进近导灯 + 边灯
      const edgeLightMat = new THREE.MeshBasicMaterial({ color: 0xffe484 });
      const endLightMat = new THREE.MeshBasicMaterial({ color: 0x38e8ff });
      const lGeo = new THREE.SphereGeometry(0.24, 6, 6);
      for (let dx = -48; dx <= 48; dx += 12) {
        [-7.3, 7.3].forEach((dz) => {
          const lamp = new THREE.Mesh(lGeo, Math.abs(dx) >= 48 ? endLightMat : edgeLightMat);
          lamp.position.set(cx + dx, y + 0.35, rz + dz);
          this.group.add(lamp);
        });
      }

      // 跑道南侧风向袋 (Windsock)
      const wsPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 5.2, 6), whiteMat);
      wsPole.position.set(cx - 44, y + 2.6, rz + 10.5);
      this.group.add(wsPole);
      const sock = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.2, 8, 1, true), orangeMat);
      sock.rotation.z = -Math.PI * 0.46;
      sock.position.set(cx - 42.8, y + 4.9, rz + 10.5);
      this.group.add(sock);
      this.windsock = sock;

      // 2. 平行滑行道与停机坪引导黄线
      const taxi = new THREE.Mesh(new THREE.BoxGeometry(82, 0.18, 5.6), asphaltMat);
      taxi.position.set(cx, y + 0.03, az);
      this.group.add(taxi);
      const taxiLine = new THREE.Mesh(new THREE.BoxGeometry(80, 0.05, 0.26), yellowMat);
      taxiLine.position.set(cx, y + 0.14, az);
      this.group.add(taxiLine);

      [-34, 34].forEach((dx) => {
        const conn = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.18, 16), asphaltMat);
        conn.position.set(cx + dx, y + 0.03, (rz + az) * 0.5);
        this.group.add(conn);
        const cLine = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 14), yellowMat);
        cLine.position.set(cx + dx, y + 0.14, (rz + az) * 0.5);
        this.group.add(cLine);
      });

      [-16, 16].forEach((dx) => {
        const stop = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 7.2), yellowMat);
        stop.position.set(cx + dx + 6, y + 0.15, az);
        this.group.add(stop);
      });

      // 3. 精细化外露钢肋拱顶航空机库（半开滑门显露暖光机库内景 + 天窗 + 空铁转运 ULD 拖车）
      const hx = cx - 2;
      const hz = -14.8;
      const hangarG = new THREE.Group();
      hangarG.position.set(hx, y, hz);

      // 主体侧墙与背墙
      const mainWall = new THREE.Mesh(new THREE.BoxGeometry(25.2, 6.6, 9.6), hangarWallMat);
      mainWall.position.set(0, 3.3, 0);
      mainWall.castShadow = true;
      mainWall.receiveShadow = true;
      hangarG.add(mainWall);

      // 两侧透光高侧窗带 (Clerestory Windows)
      [-4.85, 4.85].forEach((wz) => {
        const cWin = new THREE.Mesh(new THREE.BoxGeometry(22.4, 1.15, 0.12), glassMat);
        cWin.position.set(0, 5.4, wz);
        hangarG.add(cWin);
      });

      // 朝向停机坪 (-Z) 的大型分段推拉机库大门（半开启，露出暖灯照明内部机库湾！）
      const bayInterior = new THREE.Mesh(new THREE.BoxGeometry(12.2, 5.2, 0.35), new THREE.MeshBasicMaterial({ color: 0x3b352a }));
      bayInterior.position.set(0, 2.65, -4.78);
      const bayLight = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.32, 0.42), warmGlowMat);
      bayLight.position.set(0, 4.95, -4.82);
      hangarG.add(bayInterior, bayLight);

      [-8.8, 8.8].forEach((dx) => {
        const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(5.6, 5.4, 0.28), hangarRoofMat);
        doorLeaf.position.set(dx, 2.75, -4.92);
        hangarG.add(doorLeaf);
      });

      // 拱形金属屋顶（精确全长 25.8m ExtrudeGeometry，杜绝缩放错位）+ 7 道外露深钢弧形拱肋
      const hR = 5.05;
      const hH = hR * 0.65;
      const hShape = new THREE.Shape();
      for (let s = 0; s <= 16; s++) {
        const a = Math.PI - (s / 16) * Math.PI;
        const x = Math.cos(a) * hR;
        const yy = Math.sin(a) * hH;
        if (s === 0) hShape.moveTo(x, yy);
        else hShape.lineTo(x, yy);
      }
      hShape.closePath();
      const vaultGeo = new THREE.ExtrudeGeometry(hShape, { depth: 25.8, bevelEnabled: false });
      vaultGeo.rotateY(Math.PI / 2);
      vaultGeo.translate(-12.9, 0, 0);
      const vault = new THREE.Mesh(vaultGeo, hangarRoofMat);
      vault.position.set(0, 6.55, 0);
      vault.castShadow = true;
      hangarG.add(vault);

      for (let rx = -12.4; rx <= 12.5; rx += 4.13) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(5.12, 0.18, 6, 16, Math.PI), steelDarkMat);
        rib.rotation.y = Math.PI / 2;
        rib.scale.set(1, 0.65, 1);
        rib.position.set(rx, 6.55, 0);
        hangarG.add(rib);
      }

      // 机库顶部 HVAC 机组 + 航空货运站招牌
      const hvac = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.1, 2.2), concreteMat);
      hvac.position.set(-7.5, 9.9, 0);
      hangarG.add(hvac);
      this.group.add(hangarG);

      // 航空集装箱 ULD 堆垛 + 停靠的黄色机场行李/货物牵引车 (Tug + Dollies)
      const uldGeo = new THREE.BoxGeometry(2.5, 1.65, 1.95);
      for (let i = 0; i < 8; i++) {
        const m = new THREE.Mesh(
          uldGeo,
          new THREE.MeshStandardMaterial({ color: lin(AIR_BOX_HEX[i % AIR_BOX_HEX.length]), roughness: 0.72, metalness: 0.18 })
        );
        m.position.set(cx - 26 + (i % 4) * 3.3, y + 0.95 + Math.floor(i / 4) * 1.72, -16.0);
        m.castShadow = true;
        this.group.add(m);
      }
      // 黄色机坪牵引车
      const tug = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.15, 1.55), yellowMat);
      tug.position.set(cx - 28.5, y + 0.78, -20.5);
      tug.castShadow = true;
      const tugCab = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.95, 1.35), glassMat);
      tugCab.position.set(cx - 29.0, y + 1.65, -20.5);
      this.group.add(tug, tugCab);

      // 4. 精细化建筑级空管塔台（东移至 cx+32 留足 Gate B 货机翼尖安全净距！）
      const tx = cx + 32;
      const tz = -14.2;
      const towerG = new THREE.Group();
      towerG.position.set(tx, y, tz);

      // 塔基配套业务裙房
      const baseBldg = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.2, 6.2), hangarWallMat);
      baseBldg.position.set(0, 1.6, 0);
      baseBldg.castShadow = true;
      towerG.add(baseBldg);

      // 渐变八角混凝土主塔筒 + 四面垂直外露棱肋 + 电梯竖井玻璃条
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 2.25, 14.2, 8), hangarWallMat);
      shaft.position.set(0, 7.6, 0);
      shaft.castShadow = true;
      towerG.add(shaft);

      for (let a = 0; a < 4; a++) {
        const ang = (a / 4) * Math.PI * 2;
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.45, 13.8, 0.85), concreteMat);
        fin.position.set(Math.sin(ang) * 1.95, 7.6, Math.cos(ang) * 1.95);
        fin.rotation.y = ang;
        towerG.add(fin);
      }
      const elevWin = new THREE.Mesh(new THREE.BoxGeometry(0.68, 11.2, 0.2), glassMat);
      elevWin.position.set(0, 8.2, -1.92);
      towerG.add(elevWin);

      // 外挑环廊观测平台 + 钢质安全栏杆
      const deckBase = new THREE.Mesh(new THREE.CylinderGeometry(3.85, 2.35, 1.55, 8), hangarRoofMat);
      deckBase.position.set(0, 15.1, 0);
      deckBase.castShadow = true;
      towerG.add(deckBase);

      const catwalkRail = new THREE.Mesh(new THREE.TorusGeometry(3.85, 0.07, 6, 16).rotateX(Math.PI / 2), steelDarkMat);
      catwalkRail.position.set(0, 16.55, 0);
      towerG.add(catwalkRail);

      // 倒锥形反光全景空管玻璃指挥室（上宽下窄防止眩光，带 8 根黑色窗框立柱与室内暖光控制台）
      const cabGlass = new THREE.Mesh(new THREE.CylinderGeometry(3.75, 3.05, 2.75, 8), glassMat);
      cabGlass.position.set(0, 17.15, 0);
      towerG.add(cabGlass);

      const innerCore = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 1.2, 8), warmGlowMat);
      innerCore.position.set(0, 16.6, 0);
      towerG.add(innerCore);

      for (let m = 0; m < 8; m++) {
        const ang = (m / 8) * Math.PI * 2;
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.85, 0.18), steelDarkMat);
        mullion.position.set(Math.sin(ang) * 3.42, 17.15, Math.cos(ang) * 3.42);
        mullion.rotation.y = ang;
        mullion.rotation.x = -0.24;
        towerG.add(mullion);
      }

      // 飞碟形外挑顶盖 + VHF 通讯天线阵 + 弧面旋转雷达 + 红色防撞闪烁信标
      const cabRoof = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 4.15, 0.72, 8), hangarRoofMat);
      cabRoof.position.set(0, 18.85, 0);
      cabRoof.castShadow = true;
      towerG.add(cabRoof);

      // 旋转抛物面一次/二次监控雷达
      const radarGroup = new THREE.Group();
      radarGroup.position.set(0, 20.1, 0);
      const rPed = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.9, 8), whiteMat);
      rPed.position.y = -0.35;
      const rBar = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.85, 10, 1, true, -0.7, 1.4), whiteMat);
      rBar.rotation.z = Math.PI / 2;
      rBar.scale.set(0.55, 1, 1);
      const rFeed = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.22, 0.22), orangeMat);
      rFeed.position.y = 0.55;
      radarGroup.add(rPed, rBar, rFeed);
      towerG.add(radarGroup);
      this.radarDish = radarGroup;

      // 顶部通讯天线与红色障碍灯
      [-1.8, 1.8].forEach((ax) => {
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 2.6, 5), steelDarkMat);
        ant.position.set(ax, 20.4, 0);
        towerG.add(ant);
      });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3b4e }));
      beacon.position.set(0, 21.3, 0);
      towerG.add(beacon);
      this.beaconLamp = beacon;

      this.group.add(towerG);
    }

    initPlanes() {
      const specs = [
        { name: '云城快运 1号', dest: '云城国际港', stripe: 0x2f80ed, gateX: this.centerX - 16, phase: 0.05 },
        { name: '海湾货运 2号', dest: '东海自由城', stripe: 0xe85d3b, gateX: this.centerX + 16, phase: 0.55 }
      ];
      specs.forEach((sp) => {
        const mesh = buildCargoPlaneMesh(sp.stripe);
        this.group.add(mesh.root);
        this.planes.push({
          ...sp,
          ...mesh,
          t: sp.phase,
          statusText: '航线巡航中',
          contrailTimer: 0
        });
      });
    }

    buildCrew() {
      const y = this.yBase + 0.14;
      const cx = this.centerX;
      for (let i = 0; i < 6; i++) {
        const c = buildCrewMesh();
        this.group.add(c.group);
        const side = i < 3 ? -1 : 1;
        const idx = i % 3;
        this.crews.push({
          ...c,
          ax: cx + side * (10 + idx * 4.5), az: -11.5,
          bx: cx + side * (12 + idx * 4.0), bz: -20.5,
          t: i / 6,
          dir: 1,
          speed: 0.24 + (i % 2) * 0.05,
          yBase: y,
          walkPhase: i * 1.2
        });
      }
    }

    spawnContrail(pos) {
      if (this.contrails.length > 75) return;
      const m = new THREE.Mesh(this.contrailGeo, this.contrailMat.clone());
      m.position.copy(pos);
      m.userData = { age: 0, maxAge: 1.6 };
      this.group.add(m);
      this.contrails.push(m);
    }

    update(dt, elapsed) {
      if (dt <= 0) return;

      if (this.radarDish) this.radarDish.rotation.y += dt * 1.8;
      if (this.beaconLamp) this.beaconLamp.visible = Math.sin(elapsed * 5.0) > 0;
      if (this.windsock) this.windsock.rotation.y = Math.sin(elapsed * 2.4) * 0.25;

      const cx = this.centerX;
      const rz = this.runwayZ;
      const az = this.apronZ;
      const yGround = this.yBase + 0.18;

      this.planes.forEach((p) => {
        const prevT = p.t;
        p.t = (p.t + dt / 36.0) % 1.0;

        if (prevT < 0.92 && p.t >= 0.92) {
          this.flightsCompleted++;
          this.airCargoTons += 32;
          const airSt = this.stationMgr.stations.get('S6');
          if (airSt) airSt.inventory.container = Math.min(240, (airSt.inventory.container || 0) + 18);
        }

        let x = cx, y = yGround, z = rz;
        let yaw = 0, pitch = 0, roll = 0;
        let inAir = false;

        if (p.t < 0.22) {
          const u = p.t / 0.22;
          const ease = 1 - Math.pow(1 - u, 1.4);
          x = -290 + (cx - 40 - (-290)) * u;
          y = yGround + (1 - ease) * 76;
          z = rz;
          yaw = 0;
          pitch = -0.10 * (1 - u) + 0.05 * u;
          inAir = y > yGround + 2.5;
          p.statusText = `自${p.dest}进近降落`;
        } else if (p.t < 0.34) {
          const u = (p.t - 0.22) / 0.12;
          const ease = 1 - Math.pow(1 - u, 1.8);
          x = (cx - 40) + 74 * ease;
          y = yGround;
          z = rz;
          yaw = 0;
          p.statusText = '跑道减速滑跑中';
        } else if (p.t < 0.44) {
          const u = (p.t - 0.34) / 0.10;
          if (u < 0.35) {
            const s = u / 0.35;
            x = cx + 34;
            z = rz + (az - rz) * s;
            yaw = -Math.PI / 2;
          } else {
            const s = (u - 0.35) / 0.65;
            x = (cx + 34) + (p.gateX - (cx + 34)) * s;
            z = az;
            yaw = Math.PI;
          }
          p.statusText = '滑行进入货运停机坪';
        } else if (p.t < 0.64) {
          x = p.gateX;
          z = az;
          yaw = Math.PI;
          p.statusText = '机坪装卸航空货运中';
        } else if (p.t < 0.74) {
          const u = (p.t - 0.64) / 0.10;
          if (u < 0.65) {
            const s = u / 0.65;
            x = p.gateX + ((cx - 34) - p.gateX) * s;
            z = az;
            yaw = Math.PI;
          } else {
            const s = (u - 0.65) / 0.35;
            x = cx - 34;
            z = az + (rz - az) * s;
            yaw = Math.PI / 2;
          }
          p.statusText = '滑行至跑道头待命起飞';
        } else if (p.t < 0.84) {
          const u = (p.t - 0.74) / 0.10;
          const ease = u * u;
          x = (cx - 34) + 78 * ease;
          z = rz;
          if (u > 0.72) {
            const lu = (u - 0.72) / 0.28;
            y = yGround + lu * lu * 6.5;
            pitch = 0.24 * lu;
            inAir = true;
          }
          yaw = 0;
          p.statusText = '全速滑跑离地起飞';
        } else {
          const u = (p.t - 0.84) / 0.16;
          x = (cx + 44) + 310 * u;
          y = yGround + 6.5 + Math.pow(u, 1.15) * 86;
          z = rz - u * 35;
          yaw = 0.11;
          pitch = 0.22 * (1 - u * 0.4);
          roll = -0.14 * Math.sin(u * Math.PI);
          inAir = true;
          p.statusText = `飞往${p.dest} (高度 ${Math.round(y * 12)}m)`;
        }

        p.root.position.set(x, y, z);
        p.root.rotation.set(roll, yaw, pitch);
        p.gearGroup.visible = y < yGround + 16;

        if (inAir) {
          p.contrailTimer += dt;
          if (p.contrailTimer > 0.12) {
            p.contrailTimer = 0;
            this.spawnContrail(new THREE.Vector3(x - 6, y + 1.4, z));
          }
        }
      });

      for (let i = 0; i < this.crews.length; i++) {
        const c = this.crews[i];
        c.t += dt * c.speed * c.dir;
        if (c.t >= 1) { c.t = 1; c.dir = -1; }
        else if (c.t <= 0) { c.t = 0; c.dir = 1; }
        const wx = c.ax + (c.bx - c.ax) * c.t;
        const wz = c.az + (c.bz - c.az) * c.t;
        c.group.position.set(wx, c.yBase, wz);
        c.group.rotation.y = Math.atan2((c.bx - c.ax) * c.dir, (c.bz - c.az) * c.dir);
        c.walkPhase += dt * 9.0;
        const sw = Math.sin(c.walkPhase) * 0.5;
        c.legL.rotation.x = sw;
        c.legR.rotation.x = -sw;
        c.box.visible = c.dir > 0;
      }

      for (let i = this.contrails.length - 1; i >= 0; i--) {
        const ct = this.contrails[i];
        ct.userData.age += dt;
        const f = ct.userData.age / ct.userData.maxAge;
        if (f >= 1) {
          this.group.remove(ct);
          ct.material.dispose();
          this.contrails.splice(i, 1);
          continue;
        }
        const sc = 0.8 + f * 2.6;
        ct.scale.set(sc, sc, sc);
        ct.material.opacity = 0.5 * (1 - f);
      }
    }
  }

  window.SteamRail.CargoAirportManager = CargoAirportManager;
})();
