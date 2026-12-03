/* 圆球 Q 版小人（对照组）
 * 保留原项目里"圆头圆身"的造型语言，用来和方块人做同屏性能对比。
 * 同样的部位接口，同样的 InstancedMesh 渲染路径，只比几何复杂度。
 */
window.Sphereman = (function () {
  'use strict';

  var cache = {};

  function build(v) {
    if (cache[v.id]) return cache[v.id];

    var parts = [];
    var dress = !!v.dress;
    var shirt2 = v.sleeve || v.shirt;

    /* 腿：胶囊，枢轴在胯 */
    ['L', 'R'].forEach(function (side) {
      var sx = side === 'L' ? -1 : 1;
      parts.push({
        key: 'leg' + side,
        swing: 'leg' + side,
        pivot: [sx * 0.125, 0.47, 0],
        geometry: Geom.merge([
          Geom.capsule(0.092, 0.28, 5, 12, 0, -0.235, 0, dress ? v.skirt || v.pants : v.pants),
          Geom.sphere(0.098, 12, 8, 0, -0.44, 0.02, v.shoes)
        ])
      });
    });

    /* 手臂：胶囊，枢轴在肩 */
    ['L', 'R'].forEach(function (side) {
      var sx = side === 'L' ? -1 : 1;
      parts.push({
        key: 'arm' + side,
        swing: 'arm' + side,
        pivot: [sx * 0.30, 1.02, 0],
        geometry: Geom.merge([
          Geom.capsule(0.078, 0.26, 5, 12, 0, -0.205, 0, shirt2),
          Geom.sphere(0.082, 10, 8, 0, -0.40, 0, v.skin)
        ])
      });
    });

    /* 躯干：椭球 + 腰带 */
    var torsoGeos = [
      Geom.sphere(0.30, 22, 16, 0, 0.43, 0, v.shirt, { shade: 1.0 })
    ];
    // 压扁成椭圆躯干
    scaleGeo(torsoGeos[0], 1.0, 1.06, 0.86, 0, 0.44, 0);
    torsoGeos.push(Geom.sphere(0.305, 20, 6, 0, 0.34, 0, v.belt || v.pants, { shade: 0.95 }));
    scaleGeo(torsoGeos[1], 1.0, 0.22, 0.88, 0, 0.34, 0);
    if (v.apron) {
      torsoGeos.push(Geom.box(0.30, 0.40, 0.06, 0, 0.44, 0.26, v.apron));
    }
    parts.push({ key: 'torso', swing: 'torso', pivot: [0, 0.44, 0], geometry: Geom.merge(torsoGeos) });

    /* 头：球 + 头发盖 + 眼睛 */
    var headGeos = [Geom.sphere(0.34, 24, 16, 0, 0.32, 0, v.skin, { shade: 1.0 })];
    if (v.hair) {
      headGeos.push(hairCap(0.352, v.hair));
      headGeos.push(Geom.sphere(0.20, 14, 10, 0, 0.24, -0.24, v.hair, { shade: 0.95 }));
    }
    [-1, 1].forEach(function (sx) {
      headGeos.push(Geom.sphere(0.055, 10, 8, sx * 0.115, 0.37, 0.305, '#f6f3ea', { shade: 1.0 }));
      headGeos.push(Geom.sphere(0.032, 8, 6, sx * 0.115, 0.368, 0.345, '#2b2932'));
    });
    parts.push({ key: 'head', swing: 'head', pivot: [0, 1.12, 0], geometry: Geom.merge(headGeos) });

    var tris = 0;
    parts.forEach(function (p) { tris += p.geometry.index.count / 3; });

    var result = { parts: parts, tris: tris, height: 1.78 * (v.scale || 1), variant: v };
    cache[v.id] = result;
    return result;
  }

  function scaleGeo(geo, sx, sy, sz, px, py, pz) {
    geo.translate(-px, -py, -pz);
    geo.scale(sx, sy, sz);
    geo.translate(px, py, pz);
    geo.computeVertexNormals();
  }

  function hairCap(r, color) {
    var geo = new THREE.SphereGeometry(r, 22, 8, 0, Math.PI * 2, 0, Math.PI * 0.44);
    geo.translate(0, 0.32, 0);
    var c = new THREE.Color(color);
    var nor = geo.attributes.normal;
    var n = geo.attributes.position.count;
    var arr = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      var k = 0.82 + 0.18 * (nor.getY(i) * 0.5 + 0.5);
      arr[i * 3] = c.r * k;
      arr[i * 3 + 1] = c.g * k;
      arr[i * 3 + 2] = c.b * k;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  }

  return { build: build };
})();
