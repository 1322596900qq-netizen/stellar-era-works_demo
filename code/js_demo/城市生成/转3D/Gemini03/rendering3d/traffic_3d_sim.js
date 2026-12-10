/**
 * @file rendering3d/traffic_3d_sim.js
 * @description 解耦的 3D 五模态交通实体运行器（火车、远洋轮船、工业货车/马车、私家车、行人）。
 *   - 严格只读已建道路源（plannedSegments built + medievalRoadsArchive + timedHighways）、已建铁路与海运航道
 *   - 全局暂停硬锁 100% 物理定格；零幽灵路；零无路落水；5 个 InstancedMesh 仅占 5 DrawCalls
 */
(function () {
  window.City3D = window.City3D || {};

  function srgbHex(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  function mergeParts(parts) {
    let total = 0;
    const list = [];
    for (const p of parts) {
      let g = p.geo;
      if (g.index) g = g.toNonIndexed();
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      const col = srgbHex(p.color);
      list.push({ pos, norm, col, count: pos.count });
      total += pos.count;
    }
    const P = new Float32Array(total * 3);
    const N = new Float32Array(total * 3);
    const C = new Float32Array(total * 3);
    let off = 0;
    for (const e of list) {
      for (let i = 0; i < e.count; i++) {
        const k = (off + i) * 3;
        P[k] = e.pos.getX(i); P[k + 1] = e.pos.getY(i); P[k + 2] = e.pos.getZ(i);
        N[k] = e.norm ? e.norm.getX(i) : 0; N[k + 1] = e.norm ? e.norm.getY(i) : 1; N[k + 2] = e.norm ? e.norm.getZ(i) : 0;
        C[k] = e.col.r; C[k + 1] = e.col.g; C[k + 2] = e.col.b;
      }
      off += e.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(P, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    out.setAttribute('color', new THREE.BufferAttribute(C, 3));
    out.computeBoundingSphere();
    return out;
  }

  function box(w, h, d, x, y, z) {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    return g;
  }

  function createVehicleGeometries() {
    return {
      // 橙色长条城际火车（车头+节车厢）
      train: mergeParts([
        { geo: box(4.2, 4.2, 16.0, 0, 2.4, 0), color: 0xea6a18 },
        { geo: box(4.4, 1.0, 16.4, 0, 4.6, 0), color: 0x3b3f46 },
        { geo: box(3.8, 3.6, 14.0, 0, 2.1, -17.5), color: 0xd97706 },
        { geo: box(3.8, 3.6, 14.0, 0, 2.1, 17.5), color: 0xd97706 },
      ]),
      // 明黄色厚矩形远洋轮船（船体+白色驾驶台+货舱）
      ship: mergeParts([
        { geo: box(16.0, 6.5, 48.0, 0, 3.0, 0), color: 0xeab308 },
        { geo: box(12.0, 4.5, 16.0, 0, 8.2, -10.0), color: 0xf1f5f9 },
        { geo: box(12.5, 4.0, 18.0, 0, 7.6, 10.0), color: 0xc2410c },
      ]),
      // 橙色工业货车/马车（车头+货箱）
      truck: mergeParts([
        { geo: box(3.4, 2.6, 3.2, 0, 1.6, 2.8), color: 0xf97316 },
        { geo: box(3.6, 3.2, 6.2, 0, 2.0, -2.0), color: 0xfdba74 },
      ]),
      // 绿色私家车（车身+座舱）
      car: mergeParts([
        { geo: box(2.6, 1.3, 5.4, 0, 0.9, 0), color: 0x22c55e },
        { geo: box(2.2, 1.0, 2.8, 0, 1.9, -0.3), color: 0xdcfce7 },
      ]),
      // 粉色行人（身体+头部）
      ped: mergeParts([
        { geo: box(1.2, 2.0, 1.0, 0, 1.2, 0), color: 0xf472b6 },
        { geo: box(0.9, 0.9, 0.9, 0, 2.7, 0), color: 0xfde68a },
      ]),
    };
  }

  class Traffic3DSystem {
    constructor(scene, field, sim, terrain) {
      this.scene = scene;
      this.field = field;
      this.sim = sim;
      this.terrain = terrain;

      this.group = new THREE.Group();
      this.group.name = 'Traffic3DGroup';
      this.scene.add(this.group);

      this.geos = createVehicleGeometries();
      this.mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.55,
        metalness: 0.15,
      });

      this.caps = { train: 48, ship: 32, truck: 320, car: 480, ped: 360 };
      this.meshes = {};
      for (const [k, cap] of Object.entries(this.caps)) {
        const im = new THREE.InstancedMesh(this.geos[k], this.mat, cap);
        im.count = 0;
        im.frustumCulled = false;
        this.group.add(im);
        this.meshes[k] = im;
      }

      this.agents = { train: [], ship: [], truck: [], car: [], ped: [] };
      this._roadPoolMajor = [];
      this._roadPoolMinor = [];
      this._railLines = [];
      this._seaLanes = [];
      this._poolSig = '';
      this._dummy = new THREE.Object3D();
    }

    _syncPoolsIfNeeded() {
      const sim = this.sim;
      if (!sim) return;
      const built = sim._builtSegCount || 0;
      const hw = sim.timedHighways ? sim.timedHighways.length : 0;
      const rail = (sim.railNet && sim.railNet.lines) ? sim.railNet.lines.length : 0;
      const sea = (sim.maritimeNet && sim.maritimeNet.lanes) ? sim.maritimeNet.lanes.length : 0;
      const sig = `${Math.floor(built / 30)}|${hw}|${rail}|${sea}|${sim.isMedieval ? 1 : 0}`;
      if (sig === this._poolSig) return;
      this._poolSig = sig;

      const majorSegs = [];
      const minorSegs = [];

      // 仅采样已建道路段（严禁未建蓝图）
      const segs = sim.plannedSegments || [];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || s.state !== 'built' || !s.a || !s.b) continue;
        const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
        if (len < 12) continue;
        if (s.tier === 'major' || s.tier === 'arterial') {
          majorSegs.push({ ax: s.a.x, az: s.a.y, bx: s.b.x, bz: s.b.y, len, isHw: false });
        } else {
          minorSegs.push({ ax: s.a.x, az: s.a.y, bx: s.b.x, bz: s.b.y, len, isHw: false });
        }
      }

      // 归档老路
      if (sim.medievalRoadsArchive) {
        for (const r of sim.medievalRoadsArchive) {
          if (!r.pts || r.pts.length < 2) continue;
          for (let i = 0; i < r.pts.length - 1; i++) {
            const a = r.pts[i], b = r.pts[i + 1];
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            if (len < 12) continue;
            if (r.tier === 'minor') minorSegs.push({ ax: a.x, az: a.y, bx: b.x, bz: b.y, len, isHw: false });
            else majorSegs.push({ ax: a.x, az: a.y, bx: b.x, bz: b.y, len, isHw: false });
          }
        }
      }

      // 已建高速
      if (sim.timedHighways) {
        for (const h of sim.timedHighways) {
          if (!h.pts || h.pts.length < 2) continue;
          for (let i = 0; i < h.pts.length - 1; i++) {
            const a = h.pts[i], b = h.pts[i + 1];
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            if (len < 15) continue;
            majorSegs.push({ ax: a.x, az: a.y, bx: b.x, bz: b.y, len, isHw: true });
          }
        }
      }

      this._roadPoolMajor = majorSegs;
      this._roadPoolMinor = minorSegs.length ? minorSegs : majorSegs;

      this._railLines = [];
      if (sim.railNet && sim.railNet.lines) {
        for (const ln of sim.railNet.lines) {
          if (!ln.demolished && ln.pts && ln.pts.length >= 2) this._railLines.push(ln.pts);
        }
      }

      this._seaLanes = [];
      if (sim.maritimeNet && sim.maritimeNet.lanes) {
        for (const ln of sim.maritimeNet.lanes) {
          if (ln.pts && ln.pts.length >= 2) this._seaLanes.push(ln.pts);
        }
      }

      this._respawnCounts();
    }

    _respawnCounts() {
      const isMed = Boolean(this.sim && this.sim.isMedieval);
      const wantTruck = Math.min(this.caps.truck, Math.floor(this._roadPoolMajor.length * 0.35));
      const wantCar = isMed ? 0 : Math.min(this.caps.car, Math.floor(this._roadPoolMajor.length * 0.55));
      const wantPed = Math.min(this.caps.ped, Math.floor(this._roadPoolMinor.length * 0.28));
      const wantTrain = Math.min(this.caps.train, this._railLines.length * 3);
      const wantShip = Math.min(this.caps.ship, this._seaLanes.length * 2);

      const syncSegAgents = (arr, target, pool, speedMin, speedMax) => {
        if (!pool.length) { arr.length = 0; return; }
        while (arr.length > target) arr.pop();
        while (arr.length < target) {
          const idx = Math.floor(Math.random() * pool.length);
          arr.push({
            segIdx: idx,
            t: Math.random(),
            dir: Math.random() > 0.5 ? 1 : -1,
            speed: speedMin + Math.random() * (speedMax - speedMin),
          });
        }
      };

      const syncPolyAgents = (arr, target, lines, speedMin, speedMax) => {
        if (!lines.length) { arr.length = 0; return; }
        while (arr.length > target) arr.pop();
        while (arr.length < target) {
          const lineIdx = arr.length % lines.length;
          arr.push({
            lineIdx,
            segIdx: Math.floor(Math.random() * Math.max(1, lines[lineIdx].length - 1)),
            t: Math.random(),
            dir: Math.random() > 0.5 ? 1 : -1,
            speed: speedMin + Math.random() * (speedMax - speedMin),
          });
        }
      };

      syncSegAgents(this.agents.truck, wantTruck, this._roadPoolMajor, 28, 52);
      syncSegAgents(this.agents.car, wantCar, this._roadPoolMajor, 44, 78);
      syncSegAgents(this.agents.ped, wantPed, this._roadPoolMinor, 6, 11);
      syncPolyAgents(this.agents.train, wantTrain, this._railLines, 58, 82);
      syncPolyAgents(this.agents.ship, wantShip, this._seaLanes, 24, 38);
    }

    update(dt, paused, speedMul, cameraDist) {
      // 优先直接镜像 Gemini02 真实交通实跑池（sim.traffic.tripAgents）
      const realTrf = this.sim && this.sim.traffic;
      if (realTrf && realTrf.enabled && realTrf.tripAgents && realTrf.tripAgents.length > 0) {
        const dummy = this._dummy;
        const counts = { truck: 0, car: 0, ped: 0 };
        const agents = realTrf.tripAgents;
        const stride = agents.length > 900 ? Math.ceil(agents.length / 900) : 1;
        for (let i = 0; i < agents.length; i += stride) {
          const ag = agents[i];
          if (!ag || typeof ag.x !== 'number' || typeof ag.y !== 'number') continue;
          const m = ag.mode || ag.kind || 'car';
          const kind = (m === 'ped' || m === 'walk' || m === 'pedestrian') ? 'ped'
            : ((m === 'truck' || m === 'freight' || m === 'cart' || ag.isFreight) ? 'truck' : 'car');
          if (kind === 'ped' && cameraDist >= 1250) continue;
          if ((kind === 'car' || kind === 'truck') && cameraDist >= 5400) continue;
          if (counts[kind] >= this.caps[kind]) continue;
          const elev = this.terrain.sampleElevation(ag.x, ag.y);
          const overW = this.terrain.isWater(ag.x, ag.y) || elev < 0.8;
          const y = overW ? 10.6 : elev + 0.9;
          const yaw = typeof ag.angle === 'number' ? (Math.PI * 0.5 - ag.angle) : 0;
          dummy.position.set(ag.x, y, ag.y);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          this.meshes[kind].setMatrixAt(counts[kind]++, dummy.matrix);
        }
        for (const k of ['truck', 'car', 'ped']) {
          this.meshes[k].visible = counts[k] > 0;
          this.meshes[k].count = counts[k];
          this.meshes[k].instanceMatrix.needsUpdate = true;
        }
        // 火车与轮船仍走独立轨/航线更新
        this._syncPoolsIfNeeded();
        const simDt = paused ? 0 : Math.min(0.12, dt * Math.min(6, Math.max(0.8, speedMul * 0.45)));
        this._updateRailAndSea(simDt);
        return;
      }
      this._syncPoolsIfNeeded();

      // 全局暂停硬锁：100% 物理定格（TRF-04）
      const simDt = paused ? 0 : Math.min(0.12, dt * Math.min(6, Math.max(0.8, speedMul * 0.45)));

      const dummy = this._dummy;

      // 1. 更新道路车辆与行人
      const updateSegKind = (kind, pool, visible) => {
        const im = this.meshes[kind];
        if (!visible || !pool.length) {
          im.visible = false;
          im.count = 0;
          return;
        }
        im.visible = true;
        const arr = this.agents[kind];
        let count = 0;
        for (let i = 0; i < arr.length; i++) {
          const a = arr[i];
          if (a.segIdx >= pool.length) a.segIdx = a.segIdx % pool.length;
          const seg = pool[a.segIdx];
          if (!seg) continue;

          if (simDt > 0) {
            a.t += (a.speed * simDt / Math.max(10, seg.len)) * a.dir;
            if (a.t > 1 || a.t < 0) {
              a.segIdx = (a.segIdx + 17 + (i % 11)) % pool.length;
              a.t = a.dir > 0 ? 0.02 : 0.98;
            }
          }

          const sNow = pool[a.segIdx];
          const x = sNow.ax + (sNow.bx - sNow.ax) * a.t;
          const z = sNow.az + (sNow.bz - sNow.az) * a.t;
          const dx = (sNow.bx - sNow.ax) * a.dir;
          const dz = (sNow.bz - sNow.az) * a.dir;
          const yaw = Math.atan2(dx, dz);

          const elev = this.terrain.sampleElevation(x, z);
          const overW = this.terrain.isWater(x, z) || elev < 0.8;
          const y = overW ? (sNow.isHw ? 16.2 : 10.6) : (elev + (sNow.isHw ? 1.6 : 0.85));

          // 右行车道轻微偏移
          const l = Math.hypot(dx, dz) || 1;
          const ox = (-dz / l) * (kind === 'ped' ? 3.2 : 2.1);
          const oz = (dx / l) * (kind === 'ped' ? 3.2 : 2.1);

          dummy.position.set(x + ox, y, z + oz);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          im.setMatrixAt(count++, dummy.matrix);
        }
        im.count = count;
        im.instanceMatrix.needsUpdate = true;
      };

      updateSegKind('truck', this._roadPoolMajor, cameraDist < 5400);
      updateSegKind('car', this._roadPoolMajor, cameraDist < 4800);
      updateSegKind('ped', this._roadPoolMinor, cameraDist < 1250);

      // 2. 更新城际火车与远洋轮船（全缩放常驻可见）
      const updatePolyKind = (kind, lines, yMode) => {
        const im = this.meshes[kind];
        if (!lines.length) {
          im.visible = false;
          im.count = 0;
          return;
        }
        im.visible = true;
        const arr = this.agents[kind];
        let count = 0;
        for (let i = 0; i < arr.length; i++) {
          const a = arr[i];
          if (a.lineIdx >= lines.length) a.lineIdx = a.lineIdx % lines.length;
          const pts = lines[a.lineIdx];
          if (!pts || pts.length < 2) continue;
          if (a.segIdx >= pts.length - 1) a.segIdx = pts.length - 2;
          if (a.segIdx < 0) a.segIdx = 0;

          const pA = pts[a.segIdx], pB = pts[a.segIdx + 1];
          const segLen = Math.hypot(pB.x - pA.x, pB.y - pA.y) || 20;

          if (simDt > 0) {
            a.t += (a.speed * simDt / segLen) * a.dir;
            if (a.t > 1) {
              if (a.segIdx < pts.length - 2) { a.segIdx++; a.t -= 1; }
              else { a.dir = -1; a.t = 1; }
            } else if (a.t < 0) {
              if (a.segIdx > 0) { a.segIdx--; a.t += 1; }
              else { a.dir = 1; a.t = 0; }
            }
          }

          const cA = pts[a.segIdx], cB = pts[a.segIdx + 1];
          const x = cA.x + (cB.x - cA.x) * a.t;
          const z = cA.y + (cB.y - cA.y) * a.t;
          const yaw = Math.atan2((cB.x - cA.x) * a.dir, (cB.y - cA.y) * a.dir);

          let y = 0.6;
          if (yMode === 'rail') {
            const elev = this.terrain.sampleElevation(x, z);
            y = (this.terrain.isWater(x, z) || elev < 0.8) ? 12.6 : elev + 1.2;
          }

          dummy.position.set(x, y, z);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          im.setMatrixAt(count++, dummy.matrix);
        }
        im.count = count;
        im.instanceMatrix.needsUpdate = true;
      };

      this._updateRailAndSea(simDt);
    }

    _updateRailAndSea(simDt) {
      const dummy = this._dummy;
      const updatePolyKind = (kind, lines, yMode) => {
        const im = this.meshes[kind];
        if (!lines.length) { im.visible = false; im.count = 0; return; }
        im.visible = true;
        const arr = this.agents[kind];
        let count = 0;
        for (let i = 0; i < arr.length; i++) {
          const a = arr[i];
          if (a.lineIdx >= lines.length) a.lineIdx = a.lineIdx % lines.length;
          const pts = lines[a.lineIdx];
          if (!pts || pts.length < 2) continue;
          if (a.segIdx >= pts.length - 1) a.segIdx = pts.length - 2;
          if (a.segIdx < 0) a.segIdx = 0;
          const pA = pts[a.segIdx], pB = pts[a.segIdx + 1];
          const segLen = Math.hypot(pB.x - pA.x, pB.y - pA.y) || 20;
          if (simDt > 0) {
            a.t += (a.speed * simDt / segLen) * a.dir;
            if (a.t > 1) {
              if (a.segIdx < pts.length - 2) { a.segIdx++; a.t -= 1; } else { a.dir = -1; a.t = 1; }
            } else if (a.t < 0) {
              if (a.segIdx > 0) { a.segIdx--; a.t += 1; } else { a.dir = 1; a.t = 0; }
            }
          }
          const cA = pts[a.segIdx], cB = pts[a.segIdx + 1];
          const x = cA.x + (cB.x - cA.x) * a.t;
          const z = cA.y + (cB.y - cA.y) * a.t;
          const yaw = Math.atan2((cB.x - cA.x) * a.dir, (cB.y - cA.y) * a.dir);
          let y = 0.6;
          if (yMode === 'rail') {
            const elev = this.terrain.sampleElevation(x, z);
            y = (this.terrain.isWater(x, z) || elev < 0.8) ? 12.6 : elev + 1.2;
          }
          dummy.position.set(x, y, z);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          im.setMatrixAt(count++, dummy.matrix);
        }
        im.count = count;
        im.instanceMatrix.needsUpdate = true;
      };
      updatePolyKind('train', this._railLines, 'rail');
      updatePolyKind('ship', this._seaLanes, 'sea');
    }

    getActiveCount() {
      let n = 0;
      for (const im of Object.values(this.meshes)) n += im.count;
      return n;
    }

    dispose() {
      for (const [k, im] of Object.entries(this.meshes)) {
        this.group.remove(im);
        this.geos[k].dispose();
      }
      this.mat.dispose();
    }
  }

  window.City3D.Traffic3DSystem = Traffic3DSystem;
})();
