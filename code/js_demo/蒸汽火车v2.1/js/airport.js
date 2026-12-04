// 货运机场与往返货运飞机模块：主跑道 + 滑行道 + 停机坪 + 旋转雷达空管塔台 + 航空货运站 + 机坪小人 + 起降往返货机
// 全部材质均通过 SteamRail.linColor(hex) 严格对齐 Unity Linear 真值色彩空间
window.SteamRail = window.SteamRail || {};

(function () {
  const lin = (hex) => window.SteamRail.linColor(hex);

  const AIR_BOX_HEX = [0x3b82f6, 0xf59e0b, 0x10b981, 0xef4444, 0xeae5d8];

  // 构建 3D 货运飞机模型（机头朝 +X 方向，方便沿跑道起降滑行）
  function buildCargoPlaneMesh(stripeHex) {
    const root = new THREE.Group();

    const whiteMat = new THREE.MeshStandardMaterial({ color: lin(0xf4f5f7), roughness: 0.45, metalness: 0.12 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: lin(stripeHex), roughness: 0.5, metalness: 0.1 });
    const wingMat = new THREE.MeshStandardMaterial({ color: lin(0xdce2e8), roughness: 0.52, metalness: 0.18 });
    const darkMat = new THREE.MeshStandardMaterial({ color: lin(0x2d353e), roughness: 0.65, metalness: 0.3 });
    const glassMat = new THREE.MeshStandardMaterial({ color: lin(0x1f3d56), roughness: 0.2, metalness: 0.35 });

    // 主机身圆筒 (沿 X 轴长 13.5m)
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 11.5, 14), whiteMat);
    body.rotation.z = Math.PI / 2;
    body.position.set(0, 2.2, 0);
    body.castShadow = true;
    root.add(body);

    // 机身航司彩色腰线
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.38, 2.34), stripeMat);
    stripe.position.set(0, 2.15, 0);
    root.add(stripe);

    // 圆锥流线机头 (+X)
    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.15, 3.2, 14), whiteMat);
    nose.rotation.z = -Math.PI / 2;
    nose.position.set(7.35, 2.2, 0);
    nose.castShadow = true;
    root.add(nose);

    // 驾驶舱风挡
    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.62, 1.45), glassMat);
    cockpit.position.set(6.0, 2.75, 0);
    root.add(cockpit);

    // 机尾锥 (-X)
    const tailCone = new THREE.Mesh(new THREE.ConeGeometry(1.15, 3.8, 14), whiteMat);
    tailCone.rotation.z = Math.PI / 2;
    tailCone.position.set(-7.65, 2.35, 0);
    root.add(tailCone);

    // 垂直尾翼（带航司涂装）
    const vTail = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.4, 0.28), stripeMat);
    vTail.position.set(-7.4, 4.3, 0);
    vTail.rotation.z = 0.22;
    vTail.castShadow = true;
    root.add(vTail);

    // 水平尾翼
    const hTail = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 6.2), wingMat);
    hTail.position.set(-7.6, 2.9, 0);
    root.add(hTail);

    // 后掠主翼（翼展 17m）
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.28, 8.8), wingMat);
    wingL.position.set(0.2, 1.9, -4.6);
    wingL.rotation.y = 0.24;
    wingL.castShadow = true;
    root.add(wingL);

    const wingR = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.28, 8.8), wingMat);
    wingR.position.set(0.2, 1.9, 4.6);
    wingR.rotation.y = -0.24;
    wingR.castShadow = true;
    root.add(wingR);

    // 翼下双涡扇发动机
    [-3.6, 3.6].forEach((ez) => {
      const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.52, 2.3, 12), darkMat);
      eng.rotation.z = Math.PI / 2;
      eng.position.set(1.2, 1.35, ez);
      eng.castShadow = true;
      root.add(eng);

      const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.55, 12), stripeMat);
      cowl.rotation.z = Math.PI / 2;
      cowl.position.set(2.15, 1.35, ez);
      root.add(cowl);
    });

    // 起落架（前轮 + 双主轮）
    const gearGroup = new THREE.Group();
    const strutGeo = new THREE.CylinderGeometry(0.1, 0.1, 1.2, 6);
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 10);
    wheelGeo.rotateX(Math.PI / 2);
    [[5.2, 0], [-0.4, -1.6], [-0.4, 1.6]].forEach(([gx, gz]) => {
      const strut = new THREE.Mesh(strutGeo, darkMat);
      strut.position.set(gx, 0.9, gz);
      const wheel = new THREE.Mesh(wheelGeo, darkMat);
      wheel.position.set(gx, 0.32, gz);
      gearGroup.add(strut, wheel);
    });
    root.add(gearGroup);

    // 翼尖红绿航行灯
    const navL = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff3850 }));
    navL.position.set(-0.9, 2.0, -8.8);
    const navR = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), new THREE.MeshBasicMaterial({ color: 0x2ee67a }));
    navR.position.set(-0.9, 2.0, 8.8);
    root.add(navL, navR);

    return { root, gearGroup, navL, navR };
  }

  // 创建机坪搬运小人（带高可见荧光黄背心与耳罩安全帽）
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

      // 机场几何锚点（位于中央东侧开阔平原，紧邻 ⑥ 空港货运站）
      this.centerX = 34;
      this.runwayZ = -40;
      this.apronZ = -23;
      this.yBase = this.terrain.stationPadHeight; // 2.4m

      this.flightsCompleted = 0;
      this.airCargoTons = 0;
      this.radarDish = null;
      this.beaconLamp = null;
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

      const asphaltMat = new THREE.MeshStandardMaterial({ color: lin(0x3f464f), roughness: 0.9 });
      const concreteMat = new THREE.MeshStandardMaterial({ color: lin(0xc9c8c0), roughness: 0.88 });
      const whiteMat = new THREE.MeshStandardMaterial({ color: lin(0xf3f4f6), roughness: 0.75 });
      const yellowMat = new THREE.MeshStandardMaterial({ color: lin(0xf2be3c), roughness: 0.75 });
      const hangarWallMat = new THREE.MeshStandardMaterial({ color: lin(0xe7e4da), roughness: 0.84 });
      const hangarRoofMat = new THREE.MeshStandardMaterial({ color: lin(0x4b6884), roughness: 0.7 });
      const glassMat = new THREE.MeshStandardMaterial({ color: lin(0x4cb8d8), roughness: 0.25, metalness: 0.25 });

      // 1. 机场混凝土总坪 + 主跑道 (102m × 13m)
      const apronPad = new THREE.Mesh(new THREE.BoxGeometry(108, 0.34, 34), concreteMat);
      apronPad.position.set(cx, y - 0.08, -31);
      apronPad.receiveShadow = true;
      this.group.add(apronPad);

      const runway = new THREE.Mesh(new THREE.BoxGeometry(104, 0.22, 13.5), asphaltMat);
      runway.position.set(cx, y + 0.04, rz);
      runway.receiveShadow = true;
      this.group.add(runway);

      // 跑道两端斑马线 (Threshold piano keys) & 中轴虚线
      [-46, 46].forEach((dx) => {
        for (let k = -4.5; k <= 4.5; k += 1.8) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.05, 0.75), whiteMat);
          bar.position.set(cx + dx, y + 0.17, rz + k);
          this.group.add(bar);
        }
      });
      for (let dx = -36; dx <= 36; dx += 8) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.05, 0.45), whiteMat);
        dash.position.set(cx + dx, y + 0.17, rz);
        this.group.add(dash);
      }

      // 跑道两侧发光导航边灯（进近蓝灯 + 边沿暖灯）
      const edgeLightMat = new THREE.MeshBasicMaterial({ color: 0xffe484 });
      const endLightMat = new THREE.MeshBasicMaterial({ color: 0x38e8ff });
      const lGeo = new THREE.SphereGeometry(0.24, 6, 6);
      for (let dx = -48; dx <= 48; dx += 12) {
        [-7.2, 7.2].forEach((dz) => {
          const lamp = new THREE.Mesh(lGeo, Math.abs(dx) >= 48 ? endLightMat : edgeLightMat);
          lamp.position.set(cx + dx, y + 0.35, rz + dz);
          this.group.add(lamp);
        });
      }

      // 2. 平行滑行道与 2 个货运停机坪 (Gate A: cx-18, Gate B: cx+18)
      const taxi = new THREE.Mesh(new THREE.BoxGeometry(82, 0.18, 5.2), asphaltMat);
      taxi.position.set(cx, y + 0.03, az);
      this.group.add(taxi);

      [-34, 34].forEach((dx) => {
        const conn = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.18, 16), asphaltMat);
        conn.position.set(cx + dx, y + 0.03, (rz + az) * 0.5);
        this.group.add(conn);
      });

      // 停机位黄色引导框线
      [-16, 16].forEach((dx) => {
        const mark = new THREE.Mesh(new THREE.BoxGeometry(16, 0.05, 0.45), yellowMat);
        mark.position.set(cx + dx, y + 0.15, az);
        this.group.add(mark);
        const stop = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 6.5), yellowMat);
        stop.position.set(cx + dx + 6, y + 0.15, az);
        this.group.add(stop);
      });

      // 3. 航空货运站机库 (位于停机坪南侧，紧贴 ⑥ 空港货运火车站)
      const hangar = new THREE.Mesh(new THREE.BoxGeometry(24, 6.4, 9.2), hangarWallMat);
      hangar.position.set(cx - 2, y + 3.2, -14.8);
      hangar.castShadow = true;
      hangar.receiveShadow = true;
      this.group.add(hangar);

      // 拱形机库顶棚
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 24.6, 12, 1, false, 0, Math.PI), hangarRoofMat);
      roof.rotation.z = Math.PI / 2;
      roof.rotation.x = -Math.PI / 2;
      roof.position.set(cx - 2, y + 6.4, -14.8);
      roof.castShadow = true;
      this.group.add(roof);

      // 空运集装箱 ULD 堆垛
      const uldGeo = new THREE.BoxGeometry(2.6, 1.7, 2.0);
      for (let i = 0; i < 8; i++) {
        const m = new THREE.Mesh(
          uldGeo,
          new THREE.MeshStandardMaterial({ color: lin(AIR_BOX_HEX[i % AIR_BOX_HEX.length]), roughness: 0.75 })
        );
        m.position.set(cx - 26 + (i % 4) * 3.4, y + 0.95 + Math.floor(i / 4) * 1.75, -16.2);
        m.castShadow = true;
        this.group.add(m);
      }

      // 4. 标志性空管塔台（带旋转雷达 + 顶部红色防撞信标灯）
      const tx = cx + 24;
      const tz = -15.5;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.1, 14.0, 8), hangarWallMat);
      shaft.position.set(tx, y + 7.0, tz);
      shaft.castShadow = true;
      this.group.add(shaft);

      const cabBase = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.2, 1.4, 8), hangarRoofMat);
      cabBase.position.set(tx, y + 14.3, tz);
      this.group.add(cabBase);

      const cabGlass = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.0, 2.6, 8), glassMat);
      cabGlass.position.set(tx, y + 16.2, tz);
      this.group.add(cabGlass);

      const cabRoof = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 0.55, 8), hangarRoofMat);
      cabRoof.position.set(tx, y + 17.7, tz);
      this.group.add(cabRoof);

      // 旋转雷达架
      const radarGroup = new THREE.Group();
      radarGroup.position.set(tx, y + 18.8, tz);
      const rBar = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.75, 0.35), whiteMat);
      radarGroup.add(rBar);
      this.group.add(radarGroup);
      this.radarDish = radarGroup;

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3b4e }));
      beacon.position.set(tx, y + 19.6, tz);
      this.group.add(beacon);
      this.beaconLamp = beacon;
    }

    initPlanes() {
      // 两架往返其他城市的货运飞机（错开半个周期，保证任何时刻一架在停机坪装卸、另一架正在空中起降往返！）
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
          t: sp.phase, // 周期 [0..1) 约 38 秒完成一次「远方进近降落 -> 滑行入位 -> 装卸货 -> 跑道加速起飞 -> 飞往远方城市」
          statusText: '航线巡航中',
          contrailTimer: 0
        });
      });
    }

    buildCrew() {
      const y = this.yBase + 0.14;
      const cx = this.centerX;
      // 6 名机坪搬运小人往返于 ⑥ 空港火车站台 (z=-10) 与 停机坪货机 (z=-21) 之间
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

      // 1. 塔台雷达持续旋转 + 防撞灯闪烁
      if (this.radarDish) this.radarDish.rotation.y += dt * 1.8;
      if (this.beaconLamp) this.beaconLamp.visible = Math.sin(elapsed * 5.0) > 0;

      // 2. 更新两架往返货运飞机的完整起降滑行周期
      const cx = this.centerX;
      const rz = this.runwayZ;
      const az = this.apronZ;
      const yGround = this.yBase + 0.18;

      this.planes.forEach((p) => {
        const prevT = p.t;
        p.t = (p.t + dt / 36.0) % 1.0;

        // 完成一次满载起飞飞往外城后累加统计并向 ⑥ 空港站同步货运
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
          // 阶段 1：从远方城市飞来并沿下滑道降落跑道西端 (x: -290 -> cx-40, y: 76 -> yGround)
          const u = p.t / 0.22;
          const ease = 1 - Math.pow(1 - u, 1.4);
          x = -290 + (cx - 40 - (-290)) * u;
          y = yGround + (1 - ease) * 76;
          z = rz;
          yaw = 0;
          pitch = -0.10 * (1 - u) + 0.05 * u; // 落地前轻微抬头拉平
          inAir = y > yGround + 2.5;
          p.statusText = `自${p.dest}进近降落`;
        } else if (p.t < 0.34) {
          // 阶段 2：跑道减速滑跑 (cx-40 -> cx+34)
          const u = (p.t - 0.22) / 0.12;
          const ease = 1 - Math.pow(1 - u, 1.8);
          x = (cx - 40) + 74 * ease;
          y = yGround;
          z = rz;
          yaw = 0;
          p.statusText = '跑道减速滑跑中';
        } else if (p.t < 0.44) {
          // 阶段 3：右转经联络滑行道驶入停机坪 (cx+34, rz) -> (gateX, az)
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
          // 阶段 4：停靠货运停机坪，机坪小人与空铁联运装卸货
          x = p.gateX;
          z = az;
          yaw = Math.PI;
          p.statusText = '机坪装卸航空货运中';
        } else if (p.t < 0.74) {
          // 阶段 5：滑行至跑道西端起飞点 (gateX, az) -> (cx-34, rz)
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
          // 阶段 6：全油门跑道加速滑跑并抬轮离地 (cx-34 -> cx+44)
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
          // 阶段 7：爬升起飞，满载飞往远方城市 (cx+44 -> +350, y: 6.5 -> 92)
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

        // 空中巡航/爬升时释放白色航迹凝结尾流
        if (inAir) {
          p.contrailTimer += dt;
          if (p.contrailTimer > 0.12) {
            p.contrailTimer = 0;
            this.spawnContrail(new THREE.Vector3(x - 6, y + 1.4, z));
          }
        }
      });

      // 3. 更新机坪小人搬运动画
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

      // 4. 更新尾流粒子淡出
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
