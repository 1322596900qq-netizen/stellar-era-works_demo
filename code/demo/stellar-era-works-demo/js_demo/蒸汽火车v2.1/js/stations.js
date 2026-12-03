// 4座多车道车站（含站台、仓库、货箱可视化、6车道总站喉区分叉）与初始示范路网
window.SteamRail = window.SteamRail || {};

(function () {
  const CFG = window.SteamRail.CONFIG;
  const PAL = CFG.PALETTE;

  // 创建悬浮车站名牌（CanvasTexture）
  function makeSignSprite(title, subtitle, accentHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 148;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = 'rgba(20, 26, 34, 0.88)';
    ctx.strokeStyle = '#' + accentHex.toString(16).padStart(6, '0');
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(8, 8, 496, 132, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 68);

    ctx.fillStyle = '#a8e6ff';
    ctx.font = '600 28px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(subtitle, 256, 114);

    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const spr = new THREE.Sprite(mat);
    spr.scale.set(24, 7, 1);
    return spr;
  }

  class StationManager {
    constructor(scene, terrain, railNet) {
      this.scene = scene;
      this.terrain = terrain;
      this.railNet = railNet;
      this.stations = new Map();
      this.group = new THREE.Group();
      this.group.name = 'StationsGroup';
      this.scene.add(this.group);

      this.link34Built = false;
      this.guide34Group = new THREE.Group();
      this.scene.add(this.guide34Group);

      this.initStations();
      this.buildInitialNetwork();
    }

    initStations() {
      CFG.STATIONS.forEach((def) => {
        const st = this.createStation(def);
        this.stations.set(def.id, st);
      });
    }

    // 局部坐标 -> 世界坐标（车站朝向）
    localToWorld(def, lx, lz) {
      const cos = Math.cos(def.angle);
      const sin = Math.sin(def.angle);
      return {
        x: def.x + lx * cos - lz * sin,
        z: def.z + lx * sin + lz * cos
      };
    }

    localDirToWorld(def, dx, dz) {
      const cos = Math.cos(def.angle);
      const sin = Math.sin(def.angle);
      return {
        x: dx * cos - dz * sin,
        z: dx * sin + dz * cos
      };
    }

    createStation(def) {
      const yBase = this.terrain.stationPadHeight;
      const stGroup = new THREE.Group();
      stGroup.position.set(def.x, yBase, def.z);
      stGroup.rotation.y = -def.angle;
      this.group.add(stGroup);

      const trackCount = def.trackCount; // S1/S2/S3 = 4, S4 = 6
      const spacing = CFG.PLATFORM_TRACK_SPACING; // 5.2m
      const halfLen = def.platformLen * 0.5;
      const totalSpan = (trackCount - 1) * spacing;

      // 1. 站场混凝土地基
      const padW = def.platformLen + 14;
      const padD = totalSpan + 16;
      const padMesh = new THREE.Mesh(
        new THREE.BoxGeometry(padW, 0.36, padD),
        new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(PAL.stoneCool), roughness: 0.92 })
      );
      padMesh.position.y = 0.08;
      padMesh.receiveShadow = true;
      stGroup.add(padMesh);

      // 2. 构建多车道站台股道（参考《狂热运输2》/《城市天际线》：站外严格单向光轨，站台股道支持换端折返）
      const westNodes = []; // -X 端节点
      const eastNodes = []; // +X 端节点
      const platformEdges = [];

      const dirPos = this.localDirToWorld(def, 1, 0);
      const dirNeg = this.localDirToWorld(def, -1, 0);

      for (let i = 0; i < trackCount; i++) {
        const lz = -totalSpan * 0.5 + i * spacing;
        const wWest = this.localToWorld(def, -halfLen, lz);
        const wEast = this.localToWorld(def,  halfLen, lz);

        const nWest = this.railNet.addNode(wWest.x, wWest.z, {
          forceNew: true, dirX: dirPos.x, dirZ: dirPos.z,
          stationId: def.id, platformIdx: i, role: 'platform_west'
        });
        const nEast = this.railNet.addNode(wEast.x, wEast.z, {
          forceNew: true, dirX: dirPos.x, dirZ: dirPos.z,
          stationId: def.id, platformIdx: i, role: 'platform_east'
        });

        const pW = new THREE.Vector3(nWest.x, 0, nWest.z);
        const pE = new THREE.Vector3(nEast.x, 0, nEast.z);
        const ctrlWE = this.railNet.computeControlPoints(pW, pE, null, null, 'straight', 0);
        const ctrlEW = this.railNet.computeControlPoints(pE, pW, null, null, 'straight', 0);
        const pKey = `${def.id}_P${i}`;

        // 物理绘制一条清晰轨道，逻辑上允许从西进/东出或东进/西出（共享占用锁防撞）
        const eWE = this.railNet.addEdge(nWest, nEast, ctrlWE, {
          isCustom: false, isPlatform: true, stationId: def.id, platformIdx: i,
          platformKey: pKey, lightColor: i < trackCount / 2 ? 'cyan' : 'amber', skipMesh: false
        });
        const eEW = this.railNet.addEdge(nEast, nWest, ctrlEW, {
          isCustom: false, isPlatform: true, stationId: def.id, platformIdx: i,
          platformKey: pKey, lightColor: 'amber', skipMesh: true
        });

        platformEdges.push(eWE, eEW);
        westNodes.push(nWest);
        eastNodes.push(nEast);
      }

      // 3. 站台岛台、雨棚与站台仓库（每两条轨道外侧/中间设置站台与货仓）
      const platMat = new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(PAL.platformDeck), roughness: 0.85 });
      const roofMat = new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(PAL.canopyRoof), roughness: 0.75 });
      const wallMat = new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(PAL.plasterIvory), roughness: 0.88 });
      const whRoofMat = new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(PAL.warehouseRoof), roughness: 0.82 });
      const timberMat = new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(PAL.timberWarm), roughness: 0.88 });

      // 上下两侧主站台 + 仓库区（确保每座车站都有醒目的站台仓库供蒸汽火车装货）
      const sideOffsets = def.isPortStation ? [-(totalSpan * 0.5 + 3.6)] : [-(totalSpan * 0.5 + 4.4), (totalSpan * 0.5 + 4.4)];
      const crateMeshes = [];

      sideOffsets.forEach((sz, sIdx) => {
        // 站台石板
        const plat = new THREE.Mesh(new THREE.BoxGeometry(def.platformLen - 2, 0.85, 3.6), platMat);
        plat.position.set(0, 0.55, sz);
        plat.castShadow = true;
        plat.receiveShadow = true;
        stGroup.add(plat);

        // 雨棚柱与屋顶
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(def.platformLen - 6, 0.28, 3.2), roofMat);
        canopy.position.set(0, 4.3, sz);
        canopy.castShadow = true;
        stGroup.add(canopy);

        for (let px = -def.platformLen * 0.36; px <= def.platformLen * 0.36; px += 10) {
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.4, 6), timberMat);
          pillar.position.set(px, 2.55, sz);
          stGroup.add(pillar);
        }

        // 站台仓库建筑（装货仓 + 吊装龙门）
        const whZ = sz + (sIdx === 0 ? -4.8 : 4.8);
        const whCount = def.isPortStation ? 0 : (trackCount >= 6 ? 2 : 1);
        for (let w = 0; w < whCount; w++) {
          const wx = whCount === 2 ? (w === 0 ? -11 : 11) : (sIdx === 0 ? -6 : 6);
          const whBody = new THREE.Mesh(new THREE.BoxGeometry(14, 5.2, 6.2), wallMat);
          whBody.position.set(wx, 2.8, whZ);
          whBody.castShadow = true;
          whBody.receiveShadow = true;
          stGroup.add(whBody);

          // 仓库双坡人字屋顶（精确对齐 14m × 6.2m 墙体，绝不出现错位菱形）
          const roofShape = new THREE.Shape();
          roofShape.moveTo(-3.65, 0);
          roofShape.lineTo(3.65, 0);
          roofShape.lineTo(0, 2.35);
          roofShape.closePath();
          const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
            depth: 14.9,
            bevelEnabled: false
          });
          // 旋转使截面沿 Z（屋宽 7.3m），拉伸沿 X（屋长 14.9m），并居中
          roofGeo.rotateY(Math.PI / 2);
          roofGeo.translate(-7.45, 0, 0);
          const whRoof = new THREE.Mesh(roofGeo, whRoofMat);
          whRoof.position.set(wx, 5.35, whZ);
          whRoof.castShadow = true;
          whRoof.receiveShadow = true;
          stGroup.add(whRoof);

          // 屋脊梁装饰
          const ridge = new THREE.Mesh(new THREE.BoxGeometry(15.1, 0.24, 0.34), timberMat);
          ridge.position.set(wx, 7.72, whZ);
          stGroup.add(ridge);

          // 仓库大门
          const door = new THREE.Mesh(
            new THREE.BoxGeometry(3.2, 3.0, 0.3),
            new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(0x4b3b2f), roughness: 0.9 })
          );
          door.position.set(wx, 1.7, whZ + (sIdx === 0 ? 3.1 : -3.1));
          stGroup.add(door);

          // 站台待装货物堆（动态反映仓库库存）
          const cargoKey = def.produces[w % def.produces.length];
          const cargoColor = CFG.CARGO_TYPES[cargoKey].color;
          const crateMat = new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(cargoColor), roughness: 0.85 });
          for (let c = 0; c < 4; c++) {
            const crate = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 1.3), crateMat);
            crate.position.set(
              wx - 2.4 + c * 1.6,
              1.5,
              sz + (sIdx === 0 ? -1.1 : 1.1)
            );
            crate.castShadow = true;
            stGroup.add(crate);
            crateMeshes.push(crate);
          }
        }
      });

      // 中央岛式站台分隔带（6车道总站中间增加岛台，视觉上现代多车道特征极强）
      if (trackCount >= 6) {
        const island = new THREE.Mesh(new THREE.BoxGeometry(def.platformLen - 6, 0.65, 1.8), platMat);
        island.position.set(0, 0.45, 0);
        island.receiveShadow = true;
        stGroup.add(island);
      }

      // 4. 构建现代多车道分道进站喉区（两端道岔扇形区）
      const throatDist = halfLen + (trackCount >= 6 ? 36 : 28);
      const posCenterZ = -totalSpan * 0.25;
      const negCenterZ = totalSpan * 0.25;

      const wPosIn  = this.localToWorld(def, -throatDist, posCenterZ);
      const wPosOut = this.localToWorld(def,  throatDist, posCenterZ);
      const wNegIn  = this.localToWorld(def,  throatDist, negCenterZ);
      const wNegOut = this.localToWorld(def, -throatDist, negCenterZ);

      const nPosIn = this.railNet.addNode(wPosIn.x, wPosIn.z, {
        forceNew: true, dirX: dirPos.x, dirZ: dirPos.z, stationId: def.id, role: 'throat'
      });
      const nPosOut = this.railNet.addNode(wPosOut.x, wPosOut.z, {
        forceNew: true, dirX: dirPos.x, dirZ: dirPos.z, stationId: def.id, role: 'throat'
      });
      const nNegIn = this.railNet.addNode(wNegIn.x, wNegIn.z, {
        forceNew: true, dirX: dirNeg.x, dirZ: dirNeg.z, stationId: def.id, role: 'throat'
      });
      const nNegOut = this.railNet.addNode(wNegOut.x, wNegOut.z, {
        forceNew: true, dirX: dirNeg.x, dirZ: dirNeg.z, stationId: def.id, role: 'throat'
      });

      // 紧凑咽喉区道岔（《狂热运输2》/《城市天际线》风格：单向进站干线分道进全部空闲站台，换端后经道岔汇入单向出站干线）
      const connectFan = (fromN, toN, color, fromDir, toDir) => {
        const p0 = new THREE.Vector3(fromN.x, 0, fromN.z);
        const p3 = new THREE.Vector3(toN.x, 0, toN.z);
        const ctrl = this.railNet.computeControlPoints(p0, p3, fromDir, toDir, 'curve', 0);
        this.railNet.addEdge(fromN, toN, ctrl, { isCustom: false, lightColor: color });
      };

      const vPos = new THREE.Vector3(dirPos.x, 0, dirPos.z);
      const vNeg = new THREE.Vector3(dirNeg.x, 0, dirNeg.z);

      // 西咽喉：W_IN (+X) 进站分道至全部站台；全部站台 (-X) 出站汇入 W_OUT
      westNodes.forEach((n) => {
        connectFan(nPosIn, n, 'cyan', vPos, vPos);
        connectFan(n, nNegOut, 'amber', vNeg, vNeg);
      });
      // 东咽喉：E_IN (-X) 进站分道至全部站台；全部站台 (+X) 出站汇入 E_OUT
      eastNodes.forEach((n) => {
        connectFan(nNegIn, n, 'amber', vNeg, vNeg);
        connectFan(n, nPosOut, 'cyan', vPos, vPos);
      });

      // 5. 悬浮车站信息牌
      const sign = makeSignSprite(def.name, def.subtitle, def.accent);
      sign.position.set(0, 12.5, 0);
      stGroup.add(sign);

      // 初始化仓库库存
      const inventory = {};
      def.produces.forEach((k) => { inventory[k] = 120; });
      def.demands.forEach((k) => { if (inventory[k] === undefined) inventory[k] = 20; });

      return {
        id: def.id,
        def,
        group: stGroup,
        platformEdges,
        throats: { posIn: nPosIn, posOut: nPosOut, negIn: nNegIn, negOut: nNegOut },
        inventory,
        crateMeshes,
        totalLoaded: 0,
        totalUnloaded: 0
      };
    }

    // 辅助：按路径点串铺设单向平滑光轨（自动 Catmull-Rom 平滑切线，彻底杜绝反切线与急折）
    buildSmoothChain(fromNode, toNode, waypoints, lightColor, isCustom = false) {
      const pts = [{ x: fromNode.x, z: fromNode.z }]
        .concat(waypoints.map((w) => ({ x: w.x, z: w.z, dx: w.dx, dz: w.dz })))
        .concat([{ x: toNode.x, z: toNode.z }]);

      // 为所有中间点自动计算 Catmull-Rom 平滑切线（除非显式指定了精确圆弧切线）
      const nodes = [fromNode];
      for (let i = 1; i < pts.length - 1; i++) {
        let dx = pts[i].dx;
        let dz = pts[i].dz;
        if (dx === undefined || dz === undefined) {
          dx = pts[i + 1].x - pts[i - 1].x;
          dz = pts[i + 1].z - pts[i - 1].z;
          const l = Math.hypot(dx, dz) || 1;
          dx /= l;
          dz /= l;
        }
        nodes.push(this.railNet.addNode(pts[i].x, pts[i].z, {
          forceNew: true, dirX: dx, dirZ: dz, isCustom
        }));
      }
      nodes.push(toNode);

      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const p0 = new THREE.Vector3(a.x, 0, a.z);
        const p3 = new THREE.Vector3(b.x, 0, b.z);
        const t0 = a.hasDir ? new THREE.Vector3(a.dirX, 0, a.dirZ).normalize() : null;
        const t3 = b.hasDir ? new THREE.Vector3(b.dirX, 0, b.dirZ).normalize() : null;
        const ctrl = this.railNet.computeControlPoints(p0, p3, t0, t3, 'curve', 0);
        this.railNet.addEdge(a, b, ctrl, { isCustom, lightColor });
      }
    }

    // 真实铁路标准大半径灯泡折返线（精确圆弧几何：切线完全顺向、R≥26m、绝无急折与打结）
    addBalloonLoop(st, endSign, R = 28) {
      const d = st.def;
      const halfLen = d.platformLen * 0.5;
      const throatX = (halfLen + 26) * endSign;
      const fromN = endSign > 0 ? st.throats.posOut : st.throats.negOut;
      const toN   = endSign > 0 ? st.throats.negIn  : st.throats.posIn;

      // 灯泡圆心位于喉区外侧 1.55*R 处，确保引出段 -> 圆弧 -> 汇入段形成优雅水滴/灯泡曲线
      const cx = throatX + (R * 2.05) * endSign;
      const cz = 0;
      const wps = [];

      // 若 endSign > 0: fromN 在 (-Z) 侧朝 +X 驶出 -> 向 (-Z) 外扩绕大圆弧 -> 经 (+X 顶点) -> 经 (+Z) 侧朝 -X 汇入 toN
      // 角度从 -120° 顺时针增角至 +120° (共 240° 顺畅大圆弧)
      // 若 endSign < 0: fromN 在 (+Z) 侧朝 -X 驶出 -> 绕 (-X 顶点) -> 经 (-Z) 侧朝 +X 汇入 toN
      // 角度从 +60° 顺时针增角至 +300° (共 240° 顺畅大圆弧)
      const startDeg = endSign > 0 ? -120 : 60;
      const stepAngles = [0, 60, 120, 180, 240];
      for (let i = 0; i < stepAngles.length; i++) {
        const ang = THREE.MathUtils.degToRad(startDeg + stepAngles[i]);
        const lx = cx + Math.cos(ang) * R;
        const lz = cz + Math.sin(ang) * R;
        // 角度递增方向切线 (-sin, +cos)
        const tLx = -Math.sin(ang);
        const tLz = Math.cos(ang);
        const wp = this.localToWorld(d, lx, lz);
        const wd = this.localDirToWorld(d, tLx, tLz);
        wps.push({ x: wp.x, z: wp.z, dx: wd.x, dz: wd.z });
      }
      this.buildSmoothChain(fromN, toN, wps, endSign > 0 ? 'cyan' : 'amber', false);
    }

    // 构建初始世界铁路网（所有干线与折返线均为大半径平滑圆弧，零尖角、零反切线）：
    buildInitialNetwork() {
      const S1 = this.stations.get('S1');
      const S2 = this.stations.get('S2');
      const S3 = this.stations.get('S3');
      const S4 = this.stations.get('S4');

      // 0) 采用《狂热运输2》/《城市天际线》站台换端折返模式：零巨型折返环，极简占地！

      // 1) S1 ↔ S2（大半径平滑弧线绕过镜湖北岸）
      this.buildSmoothChain(
        S1.throats.negOut,
        S2.throats.posIn,
        [
          { x: -96,  z: -108 },
          { x: -128, z: -76 }
        ],
        'amber'
      );
      this.buildSmoothChain(
        S2.throats.negOut,
        S1.throats.posIn,
        [
          { x: -122, z: -80 },
          { x: -90,  z: -116 }
        ],
        'cyan'
      );

      // 2) S1 ↔ S3（大半径平滑弧线绕过东山麓）
      this.buildSmoothChain(
        S1.throats.posOut,
        S3.throats.posIn,
        [
          { x: 96,  z: -116 },
          { x: 132, z: -76 }
        ],
        'cyan'
      );
      this.buildSmoothChain(
        S3.throats.negOut,
        S1.throats.negIn,
        [
          { x: 122, z: -76 },
          { x: 90,  z: -108 }
        ],
        'amber'
      );

      // 3) S1 ↔ S4（中央平原清爽单向双光轨：从 S1/S4 咽喉自然顺弯汇入，零多余缠绕）
      this.buildSmoothChain(
        S1.throats.negOut,
        S4.throats.posIn,
        [
          { x: -94,  z: -102 },
          { x: -108, z: -56 },
          { x: -106, z: 36 },
          { x: -94,  z: 102 }
        ],
        'amber'
      );
      this.buildSmoothChain(
        S4.throats.posOut,
        S1.throats.negIn,
        [
          { x: 92,  z: 108 },
          { x: 106, z: 54 },
          { x: 106, z: -48 },
          { x: 92,  z: -98 }
        ],
        'cyan'
      );

      // 4) S2 ↔ S4（平滑大弧绕行镜湖南岸接入 S4 西侧喉区）
      this.buildSmoothChain(
        S2.throats.posOut,
        S4.throats.posIn,
        [
          { x: -128, z: 86 },
          { x: -98,  z: 120 }
        ],
        'cyan'
      );
      this.buildSmoothChain(
        S4.throats.negOut,
        S2.throats.negIn,
        [
          { x: -102, z: 134 },
          { x: -126, z: 90 }
        ],
        'amber'
      );

      // 5) S5 货运港口 ↔ S4 星纪总站（港铁联运单向双光轨，无缝汇入全网）
      const S5 = this.stations.get('S5');
      if (S5) {
        // S4 西出站 -> 平滑左弯进 S5 西进站
        this.buildSmoothChain(
          S4.throats.negOut,
          S5.throats.posIn,
          [
            { x: -96, z: 146 },
            { x: -96, z: 164 }
          ],
          'amber'
        );
        // S5 西出站 -> 平滑北弯回 S4 西进站
        this.buildSmoothChain(
          S5.throats.negOut,
          S4.throats.posIn,
          [
            { x: -88, z: 162 },
            { x: -88, z: 140 }
          ],
          'cyan'
        );
        // S5 东出站 -> 平滑北弯回 S4 东进站
        this.buildSmoothChain(
          S5.throats.posOut,
          S4.throats.negIn,
          [
            { x: 90, z: 162 },
            { x: 90, z: 142 }
          ],
          'cyan'
        );
        // S4 东出站 -> 平滑南弯进 S5 东进站
        this.buildSmoothChain(
          S4.throats.posOut,
          S5.throats.negIn,
          [
            { x: 96, z: 144 },
            { x: 96, z: 164 }
          ],
          'amber'
        );
      }

      // 6) S6 空港货运站 ↔ S4 星纪总站（空铁联运单向双光轨，直通港口与内陆全网）
      const S6 = this.stations.get('S6');
      if (S6) {
        // S6 西出站 -> 沿中央平缓弯向南并入 S4 西进站
        this.buildSmoothChain(
          S6.throats.negOut,
          S4.throats.posIn,
          [
            { x: -16, z: 18 },
            { x: -16, z: 84 },
            { x: -72, z: 112 }
          ],
          'amber'
        );
        // S4 东出站 -> 沿中央东侧北上并入 S6 东进站
        this.buildSmoothChain(
          S4.throats.posOut,
          S6.throats.negIn,
          [
            { x: 96, z: 96 },
            { x: 102, z: 26 },
            { x: 96, z: 2 }
          ],
          'cyan'
        );
      }

      // 为 S3 ↔ S4 添加柔和的“待建造引导光环”
      this.buildGuideFor34();
    }

    buildGuideFor34() {
      const pts = [
        new THREE.Vector3(135, 3, 56),
        new THREE.Vector3(128, 3, 98),
        new THREE.Vector3(96,  3, 128),
        new THREE.Vector3(58,  3, 138)
      ];
      pts.forEach((p) => {
        const y = this.terrain.getHeight(p.x, p.z);
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(2.2, 3.0, 20),
          new THREE.MeshBasicMaterial({ color: 0xffcc4d, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(p.x, y + 0.45, p.z);
        this.guide34Group.add(ring);
      });
    }

    // 一键补全 3↔4 示范线（让 S4 6车道全部跑满 1/2/3 三向车流）
    autoConnect34() {
      if (this.link34Built) return false;
      const S3 = this.stations.get('S3');
      const S4 = this.stations.get('S4');

      // S3 -> S4 (amber): 绕过新月湖东岸接入 S4 东喉区
      this.buildSmoothChain(
        S3.throats.posOut,
        S4.throats.negIn,
        [
          { x: 134, z: 88,  dx: -0.25, dz: 0.96 },
          { x: 98,  z: 136, dx: -0.92, dz: 0.38 }
        ],
        'amber',
        true
      );
      // S4 -> S3 (cyan): S4.posOut -> 绕过新月湖南东岸 -> S3.negIn
      this.buildSmoothChain(
        S4.throats.posOut,
        S3.throats.negIn,
        [
          { x: 92,  z: 120, dx: 0.88, dz: -0.47 },
          { x: 124, z: 84,  dx: 0.18, dz: -0.98 }
        ],
        'cyan',
        true
      );

      this.link34Built = true;
      this.guide34Group.visible = false;
      return true;
    }

    // 仓库产出补货与货箱缩放更新
    update(dt) {
      this.stations.forEach((st) => {
        st.def.produces.forEach((cargo) => {
          st.inventory[cargo] = Math.min(240, (st.inventory[cargo] || 0) + dt * 1.4);
        });
        // 根据总库存微调站台货箱可见度
        const total = Object.values(st.inventory).reduce((a, b) => a + b, 0);
        const visibleRatio = Math.min(1, total / 240);
        const showCount = Math.max(1, Math.round(st.crateMeshes.length * visibleRatio));
        st.crateMeshes.forEach((m, idx) => {
          m.visible = idx < showCount;
        });
      });
    }
  }

  window.SteamRail.StationManager = StationManager;
})();
