/* 人群渲染：InstancedMesh 分批（按角色方案分组）
 * 每个部位一个 InstancedMesh，一个角色 6 个部位 = 6 次 draw call/方案；
 * 10000 人同屏也只有 36 次 draw call。
 */
window.Crowd = (function () {
  'use strict';

  var PLAZA_R = 24.5;

  var _mBase = new THREE.Matrix4();
  var _mPart = new THREE.Matrix4();
  var _mLocal = new THREE.Matrix4();
  var _mRot = new THREE.Matrix4();
  var _pos = new THREE.Vector3();
  var _scl = new THREE.Vector3();
  var _quat = new THREE.Quaternion();
  var _axisY = new THREE.Vector3(0, 1, 0);

  function modelOf(name) {
    return name === 'sphere' ? Sphereman : Blockman;
  }

  function Crowd(stage) {
    this.stage = stage;
    this.scene = stage.scene;
    this.model = 'block';
    this.pose = 'wander';
    this.count = 0;
    this.tris = 0;
    this.trisTotal = 0;
    this.time = 0;
    this.spin = false;
    this.solo = -1;
    this.separation = true;
    this.showShadow = true;
    this.people = [];
    this.groups = [];
    this.meshes = [];
    this.blobs = null;
    this.material = null;
    this.grid = new Map();
    this._buildMaterial();
  }

  Crowd.prototype._buildMaterial = function () {
    if (this.material) this.material.dispose();
    this.material = new THREE.MeshLambertMaterial({
      vertexColors: true,
      map: Pixel.noise(),
      flatShading: this.model === 'block'
    });
  };

  Crowd.prototype.disposeMeshes = function () {
    var self = this;
    this.meshes.forEach(function (m) {
      self.scene.remove(m);
      m.dispose();
    });
    this.meshes.length = 0;
    this.groups.length = 0;
    this.people.length = 0;
    if (this.blobs) {
      this.scene.remove(this.blobs);
      this.blobs.dispose();
      this.blobs = null;
    }
  };

  /** model: 'block' | 'sphere'；pose: 'wander' | 'lineup' */
  Crowd.prototype.configure = function (opt) {
    var model = opt.model || this.model;
    var count = Math.max(1, opt.count | 0);
    var pose = opt.pose || this.pose;
    var modelChanged = model !== this.model;

    this.disposeMeshes();
    this.model = model;
    this.pose = pose;
    this.compact = !!opt.compact;
    if (modelChanged || !this.material) this._buildMaterial();

    var variants = Blockman.VARIANTS;
    var builder = modelOf(model);
    var groups = [];
    var total = 0;

    // 按权重分配每个方案的实例数；展示台则每个方案固定 1 个
    var weightSum = 0;
    variants.forEach(function (v) { weightSum += v.weight || 1; });
    if (pose === 'lineup') count = variants.length;

    variants.forEach(function (v, vi) {
      var n;
      if (pose === 'lineup') {
        n = 1;
      } else {
        n = Math.floor(count * (v.weight || 1) / weightSum);
        if (vi === variants.length - 1) n = count - total;
      }
      total += n;
      groups.push({
        variant: v,
        index: vi,
        count: n,
        cursor: 0,
        meshes: []
      });
    });

    var shop = this;
    groups.forEach(function (g) {
      if (g.count <= 0) return;
      var built = builder.build(g.variant);
      g.tris = built.tris;
      built.parts.forEach(function (part) {
        var mesh = new THREE.InstancedMesh(part.geometry, shop.material, g.count);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.matrixAutoUpdate = false;
        shop.scene.add(mesh);
        shop.meshes.push(mesh);
        var coef = part.swing === 'armL' ? 0.82 : part.swing === 'armR' ? -0.82
          : part.swing === 'legL' ? -0.72 : part.swing === 'legR' ? 0.72 : 0;
        g.meshes.push({
          mesh: mesh, pivot: part.pivot, swing: part.swing,
          arr: mesh.instanceMatrix.array,
          coef: coef, head: part.swing === 'head'
        });
      });
    });

    this.groups = groups;

    // 人多时把人摊开一点，别糊成一坨
    this.radius = Math.min(34, PLAZA_R * Math.sqrt(Math.max(1, count / 1500)));

    // 实例个体数据
    var people = [];
    groups.forEach(function (g) {
      if (g.count <= 0) return;
      for (var i = 0; i < g.count; i++) {
        people.push({
          group: g,
          slot: g.cursor++,
          x: 0, z: 0, y: 0,
          yaw: 0, baseYaw: 0,
          phase: Math.random() * Math.PI * 2,
          speed: 0,
          scale: 1,
          seed: Math.random() * 100
        });
      }
    });

    // 打散（按方案权重来的顺序会让同一方案挤在一起）；展示台按固定顺序站
    if (pose !== 'lineup') {
      for (var i = people.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = people[i]; people[i] = people[j]; people[j] = tmp;
      }
    }

    var n = people.length;
    var self = this;
    for (var k = 0; k < n; k++) {
      var p = people[k];
      var base = (p.group.variant.scale || 1);

      if (pose === 'lineup') {
        p.scale = base;
        if (this.compact) {
          // 手机竖屏：斜向列队，每个人错开一格，谁都不挡谁
          p.x = (k - (n - 1) / 2) * 0.58;
          p.z = (k - (n - 1) / 2) * -0.94;
          p.baseYaw = 0.10;
        } else {
          var spread = 1.52;
          var off = k - (n - 1) / 2;
          p.x = off * spread;
          p.z = 0;
          p.baseYaw = -off * 0.05;
        }
        p.yaw = p.baseYaw;
        p.phase = k * 1.1;
        p.speed = 1.0;
      } else {
        p.scale = base * (0.94 + Math.random() * 0.12);
        var ang = Math.random() * Math.PI * 2;
        var rad = 3 + Math.sqrt(Math.random()) * (self.radius - 4);
        p.x = Math.cos(ang) * rad;
        p.z = Math.sin(ang) * rad;
        p.yaw = Math.random() * Math.PI * 2;
        p.baseYaw = p.yaw;
        p.speed = 0.55 + Math.random() * 0.75;
      }
    }

    this.people = people;
    this.count = n;
    this.tris = this.groups.length ? builder.build(this.groups[0].variant).tris : 0;
    this.trisTotal = this.tris * n;

    // 假阴影
    var shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    var shadowMat = new THREE.MeshBasicMaterial({
      map: Pixel.blob(),
      transparent: true,
      depthWrite: false,
      opacity: 0.85
    });
    var blobs = new THREE.InstancedMesh(shadowGeo, shadowMat, n);
    blobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    blobs.frustumCulled = false;
    blobs.renderOrder = 1;
    blobs.visible = this.showShadow;
    this.scene.add(blobs);
    this.blobs = blobs;
    this.meshes.push(blobs);

    this.needFull = true;
    this.update(0, true);
    this.needFull = false;
  };

  /** 简易网格分离，只在人少时开启，避免推挤感过强还费 CPU */
  Crowd.prototype._separate = function (dt) {
    if (!this.separation || this.pose !== 'wander' || this.count > 2600) return;
    var cell = 1.35;
    var grid = this.grid;
    grid.clear();
    var people = this.people;
    for (var i = 0; i < people.length; i++) {
      var p = people[i];
      var key = (Math.floor(p.x / cell) + 512) * 4096 + (Math.floor(p.z / cell) + 512);
      var bucket = grid.get(key);
      if (!bucket) { bucket = []; grid.set(key, bucket); }
      bucket.push(i);
    }
    var minD = 0.62 * dt * 8;
    for (var j = 0; j < people.length; j++) {
      var a = people[j];
      var cx = Math.floor(a.x / cell), cz = Math.floor(a.z / cell);
      for (var ox = -1; ox <= 1; ox++) {
        for (var oz = -1; oz <= 1; oz++) {
          var b2 = grid.get((cx + ox + 512) * 4096 + (cz + oz + 512));
          if (!b2) continue;
          for (var q = 0; q < b2.length; q++) {
            var k2 = b2[q];
            if (k2 <= j) continue;
            var b = people[k2];
            var dx = b.x - a.x, dz = b.z - a.z;
            var d2 = dx * dx + dz * dz;
            if (d2 > minD * minD || d2 < 1e-6) continue;
            var d = Math.sqrt(d2);
            var push = (minD - d) * 0.5;
            var nx = dx / d, nz = dz / d;
            a.x -= nx * push; a.z -= nz * push;
            b.x += nx * push; b.z += nz * push;
          }
        }
      }
    }
  };

  Crowd.prototype.update = function (dt, animate) {
    if (!this.people.length) return;
    var moving = this.pose === 'wander';
    var time = this.time += dt;
    var people = this.people;

    if (moving) {
      for (var i = 0; i < people.length; i++) {
        var p = people[i];
        // 缓慢偏航，走出自然的弧线
        p.yaw += Math.sin(time * 0.35 + p.seed) * 0.22 * dt;
        var vx = Math.sin(p.yaw) * p.speed * dt;
        var vz = Math.cos(p.yaw) * p.speed * dt;
        p.x += vx;
        p.z += vz;
        // 边界：贴近广场边缘时向圆心转向
        var r = Math.sqrt(p.x * p.x + p.z * p.z);
        if (r > this.radius) {
          var wantX = -p.x / r, wantZ = -p.z / r;
          var wantYaw = Math.atan2(wantX, wantZ);
          var d = ((wantYaw - p.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          p.yaw += d * Math.min(1, dt * 4.5);
          p.x *= 0.995; p.z *= 0.995;
        }
        if (animate) p.phase += dt * p.speed * 3.4;
      }
      this._separate(dt);
    } else {
      var spinAdd = this.spin ? time * 0.34 : 0;
      var soloSpin = this.spin ? (time - (this.spinStart || 0)) * 0.34 : 0;
      for (var m = 0; m < people.length; m++) {
        var q = people[m];
        q.yaw = q.baseYaw + (this.solo === m ? soloSpin : spinAdd);
        if (animate) q.phase += dt * 2.9;
      }
    }

    /* 直接写 instanceMatrix 数组：比自己 compose 再乘再 setMatrixAt 快一个量级
     * M = T(pos) * Ry(yaw) * S(k) * T(pivot) * Rx(theta)
     * 展开后只有 12 个非零项，避免每帧 6 万次矩阵乘法。
     */
    var shadowScale = this.showShadow ? 0.72 : 0;
    var blobArr = this.blobs ? this.blobs.instanceMatrix.array : null;

    var stride = (people.length > 6000 && !this.needFull) ? 2 : 1;
    this.frameParity = (this.frameParity || 0) ^ 1;

    for (var n = 0; n < people.length; n++) {
      // 特写模式：其他人缩成一个点，画面里只留被选中的角色
      if (this.solo >= 0 && n !== this.solo) {
        var sg = people[n].group;
        for (var sz = 0; sz < sg.meshes.length; sz++) {
          var za = sg.meshes[sz].arr, zo = people[n].slot * 16;
          for (var zk = 0; zk < 16; zk++) za[zo + zk] = 0;
        }
        if (blobArr) {
          var zb = n * 16;
          for (var zj = 0; zj < 16; zj++) blobArr[zb + zj] = 0;
        }
        continue;
      }
      if (stride > 1 && (n & 1) !== this.frameParity) continue;
      var pp = people[n];
      var phase = pp.phase;
      var swing = Math.sin(phase);
      var bob = Math.abs(Math.sin(phase)) * 0.028 * pp.scale;
      var k = pp.scale;
      var a = k * Math.sin(pp.yaw);
      var b = k * Math.cos(pp.yaw);
      var bx = pp.x, by = pp.y + bob, bz = pp.z;

      var g = pp.group;
      for (var s2 = 0; s2 < g.meshes.length; s2++) {
        var part = g.meshes[s2];
        var theta = part.head ? Math.sin(phase * 2) * 0.055 : swing * part.coef;
        var st = Math.sin(theta), ct = Math.cos(theta);
        var px = part.pivot[0], py = part.pivot[1], pz = part.pivot[2];
        var arr = part.arr;
        var o = pp.slot * 16;

        arr[o] = b;      arr[o + 1] = 0;      arr[o + 2] = -a;      arr[o + 3] = 0;
        arr[o + 4] = a * st; arr[o + 5] = k * ct; arr[o + 6] = b * st; arr[o + 7] = 0;
        arr[o + 8] = a * ct; arr[o + 9] = -k * st; arr[o + 10] = b * ct; arr[o + 11] = 0;
        arr[o + 12] = bx + b * px + a * pz;
        arr[o + 13] = by + k * py;
        arr[o + 14] = bz - a * px + b * pz;
        arr[o + 15] = 1;
      }

      if (blobArr) {
        var bsc = shadowScale * pp.scale;
        var ob = n * 16;
        blobArr[ob] = bsc; blobArr[ob + 1] = 0; blobArr[ob + 2] = 0; blobArr[ob + 3] = 0;
        blobArr[ob + 4] = 0; blobArr[ob + 5] = 1; blobArr[ob + 6] = 0; blobArr[ob + 7] = 0;
        blobArr[ob + 8] = 0; blobArr[ob + 9] = 0; blobArr[ob + 10] = bsc; blobArr[ob + 11] = 0;
        blobArr[ob + 12] = pp.x; blobArr[ob + 13] = 0.035; blobArr[ob + 14] = pp.z; blobArr[ob + 15] = 1;
      }
    }

    for (var t = 0; t < this.meshes.length; t++) {
      this.meshes[t].instanceMatrix.needsUpdate = true;
    }
  };

  var _euler = new THREE.Euler();

  Crowd.prototype.setWireframe = function (on) {
    this.material.wireframe = on;
    if (this.blobs) this.blobs.visible = this.showShadow && !on;
  };

  Crowd.prototype.setShadow = function (on) {
    this.showShadow = on;
    if (this.blobs) this.blobs.visible = on;
  };

  Crowd.prototype.setRealShadow = function (on) {
    this.meshes.forEach(function (m) {
      if (m.isInstancedMesh && m.geometry.type !== 'PlaneGeometry') {
        m.castShadow = on;
      }
    });
    if (this.blobs) this.blobs.visible = this.showShadow && !on;
  };

  Crowd.prototype.setSpin = function (on) { this.spin = on; };

  Crowd.prototype.setSolo = function (i) {
    this.solo = (i === undefined) ? -1 : i;
    this.spinStart = this.time;   // 特写从正面开始转
    this.needFull = true;
  };

  Crowd.prototype.dispose = function () {
    this.disposeMeshes();
    if (this.material) this.material.dispose();
    this.material = null;
  };

  return Crowd;
})();
