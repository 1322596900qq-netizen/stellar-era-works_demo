// 有向单向光轨网络 + 3D道砟/工字钢轨/枕木扣件/道岔转辙机/高柱闭塞信号机 + 跨水高架桥 & 穿山隧道洞门
window.SteamRail = window.SteamRail || {};

(function () {
  const CFG = window.SteamRail.CONFIG;
  const PAL = CFG.PALETTE;
  const lin = (hex) => window.SteamRail.linColor(hex);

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

  function smooth01(t) {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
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

      // 共享材质（全部经 linColor Linear 转换，低 DrawCall 兼容移动端）
      this.mats = {
        ballast: new THREE.MeshStandardMaterial({ color: lin(PAL.ballast), roughness: 0.96 }),
        ballastDark: new THREE.MeshStandardMaterial({ color: lin(PAL.ballastDark), roughness: 0.96 }),
        sleeper: new THREE.MeshStandardMaterial({ color: lin(PAL.sleeper), roughness: 0.9 }),
        tiePlate: new THREE.MeshStandardMaterial({ color: lin(0x2e343c), roughness: 0.55, metalness: 0.65 }),
        steel: new THREE.MeshStandardMaterial({ color: lin(PAL.steelRail), roughness: 0.42, metalness: 0.62 }),
        steelBright: new THREE.MeshStandardMaterial({ color: lin(PAL.steelBright), roughness: 0.25, metalness: 0.82 }),
        bridgeConcrete: new THREE.MeshStandardMaterial({ color: lin(PAL.bridgeConcrete), roughness: 0.85 }),
        bridgePier: new THREE.MeshStandardMaterial({ color: lin(0xa5a49c), roughness: 0.9 }),
        bridgeSteel: new THREE.MeshStandardMaterial({ color: lin(0x425262), roughness: 0.52, metalness: 0.45 }),
        tunnelStone: new THREE.MeshStandardMaterial({ color: lin(PAL.tunnelStone), roughness: 0.92 }),
        tunnelCoping: new THREE.MeshStandardMaterial({ color: lin(0xbab6ac), roughness: 0.88 }),
        tunnelBore: new THREE.MeshBasicMaterial({ color: 0x0b0e12, side: THREE.DoubleSide }),
        switchBox: new THREE.MeshStandardMaterial({ color: lin(0x4b5561), roughness: 0.6, metalness: 0.4 }),
        safetyYellow: new THREE.MeshStandardMaterial({ color: lin(PAL.safetyYellow), roughness: 0.65 }),
        lightCyan: new THREE.MeshBasicMaterial({ color: PAL.lightRailCyan, transparent: true, opacity: 0.86 }),
        lightAmber: new THREE.MeshBasicMaterial({ color: PAL.lightRailAmber, transparent: true, opacity: 0.86 }),
        nodeMarker: new THREE.MeshBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: 0.68 }),
        nodeSwitch: new THREE.MeshBasicMaterial({ color: 0xffcc4d, transparent: true, opacity: 0.88 }),
        signalPost: new THREE.MeshStandardMaterial({ color: lin(0x313840), roughness: 0.65, metalness: 0.35 }),
        signalBox: new THREE.MeshStandardMaterial({ color: lin(0x525d69), roughness: 0.72 }),
        signalHousing: new THREE.MeshStandardMaterial({ color: lin(0x1e2329), roughness: 0.55 }),
        signalGreenOn: new THREE.MeshBasicMaterial({ color: PAL.signalGreen }),
        signalGreenOff: new THREE.MeshStandardMaterial({ color: lin(0x163826), roughness: 0.5 }),
        signalRedOn: new THREE.MeshBasicMaterial({ color: PAL.signalRed }),
        signalRedOff: new THREE.MeshStandardMaterial({ color: lin(0x3f181d), roughness: 0.5 })
      };

      // 共享几何体（减少内存与创建开销）
      this.sharedGeos = {
        sleeper: new THREE.BoxGeometry(2.44, 0.13, 0.34),
        tiePlate: new THREE.BoxGeometry(0.30, 0.08, 0.38),
        chev: (() => {
          const g = new THREE.ConeGeometry(0.42, 1.15, 3);
          g.rotateX(Math.PI / 2);
          return g;
        })()
      };

      this.animatedChevrons = [];
    }

    addNode(x, z, opts = {}) {
      if (!opts.forceNew) {
        const existing = this.findNodeNear(x, z, opts.mergeRadius || 1.6);
        if (existing) return existing;
      }
      const id = opts.id || ('N' + this.nextNodeId++);
      const y = opts.y !== undefined ? opts.y : (this.terrain.getHeight(x, z) + CFG.RAIL_Y_OFFSET);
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
        role: opts.role || 'normal',
        isCustom: !!opts.isCustom,
        markerMesh: null,
        turnoutMesh: null
      };
      this.nodes.set(id, node);
      this.adjOut.set(id, []);
      this.adjIn.set(id, []);

      // 节点视觉小圆环（便于吸附连接与分叉）
      const ringGeo = new THREE.RingGeometry(0.62, 0.98, 16);
      ringGeo.rotateX(-Math.PI / 2);
      const ring = new THREE.Mesh(
        ringGeo,
        node.role === 'throat' ? this.mats.nodeSwitch : this.mats.nodeMarker
      );
      ring.position.set(x, y + 0.09, z);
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

    // 为分叉节点自动生成道岔尖轨护轨、辙叉垫板与电动转辙机
    refreshTurnoutNode(nodeId) {
      const node = this.nodes.get(nodeId);
      if (!node) return;
      const inDeg = (this.adjIn.get(nodeId) || []).length;
      const outDeg = (this.adjOut.get(nodeId) || []).length;
      const isTurnout = (inDeg >= 2 || outDeg >= 2 || node.role === 'throat') && node.role !== 'platform_west' && node.role !== 'platform_east';

      if (!isTurnout) {
        if (node.turnoutMesh) {
          this.rootGroup.remove(node.turnoutMesh);
          node.turnoutMesh = null;
        }
        return;
      }

      // 避免重复构建
      if (node.turnoutMesh) return;
      if (this.terrain.isWater(node.x, node.z)) return;

      const g = new THREE.Group();
      const yaw = node.hasDir ? Math.atan2(node.dirX, node.dirZ) : 0;
      g.position.set(node.x, node.y, node.z);
      g.rotation.y = yaw;

      // 1. 辙叉与尖轨钢垫板（横卧双轨之间）
      const frogBase = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.06, 2.2), this.mats.tiePlate);
      frogBase.position.set(0, 0.03, 0);
      g.add(frogBase);

      // 左右护轨（钢制导轨条）
      [-0.58, 0.58].forEach((gx) => {
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 2.1), this.mats.steelBright);
        guard.position.set(gx, 0.11, 0);
        g.add(guard);
      });

      // 交叉尖轨（V形钢轨心轨）
      [-0.14, 0.14].forEach((ang, idx) => {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 2.0), this.mats.steelBright);
        blade.position.set(idx === 0 ? -0.22 : 0.22, 0.11, 0.1);
        blade.rotation.y = ang;
        g.add(blade);
      });

      // 2. 轨旁电动道岔转辙机（Point Machine）+ 拉杆 + 方向表示灯笼
      const side = 1; // 右侧
      const pmBase = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 1.35), this.mats.bridgeConcrete);
      pmBase.position.set(side * 2.05, -0.02, 0);
      g.add(pmBase);

      const pmBody = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.56, 1.12), this.mats.switchBox);
      pmBody.position.set(side * 2.05, 0.32, 0);
      pmBody.castShadow = true;
      g.add(pmBody);

      const pmStripe = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.14, 0.92), this.mats.safetyYellow);
      pmStripe.position.set(side * 2.05, 0.54, 0);
      g.add(pmStripe);

      // 金属密贴拉杆（连接转辙机与道岔尖轨）
      [-0.25, 0.25].forEach((rz) => {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.45, 6), this.mats.steelBright);
        rod.rotation.z = Math.PI / 2;
        rod.position.set(side * 1.15, 0.12, rz);
        g.add(rod);
      });

      // 道岔表示器标杆与发光灯笼
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.35, 6), this.mats.signalPost);
      mast.position.set(side * 2.15, 0.78, -0.35);
      g.add(mast);

      const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), this.mats.nodeSwitch);
      lantern.position.set(side * 2.15, 1.48, -0.35);
      g.add(lantern);

      this.rootGroup.add(g);
      node.turnoutMesh = g;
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

      const dirChord = chord.clone().normalize();
      const handle = Math.min(dist * 0.36, 30);

      let t0 = tangentStart ? tangentStart.clone().setY(0).normalize() : null;
      let t3 = tangentEnd ? tangentEnd.clone().setY(0).normalize() : null;

      if (t0 && t0.dot(dirChord) < -0.15) t0.negate();
      if (t3 && t3.dot(dirChord) < -0.15) t3.negate();

      const perp = new THREE.Vector3(-dirChord.z, 0, dirChord.x);
      if (!t0 && !t3) {
        const bias = bendBias === 0 ? 0.36 : bendBias * 0.45;
        const p1 = p0.clone().lerp(p3, 0.33).addScaledVector(perp, dist * bias);
        const p2 = p0.clone().lerp(p3, 0.67).addScaledVector(perp, dist * bias);
        return { p0: p0.clone(), p1, p2, p3: p3.clone() };
      }

      if (!t0) {
        t0 = dirChord.clone().multiplyScalar(2 * dirChord.dot(t3)).sub(t3).normalize();
      }
      if (!t3) {
        t3 = dirChord.clone().multiplyScalar(2 * dirChord.dot(t0)).sub(t0).normalize();
      }

      const p1 = p0.clone().addScaledVector(t0, handle);
      const p2 = p3.clone().addScaledVector(t3, -handle);

      if (bendBias !== 0) {
        p1.addScaledVector(perp, dist * 0.14 * bendBias);
        p2.addScaledVector(perp, dist * 0.14 * bendBias);
      }

      return { p0: p0.clone(), p1, p2, p3: p3.clone() };
    }

    // 计算考虑桥隧自动高程的纵向剖面（返回每个采样点的 railY、structType: 'ground'|'bridge'|'tunnel'）
    computeProfileSamples(p0, p1, p2, p3, rawSteps, allowStructures) {
      const raw = [];
      const tmp = new THREE.Vector3();
      const d1 = new THREE.Vector3();
      let accHoriz = 0;

      for (let i = 0; i <= rawSteps; i++) {
        const t = i / rawSteps;
        evalBezier(p0, p1, p2, p3, t, tmp);
        evalBezierDeriv1(p0, p1, p2, p3, t, d1);
        const th = this.terrain.getHeight(tmp.x, tmp.z);
        const tan = new THREE.Vector3(d1.x, 0, d1.z);
        if (tan.lengthSq() < 1e-6) tan.subVectors(p3, p0).setY(0);
        tan.normalize();
        if (i > 0) {
          accHoriz += Math.hypot(tmp.x - raw[i - 1].x, tmp.z - raw[i - 1].z);
        }
        raw.push({
          x: tmp.x,
          z: tmp.z,
          terrainY: th,
          railY: th + CFG.RAIL_Y_OFFSET,
          tan,
          horizS: accHoriz,
          structType: 'ground'
        });
      }

      if (!allowStructures) {
        return raw;
      }

      const totalH = Math.max(0.01, accHoriz);
      const yStart = Math.max(this.terrain.waterLevel + 1.8, raw[0].terrainY) + CFG.RAIL_Y_OFFSET;
      const yEnd = Math.max(this.terrain.waterLevel + 1.8, raw[raw.length - 1].terrainY) + CFG.RAIL_Y_OFFSET;

      // 1) 识别水域跨桥区（水面以下或岸边 0.65m 以内）
      const waterMask = raw.map((r) => r.terrainY <= CFG.WATER_LEVEL + 0.65);
      const hasWater = waterMask.some(Boolean);

      if (hasWater) {
        // 找到连续水域区间并平滑抬升至高架桥面标高
        const bridgeY = CFG.BRIDGE_DECK_Y;
        const rampDist = 18.0;
        for (let i = 0; i < raw.length; i++) {
          if (waterMask[i]) {
            raw[i].structType = 'bridge';
            raw[i].railY = bridgeY;
          } else {
            // 计算到最近水域点的弧长距离，做平滑引桥坡道
            let minD = Infinity;
            for (let j = 0; j < raw.length; j++) {
              if (!waterMask[j]) continue;
              const d = Math.abs(raw[i].horizS - raw[j].horizS);
              if (d < minD) minD = d;
            }
            if (minD < rampDist) {
              const w = smooth01(1 - minD / rampDist);
              const groundY = raw[i].terrainY + CFG.RAIL_Y_OFFSET;
              raw[i].railY = groundY * (1 - w) + bridgeY * w;
              if (minD < 3.6) raw[i].structType = 'bridge';
            }
          }
        }
      }

      // 2) 识别山脉穿山隧道区（地表明显高于起终点平滑线）
      const tunnelMask = new Array(raw.length).fill(false);
      for (let i = 1; i < raw.length - 1; i++) {
        if (raw[i].structType === 'bridge') continue;
        const f = raw[i].horizS / totalH;
        const baseGradeY = yStart * (1 - f) + yEnd * f;
        if (raw[i].terrainY - baseGradeY >= CFG.TUNNEL_COVER_MIN) {
          tunnelMask[i] = true;
        }
      }

      // 合并相近隧道段并设置平滑贯穿坡度
      let i = 0;
      while (i < raw.length) {
        if (!tunnelMask[i]) { i++; continue; }
        let j = i;
        while (j + 1 < raw.length && tunnelMask[j + 1]) j++;
        // 至少包含 3 个采样点才视为真实隧道
        if (j - i >= 2) {
          const iEnter = Math.max(0, i - 1);
          const iExit = Math.min(raw.length - 1, j + 1);
          const enterY = Math.min(raw[iEnter].terrainY, yStart + 3.2) + CFG.RAIL_Y_OFFSET;
          const exitY = Math.min(raw[iExit].terrainY, yEnd + 3.2) + CFG.RAIL_Y_OFFSET;
          const s0 = raw[iEnter].horizS;
          const s1 = raw[iExit].horizS;
          const span = Math.max(0.1, s1 - s0);
          for (let k = i; k <= j; k++) {
            const u = (raw[k].horizS - s0) / span;
            raw[k].railY = enterY * (1 - u) + exitY * u;
            raw[k].structType = 'tunnel';
          }
          // 洞口外侧 8m 路堑平滑过渡
          for (let k = iEnter; k >= 0 && raw[iEnter].horizS - raw[k].horizS < 9.0; k--) {
            if (raw[k].structType === 'ground') {
              const w = smooth01(1 - (raw[iEnter].horizS - raw[k].horizS) / 9.0);
              raw[k].railY = (raw[k].terrainY + CFG.RAIL_Y_OFFSET) * (1 - w) + enterY * w;
            }
          }
          for (let k = iExit; k < raw.length && raw[k].horizS - raw[iExit].horizS < 9.0; k++) {
            if (raw[k].structType === 'ground') {
              const w = smooth01(1 - (raw[k].horizS - raw[iExit].horizS) / 9.0);
              raw[k].railY = (raw[k].terrainY + CFG.RAIL_Y_OFFSET) * (1 - w) + exitY * w;
            }
          }
        }
        i = j + 1;
      }

      return raw;
    }

    // 现实铁路铺设约束检查（支持「自由光轨」严避障 与「RailSketch」自动桥隧体检双模式）
    validateBezier(p0, p1, p2, p3, opts = {}) {
      const mode = opts.mode || 'curve';
      const allowStructures = !!opts.allowStructures;
      const steps = 32;
      const profile = this.computeProfileSamples(p0, p1, p2, p3, steps, allowStructures);

      const pts = [];
      let totalLen = 0;
      let bridgeLen = 0;
      let tunnelLen = 0;
      let minRadius = Infinity;
      let maxGrade = 0;
      let hitWater = false;
      let hitMountain = false;

      const d1 = new THREE.Vector3();
      const d2 = new THREE.Vector3();
      let prev = null;

      for (let i = 0; i < profile.length; i++) {
        const pr = profile[i];
        const cur = new THREE.Vector3(pr.x, pr.railY, pr.z);
        cur.structType = pr.structType;

        if (!allowStructures) {
          if (this.terrain.isWater(cur.x, cur.z)) hitWater = true;
          if (pr.terrainY > 12.2) hitMountain = true;
        }

        if (prev) {
          const ds = Math.hypot(cur.x - prev.x, cur.z - prev.z);
          totalLen += ds;
          if (pr.structType === 'bridge') bridgeLen += ds;
          if (pr.structType === 'tunnel') tunnelLen += ds;
          if (ds > 0.001) {
            const grade = Math.abs(cur.y - prev.y) / ds;
            if (grade > maxGrade) maxGrade = grade;
          }
        }
        prev = cur;
        pts.push(cur);

        if (mode !== 'straight') {
          const t = i / steps;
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
      const maxLenLimit = allowStructures ? 220.0 : CFG.MAX_SEGMENT_LEN;
      if (totalLen > maxLenLimit && !opts.ignoreMaxLen) {
        reasons.push(`单段过长 (${totalLen.toFixed(0)}m > ${maxLenLimit}m，请分段铺设)`);
      }
      if (hitWater && !opts.ignoreTerrain && !allowStructures) {
        reasons.push('湖泊水域不可直铺，请切「RailSketch 桥隧」或弯轨绕湖');
      }
      if (hitMountain && !opts.ignoreTerrain && !allowStructures) {
        reasons.push('山脉陡崖阻碍，请切「RailSketch 桥隧」自动穿山');
      }
      const gradeLimit = allowStructures ? 0.14 : CFG.MAX_GRADE;
      if (maxGrade > gradeLimit && !opts.ignoreTerrain) {
        reasons.push(`坡度过陡 (${(maxGrade * 100).toFixed(1)}% > ${(gradeLimit * 100).toFixed(1)}%)`);
      }
      const radiusLimit = allowStructures ? 18.0 : CFG.MIN_CURVE_RADIUS;
      if (minRadius < radiusLimit && !opts.ignoreRadius) {
        reasons.push(`转弯半径过急 (R=${minRadius.toFixed(1)}m < ${radiusLimit}m)`);
      }
      if (mode === 'straight' && straightDeflectDeg > CFG.MAX_STRAIGHT_DEFLECT_DEG && !opts.ignoreDeflect) {
        reasons.push(`直轨折角 ${straightDeflectDeg.toFixed(0)}° 过大，请切「弯轨」`);
      }

      const groundLen = Math.max(0, totalLen - bridgeLen - tunnelLen);
      const costK = Math.round(groundLen * 0.8 + bridgeLen * 3.6 + tunnelLen * 5.2);

      return {
        valid: reasons.length === 0,
        reasons,
        length: totalLen,
        bridgeLen,
        tunnelLen,
        costK,
        minRadius,
        maxGrade,
        points: pts
      };
    }

    // 创建一条单向光轨边（支持自动跨水高架桥 & 穿山隧道洞门）
    addEdge(fromNode, toNode, ctrl, opts = {}) {
      const id = 'E' + this.nextEdgeId++;
      const p0 = new THREE.Vector3(fromNode.x, 0, fromNode.z);
      const p3 = new THREE.Vector3(toNode.x, 0, toNode.z);
      const p1 = ctrl.p1.clone();
      const p2 = ctrl.p2.clone();

      const approxLen = p0.distanceTo(p3);
      const rawSteps = Math.max(20, Math.ceil(approxLen / 1.35));
      const allowStructures = !!opts.allowStructures;
      const profile = this.computeProfileSamples(p0, p1, p2, p3, rawSteps, allowStructures);

      const samples = [];
      let accLen = 0;
      let bridgeLen = 0;
      let tunnelLen = 0;
      let prevPos = null;

      for (let i = 0; i < profile.length; i++) {
        const pr = profile[i];
        const pos = new THREE.Vector3(pr.x, pr.railY, pr.z);
        if (prevPos) {
          const ds = pos.distanceTo(prevPos);
          accLen += ds;
          if (pr.structType === 'bridge') bridgeLen += ds;
          if (pr.structType === 'tunnel') tunnelLen += ds;
        }
        prevPos = pos;
        samples.push({
          pos,
          tan: pr.tan,
          s: accLen,
          structType: pr.structType,
          terrainY: pr.terrainY
        });
      }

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
        bridgeLen,
        tunnelLen,
        hasBridge: bridgeLen > 3.5,
        hasTunnel: tunnelLen > 3.5,
        allowStructures,
        oneWay: true,
        isCustom: !!opts.isCustom,
        isPlatform: !!opts.isPlatform,
        isThroatFan: !!opts.isThroatFan,
        stationId: opts.stationId || null,
        platformIdx: opts.platformIdx !== undefined ? opts.platformIdx : -1,
        platformKey: opts.platformKey || null,
        skipMesh: !!opts.skipMesh,
        lightColor: opts.lightColor || 'cyan',
        reservedBy: null,
        meshGroup: null,
        signalGreenMesh: null,
        signalRedMesh: null,
        chevrons: []
      };

      this.edges.set(id, edge);
      this.adjOut.get(fromNode.id).push(id);
      this.adjIn.get(toNode.id).push(id);

      if (!edge.skipMesh) this.buildEdgeMesh(edge);

      // 动态更新端点道岔硬件（转辙机 + 护轨辙叉）
      this.refreshTurnoutNode(fromNode.id);
      this.refreshTurnoutNode(toNode.id);

      return edge;
    }

    sampleEdgeAt(edge, dist) {
      const sArr = edge.samples;
      if (dist <= 0) return { pos: sArr[0].pos.clone(), tan: sArr[0].tan.clone(), structType: sArr[0].structType };
      if (dist >= edge.length) {
        const last = sArr[sArr.length - 1];
        return { pos: last.pos.clone(), tan: last.tan.clone(), structType: last.structType };
      }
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
      return { pos, tan, structType: f < 0.5 ? a.structType : b.structType };
    }

    // 沿采样点子区间生成 3D 截面扫掠网格（通用构建：梯形道砟 / 立体钢轨 / 桥梁箱梁）
    buildSweptProfile(samples, startIdx, endIdx, profilePts, mat, castShadow = false) {
      const ringN = profilePts.length; // [{ l, y }]
      const verts = [];
      const indices = [];
      let row = 0;

      for (let i = startIdx; i <= endIdx; i++) {
        const { pos, tan } = samples[i];
        const nx = -tan.z;
        const nz = tan.x;
        for (let p = 0; p < ringN; p++) {
          const lat = profilePts[p].l;
          const dy = profilePts[p].y;
          verts.push(pos.x + nx * lat, pos.y + dy, pos.z + nz * lat);
        }
        if (i < endIdx) {
          const b = row * ringN;
          const n = (row + 1) * ringN;
          for (let p = 0; p < ringN - 1; p++) {
            indices.push(b + p, b + p + 1, n + p, b + p + 1, n + p + 1, n + p);
          }
        }
        row++;
      }

      if (indices.length === 0) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      g.setIndex(indices);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      m.castShadow = castShadow;
      return m;
    }

    // 生成精细高柱闭塞信号机（混凝土基础 + 铁梯 + 继电器箱 + 双灯位遮阳帽）
    buildBlockSignal(pt) {
      const rx = -pt.tan.z;
      const rz = pt.tan.x;
      const g = new THREE.Group();
      g.position.set(pt.pos.x + rx * 2.25, pt.pos.y - 0.1, pt.pos.z + rz * 2.25);
      // 朝向来车方向 (-tan)
      g.rotation.y = Math.atan2(-pt.tan.x, -pt.tan.z);

      // 混凝土机座 + 继电器设备箱
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.32, 0.68), this.mats.bridgeConcrete);
      base.position.y = 0.12;
      g.add(base);

      const relay = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.72, 0.36), this.mats.signalBox);
      relay.position.set(0.36, 0.56, -0.05);
      relay.castShadow = true;
      g.add(relay);

      // 主钢柱
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.105, 3.6, 8), this.mats.signalPost);
      pole.position.y = 1.95;
      pole.castShadow = true;
      g.add(pole);

      // 背侧攀爬铁梯（双立杆 + 横档）
      [-0.14, 0.14].forEach((lx) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 3.1, 0.035), this.mats.signalPost);
        rail.position.set(lx, 1.75, -0.18);
        g.add(rail);
      });
      for (let ry = 0.6; ry <= 3.0; ry += 0.45) {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.03), this.mats.signalPost);
        rung.position.set(0, ry, -0.18);
        g.add(rung);
      }

      // 信号机构背板 + 黑色长圆灯箱
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.18, 0.34), this.mats.signalHousing);
      head.position.set(0, 3.35, 0.08);
      head.castShadow = true;
      g.add(head);

      // 上红灯位 + 下绿灯位（带独立遮阳帽）
      const hoodGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.24, 8, 1, true, -Math.PI * 0.55, Math.PI * 1.1);
      hoodGeo.rotateX(Math.PI / 2);

      const redHood = new THREE.Mesh(hoodGeo, this.mats.signalHousing);
      redHood.position.set(0, 3.64, 0.30);
      const greenHood = new THREE.Mesh(hoodGeo, this.mats.signalHousing);
      greenHood.position.set(0, 3.08, 0.30);
      g.add(redHood, greenHood);

      const lensGeo = new THREE.SphereGeometry(0.155, 8, 8);
      const redLamp = new THREE.Mesh(lensGeo, this.mats.signalRedOff);
      redLamp.position.set(0, 3.62, 0.24);
      const greenLamp = new THREE.Mesh(lensGeo, this.mats.signalGreenOn);
      greenLamp.position.set(0, 3.06, 0.24);
      g.add(redLamp, greenLamp);

      return { group: g, redLamp, greenLamp };
    }

    // 构建跨水高架桥 3D 结构（箱梁、墩台、钢护栏、岸台桥头堡）
    buildBridgeSpan(group, samples, sIdx, eIdx) {
      // 1. 混凝土梯形箱梁截面（梁顶宽 3.8m、梁底宽 2.2m、梁高 1.15m）
      const boxProfile = [
        { l: -1.92, y: -0.08 },
        { l:  1.92, y: -0.08 },
        { l:  1.92, y: -0.34 },
        { l:  1.18, y: -1.18 },
        { l: -1.18, y: -1.18 },
        { l: -1.92, y: -0.34 },
        { l: -1.92, y: -0.08 }
      ];
      const deck = this.buildSweptProfile(samples, sIdx, eIdx, boxProfile, this.mats.bridgeConcrete, true);
      if (deck) group.add(deck);

      // 2. 两侧混凝土防撞边梁 + 钢桁护栏扶手
      [-1.84, 1.84].forEach((side) => {
        const curbProfile = [
          { l: side - 0.16, y: -0.08 },
          { l: side - 0.16, y: 0.34 },
          { l: side + 0.16, y: 0.34 },
          { l: side + 0.16, y: -0.08 }
        ];
        const curb = this.buildSweptProfile(samples, sIdx, eIdx, curbProfile, this.mats.bridgePier, false);
        if (curb) group.add(curb);

        // 双层钢护栏横杆
        [0.72, 1.12].forEach((ry) => {
          const railProf = [
            { l: side - 0.05, y: ry },
            { l: side + 0.05, y: ry },
            { l: side + 0.05, y: ry + 0.08 },
            { l: side - 0.05, y: ry + 0.08 }
          ];
          const hr = this.buildSweptProfile(samples, sIdx, eIdx, railProf, this.mats.bridgeSteel, false);
          if (hr) group.add(hr);
        });
      });

      // 3. 护栏立柱（InstancedMesh 高性能渲染）
      const postPts = [];
      let lastPostS = -999;
      for (let i = sIdx; i <= eIdx; i++) {
        if (samples[i].s - lastPostS >= 3.4 || i === sIdx || i === eIdx) {
          postPts.push(samples[i]);
          lastPostS = samples[i].s;
        }
      }
      if (postPts.length > 0) {
        const postGeo = new THREE.BoxGeometry(0.11, 0.92, 0.11);
        const posts = new THREE.InstancedMesh(postGeo, this.mats.bridgeSteel, postPts.length * 2);
        const dummy = new THREE.Object3D();
        let pIdx = 0;
        postPts.forEach((sp) => {
          const nx = -sp.tan.z;
          const nz = sp.tan.x;
          const yaw = Math.atan2(sp.tan.x, sp.tan.z);
          [-1.84, 1.84].forEach((side) => {
            dummy.position.set(sp.pos.x + nx * side, sp.pos.y + 0.72, sp.pos.z + nz * side);
            dummy.rotation.set(0, yaw, 0);
            dummy.updateMatrix();
            posts.setMatrixAt(pIdx++, dummy.matrix);
          });
        });
        group.add(posts);
      }

      // 4. 水下基础 + 锥形桥墩柱 + 盖梁（每 ~16.5m 设一墩）
      const spanLen = samples[eIdx].s - samples[sIdx].s;
      const pierCount = Math.max(1, Math.floor(spanLen / CFG.BRIDGE_PIER_STEP));
      for (let k = 1; k <= pierCount; k++) {
        const targetS = samples[sIdx].s + (spanLen * k) / (pierCount + 1);
        // 找最近采样点
        let best = samples[sIdx];
        let bestD = Infinity;
        for (let i = sIdx; i <= eIdx; i++) {
          const d = Math.abs(samples[i].s - targetS);
          if (d < bestD) { bestD = d; best = samples[i]; }
        }
        const pg = new THREE.Group();
        pg.position.set(best.pos.x, best.pos.y - 1.15, best.pos.z);
        pg.rotation.y = Math.atan2(best.tan.x, best.tan.z);

        // 盖梁 (Hammerhead Pier Cap)
        const cap = new THREE.Mesh(new THREE.BoxGeometry(3.75, 0.72, 1.38), this.mats.bridgeConcrete);
        cap.position.y = -0.32;
        cap.castShadow = true;
        pg.add(cap);

        // 桥墩主柱（双排圆角立柱直达水底）
        const pierH = Math.max(5.0, best.pos.y + 5.8);
        [-0.95, 0.95].forEach((px) => {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.58, pierH, 8), this.mats.bridgePier);
          col.position.set(px, -0.65 - pierH * 0.5, 0);
          col.castShadow = true;
          pg.add(col);
        });

        // 水线承台基础
        const foot = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.1, 1.85), this.mats.bridgePier);
        foot.position.set(0, -best.pos.y + 0.55, 0);
        pg.add(foot);

        group.add(pg);
      }

      // 5. 两端石砌桥台 (Abutments)
      [samples[sIdx], samples[eIdx]].forEach((sp, endIdx) => {
        const ab = new THREE.Group();
        ab.position.set(sp.pos.x, sp.pos.y - 0.1, sp.pos.z);
        ab.rotation.y = Math.atan2(sp.tan.x, sp.tan.z) + (endIdx === 1 ? Math.PI : 0);

        const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.6, 2.6), this.mats.tunnelStone);
        body.position.set(0, -2.35, -0.9);
        body.castShadow = true;
        ab.add(body);

        // 桥头石墩装饰柱
        [-2.05, 2.05].forEach((px) => {
          const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.55, 0.62), this.mats.tunnelCoping);
          pillar.position.set(px, 0.68, 0);
          ab.add(pillar);
        });
        group.add(ab);
      });
    }

    // 构建穿山隧道拱形石砌洞门（拱圈、拱顶石、八字翼墙、深黑拱形内衬）
    // 局部约定：+Z 朝向山体外侧开放线路，-Z 深入山体内部
    buildTunnelPortal(group, sample, isExitPortal) {
      const g = new THREE.Group();
      g.position.set(sample.pos.x, sample.pos.y, sample.pos.z);
      // 入口(isExitPortal=false)向外方向为 -tan；出口(isExitPortal=true)向外方向为 +tan
      const outX = isExitPortal ? sample.tan.x : -sample.tan.x;
      const outZ = isExitPortal ? sample.tan.z : -sample.tan.z;
      g.rotation.y = Math.atan2(outX, outZ);

      // 1. 外拱门洞口石墙（带马蹄拱开口的 ExtrudeGeometry，从 z=-2.2 伸到 z=0）
      const portalShape = new THREE.Shape();
      portalShape.moveTo(-3.65, -0.5);
      portalShape.lineTo(3.65, -0.5);
      portalShape.lineTo(3.35, 5.4);
      portalShape.lineTo(-3.35, 5.4);
      portalShape.closePath();

      const hole = new THREE.Path();
      hole.moveTo(-2.15, -0.5);
      hole.lineTo(-2.15, 2.35);
      hole.absarc(0, 2.35, 2.15, Math.PI, 0, true);
      hole.lineTo(2.15, -0.5);
      hole.closePath();
      portalShape.holes.push(hole);

      const wallGeo = new THREE.ExtrudeGeometry(portalShape, { depth: 2.2, bevelEnabled: false });
      wallGeo.translate(0, 0, -2.2);
      const wall = new THREE.Mesh(wallGeo, this.mats.tunnelStone);
      wall.castShadow = true;
      wall.receiveShadow = true;
      g.add(wall);

      // 2. 顶部石质女儿墙帽石
      const coping = new THREE.Mesh(new THREE.BoxGeometry(7.1, 0.5, 2.55), this.mats.tunnelCoping);
      coping.position.set(0, 5.6, -1.05);
      coping.castShadow = true;
      g.add(coping);

      // 3. 拱圈凸出券石环 + 顶部拱心石 (Keystone，紧贴外立面 z=+0.08)
      const archRing = new THREE.Mesh(
        new THREE.TorusGeometry(2.26, 0.24, 6, 16, Math.PI),
        this.mats.tunnelCoping
      );
      archRing.position.set(0, 2.35, 0.08);
      g.add(archRing);

      const keystone = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.85, 0.52), this.mats.tunnelCoping);
      keystone.position.set(0, 4.66, 0.14);
      g.add(keystone);

      // 4. 两侧斜向外扩八字挡土翼墙（沿 +Z 护住路堑边坡）
      [-1, 1].forEach((side) => {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.85, 3.6, 3.0), this.mats.tunnelStone);
        wing.position.set(side * 3.85, 1.45, 1.05);
        wing.rotation.y = side * -0.34;
        wing.castShadow = true;
        g.add(wing);
      });

      // 5. 深黑拱形隧道洞口内衬（严格按同款马蹄拱截面沿 -Z 深入山体内部，零外露穿帮）
      const boreShape = new THREE.Shape();
      boreShape.moveTo(-2.12, -0.4);
      boreShape.lineTo(-2.12, 2.35);
      boreShape.absarc(0, 2.35, 2.12, Math.PI, 0, true);
      boreShape.lineTo(2.12, -0.4);
      boreShape.closePath();
      const boreGeo = new THREE.ExtrudeGeometry(boreShape, { depth: 3.6, bevelEnabled: false });
      boreGeo.translate(0, 0, -4.1);
      const bore = new THREE.Mesh(boreGeo, this.mats.tunnelBore);
      g.add(bore);

      group.add(g);
    }

    // 生成 3D 梯形道砟、双立体工字钢轨、枕木扣件、单向发光导轨、闭塞信号机、高架桥与隧道洞门
    buildEdgeMesh(edge) {
      const group = new THREE.Group();
      group.userData = { edgeId: edge.id, isCustom: edge.isCustom };

      const samples = edge.samples;
      const halfGauge = CFG.TRACK_GAUGE * 0.5;

      // 1. 按 structType 切分区间分别渲染道砟 / 高架桥 / 隧道洞门
      let segStart = 0;
      while (segStart < samples.length - 1) {
        const st = samples[segStart].structType;
        let segEnd = segStart + 1;
        while (segEnd < samples.length - 1 && samples[segEnd].structType === st) {
          segEnd++;
        }

        if (st === 'ground') {
          // 梯形碎石道砟路基（真实路肩放坡）
          const ballastProf = [
            { l: -1.86, y: -0.34 },
            { l: -1.26, y: -0.05 },
            { l:  1.26, y: -0.05 },
            { l:  1.86, y: -0.34 }
          ];
          const bMesh = this.buildSweptProfile(samples, segStart, segEnd, ballastProf, this.mats.ballast, false);
          if (bMesh) group.add(bMesh);
        } else if (st === 'bridge') {
          // 跨水高架桥（箱梁 + 护栏 + 桥墩 + 岸台）
          this.buildBridgeSpan(group, samples, segStart, segEnd);
          // 桥面浅道砟床
          const deckBed = this.buildSweptProfile(samples, segStart, segEnd, [
            { l: -1.35, y: -0.08 },
            { l:  1.35, y: -0.08 }
          ], this.mats.ballastDark, false);
          if (deckBed) group.add(deckBed);
        } else if (st === 'tunnel') {
          // 穿山隧道：两端自动竖起拱形石砌洞门
          this.buildTunnelPortal(group, samples[segStart], false);
          this.buildTunnelPortal(group, samples[segEnd], true);
        }

        segStart = segEnd;
      }

      // 2. 立体双工字钢轨（轨腰暗钢 + 轨顶抛光亮钢，光照下清晰反光）
      [-halfGauge, halfGauge].forEach((lat) => {
        const railWeb = [
          { l: lat - 0.11, y: 0.02 },
          { l: lat - 0.08, y: 0.17 },
          { l: lat + 0.08, y: 0.17 },
          { l: lat + 0.11, y: 0.02 }
        ];
        const mWeb = this.buildSweptProfile(samples, 0, samples.length - 1, railWeb, this.mats.steel, false);
        if (mWeb) group.add(mWeb);

        const railHead = [
          { l: lat - 0.085, y: 0.175 },
          { l: lat + 0.085, y: 0.175 }
        ];
        const mHead = this.buildSweptProfile(samples, 0, samples.length - 1, railHead, this.mats.steelBright, false);
        if (mHead) group.add(mHead);
      });

      // 3. 单向光轨中央发光引导条
      const lightMat = edge.lightColor === 'amber' ? this.mats.lightAmber : this.mats.lightCyan;
      const lightStrip = this.buildSweptProfile(samples, 0, samples.length - 1, [
        { l: -0.12, y: 0.13 },
        { l:  0.12, y: 0.13 }
      ], lightMat, false);
      if (lightStrip) {
        lightStrip.name = 'LightStrip';
        group.add(lightStrip);
      }

      // 4. 枕木 + 铁质扣件垫板（InstancedMesh 批处理）
      const sleeperSpacing = 1.5;
      const rawCount = Math.max(2, Math.floor(edge.length / sleeperSpacing));
      const validPts = [];
      for (let i = 0; i < rawCount; i++) {
        const s = (i + 0.5) * (edge.length / rawCount);
        const pt = this.sampleEdgeAt(edge, s);
        if (pt.structType !== 'tunnel') validPts.push(pt);
      }
      if (validPts.length > 0) {
        const sleepers = new THREE.InstancedMesh(this.sharedGeos.sleeper, this.mats.sleeper, validPts.length);
        const plates = new THREE.InstancedMesh(this.sharedGeos.tiePlate, this.mats.tiePlate, validPts.length * 2);
        const dummy = new THREE.Object3D();
        let plIdx = 0;
        for (let i = 0; i < validPts.length; i++) {
          const pt = validPts[i];
          const yaw = Math.atan2(pt.tan.x, pt.tan.z);
          dummy.position.set(pt.pos.x, pt.pos.y - 0.01, pt.pos.z);
          dummy.rotation.set(0, yaw, 0);
          dummy.updateMatrix();
          sleepers.setMatrixAt(i, dummy.matrix);

          const nx = -pt.tan.z;
          const nz = pt.tan.x;
          dummy.position.set(pt.pos.x - nx * halfGauge, pt.pos.y + 0.05, pt.pos.z - nz * halfGauge);
          dummy.updateMatrix();
          plates.setMatrixAt(plIdx++, dummy.matrix);

          dummy.position.set(pt.pos.x + nx * halfGauge, pt.pos.y + 0.05, pt.pos.z + nz * halfGauge);
          dummy.updateMatrix();
          plates.setMatrixAt(plIdx++, dummy.matrix);
        }
        group.add(sleepers, plates);
      }

      // 5. 动态流动的单向光轨箭头
      const chevCount = Math.max(1, Math.floor(edge.length / 13));
      for (let i = 0; i < chevCount; i++) {
        const chev = new THREE.Mesh(this.sharedGeos.chev, lightMat);
        chev.userData = { edge, phase: i / chevCount };
        chev.visible = this.showLightFlow;
        group.add(chev);
        edge.chevrons.push(chev);
        this.animatedChevrons.push(chev);
      }

      // 6. 高柱闭塞信号机（非站台内部边且非咽喉密集分叉内部边）
      if (!edge.isPlatform && !edge.isThroatFan && edge.length > 16) {
        const pt = this.sampleEdgeAt(edge, Math.min(5.2, edge.length * 0.22));
        if (pt.structType === 'ground') {
          const sig = this.buildBlockSignal(pt);
          group.add(sig.group);
          edge.signalGreenMesh = sig.greenLamp;
          edge.signalRedMesh = sig.redLamp;
        }
      }

      edge.meshGroup = group;
      this.rootGroup.add(group);
    }

    setEdgeReserved(edgeId, trainId) {
      const edge = this.edges.get(edgeId);
      if (!edge) return;
      edge.reservedBy = trainId;
      if (edge.signalGreenMesh && edge.signalRedMesh) {
        edge.signalRedMesh.material = trainId ? this.mats.signalRedOn : this.mats.signalRedOff;
        edge.signalGreenMesh.material = trainId ? this.mats.signalGreenOff : this.mats.signalGreenOn;
      }
      if (edge.platformKey) {
        this.edges.forEach((other) => {
          if (other !== edge && other.platformKey === edge.platformKey) {
            other.reservedBy = trainId;
          }
        });
      }
    }

    // 内部强制移除任意边（用于车站股道动态扩容重编排）
    removeEdgeForce(edgeId) {
      const edge = this.edges.get(edgeId);
      if (!edge) return false;
      if (edge.meshGroup) this.rootGroup.remove(edge.meshGroup);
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

    // 内部强制移除孤立节点（用于车站股道动态扩容清理）
    removeNodeForce(nodeId) {
      const node = this.nodes.get(nodeId);
      if (!node) return;
      if (node.markerMesh) this.rootGroup.remove(node.markerMesh);
      if (node.turnoutMesh) this.rootGroup.remove(node.turnoutMesh);
      this.adjOut.delete(nodeId);
      this.adjIn.delete(nodeId);
      this.nodes.delete(nodeId);
    }

    removeEdge(edgeId) {
      const edge = this.edges.get(edgeId);
      if (!edge || !edge.isCustom) return false;
      return this.removeEdgeForce(edgeId);
    }

    clearCustomEdges() {
      const toRemove = [];
      this.edges.forEach((e) => {
        if (e.isCustom) toRemove.push(e.id);
      });
      toRemove.forEach((id) => this.removeEdgeForce(id));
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
      const flowSpeed = 7.5;
      for (let i = 0; i < this.animatedChevrons.length; i++) {
        const chev = this.animatedChevrons[i];
        const edge = chev.userData.edge;
        const phase = (chev.userData.phase + (elapsed * flowSpeed) / Math.max(8, edge.length)) % 1.0;
        const pt = this.sampleEdgeAt(edge, phase * edge.length);
        if (pt.structType === 'tunnel') {
          chev.visible = false;
        } else {
          chev.visible = true;
          chev.position.set(pt.pos.x, pt.pos.y + 0.30, pt.pos.z);
          chev.rotation.set(0, Math.atan2(pt.tan.x, pt.tan.z), 0);
        }
      }
    }
  }

  window.SteamRail.RailNetwork = RailNetwork;
})();
