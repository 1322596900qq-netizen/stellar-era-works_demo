/**
 * @file rendering3d/building_instancer.js
 * @description 按区划与双时代生长的 3D 建筑群、有机农田、海港/车站与自然植被系统。
 *   - 预烘焙 12 套程序化多部件低多边形几何原型（石木坡顶中世纪民居/城堡尖塔/现代阶梯写字楼/公寓/锯齿厂房/谷仓筒仓/松柏阔叶树）
 *   - 严禁简陋纯色单方块；全量 THREE.InstancedMesh 合批（仅 ~14 DrawCalls）
 *   - 严格以可见区划（sim.zoningMap.polygons）与干地门禁（terrain.isWater）为唯一真源（RL11 / RL28）
 */
(function () {
  window.City3D = window.City3D || {};

  function srgbHex(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  /**
   * 合并多部件几何体工具（带顶点颜色，兼容无 BufferGeometryUtils 的精简 three.min.js）
   */
  function mergeColoredParts(parts) {
    let totalVerts = 0;
    const expanded = [];
    for (const part of parts) {
      let g = part.geo;
      if (g.index) g = g.toNonIndexed();
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      const col = srgbHex(part.color);
      expanded.push({ pos, norm, col, count: pos.count });
      totalVerts += pos.count;
    }

    const posArr = new Float32Array(totalVerts * 3);
    const normArr = new Float32Array(totalVerts * 3);
    const colArr = new Float32Array(totalVerts * 3);

    let offset = 0;
    for (const e of expanded) {
      for (let i = 0; i < e.count; i++) {
        const k = (offset + i) * 3;
        posArr[k] = e.pos.getX(i);
        posArr[k + 1] = e.pos.getY(i);
        posArr[k + 2] = e.pos.getZ(i);
        normArr[k] = e.norm ? e.norm.getX(i) : 0;
        normArr[k + 1] = e.norm ? e.norm.getY(i) : 1;
        normArr[k + 2] = e.norm ? e.norm.getZ(i) : 0;
        colArr[k] = e.col.r;
        colArr[k + 1] = e.col.g;
        colArr[k + 2] = e.col.b;
      }
      offset += e.count;
    }

    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
    out.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    out.computeBoundingSphere();
    return out;
  }

  function makeBox(w, h, d, x, y, z) {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    return g;
  }

  function makeRoofPrism(w, h, d, x, y, z) {
    // 4 棱锥/坡顶近似：使用 4 边圆锥旋转 45 度形成标准四坡/人字屋顶
    const g = new THREE.ConeGeometry(Math.hypot(w, d) * 0.5, h, 4);
    g.rotateY(Math.PI * 0.25);
    g.scale(w / Math.max(0.01, Math.hypot(w, d) * 0.707), 1, d / Math.max(0.01, Math.hypot(w, d) * 0.707));
    g.translate(x, y, z);
    return g;
  }

  function makeCyl(rt, rb, h, segs, x, y, z) {
    const g = new THREE.CylinderGeometry(rt, rb, h, segs);
    g.translate(x, y, z);
    return g;
  }

  /**
   * 预烘焙 12 套程序化多部件 3D 原型（基座统一在 Y = 0，基准占地约 1×1 归一化缩放）
   */
  function createAssetPrototypes() {
    const P = {};

    // 1. 中世纪石木民居（石基 + 灰泥木构墙 + 红陶坡顶 + 烟囱）
    P.medHouse = mergeColoredParts([
      { geo: makeBox(1.06, 0.22, 1.06, 0, 0.11, 0), color: 0x7d776d },
      { geo: makeBox(0.96, 0.56, 0.92, 0, 0.50, 0), color: 0xdccbb0 },
      { geo: makeBox(1.00, 0.08, 0.96, 0, 0.50, 0), color: 0x5c4028 }, // 木梁腰线
      { geo: makeRoofPrism(1.12, 0.48, 1.08, 0, 1.02, 0), color: 0xa64d36 },
      { geo: makeBox(0.16, 0.36, 0.16, 0.24, 1.06, 0.18), color: 0x6f685f }, // 烟囱
    ]);

    // 2. 中世纪市政厅/领主尖塔（阶梯石堡 + 钟楼 + 锥顶）
    P.medKeep = mergeColoredParts([
      { geo: makeBox(1.15, 0.60, 1.15, 0, 0.30, 0), color: 0x8e8679 },
      { geo: makeBox(0.84, 0.65, 0.84, 0, 0.92, 0), color: 0xa39a8b },
      { geo: makeBox(0.46, 0.85, 0.46, 0, 1.65, 0), color: 0xb4ab9b },
      { geo: makeRoofPrism(0.58, 0.72, 0.58, 0, 2.42, 0), color: 0x3f5e7a },
    ]);

    // 3. 现代低密住宅（庭院底座 + 浅色洋房 + 坡屋顶）
    P.resLow = mergeColoredParts([
      { geo: makeBox(1.10, 0.14, 1.10, 0, 0.07, 0), color: 0x8ea672 },
      { geo: makeBox(0.88, 0.48, 0.84, 0, 0.38, 0), color: 0xe8dfd1 },
      { geo: makeRoofPrism(1.00, 0.36, 0.96, 0, 0.80, 0), color: 0xb86446 },
    ]);

    // 4. 现代中密板楼公寓（裙房 + 窗带立面 + 屋顶机房）
    P.resMid = mergeColoredParts([
      { geo: makeBox(1.04, 0.24, 0.86, 0, 0.12, 0), color: 0x9aa2ab },
      { geo: makeBox(0.96, 1.12, 0.78, 0, 0.80, 0), color: 0xd9d5cc },
      { geo: makeBox(0.99, 0.16, 0.81, 0, 0.62, 0), color: 0x5c7285 }, // 窗带
      { geo: makeBox(0.99, 0.16, 0.81, 0, 1.02, 0), color: 0x5c7285 },
      { geo: makeBox(0.42, 0.22, 0.36, -0.15, 1.47, 0), color: 0x8f969e },
    ]);

    // 5. 现代高密住宅塔楼（基座 + 竖向塔体 + 顶冠）
    P.resHigh = mergeColoredParts([
      { geo: makeBox(1.05, 0.30, 1.05, 0, 0.15, 0), color: 0x8c949e },
      { geo: makeBox(0.84, 1.90, 0.84, 0, 1.25, 0), color: 0xe2e4e6 },
      { geo: makeBox(0.88, 0.18, 0.88, 0, 0.75, 0), color: 0x4d6b82 },
      { geo: makeBox(0.88, 0.18, 0.88, 0, 1.25, 0), color: 0x4d6b82 },
      { geo: makeBox(0.88, 0.18, 0.88, 0, 1.75, 0), color: 0x4d6b82 },
      { geo: makeBox(0.62, 0.24, 0.62, 0, 2.32, 0), color: 0xaab4be },
    ]);

    // 6. CBD 阶梯摩天楼（大堂裙楼 + 玻璃幕墙主塔 + 退台顶层 + 尖顶）
    P.cbdTower = mergeColoredParts([
      { geo: makeBox(1.12, 0.38, 1.12, 0, 0.19, 0), color: 0x627385 },
      { geo: makeBox(0.92, 1.85, 0.92, 0, 1.30, 0), color: 0x5b89a8 },
      { geo: makeBox(0.96, 0.12, 0.96, 0, 0.90, 0), color: 0xcbd8e3 },
      { geo: makeBox(0.96, 0.12, 0.96, 0, 1.50, 0), color: 0xcbd8e3 },
      { geo: makeBox(0.66, 0.95, 0.66, 0, 2.70, 0), color: 0x7aa5c2 },
      { geo: makeCyl(0.02, 0.04, 0.45, 6, 0, 3.38, 0), color: 0xdbe4ec },
    ]);

    // 7. 商业综合体/广场楼（宽体裙房 + 遮阳檐口 + 中庭采光顶）
    P.commBlock = mergeColoredParts([
      { geo: makeBox(1.12, 0.52, 1.04, 0, 0.26, 0), color: 0xd5dce2 },
      { geo: makeBox(1.18, 0.10, 1.10, 0, 0.54, 0), color: 0x2c6eb5 },
      { geo: makeBox(0.86, 0.56, 0.82, 0, 0.86, 0), color: 0x7398ba },
      { geo: makeBox(0.54, 0.18, 0.54, 0, 1.22, 0), color: 0xb7d2e6 },
    ]);

    // 8. 工业厂房（厂区地坪 + 主车间 + 锯齿屋顶 + 双烟囱）
    P.indFactory = mergeColoredParts([
      { geo: makeBox(1.22, 0.12, 1.14, 0, 0.06, 0), color: 0x7a7670 },
      { geo: makeBox(1.06, 0.58, 0.92, 0, 0.41, 0), color: 0xc77d48 },
      { geo: makeBox(1.08, 0.18, 0.40, 0, 0.79, -0.22), color: 0x6c737a },
      { geo: makeBox(1.08, 0.18, 0.40, 0, 0.79, 0.22), color: 0x6c737a },
      { geo: makeCyl(0.08, 0.12, 1.05, 7, 0.36, 0.92, -0.32), color: 0x5c5752 },
      { geo: makeCyl(0.07, 0.10, 0.88, 7, 0.14, 0.84, -0.32), color: 0x6b655f },
    ]);

    // 9. 农田谷仓与筒仓（木红谷仓 + 圆柱粮仓）
    P.farmBarn = mergeColoredParts([
      { geo: makeBox(0.90, 0.48, 0.72, -0.10, 0.24, 0), color: 0xa94a38 },
      { geo: makeRoofPrism(0.98, 0.34, 0.80, -0.10, 0.65, 0), color: 0x6d5743 },
      { geo: makeCyl(0.22, 0.22, 0.88, 8, 0.44, 0.44, 0), color: 0xcbc2b0 },
      { geo: makeCyl(0.02, 0.24, 0.20, 8, 0.44, 0.98, 0), color: 0x7b756b },
    ]);

    // 10. 资源镇设施/港机（钢架塔楼 + 货仓）
    P.landmark = mergeColoredParts([
      { geo: makeBox(1.20, 0.22, 1.20, 0, 0.11, 0), color: 0x6f7378 },
      { geo: makeBox(0.90, 0.56, 0.74, -0.10, 0.50, 0), color: 0xd98a2b },
      { geo: makeCyl(0.14, 0.28, 1.45, 6, 0.32, 0.94, 0.18), color: 0x4b535c },
      { geo: makeBox(0.95, 0.12, 0.16, 0.32, 1.62, 0.18), color: 0xe6a639 },
    ]);

    // 11. 阔叶/行道树（树干 + 双层低多边形树冠）
    P.treeOak = mergeColoredParts([
      { geo: makeCyl(0.10, 0.14, 0.55, 5, 0, 0.27, 0), color: 0x6e5038 },
      { geo: new THREE.DodecahedronGeometry(0.48, 0).translate(0, 0.82, 0), color: 0x4b7a3d },
      { geo: new THREE.DodecahedronGeometry(0.34, 0).translate(0.16, 1.12, -0.08), color: 0x5d8f4a },
    ]);

    // 12. 针叶松树（山地/郊外森林）
    P.treePine = mergeColoredParts([
      { geo: makeCyl(0.08, 0.12, 0.42, 5, 0, 0.21, 0), color: 0x5e432f },
      { geo: new THREE.ConeGeometry(0.48, 0.85, 6).translate(0, 0.76, 0), color: 0x355c39 },
      { geo: new THREE.ConeGeometry(0.36, 0.72, 6).translate(0, 1.24, 0), color: 0x3f6e44 },
    ]);

    return P;
  }

  function hash2D(x, y) {
    let h = Math.imul(Math.floor(x) | 0, 374761393) + Math.imul(Math.floor(y) | 0, 668265263);
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  class BuildingSystem {
    constructor(scene, field, sim, terrain) {
      this.scene = scene;
      this.field = field;
      this.sim = sim;
      this.terrain = terrain;

      this.group = new THREE.Group();
      this.group.name = 'BuildingSystemGroup';
      this.scene.add(this.group);

      this.prototypes = createAssetPrototypes();
      this.sharedMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.82,
        metalness: 0.08,
      });

      this.instancedMeshes = {};
      this.cropMesh = null;
      this.totalInstances = 0;
      this._sig = '';
      this._lastRebuildMs = 0;

      this._initPools();
    }

    _initPools() {
      const caps = {
        medHouse: 3600,
        medKeep: 220,
        resLow: 2800,
        resMid: 2600,
        resHigh: 1800,
        cbdTower: 800,
        commBlock: 1400,
        indFactory: 1200,
        farmBarn: 700,
        landmark: 260,
        treeOak: 2600,
        treePine: 2400,
      };

      for (const [key, cap] of Object.entries(caps)) {
        const im = new THREE.InstancedMesh(this.prototypes[key], this.sharedMat, cap);
        im.count = 0;
        im.castShadow = (key !== 'treeOak' && key !== 'treePine');
        im.receiveShadow = true;
        im.frustumCulled = false; // 广域分布实例群关闭外框误裁
        this.group.add(im);
        this.instancedMeshes[key] = { mesh: im, cap };
      }
    }

    _computeSignature() {
      const sim = this.sim;
      if (!sim) return '';
      const zPolys = (sim.zoningMap && sim.zoningMap.polygons) ? sim.zoningMap.polygons.length : 0;
      const built = sim._builtSegCount || 0;
      const farms = (this.field && this.field.resourceMap && this.field.resourceMap.farmlandNet)
        ? (this.field.resourceMap.farmlandNet.polygons ? this.field.resourceMap.farmlandNet.polygons.length : 0) : 0;
      const ports = (sim.maritimeNet && sim.maritimeNet.ports) ? sim.maritimeNet.ports.length : 0;
      const stations = (sim.railNet && sim.railNet.stations) ? sim.railNet.stations.length : 0;
      const eraBucket = Math.floor((sim.totalMonths || 0) / 18);
      const bf = this.field && ((this.field.terrain && this.field.terrain.bayField) || ((this.field.terrain && this.field.terrain.bayField) || this.field.bayField));
      const ox = bf ? bf.originX.toFixed(0) : '0';
      const oy = bf ? bf.originY.toFixed(0) : '0';
      return `${zPolys}|${Math.floor(built / 24)}|${farms}|${ports}|${stations}|${sim.isMedieval ? 1 : 0}|${eraBucket}|${ox}|${oy}`;
    }

    syncIfNeeded(force = false) {
      const sig = this._computeSignature();
      if (!force && sig === this._sig) return false;
      const now = performance.now();
      if (!force && now - this._lastRebuildMs < 350) return false;
      this._sig = sig;
      this._lastRebuildMs = now;
      this.rebuild();
      return true;
    }

    rebuild() {
      const sim = this.sim;
      if (!sim) return;

      const buckets = {};
      for (const key of Object.keys(this.instancedMeshes)) buckets[key] = [];

      const pushInst = (key, x, y, z, sx, sy, sz, yaw) => {
        const arr = buckets[key];
        const cap = this.instancedMeshes[key].cap;
        if (arr && arr.length < cap) {
          arr.push([x, y, z, sx, sy, sz, yaw]);
        }
      };

      const isMed = Boolean(sim.isMedieval);
      const mh = (this.field && this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const wallR = (sim.medievalWall && sim.medievalWall.avgRadius) ? sim.medievalWall.avgRadius : 480;

      // 1. 严格遍历可见区划多边形（RL11 唯一真源）
      const polys = (sim.zoningMap && sim.zoningMap.polygons) ? sim.zoningMap.polygons : [];
      for (let i = 0; i < polys.length; i++) {
        const rec = polys[i];
        if (!rec || !rec.poly || rec.poly.length < 3) continue;
        const zId = rec.zoneId;
        if (zId === 0 || zId === 9) continue; // 跳过 NONE / CORRIDOR 留白

        const poly = rec.poly;
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const p of poly) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        const spanX = maxX - minX, spanY = maxY - minY;
        if (spanX < 18 || spanY < 18) continue;

        // 街区主导朝向（取第一条长边）
        let baseYaw = 0;
        let bestEdgeLen = 0;
        for (let e = 0; e < poly.length; e++) {
          const a = poly[e], b = poly[(e + 1) % poly.length];
          const l = Math.hypot(b.x - a.x, b.y - a.y);
          if (l > bestEdgeLen) {
            bestEdgeLen = l;
            baseYaw = Math.atan2(b.x - a.x, b.y - a.y);
          }
        }

        // 按区划类型决定步长与建筑密度
        let step = 42;
        if (zId === 1 || zId === 2) step = 50;       // CBD / 商业
        else if (zId === 4 || zId === 3) step = 46;  // 高密住宅 / 商住
        else if (zId === 5) step = 52;               // 中密住宅
        else if (zId === 6) step = 54;               // 低密住宅
        else if (zId === 7) step = 58;               // 工业区
        else if (zId === 8) step = 95;               // 农田规划区
        else if (zId === 10) step = 48;              // 广场枢纽

        const maxSamples = 24;
        let placed = 0;

        for (let wx = minX + step * 0.45; wx <= maxX - step * 0.35 && placed < maxSamples; wx += step) {
          for (let wy = minY + step * 0.45; wy <= maxY - step * 0.35 && placed < maxSamples; wy += step) {
            const rnd = hash2D(wx * 0.37, wy * 0.41);
            const jx = wx + (rnd - 0.5) * step * 0.28;
            const jy = wy + (hash2D(wy * 0.53, wx * 0.29) - 0.5) * step * 0.28;

            if (!pointInPoly(jx, jy, poly)) continue;
            if (this.terrain.isWater(jx, jy) || this.terrain.isMountain(jx, jy)) continue;

            const elev = this.terrain.sampleElevation(jx, jy);
            if (elev < 1.2) continue;

            const distMain = Math.hypot(jx - mh.x, jy - mh.y);
            const inHistoricCore = distMain < wallR * 0.85;
            const r2 = hash2D(jx * 1.13, jy * 0.79);
            const yaw = baseYaw + (r2 > 0.5 ? Math.PI * 0.5 : 0);

            if (isMed || (inHistoricCore && zId !== 1 && r2 < 0.58)) {
              // 中世纪风貌或古城历史核
              if ((zId === 10 && r2 < 0.22) || (distMain < 95 && r2 < 0.10)) {
                const s = 18 + rnd * 12;
                pushInst('medKeep', jx, elev - 0.3, jy, s, s * (0.95 + r2 * 0.45), s, yaw);
              } else if (zId === 8) {
                if (rnd < 0.35) {
                  const s = 14 + rnd * 8;
                  pushInst('farmBarn', jx, elev - 0.2, jy, s, s * 0.9, s, yaw);
                }
              } else if (rnd < 0.14) {
                const s = 9 + r2 * 6;
                pushInst('treeOak', jx, elev - 0.2, jy, s, s * 1.1, s, rnd * 6.28);
              } else {
                const s = 13 + rnd * 8;
                pushInst('medHouse', jx, elev - 0.2, jy, s, s * (0.85 + r2 * 0.45), s * (0.9 + rnd * 0.25), yaw);
              }
            } else {
              // 现代时代按区划类型分层生长
              if (zId === 1) {
                // CBD 摩天楼
                const w = 20 + rnd * 10;
                const h = 24 + r2 * 36;
                pushInst('cbdTower', jx, elev - 0.3, jy, w * 0.92, h * 0.42, w * 0.92, yaw);
              } else if (zId === 2) {
                // 高密商业
                const w = 22 + rnd * 10;
                const h = 18 + r2 * 26;
                pushInst(r2 > 0.7 ? 'cbdTower' : 'commBlock', jx, elev - 0.3, jy, w, h * 0.72, w, yaw);
              } else if (zId === 3) {
                // 商住混合
                const w = 18 + rnd * 8;
                pushInst(r2 > 0.45 ? 'resMid' : 'commBlock', jx, elev - 0.2, jy, w, (16 + r2 * 22) * 0.85, w, yaw);
              } else if (zId === 4) {
                // 高密住宅
                const w = 17 + rnd * 7;
                pushInst('resHigh', jx, elev - 0.2, jy, w * 0.92, (16 + r2 * 20) * 0.65, w * 0.92, yaw);
              } else if (zId === 5) {
                // 中密住宅
                if (rnd < 0.16) {
                  const s = 10 + r2 * 6;
                  pushInst('treeOak', jx, elev - 0.2, jy, s, s, s, rnd * 6.28);
                } else {
                  const w = 17 + rnd * 7;
                  pushInst('resMid', jx, elev - 0.2, jy, w, (14 + r2 * 14) * 0.9, w, yaw);
                }
              } else if (zId === 6) {
                // 低密过渡带
                if (rnd < 0.30) {
                  const s = 10 + r2 * 7;
                  pushInst('treeOak', jx, elev - 0.2, jy, s, s * 1.1, s, rnd * 6.28);
                } else {
                  const w = 14 + rnd * 6;
                  pushInst('resLow', jx, elev - 0.2, jy, w, 12 + r2 * 6, w, yaw);
                }
              } else if (zId === 7) {
                // 工业资源区
                const w = 26 + rnd * 14;
                pushInst('indFactory', jx, elev - 0.2, jy, w, 16 + r2 * 12, w * 0.9, yaw);
              } else if (zId === 8) {
                // 农田谷仓
                if (rnd < 0.40) {
                  const w = 15 + rnd * 7;
                  pushInst('farmBarn', jx, elev - 0.2, jy, w, 13 + r2 * 5, w, yaw);
                }
              } else if (zId === 10) {
                // 广场/枢纽
                if (rnd < 0.45) {
                  const s = 11 + r2 * 6;
                  pushInst('treeOak', jx, elev - 0.2, jy, s, s, s, rnd * 6.28);
                } else {
                  const w = 20 + rnd * 8;
                  pushInst('commBlock', jx, elev - 0.2, jy, w, 16 + r2 * 10, w, yaw);
                }
              }
            }
            placed++;
          }
        }
      }

      // 2. 有机农田多边形（Voronoi + OBB）贴地 3D 农田地块与谷仓（严格零落水 RL28）
      this._rebuildFarmlandCrops(pushInst);

      // 3. 资源镇、海港码头、货运站场地标
      if (this.field && this.field.hubs) {
        for (let i = 1; i < this.field.hubs.length; i++) {
          const h = this.field.hubs[i];
          if (!h || this.terrain.isWater(h.x, h.y)) continue;
          const elev = this.terrain.sampleElevation(h.x, h.y);
          if (elev < 1.0) continue;
          if (h.isResourceTown || h.kind === 'mine' || h.kind === 'oil' || h.kind === 'forest' || h.kind === 'industrial') {
            pushInst('landmark', h.x, elev - 0.2, h.y, 26, 24, 26, (i * 1.1) % 6.28);
          }
        }
      }
      if (sim.maritimeNet && sim.maritimeNet.ports) {
        for (const p of sim.maritimeNet.ports) {
          const elev = Math.max(2.5, this.terrain.sampleElevation(p.x, p.y));
          pushInst('landmark', p.x, elev, p.y, 32, 26, 28, p.angle || 0);
        }
      }
      // 3b. Gemini02 玩家橘色工业区（playerFactoryZone）与市民工坊群
      if (sim.playerFactory && sim.playerFactory.active && !this.terrain.isWater(sim.playerFactory.cx, sim.playerFactory.cy)) {
        const pf = sim.playerFactory;
        const pElev = this.terrain.sampleElevation(pf.cx, pf.cy);
        const ca = Math.cos(pf.angle || 0), sa = Math.sin(pf.angle || 0);
        const hw = Math.max(60, (pf.width || 180) * 0.42);
        const hh = Math.max(45, (pf.height || 120) * 0.42);
        for (let gx = -1; gx <= 1; gx++) {
          for (let gy = -1; gy <= 1; gy++) {
            const lx = gx * hw * 0.65, ly = gy * hh * 0.65;
            const wx = pf.cx + lx * ca - ly * sa;
            const wy = pf.cy + lx * sa + ly * ca;
            if (!this.terrain.isWater(wx, wy)) {
              const e2 = this.terrain.sampleElevation(wx, wy);
              pushInst((gx === 0 && gy === 0) ? 'landmark' : 'indFactory', wx, e2 - 0.2, wy, 28, 20, 24, pf.angle || 0);
            }
          }
        }
      }
      if (sim.railNet && sim.railNet.stations) {
        for (const st of sim.railNet.stations) {
          if (st.demolished || this.terrain.isWater(st.x, st.y)) continue;
          const elev = this.terrain.sampleElevation(st.x, st.y);
          pushInst('indFactory', st.x, elev - 0.2, st.y, 38, 18, 22, st.angle || 0);
        }
      }

      // 4. 山麓/郊外自然林带（避开水体与高密城区）
      const bf = this.field && ((this.field.terrain && this.field.terrain.bayField) || ((this.field.terrain && this.field.terrain.bayField) || this.field.bayField));
      if (bf && bf.active) {
        const treeStep = 260;
        for (let wx = -5800; wx <= 5800; wx += treeStep) {
          for (let wy = -5800; wy <= 5800; wy += treeStep) {
            const r1 = hash2D(wx * 0.13, wy * 0.17);
            if (r1 > 0.34) continue;
            const jx = wx + (r1 - 0.17) * 180;
            const jy = wy + (hash2D(wy * 0.19, wx * 0.11) - 0.5) * 180;
            if (this.terrain.isWater(jx, jy)) continue;
            const elev = this.terrain.sampleElevation(jx, jy);
            if (elev < 6.0 || elev > 110.0) continue;
            // 避开已有可见区划内部
            if (sim.zoningMap && sim.zoningMap.getPolygonAt && sim.zoningMap.getPolygonAt(jx, jy)) continue;
            const s = 14 + r1 * 22;
            pushInst(elev > 22 ? 'treePine' : 'treeOak', jx, elev - 0.5, jy, s, s * 1.15, s, r1 * 18);
          }
        }
      }

      // 写入全部 InstancedMesh 矩阵
      const dummy = new THREE.Object3D();
      let total = 0;
      for (const [key, entry] of Object.entries(this.instancedMeshes)) {
        const list = buckets[key];
        const im = entry.mesh;
        im.count = list.length;
        for (let i = 0; i < list.length; i++) {
          const d = list[i];
          dummy.position.set(d[0], d[1], d[2]);
          dummy.scale.set(d[3], d[4], d[5]);
          dummy.rotation.set(0, d[6], 0);
          dummy.updateMatrix();
          im.setMatrixAt(i, dummy.matrix);
        }
        im.instanceMatrix.needsUpdate = true;
        total += list.length;
      }
      this.totalInstances = total;
    }

    _rebuildFarmlandCrops(pushInst) {
      if (this.cropMesh) {
        this.group.remove(this.cropMesh);
        this.cropMesh.geometry.dispose();
        this.cropMesh.material.dispose();
        this.cropMesh = null;
      }
      const rm = this.field && this.field.resourceMap;
      const fn = rm && rm.farmlandNet;
      if (!fn || !fn.polygons || !fn.polygons.length) return;

      const cropColors = [
        srgbHex(0xc8b256), // 麦田金黄
        srgbHex(0x88a84d), // 嫩绿作物
        srgbHex(0xa89b52), // 熟稻赭黄
        srgbHex(0x6d8e46), // 深绿蔬菜
      ];

      const pos = [];
      const col = [];
      const polys = fn.polygons;
      for (let i = 0; i < polys.length; i++) {
        const fp = polys[i];
        const pts = fp.pts || fp.poly || fp;
        if (!pts || pts.length < 3) continue;

        let cx = 0, cy = 0, wet = false;
        for (const p of pts) {
          cx += p.x; cy += p.y;
          if (this.terrain.isWater(p.x, p.y)) { wet = true; break; }
        }
        if (wet) continue;
        cx /= pts.length; cy /= pts.length;
        if (this.terrain.isWater(cx, cy)) continue;

        const cElev = this.terrain.sampleElevation(cx, cy);
        if (cElev < 1.2) continue;

        const cc = cropColors[i % cropColors.length];
        // 扇形三角化贴地农田地块（略微内缩 6% 露出田埂）
        for (let k = 0; k < pts.length; k++) {
          const a = pts[k], b = pts[(k + 1) % pts.length];
          const ax = cx + (a.x - cx) * 0.93, az = cy + (a.y - cy) * 0.93;
          const bx = cx + (b.x - cx) * 0.93, bz = cy + (b.y - cy) * 0.93;
          const ea = this.terrain.sampleElevation(ax, az) + 0.28;
          const eb = this.terrain.sampleElevation(bx, bz) + 0.28;
          pos.push(cx, cElev + 0.28, cy, ax, ea, az, bx, eb, bz);
          col.push(cc.r, cc.g, cc.b, cc.r, cc.g, cc.b, cc.r, cc.g, cc.b);
        }

        // 部分农田角落点缀谷仓
        if (i % 5 === 0) {
          pushInst('farmBarn', cx, cElev - 0.1, cy, 14, 12, 14, (i * 1.3) % 6.28);
        }
      }

      if (pos.length === 0) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.95,
        metalness: 0.0,
        side: THREE.DoubleSide,
      });
      this.cropMesh = new THREE.Mesh(geo, mat);
      this.cropMesh.receiveShadow = true;
      this.group.add(this.cropMesh);
    }

    updateLOD(cameraDist) {
      // 超远景隐藏小树以保帧率
      const showTrees = cameraDist < 4200;
      if (this.instancedMeshes.treeOak) this.instancedMeshes.treeOak.mesh.visible = showTrees;
      if (this.instancedMeshes.treePine) this.instancedMeshes.treePine.mesh.visible = cameraDist < 5600;
    }

    dispose() {
      for (const entry of Object.values(this.instancedMeshes)) {
        this.group.remove(entry.mesh);
        entry.mesh.geometry.dispose();
      }
      if (this.cropMesh) {
        this.group.remove(this.cropMesh);
        this.cropMesh.geometry.dispose();
        this.cropMesh.material.dispose();
      }
      this.sharedMat.dispose();
    }
  }

  window.City3D.BuildingSystem = BuildingSystem;
})();
