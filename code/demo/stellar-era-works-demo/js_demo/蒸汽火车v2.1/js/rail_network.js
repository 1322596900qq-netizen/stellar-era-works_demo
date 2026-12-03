// 有向单向光轨网络 + 现实曲率/坡度校验 + 道岔分叉 + 闭塞信号灯
window.SteamRail = window.SteamRail || {};

(function () {
  const CFG = window.SteamRail.CONFIG;
  const PAL = CFG.PALETTE;

  // 三次贝塞尔曲线工具函数
  function evalBezier(p0, p1, p2, p3, t, out) {
    const u = 1 - t;
    const tt = t * t;
    const uu = u * u;
    const uuu = uu * u;
    const ttt = tt * t;
    out.set(
      uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
      0,
      uuu * p0.z + 3 * uu * t * p1.z + 3 * u * tt * p2.z + ttt * p3.z
    );
    return out;
  }

  function evalBezierDeriv1(p0, p1, p2, p3, t, out) {
    const u = 1 - t;
    out.set(
      3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
      0,
      3 * u * u * (p1.z - p0.z) + 6 * u * t * (p2.z - p1.z) + 3 * t * t * (p3.z - p2.z)
    );
    return out;
  }

  function evalBezierDeriv2(p0, p1, p2, p3, t, out) {
    const u = 1 - t;
    out.set(
      6 * u * (p2.x - 2 * p1.x + p0.x) + 6 * t * (p3.x - 2 * p2.x + p1.x),
      0,
      6 * u * (p2.z - 2 * p1.z + p0.z) + 6 * t * (p3.z - 2 * p2.z + p1.z)
    );
    return out;
  }

  class RailNetwork {
    constructor(scene, terrain) {
      this.scene = scene;
      this.terrain = terrain;
      this.nodes = new Map();
      this.edges = new Map();
      this.adjOut = new Map(); // nodeId -> [edgeId]
      this.adjIn = new Map();  // nodeId -> [edgeId]

      this.nextNodeId = 1;
      this.nextEdgeId = 1;
      this.showLightFlow = true;

      this.rootGroup = new THREE.Group();
      this.rootGroup.name = 'RailNetworkRoot';
      this.scene.add(this.rootGroup);

      // 共享材质（减少 DrawCall，移动端更流畅）
      this.mats = {
        ballast: new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(PAL.ballast), roughness: 0.95 }),
        sleeper: new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(PAL.sleeper), roughness: 0.9 }),
        steel: new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(PAL.steelRail), roughness: 0.45, metalness: 0.55 }),
        lightCyan: new THREE.MeshBasicMaterial({ color: PAL.lightRailCyan, transparent: true, opacity: 0.88 }),
        lightAmber: new THREE.MeshBasicMaterial({ color: PAL.lightRailAmber, transparent: true, opacity: 0.88 }),
        nodeMarker: new THREE.MeshBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: 0.75 }),
        nodeSwitch: new THREE.MeshBasicMaterial({ color: 0xffcc4d, transparent: true, opacity: 0.9 }),
        signalPost: new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(0x333a42), roughness: 0.7 }),
        signalGreen: new THREE.MeshBasicMaterial({ color: PAL.signalGreen }),
        signalRed: new THREE.MeshBasicMaterial({ color: PAL.signalRed })
      };

      this.animatedChevrons = [];
    }

    addNode(x, z, opts = {}) {
      // 如果附近 1.5m 内已有节点，直接复用（自动形成道岔/连接点）
      if (!opts.forceNew) {
        const existing = this.findNodeNear(x, z, opts.mergeRadius || 1.6);
        if (existing) return existing;
      }
      const id = opts.id || ('N' + this.nextNodeId++);
      const y = this.terrain.getHeight(x, z) + CFG.RAIL_Y_OFFSET;
      const node = {
        id,
        x,
        y,
        z,
        dirX: opts.dirX || 0,
        dirZ: opts.dirZ || 0,
        hasDir: !!(opts.dirX || opts.dirZ),
        stationId: opts.stationId || null,
        platformIdx: opts.platformIdx !== undefined ? opts.platformIdx : -1,
        role: opts.role || 'normal', // 'platform_entry' | 'platform_exit' | 'throat' | 'normal'
        isCustom: !!opts.isCustom,
        markerMesh: null
      };
      this.nodes.set(id, node);
      this.adjOut.set(id, []);
      this.adjIn.set(id, []);

      // 节点视觉小圆环（方便玩家吸附连接与分叉）
      const ringGeo = new THREE.RingGeometry(0.65, 1.05, 16);
      ringGeo.rotateX(-Math.PI / 2);
      const ring = new THREE.Mesh(
        ringGeo,
        node.role === 'throat' ? this.mats.nodeSwitch : this.mats.nodeMarker
      );
      ring.position.set(x, y + 0.08, z);
      this.rootGroup.add(ring);
      node.markerMesh = ring;
      return node;
    }

    findNodeNear(x, z, maxDist = 5.5) {
      let best = null;
      let bestD = maxDist;
      this.nodes.forEach((n) => {
        const d = Math.hypot(n.x - x, n.z - z);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      });
      return best;
    }

    // 计算平滑曲线控制点（支持自动贴合已有节点切线 + 玩家弯曲偏置）
    computeControlPoints(p0, p3, tangentStart, tangentEnd, mode, bendBias = 0) {
      const chord = new THREE.Vector3().subVectors(p3, p0);
      chord.y = 0;
      const dist = chord.length();
      if (dist < 0.01) {
        return { p0: p0.clone(), p1: p0.clone(), p2: p3.clone(), p3: p3.clone() };
      }

      if (mode === 'straight') {
        const p1 = p0.clone().lerp(p3, 1 / 3);
        const p2 = p0.clone().lerp(p3, 2 / 3);
        return { p0: p0.clone(), p1, p2, p3: p3.clone() };
      }

      // 弯轨模式：优先沿用起点/终点节点切线以实现 G1 连续平滑弯曲
      const dirChord = chord.clone().normalize();
      const handle = Math.min(dist * 0.36, 30);

      let t0 = tangentStart ? tangentStart.clone().setY(0).normalize() : null;
      let t3 = tangentEnd ? tangentEnd.clone().setY(0).normalize() : null;

      // 如果起点切线与弦向夹角超过 95 度，说明用户往反方向拉，翻转切线
      if (t0 && t0.dot(dirChord) < -0.15) t0.negate();
      if (t3 && t3.dot(dirChord) < -0.15) t3.negate();

      // 自由弯轨（起点和终点都没有固定切线时，根据 bendBias 生成优美弧线）
      const perp = new THREE.Vector3(-dirChord.z, 0, dirChord.x);
      if (!t0 && !t3) {
        const bias = bendBias === 0 ? 0.36 : bendBias * 0.45;
        const p1 = p0.clone().lerp(p3, 0.33).addScaledVector(perp, dist * bias);
        const p2 = p0.clone().lerp(p3, 0.67).addScaledVector(perp, dist * bias);
        return { p0: p0.clone(), p1, p2, p3: p3.clone() };
      }

      if (!t0) {
        // 镜像终点切线
        const refl = dirChord.clone().multiplyScalar(2 * dirChord.dot(t3)).sub(t3).normalize();
        t0 = refl;
      }
      if (!t3) {
        const refl = dirChord.clone().multiplyScalar(2 * dirChord.dot(t0)).sub(t0).normalize();
        t3 = refl;
      }

      const p1 = p0.clone().addScaledVector(t0, handle);
      const p2 = p3.clone().addScaledVector(t3, -handle);

      // 如果用户手动点了左弯/右弯，微调中段控制点
      if (bendBias !== 0) {
        p1.addScaledVector(perp, dist * 0.14 * bendBias);
        p2.addScaledVector(perp, dist * 0.14 * bendBias);
      }

      return { p0: p0.clone(), p1, p2, p3: p3.clone() };
    }

    // 现实铁路铺设约束检查（曲率半径、坡度、水域、山崖、直轨折角）
    validateBezier(p0, p1, p2, p3, opts = {}) {
      const mode = opts.mode || 'curve';
      const steps = 28;
      const pts = [];
      let totalLen = 0;
      let minRadius = Infinity;
      let maxGrade = 0;
      let hitWater = false;
      let hitMountain = false;

      const tmpPos = new THREE.Vector3();
      const d1 = new THREE.Vector3();
      const d2 = new THREE.Vector3();
      let prev = null;

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        evalBezier(p0, p1, p2, p3, t, tmpPos);
        const y = this.terrain.getHeight(tmpPos.x, tmpPos.z) + CFG.RAIL_Y_OFFSET;
        const cur = new THREE.Vector3(tmpPos.x, y, tmpPos.z);

        if (this.terrain.isWater(cur.x, cur.z)) hitWater = true;
        if (y - CFG.RAIL_Y_OFFSET > 12.2) hitMountain = true;

        if (prev) {
          const ds = Math.hypot(cur.x - prev.x, cur.z - prev.z);
          totalLen += ds;
          if (ds > 0.001) {
            const grade = Math.abs(cur.y - prev.y) / ds;
            if (grade > maxGrade) maxGrade = grade;
          }
        }
        prev = cur;
        pts.push(cur);

        // 曲率半径 R = |B'|^3 / |B' x B''|
        if (mode !== 'straight') {
          evalBezierDeriv1(p0, p1, p2, p3, t, d1);
          evalBezierDeriv2(p0, p1, p2, p3, t, d2);
          const speed = Math.hypot(d1.x, d1.z);
          const cross = Math.abs(d1.x * d2.z - d1.z * d2.x);
          if (cross > 1e-5 && speed > 1e-4) {
            const r = (speed * speed * speed) / cross;
            if (r < minRadius) minRadius = r;
          }
        }
      }

      // 检查直轨接入已有节点的折角
      let straightDeflectDeg = 0;
      if (mode === 'straight' && opts.startTangent) {
        const chordDir = new THREE.Vector3().subVectors(p3, p0).setY(0).normalize();
        const dot = Math.max(-1, Math.min(1, Math.abs(chordDir.dot(opts.startTangent))));
        straightDeflectDeg = THREE.MathUtils.radToDeg(Math.acos(dot));
      }

      const reasons = [];
      if (totalLen < CFG.MIN_SEGMENT_LEN && !opts.ignoreMinLen) {
        reasons.push(`长度过短 (${totalLen.toFixed(1)}m < ${CFG.MIN_SEGMENT_LEN}m)`);
      }
      if (totalLen > CFG.MAX_SEGMENT_LEN && !opts.ignoreMaxLen) {
        reasons.push(`单段过长 (${totalLen.toFixed(0)}m > ${CFG.MAX_SEGMENT_LEN}m，请分段铺设)`);
      }
      if (hitWater && !opts.ignoreTerrain) {
        reasons.push('湖泊水域不可铺设，请用弯轨绕湖');
      }
      if (hitMountain && !opts.ignoreTerrain) {
        reasons.push('山脉陡崖阻碍，请沿平原/山麓绕行');
      }
      if (maxGrade > CFG.MAX_GRADE && !opts.ignoreTerrain) {
        reasons.push(`坡度过陡 (${(maxGrade * 100).toFixed(1)}% > ${(CFG.MAX_GRADE * 100).toFixed(1)}%)`);
      }
      if (minRadius < CFG.MIN_CURVE_RADIUS && !opts.ignoreRadius) {
        reasons.push(`转弯半径过急 (R=${minRadius.toFixed(1)}m < ${CFG.MIN_CURVE_RADIUS}m)`);
      }
      if (mode === 'straight' && straightDeflectDeg > CFG.MAX_STRAIGHT_DEFLECT_DEG && !opts.ignoreDeflect) {
        reasons.push(`直轨折角 ${straightDeflectDeg.toFixed(0)}° 过大，请切「弯轨」`);
      }

      return {
        valid: reasons.length === 0,
        reasons,
        length: totalLen,
        minRadius,
        maxGrade,
        points: pts
      };
    }

    // 创建一条单向光轨边（fromNode -> toNode）
    addEdge(fromNode, toNode, ctrl, opts = {}) {
      const id = 'E' + this.nextEdgeId++;
      const p0 = new THREE.Vector3(fromNode.x, 0, fromNode.z);
      const p3 = new THREE.Vector3(toNode.x, 0, toNode.z);
      const p1 = ctrl.p1.clone();
      const p2 = ctrl.p2.clone();

      // 采样等弧长点列
      const rawSteps = Math.max(18, Math.ceil(p0.distanceTo(p3) / 1.4));
      const samples = [];
      let accLen = 0;
      const tmp = new THREE.Vector3();
      const d1 = new THREE.Vector3();
      let prevPos = null;

      for (let i = 0; i <= rawSteps; i++) {
        const t = i / rawSteps;
        evalBezier(p0, p1, p2, p3, t, tmp);
        evalBezierDeriv1(p0, p1, p2, p3, t, d1);
        const y = this.terrain.getHeight(tmp.x, tmp.z) + CFG.RAIL_Y_OFFSET;
        const pos = new THREE.Vector3(tmp.x, y, tmp.z);
        if (prevPos) accLen += pos.distanceTo(prevPos);
        prevPos = pos;

        const tan = new THREE.Vector3(d1.x, 0, d1.z);
        if (tan.lengthSq() < 1e-6) tan.subVectors(p3, p0).setY(0);
        tan.normalize();
        samples.push({ pos, tan, s: accLen });
      }

      // 更新节点默认切线
      if (!fromNode.hasDir && samples.length > 1) {
        fromNode.dirX = samples[0].tan.x;
        fromNode.dirZ = samples[0].tan.z;
        fromNode.hasDir = true;
      }
      if (!toNode.hasDir && samples.length > 1) {
        const last = samples[samples.length - 1].tan;
        toNode.dirX = last.x;
        toNode.dirZ = last.z;
        toNode.hasDir = true;
      }

      const edge = {
        id,
        fromId: fromNode.id,
        toId: toNode.id,
        p0, p1, p2, p3,
        samples,
        length: accLen,
        oneWay: true,
        isCustom: !!opts.isCustom,
        isPlatform: !!opts.isPlatform,
        stationId: opts.stationId || null,
        platformIdx: opts.platformIdx !== undefined ? opts.platformIdx : -1,
        platformKey: opts.platformKey || null,
        skipMesh: !!opts.skipMesh,
        lightColor: opts.lightColor || 'cyan', // 'cyan' | 'amber'
        reservedBy: null,
        meshGroup: null,
        signalLamp: null,
        chevrons: []
      };

      this.edges.set(id, edge);
      this.adjOut.get(fromNode.id).push(id);
      this.adjIn.get(toNode.id).push(id);

      if (!edge.skipMesh) this.buildEdgeMesh(edge);
      return edge;
    }

    // 在曲线的 s 弧长处插值位置与切线
    sampleEdgeAt(edge, dist) {
      const sArr = edge.samples;
      if (dist <= 0) return { pos: sArr[0].pos.clone(), tan: sArr[0].tan.clone() };
      if (dist >= edge.length) {
        const last = sArr[sArr.length - 1];
        return { pos: last.pos.clone(), tan: last.tan.clone() };
      }
      // 二分查找
      let lo = 0, hi = sArr.length - 1;
      while (lo < hi - 1) {
        const mid = (lo + hi) >> 1;
        if (sArr[mid].s <= dist) lo = mid;
        else hi = mid;
      }
      const a = sArr[lo];
      const b = sArr[hi];
      const f = (dist - a.s) / Math.max(1e-5, b.s - a.s);
      const pos = a.pos.clone().lerp(b.pos, f);
      const tan = a.tan.clone().lerp(b.tan, f).normalize();
      return { pos, tan };
    }

    // 生成 3D 道砟、枕木、双钢轨、单向发光导轨箭标与闭塞信号灯
    buildEdgeMesh(edge) {
      const group = new THREE.Group();
      group.userData = { edgeId: edge.id, isCustom: edge.isCustom };

      const samples = edge.samples;
      const halfGauge = CFG.TRACK_GAUGE * 0.5;

      // 1. 连续道砟带与双钢轨带状几何
      const buildRibbon = (halfWidth, yOff, lateralOff, mat) => {
        const verts = [];
        const indices = [];
        for (let i = 0; i < samples.length; i++) {
          const { pos, tan } = samples[i];
          const nx = -tan.z;
          const nz = tan.x;
          const cx = pos.x + nx * lateralOff;
          const cz = pos.z + nz * lateralOff;
          const y = pos.y + yOff;
          verts.push(cx - nx * halfWidth, y, cz - nz * halfWidth);
          verts.push(cx + nx * halfWidth, y, cz + nz * halfWidth);
          if (i < samples.length - 1) {
            const b = i * 2;
            indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        g.setIndex(indices);
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, mat);
        m.receiveShadow = true;
        return m;
      };

      // 道砟基底
      group.add(buildRibbon(1.45, -0.14, 0, this.mats.ballast));
      // 左右双钢轨
      group.add(buildRibbon(0.11, 0.12, -halfGauge, this.mats.steel));
      group.add(buildRibbon(0.11, 0.12, halfGauge, this.mats.steel));

      // 单向光轨中央发光引导条
      const lightMat = edge.lightColor === 'amber' ? this.mats.lightAmber : this.mats.lightCyan;
      const lightStrip = buildRibbon(0.13, 0.14, 0, lightMat);
      lightStrip.name = 'LightStrip';
      group.add(lightStrip);

      // 2. 枕木（合并为 InstancedMesh 提升性能）
      const sleeperSpacing = 1.6;
      const sleeperCount = Math.max(2, Math.floor(edge.length / sleeperSpacing));
      const sleeperGeo = new THREE.BoxGeometry(2.35, 0.12, 0.36);
      const sleepers = new THREE.InstancedMesh(sleeperGeo, this.mats.sleeper, sleeperCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < sleeperCount; i++) {
        const s = (i + 0.5) * (edge.length / sleeperCount);
        const pt = this.sampleEdgeAt(edge, s);
        dummy.position.set(pt.pos.x, pt.pos.y - 0.02, pt.pos.z);
        dummy.rotation.set(0, Math.atan2(pt.tan.x, pt.tan.z), 0);
        dummy.updateMatrix();
        sleepers.setMatrixAt(i, dummy.matrix);
      }
      group.add(sleepers);

      // 3. 动态流动的单向光轨箭头（清晰展示单向行驶方向）
      const chevCount = Math.max(1, Math.floor(edge.length / 12));
      const chevGeo = new THREE.ConeGeometry(0.46, 1.25, 3);
      chevGeo.rotateX(Math.PI / 2);
      for (let i = 0; i < chevCount; i++) {
        const chev = new THREE.Mesh(chevGeo, lightMat);
        chev.userData = {
          edge,
          phase: i / chevCount
        };
        group.add(chev);
        edge.chevrons.push(chev);
        this.animatedChevrons.push(chev);
      }

      // 4. 轨旁闭塞信号灯（非站台内部边放置于起点偏右侧）
      if (!edge.isPlatform && edge.length > 14) {
        const pt = this.sampleEdgeAt(edge, Math.min(4.5, edge.length * 0.25));
        const rx = -pt.tan.z;
        const rz = pt.tan.x;
        const postGroup = new THREE.Group();
        postGroup.position.set(pt.pos.x + rx * 2.1, pt.pos.y, pt.pos.z + rz * 2.1);

        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.8, 6), this.mats.signalPost);
        pole.position.y = 1.4;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.32), this.mats.signalPost);
        head.position.y = 2.65;
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), this.mats.signalGreen);
        lamp.position.y = 2.68;

        postGroup.add(pole, head, lamp);
        group.add(postGroup);
        edge.signalLamp = lamp;
      }

      edge.meshGroup = group;
      this.rootGroup.add(group);
    }

    setEdgeReserved(edgeId, trainId) {
      const edge = this.edges.get(edgeId);
      if (!edge) return;
      edge.reservedBy = trainId;
      if (edge.signalLamp) {
        edge.signalLamp.material = trainId ? this.mats.signalRed : this.mats.signalGreen;
      }
      if (edge.platformKey) {
        this.edges.forEach((other) => {
          if (other !== edge && other.platformKey === edge.platformKey) {
            other.reservedBy = trainId;
          }
        });
      }
    }

    removeEdge(edgeId) {
      const edge = this.edges.get(edgeId);
      if (!edge || !edge.isCustom) return false;
      if (edge.meshGroup) this.rootGroup.remove(edge.meshGroup);

      // 清理动画箭头引用
      this.animatedChevrons = this.animatedChevrons.filter((c) => c.userData.edge !== edge);

      const outs = this.adjOut.get(edge.fromId);
      if (outs) {
        const idx = outs.indexOf(edgeId);
        if (idx >= 0) outs.splice(idx, 1);
      }
      const ins = this.adjIn.get(edge.toId);
      if (ins) {
        const idx = ins.indexOf(edgeId);
        if (idx >= 0) ins.splice(idx, 1);
      }
      this.edges.delete(edgeId);
      return true;
    }

    clearCustomEdges() {
      const toRemove = [];
      this.edges.forEach((e) => {
        if (e.isCustom) toRemove.push(e.id);
      });
      toRemove.forEach((id) => this.removeEdge(id));
      return toRemove.length;
    }

    // 有向 Dijkstra 寻路：严格遵守单向光轨方向，并自动优先选择空闲站台（实现分道进站）
    findPath(startNodeId, targetNodeIds, trainId) {
      const targets = new Set(targetNodeIds);
      const dist = new Map();
      const prevEdge = new Map();
      const visited = new Set();

      dist.set(startNodeId, 0);
      const queue = [{ id: startNodeId, d: 0 }];

      while (queue.length > 0) {
        queue.sort((a, b) => a.d - b.d);
        const cur = queue.shift();
        if (visited.has(cur.id)) continue;
        visited.add(cur.id);

        if (targets.has(cur.id) && cur.id !== startNodeId) {
          // 回溯路径边序列
          const pathEdges = [];
          let n = cur.id;
          while (prevEdge.has(n)) {
            const e = prevEdge.get(n);
            pathEdges.push(e);
            n = e.fromId;
          }
          pathEdges.reverse();
          return pathEdges;
        }

        const outIds = this.adjOut.get(cur.id) || [];
        for (let i = 0; i < outIds.length; i++) {
          const e = this.edges.get(outIds[i]);
          if (!e) continue;
          // 已被其他列车占用的站台/轨道加高权重，驱动火车自动分道进空站台！
          let cost = e.length;
          if (e.reservedBy && e.reservedBy !== trainId) {
            cost += e.isPlatform ? 420 : 120;
          }
          const nd = cur.d + cost;
          if (!dist.has(e.toId) || nd < dist.get(e.toId)) {
            dist.set(e.toId, nd);
            prevEdge.set(e.toId, e);
            queue.push({ id: e.toId, d: nd });
          }
        }
      }
      return null;
    }

    setShowLightFlow(visible) {
      this.showLightFlow = visible;
      this.edges.forEach((e) => {
        e.chevrons.forEach((c) => { c.visible = visible; });
      });
    }

    update(dt, elapsed) {
      if (!this.showLightFlow) return;
      const flowSpeed = 7.5; // 光轨箭标流动速度
      for (let i = 0; i < this.animatedChevrons.length; i++) {
        const chev = this.animatedChevrons[i];
        const edge = chev.userData.edge;
        const phase = (chev.userData.phase + (elapsed * flowSpeed) / Math.max(8, edge.length)) % 1.0;
        const pt = this.sampleEdgeAt(edge, phase * edge.length);
        chev.position.set(pt.pos.x, pt.pos.y + 0.28, pt.pos.z);
        chev.rotation.set(0, Math.atan2(pt.tan.x, pt.tan.z), 0);
      }
    }
  }

  window.SteamRail.RailNetwork = RailNetwork;
})();
