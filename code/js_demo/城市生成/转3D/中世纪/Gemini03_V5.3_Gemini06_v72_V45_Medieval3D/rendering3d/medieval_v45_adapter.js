/**
 * @file rendering3d/medieval_v211_adapter.js
 * @description V5.2 中世纪建筑实验 V2.1.1 资产多材质合批与分级道路材质工厂。
 *   - 新增 4 套高反差程序化路面材质：
 *     1) majorUrbanMat: 7.6m 城内主干规整大石板 + 两侧浅色路缘石 + 柔和深色双车辙
 *     2) majorCountryMat: 6.8m 城外乡道夯土双车辙（土黄/泥土噪点 + 羽化草边）
 *     3) arterialMat: 3.8m 三级街区不规则小石板（暖灰略暗，无宽路缘石）
 *     4) minorMat: 1.84m 四级窄巷鹅卵石/碎石夯土（偏暖棕土石质感）
 *   - 新增深泥土/低饱和暗石砖街区底地材质（courtyardMat），彻底与亮灰主干道拉开明暗反差
 *   - 保留 V2.1.1 多频噪声手绘草地（terrain_and_roads.js）、经典木筋民居、最新欧陆转角楼与哥特大教堂/红砖教堂/城堡
 */
(function () {
  window.City3D = window.City3D || {};

  function mergeGeometriesWithUV(geos) {
    let totalVerts = 0;
    let hasColor = false;
    const expanded = [];
    for (let i = 0; i < geos.length; i++) {
      let g = geos[i];
      if (g.index) g = g.toNonIndexed();
      const pos = g.attributes.position;
      if (!pos || pos.count === 0) continue;
      const norm = g.attributes.normal;
      const uv = g.attributes.uv;
      const col = g.attributes.color;
      if (col) hasColor = true;
      expanded.push({ pos, norm, uv, col, count: pos.count });
      totalVerts += pos.count;
    }
    if (totalVerts === 0) return null;

    const posArr = new Float32Array(totalVerts * 3);
    const normArr = new Float32Array(totalVerts * 3);
    const uvArr = new Float32Array(totalVerts * 2);
    const colArr = hasColor ? new Float32Array(totalVerts * 3) : null;

    let offset = 0;
    for (let k = 0; k < expanded.length; k++) {
      const e = expanded[k];
      for (let i = 0; i < e.count; i++) {
        const idx3 = (offset + i) * 3;
        const idx2 = (offset + i) * 2;
        posArr[idx3] = e.pos.getX(i);
        posArr[idx3 + 1] = e.pos.getY(i);
        posArr[idx3 + 2] = e.pos.getZ(i);
        if (e.norm) {
          normArr[idx3] = e.norm.getX(i);
          normArr[idx3 + 1] = e.norm.getY(i);
          normArr[idx3 + 2] = e.norm.getZ(i);
        } else {
          normArr[idx3] = 0;
          normArr[idx3 + 1] = 1;
          normArr[idx3 + 2] = 0;
        }
        if (e.uv) {
          uvArr[idx2] = e.uv.getX(i);
          uvArr[idx2 + 1] = e.uv.getY(i);
        } else {
          uvArr[idx2] = 0;
          uvArr[idx2 + 1] = 0;
        }
        if (colArr) {
          if (e.col) {
            colArr[idx3] = e.col.getX(i);
            colArr[idx3 + 1] = e.col.getY(i);
            colArr[idx3 + 2] = e.col.getZ(i);
          } else {
            colArr[idx3] = 1;
            colArr[idx3 + 1] = 1;
            colArr[idx3 + 2] = 1;
          }
        }
      }
      offset += e.count;
    }

    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    if (colArr) out.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    out.computeBoundingSphere();
    return out;
  }

  function createMeshGroupFromParts(parts, opts) {
    const o = opts || {};
    const grp = new THREE.Group();
    if (!parts) return grp;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const m = new THREE.Mesh(p.geometry, p.material);
      m.castShadow = o.castShadow !== false;
      m.receiveShadow = o.receiveShadow !== false;
      m.userData._sharedGeometry = o.sharedGeometry !== false;
      grp.add(m);
    }
    return grp;
  }

  function bakeGroupToMultiMatParts(group, opts) {
    const o = Object.assign({
      disposeSource: true,
      roofMatUuids: null,
      roofMapUuids: null,
      harmonizeRoofMat: null,
      centerXZ: false,
      groundY: false,
    }, opts || {});

    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const shiftX = o.centerXZ ? -center.x : 0;
    const shiftY = o.groundY ? -box.min.y : 0;
    const shiftZ = o.centerXZ ? -center.z : 0;
    const shiftMat = (shiftX !== 0 || shiftY !== 0 || shiftZ !== 0)
      ? new THREE.Matrix4().makeTranslation(shiftX, shiftY, shiftZ)
      : null;

    const byMat = new Map();
    const rawGeos = new Set();

    group.traverse((child) => {
      if (!child.isMesh || !child.geometry || !child.material) return;
      let mat = Array.isArray(child.material) ? child.material[0] : child.material;
      if (!mat) return;

      if (o.harmonizeRoofMat && mat.color) {
        const isClonedRoof = Boolean(o.roofMapUuids && mat.map && o.roofMapUuids.has(mat.map.uuid));
        const isDarkRedSolid = !mat.map && mat.color.r > 0.14 && mat.color.r > mat.color.g * 2.2 && mat.color.r > mat.color.b * 2.2;
        if ((isClonedRoof && mat.color.g < 0.35) || isDarkRedSolid) {
          mat = o.harmonizeRoofMat;
        }
      }

      rawGeos.add(child.geometry);
      const g = child.geometry.clone();
      g.applyMatrix4(child.matrixWorld);
      if (shiftMat) g.applyMatrix4(shiftMat);
      let entry = byMat.get(mat.uuid);
      if (!entry) {
        entry = { material: mat, geos: [] };
        byMat.set(mat.uuid, entry);
      }
      entry.geos.push(g);
    });

    const parts = [];
    byMat.forEach((entry) => {
      const merged = mergeGeometriesWithUV(entry.geos);
      entry.geos.forEach((g) => g.dispose());
      if (merged) {
        const isRoofByUuid = Boolean(o.roofMatUuids && o.roofMatUuids.has(entry.material.uuid));
        const isRoofByMap = Boolean(o.roofMapUuids && entry.material.map && o.roofMapUuids.has(entry.material.map.uuid));
        parts.push({
          geometry: merged,
          material: entry.material,
          isRoof: isRoofByUuid || isRoofByMap,
        });
      }
    });
    if (o.disposeSource) {
      rawGeos.forEach((g) => g.dispose());
    }
    return { parts, size: { x: size.x, y: size.y, z: size.z } };
  }

  class MultiMatInstancedGroup {
    constructor(parts, capacity, opts) {
      const o = opts || {};
      this.cap = capacity;
      this.group = new THREE.Group();
      this.meshes = [];
      this.partFlags = [];
      this.tintRoofOnly = o.tintRoofOnly !== false;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        const im = new THREE.InstancedMesh(p.geometry, p.material, capacity);
        im.count = 0;
        im.castShadow = o.castShadow !== false;
        im.receiveShadow = o.receiveShadow !== false;
        im.frustumCulled = false;
        this.group.add(im);
        this.meshes.push(im);
        this.partFlags.push(Boolean(p.isRoof));
      }
      this._dummy = new THREE.Object3D();
      this._tmpCol = new THREE.Color();
      this._white = new THREE.Color(1, 1, 1);
    }

    setInstances(list) {
      const n = Math.min(list.length, this.cap);
      const dummy = this._dummy;
      const tmpCol = this._tmpCol;
      const white = this._white;
      let hasAnyTint = false;
      for (let i = 0; i < n; i++) {
        if (list[i].length >= 8 && list[i][7] != null) {
          hasAnyTint = true;
          break;
        }
      }

      for (let m = 0; m < this.meshes.length; m++) {
        this.meshes[m].count = n;
      }

      for (let i = 0; i < n; i++) {
        const it = list[i];
        dummy.position.set(it[0], it[1], it[2]);
        dummy.rotation.set(0, it[6], 0);
        dummy.scale.set(it[3], it[4], it[5]);
        dummy.updateMatrix();
        const tintVal = (it.length >= 8 && it[7] != null) ? it[7] : null;
        if (tintVal !== null) {
          if (typeof tintVal === 'number') {
            tmpCol.setHex(tintVal).convertSRGBToLinear();
          } else {
            tmpCol.copy(tintVal);
          }
        }
        for (let m = 0; m < this.meshes.length; m++) {
          const im = this.meshes[m];
          im.setMatrixAt(i, dummy.matrix);
          if (hasAnyTint && (!this.tintRoofOnly || this.partFlags[m])) {
            im.setColorAt(i, tintVal !== null ? tmpCol : white);
          }
        }
      }
      for (let m = 0; m < this.meshes.length; m++) {
        const im = this.meshes[m];
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
    }

    setVisible(v) {
      this.group.visible = !!v;
    }

    dispose() {
      for (let m = 0; m < this.meshes.length; m++) {
        this.meshes[m].geometry.dispose();
        this.group.remove(this.meshes[m]);
      }
      this.meshes = [];
    }
  }

  // =========================================================================
  // V5.2 Tiered Road & Courtyard Procedural Textures (Distinct Value + Grain)
  // =========================================================================

  /**
   * 1) 城内二级主干 (major, isCountry=false, 7.6m):
   *    宽幅规整浅灰白大石板 + 两侧明亮浅色路缘石(curb) + 排水沟暗线 + 柔和深色双车辙
   */
  function createMajorUrbanAvenueTexture(seed) {
    const M = window.MedievalAssets;
    const S = 512;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const rand = M && M.mulberry32 ? M.mulberry32(seed || 721) : () => Math.random();

    // Base mortar bed
    ctx.fillStyle = '#aba396';
    ctx.fillRect(0, 0, S, S);

    // Dressed large limestone ashlar courses across carriageway (U: 0.11..0.89)
    const curbW = Math.round(S * 0.105);
    const rows = 8;
    const cols = 6;
    const rowH = S / rows;
    const innerW = S - curbW * 2;
    const colW = innerW / cols;

    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      const off = (r % 2) * (colW * 0.5);
      for (let col = -1; col <= cols + 1; col++) {
        const x = curbW + col * colW + off;
        const x0 = Math.max(curbW + 1, x + 2);
        const x1 = Math.min(S - curbW - 1, x + colW - 2);
        if (x1 - x0 < 4) continue;
        const tone = Math.floor((rand() - 0.5) * 18);
        const R = Math.min(255, Math.max(185, 224 + tone));
        const G = Math.min(255, Math.max(180, 219 + tone));
        const B = Math.min(255, Math.max(170, 208 + tone));
        ctx.fillStyle = `rgb(${R},${G},${B})`;
        ctx.fillRect(x0, y + 2, x1 - x0, rowH - 4);
        ctx.fillStyle = 'rgba(255,253,245,0.22)';
        ctx.fillRect(x0, y + 2, x1 - x0, 3);
      }
    }

    // Subtle dark dual wheel ruts along the carriageway (at U ~ 0.34 and 0.66)
    [0.34, 0.66].forEach((uPos) => {
      const cx = uPos * S;
      const g = ctx.createLinearGradient(cx - 34, 0, cx + 34, 0);
      g.addColorStop(0, 'rgba(72, 62, 50, 0)');
      g.addColorStop(0.5, 'rgba(72, 62, 50, 0.28)');
      g.addColorStop(1, 'rgba(72, 62, 50, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 34, 0, 68, S);
    });

    // Crisp gutter shadow right inside curbs
    ctx.fillStyle = 'rgba(66, 60, 52, 0.45)';
    ctx.fillRect(curbW - 2, 0, 6, S);
    ctx.fillRect(S - curbW - 4, 0, 6, S);

    // Bright pale dressed stone curbs on left & right shoulders
    const curbBlocks = 6;
    const cbH = S / curbBlocks;
    for (let i = 0; i < curbBlocks; i++) {
      const y = i * cbH;
      const tone = Math.floor((rand() - 0.5) * 12);
      const colStr = `rgb(${238 + tone},${233 + tone},${222 + tone})`;
      ctx.fillStyle = colStr;
      ctx.fillRect(2, y + 2, curbW - 4, cbH - 4);
      ctx.fillRect(S - curbW + 2, y + 2, curbW - 4, cbH - 4);
      ctx.strokeStyle = 'rgba(115, 108, 96, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(2, y + 2, curbW - 4, cbH - 4);
      ctx.strokeRect(S - curbW + 2, y + 2, curbW - 4, cbH - 4);
    }

    // Fine stone grain
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,250,0.12)' : 'rgba(82,74,64,0.12)';
      ctx.fillRect(rand() * S, rand() * S, 2, 2);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  /**
   * 1b) 城内主干路口圆盘贴图（无两侧路缘石，纯大石板，保证交叉口干净贯通）
   */
  function createMajorJunctionDiscTexture(seed) {
    const M = window.MedievalAssets;
    const S = 256;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const rand = M && M.mulberry32 ? M.mulberry32(seed || 722) : () => Math.random();

    ctx.fillStyle = '#aba396';
    ctx.fillRect(0, 0, S, S);
    const n = 6, cell = S / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const tone = Math.floor((rand() - 0.5) * 16);
        ctx.fillStyle = `rgb(${224 + tone},${219 + tone},${208 + tone})`;
        ctx.fillRect(x * cell + 2, y * cell + 2, cell - 4, cell - 4);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  /**
   * 2) 城外乡道 (major, isCountry=true, 6.8m):
   *    夯土车辙乡道（暖土黄/泥土噪点 + 明显深色双车辙 + 两侧羽化草边）
   */
  function createCountryDirtRoadTexture(seed) {
    const M = window.MedievalAssets;
    const S = 512;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const rand = M && M.mulberry32 ? M.mulberry32(seed || 723) : () => Math.random();

    // Horizontal earth profile with soft alpha feather on outer 10%
    const bg = ctx.createLinearGradient(0, 0, S, 0);
    bg.addColorStop(0.00, 'rgba(170, 134, 88, 0.0)');
    bg.addColorStop(0.09, 'rgba(176, 138, 90, 0.92)');
    bg.addColorStop(0.24, 'rgba(202, 166, 114, 0.99)');
    bg.addColorStop(0.50, 'rgba(212, 178, 126, 1.00)');
    bg.addColorStop(0.76, 'rgba(202, 166, 114, 0.99)');
    bg.addColorStop(0.91, 'rgba(176, 138, 90, 0.92)');
    bg.addColorStop(1.00, 'rgba(170, 134, 88, 0.0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);

    // Organic soil blotches
    for (let i = 0; i < 280; i++) {
      const x = S * (0.10 + rand() * 0.80);
      const y = rand() * S;
      const r = 10 + rand() * 28;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(154, 116, 72, 0.24)' : 'rgba(226, 198, 148, 0.22)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distinct darker compacted wheel ruts at U ~ 0.33 and 0.67
    [0.33, 0.67].forEach((uPos) => {
      const cx = uPos * S;
      const g = ctx.createLinearGradient(cx - 28, 0, cx + 28, 0);
      g.addColorStop(0, 'rgba(116, 82, 48, 0)');
      g.addColorStop(0.5, 'rgba(116, 82, 48, 0.48)');
      g.addColorStop(1, 'rgba(116, 82, 48, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 28, 0, 56, S);
    });

    // Pebbles & soil grit
    for (let i = 0; i < 1600; i++) {
      const x = S * (0.09 + rand() * 0.82);
      const y = rand() * S;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(104, 78, 50, 0.34)' : 'rgba(232, 210, 170, 0.28)';
      ctx.fillRect(x, y, 2 + rand() * 2.5, 2 + rand() * 2.5);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  /**
   * 3) 三级街区路 (arterial, 3.8m):
   *    中世纪不规则小石板（暖灰略暗于主干道，无宽路缘石，清晰石缝）
   */
  function createArterialFlagstoneTexture(seed) {
    const M = window.MedievalAssets;
    const S = 512;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const rand = M && M.mulberry32 ? M.mulberry32(seed || 724) : () => Math.random();

    // Darker warm-gray mortar bed
    ctx.fillStyle = '#7e766b';
    ctx.fillRect(0, 0, S, S);

    const cols = 5;
    const rows = 9;
    const cellW = S / cols;
    const cellH = S / rows;
    const palette = ['#b7aea0', '#aba294', '#c0b7a8', '#9f9688', '#b2a898', '#a69d8f'];

    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const cx = (col + 0.5) * cellW + (rand() - 0.5) * cellW * 0.24;
        const cy = (r + 0.5) * cellH + (rand() - 0.5) * cellH * 0.24;
        const rx = cellW * (0.44 + rand() * 0.10);
        const ry = cellH * (0.43 + rand() * 0.10);
        const sides = 5 + Math.floor(rand() * 3);
        const baseA = rand() * Math.PI * 2;
        const pts = [];
        for (let s = 0; s < sides; s++) {
          const a = baseA + (s / sides) * Math.PI * 2 + (rand() - 0.5) * 0.24;
          const rad = 0.80 + rand() * 0.22;
          pts.push([Math.cos(a) * rx * rad, Math.sin(a) * ry * rad]);
        }
        const fill = palette[Math.floor(rand() * palette.length)];
        for (let oy = -S; oy <= S; oy += S) {
          for (let ox = -S; ox <= S; ox += S) {
            const px = cx + ox, py = cy + oy;
            if (px < -cellW || px > S + cellW || py < -cellH || py > S + cellH) continue;
            ctx.beginPath();
            pts.forEach(([dx, dy], idx) => {
              if (idx === 0) ctx.moveTo(px + dx, py + dy);
              else ctx.lineTo(px + dx, py + dy);
            });
            ctx.closePath();
            ctx.fillStyle = fill;
            ctx.fill();
            ctx.strokeStyle = 'rgba(72, 65, 56, 0.55)';
            ctx.lineWidth = 2.0;
            ctx.stroke();
          }
        }
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  /**
   * 4) 四级窄巷 (minor, 1.84m):
   *    暖棕鹅卵石/碎石夯土小巷（明显比主干/次干更偏暖棕深色，形成清晰三档色阶梯度）
   */
  function createMinorAlleyTexture(seed) {
    const M = window.MedievalAssets;
    const S = 512;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const rand = M && M.mulberry32 ? M.mulberry32(seed || 725) : () => Math.random();

    // Warm compacted brown earth base
    ctx.fillStyle = '#8d7355';
    ctx.fillRect(0, 0, S, S);

    // Subtle darker edges along building walls + slightly lighter worn foot-path center
    const grad = ctx.createLinearGradient(0, 0, S, 0);
    grad.addColorStop(0.0, 'rgba(76, 58, 40, 0.42)');
    grad.addColorStop(0.28, 'rgba(168, 138, 102, 0.20)');
    grad.addColorStop(0.50, 'rgba(182, 152, 114, 0.30)');
    grad.addColorStop(0.72, 'rgba(168, 138, 102, 0.20)');
    grad.addColorStop(1.0, 'rgba(76, 58, 40, 0.42)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);

    // Embedded rustic cobbles & gravel stones
    const cobbleCols = ['#a68f74', '#947e65', '#b19a7e', '#826d56', '#9b866d'];
    for (let i = 0; i < 420; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const rx = 5 + rand() * 8;
      const ry = 4 + rand() * 6;
      const col = cobbleCols[Math.floor(rand() * cobbleCols.length)];
      for (let oy = -S; oy <= S; oy += S) {
        if (y + oy < -16 || y + oy > S + 16) continue;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(x, y + oy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(64, 48, 34, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  /**
   * 5) 街区内部底地（建筑缝隙/庭院）：
   *    深泥土 + 低饱和暗苔草 + 暗色碎石砖（绝不和亮灰石板主路糊在一起！）
   */
  function createDarkCourtyardEarthTexture(seed) {
    const M = window.MedievalAssets;
    const S = 512;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const rand = M && M.mulberry32 ? M.mulberry32(seed || 726) : () => Math.random();

    // Deep muted warm-earth / dark olive-brown base
    ctx.fillStyle = '#5f5946';
    ctx.fillRect(0, 0, S, S);

    // Muted low-sat moss & dark earth patches (seamless wrap)
    for (let i = 0; i < 220; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const r = 16 + rand() * 44;
      const t = rand();
      const col = t < 0.42
        ? 'rgba(72, 86, 52, 0.34)'
        : (t < 0.78 ? 'rgba(84, 70, 52, 0.32)' : 'rgba(104, 96, 78, 0.24)');
      for (let ox = -S; ox <= S; ox += S) {
        for (let oy = -S; oy <= S; oy += S) {
          const gx = x + ox, gy = y + oy;
          if (gx + r < 0 || gx - r > S || gy + r < 0 || gy - r > S) continue;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(gx, gy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Subtle dark courtyard flagstone / soil flecks
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(48, 44, 34, 0.32)' : 'rgba(122, 114, 94, 0.22)';
      ctx.fillRect(rand() * S, rand() * S, 2 + rand() * 4, 2 + rand() * 4);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  function createGrassTuftAsset() {
    const pos = [
      -0.065, 0, 0,    0.065, 0, 0,     0.012, 0.42, 0.045,
      -0.095, 0, 0.035, -0.012, 0, -0.035, -0.18, 0.32, 0.07,
      0.012, 0, -0.025, 0.095, 0, 0.045,   0.17, 0.31, -0.06,
    ];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.90,
      metalness: 0.0,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    return { geometry: geo, material: mat, isRoof: true };
  }

  function createWildflowerAsset() {
    const g1 = new THREE.ConeGeometry(0.16, 0.46, 5);
    g1.translate(0, 0.23, 0);
    const g2 = new THREE.ConeGeometry(0.13, 0.38, 5);
    g2.translate(0.14, 0.19, 0.10);
    const g3 = new THREE.ConeGeometry(0.12, 0.34, 5);
    g3.translate(-0.12, 0.17, -0.08);
    const merged = mergeGeometriesWithUV([g1, g2, g3]);
    g1.dispose();
    g2.dispose();
    g3.dispose();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.80,
      metalness: 0.0,
      flatShading: true,
    });
    return { geometry: merged, material: mat, isRoof: true };
  }

  function createMarketPlazaTexture(seed) {
    const M = window.MedievalAssets;
    const S = 512;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d');
    const rand = M && M.mulberry32 ? M.mulberry32(seed || 707) : () => Math.random();

    const grad = ctx.createRadialGradient(S / 2, S / 2, S * 0.08, S / 2, S / 2, S * 0.49);
    grad.addColorStop(0.0, 'rgba(218, 212, 198, 0.99)');
    grad.addColorStop(0.80, 'rgba(210, 202, 188, 0.96)');
    grad.addColorStop(0.93, 'rgba(196, 188, 174, 0.55)');
    grad.addColorStop(1.0, 'rgba(190, 182, 168, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);

    const palette = ['#ddd7ca', '#d2cbc0', '#e5dfd2', '#c8c0b2', '#d7cfc0'];
    const cx = S / 2;
    const cy = S / 2;
    const rings = 13;
    for (let r = 1; r <= rings; r++) {
      const rad = (r / (rings + 0.6)) * (S * 0.44);
      const stoneCount = Math.max(10, Math.floor((2 * Math.PI * rad) / 19));
      const dAng = (2 * Math.PI) / stoneCount;
      for (let i = 0; i < stoneCount; i++) {
        if (r === rings && rand() < 0.24) continue;
        const a = i * dAng + (r % 2) * dAng * 0.5 + (rand() - 0.5) * dAng * 0.14;
        const rr = rad + (rand() - 0.5) * 4.0;
        const sx = cx + Math.cos(a) * rr;
        const sy = cy + Math.sin(a) * rr;
        const w = 13 + rand() * 6;
        const h = 10 + rand() * 5;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(a + (rand() - 0.5) * 0.18);
        ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
        ctx.strokeStyle = 'rgba(110, 102, 90, 0.38)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 3.0);
        } else {
          ctx.rect(-w * 0.5, -h * 0.5, w, h);
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  let sharedAdapter = null;

  function getAdapter() {
    if (sharedAdapter) return sharedAdapter;
    const M = window.MedievalAssets;
    if (!M || !M.createMaterials) return null;

    const mats = M.createMaterials();
    const roofMatUuids = new Set();
    const roofMapUuids = new Set();
    if (mats.roofOrange) {
      roofMatUuids.add(mats.roofOrange.uuid);
      if (mats.roofOrange.map) roofMapUuids.add(mats.roofOrange.map.uuid);
    }
    if (mats.roofTerracotta) {
      roofMatUuids.add(mats.roofTerracotta.uuid);
      if (mats.roofTerracotta.map) roofMapUuids.add(mats.roofTerracotta.map.uuid);
    }

    const parts = {};
    const sizes = {};

    function registerBaked(key, obj, bakeOpts) {
      const res = bakeGroupToMultiMatParts(obj, Object.assign({
        disposeSource: true,
        roofMatUuids,
        roofMapUuids,
        centerXZ: true,
        groundY: true,
      }, bakeOpts || {}));
      parts[key] = res.parts;
      sizes[key] = res.size;
    }

    // 1. Classic V2.1.1 Half-Timbered Houses & Cottages
    registerBaked('medHalfTimberA', M.createHalfTimberHouse(mats, {
      width: 4.8, length: 6.4, dormers: 1, dormerSide: 1, chimneys: 1,
      hasAwning: true, hasCourtyard: false, hasBarrels: true, roofStyle: 'orange', scale: 1.0, detail: 'medium',
    }));
    registerBaked('medHalfTimberB', M.createHalfTimberHouse(mats, {
      width: 5.0, length: 6.8, dormers: 2, dormerSide: 1, chimneys: 1,
      hasAwning: true, hasCourtyard: false, hasBarrels: true, roofStyle: 'terracotta', scale: 1.0, detail: 'medium',
    }));
    registerBaked('medMerchant', M.createMerchantTownhouse(mats, {
      scale: 1.0, detail: 'medium',
    }));
    registerBaked('medCottageOrange', M.createCottage(mats, {
      roofStyle: 'orange', scale: 1.0, detail: 'medium',
    }));
    registerBaked('medCottageThatch', M.createCottage(mats, {
      roofStyle: 'thatch', scale: 1.0, detail: 'medium',
    }));

    // 2. V2.1.1 Latest European Corner Buildings (harmonized warm terracotta roofs)
    if (M.createCornerHalfTimberBuilding) {
      registerBaked('medCornerHalfTimber', M.createCornerHalfTimberBuilding(mats, {
        angleDeg: 100, detail: 'medium', showStreetGuide: false,
      }), { harmonizeRoofMat: mats.roofTerracotta });
    }
    if (M.createCornerMansardBuilding) {
      registerBaked('medCornerMansard', M.createCornerMansardBuilding(mats, {
        angleDeg: 100, detail: 'medium', showStreetGuide: false,
      }), { harmonizeRoofMat: mats.roofTerracotta });
    }
    if (M.createCornerLowFlatTopBuilding) {
      registerBaked('medCornerLowFlat', M.createCornerLowFlatTopBuilding(mats, {
        angleDeg: 95, detail: 'medium', showStreetGuide: false,
      }), { harmonizeRoofMat: mats.roofOrange });
    }
    if (M.createCornerJerkinheadShedBuilding) {
      registerBaked('medCornerJerkinhead', M.createCornerJerkinheadShedBuilding(mats, {
        angleDeg: 95, detail: 'medium', showStreetGuide: false,
      }), { harmonizeRoofMat: mats.roofOrange });
    }
    if (M.createLManor) {
      registerBaked('medManorLandmark', M.createLManor(mats, {
        scale: 1.0, detail: 'medium',
      }));
    }

    // 3. Props, Trees, Shrubs, Wheat & V2.1.1 Grass Tufts / Wildflowers
    registerBaked('medMarketRed', M.createMarketStall(mats, { color: 'red', detail: 'medium' }), { roofMatUuids: null, roofMapUuids: null });
    registerBaked('medMarketBlue', M.createMarketStall(mats, { color: 'blue', detail: 'medium' }), { roofMatUuids: null, roofMapUuids: null });
    registerBaked('medShrub', M.createStylizedShrub({ seed: 801, scale: 1.0, detail: 'medium' }), { roofMatUuids: null, roofMapUuids: null });
    registerBaked('medWheat', M.createWheatPatch(mats, { rows: 5, cols: 7, withHives: true, seed: 901, detail: 'medium' }), { roofMatUuids: null, roofMapUuids: null });

    parts.medGrassTuft = [createGrassTuftAsset()];
    parts.medWildflower = [createWildflowerAsset()];

    // 4. V2.1.1 Hero Civic Landmarks
    registerBaked('heroCastle', M.createCastleComplex(mats, { detail: 'high' }), { roofMatUuids: null, roofMapUuids: null });
    registerBaked('heroFountain', M.createStoneFountain(mats, { detail: 'high' }), { roofMatUuids: null, roofMapUuids: null });
    registerBaked('heroWell', M.createStoneWell(mats, { detail: 'high' }), { roofMatUuids: null, roofMapUuids: null });
    if (M.createWhiteGothicCathedral) {
      registerBaked('heroCathedral', M.createWhiteGothicCathedral(mats, { detail: 'high', scale: 1.0 }), { roofMatUuids: null, roofMapUuids: null });
    }
    if (M.createRedBrickGothicChurch) {
      registerBaked('heroChurch', M.createRedBrickGothicChurch(mats, { detail: 'high', scale: 1.0 }), { roofMatUuids: null, roofMapUuids: null });
    }

    // 5. V5.2 Tiered Road & Courtyard Materials (Shared -> 0 texture leaks across rebuilds)
    const majorUrbanTex = createMajorUrbanAvenueTexture(721);
    const majorJunctionTex = createMajorJunctionDiscTexture(722);
    const majorCountryTex = createCountryDirtRoadTexture(723);
    const arterialTex = createArterialFlagstoneTexture(724);
    const minorTex = createMinorAlleyTexture(725);
    const courtyardTex = createDarkCourtyardEarthTexture(726);
    const plazaTex = createMarketPlazaTexture(707);

    const roadMats = {
      majorUrban: new THREE.MeshStandardMaterial({
        map: majorUrbanTex,
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
      majorJunction: new THREE.MeshStandardMaterial({
        map: majorJunctionTex,
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
      majorCurb3D: new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xeae4d8).convertSRGBToLinear(),
        roughness: 0.86,
        metalness: 0.02,
      }),
      majorCountry: new THREE.MeshStandardMaterial({
        map: majorCountryTex,
        color: 0xffffff,
        transparent: true,
        depthWrite: false,
        roughness: 0.96,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      }),
      arterial: new THREE.MeshStandardMaterial({
        map: arterialTex,
        color: 0xffffff,
        roughness: 0.91,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      minor: new THREE.MeshStandardMaterial({
        map: minorTex,
        color: 0xffffff,
        roughness: 0.95,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      courtyard: new THREE.MeshStandardMaterial({
        map: courtyardTex,
        color: 0xffffff,
        roughness: 0.96,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      transitionStone: new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xd2cabd).convertSRGBToLinear(),
        roughness: 0.90,
        metalness: 0.02,
      }),
    };

    const plazaMat = new THREE.MeshStandardMaterial({
      map: plazaTex,
      color: 0xf4efe4,
      transparent: true,
      roughness: 0.90,
      metalness: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      side: THREE.FrontSide,
    });

    const allTextures = [
      majorUrbanTex, majorJunctionTex, majorCountryTex,
      arterialTex, minorTex, courtyardTex, plazaTex,
    ];
    Object.values(mats).forEach((m) => {
      if (m && m.map) allTextures.push(m.map);
      if (m && m.bumpMap) allTextures.push(m.bumpMap);
    });

    sharedAdapter = {
      mats,
      roadMats,
      parts,
      sizes,
      plazaMat,
      MultiMatInstancedGroup,
      createMeshGroupFromParts,
      createNoisyGrassTexture: (opts) => M.createNoisyGrassTexture(opts),
      markAllTexturesDirty: () => {
        for (let i = 0; i < allTextures.length; i++) {
          if (allTextures[i]) allTextures[i].needsUpdate = true;
        }
      },
      createHeroCastle: () => createMeshGroupFromParts(parts.heroCastle, { sharedGeometry: true }),
      createHeroCathedral: () => parts.heroCathedral ? createMeshGroupFromParts(parts.heroCathedral, { sharedGeometry: true }) : null,
      createHeroChurch: () => parts.heroChurch ? createMeshGroupFromParts(parts.heroChurch, { sharedGeometry: true }) : null,
      createHeroFountain: () => createMeshGroupFromParts(parts.heroFountain, { sharedGeometry: true }),
      createHeroWell: () => createMeshGroupFromParts(parts.heroWell, { sharedGeometry: true }),
    };
    return sharedAdapter;
  }

  window.City3D.MedievalV211Adapter = { getAdapter, MultiMatInstancedGroup, bakeGroupToMultiMatParts };
  window.City3D.MedievalV12Adapter = window.City3D.MedievalV211Adapter;
})();
