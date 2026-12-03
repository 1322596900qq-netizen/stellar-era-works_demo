// 货运深水港模块：红色集装箱岸桥 + 彩色集装箱堆场 + 满载进港卸货船 + 空船装货远航 + 港口搬运小人
// 全部材质均通过 SteamRail.linColor(hex) 严格对齐 Unity Linear 真值色彩空间
window.SteamRail = window.SteamRail || {};

(function () {
  const CFG = window.SteamRail.CONFIG;
  const lin = (hex) => window.SteamRail.linColor(hex);

  // 集装箱堆场柔彩高辨识色板（参考图风格）
  const BOX_HEX = [
    0xe8743b, // 活力橙
    0x2fa39c, // 港湾青
    0xebb949, // 鹅黄
    0x3b7bc4, // 海军蓝
    0x5ca856, // 集装箱绿
    0xebe6d8, // 象牙白
    0xc94747  // 砖红
  ];

  // 创建 3D 集装箱船（含船壳、水线、尾楼驾驶台、烟囱、24槽位可动态显隐的甲板集装箱）
  function buildCargoShipMesh(isExportShip) {
    const root = new THREE.Group();

    const hullMat = new THREE.MeshStandardMaterial({ color: lin(0x27333f), roughness: 0.72, metalness: 0.15 });
    const waterLineMat = new THREE.MeshStandardMaterial({ color: lin(0xa63a35), roughness: 0.78 });
    const deckMat = new THREE.MeshStandardMaterial({ color: lin(0x5a656e), roughness: 0.85 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: lin(0xf2f0ea), roughness: 0.68 });
    const glassMat = new THREE.MeshStandardMaterial({ color: lin(0x2b4d66), roughness: 0.25, metalness: 0.3 });
    const funnelMat = new THREE.MeshStandardMaterial({ color: lin(isExportShip ? 0x2f8ab5 : 0xd14c38), roughness: 0.65 });

    // 主船体 (沿 X 轴长 34m，沿 Z 轴宽 9.4m)
    const hull = new THREE.Mesh(new THREE.BoxGeometry(28, 3.0, 9.2), hullMat);
    hull.position.set(0, 1.3, 0);
    hull.castShadow = true;
    hull.receiveShadow = true;
    root.add(hull);

    // 红色吃水线
    const wl = new THREE.Mesh(new THREE.BoxGeometry(28.2, 0.75, 9.35), waterLineMat);
    wl.position.set(0, 0.25, 0);
    root.add(wl);

    // 尖船头 (+X 方向为船首)
    const bowShape = new THREE.Shape();
    bowShape.moveTo(0, -4.6);
    bowShape.lineTo(7.2, 0);
    bowShape.lineTo(0, 4.6);
    bowShape.closePath();
    const bowGeo = new THREE.ExtrudeGeometry(bowShape, { depth: 3.0, bevelEnabled: false });
    bowGeo.rotateX(Math.PI / 2);
    const bow = new THREE.Mesh(bowGeo, hullMat);
    bow.position.set(14.0, 2.8, 0);
    bow.castShadow = true;
    root.add(bow);

    // 甲板
    const deck = new THREE.Mesh(new THREE.BoxGeometry(27.2, 0.25, 8.4), deckMat);
    deck.position.set(0, 2.85, 0);
    deck.receiveShadow = true;
    root.add(deck);

    // 船尾白色驾驶楼与烟囱 (-X 侧)
    const bridgeBase = new THREE.Mesh(new THREE.BoxGeometry(5.2, 4.2, 7.6), whiteMat);
    bridgeBase.position.set(-11.2, 4.9, 0);
    bridgeBase.castShadow = true;
    root.add(bridgeBase);

    const bridgeTop = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.1, 8.6), whiteMat);
    bridgeTop.position.set(-10.8, 7.8, 0);
    bridgeTop.castShadow = true;
    root.add(bridgeTop);

    const bridgeWin = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.75, 7.4), glassMat);
    bridgeWin.position.set(-10.7, 8.0, 0);
    root.add(bridgeWin);

    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 2.6, 10), funnelMat);
    funnel.position.set(-12.4, 7.8, 0);
    funnel.castShadow = true;
    root.add(funnel);

    // 船尾白色尾流波纹板
    const wake = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 5.2),
      new THREE.MeshBasicMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0.42, side: THREE.DoubleSide })
    );
    wake.rotation.x = -Math.PI / 2;
    wake.position.set(-19.5, 0.16, 0);
    root.add(wake);

    // 甲板 24 个集装箱槽位 (4列 × 3排 × 2层)
    const slots = [];
    const boxGeo = new THREE.BoxGeometry(4.1, 1.85, 2.15);
    let idx = 0;
    for (let tier = 0; tier < 2; tier++) {
      for (let col = 0; col < 4; col++) {
        for (let row = 0; row < 3; row++) {
          const cHex = BOX_HEX[(idx * 3 + (isExportShip ? 2 : 0)) % BOX_HEX.length];
          const bMat = new THREE.MeshStandardMaterial({ color: lin(cHex), roughness: 0.76 });
          const box = new THREE.Mesh(boxGeo, bMat);
          const bx = -5.6 + col * 4.45;
          const by = 3.92 + tier * 1.92;
          const bz = -2.4 + row * 2.4;
          box.position.set(bx, by, bz);
          box.castShadow = true;
          box.receiveShadow = true;
          root.add(box);
          slots.push({ mesh: box, colorHex: cHex });
          idx++;
        }
      }
    }

    return { root, wake, slots };
  }

  // 创建标志性红色集装箱岸桥（龙门吊）
  function buildRedGantryCrane(xPos, zRail) {
    const group = new THREE.Group();
    group.position.set(xPos, CFG.STATIONS[0] ? 2.4 : 2.4, zRail);

    const redMat = new THREE.MeshStandardMaterial({ color: lin(0xd13f31), roughness: 0.62, metalness: 0.18 });
    const darkMat = new THREE.MeshStandardMaterial({ color: lin(0x2f3740), roughness: 0.7 });
    const cabMat = new THREE.MeshStandardMaterial({ color: lin(0xf5f2e8), roughness: 0.65 });
    const spreadMat = new THREE.MeshStandardMaterial({ color: lin(0xf0b83a), roughness: 0.6 });

    // 四根门腿 (沿 X 间距 5.6m，沿 Z 间距 5.0m)
    const legGeo = new THREE.BoxGeometry(0.65, 13.5, 0.65);
    [[-2.8, -2.5], [2.8, -2.5], [-2.8, 2.5], [2.8, 2.5]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, redMat);
      leg.position.set(lx, 6.75, lz);
      leg.castShadow = true;
      group.add(leg);
    });

    // 底部轨道行走梁
    [-2.5, 2.5].forEach((lz) => {
      const sill = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.75, 0.85), redMat);
      sill.position.set(0, 0.55, lz);
      group.add(sill);
    });

    // 中部与顶部横梁框架
    [7.2, 13.2].forEach((ly) => {
      [-2.5, 2.5].forEach((lz) => {
        const bx = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.65, 0.55), redMat);
        bx.position.set(0, ly, lz);
        group.add(bx);
      });
      [-2.8, 2.8].forEach((lx) => {
        const bz = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.65, 5.8), redMat);
        bz.position.set(lx, ly, 0);
        group.add(bz);
      });
    });

    // 塔顶 A 字人字架 + 悬臂大梁（向南 +Z 伸出覆盖货轮，向北 -Z 伸出覆盖集装箱堆场）
    const topTower = new THREE.Mesh(new THREE.BoxGeometry(5.8, 4.4, 0.55), redMat);
    topTower.position.set(0, 15.6, 2.0);
    group.add(topTower);

    // 双主悬臂梁 (从 z = -14 延伸到 z = +18)
    [-1.4, 1.4].forEach((lx) => {
      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.9, 32.0), redMat);
      boom.position.set(lx, 12.6, 2.2);
      boom.castShadow = true;
      group.add(boom);

      // 斜拉钢索
      const stayF = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 16.5, 6), redMat);
      stayF.position.set(lx, 15.2, 9.6);
      stayF.rotation.x = Math.PI * 0.39;
      group.add(stayF);

      const stayB = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 15.5, 6), redMat);
      stayB.position.set(lx, 15.2, -5.0);
      stayB.rotation.x = -Math.PI * 0.39;
      group.add(stayB);
    });

    // 可沿悬臂移动的小车 + 吊具 + 吊运中的集装箱
    const trolley = new THREE.Group();
    trolley.position.set(0, 11.9, 0);
    group.add(trolley);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.1, 2.2), cabMat);
    trolley.add(cab);

    const cableL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 5), darkMat);
    cableL.position.set(-1.3, -0.5, 0);
    const cableR = cableL.clone();
    cableR.position.set(1.3, -0.5, 0);
    trolley.add(cableL, cableR);

    const spreader = new THREE.Group();
    spreader.position.set(0, -4.0, 0);
    trolley.add(spreader);

    const spFrame = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.36, 2.2), spreadMat);
    spreader.add(spFrame);

    const heldBoxMat = new THREE.MeshStandardMaterial({ color: lin(BOX_HEX[0]), roughness: 0.76 });
    const heldBox = new THREE.Mesh(new THREE.BoxGeometry(4.1, 1.85, 2.15), heldBoxMat);
    heldBox.position.set(0, -1.1, 0);
    heldBox.visible = false;
    spreader.add(heldBox);

    return { group, trolley, cableL, cableR, spreader, heldBox, heldBoxMat };
  }

  // 创建 Q 版 3D 港口小人（带安全帽、反光背心、摆动双腿双臂、可手捧货箱）
  function buildPortWorkerMesh(vestHex, helmetHex) {
    const g = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: lin(0xf1c7a5), roughness: 0.8 });
    const vestMat = new THREE.MeshStandardMaterial({ color: lin(vestHex), roughness: 0.75 });
    const pantMat = new THREE.MeshStandardMaterial({ color: lin(0x2f3c4d), roughness: 0.85 });
    const helmMat = new THREE.MeshStandardMaterial({ color: lin(helmetHex), roughness: 0.5 });

    // 双腿
    const legGeo = new THREE.BoxGeometry(0.24, 0.68, 0.24);
    legGeo.translate(0, -0.34, 0);
    const legL = new THREE.Mesh(legGeo, pantMat);
    legL.position.set(-0.16, 0.68, 0);
    const legR = new THREE.Mesh(legGeo, pantMat);
    legR.position.set(0.16, 0.68, 0);
    g.add(legL, legR);

    // 躯干
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.76, 0.38), vestMat);
    torso.position.set(0, 1.06, 0);
    torso.castShadow = true;
    g.add(torso);

    // 头部 + 安全帽
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), skinMat);
    head.position.set(0, 1.66, 0);
    g.add(head);

    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.29, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), helmMat);
    helmet.position.set(0, 1.72, 0);
    g.add(helmet);

    // 双臂
    const armGeo = new THREE.BoxGeometry(0.18, 0.62, 0.18);
    armGeo.translate(0, -0.26, 0);
    const armL = new THREE.Mesh(armGeo, vestMat);
    armL.position.set(-0.41, 1.36, 0);
    const armR = new THREE.Mesh(armGeo, vestMat);
    armR.position.set(0.41, 1.36, 0);
    g.add(armL, armR);

    // 手中搬运的小货箱
    const boxMat = new THREE.MeshStandardMaterial({ color: lin(0xe8743b), roughness: 0.78 });
    const carryBox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.52), boxMat);
    carryBox.position.set(0, 1.12, 0.48);
    carryBox.visible = false;
    g.add(carryBox);

    // 略微放大到 1.45x 让鸟瞰视角下小人走动清晰可爱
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

      // 港口核心库存与统计
      this.importYardStock = 18;   // 卸货堆场当前集装箱数
      this.exportYardStock = 22;   // 装货堆场当前集装箱数（供装入空货轮发往远方）
      this.maxYardVisual = 48;
      this.totalUnloadedFromShips = 0;
      this.totalLoadedToShips = 0;
      this.shipsArrived = 1;
      this.shipsDispatched = 0;

      this.importYardMeshes = [];
      this.exportYardMeshes = [];
      this.cranes = [];
      this.workers = [];

      // 两艘货轮状态机：
      // inboundShip: 满载进港 -> 岸桥卸货 -> 空船离港 -> 刷新下一艘满载货轮
      // outboundShip: 空船进港 -> 岸桥装货 -> 满载远航 -> 刷新下一艘空货轮
      this.inboundShip = null;
      this.outboundShip = null;

      this.buildQuayAndYards();
      this.buildCranes();
      this.initShips();
      this.buildWorkers();
      this.syncYardVisuals();
    }

    buildQuayAndYards() {
      const yTop = this.terrain.stationPadHeight; // 2.4m

      // 1. 巨型混凝土港口码头坪 (x: -74..+74, z: 160..197)
      const quayMat = new THREE.MeshStandardMaterial({ color: lin(0xc8c7c0), roughness: 0.88 });
      const wallMat = new THREE.MeshStandardMaterial({ color: lin(0x8e8d86), roughness: 0.92 });
      const stripeMat = new THREE.MeshStandardMaterial({ color: lin(0xebb949), roughness: 0.8 });
      const railMat = new THREE.MeshStandardMaterial({ color: lin(0x4b5560), roughness: 0.45, metalness: 0.5 });

      const apron = new THREE.Mesh(new THREE.BoxGeometry(148, 0.5, 38), quayMat);
      apron.position.set(0, yTop - 0.12, 178);
      apron.receiveShadow = true;
      this.group.add(apron);

      // 码头深水护岸墙（直插水底，复现参考图清晰海岸线）
      const seawall = new THREE.Mesh(new THREE.BoxGeometry(148.4, 5.2, 1.8), wallMat);
      seawall.position.set(0, yTop - 2.6, 196.6);
      this.group.add(seawall);

      // 岸边黄色安全警示线 + 系缆桩
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(146, 0.06, 0.6), stripeMat);
      stripe.position.set(0, yTop + 0.16, 196.0);
      this.group.add(stripe);

      const bollardGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.7, 8);
      const bollardMat = new THREE.MeshStandardMaterial({ color: lin(0x2b323a), roughness: 0.6 });
      for (let bx = -66; bx <= 66; bx += 12) {
        const bol = new THREE.Mesh(bollardGeo, bollardMat);
        bol.position.set(bx, yTop + 0.45, 196.1);
        this.group.add(bol);
      }

      // 岸桥行走钢轨 (z = 190.5 & 195.5)
      [190.5, 195.5].forEach((rz) => {
        const cr = new THREE.Mesh(new THREE.BoxGeometry(136, 0.14, 0.28), railMat);
        cr.position.set(0, yTop + 0.18, rz);
        this.group.add(cr);
      });

      // 2. 进口堆场 (西侧 x: -58..-10) 与 出口堆场 (东侧 x: +10..+58) 彩色集装箱阵列
      const boxGeo = new THREE.BoxGeometry(4.1, 1.85, 2.15);
      const buildYardGrid = (startX, outList, seedOffset) => {
        let idx = 0;
        for (let tier = 0; tier < 3; tier++) {
          for (let row = 0; row < 4; row++) {
            for (let col = 0; col < 4; col++) {
              // 仅取前 48 个槽位
              const hex = BOX_HEX[(idx * 5 + seedOffset) % BOX_HEX.length];
              const m = new THREE.Mesh(
                boxGeo,
                new THREE.MeshStandardMaterial({ color: lin(hex), roughness: 0.78 })
              );
              const px = startX + col * 11.2 + (row % 2) * 4.5;
              const py = yTop + 1.05 + tier * 1.9;
              const pz = 177.2 + row * 3.1;
              m.position.set(px, py, pz);
              m.castShadow = true;
              m.receiveShadow = true;
              this.group.add(m);
              outList.push(m);
              idx++;
            }
          }
        }
      };

      buildYardGrid(-56, this.importYardMeshes, 1);
      buildYardGrid(12, this.exportYardMeshes, 4);
    }

    buildCranes() {
      // 西侧 2 台卸货岸桥 (mode: 'unload')，东侧 2 台装货岸桥 (mode: 'load')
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
        state: 'arriving', // arriving -> unloading -> departing
        x: -145,
        z: 207,
        berthX: -35,
        berthZ: 206.5,
        cargoCount: 24,
        maxCargo: 24,
        statusText: '满载进港中'
      };
      this.updateShipCargoVisual(this.inboundShip);

      const outMesh = buildCargoShipMesh(true);
      this.group.add(outMesh.root);
      this.outboundShip = {
        ...outMesh,
        state: 'arriving', // arriving -> loading -> departing
        x: 155,
        z: 207,
        berthX: 35,
        berthZ: 206.5,
        cargoCount: 0,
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
      // 6 名进口搬运小人（西堆场 -> 港口火车站台）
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
      // 6 名出口搬运小人（港口火车站台 -> 东出口堆场，供装入空货轮）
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
      // 4 名码头巡检指挥小人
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

    // 火车到港口卸货（补充出口堆场集装箱，加速装满空货轮）
    onTrainDeliveredToPort(tons) {
      const boxes = Math.max(2, Math.round(tons / 6));
      this.exportYardStock = Math.min(this.maxYardVisual, this.exportYardStock + boxes);
      this.syncYardVisuals();
    }

    // 火车从港口装货（提走进口堆场集装箱运往内陆车站）
    onTrainPickedUpFromPort(tons) {
      const boxes = Math.max(1, Math.round(tons / 8));
      this.importYardStock = Math.max(2, this.importYardStock - boxes);
      this.syncYardVisuals();
    }

    // 手动快捷调度：立即让一艘满载船/空船加速靠泊演示
    forceDispatchWave() {
      if (this.inboundShip.state === 'departing') {
        this.inboundShip.x = -120;
        this.inboundShip.z = 206.5;
        this.inboundShip.cargoCount = this.inboundShip.maxCargo;
        this.inboundShip.state = 'arriving';
        this.updateShipCargoVisual(this.inboundShip);
      }
      if (this.outboundShip.state === 'departing') {
        this.outboundShip.x = 120;
        this.outboundShip.z = 206.5;
        this.outboundShip.cargoCount = 0;
        this.outboundShip.state = 'arriving';
        this.updateShipCargoVisual(this.outboundShip);
      }
      this.exportYardStock = Math.min(this.maxYardVisual, this.exportYardStock + 10);
      this.syncYardVisuals();
    }

    update(dt, elapsed) {
      if (dt <= 0) return;

      // 1. 更新满载进港卸货轮 (Inbound)
      this.updateInboundShip(dt, elapsed);

      // 2. 更新空船进港装货远航轮 (Outbound)
      this.updateOutboundShip(dt, elapsed);

      // 3. 更新 4 台红色集装箱岸桥装卸动作
      this.updateCranes(dt);

      // 4. 更新 16 名港口搬运小人动画
      this.updateWorkers(dt);
    }

    updateInboundShip(dt, elapsed) {
      const s = this.inboundShip;
      const bob = Math.sin(elapsed * 1.8) * 0.08;
      if (s.state === 'arriving') {
        s.x += dt * 18.0;
        s.z = s.berthZ + Math.max(0, (s.berthX - s.x) * 0.06);
        s.root.rotation.y = 0; // 朝 +X 进港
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
        s.root.rotation.y = Math.PI + 0.18; // 掉头驶向远海
        s.statusText = '已卸空 · 离港返航';
        if (s.x < -275) {
          // 刷新下一艘满载货轮从远方驶来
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
      if (s.state === 'arriving') {
        s.x -= dt * 18.0;
        s.z = s.berthZ + Math.max(0, (s.x - s.berthX) * 0.06);
        s.root.rotation.y = Math.PI; // 朝 -X 靠泊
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
        s.root.rotation.y = -0.2; // 满载驶向远方大海！
        s.statusText = '满载集装箱 · 发往远方';
        if (s.x > 295) {
          // 刷新一艘新的空货轮驶入港口等待装货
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
      const zShip = 13.0;  // 相对岸桥中心 z=193，船在 z=206 -> +13m
      const zYard = -11.0; // 相对岸桥中心 z=193，堆场在 z=182 -> -11m

      this.cranes.forEach((cr) => {
        const isUnload = cr.mode === 'unload';
        const active = isUnload
          ? (this.inboundShip.state === 'unloading' && this.inboundShip.cargoCount > 0)
          : (this.outboundShip.state === 'loading' && this.outboundShip.cargoCount < this.outboundShip.maxCargo && this.exportYardStock > 0);

        if (!active) {
          // 待机归位
          cr.trolley.position.z += (0 - cr.trolley.position.z) * Math.min(1, dt * 3);
          cr.spreader.position.y += (-3.0 - cr.spreader.position.y) * Math.min(1, dt * 3);
          cr.heldBox.visible = false;
          this.syncCraneCables(cr);
          return;
        }

        const prevCycle = cr.cycle;
        cr.cycle = (cr.cycle + dt * 0.36) % 1.0;

        // 4 阶段循环：[0..0.25] 下降抓箱 -> [0.25..0.55] 提升横移 -> [0.55..0.75] 下降放箱 -> [0.75..1.0] 提升返回
        const srcZ = isUnload ? zShip : zYard;
        const dstZ = isUnload ? zYard : zShip;

        // 在周期过 0.22 抓起箱子，过 0.72 放下箱子并结算库存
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
            // 同步补充港口站仓库库存供蒸汽火车装运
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
          // 搬运工抵达出口堆场时顺手补充 0.35 箱，形成生动的人力+铁路双循环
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

        // 行走摆腿与摆臂动画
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
