/**
 * mega_city_lod6_stress.js — 2.4km 大尺度现代城市 6 级双因子 LOD 实时抽稀压测场（2,400+ 栋）
 * 对标中世纪 V4.3 20km 压测场景：
 *  - 覆盖 11 套现代建筑（CBD/中高密 6 套 + 外围低密 1F/2F/3F 5 套）+ 陆家嘴核心地标
 *  - 全部建筑按每帧（相机变动触发）执行 max(heightLod, distLod) 实时 6 级 InstancedMesh 分池抽稀
 *  - 支持自然建筑色与「LOD 热力色」一键切换，直观验收 6 层同心环抽稀效果
 */
(function () {
  'use strict';

  window.Diorama3D = window.Diorama3D || {};

  function createRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /**
   * 通用 6 级 InstancedMesh 实时双因子 LOD 管理器
   * 可同时服务「上海沙盘 (310栋)」与「2.4km 压测场 (2400+栋)」
   */
  function createDynamicLOD6Manager(parentGroup, itemsByArch, catalogById, mats, flatMats) {
    const { srgb, ModernLOD6 } = window.Diorama3D;
    const heatCols = ModernLOD6.LOD_HEAT_COLORS.map(h => srgb(h));
    const archKeys = Object.keys(itemsByArch);
    const pools = {}; // archKey -> [im0..im5]
    let totalCount = 0;

    for (const archId of archKeys) {
      const list = itemsByArch[archId];
      if (!list || !list.length) continue;
      totalCount += list.length;
      const asset = catalogById[archId];
      const lodArr = [];
      for (let l = 0; l < 6; l++) {
        const tier = asset.lods.levels[l];
        const mat = tier.useFlatMat ? (flatMats[asset.matKey] || flatMats.cityClay) : (mats[asset.matKey] || mats.cityClay);
        const im = new THREE.InstancedMesh(tier.geo, mat, list.length);
        im.count = 0;
        im.frustumCulled = false;
        im.castShadow = l <= 2;
        im.receiveShadow = l <= 3;
        parentGroup.add(im);
        lodArr.push(im);
      }
      pools[archId] = lodArr;
    }

    const lodCounts = [0, 0, 0, 0, 0, 0];
    let lastCamPos = new THREE.Vector3(1e9, 1e9, 1e9);
    let lastCfgSig = '';
    let lastHeat = false;

    function update(camera, lodCfg, heatMode, force) {
      const sig = `${lodCfg.h0},${lodCfg.h1},${lodCfg.h2},${lodCfg.h3},${lodCfg.h4},${lodCfg.distMul}`;
      if (!force && lastHeat === !!heatMode && lastCfgSig === sig && camera.position.distanceToSquared(lastCamPos) < 4.0) {
        return lodCounts;
      }
      lastCamPos.copy(camera.position);
      lastCfgSig = sig;
      lastHeat = !!heatMode;

      lodCounts.fill(0);
      const cx = camera.position.x;
      const cy = Math.max(0, camera.position.y);
      const cz = camera.position.z;

      for (const archId of archKeys) {
        const list = itemsByArch[archId];
        const lodArr = pools[archId];
        if (!lodArr) continue;
        const idxPerLod = [0, 0, 0, 0, 0, 0];

        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          const dx = b.x - cx;
          const dy = b.y - cy;
          const dz = b.z - cz;
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const lod = ModernLOD6.computeDualFactorLOD(cy, dist, lodCfg);
          const slot = idxPerLod[lod]++;
          const im = lodArr[lod];
          im.setMatrixAt(slot, b.matrix);
          im.setColorAt(slot, heatMode ? heatCols[lod] : b.tint);
          lodCounts[lod]++;
        }

        for (let l = 0; l < 6; l++) {
          const im = lodArr[l];
          im.count = idxPerLod[l];
          im.visible = im.count > 0;
          if (im.count > 0) {
            im.instanceMatrix.needsUpdate = true;
            if (im.instanceColor) im.instanceColor.needsUpdate = true;
          }
        }
      }
      return lodCounts;
    }

    return { update, lodCounts, totalCount };
  }

  /**
   * 构建 2.4km × 2.4km 大尺度现代城市 6 级双因子压测场（约 2,400 栋建筑 + 十字主干道网）
   */
  function buildMegaCityStressScene(stressRoot, mats, flatMats, catalogObj) {
    const { srgb } = window.Diorama3D;
    const byId = catalogObj.byId;
    const rng = createRng(20261216);

    // 1. 广袤现代城市基底（3.6km × 3.6km 浅绿暖灰大地 + 2.4km 城市区底板）
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(5200, 5200),
      new THREE.MeshStandardMaterial({ color: srgb(0x9fb88a), roughness: 0.96, metalness: 0.0 })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.35;
    outerGround.receiveShadow = true;
    stressRoot.add(outerGround);

    const cityPad = new THREE.Mesh(
      new THREE.BoxGeometry(2460, 0.35, 2460),
      new THREE.MeshStandardMaterial({ color: srgb(0xc8c5bc), roughness: 0.94, metalness: 0.0 })
    );
    cityPad.position.y = -0.18;
    cityPad.receiveShadow = true;
    stressRoot.add(cityPad);

    // 2. 井字形高速/主干道网（间距 300m，清晰划分街区）
    const roadMat = new THREE.MeshStandardMaterial({ color: srgb(0x4b525a), roughness: 0.88, metalness: 0.02 });
    const lineMat = new THREE.MeshStandardMaterial({ color: srgb(0xe5bd42), roughness: 0.85, metalness: 0.0 });
    for (let k = -4; k <= 4; k++) {
      const pos = k * 300;
      const rw = (k === 0) ? 26 : 16;
      const rx = new THREE.Mesh(new THREE.BoxGeometry(2460, 0.12, rw), roadMat);
      rx.position.set(0, 0.04, pos);
      rx.receiveShadow = true;
      stressRoot.add(rx);

      const rz = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.12, 2460), roadMat);
      rz.position.set(pos, 0.04, 0);
      rz.receiveShadow = true;
      stressRoot.add(rz);

      if (k === 0) {
        const lx = new THREE.Mesh(new THREE.BoxGeometry(2460, 0.04, 0.6), lineMat);
        lx.position.set(0, 0.11, 0);
        stressRoot.add(lx);
        const lz = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.04, 2460), lineMat);
        lz.position.set(0, 0.11, 0);
        stressRoot.add(lz);
      }
    }

    // 3. 中心 CBD 地标（陆家嘴四件套，1.6x 尺度突出天际线中心）
    const landmarks = [
      { id: 'cbd_shanghai_tower', x: 35, z: -32, s: 1.85, ry: 0.2 },
      { id: 'cbd_swfc', x: 76, z: -26, s: 1.85, ry: -0.2 },
      { id: 'cbd_jinmao', x: 52, z: -64, s: 1.85, ry: 0.0 },
      { id: 'cbd_oriental_pearl', x: -34, z: -42, s: 1.85, ry: 0.0 },
    ];
    for (const lm of landmarks) {
      const m = new THREE.Mesh(byId[lm.id].geo, mats[byId[lm.id].matKey] || mats.landmarkGlass);
      m.position.set(lm.x, 0, lm.z);
      m.scale.setScalar(lm.s);
      m.rotation.y = lm.ry;
      m.castShadow = true;
      m.receiveShadow = true;
      stressRoot.add(m);
    }

    // 4. 在 2.4km × 2.4km 街区中按同心密度梯度生成 2,400+ 栋现代建筑（覆盖全部 11 套现代建筑）
    const archIds = [
      'mod_high_tower', 'mod_comm_plaza', 'mod_twin_slab', 'mod_stepped_apt',
      'mod_l_courtyard', 'mod_pitched_villa',
      'low_3f_apartment', 'low_2f_clinic_cafe', 'low_2f_townhouse', 'low_1f_shop', 'low_1f_bungalow',
    ];
    const itemsByArch = {};
    archIds.forEach(id => { itemsByArch[id] = []; });

    const tintPalette = [0xffffff, 0xfcf8f0, 0xf5efe4, 0xf2f5f8, 0xf9f3ea].map(srgb);
    const dummy = new THREE.Object3D();

    const step = 36;
    for (let gx = -1140; gx <= 1140; gx += step) {
      for (let gz = -1140; gz <= 1140; gz += step) {
        // 避开井字形主干道（每 300m 一条）
        const modX = Math.abs(((gx + 150) % 300 + 300) % 300 - 150);
        const modZ = Math.abs(((gz + 150) % 300 + 300) % 300 - 150);
        if (modX < 20 || modZ < 20) continue;
        // 避开中心地标广场
        const r = Math.hypot(gx, gz);
        if (r < 92) continue;

        const density = r < 420 ? 0.88 : (r < 820 ? 0.74 : 0.56);
        if (rng() > density) continue;

        const x = gx + (rng() - 0.5) * 8.0;
        const z = gz + (rng() - 0.5) * 8.0;

        let chosen;
        const u = rng();
        if (r < 340) {
          // CBD 核心高密区
          if (u < 0.34) chosen = 'mod_high_tower';
          else if (u < 0.58) chosen = 'mod_comm_plaza';
          else if (u < 0.80) chosen = 'mod_twin_slab';
          else chosen = 'mod_stepped_apt';
        } else if (r < 760) {
          // 中高密过渡带（3F–8F）
          if (u < 0.22) chosen = 'mod_stepped_apt';
          else if (u < 0.42) chosen = 'mod_l_courtyard';
          else if (u < 0.62) chosen = 'low_3f_apartment';
          else if (u < 0.78) chosen = 'mod_twin_slab';
          else if (u < 0.90) chosen = 'low_2f_clinic_cafe';
          else chosen = 'mod_pitched_villa';
        } else {
          // 外围低密度郊区（1F–3F 社区梯度）
          if (u < 0.24) chosen = 'low_1f_bungalow';
          else if (u < 0.44) chosen = 'low_1f_shop';
          else if (u < 0.66) chosen = 'low_2f_townhouse';
          else if (u < 0.82) chosen = 'low_2f_clinic_cafe';
          else if (u < 0.93) chosen = 'low_3f_apartment';
          else chosen = 'mod_pitched_villa';
        }

        const scaleFoot = 2.0 + rng() * 0.75;
        const scaleH = (r < 340 ? 2.4 : (r < 760 ? 1.85 : 1.55)) + rng() * 0.75;
        const yaw = Math.floor(rng() * 4) * (Math.PI * 0.5);

        dummy.position.set(x, 0, z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(scaleFoot, scaleH, scaleFoot);
        dummy.updateMatrix();

        itemsByArch[chosen].push({
          x,
          y: 0,
          z,
          matrix: dummy.matrix.clone(),
          tint: tintPalette[Math.floor(rng() * tintPalette.length)],
        });
      }
    }

    const manager = createDynamicLOD6Manager(stressRoot, itemsByArch, byId, mats, flatMats);
    return manager;
  }

  window.Diorama3D.createDynamicLOD6Manager = createDynamicLOD6Manager;
  window.Diorama3D.buildMegaCityStressScene = buildMegaCityStressScene;
})();
