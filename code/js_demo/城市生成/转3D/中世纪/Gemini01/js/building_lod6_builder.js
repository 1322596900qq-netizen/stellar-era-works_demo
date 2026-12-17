// building_lod6_builder.js — V4.6 Universal 6-Tier Medieval Building LOD (LOD0–LOD5)
// + Gemini03 V6.4 Parisian Haussmann Standing-Seam Zinc Roof Theme ('paris_zinc' vs 'terracotta')
(function (global) {
  'use strict';

  const THREE = global.THREE;
  window.MedievalAssets = window.MedievalAssets || {};
  const A = window.MedievalAssets;

  let activeBuildingTheme = 'terracotta'; // 'terracotta' | 'paris_zinc'

  function seededRand(seed) {
    let s = (seed | 0) || 1;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // Exact Gemini03 V6.4 Parisian Haussmann Standing-Seam Zinc / Slate Blue-Grey Roof Texture
  function makeParisZincTex(baseRgb, seed) {
    const sz = 256;
    const c = document.createElement('canvas');
    c.width = sz;
    c.height = sz;
    const ctx = c.getContext('2d');
    const rand = seededRand(seed);
    ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
    ctx.fillRect(0, 0, sz, sz);
    const cols = 16;
    const colW = sz / cols;
    for (let i = 0; i < cols; i++) {
      const d = Math.round((rand() - 0.5) * 14);
      ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, baseRgb[0] + d))},${Math.max(0, Math.min(255, baseRgb[1] + d))},${Math.max(0, Math.min(255, baseRgb[2] + d + 2))})`;
      ctx.fillRect(i * colW + 1, 0, colW - 2, sz);
      // Standing-seam ridge shadow & specular highlight
      ctx.fillStyle = 'rgba(28,36,46,0.28)';
      ctx.fillRect(i * colW, 0, 1.5, sz);
      ctx.fillStyle = 'rgba(220,230,242,0.16)';
      ctx.fillRect(i * colW + 1.5, 0, 1, sz);
    }
    // Subtle horizontal zinc/slate lap joints
    for (let y = 0; y < sz; y += 32) {
      ctx.fillStyle = 'rgba(30,38,48,0.12)';
      ctx.fillRect(0, y, sz, 1);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return tex;
  }

  let _zincTexCache = null;
  function getZincTextures() {
    if (!_zincTexCache) {
      _zincTexCache = {
        zincA: makeParisZincTex([118, 130, 144], 301), // Classic Haussmann zinc blue-grey
        zincB: makeParisZincTex([136, 146, 158], 307), // Weathered light zinc
        zincC: makeParisZincTex([96, 108, 122], 313),  // Deep slate-zinc
      };
    }
    return _zincTexCache;
  }

  // Backup original material states once so switching between terracotta & paris_zinc is 100% lossless
  const _origMatBackup = new WeakMap();
  function backupMat(m) {
    if (!m || _origMatBackup.has(m)) return;
    _origMatBackup.set(m, {
      map: m.map,
      bumpMap: m.bumpMap,
      bumpScale: m.bumpScale,
      color: m.color ? m.color.clone() : new THREE.Color(0xffffff),
      roughness: m.roughness,
      metalness: m.metalness,
    });
  }

  function restoreMat(m) {
    if (!m || !_origMatBackup.has(m)) return;
    const b = _origMatBackup.get(m);
    m.map = b.map;
    m.bumpMap = b.bumpMap;
    m.bumpScale = b.bumpScale;
    if (m.color) m.color.copy(b.color);
    m.roughness = b.roughness;
    m.metalness = b.metalness;
    m.needsUpdate = true;
  }

  function applyThemeToMaterials(theme, mats) {
    activeBuildingTheme = (theme === 'paris_zinc') ? 'paris_zinc' : 'terracotta';
    if (!mats) return activeBuildingTheme;

    const zinc = getZincTextures();
    const roofKeys = [
      ['roofOrange', zinc.zincA, 0.62, 0.22],
      ['roofTerracotta', zinc.zincB, 0.64, 0.18],
      ['roofSlate', zinc.zincC, 0.60, 0.24],
    ];
    const wallKeys = ['plasterCream', 'plasterWarm', 'plasterOchre', 'plaster'];

    roofKeys.forEach(([k, zTex, r, met]) => {
      const m = mats[k];
      if (!m) return;
      backupMat(m);
      if (activeBuildingTheme === 'paris_zinc') {
        m.map = zTex;
        m.bumpMap = null;
        m.bumpScale = 0;
        if (m.color) m.color.setHex(0xffffff);
        m.roughness = r;
        m.metalness = met;
        m.needsUpdate = true;
      } else {
        restoreMat(m);
      }
    });

    // Harmonize plaster facades subtly to Lutetian cream-limestone in paris_zinc mode
    wallKeys.forEach((k) => {
      const m = mats[k];
      if (!m) return;
      backupMat(m);
      if (activeBuildingTheme === 'paris_zinc') {
        if (m.color) {
          m.color.setHex(0xefeae0);
          if (m.color.convertSRGBToLinear) m.color.convertSRGBToLinear();
        }
        m.roughness = 0.85;
        m.metalness = 0.02;
        m.needsUpdate = true;
      } else {
        restoreMat(m);
      }
    });

    // Clear flat material cache whenever theme changes so LOD2–LOD5 re-sample fresh zinc/terracotta colors!
    _flatMatCache = new WeakMap();
    return activeBuildingTheme;
  }

  // Exact sRGB-to-Linear average color sampling from CanvasTexture
  const _texColorCache = new WeakMap();
  function sampleTextureLinearColor(tex) {
    if (!tex) return null;
    if (_texColorCache.has(tex)) return _texColorCache.get(tex);
    const img = tex.image;
    if (!img || !img.width || !img.height) return null;
    try {
      const c = document.createElement('canvas');
      c.width = 24;
      c.height = 24;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 24, 24);
      const d = ctx.getImageData(0, 0, 24, 24).data;
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 20) {
          r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
        }
      }
      if (n === 0) return null;
      const col = new THREE.Color(r / (n * 255), g / (n * 255), b / (n * 255));
      if (col.convertSRGBToLinear) col.convertSRGBToLinear();
      _texColorCache.set(tex, col);
      return col;
    } catch (e) {
      return null;
    }
  }

  function makeFlatMat(hexSRGB, roughness, metalness) {
    const col = new THREE.Color(hexSRGB);
    if (col.convertSRGBToLinear) col.convertSRGBToLinear();
    return new THREE.MeshStandardMaterial({
      color: col,
      roughness: roughness !== undefined ? roughness : 0.86,
      metalness: metalness !== undefined ? metalness : 0.0,
    });
  }

  let _flatMatCache = new WeakMap();
  function toFlatMatteMaterial(mat) {
    if (!mat) return mat;
    if (Array.isArray(mat)) return mat.map(toFlatMatteMaterial);
    if (_flatMatCache.has(mat)) return _flatMatCache.get(mat);
    let col = mat.color ? mat.color.clone() : new THREE.Color(1, 1, 1);
    if (mat.map) {
      const sampled = sampleTextureLinearColor(mat.map);
      if (sampled) col.multiply(sampled);
    }
    const flat = new THREE.MeshStandardMaterial({
      color: col,
      roughness: Math.max(0.68, mat.roughness !== undefined ? mat.roughness : 0.84),
      metalness: Math.min(0.18, mat.metalness || 0.0),
      side: mat.side !== undefined ? mat.side : THREE.FrontSide,
    });
    _flatMatCache.set(mat, flat);
    return flat;
  }

  // Harmonize any locally-constructed orange/red terracotta roof meshes inside custom builders
  // when paris_zinc theme is active (while preserving Red Brick Gothic Church landmark!)
  function harmonizeLocalRoofMeshes(root, archetypeId, mats) {
    if (activeBuildingTheme !== 'paris_zinc') return;
    if (archetypeId === 'red_brick_gothic_church' || archetypeId === 'white_gothic_cathedral') return;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const roofCutoffY = box.min.y + (box.max.y - box.min.y) * 0.42;
    const zincMat = mats && mats.roofOrange ? mats.roofOrange : makeFlatMat(0x768290, 0.62, 0.22);

    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const m = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (!m || !m.color) return;
      // Already using shared zinc material
      if (m === mats.roofOrange || m === mats.roofTerracotta || m === mats.roofSlate) return;
      const col = m.color.clone();
      if (m.map) {
        const s = sampleTextureLinearColor(m.map);
        if (s) col.multiply(s);
      }
      // Convert back to approximate sRGB to check warm orange/terracotta roof hue
      const sr = Math.pow(Math.max(0, col.r), 1 / 2.2);
      const sg = Math.pow(Math.max(0, col.g), 1 / 2.2);
      const sb = Math.pow(Math.max(0, col.b), 1 / 2.2);
      const isWarmTerracotta = sr > 0.55 && (sr - sb) > 0.25 && sg < sr * 0.78;
      if (isWarmTerracotta) {
        const mb = new THREE.Box3().setFromObject(obj);
        const cy = (mb.min.y + mb.max.y) * 0.5;
        if (cy >= roofCutoffY) {
          obj.material = zincMat;
        }
      }
    });
  }

  function countTriangles(root) {
    let tris = 0;
    let meshes = 0;
    root.traverse((obj) => {
      if (obj.isMesh && obj.geometry && obj.visible) {
        meshes++;
        const g = obj.geometry;
        if (g.index) tris += g.index.count / 3;
        else if (g.attributes && g.attributes.position) tris += g.attributes.position.count / 3;
      }
    });
    return { tris: Math.round(tris), meshes };
  }

  function createGablePrismGeometry(width, height, length, ridgeAlongX) {
    const hw = width * 0.5;
    const hl = length * 0.5;
    const g = new THREE.BufferGeometry();
    let verts;
    if (!ridgeAlongX) {
      const p0 = [-hw, 0, -hl], p1 = [hw, 0, -hl], p2 = [hw, 0, hl], p3 = [-hw, 0, hl];
      const r0 = [0, height, -hl], r1 = [0, height, hl];
      verts = new Float32Array([
        ...p3, ...r1, ...r0, ...p3, ...r0, ...p0,
        ...p1, ...r0, ...r1, ...p1, ...r1, ...p2,
        ...p3, ...p2, ...r1,
        ...p1, ...p0, ...r0,
      ]);
    } else {
      const p0 = [-hw, 0, -hl], p1 = [hw, 0, -hl], p2 = [hw, 0, hl], p3 = [-hw, 0, hl];
      const r0 = [-hw, height, 0], r1 = [hw, height, 0];
      verts = new Float32Array([
        ...p3, ...p2, ...r1, ...p3, ...r1, ...r0,
        ...p1, ...p0, ...r0, ...p1, ...r0, ...r1,
        ...p0, ...p3, ...r0,
        ...p2, ...p1, ...r1,
      ]);
    }
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }

  function createHipRoofGeometry(width, height, length, ridgeRatio) {
    const hw = width * 0.5;
    const hl = length * 0.5;
    const rr = ridgeRatio !== undefined ? ridgeRatio : 0.45;
    const alongX = width >= length;
    const rx = alongX ? hw * rr : 0;
    const rz = alongX ? 0 : hl * rr;
    const b0 = [-hw, 0, -hl], b1 = [hw, 0, -hl], b2 = [hw, 0, hl], b3 = [-hw, 0, hl];
    const t0 = [-rx, height, -rz], t1 = [rx, height, rz];
    const verts = [];
    if (alongX) {
      verts.push(...b3, ...b2, ...t1, ...b3, ...t1, ...t0);
      verts.push(...b1, ...b0, ...t0, ...b1, ...t0, ...t1);
      verts.push(...b0, ...b3, ...t0);
      verts.push(...b2, ...b1, ...t1);
    } else {
      verts.push(...b3, ...t1, ...t0, ...b3, ...t0, ...b0);
      verts.push(...b1, ...t0, ...t1, ...b1, ...t1, ...b2);
      verts.push(...b3, ...b2, ...t1);
      verts.push(...b1, ...b0, ...t0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    g.computeVertexNormals();
    return g;
  }

  function createOpenWallBox(w, h, l) {
    const hw = w * 0.5, hl = l * 0.5;
    const verts = new Float32Array([
      -hw, 0, hl,  hw, 0, hl,  hw, h, hl,  -hw, 0, hl,  hw, h, hl, -hw, h, hl,
       hw, 0,-hl, -hw, 0,-hl, -hw, h,-hl,   hw, 0,-hl, -hw, h,-hl,  hw, h,-hl,
      -hw, 0,-hl, -hw, 0, hl, -hw, h, hl,  -hw, 0,-hl, -hw, h, hl, -hw, h,-hl,
       hw, 0, hl,  hw, 0,-hl,  hw, h,-hl,   hw, 0, hl,  hw, h,-hl,  hw, h, hl,
    ]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }

  function createWallBox(w, h, l, mat, yBottom) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat);
    mesh.position.y = (yBottom || 0) + h * 0.5;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function getMeshWorldSize(mesh) {
    mesh.updateWorldMatrix(true, false);
    const box = new THREE.Box3().setFromObject(mesh);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    return { box, size, center, vol: size.x * size.y * size.z, maxDim: Math.max(size.x, size.y, size.z), minDim: Math.min(size.x, size.y, size.z) };
  }

  function getMaterialLuminance(mat) {
    if (!mat) return 0.5;
    const m = Array.isArray(mat) ? mat[0] : mat;
    if (!m || !m.color) return 0.5;
    const col = m.color.clone();
    if (m.map) {
      const s = sampleTextureLinearColor(m.map);
      if (s) col.multiply(s);
    }
    return 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b;
  }

  // Theme-aware flat matte palette for LOD4 & LOD5
  function getArchetypePalette(archetypeId, mats) {
    const isZinc = activeBuildingTheme === 'paris_zinc';
    const flat = (m, fallbackHex, rough, met) => (m ? toFlatMatteMaterial(m) : makeFlatMat(fallbackHex, rough, met));

    if (archetypeId === 'white_gothic_cathedral') {
      return {
        wall: makeFlatMat(0xdcd9d0, 0.86, 0.0),
        roof: makeFlatMat(0x525d6b, 0.84, 0.04),
        spire: makeFlatMat(0x3a4452, 0.82, 0.06),
      };
    }
    if (archetypeId === 'red_brick_gothic_church') {
      return {
        wall: makeFlatMat(0x984636, 0.88, 0.0),
        roof: makeFlatMat(0x4a5460, 0.82, 0.05),
        spire: makeFlatMat(0x36404a, 0.82, 0.06),
      };
    }
    if (isZinc) {
      return {
        wall: archetypeId === 'castle_gatehouse' || archetypeId === 'castle_keep' || archetypeId === 'castle_donjon' || archetypeId === 'watchtower'
          ? makeFlatMat(0xb8b2a6, 0.86, 0.02)
          : makeFlatMat(0xe6e0d4, 0.85, 0.02), // Lutetian cream limestone
        roof: makeFlatMat(0x768290, 0.64, 0.18),     // Parisian zinc A [118,130,144]
        roofAlt: makeFlatMat(0x606c7a, 0.62, 0.20),  // Parisian zinc C [96,108,122]
        arch: makeFlatMat(0x282b30, 0.92, 0.0),
      };
    }
    if (archetypeId === 'castle_gatehouse' || archetypeId === 'castle_keep' || archetypeId === 'castle_donjon' || archetypeId === 'watchtower') {
      return {
        wall: flat(mats && (mats.castleStone || mats.towerStone), 0xaba79e, 0.88, 0.0),
        roof: flat(mats && mats.roofOrange, 0xc96432, 0.82, 0.0),
        roofAlt: flat(mats && mats.roofTerracotta, 0xb24a28, 0.82, 0.0),
        arch: makeFlatMat(0x282b30, 0.92, 0.0),
      };
    }
    return {
      wall: flat(mats && (mats.plasterCream || mats.plasterWarm), 0xd8cdb8, 0.86, 0.0),
      roof: flat(mats && mats.roofOrange, 0xc86232, 0.82, 0.0),
      roofAlt: flat(mats && mats.roofTerracotta, 0xa84326, 0.82, 0.0),
      arch: makeFlatMat(0x282b30, 0.92, 0.0),
    };
  }

  function buildLOD4(archetypeId, mats, refBox) {
    const grp = new THREE.Group();
    const pal = getArchetypePalette(archetypeId, mats);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    refBox.getSize(size);
    refBox.getCenter(center);

    if (archetypeId === 'castle_gatehouse' || archetypeId === 'banner_gatehouse') {
      const bodyW = size.x * 0.54, bodyL = size.z * 0.54, bodyH = size.y * 0.52;
      const body = createWallBox(bodyW, bodyH, bodyL, pal.wall, 0);
      body.position.set(center.x, bodyH * 0.5, center.z);
      grp.add(body);
      const arch = createWallBox(bodyW * 0.36, bodyH * 0.54, bodyL * 1.03, pal.arch, 0);
      arch.position.set(center.x, bodyH * 0.27, center.z);
      grp.add(arch);
      const towerR = size.x * 0.165;
      const towerH = size.y * 0.62;
      const coneH = size.y * 0.36;
      const tGeo = new THREE.CylinderGeometry(towerR, towerR * 1.04, towerH, 6, 1, true);
      const cGeo = new THREE.ConeGeometry(towerR * 1.16, coneH, 6, 1, true);
      [-1, 1].forEach((s) => {
        const tx = center.x + s * (size.x * 0.32);
        const tz = center.z + size.z * 0.06;
        const t = new THREE.Mesh(tGeo, pal.wall);
        t.position.set(tx, towerH * 0.5, tz);
        grp.add(t);
        const c = new THREE.Mesh(cGeo, pal.roof);
        c.position.set(tx, towerH + coneH * 0.5, tz);
        grp.add(c);
      });
    } else if (archetypeId === 'white_gothic_cathedral' || archetypeId === 'red_brick_gothic_church') {
      const naveW = size.x * 0.60, naveL = size.z * 0.86, naveH = size.y * 0.42, roofH = size.y * 0.14;
      const nave = createWallBox(naveW, naveH, naveL, pal.wall, 0);
      nave.position.set(center.x, naveH * 0.5, center.z);
      grp.add(nave);
      const nRoof = new THREE.Mesh(createGablePrismGeometry(naveW * 1.02, roofH, naveL * 0.96, false), pal.roof);
      nRoof.position.set(center.x, naveH, center.z);
      grp.add(nRoof);
      const tw = size.x * 0.26, tl = size.z * 0.18, th = size.y * 0.68;
      [-1, 1].forEach((s) => {
        const tower = createWallBox(tw, th, tl, pal.wall, 0);
        tower.position.set(center.x + s * (naveW * 0.40), th * 0.5, center.z + naveL * 0.38);
        grp.add(tower);
      });
      const spireH = size.y * 0.48;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(size.x * 0.10, spireH, 4, 1, true), pal.spire || pal.roof);
      spire.position.set(center.x, naveH + roofH * 0.5 + spireH * 0.5, center.z - naveL * 0.08);
      spire.rotation.y = Math.PI * 0.25;
      grp.add(spire);
    } else if (archetypeId === 'watchtower' || archetypeId === 'castle_keep' || archetypeId === 'wall_round_tower') {
      const r = Math.min(size.x, size.z) * 0.40;
      const th = size.y * 0.66;
      const ch = size.y * 0.34;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r * 1.04, th, 8, 1, true), pal.wall);
      shaft.position.set(center.x, th * 0.5, center.z);
      grp.add(shaft);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r * 1.18, ch, 8, 1, true), pal.roof);
      cone.position.set(center.x, th + ch * 0.5, center.z);
      grp.add(cone);
    } else if (archetypeId && archetypeId.indexOf('corner_') === 0) {
      const mainW = size.x * 0.48, mainL = size.z * 0.84, mainWallH = size.y * 0.58, mainRoofH = size.y * 0.40;
      const w1 = createWallBox(mainW, mainWallH, mainL, pal.wall, 0);
      w1.position.set(center.x - size.x * 0.14, mainWallH * 0.5, center.z);
      grp.add(w1);
      const r1 = new THREE.Mesh(createGablePrismGeometry(mainW * 1.08, mainRoofH, mainL * 1.04, false), pal.roof);
      r1.position.set(center.x - size.x * 0.14, mainWallH, center.z);
      grp.add(r1);
      const subW = size.x * 0.52, subL = size.z * 0.44, subWallH = size.y * 0.44, subRoofH = size.y * 0.30;
      const w2 = createWallBox(subW, subWallH, subL, pal.wall, 0);
      w2.position.set(center.x + size.x * 0.18, subWallH * 0.5, center.z + size.z * 0.08);
      grp.add(w2);
      const r2 = new THREE.Mesh(createGablePrismGeometry(subW * 1.06, subRoofH, subL * 1.06, true), pal.roofAlt);
      r2.position.set(center.x + size.x * 0.18, subWallH, center.z + size.z * 0.08);
      grp.add(r2);
    } else {
      const w = size.x * 0.86, l = size.z * 0.88;
      const wallH = size.y * 0.56, roofH = size.y * 0.44;
      const wall = createWallBox(w, wallH, l, pal.wall, 0);
      wall.position.set(center.x, wallH * 0.5, center.z);
      grp.add(wall);
      const roof = new THREE.Mesh(createGablePrismGeometry(w * 1.06, roofH, l * 1.04, w > l), pal.roof);
      roof.position.set(center.x, wallH, center.z);
      grp.add(roof);
    }
    return grp;
  }

  function buildLOD5(archetypeId, mats, refBox) {
    const grp = new THREE.Group();
    const pal = getArchetypePalette(archetypeId, mats);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    refBox.getSize(size);
    refBox.getCenter(center);

    const wallRatio = (archetypeId === 'castle_gatehouse' || archetypeId === 'castle_keep') ? 0.66
      : (archetypeId === 'white_gothic_cathedral' || archetypeId === 'red_brick_gothic_church') ? 0.60 : 0.56;
    const w = Math.max(1.2, size.x * 0.86);
    const l = Math.max(1.2, size.z * 0.86);
    const wh = Math.max(1.0, size.y * wallRatio);
    const rh = Math.max(0.8, size.y * (1 - wallRatio));

    const wallMesh = new THREE.Mesh(createOpenWallBox(w, wh, l), pal.wall);
    wallMesh.position.set(center.x, 0, center.z);
    wallMesh.castShadow = true;
    grp.add(wallMesh);

    const cap = new THREE.Mesh(
      createHipRoofGeometry(w * 1.04, rh, l * 1.04, archetypeId === 'white_gothic_cathedral' ? 0.22 : 0.48),
      pal.roof
    );
    cap.position.set(center.x, wh, center.z);
    cap.castShadow = true;
    grp.add(cap);
    return grp;
  }

  function parseLodIndex(detail) {
    if (typeof detail === 'number') return Math.max(0, Math.min(5, detail | 0));
    if (detail === 'high' || detail === 'lod0') return 0;
    if (detail === 'medium' || detail === 'lod1') return 1;
    if (detail === 'lod2' || detail === 'low') return 2;
    if (detail === 'lod3') return 3;
    if (detail === 'lod4') return 4;
    if (detail === 'lod5') return 5;
    return 0;
  }

  // World LOD (6 tiers, shared with trees) -> building LOD (3 tiers: LOD0/LOD1/LOD2).
  // Buildings no longer use the old LOD3/LOD4/LOD5 mass/block proxies:
  //   world 0,1 -> building LOD0 ('high');  world 2,3 -> building LOD1 ('medium');  world 4,5 -> building LOD2 ('low')
  function worldLodToBuildingLod(worldLod) {
    const w = Math.max(0, Math.min(5, worldLod | 0));
    return w <= 1 ? 0 : (w <= 3 ? 1 : 2);
  }
  const BUILDING_DETAIL_BY_LOD = ['high', 'medium', 'low'];

  // Generic builder for ANY catalog building entry (or custom builderFn), driven by the 6-tier world LOD
  function buildBuildingEntryLOD(entry, mats, opts) {
    const worldLod = parseLodIndex(opts && opts.detail);
    const lod = worldLodToBuildingLod(worldLod);
    const archId = entry.id || 'house_standard';

    const obj = entry.build(mats, Object.assign({}, opts, { detail: BUILDING_DETAIL_BY_LOD[lod] }));
    harmonizeLocalRoofMeshes(obj, archId, mats);
    obj.userData.worldLod = worldLod;
    obj.userData.buildingLod = lod;
    return obj;
  }

  /* Legacy 6-tier building path (LOD2 decimation, LOD3 mass, LOD4/LOD5 color blocks) — kept below for reference, no longer used. */
  function buildBuildingEntryLOD_legacy6(entry, mats, opts) {
    const lod = parseLodIndex(opts && opts.detail);
    const archId = entry.id || 'house_standard';

    if (lod === 0) {
      const obj = entry.build(mats, Object.assign({}, opts, { detail: 'high' }));
      harmonizeLocalRoofMeshes(obj, archId, mats);
      return obj;
    }

    if (lod === 1) {
      const obj = entry.build(mats, Object.assign({}, opts, { detail: 'medium' }));
      harmonizeLocalRoofMeshes(obj, archId, mats);
      if (archId === 'white_gothic_cathedral' || archId === 'red_brick_gothic_church') {
        obj.updateMatrixWorld(true);
        const refBox = new THREE.Box3().setFromObject(obj);
        const refSize = new THREE.Vector3(); refBox.getSize(refSize);
        const refScale = Math.max(refSize.x, refSize.y, refSize.z);
        const toHide = [];
        obj.traverse((o) => {
          if (!o.isMesh) return;
          const info = getMeshWorldSize(o);
          if (info.maxDim < refScale * 0.14 && info.minDim < 0.75) toHide.push(o);
        });
        toHide.forEach((o) => { o.visible = false; if (o.parent) o.parent.remove(o); });
      }
      return obj;
    }

    const refObj = entry.build(mats, Object.assign({}, opts, { detail: 'medium' }));
    harmonizeLocalRoofMeshes(refObj, archId, mats);
    refObj.updateMatrixWorld(true);
    const refBox = new THREE.Box3().setFromObject(refObj);
    const refSize = new THREE.Vector3();
    refBox.getSize(refSize);
    const refScale = Math.max(refSize.x, refSize.y, refSize.z);
    const refVol = Math.max(1, refSize.x * refSize.y * refSize.z);

    if (lod === 2) {
      const toHide = [];
      refObj.traverse((o) => {
        if (!o.isMesh) return;
        const info = getMeshWorldSize(o);
        if ((archId === 'white_gothic_cathedral' || archId === 'red_brick_gothic_church') && info.maxDim < refScale * 0.14 && info.minDim < 0.75) {
          toHide.push(o);
          return;
        }
        const lum = getMaterialLuminance(o.material);
        const isDarkWindow = lum < 0.16 && info.minDim < 0.45;
        const isTiny = info.maxDim < refScale * 0.085 && !isDarkWindow;
        const isThinTrim = info.minDim < 0.18 && info.maxDim < refScale * 0.35 && !isDarkWindow;
        const isRoofDormerOrChimney =
          (archId.indexOf('house') === 0 || archId.indexOf('corner_') === 0) &&
          info.center.y > refBox.max.y * 0.62 &&
          info.vol < refVol * 0.025 &&
          info.maxDim < refScale * 0.34;
        const isMerlon =
          (archId.indexOf('castle') === 0 || archId.indexOf('wall') === 0 || archId.indexOf('gatehouse') >= 0) &&
          info.maxDim < refScale * 0.12 &&
          info.center.y > refBox.max.y * 0.38;
        if (isTiny || isThinTrim || isRoofDormerOrChimney || isMerlon) {
          toHide.push(o);
        } else {
          o.material = toFlatMatteMaterial(o.material);
        }
      });
      toHide.forEach((o) => { o.visible = false; if (o.parent) o.parent.remove(o); });
      return refObj;
    }

    if (lod === 3) {
      const lowObj = entry.build(mats, Object.assign({}, opts, { detail: 'low' }));
      harmonizeLocalRoofMeshes(lowObj, archId, mats);
      lowObj.updateMatrixWorld(true);
      const toHide = [];
      lowObj.traverse((o) => {
        if (!o.isMesh) return;
        const info = getMeshWorldSize(o);
        const lum = getMaterialLuminance(o.material);
        const isFlatPlate = info.minDim < Math.max(0.28, refScale * 0.024);
        const isSmallMass = info.vol < refVol * 0.006 && info.maxDim < refScale * 0.24;
        const isDarkCutout = lum < 0.18 && (info.minDim < 0.55 || info.vol < refVol * 0.018) && info.center.y < refBox.max.y * 0.72;
        if (isFlatPlate || isSmallMass || isDarkCutout) {
          toHide.push(o);
        } else {
          o.material = toFlatMatteMaterial(o.material);
        }
      });
      toHide.forEach((o) => { o.visible = false; if (o.parent) o.parent.remove(o); });
      return lowObj;
    }

    if (lod === 4) {
      return buildLOD4(archId, mats, refBox);
    }

    return buildLOD5(archId, mats, refBox);
  }

  A.BuildingLOD6 = {
    makeParisZincTex,
    applyThemeToMaterials,
    getTheme: () => activeBuildingTheme,
    harmonizeLocalRoofMeshes,
    buildEntryLOD: buildBuildingEntryLOD,
    worldLodToBuildingLod,
    countTriangles,
    parseLodIndex,
  };
  A.setBuildingTheme = applyThemeToMaterials;
  A.getBuildingTheme = () => activeBuildingTheme;
})(window);
