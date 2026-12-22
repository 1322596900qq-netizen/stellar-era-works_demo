// cross_era_lod6_engine.js — Gemini03 V7.2 Unified World-6 / Building-3 Dual-Factor LOD Engine
// Supports:
//   1) 84 Sculta Modern & Industrial GLB Models (dual-channel solid + glass/neon InstancedMesh LOD0-LOD2)
//   2) Gemini05 Parisian Zinc-Slate Old-Town 250m Spatial-Chunked Lossless 3-Tier LOD0-LOD2
//   3) Hero Landmarks (Cathedral & Red Brick Church) 3-Tier LOD0-LOD2
//   4) World/Tree LOD0-LOD5 -> Building LOD0-LOD2 strict mapping (0/1->0, 2/3->1, 4/5->2)
(function (global) {
  'use strict';

  const THREE = global.THREE;
  global.City3D = global.City3D || {};

  const DEFAULT_LOD_CFG = {
    h0: 85,
    h1: 190,
    h2: 380,
    h3: 780,
    h4: 1850,
    distMul: 1.85,
  };

  const LOD_META = [
    { idx: 0, bLod: 0, key: 'lod0', badge: '世界L0 · 房L0/树L0', name: '街景全量精模', range: '0–85m',     heatHex: 0x38bdf8, targetCamY: 48 },
    { idx: 1, bLod: 0, key: 'lod1', badge: '世界L1 · 房L0/树L1', name: '街区低空精模', range: '85–190m',   heatHex: 0x38bdf8, targetCamY: 135 },
    { idx: 2, bLod: 1, key: 'lod2', badge: '世界L2 · 房L1/树L2', name: '城区中空中模', range: '190–380m',  heatHex: 0xfacc15, targetCamY: 280 },
    { idx: 3, bLod: 1, key: 'lod3', badge: '世界L3 · 房L1/树L3', name: '跨时代中模',   range: '380–780m',  heatHex: 0xfacc15, targetCamY: 560 },
    { idx: 4, bLod: 2, key: 'lod4', badge: '世界L4 · 房L2/树L4', name: '全城高空保真', range: '780–1850m', heatHex: 0xfb923c, targetCamY: 1240 },
    { idx: 5, bLod: 2, key: 'lod5', badge: '世界L5 · 房L2/树L5', name: '星球视距保真', range: '1850m+',    heatHex: 0xfb923c, targetCamY: 2850 },
  ];

  const BLDG_HEAT_HEX = [0x38bdf8, 0xfacc15, 0xfb923c];

  function srgbColor(hex) {
    const c = new THREE.Color(hex);
    if (c.convertSRGBToLinear) c.convertSRGBToLinear();
    return c;
  }

  function worldLodToBuildingLod(worldLod) {
    const B6 = global.MedievalAssets && global.MedievalAssets.BuildingLOD6;
    if (B6 && typeof B6.worldLodToBuildingLod === 'function') {
      return B6.worldLodToBuildingLod(worldLod);
    }
    const w = Math.max(0, Math.min(5, worldLod | 0));
    return w <= 1 ? 0 : (w <= 3 ? 1 : 2);
  }

  function computeDualFactorLOD(camY, dist, cfg, forceLod) {
    if (forceLod !== undefined && forceLod !== null && forceLod >= 0 && forceLod <= 5) {
      return forceLod | 0;
    }
    const c = cfg || DEFAULT_LOD_CFG;
    const m = c.distMul || 1.85;
    let hLod = 5;
    if (camY < c.h0) hLod = 0;
    else if (camY < c.h1) hLod = 1;
    else if (camY < c.h2) hLod = 2;
    else if (camY < c.h3) hLod = 3;
    else if (camY < c.h4) hLod = 4;

    let dLod = 5;
    if (dist < c.h0 * m) dLod = 0;
    else if (dist < c.h1 * m) dLod = 1;
    else if (dist < c.h2 * m) dLod = 2;
    else if (dist < c.h3 * m) dLod = 3;
    else if (dist < c.h4 * m) dLod = 4;

    return hLod > dLod ? hLod : dLod;
  }

  // ==================== 1. Sculta 84-Asset GLB 3-Tier InstancedMesh System (B0/B1/B2) ====================
  function createScultaModernLOD6System(parentGroup, scultaCatalog, placementsById) {
    const heatCols = BLDG_HEAT_HEX.map(srgbColor);
    const tintPalette = [0xffffff, 0xfcfaf6, 0xf6f8fb, 0xfaf5ee, 0xf3f6fa].map(srgbColor);
    const dummy = new THREE.Object3D();

    const solidMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.14,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.52,
      emissive: srgbColor(0x1b2b3e),
      emissiveIntensity: 0.24,
    });
    const lod2Mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.14,
    });
    [solidMat, accentMat, lod2Mat].forEach((m) => { m._v63Owned = true; });

    const pools = {};
    const itemsByKey = {};
    let totalCount = 0;
    let activeModels = 0;

    Object.keys(placementsById).forEach((assetId) => {
      const list = placementsById[assetId];
      const asset = scultaCatalog[assetId];
      if (!list || !list.length || !asset || !asset.lods) return;

      const packed = [];
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.rotY || 0, 0);
        dummy.scale.set(it.sx || 1, it.sy || 1, it.sz || 1);
        dummy.updateMatrix();
        packed.push({
          x: it.x,
          y: it.y,
          z: it.z,
          matrix: dummy.matrix.clone(),
          tint: it.tint ? srgbColor(it.tint) : tintPalette[i % tintPalette.length],
        });
      }
      itemsByKey[assetId] = packed;
      totalCount += packed.length;
      activeModels++;

      const lodArr = [];
      for (let bLod = 0; bLod < 3; bLod++) {
        const tier = asset.lods[bLod];
        const pair = { solid: null, accent: null };
        if (tier && tier.solid) {
          const imS = new THREE.InstancedMesh(tier.solid, bLod === 2 ? lod2Mat : solidMat, packed.length);
          imS.count = 0;
          imS.frustumCulled = false;
          imS.castShadow = bLod <= 1;
          imS.receiveShadow = true;
          parentGroup.add(imS);
          pair.solid = imS;
        }
        if (tier && tier.accent) {
          const imA = new THREE.InstancedMesh(tier.accent, accentMat, packed.length);
          imA.count = 0;
          imA.frustumCulled = false;
          imA.castShadow = false;
          imA.receiveShadow = true;
          parentGroup.add(imA);
          pair.accent = imA;
        }
        lodArr.push(pair);
      }
      pools[assetId] = lodArr;
    });

    const bLodCounts = [0, 0, 0];
    let lastCamPos = new THREE.Vector3(1e9, 1e9, 1e9);
    let lastSig = '';

    function update(camera, lodCfg, heatMode, forceLod, force) {
      const sig = `${lodCfg.h0},${lodCfg.h1},${lodCfg.h2},${lodCfg.h3},${lodCfg.h4},${lodCfg.distMul},${!!heatMode},${forceLod}`;
      if (!force && lastSig === sig && camera.position.distanceToSquared(lastCamPos) < 4.0) {
        return bLodCounts;
      }
      lastCamPos.copy(camera.position);
      lastSig = sig;

      bLodCounts.fill(0);
      const cx = camera.position.x;
      const cy = Math.max(0, camera.position.y);
      const cz = camera.position.z;

      const keys = Object.keys(pools);
      for (let ki = 0; ki < keys.length; ki++) {
        const key = keys[ki];
        const list = itemsByKey[key];
        const lodArr = pools[key];
        const idxPerLod = [0, 0, 0];

        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          const dx = b.x - cx;
          const dy = b.y - cy;
          const dz = b.z - cz;
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const wLod = computeDualFactorLOD(cy, dist, lodCfg, forceLod);
          const bLod = worldLodToBuildingLod(wLod);
          const slot = idxPerLod[bLod]++;
          const pair = lodArr[bLod];
          const col = heatMode ? heatCols[bLod] : b.tint;
          if (pair.solid) {
            pair.solid.setMatrixAt(slot, b.matrix);
            pair.solid.setColorAt(slot, col);
          }
          if (pair.accent) {
            pair.accent.setMatrixAt(slot, b.matrix);
            pair.accent.setColorAt(slot, col);
          }
          bLodCounts[bLod]++;
        }

        for (let l = 0; l < 3; l++) {
          const cnt = idxPerLod[l];
          const pair = lodArr[l];
          if (pair.solid) {
            pair.solid.count = cnt;
            pair.solid.visible = cnt > 0;
            if (cnt > 0) {
              pair.solid.instanceMatrix.needsUpdate = true;
              if (pair.solid.instanceColor) pair.solid.instanceColor.needsUpdate = true;
            }
          }
          if (pair.accent) {
            pair.accent.count = cnt;
            pair.accent.visible = cnt > 0;
            if (cnt > 0) {
              pair.accent.instanceMatrix.needsUpdate = true;
              if (pair.accent.instanceColor) pair.accent.instanceColor.needsUpdate = true;
            }
          }
        }
      }
      return bLodCounts;
    }

    function dispose() {
      Object.keys(pools).forEach((k) => {
        pools[k].forEach((pair) => {
          if (pair.solid && pair.solid.parent) pair.solid.parent.remove(pair.solid);
          if (pair.accent && pair.accent.parent) pair.accent.parent.remove(pair.accent);
        });
      });
    }

    return { update, dispose, bLodCounts, totalCount, activeModels };
  }

  // ==================== 2. Old-Town 250m Spatial-Chunked 3-Tier Building LOD (Lossless Gemini05 LOD0-LOD2) ====================
  function createOldTownChunkLOD6(parentGroup, subBlockEntries, barcelonaMats, mergeByMatFn) {
    const CHUNK_SIZE = 250;
    const chunkMap = new Map();

    for (let i = 0; i < subBlockEntries.length; i++) {
      const e = subBlockEntries[i];
      const gx = Math.floor(e.cx / CHUNK_SIZE);
      const gz = Math.floor(e.cz / CHUNK_SIZE);
      const key = `${gx}_${gz}`;
      if (!chunkMap.has(key)) chunkMap.set(key, { key, entries: [], sumX: 0, sumY: 0, sumZ: 0, parcels: 0 });
      const ch = chunkMap.get(key);
      ch.entries.push(e);
      ch.sumX += e.cx;
      ch.sumY += e.baseY;
      ch.sumZ += e.cz;
      ch.parcels += (e.parcelCount || 1);
    }

    const heatMats = BLDG_HEAT_HEX.map((hex) => {
      const hm = new THREE.MeshStandardMaterial({ color: srgbColor(hex), roughness: 0.80, metalness: 0.05 });
      hm._v63Owned = true;
      return hm;
    });

    const chunks = [];

    chunkMap.forEach((ch) => {
      const n = ch.entries.length;
      const cx = ch.sumX / n;
      const cy = ch.sumY / n;
      const cz = ch.sumZ / n;

      const g0 = new THREE.Group();
      const g1 = new THREE.Group();
      const g2 = new THREE.Group();

      for (let i = 0; i < n; i++) {
        const e = ch.entries[i];
        g0.add(e.groups[0]);
        g2.add(e.groups[2]);
      }
      const m0 = mergeByMatFn(g0, false);
      const m2 = mergeByMatFn(g2, false);
      // Share m0 for B0/B1 and lossless zinc-roof m2 for B2 (cuts peak old-town RAM in half, 0 OOM!)
      const tiers = [m0, m0, m2];
      const origMats = tiers.map((t) => {
        const list = [];
        t.traverse((o) => { if (o.isMesh) list.push({ mesh: o, mat: o.material }); });
        return list;
      });

      const chunkRoot = new THREE.Group();
      m0.visible = true;
      m2.visible = false;
      chunkRoot.add(m0);
      chunkRoot.add(m2);
      parentGroup.add(chunkRoot);

      chunks.push({
        key: ch.key,
        cx, cy, cz,
        subBlocks: n,
        parcels: ch.parcels,
        tiers,
        origMats,
        activeBLod: 0,
        sphere: new THREE.Sphere(new THREE.Vector3(cx, cy + 8, cz), CHUNK_SIZE * 0.90),
      });
    });

    const bLodSubBlockCounts = [0, 0, 0];
    const bLodParcelCounts = [0, 0, 0];
    const frustum = new THREE.Frustum();
    const projScreen = new THREE.Matrix4();
    let lastHeat = false;

    function update(camera, lodCfg, heatMode, forceLod) {
      camera.updateMatrixWorld();
      projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreen);

      bLodSubBlockCounts.fill(0);
      bLodParcelCounts.fill(0);

      const cx = camera.position.x;
      const cy = Math.max(0, camera.position.y);
      const cz = camera.position.z;
      const heatChanged = (lastHeat !== !!heatMode);
      lastHeat = !!heatMode;

      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        const inView = frustum.intersectsSphere(ch.sphere);
        const dist = Math.hypot(ch.cx - cx, ch.cy - cy, ch.cz - cz);
        const wLod = computeDualFactorLOD(cy, dist, lodCfg, forceLod);
        const bLod = worldLodToBuildingLod(wLod);

        const showHi = inView && (bLod <= 1);
        const showLo = inView && (bLod === 2);
        ch.tiers[0].visible = showHi;
        ch.tiers[2].visible = showLo;
        const activeTierIdx = showHi ? 0 : 2;
        if (inView && (heatChanged || ch.activeBLod !== bLod)) {
          const list = ch.origMats[activeTierIdx];
          for (let j = 0; j < list.length; j++) {
            list[j].mesh.material = heatMode ? heatMats[bLod] : list[j].mat;
          }
        }
        ch.activeBLod = bLod;
        if (inView) {
          bLodSubBlockCounts[bLod] += ch.subBlocks;
          bLodParcelCounts[bLod] += ch.parcels;
        }
      }
      return { lodSubBlockCounts: bLodSubBlockCounts, lodParcelCounts: bLodParcelCounts, totalChunks: chunks.length };
    }

    return { update, chunks, bLodSubBlockCounts, bLodParcelCounts };
  }

  // ==================== 3. Hero Landmark 3-Tier Building LOD (Cathedral & Red Brick Church) ====================
  function createHeroLandmarkLOD6(parentGroup, archId, builderFn, mats, scale) {
    const B6 = global.MedievalAssets && global.MedievalAssets.BuildingLOD6;
    const root = new THREE.Group();
    root.visible = false;
    const tiers = [];
    const entry = { id: archId, build: (m, opts) => builderFn(m, Object.assign({}, opts, { scale: scale || 1.0 })) };
    const worldProbe = ['lod0', 'lod2', 'lod4'];

    for (let bLod = 0; bLod < 3; bLod++) {
      let obj;
      if (B6 && B6.buildEntryLOD) {
        obj = B6.buildEntryLOD(entry, mats, { detail: worldProbe[bLod], scale: scale || 1.0 });
      } else {
        obj = builderFn(mats, { detail: ['high', 'medium', 'low'][bLod], scale: scale || 1.0 });
      }
      obj.visible = (bLod === 0);
      root.add(obj);
      tiers.push(obj);
    }
    parentGroup.add(root);

    function update(camera, lodCfg, forceLod) {
      if (!root.visible) return -1;
      const dist = camera.position.distanceTo(root.position);
      const wLod = computeDualFactorLOD(Math.max(0, camera.position.y), dist, lodCfg, forceLod);
      const bLod = worldLodToBuildingLod(wLod);
      for (let l = 0; l < 3; l++) tiers[l].visible = (l === bLod);
      return bLod;
    }

    return { root, tiers, update };
  }

  global.City3D.CrossEraLOD6 = {
    DEFAULT_LOD_CFG,
    LOD_META,
    worldLodToBuildingLod,
    computeDualFactorLOD,
    createScultaModernLOD6System,
    createOldTownChunkLOD6,
    createHeroLandmarkLOD6,
  };
})(window);
