// 参数化分级火车站系统（大城市枢纽 S4 6~12道 / 小镇小型站 S1~S3 2~4道 / 联运专站 S5~S6）
// 支持实时动态股道扩建 + 跨镜湖高架桥 + 翠岭穿山隧道示范网
window.SteamRail = window.SteamRail || {};

(function () {
  const CFG = window.SteamRail.CONFIG;
  const PAL = CFG.PALETTE;
  const lin = (hex) => window.SteamRail.linColor(hex);

  // 创建悬浮车站名牌（含等级徽标）
  function makeSignSprite(title, subtitle, accentHex, tier) {
    const canvas = document.createElement('canvas');
    canvas.width = 560;
    canvas.height = 156;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = tier === 'hub' ? 'rgba(28, 22, 16, 0.92)' : 'rgba(18, 26, 34, 0.88)';
    ctx.strokeStyle = '#' + accentHex.toString(16).padStart(6, '0');
    ctx.lineWidth = tier === 'hub' ? 7 : 5;
    ctx.beginPath();
    ctx.roundRect(8, 8, 544, 140, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 280, 68);

    ctx.fillStyle = tier === 'hub' ? '#ffe08a' : '#a8e6ff';
    ctx.font = '600 28px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(subtitle, 280, 118);

    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const spr = new THREE.Sprite(mat);
    spr.scale.set(tier === 'hub' ? 28 : 23, tier === 'hub' ? 7.8 : 6.4, 1);
    return spr;
  }

  // 创建高清时钟表盘贴图（钟楼与小镇山墙共享）
  let sharedClockMat = null;
  function getClockFaceMaterial() {
    if (sharedClockMat) return sharedClockMat;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff9e6';
    ctx.beginPath();
    ctx.arc(128, 128, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2d343c';
    ctx.lineWidth = 10;
    ctx.stroke();
    // 刻度
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.strokeStyle = '#242a30';
      ctx.lineWidth = i % 3 === 0 ? 8 : 4;
      ctx.beginPath();
      ctx.moveTo(128 + Math.cos(a) * 84, 128 + Math.sin(a) * 84);
      ctx.lineTo(128 + Math.cos(a) * 106, 128 + Math.sin(a) * 106);
      ctx.stroke();
    }
    // 时针与分针 (10:10)
    ctx.strokeStyle = '#1d2228';
    ctx.lineCap = 'round';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(84, 96);
    ctx.stroke();
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(182, 86);
    ctx.stroke();
    ctx.fillStyle = '#c99a42';
    ctx.beginPath();
    ctx.arc(128, 128, 10, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    sharedClockMat = new THREE.MeshBasicMaterial({ map: tex });
    return sharedClockMat;
  }

  // 创建站台股道指示吊牌贴图
  function makePlatformBoardMat(text) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 72;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1d3247';
    ctx.fillRect(0, 0, 256, 72);
    ctx.strokeStyle = '#e8c468';
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, 248, 64);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, 128, 48);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return new THREE.MeshBasicMaterial({ map: tex });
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

      // 共享材质库（全部经 linColor 转换，避免重复分配）
      this.mats = {
        concrete: new THREE.MeshStandardMaterial({ color: lin(PAL.concreteDeck), roughness: 0.9 }),
        stone: new THREE.MeshStandardMaterial({ color: lin(PAL.stoneCool), roughness: 0.92 }),
        sandstone: new THREE.MeshStandardMaterial({ color: lin(PAL.sandstoneWarm), roughness: 0.85 }),
        plaster: new THREE.MeshStandardMaterial({ color: lin(PAL.plasterIvory), roughness: 0.88 }),
        brick: new THREE.MeshStandardMaterial({ color: lin(PAL.brickWarm), roughness: 0.88 }),
        timber: new THREE.MeshStandardMaterial({ color: lin(PAL.timberWarm), roughness: 0.86 }),
        timberDark: new THREE.MeshStandardMaterial({ color: lin(0x523b28), roughness: 0.9 }),
        slate: new THREE.MeshStandardMaterial({ color: lin(PAL.slateBlue), roughness: 0.72 }),
        copper: new THREE.MeshStandardMaterial({ color: lin(PAL.copperPatina), roughness: 0.58, metalness: 0.25 }),
        shingle: new THREE.MeshStandardMaterial({ color: lin(PAL.shingleHoney), roughness: 0.82 }),
        warehouseRoof: new THREE.MeshStandardMaterial({ color: lin(PAL.warehouseRoof), roughness: 0.78 }),
        steelDark: new THREE.MeshStandardMaterial({ color: lin(PAL.steelDark), roughness: 0.52, metalness: 0.45 }),
        steelLight: new THREE.MeshStandardMaterial({ color: lin(0x6c7c8c), roughness: 0.48, metalness: 0.4 }),
        brass: new THREE.MeshStandardMaterial({ color: lin(PAL.locoTrim), roughness: 0.35, metalness: 0.7 }),
        platformDeck: new THREE.MeshStandardMaterial({ color: lin(PAL.platformDeck), roughness: 0.84 }),
        safetyYellow: new THREE.MeshStandardMaterial({ color: lin(PAL.safetyYellow), roughness: 0.72 }),
        craneYellow: new THREE.MeshStandardMaterial({ color: lin(0xeba92a), roughness: 0.55, metalness: 0.2 }),
        canopyGlass: new THREE.MeshStandardMaterial({
          color: lin(PAL.canopyGlass), roughness: 0.22, metalness: 0.15, transparent: true, opacity: 0.48
        }),
        windowGlass: new THREE.MeshStandardMaterial({ color: lin(0x4b84a8), roughness: 0.16, metalness: 0.35, envMapIntensity: 1.3 }),
        warmGlow: new THREE.MeshBasicMaterial({ color: 0xffe49e }),
        ledStrip: new THREE.MeshBasicMaterial({ color: 0xfff3cc }),
        greenLamp: new THREE.MeshBasicMaterial({ color: PAL.signalGreen }),
        redLamp: new THREE.MeshBasicMaterial({ color: PAL.signalRed })
      };

      this.initStations();
      this.buildInitialNetwork();
    }

    initStations() {
      CFG.STATIONS.forEach((def) => {
        const st = this.createStation(def);
        this.stations.set(def.id, st);
      });
    }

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

    // 计算某车站全部股道的局部 Z 坐标数组（支持 S4 锁定南缘向北平滑扩建）
    computeTrackZs(def, trackCount) {
      const spacing = CFG.PLATFORM_TRACK_SPACING;
      const zs = [];
      if (def.expandNorthLockSouthZ !== undefined) {
        const southZ = def.expandNorthLockSouthZ;
        for (let i = 0; i < trackCount; i++) {
          zs.push(southZ - (trackCount - 1 - i) * spacing);
        }
      } else {
        const totalSpan = (trackCount - 1) * spacing;
        for (let i = 0; i < trackCount; i++) {
          zs.push(-totalSpan * 0.5 + i * spacing);
        }
      }
      return zs;
    }

    // 构建车站可视化模型 + 内部股道 + 咽喉扇形道岔（支持动态扩容反复重建）
    buildStationInternals(st) {
      const def = st.def;
      const trackCount = def.trackCount;
      const halfLen = def.platformLen * 0.5;
      const trackZs = this.computeTrackZs(def, trackCount);
      const minZ = trackZs[0];
      const maxZ = trackZs[trackZs.length - 1];
      const midZ = (minZ + maxZ) * 0.5;
      const totalSpan = maxZ - minZ;

      // 更新副标题展示当前股道与上限
      const tierCfg = CFG.STATION_TIERS[def.tier] || CFG.STATION_TIERS.town;
      if (def.tier === 'hub') {
        def.subtitle = `大城市枢纽 · ${trackCount}/${def.maxTracks}道`;
      } else if (def.tier === 'town') {
        def.subtitle = `${def.id === 'S1' ? '小镇分叉站' : (def.id === 'S2' ? '湖畔小镇站' : '矿镇小型站')} · ${trackCount}/${def.maxTracks}道`;
      } else {
        def.subtitle = `${def.id === 'S5' ? '港铁联运 · 深水港' : '空铁联运 · 货运机场'} ${trackCount}道`;
      }

      const visualGroup = new THREE.Group();
      visualGroup.name = `Visual_${def.id}`;
      st.group.add(visualGroup);
      st.visualGroup = visualGroup;

      // 1. 构建站台股道边
      const westNodes = [];
      const eastNodes = [];
      const platformEdges = [];
      const throatFanEdges = [];
      const dirPos = this.localDirToWorld(def, 1, 0);
      const dirNeg = this.localDirToWorld(def, -1, 0);
      const vPos = new THREE.Vector3(dirPos.x, 0, dirPos.z);
      const vNeg = new THREE.Vector3(dirNeg.x, 0, dirNeg.z);

      for (let i = 0; i < trackCount; i++) {
        const lz = trackZs[i];
        const wWest = this.localToWorld(def, -halfLen, lz);
        const wEast = this.localToWorld(def, halfLen, lz);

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

      // 2. 咽喉扇形道岔（将固定喉区节点连接到全部新股道）
      const connectFan = (fromN, toN, color, fromDir, toDir) => {
        const p0 = new THREE.Vector3(fromN.x, 0, fromN.z);
        const p3 = new THREE.Vector3(toN.x, 0, toN.z);
        const ctrl = this.railNet.computeControlPoints(p0, p3, fromDir, toDir, 'curve', 0);
        const e = this.railNet.addEdge(fromN, toN, ctrl, {
          isCustom: false, isThroatFan: true, stationId: def.id, lightColor: color
        });
        throatFanEdges.push(e);
      };

      const { posIn, posOut, negIn, negOut } = st.throats;
      westNodes.forEach((n) => {
        connectFan(posIn, n, 'cyan', vPos, vPos);
        connectFan(n, negOut, 'amber', vNeg, vNeg);
      });
      eastNodes.forEach((n) => {
        connectFan(negIn, n, 'amber', vNeg, vNeg);
        connectFan(n, posOut, 'cyan', vPos, vPos);
      });

      st.platformEdges = platformEdges;
      st.throatFanEdges = throatFanEdges;
      st.platformNodes = westNodes.concat(eastNodes);

      // 3. 分级参数化建筑与设施建模
      const crateMeshes = [];
      if (def.tier === 'hub') {
        this.buildBigHubArchitecture(visualGroup, def, trackZs, minZ, maxZ, midZ, totalSpan, crateMeshes);
      } else if (def.tier === 'town') {
        this.buildTownStationArchitecture(visualGroup, def, trackZs, minZ, maxZ, midZ, totalSpan, crateMeshes);
      } else {
        this.buildIntermodalStationArchitecture(visualGroup, def, trackZs, minZ, maxZ, midZ, totalSpan, crateMeshes);
      }

      // 4. 悬浮车站标识牌（大枢纽抬升至钟楼上方，避免遮挡钟盘）
      const signY = def.tier === 'hub' ? 28.2 : (def.tier === 'town' ? 14.5 : 12.2);
      const sign = makeSignSprite(def.name, def.subtitle, def.accent, def.tier);
      sign.position.set(0, signY, midZ);
      visualGroup.add(sign);

      st.crateMeshes = crateMeshes;
    }

    // ==================== A. 大城市大型枢纽站 (Big City Major Hub, 6~12 道参数化) ====================
    buildBigHubArchitecture(g, def, trackZs, minZ, maxZ, midZ, totalSpan, crateMeshes) {
      const len = def.platformLen;
      const halfLen = len * 0.5;
      const trackCount = trackZs.length;
      const spacing = CFG.PLATFORM_TRACK_SPACING;

      // 1. 站场混凝土总台基（向北扩展包围主站房广场，南缘紧凑不侵入 S5 港口）
      const northPadEdge = minZ - 21.5;
      const southPadEdge = maxZ + 8.6;
      const padD = southPadEdge - northPadEdge;
      const padCenterZ = (northPadEdge + southPadEdge) * 0.5;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(len + 18, 0.36, padD), this.mats.stone);
      pad.position.set(0, 0.08, padCenterZ);
      pad.receiveShadow = true;
      g.add(pad);

      // 站前广场浅色石板铺装 (-Z 侧)
      const plaza = new THREE.Mesh(new THREE.BoxGeometry(len + 6, 0.08, 12.5), this.mats.plaster);
      plaza.position.set(0, 0.28, minZ - 14.8);
      plaza.receiveShadow = true;
      g.add(plaza);

      // 2. 参数化多跨钢拱玻璃雨棚 + 岛式/侧式站台
      // 北侧1号主站台 + 南侧货运站台 + 股道对间中央岛台
      const platformStripZs = [minZ - 3.6];
      for (let i = 1; i < trackCount - 1; i += 2) {
        // 第 i 与 i+1 股道之间设置细长岛台（2.2m 宽，距轨道中心 2.6m 安全限界）
        platformStripZs.push((trackZs[i] + trackZs[i + 1]) * 0.5);
      }
      platformStripZs.push(maxZ + 3.6);

      platformStripZs.forEach((pz, pIdx) => {
        const isOuter = (pIdx === 0 || pIdx === platformStripZs.length - 1);
        const pWidth = isOuter ? 4.2 : 2.15;
        const deck = new THREE.Mesh(new THREE.BoxGeometry(len - 1.5, 0.82, pWidth), this.mats.platformDeck);
        deck.position.set(0, 0.54, pz);
        deck.castShadow = true;
        deck.receiveShadow = true;
        g.add(deck);

        // 站台边缘黄色安全警示盲道条
        const edgeOffsets = isOuter ? [pIdx === 0 ? pWidth * 0.5 - 0.16 : -(pWidth * 0.5 - 0.16)] : [-(pWidth * 0.5 - 0.14), pWidth * 0.5 - 0.14];
        edgeOffsets.forEach((ez) => {
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(len - 1.8, 0.04, 0.24), this.mats.safetyYellow);
          stripe.position.set(0, 0.96, pz + ez);
          g.add(stripe);
        });

        // 站台候车长椅与暖光照明立柱
        for (let bx = -halfLen + 8; bx <= halfLen - 8; bx += 13) {
          if (Math.abs(bx) < 4.5) continue; // 给天桥楼梯留出净空
          const bench = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 0.55), this.mats.timber);
          bench.position.set(bx, 1.15, pz);
          g.add(bench);
        }

        // 站台上方悬挂股道指引牌（前后两处）
        const lbl = pIdx === 0 ? '1道 · 北站台' : (pIdx === platformStripZs.length - 1 ? `${trackCount}道 · 货运台` : `${pIdx * 2}·${pIdx * 2 + 1}道`);
        const boardMat = makePlatformBoardMat(lbl);
        [-13, 13].forEach((bx) => {
          const sign = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 2.3), boardMat);
          sign.position.set(bx, 4.35, pz);
          g.add(sign);
        });
      });

      // 多跨大跨度钢拱玻璃站台雨棚（每 2 条股道为一拱跨，ExtrudeGeometry 精确全长拉伸，自动适配 6/8/10/12 道！）
      const bayCount = Math.ceil(trackCount / 2);
      const shedLen = len - 6;
      const archSpan = spacing * 2.0 + 0.6; // ~11.0m 跨度
      const archR = archSpan * 0.5;
      const archH = archR * 0.52;
      const archY0 = 5.4;

      // 构造精确全长拱形玻璃顶棚薄壳截面（无 Euler 旋转缩放歧义）
      const vaultShape = new THREE.Shape();
      const arcSegs = 14;
      for (let s = 0; s <= arcSegs; s++) {
        const a = Math.PI - (s / arcSegs) * Math.PI;
        const x = Math.cos(a) * archR;
        const y = Math.sin(a) * archH;
        if (s === 0) vaultShape.moveTo(x, y);
        else vaultShape.lineTo(x, y);
      }
      for (let s = arcSegs; s >= 0; s--) {
        const a = Math.PI - (s / arcSegs) * Math.PI;
        vaultShape.lineTo(Math.cos(a) * (archR - 0.14), Math.sin(a) * (archH - 0.12));
      }
      vaultShape.closePath();
      const vaultGeo = new THREE.ExtrudeGeometry(vaultShape, { depth: shedLen, bevelEnabled: false });
      vaultGeo.rotateY(Math.PI / 2);
      vaultGeo.translate(-shedLen * 0.5, 0, 0);

      for (let b = 0; b < bayCount; b++) {
        const i0 = b * 2;
        const i1 = Math.min(trackCount - 1, b * 2 + 1);
        const bayMidZ = (trackZs[i0] + trackZs[i1]) * 0.5;

        // 半透明蓝色全长弧形采光玻璃顶棚
        const glassVault = new THREE.Mesh(vaultGeo, this.mats.canopyGlass);
        glassVault.position.set(0, archY0, bayMidZ);
        g.add(glassVault);

        // 顶棚两侧暗灰金属包边檐口 + 顶部采光脊梁
        [-archR + 0.35, archR - 0.35].forEach((ez) => {
          const eave = new THREE.Mesh(new THREE.BoxGeometry(shedLen + 0.6, 0.34, 0.72), this.mats.slate);
          eave.position.set(0, archY0 + 0.12, bayMidZ + ez);
          eave.castShadow = true;
          g.add(eave);
        });
        const ridge = new THREE.Mesh(new THREE.BoxGeometry(shedLen + 0.8, 0.28, 0.65), this.mats.steelDark);
        ridge.position.set(0, archY0 + archH + 0.08, bayMidZ);
        g.add(ridge);

        // 棚下暖白 LED 线形照明灯带
        const led = new THREE.Mesh(new THREE.BoxGeometry(shedLen - 4, 0.12, 0.22), this.mats.ledStrip);
        led.position.set(0, archY0 + archH - 0.16, bayMidZ);
        g.add(led);

        // 等距弧形深灰钢桁拱肋（每 9.6m 一榀，精确贴合 archR × archH）
        for (let ax = -shedLen * 0.5; ax <= shedLen * 0.5 + 0.1; ax += shedLen / 5) {
          const rib = new THREE.Mesh(
            new THREE.TorusGeometry(archR, 0.16, 6, 16, Math.PI),
            this.mats.steelDark
          );
          rib.rotation.y = Math.PI / 2;
          rib.scale.set(1, 0.52, 1);
          rib.position.set(ax, archY0, bayMidZ);
          rib.castShadow = true;
          g.add(rib);

          // 拱脚铸铁支撑柱（落于两侧站台边缘）
          [-archR + 0.35, archR - 0.35].forEach((cz) => {
            const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, archY0 - 0.4, 8), this.mats.steelDark);
            col.position.set(ax, (archY0 + 0.4) * 0.5, bayMidZ + cz);
            col.castShadow = true;
            g.add(col);
          });
        }
      }

      // 3. 参数化高架全景玻璃人行天桥（随股道数量 6~12 道自动伸缩全覆盖）
      const bridgeZStart = minZ - 6.2;
      const bridgeZEnd = maxZ + 4.4;
      const bridgeSpan = bridgeZEnd - bridgeZStart;
      const bridgeMidZ = (bridgeZStart + bridgeZEnd) * 0.5;
      const bridgeY = 9.4;

      // 天桥钢箱底板 + 蓝色全景玻璃廊道 + 金属折脊顶盖
      const brFloor = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.45, bridgeSpan), this.mats.steelDark);
      brFloor.position.set(0, bridgeY, bridgeMidZ);
      brFloor.castShadow = true;
      g.add(brFloor);

      const brGlass = new THREE.Mesh(new THREE.BoxGeometry(4.0, 2.35, bridgeSpan - 0.6), this.mats.canopyGlass);
      brGlass.position.set(0, bridgeY + 1.38, bridgeMidZ);
      g.add(brGlass);

      const brRoof = new THREE.Mesh(new THREE.BoxGeometry(4.75, 0.38, bridgeSpan + 0.6), this.mats.slate);
      brRoof.position.set(0, bridgeY + 2.7, bridgeMidZ);
      brRoof.castShadow = true;
      g.add(brRoof);

      // 天桥侧面钢桁架立柱框架
      for (let bz = bridgeZStart + 1.5; bz <= bridgeZEnd - 1.0; bz += 5.2) {
        [-2.12, 2.12].forEach((bx) => {
          const strut = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.6, 0.16), this.mats.steelDark);
          strut.position.set(bx, bridgeY + 1.4, bz);
          g.add(strut);
        });
      }

      // 落向每个站台的封闭式玻璃扶梯/楼梯塔楼
      platformStripZs.forEach((pz) => {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(2.6, bridgeY - 0.8, 1.85), this.mats.steelLight);
        tower.position.set(0, (bridgeY + 0.8) * 0.5, pz);
        tower.castShadow = true;
        g.add(tower);
        const towerWin = new THREE.Mesh(new THREE.BoxGeometry(2.72, bridgeY - 2.6, 1.1), this.mats.windowGlass);
        towerWin.position.set(0, (bridgeY + 1.0) * 0.5, pz);
        g.add(towerWin);
      });

      // 4. 宏伟大城市枢纽主站房 + 标志性中央钟楼（建于北侧 -Z 广场，随扩建自动北移）
      const hallZ = minZ - 11.4;
      this.buildHubHeadhouse(g, hallZ);

      // 5. 南侧货运站台仓库 + 跨股道龙门吊（紧凑布局在 maxZ + 5.2，与 S5 留足安全净距）
      const freightZ = maxZ + 5.4;
      [-15, 15].forEach((wx, wIdx) => {
        const wh = new THREE.Mesh(new THREE.BoxGeometry(15.5, 4.6, 4.8), this.mats.plaster);
        wh.position.set(wx, 2.6, freightZ);
        wh.castShadow = true;
        wh.receiveShadow = true;
        g.add(wh);

        // 双坡仓库屋顶 + 顶部采光天窗脊
        const rShape = new THREE.Shape();
        rShape.moveTo(-2.75, 0);
        rShape.lineTo(2.75, 0);
        rShape.lineTo(0, 1.85);
        rShape.closePath();
        const rGeo = new THREE.ExtrudeGeometry(rShape, { depth: 16.2, bevelEnabled: false });
        rGeo.rotateY(Math.PI / 2);
        rGeo.translate(-8.1, 0, 0);
        const whRoof = new THREE.Mesh(rGeo, this.mats.warehouseRoof);
        whRoof.position.set(wx, 4.9, freightZ);
        whRoof.castShadow = true;
        g.add(whRoof);

        // 卷帘装卸大门（面向站台）
        [-3.8, 3.8].forEach((dx) => {
          const shutter = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.9, 0.25), this.mats.steelDark);
          shutter.position.set(wx + dx, 1.85, freightZ - 2.42);
          g.add(shutter);
        });

        // 站台待装货物栈板
        const cargoKey = def.produces[wIdx % def.produces.length];
        const crateMat = new THREE.MeshStandardMaterial({ color: lin(CFG.CARGO_TYPES[cargoKey].color), roughness: 0.82 });
        for (let c = 0; c < 4; c++) {
          const crate = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.15, 1.3), crateMat);
          crate.position.set(wx - 3.6 + c * 2.4, 1.52, maxZ + 2.6);
          crate.castShadow = true;
          g.add(crate);
          crateMeshes.push(crate);
        }
      });

      // 跨外侧货运股道的黄色工业龙门吊
      this.buildYardGantryCrane(g, 0, maxZ + 0.6, 7.6);

      // 6. 东西两端咽喉跨股道龙门信号桥（宽度自动随 totalSpan 伸缩！）
      [-halfLen - 4.2, halfLen + 4.2].forEach((gx) => {
        this.buildThroatSignalGantry(g, gx, minZ - 2.4, maxZ + 2.4, trackZs);
      });

      // 7. 西咽喉两层红砖铁路联锁信号楼 (Signal Box)
      this.buildSignalBox(g, -halfLen - 15.5, minZ - 6.8);
    }

    // 大城市枢纽站宏伟欧式/工业主站房 + 中央钟楼
    buildHubHeadhouse(g, hallZ) {
      const hg = new THREE.Group();
      hg.position.set(0, 0.24, hallZ);

      // 石砌台座 + 正面迎客宽阶梯
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(46, 0.9, 10.6), this.mats.stone);
      plinth.position.set(0, 0.45, 0);
      plinth.receiveShadow = true;
      hg.add(plinth);

      // 中央主候车大厅体块 (24m × 9.6m × 9.2m)
      const mainHall = new THREE.Mesh(new THREE.BoxGeometry(24, 9.2, 9.2), this.mats.sandstone);
      mainHall.position.set(0, 5.4, 0);
      mainHall.castShadow = true;
      mainHall.receiveShadow = true;
      hg.add(mainHall);

      // 左右对称双翼办公与售票厅 (各 11m × 7.6m × 6.8m)
      [-17.2, 17.2].forEach((wx) => {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(11.0, 6.8, 7.8), this.mats.plaster);
        wing.position.set(wx, 4.2, 0.2);
        wing.castShadow = true;
        wing.receiveShadow = true;
        hg.add(wing);

        // 翼楼四坡蓝灰石板瓦屋顶
        const wRoof = new THREE.Mesh(new THREE.ConeGeometry(7.2, 2.9, 4), this.mats.slate);
        wRoof.rotation.y = Math.PI / 4;
        wRoof.scale.set(1.18, 1, 0.82);
        wRoof.position.set(wx, 9.0, 0.2);
        wRoof.castShadow = true;
        hg.add(wRoof);

        // 翼楼正面两列拱窗
        [-2.8, 2.8].forEach((ox) => {
          const win = new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.2, 8.1), this.mats.windowGlass);
          win.position.set(wx + ox, 4.5, 0.2);
          hg.add(win);
          const glow = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.7, 8.14), this.mats.warmGlow);
          glow.position.set(wx + ox, 4.5, 0.2);
          hg.add(glow);
        });
      });

      // 主大厅双坡高屋顶 + 顶部条形天窗
      const mainRoofShape = new THREE.Shape();
      mainRoofShape.moveTo(-5.2, 0);
      mainRoofShape.lineTo(5.2, 0);
      mainRoofShape.lineTo(0, 3.4);
      mainRoofShape.closePath();
      const mrGeo = new THREE.ExtrudeGeometry(mainRoofShape, { depth: 25.0, bevelEnabled: false });
      mrGeo.rotateY(Math.PI / 2);
      mrGeo.translate(-12.5, 0, 0);
      const mainRoof = new THREE.Mesh(mrGeo, this.mats.slate);
      mainRoof.position.set(0, 9.95, 0);
      mainRoof.castShadow = true;
      hg.add(mainRoof);

      // 主立面三大宏伟落地拱窗（北广场侧 & 南站台侧齐平通透）
      const archWinShape = new THREE.Shape();
      archWinShape.moveTo(-1.85, 0);
      archWinShape.lineTo(1.85, 0);
      archWinShape.absarc(0, 0, 1.85, 0, Math.PI, false);
      archWinShape.closePath();
      const archWinGeo = new THREE.ExtrudeGeometry(archWinShape, { depth: 9.64, bevelEnabled: false });
      archWinGeo.translate(0, 0, -4.82);

      [-7.2, 0, 7.2].forEach((ax) => {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(4.2, 5.8, 9.55), this.mats.steelDark);
        frame.position.set(ax, 4.9, 0);
        hg.add(frame);
        const glass = new THREE.Mesh(new THREE.BoxGeometry(3.6, 5.2, 9.62), this.mats.windowGlass);
        glass.position.set(ax, 4.9, 0);
        hg.add(glass);
        const warm = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.4, 9.65), this.mats.warmGlow);
        warm.position.set(ax, 3.6, 0);
        hg.add(warm);
        const arch = new THREE.Mesh(archWinGeo, this.mats.windowGlass);
        arch.position.set(ax, 7.45, 0);
        hg.add(arch);
      });

      // 正面柱廊门廊 (Portico Colonnade, 朝 -Z 广场)
      const porticoRoof = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.75, 3.4), this.mats.sandstone);
      porticoRoof.position.set(0, 5.4, -6.1);
      porticoRoof.castShadow = true;
      hg.add(porticoRoof);
      [-6.0, -3.0, 0, 3.0, 6.0].forEach((cx) => {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 4.6, 10), this.mats.plaster);
        col.position.set(cx, 2.8, -7.2);
        col.castShadow = true;
        hg.add(col);
      });

      // 中央标志性高耸钟楼 (Clock Tower, 塔顶 22.8m)
      const towerBase = new THREE.Mesh(new THREE.BoxGeometry(5.6, 15.2, 5.6), this.mats.sandstone);
      towerBase.position.set(0, 8.2, -1.2);
      towerBase.castShadow = true;
      hg.add(towerBase);

      const towerCornice = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.55, 6.3), this.mats.stone);
      towerCornice.position.set(0, 15.8, -1.2);
      hg.add(towerCornice);

      const belfry = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.6, 4.6), this.mats.plaster);
      belfry.position.set(0, 17.3, -1.2);
      hg.add(belfry);

      // 铜绿四坡尖顶 + 黄铜避雷塔尖
      const spire = new THREE.Mesh(new THREE.ConeGeometry(3.7, 4.4, 4), this.mats.copper);
      spire.rotation.y = Math.PI / 4;
      spire.position.set(0, 20.8, -1.2);
      spire.castShadow = true;
      hg.add(spire);

      const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 1.8, 6), this.mats.brass);
      finial.position.set(0, 23.4, -1.2);
      hg.add(finial);

      // 四面高清发亮钟盘
      const clockMat = getClockFaceMaterial();
      const clockGeo = new THREE.CircleGeometry(1.55, 20);
      [
        { p: [0, 13.6, -4.05], r: [0, Math.PI, 0] },
        { p: [0, 13.6,  1.65], r: [0, 0, 0] },
        { p: [-2.85, 13.6, -1.2], r: [0, -Math.PI / 2, 0] },
        { p: [ 2.85, 13.6, -1.2], r: [0,  Math.PI / 2, 0] }
      ].forEach((cf) => {
        const dial = new THREE.Mesh(clockGeo, clockMat);
        dial.position.set(cf.p[0], cf.p[1], cf.p[2]);
        dial.rotation.set(cf.r[0], cf.r[1], cf.r[2]);
        hg.add(dial);
      });

      // 广场路灯（两侧暖光铸铁路灯）
      [-18, -10, 10, 18].forEach((lx) => {
        const lamp = this.makeVintageLamp(4.2);
        lamp.position.set(lx, 0.1, -8.5);
        hg.add(lamp);
      });

      g.add(hg);
    }

    // ==================== B. 小镇小型火车站 (Town Small Station, 2~4 道参数化) ====================
    buildTownStationArchitecture(g, def, trackZs, minZ, maxZ, midZ, totalSpan, crateMeshes) {
      const len = def.platformLen;
      const halfLen = len * 0.5;
      const trackCount = trackZs.length;

      // 1. 紧凑碎石与混凝土地基
      const padD = totalSpan + 20;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(len + 14, 0.34, padD), this.mats.stone);
      pad.position.set(0, 0.08, midZ);
      pad.receiveShadow = true;
      g.add(pad);

      // 2. 两侧轻量化站台（4股道时额外增加中央岛台）
      const platPositions = [minZ - 3.6, maxZ + 3.6];
      if (trackCount >= 4) platPositions.push(midZ);

      platPositions.forEach((pz, idx) => {
        const isIsland = idx === 2;
        const pW = isIsland ? 2.1 : 3.4;
        const deck = new THREE.Mesh(new THREE.BoxGeometry(len - 2, 0.78, pW), this.mats.platformDeck);
        deck.position.set(0, 0.50, pz);
        deck.castShadow = true;
        deck.receiveShadow = true;
        g.add(deck);

        // 安全黄线
        const syZ = idx === 0 ? pz + pW * 0.5 - 0.14 : (idx === 1 ? pz - pW * 0.5 + 0.14 : pz);
        if (isIsland) {
          [-0.92, 0.92].forEach((off) => {
            const st = new THREE.Mesh(new THREE.BoxGeometry(len - 2.4, 0.04, 0.2), this.mats.safetyYellow);
            st.position.set(0, 0.90, pz + off);
            g.add(st);
          });
        } else {
          const st = new THREE.Mesh(new THREE.BoxGeometry(len - 2.4, 0.04, 0.22), this.mats.safetyYellow);
          st.position.set(0, 0.90, syZ);
          g.add(st);
        }

        // 小站轻量化人字雨棚（覆盖站台核心 60% 长度）
        const cLen = len * 0.56;
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(cLen, 0.22, isIsland ? 2.4 : 3.2), this.mats.slate);
        canopy.position.set(0, 4.05, pz);
        canopy.castShadow = true;
        g.add(canopy);

        for (let px = -cLen * 0.42; px <= cLen * 0.42 + 0.1; px += cLen * 0.42) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.2, 6), this.mats.steelDark);
          post.position.set(px, 2.45, pz);
          g.add(post);
        }

        // 复古铸铁站台路灯（两端各一盏）
        [-halfLen + 4.5, halfLen - 4.5].forEach((lx) => {
          const lamp = this.makeVintageLamp(3.8);
          lamp.position.set(lx, 0.88, pz);
          g.add(lamp);
        });
      });

      // 3. 紧凑跨轨钢木人行天桥（随 2~4 股道自动调整跨度）
      const fbSpan = (maxZ + 3.6) - (minZ - 3.6);
      const fbY = 6.2;
      const fbDeck = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.28, fbSpan), this.mats.steelDark);
      fbDeck.position.set(11.5, fbY, midZ);
      fbDeck.castShadow = true;
      g.add(fbDeck);
      [-1.12, 1.12].forEach((fx) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, fbSpan), this.mats.steelLight);
        rail.position.set(11.5 + fx, fbY + 0.55, midZ);
        g.add(rail);
      });
      // 两端开放阶梯
      [minZ - 3.8, maxZ + 3.8].forEach((sz) => {
        const stair = new THREE.Mesh(new THREE.BoxGeometry(2.0, fbY - 0.6, 1.4), this.mats.steelDark);
        stair.position.set(11.5, (fbY + 0.6) * 0.5, sz);
        g.add(stair);
      });

      // 4. 小镇红砖半木构紧凑站房（-Z 侧，与大城市枢纽形成鲜明层级对比）
      const houseZ = minZ - 8.2;
      const houseGroup = new THREE.Group();
      houseGroup.position.set(-2.5, 0.25, houseZ);

      // 主两层红砖坡顶楼体 (10.5m × 6.4m × 5.8m)
      const mainBody = new THREE.Mesh(new THREE.BoxGeometry(10.5, 5.6, 6.2), this.mats.brick);
      mainBody.position.set(0, 2.8, 0);
      mainBody.castShadow = true;
      mainBody.receiveShadow = true;
      houseGroup.add(mainBody);

      // 浅色半木结构二层抹灰饰带
      const upperBand = new THREE.Mesh(new THREE.BoxGeometry(10.65, 2.1, 6.32), this.mats.plaster);
      upperBand.position.set(0, 4.45, 0);
      houseGroup.add(upperBand);

      // 陡峭双坡人字蜜糖瓦顶 + 屋脊 + 砖砌烟囱
      const rShape = new THREE.Shape();
      rShape.moveTo(-3.8, 0);
      rShape.lineTo(3.8, 0);
      rShape.lineTo(0, 3.0);
      rShape.closePath();
      const rGeo = new THREE.ExtrudeGeometry(rShape, { depth: 11.4, bevelEnabled: false });
      rGeo.rotateY(Math.PI / 2);
      rGeo.translate(-5.7, 0, 0);
      const roof = new THREE.Mesh(rGeo, this.mats.shingle);
      roof.position.set(0, 5.55, 0);
      roof.castShadow = true;
      houseGroup.add(roof);

      const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.8, 1.1), this.mats.brick);
      chimney.position.set(-3.2, 7.8, -1.2);
      chimney.castShadow = true;
      houseGroup.add(chimney);

      // 单层候车室侧翼 (7.0m × 3.8m × 5.0m)
      const wing = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.8, 5.2), this.mats.plaster);
      wing.position.set(8.6, 1.9, 0.2);
      wing.castShadow = true;
      houseGroup.add(wing);

      const wRoof = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.45, 6.0), this.mats.warehouseRoof);
      wRoof.position.set(8.6, 4.05, 0.2);
      wRoof.rotation.x = 0.14;
      houseGroup.add(wRoof);

      // 站台侧木构悬挑雨檐 + 山墙小钟表 + 暖光窗户
      const awning = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.22, 2.4), this.mats.timber);
      awning.position.set(3.2, 3.45, 3.9);
      awning.rotation.x = 0.16;
      houseGroup.add(awning);

      const clock = new THREE.Mesh(new THREE.CircleGeometry(0.75, 16), getClockFaceMaterial());
      clock.position.set(0, 4.55, 3.22);
      houseGroup.add(clock);

      [-3.1, 0, 3.1].forEach((wx) => {
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.65, 6.42), this.mats.warmGlow);
        win.position.set(wx, 1.95, 0);
        houseGroup.add(win);
      });
      g.add(houseGroup);

      // 5. 蒸汽时代标志性木构加水塔 (Steam Locomotive Water Tower，西侧站端)
      this.buildSteamWaterTower(g, -halfLen + 4.0, minZ - 7.6);

      // 6. 对侧紧凑小镇木构货运库 + 旋臂小吊机 + 库存货箱 (+Z 侧)
      const whZ = maxZ + 7.6;
      const whBody = new THREE.Mesh(new THREE.BoxGeometry(12.6, 4.4, 5.4), this.mats.timber);
      whBody.position.set(-4.0, 2.4, whZ);
      whBody.castShadow = true;
      whBody.receiveShadow = true;
      g.add(whBody);

      const whRShape = new THREE.Shape();
      whRShape.moveTo(-3.2, 0);
      whRShape.lineTo(3.2, 0);
      whRShape.lineTo(0, 2.0);
      whRShape.closePath();
      const whRGeo = new THREE.ExtrudeGeometry(whRShape, { depth: 13.4, bevelEnabled: false });
      whRGeo.rotateY(Math.PI / 2);
      whRGeo.translate(-6.7, 0, 0);
      const whRoof = new THREE.Mesh(whRGeo, this.mats.warehouseRoof);
      whRoof.position.set(-4.0, 4.58, whZ);
      whRoof.castShadow = true;
      g.add(whRoof);

      const barnDoor = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.9, 0.26), this.mats.timberDark);
      barnDoor.position.set(-4.0, 1.75, whZ - 2.75);
      g.add(barnDoor);

      // 小站货运旋臂吊机 (Jib Crane)
      this.buildSmallJibCrane(g, 6.2, maxZ + 4.4);

      // 站台待装货物堆
      const cargoKey = def.produces[0];
      const crateMat = new THREE.MeshStandardMaterial({ color: lin(CFG.CARGO_TYPES[cargoKey].color), roughness: 0.84 });
      for (let c = 0; c < 6; c++) {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.05, 1.3), crateMat);
        crate.position.set(-8.5 + c * 1.9, 1.44, maxZ + 3.8);
        crate.castShadow = true;
        g.add(crate);
        crateMeshes.push(crate);
      }
    }

    // ==================== C. 港铁 / 空铁联运专站 (Intermodal Station, S5/S6) ====================
    buildIntermodalStationArchitecture(g, def, trackZs, minZ, maxZ, midZ, totalSpan, crateMeshes) {
      const len = def.platformLen;
      const padD = totalSpan + 12;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(len + 12, 0.34, padD), this.mats.stone);
      pad.position.set(0, 0.08, midZ);
      pad.receiveShadow = true;
      g.add(pad);

      // 北侧工业混凝土装卸主站台 + 悬挑钢雨棚 + 调度室 + 高杆照明灯
      const sz = minZ - 3.6;
      const plat = new THREE.Mesh(new THREE.BoxGeometry(len - 2, 0.85, 3.8), this.mats.platformDeck);
      plat.position.set(0, 0.54, sz);
      plat.castShadow = true;
      plat.receiveShadow = true;
      g.add(plat);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(len - 2.4, 0.04, 0.28), this.mats.safetyYellow);
      stripe.position.set(0, 0.98, sz + 1.72);
      g.add(stripe);

      // 工业波纹钢悬挑雨棚
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(len - 8, 0.28, 3.8), this.mats.slate);
      canopy.position.set(0, 4.45, sz);
      canopy.castShadow = true;
      g.add(canopy);

      for (let px = -len * 0.38; px <= len * 0.38 + 0.1; px += 9.5) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.55, 0.28), this.mats.steelDark);
        col.position.set(px, 2.65, sz - 0.8);
        g.add(col);
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 2.4), this.mats.steelDark);
        brace.position.set(px, 4.18, sz + 0.2);
        g.add(brace);
      }

      // 联运调度值班室
      const booth = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.2, 3.2), this.mats.plaster);
      booth.position.set(-len * 0.32, 2.55, sz - 0.4);
      booth.castShadow = true;
      g.add(booth);
      const bWin = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.2, 3.3), this.mats.windowGlass);
      bWin.position.set(-len * 0.32, 2.95, sz - 0.4);
      g.add(bWin);

      // 待装转运集装箱/货箱
      const cargoKey = def.produces[0];
      const crateMat = new THREE.MeshStandardMaterial({ color: lin(CFG.CARGO_TYPES[cargoKey].color), roughness: 0.8 });
      for (let c = 0; c < 4; c++) {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.35, 1.5), crateMat);
        crate.position.set(-2 + c * 3.2, 1.65, sz - 0.4);
        crate.castShadow = true;
        g.add(crate);
        crateMeshes.push(crate);
      }
    }

    // ---- 复用精细建筑构件 ----

    // 蒸汽机车木构高架加水塔
    buildSteamWaterTower(g, x, z) {
      const wt = new THREE.Group();
      wt.position.set(x, 0.25, z);

      // 4 根木构斜撑支架腿 + 横向拉杆
      const legOffsets = [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]];
      legOffsets.forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.6, 0.28), this.mats.timberDark);
        leg.position.set(lx, 2.3, lz);
        leg.castShadow = true;
        wt.add(leg);
      });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.28, 3.2), this.mats.timber);
      deck.position.set(0, 4.6, 0);
      wt.add(deck);

      // 圆筒木桶储水箱 + 3 道铁箍
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.72, 3.2, 14), this.mats.timber);
      tank.position.set(0, 6.3, 0);
      tank.castShadow = true;
      wt.add(tank);

      [5.3, 6.3, 7.3].forEach((hy) => {
        const hoop = new THREE.Mesh(new THREE.CylinderGeometry(1.74, 1.74, 0.12, 14), this.mats.steelDark);
        hoop.position.set(0, hy, 0);
        wt.add(hoop);
      });

      // 锥形瓦顶 + 金属尖顶
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.15, 1.65, 14), this.mats.slate);
      roof.position.set(0, 8.7, 0);
      roof.castShadow = true;
      wt.add(roof);

      // 朝向铁轨的铰接式黑色加水鹤管
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 2.6, 8), this.mats.steelDark);
      spout.rotation.x = Math.PI * 0.34;
      spout.position.set(0, 5.2, 2.1);
      wt.add(spout);

      g.add(wt);
    }

    // 货场跨轨工业龙门吊
    buildYardGantryCrane(g, x, z, spanZ) {
      const cg = new THREE.Group();
      cg.position.set(x, 0.25, z);
      const h = 7.4;
      const halfS = spanZ * 0.5;

      [[-1.8, -halfS], [1.8, -halfS], [-1.8, halfS], [1.8, halfS]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.38, h, 0.38), this.mats.craneYellow);
        leg.position.set(lx, h * 0.5, lz);
        leg.castShadow = true;
        cg.add(leg);
      });
      // 顶部双主梁 + 吊车小车
      [-1.5, 1.5].forEach((bx) => {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.72, spanZ + 2.4), this.mats.craneYellow);
        beam.position.set(bx, h, 0);
        beam.castShadow = true;
        cg.add(beam);
      });
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.25, 1.9), this.mats.steelDark);
      cab.position.set(0, h - 0.8, 0.8);
      cg.add(cab);
      const hook = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.28, 1.3), this.mats.safetyYellow);
      hook.position.set(0, h - 2.9, 0.8);
      cg.add(hook);

      g.add(cg);
    }

    // 小镇货场旋臂吊车
    buildSmallJibCrane(g, x, z) {
      const jc = new THREE.Group();
      jc.position.set(x, 0.9, z);
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 1.1, 8), this.mats.stone);
      ped.position.y = 0.55;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 4.4, 8), this.mats.steelDark);
      mast.position.y = 3.0;
      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 4.6), this.mats.craneYellow);
      boom.position.set(0, 4.7, -1.6);
      boom.rotation.x = 0.34;
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 5), this.mats.steelDark);
      chain.position.set(0, 4.2, -3.5);
      jc.add(ped, mast, boom, chain);
      g.add(jc);
    }

    // 咽喉跨股道龙门信号桥 (Signal Gantry)
    buildThroatSignalGantry(g, x, zStart, zEnd, trackZs) {
      const span = zEnd - zStart;
      const midZ = (zStart + zEnd) * 0.5;
      const h = 6.8;
      const sg = new THREE.Group();
      sg.position.set(x, 0.2, 0);

      // 两端钢格构塔腿
      [zStart, zEnd].forEach((tz) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.65, h, 0.65), this.mats.steelDark);
        leg.position.set(0, h * 0.5, tz);
        leg.castShadow = true;
        sg.add(leg);
      });
      // 跨股道钢桁横桥 + 检修走道护栏
      const truss = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.95, span + 0.8), this.mats.steelDark);
      truss.position.set(0, h, midZ);
      truss.castShadow = true;
      sg.add(truss);

      // 每两股道挂一组红绿双位高架信号灯头
      for (let i = 0; i < trackZs.length; i += 2) {
        const tz = trackZs[i];
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.92, 0.42), this.mats.steelDark);
        head.position.set(0, h - 0.85, tz);
        sg.add(head);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), i % 4 === 0 ? this.mats.greenLamp : this.mats.redLamp);
        lamp.position.set(x < 0 ? -0.25 : 0.25, h - 0.85, tz);
        sg.add(lamp);
      }
      g.add(sg);
    }

    // 铁路咽喉两层砖木联锁信号楼
    buildSignalBox(g, x, z) {
      const sb = new THREE.Group();
      sb.position.set(x, 0.2, z);
      const lower = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.2, 4.4), this.mats.brick);
      lower.position.y = 1.6;
      lower.castShadow = true;
      const upper = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.3, 4.8), this.mats.plaster);
      upper.position.y = 4.35;
      const glass = new THREE.Mesh(new THREE.BoxGeometry(7.0, 1.35, 5.0), this.mats.windowGlass);
      glass.position.y = 4.55;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(5.3, 2.1, 4), this.mats.slate);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1.1, 1, 0.82);
      roof.position.y = 6.55;
      roof.castShadow = true;
      sb.add(lower, upper, glass, roof);
      g.add(sb);
    }

    // 复古铸铁站台照明路灯
    makeVintageLamp(height) {
      const lg = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, height, 6), this.mats.steelDark);
      post.position.y = height * 0.5;
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), this.mats.warmGlow);
      globe.position.y = height + 0.18;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.22, 8), this.mats.steelDark);
      cap.position.y = height + 0.42;
      lg.add(post, globe, cap);
      return lg;
    }

    createStation(def) {
      const yBase = this.terrain.stationPadHeight;
      const stGroup = new THREE.Group();
      stGroup.position.set(def.x, yBase, def.z);
      stGroup.rotation.y = -def.angle;
      this.group.add(stGroup);

      const halfLen = def.platformLen * 0.5;
      const dirPos = this.localDirToWorld(def, 1, 0);
      const dirNeg = this.localDirToWorld(def, -1, 0);

      // 固定咽喉外接点（大城市枢纽 S4 偏北居中，保证 6~12 道平滑扇形分叉且绝不破坏干线连接）
      const throatDist = halfLen + (def.tier === 'hub' ? 35 : 28);
      const posCenterZ = def.tier === 'hub' ? -10.5 : -4.2;
      const negCenterZ = def.tier === 'hub' ?  5.5  :  4.2;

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

      const inventory = {};
      def.produces.forEach((k) => { inventory[k] = 120; });
      def.demands.forEach((k) => { if (inventory[k] === undefined) inventory[k] = 20; });

      const st = {
        id: def.id,
        def,
        group: stGroup,
        visualGroup: null,
        platformEdges: [],
        throatFanEdges: [],
        platformNodes: [],
        throats: { posIn: nPosIn, posOut: nPosOut, negIn: nNegIn, negOut: nNegOut },
        inventory,
        crateMeshes: [],
        totalLoaded: 0,
        totalUnloaded: 0
      };

      this.buildStationInternals(st);
      return st;
    }

    // 动态参数化扩建/缩减车站股道（实时重建多跨雨棚、岛台、天桥、龙门信号桥与咽喉道岔，列车无损续跑！）
    resizeStation(stationId, newTrackCount, trainMgr) {
      const st = this.stations.get(stationId);
      if (!st) return false;
      const tierCfg = CFG.STATION_TIERS[st.def.tier] || CFG.STATION_TIERS.town;
      const clamped = Math.max(tierCfg.minTracks, Math.min(st.def.maxTracks || tierCfg.maxTracks, Math.round(newTrackCount)));
      if (clamped === st.def.trackCount) return false;

      // 1. 记录哪些列车正在该站内部轨道上，先安全释放占用锁
      const oldEdgeIds = new Set();
      st.platformEdges.forEach((e) => oldEdgeIds.add(e.id));
      st.throatFanEdges.forEach((e) => oldEdgeIds.add(e.id));

      const affectedTrains = [];
      if (trainMgr) {
        trainMgr.trains.forEach((tr) => {
          const cur = tr.pathEdges[tr.edgeIndex];
          const touchesOld = tr.pathEdges.some((e) => oldEdgeIds.has(e.id));
          if (touchesOld) {
            if (cur && oldEdgeIds.has(cur.id)) {
              tr.releaseReservation();
              affectedTrains.push({ tr, inside: true });
            } else {
              affectedTrains.push({ tr, inside: false });
            }
          }
        });
      }

      // 2. 清理旧的视觉建筑、旧站台边、旧扇形边与旧站台节点
      if (st.visualGroup) {
        st.group.remove(st.visualGroup);
        st.visualGroup = null;
      }
      st.platformEdges.forEach((e) => this.railNet.removeEdgeForce(e.id));
      st.throatFanEdges.forEach((e) => this.railNet.removeEdgeForce(e.id));
      st.platformNodes.forEach((n) => this.railNet.removeNodeForce(n.id));

      // 3. 更新股道数并重建全套参数化建筑与咽喉扇形道岔
      st.def.trackCount = clamped;
      this.buildStationInternals(st);

      // 4. 为受影响列车平滑重算路径（内部列车直接重新停靠到该站新股道并继续运营）
      affectedTrains.forEach(({ tr, inside }) => {
        if (inside) {
          tr.placeAtStationStart(st.id);
        } else {
          const cur = tr.pathEdges[tr.edgeIndex];
          if (cur) {
            const newTail = this.railNet.findPath(cur.toId, st.platformEdges.map((e) => e.toId), tr.id);
            if (newTail && newTail.length > 0 && tr.targetStationId === st.id) {
              tr.pathEdges = [cur].concat(newTail);
              tr.edgeIndex = 0;
            }
          }
        }
      });

      return true;
    }

    // 辅助：按路径点串铺设单向平滑光轨（支持 allowStructures 自动生成跨水高架桥 & 穿山隧道）
    buildSmoothChain(fromNode, toNode, waypoints, lightColor, isCustom = false, allowStructures = false) {
      const pts = [{ x: fromNode.x, z: fromNode.z }]
        .concat(waypoints.map((w) => ({ x: w.x, z: w.z, dx: w.dx, dz: w.dz })))
        .concat([{ x: toNode.x, z: toNode.z }]);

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
        this.railNet.addEdge(a, b, ctrl, { isCustom, lightColor, allowStructures });
      }
    }

    // 构建初始世界铁路网（含跨镜湖高架桥示范线 + 翠岭穿山隧道示范线 + 全部 6 站多向联运）
    buildInitialNetwork() {
      const S1 = this.stations.get('S1');
      const S2 = this.stations.get('S2');
      const S3 = this.stations.get('S3');
      const S4 = this.stations.get('S4');
      const S5 = this.stations.get('S5');
      const S6 = this.stations.get('S6');

      // 1) S1 ↔ S2（大半径平滑弧线绕过镜湖北岸）
      this.buildSmoothChain(S1.throats.negOut, S2.throats.posIn, [{ x: -96, z: -108 }, { x: -128, z: -76 }], 'amber');
      this.buildSmoothChain(S2.throats.negOut, S1.throats.posIn, [{ x: -122, z: -80 }, { x: -90, z: -116 }], 'cyan');

      // 2) S1 ↔ S3（大半径平滑弧线绕过东山麓）
      this.buildSmoothChain(S1.throats.posOut, S3.throats.posIn, [{ x: 96, z: -116 }, { x: 132, z: -76 }], 'cyan');
      this.buildSmoothChain(S3.throats.negOut, S1.throats.negIn, [{ x: 122, z: -76 }, { x: 90, z: -108 }], 'amber');

      // 3) S1 ↔ S4（中央西/东主干双光轨，为星纪总站北向扩建至 12 道留出开阔空间）
      this.buildSmoothChain(S1.throats.negOut, S4.throats.posIn, [
        { x: -94, z: -102 }, { x: -108, z: -56 }, { x: -108, z: 36 }, { x: -96, z: 102 }
      ], 'amber');
      this.buildSmoothChain(S4.throats.posOut, S1.throats.negIn, [
        { x: 94, z: 108 }, { x: 108, z: 54 }, { x: 108, z: -48 }, { x: 92, z: -98 }
      ], 'cyan');

      // 4) S2 ↔ S4（平滑大弧绕行镜湖南岸接入 S4 西侧喉区）
      this.buildSmoothChain(S2.throats.posOut, S4.throats.posIn, [{ x: -128, z: 86 }, { x: -98, z: 118 }], 'cyan');
      this.buildSmoothChain(S4.throats.negOut, S2.throats.negIn, [{ x: -102, z: 134 }, { x: -126, z: 90 }], 'amber');

      // 5) S5 货运港口 ↔ S4 星纪总站（港铁联运单向双光轨）
      if (S5) {
        this.buildSmoothChain(S4.throats.negOut, S5.throats.posIn, [{ x: -96, z: 146 }, { x: -96, z: 164 }], 'amber');
        this.buildSmoothChain(S5.throats.negOut, S4.throats.posIn, [{ x: -88, z: 162 }, { x: -88, z: 136 }], 'cyan');
        this.buildSmoothChain(S5.throats.posOut, S4.throats.negIn, [{ x: 90, z: 162 }, { x: 90, z: 142 }], 'cyan');
        this.buildSmoothChain(S4.throats.posOut, S5.throats.negIn, [{ x: 96, z: 144 }, { x: 96, z: 164 }], 'amber');
      }

      // 6) S6 空港货运站 ↔ S4 星纪总站（西绕让出 S4 北扩区至 12 股道净空）
      if (S6) {
        this.buildSmoothChain(S6.throats.negOut, S4.throats.posIn, [
          { x: -34, z: 18 }, { x: -56, z: 66 }, { x: -82, z: 104 }
        ], 'amber');
        this.buildSmoothChain(S4.throats.posOut, S6.throats.negIn, [
          { x: 96, z: 96 }, { x: 102, z: 26 }, { x: 96, z: 2 }
        ], 'cyan');

        // 7) 🌉 跨镜湖高架桥示范直通线 (S2 镜湖西站 → 跨镜湖双跨混凝土高架桥 → S6 空港货运站)
        // 先向北平滑出咽喉，再优雅右弯上西桥台，中央跨越整个镜湖自动生成箱梁、墩台、护栏与石砌桥台！
        this.buildSmoothChain(S2.throats.negOut, S6.throats.posIn, [
          { x: -126, z: -60, dx: 0.68, dz: -0.73 },
          { x: -102, z: -38, dx: 0.91, dz: 0.41 },
          { x: -24,  z: -8,  dx: 0.96, dz: 0.28 }
        ], 'cyan', false, true);

        // 8) 🏔️ 翠岭穿山隧道示范直通线 (S1 苍松北站 → 贯穿翠岭山脉双拱形石砌洞门 → S6 空港货运站)
        this.buildSmoothChain(S1.throats.posOut, S6.throats.negIn, [
          { x: 65, z: -102, dx: 0.56, dz: 0.83 },
          { x: 98, z: -42,  dx: 0.24, dz: 0.97 },
          { x: 94, z: -6,   dx: -0.45, dz: 0.89 }
        ], 'amber', false, true);
      }

      this.buildGuideFor34();
    }

    buildGuideFor34() {
      const pts = [
        new THREE.Vector3(135, 3, 56),
        new THREE.Vector3(128, 3, 98),
        new THREE.Vector3(96, 3, 128),
        new THREE.Vector3(58, 3, 138)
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

    // 一键补全 3↔4 示范线（含跨越新月湖南侧支线可选桥隧）
    autoConnect34() {
      if (this.link34Built) return false;
      const S3 = this.stations.get('S3');
      const S4 = this.stations.get('S4');

      this.buildSmoothChain(S3.throats.posOut, S4.throats.negIn, [
        { x: 134, z: 88, dx: -0.25, dz: 0.96 },
        { x: 98,  z: 136, dx: -0.92, dz: 0.38 }
      ], 'amber', true, false);

      this.buildSmoothChain(S4.throats.posOut, S3.throats.negIn, [
        { x: 92,  z: 120, dx: 0.88, dz: -0.47 },
        { x: 124, z: 84,  dx: 0.18, dz: -0.98 }
      ], 'cyan', true, false);

      this.link34Built = true;
      this.guide34Group.visible = false;
      return true;
    }

    update(dt) {
      this.stations.forEach((st) => {
        st.def.produces.forEach((cargo) => {
          st.inventory[cargo] = Math.min(240, (st.inventory[cargo] || 0) + dt * 1.4);
        });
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
