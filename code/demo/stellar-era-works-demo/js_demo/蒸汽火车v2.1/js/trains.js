// 3D 蒸汽机车 + 铰接货运车厢 + 蒸汽烟雾 + 单向光轨自动寻路 + 多车道分道进站 + 仓库装卸货
window.SteamRail = window.SteamRail || {};

(function () {
  const CFG = window.SteamRail.CONFIG;
  const PAL = CFG.PALETTE;

  // 构建 Stylized 3D 蒸汽机车（车头 + 烟囱 + 驾驶室 + 煤水车）
  function buildLocomotiveMesh(accentColor) {
    const g = new THREE.Group();
    const matBody = new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(PAL.locoBody), roughness: 0.65, metalness: 0.25 });
    const matRed = new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(accentColor || PAL.locoRed), roughness: 0.6 });
    const matBrass = new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(PAL.locoTrim), roughness: 0.35, metalness: 0.65 });
    const matWin = new THREE.MeshBasicMaterial({ color: 0xffe49e });

    // 底盘
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.55, 6.4), matRed);
    chassis.position.set(0, 0.65, 0);
    chassis.castShadow = true;
    g.add(chassis);

    // 蒸汽锅炉圆筒
    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 4.1, 14), matBody);
    boiler.rotation.x = Math.PI / 2;
    boiler.position.set(0, 1.65, 0.85);
    boiler.castShadow = true;
    g.add(boiler);

    // 黄铜箍环
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.25, 14), matBrass);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 1.65, 1.9);
    g.add(ring);

    // 烟囱
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 1.35, 10), matBody);
    stack.position.set(0, 2.75, 2.15);
    stack.castShadow = true;
    g.add(stack);

    // 驾驶室
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.2, 2.1), matRed);
    cab.position.set(0, 1.95, -1.9);
    cab.castShadow = true;
    g.add(cab);

    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.22, 2.5), matBody);
    cabRoof.position.set(0, 3.12, -1.9);
    g.add(cabRoof);

    // 暖光车窗
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.72, 0.95), matWin);
    win.position.set(0, 2.25, -1.85);
    g.add(win);

    // 车头灯
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfff4c2 }));
    lamp.position.set(0, 1.9, 2.95);
    g.add(lamp);

    // 排障器（牛栏）
    const cow = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.1, 4), matRed);
    cow.rotation.x = Math.PI / 2;
    cow.rotation.y = Math.PI / 4;
    cow.position.set(0, 0.55, 3.45);
    g.add(cow);

    // 两侧车轮
    const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.2, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    [-2.0, -0.5, 1.0, 2.2].forEach((wz) => {
      [-1.02, 1.02].forEach((wx) => {
        const w = new THREE.Mesh(wheelGeo, matBrass);
        w.position.set(wx, 0.48, wz);
        g.add(w);
      });
    });

    return g;
  }

  // 构建货运车厢（带可切换显示货物块）
  function buildWagonMesh() {
    const g = new THREE.Group();
    const matWood = new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(PAL.wagonWood), roughness: 0.85 });
    const matDark = new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(0x3b4046), roughness: 0.7 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.42, 4.9), matDark);
    base.position.y = 0.55;
    base.castShadow = true;
    g.add(base);

    const wallL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.1, 4.8), matWood);
    wallL.position.set(-0.92, 1.2, 0);
    const wallR = wallL.clone();
    wallR.position.x = 0.92;
    const wallF = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.1, 0.18), matWood);
    wallF.position.set(0, 1.2, 2.32);
    const wallB = wallF.clone();
    wallB.position.z = -2.32;
    g.add(wallL, wallR, wallF, wallB);

    // 货物实体（装满时可见）
    const cargoMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.62, 0.92, 4.3),
      new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(PAL.cargoCoal), roughness: 0.85 })
    );
    cargoMesh.position.set(0, 1.28, 0);
    cargoMesh.visible = false;
    g.add(cargoMesh);
    g.userData.cargoMesh = cargoMesh;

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

      this.state = 'running'; // 'running' | 'loading' | 'waiting' | 'no_path'
      this.loadTimer = 0;
      this.cargoType = null;
      this.cargoAmount = 0;
      this.statusText = '发车中';

      this.pathEdges = [];
      this.edgeIndex = 0;
      this.distOnEdge = 0;
      this.reservedEdgeId = null;

      // 历史轨迹队列（让3节货车厢严格沿轨道弧长平滑跟随）
      this.trail = [];

      // 3D 模型
      this.locoMesh = buildLocomotiveMesh(accentColor);
      this.wagons = [buildWagonMesh(), buildWagonMesh(), buildWagonMesh()];
      this.mgr.group.add(this.locoMesh);
      this.wagons.forEach((w) => this.mgr.group.add(w));

      this.smokeTimer = 0;
      this.currentPos = new THREE.Vector3();
      this.currentTan = new THREE.Vector3(0, 0, 1);
    }

    setCargoVisual(cargoKey, loaded) {
      const info = cargoKey ? CFG.CARGO_TYPES[cargoKey] : null;
      this.wagons.forEach((w) => {
        const cm = w.userData.cargoMesh;
        cm.visible = !!loaded;
        if (info) cm.material.color.copy(window.SteamRail.linColor(info.color));
      });
    }

    // 规划前往目标车站的有向路径（自动选择该站空闲的单向站台，实现分道进站！）
    planRouteTo(stationId, startNodeId) {
      const targetSt = this.mgr.stationMgr.stations.get(stationId);
      if (!targetSt) return false;

      // 目标车站的所有站台终点节点均可作为合法进站目标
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
      // 优先选择通往目标车站有可行路径的站台
      for (let i = 0; i < st.platformEdges.length; i++) {
        const pe = st.platformEdges[i];
        if (this.planRouteTo(this.targetStationId, pe.toId)) {
          // 在起点站装第一批货
          const prod = st.def.produces[0];
          this.cargoType = prod;
          this.cargoAmount = 24;
          this.setCargoVisual(prod, true);
          const pt = this.mgr.railNet.sampleEdgeAt(this.pathEdges[0], 0);
          this.currentPos.copy(pt.pos);
          this.currentTan.copy(pt.tan);
          this.initTrail(pt.pos, pt.tan);
          return true;
        }
      }
      return false;
    }

    initTrail(pos, tan) {
      this.trail = [];
      for (let i = 0; i < 40; i++) {
        this.trail.push({
          pos: pos.clone().addScaledVector(tan, -i * 0.7),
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

    update(dt) {
      // 释放或重试无路径状态（当玩家刚铺好 3↔4 铁轨后自动发车！）
      if (this.state === 'no_path') {
        this.loadTimer += dt;
        if (this.loadTimer > 1.5) {
          this.loadTimer = 0;
          const curEdge = this.pathEdges[this.edgeIndex];
          if (curEdge) this.planRouteTo(this.targetStationId, curEdge.toId);
        }
        return;
      }

      // 站台仓库装卸货状态
      if (this.state === 'loading') {
        this.loadTimer -= dt;
        this.spawnSmoke(dt * 0.45);
        if (this.loadTimer <= 0) {
          const st = this.mgr.stationMgr.stations.get(this.targetStationId);
          // 卸货计入总货运量
          if (this.cargoAmount > 0 && st) {
            st.totalUnloaded += this.cargoAmount;
            this.mgr.totalDeliveredTons += this.cargoAmount;
            if (st.id === 'S5' && this.mgr.portMgr) {
              this.mgr.portMgr.onTrainDeliveredToPort(this.cargoAmount);
            }
          }
          // 从当前车站仓库装货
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

          // 互换起终点并智能规划出站（优先直通；若返程在进站侧则执行《狂热运输2》式站台换端折返！）
          const lastEdge = this.pathEdges[this.pathEdges.length - 1];
          const prevOrigin = this.originStationId;
          this.originStationId = this.targetStationId;
          this.targetStationId = prevOrigin;

          const targetSt = this.mgr.stationMgr.stations.get(this.targetStationId);
          const targetNodes = targetSt ? targetSt.platformEdges.map((e) => e.toId) : [];

          // 比较「直通出站(lastEdge.toId)」与「站台换端折返(lastEdge.fromId)」哪条单向光轨路径更短
          const pathThru = this.mgr.railNet.findPath(lastEdge.toId, targetNodes, this.id);
          const pathRev  = this.mgr.railNet.findPath(lastEdge.fromId, targetNodes, this.id);
          const lenOf = (p) => p ? p.reduce((a, e) => a + e.length, 0) : Infinity;

          if (lenOf(pathRev) + 15 < lenOf(pathThru)) {
            // 站台内换端折返（机车切至编组另一端，沿单向出站光轨驶离）
            this.pathEdges = pathRev;
            this.edgeIndex = 0;
            this.distOnEdge = 0;
            this.state = 'running';
            const pt = this.mgr.railNet.sampleEdgeAt(pathRev[0], 0);
            this.currentPos.copy(pt.pos);
            this.currentTan.copy(pt.tan);
            this.initTrail(pt.pos, pt.tan);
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

      // 闭塞信号检查：如果当前/下一段轨道已被其他列车占用，在信号灯前停车等候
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

      // 进站减速、干线全速
      const speed = edge.isPlatform ? CFG.TRAIN_APPROACH_SPEED : CFG.TRAIN_BASE_SPEED;
      const step = speed * dt;
      this.distOnEdge += step;

      while (this.distOnEdge >= edge.length) {
        const overflow = this.distOnEdge - edge.length;
        if (this.edgeIndex + 1 < this.pathEdges.length) {
          const nextEdge = this.pathEdges[this.edgeIndex + 1];
          // 下一段被占用则停在当前段末端等待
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
          // 抵达目标车站站台，进入装卸货状态！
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

      // 更新机车姿态
      this.locoMesh.position.copy(pt.pos);
      this.locoMesh.rotation.set(0, Math.atan2(pt.tan.x, pt.tan.z), 0);

      // 记录轨迹并更新 3 节货车厢（间距 6.1m, 11.7m, 17.3m）
      if (this.trail.length === 0 || this.trail[0].pos.distanceTo(pt.pos) > 0.45) {
        this.trail.unshift({ pos: pt.pos.clone(), tan: pt.tan.clone() });
        if (this.trail.length > 70) this.trail.pop();
      }
      const wagonLags = [6.0, 11.4, 16.8];
      wagonLags.forEach((lag, idx) => {
        const wp = this.sampleTrail(lag);
        this.wagons[idx].position.copy(wp.pos);
        this.wagons[idx].rotation.set(0, Math.atan2(wp.tan.x, wp.tan.z), 0);
      });

      this.spawnSmoke(dt);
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
      const last = this.trail[this.trail.length - 1] || { pos: this.currentPos, tan: this.currentTan };
      return last;
    }

    spawnSmoke(dt) {
      this.smokeTimer += dt;
      if (this.smokeTimer > 0.16) {
        this.smokeTimer = 0;
        const p = this.currentPos.clone().addScaledVector(this.currentTan, 2.1);
        p.y += 3.55;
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

      // 初始开出 4 列蒸汽火车（展示 S1 分叉去 S2/S3 与多车分道进 S4 6车道总站）
      this.spawnTrain('S1', 'S2', 0xb83c38, '苍松-镜湖 1号');
      this.spawnTrain('S1', 'S3', 0x2f75b5, '苍松-炭谷 2号');
      this.spawnTrain('S1', 'S4', 0x3b8c5a, '北南特快 3号');
      this.spawnTrain('S2', 'S4', 0xc97d2e, '镜湖-总站 4号');
      this.spawnTrain('S5', 'S4', 0xe8743b, '港铁进口 5号');
      this.spawnTrain('S1', 'S5', 0x2fa39c, '港铁出口 6号');
      this.spawnTrain('S6', 'S5', 0x38b6ff, '空铁海运 7号');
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
        // 清理未成功发车的网格
        this.group.remove(tr.locoMesh);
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

      // 更新蒸汽烟雾粒子上升与淡出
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
