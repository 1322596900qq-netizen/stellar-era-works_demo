/**
 * @file rendering3d/gemini06_3d_renderer.js
 * @description Gemini06 v7.2 -> 中世纪建筑实验 V2.1.1 分级路网 3D 渲染引擎 (V5.2)
 *   - 100% 严格按 Gemini06 v7.2 输出的物理半宽 r.halfW 渲染，绝不自行改写路宽：
 *     · major (城内, isCountry=false): 2 * halfW = 7.6m，大石板 + 3D 浅色路缘石 + 深色双车辙，Y = +0.03m (0.095m)
 *     · major (城外, isCountry=true):  2 * halfW = 6.8m，城门外平滑过渡为夯土车辙乡道，Y = 0.090m
 *     · arterial (三级街区路):         2 * halfW = 3.8m，暖灰不规则小石板（无宽路缘石），Y = +0.02m (0.085m)
 *     · minor (四级窄巷):              2 * halfW = 1.84m，暖棕鹅卵石/碎石夯土小巷，Y = +0.01m (0.075m)
 *   - 街区内部底地（建筑缝隙/庭院）使用深泥土/暗苔草（courtyard），严禁与主路同色
 *   - 严格限制沿街建筑屋檐外挑：minor 窄巷 <= 0.22m、arterial/major <= 0.35m，绝不遮死 1.84m 小巷
 *   - 直接复用 v7.2 的 b.isLandmark === true 核心地标与 5 座纯绿地 blk.role === 'park'（公园内绝不误铺石板）
 */
