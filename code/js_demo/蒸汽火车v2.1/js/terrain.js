// 程序化世界地形生成器：山脉、平原、湖泊与可扩展车站台地
window.SteamRail = window.SteamRail || {};

(function () {
  const CFG = window.SteamRail.CONFIG;
  const PAL = CFG.PALETTE;

  // 确定性伪随机噪声，保证每次打开世界一致（便于 Unity 端 1:1 复现）
  function hash2(ix, iz) {
    const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  function smoothNoise(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz);
    const b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1);
    const d = hash2(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  }

  function fbm(x, z, octaves) {
    let val = 0;
    let amp = 0.5;
    let freq = 1.0;
    for (let i = 0; i < octaves; i++) {
      val += amp * smoothNoise(x * freq, z * freq);
      freq *= 2.04;
      amp *= 0.5;
    }
    return val;
  }

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  class WorldTerrain {
    constructor(scene) {
      this.scene = scene;
      this.size = CFG.WORLD_SIZE;
      this.waterLevel = CFG.WATER_LEVEL;
      this.stationPadHeight = 2.4;

      // 湖泊定义（镜湖 & 新月湖）
      this.lakes = [
        { name: '镜湖', x: -64, z: -22, rx: 32, rz: 26, depth: 4.5 },
        { name: '新月湖', x: 66, z: 42, rx: 28, rz: 24, depth: 4.1 }
      ];

      // 山脉峰群定义（保留东北侧翠岭山峰供穿山隧道示范）
      this.mountains = [
        // 北部雪山群（1号站以北）
        { x: -72, z: -188, r: 72, h: 36 },
        { x: 18,  z: -198, r: 76, h: 42 },
        { x: 108, z: -182, r: 70, h: 35 },
        // 西北与东北山脊
        { x: -186, z: -120, r: 68, h: 30 },
        { x: 190,  z: -102, r: 66, h: 32 },
        // 东南部与西南部丘陵山脉
        { x: -188, z: 136, r: 64, h: 25 },
        { x: 188,  z: 132, r: 66, h: 28 },
        // 中央东北翠岭（用于穿山隧道示范线与 RailSketch 隧道体检，不影响现有 S1↔S3 主干线）
        { x: 84,   z: -74, r: 22, h: 17.5 }
      ];

      this.terrainMesh = null;
      this.waterMesh = null;
      this.decorGroup = new THREE.Group();
      this.build();
    }

    // 核心高度场函数（Unity 迁移可直接对照此函数生成 Terrain Heightmap）
    getHeight(x, z) {
      // 1. 柔和起伏的平原基底 (1.8m ~ 3.4m)
      const n1 = fbm((x + 300) * 0.012, (z + 300) * 0.012, 3);
      let h = 1.85 + n1 * 1.55;

      // 2. 叠加山脉峰群
      for (let i = 0; i < this.mountains.length; i++) {
        const m = this.mountains[i];
        const dx = x - m.x;
        const dz = z - m.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < m.r) {
          const t = 1 - dist / m.r;
          const ridge = 0.72 + 0.45 * fbm((x + 100) * 0.035, (z + 100) * 0.035, 3);
          h += Math.pow(t, 1.85) * m.h * ridge;
        }
      }

      // 3. 雕琢湖泊盆地（镜湖与新月湖）
      for (let i = 0; i < this.lakes.length; i++) {
        const lk = this.lakes[i];
        const nx = (x - lk.x) / lk.rx;
        const nz = (z - lk.z) / lk.rz;
        const warp = (fbm(x * 0.04, z * 0.04, 2) - 0.5) * 0.24;
        const d = Math.sqrt(nx * nx + nz * nz) + warp;
        if (d < 1.35) {
          const blend = 1.0 - smoothstep(0.55, 1.35, d);
          const lakeBed = this.waterLevel - lk.depth * (1.0 - Math.min(1, d * 0.85));
          h = h * (1 - blend) + lakeBed * blend;
        }
      }

      // 4. 车站站场平整台地（保证小镇站与可扩展至 12 股道的大枢纽站完全平贴）
      for (let i = 0; i < CFG.STATIONS.length; i++) {
        const st = CFG.STATIONS[i];
        if (st.tier === 'hub') {
          // 星纪总站：向北预留至 12 股道 + 大型站房广场的矩形平整台地 (x:-58..58, z:62..152)
          if (x > -76 && x < 76 && z > 46 && z < 164) {
            const bx = 1.0 - smoothstep(56, 74, Math.abs(x - st.x));
            const bzN = smoothstep(48, 66, z);
            const bzS = 1.0 - smoothstep(148, 162, z);
            const blend = bx * bzN * bzS;
            h = h * (1 - blend) + this.stationPadHeight * blend;
          }
        } else {
          const dx = x - st.x;
          const dz = z - st.z;
          const dist = Math.sqrt(dx * dx + dz * dz);
          const flatR = 36;
          const fadeR = flatR + 22;
          if (dist < fadeR) {
            const blend = 1.0 - smoothstep(flatR, fadeR, dist);
            h = h * (1 - blend) + this.stationPadHeight * blend;
          }
        }
      }

      // 5. 南部货运港口平坦码头坪 (x: -78..78, z: 156..196) 与 南部深水海域 (z > 196)
      if (z > 152) {
        if (Math.abs(x) < 86 && z <= 197) {
          const bx = 1.0 - smoothstep(74, 86, Math.abs(x));
          const bz = smoothstep(152, 160, z);
          const blend = bx * bz;
          h = h * (1 - blend) + this.stationPadHeight * blend;
        }
        if (z > 195) {
          const seaBlend = smoothstep(195, 203, z);
          h = h * (1 - seaBlend) + (-5.2) * seaBlend;
        }
      }

      // 6. 中央东侧货运机场平坦跑道与停机坪区 (x: -24..92, z: -50..6)
      if (x > -34 && x < 102 && z > -58 && z < 14) {
        const bx = (1.0 - smoothstep(-24, -34, x)) * (1.0 - smoothstep(92, 102, x));
        const bz = (1.0 - smoothstep(-50, -58, z)) * (1.0 - smoothstep(6, 14, z));
        const ablend = bx * bz;
        h = h * (1 - ablend) + this.stationPadHeight * ablend;
      }

      return h;
    }

    isWater(x, z) {
      return this.getHeight(x, z) <= this.waterLevel + 0.28;
    }

    isSteepMountain(x, z) {
      const h = this.getHeight(x, z);
      if (h > 11.5) return true;
      const eps = 2.0;
      const gx = (this.getHeight(x + eps, z) - this.getHeight(x - eps, z)) / (2 * eps);
      const gz = (this.getHeight(x, z + eps) - this.getHeight(x, z - eps)) / (2 * eps);
      const slope = Math.sqrt(gx * gx + gz * gz);
      return slope > 0.22;
    }

    build() {
      const segs = CFG.TERRAIN_SEGMENTS;
      const geo = new THREE.PlaneGeometry(this.size, this.size, segs, segs);
      geo.rotateX(-Math.PI / 2);

      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);

      const cGrass = window.SteamRail.linColor(PAL.grassPlain);
      const cGrassHi = window.SteamRail.linColor(PAL.grassHigh);
      const cSand = window.SteamRail.linColor(PAL.sandShore);
      const cRock = window.SteamRail.linColor(PAL.rockSlope);
      const cSnow = window.SteamRail.linColor(PAL.mountainSnow);
      const cDeep = window.SteamRail.linColor(0x6e857a);
      const tmp = new THREE.Color();

      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const y = this.getHeight(x, z);
        pos.setY(i, y);

        if (y < this.waterLevel - 0.2) {
          tmp.copy(cDeep);
        } else if (y < this.waterLevel + 0.95) {
          tmp.copy(cSand).lerp(cGrass, smoothstep(this.waterLevel, this.waterLevel + 0.95, y));
        } else if (y < 7.5) {
          tmp.copy(cGrass).lerp(cGrassHi, smoothstep(2.2, 7.5, y));
        } else if (y < 21.0) {
          tmp.copy(cGrassHi).lerp(cRock, smoothstep(7.5, 16.5, y));
        } else {
          tmp.copy(cRock).lerp(cSnow, smoothstep(21.0, 29.0, y));
        }

        const jitter = (hash2(Math.round(x * 0.5), Math.round(z * 0.5)) - 0.5) * 0.04;
        colors[i * 3]     = Math.min(1, Math.max(0, tmp.r + jitter));
        colors[i * 3 + 1] = Math.min(1, Math.max(0, tmp.g + jitter));
        colors[i * 3 + 2] = Math.min(1, Math.max(0, tmp.b + jitter));
      }

      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();

      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.32,
        flatShading: false
      });

      this.terrainMesh = new THREE.Mesh(geo, mat);
      this.terrainMesh.receiveShadow = true;
      this.terrainMesh.name = 'WorldTerrain';
      this.scene.add(this.terrainMesh);

      // 湖泊水面（半透明清透湖水）
      const waterGeo = new THREE.PlaneGeometry(this.size * 1.9, this.size * 1.65);
      waterGeo.rotateX(-Math.PI / 2);
      waterGeo.translate(0, 0, 120);
      const waterMat = new THREE.MeshStandardMaterial({
        color: window.SteamRail.linColor(PAL.waterSurface),
        roughness: 0.22,
        metalness: 0.08,
        transparent: true,
        opacity: 0.84
      });
      this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
      this.waterMesh.position.y = this.waterLevel;
      this.waterMesh.receiveShadow = true;
      this.scene.add(this.waterMesh);

      this.buildDecor();
      this.scene.add(this.decorGroup);
    }

    buildDecor() {
      const treePositions = [];
      const rockPositions = [];

      for (let i = 0; i < 420; i++) {
        const rx = (hash2(i * 1.7, 13.3) - 0.5) * (this.size - 34);
        const rz = (hash2(29.1, i * 2.3) - 0.5) * (this.size - 34);
        const y = this.getHeight(rx, rz);

        if (y < this.waterLevel + 1.1 || y > 18.5) continue;

        let tooClose = false;
        for (let s = 0; s < CFG.STATIONS.length; s++) {
          const st = CFG.STATIONS[s];
          const d = Math.hypot(rx - st.x, rz - st.z);
          if (d < 46) { tooClose = true; break; }
        }
        // 避开星纪总站北向扩建保留区
        if (Math.abs(rx) < 62 && rz > 58 && rz < 156) tooClose = true;
        // 避开南北中轴与东西主走廊
        if (Math.abs(rx) < 22 && rz > -120 && rz < 130) tooClose = true;
        if (rz > 150) tooClose = true;
        if (rx > -32 && rx < 100 && rz > -56 && rz < 12) tooClose = true;
        if (tooClose) continue;

        if (y > 9.5 && hash2(i, 77) > 0.4) {
          rockPositions.push({ x: rx, y, z: rz, s: 0.8 + hash2(i, 5) * 1.4 });
        } else {
          treePositions.push({ x: rx, y, z: rz, s: 0.75 + hash2(i, 9) * 0.7 });
        }
      }

      const trunkGeo = new THREE.CylinderGeometry(0.24, 0.36, 1.8, 6);
      trunkGeo.translate(0, 0.9, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(0x7c5c40), roughness: 0.9 });
      const crownGeo = new THREE.ConeGeometry(1.75, 4.4, 7);
      crownGeo.translate(0, 3.6, 0);
      const crownMat = new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(0x628f58), roughness: 0.85 });

      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
      const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treePositions.length);
      crowns.castShadow = true;
      crowns.receiveShadow = true;

      const dummy = new THREE.Object3D();
      treePositions.forEach((p, idx) => {
        dummy.position.set(p.x, p.y - 0.15, p.z);
        dummy.rotation.set(0, hash2(idx, 3) * Math.PI * 2, 0);
        dummy.scale.set(p.s, p.s, p.s);
        dummy.updateMatrix();
        trunks.setMatrixAt(idx, dummy.matrix);
        crowns.setMatrixAt(idx, dummy.matrix);
      });
      this.decorGroup.add(trunks, crowns);

      if (rockPositions.length > 0) {
        const rockGeo = new THREE.DodecahedronGeometry(1.4, 0);
        const rockMat = new THREE.MeshStandardMaterial({ color: window.SteamRail.linColor(PAL.rockSlope), roughness: 0.92 });
        const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockPositions.length);
        rockPositions.forEach((p, idx) => {
          dummy.position.set(p.x, p.y + 0.3, p.z);
          dummy.rotation.set(hash2(idx, 1), hash2(idx, 2), hash2(idx, 4));
          dummy.scale.set(p.s * 1.2, p.s * 0.75, p.s);
          dummy.updateMatrix();
          rocks.setMatrixAt(idx, dummy.matrix);
        });
        this.decorGroup.add(rocks);
      }
    }

    update(dt, elapsed) {
      if (this.waterMesh) {
        this.waterMesh.position.y = this.waterLevel + Math.sin(elapsed * 1.2) * 0.04;
      }
    }
  }

  window.SteamRail.WorldTerrain = WorldTerrain;
})();
