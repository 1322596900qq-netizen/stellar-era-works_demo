/**
 * @file js/character/crowd.js
 * @description 融合引擎：
 *              1. 单人预览 / 阵列预览：使用真实 5 关节姿态（待机/行走/奔跑/劳作/挥手/欢呼/手动5关节），
 *                 支持真实太阳投影、自转与线框查看。
 *              2. 城镇自由移动预览：完全沿用 blocky-villager 的高速 InstancedMesh + 展开矩阵写入 + 空间网格避让 + 假阴影，
 *                 支持 53~5000 人在城镇石板广场自由漫游！
 */
window.TownCrowd = (function () {
  'use strict';

  var PLAZA_R = 24.5;
  var _mBase = new THREE.Matrix4();
  var _mRot  = new THREE.Matrix4();
  var _mPart = new THREE.Matrix4();
  var _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  var _pos   = new THREE.Vector3();
  var _quat  = new THREE.Quaternion();
  var _scl   = new THREE.Vector3();

  function TownCrowd(stage) {
    this.stage = stage;
    this.scene = stage.scene;
    this.mode = 'single'; // 'single' | 'lineup' | 'town'
    this.bodyStyle = 'natural';
    this.faceStyle = 'classic';
    this.animMode = 'idle';
    this.animSpeed = 1.0;
    this.spin = false;
    this.wireframe = false;
    this.time = 0;
    this.count = 0;
    this.singleTris = 0;
    this.totalTris = 0;
    this.logicMs = 0;
    this.people = [];
    this.groups = [];
    this.meshes = [];
    this.blobs = null;
    this.grid = new Map();

    this.material = new THREE.MeshLambertMaterial({
      vertexColors: true,
      map: Pixel.noise(),
      flatShading: true
    });
  }

  TownCrowd.prototype.disposeMeshes = function () {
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

  /**
   * 重新构建场景中的角色集合
   * @param {Object} opt { mode: 'single'|'lineup'|'town', roles: Role[], townCount: number, bodyStyle, faceStyle }
   */
  TownCrowd.prototype.configure = function (opt) {
    this.disposeMeshes();
    this.mode = opt.mode || 'single';
    this.bodyStyle = opt.bodyStyle || 'natural';
    this.faceStyle = opt.faceStyle || 'classic';
    var roles = opt.roles && opt.roles.length ? opt.roles : [RoleCatalog.LIST[0]];

    var totalCount = this.mode === 'town' ? Math.max(roles.length, opt.townCount | 0) : roles.length;
    var groups = [];
    var assigned = 0;

    // 为每个涉及的角色建立一个 InstancedMesh 分组
    for (var ri = 0; ri < roles.length; ri++) {
      var n;
      if (this.mode === 'town') {
        n = Math.floor(totalCount / roles.length) + (ri < (totalCount % roles.length) ? 1 : 0);
      } else {
        n = 1;
      }
      assigned += n;
      if (n <= 0) continue;

      var built = Blockman.build(roles[ri], { bodyStyle: this.bodyStyle, faceStyle: this.faceStyle });
      var g = { role: roles[ri], count: n, cursor: 0, tris: built.tris, meshes: [] };

      for (var pi = 0; pi < built.parts.length; pi++) {
        var part = built.parts[pi];
        var mesh = new THREE.InstancedMesh(part.geometry, this.material, n);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.castShadow = (this.mode === 'single' || (this.mode === 'lineup' && totalCount <= 20));
        mesh.receiveShadow = false;
        mesh.matrixAutoUpdate = false;
        this.scene.add(mesh);
        this.meshes.push(mesh);
        var coef = part.swing === 'armL' ? 0.82 : part.swing === 'armR' ? -0.82
          : part.swing === 'legL' ? -0.72 : part.swing === 'legR' ? 0.72 : 0;
        g.meshes.push({
          mesh: mesh,
          pivot: part.pivot,
          swing: part.swing,
          arr: mesh.instanceMatrix.array,
          coef: coef,
          head: part.swing === 'head'
        });
      }
      groups.push(g);
    }

    this.groups = groups;
    this.radius = Math.min(34, PLAZA_R * Math.sqrt(Math.max(1, totalCount / 1500)));
    this.stage.setPlazaRadius(this.mode === 'town' ? this.radius : PLAZA_R);
    this.stage.setShadow(this.mode !== 'town');

    // 生成个体列表
    var people = [];
    for (var gi = 0; gi < groups.length; gi++) {
      var grp = groups[gi];
      for (var si = 0; si < grp.count; si++) {
        people.push({
          group: grp,
          slot: grp.cursor++,
          x: 0, y: 0, z: 0,
          yaw: 0, baseYaw: 0,
          phase: 0, speed: 1, scale: 1,
          seed: Math.random() * 100
        });
      }
    }

    // 城镇漫游模式下打散顺序，避免同职业扎堆
    if (this.mode === 'town') {
      for (var i = people.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = people[i]; people[i] = people[j]; people[j] = tmp;
      }
    }

    var nTotal = people.length;
    var cols = Math.ceil(Math.sqrt(nTotal * 1.4));
    var rows = Math.ceil(nTotal / cols);
    var spX = 1.62, spZ = 1.72;

    for (var k = 0; k < nTotal; k++) {
      var p = people[k];
      if (this.mode === 'single') {
        p.x = 0; p.z = 0; p.baseYaw = 0; p.yaw = 0; p.phase = 0; p.scale = 1;
      } else if (this.mode === 'lineup') {
        var r = Math.floor(k / cols), c = k % cols;
        p.x = (c - (cols - 1) * 0.5) * spX;
        p.z = (r - (rows - 1) * 0.5) * spZ;
        p.baseYaw = 0; p.yaw = 0; p.phase = (k * 0.45) % 6.28; p.scale = 1;
      } else {
        p.scale = 0.94 + Math.random() * 0.12;
        var ang = Math.random() * Math.PI * 2;
        var rad = 2.2 + Math.sqrt(Math.random()) * (this.radius - 3.2);
        p.x = Math.cos(ang) * rad;
        p.z = Math.sin(ang) * rad;
        p.yaw = Math.random() * Math.PI * 2;
        p.baseYaw = p.yaw;
        p.phase = Math.random() * Math.PI * 2;
        p.speed = 0.65 + Math.random() * 0.75;
      }
    }

    this.people = people;
    this.count = nTotal;
    this.singleTris = groups.length ? groups[0].tris : 0;
    this.totalTris = 0;
    for (var ti = 0; ti < groups.length; ti++) this.totalTris += groups[ti].tris * groups[ti].count;

    // 城镇漫游与多人阵列使用高性能假阴影（单人模式用太阳真阴影）
    var useBlob = (this.mode === 'town' || (this.mode === 'lineup' && nTotal > 20));
    if (useBlob) {
      var shadowGeo = new THREE.PlaneGeometry(1, 1);
      shadowGeo.rotateX(-Math.PI / 2);
      var shadowMat = new THREE.MeshBasicMaterial({
        map: Pixel.blob(),
        transparent: true,
        depthWrite: false,
        opacity: 0.85
      });
      var blobs = new THREE.InstancedMesh(shadowGeo, shadowMat, nTotal);
      blobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      blobs.frustumCulled = false;
      blobs.renderOrder = 1;
      this.scene.add(blobs);
      this.blobs = blobs;
      this.meshes.push(blobs);
    }

    this.material.wireframe = this.wireframe;
    this.update(0, {});
  };

  TownCrowd.prototype._separate = function (dt) {
    if (this.mode !== 'town' || this.count > 2400) return;
    var cell = 1.35;
    var grid = this.grid;
    grid.clear();
    var people = this.people;
    for (var i = 0; i < people.length; i++) {
      var p = people[i];
      var key = (Math.floor(p.x / cell) + 512) * 4096 + (Math.floor(p.z / cell) + 512);
      var b = grid.get(key);
      if (!b) { b = []; grid.set(key, b); }
      b.push(i);
    }
    var minD = 0.68;
    for (var j = 0; j < people.length; j++) {
      var a = people[j];
      var cx = Math.floor(a.x / cell), cz = Math.floor(a.z / cell);
      for (var ox = -1; ox <= 1; ox++) {
        for (var oz = -1; oz <= 1; oz++) {
          var bucket = grid.get((cx + ox + 512) * 4096 + (cz + oz + 512));
          if (!bucket) continue;
          for (var q = 0; q < bucket.length; q++) {
            var k2 = bucket[q];
            if (k2 <= j) continue;
            var b2 = people[k2];
            var dx = b2.x - a.x, dz = b2.z - a.z;
            var d2 = dx * dx + dz * dz;
            if (d2 > minD * minD || d2 < 1e-6) continue;
            var d = Math.sqrt(d2);
            var push = (minD - d) * Math.min(0.4, dt * 3.5);
            var nx = dx / d, nz = dz / d;
            a.x -= nx * push; a.z -= nz * push;
            b2.x += nx * push; b2.z += nz * push;
          }
        }
      }
    }
  };

  TownCrowd.prototype.update = function (dt, manualJoints) {
    if (!this.people.length) return;
    var t0 = performance.now();
    var simDt = dt * this.animSpeed;
    var time = this.time += simDt;
    var people = this.people;
    var blobArr = this.blobs ? this.blobs.instanceMatrix.array : null;

    if (this.mode === 'town') {
      // 城镇自由漫游：高速展开矩阵写法（沿用 blocky-villager 万人级性能）
      for (var i = 0; i < people.length; i++) {
        var p = people[i];
        p.yaw += Math.sin(time * 0.35 + p.seed) * 0.24 * simDt;
        p.x += Math.sin(p.yaw) * p.speed * simDt;
        p.z += Math.cos(p.yaw) * p.speed * simDt;
        var r = Math.hypot(p.x, p.z);
        if (r > this.radius) {
          var wantYaw = Math.atan2(-p.x / r, -p.z / r);
          var diff = ((wantYaw - p.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          p.yaw += diff * Math.min(1, simDt * 4.5);
          p.x *= 0.995; p.z *= 0.995;
        }
        p.phase += simDt * p.speed * 3.6;
      }
      this._separate(Math.min(0.05, simDt));

      for (var n = 0; n < people.length; n++) {
        var pp = people[n];
        var ph = pp.phase;
        var swing = Math.sin(ph);
        var bob = Math.abs(swing) * 0.032 * pp.scale;
        var k = pp.scale;
        var a = k * Math.sin(pp.yaw), b = k * Math.cos(pp.yaw);
        var bx = pp.x, by = pp.y + bob, bz = pp.z;
        var g = pp.group;

        for (var s2 = 0; s2 < g.meshes.length; s2++) {
          var part = g.meshes[s2];
          var theta = part.head ? Math.sin(ph * 2) * 0.055 : swing * part.coef;
          var st = Math.sin(theta), ct = Math.cos(theta);
          var pvx = part.pivot[0], pvy = part.pivot[1], pvz = part.pivot[2];
          var arr = part.arr, o = pp.slot * 16;

          arr[o]     = b;      arr[o + 1] = 0;        arr[o + 2]  = -a;      arr[o + 3]  = 0;
          arr[o + 4] = a * st; arr[o + 5] = k * ct;   arr[o + 6]  = b * st;  arr[o + 7]  = 0;
          arr[o + 8] = a * ct; arr[o + 9] = -k * st;  arr[o + 10] = b * ct;  arr[o + 11] = 0;
          arr[o + 12] = bx + b * pvx + a * pvz;
          arr[o + 13] = by + k * pvy;
          arr[o + 14] = bz - a * pvx + b * pvz;
          arr[o + 15] = 1;
        }

        if (blobArr) {
          var bsc = 0.72 * k, ob = n * 16;
          blobArr[ob] = bsc; blobArr[ob+1]=0; blobArr[ob+2]=0; blobArr[ob+3]=0;
          blobArr[ob+4]=0; blobArr[ob+5]=1; blobArr[ob+6]=0; blobArr[ob+7]=0;
          blobArr[ob+8]=0; blobArr[ob+9]=0; blobArr[ob+10]=bsc; blobArr[ob+11]=0;
          blobArr[ob+12]=pp.x; blobArr[ob+13]=0.035; blobArr[ob+14]=pp.z; blobArr[ob+15]=1;
        }
      }
    } else {
      // 单人预览 & 阵列预览：使用完整 5 关节 CharAnimator（支持待机/行走/奔跑/劳作/挥手/欢呼/手动5关节）
      var spinAdd = this.spin ? time * 0.55 : 0;
      for (var idx = 0; idx < people.length; idx++) {
        var pe = people[idx];
        pe.yaw = pe.baseYaw + spinAdd;
        var pose = CharAnimator.evaluate(this.animMode, time, manualJoints || {}, pe.phase);

        _euler.set(pose.rootPitch || 0, pe.yaw, 0, 'YXZ');
        _quat.setFromEuler(_euler);
        _pos.set(pe.x, pe.y + (pose.bob || 0), pe.z);
        _scl.set(pe.scale, pe.scale, pe.scale);
        _mBase.compose(_pos, _quat, _scl);

        var grp2 = pe.group;
        for (var pi2 = 0; pi2 < grp2.meshes.length; pi2++) {
          var pt = grp2.meshes[pi2];
          var rx = 0, ry = 0, rz = 0;
          if (pt.swing === 'head') { ry = pose.neckYaw; rx = pose.neckPitch; }
          else if (pt.swing === 'armL') { rx = pose.armLX; rz = pose.armLZ; }
          else if (pt.swing === 'armR') { rx = pose.armRX; rz = pose.armRZ; }
          else if (pt.swing === 'legL') { rx = pose.legLX; }
          else if (pt.swing === 'legR') { rx = pose.legRX; }

          _euler.set(rx, ry, rz, 'YXZ');
          _quat.setFromEuler(_euler);
          _pos.set(pt.pivot[0], pt.pivot[1], pt.pivot[2]);
          _scl.set(1, 1, 1);
          _mRot.compose(_pos, _quat, _scl);
          _mPart.multiplyMatrices(_mBase, _mRot);
          pt.mesh.setMatrixAt(pe.slot, _mPart);
        }

        if (blobArr) {
          var bsc2 = 0.72 * pe.scale, ob2 = idx * 16;
          blobArr[ob2] = bsc2; blobArr[ob2+1]=0; blobArr[ob2+2]=0; blobArr[ob2+3]=0;
          blobArr[ob2+4]=0; blobArr[ob2+5]=1; blobArr[ob2+6]=0; blobArr[ob2+7]=0;
          blobArr[ob2+8]=0; blobArr[ob2+9]=0; blobArr[ob2+10]=bsc2; blobArr[ob2+11]=0;
          blobArr[ob2+12]=pe.x; blobArr[ob2+13]=0.035; blobArr[ob2+14]=pe.z; blobArr[ob2+15]=1;
        }
      }
    }

    for (var m = 0; m < this.meshes.length; m++) {
      this.meshes[m].instanceMatrix.needsUpdate = true;
    }
    this.logicMs = performance.now() - t0;
  };

  TownCrowd.prototype.setWireframe = function (on) {
    this.wireframe = on;
    this.material.wireframe = on;
  };

  return TownCrowd;
})();