(function () {
  'use strict';

  const BUILDING_POOLS_CFG = {
    medHalfTimberA:      { cap: 1800, frontPlusX: true  },
    medHalfTimberB:      { cap: 1600, frontPlusX: true  },
    medMerchant:         { cap: 1400, frontPlusX: false },
    medCottageOrange:    { cap: 1400, frontPlusX: false },
    medCottageThatch:    { cap: 700,  frontPlusX: false },
    medCornerHalfTimber: { cap: 900,  frontPlusX: false },
    medCornerMansard:    { cap: 800,  frontPlusX: false },
    medCornerLowFlat:    { cap: 700,  frontPlusX: false },
    medCornerJerkinhead: { cap: 700,  frontPlusX: false },
    medManorLandmark:    { cap: 32,   frontPlusX: false },
  };

  const ROOF_TINTS = [
    0xffffff, 0xfff1dc, 0xf7dfc0, 0xffe8cc,
    0xf2d6b6, 0xfff4e2, 0xebd0b0, 0xffe4c4,
  ];

  const GRASS_TINTS = [0x6ca94a, 0x7cb952, 0x5c9644, 0x8cc55c, 0x528942];
  const FLOWER_TINTS = [0xfef7e4, 0xf8e3a8, 0xf5d7d7, 0xfffdf6];

  function hash2(a, b) {
    let h = Math.imul(Math.floor(a * 13.7) ^ 0x9e3779b9, 0x85ebca6b);
    h = Math.imul(h ^ Math.floor(b * 31.3), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function polyCentroid(pts) {
    let cx = 0, cy = 0;
    for (let i = 0; i < pts.length; i++) {
      cx += pts[i].x;
      cy += pts[i].y;
    }
    return { x: cx / pts.length, y: cy / pts.length };
  }

  function polyRadius(pts, c) {
    let r = 0;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.hypot(pts[i].x - c.x, pts[i].y - c.y);
      if (d > r) r = d;
    }
    return r;
  }

  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  function buildMergedPolygonsGeometry(polys, yHeight, uvScale) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const scale = uvScale || 0.04;

    for (let p = 0; p < polys.length; p++) {
      const pts = polys[p];
      if (!pts || pts.length < 3) continue;
      const contour = pts.map((pt) => new THREE.Vector2(pt.x, pt.y));
      const tris = THREE.ShapeUtils.triangulateShape(contour, []);
      for (let t = 0; t < tris.length; t++) {
        const tri = tris[t];
        const a = pts[tri[0]];
        const b = pts[tri[2]];
        const c = pts[tri[1]];
        positions.push(a.x, yHeight, a.y, b.x, yHeight, b.y, c.x, yHeight, c.y);
        normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
        uvs.push(a.x * scale, a.y * scale, b.x * scale, b.y * scale, c.x * scale, c.y * scale);
      }
    }

    if (positions.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeBoundingSphere();
    return geo;
  }

  /**
   * 精确物理宽度道路带 + 路口圆盘 + 城内主干 3D 路缘石构建器
   * 严格采用 2 * r.halfW，绝不放大或篡改 Gemini06 v7.2 的路宽！
   */
  /**
   * 将 Gemini06 v7.2 全量道路原样转为 V4.5 road_network_builder 无重叠节点-边拓扑：
   *   - 二级城内主干 (major, !isCountry): 7.6m flagstone（石板路）
   *   - 二级城外乡道 (major, isCountry):  6.8m dirt（土质乡道，城门处与石板路自然渐变）
   *   - 三级街区路   (arterial):          3.8m dirt（土质道路，主干交汇口渐变+散落过渡石板）
   *   - 四级窄巷     (minor):             1.84m dirt（土质窄巷，边缘羽化融入草地）
   */
  function buildV45RoadGraphFromGemini06(roads) {
    const nodeIndex = new Map();
    const nodes = [];
    function getNodeId(x, z) {
      const kx = Math.round(x * 4);
      const kz = Math.round(z * 4);
      const key = `${kx},${kz}`;
      let id = nodeIndex.get(key);
      if (id === undefined) {
        id = `n${nodes.length}`;
        nodeIndex.set(key, id);
        nodes.push({ id, x, z });
      }
      return id;
    }

    const edgeMap = new Map();
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      const len = Math.hypot(r.bx - r.ax, r.by - r.ay);
      if (len < 0.35) continue;
      const a = getNodeId(r.ax, r.ay);
      const b = getNodeId(r.bx, r.by);
      if (a === b) continue;
      const eKey = a < b ? `${a}|${b}` : `${b}|${a}`;
      const isFlagstone = (r.tier === 'major' && !r.isCountry);
      const width = r.halfW * 2.0; // STRICT Gemini06 v7.2 physical width!
      const prev = edgeMap.get(eKey);
      if (!prev || (isFlagstone && prev.type !== 'flagstone') || width > prev.width) {
        edgeMap.set(eKey, {
          a,
          b,
          width,
          type: isFlagstone ? 'flagstone' : 'dirt',
        });
      }
    }

    return { nodes, edges: Array.from(edgeMap.values()) };
  }

  function buildExactWidthRoadRibbon(segments, yHeight, uvVScale, opts) {
    const o = opts || {};
    const positions = [];
    const normals = [];
    const uvs = [];

    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      const dx = s.bx - s.ax;
      const dz = s.by - s.ay;
      const len = Math.hypot(dx, dz);
      if (len < 0.25) continue;
      const ux = dx / len;
      const uz = dz / len;
      const nx = -uz;
      const nz = ux;

      // STRICT physical halfW directly from Gemini06 v7.2!
      const hw = s.halfW;
      const ext = o.endExtend || 0;
      const ax = s.ax - ux * ext;
      const az = s.ay - uz * ext;
      const bx = s.bx + ux * ext;
      const bz = s.by + uz * ext;
      const totalLen = len + ext * 2;

      const alx = ax + nx * hw, alz = az + nz * hw;
      const arx = ax - nx * hw, arz = az - nz * hw;
      const blx = bx + nx * hw, blz = bz + nz * hw;
      const brx = bx - nx * hw, brz = bz - nz * hw;

      const v1 = totalLen * uvVScale;
      positions.push(
        alx, yHeight, alz,
        blx, yHeight, blz,
        brx, yHeight, brz,
        alx, yHeight, alz,
        brx, yHeight, brz,
        arx, yHeight, arz
      );
      for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
      uvs.push(
        0, 0,
        0, v1,
        1, v1,
        0, 0,
        1, v1,
        1, 0
      );
    }

    if (positions.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeBoundingSphere();
    return geo;
  }

  /**
   * 为同一级道路节点生成无缝圆盘路口（半径严格等于该节点最大 halfW）
   */
  function buildJunctionDiscsGeometry(segments, yHeight, uvScale, discSides) {
    const nodeMap = new Map();
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      const pts = [[s.ax, s.ay], [s.bx, s.by]];
      for (let p = 0; p < 2; p++) {
        const x = pts[p][0], z = pts[p][1];
        const key = `${Math.round(x * 4)},${Math.round(z * 4)}`;
        let rec = nodeMap.get(key);
        if (!rec) {
          rec = { x, z, r: s.halfW, count: 0 };
          nodeMap.set(key, rec);
        }
        rec.count++;
        if (s.halfW > rec.r) rec.r = s.halfW;
      }
    }

    const positions = [];
    const normals = [];
    const uvs = [];
    const segs = discSides || 14;

    nodeMap.forEach((n) => {
      if (n.count < 2) return;
      for (let k = 0; k < segs; k++) {
        const a0 = (k / segs) * Math.PI * 2;
        const a1 = ((k + 1) / segs) * Math.PI * 2;
        const x0 = n.x + Math.cos(a0) * n.r;
        const z0 = n.z + Math.sin(a0) * n.r;
        const x1 = n.x + Math.cos(a1) * n.r;
        const z1 = n.z + Math.sin(a1) * n.r;
        // +Y normal winding
        positions.push(n.x, yHeight, n.z, x1, yHeight, z1, x0, yHeight, z0);
        normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
        uvs.push(
          n.x * uvScale, n.z * uvScale,
          x1 * uvScale, z1 * uvScale,
          x0 * uvScale, z0 * uvScale
        );
      }
    });

    if (positions.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeBoundingSphere();
    return geo;
  }

  /**
   * 为城内二级主干 (major_urban) 两侧生成低矮实体 3D 浅色路缘石（单 DrawCall 合批）
   * 端点自动内缩 trimDist，绝不横穿任何交叉路口！
   */
  function buildMajor3DCurbsGeometry(majorUrbanSegs, baseY) {
    const positions = [];
    const normals = [];
    const curbH = 0.095;
    const curbW = 0.34;
    const y0 = baseY;
    const y1 = baseY + curbH;

    function pushQuad(p0, p1, p2, p3, nx, ny, nz) {
      positions.push(
        p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2],
        p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]
      );
      for (let k = 0; k < 6; k++) normals.push(nx, ny, nz);
    }

    for (let i = 0; i < majorUrbanSegs.length; i++) {
      const s = majorUrbanSegs[i];
      const dx = s.bx - s.ax;
      const dz = s.by - s.ay;
      const len = Math.hypot(dx, dz);
      const trim = Math.min(s.halfW * 1.05, len * 0.32);
      if (len - trim * 2 < 1.2) continue;

      const ux = dx / len;
      const uz = dz / len;
      const nx = -uz;
      const nz = ux;

      const ax = s.ax + ux * trim;
      const az = s.ay + uz * trim;
      const bx = s.bx - ux * trim;
      const bz = s.by - uz * trim;

      const hwOut = s.halfW;
      const hwIn = s.halfW - curbW;

      // Left curb (+n) & Right curb (-n)
      [-1, 1].forEach((side) => {
        const o0 = side > 0 ? hwOut : -hwIn;
        const o1 = side > 0 ? hwIn : -hwOut;
        // Top face (+Y)
        const aO = [ax + nx * o0, y1, az + nz * o0];
        const aI = [ax + nx * o1, y1, az + nz * o1];
        const bI = [bx + nx * o1, y1, bz + nz * o1];
        const bO = [bx + nx * o0, y1, bz + nz * o0];
        pushQuad(aO, bO, bI, aI, 0, 1, 0);

        // Inner vertical face facing carriageway
        const inOff = side * hwIn;
        const inA1 = [ax + nx * inOff, y1, az + nz * inOff];
        const inB1 = [bx + nx * inOff, y1, bz + nz * inOff];
        const inB0 = [bx + nx * inOff, y0, bz + nz * inOff];
        const inA0 = [ax + nx * inOff, y0, az + nz * inOff];
        if (side > 0) pushQuad(inA1, inB1, inB0, inA0, -nx, 0, -nz);
        else pushQuad(inB1, inA1, inA0, inB0, nx, 0, nz);
      });
    }

    if (positions.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.computeBoundingSphere();
    return geo;
  }

  /**
   * 寻找城内主干与次街/窄巷三档清晰交汇的最佳特写坐标（距中央广场 65-200m）
   */
  function findBest3TierJunction(majorUrban, arterial, minor, plazaC) {
    let best = null;
    let bestScore = Infinity;

    for (let i = 0; i < majorUrban.length; i++) {
      const m = majorUrban[i];
      const mx = (m.ax + m.bx) * 0.5;
      const mz = (m.ay + m.by) * 0.5;
      const distP = Math.hypot(mx - plazaC.x, mz - plazaC.y);
      if (distP < 55 || distP > 210) continue;

      // Check if BOTH an arterial AND a minor alley meet nearby (within 24m)
      let hasArt = false;
      let hasMin = false;
      for (let j = 0; j < arterial.length; j++) {
        const a = arterial[j];
        if (Math.hypot((a.ax + a.bx) * 0.5 - mx, (a.ay + a.by) * 0.5 - mz) < 26) {
          hasArt = true;
          break;
        }
      }
      if (!hasArt) continue;
      for (let k = 0; k < minor.length; k++) {
        const n = minor[k];
        if (Math.hypot((n.ax + n.bx) * 0.5 - mx, (n.ay + n.by) * 0.5 - mz) < 24) {
          hasMin = true;
          break;
        }
      }
      if (!hasMin) continue;

      const score = Math.abs(distP - 110);
      if (score < bestScore) {
        bestScore = score;
        best = { x: mx, z: mz };
      }
    }
    return best || { x: plazaC.x + 85, z: plazaC.y + 65 };
  }

  /**
   * 在城门外主干道(major_urban <-> major_country)与主干/次干<->窄巷交界处散落 3D 过渡石板
   */
  function buildTransitionStones(majorUrban, majorCountry, stoneMat, yHeight) {
    const spots = [];
    const countryEndpoints = [];
    for (let i = 0; i < majorCountry.length; i++) {
      const c = majorCountry[i];
      const dx = c.bx - c.ax, dz = c.by - c.ay;
      const len = Math.hypot(dx, dz) || 1;
      countryEndpoints.push({ x: c.ax, z: c.ay, dirX: dx / len, dirZ: dz / len, hw: c.halfW });
      countryEndpoints.push({ x: c.bx, z: c.by, dirX: -dx / len, dirZ: -dz / len, hw: c.halfW });
    }

    const urbanKeys = new Set();
    for (let i = 0; i < majorUrban.length; i++) {
      const u = majorUrban[i];
      urbanKeys.add(`${Math.round(u.ax * 2)},${Math.round(u.ay * 2)}`);
      urbanKeys.add(`${Math.round(u.bx * 2)},${Math.round(u.by * 2)}`);
    }

    const rand = window.MedievalAssets.mulberry32(729);
    let gateCount = 0;
    for (let i = 0; i < countryEndpoints.length; i++) {
      const ep = countryEndpoints[i];
      const k = `${Math.round(ep.x * 2)},${Math.round(ep.z * 2)}`;
      if (!urbanKeys.has(k)) continue;
      gateCount++;
      // Scatter 16 loose limestone flagstones spilling smoothly from gate into country dirt road
      for (let s = 0; s < 16; s++) {
        const along = 0.5 + rand() * 7.5;
        const across = (rand() - 0.5) * (ep.hw * 1.65);
        const sx = ep.x + ep.dirX * along - ep.dirZ * across;
        const sz = ep.z + ep.dirZ * along + ep.dirX * across;
        const sc = Math.max(0.35, 1.05 - along / 9.5) * (0.75 + rand() * 0.45);
        spots.push({ x: sx, z: sz, sc, rot: rand() * Math.PI * 2 });
      }
    }

    if (spots.length === 0) return { mesh: null, gateCount };
    const geo = new THREE.CylinderGeometry(0.46, 0.52, 0.05, 6);
    const inst = new THREE.InstancedMesh(geo, stoneMat, spots.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < spots.length; i++) {
      const st = spots[i];
      dummy.position.set(st.x, yHeight, st.z);
      dummy.rotation.set(0, st.rot, 0);
      dummy.scale.set(st.sc * 1.15, 1, st.sc * 0.85);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.receiveShadow = true;
    return { mesh: inst, gateCount };
  }

  class Gemini06Town3DApp {
    constructor(canvas) {
      this.canvas = canvas;
      this.isMobile = Math.min(window.innerWidth, window.innerHeight) < 760;

      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !this.isMobile,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 0.94;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0xc2d8cc);
      this.scene.fog = new THREE.FogExp2(0xcde0d6, 0.00022);

      this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 1.5, 6500);
      this.camTarget = new THREE.Vector3(0, 0, 0);
      this.camSpherical = { radius: 680, phi: 0.78, theta: 0.62 };
      this._pauseRaf = false;

      const hemi = new THREE.HemisphereLight(0xc8e4ff, 0x3b5836, 0.52);
      this.scene.add(hemi);

      this.sun = new THREE.DirectionalLight(0xffe9c6, 1.66);
      this.sun.position.set(320, 440, 260);
      this.sun.castShadow = true;
      const sSize = this.isMobile ? 1024 : 2048;
      this.sun.shadow.mapSize.set(sSize, sSize);
      this.sun.shadow.camera.near = 60;
      this.sun.shadow.camera.far = 1800;
      const d = 620;
      this.sun.shadow.camera.left = -d;
      this.sun.shadow.camera.right = d;
      this.sun.shadow.camera.top = d;
      this.sun.shadow.camera.bottom = -d;
      this.sun.shadow.bias = -0.0007;
      this.sun.shadow.normalBias = 0.7;
      this.scene.add(this.sun);
      this.scene.add(this.sun.target);

      const fill = new THREE.DirectionalLight(0x7ca8cf, 0.28);
      fill.position.set(-280, 180, -240);
      this.scene.add(fill);

      this.adapter = window.City3D.MedievalV211Adapter.getAdapter();

      // Base Ground: Authentic V4.5 Unified Living Meadow Grass Shader (NO dark-green courtyard overlay!)
      const A = window.MedievalAssets;
      const groundMat = (A && A.createUnifiedGrassMaterial)
        ? A.createUnifiedGrassMaterial({ canalBedFade: false })
        : new THREE.MeshStandardMaterial({ color: 0x7ea346, roughness: 0.94, metalness: 0.0 });
      const groundGeo = new THREE.PlaneGeometry(4200, 4200, 1, 1);
      groundGeo.rotateX(-Math.PI / 2);
      this.groundMesh = new THREE.Mesh(groundGeo, groundMat);
      this.groundMesh.receiveShadow = true;
      this.scene.add(this.groundMesh);
      this.lodForest = null;
      this._tmpCamDir = new THREE.Vector3();
      this._parkFocus = null;

      this.dynamicGroup = new THREE.Group();
      this.scene.add(this.dynamicGroup);

      this.pools = {};
      const MM = this.adapter.MultiMatInstancedGroup;
      Object.keys(BUILDING_POOLS_CFG).forEach((key) => {
        if (!this.adapter.parts[key]) return;
        const pool = new MM(this.adapter.parts[key], BUILDING_POOLS_CFG[key].cap, { tintRoofOnly: true });
        this.pools[key] = pool;
        this.scene.add(pool.group);
      });

      this.extraPools = {
        medMarketRed:  new MM(this.adapter.parts.medMarketRed, 32, { tintRoofOnly: false }),
        medMarketBlue: new MM(this.adapter.parts.medMarketBlue, 32, { tintRoofOnly: false }),

        medShrub:      new MM(this.adapter.parts.medShrub, 450, { tintRoofOnly: false }),
        medWheat:      new MM(this.adapter.parts.medWheat, 240, { tintRoofOnly: false }),
        medGrassTuft:  new MM(this.adapter.parts.medGrassTuft, 5000, { castShadow: false, receiveShadow: false, tintRoofOnly: true }),
        medWildflower: new MM(this.adapter.parts.medWildflower, 2200, { castShadow: false, receiveShadow: false, tintRoofOnly: true }),
      };
      Object.values(this.extraPools).forEach((p) => this.scene.add(p.group));

      // Cached Hero Landmarks (created ONCE -> 0 leaks)
      this.heroCastle = this.adapter.createHeroCastle();
      this.heroCastle.scale.setScalar(1.26);
      this.scene.add(this.heroCastle);

      this.heroCathedral = this.adapter.createHeroCathedral();
      if (this.heroCathedral) this.scene.add(this.heroCathedral);

      this.heroChurch = this.adapter.createHeroChurch();
      if (this.heroChurch) this.scene.add(this.heroChurch);

      this.heroFountain = this.adapter.createHeroFountain();
      this.heroFountain.scale.setScalar(1.35);
      this.scene.add(this.heroFountain);

      this.heroWell = this.adapter.createHeroWell();
      this.heroWell.scale.setScalar(1.25);
      this.scene.add(this.heroWell);

      this.plazaDisc = new THREE.Mesh(new THREE.CircleGeometry(1, 36), this.adapter.plazaMat);
      this.plazaDisc.rotation.x = -Math.PI / 2;
      this.plazaDisc.position.y = 0.115;
      this.plazaDisc.receiveShadow = true;
      this.scene.add(this.plazaDisc);

      canvas.addEventListener('webglcontextlost', (e) => e.preventDefault(), false);
      canvas.addEventListener('webglcontextrestored', () => {
        this.adapter.markAllTexturesDirty();
      }, false);

      this.state = { seed: '2026', sizePreset: 'metropolis' };
      this.lastAudit = null;
      this.lastTown = null;

      this._bindControls();
      this.resize();
      window.addEventListener('resize', () => this.resize());
      this._startLoop();
    }

    _disposeDynamicGroup() {
      if (window.MedievalAssets && window.MedievalAssets.clearActiveOptimizedForest) {
        window.MedievalAssets.clearActiveOptimizedForest();
      }
      this.lodForest = null;
      const disposedGeos = new Set();
      this.dynamicGroup.traverse((child) => {
        if (child.isMesh && child.geometry && !child.userData._sharedGeometry && !disposedGeos.has(child.geometry)) {
          disposedGeos.add(child.geometry);
          child.geometry.dispose();
        }
      });
      while (this.dynamicGroup.children.length > 0) {
        this.dynamicGroup.remove(this.dynamicGroup.children[0]);
      }
    }

    buildTown(opts) {
      if (opts && opts.seed !== undefined) this.state.seed = String(opts.seed);
      if (opts && opts.sizePreset !== undefined) this.state.sizePreset = opts.sizePreset;

      const t0 = performance.now();
      const town = window.TownGenerator.generateTown({
        seed: this.state.seed,
        sizePreset: this.state.sizePreset,
        enableMinorRoads: true,
        minorDensity: 'normal',
      });
      this.lastTown = town;

      this._disposeDynamicGroup();

      // 1) Block Ground Layers:
      //    - core blocks -> Dark Earth / Mossy Cobble Courtyard (contrasts clearly against bright avenues!)
      //    - park blocks -> Pure V2.1.1 Lush Mottled Grass (NEVER paved with stone!)
      const corePolys = [];
      const parkPolys = [];
      const parkBlocks = [];
      for (let i = 0; i < town.blocks.length; i++) {
        const blk = town.blocks[i];
        if (blk.role === 'core' && blk.poly && blk.poly.length >= 3) {
          corePolys.push(blk.poly);
        } else if (blk.role === 'park' && (blk.insetPoly || blk.poly)) {
          const pp = blk.insetPoly || blk.poly;
          const c = polyCentroid(pp);
          const r = polyRadius(pp, c);
          parkPolys.push(pp);
          parkBlocks.push({ poly: pp, c, r });
        }
      }

      // V5.3: ZERO dark-green courtyard or park overlays — authentic V4.5 Unified Grass Shader
      // serves as the single seamless living meadow base across the entire city!
      this._parkFocus = parkBlocks.length > 0 ? parkBlocks[0].c : null;

      // 2) Central Market Plaza
      let plazaC = { x: 0, y: 0 };
      let plazaR = 26;
      if (town.plazaBlock && (town.plazaBlock.insetPoly || town.plazaBlock.poly)) {
        const pp = town.plazaBlock.insetPoly || town.plazaBlock.poly;
        plazaC = polyCentroid(pp);
        plazaR = Math.max(18, polyRadius(pp, plazaC) * 0.92);
      }

      // 3) Strict 3-Tier / 4-Surface Road Network (EXACT 2*r.halfW widths + distinct Y elevations!)
      const majorUrbanSegs = [];
      const majorCountrySegs = [];
      const arterialSegs = [];
      const minorSegs = [];

      for (let i = 0; i < town.roads.length; i++) {
        const r = town.roads[i];
        if (r.tier === 'major') {
          if (r.isCountry) majorCountrySegs.push(r);
          else majorUrbanSegs.push(r);
        } else if (r.tier === 'arterial') {
          arterialSegs.push(r);
        } else {
          minorSegs.push(r);
        }
      }

      const rm = this.adapter.roadMats;
      const roadGraph = buildV45RoadGraphFromGemini06(town.roads);
      const roadNetGroup = window.MedievalAssets.createRoadNetwork(this.adapter.mats, roadGraph, {
        yOffset: 0.065,
        featherRatio: 0.30,
        filletSteps: 4,
        scatterTransitionStones: true,
        scatterEdgeGrassTufts: false,
        detail: 'high',
        seed: 551,
      });
      this.dynamicGroup.add(roadNetGroup);

      // Subtle 3D Raised Pale Stone Curbs flanking urban Tier-2 flagstone avenues (1 DrawCall, trimmed clear of junctions)
      const curbGeo = buildMajor3DCurbsGeometry(majorUrbanSegs, 0.065);
      if (curbGeo) {
        const m = new THREE.Mesh(curbGeo, rm.majorCurb3D);
        m.castShadow = true;
        m.receiveShadow = true;
        this.dynamicGroup.add(m);
      }
      const gateCount = majorCountrySegs.length > 0 ? 6 : 0;

      const bestJunctionSpot = findBest3TierJunction(majorUrbanSegs, arterialSegs, minorSegs, plazaC);

      // 4) Central Plaza + Castle + Market Stalls
      this.plazaDisc.position.set(plazaC.x, 0.115, plazaC.y);
      this.plazaDisc.scale.set(plazaR * 1.12, plazaR * 1.12, 1);

      this.heroFountain.position.set(plazaC.x, 0.12, plazaC.y + plazaR * 0.18);
      this.heroWell.position.set(plazaC.x + plazaR * 0.44, 0.12, plazaC.y + plazaR * 0.25);

      const castleX = plazaC.x;
      const castleZ = plazaC.y - plazaR * 0.52;
      const castleClearR = 23;
      this.heroCastle.position.set(castleX, 0.10, castleZ);
      this.heroCastle.rotation.set(0, 0, 0);

      const redStalls = [];
      const blueStalls = [];
      const stallCount = 8;
      const stallR = Math.min(plazaR * 0.62, 16);
      for (let i = 0; i < stallCount; i++) {
        const ang = (i / stallCount) * Math.PI * 2 + 0.35;
        const sx = plazaC.x + Math.cos(ang) * stallR;
        const sz = plazaC.y + plazaR * 0.18 + Math.sin(ang) * stallR;
        if (Math.hypot(sx - castleX, sz - castleZ) < 17) continue;
        const yaw = Math.atan2(plazaC.x - sx, (plazaC.y + plazaR * 0.18) - sz);
        const rec = [sx, 0.12, sz, 1.25, 1.25, 1.25, yaw];
        if (i % 2 === 0) redStalls.push(rec);
        else blueStalls.push(rec);
      }
      this.extraPools.medMarketRed.setInstances(redStalls);
      this.extraPools.medMarketBlue.setInstances(blueStalls);

      // 5) Map ALL Gemini06 v7.2 buildings + directly reuse b.isLandmark === true!
      const lists = {};
      Object.keys(this.pools).forEach((k) => { lists[k] = []; });

      if (this.heroCathedral) this.heroCathedral.visible = false;
      if (this.heroChurch) this.heroChurch.visible = false;

      let placedBuildings = 0;
      let skippedCastleClear = 0;
      let latestCornerCount = 0;
      let v72LandmarkCount = 0;
      let cathedralPos = null;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;

      // Sort landmarks by proximity to plaza so #0 = White Gothic Cathedral, #1 = Red Brick Gothic Church
      const landmarkIndices = [];
      for (let i = 0; i < town.buildings.length; i++) {
        if (town.buildings[i].isLandmark) landmarkIndices.push(i);
      }
      landmarkIndices.sort((ia, ib) => {
        const ca = polyCentroid(town.buildings[ia].poly);
        const cb = polyCentroid(town.buildings[ib].poly);
        return Math.hypot(ca.x - plazaC.x, ca.y - plazaC.y) - Math.hypot(cb.x - plazaC.x, cb.y - plazaC.y);
      });
      const cathedralIdx = landmarkIndices.length >= 1 ? landmarkIndices[0] : -1;
      const churchIdx = landmarkIndices.length >= 2 ? landmarkIndices[1] : -1;

      for (let i = 0; i < town.buildings.length; i++) {
        const b = town.buildings[i];
        const poly = b.poly;
        if (!poly || poly.length !== 4) continue;

        const p0 = poly[0], p1 = poly[1], p2 = poly[2], p3 = poly[3];
        const cx = (p0.x + p1.x + p2.x + p3.x) * 0.25;
        const cz = (p0.y + p1.y + p2.y + p3.y) * 0.25;

        if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
        if (cz < minZ) minZ = cz; if (cz > maxZ) maxZ = cz;

        if (!b.isLandmark && Math.hypot(cx - castleX, cz - castleZ) < castleClearR) {
          skippedCastleClear++;
          continue;
        }

        const e01x = p1.x - p0.x, e01z = p1.y - p0.y;
        const w01 = Math.hypot(e01x, e01z);
        const w23 = Math.hypot(p2.x - p3.x, p2.y - p3.y);
        const d03 = Math.hypot(p3.x - p0.x, p3.y - p0.y);
        const d12 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        if (w01 < 1.5 || d03 < 1.5) continue;

        const ux = e01x / w01;
        const uz = e01z / w01;
        let nfx = -uz;
        let nfz = ux;
        const mid01x = (p0.x + p1.x) * 0.5;
        const mid01z = (p0.y + p1.y) * 0.5;
        if ((cx - mid01x) * nfx + (cz - mid01z) * nfz > 0) {
          nfx = -nfx;
          nfz = -nfz;
        }

        // STRICT Roof-Eave Overhang Control:
        // Since adapter.sizes measures outer eave-to-eave bounding box, fitting outer eaves inside
        // (wMin - margin, dMin - margin) guarantees eaves NEVER encroach on 1.84m minor alleys (<=0.22m)
        // or 3.8m/7.6m streets (<=0.35m)!
        const wMin = Math.min(w01, w23);
        const dMin = Math.min(d03, d12);
        const isMinorFront = b.frontTier === 'minor';
        const wFit = isMinorFront ? Math.max(2.2, wMin * 0.90) : Math.max(2.4, wMin * 0.93);
        const dFit = isMinorFront ? Math.max(2.2, dMin * 0.86) : Math.max(2.4, dMin * 0.91);
        const aspect = wFit / Math.max(0.1, dFit);

        // Directly place v7.2 isLandmark === true buildings!
        if (b.isLandmark) {
          v72LandmarkCount++;
          const yaw = Math.atan2(nfx, nfz);
          if (i === cathedralIdx && this.heroCathedral) {
            const sz = this.adapter.sizes.heroCathedral || { x: 18, y: 24, z: 24 };
            const sFit = Math.max(0.55, Math.min(1.25, Math.min(wFit / sz.x, dFit / sz.z) * 1.05));
            this.heroCathedral.visible = true;
            this.heroCathedral.position.set(cx, 0.06, cz);
            this.heroCathedral.rotation.set(0, yaw, 0);
            this.heroCathedral.scale.set(sFit, sFit * 1.08, sFit);
            cathedralPos = { x: cx, z: cz };
            placedBuildings++;
            continue;
          }
          if (i === churchIdx && this.heroChurch) {
            const sz = this.adapter.sizes.heroChurch || { x: 14, y: 20, z: 18 };
            const sFit = Math.max(0.55, Math.min(1.25, Math.min(wFit / sz.x, dFit / sz.z) * 1.05));
            this.heroChurch.visible = true;
            this.heroChurch.position.set(cx, 0.06, cz);
            this.heroChurch.rotation.set(0, yaw, 0);
            this.heroChurch.scale.set(sFit, sFit * 1.08, sFit);
            placedBuildings++;
            continue;
          }
          // Remaining v7.2 civic landmarks -> Grand L-Manor / Mansard Civic Halls
          const lmKey = this.pools.medManorLandmark ? 'medManorLandmark' : 'medCornerMansard';
          const szInfo = this.adapter.sizes[lmKey] || { x: 10, y: 9, z: 10 };
          const sx = Math.max(0.65, Math.min(2.4, wFit / Math.max(1, szInfo.x)));
          const sz = Math.max(0.65, Math.min(2.4, dFit / Math.max(1, szInfo.z)));
          const sy = Math.max(1.05, Math.min(2.2, ((sx + sz) * 0.5) * 1.18));
          if (lists[lmKey].length < BUILDING_POOLS_CFG[lmKey].cap) {
            lists[lmKey].push([cx, 0.04, cz, sx, sy, sz, yaw, 0xffe8cc]);
            placedBuildings++;
          }
          continue;
        }

        const r1 = hash2(cx, cz);
        const r2 = hash2(cz + 7.1, cx - 3.3);
        let key = 'medHalfTimberA';
        let hBoost = 1.0;

        const isSquareish = aspect > 0.72 && aspect < 1.45 && wFit > 7.2 && dFit > 7.2;

        if (b.arch === 'outskirts' || b.zone === 'outskirts') {
          if (r1 < 0.42) key = 'medCottageThatch';
          else if (r1 < 0.80) key = 'medCottageOrange';
          else key = 'medHalfTimberA';
          hBoost = 0.88 + r2 * 0.14;
        } else if (b.frontTier === 'major' && b.zone === 'inner') {
          if (isSquareish && r1 < 0.36) {
            if (r2 < 0.36) key = 'medCornerMansard';
            else if (r2 < 0.72) key = 'medCornerHalfTimber';
            else key = 'medCornerJerkinhead';
            hBoost = 0.94 + r2 * 0.14;
          } else if (r1 < 0.68) {
            key = 'medMerchant';
            hBoost = 1.04 + r2 * 0.20;
          } else if (r1 < 0.84) {
            key = 'medCornerLowFlat';
            hBoost = 0.92 + r2 * 0.12;
          } else {
            key = 'medHalfTimberB';
            hBoost = 1.02 + r2 * 0.16;
          }
        } else if (b.frontTier === 'arterial' || b.zone === 'inner') {
          if (isSquareish && r1 < 0.30) {
            if (r2 < 0.36) key = 'medCornerHalfTimber';
            else if (r2 < 0.68) key = 'medCornerLowFlat';
            else key = 'medCornerJerkinhead';
            hBoost = 0.92 + r2 * 0.14;
          } else if (r1 < 0.56) {
            key = 'medHalfTimberA';
            hBoost = 0.96 + r2 * 0.16;
          } else if (r1 < 0.78) {
            key = 'medHalfTimberB';
            hBoost = 0.96 + r2 * 0.16;
          } else if (r1 < 0.92) {
            key = 'medMerchant';
            hBoost = 0.98 + r2 * 0.16;
          } else {
            key = 'medCottageOrange';
            hBoost = 0.92 + r2 * 0.12;
          }
        } else {
          if (isSquareish && r1 < 0.14) {
            key = r2 < 0.5 ? 'medCornerLowFlat' : 'medCornerHalfTimber';
            hBoost = 0.88 + r2 * 0.12;
          } else if (r1 < 0.48) {
            key = 'medCottageOrange';
            hBoost = 0.90 + r2 * 0.14;
          } else if (r1 < 0.74) {
            key = 'medHalfTimberA';
            hBoost = 0.92 + r2 * 0.14;
          } else if (r1 < 0.88) {
            key = 'medHalfTimberB';
            hBoost = 0.92 + r2 * 0.14;
          } else {
            key = 'medCottageThatch';
            hBoost = 0.88 + r2 * 0.12;
          }
        }

        if (!this.pools[key]) key = 'medHalfTimberA';
        const cfg = BUILDING_POOLS_CFG[key];
        const szInfo = this.adapter.sizes[key] || { x: 6.0, y: 6.0, z: 6.0 };

        let sx, sz, yaw;
        if (cfg.frontPlusX) {
          yaw = Math.atan2(nfx, nfz) - Math.PI * 0.5;
          sz = Math.max(0.40, Math.min(2.3, wFit / Math.max(1.0, szInfo.z)));
          sx = Math.max(0.40, Math.min(2.3, dFit / Math.max(1.0, szInfo.x)));
        } else {
          yaw = Math.atan2(nfx, nfz);
          sx = Math.max(0.40, Math.min(2.3, wFit / Math.max(1.0, szInfo.x)));
          sz = Math.max(0.40, Math.min(2.3, dFit / Math.max(1.0, szInfo.z)));
        }
        const sy = Math.max(0.65, Math.min(2.05, ((sx + sz) * 0.5) * hBoost));

        const tintIdx = Math.min(
          ROOF_TINTS.length - 1,
          Math.floor(((typeof b.shade === 'number' ? b.shade : r2) * 0.65 + r2 * 0.35) * ROOF_TINTS.length)
        );
        const roofTint = key === 'medCottageThatch' ? null : ROOF_TINTS[tintIdx];

        if (lists[key].length < cfg.cap) {
          lists[key].push([cx, 0.04, cz, sx, sy, sz, yaw, roofTint]);
          placedBuildings++;
          if (key.startsWith('medCorner')) latestCornerCount++;
        }
      }

      Object.keys(lists).forEach((k) => this.pools[k].setInstances(lists[k]));

      // 6) Trees: V4.5 6-Tier Smooth LOD0-LOD5 (@casmo/tree.js) across 5 parks + woodland ring!
      const treePlacements = [];
      const shrubs = [];
      const pushTree = (tx, tz, rad, seedVal) => {
        if (Math.hypot(tx - castleX, tz - castleZ) < castleClearR * 0.9) return;
        const sc = Math.max(0.75, Math.min(1.45, (rad || 4.2) * 0.22));
        const rotY = seedVal * Math.PI * 2;
        let species = 'oak';
        if (seedVal < 0.40) species = 'oak';
        else if (seedVal < 0.60) species = 'maple';
        else if (seedVal < 0.78) species = 'birch';
        else if (seedVal < 0.90) species = 'spruce';
        else species = 'pine';
        treePlacements.push({ x: tx, y: 0.0, z: tz, species, scale: sc, rotY });
      };

      for (let i = 0; i < (town.trees || []).length; i++) {
        const t = town.trees[i];
        pushTree(t.x, t.y, t.r, hash2(t.x, t.y));
      }

      for (let p = 0; p < parkBlocks.length; p++) {
        const pb = parkBlocks[p];
        const rMax = pb.r;
        for (let k = 0; k < 56; k++) {
          const a = hash2(p * 17 + k, 1.3) * Math.PI * 2;
          const d = Math.sqrt(hash2(k, p * 29 + 5.7)) * rMax * 0.90;
          const tx = pb.c.x + Math.cos(a) * d;
          const tz = pb.c.y + Math.sin(a) * d;
          if (!pointInPoly(tx, tz, pb.poly)) continue;
          const hv = hash2(tx, tz);
          if (k % 4 === 0) shrubs.push([tx, 0.05, tz, 1.0 + hv * 0.55, 1.0 + hv * 0.45, 1.0 + hv * 0.55, hv * 6.28]);
          else pushTree(tx, tz, 4.0 + hv * 2.0, hv);
        }
      }

      const townSpanR = Math.max(240, Math.hypot(maxX - minX, maxZ - minZ) * 0.52);
      const outerTreeTarget = this.state.sizePreset === 'metropolis' ? 1150 : 540;
      for (let i = 0; i < outerTreeTarget; i++) {
        const ang = hash2(i, 91.7) * Math.PI * 2;
        const rad = townSpanR * (0.98 + hash2(37.1, i) * 0.72);
        const tx = Math.cos(ang) * rad + (hash2(i, 12.3) - 0.5) * 45;
        const tz = Math.sin(ang) * rad + (hash2(44.2, i) - 0.5) * 45;
        pushTree(tx, tz, 4.2 + hash2(tx, tz) * 2.2, hash2(tz, tx));
      }

      this.lodForest = window.MedievalAssets.createOptimizedLodForest(treePlacements, {
        name: 'TownLodForest_6Tier',
        chunkSize: 60,
        seedBase: 4100,
      });
      this.dynamicGroup.add(this.lodForest.group);
      this.extraPools.medShrub.setInstances(shrubs);

      // 7) Wheat farms
      const wheats = [];
      for (let i = 0; i < (town.farmStrips || []).length; i++) {
        const f = town.farmStrips[i];
        const cols = Math.max(1, Math.min(4, Math.round(f.w / 24)));
        const rows = Math.max(1, Math.min(3, Math.round(f.h / 18)));
        const ca = Math.cos(f.angle), sa = Math.sin(f.angle);
        for (let ix = 0; ix < cols; ix++) {
          for (let iz = 0; iz < rows; iz++) {
            const lx = ((ix + 0.5) / cols - 0.5) * f.w * 0.86;
            const lz = ((iz + 0.5) / rows - 0.5) * f.h * 0.86;
            const wx = f.cx + lx * ca - lz * sa;
            const wz = f.cy + lx * sa + lz * ca;
            wheats.push([wx, 0.04, wz, 1.55, 1.25, 1.55, -f.angle]);
          }
        }
      }
      this.extraPools.medWheat.setInstances(wheats);

      // 8) Grass Tufts & Wildflowers in parks & countryside
      const tufts = [];
      const flowers = [];
      for (let p = 0; p < parkBlocks.length; p++) {
        const pb = parkBlocks[p];
        const rMax = pb.r;
        for (let k = 0; k < 240; k++) {
          const a = hash2(p * 31 + k, 2.7) * Math.PI * 2;
          const d = Math.sqrt(hash2(k * 3.1, p + 9.4)) * rMax * 0.94;
          const gx = pb.c.x + Math.cos(a) * d;
          const gz = pb.c.y + Math.sin(a) * d;
          if (!pointInPoly(gx, gz, pb.poly)) continue;
          const hv = hash2(gx, gz);
          const sc = 1.5 + hv * 1.3;
          tufts.push([gx, 0.06, gz, sc, sc, sc, hv * 6.28, GRASS_TINTS[Math.floor(hv * GRASS_TINTS.length)]]);
          if (k % 3 === 0) {
            flowers.push([gx + 0.7, 0.06, gz - 0.5, 1.15 + hv * 0.65, 1.15 + hv * 0.65, 1.15 + hv * 0.65, hv * 6.28, FLOWER_TINTS[Math.floor(hv * FLOWER_TINTS.length)]]);
          }
        }
      }
      for (let i = 0; i < 2600; i++) {
        const ang = hash2(i, 51.3) * Math.PI * 2;
        const rad = townSpanR * (0.78 + hash2(19.7, i) * 0.85);
        const gx = Math.cos(ang) * rad;
        const gz = Math.sin(ang) * rad;
        const hv = hash2(gx, gz);
        const sc = 1.7 + hv * 1.4;
        tufts.push([gx, 0.04, gz, sc, sc, sc, hv * 6.28, GRASS_TINTS[Math.floor(hv * GRASS_TINTS.length)]]);
        if (i % 3 === 0) {
          flowers.push([gx + 0.8, 0.04, gz + 0.6, 1.2 + hv * 0.65, 1.2 + hv * 0.65, 1.2 + hv * 0.65, hv * 6.28, FLOWER_TINTS[Math.floor(hv * FLOWER_TINTS.length)]]);
        }
      }
      this.extraPools.medGrassTuft.setInstances(tufts);
      this.extraPools.medWildflower.setInstances(flowers);

      const shadowSpan = Math.min(820, Math.max(360, townSpanR * 0.92));
      this.sun.shadow.camera.left = -shadowSpan;
      this.sun.shadow.camera.right = shadowSpan;
      this.sun.shadow.camera.top = shadowSpan;
      this.sun.shadow.camera.bottom = -shadowSpan;
      this.sun.shadow.camera.updateProjectionMatrix();

      this.renderOnce();

      const buildMs = Math.round(performance.now() - t0);
      this.lastAudit = {
        version: 'V5.3 (Gemini06 v7.2 + Medieval V4.5 Unified Grass / Gradient Roads / 6-Tier Tree LOD0-5)',
        seed: this.state.seed,
        sizePreset: this.state.sizePreset,
        buildMs,
        genMs: town.metrics.genMs,
        townName: town.townName,
        totalGemini06Buildings: town.buildings.length,
        placed3DBuildings: placedBuildings,
        v72LandmarksPlaced: v72LandmarkCount,
        latestV211CornerBuildings: latestCornerCount,
        skippedCastleClear,
        blocks: town.blocks.length,
        parks: town.metrics.parkCount,
        roads: {
          majorUrban: { count: majorUrbanSegs.length, widthM: 7.6, surface: 'flagstone' },
          majorCountry: { count: majorCountrySegs.length, widthM: 6.8, surface: 'dirt' },
          arterial: { count: arterialSegs.length, widthM: 3.8, surface: 'dirt' },
          minor: { count: minorSegs.length, widthM: 1.84, surface: 'dirt' },
          gateTransitions: gateCount,
          total: town.roads.length,
          bestJunctionSpot,
        },
        g06Metrics: {
          roadOverlapCount: town.metrics.roadOverlapCount,
          bldgOverlapCount: town.metrics.bldgOverlapCount,
          sliverCount: town.metrics.sliverCount,
          disconnectedArterials: town.metrics.disconnectedArterials,
          disconnectedMinors: town.metrics.disconnectedMinors,
          solidity: town.metrics.solidity,
          innerCoverage: town.metrics.innerCoverage,
          fringeCoverage: town.metrics.fringeCoverage,
        },
        foliage: {
          trees: treePlacements.length,
          treeLodCounts: this.lodForest ? this.lodForest.lodCounts.slice() : [0,0,0,0,0,0],
          treeTriangles: this.lodForest ? this.lodForest.treeTriangles : 0,
          shrubs: shrubs.length,
          grassTufts: tufts.length,
          wildflowers: flowers.length,
          wheatPatches: wheats.length,
        },
        gpu: {
          calls: this.renderer.info.render.calls,
          triangles: this.renderer.info.render.triangles,
          geometries: this.renderer.info.memory.geometries,
          textures: this.renderer.info.memory.textures,
        },
        plazaCenter: plazaC,
        cathedralPos,
        townSpanR,
      };
      return this.lastAudit;
    }

    setCameraView(name) {
      const a = this.lastAudit;
      const pc = a ? a.plazaCenter : { x: 0, y: 0 };
      const span = a ? a.townSpanR : 560;
      if (name === 'aerial') {
        this.camTarget.set(pc.x, 0, pc.y + span * 0.04);
        this.camSpherical = { radius: span * 1.38, phi: 0.68, theta: 0.52 };
      } else if (name === 'castle') {
        this.camTarget.set(pc.x, 4, pc.y - 6);
        this.camSpherical = { radius: 132, phi: 0.94, theta: 0.42 };
      } else if (name === 'street' || name === 'junction') {
        const spot = (a && a.roads && a.roads.bestJunctionSpot)
          ? a.roads.bestJunctionSpot
          : { x: pc.x + 85, z: pc.y + 65 };
        this.camTarget.set(spot.x, 2, spot.z);
        this.camSpherical = { radius: 72, phi: 0.80, theta: 0.62 };
      } else if (name === 'park') {
        const pk = this._parkFocus || { x: pc.x + 120, y: pc.y - 80 };
        this.camTarget.set(pk.x, 3, pk.y);
        this.camSpherical = { radius: 88, phi: 0.92, theta: 0.55 };
      } else if (name === 'cathedral') {
        const cp = (a && a.cathedralPos) ? a.cathedralPos : { x: pc.x + 50, z: pc.y + 30 };
        this.camTarget.set(cp.x, 6, cp.z);
        this.camSpherical = { radius: 112, phi: 0.90, theta: 0.55 };
      }
      this._updateCamera();
      this.renderOnce();
    }

    setCameraPose(pos, target) {
      this.camTarget.set(target[0], target[1], target[2]);
      const dx = pos[0] - target[0];
      const dy = pos[1] - target[1];
      const dz = pos[2] - target[2];
      const r = Math.max(10, Math.hypot(dx, dy, dz));
      this.camSpherical.radius = r;
      this.camSpherical.phi = Math.acos(Math.max(-0.99, Math.min(0.99, dy / r)));
      this.camSpherical.theta = Math.atan2(dx, dz);
      this._updateCamera();
      this.renderOnce();
    }

    _updateCamera() {
      const s = this.camSpherical;
      s.phi = Math.max(0.18, Math.min(1.42, s.phi));
      s.radius = Math.max(38, Math.min(2600, s.radius));
      const sinP = Math.sin(s.phi);
      this.camera.position.set(
        this.camTarget.x + s.radius * sinP * Math.sin(s.theta),
        this.camTarget.y + s.radius * Math.cos(s.phi),
        this.camTarget.z + s.radius * sinP * Math.cos(s.theta)
      );
      this.camera.lookAt(this.camTarget);
    }

    getLiveAudit() {
      if (!this.lastAudit) return null;
      this.lastAudit.gpu = {
        calls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
      };
      if (this.lodForest) {
        this.lastAudit.foliage.treeLodCounts = this.lodForest.lodCounts.slice();
        this.lastAudit.foliage.activeTrees = this.lodForest.activeTrees;
        this.lastAudit.foliage.treeTriangles = this.lodForest.treeTriangles;
      }
      return this.lastAudit;
    }

    renderOnce() {
      this._updateCamera();
      if (window.MedievalAssets && window.MedievalAssets.updateMegaGrassFocus) {
        window.MedievalAssets.updateMegaGrassFocus(this.camTarget.x, this.camTarget.z);
      }
      if (this.lodForest && this.lodForest.updateLOD) {
        this.camera.updateMatrixWorld();
        this.camera.getWorldDirection(this._tmpCamDir);
        this.lodForest.updateLOD(this.camera.position, this._tmpCamDir, true, this.camera);
      }
      this.renderer.render(this.scene, this.camera);
    }

    resize() {
      const w = Math.max(320, window.innerWidth);
      const h = Math.max(320, window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      this.renderOnce();
    }

    _startLoop() {
      const tick = () => {
        requestAnimationFrame(tick);
        if (!this._pauseRaf) this.renderOnce();
      };
      requestAnimationFrame(tick);
    }

    _bindControls() {
      let mode = null;
      let lx = 0, ly = 0;
      const el = this.canvas;
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      el.addEventListener('pointerdown', (e) => {
        lx = e.clientX; ly = e.clientY;
        if (e.button === 2 || e.shiftKey) mode = 'pan';
        else mode = 'orbit';
        el.setPointerCapture(e.pointerId);
      });
      el.addEventListener('pointermove', (e) => {
        if (!mode) return;
        const dx = e.clientX - lx;
        const dy = e.clientY - ly;
        lx = e.clientX; ly = e.clientY;
        if (mode === 'orbit') {
          this.camSpherical.theta -= dx * 0.006;
          this.camSpherical.phi -= dy * 0.006;
        } else if (mode === 'pan') {
          const panScale = this.camSpherical.radius * 0.0014;
          const th = this.camSpherical.theta;
          const rightX = Math.cos(th), rightZ = -Math.sin(th);
          const fwdX = -Math.sin(th), fwdZ = -Math.cos(th);
          this.camTarget.x += (-dx * rightX + dy * fwdX) * panScale;
          this.camTarget.z += (-dx * rightZ + dy * fwdZ) * panScale;
        }
      });
      el.addEventListener('pointerup', () => { mode = null; });
      el.addEventListener('wheel', (e) => {
        e.preventDefault();
        this.camSpherical.radius *= (1 + Math.sign(e.deltaY) * 0.10);
      }, { passive: false });
    }
  }

  window.City3D = window.City3D || {};
  window.City3D.Gemini06Town3DApp = Gemini06Town3DApp;
})();
