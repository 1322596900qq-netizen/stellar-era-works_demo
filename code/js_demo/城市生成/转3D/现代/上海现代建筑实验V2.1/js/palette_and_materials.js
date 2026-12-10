/**
 * @file js/palette_and_materials.js
 * @description 概念图微缩城市沙盘统一材质与色彩校准库
 *   - 严格对齐《星纪工厂》建设v7.1 sRGBEncoding + 哑光黏土/建筑模型质感规范
 *   - 程序化中性底微纹 CanvasTexture，杜绝零外链贴图与“塑料光滑感”
 */
(function () {
  window.Diorama3D = window.Diorama3D || {};

  function srgb(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  function makeCanvasTex(w, h, drawFn, repeatX = 1, repeatY = 1) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    drawFn(ctx, w, h);
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 4;
    return tex;
  }

  /**
   * 合并多部件几何体（兼容精简 three.min.js，支持每部件独立 sRGB 顶点色）
   */
  function mergeColoredParts(parts) {
    let totalVerts = 0;
    const expanded = [];
    for (const part of parts) {
      let g = part.geo;
      if (g.index) g = g.toNonIndexed();
      if (!g.attributes.normal) g.computeVertexNormals();
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      const col = part.color instanceof THREE.Color ? part.color : srgb(part.color);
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
        normArr[k] = e.norm.getX(i);
        normArr[k + 1] = e.norm.getY(i);
        normArr[k + 2] = e.norm.getZ(i);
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

  function createMaterials() {
    // 1. 复古底图桌面纹理（柔和米黄纸感 + 淡雅等高/水系参考线）
    const tableTex = makeCanvasTex(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#e2dac9';
      ctx.fillRect(0, 0, w, h);
      // 细微纸张颗粒
      for (let i = 0; i < 3200; i++) {
        const x = (i * 97) % w;
        const y = (i * 53) % h;
        ctx.fillStyle = i % 2 ? 'rgba(130,118,98,0.045)' : 'rgba(255,252,245,0.06)';
        ctx.fillRect(x, y, 2, 2);
      }
      // 淡淡的复古地图网格与水系柔晕
      ctx.strokeStyle = 'rgba(155,142,118,0.16)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 64) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let y = 0; y < h; y += 64) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(118,145,125,0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 140); ctx.bezierCurveTo(160, 110, 320, 220, 512, 180);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(80, 0); ctx.bezierCurveTo(120, 180, 260, 340, 210, 512);
      ctx.stroke();
    }, 3, 3);

    // 2. 哑光黏土微纹（中性白底，供建筑/混凝土地面叠加）
    const clayTex = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#f8f7f4';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1600; i++) {
        const x = (i * 47) % w;
        const y = (i * 83) % h;
        ctx.fillStyle = i % 2 ? 'rgba(110,102,90,0.05)' : 'rgba(255,255,255,0.08)';
        ctx.fillRect(x, y, 4, 4);
      }
    }, 2, 2);

    // 3. 摩天楼幕墙竖横微纹
    const glassTex = makeCanvasTex(128, 256, (ctx, w, h) => {
      ctx.fillStyle = '#eef4f8';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(70,98,122,0.16)';
      for (let y = 0; y < h; y += 12) {
        ctx.fillRect(0, y, w, 3);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      for (let x = 0; x < w; x += 16) {
        ctx.fillRect(x, 0, 2, h);
      }
    }, 1, 2);

    // 4. 沙盘岸壁剖切纹理（棕色土层 + 规则暗色齿状阴影槽，还原图2近景岸壁特征）
    const rimTex = makeCanvasTex(256, 64, (ctx, w, h) => {
      ctx.fillStyle = '#8b7454';
      ctx.fillRect(0, 0, w, h);
      // 顶部草/石沿阴影
      ctx.fillStyle = '#5e4c36';
      ctx.fillRect(0, 0, w, 8);
      // 底部深褐底座层
      ctx.fillStyle = '#54432e';
      ctx.fillRect(0, h - 14, w, 14);
      // 规律三角/斜向排水槽纹（对应图2岸壁细节）
      ctx.fillStyle = '#473826';
      for (let x = 8; x < w; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 18);
        ctx.lineTo(x + 9, 18);
        ctx.lineTo(x + 4, 34);
        ctx.closePath();
        ctx.fill();
      }
    }, 14, 1);

    // 5. 水面柔和波纹反光贴图
    const waterTex = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 240; i++) {
        const x = (i * 71) % w;
        const y = (i * 43) % h;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(210,238,255,0.16)' : 'rgba(20,55,78,0.10)';
        ctx.fillRect(x, y, 22 + (i % 18), 2);
      }
    }, 6, 6);

    return {
      tabletop: new THREE.MeshStandardMaterial({
        color: srgb(0xe3dccb),
        map: tableTex,
        roughness: 0.94,
        metalness: 0.0,
      }),
      landBase: new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: clayTex,
        roughness: 0.92,
        metalness: 0.0,
      }),
      landRim: new THREE.MeshStandardMaterial({
        color: srgb(0x9a8260),
        map: rimTex,
        roughness: 0.92,
        metalness: 0.02,
      }),
      water: new THREE.MeshStandardMaterial({
        color: srgb(0x366c8a),
        map: waterTex,
        roughness: 0.22,
        metalness: 0.18,
        transparent: true,
        opacity: 0.90,
      }),
      seabed: new THREE.MeshStandardMaterial({
        color: srgb(0x1f445c),
        roughness: 0.95,
        metalness: 0.0,
      }),
      pondWater: new THREE.MeshStandardMaterial({
        color: srgb(0x287c7d),
        roughness: 0.18,
        metalness: 0.12,
      }),
      cityClay: new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: clayTex,
        roughness: 0.88,
        metalness: 0.02,
      }),
      landmarkGlass: new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: glassTex,
        roughness: 0.34,
        metalness: 0.28,
      }),
      landmarkMatte: new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: clayTex,
        roughness: 0.80,
        metalness: 0.06,
      }),
      foliage: new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.90,
        metalness: 0.0,
      }),
      roadDeck: new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.86,
        metalness: 0.04,
      }),
      craneRed: new THREE.MeshStandardMaterial({
        color: srgb(0xd83b28),
        roughness: 0.52,
        metalness: 0.24,
      }),
      craneWhite: new THREE.MeshStandardMaterial({
        color: srgb(0xf2efe8),
        roughness: 0.65,
        metalness: 0.08,
      }),
      bridgeWhite: new THREE.MeshStandardMaterial({
        color: srgb(0xebe7df),
        roughness: 0.76,
        metalness: 0.06,
      }),
      cableWhite: new THREE.MeshBasicMaterial({
        color: srgb(0xf4f2ec),
        transparent: true,
        opacity: 0.82,
      }),
      containerMat: new THREE.MeshStandardMaterial({
        roughness: 0.74,
        metalness: 0.10,
      }),
      portConcrete: new THREE.MeshStandardMaterial({
        color: srgb(0xc8c5bc),
        map: clayTex,
        roughness: 0.90,
        metalness: 0.02,
      }),
      runwayMat: new THREE.MeshStandardMaterial({
        color: srgb(0x888d91),
        roughness: 0.88,
        metalness: 0.02,
      }),
    };
  }

  window.Diorama3D.srgb = srgb;
  window.Diorama3D.mergeColoredParts = mergeColoredParts;
  window.Diorama3D.createMaterials = createMaterials;
})();
