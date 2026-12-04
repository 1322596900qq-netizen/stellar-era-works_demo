/* 几何工具：顶点色盒子 / 合并 / 球体顶点色
 * 不依赖 BufferGeometryUtils，手写合并，避免额外 vendor 文件。
 */
window.Geom = (function () {
  'use strict';

  // 每个面的固定明暗（+X, -X, +Y, -Y, +Z, -Z），烘焙一点假 AO，让方块体素更好读
  var FACE_SHADE = [0.965, 0.925, 1.0, 0.735, 0.985, 0.945];

  function painted(geo, color, shade) {
    var c = new THREE.Color(color);
    var n = geo.attributes.position.count;
    var arr = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      arr[i * 3] = c.r * shade;
      arr[i * 3 + 1] = c.g * shade;
      arr[i * 3 + 2] = c.b * shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  }

  /** 顶点色立方体。w/h/d 与 x/y/z 同单位（米）。 */
  function box(w, h, d, x, y, z, color, opt) {
    var geo = new THREE.BoxGeometry(w, h, d);
    geo.translate(x || 0, y || 0, z || 0);
    var c = new THREE.Color(color);
    var mul = (opt && opt.shade) || 1;
    var arr = new Float32Array(24 * 3);
    for (var f = 0; f < 6; f++) {
      var k = FACE_SHADE[f] * mul;
      for (var v = 0; v < 4; v++) {
        var i = (f * 4 + v) * 3;
        arr[i] = c.r * k;
        arr[i + 1] = c.g * k;
        arr[i + 2] = c.b * k;
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  }

  /** 顶点色球体，按法线 y 做一点渐变，圆球不至于死板。 */
  function sphere(r, seg, ring, x, y, z, color, opt) {
    var geo = new THREE.SphereGeometry(r, seg, ring);
    geo.translate(x || 0, y || 0, z || 0);
    var c = new THREE.Color(color);
    var pos = geo.attributes.position;
    var nor = geo.attributes.normal;
    var arr = new Float32Array(pos.count * 3);
    var base = (opt && opt.shade) || 1;
    for (var i = 0; i < pos.count; i++) {
      var k = base * (0.80 + 0.20 * (nor.getY(i) * 0.5 + 0.5));
      arr[i * 3] = c.r * k;
      arr[i * 3 + 1] = c.g * k;
      arr[i * 3 + 2] = c.b * k;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  }

  function capsule(r, len, capSeg, radialSeg, x, y, z, color) {
    var geo = new THREE.CapsuleGeometry(r, len, capSeg, radialSeg);
    geo.translate(x || 0, y || 0, z || 0);
    return painted(geo, color, 0.96);
  }

  function merge(list) {
    var vCount = 0, iCount = 0, i, g;
    for (i = 0; i < list.length; i++) {
      g = list[i];
      vCount += g.attributes.position.count;
      iCount += g.index ? g.index.count : 0;
    }
    var pos = new Float32Array(vCount * 3);
    var nor = new Float32Array(vCount * 3);
    var uv = new Float32Array(vCount * 2);
    var col = new Float32Array(vCount * 3);
    var idx = new Uint32Array(iCount);
    var vo = 0, io = 0;

    for (i = 0; i < list.length; i++) {
      g = list[i];
      pos.set(g.attributes.position.array, vo * 3);
      nor.set(g.attributes.normal.array, vo * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, vo * 2);
      if (g.attributes.color) col.set(g.attributes.color.array, vo * 3);
      var gi = g.index.array;
      for (var k = 0; k < gi.length; k++) idx[io + k] = gi[k] + vo;
      vo += g.attributes.position.count;
      io += gi.length;
      g.dispose();
    }

    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    out.computeBoundingBox();
    return out;
  }

  return { box: box, sphere: sphere, capsule: capsule, merge: merge, painted: painted };
})();
